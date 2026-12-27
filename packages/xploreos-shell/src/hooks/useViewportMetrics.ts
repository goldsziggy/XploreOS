import { useEffect, useState } from 'react';

export interface ViewportMetrics {
  width: number;
  height: number;
  menuBarHeight: number;
  dockReserve: number;
}

function readMetrics(): ViewportMetrics {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { width: 1280, height: 800, menuBarHeight: 36, dockReserve: 90 };
  }
  const style = getComputedStyle(document.documentElement);
  const rawMenu = Number.parseInt(style.getPropertyValue('--xplore-menubar-h').trim(), 10);
  const rawDock = Number.parseInt(style.getPropertyValue('--xplore-dock-tile').trim(), 10);
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    menuBarHeight: Number.isFinite(rawMenu) && rawMenu > 20 ? rawMenu : 36,
    dockReserve: Number.isFinite(rawDock) && rawDock >= 36 ? rawDock + 44 : 90,
  };
}

let cachedMetrics: ViewportMetrics | null = null;
const listeners = new Set<(next: ViewportMetrics) => void>();
let resizeAttached = false;
let rafId: number | null = null;

function notifyAll() {
  const next = readMetrics();
  if (
    cachedMetrics &&
    cachedMetrics.width === next.width &&
    cachedMetrics.height === next.height &&
    cachedMetrics.menuBarHeight === next.menuBarHeight &&
    cachedMetrics.dockReserve === next.dockReserve
  ) {
    return;
  }
  cachedMetrics = next;
  listeners.forEach((cb) => cb(next));
}

function handleWindowResize() {
  if (rafId !== null) return;
  rafId = window.requestAnimationFrame(() => {
    rafId = null;
    notifyAll();
  });
}

function ensureResizeListener() {
  if (resizeAttached || typeof window === 'undefined') return;
  resizeAttached = true;
  window.addEventListener('resize', handleWindowResize, { passive: true });
}

export function getViewportMetricsSnapshot(): ViewportMetrics {
  if (!cachedMetrics) cachedMetrics = readMetrics();
  return cachedMetrics;
}

export function invalidateViewportMetrics(): void {
  if (typeof window === 'undefined') return;
  notifyAll();
}

/**
 * Shared single-listener viewport + chrome metric hook so N mounted MacWindows
 * never register N resize listeners or call getComputedStyle() per clamp/drag.
 */
export function useViewportMetrics(): ViewportMetrics {
  const [metrics, setMetrics] = useState<ViewportMetrics>(() => getViewportMetricsSnapshot());

  useEffect(() => {
    ensureResizeListener();
    listeners.add(setMetrics);
    const fresh = readMetrics();
    cachedMetrics = fresh;
    setMetrics(fresh);
    return () => {
      listeners.delete(setMetrics);
      if (listeners.size === 0 && resizeAttached && typeof window !== 'undefined') {
        window.removeEventListener('resize', handleWindowResize);
        resizeAttached = false;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      }
    };
  }, []);

  return metrics;
}
