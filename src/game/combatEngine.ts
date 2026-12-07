import { ElementalMark, GreedCardId } from './cardsCatalog';
import { getPhotorealGroundHeight } from '../world/photorealWorld';
import { CAMPFIRE_OUTPOST_POS, TEMPLE_CENTER } from '../world/islandEnvironment';

/**
 * combatEngine.ts — Greed Island 2.0 Skill-Driven Combat Domain Logic
 *
 * Pure testable state & math for:
 *  - 4 distinct telegraphed enemy archetypes + Spiritheart Guardian Multi-Phase Boss + Campfire Training Dummy:
 *      • Moss Stalker Wolf (fast lunge — parryable)
 *      • Ruins Weaver Spider (ranged Venom Spit deflectable by Perfect Parry + close leap)
 *      • Ancient Stone Sentinel (heavy Ground-Slam Shockwave — jump/dodge + stagger punish)
 *      • Spiritheart Guardian Boss (Phase 1 sweeps + Phase 2 Crystal Shield & Arena Hazard Runes!)
 *      • Campfire Sparring Totem (safe practice dummy for instant combos, parries & dodges in 10s!)
 *  - Perfect Parry (stagger break + huge Nen gain + 45ms hit-stop)
 *  - Perfect Dodge (0.35s slow-mo + +35 Nen + empowered gap-closing Counter-Slash!)
 *  - Elemental Card Reactions: GALE + IGNITE -> FIRESTORM! | IGNITE + THUNDER -> OVERLOAD!
 *  - Repeatable Shrine Trial medal evaluation (Gold / Silver / Bronze)
 */

export type EnemyArchetypeId =
  | 'moss_wolf'
  | 'ruins_weaver'
  | 'stone_sentinel'
  | 'spiritheart_boss'
  | 'training_dummy';

export type EnemyCombatPhase =
  | 'patrol'
  | 'chase'
  | 'windup' // Red-gold telegraph + audio cue! Perfect Dodge / Perfect Parry window!
  | 'strike'
  | 'recover'
  | 'staggered'; // Broken poise: 2x critical damage!

export type AttackKind = 'lunge' | 'venom_spit' | 'ground_slam' | 'boss_sweep' | 'practice_swing';

export interface IslandEnemyState {
  id: string;
  archetype: EnemyArchetypeId;
  name: string;
  isBoss: boolean;
  isDummy?: boolean;
  isTrialEnemy?: boolean;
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
  /** Phase 2 Boss crystal shield HP (absorbs hits until shattered by stagger/reactions!) */
  crystalShield: number;
  maxCrystalShield: number;
  bossPhase: 1 | 2;
  hazardCooldown: number;
  alive: boolean;
  respawnTimer: number;
  phase: EnemyCombatPhase;
  phaseTimer: number;
  windupDuration: number;
  attackKind: AttackKind;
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

export interface EnemyProjectileState {
  id: string;
  sourceEnemyId: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  age: number;
  maxAge: number;
  reflected: boolean;
  color: string;
}

export interface BossHazardRuneState {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  elapsed: number;
  detonateAt: number;
  detonated: boolean;
}

export interface DefenseEvaluation {
  outcome: 'perfect_parry' | 'perfect_dodge' | 'block' | 'hit';
  damageTaken: number;
  nenGained: number;
  staggerEnemy: boolean;
  slowMoSec: number;
  empowerCounterSlash: boolean;
}

export interface ReactionResult {
  reaction: 'firestorm' | 'overload' | null;
  damageMultiplier: number;
  bonusStagger: number;
  label: string | null;
  color: string;
}

export type TrialMedal = 'gold' | 'silver' | 'bronze';

/**
 * Evaluates player defense timing against an incoming telegraphed strike or projectile.
 * Rewards skill with massive Nen gain, zero damage, slow-motion focus, Counter-Slash empowerment,
 * and instant enemy Stagger Breaks!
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
      empowerCounterSlash: false,
    };
  }

  if (params.isDodging) {
    return {
      outcome: 'perfect_dodge',
      damageTaken: 0,
      nenGained: Math.round(35 * params.nenGainMult),
      staggerEnemy: false,
      slowMoSec: 0.36,
      empowerCounterSlash: true,
    };
  }

  if (params.isBlocking) {
    return {
      outcome: 'block',
      damageTaken: Math.max(1, Math.round(params.rawDamage * 0.25 * dmgScale)),
      nenGained: Math.round(10 * params.nenGainMult),
      staggerEnemy: false,
      slowMoSec: 0,
      empowerCounterSlash: false,
    };
  }

  return {
    outcome: 'hit',
    damageTaken: Math.max(1, Math.round(params.rawDamage * dmgScale)),
    nenGained: Math.round(5 * params.nenGainMult),
    staggerEnemy: false,
    slowMoSec: 0,
    empowerCounterSlash: false,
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

/**
 * Checks whether the Spiritheart Guardian Boss transitions into Awakened Phase 2 (<55% HP),
 * raising its glowing Crystal Shield and enabling Arena Hazard Runes.
 */
export function evaluateBossPhaseTransition(boss: IslandEnemyState): boolean {
  if (!boss.isBoss || !boss.alive || boss.bossPhase === 2) return false;
  if (boss.hp <= boss.maxHp * 0.55) {
    boss.bossPhase = 2;
    boss.crystalShield = boss.maxCrystalShield;
    boss.moveSpeed = 6.6;
    boss.windupDuration = 0.62;
    boss.hazardCooldown = 1.6;
    return true;
  }
  return false;
}

/** Computes Gold / Silver / Bronze medal earned for each repeatable Shrine Trial. */
export function evaluateTrialMedal(
  trial: 'glide' | 'combat_wave' | 'no_hit_duel',
  elapsedSec: number
): TrialMedal {
  if (trial === 'glide') {
    if (elapsedSec <= 16) return 'gold';
    if (elapsedSec <= 25) return 'silver';
    return 'bronze';
  }
  if (trial === 'combat_wave') {
    if (elapsedSec <= 28) return 'gold';
    if (elapsedSec <= 44) return 'silver';
    return 'bronze';
  }
  // No-hit duel: finishing fast earns Gold!
  if (elapsedSec <= 22) return 'gold';
  if (elapsedSec <= 38) return 'silver';
  return 'bronze';
}

export function makeIslandEnemy(
  id: string,
  archetype: EnemyArchetypeId,
  x: number,
  z: number,
  alive = true,
  isTrialEnemy = false
): IslandEnemyState {
  const y = getPhotorealGroundHeight(x, z);
  switch (archetype) {
    case 'training_dummy':
      return {
        id,
        archetype,
        name: 'Camp Sparring Totem',
        isBoss: false,
        isDummy: true,
        isTrialEnemy: false,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: -0.6,
        hp: 999,
        maxHp: 999,
        stagger: 0,
        maxStagger: 80,
        crystalShield: 0,
        maxCrystalShield: 0,
        bossPhase: 1,
        hazardCooldown: 0,
        alive: true,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 3.4,
        windupDuration: 0.72,
        attackKind: 'practice_swing',
        attackRange: 3.6,
        attackDamage: 0, // Harmless practice swing so camp stays safe!
        moveSpeed: 0,
        aggroRadius: 7.2,
        hitFlash: 0,
        elementalMark: null,
        markTimer: 0,
        dropCardId: 'tempest_gale',
        dropChance: 0,
        vx: 0,
        vz: 0,
        strikeHitApplied: false,
      };
    case 'moss_wolf':
      return {
        id,
        archetype,
        name: 'Moss Stalker Wolf',
        isBoss: false,
        isTrialEnemy,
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
        crystalShield: 0,
        maxCrystalShield: 0,
        bossPhase: 1,
        hazardCooldown: 0,
        alive,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 0,
        windupDuration: 0.50,
        attackKind: 'lunge',
        attackRange: 3.2,
        attackDamage: 16,
        moveSpeed: 7.5,
        aggroRadius: isTrialEnemy ? 40 : 21,
        hitFlash: 0,
        elementalMark: null,
        markTimer: 0,
        dropCardId: 'moss_wolf_fang',
        dropChance: isTrialEnemy ? 0 : 0.65,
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
        isTrialEnemy,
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
        crystalShield: 0,
        maxCrystalShield: 0,
        bossPhase: 1,
        hazardCooldown: 0,
        alive,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 0,
        windupDuration: 0.56,
        attackKind: 'venom_spit',
        attackRange: 13.5, // Ranged venom spit + close leap!
        attackDamage: 18,
        moveSpeed: 6.2,
        aggroRadius: isTrialEnemy ? 40 : 23,
        hitFlash: 0,
        elementalMark: null,
        markTimer: 0,
        dropCardId: 'weaver_silk',
        dropChance: isTrialEnemy ? 0 : 0.65,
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
        isTrialEnemy,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: 0,
        hp: isTrialEnemy ? 240 : 210,
        maxHp: isTrialEnemy ? 240 : 210,
        stagger: 0,
        maxStagger: 100,
        crystalShield: 0,
        maxCrystalShield: 0,
        bossPhase: 1,
        hazardCooldown: 0,
        alive,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 0,
        windupDuration: 0.80,
        attackKind: 'ground_slam',
        attackRange: 6.2, // Ground shockwave slam — jump or dodge/parry!
        attackDamage: 28,
        moveSpeed: 4.5,
        aggroRadius: isTrialEnemy ? 42 : 24,
        hitFlash: 0,
        elementalMark: null,
        markTimer: 0,
        dropCardId: 'sentinel_core',
        dropChance: isTrialEnemy ? 0 : 0.85,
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
        isTrialEnemy: false,
        x,
        y,
        z,
        homeX: x,
        homeZ: z,
        yaw: 0,
        hp: 720,
        maxHp: 720,
        stagger: 0,
        maxStagger: 160,
        crystalShield: 0,
        maxCrystalShield: 160,
        bossPhase: 1,
        hazardCooldown: 4.0,
        alive,
        respawnTimer: 0,
        phase: 'patrol',
        phaseTimer: 0,
        windupDuration: 0.70,
        attackKind: 'boss_sweep',
        attackRange: 6.8,
        attackDamage: 32,
        moveSpeed: 5.8,
        aggroRadius: 36,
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
 * + Campfire Sparring Totem (safe practice right beside spawn!)
 * + Reserve Trial slots (3 Combat Wave enemies + 1 No-Hit Duel Sentinel, dormant until trial starts!).
 */
export function createIslandEnemyRoster(bossUnlocked: boolean): IslandEnemyState[] {
  return [
    // 0: Safe Campfire Training Dummy — feel combos, synergies, Perfect Parry & Dodge in 10 seconds!
    makeIslandEnemy(
      'camp_sparring_dummy',
      'training_dummy',
      CAMPFIRE_OUTPOST_POS.x - 4.4,
      CAMPFIRE_OUTPOST_POS.z - 1.2,
      true
    ),

    // Whisperwood Forest Wolf Pack (along lower trail & forest glade)
    makeIslandEnemy('wolf_glade_1', 'moss_wolf', 18, 46),
    makeIslandEnemy('wolf_glade_2', 'moss_wolf', 24, 53),
    makeIslandEnemy('wolf_west_1', 'moss_wolf', -10, 68),
    makeIslandEnemy('wolf_hollow_1', 'moss_wolf', 72, 48),

    // Ruins Weaver Spiders (ranged venom spit + leap on Temple road & bridge)
    makeIslandEnemy('weaver_road_1', 'ruins_weaver', 34, 66),
    makeIslandEnemy('weaver_road_2', 'ruins_weaver', 28, 80),
    makeIslandEnemy('weaver_bridge_1', 'ruins_weaver', -56, 76),

    // Heavy Stone Sentinels (ground slam shockwave guarding Temple Entrance & Waterfall Shore)
    makeIslandEnemy('sentinel_temple_gate', 'stone_sentinel', 42, 74),
    makeIslandEnemy('sentinel_waterfall', 'stone_sentinel', -64, 48),

    // Island Boss — unsealed at the Ancient Temple Courtyard once all 3 Braziers are lit!
    makeIslandEnemy(
      'boss_spiritheart_guardian',
      'spiritheart_boss',
      TEMPLE_CENTER.x - 4,
      TEMPLE_CENTER.z - 4,
      bossUnlocked
    ),

    // Dormant Repeatable Shrine Trial challengers (activated cleanly on demand without remounting GLTF meshes!)
    makeIslandEnemy('trial_wave_wolf_1', 'moss_wolf', 6, 56, false, true),
    makeIslandEnemy('trial_wave_wolf_2', 'moss_wolf', 14, 62, false, true),
    makeIslandEnemy('trial_wave_weaver_1', 'ruins_weaver', 10, 66, false, true),
    makeIslandEnemy('trial_duel_sentinel', 'stone_sentinel', TEMPLE_CENTER.x + 6, TEMPLE_CENTER.z + 5, false, true),
  ];
}
