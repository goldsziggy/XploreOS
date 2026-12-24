import React from 'react';
import type { DeskFileEntry, VisualTheme } from '@xploreos/shared';
import { ImagePlus, Mic, Send, Square, Stamp, X } from 'lucide-react';
import { resolveLoopbackUrl } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';
import { getCompassComposerStyles } from './types';

const TOYBOX_CHIP_BG = ['#7DD3FC', '#FDA4AF', '#86EFAC'] as const;

export interface CompassComposerProps {
  visualTheme: VisualTheme;
  displayName: string;
  inputRef: React.RefObject<HTMLInputElement>;
  suggestedReplies: string[];
  isNapping: boolean;
  isThinkingNow: boolean;
  isHourlyLimitReached: boolean;
  maxMessagesPerHour: number;
  selectedArt: DeskFileEntry | null;
  onClearSelectedArt: () => void;
  composerHint: string | null;
  showArtPicker: boolean;
  onToggleArtPicker: () => void;
  onCloseArtPicker: () => void;
  artFiles: DeskFileEntry[];
  onPickArt: (art: DeskFileEntry) => void;
  draftText: string;
  onDraftChange: (val: string) => void;
  listeningActive: boolean;
  isTalking: boolean;
  talkStartedAtRef: React.MutableRefObject<number>;
  onStartHoldToTalk: () => void;
  onStopHoldToTalk: () => void;
  onSend: (overrideText?: string) => void;
  onInterrupt: () => void;
}

export const CompassComposer: React.FC<CompassComposerProps> = ({
  visualTheme,
  displayName,
  inputRef,
  suggestedReplies,
  isNapping,
  isThinkingNow,
  isHourlyLimitReached,
  maxMessagesPerHour,
  selectedArt,
  onClearSelectedArt,
  composerHint,
  showArtPicker,
  onToggleArtPicker,
  onCloseArtPicker,
  artFiles,
  onPickArt,
  draftText,
  onDraftChange,
  listeningActive,
  isTalking,
  talkStartedAtRef,
  onStartHoldToTalk,
  onStopHoldToTalk,
  onSend,
  onInterrupt,
}) => {
  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';
  const canSendNow = Boolean(draftText.trim() || selectedArt);
  const { composerShellStyle, micButtonStyle, sendButtonStyle } = getCompassComposerStyles(visualTheme, {
    listeningActive,
    isThinkingNow,
    canSendNow,
  });

  return (
    <>
      {/* Theme-Matched Follow-Up Chips (Mocks 14, 18, 19, 20) */}
      {suggestedReplies.length > 0 && !isNapping && (
        <div
          data-testid="grokbot-suggested-replies"
          aria-label="Follow-up questions"
          style={{
            display: 'flex',
            gap: 8,
            overflowX: 'auto',
            paddingBottom: isToybox || isMaker ? 4 : 2,
            flexShrink: 0,
          }}
        >
          {suggestedReplies.map((chip, idx) => {
            const chipThemeStyle: React.CSSProperties | undefined = isToybox
              ? {
                  background: TOYBOX_CHIP_BG[idx % TOYBOX_CHIP_BG.length],
                  color: '#0F172A',
                  border: '2px solid #1E293B',
                  boxShadow: '2px 2px 0 #1E293B',
                  borderRadius: 12,
                  fontWeight: 700,
                }
              : isFieldcraft
                ? {
                    background: '#EBE5D7',
                    color: '#1C2420',
                    border: '1px solid rgba(28, 42, 36, 0.22)',
                    borderRadius: 9,
                    fontWeight: 500,
                  }
                : isMaker
                  ? {
                      background: '#FFFFFF',
                      color: '#1D4ED8',
                      border: '1px solid #C4C9D2',
                      boxShadow: '0 2px 0 #C4C9D2',
                      borderRadius: 10,
                      fontWeight: 500,
                    }
                  : undefined;

            return (
              <button
                key={`${chip}-${idx}`}
                type="button"
                data-testid={`grokbot-reply-chip-${idx}`}
                className="xploreos-reply-chip"
                style={chipThemeStyle}
                disabled={isThinkingNow || isHourlyLimitReached}
                onMouseEnter={() => uiSfx.hoverPop()}
                onClick={() => {
                  uiSfx.clickThunk();
                  onSend(chip);
                }}
              >
                {chip}
              </button>
            );
          })}
        </div>
      )}

      {/* Optional Selected Art Chip / Hint */}
      {(selectedArt || composerHint || isHourlyLimitReached) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flexShrink: 0 }}>
          {selectedArt && (
            <span
              data-testid="grokbot-selected-art-chip"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '3px 9px',
                borderRadius: 8,
                background: 'var(--xplore-surface-tile)',
                border: '1px solid var(--xplore-accent-cyan)',
                fontSize: 12,
                color: 'var(--xplore-text-primary)',
              }}
            >
              {selectedArt.name}
              <button
                type="button"
                aria-label="Remove art"
                onClick={onClearSelectedArt}
                style={{ border: 'none', background: 'transparent', color: 'var(--xplore-text-muted)', cursor: 'pointer', padding: 0 }}
              >
                <X size={12} />
              </button>
            </span>
          )}
          {composerHint && (
            <span data-testid="grokbot-composer-hint" style={{ fontSize: 12, color: 'var(--xplore-text-muted)' }}>
              {composerHint}
            </span>
          )}
          {isHourlyLimitReached && (
            <span data-testid="grokbot-hourly-limit-notice" style={{ fontSize: 12.5, color: 'var(--xplore-semantic-warn)' }}>
              {displayName} answered {maxMessagesPerHour} questions this hour — recharging soon.
            </span>
          )}
        </div>
      )}

      {/* Art Picker Popover */}
      {showArtPicker && (
        <div
          data-testid="grokbot-art-picker"
          className="xploreos-save-sheet"
          style={{
            position: 'absolute',
            bottom: 72,
            left: 24,
            right: 24,
            background: 'var(--xplore-surface-elevated)',
            color: 'var(--xplore-text-primary)',
            border: '1px solid var(--xplore-border-strong)',
            borderRadius: 14,
            padding: 12,
            boxShadow: isToybox ? '4px 4px 0 #1E293B' : '0 18px 42px rgba(0, 0, 0, 0.35)',
            zIndex: 25,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 600 }}>Share a drawing from My Art</span>
            <button type="button" className="xploreos-menu-item" onClick={onCloseArtPicker}>
              <X size={14} />
            </button>
          </div>
          {artFiles.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--xplore-text-muted)' }}>No drawings in My Art yet.</div>
          ) : (
            <div style={{ display: 'flex', gap: 10, overflowX: 'auto' }}>
              {artFiles.map((art) => (
                <button
                  key={art.name}
                  type="button"
                  data-testid={`grokbot-art-option-${art.name}`}
                  className="xploreos-finder-card"
                  style={{ minWidth: 92, padding: 6 }}
                  onClick={() => {
                    uiSfx.clickThunk();
                    onPickArt(art);
                  }}
                >
                  <img
                    src={resolveLoopbackUrl(art.previewImageUrl)}
                    alt={art.name}
                    width={76}
                    height={54}
                    decoding="async"
                    style={{ width: 76, height: 54, borderRadius: 7, objectFit: 'cover' }}
                  />
                  <span style={{ fontSize: 11 }}>{art.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Full-Width Modern Chat Composer Bar with Compact Hold-to-Talk Mic Button */}
      <div style={{ width: '100%', flexShrink: 0 }}>
        <div
          data-testid="grokbot-composer"
          className="xploreos-chat-composer"
          style={composerShellStyle}
        >
          <button
            type="button"
            data-testid="grokbot-add-art-btn"
            className="xploreos-chat-icon-btn"
            aria-label="Attach art"
            title="Share a drawing from My Art"
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onClick={() => {
              uiSfx.clickThunk();
              onToggleArtPicker();
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              border: 'none',
              background: 'transparent',
              color: 'var(--xplore-text-muted)',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <ImagePlus size={17} />
          </button>

          <button
            type="button"
            data-testid="grokbot-svg-stamp-btn"
            data-mcp-callout="compass-svg-stamp"
            className="xploreos-chat-icon-btn"
            aria-label="Create custom SVG stamp"
            title="Ask Compass to draw a custom SVG coloring stamp into My Art"
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onClick={() => {
              uiSfx.clickThunk();
              onSend('Draw me a custom black-and-white SVG stamp for my story!');
            }}
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              border: 'none',
              background: 'transparent',
              color: 'var(--xplore-accent-cyan, var(--xplore-text-muted))',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Stamp size={16} />
          </button>

          <input
            ref={inputRef}
            data-testid="grokbot-input"
            type="text"
            value={draftText}
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                uiSfx.clickThunk();
                onSend();
              }
            }}
            placeholder={`Message ${displayName}...`}
            className="xploreos-story-input"
            style={{
              flex: 1,
              minWidth: 0,
              width: '100%',
              border: 'none',
              background: 'transparent',
              color: 'var(--xplore-text-primary)',
              fontSize: 15,
              lineHeight: 1.4,
              padding: '4px 4px',
              outline: 'none',
              fontFamily: 'inherit',
            }}
          />

          <button
            type="button"
            data-testid="grokbot-mic-btn"
            data-mcp-callout="voice-right-cmd"
            className={`xploreos-chat-icon-btn ${listeningActive ? 'listening' : ''}`}
            aria-label={listeningActive ? 'Stop talking' : 'Hold to talk'}
            disabled={isNapping || isHourlyLimitReached || isThinkingNow}
            onPointerDown={(e) => {
              e.preventDefault();
              if (isTalking) {
                onStopHoldToTalk();
              } else {
                onStartHoldToTalk();
              }
            }}
            onPointerUp={() => {
              if (isTalking && Date.now() - talkStartedAtRef.current > 280) {
                onStopHoldToTalk();
              }
            }}
            onPointerCancel={() => {
              if (isTalking) onStopHoldToTalk();
            }}
            style={micButtonStyle}
            title="Hold to talk (or hold Right ⌘)"
          >
            {listeningActive ? (
              <>
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: isMaker ? '#FF5A1F' : '#10B981',
                    flexShrink: 0,
                  }}
                />
                <Mic size={15} />
                <span>Listening...</span>
              </>
            ) : (
              <Mic size={17} />
            )}
          </button>

          {isThinkingNow ? (
            <button
              type="button"
              data-testid="grokbot-stop-btn"
              aria-label="Stop response"
              title="Stop response"
              onClick={onInterrupt}
              style={sendButtonStyle}
            >
              <Square size={13} fill="currentColor" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="grokbot-send-btn"
              aria-label="Send message"
              title="Send message"
              disabled={isNapping || isHourlyLimitReached || !canSendNow}
              onClick={() => {
                uiSfx.clickThunk();
                onSend();
              }}
              style={sendButtonStyle}
            >
              <Send size={15} />
            </button>
          )}
        </div>
      </div>
    </>
  );
};
