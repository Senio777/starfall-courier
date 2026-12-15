import { DELIVERY_VARIANTS, deliveryReplyText, type DeliveryVariant, type Run } from './simulation.ts';
import { LANTERNS, type LanternId } from './expedition.ts';

export const NIGHTBOOK = 'starfall-courier-nightbook-v1';
export const MAX_TRAIL_POINTS = 451;
const SAMPLE_SECONDS = .4;
const MAX_RAW_LENGTH = 250_000;

export type TrailPoint = { t: number; x: number; y: number };
export type JourneyTrail = { runId: string; day: string | null; lantern: LanternId; points: TrailPoint[] };
export type Nightbook = {
  version: 1;
  currentTrail: JourneyTrail | null;
  lastTrail: JourneyTrail | null;
  unlockedLetters: LanternId[];
  lastRecordedRunId: string | null;
  letterReplies?: Partial<Record<LanternId, (DeliveryVariant | null)[]>>;
};

export const LETTERS: Record<LanternId, { title: string; fragments: [string, string, string]; closing: string }> = {
  ember: {
    title: '给天亮以前的你',
    fragments: [
      '你提着一盏小灯出门，夜路便有了方向。',
      '路上那些微小的光，都愿意陪你走一程。',
      '等最后一封信送到，整片夜空会记住你的名字。'
    ],
    closing: '愿你走过的夜路，明天都有回声。'
  },
  storm: {
    title: '晚风带来的回信',
    fragments: [
      '有些回声来自很远的地方，请你替我带一束光去。',
      '风把散落的星光连在一起，也把我们的故事连在一起。',
      '当最后一座灯塔亮起，远方就不再只是远方。'
    ],
    closing: '愿每一次出发，都有人等你的回信。'
  },
  guardian: {
    title: '留给归来的灯火',
    fragments: [
      '夜色很深的时候，也请照顾好自己的灯。',
      '你守住的每一点光，都在替另一位夜行人指路。',
      '最后一封信已经送达，现在轮到灯火送你回家。'
    ],
    closing: '愿你平安归来，明夜依然有光。'
  }
};

const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const boundedId = (value: unknown): value is string => typeof value === 'string' && value.length >= 8 && value.length <= 160;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year < 1000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
function validPoint(value: unknown): value is TrailPoint {
  return object(value) && exact(value, ['t', 'x', 'y']) && finite(value.t) && value.t >= 0 && value.t <= 180
    && finite(value.x) && value.x >= 0 && value.x <= 1200 && finite(value.y) && value.y >= 0 && value.y <= 1400;
}
function validTrail(value: unknown): value is JourneyTrail {
  if (!object(value) || !exact(value, ['runId', 'day', 'lantern', 'points']) || !boundedId(value.runId)
    || value.day !== null && !validDay(value.day) || typeof value.lantern !== 'string' || !Object.hasOwn(LANTERNS, value.lantern)
    || !Array.isArray(value.points) || value.points.length < 1 || value.points.length > MAX_TRAIL_POINTS) return false;
  let previous = -1;
  for (const point of value.points) {
    if (!validPoint(point) || point.t <= previous) return false;
    previous = point.t;
  }
  return true;
}

export function createNightbook(): Nightbook {
  return { version: 1, currentTrail: null, lastTrail: null, unlockedLetters: [], lastRecordedRunId: null };
}

export function validateNightbook(raw: string | null): Nightbook | null {
  if (typeof raw !== 'string' || raw.length > MAX_RAW_LENGTH) return null;
  try {
    const value: unknown = JSON.parse(raw);
    const baseKeys = ['version', 'currentTrail', 'lastTrail', 'unlockedLetters', 'lastRecordedRunId'];
    if (!object(value) || !baseKeys.every(key => Object.hasOwn(value, key)) || Object.keys(value).some(key => ![...baseKeys, 'letterReplies'].includes(key)) || value.version !== 1) return null;
    if (value.currentTrail !== null && !validTrail(value.currentTrail) || value.lastTrail !== null && !validTrail(value.lastTrail)) return null;
    if (!Array.isArray(value.unlockedLetters) || value.unlockedLetters.length > 3 || new Set(value.unlockedLetters).size !== value.unlockedLetters.length
      || value.unlockedLetters.some(id => typeof id !== 'string' || !Object.hasOwn(LETTERS, id))) return null;
    if (value.lastRecordedRunId !== null && !boundedId(value.lastRecordedRunId)) return null;
    if (value.letterReplies !== undefined) {
      if (!object(value.letterReplies) || Object.keys(value.letterReplies).length > 3) return null;
      for (const [lantern, variants] of Object.entries(value.letterReplies)) {
        if (!Object.hasOwn(LETTERS, lantern) || !value.unlockedLetters.includes(lantern) || !Array.isArray(variants) || variants.length !== 3 || variants.some(variant => variant !== null && !DELIVERY_VARIANTS.includes(variant))) return null;
      }
    }
    if (value.currentTrail && value.lastTrail && (value.currentTrail as JourneyTrail).runId === (value.lastTrail as JourneyTrail).runId) return null;
    return value as Nightbook;
  } catch { return null; }
}

export function parseNightbook(raw: string | null): Nightbook { return validateNightbook(raw) ?? createNightbook(); }

/** A day is the player's local calendar date, never a sliced UTC timestamp. */
export function localDateKey(date = new Date()): string {
  if (!Number.isFinite(date.getTime())) throw new RangeError('Invalid calendar date');
  const key = `${date.getFullYear().toString().padStart(4, '0')}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`;
  if (!validDay(key)) throw new RangeError('Calendar date is outside the supported range');
  return key;
}

/** Equal displayed dates produce equal maps on every device, without changing run IDs. */
export function dailySeed(day: string): number {
  if (!validDay(day)) throw new RangeError('Invalid daily star chart date');
  let hash = 2166136261;
  for (const char of `starfall-daily-v1:${day}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash || 1;
}

function currentPoint(run: Run): TrailPoint | null {
  const point = { t: Math.round(run.elapsed * 1000) / 1000, x: Math.round(run.player.x * 10) / 10, y: Math.round(run.player.y * 10) / 10 };
  return validPoint(point) ? point : null;
}

/** Starting over keeps the unfinished trip as a visual memory, without awarding a letter. */
export function beginTrail(book: Nightbook, run: Run, day: string | null = null): Nightbook {
  if (day !== null && !validDay(day)) throw new RangeError('Invalid daily star chart date');
  const point = currentPoint(run);
  if (!boundedId(run.adventure.id) || !point) return book;
  if (book.currentTrail?.runId === run.adventure.id) {
    const current = book.currentTrail;
    if (current.points.at(-1)!.t <= run.elapsed + .001) return book;
    // Importing an older v1/v2 checkpoint deliberately keeps its installed book.
    // The matching ID can therefore have future samples: discard that branch
    // before recording from the restored simulation time, retaining collections.
    const points = current.points.filter(sample => sample.t <= run.elapsed);
    return { ...book, currentTrail: { ...current, points: points.length ? points : [point] } };
  }
  const next = structuredClone(book);
  if (next.currentTrail) next.lastTrail = next.currentTrail;
  next.currentTrail = { runId: run.adventure.id, day, lantern: run.expedition.lantern, points: [point] };
  // Reopening a stale checkpoint that was already settled must not duplicate its ghost.
  if (next.lastTrail?.runId === run.adventure.id) next.lastTrail = null;
  return next;
}

/** Sample simulation time; pauses and short hit-stop periods cannot inflate storage. */
export function sampleTrail(book: Nightbook, run: Run, force = false): Nightbook {
  const trail = book.currentTrail;
  if (!trail || trail.runId !== run.adventure.id) return book;
  const point = currentPoint(run), last = trail.points.at(-1)!;
  if (!point || point.t <= last.t || !force && point.t - last.t < SAMPLE_SECONDS - .000001) return book;
  const points = [...trail.points];
  if (points.length < MAX_TRAIL_POINTS) points.push(point);
  else if (force) points[points.length - 1] = point;
  else return book;
  return { ...book, currentTrail: { ...trail, points } };
}

export function letterFragments(run: Pick<Run, 'beacons' | 'expedition'> & Partial<Pick<Run, 'deliveryReplies'>>): { index: number; beacon: string; text: string; variant?: DeliveryVariant; reply?: string }[] {
  const letter = LETTERS[run.expedition.lantern];
  return run.beacons.flatMap((beacon, index) => {
    if (!beacon.lit || index >= 3) return [];
    const variant = run.deliveryReplies?.[index];
    return [{ index, beacon: beacon.name, text: letter.fragments[index], ...(variant ? { variant, reply: deliveryReplyText(run.expedition.lantern, variant) } : {}) }];
  });
}

/** Prepare, then commit this result with the profile/career in one version-three transaction. */
export function recordNightbook(book: Nightbook, run: Run): { nightbook: Nightbook; recorded: boolean; addedLetter: LanternId | null } {
  const none = { nightbook: book, recorded: false, addedLetter: null };
  if (run.status === 'playing' || book.lastRecordedRunId === run.adventure.id || book.currentTrail?.runId !== run.adventure.id) return none;
  if (run.status === 'won' && run.beacons.filter(beacon => beacon.lit).length !== 3) return none;
  const sampled = sampleTrail(book, run, true), next = structuredClone(sampled);
  const trail = next.currentTrail;
  if (!trail || !validTrail(trail)) return none;
  next.lastTrail = trail; next.currentTrail = null; next.lastRecordedRunId = run.adventure.id;
  const addedLetter = run.status === 'won' && !next.unlockedLetters.includes(run.expedition.lantern) ? run.expedition.lantern : null;
  if (addedLetter) next.unlockedLetters.push(addedLetter);
  if (run.status === 'won') next.letterReplies = { ...next.letterReplies, [run.expedition.lantern]: [...(run.deliveryReplies ?? [null, null, null])] };
  return validateNightbook(JSON.stringify(next)) ? { nightbook: next, recorded: true, addedLetter } : none;
}

/** The three delivery moments inform the courier's own handwriting on the postcard. */
const POSTMARK_NOTES: Record<DeliveryVariant, string> = {
  critical: '有一封信，我在灯快灭时才送到。还好没让你等太久。',
  full: '这一夜的星光比信里写的还满，多出来的，就留给路上的人。',
  combo: '一路追着星光小跑，连风都跟不上。今夜的路格外短。',
  quiet: '信都稳稳放下了。没有惊险，只有刚够用的光——这样也好。'
};
const NOTE_PRIORITY: readonly DeliveryVariant[] = ['critical', 'combo', 'full', 'quiet'];

/**
 * A courier-voice keepsake drawn from what actually happened at the towers.
 * The recipient replies are second-person; this note is the courier's own hand,
 * so it never reuses those lines. Returns null when no tower was reached,
 * letting the caller fall back to the seed-based closing note.
 */
export function postcardNote(replies: (DeliveryVariant | null)[] | undefined): string | null {
  if (!Array.isArray(replies)) return null;
  for (const variant of NOTE_PRIORITY) if (replies.includes(variant)) return POSTMARK_NOTES[variant];
  return null;
}

export function closingNote(seed: number, result: 'won' | 'lost'): string {
  const notes = result === 'won' ? [
    '今夜的星光，已经平安送到。', '你走过的夜路，明天会有回声。', '最后一封信送达时，天边刚好亮起。', '小小的灯火，也能照亮很远的地方。'
  ] : [
    '未送完的信，明夜仍有人等待。', '今晚走过的路，也会成为明夜的力量。', '先把灯火收好，我们明夜再会。', '星光记得你的脚步，夜路会等你。'
  ];
  return notes[(seed >>> 0) % notes.length];
}
