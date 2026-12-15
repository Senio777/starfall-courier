import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/simulation.ts';
import {
  NIGHTBOOK, MAX_TRAIL_POINTS, LETTERS, createNightbook, parseNightbook, validateNightbook,
  localDateKey, dailySeed, beginTrail, sampleTrail, recordNightbook, letterFragments, postcardNote, closingNote
} from '../src/nightbook.ts';

test('daily maps use local calendar dates and stable seeds, without run identity collisions', () => {
  assert.equal(localDateKey(new Date(2026, 11, 14, 0, 1)), '2026-12-14');
  assert.equal(localDateKey(new Date(2026, 11, 14, 23, 59)), '2026-12-14');
  const seed = dailySeed('2026-12-14');
  assert.equal(seed, dailySeed('2026-12-14'));
  assert.notEqual(seed, dailySeed('2026-12-15'));
  const first = createRun(seed, undefined, { runId: 'daily-first-session' });
  const second = createRun(seed, undefined, { runId: 'daily-second-session' });
  assert.deepEqual(first.adventure.sites, second.adventure.sites);
  assert.notEqual(first.adventure.id, second.adventure.id);
  for (const bad of ['2026-02-30', '2026-13-01', '2026-1-01', 'broken', '']) assert.throws(() => dailySeed(bad), RangeError);
  assert.throws(() => localDateKey(new Date(Number.NaN)), RangeError);
});

test('recording a trail samples simulation time, stays bounded, and resumes from the saved endpoint', () => {
  const run = createRun(5, undefined, { runId: 'trail-session-one' });
  const empty = createNightbook();
  let book = beginTrail(empty, run, '2026-12-14');
  assert.equal(empty.currentTrail, null);
  assert.deepEqual(book.currentTrail?.points, [{ t: 0, x: 600, y: 760 }]);
  const untouched = sampleTrail(book, run);
  assert.equal(untouched, book, 'a paused/unchanged simulation must not append points');
  run.elapsed = .399; run.player.x += 10;
  assert.equal(sampleTrail(book, run), book);
  run.elapsed = .4;
  book = sampleTrail(book, run);
  assert.equal(book.currentTrail?.points.length, 2);
  const resumed = parseNightbook(JSON.stringify(book));
  assert.deepEqual(beginTrail(resumed, run, '2026-12-14'), resumed, 'same run resumes its exact route');
  for (let frame = 25; frame <= 10800; frame++) {
    run.elapsed = frame / 60;
    run.player.x = 600 + Math.sin(run.elapsed) * 500;
    book = sampleTrail(book, run);
  }
  book = sampleTrail(book, run, true);
  assert.ok(book.currentTrail!.points.length <= MAX_TRAIL_POINTS);
  assert.equal(book.currentTrail!.points.at(-1)!.t, 180);
  assert.ok(validateNightbook(JSON.stringify(book)));
  const mismatch = createRun(6, undefined, { runId: 'unrelated-session' });
  assert.equal(sampleTrail(book, mismatch), book, 'samples cannot contaminate another run identity');
});

test('a confirmed new journey retains the abandoned route as a visual previous trail', () => {
  const first = createRun(3, undefined, { runId: 'abandoned-session' });
  let book = beginTrail(createNightbook(), first);
  first.elapsed = 8; first.player.x = 700;
  book = sampleTrail(book, first, true);
  const second = createRun(4, undefined, { runId: 'new-night-session' });
  const next = beginTrail(book, second);
  assert.equal(next.lastTrail?.runId, first.adventure.id);
  assert.equal(next.currentTrail?.runId, second.adventure.id);
  assert.equal(next.currentTrail?.points.length, 1);
  assert.deepEqual(next.unlockedLetters, []);
});

test('restoring an older same-ID checkpoint trims only future current-route samples', () => {
  const previous = createRun(3, undefined, { runId: 'previous-night-route' });
  previous.elapsed = 30; previous.status = 'lost';
  const oldBook = recordNightbook(beginTrail(createNightbook(), previous), previous).nightbook;
  const run = createRun(4, undefined, { runId: 'restored-shared-session' });
  let book = beginTrail(oldBook, run, '2026-12-14');
  book.unlockedLetters = ['storm'];
  for (const t of [.4, .8, 1.2, 1.6]) { run.elapsed = t; run.player.x = 600 + t * 100; book = sampleTrail(book, run); }
  const original = structuredClone(book);
  run.elapsed = .9; run.player.x = 690;
  const restored = beginTrail(book, run);
  assert.deepEqual(restored.currentTrail!.points.map(point => point.t), [0, .4, .8]);
  assert.equal(restored.currentTrail!.day, '2026-12-14');
  assert.deepEqual(restored.lastTrail, original.lastTrail);
  assert.deepEqual(restored.unlockedLetters, ['storm']);
  assert.deepEqual(book, original, 'rollback repair must not mutate the previously stored nightbook');
  assert.equal(beginTrail(restored, run), restored, 'normal resume after repair remains unchanged');
  run.elapsed = 1.2; run.player.x = 710;
  const continued = sampleTrail(restored, run);
  assert.equal(continued.currentTrail!.points.at(-1)!.t, 1.2);
  assert.equal(continued.currentTrail!.points.at(-1)!.x, 710, 'new samples replace the abandoned future rather than waiting for its old time');

  const partial = structuredClone(original);
  partial.currentTrail!.points = partial.currentTrail!.points.slice(2);
  run.elapsed = .3; run.player.x = 630;
  const beforeAll = beginTrail(partial, run);
  assert.deepEqual(beforeAll.currentTrail!.points, [{ t: .3, x: 630, y: 760 }], 'when all route samples were in the future, start at the actual restored position');
  assert.ok(validateNightbook(JSON.stringify(beforeAll)));

  const normal = structuredClone(beforeAll);
  run.elapsed = .3996;
  normal.currentTrail!.points = [{ t: .4, x: 640, y: 760 }];
  assert.equal(beginTrail(normal, run), normal, 'millisecond coordinate serialization must not trim an otherwise unchanged normal resume');
});

test('tower fragments track actual lit towers while only a complete victory unlocks a letter', () => {
  const run = createRun(4, undefined, { runId: 'letter-session-one', lantern: 'storm' });
  let book = beginTrail(createNightbook(), run);
  assert.deepEqual(letterFragments(run), []);
  run.beacons[2].lit = true;
  assert.deepEqual(letterFragments(run), [{ index: 2, beacon: run.beacons[2].name, text: LETTERS.storm.fragments[2] }]);
  run.status = 'lost'; run.elapsed = 80;
  const lost = recordNightbook(book, run);
  assert.equal(lost.recorded, true);
  assert.equal(lost.addedLetter, null);
  assert.equal(lost.nightbook.lastTrail?.runId, run.adventure.id);
  assert.deepEqual(lost.nightbook.unlockedLetters, []);
  assert.equal(recordNightbook(lost.nightbook, run).recorded, false, 'settlement retry cannot rewrite a saved trail');
  const win = createRun(5, undefined, { runId: 'letter-victory-one', lantern: 'storm' });
  win.beacons.forEach(beacon => { beacon.lit = true; }); win.status = 'won'; win.elapsed = 90;
  book = beginTrail(lost.nightbook, win);
  const settled = recordNightbook(book, win);
  assert.equal(settled.addedLetter, 'storm');
  assert.deepEqual(settled.nightbook.unlockedLetters, ['storm']);
  assert.equal(settled.nightbook.currentTrail, null);
  assert.equal(book.currentTrail?.runId, win.adventure.id, 'proposed settlement does not mutate active storage state');
  const falseWin = createRun(5, undefined, { runId: 'incomplete-victory' }); falseWin.status = 'won';
  assert.equal(recordNightbook(beginTrail(createNightbook(), falseWin), falseWin).recorded, false);
});

test('a playing journey cannot settle and closing notes are stable for a replayed result', () => {
  const run = createRun(8, undefined, { runId: 'still-playing-run' });
  const book = beginTrail(createNightbook(), run);
  assert.equal(recordNightbook(book, run).recorded, false);
  assert.equal(closingNote(8, 'won'), closingNote(8, 'won'));
  assert.notEqual(closingNote(8, 'won'), closingNote(8, 'lost'));
  assert.equal(typeof NIGHTBOOK, 'string');
});

test('postcard notes describe the real delivery moments and fall back when no tower was reached', () => {
  // 一次都没送到（失败局）—— 交给 closingNote 兜底，不编造送达故事
  assert.equal(postcardNote(undefined), null);
  assert.equal(postcardNote([null, null, null]), null);
  assert.equal(postcardNote([]), null);
  // 四种送达各有邮差视角的手记，且互不重复
  const notes = (['critical', 'full', 'combo', 'quiet'] as const).map(variant => postcardNote([variant]));
  notes.forEach(note => assert.equal(typeof note, 'string'));
  assert.equal(new Set(notes).size, 4, '四种送达手记必须各不相同');
  // 优先级：最惊险的一次胜出，而不是数组里的最后一次
  assert.equal(postcardNote(['quiet', 'full', 'combo', 'critical']), postcardNote(['critical']));
  assert.equal(postcardNote(['full', 'quiet', 'combo']), postcardNote(['combo']));
  assert.equal(postcardNote(['quiet', 'full']), postcardNote(['full']));
  // 与按种子随机抽的旧文案不同：同一局的手记由真实送达决定
  assert.notEqual(postcardNote(['quiet']), closingNote(8, 'won'));
});

test('nightbook validation rejects oversized, unsafe and mismatched history without partial recovery', () => {
  const run = createRun(2, undefined, { runId: 'validated-session' });
  const valid = beginTrail(createNightbook(), run, '2026-12-14');
  assert.deepEqual(validateNightbook(JSON.stringify(valid)), valid);
  const invalid = [
    { ...valid, version: 2 },
    { ...valid, unknown: true },
    { ...valid, unlockedLetters: ['storm', 'storm'] },
    { ...valid, unlockedLetters: ['unknown'] },
    { ...valid, currentTrail: { ...valid.currentTrail, runId: 'bad' } },
    { ...valid, currentTrail: { ...valid.currentTrail, day: '2026-02-30' } },
    { ...valid, currentTrail: { ...valid.currentTrail, points: [{ t: 0, x: -1, y: 500 }] } },
    { ...valid, currentTrail: { ...valid.currentTrail, points: [{ t: 181, x: 300, y: 500 }] } },
    { ...valid, currentTrail: { ...valid.currentTrail, points: [{ t: 2, x: 300, y: 500 }, { t: 1, x: 301, y: 500 }] } },
    { ...valid, currentTrail: { ...valid.currentTrail, points: Array.from({ length: MAX_TRAIL_POINTS + 1 }, (_, t) => ({ t: t / 10, x: 300, y: 500 })) } },
    { ...valid, lastRecordedRunId: 'bad' }
  ];
  for (const value of invalid) assert.equal(validateNightbook(JSON.stringify(value)), null);
  for (const raw of [null, 'broken', 'null', '{}', ' '.repeat(250_001)]) assert.deepEqual(parseNightbook(raw), createNightbook());
});
