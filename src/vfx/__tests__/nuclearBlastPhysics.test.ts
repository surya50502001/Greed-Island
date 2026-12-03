import { afterEach, describe, expect, it } from 'vitest';
import { CharacterController } from '../../gameplay/character/CharacterController';
import { PHOTOREAL_WORLD_PHYSICS } from '../../systems/worldPhysics';
import {
  computeBlastOverpressure,
  computeSedovBlastRadius,
  computeSeismicWaveRadius,
  registerNuclearDetonation,
  resetNuclearBlastPhysics,
  samplePlayerNuclearReaction,
  stepNuclearDetonations,
} from '../nuclearBlastPhysics';

describe('Real Nuclear Blast & Seismic Wave Physics', () => {
  afterEach(() => {
    resetNuclearBlastPhysics();
  });

  it('expands horizontally via decelerating Sedov-Taylor shock scaling across hundreds of meters', () => {
    const r05 = computeSedovBlastRadius(0.5, 1.0);
    const r10 = computeSedovBlastRadius(1.0, 1.0);
    const r40 = computeSedovBlastRadius(4.0, 1.0);
    const r100 = computeSedovBlastRadius(10.0, 1.0);

    expect(r05).toBeGreaterThan(100);
    expect(r10).toBeGreaterThan(r05);
    expect(r40).toBeGreaterThan(340);
    expect(r100).toBeGreaterThan(540);

    // Real Sedov-Taylor deceleration: initial front velocity exceeds late velocity
    const vEarly = (r05 - 0) / 0.5;
    const vLate = (r100 - r40) / 6.0;
    expect(vEarly).toBeGreaterThan(vLate * 3);

    // Overpressure strictly attenuates with distance from hypocenter
    expect(computeBlastOverpressure(20, 1.0)).toBeGreaterThan(computeBlastOverpressure(160, 1.0));
  });

  it('delivers solid-earth seismic tremor BEFORE the airborne supersonic shockwave arrives', () => {
    registerNuclearDetonation(0, 26, 0, 1.0, 99999);
    const observer = { x: 150, y: 26, z: 0 };

    // At t = 0.36s: seismic wave (~158m) has arrived, airborne shock (~100m) has NOT arrived yet
    stepNuclearDetonations(0.36);
    expect(computeSeismicWaveRadius(0.36)).toBeGreaterThan(150);
    expect(computeSedovBlastRadius(0.36, 1.0)).toBeLessThan(150);

    const earlyReaction = samplePlayerNuclearReaction(observer);
    expect(earlyReaction.triggeredSeismicAudio).toBe(true);
    expect(earlyReaction.seismicJolt).toBeGreaterThan(0.3);
    expect(earlyReaction.triggeredShockAudio).toBe(false);
    expect(earlyReaction.impulseVx).toBe(0);

    // Advance to t = 0.85s: airborne shockwave passes 150m -> triggers pressure slam + outward impulse!
    stepNuclearDetonations(0.49);
    expect(computeSedovBlastRadius(0.85, 1.0)).toBeGreaterThan(150);

    const shockReaction = samplePlayerNuclearReaction(observer);
    expect(shockReaction.triggeredShockAudio).toBe(true);
    expect(shockReaction.shockSlam).toBeGreaterThan(0.4);
    expect(shockReaction.fovPunch).toBeGreaterThan(5);
    expect(shockReaction.impulseVx).toBeGreaterThan(4);
    expect(shockReaction.impulseVy).toBeGreaterThan(2);
  });

  it('physically launches CharacterController radially outward and lands cleanly under Earth gravity', () => {
    const blastX = 180;
    const blastZ = 220;
    const ctrl = new CharacterController(blastX + 45, blastZ, PHOTOREAL_WORLD_PHYSICS);
    const startX = ctrl.position.x;

    registerNuclearDetonation(blastX, ctrl.position.y, blastZ, 1.0, 99999);
    stepNuclearDetonations(0.45);
    const reaction = samplePlayerNuclearReaction(ctrl.position);

    expect(reaction.impulseVx).toBeGreaterThan(8);
    ctrl.applyExternalImpulse(reaction.impulseVx, reaction.impulseVy, reaction.impulseVz);
    expect(ctrl.grounded).toBe(false);

    for (let i = 0; i < 140; i++) {
      ctrl.update(0.025, 0, 0, false, false, false, 1);
    }

    expect(ctrl.position.x).toBeGreaterThan(startX + 4.0);
    expect(ctrl.grounded).toBe(true);
  });
});

