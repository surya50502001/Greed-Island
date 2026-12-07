import { WATERFALL_POOL_CENTER } from '../world/islandEnvironment';

/**
 * islandAudio.ts — Procedural Layered Spatial Soundscape & Greed Island 2.0 Combat/Card SFX
 *
 * Zero external audio files — 100% Web Audio synthesis:
 *  - Continuous spatial Waterfall Roar (volume scales smoothly with player proximity)
 *  - Gentle Whisperwood Canopy Wind breeze
 *  - Crisp Metallic Perfect Parry Clang, Perfect Dodge Time-Warp Whoosh,
 *    Enemy Telegraph Warning Chime, Iconic "BOOK!" Card Fanfare & Boss Awakening Horn.
 */

let ctx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;

interface AmbientNodes {
  waterfallGain: GainNode;
  windGain: GainNode;
  sources: AudioScheduledSourceNode[];
}
let ambient: AmbientNodes | null = null;

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      ctx = new Ctor();
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  return ctx;
}

function getNoiseBuffer(ac: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
  const len = Math.floor(ac.sampleRate * 3.0);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  // Soft pink-weighted noise for natural water & wind texture
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
  }
  noiseBuf = buf;
  return buf;
}

/**
 * Updates spatial waterfall roar & gentle canopy wind based on player world XZ position.
 * Gracefully boots ambient WebAudio nodes only once the AudioContext is unlocked.
 */
export function updateIslandAmbience(playerX: number, playerZ: number, timeSec: number): void {
  const ac = ensureCtx();
  if (!ac || ac.state !== 'running') return;

  if (!ambient) {
    try {
      const buf = getNoiseBuffer(ac);

      // 1. Waterfall Roar Bed (bandpass + low rumble)
      const wfSrc = ac.createBufferSource();
      wfSrc.buffer = buf;
      wfSrc.loop = true;
      const wfFilter = ac.createBiquadFilter();
      wfFilter.type = 'lowpass';
      wfFilter.frequency.setValueAtTime(920, ac.currentTime);
      const wfGain = ac.createGain();
      wfGain.gain.setValueAtTime(0.0001, ac.currentTime);
      wfSrc.connect(wfFilter);
      wfFilter.connect(wfGain);
      wfGain.connect(ac.destination);
      wfSrc.start();

      // 2. Whisperwood Canopy Breeze
      const windSrc = ac.createBufferSource();
      windSrc.buffer = buf;
      windSrc.loop = true;
      const windFilter = ac.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.setValueAtTime(420, ac.currentTime);
      windFilter.Q.setValueAtTime(1.1, ac.currentTime);
      const windGain = ac.createGain();
      windGain.gain.setValueAtTime(0.015, ac.currentTime);
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(ac.destination);
      windSrc.start();

      ambient = {
        waterfallGain: wfGain,
        windGain,
        sources: [wfSrc, windSrc],
      };
    } catch {
      return;
    }
  }

  const distWf = Math.hypot(playerX - WATERFALL_POOL_CENTER.x, playerZ - WATERFALL_POOL_CENTER.z);
  const wfProximity = Math.max(0, Math.min(1, 1 - (distWf - 12) / 86));
  const wfVol = wfProximity * wfProximity * 0.24;
  const windVol = 0.018 + (Math.sin(timeSec * 0.42) * 0.5 + 0.5) * 0.014;

  const now = ac.currentTime;
  ambient.waterfallGain.gain.setTargetAtTime(Math.max(0.0001, wfVol), now, 0.12);
  ambient.windGain.gain.setTargetAtTime(windVol, now, 0.2);
}

export function disposeIslandAmbience(): void {
  if (!ambient) return;
  for (const s of ambient.sources) {
    try {
      s.stop();
    } catch {
      // Ignore
    }
  }
  ambient = null;
}

/** Crisp dual-harmonic steel ring + spark crackle on Perfect Parry! */
export function playParryClangSound(): void {
  const ac = ensureCtx();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const freqs = [1180, 1795, 2860];
    freqs.forEach((f, idx) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, now + 0.42);
      g.gain.setValueAtTime(idx === 0 ? 0.24 : 0.13 / (idx + 0.4), now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.44);
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.46);
    });

    // Metallic impact punch
    const sub = ac.createOscillator();
    const subG = ac.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(165, now);
    sub.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    subG.gain.setValueAtTime(0.26, now);
    subG.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    sub.connect(subG);
    subG.connect(ac.destination);
    sub.start(now);
    sub.stop(now + 0.17);
  } catch {
    // Ignore
  }
}

/** Ethereal cyan time-dilation pulse on Perfect Dodge! */
export function playPerfectDodgeSound(): void {
  const ac = ensureCtx();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.34);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.38);

    const ping = ac.createOscillator();
    const pG = ac.createGain();
    ping.type = 'triangle';
    ping.frequency.setValueAtTime(1320, now + 0.03);
    ping.frequency.exponentialRampToValueAtTime(1760, now + 0.22);
    pG.gain.setValueAtTime(0.11, now + 0.03);
    pG.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    ping.connect(pG);
    pG.connect(ac.destination);
    ping.start(now + 0.03);
    ping.stop(now + 0.25);
  } catch {
    // Ignore
  }
}

/** Sharp rising warning cue right when an enemy enters its telegraphed Wind-Up window! */
export function playEnemyTelegraphSound(heavy = false): void {
  const ac = ensureCtx();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(heavy ? 240 : 480, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 520 : 940, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(heavy ? 0.11 : 0.085, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(g);
    g.connect(ac.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  } catch {
    // Ignore
  }
}

/** Iconic ascending crystalline "BOOK!" Greed Card acquisition fanfare! */
export function playCardBookFanfare(rank: 'C' | 'B' | 'A' | 'S' | 'SS' = 'A'): void {
  const ac = ensureCtx();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const notes =
      rank === 'SS' || rank === 'S'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.068;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0008, t + (i === notes.length - 1 ? 0.55 : 0.25));
      osc.connect(g);
      g.connect(ac.destination);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  } catch {
    // Ignore
  }
}

/** Deep cinematic Spiritheart Boss awakening / Phase 2 horn sting. */
export function playBossStingSound(phase2 = false): void {
  const ac = ensureCtx();
  if (!ac) return;
  try {
    const now = ac.currentTime;
    const baseFreq = phase2 ? 110 : 82.4;
    [baseFreq, baseFreq * 1.5, baseFreq * 2].forEach((f, i) => {
      const osc = ac.createOscillator();
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(phase2 ? 980 : 620, now);
      const g = ac.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.exponentialRampToValueAtTime(f * (phase2 ? 1.06 : 0.96), now + 1.25);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.19 : 0.1, now + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 1.4);
      osc.connect(lp);
      lp.connect(g);
      g.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 1.45);
    });
  } catch {
    // Ignore
  }
}

