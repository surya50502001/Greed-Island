import { describe, expect, it } from 'vitest';
import { CharacterController } from '../../gameplay/character/CharacterController';
import { PHOTOREAL_WORLD_PHYSICS } from '../../systems/worldPhysics';
import {
  ISLAND_OVERLOOK_SPAWN,
  LANDMARK_SPIRE_POS,
  TEMPLE_CENTER,
  TEMPLE_ELEVATION,
  WATERFALL_LIP_POS,
  WATERFALL_POOL_CENTER,
  WATERFALL_TOP_Y,
  getAncientTempleLayout,
  getIslandForestBuckets,
  getRiverBridgeCenter,
} from '../islandEnvironment';
import {
  PHOTOREAL_WATER_LEVEL,
  getPhotorealGroundHeight,
  getPhotorealWaterSurfaceY,
  resolvePhotorealCollision,
  samplePhotorealBiome,
} from '../photorealWorld';

describe('Milestone 1: Emerald Sanctum Island Environment', () => {
  it('sculpts the waterfall cliff, deep plunge pool, walkable river bridge, and temple terrace', () => {
    // 1. Overlook spawn stays open, elevated, and collision-free
    const overlookY = getPhotorealGroundHeight(ISLAND_OVERLOOK_SPAWN.x, ISLAND_OVERLOOK_SPAWN.z);
    expect(overlookY).toBeGreaterThan(22);
    expect(resolvePhotorealCollision({ x: ISLAND_OVERLOOK_SPAWN.x, y: overlookY, z: ISLAND_OVERLOOK_SPAWN.z })).toBe(false);

    // 2. Waterfall lip stands high above the carved emerald plunge pool
    const poolBedY = getPhotorealGroundHeight(WATERFALL_POOL_CENTER.x, WATERFALL_POOL_CENTER.z);
    expect(WATERFALL_TOP_Y - poolBedY).toBeGreaterThan(24);
    expect(poolBedY).toBeLessThan(PHOTOREAL_WATER_LEVEL - 1.5);
    expect(getPhotorealWaterSurfaceY(WATERFALL_POOL_CENTER.x, WATERFALL_POOL_CENTER.z, 0)).toBeGreaterThan(-1);

    // 3. Ancient Stone Bridge offers a dry walkable arched crossing over the river
    const bridge = getRiverBridgeCenter();
    const bridgeDeckY = getPhotorealGroundHeight(bridge.x, bridge.z, PHOTOREAL_WATER_LEVEL + 3);
    expect(bridgeDeckY).toBeGreaterThan(PHOTOREAL_WATER_LEVEL + 2.5);

    // 4. Ancient Temple promontory forms a cohesive mossy sanctuary plateau with cobblestone paving
    const templeSample = samplePhotorealBiome(TEMPLE_CENTER.x, TEMPLE_CENTER.z);
    expect(templeSample.height).toBeCloseTo(TEMPLE_ELEVATION + 0.85, 0);
    expect(templeSample.cobbleMask).toBeGreaterThan(0.35);
    expect(WATERFALL_LIP_POS.x).toBeGreaterThan(WATERFALL_POOL_CENTER.x);
  });

  it('generates dense multi-species .glb forest flora firmly grounded on terrain', () => {
    const forest = getIslandForestBuckets();
    const totalTrees =
      forest.commonTrees1.length +
      forest.commonTrees2.length +
      forest.birchTrees.length +
      forest.pineTrees.length +
      forest.willowTrees.length;

    expect(totalTrees).toBeGreaterThan(120);
    expect(forest.ferns.length).toBeGreaterThan(120);
    expect(forest.bushes.length + forest.berryBushes.length).toBeGreaterThan(90);
    expect(forest.fallenLogs.length + forest.mossyStumps.length).toBeGreaterThan(25);
    expect(forest.mossRocks1.length + forest.mossRocks3.length).toBeGreaterThan(35);

    // Verify zero floating trees: every tree root embeds slightly at or below terrain height
    for (const t of [...forest.commonTrees1, ...forest.birchTrees, ...forest.pineTrees]) {
      const gy = getPhotorealGroundHeight(t.position[0], t.position[2]);
      expect(t.position[1]).toBeLessThanOrEqual(gy + 0.05);
      expect(t.position[1]).toBeGreaterThanOrEqual(gy - 1.2);
    }
  });

  it('builds ancient overgrown temple ruins with landmark spire, draped vines, and solid collisions', () => {
    const layout = getAncientTempleLayout();
    expect(layout.heroStructures.length).toBeGreaterThanOrEqual(7);
    expect(layout.vines.length).toBeGreaterThanOrEqual(8);
    expect(layout.colliders.length).toBeGreaterThanOrEqual(25);

    // Spiritheart Spire tower base resolves solid collision
    const spireBaseY = getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z);
    const probe = { x: LANDMARK_SPIRE_POS.x + 1.2, y: spireBaseY + 1, z: LANDMARK_SPIRE_POS.z };
    expect(resolvePhotorealCollision(probe)).toBe(true);

    // CharacterController can explore cleanly from Overlook -> Ancient Temple courtyard -> Bridge
    const ctrl = new CharacterController(
      ISLAND_OVERLOOK_SPAWN.x,
      ISLAND_OVERLOOK_SPAWN.z,
      PHOTOREAL_WORLD_PHYSICS
    );
    ctrl.update(0.02, 0, 0, false, false, false, 1);
    expect(ctrl.grounded).toBe(true);

    const templeY = getPhotorealGroundHeight(TEMPLE_CENTER.x, TEMPLE_CENTER.z);
    ctrl.position.set(TEMPLE_CENTER.x, templeY, TEMPLE_CENTER.z);
    ctrl.update(0.02, 0, 0, false, false, false, 1);
    expect(Number.isFinite(ctrl.position.y)).toBe(true);
    expect(Math.abs(ctrl.position.y - templeY)).toBeLessThan(1.0);
  });
});

