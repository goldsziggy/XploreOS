import React from 'react';
import {
  Hand,
  Mic,
  PanelLeft,
  PenLine,
  Pencil,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  speakText,
} from '../utils/api';
import {
  uiSfx,
} from '../utils/sound-fx';
import { useShell } from '../context/ShellContext';

export const MenuBarPreviewMenus: React.FC = () => {
  const {
    aiDisplayName,
    setShowSystemMenu,
    setShowFileMenu,
    activePreviewMenu,
    setActivePreviewMenu,
    setPreviewMenuCommand,
    showToast,
  } = useShell();

  return (
    <>
            <button
              type="button"
              className="xploreos-menu-item"
              onClick={() => {
                uiSfx.clickThunk();
                setShowFileMenu(false);
                setActivePreviewMenu(null);
                setPreviewMenuCommand({ action: 'undo', nonce: Date.now() });
              }}
            >
              Edit
            </button>

            {/* View Menu */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-preview-view-btn"
                className={`xploreos-menu-item ${activePreviewMenu === 'view' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActivePreviewMenu((m) => (m === 'view' ? null : 'view'));
                }}
              >
                View
              </button>
              {activePreviewMenu === 'view' && (
                <div
                  role="menu"
                  data-testid="menubar-preview-view-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 224 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'zoom-in', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <ZoomIn size={14} /> Zoom In
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘+</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'zoom-out', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <ZoomOut size={14} /> Zoom Out
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘-</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'zoom-100', nonce: Date.now() });
                    }}
                  >
                    Actual Size (100%)
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'zoom-fit', nonce: Date.now() });
                    }}
                  >
                    Fit to Window
                  </button>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'toggle-thumbnails', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <PanelLeft size={14} /> Toggle Thumbnails
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Markup Menu */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-preview-markup-btn"
                className={`xploreos-menu-item ${activePreviewMenu === 'markup' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActivePreviewMenu((m) => (m === 'markup' ? null : 'markup'));
                }}
              >
                Markup
              </button>
              {activePreviewMenu === 'markup' && (
                <div
                  role="menu"
                  data-testid="menubar-preview-markup-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 214 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'mode-fill', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <PenLine size={14} /> Tab Fill Mode
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'mode-pencil', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Pencil size={14} /> Scratch Pencil
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'mode-hand', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Hand size={14} /> Hand / Pan
                    </span>
                  </button>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'clear-scratch', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Trash2 size={14} /> Clear Scratchwork
                    </span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="menubar-preview-read-aloud"
              className="xploreos-menu-item"
              onClick={() => {
                uiSfx.clickThunk();
                setShowFileMenu(false);
                setActivePreviewMenu(null);
                setPreviewMenuCommand({ action: 'read-aloud', nonce: Date.now() });
              }}
            >
              Read Aloud
            </button>

            {/* Help Menu */}
            <div style={{ position: 'relative' }}>
              <button
                type="button"
                data-testid="menubar-preview-help-btn"
                className={`xploreos-menu-item ${activePreviewMenu === 'help' ? 'open' : ''}`}
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  setShowSystemMenu(false);
                  setActivePreviewMenu((m) => (m === 'help' ? null : 'help'));
                }}
              >
                Help
              </button>
              {activePreviewMenu === 'help' && (
                <div
                  role="menu"
                  data-testid="menubar-preview-help-dropdown"
                  className="xploreos-context-menu xploreos-save-sheet"
                  style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 244 }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      setPreviewMenuCommand({ action: 'nudge', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Sparkles size={14} color="var(--xplore-semantic-warn)" /> Ask {aiDisplayName} for a Nudge
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setActivePreviewMenu(null);
                      const msg = 'Tip: Click any answer box and hold Right Command to speak your answer aloud!';
                      showToast(msg, 3800);
                      void speakText(msg);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Mic size={14} color="var(--xplore-accent-cyan)" /> Voice Input Guide (Right ⌘)
                    </span>
                  </button>
                </div>
              )}
            </div>
    </>
  );
};
