import React, { useState } from 'react';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'back'] as const;

export const PinPad: React.FC<{
  title: string;
  detail?: string;
  error?: string | null;
  submitLabel?: string;
  onSubmit: (pin: string) => void;
  onCancel?: () => void;
}> = ({ title, detail, error, submitLabel = 'Unlock', onSubmit, onCancel }) => {
  const [pin, setPin] = useState('');
  return (
    <form
      className="kid-facing"
      onSubmit={(event) => {
        event.preventDefault();
        if (pin.length >= 4) onSubmit(pin);
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}
    >
      <h2 style={{ margin: 0, fontSize: 28 }}>{title}</h2>
      {detail ? <p style={{ margin: 0, fontSize: 18, textAlign: 'center' }}>{detail}</p> : null}
      <div aria-label="Parent PIN" style={{ letterSpacing: 8, fontSize: 28, minHeight: 36 }}>
        {pin ? '•'.repeat(pin.length) : ' '}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 72px)', gap: 8 }}>
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className="xploreos-pill-btn"
            style={{ fontSize: 22, minHeight: 52 }}
            onClick={() => {
              if (key === 'clear') setPin('');
              else if (key === 'back') setPin((value) => value.slice(0, -1));
              else setPin((value) => (value.length >= 8 ? value : value + key));
            }}
          >
            {key === 'clear' ? 'C' : key === 'back' ? '⌫' : key}
          </button>
        ))}
      </div>
      {error ? (
        <div role="alert" style={{ color: '#9F1239', fontSize: 18, fontWeight: 800 }}>
          {error}
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 10 }}>
        {onCancel ? (
          <button type="button" className="xploreos-pill-btn" style={{ fontSize: 18 }} onClick={onCancel}>
            Back
          </button>
        ) : null}
        <button type="submit" className="xploreos-pill-btn xploreos-pill-green" style={{ fontSize: 18 }} disabled={pin.length < 4}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
};

export const NewPinForm: React.FC<{
  error?: string | null;
  onSubmit: (pin: string) => void;
}> = ({ error, onSubmit }) => {
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  return (
    <form
      className="kid-facing"
      onSubmit={(event) => {
        event.preventDefault();
        if (pin !== again) {
          setLocalError('Those PINs do not match.');
          return;
        }
        setLocalError(null);
        onSubmit(pin);
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, width: 'min(420px, 92vw)' }}
    >
      <h2 style={{ margin: 0, fontSize: 28, textAlign: 'center' }}>Choose a Parent PIN</h2>
      <p style={{ margin: 0, fontSize: 18, textAlign: 'center' }}>
        XploreOS will not use 1234. Pick 4 to 8 numbers your family will remember.
      </p>
      <label style={{ fontSize: 18, fontWeight: 800 }}>
        New PIN
        <input
          value={pin}
          inputMode="numeric"
          autoComplete="new-password"
          onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
          style={{ display: 'block', width: '100%', fontSize: 22, marginTop: 4, padding: 8 }}
        />
      </label>
      <label style={{ fontSize: 18, fontWeight: 800 }}>
        Type it again
        <input
          value={again}
          inputMode="numeric"
          autoComplete="new-password"
          onChange={(event) => setAgain(event.target.value.replace(/\D/g, '').slice(0, 8))}
          style={{ display: 'block', width: '100%', fontSize: 22, marginTop: 4, padding: 8 }}
        />
      </label>
      {localError || error ? (
        <div role="alert" style={{ color: '#9F1239', fontWeight: 800, fontSize: 18 }}>
          {localError || error}
        </div>
      ) : null}
      <button type="submit" className="xploreos-pill-btn xploreos-pill-green" style={{ fontSize: 18 }}>
        Save Parent PIN
      </button>
    </form>
  );
};
