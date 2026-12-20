import React, { useEffect, useState } from 'react';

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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault();
        setPin((value) => (value.length >= 8 ? value : value + event.key));
      } else if (event.key === 'Backspace') {
        event.preventDefault();
        setPin((value) => value.slice(0, -1));
      } else if (event.key === 'Escape') {
        event.preventDefault();
        if (pin.length > 0) setPin('');
        else onCancel?.();
      } else if (event.key === 'Enter' && pin.length >= 4) {
        event.preventDefault();
        event.stopPropagation();
        const submitted = pin;
        window.setTimeout(() => onSubmit(submitted), 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel, onSubmit, pin]);
  return (
    <form
      className="kid-facing"
      onSubmit={(event) => {
        event.preventDefault();
        if (pin.length >= 4) onSubmit(pin);
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center', color: 'var(--xplore-text-primary)' }}
    >
      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{title}</h2>
      {detail ? <p style={{ margin: 0, fontSize: 14, color: 'var(--xplore-text-muted)', textAlign: 'center' }}>{detail}</p> : null}
      <div
        aria-label="Parent PIN"
        style={{
          letterSpacing: 10,
          fontSize: 24,
          minHeight: 36,
          padding: '4px 16px',
          borderRadius: 10,
          background: 'var(--xplore-surface-input)',
          border: '1px solid var(--xplore-border-hairline)',
          color: 'var(--xplore-text-primary)',
          minWidth: 160,
          textAlign: 'center',
        }}
      >
        {pin ? '•'.repeat(pin.length) : ' '}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 68px)', gap: 8 }}>
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className="xploreos-keypad-btn"
            style={{ fontSize: 19, height: 48 }}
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
        <div role="alert" style={{ color: 'var(--xplore-semantic-stop)', fontSize: 14, fontWeight: 600 }}>
          {error}
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
        {onCancel ? (
          <button type="button" className="xploreos-pill-btn" style={{ fontSize: 14, padding: '8px 16px' }} onClick={onCancel}>
            Back
          </button>
        ) : null}
        <button
          type="submit"
          className="xploreos-pill-btn xploreos-pill-green"
          style={{ fontSize: 14, padding: '8px 18px' }}
          disabled={pin.length < 4}
        >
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
      style={{ display: 'flex', flexDirection: 'column', gap: 12, width: 'min(380px, 90vw)', color: 'var(--xplore-text-primary)' }}
    >
      <h2 style={{ margin: 0, fontSize: 22, textAlign: 'center' }}>Choose a Parent PIN</h2>
      <p style={{ margin: 0, fontSize: 14, color: 'var(--xplore-text-muted)', textAlign: 'center' }}>
        Pick 4 to 8 numbers (not 1234).
      </p>
      <label style={{ fontSize: 13.5, fontWeight: 600 }}>
        New PIN
        <input
          value={pin}
          inputMode="numeric"
          autoComplete="new-password"
          onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 8))}
          style={{
            display: 'block',
            width: '100%',
            fontSize: 18,
            marginTop: 6,
            padding: '9px 12px',
            borderRadius: 9,
            border: '1px solid var(--xplore-border-strong)',
            background: 'var(--xplore-surface-input)',
            color: 'var(--xplore-text-primary)',
          }}
        />
      </label>
      <label style={{ fontSize: 13.5, fontWeight: 600 }}>
        Type it again
        <input
          value={again}
          inputMode="numeric"
          autoComplete="new-password"
          onChange={(event) => setAgain(event.target.value.replace(/\D/g, '').slice(0, 8))}
          style={{
            display: 'block',
            width: '100%',
            fontSize: 18,
            marginTop: 6,
            padding: '9px 12px',
            borderRadius: 9,
            border: '1px solid var(--xplore-border-strong)',
            background: 'var(--xplore-surface-input)',
            color: 'var(--xplore-text-primary)',
          }}
        />
      </label>
      {localError || error ? (
        <div role="alert" style={{ color: 'var(--xplore-semantic-stop)', fontWeight: 600, fontSize: 14 }}>
          {localError || error}
        </div>
      ) : null}
      <button type="submit" className="xploreos-pill-btn xploreos-pill-green" style={{ fontSize: 14, padding: '10px 16px' }}>
        Save Parent PIN
      </button>
    </form>
  );
};
