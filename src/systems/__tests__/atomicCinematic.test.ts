import { describe, expect, it } from 'vitest';
import {
  atmosphereIntensityForState,
  buildAtomicUiSnapshot,
  CHARGE_SILENCE_START,
  cinematicCamera,
  detonationFlashForState,
  domainRemaining,
  DUR_CHARGING,
  DUR_DETONATION,
  DUR_DOMAIN,
  DUR_REVERTING,
  DUR_TRANSFORMATION,
  exposureBoostForState,
  getTransformSubPhase,
  isAtomicLifecycleActive,
  isCinematicLocked,
  isInChargeSilenceWindow,
  isShadowAttireVisible,
  makeAtomicCinState,
  tickAtomicCin,
} from '../AtomicCinematic';
import {
  resetAtomicEnvState,
  sharedAtomicDistortCenterUniform,
  sharedAtomicShockUniform,
} from '../../vfx/atomicEnvState';

describe('AtomicCinematic 9-phase state machine', () => {
  it('progresses sequentially through all 9 transformation sub-phases from left leg up to cloak & final pulse', () => {
    const state = makeAtomicCinState(0.5, 320, 1.3);

    // Phase 1: Left Leg (0.5s)
    tickAtomicCin(state, 0.55);
    const p1 = getTransformSubPhase(state);
    expect(p1.subPhase).toBe('leftLeg');
    expect(p1.phaseIndex).toBe(1);
    expect(p1.partReveals.leftBoot).toBeGreaterThan(0.2);
    expect(p1.partReveals.rightBoot).toBe(0);
    expect(p1.partReveals.pants).toBe(0);

    // Phase 2: Right Leg (1.75s)
    tickAtomicCin(state, 1.2);
    const p2 = getTransformSubPhase(state);
    expect(p2.subPhase).toBe('rightLeg');
    expect(p2.partReveals.leftBoot).toBe(1);
    expect(p2.partReveals.rightBoot).toBeGreaterThan(0.2);
    expect(p2.partReveals.longcoat).toBe(0);

    // Phase 3: Thighs & Waist (3.0s)
    tickAtomicCin(state, 1.25);
    const p3 = getTransformSubPhase(state);
    expect(p3.subPhase).toBe('thighsWaist');
    expect(p3.partReveals.pants).toBeGreaterThan(0.5);
    expect(p3.partReveals.belt).toBeGreaterThan(0);

    // Phase 4: Torso (4.4s)
    tickAtomicCin(state, 1.4);
    const p4 = getTransformSubPhase(state);
    expect(p4.subPhase).toBe('torso');
    expect(p4.partReveals.innerTunic).toBe(1);
    expect(p4.partReveals.longcoat).toBeGreaterThan(0.1);

    // Phase 5: Arms (5.8s)
    tickAtomicCin(state, 1.4);
    const p5 = getTransformSubPhase(state);
    expect(p5.subPhase).toBe('arms');
    expect(p5.partReveals.sleeves).toBeGreaterThan(0.7);
    expect(p5.partReveals.gloves).toBeGreaterThan(0);

    // Phase 6: Collar & Shoulders (6.95s)
    tickAtomicCin(state, 1.15);
    const p6 = getTransformSubPhase(state);
    expect(p6.subPhase).toBe('collarShoulders');
    expect(p6.partReveals.collarShoulders).toBeGreaterThan(0.3);

    // Phase 7: Head (8.0s)
    tickAtomicCin(state, 1.05);
    const p7 = getTransformSubPhase(state);
    expect(p7.subPhase).toBe('head');
    expect(p7.partReveals.headEnergy).toBeGreaterThan(0.5);

    // Phase 8: Hood & Cloak (9.0s)
    tickAtomicCin(state, 1.0);
    const p8Now = getTransformSubPhase(state);
    expect(p8Now.subPhase).toBe('hoodCloak');
    expect(p8Now.partReveals.hood).toBeGreaterThan(0.4);
    expect(p8Now.partReveals.cloak).toBeGreaterThan(0.15);

    // Phase 9: Final Reveal (10.0s)
    tickAtomicCin(state, 1.0);
    const p9 = getTransformSubPhase(state);
    expect(p9.subPhase).toBe('finalReveal');
    expect(p9.phaseIndex).toBe(9);
    expect(p9.partReveals.auraPulse).toBeGreaterThan(0.5);
    expect(p9.partReveals.cloak).toBe(1);
  });

  it('transitions through transformation -> charging -> detonation -> domain -> reverting -> idle with zero white-out flash', () => {
    const startYaw = 1.25;
    const state = makeAtomicCinState(startYaw, 320, 1.3);

    expect(state.phase).toBe('transformation');
    expect(isCinematicLocked(state)).toBe(true);
    expect(isAtomicLifecycleActive(state)).toBe(true);
    expect(isShadowAttireVisible(state)).toBe(true);

    // Complete 10.5s transformation
    const toCharge = tickAtomicCin(state, DUR_TRANSFORMATION + 0.05);
    expect(toCharge.enteredPhase).toBe('charging');
    expect(state.phase).toBe('charging');
    expect(isCinematicLocked(state)).toBe(true);

    // Verify 0.5s silence window inside 4s charging
    tickAtomicCin(state, 3.6);
    expect(isInChargeSilenceWindow(state)).toBe(true);
    expect(state.phaseElapsed).toBeGreaterThanOrEqual(CHARGE_SILENCE_START);

    // Enter 2s detonation phase
    const toDetonate = tickAtomicCin(state, DUR_CHARGING - 3.6 + 0.05);
    expect(toDetonate.enteredPhase).toBe('detonation');
    expect(state.phase).toBe('detonation');
    expect(isCinematicLocked(state)).toBe(true);
    expect(detonationFlashForState(state)).toBe(0);
    expect(exposureBoostForState(state)).toBe(0);

    // Multi-angle detonation camera pulls out smoothly while sweeping orbit angle
    const detEarlyCam = cinematicCamera(state);
    tickAtomicCin(state, 0.9);
    const detMidCam = cinematicCamera(state);
    expect(detMidCam.dist).toBeGreaterThan(detEarlyCam.dist);
    expect(detMidCam.orbitYaw).not.toBeCloseTo(detEarlyCam.orbitYaw, 2);

    // Enter 30s playable domain
    const toDomain = tickAtomicCin(state, DUR_DETONATION - 0.9);
    expect(toDomain.enteredPhase).toBe('domain');
    expect(state.phase).toBe('domain');
    expect(isCinematicLocked(state)).toBe(false);
    expect(domainRemaining(state)).toBeCloseTo(DUR_DOMAIN, 0);
    expect(cinematicCamera(state).active).toBe(false);
    expect(atmosphereIntensityForState(state)).toBe(1.0);

    // Verify atomic environment uniform reset helper restores idle state cleanly
    sharedAtomicShockUniform.value.set(64, 0.8, 0.5, 1.0);
    sharedAtomicDistortCenterUniform.value.set(0.3, 0.7);
    resetAtomicEnvState();
    expect(sharedAtomicShockUniform.value.toArray()).toEqual([-1, 0, 0, 0]);
    expect(sharedAtomicDistortCenterUniform.value.toArray()).toEqual([0.5, 0.5]);

    // Complete 30s domain -> 3s reverting -> idle
    const toRevert = tickAtomicCin(state, DUR_DOMAIN);
    expect(toRevert.enteredPhase).toBe('reverting');
    expect(state.phase).toBe('reverting');
    expect(isShadowAttireVisible(state)).toBe(true);

    const toIdle = tickAtomicCin(state, DUR_REVERTING + 0.05);
    expect(toIdle.enteredPhase).toBe('idle');
    expect(state.phase).toBe('idle');
    expect(isAtomicLifecycleActive(state)).toBe(false);
    expect(buildAtomicUiSnapshot(state)).toEqual({
      phase: 'idle',
      transformSubPhase: null,
      transformPhaseIndex: 0,
      domainRemaining: 0,
      flash: 0,
      atmosphereIntensity: 0,
      exposureBoost: 0,
    });
  });
});
