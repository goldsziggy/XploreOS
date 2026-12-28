import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { GrokbotSessionStatus } from '@xploreos/shared';
import {
  AlertTriangle,
  CheckCircle2,
  CornerDownLeft,
  Delete,
  KeyRound,
  LogOut,
  MonitorPlay,
  RefreshCw,
  Send,
  Terminal,
  X,
} from 'lucide-react';
import {
  buildAuthenticatedWsUrl,
  DEFAULT_GROKBOT_SESSION,
  fetchGrokbotSessionStatus,
  resetGrokbotSession,
  restartGrokbotApp,
  startGrokbotAuth,
  stopGrokbotAuth,
  testGrokbotCli,
} from '../api';
import { domKeyToKeysym, LiteRfbClient, type RfbStatus } from '../utils/rfb-client';
import type { ToastSender } from './PiggyBankCard';

/* ============================================================================
 * Guided Grokbot App Sign-In Modal (3-Step Stepper + HTML5 Canvas RFB 3.8)
 * ============================================================================ */

interface GrokbotAuthModalProps {
  open: boolean;
  session: GrokbotSessionStatus;
  onSessionUpdated: (session: GrokbotSessionStatus) => void;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const GrokbotAuthModal: React.FC<GrokbotAuthModalProps> = ({
  open,
  session,
  onSessionUpdated,
  onClose,
  onRefresh,
  onToast,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rfbRef = useRef<LiteRfbClient | null>(null);
  const pointerDownRef = useRef(false);
  const autoStoppedRef = useRef(false);

  const [rfbStatus, setRfbStatus] = useState<RfbStatus>('idle');
  const [rfbDetail, setRfbDetail] = useState<string>('Preparing headless Thick Client display…');
  const [fbSize, setFbSize] = useState<{ w: number; h: number }>({ w: 1024, h: 768 });
  const [helperText, setHelperText] = useState('');
  const [probing, setProbing] = useState(false);
  const [closing, setClosing] = useState(false);

  const isVerified =
    session.authState === 'authenticated' &&
    session.cliHealthy &&
    Boolean(session.grokBotAppSession?.usable || session.gatewayAuthPresent) &&
    !session.lastAuthError;
  const activeStep: 1 | 2 | 3 = isVerified ? 3 : rfbStatus === 'connected' ? 2 : 1;
  const clientModeLabel =
    session.clientKind === 'native'
      ? 'Grok Bot Desktop (Native)'
      : session.clientKind === 'chromium-fallback'
        ? 'Web Fallback (Install Native App)'
        : 'Thick Client';

  const handleClose = useCallback(async () => {
    if (closing) return;
    setClosing(true);
    try {
      rfbRef.current?.disconnect();
      rfbRef.current = null;
      const res = await stopGrokbotAuth();
      onSessionUpdated(res.session);
      await onRefresh();
    } catch {
      // Ensure modal still closes even if stop call fails
    } finally {
      setClosing(false);
      onClose();
    }
  }, [closing, onClose, onRefresh, onSessionUpdated]);

  // Connect RFB stream while modal is open and not yet verified
  useEffect(() => {
    if (!open) {
      autoStoppedRef.current = false;
      rfbRef.current?.disconnect();
      rfbRef.current = null;
      setRfbStatus('idle');
      return;
    }

    if (isVerified) {
      rfbRef.current?.disconnect();
      rfbRef.current = null;
      if (!autoStoppedRef.current && session.activeAuthMode === 'remote_stream') {
        autoStoppedRef.current = true;
        void stopGrokbotAuth()
          .then((res) => {
            onSessionUpdated(res.session);
            void onRefresh();
          })
          .catch(() => undefined);
      }
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    const wsPath = session.authStreamWsPath || '/ws/admin/grokbot-auth';
    const wsUrl = buildAuthenticatedWsUrl(wsPath);

    const client = new LiteRfbClient(canvas, {
      onStatus: (status, detail) => {
        setRfbStatus(status);
        if (detail) setRfbDetail(detail);
      },
      onSize: (w, h) => {
        setFbSize({ w, h });
      },
    });

    rfbRef.current = client;
    client.connect(wsUrl);

    return () => {
      client.disconnect();
      if (rfbRef.current === client) {
        rfbRef.current = null;
      }
    };
  }, [open, isVerified, session.authStreamWsPath, session.activeAuthMode, onRefresh, onSessionUpdated]);

  // Poll auth status gently while Step 2 canvas is open so Step 3 triggers automatically
  useEffect(() => {
    if (!open || isVerified) return;
    const id = window.setInterval(() => {
      void fetchGrokbotSessionStatus(true)
        .then((next) => {
          onSessionUpdated(next);
        })
        .catch(() => undefined);
    }, 5_000);
    return () => window.clearInterval(id);
  }, [open, isVerified, onSessionUpdated]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && document.activeElement !== canvasRef.current) {
        void handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, handleClose]);

  if (!open) return null;

  const mapPointerCoords = (ev: React.MouseEvent<HTMLCanvasElement> | React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    const x = ((ev.clientX - rect.left) / rect.width) * fbSize.w;
    const y = ((ev.clientY - rect.top) / rect.height) * fbSize.h;
    return { x, y };
  };

  const mouseButtonsToMask = (buttons: number): number => {
    let mask = 0;
    if (buttons & 1) mask |= 1; // Left
    if (buttons & 4) mask |= 2; // Middle
    if (buttons & 2) mask |= 4; // Right
    return mask;
  };

  const handleCanvasPointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    ev.preventDefault();
    canvasRef.current?.focus();
    canvasRef.current?.setPointerCapture(ev.pointerId);
    pointerDownRef.current = true;
    const { x, y } = mapPointerCoords(ev);
    const mask = ev.buttons ? mouseButtonsToMask(ev.buttons) : 1;
    rfbRef.current?.sendPointer(x, y, mask);
  };

  const handleCanvasPointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointerDownRef.current && ev.pointerType === 'touch') return;
    const { x, y } = mapPointerCoords(ev);
    rfbRef.current?.sendPointer(x, y, mouseButtonsToMask(ev.buttons));
  };

  const handleCanvasPointerUp = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    pointerDownRef.current = false;
    const { x, y } = mapPointerCoords(ev);
    rfbRef.current?.sendPointer(x, y, mouseButtonsToMask(ev.buttons));
  };

  const handleCanvasWheel = (ev: React.WheelEvent<HTMLCanvasElement>) => {
    ev.preventDefault();
    const { x, y } = mapPointerCoords(ev);
    rfbRef.current?.sendWheel(x, y, ev.deltaY);
  };

  const handleCanvasKey = (ev: React.KeyboardEvent<HTMLCanvasElement>, down: boolean) => {
    const sym = domKeyToKeysym(ev.key);
    if (sym === null) return;
    ev.preventDefault();
    rfbRef.current?.sendKey(sym, down);
  };

  const handleSendHelperText = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!helperText) return;
    rfbRef.current?.sendText(helperText);
    setHelperText('');
  };

  const sendSpecialKey = (keysym: number) => {
    rfbRef.current?.sendKey(keysym, true);
    rfbRef.current?.sendKey(keysym, false);
  };

  const handleVerifyNow = async () => {
    setProbing(true);
    try {
      const res = await testGrokbotCli();
      onSessionUpdated(res.session);
      await onRefresh();
      if (res.session.authState === 'authenticated' && res.session.cliHealthy) {
        onToast('success', 'Grokbot CLI verified — returning to quiet background mode!');
      } else {
        onToast('info', 'Still waiting for sign-in completion inside Grokbot.');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'CLI check failed');
    } finally {
      setProbing(false);
    }
  };

  return (
    <div
      className="gw-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Guided Grokbot App Sign-In"
      data-testid="grokbot-auth-modal"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) void handleClose();
      }}
    >
      <div className="gw-dialog wide">
        <div className="gw-dialog-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <MonitorPlay size={18} className="icon-emerald" />
            <div>
              <h2 className="gw-dialog-title">Guided Grokbot App Sign-In</h2>
              <div className="muted-text" style={{ fontSize: '0.75rem' }}>
                {clientModeLabel} · Authenticated localhost-only RFB stream over TLS (<code>/ws/admin/grokbot-auth</code>)
              </div>
            </div>
          </div>
          <button
            type="button"
            className="gw-icon-btn"
            aria-label="Close sign-in stream"
            disabled={closing}
            onClick={() => void handleClose()}
          >
            <X size={18} />
          </button>
        </div>

        {/* 3-Step Guided Stepper */}
        <div className="gw-stepper" aria-label="Sign-in steps">
          <div className={`gw-step-pill ${activeStep > 1 ? 'done' : 'active'}`}>
            <span className="gw-step-num">1</span>
            <span>Connect Stream</span>
          </div>
          <div className={`gw-step-pill ${activeStep === 2 ? 'active' : activeStep > 2 ? 'done' : ''}`}>
            <span className="gw-step-num">2</span>
            <span>Sign In Canvas</span>
          </div>
          <div className={`gw-step-pill ${activeStep === 3 ? 'done' : ''}`}>
            <span className="gw-step-num">3</span>
            <span>CLI Verified</span>
          </div>
        </div>

        {isVerified ? (
          <div className="sub-panel" style={{ alignItems: 'center', textAlign: 'center', padding: 24 }}>
            <CheckCircle2 size={36} className="icon-emerald" />
            <h3 className="panel-title" style={{ marginTop: 6 }}>
              Grokbot Signed In &amp; CLI Verified
            </h3>
            <p className="muted-text" style={{ margin: 0, maxWidth: 460 }}>
              <code>grok-bot-cli</code> is connected and authenticated. The remote sign-in stream has
              automatically closed so the device returns to quiet background mode.
            </p>
            <button
              type="button"
              className="btn btn-emerald"
              style={{ marginTop: 10 }}
              onClick={() => void handleClose()}
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="gw-rfb-stage">
              <canvas
                ref={canvasRef}
                width={fbSize.w}
                height={fbSize.h}
                tabIndex={0}
                className="gw-rfb-canvas"
                data-testid="grokbot-rfb-canvas"
                aria-label="Interactive Grokbot sign-in display"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onWheel={handleCanvasWheel}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => handleCanvasKey(e, true)}
                onKeyUp={(e) => handleCanvasKey(e, false)}
              />

              {rfbStatus !== 'connected' && (
                <div className="gw-rfb-overlay" data-testid="grokbot-rfb-status">
                  {rfbStatus === 'error' ? (
                    <AlertTriangle size={26} className="icon-amber" />
                  ) : (
                    <RefreshCw size={24} className="spin" />
                  )}
                  <div style={{ fontWeight: 650, fontSize: '0.9rem' }}>
                    {rfbStatus === 'error' ? 'Stream Not Ready' : 'Connecting Headless Display…'}
                  </div>
                  <div style={{ fontSize: '0.78rem', opacity: 0.85, maxWidth: 420 }}>
                    {rfbDetail}
                  </div>
                </div>
              )}
            </div>

            {/* Mobile & Password-Manager Text Input Helper */}
            <form className="gw-rfb-helper" onSubmit={handleSendHelperText}>
              <input
                id="gw-rfb-helper-input"
                name="rfbHelperText"
                type="text"
                className="field-input field-input-sm"
                style={{ flex: 1, minWidth: 180 }}
                value={helperText}
                onChange={(e) => setHelperText(e.target.value)}
                placeholder="Mobile helper: type or paste email, password or 2FA code…"
                aria-label="Send text to Grokbot sign-in canvas"
                autoComplete="off"
              />
              <button
                type="submit"
                className="btn btn-blue btn-xs"
                disabled={rfbStatus !== 'connected' || !helperText}
              >
                <Send size={12} /> Send Text
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                disabled={rfbStatus !== 'connected'}
                onClick={() => sendSpecialKey(0xff09)}
                title="Send Tab key"
              >
                Tab
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                disabled={rfbStatus !== 'connected'}
                onClick={() => sendSpecialKey(0xff0d)}
                title="Send Enter key"
              >
                <CornerDownLeft size={12} /> Enter
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                disabled={rfbStatus !== 'connected'}
                onClick={() => sendSpecialKey(0xff08)}
                title="Send Backspace key"
              >
                <Delete size={12} />
              </button>
            </form>

            <div className="panel-head" style={{ alignItems: 'center' }}>
              <span className="muted-text" style={{ fontSize: '0.76rem' }}>
                Click inside the window to type directly, or use the mobile helper above.
              </span>
              <div className="panel-head-actions">
                <button
                  type="button"
                  className="btn btn-emerald btn-sm"
                  disabled={probing}
                  onClick={() => void handleVerifyNow()}
                >
                  <CheckCircle2 size={14} />
                  {probing ? 'Checking CLI…' : 'Verify Sign-In'}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={closing}
                  onClick={() => void handleClose()}
                >
                  {closing ? 'Stopping Stream…' : 'Stop & Close'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * Inline GrokBot App & Sign-In Panel (Hosted inside ask-compass -> setup)
 * ============================================================================ */

interface GrokbotSessionPanelProps {
  session?: GrokbotSessionStatus;
  connected: boolean;
  onSessionUpdated: (session: GrokbotSessionStatus) => void;
  onOpenAuthModal: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const GrokbotSessionPanel: React.FC<GrokbotSessionPanelProps> = ({
  session,
  connected,
  onSessionUpdated,
  onOpenAuthModal,
  onRefresh,
  onToast,
}) => {
  const current = session ?? DEFAULT_GROKBOT_SESSION;
  const [busy, setBusy] = useState<'start' | 'test' | 'restart' | 'reset' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const isNativeClient = current.clientKind === 'native';
  const isFallbackClient = current.clientKind === 'chromium-fallback';

  const clientPill =
    !current.appInstalled || current.clientKind === 'none'
      ? { label: 'Not Installed', tone: 'pill-crimson' }
      : isFallbackClient
        ? { label: 'Web Fallback (Install Native App)', tone: 'pill-amber' }
        : current.serviceState === 'running'
          ? { label: 'Grok Bot Desktop (Native)', tone: 'pill-emerald' }
          : current.serviceState === 'error'
            ? { label: 'Native App Error', tone: 'pill-crimson' }
            : { label: 'Native App Stopped', tone: 'pill-amber' };

  const authPill =
    current.authState === 'authenticated'
      ? { label: 'Signed In', tone: 'pill-emerald' }
      : current.authState === 'expired'
        ? { label: 'Expired', tone: 'pill-crimson' }
        : current.authState === 'checking'
          ? { label: 'Checking…', tone: 'pill-slate' }
          : { label: 'Sign-In Required', tone: 'pill-amber' };

  const cliPill = current.cliHealthy
    ? { label: 'Connected', tone: 'pill-emerald' }
    : { label: 'Offline', tone: 'pill-amber' };

  const handleOpenSignIn = async () => {
    setBusy('start');
    try {
      const res = await startGrokbotAuth('remote_stream');
      onSessionUpdated(res.session);
      onOpenAuthModal();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to start Grokbot sign-in stream');
    } finally {
      setBusy(null);
    }
  };

  const handleTestCli = async () => {
    setBusy('test');
    try {
      const res = await testGrokbotCli();
      onSessionUpdated(res.session);
      await onRefresh();
      onToast(
        res.session.cliHealthy ? 'success' : 'info',
        res.session.cliHealthy
          ? 'grok-bot-cli probe succeeded and session is healthy.'
          : 'grok-bot-cli is offline or waiting for account sign-in.'
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'CLI test failed');
    } finally {
      setBusy(null);
    }
  };

  const handleRestart = async () => {
    setBusy('restart');
    try {
      const res = await restartGrokbotApp();
      onSessionUpdated(res.session);
      await onRefresh();
      onToast('info', 'Background Grokbot Thick Client restarted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Restart failed');
    } finally {
      setBusy(null);
    }
  };

  const handleReset = async () => {
    setBusy('reset');
    try {
      const res = await resetGrokbotSession();
      onSessionUpdated(res.session);
      setConfirmReset(false);
      await onRefresh();
      onToast('info', 'Signed out & reset Grokbot session on this device.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Session reset failed');
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      className="panel-card"
      aria-label="Guided Grokbot App and Sign-In"
      data-testid="grokbot-session-panel"
    >
      <div className="panel-head">
        <div className="panel-title-group">
          <KeyRound size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">Grokbot App &amp; Account Sign-In</h2>
            <p className="panel-subtitle">
              {isNativeClient
                ? <>Grok Bot Desktop (Native) keeps <code>grok-bot-cli</code> authenticated silently in the background</>
                : isFallbackClient
                  ? <>Web Fallback active — install the native Linux Grok Bot Desktop app so <code>grok-bot-cli</code> can read native session credentials</>
                  : <>Sign into the headless background Grokbot Thick Client once so <code>grok-bot-cli</code> stays connected silently</>}
            </p>
          </div>
        </div>
        {current.appVersion && (
          <span
            className={`pill-badge ${isFallbackClient ? 'pill-amber' : 'pill-slate'}`}
            title={current.appVersion}
            style={{ maxWidth: 'min(220px, 100%)', overflow: 'hidden', textOverflow: 'ellipsis', display: 'inline-block' }}
          >
            {/^\d/.test(current.appVersion.replace(/^v/, ''))
              ? `v${current.appVersion.replace(/^v/, '')}`
              : current.appVersion}
          </span>
        )}
      </div>

      {isFallbackClient && (
        <div className="alert-banner alert-amber" role="status">
          <AlertTriangle size={15} />
          <span>
            Running in <strong>Web Fallback (Install Native App)</strong> mode. Re-run the device
            installer while online to install the native Grok Bot Desktop client into{' '}
            <code>/opt/grokbot/grok-bot</code>.
          </span>
        </div>
      )}

      {/* 3 Crisp Live Status Pills */}
      <div className="gw-status-trio">
        <div className="inset-metric-box">
          <span className="inset-metric-label">THICK CLIENT</span>
          <div style={{ marginTop: 4 }}>
            <span className={`pill-badge ${clientPill.tone}`} data-testid="grokbot-pill-client">
              {clientPill.label}
            </span>
          </div>
        </div>

        <div className="inset-metric-box">
          <span className="inset-metric-label">ACCOUNT SESSION</span>
          <div style={{ marginTop: 4 }}>
            <span className={`pill-badge ${authPill.tone}`} data-testid="grokbot-pill-auth">
              {authPill.label}
            </span>
          </div>
        </div>

        <div className="inset-metric-box">
          <span className="inset-metric-label">CLI PROXY (grok-bot-cli)</span>
          <div style={{ marginTop: 4 }}>
            <span className={`pill-badge ${cliPill.tone}`} data-testid="grokbot-pill-cli">
              <Terminal size={11} /> {cliPill.label}
            </span>
          </div>
        </div>
      </div>

      {(current.lastAuthError || (current.authState === 'expired' && current.suggestedFix)) && (
        <div className="alert-banner alert-amber" role="alert">
          <AlertTriangle size={15} />
          <span>{current.lastAuthError || current.suggestedFix}</span>
        </div>
      )}

      {/* Primary Guided Sign-In CTA */}
      <button
        type="button"
        className="btn btn-blue btn-block"
        style={{ minHeight: 46, fontSize: '0.9rem' }}
        data-testid="open-grokbot-auth-btn"
        disabled={!connected || busy !== null}
        onClick={() => void handleOpenSignIn()}
      >
        <MonitorPlay size={16} />
        {busy === 'start'
          ? 'Starting Headless Sign-In Stream…'
          : current.authState === 'expired'
            ? 'Open Grokbot App to Refresh / Sign In'
            : 'Open Grokbot App to Sign In'}
      </button>

      {/* Secondary Lifecycle Controls */}
      <div className="panel-actions-row">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          data-testid="grokbot-test-cli-btn"
          disabled={!connected || busy !== null}
          onClick={() => void handleTestCli()}
        >
          <Terminal size={13} />
          {busy === 'test' ? 'Testing CLI…' : 'Test CLI Connection'}
        </button>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          data-testid="grokbot-restart-btn"
          disabled={!connected || busy !== null}
          onClick={() => void handleRestart()}
        >
          <RefreshCw size={13} className={busy === 'restart' ? 'spin' : ''} />
          {busy === 'restart' ? 'Restarting…' : 'Restart Background App'}
        </button>

        {!confirmReset ? (
          <button
            type="button"
            className="btn btn-crimson-ghost btn-sm"
            data-testid="grokbot-reset-btn"
            disabled={!connected || busy !== null}
            onClick={() => setConfirmReset(true)}
          >
            <LogOut size={13} />
            Sign Out &amp; Reset Session
          </button>
        ) : (
          <div className="inline-form-row">
            <button
              type="button"
              className="btn btn-crimson btn-sm"
              data-testid="grokbot-reset-confirm-btn"
              disabled={busy !== null}
              onClick={() => void handleReset()}
            >
              {busy === 'reset' ? 'Resetting…' : 'Confirm Reset'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setConfirmReset(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
