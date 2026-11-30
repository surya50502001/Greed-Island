export const PLAYER_MAX_HP = 100;
export const PLAYER_DAMAGE_COOLDOWN = 0.85;
export const PLAYER_ATTACK_DAMAGE = 25;
export const ENEMY_MAX_HP = 60;
export const ENEMY_ATTACK_DAMAGE = 15;

export type ComboStep = 0 | 1 | 2 | 3 | 4;
export type ActiveComboStep = 1 | 2 | 3 | 4;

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
    name: 'Predatory Cross Cleave',
    duration: 0.36,
    activeWindow: [0.20, 0.62],
    bufferStart: 0.18,
    chainWindow: 0.72,
    cooldown: 0.05,
    lunge: 6.2,
    damage: 22,
    knockback: 13,
    reach: 4.5,
    isAoe360: false,
  },
  2: {
    name: 'Rising Rip Slash',
    duration: 0.38,
    activeWindow: [0.20, 0.64],
    bufferStart: 0.18,
    chainWindow: 0.72,
    cooldown: 0.05,
    lunge: 6.8,
    damage: 26,
    knockback: 15,
    reach: 4.6,
    isAoe360: false,
  },
  3: {
    name: 'Low Crescent Sweep',
    duration: 0.46,
    activeWindow: [0.22, 0.72],
    bufferStart: 0.22,
    chainWindow: 0.78,
    cooldown: 0.06,
    lunge: 7.4,
    damage: 32,
    knockback: 18,
    reach: 5.0,
    isAoe360: true,
  },
  4: {
    name: 'Leaping Arcane Breaker',
    duration: 0.62,
    activeWindow: [0.36, 0.70],
    bufferStart: 1.0,
    chainWindow: 0,
    cooldown: 0.32,
    lunge: 8.6,
    damage: 52,
    knockback: 26,
    reach: 5.4,
    isAoe360: false,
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
