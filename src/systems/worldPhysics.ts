import { Vec3 } from '../domain/math/vec3';
import { ISLAND_RADIUS } from '../types/game';
import { getGroundHeight, getTerrainNormal, getWaterSurfaceY } from '../world/terrain';
import {
  clampCameraAgainstColliders,
  resolveWorldCollision,
} from './worldCollision';
import {
  ARENA_PLAYABLE_RADIUS,
  clampArenaCameraAgainstColliders,
  getArenaGroundHeight,
  getArenaTerrainNormal,
  resolveArenaCollision,
} from '../world/proceduralArena';
import {
  PHOTOREAL_WORLD_HALF_EXTENT,
  clampPhotorealCameraAgainstColliders,
  getPhotorealGroundHeight,
  getPhotorealTerrainNormal,
  getPhotorealWaterSurfaceY,
  resolvePhotorealCollision,
} from '../world/photorealWorld';

export interface WorldPhysicsProvider {
  maxRadius: number;
  getGroundHeight: (x: number, z: number, currentY?: number) => number;
  getTerrainNormal: (x: number, z: number, out?: Vec3) => Vec3;
  getWaterSurfaceY?: (x: number, z: number, timeSec: number) => number;
  resolveCollision: (
    pos: { x: number; y: number; z: number },
    vel?: { x: number; z: number },
    actorRadius?: number,
    actorHeight?: number
  ) => boolean;
  clampCameraAgainstColliders: (
    anchor: { x: number; y: number; z: number },
    camPos: { x: number; y: number; z: number },
    camRadius?: number
  ) => void;
}

export const ISLAND_WORLD_PHYSICS: WorldPhysicsProvider = {
  maxRadius: ISLAND_RADIUS - 5,
  getGroundHeight,
  getTerrainNormal,
  getWaterSurfaceY,
  resolveCollision: resolveWorldCollision,
  clampCameraAgainstColliders,
};

export const ARENA_WORLD_PHYSICS: WorldPhysicsProvider = {
  maxRadius: ARENA_PLAYABLE_RADIUS,
  getGroundHeight: getArenaGroundHeight,
  getTerrainNormal: getArenaTerrainNormal,
  resolveCollision: resolveArenaCollision,
  clampCameraAgainstColliders: clampArenaCameraAgainstColliders,
};

/** 1,000 km × 1,000 km procedural open-world continent physics provider (±500,000 m). */
export const PHOTOREAL_WORLD_PHYSICS: WorldPhysicsProvider = {
  maxRadius: PHOTOREAL_WORLD_HALF_EXTENT,
  getGroundHeight: getPhotorealGroundHeight,
  getTerrainNormal: getPhotorealTerrainNormal,
  getWaterSurfaceY: getPhotorealWaterSurfaceY,
  resolveCollision: resolvePhotorealCollision,
  clampCameraAgainstColliders: clampPhotorealCameraAgainstColliders,
};

