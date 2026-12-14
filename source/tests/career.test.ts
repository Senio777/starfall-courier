import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCareer, parseCareer, validateCareer, recordRun, selectTitle, achievementProgress, ACHIEVEMENTS, type CareerSummary } from '../src/career.ts';

function summary(id = 'run-0001', overrides: Partial<CareerSummary> = {}): CareerSummary {
  return { id, endedAt: '2026-12-14T04:00:00.000Z', result: 'lost', lantern: 'ember', route: 'meadow', elapsed: 71.5, score: 278,
    kills: 17, level: 5, beacons: 1, eliteKills: 2, comboBest: 8, relics: ['heart'], awakenings: [], upgrades: { heal: 2, power: 1 }, ...overrides };
}

test('a failed expedition records discoveries and progress while a stable receipt prevents duplicate settlement', () => {
  const before = createCareer(), snapshot = JSON.stringify(before);
  const recorded = recordRun(before, summary());
  assert.equal(JSON.stringify(before), snapshot, 'the input career stays immutable');
  assert.equal(recorded.recorded, true);
  assert.equal(recorded.career.runs, 1);
  assert.equal(recorded.career.wins, 0);
  assert.equal(recorded.career.kills, 17);
  assert.deepEqual(recorded.career.discoveries.relics, ['heart']);
  assert.deepEqual(recorded.added, ['first_beacon']);
  assert.equal(achievementProgress(recorded.career, 'first_win').current, 0);
  const duplicate = recordRun(recorded.career, summary());
  assert.equal(duplicate.recorded, false);
  assert.deepEqual(duplicate.added, []);
  assert.deepEqual(duplicate.career, recorded.career);
});

test('separate expedition identities record independently and history trimming does not prune receipts', () => {
  let career = createCareer();
  for (let i = 0; i < 15; i++) career = recordRun(career, summary(`run-${i.toString().padStart(4, '0')}`)).career;
  assert.equal(career.runs, 15);
  assert.equal(career.history.length, 12);
  assert.equal(career.history[0].id, 'run-0014');
  assert.equal(career.history.at(-1)?.id, 'run-0003');
  const old = recordRun(career, summary('run-0000'));
  assert.equal(old.recorded, false);
  assert.equal(old.career.runs, 15);
  assert.equal(career.recordedRunIds.length, 15);
});

test('three lantern wins and unioned collections unlock eight permanent cosmetic achievements', () => {
  let career = createCareer();
  career = recordRun(career, summary('win-ember', { result: 'won', beacons: 3, kills: 30, relics: ['prism', 'hourglass', 'clover'], awakenings: ['storm'], comboBest: 20, eliteKills: 4 })).career;
  career = recordRun(career, summary('win-storm', { lantern: 'storm', result: 'won', beacons: 3, relics: ['heart', 'feather', 'shell'], awakenings: ['frost'], eliteKills: 4 })).career;
  const final = recordRun(career, summary('win-guardian', { lantern: 'guardian', route: 'eclipse', result: 'won', beacons: 3, awakenings: ['solar'], eliteKills: 2 }));
  assert.equal(final.career.unlocked.length, Object.keys(ACHIEVEMENTS).length);
  assert.equal(final.career.wins, 3);
  assert.equal(final.career.eliteKills, 10);
  assert.equal(final.career.discoveries.relics.length, 6);
  assert.equal(final.career.discoveries.awakenings.length, 3);
  assert.equal(final.career.discoveries.lanternWins.length, 3);
  assert.equal(achievementProgress(final.career, 'elite_hunter').target, 10);
  assert.equal(achievementProgress(final.career, 'relic_collector').complete, true);
  assert.equal(achievementProgress(final.career, 'eclipse_win').complete, true);
});

test('only unlocked titles can be selected and later achievements do not replace the selected title', () => {
  const empty = createCareer();
  assert.equal(selectTitle(empty, 'eclipse_win').title, null);
  let career = recordRun(empty, summary()).career;
  career = selectTitle(career, 'first_beacon');
  assert.equal(career.title, 'first_beacon');
  career = recordRun(career, summary('run-won-1', { result: 'won', beacons: 3 })).career;
  assert.equal(career.title, 'first_beacon');
  assert.equal(selectTitle(career, null).title, null);
  assert.notEqual(selectTitle(career, 'first_win'), career);
});

test('strict career decoding round-trips all stored records while local malformed data falls back safely', () => {
  const career = recordRun(createCareer(), summary()).career;
  assert.deepEqual(validateCareer(JSON.stringify(career)), career);
  assert.deepEqual(parseCareer(JSON.stringify(career)), career);
  assert.deepEqual(parseCareer(null), createCareer());
  assert.equal(validateCareer(null), null);
  assert.deepEqual(parseCareer('bad json'), createCareer());
});

test('invalid nested records, receipt IDs, ranks and titles fail strict decoding', () => {
  const source = recordRun(createCareer(), summary()).career;
  const invalid = [
    (value: any) => value.runs = -1,
    (value: any) => value.wins = Number.MAX_SAFE_INTEGER + 1,
    (value: any) => value.title = 'eclipse_win',
    (value: any) => value.discoveries.relics = ['heart', 'heart'],
    (value: any) => value.recordedRunIds.push('run-0001'),
    (value: any) => value.history[0].result = 'playing',
    (value: any) => value.history[0].lantern = 'unknown',
    (value: any) => value.history[0].elapsed = Infinity,
    (value: any) => value.history[0].upgrades.power = 900,
    (value: any) => value.history[0].endedAt = 'not a date',
    (value: any) => value.history[0].id = 'not-receipted',
    (value: any) => value.history = [...value.history, ...value.history],
    (value: any) => value.unlocked = ['unknown']
  ];
  for (const mutate of invalid) {
    const candidate = structuredClone(source); mutate(candidate);
    assert.equal(validateCareer(JSON.stringify(candidate)), null);
  }
});

test('invalid or unfinished summaries never mutate totals or create an unlock', () => {
  const career = createCareer();
  for (const candidate of [summary('', {}), summary('bad', { result: 'playing' as any }), summary('bad', { beacons: 4 }), summary('bad', { upgrades: { power: 99 } })]) {
    const result = recordRun(career, candidate);
    assert.equal(result.recorded, false);
    assert.deepEqual(result.career, career);
    assert.deepEqual(result.added, []);
  }
});

test('optional focus and encounter details survive a strict history round trip', () => {
  const career = recordRun(createCareer(), summary('run:optional-details', { focus: 'frost', encounters: 2 })).career;
  const parsed = validateCareer(JSON.stringify(career));
  assert.equal(parsed?.history[0].focus, 'frost');
  assert.equal(parsed?.history[0].encounters, 2);
  assert.equal(validateCareer(JSON.stringify({ ...career, history: [{ ...career.history[0], encounters: 3 }] })), null);
});
