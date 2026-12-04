import { describe, expect, it } from 'vitest';
import {
  ARENA_PLAYABLE_RADIUS,
  ARENA_RADIUS,
  SANCTUARY_PLAZA_RADIUS,
  clampArenaCameraAgainstColliders,
  getArenaGroundHeight,
  getArenaTerrainNormal,
  getCardinalPathDistance,
  getCachedArenaLayout,
  resolveArenaCollision,
} from '../proceduralArena';
import { CharacterController } from '../../gameplay/character/CharacterController';
import { ARENA_WORLD_PHYSICS } from '../../systems/worldPhysics';
import {
  WAVE_CLEAR_DELAY_SEC,
  computeWaveEnemyCount,
  computeWaveMaxHp,
  spawnArenaWaveEnemies,
} from '../../domain/enemies/arenaWaves';

describe('Pure Procedural Arena & Wave Loop', () => {
  it('generates a flat unobstructed central sanctuary and clear cardinal pathways', () => {
    expect(getArenaGroundHeight(0, 0)).toBeCloseTo(0, 4);
    expect(getArenaTerrainNormal(0, 0).y).toBeGreaterThan(0.999);
    expect(resolveArenaCollision({ x: 0, y: 0, z: 0 })).toBe(false);

    // North shrine gate center roadway (0, -34) stays passable
    const northGateY = getArenaGroundHeight(0, -34);
    expect(resolveArenaCollision({ x: 0, y: northGateY, z: -34 })).toBe(false);

    const layout = getCachedArenaLayout();
    expect(layout.trees.length + layout.pines.length).toBeGreaterThanOrEqual(220);
    expect(layout.outerPines.length).toBeGreaterThanOrEqual(100);
    expect(layout.ferns.length).toBeGreaterThanOrEqual(150);
    expect(layout.fallenLogs.length).toBeGreaterThanOrEqual(15);
    expect(layout.rocks.length).toBeGreaterThanOrEqual(30);
    expect(layout.crystals.length).toBeGreaterThanOrEqual(10);
    expect(layout.floatingIsles.length).toBeGreaterThanOrEqual(6);

    // Zero trees/pillars invade central sanctuary plaza or block cardinal walkways
    for (const t of [...layout.trees, ...layout.pines]) {
      expect(Math.hypot(t.x, t.z)).toBeGreaterThanOrEqual(SANCTUARY_PLAZA_RADIUS + 4);
      expect(getCardinalPathDistance(t.x, t.z)).toBeGreaterThanOrEqual(3.8);
      expect(Math.hypot(t.x, t.z)).toBeLessThan(ARENA_RADIUS);
    }

    // Colliders push inward velocities back smoothly and clamp camera occlusion
    const samplePillar = layout.ruinPillars[0];
    const inside = { x: samplePillar.x + 0.25, y: samplePillar.y + 0.3, z: samplePillar.z };
    const vel = { x: -4, z: 0 };
    expect(resolveArenaCollision(inside, vel)).toBe(true);
    expect(vel.x).toBeGreaterThanOrEqual(0);

    const anchor = { x: samplePillar.x - 2.0, y: samplePillar.y + 1.4, z: samplePillar.z };
    const camPos = { x: samplePillar.x, y: samplePillar.y + 1.5, z: samplePillar.z };
    clampArenaCameraAgainstColliders(anchor, camPos, 0.35);
    expect(camPos.x).toBeLessThan(samplePillar.x);
  });

  it('bounds CharacterController cleanly with ARENA_WORLD_PHYSICS', () => {
    const ctrl = new CharacterController(0, 0, ARENA_WORLD_PHYSICS);
    expect(ctrl.position.y).toBeCloseTo(0, 4);

    ctrl.position.set(ARENA_PLAYABLE_RADIUS + 20, 0, 0);
    ctrl.update(0.02, 0, 0, false, true, false, 1);
    expect(Math.hypot(ctrl.position.x, ctrl.position.z)).toBeLessThanOrEqual(
      ARENA_PLAYABLE_RADIUS + 0.01
    );
  });

  it('spawns escalating wild wolf and spider waves grounded with increasing HP per wave', () => {
    const w1 = spawnArenaWaveEnemies(1, getArenaGroundHeight);
    const w3 = spawnArenaWaveEnemies(3, getArenaGroundHeight);

    expect(WAVE_CLEAR_DELAY_SEC).toBeGreaterThanOrEqual(60);
    expect(w1.length).toBe(computeWaveEnemyCount(1));
    expect(w3.length).toBe(computeWaveEnemyCount(3));
    expect(w3.length).toBeGreaterThan(w1.length);
    expect(w1.some((e) => e.species === 'wolf')).toBe(true);
    expect(w1.some((e) => e.species === 'spider')).toBe(true);
    expect(w1.every((e) => e.species === 'wolf' || e.species === 'spider')).toBe(true);

    expect(computeWaveMaxHp('wolf', 3)).toBeGreaterThan(computeWaveMaxHp('wolf', 1));
    expect(w3[0].maxHp).toBeGreaterThan(w1[0].maxHp);

    for (const enemy of w1) {
      expect(enemy.alive).toBe(true);
      expect(enemy.respawnTimer).toBeGreaterThan(1000);
      expect(enemy.position.y).toBeCloseTo(
        getArenaGroundHeight(enemy.position.x, enemy.position.z),
        3
      );
      expect(Math.hypot(enemy.patrolTarget.x, enemy.patrolTarget.z)).toBeLessThan(14);
    }
  });
});

