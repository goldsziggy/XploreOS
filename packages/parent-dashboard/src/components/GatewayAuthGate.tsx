import React, { useCallback, useEffect, useState } from 'react';
import {
  applyPinKeyAction,
  mapKeyboardEventToPinAction,
  PIN_KEYPAD_CELLS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  type DeviceTlsInfo,
  type PinKeypadKey,
} from '@xploreos/shared';
import { AlertCircle } from 'lucide-react';
import { AdminAuthError, loginDashboard, saveFirstParentPin } from '../api';
import { useCapabilities } from '../context/TransportContext';
import { CertTrustHelp } from './CertTrustHelp';

export interface GatewayAuthGateProps {
  authMode: 'loading' | 'pin' | 'first-run';
  resolvedTheme: 'light' | 'dark';
  tls?: DeviceTlsInfo;
  onAuthModeChange: (mode: 'pin' | 'first-run') => void;
  onAuthenticated: () => Promise<void>;
}

export const GatewayAuthGate: React.FC<GatewayAuthGateProps> = ({
  authMode,
  resolvedTheme,
  tls,
  onAuthModeChange,
  onAuthenticated,
}) => {
  const capabilities = useCapabilities();

  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [firstRunStep, setFirstRunStep] = useState<'create' | 'confirm'>('create');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const activeAuthPin = authMode === 'first-run' && firstRunStep === 'confirm' ? pinAgain : pin;

  const setActiveAuthPin = useCallback(
    (nextValue: string) => {
      if (authMode === 'first-run' && firstRunStep === 'confirm') {
        setPinAgain(nextValue);
      } else {
        setPin(nextValue);
      }
    },
    [authMode, firstRunStep]
  );

  const submitAuthPin = useCallback(() => {
    if (authBusy || authMode === 'loading') return;
    if (authMode === 'first-run') {
      if (firstRunStep === 'create') {
        if (pin.length < PIN_MIN_LENGTH) return;
        if (pin === '1234') {
          setAuthError('1234 is not allowed. Choose a stronger PIN.');
          return;
        }
        setAuthError(null);
        setPinAgain('');
        setFirstRunStep('confirm');
        return;
      }
      if (pinAgain.length < PIN_MIN_LENGTH) return;
      if (pin !== pinAgain) {
        setAuthError('Those PINs do not match.');
        setPinAgain('');
        return;
      }
      setAuthBusy(true);
      setAuthError(null);
      void saveFirstParentPin(pin)
        .then(() => onAuthenticated())
        .catch((err: unknown) =>
          setAuthError(err instanceof Error ? err.message : 'Could not save the PIN')
        )
        .finally(() => setAuthBusy(false));
      return;
    }

    if (pin.length < PIN_MIN_LENGTH) return;
    setAuthBusy(true);
    setAuthError(null);
    void loginDashboard(pin)
      .then(() => onAuthenticated())
      .catch((err: unknown) => {
        if (err instanceof AdminAuthError && err.code === 'PIN_CHANGE_REQUIRED') {
          setPin('');
          setPinAgain('');
          setFirstRunStep('create');
          onAuthModeChange('first-run');
          return;
        }
        setAuthError(err instanceof Error ? err.message : 'Incorrect Parent PIN');
      })
      .finally(() => setAuthBusy(false));
  }, [authBusy, authMode, firstRunStep, onAuthModeChange, onAuthenticated, pin, pinAgain]);

  const handleAuthKeypadAction = useCallback(
    (action: PinKeypadKey) => {
      if (authBusy || authMode === 'loading') return;
      const result = applyPinKeyAction(activeAuthPin, action, {
        minLength: PIN_MIN_LENGTH,
        maxLength: PIN_MAX_LENGTH,
      });
      if (action === 'submit') {
        if (result.shouldSubmit) {
          submitAuthPin();
        }
        return;
      }
      if (result.pin !== activeAuthPin) {
        setAuthError(null);
        setActiveAuthPin(result.pin);
      }
    },
    [activeAuthPin, authBusy, authMode, setActiveAuthPin, submitAuthPin]
  );

  // Physical keyboard support (0-9, Backspace, Delete, Enter, Escape) on the Auth Gate 3x4 PIN keypad
  useEffect(() => {
    if (authMode !== 'pin' && authMode !== 'first-run') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      const target = ev.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('.auth-cert-wrap'))
      ) {
        return;
      }

      const mapped = mapKeyboardEventToPinAction(ev.key);
      if (!mapped) return;

      if (mapped === 'submit' && target?.closest('[data-pin-allow-enter="true"]')) {
        return;
      }

      ev.preventDefault();
      ev.stopPropagation();

      if (mapped === 'cancel') {
        if (activeAuthPin.length > 0) {
          setAuthError(null);
          setActiveAuthPin('');
        } else if (authMode === 'first-run' && firstRunStep === 'confirm') {
          setAuthError(null);
          setFirstRunStep('create');
        }
        return;
      }

      handleAuthKeypadAction(mapped);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeAuthPin, authMode, firstRunStep, handleAuthKeypadAction, setActiveAuthPin]);

  const authDotCount = Math.max(PIN_MIN_LENGTH, Math.min(activeAuthPin.length, PIN_MAX_LENGTH));
  const canSubmitAuth = activeAuthPin.length >= PIN_MIN_LENGTH && !authBusy;
  const authSubmitAriaLabel =
    authMode === 'first-run'
      ? firstRunStep === 'create'
        ? 'Continue to confirm PIN'
        : authBusy
          ? 'Saving PIN…'
          : 'Save PIN'
      : authBusy
        ? 'Unlocking…'
        : 'Unlock';

  return (
    <div className="auth-gate">
      <form
        className="auth-card gw-auth-card panel-card"
        onSubmit={(event) => {
          event.preventDefault();
          submitAuthPin();
        }}
      >
        <div className="gw-auth-head">
          <img
            src={
              resolvedTheme === 'dark'
                ? '/assets/branding/xploreos-lockup-dark.svg'
                : '/assets/branding/xploreos-lockup-light.svg'
            }
            alt="XploreOS — EXPLORE · EXPERIENCE · ENJOY"
            className="gw-auth-lockup"
            data-testid="gw-auth-lockup"
          />
          <div className="auth-badge-row">
            <span className="pill-badge pill-emerald">
              <span className="status-dot dot-emerald" />
              Parent Gateway · :8443
            </span>
            {capabilities.isWebDemo ? (
              <span className="pill-badge pill-amber" data-testid="demo-pin-helper">
                Demo Parent PIN: 1234
              </span>
            ) : null}
          </div>
          <h1 className="auth-title gw-sr-only">XploreOS Parent Gateway</h1>
          <p className="panel-subtitle">
            {authMode === 'first-run'
              ? firstRunStep === 'create'
                ? 'Choose a new 4–8 digit Parent PIN. 1234 is not allowed.'
                : 'Re-enter your new Parent PIN to confirm.'
              : authMode === 'loading'
                ? 'Connecting to XploreOS control plane…'
                : 'Tap the keypad or type the Parent PIN to unlock.'}
          </p>
        </div>

        {authMode !== 'loading' ? (
          <div className="stack-col">
            {authMode === 'first-run' ? (
              <div className="gw-first-run-steps" role="tablist" aria-label="First-run PIN setup steps">
                <button
                  type="button"
                  role="tab"
                  aria-selected={firstRunStep === 'create'}
                  data-pin-allow-enter="true"
                  className={`gw-first-run-step${
                    firstRunStep === 'create' ? ' is-active' : ' is-done'
                  }`}
                  disabled={authBusy}
                  onClick={() => {
                    setAuthError(null);
                    setFirstRunStep('create');
                  }}
                >
                  1. New PIN
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={firstRunStep === 'confirm'}
                  data-pin-allow-enter="true"
                  className={`gw-first-run-step${
                    firstRunStep === 'confirm' ? ' is-active' : ''
                  }`}
                  disabled={authBusy || pin.length < PIN_MIN_LENGTH || pin === '1234'}
                  onClick={() => {
                    setAuthError(null);
                    setFirstRunStep('confirm');
                  }}
                >
                  2. Confirm PIN
                </button>
              </div>
            ) : null}

            <div
              className="gw-pin-dots-bar"
              role="group"
              aria-label={
                authMode === 'first-run' && firstRunStep === 'confirm'
                  ? 'Confirm Parent PIN'
                  : 'Parent PIN'
              }
            >
              <div className="gw-pin-dots-row" aria-hidden="true">
                {Array.from({ length: authDotCount }, (_, idx) => (
                  <span
                    key={idx}
                    className={`gw-pin-dot${idx < activeAuthPin.length ? ' is-filled' : ''}`}
                    data-filled={idx < activeAuthPin.length ? 'true' : 'false'}
                  />
                ))}
              </div>
              <span className="gw-sr-only" aria-live="polite">
                {activeAuthPin.length} of {PIN_MAX_LENGTH} digits entered
              </span>
              {activeAuthPin.length > 0 ? (
                <button
                  type="button"
                  className="gw-pin-clear-btn"
                  data-testid="gw-pin-clear"
                  data-pin-allow-enter="true"
                  aria-label="Clear PIN"
                  disabled={authBusy}
                  onClick={() => handleAuthKeypadAction('clear')}
                >
                  Clear
                </button>
              ) : null}
            </div>

            <div
              className="gw-pin-grid"
              data-testid="gw-auth-keypad"
              role="group"
              aria-label="Parent PIN keypad"
            >
              {PIN_KEYPAD_CELLS.map((cell) => {
                const isSubmit = cell.kind === 'submit';
                const isAction = cell.kind === 'action';
                const isDisabled = authBusy || (isSubmit && !canSubmitAuth);
                const cellClass = [
                  'gw-pin-cell',
                  isAction ? 'gw-pin-cell--action' : '',
                  isSubmit ? 'gw-pin-cell--submit' : '',
                  isSubmit && canSubmitAuth ? 'is-ready' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={cell.key}
                    type={isSubmit ? 'submit' : 'button'}
                    className={cellClass}
                    data-testid={`gw-pin-key-${cell.key}`}
                    aria-label={isSubmit ? authSubmitAriaLabel : cell.ariaLabel}
                    title={isSubmit ? authSubmitAriaLabel : cell.ariaLabel}
                    disabled={isDisabled}
                    onClick={
                      isSubmit
                        ? undefined
                        : () => {
                            handleAuthKeypadAction(cell.key);
                          }
                    }
                  >
                    {isSubmit && authBusy ? '…' : cell.label}
                  </button>
                );
              })}
            </div>

            {authError ? (
              <div className="alert-banner alert-crimson" role="alert">
                <AlertCircle size={14} />
                <span>{authError}</span>
              </div>
            ) : null}

            {authMode === 'first-run' && firstRunStep === 'confirm' ? (
              <div className="gw-auth-secondary-row">
                <button
                  type="button"
                  className="gw-auth-back-btn"
                  data-pin-allow-enter="true"
                  disabled={authBusy}
                  onClick={() => {
                    setAuthError(null);
                    setPinAgain('');
                    setFirstRunStep('create');
                  }}
                >
                  Change first PIN
                </button>
              </div>
            ) : (
              <p className="gw-auth-kbd-hint">Keys 0–9, Backspace, Enter</p>
            )}
          </div>
        ) : null}
      </form>
      <div className="auth-cert-wrap">
        <CertTrustHelp tls={tls} />
      </div>
    </div>
  );
};
