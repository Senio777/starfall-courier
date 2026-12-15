import type { Career } from './career.ts';
import type { Run, Progression } from './simulation.ts';
import { UPGRADES } from './simulation.ts';
import { AWAKENINGS, ROUTES, type LanternId } from './expedition.ts';
import { FOCUSES, type FocusId } from './adventure.ts';
import { runDuration, normalizeChallengeIds } from './challenges.ts';

export type NightGrade = 'S' | 'A' | 'B' | 'C';
export type AppraisalPart = { id: 'completion' | 'time' | 'combo' | 'safety' | 'delivery'; label: string; points: number; max: number };
export type Appraisal = { grade: NightGrade; score: number; parts: AppraisalPart[]; detail: string };
export type RevisitHook = { text: string; actionLabel: string; suggestion?: { lantern: LanternId; focus: FocusId } };
const clamp = (value: number, max: number) => Math.max(0, Math.min(max, Number.isFinite(value) ? value : 0));

export function gradeForScore(score: number, won: boolean): NightGrade {
  const value = Math.min(won ? 100 : 69, clamp(score, 100));
  return value >= 85 ? 'S' : value >= 70 ? 'A' : value >= 45 ? 'B' : 'C';
}

/** Fixed, visible 100-point rubric. A quick failure never earns a time bonus. */
export function appraiseRun(run: Run): Appraisal {
  const won = run.status === 'won';
  const quality = { full: 4, combo: 3, quiet: 2, critical: 1 };
  const delivery = (run.deliveryReplies ?? []).reduce((total, reply, index) => total + (reply && run.beacons[index]?.lit ? quality[reply] : 0), 0);
  const parts: AppraisalPart[] = [
    { id: 'completion', label: '送达', points: clamp(run.beacons.filter(beacon => beacon.lit).length, 3) * 10 + (won ? 5 : 0), max: 35 },
    { id: 'time', label: '时长', points: won ? Math.round(20 * clamp(1 - run.elapsed / runDuration(run), 1)) : 0, max: 20 },
    { id: 'combo', label: '连击', points: Math.round(clamp(run.comboBest, 20)), max: 20 },
    { id: 'safety', label: '护灯', points: Math.max(0, 15 - clamp(run.adventure.damageTaken, 15) * 3), max: 15 },
    { id: 'delivery', label: '回信', points: clamp(delivery, 10), max: 10 }
  ];
  const score = Math.min(won ? 100 : 69, Math.round(parts.reduce((sum, part) => sum + part.points, 0)));
  return { grade: gradeForScore(score, won), score, parts,
    detail: `送达35 · 时长20 · 连击20 · 护灯15 · 回信10；S≥85，A≥70，B≥45。失利最高B级；未记录的送达质量不补算。` };
}

export function workshopSignature(profile: Pick<Progression, 'upgrades'>): string {
  return [profile.upgrades.lamp, profile.upgrades.courier, profile.upgrades.firefly].join('-');
}

/** Compare only genuine comparable wins. Records predating context capture are skipped. */
export function revisitHook(run: Run, careerBefore: Career, workshop = run.workshop): RevisitHook {
  const candidates: FocusId[] = run.adventure.focus === 'free'
    ? ['storm', 'frost', 'solar'] : [run.adventure.focus, ...(['storm', 'frost', 'solar'] as FocusId[]).filter(id => id !== run.adventure.focus)];
  for (const focus of candidates) {
    if (focus === 'free' || run.expedition.awakenings.includes(focus)) continue;
    const skills = FOCUSES[focus].skills;
    const missing = skills.map(id => ({ id, ranks: Math.max(0, 2 - (run.upgrades[id] ?? 0)) }));
    if (missing.reduce((sum, item) => sum + item.ranks, 0) !== 1) continue;
    const gap = missing.find(item => item.ranks)!;
    const lantern: LanternId = focus === 'storm' ? 'storm' : focus === 'solar' ? 'guardian' : run.expedition.lantern;
    return { text: `${AWAKENINGS[focus].name}还差${UPGRADES[gap.id].name}1阶。下趟用${FOCUSES[focus].name}指引，把两项练到2阶，再验证这套构筑。`,
      actionLabel: `去验证${AWAKENINGS[focus].name}`, suggestion: { lantern, focus } };
  }
  const critical = (run.deliveryReplies ?? []).filter(reply => reply === 'critical').length;
  if (critical) return { text: `你这趟有${critical}封信只剩一颗心时送到。下一趟试试满仓送达：带到本塔需求的150%，再靠近交付。`, actionLabel: '试一次满仓送达' };
  if (run.status === 'won' && typeof workshop === 'string' && /^[0-5]-[0-5]-[0-5]$/.test(workshop)) {
    const rules = normalizeChallengeIds(run.challenges).join(',');
    const comparable = careerBefore.history.filter(item => item.id !== run.adventure.id && item.result === 'won' && item.route === run.expedition.route
      && item.lantern === run.expedition.lantern && item.workshop === workshop && normalizeChallengeIds(item.challenges).join(',') === rules);
    const best = comparable.reduce((value, item) => Math.min(value, item.elapsed), Infinity);
    if (Number.isFinite(best)) {
      const tonight = Math.round(run.elapsed), previous = Math.round(best);
      if (tonight === previous) return {
        text: `同灯火、同工坊、同规则，这趟按整秒记为${tonight}秒，与最近最快持平。下一趟少受一次伤，让这枚章更漂亮。`,
        actionLabel: '把这趟走得更漂亮'
      };
      return best < run.elapsed
        ? { text: `同灯火、同工坊、同规则的${ROUTES[run.expedition.route].name}，最近记录最快${previous}秒，这趟${tonight}秒。下趟少绕一次路，能追上吗？`, actionLabel: `追一追${previous}秒的自己` }
        : { text: `同灯火、同工坊、同规则的最近记录，你把${previous}秒推进到${tonight}秒。下一趟试试少受一次伤，再盖一枚更好的章。`, actionLabel: '把这趟走得更漂亮' };
    }
  }
  const appraisal = appraiseRun(run);
  if (run.status !== 'won') {
    const towers = run.beacons.filter(beacon => beacon.lit).length;
    return { text: towers < 3 ? `这趟点亮了${towers}座灯塔。下一趟星光一够就送，先把第${towers + 1}封信送到，再谈更远的夜路。` : '三盏灯都亮了。下一趟给夜巡者留一条侧身绕行的空路，把最后一封信带回邮局。', actionLabel: towers < 3 ? `去点亮第${towers + 1}座灯塔` : '把最后一封信送回家' };
  }
  if (appraisal.grade !== 'S') {
    const weakest = appraisal.parts.filter(part => part.id !== 'completion').sort((a, b) => a.points / a.max - b.points / b.max)[0];
    const goals = { time: '先送近塔，少走一段回头路', combo: '试着把连击接到20次', safety: '把闪避留给躲不开的那一下', delivery: '试一次150%需求的满仓送达' };
    const goal = goals[weakest.id as keyof typeof goals];
    return { text: `这枚${appraisal.grade}级章还有上升空间。下一趟${goal}，看看能不能换一枚更好的章。`, actionLabel: '去换一枚更好的章' };
  }
  return { text: 'S级章已经盖下。换一条誓约夜路，让下一枚章有不一样的边框？', actionLabel: '去挑一条夜行誓约' };
}

export function postmasterLine(career: Career): string {
  const latest = career.history[0];
  if (!latest) return '灯擦好了，信也装好了。第一次夜行，平安回来就好。';
  if (career.history.length >= 3 && career.history.slice(0, 3).every(item => item.result === 'lost')) return '灯还在，明夜再会。歇够了再走，我替你把门留着。';
  if (latest.deliveryReplies?.includes('critical')) return '上一趟赶得急？有封信只剩一颗心时送到。先喝口热茶，灯我替你看着。';
  if (latest.result === 'won') return latest.grade === 'S' ? '这一趟，信和你都平安送到了。S级章，配得上你走过的夜路。' : '信都送到了，辛苦。远方的人亮起灯，也是在等你平安回来。';
  return latest.beacons > 0 ? `上一趟有${latest.beacons}扇窗因你亮着。没走完的路，歇一会再去。` : '夜路不催人。灯火会自动照路，你只管照顾好自己的脚步。';
}

/** Purely cosmetic milestones; no damage, economy or progression bonus. */
export function challengeCosmetic(level: number): { title: string; frameName: string; color: string } {
  const cosmetics = [
    { title: '星夜邮差', frameName: '素笺边框', color: '#b5a071' },
    { title: '执誓信使', frameName: '青铜誓纹', color: '#b29270' },
    { title: '双誓行者', frameName: '月银誓纹', color: '#8babb7' },
    { title: '三誓守夜人', frameName: '星金誓纹', color: '#c4a259' },
    { title: '四誓巡星者', frameName: '极夜誓纹', color: '#aa87c1' }
  ];
  return cosmetics[Math.floor(clamp(level, 4))];
}
