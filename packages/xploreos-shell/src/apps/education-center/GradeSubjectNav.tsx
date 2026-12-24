import React from 'react';
import {
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  type ChildGradeCuration,
  type EducationGradeBand,
  type EducationSubjectSlug,
} from '@xploreos/shared';
import { BookOpen, Calculator, Compass, Cpu, Microscope, PenLine, Star } from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';

function renderSubjectIcon(slug: EducationSubjectSlug): React.ReactNode {
  switch (slug) {
    case 'math':
      return <Calculator size={20} strokeWidth={2} />;
    case 'reading_ela':
      return <BookOpen size={20} strokeWidth={2} />;
    case 'writing':
      return <PenLine size={20} strokeWidth={2} />;
    case 'logic_coding':
      return <Cpu size={20} strokeWidth={2} />;
    case 'science':
      return <Microscope size={20} strokeWidth={2} />;
    case 'history_geo':
      return <Compass size={20} strokeWidth={2} />;
  }
}

export interface GradeSubjectNavProps {
  enabledGrades: ChildGradeCuration[];
  selectedGrade: EducationGradeBand;
  pendingByGrade: Map<EducationGradeBand, number>;
  onSelectGrade: (grade: EducationGradeBand) => void;
  enabledSubjects: EducationSubjectSlug[];
  selectedSubject: EducationSubjectSlug;
  pendingBySubject: Map<EducationSubjectSlug, number>;
  onSelectSubject: (subject: EducationSubjectSlug) => void;
  children: React.ReactNode;
}

export const GradeSubjectNav: React.FC<GradeSubjectNavProps> = ({
  enabledGrades,
  selectedGrade,
  pendingByGrade,
  onSelectGrade,
  enabledSubjects,
  selectedSubject,
  pendingBySubject,
  onSelectSubject,
  children,
}) => {
  return (
    <>
      {/* Top Horizontal Grade Selector Bar — ONLY Parent-Enabled Grades */}
      <div className="edu-grade-bar" role="tablist" aria-label="Enabled Grades">
        {enabledGrades.map((grade, idx) => {
          const isActive = grade.gradeBand === selectedGrade;
          const liveDue = Math.max(pendingByGrade.get(grade.gradeBand) ?? 0, grade.pendingCount ?? 0);
          const label = EDUCATION_GRADE_LABELS[grade.gradeBand] ?? `Grade ${grade.gradeBand}`;
          return (
            <button
              key={grade.gradeBand}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`edu-grade-pill-${grade.gradeBand}`}
              className={`edu-grade-pill ${isActive ? 'is-active' : ''}`}
              title={`Switch to ${label} (⌘${idx + 1})`}
              onMouseEnter={() => uiSfx.hoverPop()}
              onClick={() => {
                uiSfx.clickThunk();
                onSelectGrade(grade.gradeBand);
              }}
            >
              {grade.isPrimary && <Star size={14} fill="currentColor" className="edu-grade-star" />}
              <span>{label}</span>
              {liveDue > 0 ? (
                <span className="edu-grade-due">({liveDue} Due)</span>
              ) : grade.labelTag && grade.labelTag !== 'Core' ? (
                <span className="edu-grade-tag">· {grade.labelTag}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Main Split: Left Tactile Subject Rail + Right Two-Deck Content */}
      <div className="edu-body">
        {/* Left Tactile Subject Rail */}
        <nav className="edu-subject-rail" aria-label="Subjects">
          {enabledSubjects.map((slug) => {
            const meta = EDUCATION_SUBJECT_META[slug];
            const isActive = slug === selectedSubject;
            const dueCount = pendingBySubject.get(slug) ?? 0;
            return (
              <button
                key={slug}
                type="button"
                data-testid={`edu-subject-card-${slug}`}
                aria-current={isActive ? 'page' : undefined}
                className={`edu-subject-card ${isActive ? 'is-active' : ''}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  onSelectSubject(slug);
                }}
              >
                {dueCount > 0 && <span className="edu-subject-due-dot" aria-hidden="true" />}
                <span className={`edu-subject-icon subj-${slug}`} aria-hidden="true">
                  {renderSubjectIcon(slug)}
                </span>
                <span className="edu-subject-label-row">
                  <span>{meta.kidLabel}</span>
                  {dueCount > 0 && <span className="edu-subject-due-text">· {dueCount} Due</span>}
                </span>
              </button>
            );
          })}
        </nav>

        {children}
      </div>
    </>
  );
};
