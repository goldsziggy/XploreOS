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

  const latestTeacherLine = useMemo(() => {
    const last = [...session.turns].reverse().find((t) => t.role === 'teacher');
    return last?.text || step.teacherPrompt;
  }, [session.turns, step.teacherPrompt]);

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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <XploreLogo variant="compass" visualTheme={visualTheme} size={28} alt={teacherAlias} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 800 }}>Teacher {teacherAlias}</div>
              <div style={{ fontSize: 11, color: 'var(--xplore-text-muted)' }}>
                Step {step.stepIndex + 1} of {step.totalSteps} · {voiceBadgeLabel}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 5 }}>
            <button
              type="button"
              className="cls-btn"
              style={{ minHeight: 30, padding: '4px 8px', fontSize: 11.5 }}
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
              style={{ minHeight: 30, padding: '4px 8px' }}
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

        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }} data-testid="classroom-teacher-line">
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
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cls-btn"
              data-testid="classroom-bell-btn"
              onClick={() => onStartBell(step.suggestedBellMinutes)}
            >
              <Clock size={13} />
              <span>Set {step.suggestedBellMinutes}m Bell</span>
            </button>
            <button
              type="button"
              className="cls-btn is-amber"
              data-testid="classroom-nudge-btn"
              disabled={busy}
              onClick={onRequestNudge}
            >
              <Sparkles size={13} />
              <span>Nudge Me (Rung {step.socraticRung})</span>
            </button>
          </div>
        )}
      </div>

      {/* Stage Director Split-Screen Handoff */}
      {session.status === 'active' && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cls-btn is-emerald"
            data-testid="classroom-compile-sheet-btn"
            disabled={busy}
            onClick={onOpenPracticeSheet}
          >
            <FileText size={13} />
            <span>Practice Sheet Beside Me</span>
          </button>
          {step.companionAppSlug && step.companionAppSlug !== 'xplore-preview' && (
            <button
              type="button"
              className="cls-btn"
              data-testid="classroom-split-studio-btn"
              onClick={() => onOpenCompanionSplit(step.companionAppSlug!)}
            >
              <Columns2 size={13} />
              <span>Tile Studio</span>
            </button>
          )}
        </div>
      )}

      {/* Dialogue Transcript */}
      <div ref={turnsContainerRef} className="cls-turns" data-testid="classroom-turns">
        {session.turns.slice(-6).map((t) => (
          <div key={t.id} className={`cls-turn ${t.role === 'child' ? 'is-child' : 'is-teacher'}`}>
            {t.text}
          </div>
        ))}
      </div>

      {/* Quick-Tap Answer Chips */}
      {session.status === 'active' && step.quickChoices.length > 0 && (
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

      {/* Voice Push-to-Talk & Typed Response */}
      {session.status === 'active' && (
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
      )}
    </aside>
  );
};
