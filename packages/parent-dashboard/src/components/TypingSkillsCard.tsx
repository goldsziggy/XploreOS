import React, { useCallback, useEffect, useState } from 'react';
import { Keyboard } from 'lucide-react';
import { apiRequest } from '../api';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';

const GUIDES = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'] as const;
const STAGES = ['K0', 'K1', 'K2', 'K3', 'K4', 'W1', 'W2', 'W3', 'W4', 'W5', 'S1', 'S2', 'S3', 'S4', 'S5'];

interface KeyStat {
  key: string;
  attempts: number;
  errorRate: number;
  medianMs: number;
  shade: 'new' | 'learning' | 'solid';
}

interface VerseRow {
  id: string;
  reference: string;
  translationLabel: string;
  text: string;
  assignedProfileIds: string[];
}

interface RecitalRow {
  id: string;
  profileId: string;
  reference: string;
  text: string;
  status: string;
}

interface Report {
  keys: KeyStat[];
  accuracyByDay: Array<{ day: string; game: string; accuracy: number }>;
  hardKeys: Array<{ key: string; errorRate: number; suggestion: string }>;
  stage: { id: string; gate: string; nextStep: string };
  minutesBySubject: Record<string, number>;
  showWpm: string;
  startStage: string;
  guideId: string;
  grades: Record<string, string>;
}

export const TypingSkillsCard: React.FC<{
  profileId: string;
  onToast: (kind: 'success' | 'error' | 'info', message: string) => void;
}> = ({ profileId, onToast }) => {
  const [report, setReport] = useState<Report | null>(null);
  const [verses, setVerses] = useState<VerseRow[]>([]);
  const [recitals, setRecitals] = useState<RecitalRow[]>([]);
  const [reference, setReference] = useState('');
  const [translationLabel, setTranslationLabel] = useState('');
  const [text, setText] = useState('');

  const reload = useCallback(async () => {
    if (!profileId) return;
    const skills = await apiRequest<{ report: Report }>(
      `/api/admin/skills/${encodeURIComponent(profileId)}`
    );
    const verseRes = await apiRequest<{ verses: VerseRow[] }>('/api/admin/verses');
    const recitalRes = await apiRequest<{ recitals: RecitalRow[] }>(
      `/api/admin/recitals?profileId=${encodeURIComponent(profileId)}`
    );
    setReport(skills.report);
    setVerses(verseRes.verses ?? []);
    setRecitals(
      (recitalRes.recitals ?? []).filter(
        (item) => item.status === 'pending' || item.profileId === profileId
      )
    );
  }, [profileId]);

  useEffect(() => {
    void reload().catch((err: unknown) =>
      onToast('error', err instanceof Error ? err.message : 'Could not load skills')
    );
  }, [reload, onToast]);

  const saveLearning = async (patch: Record<string, unknown>) => {
    await apiRequest(`/api/admin/learning/${encodeURIComponent(profileId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    await reload();
  };

  return (
    <section className="panel-card" data-testid="typing-skills-card">
      <div className="panel-head">
        <div className="panel-title-group">
          <Keyboard size={17} className="panel-icon" />
          <div>
            <h2 className="panel-title">Typing Telemetry, Guide &amp; Memory Verses</h2>
            <p className="panel-subtitle">
              {report
                ? `${report.stage.id} · ${report.stage.gate}. ${report.stage.nextStep}`
                : 'Loading explorer skill telemetry…'}
            </p>
          </div>
        </div>
      </div>

      <div className="bento-two-col">
        {/* LEFT: Key Heat Map + Stage + Guide */}
        <div className="stack-col">
          <div className="sub-panel">
            <div className="inset-metric-label" style={{ marginBottom: 8 }}>
              KEY HEAT MAP
            </div>
            <div className="key-heatmap" aria-label="Key heat map">
              {(report?.keys ?? []).map((key) => (
                <span
                  key={key.key}
                  className={`keycap-tile shade-${key.shade}`}
                  title={`${key.key}: ${Math.round(key.errorRate * 100)}% misses, ${key.medianMs} ms`}
                >
                  {key.key}
                </span>
              ))}
              {(report?.keys ?? []).length === 0 ? (
                <span className="muted-text" style={{ fontSize: '0.8rem' }}>
                  No keys recorded yet. A typing round will populate this map.
                </span>
              ) : null}
            </div>

            <div className="field-grid" style={{ marginTop: 12 }}>
              <div className="inset-metric-box">
                <div className="inset-metric-label">HARD KEYS</div>
                <ul className="plain-list">
                  {(report?.hardKeys ?? []).length === 0 ? (
                    <li className="muted-text">None this week.</li>
                  ) : null}
                  {(report?.hardKeys ?? []).map((key) => (
                    <li key={key.key}>
                      <strong className="text-amber">{key.key}</strong>: {key.suggestion}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="inset-metric-box">
                <div className="inset-metric-label">ACCURACY (14 DAYS)</div>
                <ul className="plain-list">
                  {(report?.accuracyByDay ?? []).length === 0 ? (
                    <li className="muted-text">No rounds yet.</li>
                  ) : null}
                  {(report?.accuracyByDay ?? []).slice(-6).map((row) => (
                    <li key={`${row.day}-${row.game}`}>
                      <span className="mono-muted">{row.day}</span> {row.game}:{' '}
                      <strong className="text-emerald">{Math.round(row.accuracy * 100)}%</strong>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mono-muted" style={{ marginTop: 10 }}>
              Minutes:{' '}
              {Object.entries(report?.minutesBySubject ?? {})
                .map(([subject, minutes]) => `${subject} ${minutes.toFixed(1)}m`)
                .join(' · ') || 'No practice yet.'}
            </div>
          </div>

          <div className="sub-panel">
            <div className="field-grid" style={{ marginBottom: 12 }}>
              <label className="field-label">
                Start Stage
                <select
                  className="field-select"
                  value={report?.startStage ?? 'K0'}
                  onChange={(event) => void saveLearning({ startStage: event.target.value })}
                >
                  {STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field-label">
                WPM Speed Display
                <select
                  className="field-select"
                  value={report?.showWpm ?? 'off'}
                  onChange={(event) => void saveLearning({ showWpm: event.target.value })}
                >
                  <option value="off">Hidden</option>
                  <option value="best">Personal best after stage</option>
                  <option value="live">Live</option>
                </select>
              </label>
            </div>

            <div className="inset-metric-label" style={{ marginBottom: 8 }}>
              LEARNING GUIDE
            </div>
            <div className="guide-picker-row">
              {GUIDES.map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`guide-choice ${report?.guideId === id ? 'selected' : ''}`}
                  onClick={() => void saveLearning({ guideId: id })}
                >
                  <GuideSpriteAvatar
                    guideId={id}
                    size={56}
                    radius={12}
                    animation={report?.guideId === id ? 'cheer' : 'idle'}
                    waveOnHover
                    alt={id}
                  />
                  <span>{id}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT: Verse Editor & Say-It Approvals */}
        <div className="stack-col">
          <form
            className="sub-panel stack-col"
            data-testid="verse-editor"
            onSubmit={(event) => {
              event.preventDefault();
              void apiRequest('/api/admin/verses', {
                method: 'POST',
                body: JSON.stringify({ reference, translationLabel, text }),
              })
                .then(async (created) => {
                  const id = (created as { verse?: { id: string } }).verse?.id;
                  if (id) {
                    await apiRequest(`/api/admin/verses/${id}/assign`, {
                      method: 'PUT',
                      body: JSON.stringify({ profileId, assigned: true }),
                    });
                  }
                  setReference('');
                  setTranslationLabel('');
                  setText('');
                  await reload();
                  onToast('success', 'Verse saved for this explorer.');
                })
                .catch((err: unknown) =>
                  onToast('error', err instanceof Error ? err.message : 'Could not save the verse')
                );
            }}
          >
            <h3 className="sub-panel-title">Memory Verse Editor</h3>
            <p className="muted-text" style={{ fontSize: '0.78rem', margin: 0 }}>
              Add passages your family is memorizing. Nothing is pre-bundled.
            </p>
            <div className="field-grid">
              <input
                aria-label="Verse reference"
                className="field-input"
                placeholder="Name or reference"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
              <input
                aria-label="Translation label"
                className="field-input"
                placeholder="Translation label"
                value={translationLabel}
                onChange={(event) => setTranslationLabel(event.target.value)}
              />
            </div>
            <textarea
              aria-label="Verse text"
              className="field-textarea"
              placeholder="Type the verse"
              value={text}
              onChange={(event) => setText(event.target.value)}
              rows={3}
            />
            <button className="btn btn-emerald btn-sm" type="submit">
              Save &amp; Assign
            </button>

            {verses.length > 0 && (
              <div className="compact-list" style={{ marginTop: 6 }}>
                {verses.map((verse) => {
                  const assigned = verse.assignedProfileIds.includes(profileId);
                  return (
                    <div key={verse.id} className="inset-metric-box">
                      <div className="sub-panel-header" style={{ marginBottom: 4 }}>
                        <span className="row-primary-text">
                          {verse.reference}{' '}
                          <span className="muted-text">({verse.translationLabel || 'no label'})</span>
                        </span>
                        {assigned && <span className="pill-badge pill-emerald">Assigned</span>}
                      </div>
                      <div className="row-secondary-text" style={{ marginBottom: 8 }}>
                        {verse.text}
                      </div>
                      <div className="panel-actions-row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() =>
                            void apiRequest(`/api/admin/verses/${verse.id}/assign`, {
                              method: 'PUT',
                              body: JSON.stringify({ profileId, assigned: !assigned }),
                            }).then(() => reload())
                          }
                        >
                          {assigned ? 'Unassign' : 'Assign'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-crimson-ghost btn-xs"
                          onClick={() =>
                            void apiRequest(`/api/admin/verses/${verse.id}`, {
                              method: 'DELETE',
                            }).then(() => reload())
                          }
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </form>

          <div className="sub-panel" data-testid="verse-approvals">
            <h3 className="sub-panel-title" style={{ marginBottom: 8 }}>
              Say-It Recital Approvals
            </h3>
            {recitals.filter((item) => item.status === 'pending').length === 0 ? (
              <div className="empty-state">No recitals waiting.</div>
            ) : (
              <div className="compact-list">
                {recitals
                  .filter((item) => item.status === 'pending')
                  .map((item) => (
                    <div key={item.id} className="inset-metric-box">
                      <div className="row-primary-text">{item.reference}</div>
                      <div className="row-secondary-text" style={{ margin: '4px 0 8px' }}>
                        {item.text}
                      </div>
                      <div className="panel-actions-row">
                        <button
                          type="button"
                          className="btn btn-emerald btn-xs"
                          onClick={() =>
                            void apiRequest(`/api/admin/recitals/${item.id}`, {
                              method: 'POST',
                              body: JSON.stringify({ status: 'approved' }),
                            }).then(() => reload())
                          }
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-xs"
                          onClick={() =>
                            void apiRequest(`/api/admin/recitals/${item.id}`, {
                              method: 'POST',
                              body: JSON.stringify({ status: 'try_again' }),
                            }).then(() => reload())
                          }
                        >
                          Try again
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
