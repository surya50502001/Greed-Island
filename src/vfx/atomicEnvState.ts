import * as THREE from 'three';

/**
 * Shared zero-allocation Atomic environment reaction uniforms consumed across
 * CombatVFX, InstancedGLB foliage, WorldAtmosphere sky/lights, and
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
 * y = sustained 10s+ furnace inferno / storm intensity (0..1)
 * z = active bow charge heat glow (0..1)
 * w = peak detonation flash/concussion impulse (0..1)
 */
export const sharedIgrisFurnaceUniform = {
  value: new THREE.Vector4(-1, 0, 0, 0),
};

/**
 * x = normalized cataclysm progress (0..1, 0 when inactive)
 * y = atmospheric storm & vortex crown intensity (0..1)
 * z = camera pullback / framing blend (0..1)
 * w = impact shake pulse (0..1)
 */
export const sharedIgrisCataclysmUniform = {
  value: new THREE.Vector4(0, 0, 0, 0),
};

export function resetAtomicEnvState(): void {
  sharedAtomicShockUniform.value.set(-1, 0, 0, 0);
  sharedAtomicDistortCenterUniform.value.set(0.5, 0.5);
  sharedIgrisFurnaceUniform.value.set(-1, 0, 0, 0);
  sharedIgrisCataclysmUniform.value.set(0, 0, 0, 0);
}
