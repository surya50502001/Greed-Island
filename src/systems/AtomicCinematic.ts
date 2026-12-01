/**
 * AtomicCinematic.ts
 *
 * Explicit, deterministic, delta-time driven cinematic state machine for the
 * pure procedural Cid Kagenou-inspired Sword Sign & "I Am Atomic" release sequence
 * (no external dress-change assets).
 *
 * Timeline (total 39.2s):
 *   idle            — inactive
 *   transformation   0.0 → 3.4s   ( 3.4s) Draw Sword & Inscribe Floating Arcane Sign:
 *       1. drawStance      (0.00 → 0.70s) Instant blade draw & low-center hero stance
 *       2. swordSign       (0.70 → 2.65s) Carve glowing geometric rune seal with sword tip
 *       3. sealLock        (2.65 → 3.40s) Lock drawn sigil & point blade forward
 *   charging         3.4 → 5.2s   ( 1.8s) Seal snaps into blade tip + dark void compression (0.5s stillness)
 *   detonation       5.2 → 7.2s   ( 2.0s) Decisive release slash & high-contrast procedural explosion
 *   domain           7.2 → 37.2s  (30.0s) Playable Empowered Shadow Domain
 *   reverting       37.2 → 39.2s  ( 2.0s) Clean aura & eclipse fade -> idle
 */

export type AtomicPhase =
  | 'idle'
  | 'transformation'
  | 'charging'
  | 'detonation'
  | 'domain'
  | 'reverting';

export type TransformSubPhase = 'drawStance' | 'swordSign' | 'sealLock';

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
  phaseIndex: number; // 1..3 during sign choreography
  subProgress: number; // 0..1 within active sub-phase
  /** 0..1 normalized drawing completion of the floating blade sigil. */
  signProgress: number;
  partReveals: PartRevealMap;
}

export interface AtomicCinState {
  phase: AtomicPhase;
  /** Seconds elapsed inside the current phase. */
  phaseElapsed: number;
  /** Total seconds elapsed since activation. */
  totalElapsed: number;
  /** Initial camera yaw (radians) when activation began; orbit starts smoothly here. */
  startYaw: number;
  /** Facing yaw of the character (radians) so front/3-4 sword sign camera frames cleanly. */
  charYaw: number;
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

export const DUR_TRANSFORMATION = 1.0;
export const DUR_CHARGING = 0.9;
export const DUR_DETONATION = 2.0;
export const DUR_DOMAIN = 30.0;
export const DUR_REVERTING = 2.0;
export const CHARGE_SILENCE_START = 0.4;

export const TRANSFORM_SUBPHASE_WINDOWS: ReadonlyArray<{
  id: TransformSubPhase;
  index: number;
  label: string;
  start: number;
  end: number;
}> = [
  { id: 'drawStance', index: 1, label: 'DRAWING BLADE STANCE...', start: 0.0, end: 0.2 },
  { id: 'swordSign', index: 2, label: 'INSCRIBING ARCANE SIGN...', start: 0.2, end: 0.78 },
  { id: 'sealLock', index: 3, label: 'SEAL LOCKED · "...AM..."', start: 0.78, end: 1.0 },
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
  searingMult = 1,
  charYaw = startYaw + Math.PI
): AtomicCinState {
  return {
    phase: 'transformation',
    phaseElapsed: 0,
    totalElapsed: 0,
    startYaw,
    charYaw,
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
 * Computes current procedural Sword-Sign sub-stage and sigil progress (`0..1`).
 */
export function getTransformSubPhase(s: AtomicCinState | null): TransformSubPhaseInfo {
  if (!s || s.phase === 'idle') {
    return {
      subPhase: 'drawStance',
      phaseIndex: 0,
      subProgress: 0,
      signProgress: 0,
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
      subPhase: 'sealLock',
      phaseIndex: 3,
      subProgress: 1,
      signProgress: 1,
      partReveals: fullPartReveals(s.phase === 'detonation' ? 1 : 0.25),
    };
  }

  if (s.phase === 'reverting') {
    const rev = 1 - easeInOutCubic(phaseProgress(s));
    return {
      subPhase: 'sealLock',
      phaseIndex: 0,
      subProgress: rev,
      signProgress: rev,
      partReveals: fullPartReveals(0),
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
  const signProgress = window01(t, 0.2, 0.85);

  return {
    subPhase: active.id,
    phaseIndex: active.index,
    subProgress,
    signProgress,
    partReveals: fullPartReveals(0),
  };
}

export function sweepHeightForState(s: AtomicCinState): number {
  const t = s.phaseElapsed;
  switch (s.phase) {
    case 'transformation':
      return lerp(-0.04, 2.15, smoothstep01(t / DUR_TRANSFORMATION));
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
 * Smooth, hero-angled cinematic camera framing Cid's front 3/4 stance as he draws the
 * sword sign in mid-air, compresses energy onto the blade, and releases I Am Atomic.
 */
export function cinematicCamera(s: AtomicCinState): AtomicCameraSample {
  const p = phaseProgress(s);
  const frontThreeQuarter = s.charYaw - 0.38;
  const yawDelta = Math.atan2(
    Math.sin(frontThreeQuarter - s.startYaw),
    Math.cos(frontThreeQuarter - s.startYaw)
  );

  switch (s.phase) {
    case 'transformation': {
      const t = s.phaseElapsed;
      const orbitYaw = s.startYaw + easeInOutCubic(p) * yawDelta;

      let dist = 2.6;
      let lookAtHeight = 1.24;
      let pitch = 0.02;
      let fov = 49;

      if (t < 0.2) {
        const sub = smoothstep01(t / 0.2);
        dist = lerp(3.4, 2.45, sub);
        lookAtHeight = lerp(1.32, 1.22, sub);
        pitch = lerp(0.08, -0.02, sub);
        fov = lerp(58, 48, sub);
      } else {
        const sub = smoothstep01((t - 0.2) / (DUR_TRANSFORMATION - 0.2));
        dist = lerp(2.45, 2.85, sub);
        lookAtHeight = lerp(1.22, 1.26, sub);
        pitch = lerp(-0.02, 0.03, sub);
        fov = lerp(48, 52, sub);
      }

      return {
        active: true,
        orbitYaw,
        pitch,
        dist,
        lateralOffset: 0.14,
        lookAtHeight,
        fov,
        lerpRate: 7.2,
      };
    }

    case 'charging': {
      const pull = smoothstep01(p);
      return {
        active: true,
        orbitYaw: frontThreeQuarter + pull * 0.24,
        pitch: lerp(0.03, 0.12, pull),
        dist: lerp(2.85, 4.9, pull),
        lateralOffset: lerp(0.14, 0, pull),
        lookAtHeight: lerp(1.26, 1.28, pull),
        fov: lerp(52, 58, pull),
        lerpRate: 6.5,
      };
    }

    case 'detonation': {
      const chargeEndYaw = frontThreeQuarter + 0.24;
      if (p < 0.65) {
        const sub = easeOutCubic(p / 0.65);
        return {
          active: true,
          orbitYaw: chargeEndYaw + sub * 0.36,
          pitch: lerp(0.12, 0.28, sub),
          dist: lerp(4.9, 12.6, sub),
          lateralOffset: 0,
          lookAtHeight: lerp(1.28, 1.55, sub),
          fov: lerp(58, 69, sub),
          lerpRate: 7.5,
        };
      }
      const sub = smoothstep01((p - 0.65) / 0.35);
      return {
        active: true,
        orbitYaw: chargeEndYaw + 0.36,
        pitch: lerp(0.28, 0.16, sub),
        dist: lerp(12.6, 4.2, sub),
        lateralOffset: 0,
        lookAtHeight: lerp(1.55, 1.42, sub),
        fov: lerp(69, 60, sub),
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

/** 0..1 atmosphere shift factor for WorldAtmosphere; deepens cleanly for blade-seal contrast. */
export function atmosphereIntensityForState(s: AtomicCinState | null): number {
  if (!s || s.phase === 'idle') return 0;
  const p = phaseProgress(s);
  switch (s.phase) {
    case 'transformation':
      return lerp(0.24, 0.76, smoothstep01(p));
    case 'charging':
      return lerp(0.76, 0.99, smoothstep01(p));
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
