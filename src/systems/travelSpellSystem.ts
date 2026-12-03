/**
 * travelSpellSystem.ts
 * Orchestrates Greed Island `Accompany` & `Return` sky-flight fast travel,
 * landmark discovery registry (all landmarks unlocked by default), and
 * scaled 3D sky trajectories across the 2.5x multi-biome island.
 */

import { BiomeId, LandmarkKind } from '../domain/world/island';
import {
  SpellTravelCardId,
  SpellTravelEvent,
} from '../domain/cards/spellTravel';
import {
  DISTANT_STONE_ARCHES,
  FLOATING_MONOLITHS,
  getPhotorealGroundHeight,
  getValleyRiverCenterX,
} from '../world/photorealWorld';
import { SAFE_CITY_CENTER, SAFE_CITY_DOME_RADIUS, SAFE_CITY_ID, SAFE_CITY_NAME } from '../world/safeCity';

export interface TravelLandmark {
  id: string;
  name: string;
  kind?: LandmarkKind;
  biome: BiomeId;
  subtitle: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

const DISCOVERED_STORAGE_KEY = 'greed_island_discovered_landmarks_v2';

const PHOTOREAL_CONTINENT_LANDMARKS: ReadonlyArray<Omit<TravelLandmark, 'y'>> = [
  {
    id: SAFE_CITY_ID,
    name: `${SAFE_CITY_NAME} (Safe City)`,
    kind: 'town',
    biome: 'meadow',
    subtitle: 'Anti-Magic Sanctuary City · NPCs & Gear Shop (No Magic Inside Dome)',
    x: SAFE_CITY_CENTER.x,
    z: SAFE_CITY_CENTER.z,
    radius: SAFE_CITY_DOME_RADIUS,
  },
  {
    id: 'starting_plaza',
    name: 'Emerald Bluff Overlook',
    kind: 'town',
    biome: 'meadow',
    subtitle: 'Sunlit Wildflower Cliff & Starting Sanctuary',
    x: 0,
    z: 0,
    radius: 42,
  },
  {
    id: 'hero_stone_arch',
    name: 'Colossal Stone Arch',
    kind: 'landmark',
    biome: 'forest',
    subtitle: 'Towering Stratified Sandstone Arch over the Valley',
    x: DISTANT_STONE_ARCHES[0].centerX,
    z: DISTANT_STONE_ARCHES[0].centerZ,
    radius: 46,
  },
  {
    id: 'valley_river_crossing',
    name: 'Sunlit River Bend',
    kind: 'landmark',
    biome: 'coastal',
    subtitle: 'Turquoise Winding Valley River & Sandy Banks',
    x: Math.round(getValleyRiverCenterX(180) + 26),
    z: 180,
    radius: 36,
  },
  {
    id: 'floating_monoliths',
    name: 'Sky Monolith Spire',
    kind: 'landmark',
    biome: 'ruins',
    subtitle: 'Valley Floor Beneath the Drifting Sky Islands',
    x: FLOATING_MONOLITHS[0].x,
    z: FLOATING_MONOLITHS[0].z,
    radius: 42,
  },
  {
    id: 'deep_forest_heart',
    name: 'Aiai Deepwood Sea',
    kind: 'landmark',
    biome: 'forest',
    subtitle: 'Heart of the Endless Emerald Forest Canopy',
    x: 280,
    z: 620,
    radius: 44,
  },
  {
    id: 'crystal_peak',
    name: 'Crystal Peak — Alpine Ridge',
    kind: 'landmark',
    biome: 'volcanic',
    subtitle: 'High Panoramic Granite Peaks Overlooking the Continent',
    x: 40,
    z: 1220,
    radius: 48,
  },
  {
    id: 'western_arch_valley',
    name: 'Western Arch Canyon',
    kind: 'town',
    biome: 'ruins',
    subtitle: 'Far Western Stone Arch & Misty River Basin',
    x: DISTANT_STONE_ARCHES[1].centerX,
    z: DISTANT_STONE_ARCHES[1].centerZ,
    radius: 46,
  },
  {
    id: 'eastern_arch_highlands',
    name: 'Eastern Arch Highlands',
    kind: 'town',
    biome: 'meadow',
    subtitle: 'Sunlit Eastern Mountain Pass & Distant Arch',
    x: DISTANT_STONE_ARCHES[2].centerX,
    z: DISTANT_STONE_ARCHES[2].centerZ,
    radius: 46,
  },
  {
    id: 'northern_frontier',
    name: 'Northern Frontier Basin',
    kind: 'town',
    biome: 'meadow',
    subtitle: 'Expansive Northern Meadowlands & Alpine Rim',
    x: -240,
    z: -940,
    radius: 44,
  },
  {
    id: 'grand_colosseum',
    name: 'Highland Summit Spire',
    kind: 'arena',
    biome: 'volcanic',
    subtitle: 'Towering Eastern Alpine Peak (1,000 km Frontier)',
    x: 1120,
    z: 420,
    radius: 46,
  },
];

/** Returns every major landmark across the 1,000 km photoreal continent with exact ground height. */
export function getAllTravelLandmarks(): TravelLandmark[] {
  return PHOTOREAL_CONTINENT_LANDMARKS.map((lm) => ({
    ...lm,
    y: getPhotorealGroundHeight(lm.x, lm.z) + 0.08,
  }));
}

/**
 * Returns unlocked/discovered landmark IDs (all unlocked by default for immediate Accompany & Return).
 */
export function getDiscoveredLandmarkIds(): string[] {
  const allIds = PHOTOREAL_CONTINENT_LANDMARKS.map((l) => l.id);
  if (typeof window === 'undefined') return allIds;
  try {
    const raw = window.localStorage.getItem(DISCOVERED_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(DISCOVERED_STORAGE_KEY, JSON.stringify(allIds));
      return allIds;
    }
    const parsed = JSON.parse(raw) as string[];
    return Array.from(new Set([...allIds, ...(Array.isArray(parsed) ? parsed : [])]));
  } catch {
    return allIds;
  }
}

export function isTravelSpellCard(cardId: string): cardId is 'accompany' | 'return' {
  return cardId === 'accompany' || cardId === 'return';
}

/**
 * Creates a deterministic 5+ second sky-flight SpellTravelEvent across the 1,000 km photoreal world
 * with soaring cloud-piercing arc height and exact landing ground elevation.
 */
export function createSkyTravelEvent(
  cardId: SpellTravelCardId,
  casterPlayerId: string,
  origin: { x: number; y: number; z: number },
  landmark: Pick<TravelLandmark, 'name' | 'x' | 'y' | 'z'>,
  participantPlayerIds?: string[]
): SpellTravelEvent {
  const destY = getPhotorealGroundHeight(landmark.x, landmark.z) + 0.08;
  const dist = Math.hypot(landmark.x - origin.x, landmark.z - origin.z);

  const launchDurationMs = 1400;
  const descendDurationMs = 1200;
  const flightDurationMs = Math.max(3600, Math.min(7500, Math.round(3400 + dist * 3.2)));
  const arcHeight = Math.round(92 + Math.min(140, dist * 0.085));
  const curveOffset =
    cardId === 'drift' ? 48 : Math.max(18, Math.min(54, Math.round(dist * 0.045)));
  const seed = Math.floor(Math.random() * 900000) + 1000;

  return {
    eventId: `sky-${cardId}-${Date.now()}-${seed}`,
    cardId,
    casterPlayerId,
    participantPlayerIds:
      participantPlayerIds && participantPlayerIds.length > 0
        ? participantPlayerIds
        : [casterPlayerId],
    originX: origin.x,
    originY: origin.y,
    originZ: origin.z,
    destinationX: landmark.x,
    destinationY: destY,
    destinationZ: landmark.z,
    destinationLabel: landmark.name,
    startTimestampMs: Date.now(),
    launchDurationMs,
    flightDurationMs,
    descendDurationMs,
    totalDurationMs: launchDurationMs + flightDurationMs + descendDurationMs,
    pathSeed: seed,
    arcHeight,
    curveOffset,
    localStartPerfMs: performance.now(),
  };
}
