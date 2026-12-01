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
  it('defines all 21 starter cards across 4 categories with proper charge/cooldown models', () => {
    expect(MASTER_CARD_CATALOG).toHaveLength(21);

    const uniqueIds = new Set(MASTER_CARD_CATALOG.map((c) => c.id));
    expect(uniqueIds.size).toBe(21);

    const byCategory = {
      Vanguard: MASTER_CARD_CATALOG.filter((c) => c.category === 'Vanguard'),
      Strider: MASTER_CARD_CATALOG.filter((c) => c.category === 'Strider'),
      Bastion: MASTER_CARD_CATALOG.filter((c) => c.category === 'Bastion'),
      Trickster: MASTER_CARD_CATALOG.filter((c) => c.category === 'Trickster'),
    };
    expect(byCategory.Vanguard).toHaveLength(6);
    expect(byCategory.Strider).toHaveLength(5);
    expect(byCategory.Bastion).toHaveLength(5);
    expect(byCategory.Trickster).toHaveLength(5);

    const flameSpiral = getMasterCard('flame_spiral');
    expect(flameSpiral?.category).toBe('Vanguard');
    expect(flameSpiral?.basePower).toBe(25);

    const chargeIds = ['ignis_bolt', 'blaze_nova', 'astral_passage', 'hook_tether', 'gravity_snare'];
    for (const id of chargeIds) {
      const card = getMasterCard(id);
      expect(card).toBeDefined();
      expect(card?.chargesPerCopy).toBe(5);
      expect(card?.initialCharges).toBe(5);
    }

    const cooldownOnlyIds = [
      'veil_sanctuary',
      'aegis_barrier',
      'phantom_cloak',
      'binder_insight',
      'spell_nullifier',
    ];
    for (const id of cooldownOnlyIds) {
      const card = getMasterCard(id);
      expect(card).toBeDefined();
      expect(card?.chargesPerCopy).toBeNull();
      expect(card?.initialCharges).toBeNull();
    }
  });

  it('scales power, cooldown, and copy requirements cleanly across Levels 1–10', () => {
    const ignis = getMasterCard('ignis_bolt')!;
    expect(getCardPowerAtLevel(ignis, 1)).toBe(38);
    expect(getCardPowerAtLevel(ignis, 10)).toBe(38 + 7 * 9);
    expect(getCardCooldownAtLevel(ignis, 5)).toBe(0);
    expect(getCopiesRequiredForNextLevel(ignis, 1)).toBe(2);
    expect(getCopiesRequiredForNextLevel(ignis, 9)).toBe(8);
    expect(getCopiesRequiredForNextLevel(ignis, MAX_CARD_LEVEL)).toBeNull();

    const aegis = getMasterCard('aegis_barrier')!;
    expect(getCardCooldownAtLevel(aegis, 1)).toBe(14);
    expect(getCardCooldownAtLevel(aegis, 10)).toBeCloseTo(6.8, 5);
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

  it('unlocks core starter cards including phantom_cloak in createDefaultDeckState()', () => {
    const state = createDefaultDeckState();
    expect(state.ownedCards['weapon']).toBeDefined();
    expect(state.ownedCards['gale_flight']).toBeDefined();
    expect(state.ownedCards['phantom_cloak']).toBeDefined();
    expect(state.ownedCards['ignis_bolt']).toBeDefined();
    expect(state.ownedCards['aegis_barrier']).toBeDefined();
    expect(state.ownedCards['ignis_bolt'].charges).toBe(5);
    expect(state.ownedCards['aegis_barrier'].charges).toBeNull();
    expect(state.activeDeck).toEqual(['weapon', 'gale_flight', 'phantom_cloak', 'ignis_bolt']);
  });

  it('grants +5 charges per duplicate copy and fuses up to Lv.10 without double-granting charges', () => {
    let state = createDefaultDeckState();

    // Grant 2 duplicate copies of ignis_bolt (starts at 5 charges, 0 copies)
    state = grantCardCopy(state, 'ignis_bolt', 2);
    expect(state.ownedCards['ignis_bolt'].copies).toBe(2);
    expect(state.ownedCards['ignis_bolt'].charges).toBe(15); // 5 + 2*5

    // Fuse Lv.1 -> Lv.2 (costs 2 copies, keeps 15 charges without double-adding)
    const fuseRes = fuseCard(state, 'ignis_bolt');
    expect(fuseRes.success).toBe(true);
    if (fuseRes.success) {
      state = fuseRes.state;
      expect(state.ownedCards['ignis_bolt'].level).toBe(2);
      expect(state.ownedCards['ignis_bolt'].copies).toBe(0);
      expect(state.ownedCards['ignis_bolt'].charges).toBe(15);
    }

    // Cooldown-only card keeps charges: null
    state = grantCardCopy(state, 'aegis_barrier', 2);
    expect(state.ownedCards['aegis_barrier'].copies).toBe(2);
    expect(state.ownedCards['aegis_barrier'].charges).toBeNull();

    // Consuming a charge decrements by 1
    state = consumeCardCharge(state, 'ignis_bolt');
    expect(state.ownedCards['ignis_bolt'].charges).toBe(14);
  });

  it('enforces max 3 Soul-Bound cards and auto-unlocks master catalog cards when bound', () => {
    let state = createDefaultDeckState();

    const r1 = setSoulboundCard(state, 'ignis_bolt');
    expect(r1.success).toBe(true);
    if (r1.success) state = r1.state;

    // Bind a catalog card not yet in starter ownedCards ('blaze_nova')
    const r2 = setSoulboundCard(state, 'blaze_nova');
    expect(r2.success).toBe(true);
    if (r2.success) state = r2.state;
    expect(state.ownedCards['blaze_nova']?.isSoulbound).toBe(true);

    const r3 = setSoulboundCard(state, 'veil_sanctuary');
    expect(r3.success).toBe(true);
    if (r3.success) state = r3.state;

    // 4th soul-bound card is rejected
    const r4 = setSoulboundCard(state, 'spell_nullifier');
    expect(r4.success).toBe(false);
    if (!r4.success) expect(r4.reason).toBe('max_soulbound_reached');

    // Clearing one frees a slot
    state = clearSoulboundCard(state, 'blaze_nova');
    expect(state.ownedCards['blaze_nova']?.isSoulbound).toBe(false);
    const r4Retry = setSoulboundCard(state, 'spell_nullifier');
    expect(r4Retry.success).toBe(true);
  });

  it('equips and unequips 4-slot active deck without duplicate equips and updates combat style', () => {
    let state = createDefaultDeckState();
    state = equipCardToActiveDeck(state, 'ignis_bolt', 0);
    expect(state.activeDeck).toEqual(['ignis_bolt', 'gale_flight', 'phantom_cloak', null]);

    state = unequipActiveDeckSlot(state, 1);
    expect(state.activeDeck).toEqual(['ignis_bolt', null, 'phantom_cloak', null]);

    state = setCombatStyle(state, 'TANK');
    expect(state.combatStyle).toBe('TANK');
  });

  it('tracks cardUsageCounts and sorts preferred cards for the Spinning Radial Dial', () => {
    let state = createDefaultDeckState();
    state = recordCardUsage(state, 'aegis_barrier');
    state = recordCardUsage(state, 'aegis_barrier');
    state = recordCardUsage(state, 'ignis_bolt');

    expect(state.cardUsageCounts['aegis_barrier']).toBe(2);
    expect(state.cardUsageCounts['ignis_bolt']).toBe(1);

    const preferred = getPreferredCardIds(state);
    expect(preferred[0]).toBe('aegis_barrier');
    expect(preferred[1]).toBe('ignis_bolt');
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
