async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-CN' });
  let app = await context.newPage();
  const errors = [], checks = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  try {
    await app.request.post('http://127.0.0.1:4184/__release');
    await context.addInitScript(() => {
      const key = 'starfall-courier-progression-v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, stamps: 28, runs: 5, upgrades: { lamp: 2, courier: 1, firefly: 1 } }));
    });
    app.on('pageerror', e => errors.push(e.message));
    await app.goto('http://127.0.0.1:4184/');
    await app.waitForFunction(() => navigator.serviceWorker.controller);
    check((await app.locator('.edition').innerText()).includes('003'), 'fixture is the actual previously published v0.3 release');
    await app.locator('#loadout-open').tap(); await app.locator('[data-lantern="storm"]').tap(); await app.locator('[data-route="eclipse"]').tap(); await app.locator('#loadout-done').tap();
    await app.locator('#start-button').tap();
    await app.evaluate(() => window.__starfall.offerRelics('prism', 'heart', 'shell'));
    const old = await app.evaluate(() => ({ run: JSON.parse(localStorage.getItem('starfall-courier-run-v1')).state, profile: localStorage.getItem('starfall-courier-progression-v1') }));
    check(old.run.expedition.lantern === 'storm' && old.run.expedition.route === 'eclipse' && !old.run.adventure, 'v0.3 checkpoint contains selected lantern, challenge route and pending relics');
    await app.evaluate(() => navigator.serviceWorker.addEventListener('controllerchange', () => { window.__changedRelease = true; }));
    await app.request.post('http://127.0.0.1:4184/__release?next=true');
    await app.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    await app.waitForFunction(() => window.__changedRelease);
    await app.reload();
    await app.waitForFunction(() => document.querySelector('.edition')?.textContent.includes('004') && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    check(await app.evaluate(expected => localStorage.getItem('starfall-courier-progression-v1') === expected, old.profile), 'v0.4 retains stamps and workshop byte for byte');
    await app.locator('#resume-button').tap(); await app.locator('#relic-screen').waitFor({ state: 'visible' });
    const migrated = await app.evaluate(() => window.__starfall.state());
    check(migrated.expedition.lantern === 'storm' && migrated.expedition.route === 'eclipse' && JSON.stringify(migrated.expedition.relicChoices) === JSON.stringify(old.run.expedition.relicChoices), 'upgrade keeps exact pending relics and expedition choices');
    check(migrated.adventure.id.startsWith('legacy-') && migrated.adventure.focus === 'free' && migrated.adventure.sites.length === 2, 'legacy run receives stable identity, free focus and optional sites without losing learned skills');
    const id = migrated.adventure.id;
    await context.setOffline(true); await app.close();
    app = await context.newPage(); app.on('pageerror', e => errors.push(e.message));
    await app.goto('http://127.0.0.1:4184/'); await app.locator('#resume-button').tap(); await app.locator('#relic-screen').waitFor({ state: 'visible' });
    const reopened = await app.evaluate(() => window.__starfall.state());
    check(reopened.adventure.id === id && reopened.player.chain === old.run.player.chain && reopened.player.damage === old.run.player.damage, 'close and offline reopen retain stable migration ID and actual old combat stats');
    await app.locator('[data-relic="prism"]').tap();
    await app.locator('#pause-button').tap(); await app.locator('#back-menu').tap();
    await app.locator('#career-open').tap(); check(await app.locator('.achievement').count() === 8 && await app.locator('.history-row').count() === 0, 'new career starts clean and does not fabricate old achievements');
    await app.screenshot({ path: './docs/star-map-v03-v04-offline-migration.png', scale: 'css' });
    check(errors.length === 0, `no migration runtime exceptions: ${errors.join('; ')}`);
    checks.push('real v0.3 worker update to v0.4', 'old stamps/workshop and pending relic choices preserved', 'stable identity and learned stats survive offline cold-open', 'new career does not fabricate past results');
    return { passed: true, checks, migratedId: id };
  } finally { await context.setOffline(false); await context.close(); }
}
