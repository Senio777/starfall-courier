async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-CN', deviceScaleFactor: 2 });
  const app = await context.newPage(), errors = [], checks = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
  try {
    await app.goto('http://127.0.0.1:4180/');
    await app.locator('#start-button').tap();
    await app.waitForFunction(() => window.__starfall.visual().encounterSites.length === 2);
    let state = await app.evaluate(() => window.__starfall.state());
    let visual = await app.evaluate(() => window.__starfall.visual());
    check(visual.encounterSites.every(site => state.adventure.sites.some(saved => saved.id === site.id && saved.x === site.x && saved.y === site.y)), 'two renderer landmarks match seeded saved sites exactly');
    check(new Set(visual.encounterSites.map(site => site.texture)).size === 2, 'spring and observatory have distinct original silhouettes');
    await app.evaluate(() => { const run = window.__starfall.state(); window.__starfall.teleport(run.adventure.sites[0].x, run.adventure.sites[0].y); });
    await app.locator('#encounter-screen').waitFor({ state: 'visible' });
    const frozen = await app.evaluate(() => ({ visual: window.__starfall.visual(), elapsed: window.__starfall.state().elapsed }));
    await app.waitForTimeout(200);
    const after = await app.evaluate(() => ({ visual: window.__starfall.visual(), elapsed: window.__starfall.state().elapsed }));
    check(!after.visual.worldActive && after.elapsed === frozen.elapsed && after.visual.effectAgeTotal === frozen.visual.effectAgeTotal, 'encounter freezes the scene inputs and all effect lifetimes');
    await app.locator('[data-boon="tea"]').tap();
    await app.waitForFunction(() => window.__starfall.visual().encounterSites.some(site => site.claimed && site.label.includes('已拜访')));
    checks.push('seeded landmarks, original silhouettes, claimed rendering and full encounter freeze');

    await app.evaluate(() => window.__starfall.teleport(600, 760));
    await app.evaluate(() => window.__starfall.setClock(16.5));
    await app.waitForFunction(() => window.__starfall.visual().eliteWarning && !document.querySelector('#elite-warning').hidden);
    await app.screenshot({ path: './docs/star-map-v04-elite-warning.png', scale: 'css' });
    await app.evaluate(() => window.__starfall.setClock(23));
    await app.waitForFunction(() => document.querySelector('#phase-label').textContent.includes('吐雾者'));
    await app.evaluate(() => window.__starfall.setClock(46));
    await app.waitForFunction(() => document.querySelector('#phase-label').textContent.includes('双倍增援'));
    await app.screenshot({ path: './docs/star-map-v04-night-tide.png', scale: 'css' });
    checks.push('accurate elite arrival warning and real 22/45 second battle phase cues');

    await app.locator('#pause-button').tap(); await app.locator('#back-menu').tap();
    const counts = [];
    for (let i = 0; i < 3; i++) {
      await app.locator('#start-button').tap(); await app.waitForTimeout(100);
      visual = await app.evaluate(() => window.__starfall.visual());
      check(visual.encounterSites.length === 2 && visual.objects < 100, 'new runs replace landmark views instead of retaining old objects');
      counts.push(visual.objects);
      await app.locator('#pause-button').tap(); await app.locator('#back-menu').tap();
    }
    await app.locator('#career-open').tap();
    await app.locator('#info-dialog').evaluate(dialog => dialog.scrollTo(0, dialog.scrollHeight));
    await app.locator('#dialog-close').tap();
    check(await app.locator('#info-dialog').isHidden(), 'long career panels retain an accessible close button after scrolling');
    check(errors.length === 0, `no scene errors: ${errors.join('; ')}`);
    checks.push('bounded scene objects across replay and sticky close control');
    return { passed: true, checks, objectCounts: counts, fps: visual.fps };
  } finally { await context.close(); }
}
