import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AcademicWeekSummary,
  ChildAcademicPlan,
  ChildCourseEnrollment,
  McpAuditEntry,
} from '@xploreos/shared';
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronsLeftRight,
  Hammer,
  Pencil,
  RefreshCw,
  Sparkles,
  Store,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  deleteCurriculumEnrollment,
  fetchCurriculumPlan,
  formatUnits,
  formatWeekStart,
  formatWeeklyPace,
  isFridayProject,
  proposeCurriculumMcp,
  publishCurriculumPlan,
  saveEnrollSheetValues,
  setCurriculumBreakWeek,
  setStagedProposal,
  subscribeCurriculumPlan,
  updateCurriculumEnrollment,
  WEEKDAY_LABELS,
  WEEKDAY_ORDER,
} from '../utils/curriculum-api';
import { CourseEnrollSheet, type EnrollSheetValues } from './CourseEnrollSheet';
import { SUBJECT_ICON, SUBJECT_TONE } from './CurriculumStore';
import { useStagedMcpProposal } from './McpActionPreviewCard';
import type { ToastSender } from './PiggyBankCard';

interface WeeklySchedulePacingProps {
  profileId: string;
  childName?: string;
  connected: boolean;
  onToast: ToastSender;
  onOpenStore?: () => void;
}

const BREAK_REASON = 'Vacation Break';

export const WeeklySchedulePacing: React.FC<WeeklySchedulePacingProps> = ({
  profileId,
  childName,
  connected,
  onToast,
  onOpenStore,
}) => {
  const [plan, setPlan] = useState<ChildAcademicPlan | null>(null);
  const [audit, setAudit] = useState<McpAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [busyWeek, setBusyWeek] = useState<number | null>(null);
  const [balancing, setBalancing] = useState(false);
  const [busyEnrollment, setBusyEnrollment] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChildCourseEnrollment | null>(null);
  const [sheetBusy, setSheetBusy] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const didScrollRef = useRef(false);
  const staged = useStagedMcpProposal();

  const load = useCallback(async () => {
    if (!profileId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchCurriculumPlan(profileId);
      setPlan(res.plan);
      setAudit(res.audit);
      if (res.pendingProposal) setStagedProposal(res.pendingProposal, 'server');
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load the academic plan');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  useEffect(() => {
    didScrollRef.current = false;
    if (connected) void load();
  }, [connected, load]);

  useEffect(
    () =>
      subscribeCurriculumPlan((pid, next) => {
        if (pid !== profileId) return;
        if (next) setPlan(next);
        void fetchCurriculumPlan(profileId)
          .then((r) => {
            if (!next) setPlan(r.plan);
            setAudit(r.audit);
          })
          .catch(() => undefined);
      }),
    [profileId]
  );

  // Scroll the 41-week strip so the current week is in view (horizontal only — never moves the page).
  useEffect(() => {
    if (!plan || expanded || didScrollRef.current) return;
    const strip = stripRef.current;
    if (!strip) return;
    const tile = strip.querySelector<HTMLElement>(`[data-week="${plan.currentWeekNumber}"]`);
    if (tile) {
      strip.scrollLeft = Math.max(0, tile.offsetLeft - strip.offsetLeft - 12);
      didScrollRef.current = true;
    }
  }, [plan, expanded]);

  const applyPlan = (next: ChildAcademicPlan | null) => {
    if (next) setPlan(next);
    publishCurriculumPlan(profileId, next);
  };

  const weeks: AcademicWeekSummary[] = useMemo(
    () => [...(plan?.weeks ?? [])].sort((a, b) => a.weekNumber - b.weekNumber),
    [plan]
  );

  const coursesList = useMemo(
    () => (plan?.enrollments ?? []).filter((e) => e.active !== false && !isFridayProject(e)),
    [plan]
  );

  const projectQueue = useMemo(
    () =>
      (plan?.enrollments ?? [])
        .filter((e) => e.active !== false && isFridayProject(e))
        .sort((a, b) => a.projectOrder - b.projectOrder || a.title.localeCompare(b.title)),
    [plan]
  );

  const load5 = plan?.weekdayLoad ?? { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0 };
  const loadValues = WEEKDAY_ORDER.map((d) => load5[d] ?? 0);
  const loadTotal = loadValues.reduce((a, b) => a + b, 0);
  const loadMax = Math.max(1, ...loadValues);
  const loadMin = Math.min(...loadValues);
  const balanced = loadTotal > 0 && Math.max(...loadValues) - loadMin <= 1;
  const avgPerDay = loadTotal > 0 ? Math.round(loadTotal / 5) : 0;

  const toggleBreak = async (week: AcademicWeekSummary) => {
    setBusyWeek(week.weekNumber);
    try {
      const res = await setCurriculumBreakWeek(week.weekNumber, {
        profileId,
        isBreakWeek: !week.isBreakWeek,
        breakReason: !week.isBreakWeek ? BREAK_REASON : undefined,
      });
      applyPlan(res.plan);
      onToast(
        'success',
        week.isBreakWeek
          ? `Week ${week.weekNumber} is a school week again — tasks reflowed.`
          : `Week ${week.weekNumber} marked as ${BREAK_REASON} — tasks reflowed.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update the week');
    } finally {
      setBusyWeek(null);
    }
  };

  const autoBalance = async () => {
    setBalancing(true);
    try {
      const res = await proposeCurriculumMcp({
        profileId,
        toolName: 'schedule.balance_days',
        args: { weekdays: [...WEEKDAY_ORDER] },
        commandText: 'Balance daily tasks',
      });
      if (!res.proposal) throw new Error('Grokbot could not stage a balance proposal');
      setStagedProposal(res.proposal, 'balance');
      onToast('info', 'Auto-Balance staged — review the MCP preview to apply.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Auto-Balance failed');
    } finally {
      setBalancing(false);
    }
  };

  const unenroll = async (enrollment: ChildCourseEnrollment) => {
    if (!window.confirm(`Remove ${enrollment.title} from ${childName ?? 'this explorer'}’s plan?`)) return;
    setBusyEnrollment(enrollment.id);
    try {
      const res = await deleteCurriculumEnrollment(enrollment.id, profileId);
      applyPlan(res.plan);
      onToast('success', `Removed ${enrollment.title}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Unenroll failed');
    } finally {
      setBusyEnrollment(null);
    }
  };

  const moveProject = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= projectQueue.length) return;
    const reordered = [...projectQueue];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setBusyEnrollment(moved.id);
    try {
      let latest: ChildAcademicPlan | null = null;
      for (let i = 0; i < reordered.length; i += 1) {
        const item = reordered[i];
        const nextOrder = i + 1;
        if (item.projectOrder === nextOrder) continue;
        const res = await updateCurriculumEnrollment(item.id, { profileId, projectOrder: nextOrder });
        latest = res.plan ?? latest;
      }
      applyPlan(latest);
      onToast('success', `Friday queue updated — ${reordered[0]?.title ?? ''} is up next.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not reorder projects');
    } finally {
      setBusyEnrollment(null);
    }
  };

  const handleSheetSubmit = async (values: EnrollSheetValues) => {
    if (!editing) return;
    setSheetBusy(true);
    try {
      const res = await saveEnrollSheetValues({
        profileId,
        mode: 'edit',
        enrollmentId: editing.id,
        values,
      });
      applyPlan(res.plan);
      onToast('success', `Updated ${editing.title}.`);
      setEditing(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save course');
    } finally {
      setSheetBusy(false);
    }
  };

  const currentWeek = plan?.currentWeekNumber ?? 1;
  const highlightWeeks = new Set(staged.proposal?.affectedWeeks ?? []);

  return (
    <div className="cur-pacing-stack" data-testid="weekly-pacing-panel">
      <section className="panel-card cur-panel" aria-label="Weekly Schedule and Pacing">
        <div className="cur-store-head">
          <div className="cur-store-title-wrap">
            <h2 className="cur-store-title">Weekly Schedule &amp; Pacing</h2>
            <span className="cur-child-pill">
              <span className="cur-child-dot" aria-hidden="true" />
              {childName ?? 'Explorer'}
            </span>
          </div>
          <div className="cur-store-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Reload plan"
              disabled={!connected || loading}
              onClick={() => void load()}
            >
              <RefreshCw size={13} className={loading ? 'spin' : ''} />
            </button>
          </div>
        </div>

        {loading && !plan ? (
          <div className="empty-state">Loading 41-week plan…</div>
        ) : loadError && !plan ? (
          <div className="empty-state cur-error">
            <span>{loadError}</span>
            <button type="button" className="btn btn-secondary btn-xs" onClick={() => void load()}>
              <RefreshCw size={12} /> Retry
            </button>
          </div>
        ) : !plan || weeks.length === 0 ? (
          <div className="empty-state cur-error">
            <span>No academic plan yet for {childName ?? 'this explorer'}.</span>
            {onOpenStore && (
              <button type="button" className="btn btn-emerald btn-xs" onClick={onOpenStore}>
                <Store size={12} /> Open Curriculum Store
              </button>
            )}
          </div>
        ) : (
          <div className="cur-week-section">
            <div className="cur-section-head">
              <span className="cur-kicker">
                <CalendarDays size={13} /> {plan.totalWeeks}-WEEK OVERVIEW
              </span>
              <span className="cur-section-tools">
                <span className="cur-mono">
                  Week {currentWeek} of {plan.totalWeeks}
                </span>
                <button
                  type="button"
                  className="link-btn"
                  aria-pressed={expanded}
                  onClick={() => setExpanded((v) => !v)}
                >
                  <ChevronsLeftRight size={13} />
                  {expanded ? 'Collapse' : 'Expand'}
                </button>
              </span>
            </div>
            <div
              ref={stripRef}
              className={`cur-week-strip ${expanded ? 'expanded' : ''}`}
              role="list"
              aria-label="Academic weeks"
            >
              {weeks.map((week) => {
                const isCurrent = week.weekNumber === currentWeek;
                const isPast = week.weekNumber < currentWeek;
                return (
                  <div
                    key={week.weekNumber}
                    role="listitem"
                    data-week={week.weekNumber}
                    data-testid={`week-tile-${week.weekNumber}`}
                    className={[
                      'cur-week-tile',
                      week.isBreakWeek ? 'is-break' : '',
                      isCurrent ? 'is-current' : '',
                      isPast ? 'is-past' : '',
                      highlightWeeks.has(week.weekNumber) ? 'is-staged' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <span className="cur-week-num">Week {week.weekNumber}</span>
                    <span className="cur-week-date">{formatWeekStart(week.startDate) || week.label}</span>
                    <span className="cur-week-tasks">
                      {week.isBreakWeek
                        ? `0 tasks · ${week.breakReason || BREAK_REASON}`
                        : `${week.plannedTasks} tasks`}
                    </span>
                    <button
                      type="button"
                      className={`cur-week-toggle ${week.isBreakWeek ? 'on' : ''}`}
                      data-testid={`week-break-toggle-${week.weekNumber}`}
                      aria-pressed={week.isBreakWeek}
                      aria-label={
                        week.isBreakWeek
                          ? `Make week ${week.weekNumber} a school week`
                          : `Make week ${week.weekNumber} a vacation break`
                      }
                      disabled={!connected || busyWeek !== null}
                      onClick={() => void toggleBreak(week)}
                    >
                      <Sun size={12} style={{ flexShrink: 0 }} />
                      {busyWeek === week.weekNumber ? '…' : week.isBreakWeek ? 'Break' : 'Break?'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {plan && (
        <div className="cur-pacing-grid">
          <section className="panel-card cur-panel" aria-label="Weekly task load">
            <div className="cur-section-head">
              <span className="cur-kicker">WEEKLY TASK LOAD · {loadTotal} TASKS</span>
            </div>
            <div className="cur-load-chart" role="img" aria-label={`Daily load ${loadValues.join(', ')}`}>
              {WEEKDAY_ORDER.map((day, idx) => {
                const value = loadValues[idx];
                const pct = Math.round((value / loadMax) * 100);
                return (
                  <div key={day} className="cur-load-col">
                    <span className="cur-load-value">{value}</span>
                    <div className="cur-load-track">
                      <div
                        className={`cur-load-bar ${value === loadMax && !balanced ? 'peak' : ''}`}
                        style={{ height: `${Math.max(pct, value > 0 ? 8 : 0)}%` }}
                      />
                    </div>
                    <span className="cur-load-day">{WEEKDAY_LABELS[day]}</span>
                  </div>
                );
              })}
            </div>
            <div className="cur-load-foot">
              <span className={`cur-load-status ${balanced ? 'ok' : 'warn'}`}>
                {balanced ? (
                  <>
                    <Check size={13} /> Balanced · ~{avgPerDay} tasks/day
                  </>
                ) : loadTotal === 0 ? (
                  'No tasks this week'
                ) : (
                  <>
                    Uneven · {loadMin}–{loadMax} tasks/day
                  </>
                )}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                data-testid="auto-balance-mcp-btn"
                data-mcp-callout="store-mcp-rebalance"
                disabled={!connected || balancing || loadTotal === 0}
                onClick={() => void autoBalance()}
              >
                <Sparkles size={13} />
                {balancing ? 'Staging…' : 'Auto-Balance via MCP'}
              </button>
            </div>
          </section>

          <section className="panel-card cur-panel" aria-label="Friday craft project queue">
            <div className="cur-section-head">
              <span className="cur-kicker">
                <Hammer size={13} /> FRIDAY CRAFT PROJECT QUEUE
              </span>
              <span className="cur-mono">{projectQueue.length}</span>
            </div>
            {projectQueue.length === 0 ? (
              <div className="empty-state">No Friday maker projects queued.</div>
            ) : (
              <ol className="cur-queue">
                {projectQueue.map((project, idx) => {
                  const done = project.totalUnits !== null && project.completedUnits >= (project.totalUnits ?? 1);
                  return (
                    <li key={project.id} className={`cur-queue-row ${idx === 0 ? 'is-next' : ''}`}>
                      <span className="cur-queue-num">{idx + 1}</span>
                      <span className="cur-queue-title">{project.title}</span>
                      {done ? (
                        <span className="pill-badge pill-emerald">Done</span>
                      ) : idx === 0 ? (
                        <span className="pill-badge pill-amber">Up next</span>
                      ) : null}
                      <span className="cur-queue-btns">
                        <button
                          type="button"
                          className="icon-action-btn"
                          aria-label={`Move ${project.title} up`}
                          disabled={!connected || idx === 0 || busyEnrollment !== null}
                          onClick={() => void moveProject(idx, -1)}
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-action-btn"
                          aria-label={`Move ${project.title} down`}
                          disabled={!connected || idx === projectQueue.length - 1 || busyEnrollment !== null}
                          onClick={() => void moveProject(idx, 1)}
                        >
                          <ArrowDown size={15} />
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      )}

      {plan && (
        <section className="panel-card cur-panel" aria-label="Enrolled courses">
          <div className="cur-section-head">
            <span className="cur-kicker">ENROLLED COURSES</span>
            <span className="cur-section-tools">
              <span className="cur-mono">{coursesList.length}</span>
              {onOpenStore && (
                <button type="button" className="link-btn" onClick={onOpenStore}>
                  <Store size={13} /> Store
                </button>
              )}
            </span>
          </div>
          {coursesList.length === 0 ? (
            <div className="empty-state">No courses enrolled yet.</div>
          ) : (
            <div className="cur-enrolled-list">
              {coursesList.map((enrollment) => {
                const Icon = SUBJECT_ICON[enrollment.subject];
                const tone = SUBJECT_TONE[enrollment.subject];
                const total = enrollment.totalUnits;
                const pct = total ? Math.min(100, Math.round((enrollment.completedUnits / total) * 100)) : 0;
                return (
                  <div key={enrollment.id} className="cur-enrolled-row">
                    <span className={`cur-enrolled-icon cur-tone-${tone}`} aria-hidden="true">
                      <Icon size={15} />
                    </span>
                    <div className="cur-enrolled-main">
                      <div className="cur-enrolled-title">{enrollment.title}</div>
                      <div className="cur-enrolled-meta">
                        <span className="cur-day-chips" aria-label="School days">
                          {WEEKDAY_ORDER.map((d) => (
                            <span
                              key={d}
                              className={`cur-day-chip ${enrollment.weekdays.includes(d) ? 'on' : ''}`}
                            >
                              {WEEKDAY_LABELS[d].charAt(0)}
                            </span>
                          ))}
                        </span>
                        <span>{formatWeeklyPace(enrollment.weeklyPace)}</span>
                        <span className="cur-mono">
                          {total
                            ? `${enrollment.completedUnits}/${total}`
                            : `${formatUnits(null, enrollment.unitLabel)} · ${enrollment.completedUnits} done`}
                        </span>
                      </div>
                      {total ? (
                        <div className="cur-progress" aria-hidden="true">
                          <div className="cur-progress-fill" style={{ width: `${pct}%` }} />
                        </div>
                      ) : null}
                    </div>
                    <div className="cur-enrolled-actions">
                      <button
                        type="button"
                        className="icon-action-btn"
                        aria-label={`Edit ${enrollment.title}`}
                        disabled={!connected || busyEnrollment !== null}
                        onClick={() => setEditing(enrollment)}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-action-btn danger"
                        aria-label={`Unenroll ${enrollment.title}`}
                        disabled={!connected || busyEnrollment !== null}
                        onClick={() => void unenroll(enrollment)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {audit.length > 0 && (
        <section className="panel-card cur-panel" aria-label="Recent MCP activity">
          <div className="cur-section-head">
            <span className="cur-kicker">
              <Sparkles size={13} /> RECENT MCP ACTIVITY
            </span>
          </div>
          <div className="cur-audit-list">
            {audit.slice(0, 6).map((entry) => (
              <div key={entry.id} className="cur-audit-row">
                <code className="cur-audit-tag">{entry.displayTag}</code>
                <span className="cur-audit-summary">{entry.summary}</span>
                <span className="mono-muted">
                  {new Date(entry.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      <CourseEnrollSheet
        open={editing !== null}
        mode="edit"
        enrollment={editing}
        childName={childName}
        busy={sheetBusy}
        onClose={() => setEditing(null)}
        onSubmit={handleSheetSubmit}
        onUnenroll={
          editing
            ? async () => {
                const target = editing;
                setEditing(null);
                await unenroll(target);
              }
            : undefined
        }
      />
    </div>
  );
};
