async (page) => {
 const context=await page.context().browser().newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,acceptDownloads:true});
 let app=await context.newPage(); const errors=[],checks=[],SAVE='starfall-courier-run-v1',CAREER='starfall-courier-career-v1';
 const check=(v,m)=>{if(!v)throw new Error(m);};
 const keys=[SAVE,'starfall-courier-best-v1','starfall-courier-progression-v1',CAREER,'starfall-courier-nightbook-v1','starfall-courier-metrics-v1'];
 app.on('pageerror',e=>errors.push(e.message));app.on('dialog',d=>d.accept());
 try{
  await app.request.post('http://127.0.0.1:4184/__release?next=false');await app.goto('http://127.0.0.1:4184/');
  await app.waitForFunction(()=>document.querySelector('.edition').textContent.includes('007')&&document.querySelector('#pwa-status').textContent.includes('离线就绪'));
  await app.locator('#start-button').tap();
  await app.evaluate(()=>window.__starfall.offerUpgradeCards({id:'chain',rarity:'rare'},{id:'aegis',rarity:'legendary'},{id:'comet',rarity:'mythic'}));
  const previous=await app.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,localStorage.getItem(k)])),keys);
  const old=JSON.parse(previous[SAVE]).state;
  check(old.challenges===undefined&&old.workshop===undefined,'actual older journey has no invented v0.8 fields');
  const engine=await app.locator('link[rel="modulepreload"]').getAttribute('href');
  await app.evaluate(()=>navigator.serviceWorker.addEventListener('controllerchange',()=>{window.__releaseChanged=true;}));
  await app.request.post('http://127.0.0.1:4184/__release?next=true');await app.evaluate(async()=>{await(await navigator.serviceWorker.getRegistration()).update();});
  await app.waitForFunction(()=>window.__releaseChanged);await app.reload();
  await app.waitForFunction(()=>document.querySelector('.edition').textContent.includes('008')&&document.querySelector('#pwa-status').textContent.includes('离线就绪'));
  await app.locator('#resume-button').tap();await app.locator('#upgrade-screen').waitFor({state:'visible'});
  const restored=await app.evaluate(()=>window.__starfall.state());
  check(restored.adventure.id===old.adventure.id&&JSON.stringify(restored.choices)===JSON.stringify(old.choices)&&JSON.stringify(restored.choiceRarities)===JSON.stringify(old.choiceRarities),'exact journey and pending rare upgrade survive real worker update');
  check(restored.challenges===undefined&&restored.workshop===undefined,'old journey keeps original rules and unknown workshop context');
  check((await app.locator('link[rel="modulepreload"]').getAttribute('href'))===engine,'unchanged engine cache URL is reused');
  for(const key of keys.slice(1))check(await app.evaluate(({key,raw})=>localStorage.getItem(key)===raw,{key,raw:previous[key]}),'all five other data records preserved without a fabricated grade');
  await context.setOffline(true);await app.close();app=await context.newPage();app.on('pageerror',e=>errors.push(e.message));app.on('dialog',d=>d.accept());await app.goto('http://127.0.0.1:4184/');
  await app.evaluate(()=>document.fonts.ready);check(await app.evaluate(()=>[...document.fonts].some(face=>face.family.replaceAll('"','')==='Starfall Serif SC'&&face.status==='loaded')),'new Chinese font cold-loads offline');
  await app.locator('#resume-button').tap();await app.locator('[data-upgrade="chain"]').tap();check((await app.evaluate(()=>window.__starfall.state())).player.chain===3,'the old rare reward still grants its real three ranks');
  await app.locator('#pause-button').tap();await app.locator('#back-menu').tap();
  await app.locator('#postoffice-open').tap();await app.locator('#settings-open').tap();
  await app.locator('#backup-import').setInputFiles({name:'actual-v07-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({schema:'starfall-courier-backup',version:4,exportedAt:new Date().toISOString(),values:previous}))});
  await app.waitForFunction(()=>document.querySelector('#backup-message').textContent.includes('备份已导入'));
  check(await app.evaluate(key=>JSON.parse(localStorage.getItem(key)||'{"runs":0}').runs===0,CAREER),'old backup restores without retroactive rating/cosmetic history');
  const downloading=app.waitForEvent('download');await app.locator('#backup-export').tap();await downloading;
  const backup=JSON.parse(await app.locator('#backup-text').inputValue());check(backup.version===4&&Object.keys(backup.values).length===6,'six-key backup contract remains unchanged');
  await app.locator('#dialog-close').tap();await app.screenshot({path:'./docs/v08-offline-update.png',scale:'css'});
  const cache=await app.evaluate(async()=>{const names=(await caches.keys()).filter(k=>k.startsWith('starfall-courier-'));return await Promise.all(names.map(async name=>({name,files:(await(await caches.open(name)).keys()).length})));});
  check(cache.length===1&&cache[0].files===12,'single complete twelve-file offline cache');check(!errors.length,errors.join('; '));
  checks.push('published v0.7 to v0.8 actual worker migration','pending rarity, all six records and engine URL preserved','old run remains outside new challenges and unknown workshop','offline cold-open, font and exact old reward','v0.7 six-key backup accepted without invented grades');return{passed:true,checks,cache};
 }finally{await context.setOffline(false);await context.close();}
}
