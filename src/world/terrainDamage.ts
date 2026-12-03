import {
  MAX_SHADER_CRATERS,
  sharedIgrisCraterGeomUniform,
  sharedIgrisCraterStateUniform,
} from '../vfx/atomicEnvState';

/**
 * Real Physical Terrain Damage & Environmental Scar System for Igris Wrath.
 *
 * - Carves colossal, walkable, collision-accurate 3D nuclear blast craters directly
 *   into world heightmaps (`photorealWorld.ts`, `terrain.ts`, `proceduralArena.ts`).
 * - Vaporizes flora inside the fireball core (`~42m–64m` radius) and snaps/tilts
 *   outer forest trunks radially away from ground zero across a massive wasteland
 *   (`185m–290m` radius = `370m–580m` across).
 * - Sustains glowing magma caldera veins, scorched ash earth, and apocalyptic fallout
 *   skies for 76 seconds (> 1 full minute) after detonation.
 */

/** Full environmental storm & sky transformation lasts 76s (> 1 full minute: 62s full hold + 14s gradual clearing). */
export const IGRIS_ENV_AFTERMATH_HOLD_SEC = 62.0;
export const IGRIS_ENV_AFTERMATH_TOTAL_SEC = 76.0;

/** Molten magma veins inside carved craters burn bright for 65s before cooling to smoldering obsidian embers. */
export const IGRIS_CRATER_MOLTEN_HOLD_SEC = 65.0;
export const IGRIS_CRATER_MOLTEN_COOL_SEC = 92.0;

export const MAX_TERRAIN_CRATERS = 8;

export interface TerrainCraterRecord {
  id: number;
  x: number;
  z: number;
  craterRadius: number;
  scorchRadius: number;
  depth: number;
  rimHeight: number;
  charge01: number;
  ageSec: number;
  seed: number;
}

export interface BlastFloraSample {
  /** True when fireball/mach-stem core vaporizes trees/grass/wildflowers completely. */
  obliterated: boolean;
  /** 0..1 ash/charcoal scorching intensity across the wide horizontal wasteland. */
  scorchFactor: number;
  /** Outward radial unit vector away from nearest blast hypocenter. */
  pushDirX: number;
  pushDirZ: number;
  /** Permanent radial shockwave blowdown lean in radians for surviving outer trees. */
  leanAngle: number;
}

const activeCraters: TerrainCraterRecord[] = [];
let nextCraterId = 1;
let terrainDamageRevision = 0;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Monotonic revision counter so streaming terrain clipmaps & instanced flora rebuild immediately on impact. */
export function getTerrainDamageRevision(): number {
  return terrainDamageRevision;
}

export function getActiveTerrainCraters(): ReadonlyArray<TerrainCraterRecord> {
  return activeCraters;
}

/** Syncs the newest `MAX_SHADER_CRATERS` craters into shared zero-allocation WebGL uniforms. */
export function syncCraterShaderUniforms(): void {
  const count = activeCraters.length;
  const startIdx = Math.max(0, count - MAX_SHADER_CRATERS);
  for (let slot = 0; slot < MAX_SHADER_CRATERS; slot++) {
    const srcIdx = startIdx + slot;
    const geom = sharedIgrisCraterGeomUniform.value[slot];
    const state = sharedIgrisCraterStateUniform.value[slot];
    if (srcIdx < count) {
      const c = activeCraters[srcIdx];
      const molten =
        c.ageSec <= IGRIS_CRATER_MOLTEN_HOLD_SEC
          ? 1.0 - (c.ageSec / IGRIS_CRATER_MOLTEN_HOLD_SEC) * 0.14
          : Math.max(
              0.16,
              0.86 *
                (1.0 -
                  smoothstep(
                    IGRIS_CRATER_MOLTEN_HOLD_SEC,
                    IGRIS_CRATER_MOLTEN_COOL_SEC,
                    c.ageSec
                  ))
            );
      const scorch =
        c.ageSec <= 95.0
          ? 1.0
          : Math.max(0.75, 1.0 - smoothstep(95.0, 240.0, c.ageSec) * 0.25);

      geom.set(c.x, c.z, c.craterRadius, c.scorchRadius);
      state.set(scorch, molten, c.depth, c.ageSec);
    } else {
      geom.set(0, 0, 0, 0);
      state.set(0, 0, 0, 0);
    }
  }
}

/**
 * Carves a colossal real 3D nuclear blast crater & wide horizontal scorched wasteland at `(x, z)`.
 * Immediately increments `terrainDamageRevision` so terrain clipmap meshes & flora update on impact.
 */
export function carveIgrisTerrainCrater(
  x: number,
  z: number,
  charge01 = 1
): TerrainCraterRecord {
  const c = clamp(charge01, 0, 1);

  // If impacting near an existing hypocenter (< 14m), deepen & widen that caldera in place
  for (let i = activeCraters.length - 1; i >= 0; i--) {
    const existing = activeCraters[i];
    if (Math.hypot(x - existing.x, z - existing.z) < 14.0) {
      existing.x = (existing.x + x) * 0.5;
      existing.z = (existing.z + z) * 0.5;
      existing.charge01 = Math.max(existing.charge01, c);
      existing.craterRadius = Math.min(56, Math.max(existing.craterRadius, 30 + c * 18) + 3.5);
      existing.scorchRadius = Math.min(340, Math.max(existing.scorchRadius, 185 + c * 105) + 14.0);
      existing.depth = Math.min(12.0, Math.max(existing.depth, 5.6 + c * 3.8) + 1.1);
      existing.rimHeight = Math.min(3.6, Math.max(existing.rimHeight, 1.5 + c * 1.25) + 0.3);
      existing.ageSec = 0;
      terrainDamageRevision++;
      syncCraterShaderUniforms();
      return existing;
    }
  }

  if (activeCraters.length >= MAX_TERRAIN_CRATERS) {
    activeCraters.shift();
  }

  const seed = ((nextCraterId * 1.6180339887) % 1) * Math.PI * 2;
  const record: TerrainCraterRecord = {
    id: nextCraterId++,
    x,
    z,
    craterRadius: 30.0 + c * 18.0, // 30m..48m radius (60m..96m wide nuclear caldera!)
    scorchRadius: 185.0 + c * 105.0, // 185m..290m radius (370m..580m wide thermal wasteland!)
    depth: 5.6 + c * 3.8, // 5.6m..9.4m deep sunken caldera (walkable slopes!)
    rimHeight: 1.5 + c * 1.25, // 1.5m..2.75m uplifted fractured ejecta rim
    charge01: c,
    ageSec: 0,
    seed,
  };

  activeCraters.push(record);
  terrainDamageRevision++;
  syncCraterShaderUniforms();
  return record;
}

/**
 * Evaluates cumulative vertical terrain height displacement `dy` (in meters) at world `(x, z)`
 * from all carved nuclear craters. Fast O(1) early-out when outside crater bounds.
 */
export function getTerrainDamageDisplacement(x: number, z: number): number {
  const len = activeCraters.length;
  if (len === 0) return 0;

  let totalDy = 0;
  for (let i = 0; i < len; i++) {
    const c = activeCraters[i];
    const outerLimit = c.craterRadius * 1.58;
    const dx = x - c.x;
    if (dx > outerLimit || dx < -outerLimit) continue;
    const dz = z - c.z;
    if (dz > outerLimit || dz < -outerLimit) continue;

    const distSq = dx * dx + dz * dz;
    if (distSq >= outerLimit * outerLimit) continue;

    const dist = Math.sqrt(distSq);
    const ang = Math.atan2(dz, dx);
    // Natural jagged asymmetric nuclear crater contour
    const jag =
      1.0 +
      0.095 * Math.sin(ang * 5.0 + c.seed) +
      0.06 * Math.cos(ang * 9.0 - c.seed * 1.7);
    const u = dist / (c.craterRadius * jag);

    let dy = 0;
    if (u < 1.0) {
      const bowl = 1.0 - u * u;
      dy -= c.depth * bowl * (0.70 + 0.30 * bowl);

      // Radial tectonic fracture gullies etched down crater slopes
      const gully = Math.pow(Math.max(0, Math.sin(ang * 7.0 + c.seed * 2.1)), 4.0);
      dy -= gully * c.depth * 0.13 * Math.sin(u * Math.PI);
    }

    // Uplifted volcanic ejecta berm encircling the crater rim
    if (u > 0.74 && u < 1.56) {
      const rimOffset = (u - 1.06) / 0.30;
      const rimWave = 0.80 + 0.32 * Math.sin(ang * 6.0 - c.seed * 1.3);
      dy += c.rimHeight * Math.exp(-rimOffset * rimOffset * 2.0) * rimWave;
    }

    totalDy += dy;
  }

  return clamp(totalDy, -15.5, 5.2);
}

const _floraScratch: BlastFloraSample = {
  obliterated: false,
  scorchFactor: 0,
  pushDirX: 1,
  pushDirZ: 0,
  leanAngle: 0,
};

/**
 * Samples nuclear blast destruction, scorching, and radial Tunguska-style tree blowdown at `(x, z)`.
 */
export function sampleTerrainBlastFlora(
  x: number,
  z: number,
  isDelicateGroundCover = false,
  out: BlastFloraSample = _floraScratch
): BlastFloraSample {
  out.obliterated = false;
  out.scorchFactor = 0;
  out.pushDirX = 1;
  out.pushDirZ = 0;
  out.leanAngle = 0;

  const len = activeCraters.length;
  if (len === 0) return out;

  for (let i = 0; i < len; i++) {
    const c = activeCraters[i];
    const dx = x - c.x;
    const dz = z - c.z;
    if (Math.abs(dx) > c.scorchRadius || Math.abs(dz) > c.scorchRadius) continue;

    const dist = Math.hypot(dx, dz);
    if (dist >= c.scorchRadius) continue;

    // Ground-zero thermal fireball vaporizes trees out to ~1.35 * craterRadius (40..65m),
    // and incinerates delicate meadow grass/wildflowers out to ~0.48 * scorchRadius (90..140m).
    const vaporizeR = isDelicateGroundCover
      ? Math.max(c.craterRadius * 1.7, c.scorchRadius * 0.45)
      : c.craterRadius * 1.35;
    if (dist < vaporizeR) {
      out.obliterated = true;
      out.scorchFactor = 1;
      return out;
    }

    const scorch = 1.0 - smoothstep(c.craterRadius * 1.05, c.scorchRadius, dist);
    if (scorch > out.scorchFactor) {
      out.scorchFactor = scorch;
      if (dist > 0.01) {
        out.pushDirX = dx / dist;
        out.pushDirZ = dz / dist;
      }
      // Strong radial shockwave blowdown leaning outer surviving trees away from hypocenter (up to ~48 deg)
      const treeShock = 1.0 - smoothstep(c.craterRadius * 1.35, c.scorchRadius * 0.85, dist);
      out.leanAngle = Math.max(out.leanAngle, treeShock * (0.48 + c.charge01 * 0.36));
    }
  }

  return out;
}

export interface TerrainAftermathSummary {
  /** 0..1 sustained environmental storm / nuclear fallout sky intensity (lasts 76s > 1 min after impact). */
  aftermathEnvIntensity: number;
  /** 0..1 hottest active crater magma intensity. */
  maxMoltenHeat: number;
  /** Age in seconds of the freshest active crater (-1 if none). */
  freshestCraterAgeSec: number;
}

const _aftermathScratch: TerrainAftermathSummary = {
  aftermathEnvIntensity: 0,
  maxMoltenHeat: 0,
  freshestCraterAgeSec: -1,
};

/**
 * Advances crater thermal cooling & computes the sustained (>= 1 minute) environmental storm intensity.
 */
export function tickTerrainDamage(dt: number): TerrainAftermathSummary {
  const len = activeCraters.length;
  if (len === 0) {
    _aftermathScratch.aftermathEnvIntensity = 0;
    _aftermathScratch.maxMoltenHeat = 0;
    _aftermathScratch.freshestCraterAgeSec = -1;
    return _aftermathScratch;
  }

  let maxEnv = 0;
  let maxMolten = 0;
  let minAge = Infinity;

  for (let i = 0; i < len; i++) {
    const c = activeCraters[i];
    c.ageSec += dt;
    if (c.ageSec < minAge) minAge = c.ageSec;

    if (c.ageSec < IGRIS_ENV_AFTERMATH_TOTAL_SEC) {
      const envVal =
        c.ageSec <= IGRIS_ENV_AFTERMATH_HOLD_SEC
          ? 1.0 - (c.ageSec / IGRIS_ENV_AFTERMATH_HOLD_SEC) * 0.12
          : 0.88 *
            (1.0 -
              smoothstep(
                IGRIS_ENV_AFTERMATH_HOLD_SEC,
                IGRIS_ENV_AFTERMATH_TOTAL_SEC,
                c.ageSec
              ));
      if (envVal > maxEnv) maxEnv = envVal;
    }

    const moltenVal =
      c.ageSec <= IGRIS_CRATER_MOLTEN_HOLD_SEC
        ? 1.0 - (c.ageSec / IGRIS_CRATER_MOLTEN_HOLD_SEC) * 0.14
        : Math.max(
            0.16,
            0.86 *
              (1.0 -
                smoothstep(
                  IGRIS_CRATER_MOLTEN_HOLD_SEC,
                  IGRIS_CRATER_MOLTEN_COOL_SEC,
                  c.ageSec
                ))
          );
    if (moltenVal > maxMolten) maxMolten = moltenVal;
  }

  syncCraterShaderUniforms();

  _aftermathScratch.aftermathEnvIntensity = maxEnv;
  _aftermathScratch.maxMoltenHeat = maxMolten;
  _aftermathScratch.freshestCraterAgeSec = minAge === Infinity ? -1 : minAge;
  return _aftermathScratch;
}

/** Clears all craters (used in unit tests or world resets). */
export function resetTerrainDamage(): void {
  if (activeCraters.length > 0) {
    activeCraters.length = 0;
    terrainDamageRevision++;
  } else {
    terrainDamageRevision = 0;
  }
  syncCraterShaderUniforms();
}
