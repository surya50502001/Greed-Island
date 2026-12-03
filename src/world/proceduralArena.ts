import { Vec3 } from '../domain/math/vec3';
import { getTerrainDamageDisplacement } from './terrainDamage';

export const ARENA_RADIUS = 72;
export const ARENA_PLAYABLE_RADIUS = 56;
export const SANCTUARY_PLAZA_RADIUS = 13.5;

export interface ArenaPropTransform {
  x: number;
  y: number;
  z: number;
  rotation: number;
  scale: number;
  variant: number;
  tint: [number, number, number];
}

export interface ArenaCrystalBeacon {
  x: number;
  y: number;
  z: number;
  scale: number;
  color: string;
  phaseOffset: number;
}

export interface ArenaLantern {
  x: number;
  y: number;
  z: number;
  rotation: number;
  color: string;
}

export interface ArenaFloatingIsle {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
  rotation: number;
  bobSpeed: number;
  bobOffset: number;
  hasCrystal: boolean;
}

export interface ArenaWorldLayout {
  trees: ArenaPropTransform[];
  pines: ArenaPropTransform[];
  outerPines: ArenaPropTransform[];
  bushes: ArenaPropTransform[];
  ferns: ArenaPropTransform[];
  fallenLogs: ArenaPropTransform[];
  rocks: ArenaPropTransform[];
  grassTufts: ArenaPropTransform[];
  flowers: ArenaPropTransform[];
  ruinPillars: ArenaPropTransform[];
  gatePillars: ArenaPropTransform[];
  gateLintels: Array<{ x: number; y: number; z: number; rotation: number; width: number }>;
  crystals: ArenaCrystalBeacon[];
  lanterns: ArenaLantern[];
  floatingIsles: ArenaFloatingIsle[];
}

function seededRandom(seed: number): () => number {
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

/** Minimum horizontal distance from (x, z) to the 4 cardinal stone pathways leading out to shrine gates. */
export function getCardinalPathDistance(x: number, z: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const r = Math.hypot(x, z);
  if (r <= SANCTUARY_PLAZA_RADIUS) return 0;
  if (r > 38) return Math.min(Math.hypot(ax, r - 38), Math.hypot(az, r - 38));
  return Math.min(ax, az);
}

/**
 * Pure procedural stylized clearing heightmap:
 *  - r <= 14m: flat carved sanctuary stone plaza at y = 0
 *  - 14..42m: gently rolling lush combat meadow
 *  - 42..72m: soft natural valley rim hills framing the horizon
 */
export function getArenaGroundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const plazaBlend = smoothstep(SANCTUARY_PLAZA_RADIUS, 19.5, r);
  const pathClear = smoothstep(2.0, 5.2, getCardinalPathDistance(x, z));

  const gentleMeadow =
    (Math.sin(x * 0.085) * Math.cos(z * 0.082) * 0.55 +
      Math.sin((x + z) * 0.055) * 0.35 +
      0.15) *
    plazaBlend *
    (0.35 + 0.65 * pathClear);

  const rimT = smoothstep(42, ARENA_RADIUS, r);
  const rimHills =
    rimT *
    rimT *
    (5.8 + Math.sin(Math.atan2(z, x) * 5.0 + 0.4) * 1.35 + Math.cos(r * 0.25) * 0.45);

  return Math.max(-6.5, gentleMeadow + rimHills + getTerrainDamageDisplacement(x, z));
}

/** Finite-difference unit surface normal matching `getArenaGroundHeight`. */
export function getArenaTerrainNormal(x: number, z: number, out?: Vec3): Vec3 {
  const eps = 0.35;
  const hL = getArenaGroundHeight(x - eps, z);
  const hR = getArenaGroundHeight(x + eps, z);
  const hD = getArenaGroundHeight(x, z - eps);
  const hU = getArenaGroundHeight(x, z + eps);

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

/** Vertex color & texture-free stylized surface blend for the procedural arena mesh. */
export function getArenaSurfaceColor(
  x: number,
  z: number,
  slope: number
): { color: [number, number, number]; zone: 'plaza' | 'path' | 'grass' | 'rim' } {
  const r = Math.hypot(x, z);
  const pathDist = getCardinalPathDistance(x, z);

  // Carved sanctuary stone plaza center
  if (r <= SANCTUARY_PLAZA_RADIUS) {
    const ring = smoothstep(SANCTUARY_PLAZA_RADIUS - 1.2, SANCTUARY_PLAZA_RADIUS, r);
    const tileNoise = (Math.sin(x * 1.4) * Math.cos(z * 1.4)) * 0.03;
    return {
      color: [
        0.26 - ring * 0.04 + tileNoise,
        0.29 - ring * 0.02 + tileNoise,
        0.35 - ring * 0.04 + tileNoise,
      ],
      zone: 'plaza',
    };
  }

  // Cardinal stone pathways
  if (r <= 37.5 && pathDist <= 2.35) {
    const edge = smoothstep(1.3, 2.35, pathDist);
    const stone: [number, number, number] = [0.31, 0.34, 0.4];
    const grass: [number, number, number] = [0.22, 0.52, 0.25];
    return {
      color: [
        stone[0] * (1 - edge) + grass[0] * edge,
        stone[1] * (1 - edge) + grass[1] * edge,
        stone[2] * (1 - edge) + grass[2] * edge,
      ],
      zone: 'path',
    };
  }

  // Meadow grass to deep shaded forest floor & mossy rim rock
  const rockSlope = smoothstep(0.34, 0.68, slope);
  const forestDepth = smoothstep(16.5, 42.0, r);
  const needlePatch = Math.sin(x * 0.22 + 0.7) * Math.cos(z * 0.21 - 0.4) * 0.5 + 0.5;

  // Inner sunny glade -> rich deep woodland moss & humus
  const gladeR = 0.17;
  const gladeG = 0.40;
  const gladeB = 0.19;

  const deepR = 0.10 + needlePatch * 0.05;
  const deepG = 0.24 + (1 - needlePatch) * 0.06;
  const deepB = 0.11 + (1 - needlePatch) * 0.03;

  const gR = gladeR * (1 - forestDepth) + deepR * forestDepth;
  const gG = gladeG * (1 - forestDepth) + deepG * forestDepth;
  const gB = gladeB * (1 - forestDepth) + deepB * forestDepth;

  const rR = 0.28;
  const rG = 0.31;
  const rB = 0.35;

  return {
    color: [
      gR * (1 - rockSlope) + rR * rockSlope,
      gG * (1 - rockSlope) + rG * rockSlope,
      gB * (1 - rockSlope) + rB * rockSlope,
    ],
    zone: rockSlope > 0.45 ? 'rim' : 'grass',
  };
}

let cachedLayout: ArenaWorldLayout | null = null;

export function generateArenaWorldLayout(): ArenaWorldLayout {
  const rand = seededRandom(42077);
  const trees: ArenaPropTransform[] = [];
  const pines: ArenaPropTransform[] = [];
  const outerPines: ArenaPropTransform[] = [];
  const bushes: ArenaPropTransform[] = [];
  const ferns: ArenaPropTransform[] = [];
  const fallenLogs: ArenaPropTransform[] = [];
  const rocks: ArenaPropTransform[] = [];
  const grassTufts: ArenaPropTransform[] = [];
  const flowers: ArenaPropTransform[] = [];
  const ruinPillars: ArenaPropTransform[] = [];
  const gatePillars: ArenaPropTransform[] = [];
  const gateLintels: Array<{ x: number; y: number; z: number; rotation: number; width: number }> = [];
  const crystals: ArenaCrystalBeacon[] = [];
  const lanterns: ArenaLantern[] = [];
  const floatingIsles: ArenaFloatingIsle[] = [];

  // 1. 4 Sacred Cardinal Gateways at r = 34m + glowing floating crystals
  const gateCoords: Array<{ x: number; z: number; rot: number; color: string }> = [
    { x: 0, z: -34, rot: 0, color: '#38bdf8' },
    { x: 0, z: 34, rot: 0, color: '#a855f7' },
    { x: 34, z: 0, rot: Math.PI / 2, color: '#38bdf8' },
    { x: -34, z: 0, rot: Math.PI / 2, color: '#a855f7' },
  ];
  for (let i = 0; i < gateCoords.length; i++) {
    const g = gateCoords[i];
    const cosR = Math.cos(g.rot);
    const sinR = Math.sin(g.rot);
    const halfSpan = 2.6;
    const lx = g.x - cosR * halfSpan;
    const lz = g.z + sinR * halfSpan;
    const rx = g.x + cosR * halfSpan;
    const rz = g.z - sinR * halfSpan;
    const ly = getArenaGroundHeight(lx, lz);
    const ry = getArenaGroundHeight(rx, rz);
    const baseY = Math.min(ly, ry);
    gatePillars.push(
      { x: lx, y: ly, z: lz, rotation: g.rot, scale: 1.0, variant: 0, tint: [0.48, 0.51, 0.58] },
      { x: rx, y: ry, z: rz, rotation: g.rot, scale: 1.0, variant: 0, tint: [0.48, 0.51, 0.58] }
    );
    gateLintels.push({
      x: g.x,
      y: baseY + 5.1,
      z: g.z,
      rotation: g.rot,
      width: 6.8,
    });
    crystals.push({
      x: g.x,
      y: baseY + 3.25,
      z: g.z,
      scale: 0.9,
      color: g.color,
      phaseOffset: i * 1.4,
    });
  }

  // 2. 8 Sanctuary Corner Stone Lanterns around the plaza & outer paths
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const lx = Math.cos(ang) * 13.6;
    const lz = Math.sin(ang) * 13.6;
    lanterns.push({
      x: lx,
      y: getArenaGroundHeight(lx, lz),
      z: lz,
      rotation: ang + Math.PI,
      color: i % 2 === 0 ? '#7dd3fc' : '#c084fc',
    });
  }
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const lx = Math.cos(ang) * 28.5;
    const lz = Math.sin(ang) * 28.5;
    lanterns.push({
      x: lx,
      y: getArenaGroundHeight(lx, lz),
      z: lz,
      rotation: ang + Math.PI,
      color: '#fde047',
    });
  }

  // 3. 16 Ancient Ruin Columns ringed at r = 21..31m (keeping pathways clear)
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2 + 0.19;
    const rad = 21.5 + (i % 3) * 3.8;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (getCardinalPathDistance(x, z) < 3.4) continue;
    ruinPillars.push({
      x,
      y: getArenaGroundHeight(x, z),
      z,
      rotation: rand() * Math.PI * 2,
      scale: 0.85 + rand() * 0.45,
      variant: i % 2, // 0 = intact tall column, 1 = broken stepped ruin column
      tint: [0.46 + rand() * 0.08, 0.49 + rand() * 0.08, 0.56 + rand() * 0.08],
    });
  }

  // 4. Deep Thick Forest: 95 Broad-leaf Trees + 185 Towering Pines (r = 18.5..70.5m) + 140 Outer Ridge Pines
  const isClearSpot = (x: number, z: number, minPath: number): boolean => {
    const r = Math.hypot(x, z);
    if (r < SANCTUARY_PLAZA_RADIUS + 5.0 || r > ARENA_RADIUS - 1.5) return false;
    if (getCardinalPathDistance(x, z) < minPath) return false;
    for (const p of ruinPillars) {
      if (Math.hypot(x - p.x, z - p.z) < 3.0) return false;
    }
    return true;
  };

  for (let attempt = 0; attempt < 1600 && trees.length + pines.length < 280; attempt++) {
    const ang = rand() * Math.PI * 2;
    const rad = 19.5 + Math.pow(rand(), 0.62) * 51.0;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (!isClearSpot(x, z, 4.1)) continue;

    // Tighter spacing further into the woods so the canopy closes into a dense forest wall
    const minSpacing = rad > 36 ? 2.55 : 3.35;
    let tooClose = false;
    for (let i = 0; i < trees.length; i++) {
      if (Math.hypot(x - trees[i].x, z - trees[i].z) < minSpacing) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      for (let i = 0; i < pines.length; i++) {
        if (Math.hypot(x - pines[i].x, z - pines[i].z) < minSpacing) {
          tooClose = true;
          break;
        }
      }
    }
    if (tooClose) continue;

    const wantPine = rad > 38 ? rand() < 0.72 : rand() < 0.56;
    if (wantPine && pines.length < 185) {
      pines.push({
        x,
        y: getArenaGroundHeight(x, z),
        z,
        rotation: rand() * Math.PI * 2,
        scale: 1.05 + rand() * 1.0,
        variant: Math.floor(rand() * 3),
        tint: [0.68 + rand() * 0.24, 0.84 + rand() * 0.24, 0.76 + rand() * 0.24],
      });
    } else if (trees.length < 95) {
      trees.push({
        x,
        y: getArenaGroundHeight(x, z),
        z,
        rotation: rand() * Math.PI * 2,
        scale: 1.0 + rand() * 0.75,
        variant: Math.floor(rand() * 3),
        tint: [0.74 + rand() * 0.26, 0.86 + rand() * 0.24, 0.72 + rand() * 0.22],
      });
    } else if (pines.length < 185) {
      pines.push({
        x,
        y: getArenaGroundHeight(x, z),
        z,
        rotation: rand() * Math.PI * 2,
        scale: 1.05 + rand() * 1.0,
        variant: Math.floor(rand() * 3),
        tint: [0.68 + rand() * 0.24, 0.84 + rand() * 0.24, 0.76 + rand() * 0.24],
      });
    }
  }

  // Outer backdrop ridge forest (140 tall silhouette pines framing the valley rim)
  for (let attempt = 0; attempt < 520 && outerPines.length < 140; attempt++) {
    const ang = rand() * Math.PI * 2;
    const rad = ARENA_RADIUS - 1.0 + rand() * 25.0;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    let tooClose = false;
    for (let i = 0; i < outerPines.length; i++) {
      if (Math.hypot(x - outerPines[i].x, z - outerPines[i].z) < 3.1) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    outerPines.push({
      x,
      y: getArenaGroundHeight(x, z),
      z,
      rotation: rand() * Math.PI * 2,
      scale: 1.5 + rand() * 1.0,
      variant: Math.floor(rand() * 3),
      tint: [0.58 + rand() * 0.22, 0.78 + rand() * 0.22, 0.70 + rand() * 0.22],
    });
  }

  // 5. Stylized Faceted Boulders & Mossy Rocks (64) + Glowing Rim Crystal Shards (8)
  for (let attempt = 0; attempt < 340 && rocks.length < 64; attempt++) {
    const ang = rand() * Math.PI * 2;
    const rad = 18.5 + rand() * 46;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (!isClearSpot(x, z, 3.6)) continue;
    if (rocks.some((o) => Math.hypot(x - o.x, z - o.z) < 2.6)) continue;
    rocks.push({
      x,
      y: getArenaGroundHeight(x, z) - 0.1,
      z,
      rotation: rand() * Math.PI * 2,
      scale: 0.75 + rand() * 1.25,
      variant: Math.floor(rand() * 3),
      tint: [0.75 + rand() * 0.2, 0.84 + rand() * 0.18, 0.82 + rand() * 0.16],
    });
  }

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + 0.38;
    const rad = 41 + (i % 2) * 7.5;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    crystals.push({
      x,
      y: getArenaGroundHeight(x, z) + 0.95,
      z,
      scale: 1.15 + (i % 3) * 0.35,
      color: i % 2 === 0 ? '#38bdf8' : '#c084fc',
      phaseOffset: i * 0.9,
    });
  }

  // 6. Undergrowth: Bushes (130), Ferns (220), Fallen Logs (24), Swaying Grass (900), Flowers (160)
  for (let attempt = 0; attempt < 460 && bushes.length < 130; attempt++) {
    const ang = rand() * Math.PI * 2;
    const rad = 16.5 + rand() * 45;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (getCardinalPathDistance(x, z) < 3.1) continue;
    bushes.push({
      x,
      y: getArenaGroundHeight(x, z),
      z,
      rotation: rand() * Math.PI * 2,
      scale: 0.72 + rand() * 0.82,
      variant: Math.floor(rand() * 2),
      tint: [0.72 + rand() * 0.28, 0.84 + rand() * 0.24, 0.74 + rand() * 0.24],
    });
  }

  for (let attempt = 0; attempt < 520 && ferns.length < 220; attempt++) {
    const ang = rand() * Math.PI * 2;
    const rad = 16.0 + rand() * 42;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (getCardinalPathDistance(x, z) < 2.9) continue;
    ferns.push({
      x,
      y: getArenaGroundHeight(x, z),
      z,
      rotation: rand() * Math.PI * 2,
      scale: 0.78 + rand() * 0.75,
      variant: Math.floor(rand() * 3),
      tint: [0.74 + rand() * 0.24, 0.88 + rand() * 0.22, 0.72 + rand() * 0.2],
    });
  }

  for (let attempt = 0; attempt < 180 && fallenLogs.length < 24; attempt++) {
    const ang = rand() * Math.PI * 2;
    const rad = 20.5 + rand() * 31;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (!isClearSpot(x, z, 4.5)) continue;
    if (fallenLogs.some((o) => Math.hypot(x - o.x, z - o.z) < 5.5)) continue;
    fallenLogs.push({
      x,
      y: getArenaGroundHeight(x, z) + 0.16,
      z,
      rotation: rand() * Math.PI * 2,
      scale: 0.85 + rand() * 0.45,
      variant: 0,
      tint: [0.82 + rand() * 0.18, 0.84 + rand() * 0.18, 0.78 + rand() * 0.16],
    });
  }

  for (let i = 0; i < 1100 && grassTufts.length < 900; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 14.5 + Math.pow(rand(), 0.78) * 46;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (getCardinalPathDistance(x, z) < 2.7) continue;
    grassTufts.push({
      x,
      y: getArenaGroundHeight(x, z),
      z,
      rotation: rand() * Math.PI * 2,
      scale: 0.72 + rand() * 0.78,
      variant: Math.floor(rand() * 3),
      tint: [0.75 + rand() * 0.25, 0.88 + rand() * 0.22, 0.72 + rand() * 0.22],
    });
  }

  for (let i = 0; i < 240 && flowers.length < 160; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = 15.2 + rand() * 34;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    if (getCardinalPathDistance(x, z) < 2.8) continue;
    const palette: Array<[number, number, number]> = [
      [0.98, 0.84, 0.28],
      [0.72, 0.92, 1.0],
      [0.88, 0.62, 0.98],
    ];
    flowers.push({
      x,
      y: getArenaGroundHeight(x, z),
      z,
      rotation: rand() * Math.PI * 2,
      scale: 0.75 + rand() * 0.55,
      variant: i % 3,
      tint: palette[i % palette.length],
    });
  }

  // 7. Distant Stylized Floating Sky Monoliths around r = 86..126m
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + 0.14;
    const rad = 88 + (i % 3) * 17;
    floatingIsles.push({
      x: Math.cos(ang) * rad,
      y: 10 + (i % 4) * 5.2,
      z: Math.sin(ang) * rad,
      radius: 4.5 + (i % 3) * 2.2,
      height: 5.5 + (i % 3) * 2.5,
      rotation: ang * 1.7,
      bobSpeed: 0.55 + (i % 3) * 0.18,
      bobOffset: i * 1.1,
      hasCrystal: i % 2 === 0,
    });
  }

  return {
    trees,
    pines,
    outerPines,
    bushes,
    ferns,
    fallenLogs,
    rocks,
    grassTufts,
    flowers,
    ruinPillars,
    gatePillars,
    gateLintels,
    crystals,
    lanterns,
    floatingIsles,
  };
}

export function getCachedArenaLayout(): ArenaWorldLayout {
  if (!cachedLayout) cachedLayout = generateArenaWorldLayout();
  return cachedLayout;
}

interface ArenaCylinderCollider {
  id: number;
  x: number;
  z: number;
  minY: number;
  maxY: number;
  radius: number;
}

const ARENA_CELL = 16;
let cachedArenaGrid: Map<number, ArenaCylinderCollider[]> | null = null;

function hashArenaCell(cx: number, cz: number): number {
  return ((cx + 256) << 10) | ((cz + 256) & 0x3ff);
}

function getArenaCollisionGrid(): Map<number, ArenaCylinderCollider[]> {
  if (cachedArenaGrid) return cachedArenaGrid;
  const grid = new Map<number, ArenaCylinderCollider[]>();
  const layout = getCachedArenaLayout();
  let nextId = 1;

  const add = (x: number, minY: number, z: number, height: number, radius: number) => {
    const col: ArenaCylinderCollider = { id: nextId++, x, z, minY, maxY: minY + height, radius };
    const minCx = Math.floor((x - radius - 1.5) / ARENA_CELL);
    const maxCx = Math.floor((x + radius + 1.5) / ARENA_CELL);
    const minCz = Math.floor((z - radius - 1.5) / ARENA_CELL);
    const maxCz = Math.floor((z + radius + 1.5) / ARENA_CELL);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = hashArenaCell(cx, cz);
        const list = grid.get(key);
        if (list) list.push(col);
        else grid.set(key, [col]);
      }
    }
  };

  for (const t of layout.trees) {
    if (Math.hypot(t.x, t.z) <= ARENA_PLAYABLE_RADIUS + 5) {
      add(t.x, t.y - 0.1, t.z, 6.2 * t.scale, 0.44 * t.scale);
    }
  }
  for (const p of layout.pines) {
    if (Math.hypot(p.x, p.z) <= ARENA_PLAYABLE_RADIUS + 5) {
      add(p.x, p.y - 0.1, p.z, 7.0 * p.scale, 0.42 * p.scale);
    }
  }
  for (const r of layout.rocks) add(r.x, r.y - 0.1, r.z, 1.5 * r.scale, 0.92 * r.scale);
  for (const c of layout.ruinPillars) add(c.x, c.y - 0.1, c.z, 4.4 * c.scale, 0.56 * c.scale);
  for (const g of layout.gatePillars) add(g.x, g.y - 0.1, g.z, 5.5, 0.58);
  for (const l of layout.lanterns) add(l.x, l.y - 0.1, l.z, 2.5, 0.36);

  cachedArenaGrid = grid;
  return grid;
}

const _visitedArenaIds = new Set<number>();

export function resolveArenaCollision(
  pos: { x: number; y: number; z: number },
  vel?: { x: number; z: number },
  actorRadius = 0.44,
  actorHeight = 1.82
): boolean {
  const grid = getArenaCollisionGrid();
  const minCx = Math.floor((pos.x - actorRadius - 2) / ARENA_CELL);
  const maxCx = Math.floor((pos.x + actorRadius + 2) / ARENA_CELL);
  const minCz = Math.floor((pos.z - actorRadius - 2) / ARENA_CELL);
  const maxCz = Math.floor((pos.z + actorRadius + 2) / ARENA_CELL);

  let collided = false;
  _visitedArenaIds.clear();

  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const list = grid.get(hashArenaCell(cx, cz));
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const col = list[i];
        if (_visitedArenaIds.has(col.id)) continue;
        _visitedArenaIds.add(col.id);
        if (pos.y + actorHeight <= col.minY + 0.05 || pos.y >= col.maxY - 0.05) continue;
        const dx = pos.x - col.x;
        const dz = pos.z - col.z;
        const minDist = col.radius + actorRadius;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minDist * minDist) continue;
        const dist = Math.sqrt(distSq);
        const nx = dist > 1e-5 ? dx / dist : 1;
        const nz = dist > 1e-5 ? dz / dist : 0;
        const pen = minDist - dist;
        pos.x += nx * pen;
        pos.z += nz * pen;
        if (vel) {
          const vn = vel.x * nx + vel.z * nz;
          if (vn < 0) {
            vel.x -= nx * vn;
            vel.z -= nz * vn;
          }
        }
        collided = true;
      }
    }
  }
  return collided;
}

export function clampArenaCameraAgainstColliders(
  anchor: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number },
  camRadius = 0.35
): void {
  const dx = camPos.x - anchor.x;
  const dy = camPos.y - anchor.y;
  const dz = camPos.z - anchor.z;
  const totalLen = Math.hypot(dx, dy, dz);
  if (totalLen < 0.25) return;

  const grid = getArenaCollisionGrid();
  const steps = Math.max(4, Math.min(12, Math.ceil(totalLen / 0.65)));
  const testPt = { x: 0, y: 0, z: 0 };

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    testPt.x = anchor.x + dx * t;
    testPt.y = anchor.y + dy * t;
    testPt.z = anchor.z + dz * t;
    const cx = Math.floor(testPt.x / ARENA_CELL);
    const cz = Math.floor(testPt.z / ARENA_CELL);
    const list = grid.get(hashArenaCell(cx, cz));
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const col = list[i];
      if (testPt.y < col.minY || testPt.y > col.maxY) continue;
      if (Math.hypot(testPt.x - col.x, testPt.z - col.z) < col.radius + camRadius) {
        const clampedT = Math.max(0.28, (s - 1) / steps);
        camPos.x = anchor.x + dx * clampedT;
        camPos.y = anchor.y + dy * clampedT;
        camPos.z = anchor.z + dz * clampedT;
        return;
      }
    }
  }
}

