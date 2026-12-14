import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';

async function withWorker(task: (worker: Awaited<ReturnType<typeof harness>>) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), 'starfall-pwa-'));
  try {
    await mkdir(join(dir, 'dist', 'assets'), { recursive: true });
    await writeFile(join(dir, 'dist', 'index.html'), '<title>Offline game</title>');
    await writeFile(join(dir, 'dist', 'assets', 'game.js'), 'console.log("game")');
    await writeFile(join(dir, 'dist', 'assets', 'phaser-a1b2c3d4.js'), 'console.log("engine")');
    await mkdir(join(dir, 'dist', 'fonts'));
    await writeFile(join(dir, 'dist', 'fonts', 'serif-a1b2c3d4e5.woff2'), 'font-fixture');
    execFileSync(process.execPath, [fileURLToPath(new URL('../tools/build-pwa.mjs', import.meta.url))], { cwd: dir });
    await task(await harness(await readFile(join(dir, 'dist', 'sw.js'), 'utf8')));
  } finally { await rm(dir, { recursive: true, force: true }); }
}
async function harness(source: string) {
  const stores = new Map<string, Map<string, Response>>();
  const listeners = new Map<string, (event: any) => void>();
  let failInstall = false;
  let claims = 0;
  let skips = 0;
  const downloaded: string[] = [];
  const cacheKey = (request: Request | URL | string) => typeof request === 'string' ? request : request instanceof URL ? request.href : request.url;
  const caches = {
    async keys() { return [...stores.keys()]; },
    async delete(name: string) { return stores.delete(name); },
    async open(name: string) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        async addAll(requests: Request[]) {
          for (const request of requests) {
            downloaded.push(request.url);
            store.set(request.url, new Response(new URL(request.url).pathname));
            if (failInstall) throw new Error('network disconnected');
          }
        },
        async put(request: Request | URL | string, response: Response) { store.set(cacheKey(request), response.clone()); },
        async match(request: Request | URL | string) { return store.get(cacheKey(request))?.clone(); }
      };
    }
  };
  const self = {
    location: { href: 'https://example.test/game/sw.js' },
    addEventListener(name: string, listener: (event: any) => void) { listeners.set(name, listener); },
    async skipWaiting() { skips++; },
    clients: { async claim() { claims++; } }
  };
  runInNewContext(source, { self, caches, URL, Request, Response, fetch: async () => { throw new Error('offline'); } });
  async function dispatch(name: string, fields: Record<string, unknown> = {}) {
    const pending: Promise<unknown>[] = [];
    let response: Promise<Response> | undefined;
    listeners.get(name)?.({ ...fields, waitUntil(value: Promise<unknown>) { pending.push(value); }, respondWith(value: Promise<Response>) { response = value; } });
    await Promise.all(pending);
    return response ? await response : undefined;
  }
  async function status() {
    let result: { ready: boolean; version: string } | undefined;
    await dispatch('message', { data: { type: 'STARFALL_CACHE_STATUS' }, ports: [{ postMessage(value: typeof result) { result = value; } }] });
    return result;
  }
  return { stores, dispatch, status, downloaded, failInstall() { failInstall = true; }, get claims() { return claims; }, get skips() { return skips; } };
}

test('an update reuses only same-scope immutable engine/font assets while refreshing mutable files', async () => {
  await withWorker(async worker => {
    const current = (await worker.status())!.version;
    const prior = current.slice(0, current.lastIndexOf('-') + 1) + 'previous';
    const engine = 'https://example.test/game/assets/phaser-a1b2c3d4.js';
    const font = 'https://example.test/game/fonts/serif-a1b2c3d4e5.woff2';
    worker.stores.set(prior, new Map([
      [engine, new Response('old unchanged engine')], [font, new Response('old unchanged font')],
      ['https://example.test/game/index.html', new Response('stale homepage')],
      ['https://example.test/game/assets/game.js', new Response('mutable script')]
    ]));
    await worker.dispatch('install');
    assert.equal(await (await worker.stores.get(current)!.get(engine)!.clone()).text(), 'old unchanged engine');
    assert.equal(worker.downloaded.includes(engine), false);
    assert.equal(worker.downloaded.includes(font), false);
    assert.equal(worker.downloaded.includes('https://example.test/game/index.html'), true);
    assert.equal(worker.downloaded.includes('https://example.test/game/assets/game.js'), true);
    assert.equal((await worker.status())?.ready, true);
  });
});

test('failure after copying immutable files removes the partial new cache and keeps the old release usable', async () => {
  await withWorker(async worker => {
    const current = (await worker.status())!.version;
    const prior = current.slice(0, current.lastIndexOf('-') + 1) + 'previous';
    const engine = 'https://example.test/game/assets/phaser-a1b2c3d4.js';
    worker.stores.set(prior, new Map([[engine, new Response('retained engine')]]));
    worker.failInstall();
    await assert.rejects(worker.dispatch('install'));
    assert.equal(worker.stores.has(current), false);
    assert.equal(worker.stores.has(prior), true);
    assert.equal(worker.skips, 0);
    assert.equal((await worker.status())?.ready, false);
  });
});

test('installed worker confirms a complete cache and serves offline root navigation and assets', async () => {
  await withWorker(async worker => {
    assert.equal((await worker.status())?.ready, false);
    await worker.dispatch('install');
    assert.equal((await worker.status())?.ready, true);
    assert.equal(worker.skips, 1);
    const root = await worker.dispatch('fetch', { request: { method: 'GET', mode: 'navigate', url: 'https://example.test/game/?from=home' } });
    assert.equal(await root?.text(), '/game/index.html');
    const asset = await worker.dispatch('fetch', { request: { method: 'GET', mode: 'cors', url: 'https://example.test/game/assets/game.js?v=1' } });
    assert.equal(await asset?.text(), '/game/assets/game.js');
    const outside = await worker.dispatch('fetch', { request: { method: 'GET', mode: 'navigate', url: 'https://example.test/other/' } });
    assert.equal(outside, undefined);
    for (const store of worker.stores.values()) store.delete('https://example.test/game/index.html');
    assert.equal((await worker.status())?.ready, false);
  });
});

test('failed precaching removes its partial cache and never activates a broken offline release', async () => {
  await withWorker(async worker => {
    worker.failInstall();
    await assert.rejects(worker.dispatch('install'), /network disconnected/);
    assert.equal(worker.stores.size, 0);
    assert.equal(worker.skips, 0);
  });
});

test('activation cleans only this game path while preserving another game installation', async () => {
  await withWorker(async worker => {
    const stale = `starfall-courier-${encodeURIComponent('/game/')}-old`;
    const other = `starfall-courier-${encodeURIComponent('/other/')}-keep`;
    worker.stores.set(stale, new Map());
    worker.stores.set(other, new Map());
    await worker.dispatch('install');
    await worker.dispatch('activate');
    assert.equal(worker.stores.has(stale), false);
    assert.equal(worker.stores.has(other), true);
    assert.equal(worker.claims, 1);
  });
});
