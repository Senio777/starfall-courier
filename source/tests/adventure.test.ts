import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../src/simulation.ts';
import { FOCUSES, BOONS, focusSkillIds, type FocusId } from '../src/adventure.ts';

const idle = { x: 0, y: 0, dash: false };

test('a fatal hit cannot be undone by a lighthouse delivery in the same simulation tick', () => {
  const run = rules.createRun(901);
  const tower = run.beacons[0];
  run.nextSpawn = run.player.fire = 999;
  run.player.hp = 1; run.cargo = rules.cargoRequired(run) + 2;
  run.player.x = tower.x; run.player.y = tower.y; tower.progress = .64;
  run.enemies = [{ id: run.nextId++, x: tower.x, y: tower.y, hp: 100, maxHp: 100, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 }];
  rules.step(run, idle, .02);
  assert.equal(run.status, 'lost');
  assert.equal(run.player.hp, 0);
  assert.equal(tower.lit, false);
  assert.equal(run.expedition.relicChoices.length, 0);
  assert.equal(run.events.some(event => event.kind === 'deliver'), false);
});

test('banked run identity prevents a stale checkpoint from being paid again after save deletion failed', () => {
  const profile = rules.createProgression();
  const run = rules.createRun(902);
  const stale = rules.resumeRun(rules.serializeRun(run));
  assert.ok(stale);
  assert.ok(typeof run.adventure.id === 'string' && run.adventure.id.length >= 8);
  run.status = 'won';
  const reward = rules.settleRun(run, profile);
  assert.ok(reward > 0);
  assert.equal(profile.lastSettledRunId, run.adventure.id);
  const restoredProfile = rules.parseProgression(JSON.stringify(profile));
  stale.status = 'won';
  assert.equal(rules.settleRun(stale, restoredProfile), 0);
  assert.equal(restoredProfile.stamps, reward);
  assert.equal(restoredProfile.runs, 1);
  assert.equal(stale.rewardClaimed, true);
});

test('focused upgrade offers and rerolls always include an unfinished rank-two pair while rarity odds stay unchanged', () => {
  assert.deepEqual(rules.UPGRADE_RARITIES.map(item => item.weight), [52, 26, 13, 6, 2, 1]);
  assert.equal(Object.keys(FOCUSES).length, 4);
  for (const focus of ['storm', 'frost', 'solar'] as FocusId[]) for (const seed of [13, 29, 59, 107]) {
    const run = rules.createRun(seed, rules.createProgression(), { focus });
    run.nextSpawn = run.player.fire = 999;
    const skills = focusSkillIds(focus);
    for (let i = 0; i < 6; i++) {
      run.xp = run.nextXp;
      rules.step(run, idle, .01);
      const unfinished = skills.filter(id => (run.upgrades[id] ?? 0) < 2);
      if (unfinished.length) assert.ok(run.choices.some(id => unfinished.includes(id)));
      if (run.adventure.boonChoices.length) rules.dismissEncounter(run);
      if (run.expedition.rerolls > 0) {
        rules.rerollUpgrades(run);
        if (unfinished.length) assert.ok(run.choices.some(id => unfinished.includes(id)));
      }
      const id = run.choices.find(id => unfinished.includes(id)) ?? run.choices[0];
      assert.equal(rules.chooseUpgrade(run, id), true);
    }
    assert.ok(run.expedition.awakenings.includes(focus as 'storm' | 'frost' | 'solar'));
  }
});

test('focused selection falls back to normal unique offers when both focus skills reached rank two', () => {
  const run = rules.createRun(903, rules.createProgression(), { focus: 'storm' });
  run.nextSpawn = run.player.fire = 999;
  run.upgrades.chain = run.upgrades.pierce = 3; run.player.chain = run.player.pierce = 3;
  run.xp = run.nextXp;
  rules.step(run, idle, .01);
  assert.equal(run.choices.length, 3);
  assert.equal(new Set(run.choices).size, 3);
  assert.ok(!run.choices.includes('chain') && !run.choices.includes('pierce'));
});

test('optional sites are seeded, outside the starting point and tower zones, and open once after a dwell', () => {
  const run = rules.createRun(904), repeat = rules.createRun(904);
  assert.deepEqual(run.adventure.sites, repeat.adventure.sites);
  assert.equal(run.adventure.sites.length, 2);
  const site = run.adventure.sites[0];
  for (const other of [{ x: 600, y: 720 }, ...run.beacons]) assert.ok(Math.hypot(site.x - other.x, site.y - other.y) > 100);
  run.nextSpawn = run.player.fire = 999;
  run.player.x = site.x; run.player.y = site.y;
  for (let frame = 0; frame < 7; frame++) rules.step(run, idle, .1);
  assert.equal(run.adventure.pendingSite, site.id);
  assert.deepEqual(run.adventure.boonChoices, ['tea', 'lesson', 'supply']);
  const frozen = rules.serializeRun(run);
  rules.step(run, { x: 1, y: 0, dash: true }, .1);
  assert.equal(rules.serializeRun(run), frozen);
  assert.equal(rules.chooseUpgrade(run, 'power'), false);
  assert.equal(rules.chooseBoon(run, 'tea'), true);
  assert.equal(rules.chooseBoon(run, 'tea'), false);
  assert.equal(site.claimed, true);
  assert.deepEqual(run.adventure.boons, ['tea']);
  for (let frame = 0; frame < 10; frame++) rules.step(run, idle, .1);
  assert.equal(run.adventure.pendingSite, null);
});

test('every boon has accurate previews and its advertised one-time reward', () => {
  for (const id of Object.keys(BOONS) as (keyof typeof BOONS)[]) {
    const run = rules.createRun(905);
    const site = run.adventure.sites.find(site => site.kind === (id === 'tea' ? 'spring' : 'observatory'))!;
    run.nextSpawn = run.player.fire = 999;
    run.player.x = site.x; run.player.y = site.y; run.player.hp = 1;
    for (let i = 0; i < 7; i++) rules.step(run, idle, .1);
    const before = structuredClone(run);
    assert.match(rules.boonPreview(run, id), /→|\+/);
    assert.equal(rules.chooseBoon(run, id), true);
    if (id === 'tea') { assert.equal(run.player.maxHp, before.player.maxHp + 1); assert.equal(run.player.hp, 4); }
    if (id === 'lesson') assert.equal(run.xp, before.xp + Math.ceil(run.nextXp * .65));
    if (id === 'supply') assert.equal(run.cargo, before.cargo + 12);
    if (id === 'reroll') assert.equal(run.expedition.rerolls, before.expedition.rerolls + 1);
    assert.equal(run.adventure.boonChoices.length, 0);
  }
});

test('dismissing an encounter marks only that site complete and grants nothing', () => {
  const run = rules.createRun(906); const site = run.adventure.sites[0];
  run.nextSpawn = run.player.fire = 999; run.player.x = site.x; run.player.y = site.y;
  for (let i = 0; i < 7; i++) rules.step(run, idle, .1);
  const before = { player: { ...run.player }, cargo: run.cargo, xp: run.xp, rerolls: run.expedition.rerolls };
  assert.equal(rules.dismissEncounter(run), true);
  assert.equal(rules.dismissEncounter(run), false);
  assert.deepEqual(run.player, before.player); assert.equal(run.cargo, before.cargo); assert.equal(run.xp, before.xp);
  assert.equal(run.expedition.rerolls, before.rerolls);
  assert.equal(site.claimed, true); assert.equal(run.adventure.boons.length, 0);
});

test('pending encounters survive checkpoints, old checkpoints migrate deterministically and bad adventure fields reject safely', () => {
  const run = rules.createRun(907, rules.createProgression(), { focus: 'solar', runId: 'test-fixed-expedition-907' });
  const site = run.adventure.sites[1]; run.nextSpawn = run.player.fire = 999; run.player.x = site.x; run.player.y = site.y;
  for (let i = 0; i < 7; i++) rules.step(run, idle, .1);
  assert.deepEqual(rules.resumeRun(rules.serializeRun(run))?.adventure, run.adventure);
  const legacy = JSON.parse(rules.serializeRun(run)); delete legacy.state.adventure;
  const rawLegacy = JSON.stringify(legacy);
  const old = rules.resumeRun(rawLegacy); assert.ok(old);
  assert.equal(old.adventure.focus, 'free');
  assert.equal(old.adventure.id, rules.resumeRun(rawLegacy)?.adventure.id);
  const stable = rules.resumeRun(rules.serializeRun(old)); assert.equal(stable?.adventure.id, old.adventure.id);
  for (const mutate of [
    (s: any) => s.adventure.id = 'x'.repeat(161),
    (s: any) => s.adventure.focus = 'unknown',
    (s: any) => s.adventure.pendingSite = 99,
    (s: any) => s.adventure.boonChoices = ['tea', 'tea'],
    (s: any) => s.adventure.sites[0].x = -100,
    (s: any) => s.adventure.boons = ['tea', 'lesson', 'supply'],
    (s: any) => s.adventure.damageTaken = -1,
  ]) {
    const saved = JSON.parse(rules.serializeRun(run)); mutate(saved.state);
    assert.equal(rules.resumeRun(JSON.stringify(saved)), null);
  }
});

test('dead or sunrise-expired couriers cannot choose pending healing rewards', () => {
  for (const failure of ['health', 'sunrise']) {
    const run = rules.createRun(908); const site = run.adventure.sites[0];
    run.nextSpawn = run.player.fire = 999; run.player.x = site.x; run.player.y = site.y;
    for (let i = 0; i < 7; i++) rules.step(run, idle, .1);
    if (failure === 'health') run.player.hp = 0; else run.elapsed = 180;
    assert.equal(rules.chooseBoon(run, 'tea'), false);
    run.expedition.relicChoices = ['heart']; assert.equal(rules.chooseRelic(run, 'heart'), false);
    run.choices = ['heal']; assert.equal(rules.chooseUpgrade(run, 'heal'), false);
  }
});

test('walking and dashing across a site do not open a choice, and a new dwell starts from zero after movement', () => {
  const run = rules.createRun(909), site = run.adventure.sites[0];
  run.nextSpawn = run.player.fire = 999;
  run.player.x = site.x; run.player.y = site.y;
  rules.step(run, idle, .1); rules.step(run, idle, .1);
  assert.ok(site.progress > 0);
  rules.step(run, { x: .2, y: 0, dash: false }, .1);
  assert.equal(site.progress, 0);
  assert.equal(run.adventure.pendingSite, null);
  run.player.x = site.x; run.player.y = site.y;
  rules.step(run, { x: 0, y: 0, dash: true }, .1);
  assert.equal(site.progress, 0);
  assert.equal(run.adventure.pendingSite, null);
  run.player.x = site.x; run.player.y = site.y; run.player.dashTime = 0;
  for (let i = 0; i < 6; i++) rules.step(run, idle, .1);
  assert.equal(run.adventure.pendingSite, null);
  rules.step(run, idle, .1);
  assert.equal(run.adventure.pendingSite, site.id);
});

test('extra rerolls cap at four, survive a checkpoint and cannot bypass an encounter or relic choice', () => {
  const run = rules.createRun(910), site = run.adventure.sites[1];
  run.nextSpawn = run.player.fire = 999;
  run.expedition.rerolls = 4;
  run.player.x = site.x; run.player.y = site.y;
  for (let i = 0; i < 7; i++) rules.step(run, idle, .1);
  assert.match(rules.boonPreview(run, 'reroll'), /4 → 4/);
  run.choices = ['power']; run.choiceRarities = { power: 'common' };
  run.expedition.relicChoices = ['heart'];
  assert.equal(rules.chooseRelic(run, 'heart'), false);
  assert.equal(rules.chooseUpgrade(run, 'power'), false);
  assert.equal(rules.rerollUpgrades(run), false);
  assert.equal(rules.chooseBoon(run, 'reroll'), true);
  assert.equal(run.expedition.rerolls, 4);
  assert.equal(rules.chooseUpgrade(run, 'power'), false);
  assert.equal(rules.chooseRelic(run, 'heart'), true);
  assert.equal(rules.rerollUpgrades(run), true);
  assert.equal(run.expedition.rerolls, 3);
  assert.equal(rules.resumeRun(rules.serializeRun(run))?.expedition.rerolls, 3);
});

test('sunrise takes precedence over a tower completing or a site opening at that instant', () => {
  for (const target of ['tower', 'site']) {
    const run = rules.createRun(911);
    run.nextSpawn = run.player.fire = 999; run.elapsed = 179.99;
    const tower = run.beacons[0], site = run.adventure.sites[0];
    if (target === 'tower') { run.player.x = tower.x; run.player.y = tower.y; run.cargo = rules.cargoRequired(run); tower.progress = .64; }
    else { run.player.x = site.x; run.player.y = site.y; site.progress = .64; }
    rules.step(run, idle, .02);
    assert.equal(run.status, 'lost'); assert.equal(tower.lit, false); assert.equal(run.adventure.pendingSite, null);
  }
});

test('unsafe run counters and impossible kill totals are rejected before a summary can reach settlement', () => {
  for (const key of ['cargo', 'delivered', 'kills', 'xp', 'level', 'nextXp', 'nextId', 'combo', 'comboBest'] as const) {
    const run = rules.createRun(912); run[key] = Number.MAX_SAFE_INTEGER + 1;
    assert.equal(rules.resumeRun(rules.serializeRun(run)), null, `unsafe ${key}`);
  }
  for (const mutate of [
    (run: rules.Run) => { run.expedition.eliteKills = run.kills + 1; },
    (run: rules.Run) => { run.comboBest = run.kills + 1; },
    (run: rules.Run) => { run.combo = run.kills + 1; },
  ]) {
    const run = rules.createRun(913); mutate(run);
    assert.equal(rules.resumeRun(rules.serializeRun(run)), null);
  }
});

test('a boss-targeted shot that crossed seventeen real enemies remains a valid checkpoint', () => {
  const run = rules.createRun(914);
  run.nextSpawn = run.player.fire = 999;
  for (let index = 0; index < 18; index++) run.enemies.push({ id: index + 1, x: 630 + index * 5, y: 755, hp: 1000, maxHp: 1000, speed: 0, radius: 14, kind: 'moth', hit: 0, attack: 99, orbitHit: 0 });
  run.enemies.push({ id: 19, x: 900, y: 755, hp: 1800, maxHp: 1800, speed: 0, radius: 36, kind: 'boss', hit: 0, attack: 99, orbitHit: 0 });
  run.nextId = 21; run.bossSpawned = true;
  run.shots = [{ id: 20, x: 600, y: 755, vx: 520, vy: 0, life: 1, damage: 13, hostile: false, radius: 6, pierce: 0, hitIds: [], targetId: 19 }];
  for (let frame = 0; frame < 40 && (run.shots[0]?.hitIds.length ?? 0) <= 16; frame++) rules.step(run, idle, .01);
  assert.ok(run.shots[0]?.hitIds.length > 16, 'the normal boss-aimed projectile crossed more than sixteen blockers');
  const restored = rules.resumeRun(rules.serializeRun(run));
  assert.ok(restored);
  assert.deepEqual(restored.shots[0].hitIds, run.shots[0].hitIds);
});

test('projectile hit ids allow the real population limit but reject duplicate and unsafe entity ids', () => {
  const run = rules.createRun(915);
  run.shots = [{ id: 101, x: 600, y: 755, vx: 520, vy: 0, life: .5, damage: 13, hostile: false, radius: 6, pierce: 0, hitIds: Array.from({ length: 85 }, (_, index) => index + 1), targetId: 1099 }];
  assert.ok(rules.resumeRun(rules.serializeRun(run)), 'old checkpoints can contain valid larger ids independently of nextId');
  for (const mutate of [
    (state: rules.Run) => { state.shots[0].hitIds = Array.from({ length: 86 }, (_, index) => index + 1); },
    (state: rules.Run) => { state.shots[0].hitIds = [1, 1]; },
    (state: rules.Run) => { state.shots[0].hitIds = [Number.MAX_SAFE_INTEGER + 1]; },
    (state: rules.Run) => { state.shots[0].hitIds = [0]; },
    (state: rules.Run) => { state.shots[0].targetId = Number.MAX_SAFE_INTEGER + 1; },
    (state: rules.Run) => { state.shots[0].id = -1; },
    (state: rules.Run) => { state.pickups = [{ id: Number.MAX_SAFE_INTEGER + 1, x: 50, y: 50, value: 1, xp: 1 }]; },
    (state: rules.Run) => { state.pickups = [{ id: 1, x: 50, y: 50, value: 1.5, xp: 1 }]; },
  ]) {
    const state = structuredClone(run); mutate(state);
    assert.equal(rules.resumeRun(rules.serializeRun(state)), null);
  }
});
