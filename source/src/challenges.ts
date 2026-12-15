/** Opt-in rules change this journey only; cosmetic honors are recorded elsewhere. */
export type ChallengeId = 'rush' | 'freight' | 'elites' | 'dash';
export const CHALLENGE_IDS: readonly ChallengeId[] = ['rush', 'freight', 'elites', 'dash'];
export const CHALLENGES: Record<ChallengeId, { name: string; description: string; icon: string }> = {
  rush: { name: '九十秒邮限', description: '夜行时限缩短到90秒。', icon: '◷' },
  freight: { name: '双倍邮袋', description: '三座灯塔的货物需求全部翻倍。', icon: '✉' },
  elites: { name: '精英长夜', description: '普通刷新的夜兽全部精英化；数量不增加，掉落与邮票保持普通收益。', icon: '♜' },
  dash: { name: '沉重脚步', description: '初始闪避冷却翻倍，恢复强化仍可生效。', icon: '➶' }
};
export function validateChallengeIds(value: unknown): value is ChallengeId[] {
  return Array.isArray(value) && value.length <= CHALLENGE_IDS.length && new Set(value).size === value.length
    && value.every(id => CHALLENGE_IDS.includes(id));
}
/** Preferences may be stale; checkpoints are separately rejected rather than repaired. */
export function normalizeChallengeIds(value: unknown): ChallengeId[] {
  return Array.isArray(value) ? CHALLENGE_IDS.filter(id => value.includes(id)) : [];
}
export function challengeLevel(ids: readonly ChallengeId[] | undefined): number { return ids?.length ?? 0; }
export function runDuration(run: { challenges?: readonly ChallengeId[] }): number { return run.challenges?.includes('rush') ? 90 : 180; }
