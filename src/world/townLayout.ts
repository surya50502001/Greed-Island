import { BRIDGE_CROSSINGS, HAMLET_PADS, getMinRoadDistance, getTerrainHeight } from './terrain';

export type TownBucketKey =
  | 'house1'
  | 'house2'
  | 'house3'
  | 'house4'
  | 'inn'
  | 'bellTower'
  | 'blacksmith'
  | 'mill'
  | 'sawmill'
  | 'watchTower'
  | 'squareTower'
  | 'dock'
  | 'dockLong'
  | 'bridge'
  | 'wall'
  | 'entrance'
  | 'market'
  | 'market2'
  | 'gazebo'
  | 'well'
  | 'bonfire'
  | 'bench'
  | 'fence'
  | 'path'
  | 'candelabrum'
  | 'column'
  | 'columnBroken'
  | 'columnBroken2'
  | 'crystal2'
  | 'rockMoss1'
  | 'rockMoss3'
  | 'bushBerries'
  | 'flowers';

export interface TownInstanceTransform {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
}

function createEmptyBuckets(): Record<TownBucketKey, TownInstanceTransform[]> {
  return {
    house1: [],
    house2: [],
    house3: [],
    house4: [],
    inn: [],
    bellTower: [],
    blacksmith: [],
    mill: [],
    sawmill: [],
    watchTower: [],
    squareTower: [],
    dock: [],
    dockLong: [],
    bridge: [],
    wall: [],
    entrance: [],
    market: [],
    market2: [],
    gazebo: [],
    well: [],
    bonfire: [],
    bench: [],
    fence: [],
    path: [],
    candelabrum: [],
    column: [],
    columnBroken: [],
    columnBroken2: [],
    crystal2: [],
    rockMoss1: [],
    rockMoss3: [],
    bushBerries: [],
    flowers: [],
  };
}

/** Counts total authored residential and civic building instances across towns & hamlets. */
export function countTownBuildings(
  arch: Record<TownBucketKey, TownInstanceTransform[]>
): number {
  return (
    arch.house1.length +
    arch.house2.length +
    arch.house3.length +
    arch.house4.length +
    arch.inn.length +
    arch.bellTower.length +
    arch.blacksmith.length +
    arch.mill.length +
    arch.sawmill.length +
    arch.watchTower.length +
    arch.squareTower.length
  );
}

function addInstance(
  buckets: Record<TownBucketKey, TownInstanceTransform[]>,
  key: TownBucketKey,
  x: number,
  z: number,
  scale = 1,
  rotY = 0,
  yOffset = 0
): void {
  buckets[key].push({
    position: [x, getTerrainHeight(x, z) + yOffset, z],
    rotation: [0, rotY, 0],
    scale,
  });
}

function addWallRing(
  buckets: Record<TownBucketKey, TownInstanceTransform[]>,
  cx: number,
  cz: number,
  radius: number,
  segmentsPerArc = 5
): void {
  const gateOpenHalf = 0.24;
  for (let q = 0; q < 4; q++) {
    const startA = q * (Math.PI / 2) + gateOpenHalf;
    const endA = (q + 1) * (Math.PI / 2) - gateOpenHalf;
    for (let i = 0; i < segmentsPerArc; i++) {
      const a = startA + ((i + 0.5) / segmentsPerArc) * (endA - startA);
      const wx = cx + Math.cos(a) * radius;
      const wz = cz + Math.sin(a) * radius;
      addInstance(buckets, 'wall', wx, wz, 1.0, -a);
    }
    const cornerA = (q + 0.5) * (Math.PI / 2);
    const tx = cx + Math.cos(cornerA) * (radius + 1.4);
    const tz = cz + Math.sin(cornerA) * (radius + 1.4);
    addInstance(buckets, 'column', tx, tz, 1.15, 0);
    addInstance(buckets, 'crystal2', tx, tz, 1.05, cornerA, 4.75);
  }
}

function addResidentialRing(
  buckets: Record<TownBucketKey, TownInstanceTransform[]>,
  cx: number,
  cz: number,
  radius: number,
  count: number,
  angleOffset: number,
  cycle: ReadonlyArray<TownBucketKey>,
  roadClearance = 8.2
): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + angleOffset;
    const rad = radius + (i % 2) * 5.5;
    const px = cx + Math.cos(a) * rad;
    const pz = cz + Math.sin(a) * rad;
    if (getMinRoadDistance(px, pz) < roadClearance) continue;
    const kind = cycle[i % cycle.length];
    addInstance(buckets, kind, px, pz, 0.96 + (i % 3) * 0.06, -a - Math.PI / 2);
  }
}

/**
 * Deterministic architectural placements shared by both 3D rendering (`Landmarks.tsx`)
 * and spatial-hash physics collision (`worldCollision.ts`) across 9 towns, 3 arenas,
 * 3 stone river bridges, and 6 roadside hamlets (220+ buildings total).
 */
export function generateTownArchitecture(): Record<TownBucketKey, TownInstanceTransform[]> {
  const b = createEmptyBuckets();

  // =========================================================================
  // 1. ANTOKIBA (HOMETOWN) — (0, 0): Walled Capital + Outer Guild Suburbs
  // =========================================================================
  addInstance(b, 'entrance', 0, -39, 1.05, Math.PI / 2);
  addInstance(b, 'entrance', 0, 39, 1.05, -Math.PI / 2);
  addInstance(b, 'entrance', 39, 0, 1.05, 0);
  addInstance(b, 'entrance', -39, 0, 1.05, Math.PI);
  addWallRing(b, 0, 0, 38.5, 5);

  for (const dist of [13, 21, 29, 46, 54]) {
    addInstance(b, 'path', 0, -dist, 1.0, 0, 0.04);
    addInstance(b, 'path', 0, dist, 1.0, 0, 0.04);
    addInstance(b, 'path', dist, 0, 1.0, Math.PI / 2, 0.04);
    addInstance(b, 'path', -dist, 0, 1.0, Math.PI / 2, 0.04);
  }

  for (const [px, pz, rot] of [
    [7.6, 7.6, 0.78],
    [-7.6, 7.6, -0.78],
    [7.6, -7.6, 2.35],
    [-7.6, -7.6, -2.35],
  ] as const) {
    addInstance(b, 'column', px, pz, 1.0, rot);
    addInstance(b, 'crystal2', px, pz, 1.0, rot, 4.25);
  }
  addInstance(b, 'bench', 6.8, 0, 1.0, -Math.PI / 2);
  addInstance(b, 'bench', -6.8, 0, 1.0, Math.PI / 2);
  addInstance(b, 'well', 9.2, -11.5, 1.0, 0.35);
  addInstance(b, 'bonfire', -9.8, 10.5, 1.0);
  addInstance(b, 'candelabrum', -3.6, -15, 1.0, 0);
  addInstance(b, 'candelabrum', 3.6, -15, 1.0, 0);
  addInstance(b, 'candelabrum', -3.6, 15, 1.0, 0);
  addInstance(b, 'candelabrum', 3.6, 15, 1.0, 0);

  for (const [mx, mz, mrot, kind] of [
    [13.5, 5.5, -1.7, 'market'],
    [15.5, 10.5, -2.0, 'market2'],
    [12.5, -5.5, -1.3, 'market'],
    [-13.5, 5.5, 1.7, 'market2'],
    [-15.5, 10.5, 2.0, 'market'],
    [-13.5, -5.5, 1.3, 'market2'],
  ] as const) {
    addInstance(b, kind, mx, mz, 1.05, mrot);
  }
  addInstance(b, 'gazebo', 16.5, 16.5, 1.05, -2.3);
  addInstance(b, 'gazebo', -16.5, -16.5, 1.05, 0.8);

  const antokibaBuildings: Array<[number, number, number, number, TownBucketKey]> = [
    [-18, -12, 0.65, 1.02, 'house1'],
    [-27, -14, 0.4, 1.15, 'house2'],
    [-14, -24, 1.2, 0.96, 'house3'],
    [-25, -25, 0.78, 1.12, 'inn'],
    [18, -13, -0.7, 1.08, 'blacksmith'],
    [28, -14, -0.35, 0.98, 'house1'],
    [15, -25, -1.1, 1.14, 'house2'],
    [25, -26, -0.82, 1.0, 'house3'],
    [-18, 13, 2.15, 0.98, 'house1'],
    [-28, 14, 2.55, 1.12, 'house2'],
    [-14, 25, 1.85, 1.04, 'house4'],
    [-25, 26, 2.35, 1.08, 'house2'],
    [18, 22, -2.4, 1.15, 'inn'],
    [28, 14, -2.15, 0.96, 'house1'],
    [14, 27, -1.85, 1.05, 'house3'],
    [27, 25, -2.35, 1.12, 'house4'],
    // Outer Guild & Suburban Districts outside walls
    [-16, -49, 0.15, 1.08, 'inn'],
    [16, -49, -0.15, 1.05, 'bellTower'],
    [-28, -46, 0.4, 1.02, 'house4'],
    [28, -46, -0.4, 1.04, 'house1'],
    [49, -15, -1.45, 1.06, 'blacksmith'],
    [49, 15, -1.65, 1.05, 'house2'],
    [54, -28, -1.1, 1.08, 'mill'],
    [-49, -16, 1.45, 1.02, 'house3'],
    [-49, 16, 1.65, 1.05, 'house1'],
    [-55, 28, 1.2, 1.04, 'house4'],
    [-16, 49, 3.0, 1.02, 'house3'],
    [16, 49, -3.0, 1.06, 'inn'],
    [-30, 47, 2.7, 1.0, 'house1'],
    [30, 47, -2.7, 1.02, 'house2'],
  ];
  for (const [hx, hz, hrot, hs, kind] of antokibaBuildings) {
    addInstance(b, kind, hx, hz, hs, hrot);
  }
  for (let c = 0; c < 4; c++) {
    const ca = (c + 0.5) * (Math.PI / 2);
    addInstance(b, 'watchTower', Math.cos(ca) * 41.5, Math.sin(ca) * 41.5, 1.0, -ca);
  }
  addResidentialRing(
    b,
    0,
    0,
    60,
    24,
    0.22,
    ['house1', 'house2', 'house4', 'house3', 'sawmill', 'house2', 'inn', 'house1'],
    9.0
  );

  for (const [fx, fz] of [
    [8.5, 4.5],
    [-8.5, -4.5],
    [11.5, -14],
    [-11.5, 14],
    [19, 8],
    [-19, -8],
  ] as const) {
    addInstance(b, 'flowers', fx, fz, 1.05);
    addInstance(b, 'bushBerries', fx + 2.2, fz - 1.2, 1.0);
  }
  addInstance(b, 'fence', 11.2, 3.8, 1.0, Math.PI / 2);
  addInstance(b, 'fence', -11.2, -3.8, 1.0, Math.PI / 2);

  // =========================================================================
  // 2. MASADORA (-320, 260) — Grand Spell Card Bazaar & Plains City
  // =========================================================================
  const mx = -320;
  const mz = 260;
  addInstance(b, 'entrance', mx, mz - 36, 1.05, Math.PI / 2);
  addInstance(b, 'entrance', mx, mz + 36, 1.05, -Math.PI / 2);
  addInstance(b, 'entrance', mx + 36, mz, 1.05, 0);
  addInstance(b, 'entrance', mx - 36, mz, 1.05, Math.PI);
  addWallRing(b, mx, mz, 35.5, 4);
  addInstance(b, 'well', mx + 7, mz - 7, 1.0, 0.4);
  addInstance(b, 'gazebo', mx, mz, 1.15, 0.2);
  addInstance(b, 'gazebo', mx - 15, mz + 14, 1.0, 1.1);
  addInstance(b, 'bellTower', mx + 16, mz - 16, 1.08, -0.7);
  addInstance(b, 'mill', mx - 46, mz + 18, 1.12, 0.5);
  addInstance(b, 'watchTower', mx - 39, mz - 39, 1.0, 0.78);
  addInstance(b, 'watchTower', mx + 39, mz + 39, 1.0, -2.35);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addInstance(
      b,
      i % 2 === 0 ? 'market' : 'market2',
      mx + Math.cos(a) * 11.5,
      mz + Math.sin(a) * 11.5,
      1.05,
      -a + Math.PI / 2
    );
  }
  addResidentialRing(b, mx, mz, 22, 16, 0.18, ['house2', 'house1', 'house4', 'inn', 'blacksmith', 'house3'], 5.0);
  addResidentialRing(b, mx, mz, 46, 20, 0.35, ['house4', 'house1', 'house3', 'inn', 'sawmill', 'house2'], 8.5);

  // =========================================================================
  // 3. SOUFRABI PORT (520, 310) — Seaside Harbor, Docks & Lighthouse Town
  // =========================================================================
  const sx = 520;
  const sz = 310;
  addInstance(b, 'entrance', sx - 33, sz, 1.0, Math.PI);
  addInstance(b, 'entrance', sx, sz - 33, 1.0, Math.PI / 2);
  addInstance(b, 'well', sx - 8, sz + 8, 1.0, 0.2);
  addInstance(b, 'bonfire', sx + 6, sz - 8, 1.1, 0);
  addInstance(b, 'gazebo', sx, sz, 1.12, 0.6);
  addInstance(b, 'bellTower', sx + 15, sz + 13, 1.25, -0.4);
  addInstance(b, 'watchTower', sx - 28, sz - 24, 1.05, 0.7);
  addInstance(b, 'inn', sx - 16, sz - 12, 1.08, 0.6);
  addInstance(b, 'blacksmith', sx - 18, sz + 14, 1.05, 1.2);
  for (let p = 0; p < 4; p++) {
    addInstance(b, 'dock', sx + 22 + p * 6.5, sz + 16, 1.15, Math.PI / 2, -0.35);
    addInstance(b, 'dockLong', sx + 22 + p * 7.8, sz + 27, 1.0, Math.PI / 2, -0.35);
  }
  addResidentialRing(b, sx, sz, 19, 14, -0.45, ['house4', 'house1', 'house2', 'house3'], 5.5);
  addResidentialRing(b, sx, sz, 41, 16, -0.8, ['house1', 'house3', 'house4', 'inn', 'sawmill', 'house2'], 8.2);
  for (let i = -3; i <= 3; i++) {
    addInstance(b, i % 2 === 0 ? 'market' : 'market2', sx + i * 4.8, sz + 14, 1.0, Math.PI);
  }

  // =========================================================================
  // 4. LIMEIRO FORTRESS (-480, -340) — Northern Citadel & Barracks
  // =========================================================================
  const lx = -480;
  const lz = -340;
  addInstance(b, 'entrance', lx, lz - 34, 1.15, Math.PI / 2);
  addInstance(b, 'entrance', lx, lz + 34, 1.15, -Math.PI / 2);
  addInstance(b, 'entrance', lx + 34, lz, 1.15, 0);
  addInstance(b, 'entrance', lx - 34, lz, 1.15, Math.PI);
  addWallRing(b, lx, lz, 33, 4);
  for (let c = 0; c < 4; c++) {
    const ca = (c + 0.5) * (Math.PI / 2);
    addInstance(b, 'squareTower', lx + Math.cos(ca) * 29, lz + Math.sin(ca) * 29, 1.08, -ca);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addInstance(
      b,
      i % 3 === 0 ? 'columnBroken' : 'column',
      lx + Math.cos(a) * 12,
      lz + Math.sin(a) * 12,
      1.25,
      a
    );
  }
  addResidentialRing(b, lx, lz, 21, 10, 0.35, ['blacksmith', 'house2', 'house4', 'house3', 'inn'], 5.5);
  addResidentialRing(b, lx, lz, 44, 18, 0.2, ['house1', 'house4', 'house2', 'watchTower', 'sawmill', 'house3'], 8.5);

  // =========================================================================
  // 5. RUBICUTA RUINS (-220, -490) — Ancient Temple Valley & Expedition Outpost
  // =========================================================================
  const rx = -220;
  const rz = -490;
  addInstance(b, 'entrance', rx, rz - 12, 1.2, Math.PI / 2);
  addInstance(b, 'entrance', rx, rz + 13, 1.1, -Math.PI / 2);
  addInstance(b, 'column', rx - 9, rz + 3, 1.25, 0);
  addInstance(b, 'columnBroken', rx + 9, rz + 4, 1.15, 0.4);
  addInstance(b, 'columnBroken2', rx - 8.5, rz - 4, 1.05, 0.9);
  addInstance(b, 'columnBroken', rx + 9, rz - 3.5, 1.25, -0.5);
  addInstance(b, 'wall', rx - 12.5, rz, 1.0, Math.PI / 2);
  addInstance(b, 'wall', rx + 12.5, rz, 1.0, Math.PI / 2);
  addInstance(b, 'candelabrum', rx - 3.2, rz, 1.1, 0);
  addInstance(b, 'candelabrum', rx + 3.2, rz, 1.1, 0);
  addInstance(b, 'rockMoss1', rx + 6, rz - 7, 1.15, 0.3);
  addInstance(b, 'rockMoss3', rx - 6, rz + 7, 1.1, 1.1);
  addResidentialRing(b, rx, rz, 28, 10, 0.5, ['house3', 'house4', 'inn', 'watchTower', 'house1', 'blacksmith'], 8.0);

  // =========================================================================
  // 6. AIAI FOREST SHRINE (35, 510) — Emerald Grove Sanctuary & Woodland Town
  // =========================================================================
  const fx = 35;
  const fz = 510;
  addInstance(b, 'entrance', fx, fz - 7.5, 1.0, Math.PI / 2);
  addInstance(b, 'candelabrum', fx - 4.2, fz - 3.0, 1.05, 0);
  addInstance(b, 'candelabrum', fx + 4.2, fz - 3.0, 1.05, 0);
  addInstance(b, 'gazebo', fx - 14, fz - 10, 1.05, 0.5);
  addInstance(b, 'rockMoss1', fx - 5.6, fz + 3.6, 1.1, 0.2);
  addInstance(b, 'rockMoss3', fx + 5.6, fz + 3.4, 1.05, 1.4);
  addInstance(b, 'bushBerries', fx - 7.0, fz - 1.5, 1.05);
  addInstance(b, 'bushBerries', fx + 7.0, fz - 1.5, 1.05);
  addInstance(b, 'flowers', fx - 2.8, fz + 5.0, 1.1, 0);
  addInstance(b, 'flowers', fx + 2.8, fz + 5.0, 1.1, 0);
  addResidentialRing(b, fx, fz, 26, 10, 0.4, ['inn', 'house1', 'house4', 'sawmill', 'house3', 'watchTower'], 8.0);

  // =========================================================================
  // 7. EMERALD CLIFFS (-560, 120) — Western Coastal Settlement & Watchtowers
  // =========================================================================
  const ex = -560;
  const ez = 120;
  addInstance(b, 'gazebo', ex, ez, 1.08, 0.4);
  addInstance(b, 'bellTower', ex - 12, ez - 10, 1.1, 0.5);
  addInstance(b, 'watchTower', ex - 22, ez + 16, 1.05, 1.1);
  addInstance(b, 'watchTower', ex + 22, ez - 18, 1.05, -0.7);
  addInstance(b, 'column', ex - 6.0, ez - 4.5, 1.05, 0);
  addInstance(b, 'column', ex + 6.0, ez - 4.5, 1.05, 0);
  addInstance(b, 'bonfire', ex, ez + 5.2, 1.1, 0);
  addInstance(b, 'bench', ex - 4.8, ez + 2.8, 1.0, 0.7);
  addResidentialRing(b, ex, ez, 18, 10, 0.3, ['house1', 'house2', 'house4', 'inn', 'house3'], 7.5);
  addResidentialRing(b, ex, ez, 33, 10, 0.65, ['house4', 'blacksmith', 'house2', 'sawmill', 'house1'], 8.0);
  for (let p = 0; p < 3; p++) {
    addInstance(b, 'dockLong', ex - 24 - p * 7.8, ez, 1.0, -Math.PI / 2, -0.3);
  }

  // =========================================================================
  // 8. DORIAS VILLAGE (410, 40) — Eastern Crossroads Town, Orchard & Mills
  // =========================================================================
  const dx = 410;
  const dz = 40;
  addInstance(b, 'gazebo', dx, dz, 1.05, 0.3);
  addInstance(b, 'well', dx + 6.5, dz - 5.0, 1.0, 0.2);
  addInstance(b, 'bonfire', dx - 6.0, dz + 5.5, 1.0, 0);
  addInstance(b, 'mill', dx + 28, dz - 16, 1.1, -0.4);
  addInstance(b, 'sawmill', dx - 30, dz - 20, 1.02, 0.7);
  addInstance(b, 'inn', dx - 24, dz + 10, 1.04, 1.2);
  addInstance(b, 'blacksmith', dx - 18, dz - 18, 1.02, 0.6);
  addResidentialRing(b, dx, dz, 19, 14, 0.2, ['house3', 'house1', 'house2', 'house4'], 6.5);
  addResidentialRing(b, dx, dz, 36, 14, 0.45, ['house4', 'house2', 'watchTower', 'house1', 'inn', 'house3'], 8.0);
  addInstance(b, 'market', dx + 9, dz + 7, 1.0, -2.1);
  addInstance(b, 'market2', dx - 9, dz - 7, 1.0, 0.9);
  addInstance(b, 'fence', dx + 13, dz, 1.0, Math.PI / 2);

  // =========================================================================
  // 9. GRAND DUEL COLOSSEUM (175, -140) — Sunken Amphitheater & PvP Arena
  // =========================================================================
  const gx = 175;
  const gz = -140;
  addInstance(b, 'entrance', gx, gz - 28.5, 1.15, Math.PI / 2);
  addInstance(b, 'entrance', gx, gz + 28.5, 1.15, -Math.PI / 2);
  addInstance(b, 'entrance', gx + 28.5, gz, 1.15, 0);
  addInstance(b, 'entrance', gx - 28.5, gz, 1.15, Math.PI);
  addWallRing(b, gx, gz, 28.0, 4);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    if (Math.abs(Math.cos(a)) > 0.94 || Math.abs(Math.sin(a)) > 0.94) continue;
    addInstance(b, 'column', gx + Math.cos(a) * 20.5, gz + Math.sin(a) * 20.5, 1.25, a);
    if (i % 4 === 1) {
      addInstance(b, 'bonfire', gx + Math.cos(a) * 16.5, gz + Math.sin(a) * 16.5, 1.05);
    }
  }
  for (let i = 0; i < 4; i++) {
    const ca = (i + 0.5) * (Math.PI / 2);
    addInstance(b, 'gazebo', gx + Math.cos(ca) * 33.5, gz + Math.sin(ca) * 33.5, 1.12, -ca);
    addInstance(b, 'candelabrum', gx + Math.cos(ca) * 18, gz + Math.sin(ca) * 18, 1.15);
  }
  addInstance(b, 'bellTower', gx - 35, gz - 14, 1.15, 0.7);
  addInstance(b, 'inn', gx + 37, gz + 12, 1.04, -2.0);
  addInstance(b, 'watchTower', gx + 34, gz - 20, 1.05, -0.9);
  addInstance(b, 'watchTower', gx - 34, gz + 20, 1.05, 2.2);
  for (const dist of [12, 20, 34]) {
    addInstance(b, 'path', gx, gz - dist, 1.0, 0, 0.03);
    addInstance(b, 'path', gx, gz + dist, 1.0, 0, 0.03);
    addInstance(b, 'path', gx + dist, gz, 1.0, Math.PI / 2, 0.03);
    addInstance(b, 'path', gx - dist, gz, 1.0, Math.PI / 2, 0.03);
  }

  // =========================================================================
  // 10. CRIMSON CRUCIBLE ARENA (320, -280) — Volcanic Boss Ring
  // =========================================================================
  const cx = 320;
  const cz = -280;
  addInstance(b, 'entrance', cx, cz - 23, 1.15, Math.PI / 2);
  addInstance(b, 'entrance', cx, cz + 23, 1.15, -Math.PI / 2);
  addInstance(b, 'entrance', cx + 23, cz, 1.15, 0);
  addInstance(b, 'entrance', cx - 23, cz, 1.15, Math.PI);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    if (Math.abs(Math.cos(a)) > 0.94 || Math.abs(Math.sin(a)) > 0.94) continue;
    addInstance(
      b,
      i % 2 === 0 ? 'columnBroken' : 'columnBroken2',
      cx + Math.cos(a) * 18.5,
      cz + Math.sin(a) * 18.5,
      1.3,
      a
    );
    addInstance(
      b,
      'crystal2',
      cx + Math.cos(a) * 21.5,
      cz + Math.sin(a) * 21.5,
      1.85,
      a
    );
    if (i % 3 === 1) {
      addInstance(b, 'bonfire', cx + Math.cos(a) * 15, cz + Math.sin(a) * 15, 1.15);
    }
  }
  addInstance(b, 'rockMoss1', cx + 16, cz - 14, 1.6, 0.4);
  addInstance(b, 'rockMoss3', cx - 16, cz + 14, 1.6, 1.5);

  // =========================================================================
  // 11. SUNKEN RUINS ARENA (-290, -290) — Ancient Colonnade Battleground
  // =========================================================================
  const ux = -290;
  const uz = -290;
  addInstance(b, 'entrance', ux, uz - 22, 1.15, Math.PI / 2);
  addInstance(b, 'entrance', ux, uz + 22, 1.15, -Math.PI / 2);
  addInstance(b, 'entrance', ux + 22, uz, 1.15, 0);
  addInstance(b, 'entrance', ux - 22, uz, 1.15, Math.PI);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    if (Math.abs(Math.cos(a)) > 0.94 || Math.abs(Math.sin(a)) > 0.94) continue;
    addInstance(
      b,
      i % 3 === 0 ? 'column' : i % 2 === 0 ? 'columnBroken' : 'columnBroken2',
      ux + Math.cos(a) * 18,
      uz + Math.sin(a) * 18,
      1.25,
      a
    );
    if (i % 3 === 0) {
      addInstance(b, 'candelabrum', ux + Math.cos(a) * 14.5, uz + Math.sin(a) * 14.5, 1.1);
    }
  }
  addInstance(b, 'rockMoss1', ux - 19, uz - 11, 1.35, 0.6);
  addInstance(b, 'rockMoss3', ux + 19, uz + 11, 1.35, 1.9);

  // =========================================================================
  // 12. THREE AUTHORED RIVER CROSSING BRIDGES + SIX ROADSIDE HAMLETS
  // =========================================================================
  for (const br of BRIDGE_CROSSINGS) {
    const roadYaw = Math.atan2(br.dx, br.dz);
    const perpX = Math.cos(roadYaw);
    const perpZ = -Math.sin(roadYaw);
    const fwdX = Math.sin(roadYaw);
    const fwdZ = Math.cos(roadYaw);

    for (let s = -2; s <= 2; s++) {
      const px = br.x + fwdX * s * 6.5;
      const pz = br.z + fwdZ * s * 6.5;
      addInstance(b, 'dock', px, pz, 1.25, roadYaw, -0.05);
      addInstance(b, 'bridge', px + perpX * 4.4, pz + perpZ * 4.4, 1.0, roadYaw + Math.PI / 2, -0.15);
      addInstance(b, 'bridge', px - perpX * 4.4, pz - perpZ * 4.4, 1.0, roadYaw - Math.PI / 2, -0.15);
      addInstance(b, 'fence', px + perpX * 4.2, pz + perpZ * 4.2, 1.05, roadYaw + Math.PI / 2);
      addInstance(b, 'fence', px - perpX * 4.2, pz - perpZ * 4.2, 1.05, roadYaw + Math.PI / 2);
    }
    addInstance(b, 'candelabrum', br.x + fwdX * 15 + perpX * 4.0, br.z + fwdZ * 15 + perpZ * 4.0, 1.05);
    addInstance(b, 'candelabrum', br.x - fwdX * 15 - perpX * 4.0, br.z - fwdZ * 15 - perpZ * 4.0, 1.05);
  }

  // Six flattened roadside hamlets matching HAMLET_PADS in terrain.ts
  const hamletCycle: TownBucketKey[] = ['inn', 'house4', 'house1', 'house2', 'sawmill', 'house3', 'blacksmith', 'watchTower'];
  HAMLET_PADS.forEach((pad, idx) => {
    addInstance(b, 'well', pad.x + 3.5, pad.z - 2.5, 0.95, idx * 0.4);
    addInstance(b, 'bonfire', pad.x - 3.5, pad.z + 2.5, 1.0);
    addInstance(b, 'market2', pad.x + 4.5, pad.z + 5.5, 0.95, idx * 0.7);
    addInstance(b, 'bench', pad.x - 4.0, pad.z - 3.5, 1.0, idx * 0.5);
    for (let j = 0; j < 6; j++) {
      const a = (j / 6) * Math.PI * 2 + idx * 0.45;
      const hx = pad.x + Math.cos(a) * 14.5;
      const hz = pad.z + Math.sin(a) * 14.5;
      const kind = hamletCycle[(idx * 3 + j) % hamletCycle.length];
      addInstance(b, kind, hx, hz, 0.96 + (j % 2) * 0.06, -a - Math.PI / 2);
    }
  });

  return b;
}

let cachedTownArchitecture: Record<TownBucketKey, TownInstanceTransform[]> | null = null;

/** Returns the shared deterministic town architecture layout for both rendering and collision. */
export function getCachedTownArchitecture(): Record<TownBucketKey, TownInstanceTransform[]> {
  if (!cachedTownArchitecture) {
    cachedTownArchitecture = generateTownArchitecture();
  }
  return cachedTownArchitecture;
}
