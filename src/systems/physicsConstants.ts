/**
 * Real-world SI physics constants governing gravity, aerodynamic drag,
 * terrain slope traction/sliding, Archimedes buoyancy, and fall-impact damage.
 */
export const EARTH_GRAVITY = 9.81; // m/s^2
export const AIR_DRAG_COEFF = 0.0035; // quadratic drag (~52.9 m/s human terminal velocity)
export const MAX_WALKABLE_SLOPE_DEG = 38;
export const MAX_WALKABLE_NORMAL_Y = Math.cos((MAX_WALKABLE_SLOPE_DEG * Math.PI) / 180);

export const SAFE_FALL_SPEED = 11.5; // m/s (~6.7 m freefall)
export const FALL_DAMAGE_SCALE = 4.8;

export const SWIM_SUBMERSION_DEPTH = 0.95; // m below water surface to engage buoyancy
export const WATER_FLOAT_OFFSET = 1.18; // chest-deep buoyant equilibrium depth
export const BUOYANCY_STIFFNESS = 22.0;
export const WATER_VERTICAL_DAMPING = 5.5;

/** Computes kinetic impact damage upon hard ground landing. */
export function computeFallDamage(impactSpeed: number): number {
  if (impactSpeed <= SAFE_FALL_SPEED) return 0;
  return Math.min(95, Math.round((impactSpeed - SAFE_FALL_SPEED) * FALL_DAMAGE_SCALE));
}
