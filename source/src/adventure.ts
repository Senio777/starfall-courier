import type { UpgradeId } from './simulation.ts';

export type FocusId = 'free' | 'storm' | 'frost' | 'solar';
export type BoonId = 'tea' | 'lesson' | 'supply' | 'reroll' | 'parcel';
export type Site = { id: number; kind: 'spring' | 'observatory'; x: number; y: number; progress: number; claimed: boolean };
export type Adventure = {
  id: string; focus: FocusId; sites: Site[]; pendingSite: number | null; boonChoices: BoonId[];
  boons: BoonId[]; damageTaken: number;
};
type Entry = { name: string; description: string; icon: string; color: string };
export const FOCUSES: Record<FocusId, Entry & { skills: UpgradeId[] }> = {
  free: { name: '随心夜行', description: '保留完全随机的三份强化，随遇而安。', icon: '✧', color: '#ffcd7a', skills: [] },
  storm: { name: '雷光织网', description: '升级与重抽优先出现尚未达到2阶的连锁或穿透，协助点亮雷光觉醒。', icon: 'ϟ', color: '#95d9ff', skills: ['chain', 'pierce'] },
  frost: { name: '霜月萤环', description: '升级与重抽优先出现尚未达到2阶的萤火或薄霜，协助点亮霜月觉醒。', icon: '❋', color: '#b6e7ee', skills: ['orbit', 'frost'] },
  solar: { name: '日冕守望', description: '升级与重抽优先出现尚未达到2阶的余烬或护符，协助点亮日冕觉醒。', icon: '☀', color: '#ffb35f', skills: ['comet', 'aegis'] }
};
export const BOONS: Record<BoonId, Entry> = {
  tea: { name: '煮一盏月露茶', description: '生命上限 +1，立即恢复3点生命。', icon: '♡', color: '#ffadbb' },
  lesson: { name: '读一封星光信', description: '获得当前升级所需经验的65%（向上取整）。', icon: '✉', color: '#95d9ff' },
  supply: { name: '收下补给邮袋', description: '立即获得12点灯塔货物。', icon: '✦', color: '#ffd88b' },
  reroll: { name: '再问一次星空', description: '本次夜行的强化重抽次数 +1，最多保留4次。', icon: '↻', color: '#c2b4ff' },
  parcel: { name: '接下发光邮包', description: '立即获得20点货物；接下来刷新的3只普通夜兽将精英化。可以放下邮包，安全离开。', icon: '✧', color: '#efb27d' }
};
export function focusSkillIds(focus: FocusId): UpgradeId[] { return [...FOCUSES[focus].skills]; }
export const siteChoiceIds = (kind: Site['kind']): BoonId[] => kind === 'spring' ? ['tea', 'lesson', 'supply'] : ['reroll', 'lesson', 'supply', 'parcel'];
let uniqueRunCounter = 0;
export function createAdventure(seed: number, options: { focus?: FocusId; runId?: string } = {}): Adventure {
  let random = seed >>> 0;
  const offset = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return Math.round((random / 4294967296 - .5) * 64); };
  const fallbackId = `night-${(seed >>> 0).toString(36)}-${Date.now().toString(36)}-${(++uniqueRunCounter).toString(36)}`;
  return {
    id: typeof options.runId === 'string' && options.runId.length >= 8 && options.runId.length <= 160 ? options.runId : fallbackId,
    focus: options.focus && Object.hasOwn(FOCUSES, options.focus) ? options.focus : 'free',
    sites: [
      { id: 1, kind: 'spring', x: 450 + offset(), y: 600 + offset(), progress: 0, claimed: false },
      { id: 2, kind: 'observatory', x: 770 + offset(), y: 950 + offset(), progress: 0, claimed: false }
    ],
    pendingSite: null, boonChoices: [], boons: [], damageTaken: 0
  };
}
