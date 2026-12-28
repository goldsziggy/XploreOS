import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AgeTheme, DailyBatchedAssignment, GuideCue, HomeschoolLineId } from '@xploreos/shared';
import {
  BookMarked,
  BookOpen,
  Calculator,
  Check,
  ChevronLeft,
  Clock,
  FileText,
  FlaskConical,
  GraduationCap,
  Keyboard,
  Palette,
  Play,
  Puzzle,
  Sparkles,
} from 'lucide-react';
import { claimChecklistItem, fetchKidChecklist, speakText } from '../utils/api';
import { fetchKidCurriculumToday, type KidCurriculumToday } from '../utils/curriculum-api';
import { uiSfx } from '../utils/sound-fx';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';

type SubjectAccent = 'blue' | 'purple' | 'amber' | 'teal' | 'sky' | 'emerald' | 'rose';

function subjectVisual(subject: string): { accent: SubjectAccent; icon: React.ReactNode } {
  const s = (subject || '').toLowerCase();
  if (s === 'math') return { accent: 'blue', icon: <Calculator size={14} /> };
  if (s === 'reading' || s === 'writing' || s === 'language_arts') {
    return { accent: 'amber', icon: <BookOpen size={14} /> };
  }
  if (s === 'science' || s === 'stem') return { accent: 'teal', icon: <FlaskConical size={14} /> };
  if (s === 'logic' || s === 'thinking_skills' || s === 'geography' || s === 'history') {
    return { accent: 'teal', icon: <Puzzle size={14} /> };
  }
  if (s === 'typing') return { accent: 'sky', icon: <Keyboard size={14} /> };
  if (s === 'art') return { accent: 'purple', icon: <Palette size={14} /> };
  if (s === 'bible') return { accent: 'emerald', icon: <BookMarked size={14} /> };
  return { accent: 'emerald', icon: <Sparkles size={14} /> };
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

function isAssignmentDone(a: DailyBatchedAssignment): boolean {
  return a.status === 'done' || a.status === 'approved';
}

/** Mock 22/23 card copy: `Animal Poems · 2/2 Done`, `Symmetry Deck 12 · 28/190`, `Ancient Chronicle · Ch 12`. */
function describeAssignment(a: DailyBatchedAssignment): { title: string; meta: string } {
  const unit = capitalize(a.unitLabel || 'Unit');
  const due = Math.max(1, a.unitsDueToday);
  if (isAssignmentDone(a)) {
    return {
      title: due > 1 ? `${a.title} · ${Math.min(a.unitsCompletedToday, due)}/${due} Done` : `${a.title} · Done`,
      meta: a.status === 'approved' ? 'Approved by a grown-up' : 'Completed today',
    };
  }
  if (a.status === 'staged_review') {
    return { title: a.title, meta: 'Waiting for a grown-up to look' };
  }
  const progress =
    a.totalCourseUnits && a.totalCourseUnits > 0
      ? `${a.title} · ${a.completedCourseUnits}/${a.totalCourseUnits}`
      : `${a.title} · ${unit} ${a.currentUnitStart}`;
  const batch = due > 1 ? ` · ${a.unitsCompletedToday}/${due} today` : '';
  if (a.status === 'in_progress') {
    return { title: progress, meta: `Active · ${unit} #${a.currentUnitStart}${batch}` };
  }
  return { title: progress, meta: `${unit} ${a.currentUnitStart}${batch}` };
}

const STATUS_LABEL: Record<string, string> = {
  open: 'To do',
  done: 'Done',
  pending: 'Turned in',
  awaiting_parent: 'Waiting',
  turned_in: 'Turned in',
  approved: 'Approved',
  sent_back: 'Try again',
};

export interface CheckItem {
  id: string;
  kind: string;
  title: string;
  subject: string;
  coins: number;
  appSlug?: string | null;
  skillId?: string | null;
  tool?: string | null;
  worksheetId?: string | null;
  status: string;
  progressMinutes: number;
  progressCount: number;
  targetMinutes: number | null;
  targetCount: number | null;
  parentNote: string | null;
  stickerId: string | null;
}

interface CheckWork {
  id: string;
  title: string;
  status: string;
  parentNote: string | null;
  tool: string;
  dayItemId: string | null;
}

interface ChecklistPayload {
  day: string;
  bonusCoins: number;
  bonusAwarded: boolean;
  items: CheckItem[];
  work: CheckWork[];
  cues: GuideCue[];
  guideId: string;
}

const FALLBACK_LINES = [
  'That one is planted. Onward!',
  'The whole list is finished. Onward, explorer!',
  'A grown-up loved your work. Coins for the trail.',
  'A grown-up sent this note. {note}',
  'I will hold your work until a grown-up looks.',
  'You said you did it. A grown-up will check.',
  'A grown-up checked it. That one counts.',
];

const FALLBACK_ITEMS: CheckItem[] = [
  { id: 'sample-1', kind: 'app_goal', title: 'Math Lab', subject: 'math', coins: 15, appSlug: 'lunchbox-lab', skillId: null, tool: null, status: 'done', progressMinutes: 10, progressCount: 1, targetMinutes: 10, targetCount: null, parentNote: null, stickerId: null },
  { id: 'sample-2', kind: 'turn_in', title: 'Story Time', subject: 'writing', coins: 10, appSlug: null, skillId: null, tool: 'story-writer', status: 'done', progressMinutes: 0, progressCount: 1, targetMinutes: null, targetCount: 1, parentNote: null, stickerId: null },
  { id: 'sample-3', kind: 'offline', title: 'Memory Verse', subject: 'bible', coins: 10, appSlug: null, skillId: null, tool: null, status: 'open', progressMinutes: 0, progressCount: 0, targetMinutes: null, targetCount: 1, parentNote: null, stickerId: null },
  { id: 'sample-4', kind: 'app_goal', title: 'Typing', subject: 'typing', coins: 10, appSlug: 'keyboard-meadow', skillId: null, tool: null, status: 'open', progressMinutes: 0, progressCount: 0, targetMinutes: 10, targetCount: null, parentNote: null, stickerId: null },
];

function lineIndex(id: HomeschoolLineId | string): number {
  const match = /-(\d+)$/.exec(id);
  return match ? Number(match[1]) : 0;
}

export const DailyChecklist: React.FC<{
  theme: AgeTheme;
  childName: string;
  guideOverride?: string;
  collapsed: boolean;
  refreshNonce?: number;
  /** Bumped on `/ws/kid` CURRICULUM_UPDATED so batched curriculum cards refresh instantly. */
  curriculumRefreshNonce?: number;
  onToggleCollapse: () => void;
  onSummaryChange?: (done: number, total: number) => void;
  /** Click-to-launch straight into `assignment.launchTarget`. */
  onLaunchAssignment?: (assignment: DailyBatchedAssignment) => void;
  /** Click-to-launch a daily checklist task straight into its matching XploreOS app. */
  onLaunchItem?: (item: CheckItem) => void;
  /** Reports the latest `/api/kid/curriculum/today` payload (week number, MCP live state). */
  onCurriculumChange?: (today: KidCurriculumToday) => void;
  /** Opens the Kid Education Center window directly from the TODAY drawer. */
  onOpenEducationCenter?: () => void;
  /** Opens Compass Classroom directly from the TODAY drawer. */
  onOpenClassroom?: () => void;
}> = React.memo(({
  theme,
  childName,
  guideOverride,
  collapsed,
  refreshNonce = 0,
  curriculumRefreshNonce = 0,
  onToggleCollapse,
  onSummaryChange,
  onLaunchAssignment,
  onLaunchItem,
  onCurriculumChange,
  onOpenEducationCenter,
  onOpenClassroom,
}) => {
  const [list, setList] = useState<ChecklistPayload | null>(null);
  const [curriculum, setCurriculum] = useState<KidCurriculumToday | null>(null);
  const onCurriculumChangeRef = useRef(onCurriculumChange);
  onCurriculumChangeRef.current = onCurriculumChange;
  const [speech, setSpeech] = useState<string>('');
  const [guideId, setGuideId] = useState(guideOverride || 'tumble');
  const [lines, setLines] = useState<string[]>(FALLBACK_LINES);
  const lastCueRef = useRef<string>('');
  const childNameRef = useRef(childName);
  childNameRef.current = childName;
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const guideOverrideRef = useRef(guideOverride);
  guideOverrideRef.current = guideOverride;

  useEffect(() => {
    if (guideOverride) setGuideId(guideOverride);
  }, [guideOverride]);

  const apply = useCallback((payload: ChecklistPayload | null) => {
    if (!payload) return;
    setList(payload);
    if (!guideOverrideRef.current && payload.guideId) setGuideId(payload.guideId);
    if (payload.cues?.length) {
      const cue = payload.cues[0];
      const cueKey = `${cue.lineId}:${cue.itemId ?? ''}:${cue.note ?? ''}`;
      const currentLines = linesRef.current;
      const template = currentLines[lineIndex(cue.lineId)] || FALLBACK_LINES[lineIndex(cue.lineId)] || '';
      const spoken = template.replace('{note}', cue.note || '').replace('{name}', childNameRef.current);
      setSpeech(spoken);
      if (spoken && cueKey !== lastCueRef.current) {
        lastCueRef.current = cueKey;
        void speakText(spoken);
      }
    }
  }, []);

  const loadChecklist = useCallback(
    async (isCancelled: () => boolean) => {
      const [payload, today] = await Promise.all([
        fetchKidChecklist() as Promise<ChecklistPayload | null>,
        fetchKidCurriculumToday(),
      ]);
      if (isCancelled()) return;
      apply(payload);
      setCurriculum(today);
      onCurriculumChangeRef.current?.(today);
    },
    [apply]
  );

  useEffect(() => {
    let stop = false;
    void loadChecklist(() => stop);
    return () => {
      stop = true;
    };
  }, [loadChecklist, childName, refreshNonce, curriculumRefreshNonce]);

  useEffect(() => {
    if (collapsed) return;
    let stop = false;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadChecklist(() => stop);
    }, 60_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [collapsed, loadChecklist]);

  useEffect(() => {
    let stop = false;
    void fetch(`/games/guides/${guideId}/guide.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((pack: { lines?: { homeschool?: string[] } } | null) => {
        if (stop || !pack?.lines?.homeschool?.length) return;
        setLines(pack.lines.homeschool);
      })
      .catch(() => undefined);
    return () => {
      stop = true;
    };
  }, [guideId]);

  // Curriculum kit enrolled? (backward compatible: no kit -> classic homeschool checklist only)
  const curriculumActive = Boolean(curriculum?.ok && curriculum.weekNumber > 0);
  const assignments: DailyBatchedAssignment[] = curriculumActive ? curriculum?.assignments ?? [] : [];
  const items = list ? list.items : curriculumActive ? [] : FALLBACK_ITEMS;
  const doneCount = items.filter((item) => item.status === 'done' || item.status === 'approved').length;
  const assignmentsDone = assignments.filter(isAssignmentDone).length;
  const totalDone = doneCount + assignmentsDone;
  const totalCount = items.length + assignments.length;
  const bonusCoins = list ? list.bonusCoins : 10;

  const onSummaryChangeRef = useRef(onSummaryChange);
  onSummaryChangeRef.current = onSummaryChange;

  useEffect(() => {
    onSummaryChangeRef.current?.(totalDone, totalCount);
  }, [totalDone, totalCount]);

  if (collapsed) return null;

  const headerTitle = curriculumActive ? `Today · Week ${curriculum?.weekNumber}` : 'Today';

  return (
    <aside
      className={`daily-checklist theme-${theme}`}
      data-testid="kid-daily-checklist"
      aria-label="Today's list"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Animated Guide Sprite Companion (Pure-CSS GPU-composited steps) */}
      <div className="check-portrait-zone">
        <div className="check-portrait-frame">
          <GuideSpriteAvatar
            guideId={guideId}
            size={90}
            radius={20}
            animation={totalCount > 0 && totalDone >= totalCount ? 'cheer' : speech ? 'talk' : 'idle'}
            waveOnHover
            alt={`${guideId} guide`}
            data-testid="checklist-guide-sprite"
          />
        </div>
      </div>

      {/* TODAY Header */}
      <div className="check-section-bar">
        <span className="check-section-title" data-testid="checklist-week-title">
          {headerTitle}
        </span>
        {totalCount > 0 ? (
          <span className="check-section-count">
            {totalDone}/{totalCount}
          </span>
        ) : null}
      </div>

      {speech ? (
        <p className="check-speech" role="status">
          {speech}
        </p>
      ) : null}

      {curriculumActive && (curriculum?.weekLabel || totalCount > 0) ? (
        <p className="check-meta" data-testid="checklist-week-meta" style={{ margin: '0 0 2px', padding: '4px 14px 2px' }}>
          {curriculum?.weekLabel ? `${curriculum.weekLabel} · ` : ''}
          {totalDone} of {totalCount} completed
        </p>
      ) : null}

      {curriculumActive && curriculum?.isBreakWeek ? (
        <p className="check-speech" role="status" data-testid="checklist-break-week">
          Break week! No school cards today. Rest, play, and explore.
        </p>
      ) : null}

      {assignments.length > 0 ? (
        <ul className="check-list check-curriculum-list" data-testid="checklist-curriculum-list">
          {assignments.map((a) => {
            const done = isAssignmentDone(a);
            const active = a.status === 'in_progress';
            const staged = a.status === 'staged_review';
            const copy = describeAssignment(a);
            const visual = subjectVisual(a.subject);
            const iconAccent: SubjectAccent = done ? 'emerald' : staged ? 'amber' : visual.accent;
            const launch = () => {
              if (!onLaunchAssignment) return;
              uiSfx.clickThunk();
              onLaunchAssignment(a);
            };
            return (
              <li
                key={a.enrollmentId}
                className={`check-item check-curriculum-item status-${a.status} ${done ? 'is-done' : active ? 'is-active' : staged ? 'is-waiting' : ''}`}
                data-kind="curriculum"
                data-testid={`curriculum-card-${a.slug}`}
                data-launch-target={a.launchTarget}
                role={onLaunchAssignment ? 'button' : undefined}
                tabIndex={onLaunchAssignment ? 0 : undefined}
                aria-label={`${copy.title}. ${copy.meta}`}
                onMouseEnter={onLaunchAssignment ? () => uiSfx.hoverPop() : undefined}
                onClick={launch}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    launch();
                  }
                }}
                style={{ cursor: onLaunchAssignment ? 'pointer' : 'default' }}
              >
                <div className="check-box-top">
                  <span className={`check-title ${done ? 'is-done' : ''}`}>{copy.title}</span>
                  <span className="check-meta">{copy.meta}</span>
                </div>
                <div className="check-box-bottom">
                  <span className={`check-subject-icon accent-${iconAccent}`} aria-hidden="true">
                    {done ? (
                      <Check size={14} strokeWidth={3} />
                    ) : staged ? (
                      <Clock size={13} />
                    ) : active ? (
                      <Play size={12} fill="currentColor" />
                    ) : (
                      visual.icon
                    )}
                  </span>
                  {done ? (
                    <span className="check-status-pill tone-ok">Done</span>
                  ) : active || staged ? (
                    <span className="check-status-pill tone-warn" data-testid="curriculum-card-pill">
                      {staged ? 'In Review' : 'In Progress'}
                    </span>
                  ) : a.rewardCoins > 0 ? (
                    <span className="check-status-pill tone-ok">+{a.rewardCoins} Coins</span>
                  ) : (
                    <span className="check-status-pill">Start</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {items.length > 0 || assignments.length === 0 ? (
        <ul className="check-list">
          {items.length === 0 ? (
            <li className="check-empty">All clear for today. Explore freely!</li>
          ) : (
            items.map((item) => {
              const isDone = item.status === 'done' || item.status === 'approved';
              const isWaiting = item.status === 'awaiting_parent' || item.status === 'turned_in' || item.status === 'sent_back';
              const isWorksheetPdf = Boolean(
                item.worksheetId || item.tool === 'xplore-preview' || item.appSlug === 'xplore-preview'
              );
              const canClaim =
                Boolean(list) &&
                item.kind === 'offline' &&
                !isWorksheetPdf &&
                (item.status === 'open' || item.status === 'sent_back');
              const visual = subjectVisual(item.subject);
              const iconAccent: SubjectAccent = isDone ? 'emerald' : isWaiting ? 'amber' : isWorksheetPdf ? 'sky' : visual.accent;
              const launchItem = () => {
                if (!onLaunchItem) return;
                uiSfx.clickThunk();
                onLaunchItem(item);
              };

              return (
                <li
                  key={item.id}
                  className={`check-item status-${item.status} ${isDone ? 'is-done' : isWaiting ? 'is-waiting' : ''}`}
                  data-kind={item.kind}
                  data-testid={`checklist-item-${item.id}`}
                  data-app-slug={item.appSlug ?? item.tool ?? (isWorksheetPdf ? 'xplore-preview' : '')}
                  data-worksheet-id={item.worksheetId ?? ''}
                  role={onLaunchItem ? 'button' : undefined}
                  tabIndex={onLaunchItem ? 0 : undefined}
                  title={onLaunchItem ? `Open ${item.title}` : undefined}
                  aria-label={onLaunchItem ? `Open ${item.title}` : item.title}
                  onMouseEnter={onLaunchItem ? () => uiSfx.hoverPop() : undefined}
                  onClick={launchItem}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      launchItem();
                    }
                  }}
                  style={{ cursor: onLaunchItem ? 'pointer' : 'default' }}
                >
                  <div className="check-box-top">
                    <span className={`check-title ${isDone ? 'is-done' : ''}`}>
                      {item.title}
                      {isWorksheetPdf && !/\bpdf\b/i.test(item.title) ? ' · PDF' : ''}
                    </span>
                    {(item.targetMinutes || item.targetCount || item.parentNote || isWaiting || isWorksheetPdf) && (
                      <span className="check-meta">
                        {isWaiting ? STATUS_LABEL[item.status] : isWorksheetPdf ? 'Fillable PDF Worksheet' : ''}
                        {item.targetMinutes ? `${isWaiting || isWorksheetPdf ? ' · ' : ''}${item.progressMinutes}/${item.targetMinutes}m` : ''}
                        {item.targetCount && !item.targetMinutes ? `${isWaiting || isWorksheetPdf ? ' · ' : ''}${item.progressCount}/${item.targetCount}` : ''}
                        {item.parentNote ? ` · ${item.parentNote}` : ''}
                      </span>
                    )}
                  </div>
                  <div className="check-box-bottom">
                    <span className={`check-subject-icon accent-${iconAccent}`} aria-hidden="true">
                      {isDone ? (
                        <Check size={14} strokeWidth={3} />
                      ) : isWaiting ? (
                        <Clock size={13} />
                      ) : isWorksheetPdf ? (
                        <FileText size={14} />
                      ) : (
                        visual.icon
                      )}
                    </span>
                    {canClaim ? (
                      <button
                        type="button"
                        className="check-claim-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          uiSfx.clickThunk();
                          void claimChecklistItem(item.id).then(() =>
                            fetchKidChecklist().then((payload) => apply(payload as ChecklistPayload | null))
                          );
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.stopPropagation();
                          }
                        }}
                      >
                        <Check size={12} strokeWidth={3} />
                        Done
                      </button>
                    ) : isDone ? (
                      <span className="check-status-pill tone-ok">Done</span>
                    ) : isWaiting ? (
                      <span className="check-status-pill tone-warn">{STATUS_LABEL[item.status] ?? 'In Review'}</span>
                    ) : item.coins > 0 ? (
                      <span className="check-status-pill tone-ok">+{item.coins} Coins</span>
                    ) : (
                      <span className="check-status-pill">Open</span>
                    )}
                  </div>
                </li>
              );
            })
          )}
        </ul>
      ) : null}

      {(() => {
        const pendingWork = (list?.work ?? []).filter(
          (piece) => !piece.dayItemId && piece.status !== 'approved'
        );
        const groupedWork = Array.from(
          pendingWork.reduce((map, piece) => {
            const statusText = STATUS_LABEL[piece.status] ?? piece.status;
            const key = `${piece.title}::${statusText}`;
            const curr = map.get(key);
            if (curr) {
              curr.count += 1;
            } else {
              map.set(key, { id: piece.id, title: piece.title, statusText, count: 1 });
            }
            return map;
          }, new Map<string, { id: string; title: string; statusText: string; count: number }>())
            .values()
        );
        return (
          <>
            {groupedWork.length > 0 ? (
              <div className="check-work-list">
                {groupedWork.map((entry) => (
                  <div key={entry.id}>
                    {entry.title} · {entry.statusText}
                    {entry.count > 1 ? ` ×${entry.count}` : ''}
                  </div>
                ))}
              </div>
            ) : null}

            <div className="check-footer">
              <span>
                {totalCount > 0
                  ? `${totalDone} of ${totalCount} done`
                  : pendingWork.length > 0
                    ? `${pendingWork.length} turned in today`
                    : 'All clear today'}
                {bonusCoins > 0 ? ` · ${list?.bonusAwarded ? 'Bonus earned' : `+${bonusCoins} Coins`}` : ''}
              </span>
              {totalCount > 0 && (
                <div className="check-progress-track" aria-hidden="true">
                  <div
                    className="check-progress-fill"
                    style={{ width: `${Math.round((totalDone / Math.max(1, totalCount)) * 100)}%` }}
                  />
                </div>
              )}
            </div>
          </>
        );
      })()}

      {onOpenClassroom && (
        <div className="check-collapse-wrap" style={{ paddingBottom: 6 }}>
          <button
            type="button"
            data-testid="checklist-open-classroom"
            className="check-collapse-btn"
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              onOpenClassroom();
            }}
          >
            <BookOpen size={14} color="#10b981" />
            <span>Compass Classroom</span>
          </button>
        </div>
      )}

      {onOpenEducationCenter && (
        <div className="check-collapse-wrap" style={{ paddingBottom: 6 }}>
          <button
            type="button"
            data-testid="checklist-open-education-center"
            className="check-collapse-btn"
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              onOpenEducationCenter();
            }}
          >
            <GraduationCap size={14} />
            <span>Education Center</span>
          </button>
        </div>
      )}

      <div className="check-collapse-wrap">
        <button
          type="button"
          data-testid="checklist-collapse-btn"
          className="check-collapse-btn"
          onMouseEnter={() => uiSfx.hoverPop()}
          onClick={() => {
            uiSfx.clickThunk();
            onToggleCollapse();
          }}
        >
          <ChevronLeft size={14} />
          <span>Collapse</span>
        </button>
      </div>
    </aside>
  );
});

DailyChecklist.displayName = 'DailyChecklist';
