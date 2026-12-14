import { PROGRESSION_UPGRADES, resumeRun, type ProgressionId } from './simulation.ts';
import { CAREER, validateCareer } from './career.ts';
import { NIGHTBOOK, validateNightbook } from './nightbook.ts';
import { METRICS, validateMetrics } from './telemetry.ts';

export const SAVE = 'starfall-courier-run-v1';
export const BEST = 'starfall-courier-best-v1';
export const PROFILE = 'starfall-courier-progression-v1';
const LEGACY_KEYS = [SAVE, BEST, PROFILE] as const;
const CAREER_KEYS = [...LEGACY_KEYS, CAREER] as const;
const NIGHTBOOK_KEYS = [...CAREER_KEYS, NIGHTBOOK] as const;
const KEYS = [...NIGHTBOOK_KEYS, METRICS] as const;
type SaveKey = typeof KEYS[number];
type StorageAccess = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type Backup = {
  schema: 'starfall-courier-backup';
  version: 1 | 2 | 3 | 4;
  exportedAt: string;
  values: Partial<Record<SaveKey, string | null>>;
};
const MAX_BACKUP_LENGTH = 2_000_000;
const backupKeys = (version: Backup['version']) => version === 1 ? LEGACY_KEYS : version === 2 ? CAREER_KEYS : version === 3 ? NIGHTBOOK_KEYS : KEYS;
function browserStorage(): StorageAccess | undefined {
  try { return globalThis.localStorage; } catch { return undefined; }
}
export function read(key: string, storage: StorageAccess | undefined = browserStorage()): string | null {
  try { return storage?.getItem(key) ?? null; } catch { return null; }
}
export function write(key: string, value: string | null, storage: StorageAccess | undefined = browserStorage()): boolean {
  if (!storage) return false;
  try {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
    return true;
  } catch { return false; }
}

/** Checkpoints are a run/trail pair; a failure cannot advance only one of them. */
export function writeCheckpoint(runRaw: string, bookRaw: string, storage: StorageAccess | undefined = browserStorage(), metricsRaw?: string): boolean {
  const run = resumeRun(runRaw), book = validateNightbook(bookRaw), metrics = metricsRaw === undefined ? undefined : validateMetrics(metricsRaw);
  if (!storage || !run || !book || book.currentTrail?.runId !== run.adventure.id || book.currentTrail.lantern !== run.expedition.lantern
    || book.currentTrail.points.at(-1)!.t > run.elapsed + .001 || metricsRaw !== undefined && (!metrics || metrics.current?.runId !== run.adventure.id)) return false;
  const keys = metricsRaw === undefined ? [SAVE, NIGHTBOOK] as const : [SAVE, NIGHTBOOK, METRICS] as const;
  const latest: Partial<Record<SaveKey, string>> = { [SAVE]: runRaw, [NIGHTBOOK]: bookRaw, ...(metricsRaw === undefined ? {} : { [METRICS]: metricsRaw }) };
  let previous: Partial<Record<SaveKey, string | null>>;
  try { previous = Object.fromEntries(keys.map(key => [key, storage.getItem(key)])); }
  catch { return false; }
  const changed: typeof keys[number][] = [];
  try {
    for (const key of keys) {
      if (previous[key] === latest[key]) continue;
      changed.push(key);
      storage.setItem(key, latest[key]!);
    }
    return true;
  } catch {
    // A browser wrapper can mutate before throwing, so include the attempted key.
    for (const key of changed.reverse()) write(key, previous[key]!, storage);
    return false;
  }
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function safeCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function validProfile(raw: string) {
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value) || value.version !== 1 || !safeCount(value.stamps) || !safeCount(value.runs) || !record(value.upgrades)) return false;
    if (Object.hasOwn(value, 'lastSettledRunId') && (typeof value.lastSettledRunId !== 'string' || value.lastSettledRunId.length < 8 || value.lastSettledRunId.length > 160)) return false;
    const ids = Object.keys(PROGRESSION_UPGRADES) as ProgressionId[];
    const upgrades = value.upgrades;
    if (Object.keys(upgrades).length !== ids.length) return false;
    return ids.every(id => {
      const rank = upgrades[id];
      return safeCount(rank) && rank <= PROGRESSION_UPGRADES[id].costs.length;
    });
  } catch { return false; }
}
function validateBackup(raw: string): Backup | null {
  if (typeof raw !== 'string' || raw.length > MAX_BACKUP_LENGTH) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!record(value) || value.schema !== 'starfall-courier-backup' || ![1, 2, 3, 4].includes(value.version as number) || typeof value.exportedAt !== 'string' || value.exportedAt.length > 40 || !Number.isFinite(Date.parse(value.exportedAt)) || !record(value.values)) return null;
    const values = value.values;
    const keys = backupKeys(value.version as Backup['version']);
    if (Object.keys(values).length !== keys.length || !keys.every(key => Object.hasOwn(values, key) && (values[key] === null || typeof values[key] === 'string'))) return null;
    if (typeof values[SAVE] === 'string' && !resumeRun(values[SAVE])) return null;
    if (typeof values[PROFILE] === 'string' && !validProfile(values[PROFILE])) return null;
    if (typeof values[BEST] === 'string' && (!/^\d+$/.test(values[BEST]) || !safeCount(Number(values[BEST])))) return null;
    if ((value.version as number) >= 2 && typeof values[CAREER] === 'string' && !validateCareer(values[CAREER])) return null;
    if ((value.version as number) >= 3 && typeof values[NIGHTBOOK] === 'string' && !validateNightbook(values[NIGHTBOOK])) return null;
    if (value.version === 4 && typeof values[METRICS] === 'string' && !validateMetrics(values[METRICS])) return null;
    return value as Backup;
  } catch { return null; }
}
function snapshot(storage: StorageAccess) {
  return Object.fromEntries(KEYS.map(key => [key, storage.getItem(key)])) as Record<SaveKey, string | null>;
}
export function exportBackup(storage: StorageAccess | undefined = browserStorage()): string {
  if (!storage) throw new Error('无法读取本机存档，请检查浏览器存储设置。');
  const backup: Backup = { schema: 'starfall-courier-backup', version: 4, exportedAt: new Date().toISOString(), values: snapshot(storage) };
  const raw = JSON.stringify(backup);
  if (!validateBackup(raw)) throw new Error('本机存档未通过校验，暂时无法导出。');
  return raw;
}
export function importBackup(raw: string, storage: StorageAccess | undefined = browserStorage()): { ok: boolean; message: string } {
  const backup = validateBackup(raw);
  if (!backup) return { ok: false, message: '备份校验失败：请选择完整有效的星夜邮差备份文件。' };
  if (!storage) return { ok: false, message: '无法写入本机存储，请检查浏览器存储设置。' };
  let previous: Record<SaveKey, string | null>;
  try { previous = snapshot(storage); } catch { return { ok: false, message: '无法读取原有存档，导入已取消。' }; }
  const changed: SaveKey[] = [];
  try {
    for (const key of backupKeys(backup.version)) {
      if (previous[key] === backup.values[key]) continue;
      // Include the attempted key so a storage implementation that changes a value before throwing is rolled back too.
      changed.push(key);
      if (backup.values[key] === null) storage.removeItem(key);
      else storage.setItem(key, backup.values[key]!);
    }
    return { ok: true, message: backup.version === 1 ? '备份已导入，邮票、工坊与继续存档已恢复；当前生涯、夜行手记和本机统计保留。' : backup.version === 2 ? '备份已导入，邮票、工坊、继续存档与生涯记录已恢复；当前夜行手记和本机统计保留。' : backup.version === 3 ? '备份已导入，成长与夜行手记已恢复；当前本机统计保留。' : '备份已导入，成长、星光信、夜行轨迹与本机统计已恢复。' };
  } catch {
    let restored = true;
    for (const key of changed.reverse()) if (!write(key, previous[key], storage)) restored = false;
    return { ok: false, message: restored ? '导入失败，原有存档已保留。请检查浏览器存储空间。' : '导入失败，原有存档未能完整恢复。请保留备份文件，并检查浏览器存储权限或空间后重试。' };
  }
}
