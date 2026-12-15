import Phaser from 'phaser';
import './style.css';
import './progression.css';
import './voyage.css';
import './expedition.css';
import './woodland.css';
import './typography.css';
import './echo.css';
import './accessibility.css';
import './revisit.css';
import { CHALLENGES, CHALLENGE_IDS, normalizeChallengeIds, challengeLevel, runDuration, type ChallengeId } from './challenges';
import { appraiseRun, revisitHook, postmasterLine, challengeCosmetic, type RevisitHook } from './appraisal';
import { postmasterMarkup } from './postoffice';
import { renderLayout } from './render-quality';
import { createRun, step, chooseUpgrade, chooseRelic, chooseBoon, dismissEncounter, boonPreview, rerollUpgrades, upgradePreview, objective, serializeRun, resumeRun, UPGRADES, UPGRADE_MAX_RANKS, UPGRADE_RARITIES, WORLD, cargoRequired, parseProgression, settleRun, buyProgressionUpgrade, PROGRESSION_UPGRADES, type ProgressionId, type Run, type Input, type UpgradeId, type UpgradeRarityId, firstNightReflection, deliveryReplyText, finalTowerApproach } from './simulation';
import { LANTERNS, ROUTES, RELICS, AWAKENINGS, type LanternId, type RouteId, type RelicId, type AwakeningId } from './expedition';
import { FOCUSES, BOONS, focusSkillIds, type FocusId, type BoonId } from './adventure';
import { CAREER, ACHIEVEMENTS, parseCareer, recordRun, selectTitle, type AchievementId, type CareerSummary } from './career';
import { careerMarkup } from './career-view';
import { SAVE, BEST, PROFILE, read, write, writeCheckpoint, exportBackup, importBackup } from './storage';
import { setupPwa } from './pwa';
import { MeadowScene } from './scene';
import { activateAudio, setAudio, setVolume, setAmbienceEnabled, setSceneActive, sound, audioDiagnostics, setBattleIntensity, setAudioDucked, setDeliveryStage, setAudioBackground, setFinaleApproach, completeFinale } from './audio';
import { TouchFeedback } from './feel';
import { NIGHTBOOK, LETTERS, parseNightbook, localDateKey, dailySeed, beginTrail, sampleTrail, recordNightbook, letterFragments, postcardNote, closingNote } from './nightbook';
import { METRICS, parseMetrics, beginMetrics, recordRelicChoice, recordSession, metricsMarkup } from './telemetry';
import { createPostcard, postcardFilename, shareOrDownloadPostcard, type PostcardData } from './postcard';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PREFERENCES = 'starfall-courier-preferences-v1';
let selectedLantern: LanternId = 'ember', selectedRoute: RouteId = 'meadow', selectedFocus: FocusId = 'storm';
let muted = false, ambienceOn = true, audioVolume = .82, storageWarning = false;
let dailyMode = false, ghostOn = true, hapticsOn = true, tutorialFinished = false;
let highContrast = false, leftHanded = false;
let selectedChallenges: ChallengeId[] = [];
let nextJourneyHook: RevisitHook | null = null;
try {
  const saved = JSON.parse(read(PREFERENCES) || '{}');
  if (Object.hasOwn(LANTERNS, saved.lantern)) selectedLantern = saved.lantern;
  if (Object.hasOwn(ROUTES, saved.route)) selectedRoute = saved.route;
  if (Object.hasOwn(FOCUSES, saved.focus)) selectedFocus = saved.focus;
  muted = saved.muted === true;
  ambienceOn = saved.ambience !== false;
  if (Number.isFinite(saved.volume)) audioVolume = Math.max(0, Math.min(1, saved.volume));
  dailyMode = saved.daily === true; ghostOn = saved.ghost !== false; hapticsOn = saved.haptics !== false; tutorialFinished = saved.tutorialFinished === true;
  highContrast = saved.highContrast === true; leftHanded = saved.leftHanded === true;
  selectedChallenges = normalizeChallengeIds(saved.challenges);
} catch { /* Defaults remain valid when preferences were cleared or corrupted. */ }
setAudio(!muted); setVolume(audioVolume); setAmbienceEnabled(ambienceOn);
let profile = parseProgression(read(PROFILE));
let career = parseCareer(read(CAREER));
let nightbook = parseNightbook(read(NIGHTBOOK));
let metrics = parseMetrics(read(METRICS));
const touchFeedback = new TouchFeedback();
let postcardBlob: Blob | null = null, postcardData: PostcardData | null = null, postcardUrl = '', postcardTicket = 0;
let run = createRun(Date.now() >>> 0, profile);
let mode: 'menu' | 'playing' | 'pause' | 'upgrade' | 'relic' | 'encounter' | 'result' = 'menu';
let dash = false, hudTime = 0, saveTime = 0, toastTimer = 0, pickupTimer = 0, earnedStamps = 0;
let shownChoices = '';
let noticedStage = 0, settlementEndedAt = '', newAchievements: AchievementId[] = [];
const keys = new Set<string>();
function settledReceipt(id: string): boolean {
  return parseProgression(read(PROFILE)).lastSettledRunId === id
    || parseCareer(read(CAREER)).recordedRunIds.includes(id)
    || parseMetrics(read(METRICS)).completedIds.includes(id);
}
function checkpoint() {
  if (run.status !== 'playing' || mode === 'menu') return true;
  // A second tab can keep a stale in-memory copy after another tab settles it.
  if (settledReceipt(run.adventure.id)) return true;
  nightbook = sampleTrail(nightbook, run);
  const saved = writeCheckpoint(serializeRun(run), JSON.stringify(nightbook), undefined, JSON.stringify(metrics));
  if (!saved && !storageWarning) { storageWarning = true; toast('本机存储暂不可用，请暂停并导出当前旅程'); }
  return saved;
}
function rememberPreferences() { write(PREFERENCES, JSON.stringify({ lantern: selectedLantern, route: selectedRoute, focus: selectedFocus, challenges: selectedChallenges, muted, ambience: ambienceOn, volume: audioVolume, daily: dailyMode, ghost: ghostOn, haptics: hapticsOn, tutorialFinished, highContrast, leftHanded })); }
function applyAccessibility() { document.body.classList.toggle('high-contrast', highContrast); document.body.classList.toggle('left-handed', leftHanded); }
applyAccessibility();
function resetInput() { keys.clear(); dash = false; scene.resetInput(); }
function syncFinale() {
  const tower = run.beacons.find(beacon => !beacon.lit);
  setFinaleApproach(mode === 'playing' && finalTowerApproach(run) && !!tower && tower.progress >= .25);
}
function showMode(next: typeof mode) {
  if (mode === 'result' && next !== 'result') clearPostcard();
  mode = next;
  setSceneActive(next === 'playing');
  setAudioDucked(['upgrade', 'relic', 'encounter'].includes(next));
  if (next !== 'playing') { setBattleIntensity(0); $('critical-vignette').hidden = true; }
  $('menu').hidden = next !== 'menu'; $('masthead').hidden = next !== 'menu';
  $('hud').hidden = next === 'menu' || next === 'result';
  $('pause-screen').hidden = next !== 'pause'; $('upgrade-screen').hidden = next !== 'upgrade'; $('result-screen').hidden = next !== 'result';
  $('relic-screen').hidden = next !== 'relic';
  $('encounter-screen').hidden = next !== 'encounter';
  if (next === 'result') $('result-screen').scrollTop = 0;
  $('hud').classList.toggle('choosing', next === 'upgrade' || next === 'relic' || next === 'encounter');
  if (next !== 'playing') { resetInput(); scene.pauseFeedback(); }
}
function toast(message: string) {
  $('toast').textContent = message; $('toast').classList.add('show');
  window.clearTimeout(toastTimer); toastTimer = window.setTimeout(() => $('toast').classList.remove('show'), 2600);
}
function showPickupFeedback(cargo: number, xp: number) {
  const note = $('pickup-note');
  note.textContent = [cargo > 0 ? `货物 +${cargo}` : '', xp > 0 ? `经验 +${xp}` : ''].filter(Boolean).join(' · ');
  note.hidden = false;
  note.classList.add('visible');
  window.clearTimeout(pickupTimer);
  pickupTimer = window.setTimeout(() => { note.classList.remove('visible'); note.hidden = true; }, 1100);
}
function updateHUD() {
  const p = run.player, goal = objective(run);
  $('hearts').innerHTML = p.maxHp > 9 ? `<span>♥</span><b>${p.hp}<i>/ ${p.maxHp}</i></b>` : `<span>${'♥'.repeat(Math.max(0, p.hp))}</span><span class="empty">${'♡'.repeat(Math.max(0, p.maxHp - p.hp))}</span>`;
  $('hearts').setAttribute('aria-label', `生命 ${p.hp}/${p.maxHp}`);
  const remaining = Math.max(0, Math.ceil(runDuration(run) - run.elapsed));
  $('timer').textContent = `${Math.floor(remaining / 60).toString().padStart(2, '0')}:${(remaining % 60).toString().padStart(2, '0')}`;
  $('timer').style.color = remaining < 30 ? 'var(--coral)' : '';
  $('cargo').textContent = `✦ ${run.cargo}`;
  $('cargo').setAttribute('aria-label', `星光货物 ${run.cargo}`);
  $('objective').textContent = goal.title;
  $('objective-detail').textContent = run.lessons && !run.lessons.attack ? run.lessons.gift ? '沿小路出发，留意夜色中的动静' : '先收下脚边的一点星光' : goal.detail;
  $('beacon-count').textContent = `灯塔 ${run.beacons.filter(b => b.lit).length}/3`;
  $('level').textContent = `LV. ${run.level}`; $('xp-count').textContent = `经验 ${run.xp}/${run.nextXp}`;
  $('xp-count').setAttribute('aria-label', `升级经验 ${run.xp}/${run.nextXp}`);
  $('xp-track').setAttribute('aria-valuemax', String(run.nextXp));
  $('xp-track').setAttribute('aria-valuenow', String(Math.min(run.nextXp, run.xp)));
  $('xp-fill').style.width = `${Math.min(100, run.xp / run.nextXp * 100)}%`;
  const skillRanks = (Object.keys(run.upgrades) as UpgradeId[]).filter(id => (run.upgrades[id] ?? 0) > 0);
  $('upgrade-icons').textContent = skillRanks.slice(-5).map(id => `${UPGRADES[id].icon}${run.upgrades[id]}`).join(' ');
  $('upgrade-icons').setAttribute('aria-label', skillRanks.map(id => `${UPGRADES[id].name} ${run.upgrades[id]}阶`).join('、') || '尚未获得技能');
  $('dash-label').textContent = p.dashCooldown > .05 ? `${p.dashCooldown.toFixed(1)}s` : '闪避';
  $('dash-button').classList.toggle('cooling', p.dashCooldown > .05);
  $('aegis-status').hidden = p.aegis < 1;
  if (p.aegis > 0) $('aegis-status').textContent = p.aegisCooldown > .05 ? `⬡ 护灯 ${Math.ceil(p.aegisCooldown)}s` : '⬡ 护灯就绪';
  $('combo-meter').hidden = run.combo < 2;
  if (run.combo >= 2) {
    $('combo-count').textContent = `✦ ${run.combo} 连击`;
    $('combo-fill').style.width = `${run.comboTimer / 4 * 100}%`;
    $('combo-reward').textContent = '4 秒内续杀 · 每 5 连杀 +2 星光';
  }
  const d = Math.hypot(goal.target.x - p.x, goal.target.y - p.y);
  $('direction').hidden = d < 160 || !(run.cargo >= cargoRequired(run) || run.bossSpawned || run.lessons?.delivery && !run.beacons.some(beacon => beacon.lit));
  $('direction-arrow').style.transform = `rotate(${Math.atan2(goal.target.y - p.y, goal.target.x - p.x)}rad)`;
  $('direction-distance').textContent = `${Math.round(d / 10)}m`;
  const boss = run.enemies.find(enemy => enemy.kind === 'boss');
  $('boss-bar').hidden = !boss;
  if (boss) {
    const bar = $<HTMLProgressElement>('boss-progress'); bar.max = boss.maxHp; bar.value = Math.max(0, boss.hp);
    $('boss-hp').textContent = `${Math.ceil(boss.hp / boss.maxHp * 100)}%`;
    const phase = boss.hp / boss.maxHp <= .6 ? '月蚀形态' : '夜巡者';
    $('boss-label').textContent = boss.attack <= .75 ? `${phase} · 蓄力` : phase;
    $('boss-bar').classList.toggle('telegraph', boss.attack <= .75);
  } else $('boss-bar').classList.remove('telegraph');
  $('hud').classList.toggle('has-boss', !!boss);
  $('awakening-strip').hidden = run.expedition.awakenings.length === 0;
  const awakeLabel = run.expedition.awakenings.map(id => `${AWAKENINGS[id].icon} ${AWAKENINGS[id].name}`).join(' · ');
  if ($('awakening-strip').textContent !== awakeLabel) $('awakening-strip').textContent = awakeLabel;
  const stage = run.bossSpawned ? '最后一程' : run.elapsed >= 45 ? '夜潮涌动 · 双倍增援' : run.elapsed >= 22 ? '雾色渐浓 · 吐雾者出没' : '初入夜路';
  $('phase-label').textContent = stage + (run.challenges?.length ? ` · ${run.challenges.length}重誓约` : '');
  $('elite-warning').hidden = run.bossSpawned || run.expedition.nextElite - run.elapsed > 2.2 || run.expedition.nextElite <= run.elapsed;
  const mapPlayer = document.getElementById('map-player')!;
  mapPlayer.setAttribute('cx', String(p.x / 10)); mapPlayer.setAttribute('cy', String(p.y / 10));
  const beaconsMarkup = run.beacons.map(beacon => `<circle cx="${beacon.x / 10}" cy="${beacon.y / 10}" r="4" class="${beacon.lit ? 'lit' : ''}"/>`).join('');
  const sitesMarkup = run.adventure.sites.map(site => `<path d="M${site.x / 10} ${site.y / 10 - 3}l3 3-3 3-3-3z" class="${site.claimed ? 'claimed' : ''}"/>`).join('');
  if ($('map-beacons').dataset.markup !== beaconsMarkup) { $('map-beacons').innerHTML = beaconsMarkup; $('map-beacons').dataset.markup = beaconsMarkup; }
  if ($('map-sites').dataset.markup !== sitesMarkup) { $('map-sites').innerHTML = sitesMarkup; $('map-sites').dataset.markup = sitesMarkup; }
  const nearby = run.adventure.sites.find(site => !site.claimed && Math.hypot(site.x - p.x, site.y - p.y) < 105);
  $('nearby-hint').hidden = !nearby || mode !== 'playing';
  if (nearby) $('nearby-hint').textContent = `${nearby.kind === 'spring' ? '♧ 月露驿亭' : '✧ 观星碑'} · 靠近后松手停留 · 可绕过`;
}
function resumeAction() {
  void activateAudio();
  if (run.adventure.boonChoices.length) { showEncounter(); return; }
  if (run.expedition.relicChoices.length) { showRelics(); return; }
  if (run.choices.length) { showUpgrades(); return; }
  showMode('playing'); checkpoint(); updateHUD();
}
function showEncounter() {
  showMode('encounter');
  const identity = `encounter:${run.adventure.pendingSite}:${run.adventure.boonChoices.join(',')}`;
  if (shownChoices === identity) return;
  shownChoices = identity;
  const site = run.adventure.sites.find(item => item.id === run.adventure.pendingSite);
  $('encounter-title').textContent = site?.kind === 'spring' ? '月露驿亭，为你留了一盏茶' : '观星碑，回响着未寄出的信';
  $('encounter-copy').textContent = '选择一份馈赠 · 世界与计时都已暂停';
  $('encounter-options').innerHTML = run.adventure.boonChoices.map(id => `<button class="encounter-card ${id === 'parcel' ? 'risk-card' : ''}" data-boon="${id}" style="--item-color:${BOONS[id].color}"><span>${BOONS[id].icon}</span><small>${id === 'parcel' ? '有代价的邮包 · 可不领取' : '夜路奇遇'}</small><strong>${BOONS[id].name}</strong><p>${boonPreview(run, id)}</p><i>${id === 'parcel' ? '接受收益与风险 ↗' : '收下馈赠 ↗'}</i></button>`).join('');
  $('encounter-options').querySelectorAll<HTMLButtonElement>('[data-boon]').forEach(button => button.addEventListener('click', () => {
    if (!chooseBoon(run, button.dataset.boon as BoonId)) return;
    shownChoices = ''; sound('relic'); if (button.dataset.boon === 'parcel') toast('邮包已收下 · +20货物，接下来3只夜兽变强'); checkpoint(); resumeAction();
  }));
  checkpoint(); updateHUD();
}
function showRelics() {
  showMode('relic');
  const fragments = letterFragments(run);
  const currentFragment = [...fragments].sort((a, b) => Math.hypot(run.beacons[a.index].x - run.player.x, run.beacons[a.index].y - run.player.y) - Math.hypot(run.beacons[b.index].x - run.player.x, run.beacons[b.index].y - run.player.y))[0];
  $('tower-fragment').textContent = currentFragment ? `灯塔手记 ${fragments.length}/3 · ${currentFragment.text}${currentFragment.reply ? `\n收件人回信：${currentFragment.reply}` : ''}` : '';
  const identity = `relic:${run.expedition.relicChoices.join(',')}`;
  if (shownChoices === identity) return;
  shownChoices = identity;
  $('relic-options').innerHTML = run.expedition.relicChoices.map(id => {
    const relic = RELICS[id];
    return `<button class="relic-card" data-relic="${id}" style="--relic-color:${relic.color}"><span class="relic-icon">${relic.icon}</span><small>灯塔遗物</small><strong>${relic.name}</strong><span>${relic.description}</span><b>收下这份星光 ↗</b></button>`;
  }).join('');
  $('relic-options').querySelectorAll<HTMLButtonElement>('[data-relic]').forEach(button => button.addEventListener('click', () => {
    const offered = [...run.expedition.relicChoices], selected = button.dataset.relic as RelicId;
    if (!chooseRelic(run, selected)) return;
    metrics = recordRelicChoice(metrics, run.adventure.id, run.beacons.filter(beacon => beacon.lit).length, offered, selected).metrics;
    shownChoices = ''; sound('relic'); checkpoint(); resumeAction();
  }));
  checkpoint();
}
function showUpgrades() {
  showMode('upgrade');
  const identity = `${run.level}:${run.choices.map(id => `${id}-${run.choiceRarities[id] ?? 'common'}`).join(',')}`;
  if (shownChoices === identity) return;
  shownChoices = identity;
  $('upgrade-level').textContent = `LEVEL ${run.level} · 选择一项`;
  $<HTMLButtonElement>('reroll-button').disabled = run.expedition.rerolls <= 0;
  $('reroll-button').textContent = run.expedition.rerolls > 0 ? `↻ 重抽 · 剩余 ${run.expedition.rerolls} 次` : '本次夜行的重抽已用完';
  $('rarity-guide').innerHTML = UPGRADE_RARITIES.map(rarity => `<span style="--rarity-color:${rarity.color}">${rarity.name} ${rarity.weight}%</span>`).join('<i>·</i>');
  $('upgrade-options').innerHTML = run.choices.map(id => {
    const item = UPGRADES[id];
    const rarity = UPGRADE_RARITIES.find(tier => tier.id === run.choiceRarities[id]) ?? UPGRADE_RARITIES[0];
    const rankGain = Math.min(rarity.rankGain, UPGRADE_MAX_RANKS[id] - (run.upgrades[id] ?? 0));
    const newSkill = ['pierce', 'chain', 'aegis', 'comet'].includes(id) && !(run.upgrades[id] ?? 0);
    const currentRank = run.upgrades[id] ?? 0;
    const guided = focusSkillIds(run.adventure.focus).includes(id) && currentRank < 2;
    return `<button class="upgrade-card ${guided ? 'guided' : ''}" data-upgrade="${id}" data-rarity="${rarity.id}" style="--gift-color:${item.color};--rarity-color:${rarity.color}"><span class="gift-icon">${item.icon}</span><span class="upgrade-labels"><span class="rarity-badge">${rarity.name} · ${currentRank}→${currentRank + rankGain}</span>${guided ? '<span class="skill-badge">流派指引</span>' : newSkill ? '<span class="skill-badge">新技能</span>' : ''}</span><strong>${item.name}</strong><span class="gift-sub">${item.sub}</span><span class="gift-description">${upgradePreview(run, id)}</span><span class="choice-arrow">↗</span></button>`;
  }).join('');
  $('upgrade-options').querySelectorAll<HTMLButtonElement>('[data-upgrade]').forEach(button => button.addEventListener('click', () => {
    const previous = [...run.expedition.awakenings];
    if (!chooseUpgrade(run, button.dataset.upgrade as UpgradeId)) return;
    resumeAction(); checkpoint();
    const awakened = run.expedition.awakenings.find(id => !previous.includes(id));
    if (awakened) { toast(`${AWAKENINGS[awakened].icon} 组合觉醒 · ${AWAKENINGS[awakened].name}`); sound('awakening'); }
  }));
  sound('level'); checkpoint();
}
function finish() {
  if (settledReceipt(run.adventure.id)) {
    run.rewardClaimed = true;
    profile = parseProgression(read(PROFILE)); career = parseCareer(read(CAREER));
    nightbook = parseNightbook(read(NIGHTBOOK)); metrics = parseMetrics(read(METRICS));
    if (mode === 'result') return;
    nextJourneyHook = null; showMode('result'); clearPostcard();
    $('result-label').textContent = 'ALREADY RECORDED'; $('result-title').textContent = '这趟夜行，已经记下';
    $('result-copy').textContent = '另一页面已经完成结算，邮票与记录只记一次。';
    $('result-rating').hidden = true; document.querySelector<HTMLElement>('.result-stats')!.hidden = true;
    $('result-hook').textContent = '信已收好。从起点出发，再写一段新夜路。';
    $('replay-button').innerHTML = '<span>开启另一趟夜行</span><span>↗</span>';
    for (const id of ['first-night-reflection', 'challenge-reward', 'result-new-stars', 'result-letter']) $(id).hidden = true;
    $('build-summary').textContent = ''; $('result-earnings').textContent = '奖励已记入生涯';
    for (const id of ['replay-button', 'result-menu', 'result-workshop', 'result-career']) $<HTMLButtonElement>(id).disabled = false;
    updateMenu(); return;
  }
  $('result-rating').hidden = false; document.querySelector<HTMLElement>('.result-stats')!.hidden = false;
  const win = run.status === 'won';
  const nextProfile = parseProgression(read(PROFILE));
  run.rewardClaimed = nextProfile.lastSettledRunId === run.adventure.id;
  const payout = settleRun(run, nextProfile);
  if (payout > 0) earnedStamps = payout;
  const appraisal = appraiseRun(run);
  const score = Math.max(0, run.delivered * 10 + run.kills * 3 + run.expedition.eliteKills * 40 + run.expedition.awakenings.length * 100 + (win ? 1000 + Math.floor(runDuration(run) - run.elapsed) * 3 : 0));
  settlementEndedAt ||= new Date().toISOString();
  const summary: CareerSummary = {
    id: run.adventure.id, endedAt: settlementEndedAt, result: win ? 'won' : 'lost',
    lantern: run.expedition.lantern, route: run.expedition.route,
    elapsed: Math.min(runDuration(run), run.elapsed), score, kills: run.kills, level: run.level,
    beacons: run.beacons.filter(beacon => beacon.lit).length, eliteKills: run.expedition.eliteKills,
    comboBest: run.comboBest, relics: [...run.expedition.relics], awakenings: [...run.expedition.awakenings],
    upgrades: { ...run.upgrades }, focus: run.adventure.focus, encounters: run.adventure.boons.length,
    grade: appraisal.grade, ratingScore: appraisal.score, damageTaken: run.adventure.damageTaken,
    deliveryReplies: run.deliveryReplies ? [...run.deliveryReplies] : [null, null, null], challenges: [...(run.challenges ?? [])],
    ...(run.workshop ? { workshop: run.workshop } : {})
  };
  const existingCareer = parseCareer(read(CAREER));
  nextJourneyHook = revisitHook(run, existingCareer);
  const recorded = recordRun(existingCareer, summary);
  const canRecord = recorded.recorded || existingCareer.recordedRunIds.includes(summary.id);
  for (const id of recorded.added) if (!newAchievements.includes(id)) newAchievements.push(id);
  const previousBest = Number(read(BEST)) || 0;
  const proposedBook = recordNightbook(nightbook, run);
  const proposedMetrics = recordSession(metrics, run);
  const stored = canRecord ? importBackup(JSON.stringify({ schema: 'starfall-courier-backup', version: 4, exportedAt: settlementEndedAt,
    values: { [SAVE]: null, [PROFILE]: JSON.stringify(nextProfile), [CAREER]: JSON.stringify(recorded.career), [BEST]: String(Math.max(previousBest, score)), [NIGHTBOOK]: JSON.stringify(proposedBook.nightbook), [METRICS]: JSON.stringify(proposedMetrics.metrics) }
  })) : { ok: false, message: '生涯记录未通过校验或记录空间已满，本局暂未结算。请保留备份。' };
  const banked = stored.ok;
  if (banked) { profile = nextProfile; career = recorded.career; nightbook = proposedBook.nightbook; metrics = proposedMetrics.metrics; }
  else run.rewardClaimed = parseProgression(read(PROFILE)).lastSettledRunId === run.adventure.id;
  showMode('result');
  for (const id of ['replay-button', 'result-menu', 'result-workshop', 'result-career']) $<HTMLButtonElement>(id).disabled = !banked;
  $('result-mark').textContent = win ? '✧' : '☾';
  $('result-label').textContent = win ? 'DELIVERED BEFORE DAWN' : 'THE NIGHT REMEMBERS';
  $('result-title').textContent = win ? '整片夜空，都亮了' : run.player.hp <= 0 ? '今晚，先歇一歇' : '天亮了，明夜再会';
  const focus = FOCUSES[run.adventure.focus];
  const recap = firstNightReflection(run);
  $('first-night-reflection').hidden = !recap; $('first-night-reflection').textContent = recap ?? '';
  $('result-copy').textContent = win ? '最后一封信已送达。今夜的章，属于你。' : `${run.beacons.filter(beacon => beacon.lit).length}/3座灯塔 · ${Math.round(run.elapsed)}秒夜行。灯还在，歇好再走。`;
  $('result-hook').textContent = nextJourneyHook.text;
  $('replay-button').innerHTML = `<span>${nextJourneyHook.actionLabel}</span><span>↗</span>`;
  $('result-rating').innerHTML = `<div class="grade-stamp grade-${appraisal.grade}">${appraisal.grade}<small>NIGHT POST</small></div><div><strong>${appraisal.grade} 级夜行 · ${appraisal.score} / 100</strong><p>${appraisal.parts.map(part => `${part.label} ${part.points}/${part.max}`).join(' · ')}</p><button id="rating-explain" class="rating-explain">这一枚章怎样评定？</button></div>`;
  $('rating-explain').addEventListener('click', openRatingGuide);
  const cleared = run.status === 'won' ? challengeLevel(run.challenges) : 0;
  const newHonor = banked && cleared > (existingCareer.challengeBest ?? 0);
  $('challenge-reward').hidden = !newHonor;
  $('challenge-reward').textContent = newHonor ? `誓约已成 · 解锁「${challengeCosmetic(cleared).title}」与${challengeCosmetic(cleared).frameName}。只作外观，不增加属性。` : '';
  $('result-beacons').textContent = String(run.beacons.filter(beacon => beacon.lit).length);
  $('result-kills').textContent = String(run.kills);
  $('result-time').textContent = `${Math.floor(run.elapsed / 60)}:${Math.floor(run.elapsed % 60).toString().padStart(2, '0')}`;
  $('build-summary').innerHTML = `<div class="result-route">${LANTERNS[run.expedition.lantern].name} · ${ROUTES[run.expedition.route].name} · ${focus.name}<br>精英击退 ${run.expedition.eliteKills} · 奇遇 ${run.adventure.boons.length}/2 · 受伤 ${run.adventure.damageTaken}次</div><div>${(Object.keys(run.upgrades) as UpgradeId[]).map(id => `${UPGRADES[id].icon} ${UPGRADES[id].name} ${run.upgrades[id]}阶`).join(' · ') || '第一次夜行，也是一段值得记住的路。'}</div><div class="result-relics">${run.expedition.relics.map(id => `${RELICS[id].icon} ${RELICS[id].name}`).join(' · ')}</div>${run.expedition.awakenings.length ? `<div class="result-awakenings">${run.expedition.awakenings.map(id => `✧ ${AWAKENINGS[id].name}`).join(' · ')}</div>` : ''}${banked && newAchievements.length ? `<div class="result-achievements">新成就 · ${newAchievements.map(id => `${ACHIEVEMENTS[id].icon} ${ACHIEVEMENTS[id].name}`).join(' · ')}</div>` : ''}`;
  $('result-earnings').innerHTML = banked ? `<span>本次邮票</span><strong>+ ${earnedStamps} ✦</strong><small>存下 ${profile.stamps} 枚 · 连杀最高 ${run.comboBest}</small>` : `<span>${canRecord ? '保存未完成 · 奖励尚未到账' : '生涯记录未能保存 · 奖励尚未到账'}</span><strong>待保存 + ${earnedStamps} ✦</strong><small>上一份继续存档已保留。请重试保存，或重开后继续上次旅程。</small><button id="result-save-retry" class="reroll-button">重试保存奖励 ↻</button>`;
  $('result-new-stars').hidden = !banked || newAchievements.length === 0;
  $('result-new-stars').textContent = `✧ 新成就 · ${newAchievements.map(id => ACHIEVEMENTS[id].name).join(' · ')}`;
  document.getElementById('result-save-retry')?.addEventListener('click', finish);
  $('result-letter').hidden = !banked || !win || !nightbook.unlockedLetters.includes(run.expedition.lantern);
  $('result-letter').textContent = `已收藏《${LETTERS[run.expedition.lantern].title}》 · 在星光手册中读信`;
  if (banked) preparePostcard(); else clearPostcard();
  updateMenu();
  sound(win ? 'win' : 'lose');
}
function tick(dt: number, input: Input) {
  if (mode !== 'playing') return;
  const x = (keys.has('ArrowRight') || keys.has('d') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('a') ? 1 : 0);
  const y = (keys.has('ArrowDown') || keys.has('s') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('w') ? 1 : 0);
  syncFinale();
  step(run, { x: x || input.x, y: y || input.y, dash }, dt); dash = false;
  nightbook = sampleTrail(nightbook, run);
  if (!tutorialFinished && run.lessons && Object.values(run.lessons).every(Boolean)) { tutorialFinished = true; rememberPreferences(); }
  const collected = run.events.filter(event => event.kind === 'pickup');
  if (collected.length) showPickupFeedback(collected.reduce((sum, event) => sum + (event.cargo ?? 0), 0), collected.reduce((sum, event) => sum + (event.xp ?? 0), 0));
  for (const e of run.events) {
    if (e.kind === 'deliver') { if (run.beacons.every(beacon => beacon.lit)) completeFinale(); setDeliveryStage(Math.max(0, run.beacons.filter(b => b.lit).length - 1)); toast(`灯塔已点亮 ${run.beacons.filter(b => b.lit).length}/3 · 收到一页手记`); }
    if (e.kind === 'lesson') {
      if (e.id === 'boss-warning') toast('夜巡者正在蓄力 · 首轮光弹会稍慢，向侧面走再闪避');
      if (e.id === 'attack') toast('灯火会自动攻击 · 移动躲开夜兽');
      if (e.id === 'delivery') toast('星光快够了 · 沿金色指引靠近灯塔送达');
      if (e.id === 'dash') { toast(`攻击快到了 · 点${leftHanded ? '左' : '右'}下角闪避`); $('dash-button').classList.add('first-threat'); }
    }
    if (e.kind === 'dash') $('dash-button').classList.remove('first-threat');
    if (e.kind === 'boss' && !run.events.some(event => event.kind === 'lesson' && event.id === 'boss-warning')) toast(run.bossDefeated ? '夜巡者已离去 · 回到中央信箱！' : '夜巡者出现 · 保持移动！');
    if (e.kind === 'combo') { toast(`✦ ${run.combo} 连杀 · 额外 +2 星光`); sound('combo'); }
    if (e.kind === 'boon' && e.id === 'parcel') toast('邮包已收下 · +20货物，接下来3只夜兽将精英化');
    if (e.kind === 'ward') toast('灯罩护符替你挡下了攻击');
  }
  syncFinale();
  if (run.status !== 'playing') { finish(); return; }
  if (run.adventure.boonChoices.length) { showEncounter(); updateHUD(); return; }
  if (run.expedition.relicChoices.length) { showRelics(); updateHUD(); return; }
  if (run.choices.length) { showUpgrades(); updateHUD(); return; }
  const stage = run.elapsed >= 45 ? 2 : run.elapsed >= 22 ? 1 : 0;
  if (stage > noticedStage) { noticedStage = stage; toast(stage === 1 ? '雾色渐浓 · 吐雾者开始出现' : '夜潮涌动 · 增援加快，留意星图与闪避'); }
  hudTime += dt; saveTime += dt;
  if (hudTime >= .08) { updateHUD(); hudTime = 0; }
  if (saveTime >= 3) { checkpoint(); saveTime = 0; }
}
const scene = new MeadowScene({ state: () => run, active: () => mode === 'playing', tick, effect: sound,
  moving: () => { $('move-hint').style.opacity = '0'; }, pressure: setBattleIntensity,
  critical: value => { $('critical-vignette').hidden = !value; },
  touch: kind => { touchFeedback.pulse(kind, hapticsOn && !['menu', 'pause', 'result'].includes(mode) && !document.hidden, navigator.vibrate ? duration => navigator.vibrate(duration) : undefined, Date.now()); },
  trail: () => ghostOn ? nightbook.lastTrail : null,
  contrast: () => highContrast
});
const measureWorld = () => {
  const bounds = $('world').getBoundingClientRect();
  return renderLayout(bounds.width, bounds.height, window.devicePixelRatio);
};
let renderSize = measureWorld();
const game = new Phaser.Game({
  type: Phaser.AUTO, parent: 'world', backgroundColor: '#19272a',
  scale: { mode: Phaser.Scale.NONE, width: renderSize.backingWidth, height: renderSize.backingHeight, zoom: renderSize.scaleZoom, autoRound: false, autoCenter: Phaser.Scale.CENTER_BOTH },
  render: { antialias: true, pixelArt: false, powerPreference: 'low-power' },
  input: { activePointers: 3 }, audio: { noAudio: true }, fps: { target: 30, limit: 30, smoothStep: false }, scene: [scene]
});
let resizeFrame = 0;
const resizeWorld = () => {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(() => {
    const next = measureWorld();
    if (next.backingWidth === renderSize.backingWidth && next.backingHeight === renderSize.backingHeight && next.scaleZoom === renderSize.scaleZoom) return;
    renderSize = next;
    game.scale.setZoom(next.scaleZoom);
    game.scale.resize(next.backingWidth, next.backingHeight);
    scene.resetInput();
  });
};
window.addEventListener('resize', resizeWorld);
window.visualViewport?.addEventListener('resize', resizeWorld);
game.events.once(Phaser.Core.Events.DESTROY, () => {
  cancelAnimationFrame(resizeFrame);
  window.removeEventListener('resize', resizeWorld);
  window.visualViewport?.removeEventListener('resize', resizeWorld);
});
function start(restore = false) {
  activateAudio();
  profile = parseProgression(read(PROFILE));
  career = parseCareer(read(CAREER));
  setFinaleApproach(false);
  const restored = restore ? resumableSave() : null;
  nightbook = parseNightbook(read(NIGHTBOOK)); metrics = parseMetrics(read(METRICS));
  const day = dailyMode ? localDateKey() : null;
  run = restored ?? createRun(day ? dailySeed(day) : Date.now() >>> 0, profile, { lantern: selectedLantern, route: selectedRoute, focus: selectedFocus, runId: crypto.randomUUID(), tutorial: !tutorialFinished, firstJourney: profile.runs === 0, challenges: career.wins > 0 ? selectedChallenges : [] });
  nightbook = beginTrail(nightbook, run, restored ? nightbook.currentTrail?.runId === run.adventure.id ? nightbook.currentTrail.day : null : day);
  metrics = beginMetrics(metrics, run.adventure.id);
  $('dash-button').classList.remove('first-threat'); setDeliveryStage(Math.max(0, run.beacons.filter(beacon => beacon.lit).length - 1));
  shownChoices = ''; saveTime = 0; storageWarning = false; earnedStamps = 0; settlementEndedAt = ''; newAchievements = [];
  noticedStage = run.elapsed >= 45 ? 2 : run.elapsed >= 22 ? 1 : 0;
  window.clearTimeout(pickupTimer); $('pickup-note').hidden = true;
  $('move-hint').style.opacity = '1';
  showMode('playing'); updateHUD(); checkpoint();
  if (run.adventure.boonChoices.length) showEncounter();
  else if (run.expedition.relicChoices.length) showRelics();
  else if (run.choices.length) showUpgrades();
}
function pause() {
  if (mode !== 'playing') return;
  checkpoint(); showMode('pause');
  $('pause-build').innerHTML = `<div>${LANTERNS[run.expedition.lantern].icon} ${LANTERNS[run.expedition.lantern].name} <i>·</i> ${ROUTES[run.expedition.route].name}</div><small>${FOCUSES[run.adventure.focus].name} · 奇遇 ${run.adventure.boons.length}/2 · ${$('phase-label').textContent}</small>${run.challenges?.length ? `<span class="challenge-run">${run.challenges.map(id => CHALLENGES[id].name).join(' · ')}</span>` : ''}<p>伤害 ${Math.round(run.player.damage)} <i>·</i> 攻击间隔 ${run.player.fireRate.toFixed(2)}s <i>·</i> 击退 ${run.kills}</p><div>${run.expedition.relics.map(id => `<span style="color:${RELICS[id].color}">${RELICS[id].icon} ${RELICS[id].name}</span>`).join(' ') || '<span>点亮灯塔，收获第一件遗物。</span>'}</div>`;
}
function updateMenu() {
  $('resume-button').hidden = !resumableSave();
  $('menu-stamps').textContent = `✦ ${profile.stamps}`;
  const best = Number(read(BEST)); $('best-score').textContent = best ? `最佳夜行 ${best} 分` : '尚无投递记录';
  $('menu-postmaster').innerHTML = postmasterMarkup(postmasterLine(parseCareer(read(CAREER))));
  $('loadout-label').textContent = `${LANTERNS[selectedLantern].icon} ${LANTERNS[selectedLantern].name} · ${ROUTES[selectedRoute].name}`;
  career = parseCareer(read(CAREER));
  const rules = career.wins > 0 ? selectedChallenges.length : 0;
  $('focus-label').textContent = `${FOCUSES[selectedFocus].icon} ${FOCUSES[selectedFocus].name}${rules ? ` · ${rules}重誓约` : ''}`;
  career = parseCareer(read(CAREER));
  $('career-title').textContent = career.title ? ACHIEVEMENTS[career.title].title : career.challengeBest ? challengeCosmetic(career.challengeBest).title : '尚待书写的星路';
  $('career-progress').textContent = `${career.unlocked.length} / 8 →`;
  const day = localDateKey();
  $('daily-open').setAttribute('aria-pressed', String(dailyMode));
  $('daily-label').textContent = dailyMode ? `每日星图 · ${day}` : '随机夜行';
  $('daily-copy').textContent = dailyMode ? '同一天，同一条星路 · 配装自由选择' : '切换每日星图，重走今天的同一张地图';
  $('ghost-toggle').setAttribute('aria-pressed', String(ghostOn));
  $('ghost-toggle').textContent = ghostOn ? '昨夜轨迹 · 开' : '昨夜轨迹 · 关';
}

function preparePostcard() {
  const ticket = ++postcardTicket;
  postcardBlob = null;
  const button = $<HTMLButtonElement>('postcard-share'); button.hidden = false; button.disabled = true; button.textContent = '正在绘制今夜的明信片…';
  $('postcard-status').textContent = '';
  if (postcardUrl) URL.revokeObjectURL(postcardUrl); postcardUrl = '';
  $<HTMLImageElement>('postcard-preview').hidden = true;
  const trail = nightbook.lastTrail?.runId === run.adventure.id ? nightbook.lastTrail : null;
  const data: PostcardData = {
    won: run.status === 'won', beacons: run.beacons.filter(beacon => beacon.lit).length, kills: run.kills, level: run.level, elapsed: run.elapsed,
    lanternName: LANTERNS[run.expedition.lantern].name, routeName: ROUTES[run.expedition.route].name, focusName: FOCUSES[run.adventure.focus].name,
    ...(trail?.day ? { day: trail.day } : {}), seed: run.seed,
    grade: appraiseRun(run).grade, ratingScore: appraiseRun(run).score,
    workshop: run.workshop,
    challengeLevel: challengeLevel(run.challenges), challengeNames: (run.challenges ?? []).map(id => CHALLENGES[id].name),
    note: postcardNote(run.deliveryReplies) ?? closingNote(run.seed, run.status === 'won' ? 'won' : 'lost')
  };
  postcardData = data;
  void document.fonts.ready.then(() => ticket === postcardTicket && mode === 'result' ? createPostcard(data) : null).then(blob => {
    if (!blob || ticket !== postcardTicket || mode !== 'result') return;
    postcardBlob = blob; postcardUrl = URL.createObjectURL(blob);
    const preview = $<HTMLImageElement>('postcard-preview'); preview.src = postcardUrl; preview.hidden = false;
    button.disabled = false; button.textContent = '保存 / 分享今夜明信片 ↗';
  }).catch(() => { if (ticket === postcardTicket) { button.disabled = false; button.textContent = '重新绘制明信片 ↻'; $('postcard-status').textContent = '图片暂未生成，轻点重试。'; } });
}
function clearPostcard() {
  postcardTicket++; postcardBlob = null; postcardData = null;
  if (postcardUrl) URL.revokeObjectURL(postcardUrl); postcardUrl = '';
  const preview = $<HTMLImageElement>('postcard-preview'); preview.removeAttribute('src'); preview.hidden = true;
  $('postcard-share').hidden = true;
  const panel = document.querySelector<HTMLDetailsElement>('.postcard-panel'); if (panel) panel.open = false;
}
$('postcard-share').addEventListener('click', () => {
  if (!postcardBlob || !postcardData) { preparePostcard(); return; }
  const ticket = postcardTicket, button = $<HTMLButtonElement>('postcard-share'); button.disabled = true;
  void shareOrDownloadPostcard(postcardBlob, postcardFilename(postcardData)).then(result => {
    if (ticket === postcardTicket && mode === 'result') $('postcard-status').textContent = result === 'shared' ? '今夜的明信片已分享。' : result === 'downloaded' ? '已交给浏览器保存；也可以长按预览保存。' : '已取消分享，明信片仍在这里。';
  }).catch(() => { if (ticket === postcardTicket && mode === 'result') $('postcard-status').textContent = '可以长按上方明信片，保存到照片。'; })
    .finally(() => { if (ticket === postcardTicket && mode === 'result') button.disabled = false; });
});
$('daily-open').addEventListener('click', () => { dailyMode = !dailyMode; rememberPreferences(); updateMenu(); });
$('ghost-toggle').addEventListener('click', () => { ghostOn = !ghostOn; rememberPreferences(); updateMenu(); });
function resumableSave() {
  const saved = resumeRun(read(SAVE));
  if (!saved) return null;
  const runId = saved.adventure.id;
  const settled = parseProgression(read(PROFILE)).lastSettledRunId === runId
    || parseCareer(read(CAREER)).recordedRunIds.includes(runId)
    || parseMetrics(read(METRICS)).completedIds.includes(runId);
  return settled ? null : saved;
}
$('start-button').addEventListener('click', () => {
  if (resumableSave() && !window.confirm('开始新的夜行会覆盖未完成的旅程，邮票和工坊保留。继续吗？')) return;
  start();
});
$('resume-button').addEventListener('click', () => start(true));
$('pause-button').addEventListener('click', pause);
$('continue-button').addEventListener('click', resumeAction);
$('back-menu').addEventListener('click', () => {
  if (!checkpoint()) { toast('进度暂未保存，请先在暂停页导出备份'); return; }
  showMode('menu'); updateMenu();
});
$('replay-button').addEventListener('click', () => {
  if (nextJourneyHook?.suggestion) { selectedLantern = nextJourneyHook.suggestion.lantern; selectedFocus = nextJourneyHook.suggestion.focus; rememberPreferences(); }
  if (nextJourneyHook?.actionLabel === '去挑一条夜行誓约') { showMode('menu'); updateMenu(); openLoadout(); return; }
  start();
});
$('result-menu').addEventListener('click', () => { showMode('menu'); run = createRun(); updateMenu(); });
$('result-workshop').addEventListener('click', () => openWorkshop());
$('result-career').addEventListener('click', openCareer);
$('dash-button').addEventListener('pointerdown', event => { event.preventDefault(); if (mode === 'playing') { dash = true; activateAudio(); } });
$('reroll-button').addEventListener('click', () => {
  if (!rerollUpgrades(run)) return;
  shownChoices = ''; showUpgrades(); checkpoint();
});
$('encounter-skip').addEventListener('click', () => { if (dismissEncounter(run)) { shownChoices = ''; checkpoint(); resumeAction(); } });
window.addEventListener('keydown', event => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (event.code === 'Space' && mode === 'playing') { event.preventDefault(); dash = true; }
  if (key === 'Escape') { if ($<HTMLDialogElement>('info-dialog').open) return; if (mode === 'playing') pause(); else if (mode === 'pause') resumeAction(); }
  if (mode === 'playing' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(key)) { event.preventDefault(); keys.add(key); $('move-hint').style.opacity = '0'; }
});
window.addEventListener('keyup', event => keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key));
window.addEventListener('blur', () => { pause(); resetInput(); });
window.addEventListener('focus', () => { if (mode === 'menu') updateMenu(); });
function backgroundGame() {
  checkpoint(); pause(); resetInput(); scene.pauseFeedback();
  setSceneActive(false); setBattleIntensity(0); setAudioBackground(true);
  document.body.classList.add('backgrounded'); game.pause(); game.loop.sleep();
}
function foregroundGame() {
  if (document.hidden) return;
  document.body.classList.remove('backgrounded'); setAudioBackground(false);
  game.resume(); game.loop.wake(true);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) backgroundGame(); else foregroundGame(); });
window.addEventListener('pagehide', backgroundGame);
window.addEventListener('pageshow', foregroundGame);

const infoDialog = $<HTMLDialogElement>('info-dialog');
const postofficeDialog = $<HTMLDialogElement>('postoffice-dialog');
$('postoffice-open').addEventListener('click', () => {
  career = parseCareer(read(CAREER));
  $('office-postmaster').innerHTML = postmasterMarkup(postmasterLine(career));
  $('challenge-title').hidden = !career.challengeBest;
  $('challenge-title').textContent = career.challengeBest ? `誓约称号 · ${challengeCosmetic(career.challengeBest).title} / ${challengeCosmetic(career.challengeBest).frameName}` : '';
  postofficeDialog.showModal();
});
$('postoffice-close').addEventListener('click', () => postofficeDialog.close());
function openRatingGuide() {
  const appraisal = appraiseRun(run);
  info(`<div class="small-label">THE NIGHT POSTMARK</div><h2>每一枚章，都有来由</h2><p>${appraisal.detail}</p><table><thead><tr><th>分项</th><th>本趟</th><th>满分</th></tr></thead><tbody>${appraisal.parts.map(part => `<tr><td>${part.label}</td><td>${part.points}</td><td>${part.max}</td></tr>`).join('')}</tbody></table><p>点亮每塔10分，通关再5分；通关才按剩余时间比例获最多20分。最高连击每次1分，上限20分；护灯15分起，每次受伤扣3分；回信普通2、连击3、满仓4、残血1分，总计最多10分。</p><p class="note">这是本机夜行评级。工坊、地图种子、路线和誓约都会影响难度；明信片同时保留种子、规则与工坊（灯火 / 邮差 / 口袋）等级。旧记录没有的送达质量不补造。</p>`);
}
function info(html: string) { $<HTMLDialogElement>('postoffice-dialog').close(); $('info-content').innerHTML = html; if (!infoDialog.open) infoDialog.showModal(); }
$('dialog-close').addEventListener('click', () => infoDialog.close());
function openHelp() { info(`<div class="small-label">YOUR FIRST NIGHT</div><h2>让星光，照亮这趟夜行</h2><ol><li><strong>拖动空白处移动，松手停下。</strong>灯火自动攻击，右下角闪避穿过危险。电脑用方向键 / WASD，空格闪避。</li><li>拾取星光分别获得<strong>灯塔货物和升级经验</strong>；强怪和后期掉落更多经验。</li><li>开局可选<strong>流派指引</strong>，升级会保留一项尚未到2阶的对应技能，六档品质概率不变。两种技能都到2阶，会自动组合觉醒；也可选随心夜行完全随机。</li><li>跟随金色指引点亮三塔，选择三件遗物。星图的<strong>菱形是可选奇遇</strong>，靠近后松手停留，选择治疗、经验、货物或额外重抽；发光邮包有明确代价，可以不领。</li><li>留意阶段与精英预警；首领低血后进入月蚀形态。点亮三塔、击退首领，再返回中央信箱。</li><li>每局结束都带回邮票，工坊可永久强化；生涯手册会记住最近构筑、发现与成就，并解锁外观称号。</li></ol><p class="note">普通夜行上限三分钟，九十秒誓约上限90秒。所有选择、暂停和查看手册时计时停止。基础重抽两次，观星碑可额外补充。旧工坊和邮票保留。</p>`); }
function openReference() { info(`<div class="small-label">DESIGN FIELD NOTES · 2026.12.14</div><h2>从不同游戏，学会更好的选择</h2><p><a href="https://www.playbalatro.com/" target="_blank" rel="noopener">Balatro</a>的组合乐趣启发了流派指引与卡片关联提示；<a href="https://hollowknightsilksong.com/" target="_blank" rel="noopener">丝之歌</a>的探索与战斗可读性启发了夜路奇遇和危险预告。</p><p><a href="https://www.ballxpit.com/" target="_blank" rel="noopener">BALL x PIT</a>的阶段目标，以及<a href="https://store.steampowered.com/app/1145350/" target="_blank" rel="noopener">Hades II</a>、<a href="https://store.steampowered.com/app/3405340/" target="_blank" rel="noopener">Megabonk</a>的商店介绍，也提供了短局成长与路线变化的参考。</p><p>星夜邮差把这些原则做成自己的流派、驿亭、星图和生涯记录。角色、美术、规则和声音均为本项目原创。</p><p class="note">本轮读取了三款游戏官网；Hades II与Megabonk参考官方商店索引摘要。12月14日实时榜与完整玩家评论未取得，旧12月6日榜单快照仅作背景，不代表今天排名。</p>`); }
$('loadout-open').addEventListener('click', openLoadout);
$('journal-open').addEventListener('click', () => openJournal(false));
$('career-open').addEventListener('click', openCareer);
$('settings-open').addEventListener('click', openSettings);
$('pause-settings').addEventListener('click', openSettings);
$('build-open').addEventListener('click', () => openJournal(true));
function openLoadout() {
  career = parseCareer(read(CAREER));
  info(`<div class="small-label">BEFORE THE NIGHT</div><h2>今夜，带哪一盏灯？</h2><p>不同的起点，让每次夜行都有新搭配。工坊成长会同时生效。</p><div class="loadout-grid">${(Object.keys(LANTERNS) as LanternId[]).map(id => { const item = LANTERNS[id]; return `<button class="loadout-card" data-lantern="${id}" aria-pressed="${selectedLantern === id}" style="--item-color:${item.color}"><span>${item.icon}</span><strong>${item.name}</strong><small>${item.description}</small></button>`; }).join('')}</div><h3 class="section-label">选择夜路</h3><div class="route-grid">${(Object.keys(ROUTES) as RouteId[]).map(id => { const item = ROUTES[id]; return `<button class="route-card" data-route="${id}" aria-pressed="${selectedRoute === id}" style="--item-color:${item.color}"><strong>${item.icon} ${item.name}</strong><small>${item.description}</small></button>`; }).join('')}</div><button class="primary-button dialog-primary" id="loadout-done">准备好了 <span>→</span></button>`);
  $('info-content').querySelectorAll<HTMLButtonElement>('[data-lantern]').forEach(button => button.addEventListener('click', () => {
    selectedLantern = button.dataset.lantern as LanternId; rememberPreferences(); updateMenu();
    $('info-content').querySelectorAll<HTMLButtonElement>('[data-lantern]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  }));
  $('info-content').querySelectorAll<HTMLButtonElement>('[data-route]').forEach(button => button.addEventListener('click', () => {
    selectedRoute = button.dataset.route as RouteId; rememberPreferences(); updateMenu();
    $('info-content').querySelectorAll<HTMLButtonElement>('[data-route]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  }));
  $('loadout-done').insertAdjacentHTML('beforebegin', `<h3 class="section-label">今晚想织出哪束光？ <small>指引只影响技能方向，六档品质概率保持不变</small></h3><div class="focus-grid">${(Object.keys(FOCUSES) as FocusId[]).map(id => `<button class="focus-card" data-focus="${id}" aria-pressed="${selectedFocus === id}" style="--item-color:${FOCUSES[id].color}"><span>${FOCUSES[id].icon}</span><strong>${FOCUSES[id].name}</strong><small>${id === 'free' ? '随遇而安，完全随机' : FOCUSES[id].skills.map(skill => UPGRADES[skill].name).join(' + ')}</small></button>`).join('')}</div>`);
  $('info-content').querySelectorAll<HTMLButtonElement>('[data-focus]').forEach(button => button.addEventListener('click', () => {
    selectedFocus = button.dataset.focus as FocusId; rememberPreferences(); updateMenu();
    $('info-content').querySelectorAll<HTMLButtonElement>('[data-focus]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
  }));
  const challengeMarkup = `<h3 class="section-label">夜行誓约 <small>可叠加 · 只解锁外观</small></h3><p class="challenge-caption">${career.wins > 0 ? '挑选想验证的难题。每一重都改变本局规则，工坊成长照常；失败不丢邮票。' : '完成一次夜行后开放。先把第一封完整的信送回家，普通夜路已经准备好了。'}</p><div class="challenge-list">${CHALLENGE_IDS.map(id => `<button class="challenge-choice" data-challenge="${id}" aria-pressed="${career.wins > 0 && selectedChallenges.includes(id)}" ${career.wins > 0 ? '' : 'disabled'}><span class="challenge-check">${selectedChallenges.includes(id) && career.wins > 0 ? '✓' : CHALLENGES[id].icon}</span><span><strong>${CHALLENGES[id].name}</strong><small>${CHALLENGES[id].description}</small></span></button>`).join('')}</div><button id="challenge-reset" class="challenge-reset" ${career.wins > 0 ? '' : 'hidden'}>放下誓约，走普通夜路</button><p class="challenge-caption">叠加1 / 2 / 3 / 4重并通关，依次获得青铜、月银、星金、极夜边框与对应称号。没有额外属性或邮票倍率。</p>${career.challengeBest ? `<p class="postoffice-title">已解锁 · ${challengeCosmetic(career.challengeBest).title} / ${challengeCosmetic(career.challengeBest).frameName}</p>` : ''}`;
  $('loadout-done').insertAdjacentHTML('beforebegin', challengeMarkup);
  const refreshChallenges = () => {
    $('info-content').querySelectorAll<HTMLButtonElement>('[data-challenge]').forEach(button => {
      const id = button.dataset.challenge as ChallengeId, on = selectedChallenges.includes(id);
      button.setAttribute('aria-pressed', String(on)); button.querySelector('.challenge-check')!.textContent = on ? '✓' : CHALLENGES[id].icon;
    }); rememberPreferences(); updateMenu();
  };
  $('info-content').querySelectorAll<HTMLButtonElement>('[data-challenge]').forEach(button => button.addEventListener('click', () => {
    if (career.wins === 0) return;
    const id = button.dataset.challenge as ChallengeId;
    selectedChallenges = normalizeChallengeIds(selectedChallenges.includes(id) ? selectedChallenges.filter(item => item !== id) : [...selectedChallenges, id]); refreshChallenges();
  }));
  $('challenge-reset').addEventListener('click', () => { selectedChallenges = []; refreshChallenges(); });
  $('loadout-done').addEventListener('click', () => infoDialog.close());
}
function openCareer() {
  career = parseCareer(read(CAREER));
  info(careerMarkup(career));
  if (career.challengeBest) $('info-content').querySelector('h2')!.insertAdjacentHTML('afterend', `<p class="postoffice-title">誓约称号 · ${challengeCosmetic(career.challengeBest).title}<br>已获得${challengeCosmetic(career.challengeBest).frameName} · 最高${career.challengeBest}重通关</p>`);
  $<HTMLSelectElement>('career-title-select').addEventListener('change', event => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    const next = selectTitle(career, value === '' ? null : value as AchievementId);
    if (write(CAREER, JSON.stringify(next))) {
      career = next; updateMenu(); $('career-message').textContent = '称号已保存，下一段星路继续。';
    } else { $('career-message').textContent = '称号暂未保存，请检查本机存储后重试。'; }
  });
}
function openJournal(build: boolean) {
  const pairs: Record<AwakeningId, [UpgradeId, UpgradeId]> = { storm: ['chain', 'pierce'], frost: ['orbit', 'frost'], solar: ['comet', 'aegis'] };
  const ranks = (Object.keys(UPGRADES) as UpgradeId[]).filter(id => !build || (run.upgrades[id] ?? 0) > 0);
  info(`<div class="small-label">${build ? 'YOUR CONSTELLATION' : 'FIELD GUIDE'}</div><h2>${build ? '属于你的星光构筑' : '星光手册'}</h2>${build ? `<p class="build-numbers">伤害 <strong>${run.player.damage.toFixed(1)}</strong>　攻击间隔 <strong>${run.player.fireRate.toFixed(2)}s</strong><br>移速 <strong>${Math.round(run.player.speed)}</strong>　拾取范围 <strong>${Math.round(run.player.magnet)}</strong></p>` : '<p>从灯火到遗物，再到组合觉醒，试着拼出你自己的夜行方式。</p>'}<h3 class="section-label">组合觉醒 <small>两项技能均达到 2 阶，自动激活</small></h3><div class="awakening-list">${(Object.keys(AWAKENINGS) as AwakeningId[]).map(id => {
    const item = AWAKENINGS[id], active = build && run.expedition.awakenings.includes(id);
    return `<article class="awakening-row ${active ? 'awakened' : ''}" style="--item-color:${item.color}"><span>${item.icon}</span><div><strong>${item.name} ${active ? '<b>已觉醒</b>' : ''}</strong><small>${item.condition}</small><p>${item.description}</p>${build ? `<div class="awakening-progress">${pairs[id].map(skill => `${UPGRADES[skill].icon} ${UPGRADES[skill].name} ${Math.min(2, run.upgrades[skill] ?? 0)}/2`).join('　·　')}</div>` : ''}</div></article>`;
  }).join('')}</div><h3 class="section-label">${build ? '已学会的力量' : '十二种强化'}</h3><div class="skill-list">${ranks.map(id => `<article><span style="color:${UPGRADES[id].color}">${UPGRADES[id].icon}</span><div><strong>${UPGRADES[id].name}${build ? ` <b>${run.upgrades[id]} 阶</b>` : ''}</strong><small>${UPGRADES[id].description}</small></div></article>`).join('') || '<p>拾取经验，选择你的第一份力量。</p>'}</div><h3 class="section-label">${build ? '随身遗物' : '灯塔遗物'}</h3><div class="relic-list">${(Object.keys(RELICS) as RelicId[]).filter(id => !build || run.expedition.relics.includes(id)).map(id => `<article><span style="color:${RELICS[id].color}">${RELICS[id].icon}</span><div><strong>${RELICS[id].name}</strong><small>${RELICS[id].description}</small></div></article>`).join('') || '<p>点亮灯塔，即可挑选一件。</p>'}</div>${build ? '' : '<div class="guide-actions"><button id="guide-help">第一次玩？查看玩法 →</button><button id="guide-reference">设计参考 ↗</button></div>'}<p class="note">${build ? '查看构筑时旅程已暂停；关闭手册后点「继续送信」。' : '强化有白、绿、蓝、紫、橙、红六种品质；品质越高越少见，一次获得更多阶数，最高不超过技能上限。灯具与遗物的额外效果独立生效。'}</p>`);
  if (!build) {
    nightbook = parseNightbook(read(NIGHTBOOK));
    const letters = (Object.keys(LETTERS) as LanternId[]).map(id => {
      const letter = LETTERS[id], unlocked = nightbook.unlockedLetters.includes(id);
      const replies = nightbook.letterReplies?.[id];
      const letterBody = letter.fragments.map((fragment, index) => `<p>${fragment}</p>${replies?.[index] ? `<p class="recipient-reply">收件人回信：${deliveryReplyText(id, replies[index]!)}</p>` : ''}`).join('');
      return `<details class="collected-letter" ${unlocked ? '' : 'data-locked="true"'}><summary>${unlocked ? '✉' : '◇'} ${letter.title}<small>${unlocked ? '已收藏 · 轻点读信' : `带${LANTERNS[id].name}完成夜行后收藏`}</small></summary>${unlocked ? `${letterBody}<p class="letter-closing">${letter.closing}</p>` : ''}</details>`;
    }).join('');
    $('info-content').querySelector('h2')!.insertAdjacentHTML('afterend', `<section class="letter-collection" aria-label="星光信收藏"><h3 class="section-label">星光信 · ${nightbook.unlockedLetters.length}/3</h3>${letters}</section>`);
  }
  document.getElementById('guide-help')?.addEventListener('click', openHelp);
  document.getElementById('guide-reference')?.addEventListener('click', openReference);
  if (build) {
    $('info-content').querySelector('h2')!.insertAdjacentHTML('afterend', `<div class="journey-build"><strong>${FOCUSES[run.adventure.focus].icon} ${FOCUSES[run.adventure.focus].name}</strong><p>${FOCUSES[run.adventure.focus].description}</p><small>已收下奇遇 ${run.adventure.boons.length}/2 · ${run.adventure.boons.map(id => BOONS[id].name).join(' · ') || '沿星图寻找驿亭与观星碑'}</small></div>`);
  }
}
function currentBackup() {
  if (mode === 'menu' || run.status !== 'playing') return exportBackup();
  // Export the current in-memory run even when automatic local saving has failed.
  return exportBackup({
    getItem: key => key === SAVE ? serializeRun(run) : key === NIGHTBOOK ? JSON.stringify(nightbook) : key === METRICS ? JSON.stringify(metrics) : localStorage.getItem(key),
    setItem() { throw new Error('只读备份'); }, removeItem() { throw new Error('只读备份'); }
  });
}
function openSettings() {
  info(`<div class="small-label">KEEP YOUR LITTLE LIGHT</div><h2>设置与存档</h2><div class="settings-row"><div><strong>游戏音效</strong><small>音量与环境声可以分别调节</small></div><button id="sound-toggle" class="setting-toggle" aria-pressed="${!muted}">${muted ? '已静音' : '已开启'}</button></div><label class="volume-setting" for="audio-volume"><span>主音量 <b id="audio-volume-label">${Math.round(audioVolume * 100)}%</b></span><input id="audio-volume" type="range" min="0" max="100" step="1" value="${Math.round(audioVolume * 100)}" aria-label="主音量"></label><div class="settings-row ambience-setting"><div><strong>星夜氛围音</strong><small>低音量的夜风与微光底色，仅在旅程中播放</small></div><button id="ambience-toggle" class="setting-toggle" aria-pressed="${ambienceOn}">${ambienceOn ? '已开启' : '已关闭'}</button></div><h3 class="section-label">把成长好好收起来</h3><p>邮票、工坊和未完成的旅程保存在这台设备。导出备份后，可在另一台设备导入继续。</p><button class="secondary-button backup-button" id="backup-export">导出存档备份 ↓</button><label class="backup-import">从备份文件恢复 ↑<input type="file" id="backup-import" accept="application/json,.json"></label><p id="backup-message" class="backup-message" role="status" aria-live="polite"></p><textarea id="backup-text" readonly hidden aria-label="可复制的存档备份" spellcheck="false"></textarea><p class="note">新版备份会一并恢复本机统计、星光信、夜行轨迹、生涯、邮票、工坊、最高分和继续存档；旧版保留未包含的新数据。仅支持本游戏导出的 JSON 文件。清除浏览器网站数据也会清除存档，建议偶尔备份。</p>`);
  if (typeof navigator.vibrate === 'function') {
    $('info-content').querySelector('.volume-setting')!.insertAdjacentHTML('afterend', `<div class="settings-row"><div><strong>轻触反馈</strong><small>收取星光与受击时轻振一下</small></div><button id="haptics-toggle" class="setting-toggle" aria-pressed="${hapticsOn}">${hapticsOn ? '已开启' : '已关闭'}</button></div>`);
    $('haptics-toggle').addEventListener('click', () => { hapticsOn = !hapticsOn; rememberPreferences(); $('haptics-toggle').setAttribute('aria-pressed', String(hapticsOn)); $('haptics-toggle').textContent = hapticsOn ? '已开启' : '已关闭'; });
  }
  $('info-content').querySelector('.volume-setting')!.insertAdjacentHTML('afterend', `<h3 class="section-label">看得清，也够得着</h3><div class="settings-row"><div><strong>高对比模式</strong><small>压低林地亮度，增强星光、敌人与文字边界</small></div><button id="contrast-toggle" class="setting-toggle" aria-pressed="${highContrast}">${highContrast ? '已开启' : '已关闭'}</button></div><div class="settings-row"><div><strong>左手闪避</strong><small>把闪避放到左下角；移动仍可拖动任意空白处</small></div><button id="hand-toggle" class="setting-toggle" aria-pressed="${leftHanded}">${leftHanded ? '左手' : '右手'}</button></div><button id="metrics-open">查看本机旅程统计 →</button>`);
  $('contrast-toggle').addEventListener('click', () => { highContrast = !highContrast; applyAccessibility(); rememberPreferences(); $('contrast-toggle').setAttribute('aria-pressed', String(highContrast)); $('contrast-toggle').textContent = highContrast ? '已开启' : '已关闭'; });
  $('hand-toggle').addEventListener('click', () => { leftHanded = !leftHanded; applyAccessibility(); rememberPreferences(); $('hand-toggle').setAttribute('aria-pressed', String(leftHanded)); $('hand-toggle').textContent = leftHanded ? '左手' : '右手'; });
  $('metrics-open').addEventListener('click', () => { info(`<div class="small-label">LOCAL FIELD NOTES</div><h2>本机旅程统计</h2>${metricsMarkup(metrics)}<button class="secondary-button" id="metrics-back">返回设置 →</button>`); $('metrics-back').addEventListener('click', openSettings); });
  $('sound-toggle').addEventListener('click', () => {
    muted = !muted; setAudio(!muted); if (!muted) { activateAudio(); sound('deliver'); } rememberPreferences();
    $('sound-toggle').textContent = muted ? '已静音' : '已开启'; $('sound-toggle').setAttribute('aria-pressed', String(!muted));
  });
  $<HTMLInputElement>('audio-volume').addEventListener('input', event => {
    audioVolume = Math.max(0, Math.min(1, Number((event.currentTarget as HTMLInputElement).value) / 100));
    setVolume(audioVolume); $('audio-volume-label').textContent = `${Math.round(audioVolume * 100)}%`; rememberPreferences();
  });
  $('ambience-toggle').addEventListener('click', () => {
    ambienceOn = !ambienceOn; setAmbienceEnabled(ambienceOn); if (ambienceOn) activateAudio(); rememberPreferences();
    $('ambience-toggle').textContent = ambienceOn ? '已开启' : '已关闭'; $('ambience-toggle').setAttribute('aria-pressed', String(ambienceOn));
  });
  $('backup-export').addEventListener('click', () => {
    try {
      const raw = currentBackup(), field = $<HTMLTextAreaElement>('backup-text');
      field.value = raw; field.hidden = false;
      const blobUrl = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
      const link = document.createElement('a'); link.href = blobUrl; link.download = `starfall-backup-${new Date().toISOString().slice(0, 10)}.json`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
      $('backup-message').textContent = '备份已生成。可存到“文件”，也可复制下方完整内容妥善保存。';
    } catch (error) { $('backup-message').textContent = error instanceof Error ? error.message : '暂时无法导出备份。'; }
  });
  $<HTMLInputElement>('backup-import').addEventListener('change', async event => {
    const input = event.currentTarget as HTMLInputElement, file = input.files?.[0]; if (!file) return;
    const message = $('backup-message');
    if (file.size > 2_000_000) { message.textContent = '文件过大，请选择本游戏导出的存档备份。'; input.value = ''; return; }
    try {
      const raw = await file.text();
      if (mode !== 'menu') { message.textContent = '请先回到起点，再恢复备份。'; return; }
      if (!window.confirm('新版备份会替换本机统计、星光信、轨迹、生涯、邮票、工坊、最高分与未完成旅程；旧版保留未包含的新数据。建议先导出当前存档。确认恢复吗？')) return;
      const result = importBackup(raw); message.textContent = result.message;
      if (result.ok) { profile = parseProgression(read(PROFILE)); career = parseCareer(read(CAREER)); nightbook = parseNightbook(read(NIGHTBOOK)); metrics = parseMetrics(read(METRICS)); updateMenu(); $<HTMLTextAreaElement>('backup-text').hidden = true; }
    } catch { message.textContent = '读取文件失败，请重新选择备份。'; }
    finally { input.value = ''; }
  });
}
$('workshop-open').addEventListener('click', () => openWorkshop());
function openWorkshop() {
  $<HTMLDialogElement>('postoffice-dialog').close();
  profile = parseProgression(read(PROFILE));
  const order: ProgressionId[] = ['lamp', 'courier', 'firefly'];
  $('info-content').innerHTML = `<div class="small-label">POST OFFICE WORKSHOP</div><h2>每一趟夜行，都让你更强</h2><p class="workshop-balance">邮票余额 <strong>✦ ${profile.stamps}</strong>　·　已走夜路 ${profile.runs} 趟</p><div class="workshop-upgrades">${order.map(id => {
    const upgrade = PROGRESSION_UPGRADES[id];
    const rank = profile.upgrades[id];
    const maxed = rank >= upgrade.costs.length;
    const cost = maxed ? 0 : upgrade.costs[rank];
    const canAfford = profile.stamps >= cost;
    const next = maxed ? '五阶已满 · 今夜的你已把它练到极致' : upgrade.ranks[rank];
    return `<article class="workshop-card" style="--gift-color:${upgrade.color}"><div class="workshop-icon">${upgrade.icon}</div><div class="workshop-card-copy"><strong>${upgrade.name}</strong><span>${upgrade.subtitle}</span><div class="rank-track" aria-label="等级 ${rank}/5">${[1,2,3,4,5].map(i => `<i class="${i <= rank ? 'filled' : ''}"></i>`).join('')}</div><small>${next}</small></div><button class="workshop-buy" data-buy="${id}" ${maxed || !canAfford ? 'disabled' : ''}>${maxed ? '已满阶' : canAfford ? `强化 · ✦ ${cost}` : `还差 ✦ ${cost - profile.stamps}`}</button></article>`;
  }).join('')}</div><p class="note">强化永久保留，并在下一趟夜行开始时生效。失败也能带回邮票。</p>`;
  $('info-content').querySelectorAll<HTMLButtonElement>('[data-buy]').forEach(button => button.addEventListener('click', () => {
    const id = button.dataset.buy as ProgressionId;
    const nextProfile = structuredClone(profile);
    if (!buyProgressionUpgrade(nextProfile, id)) return;
    if (!write(PROFILE, JSON.stringify(nextProfile))) { toast('强化未保存，本机存储暂不可用'); return; }
    profile = nextProfile;
    updateMenu();
    sound('deliver');
    openWorkshop();
  }));
  $('info-content').querySelector('h2')!.insertAdjacentHTML('afterend', postmasterMarkup(postmasterLine(parseCareer(read(CAREER)))));
  if (!infoDialog.open) infoDialog.showModal();
}
let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); installPrompt = event as typeof installPrompt; });
$('install-open').addEventListener('click', () => {
  info(`<div class="small-label">TAKE THE NIGHT WITH YOU</div><h2>把夜行，装进口袋</h2><p>在 iPhone 的 <strong>Safari</strong> 打开游戏，等待首页左下角出现“离线就绪”。</p><ol><li>点 Safari 的<strong>分享</strong>按钮。</li><li>选择<strong>添加到主屏幕</strong>。</li><li>若显示“作为网页 App 打开”，保持开启，再点添加。</li><li>从主屏幕图标打开一次，再次等到<strong>“离线就绪”</strong>。然后打开飞行模式，关掉 Wi-Fi，退出并重新点图标，确认能离线启动。</li></ol><p>首次下载游戏和获取更新需要联网；完成缓存后，游玩和保存进度都可以离线。电脑和 Android 可从浏览器菜单选择“安装应用”。</p>${installPrompt ? '<button class="primary-button" id="native-install">安装游戏 ↗</button>' : ''}<p class="note">固定网址不需要电脑保持开机。请保留主屏幕图标并避免清除网站数据；如果系统清理了缓存，需要联网重新下载。存档只保存在当前设备和当前网址，不会随更换网址自动迁移。无需账号、购买或付费。</p>`);
  document.getElementById('native-install')?.addEventListener('click', () => { void installPrompt?.prompt(); });
});
if (import.meta.env.PROD) void setupPwa(state => {
  $('pwa-status').textContent = state === 'ready' || state === 'updated' ? '星图远征 · 离线就绪' : state === 'error' ? '离线未就绪 · 请联网重开' : '星图远征 · 正在准备离线';
  if (state === 'updated') $('update-notice').hidden = false;
});
else $('pwa-status').textContent = '本地开发预览';
$('update-reload').addEventListener('click', () => {
  if (!checkpoint()) { toast('进度未能保存，请先导出备份再刷新'); return; }
  location.reload();
});
const sideways = window.matchMedia('(orientation: landscape) and (max-height: 540px) and (pointer: coarse)');
function checkOrientation() {
  $('landscape-note').hidden = !sideways.matches;
  if (sideways.matches) { pause(); resetInput(); }
}
sideways.addEventListener('change', checkOrientation); checkOrientation();
updateMenu();
// Explicitly local development diagnostics; no cheat controls are shipped in the UI.
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
  Object.assign(window, { __starfall: {
    state: () => structuredClone(run), mode: () => mode,
    audio: audioDiagnostics, metrics: () => structuredClone(metrics), nightbook: () => structuredClone(nightbook), postcard: () => ({ ready: !!postcardBlob, bytes: postcardBlob?.size ?? 0, data: postcardData }),
    give: (cargo: number, xp = 0) => { run.cargo = cargo; run.xp = xp; },
    offerUpgrade: (id: UpgradeId, rarity: UpgradeRarityId = 'common') => { run.choices = [id]; run.choiceRarities = { [id]: rarity }; shownChoices = ''; showUpgrades(); updateHUD(); },
    offerUpgrades: (...ids: UpgradeId[]) => { run.choices = ids.slice(0, 3); run.choiceRarities = Object.fromEntries(run.choices.map(id => [id, 'common'])); shownChoices = ''; showUpgrades(); updateHUD(); },
    offerUpgradeCards: (...offers: { id: UpgradeId; rarity: UpgradeRarityId }[]) => { run.choices = offers.slice(0, 3).map(offer => offer.id); run.choiceRarities = Object.fromEntries(offers.slice(0, 3).map(offer => [offer.id, offer.rarity])); shownChoices = ''; showUpgrades(); updateHUD(); },
    offerRelics: (...ids: RelicId[]) => { run.expedition.relicChoices = ids.slice(0, 3); shownChoices = ''; showRelics(); updateHUD(); },
    patchExpedition: (data: Partial<Run['expedition']>) => { Object.assign(run.expedition, data); updateHUD(); checkpoint(); },
    setHealth: (hp: number) => { run.player.hp = Math.min(run.player.maxHp, Math.max(1, hp)); updateHUD(); },
    spawnEnemy: (kind: 'moth' | 'beetle' | 'wisp' | 'spitter' | 'boss', x: number, y: number, hp = 100) => { run.enemies.push({ id: run.nextId++, x, y, hp, maxHp: hp, speed: 0, radius: kind === 'boss' ? 36 : 21, kind, hit: 0, attack: 2, orbitHit: 0 }); },
    setStats: (data: { kills?: number; comboBest?: number }) => { if (data.kills !== undefined) run.kills = data.kills; if (data.comboBest !== undefined) run.comboBest = data.comboBest; updateHUD(); },
    setClock: (elapsed: number) => { run.elapsed = Math.max(0, Math.min(runDuration(run) - .001, elapsed)); run.expedition.nextElite = (Math.floor(run.elapsed / 18) + 1) * 18; updateHUD(); },
    telegraphBoss: () => { const boss = run.enemies.find(enemy => enemy.kind === 'boss'); if (boss) boss.attack = .5; },
    dropPickup: (cargo: number, xp: number, offset = 80) => { run.pickups.push({ id: run.nextId++, x: Math.max(20, Math.min(WORLD.width - 20, run.player.x + offset)), y: Math.max(20, Math.min(WORLD.height - 20, run.player.y + offset * .35)), value: cargo, xp }); },
    emitVisual: (kind: Extract<Run['events'][number]['kind'], 'hit' | 'kill' | 'deliver' | 'awakening' | 'relic' | 'nova'>) => { run.events.push({ kind, x: run.player.x, y: run.player.y, ...(kind === 'awakening' ? { id: 'storm' } : kind === 'relic' ? { id: 'prism' } : {}) }); },
    cargoRequired: () => cargoRequired(run),
    teleport: (x: number, y: number) => { run.player.x = x; run.player.y = y; },
    finish: (win: boolean) => { run.status = win ? 'won' : 'lost'; finish(); },
    clearEnemies: () => { run.enemies = []; run.shots = []; },
    game: () => ({ fps: game.loop.actualFps, objects: scene.children.length }),
    visual: () => scene.diagnostics(),
    sound: (kind: string, pan = 0) => sound(kind, pan),
    input: () => ({ move: { ...scene.move }, origin: { ...scene.origin }, keys: [...keys], pointer: { x: scene.input.activePointer.x, y: scene.input.activePointer.y } }),
    world: WORLD
  } });
}
