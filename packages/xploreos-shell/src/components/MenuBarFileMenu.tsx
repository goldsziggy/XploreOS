import React from 'react';
import {
  SHELL_APP_SLUGS,
} from '@xploreos/shared';
import {
  CheckCircle2,
  FilePlus2,
  FolderOpen,
  Presentation,
  Printer,
  RefreshCw,
  Save,
  X,
} from 'lucide-react';
import {
  uiSfx,
} from '../utils/sound-fx';
import {
  preloadFinder,
  preloadWriter,
  preloadSlideStudio,
} from './shell-lazy';
import { useShell } from '../context/ShellContext';

export const MenuBarFileMenu: React.FC = () => {
  const {
    focusedWindow,
    setShowSystemMenu,
    showFileMenu,
    setShowFileMenu,
    setActivePreviewMenu,
    setActiveEducationMenu,
    setWriterFileAction,
    setSlidesFileAction,
    setPreviewMenuCommand,
    setEducationCenterMenuCommand,
    setShowControlCenter,
    openOrFocus,
    closeWindow,
    handleUnifiedPrint,
    openShellApp,
    openFinderAt,
    activeMenuTitle,
  } = useShell();

  return (
    <>
        <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--xplore-chrome-text)', padding: '0 6px', whiteSpace: 'nowrap', flexShrink: 0 }}>
          {activeMenuTitle}
        </span>

        {/* Top OS File Dropdown Menu (New Document / New Presentation / Open / Save / Save As) */}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            data-testid="menubar-file-btn"
            aria-haspopup="menu"
            aria-expanded={showFileMenu}
            className={`xploreos-menu-item ${showFileMenu ? 'open' : ''}`}
            onMouseEnter={() => {
              preloadFinder();
              preloadWriter();
              preloadSlideStudio();
            }}
            onClick={() => {
              uiSfx.clickThunk();
              setShowSystemMenu(false);
              setShowControlCenter(false);
              setActivePreviewMenu(null);
              setActiveEducationMenu(null);
              setShowFileMenu((s) => !s);
            }}
          >
            File
          </button>

          {showFileMenu && (
            <div
              role="menu"
              data-testid="menubar-file-dropdown"
              className="xploreos-context-menu xploreos-save-sheet"
              style={{ position: 'absolute', top: 'calc(100% + 6px)', left: 0, width: 236 }}
            >
              <button
                type="button"
                role="menuitem"
                data-testid="menubar-file-new-doc"
                className="xploreos-context-item"
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  preloadWriter();
                  openShellApp(SHELL_APP_SLUGS.storyWriter, 'writer');
                  setWriterFileAction({ action: 'new', nonce: Date.now() });
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <FilePlus2 size={14} /> New Document
                </span>
                {focusedWindow === 'writer' && (
                  <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘N</span>
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="menubar-file-new-slides"
                className="xploreos-context-item"
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  preloadSlideStudio();
                  openOrFocus('slides');
                  setSlidesFileAction({ action: 'new', nonce: Date.now() });
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Presentation size={14} /> New Presentation
                </span>
                {focusedWindow === 'slides' && (
                  <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘N</span>
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                data-testid="menubar-file-open"
                className="xploreos-context-item"
                onClick={() => {
                  uiSfx.clickThunk();
                  setShowFileMenu(false);
                  openFinderAt(focusedWindow === 'slides' ? 'School' : 'My Stories');
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <FolderOpen size={14} /> Open from Finder…
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘O</span>
              </button>
              <div className="xploreos-context-divider" />
              <button
                type="button"
                role="menuitem"
                data-testid="menubar-file-print"
                className="xploreos-context-item"
                onClick={() => {
                  void handleUnifiedPrint();
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                  <Printer size={14} /> Print…
                </span>
                <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘P</span>
              </button>

              {(focusedWindow === 'writer' || focusedWindow === 'slides') && (
                <>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-file-save"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      if (focusedWindow === 'writer') {
                        setWriterFileAction({ action: 'save', nonce: Date.now() });
                      } else {
                        setSlidesFileAction({ action: 'save', nonce: Date.now() });
                      }
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Save size={14} /> Save
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘S</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-file-save-as"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      if (focusedWindow === 'writer') {
                        setWriterFileAction({ action: 'save-as', nonce: Date.now() });
                      } else {
                        setSlidesFileAction({ action: 'save-as', nonce: Date.now() });
                      }
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Save size={14} /> Save As…
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⇧⌘S</span>
                  </button>
                </>
              )}

              {focusedWindow === 'education-center' && (
                <>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-edu-refresh"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      setEducationCenterMenuCommand({ action: 'refresh', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <RefreshCw size={14} /> Refresh Schoolwork
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-edu-close"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      closeWindow('education-center');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <X size={14} /> Close Window
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘W</span>
                  </button>
                </>
              )}

              {focusedWindow === 'xplore-preview' && (
                <>
                  <div className="xploreos-context-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-preview-save"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      setPreviewMenuCommand({ action: 'save', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <Save size={14} /> Save Worksheet
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘S</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-preview-turn-in"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      setPreviewMenuCommand({ action: 'turn-in', nonce: Date.now() });
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <CheckCircle2 size={14} color="var(--xplore-semantic-ok)" /> Turn In Worksheet
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="menubar-preview-close"
                    className="xploreos-context-item"
                    onClick={() => {
                      uiSfx.clickThunk();
                      setShowFileMenu(false);
                      closeWindow('xplore-preview');
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
                      <X size={14} /> Close Window
                    </span>
                    <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘W</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
    </>
  );
};
