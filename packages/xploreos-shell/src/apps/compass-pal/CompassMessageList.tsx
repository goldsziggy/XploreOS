import React, { useEffect, useState } from 'react';
import type { GrokbotAttachment, GrokbotKidState, GrokbotMessage, VisualTheme } from '@xploreos/shared';
import { BookOpen, Square, Volume2 } from 'lucide-react';
import { XploreLogo } from '../../components/XploreLogo';
import { resolveLoopbackUrl } from '../../utils/api';
import { uiSfx } from '../../utils/sound-fx';
import { CompassAttachmentGallery } from './CompassAttachmentGallery';
import { splitSentences, type QaBlock } from './types';

function renderSanitizedSentence(sentence: string): React.ReactNode {
  const parts = sentence.split(/(\[link hidden by Parent\]|\[mcp:\s*[^\]]+\])/gi);
  if (parts.length === 1) return sentence;
  return parts.map((part, idx) => {
    if (/^\[link hidden by Parent\]$/i.test(part)) {
      return (
        <span
          key={idx}
          data-testid="cdr-hidden-link-pill"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            background: 'rgba(245, 158, 11, 0.16)',
            border: '1px solid var(--xplore-semantic-warn)',
            color: 'var(--xplore-semantic-warn)',
            borderRadius: 999,
            padding: '1px 8px',
            margin: '0 3px',
            fontSize: 12,
            fontWeight: 600,
          }}
        >
          link hidden by Parent
        </span>
      );
    }
    if (/^\[mcp:\s*[^\]]+\]$/i.test(part)) {
      return null;
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export interface CompassMessageListProps {
  visualTheme: VisualTheme;
  displayName: string;
  loading: boolean;
  qaBlocks: QaBlock[];
  starterPrompts: GrokbotKidState['starterPrompts'];
  isThinkingNow: boolean;
  isHourlyLimitReached: boolean;
  isNapping: boolean;
  readingMsgId: string | null;
  activeSentenceIdx: number | null;
  scrollEndRef: React.RefObject<HTMLDivElement>;
  onSendStarter: (prompt: string) => void;
  onReadMessage: (msg: GrokbotMessage) => void;
  onUseInStory: (msg: GrokbotMessage) => void;
  onOpenPdf?: (attachment: GrokbotAttachment) => void;
}

export const CompassMessageList: React.FC<CompassMessageListProps> = ({
  visualTheme,
  displayName,
  loading,
  qaBlocks,
  starterPrompts,
  isThinkingNow,
  isHourlyLimitReached,
  isNapping,
  readingMsgId,
  activeSentenceIdx,
  scrollEndRef,
  onSendStarter,
  onReadMessage,
  onUseInStory,
  onOpenPdf,
}) => {
  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';
  const isXplore = visualTheme === 'xplore';

  const [thinkingStep, setThinkingStep] = useState(0);
  useEffect(() => {
    if (!isThinkingNow) {
      setThinkingStep(0);
      return;
    }
    const id = window.setInterval(() => {
      setThinkingStep((s) => (s + 1) % 4);
    }, 3500);
    return () => window.clearInterval(id);
  }, [isThinkingNow]);

  const thinkingMessages = [
    `${displayName} is thinking…`,
    'Working out the clearest way to explain…',
    'Sketching a helpful idea for you…',
    'Almost ready with your answer…',
  ];

  const sentenceHighlightBg = isToybox
    ? 'rgba(254, 240, 138, 0.78)'
    : isFieldcraft
      ? 'rgba(200, 125, 32, 0.22)'
      : isMaker
        ? 'rgba(255, 90, 31, 0.18)'
        : 'rgba(245, 158, 11, 0.28)';

  const userBubbleStyle: React.CSSProperties = isToybox
    ? {
        margin: 0,
        padding: '10px 15px',
        borderRadius: '18px 18px 5px 18px',
        background: '#FEF08A',
        border: '2px solid #1E293B',
        boxShadow: '2px 2px 0 #1E293B',
        fontSize: 15,
        fontWeight: 600,
        lineHeight: 1.45,
        color: '#0F172A',
        wordBreak: 'break-word',
      }
    : isFieldcraft
      ? {
          margin: 0,
          padding: '10px 15px',
          borderRadius: '18px 18px 5px 18px',
          background: '#E8DFC8',
          border: '1px solid rgba(124, 74, 18, 0.22)',
          fontSize: 15,
          fontWeight: 500,
          lineHeight: 1.45,
          color: '#1C2420',
          wordBreak: 'break-word',
        }
      : isMaker
        ? {
            margin: 0,
            padding: '10px 15px',
            borderRadius: '18px 18px 5px 18px',
            background: '#EFF6FF',
            border: '1px solid #BFDBFE',
            fontSize: 15,
            fontWeight: 500,
            lineHeight: 1.45,
            color: '#181B20',
            wordBreak: 'break-word',
          }
        : {
            margin: 0,
            padding: '10px 15px',
            borderRadius: '18px 18px 5px 18px',
            background: isXplore ? 'rgba(28, 42, 64, 0.68)' : '#1E293B',
            border: isXplore ? '1px solid rgba(56, 189, 248, 0.34)' : '1px solid rgba(56, 189, 248, 0.26)',
            fontSize: 15,
            fontWeight: 500,
            lineHeight: 1.45,
            color: '#F8FAFC',
            wordBreak: 'break-word',
          };

  return (
    <section
      data-testid="grokbot-chat-canvas"
      aria-label={`Ask ${displayName}`}
      style={{
        flex: 1,
        minHeight: 110,
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        paddingTop: 4,
        paddingBottom: 6,
        paddingRight: 6,
      }}
    >
      {loading ? (
        <div style={{ margin: 'auto', color: 'var(--xplore-text-muted)', fontSize: 14 }}>Connecting to {displayName}...</div>
      ) : qaBlocks.length === 0 ? (
        <div
          data-testid="grokbot-welcome-empty"
          style={{
            margin: 'auto',
            textAlign: 'center',
            maxWidth: 480,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <XploreLogo variant="compass" visualTheme={visualTheme} size={52} alt={displayName} />
          <strong style={{ fontSize: 18, color: 'var(--xplore-text-primary)' }}>
            Start a new chat with {displayName}
          </strong>
          <span style={{ fontSize: 13.5, color: 'var(--xplore-text-muted)', lineHeight: 1.5 }}>
            Pick a topic below, type a question, or hold the mic button to talk!
          </span>
          {starterPrompts.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: 8,
                marginTop: 4,
              }}
            >
              {starterPrompts.slice(0, 4).map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  data-testid={`grokbot-starter-${sp.id}`}
                  className="xploreos-reply-chip"
                  disabled={isThinkingNow || isHourlyLimitReached || isNapping}
                  onClick={() => {
                    uiSfx.clickThunk();
                    onSendStarter(sp.prompt);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12.5,
                    padding: '6px 12px',
                  }}
                >
                  <span>{sp.emoji}</span>
                  <span>{sp.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        qaBlocks.map((block, blockIdx) => {
          const answer = block.answer;
          const sentences = answer ? splitSentences(answer.textSanitized) : [];
          const isReadingThis = Boolean(answer && readingMsgId === answer.id);

          return (
            <div
              key={block.question?.id ?? answer?.id ?? blockIdx}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
              }}
            >
              {block.question && (
                <div
                  data-testid="grokbot-msg-kid"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-end',
                    gap: 6,
                  }}
                >
                  <div style={{ maxWidth: '80%' }}>
                    <p style={userBubbleStyle}>{block.question.textSanitized}</p>
                  </div>
                  {block.question.attachments.length > 0 && (
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {block.question.attachments.map((att, i) => (
                        <img
                          key={i}
                          src={resolveLoopbackUrl(att.localUrl)}
                          alt={att.filename}
                          height={76}
                          decoding="async"
                          style={{
                            height: 76,
                            borderRadius: 10,
                            border: '1px solid var(--xplore-border-hairline)',
                            objectFit: 'cover',
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {answer && (
                <div
                  data-testid="grokbot-msg-bot"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    maxWidth: '90%',
                  }}
                >
                  <div style={{ flexShrink: 0, marginTop: 2 }}>
                    <XploreLogo variant="compass" visualTheme={visualTheme} size={24} alt="" />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontSize: 15,
                        lineHeight: 1.6,
                        color: 'var(--xplore-text-primary)',
                        fontWeight: isToybox ? 500 : 400,
                        wordBreak: 'break-word',
                      }}
                    >
                      {sentences.length > 0
                        ? sentences.map((sentence, sIdx) => {
                            const highlighted = isReadingThis && activeSentenceIdx === sIdx;
                            return (
                              <span
                                key={sIdx}
                                data-highlighted={highlighted ? 'true' : 'false'}
                                style={{
                                  background: highlighted ? sentenceHighlightBg : 'transparent',
                                  borderRadius: 5,
                                  padding: highlighted ? '1px 4px' : 0,
                                  marginRight: 4,
                                }}
                              >
                                {renderSanitizedSentence(sentence)}
                              </span>
                            );
                          })
                        : renderSanitizedSentence(answer.textSanitized)}
                    </div>

                    {answer.attachments && answer.attachments.length > 0 && (
                      <CompassAttachmentGallery
                        attachments={answer.attachments}
                        visualTheme={visualTheme}
                        onOpenPdf={onOpenPdf}
                        onQuickPrompt={onSendStarter}
                        busy={isThinkingNow || isHourlyLimitReached || isNapping}
                      />
                    )}

                    {answer.status !== 'streaming' && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          data-testid="grokbot-read-btn"
                          className="xploreos-pill-btn"
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          onClick={() => onReadMessage(answer)}
                        >
                          {isReadingThis ? <Square size={12} /> : <Volume2 size={13} />}
                          {isReadingThis ? 'Stop' : 'Read Aloud'}
                        </button>
                        <button
                          type="button"
                          data-testid="grokbot-use-story-btn"
                          className="xploreos-pill-btn"
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          onClick={() => onUseInStory(answer)}
                        >
                          <BookOpen size={13} />
                          Send to Story Writer
                        </button>
                        {answer.coinsAwarded > 0 && (
                          <span
                            data-testid="grokbot-coins-badge"
                            style={{
                              fontSize: 11.5,
                              fontWeight: 600,
                              color: 'var(--xplore-semantic-ok)',
                              background: 'rgba(16, 185, 129, 0.14)',
                              border: '1px solid var(--xplore-semantic-ok)',
                              borderRadius: 999,
                              padding: '2px 9px',
                            }}
                          >
                            +{answer.coinsAwarded} Coins
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}

      {isThinkingNow && (
        <div
          data-testid="grokbot-thinking-indicator"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '6px 2px',
          }}
        >
          <XploreLogo variant="compass" visualTheme={visualTheme} size={24} alt="" />
          <span style={{ fontSize: 13.5, color: 'var(--xplore-text-muted)' }}>
            {thinkingMessages[thinkingStep]}
          </span>
        </div>
      )}
      <div ref={scrollEndRef} />
    </section>
  );
};
