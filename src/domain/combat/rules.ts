export const PLAYER_MAX_HP = 100;
export const PLAYER_DAMAGE_COOLDOWN = 0.85;
export const PLAYER_ATTACK_DAMAGE = 25;
export const ENEMY_MAX_HP = 60;
export const ENEMY_ATTACK_DAMAGE = 15;

export type ComboStep = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type ActiveComboStep = 1 | 2 | 3 | 4 | 5 | 6;

export type SignatureArtId = 'flash_assault';
export type FlashAssaultStage = 0 | 1 | 2 | 3 | 4;
export type ActiveFlashStage = 1 | 2 | 3 | 4;

export interface FlashAssaultStageSpec {
  name: string;
  animState: 'FlashDash' | 'FlashSlashH' | 'FlashDiag' | 'FlashThrust';
  duration: number;
  activeWindow: [number, number];
  dashSpeed: number;
  damage: number;
  knockback: number;
  reach: number;
  hitStop: number;
  fovImpulse: number;
  /** Mapped server CombatManager ComboSpec key (5..8) for PvP sync. */
  serverComboStep: 5 | 6 | 7 | 8;
}

export const FLASH_ASSAULT_COOLDOWN = 3.5;
export const FLASH_ASSAULT_MAGNET_RANGE = 10.5;

export const FLASH_ASSAULT_STAGES: Record<ActiveFlashStage, FlashAssaultStageSpec> = {
  1: {
    name: 'Flash Step Rush',
    animState: 'FlashDash',
    duration: 0.22,
    activeWindow: [0.35, 0.92],
    dashSpeed: 28.0,
    damage: 14,
    knockback: 4,
    reach: 3.6,
    hitStop: 0.025,
    fovImpulse: 10.0,
    serverComboStep: 5,
  },
  2: {
    name: 'Twin Horizon Cross',
    animState: 'FlashSlashH',
    duration: 0.26,
    activeWindow: [0.16, 0.78],
    dashSpeed: 7.5,
    damage: 24,
    knockback: 7,
    reach: 4.8,
    hitStop: 0.042,
    fovImpulse: 4.0,
    serverComboStep: 6,
  },
  3: {
    name: 'Rising Gale Diagonal',
    animState: 'FlashDiag',
    duration: 0.28,
    activeWindow: [0.18, 0.78],
    dashSpeed: 6.5,
    damage: 30,
    knockback: 10,
    reach: 5.0,
    hitStop: 0.048,
    fovImpulse: 5.0,
    serverComboStep: 7,
  },
  4: {
    name: 'Piercing Sonic Thrust',
    animState: 'FlashThrust',
    duration: 0.44,
    activeWindow: [0.22, 0.68],
    dashSpeed: 15.0,
    damage: 58,
    knockback: 26,
    reach: 6.2,
    hitStop: 0.095,
    fovImpulse: -4.5,
    serverComboStep: 8,
  },
};

export interface ComboAttackSpec {
  name: string;
  duration: number;
  activeWindow: [number, number];
  bufferStart: number;
  chainWindow: number;
  cooldown: number;
  lunge: number;
  damage: number;
  knockback: number;
  reach: number;
  isAoe360: boolean;
}

export const COMBO_SPECS: Record<ActiveComboStep, ComboAttackSpec> = {
  1: {
    name: 'Swift Cross Slash',
    duration: 0.42,
    activeWindow: [0.24, 0.72],
    bufferStart: 0.22,
    chainWindow: 0.78,
    cooldown: 0.04,
    lunge: 4.8,
    damage: 24,
    knockback: 9,
    reach: 3.8,
    isAoe360: false,
  },
  2: {
    name: 'Backhand Rip Cut',
    duration: 0.44,
    activeWindow: [0.24, 0.74],
    bufferStart: 0.22,
    chainWindow: 0.80,
    cooldown: 0.04,
    lunge: 5.6,
    damage: 28,
    knockback: 12,
    reach: 4.2,
    isAoe360: false,
  },
  3: {
    name: 'Greatsword Cleave',
    duration: 0.48,
    activeWindow: [0.26, 0.74],
    bufferStart: 0.24,
    chainWindow: 0.82,
    cooldown: 0.05,
    lunge: 6.4,
    damage: 34,
    knockback: 15,
    reach: 4.7,
    isAoe360: false,
  },
  4: {
    name: '360° Tempest Whirlwind',
    duration: 0.54,
    activeWindow: [0.22, 0.78],
    bufferStart: 0.26,
    chainWindow: 0.84,
    cooldown: 0.05,
    lunge: 6.2,
    damage: 38,
    knockback: 18,
    reach: 5.2,
    isAoe360: true,
  },
  5: {
    name: 'Sky-Splitter Cleave',
    duration: 0.50,
    activeWindow: [0.26, 0.74],
    bufferStart: 0.24,
    chainWindow: 0.86,
    cooldown: 0.05,
    lunge: 7.0,
    damage: 44,
    knockback: 20,
    reach: 5.1,
    isAoe360: false,
  },
  6: {
    name: 'Astral Leap Breaker',
    duration: 0.68,
    activeWindow: [0.22, 0.76],
    bufferStart: 0.62,
    chainWindow: 0,
    cooldown: 0.22,
    lunge: 9.2,
    damage: 64,
    knockback: 28,
    reach: 5.8,
    isAoe360: true,
  },
};

export interface DamageEvent {
  amount: number;
  sourceId: string;
  ignoreBlock?: boolean;
}

export interface DamageResult {
  appliedDamage: number;
  nextHp: number;
  wasBlocked: boolean;
  isFatal: boolean;
}

export interface PlayerStats {
  level: number;
  xp: number;
  maxHp: number;
  attackBonus: number;
  damageReduction: number;
}

export function createDefaultPlayerStats(): PlayerStats {
  return {
    level: 1,
    xp: 0,
    maxHp: PLAYER_MAX_HP,
    attackBonus: 0,
    damageReduction: 0,
  };
}

export function getXpForNextLevel(level: number): number {
  return 100 * level;
}

export function awardExperience(stats: PlayerStats, amount: number): PlayerStats {
  if (amount <= 0) return stats;
  let level = stats.level;
  let xp = stats.xp + amount;
  let maxHp = stats.maxHp;
  let attackBonus = stats.attackBonus;

  while (xp >= getXpForNextLevel(level)) {
    xp -= getXpForNextLevel(level);
    level += 1;
    maxHp += 10;
    attackBonus += 2;
  }

  return { ...stats, level, xp, maxHp, attackBonus };
}

/**
 * Pure, extensible damage calculation helper so armor, buffs, or boss
 * modifiers can be layered in without rewriting HUD/controller code.
 */
export function applyPlayerDamage(
  currentHp: number,
  event: DamageEvent,
  isBlocking: boolean,
  damageReduction = 0
): DamageResult {
  if (currentHp <= 0) {
    return { appliedDamage: 0, nextHp: 0, wasBlocked: false, isFatal: false };
  }

  if (isBlocking && !event.ignoreBlock) {
    return { appliedDamage: 0, nextHp: currentHp, wasBlocked: true, isFatal: false };
  }

  const mitigated = Math.max(1, Math.round(event.amount * (1 - Math.min(0.9, damageReduction))));
  const nextHp = Math.max(0, currentHp - mitigated);

  return {
    appliedDamage: mitigated,
    nextHp,
    wasBlocked: false,
    isFatal: nextHp <= 0,
  };
}

export function calculateMeleeDamage(baseDamage: number, attackBonus = 0): number {
  return Math.max(1, Math.round(baseDamage + attackBonus));
}
