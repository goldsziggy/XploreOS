import React from 'react';
import { Clock, Sparkles } from 'lucide-react';

export interface ScreenTimePillProps {
  freeExploreMode: boolean;
  remainingMinutes: number;
  onClick: () => void;
  onPreload?: () => void;
}

export const ScreenTimePill: React.FC<ScreenTimePillProps> = React.memo(
  ({ freeExploreMode, remainingMinutes, onClick, onPreload }) => (
    <button
      type="button"
      data-testid="topbar-timer-pill"
      className={`xploreos-telemetry-pill ${freeExploreMode ? 'ok' : remainingMinutes <= 10 ? 'warn' : ''}`}
      onMouseEnter={onPreload}
      onFocus={onPreload}
      onClick={onClick}
    >
      {freeExploreMode ? (
        <Sparkles size={13} className="xploreos-timer-icon ok" />
      ) : (
        <Clock size={13} className={`xploreos-timer-icon ${remainingMinutes <= 10 ? 'warn' : ''}`} />
      )}
      <span>{freeExploreMode ? 'Free Explore' : `${remainingMinutes}m`}</span>
    </button>
  )
);

ScreenTimePill.displayName = 'ScreenTimePill';
