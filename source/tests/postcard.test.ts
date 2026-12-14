import test from 'node:test';
import assert from 'node:assert/strict';
import { postcardFilename, shareOrDownloadPostcard } from '../src/postcard.ts';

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
