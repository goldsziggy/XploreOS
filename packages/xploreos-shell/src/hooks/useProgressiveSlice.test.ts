import test from 'node:test';
import assert from 'node:assert/strict';
import { computeInitialVisibleCount, computeNextVisibleCount } from './useProgressiveSlice.js';

test('computeInitialVisibleCount caps initial batch to total titles', () => {
  assert.equal(computeInitialVisibleCount(18, 0), 0);
  assert.equal(computeInitialVisibleCount(18, 7), 7);
  assert.equal(computeInitialVisibleCount(18, 120), 18);
  assert.equal(computeInitialVisibleCount(0, 50), 1);
});

test('computeNextVisibleCount advances by batch size without overshooting total', () => {
  assert.equal(computeNextVisibleCount(18, 18, 50), 36);
  assert.equal(computeNextVisibleCount(36, 18, 50), 50);
  assert.equal(computeNextVisibleCount(50, 18, 50), 50);
  assert.equal(computeNextVisibleCount(0, 18, 10), 10);
});
