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
 * Milestone 1: Emerald Sanctum — Handcrafted Fantasy Island Region
 * Pure deterministic layout, terrain sculpting, bridge/temple walkable surfaces,
 * solid collision resolution, and natural biome-clustered flora & ruin placements.
 *
 * Regions composed inside the existing 300m basin (preserving Antokiba Haven & Spawn Bluff):
 *  1. Emerald Cascade Waterfall & Turquoise Plunge Pool (west edge of spawn bluff -> river)
 *  2. Ancient Stone River Bridge (dry arched crossing linking waterfall shore & temple forest)
 *  3. Ancient Overgrown Temple Ruins (tiered mossy sanctuary reclaimed by vines, trees & ferns)
 *  4. Spiritheart Sanctum Spire (distinct silhouette landmark visible across the entire basin)
 *  5. Dense Kena-inspired Multi-Species Forest & Undergrowth (clustered .glb trees, ferns, logs, rocks)
 */

// ── Key World Coordinates ──────────────────────────────────────────────────────────────────

/** Fresh-spawn scenic overlook on the grassy highland bluff looking across the island sanctuary. */
export const ISLAND_OVERLOOK_SPAWN = {
  x: 0,
  z: 8,
} as const;

/** Upper highland spring pool feeding the Emerald Cascade Waterfall on the west bluff rim. */
export const WATERFALL_SPRING_CENTER = { x: -31, z: 26 } as const;
export const WATERFALL_LIP_POS = { x: -42.5, z: 26 } as const;
export const WATERFALL_TOP_Y = 23.6;

/** Deep turquoise plunge pool directly below the waterfall lip, merging into the valley river. */
export const WATERFALL_POOL_CENTER = { x: -55.5, z: 26 } as const;
export const WATERFALL_POOL_RADIUS = 17.5;

/** Picturesque arched stone bridge crossing the valley river downstream of the waterfall. */
export const RIVER_BRIDGE_Z = 86;
export const RIVER_BRIDGE_DECK_HALF_WIDTH = 3.4;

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

/** Cobblestone winding trail waypoints connecting Overlook Bluff -> Bridge -> Ancient Temple. */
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
    [rx - 24, RIVER_BRIDGE_Z - 6],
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
  // Bridge crosses perpendicular to river tangent
  const riverTangentYaw = Math.atan2(dx, 8);
  const halfSpan = getValleyRiverHalfWidth(RIVER_BRIDGE_Z) + 4.5;
  return {
    x: cx,
    z: RIVER_BRIDGE_Z,
    halfSpan,
    yaw: riverTangentYaw,
  };
}

// ── Terrain Sculpting & Surface Splat Blending ──────────────────────────────────────────────

export interface IslandTerrainModification {
  height: number;
  /** [0..1] ancient mossy cobblestone path & ruin courtyard weight */
  cobbleMask: number;
  /** [0..1] wet glistening rock/shoreline weight around waterfall & plunge pool */
  wetMask: number;
  /** [0..1] mossy ancient ruin zone influence */
  ruinMask: number;
}

/**
 * Sculpts the Emerald Cascade Waterfall cliff + plunge pool bowl, the Ancient Temple terraced
 * mossy hill, and computes cobblestone trail & wet-rock surface weights for the PBR terrain shader.
 * Strictly preserves `(0, 0)` spawn bluff flatness and Antokiba Haven city terrace.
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
    // Gentle stepped sanctuary terrace: slightly raised inner sanctum altar
    const innerStep = (1 - smoothstep(7.5, 11.5, distT)) * 0.85;
    const targetH = TEMPLE_ELEVATION + innerStep;
    h = h * (1 - templeBlend) + targetH * templeBlend;
    ruinMask = Math.max(ruinMask, 1 - smoothstep(TEMPLE_INNER_RADIUS, TEMPLE_OUTER_RADIUS + 8, distT));

    // Mossy worn cobblestone paving inside the sanctuary courtyard
    const courtCobble = 1 - smoothstep(TEMPLE_INNER_RADIUS - 2, TEMPLE_INNER_RADIUS + 4, distT);
    const cobbleBreakup = smoothstep(0.28, 0.72, fbm2D(x * 0.14, z * 0.14, 2) * 0.5 + 0.5);
    cobbleMask = Math.max(cobbleMask, courtCobble * (0.45 + cobbleBreakup * 0.55));
  }

  // 2. Emerald Cascade Highland Spring Basin + Dramatic Cliff Escarpment + Plunge Pool
  const dxSpring = x - WATERFALL_SPRING_CENTER.x;
  const dzSpring = z - WATERFALL_SPRING_CENTER.z;
  const distSpring = Math.hypot(dxSpring / 11.5, dzSpring / 8.5);
  if (distSpring < 1.8) {
    const springShelf = 1 - smoothstep(0.75, 1.55, distSpring);
    const poolDip = (1 - smoothstep(0.2, 0.92, distSpring)) * 1.15;
    const targetSpringY = WATERFALL_TOP_Y + 0.35 - poolDip;
    h = h * (1 - springShelf) + targetSpringY * springShelf;
    wetMask = Math.max(wetMask, (1 - smoothstep(0.6, 1.25, distSpring)) * 0.92);
  }

  // Crisp rocky waterfall lip & plunging chute channel between x = -41 and x = -53 around z = 26
  if (x > -66 && x < -35 && Math.abs(z - WATERFALL_LIP_POS.z) < 16) {
    const zFallT = 1 - smoothstep(5.5, 13.5, Math.abs(z - WATERFALL_LIP_POS.z));
    if (x < WATERFALL_LIP_POS.x + 1.5 && x > WATERFALL_POOL_CENTER.x - 4) {
      // Steep S-curve cliff drop with mid-ledge step at ~12m for cascading spray
      const dropU = clamp01((WATERFALL_LIP_POS.x - x) / (WATERFALL_LIP_POS.x - WATERFALL_POOL_CENTER.x + 2));
      const cliffProfile =
        WATERFALL_TOP_Y * (1 - smoothstep(0.05, 0.78, dropU)) +
        Math.sin(dropU * Math.PI * 2) * 1.15 -
        smoothstep(0.65, 1.0, dropU) * 2.8;
      h = h * (1 - zFallT * 0.92) + cliffProfile * (zFallT * 0.92);
      wetMask = Math.max(wetMask, zFallT * 0.98);
    }
  }

  // Deep crystal-emerald plunge pool basin at (-55.5, 26) seamlessly feeding the river
  const dxPool = x - WATERFALL_POOL_CENTER.x;
  const dzPool = z - WATERFALL_POOL_CENTER.z;
  const distPool = Math.hypot(dxPool, dzPool);
  if (distPool < WATERFALL_POOL_RADIUS + 14) {
    const poolDeep = 1 - smoothstep(WATERFALL_POOL_RADIUS * 0.48, WATERFALL_POOL_RADIUS * 1.08, distPool);
    const poolShore = 1 - smoothstep(WATERFALL_POOL_RADIUS * 0.85, WATERFALL_POOL_RADIUS + 11, distPool);
    // Keep east cliff edge crisp so the waterfall wall stays tall
    const eastCliffProtect = smoothstep(-47.5, -41.5, x);
    const carveW = 1 - eastCliffProtect;
    const poolBedY = PHOTOREAL_WATER_LEVEL - 3.6;
    const shoreY = PHOTOREAL_WATER_LEVEL + 1.15;
    h = h * (1 - poolShore * 0.65 * carveW) + shoreY * (poolShore * 0.65 * carveW);
    h = h * (1 - poolDeep * carveW) + poolBedY * (poolDeep * carveW);
    wetMask = Math.max(wetMask, poolShore * 0.92);
  }

  // 3. Winding Ancient Mossy Cobblestone Trails (Overlook -> Temple & Overlook -> River Bridge)
  const trailDist = Math.min(
    distToPolyline(x, z, TRAIL_WAYPOINTS),
    distToPolyline(x, z, getBridgeTrailWaypoints())
  );
  if (trailDist < 7.5) {
    const trailW = 1 - smoothstep(2.1, 5.4, trailDist);
    // Gentle walkable grading along the temple approach ramp so players never get stuck on cliffs
    if (trailDist < 6.0 && z > 24 && z < 84 && x > 6 && x < 54) {
      const rampT = clamp01((z - 22) / (76 - 22));
      const rampTargetY = 25.5 * (1 - rampT) + TEMPLE_ELEVATION * rampT - Math.sin(rampT * Math.PI) * 3.8;
      const gradeW = (1 - smoothstep(2.5, 6.0, trailDist)) * 0.55;
      h = h * (1 - gradeW) + rampTargetY * gradeW;
    }
    const worn = smoothstep(0.22, 0.78, fbm2D(x * 0.19 + 1.3, z * 0.19 - 2.1, 2) * 0.5 + 0.5);
    // Don't draw cobbles underwater
    const dryFade = smoothstep(PHOTOREAL_WATER_LEVEL + 0.6, PHOTOREAL_WATER_LEVEL + 2.2, h);
    cobbleMask = Math.max(cobbleMask, trailW * (0.42 + worn * 0.58) * dryFade);
  }

  return { height: h, cobbleMask, wetMask, ruinMask };
}

/**
 * Walkable deck height for handcrafted structures (Arched Stone River Bridge & Temple Sanctuary Dais).
 * Returns -Infinity when the player is not above a walkable deck.
 */
export function getIslandWalkableStructureHeight(x: number, z: number, currentY?: number): number {
  const bridge = getRiverBridgeCenter();
  const dxB = x - bridge.x;
  const dzB = z - bridge.z;
  // Rotate into bridge local frame (local X along bridge span, local Z across deck width)
  const cosY = Math.cos(-bridge.yaw);
  const sinY = Math.sin(-bridge.yaw);
  const lx = dxB * cosY - dzB * sinY;
  const lz = dxB * sinY + dzB * cosY;

  if (Math.abs(lx) <= bridge.halfSpan && Math.abs(lz) <= RIVER_BRIDGE_DECK_HALF_WIDTH) {
    const u = clamp01(Math.abs(lx) / bridge.halfSpan);
    const archLift = (1 - u * u) * 2.1;
    const deckY = PHOTOREAL_WATER_LEVEL + 1.65 + archLift;
    // Allow swimming cleanly underneath the bridge if player is already in water below deck
    if (currentY !== undefined && currentY < deckY - 1.35) {
      return -Infinity;
    }
    return deckY;
  }

  return -Infinity;
}

/**
 * Returns true if (x, z) lies inside a handcrafted landmark/water/trail zone where
 * random procedural destructible trees & stones should stay clear.
 */
export function isInsideIslandKeepClearZone(x: number, z: number): boolean {
  // Ancient Temple Sanctuary courtyard & outer terrace
  if (Math.hypot(x - TEMPLE_CENTER.x, z - TEMPLE_CENTER.z) < TEMPLE_OUTER_RADIUS + 4) {
    return true;
  }
  // Emerald Cascade Waterfall lip, chute & plunge pool
  if (Math.hypot(x - WATERFALL_POOL_CENTER.x, z - WATERFALL_POOL_CENTER.z) < WATERFALL_POOL_RADIUS + 10) {
    return true;
  }
  if (Math.hypot(x - WATERFALL_SPRING_CENTER.x, z - WATERFALL_SPRING_CENTER.z) < 16) {
    return true;
  }
  // Ancient Stone Bridge & abutments
  const bridge = getRiverBridgeCenter();
  if (Math.hypot(x - bridge.x, z - bridge.z) < bridge.halfSpan + 8) {
    return true;
  }
  // Winding cobblestone trails
  if (distToPolyline(x, z, TRAIL_WAYPOINTS) < 6.2) return true;
  if (distToPolyline(x, z, getBridgeTrailWaypoints()) < 5.5) return true;
  // Scenic spawn overlook clearing
  if (Math.hypot(x - ISLAND_OVERLOOK_SPAWN.x, z - ISLAND_OVERLOOK_SPAWN.z) < 18) return true;

  return false;
}

// ── Solid Collision Specs for Ancient Temple Ruins, Landmark & Waterfall Boulders ───────────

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
  colliderRadius?: number;
  colliderHeight?: number;
}

export interface DrapedVineSpec {
  start: [number, number, number];
  end: [number, number, number];
  sag: number;
  width: number;
  seed: number;
}

export interface AncientTempleLayoutData {
  /** Instanced GLB buckets keyed by URL */
  instancedByUrl: Record<string, InstanceTransform[]>;
  /** Hero unique placed structures (Entrance, Gazebo, Bell_Tower, Bridge, Well, Crystals) */
  heroStructures: RuinPropSpec[];
  /** Overgrown organic hanging vines draped over arches, columns & landmark spire */
  vines: DrapedVineSpec[];
  /** Solid colliders for player & third-person camera clamping */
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
 * Ancient Stone Bridge, and Waterfall/Shoreline Boulders with exact terrain grounding & colliders.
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

  // 1. Grand Overgrown Entrance Archway welcoming players along the NW trail
  const [entX, entZ] = toWorld(0, 20.5);
  const entY = getPhotorealGroundHeight(entX, entZ);
  heroStructures.push({
    url: '/models/landmarks/Entrance.glb',
    position: [entX, entY - 0.35, entZ],
    rotation: [0, TEMPLE_FACING_YAW, 0],
    scale: 1,
    targetHeight: 9.2,
  });
  // Solid entrance archway side piers (center passage wide open!)
  const [entLeftX, entLeftZ] = toWorld(-3.6, 20.5);
  const [entRightX, entRightZ] = toWorld(3.6, 20.5);
  addCollider(entLeftX, entLeftZ, entY, 1.35, 9.0);
  addCollider(entRightX, entRightZ, entY, 1.35, 9.0);

  // Vines hanging from the Entrance Archway lintel
  vines.push(
    { start: [entLeftX, entY + 7.2, entLeftZ], end: [entRightX, entY + 7.4, entRightZ], sag: 1.65, width: 0.72, seed: 1.1 },
    { start: [entLeftX, entY + 7.8, entLeftZ], end: [entX - 1.2, entY + 3.2, entZ], sag: 0.65, width: 0.55, seed: 2.3 },
    { start: [entRightX, entY + 7.6, entRightZ], end: [entX + 1.4, entY + 2.8, entZ], sag: 0.75, width: 0.58, seed: 3.7 }
  );

  // 2. Stepped Ancient Cobblestone Approach Path slabs leading into the courtyard
  for (let s = 0; s < 6; s++) {
    const fwd = 27 - s * 3.8;
    const [px, pz] = toWorld((s % 2 === 0 ? 0.2 : -0.2), fwd);
    const py = getPhotorealGroundHeight(px, pz);
    pushInst(instancedByUrl, '/models/landmarks/Path_Straight.glb', {
      position: [px, py - 0.14, pz],
      rotation: [0, TEMPLE_FACING_YAW + (s % 2 === 0 ? 0.04 : -0.05), 0],
      scale: [1.35, 0.8, 1.15],
      color: [0.84, 0.87, 0.82],
    });
  }

  // 3. Outer Broken Stone Sanctuary Walls framing the circular ruins
  const wallAngles = [0.42, 0.82, 1.24, 1.72, 2.25, 2.75, -0.42, -0.82, -1.24, -1.78, -2.32];
  wallAngles.forEach((relAng, idx) => {
    const ang = TEMPLE_FACING_YAW + relAng;
    const rad = 20.5 + (idx % 2) * 1.1;
    const wx = cx + Math.sin(ang) * rad;
    const wz = cz + Math.cos(ang) * rad;
    const wy = getPhotorealGroundHeight(wx, wz);
    const tilt = ((idx % 3) - 1) * 0.06;
    pushInst(instancedByUrl, '/models/landmarks/ModularStoneWall.glb', {
      position: [wx, wy - 0.45, wz],
      rotation: [tilt * 0.5, ang + Math.PI * 0.5, tilt],
      scale: [1.25, idx % 3 === 0 ? 0.85 : 1.12, 1.2],
      color: [0.82 + (idx % 3) * 0.04, 0.86, 0.80],
    });
    addCollider(wx, wz, wy, 1.6, 4.2);
  });

  // 4. Inner Temple Colonnade — Standing, Half-Broken & Fallen Fluted Stone Columns
  const colCount = 12;
  const colPositions: Array<[number, number, number, boolean]> = [];
  for (let i = 0; i < colCount; i++) {
    const relAng = (i / colCount) * Math.PI * 2;
    // Leave clean wide opening facing the entrance archway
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

    const colScale = isIntact ? 1.55 + (i % 2) * 0.2 : 1.45;
    const leanX = isIntact ? (i % 4 === 0 ? 0.04 : 0) : 0.12;
    const leanZ = isIntact ? 0 : -0.09;

    pushInst(instancedByUrl, url, {
      position: [x, y - 0.35, z],
      rotation: [leanX, ang + i * 0.7, leanZ],
      scale: colScale,
      color: [0.86, 0.89, 0.84],
    });
    addCollider(x, z, y, 1.05, isIntact ? 8.2 : 4.0);
    colPositions.push([x, y + (isIntact ? 6.8 : 3.2), z, isIntact]);
  }

  // Drape natural hanging jungle vines between neighboring intact temple columns!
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

  // Fallen moss-draped toppled columns resting half-buried in the grass & ruins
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
      position: [fx, fy + 0.38, fz],
      rotation: [Math.PI * 0.46, TEMPLE_FACING_YAW + yaw, 0.18],
      scale: 1.25 + (i % 2) * 0.2,
      color: [0.80, 0.85, 0.78],
    });
  });

  // 5. HERO VISUAL LANDMARK — The Spiritheart Sanctum Spire
  // Combines a weathered ancient sanctuary pavilion (`Gazebo.glb`) in the courtyard heart
  // with a towering overgrown stone bell-sanctum spire (`Bell_Tower.glb`) rising immediately behind
  // it on the rocky temple crown, crowned with luminous floating jade-turquoise spirit crystals!
  const shrineY = getPhotorealGroundHeight(cx, cz);
  heroStructures.push({
    url: '/models/landmarks/Gazebo.glb',
    position: [cx, shrineY - 0.25, cz],
    rotation: [0, TEMPLE_FACING_YAW, 0],
    scale: 1,
    targetHeight: 8.6,
  });

  const spireY = getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z);
  heroStructures.push({
    url: '/models/landmarks/Bell_Tower.glb',
    position: [LANDMARK_SPIRE_POS.x, spireY - 0.5, LANDMARK_SPIRE_POS.z],
    rotation: [0, TEMPLE_FACING_YAW + Math.PI * 0.25, 0],
    scale: 1,
    targetHeight: 27.5,
  });
  addCollider(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z, spireY, 3.8, 25);

  // Flanking weathered ruined sanctuary tower buttresses creating an unforgettable silhouette from afar
  const [leftTowerX, leftTowerZ] = toWorld(-11.5, -10.5);
  const leftTowerY = getPhotorealGroundHeight(leftTowerX, leftTowerZ);
  heroStructures.push({
    url: '/models/landmarks/LargeSquareTower.glb',
    position: [leftTowerX, leftTowerY - 0.6, leftTowerZ],
    rotation: [0.03, TEMPLE_FACING_YAW - 0.35, -0.02],
    scale: 1,
    targetHeight: 16.5,
  });
  addCollider(leftTowerX, leftTowerZ, leftTowerY, 3.1, 15.5);

  const [rightTowerX, rightTowerZ] = toWorld(12.2, -9.5);
  const rightTowerY = getPhotorealGroundHeight(rightTowerX, rightTowerZ);
  heroStructures.push({
    url: '/models/landmarks/WatchTowerWRoof.glb',
    position: [rightTowerX, rightTowerY - 0.6, rightTowerZ],
    rotation: [-0.02, TEMPLE_FACING_YAW + 0.5, 0.03],
    scale: 1,
    targetHeight: 14.2,
  });
  addCollider(rightTowerX, rightTowerZ, rightTowerY, 2.7, 13.5);

  // Sweeping hanging vines connecting the towering central Spire to the flanking ruined towers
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

  // Ancient mossy stone well & tall weathered sanctuary candelabras framing the altar path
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
      scale: 1.25,
    });
  });

  // 6. Nature Reclaiming the Temple — Mossy boulders, gnarled trees, ferns & bushes bursting from stone seams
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
    pushInst(instancedByUrl, url, {
      position: [rx, ry - sc * 0.24, rz],
      rotation: [(idx % 3 - 1) * 0.12, idx * 1.1, (idx % 2) * 0.1],
      scale: sc,
      color: [0.85, 0.90, 0.82],
    });
    addCollider(rx, rz, ry, sc * 0.62, sc * 1.1);
  });

  // Ancient trees wrapping tightly around the ruined walls & towers (Kena overgrown shrine silhouette!)
  const templeTrees: ReadonlyArray<[number, number, number, string]> = [
    [-15.5, 9.0, 2.8, '/models/nature/CommonTree_2.glb'],
    [16.2, 8.5, 3.1, '/models/nature/CommonTree_1.glb'],
    [-19.5, -4.0, 3.4, '/models/nature/BirchTree_1.glb'],
    [19.2, -6.5, 3.2, '/models/nature/CommonTree_2.glb'],
    [-7.5, -17.0, 3.7, '/models/nature/CommonTree_1.glb'],
    [8.8, -16.5, 3.5, '/models/nature/PineTree_1.glb'],
    [-24.0, 14.0, 2.6, '/models/nature/BirchTree_1.glb'],
    [24.5, 13.0, 2.9, '/models/nature/CommonTree_1.glb'],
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
    addCollider(tx, tz, ty, 0.85, sc * 4.0);
  });

  // Dense ferns, berry bushes, wildflowers & mossy logs hugging the ruins' stone crevices
  for (let i = 0; i < 64; i++) {
    const r0 = hash2D(i * 13 + 7, 913);
    const r1 = hash2D(i * 29 - 11, 419);
    const r2 = hash2D(i * 41 + 3, 733);
    const ang = r0 * Math.PI * 2;
    const rad = 7.5 + r1 * 21.5;
    const fx = cx + Math.cos(ang) * rad;
    const fz = cz + Math.sin(ang) * rad;
    // Keep front path center clear
    const dTrail = distToPolyline(fx, fz, TRAIL_WAYPOINTS);
    if (dTrail < 2.6) continue;
    const fy = getPhotorealGroundHeight(fx, fz);
    if (r2 < 0.48) {
      pushInst(instancedByUrl, '/models/nature/Plant_1.glb', {
        position: [fx, fy - 0.08, fz],
        rotation: [0, r0 * Math.PI * 2, 0],
        scale: 1.15 + r1 * 1.15,
        color: [0.78 + r2 * 0.25, 0.96, 0.76],
      });
    } else if (r2 < 0.78) {
      pushInst(
        instancedByUrl,
        r2 < 0.64 ? '/models/nature/Bush_1.glb' : '/models/nature/BushBerries_1.glb',
        {
          position: [fx, fy - 0.14, fz],
          rotation: [0, r1 * Math.PI * 2, 0],
          scale: 0.95 + r0 * 0.85,
          color: [0.84, 0.94, 0.82],
        }
      );
    } else {
      pushInst(instancedByUrl, '/models/nature/Flowers.glb', {
        position: [fx, fy - 0.05, fz],
        rotation: [0, r2 * Math.PI * 2, 0],
        scale: 1.05 + r0 * 0.8,
      });
    }
  }

  // 7. Ancient Arched Stone Bridge across the Winding River
  const bridge = getRiverBridgeCenter();
  heroStructures.push({
    url: '/models/landmarks/Bridge.glb',
    position: [bridge.x, PHOTOREAL_WATER_LEVEL + 0.9, bridge.z],
    rotation: [0, bridge.yaw + Math.PI * 0.5, 0],
    scale: 1,
    targetHeight: 6.2,
  });

  // Mossy boulders & weathered stone pillars framing both ends of the River Bridge
  for (const side of [-1, 1]) {
    const cosY = Math.cos(bridge.yaw);
    const sinY = Math.sin(bridge.yaw);
    const bx = bridge.x + cosY * side * (bridge.halfSpan - 1.5);
    const bz = bridge.z + sinY * side * (bridge.halfSpan - 1.5);
    for (const flank of [-1, 1]) {
      const px = bx - sinY * flank * 4.4;
      const pz = bz + cosY * flank * 4.4;
      const py = getPhotorealGroundHeight(px, pz);
      pushInst(instancedByUrl, '/models/landmarks/Column_Broken.glb', {
        position: [px, py - 0.3, pz],
        rotation: [0, bridge.yaw + flank * 0.4, 0],
        scale: 1.05,
        color: [0.84, 0.87, 0.82],
      });
      pushInst(instancedByUrl, '/models/nature/Rock_Moss_1.glb', {
        position: [px + side * 1.4, py - 0.5, pz + flank * 1.8],
        rotation: [0, side + flank, 0],
        scale: 2.2,
      });
    }
  }

  // 8. Dramatic Waterfall Cliff & Emerald Plunge Pool Boulders, Weeping Willows & Ferns
  // Upper waterfall lip framing crags (channelling the falling water cleanly between mossy rocks!)
  const waterfallRocks: ReadonlyArray<[number, number, number, string, boolean]> = [
    // Upper lip shoulders
    [WATERFALL_LIP_POS.x + 1.5, WATERFALL_LIP_POS.z - 8.2, 4.4, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_LIP_POS.x + 2.0, WATERFALL_LIP_POS.z + 8.4, 4.6, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_LIP_POS.x - 1.5, WATERFALL_LIP_POS.z - 11.0, 5.2, '/models/nature/Rock_3.glb', true],
    [WATERFALL_LIP_POS.x - 1.2, WATERFALL_LIP_POS.z + 11.2, 5.0, '/models/nature/Rock_1.glb', true],
    // Mid-cascade cliff ledges breaking the water into layered curtains
    [WATERFALL_LIP_POS.x - 5.5, WATERFALL_LIP_POS.z - 6.8, 4.8, '/models/nature/Rock_Moss_1.glb', false],
    [WATERFALL_LIP_POS.x - 5.2, WATERFALL_LIP_POS.z + 6.9, 5.1, '/models/nature/Rock_Moss_3.glb', false],
    [WATERFALL_LIP_POS.x - 6.0, WATERFALL_LIP_POS.z + 0.6, 3.1, '/models/nature/Rock_Moss_1.glb', false],
    // Plunge pool splash-zone & shoreline boulders
    [WATERFALL_POOL_CENTER.x + 6.5, WATERFALL_POOL_CENTER.z - 12.5, 4.5, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_POOL_CENTER.x + 6.0, WATERFALL_POOL_CENTER.z + 13.0, 4.8, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_POOL_CENTER.x - 12.0, WATERFALL_POOL_CENTER.z - 13.2, 3.8, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_POOL_CENTER.x - 15.5, WATERFALL_POOL_CENTER.z + 2.5, 4.2, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_POOL_CENTER.x - 12.5, WATERFALL_POOL_CENTER.z + 14.5, 3.6, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_POOL_CENTER.x + 2.0, WATERFALL_POOL_CENTER.z + 17.5, 3.2, '/models/nature/Rock_3.glb', true],
    [WATERFALL_POOL_CENTER.x - 2.5, WATERFALL_POOL_CENTER.z - 16.5, 3.4, '/models/nature/Rock_1.glb', true],
    // Spring pool mossy rim stones
    [WATERFALL_SPRING_CENTER.x + 9.5, WATERFALL_SPRING_CENTER.z - 4.5, 2.5, '/models/nature/Rock_Moss_1.glb', true],
    [WATERFALL_SPRING_CENTER.x + 8.0, WATERFALL_SPRING_CENTER.z + 6.2, 2.8, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_SPRING_CENTER.x - 2.0, WATERFALL_SPRING_CENTER.z - 8.5, 2.9, '/models/nature/Rock_Moss_3.glb', true],
    [WATERFALL_SPRING_CENTER.x - 1.5, WATERFALL_SPRING_CENTER.z + 9.0, 2.7, '/models/nature/Rock_Moss_1.glb', true],
  ];
  waterfallRocks.forEach(([rx, rz, sc, url, solid], idx) => {
    const ry = getPhotorealGroundHeight(rx, rz);
    pushInst(instancedByUrl, url, {
      position: [rx, ry - sc * 0.28, rz],
      rotation: [(idx % 3 - 1) * 0.14, idx * 1.45, ((idx + 1) % 3 - 1) * 0.12],
      scale: [sc * 1.15, sc * 0.92, sc],
      color: [0.74, 0.80, 0.76], // damp mossy rock tint
    });
    if (solid) {
      addCollider(rx, rz, ry, sc * 0.65, sc * 1.05);
    }
  });

  // Weeping Willows & Shoreline Ferns framing the Emerald Cascade Plunge Pool & Spring
  const poolWillows: ReadonlyArray<[number, number, number]> = [
    [WATERFALL_POOL_CENTER.x - 18.5, WATERFALL_POOL_CENTER.z - 9.0, 2.9],
    [WATERFALL_POOL_CENTER.x - 17.5, WATERFALL_POOL_CENTER.z + 14.0, 3.2],
    [WATERFALL_POOL_CENTER.x + 1.5, WATERFALL_POOL_CENTER.z + 21.0, 2.6],
    [WATERFALL_SPRING_CENTER.x + 6.5, WATERFALL_SPRING_CENTER.z - 10.5, 2.4],
    [WATERFALL_SPRING_CENTER.x + 7.5, WATERFALL_SPRING_CENTER.z + 11.0, 2.5],
  ];
  poolWillows.forEach(([wx, wz, sc], idx) => {
    const wy = getPhotorealGroundHeight(wx, wz);
    pushInst(instancedByUrl, '/models/nature/Willow_1.glb', {
      position: [wx, wy - 0.32, wz],
      rotation: [0, idx * 1.7 + 0.4, 0],
      scale: sc,
      color: [0.78, 0.94, 0.78],
    });
    addCollider(wx, wz, wy, 0.8, sc * 3.8);
  });

  // Lush mist-fed shoreline ferns & boulders along the river & plunge pool banks
  for (let i = 0; i < 56; i++) {
    const r0 = hash2D(i * 19 + 41, 617);
    const r1 = hash2D(i * 23 - 17, 293);
    const zPos = -15 + r0 * 185;
    const riverX = getValleyRiverCenterX(zPos);
    const hw = getValleyRiverHalfWidth(zPos);
    const side = i % 2 === 0 ? 1 : -1;
    const xPos = riverX + side * (hw + 1.2 + r1 * 6.5);
    if (Math.hypot(xPos - bridge.x, zPos - bridge.z) < 9.5) continue;
    const yPos = getPhotorealGroundHeight(xPos, zPos);
    if (yPos < PHOTOREAL_WATER_LEVEL + 0.1 || yPos > 14) continue;
    const norm = getPhotorealTerrainNormal(xPos, zPos);
    if (norm.y < 0.72) continue;

    if (i % 4 === 0) {
      pushInst(instancedByUrl, i % 8 === 0 ? '/models/nature/Rock_Moss_1.glb' : '/models/nature/Rock_Moss_3.glb', {
        position: [xPos, yPos - 0.35, zPos],
        rotation: [0.1, r0 * Math.PI * 2, -0.08],
        scale: 1.4 + r1 * 1.8,
        color: [0.78, 0.83, 0.78],
      });
    } else if (i % 7 === 0) {
      pushInst(instancedByUrl, '/models/nature/Willow_1.glb', {
        position: [xPos + side * 2.5, getPhotorealGroundHeight(xPos + side * 2.5, zPos) - 0.3, zPos],
        rotation: [0, r1 * Math.PI * 2, 0],
        scale: 2.1 + r0 * 1.1,
        color: [0.80, 0.94, 0.79],
      });
    } else {
      pushInst(instancedByUrl, '/models/nature/Plant_1.glb', {
        position: [xPos, yPos - 0.08, zPos],
        rotation: [0, r1 * Math.PI * 2, 0],
        scale: 1.25 + r0 * 1.15,
        color: [0.72 + r1 * 0.22, 0.94, 0.72],
      });
    }
  }

  cachedTempleLayout = { instancedByUrl, heroStructures, vines, colliders };
  return cachedTempleLayout;
}

// ── Natural Clustered GLB Forest, Undergrowth, Fallen Logs & Mossy Rocks ────────────────────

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

let cachedForestBuckets: IslandForestBuckets | null = null;

/**
 * Generates organic, non-grid, multi-layered Kena-inspired fantasy forest placements using
 * authored `.glb` assets from `public/models/nature/`.
 * Uses low-frequency FBM biome clumping (glade clearings, birch groves, deep moss-fern hollows,
 * sunlit wildflower meadows, and fallen-log clusters) instead of uniform random scatter.
 */
export function getIslandForestBuckets(): IslandForestBuckets {
  if (cachedForestBuckets) return cachedForestBuckets;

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

  // Focus dense handcrafted richness across the explorable primary island sanctuary region
  // (x in [-195, 195], z in [-28, 220]) — right outside Antokiba Haven across the bluff,
  // waterfall valley, riverbanks, and ancient overgrown temple hills!
  const TREE_SAMPLES = 360;
  for (let i = 0; i < TREE_SAMPLES; i++) {
    const r0 = hash2D(i * 17 + 101, i * 3 + 47);
    const r1 = hash2D(i * 23 - 59, i * 7 + 83);
    const r2 = hash2D(i * 31 + 19, i * 11 - 29);
    const r3 = hash2D(i * 43 - 71, i * 13 + 37);

    // Golden-angle jittered spiral distribution -> zero grid lines, organic spacing!
    const angle = i * 2.3999632297 + (r0 - 0.5) * 0.45;
    const radius = 16 + Math.sqrt((i + 0.5) / TREE_SAMPLES) * 198;
    const x = Math.cos(angle) * radius * 1.05;
    const z = 72 + Math.sin(angle) * radius * 0.88;

    if (Math.hypot(x, z) > PHOTOREAL_WORLD_HALF_EXTENT - 16) continue;
    if (distanceToSafeCityCenter(x, z) < SAFE_CITY_DOME_RADIUS + 10) continue;
    if (isInsideIslandKeepClearZone(x, z)) continue;

    // Preserve a framed scenic sightline corridor from Overlook (0, 8) toward the Temple Landmark (58, 92)
    // and toward the Waterfall (-48, 26) so the vistas breathe cinematically!
    const dTempleSight = distToPolyline(x, z, [
      [0, 8],
      [26, 46],
    ]);
    if (dTempleSight < 10.5 && z < 44) continue;

    const y = getPhotorealGroundHeight(x, z);
    if (y < PHOTOREAL_WATER_LEVEL + 1.4 || y > 48) continue;

    const norm = getPhotorealTerrainNormal(x, z);
    if (norm.y < 0.76) continue;

    // Natural clumping: FBM grove mask creates lush dense forest pockets & sunlit glades
    const groveNoise = fbm2D(x * 0.015 + 3.1, z * 0.015 - 2.4, 3) * 0.5 + 0.5;
    if (groveNoise < 0.32 && r2 > 0.35) continue;

    const riverDist = Math.abs(x - getValleyRiverCenterX(z));
    const nearWater = riverDist < getValleyRiverHalfWidth(z) + 18;
    const speciesNoise = fbm2D(x * 0.022 - 7.4, z * 0.022 + 5.2, 2) * 0.5 + 0.5;

    // Natural stylized-realistic color modulation (warm sunlight olive, deep emerald, soft golden birch)
    const lum = 0.84 + r2 * 0.24;
    const warm = (r3 - 0.45) * 0.14;
    const tint: [number, number, number] = [
      lum * (1 + warm),
      lum * (1.02 + warm * 0.35),
      lum * (0.94 - warm * 0.65),
    ];

    const yaw = r1 * Math.PI * 2;
    const tiltX = (r0 - 0.5) * 0.07;
    const tiltZ = (r3 - 0.5) * 0.07;
    const scale = 1.95 + r2 * 1.95 + (groveNoise > 0.68 ? 0.65 : 0);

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

    // Companion undergrowth clustered organically around each tree's root zone (Kena layered forest floor!)
    const underCount = groveNoise > 0.58 ? 3 : 2;
    for (let u = 0; u < underCount; u++) {
      const ua = hash2D(i * 11 + u * 37, 509) * Math.PI * 2;
      const ud = 2.2 + hash2D(i * 19 + u * 53, 811) * 4.8;
      const ux = x + Math.cos(ua) * ud;
      const uz = z + Math.sin(ua) * ud;
      if (isInsideIslandKeepClearZone(ux, uz)) continue;
      const uy = getPhotorealGroundHeight(ux, uz);
      if (uy < PHOTOREAL_WATER_LEVEL + 0.8) continue;
      const uNorm = getPhotorealTerrainNormal(ux, uz);
      if (uNorm.y < 0.74) continue;
      const uPick = hash2D(i * 29 + u * 13, 331);
      if (uPick < 0.42) {
        buckets.ferns.push({
          position: [ux, uy - 0.08, uz],
          rotation: [0, ua, 0],
          scale: 1.05 + uPick * 1.3,
          color: [0.76 + uPick * 0.25, 0.96, 0.74],
        });
      } else if (uPick < 0.72) {
        (uPick < 0.58 ? buckets.bushes : buckets.berryBushes).push({
          position: [ux, uy - 0.15, uz],
          rotation: [0, ua * 1.4, 0],
          scale: 0.9 + (uPick - 0.4) * 2.2,
          color: [0.84, 0.95, 0.82],
        });
      } else if (uPick < 0.86) {
        buckets.mossRocks1.push({
          position: [ux, uy - 0.26, uz],
          rotation: [0.08, ua, -0.06],
          scale: 1.15 + (uPick - 0.7) * 5.5,
          color: [0.82, 0.88, 0.80],
        });
      } else {
        buckets.fallenLogs.push({
          position: [ux, uy - 0.12, uz],
          rotation: [0, ua, 0],
          scale: 1.25 + (uPick - 0.85) * 4.5,
          color: [0.86, 0.88, 0.82],
        });
      }
    }
  }

  // Dedicated rich forest floor layer: wildflowers in sunlit glades, ferns in moist hollows,
  // grass clumps, fallen mossy logs, mossy stumps, and mossy boulder clusters!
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
    // Keep spawn feet clear (radius 4.5m) & plunge pool water clear
    if (Math.hypot(x - ISLAND_OVERLOOK_SPAWN.x, z - ISLAND_OVERLOOK_SPAWN.z) < 4.8) continue;
    if (Math.hypot(x - WATERFALL_POOL_CENTER.x, z - WATERFALL_POOL_CENTER.z) < WATERFALL_POOL_RADIUS - 1) continue;
    if (distToPolyline(x, z, TRAIL_WAYPOINTS) < 2.3) continue;

    const y = getPhotorealGroundHeight(x, z);
    if (y < PHOTOREAL_WATER_LEVEL + 0.7 || y > 38) continue;
    const norm = getPhotorealTerrainNormal(x, z);
    if (norm.y < 0.76) continue;

    const patch = fbm2D(x * 0.038 + 6.4, z * 0.038 - 3.9, 2) * 0.5 + 0.5;
    const yaw = r1 * Math.PI * 2;

    if (r2 < 0.34) {
      buckets.grass.push({
        position: [x, y - 0.06, z],
        rotation: [0, yaw, 0],
        scale: 1.05 + r3 * 0.95,
        color: [0.82 + patch * 0.2, 0.96 + r0 * 0.08, 0.78],
      });
    } else if (r2 < 0.56) {
      buckets.ferns.push({
        position: [x, y - 0.08, z],
        rotation: [0, yaw, 0],
        scale: 1.0 + r3 * 1.05,
        color: [0.76 + patch * 0.22, 0.95, 0.74],
      });
    } else if (r2 < 0.74) {
      // Sunlit wildflowers cluster naturally in open meadow patches
      if (patch > 0.42) {
        buckets.flowers.push({
          position: [x, y - 0.04, z],
          rotation: [0, yaw, 0],
          scale: 0.95 + r3 * 0.85,
        });
      }
    } else if (r2 < 0.85) {
      (r3 < 0.55 ? buckets.bushes : buckets.berryBushes).push({
        position: [x, y - 0.14, z],
        rotation: [0, yaw, 0],
        scale: 0.85 + r0 * 0.9,
        color: [0.82, 0.94, 0.80],
      });
    } else if (r2 < 0.92) {
      (r3 < 0.55 ? buckets.mossRocks1 : buckets.mossRocks3).push({
        position: [x, y - 0.3, z],
        rotation: [(r0 - 0.5) * 0.2, yaw, (r1 - 0.5) * 0.2],
        scale: 1.35 + r3 * 1.9,
        color: [0.80, 0.86, 0.79],
      });
    } else if (r2 < 0.965) {
      buckets.fallenLogs.push({
        position: [x, y - 0.14, z],
        rotation: [0, yaw, 0],
        scale: 1.3 + r3 * 0.9,
      });
    } else {
      buckets.mossyStumps.push({
        position: [x, y - 0.14, z],
        rotation: [0, yaw, 0],
        scale: 1.2 + r3 * 0.85,
      });
    }
  }

  cachedForestBuckets = buckets;
  return buckets;
}

// ── Solid Collision & Camera Clamping against Temple Ruins & Landmark ───────────────────────

export function resolveIslandEnvironmentCollision(
  pos: { x: number; y: number; z: number },
  vel?: { x: number; y?: number; z: number },
  actorRadius = 0.45
): boolean {
  const layout = getAncientTempleLayout();
  let hit = false;

  for (let i = 0; i < layout.colliders.length; i++) {
    const c = layout.colliders[i];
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

export function clampIslandEnvironmentCamera(
  anchor: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number },
  camRadius = 0.35
): void {
  const layout = getAncientTempleLayout();
  for (let i = 0; i < layout.colliders.length; i++) {
    const c = layout.colliders[i];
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
