async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'zh-CN' });
  const app = await context.newPage(), errors = [], checks = [], metrics = {};
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
  const wait = app.waitForFunction.bind(app);
  app.waitForFunction = async (predicate, ...args) => {
    try { return await wait(predicate, ...args); }
    catch (error) { throw new Error(`${error.message}; predicate=${predicate.toString()}; data=${JSON.stringify(await app.evaluate(() => ({ mode: window.__starfall?.mode(), state: window.__starfall?.state(), visual: window.__starfall?.visual(), audio: window.__starfall?.audio() })))}`); }
  };
  await context.addInitScript(() => {
    window.__hapticCalls = [];
    Object.defineProperty(navigator, 'vibrate', { configurable: true, writable: true, value: duration => { window.__hapticCalls.push(duration); return true; } });
  });
  const frames = () => app.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const sample = (duration, action) => app.evaluate(async ({ duration, action }) => {
    const rows = [], started = performance.now();
    if (action === 'kill') window.__starfall.emitVisual('kill');
    if (action === 'pickup') window.__starfall.dropPickup(1, 1, 0);
    if (action === 'burst') for (let i = 0; i < 20; i++) window.__starfall.dropPickup(1, 0, 0);
    await new Promise(resolve => {
      const read = () => {
        const visual = window.__starfall.visual(), run = window.__starfall.state();
        rows.push({ at: performance.now() - started, elapsed: run.elapsed, scale: visual.feel.scale, stop: visual.feel.stop, pulls: visual.feel.pullSparks, hp: run.player.hp });
        if (performance.now() - started < duration) requestAnimationFrame(read); else resolve();
      };
      requestAnimationFrame(read);
    });
    return rows;
  }, { duration, action });
  try {
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => !!window.__starfall);
    await app.locator('#start-button').tap();
    await app.waitForFunction(() => window.__starfall?.visual().worldActive && window.__starfall.state().lessons);
    const fresh = await app.evaluate(() => window.__starfall.state());
    check(fresh.lessons && !fresh.lessons.attack && !fresh.lessons.delivery && !fresh.lessons.threat, 'first journey begins before the contextual lessons are spent');
    await app.waitForFunction(() => {
      const run = window.__starfall.state();
      return run.lessons.gift && run.cargo >= 1 && run.xp >= 1;
    }, null, { timeout: 15_000 });
    const gift = await app.evaluate(() => ({ state: window.__starfall.state(), visual: window.__starfall.visual(), haptics: window.__hapticCalls.slice() }));
    check(gift.state.elapsed < 5 && gift.haptics.includes(15), 'a real nearby star is magnet-collected in the first five simulation seconds with short haptic feedback');
    check(gift.visual.pickupNotes.some(note => note.text.includes('+1 星光')), 'the teaching pickup shows the actual +1 gain');
    await app.waitForFunction(() => window.__starfall.state().lessons.attack && document.querySelector('#toast').textContent.includes('自动攻击'));
    const firstAttack = await app.evaluate(() => ({ elapsed: window.__starfall.state().elapsed, enemies: window.__starfall.state().enemies.length }));
    check(firstAttack.enemies > 0 && firstAttack.elapsed >= 1.1, 'auto-attack teaching waits for the first real night creature');
    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.give(16, 1); });
    await app.waitForFunction(() => window.__starfall.state().lessons.delivery && document.querySelector('#toast').textContent.includes('靠近灯塔'));
    await app.evaluate(() => {
      const p = window.__starfall.state().player;
      window.__starfall.spawnEnemy('beetle', p.x + 80, p.y, 10_000);
    });
    await app.waitForFunction(() => window.__starfall.state().lessons.threat && document.querySelector('#dash-button').classList.contains('first-threat'));
    checks.push('first pickup, first enemy, near-threshold delivery and first-threat lessons appear when useful');
    metrics.firstPickupElapsed = gift.state.elapsed; metrics.firstEnemyElapsed = firstAttack.elapsed;

    await app.locator('#dash-button').tap();
    await app.waitForFunction(() => window.__starfall.visual().feel.lastShake.pixels === 2 && !document.querySelector('#dash-button').classList.contains('first-threat'));
    const dash = await app.evaluate(() => window.__starfall.visual().feel.lastShake);
    check(dash.duration === 80, 'dash uses the restrained two-pixel, eighty-millisecond shake');
    await app.evaluate(() => window.__starfall.clearEnemies());
    await app.waitForFunction(() => window.__starfall.state().player.invincible === 0);
    const beforeBoss = await app.evaluate(() => window.__starfall.state().player.hp);
    await app.evaluate(() => {
      const p = window.__starfall.state().player;
      window.__starfall.spawnEnemy('boss', p.x, p.y, 100_000);
    });
    await app.waitForFunction(before => window.__starfall.state().player.hp < before, beforeBoss);
    const hit = await app.evaluate(() => ({ shake: window.__starfall.visual().feel.lastShake, haptics: window.__hapticCalls.slice() }));
    check(hit.shake.pixels === 5 && hit.shake.duration === 150, 'actual boss contact selects the five-pixel, 150-millisecond response');
    check(hit.haptics.length >= 2 && hit.haptics.every(value => value === 15), 'pickup and hit use only short fifteen-millisecond tactile requests');
    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.setHealth(6); });
    await app.waitForFunction(() => window.__starfall.visual().feel.cooldown === 0 && window.__starfall.visual().feel.stop === 0);
    const stopRows = await sample(400, 'kill');
    check(stopRows.some(row => row.scale > 0 && row.scale <= .051), 'kill requests really slow simulation advancement rather than only changing an unused tween clock');
    check(stopRows.slice(-3).every(row => Math.abs(row.scale - 1) < .001), 'kill stop restores normal speed without a timer stuck at near zero');
    metrics.dashShake = dash; metrics.bossShake = hit.shake; metrics.killStopScaleMin = Math.min(...stopRows.map(row => row.scale));
    checks.push('real dash and boss-hit feedback, short haptics, kill stop and automatic recovery');

    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.setHealth(1); });
    await app.waitForFunction(() => Math.abs(window.__starfall.visual().feel.scale - .85) < .001 && !document.querySelector('#critical-vignette').hidden);
    await app.screenshot({ path: './docs/echo-v06-critical.png', scale: 'css' });
    await app.locator('#pause-button').tap();
    await frames();
    const frozen = await app.evaluate(() => ({ elapsed: window.__starfall.state().elapsed, stop: window.__starfall.visual().feel.stop, cooldown: window.__starfall.visual().feel.cooldown }));
    const pausedRows = await sample(180, '');
    check(pausedRows.every(row => row.elapsed === frozen.elapsed), 'pause freezes the shared simulation clock');
    check(await app.locator('#critical-vignette').isHidden(), 'pause hides the critical-play edge treatment');
    await app.locator('#continue-button').tap();
    await app.evaluate(() => window.__starfall.setHealth(2));
    await app.waitForFunction(() => Math.abs(window.__starfall.visual().feel.scale - 1) < .001 && document.querySelector('#critical-vignette').hidden);
    checks.push('one-heart 0.85 time scale, red edge, pause safety and immediate healing recovery');

    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.give(0, 1); });
    await app.waitForFunction(() => window.__starfall.visual().feel.pullSparks === 0);
    const pullRows = await sample(420, 'pickup');
    const singlePeak = Math.max(...pullRows.map(row => row.pulls));
    check(singlePeak >= 4 && singlePeak <= 6, 'a single true pickup creates four to six inward marks');
    check(pullRows.at(-1).pulls === 0, 'converging pickup marks expire and release their images');
    const burstRows = await sample(420, 'burst');
    check(Math.max(...burstRows.map(row => row.pulls)) <= 36 && burstRows.at(-1).pulls === 0, 'a pickup burst stays within thirty-six gather marks and fully clears');
    metrics.singlePickupPeak = singlePeak; metrics.burstPickupPeak = Math.max(...burstRows.map(row => row.pulls));
    checks.push('visible inward pickup gathering with bounded source count and finite lifetimes');

    await app.evaluate(() => {
      const p = window.__starfall.state().player;
      window.__starfall.clearEnemies(); window.__starfall.setHealth(6);
      window.__starfall.spawnEnemy('boss', p.x + 140, p.y, 100_000);
    });
    await app.waitForFunction(() => window.__starfall.audio().battleIntensity > .1 && window.__starfall.audio().pulseSources === 2);
    const pressured = await app.evaluate(() => window.__starfall.audio());
    await app.evaluate(() => window.__starfall.clearEnemies());
    await app.waitForFunction(() => window.__starfall.audio().battleIntensity === 0 && window.__starfall.audio().pulseSources === 0);
    await app.evaluate(() => window.__starfall.offerUpgrade('power', 'common'));
    await app.waitForFunction(() => {
      const mix = window.__starfall.audio();
      return mix.ducked && mix.duckGain === .4 && mix.masterGain <= mix.volume * .43;
    });
    const choiceElapsed = await app.evaluate(() => window.__starfall.state().elapsed);
    await frames();
    check(await app.evaluate(() => window.__starfall.state().elapsed) === choiceElapsed, 'choice duck does not resume gameplay');
    await app.locator('[data-upgrade="power"]').tap();
    await app.waitForFunction(() => {
      const mix = window.__starfall.audio();
      return !mix.ducked && mix.duckGain === 1 && mix.masterGain >= mix.volume * .97;
    });
    metrics.pressuredIntensity = pressured.battleIntensity;
    checks.push('battle-pressure music crossfades away at calm and choices duck/restore the master mix');

    await app.evaluate(() => window.__starfall.clearEnemies());
    await app.emulateMedia({ reducedMotion: 'reduce' });
    await app.waitForFunction(() => window.__starfall.visual().reducedMotion);
    await app.waitForFunction(() => window.__starfall.state().player.dashCooldown === 0);
    const shakeBefore = await app.evaluate(() => window.__starfall.visual().feel.lastShake);
    await app.locator('#dash-button').tap();
    await frames();
    check(JSON.stringify(await app.evaluate(() => window.__starfall.visual().feel.lastShake)) === JSON.stringify(shakeBefore), 'reduced motion does not request a new camera shake');
    await app.evaluate(() => window.__starfall.clearEnemies());
    const reducedRows = await sample(250, 'kill');
    check(reducedRows.every(row => Math.abs(row.scale - 1) < .001 && row.stop === 0), 'reduced motion skips kill stops');
    const reducedPulls = await sample(300, 'pickup');
    check(reducedPulls.every(row => row.pulls === 0), 'reduced motion skips inward particles while keeping pickup gains');
    checks.push('live reduced-motion setting suppresses shake, hit stop and pickup movement');
    check(errors.length === 0, `no game page errors: ${errors.join('; ')}`);
    return { passed: true, checks, metrics, errors };
  } catch (error) {
    await app.screenshot({ path: './docs/echo-v06-feel-failure.png', scale: 'css' }).catch(() => {});
    const state = await app.evaluate(() => ({ mode: window.__starfall?.mode(), state: window.__starfall?.state(), visual: window.__starfall?.visual(), audio: window.__starfall?.audio() })).catch(() => null);
    throw new Error(`${error.message}; pageErrors=${JSON.stringify(errors)}; diagnostic=${JSON.stringify(state)}`);
  } finally { await context.close(); }
}
