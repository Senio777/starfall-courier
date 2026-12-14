export type LanternId = 'ember' | 'storm' | 'guardian';
export type RouteId = 'meadow' | 'eclipse';
export type RelicId = 'prism' | 'hourglass' | 'clover' | 'heart' | 'feather' | 'shell';
export type AwakeningId = 'storm' | 'frost' | 'solar';
type Entry = { name: string; description: string; icon: string; color: string };
export const LANTERNS: Record<LanternId, Entry> = {
  ember: { name: '星火灯', description: '均衡的邮差灯火，伤害 13，攻击间隔 0.52 秒。', icon: '✦', color: '#ffcd7a' },
  storm: { name: '雷光灯', description: '自带连锁星火 1 级；初始伤害降低 15%。', icon: 'ϟ', color: '#95d9ff' },
  guardian: { name: '守夜灯', description: '自带灯罩护符 1 级、生命 +1；攻击间隔增加 10%。', icon: '⬡', color: '#c2b4ff' }
};
export const ROUTES: Record<RouteId, Entry> = {
  meadow: { name: '萤草原野', description: '三座灯塔需 20 / 36 / 52 星光，适合第一次夜行。', icon: '❋', color: '#9fe5c4' },
  eclipse: { name: '月蚀小径', description: '灯塔需 28 / 48 / 68 星光；夜兽生命 +25%、移速 +8%，出现更快；邮票 +35%（向上取整）。', icon: '☾', color: '#bd9aff' }
};
export const RELICS: Record<RelicId, Entry> = {
  prism: { name: '虹彩灯棱', description: '灯火伤害 +22%，增加 1 枚散射光弹。', icon: '◇', color: '#ffd88b' },
  hourglass: { name: '迟暮沙漏', description: '自动攻击间隔缩短 18%（最低 0.15 秒）。', icon: '⌛', color: '#f2be91' },
  clover: { name: '萤草书签', description: '拾取范围 +70，每份星光多获 1 点货物。', icon: '❋', color: '#9fe5c4' },
  heart: { name: '月露心瓶', description: '最大生命 +2，立即恢复 3 点生命。', icon: '♡', color: '#ffadbb' },
  feather: { name: '逐风羽毛', description: '移动速度 +12%，闪避间隔缩短 20%（最低 1.5 秒）。', icon: '➶', color: '#a5d7ed' },
  shell: { name: '守夜贝壳', description: '护符等级 +1（独立于强化等级），并立即恢复护符。', icon: '⬡', color: '#c2b4ff' }
};
export const AWAKENINGS: Record<AwakeningId, Entry & { condition: string }> = {
  storm: { name: '雷光织网', condition: '连锁星火 ≥2 级 + 穿星笔锋 ≥2 级', description: '闪电跳跃范围 145→210，每跳保留 82% 伤害。', icon: 'ϟ', color: '#95d9ff' },
  frost: { name: '霜月萤环', condition: '同行萤火 ≥2 级 + 月光薄霜 ≥2 级', description: '每 4 秒释放半径 210 的霜环，造成灯火伤害的 80%。', icon: '❋', color: '#b6e7ee' },
  solar: { name: '日冕守望', condition: '冲刺余烬 ≥2 级 + 灯罩护符 ≥2 级', description: '每 4 秒释放半径 300 的日冕，造成灯火伤害的 170%。', icon: '☀', color: '#ffb35f' }
};
export type Expedition = {
  lantern: LanternId; route: RouteId; relics: RelicId[]; relicChoices: RelicId[]; rerolls: number;
  eliteKills: number; awakenings: AwakeningId[]; nextElite: number; novaCooldown: number;
};
export function createExpedition(options: { lantern?: LanternId; route?: RouteId } = {}): Expedition {
  return {
    lantern: options.lantern && Object.hasOwn(LANTERNS, options.lantern) ? options.lantern : 'ember',
    route: options.route && Object.hasOwn(ROUTES, options.route) ? options.route : 'meadow',
    relics: [], relicChoices: [], rerolls: 2, eliteKills: 0, awakenings: [], nextElite: 18, novaCooldown: 0
  };
}
