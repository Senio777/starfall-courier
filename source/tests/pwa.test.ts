import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupPwa } from '../src/pwa.ts';

class WorkerContainer extends EventTarget {
  controller: null | { postMessage: (message: unknown, ports: MessagePort[]) => void } = null;
  ready: Promise<unknown> = Promise.resolve({ active: {} });
  registerCalls = 0;
  failRegister = false;
  async register() {
    this.registerCalls++;
    if (this.failRegister) throw new Error('offline');
    return { active: {}, installing: null };
  }
}
function worker(ready = true) {
  return { postMessage(_message: unknown, ports: MessagePort[]) {
    ports[0].postMessage({ type: 'STARFALL_CACHE_STATUS', ready, version: 'test-version' });
    ports[0].close();
  } };
}
async function withBrowser(container: WorkerContainer, task: () => Promise<void>) {
  const keys = ['navigator', 'document', 'isSecureContext'] as const;
  const previous = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker: container } });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { baseURI: 'https://example.test/game/' } });
  Object.defineProperty(globalThis, 'isSecureContext', { configurable: true, value: true });
  try { await task(); } finally {
    keys.forEach((key, index) => {
      if (previous[index]) Object.defineProperty(globalThis, key, previous[index]!);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
}
const tick = () => new Promise(resolve => setTimeout(resolve, 10));

test('a resolved service worker registration is not offline readiness until a cached worker controls the page', async () => {
  const container = new WorkerContainer();
  await withBrowser(container, async () => {
    const states: string[] = [];
    const setup = setupPwa(state => states.push(state));
    await tick();
    assert.deepEqual(states, ['preparing']);
    container.controller = worker();
    container.dispatchEvent(new Event('controllerchange'));
    await setup;
    assert.deepEqual(states, ['preparing', 'ready']);
  });
});

test('existing cached control stays available when an offline registration update fails', async () => {
  const container = new WorkerContainer();
  container.controller = worker();
  container.failRegister = true;
  await withBrowser(container, async () => {
    const states: string[] = [];
    await setupPwa(state => states.push(state));
    assert.deepEqual(states, ['preparing', 'ready']);
  });
});

test('a controlling worker with a missing cache never announces ready', async () => {
  const container = new WorkerContainer();
  container.controller = worker(false);
  container.failRegister = true;
  await withBrowser(container, async () => {
    const states: string[] = [];
    await setupPwa(state => states.push(state));
    assert.deepEqual(states, ['preparing', 'error']);
  });
});

test('a verified replacement worker announces an update without reloading the page', async () => {
  const container = new WorkerContainer();
  container.controller = worker();
  await withBrowser(container, async () => {
    const states: string[] = [];
    await setupPwa(state => states.push(state));
    container.controller = worker();
    container.dispatchEvent(new Event('controllerchange'));
    await tick();
    assert.deepEqual(states, ['preparing', 'ready', 'updated']);
  });
});
