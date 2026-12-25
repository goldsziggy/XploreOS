import React from 'react';
import type { VisualTheme } from '@xploreos/shared';
import { Volume2, X } from 'lucide-react';
import type { SaveableDeskFolder } from '../../components/SaveFileDialog';
import { resolveLoopbackUrl } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';
import { MarginSeedRail, type AttachedIllustration, type MarginSeedCardData } from './MarginSeedRail';

export interface WriterBannersProps {
  activePrompt: { title: string; prompt: string; rewardCoins: number; nonce: number } | null;
  promptDismissedNonce: number;
  onUsePromptTitle: (title: string) => void;
  onDismissPrompt: (nonce: number) => void;
  saveFeedback: { kind: 'bonus' | 'saved'; text: string } | null;
  onDismissFeedback: () => void;
}

export const WriterBanners: React.FC<WriterBannersProps> = ({
  activePrompt,
  promptDismissedNonce,
  onUsePromptTitle,
  onDismissPrompt,
  saveFeedback,
  onDismissFeedback,
}) => (
  <>
    {activePrompt && activePrompt.nonce !== promptDismissedNonce && (
      <div
        data-testid="writing-prompt-banner"
        style={{
          padding: '8px 14px',
          background: 'var(--xplore-surface-tile)',
          borderBottom: '1px solid var(--xplore-semantic-warn)',
          color: 'var(--xplore-text-primary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          fontSize: 13,
        }}
      >
        <span>
          <strong style={{ color: 'var(--xplore-semantic-warn)' }}>
            Story Quest (+{activePrompt.rewardCoins} Coins):
          </strong>{' '}
          {activePrompt.title} — {activePrompt.prompt}
        </span>
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className="xploreos-pill-btn xploreos-pill-amber"
            style={{ padding: '3px 9px', fontSize: 12 }}
            onClick={() => onUsePromptTitle(activePrompt.title.toUpperCase())}
          >
            Use Title
          </button>
          <button type="button" className="xploreos-menu-item" onClick={() => onDismissPrompt(activePrompt.nonce)}>
            <X size={13} />
          </button>
        </div>
      </div>
    )}

    {saveFeedback && (
      <div
        data-testid="writer-save-feedback"
        style={{
          padding: '6px 14px',
          background: 'var(--xplore-surface-tile)',
          borderBottom: '1px solid var(--xplore-border-hairline)',
          color: saveFeedback.kind === 'bonus' ? 'var(--xplore-semantic-ok)' : 'var(--xplore-accent-cyan)',
          fontSize: 12.5,
          fontWeight: 600,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <span>{saveFeedback.text}</span>
        <button
          type="button"
          onClick={onDismissFeedback}
          style={{ border: 'none', background: 'transparent', color: 'inherit', cursor: 'pointer' }}
        >
          <X size={13} />
        </button>
      </div>
    )}
  </>
);

export const WriterStatusBar: React.FC<{
  visualTheme?: VisualTheme;
  wordCount: number;
  sentenceCount: number;
  saveFolder: SaveableDeskFolder;
  onSelectFolder: (f: SaveableDeskFolder) => void;
}> = ({ visualTheme, wordCount, sentenceCount, saveFolder, onSelectFolder }) => (
  <div
    data-testid="writer-status-bar"
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      padding: '5px 14px',
      background: visualTheme === 'xplore' ? 'rgba(10, 14, 21, 0.34)' : 'var(--xplore-surface-titlebar)',
      borderTop: '1px solid var(--xplore-border-hairline)',
      fontSize: 11.5,
      color: 'var(--xplore-text-muted)',
      flexShrink: 0,
    }}
  >
    <span>
      {wordCount} {wordCount === 1 ? 'word' : 'words'} · {sentenceCount} {sentenceCount === 1 ? 'sentence' : 'sentences'}
    </span>
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <span>Folder:</span>
      {(['My Stories', 'School'] as const).map((f) => (
        <button
          key={f}
          type="button"
          onClick={() => {
            uiSfx.clickThunk();
            onSelectFolder(f);
          }}
          style={{
            border: '1px solid var(--xplore-border-hairline)',
            borderRadius: 999,
            padding: '1px 8px',
            fontSize: 11,
            fontWeight: saveFolder === f ? 700 : 500,
            background: saveFolder === f ? 'var(--xplore-accent, #38BDF8)' : 'transparent',
            color: saveFolder === f ? '#0F172A' : 'var(--xplore-text-secondary)',
            cursor: 'pointer',
          }}
        >
          {f}
        </button>
      ))}
    </div>
  </div>
);

export interface WriterCanvasProps {
  visualTheme: VisualTheme;
  companionName: string;
  paperMode: 'lined' | 'clean' | 'grid';
  docFont: 'sans' | 'serif' | 'mono';
  fontSize: number;
  inkColor: string;
  docBold: boolean;
  docItalic: boolean;
  docAlign: 'left' | 'center';
  isDragOver: boolean;
  onDragOverChange: (over: boolean) => void;
  onDropArt: (src: string, name: string) => void;
  title: string;
  onTitleChange: (next: string) => void;
  body: string;
  onBodyChange: (next: string) => void;
  bodyTextareaRef: React.RefObject<HTMLTextAreaElement>;
  sentences: string[];
  speakingSentenceIdx: number | null;
  marginSeed: MarginSeedCardData | null;
  marginExpanded: boolean;
  onToggleMarginExpanded: () => void;
  onDismissMarginSeed: () => void;
  onInsertWordBankChip: (word: string) => void;
  droppedImages: AttachedIllustration[];
  onRemoveDroppedImage: (index: number) => void;
}

export const WriterCanvas: React.FC<WriterCanvasProps> = ({
  visualTheme,
  companionName,
  paperMode,
  docFont,
  fontSize,
  inkColor,
  docBold,
  docItalic,
  docAlign,
  isDragOver,
  onDragOverChange,
  onDropArt,
  title,
  onTitleChange,
  body,
  onBodyChange,
  bodyTextareaRef,
  sentences,
  speakingSentenceIdx,
  marginSeed,
  marginExpanded,
  onToggleMarginExpanded,
  onDismissMarginSeed,
  onInsertWordBankChip,
  droppedImages,
  onRemoveDroppedImage,
}) => {
  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';
  const lineHeight = Math.round(fontSize * 1.72);

  const docFontFamily =
    docFont === 'serif'
      ? "Georgia, 'Times New Roman', serif"
      : docFont === 'mono'
        ? "var(--xplore-font-mono, 'JetBrains Mono', ui-monospace, monospace)"
        : 'inherit';

  const paperStyle: React.CSSProperties = (() => {
    const base: React.CSSProperties = {
      flex: 1,
      minHeight: 0,
      overflowY: 'auto',
      padding: isToybox ? '22px 26px 28px 50px' : '22px 26px 28px',
      color: isFieldcraft ? '#1C2420' : isMaker ? '#181B20' : isToybox ? '#0F172A' : '#18181B',
      outline: isDragOver ? '3px dashed var(--xplore-semantic-ok)' : 'none',
      outlineOffset: -6,
    };

    if (paperMode === 'clean') {
      return {
        ...base,
        backgroundColor: isFieldcraft ? '#FBF9F3' : '#FFFFFF',
        backgroundImage: 'none',
      };
    }

    if (paperMode === 'grid') {
      return {
        ...base,
        backgroundColor: isFieldcraft ? '#FBF9F3' : '#FFFFFF',
        backgroundImage: 'radial-gradient(circle, rgba(24, 27, 32, 0.24) 1px, transparent 1.25px)',
        backgroundSize: '16px 16px',
        backgroundPosition: '8px 8px',
      };
    }

    if (isToybox) {
      return {
        ...base,
        backgroundColor: '#FFFDF7',
        backgroundImage: [
          'linear-gradient(to right, transparent 0px, transparent 37px, rgba(244, 63, 94, 0.44) 37px, rgba(244, 63, 94, 0.44) 39px, transparent 39px)',
          `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeight - 1}px, rgba(56, 189, 248, 0.36) ${lineHeight - 1}px, rgba(56, 189, 248, 0.36) ${lineHeight}px)`,
        ].join(', '),
        backgroundPosition: '0 0, 0 22px',
      };
    }

    if (isFieldcraft) {
      return {
        ...base,
        backgroundColor: '#FBF9F3',
        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeight - 1}px, rgba(130, 122, 104, 0.24) ${lineHeight - 1}px, rgba(130, 122, 104, 0.24) ${lineHeight}px)`,
        backgroundPosition: '0 22px',
      };
    }

    if (isMaker) {
      return {
        ...base,
        backgroundColor: '#FFFFFF',
        backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeight - 1}px, rgba(100, 116, 139, 0.22) ${lineHeight - 1}px, rgba(100, 116, 139, 0.22) ${lineHeight}px)`,
        backgroundPosition: '0 22px',
      };
    }

    return {
      ...base,
      backgroundColor: '#FAF7F0',
      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0px, transparent ${lineHeight - 1}px, rgba(168, 152, 124, 0.24) ${lineHeight - 1}px, rgba(168, 152, 124, 0.24) ${lineHeight}px)`,
      backgroundPosition: '0 22px',
    };
  })();

  const spokenHighlightBg = isToybox
    ? 'rgba(254, 240, 138, 0.78)'
    : isFieldcraft
      ? 'rgba(200, 125, 32, 0.22)'
      : isMaker
        ? 'rgba(255, 90, 31, 0.18)'
        : 'rgba(245, 158, 11, 0.28)';

  const spokenSpeakerColor = isFieldcraft ? '#B45309' : isMaker ? '#FF5A1F' : isToybox ? '#EA580C' : '#D97706';

  return (
    <div
      className="xploreos-ivory-paper"
      data-paper-mode={isMaker ? paperMode : 'lined'}
      onDragOver={(e) => {
        e.preventDefault();
        onDragOverChange(true);
      }}
      onDragLeave={() => onDragOverChange(false)}
      onDrop={(e) => {
        e.preventDefault();
        onDragOverChange(false);
        const artUrl = e.dataTransfer.getData('text/xploreos-art-url');
        const artName = e.dataTransfer.getData('text/xploreos-art-name') || 'drawing.png';
        if (artUrl) {
          uiSfx.coinMintFanfare();
          onDropArt(resolveLoopbackUrl(artUrl), artName);
        }
      }}
      style={paperStyle}
    >
      {/* Story Title */}
      <input
        aria-label="Story Title"
        value={title}
        onChange={(e) => onTitleChange(e.target.value)}
        className="xploreos-story-input"
        style={{
          width: '100%',
          border: 'none',
          background: 'transparent',
          fontSize: Math.min(28, fontSize + 4),
          fontWeight: 800,
          letterSpacing: '0.02em',
          textAlign: docAlign,
          color: isFieldcraft ? '#1C2420' : isMaker ? '#181B20' : '#1E293B',
          outline: 'none',
          marginBottom: 14,
          fontFamily: docFontFamily,
        }}
      />

      {/* Flow container so dragged .PNG illustrations sit cleanly on the right like Mocks 16 & 19 */}
      <div style={{ display: 'flex', gap: 18, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          {speakingSentenceIdx !== null ? (
            <div style={{ fontSize, lineHeight: `${lineHeight}px`, color: inkColor, fontWeight: 500 }}>
              {sentences.map((sentence, idx) => {
                const active = idx === speakingSentenceIdx;
                return (
                  <span
                    key={idx}
                    data-highlighted={active ? 'true' : 'false'}
                    style={{
                      background: active ? spokenHighlightBg : 'transparent',
                      borderRadius: 6,
                      padding: active ? '2px 5px' : 0,
                      marginRight: 4,
                    }}
                  >
                    {sentence}
                    {active && (
                      <Volume2
                        size={15}
                        color={spokenSpeakerColor}
                        style={{ display: 'inline', verticalAlign: 'middle', marginLeft: 5 }}
                      />
                    )}
                  </span>
                );
              })}
            </div>
          ) : (
            <textarea
              ref={bodyTextareaRef}
              data-testid="story-writer-body"
              aria-label="Story Body"
              value={body}
              onChange={(e) => onBodyChange(e.target.value)}
              placeholder="Write your story here... Drag artwork from Finder — My Art right onto this page, or hold Right ⌘ to dictate!"
              className="xploreos-story-input"
              rows={9}
              style={{
                width: '100%',
                minHeight: 240,
                border: 'none',
                background: 'transparent',
                fontSize,
                lineHeight: `${lineHeight}px`,
                color: inkColor,
                fontWeight: docBold ? 700 : 500,
                fontStyle: docItalic ? 'italic' : 'normal',
                textAlign: docAlign,
                outline: 'none',
                resize: 'none',
                fontFamily: docFontFamily,
              }}
            />
          )}
        </div>

        <MarginSeedRail
          visualTheme={visualTheme}
          companionName={companionName}
          marginSeed={marginSeed}
          marginExpanded={marginExpanded}
          onToggleMarginExpanded={onToggleMarginExpanded}
          onDismissMarginSeed={onDismissMarginSeed}
          onInsertWordBankChip={onInsertWordBankChip}
          droppedImages={droppedImages}
          onRemoveDroppedImage={onRemoveDroppedImage}
        />
      </div>
    </div>
  );
};
