import React, { useEffect, useState } from 'react';
import { parentJson } from '../utils/api';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';

const GUIDES = ['tumble', 'wren', 'juniper', 'bramble', 'pebble'] as const;

interface VerseRow {
  id: string;
  reference: string;
  translationLabel: string;
  text: string;
  assignedProfileIds: string[];
}

interface RecitalRow {
  id: string;
  reference: string;
  text: string;
  status: string;
}

export const LearningDesk: React.FC<{ token: string; childId: string }> = ({ token, childId }) => {
  const [verses, setVerses] = useState<VerseRow[]>([]);
  const [recitals, setRecitals] = useState<RecitalRow[]>([]);
  const [guideId, setGuideId] = useState('tumble');
  const [reference, setReference] = useState('');
  const [translationLabel, setTranslationLabel] = useState('');
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);

  const reload = async () => {
    const verseRes = await parentJson(token, '/api/kid/parent/verses', 'GET');
    const recitalRes = await parentJson(token, `/api/kid/parent/recitals?profileId=${encodeURIComponent(childId)}`, 'GET');
    const skills = await parentJson(token, `/api/kid/parent/skills/${encodeURIComponent(childId)}`, 'GET');
    if (verseRes.ok) setVerses((verseRes.json.verses as VerseRow[]) ?? []);
    if (recitalRes.ok) setRecitals((recitalRes.json.recitals as RecitalRow[]) ?? []);
    const report = skills.json.report as { guideId?: string } | undefined;
    if (report?.guideId) setGuideId(report.guideId);
  };

  useEffect(() => {
    void reload();
  }, [token, childId]);

  return (
    <div data-testid="parent-learning-desk" style={{ display: 'grid', gap: 10 }}>
      <h3 style={{ marginBottom: 0 }}>Typing, verses, and guide</h3>
      {note ? <p role="status">{note}</p> : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {GUIDES.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              void parentJson(token, `/api/kid/parent/learning/${childId}`, 'PUT', { guideId: id }).then((result) => {
                if (result.ok) setGuideId(id);
                else setNote(result.error ?? 'Could not save the guide');
              });
            }}
            style={{
              border: id === guideId ? '1.5px solid #38BDF8' : '1px solid rgba(255,255,255,0.14)',
              background: id === guideId ? 'rgba(56,189,248,0.16)' : 'rgba(20,25,34,0.85)',
              color: '#F3F4F6',
              borderRadius: 10,
              padding: 6,
              cursor: 'pointer',
            }}
          >
            <GuideSpriteAvatar
              guideId={id}
              size={64}
              radius={10}
              animation={id === guideId ? 'cheer' : 'idle'}
              waveOnHover
              style={{ display: 'block', margin: '0 auto 4px' }}
            />
            {id[0].toUpperCase() + id.slice(1)}
          </button>
        ))}
      </div>
      <form
        data-testid="parent-verse-editor"
        onSubmit={(event) => {
          event.preventDefault();
          void parentJson(token, '/api/kid/parent/verses', 'POST', { reference, translationLabel, text }).then(async (created) => {
            if (!created.ok) {
              setNote(created.error ?? 'Could not save that verse');
              return;
            }
            const id = (created.json.verse as { id?: string } | undefined)?.id;
            if (id) await parentJson(token, `/api/kid/parent/verses/${id}/assign`, 'PUT', { profileId: childId, assigned: true });
            setReference('');
            setTranslationLabel('');
            setText('');
            setNote('Saved. It shows up the next time the valley or the wagon opens.');
            await reload();
          });
        }}
        style={{ display: 'grid', gap: 6 }}
      >
        <strong>Verse editor</strong>
        <span>Parents type the words. No verse is bundled.</span>
        <input aria-label="Verse reference" placeholder="Name or reference" value={reference} onChange={(event) => setReference(event.target.value)} />
        <input aria-label="Translation label" placeholder="Translation label" value={translationLabel} onChange={(event) => setTranslationLabel(event.target.value)} />
        <textarea aria-label="Verse text" placeholder="Type the verse" value={text} onChange={(event) => setText(event.target.value)} rows={3} />
        <button type="submit">Save and assign</button>
      </form>
      <ul>
        {verses.map((verse) => (
          <li key={verse.id}>
            <strong>{verse.reference}</strong> {verse.translationLabel ? `(${verse.translationLabel})` : ''}
            <div>{verse.text}</div>
            <button
              type="button"
              onClick={() => void parentJson(token, `/api/kid/parent/verses/${verse.id}`, 'DELETE').then(() => reload())}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>
      <div data-testid="parent-verse-approvals">
        <strong>Waiting for a grown-up</strong>
        {recitals.filter((item) => item.status === 'pending').length === 0 ? <p>No recitals are waiting.</p> : null}
        {recitals.filter((item) => item.status === 'pending').map((item) => (
          <div key={item.id}>
            <div>{item.reference}: {item.text}</div>
            <button type="button" onClick={() => void parentJson(token, `/api/kid/parent/recitals/${item.id}`, 'POST', { status: 'approved' }).then(() => reload())}>Approve</button>
            <button type="button" onClick={() => void parentJson(token, `/api/kid/parent/recitals/${item.id}`, 'POST', { status: 'try_again' }).then(() => reload())}>Try again</button>
          </div>
        ))}
      </div>
    </div>
  );
};
