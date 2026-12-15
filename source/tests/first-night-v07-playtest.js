async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai' });
  let app;
  const errors = [], checks = [], variants = ['critical', 'full', 'quiet'];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const state = () => app.evaluate(() => window.__starfall.state());
  const open = async () => {
    app = await context.newPage(); app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status').textContent.includes('离线就绪'));
  };
  try {
    await context.addInitScript(() => {
      // The first-journey flag derives from the actual zero completed runs. Prior
      // onboarding text is disabled so this test isolates the new risk and replies.
      const key = 'starfall-courier-preferences-v1';
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), tutorialFinished: true, lantern: 'ember', route: 'meadow', focus: 'free' }));
    });
    await open(); await app.locator('#start-button').tap();
    await app.waitForFunction(() => window.__starfall.state().firstNight);
    const firstId = (await state()).adventure.id;
    for (const [order, index] of [2, 0, 1].entries()) {
      await app.evaluate(({ index, variant }) => {
        const run = window.__starfall.state(), tower = run.beacons[index], required = window.__starfall.cargoRequired();
        window.__starfall.clearEnemies(); window.__starfall.setHealth(variant === 'critical' ? 1 : run.player.maxHp);
        window.__starfall.give(variant === 'full' ? Math.ceil(required * 1.5) : required, 0);
        window.__starfall.teleport(tower.x, tower.y);
      }, { index, variant: variants[order] });
      await app.locator('#relic-screen').waitFor({ state: 'visible' });
      const delivered = await state();
      check(delivered.deliveryReplies[index] === variants[order], `tower ${index + 1}: actual pre-heal/pre-spend performance selects ${variants[order]}`);
      check((await app.locator('#tower-fragment').innerText()).includes(['先在灯下坐一会', '邻家的窗也能亮', '稳稳放下'][order]), `tower ${index + 1}: the recipient's response is actually displayed`);
      await app.screenshot({ path: `./docs/first-night-v07-reply-${variants[order]}.png`, scale: 'css' });
      if (order === 0) {
        check(delivered.player.hp === 2, 'critical delivery heals only after capturing the low-health response');
        await context.setOffline(true); await app.close(); await open(); await app.locator('#resume-button').tap();
        await app.locator('#relic-screen').waitFor({ state: 'visible' });
        check((await state()).adventure.id === firstId && (await state()).deliveryReplies[index] === 'critical', 'first journey and actual response survive offline pending-choice restore');
        check((await app.locator('#tower-fragment').innerText()).includes('先在灯下坐一会'), 'offline restoration displays the same performance reply');
        await context.setOffline(false);
      }
      await app.locator('[data-relic]:not([data-relic="shell"])').first().tap();
    }
    await app.waitForFunction(() => {
      const run = window.__starfall.state(); return run.firstNight.bossWarningAt !== null && run.enemies.some(enemy => enemy.kind === 'boss');
    });
    const arrival = await state(), boss = arrival.enemies.find(enemy => enemy.kind === 'boss');
    check(boss.attack > 2.5 && boss.attack <= 3, 'the first real boss retains an intentional three-second first-volley opening');
    check((await app.locator('#toast').innerText()).includes('夜巡者'), 'the teaching risk has an actual visible boss warning');
    await app.screenshot({ path: './docs/first-night-v07-warning.png', scale: 'css' });
    const start = { elapsed: arrival.elapsed, x: boss.x, y: boss.y, hp: arrival.player.hp };
    await app.waitForFunction(at => window.__starfall.state().elapsed >= at + .9, start.elapsed);
    const opening = await state(), movingBoss = opening.enemies.find(enemy => enemy.kind === 'boss');
    const traveled = Math.hypot(movingBoss.x - start.x, movingBoss.y - start.y);
    check(traveled > 12 && traveled < 32 && !opening.shots.some(shot => shot.hostile && shot.source === 'boss'), 'first boss approaches slowly with no premature volley');
    check(opening.player.hp === start.hp && opening.status === 'playing', 'the risk never scripts a hit or forces the first failure');
    checks.push('performance-specific real replies, correct tower order and offline restore', 'real first-boss warning, slow opening and delayed attack without forced death');

    // Give this otherwise valid three-tower trip its normal successful ending.
    // Combat victory is supplied explicitly; rules tests cover the trigger.
    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.finish(true); });
    await app.waitForFunction(() => !document.querySelector('#result-menu').disabled);
    const book = await app.evaluate(() => window.__starfall.nightbook());
    check(JSON.stringify(book.letterReplies.ember) === JSON.stringify(['full', 'quiet', 'critical']), 'confirmed victory keeps exactly the three recipient responses');
    await app.locator('#result-menu').tap(); if (!await app.locator('#journal-open').isVisible()) await app.locator('#postoffice-open').tap(); await app.locator('#journal-open').tap();
    await app.locator('.collected-letter:not([data-locked]) summary').tap();
    const letter = await app.locator('.collected-letter:not([data-locked])').innerText();
    check(['先在灯下坐一会', '邻家的窗也能亮', '稳稳放下'].every(text => letter.includes(text)), 'the collected letter contains this player’s actual recipient replies');
    await app.screenshot({ path: './docs/first-night-v07-earned-replies.png', scale: 'css' });
    await app.locator('#dialog-close').tap();
    checks.push('saved victory replies appear inside the collected letter');

    // An independent fresh profile tests an actual lethal collision, avoiding a
    // fake last-hit label generated only by the result-screen fixture.
    const fresh = await page.context().browser().newContext({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const failure = await fresh.newPage(); failure.on('pageerror', error => errors.push(error.message));
    try {
      await failure.goto('http://127.0.0.1:4180/'); await failure.waitForFunction(() => window.__starfall);
      await failure.locator('#start-button').tap();
      await failure.evaluate(() => {
        const p = window.__starfall.state().player;
        window.__starfall.setHealth(1); window.__starfall.clearEnemies(); window.__starfall.spawnEnemy('boss', p.x, p.y, 10000);
      });
      await failure.locator('#result-screen').waitFor({ state: 'visible' });
      const lost = await failure.evaluate(() => window.__starfall.state());
      check(lost.firstNight.lastDamage.source === 'boss' && lost.player.hp === 0, 'real collision records the actual fatal boss source');
      await failure.locator('#first-night-reflection').scrollIntoViewIfNeeded();
      const reflection = await failure.locator('#first-night-reflection').innerText();
      check(reflection.includes('第一次夜行') && reflection.includes('近身') && !reflection.includes('环形光弹'), 'first-loss reflection names the true contact mechanism instead of inventing a projectile death');
      await failure.screenshot({ path: './docs/first-night-v07-320-reflection.png', scale: 'css' });
      check((await failure.evaluate(() => window.__starfall.nightbook())).unlockedLetters.length === 0, 'the first loss does not unlock an unearned victory letter');
      checks.push('real first-loss cause, truthful learning recap and readable 320px result');
    } finally { await fresh.close(); }
    check(errors.length === 0, `no browser exceptions: ${errors.join('; ')}`);
    return { passed: true, checks, bossOpeningTravel: traveled, firstRunId: firstId };
  } catch (error) {
    if (app && !app.isClosed()) await app.screenshot({ path: './docs/first-night-v07-failure.png', scale: 'css' }).catch(() => {});
    throw error;
  } finally { await context.setOffline(false); await context.close(); }
}
