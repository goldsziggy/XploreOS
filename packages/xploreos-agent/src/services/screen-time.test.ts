import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accrueAwakeSeconds,
  isBedtime,
  isTimeUp,
  minutesUntilBedtime,
  remainingMinutes,
  resolveGrant,
} from './screen-time.js';

const bedtimeStart = '20:00';
const bedtimeEnd = '07:00';

test('bedtime crosses midnight', () => {
  assert.equal(isBedtime(new Date(2026, 11, 15, 21, 0), bedtimeStart, bedtimeEnd), true);
  assert.equal(isBedtime(new Date(2026, 11, 15, 6, 30), bedtimeStart, bedtimeEnd), true);
  assert.equal(isBedtime(new Date(2026, 11, 15, 7, 0), bedtimeStart, bedtimeEnd), false);
  assert.equal(isBedtime(new Date(2026, 11, 15, 12, 0), bedtimeStart, bedtimeEnd), false);
  assert.equal(isBedtime(new Date(2026, 11, 15, 19, 59), bedtimeStart, bedtimeEnd), false);
});

test('minutes until bedtime ignore the sleep window', () => {
  assert.equal(minutesUntilBedtime(new Date(2026, 11, 15, 19, 20), bedtimeStart, bedtimeEnd), 40);
  assert.equal(minutesUntilBedtime(new Date(2026, 11, 15, 21, 0), bedtimeStart, bedtimeEnd), 0);
  assert.equal(minutesUntilBedtime(new Date(2026, 11, 15, 8, 0), bedtimeStart, bedtimeEnd), 12 * 60);
});

test('grants clamp to bedtime and never extend past it', () => {
  const near = new Date(2026, 11, 15, 19, 20);
  const plus60 = resolveGrant('plus_60', near, bedtimeStart, bedtimeEnd);
  assert.equal(plus60.requestedMinutes, 60);
  assert.equal(plus60.appliedMinutes, 40);
  assert.equal(plus60.clamped, true);

  const until = resolveGrant('until_bedtime', near, bedtimeStart, bedtimeEnd);
  assert.equal(until.appliedMinutes, 40);

  const asleep = resolveGrant('plus_15', new Date(2026, 11, 15, 21, 0), bedtimeStart, bedtimeEnd);
  assert.equal(asleep.appliedMinutes, 0);
});

test('only awake gaps inside the cap count', () => {
  assert.equal(accrueAwakeSeconds(null, 1_000_000, false), 0);
  assert.equal(accrueAwakeSeconds(1_000_000, 1_020_000, false), 20);
  assert.equal(accrueAwakeSeconds(1_000_000, 1_020_000, true), 0);
  assert.equal(accrueAwakeSeconds(0, 10 * 60_000, false), 0);
});

test('time is up only while the child is awake and out of minutes', () => {
  assert.equal(remainingMinutes(90, 90, 0), 0);
  assert.equal(remainingMinutes(90, 90, 15), 15);
  assert.equal(isTimeUp(false, 0), true);
  assert.equal(isTimeUp(true, 0), false);
  assert.equal(isTimeUp(false, 5), false);
});
