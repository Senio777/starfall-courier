import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun } from '../src/simulation.ts';
import { createCareer, recordRun, validateCareer, type CareerSummary } from '../src/career.ts';
import { appraiseRun, gradeForScore, revisitHook, postmasterLine, challengeCosmetic, workshopSignature } from '../src/appraisal.ts';

function summary(id: string, overrides: Partial<CareerSummary> = {}): CareerSummary {
  return { id, endedAt: '2026-12-15T02:00:00.000Z', result: 'won', lantern: 'ember', route: 'meadow', elapsed: 70, score: 1000,
    kills: 20, level: 5, beacons: 3, eliteKills: 0, comboBest: 15, relics: [], awakenings: [], upgrades: {}, ...overrides };
}
function finished(won = true) {
  const run = createRun(6); run.status = won ? 'won' : 'lost'; run.elapsed = 72;
  run.beacons.forEach(beacon => { beacon.lit = true; }); run.comboBest = run.kills = 20;
  run.deliveryReplies = ['full', 'combo', 'quiet']; return run;
}

test('night appraisal exposes its five real components and never awards a high stamp for a loss', () => {
  const run = finished();
  const rating = appraiseRun(run);
  assert.deepEqual(rating.parts.map(part => [part.id, part.points, part.max]), [
    ['completion', 35, 35], ['time', 12, 20], ['combo', 20, 20], ['safety', 15, 15], ['delivery', 9, 10]
  ]);
  assert.equal(rating.score, 91); assert.equal(rating.grade, 'S');
  run.status = 'lost';
  const loss = appraiseRun(run);
  assert.equal(loss.grade, 'B'); assert.equal(loss.score, 69); assert.equal(loss.parts.find(part => part.id === 'time')!.points, 0);
  for (const [score, grade] of [[0, 'C'], [44, 'C'], [45, 'B'], [69, 'B'], [70, 'A'], [84, 'A'], [85, 'S'], [100, 'S']] as const) assert.equal(gradeForScore(score, true), grade);
  assert.equal(gradeForScore(100, false), 'B');
});

test('grade follows actual damage and delivery quality; old unknown quality is not invented', () => {
  const run = finished(); run.adventure.damageTaken = 5; run.comboBest = 8;
  run.deliveryReplies = ['critical', 'quiet', null];
  const rating = appraiseRun(run);
  assert.equal(rating.parts.find(part => part.id === 'safety')!.points, 0);
  assert.equal(rating.parts.find(part => part.id === 'delivery')!.points, 3);
  assert.equal(rating.score, 58); assert.equal(rating.grade, 'B');
  delete run.deliveryReplies;
  assert.equal(appraiseRun(run).parts.find(part => part.id === 'delivery')!.points, 0);
  assert.match(appraiseRun(run).detail, /送达/);
});

test('time points use the selected deadline so a ninety-second oath cannot borrow the ordinary clock', () => {
  const run = finished(); run.elapsed = 45;
  assert.equal(appraiseRun(run).parts.find(part => part.id === 'time')!.points, 15);
  run.challenges = ['rush'];
  assert.equal(appraiseRun(run).parts.find(part => part.id === 'time')!.points, 10);
  run.elapsed = 90;
  assert.equal(appraiseRun(run).parts.find(part => part.id === 'time')!.points, 0);
});

test('an awakening hook names the actual one missing rank and gives a realistic next-run target', () => {
  const run = finished(false); run.upgrades = { chain: 2, pierce: 1 };
  const hook = revisitHook(run, createCareer());
  assert.match(hook.text, /雷光织网/); assert.match(hook.text, /穿星笔锋.*1阶/); assert.match(hook.text, /2阶/);
  assert.deepEqual(hook.suggestion, { lantern: 'storm', focus: 'storm' });
  assert.match(hook.actionLabel, /雷光/);
  run.expedition.awakenings = ['storm'];
  assert.doesNotMatch(revisitHook(run, createCareer()).text, /雷光织网还差/);
});

test('critical delivery hook states the real full-delivery threshold and never pretends there is capacity', () => {
  const run = finished(); run.deliveryReplies = ['critical', 'quiet', 'quiet'];
  const hook = revisitHook(run, createCareer());
  assert.match(hook.text, /一颗心/); assert.match(hook.text, /150%/); assert.doesNotMatch(hook.text, /背包.*满/);
});

test('personal best hook compares only completed wins in the exact recorded context', () => {
  const run = finished(); run.deliveryReplies = ['quiet', 'quiet', 'quiet']; run.elapsed = 90;
  let career = recordRun(createCareer(), summary('best-context-one', { elapsed: 65, workshop: '0-0-0', challenges: [] })).career;
  career = recordRun(career, summary('faster-other-lamp', { elapsed: 40, lantern: 'storm', workshop: '0-0-0' })).career;
  career = recordRun(career, summary('faster-other-workshop', { elapsed: 20, workshop: '5-5-5' })).career;
  career = recordRun(career, summary('faster-other-rules', { elapsed: 35, challenges: ['rush'], workshop: '0-0-0' })).career;
  assert.match(revisitHook(run, career, '0-0-0').text, /65秒/); assert.match(revisitHook(run, career, '0-0-0').text, /90秒/);
  assert.doesNotMatch(revisitHook(run, career, '0-0-0').text, /40秒|20秒|35秒/);
  delete run.workshop; assert.doesNotMatch(revisitHook(run, career).text, /65秒/);
  run.status = 'lost'; assert.doesNotMatch(revisitHook(run, career, '0-0-0').text, /最快/);
});

test('equal displayed seconds are a truthful tie, never a fabricated personal-best improvement', () => {
  const run = finished(); run.deliveryReplies = ['quiet', 'quiet', 'quiet'];
  const career = recordRun(createCareer(), summary('best-time-tie', { elapsed: 65.2, workshop: '0-0-0', challenges: [] })).career;
  for (const elapsed of [65.2, 65.1, 65.4]) {
    run.elapsed = elapsed;
    const hook = revisitHook(run, career);
    assert.match(hook.text, /持平/);
    assert.match(hook.text, /65秒/);
    assert.doesNotMatch(hook.text, /推进|最快.*这趟/);
  }
  run.elapsed = 64.4; assert.match(revisitHook(run, career).text, /65秒推进到64秒/);
  run.elapsed = 66; assert.match(revisitHook(run, career).text, /最快65秒，这趟66秒/);
});

test('old postman greets real recent outcomes without inventing yesterday or forgotten victories', () => {
  assert.match(postmasterLine(createCareer()), /灯/);
  let career = createCareer();
  for (let index = 0; index < 3; index++) career = recordRun(career, summary(`postman-loss-${index}`, { result: 'lost', beacons: 1 })).career;
  assert.match(postmasterLine(career), /灯还在/);
  career = recordRun(career, summary('postman-critical', { deliveryReplies: ['critical', 'quiet', 'full'] })).career;
  assert.match(postmasterLine(career), /赶得急|一颗心/);
  career = recordRun(career, summary('postman-won-next')).career;
  assert.match(postmasterLine(career), /送到|送达/);
  assert.doesNotMatch(postmasterLine(career), /昨晚|昨天/);
});

test('new rating history and challenge cosmetics round-trip while old records stay ungraded', () => {
  let career = recordRun(createCareer(), summary('graded-challenge-win', {
    challenges: ['rush', 'dash'], grade: 'A', ratingScore: 75, damageTaken: 2, deliveryReplies: ['full', 'quiet', 'critical'], workshop: '1-2-3'
  })).career;
  assert.equal(career.challengeBest, 2);
  assert.deepEqual(validateCareer(JSON.stringify(career)), career);
  assert.equal(challengeCosmetic(career.challengeBest!).title, '双誓行者');
  assert.notEqual(challengeCosmetic(0).frameName, challengeCosmetic(2).frameName);
  career = recordRun(career, summary('harder-challenge-loss', { challenges: ['rush', 'freight', 'elites', 'dash'], result: 'lost' })).career;
  assert.equal(career.challengeBest, 2, 'failed harder attempts do not unlock a cosmetic');
  for (let i = 0; i < 13; i++) career = recordRun(career, summary(`after-challenge-${i}`)).career;
  assert.equal(career.challengeBest, 2, 'cosmetics survive the twelve-journey history window');
  assert.equal(career.history[0].grade, undefined, 'unknown historic grade is not filled in');
  assert.equal(workshopSignature({ upgrades: { lamp: 1, courier: 2, firefly: 3 } }), '1-2-3');
});

test('strict history rejects forged high loss grades, bad challenge records and impossible quality', () => {
  const career = recordRun(createCareer(), summary('validated-v08-journey', { grade: 'A', ratingScore: 75, damageTaken: 1, challenges: ['rush'], workshop: '0-0-0', deliveryReplies: ['quiet', 'full', 'combo'] })).career;
  for (const mutate of [
    (c: any) => { c.history[0].grade = 'S'; },
    (c: any) => { c.history[0].result = 'lost'; },
    (c: any) => { c.history[0].ratingScore = 101; },
    (c: any) => { delete c.history[0].ratingScore; },
    (c: any) => { c.history[0].challenges = ['rush', 'rush']; },
    (c: any) => { c.history[0].challenges = ['bogus']; },
    (c: any) => { c.history[0].workshop = '9-0-0'; },
    (c: any) => { c.history[0].deliveryReplies = ['full', 'full', 'full', 'full']; },
    (c: any) => { c.history[0].damageTaken = -1; },
    (c: any) => { c.challengeBest = 5; },
    (c: any) => { c.challengeBest = 0; }
  ]) {
    const candidate = structuredClone(career); mutate(candidate);
    assert.equal(validateCareer(JSON.stringify(candidate)), null);
  }
});
