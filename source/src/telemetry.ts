import { RELICS, type RelicId } from './expedition.ts';
import type { Run } from './simulation.ts';

export const METRICS = 'starfall-courier-metrics-v1';
export const MAX_METRIC_RECEIPTS = 128;
const RELIC_IDS = Object.keys(RELICS) as RelicId[];
const MAX_RAW_LENGTH = 60_000;
type RelicCount = { offered: number; chosen: number; passed: number };
type Decision = { slot: number; offered: RelicId[]; selected: RelicId };
export type Metrics = {
  version: 1;
  sessions: number; wins: number; losses: number; totalBeacons: number;
  deaths: { under30: number; from30to60: number; from60to90: number; from90: number };
  relics: Record<RelicId, RelicCount>;
  current: { runId: string; decisions: Decision[] } | null;
  completedIds: string[];
};
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const count = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const id = (value: unknown): value is string => typeof value === 'string' && value.length >= 8 && value.length <= 160;
const relicIds = (value: unknown): value is RelicId[] => Array.isArray(value) && value.length >= 1 && value.length <= 3 && new Set(value).size === value.length && value.every(key => typeof key === 'string' && Object.hasOwn(RELICS, key));
const decision = (value: unknown): value is Decision => object(value) && exact(value, ['slot', 'offered', 'selected']) && Number.isInteger(value.slot) && (value.slot as number) >= 1 && (value.slot as number) <= 3 && relicIds(value.offered) && value.offered.includes(value.selected as RelicId);

export function createMetrics(): Metrics {
  return {
    version: 1, sessions: 0, wins: 0, losses: 0, totalBeacons: 0,
    deaths: { under30: 0, from30to60: 0, from60to90: 0, from90: 0 },
    relics: Object.fromEntries(RELIC_IDS.map(key => [key, { offered: 0, chosen: 0, passed: 0 }])) as Record<RelicId, RelicCount>,
    current: null, completedIds: []
  };
}

export function validateMetrics(raw: string | null): Metrics | null {
  if (typeof raw !== 'string' || raw.length > MAX_RAW_LENGTH) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!object(value) || !exact(value, ['version', 'sessions', 'wins', 'losses', 'totalBeacons', 'deaths', 'relics', 'current', 'completedIds']) || value.version !== 1) return null;
    if (!count(value.sessions) || !count(value.wins) || !count(value.losses) || !count(value.totalBeacons) || value.wins + value.losses !== value.sessions || value.totalBeacons > value.sessions * 3) return null;
    if (!object(value.deaths) || !exact(value.deaths, ['under30', 'from30to60', 'from60to90', 'from90']) || !Object.values(value.deaths).every(count) || Object.values(value.deaths).reduce<number>((sum, item) => sum + (item as number), 0) !== value.losses) return null;
    if (!object(value.relics) || !exact(value.relics, RELIC_IDS) || !Object.values(value.relics).every(item => object(item) && exact(item, ['offered', 'chosen', 'passed']) && count(item.offered) && count(item.chosen) && count(item.passed) && item.chosen + item.passed === item.offered)) return null;
    if (!Array.isArray(value.completedIds) || value.completedIds.length !== Math.min(MAX_METRIC_RECEIPTS, value.sessions) || new Set(value.completedIds).size !== value.completedIds.length || !value.completedIds.every(id)) return null;
    if (value.current !== null && (!object(value.current) || !exact(value.current, ['runId', 'decisions']) || !id(value.current.runId) || value.completedIds.includes(value.current.runId) || !Array.isArray(value.current.decisions) || value.current.decisions.length > 3 || !value.current.decisions.every(decision) || new Set(value.current.decisions.map(item => item.slot)).size !== value.current.decisions.length)) return null;
    if (value.current !== null) {
      const choices = (value.current as Metrics['current'])!.decisions;
      for (const key of RELIC_IDS) {
        const aggregate = value.relics[key] as RelicCount;
        const offered = choices.filter(choice => choice.offered.includes(key)).length;
        const chosen = choices.filter(choice => choice.selected === key).length;
        if (aggregate.offered < offered || aggregate.chosen < chosen || aggregate.passed < offered - chosen) return null;
      }
    }
    return value as Metrics;
  } catch { return null; }
}
export function parseMetrics(raw: string | null): Metrics { return validateMetrics(raw) ?? createMetrics(); }

/** New statistics start here; older career totals are deliberately not invented. */
export function beginMetrics(metrics: Metrics, runId: string): Metrics {
  if (!id(runId) || metrics.completedIds.includes(runId) || metrics.current?.runId === runId) return metrics;
  return { ...metrics, current: { runId, decisions: [] } };
}

/** Call only after chooseRelic accepted; pending/unseen cards count as nothing. */
export function recordRelicChoice(metrics: Metrics, runId: string, slot: number, offered: RelicId[], selected: RelicId): { metrics: Metrics; recorded: boolean } {
  const unchanged = { metrics, recorded: false };
  const choice = { slot, offered, selected };
  if (metrics.current?.runId !== runId || !decision(choice) || metrics.current.decisions.some(item => item.slot === slot)) return unchanged;
  const next = structuredClone(metrics);
  next.current!.decisions.push({ slot, offered: [...offered], selected });
  for (const key of offered) {
    next.relics[key].offered++;
    if (key === selected) next.relics[key].chosen++; else next.relics[key].passed++;
  }
  return validateMetrics(JSON.stringify(next)) ? { metrics: next, recorded: true } : unchanged;
}

/** Prepare this alongside the other terminal records, then atomically commit. */
export function recordSession(metrics: Metrics, run: Run): { metrics: Metrics; recorded: boolean } {
  const unchanged = { metrics, recorded: false };
  const runId = run.adventure.id;
  if (!['won', 'lost'].includes(run.status) || !id(runId) || metrics.current?.runId !== runId || metrics.completedIds.includes(runId) || !Number.isFinite(run.elapsed) || run.elapsed < 0 || run.elapsed > 180 || run.beacons.length !== 3 || run.beacons.some(beacon => typeof beacon.lit !== 'boolean') || run.status === 'won' && run.beacons.some(beacon => !beacon.lit)) return unchanged;
  const next = structuredClone(metrics);
  next.sessions++; next.totalBeacons += run.beacons.filter(beacon => beacon.lit).length;
  if (run.status === 'won') next.wins++;
  else {
    next.losses++;
    const bucket = run.elapsed < 30 ? 'under30' : run.elapsed < 60 ? 'from30to60' : run.elapsed < 90 ? 'from60to90' : 'from90';
    next.deaths[bucket]++;
  }
  next.current = null;
  next.completedIds = [...next.completedIds, runId].slice(-MAX_METRIC_RECEIPTS);
  return validateMetrics(JSON.stringify(next)) ? { metrics: next, recorded: true } : unchanged;
}

/** All labels come from local constants; no stored user string is interpolated. */
export function metricsMarkup(metrics: Metrics): string {
  const average = metrics.sessions ? (metrics.totalBeacons / metrics.sessions).toFixed(2) : '—';
  const buckets = [['0–30秒', metrics.deaths.under30], ['30–60秒', metrics.deaths.from30to60], ['60–90秒', metrics.deaths.from60to90], ['90秒以后', metrics.deaths.from90], ['通关', metrics.wins]] as const;
  return `<section class="local-metrics" aria-label="本机旅程统计"><h3 class="section-label">本机旅程统计</h3><p>从本次更新开始，只记录这台设备的真实选择与结局。旧生涯不补算，未结束的旅程不进入结局分布。</p><div class="metrics-totals"><span>已结束 <strong>${metrics.sessions}</strong> 局</span><span>平均点亮 <strong>${average}</strong> / 3 座灯塔</span></div><h4>失败时间与通关</h4><dl class="metrics-buckets">${buckets.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl><h4>遗物选择</h4><table class="metrics-relics"><thead><tr><th>遗物</th><th>选中</th><th>未选</th><th>选择率</th></tr></thead><tbody>${RELIC_IDS.map(key => { const item = metrics.relics[key]; return `<tr><td>${RELICS[key].name}</td><td>${item.chosen}</td><td>${item.passed}</td><td>${item.offered ? Math.round(item.chosen / item.offered * 100) + '%' : '—'}</td></tr>`; }).join('')}</tbody></table><p class="note">“未选”只统计同一次已完成选择中让给另一件遗物的卡片；关闭页面、尚未选择和从未出现的遗物不算跳过。数据保存在本机，没有上传。少量样本只适合发现线索，不能证明某件遗物没有价值。</p></section>`;
}
