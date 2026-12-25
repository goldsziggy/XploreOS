/**
 * Mobile pinch-to-zoom & pan bridge between the scaled Kid Desktop iframe (kid.html)
 * and the outer DemoStageShell bezel.
 *
 * Why this is needed:
 * On mobile viewports (< 1220px), DemoStageShell scales the 1280px Kid Desktop iframe
 * down with CSS `transform: scale(...)`. Mobile browsers (iOS Safari & Android Chrome)
 * deliver two-finger pinch touches to the iframe document instead of zooming the parent
 * page. By converting iframe touch coordinates into parent-viewport pixels via
 * `window.frameElement.getBoundingClientRect()`, we achieve jitter-free focal-point
 * pinch-zoom and panning with zero transform feedback loop.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export const KID_PINCH_MSG_TYPE = 'xploreos:kid-pinch-zoom';
export const KID_PAN_MSG_TYPE = 'xploreos:kid-pan';

export interface KidPinchMessage {
  type: typeof KID_PINCH_MSG_TYPE;
  phase: 'start' | 'move' | 'end';
  dist: number;
  midX: number;
  midY: number;
}

export interface KidPanMessage {
  type: typeof KID_PAN_MSG_TYPE;
  dx: number;
  dy: number;
}

function isScrollableAncestor(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  let el: Element | null = target;
  while (el && el !== document.body && el !== document.documentElement) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'CANVAS') {
      return true;
    }
    if (el.getAttribute('role') === 'slider') return true;
    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const overflowX = style.overflowX;
    const canScrollY =
      (overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 2;
    const canScrollX =
      (overflowX === 'auto' || overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 2;
    if (canScrollY || canScrollX) return true;
    el = el.parentElement;
  }
  return false;
}

function toParentPoint(touch: Touch): { x: number; y: number } | null {
  const frameEl = window.frameElement;
  if (!frameEl || typeof frameEl.getBoundingClientRect !== 'function') return null;
  const rect = frameEl.getBoundingClientRect();
  const logicalW = window.innerWidth || 1280;
  const logicalH = window.innerHeight || 760;
  const scaleX = rect.width / logicalW;
  const scaleY = rect.height / logicalH;
  if (!Number.isFinite(scaleX) || scaleX <= 0) return null;
  return {
    x: rect.left + touch.clientX * scaleX,
    y: rect.top + touch.clientY * scaleY,
  };
}

function measurePinch(t1: Touch, t2: Touch): { dist: number; midX: number; midY: number } | null {
  const p1 = toParentPoint(t1);
  const p2 = toParentPoint(t2);
  if (!p1 || !p2) return null;
  return {
    dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
    midX: (p1.x + p2.x) / 2,
    midY: (p1.y + p2.y) / 2,
  };
}

/**
 * Installs passive-safe touch gesture forwarding inside `kid.html` so mobile users can
 * pinch-to-zoom and pan the scaled Kid Desktop cleanly on iOS Safari and Android Chrome.
 */
export function installKidPinchZoomBridge(): () => void {
  if (typeof window === 'undefined' || window.parent === window) return () => {};

  let pinching = false;
  let lastPanPoint: { x: number; y: number } | null = null;
  let canSinglePan = false;

  const postToParent = (msg: KidPinchMessage | KidPanMessage) => {
    try {
      window.parent.postMessage(msg, window.location.origin);
    } catch {
      // Ignore cross-origin or detached iframe errors
    }
  };

  const onTouchStart = (ev: TouchEvent) => {
    if (ev.touches.length === 2) {
      const m = measurePinch(ev.touches[0], ev.touches[1]);
      if (!m || m.dist < 4) return;
      pinching = true;
      lastPanPoint = null;
      canSinglePan = false;
      postToParent({ type: KID_PINCH_MSG_TYPE, phase: 'start', ...m });
    } else if (ev.touches.length === 1 && !pinching) {
      canSinglePan = !isScrollableAncestor(ev.target);
      lastPanPoint = canSinglePan ? toParentPoint(ev.touches[0]) : null;
    }
  };

  const onTouchMove = (ev: TouchEvent) => {
    if (ev.touches.length === 2) {
      const m = measurePinch(ev.touches[0], ev.touches[1]);
      if (!m || m.dist < 4) return;
      if (ev.cancelable) ev.preventDefault();
      if (!pinching) {
        pinching = true;
        postToParent({ type: KID_PINCH_MSG_TYPE, phase: 'start', ...m });
      } else {
        postToParent({ type: KID_PINCH_MSG_TYPE, phase: 'move', ...m });
      }
      return;
    }

    if (ev.touches.length === 1 && !pinching && canSinglePan && lastPanPoint) {
      const next = toParentPoint(ev.touches[0]);
      if (!next) return;
      const dx = next.x - lastPanPoint.x;
      const dy = next.y - lastPanPoint.y;
      lastPanPoint = next;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        postToParent({ type: KID_PAN_MSG_TYPE, dx, dy });
      }
    }
  };

  const onTouchEnd = (ev: TouchEvent) => {
    if (pinching && ev.touches.length < 2) {
      pinching = false;
      postToParent({ type: KID_PINCH_MSG_TYPE, phase: 'end', dist: 0, midX: 0, midY: 0 });
    }
    if (ev.touches.length === 0) {
      lastPanPoint = null;
      canSinglePan = false;
    }
  };

  window.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
  window.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
  window.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true, capture: true });

  return () => {
    window.removeEventListener('touchstart', onTouchStart, true);
    window.removeEventListener('touchmove', onTouchMove, true);
    window.removeEventListener('touchend', onTouchEnd, true);
    window.removeEventListener('touchcancel', onTouchEnd, true);
  };
}

export interface KidScaleState {
  scale: number;
  width: number;
  height: number;
}

/**
 * Parent-side hook in DemoStageShell that manages responsive fit-scale, focal-point
 * 2-finger pinch-zoom, zoomed panning, and +/-/Fit controls for the Kid Desktop bezel.
 */
export function useKidDesktopZoom(
  bezelRef: RefObject<HTMLDivElement | null>,
  viewMode: string
) {
  const [kidScale, setKidScale] = useState<KidScaleState | null>(null);
  const [userZoom, setUserZoom] = useState(1);
  const kidScaleRef = useRef(kidScale);
  const userZoomRef = useRef(userZoom);
  const pendingScrollRef = useRef<{ left: number; top: number } | null>(null);
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    anchorLogicalX: number;
    anchorLogicalY: number;
  } | null>(null);

  kidScaleRef.current = kidScale;
  userZoomRef.current = userZoom;

  useEffect(() => {
    const el = bezelRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (rect.width < 1220) {
        const logicalW = 1280;
        const scale = rect.width / logicalW;
        const logicalH = Math.max(760, Math.round(rect.height / scale));
        setKidScale({ scale, width: logicalW, height: logicalH });
      } else {
        setKidScale(null);
        setUserZoom(1);
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bezelRef, viewMode]);

  useLayoutEffect(() => {
    const pending = pendingScrollRef.current;
    const bezel = bezelRef.current;
    if (!pending || !bezel) return;
    pendingScrollRef.current = null;
    bezel.scrollLeft = Math.max(0, pending.left);
    bezel.scrollTop = Math.max(0, pending.top);
  }, [bezelRef, userZoom, kidScale]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const data = ev.data as KidPinchMessage | KidPanMessage | null;
      if (!data || typeof data !== 'object') return;
      const bezel = bezelRef.current;
      const base = kidScaleRef.current;
      if (!bezel || !base) return;

      if (data.type === KID_PAN_MSG_TYPE) {
        if (userZoomRef.current <= 1.01) return;
        bezel.scrollLeft = Math.max(0, bezel.scrollLeft - data.dx);
        bezel.scrollTop = Math.max(0, bezel.scrollTop - data.dy);
        return;
      }

      if (data.type !== KID_PINCH_MSG_TYPE) return;
      if (data.phase === 'end') {
        pinchRef.current = null;
        return;
      }
      const bezelRect = bezel.getBoundingClientRect();
      if (data.phase === 'start' || !pinchRef.current) {
        const curScale = base.scale * userZoomRef.current;
        pinchRef.current = {
          startDist: Math.max(4, data.dist),
          startZoom: userZoomRef.current,
          anchorLogicalX: (bezel.scrollLeft + (data.midX - bezelRect.left)) / curScale,
          anchorLogicalY: (bezel.scrollTop + (data.midY - bezelRect.top)) / curScale,
        };
        return;
      }

      const st = pinchRef.current;
      const maxZoom = Math.max(2.5, Math.min(4.5, 1.25 / base.scale));
      const nextZoom = Math.min(maxZoom, Math.max(1, st.startZoom * (data.dist / st.startDist)));
      const nextScale = base.scale * nextZoom;
      pendingScrollRef.current = {
        left: st.anchorLogicalX * nextScale - (data.midX - bezelRect.left),
        top: st.anchorLogicalY * nextScale - (data.midY - bezelRect.top),
      };
      setUserZoom(nextZoom);
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [bezelRef]);

  const adjustZoom = useCallback(
    (delta: number | 'reset') => {
      const base = kidScaleRef.current;
      const bezel = bezelRef.current;
      if (!base) return;
      if (delta === 'reset') {
        pendingScrollRef.current = { left: 0, top: 0 };
        setUserZoom(1);
        return;
      }
      const maxZoom = Math.max(2.5, Math.min(4.5, 1.25 / base.scale));
      const prevZoom = userZoomRef.current;
      const nextZoom = Math.min(maxZoom, Math.max(1, Number((prevZoom + delta).toFixed(2))));
      if (bezel && nextZoom !== prevZoom) {
        const prevScale = base.scale * prevZoom;
        const nextScale = base.scale * nextZoom;
        const cx = (bezel.scrollLeft + bezel.clientWidth / 2) / prevScale;
        const cy = (bezel.scrollTop + bezel.clientHeight / 2) / prevScale;
        pendingScrollRef.current = {
          left: cx * nextScale - bezel.clientWidth / 2,
          top: cy * nextScale - bezel.clientHeight / 2,
        };
      }
      setUserZoom(nextZoom);
    },
    [bezelRef]
  );

  return { kidScale, userZoom, adjustZoom };
}
