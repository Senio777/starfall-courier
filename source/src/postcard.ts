import { renderWoodland } from './art/woodland.ts';
import { ART_SPRITES } from './art/atlas.ts';
import { challengeCosmetic, gradeForScore, type NightGrade } from './appraisal.ts';

export type PostcardData = {
  won: boolean;
  beacons: number;
  kills: number;
  level: number;
  elapsed: number;
  lanternName: string;
  routeName: string;
  focusName: string;
  day?: string;
  seed: number;
  note: string;
  grade?: NightGrade;
  ratingScore?: number;
  challengeLevel?: number;
  challengeNames?: string[];
  workshop?: string;
};

export type PostcardOutcome = 'shared' | 'downloaded' | 'cancelled';
export const POSTCARD_SIZE = { width: 900, height: 1200 } as const;
const SERIF = '"Starfall Serif SC","Songti SC","STSong",serif';
const SANS = '"PingFang SC","Microsoft YaHei",system-ui,sans-serif';
const INK = '#1d3034', PAPER = '#e3ddc9', GOLD = '#b5a071';

export function postcardStamp(input: Pick<PostcardData, 'won' | 'grade' | 'ratingScore' | 'challengeLevel'>) {
  if (input.grade === undefined || input.ratingScore === undefined) return null;
  const score = Math.min(input.won ? 100 : 69, count(input.ratingScore, 100));
  const frameLevel = input.won ? count(input.challengeLevel ?? 0, 4) : 0;
  const cosmetic = challengeCosmetic(frameLevel);
  return { grade: gradeForScore(score, input.won), score, frameLevel, ...cosmetic };
}

function count(value: number, max: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(max, Math.floor(value))) : 0;
}
function clean(value: string, max = 100) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
/** Unknown old workshop context must never look like an empty, harder workshop. */
export function postcardConditions(input: Pick<PostcardData, 'workshop' | 'challengeNames'>, frameName?: string): string {
  const workshop = typeof input.workshop === 'string' && /^[0-5]-[0-5]-[0-5]$/.test(input.workshop)
    ? `工坊 ${input.workshop.replaceAll('-', '/')}` : '工坊未记录';
  const names = (input.challengeNames ?? []).slice(0, 4).map(name => clean(name, 16)).filter(Boolean);
  const rules = names.length ? `誓约${names.length} / ${names.join(' · ')}` : '普通夜行 · 无誓约';
  return [workshop, rules, frameName ? clean(frameName, 16) : ''].filter(Boolean).join(' · ');
}
function fitted(ctx: CanvasRenderingContext2D, value: string, maxWidth: number) {
  if (ctx.measureText(value).width <= maxWidth) return value;
  const letters = [...value];
  while (letters.length && ctx.measureText(letters.join('') + '…').width > maxWidth) letters.pop();
  return letters.join('') + '…';
}
function noteLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const lines: string[] = [];
  let line = '';
  for (const letter of [...clean(text, 220)]) {
    // A final CJK stop may hang slightly into the generous paper margin;
    // it should never become an otherwise empty line of its own.
    if (line && ctx.measureText(line + letter).width > maxWidth && !/[，。！？；：、）》」』]/u.test(letter)) {
      lines.push(line); line = '';
      if (lines.length === 2) break;
    }
    line += letter;
  }
  if (lines.length < 2 && line) lines.push(line);
  const original = clean(text, 220);
  if (lines.join('').length < original.length && lines.length) {
    lines[lines.length - 1] = fitted(ctx, lines[lines.length - 1] + '…', maxWidth);
  }
  return lines;
}
function stroke(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, color: string, width = 1) {
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
function sprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, scale = 1, opacity = 1) {
  const art = ART_SPRITES[key];
  ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale); ctx.globalAlpha *= opacity;
  ctx.translate(-art.width / 2, -art.height * .8); art.draw(ctx); ctx.restore();
}
function star(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.beginPath(); ctx.moveTo(x, y - size); ctx.lineTo(x + size * .27, y - size * .25);
  ctx.lineTo(x + size * .75, y); ctx.lineTo(x + size * .27, y + size * .25);
  ctx.lineTo(x, y + size); ctx.lineTo(x - size * .27, y + size * .25);
  ctx.lineTo(x - size * .75, y); ctx.lineTo(x - size * .27, y - size * .25); ctx.closePath(); ctx.fill();
}

/** An original illustrated keepsake, not a screenshot containing controls. */
export function drawPostcard(canvas: HTMLCanvasElement, input: PostcardData): void {
  canvas.width = POSTCARD_SIZE.width; canvas.height = POSTCARD_SIZE.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('这台浏览器暂时无法绘制明信片。');
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, canvas.width, canvas.height);
  // A few dry paper marks, generated locally and fixed for this journey.
  let random = input.seed >>> 0;
  const next = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random / 4294967296; };
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = i % 3 ? '#574e3c07' : '#fffef018';
    ctx.fillRect(next() * 900, next() * 1200, next() * 2 + .5, .7);
  }
  ctx.strokeStyle = '#8a81604f'; ctx.lineWidth = 1; ctx.strokeRect(27.5, 27.5, 845, 1145);
  const stamp = postcardStamp(input);
  if (stamp && stamp.frameLevel > 0) {
    ctx.strokeStyle = stamp.color; ctx.lineWidth = 2; ctx.strokeRect(19, 19, 862, 1162);
    // Repeated corner cuts distinguish the earned frame without relying on hue.
    for (let index = 0; index < stamp.frameLevel; index++) {
      const inset = 35 + index * 6;
      for (const [x, y, sx, sy] of [[inset, inset, 1, 1], [900 - inset, inset, -1, 1], [inset, 1200 - inset, 1, -1], [900 - inset, 1200 - inset, -1, -1]]) {
        stroke(ctx, x, y + 21 * sy, x, y, stamp.color, 1.5);
        stroke(ctx, x, y, x + 21 * sx, y, stamp.color, 1.5);
      }
    }
  }
  ctx.fillStyle = INK; ctx.font = '17px Georgia,serif'; ctx.textAlign = 'left';
  ctx.fillText('N I G H T   P O S T', 57, 75);
  ctx.fillStyle = '#747661'; ctx.font = `16px ${SANS}`; ctx.textAlign = 'right';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(input.day ?? '') ? input.day!.replaceAll('-', '.') : '夜行留念';
  ctx.fillText(day, 842, 75);
  stroke(ctx, 57, 99, 842, 99, '#aaa08380');

  // The crop follows the paths around the postbox; atlas art shares the game's
  // matte linework. All sources are code-native, so the canvas stays origin-clean.
  ctx.save(); ctx.beginPath(); ctx.rect(57, 125, 786, 520); ctx.clip();
  ctx.translate(450, 365); ctx.scale(1.12, 1.12); ctx.translate(-600, -715);
  renderWoodland(ctx, 1200, 1400);
  sprite(ctx, 'beacon', 335, 654, 1.5);
  if (input.beacons > 0) sprite(ctx, 'lantern', 335, 560, .65);
  sprite(ctx, 'postbox', 610, 698, 1.15);
  sprite(ctx, 'courier', 565, 804, 1.52);
  sprite(ctx, 'site-observatory', 853, 858, .8, .68);
  ctx.restore();
  const shade = ctx.createLinearGradient(0, 125, 0, 645);
  shade.addColorStop(0, '#12232c22'); shade.addColorStop(.62, '#12232c00'); shade.addColorStop(1, '#0d1d2a50');
  ctx.fillStyle = shade; ctx.fillRect(57, 125, 786, 520);
  ctx.fillStyle = '#d7c28f'; star(ctx, 786, 176, 14);
  for (let i = 0; i < 5; i++) { ctx.globalAlpha = .3 + next() * .3; star(ctx, 74 + next() * 748, 148 + next() * 110, 1.5 + next() * 1.6); }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#8a81608a'; ctx.lineWidth = 1; ctx.strokeRect(57.5, 125.5, 785, 519);
  if (stamp) {
    // An actual ink seal occupies the quiet lower corner of the illustration.
    ctx.save(); ctx.translate(745, 553); ctx.rotate(-.1);
    ctx.fillStyle = '#e3ddc9e8'; ctx.strokeStyle = stamp.frameLevel ? stamp.color : '#b0654e'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 66, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 58, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = stamp.frameLevel ? stamp.color : '#9a513d'; ctx.textAlign = 'center';
    ctx.font = '10px Georgia,serif'; ctx.fillText('NIGHT RATING', 0, -35);
    ctx.font = 'bold 59px Georgia,serif'; ctx.fillText(stamp.grade, 0, 18);
    ctx.font = '13px Georgia,serif'; ctx.fillText(`${stamp.score} / 100`, 0, 40);
    ctx.restore();
  }

  ctx.textAlign = 'left'; ctx.fillStyle = '#697263'; ctx.font = '13px Georgia,serif';
  ctx.fillText(input.won ? 'DELIVERED BEFORE DAWN' : 'THE NIGHT REMEMBERS', 60, 685);
  ctx.fillStyle = INK; ctx.font = `48px ${SERIF}`;
  ctx.fillText(input.won ? '把星光，送到黎明。' : '把这段夜路，好好收起。', 57, 752);
  ctx.font = `22px ${SANS}`; ctx.fillStyle = '#677163';
  const loadout = [clean(input.lanternName, 30), clean(input.routeName, 30), clean(input.focusName, 30)].filter(Boolean).join('  ·  ');
  ctx.fillText(fitted(ctx, loadout, 780), 60, stamp ? 790 : 795);
  ctx.font = `15px ${SANS}`; ctx.fillStyle = '#79715f';
  ctx.fillText(fitted(ctx, postcardConditions(input, stamp?.frameName), 780), 60, 815);

  // A quiet letter form, with the actual journey's figures as its postmark.
  stroke(ctx, 59, 831, 840, 831, '#a59a7b80');
  const stats = [
    { value: `${count(input.beacons, 3)} / 3`, label: '点亮灯塔' },
    { value: String(count(input.kills, 1_000_000)), label: '驱散夜兽' },
    { value: `LV.${count(input.level, 999)}`, label: '夜行等级' },
    { value: `${Math.floor(count(input.elapsed, 180) / 60)}:${String(count(input.elapsed, 180) % 60).padStart(2, '0')}`, label: '夜行时间' }
  ];
  stats.forEach((stat, i) => {
    const x = 60 + i * 201;
    ctx.fillStyle = INK; ctx.font = '34px Georgia,serif'; ctx.fillText(stat.value, x, 886);
    ctx.fillStyle = '#6d7464'; ctx.font = `18px ${SANS}`; ctx.fillText(stat.label, x, 922);
  });
  stroke(ctx, 59, 947, 840, 947, '#a59a7b80');
  ctx.font = `27px ${SERIF}`; ctx.fillStyle = '#44594e';
  const lines = noteLines(ctx, input.note || (input.won ? '夜路的尽头，有一盏灯在等你。' : '灯还在，下一封信还会抵达。'), 727);
  lines.forEach((line, i) => ctx.fillText(line, 76, 1008 + i * 42));
  ctx.fillStyle = GOLD; ctx.font = `19px ${SERIF}`; ctx.fillText('—— 星夜邮差', 76, 1115);
  ctx.textAlign = 'right'; ctx.font = '12px Georgia,serif'; ctx.fillStyle = '#7e826e';
  ctx.fillText(`FIELD NOTE / ${(input.seed >>> 0).toString(16).toUpperCase().padStart(8, '0')}`, 838, 1115);
  ctx.textAlign = 'left';
}

export async function createPostcard(input: PostcardData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  try {
    drawPostcard(canvas, input);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob); else reject(new Error('明信片暂时没有生成，请再试一次。'));
      }, 'image/png');
    });
  } finally {
    // The encoded Blob owns the result; release the sizeable scratch surface.
    canvas.width = 1; canvas.height = 1;
  }
}

export function postcardFilename(input: Pick<PostcardData, 'seed' | 'day'>): string {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(input.day ?? '') ? input.day + '-' : '';
  return `starfall-${day}${(input.seed >>> 0).toString(16).padStart(8, '0')}.png`;
}

function safeFilename(filename: string): string {
  const stem = String(filename).replace(/\.png$/i, '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80) || 'starfall-postcard';
  return `${stem}.png`;
}

/** Call directly from a tap with an already generated Blob to retain iOS activation. */
export async function shareOrDownloadPostcard(blob: Blob, filename = 'starfall-postcard.png'): Promise<PostcardOutcome> {
  const name = safeFilename(filename);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && typeof File !== 'undefined') {
    const file = new File([blob], name, { type: 'image/png' });
    const data = { files: [file], title: '星夜邮差 · 今夜的明信片' };
    let supported = false;
    try { supported = navigator.canShare({ files: [file] }); } catch { /* Fall through to the local download. */ }
    if (supported) {
      try { await navigator.share(data); return 'shared'; }
      catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
        // A browser may advertise sharing but deny it inside an installed PWA.
        // The same local image can still be downloaded without another service.
      }
    }
  }
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  try {
    link.href = url; link.download = name; link.rel = 'noopener'; link.style.display = 'none';
    document.body.append(link); link.click();
  } catch (error) { URL.revokeObjectURL(url); throw error; }
  finally { link.remove(); }
  // Safari must finish taking the Blob before its URL is released.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}
