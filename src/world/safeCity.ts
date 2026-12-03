import {
  getCityWallSegmentData,
  getEnterableBuildingData,
  getEnterableGatehouseData,
  getEnterableMarketStallData,
  getHeroMonumentData,
  getCityWatchtowerData,
  type BuildingPhysicsData,
  type CityBuildingArchetype,
} from './nprCityGeometry';

/**
 * safeCity.ts
 *
 * Antokiba Haven — Grand Multi-District Enterable Sanctuary City & Anti-Magic Dome.
 *
 * - Every building, gatehouse, watchtower, market stall, and monument is physically
 *   hollow & enterable ("Free Fire" style): walk inside open doorways, climb 2nd-floor
 *   interior wooden staircases, exit onto balconies or back doors, jump onto crates,
 *   awnings, market roofs, and climb watchtower stairs onto the fortress walls!
 * - Shop/Guild service counters (Armory, Apothecary, Bounty Board, Guild Hall, Vault,
 *   Forge, Inn Hearth) retain optional [E] interactions right at their NPC counters.
 */

export const SAFE_CITY_ID = 'antokiba_haven';
export const SAFE_CITY_NAME = 'Antokiba Haven';
export const SAFE_CITY_CENTER = { x: 260, z: -210 } as const;
export const SAFE_CITY_ELEVATION = 10.5;
export const SAFE_CITY_UPPER_ELEVATION = 19.5;
export const SAFE_CITY_FLAT_RADIUS = 116;
export const SAFE_CITY_BLEND_RADIUS = 154;
export const SAFE_CITY_DOME_RADIUS = 128;

/** Spawn on the Grand Promenade facing the Hero Monument, Guild Hall, Market Street & Citadel. */
export const SAFE_CITY_SPAWN = {
  x: SAFE_CITY_CENTER.x,
  y: SAFE_CITY_ELEVATION,
  z: SAFE_CITY_CENTER.z + 24,
} as const;

/** Primary Quartermaster Armory Shopkeeper counter inside/by the open Armory entrance. */
export const SHOPKEEPER_POS = {
  x: SAFE_CITY_CENTER.x + 21.5,
  y: SAFE_CITY_ELEVATION,
  z: SAFE_CITY_CENTER.z + 11.5,
} as const;

export const SHOP_INTERACT_RADIUS = 5.2;

export type SafeCityDistrict =
  | 'Town Square'
  | 'Market Street'
  | 'Guild Quarter'
  | 'Residential Ring'
  | 'High Citadel';

export type BuildingInteractionKind =
  | 'armory_shop'
  | 'potion_shop'
  | 'market_stall'
  | 'guild_hall'
  | 'notice_board'
  | 'inn'
  | 'card_vault'
  | 'training_hall'
  | 'monument'
  | 'citadel'
  | 'bakery'
  | 'residence';

export type InteractiveMeshArchetype =
  | CityBuildingArchetype
  | 'market_0'
  | 'market_1'
  | 'market_2'
  | 'hero_statue'
  | 'notice_board';

export interface InteractiveBuildingSpec {
  id: string;
  name: string;
  district: SafeCityDistrict;
  kind: BuildingInteractionKind;
  archetype: InteractiveMeshArchetype;
  position: [number, number, number];
  rotationY: number;
  interactPoint: [number, number, number];
  interactRadius: number;
  /** True only for actual vendor/guild/notice counters; residences stay pure walk-in! */
  hasServiceCounter: boolean;
  residentName: string;
  residentTitle: string;
  greeting: string;
  loreTip: string;
  actionLabel: string;
  rewardJenny?: number;
  grantPotionCardId?: string;
  healAmount?: number;
  wellRestedBonusHp?: number;
}

export type DecorativePropKind =
  | 'wall'
  | 'watchtower'
  | 'gatehouse'
  | 'banner_red'
  | 'banner_blue'
  | 'street_lamp'
  | 'bunting'
  | 'sakura_tree'
  | 'oak_tree';

export interface DecorativeCityProp {
  kind: DecorativePropKind;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  colliderRadius?: number;
  colliderHeight?: number;
}

export type SafeCityNpcRole =
  | 'shopkeeper'
  | 'citizen'
  | 'guard'
  | 'guildmaster'
  | 'innkeeper'
  | 'blacksmith'
  | 'alchemist'
  | 'elder';

export type HumanNpcModelUrl =
  | '/models/adventurer_human.glb'
  | '/models/human.glb'
  | '/models/hunter.glb'
  | '/models/adventurer.glb';

export interface SafeCityNpcSpec {
  id: string;
  name: string;
  title: string;
  role: SafeCityNpcRole;
  modelUrl: HumanNpcModelUrl;
  homeX: number;
  homeY: number;
  homeZ: number;
  yaw: number;
  patrolRadius: number;
  patrolSpeed: number;
  shirtColor: string;
  hairColor: string;
  linkedBuildingId: string;
}

export function distanceToSafeCityCenter(x: number, z: number): number {
  return Math.hypot(x - SAFE_CITY_CENTER.x, z - SAFE_CITY_CENTER.z);
}

/** Resolves physics data (hollow walls, doorways, stairs, 2nd floors, roofs) for any building. */
export function getBuildingPhysics(archetype: InteractiveMeshArchetype): BuildingPhysicsData | null {
  switch (archetype) {
    case 'market_0':
      return getEnterableMarketStallData(0);
    case 'market_1':
      return getEnterableMarketStallData(1);
    case 'market_2':
      return getEnterableMarketStallData(2);
    case 'hero_statue':
      return getHeroMonumentData();
    case 'notice_board':
      return null;
    default:
      return getEnterableBuildingData(archetype);
  }
}

function getDecorativePhysics(kind: DecorativePropKind): BuildingPhysicsData | null {
  switch (kind) {
    case 'wall':
      return getCityWallSegmentData();
    case 'watchtower':
      return getCityWatchtowerData();
    case 'gatehouse':
      return getEnterableGatehouseData();
    default:
      return null;
  }
}

/** World-space to building/prop-local XZ transform (matching Three.js Y-up rotation). */
function worldToLocalXZ(
  wx: number,
  wz: number,
  originX: number,
  originZ: number,
  rotY: number
): { lx: number; lz: number; c: number; s: number } {
  const dx = wx - originX;
  const dz = wz - originZ;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return {
    lx: dx * c - dz * s,
    lz: dx * s + dz * c,
    c,
    s,
  };
}

/**
 * Returns `true` when `(x, z)` (and optional `y`) lies inside the Safe City dome.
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
  return Math.hypot(x - SHOPKEEPER_POS.x, z - SHOPKEEPER_POS.z) <= SHOP_INTERACT_RADIUS;
}

function makeBuilding(
  cfg: Omit<InteractiveBuildingSpec, 'position' | 'interactPoint'> & {
    lx: number;
    ly?: number;
    lz: number;
    doorOffset?: number;
  }
): InteractiveBuildingSpec {
  const y = cfg.ly ?? SAFE_CITY_ELEVATION;
  const wx = SAFE_CITY_CENTER.x + cfg.lx;
  const wz = SAFE_CITY_CENTER.z + cfg.lz;
  const dOff = cfg.doorOffset ?? 4.8;
  const ix = wx + Math.sin(cfg.rotationY) * dOff;
  const iz = wz + Math.cos(cfg.rotationY) * dOff;
  const { lx: _lx, ly: _ly, lz: _lz, doorOffset: _doff, ...rest } = cfg;
  void _lx;
  void _ly;
  void _lz;
  void _doff;
  return {
    ...rest,
    position: [wx, y, wz],
    interactPoint: [ix, y, iz],
  };
}

function yawFacingCenter(lx: number, lz: number): number {
  return Math.atan2(-lx, -lz);
}

const CACHED_BUILDINGS: InteractiveBuildingSpec[] = [
  // ── 1. TOWN SQUARE HUB ────────────────────────────────────────────────────
  makeBuilding({
    id: 'founder_monument',
    name: 'Founder Knight Monument',
    district: 'Town Square',
    kind: 'monument',
    archetype: 'hero_statue',
    lx: 0,
    lz: -4,
    rotationY: 0,
    doorOffset: 8.6,
    interactRadius: 4.5,
    hasServiceCounter: true,
    residentName: 'Archivist Mira',
    residentTitle: 'Monument Keeper',
    greeting:
      'Welcome to Antokiba Haven! You can climb all 3 stone tiers up to the Founder Plinth or enter every building around the square!',
    loreTip: 'No hostile beast or spell—not even I Am Atomic—works inside the 128m dome.',
    actionLabel: 'Pay Respects (+15 HP Sanctuary Blessing)',
    healAmount: 15,
  }),
  makeBuilding({
    id: 'bounty_board',
    name: 'Hunter Bounty Board',
    district: 'Town Square',
    kind: 'notice_board',
    archetype: 'notice_board',
    lx: 12.5,
    lz: 16.5,
    rotationY: -0.65,
    doorOffset: 1.5,
    interactRadius: 4.2,
    hasServiceCounter: true,
    residentName: 'Guild Herald Kai',
    residentTitle: 'Notice Clerk',
    greeting:
      'Check out the open Market Street shops and claim your 200 Jenny Guild Stipend before walking out through a Gatehouse!',
    loreTip: 'Explore inside houses, climb upstairs balconies, and test your parkour jumps!',
    actionLabel: 'Claim Rookie Guild Stipend (+200 J)',
    rewardJenny: 200,
  }),

  // ── 2. GUILD & SHOPS AROUND SQUARE (Walk inside every hall!) ──────────────
  makeBuilding({
    id: 'quartermaster_armory',
    name: 'Quartermaster Gear & Armory',
    district: 'Guild Quarter',
    kind: 'armory_shop',
    archetype: 'smithy_armory',
    lx: 25,
    lz: 12,
    rotationY: yawFacingCenter(25, 12),
    doorOffset: 2.2, // Counter right inside doorway!
    interactRadius: 4.8,
    hasServiceCounter: true,
    residentName: 'Quartermaster Garen',
    residentTitle: 'Armory Purveyor',
    greeting:
      'Step right inside my forge! Check out the armor tables or browse Card Material gear here.',
    loreTip: 'Buy Armor/Potions here in Card Material form, then walk outside the dome to Gain!',
    actionLabel: 'Open Armory & Potion Shop',
  }),
  makeBuilding({
    id: 'hunters_guild',
    name: "Antokiba Hunter's Guild Hall",
    district: 'Guild Quarter',
    kind: 'guild_hall',
    archetype: 'guild_hall',
    lx: 31,
    lz: -14,
    rotationY: yawFacingCenter(31, -14),
    doorOffset: 2.5,
    interactRadius: 5.0,
    hasServiceCounter: true,
    residentName: 'Guildmaster Theron',
    residentTitle: 'Guild Commander',
    greeting:
      'Walk right into the Guild Hall, climb the stairs to the 2nd-floor balcony overlooking the Square!',
    loreTip: 'Your active deck holds Gale Flight, I Am Atomic, Igris Wrath, Sword, and Accompany.',
    actionLabel: 'Claim Guild Explorer Grant (+150 J)',
    rewardJenny: 150,
  }),
  makeBuilding({
    id: 'golden_griffin_inn',
    name: 'Golden Griffin Inn & Tavern',
    district: 'Guild Quarter',
    kind: 'inn',
    archetype: 'inn_tavern',
    lx: -29,
    lz: -14,
    rotationY: yawFacingCenter(-29, -14),
    doorOffset: 2.2,
    interactRadius: 4.8,
    hasServiceCounter: true,
    residentName: 'Innkeeper Clara',
    residentTitle: 'Tavern Host',
    greeting:
      'Come inside by the tavern tables or head up our staircase to the balcony rooms!',
    loreTip: 'Resting by the hearth restores full HP and grants +15 Well-Rested Max HP!',
    actionLabel: 'Rest by the Hearth (Full Heal & +15 Max HP)',
    healAmount: 999,
    wellRestedBonusHp: 15,
  }),
  makeBuilding({
    id: 'rosalind_apothecary',
    name: "Rosalind's Alchemist Apothecary",
    district: 'Market Street',
    kind: 'potion_shop',
    archetype: 'apothecary',
    lx: -25,
    lz: 16,
    rotationY: yawFacingCenter(-25, 16),
    doorOffset: 2.0,
    interactRadius: 4.6,
    hasServiceCounter: true,
    residentName: 'Alchemist Rosalind',
    residentTitle: 'Elixir Brewer',
    greeting:
      'Step inside the Apothecary! Grab a free sealed Healing Vial sample or climb to the upper balcony!',
    loreTip: 'Press [H] outside the dome to drink materialized healing potions.',
    actionLabel: 'Claim Sample Vial Card + Shop',
    grantPotionCardId: 'healing_vial',
  }),
  makeBuilding({
    id: 'greed_card_vault',
    name: 'Antokiba Card Vault & Archive',
    district: 'Guild Quarter',
    kind: 'card_vault',
    archetype: 'card_vault',
    lx: 28,
    lz: 30,
    rotationY: yawFacingCenter(28, 30),
    doorOffset: 2.4,
    interactRadius: 4.8,
    hasServiceCounter: true,
    residentName: 'Librarian Soren',
    residentTitle: 'Binder Archivist',
    greeting: 'Step inside the Marble Archive and inspect the 2nd-floor reading gallery!',
    loreTip: 'You can inspect your Grimoire Deck anytime with [G] or [B].',
    actionLabel: 'Open Card Binder & Sealed Vault',
  }),
  makeBuilding({
    id: 'vanguard_dojo',
    name: 'Vanguard Blade & Watchpost',
    district: 'Guild Quarter',
    kind: 'training_hall',
    archetype: 'training_hall',
    lx: -26,
    lz: 32,
    rotationY: yawFacingCenter(-26, 32),
    doorOffset: 2.4,
    interactRadius: 4.6,
    hasServiceCounter: true,
    residentName: 'Captain Vance',
    residentTitle: 'Blade Instructor',
    greeting: 'Run through our open dojo hall and hop over the sparring crates inside!',
    loreTip: 'Even without magic inside the dome, you can still explore, parkour, and equip shields.',
    actionLabel: 'Sparring Recovery (+25 HP)',
    healAmount: 25,
  }),

  // ── 3. HIGH SANCTUM CITADEL (North Cliff Terrace y = 19.5m) ───────────────
  makeBuilding({
    id: 'high_citadel_keep',
    name: 'Antokiba High Sanctum Citadel',
    district: 'High Citadel',
    kind: 'citadel',
    archetype: 'citadel_keep',
    lx: 0,
    ly: SAFE_CITY_UPPER_ELEVATION,
    lz: -77,
    rotationY: 0,
    doorOffset: 5.5,
    interactRadius: 5.8,
    hasServiceCounter: true,
    residentName: 'High Warden Lyra',
    residentTitle: 'Dome Keeper',
    greeting:
      'Enter the Citadel Throne Hall and climb the stone interior stairs right onto the Castle Rooftop Ramparts!',
    loreTip: 'Cast Accompany from the Citadel Ward anytime to launch outside the dome!',
    actionLabel: 'Claim Warden Blessing (+100 J) & Check Accompany',
    rewardJenny: 100,
  }),

  // ── 4. MARKET STREET BOOTHS & FORGE ───────────────────────────────────────
  makeBuilding({
    id: 'market_stall_fruits',
    name: 'Sunberry Produce Stall',
    district: 'Market Street',
    kind: 'market_stall',
    archetype: 'market_0',
    lx: 15,
    lz: 38,
    rotationY: -1.1,
    doorOffset: 1.8,
    interactRadius: 3.8,
    hasServiceCounter: true,
    residentName: 'Grocer Hanna',
    residentTitle: 'Market Vendor',
    greeting: 'Check out Market Street! Jump right onto my striped canopy roof if you want a view!',
    loreTip: 'You can browse the town potion/gear shop right at any Market Booth.',
    actionLabel: 'Browse Market Shop',
  }),
  makeBuilding({
    id: 'market_stall_armor',
    name: 'Gilded Shield Stall',
    district: 'Market Street',
    kind: 'armory_shop',
    archetype: 'market_1',
    lx: 18,
    lz: 48,
    rotationY: -1.3,
    doorOffset: 1.8,
    interactRadius: 3.8,
    hasServiceCounter: true,
    residentName: 'Peddler Brom',
    residentTitle: 'Armor Merchant',
    greeting: 'Traveler Leather, Iron Brigandine, and Shadow-Weave Mantles ready in Card Material form!',
    loreTip: 'Jump from stall awnings across the market lane!',
    actionLabel: 'Browse Armory Catalog',
  }),
  makeBuilding({
    id: 'market_stall_potions',
    name: 'Emerald Vial Booth',
    district: 'Market Street',
    kind: 'potion_shop',
    archetype: 'market_2',
    lx: -15,
    lz: 40,
    rotationY: 1.15,
    doorOffset: 1.8,
    interactRadius: 3.8,
    hasServiceCounter: true,
    residentName: 'Herbalist Lilia',
    residentTitle: 'Field Apothecary',
    greeting: 'Elixirs and healing vials sealed cleanly in Card Material!',
    loreTip: 'Walk past the South Gatehouse outside the cyan border to Gain! them.',
    actionLabel: 'Browse Elixir Shop',
  }),
  makeBuilding({
    id: 'valkor_forge',
    name: 'Valkor Master Forge',
    district: 'Market Street',
    kind: 'armory_shop',
    archetype: 'smithy_armory',
    lx: 48,
    lz: 16,
    rotationY: yawFacingCenter(48, 16),
    doorOffset: 2.2,
    interactRadius: 4.5,
    hasServiceCounter: true,
    residentName: 'Master Smith Valkor',
    residentTitle: 'Forgemaster',
    greeting: 'Come right inside the Forge and warm up by the glowing furnace!',
    loreTip: 'Forged Antokiba steel plate boosts your Max HP & DEF outside.',
    actionLabel: 'Open Forge Armory Shop',
  }),
];

// ── 5. 19 PURE WALK-IN MULTI-FLOOR HOUSES, TAVERNS & COTTAGES (No annoying popups!) ─
const ENTERABLE_HOMES: Array<{
  id: string;
  name: string;
  lx: number;
  lz: number;
  archetype: 'cottage' | 'townhouse';
}> = [
  { id: 'res_bakery', name: "Sora's Bakery House", lx: 43, lz: 42, archetype: 'townhouse' },
  { id: 'res_eastgate_tavern', name: 'Eastgate Tavern', lx: 76, lz: 18, archetype: 'townhouse' },
  { id: 'res_millers_cottage', name: "Miller's Cottage", lx: 75, lz: -18, archetype: 'cottage' },
  { id: 'res_weavers_loft', name: "Elena's Weaver Loft", lx: 67, lz: -42, archetype: 'townhouse' },
  { id: 'res_sakura_manor', name: 'Cherry Blossom Villa', lx: 52, lz: 64, archetype: 'townhouse' },
  { id: 'res_lantern_wright', name: 'Lanternwright Home', lx: 22, lz: 75, archetype: 'cottage' },
  { id: 'res_southgate_post', name: 'Southgate Travelers Rest', lx: -22, lz: 75, archetype: 'townhouse' },
  { id: 'res_herb_garden_home', name: 'Sunleaf Cottage', lx: -50, lz: 63, archetype: 'cottage' },
  { id: 'res_scholars_manor', name: "Elder Hiro's Study", lx: -72, lz: 40, archetype: 'townhouse' },
  { id: 'res_westgate_cottage', name: 'Westbridge House', lx: -76, lz: 16, archetype: 'cottage' },
  { id: 'res_coopers_home', name: "Cooper's Barrel House", lx: -76, lz: -18, archetype: 'cottage' },
  { id: 'res_carpenters_hall', name: 'Timberwright Lodge', lx: -67, lz: -42, archetype: 'townhouse' },
  { id: 'res_cobalt_house', name: 'Northcliff Bell House', lx: -49, lz: -64, archetype: 'townhouse' },
  { id: 'res_cascade_cottage', name: 'Cascade Mist Cottage', lx: 49, lz: -64, archetype: 'cottage' },
  { id: 'res_crimson_corner', name: 'Crimson Corner House', lx: 52, lz: -22, archetype: 'cottage' },
  { id: 'res_sunlit_dormer', name: 'Sunlit Dormer Townhouse', lx: 52, lz: 0, archetype: 'townhouse' },
  { id: 'res_west_atelier', name: 'Azure Roof Atelier', lx: -51, lz: 0, archetype: 'townhouse' },
  { id: 'res_north_bazar_home', name: 'Gable Corner House', lx: -51, lz: -24, archetype: 'cottage' },
  { id: 'res_southern_villa', name: 'Promenade Villa', lx: 38, lz: 64, archetype: 'cottage' },
];

for (const h of ENTERABLE_HOMES) {
  CACHED_BUILDINGS.push(
    makeBuilding({
      id: h.id,
      name: h.name,
      district: 'Residential Ring',
      kind: 'residence',
      archetype: h.archetype,
      lx: h.lx,
      lz: h.lz,
      rotationY: yawFacingCenter(h.lx, h.lz),
      doorOffset: 4.5,
      interactRadius: 0, // Pure Free-Fire walk-in interior & stairs, zero popup clutter!
      hasServiceCounter: false,
      residentName: 'Antokiba Resident',
      residentTitle: 'Citizen',
      greeting: 'Welcome inside!',
      loreTip: 'Explore inside, climb the stairs, or jump off the balcony!',
      actionLabel: 'Explore Inside',
    })
  );
}

export function getSafeCityBuildings(): ReadonlyArray<InteractiveBuildingSpec> {
  return CACHED_BUILDINGS;
}

/**
 * Only returns nearby Shop/Guild/Bounty service counters (`hasServiceCounter === true`),
 * keeping all residential cottages/townhouses 100% pure walk-in Free-Fire buildings!
 */
export function findNearestInteractiveBuilding(
  x: number,
  y: number,
  z: number
): InteractiveBuildingSpec | null {
  if (distanceToSafeCityCenter(x, z) > SAFE_CITY_DOME_RADIUS + 8) return null;

  let best: InteractiveBuildingSpec | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < CACHED_BUILDINGS.length; i++) {
    const b = CACHED_BUILDINGS[i];
    if (!b.hasServiceCounter || b.interactRadius <= 0) continue;
    const [ix, iy, iz] = b.interactPoint;
    const dXZ = Math.hypot(x - ix, z - iz);
    const dy = Math.abs(y - iy);
    if (dy <= 5.5 && dXZ <= b.interactRadius && dXZ < bestDist) {
      bestDist = dXZ;
      best = b;
    }
  }
  return best;
}

function buildDecorativeProps(): DecorativeCityProp[] {
  const cx = SAFE_CITY_CENTER.x;
  const cz = SAFE_CITY_CENTER.z;
  const y = SAFE_CITY_ELEVATION;
  const props: DecorativeCityProp[] = [];
  const wallR = 104;

  // 4 Monumental Open-Arch Gatehouses
  props.push({ kind: 'gatehouse', position: [cx, y, cz + wallR], rotationY: 0, scale: 1.0 });
  props.push({ kind: 'gatehouse', position: [cx, y, cz - wallR], rotationY: Math.PI, scale: 1.0 });
  props.push({ kind: 'gatehouse', position: [cx + wallR, y, cz], rotationY: Math.PI / 2, scale: 1.0 });
  props.push({ kind: 'gatehouse', position: [cx - wallR, y, cz], rotationY: -Math.PI / 2, scale: 1.0 });

  // Outer Wall Segments & Climbable Watchtowers (stairways inside walls!)
  const gateArcGap = 0.14;
  for (let q = 0; q < 4; q++) {
    const a0 = q * (Math.PI / 2) + gateArcGap;
    const a1 = (q + 1) * (Math.PI / 2) - gateArcGap;
    const wallCount = 7;
    for (let i = 0; i < wallCount; i++) {
      const a = a0 + ((i + 0.5) / wallCount) * (a1 - a0);
      props.push({
        kind: 'wall',
        position: [cx + Math.cos(a) * wallR, y, cz + Math.sin(a) * wallR],
        rotationY: Math.atan2(-Math.cos(a), -Math.sin(a)),
        scale: 1.0,
      });
    }
    for (const frac of [0.3, 0.7]) {
      const ta = a0 + frac * (a1 - a0);
      props.push({
        kind: 'watchtower',
        position: [cx + Math.cos(ta) * (wallR - 2.0), y, cz + Math.sin(ta) * (wallR - 2.0)],
        rotationY: Math.atan2(-Math.cos(ta), -Math.sin(ta)),
        scale: 1.0,
      });
    }
  }

  // Plaza Crimson & Cobalt Banners + Glowing Street Lamps
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.25;
    props.push({
      kind: i % 2 === 0 ? 'banner_red' : 'banner_blue',
      position: [cx + Math.cos(a) * 19.5, y, cz + Math.sin(a) * 19.5],
      rotationY: -a + Math.PI,
      scale: 1.0,
    });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    props.push({
      kind: 'street_lamp',
      position: [cx + Math.cos(a) * 29.0, y, cz + Math.sin(a) * 29.0],
      rotationY: -a + Math.PI,
      scale: 1.0,
      colliderRadius: 0.45,
      colliderHeight: 4.5,
    });
  }

  for (const lz of [40, 58, 76, 92]) {
    for (const sx of [-7.8, 7.8]) {
      props.push({
        kind: 'street_lamp',
        position: [cx + sx, y, cz + lz],
        rotationY: sx < 0 ? Math.PI / 2 : -Math.PI / 2,
        scale: 1.0,
      });
    }
  }

  // Overhead Festival Buntings spanning Market Street
  props.push({ kind: 'bunting', position: [cx, y + 6.8, cz + 42], rotationY: 0, scale: 1.1 });
  props.push({ kind: 'bunting', position: [cx, y + 6.8, cz + 56], rotationY: 0, scale: 1.1 });
  props.push({ kind: 'bunting', position: [cx + 22, y + 6.4, cz + 26], rotationY: 0.72, scale: 1.0 });
  props.push({ kind: 'bunting', position: [cx - 22, y + 6.4, cz + 26], rotationY: -0.72, scale: 1.0 });

  // Sakura Cherry Blossom & Sunlit Oak City Park Trees
  const treeSpots: Array<[number, number, 'sakura' | 'oak', number]> = [
    [-16, -24, 'sakura', 1.15],
    [16, -24, 'sakura', 1.15],
    [-22, 6, 'sakura', 1.05],
    [22, 2, 'oak', 1.05],
    [-40, 26, 'sakura', 1.18],
    [40, 26, 'sakura', 1.18],
    [-38, -28, 'oak', 1.2],
    [40, -28, 'oak', 1.2],
    [64, 52, 'sakura', 1.25],
    [-64, 52, 'sakura', 1.25],
    [82, 42, 'oak', 1.2],
    [-82, 42, 'oak', 1.2],
    [88, 0, 'sakura', 1.15],
    [-88, 0, 'sakura', 1.15],
    [66, -54, 'sakura', 1.25],
    [-66, -54, 'sakura', 1.25],
    [34, 62, 'oak', 1.15],
    [-34, 62, 'oak', 1.15],
    [14, 86, 'sakura', 1.2],
    [-14, 86, 'oak', 1.2],
    [62, 16, 'oak', 1.1],
    [-62, 16, 'oak', 1.1],
  ];
  for (const [tx, tz, variant, scale] of treeSpots) {
    props.push({
      kind: variant === 'sakura' ? 'sakura_tree' : 'oak_tree',
      position: [cx + tx, y, cz + tz],
      rotationY: (tx * 0.37 + tz * 0.21) % (Math.PI * 2),
      scale,
      colliderRadius: 0.72 * scale,
      colliderHeight: 6.5,
    });
  }

  return props;
}

const CACHED_DECORATIVE_PROPS = buildDecorativeProps();

export function getSafeCityDecorativeProps(): ReadonlyArray<DecorativeCityProp> {
  return CACHED_DECORATIVE_PROPS;
}

/**
 * Multi-floor walkable terrain & interior floor/staircase/balcony/roof elevation sampler!
 * Uses `currentY` cleanly so Ground Floor (`10.5m` / `10.78m`) is never snapped up to the 2nd floor
 * until you actually walk up the staircase or drop onto an awning/roof from above.
 */
export function sampleSafeCityTerrainHeight(x: number, z: number, currentY?: number): number {
  const lx = x - SAFE_CITY_CENTER.x;
  const lz = z - SAFE_CITY_CENTER.z;
  const rise = SAFE_CITY_UPPER_ELEVATION - SAFE_CITY_ELEVATION;

  // Base Plaza / Staircase / High Citadel Plateau
  let baseH = SAFE_CITY_ELEVATION;
  if (Math.abs(lx) <= 7.5 && lz <= -33.5 && lz >= -56.5) {
    const t = Math.max(0, Math.min(1, (-34 - lz) / 22));
    baseH = SAFE_CITY_ELEVATION + t * rise;
  } else if (Math.abs(lx) <= 44 && lz <= -55.5 && lz >= -98) {
    baseH = SAFE_CITY_UPPER_ELEVATION;
  }

  // Check enterable building interior floors, staircases, balconies & jumpable roofs!
  let bestFloorY = baseH;
  const maxStepReach = 1.08;

  const evalWalkables = (
    worldX: number,
    worldBaseY: number,
    worldZ: number,
    rotY: number,
    phys: BuildingPhysicsData
  ) => {
    const dx = x - worldX;
    const dz = z - worldZ;
    if (dx * dx + dz * dz > phys.boundingRadius * phys.boundingRadius) return;
    const loc = worldToLocalXZ(x, z, worldX, worldZ, rotY);

    for (let i = 0; i < phys.walkableFloors.length; i++) {
      const wf = phys.walkableFloors[i];
      if (loc.lx < wf.minX || loc.lx > wf.maxX || loc.lz < wf.minZ || loc.lz > wf.maxZ) continue;
      let surfLocalY = wf.yStart;
      if (wf.rampAxis === 'z') {
        const span = Math.max(0.01, wf.maxZ - wf.minZ);
        const t = Math.max(0, Math.min(1, (loc.lz - wf.minZ) / span));
        surfLocalY = wf.yStart + t * (wf.yEnd - wf.yStart);
      } else if (wf.rampAxis === 'x') {
        const span = Math.max(0.01, wf.maxX - wf.minX);
        const t = Math.max(0, Math.min(1, (loc.lx - wf.minX) / span));
        surfLocalY = wf.yStart + t * (wf.yEnd - wf.yStart);
      }
      const worldDeckY = worldBaseY + surfLocalY;

      if (typeof currentY === 'number') {
        if (worldDeckY <= currentY + maxStepReach && worldDeckY > bestFloorY) {
          bestFloorY = worldDeckY;
        }
      } else {
        // Static ground-level placement picks 1st floor inside rooms, not roofs!
        if (surfLocalY <= 0.65 && worldDeckY > bestFloorY) {
          bestFloorY = worldDeckY;
        }
      }
    }
  };

  for (let i = 0; i < CACHED_BUILDINGS.length; i++) {
    const b = CACHED_BUILDINGS[i];
    const phys = getBuildingPhysics(b.archetype);
    if (!phys) continue;
    evalWalkables(b.position[0], b.position[1], b.position[2], b.rotationY, phys);
  }
  for (let i = 0; i < CACHED_DECORATIVE_PROPS.length; i++) {
    const d = CACHED_DECORATIVE_PROPS[i];
    const phys = getDecorativePhysics(d.kind);
    if (!phys) continue;
    evalWalkables(d.position[0], d.position[1], d.position[2], d.rotationY, phys);
  }

  return bestFloorY;
}

/** 26 Real Rigged Human NPCs stationed cleanly around open doorways, Market Street, Guild & Citadel! */
const CACHED_CITY_NPCS: SafeCityNpcSpec[] = [
  {
    id: 'npc-shopkeeper',
    name: 'Quartermaster Garen',
    title: 'Armory Purveyor',
    role: 'shopkeeper',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SHOPKEEPER_POS.x,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SHOPKEEPER_POS.z,
    yaw: -0.9,
    patrolRadius: 0,
    patrolSpeed: 0,
    shirtColor: '#b45309',
    hairColor: '#5c4033',
    linkedBuildingId: 'quartermaster_armory',
  },
  {
    id: 'npc-guildmaster',
    name: 'Guildmaster Theron',
    title: "Antokiba Hunter's Guild",
    role: 'guildmaster',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x + 25.5,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z - 11.5,
    yaw: -1.15,
    patrolRadius: 0.9,
    patrolSpeed: 0.45,
    shirtColor: '#991b1b',
    hairColor: '#1e293b',
    linkedBuildingId: 'hunters_guild',
  },
  {
    id: 'npc-innkeeper',
    name: 'Innkeeper Clara',
    title: 'Golden Griffin Inn',
    role: 'innkeeper',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x - 24,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z - 11.5,
    yaw: 1.15,
    patrolRadius: 1.1,
    patrolSpeed: 0.55,
    shirtColor: '#2563eb',
    hairColor: '#7c2d12',
    linkedBuildingId: 'golden_griffin_inn',
  },
  {
    id: 'npc-alchemist',
    name: 'Alchemist Rosalind',
    title: 'Elixir Brewer',
    role: 'alchemist',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x - 21,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 13,
    yaw: 1.0,
    patrolRadius: 0.9,
    patrolSpeed: 0.5,
    shirtColor: '#0f766e',
    hairColor: '#e2e8f0',
    linkedBuildingId: 'rosalind_apothecary',
  },
  {
    id: 'npc-valkor',
    name: 'Master Smith Valkor',
    title: 'Valkor Master Forge',
    role: 'blacksmith',
    modelUrl: '/models/human.glb',
    homeX: SAFE_CITY_CENTER.x + 42,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 14.5,
    yaw: -1.2,
    patrolRadius: 0.8,
    patrolSpeed: 0.5,
    shirtColor: '#3f3f46',
    hairColor: '#27272a',
    linkedBuildingId: 'valkor_forge',
  },
  {
    id: 'npc-herald',
    name: 'Guild Herald Kai',
    title: 'Bounty Board Clerk',
    role: 'citizen',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x + 11.5,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 18,
    yaw: -0.5,
    patrolRadius: 1.4,
    patrolSpeed: 0.65,
    shirtColor: '#1d4ed8',
    hairColor: '#1e293b',
    linkedBuildingId: 'bounty_board',
  },
  {
    id: 'npc-archivist',
    name: 'Archivist Mira',
    title: 'Monument Keeper',
    role: 'citizen',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x - 5.5,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 6.0,
    yaw: 0.4,
    patrolRadius: 2.2,
    patrolSpeed: 0.72,
    shirtColor: '#be185d',
    hairColor: '#3f2e21',
    linkedBuildingId: 'founder_monument',
  },
  {
    id: 'npc-warden',
    name: 'High Warden Lyra',
    title: 'Sanctum Citadel',
    role: 'guildmaster',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x,
    homeY: SAFE_CITY_UPPER_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z - 64.5,
    yaw: 0,
    patrolRadius: 1.5,
    patrolSpeed: 0.5,
    shirtColor: '#4338ca',
    hairColor: '#fef08a',
    linkedBuildingId: 'high_citadel_keep',
  },
  {
    id: 'npc-guard-s1',
    name: 'Sanctuary Guard',
    title: 'South Gate',
    role: 'guard',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x - 4.2,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 98,
    yaw: 0,
    patrolRadius: 1.4,
    patrolSpeed: 0.55,
    shirtColor: '#1e3a8a',
    hairColor: '#1e293b',
    linkedBuildingId: 'res_southgate_post',
  },
  {
    id: 'npc-guard-s2',
    name: 'Sanctuary Guard',
    title: 'South Gate',
    role: 'guard',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x + 4.2,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 98,
    yaw: 0,
    patrolRadius: 1.4,
    patrolSpeed: 0.55,
    shirtColor: '#1e3a8a',
    hairColor: '#3f2e21',
    linkedBuildingId: 'res_lantern_wright',
  },
  {
    id: 'npc-guard-n1',
    name: 'Citadel Guard',
    title: 'North Stairs',
    role: 'guard',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x - 5.2,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z - 31.5,
    yaw: 0,
    patrolRadius: 1.0,
    patrolSpeed: 0.45,
    shirtColor: '#1e40af',
    hairColor: '#0f172a',
    linkedBuildingId: 'high_citadel_keep',
  },
  {
    id: 'npc-guard-n2',
    name: 'Citadel Guard',
    title: 'North Stairs',
    role: 'guard',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x + 5.2,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z - 31.5,
    yaw: 0,
    patrolRadius: 1.0,
    patrolSpeed: 0.45,
    shirtColor: '#1e40af',
    hairColor: '#475569',
    linkedBuildingId: 'high_citadel_keep',
  },
  {
    id: 'npc-guard-e',
    name: 'Eastgate Warden',
    title: 'East Gate',
    role: 'guard',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x + 95,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 4.0,
    yaw: -Math.PI / 2,
    patrolRadius: 1.6,
    patrolSpeed: 0.55,
    shirtColor: '#1e3a8a',
    hairColor: '#334155',
    linkedBuildingId: 'res_eastgate_tavern',
  },
  {
    id: 'npc-guard-w',
    name: 'Westgate Warden',
    title: 'West Gate',
    role: 'guard',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x - 95,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z - 4.0,
    yaw: Math.PI / 2,
    patrolRadius: 1.6,
    patrolSpeed: 0.55,
    shirtColor: '#1e3a8a',
    hairColor: '#1c1917',
    linkedBuildingId: 'res_westgate_cottage',
  },
  {
    id: 'npc-cit-1',
    name: 'Grocer Hanna',
    title: 'Market Street',
    role: 'shopkeeper',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x + 12.8,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 37.5,
    yaw: -1.1,
    patrolRadius: 1.2,
    patrolSpeed: 0.6,
    shirtColor: '#d97706',
    hairColor: '#451a03',
    linkedBuildingId: 'market_stall_fruits',
  },
  {
    id: 'npc-cit-2',
    name: 'Peddler Brom',
    title: 'Armor Bazaar',
    role: 'shopkeeper',
    modelUrl: '/models/human.glb',
    homeX: SAFE_CITY_CENTER.x + 15.6,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 47.5,
    yaw: -1.3,
    patrolRadius: 1.2,
    patrolSpeed: 0.58,
    shirtColor: '#991b1b',
    hairColor: '#78350f',
    linkedBuildingId: 'market_stall_armor',
  },
  {
    id: 'npc-cit-3',
    name: 'Herbalist Lilia',
    title: 'Potion Booth',
    role: 'alchemist',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x - 12.8,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 39.5,
    yaw: 1.1,
    patrolRadius: 1.2,
    patrolSpeed: 0.6,
    shirtColor: '#059669',
    hairColor: '#f5d0fe',
    linkedBuildingId: 'market_stall_potions',
  },
  {
    id: 'npc-cit-4',
    name: 'Elder Hiro',
    title: 'Residential Scholar',
    role: 'elder',
    modelUrl: '/models/human.glb',
    homeX: SAFE_CITY_CENTER.x - 62,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 36,
    yaw: 0.9,
    patrolRadius: 3.5,
    patrolSpeed: 0.55,
    shirtColor: '#475569',
    hairColor: '#f8fafc',
    linkedBuildingId: 'res_scholars_manor',
  },
  {
    id: 'npc-cit-5',
    name: 'Baker Sora',
    title: "Sora's Bakery",
    role: 'innkeeper',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x + 37,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 38,
    yaw: -0.9,
    patrolRadius: 1.8,
    patrolSpeed: 0.65,
    shirtColor: '#e11d48',
    hairColor: '#713f12',
    linkedBuildingId: 'res_bakery',
  },
  {
    id: 'npc-cit-6',
    name: 'Hunter Leo',
    title: 'Promenade Walker',
    role: 'citizen',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x - 7,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 18,
    yaw: 0.2,
    patrolRadius: 7.0,
    patrolSpeed: 1.05,
    shirtColor: '#b91c1c',
    hairColor: '#111827',
    linkedBuildingId: 'founder_monument',
  },
  {
    id: 'npc-cit-7',
    name: 'Novice Saria',
    title: 'Town Square',
    role: 'citizen',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x + 8,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 7,
    yaw: -0.4,
    patrolRadius: 5.5,
    patrolSpeed: 0.95,
    shirtColor: '#0284c7',
    hairColor: '#eab308',
    linkedBuildingId: 'quartermaster_armory',
  },
  {
    id: 'npc-cit-8',
    name: 'Apprentice Yui',
    title: 'Crimson House',
    role: 'citizen',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x + 48,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z - 20,
    yaw: -1.4,
    patrolRadius: 4.5,
    patrolSpeed: 0.88,
    shirtColor: '#16a34a',
    hairColor: '#27272a',
    linkedBuildingId: 'res_crimson_corner',
  },
  {
    id: 'npc-cit-9',
    name: 'Lady Aoi',
    title: 'Cherry Blossom Villa',
    role: 'citizen',
    modelUrl: '/models/hunter.glb',
    homeX: SAFE_CITY_CENTER.x + 45,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 56,
    yaw: -2.1,
    patrolRadius: 4.0,
    patrolSpeed: 0.78,
    shirtColor: '#db2777',
    hairColor: '#0f172a',
    linkedBuildingId: 'res_sakura_manor',
  },
  {
    id: 'npc-cit-10',
    name: 'Scout Ren',
    title: 'West Ring Boulevard',
    role: 'citizen',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x - 62,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 14,
    yaw: 1.5,
    patrolRadius: 5.5,
    patrolSpeed: 1.0,
    shirtColor: '#15803d',
    hairColor: '#1c1917',
    linkedBuildingId: 'res_westgate_cottage',
  },
  {
    id: 'npc-cit-11',
    name: 'Merchant Pip',
    title: 'East Ring Boulevard',
    role: 'citizen',
    modelUrl: '/models/human.glb',
    homeX: SAFE_CITY_CENTER.x + 60,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 2,
    yaw: -1.5,
    patrolRadius: 5.5,
    patrolSpeed: 0.92,
    shirtColor: '#4f46e5',
    hairColor: '#d97706',
    linkedBuildingId: 'res_sunlit_dormer',
  },
  {
    id: 'npc-cit-12',
    name: 'Librarian Soren',
    title: 'Greed Card Vault',
    role: 'elder',
    modelUrl: '/models/adventurer_human.glb',
    homeX: SAFE_CITY_CENTER.x + 23,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 25,
    yaw: -0.8,
    patrolRadius: 1.0,
    patrolSpeed: 0.5,
    shirtColor: '#3b82f6',
    hairColor: '#cbd5e1',
    linkedBuildingId: 'greed_card_vault',
  },
];

export function getSafeCityNpcs(): ReadonlyArray<SafeCityNpcSpec> {
  return CACHED_CITY_NPCS;
}

/**
 * Wall-by-wall AABB + Ceiling collision against ALL hollow enterable buildings, stalls,
 * fortress walls, watchtowers, and trees so doorways are open for Free-Fire interior exploration!
 */
export function resolveSafeCityCollision(
  pos: { x: number; y: number; z: number },
  vel?: { x: number; y?: number; z: number },
  actorRadius = 0.44,
  actorHeight = 1.75
): boolean {
  if (distanceToSafeCityCenter(pos.x, pos.z) > SAFE_CITY_DOME_RADIUS + 12) {
    return false;
  }

  let hit = false;

  const resolveOBBList = (
    originX: number,
    originY: number,
    originZ: number,
    rotY: number,
    phys: BuildingPhysicsData
  ) => {
    const dx = pos.x - originX;
    const dz = pos.z - originZ;
    if (dx * dx + dz * dz > (phys.boundingRadius + actorRadius) * (phys.boundingRadius + actorRadius)) {
      return;
    }

    const { lx: initLx, lz: initLz, c, s } = worldToLocalXZ(pos.x, pos.z, originX, originZ, rotY);
    let lx = initLx;
    let lz = initLz;
    let ly = pos.y - originY;
    let changedXZ = false;

    for (let i = 0; i < phys.wallBoxes.length; i++) {
      const box = phys.wallBoxes[i];
      const boxHeight = box.maxY - box.minY;
      const effectiveMaxY = boxHeight <= 0.45 ? box.maxY - 0.48 : box.maxY - 0.16;
      if (ly + actorHeight <= box.minY + 0.06 || ly >= effectiveMaxY) continue;

      if (lx + actorRadius <= box.minX || lx - actorRadius >= box.maxX) continue;
      if (lz + actorRadius <= box.minZ || lz - actorRadius >= box.maxZ) continue;

      // Overhead ceiling deck block when jumping inside a 1st-floor room -> clamp vertical ceiling instead of sideways push!
      if (boxHeight <= 0.45 && ly < box.minY - 0.55 && ly + actorHeight > box.minY) {
        pos.y = originY + box.minY - actorHeight;
        ly = pos.y - originY;
        if (vel && typeof vel.y === 'number' && vel.y > 0) vel.y = 0;
        hit = true;
        continue;
      }

      // Compute minimum horizontal penetration axis
      const penLeft = lx + actorRadius - box.minX;
      const penRight = box.maxX - (lx - actorRadius);
      const penBack = lz + actorRadius - box.minZ;
      const penFront = box.maxZ - (lz - actorRadius);

      const minPen = Math.min(penLeft, penRight, penBack, penFront);
      let nLocalX = 0;
      let nLocalZ = 0;
      if (minPen === penLeft) {
        lx = box.minX - actorRadius;
        nLocalX = -1;
      } else if (minPen === penRight) {
        lx = box.maxX + actorRadius;
        nLocalX = 1;
      } else if (minPen === penBack) {
        lz = box.minZ - actorRadius;
        nLocalZ = -1;
      } else {
        lz = box.maxZ + actorRadius;
        nLocalZ = 1;
      }
      changedXZ = true;
      hit = true;

      if (vel) {
        const wnx = nLocalX * c + nLocalZ * s;
        const wnz = -nLocalX * s + nLocalZ * c;
        const vn = vel.x * wnx + vel.z * wnz;
        if (vn < 0) {
          vel.x -= vn * wnx;
          vel.z -= vn * wnz;
        }
      }
    }

    if (changedXZ) {
      pos.x = originX + lx * c + lz * s;
      pos.z = originZ - lx * s + lz * c;
    }
  };

  for (let i = 0; i < CACHED_BUILDINGS.length; i++) {
    const b = CACHED_BUILDINGS[i];
    const phys = getBuildingPhysics(b.archetype);
    if (!phys) continue;
    resolveOBBList(b.position[0], b.position[1], b.position[2], b.rotationY, phys);
  }
  for (let i = 0; i < CACHED_DECORATIVE_PROPS.length; i++) {
    const d = CACHED_DECORATIVE_PROPS[i];
    const phys = getDecorativePhysics(d.kind);
    if (phys) {
      resolveOBBList(d.position[0], d.position[1], d.position[2], d.rotationY, phys);
      continue;
    }
    if (!d.colliderRadius) continue;
    if (pos.y > d.position[1] + (d.colliderHeight ?? 8)) continue;
    const dx = pos.x - d.position[0];
    const dz = pos.z - d.position[2];
    const minDist = d.colliderRadius + actorRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-4 ? dx / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;
      pos.x = d.position[0] + nx * minDist;
      pos.z = d.position[2] + nz * minDist;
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

/**
 * Interior-aware 3rd-person camera occlusion clamp against hollow building walls & ceilings!
 * Pulls camera inside rooms smoothly as the player walks through open doorways.
 */
export function clampSafeCityCamera(
  anchor: { x: number; y: number; z: number },
  camPos: { x: number; y: number; z: number },
  camRadius = 0.28
): void {
  if (distanceToSafeCityCenter(anchor.x, anchor.z) > SAFE_CITY_DOME_RADIUS + 20) {
    return;
  }

  const nearby: Array<{ x: number; y: number; z: number; rotY: number; phys: BuildingPhysicsData }> =
    [];
  const midX = (anchor.x + camPos.x) * 0.5;
  const midZ = (anchor.z + camPos.z) * 0.5;

  for (let i = 0; i < CACHED_BUILDINGS.length; i++) {
    const b = CACHED_BUILDINGS[i];
    const phys = getBuildingPhysics(b.archetype);
    if (!phys) continue;
    if (Math.hypot(midX - b.position[0], midZ - b.position[2]) <= phys.boundingRadius + 6) {
      nearby.push({ x: b.position[0], y: b.position[1], z: b.position[2], rotY: b.rotationY, phys });
    }
  }
  for (let i = 0; i < CACHED_DECORATIVE_PROPS.length; i++) {
    const d = CACHED_DECORATIVE_PROPS[i];
    const phys = getDecorativePhysics(d.kind);
    if (!phys) continue;
    if (Math.hypot(midX - d.position[0], midZ - d.position[2]) <= phys.boundingRadius + 6) {
      nearby.push({ x: d.position[0], y: d.position[1], z: d.position[2], rotY: d.rotationY, phys });
    }
  }

  if (nearby.length === 0) return;

  const steps = 10;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const sx = anchor.x + (camPos.x - anchor.x) * t;
    const sy = anchor.y + (camPos.y - anchor.y) * t;
    const sz = anchor.z + (camPos.z - anchor.z) * t;

    for (let n = 0; n < nearby.length; n++) {
      const nb = nearby[n];
      const { lx, lz } = worldToLocalXZ(sx, sz, nb.x, nb.z, nb.rotY);
      const ly = sy - nb.y;
      const boxes = nb.phys.wallBoxes;
      for (let k = 0; k < boxes.length; k++) {
        const bx = boxes[k];
        if (
          lx + camRadius > bx.minX &&
          lx - camRadius < bx.maxX &&
          lz + camRadius > bx.minZ &&
          lz - camRadius < bx.maxZ &&
          ly + camRadius > bx.minY &&
          ly - camRadius < bx.maxY
        ) {
          const safeT = Math.max(0.16, (s - 1) / steps);
          camPos.x = anchor.x + (camPos.x - anchor.x) * safeT;
          camPos.y = anchor.y + (camPos.y - anchor.y) * safeT;
          camPos.z = anchor.z + (camPos.z - anchor.z) * safeT;
          return;
        }
      }
    }
  }
}
