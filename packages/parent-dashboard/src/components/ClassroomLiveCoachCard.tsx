import React, { useCallback, useEffect, useState } from 'react';
import {
  LESSON_PHASE_META,
  type AdminClassroomOverview,
} from '@xploreos/shared';
import { Bell, BookOpen, MessageSquareDashed, Send, Sparkles } from 'lucide-react';
import {
  fetchAdminClassroomOverview,
  scheduleAdminClass,
  sendTeacherWhisper,
} from '../api/classroom';
import type { ToastSender } from './PiggyBankCard';

export interface ClassroomLiveCoachCardProps {
  profileId: string;
  childName: string;
  connected: boolean;
  onToast: ToastSender;
}

export const ClassroomLiveCoachCard: React.FC<ClassroomLiveCoachCardProps> = ({
  profileId,
  childName,
  connected,
  onToast,
}) => {
  const [overview, setOverview] = useState<AdminClassroomOverview | null>(null);
  const [whisperDraft, setWhisperDraft] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('math-g1-make-ten-bridge');
  const [twistDraft, setTwistDraft] = useState('');
  const [busy, setBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    if (!profileId) return;
    try {
      const next = await fetchAdminClassroomOverview(profileId);
      if (next) {
        setOverview(next);
        if (next.scheduledLessons.length > 0 && !selectedTemplateId) {
          setSelectedTemplateId(next.scheduledLessons[0].templateId);
        }
      }
    } catch {
      // Quiet fallback when offline
    }
  }, [profileId, selectedTemplateId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleWhisper = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = whisperDraft.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      const res = await sendTeacherWhisper({
        profileId,
        sessionId: overview?.activeSession?.id ?? null,
        instruction: text,
      });
      if (res.overview) setOverview(res.overview);
      setWhisperDraft('');
      onToast('success', `Whispered quietly to Teacher Compass for ${childName}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not send whisper');
    } finally {
      setBusy(false);
    }
  };

  const handleSchedule = async () => {
    if (!selectedTemplateId || busy) return;
    setBusy(true);
    try {
      const next = await scheduleAdminClass({
        profileId,
        templateId: selectedTemplateId,
        funTwist: twistDraft.trim() || undefined,
      });
      if (next) setOverview(next);
      setTwistDraft('');
      onToast('success', `Scheduled class onto ${childName}'s Homeroom desk!`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not schedule class');
    } finally {
      setBusy(false);
    }
  };

  if (!overview) return null;

  const active = overview.activeSession;

  return (
    <article
      className="ts09-card"
      data-testid="parent-classroom-coach-card"
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div className="ts09-card-head">
        <span className="ts09-kicker" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <BookOpen size={14} />
          COMPASS CLASSROOM · CO-TEACHER
        </span>
        <span className="pill-badge pill-emerald" style={{ fontSize: '0.7rem' }}>
          {active ? `Live · ${LESSON_PHASE_META[active.phase]?.shortLabel ?? active.phase}` : 'Homeroom Ready'}
        </span>
      </div>

      {/* Live Class Telemetry */}
      {active ? (
        <div style={{ padding: '10px 12px', borderRadius: 10, background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>{active.title}</div>
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>
            Phase: {LESSON_PHASE_META[active.phase]?.label} · Checks {active.correctChecks}/{Math.max(1, active.totalChecks)} · Hints {active.hintsUsed}
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 12.5, opacity: 0.78 }}>
          {childName} is not in a live class right now. Schedule a class below or whisper guidance for the next session.
        </div>
      )}

      {/* Silent Parent Whisper to Teacher */}
      <form onSubmit={(e) => void handleWhisper(e)} style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 200 }}>
          <MessageSquareDashed size={15} style={{ opacity: 0.75, flexShrink: 0 }} />
          <input
            className="input-field"
            data-testid="parent-whisper-input"
            style={{ flex: 1, fontSize: 12.5, padding: '6px 9px' }}
            value={whisperDraft}
            onChange={(e) => setWhisperDraft(e.target.value)}
            placeholder="Whisper to Teacher (e.g. keep practice short & gentle today)…"
          />
        </div>
        <button
          type="submit"
          className="btn btn-xs btn-primary"
          data-testid="parent-whisper-send-btn"
          disabled={!connected || busy || !whisperDraft.trim()}
        >
          <Send size={12} />
          <span>Whisper</span>
        </button>
      </form>

      {overview.activeWhispers.length > 0 && (
        <div style={{ fontSize: 11.5, opacity: 0.82 }}>
          Latest whisper: <em>&ldquo;{overview.activeWhispers[0].instruction}&rdquo;</em>
        </div>
      )}

      {/* 1-Tap Schedule a Class for Today's Homeroom */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <select
          className="input-field"
          data-testid="parent-schedule-class-select"
          style={{ flex: 1, minWidth: 180, fontSize: 12.5, padding: '6px 8px' }}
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
          className="input-field"
          style={{ width: 130, fontSize: 12.5, padding: '6px 8px' }}
          value={twistDraft}
          onChange={(e) => setTwistDraft(e.target.value)}
          placeholder="Theme twist…"
        />
        <button
          type="button"
          className="btn btn-xs btn-secondary"
          data-testid="parent-schedule-class-btn"
          disabled={!connected || busy}
          onClick={() => void handleSchedule()}
        >
          <Bell size={12} />
          <span>Schedule Class</span>
        </button>
      </div>

      {/* Mastery Gradebook & Recent Homeroom Brief */}
      {overview.masteryGradebook.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} data-testid="parent-mastery-pills">
          {overview.masteryGradebook.slice(0, 4).map((m) => (
            <span key={m.skillSlug} className="pill-badge" style={{ fontSize: '0.72rem' }}>
              <Sparkles size={11} /> {m.skillTitle}: {m.masteryScore}%
            </span>
          ))}
        </div>
      )}

      {overview.recentBriefs.length > 0 && (
        <div
          data-testid="parent-homeroom-brief"
          style={{ padding: '9px 11px', borderRadius: 10, background: 'rgba(148, 163, 184, 0.1)', fontSize: 12, lineHeight: 1.45 }}
        >
          <div style={{ fontWeight: 700, marginBottom: 3 }}>
            Latest Homeroom Brief · {overview.recentBriefs[0].lessonTitle}
          </div>
          <div>• {overview.recentBriefs[0].whatClicked}</div>
          <div>• {overview.recentBriefs[0].whatWobbled}</div>
          <div>• {overview.recentBriefs[0].nextWarmupSuggestion}</div>
        </div>
      )}
    </article>
  );
};
