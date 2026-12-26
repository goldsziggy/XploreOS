import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  ChildActivityCategory,
  ChildActivityFeedResponse,
  ChildActivityLogEntry,
} from '@xploreos/shared';
import {
  Activity,
  BookOpen,
  Coins,
  Compass,
  Gamepad2,
  Palette,
  Printer,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { fetchChildActivityLog } from '../api';

interface ChildActivityLogCardProps {
  childId?: string;
  childName?: string;
  connected: boolean;
  refreshNonce?: number;
  sharedFeed?: ChildActivityFeedResponse | null;
  sharedLoading?: boolean;
  onRefreshFeed?: (showSpinner?: boolean) => Promise<void> | void;
}

type ActivityFilterId =
  | 'all'
  | 'apps_games'
  | 'school_practice'
  | 'compass'
  | 'desk_art'
  | 'coins_print';

const ACTIVITY_FILTER_CHIPS: ReadonlyArray<{
  id: ActivityFilterId;
  label: string;
  categories: readonly ChildActivityCategory[] | null;
}> = [
  { id: 'all', label: 'All', categories: null },
  { id: 'apps_games', label: 'Apps & Games', categories: ['app', 'game'] },
  { id: 'school_practice', label: 'School & Practice', categories: ['worksheet', 'practice'] },
  { id: 'compass', label: 'Compass AI', categories: ['compass'] },
  { id: 'desk_art', label: 'Desk & Art', categories: ['desk'] },
  { id: 'coins_print', label: 'Coins & Print', categories: ['coins', 'print'] },
];

function formatRelativeAndClock(iso: string): { relative: string; clock: string } {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) {
    return { relative: 'Just now', clock: '' };
  }
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  let relative: string;
  if (diffSec < 45) {
    relative = 'Just now';
  } else if (diffSec < 3600) {
    relative = `${Math.floor(diffSec / 60)}m ago`;
  } else if (diffSec < 86_400) {
    relative = `${Math.floor(diffSec / 3600)}h ago`;
  } else {
    relative = `${Math.floor(diffSec / 86_400)}d ago`;
  }
  const clock = new Date(ts).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  return { relative, clock };
}

function categoryMeta(category: ChildActivityCategory): {
  label: string;
  tone: string;
  icon: React.ReactNode;
} {
  switch (category) {
    case 'game':
      return { label: 'Game', tone: 'accent-sky', icon: <Gamepad2 size={15} /> };
    case 'app':
      return { label: 'App', tone: 'accent-sky', icon: <Activity size={15} /> };
    case 'worksheet':
      return { label: 'Worksheet', tone: 'accent-emerald', icon: <BookOpen size={15} /> };
    case 'practice':
      return { label: 'Practice', tone: 'accent-emerald', icon: <BookOpen size={15} /> };
    case 'compass':
      return { label: 'Compass AI', tone: 'accent-blue', icon: <Compass size={15} /> };
    case 'desk':
      return { label: 'Desk & Art', tone: 'accent-teal', icon: <Palette size={15} /> };
    case 'coins':
      return { label: 'Coins', tone: 'accent-amber', icon: <Coins size={15} /> };
    case 'print':
      return { label: 'Print', tone: 'accent-purple', icon: <Printer size={15} /> };
    default:
      return { label: 'System', tone: 'accent-purple', icon: <Settings size={15} /> };
  }
}

export const ChildActivityLogCard: React.FC<ChildActivityLogCardProps> = ({
  childId,
  childName = 'Explorer',
  connected,
  refreshNonce = 0,
  sharedFeed,
  sharedLoading,
  onRefreshFeed,
}) => {
  const [feed, setFeed] = useState<ChildActivityFeedResponse | null>(null);
  const [filterId, setFilterId] = useState<ActivityFilterId>('all');
  const [loading, setLoading] = useState(true);
  const hasSharedFeed = sharedFeed !== undefined;

  const loadLog = useCallback(
    async (showSpinner = false) => {
      if (hasSharedFeed) return;
      if (!connected) {
        setLoading(false);
        return;
      }
      if (showSpinner) setLoading(true);
      try {
        const next = await fetchChildActivityLog(childId || undefined, { limit: 100 });
        setFeed(next);
      } catch {
        // Keep last loaded log entries quietly
      } finally {
        setLoading(false);
      }
    },
    [childId, connected, hasSharedFeed]
  );

  useEffect(() => {
    if (hasSharedFeed) return;
    void loadLog(true);
  }, [hasSharedFeed, loadLog, refreshNonce]);

  useEffect(() => {
    if (!connected || hasSharedFeed) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadLog(false);
      }
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [connected, hasSharedFeed, loadLog]);

  const activeFeed = hasSharedFeed ? sharedFeed : feed;
  const isLoading = hasSharedFeed ? Boolean(sharedLoading) : loading;
  const entries = activeFeed?.entries ?? [];

  const filteredEntries = useMemo<ChildActivityLogEntry[]>(() => {
    const activeChip = ACTIVITY_FILTER_CHIPS.find((c) => c.id === filterId);
    if (!activeChip?.categories) return entries;
    return entries.filter((entry) => activeChip.categories!.includes(entry.category));
  }, [entries, filterId]);

  return (
    <section
      id="child-activity-log"
      className="gw-v09-card gw-activity-log-card"
      data-testid="child-activity-log-card"
      aria-label="Chronological Child Activity Log"
    >
      <div className="gw-activity-log-head">
        <div style={{ minWidth: 0 }}>
          <div className="gw-v09-section-label">CHRONOLOGICAL ACTIVITY LOG</div>
          <h3 className="gw-activity-log-title">
            {childName}&apos;s Timeline ({filteredEntries.length})
          </h3>
        </div>

        <div className="gw-activity-log-head-actions gw-no-print">
          <button
            type="button"
            className="gw-icon-btn gw-touch-44"
            aria-label="Refresh activity log"
            title="Refresh activity log"
            disabled={!connected || isLoading}
            onClick={() => (onRefreshFeed ? void onRefreshFeed(true) : void loadLog(true))}
            data-testid="activity-log-refresh-btn"
          >
            <RefreshCw size={15} className={isLoading ? 'spin' : ''} />
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm gw-touch-44"
            data-testid="activity-log-print-btn"
            onClick={() => window.print()}
          >
            <Printer size={15} />
            <span>Print Log</span>
          </button>
        </div>
      </div>

      {/* Wrapping >= 44px Category Filter Chips (Zero horizontal scroll at 390px) */}
      <div
        className="gw-activity-filter-chips gw-no-print"
        role="tablist"
        aria-label="Filter activity log by category"
        data-testid="activity-log-filters"
      >
        {ACTIVITY_FILTER_CHIPS.map((chip) => {
          const isActive = filterId === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`activity-filter-${chip.id}`}
              className={`gw-activity-filter-chip ${isActive ? 'is-active' : ''}`}
              onClick={() => setFilterId(chip.id)}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* Chronological Timeline List */}
      {isLoading && entries.length === 0 ? (
        <div className="gw-activity-empty">Loading {childName}&apos;s activity timeline…</div>
      ) : filteredEntries.length === 0 ? (
        <div className="gw-activity-empty" data-testid="activity-log-empty">
          No activity recorded in this category yet. New app launches, worksheets, Compass asks,
          stories, and prints appear here live.
        </div>
      ) : (
        <ol className="gw-activity-timeline" data-testid="activity-log-list">
          {filteredEntries.map((entry) => {
            const meta = categoryMeta(entry.category);
            const { relative, clock } = formatRelativeAndClock(entry.createdAt);
            return (
              <li key={entry.id} className="gw-activity-row">
                <span className={`gw-tile-icon ${meta.tone} gw-activity-row-icon`}>
                  {meta.icon}
                </span>
                <div className="gw-activity-row-body">
                  <div className="gw-activity-row-top">
                    <strong className="gw-activity-row-title">{entry.title}</strong>
                    <span className="gw-activity-cat-badge">{meta.label}</span>
                  </div>
                  {entry.detail && <div className="gw-activity-row-detail">{entry.detail}</div>}
                </div>
                <div className="gw-activity-row-time">
                  <span className="gw-activity-time-rel">{relative}</span>
                  {clock && <span className="gw-activity-time-clock">{clock}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
};
