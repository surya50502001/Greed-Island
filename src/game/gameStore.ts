import { useCallback, useEffect, useState } from 'react';
import {
  CARD_FUSION_RECIPES,
  GREED_CARDS_CATALOG,
  GREED_CARD_MAP,
  GreedCardDef,
  GreedCardId,
} from './cardsCatalog';
import { TrialMedal, evaluateTrialMedal } from './combatEngine';

/**
 * gameStore.ts — Lean Greed Island 2.0 Persistent Progression, Free Pockets & Binder Store
 *
 * Manages:
 *  - 20-Card Restricted Binder (owned cards, copies, Lv.1-5 rank upgrades, 4-slot active deck)
 *  - "Hunter's Greed" Free Pockets: wild enemy card drops stay unsealed until rested at Campfire
 *    (if defeated before sealing, unsealed cards drop as a golden retrievable beacon!)
 *  - World Discovery State (claimed caches, 3 Temple Braziers, 5 Spirit Wisps, 3 Shrine Trials w/ medals)
 *  - Cumulative passive Hunter bonuses derived from Binder cards + Rescued Spirit Wisps
 */

export interface OwnedCardRecord {
  level: number; // 1..5
  copies: number;
  discoveredAt: number;
}

export interface LostPocketBeacon {
  x: number;
  y: number;
  z: number;
  cards: GreedCardId[];
}

export interface GreedIslandSaveState {
  version: 2;
  binder: Partial<Record<GreedCardId, OwnedCardRecord>>;
  activeDeck: [GreedCardId | null, GreedCardId | null, GreedCardId | null, GreedCardId | null];
  /** Wild enemy card drops held in Free Pockets until sealed at the Campfire! */
  unsealedPocketCards: GreedCardId[];
  /** Retrievable golden recovery beacon dropped if the Hunter fell with unsealed cards. */
  lostPocketBeacon: LostPocketBeacon | null;
  claimedCaches: Record<string, boolean>;
  rescuedWisps: Record<string, boolean>;
  litBraziers: [boolean, boolean, boolean];
  bossDefeatedCount: number;
  glideTrialBestSec: number | null;
  combatTrialBestSec: number | null;
  duelTrialBestSec: number | null;
  trialMedals: {
    glide: TrialMedal | null;
    combat_wave: TrialMedal | null;
    no_hit_duel: TrialMedal | null;
  };
  totalKills: number;
  perfectParries: number;
  perfectDodges: number;
}

export interface DerivedHunterStats {
  maxHp: number;
  attackMult: number;
  nenGainMult: number;
  moveSpeedMult: number;
  critChance: number;
  staggerMult: number;
  discoveredCount: number;
  totalCards: number;
  wispsRescued: number;
}

const SAVE_KEY = 'greed_island_v2_save';

const MEDAL_RANK: Record<TrialMedal, number> = { bronze: 1, silver: 2, gold: 3 };

function bestMedal(prev: TrialMedal | null, next: TrialMedal): TrialMedal {
  if (!prev) return next;
  return MEDAL_RANK[next] > MEDAL_RANK[prev] ? next : prev;
}

export function createInitialSaveState(): GreedIslandSaveState {
  const now = Date.now();
  return {
    version: 2,
    binder: {
      tempest_gale: { level: 1, copies: 1, discoveredAt: now },
      aegis_ward: { level: 1, copies: 1, discoveredAt: now },
      gale_wings: { level: 1, copies: 1, discoveredAt: now },
    },
    activeDeck: ['tempest_gale', null, 'aegis_ward', 'gale_wings'],
    unsealedPocketCards: [],
    lostPocketBeacon: null,
    claimedCaches: {},
    rescuedWisps: {},
    litBraziers: [false, false, false],
    bossDefeatedCount: 0,
    glideTrialBestSec: null,
    combatTrialBestSec: null,
    duelTrialBestSec: null,
    trialMedals: {
      glide: null,
      combat_wave: null,
      no_hit_duel: null,
    },
    totalKills: 0,
    perfectParries: 0,
    perfectDodges: 0,
  };
}

export function loadGreedSave(): GreedIslandSaveState {
  if (typeof window === 'undefined' || !window.localStorage) {
    return createInitialSaveState();
  }
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return createInitialSaveState();
    const parsed = JSON.parse(raw) as Partial<GreedIslandSaveState>;
    if (parsed.version !== 2 || !parsed.binder || !Array.isArray(parsed.activeDeck)) {
      return createInitialSaveState();
    }
    const base = createInitialSaveState();
    return {
      ...base,
      ...parsed,
      binder: { ...base.binder, ...parsed.binder },
      activeDeck: [
        parsed.activeDeck[0] ?? null,
        parsed.activeDeck[1] ?? null,
        parsed.activeDeck[2] ?? null,
        parsed.activeDeck[3] ?? null,
      ],
      unsealedPocketCards: Array.isArray(parsed.unsealedPocketCards)
        ? parsed.unsealedPocketCards
        : [],
      lostPocketBeacon: parsed.lostPocketBeacon ?? null,
      claimedCaches: { ...(parsed.claimedCaches ?? {}) },
      rescuedWisps: { ...(parsed.rescuedWisps ?? {}) },
      litBraziers: [
        Boolean(parsed.litBraziers?.[0]),
        Boolean(parsed.litBraziers?.[1]),
        Boolean(parsed.litBraziers?.[2]),
      ],
      trialMedals: {
        glide: parsed.trialMedals?.glide ?? null,
        combat_wave: parsed.trialMedals?.combat_wave ?? null,
        no_hit_duel: parsed.trialMedals?.no_hit_duel ?? null,
      },
    };
  } catch {
    return createInitialSaveState();
  }
}

export function persistGreedSave(state: GreedIslandSaveState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export function computeHunterStats(state: GreedIslandSaveState): DerivedHunterStats {
  let maxHp = 120;
  let attackMult = 1.0;
  let nenGainMult = 1.0;
  let moveSpeedMult = 1.0;
  let critChance = 0.1;
  let staggerMult = 1.0;
  let discoveredCount = 0;

  for (const def of GREED_CARDS_CATALOG) {
    const rec = state.binder[def.id];
    if (!rec) continue;
    discoveredCount++;
    const bonus = def.passiveBonus;
    if (!bonus) continue;
    const rankScale = 1 + (rec.level - 1) * 0.25;
    if (bonus.maxHp) maxHp += Math.round(bonus.maxHp * rankScale);
    if (bonus.attackBonus) attackMult += bonus.attackBonus * rankScale;
    if (bonus.nenGainMult) nenGainMult += bonus.nenGainMult * rankScale;
    if (bonus.moveSpeedMult) moveSpeedMult += bonus.moveSpeedMult * rankScale;
    if (bonus.critChance) critChance += bonus.critChance * rankScale;
    if (bonus.staggerMult) staggerMult += bonus.staggerMult * rankScale;
  }

  // Spirit Wisp Campfire Sanctuary Blessing: +10 Max HP & +6% Nen Gain per rescued forest wisp!
  const wispsRescued = Object.values(state.rescuedWisps).filter(Boolean).length;
  maxHp += wispsRescued * 10;
  nenGainMult += wispsRescued * 0.06;

  return {
    maxHp,
    attackMult,
    nenGainMult,
    moveSpeedMult,
    critChance: Math.min(0.75, critChance),
    staggerMult,
    discoveredCount,
    totalCards: GREED_CARDS_CATALOG.length,
    wispsRescued,
  };
}

/** Pure helper: grants a card directly into the Restricted Binder, auto-equipping if an active deck slot is free! */
export function grantCardToSave(
  state: GreedIslandSaveState,
  cardId: GreedCardId
): { state: GreedIslandSaveState; isNew: boolean; newLevel: number; autoEquippedSlot: number | null } {
  const def = GREED_CARD_MAP.get(cardId);
  const existing = state.binder[cardId];
  const isNew = !existing;
  const nextCopies = (existing?.copies ?? 0) + 1;
  const nextLevel = existing ? Math.min(5, existing.level + 1) : 1;

  const nextDeck: GreedIslandSaveState['activeDeck'] = [
    ...state.activeDeck,
  ] as GreedIslandSaveState['activeDeck'];
  let autoEquippedSlot: number | null = null;
  if (def?.equipable && !nextDeck.includes(cardId)) {
    const emptyIdx = nextDeck.findIndex((s) => s === null);
    if (emptyIdx >= 0) {
      nextDeck[emptyIdx] = cardId;
      autoEquippedSlot = emptyIdx;
    }
  }

  return {
    state: {
      ...state,
      binder: {
        ...state.binder,
        [cardId]: {
          level: nextLevel,
          copies: nextCopies,
          discoveredAt: existing?.discoveredAt ?? Date.now(),
        },
      },
      activeDeck: nextDeck,
    },
    isNew,
    newLevel: nextLevel,
    autoEquippedSlot,
  };
}

/** Pure helper: places a wild enemy-dropped card into your Unsealed Free Pockets until Campfire extraction! */
export function addPocketCardToSave(
  state: GreedIslandSaveState,
  cardId: GreedCardId
): GreedIslandSaveState {
  return {
    ...state,
    unsealedPocketCards: [...state.unsealedPocketCards, cardId],
  };
}

/** Pure helper: seals all Unsealed Free Pocket cards into your permanent Binder at the Hunter Campfire! */
export function sealPocketCardsAtCampfire(state: GreedIslandSaveState): {
  state: GreedIslandSaveState;
  sealedCount: number;
  lastSealedCard?: GreedCardDef;
} {
  if (state.unsealedPocketCards.length === 0) {
    return { state, sealedCount: 0 };
  }
  let cur = state;
  let lastCard: GreedCardDef | undefined;
  for (const cid of state.unsealedPocketCards) {
    cur = grantCardToSave(cur, cid).state;
    lastCard = GREED_CARD_MAP.get(cid);
  }
  return {
    state: { ...cur, unsealedPocketCards: [] },
    sealedCount: state.unsealedPocketCards.length,
    lastSealedCard: lastCard,
  };
}

/** Pure helper: drops Unsealed Free Pocket cards as a retrievable Golden Beacon if the Hunter falls. */
export function dropPocketCardsOnDeath(
  state: GreedIslandSaveState,
  x: number,
  y: number,
  z: number
): GreedIslandSaveState {
  if (state.unsealedPocketCards.length === 0) return state;
  return {
    ...state,
    unsealedPocketCards: [],
    lostPocketBeacon: {
      x,
      y,
      z,
      cards: [...(state.lostPocketBeacon?.cards ?? []), ...state.unsealedPocketCards],
    },
  };
}

/** Pure helper: reclaims all cards from a fallen Golden Recovery Beacon back into Free Pockets. */
export function reclaimLostBeaconInSave(state: GreedIslandSaveState): {
  state: GreedIslandSaveState;
  reclaimedCount: number;
} {
  if (!state.lostPocketBeacon || state.lostPocketBeacon.cards.length === 0) {
    return { state, reclaimedCount: 0 };
  }
  const count = state.lostPocketBeacon.cards.length;
  return {
    state: {
      ...state,
      unsealedPocketCards: [...state.unsealedPocketCards, ...state.lostPocketBeacon.cards],
      lostPocketBeacon: null,
    },
    reclaimedCount: count,
  };
}

/** Pure helper: rescues a Spirit Wisp to permanently upgrade the Campfire Sanctuary Blessing. */
export function rescueWispInSave(
  state: GreedIslandSaveState,
  wispId: string
): { state: GreedIslandSaveState; newlyRescued: boolean; totalRescued: number } {
  if (state.rescuedWisps[wispId]) {
    return {
      state,
      newlyRescued: false,
      totalRescued: Object.values(state.rescuedWisps).filter(Boolean).length,
    };
  }
  const nextWisps = { ...state.rescuedWisps, [wispId]: true };
  return {
    state: { ...state, rescuedWisps: nextWisps },
    newlyRescued: true,
    totalRescued: Object.values(nextWisps).filter(Boolean).length,
  };
}

/** Pure helper: records best time, Gold/Silver/Bronze medal & first-clear card reward for any of the 3 Shrine Trials. */
export function recordTrialResultInSave(
  state: GreedIslandSaveState,
  trial: 'glide' | 'combat_wave' | 'no_hit_duel',
  elapsedSec: number
): {
  state: GreedIslandSaveState;
  medal: TrialMedal;
  rewardCard?: GreedCardDef;
  isNewBest: boolean;
} {
  const rounded = Number(elapsedSec.toFixed(2));
  const medal = evaluateTrialMedal(trial, rounded);
  const prevBest =
    trial === 'glide'
      ? state.glideTrialBestSec
      : trial === 'combat_wave'
      ? state.combatTrialBestSec
      : state.duelTrialBestSec;
  const isNewBest = prevBest === null || rounded < prevBest;
  const bestTime = prevBest === null ? rounded : Math.min(prevBest, rounded);

  let next: GreedIslandSaveState = {
    ...state,
    glideTrialBestSec: trial === 'glide' ? bestTime : state.glideTrialBestSec,
    combatTrialBestSec: trial === 'combat_wave' ? bestTime : state.combatTrialBestSec,
    duelTrialBestSec: trial === 'no_hit_duel' ? bestTime : state.duelTrialBestSec,
    trialMedals: {
      ...state.trialMedals,
      [trial]: bestMedal(state.trialMedals[trial], medal),
    },
  };

  const rewardCacheKey = `trial_reward_${trial}`;
  const rewardCardId: GreedCardId =
    trial === 'glide'
      ? 'igris_wrath'
      : trial === 'combat_wave'
      ? 'thunder_step'
      : 'sentinel_core';

  let rewardCard: GreedCardDef | undefined;
  if (!state.claimedCaches[rewardCacheKey] || medal === 'gold') {
    const granted = grantCardToSave(next, rewardCardId);
    next = {
      ...granted.state,
      claimedCaches: { ...granted.state.claimedCaches, [rewardCacheKey]: true },
    };
    rewardCard = GREED_CARD_MAP.get(rewardCardId);
  }

  return { state: next, medal, rewardCard, isNewBest };
}

/** Pure helper: equips an owned active card into deck slot 0..3 (swapping if already equipped). */
export function equipCardInSave(
  state: GreedIslandSaveState,
  cardId: GreedCardId,
  slotIdx: 0 | 1 | 2 | 3
): GreedIslandSaveState {
  const def = GREED_CARD_MAP.get(cardId);
  if (!def?.equipable || !state.binder[cardId]) return state;

  const nextDeck: GreedIslandSaveState['activeDeck'] = [
    ...state.activeDeck,
  ] as GreedIslandSaveState['activeDeck'];
  const existingIdx = nextDeck.indexOf(cardId);
  if (existingIdx >= 0) {
    nextDeck[existingIdx] = nextDeck[slotIdx];
  }
  nextDeck[slotIdx] = cardId;
  return { ...state, activeDeck: nextDeck };
}

/** Pure helper: fuses two discovered cards according to a recipe to unlock/upgrade a higher-rank card. */
export function performCardFusion(
  state: GreedIslandSaveState,
  recipeId: string
): { state: GreedIslandSaveState; success: boolean; resultCard?: GreedCardDef; message: string } {
  const recipe = CARD_FUSION_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) return { state, success: false, message: 'Unknown fusion recipe.' };
  if (!state.binder[recipe.inputA] || !state.binder[recipe.inputB]) {
    return { state, success: false, message: 'Discover both source cards first!' };
  }
  const granted = grantCardToSave(state, recipe.result);
  const resDef = GREED_CARD_MAP.get(recipe.result);
  return {
    state: granted.state,
    success: true,
    resultCard: resDef,
    message: granted.isNew
      ? `Fused NEW ${resDef?.rank}-Rank Card: ${resDef?.name}!`
      : `Upgraded ${resDef?.name} to Lv.${granted.newLevel}!`,
  };
}

export interface BookToastEvent {
  id: number;
  card: GreedCardDef;
  isNew: boolean;
  level: number;
  autoEquippedSlot: number | null;
  unsealedNotice?: boolean;
}

export function useGreedIslandStore() {
  const [save, setSave] = useState<GreedIslandSaveState>(() => loadGreedSave());
  const [bookToast, setBookToast] = useState<BookToastEvent | null>(null);

  useEffect(() => {
    persistGreedSave(save);
  }, [save]);

  const stats = computeHunterStats(save);

  const collectCard = useCallback((cardId: GreedCardId, cacheId?: string) => {
    const def = GREED_CARD_MAP.get(cardId);
    if (!def) return;
    setSave((prev) => {
      if (cacheId && prev.claimedCaches[cacheId]) return prev;
      const res = grantCardToSave(prev, cardId);
      const nextState: GreedIslandSaveState = cacheId
        ? { ...res.state, claimedCaches: { ...res.state.claimedCaches, [cacheId]: true } }
        : res.state;
      setBookToast({
        id: Date.now() + Math.random(),
        card: def,
        isNew: res.isNew,
        level: res.newLevel,
        autoEquippedSlot: res.autoEquippedSlot,
      });
      return nextState;
    });
  }, []);

  /** Collects a wild enemy-dropped card into Free Pockets (adds extraction tension back to Campfire!). */
  const collectWildDropToPocket = useCallback((cardId: GreedCardId) => {
    const def = GREED_CARD_MAP.get(cardId);
    if (!def) return;
    setSave((prev) => {
      // Boss Crown Relic goes straight into Binder; regular wild drops sit in Free Pockets!
      if (cardId === 'rulers_blessing') {
        const res = grantCardToSave(prev, cardId);
        setBookToast({
          id: Date.now() + Math.random(),
          card: def,
          isNew: res.isNew,
          level: res.newLevel,
          autoEquippedSlot: res.autoEquippedSlot,
        });
        return res.state;
      }
      setBookToast({
        id: Date.now() + Math.random(),
        card: def,
        isNew: !prev.binder[cardId],
        level: (prev.binder[cardId]?.level ?? 0) + 1,
        autoEquippedSlot: null,
        unsealedNotice: true,
      });
      return addPocketCardToSave(prev, cardId);
    });
  }, []);

  const sealPockets = useCallback((): number => {
    let count = 0;
    setSave((prev) => {
      const res = sealPocketCardsAtCampfire(prev);
      count = res.sealedCount;
      if (res.sealedCount > 0 && res.lastSealedCard) {
        setBookToast({
          id: Date.now() + Math.random(),
          card: res.lastSealedCard,
          isNew: false,
          level: res.state.binder[res.lastSealedCard.id]?.level ?? 1,
          autoEquippedSlot: null,
        });
      }
      return res.state;
    });
    return count;
  }, []);

  const dropPocketsAt = useCallback((x: number, y: number, z: number) => {
    setSave((prev) => dropPocketCardsOnDeath(prev, x, y, z));
  }, []);

  const reclaimLostBeacon = useCallback((): number => {
    let count = 0;
    setSave((prev) => {
      const res = reclaimLostBeaconInSave(prev);
      count = res.reclaimedCount;
      return res.state;
    });
    return count;
  }, []);

  const rescueWisp = useCallback((wispId: string): number => {
    let total = 0;
    setSave((prev) => {
      const res = rescueWispInSave(prev, wispId);
      total = res.totalRescued;
      return res.state;
    });
    return total;
  }, []);

  const equipCard = useCallback((cardId: GreedCardId, slotIdx: 0 | 1 | 2 | 3) => {
    setSave((prev) => equipCardInSave(prev, cardId, slotIdx));
  }, []);

  const fuseCards = useCallback((recipeId: string) => {
    let outcome: { success: boolean; message: string } = { success: false, message: '' };
    setSave((prev) => {
      const res = performCardFusion(prev, recipeId);
      outcome = { success: res.success, message: res.message };
      if (res.success && res.resultCard) {
        setBookToast({
          id: Date.now() + Math.random(),
          card: res.resultCard,
          isNew: !prev.binder[res.resultCard.id],
          level: res.state.binder[res.resultCard.id]?.level ?? 1,
          autoEquippedSlot: null,
        });
      }
      return res.state;
    });
    return outcome;
  }, []);

  const lightBrazier = useCallback((idx: 0 | 1 | 2): boolean => {
    let allLitNow = false;
    setSave((prev) => {
      if (prev.litBraziers[idx]) return prev;
      const nextBraziers: [boolean, boolean, boolean] = [
        ...prev.litBraziers,
      ] as [boolean, boolean, boolean];
      nextBraziers[idx] = true;
      allLitNow = nextBraziers[0] && nextBraziers[1] && nextBraziers[2];
      let nextState: GreedIslandSaveState = { ...prev, litBraziers: nextBraziers };
      if (allLitNow && !prev.binder.shadow_sovereign) {
        const res = grantCardToSave(nextState, 'shadow_sovereign');
        nextState = res.state;
        const def = GREED_CARD_MAP.get('shadow_sovereign')!;
        setBookToast({
          id: Date.now() + Math.random(),
          card: def,
          isNew: res.isNew,
          level: res.newLevel,
          autoEquippedSlot: res.autoEquippedSlot,
        });
      }
      return nextState;
    });
    return allLitNow;
  }, []);

  const recordTrialClear = useCallback(
    (trial: 'glide' | 'combat_wave' | 'no_hit_duel', sec: number): TrialMedal => {
      let earned: TrialMedal = 'bronze';
      setSave((prev) => {
        const res = recordTrialResultInSave(prev, trial, sec);
        earned = res.medal;
        if (res.rewardCard) {
          setBookToast({
            id: Date.now() + Math.random(),
            card: res.rewardCard,
            isNew: !prev.binder[res.rewardCard.id],
            level: res.state.binder[res.rewardCard.id]?.level ?? 1,
            autoEquippedSlot: null,
          });
        }
        return res.state;
      });
      return earned;
    },
    []
  );

  const recordCombatStat = useCallback((kind: 'kill' | 'parry' | 'dodge' | 'boss') => {
    setSave((prev) => ({
      ...prev,
      totalKills: prev.totalKills + (kind === 'kill' || kind === 'boss' ? 1 : 0),
      perfectParries: prev.perfectParries + (kind === 'parry' ? 1 : 0),
      perfectDodges: prev.perfectDodges + (kind === 'dodge' ? 1 : 0),
      bossDefeatedCount: prev.bossDefeatedCount + (kind === 'boss' ? 1 : 0),
    }));
  }, []);

  const resetProgress = useCallback(() => {
    const fresh = createInitialSaveState();
    setSave(fresh);
    persistGreedSave(fresh);
  }, []);

  return {
    save,
    stats,
    bookToast,
    clearBookToast: useCallback(() => setBookToast(null), []),
    collectCard,
    collectWildDropToPocket,
    sealPockets,
    dropPocketsAt,
    reclaimLostBeacon,
    rescueWisp,
    equipCard,
    fuseCards,
    lightBrazier,
    recordTrialClear,
    recordCombatStat,
    resetProgress,
  };
}
