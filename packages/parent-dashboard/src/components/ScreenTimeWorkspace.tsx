import React, { useCallback, useEffect, useState } from 'react';
import type { ChildActivityFeedResponse, ScreenTimeSegment } from '@xploreos/shared';
import { ChevronRight, Clock, Play, X, Zap } from 'lucide-react';
import {
  dismissTimeUp,
  extendDashboardChild,
  fetchChildActivityLog,
  resumePausedPlay,
  setFreeExploreMode,
  type AdminOverview,
  type DashboardChild,
} from '../api';
import { ChildActivityLogCard } from './ChildActivityLogCard';
import { ChildThemeCard } from './ChildThemeCard';
import { LiveChildActivityCard } from './LiveChildActivityCard';
import { MasterOverrideBar } from './MasterOverrideBar';
import type { ToastSender } from './PiggyBankCard';
import { SystemAccessPanel } from './SystemAccessPanel';

export interface ScreenTimeWorkspaceProps {
  activeSegment: ScreenTimeSegment;
  overview: AdminOverview;
  activeChild?: DashboardChild;
  selectedChildId: string;
  childrenList: DashboardChild[];
  connected: boolean;
  activityRefreshNonce?: number;
  onSelectChild: (id: string) => void;
  onSelectSegment: (segment: ScreenTimeSegment) => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function formatTime12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number.parseInt(hStr ?? '20', 10);
  const m = Number.parseInt(mStr ?? '0', 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function subtractMinutesLabel(hhmm: string, minusMin: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number.parseInt(hStr ?? '20', 10);
  const m = Number.parseInt(mStr ?? '0', 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return '';
  const total = ((h * 60 + m - minusMin) % 1440 + 1440) % 1440;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return formatTime12h(`${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`);
}

export const ScreenTimeWorkspace: React.FC<ScreenTimeWorkspaceProps> = ({
  activeSegment,
  overview,
  activeChild,
  selectedChildId,
  childrenList,
  connected,
  activityRefreshNonce = 0,
  onSelectChild,
  onSelectSegment,
  onRefresh,
  onToast,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [sharedActivityFeed, setSharedActivityFeed] = useState<ChildActivityFeedResponse | null>(
    null
  );
  const [sharedActivityLoading, setSharedActivityLoading] = useState(true);
  const effectiveChildId = selectedChildId || activeChild?.id;

  const lastActivityLoadedAtRef = React.useRef<number>(0);
  const hasLoadedActivityRef = React.useRef<boolean>(false);

  const loadSharedActivity = useCallback(
    async (showSpinner = false) => {
      if (activeSegment === 'schedule_budgets') return;
      if (!connected) {
        setSharedActivityLoading(false);
        return;
      }
      if (showSpinner && !hasLoadedActivityRef.current) setSharedActivityLoading(true);
      try {
        const next = await fetchChildActivityLog(effectiveChildId || undefined, { limit: 100 });
        setSharedActivityFeed(next);
        hasLoadedActivityRef.current = true;
        lastActivityLoadedAtRef.current = Date.now();
      } catch {
        // Keep last loaded activity feed quietly
      } finally {
        setSharedActivityLoading(false);
      }
    },
    [activeSegment, connected, effectiveChildId]
  );

  useEffect(() => {
    if (activeSegment === 'schedule_budgets') return;
    void loadSharedActivity(!hasLoadedActivityRef.current);
  }, [activeSegment, activityRefreshNonce, loadSharedActivity]);

  useEffect(() => {
    if (!connected || activeSegment === 'schedule_budgets') return;
    const onVisChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastActivityLoadedAtRef.current >= 10_000) {
        void loadSharedActivity(false);
      }
    };
    // WS CHILD_ACTIVITY_UPDATED pushes real-time refreshes; keep a slow 45s safety fallback only
    const timer = window.setInterval(() => {
      if (
        (typeof document === 'undefined' || document.visibilityState === 'visible') &&
        Date.now() - lastActivityLoadedAtRef.current >= 15_000
      ) {
        void loadSharedActivity(false);
      }
    }, 45_000);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [activeSegment, connected, loadSharedActivity]);

  const freeExploreMode = Boolean(
    overview.overrides?.freeExploreMode ?? overview.policies.freeExploreMode
  );
  const bedtimeOverrideUntilMs =
    overview.overrides?.bedtimeOverrideUntilMs ?? overview.policies.bedtimeOverrideUntilMs ?? 0;
  const st = activeChild?.screenTime;
  const limitMinutes =
    st?.limitMinutes ?? activeChild?.dailyLimitMinutes ?? overview.policies.dailyScreenLimitMinutes;
  const remainingMinutes = st?.remainingMinutes ?? limitMinutes;
  const pctLeft =
    limitMinutes > 0 ? Math.max(0, Math.min(100, Math.round((remainingMinutes / limitMinutes) * 100))) : 0;

  const focusedWindow = overview.windows?.find((w) => w.focused) ?? overview.windows?.[0];
  const frozenAppTitle = overview.frozenSession?.frozen ? overview.frozenSession.appTitle : null;
  const activeSurfaceLabel = frozenAppTitle
    ? `${frozenAppTitle} paused`
    : focusedWindow
      ? `${focusedWindow.title} active`
      : 'Desktop ready';
  const childName = activeChild?.displayName ?? 'Explorer';

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Override failed');
    } finally {
      setBusyKey(null);
    }
  };

  if (activeSegment === 'schedule_budgets') {
    return (
      <div className="gw-v09-stack" data-testid="screentime-schedule-segment">
        <ChildThemeCard
          apps={overview.apps}
          childrenProfiles={childrenList}
          selectedId={selectedChildId}
          section="limits"
          onSelect={onSelectChild}
          onChanged={() => void onRefresh()}
          onToast={onToast}
        />
        <SystemAccessPanel
          dictation={overview.dictation}
          systemTelemetry={overview.systemTelemetry}
          windows={overview.windows}
          policies={overview.policies}
          initialLogs={overview.systemLogs}
          connected={connected}
          section="schedule"
          onRefresh={onRefresh}
          onToast={onToast}
        />
      </div>
    );
  }

  const heroToneClass = freeExploreMode
    ? 'tone-ok'
    : st?.timeUp || st?.bedtimeActive
      ? 'tone-danger'
      : remainingMinutes <= 15
        ? 'tone-warn'
        : 'tone-ok';

  return (
    <div className="gw-v09-stack" data-testid="screentime-live-segment">
      {/* Hero Telemetry Card (Mock 33 Left) */}
      <section className="gw-v09-card gw-v09-st-hero" data-testid="screentime-hero-card">
        <div className="gw-v09-st-hero-top">
          <div className={`gw-v09-st-hero-num ${heroToneClass}`} data-testid="screentime-remaining-num">
            {freeExploreMode ? 'Free' : st?.bedtimeActive ? 'Bedtime' : `${remainingMinutes}m`}
          </div>
          <span
            className={`gw-v09-live-dot ${
              st?.timeUp || st?.bedtimeActive ? 'is-warn' : 'is-ok'
            }`}
            aria-hidden="true"
          />
        </div>
        <div className="gw-v09-st-hero-sub">
          {freeExploreMode
            ? `Free Explore active · ${activeSurfaceLabel}`
            : `remaining · ${activeSurfaceLabel}`}
        </div>
        <div className="gw-v09-progress-track" aria-hidden="true">
          <div
            className={`gw-v09-progress-fill ${heroToneClass}`}
            style={{ width: `${freeExploreMode ? 100 : pctLeft}%` }}
          />
        </div>
        <div className="gw-v09-st-hero-foot">
          {freeExploreMode
            ? `Timers paused for ${childName} · Daily cap ${limitMinutes}m`
            : `${remainingMinutes}m left of ${limitMinutes}m limit${
                st && st.extensionMinutes > 0 ? ` (+${st.extensionMinutes}m bonus)` : ''
              }`}
        </div>
      </section>

      {/* Live "Right Now" Child Activity Monitor */}
      <LiveChildActivityCard
        childId={effectiveChildId}
        child={activeChild}
        connected={connected}
        refreshNonce={activityRefreshNonce}
        sharedFeed={sharedActivityFeed}
        onToast={onToast}
      />

      {/* QUICK OVERRIDES 2×2 Squircle Grid (Mock 33 Left) */}
      <section className="gw-v09-section" aria-label="Quick Overrides">
        <h2 className="gw-v09-section-label">QUICK OVERRIDES</h2>
        <div className="gw-v09-grid-2x2" data-testid="gw-overrides-grid">
          <button
            type="button"
            className={`gw-v09-override-tile ${freeExploreMode ? 'is-active-emerald' : ''}`}
            disabled={!connected || busyKey !== null}
            aria-pressed={freeExploreMode}
            data-testid="override-free-explore"
            onClick={() =>
              void runAction('free-explore', async () => {
                const next = !freeExploreMode;
                await setFreeExploreMode(next);
                onToast(
                  next ? 'success' : 'info',
                  next ? 'Free Explore Mode enabled.' : 'Free Explore Mode disabled.'
                );
              })
            }
          >
            <Zap size={20} className="gw-v09-override-icon" />
            <span className="gw-v09-override-title">Free Explore Mode</span>
            <span className="gw-v09-override-sub">
              {freeExploreMode ? 'Active · Tap to restore' : 'Pause time limit'}
            </span>
          </button>

          <button
            type="button"
            className={`gw-v09-override-tile ${frozenAppTitle ? 'is-active-amber' : ''}`}
            disabled={!connected || busyKey !== null}
            data-testid="override-resume-paused"
            onClick={() =>
              void runAction('resume-paused', async () => {
                await resumePausedPlay(15);
                onToast('success', 'Resumed paused app (+15m play window).');
              })
            }
          >
            <Play size={20} className="gw-v09-override-icon" />
            <span className="gw-v09-override-title">Resume Paused App</span>
            <span className="gw-v09-override-sub">
              {frozenAppTitle ? `Resume ${frozenAppTitle}` : 'Instant resume'}
            </span>
          </button>

          <button
            type="button"
            className="gw-v09-override-tile"
            disabled={!connected || !selectedChildId || busyKey !== null}
            data-testid="override-plus-15m"
            onClick={() =>
              void runAction('plus-15m', async () => {
                if (!selectedChildId) return;
                await extendDashboardChild(selectedChildId, 'plus_15');
                onToast('success', `Granted +15m bonus time to ${childName}.`);
              })
            }
          >
            <span className="gw-v09-override-big">+15m</span>
            <span className="gw-v09-override-title">Bonus Time</span>
            <span className="gw-v09-override-sub">+15 min extension</span>
          </button>

          <button
            type="button"
            className={`gw-v09-override-tile ${st?.timeUp ? 'is-active-amber' : ''}`}
            disabled={!connected || busyKey !== null}
            data-testid="override-dismiss-timeup"
            onClick={() =>
              void runAction('dismiss-timeup', async () => {
                await dismissTimeUp({ profileId: selectedChildId, bonusMinutes: 30 });
                onToast('success', `Dismissed Time-Up (+30m) for ${childName}.`);
              })
            }
          >
            <X size={20} className="gw-v09-override-icon" />
            <span className="gw-v09-override-title">Dismiss Time-Up</span>
            <span className="gw-v09-override-sub">Clear active block</span>
          </button>
        </div>
      </section>

      {/* Chronological Child Activity Log */}
      <ChildActivityLogCard
        childId={effectiveChildId}
        childName={childName}
        connected={connected}
        refreshNonce={activityRefreshNonce}
        sharedFeed={sharedActivityFeed}
        sharedLoading={sharedActivityLoading}
        onRefreshFeed={loadSharedActivity}
      />

      {/* TODAY BUDGET & SCHEDULE Glance Card (Mock 33 Left) */}
      <button
        type="button"
        className="gw-v09-card gw-v09-glance-btn"
        data-testid="screentime-schedule-glance"
        onClick={() => onSelectSegment('schedule_budgets')}
      >
        <div className="gw-v09-glance-copy">
          <span className="gw-v09-section-label">TODAY BUDGET &amp; SCHEDULE</span>
          <strong className="gw-v09-glance-title">
            <Clock size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
            Today Budget: {limitMinutes}m · Bedtime: {formatTime12h(overview.policies.bedtimeStart)}
          </strong>
          <span className="gw-v09-glance-sub">
            Auto-pause at bedtime · 15m warning at{' '}
            {subtractMinutesLabel(overview.policies.bedtimeStart, 15)}
          </span>
        </div>
        <ChevronRight size={18} className="gw-v09-glance-chevron" />
      </button>

      {/* Collapsible Additional Master Overrides (Bedtime Override, Unlock Play, Clear Locks, PIN Lockout) */}
      <details className="emub-advanced-details" data-testid="screentime-more-overrides">
        <summary className="emub-advanced-summary">
          <span>More Overrides (Bedtime, Unlock Play Apps, Clear All Locks)</span>
          <span className="emub-advanced-hint">Emergency resets &amp; PIN lockout clear</span>
        </summary>
        <div className="emub-advanced-body">
          <MasterOverrideBar
            profileId={selectedChildId}
            childName={activeChild?.displayName}
            apps={overview.apps}
            overrides={overview.overrides}
            freeExploreMode={freeExploreMode}
            bedtimeOverrideUntilMs={bedtimeOverrideUntilMs}
            bedtimeActive={st?.bedtimeActive}
            timeUp={st?.timeUp}
            frozenAppTitle={frozenAppTitle}
            connected={connected}
            onRefresh={onRefresh}
            onToast={onToast}
          />
        </div>
      </details>
    </div>
  );
};
