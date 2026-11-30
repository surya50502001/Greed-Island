export type BiomeId = 'meadow' | 'ruins' | 'volcanic' | 'forest' | 'coastal';
export type LandmarkKind = 'town' | 'arena' | 'landmark';

export interface LandmarkInfo {
  id: string;
  name: string;
  kind?: LandmarkKind;
  biome: BiomeId;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
}

/** Expanded Greed Island continent radius (meters; ~1.92 km playable landmass + outer horizon mountains). */
export const ISLAND_RADIUS = 960;
export const WATER_LEVEL = -1.6;
export const INVISIBILITY_DURATION = 8.0;

/** Lore continent scale ratio so map UI expresses epic 100-mile distances cleanly. */
export const WORLD_METERS_TO_LORE_MILES = 0.058;

export const LANDMARKS: LandmarkInfo[] = [
  {
    id: 'starting_plaza',
    name: 'Antokiba (Hometown)',
    kind: 'town',
    biome: 'meadow',
    subtitle: 'Walled Greed Island Hometown & Market Square',
    x: 0,
    z: 0,
    radius: 48,
  },
  {
    id: 'masadora_city',
    name: 'Masadora',
    kind: 'town',
    biome: 'meadow',
    subtitle: 'Spell Card Bazaar & Western Plains City',
    x: -320,
    z: 260,
    radius: 46,
  },
  {
    id: 'soufrabi_port',
    name: 'Soufrabi Port',
    kind: 'town',
    biome: 'coastal',
    subtitle: 'Eastern Harbor Town & Seaside Lighthouse',
    x: 520,
    z: 310,
    radius: 44,
  },
  {
    id: 'limeiro_castle',
    name: 'Limeiro Fortress',
    kind: 'town',
    biome: 'ruins',
    subtitle: 'Northern Stone Citadel & Garrison Town',
    x: -480,
    z: -340,
    radius: 44,
  },
  {
    id: 'crystal_peak',
    name: 'Crystal Peak',
    kind: 'landmark',
    biome: 'volcanic',
    subtitle: 'Alpine Volcanic Spire & Crystal Ridge',
    x: 490,
    z: -390,
    radius: 48,
  },
  {
    id: 'forest_shrine',
    name: 'Aiai Forest Shrine',
    kind: 'landmark',
    biome: 'forest',
    subtitle: 'Deep Emerald Grove Sanctuary',
    x: 35,
    z: 510,
    radius: 38,
  },
  {
    id: 'ancient_ruins',
    name: 'Rubicuta Ruins',
    kind: 'landmark',
    biome: 'ruins',
    subtitle: 'Ancient Temple Valley & Aqueducts',
    x: -220,
    z: -490,
    radius: 40,
  },
  {
    id: 'emerald_cliffs',
    name: 'Emerald Cliffs',
    kind: 'town',
    biome: 'coastal',
    subtitle: 'Western Sea Cliffs & Coastal Watchtown',
    x: -560,
    z: 120,
    radius: 34,
  },
  {
    id: 'sunspire_harbor',
    name: 'Dorias Village',
    kind: 'town',
    biome: 'meadow',
    subtitle: 'Eastern Crossroads Town & Orchard',
    x: 410,
    z: 40,
    radius: 36,
  },
  {
    id: 'grand_colosseum',
    name: 'Grand Duel Colosseum',
    kind: 'arena',
    biome: 'meadow',
    subtitle: 'Sunken Stone Amphitheater & PvP Duel Bowl',
    x: 175,
    z: -140,
    radius: 44,
  },
  {
    id: 'crimson_crucible',
    name: 'Crimson Crucible Arena',
    kind: 'arena',
    biome: 'volcanic',
    subtitle: 'Volcanic Basalt Boss Ring & Crystal Spires',
    x: 320,
    z: -280,
    radius: 38,
  },
  {
    id: 'sunken_trial_arena',
    name: 'Sunken Ruins Arena',
    kind: 'arena',
    biome: 'ruins',
    subtitle: 'Ancient Mossy Colonnade Battleground',
    x: -290,
    z: -290,
    radius: 38,
  },
];
