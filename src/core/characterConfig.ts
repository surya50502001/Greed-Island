/**
 * characterConfig.ts
 * Persistent character appearance configuration for Greed Island.
 * Defaults to the authored VRM Anime Hunter (`/models/hunter.glb`) with
 * options to switch between authored `.glb` models and apply subtle color tints.
 */

export type BaseModelId = 'vroid_hunter' | 'human_mixamo' | 'adventurer_armored' | 'adventurer_human';
export type HairStyleId = 'default';
export type OutfitStyleId = 'default' | 'arcane_coat' | 'wanderer_tunic';
export type BootsStyleId = 'default' | 'leather_boots' | 'arcane_greaves';
export type StaffStyleId = 'none';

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
  baseModelId: 'vroid_hunter',
  hairId: 'default',
  outfitId: 'default',
  bootsId: 'default',
  staffId: 'none',
  colors: {
    eyes: '#ffffff',
    lips: '#ffffff',
    hair: '#ffffff',
    clothing: '#ffffff',
    staffOrb: '#fbbf24',
  },
};

export const BASE_MODEL_URLS: Record<BaseModelId, string> = {
  vroid_hunter: '/models/hunter.glb',
  human_mixamo: '/models/human.glb',
  adventurer_armored: '/models/adventurer.glb',
  adventurer_human: '/models/adventurer_human.glb',
};

export const BASE_MODEL_OPTIONS: Array<{ id: BaseModelId; label: string }> = [
  { id: 'vroid_hunter', label: 'Anime Hunter (VRM)' },
  { id: 'human_mixamo', label: 'Mixamo Human Hunter' },
  { id: 'adventurer_armored', label: 'Armored Hunter' },
  { id: 'adventurer_human', label: 'Stylized Adventurer' },
];

export interface CosmeticOption<T extends string> {
  id: T;
  label: string;
  modelUrl?: string;
}

export const HAIR_OPTIONS: CosmeticOption<HairStyleId>[] = [
  { id: 'default', label: 'Original Hair' },
];

export const OUTFIT_OPTIONS: CosmeticOption<OutfitStyleId>[] = [
  { id: 'default', label: 'Original Outfit' },
  { id: 'arcane_coat', label: 'Shaded Coat' },
  { id: 'wanderer_tunic', label: 'Bright Tunic' },
];

export const BOOTS_OPTIONS: CosmeticOption<BootsStyleId>[] = [
  { id: 'default', label: 'Original Boots' },
  { id: 'leather_boots', label: 'Leather Boots' },
  { id: 'arcane_greaves', label: 'Arcane Greaves' },
];

export const STAFF_OPTIONS: CosmeticOption<StaffStyleId>[] = [
  { id: 'none', label: 'Sword Only' },
];

const VALID_BASE_IDS = new Set<string>(Object.keys(BASE_MODEL_URLS));
const VALID_OUTFIT_IDS = new Set<string>(OUTFIT_OPTIONS.map((o) => o.id));
const VALID_BOOTS_IDS = new Set<string>(BOOTS_OPTIONS.map((o) => o.id));

const STORAGE_KEY = 'greed_island_character_v1';

export function loadCharacterConfig(): CharacterAppearanceConfig {
  if (typeof window === 'undefined') return DEFAULT_CHARACTER_CONFIG;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CHARACTER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<CharacterAppearanceConfig> & {
      baseModelId?: string;
      outfitId?: string;
      bootsId?: string;
    };

    const baseModelId: BaseModelId =
      parsed.baseModelId && VALID_BASE_IDS.has(parsed.baseModelId)
        ? (parsed.baseModelId as BaseModelId)
        : DEFAULT_CHARACTER_CONFIG.baseModelId;

    const outfitId: OutfitStyleId =
      parsed.outfitId && VALID_OUTFIT_IDS.has(parsed.outfitId)
        ? (parsed.outfitId as OutfitStyleId)
        : DEFAULT_CHARACTER_CONFIG.outfitId;

    const bootsId: BootsStyleId =
      parsed.bootsId && VALID_BOOTS_IDS.has(parsed.bootsId)
        ? (parsed.bootsId as BootsStyleId)
        : DEFAULT_CHARACTER_CONFIG.bootsId;

    return {
      ...DEFAULT_CHARACTER_CONFIG,
      playerName: (parsed.playerName ?? DEFAULT_CHARACTER_CONFIG.playerName).trim() || 'Hunter',
      baseModelId,
      hairId: 'default',
      outfitId,
      bootsId,
      staffId: 'none',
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
