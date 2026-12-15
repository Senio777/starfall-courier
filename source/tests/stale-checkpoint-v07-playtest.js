async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'zh-CN' });
  const app = await context.newPage(), errors = [], checks = [];
  const SAVE = 'starfall-courier-run-v1', PROFILE = 'starfall-courier-progression-v1', CAREER = 'starfall-courier-career-v1', METRICS = 'starfall-courier-metrics-v1';
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
  const snapshot = () => app.evaluate(({ PROFILE, CAREER, METRICS }) => ({ profile: localStorage.getItem(PROFILE), career: localStorage.getItem(CAREER), metrics: localStorage.getItem(METRICS) }), { PROFILE, CAREER, METRICS });
  const reloadWith = async values => {
    await app.evaluate(values => { for (const [key, value] of Object.entries(values)) value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); }, values);
    const before = await snapshot();
    await app.reload(); await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status').textContent.includes('离线就绪'));
    return before;
  };
  try {
    await context.addInitScript(() => {
      localStorage.setItem('starfall-courier-preferences-v1', JSON.stringify({ tutorialFinished: true }));
      const key = 'starfall-courier-progression-v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, stamps: 10, runs: 3, upgrades: { lamp: 0, courier: 0, firefly: 0 } }));
    });
    await app.goto('http://127.0.0.1:4180/'); await app.waitForFunction(() => window.__starfall?.metrics);
    await app.locator('#start-button').tap(); await app.locator('#pause-button').tap();
    const oldCheckpoint = await app.evaluate(key => localStorage.getItem(key), SAVE);
    const firstId = JSON.parse(oldCheckpoint).state.adventure.id;
    await app.evaluate(() => window.__starfall.finish(false)); await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    await app.locator('#result-menu').tap(); await app.locator('#start-button').tap(); await app.locator('#pause-button').tap();
    const secondId = await app.evaluate(() => window.__starfall.state().adventure.id);
    await app.evaluate(() => window.__starfall.finish(false)); await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    await app.locator('#result-menu').tap();
    const settled = await snapshot();
    check(firstId !== secondId && JSON.parse(settled.profile).lastSettledRunId === secondId, 'the stale checkpoint belongs to a completed trip older than the latest profile receipt');
    const beforeBoth = await reloadWith({ [SAVE]: oldCheckpoint });
    check(await app.locator('#resume-button').isHidden() && JSON.stringify(await snapshot()) === JSON.stringify(beforeBoth), 'an older completed checkpoint stays hidden without mutating progress or measurements on reload');

    const emptyMetrics = JSON.parse(settled.metrics);
    emptyMetrics.sessions = 0; emptyMetrics.wins = 0; emptyMetrics.losses = 0; emptyMetrics.totalBeacons = 0; emptyMetrics.current = null; emptyMetrics.completedIds = [];
    for (const key of Object.keys(emptyMetrics.deaths)) emptyMetrics.deaths[key] = 0;
    for (const key of Object.keys(emptyMetrics.relics)) emptyMetrics.relics[key] = { offered: 0, chosen: 0, passed: 0 };
    const beforeCareerOnly = await reloadWith({ [SAVE]: oldCheckpoint, [CAREER]: settled.career, [METRICS]: JSON.stringify(emptyMetrics) });
    check(await app.locator('#resume-button').isHidden() && JSON.stringify(await snapshot()) === JSON.stringify(beforeCareerOnly), 'career history independently rejects an older checkpoint after measurement receipts are absent');

    const beforeMetricsOnly = await reloadWith({ [SAVE]: oldCheckpoint, [CAREER]: null, [METRICS]: settled.metrics });
    check(await app.locator('#resume-button').isHidden() && JSON.stringify(await snapshot()) === JSON.stringify(beforeMetricsOnly), 'local measurement receipts independently reject an older checkpoint when career data is missing');
    checks.push('stale completed checkpoint older than the latest profile receipt is rejected', 'career and local-statistics receipts each independently guard continue', 'checking stale saves does not alter counters, postage or history');

    await reloadWith({ [SAVE]: oldCheckpoint, [PROFILE]: settled.profile, [CAREER]: settled.career, [METRICS]: settled.metrics });
    await app.locator('#start-button').tap();
    const freshId = await app.evaluate(() => window.__starfall.state().adventure.id);
    check(freshId !== firstId && freshId !== secondId, 'starting after a blocked stale checkpoint creates a fresh journey identity');
    const metrics = await app.evaluate(() => window.__starfall.metrics());
    check(metrics.sessions === 2 && metrics.current.runId === freshId, 'fresh play keeps the two real outcomes and does not count the stale trip a third time');
    await app.locator('#pause-button').tap();
    const validCheckpoint = await app.evaluate(key => localStorage.getItem(key), SAVE);
    await app.locator('#back-menu').tap(); await app.reload(); await app.waitForFunction(() => window.__starfall?.metrics);
    check(await app.locator('#resume-button').isVisible(), 'an actually unfinished fresh checkpoint remains available');
    await app.locator('#resume-button').tap();
    check((await app.evaluate(() => window.__starfall.state().adventure.id)) === freshId && JSON.parse(validCheckpoint).state.adventure.id === freshId, 'legitimate resume preserves its original unfinished identity');
    check(errors.length === 0, `no page exceptions: ${errors.join('; ')}`);
    checks.push('fresh play and legitimate unfinished resume remain intact');
    return { passed: true, checks, completedIds: [firstId, secondId], freshId };
  } catch (error) {
    await app.screenshot({ path: './docs/stale-checkpoint-v07-failure.png', scale: 'css' }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}
