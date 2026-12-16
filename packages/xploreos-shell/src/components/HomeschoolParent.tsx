import React, { useEffect, useState } from 'react';
import { SUBJECTS, type ChecklistItemDraft, type ChecklistKind, type Subject } from '@xploreos/shared';
import { parentJson } from '../utils/api';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const KINDS: ChecklistKind[] = ['app_goal', 'turn_in', 'offline'];

interface ItemDraft extends ChecklistItemDraft {
  id?: string;
}

interface WorkRow {
  id: string;
  profileId: string;
  title: string;
  subject: string;
  tool: string;
  bodyText: string | null;
  status: string;
  filename: string | null;
}

interface OfflineRow {
  id: string;
  title: string;
  subject: string;
  profile_id?: string;
}

function blankItem(): ItemDraft {
  return { kind: 'offline', title: '', subject: 'reading', coins: 5, tool: 'story-writer', targetCount: 1 };
}

export const HomeschoolParent: React.FC<{ token: string; childId: string }> = ({ token, childId }) => {
  const [weekday, setWeekday] = useState(new Date().getDay());
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [bonus, setBonus] = useState(0);
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [review, setReview] = useState<WorkRow[]>([]);
  const [offline, setOffline] = useState<Array<{ id: string; title: string; subject: string }>>([]);
  const [returnNotes, setReturnNotes] = useState<Record<string, string>>({});
  const [stickers, setStickers] = useState<Record<string, string>>({});

  const loadTemplate = async (nextWeekday = weekday) => {
    const result = await parentJson(token, `/api/kid/parent/homeschool/${childId}/template`, 'GET');
    const days = (result.json.days as Array<{ weekday: number; bonusCoins: number; items: ItemDraft[] }> | undefined) ?? [];
    const match = days.find((row) => row.weekday === nextWeekday);
    setBonus(match?.bonusCoins ?? 0);
    setItems(match?.items?.length ? match.items : []);
  };

  const loadReview = async () => {
    const result = await parentJson(token, `/api/kid/parent/homeschool/review?profileId=${encodeURIComponent(childId)}`, 'GET');
    setReview((result.json.submissions as WorkRow[] | undefined) ?? []);
    setOffline((result.json.offline as OfflineRow[] | undefined) ?? []);
  };

  useEffect(() => {
    void loadTemplate();
    void loadReview();
  }, [token, childId]);

  const saveTemplate = async () => {
    const result = await parentJson(token, `/api/kid/parent/homeschool/${childId}/template`, 'PUT', {
      weekday,
      bonusCoins: bonus,
      items: items.filter((item) => item.title.trim()),
    });
    setNote(result.ok ? 'Weekday list saved.' : result.error ?? 'Could not save the list');
  };

  return (
    <div data-testid="parent-homeschool" style={{ display: 'grid', gap: 12 }}>
      <h3 style={{ marginBottom: 0 }}>Today’s list</h3>
      {note ? <p role="status">{note}</p> : null}
      <label>
        Weekday template
        <select
          aria-label="Weekday"
          value={weekday}
          onChange={(event) => {
            const next = Number(event.target.value);
            setWeekday(next);
            void loadTemplate(next);
          }}
        >
          {WEEKDAYS.map((name, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Bonus coins for the whole list
        <input aria-label="Bonus coins" type="number" min={0} max={60} value={bonus} onChange={(event) => setBonus(Number(event.target.value))} />
      </label>
      {items.map((item, index) => (
        <div key={item.id ?? index} style={{ display: 'grid', gap: 4, borderTop: '1px solid #E2E8F0', paddingTop: 8 }}>
          <input
            aria-label="Item title"
            placeholder="Key Garden 10 min"
            value={item.title}
            onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, title: event.target.value } : row)))}
          />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select
              aria-label="Item type"
              value={item.kind}
              onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, kind: event.target.value as ChecklistKind } : row)))}
            >
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {kind === 'app_goal' ? 'App or game' : kind === 'turn_in' ? 'Make and turn in' : 'Offline'}
                </option>
              ))}
            </select>
            <select
              aria-label="Subject"
              value={item.subject}
              onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, subject: event.target.value as Subject } : row)))}
            >
              {SUBJECTS.map((subject) => (
                <option key={subject} value={subject}>
                  {subject}
                </option>
              ))}
            </select>
            <input
              aria-label="Coins"
              type="number"
              min={0}
              max={25}
              value={item.coins}
              onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, coins: Number(event.target.value) } : row)))}
            />
          </div>
          {item.kind === 'app_goal' ? (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input
                aria-label="App slug"
                placeholder="greenhollow"
                value={item.appSlug ?? ''}
                onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, appSlug: event.target.value } : row)))}
              />
              <input
                aria-label="Skill id"
                placeholder="verse"
                value={item.skillId ?? ''}
                onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, skillId: event.target.value } : row)))}
              />
              <input
                aria-label="Minutes"
                type="number"
                min={0}
                placeholder="Minutes"
                value={item.targetMinutes ?? ''}
                onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, targetMinutes: Number(event.target.value) } : row)))}
              />
              <input
                aria-label="Rounds"
                type="number"
                min={0}
                placeholder="Rounds"
                value={item.targetCount ?? ''}
                onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, targetCount: Number(event.target.value) } : row)))}
              />
            </div>
          ) : null}
          {item.kind === 'turn_in' ? (
            <select
              aria-label="Turn-in tool"
              value={item.tool ?? 'story-writer'}
              onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, tool: event.target.value } : row)))}
            >
              <option value="story-writer">Story Writer</option>
              <option value="paint">Paint</option>
              <option value="postcard">Postcard</option>
            </select>
          ) : null}
          <button type="button" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}>
            Remove
          </button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setItems((prev) => [...prev, blankItem()])}>
          Add item
        </button>
        <button type="button" onClick={() => void saveTemplate()}>
          Save weekday template
        </button>
      </div>
      <label>
        Edit one day
        <input aria-label="Checklist day" type="date" value={day} onChange={(event) => setDay(event.target.value)} />
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() =>
            void parentJson(token, `/api/kid/parent/homeschool/${childId}/day?day=${encodeURIComponent(day)}`, 'GET').then((result) => {
              const checklist = result.json.checklist as { bonusCoins?: number; items?: ItemDraft[]; customized?: boolean } | undefined;
              if (!checklist) {
                setNote(result.error ?? 'Could not load that day');
                return;
              }
              setBonus(checklist.bonusCoins ?? 0);
              setItems(checklist.items ?? []);
              setNote(checklist.customized ? 'This day has its own list.' : 'This day still follows the weekday template.');
            })
          }
        >
          Load this day
        </button>
        <button
          type="button"
          onClick={() =>
            void parentJson(token, `/api/kid/parent/homeschool/${childId}/day`, 'PUT', {
              day,
              bonusCoins: bonus,
              items: items.filter((item) => item.title.trim()),
            }).then((result) => setNote(result.ok ? 'Saved this day only.' : result.error ?? 'Could not save the day'))
          }
        >
          Save this day
        </button>
        <button
          type="button"
          onClick={() =>
            void parentJson(token, `/api/kid/parent/homeschool/${childId}/day/reset`, 'POST', { day }).then((result) =>
              setNote(result.ok ? 'This day follows the template again.' : result.error ?? 'Could not reset the day')
            )
          }
        >
          Use the template
        </button>
      </div>
      <div data-testid="parent-review-queue">
        <h3>Review queue</h3>
        {review.length === 0 && offline.length === 0 ? <p>Nothing is waiting.</p> : null}
        {offline.map((item) => (
          <div key={item.id} style={{ padding: '8px 0', borderTop: '1px solid #E2E8F0' }}>
            <strong>{item.title}</strong> · {item.subject} · waiting for a check
            <div>
              <button type="button" onClick={() => void parentJson(token, `/api/kid/parent/homeschool/items/${item.id}/confirm`, 'POST', { stickerId: stickers[item.id] || '' }).then(() => loadReview())}>
                Confirm
              </button>
            </div>
          </div>
        ))}
        {review.map((item) => (
          <div key={item.id} style={{ padding: '8px 0', borderTop: '1px solid #E2E8F0' }}>
            <strong>{item.title}</strong> · {item.subject} · {item.tool}
            {item.bodyText ? <p style={{ whiteSpace: 'pre-wrap' }}>{item.bodyText}</p> : null}
            <input
              aria-label={`Sticker for ${item.title}`}
              placeholder="sticker id"
              value={stickers[item.id] ?? ''}
              onChange={(event) => setStickers((prev) => ({ ...prev, [item.id]: event.target.value }))}
            />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button type="button" onClick={() => void parentJson(token, `/api/kid/parent/homeschool/work/${item.id}/approve`, 'POST', { stickerId: stickers[item.id] || '' }).then(() => loadReview())}>
                Approve
              </button>
              <input
                aria-label={`Note for ${item.title}`}
                placeholder="Short note"
                value={returnNotes[item.id] ?? ''}
                onChange={(event) => setReturnNotes((prev) => ({ ...prev, [item.id]: event.target.value }))}
              />
              <button
                type="button"
                onClick={() =>
                  void parentJson(token, `/api/kid/parent/homeschool/work/${item.id}/return`, 'POST', { note: returnNotes[item.id] ?? '' }).then((result) => {
                    setNote(result.ok ? 'Sent back.' : result.error ?? 'Could not send that back');
                    void loadReview();
                  })
                }
              >
                Send back
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
