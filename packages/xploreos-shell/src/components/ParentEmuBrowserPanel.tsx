import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AppManifest,
  EconomyTier,
  EmuBrowserCatalogItem,
  EmuBrowserCatalogResponse,
  EmuBrowserConsoleId,
  EmuBrowserConsoleSummary,
} from '@xploreos/shared';
import {
  Check,
  Disc3,
  Gamepad2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  fetchParentEmuBrowserCatalog,
  getParentEmuBrowserCoverUrl,
  installParentEmuBrowserGame,
  uninstallParentEmuBrowserGame,
} from '../utils/api';

interface ParentEmuBrowserPanelProps {
  token: string;
  apps: AppManifest[];
  onStatus: (msg: string) => void;
  onError: (msg: string | null) => void;
  onCatalogChanged: () => Promise<void>;
}

type ConsoleFilter = 'all' | 'installed' | EmuBrowserConsoleId;

interface TierPreset {
  tier: EconomyTier;
  label: string;
  unlockCostCoins: number;
  earnCoinsPer15Min: number;
}

const TIER_PRESETS: readonly TierPreset[] = [
  { tier: 'play', label: 'Play · 20 Coins', unlockCostCoins: 20, earnCoinsPer15Min: 0 },
  { tier: 'learn', label: 'Learn · +15 Coins', unlockCostCoins: 0, earnCoinsPer15Min: 15 },
  { tier: 'create', label: 'Create · Free', unlockCostCoins: 0, earnCoinsPer15Min: 0 },
];

const CONSOLE_ORDER: ReadonlyArray<{ id: EmuBrowserConsoleId; label: string }> = [
  { id: 'snes', label: 'SNES' },
  { id: 'nes', label: 'NES' },
  { id: 'gba', label: 'GBA' },
  { id: 'gameboy', label: 'Game Boy' },
  { id: 'n64', label: 'N64' },
  { id: 'genesis', label: 'Genesis' },
  { id: 'psx', label: 'PS1' },
  { id: 'nds', label: 'NDS' },
  { id: 'dos', label: 'DOS' },
  { id: 'gamegear', label: 'Game Gear' },
  { id: 'atari2600', label: 'Atari 2600' },
  { id: 'saturn', label: 'Saturn' },
  { id: 'virtualboy', label: 'Virtual Boy' },
];

const SHORT_LABEL: Record<EmuBrowserConsoleId, string> = Object.fromEntries(
  CONSOLE_ORDER.map((c) => [c.id, c.label])
) as Record<EmuBrowserConsoleId, string>;

const PAGE_SIZE = 48;

function monogramForTitle(title: string): string {
  const words = title
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'EB';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase();
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const PANEL_STYLES = `
.pm-emub-wrap {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.pm-emub-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.pm-emub-search {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 260px;
  min-width: 200px;
}
.pm-emub-search-icon {
  position: absolute;
  left: 11px;
  color: var(--xplore-text-muted, #9CA3AF);
  pointer-events: none;
}
.pm-emub-search input {
  width: 100%;
  padding: 8px 34px 8px 34px;
  border-radius: 10px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: var(--xplore-surface-input, #171E2B);
  color: var(--xplore-text-primary, #F3F4F6);
  font-size: 13.5px;
  font-family: inherit;
}
.pm-emub-search input:focus {
  outline: 2px solid var(--xplore-accent-cyan, #38BDF8);
  outline-offset: 1px;
}
.pm-emub-search-clear {
  position: absolute;
  right: 8px;
  border: none;
  background: transparent;
  color: var(--xplore-text-muted, #9CA3AF);
  cursor: pointer;
  padding: 2px;
  display: grid;
  place-items: center;
}
.pm-emub-tier-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.pm-emub-tier-btn {
  padding: 5px 10px;
  border-radius: 999px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: var(--xplore-surface-tile, #1D2534);
  color: var(--xplore-text-secondary, #D1D5DB);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}
.pm-emub-tier-btn.active {
  border-color: var(--xplore-accent-cyan, #38BDF8);
  background: rgba(56, 189, 248, 0.16);
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-emub-chips {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  padding: 2px 0 6px;
}
.pm-emub-chip {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.14));
  background: var(--xplore-surface-tile, #1D2534);
  color: var(--xplore-text-secondary, #D1D5DB);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.pm-emub-chip.active {
  border-color: var(--xplore-accent-cyan, #38BDF8);
  background: rgba(56, 189, 248, 0.16);
  color: var(--xplore-text-primary, #F3F4F6);
}
.pm-emub-chip-count {
  font-family: var(--xplore-font-mono, monospace);
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--xplore-surface-input, #171E2B);
  color: var(--xplore-text-muted, #9CA3AF);
}
.pm-emub-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));
  gap: 12px;
}
.pm-emub-card {
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  background: var(--xplore-surface-tile, #1D2534);
  border: 1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.12));
  overflow: hidden;
  min-width: 0;
}
.pm-emub-card.installed {
  border-color: rgba(16, 185, 129, 0.45);
}
.pm-emub-card.installing {
  border-color: rgba(245, 158, 11, 0.55);
}
.pm-emub-poster {
  position: relative;
  width: 100%;
  aspect-ratio: 2 / 3;
  background: var(--xplore-surface-input, #171E2B);
  overflow: hidden;
  flex-shrink: 0;
}
.pm-emub-poster img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
  display: block;
}
.pm-emub-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--xplore-text-muted, #9CA3AF);
}
.pm-emub-badge {
  position: absolute;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.pm-emub-badge.console {
  top: 7px;
  left: 7px;
  background: #0F172A;
  color: #F8FAFC;
  border: 1px solid rgba(255, 255, 255, 0.2);
}
.pm-emub-badge.installed {
  top: 7px;
  right: 7px;
  background: #10B981;
  color: #052E16;
}
.pm-emub-installing-overlay {
  position: absolute;
  inset: 0;
  background: rgba(11, 15, 24, 0.86);
  color: #F8FAFC;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 10px;
  text-align: center;
  font-size: 11.5px;
  font-weight: 700;
}
.pm-emub-card-body {
  padding: 9px 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
}
.pm-emub-title {
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.25;
  color: var(--xplore-text-primary, #F3F4F6);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 2.05em;
}
.pm-emub-actions {
  margin-top: auto;
  display: flex;
  align-items: center;
  gap: 6px;
}
.pm-emub-spin {
  animation: pmEmubSpin 0.85s linear infinite;
}
@keyframes pmEmubSpin {
  to {
    transform: rotate(360deg);
  }
}
`;

export const ParentEmuBrowserPanel: React.FC<ParentEmuBrowserPanelProps> = ({
  token,
  apps,
  onStatus,
  onError,
  onCatalogChanged,
}) => {
  const [catalog, setCatalog] = useState<EmuBrowserCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [consoleFilter, setConsoleFilter] = useState<ConsoleFilter>('all');
  const [defaultTier, setDefaultTier] = useState<EconomyTier>('play');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const [installingPaths, setInstallingPaths] = useState<Record<string, boolean>>({});
  const [removingSlugs, setRemovingSlugs] = useState<Record<string, boolean>>({});
  const [confirmRemoveSlug, setConfirmRemoveSlug] = useState<string | null>(null);
  const [brokenCovers, setBrokenCovers] = useState<Record<string, boolean>>({});

  const loadCatalog = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      onError(null);
      try {
        const res = await fetchParentEmuBrowserCatalog(token, { refresh: forceRefresh });
        if (!res.ok || !res.catalog) {
          onError(res.error ?? 'Could not load EmuBrowser library.');
          return;
        }
        setCatalog(res.catalog);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onError, token]
  );

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [consoleFilter, searchQuery]);

  const installedBySlug = useMemo(() => {
    const map = new Map<string, AppManifest>();
    for (const app of apps) map.set(app.slug, app);
    return map;
  }, [apps]);

  const items = useMemo(() => {
    return (catalog?.items ?? []).map((item) => {
      const slug = item.installedSlug || item.slug;
      const installed = item.installed || installedBySlug.has(slug);
      return {
        ...item,
        installed,
        installedSlug: installed ? slug : null,
      };
    });
  }, [catalog?.items, installedBySlug]);

  const installedCount = useMemo(() => items.filter((i) => i.installed).length, [items]);

  const consoleChips = useMemo(() => {
    const summaryMap = new Map<EmuBrowserConsoleId, EmuBrowserConsoleSummary>();
    for (const c of catalog?.consoles ?? []) summaryMap.set(c.id, c);
    const counts = new Map<EmuBrowserConsoleId, number>();
    for (const i of items) counts.set(i.consoleId, (counts.get(i.consoleId) ?? 0) + 1);
    return CONSOLE_ORDER.map((c) => ({
      id: c.id,
      label: c.label,
      count: summaryMap.get(c.id)?.count ?? counts.get(c.id) ?? 0,
    }));
  }, [catalog?.consoles, items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    return items.filter((item) => {
      if (consoleFilter === 'installed') {
        if (!item.installed) return false;
      } else if (consoleFilter !== 'all') {
        if (item.consoleId !== consoleFilter) return false;
      }
      if (terms.length === 0) return true;
      const hay = `${item.title} ${item.consoleLabel} ${SHORT_LABEL[item.consoleId] ?? ''} ${item.slug}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [consoleFilter, items, searchQuery]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleLimit),
    [filteredItems, visibleLimit]
  );

  const activePreset = useMemo(
    () => TIER_PRESETS.find((p) => p.tier === defaultTier) ?? TIER_PRESETS[0],
    [defaultTier]
  );

  const handleInstall = async (item: EmuBrowserCatalogItem) => {
    if (installingPaths[item.pagePath]) return;
    setInstallingPaths((prev) => ({ ...prev, [item.pagePath]: true }));
    onError(null);
    try {
      const res = await installParentEmuBrowserGame(token, {
        pagePath: item.pagePath,
        economyTier: activePreset.tier,
        unlockCostCoins: activePreset.unlockCostCoins,
        earnCoinsPer15Min: activePreset.earnCoinsPer15Min,
      });
      if (!res.ok) {
        onError(res.error ?? `Could not install "${item.title}".`);
        return;
      }
      const installedSlug = res.result?.app?.slug ?? item.slug;
      setCatalog((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((it) =>
                it.pagePath === item.pagePath ? { ...it, installed: true, installedSlug } : it
              ),
            }
          : prev
      );
      const sizeText = res.result ? formatBytes(res.result.romBytes) : '';
      onStatus(`Added "${res.result?.app?.title ?? item.title}" offline${sizeText ? ` (${sizeText})` : ''}.`);
      await onCatalogChanged();
    } finally {
      setInstallingPaths((prev) => {
        const next = { ...prev };
        delete next[item.pagePath];
        return next;
      });
    }
  };

  const handleRemove = async (item: EmuBrowserCatalogItem) => {
    const slug = item.installedSlug || item.slug;
    if (removingSlugs[slug]) return;
    setRemovingSlugs((prev) => ({ ...prev, [slug]: true }));
    onError(null);
    try {
      const res = await uninstallParentEmuBrowserGame(token, slug);
      if (!res.ok) {
        onError(res.error ?? `Could not remove "${item.title}".`);
        return;
      }
      setConfirmRemoveSlug(null);
      setCatalog((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((it) =>
                it.installedSlug === slug || it.pagePath === item.pagePath
                  ? { ...it, installed: false, installedSlug: null }
                  : it
              ),
            }
          : prev
      );
      onStatus(`Removed "${item.title}" from offline library.`);
      await onCatalogChanged();
    } finally {
      setRemovingSlugs((prev) => {
        const next = { ...prev };
        delete next[slug];
        return next;
      });
    }
  };

  return (
    <div className="pm-emub-wrap" data-testid="parent-emubrowser-panel">
      <style>{PANEL_STYLES}</style>

      {/* Toolbar: Search + Default Rule + Refresh */}
      <div className="pm-emub-toolbar">
        <div className="pm-emub-search">
          <Search size={14} className="pm-emub-search-icon" aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search hundreds of retro titles..."
            aria-label="Search retro titles"
            data-testid="parent-emub-search"
          />
          {searchQuery ? (
            <button
              type="button"
              className="pm-emub-search-clear"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
            >
              <X size={13} />
            </button>
          ) : null}
        </div>

        <div className="pm-emub-tier-row" role="radiogroup" aria-label="Default rule for 1-click Add">
          {TIER_PRESETS.map((preset) => (
            <button
              key={preset.tier}
              type="button"
              role="radio"
              aria-checked={defaultTier === preset.tier}
              className={`pm-emub-tier-btn ${defaultTier === preset.tier ? 'active' : ''}`}
              onClick={() => setDefaultTier(preset.tier)}
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            className="xploreos-pill-btn"
            style={{ padding: '5px 11px', fontSize: 12 }}
            disabled={loading || refreshing}
            onClick={() => void loadCatalog(true)}
          >
            <RefreshCw size={12} className={refreshing ? 'pm-emub-spin' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Console Filter Chips */}
      <div className="pm-emub-chips" role="tablist" aria-label="Console filter">
        <button
          type="button"
          role="tab"
          aria-selected={consoleFilter === 'all'}
          className={`pm-emub-chip ${consoleFilter === 'all' ? 'active' : ''}`}
          onClick={() => setConsoleFilter('all')}
        >
          <span>All</span>
          <span className="pm-emub-chip-count">{items.length}</span>
        </button>

        {installedCount > 0 ? (
          <button
            type="button"
            role="tab"
            aria-selected={consoleFilter === 'installed'}
            className={`pm-emub-chip ${consoleFilter === 'installed' ? 'active' : ''}`}
            onClick={() => setConsoleFilter('installed')}
          >
            <span>Installed</span>
            <span className="pm-emub-chip-count">{installedCount}</span>
          </button>
        ) : null}

        {consoleChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            role="tab"
            aria-selected={consoleFilter === chip.id}
            className={`pm-emub-chip ${consoleFilter === chip.id ? 'active' : ''}`}
            onClick={() => setConsoleFilter(chip.id)}
          >
            <span>{chip.label}</span>
            <span className="pm-emub-chip-count">{chip.count}</span>
          </button>
        ))}
      </div>

      {catalog?.stale ? (
        <div
          className="pm-subcard"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
            borderColor: 'rgba(245, 158, 11, 0.45)',
            color: '#F59E0B',
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          <WifiOff size={14} />
          Showing cached catalog snapshot. Tap Refresh when online to sync latest titles.
        </div>
      ) : null}

      {/* Box Art Grid */}
      {loading && !catalog ? (
        <div className="pm-subcard" style={{ alignItems: 'center', padding: 28, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
          Loading EmuBrowser retro catalog…
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="pm-subcard" style={{ alignItems: 'center', padding: 24, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
          {searchQuery.trim()
            ? `No retro games matched "${searchQuery.trim()}".`
            : 'No games in this console category yet.'}
        </div>
      ) : (
        <>
          <div className="pm-emub-grid" data-testid="parent-emub-grid">
            {visibleItems.map((item) => {
              const slug = item.installedSlug || item.slug;
              const liveApp = item.installed ? installedBySlug.get(slug) : undefined;
              const coverSrc =
                item.installed && liveApp?.iconUrl
                  ? getParentEmuBrowserCoverUrl(token, liveApp.iconUrl)
                  : getParentEmuBrowserCoverUrl(token, item.coverPath);
              const coverBroken = Boolean(brokenCovers[item.id]);
              const isInstalling = Boolean(installingPaths[item.pagePath]);
              const isRemoving = Boolean(removingSlugs[slug]);
              const isConfirming = confirmRemoveSlug === slug;
              const consoleLabel = SHORT_LABEL[item.consoleId] ?? item.consoleLabel;

              return (
                <article
                  key={item.id}
                  className={`pm-emub-card ${item.installed ? 'installed' : ''} ${isInstalling ? 'installing' : ''}`}
                >
                  <div className="pm-emub-poster">
                    {coverSrc && !coverBroken ? (
                      <img
                        src={coverSrc}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        onError={() => setBrokenCovers((prev) => ({ ...prev, [item.id]: true }))}
                      />
                    ) : (
                      <div className="pm-emub-fallback" aria-hidden="true">
                        {item.mediaType === 'cd-jewel' ? <Disc3 size={26} /> : <Gamepad2 size={26} />}
                        <strong style={{ fontSize: 16, color: 'var(--xplore-text-primary, #F3F4F6)' }}>
                          {monogramForTitle(item.title)}
                        </strong>
                        <span style={{ fontSize: 10.5, fontWeight: 700 }}>{consoleLabel}</span>
                      </div>
                    )}

                    <span className="pm-emub-badge console">{consoleLabel}</span>

                    {item.installed ? (
                      <span className="pm-emub-badge installed">
                        <Check size={10} strokeWidth={3} /> Installed
                      </span>
                    ) : null}

                    {isInstalling ? (
                      <div className="pm-emub-installing-overlay" role="status">
                        <RefreshCw size={18} className="pm-emub-spin" />
                        <span>Caching ROM &amp; Box Art…</span>
                      </div>
                    ) : null}
                  </div>

                  <div className="pm-emub-card-body">
                    <h4 className="pm-emub-title" title={item.title}>
                      {item.title}
                    </h4>

                    <div className="pm-emub-actions">
                      {isInstalling ? (
                        <span style={{ fontSize: 11.5, color: '#F59E0B', fontWeight: 700, width: '100%', textAlign: 'center' }}>
                          Downloading…
                        </span>
                      ) : item.installed ? (
                        isConfirming ? (
                          <>
                            <button
                              type="button"
                              className="xploreos-pill-btn xploreos-pill-danger"
                              style={{ flex: 1, justifyContent: 'center', padding: '5px 8px', fontSize: 12 }}
                              disabled={isRemoving}
                              onClick={() => void handleRemove(item)}
                            >
                              {isRemoving ? 'Removing…' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              className="xploreos-pill-btn"
                              style={{ padding: '5px 8px', fontSize: 12 }}
                              disabled={isRemoving}
                              onClick={() => setConfirmRemoveSlug(null)}
                            >
                              Keep
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="xploreos-pill-btn xploreos-pill-danger"
                            style={{ flex: 1, justifyContent: 'center', padding: '5px 9px', fontSize: 12 }}
                            disabled={isRemoving}
                            onClick={() => setConfirmRemoveSlug(slug)}
                          >
                            <Trash2 size={12} /> Remove
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          className="xploreos-pill-btn xploreos-pill-blue"
                          style={{ flex: 1, justifyContent: 'center', padding: '5px 9px', fontSize: 12 }}
                          onClick={() => void handleInstall(item)}
                        >
                          <Plus size={12} /> Add
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              paddingTop: 6,
              borderTop: '1px solid var(--xplore-border-hairline, rgba(255, 255, 255, 0.1))',
            }}
          >
            <span style={{ fontSize: 12.5, color: 'var(--xplore-text-muted, #9CA3AF)' }}>
              Showing {visibleItems.length} of {filteredItems.length} title{filteredItems.length === 1 ? '' : 's'}
            </span>
            {visibleItems.length < filteredItems.length ? (
              <button
                type="button"
                className="xploreos-pill-btn"
                style={{ padding: '6px 12px', fontSize: 12.5 }}
                onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
              >
                Show more (showing {visibleItems.length} of {filteredItems.length})
              </button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
};
