import React, { useCallback, useEffect, useState } from 'react';
import {
  LESSON_PHASE_META,
  getActiveTransport,
  type AdminClassroomOverview,
} from '@xploreos/shared';
import { Bell, BookOpen, Check, MessageSquareDashed, Send, Sparkles } from 'lucide-react';
import { parentJson } from '../../utils/api';

export interface ParentClassroomCoachCardProps {
  token: string;
  profileId: string;
  childName: string;
  onStatus: (msg: string) => void;
  onError: (msg: string | null) => void;
}

export const ParentClassroomCoachCard: React.FC<ParentClassroomCoachCardProps> = ({
  token,
  profileId,
  childName,
  onStatus,
  onError,
}) => {
  const [overview, setOverview] = useState<AdminClassroomOverview | null>(null);
  const [whisperDraft, setWhisperDraft] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('math-g1-make-ten-bridge');
  const [twistDraft, setTwistDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedBadge, setSavedBadge] = useState<string | null>(null);

  useEffect(() => {
    if (!savedBadge) return;
    const id = window.setTimeout(() => setSavedBadge(null), 4000);
    return () => window.clearTimeout(id);
  }, [savedBadge]);

  const loadOverview = useCallback(async () => {
    if (!profileId) return;
    try {
      const q = `?profileId=${encodeURIComponent(profileId)}`;
      const res = await getActiveTransport().request<{ ok?: boolean; overview?: AdminClassroomOverview }>(
        `/api/kid/parent/classroom/overview${q}`,
        { token, headers: token ? { 'x-parent-token': token } : undefined }
      );
      if (res.overview) {
        setOverview(res.overview);
      }
    } catch {
      // Quiet fallback
    }
  }, [profileId, token]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleWhisper = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = whisperDraft.trim();
    if (!text || busy) return;
    setBusy(true);
    onError(null);
    try {
      const res = await parentJson(token, '/api/kid/parent/classroom/whisper', 'POST', {
        profileId,
        sessionId: overview?.activeSession?.id ?? null,
        instruction: text,
      });
      if (!res.ok) {
        onError(res.error ?? 'Could not send whisper.');
        return;
      }
      if (res.json.overview && typeof res.json.overview === 'object') {
        setOverview(res.json.overview as AdminClassroomOverview);
      }
      setWhisperDraft('');
      setSavedBadge('Whisper delivered');
      onStatus(`Whispered quietly to Teacher Compass for ${childName}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleSchedule = async () => {
    if (!selectedTemplateId || busy) return;
    setBusy(true);
    onError(null);
    try {
      const res = await parentJson(token, '/api/kid/parent/classroom/schedule', 'POST', {
        profileId,
        templateId: selectedTemplateId,
        funTwist: twistDraft.trim() || undefined,
      });
      if (!res.ok) {
        onError(res.error ?? 'Could not schedule class.');
        return;
      }
      if (res.json.overview && typeof res.json.overview === 'object') {
        setOverview(res.json.overview as AdminClassroomOverview);
      }
      setTwistDraft('');
      setSavedBadge('Class scheduled');
      onStatus(`Scheduled class onto ${childName}'s Homeroom desk!`);
    } finally {
      setBusy(false);
    }
  };

  const active = overview?.activeSession ?? null;

  return (
    <div data-testid="pm-classroom-coach-card" className="pm-subcard" style={{ gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div className="pm-section-kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <BookOpen size={14} color="#10B981" />
          Compass Classroom · Co-Teacher
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {savedBadge && (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 700, color: '#10B981' }}>
              <Check size={11} /> {savedBadge}
            </span>
          )}
          <span
            style={{
              padding: '2px 8px',
              borderRadius: 999,
              fontSize: 11.5,
              fontWeight: 700,
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              color: '#10B981',
            }}
          >
            {active ? `Live · ${LESSON_PHASE_META[active.phase]?.shortLabel ?? active.phase}` : 'Homeroom Ready'}
          </span>
        </div>
      </div>

      {active ? (
        <div style={{ padding: '9px 11px', borderRadius: 10, background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
          <strong style={{ fontSize: 13 }}>{active.title}</strong>
          <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
            Phase: {LESSON_PHASE_META[active.phase]?.label} · Checks {active.correctChecks}/{Math.max(1, active.totalChecks)} · Hints {active.hintsUsed}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
          Schedule a class onto {childName}&apos;s Homeroom desk or whisper guidance for the next class.
        </div>
      )}

      <form onSubmit={(e) => void handleWhisper(e)} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 200 }}>
          <MessageSquareDashed size={14} color="var(--xplore-text-muted, #9CA3AF)" />
          <input
            className="pm-input"
            data-testid="pm-whisper-input"
            style={{ flex: 1, fontSize: 12.5 }}
            value={whisperDraft}
            onChange={(e) => setWhisperDraft(e.target.value)}
            placeholder="Whisper to Teacher (e.g. keep practice short & gentle today)…"
          />
        </div>
        <button
          type="submit"
          data-testid="pm-whisper-send-btn"
          className="xploreos-pill-btn xploreos-pill-blue"
          style={{ padding: '5px 11px', fontSize: 12 }}
          disabled={busy || !whisperDraft.trim()}
        >
          <Send size={12} /> Whisper
        </button>
      </form>

      {overview && overview.scheduledLessons.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="pm-input"
            data-testid="pm-schedule-class-select"
            style={{ flex: 1, minWidth: 180, fontSize: 12.5 }}
            value={selectedTemplateId}
            onChange={(e) => setSelectedTemplateId(e.target.value)}
          >
            {overview.scheduledLessons.map((item) => (
              <option key={item.templateId} value={item.templateId}>
                Grade {item.gradeBand} · {item.title}
              </option>
            ))}
          </select>
          <input
            className="pm-input"
            style={{ width: 130, fontSize: 12.5 }}
            value={twistDraft}
            onChange={(e) => setTwistDraft(e.target.value)}
            placeholder="Theme twist…"
          />
          <button
            type="button"
            data-testid="pm-schedule-class-btn"
            className="xploreos-pill-btn xploreos-pill-green"
            style={{ padding: '5px 11px', fontSize: 12 }}
            disabled={busy}
            onClick={() => void handleSchedule()}
          >
            <Bell size={12} /> Schedule Class
          </button>
        </div>
      )}

      {overview && overview.masteryGradebook.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {overview.masteryGradebook.slice(0, 4).map((m) => (
            <span
              key={m.skillSlug}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                borderRadius: 999,
                fontSize: 11.5,
                fontWeight: 700,
                background: 'var(--xplore-surface-input, #171E2B)',
                border: '1px solid var(--xplore-border-hairline, rgba(255,255,255,0.12))',
              }}
            >
              <Sparkles size={11} color="#38BDF8" /> {m.skillTitle}: {m.masteryScore}%
            </span>
          ))}
        </div>
      )}

      {overview && overview.recentBriefs.length > 0 && (
        <div
          data-testid="pm-homeroom-brief"
          style={{
            padding: '9px 11px',
            borderRadius: 10,
            background: 'var(--xplore-surface-input, #171E2B)',
            fontSize: 12,
            lineHeight: 1.45,
          }}
        >
          <div style={{ fontWeight: 750, marginBottom: 3 }}>
            Latest Homeroom Brief · {overview.recentBriefs[0].lessonTitle}
          </div>
          <div>• {overview.recentBriefs[0].whatClicked}</div>
          <div>• {overview.recentBriefs[0].nextWarmupSuggestion}</div>
        </div>
      )}
    </div>
  );
};
