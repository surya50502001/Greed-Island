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
  clampSafeCityCamera,
  findNearestInteractiveBuilding,
  getBuildingPhysics,
  getSafeCityBuildings,
  getSafeCityDecorativeProps,
  getSafeCityNpcs,
  isInsideSafeCityDome,
  isNearCityShopkeeper,
  resolveSafeCityCollision,
  sampleSafeCityTerrainHeight,
} from '../../world/safeCity';
import {
  getBannerStandardGeometry,
  getCitadelWaterfallsGeometry,
  getCityPavementGeometry,
  getCityTreeGeometry,
  getFestivalBuntingGeometry,
  getNoticeBoardGeometry,
  getSanctuaryDomeGeometry,
  getStreetLampGeometry,
} from '../../world/nprCityGeometry';

describe('Local-First Persistence & Enterable Free-Fire Antokiba Haven City', () => {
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

  it('builds a large multi-district city with real rigged human NPCs and zero primitive NPC meshes', () => {
    const buildings = getSafeCityBuildings();
    const decorative = getSafeCityDecorativeProps();
    const npcs = getSafeCityNpcs();

    expect(buildings.length).toBeGreaterThanOrEqual(30);
    expect(decorative.length).toBeGreaterThanOrEqual(50);
    expect(npcs.length).toBeGreaterThanOrEqual(24);

    // Every NPC references a real rigged humanoid `.glb` model (`hunter.glb`, `human.glb`, or `adventurer_human.glb`)
    for (const npc of npcs) {
      expect(npc.modelUrl).toMatch(/^\/models\/(adventurer_human|human|hunter)\.glb$/);
    }

    // Verify service counters are discoverable inside shops while residential houses remain pure walk-in
    const shopHit = findNearestInteractiveBuilding(
      SHOPKEEPER_POS.x,
      SHOPKEEPER_POS.y,
      SHOPKEEPER_POS.z
    );
    expect(shopHit?.id).toBe('quartermaster_armory');

    // Verify city infrastructure geometries build cleanly
    const samples = [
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
  });

  it('supports Free-Fire style walk-in building interiors, solid side walls, 2nd-floor staircases, and camera clamp', () => {
    const buildings = getSafeCityBuildings();
    const citadel = buildings.find((b) => b.id === 'high_citadel_keep')!;
    const guild = buildings.find((b) => b.id === 'hunters_guild')!;
    expect(citadel).toBeDefined();
    expect(guild).toBeDefined();

    // 1. Walk straight into Citadel Keep front open doorway (lx = 0, lz moving inside hall) without hitting wall!
    const doorPos = {
      x: citadel.position[0],
      y: citadel.position[1] + 0.3,
      z: citadel.position[2] + 9.0, // front doorway at z=+9.0
    };
    const hitDoor = resolveSafeCityCollision(doorPos, undefined, 0.44, 1.75);
    expect(hitDoor).toBe(false);

    // Inside Citadel Throne Hall ground floor (`y = 19.5 + 0.3 = 19.8`)
    const groundInsideY = sampleSafeCityTerrainHeight(
      citadel.position[0],
      citadel.position[2],
      citadel.position[1] + 0.3
    );
    expect(groundInsideY).toBeCloseTo(SAFE_CITY_UPPER_ELEVATION + 0.3, 2);

    // Solid left wall of Citadel Keep blocks walking through solid stone at lx = -6.0
    const solidWallPos = {
      x: citadel.position[0] - 6.0,
      y: citadel.position[1] + 0.5,
      z: citadel.position[2] + 8.6,
    };
    const hitWall = resolveSafeCityCollision(solidWallPos, undefined, 0.44, 1.75);
    expect(hitWall).toBe(true);

    // 2. Climb Hero Monument tiers cleanly
    const mon = buildings.find((b) => b.id === 'founder_monument')!;
    const tier1Y = sampleSafeCityTerrainHeight(mon.position[0] + 7.5, mon.position[2], SAFE_CITY_ELEVATION + 0.2);
    expect(tier1Y).toBeCloseTo(SAFE_CITY_ELEVATION + 0.42, 2);
    const tier3Y = sampleSafeCityTerrainHeight(mon.position[0] + 4.2, mon.position[2], SAFE_CITY_ELEVATION + 0.9);
    expect(tier3Y).toBeCloseTo(SAFE_CITY_ELEVATION + 1.28, 2);

    // 3. Guild Hall interior has walkable 2nd floor (`floor2Y = 3.7m`) & interior stairs
    const guildPhys = getBuildingPhysics(guild.archetype)!;
    expect(guildPhys.walkableFloors.length).toBeGreaterThanOrEqual(5);
    expect(guildPhys.wallBoxes.length).toBeGreaterThanOrEqual(8);

    // 4. Camera interior clamping pulls camera inside when solid wall sits between anchor and camera
    const anchor = { x: citadel.position[0] - 5.0, y: citadel.position[1] + 1.5, z: citadel.position[2] + 4.0 };
    const camPos = { x: citadel.position[0] - 5.0, y: citadel.position[1] + 2.0, z: citadel.position[2] + 12.0 };
    const origZ = camPos.z;
    clampSafeCityCamera(anchor, camPos, 0.28);
    expect(camPos.z).toBeLessThan(origZ);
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

    const blockedInside = materializeCardMaterial(state, 'leather_vest', true);
    expect(blockedInside.success).toBe(false);
    expect(blockedInside.state.sealedCards['leather_vest']).toBe(1);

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

    const bountyAgain = applyBuildingInteraction(state, {
      buildingId: 'bounty_board',
      buildingName: 'Hunter Bounty Board',
      rewardJenny: 200,
    });
    expect(bountyAgain.jennyAwarded).toBe(0);
    state = bountyAgain.state;
    expect(state.jenny).toBe(1700);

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
