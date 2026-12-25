import React from 'react';
import type { GrokbotThread, VisualTheme } from '@xploreos/shared';
import { MessageSquare, Plus, Trash2 } from 'lucide-react';

export interface CompassThreadSidebarProps {
  visualTheme: VisualTheme;
  threads: GrokbotThread[];
  activeThreadId: string;
  threadBusy: boolean;
  isThinkingNow: boolean;
  isNapping: boolean;
  onCreateThread: () => void;
  onSelectThread: (threadId: string) => void;
  onDeleteThread: (threadId: string) => void;
}

export const CompassThreadSidebar: React.FC<CompassThreadSidebarProps> = ({
  visualTheme,
  threads,
  activeThreadId,
  threadBusy,
  isThinkingNow,
  isNapping,
  onCreateThread,
  onSelectThread,
  onDeleteThread,
}) => {
  const isToybox = visualTheme === 'toybox';
  const isFieldcraft = visualTheme === 'fieldcraft';
  const isMaker = visualTheme === 'maker';
  const isXplore = visualTheme === 'xplore';

  const sidebarBg = isToybox
    ? '#FEF9C3'
    : isFieldcraft
      ? '#EFE9DC'
      : isMaker
        ? '#F1F3F6'
        : isXplore
          ? 'rgba(10, 14, 21, 0.30)'
          : '#0B1018';

  const sidebarBorder = isToybox ? '2px solid #1E293B' : '1px solid var(--xplore-border-hairline)';

  return (
    <aside
      data-testid="grokbot-threads-sidebar"
      aria-label="Compass chats"
      style={{
        width: 212,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: '12px 10px',
        background: sidebarBg,
        borderRight: sidebarBorder,
        overflow: 'hidden',
      }}
    >
      <button
        type="button"
        data-testid="grokbot-new-thread-btn"
        disabled={threadBusy || isThinkingNow || isNapping}
        onClick={onCreateThread}
        style={{
          width: '100%',
          minHeight: 38,
          borderRadius: 11,
          border: isToybox
            ? '2px solid #1E293B'
            : isMaker
              ? '1px solid #C4C9D2'
              : '1px solid var(--xplore-border-strong)',
          background: isToybox
            ? '#7DD3FC'
            : isFieldcraft
              ? '#2D7A53'
              : isMaker
                ? '#FFFFFF'
                : 'rgba(56, 189, 248, 0.14)',
          color: isToybox
            ? '#0F172A'
            : isFieldcraft
              ? '#FBF9F3'
              : isMaker
                ? '#181B20'
                : '#E0F2FE',
          boxShadow: isToybox ? '2px 2px 0 #1E293B' : undefined,
          fontSize: 13,
          fontWeight: 700,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          cursor: threadBusy || isThinkingNow || isNapping ? 'default' : 'pointer',
          flexShrink: 0,
        }}
      >
        <Plus size={15} />
        New Chat
      </button>

      <div
        data-testid="grokbot-thread-list"
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 5,
        }}
      >
        {threads.map((t) => {
          const active = t.id === activeThreadId;
          return (
            <div
              key={t.id}
              data-testid={`grokbot-thread-item-${t.id}`}
              role="button"
              tabIndex={0}
              aria-current={active ? 'true' : undefined}
              onClick={() => onSelectThread(t.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectThread(t.id);
                }
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 9px',
                borderRadius: 10,
                cursor: 'pointer',
                border: active
                  ? isToybox
                    ? '2px solid #1E293B'
                    : isMaker
                      ? '1px solid #2563EB'
                      : isFieldcraft
                        ? '1px solid #2D7A53'
                        : '1px solid rgba(56, 189, 248, 0.45)'
                  : '1px solid transparent',
                background: active
                  ? isToybox
                    ? '#FFFFFF'
                    : isMaker
                      ? '#FFFFFF'
                      : isFieldcraft
                        ? '#E3DAC6'
                        : 'rgba(56, 189, 248, 0.12)'
                  : 'transparent',
                color: 'var(--xplore-text-primary)',
                minWidth: 0,
              }}
            >
              <MessageSquare
                size={14}
                style={{
                  flexShrink: 0,
                  color: active ? 'var(--xplore-accent-cyan, #38BDF8)' : 'var(--xplore-text-muted)',
                }}
              />
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <span
                  style={{
                    fontSize: 12.5,
                    fontWeight: active ? 700 : 500,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {t.title}
                </span>
                <span
                  style={{
                    fontSize: 10.5,
                    color: 'var(--xplore-text-muted)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {t.messageCount > 0 ? t.preview || `${t.messageCount} messages` : 'Empty chat'}
                </span>
              </div>
              <button
                type="button"
                data-testid={`grokbot-delete-thread-${t.id}`}
                aria-label={`Delete ${t.title}`}
                title="Delete chat"
                disabled={threadBusy || isThinkingNow}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteThread(t.id);
                }}
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 6,
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--xplore-text-muted)',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                  opacity: active ? 0.85 : 0.45,
                }}
              >
                <Trash2 size={12} />
              </button>
            </div>
          );
        })}
      </div>

      <div
        style={{
          fontSize: 10.5,
          color: 'var(--xplore-text-muted)',
          paddingTop: 6,
          borderTop: '1px solid var(--xplore-border-hairline)',
          textAlign: 'center',
        }}
      >
        {threads.length} {threads.length === 1 ? 'chat' : 'chats'} · Unified GrokBot thread
      </div>
    </aside>
  );
};
