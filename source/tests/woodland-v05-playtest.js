async (page) => {
  const context = await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'zh-CN' });
  const app = await context.newPage(), errors = [], checks = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  app.on('pageerror', error => errors.push(error.message));
  try {
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => window.__starfall?.visual().rendering);
    const rendering = await app.evaluate(() => window.__starfall.visual().rendering);
    check(rendering.staticArtReadbackBytes === 0, 'static art does not retain unused CanvasTexture ImageData copies');
    check(rendering.terrainPixels[0] === 2400 && rendering.terrainPixels[1] === 2800 && rendering.spritePixels[0] === 264, 'terrain and courier source textures have real additional pixels');
    await app.screenshot({ path: './docs/woodland-v05-home.png', scale: 'css' });
    await app.locator('#start-button').tap();
    await app.waitForFunction(() => window.__starfall.visual().worldActive);
    await app.screenshot({ path: './docs/woodland-v05-field.png', scale: 'css' });
    checks.push('native DPR 3 renderer, high resolution source art and zero static pixel-readback buffers');

    // The retained canvas source must restore static art after WebGL context loss.
    await app.locator('#pause-button').tap();
    const supported = await app.evaluate(() => {
      const canvas = document.querySelector('#world canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('webgl2');
      const extension = gl?.getExtension('WEBGL_lose_context');
      if (!extension) return false;
      window.__artRestore = extension;
      window.__artRestored = false;
      canvas.addEventListener('webglcontextrestored', () => { window.__artRestored = true; }, { once: true });
      extension.loseContext(); return true;
    });
    check(supported, 'test browser supports a real WebGL context-loss cycle');
    await app.waitForTimeout(120);
    await app.evaluate(() => window.__artRestore.restoreContext());
    await app.waitForFunction(() => window.__artRestored);
    await app.locator('#continue-button').tap();
    await app.waitForFunction(() => window.__starfall.visual().worldActive && window.__starfall.game().fps > 20);
    await app.waitForTimeout(120);
    await app.screenshot({ path: './docs/woodland-v05-restored.png', scale: 'css' });
    checks.push('WebGL context loss and restoration retain original static art and playable scene');

    for (const beacon of await app.evaluate(() => window.__starfall.state().beacons)) {
      await app.evaluate(({ x, y }) => {
        window.__starfall.clearEnemies(); window.__starfall.give(window.__starfall.cargoRequired()); window.__starfall.teleport(x, y);
      }, beacon);
      await app.locator('#relic-screen').waitFor({ state: 'visible' });
      await app.locator('[data-relic]:not([data-relic="shell"])').first().tap();
    }
    await app.waitForFunction(() => window.__starfall.state().enemies.some(enemy => enemy.kind === 'boss'));
    await app.evaluate(() => {
      const boss = window.__starfall.state().enemies.find(enemy => enemy.kind === 'boss');
      window.__starfall.teleport(boss.x + (boss.x > 900 ? -100 : 100), boss.y + (boss.y > 1100 ? -100 : 100));
      window.__starfall.telegraphBoss();
    });
    await app.waitForTimeout(100);
    await app.screenshot({ path: './docs/woodland-v05-boss.png', scale: 'css' });
    checks.push('new beacon art, functional three deliveries, and readable boss/attack tell');
    check(errors.length === 0, `no page errors: ${errors.join('; ')}`);
    return { passed: true, checks, rendering, errors };
  } finally { await context.close(); }
}
