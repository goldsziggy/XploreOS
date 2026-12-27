import React, { useMemo, useState } from 'react';
import { THEME_TOKENS, type AppManifest, type UnifiedWindowEntry } from '@xploreos/shared';
import {
  Coins,
  Download,
  Gamepad2,
  Play,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  closeAppOverride,
  getEmuBrowserCoverUrl,
  launchAppOverride,
  patchApp,
  pullLatestGlyphkin,
  uninstallEmuBrowserGame,
  unlockAppOverride,
  type DashboardChild,
} from '../api';
import { AddGameWizardSheet } from './AddGameWizardSheet';
import { GlyphkinUpdateCard } from './GlyphkinUpdateCard';
import type { ToastSender } from './PiggyBankCard';

export interface GamesLibraryWorkspaceProps {
  apps: AppManifest[];
  activeChild?: DashboardChild;
  unlockedSlugs: string[];
  freeExploreMode: boolean;
  windows: UnifiedWindowEntry[];
  connected: boolean;
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

function appBadgeSummary(app: AppManifest): { text: string; tone: 'play' | 'learn' | 'free' } {
  const platform =
    app.packageSpec?.platformLabel ||
    (app.retro?.engine ? app.retro.engine.toUpperCase() : '');
  if (app.economyTier === 'play') {
    const cost = app.unlockCostCoins > 0 ? `${app.unlockCostCoins}c` : 'Free';
    const block = `${app.sessionBlockMinutes || 15}m`;
    return {
      text: platform ? `${platform} · ${cost} / ${block}` : `${cost} / ${block}`,
      tone: 'play',
    };
  }
  if (app.economyTier === 'learn' && app.earnCoinsPer15Min > 0) {
    return { text: `+${app.earnCoinsPer15Min}c`, tone: 'learn' };
  }
  return { text: 'Free', tone: 'free' };
}

export const GamesLibraryWorkspace: React.FC<GamesLibraryWorkspaceProps> = ({
  apps,
  activeChild,
  unlockedSlugs,
  freeExploreMode,
  windows,
  connected,
  onRefresh,
  onToast,
}) => {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [tierFilter, setTierFilter] = useState<'all' | 'play' | 'learn' | 'create'>('all');
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [editingApp, setEditingApp] = useState<AppManifest | null>(null);
  const [editUnlockCost, setEditUnlockCost] = useState(20);
  const [editEarnRate, setEditEarnRate] = useState(15);
  const [editSessionMin, setEditSessionMin] = useState(15);

  const childName = activeChild?.displayName ?? 'Explorer';
  const ageTierLabel = activeChild?.theme ? THEME_TOKENS[activeChild.theme]?.label : 'Explorers';

  const filteredApps = useMemo(() => {
    if (tierFilter === 'all') return apps;
    return apps.filter((a) => a.economyTier === tierFilter);
  }, [apps, tierFilter]);

  const visibleCount = useMemo(() => apps.filter((a) => a.visible).length, [apps]);

  const handleToggleVisible = async (app: AppManifest) => {
    setBusySlug(app.slug);
    try {
      await patchApp(app.slug, { visible: !app.visible });
      await onRefresh();
      onToast('info', `${app.title} ${!app.visible ? 'shown' : 'hidden'} on ${childName}'s shelf.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Visibility update failed');
    } finally {
      setBusySlug(null);
    }
  };

  const handleLaunch = async (app: AppManifest) => {
    setBusySlug(app.slug);
    try {
      await launchAppOverride(app.slug);
      await onRefresh();
      onToast('success', `Launched "${app.title}" on desktop.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Could not launch ${app.title}`);
    } finally {
      setBusySlug(null);
    }
  };

  const handleUnlock = async (app: AppManifest) => {
    setBusySlug(app.slug);
    try {
      await unlockAppOverride({ slug: app.slug, durationMinutes: 60 });
      await onRefresh();
      onToast('success', `Unlocked "${app.title}" for 60m.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Could not unlock ${app.title}`);
    } finally {
      setBusySlug(null);
    }
  };

  const handleCloseWindow = async (app: AppManifest, pid?: number) => {
    setBusySlug(app.slug);
    try {
      await closeAppOverride({ slug: app.slug, pid: pid && pid > 0 ? pid : undefined });
      await onRefresh();
      onToast('info', `Closed "${app.title}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Could not close ${app.title}`);
    } finally {
      setBusySlug(null);
    }
  };

  const openAppControls = (app: AppManifest) => {
    setEditingApp(app);
    setEditUnlockCost(app.unlockCostCoins);
    setEditEarnRate(app.earnCoinsPer15Min);
    setEditSessionMin(app.sessionBlockMinutes || 15);
  };

  const handleSaveAppRules = async () => {
    if (!editingApp) return;
    setBusySlug(editingApp.slug);
    try {
      await patchApp(editingApp.slug, {
        unlockCostCoins: editUnlockCost,
        earnCoinsPer15Min: editEarnRate,
        sessionBlockMinutes: editSessionMin,
      });
      await onRefresh();
      onToast('success', `Updated rules for ${editingApp.title}.`);
      setEditingApp(null);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Rule update failed');
    } finally {
      setBusySlug(null);
    }
  };

  const handleUninstallEmu = async (app: AppManifest) => {
    setBusySlug(app.slug);
    try {
      await uninstallEmuBrowserGame(app.slug);
      await onRefresh();
      setEditingApp(null);
      onToast('info', `Removed "${app.title}" from offline library.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Uninstall failed');
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <div className="gw-v09-stack" data-testid="games-library-workspace">
      {/* Prominent Full-Width + Add Game or App CTA (Mock 32 Center) */}
      <button
        type="button"
        className="gw-v09-add-game-cta"
        data-testid="add-game-wizard-open-btn"
        onClick={() => setWizardOpen(true)}
      >
        <Plus size={18} />
        <span>Add Game or App</span>
      </button>

      {/* 1-Click Get Latest Glyphkin Release Updater */}
      <GlyphkinUpdateCard connected={connected} onRefresh={onRefresh} onToast={onToast} />

      {/* CURRENT LIBRARY Header + Compact Filter */}
      <div className="gw-v09-section-head">
        <h2 className="gw-v09-section-label">
          CURRENT LIBRARY ({visibleCount}/{apps.length})
        </h2>
        <div className="gw-v09-mini-filters" role="tablist" aria-label="Filter library">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'play', label: 'Games' },
              { id: 'learn', label: 'Learn' },
              { id: 'create', label: 'Free' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={tierFilter === f.id}
              className={`gw-v09-filter-chip ${tierFilter === f.id ? 'is-active' : ''}`}
              onClick={() => setTierFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2-Column Library Squircle Cards (Mock 32 Center) */}
      {filteredApps.length === 0 ? (
        <div className="empty-state">
          No apps in this category yet. Tap <strong>+ Add Game or App</strong> above to sideload a
          .ZIP or EmuBrowser title.
        </div>
      ) : (
        <div className="gw-v09-library-grid" data-testid="games-library-grid">
          {filteredApps.map((app) => {
            const badge = appBadgeSummary(app);
            const isBusy = busySlug === app.slug;
            const running = windows.find((w) => w.slug === app.slug || w.appId === app.slug);
            const coverSrc = getEmuBrowserCoverUrl(app.packageSpec?.frontCoverUrl || app.iconUrl);

            return (
              <article
                key={app.slug}
                className={`gw-v09-app-card ${!app.visible ? 'is-hidden-app' : ''}`}
                data-testid={`game-card-${app.slug}`}
              >
                <div className="gw-v09-app-card-top">
                  <button
                    type="button"
                    className="gw-v09-app-art-btn"
                    onClick={() => openAppControls(app)}
                    aria-label={`Manage ${app.title}`}
                    title={`Manage ${app.title}`}
                  >
                    {coverSrc ? (
                      <img src={coverSrc} alt="" loading="lazy" />
                    ) : (
                      <Gamepad2 size={22} />
                    )}
                    {running && <span className="gw-v09-running-dot" title="Running now" />}
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={app.visible}
                    aria-label={`Toggle ${app.title}`}
                    data-testid={`game-toggle-${app.slug}`}
                    className={`gw-v09-switch ${app.visible ? 'is-on' : ''}`}
                    disabled={!connected || isBusy}
                    onClick={() => void handleToggleVisible(app)}
                  >
                    <span className="gw-v09-switch-thumb" />
                  </button>
                </div>

                <button
                  type="button"
                  className="gw-v09-app-card-info"
                  onClick={() => openAppControls(app)}
                >
                  <div className="gw-v09-app-title">{app.title}</div>
                  <div className={`gw-v09-app-badge tone-${badge.tone}`}>
                    {badge.tone === 'learn' && <Coins size={11} />}
                    {badge.tone === 'free' && <Sparkles size={11} />}
                    <span>{badge.text}</span>
                  </div>
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Quick Control & Economy Drawer for Tapped App */}
      {editingApp && (
        <div
          className="gw-modal-backdrop align-bottom"
          role="dialog"
          aria-modal="true"
          aria-label={`Manage ${editingApp.title}`}
          data-testid="game-quick-settings-sheet"
          onClick={(ev) => {
            if (ev.target === ev.currentTarget) setEditingApp(null);
          }}
        >
          <div className="gw-sheet">
            <div className="gw-sheet-handle" aria-hidden="true" />
            <div className="gw-dialog-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <SlidersHorizontal size={17} />
                <h2 className="gw-dialog-title">{editingApp.title}</h2>
              </div>
              <button
                type="button"
                className="gw-icon-btn"
                aria-label="Close app controls"
                onClick={() => setEditingApp(null)}
              >
                <X size={17} />
              </button>
            </div>

            <div className="gw-v09-stack">
              {/* Quick Remote Actions */}
              <div className="gw-v09-inline-actions">
                <button
                  type="button"
                  className="btn btn-emerald"
                  style={{ minHeight: 44, flex: 1 }}
                  disabled={!connected || busySlug === editingApp.slug}
                  onClick={() => void handleLaunch(editingApp)}
                >
                  <Play size={14} /> Launch
                </button>
                {editingApp.slug === 'glyphkin' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    data-testid="game-sheet-pull-latest-glyphkin-btn"
                    style={{ minHeight: 44, flex: 1 }}
                    disabled={!connected || busySlug === editingApp.slug}
                    onClick={() => {
                      setBusySlug('glyphkin');
                      void pullLatestGlyphkin('auto')
                        .then(async (res) => {
                          if (!res.ok) throw new Error(res.error || res.message);
                          await onRefresh();
                          onToast('success', res.message);
                        })
                        .catch((err) => {
                          onToast('error', err instanceof Error ? err.message : 'Glyphkin update failed');
                        })
                        .finally(() => setBusySlug(null));
                    }}
                  >
                    <Download size={14} /> Get Latest
                  </button>
                )}
                {editingApp.economyTier === 'play' &&
                  !freeExploreMode &&
                  !unlockedSlugs.includes(editingApp.slug) && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ minHeight: 44, flex: 1 }}
                      disabled={!connected || busySlug === editingApp.slug}
                      onClick={() => void handleUnlock(editingApp)}
                    >
                      <Unlock size={14} /> Unlock 60m
                    </button>
                  )}
                {windows.find((w) => w.slug === editingApp.slug) && (
                  <button
                    type="button"
                    className="btn btn-crimson-ghost"
                    style={{ minHeight: 44 }}
                    disabled={!connected || busySlug === editingApp.slug}
                    onClick={() =>
                      void handleCloseWindow(
                        editingApp,
                        windows.find((w) => w.slug === editingApp.slug)?.pid
                      )
                    }
                  >
                    <X size={14} /> Close
                  </button>
                )}
              </div>

              {/* Economy & Session Rules */}
              <div className="gw-v09-card gw-v09-rules-card">
                {editingApp.economyTier === 'play' ? (
                  <div className="gw-v09-rule-row">
                    <span className="gw-v09-rule-label">
                      Unlock Cost: <strong>{editUnlockCost} Coins</strong>
                    </span>
                    <div className="gw-v09-stepper">
                      <button
                        type="button"
                        className="gw-v09-step-btn"
                        onClick={() => setEditUnlockCost((c) => Math.max(0, c - 5))}
                      >
                        −
                      </button>
                      <span className="gw-v09-step-val">{editUnlockCost}</span>
                      <button
                        type="button"
                        className="gw-v09-step-btn"
                        onClick={() => setEditUnlockCost((c) => Math.min(100, c + 5))}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="gw-v09-rule-row">
                    <span className="gw-v09-rule-label">
                      Earn / 15m: <strong>+{editEarnRate} Coins</strong>
                    </span>
                    <div className="gw-v09-stepper">
                      <button
                        type="button"
                        className="gw-v09-step-btn"
                        onClick={() => setEditEarnRate((c) => Math.max(0, c - 5))}
                      >
                        −
                      </button>
                      <span className="gw-v09-step-val">+{editEarnRate}</span>
                      <button
                        type="button"
                        className="gw-v09-step-btn"
                        onClick={() => setEditEarnRate((c) => Math.min(60, c + 5))}
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}

                <div className="gw-v09-rule-row">
                  <span className="gw-v09-rule-label">
                    Session: <strong>{editSessionMin} min</strong>
                  </span>
                  <div className="gw-v09-stepper">
                    <button
                      type="button"
                      className="gw-v09-step-btn"
                      onClick={() => setEditSessionMin((m) => Math.max(5, m - 5))}
                    >
                      −
                    </button>
                    <span className="gw-v09-step-val">{editSessionMin}m</span>
                    <button
                      type="button"
                      className="gw-v09-step-btn"
                      onClick={() => setEditSessionMin((m) => Math.min(90, m + 5))}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="gw-v09-inline-actions">
                <button
                  type="button"
                  className="gw-v09-cta-emerald"
                  style={{ flex: 1 }}
                  disabled={!connected || busySlug === editingApp.slug}
                  onClick={() => void handleSaveAppRules()}
                >
                  Save Rules
                </button>
                {editingApp.runner === 'retro' && (
                  <button
                    type="button"
                    className="btn btn-crimson-ghost"
                    style={{ minHeight: 48 }}
                    disabled={!connected || busySlug === editingApp.slug}
                    onClick={() => void handleUninstallEmu(editingApp)}
                    title="Uninstall offline ROM"
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2-Step Add Game Wizard Sheet */}
      <AddGameWizardSheet
        open={wizardOpen}
        connected={connected}
        childName={childName}
        ageTierLabel={ageTierLabel}
        apps={apps}
        onClose={() => setWizardOpen(false)}
        onRefresh={onRefresh}
        onToast={onToast}
      />
    </div>
  );
};
