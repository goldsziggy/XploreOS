import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AgeTheme, GuideCue, HomeschoolLineId } from '@xploreos/shared';
import { Check, ChevronLeft, Clock } from 'lucide-react';
import { claimChecklistItem, fetchKidChecklist, speakText } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

const STATUS_LABEL: Record<string, string> = {
  open: 'To do',
  done: 'Done',
  awaiting_parent: 'Waiting',
  turned_in: 'Turned in',
  approved: 'Approved',
  sent_back: 'Try again',
};

interface CheckItem {
  id: string;
  kind: string;
  title: string;
  subject: string;
  coins: number;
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
  { id: 'sample-1', kind: 'app_goal', title: 'Math Lab', subject: 'math', coins: 15, status: 'done', progressMinutes: 10, progressCount: 1, targetMinutes: 10, targetCount: null, parentNote: null, stickerId: null },
  { id: 'sample-2', kind: 'turn_in', title: 'Story Time', subject: 'writing', coins: 10, status: 'done', progressMinutes: 0, progressCount: 1, targetMinutes: null, targetCount: 1, parentNote: null, stickerId: null },
  { id: 'sample-3', kind: 'offline', title: 'Memory Verse', subject: 'bible', coins: 10, status: 'open', progressMinutes: 0, progressCount: 0, targetMinutes: null, targetCount: 1, parentNote: null, stickerId: null },
  { id: 'sample-4', kind: 'app_goal', title: 'Typing', subject: 'typing', coins: 10, status: 'open', progressMinutes: 0, progressCount: 0, targetMinutes: 10, targetCount: null, parentNote: null, stickerId: null },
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
  onToggleCollapse: () => void;
  onSummaryChange?: (done: number, total: number) => void;
}> = React.memo(({ theme, childName, guideOverride, collapsed, refreshNonce = 0, onToggleCollapse, onSummaryChange }) => {
  const [list, setList] = useState<ChecklistPayload | null>(null);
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

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const payload = (await fetchKidChecklist()) as ChecklistPayload | null;
      if (!stop) apply(payload);
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void load();
    }, 60_000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [apply, childName, refreshNonce]);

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

  const items = list ? list.items : FALLBACK_ITEMS;
  const doneCount = items.filter((item) => item.status === 'done' || item.status === 'approved').length;
  const bonusCoins = list ? list.bonusCoins : 10;

  const onSummaryChangeRef = useRef(onSummaryChange);
  onSummaryChangeRef.current = onSummaryChange;

  useEffect(() => {
    onSummaryChangeRef.current?.(doneCount, items.length);
  }, [doneCount, items.length]);

  if (collapsed) return null;

  return (
    <aside
      className={`daily-checklist theme-${theme}`}
      data-testid="kid-daily-checklist"
      aria-label="Today's list"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Clean Flat-Vector Guide Portrait Badge (Mock 14) */}
      <div className="check-portrait-zone">
        <div className="check-portrait-frame">
          <img
            src={`/games/guides/${guideId}/portrait.jpg`}
            alt={guideId}
            width={68}
            height={68}
            decoding="async"
            draggable={false}
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/assets/avatar-fox.png';
            }}
          />
        </div>
      </div>

      {/* TODAY Header + Collapse Control */}
      <div className="check-section-bar">
        <span className="check-section-title">Today</span>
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
          <ChevronLeft size={13} />
          <span>Collapse</span>
        </button>
      </div>

      {speech ? (
        <p className="check-speech" role="status">
          {speech}
        </p>
      ) : null}

      <ul className="check-list">
        {items.length === 0 ? (
          <li style={{ color: '#9CA3AF', fontSize: 13, padding: '8px 4px' }}>
            All clear for today. Explore freely!
          </li>
        ) : (
          items.map((item) => {
            const isDone = item.status === 'done' || item.status === 'approved';
            const isWaiting = item.status === 'awaiting_parent' || item.status === 'turned_in' || item.status === 'sent_back';
            const canClaim = Boolean(list) && item.kind === 'offline' && (item.status === 'open' || item.status === 'sent_back');

            return (
              <li key={item.id} className={`check-item status-${item.status}`} data-kind={item.kind}>
                <span className={`check-circle ${isDone ? 'done' : isWaiting ? 'waiting' : ''}`} aria-hidden="true">
                  {isDone ? <Check size={12} strokeWidth={3} /> : isWaiting ? <Clock size={11} /> : null}
                </span>
                <div className="check-copy">
                  <span className="check-title" style={{ color: isDone ? '#F3F4F6' : '#D1D5DB' }}>
                    {item.title}
                  </span>
                  {(item.targetMinutes || item.targetCount || item.parentNote || isWaiting) && (
                    <span className="check-meta">
                      {isWaiting ? STATUS_LABEL[item.status] : ''}
                      {item.targetMinutes ? `${isWaiting ? ' · ' : ''}${item.progressMinutes}/${item.targetMinutes}m` : ''}
                      {item.targetCount && !item.targetMinutes ? `${isWaiting ? ' · ' : ''}${item.progressCount}/${item.targetCount}` : ''}
                      {item.parentNote ? ` · ${item.parentNote}` : ''}
                    </span>
                  )}
                </div>
                {canClaim ? (
                  <button
                    type="button"
                    className="xploreos-pill-btn xploreos-pill-green"
                    style={{ padding: '4px 9px', fontSize: 11.5 }}
                    onClick={() => {
                      uiSfx.clickThunk();
                      void claimChecklistItem(item.id).then(() =>
                        fetchKidChecklist().then((payload) => apply(payload as ChecklistPayload | null))
                      );
                    }}
                  >
                    Done
                  </button>
                ) : null}
              </li>
            );
          })
        )}
      </ul>

      {(list?.work ?? []).some((piece) => !piece.dayItemId && piece.status !== 'approved') ? (
        <div
          style={{
            padding: '8px 14px',
            borderTop: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            fontSize: 12,
            color: '#9CA3AF',
          }}
        >
          {(list?.work ?? [])
            .filter((piece) => !piece.dayItemId && piece.status !== 'approved')
            .map((piece) => (
              <div key={piece.id}>
                {piece.title} · {STATUS_LABEL[piece.status] ?? piece.status}
              </div>
            ))}
        </div>
      ) : null}

      <div className="check-footer">
        {items.length > 0 ? `${doneCount} of ${items.length} done` : 'No items set'}
        {bonusCoins > 0 ? ` · ${list?.bonusAwarded ? 'Bonus earned' : `+${bonusCoins} Coins`}` : ''}
      </div>
    </aside>
  );
});

DailyChecklist.displayName = 'DailyChecklist';
