import React, { useEffect } from 'react';
import { Columns2, LayoutGrid, Maximize2, Minimize2, X } from 'lucide-react';
import type { SwitcherEntry } from './CmdTabSwitcher';
import type { AppWindowId } from './shell-lazy';
import { uiSfx } from '../utils/sound-fx';

export interface MissionControlOverlayProps {
  open: boolean;
  entries: SwitcherEntry[];
  focusedWindow: AppWindowId | null;
  fullscreenWindow: AppWindowId | null;
  onFocusEntry: (entry: SwitcherEntry) => void;
  onCloseBuiltin: (id: AppWindowId) => void;
  onTileBuiltin: (id: AppWindowId, mode: 'left' | 'right' | 'maximize') => void;
  onTileSideBySide: () => void;
  onMinimizeAll: () => void;
  onClose: () => void;
}

export const MissionControlOverlay: React.FC<MissionControlOverlayProps> = React.memo(({
  open,
  entries,
  focusedWindow,
  fullscreenWindow,
  onFocusEntry,
  onCloseBuiltin,
  onTileBuiltin,
  onTileSideBySide,
  onMinimizeAll,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'F3') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const builtinCount = entries.filter((e) => e.source === 'builtin').length;

  return (
    <div
      data-testid="mission-control-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Mission Control Window Overview"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 165,
        background: 'rgba(10, 14, 21, 0.84)',
        display: 'flex',
        flexDirection: 'column',
        padding: '54px 36px 28px',
        gap: 18,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <LayoutGrid size={18} color="var(--xplore-accent-cyan)" />
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#F8FAFC' }}>
            Mission Control · {entries.length} {entries.length === 1 ? 'Window' : 'Windows'}
          </h2>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          {builtinCount >= 2 && (
            <button
              type="button"
              data-testid="mission-control-tile-pair"
              className="xploreos-pill-btn xploreos-pill-blue"
              onClick={() => {
                uiSfx.windowSnap();
                onTileSideBySide();
                onClose();
              }}
            >
              <Columns2 size={14} /> Tile Top 2 Side-by-Side
            </button>
          )}
          {builtinCount > 0 && (
            <button
              type="button"
              className="xploreos-pill-btn"
              onClick={() => {
                uiSfx.clickThunk();
                onMinimizeAll();
                onClose();
              }}
            >
              <Minimize2 size={14} /> Minimize All
            </button>
          )}
          <button
            type="button"
            className="xploreos-pill-btn"
            onClick={onClose}
          >
            <X size={14} /> Done (Esc)
          </button>
        </div>
      </div>

      {entries.length === 0 ? (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            margin: 'auto',
            padding: '28px 34px',
            borderRadius: 16,
            background: 'var(--xplore-surface-overlay, var(--xplore-surface-elevated))',
            border: '1px solid var(--xplore-border-strong)',
            color: 'var(--xplore-text-muted)',
            fontSize: 14,
            textAlign: 'center',
          }}
        >
          All windows are closed. Open an app from the Dock or press ⌘Space!
        </div>
      ) : (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: 16,
            overflowY: 'auto',
            padding: 4,
          }}
        >
          {entries.map((entry) => {
            const isBuiltin = entry.source === 'builtin';
            const isFocused = isBuiltin && entry.id === focusedWindow && !entry.minimized;
            const isFull = isBuiltin && entry.id === fullscreenWindow;
            return (
              <div
                key={`${entry.source}:${entry.id}`}
                data-testid={`mc-card-${entry.id}`}
                onClick={() => {
                  uiSfx.windowSnap();
                  onFocusEntry(entry);
                  onClose();
                }}
                style={{
                  borderRadius: 14,
                  background: 'var(--xplore-surface-overlay, var(--xplore-surface-window))',
                  border: `1.5px solid ${isFocused ? 'var(--xplore-accent-cyan)' : 'var(--xplore-border-strong)'}`,
                  padding: 14,
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  boxShadow: isFocused ? '0 0 0 2px rgba(56, 189, 248, 0.25)' : '0 10px 26px rgba(0,0,0,0.4)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#F87171' }} />
                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#FB923C' }} />
                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: '#10B981' }} />
                  </div>
                  <span style={{ fontSize: 11, color: isFocused ? 'var(--xplore-accent-cyan)' : 'var(--xplore-text-muted)', fontWeight: 600 }}>
                    {isFull ? 'Full Screen' : entry.minimized ? 'Minimized' : entry.source === 'wayland' ? 'Wayland' : isFocused ? 'Active' : 'Open'}
                  </span>
                  {isBuiltin && (
                    <button
                      type="button"
                      aria-label={`Close ${entry.title}`}
                      className="xploreos-titlebar-action-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        uiSfx.clickThunk();
                        onCloseBuiltin(entry.id as AppWindowId);
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div
                  style={{
                    height: 92,
                    borderRadius: 10,
                    background: 'var(--xplore-surface-tile)',
                    border: '1px solid var(--xplore-border-hairline)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: 10,
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--xplore-text-primary)' }}>
                    {entry.title}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>
                    Click to bring to front
                  </div>
                </div>

                {isBuiltin && (
                  <div style={{ display: 'flex', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="xploreos-pill-btn"
                      style={{ flex: 1, padding: '4px 6px', fontSize: 11 }}
                      onClick={() => {
                        uiSfx.windowSnap();
                        onTileBuiltin(entry.id as AppWindowId, 'left');
                        onClose();
                      }}
                    >
                      Snap Left
                    </button>
                    <button
                      type="button"
                      className="xploreos-pill-btn"
                      style={{ flex: 1, padding: '4px 6px', fontSize: 11 }}
                      onClick={() => {
                        uiSfx.windowSnap();
                        onTileBuiltin(entry.id as AppWindowId, 'right');
                        onClose();
                      }}
                    >
                      Snap Right
                    </button>
                    <button
                      type="button"
                      className="xploreos-pill-btn"
                      style={{ padding: '4px 8px', fontSize: 11 }}
                      title="Maximize"
                      onClick={() => {
                        uiSfx.windowSnap();
                        onTileBuiltin(entry.id as AppWindowId, 'maximize');
                        onClose();
                      }}
                    >
                      <Maximize2 size={11} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
});

MissionControlOverlay.displayName = 'MissionControlOverlay';
