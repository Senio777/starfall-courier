async (page) => {
  // UI and persistence regression: localhost diagnostics supply experience, move the
  // courier, and end the run. This does not claim natural combat or boss victory.
  const baseURL = 'http://127.0.0.1:4180/';
  const SAVE = 'starfall-courier-run-v1', BEST = 'starfall-courier-best-v1';
  const PROFILE = 'starfall-courier-progression-v1', CAREER = 'starfall-courier-career-v1';
  const NIGHTBOOK = 'starfall-courier-nightbook-v1', METRICS = 'starfall-courier-metrics-v1';
  const gameKeys = [SAVE, BEST, PROFILE, CAREER, NIGHTBOOK, METRICS];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const results = [];
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
    const size = `${viewport.width}x${viewport.height}`;
    const context = await page.context().browser().newContext({ viewport, hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', acceptDownloads: true });
    let app;
    const errors = [], checks = [], screenshots = [];
    const open = async () => {
      app = await context.newPage();
      app.on('pageerror', error => errors.push(error.message));
      app.on('dialog', dialog => dialog.accept());
      await app.goto(baseURL);
      await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    };
    const state = () => app.evaluate(() => window.__starfall.state());
    const snapshot = () => app.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), gameKeys);
    const freeze = async label => {
      const before = await state();
      await app.waitForTimeout(180);
      const after = await state();
      check(after.elapsed === before.elapsed && after.player.hp === before.player.hp && after.player.fire === before.player.fire && after.nextSpawn === before.nextSpawn,
        `${size}: ${label} freezes time, health, attacks and spawning`);
    };
    const capture = async label => {
      check(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size}: ${label} has no horizontal overflow`);
      const path = `./docs/star-map-${size}-${label}.png`;
      await app.screenshot({ path, scale: 'css' }); screenshots.push(path);
    };
    const guidedOffer = async label => {
      const run = await state();
      check(run.choices.length === 3, `${size}: ${label} keeps three upgrade options`);
      const eligible = ['chain', 'pierce'].filter(id => (run.upgrades[id] ?? 0) < 2);
      const offered = run.choices.filter(id => eligible.includes(id));
      check(offered.length > 0, `${size}: ${label} includes a missing storm pairing skill`);
      check(await app.locator('[data-upgrade].guided').count() > 0, `${size}: ${label} marks the guided skill visibly`);
      for (const id of offered) check(await app.locator(`[data-upgrade="${id}"]`).evaluate(element => element.classList.contains('guided')), `${size}: ${id} is tagged as a guided offer`);
      return offered[0];
    };
    const visit = async index => {
      await app.evaluate(index => {
        const site = window.__starfall.state().adventure.sites[index];
        window.__starfall.clearEnemies(); window.__starfall.teleport(site.x, site.y);
      }, index);
      try { await app.locator('#encounter-screen').waitFor({ state: 'visible' }); }
      catch (error) {
        const detail = await app.evaluate(() => ({ mode: window.__starfall.mode(), state: window.__starfall.state(), visual: window.__starfall.visual() }));
        await app.screenshot({ path: `./docs/echo-v06-encounter-failure-${viewport.width}.png`, scale: 'css' });
        throw new Error(`${error.message}; site=${index}; detail=${JSON.stringify(detail)}`);
      }
      const pending = await state();
      check(pending.adventure.pendingSite === pending.adventure.sites[index].id, `${size}: site ${index + 1} becomes the pending encounter`);
      check(await app.locator('[data-boon]').count() === (index === 1 ? 4 : 3), `${size}: observatory adds its explicit optional risky parcel`);
      await freeze(`encounter ${index + 1}`);
      return pending;
    };
    try {
      await context.addInitScript(() => {
        const preferenceKey = 'starfall-courier-preferences-v1';
        localStorage.setItem(preferenceKey, JSON.stringify({ ...JSON.parse(localStorage.getItem(preferenceKey) || '{}'), tutorialFinished: true }));
        const key = 'starfall-courier-progression-v1';
        if (!localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify({ version: 1, stamps: 23, runs: 3, upgrades: { lamp: 1, courier: 1, firefly: 0 } }));
          localStorage.setItem('starfall-courier-best-v1', '120');
        }
        const original = Storage.prototype.setItem;
        window.__careerExpeditionFailure = { enabled: false, attempts: [] };
        Storage.prototype.setItem = function (storageKey, value) {
          if (this === localStorage && storageKey === 'starfall-courier-career-v1' && window.__careerExpeditionFailure.enabled) {
            window.__careerExpeditionFailure.attempts.push(storageKey);
            throw new DOMException('Simulated career write failure', 'QuotaExceededError');
          }
          return original.call(this, storageKey, value);
        };
      });
      await open();
      const originalProfile = JSON.parse((await snapshot())[PROFILE]);
      if (!await app.locator('#career-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#career-open').tap();
      check(await app.locator('.achievement').count() === 8 && await app.locator('.achievement.unlocked').count() === 0, `${size}: a new career exposes eight clear goals without inventing past achievements`);
      check(await app.locator('.history-row').count() === 0, `${size}: a fresh career has no fabricated old journey records`);
      await app.locator('#dialog-close').tap();

      await app.locator('#loadout-open').tap();
      check(await app.locator('[data-focus]').count() === 4, `${size}: loadout offers free play and all three guided builds`);
      await app.locator('[data-lantern="ember"]').tap();
      const route = viewport.width === 320 ? 'eclipse' : 'meadow';
      await app.locator(`[data-route="${route}"]`).tap();
      await app.locator('[data-focus="storm"]').tap();
      check(await app.locator('[data-focus="storm"]').getAttribute('aria-pressed') === 'true', `${size}: selected storm focus is announced`);
      await capture('loadout');
      await app.locator('#loadout-done').tap();
      await app.locator('#start-button').tap();
      const initial = await state(), runId = initial.adventure.id;
      check(initial.adventure.focus === 'storm' && initial.expedition.route === route, `${size}: chosen build focus and route reach the new run`);
      check(initial.adventure.sites.length === 2 && runId.length >= 8, `${size}: run has two optional sites and a stable session identity`);
      check(await app.locator('#pocket-map').isVisible() && await app.locator('#map-sites path').count() === 2, `${size}: corner star map shows the two encounter sites`);
      await app.evaluate(() => { const run = window.__starfall.state(); window.__starfall.give(0, run.nextXp); });
      await app.locator('#upgrade-screen').waitFor({ state: 'visible' });
      await guidedOffer('natural level-up');
      await freeze('guided upgrade selection');
      await app.locator('#reroll-button').tap();
      const first = await guidedOffer('reroll');
      await capture('guided-upgrades');
      await app.locator(`[data-upgrade="${first}"]`).tap();
      for (const skill of ['chain', 'pierce']) {
        if (((await state()).upgrades[skill] ?? 0) >= 2) continue;
        await app.evaluate(skill => window.__starfall.offerUpgrade(skill, 'uncommon'), skill);
        await app.locator(`[data-upgrade="${skill}"]`).tap();
      }
      check((await state()).expedition.awakenings.includes('storm'), `${size}: the guided pairing can become a storm awakening`);
      check((await app.locator('#awakening-strip').innerText()).includes('雷光织网'), `${size}: the active awakening is shown`);
      checks.push('loadout focus, natural guaranteed offer, guided reroll, awakening and corner map');

      const spring = await visit(0);
      check(spring.adventure.boonChoices.includes('tea') && spring.adventure.boonChoices.includes('lesson') && spring.adventure.boonChoices.includes('supply'), `${size}: spring offers its advertised choices`);
      await capture('spring');
      await app.locator('[data-boon="tea"]').tap();
      let run = await state();
      check(run.adventure.sites[0].claimed && run.adventure.pendingSite === null && run.adventure.boonChoices.length === 0, `${size}: selecting a boon resolves its site`);
      check(run.player.maxHp === spring.player.maxHp + 1 && run.player.hp === Math.min(spring.player.maxHp + 1, spring.player.hp + 3), `${size}: tea applies its exact advertised healing once`);
      check(JSON.stringify(run.adventure.boons) === JSON.stringify(['tea']), `${size}: the chosen tea is recorded once`);
      await app.waitForTimeout(800);
      check((await state()).adventure.boons.length === 1 && await app.locator('#encounter-screen').isHidden(), `${size}: remaining at a claimed spring cannot repeatedly grant its boon`);

      const observatory = await visit(1);
      check(observatory.adventure.boonChoices.includes('reroll'), `${size}: observatory offers an extra reroll`);
      const savedChoices = [...observatory.adventure.boonChoices], pendingId = observatory.adventure.pendingSite;
      await capture('observatory');
      await context.setOffline(true);
      await app.close();
      await open();
      await app.locator('#resume-button').tap();
      await app.locator('#encounter-screen').waitFor({ state: 'visible' });
      const resumed = await state();
      check(resumed.adventure.id === runId && resumed.adventure.pendingSite === pendingId && JSON.stringify(resumed.adventure.boonChoices) === JSON.stringify(savedChoices), `${size}: offline cold-open preserves the encounter identity and exact pending choices`);
      check(resumed.adventure.sites[0].claimed && resumed.adventure.boons.length === 1 && resumed.expedition.awakenings.includes('storm'), `${size}: offline reopen preserves the chosen boon and awakened build`);
      await freeze('offline restored encounter');
      await capture('offline-encounter');
      await app.locator('#encounter-skip').tap();
      run = await state();
      check(run.adventure.sites[1].claimed && run.adventure.pendingSite === null && run.adventure.boonChoices.length === 0, `${size}: skip resolves the second site`);
      check(run.adventure.boons.length === 1 && run.expedition.rerolls === resumed.expedition.rerolls && run.player.maxHp === resumed.player.maxHp, `${size}: skipping adds no hidden boon or extra reroll`);
      await app.waitForTimeout(800);
      check(await app.locator('#encounter-screen').isHidden() && (await state()).adventure.boons.length === 1, `${size}: a skipped site does not reopen while the courier remains nearby`);
      checks.push('spring once-only healing, encounter pause, offline close/reopen and skip without rewards');

      // Deterministic UI navigation supplies cargo to exercise all three tower gift
      // transitions. Boss combat itself is covered by rules/balance verification.
      for (let index = 0; index < 3; index++) {
        await app.evaluate(index => {
          const beacon = window.__starfall.state().beacons[index];
          window.__starfall.clearEnemies(); window.__starfall.give(window.__starfall.cargoRequired(), 0); window.__starfall.teleport(beacon.x, beacon.y);
        }, index);
        await app.locator('#relic-screen').waitFor({ state: 'visible' });
        check((await state()).beacons[index].lit, `${size}: delivery ${index + 1} lights its tower`);
        await app.locator('[data-relic]').first().tap();
      }
      await app.locator('#pause-button').tap();
      const beforeFinish = await state(), beforeTransaction = await snapshot();
      check(beforeFinish.expedition.eliteKills <= beforeFinish.kills && beforeFinish.comboBest <= beforeFinish.kills, `${size}: result fixture retains valid natural kill and elite statistics`);
      const baseReward = 2 + Math.floor(beforeFinish.kills / 10) + beforeFinish.beacons.filter(beacon => beacon.lit).length * 2 + (beforeFinish.bossDefeated ? 4 : 0) + 3 + beforeFinish.expedition.eliteKills;
      const reward = route === 'eclipse' ? Math.ceil(baseReward * 1.35) : baseReward;
      await app.evaluate(() => { window.__careerExpeditionFailure.enabled = true; window.__starfall.finish(true); });
      await app.locator('#result-save-retry').waitFor({ state: 'visible' });
      check(JSON.stringify(await snapshot()) === JSON.stringify(beforeTransaction), `${size}: failed career write rolls back all six game keys, including the deleted checkpoint and nightbook`);
      for (const id of ['replay-button', 'result-menu', 'result-workshop']) check(await app.locator(`#${id}`).isDisabled(), `${size}: unfinished settlement disables ${id}`);
      await app.locator('#result-save-retry').tap();
      check(JSON.stringify(await snapshot()) === JSON.stringify(beforeTransaction), `${size}: another failed retry still preserves the previous transaction`);
      await capture('settlement-failed');
      await app.evaluate(() => { window.__careerExpeditionFailure.enabled = false; });
      await app.locator('#result-save-retry').tap();
      await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
      const settled = await snapshot(), profile = JSON.parse(settled[PROFILE]), career = JSON.parse(settled[CAREER]);
      check(settled[SAVE] === null && profile.lastSettledRunId === runId && Number(settled[BEST]) >= 120, `${size}: successful transaction clears the continue slot and stores the settlement receipt and best score`);
      check(profile.stamps === originalProfile.stamps + reward && profile.runs === originalProfile.runs + 1 && JSON.stringify(profile.upgrades) === JSON.stringify(originalProfile.upgrades), `${size}: retry credits postage exactly once while preserving workshop ranks`);
      check(career.runs === 1 && career.wins === 1 && career.history.length === 1 && career.history[0].id === runId && career.recordedRunIds.length === 1, `${size}: the career stores one history row and one permanent receipt`);
      check(career.history[0].focus === 'storm' && career.history[0].encounters === 1 && career.discoveries.awakenings.includes('storm'), `${size}: result history preserves the chosen build, encounter reward and discovery`);
      check(career.unlocked.includes('first_win') && career.unlocked.includes('first_beacon') && career.unlocked.includes('first_awakening'), `${size}: completed journey unlocks the three earned milestones`);
      const book = JSON.parse(settled[NIGHTBOOK]);
      const measurements = JSON.parse(settled[METRICS]);
      check(measurements.sessions === 1 && measurements.wins === 1 && measurements.totalBeacons === 3 && measurements.completedIds.includes(runId), `${size}: the same transaction records one measured win and three delivered towers`);
      check(Object.values(measurements.relics).reduce((sum, item) => sum + item.chosen, 0) === 3 && Object.values(measurements.relics).reduce((sum, item) => sum + item.passed, 0) === 6, `${size}: three real relic choices count three selections and six offered alternatives`);
      check(book.currentTrail === null && book.lastTrail.runId === runId && book.unlockedLetters.includes('ember'), `${size}: the same successful transaction stores the previous trail and earned complete letter`);
      check(await app.locator('#result-new-stars').isVisible() && (await app.locator('#result-new-stars').innerText()).includes('新成就'), `${size}: the result visibly calls out newly earned achievements`);
      await app.evaluate(() => window.__starfall.finish(true));
      check(JSON.stringify(await snapshot()) === JSON.stringify(settled), `${size}: replaying the same completion cannot duplicate postage, history, discoveries or receipts`);
      await capture('settlement-success');
      checks.push('six-key rollback, safe settlement retry, stable receipt, earned letter and duplicate completion protection');

      await app.locator('#result-menu').tap();
      if (!await app.locator('#career-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#career-open').tap();
      check(await app.locator('.achievement.unlocked').count() >= 3 && await app.locator('.history-row').count() === 1, `${size}: career UI shows unlocked milestones and the completed journey`);
      await app.locator('#career-title-select').selectOption('first_win');
      await app.waitForFunction(() => JSON.parse(localStorage.getItem('starfall-courier-career-v1')).title === 'first_win');
      await app.locator('.history-row summary').first().tap();
      check((await app.locator('.history-row').first().innerText()).includes('雷光织网'), `${size}: expanding history reveals the preserved build`);
      await capture('career');
      await app.locator('#dialog-close').tap();
      check((await app.locator('#career-title').innerText()).includes('星夜邮差'), `${size}: equipped cosmetic title appears on the home screen`);
      await app.reload();
      await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
      check((await app.locator('#career-title').innerText()).includes('星夜邮差') && await app.locator('#resume-button').isHidden(), `${size}: title survives offline reload and completed run cannot be continued again`);
      if (!await app.locator('#career-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#career-open').tap();
      check(await app.locator('#career-title-select').inputValue() === 'first_win' && await app.locator('.history-row').count() === 1, `${size}: title and single journey remain persistent after reopening`);
      await app.locator('#dialog-close').tap();
      if (!await app.locator('#settings-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#settings-open').tap();
      const downloading = app.waitForEvent('download');
      await app.locator('#backup-export').tap(); await downloading;
      const backup = JSON.parse(await app.locator('#backup-text').inputValue()), latest = await snapshot();
      check(backup.version === 4 && JSON.stringify(Object.keys(backup.values).sort()) === JSON.stringify([...gameKeys].sort()), `${size}: export uses a complete six-key version-four backup`);
      check(backup.values[CAREER] === latest[CAREER] && backup.values[PROFILE] === latest[PROFILE] && backup.values[SAVE] === null && backup.values[NIGHTBOOK] === latest[NIGHTBOOK] && backup.values[METRICS] === latest[METRICS], `${size}: backup contains the equipped title, career, workshop receipt, trail, letter collection and local statistics`);
      checks.push('achievement/title/history UI, offline title persistence and six-key version-four backup');
      check(errors.length === 0, `${size}: no uncaught browser exceptions: ${errors.join('; ')}`);
      results.push({ viewport, route, checks, screenshots, runId });
    } catch (error) {
      if (app && !app.isClosed()) await capture('failure').catch(() => {});
      throw error;
    } finally { await context.setOffline(false); await context.close(); }
  }
  return { passed: true, results, verification: 'UI and save regression with localhost diagnostics; not a natural combat completion test' };
}
