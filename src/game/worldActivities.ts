import { GreedCardId } from './cardsCatalog';
import {
  CAMPFIRE_OUTPOST_POS,
  LANDMARK_SPIRE_POS,
  TEMPLE_CENTER,
  TEMPLE_FACING_YAW,
  WATERFALL_GROTTO_POS,
  WATERFALL_POOL_CENTER,
  getRiverBridgeCenter,
} from '../world/islandEnvironment';
import { getPhotorealGroundHeight } from '../world/photorealWorld';

/**
 * worldActivities.ts — Handcrafted Island Secrets, Card Caches, 3-Brazier Temple Puzzle & Sky-Ring Glide Trial
 */

export interface WorldCardCacheSpec {
  id: string;
  cardId: GreedCardId;
  label: string;
  x: number;
  y: number;
  z: number;
}

export interface TempleBrazierSpec {
  index: 0 | 1 | 2;
  label: string;
  x: number;
  y: number;
  z: number;
}

export interface SkyGlideRingSpec {
  index: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
}

let cachedCaches: ReadonlyArray<WorldCardCacheSpec> | null = null;
let cachedBraziers: ReadonlyArray<TempleBrazierSpec> | null = null;

export function getWorldCardCaches(): ReadonlyArray<WorldCardCacheSpec> {
  if (cachedCaches) return cachedCaches;
  const bridge = getRiverBridgeCenter();
  const spireBaseY = getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z);

  const raw: Array<{ id: string; cardId: GreedCardId; label: string; x: number; z: number; yOffset?: number; fixedY?: number }> = [
    {
      id: 'cache_overlook_cleave',
      cardId: 'crimson_cleave',
      label: 'Overlook Trail Card',
      x: 4.5,
      z: 19.5,
    },
    {
      id: 'cache_campfire_sight',
      cardId: 'spirit_sight',
      label: 'Campfire Relic',
      x: CAMPFIRE_OUTPOST_POS.x + 4.8,
      z: CAMPFIRE_OUTPOST_POS.z - 2.8,
    },
    {
      id: 'cache_plunge_dew',
      cardId: 'mending_dew',
      label: 'Plunge Pool Shore',
      x: WATERFALL_POOL_CENTER.x - 10.5,
      z: WATERFALL_POOL_CENTER.z + 15.5,
    },
    {
      id: 'cache_grotto_pearl',
      cardId: 'waterfall_pearl',
      label: 'Secret Waterfall Grotto',
      x: WATERFALL_GROTTO_POS.x,
      z: WATERFALL_GROTTO_POS.z,
    },
    {
      id: 'cache_grotto_thunder',
      cardId: 'thunder_step',
      label: 'Hidden Cascade Cache',
      x: WATERFALL_GROTTO_POS.x + 2.4,
      z: WATERFALL_GROTTO_POS.z + 2.2,
    },
    {
      id: 'cache_bridge_dice',
      cardId: 'gamblers_dice',
      label: 'Western Bridge Pedestal',
      x: bridge.x - 18.5,
      z: bridge.z - 3.5,
    },
    {
      id: 'cache_bridge_keystone',
      cardId: 'bridge_keystone',
      label: 'Riverbank Archway Stone',
      x: bridge.x + 17.5,
      z: bridge.z + 6.5,
    },
    {
      id: 'cache_whisperwood_amber',
      cardId: 'whisperwood_amber',
      label: 'Whisperwood Hollow',
      x: -16,
      z: 118,
    },
    {
      id: 'cache_compass_riverbend',
      cardId: 'hunters_compass',
      label: 'Western Riverbend',
      x: -64,
      z: 98,
    },
    {
      id: 'cache_temple_sigil',
      cardId: 'temple_sigil',
      label: 'Ancient Temple Courtyard',
      x: TEMPLE_CENTER.x - 3.5,
      z: TEMPLE_CENTER.z - 6.5,
    },
    {
      id: 'cache_spire_summit',
      cardId: 'spiritheart_shard',
      label: 'Spiritheart Spire Crown',
      x: LANDMARK_SPIRE_POS.x,
      z: LANDMARK_SPIRE_POS.z,
      fixedY: spireBaseY + 28.8,
    },
  ];

  cachedCaches = raw.map((r) => ({
    id: r.id,
    cardId: r.cardId,
    label: r.label,
    x: r.x,
    y: r.fixedY ?? getPhotorealGroundHeight(r.x, r.z) + (r.yOffset ?? 0),
    z: r.z,
  }));
  return cachedCaches;
}

export function getTempleBraziers(): ReadonlyArray<TempleBrazierSpec> {
  if (cachedBraziers) return cachedBraziers;
  const cx = TEMPLE_CENTER.x;
  const cz = TEMPLE_CENTER.z;
  const angles = [
    TEMPLE_FACING_YAW + 0.72,
    TEMPLE_FACING_YAW - 0.72,
    TEMPLE_FACING_YAW + Math.PI,
  ];
  const labels = ['West Temple Brazier', 'East Temple Brazier', 'Inner Sanctum Brazier'];
  cachedBraziers = angles.map((ang, i) => {
    const rad = i === 2 ? 12.2 : 15.8;
    const x = cx + Math.sin(ang) * rad;
    const z = cz + Math.cos(ang) * rad;
    return {
      index: i as 0 | 1 | 2,
      label: labels[i],
      x,
      y: getPhotorealGroundHeight(x, z),
      z,
    };
  });
  return cachedBraziers;
}

/** 6 glowing sky-rings launching from the Emerald Overlook across the Waterfall & River toward the Temple! */
export const SKY_GLIDE_RINGS: ReadonlyArray<SkyGlideRingSpec> = [
  { index: 0, x: -16, y: 31, z: 18, yaw: -1.1, radius: 4.5 },
  { index: 1, x: -38, y: 29, z: 26, yaw: -1.4, radius: 4.5 },
  { index: 2, x: -56, y: 22, z: 42, yaw: -0.5, radius: 4.8 },
  { index: 3, x: -46, y: 18, z: 68, yaw: 0.4, radius: 4.8 },
  { index: 4, x: -18, y: 20, z: 86, yaw: 1.25, radius: 4.8 },
  { index: 5, x: 24, y: 26, z: 90, yaw: 1.45, radius: 5.2 },
];
