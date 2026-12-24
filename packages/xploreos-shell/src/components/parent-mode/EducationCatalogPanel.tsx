import React from 'react';
import {
  COMPASS_QUICK_RULES_META,
  COMPASS_QUICK_RULE_IDS,
  EDUCATION_GRADE_BANDS,
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  type AdminEducationCenterState,
  type ChildGradeCuration,
  type CompassQuickRuleId,
  type CompassSamplePreviewResult,
  type EducationGradeBand,
  type SubjectCompassCuration,
} from '@xploreos/shared';
import {
  BookOpenCheck,
  Calendar,
  Check,
  Printer,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import {
  toggleParentCurriculumBreakWeek,
} from '../../utils/curriculum-api';
import {
  ParentCurriculumSection,
} from '../ParentCurriculumSection';
import { educationParentFetch, tonePillStyle, PM_DISPLAY_SUBJECTS } from './helpers';

import { useParentMode } from './ParentModeContext';

export const EducationCatalogPanel: React.FC = () => {
  const {
    token,
    onChanged,
    setPivotTab,
    error,
    setError,
    setStatusNote,
    worksheets,
    setLabSeedPrompt,
    curriculumPlan,
    setCurriculumPlan,
    curriculumDrawerView,
    setCurriculumDrawerView,
    typingSkills,
    eduState,
    setEduState,
    eduSelectedGrade,
    setEduSelectedGrade,
    eduSelectedSubject,
    setEduSelectedSubject,
    eduQuickRulesDraft,
    setEduQuickRulesDraft,
    eduNoteDraft,
    setEduNoteDraft,
    eduSamplePreview,
    setEduSamplePreview,
    eduBusy,
    setEduBusy,
    showLegacyPlanRecords,
    setShowLegacyPlanRecords,
    child,
    loadChildSchoolBundle,
    currentAcademicWeek,
  } = useParentMode();

  if (!child) return null;

  return (
    <>{                (() => {
                  const gradeRows: ChildGradeCuration[] = EDUCATION_GRADE_BANDS.map((band) => {
                    const found = eduState?.grades?.find((g) => g.gradeBand === band);
                    return (
                      found ?? {
                        childId: child.id,
                        gradeBand: band,
                        enabled: band === '1',
                        isPrimary: band === '1',
                        labelTag: band === '1' ? 'Core' : 'Stretch',
                      }
                    );
                  });
                  const enabledGradeRows = gradeRows.filter((g) => g.enabled);
                  const activeGradeBand: EducationGradeBand = gradeRows.some(
                    (g) => g.gradeBand === eduSelectedGrade && g.enabled
                  )
                    ? eduSelectedGrade
                    : enabledGradeRows[0]?.gradeBand ?? '1';
                  const gradeCurations = eduState?.curationsByGrade?.[activeGradeBand] ?? [];
                  const activeSubjCuration: SubjectCompassCuration =
                    gradeCurations.find((c) => c.subject === eduSelectedSubject) ?? {
                      childId: child.id,
                      gradeBand: activeGradeBand,
                      subject: eduSelectedSubject,
                      enabled:
                        eduSelectedSubject === 'math' ||
                        eduSelectedSubject === 'reading_ela' ||
                        eduSelectedSubject === 'science',
                      allowKidPractice:
                        eduSelectedSubject === 'math' || eduSelectedSubject === 'reading_ela',
                      quickRules: [],
                      compassInstructions: '',
                      allowedSkillChips: [],
                      rigorTier: 'honors',
                      oerSpineId: '',
                      updatedAt: '',
                    };
                  const currentQuickRules =
                    eduQuickRulesDraft.length > 0 || eduBusy === 'rules-dirty'
                      ? eduQuickRulesDraft
                      : activeSubjCuration.quickRules;

                  const saveGradeCuration = async (nextGrades: ChildGradeCuration[], note: string) => {
                    setEduBusy('grades');
                    try {
                      const res = await educationParentFetch<
                        AdminEducationCenterState & { state?: AdminEducationCenterState }
                      >(token, `/${encodeURIComponent(child.id)}/grades`, 'PUT', {
                        grades: nextGrades.map((g) => ({
                          gradeBand: g.gradeBand,
                          enabled: g.enabled,
                          isPrimary: g.isPrimary,
                          labelTag: g.labelTag,
                        })),
                      });
                      if (res.ok && res.data) {
                        setEduState(res.data.state ?? res.data);
                        setStatusNote(note);
                        onChanged();
                      } else {
                        setError(res.error ?? 'Could not update grades.');
                      }
                    } finally {
                      setEduBusy(null);
                    }
                  };

                  const saveSubjectPatch = async (
                    patch: {
                      enabled?: boolean;
                      allowKidPractice?: boolean;
                      quickRules?: CompassQuickRuleId[];
                      compassInstructions?: string;
                    },
                    note: string
                  ) => {
                    setEduBusy('subject');
                    try {
                      const res = await educationParentFetch<{
                        curation?: SubjectCompassCuration;
                        state?: AdminEducationCenterState;
                      }>(
                        token,
                        `/${encodeURIComponent(child.id)}/subjects/${encodeURIComponent(activeGradeBand)}/${encodeURIComponent(eduSelectedSubject)}`,
                        'PUT',
                        patch
                      );
                      if (res.ok && res.data?.state) {
                        setEduState(res.data.state);
                        setStatusNote(note);
                        onChanged();
                      } else {
                        setError(res.error ?? 'Could not update subject rules.');
                      }
                    } finally {
                      setEduBusy(null);
                    }
                  };

                  return (
                    <div data-testid="pm-catalog-compass" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {/* Enabled Grades Row */}
                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <div className="pm-section-kicker">
                          Enabled Grades for {child.displayName}
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {gradeRows.map((g) => {
                            const label = EDUCATION_GRADE_LABELS[g.gradeBand];
                            return (
                              <div key={g.gradeBand} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <button
                                  type="button"
                                  data-testid={`pm-grade-pill-${g.gradeBand}`}
                                  disabled={eduBusy !== null}
                                  className={`xploreos-pill-btn ${
                                    g.enabled && g.isPrimary
                                      ? 'xploreos-pill-green'
                                      : g.enabled
                                        ? 'xploreos-pill-blue'
                                        : ''
                                  }`}
                                  style={{ minHeight: 42, fontWeight: 700 }}
                                  onClick={() => {
                                    if (g.enabled && enabledGradeRows.length <= 1) return;
                                    const nextEnabled = !g.enabled;
                                    const next = gradeRows.map((row) =>
                                      row.gradeBand === g.gradeBand
                                        ? {
                                            ...row,
                                            enabled: nextEnabled,
                                            isPrimary: nextEnabled ? row.isPrimary : false,
                                            labelTag: (nextEnabled ? 'Stretch' : row.labelTag) as ChildGradeCuration['labelTag'],
                                          }
                                        : row
                                    );
                                    if (!next.some((r) => r.enabled && r.isPrimary)) {
                                      const first = next.find((r) => r.enabled);
                                      if (first) {
                                        first.isPrimary = true;
                                        first.labelTag = 'Core';
                                      }
                                    }
                                    if (nextEnabled) setEduSelectedGrade(g.gradeBand);
                                    void saveGradeCuration(
                                      next,
                                      `${label} ${nextEnabled ? 'enabled' : 'disabled'} for ${child.displayName}.`
                                    );
                                  }}
                                >
                                  {label}
                                  {g.enabled && g.isPrimary ? ' ★' : g.enabled ? ` ${g.labelTag ?? 'Stretch'}` : ''}
                                </button>
                                {g.enabled && !g.isPrimary ? (
                                  <button
                                    type="button"
                                    className="pm-icon-btn"
                                    title={`Set ${label} as Primary`}
                                    aria-label={`Set ${label} as Primary`}
                                    onClick={() => {
                                      const next = gradeRows.map((row) => ({
                                        ...row,
                                        enabled: row.gradeBand === g.gradeBand ? true : row.enabled,
                                        isPrimary: row.gradeBand === g.gradeBand,
                                        labelTag: (row.gradeBand === g.gradeBand
                                          ? 'Core'
                                          : row.enabled
                                            ? 'Stretch'
                                            : row.labelTag) as ChildGradeCuration['labelTag'],
                                      }));
                                      setEduSelectedGrade(g.gradeBand);
                                      void saveGradeCuration(next, `${label} set as Primary Grade.`);
                                    }}
                                  >
                                    <Star size={13} color="#F59E0B" />
                                  </button>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                        {enabledGradeRows.length > 1 ? (
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                            <span style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              Configure grade:
                            </span>
                            {enabledGradeRows.map((g) => (
                              <button
                                key={g.gradeBand}
                                type="button"
                                className={`xploreos-pill-btn ${activeGradeBand === g.gradeBand ? 'xploreos-pill-green' : ''}`}
                                style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                                onClick={() => {
                                  setEduSelectedGrade(g.gradeBand);
                                  setEduSamplePreview(null);
                                }}
                              >
                                {EDUCATION_GRADE_LABELS[g.gradeBand]}
                              </button>
                            ))}
                          </div>
                        ) : null}
                      </div>

                      {/* 2-Column Subject Grid + Expanded Compass Rules */}
                      <div className="pm-subcard" style={{ gap: 12 }}>
                        <div className="pm-section-kicker">
                          {EDUCATION_GRADE_LABELS[activeGradeBand]} Subjects
                        </div>
                        <div className="pm-box-grid-2">
                          {PM_DISPLAY_SUBJECTS.map((slug) => {
                            const cur = gradeCurations.find((c) => c.subject === slug);
                            const isOn = cur ? cur.enabled : slug === 'math' || slug === 'reading_ela' || slug === 'science';
                            const ruleCount = cur?.quickRules.length ?? 0;
                            const isSelected = eduSelectedSubject === slug;
                            return (
                              <button
                                key={slug}
                                type="button"
                                data-testid={`pm-subject-card-${slug}`}
                                className={`pm-box-btn ${isSelected ? 'active-ok' : ''}`}
                                onClick={() => {
                                  setEduSelectedSubject(slug);
                                  setEduQuickRulesDraft(cur?.quickRules ?? []);
                                  setEduNoteDraft(cur?.compassInstructions ?? '');
                                  setEduSamplePreview(null);
                                }}
                              >
                                <div style={{ fontSize: 14, fontWeight: 750 }}>
                                  {EDUCATION_SUBJECT_META[slug].label}
                                </div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <span
                                    style={{
                                      ...tonePillStyle(isOn ? 'ok' : 'neutral'),
                                      padding: '2px 8px',
                                      borderRadius: 999,
                                      fontSize: 11,
                                      fontWeight: 750,
                                    }}
                                  >
                                    {isOn
                                      ? ruleCount > 0
                                        ? `ON · ${ruleCount} Rules`
                                        : 'ON'
                                      : 'OFF'}
                                  </span>
                                  {isOn && cur?.allowKidPractice ? (
                                    <span
                                      style={{
                                        ...tonePillStyle('neutral'),
                                        padding: '2px 7px',
                                        borderRadius: 999,
                                        fontSize: 10.5,
                                        fontWeight: 700,
                                      }}
                                    >
                                      Kid Practice
                                    </span>
                                  ) : null}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Expanded Subject Compass Rules Drawer */}
                        <div
                          style={{
                            padding: 14,
                            borderRadius: 14,
                            background: 'var(--xplore-surface-input, #171E2B)',
                            border: '1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.35))',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 11,
                          }}
                        >
                          <div style={{ fontSize: 14.5, fontWeight: 780 }}>
                            ▾ {EDUCATION_GRADE_LABELS[activeGradeBand]} ·{' '}
                            {EDUCATION_SUBJECT_META[eduSelectedSubject].label} — Compass Instructions
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <span style={{ fontSize: 13, fontWeight: 650 }}>Subject Enabled</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={activeSubjCuration.enabled}
                              className={`pm-switch ${activeSubjCuration.enabled ? 'on' : ''}`}
                              disabled={eduBusy !== null}
                              onClick={() =>
                                void saveSubjectPatch(
                                  { enabled: !activeSubjCuration.enabled },
                                  `${EDUCATION_SUBJECT_META[eduSelectedSubject].label} ${
                                    !activeSubjCuration.enabled ? 'enabled' : 'disabled'
                                  }.`
                                )
                              }
                            >
                              <span className="pm-switch-knob" />
                            </button>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                            <span style={{ fontSize: 13, fontWeight: 650 }}>Allow Kid Self-Practice</span>
                            <button
                              type="button"
                              role="switch"
                              data-testid="pm-allow-kid-practice-toggle"
                              aria-checked={activeSubjCuration.allowKidPractice}
                              className={`pm-switch ${activeSubjCuration.allowKidPractice ? 'on' : ''}`}
                              disabled={eduBusy !== null}
                              onClick={() =>
                                void saveSubjectPatch(
                                  { allowKidPractice: !activeSubjCuration.allowKidPractice },
                                  `Kid Self-Practice ${
                                    !activeSubjCuration.allowKidPractice ? 'allowed' : 'paused'
                                  }.`
                                )
                              }
                            >
                              <span className="pm-switch-knob" />
                            </button>
                          </div>

                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {COMPASS_QUICK_RULE_IDS.map((ruleId) => {
                              const active = currentQuickRules.includes(ruleId);
                              return (
                                <button
                                  key={ruleId}
                                  type="button"
                                  className={`xploreos-pill-btn ${active ? 'xploreos-pill-green' : ''}`}
                                  style={{ minHeight: 36, padding: '5px 11px', fontSize: 12 }}
                                  onClick={() => {
                                    const next = active
                                      ? currentQuickRules.filter((r) => r !== ruleId)
                                      : [...currentQuickRules, ruleId];
                                    setEduQuickRulesDraft(next);
                                    void saveSubjectPatch({ quickRules: next }, 'Updated Compass quick rules.');
                                  }}
                                >
                                  {active ? '✓ ' : ''}
                                  {COMPASS_QUICK_RULES_META[ruleId].label}
                                </button>
                              );
                            })}
                          </div>

                          <textarea
                            rows={2}
                            className="pm-input"
                            value={eduNoteDraft || activeSubjCuration.compassInstructions}
                            onChange={(ev) => setEduNoteDraft(ev.target.value)}
                            placeholder="Use Math-U-See integer bars. Focus on bridging-10 sums and train or dino stories."
                            style={{ resize: 'vertical' }}
                          />

                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              disabled={eduBusy !== null}
                              className="xploreos-pill-btn"
                              onClick={() =>
                                void saveSubjectPatch(
                                  {
                                    quickRules: currentQuickRules,
                                    compassInstructions: (eduNoteDraft || activeSubjCuration.compassInstructions).trim(),
                                  },
                                  `Saved ${EDUCATION_SUBJECT_META[eduSelectedSubject].label} Compass instructions.`
                                )
                              }
                            >
                              <Check size={14} />
                              Save Rules
                            </button>
                            <button
                              type="button"
                              disabled={eduBusy !== null}
                              className="xploreos-pill-btn"
                              onClick={() => {
                                setEduBusy('preview');
                                void educationParentFetch<{ preview?: CompassSamplePreviewResult }>(
                                  token,
                                  `/${encodeURIComponent(child.id)}/preview-sample`,
                                  'POST',
                                  {
                                    gradeBand: activeGradeBand,
                                    subject: eduSelectedSubject,
                                    quickRules: currentQuickRules,
                                    compassInstructions: (eduNoteDraft || activeSubjCuration.compassInstructions).trim(),
                                  }
                                )
                                  .then((res) => {
                                    if (res.ok && res.data?.preview) {
                                      setEduSamplePreview(res.data.preview);
                                    } else {
                                      setError(res.error ?? 'Could not preview sample.');
                                    }
                                  })
                                  .finally(() => setEduBusy(null));
                              }}
                            >
                              <Sparkles size={14} />
                              {eduBusy === 'preview' ? 'Previewing…' : 'Preview Sample'}
                            </button>
                            <button
                              type="button"
                              className="xploreos-pill-btn xploreos-pill-green"
                              onClick={() => {
                                setLabSeedPrompt(
                                  `${EDUCATION_GRADE_LABELS[activeGradeBand]} ${EDUCATION_SUBJECT_META[eduSelectedSubject].label} worksheet for ${child.displayName}`
                                );
                                setPivotTab('worksheet_lab');
                              }}
                            >
                              <Zap size={14} />
                              Generate Sheet
                            </button>
                          </div>

                          {eduSamplePreview ? (
                            <div
                              style={{
                                padding: 10,
                                borderRadius: 10,
                                background: 'var(--xplore-box-bg, #1D2534)',
                                border: '1px solid var(--xplore-pill-ok-border, rgba(16, 185, 129, 0.35))',
                                display: 'grid',
                                gap: 5,
                                fontSize: 12.5,
                              }}
                            >
                              <strong>Sample: {eduSamplePreview.promptText}</strong>
                              {eduSamplePreview.socraticHintRung1 ? (
                                <span style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  Hint: {eduSamplePreview.socraticHintRung1}
                                </span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      {/* Honors Starter OER Quick-Shelf */}
                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <div className="pm-section-kicker">Honors Starter OER Packs (Grades 1–2)</div>
                        {!eduState?.starterOerCatalog || eduState.starterOerCatalog.length === 0 ? (
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            Starter OER worksheets load automatically from the Education Center daemon.
                          </div>
                        ) : (
                          <div className="pm-bento-2">
                            {eduState.starterOerCatalog.map((item) => (
                              <div
                                key={item.id}
                                style={{
                                  padding: 12,
                                  borderRadius: 12,
                                  background: 'var(--xplore-surface-input, #171E2B)',
                                  border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
                                  display: 'grid',
                                  gap: 8,
                                }}
                              >
                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                                  <span className="pm-mono" style={{ fontSize: 11.5, fontWeight: 750, color: '#10B981' }}>
                                    {item.code}
                                  </span>
                                  <span style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                    {EDUCATION_GRADE_LABELS[item.gradeBand]} · {EDUCATION_SUBJECT_META[item.subject]?.shortLabel}
                                  </span>
                                </div>
                                <div style={{ fontSize: 13.5, fontWeight: 750 }}>{item.title}</div>
                                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    disabled={eduBusy !== null}
                                    className="xploreos-pill-btn xploreos-pill-green"
                                    style={{ fontSize: 11.5, minHeight: 36, flex: 1, justifyContent: 'center' }}
                                    onClick={() => {
                                      setEduBusy(`oer:${item.code}`);
                                      void educationParentFetch<{ state?: AdminEducationCenterState }>(
                                        token,
                                        `/${encodeURIComponent(child.id)}/seed-starter`,
                                        'POST',
                                        { blueprintCode: item.code, delivery: 'assign_today' }
                                      )
                                        .then((res) => {
                                          if (res.ok) {
                                            if (res.data?.state) setEduState(res.data.state);
                                            setStatusNote(`Assigned ${item.code} to Today (+15c)!`);
                                            void loadChildSchoolBundle(child.id);
                                            onChanged();
                                          } else {
                                            setError(res.error ?? `Could not assign ${item.code}.`);
                                          }
                                        })
                                        .finally(() => setEduBusy(null));
                                    }}
                                  >
                                    Assign · +15c
                                  </button>
                                  <button
                                    type="button"
                                    disabled={eduBusy !== null}
                                    className="xploreos-pill-btn"
                                    style={{ fontSize: 11.5, minHeight: 36, flex: 1, justifyContent: 'center' }}
                                    onClick={() => {
                                      setEduBusy(`oer:${item.code}`);
                                      void educationParentFetch<{ state?: AdminEducationCenterState }>(
                                        token,
                                        `/${encodeURIComponent(child.id)}/seed-starter`,
                                        'POST',
                                        { blueprintCode: item.code, delivery: 'pin_practice_shelf' }
                                      )
                                        .then((res) => {
                                          if (res.ok) {
                                            if (res.data?.state) setEduState(res.data.state);
                                            setStatusNote(`Pinned ${item.code} to Practice Shelf!`);
                                            void loadChildSchoolBundle(child.id);
                                            onChanged();
                                          } else {
                                            setError(res.error ?? `Could not pin ${item.code}.`);
                                          }
                                        })
                                        .finally(() => setEduBusy(null));
                                    }}
                                  >
                                    ★ Pin Shelf
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Collapsible 41-Week Plan, Store & Records */}
                      <div className="pm-subcard" style={{ gap: 10 }}>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ width: '100%', justifyContent: 'space-between', fontWeight: 700 }}
                          onClick={() => setShowLegacyPlanRecords((v) => !v)}
                        >
                          <span>41-Week Plan, Course Store &amp; Records</span>
                          <span>{showLegacyPlanRecords ? '▲ Hide' : '▼ Expand'}</span>
                        </button>

                        {showLegacyPlanRecords ? (
                          <div data-testid="pm-plan-records" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                              <div>
                                <div style={{ fontSize: 15, fontWeight: 750 }}>
                                  {currentAcademicWeek
                                    ? `Week ${currentAcademicWeek.weekNumber} (${currentAcademicWeek.plannedTasks ?? 0} tasks)`
                                    : '41-Week Academic Year Ready'}
                                </div>
                                <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                                  {curriculumPlan?.enrollments?.length ?? 0} enrolled courses
                                </div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <span style={{ fontSize: 13, fontWeight: 650 }}>Vacation Break Week</span>
                                <button
                                  type="button"
                                  role="switch"
                                  data-testid="pm-vacation-break-toggle"
                                  aria-checked={Boolean(currentAcademicWeek?.isBreakWeek)}
                                  className={`pm-switch ${currentAcademicWeek?.isBreakWeek ? 'on' : ''}`}
                                  onClick={() => {
                                    const wk = currentAcademicWeek?.weekNumber ?? 1;
                                    const nextBreak = !currentAcademicWeek?.isBreakWeek;
                                    void toggleParentCurriculumBreakWeek(token, wk, {
                                      profileId: child.id,
                                      isBreakWeek: nextBreak,
                                    }).then((res) => {
                                      if (res.ok && res.plan) {
                                        setCurriculumPlan(res.plan);
                                        setStatusNote(
                                          nextBreak
                                            ? `Week ${wk} marked as Vacation Break Week — schedule shifted smoothly.`
                                            : `Week ${wk} resumed as an active school week.`
                                        );
                                      } else {
                                        setError(res.error ?? 'Could not toggle break week.');
                                      }
                                    });
                                  }}
                                >
                                  <span className="pm-switch-knob" />
                                </button>
                              </div>
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                data-testid="pm-open-curriculum-store-btn"
                                className={`xploreos-pill-btn ${curriculumDrawerView === 'store' ? 'xploreos-pill-green' : ''}`}
                                onClick={() => setCurriculumDrawerView((v) => (v === 'store' ? 'closed' : 'store'))}
                              >
                                <BookOpenCheck size={14} />
                                {curriculumDrawerView === 'store' ? 'Hide Curriculum Store' : 'Browse Curriculum Store / Import PDF'}
                              </button>
                              <button
                                type="button"
                                data-testid="pm-open-pacing-drawer-btn"
                                className={`xploreos-pill-btn ${curriculumDrawerView === 'pacing' ? 'xploreos-pill-blue' : ''}`}
                                onClick={() => setCurriculumDrawerView((v) => (v === 'pacing' ? 'closed' : 'pacing'))}
                              >
                                <Calendar size={14} />
                                {curriculumDrawerView === 'pacing' ? 'Hide 41-Week Calendar' : 'Open Full 41-Week Pacing'}
                              </button>
                              <button
                                type="button"
                                data-testid="pm-print-transcript-btn"
                                className="xploreos-pill-btn xploreos-pill-green"
                                onClick={() => {
                                  window.print();
                                  setStatusNote(`Opened Official Transcript Print dialog for ${child.displayName}.`);
                                }}
                              >
                                <Printer size={14} />
                                Print Official PDF
                              </button>
                            </div>

                            {curriculumDrawerView !== 'closed' ? (
                              <ParentCurriculumSection
                                token={token}
                                childId={child.id}
                                childName={child.displayName}
                                view={curriculumDrawerView}
                              />
                            ) : null}

                            <div style={{ fontSize: 13, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                              Weak Keys:{' '}
                              <span className="pm-mono" style={{ color: 'var(--xplore-semantic-warn, #F59E0B)' }}>
                                {typingSkills.weakKeys.length > 0 ? typingSkills.weakKeys.slice(0, 6).join(', ') : 'None flagged'}
                              </span>
                              {typingSkills.accuracyPercent !== null ? ` · ${typingSkills.accuracyPercent}% Accuracy` : ''}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })()}</>
  );
};
