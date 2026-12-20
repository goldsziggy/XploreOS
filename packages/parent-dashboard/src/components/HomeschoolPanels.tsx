import React, { useCallback, useEffect, useState } from 'react';
import {
  SUBJECTS,
  type AppManifest,
  type ChecklistItemDraft,
  type ChecklistKind,
  type Subject,
} from '@xploreos/shared';
import { BookOpenCheck, ClipboardCheck, FileSpreadsheet } from 'lucide-react';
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
  section?: 'all' | 'checklist' | 'review' | 'records';
  onToast: (kind: 'success' | 'error' | 'info', message: string) => void;
}> = ({ profileId, apps, section = 'all', onToast }) => {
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
    const data = await apiRequest<{
      submissions: WorkRow[];
      offline: Array<{ id: string; title: string; subject: string }>;
    }>(`/api/admin/homeschool/review?profileId=${encodeURIComponent(profileId)}`);
    setSubmissions(data.submissions ?? []);
    setOffline(data.offline ?? []);
  }, [profileId]);

  const loadRecords = useCallback(async () => {
    if (!profileId) return;
    const data = await apiRequest<{
      records: { subjects: SubjectRow[]; approvedWork: WorkRow[]; csv: string };
    }>(
      `/api/admin/homeschool/${profileId}/records?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    );
    setSubjects(data.records.subjects ?? []);
    setApproved(data.records.approvedWork ?? []);
    setCsv(data.records.csv ?? '');
  }, [profileId, from, to]);

  useEffect(() => {
    if (section === 'all' || section === 'checklist') {
      void loadTemplate().catch((err: unknown) =>
        onToast('error', err instanceof Error ? err.message : 'Could not load the list')
      );
    }
    if (section === 'all' || section === 'review') {
      void loadReview().catch(() => undefined);
    }
    if (section === 'records') {
      void loadRecords().catch(() => undefined);
    }
  }, [section, loadTemplate, loadReview, loadRecords, onToast]);

  const updateItem = (index: number, patch: Partial<ItemDraft>) => {
    setItems((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const showChecklist = section === 'all' || section === 'checklist';
  const showReview = section === 'all' || section === 'review';
  const showRecords = section === 'all' || section === 'records';

  return (
    <section className="homeschool-panels">
      {/* Daily Checklist Editor */}
      {showChecklist && (
      <article className="panel-card" data-testid="dashboard-checklist">
        <div className="panel-head">
          <div className="panel-title-group">
            <BookOpenCheck size={17} className="panel-icon" />
            <div>
              <h2 className="panel-title">Daily Homeschool Checklist</h2>
              <p className="panel-subtitle">
                Build a weekday template or customize a single day&apos;s plan
              </p>
            </div>
          </div>
        </div>

        <div className="field-grid">
          <label className="field-label">
            Weekday Template
            <select
              aria-label="Weekday template"
              className="field-select"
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
          <label className="field-label">
            Completion Bonus Coins
            <input
              aria-label="Bonus coins"
              className="field-input"
              type="number"
              min={0}
              max={60}
              value={bonus}
              onChange={(event) => setBonus(Number(event.target.value))}
            />
          </label>
        </div>

        <div className="stack-col" style={{ marginTop: 10 }}>
          {items.map((item, index) => (
            <div key={item.id ?? index} className="checklist-editor-row">
              <input
                aria-label="Item title"
                className="field-input field-input-sm"
                value={item.title}
                placeholder="Key Garden 10 min"
                onChange={(event) => updateItem(index, { title: event.target.value })}
              />
              <select
                aria-label="Item type"
                className="field-select field-select-sm"
                value={item.kind}
                onChange={(event) => updateItem(index, { kind: event.target.value as ChecklistKind })}
              >
                <option value="app_goal">App or game goal</option>
                <option value="turn_in">Make and turn in</option>
                <option value="offline">Offline task</option>
              </select>
              <select
                aria-label="Subject"
                className="field-select field-select-sm"
                value={item.subject}
                onChange={(event) => updateItem(index, { subject: event.target.value as Subject })}
              >
                {SUBJECTS.map((subject) => (
                  <option key={subject} value={subject}>
                    {subject}
                  </option>
                ))}
              </select>
              <input
                aria-label="Coin value"
                className="field-input field-input-sm"
                style={{ width: 68 }}
                type="number"
                min={0}
                max={25}
                value={item.coins}
                onChange={(event) => updateItem(index, { coins: Number(event.target.value) })}
              />
              {item.kind === 'app_goal' ? (
                <>
                  <select
                    aria-label="App"
                    className="field-select field-select-sm"
                    value={item.appSlug ?? ''}
                    onChange={(event) => updateItem(index, { appSlug: event.target.value })}
                  >
                    <option value="">App</option>
                    {apps.map((app) => (
                      <option key={app.slug} value={app.slug}>
                        {app.title}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Skill"
                    className="field-input field-input-sm"
                    placeholder="skill or verse"
                    value={item.skillId ?? ''}
                    onChange={(event) => updateItem(index, { skillId: event.target.value })}
                  />
                  <input
                    aria-label="Target minutes"
                    className="field-input field-input-sm"
                    style={{ width: 76 }}
                    type="number"
                    min={0}
                    placeholder="Min"
                    value={item.targetMinutes ?? ''}
                    onChange={(event) => updateItem(index, { targetMinutes: Number(event.target.value) })}
                  />
                  <input
                    aria-label="Target rounds"
                    className="field-input field-input-sm"
                    style={{ width: 76 }}
                    type="number"
                    min={0}
                    placeholder="Rounds"
                    value={item.targetCount ?? ''}
                    onChange={(event) => updateItem(index, { targetCount: Number(event.target.value) })}
                  />
                </>
              ) : null}
              {item.kind === 'turn_in' ? (
                <select
                  aria-label="Tool"
                  className="field-select field-select-sm"
                  value={item.tool ?? 'story-writer'}
                  onChange={(event) => updateItem(index, { tool: event.target.value })}
                >
                  <option value="story-writer">Story Writer</option>
                  <option value="paint">Paint</option>
                  <option value="postcard">Postcard</option>
                </select>
              ) : null}
              <button
                type="button"
                className="btn btn-crimson-ghost btn-xs"
                onClick={() => setItems((prev) => prev.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
          ))}
        </div>

        <div className="extend-row" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={() =>
              setItems((prev) => [
                ...prev,
                { kind: 'app_goal', title: '', subject: 'math', coins: 5, targetCount: 1 },
              ])
            }
          >
            Add item
          </button>
          <button
            type="button"
            className="btn btn-emerald btn-xs"
            onClick={() =>
              void apiRequest(`/api/admin/homeschool/${profileId}/template`, {
                method: 'PUT',
                body: JSON.stringify({
                  weekday,
                  bonusCoins: bonus,
                  items: items.filter((item) => item.title.trim()),
                }),
              })
                .then(() => onToast('success', 'Weekday template saved'))
                .catch((err: unknown) =>
                  onToast('error', err instanceof Error ? err.message : 'Could not save')
                )
            }
          >
            Save weekday template
          </button>
        </div>

        <div className="sub-panel" style={{ marginTop: 12 }}>
          <div className="extend-row">
            <label className="inline-select-label">
              Single day
              <input
                aria-label="Checklist date"
                className="field-input field-input-sm"
                type="date"
                value={day}
                onChange={(event) => setDay(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() =>
                void apiRequest<{
                  checklist: { bonusCoins: number; items: ItemDraft[]; customized: boolean };
                }>(`/api/admin/homeschool/${profileId}/day?day=${encodeURIComponent(day)}`).then(
                  (data) => {
                    setBonus(data.checklist.bonusCoins);
                    setItems(data.checklist.items);
                    onToast(
                      'info',
                      data.checklist.customized
                        ? 'Loaded this day’s custom list'
                        : 'Loaded the weekday template for this day'
                    );
                  }
                )
              }
            >
              Load day
            </button>
            <button
              type="button"
              className="btn btn-amber btn-xs"
              onClick={() =>
                void apiRequest(`/api/admin/homeschool/${profileId}/day`, {
                  method: 'PUT',
                  body: JSON.stringify({
                    day,
                    bonusCoins: bonus,
                    items: items.filter((item) => item.title.trim()),
                  }),
                })
                  .then(() => onToast('success', 'Saved this day'))
                  .catch((err: unknown) =>
                    onToast('error', err instanceof Error ? err.message : 'Could not save the day')
                  )
              }
            >
              Save this day only
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() =>
                void apiRequest(`/api/admin/homeschool/${profileId}/day/reset`, {
                  method: 'POST',
                  body: JSON.stringify({ day }),
                })
                  .then(() => onToast('success', 'This day uses the template again'))
                  .catch((err: unknown) =>
                    onToast('error', err instanceof Error ? err.message : 'Could not reset')
                  )
              }
            >
              Reset to template
            </button>
          </div>
        </div>
      </article>
      )}

      {/* Review Queue + Homeschool Records */}
      {(showReview || showRecords) && (
      <div className={showReview && showRecords ? 'bento-two-col' : 'stack-col'}>
        {showReview && (
        <article className="panel-card" data-testid="dashboard-review-queue">
          <div className="panel-head">
            <div className="panel-title-group">
              <ClipboardCheck size={17} className="panel-icon" />
              <div>
                <h2 className="panel-title">Work Review Queue</h2>
                <p className="panel-subtitle">Confirm offline tasks and approve submitted creations</p>
              </div>
            </div>
            <span
              className={`pill-badge ${
                offline.length + submissions.length > 0 ? 'pill-amber' : 'pill-emerald'
              }`}
            >
              {offline.length + submissions.length} waiting
            </span>
          </div>

          {offline.length === 0 && submissions.length === 0 ? (
            <div className="empty-state">Nothing is waiting for review.</div>
          ) : (
            <div className="stack-col">
              {offline.map((item) => (
                <div key={item.id} className="review-row">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row-primary-text">{item.title}</div>
                    <div className="row-secondary-text">{item.subject} · child marked done</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-emerald btn-xs"
                    onClick={() =>
                      void apiRequest(`/api/admin/homeschool/items/${item.id}/confirm`, {
                        method: 'POST',
                        body: JSON.stringify({ stickerId: stickers[item.id] || '' }),
                      }).then(() => loadReview())
                    }
                  >
                    Confirm
                  </button>
                </div>
              ))}

              {submissions.map((item) => (
                <div key={item.id} className="review-row review-row-stacked">
                  <div className="sub-panel-header" style={{ marginBottom: 6 }}>
                    <div>
                      <div className="row-primary-text">{item.title}</div>
                      <div className="row-secondary-text">
                        {item.subject} · {item.tool}
                        {item.filename ? ` · ${item.filename}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() =>
                        void apiRequest<{ work: WorkRow; imageDataUrl: string | null }>(
                          `/api/admin/homeschool/work/${item.id}`
                        ).then((data) =>
                          setPreview({
                            title: data.work.title,
                            body: data.work.bodyText ?? '',
                            image: data.imageDataUrl,
                          })
                        )
                      }
                    >
                      View work
                    </button>
                  </div>

                  <div className="inline-form-row">
                    <input
                      aria-label={`Sticker for ${item.title}`}
                      className="field-input field-input-sm"
                      placeholder="Optional sticker"
                      value={stickers[item.id] ?? ''}
                      onChange={(event) =>
                        setStickers((prev) => ({ ...prev, [item.id]: event.target.value }))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-emerald btn-xs"
                      onClick={() =>
                        void apiRequest(`/api/admin/homeschool/work/${item.id}/approve`, {
                          method: 'POST',
                          body: JSON.stringify({ stickerId: stickers[item.id] || '' }),
                        })
                          .then(() => {
                            onToast('success', `Approved ${item.title}`);
                            return loadReview();
                          })
                          .catch((err: unknown) =>
                            onToast('error', err instanceof Error ? err.message : 'Could not approve')
                          )
                      }
                    >
                      Approve
                    </button>
                  </div>

                  <div className="inline-form-row" style={{ marginTop: 6 }}>
                    <input
                      aria-label={`Note for ${item.title}`}
                      className="field-input field-input-sm"
                      placeholder="Note to explorer"
                      value={notes[item.id] ?? ''}
                      onChange={(event) =>
                        setNotes((prev) => ({ ...prev, [item.id]: event.target.value }))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-secondary btn-xs"
                      onClick={() =>
                        void apiRequest(`/api/admin/homeschool/work/${item.id}/return`, {
                          method: 'POST',
                          body: JSON.stringify({ note: notes[item.id] ?? '' }),
                        })
                          .then(() => {
                            onToast('info', 'Sent back with a note');
                            return loadReview();
                          })
                          .catch((err: unknown) =>
                            onToast('error', err instanceof Error ? err.message : 'Could not send back')
                          )
                      }
                    >
                      Send back
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {preview ? (
            <div className="review-preview" data-testid="review-preview">
              <strong>{preview.title}</strong>
              {preview.image ? <img src={preview.image} alt={preview.title} /> : null}
              {preview.body ? <pre>{preview.body}</pre> : null}
            </div>
          ) : null}
        </article>
        )}

        {showRecords && (
        <article className="panel-card" id="homeschool-records" data-testid="dashboard-records">
          <div className="panel-head">
            <div className="panel-title-group">
              <FileSpreadsheet size={17} className="panel-icon" />
              <div>
                <h2 className="panel-title">Homeschool Records</h2>
                <p className="panel-subtitle">Subject hours, approved portfolio &amp; CSV export</p>
              </div>
            </div>
          </div>

          <div className="extend-row" style={{ marginBottom: 12 }}>
            <label className="inline-select-label">
              From
              <input
                aria-label="Records from"
                className="field-input field-input-sm"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </label>
            <label className="inline-select-label">
              To
              <input
                aria-label="Records to"
                className="field-input field-input-sm"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn btn-emerald btn-xs"
              onClick={() =>
                void loadRecords().catch((err: unknown) =>
                  onToast('error', err instanceof Error ? err.message : 'Could not load records')
                )
              }
            >
              Show records
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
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
              className="btn btn-ghost btn-xs"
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
                <th>Checklist</th>
                <th>Rounds</th>
                <th>Approved</th>
              </tr>
            </thead>
            <tbody>
              {subjects.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted-text">
                    Choose a date range and click Show records.
                  </td>
                </tr>
              ) : null}
              {subjects.map((row) => (
                <tr key={row.subject}>
                  <td>{row.subject}</td>
                  <td className="mono-value">{row.minutes.toFixed(1)}</td>
                  <td className="mono-value">{row.checklistItems}</td>
                  <td className="mono-value">{row.gameRounds}</td>
                  <td className="mono-value">{row.approvedWork}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="sub-panel" style={{ marginTop: 12 }}>
            <div className="inset-metric-label" style={{ marginBottom: 6 }}>
              APPROVED WORK
            </div>
            <ul className="plain-list">
              {approved.length === 0 ? (
                <li className="muted-text">No approved work in this range.</li>
              ) : null}
              {approved.map((item) => (
                <li key={item.id}>
                  <span className="mono-muted">{item.day}</span> · <strong>{item.subject}</strong> ·{' '}
                  {item.title}
                  {item.coinsAwarded ? (
                    <span className="text-amber"> · +{item.coinsAwarded} coins</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        </article>
        )}
      </div>
      )}
    </section>
  );
};
