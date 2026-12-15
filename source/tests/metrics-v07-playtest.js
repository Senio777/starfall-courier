async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'zh-CN', acceptDownloads: true });
  const SAVE = 'starfall-courier-run-v1', BEST = 'starfall-courier-best-v1', PROFILE = 'starfall-courier-progression-v1', CAREER = 'starfall-courier-career-v1', NIGHTBOOK = 'starfall-courier-nightbook-v1', METRICS = 'starfall-courier-metrics-v1';
  const keys = [SAVE, BEST, PROFILE, CAREER, NIGHTBOOK, METRICS], errors = [], checks = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let app;
  const open = async () => {
    app = await context.newPage(); app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => window.__starfall?.metrics && document.querySelector('#pwa-status').textContent.includes('离线就绪'));
  };
  const metrics = () => app.evaluate(() => window.__starfall.metrics());
  const snapshot = () => app.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), keys);
  const visit = async index => {
    await app.evaluate(index => {
      const run = window.__starfall.state(), beacon = run.beacons[index];
      window.__starfall.clearEnemies(); window.__starfall.give(window.__starfall.cargoRequired(), 0); window.__starfall.teleport(beacon.x, beacon.y);
    }, index);
    await app.locator('#relic-screen').waitFor({ state: 'visible' });
    return await app.locator('[data-relic]').evaluateAll(elements => elements.map(element => element.dataset.relic));
  };
  const choose = async offered => {
    const selected = offered[0], prior = await metrics();
    await app.locator(`[data-relic="${selected}"]`).tap();
    const next = await metrics();
    for (const [id, item] of Object.entries(next.relics)) {
      const expectedOffered = offered.includes(id) ? 1 : 0, expectedChosen = id === selected ? 1 : 0;
      check(item.offered === prior.relics[id].offered + expectedOffered && item.chosen === prior.relics[id].chosen + expectedChosen && item.passed === prior.relics[id].passed + expectedOffered - expectedChosen, `accepted ${selected}: ${id} has exact shown/chosen/passed counts`);
    }
    return next;
  };
  try {
    await context.addInitScript(() => {
      localStorage.setItem('starfall-courier-preferences-v1', JSON.stringify({ tutorialFinished: true }));
      const key = 'starfall-courier-progression-v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, stamps: 10, runs: 3, upgrades: { lamp: 0, courier: 0, firefly: 0 } }));
      const original = Storage.prototype.setItem;
      window.__metricsFailure = { enabled: false, attempts: 0 };
      Storage.prototype.setItem = function (key, value) {
        original.call(this, key, value);
        if (this === localStorage && key === 'starfall-courier-metrics-v1' && window.__metricsFailure.enabled) {
          window.__metricsFailure.enabled = false; window.__metricsFailure.attempts++;
          throw new DOMException('Sixth key changed before failure', 'QuotaExceededError');
        }
      };
    });
    await open();
    check((await metrics()).sessions === 0, 'old workshop runs are not invented as measured outcomes');
    if (!await app.locator('#settings-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#settings-open').tap(); await app.locator('#metrics-open').tap();
    check(await app.locator('.local-metrics').isVisible() && (await app.locator('.local-metrics').innerText()).includes('没有上传'), 'local statistics have an explicit settings entry and local-only explanation');
    await app.locator('#dialog-close').tap(); await app.locator('#start-button').tap();
    const firstOffer = await visit(0), pending = await metrics();
    check(Object.values(pending.relics).every(item => item.offered === 0), 'pending relic offer records no chosen or skipped cards');
    const first = await choose(firstOffer);
    check(first.current.decisions.length === 1 && first.sessions === 0, 'one accepted relic records one decision without prematurely ending a session');
    await app.locator('#pause-button').tap(); await context.setOffline(true); await app.close(); await open();
    await app.locator('#resume-button').tap();
    check(JSON.stringify((await metrics()).relics) === JSON.stringify(first.relics) && (await metrics()).current.decisions.length === 1, 'offline resume does not count the accepted card twice');
    const secondOffer = await visit(1), beforePendingReload = await metrics();
    await app.close(); await open(); await app.locator('#resume-button').tap(); await app.locator('#relic-screen').waitFor({ state: 'visible' });
    check(JSON.stringify(await app.locator('[data-relic]').evaluateAll(elements => elements.map(element => element.dataset.relic))) === JSON.stringify(secondOffer), 'pending card identities survive offline close/reopen');
    check(JSON.stringify(await metrics()) === JSON.stringify(beforePendingReload), 'closing a pending offer neither selects nor skips its cards');
    const second = await choose(secondOffer);
    check(second.current.decisions.length === 2, 'second actual delivery records one additional decision');
    checks.push('local-only settings entry, no historic backfill, exact accepted and passed relic counts, pending/accepted offline idempotence');

    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.setClock(30); });
    await app.locator('#pause-button').tap();
    const before = await snapshot(), currentId = (await metrics()).current.runId;
    await app.evaluate(() => { window.__metricsFailure.enabled = true; window.__starfall.finish(false); });
    await app.locator('#result-save-retry').waitFor({ state: 'visible' });
    check(JSON.stringify(await snapshot()) === JSON.stringify(before), 'a sixth-key setter that changes then throws rolls back all six persisted records');
    check((await metrics()).sessions === 0 && await app.locator('#result-menu').isDisabled(), 'failed terminal save neither commits a measured death nor enables exit');
    check(await app.evaluate(() => window.__metricsFailure.attempts) === 1, 'the actual sixth-key failure was exercised');
    await app.locator('#result-save-retry').tap(); await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    const firstEnd = await metrics();
    check(firstEnd.sessions === 1 && firstEnd.losses === 1 && firstEnd.wins === 0 && firstEnd.deaths.from30to60 === 1 && firstEnd.totalBeacons === 2 && firstEnd.completedIds.includes(currentId), 'successful retry records the actual 30-second bucket and two delivered towers exactly once');
    const committed = await snapshot(); await app.evaluate(() => window.__starfall.finish(false));
    check(JSON.stringify(await snapshot()) === JSON.stringify(committed), 'duplicate terminal callback cannot count the same journey twice');
    await app.locator('#result-menu').tap(); await app.locator('#start-button').tap();
    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.setClock(90); });
    await app.locator('#pause-button').tap(); await app.evaluate(() => window.__starfall.finish(false));
    await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    const both = await metrics();
    check(both.sessions === 2 && both.losses === 2 && both.totalBeacons === 2 && both.deaths.from30to60 === 1 && both.deaths.from90 === 1, 'second failure occupies the 90-plus bucket and the mean tower count is exactly one');
    checks.push('mutating sixth-key rollback, blocked exits, once-only retry, 30/90-second boundaries and exact mean delivered towers');

    await app.locator('#result-menu').tap(); if (!await app.locator('#settings-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#settings-open').tap(); await app.locator('#metrics-open').tap();
    check((await app.locator('.metrics-totals').innerText()).includes('1.00'), 'the real statistics UI displays the measured average');
    check(await app.locator('.metrics-relics tbody tr').count() === 6 && await app.locator('.metrics-buckets>div').count() === 5, 'statistics include all six relics, four death buckets and wins');
    await app.screenshot({ path: './docs/metrics-v07-local.png', scale: 'css' });
    await app.setViewportSize({ width: 320, height: 568 });
    check(await app.locator('#info-dialog').evaluate(element => element.scrollWidth <= element.clientWidth), 'statistics remain readable without horizontal scrolling at 320px');
    check(await app.locator('.metrics-buckets').evaluate(element => getComputedStyle(element).display === 'grid'), 'death buckets use the actual measured-card layout');
    await app.screenshot({ path: './docs/metrics-v07-320.png', scale: 'css' });
    await app.locator('#dialog-close').tap(); if (!await app.locator('#settings-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#settings-open').tap();
    const downloading = app.waitForEvent('download'); await app.locator('#backup-export').tap(); await downloading;
    const exported = JSON.parse(await app.locator('#backup-text').inputValue());
    check(exported.version === 4 && Object.keys(exported.values).length === 6 && JSON.stringify(JSON.parse(exported.values[METRICS])) === JSON.stringify(both), 'real v4 export contains exact current local statistics among all six keys');
    check(errors.length === 0, `no page exceptions: ${errors.join('; ')}`);
    checks.push('visible measurements and complete version-four six-key export');
    return { passed: true, checks, metrics: both };
  } catch (error) {
    if (app && !app.isClosed()) await app.screenshot({ path: './docs/metrics-v07-failure.png', scale: 'css' }).catch(() => {});
    throw error;
  } finally { await context.setOffline(false); await context.close(); }
}
