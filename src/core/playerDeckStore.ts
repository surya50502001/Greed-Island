/**
 * playerDeckStore.ts — Player Binder & Active Deck State
 *
 * Manages owned card copies, charges, soul-bound attributes, the 4-card
 * active deck, and combat style selection. Persisted to localStorage.
 *
 * GDD.md §2.1 – 2.4
 *
 * Design note: this store uses pure functions + a React hook so it can be
 * consumed anywhere without coupling to React internals. The existing
 * src/domain/cards/ layer (CardInventory / ActiveCardLoadout) is left intact
 * for Raid, SpellTravel, and existing tests.
 */

import { useState, useCallback, useEffect } from 'react';
import {
  getMasterCard,
  getCopiesRequiredForNextLevel,
  MAX_CARD_LEVEL,
} from './cards';
import type { CombatStyleId } from './combatStyles';

// ─── Owned Card State ─────────────────────────────────────────────────────────

export interface OwnedCardState {
  /** Unique card ID matching MasterCardDefinition.id. */
  cardId: string;
  /** Current level 1–10. */
  level: number;
  /** Duplicate copies in hand (used for fusion). */
  copies: number;
  /**
   * Remaining charges for charge-based cards; null for cooldown-only cards.
   * GDD.md §2.4: +5 charges per duplicate copy fused for charge-based cards.
   */
  charges: number | null;
  /**
   * Whether this is one of the player's 3 soul-bound attribute cards.
   * Soul-bound cards cannot be dropped, stolen, traded, or wagered. §2.2
   */
  isSoulbound: boolean;
}

// ─── Full Player Deck State ───────────────────────────────────────────────────

export interface PlayerDeckState {
  /** All owned cards keyed by cardId. */
  ownedCards: Record<string, OwnedCardState>;
  /**
   * IDs of the 3 soul-bound attribute cards (max 3).
   * Subset of ownedCards keys where isSoulbound === true.
   */
  soulboundCardIds: [string | null, string | null, string | null];
  /**
   * Active 4-card deck synced to hotbar slots 1–4.
   * null means the slot is empty.
   */
  activeDeck: [string | null, string | null, string | null, string | null];
  /** Selected combat style (affects HP, Atk, Def, cooldown haste). */
  combatStyle: CombatStyleId;
  /** Usage frequency per cardId so the spinning radial dial surfaces favorite cards first. */
  cardUsageCounts: Record<string, number>;
}

// ─── Default / Starter State ──────────────────────────────────────────────────

/**
 * IDs unlocked in the starter kit — includes every card the player needs
 * on day-1 so Flight, Energy Sword, Stealth, and two new Milestone-A cards
 * are immediately available.
 *
 * Per user request phantom_cloak (Invisibility) is included alongside:
 *   weapon        → Energy Sword (existing combat system)
 *   gale_flight   → Flight toggle (maps to isFlying)
 *   phantom_cloak → Invisibility (maps to setInvisTimer)
 *   ignis_bolt    → Charge-based projectile (5 starting charges)
 *   aegis_barrier → Cooldown defense
 */
/** Temporary toggle so players can equip and cast Heroic Trump cards right now before requirement gating is added. */
export const HEROIC_TRUMP_UNLOCKED_BY_DEFAULT = true;

const STARTER_CARD_IDS: string[] = [
  'weapon',      // Energy / Shadow Slime Sword
  'gale_flight', // Gale Flight
  'i_am_atomic', // I Am Atomic
  'igris_wrath', // Igris Wrath
  'accompany',   // Accompany travel out of Safe City
];

const ALLOWED_CARD_SET = new Set<string>(STARTER_CARD_IDS);

/** Default 4-slot active deck for new players. */
const DEFAULT_ACTIVE_DECK: PlayerDeckState['activeDeck'] = [
  'weapon',      // Slot 1 — Sword
  'gale_flight', // Slot 2 — Gale Flight
  'i_am_atomic', // Slot 3 — I Am Atomic
  'igris_wrath', // Slot 4 — Igris Wrath
];

function buildStarterCard(cardId: string): OwnedCardState {
  const masterDef = getMasterCard(cardId);
  const isCharge = masterDef ? masterDef.chargesPerCopy !== null : false;
  return {
    cardId,
    level: 1,
    copies: 0,
    charges: isCharge ? (masterDef?.initialCharges ?? 5) : null,
    isSoulbound: false,
  };
}

export function createDefaultDeckState(): PlayerDeckState {
  const ownedCards: Record<string, OwnedCardState> = {};
  for (const id of STARTER_CARD_IDS) {
    ownedCards[id] = buildStarterCard(id);
  }
  return {
    ownedCards,
    soulboundCardIds: [null, null, null],
    activeDeck: [...DEFAULT_ACTIVE_DECK],
    combatStyle: 'MAGE',
    cardUsageCounts: {},
  };
}

// ─── Pure State Operations ────────────────────────────────────────────────────

/**
 * Grants `count` duplicate copies of a card to the player.
 * - If the player doesn't own the card yet, it is unlocked at Level 1.
 * - For charge-based cards, each copy grants +5 charges (beyond the first unlock).
 * GDD.md §2.4
 */
export function grantCardCopy(
  state: PlayerDeckState,
  cardId: string,
  count = 1
): PlayerDeckState {
  if (count <= 0) return state;
  const existing = state.ownedCards[cardId];
  const masterDef = getMasterCard(cardId);
  const isCharge = masterDef?.chargesPerCopy !== null && masterDef?.chargesPerCopy !== undefined;

  if (!existing) {
    // First unlock
    const starterCard = buildStarterCard(cardId);
    // Extra copies beyond the first become stored duplicates
    const extraCopies = count - 1;
    const extraCharges = isCharge ? extraCopies * 5 : 0;
    return {
      ...state,
      ownedCards: {
        ...state.ownedCards,
        [cardId]: {
          ...starterCard,
          copies: extraCopies,
          charges:
            starterCard.charges !== null
              ? (starterCard.charges) + extraCharges
              : null,
        },
      },
    };
  }

  // Already owned: add duplicate copies and charges
  const addedCharges = isCharge ? count * 5 : 0;
  return {
    ...state,
    ownedCards: {
      ...state.ownedCards,
      [cardId]: {
        ...existing,
        copies: existing.copies + count,
        charges:
          existing.charges !== null
            ? existing.charges + addedCharges
            : null,
      },
    },
  };
}

export type FuseCardResult =
  | { success: true; state: PlayerDeckState }
  | { success: false; reason: 'not_owned' | 'max_level' | 'insufficient_copies' };

/**
 * Fuses duplicate copies to advance a card from currentLevel → currentLevel + 1.
 * Charges are granted on duplicate copy acquisition in grantCardCopy (+5 per copy).
 * GDD.md §2.1 "Level Fusion (Lv. 1 → Lv. 10)"
 */
export function fuseCard(state: PlayerDeckState, cardId: string): FuseCardResult {
  const owned = state.ownedCards[cardId];
  if (!owned) return { success: false, reason: 'not_owned' };
  if (owned.level >= MAX_CARD_LEVEL) return { success: false, reason: 'max_level' };

  const masterDef = getMasterCard(cardId);
  const required = masterDef
    ? getCopiesRequiredForNextLevel(masterDef, owned.level)
    : owned.level * 2; // fallback for legacy/domain cards

  if (required === null || owned.copies < required) {
    return { success: false, reason: 'insufficient_copies' };
  }

  return {
    success: true,
    state: {
      ...state,
      ownedCards: {
        ...state.ownedCards,
        [cardId]: {
          ...owned,
          level: owned.level + 1,
          copies: owned.copies - required,
        },
      },
    },
  };
}

/**
 * Equips a card to an active deck slot (0–3).
 * Removes the card from any other slot it was previously in.
 */
export function equipCardToActiveDeck(
  state: PlayerDeckState,
  cardId: string,
  slotIndex: 0 | 1 | 2 | 3
): PlayerDeckState {
  if (!state.ownedCards[cardId]) return state; // must own the card
  const nextDeck = [...state.activeDeck] as PlayerDeckState['activeDeck'];
  // Remove from any existing slot
  for (let i = 0; i < 4; i++) {
    if (nextDeck[i] === cardId) nextDeck[i] = null;
  }
  nextDeck[slotIndex] = cardId;
  return { ...state, activeDeck: nextDeck };
}

/** Clears the card in a specific active deck slot. */
export function unequipActiveDeckSlot(
  state: PlayerDeckState,
  slotIndex: 0 | 1 | 2 | 3
): PlayerDeckState {
  const nextDeck = [...state.activeDeck] as PlayerDeckState['activeDeck'];
  nextDeck[slotIndex] = null;
  return { ...state, activeDeck: nextDeck };
}

/**
 * Consumes 1 charge from a charge-based card when it is cast.
 * No-ops if the card doesn't use charges.
 */
export function consumeCardCharge(state: PlayerDeckState, cardId: string): PlayerDeckState {
  const owned = state.ownedCards[cardId];
  if (!owned || owned.charges === null || owned.charges <= 0) return state;
  return {
    ...state,
    ownedCards: {
      ...state.ownedCards,
      [cardId]: { ...owned, charges: owned.charges - 1 },
    },
  };
}

export type SetSoulboundResult =
  | { success: true; state: PlayerDeckState }
  | { success: false; reason: 'not_owned' | 'max_soulbound_reached' | 'already_soulbound' };

/**
 * Marks a card as soul-bound (up to 3 total).
 * Auto-unlocks master catalog cards at Level 1 if not yet owned so players
 * can choose any of the 20 starter attributes on the Start Screen / Customizer.
 * Soul-bound cards cannot be dropped, stolen, traded, or wagered. GDD.md §2.2
 */
export function setSoulboundCard(
  state: PlayerDeckState,
  cardId: string
): SetSoulboundResult {
  const existingOwned = state.ownedCards[cardId];
  const masterDef = getMasterCard(cardId);
  if (!existingOwned && !masterDef) return { success: false, reason: 'not_owned' };

  const baseCard = existingOwned ?? buildStarterCard(cardId);
  if (baseCard.isSoulbound) return { success: false, reason: 'already_soulbound' };

  const currentCount = state.soulboundCardIds.filter(Boolean).length;
  if (currentCount >= 3) return { success: false, reason: 'max_soulbound_reached' };

  // Fill first null slot
  const nextSoulbound = [...state.soulboundCardIds] as PlayerDeckState['soulboundCardIds'];
  const emptyIdx = nextSoulbound.findIndex((id) => id === null);
  if (emptyIdx === -1) return { success: false, reason: 'max_soulbound_reached' };
  nextSoulbound[emptyIdx] = cardId;

  return {
    success: true,
    state: {
      ...state,
      soulboundCardIds: nextSoulbound,
      ownedCards: {
        ...state.ownedCards,
        [cardId]: { ...baseCard, isSoulbound: true },
      },
    },
  };
}

/** Removes the soul-bound flag from a card. */
export function clearSoulboundCard(
  state: PlayerDeckState,
  cardId: string
): PlayerDeckState {
  const owned = state.ownedCards[cardId];
  if (!owned || !owned.isSoulbound) return state;

  const nextSoulbound = state.soulboundCardIds.map((id) =>
    id === cardId ? null : id
  ) as PlayerDeckState['soulboundCardIds'];

  return {
    ...state,
    soulboundCardIds: nextSoulbound,
    ownedCards: {
      ...state.ownedCards,
      [cardId]: { ...owned, isSoulbound: false },
    },
  };
}

/** Changes the player's combat style. */
export function setCombatStyle(
  state: PlayerDeckState,
  style: CombatStyleId
): PlayerDeckState {
  return { ...state, combatStyle: style };
}

/** Increments usage frequency for a card (cast or equip) to prioritize favorite spells on the dial. */
export function recordCardUsage(
  state: PlayerDeckState,
  cardId: string
): PlayerDeckState {
  return {
    ...state,
    cardUsageCounts: {
      ...state.cardUsageCounts,
      [cardId]: (state.cardUsageCounts[cardId] ?? 0) + 1,
    },
  };
}

/**
 * Returns owned card IDs ordered by:
 * 1. Most frequently used (`cardUsageCounts[id]` descending)
 * 2. Active deck slot membership (`1–4` order)
 * 3. Card level descending
 * 4. Alphabetical card ID
 */
export function getPreferredCardIds(state: PlayerDeckState): string[] {
  const activeRank = new Map<string, number>();
  state.activeDeck.forEach((id, idx) => {
    if (id && !activeRank.has(id)) activeRank.set(id, idx);
  });

  return Object.keys(state.ownedCards).sort((a, b) => {
    const usageDiff = (state.cardUsageCounts[b] ?? 0) - (state.cardUsageCounts[a] ?? 0);
    if (usageDiff !== 0) return usageDiff;

    const slotA = activeRank.get(a);
    const slotB = activeRank.get(b);
    if (slotA !== undefined && slotB !== undefined) return slotA - slotB;
    if (slotA !== undefined) return -1;
    if (slotB !== undefined) return 1;

    const levelDiff = (state.ownedCards[b]?.level ?? 1) - (state.ownedCards[a]?.level ?? 1);
    if (levelDiff !== 0) return levelDiff;

    return a.localeCompare(b);
  });
}

// ─── localStorage Persistence ─────────────────────────────────────────────────

const STORAGE_KEY = 'greed_island_player_deck_v2';

export function loadDeckState(): PlayerDeckState {
  if (typeof window === 'undefined') return createDefaultDeckState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultDeckState();
    const parsed = JSON.parse(raw) as Partial<PlayerDeckState>;

    const defaultState = createDefaultDeckState();
    const ownedCards: Record<string, OwnedCardState> = { ...defaultState.ownedCards };
    if (parsed.ownedCards) {
      for (const [id, entry] of Object.entries(parsed.ownedCards)) {
        if (ALLOWED_CARD_SET.has(id) && entry) {
          ownedCards[id] = entry;
        }
      }
    }

    const rawDeck = parsed.activeDeck ?? defaultState.activeDeck;
    const sanitizedDeck = rawDeck.map((slot, idx) =>
      slot && ALLOWED_CARD_SET.has(slot) ? slot : defaultState.activeDeck[idx]
    ) as PlayerDeckState['activeDeck'];

    return {
      ownedCards,
      soulboundCardIds: (parsed.soulboundCardIds ?? [null, null, null]).map((id) =>
        id && ALLOWED_CARD_SET.has(id) ? id : null
      ) as PlayerDeckState['soulboundCardIds'],
      activeDeck: sanitizedDeck,
      combatStyle: (parsed.combatStyle ?? 'MAGE') as CombatStyleId,
      cardUsageCounts: parsed.cardUsageCounts ?? {},
    };
  } catch {
    return createDefaultDeckState();
  }
}

export function saveDeckState(state: PlayerDeckState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

// ─── React Hook ───────────────────────────────────────────────────────────────

export function usePlayerDeckStore() {
  const [state, setState] = useState<PlayerDeckState>(loadDeckState);

  // Persist on every state change
  useEffect(() => {
    saveDeckState(state);
  }, [state]);

  const grantCopy = useCallback((cardId: string, count = 1) => {
    setState((prev) => grantCardCopy(prev, cardId, count));
  }, []);

  const fuse = useCallback(
    (cardId: string): FuseCardResult => {
      let result!: FuseCardResult;
      setState((prev) => {
        result = fuseCard(prev, cardId);
        return result.success ? result.state : prev;
      });
      return result;
    },
    []
  );

  const equipCard = useCallback((cardId: string, slotIndex: 0 | 1 | 2 | 3) => {
    setState((prev) => equipCardToActiveDeck(prev, cardId, slotIndex));
  }, []);

  const unequipSlot = useCallback((slotIndex: 0 | 1 | 2 | 3) => {
    setState((prev) => unequipActiveDeckSlot(prev, slotIndex));
  }, []);

  const consumeCharge = useCallback((cardId: string) => {
    setState((prev) => consumeCardCharge(prev, cardId));
  }, []);

  const setSoulbound = useCallback(
    (cardId: string): SetSoulboundResult => {
      let result!: SetSoulboundResult;
      setState((prev) => {
        result = setSoulboundCard(prev, cardId);
        return result.success ? result.state : prev;
      });
      return result;
    },
    []
  );

  const clearSoulbound = useCallback((cardId: string) => {
    setState((prev) => clearSoulboundCard(prev, cardId));
  }, []);

  const setStyle = useCallback((style: CombatStyleId) => {
    setState((prev) => setCombatStyle(prev, style));
  }, []);

  const recordUsage = useCallback((cardId: string) => {
    setState((prev) => recordCardUsage(prev, cardId));
  }, []);

  /** Grants +1 duplicate copy (and +5 charges for charge-based cards). Debug helper. */
  const debugGrantCopy = useCallback((cardId: string) => {
    setState((prev) => grantCardCopy(prev, cardId, 1));
  }, []);

  return {
    state,
    setState,
    grantCopy,
    fuse,
    equipCard,
    unequipSlot,
    consumeCharge,
    setSoulbound,
    clearSoulbound,
    setStyle,
    recordUsage,
    debugGrantCopy,
  } as const;
}
