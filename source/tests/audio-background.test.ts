import test from 'node:test';
import assert from 'node:assert/strict';

class Parameter {
  value = 0;
  setValueAtTime(value: number) { this.value = value; }
  setTargetAtTime(value: number) { this.value = value; }
  exponentialRampToValueAtTime(value: number) { this.value = value; }
  cancelScheduledValues() {}
}
class GraphNode {
  gain = new Parameter(); frequency = new Parameter(); Q = new Parameter(); detune = new Parameter(); pan = new Parameter();
  threshold = new Parameter(); knee = new Parameter(); ratio = new Parameter(); attack = new Parameter(); release = new Parameter();
  type = 'sine'; connections: (GraphNode | Parameter)[] = []; loop = false; buffer: unknown;
  onended: (() => void) | null = null; started = false; stopped = false;
  connect(next: GraphNode | Parameter) { this.connections.push(next); return next; }
  disconnect() { this.connections = []; }
  start() { this.started = true; }
  stop(when = 0) { if (when > 0 || this.stopped) return; this.stopped = true; queueMicrotask(() => this.onended?.()); }
}
class TestContext {
  static latest: TestContext | undefined;
  state = 'suspended'; currentTime = 0; sampleRate = 8000; nodes: GraphNode[] = [];
  destination = new GraphNode(); suspendCalls = 0; resumeCalls = 0;
  constructor() { TestContext.latest = this; }
  createGain() { return this.make(); } createOscillator() { return this.make(); }
  createBiquadFilter() { return this.make(); } createDynamicsCompressor() { return this.make(); }
  createStereoPanner() { return this.make(); } createBufferSource() { return this.make(); }
  createBuffer(_channels: number, length: number) { const samples = new Float32Array(length); return { getChannelData: () => samples }; }
  suspend() { this.state = 'suspended'; this.suspendCalls++; return Promise.resolve(); }
  resume() { this.state = 'running'; this.resumeCalls++; return Promise.resolve(); }
  advance(seconds: number) { if (this.state === 'running') this.currentTime += seconds; }
  private make() { const node = new GraphNode(); this.nodes.push(node); return node; }
}
Object.defineProperty(globalThis, 'AudioContext', { value: TestContext, configurable: true });
const audio = await import('../src/audio.ts?starfall-background-tests');

test('hidden audio does not initialize a graph or queue stale sounds before the first tap', async () => {
  audio.setAudioBackground(true);
  audio.sound('deliver'); audio.setBattleIntensity(.8);
  await audio.activateAudio();
  assert.equal(TestContext.latest, undefined);
  assert.equal(audio.audioDiagnostics().pending, 0);
  audio.setAudioBackground(false);
});

test('backgrounding stops all active sources and suspends the actual audio clock immediately', async () => {
  audio.setVolume(.61); audio.setAudio(true); audio.setAmbienceEnabled(true); audio.setSceneActive(true);
  await audio.activateAudio(); audio.setBattleIntensity(.9); audio.sound('win');
  const ctx = TestContext.latest!;
  assert.ok(audio.audioDiagnostics().ambientSources >= 3 && audio.audioDiagnostics().pulseSources === 2 && audio.audioDiagnostics().voices > 0);
  const active = ctx.nodes.filter(node => node.started && !node.stopped);
  assert.ok(active.length > 6);
  audio.setAudioBackground(true);
  const hidden = audio.audioDiagnostics();
  assert.equal(ctx.state, 'suspended'); assert.equal(ctx.suspendCalls, 1);
  assert.equal(hidden.masterGain, 0); assert.equal(hidden.voices, 0); assert.equal(hidden.ambientSources, 0); assert.equal(hidden.pulseSources, 0); assert.equal(hidden.pending, 0);
  assert.ok(active.every(node => node.stopped), 'even scheduled reward notes must be stopped, not merely muted');
  const time = ctx.currentTime; ctx.advance(4); assert.equal(ctx.currentTime, time);
  await Promise.resolve();
});

test('settings and incoming cues cannot resurrect audio sources or gain while hidden', async () => {
  const ctx = TestContext.latest!, before = ctx.nodes.length;
  audio.setVolume(.37); audio.setAudioDucked(true); audio.setAudio(true);
  audio.setAmbienceEnabled(false); audio.setAmbienceEnabled(true);
  audio.setSceneActive(true); audio.setBattleIntensity(1); audio.sound('deliver');
  await audio.activateAudio();
  assert.equal(ctx.nodes.length, before, 'background setters must not allocate new ambience');
  const state = audio.audioDiagnostics();
  assert.equal(state.masterGain, 0); assert.equal(state.pending, 0); assert.equal(state.ambientSources, 0); assert.equal(state.pulseSources, 0);
  assert.equal(ctx.state, 'suspended');
});

test('returning from background keeps audio suspended until an explicit resume gesture and respects mute', async () => {
  const ctx = TestContext.latest!;
  audio.setSceneActive(false); audio.setBattleIntensity(0); audio.setAudioDucked(false);
  const resumes = ctx.resumeCalls;
  audio.setAudioBackground(false);
  assert.equal(ctx.state, 'suspended'); assert.equal(ctx.resumeCalls, resumes);
  assert.equal(audio.audioDiagnostics().masterGain, 0);
  audio.setAudio(false); await audio.activateAudio();
  assert.equal(ctx.resumeCalls, resumes, 'foregrounding never overrides a saved mute');
  audio.setAudio(true); audio.setSceneActive(true); await audio.activateAudio();
  assert.equal(ctx.state, 'running'); assert.equal(ctx.resumeCalls, resumes + 1);
  assert.equal(audio.audioDiagnostics().volume, .37); assert.equal(audio.audioDiagnostics().masterGain, .37);
  assert.ok(audio.audioDiagnostics().ambientSources >= 3);
  audio.setSceneActive(false); audio.setAudioBackground(true);
});
