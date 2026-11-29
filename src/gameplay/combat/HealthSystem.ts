export const PLAYER_MAX_HP = 100;
export const PLAYER_DAMAGE_COOLDOWN = 0.85;
export const PLAYER_ATTACK_DAMAGE = 25;
export const ENEMY_MAX_HP = 60;
export const ENEMY_ATTACK_DAMAGE = 15;

export type EnemySpecies = 'wolf' | 'spider';

export interface EnemyStatsSpec {
  maxHp: number;
  attackDamage: number;
  moveSpeed: number;
  aggroRange: number;
  hitboxRadius: number;
  hitboxHeight: number;
  staggerDuration: number;
  finisherStaggerDuration: number;
  respawnCooldown: number;
}

export const ENEMY_SPECS: Record<EnemySpecies, EnemyStatsSpec> = {
  wolf: {
    maxHp: 80,
    attackDamage: 16,
    moveSpeed: 6.4,
    aggroRange: 18,
    hitboxRadius: 0.78,
    hitboxHeight: 1.25,
    staggerDuration: 0.42,
    finisherStaggerDuration: 0.75,
    respawnCooldown: 12,
  },
  spider: {
    maxHp: 55,
    attackDamage: 12,
    moveSpeed: 5.2,
    aggroRange: 16,
    hitboxRadius: 0.85,
    hitboxHeight: 1.1,
    staggerDuration: 0.38,
    finisherStaggerDuration: 0.68,
    respawnCooldown: 10,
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

export interface EnemyDamageable {
  hp: number;
  maxHp: number;
  alive: boolean;
  hitInvulnTimer: number;
}

export interface EnemyDamageResult {
  appliedDamage: number;
  nextHp: number;
  isFatal: boolean;
  wasIgnored: boolean;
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

/**
 * Applies damage to an enemy entity while enforcing alive state,
 * hit invulnerability window, and zero-clamped HP.
 */
export function applyEnemyDamage(
  enemy: EnemyDamageable,
  rawAmount: number,
  invulnDuration = 0.14
): EnemyDamageResult {
  if (!enemy.alive || enemy.hp <= 0 || enemy.hitInvulnTimer > 0 || rawAmount <= 0) {
    return {
      appliedDamage: 0,
      nextHp: Math.max(0, enemy.hp),
      isFatal: false,
      wasIgnored: true,
    };
  }

  const applied = Math.max(1, Math.round(rawAmount));
  const nextHp = Math.max(0, enemy.hp - applied);
  enemy.hp = nextHp;
  enemy.hitInvulnTimer = invulnDuration;

  const isFatal = nextHp <= 0;
  if (isFatal) {
    enemy.alive = false;
  }

  return {
    appliedDamage: applied,
    nextHp,
    isFatal,
    wasIgnored: false,
  };
}
