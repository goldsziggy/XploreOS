import React, { useMemo, useState } from 'react';
import {
  EDUCATION_GRADE_BANDS,
  EDUCATION_GRADE_LABELS,
  EDUCATION_SUBJECT_META,
  type AdminEducationCenterState,
  type AppManifest,
  type ChildGradeCuration,
  type EducationGradeBand,
  type EducationSubjectSlug,
  type SubjectCompassCuration,
} from '@xploreos/shared';
import {
  BookOpen,
  Calculator,
  Calendar,
  ChevronDown,
  ChevronUp,
  Coins,
  Cpu,
  Globe2,
  GraduationCap,
  Microscope,
  PenTool,
  Sparkles,
  Star,
} from 'lucide-react';
import { seedStarterOerWorksheet, updateAdminEducationGrades } from '../api';
import type { ToastSender } from './PiggyBankCard';
import { PlanAndRecordsView } from './PlanAndRecordsView';
import {
  SubjectCompassRulesEditor,
  type ScopedWorksheetTarget,
} from './SubjectCompassRulesEditor';

const DISPLAY_SUBJECT_ORDER: readonly EducationSubjectSlug[] = [
  'math',
  'reading_ela',
  'science',
  'history_geo',
  'writing',
  'logic_coding',
];

function SubjectIcon({ slug }: { slug: EducationSubjectSlug }) {
  switch (slug) {
    case 'math':
      return <Calculator size={18} />;
    case 'reading_ela':
      return <BookOpen size={18} />;
    case 'science':
      return <Microscope size={18} />;
    case 'history_geo':
      return <Globe2 size={18} />;
    case 'writing':
      return <PenTool size={18} />;
    case 'logic_coding':
      return <Cpu size={18} />;
  }
}

function buildFallbackCuration(
  childId: string,
  gradeBand: EducationGradeBand,
  subject: EducationSubjectSlug
): SubjectCompassCuration {
  return {
    childId,
    gradeBand,
    subject,
    enabled: subject === 'math' || subject === 'reading_ela' || subject === 'science',
    allowKidPractice: subject === 'math' || subject === 'reading_ela',
    quickRules: [],
    compassInstructions: '',
    allowedSkillChips: [],
    rigorTier: 'honors',
    oerSpineId: '',
    updatedAt: new Date(0).toISOString(),
  };
}

export interface EducationCatalogCompassTabProps {
  profileId: string;
  childName: string;
  apps: AppManifest[];
  connected: boolean;
  educationState: AdminEducationCenterState | null;
  loading: boolean;
  onStateChange: (next: AdminEducationCenterState) => void;
  onGenerateSheet: (target: ScopedWorksheetTarget) => void;
  onGenerateWeakKeysWorksheet: (prompt: string) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const EducationCatalogCompassTab: React.FC<EducationCatalogCompassTabProps> = ({
  profileId,
  childName,
  apps,
  connected,
  educationState,
  loading,
  onStateChange,
  onGenerateSheet,
  onGenerateWeakKeysWorksheet,
  onRefresh,
  onToast,
}) => {
  const [selectedGrade, setSelectedGrade] = useState<EducationGradeBand | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<EducationSubjectSlug>('math');
  const [savingGrades, setSavingGrades] = useState(false);
  const [oerFilter, setOerFilter] = useState<'all' | '1' | '2'>('all');
  const [oerBusyKey, setOerBusyKey] = useState<string | null>(null);
  const [planDisclosureOpen, setPlanDisclosureOpen] = useState(false);

  const grades: ChildGradeCuration[] = useMemo(() => {
    const existing = educationState?.grades ?? [];
    return EDUCATION_GRADE_BANDS.map((band) => {
      const found = existing.find((g) => g.gradeBand === band);
      if (found) return found;
      return {
        childId: profileId,
        gradeBand: band,
        enabled: band === '1',
        isPrimary: band === '1',
        labelTag: band === '1' ? 'Core' : 'Stretch',
      };
    });
  }, [educationState?.grades, profileId]);

  const enabledGrades = useMemo(() => grades.filter((g) => g.enabled), [grades]);
  const primaryGrade = useMemo(
    () => grades.find((g) => g.enabled && g.isPrimary)?.gradeBand ?? enabledGrades[0]?.gradeBand ?? '1',
    [grades, enabledGrades]
  );

  const activeGrade: EducationGradeBand = useMemo(() => {
    if (selectedGrade && grades.some((g) => g.gradeBand === selectedGrade && g.enabled)) {
      return selectedGrade;
    }
    return primaryGrade;
  }, [selectedGrade, grades, primaryGrade]);

  const subjectCurationsForActiveGrade = useMemo(() => {
    const rawList = educationState?.curationsByGrade?.[activeGrade] ?? [];
    const bySlug = new Map<EducationSubjectSlug, SubjectCompassCuration>();
    for (const item of rawList) {
      bySlug.set(item.subject, item);
    }
    return DISPLAY_SUBJECT_ORDER.map(
      (slug) => bySlug.get(slug) ?? buildFallbackCuration(profileId, activeGrade, slug)
    );
  }, [educationState?.curationsByGrade, activeGrade, profileId]);

  const activeSubjectCuration =
    subjectCurationsForActiveGrade.find((c) => c.subject === selectedSubject) ??
    subjectCurationsForActiveGrade[0];

  const persistGrades = async (
    nextGrades: ChildGradeCuration[],
    toastMessage: string
  ) => {
    if (!profileId) return;
    const previousState = educationState;
    if (educationState) {
      onStateChange({ ...educationState, grades: nextGrades });
    }
    setSavingGrades(true);
    try {
      const updated = await updateAdminEducationGrades(profileId, {
        grades: nextGrades.map((g) => ({
          gradeBand: g.gradeBand,
          enabled: g.enabled,
          isPrimary: g.isPrimary,
          labelTag: g.labelTag,
        })),
      });
      onStateChange(updated);
      onToast('success', toastMessage);
    } catch (err) {
      if (previousState) onStateChange(previousState);
      onToast('error', err instanceof Error ? err.message : 'Could not update enabled grades');
    } finally {
      setSavingGrades(false);
    }
  };

  const handleToggleGrade = (band: EducationGradeBand) => {
    const target = grades.find((g) => g.gradeBand === band);
    if (!target) return;
    if (target.enabled && enabledGrades.length <= 1) {
      onToast('info', 'At least one grade must stay enabled.');
      return;
    }

    const togglingOn = !target.enabled;
    const nextGrades = grades.map((g) => {
      if (g.gradeBand !== band) return g;
      return {
        ...g,
        enabled: togglingOn,
        isPrimary: togglingOn ? g.isPrimary : false,
        labelTag: togglingOn ? (g.isPrimary ? 'Core' : 'Stretch') : g.labelTag,
      } as ChildGradeCuration;
    });

    // Ensure one enabled grade stays primary
    if (!nextGrades.some((g) => g.enabled && g.isPrimary)) {
      const firstEnabled = nextGrades.find((g) => g.enabled);
      if (firstEnabled) {
        firstEnabled.isPrimary = true;
        firstEnabled.labelTag = 'Core';
      }
    }

    if (togglingOn) {
      setSelectedGrade(band);
    }
    const label = EDUCATION_GRADE_LABELS[band];
    void persistGrades(
      nextGrades,
      togglingOn
        ? `${label} enabled for ${childName}.`
        : `${label} turned off for ${childName}.`
    );
  };

  const handleSetPrimaryGrade = (band: EducationGradeBand, ev: React.MouseEvent) => {
    ev.stopPropagation();
    const nextGrades: ChildGradeCuration[] = grades.map((g) => {
      if (g.gradeBand === band) {
        return { ...g, enabled: true, isPrimary: true, labelTag: 'Core' };
      }
      return {
        ...g,
        isPrimary: false,
        labelTag: g.enabled ? 'Stretch' : g.labelTag,
      };
    });
    setSelectedGrade(band);
    void persistGrades(
      nextGrades,
      `${EDUCATION_GRADE_LABELS[band]} set as Primary Grade for ${childName}.`
    );
  };

  const handleSubjectCurationUpdated = (nextCuration: SubjectCompassCuration) => {
    if (!educationState) return;
    const currentList = educationState.curationsByGrade[nextCuration.gradeBand] ?? [];
    const exists = currentList.some((c) => c.subject === nextCuration.subject);
    const updatedList = exists
      ? currentList.map((c) => (c.subject === nextCuration.subject ? nextCuration : c))
      : [...currentList, nextCuration];
    onStateChange({
      ...educationState,
      curationsByGrade: {
        ...educationState.curationsByGrade,
        [nextCuration.gradeBand]: updatedList,
      },
    });
  };

  const handleSeedOer = async (
    code: string,
    delivery: 'assign_today' | 'pin_practice_shelf'
  ) => {
    if (!profileId) return;
    const key = `${code}:${delivery}`;
    setOerBusyKey(key);
    try {
      const res = await seedStarterOerWorksheet(profileId, {
        blueprintCode: code,
        delivery,
      });
      if (res.state) onStateChange(res.state);
      onToast(
        'success',
        delivery === 'assign_today'
          ? `Assigned Honors OER ${code} to ${childName}'s Today Desk (+15c)!`
          : `Pinned Honors OER ${code} to ${childName}'s Practice Shelf!`
      );
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Could not seed ${code}`);
    } finally {
      setOerBusyKey(null);
    }
  };

  const handleEnrollHonorsSpine = async () => {
    if (!profileId) return;
    setOerBusyKey('enroll_spine');
    try {
      const spineGrade: EducationGradeBand = activeGrade === '2' ? '2' : '1';
      const res = await seedStarterOerWorksheet(profileId, {
        gradeBand: spineGrade,
        enrollSpine: true,
      });
      if (res.state) onStateChange(res.state);
      onToast(
        'success',
        `Enrolled ${childName} in the 41-Week Grade ${spineGrade} Honors Spine!`
      );
      void onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not enroll Honors spine');
    } finally {
      setOerBusyKey(null);
    }
  };

  const filteredOerCatalog = useMemo(() => {
    const list = educationState?.starterOerCatalog ?? [];
    if (oerFilter === 'all') return list;
    return list.filter((item) => item.gradeBand === oerFilter);
  }, [educationState?.starterOerCatalog, oerFilter]);

  return (
    <div className="edu-catalog-stack" data-testid="education-catalog-compass-tab">
      {/* =====================================================================
          1. ENABLED GRADES FOR <NAME> (Mock 35 Left Top)
         ===================================================================== */}
      <article className="ts09-card edu-grades-card" data-testid="edu-enabled-grades-card">
        <div className="ts09-kicker-row">
          <span className="ts09-kicker">
            ENABLED GRADES FOR {childName.toUpperCase()}
          </span>
          {savingGrades && <span className="ts09-mono-muted">Saving…</span>}
        </div>

        <div className="edu-grades-row" role="group" aria-label={`Enabled grades for ${childName}`}>
          {grades.map((g) => {
            const label = EDUCATION_GRADE_LABELS[g.gradeBand];
            const isPrimary = g.enabled && g.isPrimary;
            const isStretch = g.enabled && !g.isPrimary;
            const pillClass = [
              'edu-grade-pill',
              isPrimary ? 'is-primary' : isStretch ? 'is-stretch' : 'is-disabled',
            ].join(' ');

            return (
              <div key={g.gradeBand} className="edu-grade-pill-wrap">
                <button
                  type="button"
                  className={pillClass}
                  data-testid={`grade-pill-${g.gradeBand}`}
                  aria-pressed={g.enabled}
                  disabled={!connected || savingGrades}
                  onClick={() => handleToggleGrade(g.gradeBand)}
                >
                  <span>
                    {label}
                    {isPrimary ? ' ★' : isStretch ? ` ${g.labelTag ?? 'Stretch'}` : ''}
                  </span>
                </button>
                {isStretch && (
                  <button
                    type="button"
                    className="edu-grade-star-btn"
                    data-testid={`grade-primary-btn-${g.gradeBand}`}
                    title={`Set ${label} as Primary Grade`}
                    aria-label={`Set ${label} as Primary Grade`}
                    disabled={!connected || savingGrades}
                    onClick={(ev) => handleSetPrimaryGrade(g.gradeBand, ev)}
                  >
                    <Star size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Grade Inspector Strip when configuring multiple enabled grades */}
        {enabledGrades.length > 1 && (
          <div className="edu-grade-selector-strip" role="tablist" aria-label="Inspect grade subjects">
            <span className="edu-grade-selector-label">Configure:</span>
            {enabledGrades.map((g) => {
              const isSelected = activeGrade === g.gradeBand;
              return (
                <button
                  key={g.gradeBand}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  className={`edu-grade-inspect-tab ${isSelected ? 'is-active' : ''}`}
                  data-testid={`grade-inspect-${g.gradeBand}`}
                  onClick={() => setSelectedGrade(g.gradeBand)}
                >
                  {EDUCATION_GRADE_LABELS[g.gradeBand]}
                  {g.isPrimary ? ' ★' : ''}
                </button>
              );
            })}
          </div>
        )}
      </article>

      {/* =====================================================================
          2. 2-COLUMN SUBJECT SQUIRCLE GRID + EXPANDED COMPASS RULES DRAWER
         ===================================================================== */}
      <article className="ts09-card edu-subjects-card" data-testid="edu-subjects-card">
        <div className="ts09-kicker-row">
          <span className="ts09-kicker">
            {EDUCATION_GRADE_LABELS[activeGrade].toUpperCase()} SUBJECTS
          </span>
          {loading && <span className="ts09-mono-muted">Syncing…</span>}
        </div>

        <div className="edu-subject-grid">
          {subjectCurationsForActiveGrade.map((cur) => {
            const meta = EDUCATION_SUBJECT_META[cur.subject];
            const isSelected = activeSubjectCuration?.subject === cur.subject;
            const ruleCount = cur.quickRules.length;
            const statusText = cur.enabled
              ? ruleCount > 0
                ? `ON · ${ruleCount} ${ruleCount === 1 ? 'Rule' : 'Rules'} Active`
                : 'ON'
              : 'OFF';

            return (
              <button
                key={cur.subject}
                type="button"
                className={`edu-subject-squircle ${isSelected ? 'is-selected' : ''} ${
                  cur.enabled ? 'is-enabled' : 'is-off'
                }`}
                data-testid={`subject-card-${cur.subject}`}
                aria-expanded={isSelected}
                onClick={() => setSelectedSubject(cur.subject)}
              >
                <div className="edu-subject-squircle-head">
                  <span
                    className="edu-subject-icon-box"
                    style={{ borderColor: cur.enabled ? meta.accentColor : undefined }}
                  >
                    <SubjectIcon slug={cur.subject} />
                  </span>
                  <span className="edu-subject-name">{meta.label}</span>
                </div>

                <div className="edu-subject-badges">
                  <span className={`edu-subject-status-pill ${cur.enabled ? 'is-on' : 'is-off'}`}>
                    {statusText}
                  </span>
                  {cur.enabled && cur.allowKidPractice && (
                    <span className="edu-kid-practice-chip">Kid Practice</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {activeSubjectCuration && (
          <SubjectCompassRulesEditor
            childId={profileId}
            childName={childName}
            curation={activeSubjectCuration}
            connected={connected}
            onUpdated={handleSubjectCurationUpdated}
            onGenerateSheet={onGenerateSheet}
            onToast={onToast}
          />
        )}
      </article>

      {/* =====================================================================
          3. HONORS STARTER OER PACK QUICK-SHELF (Grades 1–2, G1-M1..G2-H1)
         ===================================================================== */}
      <article className="ts09-card edu-oer-card" data-testid="edu-honors-oer-shelf">
        <div className="edu-oer-header">
          <div>
            <span className="ts09-kicker">HONORS STARTER OER PACKS · CC BY 4.0</span>
            <p className="edu-oer-sub">
              8 ready-to-assign Grades 1–2 Honors worksheets with vector visuals &amp; Socratic keys.
            </p>
          </div>
          <button
            type="button"
            className="ts09-tactile-btn ts09-btn-surface edu-spine-enroll-btn"
            data-testid="oer-enroll-spine-btn"
            disabled={!connected || oerBusyKey !== null}
            onClick={() => void handleEnrollHonorsSpine()}
          >
            <GraduationCap size={15} />
            <span>
              {oerBusyKey === 'enroll_spine' ? 'Enrolling…' : 'Enroll 41-Week Honors Spine'}
            </span>
          </button>
        </div>

        <div className="edu-oer-filter-row" role="tablist" aria-label="Filter Honors OER packs by grade">
          {(
            [
              { id: 'all', label: 'All (8)' },
              { id: '1', label: 'Grade 1' },
              { id: '2', label: 'Grade 2' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={oerFilter === f.id}
              className={`edu-oer-filter-pill ${oerFilter === f.id ? 'is-active' : ''}`}
              onClick={() => setOerFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {filteredOerCatalog.length === 0 ? (
          <div className="ts09-empty-muted">
            Starter OER catalog loads automatically once connected to xploreos-agent.
          </div>
        ) : (
          <div className="edu-oer-grid">
            {filteredOerCatalog.map((item) => {
              const subjMeta = EDUCATION_SUBJECT_META[item.subject];
              const assignBusy = oerBusyKey === `${item.code}:assign_today`;
              const pinBusy = oerBusyKey === `${item.code}:pin_practice_shelf`;

              return (
                <div
                  key={item.id}
                  className="edu-oer-item"
                  data-testid={`oer-card-${item.code}`}
                >
                  <div className="edu-oer-item-top">
                    <span className="edu-oer-code-pill">{item.code}</span>
                    <span className="edu-oer-subject-tag">
                      {EDUCATION_GRADE_LABELS[item.gradeBand]} · {subjMeta?.shortLabel ?? item.subject}
                    </span>
                  </div>

                  <h3 className="edu-oer-item-title">{item.title}</h3>
                  {item.subtitle && <p className="edu-oer-item-desc">{item.subtitle}</p>}

                  <div className="edu-oer-meta-line">
                    <span>{item.oerAttribution}</span>
                    {item.standardsCodes.length > 0 && (
                      <span className="edu-oer-std">{item.standardsCodes.slice(0, 2).join(' · ')}</span>
                    )}
                  </div>

                  <div className="edu-oer-actions">
                    <button
                      type="button"
                      className="ts09-tactile-btn ts09-btn-emerald edu-oer-action-btn"
                      data-testid={`oer-assign-${item.code}`}
                      disabled={!connected || oerBusyKey !== null}
                      onClick={() => void handleSeedOer(item.code, 'assign_today')}
                    >
                      <Coins size={14} />
                      <span>{assignBusy ? 'Assigning…' : 'Assign to Today · +15c'}</span>
                    </button>

                    <button
                      type="button"
                      className="ts09-tactile-btn ts09-btn-surface edu-oer-action-btn"
                      data-testid={`oer-pin-${item.code}`}
                      disabled={!connected || oerBusyKey !== null}
                      onClick={() => void handleSeedOer(item.code, 'pin_practice_shelf')}
                    >
                      <Star size={14} />
                      <span>{pinBusy ? 'Pinning…' : 'Pin to Practice Shelf'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </article>

      {/* =====================================================================
          4. COLLAPSIBLE 41-WEEK PLAN, COURSE STORE & RECORDS DISCLOSURE
         ===================================================================== */}
      <article className="ts09-card edu-disclosure-card">
        <button
          type="button"
          className="edu-disclosure-trigger"
          data-testid="edu-plan-records-disclosure"
          aria-expanded={planDisclosureOpen}
          onClick={() => setPlanDisclosureOpen((v) => !v)}
        >
          <span className="edu-disclosure-left">
            <Calendar size={17} />
            <span>
              <strong>41-Week Plan, Course Store &amp; Records</strong>
              <small className="edu-disclosure-sub">
                Weekly pacing, vacation breaks, typing weak keys &amp; transcripts
              </small>
            </span>
          </span>
          {planDisclosureOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        <div className={planDisclosureOpen ? 'edu-disclosure-body' : 'ts09-records-print-mount'}>
          <PlanAndRecordsView
            profileId={profileId}
            childName={childName}
            apps={apps}
            connected={connected}
            onGenerateWeakKeysWorksheet={onGenerateWeakKeysWorksheet}
            onToast={onToast}
          />
        </div>
      </article>
    </div>
  );
};
