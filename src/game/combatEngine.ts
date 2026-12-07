import { ElementalMark, GreedCardId } from './cardsCatalog';
import { getPhotorealGroundHeight } from '../world/photorealWorld';
import { TEMPLE_CENTER } from '../world/islandEnvironment';

/**
 * combatEngine.ts — Greed Island 2.0 Skill-Driven Combat Domain Logic
 *
 * Pure testable state & math for:
 *  - 3 distinct telegraphed enemy archetypes + Spiritheart Guardian Island Boss
 *  - Perfect Parry (stagger break + huge Nen gain) & Perfect Dodge (slow-mo + counter Nen)
 *  - Elemental Card Reactions: GALE + IGNITE -> FIRESTORM! | IGNITE + THUNDER -> OVERLOAD!
 */

export type EnemyArchetypeId =
  | 'moss_wolf'
  | 'ruins_weaver'
  | 'stone_sentinel'
  | 'spiritheart_boss';

export type EnemyCombatPhase =
  | 'patrol'
  | 'chase'
  | 'windup' // Red-gold telegraph! Perfect Dodge / Perfect Parry window!
  | 'strike'
  | 'recover'
  | 'staggered'; // Broken poise: 2x critical damage!

export interface IslandEnemyState {
  id: string;
  archetype: EnemyArchetypeId;
  name: string;
  isBoss: boolean;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  yaw: number;
  hp: number;
  maxHp: number;
  stagger: number;
  maxStagger: number;
  alive: boolean;
  respawnTimer: number;
  phase: EnemyCombatPhase;
  phaseTimer: number;
  windupDuration: number;
  attackRange: number;
  attackDamage: number;
  moveSpeed: number;
  aggroRadius: number;
  hitFlash: number;
  elementalMark: ElementalMark | null;
  markTimer: number;
  dropCardId: GreedCardId;
  dropChance: number;
  vx: number;
  vz: number;
  strikeHitApplied: boolean;
}

export interface DefenseEvaluation {
  outcome: 'perfect_parry' | 'perfect_dodge' | 'block' | 'hit';
  damageTaken: number;
  nenGained: number;
  staggerEnemy: boolean;
  slowMoSec: number;
}

export interface ReactionResult {
  reaction: 'firestorm' | 'overload' | null;
  damageMultiplier: number;
  bonusStagger: number;
  label: string | null;
  color: string;
}

/**
 * Evaluates player defense timing against an incoming telegraphed strike.
 * Rewards skill with massive Nen gain, zero damage, slow-motion focus, and enemy Stagger Breaks!
 */
export function evaluateDefensiveTiming(params: {
  rawDamage: number;
  isBlocking: boolean;
  blockHoldSec: number;
  isDodging: boolean;
  aegisActive: boolean;
  gamblersDiceActive: boolean;
  nenGainMult: number;
}): DefenseEvaluation {
  const parryWindow = params.aegisActive ? 0.44 : 0.30;
  const dmgScale = params.gamblersDiceActive ? 1.65 : 1.0;

  if (params.isBlocking && params.blockHoldSec <= parryWindow) {
    return {
      outcome: 'perfect_parry',
      damageTaken: 0,
      nenGained: Math.round(42 * params.nenGainMult),
      staggerEnemy: true,
      slowMoSec: 0.22,
    };
  }

  if (params.isDodging) {
    return {
      outcome: 'perfect_dodge',
      damageTaken: 0,
      nenGained: Math.round(32 * params.nenGainMult),
      staggerEnemy: false,
      slowMoSec: 0.38,
    };
  }

  if (params.isBlocking) {
    return {
      outcome: 'block',
      damageTaken: Math.max(1, Math.round(params.rawDamage * 0.25 * dmgScale)),
      nenGained: Math.round(10 * params.nenGainMult),
      staggerEnemy: false,
      slowMoSec: 0,
    };
  }

  return {
    outcome: 'hit',
    damageTaken: Math.max(1, Math.round(params.rawDamage * dmgScale)),
    nenGained: Math.round(5 * params.nenGainMult),
    staggerEnemy: false,
    slowMoSec: 0,
  };
}

/**
 * Evaluates Greed Island elemental card combos:
 *  - GALE mark + Crimson Cleave (IGNITE) -> FIRESTORM BURST (2.2x damage + heavy stagger)
 *  - IGNITE mark + Thunder Step (THUNDER) -> OVERLOAD CHAIN (1.9x damage + instant stagger break!)
 */
export function evaluateElementalReaction(
  existingMark: ElementalMark | null,
  incomingCard: 'tempest_gale' | 'crimson_cleave' | 'thunder_step'
): ReactionResult {
  if (existingMark === 'gale' && incomingCard === 'crimson_cleave') {
    return {
      reaction: 'firestorm',
      damageMultiplier: 2.2,
      bonusStagger: 55,
      label: '🔥 FIRESTORM BURST!',
      color: '#ff6b35',
    };
  }
  if (existingMark === 'ignite' && incomingCard === 'thunder_step') {
    return {
      reaction: 'overload',
      damageMultiplier: 1.9,
      bonusStagger: 100,
      label: '⚡ OVERLOAD CHAIN!',
      color: '#38bdf8',
    };
  }
  return {
    reaction: null,
    damageMultiplier: 1.0,
    bonusStagger: 0,
    label: null,
    color: '#ffffff',
  };
}

function makeEnemy(
  id: string,
  archetype: EnemyArchetypeId,
  x: number,
  z: number,
  alive = true
): IslandEnemyState {
  const y = getPhotorealGroundHeight(x, z);
  switch (archetype) {
    case 'moss_wolf':
      return {
        id,
        archetype,
        name: 'Moss Stalker Wolf',
        isBoss: false,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: 0,
        hp: 85,
        maxHp: 85,
        stagger: 0,
        maxStagger: 65,
        alive,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 0,
        windupDuration: 0.52,
        attackRange: 3.1,
        attackDamage: 16,
        moveSpeed: 7.4,
        aggroRadius: 21,
        hitFlash: 0,
        elementalMark: null,
        markTimer: 0,
        dropCardId: 'moss_wolf_fang',
        dropChance: 0.65,
        vx: 0,
        vz: 0,
        strikeHitApplied: false,
      };
    case 'ruins_weaver':
      return {
        id,
        archetype,
        name: 'Ruins Weaver',
        isBoss: false,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: 0,
        hp: 105,
        maxHp: 105,
        stagger: 0,
        maxStagger: 75,
        alive,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 0,
        windupDuration: 0.58,
        attackRange: 3.8,
        attackDamage: 19,
        moveSpeed: 6.4,
        aggroRadius: 22,
        hitFlash: 0,
        elementalMark: null,
        markTimer: 0,
        dropCardId: 'weaver_silk',
        dropChance: 0.65,
        vx: 0,
        vz: 0,
        strikeHitApplied: false,
      };
    case 'stone_sentinel':
      return {
        id,
        archetype,
        name: 'Ancient Stone Sentinel',
        isBoss: false,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: 0,
        hp: 210,
        maxHp: 210,
        stagger: 0,
        maxStagger: 100,
        alive,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 0,
        windupDuration: 0.78,
        attackRange: 5.2,
        attackDamage: 28,
        moveSpeed: 4.4,
        aggroRadius: 24,
        hitFlash: 0,
        elementalMark: null,
        markTimer: 0,
        dropCardId: 'sentinel_core',
        dropChance: 0.85,
        vx: 0,
        vz: 0,
        strikeHitApplied: false,
      };
    case 'spiritheart_boss':
      return {
        id,
        archetype,
        name: 'Spiritheart Guardian',
        isBoss: true,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: 0,
        hp: 680,
        maxHp: 680,
        stagger: 0,
        maxStagger: 160,
        alive,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 0,
        windupDuration: 0.72,
        attackRange: 6.4,
        attackDamage: 32,
        moveSpeed: 5.8,
        aggroRadius: 34,
        hitFlash: 0,
        elementalMark: null,
        markTimer: 0,
        dropCardId: 'rulers_blessing',
        dropChance: 1.0,
        vx: 0,
        vz: 0,
        strikeHitApplied: false,
      };
  }
}

/**
 * Curated enemy packs distributed organically across the island zones
 * (Overlook & Hunter Campfire stay safe; packs guard Whisperwood, Bridge Road & Temple!).
 */
export function createIslandEnemyRoster(bossUnlocked: boolean): IslandEnemyState[] {
  return [
    // Whisperwood Forest Wolf Pack (along lower trail & forest glade)
    makeEnemy('wolf_glade_1', 'moss_wolf', 18, 46),
    makeEnemy('wolf_glade_2', 'moss_wolf', 24, 53),
    makeEnemy('wolf_west_1', 'moss_wolf', -10, 68),
    makeEnemy('wolf_hollow_1', 'moss_wolf', 72, 48),

    // Ruins Weaver Spiders (Temple road & mossy forest slopes)
    makeEnemy('weaver_road_1', 'ruins_weaver', 34, 66),
    makeEnemy('weaver_road_2', 'ruins_weaver', 28, 80),
    makeEnemy('weaver_bridge_1', 'ruins_weaver', -56, 76),

    // Heavy Stone Sentinels (guarding Temple Entrance & Waterfall Shore)
    makeEnemy('sentinel_temple_gate', 'stone_sentinel', 42, 74),
    makeEnemy('sentinel_waterfall', 'stone_sentinel', -64, 48),

    // Island Boss — unsealed at the Ancient Temple Courtyard once all 3 Braziers are lit!
    makeEnemy(
      'boss_spiritheart_guardian',
      'spiritheart_boss',
      TEMPLE_CENTER.x - 4,
      TEMPLE_CENTER.z - 4,
      bossUnlocked
    ),
  ];
}
