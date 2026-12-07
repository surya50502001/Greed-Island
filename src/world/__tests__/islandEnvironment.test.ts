import { describe, expect, it } from 'vitest';
import { CharacterController } from '../../gameplay/character/CharacterController';
import { PHOTOREAL_WORLD_PHYSICS } from '../../systems/worldPhysics';
import {
  ISLAND_OVERLOOK_SPAWN,
  LANDMARK_SPIRE_POS,
  TEMPLE_CENTER,
  TEMPLE_ELEVATION,
  TEMPLE_FACING_YAW,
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

describe('Milestone 1 + Audit Fixes: Emerald Sanctum Island Environment', () => {
  it('sculpts a hugging waterfall cliff, deep plunge pool, multi-span bridge, and temple terrace', () => {
    const overlookY = getPhotorealGroundHeight(ISLAND_OVERLOOK_SPAWN.x, ISLAND_OVERLOOK_SPAWN.z);
    expect(overlookY).toBeGreaterThan(22);
    expect(resolvePhotorealCollision({ x: ISLAND_OVERLOOK_SPAWN.x, y: overlookY, z: ISLAND_OVERLOOK_SPAWN.z })).toBe(false);

    // Waterfall terraced cliff descends smoothly behind the curtain (no 17m hollow gap!)
    const lipY = getPhotorealGroundHeight(WATERFALL_LIP_POS.x, WATERFALL_LIP_POS.z);
    const midCliffY = getPhotorealGroundHeight(WATERFALL_LIP_POS.x - 3.0, WATERFALL_LIP_POS.z);
    const poolBedY = getPhotorealGroundHeight(WATERFALL_POOL_CENTER.x, WATERFALL_POOL_CENTER.z);
    expect(lipY).toBeGreaterThan(21);
    expect(midCliffY).toBeGreaterThan(8); // Hugs mid-cascade curtain cleanly!
    expect(WATERFALL_TOP_Y - poolBedY).toBeGreaterThan(24);
    expect(getPhotorealWaterSurfaceY(WATERFALL_POOL_CENTER.x, WATERFALL_POOL_CENTER.z, 0)).toBeGreaterThan(-1);

    // Multi-span Ancient Stone Bridge covers the full dry walkable deck
    const bridge = getRiverBridgeCenter();
    const bridgeDeckY = getPhotorealGroundHeight(bridge.x, bridge.z, PHOTOREAL_WATER_LEVEL + 3);
    expect(bridgeDeckY).toBeGreaterThan(PHOTOREAL_WATER_LEVEL + 2.5);
    const layout = getAncientTempleLayout();
    expect(layout.instancedByUrl['/models/landmarks/Bridge.glb']?.length).toBeGreaterThanOrEqual(7);

    // Entrance.glb is rotated +PI/2 so its opening faces the trail head-on
    const entrance = layout.heroStructures.find((h) => h.url.includes('Entrance.glb'))!;
    expect(entrance).toBeDefined();
    expect(entrance.rotation[1]).toBeCloseTo(TEMPLE_FACING_YAW + Math.PI * 0.5, 4);

    // Temple courtyard plateau
    const templeSample = samplePhotorealBiome(TEMPLE_CENTER.x, TEMPLE_CENTER.z);
    expect(templeSample.height).toBeCloseTo(TEMPLE_ELEVATION + 0.85, 0);
    expect(templeSample.cobbleMask).toBeGreaterThan(0.35);
  });

  it('grounds .glb forest flora with realistic grass/flower scales and solid tree collisions', () => {
    const forest = getIslandForestBuckets();
    const allTrees = [
      ...forest.commonTrees1,
      ...forest.commonTrees2,
      ...forest.birchTrees,
      ...forest.pineTrees,
      ...forest.willowTrees,
    ];
    expect(allTrees.length).toBeGreaterThan(120);
    expect(forest.ferns.length).toBeGreaterThan(100);

    // Realistic knee-high Grass & meadow Flowers (audit P1 fix!)
    for (const g of forest.grass) {
      const sy = Array.isArray(g.scale) ? g.scale[1] : g.scale ?? 1;
      expect(sy).toBeLessThanOrEqual(0.7);
    }
    for (const f of forest.flowers) {
      const sy = Array.isArray(f.scale) ? f.scale[1] : f.scale ?? 1;
      expect(sy).toBeLessThanOrEqual(0.65);
    }

    // Solid collision against `.glb` forest tree trunks (audit P1 fix!)
    const sampleTree = allTrees[0];
    const probe = {
      x: sampleTree.position[0] + 0.2,
      y: sampleTree.position[1] + 1.0,
      z: sampleTree.position[2],
    };
    expect(resolvePhotorealCollision(probe)).toBe(true);
  });

  it('resolves solid collisions on Bell_Tower spire footprint and supports smooth exploration', () => {
    const layout = getAncientTempleLayout();
    expect(layout.colliders.length).toBeGreaterThanOrEqual(25);

    // Bell_Tower footprint collider matches 5.6m radius (audit P1 fix!)
    const spireBaseY = getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z);
    const probe = { x: LANDMARK_SPIRE_POS.x + 4.8, y: spireBaseY + 1.0, z: LANDMARK_SPIRE_POS.z };
    expect(resolvePhotorealCollision(probe)).toBe(true);

    const ctrl = new CharacterController(
      ISLAND_OVERLOOK_SPAWN.x,
      ISLAND_OVERLOOK_SPAWN.z,
      PHOTOREAL_WORLD_PHYSICS
    );
    ctrl.update(0.02, 0, 0, false, false, false, 1);
    expect(ctrl.grounded).toBe(true);
  });
});
