async (page) => {
  const baseURL = 'http://127.0.0.1:4180/';
  const results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  for (const viewport of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
    const size = `${viewport.width}x${viewport.height}`;
    const context = await page.context().browser().newContext({ viewport, hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', acceptDownloads: true });
    const errors = [];
    const checks = [];
    const screenshots = [];
    let app;
    const openPage = async () => {
      app = await context.newPage();
      app.on('pageerror', error => errors.push(error.message));
      app.on('dialog', dialog => dialog.accept());
      await app.goto(baseURL);
      await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
    };
    const state = () => app.evaluate(() => window.__starfall.state());
    const keys = () => app.evaluate(() => Object.fromEntries(['starfall-courier-run-v1', 'starfall-courier-best-v1', 'starfall-courier-progression-v1', 'starfall-courier-career-v1'].map(key => [key, localStorage.getItem(key)])));
    const capture = async name => {
      const path = `./docs/star-tide-${size}-${name}.png`;
      await app.screenshot({ path, scale: 'css' });
      screenshots.push(path);
      check(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${size}: no horizontal overflow in ${name}`);
    };
    const upload = raw => app.locator('#backup-import').setInputFiles({ name: 'starfall-backup.json', mimeType: 'application/json', buffer: Buffer.from(raw, 'utf8') });
    const deliver = async index => {
      await app.evaluate(index => {
        const run = window.__starfall.state();
        const beacon = run.beacons[index];
        window.__starfall.clearEnemies();
        window.__starfall.give(window.__starfall.cargoRequired(), 0);
        window.__starfall.teleport(beacon.x, beacon.y);
      }, index);
      await app.locator('#relic-screen').waitFor({ state: 'visible' });
      check((await state()).beacons[index].lit, `${size}: delivery ${index + 1} lights its tower`);
      check(await app.locator('[data-relic]').count() === 3, `${size}: lighthouse presents three relics`);
    };
    const frozen = async label => {
      const before = await state();
      await app.waitForTimeout(160);
      const after = await state();
      check(after.elapsed === before.elapsed && after.player.hp === before.player.hp, `${size}: ${label} freezes time and damage`);
    };
    try {
      await context.addInitScript(() => {
        const key = 'starfall-courier-progression-v1';
        if (!localStorage.getItem(key)) {
          localStorage.setItem(key, JSON.stringify({ version: 1, stamps: 18, runs: 3, upgrades: { lamp: 1, courier: 0, firefly: 0 } }));
          localStorage.setItem('starfall-courier-best-v1', '120');
        }
      });
      await openPage();
      await app.locator('#loadout-open').tap();
      check(await app.locator('[data-lantern]').count() === 3 && await app.locator('[data-route]').count() === 2, `${size}: all lanterns and routes are available`);
      await app.locator('[data-lantern="storm"]').tap();
      await app.locator('[data-route="eclipse"]').tap();
      check(await app.locator('[data-lantern="storm"]').getAttribute('aria-pressed') === 'true', `${size}: selected lantern is announced`);
      check(await app.locator('[data-route="eclipse"]').getAttribute('aria-pressed') === 'true', `${size}: selected route is announced`);
      await capture('loadout');
      await app.locator('#loadout-done').tap();
      await app.locator('#settings-open').tap();
      await app.locator('#sound-toggle').tap();
      check(await app.locator('#sound-toggle').getAttribute('aria-pressed') === 'false', `${size}: sound can be muted`);
      await app.locator('#audio-volume').evaluate(input => { input.value = '41'; input.dispatchEvent(new Event('input', { bubbles: true })); });
      await app.locator('#ambience-toggle').tap();
      await app.locator('#dialog-close').tap();
      await app.reload();
      await app.waitForFunction(() => document.querySelector('#pwa-status')?.textContent.includes('离线就绪'));
      check((await app.locator('#loadout-label').innerText()).includes('雷光灯') && (await app.locator('#loadout-label').innerText()).includes('月蚀小径'), `${size}: loadout survives reload`);
      await app.locator('#settings-open').tap();
      check(await app.locator('#sound-toggle').getAttribute('aria-pressed') === 'false', `${size}: sound preference survives reload`);
      check(await app.locator('#audio-volume').inputValue() === '41' && await app.locator('#ambience-toggle').getAttribute('aria-pressed') === 'false', `${size}: volume and ambience preferences survive reload independently`);
      checks.push('lantern, route and sound preference persistence');

      const original = await keys();
      const downloading = app.waitForEvent('download');
      await app.locator('#backup-export').tap();
      const download = await downloading;
      check(download.suggestedFilename().endsWith('.json'), `${size}: backup is a downloadable JSON file`);
      const exportedRaw = await app.locator('#backup-text').inputValue();
      const exported = JSON.parse(exportedRaw);
      check(exported.schema === 'starfall-courier-backup' && exported.version === 2 && JSON.stringify(exported.values) === JSON.stringify(original), `${size}: exported backup preserves all four game keys`);
      const corrupt = structuredClone(exported);
      corrupt.values['starfall-courier-progression-v1'] = '{"version":1,"stamps":0}';
      await upload(JSON.stringify(corrupt));
      await app.waitForFunction(() => document.querySelector('#backup-message')?.textContent.includes('校验失败'));
      check(JSON.stringify(await keys()) === JSON.stringify(original), `${size}: invalid import preserves every existing key`);
      await app.locator('#dialog-close').tap();
      await app.locator('#workshop-open').tap();
      await app.locator('[data-buy="courier"]').tap();
      check(JSON.stringify(await keys()) !== JSON.stringify(original), `${size}: purchase changes the progress before restore`);
      await app.locator('#dialog-close').tap();
      await app.locator('#settings-open').tap();
      await upload(exportedRaw);
      await app.waitForFunction(() => document.querySelector('#backup-message')?.textContent.includes('已导入'));
      check(JSON.stringify(await keys()) === JSON.stringify(original), `${size}: valid backup restores stamps, workshop and best score`);
      check(await app.locator('#sound-toggle').getAttribute('aria-pressed') === 'false', `${size}: backup restore preserves the sound setting`);
      await capture('settings');
      await app.locator('#dialog-close').tap();
      await app.locator('#journal-open').tap();
      check(await app.locator('.awakening-row').count() === 3, `${size}: guide lists all three awakening conditions`);
      await capture('guide');
      await app.locator('#dialog-close').tap();
      checks.push('backup download, invalid import protection and valid restore');

      await app.locator('#start-button').tap();
      const initial = await state();
      check(initial.expedition.lantern === 'storm' && initial.expedition.route === 'eclipse' && initial.player.chain === 1 && initial.upgrades.chain === 1, `${size}: selected lantern and route change the run`);
      check(initial.player.damage > 13 * .85 && initial.player.maxHp === 6, `${size}: restored workshop lamp applies and restored courier purchase is absent`);
      const client = await context.newCDPSession(app);
      const origin = { x: 80, y: Math.round(viewport.height * .64), id: 1 };
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [origin] });
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...origin, x: origin.x + 60 }] });
      try {
        await app.waitForFunction(initialX => window.__starfall.state().player.x > initialX + 12, initial.player.x, { timeout: 3000 });
      } catch (error) {
        const diagnostic = await app.evaluate(() => ({ input: window.__starfall.input(), mode: window.__starfall.mode(), fps: window.__starfall.game().fps, player: window.__starfall.state().player }));
        throw new Error(`${size}: touch movement did not reach 12px: ${JSON.stringify(diagnostic)}; ${String(error)}`);
      } finally {
        await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      }
      check((await state()).player.x > initial.player.x + 12, `${size}: real touch drag moves the courier`);
      await client.detach();
      await app.locator('#dash-button').tap();
      await app.waitForFunction(() => window.__starfall.state().player.dashCooldown > 0);
      await app.locator('#pause-button').tap();
      await frozen('pause');
      await app.locator('#continue-button').tap();
      checks.push('real mobile movement, dash and pause');

      await app.evaluate(() => window.__starfall.offerUpgradeCards({ id: 'power', rarity: 'common' }, { id: 'orbit', rarity: 'uncommon' }, { id: 'pierce', rarity: 'rare' }));
      await frozen('upgrade choices');
      for (const remaining of [1, 0]) {
        await app.locator('#reroll-button').tap();
        check((await state()).expedition.rerolls === remaining, `${size}: reroll spends exactly one use`);
        check(await app.locator('[data-upgrade]').count() === 3, `${size}: reroll maintains three available choices`);
      }
      check(await app.locator('#reroll-button').isDisabled(), `${size}: third reroll is disabled`);
      await capture('upgrades');
      await app.evaluate(() => window.__starfall.offerUpgradeCards({ id: 'pierce', rarity: 'uncommon' }, { id: 'orbit', rarity: 'common' }, { id: 'power', rarity: 'common' }));
      check((await app.locator('[data-upgrade="pierce"] .rarity-badge').innerText()) === '优良 · 0→2', `${size}: preview states the actual rank gain`);
      check((await app.locator('[data-upgrade="pierce"] .gift-description').innerText()).includes('→'), `${size}: preview shows the current and resulting effect`);
      await app.locator('[data-upgrade="pierce"]').tap();
      await app.evaluate(() => window.__starfall.offerUpgrade('chain', 'common'));
      check((await app.locator('[data-upgrade="chain"] .rarity-badge').innerText()) === '普通 · 1→2', `${size}: starter skill rank is included in the preview`);
      await app.locator('[data-upgrade="chain"]').tap();
      check((await state()).expedition.awakenings.includes('storm'), `${size}: matching skills automatically awaken storm`);
      check((await app.locator('#awakening-strip').innerText()).includes('雷光织网'), `${size}: awakening is visible in the HUD`);
      await capture('awakening');
      checks.push('two rerolls, capped rank previews and automatic awakening');

      await deliver(0);
      await frozen('relic choices');
      const firstRelic = await app.locator('[data-relic]').first().getAttribute('data-relic');
      await capture('relic');
      await app.locator('[data-relic]').first().tap();
      check((await state()).expedition.relics.includes(firstRelic), `${size}: selected relic applies once`);
      await deliver(1);
      const pendingRelics = (await state()).expedition.relicChoices;
      check(!pendingRelics.includes(firstRelic), `${size}: acquired relics are not offered again`);
      await context.setOffline(true);
      await app.close();
      await openPage();
      await app.locator('#resume-button').tap();
      await app.locator('#relic-screen').waitFor({ state: 'visible' });
      check(JSON.stringify((await state()).expedition.relicChoices) === JSON.stringify(pendingRelics), `${size}: close and offline reopen preserve a pending relic choice`);
      check((await state()).expedition.awakenings.includes('storm') && (await state()).expedition.rerolls === 0, `${size}: offline reopen preserves awakening and reroll count`);
      await capture('offline-relic');
      await app.locator('[data-relic]').first().tap();
      check((await state()).expedition.relics.length === 2, `${size}: restored relic choice grants one additional relic`);
      await app.evaluate(() => window.__starfall.offerUpgradeCards({ id: 'power', rarity: 'rare' }, { id: 'orbit', rarity: 'common' }, { id: 'heal', rarity: 'uncommon' }));
      const pendingUpgrades = await state();
      await app.close();
      await openPage();
      await app.locator('#resume-button').tap();
      await app.locator('#upgrade-screen').waitFor({ state: 'visible' });
      const restored = await state();
      check(JSON.stringify(restored.choices) === JSON.stringify(pendingUpgrades.choices) && JSON.stringify(restored.choiceRarities) === JSON.stringify(pendingUpgrades.choiceRarities), `${size}: offline reopen preserves upgrade cards and rarities`);
      await frozen('restored upgrade choices');
      await app.locator('[data-upgrade="power"]').tap();
      checks.push('distinct relics and offline close/reopen with both pending choice types');

      await app.locator('#pause-button').tap();
      await app.locator('#build-open').tap();
      check((await app.locator('#info-content').innerText()).includes('雷光织网') && await app.locator('.awakening-row.awakened').count() >= 1, `${size}: pause guide displays the active awakening`);
      check((await app.locator('#info-content').innerText()).includes('穿星笔锋'), `${size}: full build includes learned skill ranks`);
      await frozen('build guide');
      await capture('build');
      await app.locator('#dialog-close').tap();
      await app.locator('#continue-button').tap();
      await app.setViewportSize({ width: viewport.height, height: viewport.width });
      await app.locator('#landscape-note').waitFor({ state: 'visible' });
      await frozen('landscape recovery prompt');
      await capture('landscape');
      await app.setViewportSize(viewport);
      await app.locator('#landscape-note').waitFor({ state: 'hidden' });
      await app.locator('#continue-button').tap();
      checks.push('complete pause build and recoverable landscape pause');

      await app.evaluate(() => { window.__starfall.setStats({ kills: Math.max(2, window.__starfall.state().kills) }); window.__starfall.patchExpedition({ eliteKills: 2 }); });
      const finalRun = await state();
      const baseReward = 2 + Math.floor(finalRun.kills / 10) + finalRun.beacons.filter(beacon => beacon.lit).length * 2 + (finalRun.bossDefeated ? 4 : 0) + 3 + finalRun.expedition.eliteKills;
      const reward = Math.ceil(baseReward * 1.35);
      await app.evaluate(() => window.__starfall.finish(true));
      await app.locator('#result-screen').waitFor({ state: 'visible' });
      check((await app.locator('#result-earnings').innerText()).includes(`+ ${reward}`), `${size}: elite rewards receive the eclipse multiplier`);
      const profile = await app.evaluate(() => JSON.parse(localStorage.getItem('starfall-courier-progression-v1')));
      check(profile.stamps === 18 + reward && profile.upgrades.lamp === 1 && profile.upgrades.courier === 0, `${size}: settlement preserves old workshop growth and adds the correct postage`);
      await capture('result');
      check(errors.length === 0, `${size}: clean JavaScript runtime: ${errors.join('; ')}`);
      checks.push('elite and eclipse reward settlement, saved workshop and clean runtime');
      results.push({ viewport, checks, screenshots });
    } catch (error) {
      if (app && !app.isClosed()) await capture('failure').catch(() => {});
      throw error;
    } finally {
      await context.setOffline(false);
      await context.close();
    }
  }
  return { passed: true, results };
}
