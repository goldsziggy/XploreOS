import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import {
  ScreenTimeStore,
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

test('ScreenTimeStore.ping stops accruing past 0 remaining and grant clears historical deficit', () => {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE profiles (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      daily_limit_minutes INTEGER NOT NULL DEFAULT 90
    );
    INSERT INTO profiles (id, kind, daily_limit_minutes) VALUES ('child-1', 'child', 90);
  `);
  const store = new ScreenTimeStore(db);
  store.ensureSchema();

  // Simulate historical bug: 210 used minutes already recorded on a 90m limit
  const base = new Date(2026, 11, 20, 14, 0, 0);
  db.prepare(
    'INSERT INTO screen_time_days (profile_id, day, used_awake_minutes) VALUES (?, ?, ?)'
  ).run('child-1', '2026-12-20', 210);

  // Additional presence pings while TimeUpOverlay is visible MUST NOT accrue further minutes
  for (let i = 0; i < 6; i += 1) {
    const st = store.ping('child-1', true, bedtimeStart, bedtimeEnd, new Date(base.getTime() + i * 45_000));
    assert.equal(st.timeUp, true);
    assert.equal(st.usedAwakeMinutes, 210);
  }

  // Granting +15 minutes must immediately clear the deficit and yield 15 remaining minutes (timeUp === false)
  const granted = store.grant({
    profileId: 'child-1',
    kind: 'plus_15',
    source: 'shell_override',
    bedtimeStart,
    bedtimeEnd,
    now: new Date(base.getTime() + 6 * 45_000),
  });
  assert.equal(granted.ok, true);
  assert.equal(granted.status.timeUp, false);
  assert.equal(granted.status.remainingMinutes, 15);

  // When bedtimeOverrideUntilMs is active during bedtime hours (e.g. 21:30), grant must succeed and clear deficit
  const bedtimeNow = new Date(2026, 11, 20, 21, 30, 0);
  const bedtimeGrant = store.grant({
    profileId: 'child-1',
    kind: 'plus_60',
    source: 'shell_override',
    bedtimeStart,
    bedtimeEnd,
    now: bedtimeNow,
    overrides: { bedtimeOverrideUntilMs: bedtimeNow.getTime() + 120 * 60_000 },
  });
  assert.equal(bedtimeGrant.ok, true);
  assert.equal(bedtimeGrant.status.bedtimeActive, false);
  assert.equal(bedtimeGrant.status.timeUp, false);
  assert.equal(bedtimeGrant.status.remainingMinutes, 75);
  db.close();
});

test('ScreenTimeStore.ping skips redundant status queries when no whole minute accrued', () => {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE profiles (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      daily_limit_minutes INTEGER NOT NULL DEFAULT 90
    );
    INSERT INTO profiles (id, kind, daily_limit_minutes) VALUES ('child-1', 'child', 90);
  `);
  let prepareCount = 0;
  const spyDb = {
    exec: (sql: string) => db.exec(sql),
    prepare: (sql: string) => {
      prepareCount += 1;
      return db.prepare(sql);
    },
  };
  const store = new ScreenTimeStore(spyDb);
  store.ensureSchema();

  const t0 = new Date(2026, 11, 20, 14, 0, 0);
  // First ping initializes lastPingMs (no minute accrued -> single status() pass = 3 SELECTs)
  prepareCount = 0;
  const s0 = store.ping('child-1', true, bedtimeStart, bedtimeEnd, t0);
  assert.equal(s0.usedAwakeMinutes, 0);
  assert.equal(prepareCount, 3);

  // +30s sub-minute ping -> still no whole minute accrued -> still 3 SELECTs
  prepareCount = 0;
  const s1 = store.ping('child-1', true, bedtimeStart, bedtimeEnd, new Date(t0.getTime() + 30_000));
  assert.equal(s1.usedAwakeMinutes, 0);
  assert.equal(prepareCount, 3);

  // +35s -> crosses 60s -> writes 1 minute and refreshes status
  prepareCount = 0;
  const s2 = store.ping('child-1', true, bedtimeStart, bedtimeEnd, new Date(t0.getTime() + 65_000));
  assert.equal(s2.usedAwakeMinutes, 1);
  assert.equal(s2.remainingMinutes, 89);
  assert.equal(prepareCount, 7);
  db.close();
});
