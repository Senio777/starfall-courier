async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'zh-CN' });
  const app = await context.newPage(), checks = [], errors = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  app.on('pageerror', error => errors.push(error.message));
  app.on('dialog', dialog => dialog.accept());
  try {
    await app.goto('http://127.0.0.1:4180/');
    await app.evaluate(() => document.fonts.ready);
    check(await app.evaluate(() => [...document.fonts].some(face => face.family.replaceAll('\"', '') === 'Starfall Serif SC' && face.status === 'loaded')), 'local Chinese serif font loads successfully');
    const title = await app.locator('h1').boundingBox(), subtitle = await app.locator('.pretitle').boundingBox();
    check(subtitle.y >= title.y + title.height, 'subtitle is below the title instead of intersecting the scene art');
    check(await app.locator('.departure-card #start-button').count() === 1 && await app.locator('.departure-card #loadout-open').count() === 1, 'preparation and departure share one visual group');
    await app.screenshot({ path: './docs/woodland-v05-home.png', scale: 'css' });
    await app.locator('#start-button').tap();
    await app.waitForFunction(() => window.__starfall.visual().worldActive);
    check(await app.locator('#beacon-count').innerText() === '灯塔 0/3', 'lighthouse progress explicitly names the objective');
    check((await app.locator('#objective').innerText()).includes('0/20'), 'starting cargo requirement matches the actual normal route');
    const sizes = await app.evaluate(() => Object.fromEntries(['level', 'xp-count', 'move-hint'].map(id => [id, parseFloat(getComputedStyle(document.getElementById(id)).fontSize)])));
    check(Object.values(sizes).every(size => size >= 12), 'bottom gameplay text is at least twelve CSS pixels');
    check(await app.locator('#xp-track').evaluate(element => element.getBoundingClientRect().height) >= 5, 'experience track is five CSS pixels high');
    const startVisual = await app.evaluate(() => window.__starfall.visual());
    check(startVisual.courierWorldScale === 1.4 && startVisual.worldLabels.every(label => label.background.includes('.82')), 'larger courier and dark-backed landmark labels');
    checks.push('readable HUD, real cargo requirement, larger hero, backdrop labels and grouped home actions');

    await app.evaluate(() => { window.__starfall.dropPickup(1, 1, 180); window.__starfall.dropPickup(2, 12, -160); window.__starfall.dropPickup(1, 0, 220); });
    await app.waitForFunction(() => window.__starfall.visual().collectibleViews.length === 3);
    const before = await app.evaluate(() => window.__starfall.visual());
    await app.waitForTimeout(220);
    const after = await app.evaluate(() => window.__starfall.visual());
    check(after.decorativeAlphaMax <= .141 && after.collectibleViews.every(view => view.alpha >= .879 && view.width > 29), 'collectibles are materially larger and brighter than decorative specks');
    check(after.collectibleViews.some((view, i) => Math.abs(view.y - before.collectibleViews[i].y) > .1 && Math.abs(view.alpha - before.collectibleViews[i].alpha) > .002), 'uncollected gems visibly float and breathe');
    await app.screenshot({ path: './docs/woodland-v05-collectibles.png', scale: 'css' });
    await app.evaluate(() => window.__starfall.dropPickup(1, 1, 0));
    await app.waitForFunction(() => window.__starfall.visual().pickupNotes.some(note => note.text === '+1 星光 · 经验 +1'));
    await app.screenshot({ path: './docs/woodland-v05-pickup.png', scale: 'css' });
    await app.locator('#pause-button').tap();
    await app.waitForFunction(() => window.__starfall.visual().pickupNotes.every(note => !note.visible));
    const paused = await app.evaluate(() => window.__starfall.visual().pickupNotes);
    await app.waitForTimeout(160);
    check(JSON.stringify(paused) === JSON.stringify(await app.evaluate(() => window.__starfall.visual().pickupNotes)), 'pickup text freezes with the world while paused');
    await app.locator('#back-menu').tap();
    check((await app.evaluate(() => window.__starfall.visual().pickupNotes)).every(note => !note.visible), 'returning to the menu hides frozen pickup feedback');
    await app.locator('#resume-button').tap();
    await app.locator('#pause-button').tap();
    await app.locator('#continue-button').tap();
    await app.evaluate(() => { for (let i = 0; i < 12; i++) window.__starfall.dropPickup(1, 0, 0); });
    await app.waitForFunction(() => window.__starfall.state().cargo === 13);
    const burst = await app.evaluate(() => window.__starfall.visual().pickupNotes);
    check(burst.length <= 4 && burst.some(note => /\+1[23] 星光/.test(note.text)), 'burst pickup totals are accurate and floating labels remain bounded');
    await app.waitForFunction(() => window.__starfall.visual().pickupNotes.length === 0);
    checks.push('distinct breathing gems, accurate floating gains, frozen pause feedback and bounded burst labels');

    await app.locator('#pause-button').tap(); await app.locator('#back-menu').tap();
    await app.setViewportSize({ width: 320, height: 568 });
    await app.waitForTimeout(100);
    await app.locator('#start-button').tap();
    await app.waitForFunction(() => window.__starfall.visual().worldActive);
    const bounds = await app.locator('#level').boundingBox(), xp = await app.locator('#xp-count').boundingBox();
    check(bounds.x >= 0 && xp.x + xp.width <= 320, 'larger bottom text fits the 320-pixel viewport');
    check(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal document overflow on the smallest phone');
    await app.emulateMedia({ reducedMotion: 'reduce' });
    await app.evaluate(() => window.__starfall.dropPickup(1, 1, 180));
    await app.waitForFunction(() => window.__starfall.visual().collectibleViews.length === 1);
    const still = await app.evaluate(() => window.__starfall.visual().collectibleViews[0]);
    await app.waitForTimeout(160);
    const stillAfter = await app.evaluate(() => window.__starfall.visual().collectibleViews[0]);
    check(still.y === stillAfter.y && still.alpha === stillAfter.alpha && still.width === stillAfter.width, 'reduced motion keeps the gem still while preserving its distinct shape');
    await app.screenshot({ path: './docs/woodland-v05-small-field.png', scale: 'css' });
    checks.push('320-pixel gameplay layout and still, legible collectibles in reduced-motion mode');
    check(errors.length === 0, `no browser exceptions: ${errors.join('; ')}`);
    return { passed: true, checks, sizes, burst, errors };
  } catch (error) {
    await app.screenshot({ path: './docs/readability-v05-failure.png', scale: 'css' });
    const state = await app.evaluate(() => ({ mode: window.__starfall?.mode(), viewport: [innerWidth, innerHeight], hiddenHUD: document.querySelector('#hud').hidden }));
    throw new Error(`${error.message}; state=${JSON.stringify(state)}`);
  } finally { await context.close(); }
}
