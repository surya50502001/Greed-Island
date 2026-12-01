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
    expect(calculateMeleeDamage(COMBO_SPECS[4].damage, 4)).toBe(56);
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

  it('executes single horizontal slash without velocity lunge skating, syncs active window, and buffers repeat swings cleanly', () => {
    const ctrl = new CharacterController(0, 0);
    expect(COMBO_SPECS[1].lunge).toBe(0);

    expect(ctrl.triggerAttack(true, false)).toBe(true);

    let activeFrames = 0;
    let earlyWindupHit = false;
    let lateRecoveryHit = false;
    let peakHorizSpeed = 0;
    let bufferedRepeat = false;
    let sawSecondAttackId = false;

    for (let i = 0; i < 80; i++) {
      const step = ctrl.update(0.03, 0, 0.2, false, true, false, 1);
      peakHorizSpeed = Math.max(peakHorizSpeed, step.horizSpeed);

      if (step.attackId === 1 && step.comboStep === 1) {
        if (step.attackProgress < 0.29 && step.isAttackActiveHitWindow) earlyWindupHit = true;
        if (step.attackProgress > 0.49 && step.isAttackActiveHitWindow) lateRecoveryHit = true;
        if (step.isAttackActiveHitWindow) activeFrames++;
        if (step.attackProgress >= 0.55 && !bufferedRepeat) {
          // Pressing attack mid-recovery queues the next slash instead of chaining into Attack2
          ctrl.triggerAttack(true, false);
          bufferedRepeat = true;
        }
      } else if (step.attackId === 2 && step.comboStep > 0) {
        sawSecondAttackId = true;
        expect(step.comboStep).toBe(1);
        expect(step.state).toBe('Attack1');
      }
    }

    expect(earlyWindupHit).toBe(false);
    expect(lateRecoveryHit).toBe(false);
    expect(activeFrames).toBeGreaterThan(3);
    expect(peakHorizSpeed).toBeLessThan(0.1);
    expect(sawSecondAttackId).toBe(true);
  });
});
