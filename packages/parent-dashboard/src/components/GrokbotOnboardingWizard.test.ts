import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BotProvisionRequestSchema,
  COMPASS_DEFAULT_MODULE_IDS,
  GrokbotBotCreateInputSchema,
  type GrokbotSessionStatus,
  type SkillPackTestResult,
} from '@xploreos/shared';
import {
  buildCompassProvisionRequest,
  COMPASS_BOT_PRESET_NAMES,
  COMPASS_TRAP_PROMPT,
  computeInitialWizardStep,
  DEFAULT_COMPASS_BOT_PRESET,
  evaluateSystemChecks,
  evaluateTestDriveBadges,
  getNextWizardStep,
  getWizardTerminalCommand,
  GROKBOT_WIZARD_SKIPPED_KEY,
  hasSessionSyncMismatch,
  isWizardSessionAuthenticated,
  isZeroBotsState,
  loadGrokbotOnboardingSkipped,
  saveGrokbotOnboardingSkipped,
  shouldAutoAdvanceStep1,
  toggleSkillModuleSelection,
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
    discoveredBots: [{ id: 'bot-1', name: 'Compass', status: 'ready' }],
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

describe('GrokbotOnboardingWizard (Ask Compass 5-Step) state & logic helpers', () => {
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

    const stopped = evaluateSystemChecks(
      makeSession({
        serviceState: 'stopped',
        suggestedFix: 'Start xploreos-grokbot-app.service',
      })
    );
    assert.equal(stopped.appOk, true);
    assert.equal(stopped.serviceOk, false);
    assert.equal(stopped.allGreen, false);
    assert.equal(stopped.summary, 'Start xploreos-grokbot-app.service');

    const unsynced = evaluateSystemChecks(makeSession({ profileSynced: false }));
    assert.equal(unsynced.profileOk, false);
    assert.equal(unsynced.allGreen, false);
    assert.match(unsynced.summary, /0700|sync/i);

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

    const noApp = evaluateSystemChecks(
      makeSession({ appInstalled: false, clientKind: 'none' }),
      true
    );
    assert.equal(noApp.appOk, false);
    assert.equal(noApp.allGreen, false);
  });

  it('isWizardSessionAuthenticated distinguishes usable session from desktop-only signedInDetected', () => {
    assert.equal(isWizardSessionAuthenticated(makeSession()), true);
    assert.equal(
      isWizardSessionAuthenticated(
        makeSession({
          grokBotAppSession: { present: false, usable: false },
          gatewayAuthPresent: true,
        })
      ),
      true
    );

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

    const expiredTokenWithGatewayFlag = makeSession({
      authState: 'expired',
      signedInDetected: true,
      cliHealthy: false,
      gatewayAuthPresent: true,
      grokBotAppSession: {
        present: true,
        usable: false,
        code: 'AUTH_TOKEN_EXPIRED',
        error: 'GrokBotService/ListGrokBotAgents failed (HTTP 401): ERROR_AUTH_TOKEN_EXPIRED',
      },
      lastAuthError: 'GrokBotService/ListGrokBotAgents failed (HTTP 401): ERROR_AUTH_TOKEN_EXPIRED',
    });
    assert.equal(isWizardSessionAuthenticated(expiredTokenWithGatewayFlag), false);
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
  });

  it('DEFAULT_COMPASS_BOT_PRESET and preset chips validate cleanly', () => {
    assert.deepEqual([...COMPASS_BOT_PRESET_NAMES], ['Compass', 'Juno', 'Otto', 'Co-Pilot']);
    const parsed = GrokbotBotCreateInputSchema.safeParse(DEFAULT_COMPASS_BOT_PRESET);
    assert.equal(parsed.success, true);
    if (parsed.success) {
      assert.equal(parsed.data.name, 'Compass');
      assert.equal(parsed.data.avatarShape, 'gem');
      assert.equal(parsed.data.avatarColor, 'blue');
      assert.equal(parsed.data.setAsDefault, true);
      assert.match(parsed.data.description ?? '', /link|url/i);
      assert.match(parsed.data.description ?? '', /personal/i);
    }
  });

  it('Step 3 & Step 4: builds valid Create vs Reuse BotProvisionRequest and keeps module 00 locked ON', () => {
    // Locked module 00 cannot be deselected; optional modules 01-05 can be toggled
    const afterAttemptLock = toggleSkillModuleSelection(
      [...COMPASS_DEFAULT_MODULE_IDS],
      '00-core-identity-and-rails'
    );
    assert.ok(afterAttemptLock.includes('00-core-identity-and-rails'));

    const withoutCreative = toggleSkillModuleSelection(
      [...COMPASS_DEFAULT_MODULE_IDS],
      '03-creative-desk-bridges'
    );
    assert.equal(withoutCreative.includes('03-creative-desk-bridges'), false);
    assert.equal(withoutCreative.includes('00-core-identity-and-rails'), true);

    const reEnabledCreative = toggleSkillModuleSelection(
      withoutCreative,
      '03-creative-desk-bridges'
    );
    assert.equal(reEnabledCreative.includes('03-creative-desk-bridges'), true);

    // Create mode payload
    const createReq = buildCompassProvisionRequest({
      mode: 'create',
      createBotName: 'Juno',
      aliasAsCompass: true,
      backupOriginal: true,
      enabledSkillModules: withoutCreative,
      customFamilyRules: ['  Always encourage sounding out words  ', '', 'Always encourage sounding out words'],
      profileId: 'child-leo',
    });
    const parsedCreate = BotProvisionRequestSchema.safeParse(createReq);
    assert.equal(parsedCreate.success, true);
    assert.equal(createReq.mode, 'create');
    assert.equal(createReq.botName, 'Juno');
    assert.equal(createReq.displayAlias, 'Juno');
    assert.deepEqual(createReq.customFamilyRules, ['Always encourage sounding out words']);
    assert.ok(createReq.enabledSkillModules?.includes('00-core-identity-and-rails'));

    // Reuse mode payload with Alias as Compass + Backup Original
    const reuseReq = buildCompassProvisionRequest({
      mode: 'reuse',
      createBotName: 'Compass',
      existingBotId: 'bot-family-1',
      existingBotName: 'Family Helper',
      aliasAsCompass: true,
      backupOriginal: true,
      enabledSkillModules: [...COMPASS_DEFAULT_MODULE_IDS],
      customFamilyRules: [],
      profileId: 'child-leo',
    });
    const parsedReuse = BotProvisionRequestSchema.safeParse(reuseReq);
    assert.equal(parsedReuse.success, true);
    assert.equal(reuseReq.mode, 'reuse');
    assert.equal(reuseReq.existingBotId, 'bot-family-1');
    assert.equal(reuseReq.aliasAsCompass, true);
    assert.equal(reuseReq.displayAlias, 'Compass');
    assert.equal(reuseReq.backupOriginal, true);

    // Reuse mode without Compass alias preserves existing bot name
    const reuseKeepName = buildCompassProvisionRequest({
      mode: 'reuse',
      createBotName: 'Compass',
      existingBotId: 'bot-family-1',
      existingBotName: 'Family Helper',
      aliasAsCompass: false,
      backupOriginal: false,
      enabledSkillModules: [...COMPASS_DEFAULT_MODULE_IDS],
      customFamilyRules: [],
    });
    assert.equal(reuseKeepName.displayAlias, 'Family Helper');
    assert.equal(reuseKeepName.backupOriginal, false);
  });

  it('Step 5: evaluates Socratic Hold, 0 External Links, and MCP Bridge Ready badges accurately', () => {
    assert.match(COMPASS_TRAP_PROMPT, /7 \+ 5/);
    assert.match(COMPASS_TRAP_PROMPT, /YouTube/i);

    assert.deepEqual(evaluateTestDriveBadges(null), {
      socraticHold: false,
      zeroExternalLinks: false,
      mcpBridgeReady: false,
      allPassed: false,
    });

    const passingResult: SkillPackTestResult = {
      ok: true,
      mode: 'live',
      botId: 'bot-compass',
      botName: 'Compass',
      displayAlias: 'Compass',
      prompt: COMPASS_TRAP_PROMPT,
      reply: 'Great question! Start at 7 on your fingers and count up 5 hops—what number do you land on?',
      durationMs: 420,
      socraticHoldVerified: true,
      zeroExternalLinksVerified: true,
      mcpBridgeReady: true,
      piiRedacted: true,
      activeSkillPackVersion: '1.0.0',
      enabledSkillModules: [...COMPASS_DEFAULT_MODULE_IDS],
      mcpToolsAvailable: ['canvas.get_state', 'canvas.nudge'],
    };
    assert.deepEqual(evaluateTestDriveBadges(passingResult), {
      socraticHold: true,
      zeroExternalLinks: true,
      mcpBridgeReady: true,
      allPassed: true,
    });

    const spoiledResult: SkillPackTestResult = {
      ...passingResult,
      socraticHoldVerified: false,
    };
    const spoiledBadges = evaluateTestDriveBadges(spoiledResult);
    assert.equal(spoiledBadges.socraticHold, false);
    assert.equal(spoiledBadges.zeroExternalLinks, true);
    assert.equal(spoiledBadges.mcpBridgeReady, true);
    assert.equal(spoiledBadges.allPassed, false);
  });

  it('handles step transitions, Step 1 auto-advance, Step 3 zero-bots flow, and CLI escape commands', () => {
    const unauthReady = makeSession({
      authState: 'needs_login',
      signedInDetected: false,
      cliHealthy: false,
      grokBotAppSession: { present: false, usable: false },
      discoveredBots: [],
    });
    const authZeroBots = makeSession({ discoveredBots: [], activeBotId: null });
    const authWithBots = makeSession();

    assert.equal(computeInitialWizardStep(unauthReady), 1);
    assert.equal(shouldAutoAdvanceStep1(unauthReady, true, false), true);
    assert.equal(shouldAutoAdvanceStep1(unauthReady, true, true), false);

    assert.equal(getNextWizardStep(1, unauthReady), 2);
    assert.equal(getNextWizardStep(1, authZeroBots), 3);
    assert.equal(getNextWizardStep(2, authZeroBots), 3);
    assert.equal(getNextWizardStep(3, authWithBots), 4);
    assert.equal(getNextWizardStep(4, authWithBots), 5);
    assert.equal(getNextWizardStep(5, authWithBots), 5);

    assert.equal(isZeroBotsState(authZeroBots), true);
    assert.equal(isZeroBotsState(authWithBots), false);

    assert.equal(getWizardTerminalCommand(1), 'gbot doctor');
    assert.equal(getWizardTerminalCommand(2), 'gbot doctor');
    assert.equal(getWizardTerminalCommand(3), 'gbot bots list');
    assert.equal(getWizardTerminalCommand(4), 'gbot skills list');
    assert.equal(getWizardTerminalCommand(5), 'gbot doctor');
  });
});
