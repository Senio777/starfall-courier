import test from 'node:test';
import assert from 'node:assert/strict';
import { createRun, createProgression, step, cargoRequired, serializeRun, resumeRun, type Enemy } from '../src/simulation.ts';
const none = { x: 0, y: 0, dash: false };
const enemy = (kind: Enemy['kind'], x = 600, y = 760): Enemy => ({ id: 50, x, y, hp: 100, maxHp: 100, speed: 0, radius: 21, kind, hit: 0, attack: 2, orbitHit: 0 });

test('first-night welcome star is collected once, with the real pickup event and saveable lesson flags', () => {
  const run = createRun(42, createProgression(), { tutorial: true });
  const pickups = [];
  for (let i = 0; i < 9; i++) { step(run, none, .1); pickups.push(...run.events.filter(event => event.kind === 'pickup')); }
  assert.equal(run.cargo, 1); assert.equal(run.xp, 1); assert.equal(pickups.length, 1);
  assert.equal(pickups[0].cargo, 1); assert.equal(run.lessons?.gift, true);
  const restored = resumeRun(serializeRun(run))!;
  assert.equal(restored.lessons?.gift, true);
  for (let i = 0; i < 8; i++) step(restored, none, .1);
  assert.equal(restored.cargo, 1);
  assert.equal(createRun(42).lessons, undefined, 'old rules and old saves do not receive a new tutorial automatically');
});

test('tutorial cues wait for their actual mechanic and do not repeat after saving', () => {
  const run = createRun(42, createProgression(), { tutorial: true });
  step(run, none, .01); assert.equal(run.events.some(event => event.kind === 'lesson'), false);
  run.enemies.push(enemy('beetle', 950, 760)); run.nextId = 51;
  step(run, none, .01); assert.equal(run.events.find(event => event.kind === 'lesson')?.id, 'attack');
  run.cargo = cargoRequired(run) - 4;
  step(run, none, .01); assert.equal(run.events.find(event => event.kind === 'lesson')?.id, 'delivery');
  run.enemies[0].x = 670;
  step(run, none, .01); assert.equal(run.events.find(event => event.kind === 'lesson')?.id, 'dash');
  const restored = resumeRun(serializeRun(run))!;
  step(restored, none, .01); assert.equal(restored.events.some(event => event.kind === 'lesson'), false);
  const invalid = JSON.parse(serializeRun(run)); invalid.state.lessons.gift = 'yes';
  assert.equal(resumeRun(JSON.stringify(invalid)), null);
});

test('hurt events identify boss contact and boss projectiles for stronger, accurate feedback', () => {
  const contact = createRun(42); contact.enemies.push(enemy('boss')); contact.nextId = 51;
  step(contact, none, .01); assert.equal(contact.events.find(event => event.kind === 'hit')?.id, 'boss');
  const projectile = createRun(42);
  projectile.shots.push({ id: 2, x: 600, y: 760, vx: 0, vy: 0, life: 2, damage: 1, hostile: true, source: 'boss', radius: 8, pierce: 0, hitIds: [] }); projectile.nextId = 3;
  step(projectile, none, .01); assert.equal(projectile.events.find(event => event.kind === 'hit')?.id, 'boss');
  projectile.shots.push({ id: 4, x: 900, y: 900, vx: 0, vy: 0, life: 2, damage: 1, hostile: true, source: 'boss', radius: 8, pierce: 0, hitIds: [] }); projectile.nextId = 5;
  const raw = JSON.parse(serializeRun(projectile)); raw.state.shots[0].source = 'forged';
  assert.equal(resumeRun(JSON.stringify(raw)), null);
});
