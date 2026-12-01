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

describe('AtomicCinematic procedural Sword-Sign & Release state machine', () => {
  it('progresses sequentially through drawStance -> swordSign -> sealLock with smooth signProgress and front 3/4 camera', () => {
    const startYaw = 2.6;
    const charYaw = 0.0;
    const state = makeAtomicCinState(startYaw, 320, 1.3, charYaw);

    expect(DUR_TRANSFORMATION).toBeCloseTo(3.4, 2);
    expect(DUR_CHARGING).toBeCloseTo(1.8, 2);
    expect(CHARGE_SILENCE_START).toBeCloseTo(1.3, 2);
    expect(DUR_REVERTING).toBeCloseTo(2.0, 2);

    // 1. drawStance (0.0 -> 0.7s)
    tickAtomicCin(state, 0.35);
    const p1 = getTransformSubPhase(state);
    expect(p1.subPhase).toBe('drawStance');
    expect(p1.phaseIndex).toBe(1);
    expect(p1.signProgress).toBe(0);

    // 2. swordSign (0.7 -> 2.65s)
    tickAtomicCin(state, 1.35); // t = 1.7s
    const p2 = getTransformSubPhase(state);
    expect(p2.subPhase).toBe('swordSign');
    expect(p2.phaseIndex).toBe(2);
    expect(p2.signProgress).toBeGreaterThan(0.35);
    expect(p2.signProgress).toBeLessThan(0.95);

    // 3. sealLock (2.65 -> 3.4s)
    tickAtomicCin(state, 1.3); // t = 3.0s
    const p3 = getTransformSubPhase(state);
    expect(p3.subPhase).toBe('sealLock');
    expect(p3.phaseIndex).toBe(3);
    expect(p3.signProgress).toBe(1);

    // Camera smoothly reaches front 3/4 framing (charYaw - 0.38) instead of behind caster
    tickAtomicCin(state, 0.39); // t = 3.39s
    const signEndCam = cinematicCamera(state);
    expect(signEndCam.active).toBe(true);
    expect(signEndCam.orbitYaw).toBeCloseTo(charYaw - 0.38, 2);
  });

  it('transitions through transformation -> charging -> detonation -> domain -> reverting -> idle with zero white-out flash', () => {
    const startYaw = 1.25;
    const state = makeAtomicCinState(startYaw, 320, 1.3, 0.15);

    expect(state.phase).toBe('transformation');
    expect(isCinematicLocked(state)).toBe(true);
    expect(isAtomicLifecycleActive(state)).toBe(true);
    expect(isShadowAttireVisible(state)).toBe(true);

    // Complete 3.4s transformation
    const toCharge = tickAtomicCin(state, DUR_TRANSFORMATION + 0.05);
    expect(toCharge.enteredPhase).toBe('charging');
    expect(state.phase).toBe('charging');
    expect(isCinematicLocked(state)).toBe(true);

    // Verify 0.5s silence window inside 1.8s charging (starts at 1.3s)
    tickAtomicCin(state, 1.45);
    expect(isInChargeSilenceWindow(state)).toBe(true);
    expect(state.phaseElapsed).toBeGreaterThanOrEqual(CHARGE_SILENCE_START);
    expect(atmosphereIntensityForState(state)).toBeGreaterThanOrEqual(0.9);

    // Enter 2s detonation phase
    const toDetonate = tickAtomicCin(state, DUR_CHARGING - 1.45 + 0.05);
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

    // Complete 30s domain -> 2s reverting -> idle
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
