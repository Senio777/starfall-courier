import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../src/simulation.ts';

const idle = { x: 0, y: 0, dash: false };
const enemy = (id: number, x = 800, y = 760) => ({ id, x, y, hp: 1000, maxHp: 1000, speed: 0, radius: 14, kind: 'moth' as const, hit: 0, attack: 99, orbitHit: 0 });

test('lanterns begin with distinct learned skills and routes retain default balance', () => {
  const ember = rules.createRun(11), storm = rules.createRun(11, rules.createProgression(), { lantern: 'storm' }), guardian = rules.createRun(11, rules.createProgression(), { lantern: 'guardian' });
  assert.equal(ember.player.damage, 13);
  assert.equal(ember.expedition.lantern, 'ember');
  assert.equal(storm.player.chain, 1);
  assert.equal(storm.upgrades.chain, 1);
  assert.ok(storm.player.damage < ember.player.damage);
  assert.equal(guardian.player.aegis, 1);
  assert.ok(guardian.player.fireRate > ember.player.fireRate);
  const eclipse = rules.createRun(11, rules.createProgression(), { route: 'eclipse' });
  ember.nextSpawn = eclipse.nextSpawn = 0;
  rules.step(ember, idle, .01); rules.step(eclipse, idle, .01);
  assert.ok(eclipse.enemies[0].maxHp > ember.enemies[0].maxHp);
  assert.ok(eclipse.nextSpawn < ember.nextSpawn);
  assert.ok(rules.calculateRunReward(eclipse) > rules.calculateRunReward(ember));
});

test('beacons offer three unique unowned relics and freeze every world timer until selected once', () => {
  const run = rules.createRun(12);
  for (const beacon of run.beacons) {
    run.player.x = beacon.x; run.player.y = beacon.y; run.cargo = rules.cargoRequired(run);
    for (let i = 0; i < 11; i++) rules.step(run, idle, .1);
    assert.equal(beacon.lit, true);
    const options = [...run.expedition.relicChoices];
    assert.equal(options.length, 3);
    assert.equal(new Set(options).size, 3);
    assert.ok(options.every(id => !run.expedition.relics.includes(id)));
    const frozen = rules.serializeRun(run);
    rules.step(run, { x: 1, y: 0, dash: true }, .1);
    assert.equal(rules.serializeRun(run), frozen);
    assert.equal(rules.chooseRelic(run, options[0]), true);
    assert.equal(rules.chooseRelic(run, options[0]), false);
  }
  rules.step(run, idle, .01);
  assert.equal(run.bossSpawned, true);
  assert.equal(run.expedition.relics.length, 3);
});

test('all six relics change their advertised combat or utility stats', () => {
  for (const id of ['prism', 'hourglass', 'clover', 'heart', 'feather', 'shell'] as const) {
    const run = rules.createRun(13);
    const before = { ...run.player };
    run.player.hp = 1;
    run.expedition.relicChoices = [id];
    assert.equal(rules.chooseRelic(run, id), true);
    assert.deepEqual(run.expedition.relics, [id]);
    if (id === 'prism') { assert.equal(run.player.damage, before.damage * 1.22); assert.equal(run.player.multishot, 2); }
    if (id === 'hourglass') assert.equal(run.player.fireRate, before.fireRate * .82);
    if (id === 'clover') { assert.equal(run.player.pickupBonus, 1); assert.equal(run.player.magnet, before.magnet + 70); }
    if (id === 'heart') { assert.equal(run.player.maxHp, before.maxHp + 2); assert.equal(run.player.hp, 4); }
    if (id === 'feather') { assert.equal(run.player.speed, before.speed * 1.12); assert.equal(run.player.dashMax, before.dashMax * .8); }
    if (id === 'shell') { assert.equal(run.player.aegis, 1); assert.equal(run.player.aegisCooldown, 0); }
  }
});

test('two rerolls replace pending choices without spending ranks or unpausing play', () => {
  const run = rules.createRun(14);
  run.xp = run.nextXp; rules.step(run, idle, .01);
  for (let remaining = 1; remaining >= 0; remaining--) {
    const old = [...run.choices], elapsed = run.elapsed;
    assert.equal(rules.rerollUpgrades(run), true);
    assert.equal(run.expedition.rerolls, remaining);
    assert.notDeepEqual(run.choices, old);
    assert.equal(new Set(run.choices).size, run.choices.length);
    assert.deepEqual(run.upgrades, {});
    rules.step(run, idle, .1); assert.equal(run.elapsed, elapsed);
  }
  assert.equal(rules.rerollUpgrades(run), false);
  rules.chooseUpgrade(run, run.choices[0]);
  assert.equal(rules.rerollUpgrades(run), false);
});

test('upgrade preview uses offered rarity, remaining ranks, and actual stat caps', () => {
  const run = rules.createRun(15);
  run.upgrades.power = 4;
  run.choices = ['power', 'haste']; run.choiceRarities.power = 'mythic'; run.choiceRarities.haste = 'mythic';
  assert.match(rules.upgradePreview(run, 'power'), /4 → 5/);
  assert.match(rules.upgradePreview(run, 'power'), /13 → 17\.55/);
  run.player.fireRate = .16;
  assert.match(rules.upgradePreview(run, 'haste'), /0\.16 → 0\.15/);
  assert.equal(rules.upgradePreview(run, 'orbit'), '');
});

test('awakenings activate automatically at both rank-two conditions and never stack again', () => {
  for (const [id, first, second] of [['storm', 'chain', 'pierce'], ['frost', 'orbit', 'frost'], ['solar', 'comet', 'aegis']] as const) {
    const run = rules.createRun(16);
    run.upgrades[first] = 2; run.player[first] = 2;
    run.choices = [second]; run.choiceRarities[second] = 'uncommon';
    rules.chooseUpgrade(run, second);
    assert.deepEqual(run.expedition.awakenings, [id]);
    assert.ok(run.events.some(event => event.kind === 'awakening' && event.id === id));
    const stats = { ...run.player };
    run.player.fire = 999; run.nextSpawn = 999;
    rules.step(run, idle, .01);
    assert.equal(run.expedition.awakenings.length, 1);
    assert.equal(run.player.damage, stats.damage);
    assert.equal(run.events.filter(event => event.kind === 'awakening').length, 0);
  }
});

test('storm chains reach farther and frost and solar awakenings damage enemies automatically', () => {
  const storm = rules.createRun(17);
  storm.player.chain = storm.player.pierce = 2; storm.upgrades = { chain: 2, pierce: 2 };
  storm.nextSpawn = storm.player.fire = 999;
  storm.enemies = [enemy(1, 640), enemy(2, 830)];
  storm.shots = [{ id: 3, x: 640, y: 760, vx: 0, vy: 0, life: 1, damage: 20, hostile: false, radius: 6, pierce: 0, hitIds: [] }];
  rules.step(storm, idle, .01);
  assert.ok(storm.enemies[1].hp < 1000);
  for (const id of ['frost', 'solar'] as const) {
    const run = rules.createRun(18);
    run.nextSpawn = run.player.fire = 999;
    if (id === 'frost') { run.player.orbit = run.player.frost = 2; run.upgrades = { orbit: 2, frost: 2 }; }
    else { run.player.comet = run.player.aegis = 2; run.upgrades = { comet: 2, aegis: 2 }; }
    run.enemies = [enemy(1, 790)];
    rules.step(run, idle, .01);
    assert.ok(run.enemies[0].hp < 1000, `${id} damages without dash input`);
    assert.ok(run.events.some(event => event.kind === 'nova' && event.id === id));
  }
});

test('elite schedule is every eighteen seconds and rewards exceed an ordinary enemy', () => {
  const run = rules.createRun(19);
  run.nextSpawn = run.player.fire = 999; run.elapsed = 17.99;
  rules.step(run, idle, .02);
  const elite = run.enemies.find(enemy => enemy.elite);
  assert.ok(elite);
  assert.equal(run.expedition.nextElite, 36);
  elite.hp = 0;
  rules.step(run, idle, .01);
  assert.equal(run.expedition.eliteKills, 1);
  assert.ok(run.pickups[0].value >= 4);
  assert.ok(run.pickups[0].xp >= 6);
  assert.ok(run.events.some(event => event.kind === 'elite'));
});

test('spitters stop to fire aimed shots and low-health bosses fire denser faster volleys', () => {
  const spitter = rules.createRun(20);
  spitter.nextSpawn = spitter.player.fire = 999;
  spitter.enemies = [{ ...enemy(1, 850), kind: 'spitter', attack: .01, speed: 50 }];
  rules.step(spitter, idle, .02);
  assert.ok(spitter.shots.some(shot => shot.hostile && shot.vx < 0));
  const volley = (hp: number) => {
    const run = rules.createRun(21); run.nextSpawn = run.player.fire = 999;
    run.enemies = [{ ...enemy(1, 900), kind: 'boss', hp, maxHp: 1000, attack: 0 }];
    rules.step(run, idle, .01); return run;
  };
  const normal = volley(800), phase2 = volley(550);
  assert.ok(phase2.shots.length > normal.shots.length);
  assert.ok(phase2.enemies[0].attack < normal.enemies[0].attack);
});

test('delivery goals and boss health give each route its own complete three-beacon journey', () => {
  for (const [route, requirements, bossHp] of [['meadow', [20, 36, 52], 1800], ['eclipse', [28, 48, 68], 2600]] as const) {
    const run = rules.createRun(103, rules.createProgression(), { route });
    run.nextSpawn = run.player.fire = 999;
    for (let index = 0; index < 3; index++) {
      assert.equal(rules.cargoRequired(run), requirements[index]);
      run.beacons[index].lit = true;
    }
    rules.step(run, idle, .01);
    assert.equal(run.enemies.find(enemy => enemy.kind === 'boss')?.maxHp, bossHp);
  }
});

test('old checkpoints migrate and every expedition pause and cooldown survives resuming', () => {
  const run = rules.createRun(22);
  const old = JSON.parse(rules.serializeRun(run)); delete old.state.expedition;
  const restored = rules.resumeRun(JSON.stringify(old));
  assert.ok(restored);
  assert.equal(restored.expedition.lantern, 'ember');
  assert.equal(restored.expedition.rerolls, 2);
  assert.deepEqual(restored.expedition.relics, []);
  run.expedition = { lantern: 'storm', route: 'eclipse', relics: ['heart'], relicChoices: ['prism', 'feather', 'shell'], rerolls: 1, eliteKills: 4, awakenings: ['storm'], nextElite: 54, novaCooldown: 2.4 };
  run.kills = 4;
  run.upgrades = { chain: 2, pierce: 2 }; run.player.chain = run.player.pierce = 2;
  assert.deepEqual(rules.resumeRun(rules.serializeRun(run))?.expedition, run.expedition);
});

test('invalid expedition and legacy gameplay fields reject the run without modifying a profile', () => {
  const profile = rules.createProgression(); profile.stamps = 39; profile.upgrades.lamp = 3;
  const original = JSON.stringify(profile);
  for (const mutate of [
    (s: any) => s.expedition.relics = ['heart', 'heart'],
    (s: any) => s.expedition.relicChoices = ['unknown'],
    (s: any) => s.expedition.rerolls = -1,
    (s: any) => s.expedition.nextElite = Infinity,
    (s: any) => s.expedition.lantern = 'unknown',
    (s: any) => s.expedition.awakenings = ['storm'],
    (s: any) => s.choices = ['power', 'power'],
    (s: any) => s.upgrades.power = 99,
    (s: any) => s.player.damage = -1,
    (s: any) => s.bossDefeated = 'yes',
  ]) {
    const saved = JSON.parse(rules.serializeRun(rules.createRun(23, profile)));
    mutate(saved.state);
    assert.equal(rules.resumeRun(JSON.stringify(saved)), null);
    assert.equal(JSON.stringify(profile), original);
  }
});
