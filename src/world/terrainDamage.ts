import {
  MAX_SHADER_CRATERS,
  sharedIgrisCraterGeomUniform,
  sharedIgrisCraterStateUniform,
} from '../vfx/atomicEnvState';

/**
 * Real Physical Terrain Damage & Environmental Scar System for Igris Wrath.
 *
 * - Carves persistent, walkable, collision-accurate 3D volcanic blast craters directly
 *   into world heightmaps (`photorealWorld.ts`, `terrain.ts`, `proceduralArena.ts`).
 * - Incinerates flora inside the crater core and scorches/tilts trees & grass across a
 *   wide radial wasteland (~80m–130m radius).
 * - Sustains molten crater fissures, crimson storm skies, and volcanic ash aftermath
 *   for 76 seconds (> 1 full minute) after every detonation.
 */

/** Full environmental storm & sky transformation lasts 76s (> 1 full minute: 62s full hold + 14s gradual clearing). */
export const IGRIS_ENV_AFTERMATH_HOLD_SEC = 62.0;
export const IGRIS_ENV_AFTERMATH_TOTAL_SEC = 76.0;

/** Molten magma veins inside carved craters burn bright for 65s before cooling to smoldering obsidian embers. */
export const IGRIS_CRATER_MOLTEN_HOLD_SEC = 65.0;
export const IGRIS_CRATER_MOLTEN_COOL_SEC = 90.0;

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
  /** True when direct crater blast vaporizes trees/grass/wildflowers completely. */
  obliterated: boolean;
  /** 0..1 ash/charcoal scorching intensity across surrounding wasteland. */
  scorchFactor: number;
  /** Outward radial unit vector away from nearest blast epicenter. */
  pushDirX: number;
  pushDirZ: number;
  /** Permanent outward trunk tilt in radians for shockwave-blasted trees. */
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

/** Syncs the top `MAX_SHADER_CRATERS` craters into shared zero-allocation WebGL uniforms. */
export function syncCraterShaderUniforms(): void {
  const count = activeCraters.length;
  // Prefer the newest craters so fresh impacts always appear immediately in shader slots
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
 * Carves a real 3D physical blast crater & radial scorched wasteland at world `(x, z)`.
 * Immediately increments `terrainDamageRevision` so clipmap meshes & flora update on the impact frame.
 */
export function carveIgrisTerrainCrater(
  x: number,
  z: number,
  charge01 = 1
): TerrainCraterRecord {
  const c = clamp(charge01, 0, 1);

  // If impacting very close (< 8m) to an existing crater, deepen/expand & refresh it in place
  for (let i = activeCraters.length - 1; i >= 0; i--) {
    const existing = activeCraters[i];
    if (Math.hypot(x - existing.x, z - existing.z) < 8.0) {
      existing.x = (existing.x + x) * 0.5;
      existing.z = (existing.z + z) * 0.5;
      existing.charge01 = Math.max(existing.charge01, c);
      existing.craterRadius = Math.min(38, Math.max(existing.craterRadius, 21 + c * 13) + 2.2);
      existing.scorchRadius = Math.min(145, Math.max(existing.scorchRadius, 82 + c * 52) + 8.0);
      existing.depth = Math.min(9.2, Math.max(existing.depth, 4.5 + c * 3.1) + 0.85);
      existing.rimHeight = Math.min(2.6, Math.max(existing.rimHeight, 1.1 + c * 0.95) + 0.2);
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
    craterRadius: 21.0 + c * 13.0, // 21m..34m physical bowl radius (42m..68m across!)
    scorchRadius: 82.0 + c * 52.0, // 82m..134m scorched wasteland radius!
    depth: 4.5 + c * 3.1, // 4.5m..7.6m deep sunken caldera (walkable slope!)
    rimHeight: 1.1 + c * 0.95, // 1.1m..2.05m uplifted fractured ejecta rim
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
 * from all carved Igris Wrath craters. Fast O(1) early-out when outside crater bounds.
 */
export function getTerrainDamageDisplacement(x: number, z: number): number {
  const len = activeCraters.length;
  if (len === 0) return 0;

  let totalDy = 0;
  for (let i = 0; i < len; i++) {
    const c = activeCraters[i];
    const outerLimit = c.craterRadius * 1.56;
    const dx = x - c.x;
    if (dx > outerLimit || dx < -outerLimit) continue;
    const dz = z - c.z;
    if (dz > outerLimit || dz < -outerLimit) continue;

    const distSq = dx * dx + dz * dz;
    if (distSq >= outerLimit * outerLimit) continue;

    const dist = Math.sqrt(distSq);
    const ang = Math.atan2(dz, dx);
    // Natural jagged angular crater contour so blast rims feel organically shattered, never circular cookie-cutters
    const jag =
      1.0 +
      0.085 * Math.sin(ang * 5.0 + c.seed) +
      0.055 * Math.cos(ang * 9.0 - c.seed * 1.7);
    const u = dist / (c.craterRadius * jag);

    let dy = 0;
    if (u < 1.0) {
      // Deep sunken caldera bowl with flat-ish molten floor & walkable walls
      const bowl = 1.0 - u * u;
      dy -= c.depth * bowl * (0.72 + 0.28 * bowl);

      // Radial tectonic fracture gullies etched along inner crater walls
      const gully = Math.pow(Math.max(0, Math.sin(ang * 7.0 + c.seed * 2.1)), 4.0);
      dy -= gully * c.depth * 0.12 * Math.sin(u * Math.PI);
    }

    // Uplifted volcanic ejecta berm encircling the crater rim (u in ~0.78..1.52)
    if (u > 0.74 && u < 1.54) {
      const rimOffset = (u - 1.06) / 0.29;
      const rimWave = 0.82 + 0.30 * Math.sin(ang * 6.0 - c.seed * 1.3);
      dy += c.rimHeight * Math.exp(-rimOffset * rimOffset * 2.1) * rimWave;
    }

    totalDy += dy;
  }

  return clamp(totalDy, -13.5, 4.2);
}

const _floraScratch: BlastFloraSample = {
  obliterated: false,
  scorchFactor: 0,
  pushDirX: 1,
  pushDirZ: 0,
  leanAngle: 0,
};

/**
 * Samples blast destruction & scorching at `(x, z)` for procedural trees, shrubs, grass, and wildflowers.
 * Reuses a module scratch struct by default for zero GC churn during streaming rebuilds.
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

    // Delicate grass/wildflowers vaporize across a wider blast zone than deep-rooted tree trunks
    const vaporizeR = isDelicateGroundCover ? c.craterRadius * 1.48 : c.craterRadius * 1.18;
    if (dist < vaporizeR) {
      out.obliterated = true;
      out.scorchFactor = 1;
      return out;
    }

    const scorch = 1.0 - smoothstep(c.craterRadius * 0.95, c.scorchRadius, dist);
    if (scorch > out.scorchFactor) {
      out.scorchFactor = scorch;
      if (dist > 0.01) {
        out.pushDirX = dx / dist;
        out.pushDirZ = dz / dist;
      }
      const treeShock = 1.0 - smoothstep(c.craterRadius * 1.15, c.craterRadius * 2.55, dist);
      out.leanAngle = Math.max(out.leanAngle, treeShock * (0.22 + c.charge01 * 0.2));
    }
  }

  return out;
}

export interface TerrainAftermathSummary {
  /** 0..1 sustained environmental storm / crimson sky intensity (lasts 76s > 1 min after impact). */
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
 * Advances crater thermal aging & computes the sustained (>= 1 minute) environmental storm intensity.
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

    // Sustained >= 1 minute environmental transformation:
    //  - 0..62s: rich crimson-obsidian volcanic storm holds strong (1.0 -> 0.88)
    //  - 62..76s: smooth 14s atmospheric clearing back to natural sky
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

