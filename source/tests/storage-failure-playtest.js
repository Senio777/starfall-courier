async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-CN', acceptDownloads: true });
  const app = await context.newPage();
  const errors = [];
  const checks = [];
  const screenshots = [];
  const SAVE = 'starfall-courier-run-v1', PROFILE = 'starfall-courier-progression-v1';
  const NIGHTBOOK = 'starfall-courier-nightbook-v1', METRICS = 'starfall-courier-metrics-v1';
  const gameKeys = [SAVE, PROFILE, 'starfall-courier-best-v1', 'starfall-courier-career-v1', NIGHTBOOK, METRICS];
  app.on('pageerror', error => errors.push(error.message));
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const state = () => app.evaluate(() => window.__starfall.state());
  const stored = key => app.evaluate(key => localStorage.getItem(key), key);
  const snapshot = () => app.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), gameKeys);
  const block = keys => app.evaluate(keys => window.__storageFailure.block(keys), keys);
  const capture = async name => {
    const path = `./docs/star-tide-storage-${name}.png`;
    await app.screenshot({ path, scale: 'css' });
    screenshots.push(path);
  };
  try {
    await context.addInitScript(() => {
      const preferenceKey = 'starfall-courier-preferences-v1';
      localStorage.setItem(preferenceKey, JSON.stringify({ ...JSON.parse(localStorage.getItem(preferenceKey) || '{}'), tutorialFinished: true }));
      const profileKey = 'starfall-courier-progression-v1';
      if (!localStorage.getItem(profileKey)) {
        localStorage.setItem(profileKey, JSON.stringify({ version: 1, stamps: 9, runs: 2, upgrades: { lamp: 2, courier: 1, firefly: 0 } }));
        localStorage.setItem('starfall-courier-best-v1', '80');
      }
      const originalSetItem = Storage.prototype.setItem;
      const blocked = new Set();
      const attempts = [];
      window.__storageFailure = {
        block(keys) { blocked.clear(); keys.forEach(key => blocked.add(key)); },
        attempts
      };
      Storage.prototype.setItem = function (key, value) {
        if (this === localStorage && blocked.has(key)) {
          attempts.push({ key, value });
          throw new DOMException('Simulated full device storage', 'QuotaExceededError');
        }
        return originalSetItem.call(this, key, value);
      };
    });
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    const originalProfile = await stored(PROFILE);
    await app.locator('#start-button').tap();
    await app.locator('#pause-button').tap();
    const oldCheckpoint = await stored(SAVE);
    const oldNightbook = await stored(NIGHTBOOK);
    const oldMetrics = await stored(METRICS);
    check(JSON.parse(oldCheckpoint).state.cargo === 0, 'a valid initial checkpoint exists before storage is blocked');
    await block([SAVE]);
    await app.evaluate(() => window.__starfall.give(7, 0));
    const inMemory = await state();
    await app.locator('#back-menu').tap();
    check(await app.locator('#pause-screen').isVisible() && await app.locator('#menu').isHidden(), 'failed save stays on the paused run');
    check(await app.evaluate(() => window.__starfall.mode()) === 'pause', 'failed save cannot switch the game into menu mode');
    check((await app.locator('#toast').innerText()).includes('未保存'), 'failed save tells the player that progress is not saved');
    check(await stored(SAVE) === oldCheckpoint && await stored(PROFILE) === originalProfile && await stored(NIGHTBOOK) === oldNightbook && await stored(METRICS) === oldMetrics, 'failed save preserves the previous checkpoint, workshop, paired trail and measurements');
    await capture('pause-failed');
    checks.push('failed save stays paused and preserves existing data');

    await app.locator('#pause-settings').tap();
    const downloading = app.waitForEvent('download');
    await app.locator('#backup-export').tap();
    const download = await downloading;
    check(download.suggestedFilename().endsWith('.json'), 'paused run can still download a backup while local writes fail');
    const backup = JSON.parse(await app.locator('#backup-text').inputValue());
    check(backup.version === 4 && Object.keys(backup.values).length === 6, 'emergency export contains the complete version-four six-key backup');
    const exportedRun = JSON.parse(backup.values[SAVE]).state;
    check(exportedRun.cargo === 7 && exportedRun.seed === inMemory.seed && exportedRun.elapsed === inMemory.elapsed, 'backup exports the latest in-memory run rather than the stale checkpoint');
    check(backup.values[PROFILE] === originalProfile && await stored(SAVE) === oldCheckpoint, 'export preserves workshop data and does not require a successful local write');
    check(JSON.parse(backup.values[NIGHTBOOK]).currentTrail.runId === exportedRun.adventure.id, 'emergency export keeps the in-memory trail paired with its current run');
    check(JSON.parse(backup.values[METRICS]).current.runId === exportedRun.adventure.id, 'emergency export includes the latest matching metrics session');
    await capture('memory-backup');
    await app.locator('#dialog-close').tap();
    await block([]);
    await app.locator('#back-menu').tap();
    await app.locator('#menu').waitFor({ state: 'visible' });
    check(JSON.parse(await stored(SAVE)).state.cargo === 7, 'restored storage saves the latest paused progress');
    checks.push('paused backup exports current memory and normal saving recovers');

    await app.locator('#resume-button').tap();
    await app.locator('#pause-button').tap();
    const preservedCheckpoint = await stored(SAVE);
    const beforeFinish = await state();
    const beforeSettlement = await snapshot();
    const baseReward = 2 + Math.floor(beforeFinish.kills / 10) + beforeFinish.beacons.filter(beacon => beacon.lit).length * 2 + (beforeFinish.bossDefeated ? 4 : 0) + beforeFinish.expedition.eliteKills;
    const reward = beforeFinish.expedition.route === 'eclipse' ? Math.ceil(baseReward * 1.35) : baseReward;
    await block([NIGHTBOOK]);
    await app.evaluate(() => window.__starfall.finish(false));
    await app.locator('#result-save-retry').waitFor({ state: 'visible' });
    check(JSON.stringify(await snapshot()) === JSON.stringify(beforeSettlement), 'failure on the fifth nightbook write restores all six keys, including the deleted continue checkpoint');
    check(!(await state()).rewardClaimed, 'failed nightbook save cannot consume the pending reward');
    await block([METRICS]);
    await app.locator('#result-save-retry').tap();
    check(JSON.stringify(await snapshot()) === JSON.stringify(beforeSettlement), 'failure on the sixth metrics key rolls back all six records');
    check(!(await state()).rewardClaimed, 'failed measurement save leaves terminal measurements and reward available for retry');
    await block([PROFILE]);
    await app.locator('#result-save-retry').tap();
    check((await app.locator('#result-earnings').innerText()).includes('奖励尚未到账'), 'failed settlement explicitly says that the reward was not banked');
    check(await stored(PROFILE) === originalProfile && await stored(SAVE) === preservedCheckpoint, 'failed settlement retains both the old workshop and continue checkpoint');
    check(!(await state()).rewardClaimed, 'failed settlement leaves the reward available for retry');
    for (const id of ['replay-button', 'result-menu', 'result-workshop']) check(await app.locator(`#${id}`).isDisabled(), `failed settlement disables ${id}`);
    await app.locator('#result-save-retry').tap();
    check(await stored(PROFILE) === originalProfile && await stored(SAVE) === preservedCheckpoint && !(await state()).rewardClaimed, 'another blocked retry does not consume the reward or change old progress');
    await capture('result-failed');
    checks.push('failed settlement preserves the checkpoint, offers retry and blocks exits');

    await block([]);
    await app.locator('#result-save-retry').tap();
    await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    const afterRetry = JSON.parse(await stored(PROFILE));
    const beforeProfile = JSON.parse(originalProfile);
    check(afterRetry.stamps === beforeProfile.stamps + reward && afterRetry.runs === beforeProfile.runs + 1, 'successful retry banks exactly one reward and one completed run');
    check(JSON.stringify(afterRetry.upgrades) === JSON.stringify(beforeProfile.upgrades), 'successful retry preserves permanent upgrade ranks');
    check(await stored(SAVE) === null && (await state()).rewardClaimed, 'successful retry clears the old checkpoint after the reward is banked');
    check(JSON.parse(await stored(NIGHTBOOK)).lastTrail.runId === beforeFinish.adventure.id, 'successful retry records the completed trail in the same transaction');
    const measurements = JSON.parse(await stored(METRICS));
    check(measurements.sessions === 1 && measurements.losses === 1 && measurements.completedIds.includes(beforeFinish.adventure.id), 'retry commits exactly one measured failure with the same identity');
    check(await app.locator('#result-save-retry').count() === 0, 'successful retry removes the retry action');
    for (const id of ['replay-button', 'result-menu', 'result-workshop']) check(await app.locator(`#${id}`).isEnabled(), `successful retry enables ${id}`);
    await capture('retry-success');
    await app.locator('#result-menu').tap();
    await app.reload();
    await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    check(JSON.stringify(JSON.parse(await stored(PROFILE))) === JSON.stringify(afterRetry), 'reopening does not award the completed run a second time');
    check(await app.locator('#resume-button').isHidden(), 'completed settlement does not leave a duplicate continue run');
    check(errors.length === 0, `no uncaught storage exceptions: ${errors.join('; ')}`);
    checks.push('restored storage banks once, unlocks exits and survives reload');
    return { passed: true, checks, screenshots };
  } catch (error) {
    if (!app.isClosed()) await capture('failure').catch(() => {});
    throw error;
  } finally { await context.close(); }
}
