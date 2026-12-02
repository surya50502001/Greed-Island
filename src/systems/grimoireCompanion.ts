/**
 * grimoireCompanion.ts
 *
 * Pure state machine, timing curves, finger articulation weights, and subtle WebAudio
 * foley for the Living Grimoire (Finger-Flick Summoning -> Floating Companion -> Book Inspection -> Dismiss).
 */

export type GrimoireMode =
  | 'hidden'
  | 'summoning'
  | 'floating'
  | 'inspecting'
  | 'dismissing';

export interface GrimoireCompanionState {
  mode: GrimoireMode;
  /** Elapsed time (seconds) inside the current mode. */
  elapsed: number;
  /** Incremented each time a new finger-flick summon begins. */
  summonSeq: number;
  /** Which hand performs the summon flick ('R' when empty-handed, 'L' if right hand holds a weapon). */
  flickHand: 'R' | 'L';
  /** True once the crisp finger-snap cue at FLICK_SNAP_TIME has fired for the current summon. */
  flickCueFired: boolean;
}

export const GRIMOIRE_SUMMON_DURATION = 0.78;
export const GRIMOIRE_FLICK_SNAP_TIME = 0.28;
export const GRIMOIRE_DISTORTION_START = 0.29;
export const GRIMOIRE_MATERIALIZE_START = 0.33;
export const GRIMOIRE_DISMISS_DURATION = 0.46;

export function createInitialGrimoireState(): GrimoireCompanionState {
  return {
    mode: 'hidden',
    elapsed: 0,
    summonSeq: 0,
    flickHand: 'R',
    flickCueFired: false,
  };
}

/**
 * Handles pressing [G] (`toggleGrimoire`):
 * - If hidden or dismissing -> start finger-flick summoning.
 * - If summoning, floating, or inspecting -> trigger closing & dismissal.
 */
export function toggleGrimoireSummon(
  prev: GrimoireCompanionState,
  hasRightHandWeapon: boolean
): GrimoireCompanionState {
  if (prev.mode === 'hidden' || prev.mode === 'dismissing') {
    return {
      mode: 'summoning',
      elapsed: 0,
      summonSeq: prev.summonSeq + 1,
      flickHand: hasRightHandWeapon ? 'L' : 'R',
      flickCueFired: false,
    };
  }
  return {
    ...prev,
    mode: 'dismissing',
    elapsed: 0,
  };
}

/**
 * Handles interacting with the summoned Grimoire (`KeyB` or clicking the floating 3D book):
 * - If floating -> enter close-up book interaction mode (`inspecting`).
 * - If inspecting -> return smoothly to `floating` companion mode.
 * - If summoning -> fast-complete into `inspecting` only after materialization has begun.
 */
export function toggleGrimoireInspection(
  prev: GrimoireCompanionState
): GrimoireCompanionState {
  if (prev.mode === 'floating') {
    return {
      ...prev,
      mode: 'inspecting',
      elapsed: 0,
    };
  }
  if (prev.mode === 'inspecting') {
    return {
      ...prev,
      mode: 'floating',
      elapsed: 0,
    };
  }
  if (prev.mode === 'summoning' && prev.elapsed >= GRIMOIRE_MATERIALIZE_START) {
    return {
      ...prev,
      mode: 'inspecting',
      elapsed: 0,
    };
  }
  return prev;
}

/** Returns from `inspecting` back to `floating` (e.g. pressing Esc or clicking Close Album). */
export function exitGrimoireInspection(
  prev: GrimoireCompanionState
): GrimoireCompanionState {
  if (prev.mode !== 'inspecting') return prev;
  return {
    ...prev,
    mode: 'floating',
    elapsed: 0,
  };
}

/** Immediately hides the Grimoire (e.g. on player death, sky travel, or Atomic cinematic). */
export function forceHideGrimoire(
  prev: GrimoireCompanionState
): GrimoireCompanionState {
  if (prev.mode === 'hidden') return prev;
  return {
    ...prev,
    mode: 'hidden',
    elapsed: 0,
  };
}

/** Advances timed transitions (`summoning` -> `floating`, `dismissing` -> `hidden`). */
export function stepGrimoireCompanionState(
  prev: GrimoireCompanionState,
  dt: number
): { state: GrimoireCompanionState; justSnapped: boolean } {
  if (prev.mode === 'hidden') {
    return { state: prev, justSnapped: false };
  }

  const clampedDt = Math.max(0, Math.min(dt, 0.1));
  const nextElapsed = prev.elapsed + clampedDt;

  if (prev.mode === 'summoning') {
    const justSnapped = !prev.flickCueFired && nextElapsed >= GRIMOIRE_FLICK_SNAP_TIME;
    if (nextElapsed >= GRIMOIRE_SUMMON_DURATION) {
      return {
        state: {
          ...prev,
          mode: 'floating',
          elapsed: 0,
          flickCueFired: true,
        },
        justSnapped,
      };
    }
    return {
      state: {
        ...prev,
        elapsed: nextElapsed,
        flickCueFired: prev.flickCueFired || justSnapped,
      },
      justSnapped,
    };
  }

  if (prev.mode === 'dismissing') {
    if (nextElapsed >= GRIMOIRE_DISMISS_DURATION) {
      return {
        state: {
          ...prev,
          mode: 'hidden',
          elapsed: 0,
        },
        justSnapped: false,
      };
    }
    return {
      state: {
        ...prev,
        elapsed: nextElapsed,
      },
      justSnapped: false,
    };
  }

  return {
    state: {
      ...prev,
      elapsed: nextElapsed,
    },
    justSnapped: false,
  };
}

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

export interface FingerFlickSample {
  /** Overall override blend weight [0..1] for shoulder/arm/wrist/fingers. */
  armBlend: number;
  /** Interpolation [0..1] between Primed Pinch (0) and Snapped Open Flick (1). */
  flickSnap: number;
  /** Subtle upper-torso & head glance weight [0..1]. */
  upperBodyGlance: number;
  /** Per-finger flexion angles (0 = straight extended, 1 = curled/pinched). */
  indexCurl: number;
  middleCurl: number;
  ringCurl: number;
  littleCurl: number;
  /** Thumb pinch engagement [0 = open swept out, 1 = pressed against middle/index pad]. */
  thumbPinch: number;
}

/**
 * Evaluates smooth, non-robotic anatomical curves for the 0.78s finger-flick summon:
 * - 0.00..0.24s: Confident lift into primed thumb+middle pinch, wrist cocked inward.
 * - 0.28..0.38s: Crisp, fast finger-flick whip (index & middle snap straight out, wrist whips outward).
 * - 0.48..0.78s: Graceful follow-through release back to normal locomotion/idle pose.
 */
export function sampleFingerFlickAnimation(elapsed: number): FingerFlickSample {
  if (elapsed <= 0 || elapsed >= GRIMOIRE_SUMMON_DURATION) {
    return {
      armBlend: 0,
      flickSnap: 0,
      upperBodyGlance: 0,
      indexCurl: 0.3,
      middleCurl: 0.32,
      ringCurl: 0.35,
      littleCurl: 0.38,
      thumbPinch: 0,
    };
  }

  // Smooth raise (0..0.22s), steady hold across snap (0.22..0.48s), smooth release (0.48..0.78s)
  const raiseIn = smoothstep01(elapsed / 0.22);
  const releaseOut = 1 - smoothstep01((elapsed - 0.48) / (GRIMOIRE_SUMMON_DURATION - 0.48));
  const armBlend = raiseIn * releaseOut;

  // Sharp, intentional snap impulse starting right at 0.27s and peaking by 0.36s (90ms whip!)
  const rawSnap = Math.max(0, Math.min(1, (elapsed - 0.265) / 0.095));
  // Slight energetic overshoot (1.08) settling cleanly to 1.0
  const flickSnap =
    rawSnap < 1
      ? 1 - Math.pow(1 - rawSnap, 3)
      : 1 + Math.exp(-(elapsed - 0.36) * 14) * 0.07;

  const glanceIn = smoothstep01(elapsed / 0.2);
  const glanceOut = 1 - smoothstep01((elapsed - 0.44) / 0.32);
  const upperBodyGlance = glanceIn * glanceOut;

  // Before 0.27s: thumb & middle/index are coiled together ready to flick; ring & pinky neatly tucked.
  // At 0.28s+: index & middle whip straight out (curl -> -0.06 hyper-extension crispness!), thumb sweeps open!
  const snap01 = Math.min(1, rawSnap);
  const indexCurl = (1 - snap01) * 0.68 + snap01 * -0.06;
  const middleCurl = (1 - snap01) * 0.82 + snap01 * -0.05;
  const ringCurl = (1 - snap01) * 0.92 + snap01 * 0.78;
  const littleCurl = (1 - snap01) * 0.95 + snap01 * 0.84;
  const thumbPinch = 1 - snap01;

  return {
    armBlend,
    flickSnap,
    upperBodyGlance,
    indexCurl,
    middleCurl,
    ringCurl,
    littleCurl,
    thumbPinch,
  };
}

// ─── Restrained Procedural WebAudio Foley ─────────────────────────────────────

let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/** Crisp finger-snap transient followed by a subtle low-volume spatial resonance hum. */
export function playGrimoireFlickSound(): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // 1. Crisp finger-snap transient (short bandpass noise burst + woody click)
  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();
  clickOsc.type = 'triangle';
  clickOsc.frequency.setValueAtTime(1650, now);
  clickOsc.frequency.exponentialRampToValueAtTime(420, now + 0.032);
  clickGain.gain.setValueAtTime(0.18, now);
  clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
  clickOsc.connect(clickGain).connect(ctx.destination);
  clickOsc.start(now);
  clickOsc.stop(now + 0.04);

  // 2. Subtle spatial distortion shimmer chord
  const shimmerOsc = ctx.createOscillator();
  const shimmerGain = ctx.createGain();
  shimmerOsc.type = 'sine';
  shimmerOsc.frequency.setValueAtTime(392, now + 0.03);
  shimmerOsc.frequency.exponentialRampToValueAtTime(587.33, now + 0.28);
  shimmerGain.gain.setValueAtTime(0.001, now + 0.03);
  shimmerGain.gain.linearRampToValueAtTime(0.075, now + 0.1);
  shimmerGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
  shimmerOsc.connect(shimmerGain).connect(ctx.destination);
  shimmerOsc.start(now + 0.03);
  shimmerOsc.stop(now + 0.44);
}

/** Heavy leather cover opening / closing rustle. */
export function playGrimoireBookCoverSound(opening: boolean): void {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(opening ? 140 : 195, now);
  osc.frequency.exponentialRampToValueAtTime(opening ? 220 : 98, now + 0.18);
  gain.gain.setValueAtTime(0.09, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.22);
}

