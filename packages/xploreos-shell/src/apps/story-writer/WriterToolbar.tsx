import React from 'react';
import type { VisualTheme } from '@xploreos/shared';
import {
  AlignCenter,
  AlignLeft,
  Bold,
  ChevronDown,
  FilePlus2,
  FolderOpen,
  Grid3x3,
  Image as ImageIcon,
  Italic,
  List,
  Mic,
  Save,
  Send,
  Square,
  Volume2,
} from 'lucide-react';
import { XploreLogo } from '../../components/XploreLogo';
import { uiSfx } from '../../utils/sound-fx';

const INK_SWATCHES = [
  { name: 'Ink', color: '#18181B' },
  { name: 'Slate Blue', color: '#1E3A8A' },
  { name: 'Forest', color: '#14532D' },
  { name: 'Plum', color: '#581C87' },
];

export interface WriterToolbarProps {
  visualTheme: VisualTheme;
  companionName: string;
  mcpLive: boolean;
  fileMenuRef: React.RefObject<HTMLDivElement>;
  showFileMenu: boolean;
  onToggleFileMenu: () => void;
  onCloseFileMenu: () => void;
  onNewDraft: () => void;
  onOpenFromFinder: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  hasSavedFile: boolean;
  savedFilename: string;
  activeKeyFlash: 'save' | 'undo' | null;
  canUndo: boolean;
  onUndo: () => void;
  isReadingAloud: boolean;
  onReadAloud: () => void;
  writerListeningActive: boolean;
  isTalking: boolean;
  talkStartedAtRef: React.MutableRefObject<number>;
  onStartDictation: () => void;
  onStopDictation: () => void;
  onCycleFontSize: () => void;
  docBold: boolean;
  onToggleBold: () => void;
  docItalic: boolean;
  onToggleItalic: () => void;
  onInsertBullet: () => void;
  docAlign: 'left' | 'center';
  onToggleAlign: () => void;
  docFont: 'sans' | 'serif' | 'mono';
  onCycleDocFont: () => void;
  paperMode: 'lined' | 'clean' | 'grid';
  onCyclePaperMode: () => void;
  inkColor: string;
  onSelectInkColor: (color: string) => void;
  marginSeedActive: boolean;
  seedBusy: boolean;
  onRequestMarginSeed: () => void;
  showArtDrawer: boolean;
  onToggleArtDrawer: () => void;
  onTurnIn: () => void;
}

export const WriterToolbar: React.FC<WriterToolbarProps> = ({
  visualTheme,
  companionName,
  mcpLive,
  fileMenuRef,
  showFileMenu,
  onToggleFileMenu,
  onCloseFileMenu,
  onNewDraft,
  onOpenFromFinder,
  onSave,
  onSaveAs,
  hasSavedFile,
  savedFilename,
  activeKeyFlash,
  canUndo,
  onUndo,
  isReadingAloud,
  onReadAloud,
  writerListeningActive,
  isTalking,
  talkStartedAtRef,
  onStartDictation,
  onStopDictation,
  onCycleFontSize,
  docBold,
  onToggleBold,
  docItalic,
  onToggleItalic,
  onInsertBullet,
  docAlign,
  onToggleAlign,
  docFont,
  onCycleDocFont,
  paperMode,
  onCyclePaperMode,
  inkColor,
  onSelectInkColor,
  marginSeedActive,
  seedBusy,
  onRequestMarginSeed,
  showArtDrawer,
  onToggleArtDrawer,
  onTurnIn,
}) => {
  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';
  const toolbarBase: React.CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, padding: '8px 10px', flexWrap: 'wrap' };

  const toolbarStyle: React.CSSProperties = isToybox
    ? { ...toolbarBase, background: '#FFFBEB', borderBottom: '2px solid #1E293B', color: '#0F172A' }
    : isFieldcraft
      ? { ...toolbarBase, background: '#1C2A24', borderBottom: '1px solid rgba(244, 241, 234, 0.14)', color: '#F4F1EA' }
      : isMaker
        ? { ...toolbarBase, background: '#E5E8EE', borderBottom: '1px solid #C4C9D2', color: '#181B20' }
        : {
            ...toolbarBase,
            background: visualTheme === 'xplore' ? 'rgba(10, 14, 21, 0.34)' : 'var(--xplore-surface-titlebar)',
            borderBottom: '1px solid var(--xplore-border-hairline)',
            color: 'var(--xplore-titlebar-text)',
          };

  const keycapThemeStyle = (active = false): React.CSSProperties | undefined => {
    if (isToybox) {
      return {
        background: active ? '#FEF08A' : '#FFFFFF',
        color: '#0F172A',
        border: '2px solid #1E293B',
        boxShadow: '2px 2px 0 #1E293B',
        borderRadius: 10,
      };
    }
    if (isFieldcraft) {
      return {
        background: active ? 'rgba(200, 125, 32, 0.3)' : '#273930',
        color: active ? '#FEF3C7' : '#F4F1EA',
        border: `1px solid ${active ? '#C87D20' : 'rgba(244, 241, 234, 0.22)'}`,
        boxShadow: '0 1px 0 rgba(0, 0, 0, 0.45)',
      };
    }
    if (isMaker) {
      return {
        background: active ? '#FFF1EB' : '#FFFFFF',
        color: active ? '#C2410C' : '#181B20',
        border: `1px solid ${active ? '#FF5A1F' : '#C4C9D2'}`,
        boxShadow: `0 2px 0 ${active ? '#EA580C' : '#C4C9D2'}`,
        borderRadius: 8,
      };
    }
    return undefined;
  };

  const shortcutHintColor = isToybox
    ? '#475569'
    : isFieldcraft
      ? '#B7C2B9'
      : isMaker
        ? '#5B6270'
        : 'var(--xplore-text-muted)';

  const turnInBtnStyle: React.CSSProperties = isToybox
    ? { padding: '5px 11px', fontSize: 12.5, background: '#86EFAC', color: '#0F172A', border: '2px solid #1E293B', boxShadow: '2px 2px 0 #1E293B', borderRadius: 10 }
    : isFieldcraft
      ? { padding: '5px 11px', fontSize: 12.5, background: '#2D7A53', color: '#FBF9F3', border: '1px solid #4A9E72' }
      : isMaker
        ? { padding: '5px 11px', fontSize: 12.5, background: '#10B981', color: '#FFFFFF', border: '1px solid #047857', boxShadow: '0 2px 0 #047857' }
        : { padding: '5px 11px', fontSize: 12.5 };

  return (
    <div style={toolbarStyle}>
      {/* Authentic File Dropdown Menu (New / Open / Save / Save As) */}
      <div ref={fileMenuRef} style={{ position: 'relative' }}>
        <button
          type="button"
          data-testid="writer-file-menu-btn"
          aria-haspopup="menu"
          aria-expanded={showFileMenu}
          className={`xploreos-keycap ${showFileMenu ? 'active' : ''}`}
          style={keycapThemeStyle(showFileMenu)}
          onClick={() => {
            uiSfx.clickThunk();
            onToggleFileMenu();
          }}
        >
          <span>File</span>
          <ChevronDown size={13} />
        </button>

        {showFileMenu && (
          <div
            role="menu"
            data-testid="writer-file-menu-dropdown"
            className="xploreos-context-menu xploreos-save-sheet"
            style={{ position: 'absolute', top: 'calc(100% + 5px)', left: 0, width: 214, zIndex: 40 }}
          >
            <button
              type="button"
              role="menuitem"
              data-testid="writer-file-new"
              className="xploreos-context-item"
              onClick={onNewDraft}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <FilePlus2 size={14} /> New Document
              </span>
              <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘N</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="writer-file-open"
              className="xploreos-context-item"
              onClick={() => {
                uiSfx.clickThunk();
                onCloseFileMenu();
                onOpenFromFinder();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <FolderOpen size={14} /> Open from Finder…
              </span>
              <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘O</span>
            </button>
            <div className="xploreos-context-divider" />
            <button
              type="button"
              role="menuitem"
              data-testid="writer-file-save"
              className="xploreos-context-item"
              onClick={onSave}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Save size={14} /> Save
              </span>
              <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⌘S</span>
            </button>
            <button
              type="button"
              role="menuitem"
              data-testid="writer-file-save-as"
              className="xploreos-context-item"
              onClick={() => {
                uiSfx.clickThunk();
                onSaveAs();
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Save size={14} /> Save As…
              </span>
              <span style={{ marginLeft: 'auto', opacity: 0.65, fontSize: 11.5, fontFamily: 'var(--xplore-font-mono)' }}>⇧⌘S</span>
            </button>
          </div>
        )}
      </div>

      <button
        type="button"
        data-testid="writer-new-btn"
        className="xploreos-keycap"
        style={keycapThemeStyle(false)}
        onClick={onNewDraft}
        title="New Document (⌘N)"
      >
        <FilePlus2 size={14} />
        <span>New</span>
      </button>

      <button
        type="button"
        data-testid="writer-save-btn"
        className={`xploreos-keycap ${activeKeyFlash === 'save' ? 'key-depressed' : ''}`}
        style={keycapThemeStyle(false)}
        onClick={onSave}
        title={hasSavedFile ? `Save ${savedFilename}.DOC (⌘S)` : 'Save Document… (⌘S)'}
      >
        <span style={{ color: shortcutHintColor, fontFamily: 'var(--xplore-font-mono)', fontSize: 12 }}>⌘S</span>
        <span>Save</span>
      </button>

      <button
        type="button"
        data-testid="writer-undo-btn"
        className={`xploreos-keycap ${activeKeyFlash === 'undo' ? 'key-depressed' : ''}`}
        style={keycapThemeStyle(false)}
        onClick={onUndo}
        disabled={!canUndo}
      >
        <span style={{ color: shortcutHintColor, fontFamily: 'var(--xplore-font-mono)', fontSize: 12 }}>⌘Z</span>
        <span>Undo</span>
      </button>

      <button
        type="button"
        data-testid="writer-read-aloud-btn"
        className={`xploreos-keycap ${isReadingAloud ? 'active' : ''}`}
        style={keycapThemeStyle(isReadingAloud)}
        onClick={onReadAloud}
      >
        {isReadingAloud ? <Square size={13} /> : <Volume2 size={14} />}
        <span>{isReadingAloud ? 'Stop' : 'Read Aloud'}</span>
      </button>

      <button
        type="button"
        data-testid="writer-mic-btn"
        className={`xploreos-keycap ${writerListeningActive ? 'active' : ''}`}
        style={keycapThemeStyle(writerListeningActive)}
        onPointerDown={(e) => {
          e.preventDefault();
          if (isTalking) {
            onStopDictation();
          } else {
            onStartDictation();
          }
        }}
        onPointerUp={() => {
          if (isTalking && Date.now() - talkStartedAtRef.current > 280) {
            onStopDictation();
          }
        }}
        onPointerCancel={() => {
          if (isTalking) onStopDictation();
        }}
        title="Hold to dictate into your story (or hold Right ⌘)"
      >
        <Mic size={14} color={writerListeningActive ? 'var(--xplore-semantic-ok)' : undefined} />
        <span>{writerListeningActive ? 'Listening...' : 'Hold to Talk'}</span>
      </button>

      <button
        type="button"
        className="xploreos-keycap"
        style={keycapThemeStyle(false)}
        onClick={() => {
          uiSfx.clickThunk();
          onCycleFontSize();
        }}
        title="Adjust text size"
      >
        A+
      </button>

      <button
        type="button"
        data-testid="writer-bold-btn"
        className={`xploreos-keycap ${docBold ? 'active' : ''}`}
        aria-pressed={docBold}
        style={keycapThemeStyle(docBold)}
        onClick={() => {
          uiSfx.clickThunk();
          onToggleBold();
        }}
        title="Bold text"
      >
        <Bold size={13} />
      </button>

      <button
        type="button"
        data-testid="writer-italic-btn"
        className={`xploreos-keycap ${docItalic ? 'active' : ''}`}
        aria-pressed={docItalic}
        style={keycapThemeStyle(docItalic)}
        onClick={() => {
          uiSfx.clickThunk();
          onToggleItalic();
        }}
        title="Italic text"
      >
        <Italic size={13} />
      </button>

      <button
        type="button"
        data-testid="writer-bullet-btn"
        className="xploreos-keycap"
        style={keycapThemeStyle(false)}
        onPointerDown={(e) => e.preventDefault()}
        onClick={onInsertBullet}
        title="Add bullet point"
      >
        <List size={13} />
      </button>

      <button
        type="button"
        data-testid="writer-align-btn"
        className={`xploreos-keycap ${docAlign === 'center' ? 'active' : ''}`}
        style={keycapThemeStyle(docAlign === 'center')}
        onClick={() => {
          uiSfx.clickThunk();
          onToggleAlign();
        }}
        title="Toggle left/center alignment"
      >
        {docAlign === 'center' ? <AlignCenter size={13} /> : <AlignLeft size={13} />}
      </button>

      <button
        type="button"
        data-testid="writer-font-btn"
        className="xploreos-keycap"
        style={keycapThemeStyle(false)}
        onClick={() => {
          uiSfx.clickThunk();
          onCycleDocFont();
        }}
        title="Cycle font style (Sans / Serif / Typewriter)"
      >
        {docFont === 'sans' ? 'Sans' : docFont === 'serif' ? 'Serif' : 'Mono'}
      </button>

      <button
        type="button"
        data-testid="writer-paper-grid-toggle"
        className={`xploreos-keycap ${paperMode !== 'lined' ? 'active' : ''}`}
        style={keycapThemeStyle(paperMode !== 'lined')}
        onClick={() => {
          uiSfx.clickThunk();
          onCyclePaperMode();
        }}
        title="Switch page style (Lined / Clean Doc Page / Dot Grid)"
      >
        {paperMode === 'grid' ? <Grid3x3 size={13} /> : <AlignLeft size={13} />}
        <span>{paperMode === 'clean' ? 'Page' : paperMode === 'grid' ? 'Grid' : 'Lined'}</span>
      </button>

      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginLeft: 4 }}>
        {INK_SWATCHES.map((ink) => (
          <button
            key={ink.name}
            type="button"
            aria-label={`Ink ${ink.name}`}
            onClick={() => {
              uiSfx.clickThunk();
              onSelectInkColor(ink.color);
            }}
            style={{
              width: 16,
              height: 16,
              borderRadius: '50%',
              background: ink.color,
              border:
                inkColor === ink.color
                  ? `2px solid ${isMaker ? '#FF5A1F' : isFieldcraft ? '#C87D20' : '#F59E0B'}`
                  : `1.5px solid ${isToybox || isMaker ? 'rgba(15, 23, 42, 0.3)' : 'rgba(255, 255, 255, 0.45)'}`,
              cursor: 'pointer',
            }}
          />
        ))}
      </div>

      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          data-testid="writer-compass-seed-btn"
          data-mcp-callout="writer-compass-seed"
          className={`xploreos-keycap ${marginSeedActive ? 'active' : ''}`}
          style={keycapThemeStyle(marginSeedActive)}
          disabled={seedBusy}
          onClick={onRequestMarginSeed}
          title={
            mcpLive
              ? `Ask ${companionName} for a curiosity question & spelling helper bank`
              : `Get a story spark & spelling helper words from ${companionName}`
          }
        >
          <XploreLogo variant="compass" size={15} alt="" />
          <span>{seedBusy ? 'Sparking…' : 'Story Seed'}</span>
        </button>

        <button
          type="button"
          className="xploreos-keycap"
          style={keycapThemeStyle(showArtDrawer)}
          onClick={() => {
            uiSfx.clickThunk();
            onToggleArtDrawer();
          }}
          title="Toggle My Art drawer"
        >
          <ImageIcon size={14} />
          <span>Art</span>
        </button>

        <button
          type="button"
          data-testid="writer-turn-in-btn"
          className="xploreos-pill-btn xploreos-pill-green"
          style={turnInBtnStyle}
          onClick={onTurnIn}
        >
          <Send size={12} />
          Turn In
        </button>
      </div>
    </div>
  );
};
