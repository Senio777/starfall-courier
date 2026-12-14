import test from 'node:test';
import assert from 'node:assert/strict';

class Parameter {
  value = 0;
  setValueAtTime(value: number) { this.value = value; }
  setTargetAtTime(value: number) { this.value = value; }
  linearRampToValueAtTime(value: number) { this.value = value; }
  exponentialRampToValueAtTime(value: number) { this.value = Math.max(.000001, value); }
  cancelScheduledValues() {}
}
class Node {
  gain = new Parameter(); frequency = new Parameter(); Q = new Parameter(); detune = new Parameter(); pan = new Parameter();
  threshold = new Parameter(); knee = new Parameter(); ratio = new Parameter(); attack = new Parameter(); release = new Parameter();
  type = 'sine'; connections: Node[] = []; loop = false; buffer: { getChannelData: (channel: number) => Float32Array } | null = null;
  onended: (() => void) | null = null; started = false; stopped = false;
  connect(target: Node) { this.connections.push(target); return target; }
  disconnect() { this.connections = []; }
  start() { this.started = true; }
  stop(when = 0) { if (this.stopped) return; this.stopped = true; if (when < .03) queueMicrotask(() => this.onended?.()); }
}
class TestAudioContext {
  static latest: TestAudioContext;
  state: 'suspended' | 'running' = 'suspended'; currentTime = 0; sampleRate = 8000; destination = new Node();
  nodes: Node[] = [];
  constructor() { TestAudioContext.latest = this; }
  createGain() { return this.make(); }
  createOscillator() { return this.make(); }
  createBiquadFilter() { return this.make(); }
  createDynamicsCompressor() { return this.make(); }
  createStereoPanner() { return this.make(); }
  createBufferSource() { return this.make(); }
  createBuffer(_channels: number, length: number) { const samples = new Float32Array(length); return { getChannelData: () => samples }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  private make() { const node = new Node(); this.nodes.push(node); return node; }
}

Object.defineProperty(globalThis, 'AudioContext', { value: TestAudioContext, configurable: true });
const audio = await import('../src/audio.ts?starfall-audio-tests');

test('a suspended iOS-style context queues important cues and plays them after a user gesture', async () => {
  audio.setAudio(true);
  audio.setVolume(.7);
  audio.setAmbienceEnabled(true);
  audio.setSceneActive(true);
  audio.sound('deliver');
  assert.equal(audio.audioDiagnostics().pending, 1);
  await audio.activateAudio();
  assert.equal(audio.audioDiagnostics().contextState, 'running');
  assert.equal(audio.audioDiagnostics().pending, 0);
  assert.ok(audio.audioDiagnostics().voices > 0);
  assert.ok(audio.audioDiagnostics().ambientSources > 0);
  assert.ok(audio.audioDiagnostics().volume <= 1);
});

test('effects are spatialized and share a bounded, compressed master mix', async () => {
  await audio.activateAudio();
  const context = TestAudioContext.latest;
  const before = context.nodes.length;
  audio.sound('chain', .8);
  const newNodes = context.nodes.slice(before);
  assert.ok(newNodes.some(node => node.connections.some(next => next !== context.destination)), 'effect should pass through panner/effects bus');
  for (let i = 0; i < 60; i++) { context.currentTime += .25; audio.sound('hit', -1); }
  assert.ok(audio.audioDiagnostics().voices <= 24);
  assert.ok(audio.audioDiagnostics().compressor, 'compressor protects the master output');
});

test('mute is immediate; ambience is independent, fades with play state and does not create sources while paused', async () => {
  await audio.activateAudio();
  const context = TestAudioContext.latest;
  audio.setAudio(false);
  assert.equal(audio.audioDiagnostics().enabled, false);
  assert.equal(audio.audioDiagnostics().masterGain, 0);
  audio.setAudio(true);
  audio.setAmbienceEnabled(false);
  assert.equal(audio.audioDiagnostics().ambienceGain, 0);
  audio.setAmbienceEnabled(true);
  const before = audio.audioDiagnostics().ambientSources;
  audio.setSceneActive(false);
  context.currentTime += 1;
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal(audio.audioDiagnostics().ambientSources, 0);
  audio.setSceneActive(true);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(audio.audioDiagnostics().ambientSources <= before);
});

test('a high-value cue can replace low-priority notes when the mix is full', async () => {
  await audio.activateAudio();
  const context = TestAudioContext.latest;
  for (let i = 0; i < 60; i++) { context.currentTime += .25; audio.sound('hit'); }
  context.currentTime += 1;
  audio.sound('awakening');
  assert.ok(audio.audioDiagnostics().priorityVoices > 0);
  assert.ok(audio.audioDiagnostics().voices <= 24);
});
