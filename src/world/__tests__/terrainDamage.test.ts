import { afterEach, describe, expect, it } from 'vitest';
import { CharacterController } from '../../gameplay/character/CharacterController';
import { PHOTOREAL_WORLD_PHYSICS } from '../../systems/worldPhysics';
import {
  sharedIgrisCraterGeomUniform,
  sharedIgrisCraterStateUniform,
} from '../../vfx/atomicEnvState';
import {
  getPhotorealGroundHeight,
  getPhotorealTerrainNormal,
  sampleCellTree,
} from '../photorealWorld';
import { getArenaGroundHeight } from '../proceduralArena';
import { getGroundHeight } from '../terrain';
import {
  IGRIS_ENV_AFTERMATH_HOLD_SEC,
  IGRIS_ENV_AFTERMATH_TOTAL_SEC,
  carveIgrisTerrainCrater,
  getTerrainDamageRevision,
  resetTerrainDamage,
  sampleTerrainBlastFlora,
  tickTerrainDamage,
} from '../terrainDamage';

describe('Igris Wrath Real Terrain Damage & 1m+ Environmental Aftermath', () => {
  afterEach(() => {
    resetTerrainDamage();
  });

  it('carves a real sunken caldera bowl and raised ejecta rim across world heightmaps', () => {
    const x = 18;
    const z = 12;
    const beforePhotoreal = getPhotorealGroundHeight(x, z);
    const beforeIsland = getGroundHeight(x, z);
    const beforeArena = getArenaGroundHeight(x, z);
    const revBefore = getTerrainDamageRevision();

    const crater = carveIgrisTerrainCrater(x, z, 1.0);
    expect(getTerrainDamageRevision()).toBeGreaterThan(revBefore);
    expect(crater.craterRadius).toBeGreaterThanOrEqual(36);
    expect(crater.scorchRadius).toBeGreaterThanOrEqual(260);

    const afterCenter = getPhotorealGroundHeight(x, z);
    expect(beforePhotoreal - afterCenter).toBeGreaterThan(8.0);
    expect(beforeIsland - getGroundHeight(x, z)).toBeGreaterThan(8.0);
    expect(beforeArena - getArenaGroundHeight(x, z)).toBeGreaterThan(6.5);

    // Uplifted shattered rim peaks cleanly near ~1.02 * R
    let foundRaisedRim = false;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
      const rx = x + Math.cos(a) * crater.craterRadius * 1.02;
      const rz = z + Math.sin(a) * crater.craterRadius * 1.02;
      resetTerrainDamage();
      const baseRimY = getPhotorealGroundHeight(rx, rz);
      carveIgrisTerrainCrater(x, z, 1.0);
      const afterRimY = getPhotorealGroundHeight(rx, rz);
      if (afterRimY > baseRimY + 1.0) {
        foundRaisedRim = true;
        break;
      }
    }
    expect(foundRaisedRim).toBe(true);
  });

  it('keeps carved valley craters dry (no phantom swimming) and walkable for CharacterController', () => {
    // Low forest valley floor inside the 300m basin far from the river and mountain rim
    const vx = 110;
    const vz = 120;
    carveIgrisTerrainCrater(vx, vz, 1.0);

    const craterFloorY = getPhotorealGroundHeight(vx, vz);
    // Even when a deep crater carves below y = 0 on dry land, player must NOT enter water/swimming
    const ctrl = new CharacterController(vx, vz, PHOTOREAL_WORLD_PHYSICS);
    const step = ctrl.update(0.02, 0, 0, false, false, false, 1);
    expect(ctrl.position.y).toBeCloseTo(craterFloorY, 1);
    expect(step.inWater).toBe(false);
    expect(step.isSwimming).toBe(false);

    // Crater floor & inner walls remain walkable so players never get stuck inside craters
    const floorNormal = getPhotorealTerrainNormal(vx, vz);
    expect(floorNormal.y).toBeGreaterThan(0.85);
  });

  it('vaporizes trees and wildflowers inside the crater core and tilts/chars outer shockwave trees', () => {
    // Find an existing forested valley cell first
    let targetCx = 10;
    let targetCz = 16;
    let baseTree = sampleCellTree(targetCx, targetCz, 14, 1);
    for (let cz = 8; cz <= 26 && !baseTree; cz++) {
      for (let cx = 4; cx <= 20 && !baseTree; cx++) {
        const candidate = sampleCellTree(cx, cz, 14, 1);
        if (candidate) {
          targetCx = cx;
          targetCz = cz;
          baseTree = candidate;
        }
      }
    }
    expect(baseTree).not.toBeNull();

    // Carve crater directly on that tree -> tree is vaporized!
    const crater = carveIgrisTerrainCrater(baseTree!.x, baseTree!.z, 1.0);
    expect(sampleCellTree(targetCx, targetCz, 14, 1)).toBeNull();
    expect(sampleTerrainBlastFlora(baseTree!.x, baseTree!.z, true).obliterated).toBe(true);

    // Inner blast ring (~1.35 * R): tree leaves stripped -> snapped charred trunk!
    const strippedSample = sampleTerrainBlastFlora(
      baseTree!.x + crater.craterRadius * 1.35,
      baseTree!.z,
      false
    );
    expect(strippedSample.obliterated).toBe(false);
    expect(strippedSample.crownStripped).toBe(true);
    expect(strippedSample.leanAngle).toBeGreaterThan(0.35);

    // Outer shockwave ring (~2.0 * R): charred canopy leaning radially outward
    const ringSample = sampleTerrainBlastFlora(
      baseTree!.x + crater.craterRadius * 2.0,
      baseTree!.z,
      false
    );
    expect(ringSample.obliterated).toBe(false);
    expect(ringSample.crownStripped).toBe(false);
    expect(ringSample.scorchFactor).toBeGreaterThan(0.5);
    expect(ringSample.leanAngle).toBeGreaterThan(0.3);
    expect(ringSample.pushDirX).toBeGreaterThan(0.95);
  });

  it('sustains the environmental storm & molten crater state for over a full minute (>= 60s)', () => {
    expect(IGRIS_ENV_AFTERMATH_HOLD_SEC).toBeGreaterThanOrEqual(60);
    expect(IGRIS_ENV_AFTERMATH_TOTAL_SEC).toBeGreaterThan(70);

    carveIgrisTerrainCrater(40, -30, 0.9);
    expect(sharedIgrisCraterGeomUniform.value[0].z).toBeGreaterThan(25);

    // Advance 61 seconds (> 1 full minute): environmental aftermath & molten lava must STILL be strong!
    const at61s = tickTerrainDamage(61.0);
    expect(at61s.aftermathEnvIntensity).toBeGreaterThan(0.85);
    expect(at61s.maxMoltenHeat).toBeGreaterThan(0.82);
    expect(sharedIgrisCraterStateUniform.value[0].y).toBeGreaterThan(0.82);

    // Advance past 80s total: storm sky clears cleanly while permanent physical crater & scorched scar remain
    const at81s = tickTerrainDamage(20.0);
    expect(at81s.aftermathEnvIntensity).toBe(0);
    expect(sharedIgrisCraterStateUniform.value[0].x).toBeGreaterThan(0.9);
  });
});

