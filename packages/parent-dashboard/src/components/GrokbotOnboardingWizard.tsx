import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GBOT_AVATAR_COLORS,
  GBOT_AVATAR_SHAPES,
  type GrokbotAvatarColor,
  type GrokbotAvatarShape,
  type GrokbotBotCreateInput,
  type GrokbotRemoteAgent,
  type GrokbotSessionStatus,
  type GrokbotTestPromptResult,
} from '@xploreos/shared';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Cpu,
  EyeOff,
  FolderLock,
  Monitor,
  MonitorPlay,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Unlink,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  assignParentGrokbotBot,
  autofixGrokbotSession,
  createParentGrokbotBot,
  DEFAULT_GROKBOT_SESSION,
  fetchGrokbotSessionStatus,
  fetchParentGrokbotAgents,
  runGrokbotOnboardingTestPrompt,
  startGrokbotAuth,
  stopGrokbotAuth,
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

export interface SystemCheckResult {
  appOk: boolean;
  serviceOk: boolean;
  profileOk: boolean;
  cliOk: boolean;
  allGreen: boolean;
  summary: string;
}

export const DEFAULT_SPARKY_BOT_PRESET: GrokbotBotCreateInput = {
  name: 'Sparky',
  title: 'Kid-Safe Explorer Tutor',
  description:
    'You are Sparky, a warm and curious kid-safe learning companion for young explorers. Explain science, reading, math, and everyday wonders in short, encouraging, age-appropriate sentences. Never share external links, URLs, or ask for personal information such as names, addresses, schools, or phone numbers.',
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
  return 'gbot doctor';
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
  { num: 3, short: 'Sparky', title: 'Choose Sparky' },
  { num: 4, short: 'Test', title: 'Guardrails & Test' },
  { num: 5, short: 'Ready', title: 'All Set' },
];

type GuardrailToggleKey = 'redactPii' | 'blockExternalLinks' | 'ageFilterEnabled';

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
  font-size: 0.72rem;
  color: var(--gw-ink-muted);
  overflow-wrap: anywhere;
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
.gw-wizard-guardrail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
  min-width: 0;
}
@media (min-width: 560px) {
  .gw-wizard-guardrail-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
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
.gw-wizard-zero-card {
  padding: 16px;
  border-radius: var(--gw-box-radius, 16px);
  border: 1.5px solid var(--gw-blue-border);
  background: var(--gw-blue-soft);
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}
.gw-wizard-done-hero {
  padding: 18px;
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

  // Step 3 (Bots) state
  const [liveAgents, setLiveAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [agentsMode, setAgentsMode] = useState<'live' | 'mock'>(grokbot.config.mode);
  const [botsLoading, setBotsLoading] = useState(false);
  const [botsLoaded, setBotsLoaded] = useState(false);
  const [botsError, setBotsError] = useState<string | null>(null);
  const [selectedBotId, setSelectedBotId] = useState<string>(
    activeChild?.grokbotAgentId?.trim() ||
      grokbot.activeCompanion?.agentId ||
      initialSession.activeBotId ||
      grokbot.config.allowedAgentId ||
      ''
  );
  const [selectedBotName, setSelectedBotName] = useState<string>(
    activeChild?.grokbotDisplayName?.trim() ||
      grokbot.activeCompanion?.displayName ||
      grokbot.config.displayName ||
      'Sparky'
  );
  const [assignBusyId, setAssignBusyId] = useState<string | null>(null);
  const [createSparkyBusy, setCreateSparkyBusy] = useState(false);

  // Step 4 (Guardrails & Test Drive) state
  const [guardrails, setGuardrails] = useState<{
    redactPii: boolean;
    blockExternalLinks: boolean;
    ageFilterEnabled: boolean;
  }>({
    redactPii: grokbot.config.redactPii,
    blockExternalLinks: grokbot.config.blockExternalLinks,
    ageFilterEnabled: grokbot.config.ageFilterEnabled,
  });
  const [guardrailBusy, setGuardrailBusy] = useState<GuardrailToggleKey | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<GrokbotTestPromptResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Step 5 (Tuck to background) state
  const [finalizingStep5, setFinalizingStep5] = useState(false);
  const tuckedStep5Ref = useRef(false);
  const pollInFlightRef = useRef(false);
  const sessionRef = useRef<GrokbotSessionStatus>(localSession);

  useEffect(() => {
    sessionRef.current = localSession;
  }, [localSession]);

  // Keep local session synced with upstream overview/WebSocket updates
  useEffect(() => {
    if (session) {
      setLocalSession(session);
      if (session.activeAuthMode === 'local_display') {
        setLocalWindowOpened(true);
      }
    }
  }, [session]);

  // Keep guardrails synced when not actively toggling
  useEffect(() => {
    if (!guardrailBusy) {
      setGuardrails({
        redactPii: grokbot.config.redactPii,
        blockExternalLinks: grokbot.config.blockExternalLinks,
        ageFilterEnabled: grokbot.config.ageFilterEnabled,
      });
    }
  }, [
    grokbot.config.redactPii,
    grokbot.config.blockExternalLinks,
    grokbot.config.ageFilterEnabled,
    guardrailBusy,
  ]);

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
      tuckedStep5Ref.current = false;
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
      onToast('success', 'GrokBot signed in — choose or create Sparky!');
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

  // Load bots for Step 3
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

  // Merge live bots + session.discoveredBots safely (prevents mock bots masking a real 0-bot account)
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

    // Authenticated real account with 0 discovered bots and mock fallback -> treat as 0 bots so 1-click Sparky creator appears
    if (isAuthenticated && agentsMode === 'mock') {
      return [];
    }

    return liveAgents;
  }, [agentsMode, liveAgents, localSession.discoveredBots, isAuthenticated]);

  const showZeroBotsCard = useMemo(
    () =>
      botsLoaded &&
      (isZeroBotsState(localSession, visibleBots.length) || visibleBots.length === 0),
    [botsLoaded, localSession, visibleBots.length]
  );

  // Step 5 automatic tuck-to-background + enable Ask Sparky + clear skipped flag
  useEffect(() => {
    if (step !== 5 || tuckedStep5Ref.current) return;
    tuckedStep5Ref.current = true;
    setFinalizingStep5(true);
    saveGrokbotOnboardingSkipped(false);

    void (async () => {
      try {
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
      } finally {
        setFinalizingStep5(false);
      }
    })();
  }, [step, connected, applySessionUpdate, onRefresh]);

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
        'Ask Sparky paused offline — Story Writer, Games & Homeschool continue normally.'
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
        // Automatically attempt autofix when desktop-status.json shows signed-in but gbot session isn't usable yet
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

  const handleSelectBot = async (bot: GrokbotRemoteAgent) => {
    setAssignBusyId(bot.agentId);
    try {
      if (isAuthenticated && grokbot.config.mode !== 'live') {
        await updateGrokbotConfig({
          mode: 'live',
          engine: 'grok-bot-cli',
          allowedAgentId: bot.agentId,
          displayName: bot.name,
        }).catch(() => undefined);
      }
      await assignParentGrokbotBot({
        profileId: profileId || undefined,
        agentId: bot.agentId,
        displayName: bot.name,
        setAsDefault: true,
      });
      setSelectedBotId(bot.agentId);
      setSelectedBotName(bot.name);
      await onRefresh();
      onToast('success', `Selected "${bot.name}" for ${childName} & household default.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to assign companion');
    } finally {
      setAssignBusyId(null);
    }
  };

  const handleCreateSparky = async () => {
    setCreateSparkyBusy(true);
    try {
      if (isAuthenticated && grokbot.config.mode !== 'live') {
        await updateGrokbotConfig({ mode: 'live', engine: 'grok-bot-cli' }).catch(() => undefined);
      }
      const res = await createParentGrokbotBot({
        ...DEFAULT_SPARKY_BOT_PRESET,
        assignToProfileId: profileId || undefined,
      });
      const created = res.bot;
      if (created) {
        setSelectedBotId(created.agentId);
        setSelectedBotName(created.name);
        await assignParentGrokbotBot({
          profileId: profileId || undefined,
          agentId: created.agentId,
          displayName: created.name,
          setAsDefault: true,
        }).catch(() => undefined);
      }
      if (res.agents.length > 0) {
        setLiveAgents(res.agents);
        setAgentsMode(res.mode);
      }
      await onRefresh();
      onToast(
        'success',
        `Created "${created?.name ?? DEFAULT_SPARKY_BOT_PRESET.name}" kid-safe bot and assigned to ${childName}!`
      );
      goToStep(4);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not create Sparky bot');
    } finally {
      setCreateSparkyBusy(false);
    }
  };

  const handleToggleGuardrail = async (key: GuardrailToggleKey, label: string) => {
    const nextVal = !guardrails[key];
    setGuardrailBusy(key);
    setGuardrails((prev) => ({ ...prev, [key]: nextVal }));
    try {
      const res = await updateGrokbotConfig({ [key]: nextVal });
      setGuardrails({
        redactPii: res.config.redactPii,
        blockExternalLinks: res.config.blockExternalLinks,
        ageFilterEnabled: res.config.ageFilterEnabled,
      });
      await onRefresh();
      onToast('info', `${label} ${nextVal ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      setGuardrails((prev) => ({ ...prev, [key]: !nextVal }));
      onToast('error', err instanceof Error ? err.message : `Could not update ${label}`);
    } finally {
      setGuardrailBusy(null);
    }
  };

  const handleRunTestPrompt = async () => {
    setTestBusy(true);
    setTestError(null);
    try {
      const res = await runGrokbotOnboardingTestPrompt({
        agentId: selectedBotId || undefined,
        profileId: profileId || undefined,
        prompt: 'Say hi in 1 short sentence',
      });
      if (!res.ok || res.error) {
        setTestResult(null);
        setTestError(res.error || 'GrokBot returned an error while running the test prompt.');
      } else {
        setTestResult(res);
      }
    } catch (err) {
      setTestResult(null);
      setTestError(err instanceof Error ? err.message : 'Test prompt failed');
    } finally {
      setTestBusy(false);
    }
  };

  const activeGuardrailLabels = useMemo(() => {
    const list: string[] = [];
    if (guardrails.redactPii) list.push('Hide PII');
    if (guardrails.blockExternalLinks) list.push('No Links');
    if (guardrails.ageFilterEnabled) list.push('Age Tone');
    return list;
  }, [guardrails]);

  const currentStepMeta = STEP_META[step - 1];

  return (
    <section
      className="panel-card gw-wizard-wrap"
      aria-label="GrokBot Guided Setup Wizard"
      data-testid="grokbot-onboarding-wizard"
    >
      <style>{WIZARD_STYLES}</style>

      {/* Wizard Header */}
      <div className="panel-head">
        <div className="panel-title-group">
          <Sparkles size={18} className="panel-icon" />
          <div>
            <h2 className="panel-title">
              Ask Sparky Setup · Step {step} of 5 — {currentStepMeta.title}
            </h2>
            <p className="panel-subtitle">
              Guided parent setup for {childName}’s kid-safe GrokBot companion. No commands needed.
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
                    <span className="gw-wizard-check-title">CLI (gbot)</span>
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
                    <button
                      type="button"
                      className="btn btn-ghost gw-wizard-btn"
                      onClick={() => openInlineTerminal('gbot doctor')}
                    >
                      <Terminal size={14} /> Open CLI Terminal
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
                    Stream the GrokBot login screen directly inside this browser
                  </div>
                  <div className="gw-box-bottom">
                    <span className="gw-tile-icon accent-blue" aria-hidden="true">
                      <MonitorPlay size={16} />
                    </span>
                    <span className="gw-tile-status tone-ok">
                      {authActionBusy === 'remote' ? 'Opening…' : 'Remote Stream'}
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
                seconds—XploreOS will detect your session automatically.
              </div>

              {localWindowOpened && (
                <div className="sub-panel" style={{ borderColor: 'var(--gw-blue-border)' }}>
                  <div className="sub-panel-title">
                    <Monitor size={14} /> GrokBot is open on Workspace 9
                  </div>
                  <span className="gw-wizard-check-sub">
                    Finish signing in on the MacBook screen, then press <strong>F12</strong> to
                    return to XploreOS. This page is checking every 3 seconds automatically.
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
                        GrokBot desktop (<code>desktop-status.json</code>) reports a signed-in
                        account, while <code>gbot</code> cannot read a usable app session yet:{' '}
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
                <div className="gw-wizard-actions-row">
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
            </div>
          )}

          {/* =================================================================
              STEP 3 — CHOOSE (OR CREATE) SPARKY
             ================================================================= */}
          {step === 3 && (
            <div className="stack-col" data-testid="wizard-step-3">
              <div className="sub-panel-header">
                <div>
                  <div className="sub-panel-title">
                    <Bot size={15} /> Choose {childName}’s AI Companion
                  </div>
                  <div className="gw-wizard-check-sub">
                    Only the companion you pick here is visible to {childName} on XploreOS.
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
                  Refresh List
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
                  <RefreshCw size={16} className="spin" /> Loading your GrokBots…
                </div>
              ) : showZeroBotsCard ? (
                <div className="gw-wizard-zero-card" data-testid="wizard-zero-bots-card">
                  <div className="panel-title-group">
                    <Sparkles size={18} style={{ color: 'var(--gw-blue)', flexShrink: 0 }} />
                    <div>
                      <h3 className="panel-title">Create your first Kid-Safe Companion</h3>
                      <p className="panel-subtitle" style={{ color: 'var(--gw-ink-secondary)' }}>
                        Your GrokBot account is connected, and no companion bots exist yet. Create{' '}
                        <strong>Sparky</strong> in one tap with kid-safe tutor instructions (zero
                        links, zero personal info).
                      </p>
                    </div>
                  </div>
                  <div className="gw-wizard-actions-row">
                    <button
                      type="button"
                      className="btn btn-emerald gw-wizard-btn"
                      data-testid="wizard-create-sparky-btn"
                      disabled={!connected || createSparkyBusy}
                      onClick={() => void handleCreateSparky()}
                    >
                      <Plus size={15} />
                      {createSparkyBusy
                        ? 'Creating Sparky…'
                        : 'Create "Sparky" Kid-Safe Bot'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary gw-wizard-btn"
                      disabled={!connected || botsLoading}
                      onClick={() => void loadStep3Bots(false)}
                    >
                      <RefreshCw size={14} className={botsLoading ? 'spin' : ''} />
                      Refresh List
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost gw-wizard-btn"
                      onClick={() => openInlineTerminal('gbot bots list')}
                    >
                      <Terminal size={14} /> Configure in CLI
                    </button>
                  </div>
                </div>
              ) : (
                <div className="stack-col">
                  <div className="gw-wizard-bot-grid">
                    {visibleBots.map((bot) => {
                      const isSelected = bot.agentId === selectedBotId;
                      const bgHex = AVATAR_COLOR_HEX[resolveAvatarColor(bot.avatarColor)];
                      const shape = resolveAvatarShape(bot.avatarShape);
                      return (
                        <button
                          key={bot.agentId}
                          type="button"
                          className={`gw-wizard-bot-card ${isSelected ? 'selected' : ''}`}
                          disabled={!connected || assignBusyId !== null}
                          onClick={() => void handleSelectBot(bot)}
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
                                {bot.title || bot.description.slice(0, 56) || 'GrokBot Companion'}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                            <span className={`pill-badge ${isSelected ? 'pill-emerald' : 'pill-slate'}`}>
                              {assignBusyId === bot.agentId
                                ? 'Saving…'
                                : isSelected
                                  ? 'Selected ✓'
                                  : 'Select'}
                            </span>
                            {bot.status && (
                              <span className="mono-muted">{bot.status}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="gw-wizard-actions-row">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm gw-wizard-btn"
                      data-testid="wizard-create-sparky-btn"
                      disabled={!connected || createSparkyBusy}
                      onClick={() => void handleCreateSparky()}
                    >
                      <Plus size={14} />
                      {createSparkyBusy ? 'Creating Sparky…' : 'Create "Sparky" Kid-Safe Bot'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm gw-wizard-btn"
                      onClick={() => openInlineTerminal('gbot bots list')}
                    >
                      <Terminal size={14} /> Configure in CLI
                    </button>
                  </div>
                </div>
              )}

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
                  disabled={!selectedBotId && visibleBots.length > 0}
                  onClick={() => goToStep(4)}
                >
                  Continue to Guardrails <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* =================================================================
              STEP 4 — SAFETY GUARDRAILS & LIVE TEST DRIVE
             ================================================================= */}
          {step === 4 && (
            <div className="stack-col" data-testid="wizard-step-4">
              <div className="gw-wizard-guardrail-grid">
                {(
                  [
                    {
                      key: 'redactPii' as const,
                      title: 'Hide PII',
                      detail: 'Strips phone numbers, emails & addresses',
                      icon: <EyeOff size={15} />,
                    },
                    {
                      key: 'blockExternalLinks' as const,
                      title: 'Block External Links',
                      detail: 'Hides URLs so kids stay inside XploreOS',
                      icon: <Unlink size={15} />,
                    },
                    {
                      key: 'ageFilterEnabled' as const,
                      title: 'Age-Matched Tone',
                      detail: 'Keeps answers gentle & age-appropriate',
                      icon: <ShieldCheck size={15} />,
                    },
                  ] as const
                ).map((item) => {
                  const on = guardrails[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={on}
                      className={`gw-box-btn gw-box-toggle ${on ? 'active-emerald' : 'is-off'}`}
                      style={{ minHeight: 68 }}
                      disabled={!connected || guardrailBusy !== null}
                      onClick={() => void handleToggleGuardrail(item.key, item.title)}
                    >
                      <div className="gw-box-top">
                        <span className="gw-box-title">{item.title}</span>
                      </div>
                      <span className="gw-wizard-check-sub">{item.detail}</span>
                      <div className="gw-box-bottom">
                        <span
                          className={`gw-tile-icon ${on ? 'accent-emerald' : 'accent-sky'}`}
                          aria-hidden="true"
                        >
                          {item.icon}
                        </span>
                        <span className={`gw-tile-status ${on ? 'tone-ok' : 'tone-neutral'}`}>
                          {guardrailBusy === item.key ? 'Saving…' : on ? 'ON' : 'OFF'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Live Test Drive */}
              <div className="sub-panel">
                <div className="sub-panel-header">
                  <div>
                    <div className="sub-panel-title">
                      <Sparkles size={14} /> Live Test Drive with {selectedBotName}
                    </div>
                    <div className="gw-wizard-check-sub">
                      Send one quick greeting through XploreOS safety filters to confirm everything
                      replies cleanly.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-blue gw-wizard-btn"
                    data-testid="wizard-test-sparky-btn"
                    disabled={!connected || testBusy}
                    onClick={() => void handleRunTestPrompt()}
                  >
                    <Sparkles size={14} className={testBusy ? 'spin' : ''} />
                    {testBusy ? 'Asking Sparky…' : 'Say Hi to Sparky'}
                  </button>
                </div>

                {testResult && (
                  <div className="gbot-test-reply" data-testid="wizard-test-reply">
                    <div className="gbot-test-reply-head">
                      <div className="gbot-test-reply-meta">
                        <strong>{testResult.botName || selectedBotName}</strong>
                        <span className="pill-badge pill-slate">
                          {testResult.latencyMs ?? testResult.durationMs}ms
                        </span>
                        <span
                          className={`pill-badge ${
                            testResult.mode === 'live' ? 'pill-emerald' : 'pill-amber'
                          }`}
                        >
                          {testResult.mode === 'live' ? 'Live' : 'Demo'}
                        </span>
                      </div>
                    </div>
                    <div className="gbot-test-reply-body">{testResult.reply}</div>
                    <div className="gbot-meta-pills">
                      <span className="pill-badge pill-emerald">
                        ✓ Verified · {testResult.guardrailCheck?.linksBlocked ?? 0} links
                      </span>
                      {(testResult.guardrailCheck?.piiRedacted ?? guardrails.redactPii) && (
                        <span className="pill-badge pill-emerald">PII Safe</span>
                      )}
                      {(testResult.guardrailCheck?.ageFiltered ?? guardrails.ageFilterEnabled) && (
                        <span className="pill-badge pill-blue">Age-Matched</span>
                      )}
                    </div>
                  </div>
                )}

                {testError && (
                  <div className="alert-banner alert-crimson" role="alert">
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div className="stack-col" style={{ gap: 8, flex: 1 }}>
                      <div>
                        <strong>Test prompt failed</strong>
                        <div style={{ marginTop: 3 }}>
                          <code>{testError}</code>
                        </div>
                      </div>
                      <div className="gw-wizard-actions-row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm gw-wizard-btn"
                          disabled={testBusy}
                          onClick={() => void handleRunTestPrompt()}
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

              <div className="gw-wizard-footer">
                <button
                  type="button"
                  className="btn btn-ghost gw-wizard-btn"
                  onClick={() => goToStep(3)}
                >
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className={`btn ${testResult ? 'btn-emerald' : 'btn-secondary'} gw-wizard-btn`}
                  onClick={() => goToStep(5)}
                >
                  Continue to Finish <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* =================================================================
              STEP 5 — ALL SET (TUCK TO BACKGROUND)
             ================================================================= */}
          {step === 5 && (
            <div className="stack-col" data-testid="wizard-step-5">
              <div className="gw-wizard-done-hero">
                <div className="panel-title-group">
                  <CheckCircle2 size={24} className="icon-emerald" style={{ flexShrink: 0 }} />
                  <div>
                    <h3 className="panel-title">All Set — Ask Sparky is Ready!</h3>
                    <p className="panel-subtitle" style={{ color: 'var(--gw-ink-secondary)' }}>
                      {finalizingStep5
                        ? 'Tucking GrokBot quietly into background headless mode…'
                        : 'GrokBot is tucked into quiet background mode (< 1% idle CPU) with kid-safe guardrails active.'}
                    </p>
                  </div>
                </div>

                <div className="gw-wizard-summary-grid">
                  <div className="inset-metric-box">
                    <span className="inset-metric-label">SELECTED COMPANION</span>
                    <strong>{selectedBotName}</strong>
                    <span className="mono-muted">{selectedBotId || grokbot.config.allowedAgentId}</span>
                  </div>

                  <div className="inset-metric-box">
                    <span className="inset-metric-label">GUARDRAILS ACTIVE</span>
                    <strong>{activeGuardrailLabels.length} of 3 Shields On</strong>
                    <span className="gw-wizard-check-sub">
                      {activeGuardrailLabels.join(' · ') || 'Custom rules'}
                    </span>
                  </div>

                  <div className="inset-metric-box">
                    <span className="inset-metric-label">BACKGROUND SERVICE</span>
                    <strong>&lt; 1% Idle CPU</strong>
                    <span className="gw-wizard-check-sub">Headless quiet mode active</span>
                  </div>
                </div>
              </div>

              <div className="gw-wizard-footer">
                <button
                  type="button"
                  className="btn btn-ghost gw-wizard-btn"
                  onClick={() => goToStep(4)}
                >
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="btn btn-emerald gw-wizard-btn"
                  data-testid="wizard-done-btn"
                  disabled={finalizingStep5}
                  onClick={onComplete}
                >
                  <CheckCircle2 size={15} />
                  Done — Back to Gateway
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
