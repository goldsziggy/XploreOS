import assert from 'node:assert/strict';
import test from 'node:test';
import Database from 'better-sqlite3';
import {
  applyResults,
  assignVerse,
  assignedVerses,
  buildKidContext,
  createRecital,
  createVerse,
  decideRecital,
  ensureLearningSchema,
  listVerses,
  profileForResults,
  rollupOldAttempts,
  setLearningPrefs,
  skillsReport,
} from './learning-store.js';
import { THEME_TOKENS } from '@xploreos/shared';

function db() {
  const sqlite = new Database(':memory:');
  ensureLearningSchema(sqlite);
  return sqlite;
}

function attempt(skillId: string, key: string, correct = true) {
  return {
    skillId,
    itemId: `${skillId}-${key}`,
    correct,
    firstTry: correct,
    hints: 0,
    ms: 480,
    at: Date.UTC(2026, 0, 2, 12, 0, 0),
    extra: { key },
  };
}

test('results land on the signed-in child and leave the other child untouched', () => {
  const sqlite = db();
  const now = Date.UTC(2026, 0, 2, 12, 0, 0);
  assert.equal(profileForResults('child-a', 'child-b'), 'child-a');
  const paid = applyResults(
    sqlite,
    'child-a',
    { game: 'keyboard-meadow', roundId: 'round-1', stageId: 'K0', attempts: [attempt('typing.key.letter.s', 's')] },
    now,
    () => ({ awarded: 5, balance: 5, rateLimited: false })
  );
  assert.equal(paid.mashed, false);
  assert.equal(paid.awarded, 5);
  const a = sqlite.prepare('SELECT COUNT(*) AS n FROM skill_progress WHERE profile_id = ?').get('child-a') as { n: number };
  const b = sqlite.prepare('SELECT COUNT(*) AS n FROM skill_progress WHERE profile_id = ?').get('child-b') as { n: number };
  assert.equal(a.n, 1);
  assert.equal(b.n, 0);
  const events = sqlite.prepare('SELECT COUNT(*) AS n FROM learning_event WHERE profile_id = ?').get('child-a') as { n: number };
  assert.equal(events.n, 1);
  const again = applyResults(
    sqlite,
    'child-a',
    { game: 'keyboard-meadow', roundId: 'round-1', attempts: [attempt('typing.key.letter.s', 's')] },
    now
  );
  assert.equal(again.deduplicated, true);
  sqlite.close();
});

test('a mashed round pays nothing and old attempts roll into daily rows', () => {
  const sqlite = db();
  const now = Date.UTC(2026, 3, 1);
  let calls = 0;
  const result = applyResults(
    sqlite,
    'child-a',
    {
      game: 'keyboard-meadow',
      roundId: 'mash',
      attempts: Array.from({ length: 8 }, (_, i) => ({ ...attempt('typing.key.letter.f', 'f', false), ms: 80, itemId: `m${i}` })),
    },
    now,
    () => {
      calls += 1;
      return { awarded: 5, balance: 5, rateLimited: false };
    }
  );
  assert.equal(result.mashed, true);
  assert.equal(result.awarded, 0);
  assert.equal(calls, 0);

  const old = now - 100 * 24 * 60 * 60 * 1000;
  sqlite
    .prepare(
      `INSERT INTO attempt_log (profile_id, game_slug, skill_id, item_id, correct, first_try, hints, ms, at)
       VALUES ('child-a', 'greenhollow', 'math.count.to20', 'old', 1, 1, 0, 60000, ?)`
    )
    .run(old);
  const rolled = rollupOldAttempts(sqlite, now);
  assert.equal(rolled.removed, 1);
  const daily = sqlite.prepare('SELECT attempts, minutes FROM skill_daily WHERE skill_id = ?').get('math.count.to20') as {
    attempts: number;
    minutes: number;
  };
  assert.equal(daily.attempts, 1);
  assert.ok(daily.minutes > 0);
  sqlite.close();
});

test('verses start empty, assign per child, and approval pays once', () => {
  const sqlite = db();
  const now = Date.UTC(2026, 2, 1);
  assert.equal(listVerses(sqlite).length, 0);
  const created = createVerse(
    sqlite,
    { reference: 'Bedtime line', translationLabel: 'our family words', text: 'Practice line. The sun is warm.' },
    now
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assignVerse(sqlite, created.verse.id, 'child-a', true);
  assert.equal(assignedVerses(sqlite, 'child-b').length, 0);
  assert.equal(assignedVerses(sqlite, 'child-a')[0].translationLabel, 'our family words');
  const recital = createRecital(sqlite, 'child-a', created.verse.id, now);
  assert.equal(recital.ok, true);
  if (!recital.ok) return;
  let paid = 0;
  const decided = decideRecital(sqlite, recital.recital.id, 'approved', now, (_profile, coins) => {
    paid = coins;
    return { awarded: coins, balance: coins, rateLimited: false };
  });
  assert.equal(decided.ok, true);
  assert.equal(paid, 15);
  const again = decideRecital(sqlite, recital.recital.id, 'approved', now, () => {
    paid = 99;
    return { awarded: 99, balance: 99, rateLimited: false };
  });
  assert.equal(again.ok, true);
  if (again.ok) assert.equal(again.awarded, 0);
  const lantern = sqlite.prepare(`SELECT json FROM game_save WHERE key = 'lantern'`).get() as { json: string };
  assert.equal(JSON.parse(lantern.json).lit, true);
  sqlite.close();
});

test('skills report shows the heat map, stage, and guide within one read', () => {
  const sqlite = db();
  const now = Date.UTC(2026, 4, 4, 15, 0, 0);
  setLearningPrefs(sqlite, 'child-a', { guideId: 'pebble', showWpm: 'best', startStage: 'W1' });
  applyResults(
    sqlite,
    'child-a',
    {
      game: 'keyboard-meadow',
      roundId: 'heat',
      stageId: 'W1',
      attempts: [attempt('typing.word.cvc', 'c'), attempt('typing.word.cvc', 'a', false), attempt('typing.word.cvc', 'c', false), attempt('typing.word.cvc', 'c', false), attempt('typing.word.cvc', 't')].map(
        (row) => ({ ...row, at: now })
      ),
    },
    now
  );
  const report = skillsReport(sqlite, 'child-a', now);
  assert.equal(report.guideId, 'pebble');
  assert.equal(report.showWpm, 'best');
  assert.equal(report.startStage, 'W1');
  assert.equal(report.stage.id, 'W1');
  assert.ok(report.keys.length >= 1);
  assert.ok(report.accuracyByDay.length >= 1);
  const context = buildKidContext(
    sqlite,
    'child-a',
    { displayName: 'Explorer', theme: 'explorers' },
    THEME_TOKENS.explorers,
    { coins: 12, minutesLeft: 30 }
  );
  assert.equal(context.guideId, 'pebble');
  assert.equal(context.tokens.minLabelPx, 18);
  assert.equal(context.verses.length, 0);
  sqlite.close();
});
