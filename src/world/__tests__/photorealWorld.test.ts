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
import { SAFE_CITY_CENTER, SAFE_CITY_DOME_RADIUS } from '../safeCity';

describe('300m Photoreal Procedural Open World', () => {
  it('spans a compact 300m-radius (600m) basin with Antokiba Haven Town, meadow bluff, valley river, and alpine rim', () => {
    expect(PHOTOREAL_WORLD_SPAN_METERS).toBe(600);
    expect(PHOTOREAL_WORLD_HALF_EXTENT).toBe(300);
    expect(PHOTOREAL_WORLD_PHYSICS.maxRadius).toBe(300);

    // Antokiba Haven Town dome fits cleanly inside the 300m world border
    const cityOuterRadius = Math.hypot(SAFE_CITY_CENTER.x, SAFE_CITY_CENTER.z) + SAFE_CITY_DOME_RADIUS;
    expect(cityOuterRadius).toBeLessThan(PHOTOREAL_WORLD_HALF_EXTENT);

    // Spawn wildflower meadow overlook bluff at (0, 0) sits elevated and flat for combat
    const spawnY = getPhotorealGroundHeight(0, 0);
    expect(spawnY).toBeCloseTo(SPAWN_BLUFF_ELEVATION, 0);
    expect(getPhotorealTerrainNormal(0, 0).y).toBeGreaterThan(0.95);
    expect(resolvePhotorealCollision({ x: 0, y: spawnY, z: 0 })).toBe(false);

    // Winding western valley river carves cleanly below water level
    const riverX = getValleyRiverCenterX(140);
    const riverBedY = getPhotorealGroundHeight(riverX, 140);
    expect(riverBedY).toBeLessThan(PHOTOREAL_WATER_LEVEL - 0.5);

    // Enclosing alpine mountain rim rises sharply around the 300m perimeter
    let maxPeak = -Infinity;
    for (let z = 310; z <= 420; z += 30) {
      for (let x = -220; x <= 220; x += 45) {
        const y = getPhotorealGroundHeight(x, z);
        if (y > maxPeak) maxPeak = y;
      }
    }
    expect(maxPeak).toBeGreaterThan(85);
  });

  it('populates a lush forest across the 300m valley while keeping the spawn clearing and river clear', () => {
    let valleyTrees = 0;
    for (let cz = 4; cz <= 19; cz++) {
      for (let cx = -16; cx <= 16; cx++) {
        const t = sampleCellTree(cx, cz, 14, 1);
        if (t) {
          valleyTrees++;
          expect(t.y).toBeGreaterThan(PHOTOREAL_WATER_LEVEL + 0.5);
          expect(Math.hypot(t.x, t.z)).toBeLessThanOrEqual(PHOTOREAL_WORLD_HALF_EXTENT + 12);
        }
      }
    }
    expect(valleyTrees).toBeGreaterThan(60);

    // Center of the spawn meadow bluff stays clear of trees
    expect(sampleCellTree(0, 0, 14, 1)).toBeNull();
  });

  it('allows CharacterController exploration across the 300m world and clamps at the 300m border', () => {
    const ctrl = new CharacterController(0, 0, PHOTOREAL_WORLD_PHYSICS);
    expect(ctrl.position.y).toBeCloseTo(getPhotorealGroundHeight(0, 0), 2);

    // Teleport across the wilds inside the 300m basin: stays un-clamped beyond the old 56m cage
    const midX = 160;
    const midZ = 140;
    const midY = getPhotorealGroundHeight(midX, midZ);
    ctrl.position.set(midX, midY, midZ);
    ctrl.update(0.02, 0, 0, false, false, false, 1);

    expect(Math.hypot(ctrl.position.x - midX, ctrl.position.z - midZ)).toBeLessThan(2);
    expect(Number.isFinite(ctrl.position.y)).toBe(true);

    // Attempting to walk outside the 300m world perimeter clamps cleanly back inside maxRadius
    const outX = 360;
    const outZ = 0;
    ctrl.position.set(outX, getPhotorealGroundHeight(outX, outZ) + 2, outZ);
    ctrl.update(0.02, 0, 0, false, false, false, 1);
    expect(Math.hypot(ctrl.position.x, ctrl.position.z)).toBeLessThanOrEqual(
      PHOTOREAL_WORLD_PHYSICS.maxRadius + 0.5
    );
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
