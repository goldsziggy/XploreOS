import React, { useCallback, useEffect, useState } from 'react';
import { SUBJECTS, type AppManifest, type ChecklistItemDraft, type ChecklistKind, type Subject } from '@xploreos/shared';
import { apiRequest } from '../api';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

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
  filename: string | null;
  folder: string | null;
  status: string;
  day: string;
  coinsAwarded: number;
}

interface SubjectRow {
  subject: string;
  minutes: number;
  checklistItems: number;
  gameRounds: number;
  approvedWork: number;
}

function todayKey(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${date}`;
}

function daysAgo(days: number): string {
  const now = new Date();
  now.setDate(now.getDate() - days);
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${date}`;
}

export const HomeschoolPanels: React.FC<{
  profileId: string;
  apps: AppManifest[];
  onToast: (kind: 'success' | 'error' | 'info', message: string) => void;
}> = ({ profileId, apps, onToast }) => {
  const [weekday, setWeekday] = useState(new Date().getDay());
  const [day, setDay] = useState(todayKey());
  const [bonus, setBonus] = useState(0);
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [submissions, setSubmissions] = useState<WorkRow[]>([]);
  const [offline, setOffline] = useState<Array<{ id: string; title: string; subject: string }>>([]);
  const [preview, setPreview] = useState<{ title: string; body: string; image: string | null } | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [stickers, setStickers] = useState<Record<string, string>>({});
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(todayKey());
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [approved, setApproved] = useState<WorkRow[]>([]);
  const [csv, setCsv] = useState('');

  const loadTemplate = useCallback(
    async (nextWeekday = weekday) => {
      if (!profileId) return;
      const data = await apiRequest<{ days: Array<{ weekday: number; bonusCoins: number; items: ItemDraft[] }> }>(
        `/api/admin/homeschool/${profileId}/template`
      );
      const match = data.days.find((row) => row.weekday === nextWeekday);
      setBonus(match?.bonusCoins ?? 0);
      setItems(match?.items ?? []);
    },
    [profileId, weekday]
  );

  const loadReview = useCallback(async () => {
    if (!profileId) return;
    const data = await apiRequest<{ submissions: WorkRow[]; offline: Array<{ id: string; title: string; subject: string }> }>(
      `/api/admin/homeschool/review?profileId=${encodeURIComponent(profileId)}`
    );
    setSubmissions(data.submissions ?? []);
    setOffline(data.offline ?? []);
  }, [profileId]);

  const loadRecords = useCallback(async () => {
    if (!profileId) return;
    const data = await apiRequest<{ records: { subjects: SubjectRow[]; approvedWork: WorkRow[]; csv: string } }>(
      `/api/admin/homeschool/${profileId}/records?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    );
    setSubjects(data.records.subjects ?? []);
    setApproved(data.records.approvedWork ?? []);
    setCsv(data.records.csv ?? '');
  }, [profileId, from, to]);

  useEffect(() => {
    void loadTemplate().catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not load the list'));
    void loadReview().catch(() => undefined);
  }, [loadTemplate, loadReview, onToast]);

  const updateItem = (index: number, patch: Partial<ItemDraft>) => {
    setItems((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  return (
    <section className="homeschool-panels">
      <article className="control-card" data-testid="dashboard-checklist">
        <div className="card-plaque">Daily checklist</div>
        <p>Build a weekday template, then change a single day when the plan is different.</p>
        <label>
          Weekday
          <select
            aria-label="Weekday template"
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
          Bonus coins for finishing the list
          <input aria-label="Bonus coins" type="number" min={0} max={60} value={bonus} onChange={(event) => setBonus(Number(event.target.value))} />
        </label>
        {items.map((item, index) => (
          <div key={item.id ?? index} className="checklist-editor-row">
            <input aria-label="Item title" value={item.title} placeholder="Key Garden 10 min" onChange={(event) => updateItem(index, { title: event.target.value })} />
            <select aria-label="Item type" value={item.kind} onChange={(event) => updateItem(index, { kind: event.target.value as ChecklistKind })}>
              <option value="app_goal">App or game goal</option>
              <option value="turn_in">Make and turn in</option>
              <option value="offline">Offline task</option>
            </select>
            <select aria-label="Subject" value={item.subject} onChange={(event) => updateItem(index, { subject: event.target.value as Subject })}>
              {SUBJECTS.map((subject) => (
                <option key={subject} value={subject}>
                  {subject}
                </option>
              ))}
            </select>
            <input aria-label="Coin value" type="number" min={0} max={25} value={item.coins} onChange={(event) => updateItem(index, { coins: Number(event.target.value) })} />
            {item.kind === 'app_goal' ? (
              <>
                <select aria-label="App" value={item.appSlug ?? ''} onChange={(event) => updateItem(index, { appSlug: event.target.value })}>
                  <option value="">App</option>
                  {apps.map((app) => (
                    <option key={app.slug} value={app.slug}>
                      {app.title}
                    </option>
                  ))}
                </select>
                <input aria-label="Skill" placeholder="skill, or verse" value={item.skillId ?? ''} onChange={(event) => updateItem(index, { skillId: event.target.value })} />
                <input aria-label="Target minutes" type="number" min={0} placeholder="Minutes" value={item.targetMinutes ?? ''} onChange={(event) => updateItem(index, { targetMinutes: Number(event.target.value) })} />
                <input aria-label="Target rounds" type="number" min={0} placeholder="Rounds" value={item.targetCount ?? ''} onChange={(event) => updateItem(index, { targetCount: Number(event.target.value) })} />
              </>
            ) : null}
            {item.kind === 'turn_in' ? (
              <select aria-label="Tool" value={item.tool ?? 'story-writer'} onChange={(event) => updateItem(index, { tool: event.target.value })}>
                <option value="story-writer">Story Writer</option>
                <option value="paint">Paint</option>
                <option value="postcard">Postcard</option>
              </select>
            ) : null}
            <button type="button" className="btn btn-sm" onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}>
              Remove
            </button>
          </div>
        ))}
        <div className="extend-row">
          <button type="button" className="btn btn-sm" onClick={() => setItems((prev) => [...prev, { kind: 'app_goal', title: '', subject: 'math', coins: 5, targetCount: 1 }])}>
            Add item
          </button>
          <button
            type="button"
            className="btn btn-gold btn-sm"
            onClick={() =>
              void apiRequest(`/api/admin/homeschool/${profileId}/template`, {
                method: 'PUT',
                body: JSON.stringify({ weekday, bonusCoins: bonus, items: items.filter((item) => item.title.trim()) }),
              })
                .then(() => onToast('success', 'Weekday template saved'))
                .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not save'))
            }
          >
            Save weekday template
          </button>
        </div>
        <label>
          One day
          <input aria-label="Checklist date" type="date" value={day} onChange={(event) => setDay(event.target.value)} />
        </label>
        <div className="extend-row">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              void apiRequest<{ checklist: { bonusCoins: number; items: ItemDraft[]; customized: boolean } }>(
                `/api/admin/homeschool/${profileId}/day?day=${encodeURIComponent(day)}`
              ).then((data) => {
                setBonus(data.checklist.bonusCoins);
                setItems(data.checklist.items);
                onToast('info', data.checklist.customized ? 'Loaded this day’s own list' : 'Loaded the weekday template for this day');
              })
            }
          >
            Load day
          </button>
          <button
            type="button"
            className="btn btn-gold btn-sm"
            onClick={() =>
              void apiRequest(`/api/admin/homeschool/${profileId}/day`, {
                method: 'PUT',
                body: JSON.stringify({ day, bonusCoins: bonus, items: items.filter((item) => item.title.trim()) }),
              })
                .then(() => onToast('success', 'Saved this day'))
                .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not save the day'))
            }
          >
            Save this day only
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              void apiRequest(`/api/admin/homeschool/${profileId}/day/reset`, { method: 'POST', body: JSON.stringify({ day }) })
                .then(() => onToast('success', 'This day uses the template again'))
                .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not reset'))
            }
          >
            Reset to template
          </button>
        </div>
      </article>

      <article className="control-card" data-testid="dashboard-review-queue">
        <div className="card-plaque">Review queue</div>
        {offline.length === 0 && submissions.length === 0 ? <p>Nothing is waiting for a grown-up.</p> : null}
        {offline.map((item) => (
          <div key={item.id} className="review-row">
            <strong>{item.title}</strong>
            <span>{item.subject} · child said “I did it”</span>
            <button type="button" className="btn btn-gold btn-sm" onClick={() => void apiRequest(`/api/admin/homeschool/items/${item.id}/confirm`, { method: 'POST', body: JSON.stringify({ stickerId: stickers[item.id] || '' }) }).then(() => loadReview())}>
              Confirm
            </button>
          </div>
        ))}
        {submissions.map((item) => (
          <div key={item.id} className="review-row">
            <strong>{item.title}</strong>
            <span>
              {item.subject} · {item.tool}
              {item.filename ? ` · ${item.filename}` : ''}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                void apiRequest<{ work: WorkRow; imageDataUrl: string | null }>(`/api/admin/homeschool/work/${item.id}`).then((data) =>
                  setPreview({ title: data.work.title, body: data.work.bodyText ?? '', image: data.imageDataUrl })
                )
              }
            >
              View work
            </button>
            <input aria-label={`Sticker for ${item.title}`} placeholder="Optional sticker" value={stickers[item.id] ?? ''} onChange={(event) => setStickers((prev) => ({ ...prev, [item.id]: event.target.value }))} />
            <button
              type="button"
              className="btn btn-gold btn-sm"
              onClick={() =>
                void apiRequest(`/api/admin/homeschool/work/${item.id}/approve`, {
                  method: 'POST',
                  body: JSON.stringify({ stickerId: stickers[item.id] || '' }),
                })
                  .then(() => {
                    onToast('success', `Approved ${item.title}`);
                    return loadReview();
                  })
                  .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not approve'))
              }
            >
              Approve
            </button>
            <input aria-label={`Note for ${item.title}`} placeholder="Note to the explorer" value={notes[item.id] ?? ''} onChange={(event) => setNotes((prev) => ({ ...prev, [item.id]: event.target.value }))} />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                void apiRequest(`/api/admin/homeschool/work/${item.id}/return`, {
                  method: 'POST',
                  body: JSON.stringify({ note: notes[item.id] ?? '' }),
                })
                  .then(() => {
                    onToast('info', 'Sent back with a note');
                    return loadReview();
                  })
                  .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not send that back'))
              }
            >
              Send back
            </button>
          </div>
        ))}
        {preview ? (
          <div className="review-preview" data-testid="review-preview">
            <strong>{preview.title}</strong>
            {preview.image ? <img src={preview.image} alt={preview.title} /> : null}
            {preview.body ? <pre>{preview.body}</pre> : null}
          </div>
        ) : null}
      </article>

      <article className="control-card" id="homeschool-records" data-testid="dashboard-records">
        <div className="card-plaque">Homeschool records</div>
        <div className="extend-row">
          <label>
            From
            <input aria-label="Records from" type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </label>
          <label>
            To
            <input aria-label="Records to" type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </label>
          <button type="button" className="btn btn-gold btn-sm" onClick={() => void loadRecords().catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not load records'))}>
            Show records
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = `xploreos-records-${profileId}.csv`;
              link.click();
              URL.revokeObjectURL(url);
            }}
            disabled={!csv}
          >
            Export CSV
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              document.body.classList.add('printing-records');
              window.print();
              document.body.classList.remove('printing-records');
            }}
          >
            Print
          </button>
        </div>
        <table className="records-table">
          <thead>
            <tr>
              <th>Subject</th>
              <th>Minutes</th>
              <th>Checklist items</th>
              <th>Game rounds</th>
              <th>Approved work</th>
            </tr>
          </thead>
          <tbody>
            {subjects.length === 0 ? (
              <tr>
                <td colSpan={5}>Choose a date range to see time and work by subject.</td>
              </tr>
            ) : null}
            {subjects.map((row) => (
              <tr key={row.subject}>
                <td>{row.subject}</td>
                <td>{row.minutes.toFixed(1)}</td>
                <td>{row.checklistItems}</td>
                <td>{row.gameRounds}</td>
                <td>{row.approvedWork}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3>Approved work</h3>
        <ul>
          {approved.length === 0 ? <li>No approved work in this range.</li> : null}
          {approved.map((item) => (
            <li key={item.id}>
              {item.day} · {item.subject} · {item.title}
              {item.coinsAwarded ? ` · ${item.coinsAwarded} coins` : ''}
            </li>
          ))}
        </ul>
      </article>
    </section>
  );
};
