import { writeFileSync } from 'node:fs';
import { createRun, step, chooseUpgrade, chooseRelic, chooseBoon, dismissEncounter, createProgression, WORLD, cargoRequired, type Run, type UpgradeId } from '../src/simulation.ts';
import { LANTERNS, ROUTES, type LanternId, type RouteId, type RelicId } from '../src/expedition.ts';
import { type FocusId, type BoonId } from '../src/adventure.ts';

type Strategy = 'damage' | 'awakening' | 'defense' | 'explorer';
const STRATEGIES: Strategy[] = ['damage', 'explorer'];
const SEEDS = [17, 29, 51];
const damagePriority: UpgradeId[] = ['power', 'haste', 'pierce', 'chain', 'aegis', 'comet', 'echo', 'orbit', 'heal', 'speed', 'magnet', 'frost'];
const second = (value: number) => Math.round(value * 10) / 10;
function priority(run: Run, strategy: Strategy): UpgradeId[] {
  const emergency: UpgradeId[] = run.player.hp < 4 ? ['heal', 'aegis'] : [];
  if (strategy === 'awakening' || strategy === 'explorer') {
    const pair: UpgradeId[] = run.expedition.lantern === 'ember' ? ['orbit', 'frost'] : run.expedition.lantern === 'storm' ? ['chain', 'pierce'] : ['comet', 'aegis'];
    return [...emergency, ...pair.filter(id => (run.upgrades[id] ?? 0) < 2), ...damagePriority];
  }
  if (strategy === 'defense') {
    const safety: UpgradeId[] = [];
    if (run.player.aegis < 2) safety.push('aegis');
    if (run.player.frost < 1) safety.push('frost');
    if (!(run.upgrades.speed ?? 0)) safety.push('speed');
    if (!(run.upgrades.heal ?? 0)) safety.push('heal');
    return [...emergency, ...safety, ...damagePriority];
  }
  return [...emergency, ...damagePriority];
}
function pickRelic(run: Run, strategy: Strategy) {
  const preferences: RelicId[] = strategy === 'defense' ? ['shell', 'heart', 'prism', 'hourglass', 'clover', 'feather']
    : run.player.hp < 4 ? ['heart', 'shell', 'prism', 'clover', 'hourglass', 'feather'] : ['prism', 'clover', 'hourglass', 'shell', 'heart', 'feather'];
  return preferences.find(id => run.expedition.relicChoices.includes(id)) ?? run.expedition.relicChoices[0];
}

const runs = [];
for (const combo of [true, false]) for (const strategy of STRATEGIES) for (const route of Object.keys(ROUTES) as RouteId[]) for (const lantern of Object.keys(LANTERNS) as LanternId[]) for (const seed of SEEDS) {
  const focus: FocusId = strategy === 'awakening' || strategy === 'explorer' ? lantern === 'ember' ? 'frost' : lantern === 'storm' ? 'storm' : 'solar' : 'free';
  const run = createRun(seed, createProgression(), { route, lantern, focus, runId: `subtraction-${combo}-${strategy}-${route}-${lantern}-${seed}` });
  const stages = { beacons: [] as number[], awakening: null as number | null, boss: null as number | null, phase2: null as number | null, bossDefeated: null as number | null };
  let previousLit = 0;
  for (let frame = 0; frame < (WORLD.duration + 1) * 60 && run.status === 'playing'; frame++) {
    if (run.adventure.pendingSite !== null) {
      if (strategy === 'explorer') {
        const choices: BoonId[] = run.player.hp < run.player.maxHp - 1 ? ['tea', 'lesson', 'supply', 'reroll'] : ['lesson', 'supply', 'tea', 'reroll'];
        const boon = choices.find(id => run.adventure.boonChoices.includes(id))!;
        if (!chooseBoon(run, boon)) throw new Error(`${strategy}/${route}/${lantern}/${seed}: boon choice deadlock`);
      } else if (!dismissEncounter(run)) throw new Error(`${strategy}/${route}/${lantern}/${seed}: encounter dismiss deadlock`);
    }
    if (run.expedition.relicChoices.length && !chooseRelic(run, pickRelic(run, strategy))) throw new Error(`${strategy}/${route}/${lantern}/${seed}: relic choice deadlock`);
    if (run.choices.length) {
      const choice = priority(run, strategy).find(id => run.choices.includes(id)) ?? run.choices[0];
      if (!chooseUpgrade(run, choice)) throw new Error(`${strategy}/${route}/${lantern}/${seed}: upgrade choice deadlock`);
    }
    if (run.expedition.awakenings.length && stages.awakening === null) stages.awakening = second(run.elapsed);
    const p = run.player, boss = run.enemies.find(enemy => enemy.kind === 'boss');
    const explorationSite = strategy === 'explorer' && !run.bossSpawned ? run.adventure.sites.filter(site => !site.claimed).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0] : undefined;
    let target = { x: 600 + Math.cos(run.elapsed / 5) * 280, y: 720 + Math.sin(run.elapsed / 5) * 280 };
    if (run.bossDefeated) target = WORLD.gate;
    else if (boss) { const a = Math.atan2(p.y - boss.y, p.x - boss.x) + .5; target = { x: boss.x + Math.cos(a) * 230, y: boss.y + Math.sin(a) * 230 }; }
    else if (explorationSite) target = explorationSite;
    else if (run.cargo >= cargoRequired(run)) target = run.beacons.filter(beacon => !beacon.lit).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0] ?? target;
    else if (run.pickups.length) target = run.pickups.slice().sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    let x = target.x - p.x, y = target.y - p.y;
    const length = Math.hypot(x, y); x /= Math.max(1, length); y /= Math.max(1, length);
    let danger = false;
    for (const enemy of run.enemies) {
      const distance = Math.hypot(enemy.x - p.x, enemy.y - p.y);
      if (distance < 90) { x += (p.x - enemy.x) / Math.max(1, distance) * (90 - distance) / 30; y += (p.y - enemy.y) / Math.max(1, distance) * (90 - distance) / 30; danger = true; }
    }
    if (explorationSite && length < 40 && !danger) { x = 0; y = 0; }
    step(run, { x, y, dash: danger && p.dashCooldown <= 0 }, 1 / 60, { combo });
    const lit = run.beacons.filter(beacon => beacon.lit).length;
    if (lit > previousLit) { stages.beacons.push(second(run.elapsed)); previousLit = lit; }
    const currentBoss = run.enemies.find(enemy => enemy.kind === 'boss');
    if (currentBoss && stages.boss === null) stages.boss = second(run.elapsed);
    if (currentBoss && currentBoss.hp <= currentBoss.maxHp * .6 && stages.phase2 === null) stages.phase2 = second(run.elapsed);
    if (run.bossDefeated && stages.bossDefeated === null) stages.bossDefeated = second(run.elapsed);
  }
  if (run.status === 'playing') throw new Error(`${strategy}/${route}/${lantern}/${seed}: simulation deadlock`);
  runs.push({ variant: combo ? 'baseline' : 'without-combo', towers: run.beacons.filter(beacon => beacon.lit).length, deliveredCargo: run.delivered, finalCargo: run.cargo, strategy, route, lantern, focus, seed, status: run.status, elapsed: second(run.elapsed), hp: run.player.hp, kills: run.kills, level: run.level, eliteKills: run.expedition.eliteKills, relics: run.expedition.relics, awakenings: run.expedition.awakenings, sitesClaimed: run.adventure.sites.filter(site => site.claimed).length, boons: run.adventure.boons, stages, bossFight: stages.boss !== null && stages.bossDefeated !== null ? second(stages.bossDefeated - stages.boss) : null, phase2Fight: stages.phase2 !== null && stages.bossDefeated !== null ? second(stages.bossDefeated - stages.phase2) : null });
}
const average = (values: number[]) => values.length ? second(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;
const summary = ['baseline', 'without-combo'].flatMap(variant => STRATEGIES.flatMap(strategy => (Object.keys(ROUTES) as RouteId[]).map(route => {
  const group = runs.filter(run => run.variant === variant && run.strategy === strategy && run.route === route), wins = group.filter(run => run.status === 'won');
  return { variant, strategy, route, count: group.length, wins: wins.length,
    averageSeconds: average(group.map(run => run.elapsed)), averageTowers: average(group.map(run => run.towers)),
    averageKills: average(group.map(run => run.kills)), averageDeliveredCargo: average(group.map(run => run.deliveredCargo)),
    meanWinningSeconds: average(wins.map(run => run.elapsed)), deathsBefore60: group.filter(run => run.status === 'lost' && run.elapsed < 60).length,
    bossReached: group.filter(run => run.stages.boss !== null).length, awakenedRuns: group.filter(run => run.awakenings.length).length };
})));
const pairs = runs.filter(run => run.variant === 'baseline').map(run => {
  const other = runs.find(candidate => candidate.variant === 'without-combo' && candidate.seed === run.seed && candidate.strategy === run.strategy && candidate.route === run.route && candidate.lantern === run.lantern)!;
  return { seed: run.seed, strategy: run.strategy, route: run.route, lantern: run.lantern,
    baseline: { result: run.status, elapsed: run.elapsed, towers: run.towers },
    withoutCombo: { result: other.status, elapsed: other.elapsed, towers: other.towers } };
});
const result = { configuration: { profile: 'empty-workshop', seeds: SEEDS, strategies: STRATEGIES, tick: '1/60 simulation seconds', rules: 'only combo streak/reward disabled; normal enemy, skill, relic and objective rules retained' }, summary, pairs, runs };
writeFileSync('docs/ablation-v07-results.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify({ summary, pairedRuns: pairs.length, changedWinResults: pairs.filter(pair => pair.baseline.result !== pair.withoutCombo.result).length }, null, 2));
