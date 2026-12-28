import React, { useEffect, useRef, useState } from 'react';
import { Camera, FolderOpen, Monitor, Palette, X } from 'lucide-react';
import { renderDesktopSnapDataUrl, type SnapRegionRect } from '../utils/screen-snap';
import { saveKidArtPng } from '../utils/api';
import { uiSfx } from '../utils/sound-fx';

export interface SavedSnapPreview {
  filename: string;
  dataUrl: string;
}

export interface ScreenSnapOverlayProps {
  open: boolean;
  desktopRootRef: React.RefObject<HTMLDivElement | null>;
  childName: string;
  focusedTitle: string;
  visualTheme: string;
  onClose: () => void;
  onSaved: (preview: SavedSnapPreview) => void;
}

export const ScreenSnapOverlay: React.FC<ScreenSnapOverlayProps> = React.memo(({
  open,
  desktopRootRef,
  childName,
  focusedTitle,
  visualTheme,
  onClose,
  onSaved,
}) => {
  const [dragBox, setDragBox] = useState<SnapRegionRect | null>(null);
  const [busy, setBusy] = useState(false);
  const originRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const captureRect = async (rect: SnapRegionRect) => {
    if (busy) return;
    setBusy(true);
    uiSfx.windowSnap();
    const dataUrl = renderDesktopSnapDataUrl(desktopRootRef.current, rect, {
      childName,
      focusedTitle,
      themeLabel: visualTheme,
    });
    const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
    const name = `SNAP_${stamp}.PNG`;
    const res = await saveKidArtPng('My Art', name, dataUrl);
    setBusy(false);
    setDragBox(null);
    originRef.current = null;
    onClose();
    onSaved({ filename: res.savedName || name, dataUrl });
  };

  const captureFullDesktop = () => {
    const w = desktopRootRef.current?.clientWidth || window.innerWidth;
    const h = desktopRootRef.current?.clientHeight || window.innerHeight;
    void captureRect({ x: 0, y: 0, width: w, height: h });
  };

  const captureFocusedWindow = () => {
    const root = desktopRootRef.current;
    const focused = root?.querySelector<HTMLElement>('.xploreos-window.focused');
    if (root && focused) {
      const rb = root.getBoundingClientRect();
      const wb = focused.getBoundingClientRect();
      void captureRect({
        x: Math.max(0, wb.left - rb.left),
        y: Math.max(0, wb.top - rb.top),
        width: wb.width,
        height: wb.height,
      });
      return;
    }
    captureFullDesktop();
  };

  return (
    <div
      data-testid="screen-snap-overlay"
      role="dialog"
      aria-label="Xplore Snap Screenshot Tool"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('[data-snap-toolbar]')) return;
        originRef.current = { x: e.clientX, y: e.clientY };
        setDragBox({ x: e.clientX, y: e.clientY, width: 0, height: 0 });
      }}
      onPointerMove={(e) => {
        const origin = originRef.current;
        if (!origin) return;
        setDragBox({
          x: Math.min(origin.x, e.clientX),
          y: Math.min(origin.y, e.clientY),
          width: Math.abs(e.clientX - origin.x),
          height: Math.abs(e.clientY - origin.y),
        });
      }}
      onPointerUp={() => {
        const box = dragBox;
        originRef.current = null;
        if (box && box.width >= 36 && box.height >= 36) {
          void captureRect(box);
        } else {
          setDragBox(null);
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 175,
        background: 'rgba(8, 12, 18, 0.36)',
        cursor: 'crosshair',
        userSelect: 'none',
      }}
    >
      {dragBox && dragBox.width > 4 && dragBox.height > 4 && (
        <div
          style={{
            position: 'fixed',
            left: dragBox.x,
            top: dragBox.y,
            width: dragBox.width,
            height: dragBox.height,
            border: '2px dashed #38BDF8',
            background: 'rgba(56, 189, 248, 0.12)',
            borderRadius: 6,
            pointerEvents: 'none',
          }}
        >
          <span
            style={{
              position: 'absolute',
              bottom: -24,
              right: 0,
              padding: '2px 7px',
              borderRadius: 6,
              background: '#0F172A',
              color: '#7DD3FC',
              fontSize: 11,
              fontFamily: 'var(--xplore-font-mono)',
            }}
          >
            {Math.round(dragBox.width)} × {Math.round(dragBox.height)}
          </span>
        </div>
      )}

      <div
        data-snap-toolbar="true"
        style={{
          position: 'fixed',
          top: 48,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '6px 14px',
          borderRadius: 999,
          background: 'var(--xplore-surface-overlay, var(--xplore-surface-elevated))',
          border: '1px solid var(--xplore-border-strong)',
          boxShadow: '0 10px 26px rgba(0, 0, 0, 0.42)',
          color: 'var(--xplore-text-secondary)',
          fontSize: 12,
          fontWeight: 600,
          pointerEvents: 'none',
        }}
      >
        Drag anywhere to capture a region · Press Esc to cancel
      </div>

      <div
        data-snap-toolbar="true"
        style={{
          position: 'fixed',
          bottom: 92,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 12px',
          borderRadius: 14,
          background: 'var(--xplore-surface-overlay, var(--xplore-surface-elevated))',
          border: '1px solid var(--xplore-border-strong)',
          boxShadow: '0 18px 40px rgba(0, 0, 0, 0.48)',
          cursor: 'default',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, paddingRight: 4 }}>
          <Camera size={15} color="var(--xplore-semantic-ok)" /> Xplore Snap
        </span>
        <button
          type="button"
          data-testid="snap-focused-window-btn"
          disabled={busy}
          className="xploreos-pill-btn xploreos-pill-blue"
          onClick={captureFocusedWindow}
        >
          <Monitor size={13} /> Capture Window
        </button>
        <button
          type="button"
          data-testid="snap-full-desktop-btn"
          disabled={busy}
          className="xploreos-pill-btn xploreos-pill-green"
          onClick={captureFullDesktop}
        >
          <Camera size={13} /> Full Screen
        </button>
        <button type="button" className="xploreos-pill-btn" onClick={onClose}>
          <X size={13} /> Cancel
        </button>
      </div>
    </div>
  );
});

ScreenSnapOverlay.displayName = 'ScreenSnapOverlay';

export const ScreenSnapToast: React.FC<{
  preview: SavedSnapPreview | null;
  onOpenFinder: () => void;
  onOpenSketch: () => void;
  onDismiss: () => void;
}> = React.memo(({ preview, onOpenFinder, onOpenSketch, onDismiss }) => {
  if (!preview) return null;
  return (
    <div
      data-testid="screen-snap-toast"
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        right: 16,
        bottom: 92,
        width: 248,
        zIndex: 145,
        borderRadius: 14,
        padding: 10,
        background: 'var(--xplore-surface-overlay, var(--xplore-surface-elevated))',
        border: '1px solid var(--xplore-border-strong)',
        boxShadow: '0 18px 42px rgba(0, 0, 0, 0.48)',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--xplore-semantic-ok)' }}>
          Saved to My Art
        </span>
        <button type="button" className="xploreos-titlebar-action-btn" aria-label="Dismiss preview" onClick={onDismiss}>
          <X size={13} />
        </button>
      </div>
      <img
        src={preview.dataUrl}
        alt={preview.filename}
        style={{
          width: '100%',
          height: 112,
          objectFit: 'cover',
          borderRadius: 8,
          border: '1px solid var(--xplore-border-hairline)',
          background: '#0E1117',
        }}
      />
      <div style={{ fontSize: 11, fontFamily: 'var(--xplore-font-mono)', color: 'var(--xplore-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {preview.filename}
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" className="xploreos-pill-btn" style={{ flex: 1, padding: '4px 8px', fontSize: 11.5 }} onClick={onOpenFinder}>
          <FolderOpen size={12} /> Finder
        </button>
        <button type="button" className="xploreos-pill-btn xploreos-pill-blue" style={{ flex: 1, padding: '4px 8px', fontSize: 11.5 }} onClick={onOpenSketch}>
          <Palette size={12} /> Sketch
        </button>
      </div>
    </div>
  );
});

ScreenSnapToast.displayName = 'ScreenSnapToast';
