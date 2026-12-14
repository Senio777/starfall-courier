import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeelClock, requestHitStop, advanceFeel, battleIntensity, TouchFeedback } from '../src/feel.ts';

test('kill stop lasts fifty real milliseconds and cannot accumulate during a dense kill burst', () => {
  const clock = createFeelClock();
  assert.equal(requestHitStop(clock, false), true);
  let elapsed = 0;
  for (let i = 0; i < 5; i++) { elapsed += advanceFeel(clock, .01, 6, true, false); assert.equal(requestHitStop(clock, false), false); }
  assert.ok(Math.abs(elapsed - .0025) < 1e-8);
  assert.equal(advanceFeel(clock, .01, 6, true, false), .01);
  for (let i = 0; i < 10; i++) advanceFeel(clock, .01, 6, true, false);
  assert.equal(requestHitStop(clock, false), true);
});

test('residual real time after a stop proceeds normally and pause freezes feedback clocks', () => {
  const clock = createFeelClock(); requestHitStop(clock, false);
  assert.equal(advanceFeel(clock, .04, 6, true, false), .002);
  const before = { ...clock }; assert.equal(advanceFeel(clock, .04, 6, false, false), 0);
  assert.equal(clock.stop, before.stop); assert.equal(clock.cooldown, before.cooldown);
  assert.ok(Math.abs(advanceFeel(clock, .03, 6, true, false) - .0205) < 1e-8);
});

test('one-heart slow motion scales all simulation time and heals immediately restore normal speed', () => {
  const clock = createFeelClock();
  assert.equal(advanceFeel(clock, .04, 1, true, false), .034);
  assert.equal(advanceFeel(clock, .04, 2, true, false), .04);
  requestHitStop(clock, false);
  assert.equal(advanceFeel(clock, .04, 1, true, true), .034);
  assert.equal(clock.stop, 0);
  assert.equal(requestHitStop(clock, true), false);
});

test('combat pulse follows local pressure rather than total offscreen enemy count', () => {
  const player = { x: 600, y: 700, hp: 6 };
  assert.equal(battleIntensity([{ x: 1100, y: 1300, kind: 'beetle' }], player, 0), 0);
  assert.ok(battleIntensity([{ x: 620, y: 710, kind: 'boss' }], player, 4) > .5);
  assert.equal(battleIntensity(Array.from({ length: 100 }, () => ({ x: 600, y: 700, kind: 'moth' })), player, 100), 1);
});

test('touch pulses are opt-out safe, short, pickup-throttled and tolerate unsupported platforms', () => {
  const feedback = new TouchFeedback(), pulses: number[] = [];
  const vibrate = (value: number) => { pulses.push(value); return true; };
  assert.equal(feedback.pulse('pickup', true, undefined, 0), false);
  assert.equal(feedback.pulse('pickup', false, vibrate, 0), false);
  assert.equal(feedback.pulse('pickup', true, vibrate, 0), true);
  assert.equal(feedback.pulse('pickup', true, vibrate, 100), false);
  assert.equal(feedback.pulse('hit', true, vibrate, 100), true);
  assert.equal(feedback.pulse('pickup', true, vibrate, 151), true);
  assert.deepEqual(pulses, [15, 15, 15]);
  assert.equal(feedback.pulse('hit', true, () => { throw new Error('not supported'); }, 200), false);
});
