import React, { useState } from 'react';
import type { GrokbotAttachment, VisualTheme } from '@xploreos/shared';
import { ExternalLink, FileText, FolderCheck, Maximize2, Minimize2, Sparkles } from 'lucide-react';
import { resolveLoopbackUrl } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';

export interface CompassAttachmentGalleryProps {
  attachments: GrokbotAttachment[];
  visualTheme: VisualTheme;
  onOpenPdf?: (attachment: GrokbotAttachment) => void;
  onQuickPrompt?: (prompt: string) => void;
  busy?: boolean;
}

function pdfKindLabel(kind?: GrokbotAttachment['kind']): string {
  if (kind === 'practice_pdf') return 'Fillable Practice PDF';
  if (kind === 'coloring_pdf') return 'Coloring Sheet PDF';
  return 'Visual Guide PDF';
}

export const CompassAttachmentGallery: React.FC<CompassAttachmentGalleryProps> = ({
  attachments,
  visualTheme,
  onOpenPdf,
  onQuickPrompt,
  busy = false,
}) => {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const isToybox = visualTheme === 'toybox';
  const hasPdfAttachment = attachments.some((a) => a.type === 'pdf');

  if (!attachments || attachments.length === 0) return null;

  return (
    <div
      data-testid="grokbot-bot-attachments"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        alignItems: 'flex-start',
        width: '100%',
      }}
    >
      {attachments.map((att, idx) => {
        const key = `${att.filename}-${idx}`;

        if (att.type === 'pdf') {
          const previewSrc = att.previewUrl ? resolveLoopbackUrl(att.previewUrl) : null;
          const badge = pdfKindLabel(att.kind);
          const isPractice = att.kind === 'practice_pdf';

          return (
            <div
              key={key}
              data-testid="compass-pdf-card"
              style={{
                display: 'flex',
                alignItems: 'stretch',
                gap: 12,
                padding: 10,
                borderRadius: 14,
                background: 'var(--xplore-surface-tile)',
                border: isToybox ? '2px solid #1E293B' : '1px solid var(--xplore-border-strong)',
                boxShadow: isToybox ? '2px 2px 0 #1E293B' : 'none',
                maxWidth: 480,
                width: '100%',
              }}
            >
              {previewSrc ? (
                <img
                  src={previewSrc}
                  alt={att.caption || att.filename}
                  decoding="async"
                  draggable={false}
                  style={{
                    width: 84,
                    height: 108,
                    borderRadius: 8,
                    objectFit: 'cover',
                    border: '1px solid #DFD6BE',
                    background: '#FAF7F0',
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 84,
                    height: 108,
                    borderRadius: 8,
                    background: '#FAF7F0',
                    border: '1px solid #DFD6BE',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#1D4ED8',
                    flexShrink: 0,
                  }}
                >
                  <FileText size={28} />
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 6,
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      alignSelf: 'flex-start',
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '0.02em',
                      color: isPractice ? '#047857' : '#1D4ED8',
                      background: isPractice ? 'rgba(16, 185, 129, 0.14)' : 'rgba(29, 78, 216, 0.12)',
                      border: isPractice ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(29, 78, 216, 0.3)',
                      borderRadius: 999,
                      padding: '2px 8px',
                    }}
                  >
                    <Sparkles size={11} />
                    {badge}
                  </span>
                  <strong
                    style={{
                      fontSize: 13.5,
                      color: 'var(--xplore-text-primary)',
                      lineHeight: 1.3,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                    }}
                  >
                    {att.caption || att.filename}
                  </strong>
                  <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)' }}>
                    {att.pageCount ? `${att.pageCount} page${att.pageCount === 1 ? '' : 's'}` : 'Printable PDF'}
                    {att.deskPath ? ` · Saved in ${att.deskPath.split('/').slice(0, 2).join('/')}` : ''}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {onOpenPdf && (
                    <button
                      type="button"
                      data-testid="compass-open-pdf-btn"
                      className="xploreos-pill-btn"
                      onClick={() => {
                        uiSfx.clickThunk();
                        onOpenPdf(att);
                      }}
                      style={{
                        padding: '5px 11px',
                        fontSize: 12,
                        fontWeight: 600,
                        background: isToybox ? '#0284C7' : 'rgba(56, 189, 248, 0.16)',
                        color: isToybox ? '#FFFFFF' : 'var(--xplore-text-primary)',
                        border: isToybox ? '1.5px solid #1E293B' : '1px solid rgba(56, 189, 248, 0.45)',
                      }}
                    >
                      <ExternalLink size={12} />
                      {isPractice ? 'Open & Fill in Preview' : 'Open in Preview'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        }

        if (att.type !== 'image') return null;

        const src = resolveLoopbackUrl(att.localUrl);
        const isSvgStamp =
          /\.svg(\?|$)/i.test(att.filename) ||
          src.startsWith('data:image/svg+xml') ||
          /\.svg(\?|$)/i.test(src);
        const isDiagramOrArt =
          att.kind === 'diagram' || att.kind === 'illustration' || (!isSvgStamp && att.localUrl.includes('/media/grokbot/'));
        const isExpanded = expandedKey === key;

        if (isSvgStamp) {
          return (
            <figure
              key={key}
              data-testid="compass-stamp-card"
              style={{
                margin: 0,
                padding: 8,
                borderRadius: 12,
                background: 'var(--xplore-surface-tile)',
                border: isToybox ? '2px solid #1E293B' : '1px solid var(--xplore-border-strong)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 5,
                maxWidth: 164,
              }}
            >
              <img
                src={src}
                alt={att.caption || att.filename}
                decoding="async"
                draggable={false}
                style={{ width: 96, height: 96, borderRadius: 8, objectFit: 'contain', display: 'block' }}
              />
              {(att.caption || att.filename) && (
                <figcaption
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--xplore-text-muted)',
                    textAlign: 'center',
                    maxWidth: 144,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {att.caption || att.filename}
                </figcaption>
              )}
            </figure>
          );
        }

        return (
          <figure
            key={key}
            data-testid={isDiagramOrArt ? 'compass-visual-card' : 'compass-stamp-card'}
            style={{
              margin: 0,
              padding: 8,
              borderRadius: 14,
              background: '#FAF7F0',
              border: isToybox ? '2px solid #1E293B' : '1px solid #DFD6BE',
              boxShadow: isToybox ? '2px 2px 0 #1E293B' : 'none',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              width: '100%',
              maxWidth: isExpanded ? '100%' : 480,
            }}
          >
            <img
              src={src}
              alt={att.caption || att.filename}
              decoding="async"
              draggable={false}
              onClick={() => setExpandedKey(isExpanded ? null : key)}
              style={{
                width: '100%',
                height: 'auto',
                maxHeight: isExpanded ? 540 : 320,
                borderRadius: 8,
                objectFit: 'contain',
                display: 'block',
                cursor: 'pointer',
              }}
            />
            <figcaption
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '0 4px',
              }}
            >
              <span
                style={{
                  fontSize: 11.5,
                  fontWeight: 600,
                  color: '#52525B',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {att.caption || att.filename}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                {att.deskPath && (
                  <span
                    title={`Saved to ${att.deskPath}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 3,
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: '#047857',
                      background: 'rgba(16, 185, 129, 0.12)',
                      borderRadius: 999,
                      padding: '1px 7px',
                    }}
                  >
                    <FolderCheck size={11} />
                    Saved in My Art
                  </span>
                )}
                {onQuickPrompt && isDiagramOrArt && !hasPdfAttachment && (
                  <button
                    type="button"
                    data-testid="compass-visual-make-pdf-btn"
                    disabled={busy}
                    onClick={() => {
                      uiSfx.clickThunk();
                      const label = att.caption || 'this visual';
                      onQuickPrompt(
                        att.kind === 'illustration'
                          ? `Make a printable coloring sheet PDF of ${label}!`
                          : `Make a 1-page printable study guide PDF for ${label}!`
                      );
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 999,
                      border: '1px solid #BFDBFE',
                      background: '#EFF6FF',
                      color: '#1D4ED8',
                      cursor: busy ? 'default' : 'pointer',
                    }}
                  >
                    <FileText size={11} />
                    Make PDF
                  </button>
                )}
                <button
                  type="button"
                  aria-label={isExpanded ? 'Shrink visual' : 'Enlarge visual'}
                  title={isExpanded ? 'Shrink visual' : 'Enlarge visual'}
                  onClick={() => {
                    uiSfx.clickThunk();
                    setExpandedKey(isExpanded ? null : key);
                  }}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    border: '1px solid #DFD6BE',
                    background: '#F3EDE0',
                    color: '#18181B',
                    display: 'grid',
                    placeItems: 'center',
                    cursor: 'pointer',
                  }}
                >
                  {isExpanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                </button>
              </div>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
};
