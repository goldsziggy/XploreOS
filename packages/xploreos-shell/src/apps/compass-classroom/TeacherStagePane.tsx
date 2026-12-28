import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  LESSON_PHASE_META,
  type GrokVoiceConfig,
  type LessonPhase,
  type LessonSessionView,
  type VisualTheme,
} from '@xploreos/shared';
import {
  Clock,
  Columns2,
  FileText,
  Mic,
  RotateCcw,
  Send,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { XploreLogo } from '../../components/XploreLogo';

const VISIBLE_PHASES: ReadonlyArray<LessonPhase> = [
  'warmup',
  'mini_lesson',
  'guided_practice',
  'independent_work',
  'exit_ticket',
];

export interface TeacherStagePaneProps {
  session: LessonSessionView;
  teacherAlias: string;
  visualTheme: VisualTheme;
  voice: GrokVoiceConfig;
  autoSpeak: boolean;
  speakingSentenceIdx: number;
  recentPraise?: string | null;
  isListening: boolean;
  busy: boolean;
  onToggleAutoSpeak: () => void;
  onReplayVoice: () => void;
  onStartBell: (minutes: number) => void;
  onSelectChoice: (value: string) => void;
  onSendText: (text: string) => void;
  onRequestNudge: () => void;
  onStartTalk: () => void;
  onStopTalk: () => void;
  onOpenPracticeSheet: () => void;
  onOpenCompanionSplit: (appSlug: string) => void;
}

export const TeacherStagePane: React.FC<TeacherStagePaneProps> = ({
  session,
  teacherAlias,
  visualTheme,
  voice,
  autoSpeak,
  speakingSentenceIdx,
  recentPraise = null,
  isListening,
  busy,
  onToggleAutoSpeak,
  onReplayVoice,
  onStartBell,
  onSelectChoice,
  onSendText,
  onRequestNudge,
  onStartTalk,
  onStopTalk,
  onOpenPracticeSheet,
  onOpenCompanionSplit,
}) => {
  const [draft, setDraft] = useState('');
  const turnsContainerRef = useRef<HTMLDivElement | null>(null);
  const step = session.currentStep;
  const activeOrder = LESSON_PHASE_META[session.phase]?.order ?? 1;

  useEffect(() => {
    const el = turnsContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [session.turns.length, session.id]);

  const latestTeacherTurn = useMemo(
    () => [...session.turns].reverse().find((t) => t.role === 'teacher') ?? null,
    [session.turns]
  );

  const latestTeacherLine = latestTeacherTurn?.text || step.teacherPrompt;

  // Avoid duplicating the active teacher line already shown in the top karaoke card
  const priorTurns = useMemo(
    () =>
      session.turns
        .filter((t) => t.id !== latestTeacherTurn?.id)
        .slice(-5),
    [latestTeacherTurn?.id, session.turns]
  );

  const sentences = useMemo(
    () =>
      latestTeacherLine
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean),
    [latestTeacherLine]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean || busy) return;
    setDraft('');
    onSendText(clean);
  };

  const voiceBadgeLabel =
    voice.activeEngine === 'grok_tts'
      ? `Grok Voice · ${voice.voiceId.toUpperCase()}`
      : voice.activeEngine === 'offline_piper'
        ? 'Local Piper Voice'
        : 'Local Voice';

  return (
    <aside className="cls-teacher-pane" data-testid="classroom-teacher-pane">
      <div className="cls-teacher-scroll">
        {/* 5-Act Phase Rail */}
        <div className="cls-phase-rail" aria-label="Lesson phases">
          {VISIBLE_PHASES.map((ph) => {
            const meta = LESSON_PHASE_META[ph];
            const cls =
              session.phase === ph
                ? 'is-active'
                : activeOrder > meta.order || session.status === 'completed'
                  ? 'is-done'
                  : '';
            return (
              <span key={ph} className={`cls-phase-pill ${cls}`}>
                {meta.shortLabel}
              </span>
            );
          })}
        </div>

        {/* Live Teacher Stage Card with Karaoke Read-Aloud */}
        <div className="cls-teacher-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
              <XploreLogo variant="compass" visualTheme={visualTheme} size={26} alt={teacherAlias} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 800 }}>Teacher {teacherAlias}</div>
                <div style={{ fontSize: 11, color: 'var(--xplore-text-muted)' }}>
                  Step {step.stepIndex + 1} of {step.totalSteps} · {voiceBadgeLabel}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
              <button
                type="button"
                className="cls-btn"
                style={{ minHeight: 28, padding: '3px 7px', fontSize: 11 }}
                title="Read aloud again"
                data-testid="classroom-replay-voice"
                onClick={onReplayVoice}
              >
                <RotateCcw size={12} />
                <span>Replay</span>
              </button>
              <button
                type="button"
                className="cls-btn"
                style={{ minHeight: 28, padding: '3px 7px' }}
                title={autoSpeak ? 'Mute auto-speak' : 'Enable auto-speak'}
                aria-label={autoSpeak ? 'Mute auto-speak' : 'Enable auto-speak'}
                onClick={onToggleAutoSpeak}
              >
                {autoSpeak ? <Volume2 size={14} color="#10b981" /> : <VolumeX size={14} />}
              </button>
            </div>
          </div>

          {recentPraise && session.status === 'active' && (
            <div className="cls-praise-banner" data-testid="classroom-praise-banner" role="status">
              <Star size={13} fill="#f59e0b" color="#f59e0b" />
              <span>{recentPraise}</span>
            </div>
          )}

          <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.48 }} data-testid="classroom-teacher-line">
            {sentences.map((s, idx) => (
              <span
                key={idx}
                className={`cls-karaoke-sentence ${speakingSentenceIdx === idx ? 'is-speaking' : ''}`}
              >
                {s}{' '}
              </span>
            ))}
          </p>

          {session.status === 'active' && (
            <div className="cls-action-grid">
              <button
                type="button"
                className="cls-btn is-amber cls-btn-compact"
                data-testid="classroom-nudge-btn"
                disabled={busy}
                onClick={onRequestNudge}
              >
                <Sparkles size={13} />
                <span>{step.socraticRung >= 3 ? 'Show Me How' : 'Need a Hint?'}</span>
              </button>
              <button
                type="button"
                className="cls-btn is-emerald cls-btn-compact"
                data-testid="classroom-compile-sheet-btn"
                disabled={busy}
                onClick={onOpenPracticeSheet}
              >
                <FileText size={13} />
                <span>Practice Sheet</span>
              </button>
              <button
                type="button"
                className="cls-btn cls-btn-compact"
                data-testid="classroom-bell-btn"
                onClick={() => onStartBell(step.suggestedBellMinutes)}
              >
                <Clock size={13} />
                <span>{step.suggestedBellMinutes}m Bell</span>
              </button>
              {step.companionAppSlug && step.companionAppSlug !== 'xplore-preview' && (
                <button
                  type="button"
                  className="cls-btn cls-btn-compact"
                  data-testid="classroom-split-studio-btn"
                  onClick={() => onOpenCompanionSplit(step.companionAppSlug!)}
                >
                  <Columns2 size={13} />
                  <span>Side-by-Side</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Prior Dialogue History (never duplicates current top karaoke card) */}
        {priorTurns.length > 0 && (
          <div ref={turnsContainerRef} className="cls-turns" data-testid="classroom-turns">
            {priorTurns.map((t) => (
              <div key={t.id} className={`cls-turn ${t.role === 'child' ? 'is-child' : 'is-teacher'}`}>
                {t.text}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Pinned Reply Footer: Quick-Tap Answer Chips + Talk/Type Composer (always visible at 625px!) */}
      {session.status === 'active' && (
        <div className="cls-reply-dock" data-testid="classroom-reply-dock">
          {step.quickChoices.length > 0 && (
            <div className="cls-chips" data-testid="classroom-quick-choices">
              {step.quickChoices.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  className="cls-chip-btn"
                  data-testid={`classroom-choice-${ch.id}`}
                  disabled={busy}
                  onClick={() => onSelectChoice(ch.value)}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          )}

          <form className="cls-input-row" onSubmit={handleSubmit}>
            <button
              type="button"
              className={`cls-btn ${isListening ? 'is-emerald' : ''}`}
              data-testid="classroom-mic-btn"
              title="Hold to talk to Teacher Compass (or hold Right ⌘)"
              onPointerDown={(e) => {
                e.preventDefault();
                onStartTalk();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                onStopTalk();
              }}
              onPointerCancel={onStopTalk}
            >
              <Mic size={14} />
              <span>{isListening ? 'Listening…' : 'Talk'}</span>
            </button>
            <input
              className="cls-input"
              data-testid="classroom-answer-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Say or type your answer…"
              disabled={busy}
            />
            <button
              type="submit"
              className="cls-btn is-primary"
              data-testid="classroom-send-btn"
              aria-label="Send answer"
              title="Send answer"
              disabled={busy || !draft.trim()}
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </aside>
  );
};
