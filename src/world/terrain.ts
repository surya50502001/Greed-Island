import { BiomeId, ISLAND_RADIUS, LANDMARKS, WATER_LEVEL } from '../domain/world/island';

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

/** Connected continental road network linking all 9 towns & 3 combat arenas. */
export const TRADE_ROADS: Array<[number, number, number, number]> = [
  [0, 0, -320, 260], // Antokiba -> Masadora (river crossing at (-133, 108))
  [-320, 260, -560, 120], // Masadora -> Emerald Cliffs
  [0, 0, 175, -140], // Antokiba -> Grand Duel Colosseum
  [175, -140, 410, 40], // Grand Duel Colosseum -> Dorias Village
  [175, -140, 320, -280], // Grand Duel Colosseum -> Crimson Crucible Arena
  [320, -280, 490, -390], // Crimson Crucible -> Crystal Peak
  [0, 0, 410, 40], // Antokiba -> Dorias Village
  [410, 40, 520, 310], // Dorias -> Soufrabi Port
  [0, 0, -290, -290], // Antokiba -> Sunken Ruins Arena (river crossing at (-208, -208))
  [-290, -290, -220, -490], // Sunken Ruins Arena -> Rubicuta Ruins
  [-290, -290, -480, -340], // Sunken Ruins Arena -> Limeiro Fortress
  [0, 0, 35, 510], // Antokiba -> Aiai Forest Shrine
];

/** Graded stone river crossings so trade roads stay dry & walkable above WATER_LEVEL. */
export const BRIDGE_CROSSINGS = [
  { x: -133, z: 108, dx: -320, dz: 260 },
  { x: -208, z: -208, dx: -290, dz: -290 },
] as const;

/** Distance to the sinuous Greed Island River winding past Antokiba's western gates to the southern coast. */
function riverDistance(x: number, z: number): number {
  const riverCenterX =
    -155 +
    Math.sin(z * 0.0052) * 58 +
    Math.cos(z * 0.0115 + 0.7) * 24 +
    (z > 320 ? -(z - 320) * 0.14 : 0);
  if (z < -680 || z > 840) return 9999;
  return Math.abs(x - riverCenterX);
}

export function getMinRoadDistance(x: number, z: number): number {
  let minDist = 9999;
  for (const [ax, az, bx, bz] of TRADE_ROADS) {
    const d = distToSegmentXZ(x, z, ax, az, bx, bz);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

export function getRoadProximity(x: number, z: number): number {
  const roadWidth = 6.5 + Math.sin(x * 0.04 + z * 0.04) * 1.4;
  return 1 - smoothstep(2.4, roadWidth, getMinRoadDistance(x, z));
}

export function getPlazaProximity(x: number, z: number): number {
  const nearestTownPad = Math.min(
    Math.hypot(x, z),
    Math.hypot(x + 320, z - 260),
    Math.hypot(x - 520, z - 310),
    Math.hypot(x + 480, z + 340),
    Math.hypot(x - 410, z - 40),
    Math.hypot(x - 175, z + 140), // Grand Duel Colosseum
    Math.hypot(x - 320, z + 280), // Crimson Crucible
    Math.hypot(x + 290, z + 290) // Sunken Ruins Arena
  );
  return 1 - smoothstep(24, 46, nearestTownPad);
}

/**
 * Classifies world (x, z) into one of the expanded Greed Island continent biomes.
 */
export function getBiomeAt(x: number, z: number): BiomeId {
  const r = Math.hypot(x, z);
  const peakDist = Math.hypot(x - 490, z + 390);
  if (peakDist < 260 || (x > 220 && z < -180)) {
    return 'volcanic';
  }
  const limeiroDist = Math.hypot(x + 480, z + 340);
  const rubicutaDist = Math.hypot(x + 220, z + 490);
  const sunkenDist = Math.hypot(x + 290, z + 290);
  if (limeiroDist < 220 || rubicutaDist < 230 || sunkenDist < 140 || (x < -120 && z < -180)) {
    return 'ruins';
  }
  const shrineDist = Math.hypot(x - 35, z - 510);
  if (shrineDist < 250 || (z > 280 && x > -180 && x < 280)) {
    return 'forest';
  }
  if (r > ISLAND_RADIUS * 0.68) {
    return 'coastal';
  }
  return 'meadow';
}

/**
 * Computes multi-biome height across the expanded Greed Island continent (ISLAND_RADIUS = 920),
 * sculpting smooth terraces for 9 towns, 3 combat arenas, and 2 stone river crossing causeways.
 */
export function getTerrainHeight(x: number, z: number): number {
  const angle = Math.atan2(z, x);
  const coveMod =
    Math.sin(angle * 5 + 0.4) * 44 +
    Math.cos(angle * 3 - 0.8) * 28 +
    Math.sin(angle * 9 + 1.2) * 14;
  const distFromCenter = Math.hypot(x, z);
  const effectiveRadius = ISLAND_RADIUS - 28 + coveMod;

  const islandMask =
    1 - smoothstep(effectiveRadius * 0.76, effectiveRadius, distFromCenter);
  if (islandMask <= 0.001) {
    return -6.2;
  }

  let h =
    Math.sin(x * 0.0068) * Math.cos(z * 0.0065) * 9.5 +
    Math.sin(x * 0.017 + 1.1) * Math.sin(z * 0.016 + 0.5) * 4.2 +
    Math.cos((x - z) * 0.0048) * 5.4 +
    4.6;

  // 1. Antokiba (Hometown) (0, 0): expansive flat walled city terrace + gentle central apron
  const antokibaDist = Math.hypot(x, z);
  const antokibaFlatten = 1 - smoothstep(46, 78, antokibaDist);
  h = h * (1 - antokibaFlatten) + 2.0 * antokibaFlatten;
  const antokibaCenterApron = (1 - smoothstep(6.5, 13.5, antokibaDist)) * 0.35;
  h += antokibaCenterApron;

  // 2. Masadora (-320, 260)
  const masadoraDist = Math.hypot(x + 320, z - 260);
  const masadoraFlatten = 1 - smoothstep(42, 74, masadoraDist);
  h = h * (1 - masadoraFlatten) + 3.2 * masadoraFlatten;

  // 3. Soufrabi Port (520, 310)
  const soufrabiDist = Math.hypot(x - 520, z - 310);
  const soufrabiBoost = (1 - smoothstep(32, 95, soufrabiDist)) * 2.2;
  const soufrabiFlatten = 1 - smoothstep(38, 66, soufrabiDist);
  h = (h + soufrabiBoost) * (1 - soufrabiFlatten) + 4.2 * soufrabiFlatten;

  // 4. Limeiro Fortress (-480, -340)
  const limeiroDist = Math.hypot(x + 480, z + 340);
  const limeiroBoost = (1 - smoothstep(42, 130, limeiroDist)) * 10.5;
  const limeiroFlatten = 1 - smoothstep(38, 68, limeiroDist);
  h = (h + limeiroBoost) * (1 - limeiroFlatten) + 14.5 * limeiroFlatten;

  // 5. Crystal Peak (490, -390): towering alpine volcanic massif
  const peakDist = Math.hypot(x - 490, z + 390);
  const cragNoise =
    Math.abs(Math.sin(x * 0.028) * Math.cos(z * 0.026)) *
    7.5 *
    (1 - smoothstep(60, 220, peakDist));
  const peakBoost = (1 - smoothstep(0, 230, peakDist)) * 58.0;
  const peakPlateau = 1 - smoothstep(18, 42, peakDist);
  h += peakBoost + cragNoise;
  h = h * (1 - peakPlateau * 0.72) + 65.0 * (peakPlateau * 0.72);

  // 6. Aiai Forest Shrine (35, 510)
  const forestDist = Math.hypot(x - 35, z - 510);
  const forestFlatten = 1 - smoothstep(30, 62, forestDist);
  h = h * (1 - forestFlatten) + 3.5 * forestFlatten;

  // 7. Rubicuta Ruins (-220, -490)
  const ruinsDist = Math.hypot(x + 220, z + 490);
  const ruinsFlatten = 1 - smoothstep(34, 68, ruinsDist);
  h = h * (1 - ruinsFlatten) + 6.0 * ruinsFlatten;

  // 8. Emerald Cliffs (-560, 120)
  const cliffWDist = Math.hypot(x + 560, z - 120);
  const cliffWBoost = (1 - smoothstep(32, 110, cliffWDist)) * 12.0;
  const cliffWFlatten = 1 - smoothstep(26, 54, cliffWDist);
  h = (h + cliffWBoost) * (1 - cliffWFlatten) + 16.0 * cliffWFlatten;

  // 9. Dorias Village (410, 40)
  const doriasDist = Math.hypot(x - 410, z - 40);
  const doriasFlatten = 1 - smoothstep(30, 58, doriasDist);
  h = h * (1 - doriasFlatten) + 4.5 * doriasFlatten;

  // 10. Grand Duel Colosseum (175, -140): flat combat floor + gently sloped spectator berm
  const colDist = Math.hypot(x - 175, z + 140);
  const colFlatten = 1 - smoothstep(38, 62, colDist);
  const spectatorBerm =
    smoothstep(23, 29, colDist) * (1 - smoothstep(33, 42, colDist)) * 2.8;
  h = h * (1 - colFlatten) + (2.6 + spectatorBerm) * colFlatten;

  // 11. Crimson Crucible Arena (320, -280): elevated volcanic battle plateau
  const crucDist = Math.hypot(x - 320, z + 280);
  const crucFlatten = 1 - smoothstep(24, 52, crucDist);
  h = h * (1 - crucFlatten) + 11.5 * crucFlatten;

  // 12. Sunken Ruins Arena (-290, -290): recessed ancient temple arena floor
  const sunkDist = Math.hypot(x + 290, z + 290);
  const sunkFlatten = 1 - smoothstep(22, 48, sunkDist);
  h = h * (1 - sunkFlatten) + 3.2 * sunkFlatten;

  // Winding Greed Island River Gorge (carves down to -2.65m, keeping bridges dry above WATER_LEVEL=-1.6)
  const rDist = riverDistance(x, z);
  const bridgeDist = Math.min(
    Math.hypot(x - BRIDGE_CROSSINGS[0].x, z - BRIDGE_CROSSINGS[0].z),
    Math.hypot(x - BRIDGE_CROSSINGS[1].x, z - BRIDGE_CROSSINGS[1].z)
  );
  const bridgeMask = 1 - smoothstep(14, 34, bridgeDist);
  if (rDist < 38 && antokibaDist > 74 && masadoraDist > 68 && ruinsDist > 60 && sunkDist > 48) {
    const channel = (1 - smoothstep(10, 36, rDist)) * (1 - bridgeMask);
    h = h * (1 - channel) + -2.65 * channel;
  }

  // Ensure both river bridge causeways are cleanly graded above water
  if (bridgeMask > 0.01) {
    h = Math.max(h, -0.5 + bridgeMask * 2.7);
  }

  const baseCoast = -5.2;
  return baseCoast + (h - baseCoast) * islandMask;
}

/**
 * Returns the smoothly sculpted walkable ground height at world (x, z).
 */
export function getGroundHeight(x: number, z: number): number {
  return getTerrainHeight(x, z);
}

/**
 * Computes unit terrain surface normal at world (x, z) via central differences.
 */
export function getTerrainNormal(
  x: number,
  z: number,
  out: { x: number; y: number; z: number } = { x: 0, y: 1, z: 0 }
): { x: number; y: number; z: number } {
  const eps = 0.45;
  const hL = getGroundHeight(x - eps, z);
  const hR = getGroundHeight(x + eps, z);
  const hD = getGroundHeight(x, z - eps);
  const hU = getGroundHeight(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const invLen = 1 / Math.hypot(nx, ny, nz);
  out.x = nx * invLen;
  out.y = ny * invLen;
  out.z = nz * invLen;
  return out;
}

export function getWaterSurfaceY(x: number, z: number, timeSec = 0): number {
  return (
    WATER_LEVEL +
    Math.sin(x * 0.035 + timeSec * 1.15) * 0.18 +
    Math.cos(z * 0.042 + timeSec * 0.92) * 0.15
  );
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

function fbmTint(x: number, z: number): number {
  return (
    Math.sin(x * 0.022 + z * 0.017) * 0.52 +
    Math.sin(x * 0.055 - z * 0.049) * 0.31 +
    Math.cos(x * 0.13 + z * 0.11) * 0.17
  );
}

/**
 * Returns normalized 4-channel PBR texture splat weights [grass, forest, rock, cobble]
 * for GLSL multi-texture blending across terrain vertices.
 */
export function getTerrainSplatWeights(
  x: number,
  z: number,
  y: number
): [number, number, number, number] {
  const forestDist = Math.hypot(x - 35, z - 510);
  const forestW = (1 - smoothstep(45, 250, forestDist)) * 0.88;

  const hDx = getTerrainHeight(x + 3.0, z) - y;
  const hDz = getTerrainHeight(x, z + 3.0) - y;
  const slope = Math.hypot(hDx, hDz) * 0.34;
  const volDist = Math.hypot(x - 490, z + 390);
  const volW = 1 - smoothstep(55, 250, volDist);
  const altRockW = smoothstep(22.0, 38.0, y);
  const slopeRockW = smoothstep(0.24, 0.54, slope);
  const rockW = Math.min(1, Math.max(slopeRockW, altRockW * 0.85, volW * 0.72));

  const roadW = getRoadProximity(x, z) * smoothstep(-0.3, 1.4, y);
  const plazaW = getPlazaProximity(x, z);
  const cobbleW = Math.min(1, Math.max(roadW * 0.85, plazaW * 0.92));

  const wCobble = cobbleW;
  const wRock = rockW * (1 - wCobble * 0.7);
  const wForest = forestW * (1 - wCobble) * (1 - wRock * 0.8);
  const wGrass = Math.max(0.05, 1 - wCobble - wRock - wForest);
  const sum = wGrass + wForest + wRock + wCobble;
  return [wGrass / sum, wForest / sum, wRock / sum, wCobble / sum];
}

/**
 * Multi-octave biome, trade-road, plaza cobble, steep-cliff rock, volcanic crag,
 * and coastal sand vertex tinting across the expanded continent.
 */
export function getTerrainColor(x: number, z: number, y: number): [number, number, number] {
  const n = fbmTint(x, z) * 0.085;

  let col: [number, number, number] = [0.58 + n, 0.87 + n * 0.7, 0.42 + n * 0.5];

  const forestDist = Math.hypot(x - 35, z - 510);
  const forestBlend = 1 - smoothstep(45, 250, forestDist);
  col = mixColor(col, [0.36 + n, 0.68 + n * 0.6, 0.41], forestBlend);

  const ruinsDist = Math.min(
    Math.hypot(x + 220, z + 490),
    Math.hypot(x + 480, z + 340),
    Math.hypot(x + 290, z + 290)
  );
  const ruinsBiome = 1 - smoothstep(45, 240, ruinsDist);
  col = mixColor(col, [0.56 + n, 0.72 + n * 0.5, 0.47], ruinsBiome * 0.74);

  const volDist = Math.hypot(x - 490, z + 390);
  const volBiome = 1 - smoothstep(55, 260, volDist);
  col = mixColor(col, [0.43 + n * 0.5, 0.38 + n * 0.3, 0.36], volBiome * 0.85);

  const roadBlend = getRoadProximity(x, z) * smoothstep(-0.2, 1.4, y);
  col = mixColor(col, [0.84 + n * 0.4, 0.78 + n * 0.35, 0.66 + n * 0.3], roadBlend * 0.82);

  const townPadBlend = getPlazaProximity(x, z);
  col = mixColor(col, [0.88, 0.85, 0.78], townPadBlend * 0.78);

  const hDx = getTerrainHeight(x + 3.0, z) - y;
  const hDz = getTerrainHeight(x, z + 3.0) - y;
  const slope = Math.hypot(hDx, hDz) * 0.34;
  const cliffRockBlend = smoothstep(0.28, 0.62, slope);
  const cliffCol: [number, number, number] =
    volBiome > 0.35 ? [0.42, 0.40, 0.44] : [0.64, 0.62, 0.59];
  col = mixColor(col, cliffCol, cliffRockBlend * 0.9);

  const rockAlt = smoothstep(26.0, 40.0, y + n * 18.0);
  col = mixColor(col, [0.62, 0.63, 0.69], rockAlt * 0.82);
  const frostAlt = smoothstep(46.0, 58.0, y + n * 14.0);
  col = mixColor(col, [0.93, 0.96, 1.0], frostAlt);

  const sandBlend = 1 - smoothstep(-1.2, 0.95, y + n * 5.0);
  col = mixColor(col, [0.93, 0.87, 0.68], sandBlend);

  return col;
}

export function isNearLandmark(x: number, z: number, extraPadding = 8): boolean {
  for (const lm of LANDMARKS) {
    if (Math.hypot(x - lm.x, z - lm.z) < lm.radius + extraPadding) {
      return true;
    }
  }
  return false;
}

export function isOnRoadOrBridge(x: number, z: number, padding = 4.5): boolean {
  if (getMinRoadDistance(x, z) < padding) return true;
  for (const b of BRIDGE_CROSSINGS) {
    if (Math.hypot(x - b.x, z - b.z) < 22) return true;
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

  // 1. Clustered forest groves + continent trees (keeping roads, towns & arenas clear)
  const groveCenters: Array<[number, number, number]> = [
    [-190, 40, 85],
    [160, 220, 95],
    [-80, -240, 80],
    [240, 120, 75],
    [-410, 40, 90],
    [180, 440, 95],
    [-210, 450, 90],
    [320, 460, 80],
    [-380, -140, 75],
    [360, -160, 70],
  ];

  // Dense grove clusters
  for (const [gx, gz, gRadius] of groveCenters) {
    for (let i = 0; i < 65; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * gRadius;
      const x = gx + Math.cos(a) * r;
      const z = gz + Math.sin(a) * r;
      if (isNearLandmark(x, z, 14) || isOnRoadOrBridge(x, z, 7.5)) continue;
      const y = getTerrainHeight(x, z);
      if (y < 0.5 || y > 32.0) continue;
      const biome = getBiomeAt(x, z);
      trees.push({
        x,
        y,
        z,
        scale: 1.05 + rand() * 1.2,
        rotation: rand() * Math.PI * 2,
        variant: biome === 'forest' ? (rand() > 0.5 ? 4 : Math.floor(rand() * 3)) : Math.floor(rand() * 4),
      });
    }
  }

  // Continental woodland & valley trees
  for (let i = 0; i < 3200 && trees.length < 1850; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 72 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.77 - 72);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    if (isNearLandmark(x, z, 14) || isOnRoadOrBridge(x, z, 7.2)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.45 || y > 35.0) continue;

    const biome = getBiomeAt(x, z);
    if (biome === 'volcanic' && rand() < 0.74) continue;

    const variant =
      biome === 'volcanic' || y > 18.0
        ? 2
        : biome === 'forest'
          ? rand() > 0.56
            ? 4
            : Math.floor(rand() * 3)
          : Math.floor(rand() * 4);

    trees.push({
      x,
      y,
      z,
      scale: 1.05 + rand() * 1.15,
      rotation: rand() * Math.PI * 2,
      variant,
    });
  }

  // Dense sacred grove framing Aiai Forest Shrine (35, 510)
  for (let i = 0; i < 96; i++) {
    const angle = (i / 96) * Math.PI * 2 + (rand() - 0.5) * 0.14;
    const radius = 42 + rand() * 68;
    const x = 35 + Math.cos(angle) * radius;
    const z = 510 + Math.sin(angle) * radius;
    if (isOnRoadOrBridge(x, z, 6.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.35) continue;

    trees.push({
      x,
      y,
      z,
      scale: 1.15 + rand() * 0.95,
      rotation: rand() * Math.PI * 2,
      variant: rand() > 0.5 ? 4 : Math.floor(rand() * 2),
    });
  }

  // 2. Bushes & berry shrubs
  for (let i = 0; i < 2200 && bushes.length < 960; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 56 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.75 - 56);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 8) || isOnRoadOrBridge(x, z, 5.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.25 || y > 24.0) continue;
    if (getBiomeAt(x, z) === 'volcanic' && rand() < 0.72) continue;

    bushes.push({
      x,
      y,
      z,
      scale: 0.85 + rand() * 0.85,
      rotation: rand() * Math.PI * 2,
      variant: rand() > 0.58 ? 1 : 0,
    });
  }

  // 3. GPU-instanced wind-swaying grass tufts
  for (let i = 0; i < 6500 && grassTufts.length < 3600; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 48 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.75 - 48);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 5) || isOnRoadOrBridge(x, z, 4.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.2 || y > 22.0) continue;
    if (getBiomeAt(x, z) === 'volcanic' && rand() < 0.82) continue;

    grassTufts.push({
      x,
      y,
      z,
      scale: 0.95 + rand() * 1.15,
      rotation: rand() * Math.PI * 2,
      variant: 0,
    });
  }

  // 4. Wildflowers across meadows & forest clearings
  for (let i = 0; i < 3200 && flowers.length < 1550; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 48 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.72 - 48);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 5) || isOnRoadOrBridge(x, z, 4.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.3 || y > 18.0) continue;
    if (getBiomeAt(x, z) === 'volcanic') continue;

    flowers.push({
      x,
      y,
      z,
      scale: 0.9 + rand() * 0.85,
      rotation: rand() * Math.PI * 2,
      variant: 0,
    });
  }

  // 5. Ferns & undergrowth
  for (let i = 0; i < 1400 && plants.length < 620; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 50 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.74 - 50);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 6) || isOnRoadOrBridge(x, z, 5.0)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.25 || y > 19.0) continue;

    plants.push({
      x,
      y,
      z,
      scale: 0.85 + rand() * 0.8,
      rotation: rand() * Math.PI * 2,
      variant: 0,
    });
  }

  // 6. Fallen mossy logs & stumps
  for (let i = 0; i < 480 && fallenLogs.length < 190; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 64 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.72 - 64);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 10) || isOnRoadOrBridge(x, z, 6.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.35 || y > 18.0) continue;
    if (getBiomeAt(x, z) === 'volcanic') continue;

    fallenLogs.push({
      x,
      y,
      z,
      scale: 1.0 + rand() * 0.65,
      rotation: rand() * Math.PI * 2,
      variant: rand() > 0.45 ? 0 : 1,
    });
  }

  // 7. Rocks & boulders
  for (let i = 0; i < 1800 && rocks.length < 740; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 60 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.80 - 60);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 8) || isOnRoadOrBridge(x, z, 6.5)) continue;
    const y = getTerrainHeight(x, z);
    if (y < -0.4) continue;

    const biome = getBiomeAt(x, z);
    const variant =
      biome === 'volcanic' || y > 22
        ? Math.floor(rand() * 2)
        : Math.floor(rand() * 4);

    rocks.push({
      x,
      y,
      z,
      scale: 1.0 + rand() * 2.2,
      rotation: rand() * Math.PI * 2,
      variant,
    });
  }

  // 8. Scattered ancient columns spanning Rubicuta, Limeiro & Sunken Ruins Arena
  for (let i = 0; i < 180; i++) {
    const hub =
      i < 60
        ? { x: -220, z: -490 }
        : i < 120
          ? { x: -480, z: -340 }
          : { x: -290, z: -290 };
    const a = rand() * Math.PI * 2;
    const r = 46 + rand() * 140;
    const x = hub.x + Math.cos(a) * r;
    const z = hub.z + Math.sin(a) * r;
    if (isNearLandmark(x, z, 6) || isOnRoadOrBridge(x, z, 6.0)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.8) continue;

    ruinColumns.push({
      x,
      y,
      z,
      scale: 1.0 + rand() * 0.65,
      rotation: rand() * Math.PI * 2,
      variant: Math.floor(rand() * 3),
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
