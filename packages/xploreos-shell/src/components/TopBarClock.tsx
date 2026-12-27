import React, { useEffect, useState } from 'react';
import { BellOff } from 'lucide-react';

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export interface TopBarClockProps {
  unreadCount?: number;
  studyFocusMode?: boolean;
  open?: boolean;
  onClick?: () => void;
}

export const TopBarClock: React.FC<TopBarClockProps> = React.memo(
  ({ unreadCount = 0, studyFocusMode = false, open = false, onClick }) => {
    const [clockText, setClockText] = useState<string>(() => formatClock(new Date()));

    useEffect(() => {
      const id = window.setInterval(() => {
        const next = formatClock(new Date());
        setClockText((prev) => (prev === next ? prev : next));
      }, 15_000);
      return () => window.clearInterval(id);
    }, []);

    if (!onClick) {
      return <span className="xploreos-topbar-clock">{clockText}</span>;
    }

    return (
      <button
        type="button"
        data-testid="menubar-notifications-btn"
        aria-label="Notification Center"
        aria-expanded={open}
        title="Notification Center & Study Focus"
        className={`xploreos-qs-btn ${open ? 'open' : ''}`}
        onClick={onClick}
        style={{ gap: 5, padding: '0 7px' }}
      >
        {studyFocusMode && <BellOff size={12} color="var(--xplore-accent-cyan)" />}
        <span className="xploreos-topbar-clock">{clockText}</span>
        {unreadCount > 0 && (
          <span
            data-testid="menubar-notifications-dot"
            aria-label={`${unreadCount} unread notifications`}
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              background: 'var(--xplore-accent-cyan)',
              display: 'inline-block',
            }}
          />
        )}
      </button>
    );
  }
);

TopBarClock.displayName = 'TopBarClock';
