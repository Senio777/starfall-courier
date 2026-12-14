export type PwaState = 'preparing' | 'ready' | 'error' | 'updated';

function cachedWorker(worker: ServiceWorker): Promise<boolean> {
  return new Promise(resolve => {
    if (typeof MessageChannel === 'undefined') { resolve(false); return; }
    const channel = new MessageChannel();
    let settled = false;
    const finish = (ready: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      channel.port1.close();
      channel.port2.close();
      resolve(ready);
    };
    const timer = setTimeout(() => finish(false), 5_000);
    channel.port1.onmessage = event => {
      const data = event.data;
      finish(data?.type === 'STARFALL_CACHE_STATUS' && data.ready === true && typeof data.version === 'string');
    };
    channel.port1.onmessageerror = () => finish(false);
    try { worker.postMessage({ type: 'STARFALL_CACHE_STATUS' }, [channel.port2]); }
    catch { finish(false); }
  });
}

export async function setupPwa(onState: (state: PwaState) => void): Promise<void> {
  let previousState: PwaState | undefined;
  const report = (state: PwaState) => {
    if (state === previousState) return;
    previousState = state;
    onState(state);
  };
  report('preparing');
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || globalThis.isSecureContext === false) { report('error'); return; }
  const workers = navigator.serviceWorker;
  const initialController = workers.controller;
  let verifiedController: ServiceWorker | null = null;
  let resolveReady: () => void = () => {};
  const controlledReady = new Promise<void>(resolve => { resolveReady = resolve; });
  async function verify(worker: ServiceWorker | null, changed: boolean) {
    if (!worker) return false;
    const cached = await cachedWorker(worker);
    if (worker !== workers.controller) return false;
    if (!cached) {
      if (changed) report('error');
      return false;
    }
    const updated = (initialController !== null && worker !== initialController) || (verifiedController !== null && worker !== verifiedController);
    verifiedController = worker;
    report(updated ? 'updated' : 'ready');
    resolveReady();
    return true;
  }
  workers.addEventListener('controllerchange', () => { void verify(workers.controller, true); });
  const initialCheck = verify(initialController, false);
  let registration: Promise<boolean>;
  try {
    registration = workers.register(new URL('./sw.js', document.baseURI), { updateViaCache: 'none' }).then(() => true, () => false);
  } catch { registration = Promise.resolve(false); }
  // An already verified offline worker remains usable while its network update is pending.
  const first = await Promise.race([
    registration.then(ok => ({ ready: false as const, ok })),
    controlledReady.then(() => ({ ready: true as const, ok: true }))
  ]);
  if (first.ready) return;
  if (!first.ok) {
    if (!(await initialCheck) && !verifiedController) report('error');
    return;
  }
  if (await initialCheck || verifiedController) return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const ready = await Promise.race([
    controlledReady.then(() => true),
    new Promise<false>(resolve => { timeout = setTimeout(() => resolve(false), 15_000); })
  ]);
  if (timeout !== undefined) clearTimeout(timeout);
  if (!ready) report('error');
}
