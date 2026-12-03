import { beforeEach, describe, expect, it } from 'vitest';
import {
  STONE_NEAR_CELL_SIZE,
  TREE_NEAR_CELL_SIZE,
  drainPropHitBursts,
  getPropState,
  resetDestructibleProps,
  tickDestructibleProps,
  type PropHitBurstEvent,
} from '../destructibleProps';
import {
  createAlpinePineCrownGeometry,
  createAlpinePineTrunkGeometry,
  createAncientElderCrownGeometry,
  createAncientElderTrunkGeometry,
  createAngularCragGeometry,
  createColossalMonolithGeometry,
  createColossalRedwoodCrownGeometry,
  createColossalRedwoodTrunkGeometry,
  createFlatSlabGeometry,
  createMossyBoulderGeometry,
  createOakCrownGeometry,
  createOakTrunkGeometry,
  createSplinteredStumpGeometry,
} from '../nprNatureGeometry';
import {
  STONE_CELL_SALT,
  TREE_CELL_SALT,
  damageWorldPropsInRadius,
  damageWorldPropsInSegment,
  findBlockingWorldProp,
  resolvePhotorealCollision,
  sampleCellStone,
  sampleCellTree,
} from '../photorealWorld';

describe('Multi-Variant Enormous NPR Trees, Stones, and Hidden Destructibility', () => {
  beforeEach(() => {
    resetDestructibleProps();
  });

  it('spawns all 4 distinct tree species and all 4 stone types with dramatic colossal landmark sizes', () => {
    const seenTreeVariants = new Set<string>();
    const seenStoneVariants = new Set<string>();
    let maxTreeHeight = 0;
    let minTreeHeight = Infinity;
    let maxStoneHeight = 0;
    let minStoneHeight = Infinity;

    for (let cz = -24; cz <= 36; cz++) {
      for (let cx = -24; cx <= 24; cx++) {
        const tree = sampleCellTree(cx, cz, TREE_NEAR_CELL_SIZE, TREE_CELL_SALT);
        if (tree) {
          seenTreeVariants.add(tree.variant);
          maxTreeHeight = Math.max(maxTreeHeight, tree.height);
          minTreeHeight = Math.min(minTreeHeight, tree.height);
        }

        const stone = sampleCellStone(cx, cz, STONE_NEAR_CELL_SIZE, STONE_CELL_SALT);
        if (stone) {
          seenStoneVariants.add(stone.variant);
          maxStoneHeight = Math.max(maxStoneHeight, stone.height);
          minStoneHeight = Math.min(minStoneHeight, stone.height);
        }
      }
    }

    expect(seenTreeVariants.has('oak')).toBe(true);
    expect(seenTreeVariants.has('ancient_elder')).toBe(true);
    expect(seenTreeVariants.has('alpine_pine')).toBe(true);
    expect(seenTreeVariants.has('colossal_redwood')).toBe(true);
    expect(seenStoneVariants.has('mossy_boulder')).toBe(true);
    expect(seenStoneVariants.has('angular_crag')).toBe(true);
    expect(seenStoneVariants.has('flat_slab')).toBe(true);
    expect(seenStoneVariants.has('colossal_monolith')).toBe(true);

    // Enormous giant groves & megalith rocks dramatically exceed standard prop dimensions
    expect(maxTreeHeight).toBeGreaterThan(26);
    expect(minTreeHeight).toBeLessThan(12);
    expect(maxStoneHeight).toBeGreaterThan(12);
    expect(minStoneHeight).toBeLessThan(3);
  });

  it('tracks hidden damage on trees & stones, emits physical bursts, removes collision when destroyed, and advances falling state', () => {
    let targetTree = null;
    for (let cz = -20; cz <= 20 && !targetTree; cz++) {
      for (let cx = -20; cx <= 20 && !targetTree; cx++) {
        const candidate = sampleCellTree(cx, cz, TREE_NEAR_CELL_SIZE, TREE_CELL_SALT);
        if (candidate && candidate.scale < 1.8) {
          targetTree = candidate;
        }
      }
    }
    expect(targetTree).not.toBeNull();
    const tree = targetTree!;

    // Solid trunk blocks player before destruction
    const actorInsideTree = {
      x: tree.x + tree.colliderRadius * 0.4,
      y: tree.y + 1.0,
      z: tree.z,
    };
    expect(resolvePhotorealCollision(actorInsideTree, undefined, 0.45)).toBe(true);

    // Partial sword hit damages silently (updates damageRatio & wobble without breaking yet)
    const hitSet = new Set<string>();
    const partialRes = damageWorldPropsInSegment(
      tree.x - 1.2,
      tree.y + 1.2,
      tree.z,
      tree.x + 1.2,
      tree.y + 1.2,
      tree.z,
      0.8,
      25,
      hitSet,
      false
    );
    expect(partialRes.hitCount).toBeGreaterThanOrEqual(1);
    const stAfterHit = getPropState(tree.id);
    expect(stAfterHit).toBeDefined();
    expect(stAfterHit!.damageRatio).toBeGreaterThan(0);
    expect(stAfterHit!.wobble).toBeGreaterThan(0);
    expect(stAfterHit!.destroyed).toBe(false);

    // Drain burst queue -> emits wood chip burst
    const bursts: PropHitBurstEvent[] = [];
    expect(drainPropHitBursts(bursts)).toBeGreaterThanOrEqual(1);
    expect(bursts.some((b) => b.kind === 'tree' && !b.destroyed)).toBe(true);

    // Lethal blow fells the tree & removes solid collision immediately
    const lethalRes = damageWorldPropsInRadius(tree.x, tree.y + 1.0, tree.z, 2.0, 5000, {
      heavy: true,
    });
    expect(lethalRes.destroyedCount).toBeGreaterThanOrEqual(1);
    const stDestroyed = getPropState(tree.id)!;
    expect(stDestroyed.destroyed).toBe(true);
    expect(stDestroyed.hp).toBe(0);

    // Advance felling animation to completion
    for (let i = 0; i < 30; i++) tickDestructibleProps(0.04);
    expect(getPropState(tree.id)!.fallProgress).toBe(1);

    // Collision is gone where the tree stood
    const actorPostDestroy = { x: tree.x, y: tree.y + 1.0, z: tree.z };
    expect(resolvePhotorealCollision(actorPostDestroy, undefined, 0.45)).toBe(false);

    // Same full destructibility & collision removal verification for stones
    let targetStone = null;
    for (let cz = -20; cz <= 20 && !targetStone; cz++) {
      for (let cx = -20; cx <= 20 && !targetStone; cx++) {
        const st = sampleCellStone(cx, cz, STONE_NEAR_CELL_SIZE, STONE_CELL_SALT);
        if (st && st.variant !== 'flat_slab') {
          targetStone = st;
        }
      }
    }
    expect(targetStone).not.toBeNull();
    const stone = targetStone!;

    expect(findBlockingWorldProp(stone.x, stone.y + 0.5, stone.z, 0.6)?.id).toBe(stone.id);
    const stonePos = { x: stone.x + stone.colliderRadius * 0.45, y: stone.y + 0.6, z: stone.z };
    expect(resolvePhotorealCollision(stonePos, undefined, 0.45)).toBe(true);

    damageWorldPropsInRadius(stone.x, stone.y + 0.6, stone.z, 2.5, 99999, { heavy: true });
    expect(getPropState(stone.id)?.destroyed).toBe(true);
    expect(findBlockingWorldProp(stone.x, stone.y + 0.5, stone.z, 0.6)).toBeNull();
    expect(
      resolvePhotorealCollision({ x: stone.x, y: stone.y + 0.6, z: stone.z }, undefined, 0.45)
    ).toBe(false);
  });

  it('constructs valid indexed procedural geometries for all tree trunks, canopies, stumps, and stones', () => {
    const builders = [
      createOakTrunkGeometry,
      createOakCrownGeometry,
      createAncientElderTrunkGeometry,
      createAncientElderCrownGeometry,
      createAlpinePineTrunkGeometry,
      createAlpinePineCrownGeometry,
      createColossalRedwoodTrunkGeometry,
      createColossalRedwoodCrownGeometry,
      createSplinteredStumpGeometry,
      createMossyBoulderGeometry,
      createAngularCragGeometry,
      createFlatSlabGeometry,
      createColossalMonolithGeometry,
    ];
    for (const build of builders) {
      const geo = build();
      expect(geo.attributes.position.count).toBeGreaterThan(20);
      expect(geo.attributes.normal.count).toBe(geo.attributes.position.count);
      expect(geo.attributes.color.count).toBe(geo.attributes.position.count);
      expect(geo.attributes.uv.count).toBe(geo.attributes.position.count);
      expect(geo.index).not.toBeNull();
      expect(geo.index!.count).toBeGreaterThan(30);
      geo.dispose();
    }
  });
});

