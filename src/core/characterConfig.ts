/**
 * characterConfig.ts
 * Persistent modular character configuration (name, base rig, bone-attached
 * .glb parts, and dynamic material tint colors).
 */

export type BaseModelId = 'anime_hero' | 'adventurer_human';
export type HairStyleId = 'default' | 'wizard_hat' | 'spiky_mage' | 'hood';
export type OutfitStyleId = 'default' | 'arcane_coat' | 'wanderer_tunic';
export type BootsStyleId = 'default' | 'leather_boots' | 'arcane_greaves';
export type StaffStyleId = 'none' | 'wooden_staff' | 'crystal_staff';

export interface CharacterColorConfig {
  eyes: string;
  lips: string;
  hair: string;
  clothing: string;
  staffOrb: string;
}

export interface CharacterAppearanceConfig {
  playerName: string;
  baseModelId: BaseModelId;
  hairId: HairStyleId;
  outfitId: OutfitStyleId;
  bootsId: BootsStyleId;
  staffId: StaffStyleId;
  colors: CharacterColorConfig;
}

export const DEFAULT_CHARACTER_CONFIG: CharacterAppearanceConfig = {
  playerName: 'Hunter',
  baseModelId: 'anime_hero',
  hairId: 'default',
  outfitId: 'default',
  bootsId: 'default',
  staffId: 'crystal_staff',
  colors: {
    eyes: '#38bdf8',
    lips: '#d98a7e',
    hair: '#1e293b',
    clothing: '#312e81',
    staffOrb: '#fbbf24',
  },
};

export const BASE_MODEL_URLS: Record<BaseModelId, string> = {
  anime_hero: '/models/anime_hero.glb',
  adventurer_human: '/models/adventurer_human.glb',
};

export interface CosmeticOption<T extends string> {
  id: T;
  label: string;
  modelUrl?: string;
}

export const HAIR_OPTIONS: CosmeticOption<HairStyleId>[] = [
  { id: 'default', label: 'Base Hair' },
  { id: 'wizard_hat', label: 'Arcane Crest', modelUrl: '/models/landmarks/Crystal4.glb' },
  { id: 'spiky_mage', label: 'Arcane Crown', modelUrl: '/models/landmarks/Crystal1.glb' },
];

export const OUTFIT_OPTIONS: CosmeticOption<OutfitStyleId>[] = [
  { id: 'default', label: 'Hunter Coat' },
  { id: 'arcane_coat', label: 'Arcane Mantle' },
  { id: 'wanderer_tunic', label: 'Meadow Tunic' },
];

export const BOOTS_OPTIONS: CosmeticOption<BootsStyleId>[] = [
  { id: 'default', label: 'Traveler Boots' },
  { id: 'leather_boots', label: 'Ranger Boots' },
  { id: 'arcane_greaves', label: 'Arcane Greaves' },
];

export const STAFF_OPTIONS: CosmeticOption<StaffStyleId>[] = [
  { id: 'crystal_staff', label: 'Arcane Spire Focus', modelUrl: '/models/landmarks/Crystal2.glb' },
  { id: 'wooden_staff', label: 'Runic Wood Focus', modelUrl: '/models/nature/WoodLog_Moss.glb' },
  { id: 'none', label: 'Unarmed / Sword Only' },
];

const STORAGE_KEY = 'greed_island_character_v1';

export function loadCharacterConfig(): CharacterAppearanceConfig {
  if (typeof window === 'undefined') return DEFAULT_CHARACTER_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CHARACTER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<CharacterAppearanceConfig>;
    return {
      ...DEFAULT_CHARACTER_CONFIG,
      ...parsed,
      playerName: (parsed.playerName ?? DEFAULT_CHARACTER_CONFIG.playerName).trim() || 'Hunter',
      colors: {
        ...DEFAULT_CHARACTER_CONFIG.colors,
        ...(parsed.colors ?? {}),
      },
    };
  } catch {
    return DEFAULT_CHARACTER_CONFIG;
  }
}

export function saveCharacterConfig(config: CharacterAppearanceConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}
