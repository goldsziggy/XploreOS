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

const controlStyle: React.CSSProperties = {
  minHeight: 40,
  padding: '8px 11px',
  borderRadius: 11,
  border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14))',
  background: 'var(--xplore-surface-input, #171E2B)',
  color: 'var(--xplore-text-primary, #F3F4F6)',
  fontSize: 13,
  fontFamily: 'inherit',
};

const subCardStyle: React.CSSProperties = {
  display: 'grid',
  gap: 10,
  padding: 14,
  borderRadius: 14,
  background: 'var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534))',
  border: 'var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255, 255, 255, 0.11)))',
};

const boxedBtnStyle: React.CSSProperties = {
  minHeight: 40,
  padding: '8px 14px',
  borderRadius: 11,
};

const labelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 5,
  fontSize: 12.5,
  fontWeight: 600,
  color: 'var(--xplore-text-secondary, #D1D5DB)',
};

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
    <div
      data-testid="parent-homeschool"
      style={{ display: 'grid', gap: 14, color: 'var(--xplore-text-primary, #F3F4F6)' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Today’s list</h3>
          <p style={{ margin: '2px 0 0', fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
            Configure weekday homeschool templates or customize a single date.
          </p>
        </div>
      </div>

      {note ? (
        <p
          role="status"
          style={{
            margin: 0,
            padding: '9px 12px',
            borderRadius: 10,
            background: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.36)',
            color: 'var(--xplore-semantic-ok, #10B981)',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {note}
        </p>
      ) : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
        <label style={labelStyle}>
          Weekday template
          <select
            aria-label="Weekday"
            value={weekday}
            style={controlStyle}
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
        <label style={labelStyle}>
          Bonus coins for the whole list
          <input
            aria-label="Bonus coins"
            type="number"
            min={0}
            max={60}
            value={bonus}
            style={controlStyle}
            onChange={(event) => setBonus(Number(event.target.value))}
          />
        </label>
      </div>

      {items.length > 0 ? (
        <div style={{ display: 'grid', gap: 8 }}>
          {items.map((item, index) => (
            <div key={item.id ?? index} style={subCardStyle}>
              <input
                aria-label="Item title"
                placeholder="Key Garden 10 min"
                value={item.title}
                style={{ ...controlStyle, width: '100%' }}
                onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, title: event.target.value } : row)))}
              />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <select
                  aria-label="Item type"
                  value={item.kind}
                  style={controlStyle}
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
                  style={controlStyle}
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
                  style={{ ...controlStyle, width: 78 }}
                  onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, coins: Number(event.target.value) } : row)))}
                />
                <button
                  type="button"
                  className="xploreos-pill-btn xploreos-pill-danger"
                  style={{ ...boxedBtnStyle, marginLeft: 'auto', fontSize: 12.5 }}
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
                >
                  Remove
                </button>
              </div>
              {item.kind === 'app_goal' ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 6 }}>
                  <input
                    aria-label="App slug"
                    placeholder="greenhollow"
                    value={item.appSlug ?? ''}
                    style={controlStyle}
                    onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, appSlug: event.target.value } : row)))}
                  />
                  <input
                    aria-label="Skill id"
                    placeholder="verse"
                    value={item.skillId ?? ''}
                    style={controlStyle}
                    onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, skillId: event.target.value } : row)))}
                  />
                  <input
                    aria-label="Minutes"
                    type="number"
                    min={0}
                    placeholder="Minutes"
                    value={item.targetMinutes ?? ''}
                    style={controlStyle}
                    onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, targetMinutes: Number(event.target.value) } : row)))}
                  />
                  <input
                    aria-label="Rounds"
                    type="number"
                    min={0}
                    placeholder="Rounds"
                    value={item.targetCount ?? ''}
                    style={controlStyle}
                    onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, targetCount: Number(event.target.value) } : row)))}
                  />
                </div>
              ) : null}
              {item.kind === 'turn_in' ? (
                <select
                  aria-label="Turn-in tool"
                  value={item.tool ?? 'story-writer'}
                  style={controlStyle}
                  onChange={(event) => setItems((prev) => prev.map((row, i) => (i === index ? { ...row, tool: event.target.value } : row)))}
                >
                  <option value="story-writer">Story Writer</option>
                  <option value="paint">Paint</option>
                  <option value="postcard">Postcard</option>
                </select>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 12,
            border: '1px dashed var(--xplore-border-hairline, rgba(255, 255, 255, 0.14))',
            color: 'var(--xplore-text-muted, #9CA3AF)',
            fontSize: 13,
          }}
        >
          No tasks in {WEEKDAYS[weekday]}’s template yet. Click “Add item” to build one.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="xploreos-pill-btn" style={boxedBtnStyle} onClick={() => setItems((prev) => [...prev, blankItem()])}>
          Add item
        </button>
        <button type="button" className="xploreos-pill-btn xploreos-pill-green" style={boxedBtnStyle} onClick={() => void saveTemplate()}>
          Save weekday template
        </button>
      </div>

      <div
        style={{
          ...subCardStyle,
          marginTop: 4,
          background: 'var(--xplore-surface-elevated, #151B26)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
          <label style={labelStyle}>
            Edit one day
            <input
              aria-label="Checklist day"
              type="date"
              value={day}
              style={controlStyle}
              onChange={(event) => setDay(event.target.value)}
            />
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="xploreos-pill-btn"
              style={boxedBtnStyle}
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
              className="xploreos-pill-btn xploreos-pill-blue"
              style={boxedBtnStyle}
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
              className="xploreos-pill-btn"
              style={boxedBtnStyle}
              onClick={() =>
                void parentJson(token, `/api/kid/parent/homeschool/${childId}/day/reset`, 'POST', { day }).then((result) =>
                  setNote(result.ok ? 'This day follows the template again.' : result.error ?? 'Could not reset the day')
                )
              }
            >
              Use the template
            </button>
          </div>
        </div>
      </div>

      <div data-testid="parent-review-queue" style={{ display: 'grid', gap: 10, paddingTop: 4 }}>
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
          Review queue{review.length + offline.length > 0 ? ` (${review.length + offline.length})` : ''}
        </h3>
        {review.length === 0 && offline.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Nothing is waiting.</p>
        ) : null}
        {offline.map((item) => (
          <div key={item.id} style={subCardStyle}>
            <div style={{ fontSize: 13.5 }}>
              <strong>{item.title}</strong> · <span style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>{item.subject} · waiting for a check</span>
            </div>
            <div>
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-green"
                style={boxedBtnStyle}
                onClick={() =>
                  void parentJson(token, `/api/kid/parent/homeschool/items/${item.id}/confirm`, 'POST', {
                    stickerId: stickers[item.id] || '',
                  }).then(() => loadReview())
                }
              >
                Confirm
              </button>
            </div>
          </div>
        ))}
        {review.map((item) => (
          <div key={item.id} style={subCardStyle}>
            <div style={{ fontSize: 13.5 }}>
              <strong>{item.title}</strong> · <span style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>{item.subject} · {item.tool}</span>
            </div>
            {item.bodyText ? (
              <p
                style={{
                  margin: 0,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--xplore-surface-input, #171E2B)',
                  whiteSpace: 'pre-wrap',
                  fontSize: 13,
                }}
              >
                {item.bodyText}
              </p>
            ) : null}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                aria-label={`Sticker for ${item.title}`}
                placeholder="sticker id"
                value={stickers[item.id] ?? ''}
                style={{ ...controlStyle, width: 130 }}
                onChange={(event) => setStickers((prev) => ({ ...prev, [item.id]: event.target.value }))}
              />
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-green"
                style={boxedBtnStyle}
                onClick={() =>
                  void parentJson(token, `/api/kid/parent/homeschool/work/${item.id}/approve`, 'POST', {
                    stickerId: stickers[item.id] || '',
                  }).then(() => loadReview())
                }
              >
                Approve
              </button>
              <input
                aria-label={`Note for ${item.title}`}
                placeholder="Short note"
                value={returnNotes[item.id] ?? ''}
                style={{ ...controlStyle, flex: 1, minWidth: 140 }}
                onChange={(event) => setReturnNotes((prev) => ({ ...prev, [item.id]: event.target.value }))}
              />
              <button
                type="button"
                className="xploreos-pill-btn xploreos-pill-amber"
                style={boxedBtnStyle}
                onClick={() =>
                  void parentJson(token, `/api/kid/parent/homeschool/work/${item.id}/return`, 'POST', {
                    note: returnNotes[item.id] ?? '',
                  }).then((result) => {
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
