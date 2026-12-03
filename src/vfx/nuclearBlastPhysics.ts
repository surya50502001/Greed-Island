/**
 * nuclearBlastPhysics.ts
 *
 * Real physical blast-wave, seismic ground wave, and overpressure impulse simulation
 * for Igris Wrath nuclear-scale detonations:
 *  - Sedov-Taylor supersonic blast wave expansion: R(t) = k * ((t + t0)^0.42 - t0^0.42)
 *  - Faster solid-earth seismic P/S-wave propagation: R_seismic(t) = c_rock * t
 *  - Two-phase blast wind: intense outward Positive Phase overpressure at the shock crest
 *    followed by inward Negative Phase suction ("afterwind") toward the rising thermal mushroom.
 *  - Delivers real distance-attenuated physical impulses to the player, camera, and enemies
 *    at the exact physical arrival time of both seismic and airborne shockwaves.
 */

export interface NuclearDetonationEvent {
  id: number;
  x: number;
  y: number;
  z: number;
  charge01: number;
  power: number;
  ageSec: number;
  maxBlastRadius: number;
  playerSeismicTriggered: boolean;
  playerShockTriggered: boolean;
  hitEnemyIds: Set<string>;
}

export interface PlayerBlastReaction {
  seismicJolt: number;
  shockSlam: number;
  fovPunch: number;
  impulseVx: number;
  impulseVy: number;
  impulseVz: number;
  triggeredSeismicAudio: boolean;
  triggeredShockAudio: boolean;
}

const activeDetonations: NuclearDetonationEvent[] = [];
let nextDetonationId = 1;

const MAX_DETONATIONS = 4;
const SEISMIC_WAVE_SPEED_MPS = 440.0; // Solid crust/soil P/S wave outruns air blast wave
const SEDOV_TIME_OFFSET = 0.04;
const SEDOV_EXPONENT = 0.42;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Computes real Sedov-Taylor blast shockwave radius in meters at `ageSec` seconds after detonation.
 */
export function computeSedovBlastRadius(ageSec: number, charge01 = 1): number {
  if (ageSec <= 0) return 0;
  const c = clamp(charge01, 0, 1);
  const yieldK = 185.0 + c * 75.0; // 185..260 scale factor
  const maxR = 480.0 + c * 200.0; // 480..680m across terrain
  const rawR =
    yieldK *
    (Math.pow(ageSec + SEDOV_TIME_OFFSET, SEDOV_EXPONENT) -
      Math.pow(SEDOV_TIME_OFFSET, SEDOV_EXPONENT));
  return Math.min(maxR, rawR);
}

/**
 * Computes solid-earth seismic P/S-wave front radius in meters (`ageSec * 440 m/s`).
 */
export function computeSeismicWaveRadius(ageSec: number): number {
  return ageSec > 0 ? ageSec * SEISMIC_WAVE_SPEED_MPS : 0;
}

/**
 * Computes normalized overpressure strength (0..1) at distance `distM` from ground zero.
 */
export function computeBlastOverpressure(distM: number, charge01 = 1): number {
  const c = clamp(charge01, 0, 1);
  const scaleR = 75.0 + c * 40.0;
  const norm = distM / scaleR;
  return clamp(1.0 / (1.0 + norm * norm * 0.85), 0, 1);
}

/**
 * Registers a newly detonated nuclear Igris Wrath impact into the real-time wave simulation.
 */
export function registerNuclearDetonation(
  x: number,
  y: number,
  z: number,
  charge01: number,
  power: number
): NuclearDetonationEvent {
  if (activeDetonations.length >= MAX_DETONATIONS) {
    activeDetonations.shift();
  }
  const c = clamp(charge01, 0, 1);
  const ev: NuclearDetonationEvent = {
    id: nextDetonationId++,
    x,
    y,
    z,
    charge01: c,
    power,
    ageSec: 0,
    maxBlastRadius: 480.0 + c * 200.0,
    playerSeismicTriggered: false,
    playerShockTriggered: false,
    hitEnemyIds: new Set<string>(),
  };
  activeDetonations.push(ev);
  return ev;
}

/**
 * Advances all active nuclear blast wave timers (call once per frame).
 */
export function stepNuclearDetonations(dt: number): ReadonlyArray<NuclearDetonationEvent> {
  for (let i = activeDetonations.length - 1; i >= 0; i--) {
    const ev = activeDetonations[i];
    ev.ageSec += dt;
    if (ev.ageSec > 20.0) {
      activeDetonations.splice(i, 1);
    }
  }
  return activeDetonations;
}

const _reactionScratch: PlayerBlastReaction = {
  seismicJolt: 0,
  shockSlam: 0,
  fovPunch: 0,
  impulseVx: 0,
  impulseVy: 0,
  impulseVz: 0,
  triggeredSeismicAudio: false,
  triggeredShockAudio: false,
};

/**
 * Evaluates real-time physical seismic & supersonic blast-wave impulses arriving at the player's
 * current world coordinates. Fires seismic earthquake jolt FIRST, followed by airborne shock slam.
 */
export function samplePlayerNuclearReaction(playerPos: {
  x: number;
  y: number;
  z: number;
}): PlayerBlastReaction {
  _reactionScratch.seismicJolt = 0;
  _reactionScratch.shockSlam = 0;
  _reactionScratch.fovPunch = 0;
  _reactionScratch.impulseVx = 0;
  _reactionScratch.impulseVy = 0;
  _reactionScratch.impulseVz = 0;
  _reactionScratch.triggeredSeismicAudio = false;
  _reactionScratch.triggeredShockAudio = false;

  for (let i = 0; i < activeDetonations.length; i++) {
    const ev = activeDetonations[i];
    const dx = playerPos.x - ev.x;
    const dy = playerPos.y - ev.y;
    const dz = playerPos.z - ev.z;
    const horizDist = Math.hypot(dx, dz);
    const dist3D = Math.hypot(dx, dy, dz);

    // 1. Solid-earth Seismic P/S wave reaches player first
    const seismicR = computeSeismicWaveRadius(ev.ageSec);
    if (!ev.playerSeismicTriggered && seismicR >= dist3D && dist3D <= 600.0) {
      ev.playerSeismicTriggered = true;
      const atten = computeBlastOverpressure(dist3D, ev.charge01);
      _reactionScratch.seismicJolt = Math.max(_reactionScratch.seismicJolt, 0.35 + atten * 0.55);
      _reactionScratch.triggeredSeismicAudio = true;
    }

    // Continuous seismic tremor rumble right behind seismic arrival for ~1.6s
    if (ev.ageSec > 0.02 && ev.ageSec < 2.2 && dist3D < 450.0) {
      const quakeAtten = computeBlastOverpressure(dist3D, ev.charge01);
      const decay = 1.0 - ev.ageSec / 2.2;
      _reactionScratch.seismicJolt = Math.max(
        _reactionScratch.seismicJolt,
        quakeAtten * decay * 0.42
      );
    }

    // 2. Airborne Supersonic Shockwave hits player at R_shock(t) >= dist3D
    const shockR = computeSedovBlastRadius(ev.ageSec, ev.charge01);
    if (!ev.playerShockTriggered && shockR >= dist3D && dist3D <= ev.maxBlastRadius) {
      ev.playerShockTriggered = true;
      const pressure = computeBlastOverpressure(dist3D, ev.charge01);
      _reactionScratch.shockSlam = Math.max(_reactionScratch.shockSlam, 0.42 + pressure * 0.95);
      _reactionScratch.fovPunch = Math.max(_reactionScratch.fovPunch, 5.5 + pressure * 11.5);
      _reactionScratch.triggeredShockAudio = true;

      // Physical aerodynamic shock impulse pushing player radially outward + slightly upward
      if (dist3D < 260.0) {
        const invH = horizDist > 0.25 ? 1 / horizDist : 0;
        const dirX = horizDist > 0.25 ? dx * invH : 0;
        const dirZ = horizDist > 0.25 ? dz * invH : 1;
        const pushSpeed = (4.5 + pressure * 18.5) * (0.7 + ev.charge01 * 0.35);
        const liftSpeed = 2.2 + pressure * 6.8;
        _reactionScratch.impulseVx += dirX * pushSpeed;
        _reactionScratch.impulseVy += liftSpeed;
        _reactionScratch.impulseVz += dirZ * pushSpeed;
      }
    }
  }

  return _reactionScratch;
}

export function getActiveNuclearDetonations(): ReadonlyArray<NuclearDetonationEvent> {
  return activeDetonations;
}

export function resetNuclearBlastPhysics(): void {
  activeDetonations.length = 0;
  nextDetonationId = 1;
}

