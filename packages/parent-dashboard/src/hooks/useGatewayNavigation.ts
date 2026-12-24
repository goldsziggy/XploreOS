import { useCallback, useEffect, useState, type RefObject } from 'react';
import type { GatewayTileId } from '@xploreos/shared';
import { GATEWAY_TILE_META } from '../utils/gateway-tiles';
import { buildGatewayHash, DEFAULT_TILE_TABS, parseGatewayHash } from '../utils/hash-route';
import {
  DEFAULT_PINNED_TILES,
  GATEWAY_TILE_IDS,
  loadPinnedTiles,
  normalizeGatewayTileId,
  savePinnedTiles,
  togglePinnedTile,
} from '../utils/pinned-tiles';

export interface UseGatewayNavigationOptions {
  ready: boolean;
  modalOpen: boolean;
  commandInputRef: RefObject<HTMLInputElement | null>;
  pushToast: (kind: 'success' | 'error' | 'info', message: string) => void;
}

export function useGatewayNavigation({
  ready,
  modalOpen,
  commandInputRef,
  pushToast,
}: UseGatewayNavigationOptions) {
  // Hash-synced Level 1 Hub <-> Level 2 Metro Pivot Workspace route
  const [route, setRoute] = useState(() =>
    typeof window !== 'undefined' ? parseGatewayHash(window.location.hash) : { tileId: null, tab: null }
  );

  // Long-press pinnable bottom tab bar favorites (max 3)
  const [pinnedTiles, setPinnedTiles] = useState<GatewayTileId[]>(() =>
    loadPinnedTiles(undefined, DEFAULT_PINNED_TILES)
  );

  // Keep hash route synced with browser/mobile back-forward navigation
  useEffect(() => {
    const onHashChange = () => setRoute(parseGatewayHash(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = useCallback((tileId: GatewayTileId | null, tab?: string | null) => {
    const nextHash = buildGatewayHash(tileId, tab);
    if (typeof window !== 'undefined') {
      if (nextHash) {
        if (window.location.hash !== nextHash) window.location.hash = nextHash;
      } else if (window.location.hash) {
        window.history.pushState(null, '', `${window.location.pathname}${window.location.search}`);
      }
    }
    setRoute(parseGatewayHash(nextHash));
  }, []);

  const handleTogglePin = useCallback(
    (tileId: GatewayTileId) => {
      const canonical = normalizeGatewayTileId(tileId) ?? tileId;
      const title = GATEWAY_TILE_META[canonical].title;
      setPinnedTiles((current) => {
        const res = togglePinnedTile(current, canonical);
        if (res.action === 'limit_reached') {
          pushToast('info', 'Up to 3 tiles can be pinned — unpin one first.');
          return current;
        }
        const saved = savePinnedTiles(res.next);
        pushToast(
          'info',
          res.action === 'pinned'
            ? `Pinned ${title} to bottom bar.`
            : `Unpinned ${title} from bottom bar.`
        );
        return saved;
      });
    },
    [pushToast]
  );

  // Global keyboard shortcuts: Cmd/Ctrl+K focuses CommandPill, 1–8 opens Hub tiles
  useEffect(() => {
    if (!ready) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
        ev.preventDefault();
        commandInputRef.current?.focus();
        commandInputRef.current?.select();
        return;
      }
      if (ev.metaKey || ev.ctrlKey || ev.altKey || modalOpen) return;

      const target = ev.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditing) return;

      if (route.tileId === null && ev.key >= '1' && ev.key <= '8') {
        const idx = Number.parseInt(ev.key, 10) - 1;
        const tileId = GATEWAY_TILE_IDS[idx];
        if (tileId) {
          ev.preventDefault();
          navigateTo(tileId, DEFAULT_TILE_TABS[tileId]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ready, modalOpen, route.tileId, commandInputRef, navigateTo]);

  const handleOpenActivityLog = useCallback(() => {
    navigateTo('screen-time', 'live_controls');
    window.setTimeout(() => {
      document.getElementById('child-activity-log')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 180);
  }, [navigateTo]);

  const handlePrintRecords = useCallback(() => {
    navigateTo('today-school', 'catalog_compass');
    window.setTimeout(() => {
      document.body.classList.add('printing-records');
      window.print();
      document.body.classList.remove('printing-records');
    }, 350);
  }, [navigateTo]);

  return {
    route,
    pinnedTiles,
    navigateTo,
    handleTogglePin,
    handleOpenActivityLog,
    handlePrintRecords,
  };
}
