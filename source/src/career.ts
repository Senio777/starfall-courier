import { LANTERNS, ROUTES, RELICS, AWAKENINGS, type LanternId, type RouteId, type RelicId, type AwakeningId } from './expedition.ts';
import { UPGRADE_MAX_RANKS, type UpgradeId } from './simulation.ts';
import { DELIVERY_VARIANTS, type DeliveryVariant } from './simulation.ts';
import { validateChallengeIds, type ChallengeId } from './challenges.ts';
import { gradeForScore, type NightGrade } from './appraisal.ts';

export const CAREER = 'starfall-courier-career-v1';
export type AchievementId = 'first_beacon' | 'first_win' | 'first_awakening' | 'elite_hunter' | 'relic_collector' | 'lantern_trio' | 'eclipse_win' | 'combo_master';
export type CareerSummary = {
  id: string; endedAt: string; result: 'won' | 'lost'; lantern: LanternId; route: RouteId;
  elapsed: number; score: number; kills: number; level: number; beacons: number; eliteKills: number; comboBest: number;
  relics: RelicId[]; awakenings: AwakeningId[]; upgrades: Partial<Record<UpgradeId, number>>;
  focus?: 'free' | 'storm' | 'frost' | 'solar'; encounters?: number;
  grade?: NightGrade; ratingScore?: number; damageTaken?: number; deliveryReplies?: (DeliveryVariant | null)[];
  challenges?: ChallengeId[]; workshop?: string;
};
export type Career = {
  version: 1; runs: number; wins: number; kills: number; beacons: number; eliteKills: number;
  bestCombo: number; bestScore: number;
  discoveries: { relics: RelicId[]; awakenings: AwakeningId[]; lanternWins: LanternId[] };
  unlocked: AchievementId[]; title: AchievementId | null;
  history: CareerSummary[]; recordedRunIds: string[];
  challengeBest?: number;
};
type Achievement = { name: string; description: string; title: string; icon: string; color: string };
export const ACHIEVEMENTS: Record<AchievementId, Achievement> = {
  first_beacon: { name: '第一束光', description: '点亮第一座灯塔', title: '点灯学徒', icon: '✦', color: '#ffcd7a' },
  first_win: { name: '黎明前送达', description: '完成一次夜行', title: '星夜邮差', icon: '✉', color: '#9fe5c4' },
  first_awakening: { name: '星光相逢', description: '激活任一种组合觉醒', title: '织光者', icon: 'ϟ', color: '#95d9ff' },
  elite_hunter: { name: '与夜兽过招', description: '累计击退 10 只精英夜兽', title: '巡夜人', icon: '♜', color: '#ffb35f' },
  relic_collector: { name: '夜路收藏家', description: '在夜行中发现全部 6 件遗物', title: '星光收藏家', icon: '◇', color: '#c2b4ff' },
  lantern_trio: { name: '三盏灯的故事', description: '三种灯火各完成一次夜行', title: '三灯守望者', icon: '♧', color: '#a5d7ed' },
  eclipse_win: { name: '穿过月蚀', description: '完成一次月蚀小径', title: '月蚀行者', icon: '☾', color: '#bd9aff' },
  combo_master: { name: '星流不息', description: '单次夜行达到 20 连击', title: '追星信使', icon: '⋈', color: '#ffadbb' }
};
const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS) as AchievementId[];
const MAX_RAW_LENGTH = 2_000_000;
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const boundedId = (value: unknown): value is string => typeof value === 'string' && value.length >= 8 && value.length <= 160;
function uniqueIds<T extends string>(value: unknown, source: Record<T, unknown>, max: number): value is T[] {
  return Array.isArray(value) && value.length <= max && new Set(value).size === value.length && value.every(id => typeof id === 'string' && Object.hasOwn(source, id));
}
function exactKeys(value: Record<string, unknown>, required: string[], optional: string[] = []) {
  return required.every(key => Object.hasOwn(value, key)) && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
}
function validSummary(value: unknown): value is CareerSummary {
  if (!record(value) || !exactKeys(value, ['id', 'endedAt', 'result', 'lantern', 'route', 'elapsed', 'score', 'kills', 'level', 'beacons', 'eliteKills', 'comboBest', 'relics', 'awakenings', 'upgrades'], ['focus', 'encounters', 'grade', 'ratingScore', 'damageTaken', 'deliveryReplies', 'challenges', 'workshop'])) return false;
  if (!boundedId(value.id) || typeof value.endedAt !== 'string' || value.endedAt.length > 40 || !Number.isFinite(Date.parse(value.endedAt))) return false;
  if (!['won', 'lost'].includes(value.result as string) || typeof value.lantern !== 'string' || !Object.hasOwn(LANTERNS, value.lantern) || typeof value.route !== 'string' || !Object.hasOwn(ROUTES, value.route)) return false;
  if (typeof value.elapsed !== 'number' || !Number.isFinite(value.elapsed) || value.elapsed < 0 || value.elapsed > 180) return false;
  if (['score', 'kills', 'level', 'beacons', 'eliteKills', 'comboBest'].some(key => !count(value[key]))) return false;
  if ((value.level as number) < 1 || (value.beacons as number) > 3 || (value.eliteKills as number) > (value.kills as number) || (value.comboBest as number) > (value.kills as number)) return false;
  if (!uniqueIds(value.relics, RELICS, 3) || !uniqueIds(value.awakenings, AWAKENINGS, 3) || !record(value.upgrades)) return false;
  if (Object.entries(value.upgrades).some(([id, rank]) => !Object.hasOwn(UPGRADE_MAX_RANKS, id) || !count(rank) || rank > UPGRADE_MAX_RANKS[id as UpgradeId])) return false;
  if (value.focus !== undefined && !['free', 'storm', 'frost', 'solar'].includes(value.focus as string)) return false;
  if (value.encounters !== undefined && (!count(value.encounters) || value.encounters > 2)) return false;
  if (value.grade !== undefined || value.ratingScore !== undefined) {
    if (!count(value.ratingScore) || value.ratingScore > (value.result === 'won' ? 100 : 69) || value.grade !== gradeForScore(value.ratingScore, value.result === 'won')) return false;
  }
  if (value.damageTaken !== undefined && !count(value.damageTaken)) return false;
  if (value.deliveryReplies !== undefined && (!Array.isArray(value.deliveryReplies) || value.deliveryReplies.length !== 3
    || value.deliveryReplies.some(reply => reply !== null && !DELIVERY_VARIANTS.includes(reply as DeliveryVariant))
    || value.deliveryReplies.filter(reply => reply !== null).length > (value.beacons as number))) return false;
  if (value.challenges !== undefined && (!validateChallengeIds(value.challenges) || (value.challenges.includes('rush') && (value.elapsed as number) > 90))) return false;
  if (value.workshop !== undefined && (typeof value.workshop !== 'string' || !/^[0-5]-[0-5]-[0-5]$/.test(value.workshop))) return false;
  return true;
}

export function createCareer(): Career {
  return {
    version: 1, runs: 0, wins: 0, kills: 0, beacons: 0, eliteKills: 0, bestCombo: 0, bestScore: 0,
    discoveries: { relics: [], awakenings: [], lanternWins: [] }, unlocked: [], title: null, history: [], recordedRunIds: []
  };
}

export function validateCareer(raw: string | null): Career | null {
  if (typeof raw !== 'string' || raw.length > MAX_RAW_LENGTH) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value) || !exactKeys(value, ['version', 'runs', 'wins', 'kills', 'beacons', 'eliteKills', 'bestCombo', 'bestScore', 'discoveries', 'unlocked', 'title', 'history', 'recordedRunIds'], ['challengeBest']) || value.version !== 1) return null;
    if (['runs', 'wins', 'kills', 'beacons', 'eliteKills', 'bestCombo', 'bestScore'].some(key => !count(value[key]))) return null;
    if ((value.wins as number) > (value.runs as number) || (value.beacons as number) > (value.runs as number) * 3 || (value.eliteKills as number) > (value.kills as number) || (value.bestCombo as number) > (value.kills as number)) return null;
    if (!record(value.discoveries) || !exactKeys(value.discoveries, ['relics', 'awakenings', 'lanternWins'])) return null;
    if (!uniqueIds(value.discoveries.relics, RELICS, 6) || !uniqueIds(value.discoveries.awakenings, AWAKENINGS, 3) || !uniqueIds(value.discoveries.lanternWins, LANTERNS, 3)) return null;
    if (!uniqueIds(value.unlocked, ACHIEVEMENTS, 8) || (value.title !== null && (typeof value.title !== 'string' || !value.unlocked.includes(value.title as AchievementId)))) return null;
    if (!Array.isArray(value.recordedRunIds) || value.recordedRunIds.length !== value.runs || value.recordedRunIds.some(id => !boundedId(id)) || new Set(value.recordedRunIds).size !== value.recordedRunIds.length) return null;
    if (!Array.isArray(value.history) || value.history.length > 12 || value.history.length > (value.runs as number) || value.history.some(summary => !validSummary(summary))) return null;
    const history = value.history as CareerSummary[], receipts = new Set(value.recordedRunIds);
    if (new Set(history.map(summary => summary.id)).size !== history.length || history.some(summary => !receipts.has(summary.id))) return null;
    if (value.challengeBest !== undefined && (!count(value.challengeBest) || value.challengeBest > 4 || value.challengeBest > 0 && value.wins === 0)) return null;
    if (history.some(summary => summary.result === 'won' && (summary.challenges?.length ?? 0) > ((value.challengeBest as number | undefined) ?? 0))) return null;
    return value as Career;
  } catch { return null; }
}

export function parseCareer(raw: string | null): Career { return validateCareer(raw) ?? createCareer(); }

export function achievementProgress(career: Career, id: AchievementId): { current: number; target: number; complete: boolean } {
  const targets: Record<AchievementId, [number, number]> = {
    first_beacon: [career.beacons, 1], first_win: [career.wins, 1], first_awakening: [career.discoveries.awakenings.length, 1],
    elite_hunter: [career.eliteKills, 10], relic_collector: [career.discoveries.relics.length, 6], lantern_trio: [career.discoveries.lanternWins.length, 3],
    eclipse_win: [career.unlocked.includes('eclipse_win') || career.history.some(summary => summary.route === 'eclipse' && summary.result === 'won') ? 1 : 0, 1],
    combo_master: [career.bestCombo, 20]
  };
  const [current, target] = targets[id];
  return { current: Math.min(current, target), target, complete: career.unlocked.includes(id) || current >= target };
}

export function recordRun(career: Career, summary: CareerSummary): { career: Career; added: AchievementId[]; recorded: boolean } {
  if (!validSummary(summary) || career.recordedRunIds.includes(summary.id)) return { career, added: [], recorded: false };
  const next = structuredClone(career);
  next.runs++; next.wins += summary.result === 'won' ? 1 : 0;
  next.kills += summary.kills; next.beacons += summary.beacons; next.eliteKills += summary.eliteKills;
  next.bestCombo = Math.max(next.bestCombo, summary.comboBest); next.bestScore = Math.max(next.bestScore, summary.score);
  for (const id of summary.relics) if (!next.discoveries.relics.includes(id)) next.discoveries.relics.push(id);
  for (const id of summary.awakenings) if (!next.discoveries.awakenings.includes(id)) next.discoveries.awakenings.push(id);
  if (summary.result === 'won' && !next.discoveries.lanternWins.includes(summary.lantern)) next.discoveries.lanternWins.push(summary.lantern);
  if (summary.result === 'won' && summary.challenges?.length) next.challengeBest = Math.max(next.challengeBest ?? 0, summary.challenges.length);
  next.history.unshift(structuredClone(summary)); next.history = next.history.slice(0, 12);
  next.recordedRunIds.push(summary.id);
  const added = ACHIEVEMENT_IDS.filter(id => !next.unlocked.includes(id) && achievementProgress(next, id).complete);
  next.unlocked.push(...added);
  // Overflow and oversized local records must never become an unexportable, falsely valid save.
  if (!validateCareer(JSON.stringify(next))) return { career, added: [], recorded: false };
  return { career: next, added, recorded: true };
}

export function selectTitle(career: Career, id: AchievementId | null): Career {
  if (id !== null && !career.unlocked.includes(id)) return career;
  return { ...career, title: id };
}
