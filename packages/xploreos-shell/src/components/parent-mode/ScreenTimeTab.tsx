import React from 'react';
import {
  type ChildActivityCategory,
} from '@xploreos/shared';
import {
  Activity,
  AppWindow,
  Coins,
  Pause,
  Play,
  Printer,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react';
import { formatShortTime, tonePillStyle } from './helpers';

import { useParentMode } from './ParentModeContext';

export const ScreenTimeTab: React.FC = () => {
  const {
    overview,
    worksheets,
    dailyMinutesDraft,
    setDailyMinutesDraft,
    sliderSaveTimerRef,
    activityFeed,
    activityFilter,
    setActivityFilter,
    activityLoading,
    child,
    loadChildActivity,
    freeExplore,
    frozenSession,
    save,
    handleToggleFreeExplore,
    handleResumePausedApp,
    handleClearAllLocks,
    currentSegment,
  } = useParentMode();

  return (
    <>{
              !child ? (
                <p style={{ color: 'var(--xplore-text-muted, #9CA3AF)' }}>Add an explorer profile first.</p>
              ) : currentSegment === 'live_controls' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {/* Remaining Time Hero */}
                  <div className="pm-subcard" style={{ gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <div className="pm-tabular" style={{ fontSize: 36, fontWeight: 800, color: '#10B981', lineHeight: 1.05 }}>
                          {freeExplore
                            ? 'Unlimited'
                            : `${child.screenTime?.remainingMinutes ?? child.dailyLimitMinutes}m`}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 4 }}>
                          remaining · {frozenSession?.frozen ? `${frozenSession.appTitle} paused` : 'XploreOS Desktop active'}
                        </div>
                      </div>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: '50%',
                          background: frozenSession?.frozen ? '#F59E0B' : '#10B981',
                        }}
                      />
                    </div>
                    <div className="pm-progress-track">
                      <div
                        className="pm-progress-fill"
                        style={{
                          width: freeExplore
                            ? '100%'
                            : `${Math.max(
                                4,
                                Math.min(
                                  100,
                                  Math.round(
                                    ((child.screenTime?.remainingMinutes ?? child.dailyLimitMinutes) /
                                      Math.max(1, child.dailyLimitMinutes)) *
                                      100
                                  )
                                )
                              )}%`,
                        }}
                      />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      {child.screenTime?.remainingMinutes ?? child.dailyLimitMinutes}m left of {child.dailyLimitMinutes}m limit
                    </div>
                  </div>

                  {/* 2x2 Quick Overrides Grid (Mock 33) */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="pm-section-kicker">Quick Overrides</div>
                    <div data-testid="parent-master-overrides" className="pm-box-grid-2">
                      <button
                        type="button"
                        data-testid="parent-free-explore-toggle"
                        aria-pressed={freeExplore}
                        className={`pm-box-btn ${freeExplore ? 'active-ok' : ''}`}
                        onClick={() => void handleToggleFreeExplore()}
                      >
                        <Zap size={16} color={freeExplore ? '#10B981' : '#9CA3AF'} />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>Free Explore Mode</div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            {freeExplore ? 'Active · Limits paused' : 'Pause time limit'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        data-testid="parent-quick-resume-btn"
                        className={`pm-box-btn ${frozenSession?.frozen ? 'active-warn' : ''}`}
                        onClick={() => void handleResumePausedApp()}
                      >
                        <Play size={16} color="#10B981" />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>Resume Paused App</div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                            {frozenSession?.frozen ? frozenSession.appTitle : 'Instant resume'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        data-testid="parent-quick-plus15-btn"
                        className="pm-box-btn"
                        onClick={() =>
                          void save(
                            `/api/kid/parent/children/${child.id}/extend`,
                            'POST',
                            { kind: 'plus_15', source: 'parent_mode' },
                            `Added +15m bonus time for ${child.displayName}.`
                          )
                        }
                      >
                        <strong className="pm-tabular" style={{ fontSize: 16 }}>+15m</strong>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>Bonus Time</div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>+15 min extension</div>
                        </div>
                      </button>

                      <button
                        type="button"
                        data-testid="parent-clear-all-locks-btn"
                        className="pm-box-btn"
                        onClick={() => void handleClearAllLocks()}
                      >
                        <X size={16} color="#F59E0B" />
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 750 }}>Dismiss Time-Up</div>
                          <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>Clear active block</div>
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Live "Right Now" + Chronological Activity Log */}
                  <div
                    className="pm-subcard"
                    data-testid="parentmode-activity-log-card"
                    style={{ gap: 12 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Activity size={16} color="#10B981" />
                        <strong style={{ fontSize: 14.5 }}>
                          Right Now: {activityFeed?.live?.activeAppTitle ?? (frozenSession?.frozen ? frozenSession.appTitle : 'Desktop')}
                        </strong>
                        <span
                          style={{
                            ...tonePillStyle(
                              activityFeed?.live?.online && activityFeed.live.activeSurface !== 'idle'
                                ? 'ok'
                                : 'warn'
                            ),
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                          }}
                        >
                          {activityFeed?.live?.online && activityFeed.live.activeSurface !== 'idle'
                            ? 'Active Now'
                            : activityFeed?.live
                              ? `Idle ${Math.max(1, Math.floor(activityFeed.live.idleSeconds / 60))}m`
                              : 'Monitoring'}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ fontSize: 12, padding: '5px 10px' }}
                          disabled={activityLoading}
                          onClick={() => void loadChildActivity(child.id)}
                        >
                          <RefreshCw size={12} />
                          {activityLoading ? 'Refreshing…' : 'Refresh'}
                        </button>
                        <button
                          type="button"
                          className="xploreos-pill-btn"
                          style={{ fontSize: 12, padding: '5px 10px' }}
                          onClick={() => window.print()}
                        >
                          <Printer size={12} />
                          Print Log
                        </button>
                      </div>
                    </div>

                    {activityFeed?.live?.activeDetail ? (
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        {activityFeed.live.activeDetail}
                      </div>
                    ) : null}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <span style={{ ...tonePillStyle('neutral'), fontSize: 11.5, padding: '3px 9px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <AppWindow size={12} />
                        {activityFeed?.live?.openWindowsCount ?? 0} open windows
                      </span>
                      <span style={{ ...tonePillStyle('neutral'), fontSize: 11.5, padding: '3px 9px', borderRadius: 999 }}>
                        {activityFeed?.summary?.totalToday ?? 0} activities today
                      </span>
                      <span style={{ ...tonePillStyle('neutral'), fontSize: 11.5, padding: '3px 9px', borderRadius: 999 }}>
                        {activityFeed?.summary?.worksheetsToday ?? 0} worksheets
                      </span>
                      <span style={{ ...tonePillStyle('neutral'), fontSize: 11.5, padding: '3px 9px', borderRadius: 999 }}>
                        {activityFeed?.summary?.compassPromptsToday ?? 0} Compass asks
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {(
                        [
                          { id: 'all', label: 'All' },
                          { id: 'apps_games', label: 'Apps & Games' },
                          { id: 'school_practice', label: 'School & Practice' },
                          { id: 'compass', label: 'Compass AI' },
                          { id: 'desk_art', label: 'Desk & Art' },
                          { id: 'coins_print', label: 'Coins & Print' },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          className={`pm-child-pill ${activityFilter === chip.id ? 'active' : ''}`}
                          style={{ minHeight: 38, fontSize: 12 }}
                          onClick={() => setActivityFilter(chip.id)}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>

                    {(() => {
                      const filterCategories: Record<
                        typeof activityFilter,
                        readonly ChildActivityCategory[] | null
                      > = {
                        all: null,
                        apps_games: ['app', 'game'],
                        school_practice: ['worksheet', 'practice'],
                        compass: ['compass'],
                        desk_art: ['desk'],
                        coins_print: ['coins', 'print'],
                      };
                      const allowed = filterCategories[activityFilter];
                      const rows = (activityFeed?.entries ?? []).filter((e) =>
                        allowed ? allowed.includes(e.category) : true
                      );
                      if (rows.length === 0) {
                        return (
                          <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)', padding: '6px 2px' }}>
                            No chronological activity recorded in this category yet.
                          </div>
                        );
                      }
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 280, overflowY: 'auto' }}>
                          {rows.slice(0, 30).map((entry) => (
                            <div
                              key={entry.id}
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: '8px 10px',
                                borderRadius: 10,
                                background: 'var(--xplore-surface-input, #171E2B)',
                                border: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.08))',
                              }}
                            >
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 700 }}>{entry.title}</div>
                                {entry.detail ? (
                                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)', marginTop: 2 }}>
                                    {entry.detail}
                                  </div>
                                ) : null}
                              </div>
                              <span
                                className="pm-mono"
                                style={{ fontSize: 11, color: 'var(--xplore-text-muted, #9CA3AF)', flexShrink: 0 }}
                              >
                                {formatShortTime(entry.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Today Budget & Schedule Summary */}
                  <div className="pm-subcard" style={{ gap: 4 }}>
                    <div className="pm-section-kicker">Today Budget &amp; Schedule</div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>
                      Today Budget: {child.dailyLimitMinutes}m · Bedtime: {overview?.policies.bedtimeStart ?? '20:00'} – {overview?.policies.bedtimeEnd ?? '07:00'}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      Auto-pause at bedtime · Hardware air-gap stays enforced during all overrides.
                    </div>
                  </div>
                </div>
              ) : (
                /* Segment 2: Schedule & Budgets */
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="pm-subcard">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label htmlFor="pm-daily-minutes-slider" style={{ fontSize: 14, fontWeight: 700 }}>
                        Daily Screen Budget ({child.displayName})
                      </label>
                      <strong className="pm-tabular" style={{ fontSize: 18, color: 'var(--xplore-accent-cyan, #38BDF8)' }}>
                        {dailyMinutesDraft ?? child.dailyLimitMinutes}m
                      </strong>
                    </div>
                    <input
                      id="pm-daily-minutes-slider"
                      type="range"
                      min={10}
                      max={240}
                      step={5}
                      value={dailyMinutesDraft ?? child.dailyLimitMinutes}
                      onChange={(event) => {
                        const nextMinutes = Number(event.target.value);
                        setDailyMinutesDraft(nextMinutes);
                        if (sliderSaveTimerRef.current !== null) window.clearTimeout(sliderSaveTimerRef.current);
                        sliderSaveTimerRef.current = window.setTimeout(() => {
                          sliderSaveTimerRef.current = null;
                          void save(
                            `/api/kid/parent/children/${child.id}`,
                            'PATCH',
                            { dailyLimitMinutes: nextMinutes },
                            `Daily budget for ${child.displayName} set to ${nextMinutes}m.`
                          );
                        }, 180);
                      }}
                      style={{ width: '100%', accentColor: 'var(--xplore-accent-cyan, #38BDF8)' }}
                    />
                    <div className="pm-tabular" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                      <span>10m</span>
                      <span>60m</span>
                      <span>120m</span>
                      <span>180m</span>
                      <span>240m</span>
                    </div>
                  </div>

                  <div className="pm-bento-2">
                    <div className="pm-subcard">
                      <div className="pm-section-kicker">More Extensions</div>
                      <div className="pm-box-grid-2">
                        {(
                          [
                            { kind: 'plus_15', label: '+15 min' },
                            { kind: 'plus_30', label: '+30 min' },
                            { kind: 'plus_60', label: '+60 min' },
                            { kind: 'until_bedtime', label: 'Until bedtime' },
                          ] as const
                        ).map((ext) => (
                          <button
                            key={ext.kind}
                            type="button"
                            className="xploreos-pill-btn"
                            style={{ justifyContent: 'center' }}
                            onClick={() =>
                              void save(
                                `/api/kid/parent/children/${child.id}/extend`,
                                'POST',
                                { kind: ext.kind, source: 'parent_mode' },
                                `Extended ${child.displayName} (${ext.label}).`
                              )
                            }
                          >
                            {ext.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pm-subcard">
                      <div className="pm-section-kicker">Device Bedtime Schedule</div>
                      <div className="pm-tabular" style={{ fontSize: 22, fontWeight: 750 }}>
                        {overview?.policies.bedtimeStart ?? '20:00'} – {overview?.policies.bedtimeEnd ?? '07:00'}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
                        {child.screenTime?.bedtimeActive
                          ? 'Bedtime window is currently active.'
                          : 'Device is within allowed daytime hours.'}
                      </div>
                    </div>
                  </div>
                </div>
              )
    }</>
  );
};
