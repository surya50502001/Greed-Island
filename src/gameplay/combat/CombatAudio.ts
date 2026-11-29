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
