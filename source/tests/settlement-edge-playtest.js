async (page) => {
  const SAVE = 'starfall-courier-run-v1', BEST = 'starfall-courier-best-v1';
  const PROFILE = 'starfall-courier-progression-v1', CAREER = 'starfall-courier-career-v1';
  const NIGHTBOOK = 'starfall-courier-nightbook-v1', METRICS = 'starfall-courier-metrics-v1';
  const keys = [SAVE, BEST, PROFILE, CAREER, NIGHTBOOK, METRICS], exits = ['replay-button', 'result-menu', 'result-workshop', 'result-career'];
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
  const app = await context.newPage(), errors = [], checks = [], screenshots = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const state = () => app.evaluate(() => window.__starfall.state());
  const snapshot = () => app.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), keys);
  const capture = async label => {
    const path = `./docs/star-map-settlement-${label}.png`;
    await app.screenshot({ path, scale: 'css' }); screenshots.push(path);
  };
  const assertDisabled = async label => {
    for (const id of exits) check(await app.locator(`#${id}`).isDisabled(), `${label}: ${id} remains disabled`);
  };
  const lossReward = run => {
    const base = 2 + Math.floor(run.kills / 10) + run.beacons.filter(beacon => beacon.lit).length * 2 + (run.bossDefeated ? 4 : 0) + run.expedition.eliteKills;
    return run.expedition.route === 'eclipse' ? Math.ceil(base * 1.35) : base;
  };
  app.on('pageerror', error => errors.push(error.message));
  app.on('dialog', dialog => dialog.accept());
  try {
    await context.addInitScript(() => {
      const preferenceKey = 'starfall-courier-preferences-v1';
      localStorage.setItem(preferenceKey, JSON.stringify({ ...JSON.parse(localStorage.getItem(preferenceKey) || '{}'), tutorialFinished: true }));
      if (!localStorage.getItem('starfall-courier-progression-v1')) {
        localStorage.setItem('starfall-courier-progression-v1', JSON.stringify({ version: 1, stamps: 11, runs: 2, upgrades: { lamp: 1, courier: 0, firefly: 0 } }));
        localStorage.setItem('starfall-courier-best-v1', '130');
      }
      const originalSet = Storage.prototype.setItem, originalRemove = Storage.prototype.removeItem;
      window.__settlementEdge = { failRemoveSave: false, failWriteSave: false, attempts: [] };
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage && key === 'starfall-courier-run-v1' && window.__settlementEdge.failWriteSave) {
          window.__settlementEdge.attempts.push({ operation: 'blocked-set-save', value });
          throw new DOMException('Simulated checkpoint write failure', 'QuotaExceededError');
        }
        return originalSet.call(this, key, value);
      };
      Storage.prototype.removeItem = function (key) {
        if (this === localStorage && key === 'starfall-courier-run-v1' && window.__settlementEdge.failRemoveSave) {
          window.__settlementEdge.attempts.push({ operation: 'blocked-remove-save' });
          throw new DOMException('Simulated checkpoint delete failure', 'QuotaExceededError');
        }
        return originalRemove.call(this, key);
      };
    });
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    await app.locator('#start-button').tap();
    await app.locator('#pause-button').tap();
    const firstRun = await state(), firstId = firstRun.adventure.id, beforeFirst = await snapshot();
    const staleCheckpoint = beforeFirst[SAVE], firstProfile = JSON.parse(beforeFirst[PROFILE]);
    check(JSON.parse(staleCheckpoint).state.adventure.id === firstId, 'a valid checkpoint exists before a delete failure is injected');
    await app.evaluate(() => { window.__settlementEdge.failRemoveSave = true; window.__starfall.finish(false); });
    await app.locator('#result-save-retry').waitFor({ state: 'visible' });
    check(JSON.stringify(await snapshot()) === JSON.stringify(beforeFirst), 'SAVE deletion failure rolls back all six keys without banking postage, career or a ghost trail');
    check((await app.locator('#result-earnings').innerText()).includes('奖励尚未到账') && !(await state()).rewardClaimed, 'failed checkpoint deletion leaves a visible retry and an unclaimed reward');
    await assertDisabled('delete failure');
    await app.locator('#result-save-retry').tap();
    check(JSON.stringify(await snapshot()) === JSON.stringify(beforeFirst), 'a repeated delete failure still leaves all original values intact');
    check(await app.evaluate(() => window.__settlementEdge.attempts.some(attempt => attempt.operation === 'blocked-remove-save')), 'the delete failure was actually exercised before reloading resets the harness');
    await capture('delete-failed');

    await app.evaluate(() => { window.__settlementEdge.failRemoveSave = false; });
    await app.locator('#result-save-retry').tap();
    await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    const firstSettled = await snapshot(), bankedProfile = JSON.parse(firstSettled[PROFILE]), firstCareer = JSON.parse(firstSettled[CAREER]);
    check(firstSettled[SAVE] === null && bankedProfile.lastSettledRunId === firstId && firstCareer.history[0].id === firstId, 'delete recovery commits the receipt, career and checkpoint removal together');
    check(bankedProfile.stamps === firstProfile.stamps + lossReward(firstRun) && bankedProfile.runs === firstProfile.runs + 1 && firstCareer.runs === 1, 'delete recovery credits exactly one loss reward and one career record');
    check(JSON.parse(firstSettled[NIGHTBOOK]).lastTrail.runId === firstId && JSON.parse(firstSettled[NIGHTBOOK]).unlockedLetters.length === 0, 'loss settlement stores its trail without unlocking an unearned victory letter');
    check(JSON.parse(firstSettled[METRICS]).sessions === 1 && JSON.parse(firstSettled[METRICS]).losses === 1, 'successful first settlement records exactly one local failure');
    checks.push('checkpoint deletion failure, full rollback, blocked exits and successful single settlement retry');

    await app.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key: SAVE, raw: staleCheckpoint });
    await app.locator('#result-menu').tap();
    check(await app.locator('#resume-button').isHidden(), 'a stale checkpoint with the completed receipt is hidden immediately on return to the menu');
    await app.reload();
    await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    check(await app.locator('#resume-button').isHidden(), 'reloading cannot revive a completed stale checkpoint');
    const beforeNew = await snapshot();
    check(beforeNew[PROFILE] === firstSettled[PROFILE] && beforeNew[CAREER] === firstSettled[CAREER] && beforeNew[NIGHTBOOK] === firstSettled[NIGHTBOOK] && beforeNew[METRICS] === firstSettled[METRICS], 'menu reload does not duplicate postage, career, trail or measurements while an old checkpoint exists');
    await app.locator('#start-button').tap();
    const secondId = (await state()).adventure.id;
    check(secondId !== firstId, 'starting again replaces the stale checkpoint with a new session identity');
    await app.locator('#pause-button').tap();
    const secondValid = await snapshot();
    check(JSON.parse(secondValid[SAVE]).state.adventure.id === secondId && secondValid[PROFILE] === firstSettled[PROFILE] && secondValid[CAREER] === firstSettled[CAREER], 'a fresh paused run replaces only its checkpoint and pays no duplicate completed-run reward');
    checks.push('stale completed checkpoint stays hidden across reload and new play receives a different identity');

    // Keep the old valid checkpoint intact while constructing an intentionally
    // impossible summary in memory. patchExpedition calls checkpoint, so block
    // only SAVE setItem until the malformed run has been rejected.
    await app.evaluate(() => {
      window.__settlementEdge.failWriteSave = true;
      window.__starfall.setStats({ kills: 0, comboBest: 0 });
      window.__starfall.patchExpedition({ eliteKills: 2 });
    });
    check(JSON.stringify(await snapshot()) === JSON.stringify(secondValid), 'injecting the invalid in-memory fixture cannot overwrite the valid continue checkpoint');
    await app.evaluate(() => window.__starfall.finish(false));
    await app.locator('#result-save-retry').waitFor({ state: 'visible' });
    check((await app.locator('#result-earnings').innerText()).includes('生涯记录未能保存'), 'invalid career summary is explicitly reported instead of silently settling postage alone');
    check(JSON.stringify(await snapshot()) === JSON.stringify(secondValid) && !(await state()).rewardClaimed, 'invalid summary rejection preserves all six keys and leaves its reward unclaimed');
    await assertDisabled('invalid summary');
    await app.locator('#result-save-retry').tap();
    check(JSON.stringify(await snapshot()) === JSON.stringify(secondValid), 'retrying an unchanged invalid summary still cannot mutate saves or awards');
    await capture('invalid-summary');

    await app.evaluate(() => { window.__starfall.setStats({ kills: 2, comboBest: 0 }); window.__settlementEdge.failWriteSave = false; });
    const corrected = await state(), beforeSecondProfile = JSON.parse(secondValid[PROFILE]);
    await app.locator('#result-save-retry').tap();
    await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    const secondSettled = await snapshot(), secondProfile = JSON.parse(secondSettled[PROFILE]), secondCareer = JSON.parse(secondSettled[CAREER]);
    check(secondSettled[SAVE] === null && secondProfile.lastSettledRunId === secondId, 'correcting the in-memory summary makes the transaction commit with the new receipt');
    check(secondProfile.stamps === beforeSecondProfile.stamps + lossReward(corrected) && secondProfile.runs === beforeSecondProfile.runs + 1, 'corrected retry credits precisely one reward');
    check(secondCareer.runs === 2 && secondCareer.history.length === 2 && secondCareer.recordedRunIds.length === 2 && secondCareer.history[0].id === secondId && secondCareer.history[0].kills === 2 && secondCareer.history[0].eliteKills === 2, 'only the corrected summary enters the two-session career history');
    check(JSON.parse(secondSettled[METRICS]).sessions === 2 && JSON.parse(secondSettled[METRICS]).losses === 2, 'only the two successful settlements enter the local measurements');
    await app.evaluate(() => window.__starfall.finish(false));
    check(JSON.stringify(await snapshot()) === JSON.stringify(secondSettled), 'a duplicate completion after correction still cannot add postage, score or career records');
    await capture('corrected-retry');
    const attempts = await app.evaluate(() => window.__settlementEdge.attempts);
    check(!attempts.some(attempt => attempt.operation === 'blocked-set-save'), 'invalid checkpoint validation rejects the fixture before attempting a storage write');
    check(errors.length === 0, `no uncaught settlement edge exceptions: ${errors.join('; ')}`);
    checks.push('invalid summary preserves the original save, blocks exits and records once after safe correction');
    return { passed: true, checks, screenshots, identities: [firstId, secondId], verification: 'isolated localhost settlement failure fixtures; no natural battle completion is claimed' };
  } catch (error) {
    if (!app.isClosed()) await capture('failure').catch(() => {});
    throw error;
  } finally { await context.close(); }
}
