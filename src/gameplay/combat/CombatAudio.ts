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

export function playSwordHitSound(isFinisher: boolean): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // Sharp metallic slash transient
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isFinisher ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(isFinisher ? 220 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(isFinisher ? 55 : 95, now + (isFinisher ? 0.22 : 0.11));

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

/**
 * Iconic "I Am Atomic" charge buildup -> eerie vacuum silence gap (1.92s -> 2.25s).
 */
export function playAtomicCastSequence(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // 1. Rising compressed mana resonance
    const base = ctx.createOscillator();
    const baseGain = ctx.createGain();
    base.type = 'sine';
    base.frequency.setValueAtTime(165, now);
    base.frequency.exponentialRampToValueAtTime(740, now + 1.88);
    baseGain.gain.setValueAtTime(0.02, now);
    baseGain.gain.exponentialRampToValueAtTime(0.24, now + 1.82);
    baseGain.gain.exponentialRampToValueAtTime(0.0005, now + 1.92); // sharp cut into vacuum silence
    base.connect(baseGain);
    baseGain.connect(ctx.destination);
    base.start(now);
    base.stop(now + 1.94);

    // 2. High crystalline leg-to-head scanner shimmer
    const shimmer = ctx.createOscillator();
    const shimmerGain = ctx.createGain();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(580, now);
    shimmer.frequency.exponentialRampToValueAtTime(1760, now + 1.85);
    shimmerGain.gain.setValueAtTime(0.015, now);
    shimmerGain.gain.exponentialRampToValueAtTime(0.11, now + 1.75);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0005, now + 1.9);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(ctx.destination);
    shimmer.start(now);
    shimmer.stop(now + 1.92);
  } catch {
    // Ignore audio errors
  }
}

/**
 * Heavy sub-bass Atomic detonation pressure wave following the vacuum silence.
 */
export function playAtomicExplosionSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;

    // Monumental Castle-Bravo sub-bass rumble
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(108, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 1.95);
    subGain.gain.setValueAtTime(0.42, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 2.05);
    sub.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 2.1);

    // Sweeping plasma pressure roar
    const wave = ctx.createOscillator();
    const waveGain = ctx.createGain();
    wave.type = 'sawtooth';
    wave.frequency.setValueAtTime(320, now);
    wave.frequency.exponentialRampToValueAtTime(38, now + 1.45);
    waveGain.gain.setValueAtTime(0.18, now);
    waveGain.gain.exponentialRampToValueAtTime(0.001, now + 1.5);
    wave.connect(waveGain);
    waveGain.connect(ctx.destination);
    wave.start(now);
    wave.stop(now + 1.55);

    // Reverberating violet domain overtone
    const chime = ctx.createOscillator();
    const chimeGain = ctx.createGain();
    chime.type = 'sine';
    chime.frequency.setValueAtTime(528, now + 0.08);
    chime.frequency.exponentialRampToValueAtTime(264, now + 1.75);
    chimeGain.gain.setValueAtTime(0.08, now + 0.08);
    chimeGain.gain.exponentialRampToValueAtTime(0.001, now + 1.85);
    chime.connect(chimeGain);
    chimeGain.connect(ctx.destination);
    chime.start(now + 0.08);
    chime.stop(now + 1.9);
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
