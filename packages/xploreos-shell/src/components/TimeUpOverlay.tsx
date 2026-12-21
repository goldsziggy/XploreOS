import React, { useEffect, useRef, useState } from 'react';
import { DEFAULT_VISUAL_THEME, type ActivePlaySession, type ScreenTimeGrantKind, type ScreenTimeStatus, type VisualTheme } from '@xploreos/shared';
import {
  ArrowLeft,
  Clock,
  Coins,
  Compass,
  KeyRound,
  ListChecks,
  Moon,
  PauseCircle,
  Play,
  Shield,
  Users,
} from 'lucide-react';
import { speakText } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';
import { NewPinForm, PinPad } from './PinPad';
import { XploreLogo } from './XploreLogo';
import '../styles/gates-grid.css';

interface GrantChoice {
  kind: ScreenTimeGrantKind;
  title: string;
  pill: string;
  accent: 'emerald' | 'teal';
}

const GRANT_CHOICES: ReadonlyArray<GrantChoice> = [
  { kind: 'plus_15', title: '+15m', pill: 'Quick Boost', accent: 'emerald' },
  { kind: 'plus_30', title: '+30m', pill: 'Half Hour', accent: 'emerald' },
  { kind: 'plus_60', title: '+60m', pill: 'Full Hour', accent: 'emerald' },
  { kind: 'until_bedtime', title: 'Until Bedtime', pill: 'Rest of Day', accent: 'teal' },
];

export interface TimeUpOverlayProps {
  screenTime: ScreenTimeStatus;
  visualTheme?: VisualTheme;
  mustChangePin: boolean;
  coins?: number;
  unlockCost?: number;
  frozenSession?: ActivePlaySession | null;
  todayRemainingCount?: number;
  profilesCount?: number;
  onVerifyPin?: (pin: string) => Promise<{ ok: boolean; token?: string; error?: string }>;
  onGrant: (kind: ScreenTimeGrantKind, pin: string, token?: string) => Promise<{ ok: boolean; error?: string }>;
  onFirstPin: (pin: string) => Promise<{ ok: boolean; token?: string; error?: string }>;
  onEnableFreeExplore?: (token: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenParentMode?: (token: string) => void;
  onSwitchProfile?: () => void;
  onSpendCoins?: () => Promise<{ ok: boolean; error?: string }>;
  onEarnCoinsTasks?: () => void;
  onResumeFrozenApp?: (token: string) => Promise<{ ok: boolean; error?: string }>;
}

export const TimeUpOverlay: React.FC<TimeUpOverlayProps> = ({
  screenTime,
  visualTheme = DEFAULT_VISUAL_THEME,
  mustChangePin,
  coins = 0,
  unlockCost,
  frozenSession = null,
  todayRemainingCount,
  profilesCount,
  onVerifyPin,
  onGrant,
  onFirstPin,
  onEnableFreeExplore,
  onOpenParentMode,
  onSwitchProfile,
  onSpendCoins,
  onEarnCoinsTasks,
  onResumeFrozenApp,
}) => {
  const [step, setStep] = useState<'hub' | 'pin' | 'choose'>('hub');
  const [pin, setPin] = useState('');
  const [parentToken, setParentToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'warn' | 'danger' | 'ok' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [rattleSpend, setRattleSpend] = useState(false);
  const [rattleEarn, setRattleEarn] = useState(false);

  const spendTimerRef = useRef<number | null>(null);
  const earnTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spendTimerRef.current !== null) window.clearTimeout(spendTimerRef.current);
      if (earnTimerRef.current !== null) window.clearTimeout(earnTimerRef.current);
    };
  }, []);

  const isBedtime = screenTime.bedtimeActive;
  const isFrozen = Boolean(frozenSession?.frozen);
  const effectiveUnlockCost = unlockCost ?? frozenSession?.unlockCostCoins ?? 20;
  const canSpendCoins = coins >= effectiveUnlockCost && !isBedtime;

  const triggerRattle = (target: 'spend' | 'earn') => {
    uiSfx.lockedRattle();
    if (target === 'spend') {
      if (spendTimerRef.current !== null) window.clearTimeout(spendTimerRef.current);
      setRattleSpend(false);
      window.requestAnimationFrame(() => {
        setRattleSpend(true);
        spendTimerRef.current = window.setTimeout(() => {
          setRattleSpend(false);
          spendTimerRef.current = null;
        }, 320);
      });
    } else {
      if (earnTimerRef.current !== null) window.clearTimeout(earnTimerRef.current);
      setRattleEarn(false);
      window.requestAnimationFrame(() => {
        setRattleEarn(true);
        earnTimerRef.current = window.setTimeout(() => {
          setRattleEarn(false);
          earnTimerRef.current = null;
        }, 320);
      });
    }
  };

  const handleSpendCoinsClick = async () => {
    if (busy) return;
    if (isBedtime) {
      const cue = `Bedtime quiet hours run until ${screenTime.bedtimeEnd}. Your coins will be ready in the morning.`;
      triggerRattle('spend');
      setFeedback({ text: cue, tone: 'warn' });
      void speakText(cue);
      return;
    }
    if (coins < effectiveUnlockCost) {
      const needed = Math.max(1, effectiveUnlockCost - coins);
      const cue = `You have ${coins} coins. Earn ${needed} more in Today Tasks to unlock 15 extra minutes.`;
      triggerRattle('spend');
      setFeedback({ text: cue, tone: 'warn' });
      void speakText(cue);
      return;
    }
    if (!onSpendCoins) {
      const cue = 'Ask a grown-up to enter the Parent PIN to add more time.';
      triggerRattle('spend');
      setFeedback({ text: cue, tone: 'warn' });
      void speakText(cue);
      return;
    }

    setBusy(true);
    setFeedback(null);
    setError(null);
    uiSfx.clickThunk();
    try {
      const result = await onSpendCoins();
      if (!result.ok) {
        const msg = result.error ?? 'Could not spend coins right now.';
        triggerRattle('spend');
        setFeedback({ text: msg, tone: 'danger' });
        void speakText(msg);
      } else {
        uiSfx.coinMintFanfare();
        setFeedback({ text: '15 extra minutes unlocked!', tone: 'ok' });
      }
    } catch {
      const msg = 'Could not spend coins right now. Try Parent PIN.';
      triggerRattle('spend');
      setFeedback({ text: msg, tone: 'danger' });
      void speakText(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleEarnTasksClick = () => {
    if (busy) return;
    if (isBedtime) {
      const cue = `Bedtime quiet hours run until ${screenTime.bedtimeEnd}. Today tasks open again in the morning.`;
      triggerRattle('earn');
      setFeedback({ text: cue, tone: 'warn' });
      void speakText(cue);
      return;
    }
    if (onEarnCoinsTasks) {
      uiSfx.clickThunk();
      onEarnCoinsTasks();
      return;
    }
    const cue = 'Finish a Today task to earn coins for more playtime.';
    setFeedback({ text: cue, tone: 'warn' });
    void speakText(cue);
  };

  const handlePinSubmit = async (enteredPin: string) => {
    if (busy) return;
    setError(null);
    if (!onVerifyPin) {
      setPin(enteredPin);
      setStep('choose');
      return;
    }
    setBusy(true);
    try {
      const result = await onVerifyPin(enteredPin);
      if (!result.ok || !result.token) {
        setError(result.error ?? 'Incorrect Parent PIN');
        return;
      }
      setPin(enteredPin);
      setParentToken(result.token);
      setStep('choose');
    } catch {
      setError('Could not verify Parent PIN. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleGrantChoice = async (kind: ScreenTimeGrantKind) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    uiSfx.clickThunk();
    try {
      const result = await onGrant(kind, pin, parentToken ?? undefined);
      if (!result.ok) {
        setError(result.error ?? 'Could not add time');
        if (!parentToken) setStep('pin');
      }
    } catch {
      setError('Could not add minutes. Try Free Explore or Parent Mode.');
    } finally {
      setBusy(false);
    }
  };

  const handleResumeFrozen = async () => {
    if (busy || !onResumeFrozenApp || !parentToken) return;
    setBusy(true);
    setError(null);
    uiSfx.clickThunk();
    try {
      const result = await onResumeFrozenApp(parentToken);
      if (!result.ok) {
        setError(result.error ?? 'Could not resume paused app.');
      }
    } catch {
      setError('Could not resume paused app.');
    } finally {
      setBusy(false);
    }
  };

  const handleFreeExplore = async () => {
    if (busy || !onEnableFreeExplore || !parentToken) return;
    setBusy(true);
    setError(null);
    uiSfx.clickThunk();
    try {
      const result = await onEnableFreeExplore(parentToken);
      if (!result.ok) {
        setError(result.error ?? 'Could not enable Free Explore Mode');
      }
    } catch {
      setError('Could not enable Free Explore Mode.');
    } finally {
      setBusy(false);
    }
  };

  const headerTitle = isBedtime
    ? step === 'hub'
      ? 'Bedtime Quiet Hours'
      : 'Bedtime Override'
    : isFrozen
      ? 'Time Paused · Game Saved in RAM'
      : 'Time Paused · Take a Breather';

  const headerSubtitle = isBedtime
    ? isFrozen && frozenSession
      ? `XploreOS is resting until ${screenTime.bedtimeEnd}. ${frozenSession.appTitle} is safely saved in memory until morning.`
      : `XploreOS is resting until ${screenTime.bedtimeEnd}. Your stories, coins, and mail will be right here in the morning.`
    : isFrozen && frozenSession
      ? `${frozenSession.appTitle} is safely frozen in memory — nothing was lost. Spend coins, finish a Today task, or ask a grown-up to continue.`
      : "Today's playtime is paused. Spend coins for +15m, earn coins in Today Tasks, or ask a grown-up to unlock.";

  const tasksPillLabel = isBedtime
    ? 'Morning'
    : typeof todayRemainingCount === 'number'
      ? todayRemainingCount === 0
        ? 'All Done'
        : `${todayRemainingCount} ${todayRemainingCount === 1 ? 'Task' : 'Tasks'} Left`
      : 'Learn Tasks';

  const profilesPillLabel =
    typeof profilesCount === 'number'
      ? `${profilesCount} ${profilesCount === 1 ? 'Profile' : 'Profiles'}`
      : 'Profiles';

  const overlayTestId = isBedtime && step === 'hub' ? 'bedtime-overlay' : 'time-up-overlay';

  return (
    <div data-testid={overlayTestId} className="xploreos-modal-backdrop xg-lock-backdrop">
      <div className="xploreos-modal-card xg-lock-card">
        <div className="xg-lock-header">
          <XploreLogo variant="lockup" visualTheme={visualTheme} width={144} />
          <div className="xg-lock-badge-row">
            {isBedtime ? (
              <span className="xg-status-pill tone-neutral">
                <Moon size={13} />
                Quiet until {screenTime.bedtimeEnd}
              </span>
            ) : (
              <span className="xg-status-pill tone-warn">
                <Clock size={13} />
                {screenTime.usedAwakeMinutes}m / {screenTime.limitMinutes + screenTime.extensionMinutes}m today
              </span>
            )}
            {isFrozen && frozenSession ? (
              <span className="xg-status-pill tone-ok">
                <PauseCircle size={13} />
                Saved in RAM · {frozenSession.appTitle}
              </span>
            ) : null}
          </div>
          <h2 className="xg-lock-title">{headerTitle}</h2>
          <p className="xg-lock-subtitle">{headerSubtitle}</p>
        </div>

        {step === 'hub' ? (
          <>
            <div className="xg-lock-grid" role="group" aria-label="Time paused actions">
              {/* 1. Spend Coins · +15m */}
              <button
                type="button"
                data-testid="lock-action-spend-coins"
                className={`xg-lock-box${!canSpendCoins ? ' is-locked' : ''}${rattleSpend ? ' xploreos-card-rattle' : ''}`}
                aria-disabled={!canSpendCoins}
                disabled={busy}
                onClick={() => void handleSpendCoinsClick()}
              >
                <span className="xg-lock-box-title">Spend {effectiveUnlockCost} Coins · +15m</span>
                <div className="xg-lock-box-bottom">
                  <span className={`xg-icon-squircle ${canSpendCoins ? 'accent-emerald' : 'accent-amber'}`}>
                    <Coins size={18} />
                  </span>
                  <span
                    className={`xg-status-pill ${
                      isBedtime ? 'tone-neutral' : canSpendCoins ? 'tone-ok' : 'tone-warn'
                    }`}
                  >
                    {coins} Coins
                  </span>
                </div>
              </button>

              {/* 2. Earn Coins · Today Tasks */}
              <button
                type="button"
                data-testid="lock-action-earn-tasks"
                className={`xg-lock-box${isBedtime ? ' is-locked' : ''}${rattleEarn ? ' xploreos-card-rattle' : ''}`}
                aria-disabled={isBedtime}
                disabled={busy}
                onClick={handleEarnTasksClick}
              >
                <span className="xg-lock-box-title">Earn Coins · Today Tasks</span>
                <div className="xg-lock-box-bottom">
                  <span className="xg-icon-squircle accent-emerald">
                    <ListChecks size={18} />
                  </span>
                  <span className={`xg-status-pill ${isBedtime ? 'tone-neutral' : 'tone-ok'}`}>
                    {tasksPillLabel}
                  </span>
                </div>
              </button>

              {/* 3. Parent PIN Unlock */}
              <button
                type="button"
                data-testid="lock-action-parent-pin"
                className="xg-lock-box"
                disabled={busy}
                onClick={() => {
                  uiSfx.clickThunk();
                  setError(null);
                  setFeedback(null);
                  setStep('pin');
                }}
              >
                <span
                  data-testid={isBedtime ? 'bedtime-parent-override-btn' : undefined}
                  className="xg-lock-box-title"
                >
                  Parent PIN Unlock
                </span>
                <div className="xg-lock-box-bottom">
                  <span className="xg-icon-squircle accent-blue">
                    <KeyRound size={18} />
                  </span>
                  <span className="xg-status-pill tone-neutral">{isBedtime ? 'Override' : 'PIN'}</span>
                </div>
              </button>

              {/* 4. Switch Explorer */}
              <button
                type="button"
                data-testid="lock-action-switch-explorer"
                className="xg-lock-box"
                disabled={busy || !onSwitchProfile}
                onClick={() => {
                  uiSfx.clickThunk();
                  onSwitchProfile?.();
                }}
              >
                <span className="xg-lock-box-title">Switch Explorer</span>
                <div className="xg-lock-box-bottom">
                  <span className="xg-icon-squircle accent-purple">
                    <Users size={18} />
                  </span>
                  <span className="xg-status-pill tone-neutral">{profilesPillLabel}</span>
                </div>
              </button>
            </div>

            {feedback ? (
              <div
                role="status"
                aria-live="polite"
                className={`xg-lock-feedback${feedback.tone !== 'warn' ? ` tone-${feedback.tone}` : ''}`}
              >
                {feedback.text}
              </div>
            ) : null}
          </>
        ) : null}

        {step === 'pin' && mustChangePin ? (
          <NewPinForm
            error={error}
            busy={busy}
            onCancel={() => {
              setError(null);
              setStep('hub');
            }}
            onSubmit={(next) => {
              if (busy) return;
              setBusy(true);
              void onFirstPin(next)
                .then((result) => {
                  if (!result.ok) {
                    setError(result.error ?? 'Try another PIN');
                  } else {
                    setPin(next);
                    if (result.token) setParentToken(result.token);
                    setError(null);
                    setStep('choose');
                  }
                })
                .catch(() => setError('Could not save Parent PIN.'))
                .finally(() => setBusy(false));
            }}
          />
        ) : null}

        {step === 'pin' && !mustChangePin ? (
          <PinPad
            title="Parent PIN"
            detail="Tap the keypad or type 0–9 and Enter."
            error={error}
            busy={busy}
            submitLabel={busy ? 'Checking…' : 'Unlock'}
            onSubmit={(next) => {
              void handlePinSubmit(next);
            }}
            onCancel={() => {
              setError(null);
              setStep('hub');
            }}
          />
        ) : null}

        {step === 'choose' ? (
          <div className="xg-lock-choose-wrap">
            {!isBedtime ? (
              <>
                <div className="xg-lock-section-label">Grant Extra Time</div>
                <div data-testid="time-grant-choices" className="xg-lock-grid">
                  {GRANT_CHOICES.map((choice) => (
                    <button
                      key={choice.kind}
                      type="button"
                      className="xg-lock-box"
                      disabled={busy}
                      onClick={() => void handleGrantChoice(choice.kind)}
                    >
                      <span className="xg-lock-box-title">{choice.title}</span>
                      <div className="xg-lock-box-bottom">
                        <span className={`xg-icon-squircle accent-${choice.accent}`}>
                          {choice.kind === 'until_bedtime' ? <Moon size={18} /> : <Clock size={18} />}
                        </span>
                        <span className="xg-status-pill tone-ok">
                          {choice.kind === 'until_bedtime' ? `To ${screenTime.bedtimeStart}` : choice.pill}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            ) : null}

            {(frozenSession && onResumeFrozenApp && parentToken) ||
            (onEnableFreeExplore && parentToken) ||
            (onOpenParentMode && parentToken) ? (
              <>
                <div className="xg-lock-section-label">Parent Controls</div>
                <div className="xg-lock-grid">
                  {frozenSession && onResumeFrozenApp && parentToken ? (
                    <button
                      type="button"
                      data-testid="time-up-resume-frozen-btn"
                      className="xg-lock-box xg-lock-box--wide"
                      disabled={busy}
                      onClick={() => void handleResumeFrozen()}
                    >
                      <span className="xg-lock-box-title">Resume Paused App · SIGCONT</span>
                      <div className="xg-lock-box-bottom">
                        <span className="xg-icon-squircle accent-amber">
                          <Play size={18} />
                        </span>
                        <span className="xg-status-pill tone-ok">{frozenSession.appTitle}</span>
                      </div>
                    </button>
                  ) : null}

                  {onEnableFreeExplore && parentToken ? (
                    <button
                      type="button"
                      data-testid="time-up-free-explore-btn"
                      className="xg-lock-box"
                      disabled={busy}
                      onClick={() => void handleFreeExplore()}
                    >
                      <span className="xg-lock-box-title">Free Explore</span>
                      <div className="xg-lock-box-bottom">
                        <span className="xg-icon-squircle accent-blue">
                          <Compass size={18} />
                        </span>
                        <span className="xg-status-pill tone-ok">No Limits</span>
                      </div>
                    </button>
                  ) : null}

                  {onOpenParentMode && parentToken ? (
                    <button
                      type="button"
                      data-testid="time-up-parent-mode-btn"
                      className="xg-lock-box"
                      disabled={busy}
                      onClick={() => {
                        uiSfx.clickThunk();
                        onOpenParentMode(parentToken);
                      }}
                    >
                      <span className="xg-lock-box-title">Open Parent Mode</span>
                      <div className="xg-lock-box-bottom">
                        <span className="xg-icon-squircle accent-purple">
                          <Shield size={18} />
                        </span>
                        <span className="xg-status-pill tone-neutral">Console</span>
                      </div>
                    </button>
                  ) : null}
                </div>
              </>
            ) : null}

            {error ? (
              <div role="alert" className="xg-pin-alert" style={{ width: '100%' }}>
                {error}
              </div>
            ) : null}

            <div className="xg-pin-footer">
              <button
                type="button"
                className="xg-boxed-btn"
                disabled={busy}
                onClick={() => {
                  uiSfx.clickThunk();
                  setError(null);
                  setStep('hub');
                }}
              >
                <ArrowLeft size={16} />
                Back
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
