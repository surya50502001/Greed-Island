import { type CityBuildingArchetype } from './nprCityGeometry';

/**
 * safeCity.ts
 *
 * Antokiba Haven — Grand Multi-District Procedural NPR Sanctuary City & Anti-Magic Dome.
 *
 * Layout modeled cleanly after circular anime capital architecture:
 *   - Outer Fortress Perimeter Ring (`r = 104m`, 4 monumental Gatehouses, 12 Watchtowers)
 *   - Concentric Ring Boulevard (`r = 56..68m`) + 4 Cardinal Boulevards + Market Diagonal Ways
 *   - Hero Town Square Hub (`r <= 31m`): Founder Knight Monument, Bounty Notice Board (!), Plaza Banners
 *   - North High Sanctum Citadel Terrace (`y = 19.5m`) connected by Grand Staircase & Twin Waterfalls
 *   - 34 Named Interactive Buildings & Stalls across Guild Quarter, Market Street, Residential Rings & Citadel
 *   - Protected by the glowing 128m-radius Anti-Magic Sanctuary Dome (no magic, flight, enemies, or card spawn inside)
 */

export const SAFE_CITY_ID = 'antokiba_haven';
export const SAFE_CITY_NAME = 'Antokiba Haven';
export const SAFE_CITY_CENTER = { x: 260, z: -210 } as const;
export const SAFE_CITY_ELEVATION = 10.5;
export const SAFE_CITY_UPPER_ELEVATION = 19.5;
export const SAFE_CITY_FLAT_RADIUS = 116;
export const SAFE_CITY_BLEND_RADIUS = 154;
export const SAFE_CITY_DOME_RADIUS = 128;

/** Spawn on the Grand South Promenade facing the Hero Monument, Guild Hall, Market Street & High Citadel. */
export const SAFE_CITY_SPAWN = {
  x: SAFE_CITY_CENTER.x,
  y: SAFE_CITY_ELEVATION,
  z: SAFE_CITY_CENTER.z + 24,
} as const;

/** Primary Quartermaster Armory entrance along the Plaza/Market corner. */
export const SHOPKEEPER_POS = {
  x: SAFE_CITY_CENTER.x + 21,
  y: SAFE_CITY_ELEVATION,
  z: SAFE_CITY_CENTER.z + 12,
} as const;

export const SHOP_INTERACT_RADIUS = 7.5;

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
  colliderRadius: number;
  colliderHeight: number;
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

export interface SafeCityNpcSpec {
  id: string;
  name: string;
  title: string;
  role: SafeCityNpcRole;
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

/**
 * Analytical city height sampler inside Antokiba Haven:
 *  - Lower Plaza, Market & Residential Tiers sit smoothly at 10.5m
 *  - Grand North Staircase (`z_local` -34..-56, `|x_local| <= 7.5`) ramps cleanly up to 19.5m
 *  - High Sanctum Citadel Plateau sits at 19.5m
 */
export function sampleSafeCityTerrainHeight(x: number, z: number): number {
  const lx = x - SAFE_CITY_CENTER.x;
  const lz = z - SAFE_CITY_CENTER.z;
  const rise = SAFE_CITY_UPPER_ELEVATION - SAFE_CITY_ELEVATION;

  // Walkable Grand Staircase connecting Lower Square -> High Citadel
  if (Math.abs(lx) <= 7.5 && lz <= -33.5 && lz >= -56.5) {
    const t = Math.max(0, Math.min(1, (-34 - lz) / 22));
    return SAFE_CITY_ELEVATION + t * rise;
  }

  // North High Sanctum Cliff Terrace
  const inUpper = Math.abs(lx) <= 44 && lz <= -55.5 && lz >= -98;
  if (inUpper) {
    return SAFE_CITY_UPPER_ELEVATION;
  }

  return SAFE_CITY_ELEVATION;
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
  return Math.hypot(x - SHOPKEEPER_POS.x, z - SHOPKEEPER_POS.z) <= SHOP_INTERACT_RADIUS;
}

/** Computes world coordinate and doorway interact position facing out by `yaw`. */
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
  const dOff = cfg.doorOffset ?? 6.8;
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
    doorOffset: 6.5,
    interactRadius: 11.0,
    colliderRadius: 5.5,
    colliderHeight: 14.0,
    residentName: 'Archivist Mira',
    residentTitle: 'Monument Keeper',
    greeting: 'Welcome to Antokiba Haven! Beneath the Founder blade rests the crystal that powers the Anti-Magic Dome.',
    loreTip: 'No hostile beast or spell—not even I Am Atomic—can pierce this sanctuary.',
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
    doorOffset: 1.8,
    interactRadius: 5.8,
    colliderRadius: 1.5,
    colliderHeight: 3.5,
    residentName: 'Guild Herald Kai',
    residentTitle: 'Notice Clerk',
    greeting: 'Active Island Orders! Clear monster waves on the western valley or challenge the Ancient Forest Colossus on the Emerald Bluff.',
    loreTip: 'Every rookie Hunter receives a 200 Jenny Guild Stipend at the board before stepping outside.',
    actionLabel: 'Claim Rookie Guild Stipend (+200 J)',
    rewardJenny: 200,
  }),

  // ── 2. GUILD & SHOPS RING AROUND PLAZA (r ~ 34..42m) ──────────────────────
  makeBuilding({
    id: 'quartermaster_armory',
    name: 'Quartermaster Gear & Armory',
    district: 'Guild Quarter',
    kind: 'armory_shop',
    archetype: 'smithy_armory',
    lx: 26,
    lz: 12,
    rotationY: yawFacingCenter(26, 12),
    doorOffset: 6.2,
    interactRadius: 8.0,
    colliderRadius: 5.2,
    colliderHeight: 9.5,
    residentName: 'Quartermaster Garen',
    residentTitle: 'Antokiba Armory Purveyor',
    greeting: 'Gear up before venturing past the walls! All goods are sealed as Card Material inside the dome.',
    loreTip: 'Walk through a gatehouse, fly once clear of the dome, or cast Accompany to Gain! your Armor and Potions.',
    actionLabel: 'Browse Armory & Potions (Card Material)',
  }),
  makeBuilding({
    id: 'hunters_guild',
    name: "Antokiba Hunter's Guild Hall",
    district: 'Guild Quarter',
    kind: 'guild_hall',
    archetype: 'guild_hall',
    lx: 32,
    lz: -14,
    rotationY: yawFacingCenter(32, -14),
    doorOffset: 7.4,
    interactRadius: 8.5,
    colliderRadius: 7.2,
    colliderHeight: 15.0,
    residentName: 'Guildmaster Theron',
    residentTitle: 'Sanctuary Commander',
    greeting: 'Good form, Hunter! Your Grimoire holds Gale Flight, I Am Atomic, Igris Wrath, Sword, and Accompany.',
    loreTip: 'Keep your active deck sharp before stepping into monster territory.',
    actionLabel: 'Claim Guild Explorer Grant (+150 J)',
    rewardJenny: 150,
  }),
  makeBuilding({
    id: 'golden_griffin_inn',
    name: 'Golden Griffin Inn & Tavern',
    district: 'Guild Quarter',
    kind: 'inn',
    archetype: 'inn_tavern',
    lx: -30,
    lz: -14,
    rotationY: yawFacingCenter(-30, -14),
    doorOffset: 7.0,
    interactRadius: 8.2,
    colliderRadius: 6.6,
    colliderHeight: 11.0,
    residentName: 'Innkeeper Clara',
    residentTitle: 'Host of the Golden Griffin',
    greeting: 'Step inside by the hearth! Rest up cleanly before heading down the Valley Gorge.',
    loreTip: 'Resting at the Inn restores all HP and grants a persistent +15 Well-Rested Max HP buff!',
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
    lx: -26,
    lz: 16,
    rotationY: yawFacingCenter(-26, 16),
    doorOffset: 6.0,
    interactRadius: 7.8,
    colliderRadius: 5.0,
    colliderHeight: 10.5,
    residentName: 'Alchemist Rosalind',
    residentTitle: 'Sanctuary Elixir Brewer',
    greeting: 'Every potion is distilled into a sealed Card Material card so the Anti-Magic Dome never spoils it.',
    loreTip: 'Press [H] outside combat trouble to drink materialized Crimson Vials or Aether Elixirs!',
    actionLabel: 'Take Sample Healing Vial Card + Open Shop',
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
    doorOffset: 6.8,
    interactRadius: 8.0,
    colliderRadius: 6.2,
    colliderHeight: 11.0,
    residentName: 'Librarian Soren',
    residentTitle: 'Binder Archivist',
    greeting: 'Every item bought inside Antokiba rests safely in Card Material form inside your Binder.',
    loreTip: 'You can inspect your Grimoire Deck anytime with [G] / [B], or Gain! sealed cards once outside the cyan dome.',
    actionLabel: 'Open Card Binder & View Sealed Materials',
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
    doorOffset: 6.4,
    interactRadius: 8.0,
    colliderRadius: 5.8,
    colliderHeight: 9.0,
    residentName: 'Captain Vance',
    residentTitle: 'Blade Instructor',
    greeting: 'Inside the dome your spells rest dormant, so remember your basic swordwork and blocking [RMB]!',
    loreTip: 'A good Knight Iron Brigandine can turn a fatal Colossus slam into a scratch.',
    actionLabel: 'Claim Sparring Stamina Bonus (+25 HP)',
    healAmount: 25,
  }),

  // ── 3. HIGH CITADEL TERRACE (North Upper Cliff y = 19.5m) ─────────────────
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
    doorOffset: 11.5,
    interactRadius: 12.5,
    colliderRadius: 12.5,
    colliderHeight: 29.0,
    residentName: 'High Warden Lyra',
    residentTitle: 'Keeper of the Sanctuary Dome',
    greeting: 'From these towers the crystal ward seals 256 meters of town against nuclear devastation and flying raiders.',
    loreTip: 'Ready to test your Shadow Sovereign powers? Use the Citadel Gate Accompany option to jump right out!',
    actionLabel: 'Claim Warden Blessing (+100 J) & Check Accompany Gate',
    rewardJenny: 100,
  }),

  // ── 4. MARKET STREET INTERACTIVE STALLS & SHOPS (SE & SW Bazaar) ──────────
  makeBuilding({
    id: 'market_stall_fruits',
    name: 'Sunberry Produce Stall',
    district: 'Market Street',
    kind: 'market_stall',
    archetype: 'market_0',
    lx: 16,
    lz: 38,
    rotationY: -1.1,
    doorOffset: 2.2,
    interactRadius: 5.6,
    colliderRadius: 2.4,
    colliderHeight: 4.0,
    residentName: 'Grocer Hanna',
    residentTitle: 'Market Vendor',
    greeting: 'Fresh island sunberries and travelers rations—or grab bottled potions from my Quartermaster stall!',
    loreTip: 'Notice how busy Market Street gets under the festival banners!',
    actionLabel: 'Open Town Shop & Grab Sample Fruit (+15 HP)',
    healAmount: 15,
  }),
  makeBuilding({
    id: 'market_stall_armor',
    name: 'Gilded Shield Stall',
    district: 'Market Street',
    kind: 'armory_shop',
    archetype: 'market_1',
    lx: 20,
    lz: 48,
    rotationY: -1.35,
    doorOffset: 2.2,
    interactRadius: 5.6,
    colliderRadius: 2.4,
    colliderHeight: 4.0,
    residentName: 'Peddler Brom',
    residentTitle: 'Armor Merchant',
    greeting: 'Looking for Shadow-Weave or Traveler Leather? Check the Quartermaster stock right here!',
    loreTip: 'Equip your materialized Armor right after casting Gain! outside.',
    actionLabel: 'Browse Armory Catalog (Card Material)',
  }),
  makeBuilding({
    id: 'market_stall_potions',
    name: 'Emerald Vial Market Booth',
    district: 'Market Street',
    kind: 'potion_shop',
    archetype: 'market_2',
    lx: -16,
    lz: 40,
    rotationY: 1.15,
    doorOffset: 2.2,
    interactRadius: 5.6,
    colliderRadius: 2.4,
    colliderHeight: 4.0,
    residentName: 'Herbalist Lilia',
    residentTitle: 'Field Apothecary',
    greeting: 'Every Greater Aether Elixir restores +100 HP outside the walls!',
    loreTip: 'Carry at least two sealed vials before hunting the Colossus.',
    actionLabel: 'Browse Elixirs & Potions Shop',
  }),
  makeBuilding({
    id: 'market_stall_trinkets',
    name: 'Compass & Card Booth',
    district: 'Market Street',
    kind: 'market_stall',
    archetype: 'market_0',
    lx: -19,
    lz: 50,
    rotationY: 1.35,
    doorOffset: 2.2,
    interactRadius: 5.6,
    colliderRadius: 2.4,
    colliderHeight: 4.0,
    residentName: 'Mapmaker Theo',
    residentTitle: 'Cartographer',
    greeting: 'Check your minimap or press [M] to plot Accompany landings beyond Antokiba!',
    loreTip: 'Monsters never chase you inside the cyan circle on the minimap.',
    actionLabel: 'Inspect Map Tips & Browse Shop',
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
    doorOffset: 6.2,
    interactRadius: 7.8,
    colliderRadius: 5.2,
    colliderHeight: 9.5,
    residentName: 'Master Smith Valkor',
    residentTitle: 'Steel Forgemaster',
    greeting: 'Hear the anvil sing! Forged Antokiba steel plate adds +55 Max HP once gained outside.',
    loreTip: 'Buy directly into Card Material here and keep hunting until you can afford Shadow-Weave Mantle.',
    actionLabel: 'Open Forge Armory Shop',
  }),
  makeBuilding({
    id: 'soras_bakery',
    name: "Sora's Hearth Bakery",
    district: 'Market Street',
    kind: 'bakery',
    archetype: 'townhouse',
    lx: 44,
    lz: 42,
    rotationY: yawFacingCenter(44, 42),
    doorOffset: 5.5,
    interactRadius: 7.5,
    colliderRadius: 4.5,
    colliderHeight: 9.5,
    residentName: 'Baker Sora',
    residentTitle: 'Town Baker',
    greeting: 'Fresh honey loaves straight from the stone oven! Take one for the road, young hunter.',
    loreTip: 'Even strong spellcasters need hot bread after clearing a wave outside town.',
    actionLabel: 'Eat Warm Honey Loaf (+25 HP)',
    healAmount: 25,
  }),
];

// ── 5. OUTER RESIDENTIAL RING — 19 NAMED INTERACTIVE HOMES & MANORS ──────────
const RESIDENTIAL_SPECS: Array<{
  id: string;
  name: string;
  lx: number;
  lz: number;
  archetype: 'cottage' | 'townhouse' | 'bakery' | 'inn_tavern' | 'apothecary';
  residentName: string;
  residentTitle: string;
  greeting: string;
  loreTip: string;
  rewardJenny?: number;
  healAmount?: number;
}> = [
  {
    id: 'res_eastgate_tavern',
    name: 'Eastgate Hearth Tavern',
    lx: 78,
    lz: 18,
    archetype: 'townhouse',
    residentName: 'Barkeep Doran',
    residentTitle: 'East Gate Host',
    greeting: 'Travelers entering from the eastern wilds stop here first to catch their breath.',
    loreTip: 'Try using Gale Flight once you step beyond the eastern gatehouse!',
    healAmount: 20,
  },
  {
    id: 'res_millers_cottage',
    name: "Miller's Timber Cottage",
    lx: 76,
    lz: -18,
    archetype: 'cottage',
    residentName: 'Miller Rolf',
    residentTitle: 'Grain Miller',
    greeting: 'Our stone walls keep every Shadow Slime far away from the wheat bins.',
    loreTip: 'The Sanctuary Dome deflects stray fireballs and prevents flight magic inside town.',
    rewardJenny: 35,
  },
  {
    id: 'res_weavers_loft',
    name: "Elena's Weaver Loft",
    lx: 68,
    lz: -42,
    archetype: 'townhouse',
    residentName: 'Tailor Elena',
    residentTitle: 'Cloak Seamstress',
    greeting: 'I mend hunter coats and heraldic banners for the Square.',
    loreTip: 'Have you seen the crimson Guild banners fluttering on Guild Hall?',
    rewardJenny: 30,
  },
  {
    id: 'res_sakura_manor',
    name: 'Cherry Blossom Villa',
    lx: 52,
    lz: 66,
    archetype: 'townhouse',
    residentName: 'Lady Aoi',
    residentTitle: 'Town Patron',
    greeting: 'Spring sakura petals never wither beneath the sanctuary ward.',
    loreTip: 'I found a stray silver coin on the steps—take it toward your next armor!',
    rewardJenny: 60,
  },
  {
    id: 'res_lantern_wright',
    name: 'Lanternwright Workshop',
    lx: 22,
    lz: 76,
    archetype: 'cottage',
    residentName: 'Artisan Kenji',
    residentTitle: 'Lantern Maker',
    greeting: 'Every warm amber streetlamp in Antokiba runs on bound light shards.',
    loreTip: 'Walk toward the South Gatehouse when you are ready to test your spells.',
    rewardJenny: 25,
  },
  {
    id: 'res_southgate_post',
    name: 'Southgate Travelers Rest',
    lx: -22,
    lz: 76,
    archetype: 'townhouse',
    residentName: 'Quarterguard Tomas',
    residentTitle: 'Gate Warden',
    greeting: 'Just past that arch lies open Greed Island wilderness and monster patrol ground.',
    loreTip: 'Once you step past the blue barrier outside the gate, click Gain! on your sealed cards.',
    healAmount: 20,
  },
  {
    id: 'res_herb_garden_home',
    name: 'Sunleaf Herbal Cottage',
    lx: -50,
    lz: 64,
    archetype: 'cottage',
    residentName: 'Gardener Mei',
    residentTitle: 'Herb Grower',
    greeting: 'I supply Alchemist Rosalind with petals from our sheltered courtyard.',
    loreTip: 'Take some steeped chamomile tea before you depart!',
    healAmount: 25,
  },
  {
    id: 'res_scholars_manor',
    name: "Elder Hiro's Study",
    lx: -72,
    lz: 40,
    archetype: 'townhouse',
    residentName: 'Elder Hiro',
    residentTitle: 'Island Historian',
    greeting: 'Antokiba was the very first safe city founded when cards became bound to spells.',
    loreTip: 'If you die fighting the Colossus, your soul returns cleanly back to Antokiba Square.',
    rewardJenny: 50,
  },
  {
    id: 'res_westgate_cottage',
    name: 'Westbridge Lookout House',
    lx: -78,
    lz: 16,
    archetype: 'cottage',
    residentName: 'Scout Ren',
    residentTitle: 'Valley Ranger',
    greeting: 'Careful going west! Beyond the emerald bluff sits the winding river and the Colossus.',
    loreTip: 'Wait until Igris Wrath or I Am Atomic cooldown is ready outside the dome before engaging.',
    rewardJenny: 40,
  },
  {
    id: 'res_coopers_home',
    name: "Cooper's Barrel House",
    lx: -78,
    lz: -18,
    archetype: 'cottage',
    residentName: 'Cooper Bram',
    residentTitle: 'Barrel Wright',
    greeting: 'I craft sturdy oak kegs for Market Street and the Golden Griffin Inn!',
    loreTip: 'Need spare Jenny? Clear monster waves outside town to earn combat rewards.',
    rewardJenny: 30,
  },
  {
    id: 'res_carpenters_hall',
    name: 'Timberwright Lodge',
    lx: -68,
    lz: -42,
    archetype: 'townhouse',
    residentName: 'Carpenter Oren',
    residentTitle: 'Master Builder',
    greeting: 'Every timber beam and gabled roof in Antokiba is fitted by hand without a nail out of place.',
    loreTip: 'Stop by High Sanctum Citadel at the north stairs for a commanding view of the city.',
    rewardJenny: 35,
  },
  {
    id: 'res_cobalt_house',
    name: 'Northcliff Bell House',
    lx: -50,
    lz: -66,
    archetype: 'townhouse',
    residentName: 'Bellkeeper Nora',
    residentTitle: 'Tower Chime Keeper',
    greeting: 'When the High Citadel bells ring, every hunter knows a wave was defeated.',
    loreTip: 'Hear the cascading waterfalls right beside the northern grand stairs!',
    healAmount: 15,
  },
  {
    id: 'res_cascade_cottage',
    name: 'Cascade Mist Cottage',
    lx: 50,
    lz: -66,
    archetype: 'cottage',
    residentName: 'Fisher Haru',
    residentTitle: 'River Angler',
    greeting: 'Cool mist blows right off the northern waterfall into my porch flowers.',
    loreTip: 'Fresh spring water is great for your nerves—have a sip!',
    healAmount: 20,
  },
  {
    id: 'res_crimson_corner',
    name: 'Crimson Banner House',
    lx: 54,
    lz: -22,
    archetype: 'cottage',
    residentName: 'Apprentice Yui',
    residentTitle: 'Rookie Hunter',
    greeting: 'I just arrived in Antokiba yesterday and already bought my first Leather Vest card!',
    loreTip: 'Do not forget: walk out of the cyan dome to turn your sealed card into real armor!',
    rewardJenny: 25,
  },
  {
    id: 'res_sunlit_dormer',
    name: 'Sunlit Dormer Townhouse',
    lx: 54,
    lz: 0,
    archetype: 'townhouse',
    residentName: 'Merchant Pip',
    residentTitle: 'Guild Trader',
    greeting: 'Trade volumes across Antokiba doubled once the dome stabilized!',
    loreTip: 'Your Jenny purse persists locally whenever you return to town.',
    rewardJenny: 45,
  },
  {
    id: 'res_west_atelier',
    name: 'Azure Roof Atelier',
    lx: -52,
    lz: 0,
    archetype: 'townhouse',
    residentName: 'Painter Kiri',
    residentTitle: 'Mural Artist',
    greeting: 'Look at those slate-blue shingles in the afternoon sun—pure painted magic!',
    loreTip: 'Try climbing the north stairs behind the Founder Monument.',
    rewardJenny: 30,
  },
  {
    id: 'res_north_bazar_home',
    name: 'Gable Corner House',
    lx: -52,
    lz: -24,
    archetype: 'cottage',
    residentName: 'Scribe Fin',
    residentTitle: 'Card Cataloger',
    greeting: 'Only the five essential techniques remain in rookie Grimoires today.',
    loreTip: 'Focused decks mean faster switching in real combat!',
    rewardJenny: 30,
  },
  {
    id: 'res_southern_villa',
    name: 'Promenade Villa',
    lx: 48,
    lz: 64,
    archetype: 'cottage',
    residentName: 'Steward Hal',
    residentTitle: 'City Steward',
    greeting: 'Welcome home, Hunter! Antokiba has plenty of shops, inns, and friendly neighbors.',
    loreTip: 'Every home door around the promenade will greet you cleanly if you press [E].',
    healAmount: 15,
  },
];

for (const r of RESIDENTIAL_SPECS) {
  const arch: CityBuildingArchetype =
    r.archetype === 'bakery' ? 'townhouse' : r.archetype;
  const rotY = yawFacingCenter(r.lx, r.lz);
  CACHED_BUILDINGS.push(
    makeBuilding({
      id: r.id,
      name: r.name,
      district: 'Residential Ring',
      kind: r.archetype === 'bakery' ? 'bakery' : 'residence',
      archetype: arch,
      lx: r.lx,
      lz: r.lz,
      rotationY: rotY,
      doorOffset: arch === 'townhouse' ? 5.2 : 4.5,
      interactRadius: 7.4,
      colliderRadius: arch === 'townhouse' ? 4.4 : 4.0,
      colliderHeight: 9.5,
      residentName: r.residentName,
      residentTitle: r.residentTitle,
      greeting: r.greeting,
      loreTip: r.loreTip,
      actionLabel: r.rewardJenny
        ? `Accept Neighbor Gift (+${r.rewardJenny} J)`
        : `Enjoy Hospitality (+${r.healAmount ?? 15} HP)`,
      rewardJenny: r.rewardJenny,
      healAmount: r.healAmount,
    })
  );
}

export function getSafeCityBuildings(): ReadonlyArray<InteractiveBuildingSpec> {
  return CACHED_BUILDINGS;
}

/**
 * Finds the nearest interactive building/stall inside Antokiba Haven within its interact radius.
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

/** Decorative fortress perimeter, gatehouses, festival buntings, streetlamps, banners, and park trees. */
function buildDecorativeProps(): DecorativeCityProp[] {
  const cx = SAFE_CITY_CENTER.x;
  const cz = SAFE_CITY_CENTER.z;
  const y = SAFE_CITY_ELEVATION;
  const props: DecorativeCityProp[] = [];
  const wallR = 104;

  // 4 Monumental Cardinal Gatehouses (open walkways in center!)
  props.push({ kind: 'gatehouse', position: [cx, y, cz + wallR], rotationY: 0, scale: 1.05 });
  props.push({ kind: 'gatehouse', position: [cx, y, cz - wallR], rotationY: Math.PI, scale: 1.05 });
  props.push({ kind: 'gatehouse', position: [cx + wallR, y, cz], rotationY: Math.PI / 2, scale: 1.05 });
  props.push({ kind: 'gatehouse', position: [cx - wallR, y, cz], rotationY: -Math.PI / 2, scale: 1.05 });

  // Outer Stone Perimeter Walls + 12 Watchtowers around 4 quadrants
  const gateArcGap = 0.14;
  for (let q = 0; q < 4; q++) {
    const a0 = q * (Math.PI / 2) + gateArcGap;
    const a1 = (q + 1) * (Math.PI / 2) - gateArcGap;
    const wallCount = 7;
    for (let i = 0; i < wallCount; i++) {
      const a = a0 + ((i + 0.5) / wallCount) * (a1 - a0);
      const wx = cx + Math.cos(a) * wallR;
      const wz = cz + Math.sin(a) * wallR;
      props.push({
        kind: 'wall',
        position: [wx, y, wz],
        rotationY: Math.atan2(-Math.cos(a), -Math.sin(a)),
        scale: 1.0,
        colliderRadius: 3.4,
        colliderHeight: 8.5,
      });
    }
    // 2 intermediate watchtowers per quadrant (8 corner-arc watchtowers)
    for (const frac of [0.3, 0.7]) {
      const ta = a0 + frac * (a1 - a0);
      props.push({
        kind: 'watchtower',
        position: [cx + Math.cos(ta) * (wallR - 2.0), y, cz + Math.sin(ta) * (wallR - 2.0)],
        rotationY: Math.atan2(-Math.cos(ta), -Math.sin(ta)),
        scale: 1.0,
        colliderRadius: 3.4,
        colliderHeight: 16.0,
      });
    }
  }

  // Plaza Crimson & Cobalt Heraldic Banners + Glowing Street Lamps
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

  // Lamps lining South Boulevard & Outer Ring Road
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

  // Overhead Festival Buntings spanning Market Street & Main South Avenue
  props.push({ kind: 'bunting', position: [cx, y + 6.8, cz + 42], rotationY: 0, scale: 1.1 });
  props.push({ kind: 'bunting', position: [cx, y + 6.8, cz + 56], rotationY: 0, scale: 1.1 });
  props.push({ kind: 'bunting', position: [cx + 22, y + 6.4, cz + 26], rotationY: 0.72, scale: 1.0 });
  props.push({ kind: 'bunting', position: [cx - 22, y + 6.4, cz + 26], rotationY: -0.72, scale: 1.0 });

  // Sakura Cherry Blossom & Sunlit Oak City Park Trees inside districts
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

/** 26 Lively Named NPCs across Square, Market, Guild, Citadel & Residential Streets. */
const CACHED_CITY_NPCS: SafeCityNpcSpec[] = [
  // Primary Shopkeepers & Guild Officers (stationary/looking near their shops)
  {
    id: 'npc-shopkeeper',
    name: 'Quartermaster Garen',
    title: 'Armory & Gear Purveyor',
    role: 'shopkeeper',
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
    homeX: SAFE_CITY_CENTER.x + 25.5,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z - 11.5,
    yaw: -1.15,
    patrolRadius: 0.8,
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
    homeX: SAFE_CITY_CENTER.x - 4.5,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 3.0,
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
  // Gatehouse & Staircase Sanctuary Guards with Spears
  {
    id: 'npc-guard-s1',
    name: 'Sanctuary Guard',
    title: 'South Gate',
    role: 'guard',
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
  // Bustling Townspeople, Vendors, Elders & Strolling Newbie Hunters
  {
    id: 'npc-cit-1',
    name: 'Grocer Hanna',
    title: 'Market Street',
    role: 'shopkeeper',
    homeX: SAFE_CITY_CENTER.x + 14.5,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 37.5,
    yaw: -1.1,
    patrolRadius: 1.3,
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
    homeX: SAFE_CITY_CENTER.x + 17.5,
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
    homeX: SAFE_CITY_CENTER.x - 14.0,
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
    homeX: SAFE_CITY_CENTER.x + 38,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 39,
    yaw: -0.9,
    patrolRadius: 1.8,
    patrolSpeed: 0.65,
    shirtColor: '#e11d48',
    hairColor: '#713f12',
    linkedBuildingId: 'soras_bakery',
  },
  {
    id: 'npc-cit-6',
    name: 'Hunter Leo',
    title: 'Promenade Walker',
    role: 'citizen',
    homeX: SAFE_CITY_CENTER.x - 6,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 18,
    yaw: 0.2,
    patrolRadius: 7.5,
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
    homeX: SAFE_CITY_CENTER.x + 7,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 6,
    yaw: -0.4,
    patrolRadius: 6.2,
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
    homeX: SAFE_CITY_CENTER.x + 46,
    homeY: SAFE_CITY_ELEVATION,
    homeZ: SAFE_CITY_CENTER.z + 58,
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
 * Resolves solid collisions against all Antokiba Haven interactive buildings, stalls,
 * monument, fortress walls, watchtowers, and trees (while leaving gatehouse arches passable!).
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

  const pushCylinder = (
    cx: number,
    baseY: number,
    cz: number,
    colRadius: number,
    colHeight: number
  ) => {
    if (pos.y > baseY + colHeight) return;
    const dx = pos.x - cx;
    const dz = pos.z - cz;
    const minDist = colRadius + actorRadius;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-4 ? dx / dist : 1;
      const nz = dist > 1e-4 ? dz / dist : 0;
      pos.x = cx + nx * minDist;
      pos.z = cz + nz * minDist;
      if (vel) {
        const vn = vel.x * nx + vel.z * nz;
        if (vn < 0) {
          vel.x -= vn * nx;
          vel.z -= vn * nz;
        }
      }
      hit = true;
    }
  };

  for (let i = 0; i < CACHED_BUILDINGS.length; i++) {
    const b = CACHED_BUILDINGS[i];
    pushCylinder(b.position[0], b.position[1], b.position[2], b.colliderRadius, b.colliderHeight);
  }

  for (let i = 0; i < CACHED_DECORATIVE_PROPS.length; i++) {
    const p = CACHED_DECORATIVE_PROPS[i];
    if (!p.colliderRadius) continue;
    pushCylinder(p.position[0], p.position[1], p.position[2], p.colliderRadius, p.colliderHeight ?? 8);
  }

  return hit;
}
