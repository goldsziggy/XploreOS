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
  const [step, setStep] = useState<'pin' | 'choose'>(mustChangePin ? 'pin' : 'pin');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (screenTime.bedtimeActive) {
    return (
      <div data-testid="bedtime-overlay" style={sheetStyle}>
        <div style={cardStyle}>
          <h2 style={{ margin: 0, fontSize: 32 }}>It's bedtime</h2>
          <p style={{ fontSize: 20, margin: 0 }}>
            XploreOS is resting until {screenTime.bedtimeEnd}. Coins and mail will be here in the morning.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="time-up-overlay" style={sheetStyle}>
      <div style={cardStyle}>
        <h2 style={{ margin: 0, fontSize: 32 }}>Time for a break</h2>
        <p style={{ fontSize: 20, margin: 0 }}>
          Today's minutes are used up. A grown-up can add more. Extra time ends at bedtime ({screenTime.bedtimeStart}).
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
            title="Grown-up PIN"
            detail="Then choose how much time to add."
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
                style={{ fontSize: 20 }}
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
  background: 'rgba(28, 18, 8, 0.62)',
  display: 'grid',
  placeItems: 'center',
  padding: 20,
};

const cardStyle: React.CSSProperties = {
  width: 'min(640px, 94vw)',
  background: '#FFF8E8',
  color: '#3B2412',
  borderRadius: 28,
  border: '5px solid #C4842A',
  padding: 24,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  alignItems: 'center',
  textAlign: 'center',
};
