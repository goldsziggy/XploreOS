import React from 'react';
import type { GrokbotSessionStatus } from '@xploreos/shared';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FolderLock,
  Monitor,
  Terminal,
  Wrench,
} from 'lucide-react';
import {
  formatVersionBadge,
  type SystemCheckResult,
} from './wizard-logic';

export interface Step1SystemCheckProps {
  session: GrokbotSessionStatus;
  cliVersion?: string | null;
  checks: SystemCheckResult;
  canAutoAdvanceStep1: boolean;
  connected: boolean;
  autofixBusy: boolean;
  autofixNotes: string[];
  onRunAutofix: () => void;
  onContinue: () => void;
}

export const Step1SystemCheck: React.FC<Step1SystemCheckProps> = ({
  session,
  cliVersion,
  checks,
  canAutoAdvanceStep1,
  connected,
  autofixBusy,
  autofixNotes,
  onRunAutofix,
  onContinue,
}) => (
  <div className="stack-col" data-testid="wizard-step-1">
    <div className="gw-wizard-check-grid">
      <div
        className={`gw-wizard-check-box ${
          checks.appOk
            ? session.clientKind === 'chromium-fallback'
              ? 'warn'
              : 'ok'
            : 'warn'
        }`}
      >
        <div className="gw-wizard-check-top">
          <span className="gw-wizard-check-title">GrokBot App</span>
          <Monitor size={15} className="muted-icon" />
        </div>
        <div>
          <span
            className={`pill-badge ${
              checks.appOk
                ? session.clientKind === 'chromium-fallback'
                  ? 'pill-amber'
                  : 'pill-emerald'
                : 'pill-amber'
            }`}
          >
            {checks.appOk
              ? session.clientKind === 'chromium-fallback'
                ? 'Web Fallback'
                : formatVersionBadge(session.appVersion)
              : 'Not Found'}
          </span>
        </div>
      </div>

      <div
        className={`gw-wizard-check-box ${
          checks.serviceOk
            ? 'ok'
            : session.serviceState === 'error'
              ? 'error'
              : 'warn'
        }`}
      >
        <div className="gw-wizard-check-top">
          <span className="gw-wizard-check-title">Background Service</span>
          <Cpu size={15} className="muted-icon" />
        </div>
        <div>
          <span
            className={`pill-badge ${
              checks.serviceOk
                ? 'pill-emerald'
                : session.serviceState === 'error'
                  ? 'pill-crimson'
                  : 'pill-amber'
            }`}
          >
            {checks.serviceOk
              ? 'Running'
              : session.serviceState === 'error'
                ? 'Error'
                : 'Stopped'}
          </span>
        </div>
      </div>

      <div className={`gw-wizard-check-box ${checks.profileOk ? 'ok' : 'warn'}`}>
        <div className="gw-wizard-check-top">
          <span className="gw-wizard-check-title">Profile Sync</span>
          <FolderLock size={15} className="muted-icon" />
        </div>
        <div>
          <span className={`pill-badge ${checks.profileOk ? 'pill-emerald' : 'pill-amber'}`}>
            {checks.profileOk ? 'Synced · 0700' : 'Needs Sync'}
          </span>
        </div>
      </div>

      <div className={`gw-wizard-check-box ${checks.cliOk ? 'ok' : 'warn'}`}>
        <div className="gw-wizard-check-top">
          <span className="gw-wizard-check-title">CLI gbot</span>
          <Terminal size={15} className="muted-icon" />
        </div>
        <div>
          <span className={`pill-badge ${checks.cliOk ? 'pill-emerald' : 'pill-amber'}`}>
            {checks.cliOk
              ? cliVersion
                ? formatVersionBadge(cliVersion)
                : 'Ready'
              : 'Check Needed'}
          </span>
        </div>
      </div>
    </div>

    {checks.allGreen ? (
      <div className="sub-panel" style={{ borderColor: 'var(--gw-emerald-border)' }}>
        <div className="panel-head" style={{ alignItems: 'center' }}>
          <span className="pill-badge pill-emerald">
            <CheckCircle2 size={13} />
            {canAutoAdvanceStep1
              ? 'All 4 checks passed — advancing in 1s…'
              : 'All 4 checks passed'}
          </span>
          <button
            type="button"
            className="btn btn-emerald btn-sm gw-wizard-btn"
            onClick={onContinue}
          >
            Continue <ArrowRight size={14} />
          </button>
        </div>
      </div>
    ) : (
      <div className="stack-col">
        <div className="alert-banner alert-amber" role="status">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
          <div className="stack-col" style={{ gap: 4 }}>
            <strong>Quick fix available</strong>
            <span>{checks.summary}</span>
            {autofixNotes.length > 0 && (
              <span className="mono-muted">Actions taken: {autofixNotes.join(' · ')}</span>
            )}
          </div>
        </div>

        <div className="gw-wizard-actions-row">
          <button
            type="button"
            className="btn btn-blue gw-wizard-btn"
            data-testid="wizard-autofix-btn"
            disabled={!connected || autofixBusy}
            onClick={onRunAutofix}
          >
            <Wrench size={15} className={autofixBusy ? 'spin' : ''} />
            {autofixBusy ? 'Fixing Automatically…' : 'Fix Automatically'}
          </button>
          <button
            type="button"
            className="btn btn-secondary gw-wizard-btn"
            onClick={onContinue}
          >
            Continue Anyway <ArrowRight size={14} />
          </button>
        </div>
      </div>
    )}
  </div>
);
