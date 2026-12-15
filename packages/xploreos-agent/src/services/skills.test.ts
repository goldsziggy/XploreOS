import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyStair,
  attemptCredit,
  clampMilestoneRequest,
  coinsForRound,
  currentStage,
  masteryLevel,
  median,
  mixRound,
  nextMastery,
  reviewDueAt,
  rollupCutoff,
  speedVisible,
  stageGate,
  starsForAccuracy,
  weightKeys,
  type AttemptPoint,
  type StairState,
} from './skills.js';

const DAY = 24 * 60 * 60 * 1000;

function point(at: number, correct = true, firstTry = true, hinted = false): AttemptPoint {
  return { at, correct, firstTry, hinted };
}

test('mastery stays new until an attempt, then learning, practicing, solid, and mastered', () => {
  assert.equal(masteryLevel([]), 0);
  assert.equal(masteryLevel([point(1)]), 1);
  assert.equal(masteryLevel([point(1), point(2), point(3), point(4)]), 2);

  const solid = Array.from({ length: 10 }, (_, i) => point(i + 1, i !== 9));
  assert.equal(masteryLevel(solid), 3);

  const hinted = Array.from({ length: 10 }, (_, i) => point(i + 1, true, true, true));
  assert.equal(attemptCredit(hinted[0]), 0.5);
  assert.equal(masteryLevel(hinted), 2);

  const mastered = Array.from({ length: 12 }, (_, i) => point(i * DAY, true));
  assert.equal(masteryLevel(mastered), 4);
});

test('a miss drops a solid skill one level and brings review forward', () => {
  const history = Array.from({ length: 10 }, (_, i) => point(i + 1));
  history.push(point(11, false, false));
  assert.equal(nextMastery(3, history, true), 2);
  const seen = 1_000_000;
  assert.equal(reviewDueAt(3, seen, false), seen + 3 * DAY);
  assert.equal(reviewDueAt(4, seen, false), seen + 14 * DAY);
  assert.ok(reviewDueAt(3, seen, true) < reviewDueAt(3, seen, false));
});

test('the staircase raises after three first tries and eases after misses', () => {
  let state: StairState = { step: 2, correctStreak: 0, missStreak: 0, itemMisses: 0 };
  let hint = false;
  for (let i = 0; i < 3; i += 1) {
    const next = applyStair(state, true);
    state = next.state;
    hint = next.hint;
  }
  assert.equal(state.step, 3);
  assert.equal(hint, false);

  state = { step: 2, correctStreak: 0, missStreak: 0, itemMisses: 0 };
  const firstMiss = applyStair(state, false);
  const second = applyStair(firstMiss.state, false);
  assert.equal(second.hint, true);
  assert.equal(second.state.step, 1);
  const third = applyStair(second.state, false);
  assert.equal(third.showAnswer, true);
  assert.equal(third.offerEasier, true);
});

test('weak keys are drawn twice as often', () => {
  const pool = weightKeys(['a', 's', 'd'], new Set(['s']));
  assert.deepEqual(pool, ['a', 's', 's', 'd']);
  const mixed = mixRound(10, ['cat'], ['sun'], ['frog']);
  assert.equal(mixed.length, 10);
  assert.equal(mixed.filter((word) => word === 'cat').length, 6);
});

test('stars, stage gates, and speed follow the accuracy rules', () => {
  assert.equal(starsForAccuracy(0.96), 3);
  assert.equal(starsForAccuracy(0.9), 2);
  assert.equal(starsForAccuracy(0.5), 1);
  const gate = stageGate([
    { accuracy: 0.91, day: '2026-01-01' },
    { accuracy: 0.95, day: '2026-01-01' },
    { accuracy: 0.92, day: '2026-01-02' },
  ]);
  assert.equal(gate.passed, true);
  assert.equal(stageGate([{ accuracy: 0.99, day: '2026-01-01' }]).passed, false);
  assert.equal(currentStage('K0', ['K0', 'K1']), 'K2');
  assert.equal(currentStage('W1', []), 'W1');
  assert.equal(speedVisible('off', true), 'hidden');
  assert.equal(speedVisible('best', false), 'hidden');
  assert.equal(speedVisible('best', true), 'best');
  assert.equal(speedVisible('live', false), 'live');
});

test('a mashed round pays nothing and the hourly cap still clamps a real round', () => {
  const mashed = coinsForRound({
    accuracy: 0.4,
    medianMs: 400,
    stars: 1,
    stagePassed: false,
    threeStarAlreadyPaid: false,
    skillLevelsPassed: 0,
  });
  assert.equal(mashed.mashed, true);
  assert.equal(mashed.coins, 0);
  const fast = coinsForRound({
    accuracy: 1,
    medianMs: 40,
    stars: 3,
    stagePassed: true,
    threeStarAlreadyPaid: false,
    skillLevelsPassed: 1,
  });
  assert.equal(fast.coins, 0);
  const good = coinsForRound({
    accuracy: 0.96,
    medianMs: 500,
    stars: 3,
    stagePassed: true,
    threeStarAlreadyPaid: false,
    skillLevelsPassed: 1,
  });
  assert.equal(good.mashed, false);
  assert.ok(good.coins <= 25);
  assert.ok(good.coins >= 18);
  const capped = clampMilestoneRequest(10, 40, 45);
  assert.equal(capped.awarded, 5);
  assert.equal(clampMilestoneRequest(10, 45, 45).rateLimited, true);
  assert.equal(clampMilestoneRequest(40, 0, 45).awarded, 25);
});

test('raw attempts older than 90 days are the rollup cutoff', () => {
  const now = Date.UTC(2026, 5, 1);
  const cutoff = rollupCutoff(now);
  assert.ok(now - cutoff >= 90 * DAY - 1000);
  assert.equal(median([10, 30, 20]), 20);
});
