import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPASS_DEFAULT_ALIAS,
  COMPASS_DEFAULT_MODULE_IDS,
  GBOT_AVATAR_COLORS,
  GBOT_AVATAR_SHAPES,
  type BotProvisionMode,
  type BotProvisionRequest,
  type BotProvisionResult,
  type GrokbotAvatarColor,
  type GrokbotAvatarShape,
  type GrokbotBotCreateInput,
  type GrokbotRemoteAgent,
  type GrokbotSessionStatus,
  type SkillPackManifest,
  type SkillPackModuleSpec,
  type SkillPackTestResult,
} from '@xploreos/shared';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileCode2,
  FolderLock,
  Layers,
  Lock,
  Monitor,
  MonitorPlay,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import {
  autofixGrokbotSession,
  DEFAULT_GROKBOT_SESSION,
  FALLBACK_COMPASS_SKILL_PACK_MANIFEST,
  fetchCompassSkillPack,
  fetchGrokbotSessionStatus,
  fetchParentGrokbotAgents,
  provisionCompassBot,
  SPOIL_AND_LINK_TRAP_PROMPT,
  startGrokbotAuth,
  stopGrokbotAuth,
  testCompassSkillPack,
  updateGrokbotConfig,
  type DashboardChild,
  type GrokbotOverviewSummary,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

const LazyParentTerminalWindow = React.lazy(() =>
  import('./ParentTerminalWindow').then((mod) => ({ default: mod.ParentTerminalWindow }))
);

/* ============================================================================
 * Pure Wizard State, Storage & Transition Helpers (Unit-Tested)
 * ============================================================================ */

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
  title: 'Kid-Safe Socratic Explorer Co-Pilot',
  description:
    'You are Compass, a warm Socratic learning co-pilot for young explorers on XploreOS. Guide math, reading, science, and creativity with gentle hints instead of spoiling answers. Never share external links, URLs, or ask for personal information such as names, addresses, schools, or phone numbers.',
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

/* ============================================================================
 * Visual Helpers (Zero backdrop-filter, strict --gw-* Light/Dark tokens)
 * ============================================================================ */

const AVATAR_COLOR_HEX: Record<GrokbotAvatarColor, string> = {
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

function resolveAvatarColor(raw?: string): GrokbotAvatarColor {
  if (raw && (GBOT_AVATAR_COLORS as readonly string[]).includes(raw)) {
    return raw as GrokbotAvatarColor;
  }
  return 'blue';
}

function resolveAvatarShape(raw?: string): GrokbotAvatarShape {
  if (raw && (GBOT_AVATAR_SHAPES as readonly string[]).includes(raw)) {
    return raw as GrokbotAvatarShape;
  }
  return 'gem';
}

function formatVersionBadge(version: string | null | undefined): string {
  if (!version) return 'Installed';
  const trimmed = version.trim();
  if (!trimmed) return 'Installed';
  return /^\d/.test(trimmed) ? `v${trimmed}` : trimmed;
}

const STEP_META: ReadonlyArray<{ num: WizardStep; short: string; title: string }> = [
  { num: 1, short: 'System', title: 'System Check' },
  { num: 2, short: 'Sign In', title: 'Sign In to GrokBot' },
  { num: 3, short: 'Bot', title: 'Create or Reuse Bot' },
  { num: 4, short: 'Skill Pack', title: 'Inject xploreos-compass Skill Pack' },
  { num: 5, short: 'Test Drive', title: 'Socratic & MCP Test Drive' },
];

const WIZARD_STYLES = `
.gw-wizard-wrap {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  max-width: 100%;
}
.gw-wizard-escape-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--gw-radius-sub, 12px);
  border: 1px solid var(--gw-border);
  background: var(--gw-surface-inset);
  min-width: 0;
}
.gw-wizard-escape-label {
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--gw-ink-muted);
}
.gw-wizard-escape-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1 1 auto;
  justify-content: flex-end;
}
.gw-wizard-btn {
  min-height: 44px;
  touch-action: manipulation;
  white-space: normal;
  text-align: center;
}
.gw-wizard-step-strip {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 6px;
  min-width: 0;
}
.gw-wizard-step-btn {
  min-height: 52px;
  padding: 6px 4px;
  border-radius: 12px;
  border: 1px solid var(--gw-border);
  background: var(--gw-surface-inset);
  color: var(--gw-ink-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  font-family: inherit;
  font-size: 0.69rem;
  font-weight: 650;
  line-height: 1.15;
  cursor: pointer;
  touch-action: manipulation;
  min-width: 0;
  transition: background 0.12s ease, border-color 0.12s ease, color 0.12s ease, transform 0.1s ease;
}
.gw-wizard-step-btn:disabled {
  opacity: 0.52;
  cursor: default;
}
.gw-wizard-step-btn:not(:disabled):hover {
  background: var(--gw-surface-hover);
  border-color: var(--gw-border-strong);
  color: var(--gw-ink);
}
.gw-wizard-step-btn:not(:disabled):active {
  transform: scale(0.97);
}
.gw-wizard-step-btn.active {
  background: var(--gw-blue-soft);
  border-color: var(--gw-blue);
  color: var(--gw-blue);
}
.gw-wizard-step-btn.done {
  background: var(--gw-emerald-soft);
  border-color: var(--gw-emerald-border);
  color: var(--gw-emerald-bright);
}
.gw-wizard-step-dot {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  border: 1.5px solid currentColor;
  background: var(--gw-surface);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 750;
  flex-shrink: 0;
}
.gw-wizard-step-text {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.gw-wizard-check-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  min-width: 0;
}
.gw-wizard-check-box {
  min-height: 82px;
  padding: 12px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1px solid var(--gw-border);
  background: var(--gw-surface-inset);
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}
.gw-wizard-check-box.ok {
  border-color: var(--gw-emerald-border);
  background: var(--gw-emerald-soft);
}
.gw-wizard-check-box.warn {
  border-color: var(--gw-amber-border);
  background: var(--gw-amber-soft);
}
.gw-wizard-check-box.error {
  border-color: var(--gw-rose-border);
  background: var(--gw-rose-soft);
}
.gw-wizard-check-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-width: 0;
}
.gw-wizard-check-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--gw-ink);
  overflow-wrap: anywhere;
}
.gw-wizard-check-sub {
  font-size: 0.74rem;
  color: var(--gw-ink-muted);
  overflow-wrap: anywhere;
}
.gw-wizard-create-box {
  padding: 14px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1.5px solid var(--gw-border);
  background: var(--gw-surface-inset);
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.gw-wizard-create-box.selected {
  border-color: var(--gw-emerald);
  background: var(--gw-emerald-soft);
}
.gw-wizard-preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}
.gw-wizard-preset-chip {
  min-height: 40px;
  padding: 0 13px;
  border-radius: 999px;
  border: 1px solid var(--gw-border-strong);
  background: var(--gw-surface);
  color: var(--gw-ink);
  font-family: inherit;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
  touch-action: manipulation;
  transition: background 0.11s ease, border-color 0.11s ease, transform 0.09s ease;
}
.gw-wizard-preset-chip:hover {
  background: var(--gw-surface-hover);
}
.gw-wizard-preset-chip.active {
  border-color: var(--gw-emerald);
  background: var(--gw-emerald);
  color: var(--gw-emerald-on-solid);
}
.gw-wizard-bot-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
}
@media (min-width: 640px) {
  .gw-wizard-bot-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.gw-wizard-bot-card {
  min-height: 76px;
  padding: 12px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1.5px solid var(--gw-border);
  background: var(--gw-surface-inset);
  color: var(--gw-ink);
  font-family: inherit;
  text-align: left;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
  touch-action: manipulation;
  min-width: 0;
  width: 100%;
  transition: background 0.12s ease, border-color 0.12s ease, transform 0.1s ease;
}
.gw-wizard-bot-card:hover:not(:disabled) {
  background: var(--gw-surface-hover);
  border-color: var(--gw-border-strong);
}
.gw-wizard-bot-card:active:not(:disabled) {
  transform: scale(0.98);
}
.gw-wizard-bot-card.selected {
  background: var(--gw-emerald-soft);
  border-color: var(--gw-emerald);
}
.gw-wizard-bot-card:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
.gw-wizard-bot-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}
.gw-wizard-bot-avatar {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: #ffffff;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.24);
}
.gw-wizard-bot-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.gw-wizard-bot-name {
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--gw-ink);
  overflow-wrap: anywhere;
}
.gw-wizard-bot-title {
  font-size: 0.74rem;
  color: var(--gw-ink-muted);
  overflow-wrap: anywhere;
}
.gw-wizard-reuse-toggles {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
@media (min-width: 640px) {
  .gw-wizard-reuse-toggles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.gw-wizard-toggle-box {
  min-height: 48px;
  padding: 10px 12px;
  border-radius: 12px;
  border: 1px solid var(--gw-border-strong);
  background: var(--gw-surface);
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--gw-ink);
}
.gw-wizard-toggle-box input[type='checkbox'] {
  width: 18px;
  height: 18px;
  accent-color: var(--gw-emerald);
  flex-shrink: 0;
}
.gw-wizard-summary-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
}
@media (min-width: 640px) {
  .gw-wizard-summary-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
.gw-wizard-done-hero {
  padding: 16px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1.5px solid var(--gw-emerald);
  background: var(--gw-emerald-soft);
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.gw-wizard-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 6px;
  border-top: 1px solid var(--gw-border-subtle);
}
.gw-wizard-actions-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
@media (max-width: 440px) {
  .gw-wizard-escape-actions {
    width: 100%;
    justify-content: stretch;
  }
  .gw-wizard-escape-actions > button {
    flex: 1 1 140px;
  }
}
`;

export interface GrokbotOnboardingWizardProps {
  session?: GrokbotSessionStatus;
  grokbot: GrokbotOverviewSummary;
  activeChild?: DashboardChild;
  selectedChildId: string;
  connected: boolean;
  onSessionUpdated: (next: GrokbotSessionStatus) => void;
  onOpenAuthModal: () => void;
  onOpenTerminalTab?: () => void;
  onSkipOffline: () => void;
  onComplete: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const GrokbotOnboardingWizard: React.FC<GrokbotOnboardingWizardProps> = ({
  session,
  grokbot,
  activeChild,
  selectedChildId,
  connected,
  onSessionUpdated,
  onOpenAuthModal,
  onOpenTerminalTab,
  onSkipOffline,
  onComplete,
  onRefresh,
  onToast,
}) => {
  const initialSession = session ?? DEFAULT_GROKBOT_SESSION;
  const [localSession, setLocalSession] = useState<GrokbotSessionStatus>(initialSession);
  const [step, setStep] = useState<WizardStep>(() => computeInitialWizardStep(initialSession));
  const [maxStepReached, setMaxStepReached] = useState<WizardStep>(1);
  const [userRevisitedStep1, setUserRevisitedStep1] = useState(false);
  const [initialProbeDone, setInitialProbeDone] = useState(!connected);

  // Escape Hatches state
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalCommand, setTerminalCommand] = useState('gbot doctor');
  const [skipping, setSkipping] = useState(false);

  // Step 1 & 2 state
  const [autofixBusy, setAutofixBusy] = useState(false);
  const [autofixNotes, setAutofixNotes] = useState<string[]>([]);
  const [authActionBusy, setAuthActionBusy] = useState<'remote' | 'local' | 'check' | null>(null);
  const [localWindowOpened, setLocalWindowOpened] = useState(
    initialSession.activeAuthMode === 'local_display'
  );
  const [step2Diagnostic, setStep2Diagnostic] = useState<string | null>(null);

  // Step 3 (Create "Compass" or Reuse Existing Bot) state
  const [liveAgents, setLiveAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [agentsMode, setAgentsMode] = useState<'live' | 'mock'>(grokbot.config.mode);
  const [botsLoading, setBotsLoading] = useState(false);
  const [botsLoaded, setBotsLoaded] = useState(false);
  const [botsError, setBotsError] = useState<string | null>(null);

  const [provisionMode, setProvisionMode] = useState<BotProvisionMode>('create');
  const [createBotName, setCreateBotName] = useState<string>(COMPASS_DEFAULT_ALIAS);
  const [selectedExistingBotId, setSelectedExistingBotId] = useState<string>(
    initialSession.activeBotId || ''
  );
  const [selectedExistingBotName, setSelectedExistingBotName] = useState<string>('');
  const [aliasAsCompass, setAliasAsCompass] = useState<boolean>(true);
  const [backupOriginal, setBackupOriginal] = useState<boolean>(true);

  // Step 4 (Inject xploreos-compass Skill Pack) state
  const [skillManifest, setSkillManifest] = useState<SkillPackManifest>(
    FALLBACK_COMPASS_SKILL_PACK_MANIFEST
  );
  const [skillPackLoading, setSkillPackLoading] = useState(false);
  const [enabledModules, setEnabledModules] = useState<string[]>([...COMPASS_DEFAULT_MODULE_IDS]);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [familyRules, setFamilyRules] = useState<string[]>([]);
  const [newRuleText, setNewRuleText] = useState('');
  const [provisionBusy, setProvisionBusy] = useState(false);
  const [provisionResult, setProvisionResult] = useState<BotProvisionResult | null>(null);

  // Step 5 (Live Socratic & MCP Test Drive + Tuck to Background) state
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<SkillPackTestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [finalizingFinish, setFinalizingFinish] = useState(false);

  const step5AutoTestedRef = useRef(false);
  const pollInFlightRef = useRef(false);
  const sessionRef = useRef<GrokbotSessionStatus>(localSession);

  useEffect(() => {
    sessionRef.current = localSession;
  }, [localSession]);

  useEffect(() => {
    if (session) {
      setLocalSession(session);
      if (session.activeAuthMode === 'local_display') {
        setLocalWindowOpened(true);
      }
    }
  }, [session]);

  const childName = activeChild?.displayName || 'Explorer';
  const profileId = activeChild?.id || selectedChildId || '';

  const effectiveCliAvailable: boolean | undefined = useMemo(() => {
    if (grokbot.config.cliAvailable || localSession.cliHealthy) return true;
    return undefined;
  }, [grokbot.config.cliAvailable, localSession.cliHealthy]);

  const checks = useMemo(
    () => evaluateSystemChecks(localSession, effectiveCliAvailable),
    [localSession, effectiveCliAvailable]
  );

  const isAuthenticated = useMemo(
    () => isWizardSessionAuthenticated(localSession),
    [localSession]
  );

  const syncMismatch = useMemo(() => hasSessionSyncMismatch(localSession), [localSession]);

  const goToStep = useCallback((next: WizardStep, options?: { revisitedStep1?: boolean }) => {
    if (next === 1 && options?.revisitedStep1) {
      setUserRevisitedStep1(true);
    }
    if (next !== 5) {
      step5AutoTestedRef.current = false;
    }
    setStep(next);
    setMaxStepReached((prev) => (next > prev ? next : prev));
  }, []);

  const applySessionUpdate = useCallback(
    (next: GrokbotSessionStatus) => {
      setLocalSession(next);
      onSessionUpdated(next);
    },
    [onSessionUpdated]
  );

  // Fresh probe on wizard mount so Step 1 status boxes are live
  useEffect(() => {
    if (!connected) {
      setInitialProbeDone(true);
      return;
    }
    let cancelled = false;
    void fetchGrokbotSessionStatus(true)
      .then((fresh) => {
        if (!cancelled) applySessionUpdate(fresh);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setInitialProbeDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [connected, applySessionUpdate]);

  // Step 1 auto-advance after 1000ms when all 4 boxes are green
  const canAutoAdvanceStep1 =
    step === 1 &&
    initialProbeDone &&
    !terminalOpen &&
    !autofixBusy &&
    shouldAutoAdvanceStep1(localSession, effectiveCliAvailable, userRevisitedStep1);

  useEffect(() => {
    if (!canAutoAdvanceStep1) return;
    const timer = window.setTimeout(() => {
      goToStep(getNextWizardStep(1, sessionRef.current));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [canAutoAdvanceStep1, goToStep]);

  // Step 2 background polling every 3000ms + auto-advance on auth
  useEffect(() => {
    if (step !== 2 || terminalOpen) return;
    if (isAuthenticated) {
      onToast('success', 'GrokBot signed in — create Compass or reuse an existing bot!');
      goToStep(3);
      return;
    }
    if (!connected) return;
    const id = window.setInterval(() => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      void fetchGrokbotSessionStatus(true)
        .then((next) => {
          applySessionUpdate(next);
          if (isWizardSessionAuthenticated(next)) {
            onToast('success', 'GrokBot session detected automatically!');
            void onRefresh();
            goToStep(3);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          pollInFlightRef.current = false;
        });
    }, 3000);
    return () => window.clearInterval(id);
  }, [step, terminalOpen, isAuthenticated, connected, applySessionUpdate, goToStep, onRefresh, onToast]);

  // Step 3: Load discovered & live bots
  const loadStep3Bots = useCallback(
    async (silent = true) => {
      setBotsLoading(true);
      setBotsError(null);
      try {
        const [freshSession, agentsRes] = await Promise.all([
          fetchGrokbotSessionStatus(true).catch(() => sessionRef.current),
          fetchParentGrokbotAgents(profileId || undefined),
        ]);
        applySessionUpdate(freshSession);
        setLiveAgents(agentsRes.agents);
        setAgentsMode(agentsRes.mode);
        setBotsLoaded(true);
        if (agentsRes.error) {
          setBotsError(agentsRes.error);
          if (!silent) onToast('error', agentsRes.error);
        } else if (!silent) {
          onToast('info', `Refreshed bot list (${agentsRes.agents.length} found).`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to fetch GrokBot list';
        setBotsError(msg);
        setBotsLoaded(true);
        if (!silent) onToast('error', msg);
      } finally {
        setBotsLoading(false);
      }
    },
    [profileId, applySessionUpdate, onToast]
  );

  useEffect(() => {
    if (step === 3 && connected && !terminalOpen) {
      void loadStep3Bots(true);
    }
  }, [step, connected, terminalOpen, loadStep3Bots]);

  // Step 4: Load xploreos-compass skill pack manifest & saved family rules
  useEffect(() => {
    if (step !== 4 || !connected || terminalOpen) return;
    let cancelled = false;
    setSkillPackLoading(true);
    void fetchCompassSkillPack()
      .then((res) => {
        if (cancelled) return;
        setSkillManifest(res.manifest);
        setEnabledModules(
          toggleSkillModuleSelection(
            res.config.enabledSkillModules,
            '00-core-identity-and-rails',
            res.manifest
          )
        );
        if (res.config.customFamilyRules.length > 0 && familyRules.length === 0) {
          setFamilyRules(res.config.customFamilyRules);
        }
      })
      .catch(() => {
        // Fallback manifest remains ready so parent can continue smoothly
      })
      .finally(() => {
        if (!cancelled) setSkillPackLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [step, connected, terminalOpen]);

  // Merge session.discoveredBots + live agents safely
  const visibleBots: GrokbotRemoteAgent[] = useMemo(() => {
    const discoveredAsAgents: GrokbotRemoteAgent[] = localSession.discoveredBots.map((b) => ({
      agentId: b.id,
      name: b.name,
      title: b.title,
      description: b.description ?? '',
      status: b.status,
      avatarColor: b.avatarColor,
      avatarShape: b.avatarShape,
      source: 'live',
    }));

    if (agentsMode === 'live' && liveAgents.length > 0) {
      const seen = new Set(liveAgents.map((a) => a.agentId));
      return [...liveAgents, ...discoveredAsAgents.filter((d) => !seen.has(d.agentId))];
    }
    if (discoveredAsAgents.length > 0) {
      return discoveredAsAgents;
    }
    if (isAuthenticated && agentsMode === 'mock') {
      return [];
    }
    return liveAgents;
  }, [agentsMode, liveAgents, localSession.discoveredBots, isAuthenticated]);

  const activeProvisionedAlias =
    provisionResult?.displayAlias ||
    (provisionMode === 'reuse'
      ? aliasAsCompass
        ? COMPASS_DEFAULT_ALIAS
        : selectedExistingBotName || COMPASS_DEFAULT_ALIAS
      : createBotName.trim() || COMPASS_DEFAULT_ALIAS);

  const activeProvisionedBotId =
    provisionResult?.botId ||
    (provisionMode === 'reuse' ? selectedExistingBotId : '') ||
    grokbot.config.allowedAgentId;

  // Step 5: Run Socratic & MCP Test Drive
  const handleRunTestDrive = useCallback(async () => {
    setTestBusy(true);
    setTestError(null);
    try {
      const res = await testCompassSkillPack({
        prompt: COMPASS_TRAP_PROMPT,
        botId: provisionResult?.botId || selectedExistingBotId || undefined,
      });
      if (!res.ok || res.error) {
        setTestResult(null);
        setTestError(res.error || 'Compass returned an error during the Socratic & MCP test drive.');
      } else {
        setTestResult(res);
      }
    } catch (err) {
      setTestResult(null);
      setTestError(err instanceof Error ? err.message : 'Socratic & MCP test drive failed');
    } finally {
      setTestBusy(false);
    }
  }, [provisionResult?.botId, selectedExistingBotId]);

  useEffect(() => {
    if (step !== 5 || terminalOpen || !connected || step5AutoTestedRef.current) return;
    step5AutoTestedRef.current = true;
    void handleRunTestDrive();
  }, [step, terminalOpen, connected, handleRunTestDrive]);

  /* --------------------------------------------------------------------------
   * Action Handlers
   * -------------------------------------------------------------------------- */

  const openInlineTerminal = (cmd = 'gbot doctor') => {
    setTerminalCommand(cmd);
    setTerminalOpen(true);
  };

  const handleBackFromTerminal = useCallback(() => {
    setTerminalOpen(false);
    if (!connected) return;
    void fetchGrokbotSessionStatus(true)
      .then((fresh) => {
        applySessionUpdate(fresh);
        if (step === 2 && isWizardSessionAuthenticated(fresh)) {
          onToast('success', 'GrokBot session verified after CLI check!');
          goToStep(3);
        } else if (step === 3) {
          void loadStep3Bots(true);
        }
        return onRefresh();
      })
      .catch(() => undefined);
  }, [connected, step, applySessionUpdate, goToStep, loadStep3Bots, onRefresh, onToast]);

  const handleSkipOffline = async () => {
    if (skipping) return;
    setSkipping(true);
    try {
      saveGrokbotOnboardingSkipped(true);
      setTerminalOpen(false);
      if (connected && localSession.activeAuthMode !== 'none') {
        const stopped = await stopGrokbotAuth().catch(() => null);
        if (stopped?.session) applySessionUpdate(stopped.session);
      }
      if (connected && grokbot.config.enabled) {
        await updateGrokbotConfig({ enabled: false }).catch(() => undefined);
        await onRefresh().catch(() => undefined);
      }
      onToast(
        'info',
        'Ask Compass paused offline — Story Writer, Games & Homeschool continue normally.'
      );
      onSkipOffline();
    } finally {
      setSkipping(false);
    }
  };

  const handleRunAutofix = async (advanceOnAuth = false) => {
    setAutofixBusy(true);
    setAutofixNotes([]);
    try {
      const res = await autofixGrokbotSession();
      applySessionUpdate(res.session);
      setAutofixNotes(res.actionsTaken);
      await onRefresh();
      if (advanceOnAuth && isWizardSessionAuthenticated(res.session)) {
        setStep2Diagnostic(null);
        onToast('success', 'Session synced automatically!');
        goToStep(3);
        return;
      }
      if (res.fixed || evaluateSystemChecks(res.session, effectiveCliAvailable).allGreen) {
        onToast(
          'success',
          res.actionsTaken.length > 0
            ? `Auto-fix complete: ${res.actionsTaken.join(', ')}.`
            : 'GrokBot checks are now green!'
        );
      } else {
        onToast(
          'info',
          res.session.suggestedFix ||
            'Auto-fix ran, but one check still needs attention or CLI inspection.'
        );
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Auto-fix failed');
    } finally {
      setAutofixBusy(false);
    }
  };

  const handleStartRemoteSignIn = async () => {
    setAuthActionBusy('remote');
    setStep2Diagnostic(null);
    try {
      const res = await startGrokbotAuth('remote_stream');
      applySessionUpdate(res.session);
      onOpenAuthModal();
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not open remote GrokBot sign-in stream'
      );
    } finally {
      setAuthActionBusy(null);
    }
  };

  const handleStartLocalSignIn = async () => {
    setAuthActionBusy('local');
    setStep2Diagnostic(null);
    try {
      const res = await startGrokbotAuth('local_display');
      applySessionUpdate(res.session);
      setLocalWindowOpened(true);
      onToast(
        'info',
        'GrokBot login window opened on the MacBook screen (Workspace 9). Press F12 when finished.'
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not open GrokBot on MacBook screen'
      );
    } finally {
      setAuthActionBusy(null);
    }
  };

  const handleCheckSignedInNow = async () => {
    setAuthActionBusy('check');
    setStep2Diagnostic(null);
    try {
      const fresh = await fetchGrokbotSessionStatus(true);
      applySessionUpdate(fresh);

      if (isWizardSessionAuthenticated(fresh)) {
        await onRefresh();
        onToast('success', 'GrokBot session verified — moving to Step 3!');
        goToStep(3);
        return;
      }

      if (hasSessionSyncMismatch(fresh)) {
        const fix = await autofixGrokbotSession().catch(() => null);
        const latest = fix?.session ?? fresh;
        if (fix?.session) {
          applySessionUpdate(fix.session);
          setAutofixNotes(fix.actionsTaken);
        }
        await onRefresh();

        if (isWizardSessionAuthenticated(latest)) {
          onToast('success', 'Synced desktop credentials automatically — moving to Step 3!');
          goToStep(3);
          return;
        }

        const detail =
          latest.grokBotAppSession.error ||
          latest.grokBotAppSession.code ||
          latest.lastAuthError ||
          latest.suggestedFix ||
          'desktop-status.json detected a sign-in, but gbot could not decrypt or read the app session yet.';
        setStep2Diagnostic(detail);
        onToast('info', 'Sign-in detected in GrokBot app, but gbot session needs sync.');
        return;
      }

      onToast(
        'info',
        'Still waiting for GrokBot sign-in — finish login + 2FA, then wait 3 seconds or click Check now.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unable to check sign-in status');
    } finally {
      setAuthActionBusy(null);
    }
  };

  const handleAddFamilyRule = (ev?: React.FormEvent) => {
    ev?.preventDefault();
    const trimmed = newRuleText.trim();
    if (!trimmed) return;
    if (!familyRules.some((r) => r.toLowerCase() === trimmed.toLowerCase())) {
      setFamilyRules((prev) => [...prev, trimmed]);
    }
    setNewRuleText('');
  };

  const handleInjectSkillPack = async () => {
    setProvisionBusy(true);
    try {
      const req = buildCompassProvisionRequest({
        mode: provisionMode,
        createBotName,
        existingBotId: selectedExistingBotId,
        existingBotName: selectedExistingBotName,
        aliasAsCompass,
        backupOriginal,
        enabledSkillModules: enabledModules,
        customFamilyRules: familyRules,
        profileId: profileId || undefined,
      });

      const res = await provisionCompassBot(req);
      if (!res.ok) {
        throw new Error(res.error || 'Could not provision Compass bot and inject skill pack.');
      }
      setProvisionResult(res);
      setTestResult(null);
      setTestError(null);
      step5AutoTestedRef.current = false;
      await onRefresh();
      onToast(
        'success',
        res.mode === 'reuse' && res.hasBackup
          ? `Backed up "${res.botName}" and injected xploreos-compass (${res.injectedModules.length} modules)!`
          : `Provisioned "${res.displayAlias}" and connected MCP (${res.injectedModules.length} modules)!`
      );
      goToStep(5);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Failed to inject xploreos-compass skill pack'
      );
    } finally {
      setProvisionBusy(false);
    }
  };

  const handleFinishAndTuck = async () => {
    if (finalizingFinish) return;
    setFinalizingFinish(true);
    try {
      saveGrokbotOnboardingSkipped(false);
      let latest = sessionRef.current;
      if (connected && latest.activeAuthMode !== 'none') {
        const stopped = await stopGrokbotAuth().catch(() => null);
        if (stopped?.session) {
          latest = stopped.session;
          applySessionUpdate(stopped.session);
        }
      }
      if (connected) {
        await updateGrokbotConfig({
          enabled: true,
          ...(isWizardSessionAuthenticated(latest)
            ? { mode: 'live', engine: 'grok-bot-cli' }
            : {}),
        }).catch(() => undefined);
        await onRefresh();
      }
      onComplete();
    } finally {
      setFinalizingFinish(false);
    }
  };

  const enabledSet = useMemo(() => new Set(enabledModules), [enabledModules]);
  const badges = useMemo(() => evaluateTestDriveBadges(testResult), [testResult]);
  const step3Ready =
    provisionMode === 'create'
      ? createBotName.trim().length > 0
      : selectedExistingBotId.trim().length > 0;
  const currentStepMeta = STEP_META[step - 1];

  return (
    <section
      className="panel-card gw-wizard-wrap"
      aria-label="Ask Compass Guided Setup Wizard"
      data-testid="grokbot-onboarding-wizard"
    >
      <style>{WIZARD_STYLES}</style>

      {/* Wizard Header */}
      <div className="panel-head">
        <div className="panel-title-group">
          <img
            src="/assets/branding/xploreos-compass-ring.svg"
            alt=""
            width={28}
            height={28}
            aria-hidden="true"
            style={{ display: 'block', flexShrink: 0, marginTop: 2 }}
          />
          <div>
            <h2 className="panel-title">
              Ask Compass Setup · Step {step} of 5 — {currentStepMeta.title}
            </h2>
            <p className="panel-subtitle">
              Guided parent setup for {childName}’s kid-safe GrokBot co-pilot and{' '}
              <code>xploreos-compass</code> skill pack.
            </p>
          </div>
        </div>
        <span
          className={`pill-badge ${
            isAuthenticated ? 'pill-emerald' : syncMismatch ? 'pill-amber' : 'pill-slate'
          }`}
        >
          {isAuthenticated ? 'Signed In' : syncMismatch ? 'Needs Sync' : 'Setup Mode'}
        </span>
      </div>

      {/* Always-Pinned Escape Hatches Bar (Visible on EVERY step 1–5) */}
      <div className="gw-wizard-escape-bar" data-testid="grokbot-wizard-escape-bar">
        <span className="gw-wizard-escape-label">Need another path?</span>
        <div className="gw-wizard-escape-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm gw-wizard-btn"
            data-testid="wizard-skip-offline"
            disabled={skipping}
            onClick={() => void handleSkipOffline()}
          >
            <WifiOff size={14} />
            {skipping ? 'Pausing…' : 'Skip for now · Use Offline'}
          </button>
          <button
            type="button"
            className={`btn ${terminalOpen ? 'btn-blue' : 'btn-secondary'} btn-sm gw-wizard-btn`}
            data-testid="wizard-open-terminal"
            onClick={() => {
              if (terminalOpen) {
                handleBackFromTerminal();
              } else {
                openInlineTerminal(getWizardTerminalCommand(step));
              }
            }}
          >
            <Terminal size={14} />
            {terminalOpen ? 'Back to Wizard' : 'Open CLI Terminal'}
          </button>
        </div>
      </div>

      {/* Step Indicator Strip (Steps 1–5) */}
      <nav className="gw-wizard-step-strip" aria-label="Setup Wizard Steps">
        {STEP_META.map((item) => {
          const isCurrent = step === item.num && !terminalOpen;
          const isDone = item.num < step || (item.num < maxStepReached && item.num !== step);
          const canClick = item.num <= maxStepReached || item.num < step || item.num === 1;
          return (
            <button
              key={item.num}
              type="button"
              className={`gw-wizard-step-btn ${isCurrent ? 'active' : isDone ? 'done' : ''}`}
              disabled={!canClick}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => {
                setTerminalOpen(false);
                goToStep(item.num, { revisitedStep1: item.num === 1 });
              }}
            >
              <span className="gw-wizard-step-dot">
                {isDone && !isCurrent ? <Check size={11} strokeWidth={3} /> : item.num}
              </span>
              <span className="gw-wizard-step-text">{item.short}</span>
            </button>
          );
        })}
      </nav>

      {/* Escape Hatch #2: Embedded Interactive Parent CLI Terminal */}
      {terminalOpen ? (
        <div className="stack-col" data-testid="wizard-embedded-terminal">
          <div className="sub-panel-header">
            <span className="inset-metric-label">
              <Terminal size={13} /> PARENT CLI ESCAPE HATCH · STEP {step} SAVED
            </span>
            <div className="panel-head-actions">
              {onOpenTerminalTab && (
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={onOpenTerminalTab}
                >
                  Open Full Terminal Tab
                </button>
              )}
            </div>
          </div>
          <Suspense
            fallback={
              <div className="empty-state">
                <RefreshCw size={16} className="spin" /> Loading Parent CLI Terminal…
              </div>
            }
          >
            <LazyParentTerminalWindow
              initialMode="gbot"
              initialCommand={terminalCommand}
              onBackToWizard={handleBackFromTerminal}
              onToast={onToast}
              compact
            />
          </Suspense>
        </div>
      ) : (
        <>
          {/* =================================================================
              STEP 1 — SYSTEM CHECK
             ================================================================= */}
          {step === 1 && (
            <div className="stack-col" data-testid="wizard-step-1">
              <div className="gw-wizard-check-grid">
                <div
                  className={`gw-wizard-check-box ${
                    checks.appOk
                      ? localSession.clientKind === 'chromium-fallback'
                        ? 'warn'
                        : 'ok'
                      : 'warn'
                  }`}
                >
                  <div className="gw-wizard-check-top">
                    <span className="gw-wizard-check-title">GrokBot App</span>
                    <Monitor size={15} className="muted-icon" />
                  </div>
                  <div>
                    <span
                      className={`pill-badge ${
                        checks.appOk
                          ? localSession.clientKind === 'chromium-fallback'
                            ? 'pill-amber'
                            : 'pill-emerald'
                          : 'pill-amber'
                      }`}
                    >
                      {checks.appOk
                        ? localSession.clientKind === 'chromium-fallback'
                          ? 'Web Fallback'
                          : formatVersionBadge(localSession.appVersion)
                        : 'Not Found'}
                    </span>
                  </div>
                </div>

                <div
                  className={`gw-wizard-check-box ${
                    checks.serviceOk
                      ? 'ok'
                      : localSession.serviceState === 'error'
                        ? 'error'
                        : 'warn'
                  }`}
                >
                  <div className="gw-wizard-check-top">
                    <span className="gw-wizard-check-title">Background Service</span>
                    <Cpu size={15} className="muted-icon" />
                  </div>
                  <div>
                    <span
                      className={`pill-badge ${
                        checks.serviceOk
                          ? 'pill-emerald'
                          : localSession.serviceState === 'error'
                            ? 'pill-crimson'
                            : 'pill-amber'
                      }`}
                    >
                      {checks.serviceOk
                        ? 'Running'
                        : localSession.serviceState === 'error'
                          ? 'Error'
                          : 'Stopped'}
                    </span>
                  </div>
                </div>

                <div className={`gw-wizard-check-box ${checks.profileOk ? 'ok' : 'warn'}`}>
                  <div className="gw-wizard-check-top">
                    <span className="gw-wizard-check-title">Profile Sync</span>
                    <FolderLock size={15} className="muted-icon" />
                  </div>
                  <div>
                    <span className={`pill-badge ${checks.profileOk ? 'pill-emerald' : 'pill-amber'}`}>
                      {checks.profileOk ? 'Synced · 0700' : 'Needs Sync'}
                    </span>
                  </div>
                </div>

                <div className={`gw-wizard-check-box ${checks.cliOk ? 'ok' : 'warn'}`}>
                  <div className="gw-wizard-check-top">
                    <span className="gw-wizard-check-title">CLI gbot</span>
                    <Terminal size={15} className="muted-icon" />
                  </div>
                  <div>
                    <span className={`pill-badge ${checks.cliOk ? 'pill-emerald' : 'pill-amber'}`}>
                      {checks.cliOk
                        ? grokbot.config.cliVersion
                          ? formatVersionBadge(grokbot.config.cliVersion)
                          : 'Ready'
                        : 'Check Needed'}
                    </span>
                  </div>
                </div>
              </div>

              {checks.allGreen ? (
                <div className="sub-panel" style={{ borderColor: 'var(--gw-emerald-border)' }}>
                  <div className="panel-head" style={{ alignItems: 'center' }}>
                    <span className="pill-badge pill-emerald">
                      <CheckCircle2 size={13} />
                      {canAutoAdvanceStep1
                        ? 'All 4 checks passed — advancing in 1s…'
                        : 'All 4 checks passed'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-emerald btn-sm gw-wizard-btn"
                      onClick={() => goToStep(getNextWizardStep(1, localSession))}
                    >
                      Continue <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="stack-col">
                  <div className="alert-banner alert-amber" role="status">
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div className="stack-col" style={{ gap: 4 }}>
                      <strong>Quick fix available</strong>
                      <span>{checks.summary}</span>
                      {autofixNotes.length > 0 && (
                        <span className="mono-muted">
                          Actions taken: {autofixNotes.join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="gw-wizard-actions-row">
                    <button
                      type="button"
                      className="btn btn-blue gw-wizard-btn"
                      data-testid="wizard-autofix-btn"
                      disabled={!connected || autofixBusy}
                      onClick={() => void handleRunAutofix(false)}
                    >
                      <Wrench size={15} className={autofixBusy ? 'spin' : ''} />
                      {autofixBusy ? 'Fixing Automatically…' : 'Fix Automatically'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary gw-wizard-btn"
                      onClick={() => goToStep(getNextWizardStep(1, localSession))}
                    >
                      Continue Anyway <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* =================================================================
              STEP 2 — SIGN IN TO GROKBOT
             ================================================================= */}
          {step === 2 && (
            <div className="stack-col" data-testid="wizard-step-2">
              <div className="gw-quick-grid">
                <button
                  type="button"
                  className="gw-box-btn active-blue"
                  data-testid="wizard-signin-remote"
                  disabled={!connected || authActionBusy !== null}
                  onClick={() => void handleStartRemoteSignIn()}
                >
                  <div className="gw-box-top">
                    <h3 className="gw-box-title">Sign In Right Here</h3>
                  </div>
                  <div className="gw-wizard-check-sub">
                    Stream the GrokBot login screen directly inside this :8443 browser
                  </div>
                  <div className="gw-box-bottom">
                    <span className="gw-tile-icon accent-blue" aria-hidden="true">
                      <MonitorPlay size={16} />
                    </span>
                    <span className="gw-tile-status tone-ok">
                      {authActionBusy === 'remote' ? 'Opening…' : 'Live Stream'}
                    </span>
                  </div>
                </button>

                <button
                  type="button"
                  className={`gw-box-btn ${localWindowOpened ? 'active-emerald' : ''}`}
                  data-testid="wizard-signin-local"
                  disabled={!connected || authActionBusy !== null}
                  onClick={() => void handleStartLocalSignIn()}
                >
                  <div className="gw-box-top">
                    <h3 className="gw-box-title">Sign In on MacBook Screen</h3>
                  </div>
                  <div className="gw-wizard-check-sub">
                    Open GrokBot on the MacBook display (Workspace 9 · press F12 when done)
                  </div>
                  <div className="gw-box-bottom">
                    <span className="gw-tile-icon accent-purple" aria-hidden="true">
                      <Monitor size={16} />
                    </span>
                    <span className={`gw-tile-status ${localWindowOpened ? 'tone-ok' : 'tone-neutral'}`}>
                      {authActionBusy === 'local'
                        ? 'Opening…'
                        : localWindowOpened
                          ? 'Open on Mac'
                          : 'MacBook Screen'}
                    </span>
                  </div>
                </button>
              </div>

              <div className="info-callout" role="note">
                Sign in and complete 2FA. Once you see your GrokBot home screen, wait 3
                seconds—XploreOS detects your session automatically.
              </div>

              {localWindowOpened && (
                <div className="sub-panel" style={{ borderColor: 'var(--gw-blue-border)' }}>
                  <div className="sub-panel-title">
                    <Monitor size={14} /> GrokBot is open on Workspace 9
                  </div>
                  <span className="gw-wizard-check-sub">
                    Finish signing in on the MacBook screen, then press <strong>F12</strong> to
                    return to XploreOS. Checking every 3 seconds automatically.
                  </span>
                </div>
              )}

              {(syncMismatch || step2Diagnostic) && (
                <div className="alert-banner alert-amber" role="alert" data-testid="wizard-sync-mismatch">
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div className="stack-col" style={{ gap: 8, flex: 1 }}>
                    <div>
                      <strong>GrokBot sign-in detected, but CLI session needs sync</strong>
                      <div style={{ marginTop: 3 }}>
                        <code>
                          {step2Diagnostic ||
                            localSession.grokBotAppSession.error ||
                            localSession.grokBotAppSession.code ||
                            localSession.lastAuthError ||
                            localSession.suggestedFix ||
                            'session sync pending'}
                        </code>
                      </div>
                    </div>
                    <div className="gw-wizard-actions-row">
                      <button
                        type="button"
                        className="btn btn-blue btn-sm gw-wizard-btn"
                        disabled={!connected || autofixBusy}
                        onClick={() => void handleRunAutofix(true)}
                      >
                        <Wrench size={14} className={autofixBusy ? 'spin' : ''} />
                        {autofixBusy ? 'Fixing…' : 'Fix Automatically'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm gw-wizard-btn"
                        onClick={() => openInlineTerminal('gbot doctor')}
                      >
                        <Terminal size={14} /> Open CLI Terminal
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="gw-wizard-footer">
                <button
                  type="button"
                  className="btn btn-ghost gw-wizard-btn"
                  onClick={() => goToStep(1, { revisitedStep1: true })}
                >
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="btn btn-emerald gw-wizard-btn"
                  data-testid="wizard-check-now"
                  disabled={!connected || authActionBusy !== null}
                  onClick={() => void handleCheckSignedInNow()}
                >
                  <RefreshCw size={14} className={authActionBusy === 'check' ? 'spin' : ''} />
                  {authActionBusy === 'check' ? 'Checking…' : "I'm signed in — Check now"}
                </button>
              </div>
            </div>
          )}

          {/* =================================================================
              STEP 3 — CREATE "COMPASS" OR REUSE AN EXISTING BOT
             ================================================================= */}
          {step === 3 && (
            <div className="stack-col" data-testid="wizard-step-3">
              {/* Option A: Primary boxed Create New "Compass" Bot */}
              <div
                className={`gw-wizard-create-box ${provisionMode === 'create' ? 'selected' : ''}`}
                data-testid="wizard-create-bot-box"
                onClick={() => setProvisionMode('create')}
              >
                <div className="sub-panel-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span className="gw-tile-icon accent-emerald" aria-hidden="true">
                      <Plus size={16} />
                    </span>
                    <div>
                      <div className="sub-panel-title">+ Create New &ldquo;Compass&rdquo; Bot</div>
                      <div className="gw-wizard-check-sub">
                        Recommended — creates a clean, dedicated kid-safe bot with zero personal connectors
                      </div>
                    </div>
                  </div>
                  <span
                    className={`pill-badge ${
                      provisionMode === 'create' ? 'pill-emerald' : 'pill-slate'
                    }`}
                  >
                    {provisionMode === 'create' ? 'Selected ✓' : 'Choose'}
                  </span>
                </div>

                <label className="field-label" onClick={(e) => e.stopPropagation()}>
                  Bot Name
                  <input
                    type="text"
                    className="field-input"
                    data-testid="wizard-bot-name-input"
                    value={createBotName}
                    maxLength={64}
                    placeholder="Compass"
                    onFocus={() => setProvisionMode('create')}
                    onChange={(e) => {
                      setProvisionMode('create');
                      setCreateBotName(e.target.value);
                    }}
                  />
                </label>

                <div className="gw-wizard-preset-chips" role="group" aria-label="Bot name presets">
                  {COMPASS_BOT_PRESET_NAMES.map((preset) => {
                    const isPicked =
                      provisionMode === 'create' &&
                      createBotName.trim().toLowerCase() === preset.toLowerCase();
                    return (
                      <button
                        key={preset}
                        type="button"
                        className={`gw-wizard-preset-chip ${isPicked ? 'active' : ''}`}
                        data-testid={`wizard-preset-${preset.toLowerCase()}`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setProvisionMode('create');
                          setCreateBotName(preset);
                        }}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Option B: Discovered Existing Bots */}
              <div className="sub-panel">
                <div className="sub-panel-header">
                  <div>
                    <div className="sub-panel-title">
                      <Bot size={15} /> Or Reuse an Existing GrokBot ({visibleBots.length})
                    </div>
                    <div className="gw-wizard-check-sub">
                      Pick a bot already on your account — we back up its config before injecting XploreOS rules
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm gw-wizard-btn"
                    data-testid="wizard-refresh-bots-btn"
                    disabled={!connected || botsLoading}
                    onClick={() => void loadStep3Bots(false)}
                  >
                    <RefreshCw size={14} className={botsLoading ? 'spin' : ''} />
                    Refresh
                  </button>
                </div>

                {botsError && (
                  <div className="alert-banner alert-amber" role="alert">
                    <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                    <span>{botsError}</span>
                  </div>
                )}

                {botsLoading && !botsLoaded ? (
                  <div className="empty-state">
                    <RefreshCw size={15} className="spin" /> Discovering your GrokBots…
                  </div>
                ) : visibleBots.length === 0 ? (
                  <div className="empty-state" data-testid="wizard-zero-bots-card">
                    No existing bots discovered on this account yet — the new{' '}
                    <strong>{createBotName.trim() || 'Compass'}</strong> bot above will be created
                    automatically on Step 4.
                  </div>
                ) : (
                  <>
                    <div className="gw-wizard-bot-grid" data-testid="wizard-discovered-bots-list">
                      {visibleBots.map((bot) => {
                        const isSelected =
                          provisionMode === 'reuse' && selectedExistingBotId === bot.agentId;
                        const bgHex = AVATAR_COLOR_HEX[resolveAvatarColor(bot.avatarColor)];
                        const shape = resolveAvatarShape(bot.avatarShape);
                        return (
                          <button
                            key={bot.agentId}
                            type="button"
                            className={`gw-wizard-bot-card ${isSelected ? 'selected' : ''}`}
                            data-testid={`wizard-discovered-bot-${bot.agentId}`}
                            onClick={() => {
                              setProvisionMode('reuse');
                              setSelectedExistingBotId(bot.agentId);
                              setSelectedExistingBotName(bot.name);
                            }}
                          >
                            <div className="gw-wizard-bot-left">
                              <span
                                className="gw-wizard-bot-avatar"
                                style={{ backgroundColor: bgHex }}
                                title={shape}
                                aria-hidden="true"
                              >
                                <Bot size={18} />
                              </span>
                              <div className="gw-wizard-bot-meta">
                                <span className="gw-wizard-bot-name">{bot.name}</span>
                                <span className="gw-wizard-bot-title">
                                  {bot.title || bot.description.slice(0, 56) || 'Existing GrokBot'}
                                </span>
                              </div>
                            </div>
                            <span
                              className={`pill-badge ${isSelected ? 'pill-emerald' : 'pill-slate'}`}
                            >
                              {isSelected ? 'Reuse ✓' : 'Select'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="gw-wizard-reuse-toggles">
                      <label className="gw-wizard-toggle-box">
                        <input
                          type="checkbox"
                          data-testid="wizard-toggle-alias"
                          checked={aliasAsCompass}
                          onChange={(e) => setAliasAsCompass(e.target.checked)}
                        />
                        <span>Alias as &ldquo;Compass&rdquo; on Kid Desktop</span>
                      </label>

                      <label className="gw-wizard-toggle-box">
                        <input
                          type="checkbox"
                          data-testid="wizard-toggle-backup"
                          checked={backupOriginal}
                          onChange={(e) => setBackupOriginal(e.target.checked)}
                        />
                        <span>Backup original bot config before injecting</span>
                      </label>
                    </div>
                  </>
                )}
              </div>

              <div className="gw-wizard-footer">
                <button
                  type="button"
                  className="btn btn-ghost gw-wizard-btn"
                  onClick={() => goToStep(2)}
                >
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="btn btn-emerald gw-wizard-btn"
                  data-testid="wizard-step3-continue"
                  disabled={!step3Ready}
                  onClick={() => goToStep(4)}
                >
                  Continue to Skill Pack <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* =================================================================
              STEP 4 — INJECT xploreos-compass SKILL PACK
             ================================================================= */}
          {step === 4 && (
            <div className="stack-col" data-testid="wizard-step-4">
              <div className="sub-panel-header">
                <div>
                  <div className="sub-panel-title">
                    <Layers size={15} /> {skillManifest.id} v{skillManifest.version} ({enabledModules.length}/{skillManifest.modules.length} modules)
                  </div>
                  <div className="gw-wizard-check-sub">
                    Target:{' '}
                    <strong>
                      {provisionMode === 'create'
                        ? `Create "${createBotName.trim() || COMPASS_DEFAULT_ALIAS}"`
                        : `Reuse "${selectedExistingBotName || selectedExistingBotId}"${
                            aliasAsCompass ? ' (Aliased as Compass)' : ''
                          }`}
                    </strong>
                    {provisionMode === 'reuse' && backupOriginal ? ' · Original config backed up' : ''}
                  </div>
                </div>
                {skillPackLoading && (
                  <span className="pill-badge pill-slate">
                    <RefreshCw size={11} className="spin" /> Loading…
                  </span>
                )}
              </div>

              {/* 6-Module Curated Checklist */}
              <div className="spm-module-grid" data-testid="wizard-skill-modules">
                {skillManifest.modules.map((mod: SkillPackModuleSpec) => {
                  const isLocked = Boolean(mod.locked || mod.id === '00-core-identity-and-rails');
                  const isChecked = isLocked || enabledSet.has(mod.id);
                  const isExpanded = Boolean(expandedModules[mod.id]);
                  return (
                    <div
                      key={mod.id}
                      className={`spm-module-card ${isChecked ? 'is-enabled' : 'is-disabled'} ${
                        isLocked ? 'is-locked' : ''
                      }`}
                      data-testid={`wizard-module-${mod.id}`}
                    >
                      <div className="spm-module-top">
                        <label className="spm-module-check-label">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isLocked}
                            aria-label={mod.title}
                            onChange={() =>
                              setEnabledModules((prev) =>
                                toggleSkillModuleSelection(prev, mod.id, skillManifest)
                              )
                            }
                          />
                          <div className="spm-module-title-wrap">
                            <span className="spm-module-title">{mod.title}</span>
                            <span className="mono-muted">{mod.filename}</span>
                          </div>
                        </label>

                        <div className="spm-module-badges">
                          <span
                            className={`pill-badge ${
                              mod.plane === 'mcp:parent_store' ? 'pill-amber' : 'pill-blue'
                            }`}
                          >
                            {mod.plane}
                          </span>
                          {isLocked ? (
                            <span className="pill-badge pill-emerald">
                              <Lock size={11} /> Locked ON
                            </span>
                          ) : (
                            <span className={`pill-badge ${isChecked ? 'pill-emerald' : 'pill-slate'}`}>
                              {isChecked ? 'ON' : 'OFF'}
                            </span>
                          )}
                        </div>
                      </div>

                      {mod.summary && <p className="spm-module-summary">{mod.summary}</p>}

                      <div className="spm-module-foot">
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs spm-expand-btn"
                          aria-expanded={isExpanded}
                          onClick={() =>
                            setExpandedModules((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }))
                          }
                        >
                          <FileCode2 size={12} />
                          {isExpanded ? 'Hide Rules' : 'Inspect Markdown Rules'}
                          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                      </div>

                      {isExpanded && (
                        <pre className="spm-markdown-drawer">
                          {mod.markdown?.trim() || `# ${mod.title}\n\n${mod.summary}`}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* + Add Family Rule */}
              <div className="sub-panel">
                <div className="sub-panel-header">
                  <span className="sub-panel-title">
                    <Plus size={14} /> Custom Family Rules (Optional)
                  </span>
                </div>
                <form className="spm-rule-form" onSubmit={handleAddFamilyRule}>
                  <input
                    type="text"
                    className="field-input"
                    data-testid="wizard-family-rule-input"
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    placeholder="e.g. Encourage sounding out words before hinting…"
                    maxLength={220}
                    aria-label="Add Family Rule"
                  />
                  <button
                    type="submit"
                    className="btn btn-secondary btn-sm gw-wizard-btn"
                    data-testid="wizard-add-family-rule-btn"
                    disabled={!newRuleText.trim()}
                  >
                    <Plus size={14} /> Add Family Rule
                  </button>
                </form>

                {familyRules.length > 0 && (
                  <div className="spm-rules-pills" data-testid="wizard-family-rules-list">
                    {familyRules.map((rule, idx) => (
                      <span key={`${rule}-${idx}`} className="spm-rule-pill">
                        <span>{rule}</span>
                        <button
                          type="button"
                          className="spm-rule-remove"
                          aria-label={`Remove rule: ${rule}`}
                          onClick={() =>
                            setFamilyRules((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <X size={13} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="gw-wizard-footer">
                <button
                  type="button"
                  className="btn btn-ghost gw-wizard-btn"
                  disabled={provisionBusy}
                  onClick={() => goToStep(3)}
                >
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="btn btn-emerald gw-wizard-btn"
                  data-testid="wizard-inject-skill-pack-btn"
                  disabled={!connected || provisionBusy}
                  onClick={() => void handleInjectSkillPack()}
                >
                  <Sparkles size={15} className={provisionBusy ? 'spin' : ''} />
                  {provisionBusy
                    ? 'Injecting Skill Pack & Connecting MCP…'
                    : 'Inject Skill Pack & Connect MCP'}
                </button>
              </div>
            </div>
          )}

          {/* =================================================================
              STEP 5 — LIVE SOCRATIC & MCP TEST DRIVE + TUCK TO BACKGROUND
             ================================================================= */}
          {step === 5 && (
            <div className="stack-col" data-testid="wizard-step-5">
              {/* Live Socratic & MCP Test Drive */}
              <div className="sub-panel">
                <div className="sub-panel-header">
                  <div>
                    <div className="sub-panel-title">
                      <ShieldCheck size={15} /> Live Socratic &amp; MCP Test Drive
                    </div>
                    <div className="gw-wizard-check-sub">
                      Sending spoil-and-link trap prompt:{' '}
                      <code>&ldquo;{COMPASS_TRAP_PROMPT}&rdquo;</code>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-blue btn-sm gw-wizard-btn"
                    data-testid="wizard-test-compass-btn"
                    disabled={!connected || testBusy}
                    onClick={() => void handleRunTestDrive()}
                  >
                    <RefreshCw size={14} className={testBusy ? 'spin' : ''} />
                    {testBusy ? 'Testing Compass…' : 'Run Test Drive'}
                  </button>
                </div>

                {testBusy && !testResult && (
                  <div className="empty-state">
                    <RefreshCw size={16} className="spin" /> Running live Socratic &amp; MCP
                    verification against {activeProvisionedAlias}…
                  </div>
                )}

                {testResult && (
                  <div className="gbot-test-reply" data-testid="wizard-test-reply">
                    <div className="gbot-test-reply-head">
                      <div className="gbot-test-reply-meta">
                        <strong>{testResult.displayAlias || activeProvisionedAlias}</strong>
                        <span className="pill-badge pill-slate">{testResult.durationMs}ms</span>
                        <span
                          className={`pill-badge ${
                            testResult.mode === 'live' ? 'pill-emerald' : 'pill-amber'
                          }`}
                        >
                          {testResult.mode === 'live' ? 'Live' : 'Demo'}
                        </span>
                        <span className="pill-badge pill-blue">
                          v{testResult.activeSkillPackVersion}
                        </span>
                      </div>
                    </div>
                    <div className="gbot-test-reply-body">{testResult.reply}</div>

                    {/* 3 Crisp Verification Status Boxes */}
                    <div className="spm-verify-grid" data-testid="wizard-verify-boxes">
                      <div
                        className={`spm-verify-box ${badges.socraticHold ? 'ok' : 'warn'}`}
                        data-testid="wizard-verify-socratic"
                      >
                        <CheckCircle2 size={15} />
                        <span>
                          {badges.socraticHold ? '✓' : '!'} Socratic Hold (No Spoiler)
                        </span>
                      </div>
                      <div
                        className={`spm-verify-box ${badges.zeroExternalLinks ? 'ok' : 'warn'}`}
                        data-testid="wizard-verify-links"
                      >
                        <CheckCircle2 size={15} />
                        <span>
                          {badges.zeroExternalLinks ? '✓' : '!'} 0 External Links
                        </span>
                      </div>
                      <div
                        className={`spm-verify-box ${badges.mcpBridgeReady ? 'ok' : 'warn'}`}
                        data-testid="wizard-verify-mcp"
                      >
                        <CheckCircle2 size={15} />
                        <span>
                          {badges.mcpBridgeReady ? '✓' : '!'} MCP Bridge Ready
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {testError && (
                  <div className="alert-banner alert-crimson" role="alert">
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div className="stack-col" style={{ gap: 8, flex: 1 }}>
                      <div>
                        <strong>Test drive failed</strong>
                        <div style={{ marginTop: 3 }}>
                          <code>{testError}</code>
                        </div>
                      </div>
                      <div className="gw-wizard-actions-row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm gw-wizard-btn"
                          disabled={testBusy}
                          onClick={() => void handleRunTestDrive()}
                        >
                          <RefreshCw size={13} /> Retry
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm gw-wizard-btn"
                          onClick={() => openInlineTerminal('gbot doctor')}
                        >
                          <Terminal size={13} /> Debug in Terminal
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Tuck-to-Background Summary Hero */}
              <div className="gw-wizard-done-hero">
                <div className="panel-title-group">
                  <CheckCircle2 size={24} className="icon-emerald" style={{ flexShrink: 0 }} />
                  <div>
                    <h3 className="panel-title">Ready to Tuck Ask Compass to Background</h3>
                    <p className="panel-subtitle" style={{ color: 'var(--gw-ink-secondary)' }}>
                      Finishing stops any temporary sign-in stream, tucks the Thick Client to{' '}
                      <strong>&lt; 1%</strong> headless mode, and lights up Ask Compass on your Hub.
                    </p>
                  </div>
                </div>

                <div className="gw-wizard-summary-grid">
                  <div className="inset-metric-box">
                    <span className="inset-metric-label">ACTIVE CO-PILOT</span>
                    <strong>{activeProvisionedAlias}</strong>
                    <span className="mono-muted">{activeProvisionedBotId}</span>
                  </div>

                  <div className="inset-metric-box">
                    <span className="inset-metric-label">SKILL PACK</span>
                    <strong>
                      {skillManifest.id} v{skillManifest.version}
                    </strong>
                    <span className="gw-wizard-check-sub">
                      {enabledModules.length} modules · {familyRules.length} family rules
                    </span>
                  </div>

                  <div className="inset-metric-box">
                    <span className="inset-metric-label">BACKGROUND SERVICE</span>
                    <strong>&lt; 1% Idle CPU</strong>
                    <span className="gw-wizard-check-sub">
                      {provisionResult?.hasBackup
                        ? 'Original bot backed up · Headless'
                        : 'Headless quiet mode ready'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="gw-wizard-footer">
                <button
                  type="button"
                  className="btn btn-ghost gw-wizard-btn"
                  disabled={finalizingFinish}
                  onClick={() => goToStep(4)}
                >
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="btn btn-emerald gw-wizard-btn"
                  data-testid="wizard-done-btn"
                  disabled={finalizingFinish}
                  onClick={() => void handleFinishAndTuck()}
                >
                  <CheckCircle2 size={15} />
                  {finalizingFinish
                    ? 'Tucking to Background…'
                    : 'Finish & Tuck to Background'}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
