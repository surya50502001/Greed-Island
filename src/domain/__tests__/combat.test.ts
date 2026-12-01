import { describe, expect, it } from 'vitest';
import {
  applyPlayerDamage,
  awardExperience,
  calculateMeleeDamage,
  COMBO_SPECS,
  createDefaultPlayerStats,
  FLASH_ASSAULT_COOLDOWN,
} from '../combat/rules';
import { CharacterController } from '../../gameplay/character/CharacterController';

describe('combat rules & progression', () => {
  it('blocks incoming damage when blocking unless ignoreBlock is set', () => {
    const blocked = applyPlayerDamage(100, { amount: 15, sourceId: 'enemy-0' }, true);
    expect(blocked).toEqual({ appliedDamage: 0, nextHp: 100, wasBlocked: true, isFatal: false });

    const unblockable = applyPlayerDamage(
      100,
      { amount: 15, sourceId: 'trap', ignoreBlock: true },
      true
    );
    expect(unblockable.appliedDamage).toBe(15);
    expect(unblockable.nextHp).toBe(85);
  });

  it('detects fatal damage and ignores hits when already dead', () => {
    const fatal = applyPlayerDamage(10, { amount: 15, sourceId: 'enemy-1' }, false);
    expect(fatal).toEqual({ appliedDamage: 15, nextHp: 0, wasBlocked: false, isFatal: true });

    const dead = applyPlayerDamage(0, { amount: 15, sourceId: 'enemy-1' }, false);
    expect(dead.appliedDamage).toBe(0);
  });

  it('calculates melee damage and awards XP/levels', () => {
    expect(calculateMeleeDamage(COMBO_SPECS[6].damage, 4)).toBe(68);
    const base = createDefaultPlayerStats();
    const leveled = awardExperience(base, 150);
    expect(leveled.level).toBe(2);
    expect(leveled.xp).toBe(50);
    expect(leveled.maxHp).toBe(110);
    expect(leveled.attackBonus).toBe(2);
  });

  it('gates Flash Assault against travel/card locks and chains all 4 stages cleanly', () => {
    const ctrl = new CharacterController(0, 0);

    // Locked without weapon, during travel, during card cast, or while flying
    expect(
      ctrl.triggerSignatureArt('flash_assault', {
        hasWeapon: false,
        isFlying: false,
        isGrimoireOpen: false,
        isTraveling: false,
        isCardCastingLocked: false,
      })
    ).toBe(false);
    expect(
      ctrl.triggerSignatureArt('flash_assault', {
        hasWeapon: true,
        isFlying: false,
        isGrimoireOpen: false,
        isTraveling: true,
        isCardCastingLocked: false,
      })
    ).toBe(false);
    expect(
      ctrl.triggerSignatureArt('flash_assault', {
        hasWeapon: true,
        isFlying: false,
        isGrimoireOpen: false,
        isTraveling: false,
        isCardCastingLocked: true,
      })
    ).toBe(false);

    // Valid activation starts Stage 1 (FlashDash)
    expect(
      ctrl.triggerSignatureArt('flash_assault', {
        hasWeapon: true,
        isFlying: false,
        isGrimoireOpen: false,
        isTraveling: false,
        isCardCastingLocked: false,
      })
    ).toBe(true);

    const seenStages = new Set<number>();
    const seenStates = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const step = ctrl.update(0.04, 0, 0.2, false, true, false, 1);
      if (step.flashStage > 0) {
        seenStages.add(step.flashStage);
        seenStates.add(step.state);
      }
    }

    expect(Array.from(seenStages).sort()).toEqual([1, 2, 3, 4]);
    expect(seenStates.has('FlashDash')).toBe(true);
    expect(seenStates.has('FlashSlashH')).toBe(true);
    expect(seenStates.has('FlashDiag')).toBe(true);
    expect(seenStates.has('FlashThrust')).toBe(true);
    expect(ctrl.getFlashCooldown()).toBeGreaterThan(FLASH_ASSAULT_COOLDOWN - 1);
  });

  it('chains the full 6-hit automatic Left-Click sword combo with input buffering and supports heavy branching & air slam', () => {
    const ctrl = new CharacterController(0, 0);
    expect(ctrl.triggerAttack(true, false)).toBe(true);

    const seenComboSteps = new Set<number>();
    const seenStates = new Set<string>();
    const bufferedForAttackId = new Set<number>();

    for (let i = 0; i < 140; i++) {
      const step = ctrl.update(0.03, 0, 0.2, false, true, false, 1);
      if (step.comboStep > 0) {
        seenComboSteps.add(step.comboStep);
        seenStates.add(step.state);
        if (
          step.comboStep < 6 &&
          step.attackProgress >= 0.45 &&
          !bufferedForAttackId.has(step.attackId)
        ) {
          ctrl.triggerAttack(true, false);
          bufferedForAttackId.add(step.attackId);
        }
      }
    }

    expect(Array.from(seenComboSteps).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(seenStates.has('Attack1')).toBe(true);
    expect(seenStates.has('Attack2')).toBe(true);
    expect(seenStates.has('Attack3')).toBe(true);
    expect(seenStates.has('Attack4')).toBe(true);
    expect(seenStates.has('Attack5')).toBe(true);
    expect(seenStates.has('Attack6')).toBe(true);

    // Extra-button Heavy Attack from neutral triggers 360° Tempest Whirlwind (Combo 4)
    const ctrl2 = new CharacterController(0, 0);
    expect(ctrl2.triggerHeavyAttack(true, false)).toBe(true);
    const heavyStep = ctrl2.update(0.02, 0, 0.2, false, true, false, 1);
    expect(heavyStep.comboStep).toBe(4);
    expect(heavyStep.state).toBe('Attack4');

    // Mid-air Left-Click executes Aerial Helm-Breaker Slam (Combo 6)
    const ctrl3 = new CharacterController(0, 0);
    ctrl3.grounded = false;
    ctrl3.position.y += 4.0;
    expect(ctrl3.triggerAttack(true, false)).toBe(true);
    const airStep = ctrl3.update(0.02, 0, 0.2, false, true, false, 1);
    expect(airStep.comboStep).toBe(6);
    expect(airStep.state).toBe('Attack6');
  });
});
