async (page) => {
  const browser = page.context().browser(), results = [], failures = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const cases = [
    { id: 'relic', mode: 'relic', action: '[data-relic]' },
    { id: 'encounter-accept', mode: 'encounter', action: '[data-boon="tea"]' },
    { id: 'encounter-skip', mode: 'encounter', action: '#encounter-skip' },
    { id: 'upgrade', mode: 'upgrade', action: '[data-upgrade="power"]' },
    { id: 'pause-escape', mode: 'pause', action: 'Escape' }
  ];
  for (const scenario of cases) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'zh-CN' });
    const app = await context.newPage(), errors = [];
    app.on('pageerror', error => errors.push(error.message));
    app.on('dialog', dialog => dialog.accept());
    const snapshot = () => app.evaluate(() => {
      const run = window.__starfall.state(), visual = window.__starfall.visual();
      return {
        mode: window.__starfall.mode(), elapsed: run.elapsed,
        hp: run.player.hp, x: run.player.x, y: run.player.y,
        pendingSite: run.adventure.pendingSite,
        boons: run.adventure.boonChoices, relics: run.expedition.relicChoices,
        upgrades: run.choices, rarities: run.choiceRarities,
        effects: visual.effectAgeTotal, frames: visual.performance.renderedFrames
      };
    });
    try {
      await context.addInitScript(() => localStorage.setItem('starfall-courier-preferences-v1', JSON.stringify({ tutorialFinished: true })));
      await app.goto('http://127.0.0.1:4180/');
      await app.waitForFunction(() => !!window.__starfall);
      await app.locator('#start-button').tap();
      await app.waitForFunction(() => window.__starfall.mode() === 'playing' && window.__starfall.audio().contextState === 'running');
      if (scenario.id === 'relic') {
        await app.evaluate(() => {
          const beacon = window.__starfall.state().beacons[0];
          window.__starfall.clearEnemies();
          window.__starfall.give(window.__starfall.cargoRequired());
          window.__starfall.teleport(beacon.x, beacon.y);
        });
      } else if (scenario.mode === 'encounter') {
        await app.evaluate(() => {
          const site = window.__starfall.state().adventure.sites[0];
          window.__starfall.clearEnemies(); window.__starfall.teleport(site.x, site.y);
        });
      } else if (scenario.mode === 'upgrade') {
        await app.evaluate(() => window.__starfall.offerUpgrade('power', 'common'));
      } else {
        await app.locator('#pause-button').tap();
      }
      await app.waitForFunction(mode => window.__starfall.mode() === mode, scenario.mode);
      const pending = await snapshot();

      // Headless tabs can stay visible, so exercise the actual visibility handler
      // through a temporary document fixture rather than bypassing application code.
      await app.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await app.waitForFunction(() => window.__starfall.audio().backgrounded && window.__starfall.audio().contextState === 'suspended' && !window.__starfall.visual().performance.loopRunning, null, { polling: 50 });
      const frozen = await snapshot();
      await app.waitForTimeout(250);
      const stillFrozen = await snapshot();
      check(JSON.stringify(stillFrozen) === JSON.stringify(frozen), `${scenario.id}: background freezes simulation, pending choices and render callbacks`);
      const stopped = await app.evaluate(() => window.__starfall.audio());
      check(stopped.voices === 0 && stopped.pending === 0 && stopped.ambientSources === 0 && stopped.pulseSources === 0 && stopped.masterGain === 0, `${scenario.id}: background stops every audio source`);
      await app.evaluate(() => {
        delete document.hidden; delete document.visibilityState;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await app.waitForFunction(() => !window.__starfall.audio().backgrounded && window.__starfall.visual().performance.loopRunning, null, { polling: 50 });
      await app.waitForTimeout(120);
      const returned = await snapshot();
      const { effects: ignoredEffectsBefore, frames: ignoredFramesBefore, ...pendingBefore } = pending;
      const { effects: ignoredEffectsAfter, frames: ignoredFramesAfter, ...pendingAfter } = returned;
      check(JSON.stringify(pendingBefore) === JSON.stringify(pendingAfter), `${scenario.id}: return preserves exact modal, pending options, clock, health and position`);
      check(await app.evaluate(() => window.__starfall.audio().contextState === 'suspended'), `${scenario.id}: return waits for a deliberate user action before restarting audio`);
      if (scenario.action === 'Escape') await app.keyboard.press('Escape');
      else await app.locator(scenario.action).first().tap();
      await app.waitForFunction(() => window.__starfall.mode() === 'playing');
      await app.waitForTimeout(180);
      const resumed = await app.evaluate(() => ({ mode: window.__starfall.mode(), elapsed: window.__starfall.state().elapsed, audio: window.__starfall.audio() }));
      check(resumed.audio.contextState === 'running', `${scenario.id}: the actual resume action restarts AudioContext (was ${resumed.audio.contextState})`);
      check(resumed.elapsed > frozen.elapsed, `${scenario.id}: chosen action resumes the journey clock`);
      check(errors.length === 0, `${scenario.id}: no browser exceptions: ${errors.join('; ')}`);
      results.push({ scenario: scenario.id, pendingPreserved: true, backgroundFrames: stillFrozen.frames - frozen.frames, resumedAudio: resumed.audio.contextState, resumedClock: resumed.elapsed > frozen.elapsed });
    } catch (error) {
      await app.screenshot({ path: `./docs/choice-background-v07-${scenario.id}-failure.png`, scale: 'css' }).catch(() => {});
      const diagnostic = await app.evaluate(() => ({ mode: window.__starfall?.mode(), audio: window.__starfall?.audio() })).catch(() => null);
      failures.push({ scenario: scenario.id, error: error.message, diagnostic });
    } finally { await context.close(); }
  }
  if (failures.length) throw new Error(JSON.stringify({ passed: false, results, failures }));
  return { passed: true, results, visibilityBoundary: 'explicit document visibility fixture' };
}
