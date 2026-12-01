/**
 * AtomicCinematic.ts
 *
 * Explicit, deterministic, delta-time driven cinematic state machine for the
 * "I Am Atomic" Shadow Sovereign ultimate sequence (Option B).
 *
 * Timeline (total 49.5s):
 *   idle            — inactive
 *   transformation   0.0 → 10.5s  (10.5s) Choreographed 9-phase transformation:
 *       1. leftLeg         (0.00 → 1.15s) Left foot energy gather & boot assembly
 *       2. rightLeg        (1.15 → 2.30s) Right foot sync & lower-leg contour
 *       3. thighsWaist     (2.30 → 3.55s) Pants thighs + belt/waist clasp assembly
 *       4. torso           (3.55 → 5.05s) Inner tunic -> outer upper-body coat
 *       5. arms            (5.05 → 6.35s) Sleeves shoulder->wrist + gloves
 *       6. collarShoulders (6.35 → 7.50s) High collar + symmetrical shoulders + gold trim
 *       7. head            (7.50 → 8.45s) Head energy frame preserving face/hair identity
 *       8. hoodCloak       (8.45 → 9.55s) Hood + shoulder-down flowing 3D cloak
 *       9. finalReveal     (9.55 → 10.50s) Energy contraction + 1 controlled purple pulse
 *   charging        10.5 → 14.5s  ( 4.0s) Restrained charging (character stays visible, 0.5s silence before boom)
 *   detonation      14.5 → 16.5s  ( 2.0s) Controlled 3D detonation without screen white-out
 *   domain          16.5 → 46.5s  (30.0s) Playable Shadow Sovereign Domain
 *   reverting       46.5 → 49.5s  ( 3.0s) Reverse outfit & domain fade -> idle
 */

export type AtomicPhase =
  | 'idle'
  | 'transformation'
  | 'charging'
  | 'detonation'
  | 'domain'
  | 'reverting';

export type TransformSubPhase =
  | 'leftLeg'
  | 'rightLeg'
  | 'thighsWaist'
  | 'torso'
  | 'arms'
  | 'collarShoulders'
  | 'head'
  | 'hoodCloak'
  | 'finalReveal';

export interface PartRevealMap {
  leftBoot: number;
  rightBoot: number;
  pants: number;
  belt: number;
  innerTunic: number;
  longcoat: number;
  sleeves: number;
  gloves: number;
  collarShoulders: number;
  headEnergy: number;
  hood: number;
  cloak: number;
  auraPulse: number;
}

export interface TransformSubPhaseInfo {
  subPhase: TransformSubPhase;
  phaseIndex: number; // 1..9
  subProgress: number; // 0..1 within active sub-phase
  partReveals: PartRevealMap;
}

export interface AtomicCinState {
  phase: AtomicPhase;
  /** Seconds elapsed inside the current phase. */
  phaseElapsed: number;
  /** Total seconds elapsed since activation. */
  totalElapsed: number;
  /** Initial camera yaw (radians) when activation began; orbit is anchored here. */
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
  /** Lateral framing offset relative to camera right vector (meters). */
  lateralOffset: number;
  /** Target look-at height above character feet (meters). */
  lookAtHeight: number;
  /** Target vertical FOV (degrees). */
  fov: number;
  /** Smooth lerp responsiveness for camera position. */
  lerpRate: number;
}

export interface AtomicUiSnapshot {
  phase: AtomicPhase;
  transformSubPhase: TransformSubPhase | null;
  transformPhaseIndex: number; // 0..9
  domainRemaining: number;
  flash: number;
  atmosphereIntensity: number;
  exposureBoost: number;
}

export const DUR_TRANSFORMATION = 10.5;
export const DUR_CHARGING = 4.0;
export const DUR_DETONATION = 2.0;
export const DUR_DOMAIN = 30.0;
export const DUR_REVERTING = 3.0;
export const CHARGE_SILENCE_START = 3.5;

export const TRANSFORM_SUBPHASE_WINDOWS: ReadonlyArray<{
  id: TransformSubPhase;
  index: number;
  label: string;
  start: number;
  end: number;
}> = [
  { id: 'leftLeg', index: 1, label: 'PHASE 1 · LEFT BOOT', start: 0.0, end: 1.15 },
  { id: 'rightLeg', index: 2, label: 'PHASE 2 · RIGHT BOOT', start: 1.15, end: 2.3 },
  { id: 'thighsWaist', index: 3, label: 'PHASE 3 · LEGS & WAIST', start: 2.3, end: 3.55 },
  { id: 'torso', index: 4, label: 'PHASE 4 · INNER & COAT', start: 3.55, end: 5.05 },
  { id: 'arms', index: 5, label: 'PHASE 5 · SLEEVES & GLOVES', start: 5.05, end: 6.35 },
  { id: 'collarShoulders', index: 6, label: 'PHASE 6 · COLLAR & MANTLE', start: 6.35, end: 7.5 },
  { id: 'head', index: 7, label: 'PHASE 7 · AWAKENED FOCUS', start: 7.5, end: 8.45 },
  { id: 'hoodCloak', index: 8, label: 'PHASE 8 · HOOD & CLOAK', start: 8.45, end: 9.55 },
  { id: 'finalReveal', index: 9, label: 'PHASE 9 · SHADOW SOVEREIGN', start: 9.55, end: 10.5 },
];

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

function window01(t: number, start: number, end: number): number {
  if (t <= start) return 0;
  if (t >= end) return 1;
  return smoothstep01((t - start) / Math.max(0.001, end - start));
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
 * Advances the state machine by `dt` seconds (frame-rate independent).
 * Mutates `s` in-place to avoid per-frame allocations.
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

/** 0–1 clamped progress within the active phase. */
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

/** Full-revealed PartRevealMap helper (for charging/detonation/domain). */
function fullPartReveals(auraPulse = 0): PartRevealMap {
  return {
    leftBoot: 1,
    rightBoot: 1,
    pants: 1,
    belt: 1,
    innerTunic: 1,
    longcoat: 1,
    sleeves: 1,
    gloves: 1,
    collarShoulders: 1,
    headEnergy: 0,
    hood: 1,
    cloak: 1,
    auraPulse,
  };
}

/**
 * Computes exact 9-phase sub-stage and per-garment materialization amounts (0..1).
 * Handles transformation forward progression AND reverting reverse disassembly.
 */
export function getTransformSubPhase(s: AtomicCinState | null): TransformSubPhaseInfo {
  if (!s || s.phase === 'idle') {
    return {
      subPhase: 'leftLeg',
      phaseIndex: 0,
      subProgress: 0,
      partReveals: {
        leftBoot: 0,
        rightBoot: 0,
        pants: 0,
        belt: 0,
        innerTunic: 0,
        longcoat: 0,
        sleeves: 0,
        gloves: 0,
        collarShoulders: 0,
        headEnergy: 0,
        hood: 0,
        cloak: 0,
        auraPulse: 0,
      },
    };
  }

  if (s.phase === 'charging' || s.phase === 'detonation' || s.phase === 'domain') {
    return {
      subPhase: 'finalReveal',
      phaseIndex: 9,
      subProgress: 1,
      partReveals: fullPartReveals(s.phase === 'detonation' ? 1 : 0.25),
    };
  }

  if (s.phase === 'reverting') {
    const rev = 1 - easeInOutCubic(phaseProgress(s));
    const revTime = rev * DUR_TRANSFORMATION;
    return {
      subPhase: 'finalReveal',
      phaseIndex: 0,
      subProgress: rev,
      partReveals: {
        leftBoot: window01(revTime, 0.0, 1.8),
        rightBoot: window01(revTime, 0.0, 1.8),
        pants: window01(revTime, 1.5, 3.6),
        belt: window01(revTime, 2.2, 3.9),
        innerTunic: window01(revTime, 3.2, 5.2),
        longcoat: window01(revTime, 3.8, 5.6),
        sleeves: window01(revTime, 4.8, 6.6),
        gloves: window01(revTime, 5.2, 6.8),
        collarShoulders: window01(revTime, 6.0, 7.6),
        headEnergy: 0,
        hood: window01(revTime, 7.5, 9.2),
        cloak: window01(revTime, 7.5, 9.2),
        auraPulse: 0,
      },
    };
  }

  const t = Math.max(0, Math.min(DUR_TRANSFORMATION, s.phaseElapsed));
  let active = TRANSFORM_SUBPHASE_WINDOWS[TRANSFORM_SUBPHASE_WINDOWS.length - 1];
  for (const w of TRANSFORM_SUBPHASE_WINDOWS) {
    if (t < w.end) {
      active = w;
      break;
    }
  }
  const subProgress = clamp01((t - active.start) / Math.max(0.001, active.end - active.start));

  // Progressive assembly matching every phase 1..9
  const leftBoot = window01(t, 0.1, 1.15);
  const rightBoot = window01(t, 1.2, 2.3);
  const pants = window01(t, 2.3, 3.25);
  const belt = window01(t, 2.95, 3.55);
  const innerTunic = window01(t, 3.55, 4.25);
  const longcoat = window01(t, 4.15, 5.05);
  const sleeves = window01(t, 5.05, 5.9);
  const gloves = window01(t, 5.75, 6.35);
  const collarShoulders = window01(t, 6.35, 7.5);
  // Phase 7: soft energy highlight framing head without obscuring eyes/face
  const headEnergy =
    t >= 7.5 && t <= 8.65 ? Math.sin(clamp01((t - 7.5) / 1.15) * Math.PI) : 0;
  const hood = window01(t, 8.45, 9.25);
  const cloak = window01(t, 8.65, 9.55);
  // Phase 9: single controlled purple contraction pulse (9.55 -> 10.5s)
  const auraPulse =
    t >= 9.55 ? Math.sin(clamp01((t - 9.55) / 0.95) * Math.PI) : 0;

  return {
    subPhase: active.id,
    phaseIndex: active.index,
    subProgress,
    partReveals: {
      leftBoot,
      rightBoot,
      pants,
      belt,
      innerTunic,
      longcoat,
      sleeves,
      gloves,
      collarShoulders,
      headEnergy,
      hood,
      cloak,
      auraPulse,
    },
  };
}

/**
 * Character-local sweep height in meters (0 = soles, ~2.2 = crown).
 * Used for edge contour progression and fallback base-clothing reveal.
 */
export function sweepHeightForState(s: AtomicCinState): number {
  const t = s.phaseElapsed;
  switch (s.phase) {
    case 'transformation': {
      // Follows 9 phases bottom-to-top smoothly without hiding head
      return lerp(-0.04, 2.15, smoothstep01(t / 9.55));
    }
    case 'charging':
    case 'detonation':
    case 'domain':
      return 2.25;
    case 'reverting':
      return lerp(2.15, -0.06, easeInOutCubic(phaseProgress(s)));
    default:
      return -0.06;
  }
}

export function isInChargeSilenceWindow(s: AtomicCinState): boolean {
  return s.phase === 'charging' && s.phaseElapsed >= CHARGE_SILENCE_START;
}

/**
 * Smooth, readable, deterministic cinematic camera motion.
 * Keeps character in clear view throughout all 9 transformation phases,
 * charging (character remains visible), and controlled detonation reveal.
 */
export function cinematicCamera(s: AtomicCinState): AtomicCameraSample {
  const p = phaseProgress(s);

  switch (s.phase) {
    case 'transformation': {
      const t = s.phaseElapsed;
      // Smooth continuous orbit rather than jarring cuts: ~300° cohesive sweep resolving onto heroic front-3/4 angle
      const orbitYaw = s.startYaw + easeInOutCubic(p) * (Math.PI * 1.85);

      let dist = 2.4;
      let lookAtHeight = 1.05;
      let pitch = 0.04;
      let lateralOffset = 0;
      let fov = 50;

      if (t < 2.3) {
        // Phases 1–2 (left & right boots): low-angle 3/4 view panning slightly from left boot to both feet
        const sub = smoothstep01(t / 2.3);
        dist = lerp(1.75, 1.95, sub);
        lookAtHeight = lerp(0.28, 0.38, sub);
        pitch = lerp(-0.08, -0.03, sub);
        lateralOffset = lerp(-0.12, 0.06, sub);
        fov = 46;
      } else if (t < 6.35) {
        // Phases 3–5 (pants/waist -> inner/coat -> arms/gloves): rise smoothly around mid/full upper silhouette
        const sub = smoothstep01((t - 2.3) / 4.05);
        dist = lerp(1.95, 2.55, sub);
        lookAtHeight = lerp(0.45, 1.24, sub);
        pitch = lerp(-0.02, 0.06, sub);
        lateralOffset = 0;
        fov = lerp(46, 52, sub);
      } else if (t < 8.45) {
        // Phases 6–7 (collar/shoulders -> head/face focus): readable upper-chest & face framing
        const sub = smoothstep01((t - 6.35) / 2.1);
        dist = lerp(2.35, 1.95, sub);
        lookAtHeight = lerp(1.32, 1.54, sub);
        pitch = lerp(0.05, 0.02, sub);
        fov = lerp(50, 47, sub);
      } else {
        // Phases 8–9 (hood/cloak -> final reveal): pull smoothly back to show full outfit & cape silhouette
        const sub = smoothstep01((t - 8.45) / 2.05);
        dist = lerp(1.95, 3.25, sub);
        lookAtHeight = lerp(1.52, 1.15, sub);
        pitch = lerp(0.02, 0.1, sub);
        fov = lerp(47, 56, sub);
      }

      return {
        active: true,
        orbitYaw,
        pitch,
        dist,
        lateralOffset,
        lookAtHeight,
        fov,
        lerpRate: 7.0,
      };
    }

    case 'charging': {
      // Pull back smoothly so character & surrounding charging energy both stay crisp and readable
      const baseYaw = s.startYaw + Math.PI * 1.85;
      const pull = smoothstep01(p);
      return {
        active: true,
        orbitYaw: baseYaw + pull * 0.35,
        pitch: lerp(0.1, 0.2, pull),
        dist: lerp(3.25, 6.2, pull),
        lateralOffset: 0,
        lookAtHeight: lerp(1.15, 1.25, pull),
        fov: lerp(56, 60, pull),
        lerpRate: 6.0,
      };
    }

    case 'detonation': {
      const baseYaw = s.startYaw + Math.PI * 1.85 + 0.35;
      if (p < 0.65) {
        const sub = easeOutCubic(p / 0.65);
        return {
          active: true,
          orbitYaw: baseYaw + sub * 0.42,
          pitch: lerp(0.18, 0.34, sub),
          dist: lerp(6.2, 13.8, sub),
          lateralOffset: 0,
          lookAtHeight: lerp(1.25, 1.65, sub),
          fov: lerp(60, 70, sub),
          lerpRate: 7.0,
        };
      }
      const sub = smoothstep01((p - 0.65) / 0.35);
      return {
        active: true,
        orbitYaw: baseYaw + 0.42,
        pitch: lerp(0.34, 0.16, sub),
        dist: lerp(13.8, 4.2, sub),
        lateralOffset: 0,
        lookAtHeight: lerp(1.65, 1.42, sub),
        fov: lerp(70, 60, sub),
        lerpRate: 7.5,
      };
    }

    default:
      return {
        active: false,
        orbitYaw: s.startYaw,
        pitch: 0.08,
        dist: 3.7,
        lateralOffset: 0.58,
        lookAtHeight: 1.45,
        fov: 60,
        lerpRate: 15,
      };
  }
}

/** 0..1 atmosphere shift factor for WorldAtmosphere. Preserves readability during transformation. */
export function atmosphereIntensityForState(s: AtomicCinState | null): number {
  if (!s || s.phase === 'idle') return 0;
  const p = phaseProgress(s);
  switch (s.phase) {
    case 'transformation':
      // Gentle dusk shift (0.08 -> 0.48) so character anatomy & dark cloth never become black silhouette
      return lerp(0.08, 0.48, smoothstep01(p));
    case 'charging':
      return lerp(0.48, 0.88, smoothstep01(p));
    case 'detonation':
    case 'domain':
      return 1.0;
    case 'reverting':
      return 1.0 - smoothstep01(p);
    default:
      return 0;
  }
}

/** No full-screen white blinding flash during Stage 1/Stage 2; returns 0 (screen overlays removed). */
export function detonationFlashForState(_s: AtomicCinState | null): number {
  return 0;
}

/** Keep WebGL toneMappingExposure stable to avoid washed-out white frames. */
export function exposureBoostForState(_s: AtomicCinState | null): number {
  return 0;
}

export function domainRemaining(s: AtomicCinState | null): number {
  if (!s || s.phase !== 'domain') return 0;
  return Math.max(0, DUR_DOMAIN - s.phaseElapsed);
}

export function isCinematicLocked(s: AtomicCinState | null): boolean {
  if (!s) return false;
  return (
    s.phase === 'transformation' ||
    s.phase === 'charging' ||
    s.phase === 'detonation'
  );
}

export function isAtomicLifecycleActive(s: AtomicCinState | null): boolean {
  return Boolean(s && s.phase !== 'idle');
}

export function isShadowAttireVisible(s: AtomicCinState | null): boolean {
  return Boolean(s && s.phase !== 'idle');
}

export function buildAtomicUiSnapshot(s: AtomicCinState | null): AtomicUiSnapshot {
  const sub = s?.phase === 'transformation' ? getTransformSubPhase(s) : null;
  return {
    phase: s?.phase ?? 'idle',
    transformSubPhase: sub?.subPhase ?? null,
    transformPhaseIndex: sub?.phaseIndex ?? 0,
    domainRemaining: domainRemaining(s),
    flash: 0,
    atmosphereIntensity: atmosphereIntensityForState(s),
    exposureBoost: 0,
  };
}
