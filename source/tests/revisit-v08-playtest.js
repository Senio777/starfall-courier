async (page) => {
  const browser = page.context().browser();
  const context = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', acceptDownloads: true });
  const SAVE = 'starfall-courier-run-v1', CAREER = 'starfall-courier-career-v1';
  const errors = [], checks = [], screenshots = [];
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  let app;
  const open = async () => {
    app = await context.newPage(); app.on('pageerror', error => errors.push(error.message)); app.on('dialog', dialog => dialog.accept());
    await app.goto('http://127.0.0.1:4180/');
    await app.waitForFunction(() => window.__starfall && document.querySelector('#pwa-status').textContent.includes('离线就绪'));
  };
  const state = () => app.evaluate(() => window.__starfall.state());
  const capture = async name => {
    const path = `./docs/revisit-v08-${name}.png`;
    await app.screenshot({ path, scale: 'css' }); screenshots.push(path);
  };
  const noOverflow = async label => check(await app.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('dialog[open]')].every(dialog => dialog.scrollWidth <= dialog.clientWidth)), `${label}: no horizontal overflow`);
  const settled = () => app.waitForFunction(() => document.querySelector('#result-screen') && !document.querySelector('#result-screen').hidden && !document.querySelector('#result-menu').disabled);
  const approach = async (index, variant) => {
    await app.evaluate(({ index, variant }) => {
      const run = window.__starfall.state(), tower = run.beacons[index], required = window.__starfall.cargoRequired();
      window.__starfall.clearEnemies(); window.__starfall.setHealth(variant === 'critical' ? 1 : run.player.maxHp);
      window.__starfall.give(variant === 'full' ? Math.ceil(required * 1.5) : required, 0);
      window.__starfall.teleport(tower.x, tower.y);
    }, { index, variant });
  };
  const takeRelic = async () => app.locator('[data-relic]:not([data-relic="shell"])').first().tap();
  try {
    // Fixtures disable only the old four-tip onboarding. Progress remains empty,
    // so challenge access is tested against a genuinely new local career.
    await context.addInitScript(() => {
      // Browser QA explicitly exercises the portable PNG download fallback;
      // native iPhone system share sheets require physical-device validation.
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
      const key = 'starfall-courier-preferences-v1';
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ tutorialFinished: true, lantern: 'ember', route: 'meadow', focus: 'free' }));
    });
    await open();
    const firstButtons = await app.locator('#menu button:visible').evaluateAll(buttons => buttons.map(button => button.id));
    check(firstButtons.length === 3 && ['loadout-open', 'start-button', 'postoffice-open'].every(id => firstButtons.includes(id)), 'fresh first screen has exactly three actionable entrances');
    check((await app.locator('#menu-postmaster').innerText()).includes('第一次夜行') && await app.locator('#menu-postmaster svg').count() === 1, 'the postmaster has an original portrait and a truthful first-journey greeting');
    for (const id of ['settings-open', 'career-open', 'workshop-open', 'journal-open', 'daily-open', 'ghost-toggle', 'install-open']) check(!await app.locator(`#${id}`).isVisible(), `${id} is tucked inside the post office`);
    await noOverflow('430 first menu'); await capture('home-430');
    await app.locator('#loadout-open').tap();
    check(await app.locator('[data-challenge]').count() === 4 && await app.locator('[data-challenge]:disabled').count() === 4, 'all four oaths are visible but locked before the first victory');
    await app.locator('#dialog-close').tap();
    await app.locator('#postoffice-open').tap();
    for (const id of ['settings-open', 'career-open', 'workshop-open', 'journal-open', 'daily-open', 'ghost-toggle', 'install-open']) check(await app.locator(`#${id}`).isVisible(), `${id} can be found after entering the post office`);
    await app.locator('#settings-open').tap(); check(await app.locator('#metrics-open').isVisible(), 'settings still reach local statistics through the secondary entrance');
    await app.locator('#dialog-close').tap();
    await app.locator('#start-button').tap();
    await app.evaluate(() => window.__starfall.finish(false)); await settled();
    check(await app.locator('#challenge-reward').isHidden(), 'a failed first attempt grants no challenge cosmetic');
    check(await app.evaluate(key => JSON.parse(localStorage.getItem(key)).wins === 0 && !JSON.parse(localStorage.getItem(key)).challengeBest, CAREER), 'failure cannot unlock challenge access or a cosmetic');
    await app.locator('#result-menu').tap(); await app.locator('#loadout-open').tap();
    check(await app.locator('[data-challenge]:disabled').count() === 4, 'oaths remain locked after a loss'); await app.locator('#dialog-close').tap();
    checks.push('three-entry fresh menu, postmaster, secondary post office, first-win gate and no failure unlock');

    // These are real delivery triggers with deterministic resources/position.
    // The later combat victory is explicitly supplied and is not a claim of a
    // natural playthrough or human difficulty measurement.
    await app.locator('#start-button').tap();
    for (const [index, variant] of [[0, 'full'], [1, 'critical']]) {
      await approach(index, variant); await app.locator('#relic-screen').waitFor({ state: 'visible' });
      check((await state()).deliveryReplies[index] === variant, `actual pre-heal/pre-spend delivery captures ${variant}`);
      check((await app.locator('#tower-fragment').innerText()).includes('收件人回信'), 'delivery response is visible beside the relic choice');
      await takeRelic();
    }
    await approach(2, 'quiet');
    await app.waitForFunction(() => window.__starfall.audio().finaleApproach && window.__starfall.audio().finaleSources === 1, null, { polling: 16 });
    await app.locator('#pause-button').tap();
    const paused = await app.evaluate(() => ({ mode: window.__starfall.mode(), state: window.__starfall.state(), audio: window.__starfall.audio() }));
    check(paused.mode === 'pause' && !paused.audio.finaleApproach && paused.audio.finaleSources === 0, 'pausing cancels the third-tower heartbeat immediately');
    check(!paused.state.beacons[2].lit, 'the interrupted quiet window never delivers the tower early');
    await app.locator('#back-menu').tap();
    check(!(await app.evaluate(() => window.__starfall.audio())).finaleApproach, 'returning to the menu leaves no finale audio');
    await app.locator('#resume-button').tap();
    await app.evaluate(() => { const p = window.__starfall.world.gate; window.__starfall.teleport(p.x, p.y); });
    await app.waitForFunction(() => !window.__starfall.audio().finaleApproach && window.__starfall.audio().finaleSources === 0);
    await app.evaluate(() => {
      window.__v08FinaleTrace = [];
      let remaining = 220;
      const sample = () => {
        const qa = window.__starfall, audio = qa.audio();
        window.__v08FinaleTrace.push({ approach: audio.finaleApproach, sources: audio.finaleSources, bloom: audio.finaleBloomRemaining, effects: audio.effectsGain, lit: qa.state().beacons.filter(beacon => beacon.lit).length });
        if (--remaining > 0) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await approach(2, 'quiet'); await app.locator('#relic-screen').waitFor({ state: 'visible' });
    const trace = await app.evaluate(() => window.__v08FinaleTrace);
    check(trace.some(frame => frame.approach && frame.sources === 1 && frame.lit === 2), 'the real last tower enters a heartbeat-only approach while still unlit');
    check(trace.some(frame => frame.bloom > 0 && frame.sources === 0 && frame.lit === 3), 'actual final delivery releases the heartbeat and enters the measured bloom');
    const replies = (await state()).deliveryReplies;
    check(JSON.stringify(replies) === JSON.stringify(['full', 'critical', 'quiet']), 'three actual deliveries retain distinct measured quality');
    await takeRelic(); await app.locator('#pause-button').tap();
    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.setStats({ kills: 20, comboBest: 20 }); window.__starfall.finish(true); });
    await settled();
    const resultText = await app.locator('#result-rating').innerText();
    check(/[SABC] 级夜行/.test(resultText) && resultText.includes('/ 100'), 'settlement shows a measured grade with a numeric score');
    check((await app.locator('#result-hook').innerText()).includes('一颗心') && (await app.locator('#result-hook').innerText()).includes('150%'), 'settlement turns the actual critical delivery into a specific full-delivery hypothesis');
    check((await app.locator('#replay-button').innerText()).includes('满仓'), 'the primary replay action follows that specific hypothesis');
    await app.waitForFunction(() => window.__starfall.postcard().ready);
    const card = await app.evaluate(() => window.__starfall.postcard().data);
    check(card.won && /^[SABC]$/.test(card.grade) && Number.isInteger(card.ratingScore) && card.challengeLevel === 0 && card.challengeNames.length === 0, 'postcard receives the measured grade and exact ordinary rules');
    await app.locator('.postcard-panel summary').tap();
    await app.waitForFunction(() => { const image = document.querySelector('#postcard-preview'); return image.complete && image.naturalWidth === 900 && image.naturalHeight === 1200; });
    const regularDownload = app.waitForEvent('download'); await app.locator('#postcard-share').tap();
    await (await regularDownload).saveAs('./docs/v08-postcard-grade.png');
    await capture('graded-card-430');
    await app.locator('#rating-explain').tap(); check((await app.locator('#info-content').innerText()).includes('护灯'), 'rating explanation exposes the actual rubric'); await app.locator('#dialog-close').tap();
    await app.setViewportSize({ width: 320, height: 568 }); await noOverflow('320 result'); await capture('graded-result-320');
    await app.locator('#result-menu').tap();
    check((await app.locator('#menu-postmaster').innerText()).includes('一颗心'), 'the postmaster remembers the completed critical delivery');
    await noOverflow('320 returning menu'); await capture('home-320');
    checks.push('real full/critical/quiet deliveries, cancelable final heartbeat, actual bloom, graded result, factual replay hook and 900x1200 postcard');

    await app.locator('#loadout-open').tap();
    check(await app.locator('[data-challenge]:disabled').count() === 0, 'the confirmed first win opens all four oaths');
    for (const id of ['rush', 'freight', 'dash']) await app.locator(`[data-challenge="${id}"]`).tap();
    await app.locator('[data-focus="free"]').tap();
    await app.locator('#loadout-done').tap(); await app.locator('#start-button').tap();
    let challenge = await state();
    check(JSON.stringify(challenge.challenges) === JSON.stringify(['rush', 'freight', 'dash']) && challenge.workshop === '0-0-0', 'new journey captures the exact stacked rules and workshop');
    check(await app.evaluate(() => window.__starfall.cargoRequired()) === 40 && challenge.player.dashMax === 8 && (await app.locator('#timer').innerText()).startsWith('01:'), 'double cargo, double dash cooldown and ninety-second timer are active');
    await app.evaluate(() => { const site = window.__starfall.state().adventure.sites[1]; window.__starfall.clearEnemies(); window.__starfall.teleport(site.x, site.y); });
    await app.locator('#encounter-screen').waitFor({ state: 'visible' });
    check((await app.locator('[data-boon="parcel"]').innerText()).includes('3只') && (await app.locator('[data-boon="parcel"]').innerText()).includes('+20'), 'the greedy parcel reveals reward and exact three-enemy cost before acceptance');
    // Freeze only spawn timing in a valid pending checkpoint to observe all three
    // paid-for threats through reload, rather than racing a natural spawn.
    await app.evaluate(key => { const envelope = JSON.parse(localStorage.getItem(key)); envelope.state.nextSpawn = envelope.state.elapsed + 30; localStorage.setItem(key, JSON.stringify(envelope)); }, SAVE);
    await app.reload(); await app.waitForFunction(() => !!window.__starfall); await app.locator('#resume-button').tap(); await app.locator('#encounter-screen').waitFor({ state: 'visible' });
    const beforeParcel = (await state()).cargo;
    await app.locator('[data-boon="parcel"]').tap(); await app.locator('#pause-button').tap();
    challenge = await state();
    check(challenge.riskWave === 3 && challenge.cargo === beforeParcel + 20 && challenge.adventure.boons.includes('parcel'), 'accepted risk records exactly +20 cargo and three pending elite threats');
    const snapshot = { id: challenge.adventure.id, challenges: challenge.challenges, workshop: challenge.workshop, riskWave: challenge.riskWave, elapsed: challenge.elapsed, dashMax: challenge.player.dashMax, cargo: challenge.cargo };
    await context.setOffline(true); await app.close(); await open(); await app.locator('#resume-button').tap(); await app.locator('#pause-button').tap();
    const resumed = await state();
    check(resumed.adventure.id === snapshot.id && JSON.stringify(resumed.challenges) === JSON.stringify(snapshot.challenges) && resumed.workshop === snapshot.workshop && resumed.riskWave === snapshot.riskWave && resumed.player.dashMax === snapshot.dashMax && resumed.cargo === snapshot.cargo && resumed.elapsed >= snapshot.elapsed, 'offline close/reopen restores exact rules, workshop, unspent risk and resources');
    check(!await app.evaluate(key => JSON.parse(localStorage.getItem(key)).challengeBest, CAREER), 'starting an oath or taking risk does not grant an unearned cosmetic');
    await noOverflow('320 oath pause'); await capture('oath-offline-320');
    checks.push('first-victory unlock, three-rule stack, explicit greedy choice and exact offline rule/workshop/risk restoration');

    await app.locator('#continue-button').tap();
    for (const index of [0, 1, 2]) {
      await approach(index, 'full'); await app.locator('#relic-screen').waitFor({ state: 'visible' }); await takeRelic();
    }
    await app.locator('#pause-button').tap();
    await app.evaluate(() => { window.__starfall.clearEnemies(); window.__starfall.setStats({ kills: 20, comboBest: 20 }); window.__starfall.finish(true); });
    await settled();
    check(await app.evaluate(key => JSON.parse(localStorage.getItem(key)).challengeBest === 3, CAREER), 'only a confirmed three-tower oath victory banks the third cosmetic tier');
    check((await app.locator('#challenge-reward').innerText()).includes('三誓守夜人') && (await app.locator('#challenge-reward').innerText()).includes('不增加属性'), 'settlement names the earned cosmetic without a numerical reward');
    await app.waitForFunction(() => window.__starfall.postcard().ready);
    const oathCard = await app.evaluate(() => window.__starfall.postcard().data);
    check(oathCard.won && oathCard.challengeLevel === 3 && oathCard.challengeNames.length === 3, 'earned postcard carries the exact three oaths for its third-tier frame');
    await app.locator('.postcard-panel summary').tap();
    await app.waitForFunction(() => { const image = document.querySelector('#postcard-preview'); return image.complete && image.naturalWidth === 900 && image.naturalHeight === 1200; });
    await noOverflow('320 earned oath postcard'); await capture('earned-oath-card-320');
    const oathDownload = app.waitForEvent('download'); await app.locator('#postcard-share').tap();
    await (await oathDownload).saveAs('./docs/v08-postcard-three-oaths.png');
    await app.locator('#result-menu').tap(); await app.locator('#postoffice-open').tap();
    check((await app.locator('#challenge-title').innerText()).includes('三誓守夜人'), 'the post office retains the earned cosmetic after returning');
    checks.push('valid three-tower oath victory, durable third-tier honor and exact-rule graded postcard');
    check(errors.length === 0, `no browser runtime errors: ${errors.join('; ')}`);
    return { passed: true, checks, screenshots, grade: card.grade, ratingScore: card.ratingScore, finaleSamples: trace.length, restored: snapshot, note: 'Delivery and combat resources use explicit QA fixtures. This is integration validation, not natural-play balance or physical iPhone audio evidence.' };
  } catch (error) {
    if (app && !app.isClosed()) await capture('failure').catch(() => {});
    throw error;
  } finally { await context.setOffline(false); await context.close(); }
}
