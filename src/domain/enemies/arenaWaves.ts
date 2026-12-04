import { cloneVec3, vec3 } from '../math/vec3';
import { ENEMY_SPECIES_CONFIG, EnemyDomainState, EnemySpecies } from './types';
import type { GroundHeightFn } from './ai';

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

/** Escalating wild wolf & spider pack size per wave. */
export function computeWaveEnemyCount(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.min(14, 4 + safeWave * 2);
}

export function computeWaveMaxHp(species: EnemySpecies, wave: number): number {
  const cfg = ENEMY_SPECIES_CONFIG[species];
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.round(cfg.maxHp * (1 + (safeWave - 1) * 0.22));
}

export function spawnArenaWaveEnemies(
  wave: number,
  getGroundHeight: GroundHeightFn
): EnemyDomainState[] {
  const safeWave = Math.max(1, Math.floor(wave));
  const count = computeWaveEnemyCount(safeWave);
  const enemies: EnemyDomainState[] = [];

  for (let i = 0; i < count; i++) {
    const species: EnemySpecies = i % 2 === 0 ? 'wolf' : 'spider';
    const maxHp = computeWaveMaxHp(species, safeWave);
    const ang = (i / count) * Math.PI * 2 + safeWave * 0.37;
    const dist = 22 + (i % 3) * 4.5;
    const sx = Math.cos(ang) * dist;
    const sz = Math.sin(ang) * dist;
    const sy = getGroundHeight(sx, sz);

    const patrolAngle = ang + 0.45;
    const patrolDist = 11.5;
    const px = Math.cos(patrolAngle) * patrolDist;
    const pz = Math.sin(patrolAngle) * patrolDist;
    const home = vec3(sx, sy, sz);

    enemies.push({
      id: `wave-${safeWave}-${species}-${i}`,
      species,
      aiState: 'Patrol',
      home: cloneVec3(home),
      position: cloneVec3(home),
      patrolTarget: vec3(px, getGroundHeight(px, pz), pz),
      patrolRadius: 12,
      hp: maxHp,
      maxHp,
      alive: true,
      respawnTimer: 999999,
      chasing: false,
      targetPlayerId: null,
      hitFlash: 0,
      staggerTimer: 0,
      idleTimer: 0,
      yaw: Math.atan2(-sx, -sz),
      attackCooldown: 1.0 + (i % 3) * 0.25,
      knockbackX: 0,
      knockbackZ: 0,
    });
  }

  return enemies;
}
