/**
 * travelSpellSystem.ts
 * Orchestrates Greed Island `Accompany` & `Return` sky-flight fast travel,
 * landmark discovery registry (all landmarks unlocked by default), and
 * scaled 3D sky trajectories across the 2.5x multi-biome island.
 */

import { BiomeId, LANDMARKS, LandmarkKind } from '../domain/world/island';
import {
  SpellTravelCardId,
  SpellTravelEvent,
} from '../domain/cards/spellTravel';
import { getGroundHeight } from '../world/terrain';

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

const DISCOVERED_STORAGE_KEY = 'greed_island_discovered_landmarks_v1';

/** Returns every major town, shrine, and biome landmark with exact walkable ground height. */
export function getAllTravelLandmarks(): TravelLandmark[] {
  return LANDMARKS.map((lm) => ({
    id: lm.id,
    name: lm.name,
    kind: lm.kind,
    biome: lm.biome,
    subtitle: lm.subtitle,
    x: lm.x,
    y: getGroundHeight(lm.x, lm.z) + 0.08,
    z: lm.z,
    radius: lm.radius,
  }));
}

/**
 * Returns unlocked/discovered landmark IDs.
 * Per user preference ("everything should be unlocked"), all biome landmarks
 * are unlocked by default so players can immediately cast Accompany & Return anywhere.
 */
export function getDiscoveredLandmarkIds(): string[] {
  const allIds = LANDMARKS.map((l) => l.id);
  if (typeof window === 'undefined') return allIds;
  try {
    const raw = window.localStorage.getItem(DISCOVERED_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(DISCOVERED_STORAGE_KEY, JSON.stringify(allIds));
      return allIds;
    }
    const parsed = JSON.parse(raw) as string[];
    const merged = Array.from(new Set([...allIds, ...(Array.isArray(parsed) ? parsed : [])]));
    return merged;
  } catch {
    return allIds;
  }
}

export function isTravelSpellCard(cardId: string): cardId is 'accompany' | 'return' {
  return cardId === 'accompany' || cardId === 'return';
}

/**
 * Creates a deterministic sky-flight SpellTravelEvent scaled to the 2.5x expanded island.
 * Uses high cloud-piercing arc height (46–72m) and crisp vertical launch/landing timing.
 */
export function createSkyTravelEvent(
  cardId: SpellTravelCardId,
  casterPlayerId: string,
  origin: { x: number; y: number; z: number },
  landmark: Pick<TravelLandmark, 'name' | 'x' | 'y' | 'z'>,
  participantPlayerIds?: string[]
): SpellTravelEvent {
  const destY = getGroundHeight(landmark.x, landmark.z) + 0.08;
  const dist = Math.hypot(landmark.x - origin.x, landmark.z - origin.z);

  const launchDurationMs = 1400;
  const descendDurationMs = 1200;
  const flightDurationMs = Math.max(3200, Math.min(6400, Math.round(3000 + dist * 4.2)));
  const arcHeight = Math.round(72 + Math.min(64, dist * 0.085));
  const curveOffset =
    cardId === 'drift' ? 42 : Math.max(14, Math.min(38, Math.round(dist * 0.045)));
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
