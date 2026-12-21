import React, { useState } from 'react';
import type { AppManifest } from '@xploreos/shared';
import {
  Clock,
  Compass,
  KeyRound,
  Moon,
  RotateCcw,
  ShieldOff,
  Unlock,
} from 'lucide-react';
import {
  clearAllLocks,
  clearPinLockout,
  dismissTimeUp,
  setBedtimeOverride,
  setFreeExploreMode,
  unlockAppOverride,
  type AdminOverridesState,
} from '../api';
import type { ToastSender } from './PiggyBankCard';

interface MasterOverrideBarProps {
  profileId?: string;
  childName?: string;
  apps: AppManifest[];
  overrides?: AdminOverridesState;
  freeExploreMode: boolean;
  bedtimeOverrideUntilMs: number;
  bedtimeActive?: boolean;
  timeUp?: boolean;
  frozenAppTitle?: string | null;
  connected: boolean;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

export const MasterOverrideBar: React.FC<MasterOverrideBarProps> = ({
  profileId,
  childName,
  apps,
  overrides,
  freeExploreMode,
  bedtimeOverrideUntilMs,
  bedtimeActive = false,
  timeUp = false,
  frozenAppTitle,
  connected,
  onRefresh,
  onToast,
}) => {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const now = Date.now();
  const bedtimeOverrideRemainingMin =
    bedtimeOverrideUntilMs > now ? Math.max(1, Math.ceil((bedtimeOverrideUntilMs - now) / 60000)) : 0;
  const bedtimeOverrideActive = bedtimeOverrideRemainingMin > 0;
  const playApps = apps.filter((a) => a.economyTier === 'play');
  const unlockedPlayCount = playApps.filter((a) =>
    overrides?.unlockedSlugs?.includes(a.slug)
  ).length;

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    try {
      await fn();
      await onRefresh();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Override action failed');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleFreeExplore = () =>
    void runAction('free-explore', async () => {
      const next = !freeExploreMode;
      await setFreeExploreMode(next);
      onToast(
        next ? 'success' : 'info',
        next
          ? 'Free Explore Mode enabled — all Play-tier padlocks & timers lifted.'
          : 'Free Explore Mode disabled — standard Play-tier budgets restored.'
      );
    });

  const handleClearAll = () =>
    void runAction('clear-all', async () => {
      const res = await clearAllLocks(profileId);
      onToast(
        'success',
        res.message ||
          `All locks cleared${childName ? ` for ${childName}` : ''} (SIGCONT, Time-Up, Bedtime, PIN lockout & AI active).`
      );
    });

  const handleDismissTimeUp = () =>
    void runAction('dismiss-timeup', async () => {
      await dismissTimeUp({ profileId, bonusMinutes: 30 });
      onToast('success', `Dismissed Time-Up & granted +30m${childName ? ` for ${childName}` : ''}.`);
    });

  const handleToggleBedtimeOverride = () =>
    void runAction('bedtime', async () => {
      if (bedtimeOverrideActive) {
        await setBedtimeOverride(0);
        onToast('info', 'Bedtime schedule restored.');
      } else {
        await setBedtimeOverride(120);
        onToast('success', 'Bedtime overridden for 2 hours.');
      }
    });

  const handleUnlockAllPlay = () =>
    void runAction('unlock-play', async () => {
      if (playApps.length === 0) {
        await unlockAppOverride({ slug: '*', durationMinutes: 60 });
        onToast('success', 'Unlocked all Play-tier apps for 60m.');
        return;
      }
      await Promise.all(
        playApps.map((app) => unlockAppOverride({ slug: app.slug, durationMinutes: 60 }))
      );
      onToast('success', `Unlocked ${playApps.length} Play-tier app${playApps.length === 1 ? '' : 's'} for 60m.`);
    });

  const handleClearPinLockout = () =>
    void runAction('pin-lockout', async () => {
      await clearPinLockout();
      onToast('success', 'Parent PIN lockout counter cleared.');
    });

  return (
    <section
      className="override-strip"
      aria-label="Master Lock Overrides"
      data-testid="master-override-bar"
    >
      <div className="override-strip-label">
        <ShieldOff size={14} className="override-strip-icon" />
        <span>MASTER OVERRIDES</span>
        {frozenAppTitle && (
          <span className="pill-badge pill-amber" style={{ marginLeft: 4 }}>
            Paused: {frozenAppTitle}
          </span>
        )}
      </div>

      <div className="gw-quick-grid" data-testid="gw-overrides-grid">
        <button
          type="button"
          className={`gw-box-btn ${freeExploreMode ? 'active-emerald' : ''}`}
          disabled={!connected || busyKey !== null}
          onClick={handleToggleFreeExplore}
          aria-pressed={freeExploreMode}
          data-testid="override-free-explore"
          title="1-click toggle removing all Play-tier padlocks and timers"
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Free Explore Mode</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-emerald" aria-hidden="true">
              <Compass size={16} />
            </span>
            <span className={`gw-tile-status ${freeExploreMode ? 'tone-ok' : 'tone-neutral'}`}>
              {freeExploreMode ? 'ON' : 'OFF'}
            </span>
          </div>
        </button>

        <button
          type="button"
          className="gw-box-btn active-amber"
          disabled={!connected || busyKey !== null}
          onClick={handleClearAll}
          data-testid="override-clear-all"
          title="Master reset: SIGCONT resume, dismiss Time-Up, override bedtime, clear PIN lockout, wake AI"
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Clear All Locks</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-amber" aria-hidden="true">
              <RotateCcw size={16} className={busyKey === 'clear-all' ? 'spin' : ''} />
            </span>
            <span className="gw-tile-status tone-warn">
              {busyKey === 'clear-all' ? 'Clearing…' : 'Reset'}
            </span>
          </div>
        </button>

        <button
          type="button"
          className={`gw-box-btn ${timeUp ? 'active-amber' : ''}`}
          disabled={!connected || busyKey !== null}
          onClick={handleDismissTimeUp}
          data-testid="override-dismiss-timeup"
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Dismiss Time-Up</span>
          </div>
          <div className="gw-box-bottom">
            <span
              className={`gw-tile-icon ${timeUp ? 'accent-amber' : 'accent-purple'}`}
              aria-hidden="true"
            >
              <Clock size={16} />
            </span>
            <span className={`gw-tile-status ${timeUp ? 'tone-warn' : 'tone-neutral'}`}>
              {timeUp ? 'Time Up · +30m' : '+30m'}
            </span>
          </div>
        </button>

        <button
          type="button"
          className={`gw-box-btn ${
            bedtimeOverrideActive ? 'active-emerald' : bedtimeActive ? 'active-amber' : ''
          }`}
          disabled={!connected || busyKey !== null}
          onClick={handleToggleBedtimeOverride}
          aria-pressed={bedtimeOverrideActive}
          data-testid="override-bedtime"
        >
          <div className="gw-box-top">
            <span className="gw-box-title">
              {bedtimeOverrideActive ? 'Restore Bedtime' : 'Override Bedtime'}
            </span>
          </div>
          <div className="gw-box-bottom">
            <span
              className={`gw-tile-icon ${
                bedtimeOverrideActive
                  ? 'accent-emerald'
                  : bedtimeActive
                    ? 'accent-amber'
                    : 'accent-blue'
              }`}
              aria-hidden="true"
            >
              <Moon size={16} />
            </span>
            <span
              className={`gw-tile-status ${
                bedtimeOverrideActive ? 'tone-ok' : bedtimeActive ? 'tone-warn' : 'tone-neutral'
              }`}
            >
              {bedtimeOverrideActive
                ? `${bedtimeOverrideRemainingMin}m left`
                : bedtimeActive
                  ? 'Active · 2h'
                  : '+2h'}
            </span>
          </div>
        </button>

        <button
          type="button"
          className={`gw-box-btn ${
            playApps.length > 0 && unlockedPlayCount === playApps.length ? 'active-emerald' : ''
          }`}
          disabled={!connected || busyKey !== null}
          onClick={handleUnlockAllPlay}
          data-testid="override-unlock-all-play"
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Unlock Play Apps</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-sky" aria-hidden="true">
              <Unlock size={16} />
            </span>
            <span
              className={`gw-tile-status ${
                playApps.length > 0 && unlockedPlayCount === playApps.length
                  ? 'tone-ok'
                  : 'tone-neutral'
              }`}
            >
              {playApps.length > 0 ? `${unlockedPlayCount}/${playApps.length}` : '60m'}
            </span>
          </div>
        </button>

        <button
          type="button"
          className={`gw-box-btn ${overrides?.pinLockoutActive ? 'active-rose' : ''}`}
          disabled={!connected || busyKey !== null}
          onClick={handleClearPinLockout}
          data-testid="override-clear-pin-lockout"
        >
          <div className="gw-box-top">
            <span className="gw-box-title">Clear PIN Lockout</span>
          </div>
          <div className="gw-box-bottom">
            <span className="gw-tile-icon accent-rose" aria-hidden="true">
              <KeyRound size={16} />
            </span>
            <span
              className={`gw-tile-status ${
                overrides?.pinLockoutActive ? 'tone-danger' : 'tone-neutral'
              }`}
            >
              {overrides?.pinLockoutActive ? 'Locked' : 'Clear'}
            </span>
          </div>
        </button>
      </div>
    </section>
  );
};
