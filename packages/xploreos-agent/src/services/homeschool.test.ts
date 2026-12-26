import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import { ensureLearningSchema } from './learning-store.js';
import {
  LINE,
  approveWork,
  budgetChecklistCoins,
  buildRecords,
  claimOffline,
  confirmOffline,
  ensureHomeschoolSchema,
  getWeekdayTemplate,
  loadChecklist,
  returnWork,
  saveDayPlan,
  saveWeekdayTemplate,
  submitWork,
  type ChecklistPay,
} from './homeschool.js';
import { localDayKey } from './screen-time.js';

function openDb() {
  const sqlite = new Database(':memory:');
  ensureLearningSchema(sqlite);
  ensureHomeschoolSchema(sqlite);
  sqlite.exec(`
    CREATE TABLE coin_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      delta INTEGER NOT NULL,
      reason_type TEXT NOT NULL,
      app_slug TEXT,
      note TEXT,
      created_at INTEGER NOT NULL,
      profile_id TEXT NOT NULL
    );
    CREATE TABLE activity_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      app_slug TEXT NOT NULL,
      economy_tier TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      active_minutes INTEGER NOT NULL DEFAULT 0,
      profile_id TEXT NOT NULL
    );
  `);
  return sqlite;
}

function payWith(sqlite: Database.Database, now: number): ChecklistPay {
  return (profileId, coins, reason, note, appSlug) => {
    sqlite
      .prepare('INSERT INTO coin_ledger (delta, reason_type, app_slug, note, created_at, profile_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run(coins, reason, appSlug, note, now, profileId);
    const row = sqlite.prepare('SELECT COALESCE(SUM(delta), 0) AS n FROM coin_ledger WHERE profile_id = ?').get(profileId) as { n: number };
    return { awarded: coins, balance: row.n };
  };
}

const now = new Date(2026, 5, 3, 15, 0, 0).getTime();
const day = localDayKey(new Date(now));
const weekday = new Date(now).getDay();

test('checklist coins stay inside the per-item and daily caps', () => {
  assert.equal(budgetChecklistCoins({ requested: 40, earnedChecklistToday: 0, earnedOnAppToday: 0, appDailyCap: null, kind: 'item' }).awarded, 25);
  assert.equal(budgetChecklistCoins({ requested: 10, earnedChecklistToday: 55, earnedOnAppToday: 0, appDailyCap: null, kind: 'item' }).awarded, 5);
  assert.equal(budgetChecklistCoins({ requested: 10, earnedChecklistToday: 0, earnedOnAppToday: 58, appDailyCap: 60, kind: 'item' }).awarded, 2);
  assert.equal(budgetChecklistCoins({ requested: 40, earnedChecklistToday: 50, earnedOnAppToday: 0, appDailyCap: null, kind: 'bonus' }).awarded, 10);
  assert.equal(budgetChecklistCoins({ requested: 5, earnedChecklistToday: 60, earnedOnAppToday: 0, appDailyCap: null, kind: 'item' }).awarded, 0);
});

test('a weekday template fills an untouched day and a day edit stays put', () => {
  const sqlite = openDb();
  const saved = saveWeekdayTemplate(sqlite, 'child-a', weekday, 8, [
    { kind: 'app_goal', title: 'Millstone Math 1 round', subject: 'math', coins: 5, appSlug: 'greenhollow', targetCount: 1 },
    { kind: 'offline', title: 'Read 20 min with Mom', subject: 'reading', coins: 4 },
  ]);
  assert.equal(saved.ok, true);
  const first = loadChecklist(sqlite, 'child-a', day, { now });
  assert.ok(!('error' in first));
  if ('error' in first) return;
  assert.equal(first.items.length, 2);
  assert.equal(first.bonusCoins, 8);
  assert.equal(first.customized, false);

  const edited = saveDayPlan(sqlite, 'child-a', day, 3, [
    { kind: 'offline', title: 'Chores', subject: 'logic', coins: 2 },
  ], now);
  assert.equal(edited.ok, true);
  saveWeekdayTemplate(sqlite, 'child-a', weekday, 8, [
    { kind: 'offline', title: 'Template changed', subject: 'science', coins: 1 },
  ]);
  const kept = loadChecklist(sqlite, 'child-a', day, { now });
  assert.ok(!('error' in kept));
  if ('error' in kept) return;
  assert.equal(kept.customized, true);
  assert.equal(kept.items.length, 1);
  assert.equal(kept.items[0]?.title, 'Chores');
  assert.equal(getWeekdayTemplate(sqlite, 'child-a').find((row) => row.weekday === weekday)?.items[0]?.title, 'Template changed');

  const other = loadChecklist(sqlite, 'child-b', day, { now });
  assert.ok(!('error' in other));
  if ('error' in other) return;
  assert.equal(other.items.length, 0);
  sqlite.close();
});

test('an app goal completes from a learning round or from minutes and pays the ledger once', () => {
  const sqlite = openDb();
  const pay = payWith(sqlite, now);
  saveWeekdayTemplate(sqlite, 'child-a', weekday, 10, [
    { kind: 'app_goal', title: 'Millstone Math 1 round', subject: 'math', coins: 5, appSlug: 'greenhollow', targetCount: 1 },
    { kind: 'app_goal', title: 'Key Garden 10 min', subject: 'typing', coins: 6, appSlug: 'keyboard-meadow', targetMinutes: 10, targetCount: 0 },
    { kind: 'app_goal', title: 'Memory verse step', subject: 'bible', coins: 4, skillId: 'verse', targetCount: 1 },
  ]);
  sqlite
    .prepare('INSERT INTO learning_event (profile_id, game_slug, kind, payload_json, at) VALUES (?, ?, ?, ?, ?)')
    .run('child-a', 'greenhollow', 'round', JSON.stringify({ subjects: ['math'], minutes: 2 }), now);
  sqlite
    .prepare('INSERT INTO activity_sessions (app_slug, economy_tier, started_at, active_minutes, profile_id) VALUES (?, ?, ?, ?, ?)')
    .run('keyboard-meadow', 'learn', now, 10, 'child-a');
  sqlite.prepare('INSERT INTO verse_recital (id, profile_id, verse_id, status, created_at) VALUES (?, ?, ?, ?, ?)').run('rec-1', 'child-a', 'verse-1', 'pending', now);

  const loaded = loadChecklist(sqlite, 'child-a', day, { now, pay, appDailyCap: () => 60 });
  assert.ok(!('error' in loaded));
  if ('error' in loaded) return;
  assert.equal(loaded.items.every((item) => item.status === 'done'), true);
  assert.deepEqual(loaded.cues.map((cue) => cue.lineId).sort(), [LINE.itemDone, LINE.itemDone, LINE.itemDone, LINE.listDone].sort());
  const coins = sqlite.prepare(`SELECT COALESCE(SUM(delta), 0) AS n FROM coin_ledger WHERE profile_id = 'child-a'`).get() as { n: number };
  assert.equal(coins.n, 5 + 6 + 4 + 10);
  const again = loadChecklist(sqlite, 'child-a', day, { now, pay, appDailyCap: () => 60 });
  assert.ok(!('error' in again));
  if ('error' in again) return;
  assert.equal(again.cues.length, 0);
  const still = sqlite.prepare(`SELECT COALESCE(SUM(delta), 0) AS n FROM coin_ledger WHERE profile_id = 'child-a'`).get() as { n: number };
  assert.equal(still.n, coins.n);
  const other = sqlite.prepare(`SELECT COUNT(*) AS n FROM coin_ledger WHERE profile_id = 'child-b'`).get() as { n: number };
  assert.equal(other.n, 0);
  sqlite.close();
});

test('checklist coins stop at the daily cap and at the app cap', () => {
  const sqlite = openDb();
  const pay = payWith(sqlite, now);
  sqlite
    .prepare('INSERT INTO coin_ledger (delta, reason_type, app_slug, note, created_at, profile_id) VALUES (55, ?, ?, ?, ?, ?)')
    .run('CHECKLIST_ITEM', null, 'already', now, 'child-a');
  saveWeekdayTemplate(sqlite, 'child-a', weekday, 0, [
    { kind: 'offline', title: 'Chores', subject: 'logic', coins: 10 },
  ]);
  const listed = loadChecklist(sqlite, 'child-a', day, { now });
  assert.ok(!('error' in listed));
  if ('error' in listed) return;
  const itemId = listed.items[0]?.id ?? '';
  claimOffline(sqlite, 'child-a', itemId, now);
  const confirmed = confirmOffline(sqlite, itemId, 'star.chore', { now, pay });
  assert.equal(confirmed.ok, true);
  if (!confirmed.ok) return;
  assert.equal(confirmed.awarded, 5);
  const sticker = sqlite.prepare(`SELECT sticker_id FROM sticker_earned WHERE profile_id = 'child-a'`).get() as { sticker_id: string };
  assert.equal(sticker.sticker_id, 'star.chore');

  saveWeekdayTemplate(sqlite, 'child-b', weekday, 0, [
    { kind: 'app_goal', title: 'Millstone Math 1 round', subject: 'math', coins: 10, appSlug: 'greenhollow', targetCount: 1 },
  ]);
  sqlite
    .prepare('INSERT INTO coin_ledger (delta, reason_type, app_slug, note, created_at, profile_id) VALUES (60, ?, ?, ?, ?, ?)')
    .run('LEARN_MILESTONE', 'greenhollow', 'practice', now, 'child-b');
  sqlite
    .prepare('INSERT INTO learning_event (profile_id, game_slug, kind, payload_json, at) VALUES (?, ?, ?, ?, ?)')
    .run('child-b', 'greenhollow', 'round', JSON.stringify({ subjects: ['math'] }), now);
  const capped = loadChecklist(sqlite, 'child-b', day, { now, pay, appDailyCap: (slug) => (slug === 'greenhollow' ? 60 : null) });
  assert.ok(!('error' in capped));
  if ('error' in capped) return;
  assert.equal(capped.items[0]?.status, 'done');
  assert.equal(capped.items[0]?.coinsAwarded, 0);
  sqlite.close();
});

test('turn-in work is approved for item coins or sent back with a note and no coins', () => {
  const sqlite = openDb();
  const pay = payWith(sqlite, now);
  saveWeekdayTemplate(sqlite, 'child-a', weekday, 7, [
    { kind: 'turn_in', title: 'Story Writer page', subject: 'writing', coins: 8, tool: 'story-writer' },
    { kind: 'turn_in', title: 'Paint a tree', subject: 'science', coins: 3, tool: 'paint' },
  ]);
  const turned = submitWork(sqlite, 'child-a', { tool: 'story-writer', title: 'The Red Rocket', subject: 'writing', bodyText: 'Once upon a time.' }, now);
  assert.equal(turned.ok, true);
  if (!turned.ok) return;
  const waiting = loadChecklist(sqlite, 'child-a', day, { now });
  assert.ok(!('error' in waiting));
  if ('error' in waiting) return;
  assert.equal(waiting.items.find((item) => item.tool === 'story-writer')?.status, 'turned_in');
  assert.equal(waiting.work[0]?.status, 'pending');

  const approved = approveWork(sqlite, turned.id, 'star.story', { now, pay });
  assert.equal(approved.ok, true);
  if (!approved.ok) return;
  assert.equal(approved.awarded, 8);
  const seen = loadChecklist(sqlite, 'child-a', day, { now });
  assert.ok(!('error' in seen));
  if ('error' in seen) return;
  assert.equal(seen.items.find((item) => item.tool === 'story-writer')?.status, 'approved');
  assert.ok(seen.cues.some((cue) => cue.lineId === LINE.approved));

  const art = submitWork(sqlite, 'child-a', { tool: 'paint', title: 'Oak', folder: 'My Art', filename: 'OAK.PNG' }, now);
  assert.equal(art.ok, true);
  if (!art.ok) return;
  const sent = returnWork(sqlite, art.id, 'Add one more leaf, please.', now);
  assert.equal(sent.ok, true);
  const note = loadChecklist(sqlite, 'child-a', day, { now, pay });
  assert.ok(!('error' in note));
  if ('error' in note) return;
  const paint = note.items.find((item) => item.tool === 'paint');
  assert.equal(paint?.status, 'sent_back');
  assert.equal(paint?.parentNote, 'Add one more leaf, please.');
  assert.ok(note.cues.some((cue) => cue.lineId === LINE.sentBack && cue.note === 'Add one more leaf, please.'));
  const coins = sqlite.prepare(`SELECT COALESCE(SUM(delta), 0) AS n FROM coin_ledger WHERE note LIKE '%Oak%' OR reason_type = 'CHECKLIST_BONUS'`).get() as { n: number };
  assert.equal(coins.n, 0);
  sqlite.close();
});

test('records roll up subject time, rounds, checklist items, and approved work', () => {
  const sqlite = openDb();
  const pay = payWith(sqlite, now);
  saveWeekdayTemplate(sqlite, 'child-a', weekday, 0, [
    { kind: 'app_goal', title: 'Millstone Math 1 round', subject: 'math', coins: 5, appSlug: 'greenhollow', targetCount: 1 },
  ]);
  sqlite
    .prepare('INSERT INTO learning_event (profile_id, game_slug, kind, payload_json, at) VALUES (?, ?, ?, ?, ?)')
    .run('child-a', 'greenhollow', 'round', JSON.stringify({ subjects: ['math'], minutes: 4 }), now);
  sqlite
    .prepare('INSERT INTO activity_sessions (app_slug, economy_tier, started_at, active_minutes, profile_id) VALUES (?, ?, ?, ?, ?)')
    .run('greenhollow', 'learn', now, 12, 'child-a');
  loadChecklist(sqlite, 'child-a', day, { now, pay, appDailyCap: () => 60 });
  const turned = submitWork(sqlite, 'child-a', { tool: 'story-writer', title: 'Poem', subject: 'writing', bodyText: 'A short poem.' }, now);
  assert.equal(turned.ok, true);
  if (!turned.ok) return;
  approveWork(sqlite, turned.id, null, { now, pay });
  const records = buildRecords(sqlite, 'child-a', day, day, [{ slug: 'greenhollow', title: 'Greenhollow', subjects: ['math'] }]);
  assert.ok(!('error' in records));
  if ('error' in records) return;
  const math = records.subjects.find((row) => row.subject === 'math');
  const writing = records.subjects.find((row) => row.subject === 'writing');
  assert.equal(math?.minutes, 12);
  assert.equal(math?.gameRounds, 1);
  assert.equal(math?.checklistItems, 1);
  assert.equal(writing?.approvedWork, 1);
  assert.match(records.csv, /Millstone Math 1 round/);
  assert.match(records.csv, /Poem/);
  assert.match(records.csv, /math/);
  const empty = buildRecords(sqlite, 'child-b', day, day, []);
  assert.ok(!('error' in empty));
  if ('error' in empty) return;
  assert.equal(empty.subjects.length, 0);
  sqlite.close();
});

test('steady-state loadChecklist performs zero SQLite writes on an already-materialized day', () => {
  const sqlite = openDb();
  const pay = payWith(sqlite, now);
  saveWeekdayTemplate(sqlite, 'child-a', weekday, 10, [
    { kind: 'app_goal', title: 'Millstone Math 10 min', subject: 'math', coins: 5, appSlug: 'greenhollow', targetMinutes: 10 },
    { kind: 'offline', title: 'Read aloud', subject: 'reading', coins: 5 },
  ]);

  let writeCount = 0;
  const countingDb = {
    exec(sql: string) {
      writeCount += 1;
      return sqlite.exec(sql);
    },
    prepare(sql: string) {
      const stmt = sqlite.prepare(sql);
      return {
        all: (...args: unknown[]) => stmt.all(...args),
        get: (...args: unknown[]) => stmt.get(...args),
        run: (...args: unknown[]) => {
          writeCount += 1;
          return stmt.run(...args);
        },
      };
    },
  };

  // First load materializes the day
  const first = loadChecklist(countingDb, 'child-a', day, { now, pay });
  assert.ok(!('error' in first));
  assert.ok(writeCount > 0);

  // Second steady-state read with unchanged progress performs zero writes
  writeCount = 0;
  const second = loadChecklist(countingDb, 'child-a', day, { now, pay });
  assert.ok(!('error' in second));
  assert.equal(writeCount, 0, `Expected 0 writes on steady-state checklist read, got ${writeCount}`);
  sqlite.close();
});
