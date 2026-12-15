async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
  const SAVE = 'starfall-courier-run-v1', BEST = 'starfall-courier-best-v1', PROFILE = 'starfall-courier-progression-v1';
  const CAREER = 'starfall-courier-career-v1', NIGHTBOOK = 'starfall-courier-nightbook-v1', METRICS = 'starfall-courier-metrics-v1';
  const keys = [SAVE, BEST, PROFILE, CAREER, NIGHTBOOK, METRICS], errors = [], checks = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let primary, stale;
  const open = async () => {
    const app = await context.newPage();
    app.on('pageerror', error => errors.push(error.message));
    app.on('dialog', dialog => dialog.accept());
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    return app;
  };
  const state = app => app.evaluate(() => window.__starfall.state());
  const snapshot = app => app.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), keys);
  const assertUnchanged = async (before, label) => {
    const after = await snapshot(stale);
    for (const key of keys) check(after[key] === before[key], `${label}: ${key} stays byte-for-byte unchanged`);
    return after;
  };
  const settled = app => app.waitForFunction(() => !document.querySelector('#result-screen').hidden && !document.querySelector('#result-menu').disabled);
  try {
    await context.addInitScript(() => {
      const key = 'starfall-courier-preferences-v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ tutorialFinished: true, lantern: 'ember', route: 'meadow', focus: 'free' }));
    });
    primary = await open();
    await primary.locator('#start-button').tap(); await primary.locator('#pause-button').tap();
    const firstId = (await state(primary)).adventure.id;
    stale = await open();
    await stale.locator('#resume-button').tap(); await stale.locator('#pause-button').tap();
    check((await state(stale)).adventure.id === firstId, 'both real pages hold the same unfinished first journey');

    await primary.bringToFront();
    await primary.evaluate(() => window.__starfall.finish(false)); await settled(primary);
    await primary.locator('#result-menu').tap(); await primary.locator('#start-button').tap();
    const secondId = (await state(primary)).adventure.id;
    check(secondId !== firstId, 'the primary page starts a distinct second journey');
    // Actual delivery triggers create a nonempty letter collection. Only the
    // later victory is supplied by the local QA hook; this is no battle test.
    for (let index = 0; index < 3; index++) {
      await primary.evaluate(index => {
        const qa = window.__starfall, tower = qa.state().beacons[index];
        qa.clearEnemies(); qa.setHealth(qa.state().player.maxHp);
        qa.give(qa.cargoRequired(), 0); qa.teleport(tower.x, tower.y);
      }, index);
      await primary.locator('#relic-screen').waitFor({ state: 'visible' });
      check((await state(primary)).beacons[index].lit, `the second journey really delivers tower ${index + 1}`);
      await primary.locator('[data-relic]').first().tap();
    }
    await primary.locator('#pause-button').tap();
    await primary.evaluate(() => window.__starfall.finish(true)); await settled(primary);
    const completed = await snapshot(primary), completedProfile = JSON.parse(completed[PROFILE]);
    check(completedProfile.runs === 2 && completedProfile.lastSettledRunId === secondId, 'two genuine settlement transactions advance the profile receipt beyond the stale first journey');
    check(JSON.parse(completed[CAREER]).runs === 2 && JSON.parse(completed[METRICS]).sessions === 2, 'career and local measurements both record exactly two outcomes');
    check(JSON.stringify(JSON.parse(completed[NIGHTBOOK]).unlockedLetters) === JSON.stringify(['ember']), 'the second journey stores a real victory letter before stale-page actions');

    await primary.locator('#result-menu').tap(); await primary.locator('#start-button').tap(); await primary.locator('#pause-button').tap();
    const unfinishedId = (await state(primary)).adventure.id;
    check(unfinishedId !== firstId && unfinishedId !== secondId, 'another unfinished journey exists before the stale page is used');
    await stale.bringToFront();
    // Flush visibility handlers before taking the baseline; these legitimately
    // checkpoint the paused third journey when focus changes between pages.
    await primary.evaluate(() => ({ hidden: document.hidden, mode: window.__starfall.mode() }));
    const before = await snapshot(stale), saved = JSON.parse(before[SAVE]).state;
    check(saved.adventure.id === unfinishedId && saved.status === 'playing', 'the latest continue checkpoint belongs to the third unfinished journey');
    check(JSON.parse(before[NIGHTBOOK]).currentTrail.runId === unfinishedId && JSON.parse(before[METRICS]).current.runId === unfinishedId, 'the unfinished checkpoint keeps its matching trail and measurements');
    check((await state(stale)).adventure.id === firstId && await stale.evaluate(() => window.__starfall.mode()) === 'pause', 'the other page still holds its old first journey in memory');

    await stale.locator('#continue-button').tap(); await stale.locator('#pause-button').tap();
    await assertUnchanged(before, 'stale resume and pause checkpoint');
    checks.push('a stale in-memory pause checkpoint cannot replace another unfinished journey or newer records');

    await stale.evaluate(() => window.__starfall.finish(false)); await settled(stale);
    await assertUnchanged(before, 'stale first settlement');
    await stale.evaluate(() => window.__starfall.finish(false));
    const after = await assertUnchanged(before, 'repeated stale settlement');
    const profile = JSON.parse(after[PROFILE]), career = JSON.parse(after[CAREER]), metrics = JSON.parse(after[METRICS]), book = JSON.parse(after[NIGHTBOOK]);
    check(profile.stamps === completedProfile.stamps && profile.runs === 2 && profile.lastSettledRunId === secondId, 'neither stale settlement awards postage or advances the profile again');
    check(career.runs === 2 && career.recordedRunIds.length === 2 && career.recordedRunIds.includes(firstId) && career.recordedRunIds.includes(secondId), 'career retains exactly the original two receipts');
    check(metrics.sessions === 2 && metrics.completedIds.length === 2 && metrics.completedIds.includes(firstId) && metrics.completedIds.includes(secondId) && metrics.current.runId === unfinishedId, 'newer measurements and the unfinished measurement session survive both stale settlements');
    check(book.lastRecordedRunId === secondId && book.lastTrail.runId === secondId && book.currentTrail.runId === unfinishedId && JSON.stringify(book.unlockedLetters) === JSON.stringify(['ember']), 'the latest completed trail, victory letter and unfinished trail all survive');
    checks.push('settled receipts prevent duplicate payout and preserve profile, career, measurements, letters and the third continue checkpoint');

    await primary.bringToFront(); await primary.locator('#back-menu').tap();
    await primary.reload();
    await primary.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    check(await primary.locator('#resume-button').isVisible(), 'the legitimate third journey remains available after reloading');
    await primary.locator('#resume-button').tap(); await primary.locator('#pause-button').tap();
    check((await state(primary)).adventure.id === unfinishedId, 'legitimate continue restores the untouched third journey identity');
    const resumed = await snapshot(primary);
    check(resumed[PROFILE] === before[PROFILE] && resumed[CAREER] === before[CAREER], 'legitimate continue does not add any reward or career result');
    check(errors.length === 0, `no uncaught page exceptions: ${errors.join('; ')}`);
    checks.push('the untouched unfinished journey still continues after reload');
    return { passed: true, checks, completedIds: [firstId, secondId], unfinishedId, verification: 'two real pages sharing local storage; deterministic terminal fixtures, not a natural combat completion' };
  } catch (error) {
    const app = stale && !stale.isClosed() ? stale : primary;
    if (app && !app.isClosed()) await app.screenshot({ path: './docs/stale-tab-settlement-v08-failure.png', scale: 'css' }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}
