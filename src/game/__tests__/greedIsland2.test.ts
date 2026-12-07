import { describe, expect, it } from 'vitest';
import {
  CARD_FUSION_RECIPES,
  GREED_CARDS_CATALOG,
} from '../cardsCatalog';
import {
  addPocketCardToSave,
  computeHunterStats,
  createInitialSaveState,
  dropPocketCardsOnDeath,
  equipCardInSave,
  grantCardToSave,
  performCardFusion,
  reclaimLostBeaconInSave,
  recordTrialResultInSave,
  rescueWispInSave,
  sealPocketCardsAtCampfire,
} from '../gameStore';
import {
  createIslandEnemyRoster,
  evaluateBossPhaseTransition,
  evaluateDefensiveTiming,
  evaluateElementalReaction,
  evaluateTrialMedal,
} from '../combatEngine';
import { getIslandWorldSecrets } from '../worldSecrets';

describe('Greed Island 2.0 — Core Card-Hunt, Synergy, Trials & Skill Combat Engine', () => {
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

  it('rewards Perfect Parry with Stagger Break + Nen and Perfect Dodge with Slow-Mo + Counter-Slash', () => {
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
    expect(dodge.slowMoSec).toBeGreaterThan(0.3);
    expect(dodge.nenGained).toBe(35);
    expect(dodge.empowerCounterSlash).toBe(true);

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

  it('handles Free Pockets extraction, Golden Recovery Beacon, Spirit Wisps & 3 Shrine Trial medals', () => {
    let save = createInitialSaveState();
    save = addPocketCardToSave(save, 'moss_wolf_fang');
    save = addPocketCardToSave(save, 'weaver_silk');
    expect(save.unsealedPocketCards.length).toBe(2);
    expect(save.binder.moss_wolf_fang).toBeUndefined();

    // Falling drops unsealed cards into a retrievable Golden Recovery Beacon
    save = dropPocketCardsOnDeath(save, 22, 12, 54);
    expect(save.unsealedPocketCards.length).toBe(0);
    expect(save.lostPocketBeacon?.cards.length).toBe(2);

    // Reclaiming beacon restores them to Free Pockets, and Campfire seals them permanently!
    const reclaimed = reclaimLostBeaconInSave(save);
    expect(reclaimed.reclaimedCount).toBe(2);
    save = reclaimed.state;
    expect(save.lostPocketBeacon).toBeNull();
    expect(save.unsealedPocketCards.length).toBe(2);

    const sealed = sealPocketCardsAtCampfire(save);
    expect(sealed.sealedCount).toBe(2);
    save = sealed.state;
    expect(save.unsealedPocketCards.length).toBe(0);
    expect(save.binder.moss_wolf_fang).toBeDefined();
    expect(save.binder.weaver_silk).toBeDefined();

    // Rescuing Spirit Wisps upgrades Campfire Max HP & Nen Gain
    const beforeWisp = computeHunterStats(save);
    const w1 = rescueWispInSave(save, 'wisp_overlook_trail');
    expect(w1.newlyRescued).toBe(true);
    save = w1.state;
    const afterWisp = computeHunterStats(save);
    expect(afterWisp.maxHp).toBe(beforeWisp.maxHp + 10);
    expect(afterWisp.nenGainMult).toBeCloseTo(beforeWisp.nenGainMult + 0.06, 4);

    // Repeatable Shrine Trial Gold/Silver/Bronze medal persistence
    expect(evaluateTrialMedal('glide', 14.5)).toBe('gold');
    expect(evaluateTrialMedal('combat_wave', 34)).toBe('silver');
    expect(evaluateTrialMedal('no_hit_duel', 45)).toBe('bronze');

    const tRes = recordTrialResultInSave(save, 'combat_wave', 22.4);
    expect(tRes.medal).toBe('gold');
    expect(tRes.state.trialMedals.combat_wave).toBe('gold');
    expect(tRes.state.combatTrialBestSec).toBe(22.4);
    expect(tRes.state.binder.thunder_step).toBeDefined();
  });

  it('populates distinct enemy archetypes, Campfire Dummy, Multi-Phase Boss, 5 Wisps & 3 Trials', () => {
    const roster = createIslandEnemyRoster(true);
    const dummy = roster.find((e) => e.isDummy)!;
    expect(dummy).toBeDefined();
    expect(dummy.attackKind).toBe('practice_swing');
    expect(dummy.attackDamage).toBe(0);

    const weaver = roster.find((e) => e.archetype === 'ruins_weaver')!;
    expect(weaver.attackKind).toBe('venom_spit');

    const sentinel = roster.find((e) => e.archetype === 'stone_sentinel')!;
    expect(sentinel.attackKind).toBe('ground_slam');

    const boss = roster.find((e) => e.isBoss)!;
    expect(boss).toBeDefined();
    expect(boss.bossPhase).toBe(1);
    boss.hp = Math.floor(boss.maxHp * 0.5);
    expect(evaluateBossPhaseTransition(boss)).toBe(true);
    expect(boss.bossPhase).toBe(2);
    expect(boss.crystalShield).toBeGreaterThan(100);

    const secrets = getIslandWorldSecrets();
    expect(secrets.caches.length).toBe(10);
    expect(secrets.braziers.length).toBe(3);
    expect(secrets.glideRings.length).toBe(6);
    expect(secrets.trialShrines.length).toBe(2);
    expect(secrets.spiritWisps.length).toBe(5);
  });
});
