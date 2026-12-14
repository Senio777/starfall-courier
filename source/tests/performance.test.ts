import test from 'node:test';
import assert from 'node:assert/strict';
import { createFrameBudget, observeFrame, effectBudget } from '../src/performance.ts';
test('a sustained slow renderer reduces visual effects with hysteresis and recovers only after stable frames', () => {
  const budget = createFrameBudget();
  for (let i = 0; i < 100; i++) observeFrame(budget, 56, true);
  assert.equal(budget.reduced, true);
  assert.ok(effectBudget(budget, false).sparks < 30);
  for (let i = 0; i < 30; i++) observeFrame(budget, 33.3, true);
  assert.equal(budget.reduced, true);
  for (let i = 0; i < 400; i++) observeFrame(budget, 33.3, true);
  assert.equal(budget.reduced, false);
});
test('background and invalid frame durations cannot reduce quality; reduced motion overrides all particles', () => {
  const budget = createFrameBudget();
  for (let i = 0; i < 100; i++) observeFrame(budget, 100, false);
  observeFrame(budget, NaN, true);
  assert.equal(budget.reduced, false);
  assert.deepEqual(effectBudget(budget, true), { sparks: 0, pulls: 0, rings: 6, lightning: 10, ambient: 6 });
});
