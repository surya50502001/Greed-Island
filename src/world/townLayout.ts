import { getTerrainHeight } from './terrain';

export type TownBucketKey =
  | 'house1'
  | 'house2'
  | 'wall'
  | 'entrance'
  | 'market'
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
    wall: [],
    entrance: [],
    market: [],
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
  // Four fortified curtain wall arcs around N/S/E/W town gates
  const gateOpenHalf = 0.24;
  for (let q = 0; q < 4; q++) {
    const startA = q * (Math.PI / 2) + gateOpenHalf;
    const endA = (q + 1) * (Math.PI / 2) - gateOpenHalf;
    for (let i = 0; i < segmentsPerArc; i++) {
      const a = startA + ((i + 0.5) / segmentsPerArc) * (endA - startA);
      const wx = cx + Math.cos(a) * radius;
      const wz = cz + Math.sin(a) * radius;
      // StoneWall length spans local Z; rotY = -a aligns wall length smoothly along perimeter tangent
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
 * and real-world spatial-hash physics collision (`worldCollision.ts`).
 */
export function generateTownArchitecture(): Record<TownBucketKey, TownInstanceTransform[]> {
  const b = createEmptyBuckets();

  // =========================================================================
  // 1. ANTOKIBA (HOMETOWN) — (0, 0): Full Walled Fantasy Town & Bazaar Square
  // =========================================================================
  // Entrance archway spans local Z; rotate +/-PI/2 for N/S roads and 0/PI for E/W roads
  addInstance(b, 'entrance', 0, -39, 1.05, Math.PI / 2);
  addInstance(b, 'entrance', 0, 39, 1.05, -Math.PI / 2);
  addInstance(b, 'entrance', 39, 0, 1.05, 0);
  addInstance(b, 'entrance', -39, 0, 1.05, Math.PI);
  addWallRing(b, 0, 0, 38.5, 5);

  for (const dist of [13, 21, 29]) {
    addInstance(b, 'path', 0, -dist, 1.0, 0, 0.05);
    addInstance(b, 'path', 0, dist, 1.0, 0, 0.05);
    addInstance(b, 'path', dist, 0, 1.0, Math.PI / 2, 0.05);
    addInstance(b, 'path', -dist, 0, 1.0, Math.PI / 2, 0.05);
  }

  for (const [px, pz, rot] of [
    [7.6, 7.6, 0.78],
    [-7.6, 7.6, -0.78],
    [7.6, -7.6, 2.35],
    [-7.6, -7.6, -2.35],
  ] as const) {
    addInstance(b, 'column', px, pz, 1.0, rot, 0.42);
    addInstance(b, 'crystal2', px, pz, 1.0, rot, 4.65);
  }
  addInstance(b, 'bench', 6.8, 0, 1.0, -Math.PI / 2, 0.44);
  addInstance(b, 'bench', -6.8, 0, 1.0, Math.PI / 2, 0.44);
  addInstance(b, 'well', 9.2, -11.5, 1.0, 0.35);
  addInstance(b, 'bonfire', -9.8, 10.5, 1.0);
  addInstance(b, 'candelabrum', -3.6, -15, 1.0, 0);
  addInstance(b, 'candelabrum', 3.6, -15, 1.0, 0);
  addInstance(b, 'candelabrum', -3.6, 15, 1.0, 0);
  addInstance(b, 'candelabrum', 3.6, 15, 1.0, 0);

  for (const [mx, mz, mrot] of [
    [13.5, 5.5, -1.7],
    [15.5, 10.5, -2.0],
    [12.5, -5.5, -1.3],
    [-13.5, 5.5, 1.7],
    [-15.5, 10.5, 2.0],
    [-13.5, -5.5, 1.3],
  ] as const) {
    addInstance(b, 'market', mx, mz, 1.05, mrot);
  }
  addInstance(b, 'gazebo', 16.5, 16.5, 1.05, -2.3);
  addInstance(b, 'gazebo', -16.5, -16.5, 1.05, 0.8);

  const antokibaHouses: Array<[number, number, number, number, 'house1' | 'house2']> = [
    [-18, -12, 0.65, 1.02, 'house1'],
    [-27, -14, 0.4, 1.15, 'house2'],
    [-14, -24, 1.2, 0.96, 'house1'],
    [-25, -25, 0.78, 1.12, 'house2'],
    [18, -13, -0.7, 1.08, 'house2'],
    [28, -14, -0.35, 0.98, 'house1'],
    [15, -25, -1.1, 1.14, 'house2'],
    [25, -26, -0.82, 1.0, 'house1'],
    [-18, 13, 2.15, 0.98, 'house1'],
    [-28, 14, 2.55, 1.12, 'house2'],
    [-14, 25, 1.85, 1.04, 'house1'],
    [-25, 26, 2.35, 1.08, 'house2'],
    [18, 22, -2.4, 1.15, 'house2'],
    [28, 14, -2.15, 0.96, 'house1'],
    [14, 27, -1.85, 1.05, 'house1'],
    [27, 25, -2.35, 1.12, 'house2'],
  ];
  for (const [hx, hz, hrot, hs, kind] of antokibaHouses) {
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
  // 2. MASADORA (-320, 260) — Spell Card Bazaar & Plains City
  // =========================================================================
  const mx = -320;
  const mz = 260;
  addInstance(b, 'entrance', mx, mz - 36, 1.05, Math.PI / 2);
  addInstance(b, 'entrance', mx, mz + 36, 1.05, -Math.PI / 2);
  addInstance(b, 'entrance', mx + 36, mz, 1.05, 0);
  addInstance(b, 'entrance', mx - 36, mz, 1.05, Math.PI);
  addWallRing(b, mx, mz, 35.5, 4);
  addInstance(b, 'well', mx + 7, mz - 7, 1.0, 0.4, 0.35);
  addInstance(b, 'gazebo', mx, mz, 1.15, 0.2, 0.4);
  addInstance(b, 'gazebo', mx - 15, mz + 14, 1.0, 1.1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addInstance(b, 'market', mx + Math.cos(a) * 11, mz + Math.sin(a) * 11, 1.05, -a + Math.PI / 2);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.18;
    const rad = i % 2 === 0 ? 22 : 27;
    addInstance(
      b,
      i % 2 === 0 ? 'house2' : 'house1',
      mx + Math.cos(a) * rad,
      mz + Math.sin(a) * rad,
      0.98 + (i % 3) * 0.08,
      -a - Math.PI / 2
    );
  }

  // =========================================================================
  // 3. SOUFRABI PORT (520, 310) — Seaside Harbor & Lighthouse Town
  // =========================================================================
  const sx = 520;
  const sz = 310;
  addInstance(b, 'entrance', sx - 33, sz, 1.0, Math.PI);
  addInstance(b, 'entrance', sx, sz - 33, 1.0, Math.PI / 2);
  addInstance(b, 'well', sx - 8, sz + 8, 1.0, 0.2, 0.35);
  addInstance(b, 'bonfire', sx + 6, sz - 8, 1.1, 0, 0.35);
  addInstance(b, 'gazebo', sx, sz, 1.12, 0.6, 0.38);
  addInstance(b, 'column', sx + 14, sz + 12, 2.1, 0);
  addInstance(b, 'crystal2', sx + 14, sz + 12, 1.8, 0, 8.8);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 1.65 - 0.6;
    const rad = 18 + (i % 2) * 7;
    addInstance(
      b,
      i % 2 === 0 ? 'house1' : 'house2',
      sx + Math.cos(a) * rad,
      sz + Math.sin(a) * rad,
      1.0 + (i % 3) * 0.06,
      -a + Math.PI / 2
    );
  }
  for (let i = -2; i <= 2; i++) {
    addInstance(b, 'market', sx + i * 5.2, sz + 14, 1.0, Math.PI);
  }

  // =========================================================================
  // 4. LIMEIRO FORTRESS (-480, -340) — Northern Citadel & Colosseum
  // =========================================================================
  const lx = -480;
  const lz = -340;
  addInstance(b, 'entrance', lx, lz - 34, 1.15, Math.PI / 2);
  addInstance(b, 'entrance', lx, lz + 34, 1.15, -Math.PI / 2);
  addInstance(b, 'entrance', lx + 34, lz, 1.15, 0);
  addInstance(b, 'entrance', lx - 34, lz, 1.15, Math.PI);
  addWallRing(b, lx, lz, 33, 4);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addInstance(
      b,
      i % 3 === 0 ? 'columnBroken' : 'column',
      lx + Math.cos(a) * 12,
      lz + Math.sin(a) * 12,
      1.25,
      a,
      0.35
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    addInstance(b, 'house2', lx + Math.cos(a) * 23, lz + Math.sin(a) * 23, 1.05, -a);
  }

  // =========================================================================
  // 5. RUBICUTA RUINS (-220, -490) — Ancient Temple Valley
  // =========================================================================
  const rx = -220;
  const rz = -490;
  addInstance(b, 'entrance', rx, rz - 12, 1.2, Math.PI / 2, 0.35);
  addInstance(b, 'entrance', rx, rz + 13, 1.1, -Math.PI / 2, 0.35);
  addInstance(b, 'column', rx - 9, rz + 3, 1.25, 0, 0.3);
  addInstance(b, 'columnBroken', rx + 9, rz + 4, 1.15, 0.4, 0.3);
  addInstance(b, 'columnBroken2', rx - 8.5, rz - 4, 1.05, 0.9, 0.3);
  addInstance(b, 'columnBroken', rx + 9, rz - 3.5, 1.25, -0.5, 0.3);
  addInstance(b, 'wall', rx - 12.5, rz, 1.0, Math.PI / 2, 0.1);
  addInstance(b, 'wall', rx + 12.5, rz, 1.0, Math.PI / 2, 0.1);
  addInstance(b, 'candelabrum', rx - 3.2, rz, 1.1, 0, 0.35);
  addInstance(b, 'candelabrum', rx + 3.2, rz, 1.1, 0, 0.35);
  addInstance(b, 'rockMoss1', rx + 6, rz - 7, 1.15, 0.3, 0.2);
  addInstance(b, 'rockMoss3', rx - 6, rz + 7, 1.1, 1.1, 0.2);

  // =========================================================================
  // 6. AIAI FOREST SHRINE (35, 510) — Emerald Grove Sanctuary
  // =========================================================================
  const fx = 35;
  const fz = 510;
  addInstance(b, 'entrance', fx, fz - 7.5, 1.0, Math.PI / 2, 0.36);
  addInstance(b, 'candelabrum', fx - 4.2, fz - 3.0, 1.05, 0, 0.36);
  addInstance(b, 'candelabrum', fx + 4.2, fz - 3.0, 1.05, 0, 0.36);
  addInstance(b, 'rockMoss1', fx - 5.6, fz + 3.6, 1.1, 0.2, 0.25);
  addInstance(b, 'rockMoss3', fx + 5.6, fz + 3.4, 1.05, 1.4, 0.25);
  addInstance(b, 'bushBerries', fx - 7.0, fz - 1.5, 1.05);
  addInstance(b, 'bushBerries', fx + 7.0, fz - 1.5, 1.05);
  addInstance(b, 'flowers', fx - 2.8, fz + 5.0, 1.1, 0, 0.36);
  addInstance(b, 'flowers', fx + 2.8, fz + 5.0, 1.1, 0, 0.36);

  // =========================================================================
  // 7. EMERALD CLIFFS (-560, 120) — Western Coastal Outpost
  // =========================================================================
  const ex = -560;
  const ez = 120;
  addInstance(b, 'gazebo', ex, ez, 1.08, 0.4, 0.32);
  addInstance(b, 'column', ex - 6.0, ez - 4.5, 1.05, 0, 0.3);
  addInstance(b, 'column', ex + 6.0, ez - 4.5, 1.05, 0, 0.3);
  addInstance(b, 'bonfire', ex, ez + 5.2, 1.1, 0, 0.32);
  addInstance(b, 'bench', ex - 4.8, ez + 2.8, 1.0, 0.7, 0.32);
  addInstance(b, 'house1', ex - 16, ez + 8, 0.95, 1.1);
  addInstance(b, 'house2', ex + 15, ez - 10, 0.98, -0.7);
  addInstance(b, 'house1', ex - 12, ez - 15, 0.94, 0.4);

  // =========================================================================
  // 8. DORIAS VILLAGE (410, 40) — Eastern Crossroads Village
  // =========================================================================
  const dx = 410;
  const dz = 40;
  addInstance(b, 'gazebo', dx, dz, 1.05, 0.3, 0.32);
  addInstance(b, 'well', dx + 6.5, dz - 5.0, 1.0, 0.2, 0.3);
  addInstance(b, 'bonfire', dx - 6.0, dz + 5.5, 1.0, 0, 0.3);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.2;
    addInstance(
      b,
      i % 2 === 0 ? 'house1' : 'house2',
      dx + Math.cos(a) * 19,
      dz + Math.sin(a) * 19,
      0.98 + (i % 2) * 0.08,
      -a - Math.PI / 2
    );
  }
  addInstance(b, 'market', dx + 9, dz + 7, 1.0, -2.1);
  addInstance(b, 'market', dx - 9, dz - 7, 1.0, 0.9);
  addInstance(b, 'fence', dx + 13, dz, 1.0, Math.PI / 2);

  return b;
}
