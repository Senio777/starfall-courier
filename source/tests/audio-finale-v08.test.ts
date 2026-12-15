import test from 'node:test';
import assert from 'node:assert/strict';

class Parameter {
  value = 0;
  events: { value: number; at: number; time?: number }[] = [];
  scheduled: { value: number; at: number }[] = [];
  setValueAtTime(value: number, at = 0) { this.queue(value, at); this.events.push({ value, at }); }
  setTargetAtTime(value: number, at: number, time: number) { this.queue(value, at); this.events.push({ value, at, time }); }
  exponentialRampToValueAtTime(value: number, at: number) { this.setValueAtTime(value, at); }
  cancelScheduledValues(when = 0) { this.scheduled = this.scheduled.filter(item => item.at < when); }
  advance(when: number) {
    const ready = this.scheduled.filter(item => item.at <= when).sort((a, b) => a.at - b.at);
    for (const item of ready) this.value = item.value;
    this.scheduled = this.scheduled.filter(item => item.at > when);
  }
  private queue(value: number, at: number) { if (at <= (TestContext.latest?.currentTime ?? 0)) this.value = value; else this.scheduled.push({ value, at }); }
}
class GraphNode {
  gain = new Parameter(); frequency = new Parameter(); Q = new Parameter(); detune = new Parameter(); pan = new Parameter();
  threshold = new Parameter(); knee = new Parameter(); ratio = new Parameter(); attack = new Parameter(); release = new Parameter();
  kind: string; type = 'sine'; connections: (GraphNode | Parameter)[] = []; loop = false;
  buffer: { getChannelData: (channel: number) => Float32Array } | null = null;
  onended: (() => void) | null = null; started = false; stopAt = Infinity; ended = false;
  constructor(kind: string) { this.kind = kind; }
  connect(next: GraphNode | Parameter) { this.connections.push(next); return next; }
  disconnect() { this.connections = []; }
  start() { this.started = true; }
  stop(when = 0) { this.stopAt = Math.min(when, this.stopAt); }
}
class TestContext {
  static latest: TestContext | undefined;
  state = 'suspended'; currentTime = 0; sampleRate = 8000; nodes: GraphNode[] = [];
  destination = new GraphNode('destination');
  constructor() { TestContext.latest = this; }
  createGain() { return this.make('gain'); } createOscillator() { return this.make('oscillator'); }
  createBiquadFilter() { return this.make('filter'); } createDynamicsCompressor() { return this.make('compressor'); }
  createStereoPanner() { return this.make('panner'); } createBufferSource() { return this.make('buffer'); }
  createBuffer(_channels: number, length: number) { const samples = new Float32Array(length); return { getChannelData: () => samples }; }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  advance(seconds: number) {
    if (this.state !== 'running') return;
    this.currentTime += seconds;
    for (const node of this.nodes) {
      for (const value of Object.values(node)) if (value instanceof Parameter) value.advance(this.currentTime);
      if (!node.ended && node.stopAt <= this.currentTime) { node.ended = true; node.onended?.(); }
    }
  }
  private make(kind: string) { const node = new GraphNode(kind); this.nodes.push(node); return node; }
}
Object.defineProperty(globalThis, 'AudioContext', { value: TestContext, configurable: true });
const audio = await import('../src/audio.ts?starfall-finale-v08-tests');

test('the final approach removes combat and wind while one heartbeat still passes through the chosen master volume', async () => {
  audio.setVolume(.53); audio.setSceneActive(true); audio.setBattleIntensity(.8);
  await audio.activateAudio(); audio.sound('chain');
  const ctx = TestContext.latest!, graphBefore = ctx.nodes.length;
  audio.setFinaleApproach(true);
  const state = audio.audioDiagnostics();
  assert.equal(state.finaleApproach, true); assert.equal(state.finaleSources, 1);
  assert.equal(state.effectsGain, 0); assert.equal(state.ambienceGain, 0); assert.equal(state.masterGain, .53);
  const heartbeat = ctx.nodes.slice(graphBefore).find(node => node.kind === 'buffer')!;
  assert.ok(heartbeat?.started && heartbeat.loop && heartbeat.buffer, 'the heartbeat is an audio-clocked local loop, not a wall-clock interval');
  const samples = heartbeat.buffer.getChannelData(0);
  assert.ok(samples.some(value => Math.abs(value) > .2));
  assert.ok(samples.slice(Math.floor(ctx.sampleRate * .4)).every(value => Math.abs(value) < .001), 'the second half of each beat has breathing room');
  const heartbeatGain = heartbeat.connections[0] as GraphNode, master = heartbeatGain.connections[0] as GraphNode;
  assert.ok(master.connections.some(node => (node as GraphNode).kind === 'compressor'), 'heartbeat obeys the same protected master, rather than bypassing mute');
  const after = ctx.nodes.length;
  for (let i = 0; i < 100; i++) { audio.setFinaleApproach(true); audio.sound('pickup'); audio.sound('boss'); audio.setBattleIntensity(.4 + i % 5 * .1); }
  assert.equal(ctx.nodes.length, after, 'approach updates and muted combat cues create no additional voices or heartbeat loops');
  assert.equal(audio.audioDiagnostics().pending, 0, 'suppressed combat is discarded rather than replayed at the light');
});

test('the light restores the existing mix and plays one longer third-tower phrase with no duplicate trigger', () => {
  const ctx = TestContext.latest!;
  audio.completeFinale();
  const state = audio.audioDiagnostics();
  assert.equal(state.finaleApproach, false); assert.equal(state.finaleSources, 0);
  assert.equal(state.effectsGain, .88); assert.equal(state.ambienceGain, .82); assert.equal(state.volume, .53);
  ctx.advance(1); audio.setDeliveryStage(2);
  const before = ctx.nodes.length; audio.sound('deliver');
  const notes = ctx.nodes.slice(before).filter(node => node.kind === 'oscillator' && node.frequency.events.length > 0);
  assert.equal(notes.length, 3, 'the finale expands the existing three-note theme instead of layering a duplicate delivery');
  assert.ok(notes.every(note => note.stopAt >= ctx.currentTime + .55));
  const after = ctx.nodes.length; audio.sound('deliver'); assert.equal(ctx.nodes.length, after, 'the existing delivery throttle also covers the finale');
  ctx.advance(1);
});

test('the same-frame relic choice preserves the final phrase at the chosen volume then restores forty-percent duck on the audio clock', () => {
  const ctx = TestContext.latest!;
  audio.setAudioDucked(false); audio.setSceneActive(true); audio.setVolume(.62);
  audio.setFinaleApproach(true); audio.completeFinale();
  audio.setSceneActive(false); audio.setAudioDucked(true); audio.setDeliveryStage(2);
  const before = ctx.nodes.length; audio.sound('deliver');
  const state = audio.audioDiagnostics();
  assert.equal(state.ducked, true, 'the choice still owns normal duck state');
  assert.equal(state.masterGain, .62, 'the completed tower phrase must not be immediately reduced by its same-frame relic choice');
  assert.ok(state.finaleBloomRemaining > 1 && state.finaleBloomRemaining <= 1.1);
  const notes = ctx.nodes.slice(before).filter(node => node.kind === 'oscillator' && node.frequency.events.length > 0);
  assert.equal(notes.length, 3);
  ctx.advance(.8);
  assert.equal(audio.audioDiagnostics().masterGain, .62, 'the whole scheduled three-note phrase keeps the player-selected volume');
  ctx.advance(.31);
  assert.equal(audio.audioDiagnostics().masterGain, .62 * .4, 'the audio clock applies the previously scheduled return without another UI or timer callback');
  assert.equal(audio.audioDiagnostics().finaleBloomRemaining, 0);
});

test('changing volume during the final phrase preserves its remaining span and mute cancels the scheduled return', async () => {
  const ctx = TestContext.latest!;
  audio.setAudioDucked(false); audio.setSceneActive(true); audio.setFinaleApproach(true); audio.completeFinale();
  audio.setSceneActive(false); audio.setAudioDucked(true); ctx.advance(.4);
  audio.setVolume(.3);
  assert.equal(audio.audioDiagnostics().masterGain, .3);
  assert.ok(audio.audioDiagnostics().finaleBloomRemaining > .69 && audio.audioDiagnostics().finaleBloomRemaining < .71, 'volume does not restart the final phrase window');
  audio.setAudio(false); ctx.advance(2);
  assert.equal(audio.audioDiagnostics().masterGain, 0, 'a scheduled duck restoration cannot resurrect sound after mute');
  assert.equal(audio.audioDiagnostics().finaleBloomRemaining, 0);
  audio.setAudio(true); await audio.activateAudio();
  assert.equal(audio.audioDiagnostics().masterGain, .3 * .4, 'unmute respects ordinary choice duck after cancellation');
  audio.setAudioDucked(false); audio.setVolume(.53);
});

test('backgrounding cancels a completed final phrase and a new first-tower stage cannot inherit it', async () => {
  const ctx = TestContext.latest!;
  audio.setSceneActive(true); audio.setFinaleApproach(true); audio.completeFinale();
  audio.setSceneActive(false); audio.setAudioDucked(true); audio.setAudioBackground(true);
  assert.equal(audio.audioDiagnostics().masterGain, 0); assert.equal(audio.audioDiagnostics().finaleBloomRemaining, 0);
  audio.setAudioBackground(false); await audio.activateAudio(); ctx.advance(2);
  assert.equal(audio.audioDiagnostics().masterGain, .53 * .4);
  audio.setAudioDucked(false); audio.setSceneActive(true); audio.setFinaleApproach(true); audio.completeFinale();
  audio.setAudioDucked(true); audio.setDeliveryStage(0);
  assert.equal(audio.audioDiagnostics().finaleBloomRemaining, 0); assert.equal(audio.audioDiagnostics().masterGain, .53 * .4);
  audio.setAudioDucked(false);
});

test('cancelling an approach, pausing, or muting stops its heartbeat and never leaves the next journey silent', async () => {
  audio.setSceneActive(true); audio.setFinaleApproach(true);
  assert.equal(audio.audioDiagnostics().finaleSources, 1);
  audio.setFinaleApproach(false);
  assert.equal(audio.audioDiagnostics().effectsGain, .88); assert.equal(audio.audioDiagnostics().finaleSources, 0);
  audio.setFinaleApproach(true); audio.setSceneActive(false);
  assert.equal(audio.audioDiagnostics().finaleApproach, false); assert.equal(audio.audioDiagnostics().finaleSources, 0);
  audio.setSceneActive(true); audio.setFinaleApproach(true); audio.setAudio(false);
  assert.equal(audio.audioDiagnostics().masterGain, 0); assert.equal(audio.audioDiagnostics().finaleSources, 0);
  audio.completeFinale(); assert.equal(audio.audioDiagnostics().masterGain, 0, 'finishing or cancelling cannot override saved mute');
  audio.setAudio(true); await audio.activateAudio();
  assert.equal(audio.audioDiagnostics().effectsGain, .88); assert.equal(audio.audioDiagnostics().masterGain, .53);
});

test('ambience preferences cannot reopen the wind during the quiet approach and remain respected afterwards', () => {
  audio.setSceneActive(true); audio.setFinaleApproach(true);
  audio.setAmbienceEnabled(false); audio.setAmbienceEnabled(true);
  audio.setVolume(.27); audio.setAudioDucked(true);
  assert.equal(audio.audioDiagnostics().effectsGain, 0); assert.equal(audio.audioDiagnostics().ambienceGain, 0);
  assert.equal(audio.audioDiagnostics().masterGain, .27 * .4);
  audio.setAmbienceEnabled(false); audio.completeFinale();
  assert.equal(audio.audioDiagnostics().ambienceGain, 0); assert.equal(audio.audioDiagnostics().ambienceEnabled, false);
  assert.equal(audio.audioDiagnostics().effectsGain, .88); assert.equal(audio.audioDiagnostics().volume, .27);
  audio.setAudioDucked(false); audio.setAmbienceEnabled(true);
});

test('backgrounding disposes all finale nodes and foregrounding cannot recreate or replay them before the next gesture', async () => {
  audio.setSceneActive(true); audio.setFinaleApproach(true);
  const ctx = TestContext.latest!, heartbeat = ctx.nodes.filter(node => node.kind === 'buffer' && node.loop).at(-1)!;
  audio.setAudioBackground(true);
  assert.equal(audio.audioDiagnostics().finaleSources, 0); assert.equal(audio.audioDiagnostics().finaleApproach, false);
  assert.equal(heartbeat.stopAt, 0); assert.equal(heartbeat.connections.length, 0);
  assert.equal(ctx.state, 'suspended'); assert.equal(audio.audioDiagnostics().masterGain, 0);
  const count = ctx.nodes.length;
  audio.setFinaleApproach(true); audio.completeFinale(); audio.sound('deliver'); await audio.activateAudio();
  assert.equal(ctx.nodes.length, count); assert.equal(audio.audioDiagnostics().pending, 0);
  audio.setAudioBackground(false);
  assert.equal(ctx.state, 'suspended'); assert.equal(audio.audioDiagnostics().finaleSources, 0);
  audio.setSceneActive(false); await audio.activateAudio();
  assert.equal(audio.audioDiagnostics().effectsGain, .88); assert.equal(audio.audioDiagnostics().finaleSources, 0);
  assert.equal(audio.audioDiagnostics().pending, 0);
  audio.setAudio(false); audio.setAudioBackground(true);
});
