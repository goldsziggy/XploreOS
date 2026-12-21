import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CURRICULUM_SUBJECT_LABELS,
  type CatalogCourseTemplate,
  type CatalogKitTemplate,
  type ChildAcademicPlan,
  type ChildCourseEnrollment,
  type CurriculumSubject,
  type PdfImportResult,
} from '@xploreos/shared';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Calculator,
  Check,
  Cpu,
  FileText,
  FlaskConical,
  Globe,
  Landmark,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  type LucideIcon,
} from 'lucide-react';
import {
  deleteCurriculumEnrollment,
  deliveryBadge,
  enrollCurriculumKit,
  fetchCurriculumCatalog,
  fetchCurriculumPlan,
  FIRST_GRADE_KIT_ID,
  formatUnits,
  formatWeeklyPace,
  importCurriculumPdf,
  publishCurriculumPlan,
  readFileAsBase64,
  saveEnrollSheetValues,
  setStagedProposal,
  subscribeCurriculumPlan,
  WEEKDAY_LABELS,
} from '../utils/curriculum-api';
import { CourseEnrollSheet, type EnrollSheetMode, type EnrollSheetValues } from './CourseEnrollSheet';
import type { ToastSender } from './PiggyBankCard';

export const SUBJECT_ICON: Record<CurriculumSubject, LucideIcon> = {
  language_arts: BookOpen,
  math: Calculator,
  thinking_skills: Brain,
  history: Landmark,
  geography: Globe,
  science: FlaskConical,
  stem: Cpu,
  art: Palette,
};

export const SUBJECT_TONE: Record<CurriculumSubject, string> = {
  language_arts: 'blue',
  math: 'emerald',
  thinking_skills: 'purple',
  history: 'amber',
  geography: 'teal',
  science: 'sky',
  stem: 'sky',
  art: 'rose',
};

const SHORT_SUBJECT: Record<CurriculumSubject, string> = {
  language_arts: 'Language Arts',
  math: 'Math',
  thinking_skills: 'Logic',
  history: 'History',
  geography: 'Geography',
  science: 'Science',
  stem: 'STEM',
  art: 'Art',
};

type FilterId = 'all' | 'kits' | 'ela' | 'math' | 'logic' | 'sci' | 'maker';

const FILTERS: ReadonlyArray<{ id: FilterId; label: string; subjects?: CurriculumSubject[] }> = [
  { id: 'all', label: 'All' },
  { id: 'kits', label: 'Year Kits' },
  { id: 'ela', label: 'ELA', subjects: ['language_arts'] },
  { id: 'math', label: 'Math', subjects: ['math'] },
  { id: 'logic', label: 'Logic', subjects: ['thinking_skills'] },
  { id: 'sci', label: 'Science & Geo', subjects: ['science', 'geography', 'history'] },
  { id: 'maker', label: 'Maker', subjects: ['stem', 'art'] },
];

interface CurriculumStoreProps {
  profileId: string;
  childName?: string;
  connected: boolean;
  onToast: ToastSender;
  onOpenPacing?: () => void;
}

interface SheetState {
  mode: EnrollSheetMode;
  course: CatalogCourseTemplate | null;
  enrollment: ChildCourseEnrollment | null;
}

function courseMatches(course: CatalogCourseTemplate, q: string): boolean {
  if (!q) return true;
  const hay = [
    course.title,
    course.subtitle,
    course.description,
    course.publisherHint,
    course.unitLabel,
    CURRICULUM_SUBJECT_LABELS[course.subject],
    ...(course.tags ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return q
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => hay.includes(term));
}

export const CurriculumStore: React.FC<CurriculumStoreProps> = ({
  profileId,
  childName,
  connected,
  onToast,
  onOpenPacing,
}) => {
  const [kits, setKits] = useState<CatalogKitTemplate[]>([]);
  const [courses, setCourses] = useState<CatalogCourseTemplate[]>([]);
  const [plan, setPlan] = useState<ChildAcademicPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [busyKit, setBusyKit] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<PdfImportResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importWrapRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [catalog, planRes] = await Promise.all([
        fetchCurriculumCatalog(),
        fetchCurriculumPlan(profileId).catch(() => null),
      ]);
      setKits(catalog.kits);
      setCourses(catalog.courses);
      setPlan(planRes?.plan ?? null);
      if (planRes?.pendingProposal) setStagedProposal(planRes.pendingProposal, 'server');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load the curriculum catalog');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    if (connected) void load();
  }, [connected, load]);

  useEffect(
    () =>
      subscribeCurriculumPlan((pid, next) => {
        if (pid !== profileId) return;
        if (next) setPlan(next);
        else void fetchCurriculumPlan(profileId).then((r) => setPlan(r.plan)).catch(() => undefined);
      }),
    [profileId]
  );

  useEffect(() => {
    if (!importOpen) return;
    const onDown = (ev: MouseEvent) => {
      if (importWrapRef.current && !importWrapRef.current.contains(ev.target as Node)) {
        setImportOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [importOpen]);

  const enrolledByCourse = useMemo(() => {
    const map = new Map<string, ChildCourseEnrollment>();
    for (const e of plan?.enrollments ?? []) {
      if (e.active !== false) map.set(e.courseId, e);
    }
    return map;
  }, [plan]);

  const normalizedQuery = query.trim().toLowerCase();
  const activeFilter = FILTERS.find((f) => f.id === filter) ?? FILTERS[0];

  const visibleCourses = useMemo(() => {
    if (filter === 'kits') return [];
    return courses.filter((c) => {
      if (activeFilter.subjects) {
        const subjectHit = activeFilter.subjects.includes(c.subject);
        const makerHit = filter === 'maker' && c.deliveryMode === 'maker_quest';
        if (!subjectHit && !makerHit) return false;
      }
      return courseMatches(c, normalizedQuery);
    });
  }, [courses, filter, activeFilter, normalizedQuery]);

  const featuredKit = useMemo(
    () => kits.find((k) => k.id === FIRST_GRADE_KIT_ID) ?? kits[0] ?? null,
    [kits]
  );

  const visibleKits = useMemo(() => {
    if (filter === 'kits') {
      return kits.filter(
        (k) => !normalizedQuery || `${k.title} ${k.subtitle}`.toLowerCase().includes(normalizedQuery)
      );
    }
    if (filter !== 'all' || !featuredKit) return [];
    if (normalizedQuery && !`${featuredKit.title} ${featuredKit.subtitle}`.toLowerCase().includes(normalizedQuery)) {
      return [];
    }
    return [featuredKit];
  }, [filter, kits, featuredKit, normalizedQuery]);

  const applyPlan = (next: ChildAcademicPlan | null) => {
    if (next) setPlan(next);
    publishCurriculumPlan(profileId, next);
  };

  const handleEnrollKit = async (kit: CatalogKitTemplate) => {
    setBusyKit(kit.id);
    try {
      const res = await enrollCurriculumKit(kit.id, {
        profileId,
        breakWeeks: kit.defaultBreakWeeks,
      });
      applyPlan(res.plan);
      onToast('success', `Enrolled ${childName ?? 'explorer'} in ${kit.title} (${kit.courseIds.length} courses).`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Kit enrollment failed');
    } finally {
      setBusyKit(null);
    }
  };

  const runImport = async (payload: { filename?: string; pdfBase64?: string; useBundledFixture?: boolean }) => {
    setImporting(true);
    setImportOpen(false);
    try {
      const res = await importCurriculumPdf({ profileId, ...payload });
      if (!res.importResult) throw new Error('The PDF could not be parsed');
      setImportResult(res.importResult);
      setStagedProposal(res.importResult.proposal, 'pdf');
      onToast(
        'info',
        `Parsed ${res.importResult.courses.length} courses · ${res.importResult.totalWeeks} weeks. Review the MCP preview to apply.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'PDF import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleFilePicked = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      onToast('error', 'Choose a .pdf curriculum overview file.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      onToast('error', 'PDF is too large (15 MB max).');
      return;
    }
    try {
      const pdfBase64 = await readFileAsBase64(file);
      await runImport({ filename: file.name, pdfBase64 });
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not read the PDF');
    }
  };

  const handleSheetSubmit = async (values: EnrollSheetValues) => {
    if (!sheet) return;
    setSheetBusy(true);
    try {
      const res = await saveEnrollSheetValues({
        profileId,
        mode: sheet.mode,
        courseId: sheet.course?.id,
        enrollmentId: sheet.enrollment?.id,
        values,
      });
      applyPlan(res.plan);
      const label = values.customCourse?.title ?? sheet.enrollment?.title ?? sheet.course?.title ?? 'Course';
      onToast('success', sheet.mode === 'edit' ? `Updated ${label}.` : `Added ${label} to the plan.`);
      setSheet(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save course');
    } finally {
      setSheetBusy(false);
    }
  };

  const renderKitCard = (kit: CatalogKitTemplate, featured: boolean) => {
    const kitCourses = courses.filter((c) => kit.courseIds.includes(c.id));
    const subjects = Array.from(new Set(kitCourses.map((c) => c.subject)));
    const subjectCount = subjects.length || 8;
    const enrolled =
      plan?.kitId === kit.id ||
      (kit.courseIds.length > 0 && kit.courseIds.every((id) => enrolledByCourse.has(id)));
    const iconSubjects: CurriculumSubject[] = (
      subjects.length
        ? subjects
        : (['language_arts', 'math', 'thinking_skills', 'history', 'science'] as CurriculumSubject[])
    ).slice(0, 5);
    const kitNote =
      kit.description?.trim() ||
      (kit.subtitle && !/\b\d+\s*(?:courses?|weeks?|subjects?)\b/i.test(kit.subtitle)
        ? kit.subtitle.trim()
        : '');
    return (
      <article
        key={kit.id}
        className={`cur-kit-hero ${featured ? 'is-featured' : ''}`}
        data-testid="curriculum-kit-hero"
      >
        <span className="cur-kit-badge">{kit.badge ?? `Timberdoodle-Inspired · ${kit.totalWeeks} Weeks`}</span>
        <h3 className="cur-kit-title">{kit.title}</h3>
        <p className="cur-kit-meta">
          {kit.totalWeeks} Weeks · {subjectCount} Subjects · {kit.courseIds.length} Courses · ~
          {Math.round(kit.avgWeeklyTasks)} Tasks/Wk
        </p>
        {kitNote && <p className="cur-kit-sub">{kitNote}</p>}
        <div className="cur-kit-subjects">
          {iconSubjects.map((s) => {
            const Icon = SUBJECT_ICON[s];
            return (
              <span key={s} className="cur-kit-subject">
                <Icon size={17} />
                <span>{SHORT_SUBJECT[s]}</span>
              </span>
            );
          })}
        </div>
        <div className="cur-kit-actions">
          {enrolled ? (
            <>
              <button type="button" className="btn btn-emerald-ghost btn-block cur-kit-cta" disabled>
                <Check size={14} />
                Enrolled
              </button>
              {onOpenPacing && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenPacing}>
                  View Pacing
                  <ArrowRight size={13} />
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              className="btn btn-secondary btn-block cur-kit-cta"
              data-testid="curriculum-kit-enroll-btn"
              disabled={!connected || busyKit !== null}
              onClick={() => void handleEnrollKit(kit)}
            >
              {busyKit === kit.id ? 'Enrolling…' : `Enroll ${kit.courseIds.length} Courses`}
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <section className="panel-card cur-panel" data-testid="curriculum-store-panel" aria-label="Curriculum Store">
      <div className="cur-store-head">
        <div className="cur-store-title-wrap">
          <h2 className="cur-store-title">Curriculum Store</h2>
          <span className="cur-child-pill">
            <span className="cur-child-dot" aria-hidden="true" />
            {childName ?? 'Explorer'}
            {plan ? ` · Week ${plan.currentWeekNumber} of ${plan.totalWeeks}` : ''}
          </span>
        </div>
        <div className="cur-store-actions">
          <div className="cur-import-wrap" ref={importWrapRef}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              data-testid="curriculum-import-pdf-btn"
              aria-haspopup="menu"
              aria-expanded={importOpen}
              disabled={!connected || importing}
              onClick={() => setImportOpen((v) => !v)}
            >
              <FileText size={14} />
              {importing ? 'Parsing…' : 'Import PDF'}
            </button>
            {importOpen && (
              <div className="cur-import-popover" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="cur-import-item"
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={15} />
                  <span>
                    <strong>Choose PDF file…</strong>
                    <small>Year overview or scheduler export</small>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="cur-import-item"
                  data-testid="curriculum-import-sample-btn"
                  onClick={() => void runImport({ useBundledFixture: true, filename: 'sample-first-grade-kit.pdf' })}
                >
                  <Sparkles size={15} />
                  <span>
                    <strong>Load Sample 1st-Grade Kit PDF</strong>
                    <small>41 weeks · 23 courses · instant test</small>
                  </span>
                </button>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={(ev) => void handleFilePicked(ev)}
            />
          </div>
          <button
            type="button"
            className="btn btn-emerald btn-sm"
            data-testid="curriculum-custom-btn"
            disabled={!connected}
            onClick={() => setSheet({ mode: 'custom', course: null, enrollment: null })}
          >
            <Plus size={14} />
            Custom Book / Kit
          </button>
        </div>
      </div>

      <label className="cur-search">
        <Search size={15} className="muted-icon" />
        <input
          type="search"
          value={query}
          placeholder="Search courses, kits, or skills..."
          aria-label="Search curriculum"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>

      <div className="cur-filter-row" role="tablist" aria-label="Curriculum categories">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            className={`cur-filter-pill ${filter === f.id ? 'active' : ''}`}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {importResult && (
        <div className="cur-import-summary" data-testid="curriculum-import-summary">
          <div className="cur-import-summary-head">
            <FileText size={15} />
            <strong>{importResult.kitTitle ?? importResult.title ?? 'Imported curriculum plan'}</strong>
            <button type="button" className="link-btn muted-link" onClick={() => setImportResult(null)}>
              Dismiss
            </button>
          </div>
          <div className="cur-import-stats">
            <span>{importResult.totalWeeks} weeks</span>
            <span>{importResult.totalTasks.toLocaleString()} tasks</span>
            <span>{importResult.courses.length} courses</span>
            <span>{importResult.subjects.length} subjects</span>
            <span>{importResult.matchedCourseCount} auto-linked</span>
            {importResult.customTrackerCount > 0 && <span>{importResult.customTrackerCount} custom trackers</span>}
          </div>
          <p className="cur-import-note">
            Grokbot staged an MCP preview below — nothing changes until you tap <strong>Apply Changes</strong>.
          </p>
        </div>
      )}

      {loading ? (
        <div className="empty-state">Loading curriculum catalog…</div>
      ) : loadError ? (
        <div className="empty-state cur-error">
          <span>{loadError}</span>
          <button type="button" className="btn btn-secondary btn-xs" onClick={() => void load()}>
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      ) : (
        <>
          {visibleKits.length > 0 && (
            <div className="cur-kit-list">{visibleKits.map((k) => renderKitCard(k, k.id === featuredKit?.id))}</div>
          )}

          {filter !== 'kits' && (
            <>
              <div className="cur-grid-caption">
                <span>{activeFilter.id === 'all' ? 'All modules' : activeFilter.label}</span>
                <span className="cur-mono">{visibleCourses.length}</span>
              </div>
              {visibleCourses.length === 0 ? (
                <div className="empty-state">No courses match “{query}”.</div>
              ) : (
                <div className="cur-grid">
                  {visibleCourses.map((course) => {
                    const enrollment = enrolledByCourse.get(course.id) ?? null;
                    const badge = deliveryBadge(course.deliveryMode);
                    const Icon = SUBJECT_ICON[course.subject];
                    const tone = SUBJECT_TONE[course.subject];
                    const days = (enrollment?.weekdays ?? course.defaultWeekdays).map((d) => WEEKDAY_LABELS[d]);
                    const pace = enrollment?.weeklyPace ?? course.defaultWeeklyPace;
                    return (
                      <article
                        key={course.id}
                        className={`cur-card ${enrollment ? 'is-added' : ''}`}
                        data-testid="curriculum-course-card"
                      >
                        <div className={`cur-card-art cur-tone-${tone}`} aria-hidden="true">
                          <Icon size={26} />
                        </div>
                        <div className="cur-card-body">
                          <h4 className="cur-card-title">{course.title}</h4>
                          <div className="cur-card-line">
                            <span className={`cur-badge tone-${badge.tone}`}>{badge.label}</span>
                            <span className="cur-card-units">{formatUnits(course.totalUnits, course.unitLabel)}</span>
                          </div>
                          <div className="cur-card-foot">
                            <span className="cur-card-meta">
                              {SHORT_SUBJECT[course.subject]} ·{' '}
                              {days.length > 0 && days.length < 5 ? days.join('–') : formatWeeklyPace(pace)}
                            </span>
                            <button
                              type="button"
                              className={`cur-add-pill ${enrollment ? 'added' : ''}`}
                              disabled={!connected}
                              aria-label={enrollment ? `Edit ${course.title}` : `Add ${course.title}`}
                              onClick={() =>
                                setSheet({ mode: enrollment ? 'edit' : 'add', course, enrollment })
                              }
                            >
                              {enrollment ? (
                                <>
                                  Added <Check size={11} />
                                </>
                              ) : (
                                <>
                                  <Plus size={11} /> Add
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      <CourseEnrollSheet
        open={sheet !== null}
        mode={sheet?.mode ?? 'add'}
        course={sheet?.course}
        enrollment={sheet?.enrollment}
        childName={childName}
        busy={sheetBusy}
        onClose={() => setSheet(null)}
        onSubmit={handleSheetSubmit}
        onUnenroll={
          sheet?.enrollment
            ? async () => {
                const target = sheet.enrollment;
                if (!target) return;
                setSheetBusy(true);
                try {
                  const res = await deleteCurriculumEnrollment(target.id, profileId);
                  applyPlan(res.plan);
                  onToast('success', `Removed ${target.title}.`);
                  setSheet(null);
                } catch (err) {
                  onToast('error', err instanceof Error ? err.message : 'Unenroll failed');
                } finally {
                  setSheetBusy(false);
                }
              }
            : undefined
        }
      />
    </section>
  );
};
