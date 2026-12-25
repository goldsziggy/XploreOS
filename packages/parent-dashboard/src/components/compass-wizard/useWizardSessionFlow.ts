import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GrokbotSessionStatus } from '@xploreos/shared';
import {
  autofixGrokbotSession,
  DEFAULT_GROKBOT_SESSION,
  fetchGrokbotSessionStatus,
  startGrokbotAuth,
  stopGrokbotAuth,
  updateGrokbotConfig,
  type GrokbotOverviewSummary,
} from '../../api';
import type { ToastSender } from '../PiggyBankCard';
import {
  computeInitialWizardStep,
  evaluateSystemChecks,
  getNextWizardStep,
  hasSessionSyncMismatch,
  isWizardSessionAuthenticated,
  saveGrokbotOnboardingSkipped,
  shouldAutoAdvanceStep1,
  type WizardStep,
} from './wizard-logic';

export interface UseWizardSessionFlowOptions {
  session?: GrokbotSessionStatus;
  grokbot: GrokbotOverviewSummary;
  connected: boolean;
  onSessionUpdated: (next: GrokbotSessionStatus) => void;
  onOpenAuthModal: () => void;
  onSkipOffline: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export function useWizardSessionFlow({
  session,
  grokbot,
  connected,
  onSessionUpdated,
  onOpenAuthModal,
  onSkipOffline,
  onRefresh,
  onToast,
}: UseWizardSessionFlowOptions) {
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
  }, [
    step,
    terminalOpen,
    isAuthenticated,
    connected,
    applySessionUpdate,
    goToStep,
    onRefresh,
    onToast,
  ]);

  const openInlineTerminal = useCallback((cmd = 'gbot doctor') => {
    setTerminalCommand(cmd);
    setTerminalOpen(true);
  }, []);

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
        'GrokBot login window opened on the XploreOS screen (Workspace 9). Press F12 when finished.'
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Could not open GrokBot on the XploreOS screen'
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

  return {
    localSession,
    sessionRef,
    step,
    maxStepReached,
    terminalOpen,
    setTerminalOpen,
    terminalCommand,
    skipping,
    autofixBusy,
    autofixNotes,
    authActionBusy,
    localWindowOpened,
    step2Diagnostic,
    checks,
    isAuthenticated,
    syncMismatch,
    canAutoAdvanceStep1,
    goToStep,
    applySessionUpdate,
    openInlineTerminal,
    handleSkipOffline,
    handleRunAutofix,
    handleStartRemoteSignIn,
    handleStartLocalSignIn,
    handleCheckSignedInNow,
  };
}
