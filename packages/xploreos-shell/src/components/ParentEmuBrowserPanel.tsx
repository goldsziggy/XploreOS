import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import type {
  AppManifest,
  EconomyTier,
  EmuBrowserCatalogItem,
  EmuBrowserCatalogResponse,
  EmuBrowserConsoleId,
  EmuBrowserConsoleSummary,
} from '@xploreos/shared';
import { RefreshCw, Search, WifiOff, X } from 'lucide-react';
import { useProgressiveSlice } from '../hooks/useProgressiveSlice';
import {
  fetchParentEmuBrowserCatalog,
  getParentEmuBrowserCoverUrl,
  installParentEmuBrowserGame,
  uninstallParentEmuBrowserGame,
} from '../utils/api';
import { ParentEmuBrowserCard } from './parent-mode/ParentEmuBrowserCard';
import '../styles/parent-emubrowser.css';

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

const INITIAL_BATCH = 18;
const SCROLL_BATCH = 18;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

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
  const deferredSearch = useDeferredValue(searchQuery);
  const [consoleFilter, setConsoleFilter] = useState<ConsoleFilter>('all');
  const [defaultTier, setDefaultTier] = useState<EconomyTier>('play');

  const [installingPaths, setInstallingPaths] = useState<Record<string, boolean>>({});
  const [removingSlugs, setRemovingSlugs] = useState<Record<string, boolean>>({});
  const [confirmRemoveSlug, setConfirmRemoveSlug] = useState<string | null>(null);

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

  const installedBySlug = useMemo(() => {
    const map = new Map<string, AppManifest>();
    for (const app of apps) map.set(app.slug, app);
    return map;
  }, [apps]);

  const indexedItems = useMemo(() => {
    return (catalog?.items ?? []).map((item) => {
      const slug = item.installedSlug || item.slug;
      const installed = item.installed || installedBySlug.has(slug);
      const resolved: EmuBrowserCatalogItem = {
        ...item,
        installed,
        installedSlug: installed ? slug : null,
      };
      const searchText = `${item.title} ${item.consoleLabel} ${SHORT_LABEL[item.consoleId] ?? ''} ${item.slug}`.toLowerCase();
      return { item: resolved, searchText };
    });
  }, [catalog?.items, installedBySlug]);

  const installedCount = useMemo(
    () => indexedItems.filter((entry) => entry.item.installed).length,
    [indexedItems]
  );

  const consoleChips = useMemo(() => {
    const summaryMap = new Map<EmuBrowserConsoleId, EmuBrowserConsoleSummary>();
    for (const c of catalog?.consoles ?? []) summaryMap.set(c.id, c);
    const counts = new Map<EmuBrowserConsoleId, number>();
    for (const { item } of indexedItems) counts.set(item.consoleId, (counts.get(item.consoleId) ?? 0) + 1);
    return CONSOLE_ORDER.map((c) => ({
      id: c.id,
      label: c.label,
      count: summaryMap.get(c.id)?.count ?? counts.get(c.id) ?? 0,
    }));
  }, [catalog?.consoles, indexedItems]);

  const filteredItems = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const results: EmuBrowserCatalogItem[] = [];
    for (const { item, searchText } of indexedItems) {
      if (consoleFilter === 'installed') {
        if (!item.installed) continue;
      } else if (consoleFilter !== 'all') {
        if (item.consoleId !== consoleFilter) continue;
      }
      if (terms.length > 0 && !terms.every((t) => searchText.includes(t))) continue;
      results.push(item);
    }
    return results;
  }, [consoleFilter, deferredSearch, indexedItems]);

  const { visibleCount, hasMore, sentinelRef, loadMore } = useProgressiveSlice({
    totalCount: filteredItems.length,
    initialCount: INITIAL_BATCH,
    batchSize: SCROLL_BATCH,
    resetKey: `${consoleFilter}::${deferredSearch.trim()}`,
  });

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount]
  );

  const activePreset = useMemo(
    () => TIER_PRESETS.find((p) => p.tier === defaultTier) ?? TIER_PRESETS[0],
    [defaultTier]
  );

  const handleInstall = useCallback(
    async (item: EmuBrowserCatalogItem) => {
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
    },
    [activePreset, installingPaths, onCatalogChanged, onError, onStatus, token]
  );

  const handleRemove = useCallback(
    async (item: EmuBrowserCatalogItem) => {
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
    },
    [onCatalogChanged, onError, onStatus, removingSlugs, token]
  );

  const handleRequestRemove = useCallback((slug: string) => setConfirmRemoveSlug(slug), []);
  const handleCancelRemove = useCallback(() => setConfirmRemoveSlug(null), []);
  const handleInstallCard = useCallback((item: EmuBrowserCatalogItem) => {
    void handleInstall(item);
  }, [handleInstall]);
  const handleConfirmRemoveCard = useCallback((item: EmuBrowserCatalogItem) => {
    void handleRemove(item);
  }, [handleRemove]);

  return (
    <div className="pm-emub-wrap" data-testid="parent-emubrowser-panel">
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
          <span className="pm-emub-chip-count">{indexedItems.length}</span>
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

      {/* Box Art Grid (progressively lazy-loaded in 18-title batches) */}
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

              return (
                <ParentEmuBrowserCard
                  key={item.id}
                  item={item}
                  slug={slug}
                  consoleLabel={SHORT_LABEL[item.consoleId] ?? item.consoleLabel}
                  coverSrc={coverSrc}
                  isInstalling={Boolean(installingPaths[item.pagePath])}
                  isRemoving={Boolean(removingSlugs[slug])}
                  isConfirming={confirmRemoveSlug === slug}
                  onInstall={handleInstallCard}
                  onRequestRemove={handleRequestRemove}
                  onConfirmRemove={handleConfirmRemoveCard}
                  onCancelRemove={handleCancelRemove}
                />
              );
            })}
          </div>

          {hasMore ? <div ref={sentinelRef} className="pm-emub-sentinel" aria-hidden="true" /> : null}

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
            {hasMore ? (
              <button
                type="button"
                className="xploreos-pill-btn"
                style={{ padding: '6px 12px', fontSize: 12.5 }}
                onClick={loadMore}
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
