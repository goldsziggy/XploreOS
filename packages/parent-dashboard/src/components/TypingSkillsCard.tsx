import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api';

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
    const skills = await apiRequest<{ report: Report }>(`/api/admin/skills/${encodeURIComponent(profileId)}`);
    const verseRes = await apiRequest<{ verses: VerseRow[] }>('/api/admin/verses');
    const recitalRes = await apiRequest<{ recitals: RecitalRow[] }>(`/api/admin/recitals?profileId=${encodeURIComponent(profileId)}`);
    setReport(skills.report);
    setVerses(verseRes.verses ?? []);
    setRecitals((recitalRes.recitals ?? []).filter((item) => item.status === 'pending' || item.profileId === profileId));
  }, [profileId]);

  useEffect(() => {
    void reload().catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not load skills'));
  }, [reload, onToast]);

  const saveLearning = async (patch: Record<string, unknown>) => {
    await apiRequest(`/api/admin/learning/${encodeURIComponent(profileId)}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    await reload();
  };

  const shade: Record<string, string> = { new: '#efe3c4', learning: '#e6b85c', solid: '#1f9e59' };

  return (
    <section className="control-card" data-testid="typing-skills-card" style={{ gridColumn: '1 / -1' }}>
      <div className="card-plaque"><h3>Typing & Skills</h3></div>
      <p>
        {report ? `${report.stage.id} · ${report.stage.gate}. ${report.stage.nextStep}` : 'Loading this explorer…'}
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} aria-label="Key heat map">
        {(report?.keys ?? []).map((key) => (
          <span
            key={key.key}
            title={`${key.key}: ${Math.round(key.errorRate * 100)}% misses, ${key.medianMs} ms`}
            style={{
              minWidth: 36,
              minHeight: 36,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 8,
              border: '2px solid #9c6b1f',
              background: shade[key.shade] ?? '#fff',
              color: key.shade === 'solid' ? '#fff' : '#4a2b0b',
              fontWeight: 800,
            }}
          >
            {key.key}
          </span>
        ))}
        {(report?.keys ?? []).length === 0 ? <span>No keys yet. A round will fill this in.</span> : null}
      </div>
      <div>
        <strong>Hard keys</strong>
        <ul>
          {(report?.hardKeys ?? []).length === 0 ? <li>None this week.</li> : null}
          {(report?.hardKeys ?? []).map((key) => (
            <li key={key.key}>{key.key}: {key.suggestion}</li>
          ))}
        </ul>
      </div>
      <div>
        <strong>Accuracy, 14 days</strong>
        <ul>
          {(report?.accuracyByDay ?? []).slice(-8).map((row) => (
            <li key={`${row.day}-${row.game}`}>{row.day} {row.game}: {Math.round(row.accuracy * 100)}%</li>
          ))}
        </ul>
      </div>
      <div>
        <strong>Minutes</strong>
        <p>{Object.entries(report?.minutesBySubject ?? {}).map(([subject, minutes]) => `${subject} ${minutes.toFixed(1)}m`).join(' · ') || 'No practice yet.'}</p>
      </div>
      <label>
        Start stage
        <select value={report?.startStage ?? 'K0'} onChange={(event) => void saveLearning({ startStage: event.target.value })}>
          {STAGES.map((stage) => <option key={stage} value={stage}>{stage}</option>)}
        </select>
      </label>
      <label>
        Speed
        <select value={report?.showWpm ?? 'off'} onChange={(event) => void saveLearning({ showWpm: event.target.value })}>
          <option value="off">Hidden</option>
          <option value="best">Personal best after the stage</option>
          <option value="live">Live</option>
        </select>
      </label>
      <div>
        <strong>Guide</strong>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {GUIDES.map((id) => (
            <button key={id} type="button" onClick={() => void saveLearning({ guideId: id })} style={{ borderWidth: report?.guideId === id ? 3 : 1 }}>
              <img src={`/games/guides/${id}/portrait.jpg`} alt={id} width={72} height={72} style={{ objectFit: 'cover', display: 'block' }} />
              {id}
            </button>
          ))}
        </div>
      </div>
      <form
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
            .catch((err: unknown) => onToast('error', err instanceof Error ? err.message : 'Could not save the verse'));
        }}
      >
        <h4>Verse editor</h4>
        <p>Type the words your family is learning. Nothing is bundled.</p>
        <input aria-label="Verse reference" placeholder="Name or reference" value={reference} onChange={(event) => setReference(event.target.value)} />
        <input aria-label="Translation label" placeholder="Translation label" value={translationLabel} onChange={(event) => setTranslationLabel(event.target.value)} />
        <textarea aria-label="Verse text" placeholder="Type the verse" value={text} onChange={(event) => setText(event.target.value)} rows={3} />
        <button className="btn btn-gold" type="submit">Save and assign</button>
      </form>
      <ul>
        {verses.map((verse) => (
          <li key={verse.id}>
            <strong>{verse.reference}</strong> ({verse.translationLabel || 'no label'}) {verse.assignedProfileIds.includes(profileId) ? '· assigned' : ''}
            <div>{verse.text}</div>
            <button type="button" onClick={() => void apiRequest(`/api/admin/verses/${verse.id}/assign`, { method: 'PUT', body: JSON.stringify({ profileId, assigned: !verse.assignedProfileIds.includes(profileId) }) }).then(() => reload())}>
              {verse.assignedProfileIds.includes(profileId) ? 'Unassign' : 'Assign'}
            </button>
            <button type="button" onClick={() => void apiRequest(`/api/admin/verses/${verse.id}`, { method: 'DELETE' }).then(() => reload())}>Delete</button>
          </li>
        ))}
      </ul>
      <div data-testid="verse-approvals">
        <h4>Say-it approvals</h4>
        {recitals.filter((item) => item.status === 'pending').length === 0 ? <p>None waiting.</p> : null}
        {recitals.filter((item) => item.status === 'pending').map((item) => (
          <div key={item.id}>
            <strong>{item.reference}</strong>
            <div>{item.text}</div>
            <button type="button" onClick={() => void apiRequest(`/api/admin/recitals/${item.id}`, { method: 'POST', body: JSON.stringify({ status: 'approved' }) }).then(() => reload())}>Approve</button>
            <button type="button" onClick={() => void apiRequest(`/api/admin/recitals/${item.id}`, { method: 'POST', body: JSON.stringify({ status: 'try_again' }) }).then(() => reload())}>Try again</button>
          </div>
        ))}
      </div>
    </section>
  );
};
