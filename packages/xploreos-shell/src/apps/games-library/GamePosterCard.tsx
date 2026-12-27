import React, { useMemo } from 'react';
import type { AppManifest, GamePackageSpec, GameProgressSummary } from '@xploreos/shared';
import { Lock } from 'lucide-react';
import { XploreLogo } from '../../components/XploreLogo';
import { useProgressiveSlice } from '../../hooks/useProgressiveSlice';
import { resolveLoopbackUrl } from '../../utils/api';

export interface GamePosterCardProps {
  slug: string;
  title: string;
  genre: string;
  coverUrl: string;
  mediaType: GamePackageSpec['mediaType'];
  stripLabel: string;
  releaseYear: string;
  economyTier: AppManifest['economyTier'];
  isLocked: boolean;
  unlockCostCoins: number;
  earnCoinsPer15Min: number;
  freeExploreMode: boolean;
  progressPercent: number;
  isSelected: boolean;
  isRattling: boolean;
  onHover: (slug: string) => void;
  onFocusSlug: (slug: string) => void;
  onInspect: (slug: string) => void;
}

export const GamePosterCard: React.FC<GamePosterCardProps> = React.memo(
  ({
    slug,
    title,
    genre,
    coverUrl,
    mediaType,
    stripLabel,
    releaseYear,
    economyTier,
    isLocked,
    unlockCostCoins,
    earnCoinsPer15Min,
    freeExploreMode,
    progressPercent,
    isSelected,
    isRattling,
    onHover,
    onFocusSlug,
    onInspect,
  }) => (
    <button
      type="button"
      data-testid={`games-poster-${slug}`}
      className={`xgl-poster-card ${isSelected ? 'selected' : ''} ${isRattling ? 'xploreos-card-rattle' : ''}`}
      onMouseEnter={() => onHover(slug)}
      onFocus={() => onFocusSlug(slug)}
      onClick={() => onInspect(slug)}
    >
      <div className="xgl-poster-art-wrap">
        <img
          src={coverUrl}
          alt={title}
          loading="lazy"
          decoding="async"
          draggable={false}
          style={{ opacity: isLocked ? 0.72 : 1 }}
        />
        <div className="xgl-poster-strip">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            {mediaType === 'xplore-module' && <XploreLogo variant="mark" size={11} alt="" />}
            {stripLabel}
          </span>
          <span>{releaseYear}</span>
        </div>
        {isLocked ? (
          <span className="xgl-poster-economy locked">
            <Lock size={10} /> {unlockCostCoins || 20}
          </span>
        ) : economyTier === 'learn' ? (
          <span className="xgl-poster-economy earn">+{earnCoinsPer15Min || 15} Coins</span>
        ) : (
          <span className="xgl-poster-economy unlocked">
            {freeExploreMode ? 'Free' : 'Unlocked'}
          </span>
        )}
      </div>

      <div className="xgl-poster-body">
        <div className="xgl-poster-name">{title}</div>
        <div className="xgl-poster-sub">{genre}</div>
        <div className="xgl-progress-track">
          <div
            className="xgl-progress-fill"
            style={{ width: `${Math.max(4, progressPercent)}%` }}
          />
        </div>
      </div>
    </button>
  )
);

GamePosterCard.displayName = 'GamePosterCard';

export interface LazyGameShelfProps {
  id: string;
  title: string;
  items: AppManifest[];
  specBySlug: Map<string, GamePackageSpec>;
  stripLabelBySlug: Map<string, string>;
  gameProgress: Record<string, GameProgressSummary>;
  unlockedSet: Set<string>;
  freeExploreMode: boolean;
  selectedSlug: string | null;
  rattlingSlug: string | null;
  resetKey: string;
  onHover: (slug: string) => void;
  onFocusSlug: (slug: string) => void;
  onInspect: (slug: string) => void;
}

const SHELF_INITIAL_COUNT = 18;
const SHELF_BATCH_SIZE = 18;

export const LazyGameShelf: React.FC<LazyGameShelfProps> = React.memo(
  ({
    id,
    title,
    items,
    specBySlug,
    stripLabelBySlug,
    gameProgress,
    unlockedSet,
    freeExploreMode,
    selectedSlug,
    rattlingSlug,
    resetKey,
    onHover,
    onFocusSlug,
    onInspect,
  }) => {
    const { visibleCount, hasMore, sentinelRef, loadMore } = useProgressiveSlice({
      totalCount: items.length,
      initialCount: SHELF_INITIAL_COUNT,
      batchSize: SHELF_BATCH_SIZE,
      resetKey: `${id}::${resetKey}`,
    });

    const visibleItems = useMemo(() => items.slice(0, visibleCount), [items, visibleCount]);

    return (
      <section className="xgl-shelf" aria-label={title}>
        <div className="xgl-shelf-header">
          <h3 className="xgl-shelf-title">{title}</h3>
          <span style={{ fontSize: 11, fontFamily: 'var(--xplore-font-mono)', color: 'var(--xplore-text-muted)' }}>
            {hasMore ? `${visibleItems.length} of ${items.length} titles` : `${items.length} titles`}
          </span>
        </div>

        <div className="xgl-shelf-grid">
          {visibleItems.map((app) => {
            const spec = specBySlug.get(app.slug);
            if (!spec) return null;
            const prog = gameProgress[app.slug];
            const isLocked = app.economyTier === 'play' && !freeExploreMode && !unlockedSet.has(app.slug);

            return (
              <GamePosterCard
                key={app.slug}
                slug={app.slug}
                title={app.title}
                genre={spec.genre}
                coverUrl={resolveLoopbackUrl(spec.frontCoverUrl || app.iconUrl)}
                mediaType={spec.mediaType}
                stripLabel={stripLabelBySlug.get(app.slug) ?? 'LAB MODULE'}
                releaseYear={String(spec.releaseYear ?? '')}
                economyTier={app.economyTier}
                isLocked={isLocked}
                unlockCostCoins={app.unlockCostCoins}
                earnCoinsPer15Min={app.earnCoinsPer15Min}
                freeExploreMode={freeExploreMode}
                progressPercent={prog?.progressPercent ?? 0}
                isSelected={selectedSlug === app.slug}
                isRattling={rattlingSlug === app.slug}
                onHover={onHover}
                onFocusSlug={onFocusSlug}
                onInspect={onInspect}
              />
            );
          })}
        </div>

        {hasMore ? (
          <div className="xgl-shelf-more-row">
            <div ref={sentinelRef} className="xgl-lazy-sentinel" aria-hidden="true" />
            <button type="button" className="xgl-btn-secondary" onClick={loadMore}>
              Load more ({items.length - visibleItems.length} remaining)
            </button>
          </div>
        ) : null}
      </section>
    );
  }
);

LazyGameShelf.displayName = 'LazyGameShelf';
