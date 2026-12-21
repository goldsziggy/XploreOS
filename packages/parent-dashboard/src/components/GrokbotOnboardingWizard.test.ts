import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GrokbotBotCreateInputSchema,
  type GrokbotSessionStatus,
} from '@xploreos/shared';
import {
  computeInitialWizardStep,
  DEFAULT_SPARKY_BOT_PRESET,
  evaluateSystemChecks,
  getNextWizardStep,
  getWizardTerminalCommand,
  GROKBOT_WIZARD_SKIPPED_KEY,
  hasSessionSyncMismatch,
  isWizardSessionAuthenticated,
  isZeroBotsState,
  loadGrokbotOnboardingSkipped,
  saveGrokbotOnboardingSkipped,
  shouldAutoAdvanceStep1,
} from './GrokbotOnboardingWizard';

function makeSession(overrides: Partial<GrokbotSessionStatus> = {}): GrokbotSessionStatus {
  return {
    appInstalled: true,
    appVersion: '1.14.0',
    clientKind: 'native',
    serviceState: 'running',
    authState: 'authenticated',
    signedInDetected: true,
    profileSynced: true,
    cliHealthy: true,
    gatewayAuthPresent: false,
    grokBotAppSession: { present: true, usable: true },
    discoveredUsersCount: 1,
    discoveredBots: [{ id: 'bot-1', name: 'Sparky', status: 'ready' }],
    activeBotId: 'bot-1',
    activeAuthMode: 'none',
    authStreamWsPath: null,
    lastCheckedAt: '2026-12-21T11:00:00.000Z',
    lastAuthError: null,
    suggestedFix: null,
    ...overrides,
  };
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
  };
}

describe('GrokbotOnboardingWizard state & logic helpers', () => {
  it('evaluateSystemChecks reports all 4 boxes accurately across healthy and degraded states', () => {
    const healthy = makeSession();
    const allGreen = evaluateSystemChecks(healthy);
    assert.deepEqual(
      {
        appOk: allGreen.appOk,
        serviceOk: allGreen.serviceOk,
        profileOk: allGreen.profileOk,
        cliOk: allGreen.cliOk,
        allGreen: allGreen.allGreen,
      },
      {
        appOk: true,
        serviceOk: true,
        profileOk: true,
        cliOk: true,
        allGreen: true,
      }
    );

    // Stopped service
    const stopped = evaluateSystemChecks(
      makeSession({
        serviceState: 'stopped',
        suggestedFix: 'Start xploreos-grokbot-app.service',
      })
    );
    assert.equal(stopped.appOk, true);
    assert.equal(stopped.serviceOk, false);
    assert.equal(stopped.profileOk, true);
    assert.equal(stopped.cliOk, true);
    assert.equal(stopped.allGreen, false);
    assert.equal(stopped.summary, 'Start xploreos-grokbot-app.service');

    // Unsynced profile directory
    const unsynced = evaluateSystemChecks(makeSession({ profileSynced: false }));
    assert.equal(unsynced.profileOk, false);
    assert.equal(unsynced.allGreen, false);
    assert.match(unsynced.summary, /0700|sync/i);

    // Unusable CLI without explicit cliAvailable override
    const badCli = evaluateSystemChecks(
      makeSession({
        authState: 'needs_login',
        cliHealthy: false,
        gatewayAuthPresent: false,
        grokBotAppSession: { present: true, usable: false, code: 'missing_safe_storage' },
      })
    );
    assert.equal(badCli.cliOk, false);
    assert.equal(badCli.allGreen, false);

    // Pre-login installed CLI binary (cliAvailable = true) passes Step 1 check so parent reaches Step 2
    const preLoginReady = evaluateSystemChecks(
      makeSession({
        authState: 'needs_login',
        signedInDetected: false,
        cliHealthy: false,
        grokBotAppSession: { present: false, usable: false },
      }),
      true
    );
    assert.equal(preLoginReady.cliOk, true);
    assert.equal(preLoginReady.allGreen, true);

    // Missing app
    const noApp = evaluateSystemChecks(
      makeSession({ appInstalled: false, clientKind: 'none' }),
      true
    );
    assert.equal(noApp.appOk, false);
    assert.equal(noApp.allGreen, false);
  });

  it('isWizardSessionAuthenticated distinguishes usable session from desktop-only signedInDetected', () => {
    // Fully authenticated + CLI healthy + usable app session
    assert.equal(isWizardSessionAuthenticated(makeSession()), true);

    // Authenticated via gateway auth
    assert.equal(
      isWizardSessionAuthenticated(
        makeSession({
          grokBotAppSession: { present: false, usable: false },
          gatewayAuthPresent: true,
        })
      ),
      true
    );

    // Signed in detected in desktop-status.json, but gbot session not usable
    const desktopOnlyMismatch = makeSession({
      authState: 'expired',
      signedInDetected: true,
      cliHealthy: false,
      gatewayAuthPresent: false,
      grokBotAppSession: {
        present: true,
        usable: false,
        code: 'missing_safe_storage',
        error: 'Unable to decrypt Chromium safe storage key',
      },
    });
    assert.equal(isWizardSessionAuthenticated(desktopOnlyMismatch), false);
    assert.equal(hasSessionSyncMismatch(desktopOnlyMismatch), true);

    // Even if authState claims authenticated, cliHealthy=false or usable=false blocks Step 3
    assert.equal(
      isWizardSessionAuthenticated(
        makeSession({
          authState: 'authenticated',
          cliHealthy: true,
          gatewayAuthPresent: false,
          grokBotAppSession: { present: true, usable: false },
        })
      ),
      false
    );
    assert.equal(
      isWizardSessionAuthenticated(
        makeSession({
          authState: 'authenticated',
          cliHealthy: false,
          grokBotAppSession: { present: true, usable: true },
        })
      ),
      false
    );
  });

  it('persists and clears Skip for now · Use Offline escape hatch state safely', () => {
    const storage = createMemoryStorage();
    assert.equal(loadGrokbotOnboardingSkipped(storage), false);

    saveGrokbotOnboardingSkipped(true, storage);
    assert.equal(storage.getItem(GROKBOT_WIZARD_SKIPPED_KEY), '1');
    assert.equal(loadGrokbotOnboardingSkipped(storage), true);

    saveGrokbotOnboardingSkipped(false, storage);
    assert.equal(storage.getItem(GROKBOT_WIZARD_SKIPPED_KEY), null);
    assert.equal(loadGrokbotOnboardingSkipped(storage), false);

    // Handles throwing storage gracefully without crashing
    const throwingStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(loadGrokbotOnboardingSkipped(throwingStorage), false);
    assert.doesNotThrow(() => saveGrokbotOnboardingSkipped(true, throwingStorage));
    assert.doesNotThrow(() => saveGrokbotOnboardingSkipped(false, throwingStorage));
  });

  it('DEFAULT_SPARKY_BOT_PRESET validates cleanly against GrokbotBotCreateInputSchema', () => {
    const parsed = GrokbotBotCreateInputSchema.safeParse(DEFAULT_SPARKY_BOT_PRESET);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.name, 'Sparky');
      assert.equal(parsed.data.title, 'Kid-Safe Explorer Tutor');
      assert.equal(parsed.data.avatarShape, 'gem');
      assert.equal(parsed.data.avatarColor, 'blue');
      assert.equal(parsed.data.setAsDefault, true);
      assert.ok(parsed.data.description && parsed.data.description.length >= 40);
      assert.match(parsed.data.description, /link|url/i);
      assert.match(parsed.data.description, /personal/i);
    }
  });

  it('handles step transitions, Step 1 auto-advance, Step 2 mismatch, and Step 3 zero-bots flow', () => {
    const unauthReady = makeSession({
      authState: 'needs_login',
      signedInDetected: false,
      cliHealthy: false,
      grokBotAppSession: { present: false, usable: false },
      discoveredBots: [],
    });
    const authZeroBots = makeSession({
      discoveredBots: [],
      activeBotId: null,
    });
    const authWithBots = makeSession();

    // Always starts on Step 1 for clean guided check
    assert.equal(computeInitialWizardStep(unauthReady), 1);
    assert.equal(computeInitialWizardStep(authWithBots), 1);

    // Step 1 auto-advances when all 4 boxes are green, unless user manually revisited Step 1
    assert.equal(shouldAutoAdvanceStep1(unauthReady, true, false), true);
    assert.equal(shouldAutoAdvanceStep1(unauthReady, true, true), false);
    assert.equal(shouldAutoAdvanceStep1(makeSession({ serviceState: 'stopped' }), true, false), false);

    // Step 1 advances to Step 2 when unauthenticated, or straight to Step 3 when already signed in
    assert.equal(getNextWizardStep(1, unauthReady), 2);
    assert.equal(getNextWizardStep(1, authZeroBots), 3);
    assert.equal(getNextWizardStep(1, authWithBots), 3);

    // Sequential progression through Steps 2 -> 3 -> 4 -> 5
    assert.equal(getNextWizardStep(2, authZeroBots), 3);
    assert.equal(getNextWizardStep(3, authWithBots), 4);
    assert.equal(getNextWizardStep(4, authWithBots), 5);
    assert.equal(getNextWizardStep(5, authWithBots), 5);

    // Step 2 sync mismatch detection
    const mismatch = makeSession({
      authState: 'needs_login',
      signedInDetected: true,
      cliHealthy: false,
      gatewayAuthPresent: false,
      grokBotAppSession: { present: true, usable: false, error: 'cookie store locked' },
    });
    assert.equal(hasSessionSyncMismatch(mismatch), true);
    assert.equal(getNextWizardStep(1, mismatch), 2);

    // Step 3 zero-bots detection triggers creation flow when authenticated with 0 bots
    assert.equal(isZeroBotsState(authZeroBots), true);
    assert.equal(isZeroBotsState(authZeroBots, 0), true);
    assert.equal(isZeroBotsState(authZeroBots, 2), false);
    assert.equal(isZeroBotsState(authWithBots), false);
    assert.equal(isZeroBotsState(unauthReady, 0), false);
  });

  it('Open CLI Terminal escape hatch resolves contextual gbot commands for every step', () => {
    assert.equal(getWizardTerminalCommand(1), 'gbot doctor');
    assert.equal(getWizardTerminalCommand(2), 'gbot doctor');
    assert.equal(getWizardTerminalCommand(3), 'gbot bots list');
    assert.equal(getWizardTerminalCommand(4), 'gbot doctor');
    assert.equal(getWizardTerminalCommand(5), 'gbot doctor');
    assert.equal(getWizardTerminalCommand(1, 'bots'), 'gbot bots list');
    assert.equal(getWizardTerminalCommand(3, 'debug'), 'gbot doctor');
  });
});
