async (page) => {
  const base = 'https://senio777.github.io/starfall-courier/';
  const context = await page.context().browser().newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'zh-CN', acceptDownloads: true });
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const errors = [], checks = [];
  let app = await context.newPage(); app.on('pageerror', e => errors.push(e.message));
  try {
    await context.addInitScript(() => {
      const preferenceKey = 'starfall-courier-preferences-v1';
      localStorage.setItem(preferenceKey, JSON.stringify({ ...JSON.parse(localStorage.getItem(preferenceKey) || '{}'), tutorialFinished: true }));
      const key = 'starfall-courier-progression-v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, stamps: 10, runs: 2, upgrades: { lamp: 1, courier: 0, firefly: 0 } }));
    });
    const response = await app.goto(base + '?debug=1');
    check(response.status() === 200, 'fixed HTTPS site returns HTTP 200');
    await app.waitForFunction(() => document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    await app.evaluate(() => document.fonts.ready);
    check(await app.evaluate(() => [...document.fonts].some(face => face.family.replaceAll('"', '') === 'Starfall Serif SC' && face.status === 'loaded')), 'published local Chinese font loads');
    check(await app.locator('#world canvas').evaluate(canvas => canvas.width === 1290 && canvas.height === 2796), 'published game uses native DPR 3 backing pixels');
    check(await app.evaluate(() => window.__starfall === undefined), 'public site does not expose localhost diagnostics, including with debug query');
    check((await app.locator('.pretitle').innerText()).includes('夜路回声') && (await app.locator('.edition').innerText()).includes('007'), 'live homepage is the current edition');
    const script = await app.locator('script[type="module"]').getAttribute('src');
    check(script.includes('index-5Z3ANXNJ.js'), 'live HTML points to the reviewed final JavaScript');
    const sw = await app.request.get(base + 'sw.js');
    check((await sw.text()).includes('5558f6b57791'), 'live worker matches the final build');
    const cached = await app.evaluate(async () => {
      const names = (await caches.keys()).filter(key => key.startsWith('starfall-courier-'));
      const entries = [];
      for (const name of names) { const cache = await caches.open(name); entries.push({ name, urls: (await cache.keys()).map(request => request.url) }); }
      return { scope: (await navigator.serviceWorker.getRegistration()).scope, entries };
    });
    check(cached.scope === base && cached.entries.some(entry => entry.name.includes('5558f6b57791') && entry.urls.length === 12), 'fixed subdirectory controls and caches all twelve offline files');
    checks.push('published assets, fixed scope, full cache and no public diagnostics');
    await app.screenshot({ path: './docs/v07-live-home.png', scale: 'css' });
    await app.locator('#career-open').tap(); check(await app.locator('.achievement').count() === 8 && await app.locator('.history-row').count() === 0, 'public career exposes eight real milestones without inventing old results'); await app.locator('#dialog-close').tap();
    await app.locator('#settings-open').tap();
    await app.locator('#contrast-toggle').tap(); await app.locator('#hand-toggle').tap();
    check(await app.evaluate(() => document.body.classList.contains('high-contrast') && document.body.classList.contains('left-handed')), 'published contrast and left-hand controls apply immediately');
    await app.locator('#metrics-open').tap();
    check(await app.locator('.metrics-relics tbody tr').count() === 6 && await app.locator('.metrics-buckets>div').count() === 5 && (await app.locator('.metrics-totals').innerText()).includes('0'), 'published local statistics expose all outcomes and relics without inventing past samples');
    await app.locator('#metrics-back').tap(); await app.locator('#dialog-close').tap();
    await app.locator('#loadout-open').tap(); await app.locator('[data-lantern="guardian"]').tap(); await app.locator('[data-focus="storm"]').tap(); await app.locator('#loadout-done').tap();
    await app.locator('#start-button').tap();
    check(await app.locator('#xp-track').evaluate(element => element.getBoundingClientRect().height === 9) && await app.locator('#xp-fill').evaluate(element => element.getBoundingClientRect().height === 5), 'live experience trough and fill have the reviewed visible dimensions');
    const client = await context.newCDPSession(app);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 550, id: 1 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 160, y: 550, id: 1 }] });
    await app.waitForTimeout(350);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await client.detach();
    await app.locator('#dash-button').tap(); await app.waitForTimeout(600);
    await app.locator('#pause-button').tap();
    await app.locator('#pause-settings').tap();
    const downloading = app.waitForEvent('download'); await app.locator('#backup-export').tap(); await downloading;
    const exported = JSON.parse(await app.locator('#backup-text').inputValue());
    const run = JSON.parse(exported.values['starfall-courier-run-v1']).state;
    check(exported.version === 4 && Object.keys(exported.values).length === 6 && run.adventure.focus === 'storm' && run.adventure.sites.length === 2, 'public build stores chosen focus, two optional sites and all six backup keys');
    check(JSON.parse(exported.values['starfall-courier-nightbook-v1']).currentTrail.runId === run.adventure.id, 'public backup pairs the current trail with the same run identity');
    check(JSON.parse(exported.values['starfall-courier-metrics-v1']).current.runId === run.adventure.id, 'public backup pairs local measurements with the same current journey');
    check(run.player.x > 620 && run.player.dashCooldown > 0, 'public game responds to real touch movement and dash');
    check(run.expedition.lantern === 'guardian' && run.player.maxHp === 7 && run.player.damage > 13, 'public run applies lantern and existing workshop growth');
    await app.locator('#dialog-close').tap(); await app.locator('#build-open').tap();
    check(await app.locator('.awakening-row').count() === 3, 'live pause build displays all awakening conditions');
    await app.locator('#dialog-close').tap(); await app.locator('#back-menu').tap();
    checks.push('live touch controls, loadout, current backup and build guide');
    await context.setOffline(true); await app.close();
    app = await context.newPage(); app.on('pageerror', e => errors.push(e.message));
    await app.goto(base);
    await app.waitForFunction(() => document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    check((await app.locator('#menu-stamps').innerText()).includes('10'), 'offline cold-open preserves postage');
    check(await app.evaluate(() => document.body.classList.contains('high-contrast') && document.body.classList.contains('left-handed')), 'public accessibility preferences survive offline cold-open');
    await app.locator('#resume-button').tap();
    check(await app.locator('#hud').isVisible(), 'public checkpoint resumes after closing and reopening offline');
    check(await app.locator('#pocket-map').isVisible() && await app.locator('#phase-label').isVisible(), 'public offline play retains the corner map and battle-stage guidance');
    await app.screenshot({ path: './docs/v07-live-offline.png', scale: 'css' });
    check(errors.length === 0, `no live game exceptions: ${errors.join('; ')}`);
    checks.push('fixed site close, offline cold-open and resume with saved growth');
    return { passed: true, script, cached, checks };
  } finally { await context.setOffline(false); await context.close(); }
}
