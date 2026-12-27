import React, { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { formatTimerClock, getStudyTimerState, subscribeStudyTimer, type StudyTimerState } from '../utils/study-timer';
import { uiSfx } from '../utils/sound-fx';

/**
 * Self-subscribing 1Hz Menu Bar pill for the active Study Timer.
 * Isolates countdown ticks from ShellContext so open windows never re-render every second.
 */
export const MenuBarTimerPill: React.FC<{ onClick: () => void }> = React.memo(({ onClick }) => {
  const [timer, setTimer] = useState<StudyTimerState>(() => getStudyTimerState());

  useEffect(() => subscribeStudyTimer(setTimer), []);

  const showPill = timer.running || (timer.remainingSec > 0 && timer.remainingSec < timer.durationSec);
  if (!showPill) return null;

  return (
    <button
      type="button"
      data-testid="topbar-study-timer-pill"
      className="xploreos-telemetry-pill"
      title={`${timer.label} — click to open Xplore Clock`}
      onClick={() => {
        uiSfx.clickThunk();
        onClick();
      }}
      style={{
        color: timer.running ? 'var(--xplore-accent-cyan)' : 'var(--xplore-semantic-warn)',
        borderColor: timer.running ? 'rgba(56, 189, 248, 0.45)' : 'rgba(245, 158, 11, 0.45)',
        background: timer.running ? 'rgba(56, 189, 248, 0.14)' : 'rgba(245, 158, 11, 0.14)',
        fontFamily: 'var(--xplore-font-mono)',
      }}
    >
      <Timer size={13} />
      <span>{formatTimerClock(timer.remainingSec)}</span>
    </button>
  );
});

MenuBarTimerPill.displayName = 'MenuBarTimerPill';
