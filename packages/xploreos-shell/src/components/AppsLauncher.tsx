import React from 'react';
import type { AppManifest } from '@xploreos/shared';
import { Lock, PackageOpen, Sparkles } from 'lucide-react';
import { resolveLoopbackUrl } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export type AppsFilter = 'all' | 'learn' | 'create' | 'play';

export interface AppsLauncherProps {
  apps: AppManifest[];
  filter: AppsFilter;
  unlockedSlugs: string[];
  freeExploreMode: boolean;
  rattlingSlug: string | null;
  onFilterChange: (filter: AppsFilter) => void;
  onLaunch: (app: AppManifest) => void;
  onOpenGamesLibrary?: () => void;
}

const FILTER_TABS: Array<{ id: AppsFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'learn', label: 'Learn · +15' },
  { id: 'create', label: 'Create' },
  { id: 'play', label: 'Play · 20' },
];

export const AppsLauncher: React.FC<AppsLauncherProps> = React.memo(({
  apps,
  filter,
  unlockedSlugs,
  freeExploreMode,
  rattlingSlug,
  onFilterChange,
  onLaunch,
  onOpenGamesLibrary,
}) => {
  const filteredApps = apps.filter((app) => filter === 'all' || app.economyTier === filter);

  return (
    <div
      data-testid="xplore-launchpad"
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        padding: '14px 18px 18px',
        background: 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
      }}
    >
      {/* Centered Segmented Filter Pill Bar (Mock 15) */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div
          role="tablist"
          aria-label="Filter Apps"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            borderRadius: 999,
            background: 'var(--xplore-surface-tile)',
            border: '1px solid var(--xplore-border-hairline)',
          }}
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`apps-filter-${tab.id}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  onFilterChange(tab.id);
                }}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '6px 18px',
                  fontSize: 13.5,
                  fontWeight: active ? 700 : 500,
                  cursor: 'pointer',
                  background: active ? 'var(--xplore-accent)' : 'transparent',
                  color: active ? '#0F172A' : 'var(--xplore-text-secondary)',
                  transition: 'background 110ms ease, color 110ms ease',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {onOpenGamesLibrary && (
          <button
            type="button"
            data-testid="apps-open-games-library-btn"
            onMouseEnter={() => uiSfx.hoverPop()}
            onClick={() => {
              uiSfx.clickThunk();
              onOpenGamesLibrary();
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 13px',
              borderRadius: 999,
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              background: 'var(--xplore-surface-tile)',
              border: '1px solid var(--xplore-border-strong)',
              color: 'var(--xplore-text-primary)',
            }}
          >
            <PackageOpen size={13} />
            3D Games Library
          </button>
        )}

        {freeExploreMode && (
          <span
            data-testid="apps-free-explore-badge"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '5px 11px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              background: 'rgba(16, 185, 129, 0.14)',
              border: '1px solid var(--xplore-semantic-ok)',
              color: 'var(--xplore-semantic-ok)',
            }}
          >
            <Sparkles size={13} />
            Free Explore Active
          </span>
        )}
      </div>

      {/* Unified App Artwork Grid (Mock 15) */}
      {filteredApps.length === 0 ? (
        <div
          style={{
            margin: 'auto',
            textAlign: 'center',
            color: 'var(--xplore-text-muted)',
            padding: 32,
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--xplore-text-primary)' }}>No apps in this category yet</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>Try switching back to All to see every world and tool.</div>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(174px, 1fr))',
            gridAutoRows: 'max-content',
            gap: 14,
            overflowY: 'auto',
            minHeight: 0,
            padding: '2px 4px 10px 2px',
            flex: 1,
            alignContent: 'start',
          }}
        >
          {filteredApps.map((card) => {
            const isPlay = card.economyTier === 'play';
            const isUnlocked = !isPlay || freeExploreMode || unlockedSlugs.includes(card.slug);
            const isLocked = isPlay && !isUnlocked;
            const coverSrc = resolveLoopbackUrl(card.iconUrl || '/assets/icon-launchpad.jpg');
            const cost = card.unlockCostCoins || 20;
            const earn = card.earnCoinsPer15Min || 15;

            return (
              <button
                key={card.slug}
                type="button"
                data-testid={`launchpad-card-${card.slug}`}
                className={`xploreos-app-card ${rattlingSlug === card.slug ? 'xploreos-card-rattle' : ''}`}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => onLaunch(card)}
              >
                <div
                  style={{
                    width: '100%',
                    aspectRatio: '16 / 10',
                    flexShrink: 0,
                    overflow: 'hidden',
                    background: 'var(--xplore-surface-tile)',
                    position: 'relative',
                  }}
                >
                  <img
                    src={coverSrc}
                    alt={card.title}
                    width={320}
                    height={200}
                    decoding="async"
                    draggable={false}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      display: 'block',
                      opacity: isLocked ? 0.68 : 1,
                    }}
                  />
                  {card.runner === 'flatpak' || card.runner === 'retro' ? (
                    <span
                      style={{
                        position: 'absolute',
                        top: 8,
                        right: 8,
                        padding: '2px 7px',
                        borderRadius: 6,
                        fontSize: 10,
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                        background: 'var(--xplore-surface-elevated)',
                        border: '1px solid var(--xplore-border-strong)',
                        color: 'var(--xplore-text-primary)',
                      }}
                    >
                      {card.runner === 'retro' ? 'Classic' : 'Native'}
                    </span>
                  ) : null}
                </div>

                <div
                  style={{
                    padding: '11px 10px 12px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 8,
                    flex: 1,
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'center', width: '100%' }}>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--xplore-text-primary)',
                        lineHeight: 1.25,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                        textAlign: 'center',
                        maxWidth: '100%',
                      }}
                    >
                      {card.title}
                    </div>
                    {card.subtitle ? (
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 500,
                          color: 'var(--xplore-text-muted)',
                          lineHeight: 1.3,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          textAlign: 'center',
                          maxWidth: '100%',
                        }}
                      >
                        {card.subtitle}
                      </div>
                    ) : null}
                  </div>

                  {isLocked ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '3px 11px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        background: 'rgba(245, 158, 11, 0.14)',
                        border: '1px solid var(--xplore-semantic-warn)',
                        color: 'var(--xplore-semantic-warn)',
                      }}
                    >
                      <Lock size={11} />
                      {cost} Coins
                    </span>
                  ) : card.economyTier === 'learn' ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '3px 11px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        background: 'rgba(16, 185, 129, 0.14)',
                        border: '1px solid var(--xplore-semantic-ok)',
                        color: 'var(--xplore-semantic-ok)',
                      }}
                    >
                      +{earn} Coins
                    </span>
                  ) : card.economyTier === 'play' ? (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '3px 11px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        background: 'rgba(16, 185, 129, 0.14)',
                        border: '1px solid var(--xplore-semantic-ok)',
                        color: 'var(--xplore-semantic-ok)',
                      }}
                    >
                      {freeExploreMode ? 'Free Explore' : 'Unlocked'}
                    </span>
                  ) : (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '3px 11px',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 600,
                        background: 'rgba(56, 189, 248, 0.14)',
                        border: '1px solid var(--xplore-accent-cyan)',
                        color: 'var(--xplore-accent-cyan)',
                      }}
                    >
                      Create
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});

AppsLauncher.displayName = 'AppsLauncher';
