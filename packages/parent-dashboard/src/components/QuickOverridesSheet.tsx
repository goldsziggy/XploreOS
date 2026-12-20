import React, { useState } from 'react';
import {
  Clock,
  Coins,
  Compass,
  Play,
  RotateCcw,
  TimerOff,
  X,
  Zap,
} from 'lucide-react';
import {
  adjustCoins,
  clearAllLocks,
  dismissTimeUp,
  extendDashboardChild,
  resumePausedPlay,
  setFreeExploreMode,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface QuickOverridesSheetProps {
  open: boolean;
  connected: boolean;
  profileId?: string;
  childName?: string;
  freeExploreMode: boolean;
  frozenAppTitle?: string | null;
  timeUp?: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const QuickOverridesSheet: React.FC<QuickOverridesSheetProps> = ({
  open,
  connected,
  profileId,
  childName,
  freeExploreMode,
  frozenAppTitle,
  timeUp,
  onClose,
  onRefresh,
  onToast,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (!open) return null;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Quick override failed');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div
      className="gw-modal-backdrop align-bottom"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Overrides"
      data-testid="quick-overrides-sheet"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="gw-sheet">
        <div className="gw-sheet-handle" aria-hidden="true" />
        <div className="gw-dialog-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Zap size={17} className="icon-amber" />
            <h2 className="gw-dialog-title">
              Quick Overrides{childName ? ` · ${childName}` : ''}
            </h2>
          </div>
          <button
            type="button"
            className="gw-icon-btn"
            aria-label="Close quick overrides"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="gw-quick-grid">
          <button
            type="button"
            className={`gw-quick-btn ${freeExploreMode ? 'active' : ''}`}
            disabled={!connected || busyKey !== null}
            data-testid="quick-free-explore-btn"
            onClick={() =>
              void run('free-explore', async () => {
                const next = !freeExploreMode;
                await setFreeExploreMode(next);
                onToast(
                  next ? 'success' : 'info',
                  next ? 'Free Explore Mode enabled.' : 'Free Explore Mode turned off.'
                );
              })
            }
          >
            <Compass size={17} />
            <span>{freeExploreMode ? 'Free Explore · ON' : 'Free Explore Mode'}</span>
          </button>

          <button
            type="button"
            className={`gw-quick-btn ${frozenAppTitle ? 'warn' : ''}`}
            disabled={!connected || busyKey !== null}
            data-testid="quick-resume-sigcont-btn"
            onClick={() =>
              void run('sigcont', async () => {
                await resumePausedPlay(15);
                onToast('success', 'Resumed frozen app · SIGCONT (+15m).');
              })
            }
          >
            <Play size={17} />
            <span>
              {frozenAppTitle ? `Resume ${frozenAppTitle}` : 'Resume Frozen · SIGCONT'}
            </span>
          </button>

          <button
            type="button"
            className="gw-quick-btn"
            disabled={!connected || !profileId || busyKey !== null}
            data-testid="quick-plus15m-btn"
            onClick={() =>
              void run('plus15m', async () => {
                if (!profileId) return;
                await extendDashboardChild(profileId, 'plus_15');
                onToast('success', `Added +15m today${childName ? ` for ${childName}` : ''}.`);
              })
            }
          >
            <Clock size={17} />
            <span>+15m Today</span>
          </button>

          <button
            type="button"
            className="gw-quick-btn"
            disabled={!connected || busyKey !== null}
            data-testid="quick-plus15coins-btn"
            onClick={() =>
              void run('plus15coins', async () => {
                await adjustCoins({
                  delta: 15,
                  note: 'Quick Parent Bonus',
                  announceOnScreenTts: true,
                  profileId,
                });
                onToast('success', `+15 Coins sent${childName ? ` to ${childName}` : ''}!`);
              })
            }
          >
            <Coins size={17} />
            <span>+15 Coins</span>
          </button>

          <button
            type="button"
            className={`gw-quick-btn ${timeUp ? 'warn' : ''}`}
            disabled={!connected || busyKey !== null}
            data-testid="quick-dismiss-timeup-btn"
            onClick={() =>
              void run('timeup', async () => {
                await dismissTimeUp({ profileId, bonusMinutes: 30 });
                onToast('success', 'Time-Up dismissed (+30m).');
              })
            }
          >
            <TimerOff size={17} />
            <span>Dismiss Time-Up</span>
          </button>

          <button
            type="button"
            className="gw-quick-btn"
            disabled={!connected || busyKey !== null}
            data-testid="quick-clear-locks-btn"
            onClick={() =>
              void run('clear-all', async () => {
                await clearAllLocks(profileId);
                onToast('success', 'All locks cleared immediately.');
              })
            }
          >
            <RotateCcw size={17} />
            <span>Clear All Locks</span>
          </button>
        </div>
      </div>
    </div>
  );
};
