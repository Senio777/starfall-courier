import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRun, step, chooseUpgrade, chooseRelic, UPGRADES, resumeRun, serializeRun, createProgression, PROGRESSION_UPGRADES, buyProgressionUpgrade, calculateRunReward, settleRun, parseProgression, calculateExperienceDrop, experienceTint, UPGRADE_RARITIES, rollUpgradeRarity, objective, cargoRequired } from '../src/simulation.ts';

test('new run accepts motion, clamps diagonal speed and stays in the meadow', () => {
  const state = createRun(42);
  const x = state.player.x, y = state.player.y;
  step(state, { x: 1, y: 1, dash: false }, 0.1);
  assert.ok(Math.hypot(state.player.x - x, state.player.y - y) <= state.player.speed * 0.1 + .01);
  state.player.x = 21; state.player.y = 21;
  step(state, { x: -1, y: -1, dash: true }, .1);
  assert.ok(state.player.x >= 20 && state.player.y >= 20);
});

test('a charged lantern consumes cargo once and three lanterns summon a boss', () => {
  const state = createRun(7);
  for (const beacon of state.beacons) {
    state.player.x = beacon.x; state.player.y = beacon.y;
    state.cargo = cargoRequired(state);
    for (let i = 0; i < 60; i++) step(state, { x: 0, y: 0, dash: false }, 1 / 60);
    assert.equal(beacon.lit, true);
    assert.equal(state.cargo, 0);
    chooseRelic(state, state.expedition.relicChoices[0]);
  }
  step(state, { x: 0, y: 0, dash: false }, .01);
  assert.equal(state.beacons.filter(item => item.lit).length, 3);
  assert.equal(state.bossSpawned, true);
  assert.ok(state.enemies.some(enemy => enemy.kind === 'boss'));
});

test('upgrades pause the simulation and choices apply exactly once', () => {
  const state = createRun(7);
  state.choices = ['power', 'speed', 'heal'];
  const elapsed = state.elapsed;
  step(state, { x: 1, y: 0, dash: true }, .1);
  assert.equal(state.elapsed, elapsed);
  const damage = state.player.damage;
  assert.equal(chooseUpgrade(state, 'power'), true);
  assert.ok(state.player.damage > damage);
  assert.equal(chooseUpgrade(state, 'power'), false);
  assert.ok(UPGRADES.power.name);
});

test('checkpoint preserves a run without renderer objects and rejects corrupt data', () => {
  const state = createRun(44);
  state.cargo = 5;
  const restored = resumeRun(serializeRun(state));
  assert.equal(restored?.cargo, 5);
  assert.equal(restored?.seed, 44);
  assert.equal(resumeRun('not json'), null);
  assert.equal(resumeRun('{"version":1,"state":{}}'), null);
});

test('sunrise ends a run, a dead boss opens the return gate, and restart is fresh', () => {
  const state = createRun(2);
  state.elapsed = 180;
  step(state, { x: 0, y: 0, dash: false }, .016);
  assert.equal(state.status, 'lost');
  const fresh = createRun(3);
  fresh.beacons.forEach(beacon => beacon.lit = true);
  fresh.bossSpawned = true; fresh.bossDefeated = true;
  step(fresh, { x: 0, y: 0, dash: false }, .016);
  assert.equal(fresh.status, 'won');
  assert.equal(createRun(4).status, 'playing');
});

test('frost is no longer offered when its slowdown has reached the cap', () => {
  const state = createRun(51);
  state.upgrades.frost = 3; state.player.frost = 3;
  for (let i = 0; i < 20; i++) {
    state.xp = state.nextXp;
    step(state, { x: 0, y: 0, dash: false }, .001);
    assert.ok(!state.choices.includes('frost'));
    chooseUpgrade(state, state.choices[0]);
  }
});

test('echo preserves an accurate centre projectile against distant enemies', () => {
  const state = createRun(12);
  state.nextSpawn = 999;
  state.enemies.push({ id: 900, x: 1000, y: 760, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 });
  state.choices = ['echo']; chooseUpgrade(state, 'echo');
  state.player.fire = 0;
  for (let i = 0; i < 55; i++) step(state, { x: 0, y: 0, dash: false }, 1 / 60);
  assert.ok(state.enemies[0].hp < 100);
});

test('incomplete enemy and projectile checkpoint records are rejected', () => {
  const enemy = createRun(1), shot = createRun(2);
  enemy.enemies = [{ id: 1, x: 100, y: 100 }] as typeof enemy.enemies;
  shot.shots = [{ id: 1, x: 100, y: 100 }] as typeof shot.shots;
  assert.equal(resumeRun(serializeRun(enemy)), null);
  assert.equal(resumeRun(serializeRun(shot)), null);
});

test('night rewards reflect performance and are banked once, including failed runs', () => {
  const profile = createProgression();
  const run = createRun(73);
  run.status = 'lost';
  run.kills = 23;
  run.beacons[0].lit = true;
  const reward = calculateRunReward(run);
  assert.equal(reward, 6);
  assert.equal(settleRun(run, profile), reward);
  assert.equal(profile.stamps, reward);
  assert.equal(profile.runs, 1);
  assert.equal(settleRun(run, profile), 0);
  assert.equal(profile.stamps, reward);
});

test('a victory pays a clear bonus and boss bonus in addition to progress', () => {
  const run = createRun(74);
  run.status = 'won';
  run.kills = 24;
  run.beacons.forEach(beacon => beacon.lit = true);
  run.bossDefeated = true;
  assert.equal(calculateRunReward(run), 17);
});

test('permanent upgrades spend increasing postage and reject insufficient funds and max rank', () => {
  const profile = createProgression();
  assert.equal(PROGRESSION_UPGRADES.lamp.costs[0], 4);
  assert.equal(buyProgressionUpgrade(profile, 'lamp'), false);
  profile.stamps = 4;
  assert.equal(buyProgressionUpgrade(profile, 'lamp'), true);
  assert.equal(profile.stamps, 0);
  assert.equal(profile.upgrades.lamp, 1);
  profile.stamps = 1000;
  for (let rank = 1; rank < 5; rank++) assert.equal(buyProgressionUpgrade(profile, 'lamp'), true);
  assert.equal(buyProgressionUpgrade(profile, 'lamp'), false);
  assert.equal(profile.upgrades.lamp, 5);
});

test('permanent upgrades change the next courier and pickup stats', () => {
  const profile = createProgression();
  profile.upgrades.lamp = 2;
  profile.upgrades.courier = 3;
  profile.upgrades.firefly = 4;
  const fresh = createRun(75, profile);
  assert.ok(fresh.player.damage > 13);
  assert.equal(fresh.player.maxHp, 9);
  assert.ok(fresh.player.speed > 196);
  assert.ok(fresh.player.dashMax < 4);
  assert.ok(fresh.player.magnet > 84);
  assert.equal(fresh.player.pickupBonus, 2);
});

test('incomplete meta-progression data resets safely to a complete profile', () => {
  assert.deepEqual(parseProgression('{"version":1,"stamps":2}'), createProgression());
  assert.deepEqual(parseProgression('broken'), createProgression());
  assert.equal(parseProgression(JSON.stringify({ ...createProgression(), stamps: 7 })).stamps, 7);
});

test('five quick kills form a rewarding streak and decay after a lull', () => {
  const run = createRun(76);
  run.nextSpawn = 999;
  run.player.fire = 999;
  for (let index = 0; index < 5; index++) {
    const enemy = { id: 800 + index, x: 640, y: 760, hp: 1, maxHp: 1, speed: 0, radius: 14, kind: 'moth' as const, hit: 0, attack: 99, orbitHit: 0 };
    run.enemies.push(enemy);
    run.shots.push({ id: 900 + index, x: 640, y: 760, vx: 0, vy: 0, life: .5, damage: 2, hostile: false, radius: 6, pierce: 0, hitIds: [] });
  }
  step(run, { x: 0, y: 0, dash: false }, .016);
  assert.equal(run.combo, 5);
  assert.equal(run.comboBest, 5);
  assert.ok(run.events.some(event => event.kind === 'combo'));
  const bonusPickup = run.pickups.find(pickup => pickup.value >= 3);
  assert.ok(bonusPickup);
  for (let i = 0; i < 42; i++) {
    if (run.choices.length) chooseUpgrade(run, run.choices[0]);
    step(run, { x: 0, y: 0, dash: false }, .1);
  }
  assert.equal(run.combo, 0);
});

test('piercing lantern shots pass through the learned number of extra enemies', () => {
  const run = createRun(81);
  run.nextSpawn = 999; run.player.fire = 999; run.player.pierce = 1;
  run.enemies.push(
    { id: 1, x: 660, y: 760, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 },
    { id: 2, x: 700, y: 760, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 }
  );
  run.shots.push({ id: 3, x: 630, y: 760, vx: 520, vy: 0, life: 1, damage: 10, hostile: false, radius: 6, pierce: 1, hitIds: [] });
  step(run, { x: 0, y: 0, dash: false }, .05);
  step(run, { x: 0, y: 0, dash: false }, .05);
  assert.equal(run.enemies[0].hp, 90);
  assert.equal(run.enemies[1].hp, 90);
  assert.equal(run.shots.length, 0);
});

test('chain lightning jumps from the struck enemy to nearby distinct targets', () => {
  const run = createRun(82);
  run.nextSpawn = 999; run.player.fire = 999; run.player.chain = 2;
  run.enemies.push(
    { id: 1, x: 640, y: 760, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 },
    { id: 2, x: 690, y: 760, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 },
    { id: 3, x: 740, y: 760, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 }
  );
  run.shots.push({ id: 4, x: 620, y: 760, vx: 520, vy: 0, life: 1, damage: 20, hostile: false, radius: 6, pierce: 0, hitIds: [] });
  step(run, { x: 0, y: 0, dash: false }, .016);
  assert.ok(run.enemies.every(enemy => enemy.hp < 100));
  assert.equal(run.events.filter(event => event.kind === 'chain').length, 2);
  assert.ok(run.events.every(event => event.kind !== 'chain' || event.target));
});

test('the lantern charm automatically blocks one hit and starts its cooldown', () => {
  const run = createRun(83);
  run.nextSpawn = 999; run.player.aegis = 1;
  run.enemies.push({ id: 1, x: 600, y: 760, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 });
  step(run, { x: 0, y: 0, dash: false }, .016);
  assert.equal(run.player.hp, run.player.maxHp);
  assert.ok(run.player.aegisCooldown > 0);
  assert.ok(run.events.some(event => event.kind === 'ward'));
});

test('comet dash burns enemies close to the courier without extra input', () => {
  const run = createRun(84);
  run.nextSpawn = 999; run.player.comet = 1;
  run.enemies.push({ id: 1, x: 600, y: 720, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 });
  step(run, { x: 0, y: 0, dash: true }, .05);
  assert.ok(run.enemies[0].hp < 100);
  assert.ok(run.events.some(event => event.kind === 'comet'));
});

test('new in-run skill caps stop offering a fully ranked skill', () => {
  const run = createRun(85);
  run.upgrades = { power: 5, echo: 3, haste: 5, magnet: 5, speed: 5, heal: 5, orbit: 3, frost: 3, pierce: 3, chain: 3, aegis: 2, comet: 3 };
  run.player.aegis = 2;
  run.xp = run.nextXp;
  step(run, { x: 0, y: 0, dash: false }, .001);
  assert.deepEqual(run.choices, ['aegis']);
  assert.equal(chooseUpgrade(run, 'aegis'), true);
  assert.equal(run.player.aegis, 3);
  run.xp = run.nextXp;
  step(run, { x: 0, y: 0, dash: false }, .001);
  assert.deepEqual(run.choices, []);
});

test('checkpoints from before new projectile and skill fields still resume', () => {
  const run = createRun(86);
  run.shots.push({ id: 1, x: 620, y: 760, vx: 520, vy: 0, life: 1, damage: 10, hostile: false, radius: 6, pierce: 0, hitIds: [] });
  const saved = JSON.parse(serializeRun(run));
  for (const key of ['pierce', 'chain', 'aegis', 'aegisCooldown', 'comet', 'cometCooldown']) delete saved.state.player[key];
  delete saved.state.shots[0].pierce; delete saved.state.shots[0].hitIds;
  const restored = resumeRun(JSON.stringify(saved));
  assert.ok(restored);
  assert.equal(restored.player.pierce, 0);
  assert.equal(restored.shots[0].pierce, 0);
  assert.deepEqual(restored.shots[0].hitIds, []);
});

test('strong enemies award more experience and the night increases later drops', () => {
  assert.equal(calculateExperienceDrop('moth', 0, 1), 1);
  assert.ok(calculateExperienceDrop('wisp', 0, 1) > calculateExperienceDrop('moth', 0, 1));
  assert.ok(calculateExperienceDrop('beetle', 0, 1) > calculateExperienceDrop('wisp', 0, 1));
  assert.ok(calculateExperienceDrop('boss', 150, 12) > calculateExperienceDrop('beetle', 0, 1));
  assert.ok(calculateExperienceDrop('moth', 150, 12) > calculateExperienceDrop('moth', 0, 1));
  assert.equal(experienceTint(1), 0xf5f2e8);
  assert.notEqual(experienceTint(calculateExperienceDrop('beetle', 0, 1)), experienceTint(1));
});

test('enemy pickups separate courier cargo from increasingly valuable experience', () => {
  const makeDrop = (kind: 'moth' | 'wisp' | 'beetle' | 'boss', elapsed: number) => {
    const run = createRun(92);
    run.elapsed = elapsed; run.nextSpawn = 999; run.player.fire = 999;
    const enemy = { id: 910, x: run.player.x + 50, y: run.player.y, hp: 1, maxHp: 1, speed: 0, radius: kind === 'boss' ? 36 : kind === 'beetle' ? 21 : 14, kind, hit: 0, attack: 99, orbitHit: 0 } as const;
    run.enemies.push(enemy as typeof run.enemies[number]);
    run.shots.push({ id: 920, x: enemy.x, y: enemy.y, vx: 0, vy: 0, life: .5, damage: 2, hostile: false, radius: 6, pierce: 0, hitIds: [] });
    step(run, { x: 0, y: 0, dash: false }, .016);
    return { run, pickup: run.pickups[0] };
  };
  const moth = makeDrop('moth', 0), beetle = makeDrop('beetle', 0), lateMoth = makeDrop('moth', 150), boss = makeDrop('boss', 150);
  assert.equal(moth.pickup.value, 1);
  assert.equal(beetle.pickup.value, 2);
  assert.equal(moth.pickup.xp, 1);
  assert.ok(beetle.pickup.xp > moth.pickup.xp);
  assert.ok(lateMoth.pickup.xp > moth.pickup.xp);
  assert.ok(boss.pickup.xp > beetle.pickup.xp);
  for (const { run, pickup } of [moth, beetle]) {
    run.player.x = pickup.x; run.player.y = pickup.y;
    step(run, { x: 0, y: 0, dash: false }, .016);
    assert.equal(run.cargo, pickup.value);
    assert.equal(run.xp, pickup.xp);
  }
});

test('upgrade rarity odds descend by tier and every roll maps to a visible tier', () => {
  assert.equal(UPGRADE_RARITIES.reduce((sum, rarity) => sum + rarity.weight, 0), 100);
  assert.ok(UPGRADE_RARITIES.every((rarity, index) => index === 0 || rarity.weight < UPGRADE_RARITIES[index - 1].weight));
  assert.deepEqual(UPGRADE_RARITIES.map(rarity => rollUpgradeRarity((UPGRADE_RARITIES.slice(0, UPGRADE_RARITIES.indexOf(rarity)).reduce((sum, item) => sum + item.weight, 0) + .01) / 100)), UPGRADE_RARITIES.map(rarity => rarity.id));
});

test('rarer upgrade choices add more skill ranks and old checkpoints default to common', () => {
  const ordinary = createRun(93), legendary = createRun(94);
  ordinary.choices = ['power']; ordinary.choiceRarities.power = 'common';
  legendary.choices = ['power']; legendary.choiceRarities.power = 'legendary';
  const ordinaryDamage = ordinary.player.damage, legendaryDamage = legendary.player.damage;
  assert.equal(chooseUpgrade(ordinary, 'power'), true);
  assert.equal(chooseUpgrade(legendary, 'power'), true);
  assert.equal(ordinary.upgrades.power, 1);
  assert.equal(legendary.upgrades.power, 5);
  assert.ok(legendary.player.damage > ordinary.player.damage);

  const uncommon = createRun(96);
  uncommon.choices = ['speed']; uncommon.choiceRarities.speed = 'uncommon';
  assert.equal(chooseUpgrade(uncommon, 'speed'), true);
  assert.equal(uncommon.upgrades.speed, 2);

  const legacy = createRun(95);
  legacy.choices = ['speed'];
  const raw = JSON.parse(serializeRun(legacy)); delete raw.state.choiceRarities;
  raw.state.pickups = [{ id: 1, x: 10, y: 20, value: 3 }];
  const restored = resumeRun(JSON.stringify(raw));
  assert.ok(restored);
  assert.equal(restored.choiceRarities.speed, 'common');
  assert.equal(restored.pickups[0].xp, 3);
  assert.equal(chooseUpgrade(restored, 'speed'), true);
  assert.equal(restored.upgrades.speed, 1);
});

test('auto attack prioritizes the nearby boss over a closer minion', () => {
  const run = createRun(101);
  run.nextSpawn = 999;
  run.player.fire = .01;
  run.enemies.push(
    { id: 1001, x: 600, y: 710, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 },
    { id: 1002, x: 650, y: 760, hp: 390, maxHp: 390, speed: 0, radius: 36, kind: 'boss', hit: 0, attack: 99, orbitHit: 0 }
  );

  step(run, { x: 0, y: 0, dash: false }, .03);

  const boss = run.enemies.find(enemy => enemy.kind === 'boss');
  const moth = run.enemies.find(enemy => enemy.kind === 'moth');
  assert.ok(boss && moth);
  assert.ok(boss.hp < boss.maxHp, 'the rightward shot damages the boss');
  assert.equal(moth.hp, moth.maxHp, 'the nearer moth is left alive while the boss is in range');
});

test('a shot aimed at the boss pierces minions until it reaches the boss', () => {
  const run = createRun(106);
  run.nextSpawn = 999; run.player.fire = 999;
  const moth = { id: 1101, x: 630, y: 760, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth' as const, hit: 0, attack: 99, orbitHit: 0 };
  const boss = { id: 1102, x: 700, y: 760, hp: 390, maxHp: 390, speed: 0, radius: 36, kind: 'boss' as const, hit: 0, attack: 99, orbitHit: 0 };
  run.enemies.push(moth, boss);
  run.shots.push({ id: 1103, x: 600, y: 755, vx: 520, vy: 0, life: 1, damage: 13, hostile: false, radius: 6, pierce: 0, hitIds: [], targetId: boss.id });

  for (let frame = 0; frame < 16; frame++) step(run, { x: 0, y: 0, dash: false }, .016);

  assert.ok(boss.hp < boss.maxHp, 'the shot passes through the blocking moth and hits the boss');
  assert.ok(moth.hp < moth.maxHp, 'the blocking moth also takes damage');
});

test('pickup feedback reports both delivered star cargo and experience', () => {
  const run = createRun(102);
  run.nextSpawn = 999;
  run.player.fire = 999;
  const enemy = { id: 103, x: 640, y: 760, hp: 1, maxHp: 20, speed: 0, radius: 14, kind: 'moth' as const, hit: 0, attack: 99, orbitHit: 0 };
  run.enemies.push(enemy);
  run.shots.push({ id: 104, x: enemy.x, y: enemy.y, vx: 0, vy: 0, life: .5, damage: 2, hostile: false, radius: 6, pierce: 0, hitIds: [] });

  step(run, { x: 0, y: 0, dash: false }, .016);

  const drop = run.pickups[0];
  assert.ok(drop);
  run.player.x = drop.x; run.player.y = drop.y;
  step(run, { x: 0, y: 0, dash: false }, .016);

  const pickup = run.events.find(event => event.kind === 'pickup');
  assert.equal(pickup?.cargo, 1);
  assert.equal(pickup?.xp, 1);
});

test('each lit beacon asks for more cargo on the next delivery', () => {
  const run = createRun(105);
  assert.equal(objective(run).title, '收集星光 · 0/20');
  run.beacons[0].lit = true;
  assert.equal(objective(run).title, '收集星光 · 0/36');
  run.beacons[1].lit = true;
  assert.equal(objective(run).title, '收集星光 · 0/52');
  run.cargo = 52;
  assert.match(objective(run).title, /送达/);
});
