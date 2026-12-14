async (page) => {
  const browser = page.context().browser(), results = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  for (const [width, height] of [[430, 932], [390, 844], [320, 568]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: 'zh-CN' });
    const app = await context.newPage(), errors = [];
    app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
    try {
      await app.goto('http://127.0.0.1:4180/');
      await app.locator('#start-button').tap();
      await app.waitForFunction(() => window.__starfall.visual().worldActive);
      const start = await app.evaluate(() => {
        const track = document.querySelector('#xp-track'), fill = document.querySelector('#xp-fill'), group = document.querySelector('.level-wrap');
        return { visual: window.__starfall.visual(), track: track.getBoundingClientRect().toJSON(), fill: fill.getBoundingClientRect().toJSON(), group: group.getBoundingClientRect().toJSON(), background: getComputedStyle(track).backgroundColor };
      });
      check(start.track.height === 9 && start.fill.height === 5 && start.fill.width === 0, `${width}: empty experience trough and true five-pixel fill remain visible`);
      check(start.track.width >= start.group.width - 24 && start.background === 'rgb(7, 24, 31)', `${width}: full-width opaque experience trough`);
      check(start.visual.courierWorldScale === 1.4, `${width}: courier is 18.6 percent larger than the prior release`);
      const hero = start.visual.courierBounds, caption = start.visual.postboxCaption;
      check(caption.text.replaceAll(' ', '') === '星夜邮局' && caption.y > hero.y + hero.height && caption.depth > hero.depth, `${width}: complete mailbox caption sits below spawn and above sprite rendering`);
      await app.evaluate(() => window.__starfall.give(0, 3));
      await app.waitForFunction(() => document.querySelector('#xp-count').textContent === '经验 3/6');
      const half = await app.locator('#xp-fill').boundingBox();
      check(Math.abs(half.width - (start.track.width - 4) / 2) < 1, `${width}: actual half-full fill occupies the intended width`);
      await app.screenshot({ path: `./docs/v051-play-${width}.png`, scale: 'css' });

      // A deterministic valid saved battle makes the comparison reproducible.
      await app.locator('#pause-button').tap();
      const fixture = await app.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem('starfall-courier-run-v1')), state = raw.state;
        state.elapsed = 10; state.combo = 7; state.comboBest = 7; state.comboTimer = 4; state.kills = 7; state.nextId = 50; state.player.fire = 1;
        state.enemies = [
          { id: 40, x: 800, y: 800, hp: 38, maxHp: 38, speed: 46, radius: 21, kind: 'beetle', hit: 0, attack: 1.8, orbitHit: 0 },
          { id: 41, x: 425, y: 840, hp: 20, maxHp: 20, speed: 66, radius: 14, kind: 'moth', hit: 0, attack: 1.8, orbitHit: 0 },
          { id: 42, x: 770, y: 590, hp: 28, maxHp: 28, speed: 47, radius: 14, kind: 'spitter', hit: 0, attack: 1.8, orbitHit: 0 },
          { id: 43, x: 415, y: 630, hp: 13, maxHp: 13, speed: 108, radius: 14, kind: 'wisp', hit: 0, attack: 1.8, orbitHit: 0 }
        ];
        return JSON.stringify(raw);
      });
      await context.addInitScript(fixture => localStorage.setItem('starfall-courier-run-v1', fixture), fixture);
      await app.reload(); await app.locator('#resume-button').tap();
      await app.waitForFunction(() => window.__starfall.state().combo === 7 && !document.querySelector('#combo-meter').hidden);
      const combo = await app.evaluate(() => {
        const copy = document.querySelector('#combo-reward'), meter = document.querySelector('#combo-meter'), map = document.querySelector('#pocket-map');
        return { copy: copy.getBoundingClientRect().toJSON(), meter: meter.getBoundingClientRect().toJSON(), map: map.getBoundingClientRect().toJSON(), font: getComputedStyle(copy).fontSize, contrast: getComputedStyle(copy).color, text: copy.textContent, scrollHeight: copy.scrollHeight, height: copy.clientHeight };
      });
      check(combo.font === '12px' && combo.text.includes('4 秒内续杀') && combo.text.includes('每 5 连杀 +2 星光'), `${width}: readable combo reward rule`);
      check(combo.meter.x + combo.meter.width <= combo.map.x - 4 && combo.copy.x >= combo.meter.x && combo.copy.x + combo.copy.width <= combo.meter.x + combo.meter.width && combo.height >= combo.scrollHeight, `${width}: wrapped combo copy stays inside its plate and clears the map`);
      await app.screenshot({ path: `./docs/v051-combat-${width}.png`, scale: 'css' });
      await app.evaluate(() => { window.__starfall.teleport(600, 825); window.__starfall.clearEnemies(); });
      await app.waitForTimeout(120);
      const overlap = await app.evaluate(() => window.__starfall.visual());
      check(overlap.postboxCaption.depth > overlap.courierBounds.depth, `${width}: deliberately walking over the caption cannot cover its letters`);
      await app.screenshot({ path: `./docs/v051-mailbox-${width}.png`, scale: 'css' });

      await app.evaluate(() => { window.__starfall.teleport(600, 760); window.__starfall.clearEnemies(); });
      for (const id of ['power', 'speed', 'magnet', 'pierce', 'chain']) {
        await app.evaluate(id => window.__starfall.offerUpgrade(id, 'common'), id);
        await app.locator(`[data-upgrade="${id}"]`).tap();
      }
      const packed = await app.locator('#xp-track').boundingBox();
      check(Math.abs(packed.width - start.track.width) < 1, `${width}: five skill marks cannot shorten the experience trough`);
      const xp = await app.locator('#xp-count').boundingBox(), dash = await app.locator('#dash-button').boundingBox();
      check(xp.x + xp.width <= width && dash.y + dash.height < packed.y - 8, `${width}: skills and experience text fit, dash has clear separation`);
      await app.evaluate(() => { window.__starfall.dropPickup(1, 2, 170); window.__starfall.dropPickup(1, 12, -160); });
      await app.waitForFunction(() => window.__starfall.visual().collectibleViews.length >= 2);
      await app.screenshot({ path: `./docs/v051-skills-stars-${width}.png`, scale: 'css' });
      check(errors.length === 0, `${width}: no browser errors: ${errors.join('; ')}`);
      results.push({ width, height, track: { width: packed.width, outerHeight: start.track.height, fillHeight: start.fill.height }, comboFont: combo.font, courierScale: start.visual.courierWorldScale });
    } catch (error) {
      await app.screenshot({ path: `./docs/v051-failure-${width}.png`, scale: 'css' }).catch(() => {});
      throw error;
    } finally { await context.close(); }
  }
  return { passed: true, results };
}
