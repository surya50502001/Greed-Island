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
 * worldSecrets.ts — Handcrafted Exploration Secrets, Temple Brazier Puzzle,
 * 3 Repeatable Shrine Trials & 5 Guiding Forest Spirit Wisps
 */

export interface WorldCardCacheSpec {
  id: string;
  cardId: GreedCardId;
  label: string;
  x: number;
  y: number;
  z: number;
  /** Optional custom Y offset above ground (e.g., Spiritheart Spire summit) */
  aerial?: boolean;
}

export interface TempleBrazierSpec {
  index: 0 | 1 | 2;
  name: string;
  x: number;
  y: number;
  z: number;
}

export interface GlideRingSpec {
  index: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  radius: number;
}

export interface CombatTrialShrineSpec {
  id: string;
  kind: 'combat_wave' | 'no_hit_duel';
  name: string;
  description: string;
  x: number;
  y: number;
  z: number;
}

export interface SpiritWispSpec {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  /** Guides player toward this nearby secret coordinate when approached! */
  guideTargetX: number;
  guideTargetZ: number;
}

let cachedSecrets: {
  caches: WorldCardCacheSpec[];
  braziers: TempleBrazierSpec[];
  glideRings: GlideRingSpec[];
  trialShrines: CombatTrialShrineSpec[];
  spiritWisps: SpiritWispSpec[];
} | null = null;

export function getIslandWorldSecrets() {
  if (cachedSecrets) return cachedSecrets;

  const bridge = getRiverBridgeCenter();
  const spireBaseY = getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z);

  const groundCache = (
    id: string,
    cardId: GreedCardId,
    label: string,
    x: number,
    z: number,
    yOffset = 1.25
  ): WorldCardCacheSpec => ({
    id,
    cardId,
    label,
    x,
    y: getPhotorealGroundHeight(x, z) + yOffset,
    z,
  });

  const caches: WorldCardCacheSpec[] = [
    // Right ahead of fresh spawn -> immediate first "BOOK!" moment within 5 seconds!
    groundCache('cache_overlook_starter', 'crimson_cleave', 'Overlook Trail Card', 4.5, 20.5),
    groundCache('cache_campfire_sight', 'spirit_sight', 'Hunter Campfire Cache', CAMPFIRE_OUTPOST_POS.x + 3.2, CAMPFIRE_OUTPOST_POS.z - 2.2),
    groundCache('cache_waterfall_grotto', 'waterfall_pearl', 'Secret Waterfall Grotto', WATERFALL_GROTTO_POS.x, WATERFALL_GROTTO_POS.z),
    groundCache('cache_plunge_shore', 'mending_dew', 'Emerald Pool Shore', WATERFALL_POOL_CENTER.x - 16.5, WATERFALL_POOL_CENTER.z - 5.0),
    groundCache('cache_bridge_dice', 'gamblers_dice', 'Ancient Bridge Crest', bridge.x, bridge.z, 1.35),
    groundCache('cache_bridge_under', 'bridge_keystone', 'Riverbank Keystone', bridge.x + 17.5, bridge.z - 6.5),
    groundCache('cache_west_overlook', 'hunters_compass', 'Western Riverbend', -82, 92),
    groundCache('cache_whisperwood_log', 'whisperwood_amber', 'Whisperwood Hollow', 84, 52),
    groundCache('cache_temple_altar', 'temple_sigil', 'Sanctuary Courtyard', TEMPLE_CENTER.x - 4.5, TEMPLE_CENTER.z + 5.5),
    // Aerial prize hovering right above the 27.5m Spiritheart Spire!
    {
      id: 'cache_spire_summit',
      cardId: 'spiritheart_shard',
      label: 'Spiritheart Spire Summit',
      x: LANDMARK_SPIRE_POS.x,
      y: spireBaseY + 32.2,
      z: LANDMARK_SPIRE_POS.z,
      aerial: true,
    },
  ];

  // 3 Ancient Temple Rune Braziers spaced symmetrically around the sanctuary courtyard
  const brazierAngles = [-0.85, 0.85, Math.PI];
  const brazierNames = ['West Wind Brazier', 'East Flame Brazier', 'Spire Crown Brazier'];
  const braziers: TempleBrazierSpec[] = brazierAngles.map((rel, i) => {
    const ang = TEMPLE_FACING_YAW + rel;
    const rad = i === 2 ? 10.5 : 12.2;
    const bx = TEMPLE_CENTER.x + Math.sin(ang) * rad;
    const bz = TEMPLE_CENTER.z + Math.cos(ang) * rad;
    return {
      index: i as 0 | 1 | 2,
      name: brazierNames[i],
      x: bx,
      y: getPhotorealGroundHeight(bx, bz),
      z: bz,
    };
  });

  // 6 Floating Sky-Rings launching off the Emerald Overlook Bluff over the Waterfall & River!
  const glideRings: GlideRingSpec[] = [
    { index: 0, x: -24, y: 29.5, z: 22, yaw: Math.PI * 0.48, radius: 4.4 },
    { index: 1, x: -45, y: 27.0, z: 26, yaw: Math.PI * 0.45, radius: 4.5 },
    { index: 2, x: -64, y: 20.5, z: 36, yaw: Math.PI * 0.18, radius: 4.6 },
    { index: 3, x: -62, y: 15.0, z: 58, yaw: -Math.PI * 0.12, radius: 4.6 },
    { index: 4, x: -46, y: 12.5, z: 76, yaw: -Math.PI * 0.28, radius: 4.6 },
    { index: 5, x: bridge.x, y: 11.5, z: bridge.z + 8, yaw: -Math.PI * 0.35, radius: 5.0 },
  ];

  // 2 Additional Repeatable Shrine Trials (Combat Wave + No-Hit Guardian Duel!)
  const trialShrines: CombatTrialShrineSpec[] = [
    {
      id: 'shrine_combat_wave',
      kind: 'combat_wave',
      name: 'Whisperwood Combat Wave Shrine',
      description: 'Defeat 3 ambushing forest foes against the clock (Gold ≤ 28s)!',
      x: 10,
      y: getPhotorealGroundHeight(10, 58),
      z: 58,
    },
    {
      id: 'shrine_no_hit_duel',
      kind: 'no_hit_duel',
      name: 'Temple No-Hit Guardian Duel',
      description: 'Defeat an Ancient Stone Sentinel without taking a single hit!',
      x: TEMPLE_CENTER.x + 8.5,
      y: getPhotorealGroundHeight(TEMPLE_CENTER.x + 8.5, TEMPLE_CENTER.z + 9.0),
      z: TEMPLE_CENTER.z + 9.0,
    },
  ];

  // 5 Glowing Spirit Wisps scattered across the island guiding players to hidden cards & upgrading Campfire!
  const rawWisps: Array<{ id: string; name: string; x: number; z: number; gx: number; gz: number }> = [
    {
      id: 'wisp_overlook_trail',
      name: 'Overlook Spirit Wisp',
      x: -12,
      z: 24,
      gx: WATERFALL_GROTTO_POS.x,
      gz: WATERFALL_GROTTO_POS.z,
    },
    {
      id: 'wisp_waterfall_mist',
      name: 'Cascade Mist Wisp',
      x: WATERFALL_POOL_CENTER.x + 12,
      z: WATERFALL_POOL_CENTER.z + 14,
      gx: WATERFALL_GROTTO_POS.x,
      gz: WATERFALL_GROTTO_POS.z,
    },
    {
      id: 'wisp_whisperwood_glade',
      name: 'Whisperwood Canopy Wisp',
      x: 56,
      z: 42,
      gx: 84,
      gz: 52,
    },
    {
      id: 'wisp_bridge_shore',
      name: 'Riverbend Spirit Wisp',
      x: bridge.x - 14,
      z: bridge.z - 16,
      gx: -82,
      gz: 92,
    },
    {
      id: 'wisp_temple_steps',
      name: 'Sanctum Spire Wisp',
      x: TEMPLE_CENTER.x - 18,
      z: TEMPLE_CENTER.z - 14,
      gx: TEMPLE_CENTER.x,
      gz: TEMPLE_CENTER.z,
    },
  ];
  const spiritWisps: SpiritWispSpec[] = rawWisps.map((w) => ({
    id: w.id,
    name: w.name,
    x: w.x,
    y: getPhotorealGroundHeight(w.x, w.z) + 1.55,
    z: w.z,
    guideTargetX: w.gx,
    guideTargetZ: w.gz,
  }));

  cachedSecrets = { caches, braziers, glideRings, trialShrines, spiritWisps };
  return cachedSecrets;
}
