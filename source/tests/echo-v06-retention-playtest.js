async (page) => {
  const context = await page.context().browser().newContext({
    viewport: { width: 430, height: 932 }, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', acceptDownloads: true
  });
  const SAVE = 'starfall-courier-run-v1', NIGHTBOOK = 'starfall-courier-nightbook-v1';
  const checks = [], errors = [], fragments = [
    '你提着一盏小灯出门，夜路便有了方向。',
    '路上那些微小的光，都愿意陪你走一程。',
    '等最后一封信送到，整片夜空会记住你的名字。'
  ];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let app, client;
  const open = async () => {
    app = await context.newPage();
    app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status').textContent.includes('离线就绪'));
  };
  const state = () => app.evaluate(() => window.__starfall.state());
  const book = () => app.evaluate(() => window.__starfall.nightbook());
  const screenshot = name => app.screenshot({ path: `./docs/echo-v06-${name}.png`, scale: 'css' });
  const assertDucked = async stage => {
    await app.waitForFunction(stage => {
      const audio = window.__starfall.audio();
      return audio.ducked && audio.duckGain === .4 && audio.deliveryStage === stage
        && Math.abs(audio.masterGain - audio.volume * .4) < .03;
    }, stage);
  };
  try {
    await context.addInitScript(() => {
      const key = 'starfall-courier-preferences-v1';
      const previous = JSON.parse(localStorage.getItem(key) || '{}');
      localStorage.setItem(key, JSON.stringify({ ...previous, tutorialFinished: true, lantern: 'ember', route: 'meadow', focus: 'free' }));
      // This browser test verifies the real local PNG fallback, not native share UI.
      try { Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false }); } catch { /* Desktop Chromium already uses downloads. */ }
    });
    await open();
    check(await app.locator('#daily-open').getAttribute('aria-pressed') === 'false', 'a clean profile starts in the ordinary random journey mode');
    if (!await app.locator('#daily-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#daily-open').tap();
    check(await app.locator('#daily-open').getAttribute('aria-pressed') === 'true', 'daily chart is an explicit selected mode');
    const displayedDay = (await app.locator('#daily-label').innerText()).match(/\d{4}-\d{2}-\d{2}/)?.[0];
    check(displayedDay, 'daily mode displays its real calendar date');
    await app.locator('#start-button').tap();
    const first = await state();
    check((await book()).currentTrail.day === displayedDay, 'new daily journey records the displayed calendar date');
    client = await context.newCDPSession(app);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 100, y: 590, id: 1 }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 131, y: 590, id: 1 }] });
    await app.waitForFunction(() => window.__starfall.state().elapsed > 2);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await client.detach(); client = null;
    await app.locator('#pause-button').tap();
    const recorded = await book();
    check(recorded.currentTrail.runId === first.adventure.id && recorded.currentTrail.points.length >= 4 && recorded.currentTrail.points.length <= 451, 'real touch motion samples a bounded current trail');
    check(recorded.currentTrail.points.at(-1).x > recorded.currentTrail.points[0].x + 150, 'saved trail contains the actual rightward journey rather than a stationary placeholder');
    await app.evaluate(() => window.__starfall.finish(false));
    await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    const lost = await book();
    check(lost.currentTrail === null && lost.lastTrail.runId === first.adventure.id && lost.unlockedLetters.length === 0, 'a loss records last night without granting an unearned complete letter');
    await app.waitForFunction(() => window.__starfall.postcard().ready);
    await app.locator('#result-menu').tap();
    check((await app.evaluate(() => window.__starfall.postcard())).ready === false && await app.locator('#postcard-preview').getAttribute('src') === null, 'leaving a result releases the old postcard preview and result data');
    if (!await app.locator('#ghost-toggle').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#ghost-toggle').tap();
    check(await app.locator('#ghost-toggle').getAttribute('aria-pressed') === 'false', 'previous-route rendering has an explicit off switch');
    await app.locator('#start-button').tap();
    const second = await state();
    check(second.seed === first.seed && JSON.stringify(second.adventure.sites) === JSON.stringify(first.adventure.sites) && second.adventure.id !== first.adventure.id, 'replaying the same daily chart keeps seed and sites but uses a distinct settlement identity');
    await app.waitForFunction(() => !window.__starfall.visual().ghost.visible && window.__starfall.visual().ghost.points === 0);
    await app.locator('#pause-button').tap(); await app.locator('#back-menu').tap();
    if (!await app.locator('#ghost-toggle').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#ghost-toggle').tap();
    await app.locator('#resume-button').tap();
    await app.waitForFunction(() => window.__starfall.visual().ghost.visible);
    check((await book()).lastTrail.runId === first.adventure.id && (await book()).currentTrail.runId === second.adventure.id, 'new journey renders the prior route without replacing its current recording');
    await screenshot('ghost-daily');
    await app.locator('#pause-button').tap(); await app.locator('#back-menu').tap();
    await context.setOffline(true); await app.close(); await open();
    await app.locator('#resume-button').tap();
    check((await state()).adventure.id === second.adventure.id && (await state()).seed === first.seed && (await book()).currentTrail.runId === second.adventure.id && (await book()).currentTrail.day === displayedDay, 'offline cold-open restores the daily journey and matching current trail');
    checks.push('explicit daily chart, same-day reproducible seed/sites, independent IDs, real sampled trail, loss without letter, ghost off/on and offline resume');

    // Visit III, I, II to verify fragments follow the delivered tower, not index order.
    for (const [delivery, index] of [2, 0, 1].entries()) {
      await app.evaluate(index => {
        const run = window.__starfall.state(), beacon = run.beacons[index];
        window.__starfall.clearEnemies(); window.__starfall.give(window.__starfall.cargoRequired(), 0); window.__starfall.teleport(beacon.x, beacon.y);
      }, index);
      await app.locator('#relic-screen').waitFor({ state: 'visible' });
      check((await app.locator('#tower-fragment').innerText()).includes(fragments[index]), `delivery ${delivery + 1}: the actual tower ${index + 1} gives its own letter fragment`);
      await assertDucked(delivery);
      if (delivery === 1) {
        const pending = await state();
        await app.close(); await open(); await app.locator('#resume-button').tap();
        await app.locator('#relic-screen').waitFor({ state: 'visible' });
        check((await state()).adventure.id === pending.adventure.id && (await book()).currentTrail.runId === pending.adventure.id, 'offline pending relic retains matching run and current trail');
        check((await app.locator('#tower-fragment').innerText()).includes(fragments[index]), 'offline resume of tower I after III keeps the new tower I fragment');
        await assertDucked(delivery);
        const stored = await app.evaluate(({ SAVE, NIGHTBOOK }) => ({ run: JSON.parse(localStorage.getItem(SAVE)).state, book: JSON.parse(localStorage.getItem(NIGHTBOOK)) }), { SAVE, NIGHTBOOK });
        check(stored.run.adventure.id === stored.book.currentTrail.runId, 'checkpoint storage pairs the restored journey and trajectory identities');
      }
      await screenshot(`tower-${index + 1}-fragment`);
      await app.locator('[data-relic]:not([data-relic="shell"])').first().tap();
      await app.waitForFunction(() => !window.__starfall.audio().ducked && window.__starfall.audio().duckGain === 1);
    }
    check((await state()).beacons.every(beacon => beacon.lit) && (await book()).unlockedLetters.length === 0, 'three fragments alone do not prematurely award the victory letter');
    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.finish(true); });
    await app.waitForFunction(() => !document.querySelector('#result-menu').disabled && window.__starfall.postcard().ready);
    const won = await book();
    check(won.currentTrail === null && won.lastTrail.runId === second.adventure.id && JSON.stringify(won.unlockedLetters) === JSON.stringify(['ember']), 'confirmed three-tower victory atomically stores the route and one complete letter');
    check(await app.locator('#result-letter').isVisible() && (await app.locator('#result-letter').innerText()).includes('给天亮以前的你'), 'result announces the earned letter');
    await app.locator('.postcard-panel summary').tap();
    await app.waitForFunction(() => { const image = document.querySelector('#postcard-preview'); return image.complete && image.naturalWidth === 900 && image.naturalHeight === 1200; });
    const postcard = await app.evaluate(() => window.__starfall.postcard());
    check(postcard.data.day === displayedDay && postcard.data.beacons === 3 && postcard.data.won && postcard.bytes > 10_000, 'real 900×1200 postcard contains the settled daily result');
    const downloading = app.waitForEvent('download'); await app.locator('#postcard-share').tap();
    const download = await downloading;
    check(download.suggestedFilename().endsWith('.png') && download.suggestedFilename().includes(displayedDay), 'local result download uses a dated PNG filename');
    await download.saveAs('./docs/echo-v06-postcard.png');
    check(await download.failure() === null, 'the real postcard PNG download completed');
    await screenshot('result-postcard');
    await app.locator('#result-menu').tap();
    if (!await app.locator('#journal-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#journal-open').tap();
    check(await app.locator('.collected-letter:not([data-locked])').count() === 1 && await app.locator('.collected-letter[data-locked]').count() === 2, 'journal records exactly the earned letter and leaves other lantern letters locked');
    await app.locator('.collected-letter:not([data-locked]) summary').tap();
    const letter = await app.locator('.collected-letter:not([data-locked])').innerText();
    check(fragments.every(fragment => letter.includes(fragment)), 'the complete unlocked letter contains all three tower fragments');
    await screenshot('collected-letter');
    await app.locator('#dialog-close').tap();
    check((await app.evaluate(() => window.__starfall.postcard())).ready === false, 'postcard memory remains cleared after returning to the menu');
    checks.push('III/I/II fragment order and offline pending-panel identity', '40-percent choice duck and restoration', 'three-tower victory letter, 900×1200 real PNG download, clean result exit and persistent journal');
    check(errors.length === 0, `no browser exceptions: ${errors.join('; ')}`);
    return { passed: true, checks, displayedDay, seed: first.seed, runIds: [first.adventure.id, second.adventure.id], previousTrailPoints: lost.lastTrail.points.length, postcardBytes: postcard.bytes };
  } catch (error) {
    if (app && !app.isClosed()) await screenshot('retention-failure').catch(() => {});
    throw error;
  } finally {
    if (client) await client.detach().catch(() => {});
    await context.setOffline(false); await context.close();
  }
}
