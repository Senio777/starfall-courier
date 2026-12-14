import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAVE, BEST, PROFILE, read, write, writeCheckpoint, exportBackup, importBackup } from '../src/storage.ts';
import { createProgression, createRun, serializeRun } from '../src/simulation.ts';
import { CAREER, createCareer, recordRun } from '../src/career.ts';
import { NIGHTBOOK, beginTrail, createNightbook, sampleTrail } from '../src/nightbook.ts';
import { METRICS, createMetrics, beginMetrics, recordRelicChoice, recordSession } from '../src/telemetry.ts';

class MemoryStorage {
  values = new Map<string, string>();
  writes = 0;
  failWriteAt = -1;
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (++this.writes === this.failWriteAt) throw new Error('quota');
    this.values.set(key, value);
  }
  removeItem(key: string) {
    if (++this.writes === this.failWriteAt) throw new Error('quota');
    this.values.delete(key);
  }
}

function populatedStorage() {
  const storage = new MemoryStorage();
  storage.values.set(SAVE, serializeRun(createRun(42)));
  storage.values.set(PROFILE, JSON.stringify({ ...createProgression(), stamps: 17 }));
  storage.values.set(BEST, '71');
  storage.values.set('unrelated-setting', 'private');
  return storage;
}

test('backup round trip preserves the existing save keys and excludes unrelated storage', () => {
  const source = populatedStorage();
  const raw = exportBackup(source);
  const backup = JSON.parse(raw);
  assert.equal(backup.schema, 'starfall-courier-backup');
  assert.equal(backup.version, 4);
  assert.ok(Number.isFinite(Date.parse(backup.exportedAt)));
  assert.deepEqual(Object.keys(backup.values).sort(), [SAVE, BEST, PROFILE, CAREER, NIGHTBOOK, METRICS].sort());
  assert.ok(!raw.includes('private'));
  const target = new MemoryStorage();
  target.values.set('unrelated-setting', 'keep');
  assert.equal(importBackup(raw, target).ok, true);
  for (const key of [SAVE, BEST, PROFILE, CAREER, NIGHTBOOK, METRICS]) assert.equal(target.getItem(key), source.getItem(key));
  assert.equal(target.getItem('unrelated-setting'), 'keep');
});

test('invalid imported profiles cannot silently reset stamps or partially replace a run', () => {
  const target = populatedStorage();
  const original = new Map(target.values);
  const backup = JSON.parse(exportBackup(target));
  backup.values[SAVE] = serializeRun(createRun(999));
  for (const profile of [
    { version: 1, stamps: 0 },
    { ...createProgression(), stamps: -1 },
    { ...createProgression(), upgrades: { lamp: 99, courier: 0, firefly: 0 } },
    { ...createProgression(), runs: Number.MAX_SAFE_INTEGER + 1 }
  ]) {
    backup.values[PROFILE] = JSON.stringify(profile);
    assert.equal(importBackup(JSON.stringify(backup), target).ok, false);
    assert.deepEqual(target.values, original);
  }
  assert.equal(target.writes, 0);
});

test('invalid run, best score, schema, missing values and oversized files leave all keys intact', () => {
  const target = populatedStorage();
  const original = new Map(target.values);
  const valid = JSON.parse(exportBackup(target));
  const invalid = [
    'broken', 'null', JSON.stringify({ ...valid, version: 99 }),
    JSON.stringify({ ...valid, values: { ...valid.values, [SAVE]: '{"version":1,"state":{}}' } }),
    JSON.stringify({ ...valid, values: { ...valid.values, [BEST]: '-1' } }),
    JSON.stringify({ ...valid, values: { ...valid.values, [BEST]: 'Infinity' } }),
    JSON.stringify({ ...valid, values: { [SAVE]: null } }),
    JSON.stringify({ ...valid, values: { ...valid.values, unknown: 'data' } }),
    ' '.repeat(2_000_001)
  ];
  for (const raw of invalid) {
    assert.equal(importBackup(raw, target).ok, false);
    assert.deepEqual(target.values, original);
  }
  assert.equal(target.writes, 0);
});

test('a failed multi-key import restores keys already changed, including absent keys', () => {
  const source = populatedStorage();
  const target = new MemoryStorage();
  target.values.set(PROFILE, JSON.stringify(createProgression()));
  target.values.set('unrelated-setting', 'keep');
  const original = new Map(target.values);
  target.failWriteAt = 2;
  const result = importBackup(exportBackup(source), target);
  assert.equal(result.ok, false);
  assert.match(result.message, /失败|无法/);
  assert.deepEqual(target.values, original);
});

test('null records intentionally restore an empty save without touching other keys', () => {
  const source = new MemoryStorage();
  const target = populatedStorage();
  assert.equal(importBackup(exportBackup(source), target).ok, true);
  for (const key of [SAVE, BEST, PROFILE, CAREER, NIGHTBOOK, METRICS]) assert.equal(target.getItem(key), null);
  assert.equal(target.getItem('unrelated-setting'), 'private');
});

test('legacy backup restores the three original keys and preserves an existing career', () => {
  const source = populatedStorage();
  const legacy = { schema: 'starfall-courier-backup', version: 1, exportedAt: '2026-12-14T04:00:00Z', values: Object.fromEntries([SAVE, BEST, PROFILE].map(key => [key, source.getItem(key)])) };
  const target = new MemoryStorage();
  const career = JSON.stringify(createCareer());
  target.values.set(CAREER, career);
  assert.equal(importBackup(JSON.stringify(legacy), target).ok, true);
  assert.equal(target.getItem(CAREER), career);
  for (const key of [SAVE, BEST, PROFILE]) assert.equal(target.getItem(key), source.getItem(key));
});

test('version two includes validated career and rolls back a failure while writing its fourth key', () => {
  const source = populatedStorage();
  source.values.set(CAREER, JSON.stringify(recordRun(createCareer(), { id: 'career-1', endedAt: '2026-12-14T04:00:00Z', result: 'lost', lantern: 'ember', route: 'meadow', elapsed: 50, score: 10, kills: 4, level: 2, beacons: 1, eliteKills: 0, comboBest: 2, relics: ['heart'], awakenings: [], upgrades: { heal: 1 } }).career));
  const target = new MemoryStorage();
  target.values.set(CAREER, JSON.stringify(createCareer()));
  const before = new Map(target.values);
  target.failWriteAt = 4;
  const versionTwo = JSON.parse(exportBackup(source)); versionTwo.version = 2; delete versionTwo.values[NIGHTBOOK]; delete versionTwo.values[METRICS];
  assert.equal(importBackup(JSON.stringify(versionTwo), target).ok, false);
  assert.deepEqual(target.values, before);
  const valid = versionTwo;
  valid.values[CAREER] = JSON.stringify({ ...createCareer(), title: 'first_win' });
  const rejecting = populatedStorage(), original = new Map(rejecting.values);
  assert.equal(importBackup(JSON.stringify(valid), rejecting).ok, false);
  assert.deepEqual(rejecting.values, original);
});

test('profile settlement receipt remains strictly optional and cannot bypass backup profile validation', () => {
  const source = populatedStorage();
  source.values.set(PROFILE, JSON.stringify({ ...createProgression(), stamps: 19, lastSettledRunId: 'adventure-session-1' }));
  const target = new MemoryStorage();
  assert.equal(importBackup(exportBackup(source), target).ok, true);
  assert.equal(target.getItem(PROFILE), source.getItem(PROFILE));
  const bad = JSON.parse(exportBackup(source));
  for (const invalid of ['', 'short', 7, null, 'x'.repeat(161)]) {
    bad.values[PROFILE] = JSON.stringify({ ...createProgression(), lastSettledRunId: invalid });
    assert.equal(importBackup(JSON.stringify(bad), target).ok, false);
  }
});

test('import restores even the career key that was changed immediately before storage threw', () => {
  const source = populatedStorage();
  source.values.set(CAREER, JSON.stringify(createCareer()));
  const values = new Map<string, string>([[CAREER, 'original unreadable local career'], [BEST, '3']]);
  const original = new Map(values);
  let rejected = false;
  const target = {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) {
      values.set(key, value);
      if (key === CAREER && !rejected) { rejected = true; throw new Error('write completed before storage error'); }
    },
    removeItem(key: string) { values.delete(key); }
  };
  assert.equal(importBackup(exportBackup(source), target).ok, false);
  assert.deepEqual(values, original);
});

test('a complete version-two settlement can atomically clear the checkpoint and store postage, best score and career', () => {
  const career = recordRun(createCareer(), { id: 'session-settlement-1', endedAt: '2026-12-14T04:00:00Z', result: 'won', lantern: 'guardian', route: 'meadow', elapsed: 74, score: 1001, kills: 30, level: 6, beacons: 3, eliteKills: 2, comboBest: 20, relics: ['heart'], awakenings: [], upgrades: { heal: 1 } }).career;
  const values = { [SAVE]: null, [BEST]: '1001', [PROFILE]: JSON.stringify({ ...createProgression(), stamps: 22, runs: 1, lastSettledRunId: 'session-settlement-1' }), [CAREER]: JSON.stringify(career) };
  const raw = JSON.stringify({ schema: 'starfall-courier-backup', version: 2, exportedAt: '2026-12-14T04:00:00Z', values });
  const target = populatedStorage();
  const before = new Map(target.values);
  target.failWriteAt = 4;
  assert.equal(importBackup(raw, target).ok, false);
  assert.deepEqual(target.values, before, 'cleared SAVE and updated PROFILE/BEST must all roll back on failed career write');
  target.failWriteAt = -1;
  assert.equal(importBackup(raw, target).ok, true);
  for (const [key, value] of Object.entries(values)) assert.equal(target.getItem(key), value);
});

test('storage errors report failure and do not produce a misleading empty backup', () => {
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); }
  };
  assert.equal(read(SAVE, blocked), null);
  assert.equal(write(SAVE, 'value', blocked), false);
  assert.equal(write(SAVE, null, blocked), false);
  assert.throws(() => exportBackup(blocked));
  assert.equal(importBackup(exportBackup(populatedStorage()), blocked).ok, false);
});

test('version three exports bounded current and previous journeys with collected letters as a fifth key', () => {
  const source = populatedStorage();
  const run = createRun(12, undefined, { runId: 'current-trail-session' });
  const book = beginTrail(createNightbook(), run, '2026-12-14');
  book.unlockedLetters.push('storm');
  source.values.set(NIGHTBOOK, JSON.stringify(book));
  const exported = JSON.parse(exportBackup(source));
  exported.version = 3; delete exported.values[METRICS];
  assert.equal(exported.version, 3);
  assert.equal(Object.keys(exported.values).length, 5);
  const target = new MemoryStorage();
  assert.equal(importBackup(JSON.stringify(exported), target).ok, true);
  assert.equal(target.getItem(NIGHTBOOK), source.getItem(NIGHTBOOK));
  const original = new Map(target.values);
  exported.values[NIGHTBOOK] = JSON.stringify({ ...book, unlockedLetters: ['unknown'] });
  assert.equal(importBackup(JSON.stringify(exported), target).ok, false);
  assert.deepEqual(target.values, original);
});

test('version-one and version-two imports keep the installed nightbook untouched', () => {
  const source = populatedStorage();
  const existing = JSON.stringify({ ...createNightbook(), unlockedLetters: ['guardian'] });
  for (const version of [1, 2]) {
    const keys = version === 1 ? [SAVE, BEST, PROFILE] : [SAVE, BEST, PROFILE, CAREER];
    const raw = JSON.stringify({ schema: 'starfall-courier-backup', version, exportedAt: '2026-12-14T04:00:00Z', values: Object.fromEntries(keys.map(key => [key, source.getItem(key)])) });
    const target = populatedStorage(); target.values.set(NIGHTBOOK, existing);
    assert.equal(importBackup(raw, target).ok, true);
    assert.equal(target.getItem(NIGHTBOOK), existing);
  }
});

test('failed fifth-key settlement rolls back checkpoint, postage, best score, career and the attempted nightbook write', () => {
  const source = populatedStorage();
  source.values.set(CAREER, JSON.stringify(createCareer()));
  source.values.set(NIGHTBOOK, JSON.stringify({ ...createNightbook(), unlockedLetters: ['storm'] }));
  const original = new Map<string, string>([[SAVE, serializeRun(createRun(18))], [NIGHTBOOK, JSON.stringify(createNightbook())]]);
  const values = new Map(original); let rejected = false;
  const target = {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) {
      values.set(key, value);
      if (key === NIGHTBOOK && !rejected) { rejected = true; throw new Error('changed fifth key before quota error'); }
    },
    removeItem(key: string) { values.delete(key); }
  };
  const raw = JSON.parse(exportBackup(source)); raw.values[SAVE] = null;
  assert.equal(importBackup(JSON.stringify(raw), target).ok, false);
  assert.deepEqual(values, original);
});

test('checkpoint validates the run/trail pair before writing either key', () => {
  const target = populatedStorage(), before = new Map(target.values);
  const run = createRun(20, undefined, { runId: 'checkpoint-session' });
  const book = beginTrail(createNightbook(), run);
  for (const [runRaw, bookRaw] of [
    ['broken', JSON.stringify(book)],
    [serializeRun(run), '{}'],
    [serializeRun(run), JSON.stringify(beginTrail(createNightbook(), createRun(21, undefined, { runId: 'unrelated-session' })))],
    [serializeRun(run), JSON.stringify({ ...book, currentTrail: { ...book.currentTrail, lantern: 'storm' } })]
  ]) assert.equal(writeCheckpoint(runRaw, bookRaw, target), false);
  assert.deepEqual(target.values, before);
  assert.equal(target.writes, 0);
  assert.equal(writeCheckpoint(serializeRun(run), JSON.stringify(book), target), true);
  assert.equal(target.getItem(SAVE), serializeRun(run));
  assert.equal(target.getItem(NIGHTBOOK), JSON.stringify(book));
});

test('checkpoint write failures restore both run and trail, including a setter that changes then throws', () => {
  const run = createRun(30, undefined, { runId: 'next-checkpoint-session' });
  const bookRaw = JSON.stringify(beginTrail(createNightbook(), run)), runRaw = serializeRun(run);
  for (const failKey of [SAVE, NIGHTBOOK]) {
    for (const mutateFirst of [false, true]) {
      const initial = populatedStorage(); initial.values.set(NIGHTBOOK, JSON.stringify(createNightbook()));
      const values = new Map(initial.values), before = new Map(values); let failed = false;
      const storage = {
        getItem(key: string) { return values.get(key) ?? null; },
        setItem(key: string, value: string) {
          if (key === failKey && !failed) {
            failed = true;
            if (mutateFirst) values.set(key, value);
            throw new Error('checkpoint quota error');
          }
          values.set(key, value);
        },
        removeItem(key: string) { values.delete(key); }
      };
      assert.equal(writeCheckpoint(runRaw, bookRaw, storage), false);
      assert.deepEqual(values, before, `${failKey}: mutateFirst=${mutateFirst}`);
    }
  }
});

test('checkpoint rejects future trajectory points until an older restored journey trims them', () => {
  const target = populatedStorage(), before = new Map(target.values);
  const run = createRun(40, undefined, { runId: 'rewound-checkpoint-run' });
  let book = beginTrail(createNightbook(), run, '2026-12-14');
  run.elapsed = 4; run.player.x = 800;
  book = sampleTrail(book, run);
  run.elapsed = 2; run.player.x = 700;
  assert.equal(writeCheckpoint(serializeRun(run), JSON.stringify(book), target), false);
  assert.deepEqual(target.values, before);
  assert.equal(target.writes, 0);
  const repaired = beginTrail(book, run);
  assert.equal(writeCheckpoint(serializeRun(run), JSON.stringify(repaired), target), true);
  assert.equal(JSON.parse(target.getItem(NIGHTBOOK)!).currentTrail.points.at(-1).t, 0);
  const tolerance = structuredClone(repaired);
  tolerance.currentTrail!.points.push({ t: 2.001, x: 700, y: 760 });
  assert.equal(writeCheckpoint(serializeRun(run), JSON.stringify(tolerance), target), true, 'rounding may place a trail endpoint at most one millisecond ahead');
  tolerance.currentTrail!.points.at(-1)!.t = 2.002;
  assert.equal(writeCheckpoint(serializeRun(run), JSON.stringify(tolerance), target), false);
});

test('version four includes exact local statistics and old backups retain installed measurements', () => {
  const source = populatedStorage();
  const run = createRun(60, undefined, { runId: 'metrics-backup-run' });
  let metrics = beginMetrics(createMetrics(), run.adventure.id);
  metrics = recordRelicChoice(metrics, run.adventure.id, 1, ['prism', 'heart'], 'heart').metrics;
  run.status = 'lost'; run.elapsed = 61; run.beacons[0].lit = true;
  metrics = recordSession(metrics, run).metrics;
  source.values.set(METRICS, JSON.stringify(metrics));
  const raw = exportBackup(source), decoded = JSON.parse(raw);
  assert.equal(decoded.version, 4); assert.equal(Object.keys(decoded.values).length, 6);
  const target = populatedStorage();
  assert.equal(importBackup(raw, target).ok, true);
  assert.equal(target.getItem(METRICS), source.getItem(METRICS));
  for (const version of [1, 2, 3]) {
    const keys = version === 1 ? [SAVE, BEST, PROFILE] : version === 2 ? [SAVE, BEST, PROFILE, CAREER] : [SAVE, BEST, PROFILE, CAREER, NIGHTBOOK];
    const legacy = { schema: 'starfall-courier-backup', version, exportedAt: '2026-12-14T04:00:00Z', values: Object.fromEntries(keys.map(key => [key, source.getItem(key)])) };
    assert.equal(importBackup(JSON.stringify(legacy), target).ok, true);
    assert.equal(target.getItem(METRICS), source.getItem(METRICS), `legacy v${version} must not erase measurements`);
  }
  decoded.values[METRICS] = JSON.stringify({ ...metrics, sessions: 99 });
  const before = new Map(target.values);
  assert.equal(importBackup(JSON.stringify(decoded), target).ok, false);
  assert.deepEqual(target.values, before);
});

test('failed sixth-key settlement restores every attempted key including changed statistics', () => {
  const source = populatedStorage(); source.values.set(CAREER, JSON.stringify(createCareer())); source.values.set(NIGHTBOOK, JSON.stringify(createNightbook()));
  const run = createRun(70, undefined, { runId: 'metrics-sixth-key' }); run.status = 'lost'; run.elapsed = 90;
  const metrics = recordSession(beginMetrics(createMetrics(), run.adventure.id), run).metrics;
  source.values.set(METRICS, JSON.stringify(metrics));
  const raw = JSON.parse(exportBackup(source)); raw.values[SAVE] = null;
  const initial = populatedStorage(); initial.values.set(METRICS, JSON.stringify(createMetrics()));
  const values = new Map(initial.values), before = new Map(values); let rejected = false;
  const storage = {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { values.set(key, value); if (key === METRICS && !rejected) { rejected = true; throw new Error('changed sixth key then failed'); } },
    removeItem(key: string) { values.delete(key); }
  };
  assert.equal(importBackup(JSON.stringify(raw), storage).ok, false);
  assert.equal(rejected, true); assert.deepEqual(values, before);
  assert.equal(importBackup(JSON.stringify(raw), storage).ok, true);
  assert.equal(JSON.parse(values.get(METRICS)!).sessions, 1);
});

test('three-key checkpoint validates the matching metrics session and rolls back a failed accepted relic choice', () => {
  const run = createRun(80, undefined, { runId: 'metrics-checkpoint-run' });
  const book = beginTrail(createNightbook(), run), metrics = beginMetrics(createMetrics(), run.adventure.id);
  const runRaw = serializeRun(run), bookRaw = JSON.stringify(book);
  const target = populatedStorage(), before = new Map(target.values);
  assert.equal(writeCheckpoint(runRaw, bookRaw, target, 'broken'), false);
  assert.equal(writeCheckpoint(runRaw, bookRaw, target, JSON.stringify(beginMetrics(createMetrics(), 'different-session'))), false);
  assert.deepEqual(target.values, before); assert.equal(target.writes, 0);
  assert.equal(writeCheckpoint(runRaw, bookRaw, target, JSON.stringify(metrics)), true);
  const chosen = recordRelicChoice(metrics, run.adventure.id, 1, ['heart', 'prism'], 'prism').metrics;
  run.beacons[0].lit = true; run.expedition.relics.push('prism');
  const values = new Map(target.values), prior = new Map(values); let rejected = false;
  const storage = {
    getItem(key: string) { return values.get(key) ?? null; },
    setItem(key: string, value: string) { values.set(key, value); if (key === METRICS && !rejected) { rejected = true; throw new Error('metrics checkpoint failed'); } },
    removeItem(key: string) { values.delete(key); }
  };
  assert.equal(writeCheckpoint(serializeRun(run), bookRaw, storage, JSON.stringify(chosen)), false);
  assert.deepEqual(values, prior, 'accepted choice, old checkpoint and local counters stay paired');
  assert.equal(writeCheckpoint(serializeRun(run), bookRaw, storage, JSON.stringify(chosen)), true);
  assert.equal(JSON.parse(values.get(METRICS)!).relics.prism.chosen, 1);
});
