import Phaser from 'phaser';
import { WORLD, objective, cargoRequired, experienceTint, type Run, type Input, type Enemy } from './simulation';
import { LANTERNS, RELICS, AWAKENINGS, type Expedition, type LanternId, type AwakeningId, type RelicId } from './expedition';
import { BOONS, type BoonId, type Site } from './adventure';
import { renderWoodland } from './art/woodland';
import { ART_SPRITES } from './art/atlas';
import { EFFECT_SPRITES } from './art/effects';
import { cameraZoom, pointerToCss } from './render-quality';
import { createFeelClock, requestHitStop, advanceFeel, battleIntensity, shakeIntensity } from './feel';
import type { JourneyTrail } from './nightbook';
import { createFrameBudget, observeFrame, effectBudget } from './performance';

type Bridge = { state: () => Run; active: () => boolean; tick: (dt: number, input: Input) => void; effect: (kind: string, pan?: number) => void; moving: () => void; pressure: (value: number) => void; critical: (value: boolean) => void; touch: (kind: 'pickup' | 'hit') => void; trail: () => JourneyTrail | null; contrast: () => boolean };
const COLORS = { grass: 0x263a36, deep: 0x19272a, mint: 0xc3cdb5, gold: 0xd8bc80, coral: 0xd18c78, blue: 0xa5c8d2, violet: 0xb2abc7, ember: 0xdca17a };
const ART_DENSITY = 3, GROUND_DENSITY = 2;
const COURIER_SCALE = 1.4;
const STICK_RANGE = 31, STICK_DEADZONE = 8;
const colorNumber = (color: string) => Number.parseInt(color.slice(1), 16);
const LAMP_COLORS = Object.fromEntries(Object.entries(LANTERNS).map(([id, lamp]) => [id, colorNumber(lamp.color)])) as Record<LanternId, number>;
const resourceTierName = (xp: number) => xp <= 1 ? 'common' : xp <= 3 ? 'green' : xp <= 6 ? 'blue' : xp <= 9 ? 'violet' : xp <= 14 ? 'orange' : 'red';
const pickupTexture = (item: { value: number; xp: number }) => item.xp > 0 ? `resource-${resourceTierName(item.xp)}` : 'cargo-token';
type Spark = { view: Phaser.GameObjects.Image; x: number; y: number; vx: number; vy: number; life: number; age: number; scale: number };
type Ring = { x: number; y: number; radius: number; color: number; life: number; age: number; kind: string; solar: boolean };
type Lightning = { points: { x: number; y: number }[]; life: number; age: number; storm: boolean };
type PickupNote = { view: Phaser.GameObjects.Text; x: number; y: number; age: number; cargo: number; xp: number };
type PullSpark = { view: Phaser.GameObjects.Image; x: number; y: number; age: number; life: number };
type SiteView = { base: Phaser.GameObjects.Container; art: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; claimed: boolean | null; labelState: string };

export class MeadowScene extends Phaser.Scene {
  bridge: Bridge;
  courier!: Phaser.GameObjects.Image;
  light!: Phaser.GameObjects.Image;
  groundLight!: Phaser.GameObjects.Image;
  lampSpark!: Phaser.GameObjects.Image;
  dynamic!: Phaser.GameObjects.Graphics;
  marker!: Phaser.GameObjects.Graphics;
  terrain!: Phaser.GameObjects.Image;
  enemyViews = new Map<number, Phaser.GameObjects.Image>();
  pickupViews = new Map<number, Phaser.GameObjects.Image>();
  shotViews = new Map<number, Phaser.GameObjects.Image>();
  beacons: { base: Phaser.GameObjects.Container; lamp: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; lit: boolean | null }[] = [];
  move = { x: 0, y: 0 };
  pointerId: number | null = null;
  origin = { x: 0, y: 0 };
  lastSeed = -1;
  private motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
  reduced = this.motionQuery.matches;
  private lastRun?: Run;
  private lastPaintedRun?: Run;
  private seenEvents = new WeakSet<object>();
  private sparks: Spark[] = [];
  private rings: Ring[] = [];
  private lightning: Lightning[] = [];
  private pickupNotes: PickupNote[] = [];
  private postboxLabel!: Phaser.GameObjects.Text;
  private feel = createFeelClock();
  private pullSparks: PullSpark[] = [];
  private lastShake = { pixels: 0, duration: 0 };
  private ghost!: Phaser.GameObjects.Image;
  private ghostInk!: Phaser.GameObjects.Graphics;
  private ghostKey = '';
  private ambient: { view: Phaser.GameObjects.Image; x: number; y: number; phase: number; speed: number }[] = [];
  private siteViews = new Map<number, SiteView>();
  private eliteWarningVisible = false;
  private liveIds = new Set<number>();
  private stickElement: HTMLElement | null = null;
  private knobElement: HTMLElement | null = null;
  private announcedMoving = false;
  private lastLantern = '';
  private lastRoute = '';
  private hadActiveFrame = false;
  private frameBudget = createFrameBudget();
  private renderedFrames = 0;
  private lastContrast = false;
  constructor(bridge: Bridge) { super('Meadow'); this.bridge = bridge; }

  create() {
    const updateMotionPreference = (event: MediaQueryListEvent) => {
      this.reduced = event.matches;
      if (this.reduced) {
        this.sparks.forEach(spark => spark.view.destroy()); this.sparks = [];
        this.pullSparks.forEach(spark => spark.view.destroy()); this.pullSparks = [];
        this.cameras.main.resetFX();
        for (const dot of this.ambient) dot.view.setPosition(dot.x, dot.y).setAlpha(.1);
      }
    };
    this.motionQuery.addEventListener('change', updateMotionPreference);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.motionQuery.removeEventListener('change', updateMotionPreference));
    this.buildTextures();
    this.drawMeadow();
    this.ghostInk = this.add.graphics().setDepth(1.6);
    this.ghost = this.add.image(0, 0, 'courier').setOrigin(.5, .7).setScale(COURIER_SCALE / ART_DENSITY).setTint(0x91b8ba).setAlpha(.2).setDepth(2.5).setVisible(false);
    this.dynamic = this.add.graphics().setDepth(3);
    this.marker = this.add.graphics().setDepth(5);
    this.beacons = this.bridge.state().beacons.map((beacon, i) => {
      const glow = this.add.image(0, -38, 'glow').setScale(1.25).setTint(COLORS.gold).setAlpha(.06).setBlendMode(Phaser.BlendModes.ADD);
      const art = this.add.image(0, 7, 'beacon').setOrigin(.5, .8).setScale(1 / ART_DENSITY);
      const lamp = this.add.image(0, -65, 'lantern').setScale(.48 / ART_DENSITY).setTint(0x657067);
      const label = this.add.text(0, 41, `${['Ⅰ', 'Ⅱ', 'Ⅲ'][i]}  ${beacon.name}`, { fontFamily: '"Starfall Serif SC",serif', fontSize: '18px', color: '#d6d7c3', backgroundColor: 'rgba(13,24,29,.82)', padding: { x: 8, y: 5 }, letterSpacing: 1, resolution: 3 }).setOrigin(.5);
      const base = this.add.container(beacon.x, beacon.y, [glow, art, lamp, label]).setDepth(2);
      return { base, glow, lamp, label, lit: null };
    });
    this.courier = this.add.image(600, 760, 'courier').setOrigin(.5, .7).setScale(COURIER_SCALE / ART_DENSITY).setDepth(8);
    this.groundLight = this.add.image(600, 780, 'glow').setTint(COLORS.gold).setAlpha(.1).setScale(1.5).setBlendMode(Phaser.BlendModes.ADD).setDepth(6.2);
    this.light = this.add.image(600, 748, 'glow').setTint(COLORS.gold).setAlpha(.22).setScale(.92).setBlendMode(Phaser.BlendModes.ADD).setDepth(7);
    this.lampSpark = this.add.image(600, 760, 'dot').setTint(COLORS.gold).setScale(.35 / ART_DENSITY).setAlpha(.7).setDepth(9);
    this.stickElement = document.querySelector<HTMLElement>('#joystick');
    this.knobElement = document.querySelector<HTMLElement>('#joystick-knob');
    const cam = this.cameras.main;
    cam.setBounds(0, 0, WORLD.width, WORLD.height);
    cam.startFollow(this.courier, false, .08, .08, 0, 55);
    this.scale.on('resize', () => this.resizeCamera());
    this.resizeCamera();
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.worldActive(this.bridge.state()) || this.pointerId !== null) return;
      this.pointerId = pointer.id;
      const point = pointerToCss(pointer.x, pointer.y, this.scale.displayScale.x, this.scale.displayScale.y);
      this.origin = point;
      const stick = this.stickElement;
      if (stick) { stick.hidden = false; stick.style.left = `${point.x}px`; stick.style.top = `${point.y}px`; }
    });
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (pointer.id !== this.pointerId || !this.worldActive(this.bridge.state())) return;
      const point = pointerToCss(pointer.x, pointer.y, this.scale.displayScale.x, this.scale.displayScale.y);
      const dx = point.x - this.origin.x, dy = point.y - this.origin.y;
      const length = Math.hypot(dx, dy);
      const strength = Phaser.Math.Clamp((length - STICK_DEADZONE) / (STICK_RANGE - STICK_DEADZONE), 0, 1);
      this.move = length > STICK_DEADZONE ? { x: dx / length * strength, y: dy / length * strength } : { x: 0, y: 0 };
      const knobTravel = Math.min(length, STICK_RANGE);
      if (this.knobElement) this.knobElement.style.transform = length > 0 ? `translate(${dx / length * knobTravel}px,${dy / length * knobTravel}px)` : 'translate(0,0)';
      if (length > STICK_DEADZONE && !this.announcedMoving) { this.announcedMoving = true; this.bridge.moving(); }
    });
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => { if (pointer.id === this.pointerId) this.resetInput(); });
    this.input.on('pointerupoutside', () => this.resetInput());
    this.game.events.on('blur', () => this.resetInput());
    // Canvas text needs a repaint after the local web font finishes loading.
    void document.fonts.load('18px "Starfall Serif SC"').then(() => {
      if (!this.sys.isActive()) return;
      this.postboxLabel.updateText();
      this.beacons.forEach(beacon => beacon.label.updateText());
      this.siteViews.forEach(site => site.label.updateText());
    }).catch(() => { /* Platform fonts remain readable if font loading fails. */ });
  }

  resetInput() {
    this.move = { x: 0, y: 0 }; this.pointerId = null;
    if (this.stickElement) this.stickElement.hidden = true;
    if (this.knobElement) this.knobElement.style.transform = 'translate(0,0)';
  }
  pauseFeedback() { this.cameras.main?.resetFX(); this.pullSparks.forEach(spark => spark.view.setVisible(false)); }
  diagnostics() {
    const bounds = this.game.canvas.getBoundingClientRect();
    return {
      rendering: {
        canvasWidth: this.game.canvas.width, canvasHeight: this.game.canvas.height,
        cssWidth: bounds.width, cssHeight: bounds.height,
        density: this.scale.displayScale.x, zoom: this.cameras.main.zoom,
        terrainPixels: [this.terrain.width, this.terrain.height],
        spritePixels: [this.courier.width, this.courier.height],
        staticArtReadbackBytes: [this.terrain.texture, this.courier.texture].reduce((sum, texture) => sum + ('imageData' in texture ? (texture as Phaser.Textures.CanvasTexture).imageData.data.byteLength : 0), 0)
      },
      ambientLights: this.ambient.length,
      performance: { renderedFrames: this.renderedFrames, fpsLimit: this.game.loop.fpsLimit, loopRunning: this.game.loop.running, meanMs: this.frameBudget.meanMs, reduced: this.frameBudget.reduced, limits: effectBudget(this.frameBudget, this.reduced) },
      highContrast: this.bridge.contrast(),
      feel: { ...this.feel, pullSparks: this.pullSparks.length, lastShake: this.lastShake, critical: this.bridge.state().player.hp === 1 },
      ghost: { visible: this.ghost.visible, points: this.bridge.trail()?.points.length ?? 0, x: this.ghost.x, y: this.ghost.y },
      reducedMotion: this.reduced,
      livingEffects: { sparks: this.sparks.length, rings: this.rings.length, lightning: this.lightning.length },
      effectAgeTotal: this.sparks.reduce((sum, effect) => sum + effect.age, 0) + this.rings.reduce((sum, effect) => sum + effect.age, 0) + this.lightning.reduce((sum, effect) => sum + effect.age, 0),
      encounterSites: [...this.siteViews.entries()].map(([id, view]) => ({ id, texture: view.art.texture.key, claimed: view.claimed, x: view.base.x, y: view.base.y, label: view.label.text })),
      worldActive: this.worldActive(this.bridge.state()),
      eliteWarning: this.eliteWarningVisible,
      playerGlowBlend: this.light.blendMode,
      pickupTextures: [...this.pickupViews.values()].map(view => view.texture.key),
      pickupNotes: this.pickupNotes.map(note => ({ text: note.view.text, age: note.age, visible: note.view.visible })),
      collectibleViews: [...this.pickupViews.values()].map(view => ({ texture: view.texture.key, x: view.x, y: view.y, width: view.displayWidth, alpha: view.alpha })),
      decorativeAlphaMax: Math.max(0, ...this.ambient.map(dot => dot.view.alpha)),
      worldLabels: [...this.beacons.map(beacon => beacon.label), ...[...this.siteViews.values()].map(site => site.label)].map(label => ({ text: label.text, background: label.style.backgroundColor, fontSize: label.style.fontSize })),
      courierWorldScale: this.courier.displayWidth / ART_SPRITES.courier.width,
      courierBounds: { ...this.courier.getBounds(), depth: this.courier.depth },
      postboxCaption: { text: this.postboxLabel.text, ...this.postboxLabel.getBounds(), depth: this.postboxLabel.depth },
      fps: this.game.loop.actualFps,
      objects: this.children.length
    };
  }
  resizeCamera() {
    const bounds = this.game.canvas.getBoundingClientRect();
    this.cameras.main.setZoom(cameraZoom(bounds.width, this.scale.displayScale.x));
  }
  buildTextures() {
    // Each source mark is authored in world units and rasterized at 3×.
    // Display transforms below restore its original world size.
    for (const [key, art] of Object.entries({ ...ART_SPRITES, ...EFFECT_SPRITES })) {
      this.bakeTexture(key, art.width, art.height, ART_DENSITY, art.draw);
    }
    this.bakeTexture('glow', 192, 192, 1, ctx => {
      const radial = ctx.createRadialGradient(96, 96, 0, 96, 96, 96);
      radial.addColorStop(0, 'rgba(255,255,255,.32)');
      radial.addColorStop(.22, 'rgba(255,255,255,.14)');
      radial.addColorStop(.6, 'rgba(255,255,255,.025)');
      radial.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = radial; ctx.fillRect(0, 0, 192, 192);
    });
  }

  private bakeTexture(key: string, width: number, height: number, density: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = width * density; canvas.height = height * density;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error(`Unable to draw art: ${key}`);
    ctx.scale(density, density); draw(ctx);
    // Static Texture sources keep the canvas for WebGL restoration without
    // CanvasTexture's unused full-size ImageData readback (~26 MiB for terrain).
    const texture = this.textures.create(key, canvas);
    if (!texture) throw new Error(`Unable to register art: ${key}`);
    texture.add('__BASE', 0, 0, 0, canvas.width, canvas.height);
  }

  drawMeadow() {
    this.bakeTexture('meadow-ground', WORLD.width, WORLD.height, GROUND_DENSITY, ctx => renderWoodland(ctx, WORLD.width, WORLD.height));
    this.terrain = this.add.image(0, 0, 'meadow-ground').setOrigin(0).setDisplaySize(WORLD.width, WORLD.height).setDepth(0);
    this.add.image(600, 720, 'postbox').setOrigin(.5, .82).setScale(1 / ART_DENSITY).setDepth(2);
    this.postboxLabel = this.add.text(600, 825, '星  夜  邮  局', { fontFamily: '"Starfall Serif SC",serif', fontSize: '18px', color: '#e4e4cd', backgroundColor: 'rgba(13,24,29,.86)', padding: { x: 8, y: 5 }, resolution: 3 }).setOrigin(.5).setDepth(10.2);
    let seed = 97;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 22; i++) {
      const dot = this.add.image(rand() * 1200, rand() * 1400, 'dot').setTint(0x9fae97).setScale((.1 + rand() * .1) / ART_DENSITY).setAlpha(.1).setBlendMode(Phaser.BlendModes.NORMAL).setDepth(1);
      this.ambient.push({ view: dot, x: dot.x, y: dot.y, phase: rand() * Math.PI * 2, speed: .35 + rand() * .4 });
    }
  }

  update(_time: number, delta: number) {
    this.renderedFrames++;
    const realDt = Math.min(delta / 1000, .05);
    const before = this.bridge.state();
    if (this.lastRun !== before) this.resetRun(before);
    const wasActive = this.worldActive(before);
    observeFrame(this.frameBudget, delta, wasActive);
    this.trimEffects();
    // A choice can enqueue a new event before the next simulation step clears its queue.
    if (wasActive) this.consumeEvents(before.events, before);
    const dt = advanceFeel(this.feel, realDt, before.player.hp, wasActive, this.reduced);
    const previousElapsed = before.elapsed;
    this.bridge.tick(dt, { ...this.move, dash: false });
    const state = this.bridge.state();
    if (this.lastRun !== state) this.resetRun(state);
    const active = this.worldActive(state);
    this.bridge.critical(active && state.player.hp === 1);
    this.bridge.pressure(active ? battleIntensity(state.enemies, state.player, state.shots.filter(shot => shot.hostile && Math.hypot(shot.x - state.player.x, shot.y - state.player.y) < 340).length) : 0);
    this.drawGhost(state, active);
    const annotations = this.bridge.active();
    this.dynamic.setVisible(annotations); this.marker.setVisible(annotations);
    this.postboxLabel.setVisible(annotations && this.aboveControls(this.postboxLabel.y, this.postboxLabel.height));
    for (const beacon of this.beacons) beacon.label.setVisible(annotations && this.aboveControls(beacon.base.y + beacon.label.y, beacon.label.height));
    for (const site of this.siteViews.values()) site.label.setVisible(annotations && this.aboveControls(site.base.y + site.label.y, site.label.height));
    for (const note of this.pickupNotes) note.view.setVisible(annotations);
    for (const spark of this.pullSparks) spark.view.setVisible(annotations);
    if (!active && (wasActive || this.hadActiveFrame)) this.resetInput();
    this.hadActiveFrame = active;
    this.advanceEffects(wasActive && state === before ? Math.max(0, state.elapsed - previousElapsed) : 0);
    // Include the tick which opened a choice or ended the run, exactly once.
    if (wasActive || active) this.consumeEvents(state.events, state);
    const contrast = this.bridge.contrast();
    if (!wasActive && !active && this.lastPaintedRun === state && contrast === this.lastContrast) return;
    this.lastContrast = contrast;
    this.lastPaintedRun = state;
    const expedition = this.expedition(state);
    const awakenings = expedition.awakenings ?? [];
    const storm = awakenings.includes('storm'), frost = awakenings.includes('frost'), solar = awakenings.includes('solar');
    const lantern = expedition.lantern ?? 'ember';
    const lampColor = LAMP_COLORS[lantern] ?? COLORS.gold;
    if (this.lastLantern !== lantern) { this.light.setTint(lampColor); this.lampSpark.setTint(lampColor); this.lastLantern = lantern; }
    const route = expedition.route ?? 'meadow';
    this.terrain.setTint(contrast ? route === 'eclipse' ? 0x778895 : 0x8c9e9d : route === 'eclipse' ? 0xa7afca : 0xffffff); this.lastRoute = route;
    const t = state.elapsed, motion = this.reduced ? 0 : t;
    const p = state.player;
    const moving = active && (Math.hypot(this.move.x, this.move.y) > .1 || p.dashTime > 0);
    const bob = this.reduced ? 0 : moving ? Math.sin(motion * 15) * 2 : Math.sin(motion * 2) * 1.2;
    const flipped = Math.cos(p.facing) < -.2;
    this.courier.setPosition(p.x, p.y + bob).setFlipX(flipped).setRotation(moving ? Math.sin(motion * 10) * .035 : 0);
    this.courier.setAlpha(p.invincible > .1 ? this.reduced ? .75 : Math.floor(t * 14) % 2 ? .55 : 1 : 1);
    const firePulse = this.reduced ? 0 : Math.sin(motion * 3.2) * .05;
    const lampX = p.x + (flipped ? 26 : -26) * COURIER_SCALE;
    const lampY = p.y - 3 * COURIER_SCALE + bob;
    this.groundLight.setPosition(p.x, p.y + 25).setTint(lampColor).setAlpha(moving ? .28 : .24).setScale(1.25 + firePulse);
    this.light.setPosition(lampX, lampY).setTint(lampColor).setAlpha(.22 + firePulse * .4).setScale(.92 + firePulse);
    this.lampSpark.setPosition(lampX, lampY);
    this.dynamic.clear(); this.marker.clear();
    this.dynamic.lineStyle(4, 0x101e23, .7).strokeEllipse(p.x, p.y + 26, 60, 24);
    this.dynamic.lineStyle(1.8, 0xe3d09b, .7).strokeEllipse(p.x, p.y + 26, 60, 24);
    this.syncSites(state, motion, active);
    this.drawEliteWarning(state, active);
    if (!this.reduced) for (const dot of this.ambient) {
      const phase = motion * dot.speed + dot.phase;
      dot.view.setPosition(dot.x + Math.sin(phase) * 12, dot.y + Math.cos(phase) * 9).setAlpha(.08 + (Math.sin(phase) + 1) * .03);
    }
    this.sync(this.enemyViews, state.enemies, item => item.kind, (view, item) => {
      const phaseTwo = item.kind === 'boss' && item.hp / item.maxHp <= .6;
      const charging = item.kind === 'spitter' && item.attack <= .65;
      const bob = this.reduced ? 0 : Math.sin(motion * 5 + item.id) * 2;
      view.setPosition(item.x, item.y + bob).setRotation(item.kind === 'moth' ? Math.sin(motion * 9 + item.id) * .08 : 0);
      view.setTint(item.hit > 0 ? 0xffe9ad : phaseTwo ? 0xffaa9e : charging ? 0xffdbb0 : item.elite ? 0xffe0b6 : 0xffffff)
        .setScale((item.elite ? 1.12 : 1) * (item.hit > 0 && !this.reduced ? 1.08 : 1) / ART_DENSITY).setDepth(5);
      if (item.elite) this.drawElite(item, motion);
      if (contrast) this.dynamic.lineStyle(1.5, 0xe2e8d4, .8).strokeEllipse(item.x, item.y + item.radius * .6, item.radius * 2 + 12, item.radius + 8);
      if (charging) this.drawSpitterTell(item, p);
      if (item.hit > 0) {
        this.dynamic.lineStyle(2, COLORS.gold, .75).lineBetween(item.x - 12, item.y - 6, item.x - 5, item.y - 11).lineBetween(item.x + 6, item.y + 3, item.x + 13, item.y - 2);
      }
    });
    let attractionTrails = 0;
    this.sync(this.pickupViews, state.pickups, pickupTexture, (view, item) => {
      const dx = p.x - item.x, dy = p.y - item.y, d = Math.hypot(dx, dy);
      const attracted = active && d < p.magnet && d > 20;
      const pulse = this.reduced ? 0 : Math.sin(motion * 3 + item.id);
      view.setPosition(item.x, item.y + pulse * 2.5).setAlpha(.94 + pulse * .06)
        .setTint(0xffffff).setScale((Math.min(1.05, .8 + item.xp * .012) + pulse * .035) / ART_DENSITY).setDepth(4);
      if (contrast) {
        this.dynamic.fillStyle(0x07141a, .85).fillCircle(item.x, view.y, 15);
        this.dynamic.lineStyle(1.8, 0xfff4c5, 1).beginPath().moveTo(item.x, view.y - 16).lineTo(item.x + 5, view.y - 4).lineTo(item.x + 14, view.y).lineTo(item.x + 5, view.y + 4).lineTo(item.x, view.y + 16).lineTo(item.x - 5, view.y + 4).lineTo(item.x - 14, view.y).lineTo(item.x - 5, view.y - 4).closePath().strokePath();
      }
      if (attracted && attractionTrails++ < 16) {
        const length = this.reduced ? 8 : 12 + Math.min(12, d * .04);
        this.dynamic.lineStyle(2, experienceTint(item.xp), .4).lineBetween(item.x - dx / d * length, item.y - dy / d * length, item.x, item.y);
        this.dynamic.lineStyle(1, COLORS.gold, .18).strokeCircle(item.x, item.y, 11);
      }
    });
    this.sync(this.shotViews, state.shots, item => item.hostile ? 'spore' : 'bullet', (view, item) => {
      view.setPosition(item.x, item.y).setRotation(Math.atan2(item.vy, item.vx)).setTint(item.hostile ? 0xffffff : item.pierce > 0 ? COLORS.gold : storm || p.chain > 0 ? COLORS.blue : lampColor).setScale(.8 / ART_DENSITY).setDepth(6);
    });
    let trailCount = 0;
    for (const shot of state.shots) {
      const dx = shot.x - p.x, dy = shot.y - p.y;
      if (dx * dx + dy * dy > 560 * 560 || trailCount >= 28) continue;
      trailCount++;
      const length = shot.hostile ? 15 : 23, speed = Math.max(1, Math.hypot(shot.vx, shot.vy));
      const color = shot.hostile ? COLORS.coral : shot.pierce > 0 ? COLORS.gold : storm || p.chain > 0 ? COLORS.blue : lampColor;
      this.dynamic.lineStyle(shot.hostile ? 2.2 : 1.8, color, shot.hostile ? .47 : .52).lineBetween(shot.x - shot.vx / speed * length, shot.y - shot.vy / speed * length, shot.x, shot.y);
      this.dynamic.lineStyle(.8, 0xffffff, .32).lineBetween(shot.x - shot.vx / speed * length * .52, shot.y - shot.vy / speed * length * .52, shot.x, shot.y);
    }
    const boss = state.enemies.find(enemy => enemy.kind === 'boss');
    const phaseTwo = boss && boss.hp / boss.maxHp <= .6;
    if (boss && phaseTwo) {
      this.dynamic.lineStyle(2, COLORS.ember, .5).strokeEllipse(boss.x, boss.y + 23, 108, 45);
      this.dynamic.lineStyle(1, COLORS.coral, .28).strokeEllipse(boss.x, boss.y + 23, 122, 53);
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        const x = boss.x + Math.cos(a) * 49, y = boss.y + Math.sin(a) * 49;
        this.dynamic.fillStyle(COLORS.ember, .65).fillTriangle(x, y - 4, x - 3, y + 3, x + 3, y + 3);
      }
    }
    const tellTime = phaseTwo ? .6 : .75;
    if (boss && boss.attack <= tellTime) {
      const charge = Phaser.Math.Clamp((tellTime - boss.attack) / tellTime, 0, 1);
      const radius = 40 + charge * 34;
      const color = phaseTwo ? COLORS.ember : COLORS.coral;
      this.dynamic.lineStyle(phaseTwo ? 3 : 2, color, .38 + charge * .4).strokeCircle(boss.x, boss.y, radius);
      if (phaseTwo) this.dynamic.lineStyle(1, COLORS.coral, .35).strokeCircle(boss.x, boss.y, radius + 9);
      const spokes = phaseTwo ? 12 : 8;
      for (let i = 0; i < spokes; i++) {
        const angle = i * Math.PI * 2 / spokes + state.elapsed * .2;
        this.dynamic.lineStyle(2, color, .25 + charge * .55).beginPath()
          .moveTo(boss.x + Math.cos(angle) * 20, boss.y + Math.sin(angle) * 20)
          .lineTo(boss.x + Math.cos(angle) * radius, boss.y + Math.sin(angle) * radius).strokePath();
      }
    }
    let focused = boss && Math.hypot(boss.x - p.x, boss.y - p.y) < 470 ? boss : undefined;
    if (!focused) {
      let nearest = 470;
      for (const enemy of state.enemies) {
        if (enemy.kind === 'boss') continue;
        const d = Math.hypot(enemy.x - p.x, enemy.y - p.y);
        if (d < nearest) { nearest = d; focused = enemy; }
      }
    }
    if (focused && focused.kind !== 'boss' && !focused.elite) this.drawHealth(focused, false);
    const ready = state.cargo >= cargoRequired(state);
    this.beacons.forEach((beacon, i) => {
      const s = state.beacons[i];
      beacon.glow.setAlpha(s.lit ? .21 + Math.sin(motion * 2) * .015 : .025);
      if (beacon.lit !== s.lit) {
        beacon.lit = s.lit;
        beacon.lamp.setTint(s.lit ? 0xffffff : 0x647d70);
        beacon.label.setColor(s.lit ? '#ffdf9d' : '#9db5a2');
      }
      if (!s.lit) {
        this.dynamic.lineStyle(2, ready ? COLORS.gold : 0x79967d, ready ? .6 : .23).strokeEllipse(s.x, s.y + 12, 130, 75);
        if (s.progress > 0) {
          const channel = state.beacons.filter(beacon => beacon.lit).length === 2 ? 1.05 : .65;
          this.dynamic.lineStyle(5, COLORS.gold).beginPath().arc(s.x, s.y - 55, 35, -Math.PI / 2, -Math.PI / 2 + Phaser.Math.Clamp(s.progress / channel, 0, 1) * Math.PI * 2).strokePath();
        }
      }
    });
    const orbitColor = frost ? 0xb6e7ee : solar ? COLORS.ember : COLORS.gold;
    if (p.orbit) this.dynamic.lineStyle(.8, orbitColor, .08).strokeCircle(p.x, p.y, 78);
    for (let i = 0; i < p.orbit; i++) {
      const a = state.elapsed * 2.7 + i * Math.PI * 2 / p.orbit;
      const x = p.x + Math.cos(a) * 78, y = p.y + Math.sin(a) * 78;
      this.dynamic.lineStyle(1, orbitColor, .35).beginPath().arc(p.x, p.y, 78, a - .25, a).strokePath();
      this.dynamic.fillStyle(orbitColor, .9).fillPoints([{ x, y: y - 7 }, { x: x + 4, y }, { x, y: y + 7 }, { x: x - 3, y }], true);
      this.dynamic.lineStyle(.8, 0xf0e6c7, .7).lineBetween(x, y - 5, x, y + 3);
    }
    if (p.frost || frost) for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      this.dynamic.lineStyle(frost ? 1.2 : .8, 0xa6c4cb, frost ? .24 : .13).beginPath().arc(p.x, p.y, 170, a + .1, a + .7).strokePath();
    }
    if (p.aegis) this.dynamic.lineStyle(2, solar ? COLORS.gold : COLORS.violet, p.aegisCooldown <= 0 ? .55 : .15).strokeCircle(p.x, p.y, 36);
    if (p.comet && p.dashTime > 0) this.dynamic.fillStyle(COLORS.ember, .22).fillCircle(p.x, p.y + 9, 20 + Math.sin(motion * 26) * 5);
    if (p.dashTime > 0 && !this.reduced) {
      const dx = Math.cos(p.facing), dy = Math.sin(p.facing);
      this.dynamic.lineStyle(5, lampColor, .2).lineBetween(p.x - dx * 40, p.y - dy * 40 + 8, p.x - dx * 12, p.y - dy * 12 + 8);
      this.dynamic.lineStyle(2, 0xfff1cd, .45).lineBetween(p.x - dx * 36, p.y - dy * 36 + 5, p.x - dx * 10, p.y - dy * 10 + 5);
    }
    if (lantern === 'guardian') this.dynamic.lineStyle(1, COLORS.violet, .3).strokeEllipse(p.x, p.y + 10, 48, 24);
    if (lantern === 'storm' || storm) {
      this.dynamic.lineStyle(storm ? 2 : 1.5, COLORS.blue, storm ? .78 : .55).beginPath()
        .moveTo(p.x - 28, p.y - 32).lineTo(p.x - 34, p.y - 20).lineTo(p.x - 26, p.y - 22).lineTo(p.x - 32, p.y - 10).strokePath();
    }
    if (storm) this.dynamic.lineStyle(1, COLORS.blue, .28).beginPath().arc(p.x, p.y, 45, -.8 + motion * .4, .8 + motion * .4).strokePath();
    if (frost) for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, x = p.x + Math.cos(a) * 170, y = p.y + Math.sin(a) * 170;
      this.dynamic.lineStyle(1.5, 0xc8eff0, .45).lineBetween(x - 4, y, x + 4, y).lineBetween(x, y - 4, x, y + 4);
    }
    if (solar) {
      this.dynamic.lineStyle(1.5, COLORS.ember, .42).strokeCircle(p.x, p.y, 44);
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + motion * .25;
        this.dynamic.lineStyle(2, COLORS.gold, .5).lineBetween(p.x + Math.cos(a) * 45, p.y + Math.sin(a) * 45, p.x + Math.cos(a) * 50, p.y + Math.sin(a) * 50);
      }
    }
    this.drawEffects();
    if (state.bossDefeated) {
      this.marker.lineStyle(3, COLORS.gold, .7).strokeEllipse(600, 720, 130 + Math.sin(motion * 3) * 8, 82);
      this.marker.fillStyle(COLORS.gold, .04).fillCircle(600, 720, 80);
    }
    const goal = objective(state).target;
    if (active && Math.hypot(goal.x - p.x, goal.y - p.y) > 110 && (ready || state.bossSpawned)) {
      const a = Math.atan2(goal.y - p.y, goal.x - p.x);
      const x = p.x + Math.cos(a) * 95, y = p.y + Math.sin(a) * 95;
      this.marker.lineStyle(2, COLORS.gold, .7).beginPath().moveTo(x + Math.cos(a - .6) * -12, y + Math.sin(a - .6) * -12).lineTo(x, y).lineTo(x + Math.cos(a + .6) * -12, y + Math.sin(a + .6) * -12).strokePath();
    }
  }

  sync<T extends { id: number; x: number; y: number }>(map: Map<number, Phaser.GameObjects.Image>, items: T[], texture: (item: T) => string, update: (view: Phaser.GameObjects.Image, item: T) => void) {
    const ids = this.liveIds; ids.clear();
    for (const item of items) ids.add(item.id);
    map.forEach((view, id) => { if (!ids.has(id)) { view.destroy(); map.delete(id); } });
    items.forEach(item => { let view = map.get(item.id); if (!view) { view = this.add.image(item.x, item.y, texture(item)); map.set(item.id, view); } update(view, item); });
  }

  private expedition(state: Run): Expedition { return state.expedition; }
  private trimEffects() {
    const limits = effectBudget(this.frameBudget, this.reduced);
    while (this.sparks.length > limits.sparks) this.sparks.shift()!.view.destroy();
    while (this.pullSparks.length > limits.pulls) this.pullSparks.shift()!.view.destroy();
    if (this.rings.length > limits.rings) this.rings.splice(0, this.rings.length - limits.rings);
    if (this.lightning.length > limits.lightning) this.lightning.splice(0, this.lightning.length - limits.lightning);
    this.ambient.forEach((dot, index) => dot.view.setVisible(index < limits.ambient));
  }
  private drawGhost(state: Run, active: boolean) {
    const trail = this.bridge.trail();
    if (!trail || trail.runId === state.adventure.id) { this.ghost.setVisible(false); this.ghostInk.setVisible(false); return; }
    if (this.ghostKey !== trail.runId) {
      this.ghostKey = trail.runId; this.ghostInk.clear();
      this.ghostInk.lineStyle(1.3, 0x92b3b4, .16);
      const points = trail.points;
      for (let i = 1; i < points.length; i++) {
        if (i % 3 === 0 || Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y) > 140) continue;
        this.ghostInk.lineBetween(points[i - 1].x, points[i - 1].y, points[i].x, points[i].y);
      }
    }
    this.ghostInk.setVisible(active);
    const points = trail.points;
    const right = points.findIndex(point => point.t >= state.elapsed);
    if (!active || this.reduced || right === -1) { this.ghost.setVisible(false); return; }
    const b = points[right], a = points[Math.max(0, right - 1)], t = b.t > a.t ? Math.min(1, Math.max(0, (state.elapsed - a.t) / (b.t - a.t))) : 0;
    this.ghost.setPosition(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t).setFlipX(b.x < a.x).setVisible(true);
  }
  private aboveControls(worldY: number, height: number) {
    const cam = this.cameras.main, density = this.scale.displayScale.y;
    const labelBottom = (worldY + height / 2 - cam.worldView.y) * cam.zoom / density;
    return labelBottom < this.scale.height / density - 170;
  }
  private worldActive(state: Run) {
    return this.bridge.active() && state.status === 'playing' && !state.choices.length
      && !this.expedition(state).relicChoices?.length && state.adventure?.pendingSite == null && !state.adventure?.boonChoices.length;
  }

  private resetRun(state: Run) {
    [this.enemyViews, this.pickupViews, this.shotViews].forEach(map => { map.forEach(view => view.destroy()); map.clear(); });
    this.siteViews.forEach(view => view.base.destroy(true)); this.siteViews.clear();
    this.sparks.forEach(spark => spark.view.destroy());
    this.pickupNotes.forEach(note => note.view.destroy()); this.pickupNotes = [];
    this.pullSparks.forEach(spark => spark.view.destroy()); this.pullSparks = [];
    this.feel = createFeelClock(); this.cameras.main.resetFX(); this.lastShake = { pixels: 0, duration: 0 };
    this.sparks = []; this.rings = []; this.lightning = [];
    this.seenEvents = new WeakSet<object>();
    this.lastRun = state; this.lastSeed = state.seed; this.lastPaintedRun = undefined;
    this.announcedMoving = false;
    this.eliteWarningVisible = false;
    this.resetInput();
  }

  private syncSites(state: Run, motion: number, active: boolean) {
    const sites: Site[] = state.adventure?.sites ?? [];
    this.siteViews.forEach((view, id) => { if (!sites.some(site => site.id === id)) { view.base.destroy(true); this.siteViews.delete(id); } });
    for (const site of sites) {
      let view = this.siteViews.get(site.id);
      const color = site.kind === 'spring' ? 0xb8c4a4 : COLORS.violet;
      if (!view) {
        const glow = this.add.image(0, -5, 'glow').setTint(color).setScale(1.8).setAlpha(.3).setBlendMode(Phaser.BlendModes.ADD);
        const art = this.add.image(0, 0, `site-${site.kind}`).setOrigin(.5, .79).setScale(1 / ART_DENSITY);
        const label = this.add.text(0, 44, '', {
          fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif', fontSize: '18px', color: '#d6d7c3',
          stroke: '#101e25', strokeThickness: 1, backgroundColor: 'rgba(13,24,29,.82)', padding: { x: 8, y: 5 }, align: 'center', lineSpacing: 3, resolution: 3
        }).setOrigin(.5, 0);
        const base = this.add.container(site.x, site.y, [glow, art, label]).setDepth(2.3);
        view = { base, art, glow, label, claimed: null, labelState: '' };
        this.siteViews.set(site.id, view);
      }
      view.base.setPosition(site.x, site.y);
      view.label.setVisible(this.bridge.active() && this.aboveControls(site.y + view.label.y, view.label.height));
      const d = Math.hypot(state.player.x - site.x, state.player.y - site.y);
      const near = active && !site.claimed && d < 130;
      const name = site.kind === 'spring' ? '月露茶亭' : '观星台';
      const nextLabel = site.claimed ? `${name} · 已拜访` : near ? `${name}\n${d < 65 ? '松手停留 · 查看馈赠' : '可选奇遇 · 靠近后停留'}` : `${name} · 可选`;
      if (view.labelState !== nextLabel) { view.labelState = nextLabel; view.label.setText(nextLabel); }
      if (view.claimed !== site.claimed) {
        view.claimed = site.claimed;
        view.art.setAlpha(site.claimed ? .46 : 1);
        view.label.setColor(site.claimed ? '#86938b' : site.kind === 'spring' ? '#c4cbb4' : '#c1b9d0');
      }
      view.glow.setVisible(!site.claimed).setAlpha((near ? .16 : .06) + (this.reduced ? 0 : Math.sin(motion * 1.6 + site.id) * .025));
      if (site.claimed) continue;
      const alpha = near ? .65 : .25;
      this.dynamic.lineStyle(near ? 2 : 1.4, color, alpha).strokeEllipse(site.x, site.y + 9, 132, 76);
      // The 65-unit halo matches the rule's activation radius; no moving beacon or distant marker is implied.
      if (near && site.progress > 0) {
        const progress = Phaser.Math.Clamp(site.progress / .65, 0, 1);
        this.marker.lineStyle(3, 0x09232b, .9).strokeCircle(site.x, site.y - 31, 40);
        this.marker.lineStyle(3, color, .9).beginPath().arc(site.x, site.y - 31, 40, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2).strokePath();
      }
    }
  }

  private drawEliteWarning(state: Run, active: boolean) {
    const remaining = state.expedition.nextElite - state.elapsed;
    this.eliteWarningVisible = active && remaining > 0 && remaining <= 2;
    if (!this.eliteWarningVisible) return;
    const p = state.player, charge = 1 - remaining / 2;
    // A local crown warning signals incoming pressure without claiming where the random spawn will be.
    this.marker.lineStyle(5, 0x0a2029, .72).strokeEllipse(p.x, p.y + 12, 112, 55);
    this.marker.lineStyle(1.5, COLORS.gold, .35 + charge * .42).strokeEllipse(p.x, p.y + 12, 112, 55);
    for (let i = 0; i < 3; i++) {
      const x = p.x - 12 + i * 12, y = p.y + 47;
      this.marker.lineStyle(2, COLORS.gold, charge >= i / 3 ? .88 : .28).beginPath().moveTo(x - 4, y + 4).lineTo(x, y).lineTo(x + 4, y + 4).strokePath();
    }
  }

  private drawHealth(enemy: Enemy, elite: boolean) {
    const ratio = Phaser.Math.Clamp(enemy.hp / enemy.maxHp, 0, 1);
    const width = elite ? 48 : 42, height = elite ? 5 : 4;
    const x = enemy.x - width / 2, y = enemy.y - enemy.radius - (elite ? 26 : 13);
    this.dynamic.fillStyle(0x071b22, .88).fillRoundedRect(x - 1, y - 1, width + 2, height + 2, 2);
    const color = elite ? COLORS.gold : ratio > .55 ? COLORS.mint : ratio > .25 ? COLORS.gold : COLORS.coral;
    if (ratio > 0) this.dynamic.fillStyle(color, .96).fillRoundedRect(x, y, width * ratio, height, 2);
  }

  private drawElite(enemy: Enemy, t: number) {
    const r = enemy.radius + 12;
    this.dynamic.fillStyle(COLORS.gold, .055).fillEllipse(enemy.x, enemy.y + 8, r * 2.3, r * 1.25);
    this.dynamic.lineStyle(1.5, COLORS.gold, .48).strokeEllipse(enemy.x, enemy.y + 8, r * 2.3, r * 1.25);
    const y = enemy.y - enemy.radius - 11;
    this.dynamic.lineStyle(2, COLORS.gold, .95).beginPath().moveTo(enemy.x - 9, y + 4).lineTo(enemy.x - 11, y - 3)
      .lineTo(enemy.x - 4, y).lineTo(enemy.x, y - 7).lineTo(enemy.x + 4, y).lineTo(enemy.x + 11, y - 3).lineTo(enemy.x + 9, y + 4).closePath().strokePath();
    this.dynamic.fillStyle(COLORS.gold, .75).fillCircle(enemy.x - r - 2, enemy.y + 7 + Math.sin(t * 2) * 3, 2).fillCircle(enemy.x + r + 2, enemy.y + 7 - Math.sin(t * 2) * 3, 2);
    this.drawHealth(enemy, true);
  }

  private drawSpitterTell(enemy: Enemy, player: Run['player']) {
    const charge = Phaser.Math.Clamp((.65 - enemy.attack) / .65, 0, 1);
    const a = Math.atan2(player.y - enemy.y, player.x - enemy.x);
    const reach = 80 + charge * 70, spread = .16;
    const g = this.dynamic;
    g.fillStyle(COLORS.coral, .035 + charge * .045).fillTriangle(enemy.x, enemy.y,
      enemy.x + Math.cos(a - spread) * reach, enemy.y + Math.sin(a - spread) * reach,
      enemy.x + Math.cos(a + spread) * reach, enemy.y + Math.sin(a + spread) * reach);
    g.lineStyle(1.5, COLORS.coral, .3 + charge * .4).beginPath().moveTo(enemy.x + Math.cos(a) * 22, enemy.y + Math.sin(a) * 22)
      .lineTo(enemy.x + Math.cos(a) * reach, enemy.y + Math.sin(a) * reach).strokePath();
    g.lineStyle(2, COLORS.gold, .5 + charge * .4).beginPath().arc(enemy.x, enemy.y + 13, 12 + charge * 4, -Math.PI / 2, -Math.PI / 2 + charge * Math.PI * 2).strokePath();
    // Three pips fill steadily instead of flashing, including in reduced motion mode.
    for (let i = 0; i < 3; i++) g.fillStyle(COLORS.coral, charge > i / 3 ? .95 : .2).fillCircle(enemy.x - 6 + i * 6, enemy.y - 28, 2);
  }

  private consumeEvents(events: Run['events'], state: Run) {
    let cargo = 0, xp = 0;
    for (const e of events) {
      if (this.seenEvents.has(e)) continue;
      this.seenEvents.add(e);
      if (e.kind === 'pickup') { cargo += e.cargo ?? 0; xp += e.xp ?? 0; }
      if (e.kind === 'kill') requestHitStop(this.feel, this.reduced);
      if (e.kind === 'dash') this.shakePixels(2, 80);
      if (e.kind === 'hit') { this.shakePixels(e.id === 'boss' ? 5 : 3, e.id === 'boss' ? 150 : 100); this.bridge.touch('hit'); }
      if (e.kind === 'pickup') {
        this.bridge.touch('pickup');
        const count = Math.min(5, effectBudget(this.frameBudget, this.reduced).pulls - this.pullSparks.length);
        if (!this.reduced) for (let i = 0; i < count; i++) {
          const angle = i * Math.PI * 2 / 5 + e.x * .1;
          const x = e.x + Math.cos(angle) * 23, y = e.y + Math.sin(angle) * 18;
          const view = this.add.image(x, y, 'dot').setTint(0xe8d49b).setScale(.32 / ART_DENSITY).setDepth(9.5).setVisible(this.bridge.active());
          this.pullSparks.push({ view, x, y, age: 0, life: .24 });
        }
      }
      if (e.kind === 'chain' && e.target) {
        const storm = this.expedition(state).awakenings?.includes('storm') ?? false;
        const dx = e.target.x - e.x, dy = e.target.y - e.y, d = Math.max(1, Math.hypot(dx, dy));
        const points = [{ x: e.x, y: e.y - 8 }];
        for (let i = 1; i < 5; i++) {
          const offset = Math.sin(i * 7.2 + e.x * .13 + e.y) * Math.min(9, d * .08);
          points.push({ x: e.x + dx * i / 5 - dy / d * offset, y: e.y - 8 + dy * i / 5 + dx / d * offset });
        }
        points.push({ x: e.target.x, y: e.target.y - 8 });
        if (this.lightning.length >= effectBudget(this.frameBudget, this.reduced).lightning) this.lightning.shift();
        this.lightning.push({ points, life: this.reduced ? .1 : .13, age: 0, storm });
        this.particles(e.target.x, e.target.y, 'chain');
      } else if (['kill', 'deliver', 'hit', 'dash', 'boss', 'win', 'ward', 'comet', 'pickup', 'awakening', 'elite', 'relic', 'boon'].includes(e.kind)) {
        this.particles(e.x, e.y, e.kind);
      }
      if (['nova', 'awakening', 'relic', 'elite', 'hit', 'ward', 'deliver', 'kill', 'encounter', 'boon'].includes(e.kind)) {
        if (this.rings.length >= effectBudget(this.frameBudget, this.reduced).rings) this.rings.shift();
        const solar = e.id === 'solar';
        const color = e.id && Object.hasOwn(AWAKENINGS, e.id) ? colorNumber(AWAKENINGS[e.id as AwakeningId].color)
          : e.kind === 'relic' && e.id && Object.hasOwn(RELICS, e.id) ? colorNumber(RELICS[e.id as RelicId].color)
          : e.kind === 'boon' && e.id && Object.hasOwn(BOONS, e.id) ? colorNumber(BOONS[e.id as BoonId].color)
          : e.kind === 'encounter' ? COLORS.violet
          : e.kind === 'hit' ? COLORS.coral : e.kind === 'ward' ? COLORS.violet : COLORS.gold;
        this.rings.push({ x: e.x, y: e.y, color, solar, age: 0, kind: e.kind, radius: e.kind === 'nova' ? solar ? 300 : 210 : e.kind === 'deliver' ? 110 : e.kind === 'awakening' ? 116 : e.kind === 'kill' ? 29 : 48, life: e.kind === 'nova' ? .58 : e.kind === 'awakening' ? .85 : e.kind === 'deliver' ? .55 : .38 });
      }
      const pan = Math.max(-1, Math.min(1, (e.x - state.player.x) / 520));
      this.bridge.effect(e.kind, pan);
    }
    if (cargo > 0 || xp > 0) {
      let note = this.pickupNotes.at(-1);
      // A burst of nearby pickups reads as one accurate total, never a text cloud.
      if (note && note.age < .12) { note.cargo += cargo; note.xp += xp; }
      else {
        if (this.pickupNotes.length >= 4) this.pickupNotes.shift()!.view.destroy();
        for (const previous of this.pickupNotes) previous.y -= 20;
        const x = Phaser.Math.Clamp(state.player.x, 120, WORLD.width - 120), y = Math.max(55, state.player.y - 100);
        const view = this.add.text(x, y, '', { fontFamily: '"PingFang SC","Microsoft YaHei",sans-serif', fontSize: '18px', color: '#f4dfa0', stroke: '#102027', strokeThickness: 3, resolution: 3 }).setOrigin(.5).setDepth(11).setVisible(this.bridge.active());
        note = { view, x, y, age: 0, cargo, xp }; this.pickupNotes.push(note);
      }
      note.view.setText([note.cargo > 0 ? `+${note.cargo} 星光` : '', note.xp > 0 ? `经验 +${note.xp}` : ''].filter(Boolean).join(' · '));
    }
  }

  private advanceEffects(dt: number) {
    if (this.reduced && this.sparks.length) { this.sparks.forEach(spark => spark.view.destroy()); this.sparks = []; }
    if (dt <= 0) return;
    const player = this.bridge.state().player;
    this.pullSparks = this.pullSparks.filter(spark => {
      spark.age += dt;
      if (spark.age >= spark.life) { spark.view.destroy(); return false; }
      const t = spark.age / spark.life, f = t * t;
      spark.view.setPosition(spark.x + (player.x - spark.x) * f, spark.y + (player.y - 9 - spark.y) * f).setAlpha(1 - t * .6);
      return true;
    });
    this.pickupNotes = this.pickupNotes.filter(note => {
      note.age += dt;
      if (note.age >= .8) { note.view.destroy(); return false; }
      note.view.setPosition(note.x, note.y - (this.reduced ? 0 : note.age * 28)).setAlpha(Math.min(1, (1 - note.age / .8) * 2.4));
      return true;
    });
    this.sparks = this.sparks.filter(spark => {
      spark.age += dt;
      if (spark.age >= spark.life) { spark.view.destroy(); return false; }
      const f = spark.age / spark.life, ease = 1 - (1 - f) * (1 - f);
      spark.view.setPosition(spark.x + spark.vx * ease, spark.y + spark.vy * ease).setAlpha((1 - f) * .85).setScale(spark.scale * (1 - f * .7) / ART_DENSITY);
      return true;
    });
    this.rings = this.rings.filter(ring => { ring.age += dt; return ring.age < ring.life; });
    this.lightning = this.lightning.filter(bolt => { bolt.age += dt; return bolt.age < bolt.life; });
  }

  private drawEffects() {
    const g = this.dynamic;
    for (const bolt of this.lightning) {
      const alpha = (1 - bolt.age / bolt.life) * (this.reduced ? .65 : .9);
      if (!this.reduced) g.lineStyle(bolt.storm ? 6 : 4, COLORS.blue, alpha * .18).strokePoints(bolt.points, false);
      g.lineStyle(bolt.storm ? 2.5 : 2, 0xc7f1ff, alpha).strokePoints(bolt.points, false);
    }
    for (const ring of this.rings) {
      const f = ring.age / ring.life;
      const radius = this.reduced ? ring.radius : ring.radius * (.3 + f * .7);
      // Broken ink arcs leave the illustration visible beneath reward feedback.
      const pieces = ring.kind === 'nova' || ring.kind === 'awakening' ? 6 : ring.kind === 'kill' ? 2 : 3;
      const alpha = (1 - f) * (ring.kind === 'kill' ? .42 : .65);
      for (let i = 0; i < pieces; i++) {
        const angle = i * Math.PI * 2 / pieces + .2;
        g.lineStyle(ring.kind === 'nova' ? 1.7 : 1.1, ring.color, alpha).beginPath()
          .arc(ring.x, ring.y, radius, angle, angle + Math.PI * 1.35 / pieces).strokePath();
      }
      if (ring.kind === 'nova') {
        g.lineStyle(1, ring.color, (1 - f) * .24).strokeCircle(ring.x, ring.y, radius - 9);
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4, x = ring.x + Math.cos(a) * radius, y = ring.y + Math.sin(a) * radius;
          if (ring.solar) g.lineStyle(2, ring.color, (1 - f) * .65).lineBetween(x, y, ring.x + Math.cos(a) * (radius + 8), ring.y + Math.sin(a) * (radius + 8));
          else g.lineStyle(1.5, ring.color, (1 - f) * .65).lineBetween(x - 4, y, x + 4, y).lineBetween(x, y - 4, x, y + 4);
        }
      }
    }
  }

  particles(x: number, y: number, kind: string) {
    if (this.reduced) return;
    const color = kind === 'hit' ? COLORS.coral : kind === 'kill' ? 0xc2bdcc : kind === 'chain' ? COLORS.blue : kind === 'ward' ? COLORS.violet : kind === 'comet' ? COLORS.ember : COLORS.gold;
    const requested = kind === 'deliver' || kind === 'win' || kind === 'awakening' ? 18 : kind === 'pickup' ? 2 : kind === 'chain' ? 3 : kind === 'comet' ? 5 : kind === 'ward' || kind === 'relic' ? 10 : 7;
    const count = Math.min(requested, effectBudget(this.frameBudget, this.reduced).sparks - this.sparks.length);
    for (let i = 0; i < count; i++) {
      const angle = i / count * Math.PI * 2 + Math.random() * .3;
      const length = kind === 'deliver' || kind === 'awakening' ? 85 : kind === 'pickup' ? 15 : 32;
      const scale = .2 + Math.random() * .45;
      const dot = this.add.image(x, y - 10, 'dot').setTint(color).setScale(scale / ART_DENSITY).setAlpha(.85).setDepth(10);
      this.sparks.push({ view: dot, x, y: y - 10, vx: Math.cos(angle) * length, vy: Math.sin(angle) * length, age: 0, life: kind === 'deliver' || kind === 'awakening' ? .75 : kind === 'pickup' ? .22 : .34, scale });
    }
  }

  private shakePixels(pixels: number, duration: number) {
    if (this.reduced) return;
    this.lastShake = { pixels, duration };
    const cam = this.cameras.main, bounds = this.game.canvas.getBoundingClientRect();
    const intensity = shakeIntensity(pixels, bounds.width, bounds.height, cam.zoom, cam.zoomX, cam.zoomY);
    cam.shake(duration, new Phaser.Math.Vector2(intensity.x, intensity.y), true);
  }
}
