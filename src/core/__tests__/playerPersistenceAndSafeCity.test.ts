import { describe, expect, it } from 'vitest';
import {
  buyShopItemAsCardMaterial,
  consumePotion,
  createDefaultPersistenceState,
  getArmorBonuses,
  INITIAL_PLAYER_JENNY,
  loadPlayerPersistence,
  materializeCardMaterial,
  savePlayerPersistence,
} from '../playerPersistenceStore';
import {
  SAFE_CITY_CENTER,
  SAFE_CITY_DOME_RADIUS,
  SAFE_CITY_SPAWN,
  SHOPKEEPER_POS,
  isInsideSafeCityDome,
  isNearCityShopkeeper,
} from '../../world/safeCity';

describe('Local-First Persistence & Antokiba Haven Safe City Rules', () => {
  it('starts new players with 1500 Jenny inside Antokiba Haven by Shopkeeper range rules', () => {
    const state = createDefaultPersistenceState();
    expect(state.jenny).toBe(INITIAL_PLAYER_JENNY);
    expect(state.jenny).toBe(1500);
    expect(state.ownedArmors).toEqual([]);
    expect(state.equippedArmorId).toBeNull();
    expect(state.sealedCards).toEqual({});

    expect(isInsideSafeCityDome(SAFE_CITY_SPAWN.x, SAFE_CITY_SPAWN.z, SAFE_CITY_SPAWN.y)).toBe(true);
    expect(isInsideSafeCityDome(SHOPKEEPER_POS.x, SHOPKEEPER_POS.z, SHOPKEEPER_POS.y)).toBe(true);
    expect(isNearCityShopkeeper(SHOPKEEPER_POS.x, SHOPKEEPER_POS.z)).toBe(true);
    expect(
      isInsideSafeCityDome(
        SAFE_CITY_CENTER.x + SAFE_CITY_DOME_RADIUS + 8,
        SAFE_CITY_CENTER.z
      )
    ).toBe(false);
  });

  it('buys armor & potions as sealed Card Material in town, blocks materialization inside dome, and unlocks Gain! outside', () => {
    let state = createDefaultPersistenceState();

    // Buy Traveler Leather Vest (350 J) + 2 Crimson Healing Vials (240 J) inside town
    const buyArmor = buyShopItemAsCardMaterial(state, 'leather_vest');
    expect(buyArmor.success).toBe(true);
    state = buyArmor.state;
    expect(state.jenny).toBe(1150);
    expect(state.sealedCards['leather_vest']).toBe(1);
    expect(state.ownedArmors).toEqual([]);

    const buyPotion1 = buyShopItemAsCardMaterial(state, 'healing_vial');
    expect(buyPotion1.success).toBe(true);
    state = buyPotion1.state;
    const buyPotion2 = buyShopItemAsCardMaterial(state, 'healing_vial');
    expect(buyPotion2.success).toBe(true);
    state = buyPotion2.state;
    expect(state.sealedCards['healing_vial']).toBe(2);
    expect(state.jenny).toBe(910);

    // Attempting to materialize inside the Anti-Magic Dome fails cleanly
    const blockedInside = materializeCardMaterial(state, 'leather_vest', true);
    expect(blockedInside.success).toBe(false);
    expect(blockedInside.state.sealedCards['leather_vest']).toBe(1);
    expect(blockedInside.state.ownedArmors).toEqual([]);

    // Walking, flying out, or casting Accompany outside the dome allows Gain!
    const matArmor = materializeCardMaterial(state, 'leather_vest', false);
    expect(matArmor.success).toBe(true);
    state = matArmor.state;
    expect(state.sealedCards['leather_vest']).toBeUndefined();
    expect(state.ownedArmors).toContain('leather_vest');
    expect(state.equippedArmorId).toBe('leather_vest');
    expect(getArmorBonuses(state.equippedArmorId)).toEqual({ hpBonus: 25, defenseBonus: 12 });

    const matPotion = materializeCardMaterial(state, 'healing_vial', false);
    expect(matPotion.success).toBe(true);
    state = matPotion.state;
    expect(state.potions['healing_vial']).toBe(1);
    expect(state.sealedCards['healing_vial']).toBe(1);

    // Consuming potion heals and decrements ready potion stock
    const drink = consumePotion(state, 'healing_vial');
    expect(drink.success).toBe(true);
    expect(drink.healAmount).toBe(45);
    expect(drink.state.potions['healing_vial']).toBeUndefined();
  });

  it('persists Jenny, sealed Card Materials, armor, potions, and lastPosition in localStorage', () => {
    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    };
    try {
      let state = createDefaultPersistenceState();
      state = buyShopItemAsCardMaterial(state, 'iron_brigandine').state;
      state = materializeCardMaterial(state, 'iron_brigandine', false).state;
      state = { ...state, lastPosition: { x: 245, y: 12, z: -120 } };

      savePlayerPersistence(state);
      const reloaded = loadPlayerPersistence();
      expect(reloaded.jenny).toBe(750);
      expect(reloaded.ownedArmors).toEqual(['iron_brigandine']);
      expect(reloaded.equippedArmorId).toBe('iron_brigandine');
      expect(reloaded.lastPosition).toEqual({ x: 245, y: 12, z: -120 });
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
