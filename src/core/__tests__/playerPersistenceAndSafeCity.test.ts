import { describe, expect, it } from 'vitest';
import {
  applyBuildingInteraction,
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
  SAFE_CITY_ELEVATION,
  SAFE_CITY_SPAWN,
  SAFE_CITY_UPPER_ELEVATION,
  SHOPKEEPER_POS,
  findNearestInteractiveBuilding,
  getSafeCityBuildings,
  getSafeCityDecorativeProps,
  getSafeCityNpcs,
  isInsideSafeCityDome,
  isNearCityShopkeeper,
  sampleSafeCityTerrainHeight,
} from '../../world/safeCity';
import {
  getBannerStandardGeometry,
  getCitadelWaterfallsGeometry,
  getCityBuildingGeometry,
  getCityGatehouseGeometry,
  getCityPavementGeometry,
  getCityTreeGeometry,
  getCityWallSegmentGeometry,
  getCityWatchtowerGeometry,
  getFestivalBuntingGeometry,
  getHeroStatueMonumentGeometry,
  getMarketStallGeometry,
  getNoticeBoardGeometry,
  getProceduralNpcPartGeometries,
  getSanctuaryDomeGeometry,
  getStreetLampGeometry,
} from '../../world/nprCityGeometry';

describe('Local-First Persistence & Procedural NPR Antokiba Haven City', () => {
  it('starts new players with 1500 Jenny inside Antokiba Haven by Shopkeeper range rules', () => {
    const state = createDefaultPersistenceState();
    expect(state.jenny).toBe(INITIAL_PLAYER_JENNY);
    expect(state.jenny).toBe(1500);
    expect(state.ownedArmors).toEqual([]);
    expect(state.equippedArmorId).toBeNull();
    expect(state.sealedCards).toEqual({});
    expect(state.claimedBuildings).toEqual({});
    expect(state.discoveredBuildings).toEqual([]);
    expect(state.wellRestedBonusHp).toBe(0);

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

  it('defines a large multi-district interactive city with pure procedural NPR geometries & no empty buildings', () => {
    const buildings = getSafeCityBuildings();
    const decorative = getSafeCityDecorativeProps();
    const npcs = getSafeCityNpcs();

    expect(buildings.length).toBeGreaterThanOrEqual(30);
    expect(decorative.length).toBeGreaterThanOrEqual(50);
    expect(npcs.length).toBeGreaterThanOrEqual(24);

    // Every single building has a unique id, resident NPC, lore, interactable doorway, and valid geometry
    const seenIds = new Set<string>();
    for (const b of buildings) {
      expect(seenIds.has(b.id)).toBe(false);
      seenIds.add(b.id);
      expect(b.name.length).toBeGreaterThan(2);
      expect(b.residentName.length).toBeGreaterThan(2);
      expect(b.greeting.length).toBeGreaterThan(10);
      expect(b.actionLabel.length).toBeGreaterThan(3);

      const hit = findNearestInteractiveBuilding(
        b.interactPoint[0],
        b.interactPoint[1],
        b.interactPoint[2]
      );
      expect(hit).not.toBeNull();
    }

    // Citadel terrace & grand staircase smoothly rise from 10.5m -> 19.5m
    expect(sampleSafeCityTerrainHeight(SAFE_CITY_CENTER.x, SAFE_CITY_CENTER.z)).toBe(
      SAFE_CITY_ELEVATION
    );
    const stairMidY = sampleSafeCityTerrainHeight(SAFE_CITY_CENTER.x, SAFE_CITY_CENTER.z - 45);
    expect(stairMidY).toBeGreaterThan(SAFE_CITY_ELEVATION);
    expect(stairMidY).toBeLessThan(SAFE_CITY_UPPER_ELEVATION);
    expect(sampleSafeCityTerrainHeight(SAFE_CITY_CENTER.x, SAFE_CITY_CENTER.z - 77)).toBe(
      SAFE_CITY_UPPER_ELEVATION
    );

    // Verify procedural NPR geometries build non-empty indexed buffers with `aSurface`
    const samples = [
      getCityBuildingGeometry('guild_hall'),
      getCityBuildingGeometry('inn_tavern'),
      getCityBuildingGeometry('citadel_keep'),
      getCityWallSegmentGeometry(),
      getCityWatchtowerGeometry(),
      getCityGatehouseGeometry(),
      getMarketStallGeometry(0),
      getHeroStatueMonumentGeometry(),
      getNoticeBoardGeometry(),
      getBannerStandardGeometry('red'),
      getStreetLampGeometry(),
      getFestivalBuntingGeometry(),
      getCityTreeGeometry('sakura'),
      getCityPavementGeometry(SAFE_CITY_ELEVATION, SAFE_CITY_UPPER_ELEVATION),
      getCitadelWaterfallsGeometry(9),
      getSanctuaryDomeGeometry(SAFE_CITY_DOME_RADIUS),
    ];
    for (const geo of samples) {
      expect(geo.getAttribute('position').count).toBeGreaterThan(10);
      expect(geo.getAttribute('aSurface')).toBeDefined();
      expect(geo.getIndex()).not.toBeNull();
    }

    const npcParts = getProceduralNpcPartGeometries('guard', '#1e3a8a', '#0f172a');
    expect(npcParts.torso.getAttribute('aSurface')).toBeDefined();
    expect(npcParts.prop).not.toBeNull();
  });

  it('buys armor & potions as sealed Card Material in town, blocks materialization inside dome, and unlocks Gain! outside', () => {
    let state = createDefaultPersistenceState();

    const buyArmor = buyShopItemAsCardMaterial(state, 'leather_vest');
    expect(buyArmor.success).toBe(true);
    state = buyArmor.state;
    expect(state.jenny).toBe(1150);
    expect(state.sealedCards['leather_vest']).toBe(1);
    expect(state.ownedArmors).toEqual([]);

    const buyPotion1 = buyShopItemAsCardMaterial(state, 'healing_vial');
    state = buyPotion1.state;
    const buyPotion2 = buyShopItemAsCardMaterial(state, 'healing_vial');
    state = buyPotion2.state;
    expect(state.sealedCards['healing_vial']).toBe(2);
    expect(state.jenny).toBe(910);

    // Blocked inside dome
    const blockedInside = materializeCardMaterial(state, 'leather_vest', true);
    expect(blockedInside.success).toBe(false);
    expect(blockedInside.state.sealedCards['leather_vest']).toBe(1);

    // Unlocked outside dome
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

    const drink = consumePotion(state, 'healing_vial');
    expect(drink.success).toBe(true);
    expect(drink.healAmount).toBe(45);
    expect(drink.state.potions['healing_vial']).toBeUndefined();
  });

  it('persists building interactions, one-time bounties, well-rested bonus, and position in localStorage', () => {
    let state = createDefaultPersistenceState();

    const bountyRes = applyBuildingInteraction(state, {
      buildingId: 'bounty_board',
      buildingName: 'Hunter Bounty Board',
      rewardJenny: 200,
    });
    expect(bountyRes.jennyAwarded).toBe(200);
    state = bountyRes.state;
    expect(state.jenny).toBe(1700);
    expect(state.discoveredBuildings).toContain('bounty_board');

    // Second claim does not duplicate Jenny reward
    const bountyAgain = applyBuildingInteraction(state, {
      buildingId: 'bounty_board',
      buildingName: 'Hunter Bounty Board',
      rewardJenny: 200,
    });
    expect(bountyAgain.jennyAwarded).toBe(0);
    state = bountyAgain.state;
    expect(state.jenny).toBe(1700);

    // Inn grants Well-Rested Max HP
    const innRes = applyBuildingInteraction(state, {
      buildingId: 'golden_griffin_inn',
      buildingName: 'Golden Griffin Inn & Tavern',
      healAmount: 999,
      wellRestedBonusHp: 15,
    });
    state = innRes.state;
    expect(state.wellRestedBonusHp).toBe(15);

    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    };
    try {
      savePlayerPersistence(state);
      const reloaded = loadPlayerPersistence();
      expect(reloaded.jenny).toBe(1700);
      expect(reloaded.wellRestedBonusHp).toBe(15);
      expect(reloaded.claimedBuildings['bounty_board']).toBe(true);
      expect(reloaded.discoveredBuildings).toContain('golden_griffin_inn');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
