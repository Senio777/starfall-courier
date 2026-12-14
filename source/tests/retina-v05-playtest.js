async (page) => {
  const browser = page.context().browser();
  const base = 'http://127.0.0.1:4180/';
  const checks = [], samples = [], errors = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const near = (actual, expected, tolerance, message) => check(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance, `${message}: expected ${expected}, got ${actual}`);

  for (const dpr of [1, 2, 3]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr,
      hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai',
    });
    const app = await context.newPage();
    let client;
    app.on('pageerror', error => errors.push({ dpr, message: error.message }));
    app.on('dialog', dialog => dialog.accept());
    const frames = () => app.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const snapshot = () => app.evaluate(() => {
      const canvas = document.querySelector('#world canvas');
      const box = canvas.getBoundingClientRect();
      return {
        dpr: devicePixelRatio, viewport: { width: innerWidth, height: innerHeight },
        canvas: { width: canvas.width, height: canvas.height, left: box.left, top: box.top, cssWidth: box.width, cssHeight: box.height },
        mode: window.__starfall.mode(), input: window.__starfall.input(), visual: window.__starfall.visual(),
      };
    });
    const assertLayout = async (width, height) => {
      await app.waitForFunction(({ width, height, dpr }) => {
        const canvas = document.querySelector('#world canvas');
        const box = canvas?.getBoundingClientRect();
        return canvas && Math.abs(box.width - width) < 1 && Math.abs(box.height - height) < 1
          && canvas.width === width * dpr && canvas.height === height * dpr;
      }, { width, height, dpr }, { timeout: 10_000 });
      await frames();
      const current = await snapshot(), rendering = current.visual.rendering;
      check(rendering && Number.isFinite(rendering.zoom), `DPR ${dpr}: scene exposes rendering diagnostics`);
      near(current.dpr, dpr, .001, `DPR ${dpr}: real browser device scale`);
      near(rendering.canvasWidth, width * dpr, .01, `DPR ${dpr}: renderer reports actual backing width`);
      near(rendering.canvasHeight, height * dpr, .01, `DPR ${dpr}: renderer reports actual backing height`);
      near(rendering.cssWidth, width, 1, `DPR ${dpr}: renderer reports CSS width`);
      near(rendering.cssHeight, height, 1, `DPR ${dpr}: renderer reports CSS height`);
      near(rendering.density, dpr, .001, `DPR ${dpr}: selected density`);
      near(current.canvas.width / current.canvas.cssWidth, dpr, .01, `DPR ${dpr}: horizontal backing density`);
      near(current.canvas.height / current.canvas.cssHeight, dpr, .01, `DPR ${dpr}: vertical backing density`);
      near(current.canvas.left, 0, 1, `DPR ${dpr}: canvas left alignment`);
      near(current.canvas.top, 0, 1, `DPR ${dpr}: canvas top alignment`);
      check(current.canvas.width * current.canvas.height <= 4_000_000, `DPR ${dpr}: backing allocation stays within four million pixels`);
      check(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `DPR ${dpr}: no horizontal document overflow`);
      return current;
    };
    const touch = (type, x = 0, y = 0) => client.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y, id: 1 }],
    });
    const assertReset = async (reason) => {
      await app.waitForFunction(() => {
        const input = window.__starfall.input();
        return input.move.x === 0 && input.move.y === 0 && document.querySelector('#joystick').hidden;
      });
      const knob = await app.locator('#joystick-knob').evaluate(element => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
        return { x: matrix.m41, y: matrix.m42 };
      });
      near(knob.x, 0, .01, `DPR ${dpr}: ${reason} resets knob x`);
      near(knob.y, 0, .01, `DPR ${dpr}: ${reason} resets knob y`);
    };

    try {
      const response = await app.goto(base);
      check(response.status() === 200, `DPR ${dpr}: app boots successfully`);
      await app.locator('#start-button').tap();
      await app.waitForFunction(() => window.__starfall?.visual().worldActive);
      const initial = await assertLayout(390, 844);
      near(initial.canvas.width / initial.visual.rendering.zoom, 585, .1, `DPR ${dpr}: horizontal world framing remains unchanged`);
      samples.push({ dpr, rendering: initial.visual.rendering, worldWidth: initial.canvas.width / initial.visual.rendering.zoom });
      checks.push(`DPR ${dpr}: native ${initial.canvas.width}×${initial.canvas.height} backing and matching world framing`);

      client = await context.newCDPSession(app);
      await touch('touchStart', 100, 550);
      await frames();
      const origin = await app.evaluate(() => {
        const stick = document.querySelector('#joystick'), box = stick.getBoundingClientRect();
        return { input: window.__starfall.input(), hidden: stick.hidden, center: { x: box.left + box.width / 2, y: box.top + box.height / 2 } };
      });
      check(!origin.hidden, `DPR ${dpr}: touch reveals joystick`);
      near(origin.input.origin.x, 100, .1, `DPR ${dpr}: joystick origin is in CSS pixels`);
      near(origin.input.origin.y, 550, .1, `DPR ${dpr}: joystick vertical origin is in CSS pixels`);
      near(origin.center.x, 100, 1, `DPR ${dpr}: joystick DOM center follows touch x`);
      near(origin.center.y, 550, 1, `DPR ${dpr}: joystick DOM center follows touch y`);

      await touch('touchMove', 108, 550);
      await frames();
      let input = await app.evaluate(() => window.__starfall.input());
      near(input.move.x, 0, .001, `DPR ${dpr}: eight CSS pixels remain inside the dead zone`);
      near(input.move.y, 0, .001, `DPR ${dpr}: dead-zone movement has no vertical drift`);

      await touch('touchMove', 119.5, 550);
      await frames();
      input = await app.evaluate(() => window.__starfall.input());
      near(input.move.x, .5, .025, `DPR ${dpr}: half-strength drag is independent of render density`);

      await touch('touchMove', 131, 550);
      await app.waitForFunction(() => window.__starfall.input().move.x > .99);
      input = await app.evaluate(() => window.__starfall.input());
      near(input.move.x, 1, .001, `DPR ${dpr}: 31 CSS pixel drag reaches full speed`);
      near(input.move.y, 0, .001, `DPR ${dpr}: horizontal drag has no vertical drift`);
      const knob = await app.locator('#joystick-knob').evaluate(element => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
        return { x: matrix.m41, y: matrix.m42 };
      });
      near(knob.x, 31, .1, `DPR ${dpr}: knob travels 31 CSS pixels`);
      near(knob.y, 0, .1, `DPR ${dpr}: knob remains on the horizontal axis`);
      await touch('touchEnd');
      await assertReset('touch release');
      checks.push(`DPR ${dpr}: real CDP touch preserves dead zone, half/full strength and DOM joystick alignment`);

      // Resize while a finger is held down: the game must not retain movement.
      await touch('touchStart', 100, 550);
      await touch('touchMove', 131, 550);
      await app.waitForFunction(() => window.__starfall.input().move.x > .99);
      await app.setViewportSize({ width: 390, height: 760 });
      await assertLayout(390, 760);
      await assertReset('viewport resize');
      await touch('touchEnd');

      // A short landscape viewport intentionally pauses this portrait game.
      await app.setViewportSize({ width: 844, height: 390 });
      const landscape = await assertLayout(844, 390);
      await app.waitForFunction(() => window.__starfall.mode() === 'pause');
      check(await app.locator('#landscape-note').isVisible(), `DPR ${dpr}: landscape guidance is visible`);
      await assertReset('landscape rotation');
      near(landscape.visual.rendering.zoom / dpr, 1.12, .001, `DPR ${dpr}: landscape camera uses the CSS width before its zoom clamp`);
      await app.setViewportSize({ width: 390, height: 844 });
      await assertLayout(390, 844);
      check(await app.locator('#landscape-note').isHidden(), `DPR ${dpr}: portrait hides landscape guidance`);
      check(await app.evaluate(() => window.__starfall.mode()) === 'pause', `DPR ${dpr}: rotation does not resume gameplay unexpectedly`);
      const pausedAt = await app.evaluate(() => window.__starfall.state().elapsed);
      await frames();
      near(await app.evaluate(() => window.__starfall.state().elapsed), pausedAt, .00001, `DPR ${dpr}: rotation preserves paused simulation`);

      // Paused objects should remain exactly stable across repeated toolbar-like resizes.
      const counts = [];
      for (const height of [800, 760, 820, 844, 760, 844]) {
        await app.setViewportSize({ width: 390, height });
        counts.push((await assertLayout(390, height)).visual.objects);
      }
      check(counts.every(count => count === counts[0]), `DPR ${dpr}: viewport changes must not grow scene objects: ${counts.join(', ')}`);
      checks.push(`DPR ${dpr}: held-touch resize reset, landscape pause and stable scene objects (${counts[0]})`);

      await app.locator('#continue-button').tap();
      await app.waitForFunction(() => window.__starfall.visual().worldActive);
      await app.screenshot({ path: `./docs/retina-v05-dpr${dpr}-field.png`, scale: 'device' });
      await app.locator('#pause-button').tap();

      if (dpr === 3) {
        const replays = [];
        for (let replay = 0; replay < 4; replay++) {
          await app.locator('#back-menu').tap();
          await app.locator('#start-button').tap();
          await app.waitForFunction(() => window.__starfall.visual().worldActive && window.__starfall.state().elapsed < 1);
          await app.locator('#pause-button').tap();
          await frames();
          replays.push((await snapshot()).visual.objects);
          await assertReset('pause/new run');
        }
        check(replays.every(count => count === replays[0]), `DPR 3: replay must replace run objects, not retain them: ${replays.join(', ')}`);
        checks.push(`DPR 3: four fresh runs keep scene object count at ${replays[0]}`);
      }
      check(!errors.some(error => error.dpr === dpr), `DPR ${dpr}: no page errors: ${JSON.stringify(errors)}`);
    } catch (error) {
      if (!app.isClosed()) await app.screenshot({ path: `./docs/retina-v05-dpr${dpr}-failure.png`, scale: 'device' }).catch(() => {});
      throw error;
    } finally {
      if (client) await client.detach().catch(() => {});
      await context.close();
    }
  }

  near(samples[1].worldWidth, samples[0].worldWidth, .1, 'DPR 2 and DPR 1 expose the same world width');
  near(samples[2].worldWidth, samples[0].worldWidth, .1, 'DPR 3 and DPR 1 expose the same world width');
  check(errors.length === 0, `no browser page errors across the density matrix: ${JSON.stringify(errors)}`);
  return { passed: true, checks, samples, errors };
}
