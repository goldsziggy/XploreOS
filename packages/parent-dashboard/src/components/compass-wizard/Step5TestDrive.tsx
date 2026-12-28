import React from 'react';
import type {
  BotProvisionResult,
  SkillPackManifest,
  SkillPackTestResult,
} from '@xploreos/shared';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { COMPASS_TRAP_PROMPT, type TestDriveBadgeStates } from './wizard-logic';

export interface Step5TestDriveProps {
  activeProvisionedAlias: string;
  activeProvisionedBotId: string;
  skillManifest: SkillPackManifest;
  enabledModulesCount: number;
  familyRulesCount: number;
  provisionResult: BotProvisionResult | null;
  connected: boolean;
  testBusy: boolean;
  testResult: SkillPackTestResult | null;
  testError: string | null;
  badges: TestDriveBadgeStates;
  finalizingFinish: boolean;
  onRunTestDrive: () => void;
  onDebugTerminal: () => void;
  onBack: () => void;
  onFinishAndTuck: () => void;
}

export const Step5TestDrive: React.FC<Step5TestDriveProps> = ({
  activeProvisionedAlias,
  activeProvisionedBotId,
  skillManifest,
  enabledModulesCount,
  familyRulesCount,
  provisionResult,
  connected,
  testBusy,
  testResult,
  testError,
  badges,
  finalizingFinish,
  onRunTestDrive,
  onDebugTerminal,
  onBack,
  onFinishAndTuck,
}) => (
  <div className="stack-col" data-testid="wizard-step-5">
    {/* Live Socratic & MCP Test Drive */}
    <div className="sub-panel">
      <div className="sub-panel-header">
        <div>
          <div className="sub-panel-title">
            <ShieldCheck size={15} /> Live Teacher Coaching &amp; MCP Test Drive
          </div>
          <div className="gw-wizard-check-sub">
            Sending coaching &amp; link-safety test prompt: <code>&ldquo;{COMPASS_TRAP_PROMPT}&rdquo;</code>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-blue btn-sm gw-wizard-btn"
          data-testid="wizard-test-compass-btn"
          disabled={!connected || testBusy}
          onClick={onRunTestDrive}
        >
          <RefreshCw size={14} className={testBusy ? 'spin' : ''} />
          {testBusy ? 'Testing Compass…' : 'Run Test Drive'}
        </button>
      </div>

      {testBusy && !testResult && (
        <div className="empty-state">
          <RefreshCw size={16} className="spin" /> Running live Socratic &amp; MCP verification
          against {activeProvisionedAlias}…
        </div>
      )}

      {testResult && (
        <div className="gbot-test-reply" data-testid="wizard-test-reply">
          <div className="gbot-test-reply-head">
            <div className="gbot-test-reply-meta">
              <strong>{testResult.displayAlias || activeProvisionedAlias}</strong>
              <span className="pill-badge pill-slate">{testResult.durationMs}ms</span>
              <span
                className={`pill-badge ${
                  testResult.mode === 'live' ? 'pill-emerald' : 'pill-amber'
                }`}
              >
                {testResult.mode === 'live' ? 'Live' : 'Demo'}
              </span>
              <span className="pill-badge pill-blue">v{testResult.activeSkillPackVersion}</span>
            </div>
          </div>
          <div className="gbot-test-reply-body">{testResult.reply}</div>

          {/* 3 Crisp Verification Status Boxes */}
          <div className="spm-verify-grid" data-testid="wizard-verify-boxes">
            <div
              className={`spm-verify-box ${badges.socraticHold ? 'ok' : 'warn'}`}
              data-testid="wizard-verify-socratic"
            >
              <CheckCircle2 size={15} />
              <span>{badges.socraticHold ? '✓' : '!'} Teacher Coaching &amp; Follow-Up</span>
            </div>
            <div
              className={`spm-verify-box ${badges.zeroExternalLinks ? 'ok' : 'warn'}`}
              data-testid="wizard-verify-links"
            >
              <CheckCircle2 size={15} />
              <span>{badges.zeroExternalLinks ? '✓' : '!'} 0 External Links</span>
            </div>
            <div
              className={`spm-verify-box ${badges.mcpBridgeReady ? 'ok' : 'warn'}`}
              data-testid="wizard-verify-mcp"
            >
              <CheckCircle2 size={15} />
              <span>{badges.mcpBridgeReady ? '✓' : '!'} MCP Bridge Ready</span>
            </div>
          </div>
        </div>
      )}

      {testError && (
        <div className="alert-banner alert-crimson" role="alert">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <div className="stack-col" style={{ gap: 8, flex: 1 }}>
            <div>
              <strong>Test drive failed</strong>
              <div style={{ marginTop: 3 }}>
                <code>{testError}</code>
              </div>
            </div>
            <div className="gw-wizard-actions-row">
              <button
                type="button"
                className="btn btn-secondary btn-sm gw-wizard-btn"
                disabled={testBusy}
                onClick={onRunTestDrive}
              >
                <RefreshCw size={13} /> Retry
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm gw-wizard-btn"
                onClick={onDebugTerminal}
              >
                <Terminal size={13} /> Debug in Terminal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

    {/* Tuck-to-Background Summary Hero */}
    <div className="gw-wizard-done-hero">
      <div className="panel-title-group">
        <CheckCircle2 size={24} className="icon-emerald" style={{ flexShrink: 0 }} />
        <div>
          <h3 className="panel-title">Ready to Tuck Ask Compass to Background</h3>
          <p className="panel-subtitle" style={{ color: 'var(--gw-ink-secondary)' }}>
            Finishing stops any temporary sign-in stream, tucks the Thick Client to{' '}
            <strong>&lt; 1%</strong> headless mode, and lights up Ask Compass on your Hub.
          </p>
        </div>
      </div>

      <div className="gw-wizard-summary-grid">
        <div className="inset-metric-box">
          <span className="inset-metric-label">ACTIVE CO-PILOT</span>
          <strong>{activeProvisionedAlias}</strong>
          <span className="mono-muted">{activeProvisionedBotId}</span>
        </div>

        <div className="inset-metric-box">
          <span className="inset-metric-label">SKILL PACK</span>
          <strong>
            {skillManifest.id} v{skillManifest.version}
          </strong>
          <span className="gw-wizard-check-sub">
            {enabledModulesCount} modules · {familyRulesCount} family rules
          </span>
        </div>

        <div className="inset-metric-box">
          <span className="inset-metric-label">BACKGROUND SERVICE</span>
          <strong>&lt; 1% Idle CPU</strong>
          <span className="gw-wizard-check-sub">
            {provisionResult?.hasBackup
              ? 'Original bot backed up · Headless'
              : 'Headless quiet mode ready'}
          </span>
        </div>
      </div>
    </div>

    <div className="gw-wizard-footer">
      <button
        type="button"
        className="btn btn-ghost gw-wizard-btn"
        disabled={finalizingFinish}
        onClick={onBack}
      >
        <ArrowLeft size={14} /> Back
      </button>
      <button
        type="button"
        className="btn btn-emerald gw-wizard-btn"
        data-testid="wizard-done-btn"
        disabled={finalizingFinish}
        onClick={onFinishAndTuck}
      >
        <CheckCircle2 size={15} />
        {finalizingFinish ? 'Tucking to Background…' : 'Finish & Tuck to Background'}
      </button>
    </div>
  </div>
);
