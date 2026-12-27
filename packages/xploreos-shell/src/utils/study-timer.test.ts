import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatStopwatchMs,
  formatTimerClock,
  getStudyTimerState,
  pauseStudyTimer,
  resetStudyTimer,
  startStudyTimer,
} from './study-timer';

describe('study-timer store and formatters', () => {
  it('formats countdown clocks and stopwatch values cleanly', () => {
    assert.equal(formatTimerClock(0), '00:00');
    assert.equal(formatTimerClock(905), '15:05');
    assert.equal(formatTimerClock(3665), '1:01:05');
    assert.equal(formatStopwatchMs(65_430), '01:05.4');
  });

  it('starts, pauses, and resets cleanly', () => {
    resetStudyTimer(10);
    assert.equal(getStudyTimerState().durationSec, 600);
    assert.equal(getStudyTimerState().running, false);

    startStudyTimer(5, 'Reading Sprint');
    const active = getStudyTimerState();
    assert.equal(active.running, true);
    assert.equal(active.label, 'Reading Sprint');
    assert.equal(active.durationSec, 300);

    pauseStudyTimer();
    assert.equal(getStudyTimerState().running, false);
    resetStudyTimer(15);
    assert.equal(getStudyTimerState().remainingSec, 900);
  });
});
