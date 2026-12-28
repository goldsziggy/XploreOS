import React from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  resetParentGrokbotSession,
  restartParentGrokbotApp,
  startParentGrokbotAuth,
  stopParentGrokbotAuth,
  testParentGrokbotCli,
} from '../../utils/api';
import {
  GrokbotOnboardingWizard,
} from '../GrokbotOnboardingWizard';
import { formatShortTime, tonePillStyle } from './helpers';
import { ParentTeacherVoiceCard } from './ParentTeacherVoiceCard';

import { useParentMode } from './ParentModeContext';

export const CompassTab: React.FC = () => {
  const {
    token,
    onChanged,
    setError,
    setStatusNote,
    setGrokbotSession,
    grokbotBusy,
    confirmResetGrokbot,
    setConfirmResetGrokbot,
    showCompassWizard,
    setShowCompassWizard,
    setGrokbotWizardSkipped,
    confirmClearTranscript,
    setConfirmClearTranscript,
    socraticRung,
    setSocraticRung,
    voiceHintsAuto,
    setVoiceHintsAuto,
    testPromptText,
    setTestPromptText,
    testResult,
    reload,
    child,
    loadGrokbotCatalog,
    effectiveGrokbotSession,
    grokbotConfig,
    handleGrokbotAction,
    handleUpdateGrokbotConfig,
    handleToggleSkillModule,
    skillFeedbackById,
    handleRunTestPrompt,
    handleClearTranscript,
    activeChildCompanionName,
    effectiveTranscriptMessages,
    effectiveTranscriptCount,
    currentSegment,
    activeModules,
    enabledModuleIds,
  } = useParentMode();

  return (
              <div data-testid="parent-grokbot-workspace" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {showCompassWizard ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <button
                      type="button"
                      className="pm-back-pill"
                      style={{ alignSelf: 'flex-start' }}
                      onClick={() => setShowCompassWizard(false)}
                    >
                      <ArrowLeft size={14} /> Back to Safety &amp; Skills
                    </button>
                    <GrokbotOnboardingWizard
                      parentToken={token}
                      session={effectiveGrokbotSession}
                      grokbotConfig={grokbotConfig}
                      childId={child?.id}
                      childName={child?.displayName}
                      onSessionUpdated={(next) => setGrokbotSession(next)}
                      onStatusNote={(msg) => setStatusNote(msg)}
                      onSkipOffline={() => {
                        setGrokbotWizardSkipped(true);
                        setShowCompassWizard(false);
                        setStatusNote('Ask Compass paused offline — tap Re-run 5-Step Setup anytime.');
                      }}
                      onComplete={() => {
                        setGrokbotWizardSkipped(false);
                        setShowCompassWizard(false);
                        setStatusNote('Ask Compass setup complete — tucked into quiet background mode.');
                        void reload();
                        void loadGrokbotCatalog(child?.id);
                        onChanged();
                      }}
                      onReload={async () => {
                        await reload();
                        await loadGrokbotCatalog(child?.id);
                        onChanged();
                      }}
                    />
                  </div>
                ) : currentSegment === 'transcript' ? (
                  /* Segment 1: Transcript */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div className="pm-subcard">
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <div>
                          <strong>
                            {child ? `${child.displayName} & ${activeChildCompanionName}` : `${activeChildCompanionName} Transcript`}
                          </strong>
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                            Sanitized conversation turns logged: {effectiveTranscriptCount}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {confirmClearTranscript ? (
                            <>
                              <button
                                type="button"
                                disabled={grokbotBusy !== null}
                                className="xploreos-pill-btn xploreos-pill-danger"
                                onClick={() => void handleClearTranscript()}
                              >
                                <Trash2 size={13} /> Confirm Clear
                              </button>
                              <button
                                type="button"
                                className="xploreos-pill-btn"
                                onClick={() => setConfirmClearTranscript(false)}
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={grokbotBusy !== null || effectiveTranscriptMessages.length === 0}
                              className="xploreos-pill-btn xploreos-pill-danger"
                              onClick={() => setConfirmClearTranscript(true)}
                            >
                              <Trash2 size={13} /> Clear Transcript
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quick Sandbox Test Prompt */}
                    <form className="pm-subcard" onSubmit={(ev) => void handleRunTestPrompt(ev)}>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <input
                          className="pm-input"
                          style={{ flex: 1, minWidth: 200 }}
                          value={testPromptText}
                          onChange={(ev) => setTestPromptText(ev.target.value)}
                          placeholder={`Test ${activeChildCompanionName} without logging to ${child?.displayName ?? 'child'}'s chat…`}
                        />
                        <button
                          type="submit"
                          disabled={grokbotBusy !== null || !testPromptText.trim()}
                          className="xploreos-pill-btn xploreos-pill-blue"
                        >
                          <Send size={13} />
                          {grokbotBusy === 'test-send' ? 'Testing…' : 'Test Bot'}
                        </button>
                      </div>
                      {testResult ? (
                        <div style={{ fontSize: 13, padding: '8px 10px', borderRadius: 10, background: 'var(--xplore-surface-input, #171E2B)' }}>
                          <strong>{testResult.botName}:</strong> {testResult.reply}
                        </div>
                      ) : null}
                    </form>

                    {effectiveTranscriptMessages.length === 0 ? (
                      <div className="pm-subcard" style={{ color: 'var(--xplore-text-muted, #9CA3AF)', fontSize: 13 }}>
                        No recent conversations recorded for {child?.displayName ?? 'this explorer'} yet.
                      </div>
                    ) : (
                      effectiveTranscriptMessages.slice(-20).map((msg) => (
                        <div key={msg.id} className="pm-subcard" style={{ gap: 4 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            <strong style={{ color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                              {msg.role === 'kid' ? child?.displayName ?? 'Explorer' : activeChildCompanionName}
                            </strong>
                            <span>{formatShortTime(msg.createdAt)}</span>
                          </div>
                          <div style={{ fontSize: 13.5, whiteSpace: 'pre-wrap' }}>{msg.textSanitized}</div>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  /* Segment 2: Safety & Skills (Mock 32 left) */
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {/* Compass · Skill Pack v1.0 Active + Local On-Mac Auth Card */}
                    <div className="pm-subcard" style={{ gap: 12 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <CheckCircle2 size={18} color="#10B981" />
                          <strong style={{ fontSize: 15 }}>
                            {activeChildCompanionName} · Skill Pack v1.0 {grokbotConfig?.enabled === false ? 'Paused' : 'Active'}
                          </strong>
                        </div>
                        <span
                          className="pm-mono"
                          style={{
                            ...tonePillStyle(effectiveGrokbotSession?.cliHealthy ? 'ok' : 'neutral'),
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: '3px 9px',
                            borderRadius: 999,
                          }}
                        >
                          {grokbotConfig?.mode === 'live' ? 'Live grok-bot-cli' : 'Local Mock'}
                        </span>
                      </div>

                      {/* Local Display Active Banner (Option B on-Mac sign-in) */}
                      {effectiveGrokbotSession?.activeAuthMode === 'local_display' ? (
                        <div
                          data-testid="parent-grokbot-local-banner"
                          style={{
                            padding: '12px 14px',
                            borderRadius: 12,
                            background: 'rgba(56, 189, 248, 0.13)',
                            border: '1px solid rgba(56, 189, 248, 0.45)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ fontSize: 12.5 }}>
                            <strong>Grokbot Sign-In Open on This Mac</strong> — sign in, then press <strong>F12</strong> or click Close.
                          </div>
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-amber"
                            onClick={() =>
                              void handleGrokbotAction(
                                'stop',
                                () => stopParentGrokbotAuth(token),
                                'Grokbot returned to quiet background mode.'
                              )
                            }
                          >
                            Close &amp; Return to Background
                          </button>
                        </div>
                      ) : null}

                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          data-testid="pm-open-setup-wizard-btn"
                          className="xploreos-pill-btn"
                          onClick={() => setShowCompassWizard(true)}
                        >
                          <RotateCcw size={14} />
                          Re-run 5-Step Setup
                        </button>

                        <button
                          type="button"
                          data-testid="parent-open-grokbot-local-btn"
                          disabled={grokbotBusy !== null || effectiveGrokbotSession?.activeAuthMode === 'local_display'}
                          className="xploreos-pill-btn xploreos-pill-blue"
                          onClick={() =>
                            void handleGrokbotAction(
                              'start',
                              () => startParentGrokbotAuth(token, 'local_display'),
                              'Opened Grokbot app on this Mac’s secure Parent workspace.'
                            )
                          }
                        >
                          <Play size={14} />
                          {grokbotBusy === 'start'
                            ? 'Opening Grokbot…'
                            : effectiveGrokbotSession?.activeAuthMode === 'local_display'
                              ? 'Grokbot Open on This Mac'
                              : 'Open Grokbot App on This Mac'}
                        </button>

                        <button
                          type="button"
                          disabled={grokbotBusy !== null}
                          className="xploreos-pill-btn"
                          onClick={() =>
                            void handleGrokbotAction(
                              'test',
                              () => testParentGrokbotCli(token),
                              'Checked grok-bot-cli connection.'
                            )
                          }
                        >
                          <Check size={14} />
                          {grokbotBusy === 'test' ? 'Checking…' : 'Test Connection'}
                        </button>

                        <button
                          type="button"
                          disabled={grokbotBusy !== null}
                          className="xploreos-pill-btn"
                          onClick={() =>
                            void handleGrokbotAction(
                              'restart',
                              () => restartParentGrokbotApp(token),
                              'Restarted background Grokbot service.'
                            )
                          }
                        >
                          <RefreshCw size={14} />
                          Restart App
                        </button>

                        {confirmResetGrokbot ? (
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-danger"
                            onClick={() => {
                              setConfirmResetGrokbot(false);
                              void handleGrokbotAction(
                                'reset',
                                () => resetParentGrokbotSession(token),
                                'Signed out and cleared Grokbot session.'
                              );
                            }}
                          >
                            Confirm Sign Out
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="xploreos-pill-btn"
                            onClick={() => setConfirmResetGrokbot(true)}
                          >
                            Sign Out
                          </button>
                        )}
                      </div>
                    </div>

                    {/* 2x2 Guardrails & Bounds Grid (Mock 32) */}
                    <div className="pm-subcard" style={{ gap: 10 }}>
                      <div className="pm-section-kicker">Guardrails &amp; Bounds</div>
                      <div data-testid="pm-compass-guardrails-grid" className="pm-box-grid-2">
                        <button
                          type="button"
                          data-testid="pm-guardrail-redactPii"
                          aria-pressed={grokbotConfig?.redactPii ?? true}
                          className={`pm-toggle-box ${(grokbotConfig?.redactPii ?? true) ? 'active-ok' : ''}`}
                          onClick={() => {
                            const next = !(grokbotConfig?.redactPii ?? true);
                            void handleUpdateGrokbotConfig('guard:redactPii', { redactPii: next }, `Redact PII turned ${next ? 'ON' : 'OFF'}.`);
                          }}
                        >
                          <strong style={{ fontSize: 14 }}>Redact PII</strong>
                          <span style={{ fontSize: 12, color: (grokbotConfig?.redactPii ?? true) ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 700 }}>
                            ● {(grokbotConfig?.redactPii ?? true) ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="pm-guardrail-blockExternalLinks"
                          aria-pressed={grokbotConfig?.blockExternalLinks ?? true}
                          className={`pm-toggle-box ${(grokbotConfig?.blockExternalLinks ?? true) ? 'active-ok' : ''}`}
                          onClick={() => {
                            const next = !(grokbotConfig?.blockExternalLinks ?? true);
                            void handleUpdateGrokbotConfig('guard:blockExternalLinks', { blockExternalLinks: next }, `Block Links turned ${next ? 'ON' : 'OFF'}.`);
                          }}
                        >
                          <strong style={{ fontSize: 14 }}>Block Links</strong>
                          <span style={{ fontSize: 12, color: (grokbotConfig?.blockExternalLinks ?? true) ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 700 }}>
                            ● {(grokbotConfig?.blockExternalLinks ?? true) ? 'ON' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="pm-guardrail-socraticHold"
                          className="pm-toggle-box active-ok"
                          onClick={() => {
                            const nextRung = socraticRung >= 3 ? 1 : socraticRung + 1;
                            setSocraticRung(nextRung);
                            setStatusNote(`Guided Coaching set to Level ${nextRung} (clear answers + deeper follow-ups).`);
                          }}
                        >
                          <strong style={{ fontSize: 14 }}>Guided Coaching</strong>
                          <span style={{ fontSize: 12, color: '#10B981', fontWeight: 700 }}>
                            Level {socraticRung}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="pm-guardrail-voiceHints"
                          aria-pressed={voiceHintsAuto}
                          className={`pm-toggle-box ${voiceHintsAuto ? 'active-ok' : ''}`}
                          onClick={() => {
                            const next = !voiceHintsAuto;
                            setVoiceHintsAuto(next);
                            setStatusNote(`Voice Hints set to ${next ? 'Auto' : 'Manual'}.`);
                          }}
                        >
                          <strong style={{ fontSize: 14 }}>Voice Hints</strong>
                          <span style={{ fontSize: 12, color: voiceHintsAuto ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)', fontWeight: 700 }}>
                            ● {voiceHintsAuto ? 'Auto' : 'Manual'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Teacher Voice · Grok Voice TTS Controls */}
                    <ParentTeacherVoiceCard
                      token={token}
                      onStatus={(msg) => setStatusNote(msg)}
                      onError={(msg) => setError(msg)}
                    />

                    {/* Modular Skill Packs (Mock 32 bottom) */}
                    <div data-testid="pm-compass-skill-packs" className="pm-subcard" style={{ gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <div className="pm-section-kicker">Modular Skill Packs</div>
                        <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                          {enabledModuleIds.size} of {activeModules.length} enabled
                        </span>
                      </div>
                      <div style={{ display: 'grid', gap: 8 }}>
                        {activeModules.map((mod) => {
                          const isOn = mod.locked || enabledModuleIds.has(mod.id);
                          const fb = skillFeedbackById[mod.id];
                          const isSavingRow = fb?.state === 'saving';
                          return (
                            <div
                              key={mod.id}
                              data-testid={`pm-skill-row-${mod.id}`}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 12,
                                padding: '10px 12px',
                                borderRadius: 12,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border:
                                  fb?.state === 'saved'
                                    ? '1px solid rgba(16, 185, 129, 0.5)'
                                    : fb?.state === 'error'
                                      ? '1px solid rgba(239, 68, 68, 0.55)'
                                      : '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                {mod.locked ? (
                                  <Lock size={15} color="var(--xplore-text-muted, #9CA3AF)" style={{ flexShrink: 0 }} />
                                ) : (
                                  <Wrench size={15} color={isOn ? '#10B981' : 'var(--xplore-text-muted, #9CA3AF)'} style={{ flexShrink: 0 }} />
                                )}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                    <span>{mod.title}</span>
                                    {fb && (
                                      <span
                                        data-testid={`pm-skill-feedback-${mod.id}`}
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          gap: 3,
                                          padding: '1px 7px',
                                          borderRadius: 999,
                                          fontSize: 11,
                                          fontWeight: 700,
                                          background:
                                            fb.state === 'saved'
                                              ? 'rgba(16, 185, 129, 0.18)'
                                              : fb.state === 'error'
                                                ? 'rgba(239, 68, 68, 0.18)'
                                                : 'rgba(56, 189, 248, 0.16)',
                                          color:
                                            fb.state === 'saved'
                                              ? '#10B981'
                                              : fb.state === 'error'
                                                ? '#F87171'
                                                : '#38BDF8',
                                        }}
                                      >
                                        {fb.state === 'saved' && <Check size={10} />}
                                        {fb.label}
                                      </span>
                                    )}
                                  </div>
                                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    {mod.summary || mod.id}
                                  </div>
                                </div>
                              </div>
                              {mod.locked ? (
                                <span
                                  style={{
                                    ...tonePillStyle('neutral'),
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    padding: '3px 10px',
                                    borderRadius: 999,
                                  }}
                                >
                                  Locked
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isOn}
                                  aria-label={`Toggle ${mod.title}`}
                                  data-testid={`pm-skill-switch-${mod.id}`}
                                  disabled={isSavingRow}
                                  className={`pm-switch ${isOn ? 'on' : ''}`}
                                  onClick={() => void handleToggleSkillModule(mod)}
                                >
                                  <span className="pm-switch-knob" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
  );
};
