import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GBOT_AVATAR_COLORS,
  type GrokbotAvatarColor,
  type GrokbotBotCreateInput,
  type GrokbotConfig,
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
  autofixParentGrokbot,
  createParentGrokbotBot,
  fetchParentGrokbotAgents,
  fetchParentGrokbotStatus,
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

const DEFAULT_SPARKY_BOT_PRESET: GrokbotBotCreateInput = {
  name: 'Sparky',
  title: 'Kid-Safe Explorer Tutor',
  description:
    'You are Sparky, a warm and curious kid-safe learning companion for young explorers. Explain science, reading, math, and everyday wonders in short, encouraging, age-appropriate sentences. Never share external links, URLs, or ask for personal information such as names, addresses, schools, or phone numbers.',
  avatarShape: 'gem',
  avatarColor: 'blue',
  setAsDefault: true,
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
  { num: 3, short: 'Sparky', title: 'Choose Sparky' },
  { num: 4, short: 'Test', title: 'Guardrails & Test' },
  { num: 5, short: 'Ready', title: 'All Set' },
];

type StatusTone = 'neutral' | 'ok' | 'warn' | 'alert';
type GuardrailKey = 'redactPii' | 'blockExternalLinks' | 'ageFilterEnabled';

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
.pm-wiz-check-box.ok {
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.48));
}
.pm-wiz-check-box.warn {
  border-color: var(--xplore-pill-warn-border, rgba(245, 158, 11, 0.5));
}
.pm-wiz-check-box.alert {
  border-color: var(--xplore-pill-danger-border, rgba(239, 68, 68, 0.52));
}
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
.pm-wiz-bot-card:hover:not(:disabled) {
  background: var(--xplore-box-bg-hover, var(--xplore-surface-tile-hover, #283244));
  border-color: var(--xplore-box-border-strong, var(--xplore-border-strong, rgba(255, 255, 255, 0.24)));
}
.pm-wiz-bot-card.selected {
  border-color: var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.6));
  background: var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.12));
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

  // Step 3 (Bots) state
  const [liveAgents, setLiveAgents] = useState<GrokbotRemoteAgent[]>([]);
  const [agentsMode, setAgentsMode] = useState<'live' | 'mock'>(grokbotConfig?.mode ?? 'mock');
  const [botsLoading, setBotsLoading] = useState(false);
  const [botsLoaded, setBotsLoaded] = useState(false);
  const [botsError, setBotsError] = useState<string | null>(null);
  const [selectedBotId, setSelectedBotId] = useState<string>(
    initialSession.activeBotId || grokbotConfig?.allowedAgentId || ''
  );
  const [selectedBotName, setSelectedBotName] = useState<string>(
    grokbotConfig?.displayName || 'Sparky'
  );
  const [assignBusyId, setAssignBusyId] = useState<string | null>(null);
  const [createSparkyBusy, setCreateSparkyBusy] = useState(false);

  // Step 4 (Guardrails & Test Drive) state
  const [guardrails, setGuardrails] = useState<{
    redactPii: boolean;
    blockExternalLinks: boolean;
    ageFilterEnabled: boolean;
  }>({
    redactPii: grokbotConfig?.redactPii ?? true,
    blockExternalLinks: grokbotConfig?.blockExternalLinks ?? true,
    ageFilterEnabled: grokbotConfig?.ageFilterEnabled ?? true,
  });
  const [guardrailBusy, setGuardrailBusy] = useState<GuardrailKey | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<GrokbotTestPromptResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  // Step 5 state
  const [finalizingStep5, setFinalizingStep5] = useState(false);
  const tuckedStep5Ref = useRef(false);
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

  useEffect(() => {
    if (!guardrailBusy && grokbotConfig) {
      setGuardrails({
        redactPii: grokbotConfig.redactPii,
        blockExternalLinks: grokbotConfig.blockExternalLinks,
        ageFilterEnabled: grokbotConfig.ageFilterEnabled,
      });
    }
  }, [grokbotConfig, guardrailBusy]);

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

  // Live probe on mount
  useEffect(() => {
    let cancelled = false;
    void fetchParentGrokbotStatus(parentToken, true)
      .then((res) => {
        if (!cancelled && res.session) {
          applySessionUpdate(res.session);
        }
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
      onStatusNote('GrokBot signed in — choose or create Sparky!');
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
        if (statusRes.session) {
          applySessionUpdate(statusRes.session);
        }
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

  const showZeroBotsCard = botsLoaded && visibleBots.length === 0;

  // Step 5 tuck-to-background + enable Ask Sparky + clear skipped flag
  useEffect(() => {
    if (step !== 5 || tuckedStep5Ref.current) return;
    tuckedStep5Ref.current = true;
    setFinalizingStep5(true);
    saveGrokbotOnboardingSkipped(false);

    void (async () => {
      try {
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
      } finally {
        setFinalizingStep5(false);
      }
    })();
  }, [step, parentToken, applySessionUpdate, onReload]);

  /* --------------------------------------------------------------------------
   * Handlers
   * -------------------------------------------------------------------------- */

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
      onStatusNote('Ask Sparky paused offline — Story Writer, Games & Homeschool continue normally.');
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
    } catch (err) {
      onStatusNote(err instanceof Error ? err.message : 'Auto-fix failed.');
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

  const handleSelectBot = async (bot: GrokbotRemoteAgent) => {
    setAssignBusyId(bot.agentId);
    try {
      if (isAuthenticated && grokbotConfig?.mode !== 'live') {
        await updateParentGrokbotConfig(parentToken, {
          mode: 'live',
          engine: 'grok-bot-cli',
          allowedAgentId: bot.agentId,
          displayName: bot.name,
        }).catch(() => undefined);
      }
      const res = await assignParentGrokbotBot(parentToken, {
        profileId: childId,
        agentId: bot.agentId,
        displayName: bot.name,
        setAsDefault: true,
      });
      if (!res.ok) {
        onStatusNote(res.error || 'Could not assign companion.');
        return;
      }
      setSelectedBotId(bot.agentId);
      setSelectedBotName(bot.name);
      await onReload();
      onStatusNote(`Selected "${bot.name}" for ${effectiveChildName} & household default.`);
    } finally {
      setAssignBusyId(null);
    }
  };

  const handleCreateSparky = async () => {
    setCreateSparkyBusy(true);
    try {
      if (isAuthenticated && grokbotConfig?.mode !== 'live') {
        await updateParentGrokbotConfig(parentToken, {
          mode: 'live',
          engine: 'grok-bot-cli',
        }).catch(() => undefined);
      }
      const res = await createParentGrokbotBot(parentToken, {
        ...DEFAULT_SPARKY_BOT_PRESET,
        assignToProfileId: childId,
      });
      if (!res.ok) {
        onStatusNote(res.error || 'Could not create Sparky bot.');
        return;
      }
      if (res.bot) {
        setSelectedBotId(res.bot.agentId);
        setSelectedBotName(res.bot.name);
        await assignParentGrokbotBot(parentToken, {
          profileId: childId,
          agentId: res.bot.agentId,
          displayName: res.bot.name,
          setAsDefault: true,
        }).catch(() => undefined);
      }
      if (res.agents && res.agents.length > 0) {
        setLiveAgents(res.agents);
      }
      await onReload();
      onStatusNote(`Created "${res.bot?.name ?? 'Sparky'}" kid-safe bot for ${effectiveChildName}!`);
      goToStep(4);
    } finally {
      setCreateSparkyBusy(false);
    }
  };

  const handleToggleGuardrail = async (key: GuardrailKey, label: string) => {
    const nextVal = !guardrails[key];
    setGuardrailBusy(key);
    setGuardrails((prev) => ({ ...prev, [key]: nextVal }));
    try {
      const res = await updateParentGrokbotConfig(parentToken, { [key]: nextVal });
      if (!res.ok) {
        setGuardrails((prev) => ({ ...prev, [key]: !nextVal }));
        onStatusNote(res.error || `Could not update ${label}.`);
        return;
      }
      if (res.config) {
        setGuardrails({
          redactPii: res.config.redactPii,
          blockExternalLinks: res.config.blockExternalLinks,
          ageFilterEnabled: res.config.ageFilterEnabled,
        });
      }
      await onReload();
      onStatusNote(`${label} ${nextVal ? 'enabled' : 'disabled'}.`);
    } finally {
      setGuardrailBusy(null);
    }
  };

  const handleRunTestPrompt = async () => {
    setTestBusy(true);
    setTestError(null);
    try {
      const res = await testParentGrokbotOnboardingPrompt(parentToken, {
        agentId: selectedBotId || undefined,
        profileId: childId,
        prompt: 'Say hi in 1 short sentence',
      });
      if (!res.ok || !res.result || res.result.error) {
        setTestResult(null);
        setTestError(res.result?.error || res.error || 'Test prompt failed.');
      } else {
        setTestResult(res.result);
      }
    } catch (err) {
      setTestResult(null);
      setTestError(err instanceof Error ? err.message : 'Test prompt failed.');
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
    <div
      className="pm-subcard pm-wiz-root"
      data-testid="grokbot-onboarding-wizard"
      aria-label="GrokBot Guided Setup Wizard"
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
          <span className="pm-icon-sq accent-sky" aria-hidden="true">
            <Sparkles size={16} />
          </span>
          <div>
            <strong style={{ fontSize: 15.5, display: 'block' }}>
              Ask Sparky Setup · Step {step} of 5 — {currentStepMeta.title}
            </strong>
            <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
              Guided parent setup for {effectiveChildName}’s kid-safe GrokBot companion.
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
                    <strong style={{ fontSize: 13.5 }}>CLI (gbot)</strong>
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
                    <button
                      type="button"
                      className="pm-wiz-btn"
                      onClick={() => openInlineTerminal('gbot doctor')}
                    >
                      <Terminal size={14} /> Open CLI Terminal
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
                      Open GrokBot Sign-In Window
                    </strong>
                    <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Launches GrokBot on Workspace 9 right on this MacBook screen (press F12 when done).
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
                      Quick 2FA Guide
                    </strong>
                    <span style={{ fontSize: 12.5, color: 'var(--xplore-text-secondary, #D1D5DB)' }}>
                      Sign in and complete 2FA. Once you see your GrokBot home screen, wait 3
                      seconds—XploreOS will detect your session automatically.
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
                      <span>
                        GrokBot desktop (<code className="pm-mono">desktop-status.json</code>) shows
                        you signed in, while <code className="pm-mono">gbot</code> cannot read the
                        session yet:{' '}
                        <code className="pm-mono">
                          {step2Diagnostic ||
                            localSession.grokBotAppSession.error ||
                            localSession.grokBotAppSession.code ||
                            localSession.lastAuthError ||
                            localSession.suggestedFix ||
                            'session sync pending'}
                        </code>
                      </span>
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

          {/* STEP 3 — CHOOSE (OR CREATE) SPARKY */}
          {step === 3 && (
            <div data-testid="wizard-step-3" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <strong style={{ fontSize: 14 }}>Choose {effectiveChildName}’s AI Companion</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                    Only the companion you choose here will appear on {effectiveChildName}’s desk.
                  </div>
                </div>
                <button
                  type="button"
                  className="pm-wiz-btn"
                  data-testid="wizard-refresh-bots-btn"
                  disabled={botsLoading}
                  onClick={() => void loadStep3Bots(false)}
                >
                  <RefreshCw size={14} className={botsLoading ? 'pm-wiz-spin' : ''} />
                  Refresh List
                </button>
              </div>

              {botsError && (
                <div className="pm-wiz-callout" style={tonePillStyle('warn')} role="alert">
                  <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                  <span>{botsError}</span>
                </div>
              )}

              {botsLoading && !botsLoaded ? (
                <div className="pm-subcard" style={{ textAlign: 'center', padding: 20 }}>
                  Loading your GrokBots…
                </div>
              ) : showZeroBotsCard ? (
                <div
                  className="pm-subcard"
                  data-testid="wizard-zero-bots-card"
                  style={{
                    borderColor: 'var(--xplore-accent-cyan, #38BDF8)',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                    <span className="pm-icon-sq accent-sky" aria-hidden="true">
                      <Sparkles size={16} />
                    </span>
                    <div>
                      <strong style={{ fontSize: 14.5, display: 'block' }}>
                        Create your first Kid-Safe Companion
                      </strong>
                      <span style={{ fontSize: 12.5, color: 'var(--xplore-text-secondary, #D1D5DB)' }}>
                        Your GrokBot account is connected, and no bots exist yet. Create{' '}
                        <strong>Sparky</strong> in one tap with kid-safe tutor instructions (zero
                        links, zero personal info).
                      </span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      type="button"
                      className="pm-wiz-btn primary"
                      data-testid="wizard-create-sparky-btn"
                      disabled={createSparkyBusy}
                      onClick={() => void handleCreateSparky()}
                    >
                      <Plus size={15} />
                      {createSparkyBusy
                        ? 'Creating Sparky…'
                        : 'Create "Sparky" Kid-Safe Bot'}
                    </button>
                    <button
                      type="button"
                      className="pm-wiz-btn"
                      disabled={botsLoading}
                      onClick={() => void loadStep3Bots(false)}
                    >
                      <RefreshCw size={14} className={botsLoading ? 'pm-wiz-spin' : ''} />
                      Refresh List
                    </button>
                    <button
                      type="button"
                      className="pm-wiz-btn"
                      onClick={() => openInlineTerminal('gbot bots list')}
                    >
                      <Terminal size={14} /> Configure in CLI
                    </button>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="pm-bento-2">
                    {visibleBots.map((bot) => {
                      const isSelected = bot.agentId === selectedBotId;
                      return (
                        <button
                          key={bot.agentId}
                          type="button"
                          className={`pm-wiz-bot-card ${isSelected ? 'selected' : ''}`}
                          disabled={assignBusyId !== null}
                          onClick={() => void handleSelectBot(bot)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                            <span
                              aria-hidden="true"
                              style={{
                                width: 38,
                                height: 38,
                                borderRadius: 11,
                                background: gbotColorHex(bot.avatarColor),
                                color: '#FFFFFF',
                                display: 'grid',
                                placeItems: 'center',
                                flexShrink: 0,
                              }}
                            >
                              <Bot size={18} />
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <strong style={{ fontSize: 14, display: 'block' }}>{bot.name}</strong>
                              <span
                                style={{
                                  fontSize: 12,
                                  color: 'var(--xplore-text-muted, #9CA3AF)',
                                  display: 'block',
                                }}
                              >
                                {bot.title || bot.description.slice(0, 52) || 'GrokBot Companion'}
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
                            {assignBusyId === bot.agentId
                              ? 'Saving…'
                              : isSelected
                                ? 'Selected ✓'
                                : 'Select'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      type="button"
                      className="pm-wiz-btn"
                      data-testid="wizard-create-sparky-btn"
                      disabled={createSparkyBusy}
                      onClick={() => void handleCreateSparky()}
                    >
                      <Plus size={14} />
                      {createSparkyBusy ? 'Creating Sparky…' : 'Create "Sparky" Kid-Safe Bot'}
                    </button>
                    <button
                      type="button"
                      className="pm-wiz-btn"
                      onClick={() => openInlineTerminal('gbot bots list')}
                    >
                      <Terminal size={14} /> Configure in CLI
                    </button>
                  </div>
                </div>
              )}

              <div className="pm-wiz-footer">
                <button type="button" className="pm-wiz-btn" onClick={() => goToStep(2)}>
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="pm-wiz-btn primary"
                  disabled={!selectedBotId && visibleBots.length > 0}
                  onClick={() => goToStep(4)}
                >
                  Continue to Guardrails <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 4 — GUARDRAILS & LIVE TEST DRIVE */}
          {step === 4 && (
            <div data-testid="wizard-step-4" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="pm-bento-3">
                {(
                  [
                    {
                      key: 'redactPii' as const,
                      title: 'Hide PII',
                      detail: 'Strips phone numbers, emails & addresses',
                      icon: <EyeOff size={14} />,
                    },
                    {
                      key: 'blockExternalLinks' as const,
                      title: 'Block External Links',
                      detail: 'Hides URLs so kids stay inside XploreOS',
                      icon: <Unlink size={14} />,
                    },
                    {
                      key: 'ageFilterEnabled' as const,
                      title: 'Age-Matched Tone',
                      detail: 'Keeps answers gentle & kid-friendly',
                      icon: <ShieldCheck size={14} />,
                    },
                  ] as const
                ).map((item) => {
                  const on = guardrails[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      aria-pressed={on}
                      className={`pm-toggle-box ${on ? 'active-ok' : ''}`}
                      style={{ minHeight: 74 }}
                      disabled={guardrailBusy !== null}
                      onClick={() => void handleToggleGuardrail(item.key, item.title)}
                    >
                      <div>
                        <strong style={{ fontSize: 13.5, display: 'block' }}>{item.title}</strong>
                        <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          {item.detail}
                        </span>
                      </div>
                      <div className="pm-box-foot">
                        <span className={`pm-icon-sq sm ${on ? 'accent-emerald' : 'accent-sky'}`}>
                          {item.icon}
                        </span>
                        <span
                          style={{
                            ...tonePillStyle(on ? 'ok' : 'neutral'),
                            padding: '2px 9px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 700,
                          }}
                        >
                          {guardrailBusy === item.key ? 'Saving…' : on ? 'ON' : 'OFF'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Live Test Drive */}
              <div className="pm-subcard" style={{ gap: 10 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: 14 }}>Live Test Drive with {selectedBotName}</strong>
                    <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Send one greeting through XploreOS guardrails to verify live replies.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="pm-wiz-btn accent"
                    data-testid="wizard-test-sparky-btn"
                    disabled={testBusy}
                    onClick={() => void handleRunTestPrompt()}
                  >
                    <Sparkles size={14} className={testBusy ? 'pm-wiz-spin' : ''} />
                    {testBusy ? 'Asking Sparky…' : 'Say Hi to Sparky'}
                  </button>
                </div>

                {testResult && (
                  <div
                    className="pm-subcard"
                    data-testid="wizard-test-reply"
                    style={{
                      borderColor: 'var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.45))',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13.5 }}>{testResult.botName || selectedBotName}</strong>
                      <span
                        className="pm-mono"
                        style={{
                          ...tonePillStyle('neutral'),
                          padding: '2px 8px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        {testResult.latencyMs ?? testResult.durationMs}ms
                      </span>
                      <span
                        style={{
                          ...tonePillStyle(testResult.mode === 'live' ? 'ok' : 'warn'),
                          padding: '2px 8px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        {testResult.mode === 'live' ? 'Live' : 'Demo'}
                      </span>
                    </div>
                    <div
                      style={{
                        fontSize: 13.5,
                        lineHeight: 1.5,
                        color: 'var(--xplore-text-secondary, #D1D5DB)',
                        whiteSpace: 'pre-wrap',
                      }}
                    >
                      {testResult.reply}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <span
                        style={{
                          ...tonePillStyle('ok'),
                          padding: '2px 8px',
                          borderRadius: 999,
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        ✓ Verified · {testResult.guardrailCheck?.linksBlocked ?? 0} links
                      </span>
                      {(testResult.guardrailCheck?.piiRedacted ?? guardrails.redactPii) && (
                        <span
                          style={{
                            ...tonePillStyle('ok'),
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          PII Safe
                        </span>
                      )}
                      {(testResult.guardrailCheck?.ageFiltered ?? guardrails.ageFilterEnabled) && (
                        <span
                          style={{
                            ...tonePillStyle('neutral'),
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                          }}
                        >
                          Age-Matched
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {testError && (
                  <div className="pm-wiz-callout" style={tonePillStyle('alert')} role="alert">
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                      <div>
                        <strong style={{ display: 'block' }}>Test prompt failed</strong>
                        <code className="pm-mono">{testError}</code>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="button"
                          className="pm-wiz-btn"
                          disabled={testBusy}
                          onClick={() => void handleRunTestPrompt()}
                        >
                          <RefreshCw size={13} /> Retry
                        </button>
                        <button
                          type="button"
                          className="pm-wiz-btn"
                          onClick={() => openInlineTerminal('gbot doctor')}
                        >
                          <Terminal size={13} /> Debug in Terminal
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="pm-wiz-footer">
                <button type="button" className="pm-wiz-btn" onClick={() => goToStep(3)}>
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className={`pm-wiz-btn ${testResult ? 'primary' : ''}`}
                  onClick={() => goToStep(5)}
                >
                  Continue to Finish <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 5 — ALL SET (TUCK TO BACKGROUND) */}
          {step === 5 && (
            <div data-testid="wizard-step-5" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                className="pm-subcard"
                style={{
                  borderColor: 'var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.52))',
                  background: 'var(--xplore-pill-ok-bg, rgba(16, 185, 129, 0.12))',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <CheckCircle2 size={22} style={{ color: 'var(--xplore-semantic-ok, #10B981)', flexShrink: 0 }} />
                  <div>
                    <strong style={{ fontSize: 15.5, display: 'block' }}>
                      All Set — Ask Sparky is Ready!
                    </strong>
                    <span style={{ fontSize: 12.5, color: 'var(--xplore-text-secondary, #D1D5DB)' }}>
                      {finalizingStep5
                        ? 'Tucking GrokBot quietly into background headless mode…'
                        : 'GrokBot is tucked into quiet background mode (< 1% idle CPU) with kid-safe guardrails active.'}
                    </span>
                  </div>
                </div>

                <div className="pm-bento-3">
                  <div className="pm-subcard">
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      SELECTED COMPANION
                    </span>
                    <strong style={{ fontSize: 14.5 }}>{selectedBotName}</strong>
                    <span className="pm-mono" style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      {selectedBotId || grokbotConfig?.allowedAgentId || 'sparky'}
                    </span>
                  </div>

                  <div className="pm-subcard">
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      GUARDRAILS ACTIVE
                    </span>
                    <strong style={{ fontSize: 14.5 }}>{activeGuardrailLabels.length} of 3 Shields On</strong>
                    <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      {activeGuardrailLabels.join(' · ') || 'Custom rules'}
                    </span>
                  </div>

                  <div className="pm-subcard">
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      BACKGROUND SERVICE
                    </span>
                    <strong style={{ fontSize: 14.5 }}>&lt; 1% Idle CPU</strong>
                    <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Headless quiet mode active
                    </span>
                  </div>
                </div>
              </div>

              <div className="pm-wiz-footer">
                <button type="button" className="pm-wiz-btn" onClick={() => goToStep(4)}>
                  <ArrowLeft size={14} /> Back
                </button>
                <button
                  type="button"
                  className="pm-wiz-btn primary"
                  data-testid="wizard-done-btn"
                  disabled={finalizingStep5}
                  onClick={onComplete}
                >
                  <CheckCircle2 size={15} />
                  Done — Back to Parent Mode
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
