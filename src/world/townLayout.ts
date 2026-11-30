import { BRIDGE_CROSSINGS, getTerrainHeight } from './terrain';

export type TownBucketKey =
  | 'house1'
  | 'house2'
  | 'house3'
  | 'inn'
  | 'bellTower'
  | 'blacksmith'
  | 'mill'
  | 'dock'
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
    inn: [],
    bellTower: [],
    blacksmith: [],
    mill: [],
    dock: [],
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

/**
 * Deterministic architectural placements shared by both 3D rendering (`Landmarks.tsx`)
 * and spatial-hash physics collision (`worldCollision.ts`) across 9 towns, 3 arenas,
 * 2 stone river bridges, and 4 roadside hamlets (160+ buildings total).
 */
export function generateTownArchitecture(): Record<TownBucketKey, TownInstanceTransform[]> {
  const b = createEmptyBuckets();

  // =========================================================================
  // 1. ANTOKIBA (HOMETOWN) — (0, 0): Walled Capital + Outer Guild District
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
    [-14, 25, 1.85, 1.04, 'house3'],
    [-25, 26, 2.35, 1.08, 'house2'],
    [18, 22, -2.4, 1.15, 'inn'],
    [28, 14, -2.15, 0.96, 'house1'],
    [14, 27, -1.85, 1.05, 'house3'],
    [27, 25, -2.35, 1.12, 'house2'],
    // Outer Guild & Residential District outside walls
    [-16, -49, 0.15, 1.08, 'inn'],
    [16, -49, -0.15, 1.05, 'bellTower'],
    [-28, -46, 0.4, 1.02, 'house3'],
    [28, -46, -0.4, 1.04, 'house1'],
    [49, -15, -1.45, 1.06, 'blacksmith'],
    [49, 15, -1.65, 1.05, 'house2'],
    [54, -28, -1.1, 1.08, 'mill'],
    [-49, -16, 1.45, 1.02, 'house3'],
    [-49, 16, 1.65, 1.05, 'house1'],
    [-55, 28, 1.2, 1.04, 'house2'],
    [-16, 49, 3.0, 1.02, 'house3'],
    [16, 49, -3.0, 1.06, 'inn'],
    [-30, 47, 2.7, 1.0, 'house1'],
    [30, 47, -2.7, 1.02, 'house2'],
  ];
  for (const [hx, hz, hrot, hs, kind] of antokibaBuildings) {
    addInstance(b, kind, hx, hz, hs, hrot);
  }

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
  const masadoraCycle: TownBucketKey[] = ['house2', 'house1', 'house3', 'inn', 'blacksmith', 'house3'];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.18;
    const rad = i % 2 === 0 ? 22 : 28;
    addInstance(
      b,
      masadoraCycle[i % masadoraCycle.length],
      mx + Math.cos(a) * rad,
      mz + Math.sin(a) * rad,
      0.98 + (i % 3) * 0.07,
      -a - Math.PI / 2
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.42;
    addInstance(
      b,
      i % 3 === 0 ? 'inn' : i % 2 === 0 ? 'house3' : 'house1',
      mx + Math.cos(a) * 46,
      mz + Math.sin(a) * 46,
      1.02,
      -a - Math.PI / 2
    );
  }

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
  addInstance(b, 'inn', sx - 16, sz - 12, 1.08, 0.6);
  addInstance(b, 'blacksmith', sx - 18, sz + 14, 1.05, 1.2);
  for (let p = 0; p < 4; p++) {
    addInstance(b, 'dock', sx + 22 + p * 6.5, sz + 16, 1.15, Math.PI / 2, -0.35);
    addInstance(b, 'dock', sx + 22 + p * 6.5, sz + 26, 1.15, Math.PI / 2, -0.35);
  }
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 1.7 - 0.65;
    const rad = 18 + (i % 2) * 8;
    addInstance(
      b,
      i % 3 === 0 ? 'house3' : i % 2 === 0 ? 'house1' : 'house2',
      sx + Math.cos(a) * rad,
      sz + Math.sin(a) * rad,
      1.0 + (i % 3) * 0.05,
      -a + Math.PI / 2
    );
  }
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
    addInstance(b, 'bellTower', lx + Math.cos(ca) * 28, lz + Math.sin(ca) * 28, 1.08, -ca);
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
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.35;
    addInstance(
      b,
      i === 0 ? 'blacksmith' : i === 5 ? 'inn' : i % 2 === 0 ? 'house2' : 'house3',
      lx + Math.cos(a) * 23,
      lz + Math.sin(a) * 23,
      1.05,
      -a
    );
  }

  // =========================================================================
  // 5. RUBICUTA RUINS (-220, -490) — Ancient Temple Valley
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
  addInstance(b, 'house3', rx - 21, rz - 14, 1.02, 0.6);
  addInstance(b, 'house1', rx + 21, rz + 14, 1.0, -2.4);
  addInstance(b, 'rockMoss1', rx + 6, rz - 7, 1.15, 0.3);
  addInstance(b, 'rockMoss3', rx - 6, rz + 7, 1.1, 1.1);

  // =========================================================================
  // 6. AIAI FOREST SHRINE (35, 510) — Emerald Grove Sanctuary
  // =========================================================================
  const fx = 35;
  const fz = 510;
  addInstance(b, 'entrance', fx, fz - 7.5, 1.0, Math.PI / 2);
  addInstance(b, 'candelabrum', fx - 4.2, fz - 3.0, 1.05, 0);
  addInstance(b, 'candelabrum', fx + 4.2, fz - 3.0, 1.05, 0);
  addInstance(b, 'gazebo', fx - 14, fz - 10, 1.05, 0.5);
  addInstance(b, 'inn', fx + 18, fz - 12, 0.98, -0.8);
  addInstance(b, 'rockMoss1', fx - 5.6, fz + 3.6, 1.1, 0.2);
  addInstance(b, 'rockMoss3', fx + 5.6, fz + 3.4, 1.05, 1.4);
  addInstance(b, 'bushBerries', fx - 7.0, fz - 1.5, 1.05);
  addInstance(b, 'bushBerries', fx + 7.0, fz - 1.5, 1.05);
  addInstance(b, 'flowers', fx - 2.8, fz + 5.0, 1.1, 0);
  addInstance(b, 'flowers', fx + 2.8, fz + 5.0, 1.1, 0);

  // =========================================================================
  // 7. EMERALD CLIFFS (-560, 120) — Western Coastal Outpost & Pier
  // =========================================================================
  const ex = -560;
  const ez = 120;
  addInstance(b, 'gazebo', ex, ez, 1.08, 0.4);
  addInstance(b, 'bellTower', ex - 12, ez - 10, 1.1, 0.5);
  addInstance(b, 'column', ex - 6.0, ez - 4.5, 1.05, 0);
  addInstance(b, 'column', ex + 6.0, ez - 4.5, 1.05, 0);
  addInstance(b, 'bonfire', ex, ez + 5.2, 1.1, 0);
  addInstance(b, 'bench', ex - 4.8, ez + 2.8, 1.0, 0.7);
  addInstance(b, 'house1', ex - 16, ez + 8, 0.95, 1.1);
  addInstance(b, 'house2', ex + 15, ez - 10, 0.98, -0.7);
  addInstance(b, 'house3', ex - 12, ez - 18, 0.98, 0.4);
  addInstance(b, 'inn', ex + 18, ez + 12, 1.02, -2.1);
  for (let p = 0; p < 3; p++) {
    addInstance(b, 'dock', ex - 22 - p * 6.2, ez, 1.1, -Math.PI / 2, -0.3);
  }

  // =========================================================================
  // 8. DORIAS VILLAGE (410, 40) — Eastern Crossroads Village & Mills
  // =========================================================================
  const dx = 410;
  const dz = 40;
  addInstance(b, 'gazebo', dx, dz, 1.05, 0.3);
  addInstance(b, 'well', dx + 6.5, dz - 5.0, 1.0, 0.2);
  addInstance(b, 'bonfire', dx - 6.0, dz + 5.5, 1.0, 0);
  addInstance(b, 'mill', dx + 28, dz - 16, 1.1, -0.4);
  addInstance(b, 'inn', dx - 24, dz + 10, 1.04, 1.2);
  addInstance(b, 'blacksmith', dx - 18, dz - 18, 1.02, 0.6);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2;
    const rad = i % 2 === 0 ? 19 : 26;
    addInstance(
      b,
      i % 3 === 0 ? 'house3' : i % 2 === 0 ? 'house1' : 'house2',
      dx + Math.cos(a) * rad,
      dz + Math.sin(a) * rad,
      0.98 + (i % 2) * 0.08,
      -a - Math.PI / 2
    );
  }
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
    // Leave N/S/E/W fighter entrance lanes clear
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
  // 12. TWO STONE RIVER CROSSING BRIDGES + FOUR ROADSIDE HAMLETS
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
      addInstance(b, 'fence', px + perpX * 4.2, pz + perpZ * 4.2, 1.05, roadYaw + Math.PI / 2);
      addInstance(b, 'fence', px - perpX * 4.2, pz - perpZ * 4.2, 1.05, roadYaw + Math.PI / 2);
    }
    addInstance(b, 'candelabrum', br.x + fwdX * 15 + perpX * 4.0, br.z + fwdZ * 15 + perpZ * 4.0, 1.05);
    addInstance(b, 'candelabrum', br.x - fwdX * 15 - perpX * 4.0, br.z - fwdZ * 15 - perpZ * 4.0, 1.05);
  }

  // Roadside Hamlets / Watchposts midway along trade highways (offset 14m from road centerline)
  const hamlets: Array<[number, number, number]> = [
    [-162, 154, 0.6], // Masadora Bridge Inn & Watchpost
    [205, 42, -0.3], // Dorias Highway Mill & Tavern
    [258, -182, -0.9], // Highland Border Watchpost
    [-108, -142, 0.8], // Northwest Road Gatehouse
  ];
  for (const [hx, hz, rot] of hamlets) {
    addInstance(b, 'inn', hx, hz, 1.0, rot);
    addInstance(b, 'bellTower', hx + 11, hz - 8, 1.02, rot + 0.4);
    addInstance(b, 'market2', hx - 9, hz + 7, 1.0, rot - 0.5);
    addInstance(b, 'well', hx + 7, hz + 8, 0.95, rot);
    addInstance(b, 'bonfire', hx - 6, hz - 7, 1.0);
  }

  return b;
}
