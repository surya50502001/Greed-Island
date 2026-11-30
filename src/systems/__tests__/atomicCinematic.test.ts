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
  isAtomicLifecycleActive,
  isCinematicLocked,
  isInChargeSilenceWindow,
  isShadowAttireVisible,
  makeAtomicCinState,
  sweepHeightForState,
  tickAtomicCin,
} from '../AtomicCinematic';

describe('AtomicCinematic state machine', () => {
  it('transitions cleanly through idle -> transformation -> charging -> detonation -> domain -> reverting -> idle with exact durations', () => {
    const startYaw = 1.25;
    const state = makeAtomicCinState(startYaw, 320, 1.3);

    expect(state.phase).toBe('transformation');
    expect(isCinematicLocked(state)).toBe(true);
    expect(isAtomicLifecycleActive(state)).toBe(true);
    expect(isShadowAttireVisible(state)).toBe(true);

    // Step across 10s transformation in variable delta-time chunks (frame-rate independent)
    for (let i = 0; i < 99; i++) {
      const { enteredPhase } = tickAtomicCin(state, 0.1);
      expect(enteredPhase).toBeNull();
      expect(state.phase).toBe('transformation');
    }
    const toCharge = tickAtomicCin(state, 0.11);
    expect(toCharge.enteredPhase).toBe('charging');
    expect(state.phase).toBe('charging');
    expect(isCinematicLocked(state)).toBe(true);

    // Verify 0.5s silence window inside 4s charging phase (3.5s -> 4.0s)
    tickAtomicCin(state, 3.0);
    expect(isInChargeSilenceWindow(state)).toBe(false);
    tickAtomicCin(state, 0.6);
    expect(state.phase).toBe('charging');
    expect(isInChargeSilenceWindow(state)).toBe(true);
    expect(state.phaseElapsed).toBeGreaterThanOrEqual(CHARGE_SILENCE_START);

    // Enter 2s detonation phase at t = 14s
    const toDetonate = tickAtomicCin(state, 0.45);
    expect(toDetonate.enteredPhase).toBe('detonation');
    expect(state.phase).toBe('detonation');
    expect(isCinematicLocked(state)).toBe(true);
    expect(detonationFlashForState(state)).toBeGreaterThan(0.2);
    expect(exposureBoostForState(state)).toBeGreaterThan(0.2);

    // Enter 30s domain phase at t = 16s: player regains full control
    const toDomain = tickAtomicCin(state, DUR_DETONATION);
    expect(toDomain.enteredPhase).toBe('domain');
    expect(state.phase).toBe('domain');
    expect(isCinematicLocked(state)).toBe(false);
    expect(isAtomicLifecycleActive(state)).toBe(true);
    expect(isShadowAttireVisible(state)).toBe(true);
    expect(domainRemaining(state)).toBeCloseTo(DUR_DOMAIN, 0);
    expect(cinematicCamera(state).active).toBe(false);
    expect(atmosphereIntensityForState(state)).toBe(1.0);

    // After exact 30s domain -> enter 3s reverting phase while attire remains visible for reverse reveal
    const toRevert = tickAtomicCin(state, DUR_DOMAIN);
    expect(toRevert.enteredPhase).toBe('reverting');
    expect(state.phase).toBe('reverting');
    expect(isCinematicLocked(state)).toBe(false);
    expect(isShadowAttireVisible(state)).toBe(true);
    expect(domainRemaining(state)).toBe(0);

    // Mid-reversion: sweep height is descending and atmosphere fades smoothly
    tickAtomicCin(state, DUR_REVERTING * 0.5);
    expect(sweepHeightForState(state)).toBeLessThan(2.0);
    expect(sweepHeightForState(state)).toBeGreaterThan(0.3);
    expect(atmosphereIntensityForState(state)).toBeLessThan(0.9);
    expect(atmosphereIntensityForState(state)).toBeGreaterThan(0.1);

    // Complete reversion -> idle
    const toIdle = tickAtomicCin(state, DUR_REVERTING * 0.5 + 0.05);
    expect(toIdle.enteredPhase).toBe('idle');
    expect(state.phase).toBe('idle');
    expect(isAtomicLifecycleActive(state)).toBe(false);
    expect(isShadowAttireVisible(state)).toBe(false);
    expect(atmosphereIntensityForState(state)).toBe(0);
    expect(buildAtomicUiSnapshot(state)).toEqual({
      phase: 'idle',
      domainRemaining: 0,
      flash: 0,
      atmosphereIntensity: 0,
      exposureBoost: 0,
    });
  });

  it('performs a full 360-degree camera orbit starting zoomed at boots and rising to hood over 10s', () => {
    const startYaw = 0.7;
    const state = makeAtomicCinState(startYaw);

    const startCam = cinematicCamera(state);
    expect(startCam.active).toBe(true);
    expect(startCam.orbitYaw).toBeCloseTo(startYaw, 4);
    expect(startCam.lookAtHeight).toBeLessThan(0.4); // starts low near feet/boots
    expect(startCam.dist).toBeLessThan(1.9); // close-up zoom
    expect(sweepHeightForState(state)).toBeLessThan(0);

    // Midpoint (5s)
    tickAtomicCin(state, DUR_TRANSFORMATION * 0.5);
    const midCam = cinematicCamera(state);
    expect(midCam.orbitYaw - startYaw).toBeCloseTo(Math.PI, 2);
    expect(midCam.lookAtHeight).toBeGreaterThan(0.7);
    expect(sweepHeightForState(state)).toBeGreaterThan(0.8);

    // End of transformation (~9.99s): full 360° orbit completed & hood revealed
    tickAtomicCin(state, DUR_TRANSFORMATION * 0.499);
    const endCam = cinematicCamera(state);
    expect(endCam.orbitYaw - startYaw).toBeCloseTo(Math.PI * 2, 2);
    expect(endCam.lookAtHeight).toBeGreaterThan(1.45);
    expect(sweepHeightForState(state)).toBeGreaterThan(2.2);

    // Pull back during charging to frame full body + magic circle + spherical barrier
    tickAtomicCin(state, 0.02 + DUR_CHARGING * 0.75);
    expect(state.phase).toBe('charging');
    const chargeCam = cinematicCamera(state);
    expect(chargeCam.active).toBe(true);
    expect(chargeCam.dist).toBeGreaterThan(6.0);
  });

  it('decays detonation flash smoothly so screen is never permanently blinded', () => {
    const state = makeAtomicCinState(0);
    tickAtomicCin(state, DUR_TRANSFORMATION + DUR_CHARGING + 0.08);
    expect(state.phase).toBe('detonation');
    const peakFlash = detonationFlashForState(state);
    expect(peakFlash).toBeGreaterThan(0.8);
    expect(peakFlash).toBeLessThanOrEqual(0.95);

    tickAtomicCin(state, 1.3);
    expect(detonationFlashForState(state)).toBe(0);
    expect(exposureBoostForState(state)).toBe(0);
  });
});

