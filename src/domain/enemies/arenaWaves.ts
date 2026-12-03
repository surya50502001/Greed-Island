import { cloneVec3, vec3 } from '../math/vec3';
import { ENEMY_SPECIES_CONFIG, EnemyDomainState, EnemySpecies } from './types';
import type { GroundHeightFn } from './ai';

export const BOSS_MONSTER_NAME = 'Ancient Forest Colossus';

export interface ArenaWaveStatus {
  wave: number;
  totalInWave: number;
  aliveCount: number;
  kills: number;
  score: number;
  clearingCountdown: number;
  bossName?: string;
  bossHp?: number;
  bossMaxHp?: number;
}

export const WAVE_CLEAR_DELAY_SEC = 62.0;

/** Single towering boss monster per encounter so all spells can be showcased cleanly. */
export function computeWaveEnemyCount(_wave: number): number {
  return 1;
}

export function computeWaveMaxHp(species: EnemySpecies, wave: number): number {
  const cfg = ENEMY_SPECIES_CONFIG[species];
  const safeWave = Math.max(1, Math.floor(wave));
  const scale = species === 'colossus' ? 0.35 : 0.22;
  return Math.round(cfg.maxHp * (1 + (safeWave - 1) * scale));
}

export function spawnArenaWaveEnemies(
  wave: number,
  getGroundHeight: GroundHeightFn
): EnemyDomainState[] {
  const safeWave = Math.max(1, Math.floor(wave));
  const species: EnemySpecies = 'colossus';
  const maxHp = computeWaveMaxHp(species, safeWave);

  // Spawn directly in front of the player (+Z south facing the purple shrine gate & deep forest)
  const sx = 0;
  const sz = 20.5;
  const sy = getGroundHeight(sx, sz);

  const px = 0;
  const pz = 11.0;
  const home = vec3(sx, sy, sz);

  return [
    {
      id: `boss-tier-${safeWave}-colossus`,
      species,
      aiState: 'Patrol',
      home: cloneVec3(home),
      position: cloneVec3(home),
      patrolTarget: vec3(px, getGroundHeight(px, pz), pz),
      patrolRadius: 18,
      hp: maxHp,
      maxHp,
      alive: true,
      respawnTimer: 999999,
      chasing: false,
      targetPlayerId: null,
      hitFlash: 0,
      staggerTimer: 0,
      idleTimer: 0,
      yaw: Math.PI, // Facing -Z toward player spawn at (0, 0, 0)
      attackCooldown: 1.2,
      knockbackX: 0,
      knockbackZ: 0,
    },
  ];
}
