import { Vec3 } from '../domain/math/vec3';
import {
  TREE_NEAR_CELL_SIZE,
  STONE_NEAR_CELL_SIZE,
  TreeVariant,
  StoneVariant,
  getTreeVariantDimensions,
  getStoneVariantDimensions,
  getPropState,
  makeTreePropId,
  makeStonePropId,
  applyDamageToWorldProp,
} from './destructibleProps';
import {
  SAFE_CITY_BLEND_RADIUS,
  SAFE_CITY_DOME_RADIUS,
  SAFE_CITY_FLAT_RADIUS,
  clampSafeCityCamera,
  distanceToSafeCityCenter,
  resolveSafeCityCollision,
  sampleSafeCityTerrainHeight,
} from './safeCity';
import {
  getTerrainDamageDisplacement,
  sampleTerrainBlastFlora,
} from './terrainDamage';
import {
  applyIslandEnvironmentTerrain,
  clampIslandEnvironmentCamera,
  getIslandWalkableStructureHeight,
  isInsideSanctuaryGlbForestZone,
  isInsideWaterfallPlungePool,
  resolveIslandEnvironmentCollision,
} from './islandEnvironment';

/**
 * Compact 300 m radius procedural world (600 m across, ±300 m) containing Antokiba Haven Town,
 * sunlit valley river, Hero Stone Arch, destructible NPR forests & monoliths, and enclosing mountain rim.
 * (Full 1,000 km open-world continent is preserved on Git branch `full-open-world-map`.)
 */
export const PHOTOREAL_WORLD_HALF_EXTENT = 300;
export const PHOTOREAL_WORLD_SPAN_METERS = PHOTOREAL_WORLD_HALF_EXTENT * 2;
export const PHOTOREAL_WATER_LEVEL = 0.0;
export const SPAWN_BLUFF_ELEVATION = 26.0;

export interface MonumentalStoneArchSpec {
  centerX: number;
  centerZ: number;
  span: number;
  height: number;
  yaw: number;
  thickness: number;
  footRadius: number;
}

export interface FloatingMonolithSpec {
  x: number;
  y: number;
  z: number;
  radiusX: number;
  radiusZ: number;
  depth: number;
  yaw: number;
  bobPhase: number;
}

export interface PhotorealBiomeSample {
  height: number;
  riverDist: number;
  riverWidth: number;
  bluffMask: number;
  forestDensity: number;
  alpineFactor: number;
  meadowMask: number;
  cobbleMask: number;
  wetMask: number;
  ruinMask: number;
}

/** Hero monumental stratified stone arch rising over the sunlit forest valley inside the 300m basin. */
export const HERO_STONE_ARCH: MonumentalStoneArchSpec = {
  centerX: 85,
  centerZ: 125,
  span: 112,
  height: 74,
  yaw: -0.58,
  thickness: 11.5,
  footRadius: 15,
};

/** Natural stone arches inside the 300m world basin. */
export const DISTANT_STONE_ARCHES: ReadonlyArray<MonumentalStoneArchSpec> = [HERO_STONE_ARCH];

/** Towering floating rocky sky-cliff monoliths drifting above the 300m basin. */
export const FLOATING_MONOLITHS: ReadonlyArray<FloatingMonolithSpec> = [
  { x: -135, y: 132, z: 165, radiusX: 26, radiusZ: 20, depth: 44, yaw: 0.35, bobPhase: 0.2 },
  { x: 145, y: 152, z: 145, radiusX: 30, radiusZ: 22, depth: 50, yaw: 1.12, bobPhase: 1.4 },
  { x: -115, y: 122, z: -185, radiusX: 22, radiusZ: 17, depth: 36, yaw: 2.05, bobPhase: 2.7 },
];

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/** Fast deterministic 2D hash returning [0, 1). Works smoothly across ±500,000m coordinates. */
export function hash2D(ix: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth C2 value noise in [-1, 1] with zero floating-point drift at continental coordinates. */
export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);

  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);

  const v = a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
  return v * 2 - 1;
}

/** Multi-octave FBM in [-1, 1]. */
export function fbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq + i * 17.3, z * freq - i * 29.1) * amp;
    norm += amp;
    freq *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Sharp alpine ridged multifractal noise in [0, 1] for photoreal jagged mountain chains. */
export function ridgedFbm2D(x: number, z: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(valueNoise2D(x * freq - i * 23.7, z * freq + i * 11.9));
    const ridge = n * n * weight;
    weight = clamp01(ridge * 1.65);
    sum += ridge * amp;
    norm += amp;
    freq *= 2.12;
    amp *= 0.48;
  }
  return clamp01(sum / norm);
}

/**
 * Center X coordinate of the primary sunlit winding valley river.
 * Passes cleanly right below the overhanging western cliff of the spawn meadow bluff
 * (~x = -68 at z = 0, curving gracefully through the vast forest valley toward the mountains).
 */
export function getValleyRiverCenterX(z: number): number {
  return (
    -108 +
    Math.sin(z * 0.0029 + 0.35) * 68 +
    Math.cos(z * 0.0074 - 0.8) * 26 +
    Math.sin(z * 0.00085) * 145
  );
}

/** River half-width in meters (widens gracefully in open valley bends). */
export function getValleyRiverHalfWidth(z: number): number {
  return 16.5 + Math.sin(z * 0.006 + 1.2) * 4.5 + Math.cos(z * 0.0019) * 3.5;
}

export function getPhotorealRiverInfo(x: number, z: number): { dist: number; halfWidth: number } {
  return {
    dist: Math.abs(x - getValleyRiverCenterX(z)),
    halfWidth: getValleyRiverHalfWidth(z),
  };
}

/**
 * Evaluates full biome & elevation data across the compact 300m basin (Town + wild forest valley + alpine rim).
 */
export function samplePhotorealBiome(x: number, z: number): PhotorealBiomeSample {
  const rFromOrigin = Math.hypot(x, z);

  // 1. Scenic enclosing alpine mountain rim framing the 300m world perimeter
  const rimWave = fbm2D(x * 0.0085 + 3.4, z * 0.0085 - 1.8, 3) * 28;
  const mountainWeight = smoothstep(238, 375, rFromOrigin + rimWave);
  const fineRidge = ridgedFbm2D(x * 0.0042 + 8.1, z * 0.0042 - 5.3, 4);
  const ridgeDetail = ridgedFbm2D(x * 0.0095 - 2.3, z * 0.0095 + 4.1, 3);
  const mountainHeight =
    Math.pow(clamp01(mountainWeight), 1.35) * (95 + fineRidge * 115 + ridgeDetail * 45);

  // 2. Rolling emerald forest valley floor (gently undulating 3m..16m so thousands of trees sit naturally)
  const valleyUndulation =
    6.4 +
    fbm2D(x * 0.0024 + 1.1, z * 0.0024 - 2.3, 3) * 6.2 +
    fbm2D(x * 0.0095 - 3.7, z * 0.0095 + 4.9, 2) * 1.8;

  let h = valleyUndulation + mountainHeight;

  // 3. Spawn Sunlit Wildflower Meadow Overlook Bluff (centered slightly N/NW of valley, hero overlook at (0, 0))
  // Elongated natural grassy highland headland running north-south on the east bank of the valley river:
  //   - Steep dramatic rocky cliff drop on the west (-X toward river) & south (+Z overlooking endless forest!)
  //   - Smooth walkable plateau around (0, 0) (r <= 34m) for open overlook combat
  //   - Gentle walkable descent ramp to the east/northeast so you can walk straight down into the forest valley
  const bx = (x - 4) / 56;
  const bz = (z + 24) / 76;
  const bluffNoise = fbm2D(x * 0.014 + 5.2, z * 0.014 - 3.1, 3) * 0.26;
  const bluffDist = Math.hypot(bx, bz) + bluffNoise;
  // Sharper cliff drop on west (-X river side) & south (+Z valley overlook), gentler ramp on east/north
  const cliffSharpness = x < -12 || z > 22 ? 0.24 : 0.44;
  const bluffMask = 1 - smoothstep(1.0 - cliffSharpness, 1.0 + cliffSharpness * 0.55, bluffDist);

  if (bluffMask > 0.001) {
    const meadowRoll =
      fbm2D(x * 0.018 + 2.4, z * 0.018 + 1.1, 3) * 1.45 * smoothstep(26, 52, rFromOrigin);
    // Keep a smooth gentle sunlit combat clearing around (0, 0) -> (0, 26)
    const clearingFlat = 1 - smoothstep(26, 46, Math.hypot(x, z - 8));
    const bluffTopY = SPAWN_BLUFF_ELEVATION + meadowRoll * (1 - clearingFlat * 0.92);
    h = h * (1 - bluffMask) + bluffTopY * bluffMask;
  }

  // Secondary dramatic cliff ledge directly overhanging the river bend to the southwest (frame 00:04!)
  const westLedgeDist = Math.hypot((x + 128) / 48, (z - 115) / 68) + bluffNoise * 0.8;
  const westLedgeMask = 1 - smoothstep(0.76, 1.12, westLedgeDist);
  if (westLedgeMask > 0.001) {
    const ledgeY = 23.5 + fbm2D(x * 0.02, z * 0.02, 2) * 1.6;
    h = Math.max(h, h * (1 - westLedgeMask) + ledgeY * westLedgeMask);
  }

  // 4. Carve sinuous sunlit valley river & sandy/gravel banks
  const { dist: riverDist, halfWidth: riverWidth } = getPhotorealRiverInfo(x, z);
  const bankOuter = riverWidth + 24;
  if (riverDist < bankOuter) {
    const channelT = 1 - smoothstep(riverWidth * 0.42, riverWidth * 1.08, riverDist);
    const bankT = 1 - smoothstep(riverWidth * 0.9, bankOuter, riverDist);
    // River carves cleanly along the cliff base without disturbing the high meadow bluff plateau
    const riverProtect = smoothstep(0.68, 0.96, bluffMask);
    const carveStrength = 1 - riverProtect;
    const bankTargetY = PHOTOREAL_WATER_LEVEL + 1.15 + (riverDist / bankOuter) * 2.6;
    const channelTargetY = PHOTOREAL_WATER_LEVEL - 2.35;

    const afterBank = h * (1 - bankT * 0.78 * carveStrength) + bankTargetY * (bankT * 0.78 * carveStrength);
    h = afterBank * (1 - channelT * carveStrength) + channelTargetY * (channelT * carveStrength);
  }

  // 4b. Safe Sanctuary City (Antokiba Haven) flattened lower & raised Citadel terrace
  const cityDist = distanceToSafeCityCenter(x, z);
  const cityMask =
    1 - smoothstep(SAFE_CITY_FLAT_RADIUS, SAFE_CITY_BLEND_RADIUS, cityDist);
  if (cityMask > 0.001) {
    const cityH = sampleSafeCityTerrainHeight(x, z);
    h = h * (1 - cityMask) + cityH * cityMask;
  }

  // 4c. Handcrafted Milestone 1 Emerald Sanctum Island Environment
  //     (Waterfall cliff + plunge pool, Ancient Overgrown Temple hill, mossy cobblestone trails)
  const islandMod =
    cityDist > SAFE_CITY_FLAT_RADIUS + 4
      ? applyIslandEnvironmentTerrain(x, z, h)
      : { height: h, cobbleMask: 0, wetMask: 0, ruinMask: 0 };
  h = islandMod.height;

  // 5. Real physical blast craters carved by Igris Wrath (blocked inside Safe City)
  const craterDy = cityDist > SAFE_CITY_DOME_RADIUS + 6 ? getTerrainDamageDisplacement(x, z) : 0;
  h += craterDy;

  // 6. Biome metrics for shading & procedural flora streaming
  const alpineFactor = smoothstep(82, 195, h);
  const nearWaterMask = 1 - smoothstep(riverWidth * 0.85, riverWidth + 11, riverDist);
  const cityClear = 1 - smoothstep(SAFE_CITY_DOME_RADIUS + 2, SAFE_CITY_BLEND_RADIUS + 4, cityDist);
  const meadowClearing =
    Math.max(bluffMask, cityClear, 1 - smoothstep(32, 62, rFromOrigin)) * (1 - nearWaterMask);
  const forestPatch = fbm2D(x * 0.0042 - 9.1, z * 0.0042 + 6.4, 3) * 0.5 + 0.5;
  const forestDensity =
    clamp01((1 - meadowClearing * 0.96) * (1 - alpineFactor * 0.95) * (1 - nearWaterMask)) *
    smoothstep(PHOTOREAL_WATER_LEVEL + 1.4, PHOTOREAL_WATER_LEVEL + 4.2, h) *
    (0.55 + forestPatch * 0.45);

  return {
    height: h,
    riverDist,
    riverWidth,
    bluffMask,
    forestDensity,
    alpineFactor,
    meadowMask: clamp01(meadowClearing + (1 - forestDensity) * (1 - alpineFactor) * 0.35),
    cobbleMask: islandMod.cobbleMask,
    wetMask: islandMod.wetMask,
    ruinMask: islandMod.ruinMask,
  };
}

/** Fast analytical ground height + enterable multi-story Safe City decks + island bridge deck. */
export function getPhotorealGroundHeight(x: number, z: number, currentY?: number): number {
  let base = samplePhotorealBiome(x, z).height;
  if (distanceToSafeCityCenter(x, z) <= SAFE_CITY_FLAT_RADIUS) {
    base = Math.max(base, sampleSafeCityTerrainHeight(x, z, currentY));
  }
  const structureY = getIslandWalkableStructureHeight(x, z, currentY);
  if (structureY > base) {
    return structureY;
  }
  return base;
}

/** Finite-difference unit terrain normal matching `getPhotorealGroundHeight`. */
export function getPhotorealTerrainNormal(x: number, z: number, out?: Vec3): Vec3 {
  const eps = 0.65;
  const hL = getPhotorealGroundHeight(x - eps, z);
  const hR = getPhotorealGroundHeight(x + eps, z);
  const hD = getPhotorealGroundHeight(x, z - eps);
  const hU = getPhotorealGroundHeight(x, z + eps);

  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  if (out) {
    out.x = nx / len;
    out.y = ny / len;
    out.z = nz / len;
    return out;
  }
  return { x: nx / len, y: ny / len, z: nz / len };
}

/** Animated river & waterfall plunge pool water surface elevation for Archimedes buoyancy swimming. */
export function getPhotorealWaterSurfaceY(x: number, z: number, timeSec = 0): number {
  const { dist, halfWidth } = getPhotorealRiverInfo(x, z);
  if (dist > halfWidth * 1.42 && !isInsideWaterfallPlungePool(x, z)) return -999;
  const wave =
    Math.sin(x * 0.14 + timeSec * 1.45) * 0.06 +
    Math.cos(z * 0.11 - timeSec * 1.2) * 0.05;
  return PHOTOREAL_WATER_LEVEL + wave;
}

interface ArchBasePillar {
  x: number;
  z: number;
  radius: number;
  topY: number;
}

let cachedArchPillars: ArchBasePillar[] | null = null;

function getArchBasePillars(): ArchBasePillar[] {
  if (cachedArchPillars) return cachedArchPillars;
  const list: ArchBasePillar[] = [];
  for (const arch of DISTANT_STONE_ARCHES) {
    const halfSpan = arch.span * 0.5;
    const cosY = Math.cos(arch.yaw);
    const sinY = Math.sin(arch.yaw);
    for (const side of [-1, 1]) {
      const px = arch.centerX + cosY * (side * halfSpan);
      const pz = arch.centerZ + sinY * (side * halfSpan);
      const gy = getPhotorealGroundHeight(px, pz);
      list.push({
        x: px,
        z: pz,
        radius: arch.footRadius,
        topY: gy + arch.height * 0.55,
      });
    }
  }
  cachedArchPillars = list;
  return list;
}

/**
 * Resolves solid collisions against monumental stone arch piers, standing trees,
 * and sculpted stones/boulders (skipping destroyed props cleanly).
 */
export function resolvePhotorealCollision(
  pos: { x: number; y: number; z: number },
  vel?: { x: number; y?: number; z: number },
  actorRadius = 0.45,
  actorHeight = 1.75
): boolean {
  let hit = false;
  const pillars = getArchBasePillars();
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    if (pos.y > p.topY) continue;
    const dx = pos.x - p.x;
    const dz = pos.z - p.z;
    const minDist = p.radius + actorRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-4 ? dx / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;
      pos.x = p.x + nx * minDist;
      pos.z = p.z + nz * minDist;
      if (vel) {
        const vn = vel.x * nx + vel.z * nz;
        if (vn < 0) {
          vel.x -= vn * nx;
          vel.z -= vn * nz;
        }
      }
      hit = true;
    }
  }

  // Solid collision against intact trees (14m cell grid)
  const treeCx = Math.round(pos.x / TREE_NEAR_CELL_SIZE);
  const treeCz = Math.round(pos.z / TREE_NEAR_CELL_SIZE);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tree = sampleCellTree(treeCx + dx, treeCz + dz, TREE_NEAR_CELL_SIZE, TREE_CELL_SALT);
      if (!tree || tree.destroyed) continue;
      if (pos.y > tree.y + tree.height) continue;
      const dX = pos.x - tree.x;
      const dZ = pos.z - tree.z;
      const minDist = tree.colliderRadius + actorRadius;
      const distSq = dX * dX + dZ * dZ;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-4 ? dX / dist : 1;
        const nz = dist > 1e-4 ? dZ / dist : 0;
        pos.x = tree.x + nx * minDist;
        pos.z = tree.z + nz * minDist;
        if (vel) {
          const vn = vel.x * nx + vel.z * nz;
          if (vn < 0) {
            vel.x -= vn * nx;
            vel.z -= vn * nz;
          }
        }
        hit = true;
      }
    }
  }

  // Solid collision against intact boulders, slabs, and colossal monolith stones (18m cell grid)
  const stoneCx = Math.round(pos.x / STONE_NEAR_CELL_SIZE);
  const stoneCz = Math.round(pos.z / STONE_NEAR_CELL_SIZE);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const stone = sampleCellStone(stoneCx + dx, stoneCz + dz, STONE_NEAR_CELL_SIZE, STONE_CELL_SALT);
      if (!stone || stone.destroyed) continue;
      const topY = stone.y + stone.height * 0.86;
      if (pos.y > topY + 0.25) continue;
      const dX = pos.x - stone.x;
      const dZ = pos.z - stone.z;
      const minDist = stone.colliderRadius + actorRadius;
      const distSq = dX * dX + dZ * dZ;
      if (distSq < minDist * minDist) {
        // Allow climbing/standing on top of flat stones or boulders when jumping near the crest
        if (pos.y >= topY - 0.55) {
          pos.y = topY;
          hit = true;
          continue;
        }
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-4 ? dX / dist : 1;
        const nz = dist > 1e-4 ? dZ / dist : 0;
        pos.x = stone.x + nx * minDist;
        pos.z = stone.z + nz * minDist;
        if (vel) {
          const vn = vel.x * nx + vel.z * nz;
          if (vn < 0) {
            vel.x -= vn * nx;
            vel.z -= vn * nz;
          }
        }
        hit = true;
      }
    }
  }

  if (resolveSafeCityCollision(pos, vel, actorRadius, actorHeight)) {
    hit = true;
  }

  if (resolveIslandEnvironmentCollision(pos, vel, actorRadius)) {
    hit = true;
  }

  return hit;
}

/** Prevents the third-person camera from clipping inside buildings, arch piers, boulders, or terrain. */
export function clampPhotorealCameraAgainstColliders(
  anchor: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number },
  camRadius = 0.35
): void {
  const groundAtCam = getPhotorealGroundHeight(camPos.x, camPos.z, anchor.y) + camRadius + 0.25;
  if (camPos.y < groundAtCam) {
    camPos.y = groundAtCam;
  }

  clampSafeCityCamera(anchor, camPos, camRadius);
  clampIslandEnvironmentCamera(anchor, camPos, camRadius);

  const pillars = getArchBasePillars();
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    if (camPos.y > p.topY) continue;
    const dx = camPos.x - p.x;
    const dz = camPos.z - p.z;
    const minDist = p.radius + camRadius;
    if (dx * dx + dz * dz < minDist * minDist) {
      const ax = anchor.x - p.x;
      const az = anchor.z - p.z;
      const aLen = Math.hypot(ax, az) || 1;
      camPos.x = p.x + (ax / aLen) * (minDist + 0.15);
      camPos.z = p.z + (az / aLen) * (minDist + 0.15);
    }
  }

  const stoneCx = Math.round(camPos.x / STONE_NEAR_CELL_SIZE);
  const stoneCz = Math.round(camPos.z / STONE_NEAR_CELL_SIZE);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const stone = sampleCellStone(stoneCx + dx, stoneCz + dz, STONE_NEAR_CELL_SIZE, STONE_CELL_SALT);
      if (!stone || stone.destroyed) continue;
      if (camPos.y > stone.y + stone.height * 0.85) continue;
      const dX = camPos.x - stone.x;
      const dZ = camPos.z - stone.z;
      const minDist = stone.colliderRadius + camRadius;
      if (dX * dX + dZ * dZ < minDist * minDist) {
        const ax = anchor.x - stone.x;
        const az = anchor.z - stone.z;
        const aLen = Math.hypot(ax, az) || 1;
        camPos.x = stone.x + (ax / aLen) * (minDist + 0.15);
        camPos.z = stone.z + (az / aLen) * (minDist + 0.15);
      }
    }
  }
}

export const TREE_CELL_SALT = 1;
export const STONE_CELL_SALT = 11;

/**
 * Deterministic spatial cell flora & stone sampler used by the streaming forest, megalith,
 * collision, and hidden-HP destructible world prop systems.
 */
export interface ProceduralTreePlacement {
  id: string;
  variant: TreeVariant;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  isPine: boolean;
  tint: [number, number, number];
  colliderRadius: number;
  height: number;
  crownStripped?: boolean;
  leanAngle?: number;
  pushDirX?: number;
  pushDirZ?: number;
  scorchFactor?: number;
  damageRatio: number;
  wobble: number;
  wobblePhase: number;
  fallProgress: number;
  destroyed: boolean;
}

export interface ProceduralStonePlacement {
  id: string;
  variant: StoneVariant;
  x: number;
  y: number;
  z: number;
  scale: number;
  scaleYMult: number;
  yaw: number;
  pitchTilt: number;
  rollTilt: number;
  tint: [number, number, number];
  colliderRadius: number;
  height: number;
  scorchFactor: number;
  damageRatio: number;
  wobble: number;
  wobblePhase: number;
  destroyed: boolean;
}

const DECIDUOUS_PALETTE: ReadonlyArray<[number, number, number]> = [
  [0.34, 0.59, 0.21], // sunlit stylized emerald
  [0.24, 0.48, 0.17], // deep oak canopy
  [0.45, 0.65, 0.22], // warm sunlit olive crown
  [0.19, 0.42, 0.16], // woodland jade shadow
  [0.54, 0.69, 0.24], // vibrant springtime lime-leaf
  [0.64, 0.47, 0.19], // golden autumn amber accent
  [0.72, 0.36, 0.20], // rare copper-crimson elder
];

const PINE_PALETTE: ReadonlyArray<[number, number, number]> = [
  [0.18, 0.39, 0.17], // deep alpine spruce
  [0.24, 0.47, 0.20], // sunlit highland pine
  [0.29, 0.53, 0.22], // cedar viridian
  [0.15, 0.34, 0.15], // redwood emerald gloom
];

const STONE_PALETTE: ReadonlyArray<[number, number, number]> = [
  [0.42, 0.43, 0.46], // cool alpine granite
  [0.48, 0.44, 0.39], // warm weathered limestone
  [0.36, 0.38, 0.42], // dark slate tor rock
  [0.52, 0.47, 0.40], // ochre bluff sandstone
  [0.39, 0.44, 0.37], // mossy forest gneiss
];

function applyScorchAndDamageTint(
  base: [number, number, number],
  scorchFactor: number,
  damageRatio: number
): [number, number, number] {
  const sf = clamp01(scorchFactor);
  const dr = clamp01(damageRatio);
  let r = base[0];
  let g = base[1];
  let b = base[2];
  if (sf > 0.02) {
    r = r * (1 - sf * 0.78) + 0.14 * sf;
    g = g * (1 - sf * 0.88) + 0.06 * sf;
    b = b * (1 - sf * 0.86) + 0.05 * sf;
  }
  if (dr > 0.01) {
    // Subtle dark structural strain/bruising as hidden damage accumulates (no UI bars!)
    const darken = 1 - dr * 0.34;
    r = r * darken + dr * 0.06;
    g = g * darken;
    b = b * darken;
  }
  return [r, g, b];
}

export function sampleCellTree(
  cx: number,
  cz: number,
  cellSize: number,
  seedSalt = TREE_CELL_SALT
): ProceduralTreePlacement | null {
  const r0 = hash2D(cx + seedSalt * 131, cz - seedSalt * 97);
  const r1 = hash2D(cx * 3 + 19 + seedSalt, cz * 5 - 41);
  const r2 = hash2D(cx * 7 - 11, cz * 3 + 53 + seedSalt);
  const r3 = hash2D(cx * 11 + 29, cz * 13 - 17 + seedSalt);
  const r4 = hash2D(cx * 17 - 43, cz * 19 + 31 + seedSalt);

  const x = (cx + 0.12 + r0 * 0.76) * cellSize;
  const z = (cz + 0.12 + r1 * 0.76) * cellSize;

  if (Math.hypot(x, z) > PHOTOREAL_WORLD_HALF_EXTENT + 8) return null;
  if (distanceToSafeCityCenter(x, z) < SAFE_CITY_DOME_RADIUS + 8) return null;
  if (isInsideSanctuaryGlbForestZone(x, z)) return null;

  const blast = sampleTerrainBlastFlora(x, z, false);
  if (blast.obliterated) return null;

  const biome = samplePhotorealBiome(x, z);
  if (biome.forestDensity < 0.18) return null;
  if (r2 > biome.forestDensity * 0.96) return null;

  // Skip steep vertical cliffs and river water channel (allow blast-tilted rim trees)
  const n = getPhotorealTerrainNormal(x, z);
  if (n.y < (blast.scorchFactor > 0.15 ? 0.52 : 0.72)) return null;
  if (biome.height < PHOTOREAL_WATER_LEVEL + 1.35 && blast.scorchFactor < 0.1) return null;

  // Keep stone arch pier bases clear of overlapping trees
  const pillars = getArchBasePillars();
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    if (Math.hypot(x - p.x, z - p.z) < p.radius + 5) return null;
  }

  // Macro Titan Grove mask creates dramatic pockets of colossal ancient trees across the landscape
  const titanPatch = fbm2D(x * 0.0052 + 12.4, z * 0.0052 - 7.8, 3) * 0.5 + 0.5;
  const valleyHeroGrove =
    Math.exp(-Math.pow((Math.hypot(x - 86, z - 118)) / 72, 2)) * 0.42;
  const titanWeight = clamp01(titanPatch + valleyHeroGrove);
  const distFromSpawn = Math.hypot(x, z);
  const allowHuge = distFromSpawn > 24;
  const isGiantSpot = allowHuge && ((titanWeight > 0.61 && r4 > 0.58) || r4 > 0.955);

  let variant: TreeVariant;
  if (biome.height > 28 || r3 > 0.62) {
    variant = isGiantSpot && r3 > 0.55 ? 'colossal_redwood' : 'alpine_pine';
  } else {
    variant = isGiantSpot || r4 > 0.72 ? 'ancient_elder' : 'oak';
  }

  const dims = getTreeVariantDimensions(variant);
  const palette = dims.isPineLike ? PINE_PALETTE : DECIDUOUS_PALETTE;
  const baseTint = palette[Math.floor(hash2D(cx + 71, cz - 83) * palette.length) % palette.length];

  let baseScale: number;
  if (isGiantSpot) {
    // Enormous landmark World Trees (26m - 56m+ tall!)
    baseScale =
      variant === 'colossal_redwood'
        ? 2.75 + r3 * 1.75
        : variant === 'ancient_elder'
        ? 2.45 + r3 * 1.65
        : 2.15 + r3 * 1.25;
  } else {
    baseScale = 0.78 + r3 * 0.78;
  }

  const sf = blast.scorchFactor;
  const scale = baseScale * (blast.crownStripped ? 0.74 : 1 - sf * 0.16);

  const id = makeTreePropId(cx, cz, seedSalt);
  const propRec = getPropState(id);
  const damageRatio = propRec?.damageRatio ?? 0;
  const wobble = propRec?.wobble ?? 0;
  const wobblePhase = propRec?.wobblePhase ?? 0;
  const fallProgress = propRec?.fallProgress ?? 0;
  const destroyed = propRec?.destroyed ?? false;

  const pushDirX = propRec && propRec.damageRatio > 0.01 ? propRec.hitDirX : blast.pushDirX;
  const pushDirZ = propRec && propRec.damageRatio > 0.01 ? propRec.hitDirZ : blast.pushDirZ;
  const leanAngle = blast.leanAngle + damageRatio * 0.15;

  return {
    id,
    variant,
    x,
    y: biome.height - 0.28,
    z,
    scale,
    yaw: r0 * Math.PI * 2,
    isPine: dims.isPineLike,
    tint: applyScorchAndDamageTint(baseTint, sf, damageRatio),
    colliderRadius: dims.baseColliderRadius * scale,
    height: dims.baseHeight * scale,
    crownStripped: blast.crownStripped,
    leanAngle,
    pushDirX,
    pushDirZ,
    scorchFactor: sf,
    damageRatio,
    wobble,
    wobblePhase,
    fallProgress,
    destroyed,
  };
}

/**
 * Deterministic cell stone/boulder/colossal-monolith sampler.
 * Spawns sculpted rocks along cliffs, hillsides, riverbanks, clearings, and giant megalith fields.
 */
export function sampleCellStone(
  cx: number,
  cz: number,
  cellSize = STONE_NEAR_CELL_SIZE,
  seedSalt = STONE_CELL_SALT
): ProceduralStonePlacement | null {
  const r0 = hash2D(cx + seedSalt * 157, cz - seedSalt * 113);
  const r1 = hash2D(cx * 5 + 23 + seedSalt, cz * 3 - 59);
  const r2 = hash2D(cx * 9 - 17, cz * 7 + 41 + seedSalt);
  const r3 = hash2D(cx * 13 + 37, cz * 11 - 29 + seedSalt);
  const r4 = hash2D(cx * 19 - 61, cz * 17 + 47 + seedSalt);

  const x = (cx + 0.14 + r0 * 0.72) * cellSize;
  const z = (cz + 0.14 + r1 * 0.72) * cellSize;

  if (Math.hypot(x, z) > PHOTOREAL_WORLD_HALF_EXTENT + 8) return null;
  if (distanceToSafeCityCenter(x, z) < SAFE_CITY_DOME_RADIUS + 8) return null;
  if (isInsideSanctuaryGlbForestZone(x, z)) return null;

  // Keep spawn combat pad open so player doesn't spawn pinned inside a boulder
  const distSpawnArena = Math.hypot(x, z - 4);
  if (distSpawnArena < 18) return null;

  // Vaporize stones directly inside deep Igris caldera cores
  const blast = sampleTerrainBlastFlora(x, z, false);
  if (blast.obliterated) return null;

  const id = makeStonePropId(cx, cz, seedSalt);
  const propRec = getPropState(id);
  if (propRec?.destroyed) return null;

  const pillars = getArchBasePillars();
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    if (Math.hypot(x - p.x, z - p.z) < p.radius + 6) return null;
  }

  const biome = samplePhotorealBiome(x, z);
  const nearRiver = biome.riverDist < biome.riverWidth + 14;
  const n = getPhotorealTerrainNormal(x, z);
  const slopeFactor = clamp01((1 - n.y) * 2.4);

  // Macro Megalith Field mask creates localized towering monolith stone formations
  const megalithPatch = fbm2D(x * 0.0048 - 14.3, z * 0.0048 + 9.2, 3) * 0.5 + 0.5;
  const nearViewOutcrop =
    Math.exp(-Math.pow(Math.hypot(x + 42, z - 62) / 55, 2)) * 0.36;
  const megalithWeight = clamp01(megalithPatch + nearViewOutcrop);

  const spawnChance = clamp01(
    0.18 +
      slopeFactor * 0.34 +
      biome.alpineFactor * 0.26 +
      (nearRiver ? 0.22 : 0) +
      megalithWeight * 0.16
  );
  if (r2 > spawnChance) return null;

  // Avoid deep underwater riverbed middle (keep shore boulders!)
  if (biome.height < PHOTOREAL_WATER_LEVEL - 0.6) return null;

  const allowEnormous = distSpawnArena > 28;
  const isEnormous =
    allowEnormous && ((megalithWeight > 0.62 && r4 > 0.64) || r4 > 0.945);

  let variant: StoneVariant;
  if (isEnormous) {
    variant = r3 > 0.35 ? 'colossal_monolith' : 'angular_crag';
  } else if (nearRiver && r3 < 0.55) {
    variant = 'flat_slab';
  } else if (biome.alpineFactor > 0.35 || slopeFactor > 0.35 || r3 > 0.62) {
    variant = 'angular_crag';
  } else {
    variant = 'mossy_boulder';
  }

  const dims = getStoneVariantDimensions(variant);
  let scale: number;
  let scaleYMult = 0.85 + r4 * 0.38;
  if (isEnormous) {
    // Enormous megalith boulders & cliff spires (14m - 36m tall!)
    scale = variant === 'colossal_monolith' ? 3.2 + r3 * 3.4 : 3.0 + r3 * 2.8;
    scaleYMult = 0.95 + r4 * 0.45;
  } else {
    scale = variant === 'flat_slab' ? 0.95 + r3 * 1.15 : 0.78 + r3 * 1.25;
  }

  const baseTint =
    STONE_PALETTE[Math.floor(hash2D(cx - 53, cz + 91) * STONE_PALETTE.length) % STONE_PALETTE.length];
  const damageRatio = propRec?.damageRatio ?? 0;

  return {
    id,
    variant,
    x,
    y: biome.height - 0.35 * scale,
    z,
    scale,
    scaleYMult,
    yaw: r0 * Math.PI * 2,
    pitchTilt: (r1 - 0.5) * 0.24,
    rollTilt: (r4 - 0.5) * 0.24,
    tint: applyScorchAndDamageTint(baseTint, blast.scorchFactor, damageRatio),
    colliderRadius: dims.baseColliderRadius * scale,
    height: dims.baseHeight * scale * scaleYMult,
    scorchFactor: blast.scorchFactor,
    damageRatio,
    wobble: propRec?.wobble ?? 0,
    wobblePhase: propRec?.wobblePhase ?? 0,
    destroyed: false,
  };
}

export interface WorldPropDamageSummary {
  hitCount: number;
  destroyedCount: number;
  hitWoodCount: number;
  hitStoneCount: number;
}

/**
 * Applies silent physical damage to all destructible trees & stones intersecting a sphere/cylinder blast.
 * Used by AoE spells, Ignis detonations, Crimson Cleave, Flame Spiral, Igris Wrath, and Atomic.
 */
export function damageWorldPropsInRadius(
  x: number,
  y: number,
  z: number,
  radius: number,
  damage: number,
  opts?: {
    heavy?: boolean;
    hitSet?: Set<string>;
    excludeYCheck?: boolean;
  }
): WorldPropDamageSummary {
  const summary: WorldPropDamageSummary = {
    hitCount: 0,
    destroyedCount: 0,
    hitWoodCount: 0,
    hitStoneCount: 0,
  };
  if (radius <= 0 || damage <= 0) return summary;

  const heavy = opts?.heavy ?? damage >= 85;
  const hitSet = opts?.hitSet;
  const checkY = !opts?.excludeYCheck;

  // 1. Damage trees within radius
  const treeSpan = Math.ceil((radius + 6) / TREE_NEAR_CELL_SIZE);
  const tCx = Math.round(x / TREE_NEAR_CELL_SIZE);
  const tCz = Math.round(z / TREE_NEAR_CELL_SIZE);
  for (let dz = -treeSpan; dz <= treeSpan; dz++) {
    for (let dx = -treeSpan; dx <= treeSpan; dx++) {
      const tree = sampleCellTree(tCx + dx, tCz + dz, TREE_NEAR_CELL_SIZE, TREE_CELL_SALT);
      if (!tree || tree.destroyed) continue;
      if (hitSet?.has(tree.id)) continue;

      const dX = tree.x - x;
      const dZ = tree.z - z;
      const maxD = radius + tree.colliderRadius + 0.65;
      const dist = Math.hypot(dX, dZ);
      if (dist > maxD) continue;
      if (checkY && (y < tree.y - radius - 1.2 || y > tree.y + tree.height + radius + 1.0)) {
        continue;
      }

      const falloff = dist <= tree.colliderRadius + radius * 0.45 ? 1.0 : Math.max(0.42, 1 - dist / (maxD * 1.15));
      const res = applyDamageToWorldProp({
        id: tree.id,
        kind: 'tree',
        variant: tree.variant,
        x: tree.x,
        y: tree.y,
        z: tree.z,
        scale: tree.scale,
        damage: damage * falloff,
        impactDirX: dist > 0.01 ? dX / dist : 0,
        impactDirZ: dist > 0.01 ? dZ / dist : 1,
        hitPointY: Math.max(tree.y + 0.6, Math.min(tree.y + tree.height * 0.6, y)),
        heavy,
      });
      if (res.damaged) {
        hitSet?.add(tree.id);
        summary.hitCount++;
        summary.hitWoodCount++;
        if (res.destroyedNow) summary.destroyedCount++;
      }
    }
  }

  // 2. Damage stones within radius
  const stoneSpan = Math.ceil((radius + 12) / STONE_NEAR_CELL_SIZE);
  const sCx = Math.round(x / STONE_NEAR_CELL_SIZE);
  const sCz = Math.round(z / STONE_NEAR_CELL_SIZE);
  for (let dz = -stoneSpan; dz <= stoneSpan; dz++) {
    for (let dx = -stoneSpan; dx <= stoneSpan; dx++) {
      const stone = sampleCellStone(sCx + dx, sCz + dz, STONE_NEAR_CELL_SIZE, STONE_CELL_SALT);
      if (!stone || stone.destroyed) continue;
      if (hitSet?.has(stone.id)) continue;

      const dX = stone.x - x;
      const dZ = stone.z - z;
      const maxD = radius + stone.colliderRadius + 0.7;
      const dist = Math.hypot(dX, dZ);
      if (dist > maxD) continue;
      if (checkY && (y < stone.y - radius - 1.2 || y > stone.y + stone.height + radius + 1.2)) {
        continue;
      }

      const falloff = dist <= stone.colliderRadius + radius * 0.45 ? 1.0 : Math.max(0.45, 1 - dist / (maxD * 1.15));
      const res = applyDamageToWorldProp({
        id: stone.id,
        kind: 'stone',
        variant: stone.variant,
        x: stone.x,
        y: stone.y,
        z: stone.z,
        scale: stone.scale,
        damage: damage * falloff,
        impactDirX: dist > 0.01 ? dX / dist : 0,
        impactDirZ: dist > 0.01 ? dZ / dist : 1,
        hitPointY: Math.max(stone.y + 0.4, Math.min(stone.y + stone.height * 0.75, y)),
        heavy,
      });
      if (res.damaged) {
        hitSet?.add(stone.id);
        summary.hitCount++;
        summary.hitStoneCount++;
        if (res.destroyedNow) summary.destroyedCount++;
      }
    }
  }

  return summary;
}

function pointToSegDistXZSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
  const t = clamp01(((px - ax) * abx + (pz - az) * abz) / lenSq);
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
}

/**
 * Applies silent melee blade / dash-arc damage against standing trees & stones intersecting a segment.
 */
export function damageWorldPropsInSegment(
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  bladeRadius: number,
  damage: number,
  hitSet?: Set<string>,
  heavy = false
): WorldPropDamageSummary {
  const summary: WorldPropDamageSummary = {
    hitCount: 0,
    destroyedCount: 0,
    hitWoodCount: 0,
    hitStoneCount: 0,
  };
  if (damage <= 0) return summary;

  const midX = (x0 + x1) * 0.5;
  const midY = (y0 + y1) * 0.5;
  const midZ = (z0 + z1) * 0.5;
  const minY = Math.min(y0, y1) - 0.85;
  const maxY = Math.max(y0, y1) + 0.85;
  const segHalf = Math.hypot(x1 - x0, z1 - z0) * 0.5;

  const tCx = Math.round(midX / TREE_NEAR_CELL_SIZE);
  const tCz = Math.round(midZ / TREE_NEAR_CELL_SIZE);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tree = sampleCellTree(tCx + dx, tCz + dz, TREE_NEAR_CELL_SIZE, TREE_CELL_SALT);
      if (!tree || tree.destroyed || hitSet?.has(tree.id)) continue;
      if (maxY < tree.y || minY > tree.y + tree.height) continue;
      const reach = tree.colliderRadius + bladeRadius + 0.25;
      if (Math.hypot(tree.x - midX, tree.z - midZ) > reach + segHalf + 1.0) continue;
      if (pointToSegDistXZSq(tree.x, tree.z, x0, z0, x1, z1) <= reach * reach) {
        const dX = tree.x - x0;
        const dZ = tree.z - z0;
        const dLen = Math.hypot(dX, dZ) || 1;
        const res = applyDamageToWorldProp({
          id: tree.id,
          kind: 'tree',
          variant: tree.variant,
          x: tree.x,
          y: tree.y,
          z: tree.z,
          scale: tree.scale,
          damage,
          impactDirX: dX / dLen,
          impactDirZ: dZ / dLen,
          hitPointY: midY,
          heavy,
        });
        if (res.damaged) {
          hitSet?.add(tree.id);
          summary.hitCount++;
          summary.hitWoodCount++;
          if (res.destroyedNow) summary.destroyedCount++;
        }
      }
    }
  }

  const sCx = Math.round(midX / STONE_NEAR_CELL_SIZE);
  const sCz = Math.round(midZ / STONE_NEAR_CELL_SIZE);
  for (let dz = -2; dz <= 2; dz++) {
    for (let dx = -2; dx <= 2; dx++) {
      const stone = sampleCellStone(sCx + dx, sCz + dz, STONE_NEAR_CELL_SIZE, STONE_CELL_SALT);
      if (!stone || stone.destroyed || hitSet?.has(stone.id)) continue;
      if (maxY < stone.y || minY > stone.y + stone.height) continue;
      const reach = stone.colliderRadius + bladeRadius + 0.3;
      if (Math.hypot(stone.x - midX, stone.z - midZ) > reach + segHalf + 1.0) continue;
      if (pointToSegDistXZSq(stone.x, stone.z, x0, z0, x1, z1) <= reach * reach) {
        const dX = stone.x - x0;
        const dZ = stone.z - z0;
        const dLen = Math.hypot(dX, dZ) || 1;
        const res = applyDamageToWorldProp({
          id: stone.id,
          kind: 'stone',
          variant: stone.variant,
          x: stone.x,
          y: stone.y,
          z: stone.z,
          scale: stone.scale,
          damage,
          impactDirX: dX / dLen,
          impactDirZ: dZ / dLen,
          hitPointY: midY,
          heavy,
        });
        if (res.damaged) {
          hitSet?.add(stone.id);
          summary.hitCount++;
          summary.hitStoneCount++;
          if (res.destroyedNow) summary.destroyedCount++;
        }
      }
    }
  }

  return summary;
}

/**
 * Checks whether a flying projectile intersects an intact tree trunk or stone formation.
 */
export function findBlockingWorldProp(
  x: number,
  y: number,
  z: number,
  projRadius = 0.65
): { kind: 'tree' | 'stone'; id: string; x: number; y: number; z: number } | null {
  const sCx = Math.round(x / STONE_NEAR_CELL_SIZE);
  const sCz = Math.round(z / STONE_NEAR_CELL_SIZE);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const stone = sampleCellStone(sCx + dx, sCz + dz, STONE_NEAR_CELL_SIZE, STONE_CELL_SALT);
      if (!stone || stone.destroyed) continue;
      if (y < stone.y - projRadius || y > stone.y + stone.height * 0.92 + projRadius) continue;
      const r = stone.colliderRadius * 0.88 + projRadius;
      const dX = x - stone.x;
      const dZ = z - stone.z;
      if (dX * dX + dZ * dZ <= r * r) {
        return { kind: 'stone', id: stone.id, x: stone.x, y, z: stone.z };
      }
    }
  }

  const tCx = Math.round(x / TREE_NEAR_CELL_SIZE);
  const tCz = Math.round(z / TREE_NEAR_CELL_SIZE);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tree = sampleCellTree(tCx + dx, tCz + dz, TREE_NEAR_CELL_SIZE, TREE_CELL_SALT);
      if (!tree || tree.destroyed) continue;
      if (y < tree.y - projRadius || y > tree.y + tree.height * 0.85) continue;
      const r = tree.colliderRadius + projRadius;
      const dX = x - tree.x;
      const dZ = z - tree.z;
      if (dX * dX + dZ * dZ <= r * r) {
        return { kind: 'tree', id: tree.id, x: tree.x, y, z: tree.z };
      }
    }
  }

  return null;
}
