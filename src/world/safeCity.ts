/**
 * safeCity.ts
 *
 * Antokiba Haven — Populated Newbie Safe Sanctuary City & Anti-Magic Dome.
 *
 * Rules:
 *  - Surrounded by a visible glowing Anti-Magic Dome (radius 68m).
 *  - Offensive/flight magic (`i_am_atomic`, `igris_wrath`, `gale_flight`) and
 *    hostile enemies are sealed/excluded inside the dome.
 *  - Players can buy Armor & Potions from the Quartermaster Shopkeeper in
 *    **Card Material** form inside the city, then walk out, fly out (past the
 *    boundary), or cast **Accompany** out of town to materialize ("Gain!") them.
 */

export const SAFE_CITY_ID = 'antokiba_haven';
export const SAFE_CITY_NAME = 'Antokiba Haven';
export const SAFE_CITY_CENTER = { x: 220, z: -160 } as const;
export const SAFE_CITY_ELEVATION = 10.5;
export const SAFE_CITY_FLAT_RADIUS = 58;
export const SAFE_CITY_BLEND_RADIUS = 84;
export const SAFE_CITY_DOME_RADIUS = 68;

/** Spawn inside the central plaza facing the Market Square & Quartermaster Shop. */
export const SAFE_CITY_SPAWN = {
  x: SAFE_CITY_CENTER.x,
  y: SAFE_CITY_ELEVATION,
  z: SAFE_CITY_CENTER.z + 8,
} as const;

export const SHOPKEEPER_POS = {
  x: SAFE_CITY_CENTER.x + 8.5,
  y: SAFE_CITY_ELEVATION,
  z: SAFE_CITY_CENTER.z - 6.5,
} as const;

export const SHOP_INTERACT_RADIUS = 6.0;

export type SafeCityModelKey =
  | 'house1'
  | 'house2'
  | 'house3'
  | 'house4'
  | 'inn'
  | 'bellTower'
  | 'blacksmith'
  | 'watchTower'
  | 'wall'
  | 'entrance'
  | 'market1'
  | 'market2'
  | 'gazebo'
  | 'well'
  | 'bench'
  | 'bonfire';

export const SAFE_CITY_MODEL_URLS: Record<SafeCityModelKey, string> = {
  house1: '/models/landmarks/House_1.glb',
  house2: '/models/landmarks/House_2.glb',
  house3: '/models/landmarks/House_3.glb',
  house4: '/models/landmarks/House_4.glb',
  inn: '/models/landmarks/Inn.glb',
  bellTower: '/models/landmarks/Bell_Tower.glb',
  blacksmith: '/models/landmarks/Blacksmith.glb',
  watchTower: '/models/landmarks/WatchTowerWRoof.glb',
  wall: '/models/landmarks/ModularStoneWall.glb',
  entrance: '/models/landmarks/Entrance.glb',
  market1: '/models/landmarks/MarketStand_1.glb',
  market2: '/models/landmarks/MarketStand_2.glb',
  gazebo: '/models/landmarks/Gazebo.glb',
  well: '/models/landmarks/Well.glb',
  bench: '/models/landmarks/Bench_1.glb',
  bonfire: '/models/landmarks/Bonfire_Lit.glb',
};

export interface SafeCityProp {
  key: SafeCityModelKey;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  colliderRadius?: number;
  colliderHeight?: number;
}

export interface SafeCityNpcSpec {
  id: string;
  name: string;
  role: 'shopkeeper' | 'citizen' | 'guard';
  homeX: number;
  homeZ: number;
  yaw: number;
  patrolRadius: number;
  patrolSpeed: number;
  shirtColor: string;
  hairColor: string;
}

export function distanceToSafeCityCenter(x: number, z: number): number {
  return Math.hypot(x - SAFE_CITY_CENTER.x, z - SAFE_CITY_CENTER.z);
}

/**
 * Returns `true` when `(x, z)` (and optional `y`) lies inside the Safe City's
 * Anti-Magic Sanctuary Dome.
 */
export function isInsideSafeCityDome(x: number, z: number, y?: number): boolean {
  const dx = x - SAFE_CITY_CENTER.x;
  const dz = z - SAFE_CITY_CENTER.z;
  const distXZ = Math.hypot(dx, dz);
  if (distXZ > SAFE_CITY_DOME_RADIUS) return false;
  if (typeof y === 'number') {
    const dy = y - SAFE_CITY_ELEVATION;
    if (dy > SAFE_CITY_DOME_RADIUS) return false;
  }
  return true;
}

export function isNearCityShopkeeper(x: number, z: number): boolean {
  return (
    Math.hypot(x - SHOPKEEPER_POS.x, z - SHOPKEEPER_POS.z) <= SHOP_INTERACT_RADIUS
  );
}

function buildSafeCityProps(): SafeCityProp[] {
  const cx = SAFE_CITY_CENTER.x;
  const cz = SAFE_CITY_CENTER.z;
  const y = SAFE_CITY_ELEVATION;
  const props: SafeCityProp[] = [];

  const pushProp = (
    key: SafeCityModelKey,
    ox: number,
    oz: number,
    rotationY = 0,
    scale = 1.0,
    colliderRadius?: number,
    colliderHeight = 8.0
  ) => {
    props.push({
      key,
      position: [cx + ox, y, cz + oz],
      rotationY,
      scale,
      colliderRadius,
      colliderHeight,
    });
  };

  // 4 Cardinal Stone Gates (wide open walkways along N/S/E/W axes)
  const wallR = 46;
  pushProp('entrance', 0, -wallR, Math.PI / 2, 1.08);
  pushProp('entrance', 0, wallR, -Math.PI / 2, 1.08);
  pushProp('entrance', wallR, 0, 0, 1.08);
  pushProp('entrance', -wallR, 0, Math.PI, 1.08);

  // Stone perimeter wall quadrants & corner watchtowers
  const gateOpenHalf = 0.28;
  for (let q = 0; q < 4; q++) {
    const startA = q * (Math.PI / 2) + gateOpenHalf;
    const endA = (q + 1) * (Math.PI / 2) - gateOpenHalf;
    for (let i = 0; i < 4; i++) {
      const a = startA + ((i + 0.5) / 4) * (endA - startA);
      pushProp('wall', Math.cos(a) * wallR, Math.sin(a) * wallR, -a, 1.0, 2.5, 6.5);
    }
    const cornerA = (q + 0.5) * (Math.PI / 2);
    pushProp(
      'watchTower',
      Math.cos(cornerA) * (wallR - 2.5),
      Math.sin(cornerA) * (wallR - 2.5),
      -cornerA,
      1.05,
      3.4,
      12
    );
  }

  // Central Plaza Well, Gazebo & Bonfires
  pushProp('well', 0, -1.5, 0.3, 1.08, 1.6, 3.0);
  pushProp('gazebo', -15, -14, 0.8, 1.05, 2.8, 6.0);
  pushProp('bonfire', -5, 4, 0, 1.0, 0.9, 1.5);
  pushProp('bonfire', 6, 5, 0, 1.0, 0.9, 1.5);
  pushProp('bench', -6, -6, 0.4, 1.0);
  pushProp('bench', 5, 11, -0.5, 1.0);

  // Quartermaster Gear & Potion Shop District (NE Plaza right by SHOPKEEPER_POS (+8.5, -6.5))
  pushProp('market1', 9.0, -9.0, -0.35, 1.12, 1.8, 3.5);
  pushProp('market2', 13.5, -5.5, -1.25, 1.08, 1.8, 3.5);
  pushProp('blacksmith', 20.5, -14.5, -0.75, 1.10, 4.2, 7.0);

  // Market stalls on west side of plaza
  pushProp('market2', -10.5, -7.0, 0.85, 1.05, 1.8, 3.5);
  pushProp('market1', -12.0, 7.5, 2.1, 1.05, 1.8, 3.5);

  // Populated Residential Houses, Inns & Bell Tower inside the Safe City walls
  const buildings: Array<[SafeCityModelKey, number, number, number, number, number]> = [
    ['inn', -22, -22, 0.72, 1.12, 4.8],
    ['bellTower', 22, -26, -0.65, 1.08, 3.8],
    ['house1', -26, -10, 1.4, 1.05, 3.6],
    ['house2', -25, 14, 2.2, 1.08, 3.6],
    ['house3', -14, 25, 2.75, 1.02, 3.6],
    ['house4', 15, 25, -2.55, 1.08, 3.6],
    ['house1', 26, 15, -1.9, 1.04, 3.6],
    ['inn', 26, 26, -2.35, 1.12, 4.6],
    ['house2', 14, -27, -0.45, 1.04, 3.6],
    ['house3', -13, -29, 0.45, 1.04, 3.6],
    ['house4', -31, 22, 2.4, 1.06, 3.6],
    ['house1', 31, -20, -1.1, 1.02, 3.6],
  ];
  for (const [key, ox, oz, rot, sc, colR] of buildings) {
    pushProp(key, ox, oz, rot, sc, colR, 9.5);
  }

  return props;
}

const CACHED_CITY_PROPS = buildSafeCityProps();

export function getSafeCityProps(): ReadonlyArray<SafeCityProp> {
  return CACHED_CITY_PROPS;
}

const CACHED_CITY_NPCS: ReadonlyArray<SafeCityNpcSpec> = [
  // Highlighted Shopkeeper right beside MarketStand_1 at SHOPKEEPER_POS
  {
    id: 'npc-shopkeeper',
    name: 'Quartermaster Shop [E]',
    role: 'shopkeeper',
    homeX: SHOPKEEPER_POS.x,
    homeZ: SHOPKEEPER_POS.z,
    yaw: Math.PI * 0.82,
    patrolRadius: 0.4,
    patrolSpeed: 0.4,
    shirtColor: '#d97706',
    hairColor: '#fde68a',
  },
  // 4 Gate Guards
  {
    id: 'npc-guard-s',
    name: 'Sanctuary Guard',
    role: 'guard',
    homeX: SAFE_CITY_CENTER.x + 3.2,
    homeZ: SAFE_CITY_CENTER.z + 41,
    yaw: Math.PI,
    patrolRadius: 1.5,
    patrolSpeed: 0.6,
    shirtColor: '#1e3a8a',
    hairColor: '#334155',
  },
  {
    id: 'npc-guard-n',
    name: 'Sanctuary Guard',
    role: 'guard',
    homeX: SAFE_CITY_CENTER.x - 3.2,
    homeZ: SAFE_CITY_CENTER.z - 41,
    yaw: 0,
    patrolRadius: 1.5,
    patrolSpeed: 0.6,
    shirtColor: '#1e3a8a',
    hairColor: '#475569',
  },
  {
    id: 'npc-guard-w',
    name: 'Sanctuary Guard',
    role: 'guard',
    homeX: SAFE_CITY_CENTER.x - 41,
    homeZ: SAFE_CITY_CENTER.z + 3.0,
    yaw: -Math.PI / 2,
    patrolRadius: 1.4,
    patrolSpeed: 0.55,
    shirtColor: '#1e3a8a',
    hairColor: '#1e293b',
  },
  {
    id: 'npc-guard-e',
    name: 'Sanctuary Guard',
    role: 'guard',
    homeX: SAFE_CITY_CENTER.x + 41,
    homeZ: SAFE_CITY_CENTER.z - 3.0,
    yaw: Math.PI / 2,
    patrolRadius: 1.4,
    patrolSpeed: 0.55,
    shirtColor: '#1e3a8a',
    hairColor: '#0f172a',
  },
  // 10 Resident Citizens & Newbie Players strolling the plaza & market
  {
    id: 'npc-cit-1',
    name: 'Townsman Kaito',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x - 3.5,
    homeZ: SAFE_CITY_CENTER.z + 1.5,
    yaw: 0.5,
    patrolRadius: 3.5,
    patrolSpeed: 0.75,
    shirtColor: '#059669',
    hairColor: '#3f2e21',
  },
  {
    id: 'npc-cit-2',
    name: 'Merchant Aria',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x - 7.5,
    homeZ: SAFE_CITY_CENTER.z - 5.0,
    yaw: 1.1,
    patrolRadius: 2.2,
    patrolSpeed: 0.65,
    shirtColor: '#9333ea',
    hairColor: '#b45309',
  },
  {
    id: 'npc-cit-3',
    name: 'Newbie Hunter Ren',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x + 4.0,
    homeZ: SAFE_CITY_CENTER.z + 13.0,
    yaw: -2.4,
    patrolRadius: 4.5,
    patrolSpeed: 0.8,
    shirtColor: '#2563eb',
    hairColor: '#1e1b4b',
  },
  {
    id: 'npc-cit-4',
    name: 'Alchemist Mira',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x + 14.0,
    homeZ: SAFE_CITY_CENTER.z - 2.0,
    yaw: -1.4,
    patrolRadius: 2.8,
    patrolSpeed: 0.6,
    shirtColor: '#0d9488',
    hairColor: '#f59e0b',
  },
  {
    id: 'npc-cit-5',
    name: 'Blacksmith Gareth',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x + 17.0,
    homeZ: SAFE_CITY_CENTER.z - 12.0,
    yaw: -2.1,
    patrolRadius: 1.8,
    patrolSpeed: 0.5,
    shirtColor: '#b91c1c',
    hairColor: '#451a03',
  },
  {
    id: 'npc-cit-6',
    name: 'Villager Hana',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x - 15.0,
    homeZ: SAFE_CITY_CENTER.z + 11.0,
    yaw: 0.2,
    patrolRadius: 4.0,
    patrolSpeed: 0.7,
    shirtColor: '#db2777',
    hairColor: '#1c1917',
  },
  {
    id: 'npc-cit-7',
    name: 'Traveler Sora',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x - 18.0,
    homeZ: SAFE_CITY_CENTER.z - 16.0,
    yaw: 0.9,
    patrolRadius: 3.8,
    patrolSpeed: 0.72,
    shirtColor: '#0284c7',
    hairColor: '#78350f',
  },
  {
    id: 'npc-cit-8',
    name: 'Innkeeper Elena',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x + 18.0,
    homeZ: SAFE_CITY_CENTER.z + 18.0,
    yaw: -2.7,
    patrolRadius: 2.6,
    patrolSpeed: 0.55,
    shirtColor: '#ca8a04',
    hairColor: '#7c2d12',
  },
  {
    id: 'npc-cit-9',
    name: 'Scholar Leo',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x - 5.0,
    homeZ: SAFE_CITY_CENTER.z - 18.0,
    yaw: 0.1,
    patrolRadius: 4.2,
    patrolSpeed: 0.68,
    shirtColor: '#4f46e5',
    hairColor: '#d97706',
  },
  {
    id: 'npc-cit-10',
    name: 'Apprentice Yui',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x + 8.0,
    homeZ: SAFE_CITY_CENTER.z + 24.0,
    yaw: -1.8,
    patrolRadius: 4.0,
    patrolSpeed: 0.76,
    shirtColor: '#16a34a',
    hairColor: '#27272a',
  },
];

export function getSafeCityNpcs(): ReadonlyArray<SafeCityNpcSpec> {
  return CACHED_CITY_NPCS;
}

/**
 * Resolves solid collisions against Antokiba Haven city walls, towers, houses, and stalls.
 */
export function resolveSafeCityCollision(
  pos: { x: number; y: number; z: number },
  vel?: { x: number; z: number },
  actorRadius = 0.45
): boolean {
  if (distanceToSafeCityCenter(pos.x, pos.z) > SAFE_CITY_DOME_RADIUS + 8) {
    return false;
  }

  let hit = false;
  for (let i = 0; i < CACHED_CITY_PROPS.length; i++) {
    const p = CACHED_CITY_PROPS[i];
    if (!p.colliderRadius) continue;
    const baseY = p.position[1];
    if (pos.y > baseY + (p.colliderHeight ?? 8.0)) continue;

    const dx = pos.x - p.position[0];
    const dz = pos.z - p.position[2];
    const minDist = p.colliderRadius + actorRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-4 ? dx / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;
      pos.x = p.position[0] + nx * minDist;
      pos.z = p.position[2] + nz * minDist;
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
