/**
 * AtomicCinematic.ts
 *
 * Explicit, deterministic, delta-time driven cinematic state machine for the
 * "I Am Atomic" Shadow Sovereign ultimate sequence.
 *
 * Timeline (total 49.0s):
 *   idle            — inactive
 *   transformation   0.0 → 10.0s  (10.0s) Close boot zoom (0–3s) + full 360° camera orbit & bottom-to-top outfit materialization (3–10s)
 *   charging        10.0 → 14.0s  ( 4.0s) Pull back, ground magic circle, tilted rune rings, spherical barrier, energy pull, 0.5s silence (13.5–14s)
 *   detonation      14.0 → 16.0s  ( 2.0s) Central flash, expanding dome/shockwaves, sky pillar, hit-stop, pullback scale reveal
 *   domain          16.0 → 46.0s  (30.0s) Full player control, Shadow Sovereign outfit + atmosphere + overhead sky runes & energy pillars
 *   reverting       46.0 → 49.0s  ( 3.0s) Domain & atmosphere fade out, reverse head-to-feet outfit dematerialization -> idle
 */

export type AtomicPhase =
  | 'idle'
  | 'transformation'
  | 'charging'
  | 'detonation'
  | 'domain'
  | 'reverting';

export interface AtomicCinState {
  phase: AtomicPhase;
  /** Seconds elapsed inside the current phase. */
  phaseElapsed: number;
  /** Total seconds elapsed since activation. */
  totalElapsed: number;
  /** Initial camera yaw (radians) when activation began; 360° orbit is measured from here. */
  startYaw: number;
  /** Card power captured at activation time for detonation & domain damage. */
  power: number;
  /** Searing brand multiplier captured at activation time. */
  searingMult: number;
  /** Accumulated timer for periodic subtle domain hum pulses. */
  domainPulseAccum: number;
}

export interface AtomicCameraSample {
  /** Whether the cinematic owns the camera exclusively this frame. */
  active: boolean;
  /** Absolute camera orbit yaw (radians). */
  orbitYaw: number;
  /** Camera pitch (radians; negative looks slightly upward, positive looks down). */
  pitch: number;
  /** Camera distance from character center (meters). */
  dist: number;
  /** Target look-at height above character feet (meters). */
  lookAtHeight: number;
  /** Target vertical FOV (degrees). */
  fov: number;
  /** Smooth lerp responsiveness for camera position. */
  lerpRate: number;
}

export interface AtomicUiSnapshot {
  phase: AtomicPhase;
  domainRemaining: number;
  flash: number;
  atmosphereIntensity: number;
  exposureBoost: number;
}

export const DUR_TRANSFORMATION = 10.0;
export const DUR_CHARGING = 4.0;
export const DUR_DETONATION = 2.0;
export const DUR_DOMAIN = 30.0;
export const DUR_REVERTING = 3.0;
export const CHARGE_SILENCE_START = 3.5; // 0.5s vacuum silence before detonation (13.5s → 14.0s)

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

function easeInOutCubic(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

export function makeAtomicCinState(
  startYaw: number,
  power = 280,
  searingMult = 1
): AtomicCinState {
  return {
    phase: 'transformation',
    phaseElapsed: 0,
    totalElapsed: 0,
    startYaw,
    power,
    searingMult,
    domainPulseAccum: 0,
  };
}

/**
 * Advances the cinematic state machine by `dt` seconds (clamped non-negative).
 * Mutates `s` in-place to avoid per-frame allocations.
 * Returns every phase entered on this tick (usually 0 or 1; handles large dt cleanly).
 */
export function tickAtomicCin(
  s: AtomicCinState,
  dt: number
): { enteredPhase: AtomicPhase | null; enteredPhases: AtomicPhase[] } {
  const safeDt = Math.max(0, dt);
  if (s.phase === 'idle' || safeDt === 0) {
    return { enteredPhase: null, enteredPhases: [] };
  }

  s.phaseElapsed += safeDt;
  s.totalElapsed += safeDt;

  const enteredPhases: AtomicPhase[] = [];

  // Loop handles edge cases where a very large dt crosses more than one boundary
  let guard = 0;
  while (guard++ < 6) {
    if (s.phase === 'transformation' && s.phaseElapsed >= DUR_TRANSFORMATION) {
      s.phase = 'charging';
      s.phaseElapsed -= DUR_TRANSFORMATION;
      enteredPhases.push('charging');
    } else if (s.phase === 'charging' && s.phaseElapsed >= DUR_CHARGING) {
      s.phase = 'detonation';
      s.phaseElapsed -= DUR_CHARGING;
      enteredPhases.push('detonation');
    } else if (s.phase === 'detonation' && s.phaseElapsed >= DUR_DETONATION) {
      s.phase = 'domain';
      s.phaseElapsed -= DUR_DETONATION;
      s.domainPulseAccum = 0;
      enteredPhases.push('domain');
    } else if (s.phase === 'domain' && s.phaseElapsed >= DUR_DOMAIN) {
      s.phase = 'reverting';
      s.phaseElapsed -= DUR_DOMAIN;
      enteredPhases.push('reverting');
    } else if (s.phase === 'reverting' && s.phaseElapsed >= DUR_REVERTING) {
      s.phase = 'idle';
      s.phaseElapsed = 0;
      enteredPhases.push('idle');
      break;
    } else {
      break;
    }
  }

  const enteredPhase =
    enteredPhases.length > 0 ? enteredPhases[enteredPhases.length - 1] : null;
  return { enteredPhase, enteredPhases };
}

/** 0–1 clamped progress inside the current phase. */
export function phaseProgress(s: AtomicCinState): number {
  switch (s.phase) {
    case 'transformation':
      return clamp01(s.phaseElapsed / DUR_TRANSFORMATION);
    case 'charging':
      return clamp01(s.phaseElapsed / DUR_CHARGING);
    case 'detonation':
      return clamp01(s.phaseElapsed / DUR_DETONATION);
    case 'domain':
      return clamp01(s.phaseElapsed / DUR_DOMAIN);
    case 'reverting':
      return clamp01(s.phaseElapsed / DUR_REVERTING);
    default:
      return 0;
  }
}

/**
 * Character-local sweep height in meters (0 = soles of boots, ~2.25 = above hood crown).
 * Progresses smoothly from boots -> legs -> waist/coat -> chest -> arms/gloves -> hood/eyes
 * over the 10-second transformation, holds full height through charging/detonation/domain,
 * and sweeps cleanly in reverse during the 3-second reversion.
 */
export function sweepHeightForState(s: AtomicCinState): number {
  const p = phaseProgress(s);
  switch (s.phase) {
    case 'transformation': {
      // Slight deliberate dwell around boots/lower legs (0–3s) then steady rise to hood (3–10s)
      if (p < 0.3) {
        const sub = smoothstep01(p / 0.3);
        return lerp(-0.08, 0.56, sub);
      }
      const sub = smoothstep01((p - 0.3) / 0.7);
      return lerp(0.56, 2.38, sub);
    }
    case 'charging':
    case 'detonation':
    case 'domain':
      return 2.45;
    case 'reverting': {
      const sub = easeInOutCubic(p);
      return lerp(2.38, -0.1, sub);
    }
    default:
      return -0.1;
  }
}

/** Normalized 0..1.08 sweep progress for base character material tinting. */
export function sweepNormalizedForState(s: AtomicCinState): number {
  const h = sweepHeightForState(s);
  return clamp01((h + 0.08) / 2.25) * 1.08;
}

/** True during the dramatic 0.5s silence compression window right before detonation. */
export function isInChargeSilenceWindow(s: AtomicCinState): boolean {
  return s.phase === 'charging' && s.phaseElapsed >= CHARGE_SILENCE_START;
}

/**
 * Deterministic, frame-rate independent cinematic camera sample.
 * Exclusively controls the camera during `transformation`, `charging`, and `detonation`.
 * Releases cleanly back to normal gameplay camera in `domain`, `reverting`, and `idle`.
 */
export function cinematicCamera(s: AtomicCinState): AtomicCameraSample {
  const p = phaseProgress(s);

  switch (s.phase) {
    case 'transformation': {
      // Complete 360° camera orbit coordinated smoothly across the 10-second reveal:
      // 0–3s: tight close-up on feet/boots & lower legs, subtle orbital drift (0° → 50°)
      // 3–9s: sweeping orbit around waist, coat, chest, arms & shoulders (50° → 330°)
      // 9–10s: dramatic close hero framing on hood & glowing purple eyes completing full 360°
      const orbitAngle = easeInOutCubic(p) * Math.PI * 2;
      const orbitYaw = s.startYaw + orbitAngle;

      let dist: number;
      let lookAtHeight: number;
      let pitch: number;
      let fov: number;

      if (p < 0.3) {
        // 0–3s: zoom tight onto boots and lower shins
        const t = smoothstep01(p / 0.3);
        dist = lerp(1.72, 2.05, t);
        lookAtHeight = lerp(0.28, 0.58, t);
        pitch = lerp(-0.12, -0.05, t);
        fov = lerp(46, 50, t);
      } else if (p < 0.86) {
        // 3–8.6s: rise smoothly along legs -> waist/coat -> chest/shoulders -> arms/gloves
        const t = smoothstep01((p - 0.3) / 0.56);
        dist = lerp(2.05, 2.42, Math.sin(t * Math.PI)) + lerp(0, -0.25, t);
        lookAtHeight = lerp(0.58, 1.48, t);
        pitch = lerp(-0.05, 0.04, t);
        fov = lerp(50, 52, t);
      } else {
        // 8.6–10s: dramatic hood & glowing purple eyes close-up hero hold
        const t = smoothstep01((p - 0.86) / 0.14);
        dist = lerp(1.88, 2.15, t);
        lookAtHeight = lerp(1.48, 1.58, t);
        pitch = lerp(0.04, 0.02, t);
        fov = lerp(47, 51, t);
      }

      return {
        active: true,
        orbitYaw,
        pitch,
        dist,
        lookAtHeight,
        fov,
        lerpRate: 8.5,
      };
    }

    case 'charging': {
      // 10–10.5s: brief hold on full Shadow Sovereign pose
      // 10.5–13.5s: pull camera smoothly back to frame full body + magic circle + tilted rune rings + spherical barrier
      // 13.5–14s: slight tense inhale zoom-in during the 0.5s vacuum silence
      const baseYaw = s.startYaw + Math.PI * 2;
      const holdT = p < 0.12 ? 0 : smoothstep01((p - 0.12) / 0.76);
      const silenceT = p > 0.875 ? smoothstep01((p - 0.875) / 0.125) : 0;

      const dist = lerp(2.25, 7.6, holdT) - silenceT * 0.75;
      const orbitYaw = baseYaw + holdT * 0.38;
      const lookAtHeight = lerp(1.56, 1.32, holdT);
      const pitch = lerp(0.02, 0.22, holdT) - silenceT * 0.04;
      const fov = lerp(51, 61, holdT) - silenceT * 3.5;

      return {
        active: true,
        orbitYaw,
        pitch,
        dist,
        lookAtHeight,
        fov,
        lerpRate: 6.5,
      };
    }

    case 'detonation': {
      // 14–15.35s: sweeping pullback to reveal massive expanding dome & half-map scale
      // 15.35–16s: graceful ease back toward playable follow distance for seamless handover
      const baseYaw = s.startYaw + Math.PI * 2 + 0.38;
      let dist: number;
      let pitch: number;
      let lookAtHeight: number;
      let fov: number;

      if (p < 0.68) {
        const t = easeOutCubic(p / 0.68);
        dist = lerp(6.85, 14.2, t);
        pitch = lerp(0.18, 0.34, t);
        lookAtHeight = lerp(1.32, 1.65, t);
        fov = lerp(66, 72, t);
      } else {
        const t = smoothstep01((p - 0.68) / 0.32);
        dist = lerp(14.2, 4.4, t);
        pitch = lerp(0.34, 0.16, t);
        lookAtHeight = lerp(1.65, 1.45, t);
        fov = lerp(72, 62, t);
      }

      return {
        active: true,
        orbitYaw: baseYaw + p * 0.14,
        pitch,
        dist,
        lookAtHeight,
        fov,
        lerpRate: 7.5,
      };
    }

    default:
      return {
        active: false,
        orbitYaw: s.startYaw,
        pitch: 0.08,
        dist: 3.7,
        lookAtHeight: 1.45,
        fov: 60,
        lerpRate: 15,
      };
  }
}

/** 0..1 atmosphere eclipse blend factor for WorldAtmosphere. */
export function atmosphereIntensityForState(s: AtomicCinState | null): number {
  if (!s || s.phase === 'idle') return 0;
  const p = phaseProgress(s);
  switch (s.phase) {
    case 'transformation':
      return lerp(0.12, 0.62, smoothstep01(p));
    case 'charging':
      return lerp(0.62, 0.96, smoothstep01(p));
    case 'detonation':
    case 'domain':
      return 1.0;
    case 'reverting':
      return 1.0 - smoothstep01(p);
    default:
      return 0;
  }
}

/** Brief, non-blinding flash overlay alpha (0..0.92) during detonation onset. */
export function detonationFlashForState(s: AtomicCinState | null): number {
  if (!s) return 0;
  if (s.phase === 'charging' && s.phaseElapsed >= CHARGE_SILENCE_START) {
    // Subtle dark-violet pre-detonation vignette flicker right before 14s
    const t = (s.phaseElapsed - CHARGE_SILENCE_START) / (DUR_CHARGING - CHARGE_SILENCE_START);
    return t > 0.85 ? ((t - 0.85) / 0.15) * 0.25 : 0;
  }
  if (s.phase === 'detonation') {
    // Sharp peak at 0.0–0.12s, smooth non-blinding fade out by ~1.15s
    if (s.phaseElapsed < 0.08) {
      return lerp(0.25, 0.92, s.phaseElapsed / 0.08);
    }
    const decay = clamp01(1 - (s.phaseElapsed - 0.08) / 1.05);
    return decay * decay * 0.92;
  }
  return 0;
}

/** Temporary renderer exposure boost (+0..+0.6) during the detonation flash. */
export function exposureBoostForState(s: AtomicCinState | null): number {
  if (!s || s.phase !== 'detonation') return 0;
  const decay = clamp01(1 - s.phaseElapsed / 1.1);
  return decay * decay * 0.58;
}

/** Remaining seconds in the 30-second domain phase (0 outside domain). */
export function domainRemaining(s: AtomicCinState | null): number {
  if (!s || s.phase !== 'domain') return 0;
  return Math.max(0, DUR_DOMAIN - s.phaseElapsed);
}

/** True while normal movement, attacks, jumping, dodging, flight, and other cards must be locked. */
export function isCinematicLocked(s: AtomicCinState | null): boolean {
  if (!s) return false;
  return (
    s.phase === 'transformation' ||
    s.phase === 'charging' ||
    s.phase === 'detonation'
  );
}

/** True whenever the spell lifecycle is active (blocks duplicate activation). */
export function isAtomicLifecycleActive(s: AtomicCinState | null): boolean {
  return Boolean(s && s.phase !== 'idle');
}

/** True whenever the Shadow Sovereign outfit should remain mounted and rendered. */
export function isShadowAttireVisible(s: AtomicCinState | null): boolean {
  return Boolean(s && s.phase !== 'idle');
}

/** Builds a lightweight UI snapshot for App/HUD state updates. */
export function buildAtomicUiSnapshot(s: AtomicCinState | null): AtomicUiSnapshot {
  return {
    phase: s?.phase ?? 'idle',
    domainRemaining: domainRemaining(s),
    flash: detonationFlashForState(s),
    atmosphereIntensity: atmosphereIntensityForState(s),
    exposureBoost: exposureBoostForState(s),
  };
}
