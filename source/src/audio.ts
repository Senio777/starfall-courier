type Voice = { sources: AudioScheduledSourceNode[]; gain: GainNode; priority: number; kind: string };
type Ambient = { sources: AudioScheduledSourceNode[] };
type Pulse = { sources: AudioScheduledSourceNode[]; nodes: AudioNode[]; level: GainNode; rate: OscillatorNode };
type Heartbeat = { source: AudioBufferSourceNode; level: GainNode };
type Sound = {
  notes: number[]; interval: number; volume: number; length?: number; gap?: number;
  waveform?: OscillatorType; cutoff?: number; harmonic?: number; sweep?: number; noise?: number;
  bell?: { ratio: number; gain: number; length: number };
};

const SOUNDS: Record<string, Sound> = {
  // Soft bell-like notes sit below full scale; the master compressor smooths dense combat.
  pickup: { notes: [659], interval: .19, volume: .017, length: .09, waveform: 'sine', cutoff: 4600, harmonic: .07, bell: { ratio: 4.005, gain: .48, length: .072 } },
  hit: { notes: [174], interval: .16, volume: .029, length: .085, waveform: 'triangle', cutoff: 620, sweep: .72, noise: .78 },
  chain: { notes: [784, 988], interval: .105, volume: .018, length: .085, gap: .032, waveform: 'sine', cutoff: 2600, harmonic: .08 },
  dash: { notes: [220, 330, 495], interval: .21, volume: .035, length: .13, gap: .04, waveform: 'triangle', cutoff: 1800, sweep: 1.35, noise: .4 },
  comet: { notes: [247, 392], interval: .2, volume: .022, length: .14, gap: .045, waveform: 'triangle', cutoff: 1500, sweep: .76 },
  ward: { notes: [293, 440, 587], interval: .34, volume: .034, length: .24, gap: .065, waveform: 'sine', cutoff: 1900, harmonic: .13 },
  combo: { notes: [587, 784], interval: .23, volume: .022, length: .12, gap: .045, waveform: 'sine', cutoff: 2300, harmonic: .08 },
  level: { notes: [330, 440, 587], interval: .48, volume: .036, length: .21, gap: .07, waveform: 'sine', cutoff: 2200, harmonic: .12 },
  deliver: { notes: [293.66, 369.99, 440], interval: .58, volume: .042, length: .3, gap: .095, waveform: 'sine', cutoff: 2100, harmonic: .15 },
  relic: { notes: [659, 880], interval: .47, volume: .028, length: .19, gap: .09, waveform: 'sine', cutoff: 3200, harmonic: .17 },
  encounter: { notes: [392, 523, 659], interval: .75, volume: .024, length: .2, gap: .08, waveform: 'sine', cutoff: 1900, harmonic: .1 },
  boon: { notes: [523, 784], interval: .4, volume: .025, length: .24, gap: .08, waveform: 'sine', cutoff: 2300, harmonic: .12 },
  awakening: { notes: [196, 293, 392, 587, 784], interval: .85, volume: .04, length: .34, gap: .075, waveform: 'triangle', cutoff: 2100, harmonic: .11 },
  elite: { notes: [220, 330, 440], interval: .5, volume: .026, length: .22, gap: .06, waveform: 'triangle', cutoff: 1200 },
  boss: { notes: [147, 196, 220], interval: 1.2, volume: .038, length: .38, gap: .12, waveform: 'triangle', cutoff: 800, sweep: .88, noise: .24 },
  nova: { notes: [392, 587], interval: .42, volume: .022, length: .22, gap: .05, waveform: 'sine', cutoff: 2100, sweep: .82 },
  win: { notes: [392, 494, 587, 784, 988, 1175], interval: .9, volume: .046, length: .31, gap: .11, waveform: 'sine', cutoff: 2500, harmonic: .15 },
  lose: { notes: [392, 330, 262, 196], interval: .8, volume: .031, length: .26, gap: .13, waveform: 'triangle', cutoff: 1000, sweep: .78 }
};
// The same three-note upward phrase returns brighter at successive towers.
const DELIVERY_MOTIFS = [[293.66, 369.99, 440], [329.63, 415.3, 493.88], [392, 493.88, 587.33]];

const PRIORITY: Record<string, number> = {
  awakening: 5, win: 5, lose: 5, deliver: 4, relic: 4, boss: 4, level: 3,
  elite: 3, ward: 3, encounter: 3, boon: 3, nova: 2, combo: 2, dash: 2, comet: 1, chain: 1, hit: 0, pickup: 0
};
const MAX_VOICES = 24, MAX_PENDING = 8;
let context: AudioContext | null = null;
let master: GainNode | null = null, effects: GainNode | null = null, ambienceBus: GainNode | null = null;
let compressor: DynamicsCompressorNode | null = null;
let enabled = true, volume = .82, ambienceEnabled = true, sceneActive = false;
let backgrounded = false;
let ducked = false, battleIntensity = 0, deliveryStage = 0;
const voices = new Set<Voice>();
const lastPlayed = new Map<string, number>();
const pending = new Map<string, { priority: number; queuedAt: number; pan: number; deliveryStage: number }>();
let ambient: Ambient | null = null;
let ambienceStop: ReturnType<typeof setTimeout> | undefined;
let pulse: Pulse | null = null;
let pulseStop: ReturnType<typeof setTimeout> | undefined;
let noiseBuffer: AudioBuffer | null = null;
let heartbeatBuffer: AudioBuffer | null = null, heartbeat: Heartbeat | null = null;
let finaleApproach = false;
let finaleBloomUntil = 0;

function audioConstructor() {
  const extended = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
  return globalThis.AudioContext ?? extended.webkitAudioContext;
}

function ramp(param: AudioParam, value: number, when: number, time = .025) {
  param.cancelScheduledValues(when);
  param.setTargetAtTime(Math.max(0, value), when, time);
}

function ensureGraph() {
  if (context) return context;
  const Audio = audioConstructor();
  if (!Audio) return null;
  try {
    context = new Audio();
    master = context.createGain(); effects = context.createGain(); ambienceBus = context.createGain();
    compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18; compressor.knee.value = 18; compressor.ratio.value = 3;
    compressor.attack.value = .008; compressor.release.value = .22;
    effects.gain.value = .88; ambienceBus.gain.value = 0; master.gain.value = enabled ? volume * (ducked ? .4 : 1) : 0;
    effects.connect(master); ambienceBus.connect(master); master.connect(compressor); compressor.connect(context.destination);
    return context;
  } catch { context = null; return null; }
}

function ensureNoiseBuffer(ctx: AudioContext) {
  if (noiseBuffer) return noiseBuffer;
  try {
    const length = Math.max(2048, Math.floor(ctx.sampleRate * 2.5));
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    // A deterministically generated, quiet local noise bed; no network asset is needed.
    let seed = 0x51f15e;
    for (let i = 0; i < data.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; data[i] = ((seed / 4294967296) * 2 - 1) * .34; }
    return noiseBuffer;
  } catch { return null; }
}

function startAmbience() {
  const ctx = ensureGraph();
  if (!ctx || !ambienceBus || !sceneActive || !enabled || !ambienceEnabled || backgrounded || finaleApproach) return;
  if (ambienceStop !== undefined) { clearTimeout(ambienceStop); ambienceStop = undefined; }
  if (ambient) { ramp(ambienceBus.gain, .82, ctx.currentTime, .18); return; }
  const sources: AudioScheduledSourceNode[] = [];
  try {
    const low = ctx.createOscillator(), lowGain = ctx.createGain();
    low.type = 'sine'; low.frequency.value = 82.41; lowGain.gain.value = .012;
    low.connect(lowGain).connect(ambienceBus); low.start(); sources.push(low);

    const fifth = ctx.createOscillator(), fifthGain = ctx.createGain();
    fifth.type = 'triangle'; fifth.frequency.value = 123.47; fifth.detune.value = -3; fifthGain.gain.value = .005;
    fifth.connect(fifthGain).connect(ambienceBus); fifth.start(); sources.push(fifth);

    const buffer = ensureNoiseBuffer(ctx);
    if (buffer) {
      const wind = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), windGain = ctx.createGain();
      wind.buffer = buffer; wind.loop = true; filter.type = 'lowpass'; filter.frequency.value = 820; filter.Q.value = .35;
      windGain.gain.value = .008; wind.connect(filter).connect(windGain).connect(ambienceBus); wind.start(); sources.push(wind);
      const tide = ctx.createOscillator(), tideDepth = ctx.createGain();
      tide.type = 'sine'; tide.frequency.value = .065; tideDepth.gain.value = 360;
      tide.connect(tideDepth).connect(filter.frequency); tide.start(); sources.push(tide);
    }
    ambient = { sources };
    ramp(ambienceBus.gain, .82, ctx.currentTime, .5);
  } catch {
    for (const source of sources) { try { source.stop(); source.disconnect(); } catch { /* Partial graph construction. */ } }
    ambient = null;
  }
}

function stopAmbience() {
  if (!ambient || ambienceStop !== undefined) return;
  if (context && ambienceBus) ramp(ambienceBus.gain, 0, context.currentTime, .16);
  ambienceStop = setTimeout(() => {
    ambienceStop = undefined;
    if (sceneActive && ambienceEnabled && enabled) return;
    for (const source of ambient?.sources ?? []) { try { source.stop(); source.disconnect(); } catch { /* Already stopped. */ } }
    ambient = null;
  }, 430);
}

function updatePulse() {
  const ctx = context;
  const wanted = !!ctx && ctx.state === 'running' && !!ambienceBus && sceneActive && enabled && ambienceEnabled && !backgrounded && !finaleApproach && battleIntensity > .02;
  if (!wanted) {
    if (!pulse || pulseStop !== undefined) return;
    if (ctx) ramp(pulse.level.gain, 0, ctx.currentTime, .12);
    pulseStop = setTimeout(() => {
      pulseStop = undefined;
      for (const source of pulse?.sources ?? []) { try { source.stop(); } catch { /* Already stopped. */ } }
      for (const node of pulse?.nodes ?? []) { try { node.disconnect(); } catch { /* Already disconnected. */ } }
      pulse = null;
    }, 430);
    return;
  }
  if (pulseStop !== undefined) { clearTimeout(pulseStop); pulseStop = undefined; }
  if (!pulse) {
    const sources: AudioScheduledSourceNode[] = [], nodes: AudioNode[] = [];
    try {
      const carrier = ctx.createOscillator(), envelope = ctx.createGain();
      const rate = ctx.createOscillator(), depth = ctx.createGain(), level = ctx.createGain();
      nodes.push(carrier, envelope, rate, depth, level);
      carrier.type = 'sine'; carrier.frequency.value = 73.42;
      envelope.gain.value = .56; depth.gain.value = .42; level.gain.value = 0;
      rate.type = 'sine'; rate.frequency.value = 1.15;
      carrier.connect(envelope).connect(level).connect(ambienceBus!);
      rate.connect(depth).connect(envelope.gain);
      carrier.start(); sources.push(carrier); rate.start(); sources.push(rate);
      pulse = { sources, nodes, level, rate };
    } catch {
      for (const source of sources) { try { source.stop(); } catch { /* Partial construction. */ } }
      for (const node of nodes) { try { node.disconnect(); } catch { /* Partial construction. */ } }
      return;
    }
  }
  // Crossfade, rather than replacing loops as enemy pressure changes. The
  // sinusoidal envelope remains positive and uses exactly two live sources.
  ramp(pulse.level.gain, .007 + Math.pow(battleIntensity, 1.4) * .014, ctx.currentTime, .28);
  ramp(pulse.rate.frequency, 1.15 + battleIntensity * 1.5, ctx.currentTime, .4);
}

function updateMaster() {
  if (!context || !master) return;
  const now = context.currentTime;
  if (!enabled || backgrounded) {
    finaleBloomUntil = 0;
    master.gain.value = 0;
    master.gain.cancelScheduledValues(0);
    master.gain.setValueAtTime(0, now);
  } else if (finaleBloomUntil > now) {
    // The final theme is the reveal itself. A relic choice opens in this same
    // frame, but its ordinary duck waits until this short phrase has unfolded.
    ramp(master.gain, volume, now, .012);
    master.gain.setTargetAtTime(volume * (ducked ? .4 : 1), finaleBloomUntil, .045);
  } else {
    finaleBloomUntil = 0;
    ramp(master.gain, volume * (ducked ? .4 : 1), now, .045);
  }
}

function stopVoice(voice: Voice, ctx: AudioContext) {
  if (!voices.delete(voice)) return;
  const now = ctx.currentTime;
  ramp(voice.gain.gain, .0001, now, .004);
  for (const source of voice.sources) { try { source.stop(now + .025); } catch { /* Already ended. */ } }
}

function playNote(kind: string, spec: Sound, frequency: number, index: number, pan: number) {
  const ctx = context!, fx = effects!;
  const priority = PRIORITY[kind] ?? 0;
  if (voices.size >= MAX_VOICES) {
    const weakest = [...voices].sort((a, b) => a.priority - b.priority)[0];
    if (!weakest || weakest.priority > priority) return;
    stopVoice(weakest, ctx);
  }
  const now = ctx.currentTime, start = now + index * (spec.gap ?? .065), length = spec.length ?? .16;
  const voiceGain = ctx.createGain();
  voiceGain.gain.setValueAtTime(.0001, start);
  voiceGain.gain.exponentialRampToValueAtTime(spec.volume, start + Math.min(.022, length * .2));
  voiceGain.gain.exponentialRampToValueAtTime(.0001, start + length);

  let destination: AudioNode = voiceGain;
  if (spec.cutoff) {
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.setValueAtTime(spec.cutoff, start); filter.Q.value = .55;
    voiceGain.connect(filter); destination = filter;
  }
  const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
  if (panner) { panner.pan.value = Math.max(-1, Math.min(1, pan)); destination.connect(panner); panner.connect(fx); }
  else destination.connect(fx);

  const sources: AudioScheduledSourceNode[] = [];
  const oscillator = ctx.createOscillator(); oscillator.type = spec.waveform ?? 'sine';
  const pitch = frequency * (1 + ((Math.random() - .5) * (kind === 'pickup' ? .018 : .007)));
  oscillator.frequency.setValueAtTime(pitch, start);
  if (spec.sweep) oscillator.frequency.exponentialRampToValueAtTime(pitch * spec.sweep, start + length);
  const fundamental = ctx.createGain(); fundamental.gain.value = 1;
  oscillator.connect(fundamental).connect(voiceGain); oscillator.start(start); oscillator.stop(start + length + .025); sources.push(oscillator);
  if (spec.harmonic) {
    const partial = ctx.createOscillator(), partialGain = ctx.createGain();
    partial.type = 'sine'; partial.frequency.value = pitch * 2.01; partial.detune.value = -4; partialGain.gain.value = spec.harmonic;
    partial.connect(partialGain).connect(voiceGain); partial.start(start); partial.stop(start + length + .025); sources.push(partial);
  }
  if (spec.bell) {
    // A short upper bell gives collection its own bright "tink". Its separate
    // envelope dies before the warm note, and every partial still belongs to
    // the same throttled voice, spatializer and master volume/mute graph.
    const bell = ctx.createOscillator(), bellGain = ctx.createGain();
    const bellLength = Math.min(length, spec.bell.length);
    bell.type = 'sine'; bell.frequency.setValueAtTime(pitch * spec.bell.ratio, start);
    bellGain.gain.setValueAtTime(.0001, start);
    bellGain.gain.exponentialRampToValueAtTime(spec.bell.gain, start + Math.min(.018, bellLength * .25));
    bellGain.gain.exponentialRampToValueAtTime(.0001, start + bellLength);
    bell.connect(bellGain).connect(voiceGain); bell.start(start); bell.stop(start + bellLength + .012); sources.push(bell);
  }
  if (spec.noise) {
    const buffer = ensureNoiseBuffer(ctx);
    if (buffer) {
      const transient = ctx.createBufferSource(), transientFilter = ctx.createBiquadFilter(), transientGain = ctx.createGain();
      transient.buffer = buffer; transientFilter.type = 'lowpass'; transientFilter.frequency.value = kind === 'hit' ? 580 : 1600;
      transientGain.gain.setValueAtTime(spec.noise, start); transientGain.gain.exponentialRampToValueAtTime(.0001, start + Math.min(length, .09));
      transient.connect(transientFilter).connect(transientGain).connect(voiceGain); transient.start(start); transient.stop(start + Math.min(length, .1)); sources.push(transient);
    }
  }
  const voice: Voice = { sources, gain: voiceGain, priority, kind };
  voices.add(voice);
  let remaining = sources.length;
  for (const source of sources) source.onended = () => { if (--remaining === 0) { voices.delete(voice); voice.gain.disconnect(); } };
}

function play(kind: string, pan: number, stage = deliveryStage) {
  if (!enabled || !context || context.state !== 'running' || finaleApproach) return;
  const base = SOUNDS[kind]; if (!base) return;
  const spec = kind === 'deliver' ? { ...base, notes: DELIVERY_MOTIFS[stage], ...(stage === 2 ? { length: .55, gap: .12, harmonic: .22, cutoff: 2600 } : {}) } : base;
  const now = context.currentTime;
  if (now - (lastPlayed.get(kind) ?? -Infinity) < spec.interval) return;
  lastPlayed.set(kind, now);
  spec.notes.slice(0, MAX_VOICES).forEach((frequency, index) => playNote(kind, spec, frequency, index, pan));
}

export function setAudio(value: boolean) {
  enabled = value; updateMaster();
  if (!value) setFinaleApproach(false);
  if (!value) pending.clear();
  if (value && sceneActive && ambienceEnabled) startAmbience(); else stopAmbience();
  updatePulse();
}

export function setVolume(value: number) {
  volume = Math.max(0, Math.min(1, Number.isFinite(value) ? value : .82));
  updateMaster();
}

export function setAmbienceEnabled(value: boolean) {
  ambienceEnabled = value;
  if (value && sceneActive && enabled) startAmbience(); else stopAmbience();
  updatePulse();
}

export function setSceneActive(value: boolean) {
  sceneActive = value;
  if (!value) setFinaleApproach(false);
  if (value && enabled && ambienceEnabled) startAmbience(); else stopAmbience();
  updatePulse();
}

export function setBattleIntensity(value: number) {
  const next = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  if (next === battleIntensity) return;
  battleIntensity = next; updatePulse();
}

export function setAudioDucked(value: boolean) {
  if (ducked === value) return;
  ducked = value; updateMaster();
}

export function setDeliveryStage(value: number) {
  deliveryStage = Number.isFinite(value) ? Math.max(0, Math.min(2, Math.floor(value))) : 0;
  if (deliveryStage === 0 && finaleBloomUntil) { finaleBloomUntil = 0; updateMaster(); }
}
/** The simulation owns this quiet window, so pause never runs down a wall timer. */
export function setFinaleApproach(value: boolean) {
  const ctx = context;
  const wanted = value && !!ctx && ctx.state === 'running' && enabled && sceneActive && !backgrounded;
  if (wanted === finaleApproach) return;
  finaleApproach = wanted;
  if (!ctx || !effects || !ambienceBus || !master) return;
  if (!wanted) {
    if (heartbeat) {
      try { heartbeat.source.stop(); heartbeat.source.disconnect(); heartbeat.level.disconnect(); } catch { /* Already disposed. */ }
      heartbeat = null;
    }
    ramp(effects.gain, .88, ctx.currentTime, .018);
    if (enabled && sceneActive && ambienceEnabled && !backgrounded) startAmbience();
    else ramp(ambienceBus.gain, 0, ctx.currentTime, .018);
    updatePulse();
    return;
  }
  // Remove already scheduled combat tails as well as incoming effects. Nothing
  // collected or hit during the quiet window is queued for an afterglow burst.
  if (finaleBloomUntil) { finaleBloomUntil = 0; updateMaster(); }
  pending.clear();
  for (const voice of voices) {
    try { voice.gain.disconnect(); } catch { /* Already released. */ }
    for (const source of voice.sources) { try { source.stop(); source.disconnect(); } catch { /* Already ended. */ } }
  }
  voices.clear();
  ramp(effects.gain, 0, ctx.currentTime, .008);
  ramp(ambienceBus.gain, 0, ctx.currentTime, .008);
  updatePulse();
  let source: AudioBufferSourceNode | null = null, level: GainNode | null = null;
  try {
    if (!heartbeatBuffer) {
      heartbeatBuffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .8), ctx.sampleRate);
      const samples = heartbeatBuffer.getChannelData(0);
      // Two soft, locally synthesized thumps followed by space. The small
      // upper partial lets phone speakers suggest a pulse without louder bass.
      for (let index = 0; index < samples.length; index++) {
        const time = index / ctx.sampleRate;
        let value = 0;
        for (const [onset, weight] of [[.018, .9], [.158, .54]]) {
          const age = time - onset;
          if (age >= 0 && age < .2) value += (Math.sin(age * Math.PI * 2 * 67) + .2 * Math.sin(age * Math.PI * 2 * 134)) * Math.exp(-age * 31) * Math.min(1, age / .008) * weight;
        }
        samples[index] = value;
      }
    }
    source = ctx.createBufferSource(); level = ctx.createGain();
    source.buffer = heartbeatBuffer; source.loop = true; level.gain.value = .045;
    source.connect(level).connect(master); source.start();
    heartbeat = { source, level };
  } catch {
    try { source?.stop(); source?.disconnect(); level?.disconnect(); } catch { /* Partial construction. */ }
    // Browsers without a working buffer source still get the quiet window.
  }
}

/** The normal scene delivery cue is the sole source of the final three notes. */
export function completeFinale() {
  const revealed = finaleApproach;
  setFinaleApproach(false);
  if (revealed && context?.state === 'running' && enabled && !backgrounded) {
    finaleBloomUntil = context.currentTime + 1.1;
    updateMaster();
  }
}

/** Backgrounding discards transient sounds and suspends the actual audio clock. */
export function setAudioBackground(value: boolean) {
  backgrounded = value;
  if (value) finaleBloomUntil = 0;
  if (value) setFinaleApproach(false);
  if (!value || !context) return;
  pending.clear(); lastPlayed.clear();
  for (const voice of voices) {
    try { voice.gain.disconnect(); } catch { /* Already released. */ }
    for (const source of voice.sources) { try { source.stop(); source.disconnect(); } catch { /* Already ended. */ } }
  }
  voices.clear();
  if (ambienceStop !== undefined) clearTimeout(ambienceStop); ambienceStop = undefined;
  for (const source of ambient?.sources ?? []) { try { source.stop(); source.disconnect(); } catch { /* Already ended. */ } }
  ambient = null;
  if (pulseStop !== undefined) clearTimeout(pulseStop); pulseStop = undefined;
  for (const source of pulse?.sources ?? []) { try { source.stop(); } catch { /* Already ended. */ } }
  for (const node of pulse?.nodes ?? []) { try { node.disconnect(); } catch { /* Already disconnected. */ } }
  pulse = null;
  if (master) { master.gain.cancelScheduledValues(0); master.gain.value = 0; master.gain.setValueAtTime(0, context.currentTime); }
  try { void context.suspend().catch(() => { /* Master is already silent. */ }); } catch { /* Older contexts are already silenced. */ }
}

export async function activateAudio(): Promise<void> {
  if (backgrounded) return;
  const ctx = ensureGraph();
  if (!enabled || !ctx) return;
  try { await ctx.resume(); } catch { return; }
  updateMaster();
  if (sceneActive && ambienceEnabled) startAmbience();
  updatePulse();
  const now = Date.now();
  const ready = [...pending.entries()].filter(([, cue]) => now - cue.queuedAt < 2600).sort((a, b) => b[1].priority - a[1].priority);
  pending.clear();
  for (const [kind, cue] of ready) play(kind, cue.pan, cue.deliveryStage);
}

export function sound(kind: string, pan = 0) {
  if (!enabled || backgrounded || finaleApproach || !SOUNDS[kind]) return;
  const ctx = ensureGraph(); if (!ctx) return;
  if (ctx.state === 'running') { play(kind, pan); return; }
  const priority = PRIORITY[kind] ?? 0;
  if (priority < 3) return;
  pending.set(kind, { priority, queuedAt: Date.now(), pan: Math.max(-1, Math.min(1, pan)), deliveryStage });
  if (pending.size > MAX_PENDING) {
    const lowest = [...pending.entries()].sort((a, b) => a[1].priority - b[1].priority)[0];
    if (lowest) pending.delete(lowest[0]);
  }
}

// Local test visibility only; the game exposes this through its localhost-only QA hook.
export function audioDiagnostics() {
  return {
    contextState: context?.state ?? 'uninitialized', enabled, volume, backgrounded,
    ambienceEnabled, sceneActive, voices: voices.size,
    priorityVoices: [...voices].filter(voice => voice.priority >= 4).length,
    pending: pending.size, ambientSources: ambient?.sources.length ?? 0,
    masterGain: master?.gain.value ?? 0, ambienceGain: ambienceBus?.gain.value ?? 0,
    ducked, duckGain: ducked ? .4 : 1, battleIntensity, deliveryStage,
    pulseSources: pulse?.sources.length ?? 0, pulseGain: pulse?.level.gain.value ?? 0,
    finaleApproach, finaleSources: heartbeat ? 1 : 0, effectsGain: effects?.gain.value ?? 0,
    finaleBloomRemaining: Math.max(0, finaleBloomUntil - (context?.currentTime ?? 0)),
    compressor: !!compressor
  };
}
