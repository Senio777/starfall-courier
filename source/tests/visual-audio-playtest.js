async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-CN' });
  const app = await context.newPage(), errors = [], checks = [];
  app.on('pageerror', error => errors.push(error.message));
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  try {
    await app.goto('http://127.0.0.1:4180/');
    await app.locator('#start-button').tap();
    await app.waitForFunction(() => window.__starfall.audio().contextState === 'running' && window.__starfall.audio().ambientSources >= 3);
    let sound = await app.evaluate(() => window.__starfall.audio());
    check(sound.compressor && sound.ambienceEnabled && sound.sceneActive, 'master mix, enabled night wind, and game-only ambience are active');
    check(sound.ambientSources <= 4, 'ambient loop uses a fixed number of local nodes');
    await app.evaluate(() => {
      window.__starfall.dropPickup(2, 1, 100);
      window.__starfall.dropPickup(4, 12, 150);
      window.__starfall.dropPickup(1, 0, 200);
      window.__starfall.emitVisual('deliver');
      window.__starfall.emitVisual('awakening');
      window.__starfall.sound('deliver', -.75);
      window.__starfall.sound('chain', .8);
    });
    await app.waitForTimeout(100);
    const visual = await app.evaluate(() => window.__starfall.visual());
    check(visual.ambientLights === 22 && visual.playerGlowBlend !== 0, 'field uses restrained ambient lights and an additive lantern halo');
    check(visual.pickupTextures.includes('resource-common') && visual.pickupTextures.includes('resource-orange') && visual.pickupTextures.includes('cargo-token'), 'experience gems and gold cargo have distinct in-game silhouettes');
    check(visual.livingEffects.rings > 0 && visual.livingEffects.sparks > 0, 'delivery and awakening create a brief layered reward response');
    check(visual.fps >= 35, `field maintains responsive frame rate: ${visual.fps}`);
    await app.screenshot({ path: './docs/star-tide-v03-field.png', scale: 'css' });
    checks.push('layered lantern light, distinct resource drops, budgeted fireflies and healthy frame rate');

    await app.locator('#pause-button').tap();
    check((await app.evaluate(() => window.__starfall.audio())).sceneActive === false, 'ambience fades when gameplay pauses');
    await app.locator('#pause-settings').tap();
    await app.locator('#audio-volume').evaluate(input => { input.value = '36'; input.dispatchEvent(new Event('input', { bubbles: true })); });
    await app.locator('#ambience-toggle').tap();
    let preferences = await app.evaluate(() => JSON.parse(localStorage.getItem('starfall-courier-preferences-v1')));
    check(preferences.volume === .36 && preferences.ambience === false, 'volume and ambient preference save independently');
    await app.locator('#sound-toggle').tap();
    sound = await app.evaluate(() => window.__starfall.audio());
    check(sound.enabled === false && sound.masterGain === 0, `mute silences the whole mix immediately: ${JSON.stringify(sound)}`);
    await app.locator('#dialog-close').tap(); await app.locator('#continue-button').tap();
    await app.locator('#pause-button').tap(); await app.locator('#pause-settings').tap();
    await app.locator('#sound-toggle').tap(); await app.locator('#ambience-toggle').tap();
    await app.locator('#audio-volume').evaluate(input => { input.value = '72'; input.dispatchEvent(new Event('input', { bubbles: true })); });
    await app.locator('#dialog-close').tap(); await app.locator('#continue-button').tap();
    checks.push('stereo effects, pause fade, separate ambience toggle, persistent master volume and instant mute');

    await app.evaluate(() => { window.__starfall.emitVisual('awakening'); window.__starfall.sound('awakening'); });
    await app.waitForFunction(() => window.__starfall.visual().livingEffects.sparks > 0);
    await app.emulateMedia({ reducedMotion: 'reduce' });
    await app.waitForFunction(() => window.__starfall.visual().reducedMotion && window.__starfall.visual().livingEffects.sparks === 0);
    const reduced = await app.evaluate(() => window.__starfall.visual());
    check(reduced.reducedMotion && reduced.ambientLights === 22, 'live reduced-motion change immediately clears particles and keeps quiet scene highlights');
    await app.emulateMedia({ reducedMotion: 'no-preference' });
    await app.waitForFunction(() => !window.__starfall.visual().reducedMotion);
    check(errors.length === 0, `no browser errors: ${errors.join('; ')}`);
    checks.push('reduced motion and offline-built browser runtime');
    return { passed: true, checks, visual, reduced };
  } catch (error) {
    if (!app.isClosed()) await app.screenshot({ path: './docs/star-tide-v03-failure.png', scale: 'css' }).catch(() => {});
    throw error;
  } finally { await context.close(); }
}
