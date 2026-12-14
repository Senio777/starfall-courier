import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/simulation.ts';
import { createMetrics, beginMetrics, recordRelicChoice, recordSession, validateMetrics, parseMetrics, metricsMarkup, MAX_METRIC_RECEIPTS } from '../src/telemetry.ts';

test('death distribution uses exact boundaries and average towers includes every finished run', () => {
  let metrics = createMetrics();
  const times = [0, 29.999, 30, 59.999, 60, 89.999, 90, 180];
  times.forEach((elapsed, index) => {
    const run = createRun(index, undefined, { runId: `metrics-loss-${index}` }); run.elapsed = elapsed; run.status = 'lost'; run.beacons[0].lit = true;
    metrics = recordSession(beginMetrics(metrics, run.adventure.id), run).metrics;
  });
  const win = createRun(99, undefined, { runId: 'metrics-win-first' }); win.elapsed = 130; win.status = 'won'; win.beacons.forEach(beacon => { beacon.lit = true; });
  metrics = recordSession(beginMetrics(metrics, win.adventure.id), win).metrics;
  assert.deepEqual(metrics.deaths, { under30: 2, from30to60: 2, from60to90: 2, from90: 2 });
  assert.equal(metrics.wins, 1); assert.equal(metrics.losses, 8); assert.equal(metrics.sessions, 9); assert.equal(metrics.totalBeacons, 11);
  assert.match(metricsMarkup(metrics), /1\.22/);
});

test('only accepted relic decisions count and each tower decision is idempotent', () => {
  const runId = 'metrics-choice-test'; let metrics = beginMetrics(createMetrics(), runId);
  assert.equal(metrics.relics.prism.offered, 0, 'opening an offer records nothing');
  const picked = recordRelicChoice(metrics, runId, 1, ['prism', 'heart', 'shell'], 'prism');
  assert.equal(picked.recorded, true); metrics = picked.metrics;
  assert.deepEqual(metrics.relics.prism, { offered: 1, chosen: 1, passed: 0 });
  assert.deepEqual(metrics.relics.heart, { offered: 1, chosen: 0, passed: 1 });
  assert.deepEqual(metrics.relics.feather, { offered: 0, chosen: 0, passed: 0 });
  assert.equal(recordRelicChoice(metrics, runId, 1, ['prism', 'heart', 'shell'], 'prism').metrics, metrics);
  assert.equal(recordRelicChoice(metrics, runId, 1, ['prism', 'heart', 'shell'], 'heart').metrics, metrics);
  assert.equal(recordRelicChoice(metrics, runId, 2, ['prism', 'heart'], 'shell').metrics, metrics);
  assert.equal(recordRelicChoice(metrics, runId, 2, ['heart', 'heart'], 'heart').metrics, metrics);
  assert.equal(recordRelicChoice(metrics, 'other-journey', 2, ['heart'], 'heart').metrics, metrics);
  assert.equal(recordRelicChoice(metrics, runId, 0, ['heart'], 'heart').metrics, metrics);
  assert.equal(recordRelicChoice(metrics, runId, 2, ['heart'], 'heart').recorded, true, 'a legitimate final single offer is supported');
});

test('ending once records only this update and cannot duplicate completion on retry', () => {
  const run = createRun(42, undefined, { runId: 'metrics-session-42' });
  let metrics = createMetrics();
  assert.equal(recordSession(metrics, run).recorded, false);
  metrics = beginMetrics(metrics, run.adventure.id);
  assert.equal(beginMetrics(metrics, run.adventure.id), metrics);
  assert.equal(recordSession(metrics, run).recorded, false, 'a live trip is not a death');
  run.status = 'won'; assert.equal(recordSession(metrics, run).recorded, false, 'an impossible zero-tower win is not a real outcome');
  run.status = 'lost'; run.elapsed = 22;
  const ended = recordSession(metrics, run); assert.equal(ended.recorded, true); metrics = ended.metrics;
  assert.equal(metrics.current, null); assert.equal(metrics.sessions, 1);
  assert.equal(recordSession(metrics, run).metrics, metrics);
  assert.equal(beginMetrics(metrics, run.adventure.id), metrics, 'a remembered terminal id cannot open a new telemetry session');
  assert.equal(createMetrics().sessions, 0, 'past career counts are not imported into new measurements');
});

test('abandoning a trip preserves its accepted relic choices but adds no invented loss', () => {
  let metrics = beginMetrics(createMetrics(), 'metrics-abandoned');
  metrics = recordRelicChoice(metrics, 'metrics-abandoned', 1, ['prism', 'heart'], 'heart').metrics;
  metrics = beginMetrics(metrics, 'metrics-next-trip');
  assert.equal(metrics.sessions, 0); assert.equal(metrics.relics.heart.chosen, 1); assert.deepEqual(metrics.current, { runId: 'metrics-next-trip', decisions: [] });
  assert.equal(recordRelicChoice(metrics, 'metrics-next-trip', 1, ['prism', 'heart'], 'prism').recorded, true);
});

test('strict metrics parsing rejects inconsistent totals, unknown relics and forged decision states', () => {
  const metrics = beginMetrics(createMetrics(), 'metrics-validation');
  assert.deepEqual(validateMetrics(JSON.stringify(metrics)), metrics);
  const corrupt = [
    { ...metrics, sessions: 1 }, { ...metrics, totalBeacons: 1 },
    { ...metrics, deaths: { ...metrics.deaths, under30: -1 } },
    { ...metrics, relics: { ...metrics.relics, forged: { offered: 0, chosen: 0, passed: 0 } } },
    { ...metrics, relics: { ...metrics.relics, prism: { offered: 1, chosen: 1, passed: 1 } } },
    { ...metrics, current: { runId: 'short', decisions: [] } },
    { ...metrics, current: { runId: 'metrics-validation', decisions: [{ slot: 1, offered: ['prism'], selected: 'heart' }] } },
    { ...metrics, current: { runId: 'metrics-validation', decisions: [{ slot: 1, offered: ['prism'], selected: 'prism' }] } },
    { ...metrics, completedIds: ['metrics-validation'] }
  ];
  for (const invalid of corrupt) assert.equal(validateMetrics(JSON.stringify(invalid)), null);
  assert.equal(validateMetrics(' '.repeat(60_001)), null);
  assert.deepEqual(parseMetrics('broken'), createMetrics());
});

test('terminal receipts stay bounded while cumulative metrics remain exact', () => {
  let metrics = createMetrics();
  for (let index = 0; index < MAX_METRIC_RECEIPTS + 10; index++) {
    const run = createRun(index, undefined, { runId: `metrics-bounded-${index}` }); run.status = 'lost'; run.elapsed = 100;
    metrics = recordSession(beginMetrics(metrics, run.adventure.id), run).metrics;
  }
  assert.equal(metrics.completedIds.length, MAX_METRIC_RECEIPTS); assert.equal(metrics.sessions, MAX_METRIC_RECEIPTS + 10);
  assert.equal(metrics.deaths.from90, MAX_METRIC_RECEIPTS + 10); assert.ok(validateMetrics(JSON.stringify(metrics)));
  assert.ok(metricsMarkup(metrics).includes('没有上传'));
});
