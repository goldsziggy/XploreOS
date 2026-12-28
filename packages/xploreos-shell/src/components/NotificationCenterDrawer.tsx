import React, { useEffect } from 'react';
import { Bell, BellOff, Clock, Sparkles, Trash2, X } from 'lucide-react';
import { uiSfx } from '../utils/sound-fx';

export interface DesktopNotificationItem {
  id: string;
  message: string;
  category: 'coins' | 'school' | 'mail' | 'timer' | 'system';
  createdAtMs: number;
  read: boolean;
}

export interface NotificationCenterDrawerProps {
  open: boolean;
  notifications: DesktopNotificationItem[];
  studyFocusMode: boolean;
  onToggleStudyFocus: () => void;
  onClearAll: () => void;
  onOpenClock: () => void;
  onClose: () => void;
}

function formatAge(tsMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export const NotificationCenterDrawer: React.FC<NotificationCenterDrawerProps> = React.memo(({
  open,
  notifications,
  studyFocusMode,
  onToggleStudyFocus,
  onClearAll,
  onOpenClock,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <aside
      data-testid="notification-center-drawer"
      aria-label="Notification Center"
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: 44,
        right: 12,
        bottom: 92,
        width: 328,
        maxWidth: '92vw',
        zIndex: 135,
        borderRadius: 16,
        background: 'var(--xplore-surface-overlay, var(--xplore-surface-elevated))',
        border: '1px solid var(--xplore-border-strong)',
        boxShadow: '0 20px 48px rgba(0, 0, 0, 0.48)',
        color: 'var(--xplore-text-primary)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          padding: '12px 14px',
          borderBottom: '1px solid var(--xplore-border-hairline)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13.5 }}>
          <Bell size={15} color="var(--xplore-accent-cyan)" />
          <span>Notifications</span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {notifications.length > 0 && (
            <button
              type="button"
              data-testid="notification-clear-all-btn"
              className="xploreos-pill-btn"
              style={{ padding: '3px 8px', fontSize: 11.5 }}
              onClick={() => {
                uiSfx.clickThunk();
                onClearAll();
              }}
            >
              <Trash2 size={11} /> Clear
            </button>
          )}
          <button
            type="button"
            aria-label="Close Notification Center"
            className="xploreos-titlebar-action-btn"
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Study Focus (Do Not Disturb) Card + Quick Timer Shortcut */}
      <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8, borderBottom: '1px solid var(--xplore-border-hairline)' }}>
        <button
          type="button"
          data-testid="study-focus-toggle-btn"
          aria-pressed={studyFocusMode}
          onClick={() => {
            uiSfx.clickThunk();
            onToggleStudyFocus();
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '9px 11px',
            borderRadius: 11,
            border: `1px solid ${studyFocusMode ? 'var(--xplore-accent-cyan)' : 'var(--xplore-border-hairline)'}`,
            background: studyFocusMode ? 'rgba(56, 189, 248, 0.16)' : 'var(--xplore-surface-tile)',
            color: 'var(--xplore-text-primary)',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9 }}>
            {studyFocusMode ? (
              <BellOff size={15} color="var(--xplore-accent-cyan)" />
            ) : (
              <Sparkles size={15} color="var(--xplore-semantic-warn)" />
            )}
            <span>
              <div style={{ fontSize: 12.5, fontWeight: 700 }}>Study Focus (Quiet Mode)</div>
              <div style={{ fontSize: 11, color: 'var(--xplore-text-muted)' }}>
                {studyFocusMode ? 'Popup banners paused · saved here' : 'Pause banner popups while studying'}
              </div>
            </span>
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: '3px 8px',
              borderRadius: 999,
              background: studyFocusMode ? 'var(--xplore-accent-cyan)' : 'var(--xplore-surface-elevated)',
              color: studyFocusMode ? '#0F172A' : 'var(--xplore-text-muted)',
            }}
          >
            {studyFocusMode ? 'ON' : 'OFF'}
          </span>
        </button>

        <button
          type="button"
          className="xploreos-pill-btn"
          style={{ justifyContent: 'space-between', padding: '7px 11px', fontSize: 12 }}
          onClick={() => {
            uiSfx.clickThunk();
            onClose();
            onOpenClock();
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Clock size={13} color="var(--xplore-accent-cyan)" /> Open Xplore Clock &amp; Study Timer
          </span>
          <span style={{ fontSize: 11, color: 'var(--xplore-text-muted)' }}>Open →</span>
        </button>
      </div>

      {/* Persistent Notification Feed */}
      <div style={{ flex: 1, overflowY: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {notifications.length === 0 ? (
          <div style={{ margin: 'auto', textAlign: 'center', padding: 16, color: 'var(--xplore-text-muted)', fontSize: 12.5 }}>
            No notifications yet today. Coin rewards, worksheets, screenshots, and timers will appear here!
          </div>
        ) : (
          notifications.map((item) => (
            <div
              key={item.id}
              data-testid="notification-center-item"
              style={{
                padding: '9px 11px',
                borderRadius: 11,
                background: 'var(--xplore-surface-tile)',
                border: '1px solid var(--xplore-border-hairline)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--xplore-accent-cyan)' }}>
                  {item.category}
                </span>
                <span style={{ fontSize: 10.5, color: 'var(--xplore-text-muted)' }}>{formatAge(item.createdAtMs)}</span>
              </div>
              <div style={{ fontSize: 12.5, lineHeight: 1.38, color: 'var(--xplore-text-primary)' }}>{item.message}</div>
            </div>
          ))
        )}
      </div>
    </aside>
  );
});

NotificationCenterDrawer.displayName = 'NotificationCenterDrawer';
