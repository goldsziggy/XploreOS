import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluateSafeArithmetic,
  evaluateSpotlightMath,
  lookupSpotlightDictionary,
  matchSpotlightQuickActions,
} from './spotlight-engine';

describe('spotlight-engine math, dictionary, and OS quick actions', () => {
  it('evaluates safe arithmetic with operator precedence and rejects unsafe strings', () => {
    assert.equal(evaluateSafeArithmetic('24 * 7'), 168);
    assert.equal(evaluateSafeArithmetic('(15 + 9) / 3'), 8);
    assert.equal(evaluateSafeArithmetic('2^5 + 10'), 42);
    assert.equal(evaluateSafeArithmetic('10 / 0'), null);
    assert.equal(evaluateSafeArithmetic('window.alert(1)'), null);
    assert.equal(evaluateSafeArithmetic('42'), null);
  });

  it('converts kid-friendly length, mass, time, and temperature units', () => {
    const feet = evaluateSpotlightMath('5 ft to in');
    assert.ok(feet);
    assert.equal(feet.formatted, '60 in');

    const temp = evaluateSpotlightMath('32 f to c');
    assert.ok(temp);
    assert.equal(temp.formatted, '0 °C');

    const hrs = evaluateSpotlightMath('2.5 hr in min');
    assert.ok(hrs);
    assert.equal(hrs.formatted, '150 min');
  });

  it('looks up offline dictionary words with syllables and matches OS commands', () => {
    const entry = lookupSpotlightDictionary('define symmetry');
    assert.ok(entry);
    assert.equal(entry.word, 'symmetry');
    assert.equal(entry.syllables, 'sym-me-try');

    const timerActions = matchSpotlightQuickActions('timer 15m', 'Compass');
    assert.equal(timerActions[0]?.id, 'start-timer');
    assert.equal(timerActions[0]?.minutes, 15);

    const sketchActions = matchSpotlightQuickActions('sketch', 'Compass');
    assert.ok(sketchActions.some((a) => a.id === 'open-sketch'));
  });
});
