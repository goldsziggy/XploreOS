import React from 'react';
import type { EducationGradeBand, EducationSubjectSlug } from '@xploreos/shared';
import { Bell, BookOpen, Coins } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';

interface MatchingClassroomLesson {
  templateId: string;
  title: string;
  subtitle: string;
}

const MATCHING_LESSONS: Partial<Record<EducationSubjectSlug, Partial<Record<EducationGradeBand, MatchingClassroomLesson>>>> = {
  math: {
    '1': {
      templateId: 'math-g1-make-ten-bridge',
      title: 'Make-10 Ten-Frame Bridges',
      subtitle: 'Slide dots across ten-frames & tilt the interactive balance scale with Teacher Compass!',
    },
    '2': {
      templateId: 'math-g2-number-line-hops',
      title: 'Number Line Friendly-Ten Hops',
      subtitle: 'Jump by tens and ones with live hop arcs on the interactive chalkboard!',
    },
  },
  reading_ela: {
    '1': {
      templateId: 'reading-g1-elkonin-digraphs',
      title: 'Science of Reading: Sound Boxes & Digraphs',
      subtitle: 'Clap phonemes and snap ch, ck, and igh sound tiles into Elkonin boxes!',
    },
  },
  science: {
    '1': {
      templateId: 'science-g1-light-shadows',
      title: 'Science Lab: Light Beams & Shadow Makers',
      subtitle: 'Test clear, cloudy, and solid barriers and stretch shadows with Teacher Compass!',
    },
  },
  history_geo: {
    '1': {
      templateId: 'geo-hybrid-nile-expedition',
      title: 'Hybrid Map Lab: Nile & Compass Rose',
      subtitle: '70% eyes-off-screen expedition using your desk map and compass bearings!',
    },
  },
  logic_coding: {
    '1': {
      templateId: 'logic-g1-robot-route-debug',
      title: 'Logic Lab: Debug the Robot’s Route',
      subtitle: 'Trace rover loops, squash overshoot bugs, and balance code equations!',
    },
  },
};

export interface ClassroomBridgeBannerProps {
  gradeBand: EducationGradeBand;
  subject: EducationSubjectSlug;
  aiDisplayName: string;
  funTwist?: string;
  onOpenClassroom?: (opts?: { templateId?: string; funTwist?: string }) => void;
}

export const ClassroomBridgeBanner: React.FC<ClassroomBridgeBannerProps> = ({
  gradeBand,
  subject,
  aiDisplayName,
  funTwist,
  onOpenClassroom,
}) => {
  if (!onOpenClassroom) return null;
  const bySubject = MATCHING_LESSONS[subject];
  const match = bySubject?.[gradeBand] ?? bySubject?.['1'] ?? null;
  if (!match) return null;

  return (
    <section
      data-testid="edu-classroom-bridge-banner"
      aria-label={`Live ${aiDisplayName} Classroom Lesson`}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexWrap: 'wrap',
        padding: '12px 15px',
        borderRadius: 14,
        background: 'rgba(16, 185, 129, 0.12)',
        border: '1px solid rgba(16, 185, 129, 0.42)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 220, flex: 1 }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 11,
            background: 'rgba(16, 185, 129, 0.2)',
            border: '1px solid rgba(16, 185, 129, 0.5)',
            color: '#10b981',
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
          }}
        >
          <BookOpen size={19} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#10b981' }}>
            Live Interactive Teacher Class
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--xplore-text-primary)' }}>
            {match.title}
          </div>
          <div style={{ fontSize: 12, color: 'var(--xplore-text-muted)' }}>
            {match.subtitle}
          </div>
        </div>
      </div>
      <button
        type="button"
        data-testid="edu-open-classroom-class-btn"
        onMouseEnter={() => uiSfx.hoverPop()}
        onClick={() => {
          uiSfx.clickThunk();
          onOpenClassroom({ templateId: match.templateId, funTwist: funTwist?.trim() || undefined });
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          minHeight: 38,
          padding: '7px 14px',
          borderRadius: 10,
          border: '1px solid #10b981',
          background: '#059669',
          color: '#ffffff',
          fontSize: 13,
          fontWeight: 800,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <Bell size={14} />
        <span>Join Class</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#fde68a' }}>
          <Coins size={12} /> +15
        </span>
      </button>
    </section>
  );
};
