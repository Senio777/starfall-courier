async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-CN' });
  let app = await context.newPage();
  const errors = [], checks = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  app.on('pageerror', e => errors.push(e.message));
  try {
    await app.request.post('http://127.0.0.1:4184/__release');
    await context.addInitScript(() => {
      if (!localStorage.getItem('starfall-courier-progression-v1')) localStorage.setItem('starfall-courier-progression-v1', JSON.stringify({ version: 1, stamps: 21, runs: 4, upgrades: { lamp: 2, courier: 1, firefly: 1 } }));
    });
    await app.goto('http://127.0.0.1:4184/');
    await app.waitForFunction(() => navigator.serviceWorker.controller);
    check(await app.locator('#loadout-open').count() === 0, 'fixture is the previous published game');
    await app.locator('#start-button').tap();
    await app.evaluate(() => window.__starfall.offerUpgrade('chain', 'common'));
    await app.locator('[data-upgrade="chain"]').tap();
    await app.evaluate(() => window.__starfall.give(12, 2));
    await app.locator('#pause-button').tap();
    await app.locator('#back-menu').tap();
    const previous = await app.evaluate(() => ({ run: JSON.parse(localStorage.getItem('starfall-courier-run-v1')).state, profile: localStorage.getItem('starfall-courier-progression-v1') }));
    check(!previous.run.expedition && previous.run.player.chain === 1, 'old checkpoint has passive skill and no expedition');
    checks.push('real previous release creates a populated legacy checkpoint');
    await app.evaluate(() => navigator.serviceWorker.addEventListener('controllerchange', () => { window.__workerChanged = true; }));
    await app.request.post('http://127.0.0.1:4184/__release?next=true');
    await app.evaluate(async () => { const registration = await navigator.serviceWorker.getRegistration(); await registration.update(); });
    await app.waitForFunction(() => window.__workerChanged === true);
    await app.reload();
    await app.waitForFunction(() => document.querySelector('#pwa-status')?.textContent.includes('离线就绪') && document.querySelector('#loadout-open'));
    check(await app.evaluate(expected => localStorage.getItem('starfall-courier-progression-v1') === expected, previous.profile), 'new release preserves postage and workshop byte for byte');
    await app.locator('#resume-button').tap();
    await app.locator('#pause-button').tap();
    const restored = await app.evaluate(() => window.__starfall.state());
    check(restored.cargo === 12 && restored.player.chain === 1 && restored.player.maxHp === 7, 'legacy cargo, learned skill and workshop survive migration');
    check(restored.expedition.lantern === 'ember' && restored.expedition.route === 'meadow' && restored.expedition.rerolls === 2, 'new expedition state is safely added');
    checks.push('service worker upgrade preserves legacy growth and migrates the run');
    await app.locator('#back-menu').tap();
    await context.setOffline(true);
    await app.close();
    app = await context.newPage(); app.on('pageerror', e => errors.push(e.message));
    await app.goto('http://127.0.0.1:4184/');
    await app.waitForFunction(() => document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    await app.locator('#resume-button').tap();
    check((await app.evaluate(() => window.__starfall.state())).player.chain === 1, 'updated release cold-opens offline and resumes the migrated checkpoint');
    await app.screenshot({ path: './docs/star-tide-legacy-update-offline.png', scale: 'css' });
    check(errors.length === 0, `no update exceptions: ${errors.join('; ')}`);
    checks.push('close and offline reopen after update');
    return { passed: true, checks };
  } finally { await context.setOffline(false); await context.close(); }
}
