import React from 'react';
import { DEFAULT_VISUAL_THEME } from '@xploreos/shared';
import { PanelLeft, Plus } from 'lucide-react';
import { XploreLogo } from '../components/XploreLogo';
import { useCapabilities } from '../context/TransportContext';
import { uiSfx } from '../utils/sound-fx';
import type { CompassPalProps, GrokbotPalProps, GrokbotStreamUpdate } from './compass-pal/types';
import { useCompassChat } from './compass-pal/useCompassChat';
import { CompassThreadSidebar } from './compass-pal/CompassThreadSidebar';
import { CompassMessageList } from './compass-pal/CompassMessageList';
import { CompassComposer } from './compass-pal/CompassComposer';

export type { CompassPalProps, GrokbotPalProps, GrokbotStreamUpdate };

export const GrokbotPal: React.FC<GrokbotPalProps> = React.memo(({
  visualTheme = DEFAULT_VISUAL_THEME,
  displayNameOverride,
  refreshNonce,
  artRefreshNonce = 0,
  streamUpdate = null,
  dictation,
  onDictationTranscript,
  onBuddyInfoChange,
  onCoinsUpdated,
  onSendToStoryWriter,
  onOpenPdf,
  onNotify,
}) => {
  const capabilities = useCapabilities();
  const chat = useCompassChat({
    displayNameOverride,
    refreshNonce,
    artRefreshNonce,
    streamUpdate,
    dictation,
    onDictationTranscript,
    onBuddyInfoChange,
    onCoinsUpdated,
    onSendToStoryWriter,
    onNotify,
  });

  const isDarkTheme = visualTheme === 'obsidian' || visualTheme === 'xplore';

  return (
    <div
      data-testid="grokbot-pal"
      data-visual-theme={visualTheme}
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'row',
        background: visualTheme === 'xplore' ? 'transparent' : 'var(--xplore-surface-window)',
        color: 'var(--xplore-text-primary)',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {chat.showThreadsSidebar && (
        <CompassThreadSidebar
          visualTheme={visualTheme}
          threads={chat.threads}
          activeThreadId={chat.activeThreadId}
          threadBusy={chat.threadBusy}
          isThinkingNow={chat.isThinkingNow}
          isNapping={chat.isNapping}
          onCreateThread={() => void chat.handleCreateThread()}
          onSelectThread={(id) => void chat.handleSelectThread(id)}
          onDeleteThread={(id) => void chat.handleDeleteThread(id)}
        />
      )}

      {/* Main Active Chat Pane */}
      <div
        style={{
          flex: 1,
          minWidth: 0,
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          padding: '14px 20px 16px',
          gap: 12,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Compact Chat App Header */}
        <div
          data-testid="grokbot-mood-halo"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexShrink: 0,
            paddingBottom: 10,
            borderBottom: '1px solid var(--xplore-border-hairline)',
            opacity: chat.isThinkingNow ? 0.9 : 1,
            transition: 'opacity 180ms ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <button
              type="button"
              data-testid="grokbot-toggle-sidebar-btn"
              aria-label={chat.showThreadsSidebar ? 'Hide chat list' : 'Show chat list'}
              title={chat.showThreadsSidebar ? 'Hide chat list' : 'Show chat list'}
              onClick={() => {
                uiSfx.clickThunk();
                chat.setShowThreadsSidebar((s) => !s);
              }}
              style={{
                width: 32,
                height: 32,
                borderRadius: 9,
                border: '1px solid var(--xplore-border-hairline)',
                background: 'var(--xplore-surface-tile)',
                color: 'var(--xplore-text-secondary)',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <PanelLeft size={16} />
            </button>
            {!chat.showThreadsSidebar && (
              <button
                type="button"
                data-testid="grokbot-header-new-thread-btn"
                aria-label="New chat"
                title="New chat"
                disabled={chat.threadBusy || chat.isThinkingNow || chat.isNapping}
                onClick={() => void chat.handleCreateThread()}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 9,
                  border: '1px solid var(--xplore-border-hairline)',
                  background: 'var(--xplore-surface-tile)',
                  color: 'var(--xplore-text-primary)',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <Plus size={16} />
              </button>
            )}
            <XploreLogo variant="compass" visualTheme={visualTheme} size={28} alt={chat.displayName} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
              <span
                data-testid="grokbot-companion-name"
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  color: 'var(--xplore-text-primary)',
                  letterSpacing: '-0.01em',
                }}
              >
                {chat.displayName}
              </span>
              {chat.activeThread && (
                <span
                  data-testid="grokbot-active-thread-title"
                  style={{
                    fontSize: 12,
                    color: 'var(--xplore-text-muted)',
                    maxWidth: 180,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  · {chat.activeThread.title}
                </span>
              )}
              {!chat.loading && !chat.isOffline && !chat.state.offlineFallbackActive && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--xplore-semantic-ok)',
                    background: 'rgba(16, 185, 129, 0.12)',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                    borderRadius: 999,
                    padding: '1px 8px',
                  }}
                >
                  {chat.state.mode === 'live' ? 'Live' : 'Ready'}
                </span>
              )}
              {capabilities.isMockCompass && (
                <span
                  data-testid="demo-mock-mcp-badge"
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    letterSpacing: '0.03em',
                    color: '#047857',
                    background: 'rgba(16, 185, 129, 0.14)',
                    border: '1px solid rgba(16, 185, 129, 0.4)',
                    borderRadius: 999,
                    padding: '2px 8px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  DEMO MOCK · LIVE MCP
                </span>
              )}
              {!chat.loading && chat.isOffline && (
                <span style={{ fontSize: 11, color: 'var(--xplore-text-muted)' }}>Offline Preview</span>
              )}
              {!chat.loading && !chat.isOffline && chat.state.offlineFallbackActive && (
                <span
                  data-testid="grokbot-offline-fallback-badge"
                  title={chat.state.syncWarning ?? 'Cloud bot unreachable; replying locally'}
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--xplore-semantic-warn)',
                    background: 'rgba(245, 158, 11, 0.14)',
                    border: '1px solid var(--xplore-semantic-warn)',
                    borderRadius: 999,
                    padding: '2px 9px',
                  }}
                >
                  Offline Fallback · Not synced to Grok Bot
                </span>
              )}
            </div>
          </div>
          <span style={{ fontSize: 11.5, color: 'var(--xplore-text-muted)', flexShrink: 0 }}>
            Hold Right ⌘ to talk
          </span>
        </div>

        <CompassMessageList
          visualTheme={visualTheme}
          displayName={chat.displayName}
          loading={chat.loading}
          qaBlocks={chat.qaBlocks}
          starterPrompts={chat.state.starterPrompts}
          isThinkingNow={chat.isThinkingNow}
          isHourlyLimitReached={chat.isHourlyLimitReached}
          isNapping={chat.isNapping}
          readingMsgId={chat.readingMsgId}
          activeSentenceIdx={chat.activeSentenceIdx}
          scrollEndRef={chat.scrollEndRef}
          onSendStarter={(prompt) => void chat.handleSend(prompt)}
          onReadMessage={chat.handleReadMessage}
          onUseInStory={chat.handleUseInStory}
          onOpenPdf={onOpenPdf}
        />

        <CompassComposer
          visualTheme={visualTheme}
          displayName={chat.displayName}
          inputRef={chat.inputRef}
          suggestedReplies={chat.suggestedReplies}
          isNapping={chat.isNapping}
          isThinkingNow={chat.isThinkingNow}
          isHourlyLimitReached={chat.isHourlyLimitReached}
          maxMessagesPerHour={chat.state.maxMessagesPerHour}
          selectedArt={chat.selectedArt}
          onClearSelectedArt={() => chat.setSelectedArt(null)}
          composerHint={chat.composerHint}
          showArtPicker={chat.showArtPicker}
          onToggleArtPicker={() => chat.setShowArtPicker((s) => !s)}
          onCloseArtPicker={() => chat.setShowArtPicker(false)}
          artFiles={chat.artFiles}
          onPickArt={(art) => {
            chat.setSelectedArt(art);
            chat.setShowArtPicker(false);
            chat.inputRef.current?.focus();
          }}
          draftText={chat.draftText}
          onDraftChange={chat.setDraftText}
          listeningActive={chat.listeningActive}
          isTalking={chat.isTalking}
          talkStartedAtRef={chat.talkStartedAtRef}
          onStartHoldToTalk={() => void chat.startHoldToTalk()}
          onStopHoldToTalk={() => void chat.stopHoldToTalk()}
          onSend={(override) => void chat.handleSend(override)}
          onInterrupt={() => void chat.handleInterrupt()}
        />

        {/* Calm Bedtime / Paused Curtain */}
        {chat.isNapping && (
          <div
            data-testid="grokbot-nap-overlay"
            style={{
              position: 'absolute',
              inset: 0,
              background: isDarkTheme ? 'rgba(14, 17, 23, 0.9)' : 'rgba(248, 250, 252, 0.94)',
              display: 'grid',
              placeItems: 'center',
              padding: 24,
              zIndex: 35,
            }}
          >
            <div
              className="xploreos-cc-tile"
              style={{
                maxWidth: 380,
                padding: 24,
                alignItems: 'center',
                textAlign: 'center',
                gap: 12,
                background: 'var(--xplore-surface-elevated)',
                color: 'var(--xplore-text-primary)',
              }}
            >
              <XploreLogo variant="compass" visualTheme={visualTheme} size={56} alt={chat.displayName} />
              <h3 style={{ margin: 0, fontSize: 18 }}>{chat.displayName} is resting</h3>
              <p style={{ margin: 0, fontSize: 14, color: 'var(--xplore-text-muted)', lineHeight: 1.5 }}>
                {chat.state.bedtimeLocked
                  ? `Quiet bedtime hours are active. ${chat.displayName} will be ready again in the morning.`
                  : 'Paused by a Parent from the Parent Console.'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

GrokbotPal.displayName = 'GrokbotPal';

export const CompassPal = GrokbotPal;
