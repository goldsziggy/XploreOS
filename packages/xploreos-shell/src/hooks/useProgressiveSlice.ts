import { useCallback, useEffect, useRef, useState } from 'react';

export function computeInitialVisibleCount(initialCount: number, totalCount: number): number {
  const safeInitial = Math.max(1, Math.floor(initialCount));
  const safeTotal = Math.max(0, Math.floor(totalCount));
  return Math.min(safeInitial, safeTotal);
}

export function computeNextVisibleCount(current: number, batchSize: number, totalCount: number): number {
  const safeCurrent = Math.max(0, Math.floor(current));
  const safeBatch = Math.max(1, Math.floor(batchSize));
  const safeTotal = Math.max(0, Math.floor(totalCount));
  return Math.min(safeTotal, safeCurrent + safeBatch);
}

export interface UseProgressiveSliceOptions {
  totalCount: number;
  initialCount?: number;
  batchSize?: number;
  resetKey?: string | number;
  rootMargin?: string;
}

export interface UseProgressiveSliceResult {
  visibleCount: number;
  hasMore: boolean;
  sentinelRef: React.RefObject<HTMLDivElement>;
  loadMore: () => void;
}

/**
 * Progressively mounts large title grids/shelves in small batches using
 * IntersectionObserver so opening and scrolling the Game Browser stays smooth on macOS.
 */
export function useProgressiveSlice({
  totalCount,
  initialCount = 18,
  batchSize = 18,
  resetKey = '',
  rootMargin = '280px 0px',
}: UseProgressiveSliceOptions): UseProgressiveSliceResult {
  const [visibleCount, setVisibleCount] = useState(() =>
    computeInitialVisibleCount(initialCount, totalCount)
  );
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCount(computeInitialVisibleCount(initialCount, totalCount));
  }, [initialCount, resetKey]);

  useEffect(() => {
    setVisibleCount((prev) => {
      if (totalCount === 0) return 0;
      if (prev === 0) return computeInitialVisibleCount(initialCount, totalCount);
      return Math.min(prev, totalCount);
    });
  }, [initialCount, totalCount]);

  const hasMore = visibleCount < totalCount;

  const loadMore = useCallback(() => {
    setVisibleCount((prev) => computeNextVisibleCount(prev, batchSize, totalCount));
  }, [batchSize, totalCount]);

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          loadMore();
        }
      },
      { rootMargin }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadMore, rootMargin, visibleCount]);

  return { visibleCount, hasMore, sentinelRef, loadMore };
}
