import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_VISUAL_THEME,
  type DictationState,
  type KidClassroomState,
  type LessonSessionView,
  type VisualTheme,
  type WorksheetDocument,
} from '@xploreos/shared';
import { ArrowLeft, Award, Bell, Coins, FileText, Sparkles, Star, Volume2 } from 'lucide-react';
import {
  compileClassroomPracticeSheet,
  fetchKidClassroomState,
  respondKidClassroom,
  speakText,
  startDictation,
  startKidClassroom,
  stopAllSpeech,
  stopDictation,
} from '../../utils/api';
import { startStudyTimer } from '../../utils/study-timer';
import { uiSfx } from '../../utils/sound-fx';
import { HomeroomDeck } from './HomeroomDeck';
import { InteractiveChalkboard } from './InteractiveChalkboard';
import { TeacherStagePane } from './TeacherStagePane';
import './classroom.css';

export interface CompassClassroomProps {
  visualTheme?: VisualTheme;
  focused?: boolean;
  refreshNonce?: number;
  dictation?: DictationState;
  dictationEvent?: { text: string; nonce: number } | null;
  launchTemplate?: { templateId: string; funTwist?: string; nonce: number } | null;
  onOpenWorksheet?: (worksheet: WorksheetDocument) => void;
  onLaunchCompanionSplit?: (targetSlug: string, title: string) => void;
  onNotify?: (msg: string) => void;
}

function formatKidTwistBadge(raw?: string): string {
  const clean = String(raw ?? '').trim();
  if (!clean) return '';
  const titled = clean.replace(/\b[a-z]/g, (ch) => ch.toUpperCase());
  const low = clean.toLowerCase();
  if (low.includes('dino')) return `🦕 ${titled}`;
  if (low.includes('space') || low.includes('rocket')) return `🚀 ${titled}`;
  if (low.includes('ocean') || low.includes('sea')) return `🌊 ${titled}`;
  if (low.includes('robot')) return `🤖 ${titled}`;
  if (low.includes('train')) return `🚂 ${titled}`;
  return titled;
}

export const CompassClassroom: React.FC<CompassClassroomProps> = React.memo(
  ({
    visualTheme = DEFAULT_VISUAL_THEME,
    focused = true,
    refreshNonce = 0,
    dictation,
    dictationEvent = null,
    launchTemplate = null,
    onOpenWorksheet,
    onLaunchCompanionSplit,
    onNotify,
  }) => {
    const [state, setState] = useState<KidClassroomState | null>(null);
    const [completedSession, setCompletedSession] = useState<LessonSessionView | null>(null);
    const [earnedCoins, setEarnedCoins] = useState(0);
    const [viewMode, setViewMode] = useState<'homeroom' | 'class'>('homeroom');
    const [busy, setBusy] = useState(false);
    const [autoSpeak, setAutoSpeak] = useState(true);
    const [speakingSentenceIdx, setSpeakingSentenceIdx] = useState(-1);
    const [localTalking, setLocalTalking] = useState(false);
    const [recentPraise, setRecentPraise] = useState<string | null>(null);

    const lastSpokenTurnRef = useRef<string | null>(null);
    const lastDictNonceRef = useRef<number>(0);
    const lastLaunchNonceRef = useRef<number>(0);
    const boardMovedDotsRef = useRef<number>(0);
    const praiseTimerRef = useRef<number | null>(null);

    const loadState = useCallback(async () => {
      const next = await fetchKidClassroomState();
      if (!next) return;
      setState(next);
      setAutoSpeak(next.voice.autoSpeakTeacher);
    }, []);

    useEffect(() => {
      void loadState();
    }, [loadState, refreshNonce]);

    useEffect(() => () => {
      stopAllSpeech();
      if (praiseTimerRef.current !== null) window.clearTimeout(praiseTimerRef.current);
    }, []);

    const speakTeacherLine = useCallback((line: string) => {
      const sentences = line
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      setSpeakingSentenceIdx(0);
      void speakText(line, {
        sentences,
        onSentence: (idx) => setSpeakingSentenceIdx(idx),
        onEnd: () => setSpeakingSentenceIdx(-1),
      });
    }, []);

    // Auto-speak newest teacher turn when in class view
    useEffect(() => {
      const session = state?.activeSession;
      if (viewMode !== 'class' || !session || !autoSpeak) return;
      const lastTeacher = [...session.turns].reverse().find((t) => t.role === 'teacher');
      if (!lastTeacher || lastTeacher.id === lastSpokenTurnRef.current) return;
      lastSpokenTurnRef.current = lastTeacher.id;
      speakTeacherLine(lastTeacher.text);
    }, [autoSpeak, speakTeacherLine, state?.activeSession, viewMode]);

    const handleStartClass = useCallback(
      async (templateId: string, funTwist: string) => {
        if (busy) return;
        setBusy(true);
        uiSfx.coinMintFanfare();
        const res = await startKidClassroom({ templateId, funTwist: funTwist || undefined });
        setBusy(false);
        if (!res.ok || !res.state) {
          onNotify?.(res.error ?? 'Could not join class right now.');
          return;
        }
        lastSpokenTurnRef.current = null;
        boardMovedDotsRef.current = 0;
        setRecentPraise(null);
        setCompletedSession(null);
        setEarnedCoins(0);
        setState(res.state);
        setViewMode('class');
      },
      [busy, onNotify]
    );

    // Jump straight into a requested lesson when launched from Education Center!
    useEffect(() => {
      if (!launchTemplate || launchTemplate.nonce === lastLaunchNonceRef.current) return;
      lastLaunchNonceRef.current = launchTemplate.nonce;
      void handleStartClass(launchTemplate.templateId, launchTemplate.funTwist ?? '');
    }, [handleStartClass, launchTemplate]);

    const handleRespond = useCallback(
      async (patch: {
        answerText?: string;
        movedDots?: number;
        currentAt?: number;
        placedTiles?: string[];
        requestNudge?: boolean;
      }) => {
        const session = state?.activeSession;
        if (!session || busy) return;
        setBusy(true);
        uiSfx.clickThunk();
        const payload =
          patch.movedDots !== undefined || boardMovedDotsRef.current <= 0
            ? patch
            : { ...patch, movedDots: boardMovedDotsRef.current };
        const res = await respondKidClassroom({ sessionId: session.id, ...payload });
        setBusy(false);
        if (!res.ok || !res.state) {
          onNotify?.(res.error ?? 'Could not send answer.');
          return;
        }
        if (res.correct) {
          uiSfx.coinMintFanfare();
          if (res.teacherReply && res.session?.status === 'active') {
            setRecentPraise(res.teacherReply);
            if (praiseTimerRef.current !== null) window.clearTimeout(praiseTimerRef.current);
            praiseTimerRef.current = window.setTimeout(() => setRecentPraise(null), 5500);
          }
        } else {
          setRecentPraise(null);
        }
        if (res.session?.status === 'completed') {
          setCompletedSession(res.session);
          setEarnedCoins(res.coinsAwarded ?? 0);
          if (res.coinsAwarded && res.coinsAwarded > 0) {
            onNotify?.(`Class complete! +${res.coinsAwarded} Coins earned!`);
          }
        }
        setState(res.state);
      },
      [busy, onNotify, state?.activeSession]
    );

    // Route Right ⌘ global dictation directly into the active class step!
    useEffect(() => {
      if (!dictationEvent || dictationEvent.nonce === lastDictNonceRef.current) return;
      lastDictNonceRef.current = dictationEvent.nonce;
      if (viewMode === 'class' && state?.activeSession?.status === 'active' && dictationEvent.text.trim()) {
        void handleRespond({ answerText: dictationEvent.text.trim() });
      }
    }, [dictationEvent, handleRespond, state?.activeSession?.status, viewMode]);

    const handleStartTalk = useCallback(async () => {
      if (localTalking) return;
      stopAllSpeech();
      setLocalTalking(true);
      uiSfx.dictationStart();
      const res = await startDictation();
      if (!res.ok || res.offline) {
        setLocalTalking(false);
        onNotify?.('Hold Right ⌘ to talk, or tap an answer chip.');
      }
    }, [localTalking, onNotify]);

    const handleStopTalk = useCallback(async () => {
      if (!localTalking) return;
      setLocalTalking(false);
      uiSfx.dictationStop();
      const res = await stopDictation();
      if (res.ok && res.text?.trim()) {
        void handleRespond({ answerText: res.text.trim() });
      }
    }, [handleRespond, localTalking]);

    const handleOpenPracticeSheet = useCallback(async () => {
      const session = state?.activeSession ?? completedSession;
      if (!session || busy) return;
      setBusy(true);
      const res = await compileClassroomPracticeSheet(session.id);
      setBusy(false);
      if (res.state) setState(res.state);
      if (res.ok && res.worksheet && onOpenWorksheet) {
        uiSfx.windowSnap();
        onOpenWorksheet(res.worksheet);
        onNotify?.('Opened your fresh practice sheet beside Classroom!');
      } else {
        onNotify?.(res.error ?? 'Practice sheet ready in Education Center.');
      }
    }, [busy, completedSession, onNotify, onOpenWorksheet, state?.activeSession]);

    const handleStartBell = useCallback(
      (minutes: number) => {
        uiSfx.clickThunk();
        startStudyTimer(minutes, state?.activeSession?.title ?? 'Class Bell');
        onNotify?.(`Study bell set for ${minutes} min!`);
      },
      [onNotify, state?.activeSession?.title]
    );

    if (!state) {
      return (
        <div className="cls-root" data-testid="compass-classroom-loading" style={{ display: 'grid', placeItems: 'center' }}>
          <span>Preparing Compass Classroom…</span>
        </div>
      );
    }

    const activeSession = state.activeSession;
    const displaySession = activeSession ?? completedSession;
    const isListening = localTalking || (focused && dictation?.status === 'listening');

    return (
      <div className="cls-root" data-testid="compass-classroom-app" data-visual-theme={visualTheme}>
        <header className="cls-topbar">
          <div className="cls-topbar-left">
            {viewMode === 'class' && (
              <button
                type="button"
                className="cls-btn"
                data-testid="classroom-back-homeroom"
                onClick={() => {
                  stopAllSpeech();
                  setCompletedSession(null);
                  setViewMode('homeroom');
                }}
              >
                <ArrowLeft size={14} />
                <span>Homeroom</span>
              </button>
            )}
            <strong style={{ fontSize: 14 }}>
              {viewMode === 'class' && displaySession ? displaySession.title : `${state.teacherAlias} Classroom`}
            </strong>
            <span className={`cls-badge ${state.voice.activeEngine === 'grok_tts' ? 'is-live' : ''}`} data-testid="classroom-voice-badge">
              <Volume2 size={12} />
              {state.voice.activeEngine === 'grok_tts'
                ? `Grok Voice (${state.voice.voiceId})`
                : 'Offline Voice Ready'}
            </span>
          </div>
          <div className="cls-topbar-right">
            {displaySession && viewMode === 'class' && (
              <>
                {displaySession.funTwist && (
                  <span className="cls-badge is-twist" data-testid="classroom-active-twist-badge">
                    <Sparkles size={11} />
                    {formatKidTwistBadge(displaySession.funTwist)}
                  </span>
                )}
                <span className="cls-star-meter" data-testid="classroom-star-meter" aria-label={`Step ${displaySession.currentStep.stepIndex + 1} of ${displaySession.currentStep.totalSteps}`}>
                  {Array.from({ length: displaySession.currentStep.totalSteps }, (_, idx) => {
                    const earned = displaySession.status === 'completed' || idx < displaySession.currentStep.stepIndex;
                    return (
                      <Star
                        key={idx}
                        size={13}
                        fill={earned ? '#f59e0b' : 'none'}
                        color={earned ? '#f59e0b' : '#64748b'}
                      />
                    );
                  })}
                </span>
                {displaySession.status === 'active' && (
                  <span className="cls-badge is-coin">
                    <Coins size={11} /> +15 at Bell
                  </span>
                )}
                <span className="cls-badge">
                  <Bell size={12} />
                  Checks {displaySession.correctChecks}/{Math.max(1, displaySession.totalChecks)}
                </span>
              </>
            )}
          </div>
        </header>

        {viewMode === 'homeroom' || !displaySession ? (
          <HomeroomDeck
            state={state}
            visualTheme={visualTheme}
            busy={busy}
            onStartClass={(tplId, twist) => void handleStartClass(tplId, twist)}
            onResumeActive={activeSession?.status === 'active' ? () => setViewMode('class') : undefined}
          />
        ) : (
          <div className="cls-stage-grid">
            <TeacherStagePane
              session={displaySession}
              teacherAlias={state.teacherAlias}
              visualTheme={visualTheme}
              voice={state.voice}
              autoSpeak={autoSpeak}
              speakingSentenceIdx={speakingSentenceIdx}
              recentPraise={recentPraise}
              isListening={isListening}
              busy={busy}
              onToggleAutoSpeak={() => {
                if (autoSpeak) stopAllSpeech();
                setAutoSpeak((v) => !v);
              }}
              onReplayVoice={() => {
                const last = [...displaySession.turns].reverse().find((t) => t.role === 'teacher');
                speakTeacherLine(last?.text ?? displaySession.currentStep.spokenScript);
              }}
              onStartBell={handleStartBell}
              onSelectChoice={(val) => void handleRespond({ answerText: val })}
              onSendText={(txt) => void handleRespond({ answerText: txt })}
              onRequestNudge={() => void handleRespond({ requestNudge: true })}
              onStartTalk={() => void handleStartTalk()}
              onStopTalk={() => void handleStopTalk()}
              onOpenPracticeSheet={() => void handleOpenPracticeSheet()}
              onOpenCompanionSplit={(slug) =>
                onLaunchCompanionSplit?.(slug, `${displaySession.title} Studio`)
              }
            />

            <section className="cls-board-pane">
              {displaySession.status === 'completed' && displaySession.brief ? (
                <div className="cls-chalkboard" data-testid="classroom-complete-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#047857' }}>
                    <Award size={30} />
                    <div>
                      <div style={{ fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#059669' }}>
                        Class Dismissed
                      </div>
                      <h2 style={{ margin: 0, fontSize: 21, color: '#0f172a' }}>
                        Great Work, {state.childName}!
                      </h2>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '5px 11px',
                        borderRadius: 999,
                        background: '#dcfce7',
                        border: '1px solid #86efac',
                        color: '#166534',
                        fontSize: 12.5,
                        fontWeight: 800,
                      }}
                    >
                      Checks: {displaySession.correctChecks}/{Math.max(1, displaySession.totalChecks)}
                    </span>
                    {earnedCoins > 0 && (
                      <span
                        data-testid="classroom-earned-coins-badge"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '5px 11px',
                          borderRadius: 999,
                          background: '#fef3c7',
                          border: '1px solid #fcd34d',
                          color: '#92400e',
                          fontSize: 12.5,
                          fontWeight: 800,
                        }}
                      >
                        <Sparkles size={13} /> +{earnedCoins} Coins Earned!
                      </span>
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.5 }}>
                    <strong>What clicked:</strong> {displaySession.brief.whatClicked}
                  </p>
                  <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#0f766e', fontWeight: 600 }}>
                    You earned a shiny star for your explorer log — try a quick Practice Sheet or pick another adventure!
                  </p>
                  <p style={{ margin: 0, fontSize: 13, color: '#475569' }}>
                    Your class summary and exit ticket have been saved for your grown-up.
                  </p>
                  <div style={{ marginTop: 'auto', display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="cls-btn is-emerald"
                      disabled={busy}
                      onClick={() => void handleOpenPracticeSheet()}
                    >
                      <FileText size={14} />
                      <span>Open Practice Sheet</span>
                    </button>
                    <button
                      type="button"
                      className="cls-btn is-primary"
                      data-testid="classroom-complete-home-btn"
                      onClick={() => {
                        setCompletedSession(null);
                        setViewMode('homeroom');
                      }}
                    >
                      Back to Morning Homeroom
                    </button>
                  </div>
                </div>
              ) : (
                <InteractiveChalkboard
                  stepKey={`${displaySession.id}:${displaySession.currentStep.stepId}`}
                  board={displaySession.currentStep.board}
                  busy={busy}
                  onMovedDotsChange={(n) => {
                    boardMovedDotsRef.current = n;
                  }}
                  onSubmitBoardAction={(patch) => void handleRespond(patch)}
                />
              )}
            </section>
          </div>
        )}
      </div>
    );
  }
);

CompassClassroom.displayName = 'CompassClassroom';
