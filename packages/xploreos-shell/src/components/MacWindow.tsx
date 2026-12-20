import React, { useCallback, useEffect, useRef, useState } from 'react';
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

export const MacWindow: React.FC<{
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
  onFocus: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onZoom?: () => void;
  onSnapOrMaximize?: () => void;
  children: React.ReactNode;
}> = ({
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
  onFocus,
  onClose,
  onMinimize,
  onZoom,
  onSnapOrMaximize,
  children,
}) => {
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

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
  const [isInteracting, setIsInteracting] = useState(false);
  const [snapPreview, setSnapPreview] = useState<SnapZone>(null);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originRect: Rect;
    wasSnappedOrZoomed: boolean;
  } | null>(null);

  const resizeRef = useRef<{
    pointerId: number;
    dir: ResizeDir;
    startX: number;
    startY: number;
    originRect: Rect;
  } | null>(null);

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
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    onFocus();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsInteracting(true);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originRect: rectRef.current,
      wasSnappedOrZoomed: savedRect !== null,
    };
  };

  const handleTitlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const menuH = getMenuBarHeight();

    // If dragging a maximized/snapped window far enough, restore custom size centered under cursor
    let base = drag.originRect;
    if (drag.wasSnappedOrZoomed && savedRect && Math.hypot(dx, dy) > 10) {
      const ratioX = Math.max(0.15, Math.min(0.85, (drag.startX - drag.originRect.left) / Math.max(1, drag.originRect.width)));
      const restoredLeft = e.clientX - savedRect.width * ratioX;
      base = {
        left: restoredLeft,
        top: Math.max(menuH + 4, e.clientY - 20),
        width: savedRect.width,
        height: savedRect.height,
      };
      drag.originRect = base;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      drag.wasSnappedOrZoomed = false;
      setSavedRect(null);
    }

    const nextLeft = Math.max(4, Math.min(viewport.w - 180, base.left + (e.clientX - drag.startX)));
    const nextTop = Math.max(menuH + 2, Math.min(viewport.h - 70, base.top + (e.clientY - drag.startY)));
    userMovedRef.current = true;
    setRect({ ...base, left: nextLeft, top: nextTop });

    // Edge / Half-screen snap detection
    if (e.clientX <= 18) {
      setSnapPreview('left');
    } else if (e.clientX >= viewport.w - 18) {
      setSnapPreview('right');
    } else if (e.clientY <= menuH + 12) {
      setSnapPreview('maximize');
    } else {
      setSnapPreview(null);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setIsInteracting(false);

    if (snapPreview) {
      onSnapOrMaximize?.();
      const target = computeSnapRect(snapPreview, viewport.w, viewport.h);
      if (!savedRect) {
        setSavedRect(drag.originRect);
      }
      setRect(target);
      setSnapPreview(null);
      uiSfx.windowSnap();
    }
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onFocus();
    e.currentTarget.setPointerCapture(e.pointerId);
    userMovedRef.current = true;
    setIsInteracting(true);
    setSavedRect(null);
    resizeRef.current = {
      pointerId: e.pointerId,
      dir,
      startX: e.clientX,
      startY: e.clientY,
      originRect: rectRef.current,
    };
  };

  const handleResizeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    const dx = e.clientX - r.startX;
    const dy = e.clientY - r.startY;
    const menuH = getMenuBarHeight() + 4;
    const maxBottom = viewport.h - 28;
    let { left: nl, top: nt, width: nw, height: nh } = r.originRect;

    if (r.dir.includes('e')) {
      nw = Math.max(minWidth, Math.min(viewport.w - nl - 6, r.originRect.width + dx));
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

    setRect({ left: nl, top: nt, width: nw, height: nh });
  };

  const finishResize = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = resizeRef.current;
    if (!r || r.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    resizeRef.current = null;
    setIsInteracting(false);
  };

  const snapGhostRect = snapPreview ? computeSnapRect(snapPreview, viewport.w, viewport.h) : null;

  const resizeHandles: Array<{ dir: ResizeDir; style: React.CSSProperties }> = [
    { dir: 'n', style: { top: -3, left: 12, right: 12, height: 7, cursor: 'ns-resize' } },
    { dir: 's', style: { bottom: -3, left: 12, right: 12, height: 7, cursor: 'ns-resize' } },
    { dir: 'e', style: { right: -3, top: 12, bottom: 12, width: 7, cursor: 'ew-resize' } },
    { dir: 'w', style: { left: -3, top: 12, bottom: 12, width: 7, cursor: 'ew-resize' } },
    { dir: 'nw', style: { top: -4, left: -4, width: 14, height: 14, cursor: 'nwse-resize' } },
    { dir: 'ne', style: { top: -4, right: -4, width: 14, height: 14, cursor: 'nesw-resize' } },
    { dir: 'sw', style: { bottom: -4, left: -4, width: 14, height: 14, cursor: 'nesw-resize' } },
    { dir: 'se', style: { bottom: -4, right: -4, width: 14, height: 14, cursor: 'nwse-resize' } },
  ];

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
        data-window-id={windowId}
        data-focused={focused ? 'true' : 'false'}
        onPointerDown={onFocus}
        className={`xploreos-window ${focused ? 'focused' : ''} ${isInteracting ? '' : 'animated'}`}
        style={{
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height,
          zIndex,
          display: minimized ? 'none' : 'flex',
        }}
      >
        {/* Titlebar with pointer-capture 60fps drag + double-click zoom */}
        <div
          className="xploreos-window-titlebar"
          onPointerDown={handleTitlePointerDown}
          onPointerMove={handleTitlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            handleZoom();
          }}
        >
          <div className="xploreos-traffic-cluster" onMouseEnter={() => uiSfx.hoverPop()}>
            <button
              type="button"
              className="xploreos-traffic-gem"
              aria-label="Close"
              onClick={(e) => {
                e.stopPropagation();
                uiSfx.clickThunk();
                onClose();
              }}
              style={{ background: '#EF4444' }}
            >
              ×
            </button>
            <button
              type="button"
              className="xploreos-traffic-gem"
              aria-label="Minimize"
              onClick={(e) => {
                e.stopPropagation();
                uiSfx.clickThunk();
                onMinimize();
              }}
              style={{ background: '#F59E0B' }}
            >
              −
            </button>
            <button
              type="button"
              className="xploreos-traffic-gem"
              aria-label="Zoom"
              onClick={(e) => {
                e.stopPropagation();
                handleZoom();
              }}
              style={{ background: '#10B981' }}
            >
              +
            </button>
          </div>
          <div
            style={{
              position: 'absolute',
              left: '50%',
              transform: 'translateX(-50%)',
              fontWeight: 600,
              fontSize: 13.5,
              letterSpacing: '0.01em',
              color: focused ? '#F3F4F6' : '#9CA3AF',
              whiteSpace: 'nowrap',
              maxWidth: '64%',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              pointerEvents: 'none',
            }}
          >
            {title}
          </div>
        </div>

        {/* Content body */}
        <div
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

        {/* 8-Edge & Corner Resize Hit Handles */}
        {resizeHandles.map((handle) => (
          <div
            key={handle.dir}
            data-resize-handle={handle.dir}
            onPointerDown={startResize(handle.dir)}
            onPointerMove={handleResizeMove}
            onPointerUp={finishResize}
            onPointerCancel={finishResize}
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
