import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, createProgression, step, cargoRequired, chooseBoon, dismissEncounter, chooseUpgrade, chooseRelic, boonPreview, serializeRun, resumeRun, calculateRunReward, finalTowerApproach, type Run } from '../src/simulation.ts';
import { CHALLENGE_IDS, normalizeChallengeIds, validateChallengeIds, challengeLevel, runDuration } from '../src/challenges.ts';

const idle = { x: 0, y: 0, dash: false };
const challengeRun = (challenges: string[], route = 'meadow') => createRun(801, undefined, { challenges, route } as any) as Run & { challenges?: string[]; riskWave?: number };
function openObservatory(run: Run) {
  const site = run.adventure.sites[1];
  run.nextSpawn = run.player.fire = 999;
  run.player.x = site.x; run.player.y = site.y;
  for (let i = 0; i < 7; i++) step(run, idle, .1);
  assert.equal(run.adventure.pendingSite, site.id);
}

test('challenge selection travels with the run and doubles only the chosen cargo or dash rules', () => {
  const all = challengeRun(['dash', 'freight', 'rush', 'elites']);
  assert.deepEqual(all.challenges, ['rush', 'freight', 'elites', 'dash']);
  assert.equal(all.player.dashMax, 8);
  const normal = createRun(801);
  assert.equal(all.player.damage, normal.player.damage);
  assert.equal(all.player.maxHp, normal.player.maxHp);
  assert.equal(cargoRequired(all), 40);
  all.beacons[0].lit = true; assert.equal(cargoRequired(all), 72);
  all.beacons[1].lit = true; assert.equal(cargoRequired(all), 104);
  const eclipse = challengeRun(['freight'], 'eclipse');
  assert.equal(cargoRequired(eclipse), 56);
  eclipse.beacons[0].lit = true; assert.equal(cargoRequired(eclipse), 96);
  assert.equal(challengeRun([]).player.dashMax, normal.player.dashMax);
});

test('rush ends on its exact ninety-second boundary while ordinary runs still have three minutes', () => {
  const rush = challengeRun(['rush']); rush.elapsed = 89.99; rush.nextSpawn = 999;
  const position = { x: rush.player.x, y: rush.player.y };
  step(rush, { x: 1, y: 0, dash: false }, 1 / 30);
  assert.equal(rush.status, 'lost'); assert.equal(rush.elapsed, 90);
  assert.deepEqual({ x: rush.player.x, y: rush.player.y }, position);
  const normal = createRun(801); normal.elapsed = 89.99; normal.nextSpawn = 999;
  step(normal, idle, 1 / 30); assert.equal(normal.status, 'playing');
  normal.elapsed = 179.99; step(normal, idle, 1 / 30);
  assert.equal(normal.status, 'lost'); assert.equal(normal.elapsed, 180);
});

test('rush cannot resume past its own deadline or claim a pending gift at dawn', () => {
  const run = challengeRun(['rush']);
  openObservatory(run);
  run.elapsed = 90;
  assert.equal(chooseBoon(run, 'lesson'), false);
  assert.equal(dismissEncounter(run), false);
  assert.equal(resumeRun(serializeRun(run)), null);
});

test('challenge checkpoints preserve all modifiers and reject malformed selections', () => {
  const run = challengeRun(['rush', 'freight', 'dash']);
  assert.deepEqual((resumeRun(serializeRun(run)) as any)?.challenges, run.challenges);
  for (const value of [['rush', 'rush'], ['unknown'], ['rush', 'freight', 'elites', 'dash', 'rush'], 'rush', null]) {
    const raw = JSON.parse(serializeRun(run)); raw.state.challenges = value;
    assert.equal(resumeRun(JSON.stringify(raw)), null, JSON.stringify(value));
  }
  const old = JSON.parse(serializeRun(createRun(801))); delete old.state.challenges; delete old.state.riskWave;
  const legacy = resumeRun(JSON.stringify(old)); assert.ok(legacy);
  assert.equal(cargoRequired(legacy), 20); assert.equal(legacy.player.dashMax, 4);
});

test('elite challenge transforms ordinary spawns without increasing the spawn count', () => {
  const normal = createRun(801), elite = challengeRun(['elites']);
  for (const run of [normal, elite]) { run.nextSpawn = 0; run.player.fire = 999; step(run, idle, .01); }
  assert.equal(normal.enemies.length, 1); assert.equal(elite.enemies.length, 1);
  assert.equal(normal.enemies[0].elite, undefined);
  assert.equal(elite.enemies[0].elite, true);
  assert.equal(elite.enemies[0].maxHp, normal.enemies[0].maxHp * 2.7);
});

test('double-dash challenge uses a real doubled cooldown and still honors learned recovery', () => {
  const run = challengeRun(['dash']); run.nextSpawn = 999;
  step(run, { ...idle, dash: true }, .01);
  assert.equal(run.player.dashCooldown, 8);
  run.choices = ['speed']; run.choiceRarities = { speed: 'common' };
  assert.equal(chooseUpgrade(run, 'speed'), true);
  assert.equal(run.player.dashMax, 8 * .86);
});

test('the glowing parcel grants twenty cargo and queues exactly three elite ordinary enemies', () => {
  const run = challengeRun([]); openObservatory(run);
  assert.ok((run.adventure.boonChoices as string[]).includes('parcel'));
  assert.match(boonPreview(run, 'parcel' as any), /20/);
  assert.match(boonPreview(run, 'parcel' as any), /3/);
  const cargo = run.cargo, xp = run.xp;
  assert.equal(chooseBoon(run, 'parcel' as any), true);
  assert.equal(run.cargo, cargo + 20); assert.equal(run.xp, xp);
  assert.equal(run.riskWave, 3);
  assert.equal(chooseBoon(run, 'parcel' as any), false);
  for (let pending = 2; pending >= 0; pending--) {
    run.nextSpawn = 0; step(run, idle, .01);
    assert.equal(run.enemies.at(-1)?.elite, true);
    assert.equal(run.riskWave, pending);
  }
  run.nextSpawn = 0; step(run, idle, .01);
  assert.equal(run.enemies.at(-1)?.elite, undefined);
});

test('pending parcel danger survives a checkpoint, decrements by actual spawned enemies, and stops at the cap', () => {
  const initial = challengeRun([]); openObservatory(initial); chooseBoon(initial, 'parcel' as any);
  const run = resumeRun(serializeRun(initial)) as Run & { riskWave?: number };
  assert.ok(run); assert.equal(run.riskWave, 3);
  run.elapsed = 46; run.expedition.nextElite = 999; run.nextSpawn = 0;
  step(run, idle, .01);
  assert.equal(run.enemies.length, 2); assert.equal(run.riskWave, 1);
  run.nextSpawn = 0; step(run, idle, .01);
  assert.equal(run.enemies.filter(enemy => enemy.elite).length, 3); assert.equal(run.riskWave, 0);
  assert.equal(run.enemies.length, 4);
  const template = run.enemies[0];
  run.enemies = Array.from({ length: 80 }, (_, i) => ({ ...template, id: i + 100, x: 0, y: 0 }));
  run.riskWave = 2; run.nextSpawn = 0; step(run, idle, .01);
  assert.equal(run.enemies.length, 80); assert.equal(run.riskWave, 2);
});

test('safe choices and encounter dismissal never incur parcel danger', () => {
  const safe = challengeRun([]); openObservatory(safe); chooseBoon(safe, 'supply');
  assert.equal(safe.cargo, 12); assert.equal(safe.riskWave ?? 0, 0);
  const skip = challengeRun([]); openObservatory(skip); dismissEncounter(skip);
  assert.equal(skip.cargo, 0); assert.equal(skip.riskWave ?? 0, 0);
  const spring = createRun(801), site = spring.adventure.sites[0];
  spring.nextSpawn = 999; spring.player.x = site.x; spring.player.y = site.y;
  for (let i = 0; i < 7; i++) step(spring, idle, .1);
  assert.equal(chooseBoon(spring, 'parcel' as any), false);
});

test('parcel counters reject forged pending threats and preserve old observatory offers unchanged', () => {
  const run = challengeRun([]); openObservatory(run);
  const old = JSON.parse(serializeRun(run)); old.state.adventure.boonChoices = ['reroll', 'lesson', 'supply'];
  assert.deepEqual(resumeRun(JSON.stringify(old))?.adventure.boonChoices, ['reroll', 'lesson', 'supply']);
  for (const value of [-1, 4, 1.5, '3', null]) {
    const raw = JSON.parse(serializeRun(run)); raw.state.riskWave = value;
    assert.equal(resumeRun(JSON.stringify(raw)), null, JSON.stringify(value));
  }
  const forged = JSON.parse(serializeRun(run)); forged.state.riskWave = 3;
  assert.equal(resumeRun(JSON.stringify(forged)), null, 'cannot queue parcel danger before accepting its cost');
});

test('challenge labels do not silently add a stamp multiplier or permanent numeric power', () => {
  const normal = createRun(801, createProgression()), challenge = challengeRun(['rush', 'freight', 'elites', 'dash']);
  for (const run of [normal, challenge]) { run.status = 'won'; run.kills = 25; run.expedition.eliteKills = 0; run.beacons.forEach(beacon => { beacon.lit = true; }); run.bossDefeated = true; }
  assert.equal(calculateRunReward(normal), calculateRunReward(challenge));
  assert.equal(normal.player.damage, challenge.player.damage);
  assert.equal(normal.player.fireRate, challenge.player.fireRate);
});

test('preference normalization is deterministic while checkpoint validation stays strict', () => {
  assert.deepEqual(normalizeChallengeIds(['dash', 'rush', 'rush', 'forged']), ['rush', 'dash']);
  assert.deepEqual(normalizeChallengeIds(null), []);
  assert.equal(validateChallengeIds(['rush', 'rush']), false);
  assert.equal(validateChallengeIds(['rush', 'dash']), true);
  assert.equal(challengeLevel([...CHALLENGE_IDS]), 4);
  assert.equal(challengeLevel(undefined), 0);
  assert.equal(runDuration({ challenges: ['rush'] }), 90);
  assert.equal(runDuration({}), 180);
});

test('new runs record the real workshop context while old or malformed signatures are distinguished', () => {
  const profile = createProgression(); profile.upgrades = { lamp: 2, courier: 1, firefly: 5 };
  const run = createRun(801, profile);
  assert.equal(run.workshop, '2-1-5');
  assert.equal(resumeRun(serializeRun(run))?.workshop, '2-1-5');
  for (const signature of ['6-1-5', '1-2', '1-2-3-4', 123, null]) {
    const raw = JSON.parse(serializeRun(run)); raw.state.workshop = signature;
    assert.equal(resumeRun(JSON.stringify(raw)), null);
  }
  const old = JSON.parse(serializeRun(run)); delete old.state.workshop;
  assert.equal(resumeRun(JSON.stringify(old))?.workshop, undefined);
});

test('challenge-created elite kills preserve normal stamp rules and cannot forge reward exclusions', () => {
  const run = challengeRun(['elites']); run.nextSpawn = 0; run.player.fire = 999;
  step(run, idle, .01); run.nextSpawn = 999;
  run.enemies[0].hp = 0; step(run, idle, .01);
  assert.equal(run.expedition.eliteKills, 1);
  assert.equal(run.challengeEliteKills, 1);
  const normal = createRun(801); normal.kills = run.kills;
  assert.equal(calculateRunReward(run), calculateRunReward(normal));
  assert.equal(resumeRun(serializeRun(run))?.challengeEliteKills, 1);
  const raw = JSON.parse(serializeRun(run)); raw.state.challengeEliteKills = 2;
  assert.equal(resumeRun(JSON.stringify(raw)), null);
});

test('challenge-transformed elites retain ordinary cargo and experience instead of accelerating workshop power', () => {
  const normal = createRun(801), challenge = challengeRun(['elites']);
  for (const run of [normal, challenge]) {
    run.nextSpawn = 0; run.player.fire = 999; step(run, idle, .01);
    run.nextSpawn = 999; run.enemies[0].hp = 0; step(run, idle, .01);
  }
  assert.equal(challenge.pickups[0].value, normal.pickups[0].value);
  assert.equal(challenge.pickups[0].xp, normal.pickups[0].xp);
});

test('parcel still has an explicit combat price when every ordinary enemy is already an elite', () => {
  const normalElite = challengeRun(['elites']); openObservatory(normalElite);
  const parcelElite = challengeRun(['elites']); openObservatory(parcelElite);
  chooseBoon(normalElite, 'supply'); chooseBoon(parcelElite, 'parcel' as any);
  assert.match(boonPreview(challengeRun([]), 'parcel' as any), /^$/);
  for (const run of [normalElite, parcelElite]) { run.nextSpawn = 0; step(run, idle, .01); }
  assert.equal(parcelElite.enemies[0].maxHp, normalElite.enemies[0].maxHp * 1.5);
  assert.equal(parcelElite.riskWave, 2);
});

test('only the final tower reserves a quiet approach and permits interruption before its longer delivery', () => {
  const run = createRun(801); run.nextSpawn = run.player.fire = 999;
  const first = run.beacons[0]; run.player.x = first.x; run.player.y = first.y; run.cargo = cargoRequired(run);
  assert.equal(finalTowerApproach(run), false);
  for (let i = 0; i < 7; i++) step(run, idle, .1);
  assert.equal(first.lit, true); chooseRelic(run, run.expedition.relicChoices[0]);
  run.beacons[1].lit = true;
  const last = run.beacons[2]; run.player.x = last.x; run.player.y = last.y; run.cargo = cargoRequired(run);
  assert.equal(finalTowerApproach(run), true);
  for (let i = 0; i < 8; i++) step(run, idle, .1);
  assert.equal(last.lit, false); assert.ok(last.progress >= .79, 'at least 0.8 seconds precede the last light');
  run.player.x += 100; step(run, idle, .01);
  assert.equal(finalTowerApproach(run), false); assert.equal(last.progress, 0);
  run.player.x = last.x;
  for (let i = 0; i < 11; i++) step(run, idle, .1);
  assert.equal(last.lit, true); assert.equal(finalTowerApproach(run), false);
  assert.equal(run.events.filter(event => event.kind === 'deliver').length, 1);
});
