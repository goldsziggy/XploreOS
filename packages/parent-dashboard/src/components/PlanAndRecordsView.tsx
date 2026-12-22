import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { AppManifest, ChildAcademicPlan } from '@xploreos/shared';
import {
  ChevronDown,
  ChevronUp,
  Cloud,
  FileText,
  Printer,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest } from '../api';
import {
  fetchCurriculumPlan,
  publishCurriculumPlan,
  setCurriculumBreakWeek,
  subscribeCurriculumPlan,
} from '../utils/curriculum-api';
import { CurriculumStore } from './CurriculumStore';
import { DeskCloudSyncCard } from './DeskCloudSyncCard';
import { HomeschoolPanels } from './HomeschoolPanels';
import type { ToastSender } from './PiggyBankCard';
import { TypingSkillsCard } from './TypingSkillsCard';
import { WeeklySchedulePacing } from './WeeklySchedulePacing';

interface SkillsReportSummary {
  accuracyByDay?: Array<{ day: string; game: string; accuracy: number }>;
  hardKeys?: Array<{ key: string; errorRate: number; suggestion: string }>;
  stage?: { id: string; gate: string; nextStep: string };
}

export interface PlanAndRecordsViewProps {
  profileId: string;
  childName: string;
  apps: AppManifest[];
  connected: boolean;
  onGenerateWeakKeysWorksheet: (prompt: string) => void;
  onToast: ToastSender;
}

export const PlanAndRecordsView: React.FC<PlanAndRecordsViewProps> = ({
  profileId,
  childName,
  apps,
  connected,
  onGenerateWeakKeysWorksheet,
  onToast,
}) => {
  const [plan, setPlan] = useState<ChildAcademicPlan | null>(null);
  const [togglingBreak, setTogglingBreak] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'store' | 'pacing'>('store');

  const [skills, setSkills] = useState<SkillsReportSummary | null>(null);
  const [typingExpanded, setTypingExpanded] = useState(false);
  const [recordsExpanded, setRecordsExpanded] = useState(false);
  const [cloudExpanded, setCloudExpanded] = useState(false);

  const loadPlan = useCallback(async () => {
    if (!profileId) return;
    try {
      const res = await fetchCurriculumPlan(profileId);
      setPlan(res.plan);
    } catch {
      // Quiet fallback when plan is unavailable
    }
  }, [profileId]);

  const loadSkills = useCallback(async () => {
    if (!profileId) return;
    try {
      const res = await apiRequest<{ report?: SkillsReportSummary }>(
        `/api/admin/skills/${encodeURIComponent(profileId)}`
      );
      setSkills(res.report ?? null);
    } catch {
      setSkills(null);
    }
  }, [profileId]);

  useEffect(() => {
    void loadPlan();
    void loadSkills();
  }, [loadPlan, loadSkills]);

  useEffect(
    () =>
      subscribeCurriculumPlan((pid, next) => {
        if (pid !== profileId) return;
        if (next) setPlan(next);
        else void loadPlan();
      }),
    [profileId, loadPlan]
  );

  // Close drawer cleanly on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const activeWeekNum = plan?.currentWeekNumber ?? 1;
  const totalWeeks = plan?.totalWeeks ?? 41;
  const activeWeekObj = useMemo(
    () => plan?.weeks.find((w) => w.weekNumber === activeWeekNum) ?? null,
    [plan, activeWeekNum]
  );
  const activeWeekTasks = activeWeekObj?.plannedTasks ?? 0;
  const isBreakWeek = Boolean(activeWeekObj?.isBreakWeek);
  const progressPct = Math.min(100, Math.max(4, Math.round((activeWeekNum / Math.max(1, totalWeeks)) * 100)));

  const handleToggleVacationBreak = async () => {
    if (!profileId || !plan) {
      onToast('info', 'Enroll in a curriculum kit first to toggle vacation break weeks.');
      setDrawerTab('store');
      setDrawerOpen(true);
      return;
    }
    setTogglingBreak(true);
    try {
      const nextBreak = !isBreakWeek;
      const res = await setCurriculumBreakWeek(activeWeekNum, {
        profileId,
        isBreakWeek: nextBreak,
        breakReason: nextBreak ? 'Vacation Break' : undefined,
      });
      if (res.plan) {
        setPlan(res.plan);
        publishCurriculumPlan(profileId, res.plan);
      }
      onToast(
        'success',
        nextBreak
          ? `Week ${activeWeekNum} marked as Vacation Break — tasks reflowed.`
          : `Week ${activeWeekNum} restored as a school week.`
      );
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not update vacation break');
    } finally {
      setTogglingBreak(false);
    }
  };

  // Typing telemetry summary + SVG sparkline points
  const weakKeys = useMemo(
    () => (skills?.hardKeys ?? []).slice(0, 5).map((k) => k.key),
    [skills]
  );
  const accuracyPoints = useMemo(() => {
    const rows = (skills?.accuracyByDay ?? []).slice(-10);
    if (rows.length >= 2) {
      return rows.map((r) => Math.max(0.4, Math.min(1, r.accuracy)));
    }
    // Gentle placeholder curve if no rounds logged yet
    return [0.76, 0.81, 0.79, 0.85, 0.83, 0.89, 0.92, 0.94];
  }, [skills]);

  const latestAccuracyPct = useMemo(() => {
    const rows = skills?.accuracyByDay ?? [];
    if (rows.length > 0) {
      return Math.round(rows[rows.length - 1].accuracy * 100);
    }
    return null;
  }, [skills]);

  const sparklineGeometry = useMemo(() => {
    const w = 280;
    const h = 56;
    const padX = 6;
    const padY = 8;
    const minVal = Math.min(...accuracyPoints, 0.65);
    const maxVal = Math.max(...accuracyPoints, 1);
    const span = Math.max(0.12, maxVal - minVal);
    const pts = accuracyPoints.map((val, idx) => {
      const x = padX + (idx / Math.max(1, accuracyPoints.length - 1)) * (w - padX * 2);
      const y = h - padY - ((val - minVal) / span) * (h - padY * 2);
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    });
    const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ');
    const area = `${line} L${pts[pts.length - 1].x},${h} L${pts[0].x},${h} Z`;
    const last = pts[pts.length - 1];
    return { line, area, last };
  }, [accuracyPoints]);

  const handleGeneratePracticeSheet = () => {
    const prompt =
      weakKeys.length > 0
        ? `10-question spelling and word practice sheet focusing on weak keys: ${weakKeys.join(', ')}`
        : `10-question spelling and typing word bank practice sheet for ${childName}`;
    onGenerateWeakKeysWorksheet(prompt);
  };

  const handlePrintOfficialPdf = () => {
    document.body.classList.add('printing-records');
    window.print();
    document.body.classList.remove('printing-records');
  };

  return (
    <div className="ts09-plan-stack" data-testid="plan-and-records-view">
      {/* =====================================================================
          1. 41-WEEK PACING CARD (Mock 31 Right Top)
         ===================================================================== */}
      <article className="ts09-card ts09-plan-card" data-testid="plan-pacing-card">
        <div className="ts09-kicker-row">
          <span className="ts09-kicker">{totalWeeks}-WEEK PACING</span>
          {plan && (
            <span className="ts09-mono-muted">
              Week {activeWeekNum}/{totalWeeks}
            </span>
          )}
        </div>

        <h2 className="ts09-plan-headline" data-testid="plan-pacing-headline">
          {plan
            ? isBreakWeek
              ? `Week ${activeWeekNum} (Vacation Break · 0 tasks)`
              : `Week ${activeWeekNum} (${activeWeekTasks} tasks)`
            : 'No curriculum kit active yet'}
        </h2>

        <div className="ts09-progress-track ts09-plan-progress" aria-hidden="true">
          <div
            className="ts09-progress-fill"
            style={{ width: `${plan ? progressPct : 0}%` }}
          />
        </div>

        <div className="ts09-toggle-row">
          <span className="ts09-toggle-label">Vacation Break Week</span>
          <button
            type="button"
            role="switch"
            aria-checked={isBreakWeek}
            aria-label="Toggle Vacation Break Week"
            className={`ts09-switch ${isBreakWeek ? 'is-on' : ''}`}
            data-testid="plan-vacation-toggle"
            disabled={!connected || togglingBreak}
            onClick={() => void handleToggleVacationBreak()}
          >
            <span className="ts09-switch-thumb" />
          </button>
        </div>

        <button
          type="button"
          className="ts09-tactile-btn ts09-btn-surface"
          data-testid="plan-open-curriculum-drawer-btn"
          onClick={() => {
            setDrawerTab('store');
            setDrawerOpen(true);
          }}
        >
          <ShoppingBag size={16} />
          <span>Browse Curriculum Store / Import PDF</span>
        </button>
      </article>

      {/* =====================================================================
          2. TYPING & WEAK KEYS CARD (Mock 31 Right Center)
         ===================================================================== */}
      <article className="ts09-card ts09-plan-card" data-testid="plan-typing-card">
        <div className="ts09-kicker-row">
          <span className="ts09-kicker">TYPING &amp; WEAK KEYS</span>
          {skills?.stage?.id && <span className="ts09-mono-muted">Stage {skills.stage.id}</span>}
        </div>

        <div className="ts09-typing-summary-row" data-testid="plan-typing-summary">
          {weakKeys.length > 0 ? (
            <div className="ts09-weak-keys-wrap">
              <span className="ts09-typing-label">Weak Keys:</span>
              {weakKeys.map((k) => (
                <span key={k} className="ts09-key-pill">
                  {k}
                </span>
              ))}
            </div>
          ) : (
            <span className="ts09-typing-label">No weak keys flagged this week</span>
          )}
          <span className="ts09-accuracy-pill">
            {latestAccuracyPct !== null ? `${latestAccuracyPct}% Accuracy` : 'Ready to track'}
          </span>
        </div>

        {/* Lightweight Inline SVG Sparkline Trend */}
        <div className="ts09-sparkline-box" aria-label="Typing accuracy trend">
          <svg
            viewBox="0 0 280 56"
            className="ts09-sparkline-svg"
            preserveAspectRatio="none"
            role="img"
            aria-label="Typing accuracy sparkline"
          >
            <path d={sparklineGeometry.area} className="ts09-sparkline-area" />
            <path d={sparklineGeometry.line} className="ts09-sparkline-line" />
            <circle
              cx={sparklineGeometry.last.x}
              cy={sparklineGeometry.last.y}
              r="3.5"
              className="ts09-sparkline-dot"
            />
          </svg>
        </div>

        <div className="ts09-plan-btn-pair">
          <button
            type="button"
            className="ts09-tactile-btn ts09-btn-emerald"
            data-testid="plan-typing-generate-sheet-btn"
            onClick={handleGeneratePracticeSheet}
          >
            <Sparkles size={15} />
            <span>Generate Practice Sheet</span>
          </button>

          <button
            type="button"
            className="ts09-tactile-btn ts09-btn-outline"
            data-testid="plan-typing-expand-btn"
            aria-expanded={typingExpanded}
            onClick={() => setTypingExpanded((v) => !v)}
          >
            <span>{typingExpanded ? 'Hide Heatmap' : 'Heatmap & Verses'}</span>
            {typingExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>

        {typingExpanded && (
          <div className="ts09-nested-expand">
            <TypingSkillsCard profileId={profileId} onToast={onToast} />
          </div>
        )}
      </article>

      {/* =====================================================================
          3. HOMESCHOOL TRANSCRIPTS CARD (Mock 31 Right Bottom)
         ===================================================================== */}
      <article className="ts09-card ts09-plan-card" data-testid="plan-transcripts-card">
        <div className="ts09-kicker-row">
          <span className="ts09-kicker">HOMESCHOOL TRANSCRIPTS</span>
        </div>

        <button
          type="button"
          className="ts09-tactile-btn ts09-btn-surface ts09-print-row-btn"
          data-testid="plan-print-official-pdf-btn"
          onClick={handlePrintOfficialPdf}
        >
          <span className="ts09-print-row-left">
            <FileText size={17} />
            <span>Print Official PDF</span>
          </span>
          <Printer size={17} className="ts09-muted-icon" />
        </button>

        <div className="ts09-plan-btn-pair">
          <button
            type="button"
            className="ts09-tactile-btn ts09-btn-outline"
            data-testid="plan-records-expand-btn"
            aria-expanded={recordsExpanded}
            onClick={() => setRecordsExpanded((v) => !v)}
          >
            <span>{recordsExpanded ? 'Hide Subject Log' : 'Subject Hours & CSV'}</span>
            {recordsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          <button
            type="button"
            className="ts09-tactile-btn ts09-btn-outline"
            data-testid="plan-cloud-sync-toggle"
            aria-expanded={cloudExpanded}
            onClick={() => setCloudExpanded((v) => !v)}
          >
            <Cloud size={15} />
            <span>Google Drive Auto-Sync</span>
            {cloudExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>

        {/* Always mounted in DOM so @media print #homeschool-records works immediately */}
        <div
          className={`ts09-records-print-mount ${recordsExpanded ? 'is-expanded' : ''}`}
          data-testid="plan-records-panel-mount"
        >
          <HomeschoolPanels
            profileId={profileId}
            apps={apps}
            section="records"
            onToast={onToast}
          />
        </div>

        {cloudExpanded && (
          <div className="ts09-nested-expand">
            <DeskCloudSyncCard connected={connected} onToast={onToast} />
          </div>
        )}
      </article>

      {/* =====================================================================
          FULL-SCREEN SLIDE-OVER DRAWER: Curriculum Store & 41-Week Pacing
         ===================================================================== */}
      {drawerOpen && (
        <div
          className="ts09-drawer-backdrop"
          data-testid="plan-curriculum-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Curriculum Store and 41-Week Pacing"
          onClick={(ev) => {
            if (ev.target === ev.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="ts09-drawer-sheet">
            <div className="ts09-drawer-header">
              <div className="ts09-drawer-title-group">
                <h2 className="ts09-drawer-title">Curriculum &amp; Pacing</h2>
                <span className="ts09-drawer-sub">{childName}</span>
              </div>
              <button
                type="button"
                className="ts09-drawer-close-btn"
                data-testid="plan-drawer-close-btn"
                aria-label="Close Curriculum Drawer"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="ts09-drawer-seg-bar" role="tablist" aria-label="Curriculum drawer views">
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'store'}
                className={`ts09-drawer-seg-btn ${drawerTab === 'store' ? 'is-active' : ''}`}
                data-testid="plan-drawer-tab-store"
                onClick={() => setDrawerTab('store')}
              >
                Store &amp; Import
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'pacing'}
                className={`ts09-drawer-seg-btn ${drawerTab === 'pacing' ? 'is-active' : ''}`}
                data-testid="plan-drawer-tab-pacing"
                onClick={() => setDrawerTab('pacing')}
              >
                41-Week Pacing
              </button>
            </div>

            <div className="ts09-drawer-body">
              {drawerTab === 'store' ? (
                <CurriculumStore
                  profileId={profileId}
                  childName={childName}
                  connected={connected}
                  onToast={onToast}
                  onOpenPacing={() => setDrawerTab('pacing')}
                />
              ) : (
                <WeeklySchedulePacing
                  profileId={profileId}
                  childName={childName}
                  connected={connected}
                  onToast={onToast}
                  onOpenStore={() => setDrawerTab('store')}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
