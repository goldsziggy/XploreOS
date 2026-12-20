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
  onGrant: (kind: ScreenTimeGrantKind, pin: string) => Promise<{ ok: boolean; error?: string }>;
  onFirstPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
}> = ({ screenTime, mustChangePin, onGrant, onFirstPin }) => {
  const [step, setStep] = useState<'pin' | 'choose'>('pin');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (screenTime.bedtimeActive) {
    return (
      <div data-testid="bedtime-overlay" style={sheetStyle}>
        <div style={cardStyle}>
          <h2 style={{ margin: 0, fontSize: 28, fontWeight: 700 }}>Bedtime Quiet Hours</h2>
          <p style={{ fontSize: 16, margin: 0, color: '#9CA3AF', lineHeight: 1.55 }}>
            XploreOS is resting until {screenTime.bedtimeEnd}. Your stories, coins, and mail will be right here in the morning.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="time-up-overlay" style={sheetStyle}>
      <div style={cardStyle}>
        <h2 style={{ margin: 0, fontSize: 28, fontWeight: 700 }}>Time for a Break</h2>
        <p style={{ fontSize: 15.5, margin: 0, color: '#9CA3AF', lineHeight: 1.5 }}>
          Today&apos;s minutes are complete. A grown-up can add more time (or enable Free Explore from the Parent Console).
        </p>
        {step === 'pin' && mustChangePin ? (
          <NewPinForm
            error={error}
            onSubmit={(next) => {
              setBusy(true);
              void onFirstPin(next).then((result) => {
                setBusy(false);
                if (!result.ok) setError(result.error ?? 'Try another PIN');
                else {
                  setPin(next);
                  setError(null);
                  setStep('choose');
                }
              });
            }}
          />
        ) : null}
        {step === 'pin' && !mustChangePin ? (
          <PinPad
            title="Parent PIN"
            detail="Choose how much time to add."
            error={error}
            submitLabel={busy ? 'Checking…' : 'Continue'}
            onSubmit={(next) => {
              setPin(next);
              setError(null);
              setStep('choose');
            }}
          />
        ) : null}
        {step === 'choose' ? (
          <div data-testid="time-grant-choices" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
            {CHOICES.map((choice) => (
              <button
                key={choice.kind}
                type="button"
                className="xploreos-pill-btn xploreos-pill-green"
                style={{ fontSize: 15, padding: '10px 16px' }}
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void onGrant(choice.kind, pin).then((result) => {
                    setBusy(false);
                    if (!result.ok) {
                      setError(result.error ?? 'That PIN did not work');
                      setStep('pin');
                    }
                  });
                }}
              >
                {choice.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
};

const sheetStyle: React.CSSProperties = {
  position: 'absolute',
  inset: 0,
  zIndex: 140,
  background: 'rgba(10, 13, 20, 0.78)',
  backdropFilter: 'blur(12px)',
  display: 'grid',
  placeItems: 'center',
  padding: 20,
};

const cardStyle: React.CSSProperties = {
  width: 'min(540px, 92vw)',
  background: 'rgba(24, 30, 42, 0.94)',
  color: '#F3F4F6',
  borderRadius: 20,
  border: '1px solid rgba(255, 255, 255, 0.14)',
  boxShadow: '0 28px 68px rgba(0, 0, 0, 0.65)',
  padding: 28,
  display: 'flex',
  flexDirection: 'column',
  gap: 16,
  alignItems: 'center',
  textAlign: 'center',
};
