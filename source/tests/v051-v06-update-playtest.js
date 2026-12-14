async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  let app = await context.newPage();
  const errors = [], checks = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
  try {
    await app.request.post('http://127.0.0.1:4184/__release?next=false');
    await app.goto('http://127.0.0.1:4184/');
    await app.waitForFunction(() => document.querySelector('.edition').textContent.includes('005.1') && document.querySelector('#pwa-status').textContent.includes('离线就绪'));
    await app.locator('#start-button').tap();
    await app.evaluate(() => window.__starfall.offerUpgradeCards({ id: 'chain', rarity: 'rare' }, { id: 'aegis', rarity: 'legendary' }, { id: 'comet', rarity: 'mythic' }));
    const oldEngine = await app.locator('link[rel="modulepreload"]').getAttribute('href');
    const old = await app.evaluate(() => ({ run: JSON.parse(localStorage.getItem('starfall-courier-run-v1')).state, profile: localStorage.getItem('starfall-courier-progression-v1'), career: localStorage.getItem('starfall-courier-career-v1') }));
    await app.evaluate(() => navigator.serviceWorker.addEventListener('controllerchange', () => { window.__changedRelease = true; }));
    await app.request.post('http://127.0.0.1:4184/__release?next=true');
    await app.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    await app.waitForFunction(() => window.__changedRelease);
    await app.reload();
    await app.waitForFunction(() => document.querySelector('.edition').textContent.includes('006') && document.querySelector('#pwa-status').textContent.includes('离线就绪'));
    await app.locator('#resume-button').tap(); await app.locator('#upgrade-screen').waitFor({ state: 'visible' });
    const resumed = await app.evaluate(() => window.__starfall.state());
    const book = await app.evaluate(() => window.__starfall.nightbook());
    check(book.currentTrail.runId === resumed.adventure.id && book.unlockedLetters.length === 0, 'old journey receives a matching new trail without invented letters');
    check(resumed.lessons === undefined, 'old checkpoint is not interrupted by new-player onboarding');
    check((await app.locator('link[rel="modulepreload"]').getAttribute('href')) === oldEngine, 'unchanged engine keeps its exact cached URL');
    check((await app.evaluate(() => window.__starfall.visual())).courierWorldScale === 1.4, 'updated scene uses the larger courier');
    check(resumed.adventure.id === old.run.adventure.id && JSON.stringify(resumed.choices) === JSON.stringify(old.run.choices) && JSON.stringify(resumed.choiceRarities) === JSON.stringify(old.run.choiceRarities), 'exact run identity and pending rarity choices survive v0.5.1 update');
    check(await app.evaluate(old => localStorage.getItem('starfall-courier-progression-v1') === old.profile && localStorage.getItem('starfall-courier-career-v1') === old.career, old), 'old stamps, workshop and career remain unchanged');
    const cached = await app.evaluate(async () => {
      const names = (await caches.keys()).filter(name => name.startsWith('starfall-courier-'));
      return await Promise.all(names.map(async name => ({ name, urls: (await (await caches.open(name)).keys()).map(request => request.url) })));
    });
    check(cached.length === 1 && cached[0].urls.some(url => url.endsWith('.woff2')) && cached[0].urls.some(url => url.includes('/phaser-')), 'new complete cache includes local Chinese font and separate engine');
    await context.setOffline(true); await app.close();
    app = await context.newPage(); app.on('pageerror', error => errors.push(error.message));
    await app.goto('http://127.0.0.1:4184/');
    await app.evaluate(() => document.fonts.ready);
    check(await app.evaluate(() => [...document.fonts].some(face => face.family.replaceAll('"', '') === 'Starfall Serif SC' && face.status === 'loaded')), 'local serif loads after offline cold-open');
    await app.locator('#resume-button').tap(); await app.locator('#upgrade-screen').waitFor({ state: 'visible' });
    await app.locator('[data-upgrade="chain"]').tap();
    check((await app.evaluate(() => window.__starfall.state())).player.chain === 3, 'offline resumed choice retains its real three-rank reward');
    await app.screenshot({ path: './docs/echo-v06-offline-update.png', scale: 'css' });
    check(errors.length === 0, `no update runtime exceptions: ${errors.join('; ')}`);
    checks.push('actual v0.5.1 worker to v0.6 update', 'run identity, old progression and pending rare choices preserved', 'new engine and font cached', 'offline close/reopen and exact upgrade reward');
    return { passed: true, checks, cacheFiles: cached[0].urls.length };
  } finally { await context.setOffline(false); await context.close(); }
}
