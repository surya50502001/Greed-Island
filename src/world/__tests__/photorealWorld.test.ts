import { describe, expect, it } from 'vitest';
import { CharacterController } from '../../gameplay/character/CharacterController';
import { PHOTOREAL_WORLD_PHYSICS } from '../../systems/worldPhysics';
import {
  HERO_STONE_ARCH,
  PHOTOREAL_WATER_LEVEL,
  PHOTOREAL_WORLD_HALF_EXTENT,
  PHOTOREAL_WORLD_SPAN_METERS,
  SPAWN_BLUFF_ELEVATION,
  clampPhotorealCameraAgainstColliders,
  getPhotorealGroundHeight,
  getPhotorealTerrainNormal,
  getValleyRiverCenterX,
  resolvePhotorealCollision,
  sampleCellTree,
} from '../photorealWorld';

describe('1,000 km Photoreal Procedural Open World', () => {
  it('spans a full 1,000 km (1,000,000 m) seamless continent with elevated meadow bluff, valley river, and alpine mountains', () => {
    expect(PHOTOREAL_WORLD_SPAN_METERS).toBe(1_000_000);
    expect(PHOTOREAL_WORLD_HALF_EXTENT).toBe(500_000);
    expect(PHOTOREAL_WORLD_PHYSICS.maxRadius).toBe(500_000);

    // Spawn wildflower meadow overlook bluff at (0, 0) sits elevated and flat for combat
    const spawnY = getPhotorealGroundHeight(0, 0);
    expect(spawnY).toBeCloseTo(SPAWN_BLUFF_ELEVATION, 0);
    expect(getPhotorealTerrainNormal(0, 0).y).toBeGreaterThan(0.95);
    expect(resolvePhotorealCollision({ x: 0, y: spawnY, z: 0 })).toBe(false);

    // Winding western valley river carves cleanly below water level
    const riverX = getValleyRiverCenterX(180);
    const riverBedY = getPhotorealGroundHeight(riverX, 180);
    expect(riverBedY).toBeLessThan(PHOTOREAL_WATER_LEVEL - 0.5);

    // Panoramic alpine mountain ranges rise well above 120m along the distant horizon
    let maxPeak = -Infinity;
    for (let z = 950; z <= 2200; z += 120) {
      for (let x = -1600; x <= 1600; x += 200) {
        const y = getPhotorealGroundHeight(x, z);
        if (y > maxPeak) maxPeak = y;
      }
    }
    expect(maxPeak).toBeGreaterThan(120);
  });

  it('populates a dense unbroken forest across the valley while keeping the spawn clearing and river clear', () => {
    let valleyTrees = 0;
    for (let cz = 4; cz <= 28; cz++) {
      for (let cx = -14; cx <= 20; cx++) {
        const t = sampleCellTree(cx, cz, 14, 1);
        if (t) {
          valleyTrees++;
          expect(t.y).toBeGreaterThan(PHOTOREAL_WATER_LEVEL + 0.5);
        }
      }
    }
    expect(valleyTrees).toBeGreaterThan(150);

    // Center of the spawn meadow bluff stays clear of trees
    expect(sampleCellTree(0, 0, 14, 1)).toBeNull();
  });

  it('allows CharacterController exploration far beyond the old 56m arena cage across the 1,000 km landmass', () => {
    const ctrl = new CharacterController(0, 0, PHOTOREAL_WORLD_PHYSICS);
    expect(ctrl.position.y).toBeCloseTo(getPhotorealGroundHeight(0, 0), 2);

    // Teleport 120 km northeast across the continent: must NOT clamp back to 56m!
    const farX = 120_000;
    const farZ = -85_000;
    const farY = getPhotorealGroundHeight(farX, farZ);
    ctrl.position.set(farX, farY, farZ);
    ctrl.update(0.02, 0, 0, false, false, false, 1);

    expect(Math.hypot(ctrl.position.x - farX, ctrl.position.z - farZ)).toBeLessThan(2);
    expect(Number.isFinite(ctrl.position.y)).toBe(true);
  });

  it('resolves rock pier collisions on the monumental stone arch and keeps camera above terrain', () => {
    const halfSpan = HERO_STONE_ARCH.span * 0.5;
    const pierX = HERO_STONE_ARCH.centerX + Math.cos(HERO_STONE_ARCH.yaw) * halfSpan;
    const pierZ = HERO_STONE_ARCH.centerZ + Math.sin(HERO_STONE_ARCH.yaw) * halfSpan;
    const pierY = getPhotorealGroundHeight(pierX, pierZ);

    const insidePier = { x: pierX + 2, y: pierY + 2, z: pierZ };
    const vel = { x: -5, z: 0 };
    expect(resolvePhotorealCollision(insidePier, vel)).toBe(true);
    expect(Math.hypot(insidePier.x - pierX, insidePier.z - pierZ)).toBeGreaterThanOrEqual(
      HERO_STONE_ARCH.footRadius
    );

    const camPos = { x: 10, y: -100, z: 10 };
    clampPhotorealCameraAgainstColliders({ x: 10, y: getPhotorealGroundHeight(10, 10) + 1.5, z: 10 }, camPos);
    expect(camPos.y).toBeGreaterThan(getPhotorealGroundHeight(10, 10));
  });
});
