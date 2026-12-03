import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  HEROIC_CARD_IDS,
  HEROIC_TRUMP_CARDS,
  MASTER_CARD_CATALOG,
  MAX_CARD_LEVEL,
  getCardCooldownAtLevel,
  getCardPowerAtLevel,
  getCopiesRequiredForNextLevel,
  getMasterCard,
} from '../cards';
import { applyShadowSovereignTransition } from '../../entities/ModularCharacter';
import {
  COMBAT_STYLES,
  calculateMitigatedDamage,
  computeEffectiveCooldown,
  computeStyledMaxHp,
} from '../combatStyles';
import {
  HEROIC_TRUMP_UNLOCKED_BY_DEFAULT,
  clearSoulboundCard,
  consumeCardCharge,
  createDefaultDeckState,
  equipCardToActiveDeck,
  fuseCard,
  getPreferredCardIds,
  grantCardCopy,
  recordCardUsage,
  setCombatStyle,
  setSoulboundCard,
  unequipActiveDeckSlot,
} from '../playerDeckStore';
import {
  BASE_MODEL_URLS,
  DEFAULT_CHARACTER_CONFIG,
  loadCharacterConfig,
} from '../characterConfig';

describe('Milestone A: Master Card Catalog, Combat Styles & Player Deck Store', () => {
  it('defines the focused core card roster (gale_flight, accompany, i_am_atomic, igris_wrath)', () => {
    expect(MASTER_CARD_CATALOG).toHaveLength(2);
    expect(MASTER_CARD_CATALOG.map((c) => c.id)).toEqual(['gale_flight', 'accompany']);

    const gale = getMasterCard('gale_flight');
    expect(gale?.category).toBe('Strider');
    expect(gale?.chargesPerCopy).toBeNull();

    const atomic = getMasterCard('i_am_atomic');
    expect(atomic?.category).toBe('Vanguard');
    expect(atomic?.basePower).toBe(280);
    expect(atomic?.baseCooldown).toBe(90);

    const igris = getMasterCard('igris_wrath');
    expect(igris?.category).toBe('Vanguard');
    expect(igris?.basePower).toBe(240);
    expect(igris?.baseCooldown).toBe(24);
  });

  it('scales power, cooldown, and copy requirements cleanly across Levels 1–10', () => {
    const igris = getMasterCard('igris_wrath')!;
    expect(getCardPowerAtLevel(igris, 1)).toBe(240);
    expect(getCardPowerAtLevel(igris, 10)).toBeGreaterThan(240);
    expect(getCardCooldownAtLevel(igris, 1)).toBe(24);
    expect(getCardCooldownAtLevel(igris, 10)).toBeLessThan(24);
    expect(getCopiesRequiredForNextLevel(igris, 1)).toBe(3);
    expect(getCopiesRequiredForNextLevel(igris, 9)).toBe(15);
    expect(getCopiesRequiredForNextLevel(igris, MAX_CARD_LEVEL)).toBeNull();

    const accompany = getMasterCard('accompany')!;
    expect(getCardCooldownAtLevel(accompany, 1)).toBe(12);
    expect(getCardCooldownAtLevel(accompany, 10)).toBeLessThanOrEqual(12);
  });

  it('computes Combat Style HP, damage mitigation, and cooldown haste', () => {
    expect(Object.keys(COMBAT_STYLES)).toEqual(['MAGE', 'PHYSICAL', 'TANK', 'TACTICIAN']);

    expect(computeStyledMaxHp('MAGE', 1)).toBe(80);
    expect(computeStyledMaxHp('TANK', 1)).toBe(150);
    expect(computeStyledMaxHp('TANK', 3)).toBe(178);

    // Tank physicalDefense=70 -> 100 * 100 / 170 = 58.82 -> 59
    expect(calculateMitigatedDamage(100, 'physical', 'TANK')).toBe(59);
    // Mage magicDefense=40 -> 100 * 100 / 140 = 71.43 -> 71
    expect(calculateMitigatedDamage(100, 'magic', 'MAGE')).toBe(71);

    // Tactician cooldownHaste=25 -> 20s * 0.75 = 15s
    expect(computeEffectiveCooldown(20, 'TACTICIAN')).toBe(15);
  });

  it('unlocks focused starter cards (weapon, gale_flight, i_am_atomic, igris_wrath, accompany)', () => {
    const state = createDefaultDeckState();
    expect(state.ownedCards['weapon']).toBeDefined();
    expect(state.ownedCards['gale_flight']).toBeDefined();
    expect(state.ownedCards['i_am_atomic']).toBeDefined();
    expect(state.ownedCards['igris_wrath']).toBeDefined();
    expect(state.ownedCards['accompany']).toBeDefined();
    expect(state.ownedCards['gale_flight'].charges).toBeNull();
    expect(state.activeDeck).toEqual(['weapon', 'gale_flight', 'i_am_atomic', 'igris_wrath']);
  });

  it('grants duplicate copies and fuses up to Lv.10 cleanly', () => {
    let state = createDefaultDeckState();

    state = grantCardCopy(state, 'gale_flight', 2);
    expect(state.ownedCards['gale_flight'].copies).toBe(2);
    expect(state.ownedCards['gale_flight'].charges).toBeNull();

    const fuseRes = fuseCard(state, 'gale_flight');
    expect(fuseRes.success).toBe(true);
    if (fuseRes.success) {
      state = fuseRes.state;
      expect(state.ownedCards['gale_flight'].level).toBe(2);
      expect(state.ownedCards['gale_flight'].copies).toBe(0);
    }

    state = consumeCardCharge(state, 'gale_flight');
    expect(state.ownedCards['gale_flight'].charges).toBeNull();
  });

  it('enforces max 3 Soul-Bound cards across focused cards', () => {
    let state = createDefaultDeckState();

    const r1 = setSoulboundCard(state, 'weapon');
    expect(r1.success).toBe(true);
    if (r1.success) state = r1.state;

    const r2 = setSoulboundCard(state, 'gale_flight');
    expect(r2.success).toBe(true);
    if (r2.success) state = r2.state;
    expect(state.ownedCards['gale_flight']?.isSoulbound).toBe(true);

    const r3 = setSoulboundCard(state, 'i_am_atomic');
    expect(r3.success).toBe(true);
    if (r3.success) state = r3.state;

    // 4th soul-bound card is rejected
    const r4 = setSoulboundCard(state, 'igris_wrath');
    expect(r4.success).toBe(false);
    if (!r4.success) expect(r4.reason).toBe('max_soulbound_reached');

    // Clearing one frees a slot
    state = clearSoulboundCard(state, 'gale_flight');
    expect(state.ownedCards['gale_flight']?.isSoulbound).toBe(false);
    const r4Retry = setSoulboundCard(state, 'igris_wrath');
    expect(r4Retry.success).toBe(true);
  });

  it('equips and unequips 4-slot active deck without duplicate equips and updates combat style', () => {
    let state = createDefaultDeckState();
    state = equipCardToActiveDeck(state, 'accompany', 0);
    expect(state.activeDeck).toEqual(['accompany', 'gale_flight', 'i_am_atomic', 'igris_wrath']);

    state = unequipActiveDeckSlot(state, 1);
    expect(state.activeDeck).toEqual(['accompany', null, 'i_am_atomic', 'igris_wrath']);

    state = setCombatStyle(state, 'TANK');
    expect(state.combatStyle).toBe('TANK');
  });

  it('tracks cardUsageCounts and sorts preferred cards for the Spinning Radial Dial', () => {
    let state = createDefaultDeckState();
    state = recordCardUsage(state, 'igris_wrath');
    state = recordCardUsage(state, 'igris_wrath');
    state = recordCardUsage(state, 'i_am_atomic');

    expect(state.cardUsageCounts['igris_wrath']).toBe(2);
    expect(state.cardUsageCounts['i_am_atomic']).toBe(1);

    const preferred = getPreferredCardIds(state);
    expect(preferred[0]).toBe('igris_wrath');
    expect(preferred[1]).toBe('i_am_atomic');
  });

  it('defaults character config to vroid_hunter (/models/hunter.glb) and migrates legacy ids', () => {
    expect(DEFAULT_CHARACTER_CONFIG.baseModelId).toBe('vroid_hunter');
    expect(BASE_MODEL_URLS[DEFAULT_CHARACTER_CONFIG.baseModelId]).toBe('/models/hunter.glb');

    const storageMock = new Map<string, string>();
    storageMock.set(
      'greed_island_character_v1',
      JSON.stringify({ playerName: 'Kite', baseModelId: 'anime_hero', staffId: 'crystal_staff' })
    );
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => storageMock.get(k) ?? null,
        setItem: (k: string, v: string) => storageMock.set(k, v),
      },
    };
    try {
      const migrated = loadCharacterConfig();
      expect(migrated.playerName).toBe('Kite');
      expect(migrated.baseModelId).toBe('vroid_hunter');
      expect(migrated.staffId).toBe('none');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it('registers i_am_atomic as a Heroic Trump Card and sweeps Shadow costume transition leg-to-head cleanly', () => {
    expect(HEROIC_CARD_IDS.has('i_am_atomic')).toBe(true);
    expect(HEROIC_TRUMP_CARDS.length).toBeGreaterThanOrEqual(1);

    const atomic = getMasterCard('i_am_atomic')!;
    expect(atomic).toBeDefined();
    expect(atomic.rarity).toBe('Mythic');
    expect(getCardPowerAtLevel(atomic, 1)).toBe(280);
    expect(getCardCooldownAtLevel(atomic, 1)).toBe(90);
    expect(getCardCooldownAtLevel(atomic, 10)).toBe(65);

    const deck = createDefaultDeckState();
    expect(Boolean(deck.ownedCards['i_am_atomic'])).toBe(HEROIC_TRUMP_UNLOCKED_BY_DEFAULT);

    // Verify progressive leg-to-head Shadow Sovereign transition and restoration
    const root = new THREE.Group();
    const bootsMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ name: 'Shoes_Leather', color: '#8a5a3c' })
    );
    const coatMesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.MeshStandardMaterial({ name: 'Tops_Tunic', color: '#e2e8f0' })
    );
    root.add(bootsMesh, coatMesh);

    const origBootsHex = (bootsMesh.material as THREE.MeshStandardMaterial).color.getHexString();
    const origCoatHex = (coatMesh.material as THREE.MeshStandardMaterial).color.getHexString();

    // Without an external .glb outfit yet: preserves base albedo (no black silhouette) and pulses contour emissive at leg height
    applyShadowSovereignTransition(root, DEFAULT_CHARACTER_CONFIG, true, 0.16);
    expect((bootsMesh.material as THREE.MeshStandardMaterial).color.getHexString()).toBe(origBootsHex);
    expect((coatMesh.material as THREE.MeshStandardMaterial).color.getHexString()).toBe(origCoatHex);
    expect((bootsMesh.material as THREE.MeshStandardMaterial).emissiveIntensity).toBeGreaterThan(1.2);
    expect((coatMesh.material as THREE.MeshStandardMaterial).emissiveIntensity).toBe(1);

    // With an external .glb outfit covering boots & coat: hides only covered base clothing progressively
    applyShadowSovereignTransition(root, DEFAULT_CHARACTER_CONFIG, true, {
      sweep01: 0.25,
      hasExternalOutfit: true,
      shoesReplaced01: 0.85,
      bottomsReplaced01: 0,
      topsReplaced01: 0,
    });
    expect((bootsMesh.material as THREE.MeshStandardMaterial).visible).toBe(false);
    expect((coatMesh.material as THREE.MeshStandardMaterial).visible).toBe(true);

    // Deactivation restores original palette, visibility, and emissive cleanly
    applyShadowSovereignTransition(root, DEFAULT_CHARACTER_CONFIG, false, 0);
    expect((bootsMesh.material as THREE.MeshStandardMaterial).color.getHexString()).toBe(origBootsHex);
    expect((bootsMesh.material as THREE.MeshStandardMaterial).visible).toBe(true);
    expect((bootsMesh.material as THREE.MeshStandardMaterial).emissiveIntensity).toBe(1);

    // Guard against THREE.Material.clone() JSON-serializing __shadowSnap.color into a plain number
    const clonedCoat = (coatMesh.material as THREE.MeshStandardMaterial).clone();
    coatMesh.material = clonedCoat;
    applyShadowSovereignTransition(root, DEFAULT_CHARACTER_CONFIG, true, {
      sweep01: 0.25,
      hasExternalOutfit: true,
      shoesReplaced01: 0,
      bottomsReplaced01: 0,
      topsReplaced01: 0,
    });
    expect(clonedCoat.color.getHexString()).toBe(origCoatHex);
    applyShadowSovereignTransition(root, DEFAULT_CHARACTER_CONFIG, false, 0);
    expect(clonedCoat.color.getHexString()).toBe(origCoatHex);
  });
});
