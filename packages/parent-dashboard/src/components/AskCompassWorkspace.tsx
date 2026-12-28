import React, { useEffect, useState } from 'react';
import {
  COMPASS_DEFAULT_MODULE_IDS,
  type AskCompassSegment,
  type GrokbotSessionStatus,
} from '@xploreos/shared';
import {
  CheckCircle2,
  EyeOff,
  Lock,
  Mic,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Unlink,
  Wrench,
  X,
} from 'lucide-react';
import {
  patchCompassSkillPack,
  updateGrokbotConfig,
  type AdminOverview,
  type DashboardChild,
} from '../api';
import { formatShortSkillPackVersion } from '../utils/gateway-tiles';
import { useCapabilities } from '../context/TransportContext';
import { GrokbotSessionPanel } from './GrokbotAuthModal';
import { GrokbotBotsPanel } from './GrokbotBotsPanel';
import { GrokbotCard } from './GrokbotCard';
import {
  GrokbotOnboardingWizard,
  isWizardSessionAuthenticated,
} from './GrokbotOnboardingWizard';
import type { ToastSender } from './PiggyBankCard';
import { SkillPackManager } from './SkillPackManager';
import { TeacherVoiceSettingsCard } from './TeacherVoiceSettingsCard';

export interface AskCompassWorkspaceProps {
  activeSegment: AskCompassSegment;
  overview: AdminOverview;
  activeChild?: DashboardChild;
  selectedChildId: string;
  connected: boolean;
  lastUpdated: Date | null;
  onboardingSkipped?: boolean;
  onOnboardingSkipChanged?: (skipped: boolean) => void;
  onGrokbotSessionUpdated: (next: GrokbotSessionStatus) => void;
  onOpenGrokbotAuthModal: () => void;
  onOpenTerminalInMac?: () => void;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

const QUICK_SKILL_ROWS: ReadonlyArray<{
  id: string;
  title: string;
  subtitle: string;
  locked?: boolean;
}> = [
  {
    id: '00-core-identity-and-rails',
    title: 'Core Safety Rails',
    subtitle: 'Zero external URLs, PII redaction & gentle age tone',
    locked: true,
  },
  {
    id: '02-mcp-canvas-choreography',
    title: 'Canvas & PDF MCP Hands',
    subtitle: 'Visual spotlight nudges & live worksheet coaching',
  },
  {
    id: '04-hybrid-physical-tutor',
    title: 'Typing & Math Telemetry',
    subtitle: 'Reads key accuracy & physical workbook check-ins',
  },
  {
    id: '05-parent-ops-and-scheduling',
    title: 'Parent Ops & Scheduling',
    subtitle: 'Stages 41-week schedule diffs for parent approval',
  },
  {
    id: '09-homeschool-classroom-teacher',
    title: 'Homeschool Teacher Mode',
    subtitle: '5-act interactive chalkboard classes, whispers & mastery log',
  },
];

export const AskCompassWorkspace: React.FC<AskCompassWorkspaceProps> = ({
  activeSegment,
  overview,
  activeChild,
  selectedChildId,
  connected,
  lastUpdated,
  onboardingSkipped = false,
  onOnboardingSkipChanged,
  onGrokbotSessionUpdated,
  onOpenGrokbotAuthModal,
  onOpenTerminalInMac,
  onBack: _onBack,
  onRefresh,
  onToast,
}) => {
  const capabilities = useCapabilities();
  const config = overview.grokbot.config;
  const session = overview.grokbotSession;
  const aiConfig = overview.aiConfig;

  const needsSignIn = Boolean(
    session
      ? !isWizardSessionAuthenticated(session) && (config.mode === 'live' || session.appInstalled)
      : false
  );

  const [wizardOpen, setWizardOpen] = useState<boolean>(false);
  const [wizardAutoDismissed, setWizardAutoDismissed] = useState<boolean>(false);
  const [killBusy, setKillBusy] = useState(false);
  const [guardrailBusy, setGuardrailBusy] = useState<string | null>(null);
  const [skillBusyId, setSkillBusyId] = useState<string | null>(null);
  const [skillFeedback, setSkillFeedback] = useState<Record<string, { state: 'saving' | 'saved' | 'error'; text: string }>>({});
  const [enabledModules, setEnabledModules] = useState<string[]>(
    aiConfig?.enabledSkillModules?.length
      ? aiConfig.enabledSkillModules
      : [...COMPASS_DEFAULT_MODULE_IDS]
  );

  useEffect(() => {
    if (aiConfig?.enabledSkillModules?.length) {
      setEnabledModules(aiConfig.enabledSkillModules);
    }
  }, [aiConfig?.enabledSkillModules]);

  const showWizard = wizardOpen || (needsSignIn && !onboardingSkipped && !wizardAutoDismissed);

  const rawAlias =
    aiConfig?.displayAlias?.trim() ||
    overview.grokbot.activeCompanion?.displayName?.trim() ||
    activeChild?.grokbotDisplayName?.trim() ||
    config.displayName?.trim() ||
    'Compass';
  const companionName = /^sparky$/i.test(rawAlias) ? 'Compass' : rawAlias;
  const packVersion = formatShortSkillPackVersion(aiConfig?.activeSkillPackVersion);
  const socraticEnabled = enabledModules.includes('01-socratic-pedagogy');

  const handleToggleAiEnabled = async () => {
    const nextEnabled = !config.enabled;
    setKillBusy(true);
    try {
      await updateGrokbotConfig({ enabled: nextEnabled });
      await onRefresh();
      onToast(
        nextEnabled ? 'success' : 'info',
        nextEnabled
          ? `Ask ${companionName} resumed with kid-safe guardrails.`
          : `Ask ${companionName} paused immediately.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not toggle Ask Compass');
    } finally {
      setKillBusy(false);
    }
  };

  const handleToggleConfigFlag = async (
    key: 'redactPii' | 'blockExternalLinks' | 'autoModerate',
    label: string
  ) => {
    const nextVal = !config[key];
    setGuardrailBusy(key);
    try {
      await updateGrokbotConfig({ [key]: nextVal });
      await onRefresh();
      onToast('info', `${label} ${nextVal ? 'enabled' : 'disabled'}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Failed to update ${label}`);
    } finally {
      setGuardrailBusy(null);
    }
  };

  const handleToggleSkillModule = async (moduleId: string, label: string) => {
    if (moduleId === '00-core-identity-and-rails') return;
    const prevModules = enabledModules;
    const isCurrentlyOn = prevModules.includes(moduleId);
    const nextSet = new Set(prevModules);
    if (isCurrentlyOn) nextSet.delete(moduleId);
    else nextSet.add(moduleId);
    nextSet.add('00-core-identity-and-rails');
    const nextModules = Array.from(nextSet);

    setSkillBusyId(moduleId);
    setEnabledModules(nextModules);
    setSkillFeedback((prev) => ({ ...prev, [moduleId]: { state: 'saving', text: 'Saving…' } }));
    try {
      const res = await patchCompassSkillPack({
        enabledSkillModules: nextModules,
        syncMode: 'background',
      });
      setEnabledModules(res.config.enabledSkillModules);
      setSkillFeedback((prev) => ({
        ...prev,
        [moduleId]: { state: 'saved', text: isCurrentlyOn ? 'Saved · OFF' : 'Saved · ON' },
      }));
      window.setTimeout(() => {
        setSkillFeedback((prev) => {
          const copy = { ...prev };
          if (copy[moduleId]?.state === 'saved') delete copy[moduleId];
          return copy;
        });
      }, 3500);
      void onRefresh();
      onToast('success', `${label} ${isCurrentlyOn ? 'turned OFF' : 'enabled'} and saved.`);
    } catch (err) {
      setEnabledModules(prevModules);
      setSkillFeedback((prev) => ({ ...prev, [moduleId]: { state: 'error', text: 'Failed' } }));
      onToast('error', err instanceof Error ? err.message : `Failed to update ${label}`);
    } finally {
      setSkillBusyId(null);
    }
  };

  return (
    <div className="gw-v09-stack" data-testid="ask-compass-workspace">
      {/* Top Kill-Switch Strip matching Mock 32 Left */}
      <div className="gw-v09-inline-head">
        <div className="gw-v09-inline-head-copy">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="gw-v09-kicker">Parent Gateway · Ask Compass</span>
            {capabilities.isMockCompass && (
              <span
                className="pill-badge pill-emerald"
                data-testid="demo-mock-mcp-badge"
                style={{ fontSize: '0.68rem', padding: '2px 7px' }}
              >
                DEMO MOCK · LIVE MCP
              </span>
            )}
          </div>
          <span className="gw-v09-sub-meta">
            {config.enabled
              ? `${companionName} active · ${config.mode === 'live' ? 'Live' : 'Local Demo'}`
              : `${companionName} paused · Kill switch engaged`}
          </span>
        </div>
        <button
          type="button"
          className={`gw-v09-kill-pill ${config.enabled ? 'is-pause' : 'is-resume'}`}
          disabled={!connected || killBusy}
          onClick={() => void handleToggleAiEnabled()}
          data-testid="grokbot-kill-switch"
        >
          {config.enabled ? (
            <>
              <PauseCircle size={15} />
              <span>{killBusy ? 'Pausing…' : 'Pause AI'}</span>
            </>
          ) : (
            <>
              <PlayCircle size={15} />
              <span>{killBusy ? 'Resuming…' : 'Resume AI'}</span>
            </>
          )}
        </button>
      </div>

      {/* Onboarding Wizard (auto-shown when unauthenticated or manually triggered) */}
      {showWizard && (
        <div className="gw-v09-wizard-wrap" data-testid="compass-onboarding-container">
          {wizardOpen && (
            <div className="gw-v09-wizard-close-row">
              <span className="gw-v09-kicker">5-Step Compass Setup</span>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => {
                  setWizardOpen(false);
                  setWizardAutoDismissed(true);
                }}
              >
                <X size={13} /> Close Wizard
              </button>
            </div>
          )}
          <GrokbotOnboardingWizard
            key={`wizard-${wizardOpen ? 'manual' : 'auto'}`}
            session={session}
            grokbot={overview.grokbot}
            activeChild={activeChild}
            selectedChildId={selectedChildId}
            connected={connected}
            onSessionUpdated={onGrokbotSessionUpdated}
            onOpenAuthModal={onOpenGrokbotAuthModal}
            onOpenTerminalTab={onOpenTerminalInMac}
            onSkipOffline={() => {
              onOnboardingSkipChanged?.(true);
              setWizardOpen(false);
              setWizardAutoDismissed(true);
              onToast('info', 'Offline mode active — Teacher Voice, Guardrails & Skill Packs ready below.');
            }}
            onComplete={() => {
              onOnboardingSkipChanged?.(false);
              setWizardOpen(false);
              setWizardAutoDismissed(true);
              onToast('success', `${companionName} is ready in quiet background mode.`);
            }}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        </div>
      )}

      {/* Always keep Teacher Voice accessible even while GrokBot desktop setup wizard is shown */}
      {showWizard && activeSegment === 'safety_skills' && (
        <TeacherVoiceSettingsCard connected={connected} onToast={onToast} />
      )}

      {/* Segment: Safety & Skills (Mock 32 Left) */}
      {activeSegment === 'safety_skills' && !showWizard && (
        <>
          {/* Status Banner + Re-run 5-Step Setup */}
          <section
            className="gw-v09-card gw-v09-compass-banner"
            data-testid="compass-status-banner"
          >
            <div className="gw-v09-banner-row">
              <CheckCircle2
                size={18}
                className={config.enabled ? 'text-emerald' : 'text-crimson'}
              />
              <strong className="gw-v09-banner-title">
                {companionName} · Skill Pack {packVersion}{' '}
                {config.enabled ? 'Active' : 'Paused'}
              </strong>
            </div>
            <button
              type="button"
              className="gw-v09-rerun-btn"
              data-testid="rerun-setup-wizard-btn"
              onClick={() => setWizardOpen(true)}
            >
              <span>Re-run 5-Step Setup</span>
              <RotateCcw size={14} />
            </button>
          </section>

          {/* GUARDRAILS & BOUNDS 2×2 Squircle Grid */}
          <section className="gw-v09-section" aria-label="Guardrails and Bounds">
            <h2 className="gw-v09-section-label">GUARDRAILS &amp; BOUNDS</h2>
            <div className="gw-v09-grid-2x2" data-testid="gw-guardrails-grid">
              <button
                type="button"
                className={`gw-v09-squircle ${config.redactPii ? 'is-on' : 'is-off'}`}
                disabled={!connected || guardrailBusy === 'redactPii'}
                aria-pressed={config.redactPii}
                data-testid="guardrail-box-redactPii"
                onClick={() => void handleToggleConfigFlag('redactPii', 'Redact PII')}
              >
                <div className="gw-v09-squircle-head">
                  <span className="gw-v09-squircle-title">Redact PII</span>
                  <EyeOff size={15} className="gw-v09-squircle-icon" />
                </div>
                <span className={`gw-v09-status-dot-label ${config.redactPii ? 'is-ok' : ''}`}>
                  <span className="gw-v09-dot" />
                  {config.redactPii ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                className={`gw-v09-squircle ${config.blockExternalLinks ? 'is-on' : 'is-off'}`}
                disabled={!connected || guardrailBusy === 'blockExternalLinks'}
                aria-pressed={config.blockExternalLinks}
                data-testid="guardrail-box-blockExternalLinks"
                onClick={() =>
                  void handleToggleConfigFlag('blockExternalLinks', 'Block Links')
                }
              >
                <div className="gw-v09-squircle-head">
                  <span className="gw-v09-squircle-title">Block Links</span>
                  <Unlink size={15} className="gw-v09-squircle-icon" />
                </div>
                <span
                  className={`gw-v09-status-dot-label ${config.blockExternalLinks ? 'is-ok' : ''}`}
                >
                  <span className="gw-v09-dot" />
                  {config.blockExternalLinks ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                className={`gw-v09-squircle ${socraticEnabled ? 'is-on' : 'is-off'}`}
                disabled={!connected || skillBusyId === '01-socratic-pedagogy'}
                aria-pressed={socraticEnabled}
                data-testid="guardrail-box-socraticHold"
                onClick={() =>
                  void handleToggleSkillModule('01-socratic-pedagogy', 'Guided Coaching')
                }
              >
                <div className="gw-v09-squircle-head">
                  <span className="gw-v09-squircle-title">Guided Coaching</span>
                  <Sparkles size={15} className="gw-v09-squircle-icon" />
                </div>
                <span className={`gw-v09-status-dot-label ${socraticEnabled ? 'is-ok' : ''}`}>
                  <span className="gw-v09-dot" />
                  {socraticEnabled ? 'Answer + Follow-Up' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                className={`gw-v09-squircle ${config.autoModerate ? 'is-on' : 'is-off'}`}
                disabled={!connected || guardrailBusy === 'autoModerate'}
                aria-pressed={config.autoModerate}
                data-testid="guardrail-box-voiceHints"
                onClick={() => void handleToggleConfigFlag('autoModerate', 'Voice Hints')}
              >
                <div className="gw-v09-squircle-head">
                  <span className="gw-v09-squircle-title">Voice Hints</span>
                  <Mic size={15} className="gw-v09-squircle-icon" />
                </div>
                <span className={`gw-v09-status-dot-label ${config.autoModerate ? 'is-ok' : ''}`}>
                  <span className="gw-v09-dot" />
                  {config.autoModerate ? 'Auto' : 'OFF'}
                </span>
              </button>
            </div>
          </section>

          {/* Teacher Voice · Grok Voice TTS Controls (prominently above Modular Skill Packs) */}
          <TeacherVoiceSettingsCard connected={connected} onToast={onToast} />

          {/* MODULAR SKILL PACKS Card */}
          <section
            className="gw-v09-section"
            aria-label="Modular Skill Packs"
            data-testid="compass-modular-skills"
          >
            <h2 className="gw-v09-section-label">MODULAR SKILL PACKS</h2>
            <div className="gw-v09-card gw-v09-list-card">
              {QUICK_SKILL_ROWS.map((row) => {
                const isOn = row.locked || enabledModules.includes(row.id);
                const busy = skillBusyId === row.id;
                const fb = skillFeedback[row.id];
                return (
                  <div
                    key={row.id}
                    className="gw-v09-list-row"
                    data-testid={`compass-skill-row-${row.id}`}
                  >
                    <div className="gw-v09-list-icon">
                      {row.locked ? (
                        <Lock size={15} />
                      ) : row.id === '02-mcp-canvas-choreography' ? (
                        <Wrench size={15} />
                      ) : row.id === '04-hybrid-physical-tutor' ? (
                        <Sliders size={15} />
                      ) : (
                        <ShieldCheck size={15} />
                      )}
                    </div>
                    <div className="gw-v09-list-copy">
                      <div className="gw-v09-list-title" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span>{row.title}</span>
                        {fb && (
                          <span
                            data-testid={`compass-skill-feedback-${row.id}`}
                            className={`pill-badge ${fb.state === 'saved' ? 'pill-emerald' : fb.state === 'error' ? 'pill-rose' : 'pill-blue'}`}
                            style={{ fontSize: '0.66rem', padding: '1px 7px' }}
                          >
                            {fb.text}
                          </span>
                        )}
                      </div>
                      <div className="gw-v09-list-sub">
                        <span className={`gw-v09-status-dot-label ${isOn ? 'is-ok' : ''}`}>
                          <span className="gw-v09-dot" />
                          {row.locked ? 'Required' : isOn ? 'ON' : 'OFF'}
                        </span>
                        <span className="gw-v09-list-sub-desc">· {row.subtitle}</span>
                      </div>
                    </div>
                    {row.locked ? (
                      <span className="gw-v09-locked-pill" data-testid="module-locked-badge">
                        Locked
                      </span>
                    ) : (
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isOn}
                        aria-label={`Toggle ${row.title}`}
                        className={`gw-v09-switch ${isOn ? 'is-on' : ''}`}
                        disabled={!connected || busy}
                        onClick={() => void handleToggleSkillModule(row.id, row.title)}
                      >
                        <span className="gw-v09-switch-thumb" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Collapsible Full Skill Pack Manager & Custom Family Rules */}
          <details className="emub-advanced-details" data-testid="compass-skillpack-full-details">
            <summary className="emub-advanced-summary">
              <span>All Skill Pack Modules, Family Rules &amp; Socratic Test</span>
              <span className="emub-advanced-hint">
                Inspect markdown instructions, add family rules, or run the spoiler trap test
              </span>
            </summary>
            <div className="emub-advanced-body stack-col">
              <SkillPackManager
                connected={connected}
                initialConfig={aiConfig}
                onRefresh={onRefresh}
                onToast={onToast}
              />
            </div>
          </details>

          {/* Collapsible GrokBot Roster & Per-Child Assignment */}
          <details className="emub-advanced-details" data-testid="compass-bots-roster-details">
            <summary className="emub-advanced-summary">
              <span>GrokBot Roster &amp; Per-Child Assignment</span>
              <span className="emub-advanced-hint">
                Assign companions per child, manage session auth, or create custom kid-safe bots
              </span>
            </summary>
            <div className="emub-advanced-body stack-col">
              <GrokbotBotsPanel
                grokbot={overview.grokbot}
                grokbotSession={session}
                activeChild={activeChild}
                selectedChildId={selectedChildId}
                connected={connected}
                onRefresh={onRefresh}
                onToast={onToast}
              />
              {session && (
                <GrokbotSessionPanel
                  session={session}
                  connected={connected}
                  onSessionUpdated={onGrokbotSessionUpdated}
                  onOpenAuthModal={onOpenGrokbotAuthModal}
                  onRefresh={onRefresh}
                  onToast={onToast}
                />
              )}
            </div>
          </details>
        </>
      )}

      {/* Segment: Transcript */}
      {activeSegment === 'transcript' && !showWizard && (
        <GrokbotCard
          grokbot={overview.grokbot}
          connected={connected}
          mode="full"
          section="transcript"
          activeChild={activeChild}
          mcpAudit={overview.mcpAudit}
          lastUpdated={lastUpdated}
          onRefresh={onRefresh}
          onToast={onToast}
        />
      )}
    </div>
  );
};
