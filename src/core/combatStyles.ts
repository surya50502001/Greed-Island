/**
 * combatStyles.ts — Four MLBB-Style Combat Styles for Greed Island
 * Defines base attributes, stat math helpers, and damage mitigation formulas.
 * GDD.md §3.1
 */

// ─── Combat Style IDs ─────────────────────────────────────────────────────────

export type CombatStyleId = 'MAGE' | 'PHYSICAL' | 'TANK' | 'TACTICIAN';

// ─── Combat Style Definition ──────────────────────────────────────────────────

export interface CombatStyleDefinition {
  id: CombatStyleId;
  name: string;
  tagline: string;
  accentColor: string;
  glowColor: string;
  iconEmoji: string;

  /** Base max HP at player level 1. */
  baseHp: number;
  /** HP granted per player level beyond 1. */
  hpPerLevel: number;

  /** Base physical attack multiplier (1.0 = neutral). */
  physicalAttack: number;
  /** Base magic attack multiplier. */
  magicAttack: number;

  /** Physical defense points (used in mitigation formula). */
  physicalDefense: number;
  /** Magic defense points. */
  magicDefense: number;

  /**
   * Cooldown haste percentage (0–100).
   * Effective cooldown = baseCooldown * (1 - cooldownHaste / 100).
   */
  cooldownHaste: number;

  /** Crit chance percentage (0–100). */
  critChance: number;

  /** Short string description of the style's strength. */
  strengthLabel: string;
}

// ─── Style Definitions ────────────────────────────────────────────────────────

export const COMBAT_STYLES: Record<CombatStyleId, CombatStyleDefinition> = {
  MAGE: {
    id: 'MAGE',
    name: 'Mage',
    tagline: 'Arcane Devastation',
    accentColor: '#a855f7',
    glowColor: '#d8b4fe',
    iconEmoji: '🔮',
    baseHp: 80,
    hpPerLevel: 6,
    physicalAttack: 0.8,
    magicAttack: 1.6,
    physicalDefense: 20,
    magicDefense: 40,
    cooldownHaste: 10,
    critChance: 10,
    strengthLabel: 'High Magic ATK — Excels with Ignis Bolt, Blaze Nova & staff scaling',
  },
  PHYSICAL: {
    id: 'PHYSICAL',
    name: 'Physical',
    tagline: 'Blade & Bone',
    accentColor: '#f97316',
    glowColor: '#fdba74',
    iconEmoji: '⚔️',
    baseHp: 100,
    hpPerLevel: 8,
    physicalAttack: 1.6,
    magicAttack: 0.7,
    physicalDefense: 35,
    magicDefense: 20,
    cooldownHaste: 5,
    critChance: 20,
    strengthLabel: 'High Physical ATK & crit — Excels with Energy Sword combos & Vanguard strikes',
  },
  TANK: {
    id: 'TANK',
    name: 'Tank',
    tagline: 'Iron Bulwark',
    accentColor: '#6366f1',
    glowColor: '#a5b4fc',
    iconEmoji: '🛡️',
    baseHp: 150,
    hpPerLevel: 14,
    physicalAttack: 0.9,
    magicAttack: 0.9,
    physicalDefense: 70,
    magicDefense: 60,
    cooldownHaste: 0,
    critChance: 5,
    strengthLabel: 'Highest HP & defense — Excels with Aegis Barrier & Veil Sanctuary',
  },
  TACTICIAN: {
    id: 'TACTICIAN',
    name: 'Tactician',
    tagline: 'Calculated Control',
    accentColor: '#10b981',
    glowColor: '#6ee7b7',
    iconEmoji: '♟️',
    baseHp: 110,
    hpPerLevel: 9,
    physicalAttack: 1.0,
    magicAttack: 1.1,
    physicalDefense: 45,
    magicDefense: 45,
    cooldownHaste: 25,
    critChance: 10,
    strengthLabel: 'Balanced stats + cooldown haste — Excels with Binder Insight & Astral Passage',
  },
};

export const COMBAT_STYLE_LIST: CombatStyleDefinition[] = Object.values(COMBAT_STYLES);

// ─── Stat Math Helpers ────────────────────────────────────────────────────────

/**
 * Maximum HP for a player at a given level using their combat style.
 * Stacks the style's hpPerLevel on top of baseHp.
 */
export function computeStyledMaxHp(styleId: CombatStyleId, playerLevel: number): number {
  const style = COMBAT_STYLES[styleId];
  const level = Math.max(1, playerLevel);
  return style.baseHp + style.hpPerLevel * (level - 1);
}

/**
 * Damage mitigation using the standard defense-scaling formula:
 *   mitigatedDamage = rawDamage * 100 / (100 + effectiveDefense)
 * Returns at minimum 1 damage.
 */
export function calculateMitigatedDamage(
  rawDamage: number,
  damageType: 'physical' | 'magic',
  defenderStyleId: CombatStyleId,
  bonusDefense = 0
): number {
  const style = COMBAT_STYLES[defenderStyleId];
  const baseDefense =
    damageType === 'physical' ? style.physicalDefense : style.magicDefense;
  const effectiveDefense = baseDefense + bonusDefense;
  const mitigated = (rawDamage * 100) / (100 + effectiveDefense);
  return Math.max(1, Math.round(mitigated));
}

/**
 * Scales a raw attack value by the attacker's style multiplier.
 */
export function computeStyledAttack(
  rawAttack: number,
  damageType: 'physical' | 'magic',
  attackerStyleId: CombatStyleId
): number {
  const style = COMBAT_STYLES[attackerStyleId];
  const mult = damageType === 'physical' ? style.physicalAttack : style.magicAttack;
  return Math.round(rawAttack * mult);
}

/**
 * Applies cooldown haste to reduce a base cooldown.
 * Floors at 0.
 */
export function computeEffectiveCooldown(
  baseCooldown: number,
  styleId: CombatStyleId
): number {
  const { cooldownHaste } = COMBAT_STYLES[styleId];
  return Math.max(0, baseCooldown * (1 - cooldownHaste / 100));
}

/**
 * Returns whether a crit occurred given the style's crit chance.
 * Crit multiplier is always 1.5×.
 */
export function rollCrit(styleId: CombatStyleId): boolean {
  return Math.random() * 100 < COMBAT_STYLES[styleId].critChance;
}

export const CRIT_MULTIPLIER = 1.5;
