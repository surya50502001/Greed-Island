/**
 * cards.ts — Master Card Catalog for Greed Island
 * Defines the core active combat/movement/travel cards
 * (Sword, Gale Flight, Accompany, I Am Atomic, Igris Wrath),
 * with Level 1–10 stat scaling and cooldown resource model.
 *
 * Companion to GDD.md §2.5. Does NOT replace src/domain/cards/ — that
 * domain layer keeps the existing CardInventory / ActiveCardLoadout logic
 * intact for Raid, SpellTravel, and existing tests.
 */

// ─── Enums & Primitive Types ─────────────────────────────────────────────────

export type CardCategory = 'Vanguard' | 'Strider' | 'Bastion' | 'Trickster';
export type MasterCardRarity = 'Common' | 'Rare' | 'Epic' | 'Mythic';

/**
 * Copies required at each level step (index 0 = Lv.1→2, index 8 = Lv.9→10).
 * Length must always be 9.
 */
export type LevelCopyCosts = [
  number, // Lv 1 → 2
  number, // Lv 2 → 3
  number, // Lv 3 → 4
  number, // Lv 4 → 5
  number, // Lv 5 → 6
  number, // Lv 6 → 7
  number, // Lv 7 → 8
  number, // Lv 8 → 9
  number, // Lv 9 → 10
];

// ─── Master Card Definition ───────────────────────────────────────────────────

export interface MasterCardDefinition {
  /** Unique snake_case card ID. */
  id: string;
  name: string;
  category: CardCategory;
  rarity: MasterCardRarity;
  typeLabel: string;
  description: string;
  accentColor: string;
  glowColor: string;

  /** Base power / effect magnitude at Level 1. */
  basePower: number;
  /** Additional power added per level beyond 1 (linear). */
  powerPerLevel: number;

  /** Base cooldown in seconds at Level 1 (0 for charge-based cards). */
  baseCooldown: number;
  /** Seconds removed from cooldown per level (can't go below minCooldown). */
  cooldownReductionPerLevel: number;
  /** Floor for cooldown scaling. */
  minCooldown: number;

  /**
   * Duplicate copies required to advance from each level step.
   * copiesRequired[0] = copies to go from Lv.1 → Lv.2, etc.
   */
  copiesRequired: LevelCopyCosts;

  /**
   * Charges granted per duplicate copy fused (only for charge-based cards).
   * null → cooldown-only card; uses baseCooldown instead.
   */
  chargesPerCopy: 5 | null;

  /** Starting charges when a card is first obtained (chargesPerCopy cards get 5, rest null). */
  initialCharges: 5 | null;
}

// ─── Scaling Helpers ──────────────────────────────────────────────────────────

export const MAX_CARD_LEVEL = 10;

export function getCardPowerAtLevel(card: MasterCardDefinition, level: number): number {
  const clamped = Math.max(1, Math.min(MAX_CARD_LEVEL, level));
  return Math.round((card.basePower + card.powerPerLevel * (clamped - 1)) * 10) / 10;
}

export function getCardCooldownAtLevel(card: MasterCardDefinition, level: number): number {
  if (card.chargesPerCopy !== null) return 0; // charge-based, no cooldown
  const clamped = Math.max(1, Math.min(MAX_CARD_LEVEL, level));
  return Math.max(
    card.minCooldown,
    card.baseCooldown - card.cooldownReductionPerLevel * (clamped - 1)
  );
}

/**
 * Returns duplicate copies required to advance from currentLevel → currentLevel + 1,
 * or null if already at max level.
 */
export function getCopiesRequiredForNextLevel(
  card: MasterCardDefinition,
  currentLevel: number
): number | null {
  if (currentLevel < 1 || currentLevel >= MAX_CARD_LEVEL) return null;
  return card.copiesRequired[currentLevel - 1] ?? null;
}

// ─── Standard Copy-Cost Presets ───────────────────────────────────────────────

/** Common/Rare cards: low copy costs that ramp gently. */
const COMMON_COSTS: LevelCopyCosts = [2, 2, 3, 3, 4, 4, 5, 6, 8];
/** Epic cards: moderate ramp. */
const EPIC_COSTS: LevelCopyCosts = [2, 3, 4, 4, 5, 6, 7, 8, 10];
/** Mythic cards: steep ramp at higher tiers. */
const MYTHIC_COSTS: LevelCopyCosts = [3, 4, 5, 6, 7, 8, 10, 12, 15];

// ─── Core Active Cards ────────────────────────────────────────────────────────

export const MASTER_CARD_CATALOG: MasterCardDefinition[] = [
  {
    id: 'gale_flight',
    name: 'Gale Flight',
    category: 'Strider',
    rarity: 'Rare',
    typeLabel: 'Aerial Mobility',
    description:
      'Toggle free 3D flight with a burst of arcane wind speed (sealed inside Anti-Magic Safe Cities).',
    accentColor: '#38bdf8',
    glowColor: '#7dd3fc',
    basePower: 0,
    powerPerLevel: 0,
    baseCooldown: 0,
    cooldownReductionPerLevel: 0,
    minCooldown: 0,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'accompany',
    name: 'Accompany',
    category: 'Strider',
    rarity: 'Epic',
    typeLabel: 'Sky Travel',
    description:
      'Launch as golden rays of light to any discovered city or landmark — can exit Safe Cities.',
    accentColor: '#f59e0b',
    glowColor: '#fef08a',
    basePower: 0,
    powerPerLevel: 0,
    baseCooldown: 12,
    cooldownReductionPerLevel: 0.5,
    minCooldown: 6,
    copiesRequired: EPIC_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
];

// ─── Heroic Trump Cards (Progression-gated later; testable now) ───────────────

export const HEROIC_TRUMP_CARDS: MasterCardDefinition[] = [
  {
    id: 'i_am_atomic',
    name: 'I Am Atomic',
    category: 'Vanguard',
    rarity: 'Mythic',
    typeLabel: 'Heroic Trump · Domain',
    description:
      'Transforms into Shadow Sovereign from leg to head, unleashes a 480m half-island Atomic Domain for 60 seconds, and vaporizes everything in blast range.',
    accentColor: '#7c3aed',
    glowColor: '#38bdf8',
    basePower: 280,
    powerPerLevel: 35,
    baseCooldown: 90,
    cooldownReductionPerLevel: 3,
    minCooldown: 65,
    copiesRequired: MYTHIC_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'igris_wrath',
    name: 'Igris Wrath',
    category: 'Vanguard',
    rarity: 'Mythic',
    typeLabel: 'Heroic Trump · Flame Arrow',
    description:
      'Opens Furnace to summon a roaring fireball between your hands, twist it into a blazing plasma vortex, and stretch it into a Sukuna Flame Arrow that carves the earth and ignites the sky.',
    accentColor: '#ef4444',
    glowColor: '#fbbf24',
    basePower: 240,
    powerPerLevel: 30,
    baseCooldown: 24,
    cooldownReductionPerLevel: 1.2,
    minCooldown: 12,
    copiesRequired: MYTHIC_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
];

export const HEROIC_CARD_IDS: ReadonlySet<string> = new Set(
  HEROIC_TRUMP_CARDS.map((c) => c.id)
);

// ─── Lookup Helpers ───────────────────────────────────────────────────────────

export const MASTER_CARD_MAP: ReadonlyMap<string, MasterCardDefinition> = new Map(
  MASTER_CARD_CATALOG.map((c) => [c.id, c])
);

const HEROIC_CARD_MAP: ReadonlyMap<string, MasterCardDefinition> = new Map(
  HEROIC_TRUMP_CARDS.map((c) => [c.id, c])
);

export function getMasterCard(id: string): MasterCardDefinition | undefined {
  return MASTER_CARD_MAP.get(id) ?? HEROIC_CARD_MAP.get(id);
}

/** IDs of all charge-based cards (chargesPerCopy === 5). */
export const CHARGE_CARD_IDS: ReadonlySet<string> = new Set(
  [...MASTER_CARD_CATALOG, ...HEROIC_TRUMP_CARDS]
    .filter((c) => c.chargesPerCopy !== null)
    .map((c) => c.id)
);

export function isChargeBasedCard(cardId: string): boolean {
  return CHARGE_CARD_IDS.has(cardId);
}

/** Accent color for a card's rarity (fallback palette). */
export function getRarityAccentColor(rarity: MasterCardRarity): string {
  switch (rarity) {
    case 'Common':
      return '#94a3b8';
    case 'Rare':
      return '#38bdf8';
    case 'Epic':
      return '#c084fc';
    case 'Mythic':
      return '#fbbf24';
  }
}

/** Category accent color. */
export function getCategoryAccentColor(category: CardCategory): string {
  switch (category) {
    case 'Vanguard':
      return '#f97316';
    case 'Strider':
      return '#38bdf8';
    case 'Bastion':
      return '#6366f1';
    case 'Trickster':
      return '#d946ef';
  }
}
