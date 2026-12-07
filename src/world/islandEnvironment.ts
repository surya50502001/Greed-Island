import {
  getPhotorealGroundHeight,
  getPhotorealTerrainNormal,
  getValleyRiverCenterX,
  getValleyRiverHalfWidth,
  hash2D,
  fbm2D,
  PHOTOREAL_WATER_LEVEL,
  PHOTOREAL_WORLD_HALF_EXTENT,
} from './photorealWorld';
import { distanceToSafeCityCenter, SAFE_CITY_DOME_RADIUS } from './safeCity';
import type { InstanceTransform } from '../components/InstancedGLB';

/**
 * islandEnvironment.ts
 *
 * Greed Island 2.0 — Emerald Sanctum Handcrafted Fantasy Island Region
 * Pure deterministic layout, terrain sculpting, multi-span arched stone bridge,
 * hugging cliff waterfall + secret grotto, aligned Ancient Overgrown Temple Ruins,
 * Hunter's Campfire Outpost, and spatial-hashed solid collisions for ALL ruins & forest trees.
 */

// ── Key World Coordinates ──────────────────────────────────────────────────────────────────

/** Fresh-spawn scenic overlook on the grassy highland bluff looking across the island sanctuary. */
export const ISLAND_OVERLOOK_SPAWN = {
  x: 0,
  z: 8,
} as const;

/** Cozy Hunter's Campfire Outpost right off the overlook trail (Rest, Card Fusion & Training). */
export const CAMPFIRE_OUTPOST_POS = {
  x: 15,
  z: 16,
} as const;

/** Upper highland spring pool feeding the Emerald Cascade Waterfall on the west bluff rim. */
export const WATERFALL_SPRING_CENTER = { x: -31, z: 26 } as const;
export const WATERFALL_LIP_POS = { x: -42.0, z: 26 } as const;
export const WATERFALL_TOP_Y = 23.6;

/** Deep turquoise plunge pool directly below the waterfall lip, merging into the valley river. */
export const WATERFALL_POOL_CENTER = { x: -55.5, z: 26 } as const;
export const WATERFALL_POOL_RADIUS = 17.5;

/** Secret mossy grotto alcove tucked beside the roaring waterfall spray hiding a rare card cache. */
export const WATERFALL_GROTTO_POS = { x: -46.5, z: 36.5 } as const;

/** Picturesque multi-span arched stone bridge crossing the valley river downstream of the waterfall. */
export const RIVER_BRIDGE_Z = 86;
export const RIVER_BRIDGE_DECK_HALF_WIDTH = 3.2;
export const RIVER_BRIDGE_HALF_SPAN = 19.5;

/** Ancient Overgrown Temple Sanctuary & Spiritheart Sanctum Landmark perched on a mossy promontory. */
export const TEMPLE_CENTER = { x: 58, z: 92 } as const;
export const TEMPLE_ELEVATION = 17.8;
export const TEMPLE_INNER_RADIUS = 19;
export const TEMPLE_OUTER_RADIUS = 36;

/** Temple faces NW toward the spawn overlook & approaching cobblestone forest trail. */
export const TEMPLE_FACING_YAW = Math.atan2(
  ISLAND_OVERLOOK_SPAWN.x - TEMPLE_CENTER.x,
  ISLAND_OVERLOOK_SPAWN.z - TEMPLE_CENTER.z
);

/** Center of the Hero Visual Landmark — Spiritheart Sanctum Spire inside the temple crown. */
export const LANDMARK_SPIRE_POS = {
  x: TEMPLE_CENTER.x + Math.sin(TEMPLE_FACING_YAW + Math.PI) * 5.5,
  y: TEMPLE_ELEVATION + 1.2,
  z: TEMPLE_CENTER.z + Math.cos(TEMPLE_FACING_YAW + Math.PI) * 5.5,
} as const;

/** Cobblestone winding trail waypoints connecting Overlook Bluff -> Temple Sanctuary. */
const TRAIL_WAYPOINTS: ReadonlyArray<[number, number]> = [
  [0, 12],
  [8, 28],
  [18, 44],
  [30, 59],
  [41, 73],
  [TEMPLE_CENTER.x, TEMPLE_CENTER.z],
];

let cachedBridgeTrailWaypoints: ReadonlyArray<[number, number]> | null = null;
function getBridgeTrailWaypoints(): ReadonlyArray<[number, number]> {
  if (cachedBridgeTrailWaypoints) return cachedBridgeTrailWaypoints;
  const rx = getValleyRiverCenterX(RIVER_BRIDGE_Z);
  cachedBridgeTrailWaypoints = [
    [18, 44],
    [4, 62],
    [-12, 76],
    [rx, RIVER_BRIDGE_Z],
    [rx - 22, RIVER_BRIDGE_Z - 6],
    [-62, 54],
  ];
  return cachedBridgeTrailWaypoints;
}

export function isInsideWaterfallPlungePool(x: number, z: number): boolean {
  return (
    Math.hypot(x - WATERFALL_POOL_CENTER.x, z - WATERFALL_POOL_CENTER.z) <=
    WATERFALL_POOL_RADIUS + 2.5
  );
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function distToPolyline(x: number, z: number, pts: ReadonlyArray<[number, number]>): number {
  let minD = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    const t = lenSq > 1e-6 ? clamp01(((x - ax) * abx + (z - az) * abz) / lenSq) : 0;
    const px = ax + abx * t;
    const pz = az + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < minD) minD = d;
  }
  return minD;
}

export function getRiverBridgeCenter(): { x: number; z: number; halfSpan: number; yaw: number } {
  const cx = getValleyRiverCenterX(RIVER_BRIDGE_Z);
  const dx = getValleyRiverCenterX(RIVER_BRIDGE_Z + 4) - getValleyRiverCenterX(RIVER_BRIDGE_Z - 4);
  const riverTangentYaw = Math.atan2(dx, 8);
  return {
    x: cx,
    z: RIVER_BRIDGE_Z,
    halfSpan: RIVER_BRIDGE_HALF_SPAN,
    yaw: riverTangentYaw,
  };
}

// ── Terrain Sculpting & Surface Splat Blending ──────────────────────────────────────────────

export interface IslandTerrainModification {
  height: number;
  cobbleMask: number;
  wetMask: number;
  ruinMask: number;
}

/**
 * Sculpts the Emerald Cascade terraced cliff + plunge pool bowl + secret grotto shore,
 * narrows the riverbanks gracefully at the stone bridge abutments, flattens the Ancient Temple
 * promontory, and computes cobblestone trail & wet-rock surface weights.
 */
export function applyIslandEnvironmentTerrain(
  x: number,
  z: number,
  baseHeight: number
): IslandTerrainModification {
  let h = baseHeight;
  let cobbleMask = 0;
  let wetMask = 0;
  let ruinMask = 0;

  // 1. Ancient Overgrown Temple Promontory Plateau around (58, 92)
  const dxT = x - TEMPLE_CENTER.x;
  const dzT = z - TEMPLE_CENTER.z;
  const distT = Math.hypot(dxT, dzT);
  if (distT < 62) {
    const noiseT = fbm2D(x * 0.032 + 4.2, z * 0.032 - 2.7, 3) * 4.5;
    const templeBlend = 1 - smoothstep(TEMPLE_INNER_RADIUS + 1.5, 52 + noiseT, distT);
    const innerStep = (1 - smoothstep(7.5, 11.5, distT)) * 0.85;
    const targetH = TEMPLE_ELEVATION + innerStep;
    h = h * (1 - templeBlend) + targetH * templeBlend;
    ruinMask = Math.max(ruinMask, 1 - smoothstep(TEMPLE_INNER_RADIUS, TEMPLE_OUTER_RADIUS + 8, distT));

    const courtCobble = 1 - smoothstep(TEMPLE_INNER_RADIUS - 2, TEMPLE_INNER_RADIUS + 4, distT);
    const cobbleBreakup = smoothstep(0.28, 0.72, fbm2D(x * 0.14, z * 0.14, 2) * 0.5 + 0.5);
    cobbleMask = Math.max(cobbleMask, courtCobble * (0.45 + cobbleBreakup * 0.55));
  }

  // 2. Emerald Cascade Highland Spring Basin + Terraced Cliff Face (hugs waterfall curtain!) + Plunge Pool
  const dxSpring = x - WATERFALL_SPRING_CENTER.x;
  const dzSpring = z - WATERFALL_SPRING_CENTER.z;
  const distSpring = Math.hypot(dxSpring / 10.5, dzSpring / 8.0);
  if (distSpring < 1.8) {
    const springShelf = 1 - smoothstep(0.75, 1.55, distSpring);
    const poolDip = (1 - smoothstep(0.2, 0.92, distSpring)) * 1.15;
    const targetSpringY = WATERFALL_TOP_Y + 0.35 - poolDip;
    h = h * (1 - springShelf) + targetSpringY * springShelf;
    wetMask = Math.max(wetMask, (1 - smoothstep(0.6, 1.25, distSpring)) * 0.92);
  }

  // Terraced wet rock waterfall escarpment descending cleanly from x=-41.5 (y=23.6m) to x=-47.8 (y=-1.2m)
  // so the parabolic waterfall curtain hugs the stone cliff within ~1.2m with zero hollow air gap!
  if (x > -62 && x < -36 && Math.abs(z - WATERFALL_LIP_POS.z) < 16) {
    const zFallT = 1 - smoothstep(5.8, 13.5, Math.abs(z - WATERFALL_LIP_POS.z));
    if (x <= WATERFALL_LIP_POS.x + 1.5 && x >= WATERFALL_LIP_POS.x - 8.5) {
      const dropU = clamp01((WATERFALL_LIP_POS.x - x) / 6.2);
      // Matches the waterfall curtain's power curve closely, sitting ~1.0m behind the water sheet
      const cliffProfile =
        WATERFALL_TOP_Y * (1 - Math.pow(dropU, 1.08)) -
        smoothstep(0.75, 1.0, dropU) * 2.6 +
        Math.sin(dropU * Math.PI * 2) * 0.85;
      h = h * (1 - zFallT * 0.95) + cliffProfile * (zFallT * 0.95);
      wetMask = Math.max(wetMask, zFallT * 0.98);
    }
  }

  // Deep crystal-emerald plunge pool basin at (-55.5, 26)
  const dxPool = x - WATERFALL_POOL_CENTER.x;
  const dzPool = z - WATERFALL_POOL_CENTER.z;
  const distPool = Math.hypot(dxPool, dzPool);
  if (distPool < WATERFALL_POOL_RADIUS + 14) {
    const poolDeep = 1 - smoothstep(WATERFALL_POOL_RADIUS * 0.48, WATERFALL_POOL_RADIUS * 1.08, distPool);
    const poolShore = 1 - smoothstep(WATERFALL_POOL_RADIUS * 0.85, WATERFALL_POOL_RADIUS + 11, distPool);
    // Protect the terraced cliff wall east of x = -47.2 so it never gets scooped away behind the cascade
    const eastCliffProtect = smoothstep(-49.0, -45.2, x);
    const carveW = 1 - eastCliffProtect;
    const poolBedY = PHOTOREAL_WATER_LEVEL - 3.6;
    const shoreY = PHOTOREAL_WATER_LEVEL + 1.15;
    h = h * (1 - poolShore * 0.65 * carveW) + shoreY * (poolShore * 0.65 * carveW);
    h = h * (1 - poolDeep * carveW) + poolBedY * (poolDeep * carveW);
    wetMask = Math.max(wetMask, poolShore * 0.92);
  }

  // Secret Waterfall Grotto walkable mossy shore shelf beside the cascade at (-46.5, 36.5)
  const dGrotto = Math.hypot(x - WATERFALL_GROTTO_POS.x, z - WATERFALL_GROTTO_POS.z);
  if (dGrotto < 7.5) {
    const gBlend = 1 - smoothstep(3.2, 7.5, dGrotto);
    h = h * (1 - gBlend) + (PHOTOREAL_WATER_LEVEL + 1.65) * gBlend;
    wetMask = Math.max(wetMask, gBlend * 0.85);
  }

  // 3. Natural Riverbank Abutment Shelves at the Ancient Stone Bridge (z = 86)
  // Brings dry mossy riverbanks cleanly up to ±17.5m from bridge center so bridge ends ground into solid earth!
  const dzBridge = Math.abs(z - RIVER_BRIDGE_Z);
  if (dzBridge < 16) {
    const rx = getValleyRiverCenterX(RIVER_BRIDGE_Z);
    const dxFromRiver = Math.abs(x - rx);
    if (dxFromRiver > 13.5 && dxFromRiver < 34) {
      const zW = 1 - smoothstep(6.5, 16, dzBridge);
      const bankBuild = smoothstep(13.5, 18.8, dxFromRiver) * (1 - smoothstep(26, 34, dxFromRiver));
      const abutmentY = PHOTOREAL_WATER_LEVEL + 1.95;
      const w = zW * bankBuild * 0.92;
      h = Math.max(h, h * (1 - w) + abutmentY * w);
      cobbleMask = Math.max(cobbleMask, zW * bankBuild * 0.65);
    }
  }

  // 4. Campfire Outpost mossy stone pad near (15, 16)
  const dCamp = Math.hypot(x - CAMPFIRE_OUTPOST_POS.x, z - CAMPFIRE_OUTPOST_POS.z);
  if (dCamp < 10) {
    const cW = 1 - smoothstep(4.5, 10, dCamp);
    cobbleMask = Math.max(cobbleMask, cW * 0.72);
  }

  // 5. Winding Ancient Mossy Cobblestone Trails (Overlook -> Temple & Overlook -> River Bridge)
  const trailDist = Math.min(
    distToPolyline(x, z, TRAIL_WAYPOINTS),
    distToPolyline(x, z, getBridgeTrailWaypoints())
  );
  if (trailDist < 7.5) {
    const trailW = 1 - smoothstep(2.1, 5.4, trailDist);
    if (trailDist < 6.0 && z > 24 && z < 84 && x > 6 && x < 54) {
      const rampT = clamp01((z - 22) / (76 - 22));
      const rampTargetY = 25.5 * (1 - rampT) + TEMPLE_ELEVATION * rampT - Math.sin(rampT * Math.PI) * 3.8;
      const gradeW = (1 - smoothstep(2.5, 6.0, trailDist)) * 0.55;
      h = h * (1 - gradeW) + rampTargetY * gradeW;
    }
    const worn = smoothstep(0.22, 0.78, fbm2D(x * 0.19 + 1.3, z * 0.19 - 2.1, 2) * 0.5 + 0.5);
    const dryFade = smoothstep(PHOTOREAL_WATER_LEVEL + 0.6, PHOTOREAL_WATER_LEVEL + 2.2, h);
    cobbleMask = Math.max(cobbleMask, trailW * (0.42 + worn * 0.58) * dryFade);
  }

  return { height: h, cobbleMask, wetMask, ruinMask };
}

/**
 * Walkable deck height for the multi-span Arched Stone River Bridge.
 */
export function getIslandWalkableStructureHeight(x: number, z: number, currentY?: number): number {
  const bridge = getRiverBridgeCenter();
  const dxB = x - bridge.x;
  const dzB = z - bridge.z;
  const cosY = Math.cos(-bridge.yaw);
  const sinY = Math.sin(-bridge.yaw);
  const lx = dxB * cosY - dzB * sinY;
  const lz = dxB * sinY + dzB * cosY;

  if (Math.abs(lx) <= bridge.halfSpan && Math.abs(lz) <= RIVER_BRIDGE_DECK_HALF_WIDTH) {
    const u = clamp01(Math.abs(lx) / bridge.halfSpan);
    const archLift = (1 - u * u) * 1.95;
    const deckY = PHOTOREAL_WATER_LEVEL + 1.65 + archLift;
    if (currentY !== undefined && currentY < deckY - 1.35) {
      return -Infinity;
    }
    return deckY;
  }

  return -Infinity;
}

/**
 * Returns true if (x, z) lies inside a handcrafted landmark/water/trail zone where
 * random forest flora should stay clear.
 */
export function isInsideIslandKeepClearZone(x: number, z: number): boolean {
  if (Math.hypot(x - TEMPLE_CENTER.x, z - TEMPLE_CENTER.z) < TEMPLE_OUTER_RADIUS + 4) {
    return true;
  }
  if (Math.hypot(x - WATERFALL_POOL_CENTER.x, z - WATERFALL_POOL_CENTER.z) < WATERFALL_POOL_RADIUS + 10) {
    return true;
  }
  if (Math.hypot(x - WATERFALL_SPRING_CENTER.x, z - WATERFALL_SPRING_CENTER.z) < 16) {
    return true;
  }
  if (Math.hypot(x - WATERFALL_GROTTO_POS.x, z - WATERFALL_GROTTO_POS.z) < 6.5) {
    return true;
  }
  if (Math.hypot(x - CAMPFIRE_OUTPOST_POS.x, z - CAMPFIRE_OUTPOST_POS.z) < 12) {
    return true;
  }
  const bridge = getRiverBridgeCenter();
  if (Math.hypot(x - bridge.x, z - bridge.z) < bridge.halfSpan + 8) {
    return true;
  }
  if (distToPolyline(x, z, TRAIL_WAYPOINTS) < 6.2) return true;
  if (distToPolyline(x, z, getBridgeTrailWaypoints()) < 5.5) return true;
  if (Math.hypot(x - ISLAND_OVERLOOK_SPAWN.x, z - ISLAND_OVERLOOK_SPAWN.z) < 16) return true;

  return false;
}

/**
 * Keeps procedural NPR trees/stones out of the core handcrafted `.glb` Emerald Sanctum region
 * so the island has a single cohesive Kena-inspired art style with zero overlapping/clashing trees.
 */
export function isInsideSanctuaryGlbForestZone(x: number, z: number): boolean {
  if (isInsideIslandKeepClearZone(x, z)) return true;
  // Core explorable island sanctuary ellipse around Overlook, Waterfall, Bridge & Temple
  const dx = x / 155;
  const dz = (z - 68) / 128;
  return dx * dx + dz * dz < 1.0;
}

// ── Solid Collision Specs for Ruins, Landmark, Bridge, Campfire & Forest Trees ──────────────

export interface SolidCylinderCollider {
  x: number;
  z: number;
  baseY: number;
  topY: number;
  radius: number;
}

export interface RuinPropSpec {
  url: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
  targetHeight?: number;
}

export interface DrapedVineSpec {
  start: [number, number, number];
  end: [number, number, number];
  sag: number;
  width: number;
  seed: number;
}

export interface AncientTempleLayoutData {
  instancedByUrl: Record<string, InstanceTransform[]>;
  heroStructures: RuinPropSpec[];
  vines: DrapedVineSpec[];
  colliders: SolidCylinderCollider[];
}

let cachedTempleLayout: AncientTempleLayoutData | null = null;

function pushInst(
  map: Record<string, InstanceTransform[]>,
  url: string,
  item: InstanceTransform
): void {
  let arr = map[url];
  if (!arr) {
    arr = [];
    map[url] = arr;
  }
  arr.push(item);
}

/**
 * Builds the handcrafted Ancient Overgrown Temple Ruins, Spiritheart Sanctum Spire Landmark,
 * Multi-Span Arched Stone River Bridge, Hunter's Campfire Outpost, and Waterfall Rockwork.
 * Every prop orientation, scale, and collider matches its measured `.glb` world-space bounding box.
 */
export function getAncientTempleLayout(): AncientTempleLayoutData {
  if (cachedTempleLayout) return cachedTempleLayout;

  const instancedByUrl: Record<string, InstanceTransform[]> = {};
  const heroStructures: RuinPropSpec[] = [];
  const vines: DrapedVineSpec[] = [];
  const colliders: SolidCylinderCollider[] = [];

  const cx = TEMPLE_CENTER.x;
  const cz = TEMPLE_CENTER.z;
  const fwdX = Math.sin(TEMPLE_FACING_YAW);
  const fwdZ = Math.cos(TEMPLE_FACING_YAW);
  const rightX = Math.cos(TEMPLE_FACING_YAW);
  const rightZ = -Math.sin(TEMPLE_FACING_YAW);

  const toWorld = (localRight: number, localForward: number): [number, number] => [
    cx + rightX * localRight + fwdX * localForward,
    cz + rightZ * localRight + fwdZ * localForward,
  ];

  const addCollider = (x: number, z: number, baseY: number, radius: number, height: number) => {
    colliders.push({ x, z, baseY, topY: baseY + height, radius });
  };

  // 1. Grand Overgrown Entrance Archway
  // Measured Entrance.glb: 0.32(X depth) x 3.09(Y height) x 2.00(Z width) -> +Math.PI/2 aligns opening to trail!
  const [entX, entZ] = toWorld(0, 20.5);
  const entY = getPhotorealGroundHeight(entX, entZ);
  heroStructures.push({
    url: '/models/landmarks/Entrance.glb',
    position: [entX, entY - 0.35, entZ],
    rotation: [0, TEMPLE_FACING_YAW + Math.PI * 0.5, 0],
    scale: 1,
    targetHeight: 9.2,
  });
  // At targetHeight 9.2, arch width is 5.95m (half-width 2.98m) -> side piers sit at ±2.85m, wide open center!
  const [entLeftX, entLeftZ] = toWorld(-2.85, 20.5);
  const [entRightX, entRightZ] = toWorld(2.85, 20.5);
  addCollider(entLeftX, entLeftZ, entY, 0.95, 9.0);
  addCollider(entRightX, entRightZ, entY, 0.95, 9.0);

  vines.push(
    { start: [entLeftX, entY + 7.2, entLeftZ], end: [entRightX, entY + 7.4, entRightZ], sag: 1.45, width: 0.68, seed: 1.1 },
    { start: [entLeftX, entY + 7.8, entLeftZ], end: [entX - 1.1, entY + 3.4, entZ], sag: 0.6, width: 0.52, seed: 2.3 },
    { start: [entRightX, entY + 7.6, entRightZ], end: [entX + 1.2, entY + 3.0, entZ], sag: 0.68, width: 0.54, seed: 3.7 }
  );

  // 2. Continuous Wide Ancient Stone Causeway slabs (Path_Straight.glb native 0.50 x 0.04 x 0.98)
  for (let s = 0; s < 8; s++) {
    const fwd = 29.5 - s * 3.3;
    const [px, pz] = toWorld((s % 2 === 0 ? 0.12 : -0.12), fwd);
    const py = getPhotorealGroundHeight(px, pz);
    pushInst(instancedByUrl, '/models/landmarks/Path_Straight.glb', {
      position: [px, py - 0.05, pz],
      rotation: [0, TEMPLE_FACING_YAW + (s % 2 === 0 ? 0.03 : -0.03), 0],
      scale: [6.4, 2.0, 3.6], // ~3.2m wide x 3.5m long continuous stone road!
      color: [0.85, 0.88, 0.82],
    });
  }

  // 3. Outer Broken Stone Sanctuary Walls framing the circular ruins
  const wallAngles = [0.36, 0.72, 1.08, 1.48, 1.92, 2.38, 2.82, -0.36, -0.72, -1.08, -1.52, -1.98, -2.45];
  wallAngles.forEach((relAng, idx) => {
    const ang = TEMPLE_FACING_YAW + relAng;
    const rad = 20.5 + (idx % 2) * 0.9;
    const wx = cx + Math.sin(ang) * rad;
    const wz = cz + Math.cos(ang) * rad;
    const wy = getPhotorealGroundHeight(wx, wz);
    const tilt = ((idx % 3) - 1) * 0.05;
    pushInst(instancedByUrl, '/models/landmarks/ModularStoneWall.glb', {
      position: [wx, wy - 0.45, wz],
      rotation: [tilt * 0.4, ang + Math.PI * 0.5, tilt],
      scale: [1.5, idx % 3 === 0 ? 1.15 : 1.55, 2.2], // ~4.5m long weathered walls
      color: [0.82 + (idx % 3) * 0.04, 0.86, 0.80],
    });
    addCollider(wx, wz, wy, 1.85, 4.4);
  });

  // 4. Inner Temple Colonnade — Standing & Broken Fluted Columns (matched to exact 3.1m width)
  const colCount = 12;
  const colPositions: Array<[number, number, number, boolean]> = [];
  for (let i = 0; i < colCount; i++) {
    const relAng = (i / colCount) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(relAng), Math.cos(relAng))) < 0.36) continue;
    const ang = TEMPLE_FACING_YAW + relAng;
    const rad = 13.8;
    const x = cx + Math.sin(ang) * rad;
    const z = cz + Math.cos(ang) * rad;
    const y = getPhotorealGroundHeight(x, z);

    const isIntact = i % 3 !== 1;
    const url = isIntact
      ? '/models/landmarks/Column.glb'
      : i % 2 === 0
      ? '/models/landmarks/Column_Broken.glb'
      : '/models/landmarks/Column_Broken2.glb';

    const colScale = isIntact ? 1.45 + (i % 2) * 0.16 : 1.38;
    const leanX = isIntact ? (i % 4 === 0 ? 0.04 : 0) : 0.11;
    const leanZ = isIntact ? 0 : -0.08;

    pushInst(instancedByUrl, url, {
      position: [x, y - 0.35, z],
      rotation: [leanX, ang + i * 0.7, leanZ],
      scale: colScale,
      color: [0.86, 0.89, 0.84],
    });
    addCollider(x, z, y, isIntact ? 1.48 : 1.25, isIntact ? 7.6 : 3.8);
    colPositions.push([x, y + (isIntact ? 6.4 : 3.0), z, isIntact]);
  }

  for (let i = 0; i < colPositions.length - 1; i++) {
    const a = colPositions[i];
    const b = colPositions[i + 1];
    if (Math.hypot(a[0] - b[0], a[2] - b[2]) < 11) {
      vines.push({
        start: [a[0], a[1], a[2]],
        end: [b[0], b[1], b[2]],
        sag: 1.4 + (i % 3) * 0.55,
        width: 0.65,
        seed: 10 + i * 2.1,
      });
    }
  }

  // Fallen moss-draped toppled columns
  const fallenOffsets: ReadonlyArray<[number, number, number]> = [
    [-10.5, 13.5, 0.8],
    [11.2, 11.8, -1.1],
    [-16.5, -5.5, 2.2],
    [16.0, -9.2, -0.4],
  ];
  fallenOffsets.forEach(([lr, lf, yaw], i) => {
    const [fx, fz] = toWorld(lr, lf);
    const fy = getPhotorealGroundHeight(fx, fz);
    pushInst(instancedByUrl, '/models/landmarks/Column_Broken2.glb', {
      position: [fx, fy + 0.35, fz],
      rotation: [Math.PI * 0.46, TEMPLE_FACING_YAW + yaw, 0.16],
      scale: 1.15 + (i % 2) * 0.18,
      color: [0.80, 0.85, 0.78],
    });
  });

  // 5. HERO VISUAL LANDMARK — The Spiritheart Sanctum Spire
  const shrineY = getPhotorealGroundHeight(cx, cz);
  heroStructures.push({
    url: '/models/landmarks/Gazebo.glb',
    position: [cx, shrineY - 0.25, cz],
    rotation: [0, TEMPLE_FACING_YAW, 0],
    scale: 1,
    targetHeight: 8.6,
  });

  // Measured Bell_Tower.glb at targetHeight 27.5 has footprint 11.2 x 12.9m -> solid collider radius = 5.6m!
  const spireY = getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z);
  heroStructures.push({
    url: '/models/landmarks/Bell_Tower.glb',
    position: [LANDMARK_SPIRE_POS.x, spireY - 0.5, LANDMARK_SPIRE_POS.z],
    rotation: [0, TEMPLE_FACING_YAW + Math.PI * 0.25, 0],
    scale: 1,
    targetHeight: 27.5,
  });
  addCollider(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z, spireY, 5.6, 26);

  const [leftTowerX, leftTowerZ] = toWorld(-12.2, -10.5);
  const leftTowerY = getPhotorealGroundHeight(leftTowerX, leftTowerZ);
  heroStructures.push({
    url: '/models/landmarks/LargeSquareTower.glb',
    position: [leftTowerX, leftTowerY - 0.6, leftTowerZ],
    rotation: [0.03, TEMPLE_FACING_YAW - 0.35, -0.02],
    scale: 1,
    targetHeight: 16.5,
  });
  addCollider(leftTowerX, leftTowerZ, leftTowerY, 2.8, 16.0);

  const [rightTowerX, rightTowerZ] = toWorld(12.6, -9.5);
  const rightTowerY = getPhotorealGroundHeight(rightTowerX, rightTowerZ);
  heroStructures.push({
    url: '/models/landmarks/WatchTowerWRoof.glb',
    position: [rightTowerX, rightTowerY - 0.6, rightTowerZ],
    rotation: [-0.02, TEMPLE_FACING_YAW + 0.5, 0.03],
    scale: 1,
    targetHeight: 14.2,
  });
  addCollider(rightTowerX, rightTowerZ, rightTowerY, 2.8, 14.0);

  vines.push(
    {
      start: [LANDMARK_SPIRE_POS.x, spireY + 19.5, LANDMARK_SPIRE_POS.z],
      end: [leftTowerX, leftTowerY + 13.0, leftTowerZ],
      sag: 3.6,
      width: 0.85,
      seed: 31.4,
    },
    {
      start: [LANDMARK_SPIRE_POS.x, spireY + 18.0, LANDMARK_SPIRE_POS.z],
      end: [rightTowerX, rightTowerY + 11.2, rightTowerZ],
      sag: 3.1,
      width: 0.82,
      seed: 42.9,
    },
    {
      start: [LANDMARK_SPIRE_POS.x - 2.4, spireY + 23.0, LANDMARK_SPIRE_POS.z],
      end: [cx - 2.2, shrineY + 7.2, cz],
      sag: 2.8,
      width: 0.78,
      seed: 55.2,
    }
  );

  const [wellX, wellZ] = toWorld(-7.8, 6.2);
  const wellY = getPhotorealGroundHeight(wellX, wellZ);
  heroStructures.push({
    url: '/models/landmarks/Well.glb',
    position: [wellX, wellY - 0.15, wellZ],
    rotation: [0, 0.6, 0],
    scale: 1,
    targetHeight: 3.2,
  });
  addCollider(wellX, wellZ, wellY, 1.35, 3.0);

  // 6. Cozy Hunter's Campfire Outpost near the Overlook (15, 16) — unified PBR sanctuary camp!
  const campY = getPhotorealGroundHeight(CAMPFIRE_OUTPOST_POS.x, CAMPFIRE_OUTPOST_POS.z);
  heroStructures.push({
    url: '/models/landmarks/Bonfire_Lit.glb',
    position: [CAMPFIRE_OUTPOST_POS.x, campY - 0.08, CAMPFIRE_OUTPOST_POS.z],
    rotation: [0, 0.4, 0],
    scale: 1,
    targetHeight: 1.55,
  });
  addCollider(CAMPFIRE_OUTPOST_POS.x, CAMPFIRE_OUTPOST_POS.z, campY, 1.0, 1.5);

  const campShelterX = CAMPFIRE_OUTPOST_POS.x + 5.2;
  const campShelterZ = CAMPFIRE_OUTPOST_POS.z - 3.6;
  const campShelterY = getPhotorealGroundHeight(campShelterX, campShelterZ);
  heroStructures.push({
    url: '/models/landmarks/Gazebo.glb',
    position: [campShelterX, campShelterY - 0.25, campShelterZ],
    rotation: [0, -0.75, 0],
    scale: 1,
    targetHeight: 5.4,
  });
  pushInst(instancedByUrl, '/models/landmarks/Bench_1.glb', {
    position: [CAMPFIRE_OUTPOST_POS.x - 3.2, getPhotorealGroundHeight(CAMPFIRE_OUTPOST_POS.x - 3.2, CAMPFIRE_OUTPOST_POS.z + 1.4) - 0.05, CAMPFIRE_OUTPOST_POS.z + 1.4],
    rotation: [0, 1.15, 0],
    scale: 1.25,
  });
  pushInst(instancedByUrl, '/models/landmarks/Bench_1.glb', {
    position: [CAMPFIRE_OUTPOST_POS.x + 1.4, getPhotorealGroundHeight(CAMPFIRE_OUTPOST_POS.x + 1.4, CAMPFIRE_OUTPOST_POS.z + 3.4) - 0.05, CAMPFIRE_OUTPOST_POS.z + 3.4],
    rotation: [0, -0.35, 0],
    scale: 1.25,
  });
  pushInst(instancedByUrl, '/models/landmarks/Candelabrum_tall.glb', {
    position: [CAMPFIRE_OUTPOST_POS.x - 4.5, getPhotorealGroundHeight(CAMPFIRE_OUTPOST_POS.x - 4.5, CAMPFIRE_OUTPOST_POS.z - 3.2) - 0.08, CAMPFIRE_OUTPOST_POS.z - 3.2],
    rotation: [0, 0.2, 0],
    scale: 1.15,
  });

  // Temple courtyard candelabras
  const candelaSpots: ReadonlyArray<[number, number]> = [
    [-4.2, 12.0],
    [4.2, 12.0],
    [-5.8, 2.0],
    [5.8, 2.0],
  ];
  candelaSpots.forEach(([lr, lf]) => {
    const [bx, bz] = toWorld(lr, lf);
    const by = getPhotorealGroundHeight(bx, bz);
    pushInst(instancedByUrl, '/models/landmarks/Candelabrum_tall.glb', {
      position: [bx, by - 0.08, bz],
      rotation: [0, TEMPLE_FACING_YAW, 0],
      scale: 1.2,
    });
  });

  // 7. Nature Reclaiming the Temple (broad grounded mossy boulders + surrounding ancient trees)
  const reclaimBoulders: ReadonlyArray<[number, number, number, string]> = [
    [-16.5, 16.5, 2.8, '/models/nature/Rock_Moss_1.glb'],
    [17.0, 15.0, 3.1, '/models/nature/Rock_Moss_3.glb'],
    [-22.0, 4.0, 3.6, '/models/nature/Rock_Moss_3.glb'],
    [22.5, 2.0, 3.4, '/models/nature/Rock_Moss_1.glb'],
    [-18.0, -14.0, 4.2, '/models/nature/Rock_Moss_1.glb'],
    [18.5, -13.5, 3.9, '/models/nature/Rock_Moss_3.glb'],
    [0.0, -18.5, 4.6, '/models/nature/Rock_Moss_3.glb'],
    [-9.5, -16.5, 3.2, '/models/nature/Rock_1.glb'],
    [10.2, -16.2, 3.5, '/models/nature/Rock_3.glb'],
    [-6.2, 19.2, 2.1, '/models/nature/Rock_Moss_1.glb'],
    [6.4, 19.5, 2.3, '/models/nature/Rock_Moss_3.glb'],
  ];
  reclaimBoulders.forEach(([lr, lf, sc, url], idx) => {
    const [rx, rz] = toWorld(lr, lf);
    const ry = getPhotorealGroundHeight(rx, rz);
    const isNarrow = url.includes('Rock_Moss_1') || url.includes('Rock_1');
    pushInst(instancedByUrl, url, {
      position: [rx, ry - sc * 0.22, rz],
      rotation: [(idx % 3 - 1) * 0.1, idx * 1.1, (idx % 2) * 0.08],
      scale: isNarrow ? [sc * 1.48, sc * 0.78, sc * 1.42] : [sc * 1.15, sc * 0.95, sc * 1.15],
      color: [0.85, 0.90, 0.82],
    });
    addCollider(rx, rz, ry, sc * 0.65, sc * 0.95);
  });

  const templeTrees: ReadonlyArray<[number, number, number, string]> = [
    [-15.5, 9.0, 3.1, '/models/nature/CommonTree_2.glb'],
    [16.2, 8.5, 3.3, '/models/nature/CommonTree_1.glb'],
    [-19.5, -4.0, 3.5, '/models/nature/BirchTree_1.glb'],
    [19.2, -6.5, 3.4, '/models/nature/CommonTree_2.glb'],
    [-7.5, -17.0, 3.8, '/models/nature/CommonTree_1.glb'],
    [8.8, -16.5, 3.6, '/models/nature/PineTree_1.glb'],
    [-24.0, 14.0, 2.8, '/models/nature/BirchTree_1.glb'],
    [24.5, 13.0, 3.0, '/models/nature/CommonTree_1.glb'],
  ];
  templeTrees.forEach(([lr, lf, sc, url], idx) => {
    const [tx, tz] = toWorld(lr, lf);
    const ty = getPhotorealGroundHeight(tx, tz);
    pushInst(instancedByUrl, url, {
      position: [tx, ty - 0.3, tz],
      rotation: [0, idx * 1.37, 0],
      scale: sc,
      color: [0.86 + (idx % 3) * 0.06, 0.95, 0.84],
    });
    addCollider(tx, tz, ty, 0.95, sc * 3.8);
  });

  // Properly scaled ferns, bushes & wildflowers hugging the ruin crevices
  for (let i = 0; i < 64; i++) {
    const r0 = hash2D(i * 13 + 7, 913);
    const r1 = hash2D(i * 29 - 11, 419);
    const r2 = hash2D(i * 41 + 3, 733);
    const ang = r0 * Math.PI * 2;
    const rad = 7.5 + r1 * 21.5;
    const fx = cx + Math.cos(ang) * rad;
    const fz = cz + Math.sin(ang) * rad;
    const dTrail = distToPolyline(fx, fz, TRAIL_WAYPOINTS);
    if (dTrail < 2.8) continue;
    const fy = getPhotorealGroundHeight(fx, fz);
    if (r2 < 0.48) {
      pushInst(instancedByUrl, '/models/nature/Plant_1.glb', {
        position: [fx, fy - 0.06, fz],
        rotation: [0, r0 * Math.PI * 2, 0],
        scale: 0.95 + r1 * 0.9,
        color: [0.78 + r2 * 0.25, 0.96, 0.76],
      });
    } else if (r2 < 0.78) {
      pushInst(
        instancedByUrl,
        r2 < 0.64 ? '/models/nature/Bush_1.glb' : '/models/nature/BushBerries_1.glb',
        {
          position: [fx, fy - 0.14, fz],
          rotation: [0, r1 * Math.PI * 2, 0],
          scale: 0.82 + r0 * 0.7,
          color: [0.84, 0.94, 0.82],
        }
      );
    } else {
      pushInst(instancedByUrl, '/models/nature/Flowers.glb', {
        position: [fx, fy - 0.03, fz],
        rotation: [0, r2 * Math.PI * 2, 0],
        scale: 0.42 + r0 * 0.24,
      });
    }
  }

  // 8. Continuous Multi-Span Arched Stone River Bridge (FIXES P0 4.7m vs 57.8m mismatch!)
  // Measured Bridge.glb: 0.88(X) x 1.19(Y) x 0.91(Z). Tiling 9 overlapping segments at scale [5.4, 4.2, 6.2]
  // (~4.75m span per arch x 9 = 42.7m total visual stone span matching exact 39m walkable bridge deck!)
  const bridge = getRiverBridgeCenter();
  const cosB = Math.cos(bridge.yaw);
  const sinB = Math.sin(bridge.yaw);
  const segCount = 9;
  for (let i = 0; i < segCount; i++) {
    const frac = segCount > 1 ? (i / (segCount - 1)) * 2 - 1 : 0; // -1..+1
    const lx = frac * (bridge.halfSpan - 1.2);
    const u = Math.abs(lx) / bridge.halfSpan;
    const archLift = (1 - u * u) * 1.95;
    const deckY = PHOTOREAL_WATER_LEVEL + 1.65 + archLift;
    const wx = bridge.x + cosB * lx;
    const wz = bridge.z + sinB * lx;

    pushInst(instancedByUrl, '/models/landmarks/Bridge.glb', {
      position: [wx, deckY - 3.65, wz],
      rotation: [0, bridge.yaw, 0],
      scale: [5.6, 4.35, 6.6],
      color: [0.84, 0.87, 0.82],
    });
  }

  // Mossy boulders & weathered stone pillars framing both grounded bridge ends
  for (const side of [-1, 1]) {
    const bx = bridge.x + cosB * side * (bridge.halfSpan + 0.8);
    const bz = bridge.z + sinB * side * (bridge.halfSpan + 0.8);
    for (const flank of [-1, 1]) {
      const px = bx - sinB * flank * 4.2;
      const pz = bz + cosB * flank * 4.2;
      const py = getPhotorealGroundHeight(px, pz);
      pushInst(instancedByUrl, '/models/landmarks/Column_Broken.glb', {
        position: [px, py - 0.3, pz],
        rotation: [0, bridge.yaw + flank * 0.4, 0],
        scale: 1.05,
        color: [0.84, 0.87, 0.82],
      });
      pushInst(instancedByUrl, '/models/nature/Rock_Moss_3.glb', {
        position: [px + side * 1.4, py - 0.45, pz + flank * 1.8],
        rotation: [0, side + flank, 0],
        scale: [2.6, 2.0, 2.5],
      });
    }
  }

  // 9. Dramatic Waterfall Cliff, Secret Grotto & Emerald Plunge Pool Boulders + Weeping Willows
  const waterfallRocks: ReadonlyArray<[number, number, number, string, boolean]> = [
    [WATERFALL_LIP_POS.x + 1.2, WATERFALL_LIP_POS.z - 8.0, 4.2, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_LIP_POS.x + 1.6, WATERFALL_LIP_POS.z + 8.2, 4.4, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_LIP_POS.x - 1.5, WATERFALL_LIP_POS.z - 10.8, 4.8, '/models/nature/Rock_3.glb', true],
    [WATERFALL_LIP_POS.x - 1.2, WATERFALL_LIP_POS.z + 11.0, 4.6, '/models/nature/Rock_1.glb', true],
    // Mid-cliff ledges right behind/under the hugging cascade curtain
    [WATERFALL_LIP_POS.x - 3.6, WATERFALL_LIP_POS.z - 6.2, 4.2, '/models/nature/Rock_Moss_3.glb', false],
    [WATERFALL_LIP_POS.x - 3.6, WATERFALL_LIP_POS.z + 6.4, 4.4, '/models/nature/Rock_Moss_3.glb', false],
    [WATERFALL_LIP_POS.x - 3.8, WATERFALL_LIP_POS.z + 0.5, 2.9, '/models/nature/Rock_Moss_1.glb', false],
    // Plunge pool splash-zone & Secret Grotto framing boulders
    [WATERFALL_POOL_CENTER.x + 6.5, WATERFALL_POOL_CENTER.z - 12.5, 4.5, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_POOL_CENTER.x + 6.2, WATERFALL_POOL_CENTER.z + 14.5, 4.6, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_POOL_CENTER.x - 12.0, WATERFALL_POOL_CENTER.z - 13.2, 3.8, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_POOL_CENTER.x - 15.5, WATERFALL_POOL_CENTER.z + 2.5, 4.2, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_POOL_CENTER.x - 12.5, WATERFALL_POOL_CENTER.z + 14.5, 3.6, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_POOL_CENTER.x + 2.0, WATERFALL_POOL_CENTER.z + 18.2, 3.2, '/models/nature/Rock_3.glb', true],
    [WATERFALL_POOL_CENTER.x - 2.5, WATERFALL_POOL_CENTER.z - 16.5, 3.4, '/models/nature/Rock_1.glb', true],
    // Spring pool mossy rim stones
    [WATERFALL_SPRING_CENTER.x + 9.2, WATERFALL_SPRING_CENTER.z - 4.5, 2.5, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_SPRING_CENTER.x + 8.0, WATERFALL_SPRING_CENTER.z + 6.0, 2.8, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_SPRING_CENTER.x - 2.0, WATERFALL_SPRING_CENTER.z - 8.2, 2.9, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_SPRING_CENTER.x - 1.5, WATERFALL_SPRING_CENTER.z + 8.6, 2.7, '/models/nature/Rock_Moss_1.glb', true],
  ];
  waterfallRocks.forEach(([rx, rz, sc, url, solid], idx) => {
    const ry = getPhotorealGroundHeight(rx, rz);
    const isNarrow = url.includes('Rock_Moss_1') || url.includes('Rock_1');
    pushInst(instancedByUrl, url, {
      position: [rx, ry - sc * 0.25, rz],
      rotation: [(idx % 3 - 1) * 0.12, idx * 1.45, ((idx + 1) % 3 - 1) * 0.1],
      scale: isNarrow ? [sc * 1.45, sc * 0.82, sc * 1.38] : [sc * 1.18, sc * 0.92, sc * 1.12],
      color: [0.74, 0.80, 0.76],
    });
    if (solid) {
      addCollider(rx, rz, ry, sc * 0.65, sc * 1.0);
    }
  });

  const poolWillows: ReadonlyArray<[number, number, number]> = [
    [WATERFALL_POOL_CENTER.x - 18.5, WATERFALL_POOL_CENTER.z - 9.0, 3.0],
    [WATERFALL_POOL_CENTER.x - 17.5, WATERFALL_POOL_CENTER.z + 14.0, 3.2],
    [WATERFALL_POOL_CENTER.x + 1.5, WATERFALL_POOL_CENTER.z + 21.5, 2.7],
    [WATERFALL_SPRING_CENTER.x + 6.5, WATERFALL_SPRING_CENTER.z - 10.5, 2.5],
    [WATERFALL_SPRING_CENTER.x + 7.5, WATERFALL_SPRING_CENTER.z + 11.0, 2.6],
  ];
  poolWillows.forEach(([wx, wz, sc], idx) => {
    const wy = getPhotorealGroundHeight(wx, wz);
    pushInst(instancedByUrl, '/models/nature/Willow_1.glb', {
      position: [wx, wy - 0.32, wz],
      rotation: [0, idx * 1.7 + 0.4, 0],
      scale: sc,
      color: [0.78, 0.94, 0.78],
    });
    addCollider(wx, wz, wy, 0.85, sc * 3.6);
  });

  // Mist-fed shoreline ferns & boulders along the river & plunge pool banks
  for (let i = 0; i < 56; i++) {
    const r0 = hash2D(i * 19 + 41, 617);
    const r1 = hash2D(i * 23 - 17, 293);
    const zPos = -15 + r0 * 185;
    const riverX = getValleyRiverCenterX(zPos);
    const hw = getValleyRiverHalfWidth(zPos);
    const side = i % 2 === 0 ? 1 : -1;
    const xPos = riverX + side * (hw + 1.2 + r1 * 6.5);
    if (Math.hypot(xPos - bridge.x, zPos - bridge.z) < 11) continue;
    const yPos = getPhotorealGroundHeight(xPos, zPos);
    if (yPos < PHOTOREAL_WATER_LEVEL + 0.1 || yPos > 14) continue;
    const norm = getPhotorealTerrainNormal(xPos, zPos);
    if (norm.y < 0.72) continue;

    if (i % 4 === 0) {
      const sc = 1.4 + r1 * 1.6;
      const isNarrow = i % 8 === 0;
      pushInst(instancedByUrl, isNarrow ? '/models/nature/Rock_Moss_1.glb' : '/models/nature/Rock_Moss_3.glb', {
        position: [xPos, yPos - 0.32, zPos],
        rotation: [0.08, r0 * Math.PI * 2, -0.06],
        scale: isNarrow ? [sc * 1.45, sc * 0.78, sc * 1.4] : [sc * 1.15, sc * 0.92, sc * 1.1],
        color: [0.78, 0.83, 0.78],
      });
    } else if (i % 7 === 0) {
      pushInst(instancedByUrl, '/models/nature/Willow_1.glb', {
        position: [xPos + side * 2.5, getPhotorealGroundHeight(xPos + side * 2.5, zPos) - 0.3, zPos],
        rotation: [0, r1 * Math.PI * 2, 0],
        scale: 2.3 + r0 * 1.1,
        color: [0.80, 0.94, 0.79],
      });
    } else {
      pushInst(instancedByUrl, '/models/nature/Plant_1.glb', {
        position: [xPos, yPos - 0.06, zPos],
        rotation: [0, r1 * Math.PI * 2, 0],
        scale: 1.0 + r0 * 0.95,
        color: [0.72 + r1 * 0.22, 0.94, 0.72],
      });
    }
  }

  cachedTempleLayout = { instancedByUrl, heroStructures, vines, colliders };
  return cachedTempleLayout;
}

// ── Natural Clustered GLB Forest, Undergrowth, Fallen Logs & Spatial-Hash Colliders ─────────

export interface IslandForestBuckets {
  commonTrees1: InstanceTransform[];
  commonTrees2: InstanceTransform[];
  birchTrees: InstanceTransform[];
  pineTrees: InstanceTransform[];
  willowTrees: InstanceTransform[];
  bushes: InstanceTransform[];
  berryBushes: InstanceTransform[];
  ferns: InstanceTransform[];
  flowers: InstanceTransform[];
  grass: InstanceTransform[];
  fallenLogs: InstanceTransform[];
  mossyStumps: InstanceTransform[];
  mossRocks1: InstanceTransform[];
  mossRocks3: InstanceTransform[];
}

const FOREST_COLLIDER_CELL = 16;
let cachedForestBuckets: IslandForestBuckets | null = null;
let cachedForestColliderGrid: Map<string, SolidCylinderCollider[]> | null = null;

function addForestCollider(
  grid: Map<string, SolidCylinderCollider[]>,
  col: SolidCylinderCollider
): void {
  const cx = Math.floor(col.x / FOREST_COLLIDER_CELL);
  const cz = Math.floor(col.z / FOREST_COLLIDER_CELL);
  const key = `${cx}_${cz}`;
  let list = grid.get(key);
  if (!list) {
    list = [];
    grid.set(key, list);
  }
  list.push(col);
}

/**
 * Generates organic, non-grid, multi-layered Kena-inspired fantasy forest placements using
 * authored `.glb` assets with accurate real-world scales AND spatial-hashed solid colliders!
 */
export function getIslandForestBuckets(): IslandForestBuckets {
  if (cachedForestBuckets) return cachedForestBuckets;

  const grid = new Map<string, SolidCylinderCollider[]>();
  const buckets: IslandForestBuckets = {
    commonTrees1: [],
    commonTrees2: [],
    birchTrees: [],
    pineTrees: [],
    willowTrees: [],
    bushes: [],
    berryBushes: [],
    ferns: [],
    flowers: [],
    grass: [],
    fallenLogs: [],
    mossyStumps: [],
    mossRocks1: [],
    mossRocks3: [],
  };

  const TREE_SAMPLES = 360;
  for (let i = 0; i < TREE_SAMPLES; i++) {
    const r0 = hash2D(i * 17 + 101, i * 3 + 47);
    const r1 = hash2D(i * 23 - 59, i * 7 + 83);
    const r2 = hash2D(i * 31 + 19, i * 11 - 29);
    const r3 = hash2D(i * 43 - 71, i * 13 + 37);

    const angle = i * 2.3999632297 + 0.14 + (r0 - 0.5) * 0.45;
    const radius = 16 + Math.sqrt((i + 0.5) / TREE_SAMPLES) * 195;
    const x = Math.cos(angle) * radius * 1.05;
    const z = 72 + Math.sin(angle) * radius * 0.88;

    if (Math.hypot(x, z) > PHOTOREAL_WORLD_HALF_EXTENT - 16) continue;
    if (distanceToSafeCityCenter(x, z) < SAFE_CITY_DOME_RADIUS + 10) continue;
    if (isInsideIslandKeepClearZone(x, z)) continue;

    // Scenic framed sightline corridor from Overlook (0, 8) toward the Temple & Waterfall
    const dTempleSight = distToPolyline(x, z, [
      [0, 8],
      [26, 46],
    ]);
    if (dTempleSight < 10.5 && z < 44) continue;

    const y = getPhotorealGroundHeight(x, z);
    if (y < PHOTOREAL_WATER_LEVEL + 1.4 || y > 48) continue;

    const norm = getPhotorealTerrainNormal(x, z);
    if (norm.y < 0.76) continue;

    const groveNoise = fbm2D(x * 0.015 + 3.1, z * 0.015 - 2.4, 3) * 0.5 + 0.5;
    if (groveNoise < 0.30 && r2 > 0.35) continue;

    const riverDist = Math.abs(x - getValleyRiverCenterX(z));
    const nearWater = riverDist < getValleyRiverHalfWidth(z) + 18;
    const speciesNoise = fbm2D(x * 0.022 - 7.4, z * 0.022 + 5.2, 2) * 0.5 + 0.5;

    const lum = 0.84 + r2 * 0.24;
    const warm = (r3 - 0.45) * 0.14;
    const tint: [number, number, number] = [
      lum * (1 + warm),
      lum * (1.02 + warm * 0.35),
      lum * (0.94 - warm * 0.65),
    ];

    const yaw = r1 * Math.PI * 2;
    const tiltX = (r0 - 0.5) * 0.06;
    const tiltZ = (r3 - 0.5) * 0.06;
    // Tall, majestic fantasy forest canopy (7m..15m tall!)
    const scale = 2.4 + r2 * 2.2 + (groveNoise > 0.68 ? 0.75 : 0);

    const item: InstanceTransform = {
      position: [x, y - 0.34, z],
      rotation: [tiltX, yaw, tiltZ],
      scale,
      color: tint,
    };

    if (nearWater && r3 < 0.62) {
      buckets.willowTrees.push(item);
    } else if (y > 22 && speciesNoise > 0.54) {
      buckets.pineTrees.push({ ...item, scale: scale * 1.08 });
    } else if (speciesNoise < 0.36) {
      buckets.birchTrees.push({
        ...item,
        color: [lum * 1.04, lum * 1.05, lum * 0.86],
      });
    } else if (r3 < 0.52) {
      buckets.commonTrees1.push(item);
    } else {
      buckets.commonTrees2.push(item);
    }

    // Register solid tree trunk collider in spatial hash!
    addForestCollider(grid, {
      x,
      z,
      baseY: y - 0.4,
      topY: y + scale * 3.0,
      radius: 0.42 + scale * 0.13,
    });

    // Companion undergrowth clustered organically around each tree's root zone
    const underCount = groveNoise > 0.58 ? 3 : 2;
    for (let u = 0; u < underCount; u++) {
      const ua = hash2D(i * 11 + u * 37, 509) * Math.PI * 2;
      const ud = 2.4 + hash2D(i * 19 + u * 53, 811) * 4.8;
      const ux = x + Math.cos(ua) * ud;
      const uz = z + Math.sin(ua) * ud;
      if (isInsideIslandKeepClearZone(ux, uz)) continue;
      const uy = getPhotorealGroundHeight(ux, uz);
      if (uy < PHOTOREAL_WATER_LEVEL + 0.8) continue;
      const uNorm = getPhotorealTerrainNormal(ux, uz);
      if (uNorm.y < 0.74) continue;
      const uPick = hash2D(i * 29 + u * 13, 331);
      if (uPick < 0.44) {
        buckets.ferns.push({
          position: [ux, uy - 0.06, uz],
          rotation: [0, ua, 0],
          scale: 0.95 + uPick * 1.05,
          color: [0.76 + uPick * 0.25, 0.96, 0.74],
        });
      } else if (uPick < 0.74) {
        (uPick < 0.59 ? buckets.bushes : buckets.berryBushes).push({
          position: [ux, uy - 0.14, uz],
          rotation: [0, ua * 1.4, 0],
          scale: 0.8 + (uPick - 0.4) * 1.9,
          color: [0.84, 0.95, 0.82],
        });
      } else if (uPick < 0.88) {
        const bSc = 1.2 + (uPick - 0.72) * 5.0;
        buckets.mossRocks1.push({
          position: [ux, uy - 0.22, uz],
          rotation: [0.06, ua, -0.05],
          scale: [bSc * 1.45, bSc * 0.76, bSc * 1.4],
          color: [0.82, 0.88, 0.80],
        });
        addForestCollider(grid, {
          x: ux,
          z: uz,
          baseY: uy - 0.3,
          topY: uy + bSc * 0.75,
          radius: bSc * 0.45,
        });
      } else {
        buckets.fallenLogs.push({
          position: [ux, uy - 0.12, uz],
          rotation: [0, ua, 0],
          scale: 1.25 + (uPick - 0.86) * 4.0,
          color: [0.86, 0.88, 0.82],
        });
      }
    }
  }

  // Properly scaled forest floor layer: knee-high grass (0.38..0.64m), crisp flowers (0.38..0.58m), ferns & boulders
  const FLOOR_SAMPLES = 780;
  for (let i = 0; i < FLOOR_SAMPLES; i++) {
    const r0 = hash2D(i * 37 + 13, 1009);
    const r1 = hash2D(i * 53 - 29, 2017);
    const r2 = hash2D(i * 71 + 41, 3023);
    const r3 = hash2D(i * 89 - 17, 4001);

    const angle = i * 2.3999632297 + (r0 - 0.5) * 0.6;
    const radius = 6 + Math.sqrt((i + 0.5) / FLOOR_SAMPLES) * 168;
    const x = Math.cos(angle) * radius * 1.05;
    const z = 54 + Math.sin(angle) * radius * 0.92;

    if (Math.hypot(x, z) > PHOTOREAL_WORLD_HALF_EXTENT - 20) continue;
    if (distanceToSafeCityCenter(x, z) < SAFE_CITY_DOME_RADIUS + 8) continue;
    if (Math.hypot(x - ISLAND_OVERLOOK_SPAWN.x, z - ISLAND_OVERLOOK_SPAWN.z) < 4.8) continue;
    if (Math.hypot(x - CAMPFIRE_OUTPOST_POS.x, z - CAMPFIRE_OUTPOST_POS.z) < 8.5) continue;
    if (Math.hypot(x - WATERFALL_POOL_CENTER.x, z - WATERFALL_POOL_CENTER.z) < WATERFALL_POOL_RADIUS - 1) continue;
    if (distToPolyline(x, z, TRAIL_WAYPOINTS) < 2.6) continue;

    const y = getPhotorealGroundHeight(x, z);
    if (y < PHOTOREAL_WATER_LEVEL + 0.7 || y > 38) continue;
    const norm = getPhotorealTerrainNormal(x, z);
    if (norm.y < 0.76) continue;

    const patch = fbm2D(x * 0.038 + 6.4, z * 0.038 - 3.9, 2) * 0.5 + 0.5;
    const yaw = r1 * Math.PI * 2;

    if (r2 < 0.34) {
      // Grass.glb native height = 1.01m -> 0.38..0.64 yields natural knee-high grass tufts
      buckets.grass.push({
        position: [x, y - 0.04, z],
        rotation: [0, yaw, 0],
        scale: [0.68 + r3 * 0.38, 0.38 + r3 * 0.26, 0.68 + r3 * 0.38],
        color: [0.82 + patch * 0.2, 0.96 + r0 * 0.08, 0.78],
      });
    } else if (r2 < 0.56) {
      buckets.ferns.push({
        position: [x, y - 0.06, z],
        rotation: [0, yaw, 0],
        scale: 0.92 + r3 * 0.9,
        color: [0.76 + patch * 0.22, 0.95, 0.74],
      });
    } else if (r2 < 0.74) {
      // Flowers.glb native height = 0.83m -> 0.38..0.58 yields natural meadow flowers
      if (patch > 0.42) {
        buckets.flowers.push({
          position: [x, y - 0.03, z],
          rotation: [0, yaw, 0],
          scale: 0.38 + r3 * 0.20,
        });
      }
    } else if (r2 < 0.85) {
      (r3 < 0.55 ? buckets.bushes : buckets.berryBushes).push({
        position: [x, y - 0.14, z],
        rotation: [0, yaw, 0],
        scale: 0.78 + r0 * 0.75,
        color: [0.82, 0.94, 0.80],
      });
    } else if (r2 < 0.92) {
      const bSc = 1.35 + r3 * 1.7;
      if (r3 < 0.55) {
        buckets.mossRocks1.push({
          position: [x, y - 0.24, z],
          rotation: [(r0 - 0.5) * 0.16, yaw, (r1 - 0.5) * 0.16],
          scale: [bSc * 1.48, bSc * 0.76, bSc * 1.42],
          color: [0.80, 0.86, 0.79],
        });
      } else {
        buckets.mossRocks3.push({
          position: [x, y - 0.24, z],
          rotation: [(r0 - 0.5) * 0.16, yaw, (r1 - 0.5) * 0.16],
          scale: [bSc * 1.18, bSc * 0.92, bSc * 1.15],
          color: [0.80, 0.86, 0.79],
        });
      }
      addForestCollider(grid, {
        x,
        z,
        baseY: y - 0.3,
        topY: y + bSc * 0.85,
        radius: bSc * 0.48,
      });
    } else if (r2 < 0.965) {
      buckets.fallenLogs.push({
        position: [x, y - 0.14, z],
        rotation: [0, yaw, 0],
        scale: 1.25 + r3 * 0.85,
      });
    } else {
      buckets.mossyStumps.push({
        position: [x, y - 0.14, z],
        rotation: [0, yaw, 0],
        scale: 1.15 + r3 * 0.75,
      });
    }
  }

  cachedForestBuckets = buckets;
  cachedForestColliderGrid = grid;
  return buckets;
}

function getForestColliderGrid(): Map<string, SolidCylinderCollider[]> {
  if (!cachedForestColliderGrid) {
    getIslandForestBuckets();
  }
  return cachedForestColliderGrid!;
}

// ── Solid Collision & Camera Clamping against Ruins, Landmark & ALL Forest Trees/Rocks ──────

function resolveCylList(
  list: ReadonlyArray<SolidCylinderCollider>,
  pos: { x: number; y: number; z: number },
  vel: { x: number; y?: number; z: number } | undefined,
  actorRadius: number
): boolean {
  let hit = false;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (pos.y > c.topY || pos.y + 1.8 < c.baseY - 0.5) continue;
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const minDist = c.radius + actorRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-4 ? dx / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;
      pos.x = c.x + nx * minDist;
      pos.z = c.z + nz * minDist;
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
  return hit;
}

function clampCameraCylList(
  list: ReadonlyArray<SolidCylinderCollider>,
  anchor: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number },
  camRadius: number
): void {
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (camPos.y > c.topY || camPos.y < c.baseY - 0.5) continue;
    const dx = camPos.x - c.x;
    const dz = camPos.z - c.z;
    const minDist = c.radius + camRadius;
    if (dx * dx + dz * dz < minDist * minDist) {
      const ax = anchor.x - c.x;
      const az = anchor.z - c.z;
      const aLen = Math.hypot(ax, az) || 1;
      camPos.x = c.x + (ax / aLen) * (minDist + 0.15);
      camPos.z = c.z + (az / aLen) * (minDist + 0.15);
    }
  }
}

export function resolveIslandEnvironmentCollision(
  pos: { x: number; y: number; z: number },
  vel?: { x: number; y?: number; z: number },
  actorRadius = 0.45
): boolean {
  let hit = resolveCylList(getAncientTempleLayout().colliders, pos, vel, actorRadius);

  // Spatial-hash O(1) collision check against all `.glb` forest tree trunks & mossy boulders!
  const grid = getForestColliderGrid();
  const cx = Math.floor(pos.x / FOREST_COLLIDER_CELL);
  const cz = Math.floor(pos.z / FOREST_COLLIDER_CELL);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const bucket = grid.get(`${cx + dx}_${cz + dz}`);
      if (bucket && resolveCylList(bucket, pos, vel, actorRadius)) {
        hit = true;
      }
    }
  }
  return hit;
}

export function clampIslandEnvironmentCamera(
  anchor: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number },
  camRadius = 0.35
): void {
  clampCameraCylList(getAncientTempleLayout().colliders, anchor, camPos, camRadius);

  const grid = getForestColliderGrid();
  const cx = Math.floor(camPos.x / FOREST_COLLIDER_CELL);
  const cz = Math.floor(camPos.z / FOREST_COLLIDER_CELL);
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const bucket = grid.get(`${cx + dx}_${cz + dz}`);
      if (bucket) clampCameraCylList(bucket, anchor, camPos, camRadius);
    }
  }
}
