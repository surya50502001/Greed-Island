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

/** Distance to the sinuous Greed Island River winding past Antokiba's western gates to the southern coast. */
function riverDistance(x: number, z: number): number {
  const riverCenterX =
    -155 +
    Math.sin(z * 0.0052) * 58 +
    Math.cos(z * 0.0115 + 0.7) * 24 +
    (z > 320 ? -(z - 320) * 0.14 : 0);
  // River only exists inside the continent corridor (-680 < z < 840)
  if (z < -680 || z > 840) return 9999;
  return Math.abs(x - riverCenterX);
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
  if (limeiroDist < 220 || rubicutaDist < 230 || (x < -120 && z < -180)) {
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
 * Computes multi-biome height across the 100-mile-feel Greed Island continent (ISLAND_RADIUS = 920).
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

  // Broad sweeping macro valleys + organic rolling terrain scaled for 1.84km landmass
  let h =
    Math.sin(x * 0.0068) * Math.cos(z * 0.0065) * 9.5 +
    Math.sin(x * 0.017 + 1.1) * Math.sin(z * 0.016 + 0.5) * 4.2 +
    Math.cos((x - z) * 0.0048) * 5.4 +
    4.6;

  // 1. Antokiba (Hometown) (0, 0): expansive flat walled city terrace (r <= 48..76)
  const antokibaDist = Math.hypot(x, z);
  const antokibaFlatten = 1 - smoothstep(46, 76, antokibaDist);
  h = h * (1 - antokibaFlatten) + 2.0 * antokibaFlatten;

  // 2. Masadora (-320, 260): flat western bazaar plains terrace
  const masadoraDist = Math.hypot(x + 320, z - 260);
  const masadoraFlatten = 1 - smoothstep(42, 72, masadoraDist);
  h = h * (1 - masadoraFlatten) + 3.2 * masadoraFlatten;

  // 3. Soufrabi Port (520, 310): elevated eastern harbor terrace overlooking sea
  const soufrabiDist = Math.hypot(x - 520, z - 310);
  const soufrabiBoost = (1 - smoothstep(32, 95, soufrabiDist)) * 2.2;
  const soufrabiFlatten = 1 - smoothstep(38, 66, soufrabiDist);
  h = (h + soufrabiBoost) * (1 - soufrabiFlatten) + 4.2 * soufrabiFlatten;

  // 4. Limeiro Fortress (-480, -340): high northern stone citadel plateau
  const limeiroDist = Math.hypot(x + 480, z + 340);
  const limeiroBoost = (1 - smoothstep(42, 130, limeiroDist)) * 10.5;
  const limeiroFlatten = 1 - smoothstep(38, 66, limeiroDist);
  h = (h + limeiroBoost) * (1 - limeiroFlatten) + 14.5 * limeiroFlatten;

  // 5. Crystal Peak (490, -390): towering alpine volcanic massif (66m peak visible from Antokiba)
  const peakDist = Math.hypot(x - 490, z + 390);
  const cragNoise =
    Math.abs(Math.sin(x * 0.028) * Math.cos(z * 0.026)) *
    7.5 *
    (1 - smoothstep(60, 220, peakDist));
  const peakBoost = (1 - smoothstep(0, 230, peakDist)) * 58.0;
  const peakPlateau = 1 - smoothstep(18, 42, peakDist);
  h += peakBoost + cragNoise;
  h = h * (1 - peakPlateau * 0.72) + 65.0 * (peakPlateau * 0.72);

  // 6. Aiai Forest Shrine (35, 510): sheltered southern emerald glade
  const forestDist = Math.hypot(x - 35, z - 510);
  const forestFlatten = 1 - smoothstep(30, 62, forestDist);
  h = h * (1 - forestFlatten) + 3.5 * forestFlatten;

  // 7. Rubicuta Ruins (-220, -490): sunken ancient temple basin
  const ruinsDist = Math.hypot(x + 220, z + 490);
  const ruinsFlatten = 1 - smoothstep(34, 68, ruinsDist);
  h = h * (1 - ruinsFlatten) + 6.0 * ruinsFlatten;

  // 8. Emerald Cliffs (-560, 120): high ocean bluff overlook
  const cliffWDist = Math.hypot(x + 560, z - 120);
  const cliffWBoost = (1 - smoothstep(32, 110, cliffWDist)) * 12.0;
  const cliffWFlatten = 1 - smoothstep(26, 54, cliffWDist);
  h = (h + cliffWBoost) * (1 - cliffWFlatten) + 16.0 * cliffWFlatten;

  // 9. Dorias Village (410, 40): gentle eastern orchard crossroads terrace
  const doriasDist = Math.hypot(x - 410, z - 40);
  const doriasFlatten = 1 - smoothstep(30, 58, doriasDist);
  h = h * (1 - doriasFlatten) + 4.5 * doriasFlatten;

  // Winding Greed Island River Gorge (carves down to -2.5m below WATER_LEVEL=-1.6)
  // Guarded so town plateaus & trade bridges aren't flooded
  const rDist = riverDistance(x, z);
  if (rDist < 38 && antokibaDist > 74 && masadoraDist > 68 && ruinsDist > 60) {
    const channel = 1 - smoothstep(10, 36, rDist);
    h = h * (1 - channel) + -2.65 * channel;
  }

  // Smooth coastline blend
  const baseCoast = -5.2;
  return baseCoast + (h - baseCoast) * islandMask;
}

/**
 * Returns the walkable ground height at world (x, z), accounting for cobblestone town
 * squares and landmark daises.
 */
export function getGroundHeight(x: number, z: number): number {
  let y = getTerrainHeight(x, z);

  // Antokiba Central Plaza (0, 0): outer & inner stepped cobblestone dais
  const plazaDist = Math.hypot(x, z);
  if (plazaDist <= 6.8) {
    y = Math.max(y, getTerrainHeight(0, 0) + 0.56);
  } else if (plazaDist <= 11.2) {
    y = Math.max(y, getTerrainHeight(0, 0) + 0.44);
  }

  // Masadora Plaza (-320, 260)
  if (Math.hypot(x + 320, z - 260) <= 12.0) {
    y = Math.max(y, getTerrainHeight(-320, 260) + 0.40);
  }

  // Soufrabi Harbor Plaza (520, 310)
  if (Math.hypot(x - 520, z - 310) <= 11.0) {
    y = Math.max(y, getTerrainHeight(520, 310) + 0.38);
  }

  // Limeiro Citadel Courtyard (-480, -340)
  if (Math.hypot(x + 480, z + 340) <= 13.0) {
    y = Math.max(y, getTerrainHeight(-480, -340) + 0.38);
  }

  // Rubicuta Ruins (-220, -490)
  if (Math.hypot(x + 220, z + 490) <= 12.0) {
    y = Math.max(y, getTerrainHeight(-220, -490) + 0.35);
  }

  // Aiai Forest Shrine (35, 510)
  if (Math.hypot(x - 35, z - 510) <= 9.2) {
    y = Math.max(y, getTerrainHeight(35, 510) + 0.36);
  }

  // Emerald Cliffs (-560, 120) & Dorias Village (410, 40)
  if (Math.hypot(x + 560, z - 120) <= 8.5) {
    y = Math.max(y, getTerrainHeight(-560, 120) + 0.32);
  }
  if (Math.hypot(x - 410, z - 40) <= 9.0) {
    y = Math.max(y, getTerrainHeight(410, 40) + 0.32);
  }

  return y;
}

/**
 * Computes the unit terrain surface normal at world (x, z) via central differences
 * (zero per-frame allocations when `out` is provided).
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

/**
 * Instantaneous ocean/river water surface elevation matching `World.tsx` GPU waves.
 */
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
 * Multi-octave biome, trade-road, riverbank, steep-cliff rock, volcanic crag,
 * and coastal sand vertex tinting across the expanded continent.
 */
export function getTerrainColor(x: number, z: number, y: number): [number, number, number] {
  const n = fbmTint(x, z) * 0.085;

  // Base sunlit meadow turf
  let col: [number, number, number] = [0.58 + n, 0.87 + n * 0.7, 0.42 + n * 0.5];

  // Aiai Southern Forest darker mossy canopy floor
  const forestDist = Math.hypot(x - 35, z - 510);
  const forestBlend = 1 - smoothstep(45, 250, forestDist);
  col = mixColor(col, [0.36 + n, 0.68 + n * 0.6, 0.41], forestBlend);

  // NW Ancient Ruin Valley (Rubicuta + Limeiro) weathered olive & moss
  const ruinsDist = Math.min(
    Math.hypot(x + 220, z + 490),
    Math.hypot(x + 480, z + 340)
  );
  const ruinsBiome = 1 - smoothstep(45, 240, ruinsDist);
  col = mixColor(col, [0.56 + n, 0.72 + n * 0.5, 0.47], ruinsBiome * 0.74);

  // Crystal Peak Volcanic Massif charcoal basalt + warm mineral ash
  const volDist = Math.hypot(x - 490, z + 390);
  const volBiome = 1 - smoothstep(55, 260, volDist);
  col = mixColor(col, [0.43 + n * 0.5, 0.38 + n * 0.3, 0.36], volBiome * 0.85);

  // Continental dirt trade roads linking Antokiba & all major towns
  const roadWidth = 6.2 + Math.sin(x * 0.045 + z * 0.045) * 1.6;
  const minRoad = Math.min(
    distToSegmentXZ(x, z, 0, 0, -320, 260), // Antokiba -> Masadora
    distToSegmentXZ(x, z, -320, 260, -560, 120), // Masadora -> Emerald Cliffs
    distToSegmentXZ(x, z, 0, 0, 410, 40), // Antokiba -> Dorias
    distToSegmentXZ(x, z, 410, 40, 520, 310), // Dorias -> Soufrabi Port
    distToSegmentXZ(x, z, 410, 40, 490, -390), // Dorias -> Crystal Peak
    distToSegmentXZ(x, z, 0, 0, -220, -490), // Antokiba -> Rubicuta
    distToSegmentXZ(x, z, -220, -490, -480, -340), // Rubicuta -> Limeiro
    distToSegmentXZ(x, z, 0, 0, 35, 510) // Antokiba -> Aiai Shrine
  );
  const roadBlend = (1 - smoothstep(2.2, roadWidth, minRoad)) * smoothstep(-0.2, 1.5, y);
  col = mixColor(col, [0.82 + n * 0.4, 0.72 + n * 0.4, 0.54 + n * 0.3], roadBlend * 0.78);

  // Cobblestone town floor halos under Antokiba, Masadora, Soufrabi, Limeiro, Dorias
  const nearestTownPad = Math.min(
    Math.hypot(x, z),
    Math.hypot(x + 320, z - 260),
    Math.hypot(x - 520, z - 310),
    Math.hypot(x + 480, z + 340),
    Math.hypot(x - 410, z - 40)
  );
  const townPadBlend = 1 - smoothstep(28, 48, nearestTownPad);
  col = mixColor(col, [0.85, 0.82, 0.75], townPadBlend * 0.72);

  // Steep cliff slope rock exposure
  const hDx = getTerrainHeight(x + 3.0, z) - y;
  const hDz = getTerrainHeight(x, z + 3.0) - y;
  const slope = Math.hypot(hDx, hDz) * 0.34;
  const cliffRockBlend = smoothstep(0.28, 0.62, slope);
  const cliffCol: [number, number, number] =
    volBiome > 0.35 ? [0.40, 0.38, 0.42] : [0.62, 0.60, 0.57];
  col = mixColor(col, cliffCol, cliffRockBlend * 0.9);

  // High altitude alpine slate & frost on Crystal Peak summit
  const rockAlt = smoothstep(26.0, 40.0, y + n * 18.0);
  col = mixColor(col, [0.60, 0.61, 0.67], rockAlt * 0.82);
  const frostAlt = smoothstep(46.0, 58.0, y + n * 14.0);
  col = mixColor(col, [0.93, 0.96, 1.0], frostAlt);

  // Sandy ocean beaches & riverbanks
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

  // 1. Forest & valley trees distributed cleanly across 920m continent (keeps town hubs unobstructed)
  for (let i = 0; i < 2200 && trees.length < 760; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 56 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.76 - 56);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    if (isNearLandmark(x, z, 10)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.45 || y > 34.0) continue;

    const biome = getBiomeAt(x, z);
    if (biome === 'volcanic' && rand() < 0.74) continue;

    const variant =
      biome === 'volcanic' || y > 18.0
        ? 2 // PineTree_1
        : biome === 'forest'
          ? rand() > 0.58
            ? 4 // Willow_1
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
  for (let i = 0; i < 72; i++) {
    const angle = (i / 72) * Math.PI * 2 + (rand() - 0.5) * 0.16;
    const radius = 42 + rand() * 52;
    const x = 35 + Math.cos(angle) * radius;
    const z = 510 + Math.sin(angle) * radius;
    const y = getTerrainHeight(x, z);
    if (y < 0.35) continue;

    trees.push({
      x,
      y,
      z,
      scale: 1.15 + rand() * 0.9,
      rotation: rand() * Math.PI * 2,
      variant: rand() > 0.52 ? 4 : Math.floor(rand() * 2),
    });
  }

  // 2. Bushes & berry shrubs
  for (let i = 0; i < 1200 && bushes.length < 440; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 52 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.74 - 52);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 6)) continue;
    const y = getTerrainHeight(x, z);
    if (y < 0.25 || y > 24.0) continue;
    if (getBiomeAt(x, z) === 'volcanic' && rand() < 0.7) continue;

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
  for (let i = 0; i < 3600 && grassTufts.length < 1800; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 48 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.74 - 48);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 4)) continue;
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
  for (let i = 0; i < 1900 && flowers.length < 860; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 48 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.70 - 48);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 4)) continue;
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
  for (let i = 0; i < 820 && plants.length < 360; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 50 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.73 - 50);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 5)) continue;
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
  for (let i = 0; i < 280 && fallenLogs.length < 110; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 58 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.70 - 58);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 8)) continue;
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

  // 7. Rocks & boulders (dense around Crystal Peak crags & coastal cliffs)
  for (let i = 0; i < 1100 && rocks.length < 440; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 54 + Math.sqrt(rand()) * (ISLAND_RADIUS * 0.80 - 54);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (isNearLandmark(x, z, 4)) continue;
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

  // 8. Scattered ancient columns spanning Rubicuta Ruins (-220, -490) & Limeiro Valley (-480, -340)
  for (let i = 0; i < 110; i++) {
    const hub = i < 60 ? { x: -220, z: -490 } : { x: -480, z: -340 };
    const a = rand() * Math.PI * 2;
    const r = 46 + rand() * 140;
    const x = hub.x + Math.cos(a) * r;
    const z = hub.z + Math.sin(a) * r;
    if (isNearLandmark(x, z, 2)) continue;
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
