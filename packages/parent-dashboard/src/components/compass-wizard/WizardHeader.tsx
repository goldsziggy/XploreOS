import React from 'react';
import { Check, Terminal, WifiOff } from 'lucide-react';
import { STEP_META, type WizardStep } from './wizard-logic';

export interface WizardHeaderProps {
  step: WizardStep;
  maxStepReached: WizardStep;
  childName: string;
  isAuthenticated: boolean;
  syncMismatch: boolean;
  skipping: boolean;
  terminalOpen: boolean;
  onSkipOffline: () => void;
  onToggleTerminal: () => void;
  onSelectStep: (step: WizardStep) => void;
}

export const WizardHeader: React.FC<WizardHeaderProps> = ({
  step,
  maxStepReached,
  childName,
  isAuthenticated,
  syncMismatch,
  skipping,
  terminalOpen,
  onSkipOffline,
  onToggleTerminal,
  onSelectStep,
}) => {
  const currentStepMeta = STEP_META[step - 1];

  return (
    <>
      {/* Wizard Header */}
      <div className="panel-head">
        <div className="panel-title-group">
          <img
            src="/assets/branding/xploreos-compass-ring.svg"
            alt=""
            width={28}
            height={28}
            aria-hidden="true"
            style={{ display: 'block', flexShrink: 0, marginTop: 2 }}
          />
          <div>
            <h2 className="panel-title">
              Ask Compass Setup · Step {step} of 5 — {currentStepMeta.title}
            </h2>
            <p className="panel-subtitle">
              Guided parent setup for {childName}’s kid-safe GrokBot co-pilot and{' '}
              <code>xploreos-compass</code> skill pack.
            </p>
          </div>
        </div>
        <span
          className={`pill-badge ${
            isAuthenticated ? 'pill-emerald' : syncMismatch ? 'pill-amber' : 'pill-slate'
          }`}
        >
          {isAuthenticated ? 'Signed In' : syncMismatch ? 'Needs Sync' : 'Setup Mode'}
        </span>
      </div>

      {/* Always-Pinned Escape Hatches Bar (Visible on EVERY step 1–5) */}
      <div className="gw-wizard-escape-bar" data-testid="grokbot-wizard-escape-bar">
        <span className="gw-wizard-escape-label">Need another path?</span>
        <div className="gw-wizard-escape-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm gw-wizard-btn"
            data-testid="wizard-skip-offline"
            disabled={skipping}
            onClick={onSkipOffline}
          >
            <WifiOff size={14} />
            {skipping ? 'Pausing…' : 'Skip for now · Use Offline'}
          </button>
          <button
            type="button"
            className={`btn ${terminalOpen ? 'btn-blue' : 'btn-secondary'} btn-sm gw-wizard-btn`}
            data-testid="wizard-open-terminal"
            onClick={onToggleTerminal}
          >
            <Terminal size={14} />
            {terminalOpen ? 'Back to Wizard' : 'Open CLI Terminal'}
          </button>
        </div>
      </div>

      {/* Step Indicator Strip (Steps 1–5) */}
      <nav className="gw-wizard-step-strip" aria-label="Setup Wizard Steps">
        {STEP_META.map((item) => {
          const isCurrent = step === item.num && !terminalOpen;
          const isDone = item.num < step || (item.num < maxStepReached && item.num !== step);
          const canClick = item.num <= maxStepReached || item.num < step || item.num === 1;
          return (
            <button
              key={item.num}
              type="button"
              className={`gw-wizard-step-btn ${isCurrent ? 'active' : isDone ? 'done' : ''}`}
              disabled={!canClick}
              aria-current={isCurrent ? 'step' : undefined}
              onClick={() => onSelectStep(item.num)}
            >
              <span className="gw-wizard-step-dot">
                {isDone && !isCurrent ? <Check size={11} strokeWidth={3} /> : item.num}
              </span>
              <span className="gw-wizard-step-text">{item.short}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
