import { describe, expect, it } from 'vitest';
import {
  CARD_FUSION_RECIPES,
  GREED_CARDS_CATALOG,
} from '../cardsCatalog';
import {
  computeHunterStats,
  createInitialSaveState,
  equipCardInSave,
  grantCardToSave,
  performCardFusion,
} from '../gameStore';
import {
  createIslandEnemyRoster,
  evaluateDefensiveTiming,
  evaluateElementalReaction,
} from '../combatEngine';
import { getIslandWorldSecrets } from '../worldSecrets';

describe('Greed Island 2.0 — Core Card-Hunt, Synergy & Combat Engine', () => {
  it('defines all 20 unique numbered Binder cards (#001-#020) and grants passive Hunter stats', () => {
    expect(GREED_CARDS_CATALOG.length).toBe(20);
    const nums = new Set(GREED_CARDS_CATALOG.map((c) => c.slotNumber));
    expect(nums.size).toBe(20);

    let save = createInitialSaveState();
    const baseStats = computeHunterStats(save);
    expect(baseStats.discoveredCount).toBe(3);

    // Collect Crimson Cleave -> auto-equips into empty Slot 2!
    const g1 = grantCardToSave(save, 'crimson_cleave');
    expect(g1.isNew).toBe(true);
    expect(g1.autoEquippedSlot).toBe(1);
    save = g1.state;
    expect(save.activeDeck[1]).toBe('crimson_cleave');

    // Collect Ruler's Blessing -> permanently boosts Max HP, Attack, Nen Gain & Speed!
    const g2 = grantCardToSave(save, 'rulers_blessing');
    save = g2.state;
    const boosted = computeHunterStats(save);
    expect(boosted.maxHp).toBeGreaterThan(baseStats.maxHp + 40);
    expect(boosted.attackMult).toBeGreaterThan(baseStats.attackMult + 0.2);
    expect(boosted.nenGainMult).toBeGreaterThan(baseStats.nenGainMult + 0.2);

    // Equip swap & Campfire Card Fusion unlock S-Rank Thunder Step
    const fused = performCardFusion(save, CARD_FUSION_RECIPES[0].id);
    expect(fused.success).toBe(true);
    expect(fused.resultCard?.id).toBe('thunder_step');
    const equipped = equipCardInSave(fused.state, 'thunder_step', 2);
    expect(equipped.activeDeck[2]).toBe('thunder_step');
  });

  it('rewards Perfect Parry with Stagger Break + Nen and Perfect Dodge with Slow-Mo + Nen', () => {
    const parry = evaluateDefensiveTiming({
      rawDamage: 28,
      isBlocking: true,
      blockHoldSec: 0.14,
      isDodging: false,
      aegisActive: false,
      gamblersDiceActive: false,
      nenGainMult: 1.0,
    });
    expect(parry.outcome).toBe('perfect_parry');
    expect(parry.damageTaken).toBe(0);
    expect(parry.staggerEnemy).toBe(true);
    expect(parry.nenGained).toBe(42);

    const dodge = evaluateDefensiveTiming({
      rawDamage: 28,
      isBlocking: false,
      blockHoldSec: 0,
      isDodging: true,
      aegisActive: false,
      gamblersDiceActive: false,
      nenGainMult: 1.0,
    });
    expect(dodge.outcome).toBe('perfect_dodge');
    expect(dodge.damageTaken).toBe(0);
    expect(dodge.slowMoSec).toBeGreaterThan(0.2);
    expect(dodge.nenGained).toBe(32);

    // Gambler's Dice raises incoming damage when not parried/dodged
    const riskyHit = evaluateDefensiveTiming({
      rawDamage: 20,
      isBlocking: false,
      blockHoldSec: 0,
      isDodging: false,
      aegisActive: false,
      gamblersDiceActive: true,
      nenGainMult: 1.0,
    });
    expect(riskyHit.damageTaken).toBeGreaterThan(30);
  });

  it('detonates GALE+IGNITE into FIRESTORM and IGNITE+THUNDER into OVERLOAD', () => {
    const firestorm = evaluateElementalReaction('gale', 'crimson_cleave');
    expect(firestorm.reaction).toBe('firestorm');
    expect(firestorm.damageMultiplier).toBeGreaterThanOrEqual(2.0);
    expect(firestorm.bonusStagger).toBeGreaterThan(40);

    const overload = evaluateElementalReaction('ignite', 'thunder_step');
    expect(overload.reaction).toBe('overload');
    expect(overload.bonusStagger).toBeGreaterThanOrEqual(100);
  });

  it('populates curated enemy roster, Island Boss, 10 world secrets, 3 braziers, and 6 glide rings', () => {
    const roster = createIslandEnemyRoster(false);
    expect(roster.length).toBeGreaterThanOrEqual(10);
    const boss = roster.find((e) => e.isBoss)!;
    expect(boss).toBeDefined();
    expect(boss.alive).toBe(false); // Sealed until all 3 Temple Braziers are lit!
    expect(boss.dropCardId).toBe('rulers_blessing');

    const secrets = getIslandWorldSecrets();
    expect(secrets.caches.length).toBe(10);
    expect(secrets.braziers.length).toBe(3);
    expect(secrets.glideRings.length).toBe(6);
  });
});

