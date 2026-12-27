import React, { useState } from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  type KidClassroomState,
  type LessonCatalogItem,
} from '@xploreos/shared';
import { Bell, BookOpen, CheckCircle2, Compass, EyeOff, Sparkles } from 'lucide-react';
import { XploreLogo } from '../../components/XploreLogo';
import type { VisualTheme } from '@xploreos/shared';

export interface HomeroomDeckProps {
  state: KidClassroomState;
  visualTheme: VisualTheme;
  busy: boolean;
  onStartClass: (templateId: string, funTwist: string) => void;
  onResumeActive?: () => void;
}

export const HomeroomDeck: React.FC<HomeroomDeckProps> = ({
  state,
  visualTheme,
  busy,
  onStartClass,
  onResumeActive,
}) => {
  const [funTwist, setFunTwist] = useState('');

  const subjectBadge = (item: LessonCatalogItem) => {
    const meta = EDUCATION_SUBJECT_META[item.subject];
    return `${EDUCATION_GRADE_LABELS[item.gradeBand] ?? `Grade ${item.gradeBand}`} · ${meta?.kidLabel ?? item.subject}`;
  };

  return (
    <div className="cls-homeroom" data-testid="classroom-homeroom">
      <div className="cls-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <XploreLogo variant="compass" visualTheme={visualTheme} size={42} alt={state.teacherAlias} />
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>
              Good morning, {state.childName}! Welcome to {state.teacherAlias} Classroom
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--xplore-text-muted)' }}>
              Pick a class period below to ring the bell, learn on the interactive chalkboard, and practice step-by-step.
            </p>
          </div>
        </div>
        {state.activeSession && state.activeSession.status === 'active' && onResumeActive && (
          <button
            type="button"
            className="cls-btn is-emerald"
            data-testid="classroom-resume-btn"
            onClick={onResumeActive}
          >
            <Bell size={15} />
            <span>Resume {state.activeSession.title}</span>
          </button>
        )}
      </div>

      {/* Optional Kid Theme Flavor (sanitized server-side; never overrides Layer 1 Parent rules) */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Sparkles size={15} color="#38bdf8" />
        <label htmlFor="cls-twist-input" style={{ fontSize: 12.5, fontWeight: 700 }}>
          Optional class theme twist:
        </label>
        <input
          id="cls-twist-input"
          data-testid="classroom-twist-input"
          className="cls-input"
          style={{ maxWidth: 280 }}
          value={funTwist}
          maxLength={48}
          onChange={(e) => setFunTwist(e.target.value)}
          placeholder="e.g. space rockets, dinosaurs, ocean..."
        />
      </div>

      {/* Scheduled & Recommended Classes */}
      <div className="cls-lesson-grid" data-testid="classroom-lesson-grid">
        {state.homeroomLessons.map((item) => (
          <article
            key={item.templateId}
            data-testid={`classroom-lesson-card-${item.templateId}`}
            className={`cls-lesson-card ${item.scheduledByParent ? 'is-scheduled' : ''}`}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, flexWrap: 'wrap' }}>
              <span className="cls-badge">
                <BookOpen size={12} />
                {subjectBadge(item)}
              </span>
              <span className="cls-badge">{item.durationMinutes} min</span>
            </div>

            <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.3 }}>{item.title}</div>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--xplore-text-muted)', lineHeight: 1.4, flex: 1 }}>
              {item.subtitle}
            </p>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {item.scheduledByParent && (
                <span className="cls-badge is-live">
                  <CheckCircle2 size={12} /> Scheduled by Parent
                </span>
              )}
              {item.reviewRecommended && (
                <span className="cls-badge is-warn">
                  <Compass size={12} /> Warm-Up Review
                </span>
              )}
              {item.eyesOffScreen && (
                <span className="cls-badge">
                  <EyeOff size={12} /> 70% Eyes-Off-Screen
                </span>
              )}
              {typeof item.masteryScore === 'number' && (
                <span className="cls-badge">Mastery {item.masteryScore}%</span>
              )}
            </div>

            <button
              type="button"
              className="cls-btn is-primary"
              data-testid={`classroom-join-${item.templateId}`}
              disabled={busy}
              onClick={() => onStartClass(item.templateId, funTwist || item.funTwist || '')}
            >
              <Bell size={14} />
              <span>Ring Bell &amp; Join Class</span>
            </button>
          </article>
        ))}
      </div>

      {/* Recent Class Achievements */}
      {state.recentBriefs.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h3 style={{ margin: 0, fontSize: 13.5, opacity: 0.85 }}>Completed Classes</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 8 }}>
            {state.recentBriefs.slice(0, 3).map((b) => (
              <div key={b.sessionId} className="cls-teacher-card">
                <strong style={{ fontSize: 13 }}>{b.lessonTitle}</strong>
                <span style={{ fontSize: 12, color: 'var(--xplore-text-muted)' }}>{b.whatClicked}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
