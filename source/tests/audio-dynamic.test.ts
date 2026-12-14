import test from 'node:test';
import assert from 'node:assert/strict';

class Parameter {
  value = 0;
  events: { value: number; at: number; time?: number }[] = [];
  setValueAtTime(value: number, at: number) { this.value = value; this.events.push({ value, at }); }
  setTargetAtTime(value: number, at: number, time: number) { this.value = value; this.events.push({ value, at, time }); }
  exponentialRampToValueAtTime(value: number, at: number) { this.setValueAtTime(value, at); }
  cancelScheduledValues() {}
}
class AudioNode {
  gain = new Parameter(); frequency = new Parameter(); Q = new Parameter(); detune = new Parameter(); pan = new Parameter();
  threshold = new Parameter(); knee = new Parameter(); ratio = new Parameter(); attack = new Parameter(); release = new Parameter();
  type = 'sine'; connections: (AudioNode | Parameter)[] = [];
  startAt: number | undefined; stopAt = Infinity; ended = false; onended: (() => void) | null = null;
  readonly kind: string;
  constructor(kind: string) { this.kind = kind; }
  connect(node: AudioNode | Parameter) { this.connections.push(node); return node; }
  disconnect() { this.connections = []; }
  start(at = 0) { this.startAt = at; }
  stop(at = 0) { this.stopAt = Math.min(this.stopAt, at); }
}
class AudioContext {
  static latest: AudioContext;
  state = 'suspended'; currentTime = 0; destination = new AudioNode('destination'); nodes: AudioNode[] = [];
  constructor() { AudioContext.latest = this; }
  createGain() { return this.make('gain'); }
  createOscillator() { return this.make('oscillator'); }
  createBiquadFilter() { return this.make('filter'); }
  createDynamicsCompressor() { return this.make('compressor'); }
  createStereoPanner() { return this.make('panner'); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  advance(seconds: number) {
    this.currentTime += seconds;
    for (const node of this.nodes) if (!node.ended && node.stopAt <= this.currentTime) { node.ended = true; node.onended?.(); }
  }
  private make(kind: string) { const node = new AudioNode(kind); this.nodes.push(node); return node; }
}

Object.defineProperty(globalThis, 'AudioContext', { value: AudioContext, configurable: true });
const audio = await import('../src/audio.ts?starfall-dynamic-audio-tests');

test('battle pulse waits for an unlocked active scene and uses a fixed pair of sources', async () => {
  audio.setBattleIntensity(.8);
  audio.setSceneActive(true);
  assert.equal(audio.audioDiagnostics().pulseSources, 0, 'a suspended context must not start the dynamic pulse');
  await audio.activateAudio();
  const ctx = AudioContext.latest;
  assert.equal(audio.audioDiagnostics().pulseSources, 2);
  const before = ctx.nodes.length;
  for (let i = 0; i < 200; i++) audio.setBattleIntensity(.35 + i % 5 * .1);
  assert.equal(ctx.nodes.length, before, 'changing battle pressure reuses oscillators instead of creating a loop per frame');
  const active = audio.audioDiagnostics();
  assert.ok(active.pulseGain > 0 && active.pulseGain <= .025, 'the low bed remains below individual effect volume');
  assert.ok(ctx.nodes.some(node => node.kind === 'oscillator' && node.frequency.value >= 50 && node.frequency.value <= 100), 'pulse includes a quiet bass carrier');
});

test('calm, pause and the separate ambience control fade and release pulse nodes', async () => {
  const ctx = AudioContext.latest;
  audio.setBattleIntensity(0);
  assert.equal(audio.audioDiagnostics().pulseGain, 0);
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal(audio.audioDiagnostics().pulseSources, 0);
  audio.setBattleIntensity(.9);
  assert.equal(audio.audioDiagnostics().pulseSources, 2);
  audio.setAmbienceEnabled(false);
  assert.equal(audio.audioDiagnostics().pulseGain, 0);
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal(audio.audioDiagnostics().pulseSources, 0);
  const before = ctx.nodes.length;
  audio.setBattleIntensity(1);
  assert.equal(ctx.nodes.length, before, 'disabled ambience does not allocate battle music');
  audio.setAmbienceEnabled(true);
  assert.equal(audio.audioDiagnostics().pulseSources, 2);
  audio.setSceneActive(false);
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal(audio.audioDiagnostics().pulseSources, 0);
});

test('choice duck scales the master to forty percent while preserving volume, mute and restoration', () => {
  audio.setVolume(.7);
  audio.setAudioDucked(true);
  assert.ok(Math.abs(audio.audioDiagnostics().masterGain - .28) < 1e-9);
  assert.equal(audio.audioDiagnostics().volume, .7, 'duck does not rewrite the saved user preference');
  audio.setVolume(.25);
  assert.equal(audio.audioDiagnostics().masterGain, .1);
  audio.setAudio(false);
  assert.equal(audio.audioDiagnostics().masterGain, 0);
  audio.setAudioDucked(false);
  assert.equal(audio.audioDiagnostics().masterGain, 0, 'closing a choice cannot unmute audio');
  audio.setAudio(true);
  assert.equal(audio.audioDiagnostics().masterGain, .25);
  audio.setAudioDucked(true); audio.setAudioDucked(false);
  assert.equal(audio.audioDiagnostics().masterGain, .25);
});

test('each lighthouse keeps a three-note ascending motif with an intentional variation', () => {
  const ctx = AudioContext.latest, variants: number[][] = [];
  audio.setSceneActive(false); audio.setBattleIntensity(0);
  for (const stage of [0, 1, 2]) {
    ctx.advance(1); audio.setDeliveryStage(stage);
    const before = ctx.nodes.length;
    audio.sound('deliver', -.4);
    const fundamentals = ctx.nodes.slice(before).filter(node => node.kind === 'oscillator' && node.frequency.events.length > 0);
    assert.equal(fundamentals.length, 3, 'exactly three scheduled fundamental notes define the phrase');
    assert.ok(fundamentals[0].frequency.value < fundamentals[1].frequency.value && fundamentals[1].frequency.value < fundamentals[2].frequency.value);
    assert.ok(fundamentals[0].startAt! < fundamentals[1].startAt! && fundamentals[1].startAt! < fundamentals[2].startAt!);
    variants.push(fundamentals.map(node => node.frequency.value));
    assert.ok(audio.audioDiagnostics().voices <= 24);
  }
  assert.ok(variants[0][0] < variants[1][0] && variants[1][0] < variants[2][0], 'successive towers transpose the same upward motif');
  audio.setAudio(false);
});

test('an important delivery queued during iOS suspension retains its original tower phrase', async () => {
  const ctx = AudioContext.latest;
  audio.setAudio(true); audio.setSceneActive(false); audio.setAmbienceEnabled(false);
  ctx.advance(1); ctx.state = 'suspended';
  audio.setDeliveryStage(1); audio.sound('deliver');
  assert.equal(audio.audioDiagnostics().pending, 1);
  audio.setDeliveryStage(2);
  const before = ctx.nodes.length;
  await audio.activateAudio();
  const fundamentals = ctx.nodes.slice(before).filter(node => node.kind === 'oscillator' && node.frequency.events.length > 0);
  assert.equal(fundamentals.length, 3);
  assert.ok(fundamentals[0].frequency.value >= 328 && fundamentals[0].frequency.value <= 331, 'queued middle-tower cue must not turn into the later high phrase');
  assert.equal(audio.audioDiagnostics().pending, 0);
  assert.equal(audio.audioDiagnostics().pulseSources, 0);
  audio.setAudio(false);
});
