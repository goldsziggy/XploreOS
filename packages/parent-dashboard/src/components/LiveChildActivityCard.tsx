import React, { useCallback, useEffect, useState } from 'react';
import type { ChildActivityFeedResponse } from '@xploreos/shared';
import {
  Activity,
  AppWindow,
  Clock,
  Eye,
  FileText,
  Printer,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  fetchChildLiveActivity,
  getActivitySnapshotUrl,
  type DashboardChild,
} from '../api';
import { GuideSpriteAvatar } from './GuideSpriteAvatar';
import type { ToastSender } from './PiggyBankCard';

interface LiveChildActivityCardProps {
  childId?: string;
  child?: DashboardChild;
  connected: boolean;
  refreshNonce?: number;
  sharedFeed?: ChildActivityFeedResponse | null;
  onOpenActivityLog?: () => void;
  onToast?: ToastSender;
}

function formatRemainingClock(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const mins = Math.floor(safe / 60);
  const remSec = safe % 60;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m left`;
  }
  return `${mins}m ${String(remSec).padStart(2, '0')}s left`;
}

export const LiveChildActivityCard: React.FC<LiveChildActivityCardProps> = ({
  childId,
  child,
  connected,
  refreshNonce = 0,
  sharedFeed,
  onOpenActivityLog,
  onToast,
}) => {
  const [feed, setFeed] = useState<ChildActivityFeedResponse | null>(null);
  const [peekOpen, setPeekOpen] = useState(false);
  const [snapshotNonce, setSnapshotNonce] = useState(1);
  const [snapshotFailed, setSnapshotFailed] = useState(false);
  const [refreshingSnapshot, setRefreshingSnapshot] = useState(false);
  const hasSharedFeed = sharedFeed !== undefined;

  const lastLoadedAtRef = React.useRef<number>(0);

  const loadLive = useCallback(async () => {
    if (!connected || hasSharedFeed) return;
    try {
      const next = await fetchChildLiveActivity(childId || undefined);
      setFeed(next);
      lastLoadedAtRef.current = Date.now();
    } catch {
      // Keep last known live state quietly
    }
  }, [childId, connected, hasSharedFeed]);

  useEffect(() => {
    if (hasSharedFeed) return;
    void loadLive();
  }, [hasSharedFeed, loadLive, refreshNonce]);

  useEffect(() => {
    if (!connected || hasSharedFeed) return;
    const onVisChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoadedAtRef.current >= 10_000) {
        void loadLive();
      }
    };
    // WS CHILD_ACTIVITY_UPDATED triggers refreshNonce; keep a slow 45s safety fallback only
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoadedAtRef.current >= 15_000) {
        void loadLive();
      }
    }, 45_000);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [connected, hasSharedFeed, loadLive]);

  useEffect(() => {
    if (!peekOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setPeekOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [peekOpen]);

  const activeFeed = hasSharedFeed ? sharedFeed : feed;
  const live = activeFeed?.live;
  const summary = activeFeed?.summary;
  const displayName = child?.displayName || live?.childName || 'Explorer';
  const idleMinutes = live ? Math.max(1, Math.floor(live.idleSeconds / 60)) : 0;
  const isActiveNow = Boolean(
    live?.online && live.activeSurface !== 'idle' && live.idleSeconds < 120
  );
  const activeTitle = live?.activeAppTitle || 'Desktop';
  const openWindowsCount = live?.openWindowsCount ?? 0;
  const openWindowsHint =
    live?.openWindowTitles && live.openWindowTitles.length > 0
      ? live.openWindowTitles.join(', ')
      : `${openWindowsCount} open windows`;
  const worksheetProgress = live?.activeWorksheetProgress;
  const worksheetPct =
    worksheetProgress && worksheetProgress.total > 0
      ? Math.min(100, Math.round((worksheetProgress.filled / worksheetProgress.total) * 100))
      : null;

  const handleOpenPeek = () => {
    setSnapshotFailed(false);
    setSnapshotNonce((n) => n + 1);
    setPeekOpen(true);
  };

  const handleRefreshSnapshot = () => {
    setRefreshingSnapshot(true);
    setSnapshotFailed(false);
    setSnapshotNonce((n) => n + 1);
    window.setTimeout(() => setRefreshingSnapshot(false), 350);
  };

  const handlePrintPeek = () => {
    document.body.classList.add('printing-peek-screen');
    window.setTimeout(() => {
      window.print();
      document.body.classList.remove('printing-peek-screen');
    }, 60);
  };

  const handleOpenLog = () => {
    if (onOpenActivityLog) {
      onOpenActivityLog();
      return;
    }
    const el = document.getElementById('child-activity-log');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      onToast?.('info', 'Open Screen Time to inspect the full chronological activity log.');
    }
  };

  return (
    <>
      <section
        className="gw-live-activity-card"
        data-testid="live-child-activity-card"
        aria-label="Live Child Activity Monitor"
      >
        <div className="gw-live-activity-main">
          <div className="gw-live-activity-identity">
            <GuideSpriteAvatar
              avatarUrl={child?.avatarUrl}
              size={48}
              radius={14}
              animation={isActiveNow ? 'wave' : 'idle'}
              waveOnHover
              alt={displayName}
              className="gw-live-activity-avatar"
            />
            <div className="gw-live-activity-copy">
              <div className="gw-live-activity-status-row">
                <span
                  className={`gw-live-status-pill ${isActiveNow ? 'is-active' : 'is-idle'}`}
                  data-testid="live-activity-status-badge"
                >
                  <span
                    className={`gw-pulse-dot ${isActiveNow ? 'is-emerald' : 'is-amber'}`}
                    aria-hidden="true"
                  />
                  <span>
                    {isActiveNow
                      ? 'Active Now'
                      : live
                        ? `Idle ${idleMinutes}m`
                        : connected
                          ? 'Connecting…'
                          : 'Offline'}
                  </span>
                </span>
                <span className="gw-live-child-name">{displayName}</span>
              </div>

              <div className="gw-live-right-now" data-testid="live-activity-title">
                Right Now: <strong>{activeTitle}</strong>
              </div>

              {live?.activeDetail && (
                <div className="gw-live-detail">{live.activeDetail}</div>
              )}

              {worksheetProgress && worksheetPct !== null && (
                <div className="gw-live-worksheet-progress">
                  <div className="gw-live-worksheet-meta">
                    <span>Worksheet Progress</span>
                    <strong className="mono-value">
                      {worksheetProgress.filled}/{worksheetProgress.total} ({worksheetPct}%)
                    </strong>
                  </div>
                  <div className="gw-v09-progress-track" aria-hidden="true">
                    <div
                      className="gw-v09-progress-fill tone-ok"
                      style={{ width: `${worksheetPct}%` }}
                    />
                  </div>
                </div>
              )}

              {live?.playSessionRemainingSec != null && (
                <div className="gw-live-timer-badge" data-testid="live-activity-play-timer">
                  <Clock size={13} />
                  <span>
                    {live.activeGameTitle ? `${live.activeGameTitle} · ` : ''}
                    {formatRemainingClock(live.playSessionRemainingSec)}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="gw-live-activity-actions gw-no-print">
            <button
              type="button"
              className="btn btn-secondary btn-sm gw-touch-44"
              data-testid="live-activity-open-log-btn"
              onClick={handleOpenLog}
            >
              <Activity size={15} />
              <span>Activity Log</span>
            </button>

            {live?.screenSnapshotAvailable && (
              <button
                type="button"
                className="btn btn-emerald-solid btn-sm gw-touch-44"
                data-testid="live-activity-peek-btn"
                onClick={handleOpenPeek}
              >
                <Eye size={15} />
                <span>Peek Screen</span>
              </button>
            )}
          </div>
        </div>

        <div className="gw-live-pills-row">
          <span className="gw-live-metric-pill" title={openWindowsHint}>
            <AppWindow size={13} />
            <span>
              {openWindowsCount} open {openWindowsCount === 1 ? 'window' : 'windows'}
            </span>
          </span>
          <span className="gw-live-metric-pill">
            <Activity size={13} />
            <span>{summary?.totalToday ?? 0} activities today</span>
          </span>
          <span className="gw-live-metric-pill">
            <FileText size={13} />
            <span>{summary?.worksheetsToday ?? 0} worksheets</span>
          </span>
          <span className="gw-live-metric-pill">
            <Sparkles size={13} />
            <span>{summary?.compassPromptsToday ?? 0} Compass asks</span>
          </span>
        </div>
      </section>

      {/* Live Peek Screen Modal */}
      {peekOpen && (
        <div
          className="gw-modal-backdrop gw-peek-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Live desktop view for ${displayName}`}
          data-testid="live-peek-screen-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPeekOpen(false);
          }}
        >
          <div className="gw-dialog gw-peek-dialog">
            <div className="gw-dialog-head">
              <div>
                <h2 className="gw-dialog-title">Peek Screen · {displayName}</h2>
                <div className="muted-text" style={{ fontSize: '0.78rem' }}>
                  Right Now: {activeTitle}
                </div>
              </div>
              <button
                type="button"
                className="gw-icon-btn gw-touch-44 gw-no-print"
                aria-label="Close screen preview"
                onClick={() => setPeekOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="gw-peek-frame">
              {!snapshotFailed ? (
                <img
                  key={snapshotNonce}
                  src={getActivitySnapshotUrl(snapshotNonce)}
                  alt={`${displayName}'s live desktop snapshot`}
                  className="gw-peek-img"
                  onError={() => setSnapshotFailed(true)}
                />
              ) : (
                <div className="gw-peek-fallback">
                  Live screen snapshot is currently unavailable on this device. Tap Refresh to try
                  again.
                </div>
              )}
            </div>

            <div className="gw-peek-actions gw-no-print">
              <button
                type="button"
                className="btn btn-secondary gw-touch-44"
                data-testid="peek-screen-refresh-btn"
                onClick={handleRefreshSnapshot}
              >
                <RefreshCw size={15} className={refreshingSnapshot ? 'spin' : ''} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                className="btn btn-emerald-solid gw-touch-44"
                data-testid="peek-screen-print-btn"
                onClick={handlePrintPeek}
              >
                <Printer size={15} />
                <span>Print</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
