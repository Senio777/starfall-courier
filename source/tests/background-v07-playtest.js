async (page) => {
  const browser = page.context().browser(), results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  for (const [width, height] of [[430, 932], [320, 568]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'zh-CN' });
    const app = await context.newPage(), errors = [];
    let other;
    app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
    try {
      await context.addInitScript(() => {
        const key = 'starfall-courier-preferences-v1';
        localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) || '{}'), tutorialFinished: true }));
      });
      await app.goto('http://127.0.0.1:4180/');
      await app.waitForFunction(() => !!window.__starfall);
      await app.locator('#start-button').tap();
      await app.waitForFunction(() => window.__starfall.visual().worldActive && window.__starfall.audio().contextState === 'running');
      const pacing = await app.evaluate(async () => {
        const start = performance.now(), frames = window.__starfall.visual().performance.renderedFrames;
        await new Promise(resolve => setTimeout(resolve, 2000));
        const elapsed = performance.now() - start;
        return { elapsedMs: elapsed, frames: window.__starfall.visual().performance.renderedFrames - frames, limit: window.__starfall.visual().performance.fpsLimit };
      });
      const fps = pacing.frames / (pacing.elapsedMs / 1000);
      check(pacing.limit === 30 && fps > 0 && fps <= 31.5, `${width}: actual scene updates honor the thirty-frame ceiling (${fps.toFixed(2)} fps)`);

      // A headed browser may deliver true tab visibility. Headless Chromium can
      // keep all tabs visible, so explicitly exercise that same document boundary.
      other = await context.newPage(); await other.goto('about:blank'); await other.bringToFront();
      await app.waitForTimeout(120);
      let nativeVisibility = await app.evaluate(() => document.hidden);
      if (!nativeVisibility) {
        await app.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      await app.waitForFunction(() => window.__starfall.audio().backgrounded && window.__starfall.audio().contextState === 'suspended' && !window.__starfall.visual().performance.loopRunning, null, { polling: 50 });
      const frozen = await app.evaluate(() => {
        const run = window.__starfall.state(), visual = window.__starfall.visual();
        return { elapsed: run.elapsed, hp: run.player.hp, x: run.player.x, y: run.player.y, effects: visual.effectAgeTotal, frame: visual.performance.renderedFrames, mode: window.__starfall.mode() };
      });
      await app.waitForTimeout(650);
      const after = await app.evaluate(() => {
        const run = window.__starfall.state(), visual = window.__starfall.visual();
        return { elapsed: run.elapsed, hp: run.player.hp, x: run.player.x, y: run.player.y, effects: visual.effectAgeTotal, frame: visual.performance.renderedFrames, mode: window.__starfall.mode() };
      });
      check(JSON.stringify(frozen) === JSON.stringify(after), `${width}: hiding freezes time, health, position, effect ages and render callbacks`);
      const audio = await app.evaluate(() => window.__starfall.audio());
      check(audio.masterGain === 0 && audio.voices === 0 && audio.ambientSources === 0 && audio.pulseSources === 0 && audio.pending === 0, `${width}: background audio clock and all sound sources really stop`);

      if (!nativeVisibility) {
        await app.evaluate(() => {
          delete document.hidden; delete document.visibilityState;
          document.dispatchEvent(new Event('visibilitychange'));
        });
      }
      await other.close(); other = undefined; await app.bringToFront();
      await app.waitForFunction(() => !window.__starfall.audio().backgrounded && window.__starfall.visual().performance.loopRunning);
      await app.waitForTimeout(180);
      const returned = await app.evaluate(() => ({ mode: window.__starfall.mode(), elapsed: window.__starfall.state().elapsed, audio: window.__starfall.audio() }));
      check(returned.mode === 'pause' && returned.elapsed === frozen.elapsed && returned.audio.contextState === 'suspended', `${width}: returning keeps the journey paused and requires a resume tap`);
      await app.locator('#continue-button').tap();
      await app.waitForFunction(elapsed => window.__starfall.state().elapsed > elapsed && window.__starfall.audio().contextState === 'running', frozen.elapsed);

      const right = await app.locator('#dash-button').boundingBox();
      check(right.width >= 44 && right.height >= 44 && right.x + right.width / 2 > width * .65 && right.y + right.height / 2 > height * .58 && right.y + right.height <= height - 55, `${width}: right-hand dash sits in the lower thumb zone with a forty-four-pixel target`);
      await app.locator('#pause-button').tap(); await app.locator('#pause-settings').tap();
      await app.locator('#contrast-toggle').tap(); await app.locator('#hand-toggle').tap();
      check(await app.locator('#contrast-toggle').getAttribute('aria-pressed') === 'true' && await app.locator('#hand-toggle').getAttribute('aria-pressed') === 'true', `${width}: accessibility preferences announce their state`);
      await app.locator('#dialog-close').tap(); await app.locator('#continue-button').tap();
      await app.waitForFunction(() => window.__starfall.visual().highContrast && document.body.classList.contains('high-contrast') && document.body.classList.contains('left-handed'));
      const left = await app.locator('#dash-button').boundingBox();
      check(left.width >= 44 && left.height >= 44 && left.x + left.width / 2 < width * .35 && left.y + left.height / 2 > height * .58, `${width}: left-hand mode moves the same usable target into the opposite thumb zone`);
      check(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}: accessibility mode has no horizontal overflow`);
      await app.screenshot({ path: `./docs/background-v07-access-${width}.png`, scale: 'css' });
      await app.locator('#pause-button').tap(); await app.locator('#back-menu').tap(); await app.reload();
      await app.waitForFunction(() => !!window.__starfall);
      check(await app.evaluate(() => document.body.classList.contains('high-contrast') && document.body.classList.contains('left-handed')), `${width}: contrast and handedness persist after reload`);
      check(errors.length === 0, `${width}: no page errors: ${errors.join('; ')}`);
      results.push({ width, height, measuredFps: Math.round(fps * 100) / 100, visibilityBoundary: nativeVisibility ? 'native tab event' : 'explicit document visibility fixture', backgroundFrames: after.frame - frozen.frame, audioSuspended: returned.audio.contextState === 'suspended', leftTarget: left, rightTarget: right });
    } catch (error) {
      await app.screenshot({ path: `./docs/background-v07-failure-${width}.png`, scale: 'css' }).catch(() => {});
      const diagnostic = await app.evaluate(() => ({ mode: window.__starfall?.mode(), visual: window.__starfall?.visual(), audio: window.__starfall?.audio() })).catch(() => null);
      throw new Error(`${error.message}; diagnostic=${JSON.stringify(diagnostic)}`);
    } finally { if (other && !other.isClosed()) await other.close(); await context.close(); }
  }
  return { passed: true, results, limitation: 'Browser timing and lifecycle checks do not measure physical-device heat or battery life.' };
}
