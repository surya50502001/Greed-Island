import * as THREE from 'three';

/**
 * Shared zero-allocation Atomic & Igris Wrath environment reaction uniforms consumed across
 * CombatVFX, InstancedGLB foliage, PhotorealProceduralWorld, WorldAtmosphere sky/lights, and
 * CinematicPostProcessing distortion without triggering React re-renders.
 */
export const sharedAtomicOriginUniform = {
  value: new THREE.Vector3(),
};

/**
 * x = radial blast distance in meters (-1 when inactive)
 * y = detonation shock intensity (0..1)
 * z = charge convergence tension (0..1)
 * w = sustained shadow domain intensity (0..1)
 */
export const sharedAtomicShockUniform = {
  value: new THREE.Vector4(-1, 0, 0, 0),
};

/** Screen-space UV [0..1, 0..1] of the active Atomic core for radial atmospheric distortion. */
export const sharedAtomicDistortCenterUniform = {
  value: new THREE.Vector2(0.5, 0.5),
};

/** World-space epicenter of the active Igris Wrath Furnace blast. */
export const sharedIgrisOriginUniform = {
  value: new THREE.Vector3(),
};

/**
 * x = radial furnace blast wave distance in meters (-1 when inactive)
 * y = sustained 75s+ environmental sky / volcanic storm intensity (0..1) — active while charging, firing, and >= 1 min aftermath
 * z = active bow charge & arrow-in-flight heat tension (0..1)
 * w = peak detonation flash/concussion impulse (0..1)
 */
export const sharedIgrisFurnaceUniform = {
  value: new THREE.Vector4(-1, 0, 0, 0),
};

/**
 * x = normalized active pillar eruption progress (0..1, 0 when pillar done)
 * y = sustained 75s+ atmospheric storm & ashfall intensity (0..1)
 * z = camera pullback / framing blend (0..1)
 * w = impact shake pulse (0..1)
 */
export const sharedIgrisCataclysmUniform = {
  value: new THREE.Vector4(0, 0, 0, 0),
};

/** Whether an Igris Wrath arrow is currently streaking through the air (bridges bow release -> impact without sky drop). */
export const sharedIgrisArrowInFlightState = {
  active: false,
  charge01: 0,
};

export const MAX_SHADER_CRATERS = 4;

/**
 * Per-crater world geometry for up to 4 simultaneous carved blast craters:
 *  x = centerX, y = centerZ, z = physical crater bowl radius (0 = unused), w = environmental scorch radius
 */
export const sharedIgrisCraterGeomUniform = {
  value: [
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
  ],
};

/**
 * Per-crater live thermal & scorch state matching `sharedIgrisCraterGeomUniform`:
 *  x = scorched earth & ash crust intensity (0..1)
 *  y = molten magma fissure glow intensity (0..1, holds > 60s)
 *  z = carved crater depth in meters
 *  w = crater age in seconds
 */
export const sharedIgrisCraterStateUniform = {
  value: [
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
    new THREE.Vector4(0, 0, 0, 0),
  ],
};

export function resetAtomicEnvState(): void {
  sharedAtomicShockUniform.value.set(-1, 0, 0, 0);
  sharedAtomicDistortCenterUniform.value.set(0.5, 0.5);
  sharedIgrisFurnaceUniform.value.set(-1, 0, 0, 0);
  sharedIgrisCataclysmUniform.value.set(0, 0, 0, 0);
  sharedIgrisArrowInFlightState.active = false;
  sharedIgrisArrowInFlightState.charge01 = 0;
  for (let i = 0; i < MAX_SHADER_CRATERS; i++) {
    sharedIgrisCraterGeomUniform.value[i].set(0, 0, 0, 0);
    sharedIgrisCraterStateUniform.value[i].set(0, 0, 0, 0);
  }
}
