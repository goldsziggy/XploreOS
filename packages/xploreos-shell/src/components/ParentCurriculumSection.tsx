import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AcademicWeekSummary,
  CatalogCourseTemplate,
  CatalogKitTemplate,
  ChildAcademicPlan,
  ChildCourseEnrollment,
  CurriculumDeliveryMode,
  CurriculumSubject,
  CurriculumWeekday,
  McpAuditEntry,
  PdfImportResult,
  ScheduleMutationDiff,
} from '@xploreos/shared';
import { CURRICULUM_SUBJECT_LABELS, CURRICULUM_SUBJECTS } from '@xploreos/shared';
import {
  ArrowDown,
  ArrowUp,
  Check,
  FileText,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  applyParentCurriculumProposal,
  cancelParentCurriculumProposal,
  deleteParentCurriculumEnrollment,
  enrollParentCurriculumCourse,
  enrollParentCurriculumKit,
  fetchParentCurriculumCatalog,
  fetchParentCurriculumPlan,
  importParentCurriculumPdf,
  proposeParentCurriculumMcp,
  toggleParentCurriculumBreakWeek,
  updateParentCurriculumEnrollment,
} from '../utils/curriculum-api';

/* ============================================================================
 * On-Device Parent Mode · Curriculum Store & 41-Week Pacing (Workspace 3)
 * Uses --xplore-* theme variables for obsidian / toybox / fieldcraft / maker.
 * Zero backdrop-filter. Parent-token gated helpers from ../utils/curriculum-api.
 * ============================================================================ */

export type ParentCurriculumView = 'store' | 'pacing';

interface ParentCurriculumSectionProps {
  token: string;
  childId: string;
  childName?: string;
  view: ParentCurriculumView;
}

const FIRST_GRADE_KIT_ID = 'kit-first-grade-2026';
const WEEKDAYS: CurriculumWeekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
const DAY_LABEL: Record<CurriculumWeekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri' };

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

const SUBJECT_EMOJI: Record<CurriculumSubject, string> = {
  language_arts: '📖',
  math: '➗',
  thinking_skills: '🧩',
  history: '🏛️',
  geography: '🧭',
  science: '🔬',
  stem: '⚙️',
  art: '🎨',
};

function fmtPace(pace: number): string {
  if (!Number.isFinite(pace) || pace <= 0) return 'As needed';
  if (pace < 1) return Math.round(pace * 4) <= 1 ? '1/month' : `${Math.round(pace * 4)}/month`;
  return `${Number.isInteger(pace) ? pace : pace.toFixed(1)}/wk`;
}

function fmtUnits(total: number | null | undefined, label: string): string {
  return total === null || total === undefined ? 'Unlimited' : `${total} ${label}`;
}

function fmtWeekStart(iso: string | undefined): string {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function deliveryBadge(mode: CurriculumDeliveryMode): { label: string; tone: 'ok' | 'warn' | 'maker' } {
  if (mode === 'hybrid_companion') return { label: 'HYBRID', tone: 'warn' };
  if (mode === 'maker_quest') return { label: 'MAKER', tone: 'maker' };
  return { label: 'OS APP', tone: 'ok' };
}

function isFridayProject(e: ChildCourseEnrollment): boolean {
  return e.projectSlot === 'friday-craft' || e.pacingModel === 'sequential_project';
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

interface AddDraft {
  course: CatalogCourseTemplate | null;
  enrollment: ChildCourseEnrollment | null;
  custom: boolean;
  pace: number;
  weekdays: CurriculumWeekday[];
  coins: number;
  title: string;
  subject: CurriculumSubject;
  units: string;
  unitLabel: string;
  delivery: CurriculumDeliveryMode;
}

function draftFor(
  course: CatalogCourseTemplate | null,
  enrollment: ChildCourseEnrollment | null,
  custom = false
): AddDraft {
  return {
    course,
    enrollment,
    custom,
    pace: enrollment?.weeklyPace ?? course?.defaultWeeklyPace ?? 3,
    weekdays: [...(enrollment?.weekdays ?? course?.defaultWeekdays ?? [])],
    coins: enrollment?.rewardCoins ?? course?.rewardCoins ?? 15,
    title: '',
    subject: 'language_arts',
    units: '',
    unitLabel: 'pages',
    delivery: 'hybrid_companion',
  };
}

export const ParentCurriculumSection: React.FC<ParentCurriculumSectionProps> = ({ token, childId, childName, view }) => {
  const [kits, setKits] = useState<CatalogKitTemplate[]>([]);
  const [courses, setCourses] = useState<CatalogCourseTemplate[]>([]);
  const [plan, setPlan] = useState<ChildAcademicPlan | null>(null);
  const [proposal, setProposal] = useState<ScheduleMutationDiff | null>(null);
  const [audit, setAudit] = useState<McpAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterId>('all');
  const [draft, setDraft] = useState<AddDraft | null>(null);
  const [importResult, setImportResult] = useState<PdfImportResult | null>(null);
  const [commandText, setCommandText] = useState('');
  const [expanded, setExpanded] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const name = childName?.trim() || 'Explorer';

  const say = (tone: 'ok' | 'error' | 'info', text: string) => setNote({ tone, text });

  const reload = useCallback(async () => {
    setLoading(true);
    const [catalogRes, planRes] = await Promise.all([
      fetchParentCurriculumCatalog(token),
      fetchParentCurriculumPlan(token, childId),
    ]);
    if (catalogRes.ok) {
      setKits(catalogRes.kits ?? []);
      setCourses(catalogRes.courses ?? []);
    } else {
      say('error', catalogRes.error);
    }
    if (planRes.ok) {
      setPlan(planRes.plan ?? null);
      setAudit(planRes.audit ?? []);
      setProposal(planRes.pendingProposal && planRes.pendingProposal.status === 'pending' ? planRes.pendingProposal : null);
    }
    setLoading(false);
  }, [token, childId]);

  useEffect(() => {
    setNote(null);
    setDraft(null);
    void reload();
  }, [reload]);

  useEffect(() => {
    if (view !== 'pacing' || !plan || expanded) return;
    const strip = stripRef.current;
    const tile = strip?.querySelector<HTMLElement>(`[data-week="${plan.currentWeekNumber}"]`);
    if (strip && tile) strip.scrollLeft = Math.max(0, tile.offsetLeft - strip.offsetLeft - 12);
  }, [view, plan?.currentWeekNumber, expanded]);

  const enrolledByCourse = useMemo(() => {
    const map = new Map<string, ChildCourseEnrollment>();
    for (const e of plan?.enrollments ?? []) if (e.active !== false) map.set(e.courseId, e);
    return map;
  }, [plan]);

  const featuredKit = kits.find((k) => k.id === FIRST_GRADE_KIT_ID) ?? kits[0] ?? null;
  const activeFilter = FILTERS.find((f) => f.id === filter) ?? FILTERS[0];
  const q = query.trim().toLowerCase();

  const visibleCourses = useMemo(() => {
    if (filter === 'kits') return [];
    return courses.filter((c) => {
      if (activeFilter.subjects && !activeFilter.subjects.includes(c.subject) && !(filter === 'maker' && c.deliveryMode === 'maker_quest')) {
        return false;
      }
      if (!q) return true;
      const hay = `${c.title} ${c.subtitle ?? ''} ${c.description ?? ''} ${CURRICULUM_SUBJECT_LABELS[c.subject]} ${(c.tags ?? []).join(' ')}`.toLowerCase();
      return q.split(/\s+/).every((t) => hay.includes(t));
    });
  }, [courses, filter, activeFilter, q]);

  const visibleKits = filter === 'kits' ? kits : filter === 'all' && featuredKit ? [featuredKit] : [];

  const weeks: AcademicWeekSummary[] = useMemo(
    () => [...(plan?.weeks ?? [])].sort((a, b) => a.weekNumber - b.weekNumber),
    [plan]
  );
  const coursesList = (plan?.enrollments ?? []).filter((e) => e.active !== false && !isFridayProject(e));
  const projectQueue = (plan?.enrollments ?? [])
    .filter((e) => e.active !== false && isFridayProject(e))
    .sort((a, b) => a.projectOrder - b.projectOrder || a.title.localeCompare(b.title));
  const load = plan?.weekdayLoad ?? { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0 };
  const loadValues = WEEKDAYS.map((d) => load[d] ?? 0);
  const loadTotal = loadValues.reduce((a, b) => a + b, 0);
  const loadMax = Math.max(1, ...loadValues);
  const balanced = loadTotal > 0 && Math.max(...loadValues) - Math.min(...loadValues) <= 1;

  const run = async <T extends { ok: boolean; error?: string }>(key: string, fn: () => Promise<T>): Promise<T | null> => {
    setBusy(key);
    try {
      const res = await fn();
      if (!res.ok) {
        say('error', res.error ?? 'Something went wrong');
        return null;
      }
      return res;
    } finally {
      setBusy(null);
    }
  };

  const enrollKit = async (kit: CatalogKitTemplate) => {
    const res = await run(`kit-${kit.id}`, () =>
      enrollParentCurriculumKit(token, kit.id, { profileId: childId, breakWeeks: kit.defaultBreakWeeks })
    );
    if (res?.ok) {
      setPlan(res.plan ?? plan);
      say('ok', `Enrolled ${name} in ${kit.title} (${kit.courseIds.length} courses).`);
    }
  };

  const runImport = async (payload: { filename?: string; pdfBase64?: string; useBundledFixture?: boolean }) => {
    const res = await run('import', () => importParentCurriculumPdf(token, { profileId: childId, ...payload }));
    if (res?.ok && res.importResult) {
      setImportResult(res.importResult);
      setProposal(res.importResult.proposal ?? null);
      say('info', `Parsed ${res.importResult.courses.length} courses · ${res.importResult.totalWeeks} weeks. Review the preview to apply.`);
    }
  };

  const onFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      say('error', 'Choose a .pdf curriculum overview file.');
      return;
    }
    try {
      await runImport({ filename: file.name, pdfBase64: await readFileAsBase64(file) });
    } catch (err) {
      say('error', err instanceof Error ? err.message : 'Could not read the PDF');
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    if (draft.custom && !draft.title.trim()) {
      say('error', 'Enter a title for the custom book or kit.');
      return;
    }
    const units = Number.parseInt(draft.units, 10);
    const finite = Number.isFinite(units) && units > 0;
    const shared = { profileId: childId, weeklyPace: draft.pace, weekdays: draft.weekdays, rewardCoins: draft.coins };
    const res = await run('draft', () =>
      draft.enrollment
        ? updateParentCurriculumEnrollment(token, draft.enrollment.id, shared)
        : enrollParentCurriculumCourse(token, {
            ...shared,
            ...(draft.custom
              ? {
                  customCourse: {
                    title: draft.title.trim(),
                    subject: draft.subject,
                    totalUnits: finite ? units : null,
                    unitLabel: draft.unitLabel.trim() || 'pages',
                    deliveryMode: draft.delivery,
                    pacingModel: finite ? 'finite_units' : 'unlimited_skill',
                    publisherHint: 'Custom physical workbook / kit',
                  },
                }
              : { courseId: draft.course?.id }),
          })
    );
    if (res?.ok) {
      setPlan(res.plan ?? plan);
      const label = draft.custom ? draft.title.trim() : draft.enrollment?.title ?? draft.course?.title ?? 'Course';
      say('ok', draft.enrollment ? `Updated ${label}.` : `Added ${label} to ${name}’s plan.`);
      setDraft(null);
    }
  };

  const unenroll = async (e: ChildCourseEnrollment) => {
    const res = await run(`del-${e.id}`, () => deleteParentCurriculumEnrollment(token, e.id, childId));
    if (res?.ok) {
      setPlan(res.plan ?? plan);
      setDraft(null);
      say('ok', `Removed ${e.title}.`);
    }
  };

  const toggleBreak = async (w: AcademicWeekSummary) => {
    const res = await run(`week-${w.weekNumber}`, () =>
      toggleParentCurriculumBreakWeek(token, w.weekNumber, {
        profileId: childId,
        isBreakWeek: !w.isBreakWeek,
        breakReason: !w.isBreakWeek ? 'Vacation Break' : undefined,
      })
    );
    if (res?.ok) {
      setPlan(res.plan ?? plan);
      say('ok', w.isBreakWeek ? `Week ${w.weekNumber} is a school week again.` : `Week ${w.weekNumber} is now a Vacation Break.`);
    }
  };

  const propose = async (payload: { commandText?: string; toolName?: string; args?: Record<string, unknown> }) => {
    const res = await run('propose', () => proposeParentCurriculumMcp(token, { profileId: childId, ...payload }));
    if (res?.ok && res.proposal) {
      setProposal(res.proposal);
      setCommandText('');
      say('info', 'Compass staged a preview — nothing changes until you apply it.');
    }
  };

  const applyProposal = async () => {
    if (!proposal) return;
    const res = await run('apply', () => applyParentCurriculumProposal(token, proposal.proposalId));
    if (res?.ok) {
      setProposal(null);
      setImportResult(null);
      if (res.plan) setPlan(res.plan);
      else void reload();
      say('ok', `Changes applied to ${name}’s XploreOS desktop.`);
      const planRes = await fetchParentCurriculumPlan(token, childId);
      if (planRes.ok) setAudit(planRes.audit ?? []);
    }
  };

  const cancelProposal = async () => {
    if (!proposal) return;
    await cancelParentCurriculumProposal(token, proposal.proposalId);
    setProposal(null);
    say('info', 'Preview discarded.');
  };

  const moveProject = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= projectQueue.length) return;
    const reordered = [...projectQueue];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setBusy(`move-${moved.id}`);
    try {
      let latest: ChildAcademicPlan | null = null;
      for (let i = 0; i < reordered.length; i += 1) {
        if (reordered[i].projectOrder === i + 1) continue;
        const res = await updateParentCurriculumEnrollment(token, reordered[i].id, { profileId: childId, projectOrder: i + 1 });
        if (!res.ok) {
          say('error', res.error);
          return;
        }
        latest = res.plan ?? latest;
      }
      if (latest) setPlan(latest);
      say('ok', `${reordered[0]?.title ?? 'Project'} is up next on Fridays.`);
    } finally {
      setBusy(null);
    }
  };

  const renderProposal = () => {
    if (!proposal) return null;
    const before = proposal.weekdayLoadBefore;
    const after = proposal.weekdayLoadAfter;
    return (
      <section className="pcs-mcp" data-testid="parent-mcp-action-preview" aria-live="polite">
        <div className="pcs-mcp-head">
          <span className="pcs-mcp-kicker">
            <Sparkles size={13} /> COMPASS MCP ACTION PREVIEW
          </span>
          <span className="pcs-chip warn">Staged · Not Applied</span>
        </div>
        <p className="pcs-mcp-summary">{proposal.summary}</p>
        <div className="pcs-mcp-calls">
          {proposal.mcpCalls.map((call, i) => (
            <code key={`${call}-${i}`} className="pcs-mcp-call">
              <b>+</b> mcp: {call.replace(/^\s*\+?\s*(\[\s*)?mcp:\s*/i, '').replace(/\]\s*$/, '')}
            </code>
          ))}
        </div>
        <div className="pcs-mcp-load">
          {WEEKDAYS.map((d) => {
            const b = before?.[d] ?? 0;
            const a = after?.[d] ?? 0;
            return (
              <div key={d} className={`pcs-mcp-day ${a !== b ? 'changed' : ''}`}>
                <span>{DAY_LABEL[d]}</span>
                <strong>
                  {a !== b && <s>{b}</s>} {a}
                </strong>
              </div>
            );
          })}
        </div>
        <div className="pcs-mcp-ready">
          <Zap size={13} /> Ready to push to {name}’s XploreOS desktop
        </div>
        <div className="pcs-mcp-actions">
          <button
            type="button"
            className="pcs-btn ok"
            data-testid="parent-mcp-apply-btn"
            disabled={busy !== null || proposal.status !== 'pending'}
            onClick={() => void applyProposal()}
          >
            <Check size={14} /> {busy === 'apply' ? 'Applying…' : 'Apply Changes'}
          </button>
          <button type="button" className="pcs-btn" disabled={busy === 'apply'} onClick={() => void cancelProposal()}>
            <X size={14} /> Cancel
          </button>
        </div>
      </section>
    );
  };

  const renderDraft = () => {
    if (!draft) return null;
    const minPace = draft.pace > 0 && draft.pace < 1 ? draft.pace : 1;
    return (
      <section className="pcs-card pcs-draft" data-testid="parent-course-config">
        <div className="pcs-row-between">
          <strong>
            {draft.custom ? 'Add Custom Book / Kit' : draft.enrollment ? `Edit ${draft.enrollment.title}` : `Add ${draft.course?.title ?? 'Course'}`}
          </strong>
          <button type="button" className="pcs-icon-btn" aria-label="Close" onClick={() => setDraft(null)}>
            <X size={14} />
          </button>
        </div>
        {draft.custom && (
          <div className="pcs-form-grid">
            <label>
              Title
              <input
                className="pcs-input"
                value={draft.title}
                maxLength={80}
                placeholder="e.g. Explode the Code Book 2"
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </label>
            <label>
              Subject
              <select className="pcs-input" value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value as CurriculumSubject })}>
                {CURRICULUM_SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {CURRICULUM_SUBJECT_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Units (blank = unlimited)
              <input
                className="pcs-input"
                type="number"
                min={1}
                value={draft.units}
                onChange={(e) => setDraft({ ...draft, units: e.target.value })}
              />
            </label>
            <label>
              Type
              <select
                className="pcs-input"
                value={draft.delivery}
                onChange={(e) => setDraft({ ...draft, delivery: e.target.value as CurriculumDeliveryMode })}
              >
                <option value="hybrid_companion">Physical Workbook</option>
                <option value="maker_quest">Maker / Craft Kit</option>
              </select>
            </label>
          </div>
        )}
        <div className="pcs-row-between">
          <span>Weekly pace</span>
          <span className="pcs-stepper">
            <button type="button" className="pcs-icon-btn" disabled={draft.pace <= minPace} onClick={() => setDraft({ ...draft, pace: draft.pace <= 1 ? minPace : Math.max(1, Math.round(draft.pace - 1)) })}>
              −
            </button>
            <b className="pcs-mono">{fmtPace(draft.pace)}</b>
            <button type="button" className="pcs-icon-btn" disabled={draft.pace >= 14} onClick={() => setDraft({ ...draft, pace: draft.pace < 1 ? 1 : Math.min(14, Math.round(draft.pace + 1)) })}>
              +
            </button>
          </span>
        </div>
        <div className="pcs-days">
          {WEEKDAYS.map((d) => {
            const on = draft.weekdays.includes(d);
            return (
              <button
                key={d}
                type="button"
                className={`pcs-day ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={() =>
                  setDraft({
                    ...draft,
                    weekdays: on ? draft.weekdays.filter((x) => x !== d) : WEEKDAYS.filter((x) => x === d || draft.weekdays.includes(x)),
                  })
                }
              >
                {DAY_LABEL[d]}
              </button>
            );
          })}
        </div>
        <div className="pcs-row-between">
          <span>Coins per unit</span>
          <span className="pcs-stepper">
            <button type="button" className="pcs-icon-btn" disabled={draft.coins <= 0} onClick={() => setDraft({ ...draft, coins: Math.max(0, draft.coins - 1) })}>
              −
            </button>
            <b className="pcs-mono">+{draft.coins}</b>
            <button type="button" className="pcs-icon-btn" disabled={draft.coins >= 25} onClick={() => setDraft({ ...draft, coins: Math.min(25, draft.coins + 1) })}>
              +
            </button>
          </span>
        </div>
        <div className="pcs-row-end">
          {draft.enrollment && (
            <button type="button" className="pcs-btn danger" disabled={busy !== null} onClick={() => draft.enrollment && void unenroll(draft.enrollment)}>
              <Trash2 size={13} /> Unenroll
            </button>
          )}
          <button type="button" className="pcs-btn ok" disabled={busy !== null} onClick={() => void saveDraft()}>
            <Check size={13} /> {busy === 'draft' ? 'Saving…' : draft.enrollment ? 'Save' : 'Add to Plan'}
          </button>
        </div>
      </section>
    );
  };

  return (
    <div className="pcs-root" data-testid={view === 'store' ? 'parent-curriculum-store' : 'parent-weekly-pacing'}>
      <style>{PCS_CSS}</style>

      <div className="pcs-row-between pcs-head">
        <div className="pcs-title-wrap">
          <h3 className="pcs-title">{view === 'store' ? 'Curriculum Store' : '41-Week Pacing'}</h3>
          <span className="pcs-child">
            <i aria-hidden="true" /> {name}
            {plan ? ` · Week ${plan.currentWeekNumber} of ${plan.totalWeeks}` : ''}
          </span>
        </div>
        <div className="pcs-actions">
          {view === 'store' && (
            <>
              <button type="button" className="pcs-btn" data-testid="parent-import-pdf-btn" disabled={busy !== null} onClick={() => fileRef.current?.click()}>
                <FileText size={13} /> {busy === 'import' ? 'Parsing…' : 'Import PDF'}
              </button>
              <button type="button" className="pcs-btn" disabled={busy !== null} onClick={() => void runImport({ useBundledFixture: true, filename: 'sample-first-grade-kit.pdf' })}>
                <Sparkles size={13} /> Sample 1st-Grade PDF
              </button>
              <button type="button" className="pcs-btn ok" onClick={() => setDraft(draftFor(null, null, true))}>
                <Plus size={13} /> Custom Book / Kit
              </button>
              <input ref={fileRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => void onFile(e)} />
            </>
          )}
          <button type="button" className="pcs-icon-btn" aria-label="Reload" disabled={loading} onClick={() => void reload()}>
            <RefreshCw size={13} />
          </button>
        </div>
      </div>

      {note && (
        <p role="status" className={`pcs-note ${note.tone}`}>
          {note.text}
        </p>
      )}

      {renderProposal()}

      {loading && !plan && courses.length === 0 ? (
        <p className="pcs-muted">Loading curriculum…</p>
      ) : view === 'store' ? (
        <>
          {importResult && (
            <div className="pcs-card pcs-import">
              <strong>{importResult.kitTitle ?? importResult.title ?? 'Imported plan'}</strong>
              <span className="pcs-mono">
                {importResult.totalWeeks} weeks · {importResult.totalTasks} tasks · {importResult.courses.length} courses · {importResult.matchedCourseCount} auto-linked
              </span>
            </div>
          )}

          <label className="pcs-search">
            <Search size={14} />
            <input value={query} placeholder="Search courses, kits, or skills..." onChange={(e) => setQuery(e.target.value)} />
          </label>

          <div className="pcs-filters" role="tablist" aria-label="Curriculum categories">
            {FILTERS.map((f) => (
              <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={`pcs-filter ${filter === f.id ? 'on' : ''}`} onClick={() => setFilter(f.id)}>
                {f.label}
              </button>
            ))}
          </div>

          {renderDraft()}

          {visibleKits.map((kit) => {
            const enrolled = plan?.kitId === kit.id || (kit.courseIds.length > 0 && kit.courseIds.every((id) => enrolledByCourse.has(id)));
            const subjects = new Set(courses.filter((c) => kit.courseIds.includes(c.id)).map((c) => c.subject));
            return (
              <article key={kit.id} className="pcs-card pcs-kit" data-testid="parent-curriculum-kit-hero">
                <span className="pcs-chip ok">{kit.badge ?? `Timberdoodle-Inspired · ${kit.totalWeeks} Weeks`}</span>
                <h4>{kit.title}</h4>
                <p className="pcs-muted">
                  {kit.totalWeeks} Weeks · {subjects.size || 8} Subjects · {kit.courseIds.length} Courses · ~{Math.round(kit.avgWeeklyTasks)} Tasks/Wk
                </p>
                <button type="button" className={`pcs-btn ${enrolled ? '' : 'ok'}`} disabled={enrolled || busy !== null} onClick={() => void enrollKit(kit)}>
                  {enrolled ? 'Enrolled ✓' : busy === `kit-${kit.id}` ? 'Enrolling…' : `Enroll ${kit.courseIds.length} Courses →`}
                </button>
              </article>
            );
          })}

          {filter !== 'kits' && (
            <div className="pcs-grid">
              {visibleCourses.map((course) => {
                const enrollment = enrolledByCourse.get(course.id) ?? null;
                const badge = deliveryBadge(course.deliveryMode);
                return (
                  <article key={course.id} className={`pcs-card pcs-course ${enrollment ? 'added' : ''}`} data-testid="parent-curriculum-course-card">
                    <div className="pcs-course-art" aria-hidden="true">
                      {SUBJECT_EMOJI[course.subject]}
                    </div>
                    <strong className="pcs-course-title">{course.title}</strong>
                    <span className="pcs-course-line">
                      <span className={`pcs-chip ${badge.tone}`}>{badge.label}</span> {fmtUnits(course.totalUnits, course.unitLabel)}
                    </span>
                    <span className="pcs-row-between pcs-course-foot">
                      <span className="pcs-muted">{fmtPace(enrollment?.weeklyPace ?? course.defaultWeeklyPace)}</span>
                      <button
                        type="button"
                        className={`pcs-add ${enrollment ? 'added' : ''}`}
                        onClick={() => setDraft(draftFor(course, enrollment))}
                      >
                        {enrollment ? 'Added ✓' : '+ Add'}
                      </button>
                    </span>
                  </article>
                );
              })}
              {visibleCourses.length === 0 && <p className="pcs-muted">No courses match.</p>}
            </div>
          )}
        </>
      ) : !plan || weeks.length === 0 ? (
        <p className="pcs-muted">No academic plan yet — enroll a Year Kit from the Curriculum Store tab.</p>
      ) : (
        <>
          <section className="pcs-card">
            <div className="pcs-row-between">
              <span className="pcs-kicker">{plan.totalWeeks}-WEEK OVERVIEW</span>
              <button type="button" className="pcs-link" onClick={() => setExpanded((v) => !v)}>
                {expanded ? 'Collapse' : 'Expand'}
              </button>
            </div>
            <div ref={stripRef} className={`pcs-weeks ${expanded ? 'expanded' : ''}`}>
              {weeks.map((w) => (
                <div
                  key={w.weekNumber}
                  data-week={w.weekNumber}
                  data-testid={`parent-week-tile-${w.weekNumber}`}
                  className={`pcs-week ${w.isBreakWeek ? 'break' : ''} ${w.weekNumber === plan.currentWeekNumber ? 'current' : ''}`}
                >
                  <span className="pcs-week-num">Week {w.weekNumber}</span>
                  <strong>{fmtWeekStart(w.startDate) || w.label}</strong>
                  <span className="pcs-week-tasks">{w.isBreakWeek ? `0 tasks · ${w.breakReason || 'Vacation Break'}` : `${w.plannedTasks} tasks`}</span>
                  <button
                    type="button"
                    className={`pcs-week-toggle ${w.isBreakWeek ? 'on' : ''}`}
                    aria-pressed={w.isBreakWeek}
                    disabled={busy !== null}
                    onClick={() => void toggleBreak(w)}
                  >
                    <Sun size={10} /> {w.isBreakWeek ? 'Break' : 'Break?'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          <div className="pcs-two">
            <section className="pcs-card">
              <span className="pcs-kicker">WEEKLY TASK LOAD · {loadTotal} TASKS</span>
              <div className="pcs-bars">
                {WEEKDAYS.map((d, i) => (
                  <div key={d} className="pcs-bar-col">
                    <b>{loadValues[i]}</b>
                    <div className="pcs-bar-track">
                      <div className="pcs-bar" style={{ height: `${Math.round((loadValues[i] / loadMax) * 100)}%` }} />
                    </div>
                    <span>{DAY_LABEL[d]}</span>
                  </div>
                ))}
              </div>
              <div className="pcs-row-between">
                <span className={balanced ? 'pcs-ok' : 'pcs-warn'}>{balanced ? `✓ Balanced · ~${Math.round(loadTotal / 5)} tasks/day` : 'Uneven daily load'}</span>
                <button
                  type="button"
                  className="pcs-btn"
                  disabled={busy !== null || loadTotal === 0}
                  onClick={() => void propose({ toolName: 'schedule.balance_days', args: { weekdays: WEEKDAYS }, commandText: 'Balance daily tasks' })}
                >
                  <Sparkles size={13} /> Auto-Balance via MCP
                </button>
              </div>
            </section>

            <section className="pcs-card">
              <span className="pcs-kicker">FRIDAY CRAFT PROJECT QUEUE</span>
              {projectQueue.length === 0 ? (
                <p className="pcs-muted">No Friday maker projects queued.</p>
              ) : (
                <ol className="pcs-queue">
                  {projectQueue.map((p, idx) => (
                    <li key={p.id}>
                      <span className="pcs-queue-num">{idx + 1}</span>
                      <span className="pcs-queue-title">{p.title}</span>
                      <button type="button" className="pcs-icon-btn" aria-label={`Move ${p.title} up`} disabled={idx === 0 || busy !== null} onClick={() => void moveProject(idx, -1)}>
                        <ArrowUp size={12} />
                      </button>
                      <button type="button" className="pcs-icon-btn" aria-label={`Move ${p.title} down`} disabled={idx === projectQueue.length - 1 || busy !== null} onClick={() => void moveProject(idx, 1)}>
                        <ArrowDown size={12} />
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>

          <form
            className="pcs-card pcs-ask"
            onSubmit={(e) => {
              e.preventDefault();
              if (commandText.trim()) void propose({ commandText: commandText.trim() });
            }}
          >
            <span className="pcs-kicker">ASK COMPASS TO CHANGE THE SCHEDULE</span>
            <div className="pcs-ask-row">
              <input
                className="pcs-input"
                value={commandText}
                placeholder="e.g. Make weeks 17 and 18 vacation break"
                onChange={(e) => setCommandText(e.target.value)}
              />
              <button type="submit" className="pcs-btn ok" disabled={busy !== null || !commandText.trim()}>
                <Sparkles size={13} /> Preview
              </button>
            </div>
          </form>

          {renderDraft()}

          <section className="pcs-card">
            <span className="pcs-kicker">ENROLLED COURSES · {coursesList.length}</span>
            <div className="pcs-enrolled">
              {coursesList.map((e) => (
                <div key={e.id} className="pcs-enrolled-row">
                  <span aria-hidden="true">{SUBJECT_EMOJI[e.subject]}</span>
                  <div className="pcs-enrolled-main">
                    <strong>{e.title}</strong>
                    <span className="pcs-muted">
                      {WEEKDAYS.filter((d) => e.weekdays.includes(d)).map((d) => DAY_LABEL[d]).join(' · ') || 'Auto'} · {fmtPace(e.weeklyPace)} ·{' '}
                      <span className="pcs-mono">{e.totalUnits ? `${e.completedUnits}/${e.totalUnits}` : `${e.completedUnits} done`}</span>
                    </span>
                  </div>
                  <button type="button" className="pcs-link" onClick={() => setDraft(draftFor(null, e))}>
                    Edit
                  </button>
                  <button type="button" className="pcs-icon-btn" aria-label={`Unenroll ${e.title}`} disabled={busy !== null} onClick={() => void unenroll(e)}>
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {audit.length > 0 && (
            <section className="pcs-card">
              <span className="pcs-kicker">RECENT MCP ACTIVITY</span>
              {audit.slice(0, 5).map((a) => (
                <div key={a.id} className="pcs-audit">
                  <code>{a.displayTag}</code> <span className="pcs-muted">{a.summary}</span>
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
};

const PCS_CSS = `
.pcs-root { display: grid; gap: 12px; min-width: 0; color: var(--xplore-text-primary, #F3F4F6); }
.pcs-root * { box-sizing: border-box; }
.pcs-head { flex-wrap: wrap; }
.pcs-title-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-width: 0; }
.pcs-title { margin: 0; font-size: 17px; font-weight: 750; }
.pcs-child { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 650; border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2)); background: var(--xplore-surface-tile, #1D2534); }
.pcs-child i { width: 7px; height: 7px; border-radius: 999px; background: var(--xplore-semantic-ok, #10B981); }
.pcs-actions { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.pcs-row-between { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; min-width: 0; }
.pcs-row-end { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.pcs-card { display: grid; gap: 9px; padding: 13px; border-radius: 14px; min-width: 0; background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534)); border: var(--xplore-box-border-w, 1px) solid var(--xplore-box-border, var(--xplore-border-hairline, rgba(255,255,255,0.11))); }
.pcs-muted { margin: 0; font-size: 12px; color: var(--xplore-text-muted, #9CA3AF); }
.pcs-mono { font-family: var(--xplore-font-mono, ui-monospace, monospace); font-size: 12px; }
.pcs-kicker { font-size: 11px; font-weight: 750; letter-spacing: 0.06em; color: var(--xplore-text-muted, #9CA3AF); }
.pcs-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 8px 13px; border-radius: 11px; font: inherit; font-size: 12.5px; font-weight: 650; cursor: pointer; color: var(--xplore-text-primary, #F3F4F6); background: var(--xplore-surface-elevated, #232C3D); border: 1px solid var(--xplore-border-strong, rgba(255,255,255,0.2)); transition: background 110ms ease, border-color 110ms ease, transform 90ms ease; }
.pcs-btn:not(:disabled):active, .pcs-icon-btn:not(:disabled):active, .pcs-filter:active, .pcs-add:active, .pcs-day:active, .pcs-link:active, .pcs-week-toggle:not(:disabled):active { transform: scale(0.97); }
.pcs-btn.ok { background: var(--xplore-semantic-ok, #10B981); border-color: var(--xplore-semantic-ok, #10B981); color: #04130D; }
.pcs-btn.danger { color: var(--xplore-semantic-stop, #F43F5E); border-color: var(--xplore-semantic-stop, #F43F5E); background: transparent; }
.pcs-btn:disabled, .pcs-icon-btn:disabled, .pcs-week-toggle:disabled { opacity: 0.5; cursor: not-allowed; }
.pcs-icon-btn { display: inline-grid; place-items: center; min-width: 40px; min-height: 40px; border-radius: 10px; font: inherit; cursor: pointer; color: var(--xplore-text-secondary, #D1D5DB); background: var(--xplore-surface-elevated, #232C3D); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.14)); transition: background 110ms ease, border-color 110ms ease, transform 90ms ease; }
.pcs-link { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; padding: 6px 12px; border-radius: 10px; border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.16)); background: var(--xplore-surface-elevated, #232C3D); font: inherit; font-size: 12.5px; font-weight: 650; cursor: pointer; color: var(--xplore-accent, #60A5FA); transition: background 110ms ease, border-color 110ms ease, transform 90ms ease; }
.pcs-input { width: 100%; min-width: 0; min-height: 40px; padding: 8px 11px; border-radius: 10px; font: inherit; font-size: 13px; color: var(--xplore-text-primary, #F3F4F6); background: var(--xplore-surface-input, #171E2B); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.14)); }
.pcs-note { margin: 0; padding: 8px 12px; border-radius: 10px; font-size: 12.5px; border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11)); background: var(--xplore-surface-tile, #1D2534); }
.pcs-note.ok { border-color: var(--xplore-semantic-ok, #10B981); }
.pcs-note.error { border-color: var(--xplore-semantic-stop, #F43F5E); }
.pcs-note.info { border-color: var(--xplore-semantic-warn, #F59E0B); }
.pcs-search { display: flex; align-items: center; gap: 8px; padding: 0 12px; height: 42px; border-radius: 12px; min-width: 0; background: var(--xplore-surface-input, #171E2B); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.14)); color: var(--xplore-text-muted, #9CA3AF); }
.pcs-search input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font: inherit; font-size: 13px; color: var(--xplore-text-primary, #F3F4F6); }
.pcs-filters { display: flex; gap: 6px; overflow-x: auto; min-width: 0; padding-bottom: 2px; }
.pcs-filter { flex-shrink: 0; min-height: 40px; padding: 7px 14px; border-radius: 11px; font: inherit; font-size: 12.5px; font-weight: 650; cursor: pointer; color: var(--xplore-text-secondary, #D1D5DB); background: var(--xplore-box-bg, var(--xplore-surface-tile, #1D2534)); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.14)); transition: background 110ms ease, border-color 110ms ease, transform 90ms ease; }
.pcs-filter.on { background: var(--xplore-semantic-ok, #10B981); border-color: var(--xplore-semantic-ok, #10B981); color: #04130D; }
.pcs-chip { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 6px; font-size: 10.5px; font-weight: 700; letter-spacing: 0.03em; border: 1px solid currentColor; justify-self: start; max-width: 100%; }
.pcs-chip.ok { color: var(--xplore-semantic-ok, #10B981); }
.pcs-chip.warn { color: var(--xplore-semantic-warn, #F59E0B); }
.pcs-chip.maker { color: #A78BFA; }
.pcs-kit { border-top: 4px solid var(--xplore-semantic-ok, #10B981); }
.pcs-kit h4 { margin: 0; font-size: 16px; font-weight: 750; }
.pcs-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 10px; }
.pcs-course { gap: 6px; align-content: start; }
.pcs-course.added { border-color: var(--xplore-semantic-ok, #10B981); }
.pcs-course-art { display: grid; place-items: center; height: 46px; border-radius: 10px; font-size: 22px; background: var(--xplore-surface-elevated, #232C3D); }
.pcs-course-title { font-size: 13px; line-height: 1.25; overflow-wrap: anywhere; }
.pcs-course-line { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; font-size: 11.5px; color: var(--xplore-text-muted, #9CA3AF); }
.pcs-course-foot { margin-top: auto; }
.pcs-add { min-height: 40px; padding: 6px 12px; border-radius: 10px; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; background: var(--xplore-semantic-ok, #10B981); border: 1px solid var(--xplore-semantic-ok, #10B981); color: #04130D; transition: transform 90ms ease; }
.pcs-add.added { background: transparent; color: var(--xplore-semantic-ok, #10B981); }
.pcs-draft { border-color: var(--xplore-accent, #60A5FA); }
.pcs-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 8px; }
.pcs-form-grid label { display: grid; gap: 4px; font-size: 12px; font-weight: 600; color: var(--xplore-text-secondary, #D1D5DB); }
.pcs-stepper { display: inline-flex; align-items: center; gap: 8px; }
.pcs-days { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.pcs-day { min-height: 40px; padding: 7px 0; border-radius: 10px; font: inherit; font-size: 12.5px; font-weight: 650; cursor: pointer; color: var(--xplore-text-secondary, #D1D5DB); background: var(--xplore-surface-elevated, #232C3D); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.14)); transition: transform 90ms ease; }
.pcs-day.on { border-color: var(--xplore-semantic-ok, #10B981); color: var(--xplore-semantic-ok, #10B981); }
.pcs-import { border-color: var(--xplore-semantic-ok, #10B981); }
.pcs-weeks { display: flex; gap: 8px; overflow-x: auto; min-width: 0; padding-bottom: 6px; }
.pcs-weeks.expanded { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); overflow-x: visible; }
.pcs-week { flex: 0 0 104px; display: grid; gap: 4px; padding: 9px; border-radius: 12px; background: var(--xplore-surface-elevated, #232C3D); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.14)); }
.pcs-week.current { border-color: var(--xplore-accent, #60A5FA); }
.pcs-week.break { border-color: var(--xplore-semantic-warn, #F59E0B); }
.pcs-week.break .pcs-week-num, .pcs-week.break .pcs-week-tasks { color: var(--xplore-semantic-warn, #F59E0B); }
.pcs-week-num { font-size: 11px; color: var(--xplore-text-muted, #9CA3AF); }
.pcs-week-tasks { font-size: 10.5px; line-height: 1.25; min-height: 2.5em; color: var(--xplore-text-muted, #9CA3AF); }
.pcs-week-toggle { display: inline-flex; align-items: center; justify-content: center; gap: 4px; min-height: 40px; padding: 6px 8px; border-radius: 9px; font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; color: var(--xplore-text-muted, #9CA3AF); background: transparent; border: 1px dashed var(--xplore-border-strong, rgba(255,255,255,0.2)); transition: transform 90ms ease; }
.pcs-week-toggle.on { background: var(--xplore-semantic-warn, #F59E0B); border: 1px solid var(--xplore-semantic-warn, #F59E0B); color: #1A1204; }
.pcs-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.pcs-bars { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; align-items: end; }
.pcs-bar-col { display: grid; justify-items: center; gap: 4px; font-size: 11.5px; color: var(--xplore-text-muted, #9CA3AF); }
.pcs-bar-col b { font-size: 15px; color: var(--xplore-text-primary, #F3F4F6); }
.pcs-bar-track { width: 100%; max-width: 44px; height: 90px; display: flex; align-items: flex-end; border-radius: 9px; overflow: hidden; background: var(--xplore-surface-input, #171E2B); }
.pcs-bar { width: 100%; background: var(--xplore-semantic-ok, #10B981); border-radius: 7px 7px 0 0; }
.pcs-ok { font-size: 12px; font-weight: 650; color: var(--xplore-semantic-ok, #10B981); }
.pcs-warn { font-size: 12px; font-weight: 650; color: var(--xplore-semantic-warn, #F59E0B); }
.pcs-queue { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.pcs-queue li { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border-radius: 10px; background: var(--xplore-surface-elevated, #232C3D); }
.pcs-queue-num { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 999px; font-size: 11px; font-weight: 750; background: rgba(167, 139, 250, 0.2); color: #A78BFA; flex-shrink: 0; }
.pcs-queue-title { flex: 1; min-width: 0; font-size: 12.5px; font-weight: 650; overflow-wrap: anywhere; }
.pcs-ask-row { display: flex; gap: 8px; min-width: 0; }
.pcs-enrolled { display: grid; gap: 6px; }
.pcs-enrolled-row { display: flex; align-items: center; gap: 8px; padding: 7px 9px; border-radius: 10px; background: var(--xplore-surface-elevated, #232C3D); min-width: 0; }
.pcs-enrolled-main { flex: 1; min-width: 0; display: grid; gap: 2px; font-size: 12.5px; }
.pcs-enrolled-main strong { overflow-wrap: anywhere; }
.pcs-audit { font-size: 12px; overflow-wrap: anywhere; }
.pcs-audit code { color: var(--xplore-semantic-ok, #10B981); font-family: var(--xplore-font-mono, ui-monospace, monospace); }
.pcs-mcp { display: grid; gap: 9px; padding: 14px; border-radius: 16px; background: var(--xplore-surface-window, #131720); border: 1.5px solid var(--xplore-semantic-ok, #10B981); box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.16); min-width: 0; }
.pcs-mcp-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; }
.pcs-mcp-kicker { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 780; letter-spacing: 0.06em; color: var(--xplore-semantic-ok, #10B981); }
.pcs-mcp-summary { margin: 0; font-size: 13px; line-height: 1.4; }
.pcs-mcp-calls { display: grid; gap: 5px; justify-items: start; }
.pcs-mcp-call { max-width: 100%; padding: 3px 8px; border-radius: 7px; font-family: var(--xplore-font-mono, ui-monospace, monospace); font-size: 11.5px; white-space: pre-wrap; overflow-wrap: anywhere; background: var(--xplore-surface-input, #171E2B); border: 1px solid rgba(16, 185, 129, 0.35); }
.pcs-mcp-call b { color: var(--xplore-semantic-ok, #10B981); }
.pcs-mcp-load { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 6px; }
.pcs-mcp-day { display: grid; justify-items: center; gap: 2px; padding: 6px 2px; border-radius: 9px; font-size: 11px; color: var(--xplore-text-muted, #9CA3AF); background: var(--xplore-surface-tile, #1D2534); border: 1px solid var(--xplore-border-hairline, rgba(255,255,255,0.11)); }
.pcs-mcp-day strong { font-size: 14px; color: var(--xplore-text-primary, #F3F4F6); }
.pcs-mcp-day s { font-size: 11px; color: var(--xplore-semantic-stop, #F43F5E); }
.pcs-mcp-day.changed { border-color: var(--xplore-semantic-ok, #10B981); }
.pcs-mcp-ready { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--xplore-text-muted, #9CA3AF); }
.pcs-mcp-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.pcs-mcp-actions .pcs-btn { justify-content: center; }
`;
