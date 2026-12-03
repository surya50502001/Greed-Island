/**
 * cards.ts — Master Card Catalog for Greed Island
 * Defines all 20 starter cards across 4 categories and 4 rarities,
 * with Level 1–10 stat scaling, charge-vs-cooldown resource model,
 * and category/rarity metadata.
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

// ─── 20 Starter Cards ────────────────────────────────────────────────────────

export const MASTER_CARD_CATALOG: MasterCardDefinition[] = [
  // ── VANGUARD ─────────────────────────────────────────────────────────────

  {
    id: 'ignis_bolt',
    name: 'Ignis Bolt',
    category: 'Vanguard',
    rarity: 'Rare',
    typeLabel: 'Ranged Projectile',
    description: 'High-velocity fire lance that detonates on impact with a searing burst.',
    accentColor: '#f97316',
    glowColor: '#fbbf24',
    basePower: 38,
    powerPerLevel: 7,
    baseCooldown: 0,
    cooldownReductionPerLevel: 0,
    minCooldown: 0,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: 5,
    initialCharges: 5,
  },
  {
    id: 'crimson_cleave',
    name: 'Crimson Cleave',
    category: 'Vanguard',
    rarity: 'Common',
    typeLabel: 'Melee Arc',
    description: 'Wide forward blade shockwave that cleaves enemies in a broad arc.',
    accentColor: '#dc2626',
    glowColor: '#fca5a5',
    basePower: 44,
    powerPerLevel: 8,
    baseCooldown: 6,
    cooldownReductionPerLevel: 0.4,
    minCooldown: 2.5,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'titan_surge',
    name: 'Titan Surge',
    category: 'Vanguard',
    rarity: 'Rare',
    typeLabel: 'Mobility / Strike',
    description: 'Gap-closing dash that ends in a crushing knockback impact.',
    accentColor: '#ea580c',
    glowColor: '#fdba74',
    basePower: 36,
    powerPerLevel: 6,
    baseCooldown: 8,
    cooldownReductionPerLevel: 0.5,
    minCooldown: 3.5,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'searing_brand',
    name: 'Searing Brand',
    category: 'Vanguard',
    rarity: 'Common',
    typeLabel: 'Debuff',
    description: 'Marks a target so all subsequent hits deal bonus fire damage.',
    accentColor: '#b45309',
    glowColor: '#fde68a',
    basePower: 15,
    powerPerLevel: 3,
    baseCooldown: 10,
    cooldownReductionPerLevel: 0.6,
    minCooldown: 4,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'blaze_nova',
    name: 'Blaze Nova',
    category: 'Vanguard',
    rarity: 'Epic',
    typeLabel: 'AoE Burst',
    description: 'Detonates a heavy radial eruption of flame around the caster.',
    accentColor: '#f43f5e',
    glowColor: '#fb7185',
    basePower: 60,
    powerPerLevel: 10,
    baseCooldown: 0,
    cooldownReductionPerLevel: 0,
    minCooldown: 0,
    copiesRequired: EPIC_COSTS,
    chargesPerCopy: 5,
    initialCharges: 5,
  },
  {
    id: 'flame_spiral',
    name: 'Flame Spiral',
    category: 'Vanguard',
    rarity: 'Epic',
    typeLabel: 'Vortex Shred',
    description: 'Conjures a blazing Three.js flame spiral vortex that cuts struck target health by 25% of Max HP.',
    accentColor: '#f97316',
    glowColor: '#fde047',
    basePower: 25,
    powerPerLevel: 0,
    baseCooldown: 8,
    cooldownReductionPerLevel: 0.4,
    minCooldown: 4,
    copiesRequired: EPIC_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },

  // ── STRIDER ───────────────────────────────────────────────────────────────

  {
    id: 'astral_passage',
    name: 'Astral Passage',
    category: 'Strider',
    rarity: 'Epic',
    typeLabel: 'Spatial Warp',
    description: 'Instant teleportation to a targeted point or discovered town.',
    accentColor: '#a855f7',
    glowColor: '#d8b4fe',
    basePower: 0,
    powerPerLevel: 0,
    baseCooldown: 0,
    cooldownReductionPerLevel: 0,
    minCooldown: 0,
    copiesRequired: EPIC_COSTS,
    chargesPerCopy: 5,
    initialCharges: 5,
  },
  {
    id: 'gale_flight',
    name: 'Gale Flight',
    category: 'Strider',
    rarity: 'Rare',
    typeLabel: 'Aerial Mobility',
    description: 'Toggle free 3D flight with a burst of arcane wind speed.',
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
    id: 'phantom_cloak',
    name: 'Phantom Cloak',
    category: 'Strider',
    rarity: 'Mythic',
    typeLabel: 'Stealth',
    description: 'Grants true invisibility to enemies and distant players for 8+ seconds.',
    accentColor: '#c084fc',
    glowColor: '#e9d5ff',
    basePower: 8,
    powerPerLevel: 1.5,
    baseCooldown: 12,
    cooldownReductionPerLevel: 0.4,
    minCooldown: 6,
    copiesRequired: MYTHIC_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'windstep',
    name: 'Windstep',
    category: 'Strider',
    rarity: 'Common',
    typeLabel: 'Buff',
    description: 'Burst of movement speed and sprint efficiency for a short duration.',
    accentColor: '#22d3ee',
    glowColor: '#a5f3fc',
    basePower: 40,
    powerPerLevel: 5,
    baseCooldown: 9,
    cooldownReductionPerLevel: 0.5,
    minCooldown: 4,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'hook_tether',
    name: 'Hook Tether',
    category: 'Strider',
    rarity: 'Rare',
    typeLabel: 'Utility / Pull',
    description: 'Launches an arcane tether to pull targets toward you or grapple to surfaces.',
    accentColor: '#0ea5e9',
    glowColor: '#7dd3fc',
    basePower: 28,
    powerPerLevel: 4,
    baseCooldown: 0,
    cooldownReductionPerLevel: 0,
    minCooldown: 0,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: 5,
    initialCharges: 5,
  },

  // ── BASTION ───────────────────────────────────────────────────────────────

  {
    id: 'aegis_barrier',
    name: 'Aegis Barrier',
    category: 'Bastion',
    rarity: 'Rare',
    typeLabel: 'Defense',
    description: 'Conjures a barrier that absorbs incoming physical and magic damage.',
    accentColor: '#6366f1',
    glowColor: '#a5b4fc',
    basePower: 60,
    powerPerLevel: 15,
    baseCooldown: 14,
    cooldownReductionPerLevel: 0.8,
    minCooldown: 6,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'veil_sanctuary',
    name: 'Veil Sanctuary',
    category: 'Bastion',
    rarity: 'Epic',
    typeLabel: 'Zone Defense',
    description: 'Deploys a protective dome that blocks all incoming projectiles.',
    accentColor: '#4f46e5',
    glowColor: '#c7d2fe',
    basePower: 0,
    powerPerLevel: 0,
    baseCooldown: 20,
    cooldownReductionPerLevel: 1,
    minCooldown: 10,
    copiesRequired: EPIC_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'iron_resolve',
    name: 'Iron Resolve',
    category: 'Bastion',
    rarity: 'Rare',
    typeLabel: 'Self-Buff',
    description: 'Grants temporary CC immunity and bonus armor for a short window.',
    accentColor: '#475569',
    glowColor: '#94a3b8',
    basePower: 0,
    powerPerLevel: 0,
    baseCooldown: 15,
    cooldownReductionPerLevel: 0.8,
    minCooldown: 7,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'mend_pulse',
    name: 'Mend Pulse',
    category: 'Bastion',
    rarity: 'Common',
    typeLabel: 'Restoration',
    description: 'Channels a restorative arcane pulse that recovers HP over a short window.',
    accentColor: '#10b981',
    glowColor: '#6ee7b7',
    basePower: 25,
    powerPerLevel: 5,
    baseCooldown: 12,
    cooldownReductionPerLevel: 0.6,
    minCooldown: 5,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'stone_bulwark',
    name: 'Stone Bulwark',
    category: 'Bastion',
    rarity: 'Rare',
    typeLabel: 'Counter / Stagger',
    description: 'Reflects melee stagger back onto the attacker on the next hit.',
    accentColor: '#78716c',
    glowColor: '#d6d3d1',
    basePower: 30,
    powerPerLevel: 5,
    baseCooldown: 11,
    cooldownReductionPerLevel: 0.6,
    minCooldown: 5,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },

  // ── TRICKSTER ─────────────────────────────────────────────────────────────

  {
    id: 'spell_nullifier',
    name: 'Spell Nullifier',
    category: 'Trickster',
    rarity: 'Epic',
    typeLabel: 'Counter-Spell',
    description: 'Cancels an active enemy cast or strips one active buff.',
    accentColor: '#e879f9',
    glowColor: '#f0abfc',
    basePower: 0,
    powerPerLevel: 0,
    baseCooldown: 18,
    cooldownReductionPerLevel: 1,
    minCooldown: 8,
    copiesRequired: EPIC_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'binder_insight',
    name: 'Binder Insight',
    category: 'Trickster',
    rarity: 'Rare',
    typeLabel: 'Reconnaissance',
    description: "Reveals the target's active deck and any unsecured loot for 10 seconds.",
    accentColor: '#f59e0b',
    glowColor: '#fef08a',
    basePower: 10,
    powerPerLevel: 1,
    baseCooldown: 25,
    cooldownReductionPerLevel: 1.5,
    minCooldown: 10,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'mirage_decoy',
    name: 'Mirage Decoy',
    category: 'Trickster',
    rarity: 'Rare',
    typeLabel: 'Illusion',
    description: 'Spawns a moving illusory clone of the caster to bait enemy aggro.',
    accentColor: '#d946ef',
    glowColor: '#f5d0fe',
    basePower: 0,
    powerPerLevel: 0,
    baseCooldown: 16,
    cooldownReductionPerLevel: 0.8,
    minCooldown: 8,
    copiesRequired: COMMON_COSTS,
    chargesPerCopy: null,
    initialCharges: null,
  },
  {
    id: 'gravity_snare',
    name: 'Gravity Snare',
    category: 'Trickster',
    rarity: 'Epic',
    typeLabel: 'Control',
    description: 'Collapses gravity inward, pulling all nearby targets and slowing movement.',
    accentColor: '#7c3aed',
    glowColor: '#c4b5fd',
    basePower: 20,
    powerPerLevel: 4,
    baseCooldown: 0,
    cooldownReductionPerLevel: 0,
    minCooldown: 0,
    copiesRequired: EPIC_COSTS,
    chargesPerCopy: 5,
    initialCharges: 5,
  },
  {
    id: 'arcane_siphon',
    name: 'Arcane Siphon',
    category: 'Trickster',
    rarity: 'Common',
    typeLabel: 'Disrupt',
    description: 'Steals a small tempo advantage, reducing an enemy cooldown or draining charges.',
    accentColor: '#8b5cf6',
    glowColor: '#ddd6fe',
    basePower: 0,
    powerPerLevel: 0,
    baseCooldown: 20,
    cooldownReductionPerLevel: 1,
    minCooldown: 10,
    copiesRequired: COMMON_COSTS,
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
      'Conjures the Crimson Warbow, eclipsing the sky in a blood-crimson volcanic storm as you draw. Release to carve a real molten crater into the terrain and scorch the environment for over a minute.',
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
