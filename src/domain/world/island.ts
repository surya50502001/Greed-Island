export type BiomeId = 'meadow' | 'ruins' | 'volcanic' | 'forest' | 'coastal';

export interface LandmarkInfo {
  id: string;
  name: string;
  biome: BiomeId;
  subtitle: string;
  x: number;
  z: number;
  radius: number;
}

/** 2.5x expanded Greed Island radius (meters). */
export const ISLAND_RADIUS = 340;
export const WATER_LEVEL = -1.6;
export const INVISIBILITY_DURATION = 8.0;

export const LANDMARKS: LandmarkInfo[] = [
  {
    id: 'starting_plaza',
    name: 'Starting Plaza',
    biome: 'meadow',
    subtitle: 'Walled Town Hub & Sunlit Meadow',
    x: 0,
    z: 0,
    radius: 22,
  },
  {
    id: 'ancient_ruins',
    name: 'Ancient Ruins',
    biome: 'ruins',
    subtitle: 'Ancient Ruin Valley',
    x: -145,
    z: -115,
    radius: 26,
  },
  {
    id: 'crystal_peak',
    name: 'Crystal Peak',
    biome: 'volcanic',
    subtitle: 'Volcanic Crags & Crystal Ridge',
    x: 155,
    z: -135,
    radius: 32,
  },
  {
    id: 'forest_shrine',
    name: 'Forest Shrine',
    biome: 'forest',
    subtitle: 'Emerald Grove Sanctuary',
    x: 10,
    z: 175,
    radius: 24,
  },
  {
    id: 'emerald_cliffs',
    name: 'Emerald Cliffs',
    biome: 'coastal',
    subtitle: 'Western Coastal Cliffs',
    x: -165,
    z: 125,
    radius: 22,
  },
  {
    id: 'sunspire_harbor',
    name: 'Sunspire Harbor',
    biome: 'coastal',
    subtitle: 'Eastern Coastal Overlook',
    x: 175,
    z: 115,
    radius: 22,
  },
];
