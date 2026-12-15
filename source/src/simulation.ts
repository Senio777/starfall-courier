import { createExpedition, LANTERNS, ROUTES, RELICS, AWAKENINGS, type Expedition, type LanternId, type RouteId, type RelicId, type AwakeningId } from './expedition.ts';
import { createAdventure, FOCUSES, BOONS, focusSkillIds, siteChoiceIds, type Adventure, type FocusId, type BoonId } from './adventure.ts';
import { normalizeChallengeIds, validateChallengeIds, runDuration, type ChallengeId } from './challenges.ts';
export const WORLD = { width: 1200, height: 1400, gate: { x: 600, y: 720 }, duration: 180 };
export type Input = { x: number; y: number; dash: boolean };
export type Enemy = { id: number; x: number; y: number; hp: number; maxHp: number; speed: number; radius: number; kind: 'moth' | 'beetle' | 'wisp' | 'spitter' | 'boss'; hit: number; attack: number; orbitHit: number; elite?: boolean; challengeElite?: boolean };
export type Shot = { id: number; x: number; y: number; vx: number; vy: number; life: number; damage: number; hostile: boolean; radius: number; pierce: number; hitIds: number[]; targetId?: number; source?: Enemy['kind'] };
export type Pickup = { id: number; x: number; y: number; value: number; xp: number };
export type UpgradeRarityId = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';
export const UPGRADE_RARITIES = [
  { id: 'common', name: '普通', color: '#f5f2e8', weight: 52, rankGain: 1 },
  { id: 'uncommon', name: '优良', color: '#76e39a', weight: 26, rankGain: 2 },
  { id: 'rare', name: '稀有', color: '#76c8ff', weight: 13, rankGain: 3 },
  { id: 'epic', name: '史诗', color: '#bd9aff', weight: 6, rankGain: 4 },
  { id: 'legendary', name: '传说', color: '#ffb35f', weight: 2, rankGain: 5 },
  { id: 'mythic', name: '神话', color: '#ff727e', weight: 1, rankGain: 6 }
] as const;
export function rollUpgradeRarity(roll: number): UpgradeRarityId {
  let cursor = Math.max(0, Math.min(.999999999, roll)) * 100;
  for (const rarity of UPGRADE_RARITIES) {
    cursor -= rarity.weight;
    if (cursor < 0) return rarity.id;
  }
  return 'mythic';
}
const XP_BY_ENEMY: Record<Enemy['kind'], number> = { moth: 1, wisp: 2, beetle: 3, spitter: 3, boss: 18 };
export function calculateExperienceDrop(kind: Enemy['kind'], elapsed: number, level: number) {
  const nightGrowth = 1 + Math.floor(Math.max(0, elapsed) / 30) * .2;
  const levelGrowth = 1 + Math.floor(Math.max(0, level - 1) / 5) * .1;
  return Math.max(1, Math.round(XP_BY_ENEMY[kind] * nightGrowth * levelGrowth));
}
export function experienceTint(xp: number) {
  if (xp <= 0) return 0xffd584;
  if (xp === 1) return 0xf5f2e8;
  if (xp <= 3) return 0x76e39a;
  if (xp <= 6) return 0x76c8ff;
  if (xp <= 9) return 0xbd9aff;
  if (xp <= 14) return 0xffb35f;
  return 0xff727e;
}
export type ProgressionId = 'lamp' | 'courier' | 'firefly';
export type Progression = { version: 1; stamps: number; runs: number; upgrades: Record<ProgressionId, number>; lastSettledRunId?: string };
export const PROGRESSION_UPGRADES: Record<ProgressionId, { name: string; subtitle: string; icon: string; color: string; costs: number[]; ranks: string[] }> = {
  lamp: { name: '灯火校准', subtitle: '更亮，也射得更快', icon: '✦', color: '#ffcd7a', costs: [4, 6, 9, 12, 16], ranks: ['伤害 +15% · 攻速 +6%', '伤害 +15% · 攻速 +6%', '伤害 +15% · 攻速 +6%', '伤害 +15% · 攻速 +6%', '伤害 +15% · 攻速 +6%'] },
  courier: { name: '邮差训练', subtitle: '夜路走熟，脚步更稳', icon: '➶', color: '#a5d7ed', costs: [4, 6, 9, 12, 16], ranks: ['生命 +1 · 移速 +3% · 闪避恢复更快', '生命 +1 · 移速 +3% · 闪避恢复更快', '生命 +1 · 移速 +3% · 闪避恢复更快', '生命 +1 · 移速 +3% · 闪避恢复更快', '生命 +1 · 移速 +3% · 闪避恢复更快'] },
  firefly: { name: '萤火口袋', subtitle: '拾起更多夜晚的赠礼', icon: '◎', color: '#9fe5c4', costs: [4, 6, 9, 12, 16], ranks: ['拾取范围 +24', '拾取范围 +24', '星光收获 +1 · 拾取范围 +24', '拾取范围 +24', '星光收获 +1 · 拾取范围 +24'] }
};
export function createProgression(): Progression { return { version: 1, stamps: 0, runs: 0, upgrades: { lamp: 0, courier: 0, firefly: 0 } }; }
export function parseProgression(raw: string | null): Progression {
  try {
    const value = JSON.parse(raw || 'null') as Progression;
    if (value?.version !== 1 || !Number.isSafeInteger(value.stamps) || value.stamps < 0 || !Number.isSafeInteger(value.runs) || value.runs < 0 || !value.upgrades) return createProgression();
    for (const id of Object.keys(PROGRESSION_UPGRADES) as ProgressionId[]) if (!Number.isInteger(value.upgrades[id]) || value.upgrades[id] < 0 || value.upgrades[id] > 5) return createProgression();
    if (value.lastSettledRunId !== undefined && (typeof value.lastSettledRunId !== 'string' || value.lastSettledRunId.length < 8 || value.lastSettledRunId.length > 160)) return createProgression();
    return value;
  } catch { return createProgression(); }
}
export function buyProgressionUpgrade(profile: Progression, id: ProgressionId) {
  const rank = profile.upgrades[id];
  const upgrade = PROGRESSION_UPGRADES[id];
  if (rank >= upgrade.costs.length) return false;
  const cost = upgrade.costs[rank];
  if (profile.stamps < cost) return false;
  profile.stamps -= cost;
  profile.upgrades[id]++;
  return true;
}
export function calculateRunReward(state: Run) {
  const reward = 2 + Math.floor(state.kills / 10) + state.beacons.filter(beacon => beacon.lit).length * 2 + (state.bossDefeated ? 4 : 0) + (state.status === 'won' ? 3 : 0) + state.expedition.eliteKills - (state.challengeEliteKills ?? 0);
  return state.expedition.route === 'eclipse' ? Math.ceil(reward * 1.35) : reward;
}
export function settleRun(state: Run, profile: Progression) {
  if (state.status === 'playing' || state.rewardClaimed) return 0;
  if (profile.lastSettledRunId === state.adventure.id) { state.rewardClaimed = true; return 0; }
  const reward = calculateRunReward(state);
  state.rewardClaimed = true;
  profile.stamps += reward;
  profile.runs++;
  profile.lastSettledRunId = state.adventure.id;
  return reward;
}
export type Event = { kind: 'hit' | 'kill' | 'pickup' | 'deliver' | 'dash' | 'level' | 'boss' | 'win' | 'combo' | 'chain' | 'ward' | 'comet' | 'awakening' | 'nova' | 'elite' | 'relic' | 'encounter' | 'boon' | 'lesson'; x: number; y: number; target?: { x: number; y: number }; cargo?: number; xp?: number; id?: string };
export type Lessons = { gift: boolean; attack: boolean; delivery: boolean; threat: boolean };
export type DeliveryVariant = 'critical' | 'full' | 'combo' | 'quiet';
export const DELIVERY_VARIANTS: readonly DeliveryVariant[] = ['critical', 'full', 'combo', 'quiet'];
export type FirstNight = { bossWarningAt: number | null; dodges: number; lastDamage: { at: number; source: Enemy['kind'] | 'unknown'; projectile: boolean } | null };
export type SimulationRules = { combo?: boolean };
export type UpgradeId = 'power' | 'echo' | 'haste' | 'magnet' | 'speed' | 'heal' | 'orbit' | 'frost' | 'pierce' | 'chain' | 'aegis' | 'comet';
export const UPGRADE_MAX_RANKS: Record<UpgradeId, number> = { power: 5, echo: 3, haste: 5, magnet: 5, speed: 5, heal: 5, orbit: 3, frost: 3, pierce: 3, chain: 3, aegis: 3, comet: 3 };
export const UPGRADES: Record<UpgradeId, { name: string; sub: string; description: string; icon: string; color: string }> = {
  power: { name: '浓缩星火', sub: '让每一点光更有分量', description: '灯火伤害 +35%', icon: '✦', color: '#ffcd7a' },
  echo: { name: '回声灯芯', sub: '两束光，总比一束亮', description: '增加 1 枚散射光弹', icon: '⋈', color: '#baa6ff' },
  haste: { name: '不熄余烬', sub: '让夜色来不及靠近', description: '自动攻击速度 +22%', icon: 'ϟ', color: '#ffb39e' },
  magnet: { name: '萤火口袋', sub: '小小星光，自会归来', description: '星光拾取范围 +60%', icon: '◎', color: '#9fe5c4' },
  speed: { name: '晚风信笺', sub: '风会帮忙捎一段路', description: '移动速度 +16% · 闪避更快恢复', icon: '➶', color: '#a5d7ed' },
  heal: { name: '月露茶', sub: '休息一下，再出发', description: '恢复 3 点生命 · 最大生命 +1', icon: '♡', color: '#ffadbb' },
  orbit: { name: '同行萤火', sub: '这趟夜路，你不孤单', description: '增加一只环绕伤敌的萤火', icon: '◌', color: '#ffe798' },
  frost: { name: '月光薄霜', sub: '让追来的脚步慢一些', description: '身边的敌人减速 25%', icon: '❋', color: '#b6e7ee' },
  pierce: { name: '穿星笔锋', sub: '一束星光，划过整条夜路', description: '灯火每级多贯穿 1 只夜兽', icon: '↟', color: '#ffd88b' },
  chain: { name: '连锁星火', sub: '让光在夜兽之间跳跃', description: '命中后闪电追击附近敌人，最多连跳 3 次', icon: 'ϟ', color: '#95d9ff' },
  aegis: { name: '灯罩护符', sub: '熄灭前，替你挡住一次伤害', description: '自动抵挡一次伤害；每升一级，恢复更快', icon: '⬡', color: '#c2b4ff' },
  comet: { name: '冲刺余烬', sub: '闪避时留下灼热的星火', description: '闪避期间灼伤附近夜兽，伤害与范围随等级提升', icon: '☄', color: '#ff9f80' }
};
export type Run = {
  version: 1; seed: number; random: number; elapsed: number; status: 'playing' | 'won' | 'lost';
  player: { x: number; y: number; hp: number; maxHp: number; speed: number; damage: number; fireRate: number; fire: number; invincible: number; dashTime: number; dashCooldown: number; dashMax: number; magnet: number; pickupBonus: number; multishot: number; orbit: number; frost: number; pierce: number; chain: number; aegis: number; aegisCooldown: number; comet: number; cometCooldown: number; facing: number };
  cargo: number; delivered: number; kills: number; xp: number; level: number; nextXp: number; nextSpawn: number; nextId: number;
  beacons: { x: number; y: number; name: string; lit: boolean; progress: number }[];
  enemies: Enemy[]; shots: Shot[]; pickups: Pickup[]; events: Event[]; choices: UpgradeId[]; choiceRarities: Partial<Record<UpgradeId, UpgradeRarityId>>;
  upgrades: Partial<Record<UpgradeId, number>>; bossSpawned: boolean; bossDefeated: boolean;
  combo: number; comboTimer: number; comboBest: number; rewardClaimed: boolean;
  expedition: Expedition;
  adventure: Adventure;
  lessons?: Lessons;
  firstNight?: FirstNight;
  deliveryReplies?: (DeliveryVariant | null)[];
  challenges?: ChallengeId[];
  workshop?: string;
  riskWave?: number;
  challengeEliteKills?: number;
};
export function cargoRequired(state: Pick<Run, 'beacons'> & Partial<Pick<Run, 'expedition' | 'challenges'>>) {
  const lit = Math.min(2, state.beacons.filter(beacon => beacon.lit).length);
  return (state.expedition?.route === 'eclipse' ? [28, 48, 68] : [20, 36, 52])[lit] * (state.challenges?.includes('freight') ? 2 : 1);
}
export function createRun(seed = Date.now() >>> 0, profile: Progression = createProgression(), options: { lantern?: LanternId; route?: RouteId; focus?: FocusId; runId?: string; tutorial?: boolean; firstJourney?: boolean; challenges?: ChallengeId[] } = {}): Run {
  const lamp = profile.upgrades.lamp;
  const courier = profile.upgrades.courier;
  const firefly = profile.upgrades.firefly;
  const state: Run = {
    version: 1, seed, random: seed || 1, elapsed: 0, status: 'playing',
    player: { x: 600, y: 760, hp: 6 + courier, maxHp: 6 + courier, speed: 196 * (1 + courier * .03), damage: 13 * (1 + lamp * .15), fireRate: .52 * (1 - lamp * .06), fire: .1, invincible: 0, dashTime: 0, dashCooldown: 0, dashMax: Math.max(2.5, 4 - courier * .3), magnet: 84 + firefly * 24, pickupBonus: Math.floor(firefly / 2), multishot: 1, orbit: 0, frost: 0, pierce: 0, chain: 0, aegis: 0, aegisCooldown: 0, comet: 0, cometCooldown: 0, facing: -Math.PI / 2 },
    cargo: 0, delivered: 0, kills: 0, xp: 0, level: 1, nextXp: 6, nextSpawn: 1.1, nextId: 1,
    beacons: [{ x: 295, y: 365, name: '晚风灯塔', lit: false, progress: 0 }, { x: 946, y: 556, name: '月湾灯塔', lit: false, progress: 0 }, { x: 535, y: 1150, name: '萤草灯塔', lit: false, progress: 0 }],
    enemies: [], shots: [], pickups: [], events: [], choices: [], choiceRarities: {}, upgrades: {}, bossSpawned: false, bossDefeated: false,
    combo: 0, comboTimer: 0, comboBest: 0, rewardClaimed: false, expedition: createExpedition(options), adventure: createAdventure(seed, options), deliveryReplies: [null, null, null],
    challenges: normalizeChallengeIds(options.challenges), workshop: `${lamp}-${courier}-${firefly}`
  };
  if (state.expedition.lantern === 'storm') { state.player.chain = 1; state.upgrades.chain = 1; state.player.damage *= .85; }
  if (state.expedition.lantern === 'guardian') { state.player.aegis = 1; state.upgrades.aegis = 1; state.player.hp++; state.player.maxHp++; state.player.fireRate *= 1.1; }
  if (options.tutorial) state.lessons = { gift: false, attack: false, delivery: false, threat: false };
  if (options.firstJourney) state.firstNight = { bossWarningAt: null, dodges: 0, lastDamage: null };
  if (state.challenges!.includes('dash')) state.player.dashMax *= 2;
  return state;
}
export function deliveryReplyVariant(state: Pick<Run, 'player' | 'cargo' | 'combo'>, required: number): DeliveryVariant {
  if (state.player.hp <= 1) return 'critical';
  if (state.cargo >= Math.ceil(required * 1.5)) return 'full';
  if (state.combo >= 5) return 'combo';
  return 'quiet';
}
export function deliveryReplyText(lantern: LanternId, variant: DeliveryVariant): string {
  const replies: Record<LanternId, Record<DeliveryVariant, string>> = {
    ember: {
      critical: '信封上还留着余温。先在灯下坐一会，下一段路我陪你。',
      full: '你带来的光比信里写的还多，今晚邻家的窗也能亮起来。',
      combo: '听见你一路赶来的脚步，连门前的星光也跳起了舞。',
      quiet: '你把信稳稳放下，这一点小光已经足够温暖今夜。'
    },
    storm: {
      critical: '风把你送到这里就够了。先护好自己，再替远方送一束光。',
      full: '这么多星光，够把两岸的回声都接起来了。谢谢你的远路。',
      combo: '你的脚步比风还快，回信还没写好，灯塔就先亮了。',
      quiet: '你送来一封安静的信，风也因此愿意在窗前多停一会。'
    },
    guardian: {
      critical: '这次轮到我们守着你。门还开着，灯下永远有归来的位置。',
      full: '你为别人多带了一份光，我们也为你多留一盏归家的灯。',
      combo: '一路上的夜色没能拦住你，这封信比约好的时辰还暖。',
      quiet: '平安送到，就是最好的消息。等你回程时，这盏灯还在。'
    }
  };
  return replies[lantern][variant];
}
export function firstNightReflection(state: Run): string | null {
  const first = state.firstNight;
  if (!first || state.status !== 'lost') return null;
  const learned = first.dodges > 0 ? '第一次夜行，你学会了用闪避穿过危险。' : state.lessons?.attack ? '第一次夜行，你学会了让灯火自动迎击夜兽。' : state.lessons?.gift ? '第一次夜行，你学会了靠近星光就能收下它。' : '第一次夜行，你迈出了送信的第一步。';
  if (state.elapsed >= runDuration(state) && state.player.hp > 0) return `${learned}刚才是天亮了；星光够一座灯塔时就先送达，别等攒满三座。`;
  const damage = first.lastDamage;
  if (state.player.hp <= 0 && damage && state.elapsed - damage.at <= .11) {
    if (damage.source === 'boss' && damage.projectile) return `${learned}刚才碰到了夜巡者的环形光弹；听到预警后先横向走，光弹收近时再闪避。`;
    if (damage.source === 'boss') return `${learned}刚才被夜巡者近身；让灯火继续攻击，自己沿它侧面绕开。`;
    if (damage.source === 'spitter' && damage.projectile) return `${learned}刚才被吐雾者的瞄准光弹击中；看到蓄力细线后，向侧面走开。`;
    if (damage.projectile) return `${learned}刚才被来弹击中；留一点空地给自己，闪避留给躲不开的那一下。`;
    return `${learned}刚才被夜兽近身；保持移动，把闪避留给被包围的时刻。`;
  }
  return `${learned}下一次先点亮一座灯塔，它也会替你补回一点生命。`;
}
function teachThroughEvents(state: Run) {
  const lessons = state.lessons; if (!lessons) return;
  const p = state.player;
  if (!lessons.gift && state.elapsed >= .45) {
    lessons.gift = true;
    state.pickups.push({ id: state.nextId++, x: Math.min(WORLD.width - 20, p.x + 38), y: p.y + 6, value: 1, xp: 1 });
  }
  if (!lessons.attack && state.enemies.length) { lessons.attack = true; event(state, 'lesson', p, undefined, { id: 'attack' }); }
  if (!lessons.delivery && !state.beacons.some(beacon => beacon.lit) && state.cargo >= cargoRequired(state) - 4) {
    lessons.delivery = true; event(state, 'lesson', p, undefined, { id: 'delivery' });
  }
  if (!lessons.threat && (state.shots.some(shot => shot.hostile && distance(shot, p) < 220)
    || state.enemies.some(enemy => distance(enemy, p) < 100 || (enemy.kind === 'spitter' || enemy.kind === 'boss') && enemy.attack < .65))) {
    lessons.threat = true; event(state, 'lesson', p, undefined, { id: 'dash' });
  }
}
function random(state: Run) {
  let x = state.random | 0; x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  state.random = x >>> 0;
  return state.random / 4294967296;
}
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
function event(state: Run, kind: Event['kind'], at: { x: number; y: number } = state.player, target?: { x: number; y: number }, gains?: Pick<Event, 'cargo' | 'xp' | 'id'>) { state.events.push({ kind, x: at.x, y: at.y, ...(target ? { target: { x: target.x, y: target.y } } : {}), ...(gains ?? {}) }); }
function spawn(state: Run, boss = false, elite = false, challengeElite = false, parcelPressure = false) {
  const angle = random(state) * Math.PI * 2;
  const p = state.player;
  const roll = random(state);
  const kind: Enemy['kind'] = boss ? 'boss' : state.elapsed > 22 && roll > .84 ? 'spitter' : roll > .67 ? 'beetle' : roll > .48 ? 'wisp' : 'moth';
  const eclipse = state.expedition.route === 'eclipse';
  const hp = (boss ? eclipse ? 2600 : 1800 : (kind === 'beetle' ? 38 : kind === 'spitter' ? 28 : kind === 'wisp' ? 13 : 20) * (eclipse ? 1.25 : 1)) * (elite ? 2.7 : 1) * (challengeElite && parcelPressure ? 1.5 : 1);
  const speed = (boss ? 52 : kind === 'beetle' ? 46 : kind === 'spitter' ? 47 : kind === 'wisp' ? 108 : 66 + state.elapsed * .13) * (eclipse ? 1.08 : 1) * (elite ? 1.1 : 1);
  const firstBoss = boss && state.firstNight?.bossWarningAt === null;
  if (firstBoss) { state.firstNight!.bossWarningAt = state.elapsed; event(state, 'lesson', p, undefined, { id: 'boss-warning' }); }
  state.enemies.push({ id: state.nextId++, x: clamp(p.x + Math.cos(angle) * (boss ? 380 : 410), 30, WORLD.width - 30), y: clamp(p.y + Math.sin(angle) * (boss ? 380 : 410), 30, WORLD.height - 30), hp, maxHp: hp, speed, radius: (boss ? 36 : kind === 'beetle' ? 21 : 14) * (elite ? 1.3 : 1), kind, hit: 0, attack: firstBoss ? 3 : 1.8, orbitHit: 0, ...(elite ? { elite: true } : {}), ...(challengeElite ? { challengeElite: true } : {}) });
}
function chooseOptions(state: Run, avoid: UpgradeId[] = []) {
  const keys = (Object.keys(UPGRADES) as UpgradeId[]).filter(key => (state.upgrades[key] ?? 0) < UPGRADE_MAX_RANKS[key]);
  const options: UpgradeId[] = [];
  state.choiceRarities = {};
  const focused = focusSkillIds(state.adventure.focus).filter(id => (state.upgrades[id] ?? 0) < 2 && keys.includes(id));
  while (options.length < 3 && keys.length) {
    const fresh = keys.filter(id => !avoid.includes(id));
    const focusFresh = focused.filter(id => !avoid.includes(id));
    const pool = !options.length && focused.length ? focusFresh.length ? focusFresh : focused : !options.length && fresh.length ? fresh : keys;
    const id = pool[Math.floor(random(state) * pool.length)];
    keys.splice(keys.indexOf(id), 1);
    options.push(id);
    state.choiceRarities[id] = rollUpgradeRarity(random(state));
  }
  state.choices = options;
  event(state, 'level');
}
function offeredRanks(state: Run, id: UpgradeId) {
  const rarity = UPGRADE_RARITIES.find(item => item.id === state.choiceRarities[id]) ?? UPGRADE_RARITIES[0];
  return Math.max(0, Math.min(rarity.rankGain, UPGRADE_MAX_RANKS[id] - (state.upgrades[id] ?? 0)));
}
function applyUpgrade(p: Run['player'], id: UpgradeId, ranks: number) {
  if (id === 'power') p.damage *= Math.pow(1.35, ranks);
  if (id === 'echo') p.multishot += ranks;
  if (id === 'haste') p.fireRate = Math.max(.15, p.fireRate / Math.pow(1.22, ranks));
  if (id === 'magnet') p.magnet *= Math.pow(1.6, ranks);
  if (id === 'speed') { p.speed *= Math.pow(1.16, ranks); p.dashMax = Math.max(1.5, p.dashMax * Math.pow(.86, ranks)); }
  if (id === 'heal') { p.maxHp += ranks; p.hp = Math.min(p.maxHp, p.hp + 3 * ranks); }
  if (id === 'orbit') p.orbit += ranks;
  if (id === 'frost') p.frost += ranks;
  if (id === 'pierce') p.pierce += ranks;
  if (id === 'chain') p.chain += ranks;
  if (id === 'aegis') p.aegis += ranks;
  if (id === 'comet') p.comet += ranks;
}
function checkAwakenings(state: Run) {
  const pairs: [AwakeningId, UpgradeId, UpgradeId][] = [['storm', 'chain', 'pierce'], ['frost', 'orbit', 'frost'], ['solar', 'comet', 'aegis']];
  for (const [id, first, second] of pairs) {
    if (state.expedition.awakenings.includes(id) || (state.upgrades[first] ?? 0) < 2 || (state.upgrades[second] ?? 0) < 2) continue;
    state.expedition.awakenings.push(id);
    event(state, 'awakening', state.player, undefined, { id });
  }
}
export function chooseUpgrade(state: Run, id: UpgradeId) {
  if (!courierAlive(state) || state.adventure.pendingSite !== null || state.expedition.relicChoices.length || !state.choices.includes(id)) return false;
  const ranks = offeredRanks(state, id);
  if (ranks <= 0) return false;
  applyUpgrade(state.player, id, ranks);
  state.upgrades[id] = (state.upgrades[id] ?? 0) + ranks;
  state.choices = [];
  state.choiceRarities = {};
  checkAwakenings(state);
  return true;
}
export function rerollUpgrades(state: Run) {
  if (!courierAlive(state) || state.adventure.pendingSite !== null || !state.choices.length || state.expedition.relicChoices.length || state.expedition.rerolls <= 0) return false;
  const previous = [...state.choices];
  chooseOptions(state, previous);
  state.expedition.rerolls--;
  return true;
}
export function upgradePreview(state: Run, id: UpgradeId) {
  if (!state.choices.includes(id)) return '';
  const before = state.player, after = { ...before };
  const ranks = offeredRanks(state, id);
  applyUpgrade(after, id, ranks);
  const format = (value: number) => String(Math.round(value * 100) / 100);
  const change = (label: string, key: keyof Run['player']) => `${label} ${format(before[key])} → ${format(after[key])}`;
  const details: Record<UpgradeId, string> = {
    power: change('伤害', 'damage'), echo: change('光弹数', 'multishot'), haste: `${change('攻击间隔', 'fireRate')} 秒`,
    magnet: change('拾取半径', 'magnet'), speed: `${change('移速', 'speed')} · ${change('闪避间隔', 'dashMax')} 秒`,
    heal: `${change('生命', 'hp')} · ${change('生命上限', 'maxHp')}`,
    orbit: change('萤火数', 'orbit'), frost: `减速 ${format(Math.min(.65, before.frost * .25) * 100)}% → ${format(Math.min(.65, after.frost * .25) * 100)}%`,
    pierce: change('额外贯穿', 'pierce'), chain: change('连跳数', 'chain'),
    aegis: `抵挡伤害 · 恢复间隔 ${before.aegis ? format(Math.max(3, 15 - (before.aegis - 1) * 3)) : '—'} → ${format(Math.max(3, 15 - (after.aegis - 1) * 3))} 秒`,
    comet: `灼伤 ${format(before.damage * (before.comet ? .45 + .15 * before.comet : 0))} → ${format(after.damage * (.45 + .15 * after.comet))} · 半径 ${before.comet ? 45 + before.comet * 10 : 0} → ${45 + after.comet * 10}`
  };
  return `等级 ${state.upgrades[id] ?? 0} → ${(state.upgrades[id] ?? 0) + ranks} · ${details[id]}`;
}
function offerRelics(state: Run) {
  const pool = (Object.keys(RELICS) as RelicId[]).filter(id => !state.expedition.relics.includes(id));
  const choices: RelicId[] = [];
  while (choices.length < 3 && pool.length) choices.push(pool.splice(Math.floor(random(state) * pool.length), 1)[0]);
  state.expedition.relicChoices = choices;
}
export function chooseRelic(state: Run, id: RelicId) {
  if (!courierAlive(state) || state.adventure.pendingSite !== null || !state.expedition.relicChoices.includes(id) || state.expedition.relics.includes(id)) return false;
  const p = state.player;
  if (id === 'prism') { p.damage *= 1.22; p.multishot++; }
  if (id === 'hourglass') p.fireRate = Math.max(.15, p.fireRate * .82);
  if (id === 'clover') { p.magnet += 70; p.pickupBonus++; }
  if (id === 'heart') { p.maxHp += 2; p.hp = Math.min(p.maxHp, p.hp + 3); }
  if (id === 'feather') { p.speed *= 1.12; p.dashMax = Math.max(1.5, p.dashMax * .8); }
  if (id === 'shell') { p.aegis++; p.aegisCooldown = 0; }
  state.expedition.relics.push(id);
  state.expedition.relicChoices = [];
  event(state, 'relic', p, undefined, { id });
  return true;
}
function courierAlive(state: Run) { return state.status === 'playing' && state.player.hp > 0 && state.elapsed < runDuration(state); }
function encounterSite(state: Run) { return state.adventure.sites.find(site => site.id === state.adventure.pendingSite && !site.claimed); }
export function boonPreview(state: Run, id: BoonId) {
  if (!state.adventure.boonChoices.includes(id)) return '';
  const p = state.player;
  if (id === 'tea') return `生命 ${p.hp} → ${Math.min(p.maxHp + 1, p.hp + 3)} · 上限 ${p.maxHp} → ${p.maxHp + 1}`;
  if (id === 'lesson') return `经验 ${state.xp} → ${state.xp + Math.ceil(state.nextXp * .65)} · 所需 ${state.nextXp}`;
  if (id === 'supply') return `灯塔货物 ${state.cargo} → ${state.cargo + 12}`;
  if (id === 'parcel') return `货物 +20 · 接下来3只普通刷新夜兽精英化${state.challenges?.includes('elites') ? '，已是精英则生命再加50%' : ''}`;
  return `强化重抽 ${state.expedition.rerolls} → ${Math.min(4, state.expedition.rerolls + 1)} 次`;
}
export function chooseBoon(state: Run, id: BoonId) {
  if (!courierAlive(state) || !state.adventure.boonChoices.includes(id)) return false;
  const site = encounterSite(state); if (!site) return false;
  const p = state.player;
  if (id === 'tea') { p.maxHp++; p.hp = Math.min(p.maxHp, p.hp + 3); }
  if (id === 'lesson') state.xp += Math.ceil(state.nextXp * .65);
  if (id === 'supply') state.cargo += 12;
  if (id === 'reroll') state.expedition.rerolls = Math.min(4, state.expedition.rerolls + 1);
  if (id === 'parcel') { state.cargo += 20; state.riskWave = 3; }
  state.adventure.boons.push(id); site.claimed = true;
  state.adventure.pendingSite = null; state.adventure.boonChoices = [];
  event(state, 'boon', site, undefined, { id });
  return true;
}
export function dismissEncounter(state: Run) {
  if (!courierAlive(state)) return false;
  const site = encounterSite(state); if (!site) return false;
  site.claimed = true; state.adventure.pendingSite = null; state.adventure.boonChoices = [];
  return true;
}
function hitPlayer(state: Run, attacker: { x: number; y: number; kind?: Enemy['kind']; source?: Enemy['kind']; hostile?: boolean }) {
  const p = state.player;
  if (p.invincible > 0) return;
  if (p.aegis > 0 && p.aegisCooldown <= 0) {
    p.aegisCooldown = Math.max(3, 15 - (p.aegis - 1) * 3);
    p.invincible = .45;
    event(state, 'ward');
    return;
  }
  p.hp--; p.invincible = 1.15; state.adventure.damageTaken++;
  if (state.firstNight) state.firstNight.lastDamage = { at: state.elapsed, source: attacker.kind ?? attacker.source ?? 'unknown', projectile: attacker.hostile === true };
  const drop = Math.min(2, state.cargo); state.cargo -= drop;
  for (let i = 0; i < drop; i++) state.pickups.push({ id: state.nextId++, x: p.x + (random(state) - .5) * 120, y: p.y + (random(state) - .5) * 120, value: 0, xp: 0 });
  const angle = Math.atan2(p.y - attacker.y, p.x - attacker.x);
  p.x = clamp(p.x + Math.cos(angle) * 32, 20, WORLD.width - 20);
  p.y = clamp(p.y + Math.sin(angle) * 32, 20, WORLD.height - 20);
  event(state, 'hit', p, undefined, { id: attacker.kind ?? attacker.source });
  if (p.hp <= 0) state.status = 'lost';
}
function chainLightning(state: Run, shot: Shot, first: Enemy) {
  const awakened = state.expedition.awakenings.includes('storm');
  let source = first;
  for (let hop = 0; hop < state.player.chain; hop++) {
    const target = state.enemies
      .filter(enemy => enemy.hp > 0 && !shot.hitIds.includes(enemy.id) && distance(enemy, source) <= (awakened ? 210 : 145))
      .sort((a, b) => distance(a, source) - distance(b, source))[0];
    if (!target) break;
    shot.hitIds.push(target.id);
    target.hp -= shot.damage * Math.pow(awakened ? .82 : .65, hop + 1);
    target.hit = .15;
    event(state, 'chain', source, target);
    source = target;
  }
}
export function step(state: Run, input: Input, dt: number, rules: SimulationRules = {}) {
  state.events = [];
  if (state.status !== 'playing') return;
  const duration = runDuration(state);
  if (state.player.hp <= 0 || state.elapsed >= duration) { state.status = 'lost'; return; }
  if (state.choices.length || state.expedition.relicChoices.length || state.adventure.pendingSite !== null) return;
  if (rules.combo === false) { state.combo = 0; state.comboTimer = 0; }
  dt = clamp(dt, 0, .1);
  state.elapsed = Math.min(duration, state.elapsed + dt);
  if (state.elapsed >= duration) { state.status = 'lost'; return; }
  const p = state.player;
  teachThroughEvents(state);
  checkAwakenings(state);
  state.expedition.novaCooldown = Math.max(0, state.expedition.novaCooldown - dt);
  p.invincible = Math.max(0, p.invincible - dt);
  state.comboTimer = Math.max(0, state.comboTimer - dt);
  if (state.comboTimer <= 0) state.combo = 0;
  p.dashTime = Math.max(0, p.dashTime - dt);
  p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  p.aegisCooldown = Math.max(0, p.aegisCooldown - dt);
  p.cometCooldown = Math.max(0, p.cometCooldown - dt);
  let mx = input.x, my = input.y;
  const length = Math.hypot(mx, my);
  if (length > 1) { mx /= length; my /= length; }
  if (length > .1) p.facing = Math.atan2(my, mx);
  if (input.dash && p.dashCooldown <= 0) {
    p.dashTime = .23; p.dashCooldown = p.dashMax; p.invincible = .32;
    if (state.firstNight) state.firstNight.dodges++;
    event(state, 'dash');
  }
  if (p.dashTime > 0 && length < .1) { mx = Math.cos(p.facing); my = Math.sin(p.facing); }
  p.x = clamp(p.x + mx * p.speed * (p.dashTime > 0 ? 3.8 : 1) * dt, 20, WORLD.width - 20);
  p.y = clamp(p.y + my * p.speed * (p.dashTime > 0 ? 3.8 : 1) * dt, 20, WORLD.height - 20);
  state.nextSpawn -= dt;
  if (state.nextSpawn <= 0 && state.enemies.length < 80) {
    const count = Math.min(state.elapsed > 45 ? 2 : 1, 80 - state.enemies.length);
    for (let index = 0; index < count; index++) {
      const challengeElite = state.challenges?.includes('elites') ?? false;
      const parcelPressure = (state.riskWave ?? 0) > 0;
      spawn(state, false, challengeElite || parcelPressure, challengeElite, parcelPressure);
      if (parcelPressure) state.riskWave!--;
    }
    state.nextSpawn = Math.max(.48, 1.15 - state.elapsed / 240) * (state.expedition.route === 'eclipse' ? .8 : 1);
  }
  if (state.elapsed >= state.expedition.nextElite && state.enemies.length < 80) {
    spawn(state, false, true);
    state.expedition.nextElite = (Math.floor(state.elapsed / 18) + 1) * 18;
  }
  p.fire -= dt;
  if (p.fire <= 0) {
    let target: Enemy | undefined = state.enemies.find(enemy => enemy.kind === 'boss' && distance(enemy, p) < 470);
    if (!target) {
      let nearest = 470;
      for (const enemy of state.enemies) { const d = distance(enemy, p); if (d < nearest) { nearest = d; target = enemy; } }
    }
    if (target) {
      const aim = Math.atan2(target.y - p.y, target.x - p.x);
      for (let i = 0; i < p.multishot; i++) {
        const angle = aim + (i === 0 ? 0 : Math.ceil(i / 2) * (i % 2 ? 1 : -1) * .16);
        state.shots.push({ id: state.nextId++, x: p.x, y: p.y - 5, vx: Math.cos(angle) * 520, vy: Math.sin(angle) * 520, life: 1.0, damage: p.damage, hostile: false, radius: 6, pierce: p.pierce, hitIds: [], ...(target.kind === 'boss' ? { targetId: target.id } : {}) });
      }
      p.fire = p.fireRate;
    } else p.fire = .08;
  }
  for (const enemy of state.enemies) {
    enemy.hit = Math.max(0, enemy.hit - dt); enemy.orbitHit = Math.max(0, enemy.orbitHit - dt);
    const d = distance(enemy, p);
    const angle = Math.atan2(p.y - enemy.y, p.x - enemy.x);
    const slow = p.frost > 0 && d < 170 ? Math.max(.35, 1 - .25 * p.frost) : 1;
    const phase2 = enemy.kind === 'boss' && enemy.hp <= enemy.maxHp * .6;
    const firstOpening = enemy.kind === 'boss' && state.firstNight?.bossWarningAt !== null && state.firstNight?.bossWarningAt !== undefined && state.elapsed - state.firstNight.bossWarningAt < 2;
    const approach = firstOpening ? .4 : enemy.kind === 'spitter' && d < 285 ? (d < 180 ? -.5 : 0) : phase2 ? 1.25 : 1;
    enemy.x += Math.cos(angle) * enemy.speed * slow * approach * dt;
    enemy.y += Math.sin(angle) * enemy.speed * slow * approach * dt;
    if (d < enemy.radius + 13) { hitPlayer(state, enemy); if (state.status !== 'playing') return; }
    if (p.orbit && enemy.orbitHit <= 0) {
      for (let i = 0; i < p.orbit; i++) {
        const a = state.elapsed * 2.7 + i * Math.PI * 2 / p.orbit;
        if (Math.hypot(enemy.x - p.x - Math.cos(a) * 78, enemy.y - p.y - Math.sin(a) * 78) < enemy.radius + 13) {
          enemy.hp -= p.damage * .9; enemy.hit = .15; enemy.orbitHit = .4; break;
        }
      }
    }
    if (enemy.kind === 'spitter') {
      enemy.attack -= dt;
      if (enemy.attack <= 0) {
        const spread = enemy.elite ? [-.14, 0, .14] : [0];
        for (const offset of spread) state.shots.push({ id: state.nextId++, x: enemy.x, y: enemy.y, vx: Math.cos(angle + offset) * 175, vy: Math.sin(angle + offset) * 175, life: 3, damage: 1, hostile: true, source: enemy.kind, radius: 7, pierce: 0, hitIds: [] });
        enemy.attack = enemy.elite ? 2.3 : 3;
      }
    }
    if (enemy.kind === 'boss') {
      enemy.attack -= dt;
      if (enemy.attack <= 0) {
        const count = phase2 ? 12 : 8;
        const speed = phase2 ? 175 : 145;
        for (let i = 0; i < count; i++) {
          const a = i * Math.PI * 2 / count + state.elapsed * .2;
          state.shots.push({ id: state.nextId++, x: enemy.x, y: enemy.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 3, damage: 1, hostile: true, source: enemy.kind, radius: 8, pierce: 0, hitIds: [] });
        }
        enemy.attack = phase2 ? 1.65 : 2.4;
      }
    }
  }
  const novas = state.expedition.awakenings.filter(id => id === 'frost' || id === 'solar');
  if (novas.length && state.expedition.novaCooldown <= 0) {
    for (const id of novas) {
      const radius = id === 'frost' ? 210 : 300;
      for (const enemy of state.enemies) if (enemy.hp > 0 && distance(enemy, p) < radius + enemy.radius) {
        enemy.hp -= p.damage * (id === 'frost' ? .8 : 1.7); enemy.hit = .2;
      }
      event(state, 'nova', p, undefined, { id });
    }
    state.expedition.novaCooldown = 4;
  }
  if (p.dashTime > 0 && p.comet > 0 && p.cometCooldown <= 0) {
    const radius = 45 + p.comet * 10;
    for (const enemy of state.enemies) {
      if (enemy.hp <= 0 || distance(enemy, p) > radius + enemy.radius) continue;
      enemy.hp -= p.damage * (.45 + .15 * p.comet);
      enemy.hit = .18;
    }
    p.cometCooldown = .11;
    event(state, 'comet');
  }
  for (const shot of state.shots) {
    shot.x += shot.vx * dt; shot.y += shot.vy * dt; shot.life -= dt;
    if (shot.hostile) {
      if (distance(shot, p) < 20 && p.invincible <= 0) { hitPlayer(state, shot); shot.life = 0; if (state.status !== 'playing') return; }
    } else {
      for (const enemy of state.enemies) {
        if (enemy.hp <= 0 || shot.hitIds.includes(enemy.id) || distance(shot, enemy) >= enemy.radius + shot.radius) continue;
        enemy.hp -= shot.damage; enemy.hit = .12; shot.hitIds.push(enemy.id);
        chainLightning(state, shot, enemy);
        if (enemy.kind === 'boss') { shot.life = 0; break; }
        if (shot.targetId !== undefined && state.enemies.some(candidate => candidate.id === shot.targetId && candidate.kind === 'boss' && candidate.hp > 0)) continue;
        if (shot.pierce > 0) shot.pierce--;
        else { shot.life = 0; break; }
      }
    }
  }
  state.shots = state.shots.filter(shot => shot.life > 0);
  for (const enemy of state.enemies) {
    if (enemy.hp > 0) continue;
    state.kills++; event(state, 'kill', enemy);
    if (enemy.kind === 'boss') {
      state.bossDefeated = true; event(state, 'boss', enemy);
      state.pickups.push({ id: state.nextId++, x: enemy.x, y: enemy.y, value: 3 + p.pickupBonus, xp: calculateExperienceDrop(enemy.kind, state.elapsed, state.level) });
    }
    else {
      if (rules.combo !== false) {
        state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
        state.comboBest = Math.max(state.comboBest, state.combo);
        state.comboTimer = 4;
      } else { state.combo = 0; state.comboTimer = 0; }
      const streakBonus = rules.combo !== false && state.combo % 5 === 0 ? 2 : 0;
      if (streakBonus) event(state, 'combo', enemy);
      if (enemy.elite) {
        state.expedition.eliteKills++;
        if (enemy.challengeElite) state.challengeEliteKills = (state.challengeEliteKills ?? 0) + 1;
        event(state, 'elite', enemy);
      }
      const bonusEliteReward = enemy.elite && !enemy.challengeElite;
      state.pickups.push({ id: state.nextId++, x: enemy.x, y: enemy.y, value: (bonusEliteReward ? 4 : enemy.kind === 'beetle' || enemy.kind === 'spitter' ? 2 : 1) + p.pickupBonus + streakBonus, xp: calculateExperienceDrop(enemy.kind, state.elapsed, state.level) * (bonusEliteReward ? 6 : 1) });
    }
  }
  state.enemies = state.enemies.filter(enemy => enemy.hp > 0);
  state.pickups = state.pickups.filter(pickup => {
    const d = distance(pickup, p);
    if (d < p.magnet && d > 16) {
      pickup.x += (p.x - pickup.x) / d * 370 * dt;
      pickup.y += (p.y - pickup.y) / d * 370 * dt;
    }
    if (d < 23) {
      const cargoGained = Math.max(1, pickup.value);
      state.cargo += cargoGained; state.xp += pickup.xp;
      event(state, 'pickup', pickup, undefined, { cargo: cargoGained, xp: pickup.xp });
      return false;
    }
    return true;
  }).slice(-220);
  for (const beacon of state.beacons) {
    const requiredCargo = cargoRequired(state);
    if (!beacon.lit && state.cargo >= requiredCargo && distance(beacon, p) < 75) {
      beacon.progress += dt;
      if (beacon.progress >= (state.beacons.filter(item => item.lit).length === 2 ? 1.05 : .65)) {
        state.deliveryReplies ??= [null, null, null];
        state.deliveryReplies[state.beacons.indexOf(beacon)] = deliveryReplyVariant(state, requiredCargo);
        beacon.lit = true; state.cargo -= requiredCargo; state.delivered += requiredCargo; p.hp = Math.min(p.maxHp, p.hp + 1); event(state, 'deliver', beacon);
        if (p.hp <= 0 || state.elapsed >= duration) { state.status = 'lost'; return; }
        offerRelics(state);
        return;
      }
    } else if (!beacon.lit) beacon.progress = 0;
  }
  if (state.beacons.every(beacon => beacon.lit) && !state.bossSpawned) { state.bossSpawned = true; spawn(state, true); event(state, 'boss'); }
  if (state.bossDefeated && distance(p, WORLD.gate) < 75) { state.status = 'won'; event(state, 'win'); }
  if (p.hp <= 0 || state.elapsed >= duration) state.status = 'lost';
  if (state.status !== 'playing') return;
  for (const site of state.adventure.sites) {
    if (site.claimed) continue;
    if (length < .1 && p.dashTime <= 0 && distance(p, site) < 65) {
      site.progress = Math.min(.65, site.progress + dt);
      if (site.progress >= .65) {
        state.adventure.pendingSite = site.id;
        state.adventure.boonChoices = siteChoiceIds(site.kind);
        event(state, 'encounter', site, undefined, { id: String(site.id) });
        return;
      }
    } else site.progress = 0;
  }
  if (state.status === 'playing' && state.xp >= state.nextXp) { state.xp -= state.nextXp; state.level++; state.nextXp = Math.round(state.nextXp * 1.3 + 2); chooseOptions(state); }
}
export function serializeRun(state: Run) { return JSON.stringify({ version: 1, state: { ...state, events: [] } }); }
/** The application also gates this by its active play mode, so menus stay silent. */
export function finalTowerApproach(state: Run): boolean {
  return courierAlive(state) && !state.choices.length && !state.expedition.relicChoices.length && state.adventure.pendingSite === null
    && state.beacons.filter(beacon => beacon.lit).length === 2 && state.cargo >= cargoRequired(state)
    && state.beacons.some(beacon => !beacon.lit && distance(beacon, state.player) < 75);
}
export function resumeRun(raw: string | null): Run | null {
  try {
    const envelope = JSON.parse(raw || 'null');
    const s = envelope?.state as Run;
    if (envelope?.version !== 1 || s?.version !== 1 || s.status !== 'playing' || !Number.isSafeInteger(s.seed) || !Number.isSafeInteger(s.random) || !Number.isFinite(s.elapsed) || s.elapsed < 0 || s.elapsed >= 180) return null;
    if (s.challenges !== undefined && !validateChallengeIds(s.challenges)) return null;
    if (s.elapsed >= runDuration(s)) return null;
    if (s.workshop !== undefined && (typeof s.workshop !== 'string' || !/^[0-5]-[0-5]-[0-5]$/.test(s.workshop))) return null;
    if (s.riskWave !== undefined && (!Number.isSafeInteger(s.riskWave) || s.riskWave < 0 || s.riskWave > 3)) return null;
    const base = createRun(s.seed);
    if (s.lessons !== undefined && (!s.lessons || typeof s.lessons !== 'object' || Object.keys(s.lessons).length !== 4 || ['gift', 'attack', 'delivery', 'threat'].some(key => typeof s.lessons![key as keyof Lessons] !== 'boolean'))) return null;
    if (s.firstNight !== undefined) {
      const first = s.firstNight;
      if (!first || typeof first !== 'object' || Object.keys(first).length !== 3 || !['bossWarningAt', 'dodges', 'lastDamage'].every(key => Object.hasOwn(first, key))) return null;
      if (first.bossWarningAt !== null && (!Number.isFinite(first.bossWarningAt) || first.bossWarningAt < 0 || first.bossWarningAt > s.elapsed)) return null;
      if (!Number.isSafeInteger(first.dodges) || first.dodges < 0 || first.dodges > 100000) return null;
      if (first.lastDamage !== null) {
        const hit = first.lastDamage;
        if (!hit || typeof hit !== 'object' || Object.keys(hit).length !== 3 || !['at', 'source', 'projectile'].every(key => Object.hasOwn(hit, key)) || !Number.isFinite(hit.at) || hit.at < 0 || hit.at > s.elapsed || !['moth', 'beetle', 'wisp', 'spitter', 'boss', 'unknown'].includes(hit.source) || typeof hit.projectile !== 'boolean') return null;
      }
    }
    if (!s.player) return null;
    // Gracefully upgrade version-one checkpoints created before newer passive skills.
    s.player.pickupBonus ??= 0;
    s.player.pierce ??= 0; s.player.chain ??= 0; s.player.aegis ??= 0; s.player.aegisCooldown ??= 0; s.player.comet ??= 0; s.player.cometCooldown ??= 0;
    if (Object.keys(base.player).some(key => !Number.isFinite(s.player[key as keyof Run['player']]))) return null;
    if (s.player.hp <= 0 || s.player.hp > s.player.maxHp || s.player.maxHp > 100 || s.player.damage <= 0 || s.player.damage > 10000 || s.player.speed <= 0 || s.player.speed > 5000 || s.player.fireRate < .15 || s.player.fireRate > 5 || s.player.dashMax < 1.5 || s.player.magnet < 0 || s.player.magnet > 5000) return null;
    for (const key of ['pickupBonus', 'multishot', 'orbit', 'frost', 'pierce', 'chain', 'aegis', 'comet'] as const) if (!Number.isInteger(s.player[key]) || s.player[key] < 0 || s.player[key] > 10) return null;
    if (s.player.multishot < 1 || ['invincible', 'dashTime', 'dashCooldown', 'aegisCooldown', 'cometCooldown'].some(key => s.player[key as keyof Run['player']] < 0)) return null;
    s.combo ??= 0; s.comboTimer ??= 0; s.comboBest ??= 0; s.rewardClaimed ??= false;
    for (const key of ['cargo', 'delivered', 'kills', 'xp', 'level', 'nextXp', 'nextSpawn', 'nextId'] as const) if (!Number.isFinite(s[key])) return null;
    for (const key of ['cargo', 'delivered', 'kills', 'xp', 'level', 'nextXp', 'nextId', 'combo', 'comboBest'] as const) if (!Number.isSafeInteger(s[key]) || s[key] < 0) return null;
    if (s.combo > s.kills || s.comboBest > s.kills || s.combo > s.comboBest) return null;
    if (s.level < 1 || s.nextXp < 1 || s.nextId < 1 || !Number.isFinite(s.comboTimer) || s.comboTimer < 0 || typeof s.rewardClaimed !== 'boolean' || s.rewardClaimed || typeof s.bossSpawned !== 'boolean' || typeof s.bossDefeated !== 'boolean') return null;
    if (!Array.isArray(s.beacons) || s.beacons.length !== 3 || !Array.isArray(s.enemies) || s.enemies.length > 85 || !Array.isArray(s.shots) || s.shots.length > 500 || !Array.isArray(s.pickups) || s.pickups.length > 220) return null;
    if (s.deliveryReplies !== undefined && (!Array.isArray(s.deliveryReplies) || s.deliveryReplies.length !== 3 || s.deliveryReplies.some((reply, i) => reply !== null && (!DELIVERY_VARIANTS.includes(reply) || !s.beacons[i]?.lit)))) return null;
    for (const item of [...s.beacons, ...s.enemies, ...s.shots, ...s.pickups]) if (!item || !Number.isFinite(item.x) || !Number.isFinite(item.y)) return null;
    for (const enemy of s.enemies) {
      if (!['moth', 'beetle', 'wisp', 'spitter', 'boss'].includes(enemy.kind) || ['id', 'hp', 'maxHp', 'speed', 'radius', 'hit', 'attack', 'orbitHit'].some(key => !Number.isFinite(enemy[key as keyof Enemy]))) return null;
      if (!Number.isSafeInteger(enemy.id) || enemy.id < 1 || enemy.hp <= 0 || enemy.hp > enemy.maxHp || enemy.speed < 0 || enemy.radius <= 0 || (enemy.elite !== undefined && typeof enemy.elite !== 'boolean')) return null;
      if (enemy.challengeElite !== undefined && (enemy.challengeElite !== true || !enemy.elite || enemy.kind === 'boss' || !s.challenges?.includes('elites'))) return null;
    }
    for (const shot of s.shots) {
      shot.pierce ??= 0; shot.hitIds ??= [];
      if (shot.source !== undefined && !['moth', 'beetle', 'wisp', 'spitter', 'boss'].includes(shot.source)) return null;
      if (typeof shot.hostile !== 'boolean' || ['id', 'vx', 'vy', 'life', 'damage', 'radius', 'pierce'].some(key => !Number.isFinite(shot[key as keyof Shot])) || !Number.isSafeInteger(shot.id) || shot.id < 1 || !Number.isSafeInteger(shot.pierce) || shot.pierce < 0 || (shot.targetId !== undefined && (!Number.isSafeInteger(shot.targetId) || shot.targetId < 1))) return null;
      if (!Array.isArray(shot.hitIds) || shot.hitIds.length > 85 || new Set(shot.hitIds).size !== shot.hitIds.length || shot.hitIds.some(id => !Number.isSafeInteger(id) || id < 1)) return null;
    }
    for (const pickup of s.pickups) pickup.xp ??= pickup.value;
    if (s.pickups.some(pickup => !Number.isSafeInteger(pickup.id) || pickup.id < 1 || !Number.isSafeInteger(pickup.value) || pickup.value < 0 || !Number.isSafeInteger(pickup.xp) || pickup.xp < 0)) return null;
    if (s.beacons.some(beacon => typeof beacon.lit !== 'boolean' || !Number.isFinite(beacon.progress) || typeof beacon.name !== 'string')) return null;
    if (!Array.isArray(s.choices) || s.choices.length > 3 || new Set(s.choices).size !== s.choices.length || !s.choices.every(id => Object.hasOwn(UPGRADES, id)) || !s.upgrades || typeof s.upgrades !== 'object' || Array.isArray(s.upgrades)) return null;
    if (Object.entries(s.upgrades).some(([id, rank]) => !Object.hasOwn(UPGRADE_MAX_RANKS, id) || !Number.isInteger(rank) || rank! < 0 || rank! > UPGRADE_MAX_RANKS[id as UpgradeId])) return null;
    if (s.choices.some(id => (s.upgrades[id] ?? 0) >= UPGRADE_MAX_RANKS[id])) return null;
    s.choiceRarities ??= {};
    if (typeof s.choiceRarities !== 'object' || Array.isArray(s.choiceRarities) || Object.entries(s.choiceRarities).some(([id, rarity]) => !s.choices.includes(id as UpgradeId) || !UPGRADE_RARITIES.some(item => item.id === rarity))) return null;
    for (const id of s.choices) s.choiceRarities[id] ??= 'common';
    if (s.expedition === undefined) { s.expedition = createExpedition(); s.expedition.nextElite = (Math.floor(s.elapsed / 18) + 1) * 18; }
    const expedition = s.expedition;
    if (!expedition || !Object.hasOwn(LANTERNS, expedition.lantern) || !Object.hasOwn(ROUTES, expedition.route)) return null;
    const validIds = (ids: unknown, source: object, max: number) => Array.isArray(ids) && ids.length <= max && new Set(ids).size === ids.length && ids.every(id => typeof id === 'string' && Object.hasOwn(source, id));
    if (!validIds(expedition.relics, RELICS, 3) || !validIds(expedition.relicChoices, RELICS, 3) || !validIds(expedition.awakenings, AWAKENINGS, 3) || expedition.relicChoices.some(id => expedition.relics.includes(id))) return null;
    if (!Number.isSafeInteger(expedition.rerolls) || expedition.rerolls < 0 || expedition.rerolls > 4 || !Number.isSafeInteger(expedition.eliteKills) || expedition.eliteKills < 0 || expedition.eliteKills > s.kills || !Number.isFinite(expedition.nextElite) || expedition.nextElite < 0 || !Number.isFinite(expedition.novaCooldown) || expedition.novaCooldown < 0 || expedition.novaCooldown > 4) return null;
    if (s.challengeEliteKills !== undefined && (!Number.isSafeInteger(s.challengeEliteKills) || s.challengeEliteKills < 0 || s.challengeEliteKills > expedition.eliteKills || !s.challenges?.includes('elites'))) return null;
    const awakeningPairs: Record<AwakeningId, [UpgradeId, UpgradeId]> = { storm: ['chain', 'pierce'], frost: ['orbit', 'frost'], solar: ['comet', 'aegis'] };
    if (expedition.awakenings.some(id => awakeningPairs[id].some(skill => (s.upgrades[skill] ?? 0) < 2))) return null;
    if (s.adventure === undefined) s.adventure = createAdventure(s.seed, { runId: `legacy-${s.seed}-${s.random}-${Math.round(s.elapsed * 1000)}-${s.nextId}` });
    const adventure = s.adventure;
    if (!adventure || typeof adventure.id !== 'string' || adventure.id.length < 8 || adventure.id.length > 160 || !Object.hasOwn(FOCUSES, adventure.focus)) return null;
    if (!Array.isArray(adventure.sites) || adventure.sites.length !== 2 || new Set(adventure.sites.map(site => site?.id)).size !== 2) return null;
    for (const site of adventure.sites) {
      if (!site || !Number.isInteger(site.id) || site.id < 1 || site.id > 2 || site.kind !== (site.id === 1 ? 'spring' : 'observatory') || typeof site.claimed !== 'boolean') return null;
      if (!Number.isFinite(site.x) || !Number.isFinite(site.y) || site.x < 65 || site.x > WORLD.width - 65 || site.y < 65 || site.y > WORLD.height - 65 || !Number.isFinite(site.progress) || site.progress < 0 || site.progress > .65) return null;
    }
    if (!Number.isInteger(adventure.damageTaken) || adventure.damageTaken < 0 || adventure.damageTaken > 10000) return null;
    if (!Array.isArray(adventure.boons) || adventure.boons.length > 2 || adventure.boons.some(id => !Object.hasOwn(BOONS, id)) || adventure.boons.length > adventure.sites.filter(site => site.claimed).length) return null;
    if ((s.riskWave ?? 0) > 0 && !adventure.boons.includes('parcel')) return null;
    if (adventure.boons.filter(id => id === 'parcel').length > 1 || adventure.boons.includes('parcel') && !adventure.sites[1].claimed) return null;
    if (!Array.isArray(adventure.boonChoices) || adventure.boonChoices.length > 4 || new Set(adventure.boonChoices).size !== adventure.boonChoices.length || adventure.boonChoices.some(id => !Object.hasOwn(BOONS, id))) return null;
    if (adventure.pendingSite === null) { if (adventure.boonChoices.length) return null; }
    else {
      const site = adventure.sites.find(site => site.id === adventure.pendingSite);
      const oldObservatory = site?.kind === 'observatory' && adventure.boonChoices.join(',') === 'reroll,lesson,supply';
      if (!site || site.claimed || site.progress < .65 || adventure.boonChoices.join(',') !== siteChoiceIds(site.kind).join(',') && !oldObservatory) return null;
    }
    s.events = []; return s;
  } catch { return null; }
}
export function objective(state: Run) {
  if (state.bossDefeated) return { title: '星光已齐 · 回到邮局', detail: '跟随金色指引，回到中央信箱', target: WORLD.gate };
  if (state.bossSpawned) return { title: '最后一程 · 击退夜巡者', detail: '保持移动，避开它的环形光弹', target: state.enemies.find(enemy => enemy.kind === 'boss') ?? WORLD.gate };
  const available = state.beacons.filter(beacon => !beacon.lit).sort((a, b) => distance(a, state.player) - distance(b, state.player));
  const requiredCargo = cargoRequired(state);
  return { title: state.cargo >= requiredCargo ? `送达 ${available[0]?.name ?? '灯塔'}` : `收集星光 · ${state.cargo}/${requiredCargo}`, detail: state.cargo >= requiredCargo ? '靠近灯塔自动送达，还会恢复生命' : '灯火自动攻击，靠近星光即可拾取', target: available[0] ?? WORLD.gate };
}
