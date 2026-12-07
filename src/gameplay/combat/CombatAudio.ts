/**
 * CombatAudio.ts
 * Lightweight Web Audio procedural impact sound hook (zero external audio assets).
 * Safe no-op if AudioContext is unavailable or blocked.
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playSwordSwingSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const sampleCount = Math.floor(ctx.sampleRate * 0.16);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      const env = Math.sin((i / sampleCount) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.35;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.6, now);
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1450, now + 0.06);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.16);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.17);
  } catch {
    // Ignore audio errors
  }
}

export function playSwordHitSound(isFinisher: boolean, comboStep = 1): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const stepPitch = 1 + Math.max(0, Math.min(5, comboStep - 1)) * 0.13;

    // Sharp metallic slash transient (pitch rises smoothly across combo hits!)
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isFinisher ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime((isFinisher ? 235 : 340) * stepPitch, now);
    osc.frequency.exponentialRampToValueAtTime(
      (isFinisher ? 58 : 98) * stepPitch,
      now + (isFinisher ? 0.22 : 0.11)
    );

    gain.gain.setValueAtTime(isFinisher ? 0.22 : 0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isFinisher ? 0.24 : 0.12));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isFinisher ? 0.25 : 0.13));

    // Finisher sub-bass thud
    if (isFinisher) {
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(115, now);
      sub.frequency.exponentialRampToValueAtTime(36, now + 0.28);
      subGain.gain.setValueAtTime(0.28, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      sub.connect(subGain);
      subGain.connect(ctx.destination);
      sub.start(now);
      sub.stop(now + 0.31);
    }
  } catch {
    // Ignore audio errors
  }
}

export type SpellAudioKind = 'fire' | 'slash' | 'shield' | 'heal' | 'gravity' | 'dash';

export function playSpellCastSound(kind: SpellAudioKind): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'fire') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.26);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    } else if (kind === 'slash') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.21);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    } else if (kind === 'shield') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(740, now + 0.22);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    } else if (kind === 'heal') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.32);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    } else if (kind === 'gravity') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.42);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(780, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.18);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    }

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  } catch {
    // Ignore audio errors
  }
}

export function playSpellExplosionSound(scale = 1): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140 * Math.max(0.7, Math.min(1.3, scale)), now);
    sub.frequency.exponentialRampToValueAtTime(34, now + 0.32);
    subGain.gain.setValueAtTime(Math.min(0.32, 0.24 * scale), now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.35);

    const crackle = ctx.createOscillator();
    const crackleGain = ctx.createGain();
    crackle.type = 'sawtooth';
    crackle.frequency.setValueAtTime(280, now);
    crackle.frequency.exponentialRampToValueAtTime(58, now + 0.2);
    crackleGain.gain.setValueAtTime(0.14, now);
    crackleGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    crackle.connect(crackleGain);
    crackleGain.connect(ctx.destination);
    crackle.start(now);
    crackle.stop(now + 0.23);
  } catch {
    // Ignore audio errors
  }
}

interface ActiveAtomicBus {
  master: GainNode;
  sources: AudioScheduledSourceNode[];
}

let activeAtomicBus: ActiveAtomicBus | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 2.5);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

/** Immediately fades out and stops all active Atomic cinematic WebAudio nodes (death/cancel/unmount). */
export function stopAtomicAudio(): void {
  const bus = activeAtomicBus;
  activeAtomicBus = null;
  if (!bus) return;
  try {
    const ctx = getAudioContext();
    if (ctx) {
      const now = ctx.currentTime;
      bus.master.gain.cancelScheduledValues(now);
      bus.master.gain.setValueAtTime(Math.max(0.0001, bus.master.gain.value), now);
      bus.master.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
      for (const src of bus.sources) {
        try {
          src.stop(now + 0.08);
        } catch {
          // Already stopped
        }
      }
    }
  } catch {
    // Ignore cleanup errors
  }
}

function createAtomicBus(ctx: AudioContext): ActiveAtomicBus {
  stopAtomicAudio();
  const master = ctx.createGain();
  master.gain.setValueAtTime(1.0, ctx.currentTime);
  master.connect(ctx.destination);
  const bus: ActiveAtomicBus = { master, sources: [] };
  activeAtomicBus = bus;
  return bus;
}

/**
 * Phase 1 (0–10s): Shadow Sovereign dark-mana transformation buildup.
 * Deep resonant hum, filtered dark-energy cloth-weaving wind, and rising crystalline shimmer.
 */
export function playAtomicTransformAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const bus = createAtomicBus(ctx);
    const now = ctx.currentTime;

    // 1. Deep resonant shadow hum (52Hz -> 96Hz over 10s)
    const hum = ctx.createOscillator();
    const humGain = ctx.createGain();
    hum.type = 'sine';
    hum.frequency.setValueAtTime(52, now);
    hum.frequency.exponentialRampToValueAtTime(96, now + 10.0);
    humGain.gain.setValueAtTime(0.001, now);
    humGain.gain.linearRampToValueAtTime(0.18, now + 1.4);
    humGain.gain.linearRampToValueAtTime(0.24, now + 9.4);
    humGain.gain.exponentialRampToValueAtTime(0.001, now + 10.15);
    hum.connect(humGain);
    humGain.connect(bus.master);
    hum.start(now);
    hum.stop(now + 10.2);
    bus.sources.push(hum);

    // 2. Rising crystalline fabric-reveal shimmer (210Hz -> 820Hz)
    const shimmer = ctx.createOscillator();
    const shimmerGain = ctx.createGain();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(210, now);
    shimmer.frequency.exponentialRampToValueAtTime(420, now + 3.0);
    shimmer.frequency.exponentialRampToValueAtTime(840, now + 9.6);
    shimmerGain.gain.setValueAtTime(0.005, now);
    shimmerGain.gain.linearRampToValueAtTime(0.055, now + 3.0);
    shimmerGain.gain.linearRampToValueAtTime(0.11, now + 9.2);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0005, now + 10.05);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(bus.master);
    shimmer.start(now);
    shimmer.stop(now + 10.1);
    bus.sources.push(shimmer);

    // 3. Filtered dark-mana energy stream noise sweeping upward
    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.2, now);
    filter.frequency.setValueAtTime(180, now);
    filter.frequency.exponentialRampToValueAtTime(1150, now + 9.8);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.08, now + 2.5);
    noiseGain.gain.linearRampToValueAtTime(0.12, now + 9.3);
    noiseGain.gain.exponentialRampToValueAtTime(0.0005, now + 10.05);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(bus.master);
    noise.start(now);
    noise.stop(now + 10.1);
    bus.sources.push(noise);

    // 4. Subtle dark sub-fifth harmonic swell entering during full-body orbit (3s -> 10s)
    const fifth = ctx.createOscillator();
    const fifthGain = ctx.createGain();
    fifth.type = 'sawtooth';
    const fifthFilter = ctx.createBiquadFilter();
    fifthFilter.type = 'lowpass';
    fifthFilter.frequency.setValueAtTime(240, now + 3.0);
    fifthFilter.frequency.exponentialRampToValueAtTime(620, now + 9.8);
    fifth.frequency.setValueAtTime(78, now + 3.0);
    fifth.frequency.exponentialRampToValueAtTime(144, now + 9.8);
    fifthGain.gain.setValueAtTime(0.0005, now + 3.0);
    fifthGain.gain.linearRampToValueAtTime(0.085, now + 7.5);
    fifthGain.gain.exponentialRampToValueAtTime(0.0005, now + 10.05);
    fifth.connect(fifthFilter);
    fifthFilter.connect(fifthGain);
    fifthGain.connect(bus.master);
    fifth.start(now + 3.0);
    fifth.stop(now + 10.1);
    bus.sources.push(fifth);
  } catch {
    // Ignore audio errors
  }
}

/** Backwards-compatible entry alias for Phase 1 transformation audio. */
export function playAtomicCastSequence(): void {
  playAtomicTransformAudio();
}

/**
 * Phase 2 (10–14s, duration 4.0s): Original anime ultimate charging buildup.
 *   0.0 – 3.5s: Deep hum + rising harmonic pulse cadence ("du-du-du-duuu") + layered rumble + electrical crackle
 *   3.5 – 4.0s: Complete 0.5-second dramatic vacuum silence right before detonation.
 */
export function playAtomicChargeAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const bus = createAtomicBus(ctx);
    const now = ctx.currentTime;
    const silenceCut = now + 3.48;

    // 1. Deep escalating magical core hum (72Hz -> 240Hz -> vacuum cut at 3.48s)
    const core = ctx.createOscillator();
    const coreGain = ctx.createGain();
    core.type = 'sine';
    core.frequency.setValueAtTime(72, now);
    core.frequency.exponentialRampToValueAtTime(150, now + 2.4);
    core.frequency.exponentialRampToValueAtTime(255, silenceCut);
    coreGain.gain.setValueAtTime(0.04, now);
    coreGain.gain.linearRampToValueAtTime(0.32, now + 3.25);
    coreGain.gain.exponentialRampToValueAtTime(0.0001, silenceCut);
    core.connect(coreGain);
    coreGain.connect(bus.master);
    core.start(now);
    core.stop(silenceCut + 0.02);
    bus.sources.push(core);

    // 2. Rising rhythmic harmonic cadence ("du-du-du-duuu") stepping upward in pitch
    const pulseSteps: Array<{ start: number; dur: number; f0: number; f1: number; vol: number }> = [
      { start: 0.05, dur: 0.45, f0: 220, f1: 260, vol: 0.14 },
      { start: 0.72, dur: 0.45, f0: 293, f1: 340, vol: 0.17 },
      { start: 1.35, dur: 0.45, f0: 392, f1: 455, vol: 0.2 },
      { start: 1.92, dur: 1.54, f0: 523, f1: 1180, vol: 0.25 },
    ];
    for (const step of pulseSteps) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, now + step.start);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(step.f0, now + step.start);
      osc.frequency.exponentialRampToValueAtTime(step.f1, now + step.start + step.dur);
      gain.gain.setValueAtTime(0.001, now + step.start);
      gain.gain.linearRampToValueAtTime(step.vol, now + step.start + 0.07);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + step.start + step.dur);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(bus.master);
      osc.start(now + step.start);
      osc.stop(now + step.start + step.dur + 0.02);
      bus.sources.push(osc);
    }

    // 3. Layered ground-tremor rumble + electrical arc crackle noise
    const rumbleNoise = ctx.createBufferSource();
    rumbleNoise.buffer = getNoiseBuffer(ctx);
    rumbleNoise.loop = true;
    const rumbleLp = ctx.createBiquadFilter();
    rumbleLp.type = 'lowpass';
    rumbleLp.frequency.setValueAtTime(140, now);
    rumbleLp.frequency.exponentialRampToValueAtTime(420, silenceCut);
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.03, now);
    rumbleGain.gain.linearRampToValueAtTime(0.24, now + 3.25);
    rumbleGain.gain.exponentialRampToValueAtTime(0.0001, silenceCut);
    rumbleNoise.connect(rumbleLp);
    rumbleLp.connect(rumbleGain);
    rumbleGain.connect(bus.master);
    rumbleNoise.start(now);
    rumbleNoise.stop(silenceCut + 0.02);
    bus.sources.push(rumbleNoise);

    // 4. High electrical energy sizzle rising sharply into the silence cutoff
    const arcNoise = ctx.createBufferSource();
    arcNoise.buffer = getNoiseBuffer(ctx);
    arcNoise.loop = true;
    const arcBp = ctx.createBiquadFilter();
    arcBp.type = 'bandpass';
    arcBp.Q.setValueAtTime(4.5, now);
    arcBp.frequency.setValueAtTime(1600, now);
    arcBp.frequency.exponentialRampToValueAtTime(4800, silenceCut);
    const arcGain = ctx.createGain();
    arcGain.gain.setValueAtTime(0.005, now);
    arcGain.gain.linearRampToValueAtTime(0.13, now + 3.3);
    arcGain.gain.exponentialRampToValueAtTime(0.0001, silenceCut);
    arcNoise.connect(arcBp);
    arcBp.connect(arcGain);
    arcGain.connect(bus.master);
    arcNoise.start(now);
    arcNoise.stop(silenceCut + 0.02);
    bus.sources.push(arcNoise);
    // 3.48s → 4.00s: crisp ~0.5s total vacuum silence before detonation!
  } catch {
    // Ignore audio errors
  }
}

/** Plays a subtle pulsing hum tick during the 30-second domain phase. */
export function playAtomicDomainPulse(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(84, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 1.1);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 1.15);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.2);
  } catch {
    // Ignore
  }
}

/** Phase 5 (46–49s): Reverse-reveal crystalline dissipation sound. */
export function playAtomicRevertSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const bus = createAtomicBus(ctx);
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(720, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 2.85);
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 2.95);
    osc.connect(gain);
    gain.connect(bus.master);
    osc.start(now);
    osc.stop(now + 3.0);
    bus.sources.push(osc);

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 2.7);
    subGain.gain.setValueAtTime(0.11, now);
    subGain.gain.exponentialRampToValueAtTime(0.0005, now + 2.8);
    sub.connect(subGain);
    subGain.connect(bus.master);
    sub.start(now);
    sub.stop(now + 2.85);
    bus.sources.push(sub);
  } catch {
    // Ignore
  }
}

/**
 * Phase 3 (14.0s): Heavy multi-layered Atomic detonation blast following the 0.5s silence.
 */
export function playAtomicExplosionSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const bus = createAtomicBus(ctx);
    const now = ctx.currentTime;

    // 1. Monumental sub-bass impact drop
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(124, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + 2.2);
    subGain.gain.setValueAtTime(0.45, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 2.35);
    sub.connect(subGain);
    subGain.connect(bus.master);
    sub.start(now);
    sub.stop(now + 2.4);
    bus.sources.push(sub);

    // 2. Filtered broadband shockwave noise explosion
    const blast = ctx.createBufferSource();
    blast.buffer = getNoiseBuffer(ctx);
    blast.loop = true;
    const blastLp = ctx.createBiquadFilter();
    blastLp.type = 'lowpass';
    blastLp.frequency.setValueAtTime(3400, now);
    blastLp.frequency.exponentialRampToValueAtTime(160, now + 1.85);
    const blastGain = ctx.createGain();
    blastGain.gain.setValueAtTime(0.32, now);
    blastGain.gain.exponentialRampToValueAtTime(0.001, now + 1.95);
    blast.connect(blastLp);
    blastLp.connect(blastGain);
    blastGain.connect(bus.master);
    blast.start(now);
    blast.stop(now + 2.0);
    bus.sources.push(blast);

    // 3. Sweeping plasma pressure roar
    const wave = ctx.createOscillator();
    const waveGain = ctx.createGain();
    wave.type = 'sawtooth';
    const waveLp = ctx.createBiquadFilter();
    waveLp.type = 'lowpass';
    waveLp.frequency.setValueAtTime(1400, now);
    waveLp.frequency.exponentialRampToValueAtTime(180, now + 1.6);
    wave.frequency.setValueAtTime(340, now);
    wave.frequency.exponentialRampToValueAtTime(34, now + 1.6);
    waveGain.gain.setValueAtTime(0.18, now);
    waveGain.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
    wave.connect(waveLp);
    waveLp.connect(waveGain);
    waveGain.connect(bus.master);
    wave.start(now);
    wave.stop(now + 1.7);
    bus.sources.push(wave);

    // 4. Reverberating violet domain resonance overtone
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(528, now + 0.08);
    chime.frequency.exponentialRampToValueAtTime(264, now + 2.15);
    chimeGain.gain.setValueAtTime(0.095, now + 0.08);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 2.25);
    chime.connect(chimeGain);
    chimeGain.connect(bus.master);
    chime.start(now + 0.08);
    chime.stop(now + 2.3);
    bus.sources.push(chime);
  } catch {
    // Ignore audio errors
  }
}

export function playFlashAssaultSound(stage: 1 | 2 | 3 | 4): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (stage === 1) {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    } else if (stage === 2) {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(780, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.14);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    } else if (stage === 3) {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(1020, now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(290, now + 0.18);
      gain.gain.setValueAtTime(0.17, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(195, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.28);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

      const lance = ctx.createOscillator();
      const lanceGain = ctx.createGain();
      lance.type = 'triangle';
      lance.frequency.setValueAtTime(1480, now);
      lance.frequency.exponentialRampToValueAtTime(380, now + 0.22);
      lanceGain.gain.setValueAtTime(0.15, now);
      lanceGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      lance.connect(lanceGain);
      lanceGain.connect(ctx.destination);
      lance.start(now);
      lance.stop(now + 0.25);
    }

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Igris Wrath ("Open / Furnace") charge audio: deep crimson-furnace rumble + rising bowstring tension.
 */
export function playIgrisChargeAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(180, now);
    lp.frequency.exponentialRampToValueAtTime(920, now + 2.0);
    osc.frequency.setValueAtTime(64, now);
    osc.frequency.exponentialRampToValueAtTime(148, now + 2.0);
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.25);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 2.3);

    const shimmer = ctx.createOscillator();
    const sGain = ctx.createGain();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(310, now);
    shimmer.frequency.exponentialRampToValueAtTime(880, now + 2.1);
    sGain.gain.setValueAtTime(0.005, now);
    sGain.gain.linearRampToValueAtTime(0.09, now + 0.6);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 2.2);
    shimmer.connect(sGain);
    sGain.connect(ctx.destination);
    shimmer.start(now);
    shimmer.stop(now + 2.25);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Igris Wrath release: crisp bowstring snap + supersonic flame-lance whoosh.
 */
export function playIgrisReleaseSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const twang = ctx.createOscillator();
    const tGain = ctx.createGain();
    twang.type = 'triangle';
    twang.frequency.setValueAtTime(520, now);
    twang.frequency.exponentialRampToValueAtTime(130, now + 0.24);
    tGain.gain.setValueAtTime(0.24, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    twang.connect(tGain);
    tGain.connect(ctx.destination);
    twang.start(now);
    twang.stop(now + 0.28);

    const noise = ctx.createBufferSource();
    noise.buffer = getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(1.4, now);
    bp.frequency.setValueAtTime(950, now);
    bp.frequency.exponentialRampToValueAtTime(280, now + 0.38);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.22, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.42);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Sukuna-style Furnace thermobaric detonation audio: sub-bass shock + roaring crimson pillar.
 */
export function playIgrisFurnaceExplosionSound(charge01 = 1): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const scale = 0.65 + 0.55 * Math.max(0, Math.min(1, charge01));

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(135, now);
    sub.frequency.exponentialRampToValueAtTime(28, now + 0.85 * scale);
    subGain.gain.setValueAtTime(0.38 * scale, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.92 * scale);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.95 * scale);

    const roar = ctx.createBufferSource();
    roar.buffer = getNoiseBuffer(ctx);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1600, now);
    lp.frequency.exponentialRampToValueAtTime(180, now + 1.35 * scale);
    const rGain = ctx.createGain();
    rGain.gain.setValueAtTime(0.32 * scale, now);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4 * scale);
    roar.connect(lp);
    lp.connect(rGain);
    rGain.connect(ctx.destination);
    roar.start(now);
    roar.stop(now + 1.45 * scale);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Solid-earth seismic P/S-wave ground tremor arriving ahead of the airborne blast wave.
 */
export function playIgrisSeismicRumbleSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const g = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(52, now);
    sub.frequency.exponentialRampToValueAtTime(21, now + 0.85);
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    sub.connect(g);
    g.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.92);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Supersonic atmospheric blast-wave slam when the Sedov-Taylor shock front hits the observer.
 */
export function playIgrisShockwaveHitSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const crack = ctx.createBufferSource();
    crack.buffer = getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'lowpass';
    bp.frequency.setValueAtTime(2200, now);
    bp.frequency.exponentialRampToValueAtTime(140, now + 0.65);
    const cGain = ctx.createGain();
    cGain.gain.setValueAtTime(0.38, now);
    cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    crack.connect(bp);
    bp.connect(cGain);
    cGain.connect(ctx.destination);
    crack.start(now);
    crack.stop(now + 0.7);

    const boom = ctx.createOscillator();
    const bGain = ctx.createGain();
    boom.type = 'triangle';
    boom.frequency.setValueAtTime(98, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    bGain.gain.setValueAtTime(0.36, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    boom.connect(bGain);
    bGain.connect(ctx.destination);
    boom.start(now);
    boom.stop(now + 0.6);
  } catch {
    // Ignore audio errors
  }
}
