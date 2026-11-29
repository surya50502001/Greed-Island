import { BiomeId, ISLAND_RADIUS, LANDMARKS } from '../domain/world/island';

// Deterministic pseudo-random helper
export function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegmentXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(wx, wz);
  const t = Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

/**
 * Classifies world (x, z) into one of the expanded island's distinct biome regions.
 */
export function getBiomeAt(x: number, z: number): BiomeId {
  const r = Math.hypot(x, z);
  const peakDist = Math.hypot(x - 155, z + 135);
  if (peakDist < 115 || (x > 65 && z < -45)) {
    return 'volcanic';
  }
  const ruinsDist = Math.hypot(x + 145, z + 115);
  if (ruinsDist < 105 || (x < -55 && z < -30)) {
    return 'ruins';
  }
  const shrineDist = Math.hypot(x - 10, z - 175);
  if (shrineDist < 110 || (z > 90 && Math.abs(x) < 120)) {
    return 'forest';
  }
  if (r > ISLAND_RADIUS * 0.64) {
    return 'coastal';
  }
  return 'meadow';
}

/**
 * Computes multi-biome height across the 2.5x expanded island (x, z).
 */
export function getTerrainHeight(x: number, z: number): number {
  const angle = Math.atan2(z, x);
  const coveMod =
    Math.sin(angle * 5 + 0.4) * 16 +
    Math.cos(angle * 3 - 0.8) * 10;
  const distFromCenter = Math.hypot(x, z);
  const effectiveRadius = ISLAND_RADIUS - 12 + coveMod;

  // Island coastline falloff into deep ocean
  const islandMask =
    1 - smoothstep(effectiveRadius * 0.72, effectiveRadius, distFromCenter);
  if (islandMask <= 0.001) {
    return -5.8;
  }

  // Multi-octave rolling hills
  let h =
    Math.sin(x * 0.018) * Math.cos(z * 0.018) * 4.4 +
    Math.sin(x * 0.044 + 1.1) * Math.sin(z * 0.041 + 0.5) * 1.9 +
    Math.cos((x - z) * 0.013) * 2.6 +
    2.4;

  // 1. Starting Meadow & Walled Town Hub (0, 0)
  const plazaDist = Math.hypot(x, z);
  const plazaFlatten = 1 - smoothstep(14, 34, plazaDist);
  h = h * (1 - plazaFlatten) + 1.6 * plazaFlatten;

  // 2. Ancient Ruin Valley (-145, -115): scenic sunken mossy terrace
  const ruinsDist = Math.hypot(x + 145, z + 115);
  const ruinsValley = 1 - smoothstep(22, 68, ruinsDist);
  h = h * (1 - ruinsValley * 0.45) + 4.8 * (ruinsValley * 0.45);
  const ruinsFlatten = 1 - smoothstep(16, 32, ruinsDist);
  h = h * (1 - ruinsFlatten) + 4.6 * ruinsFlatten;

  // 3. Volcanic Crags & Crystal Peak (155, -135): dramatic alpine basalt ridge
  const peakDist = Math.hypot(x - 155, z + 135);
  const cragNoise =
    Math.abs(Math.sin(x * 0.055) * Math.cos(z * 0.052)) * 3.8 *
    (1 - smoothstep(32, 95, peakDist));
  const peakBoost = (1 - smoothstep(0, 88, peakDist)) * 31.5;
  const peakPlateau = 1 - smoothstep(8, 20, peakDist);
  h += peakBoost + cragNoise;
  h = h * (1 - peakPlateau * 0.65) + 33.0 * (peakPlateau * 0.65);

  // 4. Forest Shrine (10, 175): sheltered emerald basin
  const shrineDist = Math.hypot(x - 10, z - 175);
  const shrineFlatten = 1 - smoothstep(14, 32, shrineDist);
  h = h * (1 - shrineFlatten) + 3.2 * shrineFlatten;

  // 5. Western Coastal Cliffs (-165, 125): elevated ocean overlook
  const cliffWDist = Math.hypot(x + 165, z - 125);
  const cliffWBoost = (1 - smoothstep(14, 52, cliffWDist)) * 9.5;
  const cliffWFlatten = 1 - smoothstep(12, 26, cliffWDist);
  h += cliffWBoost;
  h = h * (1 - cliffWFlatten * 0.65) + 10.6 * (cliffWFlatten * 0.65);

  // 6. Eastern Coastal Overlook / Sunspire Harbor (175, 115)
  const cliffEDist = Math.hypot(x - 175, z - 115);
  const cliffEBoost = (1 - smoothstep(14, 50, cliffEDist)) * 7.8;
  const cliffEFlatten = 1 - smoothstep(12, 26, cliffEDist);
  h += cliffEBoost;
  h = h * (1 - cliffEFlatten * 0.65) + 8.8 * (cliffEFlatten * 0.65);

  // Smooth coastline blend
  const baseCoast = -4.8;
  return baseCoast + (h - baseCoast) * islandMask;
}

/**
 * Returns the walkable ground height at world (x, z), accounting for
 * raised landmark platforms across the expanded island.
 */
export function getGroundHeight(x: number, z: number): number {
  let y = getTerrainHeight(x, z);

  // Starting Plaza (0, 0): outer dais & inner dais
  const plazaDist = Math.hypot(x, z);
  if (plazaDist <= 6.35) {
    y = Math.max(y, getTerrainHeight(0, 0) + 0.56);
  } else if (plazaDist <= 10.0) {
    y = Math.max(y, getTerrainHeight(0, 0) + 0.45);
  }

  // Ancient Ruins (-145, -115): octagonal stone floor (r <= 11.5)
  if (Math.hypot(x + 145, z + 115) <= 11.5) {
    y = Math.max(y, getTerrainHeight(-145, -115) + 0.35);
  }

  // Forest Shrine (10, 175): stone sanctuary dais (r <= 8.85)
  if (Math.hypot(x - 10, z - 175) <= 8.85) {
    y = Math.max(y, getTerrainHeight(10, 175) + 0.36);
  }

  // Emerald Cliffs (-165, 125) & Sunspire Harbor (175, 115) stone overlooks
  if (Math.hypot(x + 165, z - 125) <= 8.2) {
    y = Math.max(y, getTerrainHeight(-165, 125) + 0.32);
  }
  if (Math.hypot(x - 175, z - 115) <= 8.2) {
    y = Math.max(y, getTerrainHeight(175, 115) + 0.32);
  }

  return y;
}

function mixColor(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

/** Multi-octave deterministic spatial noise in [-1, 1] */
function fbmTint(x: number, z: number): number {
  return (
    Math.sin(x * 0.045 + z * 0.032) * 0.52 +
    Math.sin(x * 0.11 - z * 0.095) * 0.31 +
    Math.cos(x * 0.24 + z * 0.19) * 0.17
  );
}

/**
 * Multi-octave biome, dirt-pathway, steep-cliff rock, volcanic crag, and coastal sand
 * vertex tinting designed to eliminate flat repetitive ground tiling.
 */
export function getTerrainColor(x: number, z: number, y: number): [number, number, number] {
  const n = fbmTint(x, z) * 0.085;

  // Base bright sunlit meadow grass (matches reference screen recording)
  let col: [number, number, number] = [0.62 + n, 0.90 + n * 0.7, 0.44 + n * 0.5];

  // Emerald Forest Shrine region (10, 175) deeper moss green
  const forestDist = Math.hypot(x - 10, z - 175);
  const forestBlend = 1 - smoothstep(28, 115, forestDist);
  col = mixColor(col, [0.40 + n, 0.72 + n * 0.6, 0.44], forestBlend);

  // Ancient Ruin Valley (-145, -115) olive/mossy turf + weathered earth
  const ruinsDist = Math.hypot(x + 145, z + 115);
  const ruinsBiome = 1 - smoothstep(24, 105, ruinsDist);
  col = mixColor(col, [0.58 + n, 0.74 + n * 0.5, 0.48], ruinsBiome * 0.72);
  const ruinsPlaza = 1 - smoothstep(10, 22, ruinsDist);
  col = mixColor(col, [0.74, 0.75, 0.69], ruinsPlaza);

  // Volcanic Crags & Crystal Peak (155, -135) charcoal basalt + warm ash streaks
  const volDist = Math.hypot(x - 155, z + 135);
  const volBiome = 1 - smoothstep(32, 112, volDist);
  const ashColor: [number, number, number] = [0.46 + n * 0.5, 0.40 + n * 0.3, 0.38];
  col = mixColor(col, ashColor, volBiome * 0.82);

  // Dirt footpaths radiating from Starting Plaza (0, 0) to major landmarks
  const pathWidth = 4.2 + Math.sin(x * 0.09 + z * 0.09) * 1.1;
  const dRuins = distToSegmentXZ(x, z, 0, 0, -145, -115);
  const dForest = distToSegmentXZ(x, z, 0, 0, 10, 175);
  const dPeak = distToSegmentXZ(x, z, 0, 0, 155, -135);
  const dCliffW = distToSegmentXZ(x, z, 0, 0, -165, 125);
  const dCliffE = distToSegmentXZ(x, z, 0, 0, 175, 115);
  const minPathDist = Math.min(dRuins, dForest, dPeak, dCliffW, dCliffE);
  const pathBlend = (1 - smoothstep(1.6, pathWidth, minPathDist)) * smoothstep(-0.2, 1.5, y);
  col = mixColor(col, [0.84 + n * 0.4, 0.74 + n * 0.4, 0.56 + n * 0.3], pathBlend * 0.75);

  // Starting Plaza warm stone pathway hub
  const plazaDist = Math.hypot(x, z);
  const plazaBlend = 1 - smoothstep(14, 28, plazaDist);
  col = mixColor(col, [0.90, 0.87, 0.79], plazaBlend);

  // Steep slope rock cliff exposure (computed cleanly via finite differences)
  const hDx = getTerrainHeight(x + 2.0, z) - y;
  const hDz = getTerrainHeight(x, z + 2.0) - y;
  const slope = Math.hypot(hDx, hDz) * 0.5;
  const cliffRockBlend = smoothstep(0.32, 0.68, slope);
  const cliffCol: [number, number, number] =
    volBiome > 0.35 ? [0.42, 0.40, 0.44] : [0.64, 0.62, 0.59];
  col = mixColor(col, cliffCol, cliffRockBlend * 0.9);

  // High altitude alpine rock & frost near Crystal Peak summit
  const rockAlt = smoothstep(14.0, 22.0, y + n * 16.0);
  col = mixColor(col, [0.62, 0.63, 0.68], rockAlt * 0.82);
  const frostAlt = smoothstep(25.0, 31.5, y + n * 12.0);
  col = mixColor(col, [0.92, 0.95, 1.0], frostAlt);

  // Sandy coastal beaches near ocean line
  const sandBlend = 1 - smoothstep(-1.15, 0.75, y + n * 5.0);
  col = mixColor(col, [0.95, 0.89, 0.70], sandBlend);

  return col;
}

export function isNearLandmark(x: number, z: number, extraPadding = 4): boolean {
  for (const lm of LANDMARKS) {
    if (Math.hypot(x - lm.x, z - lm.z) < lm.radius + extraPadding) {
      return true;
    }
  }
  return false;
}

export interface PropPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  variant: number;
}

export interface WorldPropsData {
  trees: PropPlacement[];
  bushes: PropPlacement[];
  grassTufts: PropPlacement[];
  flowers: PropPlacement[];
  plants: PropPlacement[];
  fallenLogs: PropPlacement[];
  rocks: PropPlacement[];
  ruinColumns: PropPlacement[];
}

export function generateWorldProps(): WorldPropsData {
  const rand = seededRandom(42077);
  const trees: PropPlacement[] = [];
  const bushes: PropPlacement[] = [];
  const grassTufts: PropPlacement[] = [];
  const flowers: PropPlacement[] = [];
  const plants: PropPlacement[] = [];
  const fallenLogs: PropPlacement[] = [];
  const rocks: PropPlacement[] = [];
  const ruinColumns: PropPlacement[] = [];

  // 1. Trees across biomes (broadleaf, pine, birch, willow)
  for (let i = 0; i < 950 && trees.length < 340; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 22 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.74 - 22);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    if (isNearLandmark(x, z, 4.0)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.35 || y > 17.5) continue;

    const biome = getBiomeAt(x, z);
    if (biome === 'volcanic' && rand() < 0.72) continue;

    const variant =
      biome === 'volcanic' || y > 9.5
        ? 2 // PineTree_1
        : biome === 'forest'
          ? rand() > 0.6
            ? 4 // Willow_1
            : Math.floor(rand() * 3)
          : Math.floor(rand() * 4);

    trees.push({
      x,
      y,
      z,
      scale: 0.95 + rand() * 0.85,
      rotation: rand() * Math.PI * 2,
      variant,
    });
  }

  // Lush willow/broadleaf ring framing Forest Shrine (10, 175)
  for (let i = 0; i < 42; i++) {
    const angle = (i / 42) * Math.PI * 2 + (rand() - 0.5) * 0.16;
    const radius = 24 + rand() * 24;
    const x = 10 + Math.cos(angle) * radius;
    const z = 175 + Math.sin(angle) * radius;
    const y = getTerrainHeight(x, z);
    if (y < 0.25) continue;

    trees.push({
      x,
      y,
      z,
      scale: 1.05 + rand() * 0.75,
      rotation: rand() * Math.PI * 2,
      variant: rand() > 0.55 ? 4 : Math.floor(rand() * 2),
    });
  }

  // 2. Bushes & berry shrubs
  for (let i = 0; i < 650 && bushes.length < 260; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 20 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.73 - 20);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 1.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.15 || y > 12.5) continue;
    if (getBiomeAt(x, z) === 'volcanic' && rand() < 0.7) continue;

    bushes.push({
      x,
      y,
      z,
      scale: 0.8 + rand() * 0.7,
      rotation: rand() * Math.PI * 2,
      variant: rand() > 0.58 ? 1 : 0,
    });
  }

  // 3. Dense wind-swaying grass tufts across meadows, forest & ruin valley (GPU instanced)
  for (let i = 0; i < 1650 && grassTufts.length < 900; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 16 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.74 - 16);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 0.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.1 || y > 13.0) continue;
    if (getBiomeAt(x, z) === 'volcanic' && rand() < 0.8) continue;

    grassTufts.push({
      x,
      y,
      z,
      scale: 0.85 + rand() * 0.9,
      rotation: rand() * Math.PI * 2,
      variant: 0,
    });
  }

  // 4. Wildflowers in Starting Meadow, Ancient Ruin Valley, and Forest glades
  for (let i = 0; i < 950 && flowers.length < 480; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 15 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.70 - 15);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 0.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.25 || y > 10.5) continue;
    if (getBiomeAt(x, z) === 'volcanic') continue;

    flowers.push({
      x,
      y,
      z,
      scale: 0.85 + rand() * 0.75,
      rotation: rand() * Math.PI * 2,
      variant: 0,
    });
  }

  // 5. Ferns & undergrowth plants
  for (let i = 0; i < 460 && plants.length < 220; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 18 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.73 - 18);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 1.0)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.2 || y > 11.5) continue;

    plants.push({
      x,
      y,
      z,
      scale: 0.8 + rand() * 0.7,
      rotation: rand() * Math.PI * 2,
      variant: 0,
    });
  }

  // 6. Fallen mossy logs & stumps
  for (let i = 0; i < 160 && fallenLogs.length < 64; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 24 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.70 - 24);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 3)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.3 || y > 10.0) continue;
    if (getBiomeAt(x, z) === 'volcanic') continue;

    fallenLogs.push({
      x,
      y,
      z,
      scale: 0.9 + rand() * 0.55,
      rotation: rand() * Math.PI * 2,
      variant: rand() > 0.45 ? 0 : 1,
    });
  }

  // 7. Rocks & boulders (heavier density in Volcanic Crags & Coastal Cliffs)
  for (let i = 0; i < 520 && rocks.length < 220; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 22 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.80 - 22);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (Math.hypot(x, z) < 22) continue;
    const y = getTerrainHeight(x, z);
    if (y < -0.5) continue;

    const biome = getBiomeAt(x, z);
    const variant =
      biome === 'volcanic' || y > 12
        ? Math.floor(rand() * 2) // Rock_1 / Rock_3
        : Math.floor(rand() * 4);

    rocks.push({
      x,
      y,
      z,
      scale: 0.85 + rand() * 1.7,
      rotation: rand() * Math.PI * 2,
      variant,
    });
  }

  // 8. Scattered ancient weathered columns & pillars across Ancient Ruin Valley (-145, -115)
  for (let i = 0; i < 48; i++) {
    const a = rand() * Math.PI * 2;
    const r = 24 + rand() * 68;
    const x = -145 + Math.cos(a) * r;
    const z = -115 + Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 0.5) continue;

    ruinColumns.push({
      x,
      y,
      z,
      scale: 0.95 + rand() * 0.5,
      rotation: rand() * Math.PI * 2,
      variant: Math.floor(rand() * 3), // 0: Column, 1: Column_Broken, 2: Column_Broken2
    });
  }

  return {
    trees,
    bushes,
    grassTufts,
    flowers,
    plants,
    fallenLogs,
    rocks,
    ruinColumns,
  };
}
