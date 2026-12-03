/**
 * playerPersistenceStore.ts
 *
 * Local-first persistent player economy, equipment, potions, sealed Card-Material
 * purchases, and last world position saved in `localStorage`.
 *
 * Safe-City Rule:
 *   Items bought inside the Anti-Magic Safe City enter `sealedCards` in Card Material
 *   form and CANNOT be spawned/materialized while inside the Safe City Dome.
 *   Players must walk out, fly out (past the boundary), or cast Accompany out of
 *   the town to materialize ("Gain!") their cards into equipped Armor & usable Potions.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export type ShopItemCategory = 'armor' | 'potion';

export interface ShopItemDefinition {
  id: string;
  cardNumber: string;
  name: string;
  category: ShopItemCategory;
  priceJenny: number;
  description: string;
  accentColor: string;
  /** Bonus Max HP when materialized & equipped (armor only). */
  hpBonus?: number;
  /** Flat damage mitigation bonus (armor only). */
  defenseBonus?: number;
  /** HP restored when consumed (potion only). */
  healAmount?: number;
}

export const INITIAL_PLAYER_JENNY = 1500;

export const CITY_SHOP_CATALOG: ReadonlyArray<ShopItemDefinition> = [
  {
    id: 'leather_vest',
    cardNumber: 'GI-101',
    name: 'Traveler Leather Vest',
    category: 'armor',
    priceJenny: 350,
    description: 'Supple monster-hide vest. Materialize outside the dome for +25 Max HP and +12 DEF.',
    accentColor: '#d97706',
    hpBonus: 25,
    defenseBonus: 12,
  },
  {
    id: 'iron_brigandine',
    cardNumber: 'GI-102',
    name: 'Knight Iron Brigandine',
    category: 'armor',
    priceJenny: 750,
    description: 'Forged Antokiba steel plate. Materialize outside the dome for +55 Max HP and +28 DEF.',
    accentColor: '#38bdf8',
    hpBonus: 55,
    defenseBonus: 28,
  },
  {
    id: 'shadow_mantle',
    cardNumber: 'GI-103',
    name: 'Shadow-Weave Mantle',
    category: 'armor',
    priceJenny: 1200,
    description: 'Arcane-threaded obsidian mantle. Materialize outside the dome for +90 Max HP and +42 DEF.',
    accentColor: '#a855f7',
    hpBonus: 90,
    defenseBonus: 42,
  },
  {
    id: 'healing_vial',
    cardNumber: 'GI-201',
    name: 'Crimson Healing Vial',
    category: 'potion',
    priceJenny: 120,
    description: 'Restorative alchemist flask. Materialize outside the dome to gain a +45 HP Potion.',
    accentColor: '#ef4444',
    healAmount: 45,
  },
  {
    id: 'greater_elixir',
    cardNumber: 'GI-202',
    name: 'Greater Aether Elixir',
    category: 'potion',
    priceJenny: 280,
    description: 'Concentrated sanctuary elixir. Materialize outside the dome to gain a +100 HP Potion.',
    accentColor: '#10b981',
    healAmount: 100,
  },
];

export const SHOP_ITEM_MAP: ReadonlyMap<string, ShopItemDefinition> = new Map(
  CITY_SHOP_CATALOG.map((item) => [item.id, item])
);

export interface PersistedPlayerState {
  jenny: number;
  /** Purchases stored in sealed Card-Material form until materialized outside the Safe City dome. */
  sealedCards: Record<string, number>;
  /** Materialized armors unlocked for equipping. */
  ownedArmors: string[];
  equippedArmorId: string | null;
  /** Materialized usable potions keyed by itemId -> quantity. */
  potions: Record<string, number>;
  /** Last saved world position for local persistence across reloads. */
  lastPosition: { x: number; y: number; z: number } | null;
  /** Buildings whose one-time welcome/bounty/gift reward has been claimed. */
  claimedBuildings: Record<string, boolean>;
  /** Discovered city buildings visited by the player. */
  discoveredBuildings: string[];
  /** Bonus Max HP granted by resting at the Golden Griffin Inn or Shrine. */
  wellRestedBonusHp: number;
}

const PERSISTENCE_STORAGE_KEY = 'greed_island_player_progress_v2';

export function createDefaultPersistenceState(): PersistedPlayerState {
  return {
    jenny: INITIAL_PLAYER_JENNY,
    sealedCards: {},
    ownedArmors: [],
    equippedArmorId: null,
    potions: {},
    lastPosition: null,
    claimedBuildings: {},
    discoveredBuildings: [],
    wellRestedBonusHp: 0,
  };
}

export function loadPlayerPersistence(): PersistedPlayerState {
  if (typeof window === 'undefined') return createDefaultPersistenceState();
  try {
    const raw =
      window.localStorage.getItem(PERSISTENCE_STORAGE_KEY) ??
      window.localStorage.getItem('greed_island_player_progress_v1');
    if (!raw) return createDefaultPersistenceState();
    const parsed = JSON.parse(raw) as Partial<PersistedPlayerState>;
    const def = createDefaultPersistenceState();
    return {
      jenny: typeof parsed.jenny === 'number' && Number.isFinite(parsed.jenny) ? Math.max(0, parsed.jenny) : def.jenny,
      sealedCards: parsed.sealedCards ?? {},
      ownedArmors: Array.isArray(parsed.ownedArmors) ? parsed.ownedArmors : [],
      equippedArmorId: typeof parsed.equippedArmorId === 'string' ? parsed.equippedArmorId : null,
      potions: parsed.potions ?? {},
      lastPosition:
        parsed.lastPosition &&
        Number.isFinite(parsed.lastPosition.x) &&
        Number.isFinite(parsed.lastPosition.y) &&
        Number.isFinite(parsed.lastPosition.z)
          ? parsed.lastPosition
          : null,
      claimedBuildings: parsed.claimedBuildings ?? {},
      discoveredBuildings: Array.isArray(parsed.discoveredBuildings) ? parsed.discoveredBuildings : [],
      wellRestedBonusHp:
        typeof parsed.wellRestedBonusHp === 'number' && Number.isFinite(parsed.wellRestedBonusHp)
          ? Math.max(0, parsed.wellRestedBonusHp)
          : 0,
    };
  } catch {
    return createDefaultPersistenceState();
  }
}

export function savePlayerPersistence(state: PersistedPlayerState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PERSISTENCE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota issues
  }
}

export interface PurchaseResult {
  success: boolean;
  state: PersistedPlayerState;
  message: string;
  reason?: 'unknown_item' | 'insufficient_jenny' | 'already_owned_armor';
}

/**
 * Buys an item inside the Safe City Shop in **Card Material** form (`sealedCards`).
 * Cannot be materialized into active gear/potions until outside the Anti-Magic Dome.
 */
export function buyShopItemAsCardMaterial(
  state: PersistedPlayerState,
  itemId: string
): PurchaseResult {
  const item = SHOP_ITEM_MAP.get(itemId);
  if (!item) {
    return {
      success: false,
      state,
      message: 'Item not found in Antokiba Shop catalog.',
      reason: 'unknown_item',
    };
  }

  if (
    item.category === 'armor' &&
    (state.ownedArmors.includes(itemId) || (state.sealedCards[itemId] ?? 0) > 0)
  ) {
    return {
      success: false,
      state,
      message: `${item.name} is already owned or sealed in your Card Book.`,
      reason: 'already_owned_armor',
    };
  }

  if (state.jenny < item.priceJenny) {
    return {
      success: false,
      state,
      message: `Not enough Jenny (${item.priceJenny} J required).`,
      reason: 'insufficient_jenny',
    };
  }

  return {
    success: true,
    message: `Bought ${item.name} as Card Material! Exit dome or cast Accompany to Gain!`,
    state: {
      ...state,
      jenny: state.jenny - item.priceJenny,
      sealedCards: {
        ...state.sealedCards,
        [itemId]: (state.sealedCards[itemId] ?? 0) + 1,
      },
    },
  };
}

export interface MaterializeResult {
  success: boolean;
  state: PersistedPlayerState;
  message: string;
  item?: ShopItemDefinition;
  reason?: 'inside_anti_magic_dome' | 'not_in_sealed_cards' | 'unknown_item';
}

/**
 * Converts a sealed Card Material ("Gain!") into usable Armor or Potion.
 * Strictly blocked inside the Safe City Anti-Magic Dome.
 */
export function materializeCardMaterial(
  state: PersistedPlayerState,
  itemId: string,
  isInsideSafeDome: boolean
): MaterializeResult {
  if (isInsideSafeDome) {
    return {
      success: false,
      state,
      message:
        'Anti-Magic Dome active: walk out, fly out, or cast Accompany outside town to Gain!',
      reason: 'inside_anti_magic_dome',
    };
  }

  const item = SHOP_ITEM_MAP.get(itemId);
  if (!item) {
    return {
      success: false,
      state,
      message: 'Unknown card material.',
      reason: 'unknown_item',
    };
  }

  const count = state.sealedCards[itemId] ?? 0;
  if (count <= 0) {
    return {
      success: false,
      state,
      message: 'No sealed copies left to materialize.',
      reason: 'not_in_sealed_cards',
    };
  }

  const nextSealed = { ...state.sealedCards };
  if (count === 1) {
    delete nextSealed[itemId];
  } else {
    nextSealed[itemId] = count - 1;
  }

  if (item.category === 'armor') {
    const ownedArmors = state.ownedArmors.includes(itemId)
      ? state.ownedArmors
      : [...state.ownedArmors, itemId];
    return {
      success: true,
      item,
      message: `GAIN! Materialized & equipped ${item.name} (+${item.hpBonus ?? 0} HP, +${item.defenseBonus ?? 0} DEF)!`,
      state: {
        ...state,
        sealedCards: nextSealed,
        ownedArmors,
        equippedArmorId: itemId,
      },
    };
  }

  return {
    success: true,
    item,
    message: `GAIN! Materialized ${item.name} (+${item.healAmount ?? 0} HP Potion, press [H] to drink)!`,
    state: {
      ...state,
      sealedCards: nextSealed,
      potions: {
        ...state.potions,
        [itemId]: (state.potions[itemId] ?? 0) + 1,
      },
    },
  };
}

export function consumePotion(
  state: PersistedPlayerState,
  itemId: string
): { success: boolean; healAmount: number; state: PersistedPlayerState } {
  const item = SHOP_ITEM_MAP.get(itemId);
  const count = state.potions[itemId] ?? 0;
  if (!item || item.category !== 'potion' || count <= 0) {
    return { success: false, healAmount: 0, state };
  }
  const nextPotions = { ...state.potions };
  if (count === 1) delete nextPotions[itemId];
  else nextPotions[itemId] = count - 1;

  return {
    success: true,
    healAmount: item.healAmount ?? 40,
    state: {
      ...state,
      potions: nextPotions,
    },
  };
}

export interface BuildingInteractionOutcome {
  success: boolean;
  state: PersistedPlayerState;
  message: string;
  jennyAwarded: number;
  cardAwarded?: string;
}

export function applyBuildingInteraction(
  state: PersistedPlayerState,
  opts: {
    buildingId: string;
    buildingName: string;
    rewardJenny?: number;
    grantPotionCardId?: string;
    wellRestedBonusHp?: number;
    healAmount?: number;
  }
): BuildingInteractionOutcome {
  const discovered = state.discoveredBuildings.includes(opts.buildingId)
    ? state.discoveredBuildings
    : [...state.discoveredBuildings, opts.buildingId];

  const alreadyClaimed = Boolean(state.claimedBuildings[opts.buildingId]);
  let jenny = state.jenny;
  let sealedCards = state.sealedCards;
  let wellRestedBonusHp = state.wellRestedBonusHp;
  const claimedBuildings = { ...state.claimedBuildings };

  let jennyAwarded = 0;
  let cardAwarded: string | undefined;
  const msgs: string[] = [];

  if (!alreadyClaimed) {
    if (opts.rewardJenny && opts.rewardJenny > 0) {
      jenny += opts.rewardJenny;
      jennyAwarded = opts.rewardJenny;
      claimedBuildings[opts.buildingId] = true;
      msgs.push(`+${opts.rewardJenny} Jenny received`);
    }
    if (opts.grantPotionCardId) {
      const def = SHOP_ITEM_MAP.get(opts.grantPotionCardId);
      sealedCards = {
        ...sealedCards,
        [opts.grantPotionCardId]: (sealedCards[opts.grantPotionCardId] ?? 0) + 1,
      };
      claimedBuildings[opts.buildingId] = true;
      cardAwarded = def?.name ?? opts.grantPotionCardId;
      msgs.push(`Received ${cardAwarded} (Card Material)`);
    }
  }

  if (opts.wellRestedBonusHp && opts.wellRestedBonusHp > wellRestedBonusHp) {
    wellRestedBonusHp = opts.wellRestedBonusHp;
    msgs.push(`Well-Rested Max HP +${opts.wellRestedBonusHp}`);
  }
  if (opts.healAmount && opts.healAmount > 0) {
    msgs.push(opts.healAmount >= 999 ? 'Full HP Restored' : `+${opts.healAmount} HP Restored`);
  }

  if (msgs.length === 0) {
    msgs.push(`Visited ${opts.buildingName} (${discovered.length} city landmarks discovered)`);
  }

  return {
    success: true,
    state: {
      ...state,
      jenny,
      sealedCards,
      wellRestedBonusHp,
      claimedBuildings,
      discoveredBuildings: discovered,
    },
    message: msgs.join(' · '),
    jennyAwarded,
    cardAwarded,
  };
}

export function getArmorBonuses(armorId: string | null): { hpBonus: number; defenseBonus: number } {
  if (!armorId) return { hpBonus: 0, defenseBonus: 0 };
  const item = SHOP_ITEM_MAP.get(armorId);
  if (!item || item.category !== 'armor') return { hpBonus: 0, defenseBonus: 0 };
  return {
    hpBonus: item.hpBonus ?? 0,
    defenseBonus: item.defenseBonus ?? 0,
  };
}

export function usePlayerPersistenceStore() {
  const [persistence, setPersistence] = useState<PersistedPlayerState>(loadPlayerPersistence);
  const latestRef = useRef<PersistedPlayerState>(persistence);
  latestRef.current = persistence;

  useEffect(() => {
    savePlayerPersistence(persistence);
  }, [persistence]);

  const buyItem = useCallback((itemId: string): PurchaseResult => {
    const res = buyShopItemAsCardMaterial(latestRef.current, itemId);
    if (res.success) {
      latestRef.current = res.state;
      setPersistence(res.state);
    }
    return res;
  }, []);

  const materializeItem = useCallback(
    (itemId: string, isInsideSafeDome: boolean): MaterializeResult => {
      const res = materializeCardMaterial(latestRef.current, itemId, isInsideSafeDome);
      if (res.success) {
        latestRef.current = res.state;
        setPersistence(res.state);
      }
      return res;
    },
    []
  );

  const useBestPotion = useCallback((): { success: boolean; healAmount: number; itemName?: string } => {
    const prev = latestRef.current;
    const candidateId =
      (prev.potions['healing_vial'] ?? 0) > 0
        ? 'healing_vial'
        : (prev.potions['greater_elixir'] ?? 0) > 0
          ? 'greater_elixir'
          : null;
    if (!candidateId) return { success: false, healAmount: 0 };
    const res = consumePotion(prev, candidateId);
    if (res.success) {
      latestRef.current = res.state;
      setPersistence(res.state);
      return {
        success: true,
        healAmount: res.healAmount,
        itemName: SHOP_ITEM_MAP.get(candidateId)?.name,
      };
    }
    return { success: false, healAmount: 0 };
  }, []);

  const interactWithBuilding = useCallback(
    (opts: {
      buildingId: string;
      buildingName: string;
      rewardJenny?: number;
      grantPotionCardId?: string;
      wellRestedBonusHp?: number;
      healAmount?: number;
    }): BuildingInteractionOutcome => {
      const res = applyBuildingInteraction(latestRef.current, opts);
      latestRef.current = res.state;
      setPersistence(res.state);
      return res;
    },
    []
  );

  const markBuildingDiscovered = useCallback((buildingId: string) => {
    setPersistence((prev) => {
      if (prev.discoveredBuildings.includes(buildingId)) return prev;
      const next = {
        ...prev,
        discoveredBuildings: [...prev.discoveredBuildings, buildingId],
      };
      latestRef.current = next;
      return next;
    });
  }, []);

  const equipArmor = useCallback((armorId: string | null) => {
    setPersistence((prev) => {
      if (armorId !== null && !prev.ownedArmors.includes(armorId)) return prev;
      return { ...prev, equippedArmorId: armorId };
    });
  }, []);

  const addJenny = useCallback((amount: number) => {
    if (amount <= 0) return;
    setPersistence((prev) => ({ ...prev, jenny: prev.jenny + Math.round(amount) }));
  }, []);

  const savePosition = useCallback((x: number, y: number, z: number) => {
    setPersistence((prev) => ({ ...prev, lastPosition: { x, y, z } }));
  }, []);

  return {
    persistence,
    buyItem,
    materializeItem,
    useBestPotion,
    interactWithBuilding,
    markBuildingDiscovered,
    equipArmor,
    addJenny,
    savePosition,
  } as const;
}
