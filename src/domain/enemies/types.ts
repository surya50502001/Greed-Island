import { ENEMY_ATTACK_DAMAGE, ENEMY_MAX_HP } from '../combat/rules';
import { Vec3 } from '../math/vec3';

export type EnemySpecies = 'wolf' | 'spider' | 'colossus';

export type EnemyAIState =
  | 'Idle'
  | 'Patrol'
  | 'Detection'
  | 'Chase'
  | 'Attack'
  | 'Stagger'
  | 'Death'
  | 'Respawn';

export interface EnemySpeciesConfig {
  species: EnemySpecies;
  maxHp: number;
  attackDamage: number;
  aggroRange: number;
  verticalAggroRange: number;
  attackRange: number;
  patrolSpeed: number;
  chaseSpeed: number;
  attackCooldown: number;
  respawnTime: number;
  staggerDuration: number;
}

export const ENEMY_SPECIES_CONFIG: Record<EnemySpecies, EnemySpeciesConfig> = {
  wolf: {
    species: 'wolf',
    maxHp: ENEMY_MAX_HP,
    attackDamage: ENEMY_ATTACK_DAMAGE,
    aggroRange: 17,
    verticalAggroRange: 8.5,
    attackRange: 1.85,
    patrolSpeed: 2.6,
    chaseSpeed: 5.4,
    attackCooldown: 1.4,
    respawnTime: 14,
    staggerDuration: 0.35,
  },
  spider: {
    species: 'spider',
    maxHp: ENEMY_MAX_HP,
    attackDamage: ENEMY_ATTACK_DAMAGE,
    aggroRange: 17,
    verticalAggroRange: 8.5,
    attackRange: 1.85,
    patrolSpeed: 2.6,
    chaseSpeed: 5.4,
    attackCooldown: 1.4,
    respawnTime: 14,
    staggerDuration: 0.35,
  },
  colossus: {
    species: 'colossus',
    maxHp: 2400,
    attackDamage: 16,
    aggroRange: 34,
    verticalAggroRange: 16,
    attackRange: 5.2,
    patrolSpeed: 1.9,
    chaseSpeed: 3.1,
    attackCooldown: 2.4,
    respawnTime: 6,
    staggerDuration: 0.16,
  },
};

export interface EnemySpawnPoint {
  x: number;
  z: number;
  patrolRadius: number;
  species: EnemySpecies;
}

export const INITIAL_ENEMY_SPAWNS: EnemySpawnPoint[] = [
  { x: -66, z: -58, patrolRadius: 14, species: 'spider' },
  { x: -94, z: -48, patrolRadius: 12, species: 'wolf' },
  { x: -64, z: -88, patrolRadius: 12, species: 'spider' },
  { x: 64, z: -54, patrolRadius: 14, species: 'wolf' },
  { x: 76, z: 58, patrolRadius: 15, species: 'wolf' },
  { x: -58, z: 74, patrolRadius: 13, species: 'wolf' },
  { x: 54, z: 84, patrolRadius: 12, species: 'spider' },
  { x: 92, z: -82, patrolRadius: 12, species: 'spider' },
];

export interface EnemyDomainState {
  id: string;
  species: EnemySpecies;
  aiState: EnemyAIState;
  home: Vec3;
  position: Vec3;
  patrolTarget: Vec3;
  patrolRadius: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  chasing: boolean;
  targetPlayerId: string | null;
  hitFlash: number;
  staggerTimer: number;
  idleTimer: number;
  yaw: number;
  attackCooldown: number;
  knockbackX: number;
  knockbackZ: number;
}

export interface EnemyTarget {
  id: string;
  position: Vec3;
  isDead: boolean;
  isInvisible: boolean;
  isFlying?: boolean;
}

export interface EnemyAttackHitEvent {
  enemyId: string;
  targetId: string;
  damage: number;
}
