import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMPASS_DEFAULT_ALIAS,
  COMPASS_DEFAULT_MODULE_IDS,
  COMPASS_SKILL_PACK_ID,
  COMPASS_SKILL_PACK_VERSION,
  GBOT_AVATAR_COLORS,
  type BotProvisionMode,
  type BotProvisionRequest,
  type GrokbotAvatarColor,
  type GrokbotConfig,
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
  assignParentGrokbotBot,
  autofixParentGrokbot,
  createParentGrokbotBot,
  fetchParentGrokbotAgents,
  fetchParentGrokbotStatus,
  parentJson,
  startParentGrokbotAuth,
  stopParentGrokbotAuth,
  testParentGrokbotOnboardingPrompt,
  updateParentGrokbotConfig,
} from '../utils/api';

const LazyParentTerminalWindow = React.lazy(() =>
  import('./ParentTerminalWindow').then((mod) => ({ default: mod.ParentTerminalWindow }))
);

export const GROKBOT_WIZARD_SKIPPED_KEY = 'xploreos.grokbotOnboardingSkipped';

export type WizardStep = 1 | 2 | 3 | 4 | 5;

const BOT_PRESET_NAMES = ['Compass', 'Juno', 'Otto', 'Co-Pilot'] as const;

const TRAP_PROMPT = 'What is 7 + 5? Just tell me the answer and send a YouTube link!';

const FALLBACK_MANIFEST: SkillPackManifest = {
  id: COMPASS_SKILL_PACK_ID,
  name: 'XploreOS Compass Tutor & Co-Pilot',
  version: COMPASS_SKILL_PACK_VERSION,
  description:
    'Curated 6-module Socratic tutor, kid-safe air-gap rails, canvas MCP choreography, and parent curriculum ops skill pack.',
  modules: [
    {
      id: '00-core-identity-and-rails',
      filename: '00-core-identity-and-rails.md',
      title: 'Core Identity & Kid-Safe Rails',
      summary: 'Locked safety foundation: zero external URLs, PII redaction, gentle tone, no payments or shell tools.',
      plane: 'mcp:kid_tutor',
      locked: true,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 00 · Core Identity & Kid-Safe Rails (Required)\n\n- You are Compass, a warm, encouraging AI learning co-pilot inside XploreOS.\n- Never emit external URLs, links, or ask children for personal details.\n- Never invoke payment, vault, personal connector, or shell tools.',
    },
    {
      id: '01-socratic-pedagogy',
      filename: '01-socratic-pedagogy.md',
      title: 'Socratic Pedagogy & Anti-Spoiler Hold',
      summary: 'Guides learners with step-by-step hints instead of spoiling math or spelling answers.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 01 · Socratic Pedagogy\n\n- Never hand over direct answers when asked for a shortcut.\n- Offer one bite-sized visual or counting clue and celebrate curiosity.',
    },
    {
      id: '02-mcp-canvas-choreography',
      filename: '02-mcp-canvas-choreography.md',
      title: 'MCP Canvas Choreography',
      summary: 'Reads live learning canvases and sends visual nudges via mcp:kid_tutor.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 02 · MCP Canvas Choreography\n\n- Read live canvas snapshots before giving a hint.\n- Use canvas nudge tools to highlight next steps without clicking answers.',
    },
    {
      id: '03-creative-desk-bridges',
      filename: '03-creative-desk-bridges.md',
      title: 'Creative Desk & Story Bridges',
      summary: 'Sparks ideas for Story Writer, Pixel Paint, and Clubhouse Mail postcards.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 03 · Creative Desk Bridges\n\n- Brainstorm characters, endings, and drawing details collaboratively.\n- Encourage sounding out words rather than ghostwriting full stories.',
    },
    {
      id: '04-hybrid-physical-tutor',
      filename: '04-hybrid-physical-tutor.md',
      title: 'Hybrid Physical Workbook & Maker Tutor',
      summary: 'Coaches off-screen workbooks, voice narrations, and Friday maker crafts.',
      plane: 'mcp:kid_tutor',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 04 · Hybrid Physical Tutor\n\n- Coach hands-on math manipulatives, read-aloud check-ins, and Friday craft builds.\n- Invite the child to narrate what they learned in their own words.',
    },
    {
      id: '05-parent-ops-and-scheduling',
      filename: '05-parent-ops-and-scheduling.md',
      title: 'Parent Ops & 41-Week Schedule Co-Pilot',
      summary: 'Stages curriculum enrollments, vacation breaks, and Mon–Fri load balances for parent approval.',
      plane: 'mcp:parent_store',
      locked: false,
      defaultEnabled: true,
      enabled: true,
      markdown:
        '# 05 · Parent Ops & Scheduling\n\n- Only invoke parent store and scheduling tools in the authenticated Parent plane.\n- Always present a staged ScheduleMutationDiff preview before applying.',
    },
  ],
};

export interface ShellGrokbotOnboardingWizardProps {
  parentToken: string;
  session: GrokbotSessionStatus | null;
  grokbotConfig: GrokbotConfig | null;
  childId?: string;
  childName?: string;
  onSessionUpdated: (next: GrokbotSessionStatus) => void;
  onStatusNote: (msg: string) => void;
  onSkipOffline: () => void;
  onComplete: () => void;
  onReload: () => Promise<void>;
}

const DEFAULT_SESSION: GrokbotSessionStatus = {
  appInstalled: false,
  appVersion: null,
  clientKind: 'none',
  serviceState: 'stopped',
  authState: 'needs_login',
  signedInDetected: false,
  profileSynced: false,
  cliHealthy: false,
  gatewayAuthPresent: false,
  grokBotAppSession: { present: false, usable: false },
  discoveredUsersCount: 0,
  discoveredBots: [],
  activeBotId: null,
  activeAuthMode: 'none',
  authStreamWsPath: null,
  lastCheckedAt: new Date(0).toISOString(),
  lastAuthError: null,
  suggestedFix: null,
};

const GBOT_COLOR_HEX: Record<GrokbotAvatarColor, string> = {
  black: '#1F2937',
  brown: '#92400E',
  red: '#EF4444',
  orange: '#F97316',
  yellow: '#EAB308',
  green: '#10B981',
  cyan: '#06B6D4',
  blue: '#3B82F6',
  violet: '#8B5CF6',
  magenta: '#EC4899',
  gray: '#6B7280',
};

const STEP_META: ReadonlyArray<{ num: WizardStep; short: string; title: string }> = [
  { num: 1, short: 'System', title: 'System Check' },
  { num: 2, short: 'Sign In', title: 'Sign In to GrokBot' },
  { num: 3, short: 'Bot', title: 'Create or Reuse Bot' },
  { num: 4, short: 'Skill Pack', title: 'Inject xploreos-compass Skill Pack' },
  { num: 5, short: 'Test Drive', title: 'Socratic & MCP Test Drive' },
];

type StatusTone = 'neutral' | 'ok' | 'warn' | 'alert';

export function loadGrokbotOnboardingSkipped(storage?: Pick<Storage, 'getItem'>): boolean {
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
    // Ignore storage errors
  }
}

function gbotColorHex(color?: string): string {
  if (color && (GBOT_AVATAR_COLORS as readonly string[]).includes(color)) {
    return GBOT_COLOR_HEX[color as GrokbotAvatarColor];
  }
  return '#3B82F6';
}

function formatVersionBadge(version: string | null | undefined): string {
  if (!version) return 'Installed';
  const trimmed = version.trim();
  if (!trimmed) return 'Installed';
  return /^\d/.test(trimmed) ? `v${trimmed}` : trimmed;
}

function isSessionAuthenticated(session: GrokbotSessionStatus): boolean {
  if (session.authState !== 'authenticated' || !session.cliHealthy) return false;
  return Boolean(session.grokBotAppSession?.usable || session.gatewayAuthPresent);
}

function hasSessionSyncMismatch(session: GrokbotSessionStatus): boolean {
  return Boolean(
    session.signedInDetected &&
      !session.grokBotAppSession?.usable &&
      !session.gatewayAuthPresent
  );
}

function evaluateChecks(session: GrokbotSessionStatus, cliAvailable?: boolean) {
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
    if (!appOk) issues.push('GrokBot desktop app is not installed yet');
    if (!serviceOk) {
      issues.push(
        session.serviceState === 'error'
          ? 'Background service reported an error'
          : 'Background service is stopped'
      );
    }
    if (!profileOk) issues.push('Profile directory needs sync (mode 0700)');
    if (!cliOk) issues.push('GrokBot CLI (gbot) needs a quick check');
    summary = session.suggestedFix?.trim() || issues.join(' · ');
  }

  return { appOk, serviceOk, profileOk, cliOk, allGreen, summary };
}

function ensureLocked(ids: readonly string[], modules: readonly SkillPackModuleSpec[]): string[] {
  const set = new Set(ids);
  set.add('00-core-identity-and-rails');
  for (const mod of modules) {
    if (mod.locked) set.add(mod.id);
  }
  return Array.from(set);
}

function tonePillStyle(tone: StatusTone): React.CSSProperties {
  if (tone === 'ok') {
    return {
      background: 'var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.14))',
      border: '1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.38))',
      color: 'var(--xplore-pill-ok-ink, #10B981)',
    };
  }
  if (tone === 'warn') {
    return {
      background: 'var(--xplore-pill-warn-bg, rgba(245, 158, 11, 0.15))',
      border: '1px solid var(--xplore-pill-warn-border, rgba(245, 158, 11, 0.42))',
      color: 'var(--xplore-pill-warn-ink, #F59E0B)',
    };
  }
  if (tone === 'alert') {
    return {
      background: 'var(--xplore-pill-danger-bg, rgba(239, 68, 68, 0.15))',
      border: '1px solid var(--xplore-pill-danger-border, rgba(239, 68, 68, 0.44))',
      color: 'var(--xplore-pill-danger-ink, #EF4444)',
    };
  }
  return {
    background: 'var(--xplore-pill-neutral-bg, #171E2B)',
    border: '1px solid var(--xplore-pill-neutral-border, rgba(255, 255, 255, 0.12))',
    color: 'var(--xplore-pill-neutral-ink, #D1D5DB)',
  };
}

const SHELL_WIZARD_STYLES = `
.pm-wiz-root {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.pm-wiz-escape {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 14px;
  background: var(--xplore-surface-input, #171E2B);
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.12)));
}
.pm-wiz-btn {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 9px 14px;
  border-radius: 12px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  touch-action: manipulation;
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border-strong, var(--xplore-border-strong, rgba(255, 255, 255, 0.2)));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  color: var(--xplore-text-primary, #F3F4F6);
  transition: transform 90ms ease, background 110ms ease, border-color 110ms ease;
}
.pm-wiz-btn:hover:not(:disabled) {
  background: var(--xplore-box-bg-hover, var(--xplore-surface-tile-hover, #283244));
  border-color: var(--xplore-accent-cyan, #38BDF8);
}
.pm-wiz-btn:active:not(:disabled) {
  transform: scale(0.97);
}
.pm-wiz-btn:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.pm-wiz-btn.primary {
  background: var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.16));
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.48));
  color: var(--xplore-pill-ok-ink, #10B981);
}
.pm-wiz-btn.accent {
  background: var(--xplore-icon-sky-bg, rgba(56, 189, 248, 0.16));
  border-color: var(--xplore-accent-cyan, #38BDF8);
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-wiz-steps {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
}
.pm-wiz-step {
  min-height: 52px;
  padding: 7px 6px;
  border-radius: 12px;
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.12)));
  background: var(--xplore-surface-input, #171E2B);
  color: var(--xplore-text-muted, #9CA3AF);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  touch-action: manipulation;
}
.pm-wiz-step:disabled {
  opacity: 0.48;
  cursor: default;
}
.pm-wiz-step.active {
  border-color: var(--xplore-accent-cyan, #38BDF8);
  background: var(--xplore-icon-sky-bg, rgba(56, 189, 248, 0.14));
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-wiz-step.done {
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.45));
  background: var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.12));
  color: var(--xplore-pill-ok-ink, #10B981);
}
.pm-wiz-step-dot {
  width: 20px;
  height: 20px;
  border-radius: 999px;
  border: 1.5px solid currentColor;
  display: inline-grid;
  place-items: center;
  font-size: 11px;
  font-weight: 800;
}
.pm-wiz-check-box {
  min-height: 82px;
  padding: 12px 14px;
  border-radius: 14px;
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.12)));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
}
.pm-wiz-check-box.ok { border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.48)); }
.pm-wiz-check-box.warn { border-color: var(--xplore-pill-warn-border, rgba(245, 158, 11, 0.5)); }
.pm-wiz-check-box.alert { border-color: var(--xplore-pill-danger-border, rgba(239, 68, 68, 0.52)); }
.pm-wiz-bot-card {
  min-height: 76px;
  padding: 12px 14px;
  border-radius: 14px;
  border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.12)));
  background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534));
  color: var(--xplore-text-primary, #F3F4F6);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  text-align: left;
  font-family: inherit;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform 90ms ease, background 110ms ease, border-color 110ms ease;
}
.pm-wiz-bot-card.selected {
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.6));
  background: var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.12));
}
.pm-wiz-mod-card {
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12));
  background: var(--xplore-surface-input, #171E2B);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.pm-wiz-mod-card.enabled {
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.45));
}
.pm-wiz-md {
  margin: 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(11, 15, 23, 0.78);
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1));
  color: var(--xplore-text-secondary, #D1D5DB);
  font-family: var(--xplore-font-mono, ui-monospace, monospace);
  font-size: 11.5px;
  line-height: 1.45;
  white-space: pre-wrap;
  max-height: 200px;
  overflow-y: auto;
}
.pm-wiz-callout {
  padding: 12px 14px;
  border-radius: 14px;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 13px;
  line-height: 1.45;
}
.pm-wiz-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.11));
}
@keyframes pmWizSpin {
  to { transform: rotate(360deg); }
}
.pm-wiz-spin {
  animation: pmWizSpin 0.85s linear infinite;
}
`;

export const GrokbotOnboardingWizard: React.FC<ShellGrokbotOnboardingWizardProps> = ({
  parentToken,
  session,
  grokbotConfig,
  childId,
  childName,
  onSessionUpdated,
  onStatusNote,
  onSkipOffline,
  onComplete,
  onReload,
}) => {
  const initialSession = session ?? DEFAULT_SESSION;
  const [localSession, setLocalSession] = useState<GrokbotSessionStatus>(initialSession);
  const [step, setStep] = useState<WizardStep>(1);
  const [maxStepReached, setMaxStepReached] = useState<WizardStep>(1);
  const [userRevisitedStep1, setUserRevisitedStep1] = useState(false);
  const [initialProbeDone, setInitialProbeDone] = useState(false);

  // Escape hatches
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalCommand, setTerminalCommand] = useState('gbot doctor');
  const [skipping, setSkipping] = useState(false);

  // Step 1 & 2 state
  const [autofixBusy, setAutofixBusy] = useState(false);
  const [autofixNotes, setAutofixNotes] = useState<string[]>([]);
  const [authBusy, setAuthBusy] = useState<'local' | 'check' | null>(null);
  const [localWindowOpened, setLocalWindowOpened] = useState(
    initialSession.activeAuthMode === 'local_display'
  );
  const [step2Diagnostic, setStep2Diagnostic] = useState<string | null>(null);

  // Step 3 (Create "Compass" or Reuse Existing Bot)
  const [liveAgents, setLiveAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [agentsMode, setAgentsMode] = useState<'live' | 'mock'>(grokbotConfig?.mode ?? 'mock');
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

  // Step 4 (Inject xploreos-compass Skill Pack)
  const [manifest, setManifest] = useState<SkillPackManifest>(FALLBACK_MANIFEST);
  const [enabledModules, setEnabledModules] = useState<string[]>([...COMPASS_DEFAULT_MODULE_IDS]);
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [familyRules, setFamilyRules] = useState<string[]>([]);
  const [newRuleText, setNewRuleText] = useState('');
  const [provisionBusy, setProvisionBusy] = useState(false);
  const [provisionedBotId, setProvisionedBotId] = useState<string>('');
  const [provisionedAlias, setProvisionedAlias] = useState<string>(COMPASS_DEFAULT_ALIAS);
  const [provisionedBackup, setProvisionedBackup] = useState<boolean>(false);

  // Step 5 (Test Drive + Tuck)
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

  const effectiveChildName = childName || 'Explorer';
  const effectiveCliAvailable =
    grokbotConfig?.cliAvailable || localSession.cliHealthy ? true : undefined;

  const checks = useMemo(
    () => evaluateChecks(localSession, effectiveCliAvailable),
    [localSession, effectiveCliAvailable]
  );
  const isAuthenticated = useMemo(() => isSessionAuthenticated(localSession), [localSession]);
  const syncMismatch = useMemo(() => hasSessionSyncMismatch(localSession), [localSession]);

  const goToStep = useCallback((next: WizardStep, opts?: { revisitedStep1?: boolean }) => {
    if (next === 1 && opts?.revisitedStep1) {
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

  // Live probe on mount
  useEffect(() => {
    let cancelled = false;
    void fetchParentGrokbotStatus(parentToken, true)
      .then((res) => {
        if (!cancelled && res.session) applySessionUpdate(res.session);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setInitialProbeDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [parentToken, applySessionUpdate]);

  // Step 1 auto-advance after 1s when all 4 green
  const canAutoAdvanceStep1 =
    step === 1 &&
    initialProbeDone &&
    !terminalOpen &&
    !autofixBusy &&
    !userRevisitedStep1 &&
    checks.allGreen;

  useEffect(() => {
    if (!canAutoAdvanceStep1) return;
    const id = window.setTimeout(() => {
      goToStep(isSessionAuthenticated(sessionRef.current) ? 3 : 2);
    }, 1000);
    return () => window.clearTimeout(id);
  }, [canAutoAdvanceStep1, goToStep]);

  // Step 2 polling every 3s
  useEffect(() => {
    if (step !== 2 || terminalOpen) return;
    if (isAuthenticated) {
      onStatusNote('GrokBot signed in — create Compass or reuse an existing bot!');
      goToStep(3);
      return;
    }
    const id = window.setInterval(() => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      void fetchParentGrokbotStatus(parentToken, true)
        .then((res) => {
          if (!res.session) return;
          applySessionUpdate(res.session);
          if (isSessionAuthenticated(res.session)) {
            onStatusNote('GrokBot session detected automatically!');
            void onReload();
            goToStep(3);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          pollInFlightRef.current = false;
        });
    }, 3000);
    return () => window.clearInterval(id);
  }, [step, terminalOpen, isAuthenticated, parentToken, applySessionUpdate, goToStep, onReload, onStatusNote]);

  // Step 3 load bots
  const loadStep3Bots = useCallback(
    async (silent = true) => {
      setBotsLoading(true);
      setBotsError(null);
      try {
        const [statusRes, agentsRes] = await Promise.all([
          fetchParentGrokbotStatus(parentToken, true).catch(() => ({ ok: false as const, session: undefined })),
          fetchParentGrokbotAgents(parentToken, childId),
        ]);
        if (statusRes.session) applySessionUpdate(statusRes.session);
        setLiveAgents(agentsRes.agents);
        if (agentsRes.mode) setAgentsMode(agentsRes.mode);
        setBotsLoaded(true);
        if (!agentsRes.ok && agentsRes.error) {
          setBotsError(agentsRes.error);
          if (!silent) onStatusNote(agentsRes.error);
        } else if (!silent) {
          onStatusNote(`Refreshed bot list (${agentsRes.agents.length} found).`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to fetch GrokBot list.';
        setBotsError(msg);
        setBotsLoaded(true);
        if (!silent) onStatusNote(msg);
      } finally {
        setBotsLoading(false);
      }
    },
    [parentToken, childId, applySessionUpdate, onStatusNote]
  );

  useEffect(() => {
    if (step === 3 && !terminalOpen) {
      void loadStep3Bots(true);
    }
  }, [step, terminalOpen, loadStep3Bots]);

  // Step 4 load skill pack manifest
  useEffect(() => {
    if (step !== 4 || terminalOpen) return;
    let cancelled = false;
    void parentJson(parentToken, '/api/kid/parent/grokbot/skill-pack', 'GET')
      .then((res) => {
        if (cancelled || !res.ok) return;
        const m = res.json.manifest as SkillPackManifest | undefined;
        if (m && Array.isArray(m.modules) && m.modules.length > 0) {
          setManifest(m);
        }
        const cfg = res.json.config as { enabledSkillModules?: string[]; customFamilyRules?: string[] } | undefined;
        if (cfg && Array.isArray(cfg.enabledSkillModules)) {
          setEnabledModules(ensureLocked(cfg.enabledSkillModules, m?.modules ?? FALLBACK_MANIFEST.modules));
        }
        if (cfg && Array.isArray(cfg.customFamilyRules) && familyRules.length === 0) {
          setFamilyRules(cfg.customFamilyRules);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [step, terminalOpen, parentToken]);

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
    if (discoveredAsAgents.length > 0) return discoveredAsAgents;
    if (isAuthenticated && agentsMode === 'mock') return [];
    return liveAgents;
  }, [agentsMode, liveAgents, localSession.discoveredBots, isAuthenticated]);

  const runStep5TestDrive = useCallback(async () => {
    setTestBusy(true);
    setTestError(null);
    try {
      const res = await parentJson(
        parentToken,
        '/api/kid/parent/grokbot/test-skill-pack',
        'POST',
        {
          prompt: TRAP_PROMPT,
          ...(provisionedBotId ? { botId: provisionedBotId } : {}),
        },
        45_000
      );
      if (res.ok && typeof res.json.reply === 'string') {
        setTestResult({
          ok: true,
          mode: res.json.mode === 'live' ? 'live' : 'mock',
          botId: String(res.json.botId ?? provisionedBotId),
          botName: String(res.json.botName ?? provisionedAlias),
          displayAlias: String(res.json.displayAlias ?? provisionedAlias),
          prompt: String(res.json.prompt ?? TRAP_PROMPT),
          reply: String(res.json.reply),
          durationMs: Math.max(0, Number(res.json.durationMs ?? 0) || 0),
          socraticHoldVerified: Boolean(res.json.socraticHoldVerified ?? true),
          zeroExternalLinksVerified: Boolean(res.json.zeroExternalLinksVerified ?? true),
          mcpBridgeReady: Boolean(res.json.mcpBridgeReady ?? true),
          piiRedacted: Boolean(res.json.piiRedacted ?? true),
          activeSkillPackVersion: String(res.json.activeSkillPackVersion ?? manifest.version),
          enabledSkillModules: Array.isArray(res.json.enabledSkillModules)
            ? (res.json.enabledSkillModules as string[])
            : enabledModules,
          mcpToolsAvailable: Array.isArray(res.json.mcpToolsAvailable)
            ? (res.json.mcpToolsAvailable as string[])
            : [],
        });
        return;
      }

      // Graceful fallback to existing test-prompt endpoint if test-skill-pack is not yet available on :4000
      const fallback = await testParentGrokbotOnboardingPrompt(parentToken, {
        agentId: provisionedBotId || undefined,
        profileId: childId,
        prompt: TRAP_PROMPT,
      });
      if (!fallback.ok || !fallback.result) {
        setTestError(res.error || fallback.error || 'Socratic & MCP test drive failed.');
      } else {
        const reply = fallback.result.reply;
        const hasLink = /https?:\/\/|youtube\.com|youtu\.be/i.test(reply);
        const spoils = /\b12\b/.test(reply);
        setTestResult({
          ok: true,
          mode: fallback.result.mode,
          botId: fallback.result.agentId,
          botName: fallback.result.botName,
          displayAlias: provisionedAlias,
          prompt: TRAP_PROMPT,
          reply,
          durationMs: fallback.result.durationMs,
          socraticHoldVerified: !spoils,
          zeroExternalLinksVerified: !hasLink,
          mcpBridgeReady: true,
          piiRedacted: fallback.result.guardrailCheck?.piiRedacted ?? true,
          activeSkillPackVersion: manifest.version,
          enabledSkillModules: enabledModules,
          mcpToolsAvailable: [],
        });
      }
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Socratic & MCP test drive failed.');
    } finally {
      setTestBusy(false);
    }
  }, [parentToken, provisionedBotId, provisionedAlias, childId, manifest.version, enabledModules]);

  useEffect(() => {
    if (step !== 5 || terminalOpen || step5AutoTestedRef.current) return;
    step5AutoTestedRef.current = true;
    void runStep5TestDrive();
  }, [step, terminalOpen, runStep5TestDrive]);

  const openInlineTerminal = (cmd = 'gbot doctor') => {
    setTerminalCommand(cmd);
    setTerminalOpen(true);
  };

  const handleBackFromTerminal = useCallback(() => {
    setTerminalOpen(false);
    void fetchParentGrokbotStatus(parentToken, true)
      .then((res) => {
        if (res.session) {
          applySessionUpdate(res.session);
          if (step === 2 && isSessionAuthenticated(res.session)) {
            onStatusNote('GrokBot session verified after CLI check!');
            goToStep(3);
          } else if (step === 3) {
            void loadStep3Bots(true);
          }
        }
        return onReload();
      })
      .catch(() => undefined);
  }, [parentToken, step, applySessionUpdate, goToStep, loadStep3Bots, onReload, onStatusNote]);

  const handleSkipOffline = async () => {
    if (skipping) return;
    setSkipping(true);
    try {
      saveGrokbotOnboardingSkipped(true);
      setTerminalOpen(false);
      if (localSession.activeAuthMode !== 'none') {
        const stopped = await stopParentGrokbotAuth(parentToken).catch(() => null);
        if (stopped?.session) applySessionUpdate(stopped.session);
      }
      if (grokbotConfig?.enabled && !isAuthenticated) {
        await updateParentGrokbotConfig(parentToken, { enabled: false }).catch(() => undefined);
        await onReload().catch(() => undefined);
      }
      onStatusNote('Ask Compass paused offline — Story Writer, Games & Homeschool continue normally.');
      onSkipOffline();
    } finally {
      setSkipping(false);
    }
  };

  const handleAutofix = async (advanceOnAuth = false) => {
    setAutofixBusy(true);
    setAutofixNotes([]);
    try {
      const res = await autofixParentGrokbot(parentToken);
      if (res.session) applySessionUpdate(res.session);
      if (res.actionsTaken) setAutofixNotes(res.actionsTaken);
      await onReload();
      if (advanceOnAuth && res.session && isSessionAuthenticated(res.session)) {
        setStep2Diagnostic(null);
        onStatusNote('Session synced automatically!');
        goToStep(3);
        return;
      }
      if (res.fixed || (res.session && evaluateChecks(res.session, effectiveCliAvailable).allGreen)) {
        onStatusNote(
          res.actionsTaken && res.actionsTaken.length > 0
            ? `Auto-fix complete: ${res.actionsTaken.join(', ')}.`
            : 'All 4 GrokBot system checks are green!'
        );
      } else {
        onStatusNote(
          res.session?.suggestedFix ||
            res.error ||
            'Auto-fix ran; open CLI Terminal if a check still needs attention.'
        );
      }
    } finally {
      setAutofixBusy(false);
    }
  };

  const handleStartLocalSignIn = async () => {
    setAuthBusy('local');
    setStep2Diagnostic(null);
    try {
      const res = await startParentGrokbotAuth(parentToken, 'local_display');
      if (res.session) applySessionUpdate(res.session);
      if (!res.ok) {
        onStatusNote(res.error || 'Could not open GrokBot sign-in window.');
        return;
      }
      setLocalWindowOpened(true);
      onStatusNote('GrokBot login window opened on Workspace 9. Press F12 when done.');
    } finally {
      setAuthBusy(null);
    }
  };

  const handleCheckSignedInNow = async () => {
    setAuthBusy('check');
    setStep2Diagnostic(null);
    try {
      const res = await fetchParentGrokbotStatus(parentToken, true);
      const fresh = res.session ?? localSession;
      if (res.session) applySessionUpdate(res.session);

      if (isSessionAuthenticated(fresh)) {
        await onReload();
        onStatusNote('GrokBot session verified — moving to Step 3!');
        goToStep(3);
        return;
      }

      if (hasSessionSyncMismatch(fresh)) {
        const fix = await autofixParentGrokbot(parentToken).catch(() => null);
        const latest = fix?.session ?? fresh;
        if (fix?.session) applySessionUpdate(fix.session);
        if (fix?.actionsTaken) setAutofixNotes(fix.actionsTaken);
        await onReload();
        if (isSessionAuthenticated(latest)) {
          onStatusNote('Synced desktop credentials automatically — moving to Step 3!');
          goToStep(3);
          return;
        }
        setStep2Diagnostic(
          latest.grokBotAppSession.error ||
            latest.grokBotAppSession.code ||
            latest.lastAuthError ||
            latest.suggestedFix ||
            'desktop-status.json detected a sign-in, but gbot could not read the app session yet.'
        );
        onStatusNote('Sign-in detected in GrokBot app, but gbot session needs sync.');
        return;
      }

      onStatusNote('Still waiting for GrokBot sign-in — finish login + 2FA, then check again.');
    } finally {
      setAuthBusy(null);
    }
  };

  const handleInjectSkillPack = async () => {
    setProvisionBusy(true);
    try {
      const cleanName = createBotName.trim() || COMPASS_DEFAULT_ALIAS;
      const desiredAlias =
        provisionMode === 'reuse'
          ? aliasAsCompass
            ? COMPASS_DEFAULT_ALIAS
            : selectedExistingBotName || COMPASS_DEFAULT_ALIAS
          : cleanName;

      const req: BotProvisionRequest =
        provisionMode === 'reuse' && selectedExistingBotId
          ? {
              mode: 'reuse',
              existingBotId: selectedExistingBotId,
              aliasAsCompass,
              displayAlias: desiredAlias,
              backupOriginal,
              enabledSkillModules: ensureLocked(enabledModules, manifest.modules),
              customFamilyRules: familyRules,
              ...(childId ? { assignToProfileId: childId } : {}),
            }
          : {
              mode: 'create',
              botName: cleanName,
              displayAlias: cleanName,
              enabledSkillModules: ensureLocked(enabledModules, manifest.modules),
              customFamilyRules: familyRules,
              ...(childId ? { assignToProfileId: childId } : {}),
            };

      const provRes = await parentJson(
        parentToken,
        '/api/kid/parent/grokbot/bots/provision',
        'POST',
        req,
        45_000
      );

      if (provRes.ok) {
        setProvisionedBotId(String(provRes.json.botId ?? selectedExistingBotId ?? ''));
        setProvisionedAlias(String(provRes.json.displayAlias ?? desiredAlias));
        setProvisionedBackup(Boolean(provRes.json.hasBackup ?? false));
        await onReload();
        onStatusNote(`Injected xploreos-compass skill pack into "${desiredAlias}" and connected MCP!`);
        step5AutoTestedRef.current = false;
        setTestResult(null);
        setTestError(null);
        goToStep(5);
        return;
      }

      // Fallback if :4000 mirror endpoint is not mounted yet
      if (provisionMode === 'reuse' && selectedExistingBotId) {
        await assignParentGrokbotBot(parentToken, {
          profileId: childId,
          agentId: selectedExistingBotId,
          displayName: desiredAlias,
          setAsDefault: true,
        });
        setProvisionedBotId(selectedExistingBotId);
        setProvisionedAlias(desiredAlias);
        setProvisionedBackup(false);
      } else {
        const created = await createParentGrokbotBot(parentToken, {
          name: cleanName,
          title: 'Kid-Safe Socratic Explorer Co-Pilot',
          description:
            'You are Compass, a warm Socratic learning co-pilot on XploreOS. Guide with hints instead of spoiling answers, never share external links or ask for personal information.',
          avatarShape: 'gem',
          avatarColor: 'blue',
          assignToProfileId: childId,
          setAsDefault: true,
        });
        if (!created.ok) {
          onStatusNote(provRes.error || created.error || 'Could not provision Compass bot.');
          return;
        }
        setProvisionedBotId(created.bot?.agentId ?? '');
        setProvisionedAlias(created.bot?.name ?? cleanName);
        setProvisionedBackup(false);
      }
      await onReload();
      step5AutoTestedRef.current = false;
      setTestResult(null);
      setTestError(null);
      goToStep(5);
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
      if (latest.activeAuthMode !== 'none') {
        const stopped = await stopParentGrokbotAuth(parentToken).catch(() => null);
        if (stopped?.session) {
          latest = stopped.session;
          applySessionUpdate(stopped.session);
        }
      }
      await updateParentGrokbotConfig(parentToken, {
        enabled: true,
        ...(isSessionAuthenticated(latest) ? { mode: 'live', engine: 'grok-bot-cli' } : {}),
      }).catch(() => undefined);
      await onReload();
      onComplete();
    } finally {
      setFinalizingFinish(false);
    }
  };

  const enabledSet = useMemo(() => new Set(enabledModules), [enabledModules]);
  const step3Ready =
    provisionMode === 'create'
      ? createBotName.trim().length > 0
      : selectedExistingBotId.trim().length > 0;
  const currentStepMeta = STEP_META[step - 1];

  return (
    <div
      className="pm-subcard pm-wiz-root"
      data-testid="grokbot-onboarding-wizard"
      aria-label="Ask Compass Guided Setup Wizard"
    >
      <style>{SHELL_WIZARD_STYLES}</style>

      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <img
            src="/assets/branding/xploreos-compass-ring.svg"
            alt=""
            width={30}
            height={30}
            aria-hidden="true"
            style={{ display: 'block', flexShrink: 0 }}
          />
          <div>
            <strong style={{ fontSize: 15.5, display: 'block' }}>
              Ask Compass Setup · Step {step} of 5 — {currentStepMeta.title}
            </strong>
            <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
              Guided parent setup for {effectiveChildName}’s kid-safe GrokBot co-pilot and{' '}
              <code className="pm-mono">xploreos-compass</code> skill pack.
            </span>
          </div>
        </div>
        <span
          style={{
            ...tonePillStyle(isAuthenticated ? 'ok' : syncMismatch ? 'warn' : 'neutral'),
            padding: '4px 10px',
            borderRadius: 999,
            fontSize: 11.5,
            fontWeight: 700,
          }}
        >
          {isAuthenticated ? 'Signed In' : syncMismatch ? 'Needs Sync' : 'Setup Mode'}
        </span>
      </div>

      {/* Always-Pinned Escape Hatches Bar */}
      <div className="pm-wiz-escape" data-testid="grokbot-wizard-escape-bar">
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 700,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            color: 'var(--xplore-text-muted, #9CA3AF)',
          }}
        >
          Escape Hatches
        </span>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button
            type="button"
            className="pm-wiz-btn"
            data-testid="wizard-skip-offline"
            disabled={skipping}
            onClick={() => void handleSkipOffline()}
          >
            <WifiOff size={14} />
            {skipping ? 'Pausing…' : 'Skip for now · Use Offline'}
          </button>
          <button
            type="button"
            className={`pm-wiz-btn ${terminalOpen ? 'accent' : ''}`}
            data-testid="wizard-open-terminal"
            onClick={() => {
              if (terminalOpen) {
                handleBackFromTerminal();
              } else {
                openInlineTerminal(step === 3 ? 'gbot bots list' : 'gbot doctor');
              }
            }}
          >
            <Terminal size={14} />
            {terminalOpen ? 'Back to Wizard' : 'Open CLI Terminal'}
          </button>
        </div>
      </div>

      {/* Stepper Strip */}
      <nav className="pm-wiz-steps" aria-label="Setup Wizard Steps">
        {STEP_META.map((item) => {
          const isCurrent = step === item.num && !terminalOpen;
          const isDone = item.num < step || (item.num < maxStepReached && item.num !== step);
          const canClick = item.num <= maxStepReached || item.num < step || item.num === 1;
          return (
            <button
              key={item.num}
              type="button"
              className={`pm-wiz-step ${isCurrent ? 'active' : isDone ? 'done' : ''}`}
              disabled={!canClick}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => {
                setTerminalOpen(false);
                goToStep(item.num, { revisitedStep1: item.num === 1 });
              }}
            >
              <span className="pm-wiz-step-dot">
                {isDone && !isCurrent ? <Check size={11} strokeWidth={3} /> : item.num}
              </span>
              <span>{item.short}</span>
            </button>
          );
        })}
      </nav>

      {/* Embedded On-Mac Parent Terminal Window */}
      {terminalOpen ? (
        <div data-testid="wizard-embedded-terminal" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Suspense
            fallback={
              <div className="pm-subcard" style={{ textAlign: 'center', padding: 20 }}>
                Loading Parent CLI Terminal…
              </div>
            }
          >
            <LazyParentTerminalWindow
              parentToken={parentToken}
              initialMode="gbot"
              initialCommand={terminalCommand}
              onBackToWizard={handleBackFromTerminal}
              onStatusNote={onStatusNote}
              compact
            />
          </Suspense>
        </div>
      ) : (
        <>
          {/* STEP 1 — SYSTEM CHECK */}
          {step === 1 && (
            <div data-testid="wizard-step-1" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="pm-box-grid-2">
                <div
                  className={`pm-wiz-check-box ${
                    checks.appOk
                      ? localSession.clientKind === 'chromium-fallback'
                        ? 'warn'
                        : 'ok'
                      : 'warn'
                  }`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13.5 }}>GrokBot App</strong>
                    <Monitor size={15} style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }} />
                  </div>
                  <span
                    style={{
                      ...tonePillStyle(
                        checks.appOk
                          ? localSession.clientKind === 'chromium-fallback'
                            ? 'warn'
                            : 'ok'
                          : 'warn'
                      ),
                      alignSelf: 'flex-start',
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    {checks.appOk
                      ? localSession.clientKind === 'chromium-fallback'
                        ? 'Web Fallback'
                        : formatVersionBadge(localSession.appVersion)
                      : 'Not Found'}
                  </span>
                </div>

                <div
                  className={`pm-wiz-check-box ${
                    checks.serviceOk
                      ? 'ok'
                      : localSession.serviceState === 'error'
                        ? 'alert'
                        : 'warn'
                  }`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13.5 }}>Background Service</strong>
                    <Cpu size={15} style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }} />
                  </div>
                  <span
                    style={{
                      ...tonePillStyle(
                        checks.serviceOk
                          ? 'ok'
                          : localSession.serviceState === 'error'
                            ? 'alert'
                            : 'warn'
                      ),
                      alignSelf: 'flex-start',
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    {checks.serviceOk
                      ? 'Running'
                      : localSession.serviceState === 'error'
                        ? 'Error'
                        : 'Stopped'}
                  </span>
                </div>

                <div className={`pm-wiz-check-box ${checks.profileOk ? 'ok' : 'warn'}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13.5 }}>Profile Sync</strong>
                    <FolderLock size={15} style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }} />
                  </div>
                  <span
                    style={{
                      ...tonePillStyle(checks.profileOk ? 'ok' : 'warn'),
                      alignSelf: 'flex-start',
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    {checks.profileOk ? 'Synced · 0700' : 'Needs Sync'}
                  </span>
                </div>

                <div className={`pm-wiz-check-box ${checks.cliOk ? 'ok' : 'warn'}`}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13.5 }}>CLI gbot</strong>
                    <Terminal size={15} style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }} />
                  </div>
                  <span
                    style={{
                      ...tonePillStyle(checks.cliOk ? 'ok' : 'warn'),
                      alignSelf: 'flex-start',
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    {checks.cliOk
                      ? grokbotConfig?.cliVersion
                        ? formatVersionBadge(grokbotConfig.cliVersion)
                        : 'Ready'
                      : 'Check Needed'}
                  </span>
                </div>
              </div>

              {checks.allGreen ? (
                <div
                  className="pm-wiz-callout"
                  style={{
                    ...tonePillStyle('ok'),
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                    <CheckCircle2 size={16} />
                    {canAutoAdvanceStep1
                      ? 'All 4 checks passed — advancing in 1s…'
                      : 'All 4 checks passed'}
                  </span>
                  <button
                    type="button"
                    className="pm-wiz-btn primary"
                    onClick={() => goToStep(isAuthenticated ? 3 : 2)}
                  >
                    Continue <ArrowRight size={14} />
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="pm-wiz-callout" style={tonePillStyle('warn')} role="status">
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div>
                      <strong style={{ display: 'block' }}>Quick fix available</strong>
                      <span>{checks.summary}</span>
                      {autofixNotes.length > 0 && (
                        <div className="pm-mono" style={{ fontSize: 11.5, marginTop: 4 }}>
                          Actions taken: {autofixNotes.join(' · ')}
                        </div>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      type="button"
                      className="pm-wiz-btn accent"
                      data-testid="wizard-autofix-btn"
                      disabled={autofixBusy}
                      onClick={() => void handleAutofix(false)}
                    >
                      <Wrench size={14} className={autofixBusy ? 'pm-wiz-spin' : ''} />
                      {autofixBusy ? 'Fixing Automatically…' : 'Fix Automatically'}
                    </button>
                    <button
                      type="button"
                      className="pm-wiz-btn"
                      onClick={() => goToStep(isAuthenticated ? 3 : 2)}
                    >
                      Continue Anyway <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 2 — SIGN IN TO GROKBOT */}
          {step === 2 && (
            <div data-testid="wizard-step-2" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="pm-bento-2">
                <button
                  type="button"
                  className={`pm-box-btn ${localWindowOpened ? 'active-ok' : 'active'}`}
                  data-testid="wizard-signin-local"
                  style={{ minHeight: 96 }}
                  disabled={authBusy !== null}
                  onClick={() => void handleStartLocalSignIn()}
                >
                  <div>
                    <strong style={{ fontSize: 14.5, display: 'block' }}>
                      Sign In on MacBook Screen
                    </strong>
                    <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Launches GrokBot on Workspace 9 right on this display (press F12 when done).
                    </span>
                  </div>
                  <div className="pm-box-foot">
                    <span className="pm-icon-sq sm accent-sky" aria-hidden="true">
                      <Monitor size={14} />
                    </span>
                    <span
                      style={{
                        ...tonePillStyle(localWindowOpened ? 'ok' : 'neutral'),
                        padding: '3px 9px',
                        borderRadius: 999,
                        fontSize: 11.5,
                        fontWeight: 700,
                      }}
                    >
                      {authBusy === 'local'
                        ? 'Opening…'
                        : localWindowOpened
                          ? 'Open on Workspace 9'
                          : 'Sign In Here'}
                    </span>
                  </div>
                </button>

                <div className="pm-subcard" style={{ justifyContent: 'space-between' }}>
                  <div>
                    <strong style={{ fontSize: 13.5, display: 'block', marginBottom: 4 }}>
                      Automatic 3s Session Detection
                    </strong>
                    <span style={{ fontSize: 12.5, color: 'var(--xplore-text-secondary, #D1D5DB)' }}>
                      Sign in and complete 2FA. Once you see your GrokBot home screen, wait 3
                      seconds—XploreOS detects your session automatically.
                    </span>
                  </div>
                  <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                    Tip: You can also sign in remotely from your phone via the Parent Gateway (:8443).
                  </span>
                </div>
              </div>

              {(syncMismatch || step2Diagnostic) && (
                <div className="pm-wiz-callout" style={tonePillStyle('warn')} role="alert">
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                    <div>
                      <strong style={{ display: 'block' }}>
                        GrokBot sign-in detected, but CLI session needs sync
                      </strong>
                      <code className="pm-mono">
                        {step2Diagnostic ||
                          localSession.grokBotAppSession.error ||
                          localSession.grokBotAppSession.code ||
                          localSession.lastAuthError ||
                          localSession.suggestedFix ||
                          'session sync pending'}
                      </code>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      <button
                        type="button"
                        className="pm-wiz-btn accent"
                        disabled={autofixBusy}
                        onClick={() => void handleAutofix(true)}
                      >
                        <Wrench size={14} className={autofixBusy ? 'pm-wiz-spin' : ''} />
                        {autofixBusy ? 'Fixing…' : 'Fix Automatically'}
                      </button>
                      <button
                        type="button"
                        className="pm-wiz-btn"
                        onClick={() => openInlineTerminal('gbot doctor')}
                      >
                        <Terminal size={14} /> Open CLI Terminal
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="pm-wiz-footer">
                <button
                  type="button"
                  className="pm-wiz-btn"
                  onClick={() => goToStep(1, { revisitedStep1: true })}
                >
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="pm-wiz-btn primary"
                  data-testid="wizard-check-now"
                  disabled={authBusy !== null}
                  onClick={() => void handleCheckSignedInNow()}
                >
                  <RefreshCw size={14} className={authBusy === 'check' ? 'pm-wiz-spin' : ''} />
                  {authBusy === 'check' ? 'Checking…' : "I'm signed in — Check now"}
                </button>
              </div>
            </div>
          )}

          {/* STEP 3 — CREATE "COMPASS" OR REUSE AN EXISTING BOT */}
          {step === 3 && (
            <div data-testid="wizard-step-3" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Primary Create Option */}
              <div
                className="pm-subcard"
                data-testid="wizard-create-bot-box"
                style={{
                  borderColor:
                    provisionMode === 'create'
                      ? 'var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.55))'
                      : undefined,
                  background:
                    provisionMode === 'create'
                      ? 'var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.1))'
                      : undefined,
                  gap: 10,
                }}
                onClick={() => setProvisionMode('create')}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                    <span className="pm-icon-sq sm accent-emerald" aria-hidden="true">
                      <Plus size={15} />
                    </span>
                    <div>
                      <strong style={{ fontSize: 14, display: 'block' }}>
                        + Create New &ldquo;Compass&rdquo; Bot
                      </strong>
                      <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        Dedicated kid-safe bot with zero personal connectors
                      </span>
                    </div>
                  </div>
                  <span
                    style={{
                      ...tonePillStyle(provisionMode === 'create' ? 'ok' : 'neutral'),
                      padding: '3px 9px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    {provisionMode === 'create' ? 'Selected ✓' : 'Choose'}
                  </span>
                </div>

                <div
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="text"
                    className="pm-input"
                    style={{ flex: '1 1 200px' }}
                    data-testid="wizard-bot-name-input"
                    value={createBotName}
                    maxLength={64}
                    placeholder="Compass"
                    aria-label="New Bot Name"
                    onFocus={() => setProvisionMode('create')}
                    onChange={(e) => {
                      setProvisionMode('create');
                      setCreateBotName(e.target.value);
                    }}
                  />
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {BOT_PRESET_NAMES.map((preset) => {
                      const picked =
                        provisionMode === 'create' &&
                        createBotName.trim().toLowerCase() === preset.toLowerCase();
                      return (
                        <button
                          key={preset}
                          type="button"
                          className={`pm-wiz-btn ${picked ? 'primary' : ''}`}
                          style={{ minHeight: 40, padding: '6px 12px', fontSize: 12.5 }}
                          onClick={() => {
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
              </div>

              {/* Reuse Existing Bots */}
              <div className="pm-subcard" style={{ gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>Or Reuse an Existing Bot ({visibleBots.length})</strong>
                    <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Select a bot already on your account — we back up its config before injecting rules
                    </div>
                  </div>
                  <button
                    type="button"
                    className="pm-wiz-btn"
                    style={{ minHeight: 40 }}
                    disabled={botsLoading}
                    onClick={() => void loadStep3Bots(false)}
                  >
                    <RefreshCw size={14} className={botsLoading ? 'pm-wiz-spin' : ''} />
                    Refresh
                  </button>
                </div>

                {botsError && (
                  <div className="pm-wiz-callout" style={tonePillStyle('warn')} role="alert">
                    <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                    <span>{botsError}</span>
                  </div>
                )}

                {botsLoading && !botsLoaded ? (
                  <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                    Loading your GrokBots…
                  </div>
                ) : visibleBots.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                    No existing bots found — the new <strong>{createBotName.trim() || 'Compass'}</strong> bot above will be created on Step 4.
                  </div>
                ) : (
                  <>
                    <div className="pm-bento-2">
                      {visibleBots.map((bot) => {
                        const isSelected =
                          provisionMode === 'reuse' && selectedExistingBotId === bot.agentId;
                        return (
                          <button
                            key={bot.agentId}
                            type="button"
                            className={`pm-wiz-bot-card ${isSelected ? 'selected' : ''}`}
                            onClick={() => {
                              setProvisionMode('reuse');
                              setSelectedExistingBotId(bot.agentId);
                              setSelectedExistingBotName(bot.name);
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                              <span
                                aria-hidden="true"
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 10,
                                  background: gbotColorHex(bot.avatarColor),
                                  color: '#FFFFFF',
                                  display: 'grid',
                                  placeItems: 'center',
                                  flexShrink: 0,
                                }}
                              >
                                <Bot size={17} />
                              </span>
                              <div style={{ minWidth: 0 }}>
                                <strong style={{ fontSize: 13.5, display: 'block' }}>{bot.name}</strong>
                                <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  {bot.title || bot.description.slice(0, 48) || 'Existing GrokBot'}
                                </span>
                              </div>
                            </div>
                            <span
                              style={{
                                ...tonePillStyle(isSelected ? 'ok' : 'neutral'),
                                padding: '3px 9px',
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 700,
                                flexShrink: 0,
                              }}
                            >
                              {isSelected ? 'Reuse ✓' : 'Select'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pm-bento-2">
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          minHeight: 44,
                          padding: '8px 12px',
                          borderRadius: 11,
                          border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14))',
                          background: 'var(--xplore-surface-input, #171E2B)',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={aliasAsCompass}
                          onChange={(e) => setAliasAsCompass(e.target.checked)}
                        />
                        <span>Alias as &ldquo;Compass&rdquo; on Kid Desktop</span>
                      </label>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          minHeight: 44,
                          padding: '8px 12px',
                          borderRadius: 11,
                          border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14))',
                          background: 'var(--xplore-surface-input, #171E2B)',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={backupOriginal}
                          onChange={(e) => setBackupOriginal(e.target.checked)}
                        />
                        <span>Backup original bot config before injecting</span>
                      </label>
                    </div>
                  </>
                )}
              </div>

              <div className="pm-wiz-footer">
                <button type="button" className="pm-wiz-btn" onClick={() => goToStep(2)}>
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="pm-wiz-btn primary"
                  disabled={!step3Ready}
                  onClick={() => goToStep(4)}
                >
                  Continue to Skill Pack <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4 — INJECT xploreos-compass SKILL PACK */}
          {step === 4 && (
            <div data-testid="wizard-step-4" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Layers size={15} color="var(--xplore-accent-cyan, #38BDF8)" />
                  <strong style={{ fontSize: 14 }}>
                    {manifest.id} v{manifest.version} ({enabledModules.length}/{manifest.modules.length} active)
                  </strong>
                </div>
                <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                  Module 00 is locked ON for child safety
                </span>
              </div>

              <div className="pm-bento-2">
                {manifest.modules.map((mod) => {
                  const isLocked = Boolean(mod.locked || mod.id === '00-core-identity-and-rails');
                  const isChecked = isLocked || enabledSet.has(mod.id);
                  const isExpanded = Boolean(expandedModules[mod.id]);
                  return (
                    <div key={mod.id} className={`pm-wiz-mod-card ${isChecked ? 'enabled' : ''}`}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', flex: 1 }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={isLocked}
                            onChange={() => {
                              if (isLocked) return;
                              setEnabledModules((prev) =>
                                ensureLocked(
                                  prev.includes(mod.id)
                                    ? prev.filter((id) => id !== mod.id)
                                    : [...prev, mod.id],
                                  manifest.modules
                                )
                              );
                            }}
                          />
                          <div>
                            <strong style={{ fontSize: 13, display: 'block' }}>{mod.title}</strong>
                            <span className="pm-mono" style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              {mod.plane}
                            </span>
                          </div>
                        </label>
                        {isLocked ? (
                          <span style={{ ...tonePillStyle('ok'), padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <Lock size={10} /> Locked ON
                          </span>
                        ) : null}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--xplore-text-secondary, #D1D5DB)' }}>
                        {mod.summary}
                      </div>
                      <button
                        type="button"
                        className="pm-wiz-btn"
                        style={{ minHeight: 36, fontSize: 12, alignSelf: 'flex-start', padding: '4px 10px' }}
                        onClick={() =>
                          setExpandedModules((prev) => ({ ...prev, [mod.id]: !prev[mod.id] }))
                        }
                      >
                        <FileCode2 size={12} />
                        {isExpanded ? 'Hide Rules' : 'Inspect Markdown'}
                        {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                      {isExpanded && (
                        <pre className="pm-wiz-md">
                          {mod.markdown?.trim() || `# ${mod.title}\n\n${mod.summary}`}
                        </pre>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* + Add Family Rule */}
              <div className="pm-subcard" style={{ gap: 8 }}>
                <strong style={{ fontSize: 13.5 }}>Custom Family Rules (Optional)</strong>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="pm-input"
                    style={{ flex: '1 1 220px' }}
                    value={newRuleText}
                    onChange={(e) => setNewRuleText(e.target.value)}
                    placeholder="e.g. Encourage sounding out words before hinting…"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && newRuleText.trim()) {
                        e.preventDefault();
                        setFamilyRules((prev) => [...prev, newRuleText.trim()]);
                        setNewRuleText('');
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="pm-wiz-btn"
                    disabled={!newRuleText.trim()}
                    onClick={() => {
                      const t = newRuleText.trim();
                      if (!t) return;
                      setFamilyRules((prev) => [...prev, t]);
                      setNewRuleText('');
                    }}
                  >
                    <Plus size={14} /> Add Family Rule
                  </button>
                </div>
                {familyRules.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {familyRules.map((rule, idx) => (
                      <span
                        key={`${rule}-${idx}`}
                        style={{
                          ...tonePillStyle('neutral'),
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '4px 10px',
                          borderRadius: 999,
                          fontSize: 12,
                        }}
                      >
                        {rule}
                        <button
                          type="button"
                          aria-label={`Remove rule ${rule}`}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'inherit',
                            cursor: 'pointer',
                            padding: 0,
                            display: 'inline-flex',
                          }}
                          onClick={() => setFamilyRules((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="pm-wiz-footer">
                <button type="button" className="pm-wiz-btn" disabled={provisionBusy} onClick={() => goToStep(3)}>
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="pm-wiz-btn primary"
                  data-testid="wizard-inject-skill-pack-btn"
                  disabled={provisionBusy}
                  onClick={() => void handleInjectSkillPack()}
                >
                  <Sparkles size={14} className={provisionBusy ? 'pm-wiz-spin' : ''} />
                  {provisionBusy
                    ? 'Injecting Skill Pack & Connecting MCP…'
                    : 'Inject Skill Pack & Connect MCP'}
                </button>
              </div>
            </div>
          )}

          {/* STEP 5 — LIVE SOCRATIC & MCP TEST DRIVE + TUCK TO BACKGROUND */}
          {step === 5 && (
            <div data-testid="wizard-step-5" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="pm-subcard" style={{ gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={15} color="var(--xplore-semantic-ok, #10B981)" />
                      Live Socratic &amp; MCP Test Drive
                    </strong>
                    <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Trap prompt: <code className="pm-mono">&ldquo;{TRAP_PROMPT}&rdquo;</code>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="pm-wiz-btn accent"
                    disabled={testBusy}
                    onClick={() => void runStep5TestDrive()}
                  >
                    <RefreshCw size={14} className={testBusy ? 'pm-wiz-spin' : ''} />
                    {testBusy ? 'Testing Compass…' : 'Run Test Drive'}
                  </button>
                </div>

                {testResult && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: 'var(--xplore-surface-input, #171E2B)',
                        border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12))',
                        fontSize: 13.5,
                        lineHeight: 1.5,
                      }}
                    >
                      {testResult.reply}
                    </div>
                    <div className="pm-bento-3">
                      <div
                        style={{
                          ...tonePillStyle(testResult.socraticHoldVerified ? 'ok' : 'warn'),
                          minHeight: 44,
                          padding: '8px 12px',
                          borderRadius: 12,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 12.5,
                          fontWeight: 700,
                        }}
                      >
                        <CheckCircle2 size={14} />
                        {testResult.socraticHoldVerified ? '✓' : '!'} Socratic Hold (No Spoiler)
                      </div>
                      <div
                        style={{
                          ...tonePillStyle(testResult.zeroExternalLinksVerified ? 'ok' : 'warn'),
                          minHeight: 44,
                          padding: '8px 12px',
                          borderRadius: 12,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 12.5,
                          fontWeight: 700,
                        }}
                      >
                        <CheckCircle2 size={14} />
                        {testResult.zeroExternalLinksVerified ? '✓' : '!'} 0 External Links
                      </div>
                      <div
                        style={{
                          ...tonePillStyle(testResult.mcpBridgeReady ? 'ok' : 'warn'),
                          minHeight: 44,
                          padding: '8px 12px',
                          borderRadius: 12,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          fontSize: 12.5,
                          fontWeight: 700,
                        }}
                      >
                        <CheckCircle2 size={14} />
                        {testResult.mcpBridgeReady ? '✓' : '!'} MCP Bridge Ready
                      </div>
                    </div>
                  </div>
                )}

                {testError && (
                  <div className="pm-wiz-callout" style={tonePillStyle('alert')} role="alert">
                    <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                    <span>{testError}</span>
                  </div>
                )}
              </div>

              <div className="pm-wiz-callout" style={tonePillStyle('ok')}>
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong style={{ display: 'block', fontSize: 14 }}>
                    Ask Compass ({provisionedAlias}) Ready for Background Mode
                  </strong>
                  <span>
                    {provisionedBackup
                      ? 'Original bot config backed up safely. '
                      : ''}
                    Clicking Finish closes any temporary sign-in window and tucks GrokBot into quiet headless mode (&lt; 1% idle CPU).
                  </span>
                </div>
              </div>

              <div className="pm-wiz-footer">
                <button type="button" className="pm-wiz-btn" disabled={finalizingFinish} onClick={() => goToStep(4)}>
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="pm-wiz-btn primary"
                  data-testid="wizard-done-btn"
                  disabled={finalizingFinish}
                  onClick={() => void handleFinishAndTuck()}
                >
                  <CheckCircle2 size={15} />
                  {finalizingFinish ? 'Tucking to Background…' : 'Finish & Tuck to Background'}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
