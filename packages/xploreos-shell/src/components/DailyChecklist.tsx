import React, { useEffect, useState } from 'react';
import type { AgeTheme, GuideCue, HomeschoolLineId } from '@xploreos/shared';
import { claimChecklistItem, fetchKidChecklist, speakBrowserTts } from '../utils/api';

const SUBJECT_ICON: Record<string, string> = {
  math: '🔢',
  reading: '📖',
  writing: '✏️',
  bible: '🕯️',
  science: '🔬',
  logic: '🧩',
  typing: '⌨️',
};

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

function lineIndex(id: HomeschoolLineId | string): number {
  const match = /-(\d+)$/.exec(id);
  return match ? Number(match[1]) : 0;
}

export const DailyChecklist: React.FC<{ theme: AgeTheme; childName: string }> = ({ theme, childName }) => {
  const [list, setList] = useState<ChecklistPayload | null>(null);
  const [speech, setSpeech] = useState<string>('');
  const [guideId, setGuideId] = useState('tumble');
  const [lines, setLines] = useState<string[]>(FALLBACK_LINES);

  const apply = (payload: ChecklistPayload | null) => {
    if (!payload) return;
    setList(payload);
    if (payload.guideId) setGuideId(payload.guideId);
    if (payload.cues?.length) {
      const cue = payload.cues[0];
      const template = lines[lineIndex(cue.lineId)] || FALLBACK_LINES[lineIndex(cue.lineId)] || '';
      const spoken = template.replace('{note}', cue.note || '').replace('{name}', childName);
      setSpeech(spoken);
      if (spoken) speakBrowserTts(spoken);
    }
  };

  useEffect(() => {
    let stop = false;
    const load = async () => {
      const payload = (await fetchKidChecklist()) as ChecklistPayload | null;
      if (!stop) apply(payload);
    };
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [childName, lines]);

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

  const items = list?.items ?? [];
  const doneCount = items.filter((item) => item.status === 'done' || item.status === 'approved').length;

  return (
    <aside className={`daily-checklist theme-${theme}`} data-testid="kid-daily-checklist" aria-label="Today's list">
      <div className="check-head">
        <img src={`/games/guides/${guideId}/portrait.jpg`} alt="" width={72} height={72} />
        <div>
          <h2>Today</h2>
          <p>
            {items.length === 0 ? 'A grown-up can add today’s list.' : `${doneCount} of ${items.length} done`}
            {list && list.bonusCoins > 0 ? ` · ${list.bonusAwarded ? 'Bonus in' : `${list.bonusCoins} bonus coins`}` : ''}
          </p>
        </div>
      </div>
      {speech ? (
        <p className="check-speech" role="status">
          {speech}
        </p>
      ) : null}
      <ul className="check-list">
        {items.map((item) => {
          const icon = SUBJECT_ICON[item.subject] ?? '⭐';
          return (
            <li key={item.id} className={`check-item status-${item.status}`} data-kind={item.kind}>
              <div className="check-icon" aria-hidden="true">
                {icon}
              </div>
              <div className="check-copy">
                <strong>{item.title}</strong>
                <span>
                  {STATUS_LABEL[item.status] ?? item.status}
                  {item.coins > 0 ? ` · ${item.coins} coins` : ''}
                  {item.targetMinutes ? ` · ${item.progressMinutes}/${item.targetMinutes} min` : ''}
                  {item.targetCount ? ` · ${item.progressCount}/${item.targetCount}` : ''}
                  {item.stickerId ? ' · sticker' : ''}
                </span>
                {item.parentNote ? <em>{item.parentNote}</em> : null}
              </div>
              {item.kind === 'offline' && (item.status === 'open' || item.status === 'sent_back') ? (
                <button
                  type="button"
                  className="xploreos-pill-btn xploreos-pill-green"
                  onClick={() => {
                    void claimChecklistItem(item.id).then(() => fetchKidChecklist().then((payload) => apply(payload as ChecklistPayload | null)));
                  }}
                >
                  I did it
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {(list?.work ?? []).some((piece) => !piece.dayItemId && piece.status !== 'approved') ? (
        <ul className="check-work">
          {(list?.work ?? []).filter((piece) => !piece.dayItemId && piece.status !== 'approved').map((piece) => (
            <li key={piece.id}>
              {piece.title}: {STATUS_LABEL[piece.status] ?? piece.status}
              {piece.parentNote ? ` — ${piece.parentNote}` : ''}
            </li>
          ))}
        </ul>
      ) : null}
    </aside>
  );
};
