import test from 'node:test';
import assert from 'node:assert/strict';

// Node has no Web Audio device. This clocked boundary records the actual graph
// and schedules emitted by audio.ts, including every source's end callback.
class Parameter {
  value = 0;
  events: { value: number; at: number }[] = [];
  setValueAtTime(value: number, at: number) { this.value = value; this.events.push({ value, at }); }
  setTargetAtTime(value: number, at: number) { this.setValueAtTime(value, at); }
  exponentialRampToValueAtTime(value: number, at: number) { this.setValueAtTime(value, at); }
  cancelScheduledValues() {}
}
class AudioNode {
  kind: string;
  gain = new Parameter(); frequency = new Parameter(); Q = new Parameter(); detune = new Parameter(); pan = new Parameter();
  threshold = new Parameter(); knee = new Parameter(); ratio = new Parameter(); attack = new Parameter(); release = new Parameter();
  type = 'sine'; connections: AudioNode[] = [];
  startAt: number | undefined; stopAt = Infinity; ended = false;
  onended: (() => void) | null = null;
  constructor(kind: string) { this.kind = kind; }
  connect(node: AudioNode) { this.connections.push(node); return node; }
  disconnect() { this.connections = []; }
  start(at = 0) { this.startAt = at; }
  stop(at = 0) { this.stopAt = Math.min(this.stopAt, at); }
}
class AudioContext {
  static latest: AudioContext;
  state = 'suspended'; currentTime = 0; destination = new AudioNode('destination');
  nodes: AudioNode[] = [];
  constructor() { AudioContext.latest = this; }
  createGain() { return this.make('gain'); }
  createOscillator() { return this.make('oscillator'); }
  createBiquadFilter() { return this.make('filter'); }
  createDynamicsCompressor() { return this.make('compressor'); }
  createStereoPanner() { return this.make('panner'); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  advance(seconds: number) {
    this.currentTime += seconds;
    for (const node of this.nodes) {
      if (!node.ended && node.stopAt <= this.currentTime) { node.ended = true; node.onended?.(); }
    }
  }
  private make(kind: string) { const node = new AudioNode(kind); this.nodes.push(node); return node; }
}

Object.defineProperty(globalThis, 'AudioContext', { value: AudioContext, configurable: true });
const audio = await import('../src/audio.ts?starfall-pickup-tests');
const oscillators = (nodes: AudioNode[]) => nodes.filter(node => node.kind === 'oscillator');

test('a pickup during iOS suspension is silent and is not replayed on activation', async () => {
  audio.setAmbienceEnabled(false);
  audio.sound('pickup');
  assert.equal(oscillators(AudioContext.latest.nodes).length, 0);
  assert.equal(audio.audioDiagnostics().pending, 0);
  await audio.activateAudio();
  assert.equal(oscillators(AudioContext.latest.nodes).length, 0);
});

test('pickup has a short, quiet upper bell partial distinct from its warm note', () => {
  const ctx = AudioContext.latest, before = ctx.nodes.length;
  audio.sound('pickup', .65);
  const added = ctx.nodes.slice(before), tones = oscillators(added);
  assert.ok(tones.some(node => node.frequency.value > 550 && node.frequency.value < 1000), 'warm fundamental should remain');
  const bell = tones.find(node => node.frequency.value >= 2200 && node.frequency.value <= 3200);
  assert.ok(bell, 'a high bell layer should make the pickup audibly different from impact');
  assert.equal(bell.type, 'sine', 'the upper partial should not add a harsh saw or square edge');
  assert.ok(bell.stopAt - bell.startAt! <= .1, 'bell source should stop within 100 ms');
  const envelope = bell.connections[0];
  assert.ok(envelope.gain.events.some(event => event.value > .05 && event.value <= .55), 'bell layer should be below the fundamental');
  assert.ok(envelope.gain.events.some(event => event.value <= .0001 && event.at > bell.startAt! && event.at - bell.startAt! <= .08), 'upper partial should decay quickly');
  assert.ok(added.some(node => node.kind === 'filter' && node.frequency.value >= 3500), 'the pickup filter should allow the upper bell through');
  assert.equal(audio.audioDiagnostics().voices, 1, 'all pickup partials belong to one bounded voice');
  ctx.advance(.16);
  assert.equal(audio.audioDiagnostics().voices, 0, 'all partial end events must release the voice');
});

test('rapid pickups stay throttled and their short partials do not leak voices', () => {
  const ctx = AudioContext.latest;
  ctx.advance(.1);
  const before = ctx.nodes.length;
  for (let i = 0; i < 40; i++) audio.sound('pickup');
  assert.ok(oscillators(ctx.nodes.slice(before)).length <= 3, 'a burst should create only one layered pickup');
  assert.equal(audio.audioDiagnostics().voices, 1);
  for (let i = 0; i < 120; i++) {
    ctx.advance(.2); audio.sound('pickup');
    assert.ok(audio.audioDiagnostics().voices <= 24);
  }
  ctx.advance(.2);
  assert.equal(audio.audioDiagnostics().voices, 0);
});

test('pickup layers follow the existing master volume and mute without bypassing its bus', () => {
  const ctx = AudioContext.latest;
  audio.setVolume(.23);
  audio.sound('pickup');
  assert.equal(audio.audioDiagnostics().masterGain, .23);
  audio.setAudio(false);
  assert.equal(audio.audioDiagnostics().masterGain, 0);
  const before = ctx.nodes.length;
  ctx.advance(.3); audio.sound('pickup');
  assert.equal(ctx.nodes.length, before, 'mute should not create any pickup layer');
  audio.setAudio(true); audio.setVolume(0);
  assert.equal(audio.audioDiagnostics().masterGain, 0);
  audio.sound('pickup');
  const tones = oscillators(ctx.nodes.slice(before));
  assert.ok(tones.length > 0);
  const reachesDestination = (node: AudioNode, seen = new Set<AudioNode>()): boolean => {
    if (node === ctx.destination) return true;
    if (seen.has(node)) return false;
    seen.add(node); return node.connections.some(next => reachesDestination(next, seen));
  };
  for (const tone of tones) assert.ok(reachesDestination(tone), 'every partial should pass through the common output graph');
  ctx.advance(.2);
});
