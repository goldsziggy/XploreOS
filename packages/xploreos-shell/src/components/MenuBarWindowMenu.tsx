import React from 'react';
import {
  Camera,
  Check,
  Clock,
  Columns2,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Palette,
  PanelLeft,
  PanelRight,
  Square,
} from 'lucide-react';
import { uiSfx } from '../utils/sound-fx';
import { useShell } from '../context/ShellContext';

export const MenuBarWindowMenu: React.FC = () => {
  const {
    showWindowMenu,
    setShowWindowMenu,
    setShowSystemMenu,
    setShowFileMenu,
    setShowControlCenter,
    setActivePreviewMenu,
    setActiveEducationMenu,
    focusedWindow,
    fullscreenWindow,
    switcherEntries,
    openOrFocus,
    minimizeWindow,
    toggleWindowFullscreen,
    dispatchWindowLayout,
    tileTopTwoWindows,
    minimizeAllWindows,
    setShowMissionControl,
    setShowScreenSnap,
    confirmSwitcherEntry,
  } = useShell();

  const closeMenu = () => setShowWindowMenu(false);

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        data-testid="menubar-window-btn"
        aria-haspopup="menu"
        aria-expanded={showWindowMenu}
        className={`xploreos-menu-item ${showWindowMenu ? 'open' : ''}`}
        onClick={() => {
          uiSfx.clickThunk();
          setShowSystemMenu(false);
          setShowFileMenu(false);
          setShowControlCenter(false);
          setActivePreviewMenu(null);
          setActiveEducationMenu(null);
          setShowWindowMenu((s) => !s);
        }}
      >
        Window
      </button>

      {showWindowMenu && (
        <div
          role="menu"
          data-testid="menubar-window-dropdown"
          className="xploreos-context-menu xploreos-save-sheet"
          style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 256 }}
        >
          <button
            type="button"
            role="menuitem"
            data-testid="window-menu-mission-control"
            className="xploreos-context-item"
            onClick={() => {
              uiSfx.windowSnap();
              closeMenu();
              setShowMissionControl(true);
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <LayoutGrid size={14} color="var(--xplore-accent-cyan)" /> Mission Control
            </span>
            <span style={{ opacity: 0.65, fontSize: 11, fontFamily: 'var(--xplore-font-mono)' }}>⌃↑</span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="window-menu-screenshot"
            className="xploreos-context-item"
            onClick={() => {
              uiSfx.clickThunk();
              closeMenu();
              setShowScreenSnap(true);
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Camera size={14} color="var(--xplore-semantic-ok)" /> Take Screenshot…
            </span>
            <span style={{ opacity: 0.65, fontSize: 11, fontFamily: 'var(--xplore-font-mono)' }}>⌘⇧4</span>
          </button>

          <div className="xploreos-context-divider" />

          <button
            type="button"
            role="menuitem"
            disabled={!focusedWindow}
            data-testid="window-menu-tile-left"
            className="xploreos-context-item"
            onClick={() => {
              if (!focusedWindow) return;
              uiSfx.windowSnap();
              closeMenu();
              dispatchWindowLayout(focusedWindow, 'left');
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <PanelLeft size={14} /> Tile Window Left
            </span>
            <span style={{ opacity: 0.65, fontSize: 11, fontFamily: 'var(--xplore-font-mono)' }}>⌃⌥←</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!focusedWindow}
            data-testid="window-menu-tile-right"
            className="xploreos-context-item"
            onClick={() => {
              if (!focusedWindow) return;
              uiSfx.windowSnap();
              closeMenu();
              dispatchWindowLayout(focusedWindow, 'right');
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <PanelRight size={14} /> Tile Window Right
            </span>
            <span style={{ opacity: 0.65, fontSize: 11, fontFamily: 'var(--xplore-font-mono)' }}>⌃⌥→</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!focusedWindow}
            className="xploreos-context-item"
            onClick={() => {
              if (!focusedWindow) return;
              uiSfx.windowSnap();
              closeMenu();
              dispatchWindowLayout(focusedWindow, 'center');
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Square size={14} /> Center Window
            </span>
            <span style={{ opacity: 0.65, fontSize: 11, fontFamily: 'var(--xplore-font-mono)' }}>⌃⌥C</span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="window-menu-tile-pair"
            className="xploreos-context-item"
            onClick={() => {
              uiSfx.windowSnap();
              closeMenu();
              tileTopTwoWindows();
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Columns2 size={14} /> Tile Top 2 Side-by-Side
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!focusedWindow}
            className="xploreos-context-item"
            onClick={() => {
              if (!focusedWindow) return;
              uiSfx.windowSnap();
              closeMenu();
              toggleWindowFullscreen(focusedWindow);
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Maximize2 size={14} /> {fullscreenWindow === focusedWindow ? 'Exit Full Screen' : 'Enter Full Screen'}
            </span>
            <span style={{ opacity: 0.65, fontSize: 11, fontFamily: 'var(--xplore-font-mono)' }}>F11</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!focusedWindow}
            className="xploreos-context-item"
            onClick={() => {
              if (!focusedWindow) return;
              uiSfx.clickThunk();
              closeMenu();
              minimizeWindow(focusedWindow);
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Minimize2 size={14} /> Minimize
            </span>
            <span style={{ opacity: 0.65, fontSize: 11, fontFamily: 'var(--xplore-font-mono)' }}>⌘M</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="xploreos-context-item"
            onClick={() => {
              uiSfx.clickThunk();
              closeMenu();
              minimizeAllWindows();
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Minimize2 size={14} /> Minimize All Windows
            </span>
          </button>

          <div className="xploreos-context-divider" />

          <button
            type="button"
            role="menuitem"
            data-testid="window-menu-open-sketch"
            className="xploreos-context-item"
            onClick={() => {
              uiSfx.clickThunk();
              closeMenu();
              openOrFocus('sketch');
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Palette size={14} color="var(--xplore-semantic-warn)" /> Xplore Sketch
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            data-testid="window-menu-open-clock"
            className="xploreos-context-item"
            onClick={() => {
              uiSfx.clickThunk();
              closeMenu();
              openOrFocus('clock');
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
              <Clock size={14} color="var(--xplore-accent-cyan)" /> Xplore Clock &amp; Timer
            </span>
          </button>

          {switcherEntries.length > 0 && (
            <>
              <div className="xploreos-context-divider" />
              {switcherEntries.slice(0, 8).map((entry) => {
                const active = entry.source === 'builtin' && entry.id === focusedWindow && !entry.minimized;
                return (
                  <button
                    key={`${entry.source}:${entry.id}`}
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      closeMenu();
                      confirmSwitcherEntry(entry);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                      <span style={{ width: 14, display: 'inline-grid', placeItems: 'center' }}>
                        {active ? <Check size={12} color="var(--xplore-accent-cyan)" /> : entry.minimized ? '◦' : '•'}
                      </span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {entry.title}
                      </span>
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
};
