import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, createProgression, step, cargoRequired, serializeRun, resumeRun, firstNightReflection, deliveryReplyVariant, deliveryReplyText, type Enemy, type Run } from '../src/simulation.ts';
import { beginTrail, createNightbook, recordNightbook, validateNightbook, letterFragments } from '../src/nightbook.ts';

const none = { x: 0, y: 0, dash: false };
function bossArrival(firstJourney: boolean) {
  const run = createRun(31, createProgression(), { firstJourney, runId: `boss-arrival-${firstJourney}` });
  run.nextSpawn = 1000; run.beacons.forEach(beacon => { beacon.lit = true; });
  step(run, none, .01); return run;
}
function advance(run: Run, seconds: number) { for (let i = 0; i < Math.ceil(seconds * 60); i++) step(run, none, 1 / 60); }
const enemy = (kind: Enemy['kind'], x = 600, y = 760): Enemy => ({ id: 30, x, y, hp: 100, maxHp: 100, speed: 0, radius: 21, kind, hit: 0, attack: 2, orbitHit: 0 });

test('first boss has one saved warning, a gentler opening and a later real first volley without forced failure', () => {
  const first = bossArrival(true), normal = bossArrival(false);
  assert.equal(first.events.filter(event => event.kind === 'lesson' && event.id === 'boss-warning').length, 1);
  assert.equal(first.enemies[0].attack, 3); assert.equal(normal.enemies[0].attack, 1.8);
  const original = { x: first.enemies[0].x, y: first.enemies[0].y };
  advance(first, 1); advance(normal, 1);
  const firstTravel = Math.hypot(first.enemies[0].x - original.x, first.enemies[0].y - original.y);
  const normalTravel = Math.hypot(normal.enemies[0].x - original.x, normal.enemies[0].y - original.y);
  assert.ok(Math.abs(firstTravel / normalTravel - .4) < .001);
  const saved = resumeRun(serializeRun(first))!;
  assert.equal(saved.firstNight?.bossWarningAt, .01);
  advance(first, 1); advance(normal, 1);
  assert.equal(first.shots.some(shot => shot.hostile), false);
  assert.equal(normal.shots.some(shot => shot.hostile), true);
  assert.equal(first.events.some(event => event.kind === 'lesson' && event.id === 'boss-warning'), false);
  advance(first, 1.1);
  assert.equal(first.shots.some(shot => shot.hostile && shot.source === 'boss'), true);
  assert.equal(first.status, 'playing'); assert.equal(first.player.hp, first.player.maxHp, 'the teaching opening does not script a hit or a death');
});

test('first-night reflection names only the actual fatal mechanism and observed learning', () => {
  const run = createRun(4, undefined, { firstJourney: true, tutorial: true });
  run.nextId = 31; run.player.hp = 1; run.enemies = [enemy('beetle')];
  step(run, none, .01);
  assert.equal(run.status, 'lost');
  assert.equal(run.firstNight?.lastDamage?.source, 'beetle');
  assert.match(firstNightReflection(run)!, /夜兽近身/); assert.doesNotMatch(firstNightReflection(run)!, /夜巡者/);
  const boss = createRun(4, undefined, { firstJourney: true }); boss.player.hp = 1; boss.nextId = 2;
  boss.shots.push({ id: 1, x: 600, y: 760, vx: 0, vy: 0, life: 1, damage: 1, hostile: true, source: 'boss', radius: 8, pierce: 0, hitIds: [] });
  step(boss, none, .01);
  assert.match(firstNightReflection(boss)!, /环形光弹/);
  const timeout = createRun(3, undefined, { firstJourney: true }); timeout.elapsed = 179.99;
  step(timeout, none, .02); assert.match(firstNightReflection(timeout)!, /天亮了/);
  const skilled = createRun(3, undefined, { firstJourney: true }); step(skilled, { ...none, dash: true }, .01);
  assert.equal(skilled.firstNight?.dodges, 1); skilled.status = 'lost';
  assert.match(firstNightReflection(skilled)!, /用闪避/);
  assert.equal(firstNightReflection(createRun(3)), null);
});

test('old saves stay unmarked and malformed first-night records are rejected', () => {
  const old = createRun(3); delete old.firstNight;
  assert.equal(resumeRun(serializeRun(old))?.firstNight, undefined);
  const first = createRun(3, undefined, { firstJourney: true }); first.elapsed = 8;
  first.firstNight!.bossWarningAt = 5; first.firstNight!.lastDamage = { at: 7, source: 'spitter', projectile: true };
  assert.deepEqual(resumeRun(serializeRun(first))?.firstNight, first.firstNight);
  for (const mutate of [
    (raw: any) => { raw.firstNight.dodges = -1; },
    (raw: any) => { raw.firstNight.bossWarningAt = 9; },
    (raw: any) => { raw.firstNight.lastDamage.source = 'forged'; },
    (raw: any) => { raw.firstNight.lastDamage.at = 20; },
    (raw: any) => { raw.firstNight.hidden = true; }
  ]) {
    const envelope = JSON.parse(serializeRun(first)); mutate(envelope.state);
    assert.equal(resumeRun(JSON.stringify(envelope)), null);
  }
});

test('delivery replies capture pre-heal and pre-spend performance with explicit boundary precedence', () => {
  const run = createRun(2); run.cargo = 30; run.combo = 5; run.player.hp = 1;
  assert.equal(deliveryReplyVariant(run, 20), 'critical');
  run.player.hp = 2; assert.equal(deliveryReplyVariant(run, 20), 'full');
  run.cargo = 29; assert.equal(deliveryReplyVariant(run, 20), 'combo');
  run.combo = 4; assert.equal(deliveryReplyVariant(run, 20), 'quiet');
  for (const variant of ['critical', 'full', 'combo', 'quiet'] as const) assert.equal(typeof deliveryReplyText('storm', variant), 'string');
  const tower = run.beacons[2]; run.player.x = tower.x; run.player.y = tower.y; run.player.hp = 1; run.cargo = cargoRequired(run) * 2; run.combo = 7; run.comboBest = 7; run.kills = 7;
  for (let i = 0; i < 45; i++) step(run, none, 1 / 60);
  assert.equal(tower.lit, true); assert.equal(run.player.hp, 2);
  assert.equal(run.deliveryReplies?.[2], 'critical');
  assert.equal(letterFragments(run)[0].variant, 'critical');
  assert.equal(letterFragments(run)[0].reply, deliveryReplyText('ember', 'critical'));
  assert.equal(resumeRun(serializeRun(run))?.deliveryReplies?.[2], 'critical');
  const bad = JSON.parse(serializeRun(run)); bad.state.deliveryReplies[0] = 'combo';
  assert.equal(resumeRun(JSON.stringify(bad)), null, 'unlit towers cannot claim a response');
});

test('real deliveries retain full cargo and active combo replies after cargo is spent and the gift opens', () => {
  for (const expected of ['full', 'combo', 'quiet'] as const) {
    const run = createRun(2), tower = run.beacons[0];
    run.player.x = tower.x; run.player.y = tower.y;
    run.cargo = expected === 'full' ? 30 : 20;
    run.kills = run.comboBest = 5;
    run.combo = expected === 'combo' ? 5 : 0; run.comboTimer = 4;
    for (let i = 0; i < 45; i++) step(run, none, 1 / 60);
    assert.equal(run.deliveryReplies?.[0], expected);
    assert.equal(run.cargo, expected === 'full' ? 10 : 0);
    assert.equal(run.expedition.relicChoices.length, 3);
    assert.equal(letterFragments(run)[0].reply, deliveryReplyText('ember', expected));
  }
});

test('victory keeps the most recent earned response variants while old letters retain their text', () => {
  const run = createRun(2, undefined, { runId: 'variant-victory-one' });
  const old = createNightbook(); old.unlockedLetters = ['storm'];
  assert.ok(validateNightbook(JSON.stringify(old)));
  let book = beginTrail(old, run);
  run.beacons.forEach(beacon => { beacon.lit = true; }); run.deliveryReplies = ['critical', 'full', 'combo']; run.status = 'won';
  let result = recordNightbook(book, run);
  assert.deepEqual(result.nightbook.letterReplies?.ember, ['critical', 'full', 'combo']);
  assert.deepEqual(old.unlockedLetters, ['storm']); assert.equal(old.letterReplies, undefined);
  const next = createRun(3, undefined, { runId: 'variant-victory-two' }); next.beacons.forEach(beacon => { beacon.lit = true; }); next.deliveryReplies = ['quiet', 'quiet', 'full']; next.status = 'won';
  book = beginTrail(result.nightbook, next); result = recordNightbook(book, next);
  assert.deepEqual(result.nightbook.letterReplies?.ember, ['quiet', 'quiet', 'full']);
  const lost = createRun(4, undefined, { runId: 'variant-failed-one' }); lost.deliveryReplies = ['critical', null, null]; lost.beacons[0].lit = true; lost.status = 'lost';
  assert.deepEqual(recordNightbook(beginTrail(result.nightbook, lost), lost).nightbook.letterReplies, result.nightbook.letterReplies, 'a failed trip cannot replace a collected victory letter');
  const invalid = { ...result.nightbook, letterReplies: { guardian: ['quiet', 'quiet', 'quiet'] } };
  assert.equal(validateNightbook(JSON.stringify(invalid)), null, 'unearned lantern response records are rejected');
});

test('the subtraction rule removes combo rewards themselves without touching base kill drops', () => {
  const run = (enabled: boolean) => {
    const value = createRun(5); value.nextSpawn = 1000;
    value.enemies = Array.from({ length: 5 }, (_, i) => ({ ...enemy('moth', 900 + i * 15, 900), id: i + 1, hp: 0 })); value.nextId = 6;
    step(value, none, .01, { combo: enabled }); return value;
  };
  const baseline = run(true), minus = run(false);
  assert.equal(baseline.combo, 5); assert.equal(minus.combo, 0);
  assert.equal(baseline.pickups.reduce((sum, pickup) => sum + pickup.value, 0) - minus.pickups.reduce((sum, pickup) => sum + pickup.value, 0), 2);
  assert.equal(minus.events.some(event => event.kind === 'combo'), false);
  assert.equal(minus.kills, baseline.kills); assert.equal(minus.xp, baseline.xp);
});
