import React, { useState } from 'react';
import type { ScreenTimeGrantKind, ScreenTimeStatus } from '@xploreos/shared';
import { NewPinForm, PinPad } from './PinPad';

const CHOICES: Array<{ kind: ScreenTimeGrantKind; label: string }> = [
  { kind: 'plus_15', label: '+15 minutes' },
  { kind: 'plus_30', label: '+30 minutes' },
  { kind: 'plus_60', label: '+60 minutes' },
  { kind: 'until_bedtime', label: 'Until bedtime' },
];

export const TimeUpOverlay: React.FC<{
  screenTime: ScreenTimeStatus;
  mustChangePin: boolean;
  onVerifyPin?: (pin: string) => Promise<{ ok: boolean; token?: string; error?: string }>;
  onGrant: (kind: ScreenTimeGrantKind, pin: string, token?: string) => Promise<{ ok: boolean; error?: string }>;
  onFirstPin: (pin: string) => Promise<{ ok: boolean; token?: string; error?: string }>;
  onEnableFreeExplore?: (token: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenParentMode?: (token: string) => void;
  onSwitchProfile?: () => void;
}> = ({
  screenTime,
  mustChangePin,
  onVerifyPin,
  onGrant,
  onFirstPin,
  onEnableFreeExplore,
  onOpenParentMode,
  onSwitchProfile,
}) => {
  const [step, setStep] = useState<'pin' | 'choose'>('pin');
  const [bedtimeOverrideOpen, setBedtimeOverrideOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [parentToken, setParentToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  const handleFreeExplore = async () => {
    if (busy || !onEnableFreeExplore || !parentToken) return;
    setBusy(true);
    setError(null);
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

  if (screenTime.bedtimeActive && !bedtimeOverrideOpen) {
    return (
      <div data-testid="bedtime-overlay" className="xploreos-modal-backdrop">
        <div className="xploreos-modal-card">
          <h2 style={{ margin: 0, fontSize: 28, fontWeight: 700 }}>Bedtime Quiet Hours</h2>
          <p style={{ fontSize: 16, margin: 0, color: 'var(--xplore-text-muted)', lineHeight: 1.55 }}>
            XploreOS is resting until {screenTime.bedtimeEnd}. Your stories, coins, and mail will be right here in the morning.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 8 }}>
            <button
              type="button"
              data-testid="bedtime-parent-override-btn"
              className="xploreos-pill-btn"
              style={{ fontSize: 14, padding: '8px 16px' }}
              onClick={() => setBedtimeOverrideOpen(true)}
            >
              Parent Override (PIN)
            </button>
            {onSwitchProfile ? (
              <button
                type="button"
                className="xploreos-pill-btn"
                style={{ fontSize: 14, padding: '8px 16px' }}
                onClick={onSwitchProfile}
              >
                Switch Explorer
              </button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="time-up-overlay" className="xploreos-modal-backdrop">
      <div className="xploreos-modal-card">
        <h2 style={{ margin: 0, fontSize: 28, fontWeight: 700 }}>
          {screenTime.bedtimeActive ? 'Bedtime Override' : 'Time for a Break'}
        </h2>
        <p style={{ fontSize: 15.5, margin: 0, color: 'var(--xplore-text-muted)', lineHeight: 1.5 }}>
          {screenTime.bedtimeActive
            ? `Quiet hours run until ${screenTime.bedtimeEnd}. Enter the Parent PIN to enable Free Explore or open Parent Mode.`
            : "Today's minutes are complete. A grown-up can add more time, enable Free Explore, or open Parent Mode."}
        </p>
        {step === 'pin' && mustChangePin ? (
          <NewPinForm
            error={error}
            onSubmit={(next) => {
              if (busy) return;
              setBusy(true);
              void onFirstPin(next)
                .then((result) => {
                  if (!result.ok) setError(result.error ?? 'Try another PIN');
                  else {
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
            detail="Type or tap the Parent PIN (0–9, Enter)."
            error={error}
            submitLabel={busy ? 'Checking…' : 'Continue'}
            onSubmit={(next) => {
              void handlePinSubmit(next);
            }}
            onCancel={screenTime.bedtimeActive ? () => setBedtimeOverrideOpen(false) : undefined}
          />
        ) : null}
        {step === 'choose' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', width: '100%' }}>
            {!screenTime.bedtimeActive ? (
              <div data-testid="time-grant-choices" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
                {CHOICES.map((choice) => (
                  <button
                    key={choice.kind}
                    type="button"
                    className="xploreos-pill-btn xploreos-pill-green"
                    style={{ fontSize: 15, padding: '10px 16px' }}
                    disabled={busy}
                    onClick={() => void handleGrantChoice(choice.kind)}
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            ) : null}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
              {onEnableFreeExplore && parentToken ? (
                <button
                  type="button"
                  data-testid="time-up-free-explore-btn"
                  className="xploreos-pill-btn xploreos-pill-blue"
                  style={{ fontSize: 14.5, padding: '10px 16px' }}
                  disabled={busy}
                  onClick={() => void handleFreeExplore()}
                >
                  Enable Free Explore Mode
                </button>
              ) : null}
              {onOpenParentMode && parentToken ? (
                <button
                  type="button"
                  data-testid="time-up-parent-mode-btn"
                  className="xploreos-pill-btn"
                  style={{ fontSize: 14.5, padding: '10px 16px' }}
                  disabled={busy}
                  onClick={() => onOpenParentMode(parentToken)}
                >
                  Open Parent Mode
                </button>
              ) : null}
            </div>

            {error ? (
              <div role="alert" style={{ color: 'var(--xplore-semantic-stop)', fontSize: 14, fontWeight: 600, textAlign: 'center' }}>
                {error}
              </div>
            ) : null}
          </div>
        ) : null}

        {onSwitchProfile ? (
          <div style={{ marginTop: 4 }}>
            <button
              type="button"
              className="xploreos-pill-btn"
              style={{ fontSize: 13.5, padding: '6px 14px', opacity: 0.9 }}
              onClick={onSwitchProfile}
            >
              Switch Explorer
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
