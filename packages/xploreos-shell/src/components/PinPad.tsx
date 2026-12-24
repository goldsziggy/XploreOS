import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyPinKeyAction,
  mapKeyboardEventToPinAction,
  PIN_KEYPAD_CELLS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  type PinKeypadKey,
} from '@xploreos/shared';
import { ArrowLeft } from 'lucide-react';
import { useCapabilities } from '../context/TransportContext';
import { uiSfx } from '../utils/sound-fx';
import '../styles/gates-grid.css';

export interface PinPadProps {
  title: string;
  detail?: string;
  error?: string | null;
  submitLabel?: string;
  compact?: boolean;
  busy?: boolean;
  onSubmit: (pin: string) => void;
  onCancel?: () => void;
}

export const PinPad: React.FC<PinPadProps> = ({
  title,
  detail,
  error,
  submitLabel = 'Unlock',
  compact = false,
  busy = false,
  onSubmit,
  onCancel,
}) => {
  const capabilities = useCapabilities();
  const [pin, setPin] = useState('');
  const [rattleKey, setRattleKey] = useState(0);
  const lastErrorRef = useRef<string | null | undefined>(null);

  useEffect(() => {
    if (error && error !== lastErrorRef.current) {
      uiSfx.lockedRattle();
      setRattleKey((count) => count + 1);
    }
    lastErrorRef.current = error;
  }, [error]);

  const handleAction = useCallback(
    (action: PinKeypadKey) => {
      if (busy) return;
      const result = applyPinKeyAction(pin, action, {
        minLength: PIN_MIN_LENGTH,
        maxLength: PIN_MAX_LENGTH,
      });
      if (action === 'submit') {
        if (result.shouldSubmit) {
          uiSfx.clickThunk();
          onSubmit(result.pin);
        } else {
          uiSfx.lockedRattle();
          setRattleKey((count) => count + 1);
        }
        return;
      }
      if (result.pin !== pin) {
        uiSfx.clickThunk();
        setPin(result.pin);
      }
    },
    [busy, onSubmit, pin]
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const mapped = mapKeyboardEventToPinAction(event.key);
      if (!mapped) return;

      if (mapped === 'submit' && target?.closest('[data-pin-allow-enter="true"]')) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      if (mapped === 'cancel') {
        if (pin.length > 0) {
          uiSfx.clickThunk();
          setPin('');
        } else {
          onCancel?.();
        }
        return;
      }

      if (mapped === 'submit') {
        if (busy) return;
        const result = applyPinKeyAction(pin, 'submit', {
          minLength: PIN_MIN_LENGTH,
          maxLength: PIN_MAX_LENGTH,
        });
        if (result.shouldSubmit) {
          uiSfx.clickThunk();
          const submitted = result.pin;
          window.setTimeout(() => onSubmit(submitted), 0);
        }
        return;
      }

      handleAction(mapped);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, handleAction, onCancel, onSubmit, pin]);

  const dotCount = Math.max(PIN_MIN_LENGTH, Math.min(pin.length, PIN_MAX_LENGTH));
  const canSubmit = pin.length >= PIN_MIN_LENGTH && !busy;

  return (
    <form
      className={`kid-facing xg-pin-form${compact ? ' is-compact' : ''}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit) {
          uiSfx.clickThunk();
          onSubmit(pin);
        }
      }}
    >
      <div className="xg-pin-header">
        <h2 className="xg-pin-title">{title}</h2>
        {detail ? <p className="xg-pin-detail">{detail}</p> : null}
        {capabilities.isWebDemo ? (
          <div
            className="xg-demo-pin-helper"
            data-testid="demo-pin-helper"
            style={{
              marginTop: 6,
              padding: '4px 10px',
              borderRadius: 999,
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              color: '#047857',
              fontSize: '0.78rem',
              fontWeight: 700,
              display: 'inline-block',
            }}
          >
            Demo Parent PIN: 1234
          </div>
        ) : null}
      </div>

      <div
        key={rattleKey}
        role="group"
        aria-label="Parent PIN"
        className={`xg-pin-dots-bar${rattleKey > 0 ? ' xploreos-card-rattle' : ''}`}
      >
        <div className="xg-pin-dots-row" aria-hidden="true">
          {Array.from({ length: dotCount }, (_, idx) => (
            <span
              key={idx}
              className={`xg-pin-dot${idx < pin.length ? ' is-filled' : ''}`}
              data-filled={idx < pin.length ? 'true' : 'false'}
            />
          ))}
        </div>
        <span className="xg-sr-only" aria-live="polite">
          {pin.length} of {PIN_MAX_LENGTH} digits entered
        </span>
        {pin.length > 0 ? (
          <button
            type="button"
            className="xg-pin-clear-btn"
            data-testid="shell-pin-clear"
            data-pin-allow-enter="true"
            aria-label="Clear PIN"
            disabled={busy}
            onClick={() => handleAction('clear')}
          >
            Clear
          </button>
        ) : null}
      </div>

      <div className="xg-pin-grid" data-testid="shell-pin-keypad" role="group" aria-label="PIN keypad">
        {PIN_KEYPAD_CELLS.map((cell) => {
          const isSubmit = cell.kind === 'submit';
          const isAction = cell.kind === 'action';
          const isDisabled = busy || (isSubmit && pin.length < PIN_MIN_LENGTH);
          const cellClass = [
            'xg-pin-cell',
            isAction ? 'xg-pin-cell--action' : '',
            isSubmit ? 'xg-pin-cell--submit' : '',
            isSubmit && canSubmit ? 'is-ready' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={cell.key}
              type={isSubmit ? 'submit' : 'button'}
              className={cellClass}
              data-testid={`shell-pin-key-${cell.key}`}
              aria-label={isSubmit ? submitLabel : cell.ariaLabel}
              title={isSubmit ? submitLabel : cell.ariaLabel}
              disabled={isDisabled}
              onClick={
                isSubmit
                  ? undefined
                  : () => {
                      handleAction(cell.key);
                    }
              }
            >
              {isSubmit && busy ? '…' : cell.label}
            </button>
          );
        })}
      </div>

      {error ? (
        <div role="alert" className="xg-pin-alert">
          {error}
        </div>
      ) : null}

      {onCancel ? (
        <div className="xg-pin-footer">
          <button
            type="button"
            className="xg-boxed-btn"
            data-pin-allow-enter="true"
            disabled={busy}
            onClick={() => {
              uiSfx.clickThunk();
              onCancel();
            }}
          >
            <ArrowLeft size={16} />
            Back
          </button>
        </div>
      ) : null}
    </form>
  );
};

export interface NewPinFormProps {
  error?: string | null;
  busy?: boolean;
  onSubmit: (pin: string) => void;
  onCancel?: () => void;
}

export const NewPinForm: React.FC<NewPinFormProps> = ({ error, busy = false, onSubmit, onCancel }) => {
  const capabilities = useCapabilities();
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const canSave = pin.length >= PIN_MIN_LENGTH && again.length >= PIN_MIN_LENGTH && !busy;

  return (
    <form
      className="kid-facing xg-newpin-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (pin.length < PIN_MIN_LENGTH) {
          uiSfx.lockedRattle();
          setLocalError(`Choose at least ${PIN_MIN_LENGTH} digits.`);
          return;
        }
        if (pin === '1234') {
          uiSfx.lockedRattle();
          setLocalError('1234 is not allowed. Pick a stronger PIN.');
          return;
        }
        if (pin !== again) {
          uiSfx.lockedRattle();
          setLocalError('Those PINs do not match.');
          return;
        }
        setLocalError(null);
        uiSfx.clickThunk();
        onSubmit(pin);
      }}
    >
      <div className="xg-pin-header">
        <h2 className="xg-pin-title">Choose a Parent PIN</h2>
        <p className="xg-pin-detail">
          Pick {PIN_MIN_LENGTH} to {PIN_MAX_LENGTH} numbers (not 1234).
        </p>
      </div>

      <label className="xg-newpin-field">
        New PIN
        <input
          type="password"
          className="xg-newpin-input"
          value={pin}
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={PIN_MAX_LENGTH}
          placeholder="••••"
          disabled={busy}
          onChange={(event) => {
            setLocalError(null);
            setPin(event.target.value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH));
          }}
        />
      </label>

      <label className="xg-newpin-field">
        Type it again
        <input
          type="password"
          className="xg-newpin-input"
          value={again}
          inputMode="numeric"
          autoComplete="new-password"
          maxLength={PIN_MAX_LENGTH}
          placeholder="••••"
          disabled={busy}
          onChange={(event) => {
            setLocalError(null);
            setAgain(event.target.value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH));
          }}
        />
      </label>

      {localError || error ? (
        <div role="alert" className="xg-pin-alert">
          {localError || error}
        </div>
      ) : null}

      <button type="submit" className="xg-boxed-btn xg-boxed-btn--primary xg-boxed-btn--block" disabled={!canSave}>
        {busy ? 'Saving…' : 'Save Parent PIN'}
      </button>

      {onCancel ? (
        <button
          type="button"
          className="xg-boxed-btn xg-boxed-btn--block"
          disabled={busy}
          onClick={() => {
            uiSfx.clickThunk();
            onCancel();
          }}
        >
          <ArrowLeft size={16} />
          Back
        </button>
      ) : null}
    </form>
  );
};
