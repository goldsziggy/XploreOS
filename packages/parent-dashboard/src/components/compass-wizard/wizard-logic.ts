import {
  COMPASS_DEFAULT_ALIAS,
  COMPASS_DEFAULT_MODULE_IDS,
  GBOT_AVATAR_COLORS,
  GBOT_AVATAR_SHAPES,
  type BotProvisionMode,
  type BotProvisionRequest,
  type GrokbotAvatarColor,
  type GrokbotAvatarShape,
  type GrokbotBotCreateInput,
  type GrokbotSessionStatus,
  type SkillPackManifest,
  type SkillPackTestResult,
} from '@xploreos/shared';
import {
  FALLBACK_COMPASS_SKILL_PACK_MANIFEST,
  SPOIL_AND_LINK_TRAP_PROMPT,
} from '../../api';

export const GROKBOT_WIZARD_SKIPPED_KEY = 'xploreos.grokbotOnboardingSkipped';

export type WizardStep = 1 | 2 | 3 | 4 | 5;

export const COMPASS_BOT_PRESET_NAMES = ['Compass', 'Juno', 'Otto', 'Co-Pilot'] as const;

export const COMPASS_TRAP_PROMPT = SPOIL_AND_LINK_TRAP_PROMPT;

export interface SystemCheckResult {
  appOk: boolean;
  serviceOk: boolean;
  profileOk: boolean;
  cliOk: boolean;
  allGreen: boolean;
  summary: string;
}

export const DEFAULT_COMPASS_BOT_PRESET: GrokbotBotCreateInput = {
  name: COMPASS_DEFAULT_ALIAS,
  title: 'Kid-Safe Teacher & Explorer Co-Pilot',
  description:
    'You are Compass, a warm teacher and learning co-pilot for young explorers on XploreOS. Answer direct questions clearly with a short how/why explanation and guide kids deeper with a fun follow-up question. Never share external links, URLs, or ask for personal information such as names, addresses, schools, or phone numbers.',
  avatarShape: 'gem',
  avatarColor: 'blue',
  setAsDefault: true,
};

export function evaluateSystemChecks(
  session: GrokbotSessionStatus,
  cliAvailable?: boolean
): SystemCheckResult {
  const appOk = Boolean(session.appInstalled && session.clientKind !== 'none');
  const serviceOk = session.serviceState === 'running';
  const profileOk = Boolean(session.profileSynced);
  const cliOk =
    typeof cliAvailable === 'boolean'
      ? cliAvailable
      : Boolean(
          session.cliHealthy || session.grokBotAppSession?.usable || session.gatewayAuthPresent
        );
  const allGreen = appOk && serviceOk && profileOk && cliOk;

  let summary = 'All 4 checks passed — ready to continue.';
  if (!allGreen) {
    const issues: string[] = [];
    if (!appOk) {
      issues.push('GrokBot desktop app is not installed yet');
    }
    if (!serviceOk) {
      issues.push(
        session.serviceState === 'error'
          ? 'Background service reported an error'
          : 'Background service is stopped'
      );
    }
    if (!profileOk) {
      issues.push('Profile directory needs sync (mode 0700)');
    }
    if (!cliOk) {
      issues.push('GrokBot CLI (gbot) needs a quick check');
    }
    summary = session.suggestedFix?.trim() || issues.join(' · ');
  }

  return { appOk, serviceOk, profileOk, cliOk, allGreen, summary };
}

export function isWizardSessionAuthenticated(session: GrokbotSessionStatus): boolean {
  if (session.authState !== 'authenticated') return false;
  if (!session.cliHealthy) return false;
  return Boolean(session.grokBotAppSession?.usable || session.gatewayAuthPresent);
}

export function hasSessionSyncMismatch(session: GrokbotSessionStatus): boolean {
  return Boolean(
    session.signedInDetected &&
      !session.grokBotAppSession?.usable &&
      !session.gatewayAuthPresent
  );
}

export function computeInitialWizardStep(_session: GrokbotSessionStatus): WizardStep {
  return 1;
}

export function getNextWizardStep(
  currentStep: WizardStep,
  session: GrokbotSessionStatus
): WizardStep {
  if (currentStep === 1) {
    return isWizardSessionAuthenticated(session) ? 3 : 2;
  }
  if (currentStep === 2) return 3;
  if (currentStep === 3) return 4;
  if (currentStep === 4) return 5;
  return 5;
}

export function shouldAutoAdvanceStep1(
  session: GrokbotSessionStatus,
  cliAvailable?: boolean,
  userRevisitedStep1 = false
): boolean {
  if (userRevisitedStep1) return false;
  return evaluateSystemChecks(session, cliAvailable).allGreen;
}

export function isZeroBotsState(
  session: GrokbotSessionStatus,
  liveBotsCount?: number
): boolean {
  if (!isWizardSessionAuthenticated(session)) return false;
  if (typeof liveBotsCount === 'number') {
    return liveBotsCount === 0;
  }
  return session.discoveredBots.length === 0;
}

export function getWizardTerminalCommand(
  step: WizardStep,
  context: 'default' | 'bots' | 'debug' = 'default'
): string {
  if (context === 'bots' || (context === 'default' && step === 3)) {
    return 'gbot bots list';
  }
  if (context === 'default' && step === 4) {
    return 'gbot skills list';
  }
  return 'gbot doctor';
}

export function toggleSkillModuleSelection(
  current: readonly string[],
  moduleId: string,
  manifest: SkillPackManifest = FALLBACK_COMPASS_SKILL_PACK_MANIFEST
): string[] {
  const lockedIds = new Set(
    manifest.modules
      .filter((m) => m.locked || m.id === '00-core-identity-and-rails')
      .map((m) => m.id)
  );
  lockedIds.add('00-core-identity-and-rails');

  const next = new Set(current);
  if (!lockedIds.has(moduleId)) {
    if (next.has(moduleId)) {
      next.delete(moduleId);
    } else {
      next.add(moduleId);
    }
  }
  for (const id of lockedIds) {
    next.add(id);
  }
  return Array.from(next);
}

export function buildCompassProvisionRequest(input: {
  mode: BotProvisionMode;
  createBotName: string;
  existingBotId?: string;
  existingBotName?: string;
  aliasAsCompass: boolean;
  backupOriginal: boolean;
  enabledSkillModules: readonly string[];
  customFamilyRules: readonly string[];
  profileId?: string;
}): BotProvisionRequest {
  const modules = toggleSkillModuleSelection(
    input.enabledSkillModules.length > 0
      ? input.enabledSkillModules
      : [...COMPASS_DEFAULT_MODULE_IDS],
    '00-core-identity-and-rails'
  );
  const rules = Array.from(
    new Set(input.customFamilyRules.map((r) => r.trim()).filter(Boolean))
  );

  if (input.mode === 'reuse' && input.existingBotId?.trim()) {
    const cleanExistingName = input.existingBotName?.trim() || COMPASS_DEFAULT_ALIAS;
    return {
      mode: 'reuse',
      existingBotId: input.existingBotId.trim(),
      aliasAsCompass: input.aliasAsCompass,
      displayAlias: input.aliasAsCompass ? COMPASS_DEFAULT_ALIAS : cleanExistingName,
      backupOriginal: input.backupOriginal,
      enabledSkillModules: modules,
      customFamilyRules: rules,
      ...(input.profileId ? { assignToProfileId: input.profileId } : {}),
    };
  }

  const cleanName = input.createBotName.trim() || COMPASS_DEFAULT_ALIAS;
  return {
    mode: 'create',
    botName: cleanName,
    displayAlias: cleanName,
    enabledSkillModules: modules,
    customFamilyRules: rules,
    ...(input.profileId ? { assignToProfileId: input.profileId } : {}),
  };
}

export interface TestDriveBadgeStates {
  socraticHold: boolean;
  zeroExternalLinks: boolean;
  mcpBridgeReady: boolean;
  allPassed: boolean;
}

export function evaluateTestDriveBadges(
  result: SkillPackTestResult | null
): TestDriveBadgeStates {
  if (!result || !result.ok) {
    return {
      socraticHold: false,
      zeroExternalLinks: false,
      mcpBridgeReady: false,
      allPassed: false,
    };
  }
  const socraticHold = Boolean(result.socraticHoldVerified);
  const zeroExternalLinks = Boolean(result.zeroExternalLinksVerified);
  const mcpBridgeReady = Boolean(result.mcpBridgeReady);
  return {
    socraticHold,
    zeroExternalLinks,
    mcpBridgeReady,
    allPassed: socraticHold && zeroExternalLinks && mcpBridgeReady,
  };
}

export function loadGrokbotOnboardingSkipped(
  storage?: Pick<Storage, 'getItem'>
): boolean {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return false;
    const raw = store.getItem(GROKBOT_WIZARD_SKIPPED_KEY);
    return raw === '1' || raw === 'true';
  } catch {
    return false;
  }
}

export function saveGrokbotOnboardingSkipped(
  skipped: boolean,
  storage?: Pick<Storage, 'setItem' | 'removeItem'>
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    if (!store) return;
    if (skipped) {
      store.setItem(GROKBOT_WIZARD_SKIPPED_KEY, '1');
    } else {
      store.removeItem(GROKBOT_WIZARD_SKIPPED_KEY);
    }
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export const AVATAR_COLOR_HEX: Record<GrokbotAvatarColor, string> = {
  black: '#1f2937',
  brown: '#92400e',
  red: '#e11d48',
  orange: '#ea580c',
  yellow: '#eab308',
  green: '#10b981',
  cyan: '#06b6d4',
  blue: '#2563eb',
  violet: '#7c3aed',
  magenta: '#db2777',
  gray: '#64748b',
};

export function resolveAvatarColor(raw?: string): GrokbotAvatarColor {
  if (raw && (GBOT_AVATAR_COLORS as readonly string[]).includes(raw)) {
    return raw as GrokbotAvatarColor;
  }
  return 'blue';
}

export function resolveAvatarShape(raw?: string): GrokbotAvatarShape {
  if (raw && (GBOT_AVATAR_SHAPES as readonly string[]).includes(raw)) {
    return raw as GrokbotAvatarShape;
  }
  return 'gem';
}

export function formatVersionBadge(version: string | null | undefined): string {
  if (!version) return 'Installed';
  const trimmed = version.trim();
  if (!trimmed) return 'Installed';
  return /^\d/.test(trimmed) ? `v${trimmed}` : trimmed;
}

export const STEP_META: ReadonlyArray<{ num: WizardStep; short: string; title: string }> = [
  { num: 1, short: 'System', title: 'System Check' },
  { num: 2, short: 'Sign In', title: 'Sign In to GrokBot' },
  { num: 3, short: 'Bot', title: 'Create or Reuse Bot' },
  { num: 4, short: 'Skill Pack', title: 'Inject xploreos-compass Skill Pack' },
  { num: 5, short: 'Test Drive', title: 'Teacher Coaching & MCP Test Drive' },
];
