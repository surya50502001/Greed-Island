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
}

export const WAVE_CLEAR_DELAY_SEC = 2.2;

export function computeWaveEnemyCount(wave: number): number {
  const safeWave = Math.max(1, Math.floor(wave));
  return Math.min(18, 3 + safeWave * 2);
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
    // Wave 1 stays mostly Shadow Slimes with 1 Sentinel; deeper waves add more Sentinels
    const species: EnemySpecies =
      safeWave === 1
        ? i === count - 1
          ? 'spider'
          : 'wolf'
        : i % 3 === 2
          ? 'spider'
          : 'wolf';
    const maxHp = computeWaveMaxHp(species, safeWave);
    const angle = (i / count) * Math.PI * 2 + safeWave * 0.45;
    const spawnDist = 17 + (i % 3) * 3.8;
    const sx = Math.cos(angle) * spawnDist;
    const sz = Math.sin(angle) * spawnDist;
    const sy = getGroundHeight(sx, sz);

    // Patrol initially pulls inward toward the central sanctuary plaza
    const targetAng = angle + 0.18;
    const px = Math.cos(targetAng) * 6.5;
    const pz = Math.sin(targetAng) * 6.5;

    const home = vec3(sx, sy, sz);
    enemies.push({
      id: `wave-${safeWave}-enemy-${i}`,
      species,
      aiState: 'Patrol',
      home: cloneVec3(home),
      position: cloneVec3(home),
      patrolTarget: vec3(px, getGroundHeight(px, pz), pz),
      patrolRadius: 14,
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
      attackCooldown: 0.4 + (i % 3) * 0.25,
      knockbackX: 0,
      knockbackZ: 0,
    });
  }

  return enemies;
}

