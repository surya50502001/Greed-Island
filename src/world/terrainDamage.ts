import {
  MAX_SHADER_CRATERS,
  sharedIgrisCraterGeomUniform,
  sharedIgrisCraterStateUniform,
} from '../vfx/atomicEnvState';

/**
 * Real Physical Terrain Damage & Geological Crater System for Igris Wrath.
 *
 * - Carves sharp, terraced, multi-tiered volcanic blast craters with uplifted jagged rims
 *   and radiating tectonic canyon fissures into world heightmaps (never a soft sagging bowl).
 * - Vaporizes flora inside the caldera core, strips canopies off outer ring trees into
 *   snapped charred trunks, and tilts/chars surviving forest further out across 170m–260m radius.
 * - Sustains molten lava fissures, scorched earth, and apocalyptic skies for 76s (> 1 minute).
 */

export const IGRIS_ENV_AFTERMATH_HOLD_SEC = 62.0;
export const IGRIS_ENV_AFTERMATH_TOTAL_SEC = 76.0;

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
  /** True when the inner caldera blast vaporizes trees/grass completely. */
  obliterated: boolean;
  /** True when the inner blast wave strips branches/leaves off, leaving a snapped charred trunk. */
  crownStripped: boolean;
  /** 0..1 ash/charcoal scorching intensity across the surrounding wasteland. */
  scorchFactor: number;
  /** Outward radial unit vector away from nearest blast hypocenter. */
  pushDirX: number;
  pushDirZ: number;
  /** Permanent radial shockwave blowdown lean in radians. */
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

export function getTerrainDamageRevision(): number {
  return terrainDamageRevision;
}

export function bumpTerrainDamageRevision(): void {
  terrainDamageRevision++;
}

export function getActiveTerrainCraters(): ReadonlyArray<TerrainCraterRecord> {
  return activeCraters;
}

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
 * Carves a detailed, terraced geological crater & radial scorch/fault wasteland at `(x, z)`.
 */
export function carveIgrisTerrainCrater(
  x: number,
  z: number,
  charge01 = 1
): TerrainCraterRecord {
  const c = clamp(charge01, 0, 1);

  for (let i = activeCraters.length - 1; i >= 0; i--) {
    const existing = activeCraters[i];
    if (Math.hypot(x - existing.x, z - existing.z) < 12.0) {
      existing.x = (existing.x + x) * 0.5;
      existing.z = (existing.z + z) * 0.5;
      existing.charge01 = Math.max(existing.charge01, c);
      existing.craterRadius = Math.min(44, Math.max(existing.craterRadius, 24 + c * 14) + 2.5);
      existing.scorchRadius = Math.min(320, Math.max(existing.scorchRadius, 170 + c * 95) + 12.0);
      existing.depth = Math.min(11.5, Math.max(existing.depth, 6.2 + c * 3.0) + 0.9);
      existing.rimHeight = Math.min(4.2, Math.max(existing.rimHeight, 1.9 + c * 1.25) + 0.3);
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
    craterRadius: 24.0 + c * 14.0, // 24m..38m radius (48m..76m crisp terraced caldera!)
    scorchRadius: 170.0 + c * 95.0, // 170m..265m radius (340m..530m scorched blast zone!)
    depth: 6.2 + c * 3.0, // 6.2m..9.2m deep stepped rock caldera
    rimHeight: 1.9 + c * 1.25, // 1.9m..3.15m sharp uplifted ejecta rim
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
 * Evaluates sculpted terraced crater displacement `dy` (in meters) at world `(x, z)`:
 *  - Crisp uplifted jagged blast rim around `u ≈ 1.0`
 *  - 2 stepped bedrock terrace shelves along the inner escarpment (`u = 0.35..0.95`)
 *  - Rugged rocky caldera floor with jagged relief (no mushy smooth sinkhole!)
 *  - 7 radiating jagged fault canyons cutting through the rim out to `1.88 * R`
 */
export function getTerrainDamageDisplacement(x: number, z: number): number {
  const len = activeCraters.length;
  if (len === 0) return 0;

  let totalDy = 0;
  for (let i = 0; i < len; i++) {
    const c = activeCraters[i];
    const outerLimit = c.craterRadius * 1.92;
    const dx = x - c.x;
    if (dx > outerLimit || dx < -outerLimit) continue;
    const dz = z - c.z;
    if (dz > outerLimit || dz < -outerLimit) continue;

    const distSq = dx * dx + dz * dz;
    if (distSq >= outerLimit * outerLimit) continue;

    const dist = Math.sqrt(distSq);
    const ang = Math.atan2(dz, dx);

    // Multi-frequency jagged crater boundary so rims look fractured & geological
    const jag =
      1.0 +
      0.11 * Math.sin(ang * 5.0 + c.seed) +
      0.065 * Math.cos(ang * 9.0 - c.seed * 1.7) +
      0.04 * Math.sin(ang * 15.0 + c.seed * 2.9);
    const u = dist / (c.craterRadius * jag);

    let dy = 0;

    // 1. Steep Terraced Inner Caldera (sharp outer drop + bedrock shelf + deep inner pit)
    if (u < 1.02) {
      const outerWall = smoothstep(1.02, 0.80, u);
      const midShelf = smoothstep(0.70, 0.52, u);
      const innerPit = smoothstep(0.42, 0.24, u);
      const terraced = outerWall * 0.44 + midShelf * 0.30 + innerPit * 0.26;
      dy -= c.depth * terraced;

      // Craggy fractured bedrock islands & shattered floor ridges inside the crater
      const crag =
        Math.sin(x * 0.38 + c.seed) * Math.cos(z * 0.36 - c.seed) * 0.65 +
        Math.cos((x + z) * 0.72) * 0.35;
      dy += crag * 0.68 * (1.0 - smoothstep(0.65, 0.96, u));
    }

    // 2. Sharp Asymmetric Uplifted Rim Crest peaking cleanly at u ≈ 1.01
    if (u > 0.78 && u < 1.46) {
      const rimOffset = (u - 1.01) / 0.16;
      const rimNoise = 0.76 + 0.36 * Math.sin(ang * 7.0 - c.seed * 1.4) + 0.16 * Math.cos(ang * 13.0);
      dy += c.rimHeight * Math.exp(-rimOffset * rimOffset * 1.45) * rimNoise;
    }

    // 3. Radiating Tectonic Fault Canyons & Outward Blast-Scour Trenches (0.18R -> 1.88R)
    if (u > 0.16 && u < 1.88) {
      const riftAng = ang + Math.sin(dist * 0.12 + c.seed) * 0.16;
      const riftPeak = Math.pow(Math.max(0, Math.cos(riftAng * 7.0 + c.seed * 2.3)), 9.0);
      const riftReach =
        smoothstep(0.16, 0.45, u) * (1.0 - smoothstep(1.15, 1.88, u));
      dy -= riftPeak * riftReach * (1.45 + c.charge01 * 1.15);
    }

    totalDy += dy;
  }

  return clamp(totalDy, -15.5, 5.8);
}

const _floraScratch: BlastFloraSample = {
  obliterated: false,
  crownStripped: false,
  scorchFactor: 0,
  pushDirX: 1,
  pushDirZ: 0,
  leanAngle: 0,
};

/**
 * Samples blast destruction across 3 realistic physical zones:
 *  - Inside crater core (`< 1.02R`): vaporized completely
 *  - Inner blast ring (`1.02R .. 1.72R`): leaf canopies stripped off -> charred broken tree trunks!
 *  - Outer shockwave wasteland (`1.72R .. scorchRadius`): scorched canopies leaning radially outward
 */
export function sampleTerrainBlastFlora(
  x: number,
  z: number,
  isDelicateGroundCover = false,
  out: BlastFloraSample = _floraScratch
): BlastFloraSample {
  out.obliterated = false;
  out.crownStripped = false;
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

    // Delicate ground grass/flowers vaporize well out into the scorch zone
    const vaporizeR = isDelicateGroundCover
      ? Math.max(c.craterRadius * 1.85, c.scorchRadius * 0.42)
      : c.craterRadius * 1.02;
    if (dist < vaporizeR) {
      out.obliterated = true;
      out.scorchFactor = 1;
      return out;
    }

    if (!isDelicateGroundCover && dist < c.craterRadius * 1.72) {
      out.crownStripped = true;
    }

    const scorch = 1.0 - smoothstep(c.craterRadius * 0.98, c.scorchRadius, dist);
    if (scorch > out.scorchFactor) {
      out.scorchFactor = scorch;
      if (dist > 0.01) {
        out.pushDirX = dx / dist;
        out.pushDirZ = dz / dist;
      }
      const treeShock = 1.0 - smoothstep(c.craterRadius * 1.02, c.scorchRadius * 0.85, dist);
      out.leanAngle = Math.max(out.leanAngle, treeShock * (0.48 + c.charge01 * 0.38));
    }
  }

  return out;
}

export interface TerrainAftermathSummary {
  aftermathEnvIntensity: number;
  maxMoltenHeat: number;
  freshestCraterAgeSec: number;
}

const _aftermathScratch: TerrainAftermathSummary = {
  aftermathEnvIntensity: 0,
  maxMoltenHeat: 0,
  freshestCraterAgeSec: -1,
};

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

export function resetTerrainDamage(): void {
  if (activeCraters.length > 0) {
    activeCraters.length = 0;
    terrainDamageRevision++;
  } else {
    terrainDamageRevision = 0;
  }
  syncCraterShaderUniforms();
}
