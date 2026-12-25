import React from 'react';
import type { GrokbotSessionStatus } from '@xploreos/shared';
import {
  AlertTriangle,
  ArrowLeft,
  Monitor,
  MonitorPlay,
  RefreshCw,
  Terminal,
  Wrench,
} from 'lucide-react';

export interface Step2SignInProps {
  session: GrokbotSessionStatus;
  connected: boolean;
  authActionBusy: 'remote' | 'local' | 'check' | null;
  localWindowOpened: boolean;
  syncMismatch: boolean;
  step2Diagnostic: string | null;
  autofixBusy: boolean;
  onStartRemoteSignIn: () => void;
  onStartLocalSignIn: () => void;
  onRunAutofix: () => void;
  onOpenTerminal: () => void;
  onBack: () => void;
  onCheckSignedInNow: () => void;
}

export const Step2SignIn: React.FC<Step2SignInProps> = ({
  session,
  connected,
  authActionBusy,
  localWindowOpened,
  syncMismatch,
  step2Diagnostic,
  autofixBusy,
  onStartRemoteSignIn,
  onStartLocalSignIn,
  onRunAutofix,
  onOpenTerminal,
  onBack,
  onCheckSignedInNow,
}) => (
  <div className="stack-col" data-testid="wizard-step-2">
    <div className="gw-quick-grid">
      <button
        type="button"
        className="gw-box-btn active-blue"
        data-testid="wizard-signin-remote"
        disabled={!connected || authActionBusy !== null}
        onClick={onStartRemoteSignIn}
      >
        <div className="gw-box-top">
          <h3 className="gw-box-title">Sign In Right Here</h3>
        </div>
        <div className="gw-wizard-check-sub">
          Stream the GrokBot login screen directly inside this :8443 browser
        </div>
        <div className="gw-box-bottom">
          <span className="gw-tile-icon accent-blue" aria-hidden="true">
            <MonitorPlay size={16} />
          </span>
          <span className="gw-tile-status tone-ok">
            {authActionBusy === 'remote' ? 'Opening…' : 'Live Stream'}
          </span>
        </div>
      </button>

      <button
        type="button"
        className={`gw-box-btn ${localWindowOpened ? 'active-emerald' : ''}`}
        data-testid="wizard-signin-local"
        disabled={!connected || authActionBusy !== null}
        onClick={onStartLocalSignIn}
      >
        <div className="gw-box-top">
          <h3 className="gw-box-title">Sign In on XploreOS Screen</h3>
        </div>
        <div className="gw-wizard-check-sub">
          Open GrokBot on the XploreOS display (Workspace 9 · press F12 when done)
        </div>
        <div className="gw-box-bottom">
          <span className="gw-tile-icon accent-purple" aria-hidden="true">
            <Monitor size={16} />
          </span>
          <span className={`gw-tile-status ${localWindowOpened ? 'tone-ok' : 'tone-neutral'}`}>
            {authActionBusy === 'local'
              ? 'Opening…'
              : localWindowOpened
                ? 'Open on Screen'
                : 'Device Screen'}
          </span>
        </div>
      </button>
    </div>

    <div className="info-callout" role="note">
      Sign in and complete 2FA. Once you see your GrokBot home screen, wait 3 seconds—XploreOS
      detects your session automatically.
    </div>

    {localWindowOpened && (
      <div className="sub-panel" style={{ borderColor: 'var(--gw-blue-border)' }}>
        <div className="sub-panel-title">
          <Monitor size={14} /> GrokBot is open on Workspace 9
        </div>
        <span className="gw-wizard-check-sub">
          Finish signing in on the XploreOS screen, then press <strong>F12</strong> to return to
          XploreOS. Checking every 3 seconds automatically.
        </span>
      </div>
    )}

    {(syncMismatch || step2Diagnostic) && (
      <div className="alert-banner alert-amber" role="alert" data-testid="wizard-sync-mismatch">
        <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div className="stack-col" style={{ gap: 8, flex: 1 }}>
          <div>
            <strong>GrokBot sign-in detected, but CLI session needs sync</strong>
            <div style={{ marginTop: 3 }}>
              <code>
                {step2Diagnostic ||
                  session.grokBotAppSession.error ||
                  session.grokBotAppSession.code ||
                  session.lastAuthError ||
                  session.suggestedFix ||
                  'session sync pending'}
              </code>
            </div>
          </div>
          <div className="gw-wizard-actions-row">
            <button
              type="button"
              className="btn btn-blue btn-sm gw-wizard-btn"
              disabled={!connected || autofixBusy}
              onClick={onRunAutofix}
            >
              <Wrench size={14} className={autofixBusy ? 'spin' : ''} />
              {autofixBusy ? 'Fixing…' : 'Fix Automatically'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm gw-wizard-btn"
              onClick={onOpenTerminal}
            >
              <Terminal size={14} /> Open CLI Terminal
            </button>
          </div>
        </div>
      </div>
    )}

    <div className="gw-wizard-footer">
      <button type="button" className="btn btn-ghost gw-wizard-btn" onClick={onBack}>
        <ArrowLeft size={14} /> Back
      </button>
      <button
        type="button"
        className="btn btn-emerald gw-wizard-btn"
        data-testid="wizard-check-now"
        disabled={!connected || authActionBusy !== null}
        onClick={onCheckSignedInNow}
      >
        <RefreshCw size={14} className={authActionBusy === 'check' ? 'spin' : ''} />
        {authActionBusy === 'check' ? 'Checking…' : "I'm signed in — Check now"}
      </button>
    </div>
  </div>
);
