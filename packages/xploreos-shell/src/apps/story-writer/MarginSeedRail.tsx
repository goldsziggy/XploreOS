import React from 'react';
import type { CanvasMcpCommand, VisualTheme } from '@xploreos/shared';
import { ChevronDown, ChevronUp, Volume2, X } from 'lucide-react';
import { XploreLogo } from '../../components/XploreLogo';
import { speakText } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';

export interface AttachedIllustration {
  src: string;
  name: string;
}

export interface MarginSeedCardData {
  commandId: string;
  question: string;
  wordBank: string[];
  displayTag?: string;
}

export const FALLBACK_WORD_BANK = ['suddenly', 'whispered', 'glowing'];

export function extractMarginSeed(cmd: CanvasMcpCommand): MarginSeedCardData {
  const args = cmd.args && typeof cmd.args === 'object' ? cmd.args : {};
  const questionCandidate =
    [args.promptQuestion, args.question, args.curiosityQuestion, args.prompt, args.seed, args.note, cmd.spokenHint].find(
      (v) => typeof v === 'string' && v.trim().length > 0
    ) as string | undefined;
  const rawBank =
    args.wordBank ?? args.spellingBank ?? args.spellingWords ?? args.helperWords ?? args.words;
  let words: string[] = [];
  if (Array.isArray(rawBank)) {
    words = rawBank.map((w) => String(w).trim()).filter(Boolean);
  } else if (typeof rawBank === 'string') {
    words = rawBank
      .split(/[,;\n]+/)
      .map((w) => w.trim())
      .filter(Boolean);
  }
  const normalizedBank = (words.length > 0 ? words : FALLBACK_WORD_BANK).slice(0, 6);
  return {
    commandId: cmd.commandId,
    question: questionCandidate?.trim() || 'What surprising sight or sound happens next in your story?',
    wordBank: normalizedBank.slice(0, 3),
    displayTag: cmd.displayTag,
  };
}

export interface MarginSeedRailProps {
  visualTheme: VisualTheme;
  companionName: string;
  marginSeed: MarginSeedCardData | null;
  marginExpanded: boolean;
  onToggleMarginExpanded: () => void;
  onDismissMarginSeed: () => void;
  onInsertWordBankChip: (word: string) => void;
  droppedImages: AttachedIllustration[];
  onRemoveDroppedImage: (index: number) => void;
}

export const MarginSeedRail: React.FC<MarginSeedRailProps> = ({
  visualTheme,
  companionName,
  marginSeed,
  marginExpanded,
  onToggleMarginExpanded,
  onDismissMarginSeed,
  onInsertWordBankChip,
  droppedImages,
  onRemoveDroppedImage,
}) => {
  if (!marginSeed && droppedImages.length === 0) return null;

  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width: marginSeed ? 210 : 172, flexShrink: 0 }}>
      {marginSeed && (
        <aside
          data-testid="writer-margin-seed-card"
          aria-label={`${companionName} Margin Seed`}
          style={{
            background: isToybox ? '#FEF9C3' : isFieldcraft ? '#F3ECDC' : isMaker ? '#F4F6FA' : '#FFFBEB',
            color: '#18181B',
            border: isToybox ? '2px solid #1E293B' : '1px solid rgba(217, 119, 6, 0.45)',
            borderRadius: 12,
            padding: '10px 11px',
            boxShadow: isToybox ? '3px 3px 0 #1E293B' : '0 4px 12px rgba(24, 24, 27, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, color: '#0F172A' }}>
              <XploreLogo variant="compass" size={18} alt="" />
              <span>{companionName}&apos;s Seed</span>
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <button
                type="button"
                data-testid="writer-margin-seed-toggle"
                aria-expanded={marginExpanded}
                aria-label={marginExpanded ? 'Collapse margin seed' : 'Expand margin seed'}
                onClick={() => {
                  uiSfx.clickThunk();
                  onToggleMarginExpanded();
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#52525B',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {marginExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
              <button
                type="button"
                aria-label="Dismiss margin seed"
                onClick={onDismissMarginSeed}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#52525B',
                  cursor: 'pointer',
                  padding: 2,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <X size={13} />
              </button>
            </div>
          </div>

          {marginExpanded && (
            <>
              <p
                data-testid="writer-margin-seed-question"
                style={{
                  margin: 0,
                  fontSize: 12.5,
                  lineHeight: 1.42,
                  fontWeight: 600,
                  color: '#1E293B',
                }}
              >
                {marginSeed.question}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: '#64748B',
                  }}
                >
                  Spelling Helper Bank
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {marginSeed.wordBank.map((word, idx) => (
                    <button
                      key={`${word}-${idx}`}
                      type="button"
                      data-testid={`writer-word-bank-chip-${idx}`}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => onInsertWordBankChip(word)}
                      style={{
                        padding: '4px 9px',
                        borderRadius: 999,
                        border: isToybox ? '1.5px solid #1E293B' : '1px solid #D97706',
                        background: '#FFFFFF',
                        color: '#0F172A',
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: 'pointer',
                        boxShadow: isToybox ? '1.5px 1.5px 0 #1E293B' : 'none',
                      }}
                      title={`Insert "${word}" into your story`}
                    >
                      + {word}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <button
                  type="button"
                  onClick={() => {
                    uiSfx.clickThunk();
                    void speakText(marginSeed.question);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '3px 7px',
                    borderRadius: 7,
                    border: '1px solid rgba(15, 23, 42, 0.16)',
                    background: '#FFFFFF',
                    color: '#334155',
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  <Volume2 size={12} /> Hear Question
                </button>
                {marginSeed.displayTag && (
                  <code
                    style={{
                      fontSize: 9.5,
                      fontFamily: 'var(--xplore-font-mono)',
                      color: '#9A5B0B',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: 96,
                    }}
                    title={marginSeed.displayTag}
                  >
                    {marginSeed.displayTag}
                  </code>
                )}
              </div>
            </>
          )}
        </aside>
      )}

      {droppedImages.map((img, idx) => (
        <figure
          key={`${img.name}-${idx}`}
          style={{
            margin: 0,
            position: 'relative',
            background: '#FFFFFF',
            border: isToybox ? '2px solid #1E293B' : '1px solid rgba(24, 24, 27, 0.14)',
            borderRadius: 12,
            padding: 6,
            boxShadow: isToybox ? '3px 3px 0 #1E293B' : '0 6px 16px rgba(24, 24, 27, 0.08)',
          }}
        >
          <img
            src={img.src}
            alt={img.name}
            width={160}
            height={146}
            decoding="async"
            style={{ width: '100%', height: 146, objectFit: 'cover', borderRadius: 8, display: 'block' }}
          />
          <figcaption
            style={{
              marginTop: 5,
              fontSize: 11.5,
              color: '#52525B',
              textAlign: 'center',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {img.name}
          </figcaption>
          <button
            type="button"
            aria-label="Remove illustration"
            onClick={() => onRemoveDroppedImage(idx)}
            style={{
              position: 'absolute',
              top: -7,
              right: -7,
              width: 22,
              height: 22,
              borderRadius: '50%',
              border: '1.5px solid #FAF7F0',
              background: '#18181B',
              color: '#F3F4F6',
              display: 'grid',
              placeItems: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={11} />
          </button>
        </figure>
      ))}
    </div>
  );
};
