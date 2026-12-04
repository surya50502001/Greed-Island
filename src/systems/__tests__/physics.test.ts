import { describe, expect, it } from 'vitest';
import { CharacterController } from '../../gameplay/character/CharacterController';
import { WATER_LEVEL } from '../../domain/world/island';
import {
  BRIDGE_CROSSINGS,
  HAMLET_PADS,
  ROCK_WORLD_SCALE,
  TREE_WORLD_SCALE,
  generateWorldProps,
  getCachedBenchmarkFlora,
  getGroundHeight,
  getMinRoadDistance,
  getTerrainHeight,
  getTerrainNormal,
} from '../../world/terrain';
import {
  countTownBuildings,
  generateTownArchitecture,
} from '../../world/townLayout';
import {
  AIR_DRAG_COEFF,
  computeFallDamage,
  EARTH_GRAVITY,
  WATER_FLOAT_OFFSET,
} from '../physicsConstants';
import {
  clampCameraAgainstColliders,
  resolveWorldCollision,
} from '../worldCollision';

describe('Real-world physics simulation', () => {
  it('enforces Earth gravity (9.81 m/s^2) with quadratic air drag and realistic fall-impact damage', () => {
    expect(EARTH_GRAVITY).toBeCloseTo(9.81, 2);
    const terminalVelocity = Math.sqrt(EARTH_GRAVITY / AIR_DRAG_COEFF);
    expect(terminalVelocity).toBeGreaterThan(45);
    expect(terminalVelocity).toBeLessThan(65);

    expect(computeFallDamage(5.0)).toBe(0);
    expect(computeFallDamage(11.5)).toBe(0);
    expect(computeFallDamage(18.0)).toBeGreaterThan(20);
  });

  it('executes a parabolic jump arc under 9.81 m/s^2 gravity and lands cleanly grounded', () => {
    const ctrl = new CharacterController(0, 0);
    const groundY = getGroundHeight(0, 0);
    expect(ctrl.position.y).toBeCloseTo(groundY, 3);

    // Hold Space to trigger jump anticipation (0.08s) -> takeoff (6.6 m/s)
    ctrl.setKey('Space', true);
    let maxHeight = ctrl.position.y;
    for (let i = 0; i < 6; i++) {
      ctrl.update(0.025, 0, 0, false, false, false, 1);
      maxHeight = Math.max(maxHeight, ctrl.position.y);
    }
    ctrl.setKey('Space', false);
    expect(ctrl.grounded).toBe(false);
    expect(ctrl.velocity.y).toBeGreaterThan(4.0);

    // Step through 2.0 seconds of flight & landing
    for (let i = 0; i < 80; i++) {
      ctrl.update(0.025, 0, 0, false, false, false, 1);
      maxHeight = Math.max(maxHeight, ctrl.position.y);
    }

    // Ideal height = 6.6^2 / (2 * 9.81) ~= 2.22m above ground
    expect(maxHeight - groundY).toBeGreaterThan(1.8);
    expect(maxHeight - groundY).toBeLessThan(2.5);
    expect(ctrl.grounded).toBe(true);
    expect(ctrl.position.y).toBeCloseTo(groundY, 3);
  });

  it('applies Archimedes buoyancy so characters float in deep water instead of sinking to the seabed', () => {
    // Deep ocean perimeter (inside ISLAND_RADIUS=960 boundary) where seabed is ~-5.2m and water is -1.6m
    const ctrl = new CharacterController(948, 0);
    ctrl.position.y = WATER_LEVEL - 2.4;

    let lastStep = ctrl.update(0.02, 0, 0, false, false, false, 1);
    for (let i = 0; i < 120; i++) {
      lastStep = ctrl.update(0.02, 0, 0, false, false, false, 1);
    }

    expect(lastStep.isSwimming).toBe(true);
    expect(lastStep.inWater).toBe(true);
    expect(lastStep.fallDamage).toBe(0);
    expect(ctrl.position.y).toBeGreaterThan(WATER_LEVEL - WATER_FLOAT_OFFSET - 0.35);
    expect(ctrl.position.y).toBeLessThan(WATER_LEVEL - WATER_FLOAT_OFFSET + 0.35);
  });

  it('computes unit terrain normals accurately on flat plazas vs steep slopes', () => {
    const flatN = getTerrainNormal(0, 0);
    expect(flatN.y).toBeGreaterThan(0.99);

    const slopeN = getTerrainNormal(420, -340);
    const len = Math.hypot(slopeN.x, slopeN.y, slopeN.z);
    expect(len).toBeCloseTo(1, 5);
    expect(slopeN.y).toBeLessThan(0.98);
  });

  it('resolves solid collisions against houses while leaving spawn, stone gate doorways, and high flight clear', () => {
    const groundCenter = getGroundHeight(0, 0);
    const spawnPos = { x: 0, y: groundCenter, z: 0 };
    expect(resolveWorldCollision(spawnPos)).toBe(false);

    // North Antokiba stone gate center roadway (x=0, z=-39) must remain passable
    const gatePos = { x: 0, y: getGroundHeight(0, -39), z: -39 };
    expect(resolveWorldCollision(gatePos)).toBe(false);

    // Walking inside Antokiba house (-18, -12) must push the player out along normal and cancel inward velocity
    const houseGround = getGroundHeight(-18, -12);
    const insideHouse = { x: -17.6, y: houseGround + 0.2, z: -11.5 };
    const vel = { x: 5, z: 5 };
    expect(resolveWorldCollision(insideHouse, vel)).toBe(true);
    expect(Math.hypot(insideHouse.x - -17.6, insideHouse.z - -11.5)).toBeGreaterThan(0.2);

    // Flying at y = +8m over a 4m tall stone wall passes unobstructed
    const overWall = { x: 38.5, y: groundCenter + 8.0, z: 0 };
    expect(resolveWorldCollision(overWall)).toBe(false);

    // Camera occlusion pulls camera out from inside the Antokiba house wall
    const anchor = { x: -12, y: houseGround + 1.45, z: -12 };
    const desiredCam = { x: -18, y: houseGround + 1.6, z: -12 };
    clampCameraAgainstColliders(anchor, desiredCam, 0.35);
    expect(desiredCam.x).toBeGreaterThan(-17.0);
  });

  it('sculpts walkable combat arenas, passable arena gates, and dry river bridge crossings', () => {
    // Grand Duel Colosseum (175, -140) center floor is flat, open, and unobstructed
    const colY = getGroundHeight(175, -140);
    expect(colY).toBeCloseTo(2.6, 1);
    expect(getTerrainNormal(175, -140).y).toBeGreaterThan(0.98);
    expect(resolveWorldCollision({ x: 175, y: colY, z: -140 })).toBe(false);

    // North Colosseum entrance gate (175, -168.5) remains passable
    expect(resolveWorldCollision({ x: 175, y: getGroundHeight(175, -168.5), z: -168.5 })).toBe(false);

    // Crimson Crucible (320, -280) & Sunken Ruins Arena (-290, -290) center floors are open
    expect(resolveWorldCollision({ x: 320, y: getGroundHeight(320, -280), z: -280 })).toBe(false);
    expect(resolveWorldCollision({ x: -290, y: getGroundHeight(-290, -290), z: -290 })).toBe(false);

    // All 3 river bridge crossings keep terrain pad dry while elevating walkable bridge deck
    for (const br of BRIDGE_CROSSINGS) {
      const padY = getTerrainHeight(br.x, br.z);
      const deckY = getGroundHeight(br.x, br.z);
      expect(padY).toBeGreaterThanOrEqual(2.19);
      expect(deckY).toBeCloseTo(padY + 0.66, 2);
      expect(deckY).toBeGreaterThan(WATER_LEVEL + 1.5);
      expect(resolveWorldCollision({ x: br.x, y: deckY, z: br.z })).toBe(false);
    }

    // Tree and rock colliders match World.tsx 1.45x / 1.2x scale multipliers
    const props = generateWorldProps();
    const firstTree = props.trees[0];
    const treeEdgeOffset = 0.45 * firstTree.scale * TREE_WORLD_SCALE + 0.1;
    expect(
      resolveWorldCollision({
        x: firstTree.x + treeEdgeOffset,
        y: firstTree.y + 0.5,
        z: firstTree.z,
      })
    ).toBe(true);
    const firstRock = props.rocks[0];
    const rockEdgeOffset = 1.0 * firstRock.scale * ROCK_WORLD_SCALE + 0.1;
    expect(
      resolveWorldCollision({
        x: firstRock.x + rockEdgeOffset,
        y: firstRock.y + 0.2,
        z: firstRock.z,
      })
    ).toBe(true);

    // Bridge side rails block walking off the bridge edge
    const arch = generateTownArchitecture();
    expect(countTownBuildings(arch)).toBeGreaterThanOrEqual(200);
    expect(arch.bridge.length).toBeGreaterThan(0);
    const sampleRail = arch.bridge[0].position;
    expect(
      resolveWorldCollision({ x: sampleRail[0], y: sampleRail[1] + 0.2, z: sampleRail[2] })
    ).toBe(true);

    // Roadside hamlet pads sit flat so no hamlet cottage floats
    for (const pad of HAMLET_PADS) {
      expect(getTerrainNormal(pad.x, pad.z).y).toBeGreaterThan(0.96);
    }

    // Dense 960m continent scatters 10,000+ GPU-instanced nature props
    const totalFlora =
      props.trees.length +
      props.bushes.length +
      props.grassTufts.length +
      props.flowers.length +
      props.plants.length +
      props.fallenLogs.length +
      props.rocks.length +
      props.ruinColumns.length;
    expect(totalFlora).toBeGreaterThanOrEqual(10000);

    // Dense benchmark corridor flora sits cleanly above water and clear of trade roads
    const benchFlora = getCachedBenchmarkFlora();
    expect(benchFlora.grassTufts.length).toBeGreaterThanOrEqual(3000);
    for (let i = 0; i < benchFlora.grassTufts.length; i += 250) {
      const g = benchFlora.grassTufts[i];
      expect(g.y).toBeGreaterThan(WATER_LEVEL + 1.0);
      expect(getMinRoadDistance(g.x, g.z)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('allows high-altitude flight well above the old 140m ceiling without hitting a hidden top wall', () => {
    const ctrl = new CharacterController(0, 0);
    ctrl.setKey('Space', true);
    ctrl.setKey('ShiftLeft', true);
    for (let i = 0; i < 420; i++) {
      ctrl.update(0.04, 0, 0, true, false, false, 1);
    }
    expect(ctrl.position.y).toBeGreaterThan(250);
  });
});
