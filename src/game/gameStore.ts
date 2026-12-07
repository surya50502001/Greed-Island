import { useCallback, useEffect, useState } from 'react';
import {
  CARD_FUSION_RECIPES,
  GREED_CARDS_CATALOG,
  GREED_CARD_MAP,
  GreedCardDef,
  GreedCardId,
} from './cardsCatalog';

/**
 * gameStore.ts — Lean Greed Island 2.0 Persistent Progression & Binder Store
 *
 * Manages:
 *  - 20-Card Restricted Binder (owned cards, copies, Lv.1-5 rank upgrades, 4-slot active deck)
 *  - World Discovery State (claimed card caches, 3 Temple Braziers, Glide Trial best time, Boss kills)
 *  - Cumulative passive Hunter bonuses derived cleanly from collected Binder cards
 *  - Card Fusion at the Hunter's Campfire Outpost
 */

export interface OwnedCardRecord {
  level: number; // 1..5
  copies: number;
  discoveredAt: number;
}

export interface GreedIslandSaveState {
  version: 2;
  binder: Partial<Record<GreedCardId, OwnedCardRecord>>;
  activeDeck: [GreedCardId | null, GreedCardId | null, GreedCardId | null, GreedCardId | null];
  claimedCaches: Record<string, boolean>;
  litBraziers: [boolean, boolean, boolean];
  bossDefeatedCount: number;
  glideTrialBestSec: number | null;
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
}

const SAVE_KEY = 'greed_island_v2_save';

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
    claimedCaches: {},
    litBraziers: [false, false, false],
    bossDefeatedCount: 0,
    glideTrialBestSec: null,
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
      claimedCaches: { ...(parsed.claimedCaches ?? {}) },
      litBraziers: [
        Boolean(parsed.litBraziers?.[0]),
        Boolean(parsed.litBraziers?.[1]),
        Boolean(parsed.litBraziers?.[2]),
      ],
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

  return {
    maxHp,
    attackMult,
    nenGainMult,
    moveSpeedMult,
    critChance: Math.min(0.75, critChance),
    staggerMult,
    discoveredCount,
    totalCards: GREED_CARDS_CATALOG.length,
  };
}

/** Pure helper: grants a card into the Binder, auto-equipping if an active deck slot is free! */
export function grantCardToSave(
  state: GreedIslandSaveState,
  cardId: GreedCardId
): { state: GreedIslandSaveState; isNew: boolean; newLevel: number; autoEquippedSlot: number | null } {
  const def = GREED_CARD_MAP.get(cardId);
  const existing = state.binder[cardId];
  const isNew = !existing;
  const nextCopies = (existing?.copies ?? 0) + 1;
  const nextLevel = existing ? Math.min(5, existing.level + 1) : 1;

  const nextDeck: GreedIslandSaveState['activeDeck'] = [...state.activeDeck] as GreedIslandSaveState['activeDeck'];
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

/** Pure helper: equips an owned active card into deck slot 0..3 (swapping if already equipped). */
export function equipCardInSave(
  state: GreedIslandSaveState,
  cardId: GreedCardId,
  slotIdx: 0 | 1 | 2 | 3
): GreedIslandSaveState {
  const def = GREED_CARD_MAP.get(cardId);
  if (!def?.equipable || !state.binder[cardId]) return state;

  const nextDeck: GreedIslandSaveState['activeDeck'] = [...state.activeDeck] as GreedIslandSaveState['activeDeck'];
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
      const nextBraziers: [boolean, boolean, boolean] = [...prev.litBraziers] as [boolean, boolean, boolean];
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

  const recordGlideTrialClear = useCallback((sec: number) => {
    setSave((prev) => {
      const best = prev.glideTrialBestSec === null ? sec : Math.min(prev.glideTrialBestSec, sec);
      let nextState: GreedIslandSaveState = { ...prev, glideTrialBestSec: Number(best.toFixed(2)) };
      if (!prev.claimedCaches['glide_trial_reward']) {
        const res = grantCardToSave(nextState, 'igris_wrath');
        nextState = {
          ...res.state,
          claimedCaches: { ...res.state.claimedCaches, glide_trial_reward: true },
        };
        const def = GREED_CARD_MAP.get('igris_wrath')!;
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
  }, []);

  const recordCombatStat = useCallback(
    (kind: 'kill' | 'parry' | 'dodge' | 'boss') => {
      setSave((prev) => ({
        ...prev,
        totalKills: prev.totalKills + (kind === 'kill' || kind === 'boss' ? 1 : 0),
        perfectParries: prev.perfectParries + (kind === 'parry' ? 1 : 0),
        perfectDodges: prev.perfectDodges + (kind === 'dodge' ? 1 : 0),
        bossDefeatedCount: prev.bossDefeatedCount + (kind === 'boss' ? 1 : 0),
      }));
    },
    []
  );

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
    equipCard,
    fuseCards,
    lightBrazier,
    recordGlideTrialClear,
    recordCombatStat,
    resetProgress,
  };
}

