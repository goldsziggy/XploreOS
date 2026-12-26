import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Printer } from 'lucide-react';
import { uiSfx } from '../utils/sound-fx';

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
type SnapZone = 'left' | 'right' | 'maximize' | null;

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

function getMenuBarHeight(): number {
  if (typeof document === 'undefined') return 36;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--xplore-menubar-h').trim();
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 20 ? parsed : 36;
}

function getDockReserve(): number {
  if (typeof document === 'undefined') return 90;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--xplore-dock-tile').trim();
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 36 ? parsed + 44 : 90;
}

const RESIZE_HANDLES: ReadonlyArray<{ dir: ResizeDir; style: React.CSSProperties }> = [
  { dir: 'n', style: { top: -3, left: 12, right: 12, height: 7, cursor: 'ns-resize' } },
  { dir: 's', style: { bottom: -3, left: 12, right: 12, height: 7, cursor: 'ns-resize' } },
  { dir: 'e', style: { right: -3, top: 12, bottom: 12, width: 7, cursor: 'ew-resize' } },
  { dir: 'w', style: { left: -3, top: 12, bottom: 12, width: 7, cursor: 'ew-resize' } },
  { dir: 'nw', style: { top: -4, left: -4, width: 14, height: 14, cursor: 'nwse-resize' } },
  { dir: 'ne', style: { top: -4, right: -4, width: 14, height: 14, cursor: 'nesw-resize' } },
  { dir: 'sw', style: { bottom: -4, left: -4, width: 14, height: 14, cursor: 'nesw-resize' } },
  { dir: 'se', style: { bottom: -4, right: -4, width: 14, height: 14, cursor: 'nwse-resize' } },
];

export interface MacWindowProps {
  title: string;
  focused: boolean;
  minimized?: boolean;
  zIndex?: number;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  left?: number;
  top?: number;
  safeLeftMin?: number;
  safeRightGutter?: number;
  noPadding?: boolean;
  windowId?: string;
  fullscreen?: boolean;
  hideTitlebarInFullscreen?: boolean;
  onFocus: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onZoom?: () => void;
  onSnapOrMaximize?: () => void;
  onToggleFullscreen?: (next: boolean) => void;
  onPrint?: () => void;
  children: React.ReactNode;
}

const MacWindowInner: React.FC<MacWindowProps> = ({
  title,
  focused,
  minimized = false,
  zIndex = 20,
  width = 740,
  height = 500,
  minWidth = 340,
  minHeight = 240,
  left = 140,
  top = 64,
  safeLeftMin = 8,
  safeRightGutter = 8,
  noPadding = false,
  windowId,
  fullscreen,
  hideTitlebarInFullscreen = false,
  onFocus,
  onClose,
  onMinimize,
  onZoom,
  onSnapOrMaximize,
  onToggleFullscreen,
  onPrint,
  children,
}) => {
  const [localFullscreen, setLocalFullscreen] = useState(false);
  const isFullscreen = fullscreen !== undefined ? fullscreen : localFullscreen;
  const setFullscreenState = useCallback(
    (next: boolean) => {
      uiSfx.windowSnap();
      if (fullscreen === undefined) {
        setLocalFullscreen(next);
      }
      onToggleFullscreen?.(next);
    },
    [fullscreen, onToggleFullscreen]
  );
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;

  const windowElRef = useRef<HTMLDivElement | null>(null);

  const clampRect = useCallback(
    (r: Rect, vw: number, vh: number, minLeft = 8, rightGutter = 8): Rect => {
      const topMin = getMenuBarHeight() + 6;
      const dockReserve = getDockReserve();
      const leftBound = Math.max(8, Math.min(minLeft, Math.max(8, vw - minWidth - 8)));
      const rightBound = Math.max(8, rightGutter);
      const maxW = Math.max(minWidth, vw - leftBound - rightBound);
      const maxH = Math.max(minHeight, vh - topMin - dockReserve);
      const w = Math.max(minWidth, Math.min(r.width, maxW));
      const h = Math.max(minHeight, Math.min(r.height, maxH));
      const maxLeft = Math.max(leftBound, vw - w - rightBound);
      const l = Math.max(leftBound, Math.min(r.left, maxLeft));
      const t = Math.max(topMin, Math.min(r.top, Math.max(topMin, vh - h - dockReserve)));
      return { left: l, top: t, width: w, height: h };
    },
    [minWidth, minHeight]
  );

  const [rect, setRect] = useState<Rect>(() =>
    clampRect({ left, top, width, height }, viewport.w, viewport.h, safeLeftMin, safeRightGutter)
  );
  const rectRef = useRef<Rect>(rect);
  rectRef.current = rect;
  const userMovedRef = useRef(false);

  const [savedRect, setSavedRect] = useState<Rect | null>(null);
  const savedRectRef = useRef<Rect | null>(null);
  savedRectRef.current = savedRect;

  const [isInteracting, setIsInteracting] = useState(false);
  const [snapPreview, setSnapPreview] = useState<SnapZone>(null);
  const snapPreviewRef = useRef<SnapZone>(null);

  const updateSnapPreview = useCallback((nextZone: SnapZone) => {
    if (nextZone === snapPreviewRef.current) return;
    snapPreviewRef.current = nextZone;
    setSnapPreview(nextZone);
  }, []);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originRect: Rect;
    wasSnappedOrZoomed: boolean;
    menuH: number;
    dx: number;
    dy: number;
    moved: boolean;
    rafId: number | null;
  } | null>(null);

  const resizeRef = useRef<{
    pointerId: number;
    dir: ResizeDir;
    startX: number;
    startY: number;
    originRect: Rect;
    menuH: number;
    pendingRect: Rect | null;
    lastAppliedRect: Rect | null;
    rafId: number | null;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (dragRef.current) {
        if (dragRef.current.rafId !== null) {
          window.cancelAnimationFrame(dragRef.current.rafId);
        }
        dragRef.current = null;
        document.documentElement.classList.remove('is-dragging');
      }
      if (resizeRef.current) {
        if (resizeRef.current.rafId !== null) {
          window.cancelAnimationFrame(resizeRef.current.rafId);
        }
        resizeRef.current = null;
        document.documentElement.classList.remove('is-resizing');
      }
    };
  }, []);

  useEffect(() => {
    const onResize = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setViewport({ w: vw, h: vh });
      setRect((prev) => clampRect(prev, vw, vh, 8, 8));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [clampRect]);

  // If the safe desktop corridor shifts (e.g. live switch to `little` age tier) and the user
  // hasn't manually positioned this window yet, keep it cleanly inside the safe corridor.
  useEffect(() => {
    if (userMovedRef.current || savedRect !== null) return;
    setRect((prev) => {
      const next = clampRect(prev, viewport.w, viewport.h, safeLeftMin, safeRightGutter);
      if (
        next.left === prev.left &&
        next.top === prev.top &&
        next.width === prev.width &&
        next.height === prev.height
      ) {
        return prev;
      }
      return next;
    });
  }, [clampRect, safeLeftMin, safeRightGutter, savedRect, viewport.h, viewport.w]);

  const computeSnapRect = useCallback((zone: Exclude<SnapZone, null>, vw: number, vh: number): Rect => {
    const topMin = getMenuBarHeight() + 8;
    const dockReserve = getDockReserve();
    const availH = Math.max(minHeight, vh - topMin - dockReserve);
    const pad = 10;
    if (zone === 'maximize') {
      return { left: pad, top: topMin, width: Math.max(minWidth, vw - pad * 2), height: availH };
    }
    const halfW = Math.max(minWidth, Math.floor((vw - pad * 3) / 2));
    if (zone === 'left') {
      return { left: pad, top: topMin, width: halfW, height: availH };
    }
    return { left: vw - pad - halfW, top: topMin, width: halfW, height: availH };
  }, [minHeight, minWidth]);

  const handleZoom = useCallback(() => {
    uiSfx.windowSnap();
    if (savedRect) {
      setRect(clampRect(savedRect, viewport.w, viewport.h, 8, 8));
      setSavedRect(null);
    } else {
      onSnapOrMaximize?.();
      setSavedRect(rectRef.current);
      setRect(computeSnapRect('maximize', viewport.w, viewport.h));
    }
    onZoom?.();
  }, [clampRect, computeSnapRect, onSnapOrMaximize, onZoom, savedRect, viewport.h, viewport.w]);

  const handleTitlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isFullscreen) {
      onFocus();
      return;
    }
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    onFocus();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in automated benchmarks do not own an active pointerId
    }
    setIsInteracting(true);
    document.documentElement.classList.add('is-dragging');
    if (windowElRef.current) {
      windowElRef.current.style.willChange = 'transform';
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originRect: rectRef.current,
      wasSnappedOrZoomed: savedRectRef.current !== null,
      menuH: getMenuBarHeight(),
      dx: 0,
      dy: 0,
      moved: false,
      rafId: null,
    };
  };

  const handleTitlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const rawDx = e.clientX - drag.startX;
    const rawDy = e.clientY - drag.startY;
    const vw = viewportRef.current.w;
    const vh = viewportRef.current.h;
    const menuH = drag.menuH;

    // If dragging a maximized/snapped window far enough, restore custom size centered under cursor
    const saved = savedRectRef.current;
    if (drag.wasSnappedOrZoomed && saved && Math.hypot(rawDx, rawDy) > 10) {
      const ratioX = Math.max(0.15, Math.min(0.85, (drag.startX - drag.originRect.left) / Math.max(1, drag.originRect.width)));
      const restoredLeft = Math.max(4, Math.min(vw - 180, e.clientX - saved.width * ratioX));
      const restoredTop = Math.max(menuH + 2, Math.min(vh - 70, Math.max(menuH + 4, e.clientY - 20)));
      const restored: Rect = {
        left: restoredLeft,
        top: restoredTop,
        width: saved.width,
        height: saved.height,
      };
      drag.originRect = restored;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      drag.wasSnappedOrZoomed = false;
      drag.dx = 0;
      drag.dy = 0;
      drag.moved = true;
      if (drag.rafId !== null) {
        window.cancelAnimationFrame(drag.rafId);
        drag.rafId = null;
      }
      if (windowElRef.current) {
        windowElRef.current.style.transform = 'translate3d(0px, 0px, 0)';
      }
      userMovedRef.current = true;
      savedRectRef.current = null;
      setSavedRect(null);
      rectRef.current = restored;
      setRect(restored);
      return;
    }

    const base = drag.originRect;
    const nextLeft = Math.max(4, Math.min(vw - 180, base.left + (e.clientX - drag.startX)));
    const nextTop = Math.max(menuH + 2, Math.min(vh - 70, base.top + (e.clientY - drag.startY)));
    drag.dx = nextLeft - base.left;
    drag.dy = nextTop - base.top;
    if (drag.dx !== 0 || drag.dy !== 0) {
      drag.moved = true;
      userMovedRef.current = true;
    }

    if (drag.rafId === null) {
      drag.rafId = window.requestAnimationFrame(() => {
        const active = dragRef.current;
        if (!active) return;
        active.rafId = null;
        if (windowElRef.current) {
          windowElRef.current.style.transform = `translate3d(${active.dx}px, ${active.dy}px, 0)`;
        }
      });
    }

    // Edge / Half-screen snap detection (debounced: only updates React state on zone transitions)
    let nextZone: SnapZone = null;
    if (e.clientX <= 18) {
      nextZone = 'left';
    } else if (e.clientX >= vw - 18) {
      nextZone = 'right';
    } else if (e.clientY <= menuH + 12) {
      nextZone = 'maximize';
    }
    updateSnapPreview(nextZone);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;
    if (drag.rafId !== null) {
      window.cancelAnimationFrame(drag.rafId);
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    document.documentElement.classList.remove('is-dragging');

    const committedRect: Rect = {
      ...drag.originRect,
      left: drag.originRect.left + drag.dx,
      top: drag.originRect.top + drag.dy,
    };
    const activeSnap = snapPreviewRef.current;
    const el = windowElRef.current;
    if (el) {
      el.style.transform = '';
      el.style.willChange = '';
      if (drag.moved || activeSnap) {
        el.style.left = `${committedRect.left}px`;
        el.style.top = `${committedRect.top}px`;
        // Flush layout before .animated re-attaches so a normal drop never transitions backwards
        // and a snapped drop animates cleanly from the dragged release position.
        void el.offsetWidth;
      }
    }

    setIsInteracting(false);

    if (activeSnap) {
      onSnapOrMaximize?.();
      const target = computeSnapRect(activeSnap, viewportRef.current.w, viewportRef.current.h);
      if (!savedRectRef.current) {
        savedRectRef.current = drag.originRect;
        setSavedRect(drag.originRect);
      }
      rectRef.current = target;
      setRect(target);
      updateSnapPreview(null);
      uiSfx.windowSnap();
    } else if (drag.moved) {
      rectRef.current = committedRect;
      setRect(committedRect);
    }
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onFocus();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }
    userMovedRef.current = true;
    setIsInteracting(true);
    savedRectRef.current = null;
    setSavedRect(null);
    document.documentElement.classList.add('is-resizing');
    resizeRef.current = {
      pointerId: e.pointerId,
      dir,
      startX: e.clientX,
      startY: e.clientY,
      originRect: rectRef.current,
      menuH: getMenuBarHeight() + 4,
      pendingRect: null,
      lastAppliedRect: null,
      rafId: null,
    };
  };

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    const dx = e.clientX - r.startX;
    const dy = e.clientY - r.startY;
    const vw = viewportRef.current.w;
    const vh = viewportRef.current.h;
    const menuH = r.menuH;
    const maxBottom = vh - 28;
    let { left: nl, top: nt, width: nw, height: nh } = r.originRect;

    if (r.dir.includes('e')) {
      nw = Math.max(minWidth, Math.min(vw - nl - 6, r.originRect.width + dx));
    }
    if (r.dir.includes('s')) {
      nh = Math.max(minHeight, Math.min(maxBottom - nt, r.originRect.height + dy));
    }
    if (r.dir.includes('w')) {
      const proposedLeft = Math.max(6, Math.min(r.originRect.left + r.originRect.width - minWidth, r.originRect.left + dx));
      nw = r.originRect.left + r.originRect.width - proposedLeft;
      nl = proposedLeft;
    }
    if (r.dir.includes('n')) {
      const proposedTop = Math.max(menuH, Math.min(r.originRect.top + r.originRect.height - minHeight, r.originRect.top + dy));
      nh = r.originRect.top + r.originRect.height - proposedTop;
      nt = proposedTop;
    }

    r.pendingRect = { left: nl, top: nt, width: nw, height: nh };
    if (r.rafId === null) {
      r.rafId = window.requestAnimationFrame(() => {
        const active = resizeRef.current;
        if (!active || !active.pendingRect) return;
        active.rafId = null;
        const next = active.pendingRect;
        active.lastAppliedRect = next;
        const el = windowElRef.current;
        if (el) {
          el.style.left = `${next.left}px`;
          el.style.top = `${next.top}px`;
          el.style.width = `${next.width}px`;
          el.style.height = `${next.height}px`;
        }
      });
    }
  };

  const finishResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    resizeRef.current = null;
    if (r.rafId !== null) {
      window.cancelAnimationFrame(r.rafId);
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    document.documentElement.classList.remove('is-resizing');

    const finalRect = r.pendingRect ?? r.lastAppliedRect;
    if (finalRect) {
      const el = windowElRef.current;
      if (el) {
        el.style.left = `${finalRect.left}px`;
        el.style.top = `${finalRect.top}px`;
        el.style.width = `${finalRect.width}px`;
        el.style.height = `${finalRect.height}px`;
        void el.offsetWidth;
      }
      rectRef.current = finalRect;
      setRect(finalRect);
    }
    setIsInteracting(false);
  };

  const snapGhostRect = snapPreview ? computeSnapRect(snapPreview, viewport.w, viewport.h) : null;

  return (
    <>
      {snapGhostRect && !minimized && (
        <div
          className="xploreos-snap-ghost"
          aria-hidden="true"
          style={{
            left: snapGhostRect.left,
            top: snapGhostRect.top,
            width: snapGhostRect.width,
            height: snapGhostRect.height,
          }}
        />
      )}
      <div
        ref={windowElRef}
        data-testid={windowId ? `window-${windowId}` : undefined}
        data-window-id={windowId}
        data-focused={focused ? 'true' : 'false'}
        data-fullscreen={isFullscreen ? 'true' : 'false'}
        data-print-focus={focused ? 'true' : undefined}
        onPointerDown={onFocus}
        className={`xploreos-window ${focused ? 'focused' : ''} ${isFullscreen ? 'is-fullscreen' : ''} ${isInteracting ? (resizeRef.current ? 'is-resizing' : 'is-dragging') : 'animated'}`}
        style={
          isFullscreen
            ? {
                position: 'fixed',
                left: 0,
                top: 0,
                width: '100vw',
                height: '100vh',
                zIndex: 115,
                display: minimized ? 'none' : 'flex',
              }
            : {
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height,
                zIndex,
                display: minimized ? 'none' : 'flex',
              }
        }
      >
        {/* Titlebar (hidden in pure edge-to-edge game fullscreen; floating exit pill replaces it) */}
        {!(isFullscreen && hideTitlebarInFullscreen) && (
          <div
            className="xploreos-window-titlebar"
            onPointerDown={handleTitlePointerDown}
            onPointerMove={handleTitlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onLostPointerCapture={finishDrag}
            onDoubleClick={(e) => {
              if ((e.target as HTMLElement).closest('button')) return;
              if (isFullscreen) setFullscreenState(false);
              else handleZoom();
            }}
          >
            <div className="xploreos-traffic-cluster" onMouseEnter={() => uiSfx.hoverPop()}>
              <button
                type="button"
                className="xploreos-traffic-gem close"
                aria-label="Close"
                onClick={(e) => {
                  e.stopPropagation();
                  uiSfx.clickThunk();
                  if (isFullscreen) setFullscreenState(false);
                  onClose();
                }}
              >
                ×
              </button>
              <button
                type="button"
                className="xploreos-traffic-gem minimize"
                aria-label="Minimize"
                onClick={(e) => {
                  e.stopPropagation();
                  uiSfx.clickThunk();
                  if (isFullscreen) setFullscreenState(false);
                  onMinimize();
                }}
              >
                −
              </button>
              <button
                type="button"
                className="xploreos-traffic-gem zoom"
                aria-label={isFullscreen ? 'Exit Full Screen' : 'Zoom'}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isFullscreen) setFullscreenState(false);
                  else handleZoom();
                }}
              >
                +
              </button>
            </div>
            <div className="xploreos-window-title">{title}</div>
            <div className="xploreos-titlebar-actions">
              <button
                type="button"
                data-testid="window-print-btn"
                className="xploreos-titlebar-action-btn"
                aria-label="Print window"
                title={`Print ${title} (⌘P)`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  uiSfx.clickThunk();
                  onFocus();
                  if (onPrint) {
                    onPrint();
                  } else {
                    document.querySelectorAll('.xploreos-window[data-print-focus="true"]').forEach((el) => {
                      el.removeAttribute('data-print-focus');
                    });
                    windowElRef.current?.setAttribute('data-print-focus', 'true');
                    window.print();
                  }
                }}
              >
                <Printer size={13} />
              </button>
              <button
                type="button"
                data-testid="window-fullscreen-btn"
                className={`xploreos-titlebar-action-btn ${isFullscreen ? 'is-active' : ''}`}
                aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
                aria-pressed={isFullscreen}
                title={isFullscreen ? `Exit Full Screen (⌃⌘F / F11)` : `Full Screen (⌃⌘F / F11)`}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onFocus();
                  setFullscreenState(!isFullscreen);
                }}
              >
                {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
            </div>
          </div>
        )}

        {/* Kid-Safe Floating Exit Full Screen Pill for Edge-to-Edge Games */}
        {isFullscreen && hideTitlebarInFullscreen && (
          <button
            type="button"
            data-testid="window-exit-fullscreen-pill"
            className="xploreos-fullscreen-exit-pill"
            aria-label="Exit Full Screen"
            title="Exit Full Screen (⌃⌘F or F11)"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setFullscreenState(false);
            }}
          >
            <Minimize2 size={13} />
            <span>Exit Full Screen</span>
          </button>
        )}

        {/* Content body */}
        <div
          className="xploreos-window-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflow: 'auto',
            padding: noPadding ? 0 : 14,
            position: 'relative',
          }}
        >
          {children}
        </div>

        {/* 8-Edge & Corner Resize Hit Handles (disabled in Full Screen) */}
        {!isFullscreen && RESIZE_HANDLES.map((handle) => (
          <div
            key={handle.dir}
            data-resize-handle={handle.dir}
            onPointerDown={startResize(handle.dir)}
            onPointerMove={handleResizeMove}
            onPointerUp={finishResize}
            onPointerCancel={finishResize}
            onLostPointerCapture={finishResize}
            style={{
              position: 'absolute',
              zIndex: 10,
              touchAction: 'none',
              ...handle.style,
            }}
          />
        ))}
      </div>
    </>
  );
};

export const MacWindow = React.memo(MacWindowInner);
MacWindow.displayName = 'MacWindow';
