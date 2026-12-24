import React from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Hand,
  PanelLeft,
  Pencil,
  Printer,
  Save,
  TextCursorInput,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { uiSfx } from '../../utils/sound-fx';
import { ScratchToolStrip } from './ScratchInkLayer';
import type { InteractionMode, ZoomSetting } from './types';

export interface WorksheetToolbarProps {
  showThumbnails: boolean;
  onToggleThumbnails: () => void;
  currentPage: number;
  pageCount: number;
  onPrevPage: () => void;
  onNextPage: () => void;
  zoomSetting: ZoomSetting;
  zoomDisplayPct: number;
  onStepZoom: (delta: number) => void;
  onSelectZoom: (zoom: ZoomSetting) => void;
  mode: InteractionMode;
  onSelectMode: (mode: InteractionMode) => void;
  readingAloud: boolean;
  onReadAloud: () => void;
  saving: boolean;
  onSave: () => void;
  printing: boolean;
  onPrint: () => void;
  hasWorksheet: boolean;
  isKidPractice: boolean;
  isSubjectShelf: boolean;
  submitting: boolean;
  submittedBadge: boolean;
  rewardCoins: number;
  onTurnIn: () => void;
  scratchTool: 'pencil' | 'eraser';
  onSelectScratchTool: (tool: 'pencil' | 'eraser') => void;
  canUndo: boolean;
  onUndo: () => void;
  onClearScratch: () => void;
  wordBank: string[];
  usedWordCounts: Map<string, number>;
  onWordBankChipClick: (word: string) => void;
}

export const WorksheetToolbar: React.FC<WorksheetToolbarProps> = ({
  showThumbnails,
  onToggleThumbnails,
  currentPage,
  pageCount,
  onPrevPage,
  onNextPage,
  zoomSetting,
  zoomDisplayPct,
  onStepZoom,
  onSelectZoom,
  mode,
  onSelectMode,
  readingAloud,
  onReadAloud,
  saving,
  onSave,
  printing,
  onPrint,
  hasWorksheet,
  isKidPractice,
  isSubjectShelf,
  submitting,
  submittedBadge,
  rewardCoins,
  onTurnIn,
  scratchTool,
  onSelectScratchTool,
  canUndo,
  onUndo,
  onClearScratch,
  wordBank,
  usedWordCounts,
  onWordBankChipClick,
}) => {
  return (
    <>
      <header className="xpv-toolbar" role="toolbar" aria-label="XplorePreview Toolbar">
        <div className="xpv-toolbar-group">
          <button
            type="button"
            data-testid="preview-toggle-thumbs"
            className={`xpv-btn ${showThumbnails ? 'is-active' : ''}`}
            title="Toggle Thumbnails Sidebar"
            onClick={() => {
              uiSfx.clickThunk();
              onToggleThumbnails();
            }}
          >
            <PanelLeft size={15} />
            <span>Thumbnails</span>
          </button>

          <div className="xpv-divider" />

          <button
            type="button"
            data-testid="preview-prev-page"
            className="xpv-btn is-icon"
            aria-label="Previous Page"
            disabled={currentPage <= 0}
            onClick={() => {
              uiSfx.clickThunk();
              onPrevPage();
            }}
          >
            <ChevronLeft size={15} />
          </button>
          <span className="xpv-page-badge" data-testid="preview-page-indicator">
            <span className="xpv-page-num">{currentPage + 1}</span>
            <span>of {pageCount}</span>
          </span>
          <button
            type="button"
            data-testid="preview-next-page"
            className="xpv-btn is-icon"
            aria-label="Next Page"
            disabled={currentPage >= pageCount - 1}
            onClick={() => {
              uiSfx.clickThunk();
              onNextPage();
            }}
          >
            <ChevronRight size={15} />
          </button>

          <div className="xpv-divider" />

          <button
            type="button"
            data-testid="preview-zoom-out"
            className="xpv-btn is-icon"
            aria-label="Zoom Out"
            onClick={() => onStepZoom(-0.15)}
          >
            <ZoomOut size={14} />
          </button>
          <select
            aria-label="Zoom Level"
            data-testid="preview-zoom-select"
            className="xpv-zoom-select"
            value={zoomSetting === 'fit' ? 'fit' : String(zoomSetting)}
            onChange={(e) => {
              uiSfx.clickThunk();
              const v = e.target.value;
              onSelectZoom(v === 'fit' ? 'fit' : Number(v));
            }}
          >
            <option value="fit">Fit ({zoomDisplayPct}%)</option>
            <option value="0.75">75%</option>
            <option value="1">100%</option>
            <option value="1.25">125%</option>
            <option value="1.5">150%</option>
          </select>
          <button
            type="button"
            data-testid="preview-zoom-in"
            className="xpv-btn is-icon"
            aria-label="Zoom In"
            onClick={() => onStepZoom(0.15)}
          >
            <ZoomIn size={14} />
          </button>
        </div>

        <div className="xpv-divider" />

        {/* Center Interaction Mode Pills */}
        <div className="xpv-toolbar-group" role="group" aria-label="Annotation Mode">
          <button
            type="button"
            data-testid="preview-mode-fill"
            className={`xpv-btn ${mode === 'fill' ? 'is-active' : ''}`}
            onClick={() => {
              uiSfx.clickThunk();
              onSelectMode('fill');
            }}
          >
            <TextCursorInput size={14} />
            <span>Tab Fill</span>
          </button>
          <button
            type="button"
            data-testid="preview-mode-pencil"
            className={`xpv-btn ${mode === 'pencil' ? 'is-active' : ''}`}
            onClick={() => {
              uiSfx.clickThunk();
              onSelectMode('pencil');
            }}
          >
            <Pencil size={14} />
            <span>Scratch Pencil</span>
          </button>
          <button
            type="button"
            data-testid="preview-mode-hand"
            className={`xpv-btn is-icon ${mode === 'hand' ? 'is-active' : ''}`}
            title="Hand / Pan Mode"
            aria-label="Hand Mode"
            onClick={() => {
              uiSfx.clickThunk();
              onSelectMode('hand');
            }}
          >
            <Hand size={14} />
          </button>
          <button
            type="button"
            data-testid="preview-read-aloud"
            className={`xpv-btn ${readingAloud ? 'is-active' : ''}`}
            onClick={onReadAloud}
          >
            <Volume2 size={14} />
            <span>Read Aloud</span>
          </button>
        </div>

        <div className="xpv-toolbar-spacer" />

        {/* Right Save + Turn In Actions */}
        <div className="xpv-toolbar-group">
          <button
            type="button"
            data-testid="preview-save-btn"
            className="xpv-btn"
            disabled={saving}
            onClick={onSave}
            title="Save Worksheet (⌘S)"
          >
            <Save size={14} />
            <span className="xpv-keycap">⌘S</span>
            <span>{saving ? 'Saving…' : 'Save'}</span>
          </button>

          <button
            type="button"
            data-testid="preview-print-btn"
            className="xpv-btn"
            disabled={printing}
            onClick={onPrint}
            title="Print Worksheet (⌘P)"
          >
            <Printer size={14} />
            <span>{printing ? 'Printing…' : 'Print'}</span>
          </button>

          {isKidPractice && (
            <span className="xpv-origin-pill" data-testid="preview-kid-practice-badge">
              Kid Practice
            </span>
          )}
          {isSubjectShelf && (
            <span className="xpv-origin-pill" data-testid="preview-practice-shelf-badge">
              Practice Shelf
            </span>
          )}

          {hasWorksheet && (
            <button
              type="button"
              data-testid="preview-turn-in-btn"
              className={`xpv-btn ${submittedBadge ? 'is-submitted' : isKidPractice ? 'is-practice-finish' : 'is-turnin'}`}
              disabled={submitting}
              onClick={onTurnIn}
            >
              <CheckCircle2 size={15} />
              <span>
                {isKidPractice
                  ? submitting
                    ? 'Finishing…'
                    : submittedBadge
                      ? 'Practice Done ✓'
                      : rewardCoins > 0
                        ? `Finish Practice · +${rewardCoins} Bonus Coins`
                        : 'Finish Practice · Just for Fun'
                  : isSubjectShelf
                    ? submitting
                      ? 'Finishing…'
                      : submittedBadge
                        ? 'Practice Done ✓'
                        : rewardCoins > 0
                          ? `Finish Practice · +${rewardCoins} Coins`
                          : 'Finish Practice'
                    : submitting
                      ? 'Turning In…'
                      : submittedBadge
                        ? 'Turned In ✓'
                        : `Turn In · +${rewardCoins} Coins`}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Compact Scratch Pencil Tool Strip (when Scratch Pencil mode is active) */}
      {mode === 'pencil' && (
        <ScratchToolStrip
          scratchTool={scratchTool}
          onSelectTool={onSelectScratchTool}
          canUndo={canUndo}
          onUndo={onUndo}
          onClearPage={onClearScratch}
        />
      )}

      {/* Tactile Word Bank Helper Strip (directly above PDF page viewport when worksheet has wordBank) */}
      {wordBank.length > 0 && (
        <div
          className="xpv-wordbank-strip"
          data-testid="xpreview-word-bank"
          role="region"
          aria-label="Word Bank Helper"
        >
          <span className="xpv-wordbank-label">
            <BookOpen size={14} />
            <span>Word Bank</span>
          </span>
          <div className="xpv-wordbank-chips">
            {wordBank.map((word) => {
              const usedCount = usedWordCounts.get(word.toLowerCase()) ?? 0;
              const isUsed = usedCount > 0;
              return (
                <button
                  key={word}
                  type="button"
                  data-testid={`xpreview-word-chip-${word.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
                  data-used={isUsed ? 'true' : 'false'}
                  className={`xpv-wordbank-chip ${isUsed ? 'is-used' : ''}`}
                  title={`Tap to fill "${word}" into the active blank (reusable)`}
                  onMouseDown={(ev) => ev.preventDefault()}
                  onClick={() => onWordBankChipClick(word)}
                >
                  <span>{word}</span>
                  {isUsed && (
                    <span className="xpv-wordbank-check" aria-label="Used on sheet">
                      <Check size={12} strokeWidth={2.75} />
                      {usedCount > 1 && <span className="xpv-wordbank-count">×{usedCount}</span>}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <span className="xpv-wordbank-hint">
            Tap a word, type, or hold Right ⌘ to speak
          </span>
        </div>
      )}
    </>
  );
};
