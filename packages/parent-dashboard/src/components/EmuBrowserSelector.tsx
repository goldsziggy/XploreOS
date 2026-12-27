import React, { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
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
  Coins,
  Download,
  Gamepad2,
  RefreshCw,
  Search,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import {
  fetchEmuBrowserCatalog,
  getEmuBrowserCoverUrl,
  installEmuBrowserGame,
  launchAppOverride,
  uninstallEmuBrowserGame,
} from '../api';
import { useProgressiveSlice } from '../hooks/useProgressiveSlice';
import { EmuBrowserCard } from './EmuBrowserCard';
import type { ToastSender } from './PiggyBankCard';

interface EmuBrowserSelectorProps {
  connected: boolean;
  apps: AppManifest[];
  onRefresh: () => Promise<void>;
  onToast: ToastSender;
}

type ConsoleFilter = 'all' | 'installed' | EmuBrowserConsoleId;

interface TierPreset {
  tier: EconomyTier;
  label: string;
  hint: string;
  unlockCostCoins: number;
  earnCoinsPer15Min: number;
}

const DEFAULT_TIER_PRESETS: readonly TierPreset[] = [
  {
    tier: 'play',
    label: 'Play · 20 Coins',
    hint: 'Kids spend 20 earned coins per play block',
    unlockCostCoins: 20,
    earnCoinsPer15Min: 0,
  },
  {
    tier: 'learn',
    label: 'Learn · +15 Coins',
    hint: 'Kids earn +15 coins per 15m of play',
    unlockCostCoins: 0,
    earnCoinsPer15Min: 15,
  },
  {
    tier: 'create',
    label: 'Create · Free',
    hint: 'Always unlocked with zero coin cost',
    unlockCostCoins: 0,
    earnCoinsPer15Min: 0,
  },
];

const CONSOLE_DISPLAY_ORDER: ReadonlyArray<{ id: EmuBrowserConsoleId; shortLabel: string }> = [
  { id: 'snes', shortLabel: 'SNES' },
  { id: 'nes', shortLabel: 'NES' },
  { id: 'gba', shortLabel: 'GBA' },
  { id: 'gameboy', shortLabel: 'Game Boy' },
  { id: 'n64', shortLabel: 'N64' },
  { id: 'genesis', shortLabel: 'Genesis' },
  { id: 'psx', shortLabel: 'PS1' },
  { id: 'nds', shortLabel: 'NDS' },
  { id: 'dos', shortLabel: 'DOS' },
  { id: 'gamegear', shortLabel: 'Game Gear' },
  { id: 'atari2600', shortLabel: 'Atari 2600' },
  { id: 'saturn', shortLabel: 'Saturn' },
  { id: 'virtualboy', shortLabel: 'Virtual Boy' },
];

const SHORT_CONSOLE_LABEL: Record<EmuBrowserConsoleId, string> = Object.fromEntries(
  CONSOLE_DISPLAY_ORDER.map((c) => [c.id, c.shortLabel])
) as Record<EmuBrowserConsoleId, string>;

const INITIAL_BATCH = 18;
const SCROLL_BATCH = 18;

function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const EmuBrowserSelector: React.FC<EmuBrowserSelectorProps> = ({
  connected,
  apps,
  onRefresh,
  onToast,
}) => {
  const [catalog, setCatalog] = useState<EmuBrowserCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [consoleFilter, setConsoleFilter] = useState<ConsoleFilter>('all');

  // Default 1-click install economy preset
  const [defaultTier, setDefaultTier] = useState<EconomyTier>('play');

  // Per-card async action tracking
  const [installingPaths, setInstallingPaths] = useState<Record<string, boolean>>({});
  const [busySlugs, setBusySlugs] = useState<Record<string, boolean>>({});
  const [confirmRemoveSlug, setConfirmRemoveSlug] = useState<string | null>(null);

  // Custom rule quick sheet for installing a specific title
  const [sheetItem, setSheetItem] = useState<EmuBrowserCatalogItem | null>(null);
  const [sheetTier, setSheetTier] = useState<EconomyTier>('play');
  const [sheetUnlockCost, setSheetUnlockCost] = useState(20);
  const [sheetEarnCoins, setSheetEarnCoins] = useState(0);
  const [sheetTitleOverride, setSheetTitleOverride] = useState('');

  const loadCatalog = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchEmuBrowserCatalog({ refresh: forceRefresh });
        setCatalog(res);
        if (res.error) {
          setLoadError(res.error);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not load EmuBrowser catalog';
        setLoadError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    if (connected) {
      void loadCatalog(false);
    }
  }, [connected, loadCatalog]);

  // Cross-reference live installed apps from overview so badges stay accurate immediately
  const installedAppBySlug = useMemo(() => {
    const map = new Map<string, AppManifest>();
    for (const app of apps) {
      map.set(app.slug, app);
    }
    return map;
  }, [apps]);

  const indexedItems = useMemo(() => {
    const rawItems = catalog?.items ?? [];
    return rawItems.map((item) => {
      const candidateSlug = item.installedSlug || item.slug;
      const liveInstalled = installedAppBySlug.has(candidateSlug);
      const installed = item.installed || liveInstalled;
      const resolved: EmuBrowserCatalogItem = {
        ...item,
        installed,
        installedSlug: installed ? candidateSlug : null,
      };
      const searchText = `${item.title} ${item.consoleLabel} ${SHORT_CONSOLE_LABEL[item.consoleId] ?? item.consoleId} ${item.slug}`.toLowerCase();
      return { item: resolved, searchText };
    });
  }, [catalog?.items, installedAppBySlug]);

  const installedCount = useMemo(
    () => indexedItems.filter((entry) => entry.item.installed).length,
    [indexedItems]
  );

  // Ordered console chips with counts
  const consoleChips = useMemo(() => {
    const summaryById = new Map<EmuBrowserConsoleId, EmuBrowserConsoleSummary>();
    for (const summary of catalog?.consoles ?? []) {
      summaryById.set(summary.id, summary);
    }
    const countsFromItems = new Map<EmuBrowserConsoleId, number>();
    for (const { item } of indexedItems) {
      countsFromItems.set(item.consoleId, (countsFromItems.get(item.consoleId) ?? 0) + 1);
    }
    return CONSOLE_DISPLAY_ORDER.map((c) => {
      const summary = summaryById.get(c.id);
      const count = summary?.count ?? countsFromItems.get(c.id) ?? 0;
      return {
        id: c.id,
        label: c.shortLabel,
        count,
      };
    });
  }, [catalog?.consoles, indexedItems]);

  const filteredItems = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    const terms = q ? q.split(/\s+/).filter(Boolean) : [];
    const out: EmuBrowserCatalogItem[] = [];
    for (const { item, searchText } of indexedItems) {
      if (consoleFilter === 'installed') {
        if (!item.installed) continue;
      } else if (consoleFilter !== 'all') {
        if (item.consoleId !== consoleFilter) continue;
      }
      if (terms.length > 0 && !terms.every((t) => searchText.includes(t))) continue;
      out.push(item);
    }
    return out;
  }, [consoleFilter, deferredSearchQuery, indexedItems]);

  const { visibleCount, hasMore, sentinelRef, loadMore } = useProgressiveSlice({
    totalCount: filteredItems.length,
    initialCount: INITIAL_BATCH,
    batchSize: SCROLL_BATCH,
    resetKey: `${consoleFilter}::${deferredSearchQuery.trim()}`,
  });

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount]
  );

  const activePreset = useMemo(
    () => DEFAULT_TIER_PRESETS.find((p) => p.tier === defaultTier) ?? DEFAULT_TIER_PRESETS[0],
    [defaultTier]
  );

  const openCustomSheet = useCallback(
    (item: EmuBrowserCatalogItem) => {
      setSheetItem(item);
      setSheetTier(activePreset.tier);
      setSheetUnlockCost(activePreset.unlockCostCoins);
      setSheetEarnCoins(activePreset.earnCoinsPer15Min);
      setSheetTitleOverride(item.title);
    },
    [activePreset]
  );

  const handleInstall = useCallback(
    async (
      item: EmuBrowserCatalogItem,
      custom?: {
        economyTier: EconomyTier;
        unlockCostCoins: number;
        earnCoinsPer15Min: number;
        titleOverride?: string;
      }
    ) => {
      if (installingPaths[item.pagePath]) return;
      const rule = custom ?? {
        economyTier: activePreset.tier,
        unlockCostCoins: activePreset.unlockCostCoins,
        earnCoinsPer15Min: activePreset.earnCoinsPer15Min,
      };

      setInstallingPaths((prev) => ({ ...prev, [item.pagePath]: true }));
      try {
        const res = await installEmuBrowserGame({
          pagePath: item.pagePath,
          economyTier: rule.economyTier,
          unlockCostCoins: rule.economyTier === 'play' ? rule.unlockCostCoins : 0,
          earnCoinsPer15Min: rule.economyTier === 'learn' ? rule.earnCoinsPer15Min : 0,
          ...(rule.titleOverride && rule.titleOverride.trim() && rule.titleOverride.trim() !== item.title
            ? { titleOverride: rule.titleOverride.trim() }
            : {}),
        });

        const installedSlug = res.app?.slug ?? item.slug;
        setCatalog((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((it) =>
              it.pagePath === item.pagePath
                ? { ...it, installed: true, installedSlug }
                : it
            ),
          };
        });

        const sizeText = formatBytesCompact(res.romBytes);
        const shotsText = res.screenshotsCached > 0 ? `, ${res.screenshotsCached} screenshots` : '';
        onToast(
          'success',
          `Added "${res.app?.title ?? item.title}" offline${sizeText ? ` (${sizeText}${shotsText})` : ''}.`
        );
        await onRefresh();
      } catch (err) {
        onToast(
          'error',
          err instanceof Error ? err.message : `Could not install "${item.title}".`
        );
      } finally {
        setInstallingPaths((prev) => {
          const next = { ...prev };
          delete next[item.pagePath];
          return next;
        });
      }
    },
    [activePreset, installingPaths, onRefresh, onToast]
  );

  const handleLaunch = useCallback(
    async (item: EmuBrowserCatalogItem) => {
      const slug = item.installedSlug || item.slug;
      if (busySlugs[slug]) return;
      setBusySlugs((prev) => ({ ...prev, [slug]: true }));
      try {
        await launchAppOverride(slug);
        onToast('success', `Launched "${item.title}" on the kid's device.`);
        await onRefresh();
      } catch (err) {
        onToast('error', err instanceof Error ? err.message : `Could not launch "${item.title}".`);
      } finally {
        setBusySlugs((prev) => {
          const next = { ...prev };
          delete next[slug];
          return next;
        });
      }
    },
    [busySlugs, onRefresh, onToast]
  );

  const handleRemove = useCallback(
    async (item: EmuBrowserCatalogItem) => {
      const slug = item.installedSlug || item.slug;
      if (busySlugs[slug]) return;
      setBusySlugs((prev) => ({ ...prev, [slug]: true }));
      try {
        await uninstallEmuBrowserGame(slug);
        setConfirmRemoveSlug(null);
        setCatalog((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((it) =>
              it.installedSlug === slug || it.pagePath === item.pagePath
                ? { ...it, installed: false, installedSlug: null }
                : it
            ),
          };
        });
        onToast('info', `Removed "${item.title}" from offline library.`);
        await onRefresh();
      } catch (err) {
        onToast('error', err instanceof Error ? err.message : `Could not remove "${item.title}".`);
      } finally {
        setBusySlugs((prev) => {
          const next = { ...prev };
          delete next[slug];
          return next;
        });
      }
    },
    [busySlugs, onRefresh, onToast]
  );

  const handleInstallCard = useCallback((item: EmuBrowserCatalogItem) => {
    void handleInstall(item);
  }, [handleInstall]);
  const handleLaunchCard = useCallback((item: EmuBrowserCatalogItem) => {
    void handleLaunch(item);
  }, [handleLaunch]);
  const handleConfirmRemoveCard = useCallback((item: EmuBrowserCatalogItem) => {
    void handleRemove(item);
  }, [handleRemove]);
  const handleRequestRemove = useCallback((slug: string) => setConfirmRemoveSlug(slug), []);
  const handleCancelRemove = useCallback(() => setConfirmRemoveSlug(null), []);

  const totalCatalogCount = catalog?.totalCount ?? indexedItems.length;

  return (
    <section className="panel-card emub-selector" aria-label="EmuBrowser Offline Retro Library" data-testid="emubrowser-selector">
      {/* Header */}
      <div className="panel-head">
        <div className="panel-title-group">
          <Gamepad2 size={18} className="panel-icon" />
          <div>
            <h2 className="panel-title">EmuBrowser Retro Library</h2>
            <p className="panel-subtitle">
              1-tap offline caching for SNES, GBA, NES, N64, PS1, Genesis, DOS &amp; more — 100% air-gapped &amp; ad-free
            </p>
          </div>
        </div>
        <div className="panel-head-actions">
          {installedCount > 0 && (
            <span className="pill-badge pill-emerald" data-testid="emub-installed-count">
              <Check size={11} /> {installedCount} installed
            </span>
          )}
          <span className="pill-badge pill-slate">
            {totalCatalogCount} titles
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            data-testid="emub-refresh-btn"
            disabled={!connected || loading || refreshing}
            onClick={() => void loadCatalog(true)}
          >
            <RefreshCw size={12} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* Search + Default Economy Tier Controls Bar */}
      <div className="emub-toolbar">
        <div className="emub-search-wrap">
          <Search size={15} className="emub-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="emub-search-input"
            data-testid="emub-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search hundreds of retro titles..."
            aria-label="Search retro titles"
          />
          {searchQuery && (
            <button
              type="button"
              className="emub-search-clear"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
            >
              <X size={13} />
            </button>
          )}
        </div>

        <div className="emub-tier-bar" role="radiogroup" aria-label="Default rule for 1-click Add">
          <span className="emub-tier-bar-label">1-Tap Rule:</span>
          <div className="emub-tier-pills">
            {DEFAULT_TIER_PRESETS.map((preset) => {
              const active = defaultTier === preset.tier;
              return (
                <button
                  key={preset.tier}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`emub-tier-${preset.tier}`}
                  className={`emub-tier-pill tier-${preset.tier} ${active ? 'active' : ''}`}
                  onClick={() => setDefaultTier(preset.tier)}
                  title={preset.hint}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Horizontal Scrollable Console Filter Chips */}
      <div className="emub-console-chips" role="tablist" aria-label="Filter by console">
        <button
          type="button"
          role="tab"
          aria-selected={consoleFilter === 'all'}
          data-testid="emub-console-all"
          className={`emub-console-chip ${consoleFilter === 'all' ? 'active' : ''}`}
          onClick={() => setConsoleFilter('all')}
        >
          <span>All</span>
          <span className="emub-chip-count">{indexedItems.length}</span>
        </button>

        {installedCount > 0 && (
          <button
            type="button"
            role="tab"
            aria-selected={consoleFilter === 'installed'}
            data-testid="emub-console-installed"
            className={`emub-console-chip is-installed-chip ${consoleFilter === 'installed' ? 'active' : ''}`}
            onClick={() => setConsoleFilter('installed')}
          >
            <span>Installed</span>
            <span className="emub-chip-count">{installedCount}</span>
          </button>
        )}

        {consoleChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            role="tab"
            aria-selected={consoleFilter === chip.id}
            data-testid={`emub-console-${chip.id}`}
            className={`emub-console-chip ${consoleFilter === chip.id ? 'active' : ''}`}
            onClick={() => setConsoleFilter(chip.id)}
          >
            <span>{chip.label}</span>
            <span className="emub-chip-count">{chip.count}</span>
          </button>
        ))}
      </div>

      {/* Offline / Stale / Error Notice */}
      {catalog?.stale && (
        <div className="emub-notice warn" role="status">
          <WifiOff size={14} />
          <span>Showing cached catalog snapshot. Tap Refresh when online to sync latest titles.</span>
        </div>
      )}

      {loadError && !catalog?.items.length && (
        <div className="emub-notice error" role="alert">
          <span>{loadError}</span>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={() => void loadCatalog(true)}
          >
            Retry
          </button>
        </div>
      )}

      {/* Poster Card Grid */}
      {loading && !catalog ? (
        <div className="emub-grid" aria-busy="true" aria-label="Loading retro game catalog">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="emub-card is-skeleton">
              <div className="emub-poster emub-skeleton-box" />
              <div className="emub-card-body">
                <div className="emub-skeleton-line" />
                <div className="emub-skeleton-line short" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="empty-state">
          {searchQuery.trim()
            ? `No titles matched "${searchQuery.trim()}". Try another keyword or switch consoles.`
            : 'No titles available in this console category yet.'}
        </div>
      ) : (
        <>
          <div className="emub-grid" data-testid="emub-catalog-grid">
            {visibleItems.map((item) => {
              const installedSlug = item.installedSlug || item.slug;
              const liveApp = item.installed ? installedAppBySlug.get(installedSlug) : undefined;
              const coverSrc = item.installed && liveApp?.iconUrl
                ? getEmuBrowserCoverUrl(liveApp.iconUrl)
                : getEmuBrowserCoverUrl(item.coverPath);

              return (
                <EmuBrowserCard
                  key={item.id}
                  item={item}
                  installedSlug={installedSlug}
                  shortConsole={SHORT_CONSOLE_LABEL[item.consoleId] ?? item.consoleLabel}
                  coverSrc={coverSrc}
                  connected={connected}
                  isInstalling={Boolean(installingPaths[item.pagePath])}
                  isBusy={Boolean(busySlugs[installedSlug])}
                  isConfirmingRemove={confirmRemoveSlug === installedSlug}
                  onInstall={handleInstallCard}
                  onOpenOptions={openCustomSheet}
                  onLaunch={handleLaunchCard}
                  onRequestRemove={handleRequestRemove}
                  onConfirmRemove={handleConfirmRemoveCard}
                  onCancelRemove={handleCancelRemove}
                />
              );
            })}
          </div>

          {hasMore && (
            <div
              ref={sentinelRef}
              style={{ width: '100%', height: 1, pointerEvents: 'none' }}
              aria-hidden="true"
            />
          )}

          {/* Pagination Footer */}
          <div className="emub-pagination">
            <span className="muted-text">
              Showing {visibleItems.length} of {filteredItems.length} title
              {filteredItems.length === 1 ? '' : 's'}
            </span>
            {hasMore && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                data-testid="emub-show-more-btn"
                onClick={loadMore}
              >
                Show more (showing {visibleItems.length} of {filteredItems.length})
              </button>
            )}
          </div>
        </>
      )}

      {/* Custom Rule Quick Sheet (Zero backdrop-filter) */}
      {sheetItem && (
        <div
          className="emub-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Configure ${sheetItem.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheetItem(null);
          }}
        >
          <form
            className="emub-sheet"
            onSubmit={(e) => {
              e.preventDefault();
              const target = sheetItem;
              setSheetItem(null);
              void handleInstall(target, {
                economyTier: sheetTier,
                unlockCostCoins: sheetUnlockCost,
                earnCoinsPer15Min: sheetEarnCoins,
                titleOverride: sheetTitleOverride,
              });
            }}
          >
            <div className="emub-sheet-head">
              <div>
                <div className="emub-sheet-kicker">
                  {SHORT_CONSOLE_LABEL[sheetItem.consoleId] ?? sheetItem.consoleLabel} · OFFLINE INSTALL
                </div>
                <h3 className="emub-sheet-title">{sheetItem.title}</h3>
              </div>
              <button
                type="button"
                className="gw-icon-btn"
                aria-label="Close"
                onClick={() => setSheetItem(null)}
              >
                <X size={16} />
              </button>
            </div>

            <label className="field-label">
              Display Title on Kid&apos;s Shelf
              <input
                type="text"
                className="field-input"
                value={sheetTitleOverride}
                onChange={(e) => setSheetTitleOverride(e.target.value)}
                maxLength={120}
              />
            </label>

            <div className="field-label">
              Economy Tier
              <div className="emub-sheet-tier-grid">
                {DEFAULT_TIER_PRESETS.map((preset) => (
                  <button
                    key={preset.tier}
                    type="button"
                    className={`emub-tier-pill tier-${preset.tier} ${sheetTier === preset.tier ? 'active' : ''}`}
                    onClick={() => {
                      setSheetTier(preset.tier);
                      setSheetUnlockCost(preset.unlockCostCoins);
                      setSheetEarnCoins(preset.earnCoinsPer15Min);
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {sheetTier === 'play' && (
              <label className="field-label">
                <span>
                  <Coins size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                  Unlock Cost: <strong className="mono-value">{sheetUnlockCost} Coins</strong>
                </span>
                <input
                  type="range"
                  className="pill-slider"
                  min={0}
                  max={100}
                  step={5}
                  value={sheetUnlockCost}
                  onChange={(e) => setSheetUnlockCost(Number(e.target.value))}
                />
              </label>
            )}

            {sheetTier === 'learn' && (
              <label className="field-label">
                <span>
                  <Sparkles size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                  Earn Rate: <strong className="mono-value">+{sheetEarnCoins} Coins / 15m</strong>
                </span>
                <input
                  type="range"
                  className="pill-slider"
                  min={5}
                  max={60}
                  step={5}
                  value={sheetEarnCoins}
                  onChange={(e) => setSheetEarnCoins(Number(e.target.value))}
                />
              </label>
            )}

            <div className="emub-sheet-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setSheetItem(null)}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-emerald btn-sm">
                <Download size={13} /> Cache Offline &amp; Add
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};
