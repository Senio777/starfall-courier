import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, step } from '../src/simulation.ts';
import { beginMetrics, createMetrics, recordSession, validateMetrics } from '../src/telemetry.ts';
import { createCareer, recordRun, validateCareer, type CareerSummary } from '../src/career.ts';

const idle = { x: 0, y: 0, dash: false };

test('a frame crossing dawn ends immediately at the exact deadline without another movement step', () => {
  for (const dt of [1 / 30, 1 / 60, .1]) {
    const run = createRun(2); run.elapsed = 179.99;
    const position = { x: run.player.x, y: run.player.y };
    step(run, { x: 1, y: 0, dash: false }, dt);
    assert.equal(run.status, 'lost');
    assert.equal(run.elapsed, 180, `terminal elapsed is bounded after a ${dt}s frame`);
    assert.deepEqual({ x: run.player.x, y: run.player.y }, position);
    step(run, idle, dt);
    assert.equal(run.elapsed, 180, 'a terminal run cannot keep accumulating time');
  }
});

test('an actual dawn loss is accepted by both local metrics and career storage', () => {
  const run = createRun(2, undefined, { runId: 'deadline-regression-v07' });
  const metrics = beginMetrics(createMetrics(), run.adventure.id);
  run.elapsed = 179.99; run.beacons[0].lit = true;
  step(run, idle, 1 / 30);
  assert.equal(run.status, 'lost');
  const summary: CareerSummary = {
    id: run.adventure.id, endedAt: '2026-12-14T00:00:00.000Z', result: 'lost',
    lantern: run.expedition.lantern, route: run.expedition.route,
    elapsed: run.elapsed, score: 0, kills: run.kills, level: run.level,
    beacons: run.beacons.filter(beacon => beacon.lit).length, eliteKills: run.expedition.eliteKills,
    comboBest: run.comboBest, relics: [...run.expedition.relics], awakenings: [...run.expedition.awakenings],
    upgrades: { ...run.upgrades }
  };
  const recordedMetrics = recordSession(metrics, run), recordedCareer = recordRun(createCareer(), summary);
  assert.deepEqual({ metrics: recordedMetrics.recorded, career: recordedCareer.recorded }, { metrics: true, career: true });
  assert.equal(recordedMetrics.metrics.deaths.from90, 1);
  assert.equal(recordedMetrics.metrics.totalBeacons, 1);
  assert.equal(recordedCareer.career.history[0].elapsed, 180);
  assert.ok(validateMetrics(JSON.stringify(recordedMetrics.metrics)));
  assert.ok(validateCareer(JSON.stringify(recordedCareer.career)));
});

test('the deadline normalization preserves normal timing and does not end a run before dawn', () => {
  const run = createRun(2); run.nextSpawn = 1000; run.elapsed = 179.96;
  step(run, idle, 1 / 30);
  assert.equal(run.status, 'playing');
  assert.ok(Math.abs(run.elapsed - 179.99333333333334) < 1e-12);
  step(run, idle, 1 / 30);
  assert.equal(run.status, 'lost');
  assert.equal(run.elapsed, 180);
});
