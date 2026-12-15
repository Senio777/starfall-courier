import test from 'node:test';
import assert from 'node:assert/strict';
import { postcardFilename, postcardStamp, postcardConditions, shareOrDownloadPostcard } from '../src/postcard.ts';

test('postcard stamp preserves the measured grade and unlocks challenge frames only for a win', () => {
  assert.equal(postcardStamp({ won: true }), null, 'legacy postcards have no invented rating');
  const stamp = postcardStamp({ won: true, grade: 'S', ratingScore: 91, challengeLevel: 2 });
  assert.equal(stamp?.grade, 'S'); assert.equal(stamp?.score, 91); assert.equal(stamp?.frameLevel, 2);
  assert.equal(stamp?.frameName, '月银誓纹');
  const loss = postcardStamp({ won: false, grade: 'S', ratingScore: 100, challengeLevel: 4 });
  assert.equal(loss?.grade, 'B'); assert.equal(loss?.score, 69); assert.equal(loss?.frameLevel, 0);
  assert.equal(postcardStamp({ won: true, grade: 'A', ratingScore: NaN })?.grade, 'C');
});

test('postcard comparison conditions keep workshop levels truthful and reject arbitrary injected labels', () => {
  assert.equal(postcardConditions({ workshop: '2-1-5' }), '工坊 2/1/5 · 普通夜行 · 无誓约');
  assert.equal(postcardConditions({ workshop: '0-0-0', challengeNames: ['九十秒邮限', '双倍邮袋', '精英长夜', '沉重脚步'] }, '极夜誓纹'),
    '工坊 0/0/0 · 誓约4 / 九十秒邮限 · 双倍邮袋 · 精英长夜 · 沉重脚步 · 极夜誓纹');
  for (const workshop of [undefined, '9-0-0', '1-2', '0-0-0<script>', '\n工坊满级', '']) {
    assert.equal(postcardConditions({ workshop }), '工坊未记录 · 普通夜行 · 无誓约');
  }
  assert.equal(postcardConditions({ challengeNames: ['九十\n秒邮限', '', '\u0000双倍邮袋'] }), '工坊未记录 · 誓约2 / 九十 秒邮限 · 双倍邮袋');
});

async function browser(task: (state: { clicks: number; removed: number; urls: string[]; revoked: string[]; timers: { callback: () => void; delay: number }[]; anchors: { href: string; download: string }[] }) => Promise<void>, navigatorValue: object) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const documentDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const create = URL.createObjectURL, revoke = URL.revokeObjectURL, timer = globalThis.setTimeout;
  const state = { clicks: 0, removed: 0, urls: [] as string[], revoked: [] as string[], timers: [] as { callback: () => void; delay: number }[], anchors: [] as { href: string; download: string }[] };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: navigatorValue });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: {
    body: { append() {} },
    createElement(name: string) {
      assert.equal(name, 'a');
      const link = { href: '', download: '', rel: '', style: { display: '' }, click() { state.clicks++; }, remove() { state.removed++; } };
      state.anchors.push(link); return link;
    }
  } });
  URL.createObjectURL = () => { const url = `blob:postcard-${state.urls.length}`; state.urls.push(url); return url; };
  URL.revokeObjectURL = url => { state.revoked.push(url); };
  globalThis.setTimeout = ((callback: () => void, delay: number) => { state.timers.push({ callback, delay }); return 0; }) as typeof setTimeout;
  try { await task(state); }
  finally {
    URL.createObjectURL = create; URL.revokeObjectURL = revoke; globalThis.setTimeout = timer;
    if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor); else delete (globalThis as Record<string, unknown>).navigator;
    if (documentDescriptor) Object.defineProperty(globalThis, 'document', documentDescriptor); else delete (globalThis as Record<string, unknown>).document;
  }
}

test('postcard names use the supplied day and unsigned journey seed without path segments', () => {
  assert.equal(postcardFilename({ seed: 15, day: '2026-12-14' }), 'starfall-2026-12-14-0000000f.png');
  assert.equal(postcardFilename({ seed: -1, day: '../../private' }), 'starfall-ffffffff.png');
  assert.equal(postcardFilename({ seed: 0 }), 'starfall-00000000.png');
});

test('native file sharing starts synchronously from the tap and cancelling never downloads', async () => {
  let calls = 0;
  await browser(async state => {
    const action = shareOrDownloadPostcard(new Blob(['png'], { type: 'image/png' }), 'night.png');
    assert.equal(calls, 1, 'share is invoked before awaiting a rendered image or another asynchronous operation');
    assert.equal(await action, 'cancelled');
    assert.equal(state.clicks, 0);
    assert.equal(state.urls.length, 0);
  }, {
    canShare: ({ files }: { files: File[] }) => files.length === 1 && files[0].type === 'image/png',
    share: () => { calls++; return Promise.reject(new DOMException('User cancelled', 'AbortError')); }
  });
});

test('unsupported file sharing downloads the same local image and releases its URL after Safari can consume it', async () => {
  await browser(async state => {
    assert.equal(await shareOrDownloadPostcard(new Blob(['png']), '../../folder/unsafe title.png'), 'downloaded');
    assert.equal(state.clicks, 1); assert.equal(state.removed, 1);
    assert.equal(state.anchors[0].href, 'blob:postcard-0');
    assert.equal(state.anchors[0].download, '------folder-unsafe-title.png');
    assert.deepEqual(state.revoked, [], 'revoking synchronously can break Safari downloads');
    assert.equal(state.timers.length, 1); assert.equal(state.timers[0].delay, 60_000);
    state.timers[0].callback();
    assert.deepEqual(state.revoked, ['blob:postcard-0']);
  }, {});
});

test('an installed browser that advertises sharing but denies it still offers a local download', async () => {
  await browser(async state => {
    assert.equal(await shareOrDownloadPostcard(new Blob(['png']), 'night.png'), 'downloaded');
    assert.equal(state.clicks, 1); assert.equal(state.removed, 1);
  }, { canShare: () => true, share: () => Promise.reject(new DOMException('Unavailable in this context', 'NotAllowedError')) });
});
