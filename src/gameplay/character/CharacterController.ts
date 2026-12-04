import * as THREE from 'three';
import {
  ISLAND_WORLD_PHYSICS,
  WorldPhysicsProvider,
} from '../../systems/worldPhysics';
import {
  AIR_DRAG_COEFF,
  BUOYANCY_STIFFNESS,
  computeFallDamage,
  EARTH_GRAVITY,
  MAX_WALKABLE_NORMAL_Y,
  SWIM_SUBMERSION_DEPTH,
  WATER_FLOAT_OFFSET,
  WATER_VERTICAL_DAMPING,
} from '../../systems/physicsConstants';
import { CharacterLocomotionState } from './CharacterStates';

import {
  ActiveComboStep,
  ActiveFlashStage,
  COMBO_SPECS,
  ComboAttackSpec,
  ComboStep,
  FLASH_ASSAULT_COOLDOWN,
  FLASH_ASSAULT_MAGNET_RANGE,
  FLASH_ASSAULT_STAGES,
  FlashAssaultStage,
  SignatureArtId,
} from '../../domain/combat/rules';

export const MAX_FLIGHT_ALTITUDE = 5000;

export { COMBO_SPECS, FLASH_ASSAULT_COOLDOWN, FLASH_ASSAULT_MAGNET_RANGE, FLASH_ASSAULT_STAGES };
export type {
  ActiveComboStep,
  ActiveFlashStage,
  ComboAttackSpec,
  ComboStep,
  FlashAssaultStage,
  SignatureArtId,
};

export interface CharacterInputState {
  forward: boolean;
  backward: boolean;
  left: boolean;
  right: boolean;
  sprint: boolean;
  jump: boolean;
  descend: boolean;
  block: boolean;
}

export interface CharacterStepResult {
  state: CharacterLocomotionState;
  horizSpeed: number;
  verticalVelocity: number;
  grounded: boolean;
  attackProgress: number;
  isAttackActiveHitWindow: boolean;
  comboStep: ComboStep;
  flashStage: FlashAssaultStage;
  attackId: number;
  hitReactionProgress: number;
  isBlocking: boolean;
  flightTiltX: number;
  flightRollZ: number;
  inWater: boolean;
  isSwimming: boolean;
  onSteepSlope: boolean;
  fallImpactSpeed: number;
  fallDamage: number;
  slopePitch: number;
  isFlashStepping: boolean;
}

export class CharacterController {
  public readonly position: THREE.Vector3;
  public readonly velocity = new THREE.Vector3();
  public yaw = 0;
  public grounded = true;

  private worldPhysics: WorldPhysicsProvider;
  private keys: Record<string, boolean> = {};
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchSprint = false;
  private touchJump = false;
  private touchDescend = false;
  private touchBlock = false;
  private touchFlashStep = false;
  private flashStepBurstTimer = 0;
  private prevIsFlying = false;
  private pendingFlightLand = false;
  private wasMoving = false;

  // Transition timers
  private startMovingTimer = 0;
  private stopMovingTimer = 0;
  private jumpAnticipationTimer = 0;
  private jumpStartHoldTimer = 0;
  private pendingJump = false;
  private landRecoveryTimer = 0;
  private flightTakeoffTimer = 0;
  private flightLandTimer = 0;

  // 4-hit sword combo, death & reaction state
  private isDead = false;
  private attackTimer = 0;
  private attackDuration = 0.36;
  private attackCooldown = 0;
  private comboStep: ComboStep = 0;
  private comboWindowTimer = 0;
  private attackQueued = false;
  private attackId = 0;
  private flashStage: FlashAssaultStage = 0;
  private flashTimer = 0;
  private flashDuration = 0.22;
  private flashCooldown = 0;
  private flashSpeed = 0;
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private spellDashTimer = 0;
  private spellDashSpeed = 0;
  private hitReactionTimer = 0;
  private readonly dodgeDuration = 0.36;

  // Reusable math vectors & step result (zero per-frame allocations)
  private elapsedTime = 0;
  private readonly forwardVec = new THREE.Vector3();
  private readonly rightVec = new THREE.Vector3();
  private readonly moveDir = new THREE.Vector3();
  private readonly normalVec = { x: 0, y: 1, z: 0 };
  private readonly inputState: CharacterInputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
    descend: false,
    block: false,
  };
  private readonly stepResult: CharacterStepResult = {
    state: 'Idle',
    horizSpeed: 0,
    verticalVelocity: 0,
    grounded: true,
    attackProgress: 0,
    isAttackActiveHitWindow: false,
    comboStep: 0,
    flashStage: 0,
    attackId: 0,
    hitReactionProgress: 0,
    isBlocking: false,
    flightTiltX: 0,
    flightRollZ: 0,
    inWater: false,
    isSwimming: false,
    onSteepSlope: false,
    fallImpactSpeed: 0,
    fallDamage: 0,
    slopePitch: 0,
    isFlashStepping: false,
  };

  constructor(
    initialX = 0,
    initialZ = 0,
    worldPhysics: WorldPhysicsProvider = ISLAND_WORLD_PHYSICS
  ) {
    this.worldPhysics = worldPhysics;
    this.position = new THREE.Vector3(
      initialX,
      worldPhysics.getGroundHeight(initialX, initialZ),
      initialZ
    );
  }

  public setWorldPhysics(worldPhysics: WorldPhysicsProvider): void {
    this.worldPhysics = worldPhysics;
  }

  /**
   * Applies an external physical velocity impulse (e.g., supersonic nuclear shockwave wind).
   * Launches character smoothly into ballistic motion under gravity and air drag.
   */
  public applyExternalImpulse(vx: number, vy: number, vz: number): void {
    if (this.isDead) return;
    this.velocity.x += vx;
    this.velocity.y += vy;
    this.velocity.z += vz;
    if (vy > 0.35) {
      this.grounded = false;
    }
  }

  public setKey(code: string, pressed: boolean): void {
    this.keys[code] = pressed;
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public setTouchAction(
    action: 'sprint' | 'jump' | 'descend' | 'block' | 'flashStep',
    pressed: boolean
  ): void {
    if (action === 'sprint') this.touchSprint = pressed;
    else if (action === 'jump') this.touchJump = pressed;
    else if (action === 'descend') this.touchDescend = pressed;
    else if (action === 'block') this.touchBlock = pressed;
    else if (action === 'flashStep') this.touchFlashStep = pressed;
  }

  public triggerFlashStep(): boolean {
    if (this.isDead || this.hitReactionTimer > 0) return false;
    this.attackTimer = 0;
    this.attackQueued = false;
    this.flashStepBurstTimer = 0.36;
    return true;
  }

  public clearInputs(): void {
    this.keys = {};
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.touchJump = false;
    this.touchDescend = false;
    this.touchBlock = false;
    this.touchFlashStep = false;
    this.flashStepBurstTimer = 0;
  }

  private pendingAssistTarget: { x: number; z: number } | null = null;

  public triggerAttack(
    hasWeapon: boolean,
    isGrimoireOpen: boolean,
    meleeAssistTarget?: { x: number; z: number } | null,
    isCardCastingLocked = false
  ): boolean {
    if (
      this.isDead ||
      !hasWeapon ||
      isGrimoireOpen ||
      this.prevIsFlying ||
      this.flashStage > 0 ||
      isCardCastingLocked
    ) {
      return false;
    }
    const input = this.readInputs(isGrimoireOpen);
    if (
      this.hitReactionTimer > 0 ||
      this.dodgeTimer > 0 ||
      this.pendingJump ||
      input.block
    ) {
      return false;
    }

    this.pendingAssistTarget = meleeAssistTarget ?? null;

    // Buffer the next hit in the 6-hit auto-combo chain during active/recovery window
    if (this.attackTimer > 0) {
      const progress = 1 - this.attackTimer / Math.max(0.001, this.attackDuration);
      const activeStep = (this.comboStep >= 1 && this.comboStep <= 6 ? this.comboStep : 1) as ActiveComboStep;
      const spec = COMBO_SPECS[activeStep];
      if (progress >= spec.bufferStart && this.comboStep < 6) {
        this.attackQueued = true;
      }
      return false;
    }

    if (this.attackCooldown > 0) return false;

    // Contextual openers: Mid-Air Jump Slam (Combo 6) or Sprint Dash Cleave (Combo 3)
    let forcedStep: ActiveComboStep | undefined;
    if (!this.grounded && !this.prevIsFlying) {
      forcedStep = 6;
    } else if (this.comboStep === 0 && input.sprint && Math.hypot(this.velocity.x, this.velocity.z) > 5.2) {
      forcedStep = 3;
    }

    this.startNextComboHit(forcedStep);
    return true;
  }

  /**
   * Extra-button Heavy / Branching Finisher (bound to R / quick Right-Click):
   * - Chains into 360° Tempest Whirlwind (Combo 4) from neutral/early combo
   * - Chains into Astral Leap Breaker (Combo 6) from mid-combo (>= 3) or mid-air
   */
  public triggerHeavyAttack(
    hasWeapon: boolean,
    isGrimoireOpen: boolean,
    meleeAssistTarget?: { x: number; z: number } | null,
    isCardCastingLocked = false
  ): boolean {
    if (
      this.isDead ||
      !hasWeapon ||
      isGrimoireOpen ||
      this.prevIsFlying ||
      this.flashStage > 0 ||
      isCardCastingLocked
    ) {
      return false;
    }
    const input = this.readInputs(isGrimoireOpen);
    if (this.hitReactionTimer > 0 || this.dodgeTimer > 0 || this.pendingJump || input.block) {
      return false;
    }
    if (this.attackCooldown > 0 && this.attackTimer <= 0) return false;

    this.pendingAssistTarget = meleeAssistTarget ?? null;
    const heavyStep: ActiveComboStep =
      !this.grounded || this.comboStep >= 3 ? 6 : 4;
    this.startNextComboHit(heavyStep);
    return true;
  }

  private startNextComboHit(forcedStep?: ActiveComboStep): void {
    const nextStep: ActiveComboStep =
      forcedStep ??
      (this.comboStep >= 1 && this.comboStep < 6
        ? ((this.comboStep + 1) as ActiveComboStep)
        : 1);
    const spec = COMBO_SPECS[nextStep];
    this.comboStep = nextStep;
    this.attackDuration = spec.duration;
    this.attackTimer = spec.duration;
    this.attackCooldown = spec.cooldown;
    this.comboWindowTimer = spec.chainWindow;
    this.attackQueued = false;
    this.attackId += 1;

    // Soft target magnetism toward nearby enemy (within 6.2m) or player movement direction
    let magnetized = false;
    if (this.pendingAssistTarget) {
      const dx = this.pendingAssistTarget.x - this.position.x;
      const dz = this.pendingAssistTarget.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.25 && dist <= 6.2) {
        this.yaw = Math.atan2(dx, dz);
        magnetized = true;
      }
    }
    if (!magnetized && this.moveDir.lengthSq() > 0.04) {
      this.yaw = Math.atan2(this.moveDir.x, this.moveDir.z);
    }

    // Grounded forward combat step impulse (or descending plunge on mid-air slam)
    if (spec.lunge > 0) {
      const stepImpulse = spec.lunge * 0.62;
      this.velocity.x = Math.sin(this.yaw) * stepImpulse;
      this.velocity.z = Math.cos(this.yaw) * stepImpulse;
    }
    if (!this.grounded && nextStep === 6) {
      this.velocity.y = Math.min(this.velocity.y, -9.8);
    }
  }

  public getFlashCooldown(): number {
    return this.flashCooldown;
  }

  public triggerSignatureArt(
    artId: SignatureArtId,
    opts: {
      hasWeapon: boolean;
      isFlying: boolean;
      isGrimoireOpen: boolean;
      isTraveling: boolean;
      isCardCastingLocked: boolean;
      magnetTarget?: { x: number; z: number } | null;
    }
  ): boolean {
    if (artId !== 'flash_assault') return false;
    if (
      this.isDead ||
      !opts.hasWeapon ||
      opts.isFlying ||
      opts.isGrimoireOpen ||
      opts.isTraveling ||
      opts.isCardCastingLocked
    ) {
      return false;
    }
    if (
      this.flashCooldown > 0 ||
      this.flashStage > 0 ||
      this.hitReactionTimer > 0 ||
      this.dodgeTimer > 0 ||
      this.spellDashTimer > 0 ||
      this.pendingJump
    ) {
      return false;
    }

    // Cancel any open basic swing cleanly into Flash Assault
    this.attackTimer = 0;
    this.attackQueued = false;
    this.comboStep = 0;
    this.comboWindowTimer = 0;

    if (opts.magnetTarget) {
      const dx = opts.magnetTarget.x - this.position.x;
      const dz = opts.magnetTarget.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.2 && dist <= FLASH_ASSAULT_MAGNET_RANGE) {
        this.yaw = Math.atan2(dx, dz);
      }
    }

    this.startFlashStage(1);
    return true;
  }

  private startFlashStage(stage: ActiveFlashStage): void {
    const spec = FLASH_ASSAULT_STAGES[stage];
    this.flashStage = stage;
    this.flashDuration = spec.duration;
    this.flashTimer = spec.duration;
    this.flashSpeed = spec.dashSpeed;
    this.attackId += 1;
    this.velocity.x = Math.sin(this.yaw) * spec.dashSpeed;
    this.velocity.z = Math.cos(this.yaw) * spec.dashSpeed;
  }

  public triggerDodge(isFlying: boolean, isGrimoireOpen: boolean): boolean {
    if (this.isDead || isFlying || isGrimoireOpen || !this.grounded) return false;
    if (this.dodgeCooldown > 0 || this.hitReactionTimer > 0) return false;
    this.dodgeTimer = this.dodgeDuration;
    this.dodgeCooldown = 0.7;
    this.attackTimer = 0;
    this.attackQueued = false;
    this.comboStep = 0;
    this.comboWindowTimer = 0;
    return true;
  }

  public triggerSpellDash(speed = 20): void {
    if (this.isDead) return;
    this.spellDashTimer = 0.24;
    this.spellDashSpeed = speed;
    this.velocity.x = Math.sin(this.yaw) * speed;
    this.velocity.z = Math.cos(this.yaw) * speed;
  }

  public blinkForward(distance = 13): void {
    if (this.isDead) return;
    const stepX = Math.sin(this.yaw) * (distance / 4);
    const stepZ = Math.cos(this.yaw) * (distance / 4);
    for (let s = 0; s < 4; s++) {
      this.position.x += stepX;
      this.position.z += stepZ;
      this.worldPhysics.resolveCollision(this.position, this.velocity, 0.44, 1.82);
    }
    const groundY = this.worldPhysics.getGroundHeight(this.position.x, this.position.z, this.position.y);
    if (this.position.y < groundY) {
      this.position.y = groundY;
      this.velocity.y = 0;
      this.grounded = true;
    }
  }

  public triggerHitReaction(hasWeapon: boolean, isGrimoireOpen: boolean): void {
    if (this.isDead) return;
    const input = this.readInputs(isGrimoireOpen);
    if (hasWeapon && input.block) return;
    if (
      this.hitReactionTimer > 0 ||
      this.dodgeTimer > 0 ||
      this.attackTimer > 0 ||
      this.flashStage > 0
    ) {
      return;
    }
    this.hitReactionTimer = 0.35;
    this.attackTimer = 0;
    this.attackQueued = false;
    this.comboStep = 0;
    this.comboWindowTimer = 0;
    this.flashStage = 0;
    this.flashTimer = 0;
  }

  public triggerDeath(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.attackTimer = 0;
    this.attackQueued = false;
    this.comboStep = 0;
    this.comboWindowTimer = 0;
    this.flashStage = 0;
    this.flashTimer = 0;
    this.flashCooldown = 0;
    this.dodgeTimer = 0;
    this.hitReactionTimer = 0;
    this.pendingJump = false;
    this.jumpStartHoldTimer = 0;
    this.clearInputs();
  }

  public resetDeath(): void {
    this.isDead = false;
  }

  public reviveAt(x = 0, z = 0): void {
    this.isDead = false;
    this.position.set(x, this.worldPhysics.getGroundHeight(x, z), z);
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.grounded = true;
    this.prevIsFlying = false;
    this.pendingFlightLand = false;
    this.pendingJump = false;
    this.jumpAnticipationTimer = 0;
    this.jumpStartHoldTimer = 0;
    this.landRecoveryTimer = 0;
    this.flightTakeoffTimer = 0;
    this.flightLandTimer = 0;
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.comboStep = 0;
    this.comboWindowTimer = 0;
    this.attackQueued = false;
    this.flashStage = 0;
    this.flashTimer = 0;
    this.flashCooldown = 0;
    this.dodgeTimer = 0;
    this.dodgeCooldown = 0;
    this.hitReactionTimer = 0;
    this.clearInputs();
  }

  public getIsBlocking(): boolean {
    if (this.isDead) return false;
    return Boolean(this.readInputs(false).block && this.grounded && !this.prevIsFlying);
  }

  public completeOneShotState(state: CharacterLocomotionState): void {
    switch (state) {
      case 'JumpStart':
        this.jumpStartHoldTimer = 0;
        break;
      case 'Attack':
      case 'Attack1':
      case 'Attack2':
      case 'Attack3':
      case 'Attack4':
      case 'Attack5':
      case 'Attack6':
        this.attackTimer = 0;
        if (this.attackQueued) {
          this.startNextComboHit();
        } else if (this.comboStep >= 6 || this.comboWindowTimer <= 0) {
          this.comboStep = 0;
        }
        break;
      case 'Dodge':
        this.dodgeTimer = 0;
        break;
      case 'Land':
        this.landRecoveryTimer = 0;
        break;
      case 'FlightTakeoff':
        this.flightTakeoffTimer = 0;
        break;
      case 'FlightLand':
        this.flightLandTimer = 0;
        break;
      case 'HitReaction':
        this.hitReactionTimer = 0;
        break;
    }
  }

  private readInputs(isGrimoireOpen: boolean): CharacterInputState {
    const out = this.inputState;
    if (isGrimoireOpen || this.isDead) {
      out.forward = false;
      out.backward = false;
      out.left = false;
      out.right = false;
      out.sprint = false;
      out.jump = false;
      out.descend = false;
      out.block = false;
      return out;
    }
    out.forward = Boolean(this.keys['KeyW'] || this.keys['ArrowUp']) || this.touchMoveY > 0.2;
    out.backward = Boolean(this.keys['KeyS'] || this.keys['ArrowDown']) || this.touchMoveY < -0.2;
    out.left = Boolean(this.keys['KeyA'] || this.keys['ArrowLeft']) || this.touchMoveX < -0.2;
    out.right = Boolean(this.keys['KeyD'] || this.keys['ArrowRight']) || this.touchMoveX > 0.2;
    out.sprint = Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) || this.touchSprint;
    out.jump = Boolean(this.keys['Space']) || this.touchJump;
    out.descend = Boolean(this.keys['KeyC']) || this.touchDescend;
    out.block = Boolean(this.keys['KeyF']) || this.touchBlock;
    return out;
  }

  public update(
    dt: number,
    camYaw: number,
    camPitch: number,
    isFlying: boolean,
    hasWeapon: boolean,
    isGrimoireOpen: boolean,
    flightSpeedMultiplier = 1,
    groundSpeedMultiplier = 1,
    isPositionLocked = false
  ): CharacterStepResult {
    const safeDt = Math.min(dt, 0.05);
    this.elapsedTime += safeDt;
    const input = this.readInputs(isGrimoireOpen);

    // Clear combo if weapon was unsummoned or player started flying/blocking
    if (!hasWeapon || isFlying || input.block) {
      this.comboStep = 0;
      this.comboWindowTimer = 0;
      this.attackQueued = false;
      if (!hasWeapon) this.attackTimer = 0;
      if (!hasWeapon || isFlying) {
        this.flashStage = 0;
        this.flashTimer = 0;
      }
    }

    // Update timers
    if (this.flashCooldown > 0) this.flashCooldown = Math.max(0, this.flashCooldown - safeDt);
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - safeDt);
      if (this.flashTimer === 0 && this.flashStage > 0) {
        if (this.flashStage < 4 && hasWeapon && !isFlying && !this.isDead) {
          this.startFlashStage((this.flashStage + 1) as ActiveFlashStage);
        } else {
          this.flashStage = 0;
          this.flashCooldown = FLASH_ASSAULT_COOLDOWN;
        }
      }
    }
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - safeDt);
    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - safeDt);
      const attackElapsedRatio = 1 - this.attackTimer / Math.max(0.001, this.attackDuration);
      const wantsMoveNow = input.forward || input.backward || input.left || input.right;
      const canFinishEarly =
        (this.attackQueued && attackElapsedRatio >= 0.76) ||
        (!this.attackQueued && attackElapsedRatio >= 0.78 && wantsMoveNow);
      if (this.attackTimer === 0 || canFinishEarly) {
        if (
          this.attackQueued &&
          hasWeapon &&
          !isGrimoireOpen &&
          !this.isDead &&
          !isFlying &&
          !input.block
        ) {
          this.startNextComboHit();
        } else if (this.attackTimer === 0 || (!this.attackQueued && attackElapsedRatio >= 0.78 && wantsMoveNow)) {
          const curStep = (this.comboStep >= 1 && this.comboStep <= 6 ? this.comboStep : 1) as ActiveComboStep;
          const chainWin = COMBO_SPECS[curStep].chainWindow;
          this.attackTimer = 0;
          this.attackQueued = false;
          if (chainWin > 0 && curStep < 6) {
            this.comboWindowTimer = chainWin;
          } else {
            this.comboStep = 0;
            this.comboWindowTimer = 0;
          }
        }
      }
    } else if (this.comboWindowTimer > 0) {
      this.comboWindowTimer = Math.max(0, this.comboWindowTimer - safeDt);
      if (this.comboWindowTimer === 0) {
        this.comboStep = 0;
      }
    }

    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - safeDt);
    if (this.dodgeTimer > 0) this.dodgeTimer = Math.max(0, this.dodgeTimer - safeDt);
    if (this.spellDashTimer > 0) this.spellDashTimer = Math.max(0, this.spellDashTimer - safeDt);
    if (this.flashStepBurstTimer > 0) {
      this.flashStepBurstTimer = Math.max(0, this.flashStepBurstTimer - safeDt);
    }
    if (this.hitReactionTimer > 0) this.hitReactionTimer = Math.max(0, this.hitReactionTimer - safeDt);
    if (this.jumpStartHoldTimer > 0) {
      this.jumpStartHoldTimer = Math.max(0, this.jumpStartHoldTimer - safeDt);
    }
    if (this.landRecoveryTimer > 0) this.landRecoveryTimer = Math.max(0, this.landRecoveryTimer - safeDt);
    if (this.flightTakeoffTimer > 0) this.flightTakeoffTimer = Math.max(0, this.flightTakeoffTimer - safeDt);
    if (this.flightLandTimer > 0) this.flightLandTimer = Math.max(0, this.flightLandTimer - safeDt);
    if (this.startMovingTimer > 0) this.startMovingTimer = Math.max(0, this.startMovingTimer - safeDt);
    if (this.stopMovingTimer > 0) this.stopMovingTimer = Math.max(0, this.stopMovingTimer - safeDt);

    // Detect flight toggle transitions
    if (isFlying && !this.prevIsFlying) {
      this.flightTakeoffTimer = 0.28;
      this.pendingFlightLand = false;
      this.velocity.y = Math.max(this.velocity.y, 4.5);
      this.grounded = false;
    } else if (!isFlying && this.prevIsFlying) {
      this.flightTakeoffTimer = 0;
      if (!this.grounded) {
        this.pendingFlightLand = true;
      } else {
        this.flightLandTimer = 0.24;
      }
    }
    this.prevIsFlying = isFlying;

    const forwardInput = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const strafeInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const isBlocking = Boolean(
      hasWeapon && input.block && !isFlying && this.grounded && this.attackTimer <= 0
    );
    const isFlashStepping = Boolean(
      !isPositionLocked &&
        !this.isDead &&
        this.hitReactionTimer <= 0 &&
        !isBlocking &&
        this.flashStage <= 0 &&
        (this.touchFlashStep || this.flashStepBurstTimer > 0)
    );

    let flightTiltX = 0;
    let flightRollZ = 0;
    let inWater = false;
    let isSwimming = false;
    let onSteepSlope = false;
    let fallImpactSpeed = 0;
    let fallDamage = 0;
    let slopePitch = 0;

    if (isPositionLocked) {
      this.velocity.set(0, 0, 0);
    } else if (isFlying) {
      const cosPitch = Math.cos(camPitch);
      this.forwardVec
        .set(-Math.sin(camYaw) * cosPitch, -Math.sin(camPitch), -Math.cos(camYaw) * cosPitch)
        .normalize();
      this.rightVec.set(Math.cos(camYaw), 0, -Math.sin(camYaw)).normalize();

      this.moveDir.set(0, 0, 0);
      this.moveDir.addScaledVector(this.forwardVec, forwardInput);
      this.moveDir.addScaledVector(this.rightVec, strafeInput);
      if (input.jump) this.moveDir.y += 1;
      if (input.descend) this.moveDir.y -= 1;

      if (this.moveDir.lengthSq() > 1) {
        this.moveDir.normalize();
      } else if (isFlashStepping && this.moveDir.lengthSq() <= 0.01) {
        this.moveDir.copy(this.forwardVec);
      }

      const flySpeed = isFlashStepping
        ? 54 * flightSpeedMultiplier
        : (input.sprint ? 26 : 13.5) * flightSpeedMultiplier;
      const targetVel = this.moveDir.multiplyScalar(flySpeed);
      const accel = isFlashStepping ? 20.0 : this.moveDir.lengthSq() > 0.01 ? 6.5 : 4.5;
      this.velocity.lerp(targetVel, 1 - Math.exp(-accel * safeDt));
      if (isFlashStepping) {
        const disp = this.velocity.length() * safeDt;
        const steps = Math.max(1, Math.min(6, Math.ceil(disp / 0.35)));
        const subDt = safeDt / steps;
        for (let s = 0; s < steps; s++) {
          this.position.addScaledVector(this.velocity, subDt);
          this.worldPhysics.resolveCollision(this.position, this.velocity, 0.44, 1.82);
        }
      } else {
        this.position.addScaledVector(this.velocity, safeDt);
        this.worldPhysics.resolveCollision(this.position, this.velocity, 0.44, 1.82);
      }

      const floorY = this.worldPhysics.getGroundHeight(this.position.x, this.position.z, this.position.y) + 0.4;
      if (this.position.y < floorY) {
        this.position.y = floorY;
        if (this.velocity.y < 0) this.velocity.y = 0;
      }
      const maxFlightY = Math.max(MAX_FLIGHT_ALTITUDE, floorY + 2500);
      if (this.position.y > maxFlightY) this.position.y = maxFlightY;
      this.grounded = false;

      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      let yawDelta = 0;
      if (horizSpeed > 0.5) {
        const targetFlightYaw = Math.atan2(this.velocity.x, this.velocity.z);
        yawDelta = targetFlightYaw - this.yaw;
        while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
        while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
        this.rotateTowards(targetFlightYaw, isFlashStepping ? 16.0 : 7.5, safeDt);
      }

      const pitchFactor = THREE.MathUtils.clamp(this.velocity.y / 14, -0.35, 0.35);
      flightTiltX = isFlashStepping
        ? 0.82 - pitchFactor * 0.45
        : (horizSpeed > 1.5 ? 0.65 : 0.2) - pitchFactor * 0.52;
      const bankFromTurn = THREE.MathUtils.clamp(-yawDelta * 0.45, -0.35, 0.35);
      flightRollZ = THREE.MathUtils.clamp(-strafeInput * 0.2 + bankFromTurn, -0.4, 0.4);
    } else {
      this.forwardVec.set(-Math.sin(camYaw), 0, -Math.cos(camYaw)).normalize();
      this.rightVec.set(Math.cos(camYaw), 0, -Math.sin(camYaw)).normalize();

      this.moveDir.set(0, 0, 0);
      this.moveDir.addScaledVector(this.forwardVec, forwardInput);
      this.moveDir.addScaledVector(this.rightVec, strafeInput);

      if (this.moveDir.lengthSq() > 1) {
        this.moveDir.normalize();
      }

      const waterY = this.worldPhysics.getWaterSurfaceY
        ? this.worldPhysics.getWaterSurfaceY(this.position.x, this.position.z, this.elapsedTime)
        : -999;
      const groundHereY = this.worldPhysics.getGroundHeight(this.position.x, this.position.z, this.position.y);
      const submersion = waterY - this.position.y;
      const waterDepth = waterY - groundHereY;
      inWater = submersion > 0.05 && waterDepth > 0.05;
      isSwimming = submersion >= SWIM_SUBMERSION_DEPTH && waterDepth >= SWIM_SUBMERSION_DEPTH;

      this.worldPhysics.getTerrainNormal(this.position.x, this.position.z, this.normalVec);
      onSteepSlope = !isSwimming && this.grounded && this.normalVec.y < MAX_WALKABLE_NORMAL_Y;

      const hasMoveInput = this.moveDir.lengthSq() > 0.01;
      if (hasMoveInput && !this.wasMoving && this.grounded) {
        this.startMovingTimer = 0.14;
      } else if (!hasMoveInput && this.wasMoving && this.grounded) {
        this.stopMovingTimer = 0.16;
      }
      this.wasMoving = hasMoveInput;

      const isPureBackward = forwardInput < 0 && strafeInput === 0;
      const isPureStrafe = forwardInput === 0 && strafeInput !== 0;

      let targetSpeed = 0;
      if (this.flashTimer > 0 && this.flashStage > 0) {
        const fp = 1 - this.flashTimer / this.flashDuration;
        targetSpeed = this.flashSpeed * (this.flashStage === 1 ? 1.0 - fp * 0.25 : 1.0 - fp * 0.65);
      } else if (isFlashStepping) {
        targetSpeed = 34 * groundSpeedMultiplier;
      } else if (this.spellDashTimer > 0) {
        targetSpeed = this.spellDashSpeed;
      } else if (isSwimming) {
        targetSpeed = hasMoveInput ? (input.sprint ? 4.8 : 3.4) : 0;
      } else if (this.dodgeTimer > 0) {
        const dodgeProgress = 1 - this.dodgeTimer / this.dodgeDuration;
        targetSpeed = 14.5 - dodgeProgress * 4.0;
      } else if (this.attackTimer > 0) {
        // Plant stance during active strike; early movement cancels recovery after progress >= 0.72
        targetSpeed = 0;
      } else if (isBlocking) {
        targetSpeed = hasMoveInput ? 2.2 : 0;
      } else if (hasMoveInput) {
        if (isPureBackward) {
          targetSpeed = 3.4;
        } else if (isPureStrafe) {
          targetSpeed = input.sprint ? 6.8 : 4.4;
        } else if (input.sprint) {
          targetSpeed = 9.8;
        } else if (hasWeapon) {
          targetSpeed = 5.8;
        } else {
          targetSpeed = 4.8;
        }
        targetSpeed *= groundSpeedMultiplier;
      }

      // Viscous wading water drag & real terrain slope effort/downhill momentum
      if (inWater && !isSwimming) {
        const wadeFactor = Math.max(0.55, 1 - 0.35 * (submersion / SWIM_SUBMERSION_DEPTH));
        targetSpeed *= wadeFactor;
      } else if (!isSwimming && this.grounded && hasMoveInput && this.spellDashTimer <= 0) {
        const slopeAlongMove = this.moveDir.x * this.normalVec.x + this.moveDir.z * this.normalVec.z;
        if (slopeAlongMove < 0) {
          targetSpeed *= Math.max(0.68, 1 + slopeAlongMove * 0.72);
        } else if (slopeAlongMove > 0) {
          targetSpeed *= Math.min(1.12, 1 + slopeAlongMove * 0.28);
        }
      }

      const dodgeDirX =
        this.flashTimer > 0 ||
        this.spellDashTimer > 0 ||
        ((isFlashStepping || this.dodgeTimer > 0) && !hasMoveInput)
          ? Math.sin(this.yaw)
          : this.moveDir.x;
      const dodgeDirZ =
        this.flashTimer > 0 ||
        this.spellDashTimer > 0 ||
        ((isFlashStepping || this.dodgeTimer > 0) && !hasMoveInput)
          ? Math.cos(this.yaw)
          : this.moveDir.z;

      let targetVx = dodgeDirX * targetSpeed;
      let targetVz = dodgeDirZ * targetSpeed;

      // Reject uphill velocity input & engage tangential gravity slide on steep (>38 deg) slopes
      if (onSteepSlope) {
        const normalXZLen = Math.hypot(this.normalVec.x, this.normalVec.z);
        if (normalXZLen > 1e-4) {
          const downX = this.normalVec.x / normalXZLen;
          const downZ = this.normalVec.z / normalXZLen;
          const upDot = targetVx * downX + targetVz * downZ;
          if (upDot < 0) {
            targetVx -= downX * upDot;
            targetVz -= downZ * upDot;
          }
        }
      }

      // Real inertia: weighted ground traction, fluid water inertia, and conserved air momentum
      const accelRate =
        this.flashTimer > 0
          ? 24.0
          : isFlashStepping
            ? 26.0
            : this.spellDashTimer > 0
              ? 28.0
            : isSwimming
              ? 4.2
              : this.grounded
                ? this.dodgeTimer > 0
                  ? 20.0
                  : onSteepSlope
                    ? 2.8
                    : hasMoveInput
                      ? input.sprint
                        ? 10.5
                        : 8.5
                      : 7.5
                : 1.35;

      this.velocity.x = THREE.MathUtils.lerp(
        this.velocity.x,
        targetVx,
        1 - Math.exp(-accelRate * safeDt)
      );
      this.velocity.z = THREE.MathUtils.lerp(
        this.velocity.z,
        targetVz,
        1 - Math.exp(-accelRate * safeDt)
      );

      if (onSteepSlope) {
        this.velocity.x += this.normalVec.x * EARTH_GRAVITY * 1.15 * safeDt;
        this.velocity.z += this.normalVec.z * EARTH_GRAVITY * 1.15 * safeDt;
      }

      if (
        !hasMoveInput &&
        !onSteepSlope &&
        this.dodgeTimer <= 0 &&
        this.spellDashTimer <= 0 &&
        this.attackTimer <= 0 &&
        Math.hypot(this.velocity.x, this.velocity.z) < 0.05
      ) {
        this.velocity.x = 0;
        this.velocity.z = 0;
      }

      // Realistic jump takeoff (6.6 m/s under 9.81 m/s^2 gravity -> ~2.22m apex)
      if (
        input.jump &&
        this.grounded &&
        !onSteepSlope &&
        !isSwimming &&
        !this.pendingJump &&
        this.landRecoveryTimer <= 0 &&
        this.attackTimer <= 0
      ) {
        this.pendingJump = true;
        this.jumpAnticipationTimer = 0.08;
      }
      if (this.pendingJump) {
        this.jumpAnticipationTimer -= safeDt;
        if (this.jumpAnticipationTimer <= 0) {
          this.pendingJump = false;
          this.velocity.y = 6.6;
          this.grounded = false;
          this.jumpStartHoldTimer = 0.18;
        }
      }

      // Vertical forces: Archimedes water buoyancy vs Earth gravity + quadratic air drag
      if (isSwimming) {
        const treadLift = input.jump ? 0.55 : input.descend ? -0.55 : 0;
        const targetFloatY = waterY - WATER_FLOAT_OFFSET + treadLift;
        const buoyAccel =
          (targetFloatY - this.position.y) * BUOYANCY_STIFFNESS -
          this.velocity.y * WATER_VERTICAL_DAMPING;
        this.velocity.y += buoyAccel * safeDt;
        this.grounded = false;
      } else {
        const dragY =
          -Math.sign(this.velocity.y) * AIR_DRAG_COEFF * this.velocity.y * this.velocity.y;
        this.velocity.y += (-EARTH_GRAVITY + dragY) * safeDt;
      }

      const wasGroundedBeforeMove = this.grounded;
      if (isFlashStepping) {
        const dispXZ = Math.hypot(this.velocity.x, this.velocity.z) * safeDt;
        const steps = Math.max(1, Math.min(6, Math.ceil(dispXZ / 0.35)));
        const subDt = safeDt / steps;
        for (let s = 0; s < steps; s++) {
          this.position.x += this.velocity.x * subDt;
          this.position.z += this.velocity.z * subDt;
          this.position.y += this.velocity.y * subDt;
          this.worldPhysics.resolveCollision(this.position, this.velocity, 0.44, 1.82);
        }
      } else {
        this.position.x += this.velocity.x * safeDt;
        this.position.z += this.velocity.z * safeDt;
        this.position.y += this.velocity.y * safeDt;

        // Solid O(1) spatial-hash collision against arena / world props
        this.worldPhysics.resolveCollision(this.position, this.velocity, 0.44, 1.82);
      }

      const groundY = this.worldPhysics.getGroundHeight(this.position.x, this.position.z, this.position.y);
      if (
        this.position.y <= groundY ||
        (isFlashStepping &&
          wasGroundedBeforeMove &&
          !this.pendingJump &&
          !isSwimming &&
          this.position.y - groundY <= 0.85)
      ) {
        this.jumpStartHoldTimer = 0;
        if (!this.grounded && !isSwimming && waterY - groundY < 1.2) {
          const impactV = Math.max(0, -this.velocity.y);
          fallImpactSpeed = impactV;
          fallDamage = computeFallDamage(impactV);
        }
        if (!this.grounded && (this.velocity.y < -2.2 || this.pendingFlightLand)) {
          this.landRecoveryTimer = 0.16;
          if (this.pendingFlightLand) {
            this.flightLandTimer = 0.26;
            this.pendingFlightLand = false;
          }
        } else {
          this.pendingFlightLand = false;
        }
        this.position.y = groundY;
        this.velocity.y = 0;
        this.grounded = true;
      } else if (this.position.y - groundY > 0.22 || isSwimming) {
        this.grounded = false;
      }

      const camForwardYaw = Math.atan2(-Math.sin(camYaw), -Math.cos(camYaw));
      if (isBlocking) {
        this.rotateTowards(camForwardYaw, 14.0, safeDt);
      } else if (this.attackTimer > 0) {
        const attackProgress = 1 - this.attackTimer / Math.max(0.001, this.attackDuration);
        if (attackProgress < 0.14 && hasMoveInput) {
          this.rotateTowards(Math.atan2(this.moveDir.x, this.moveDir.z), 4.0, safeDt);
        }
      } else if (hasMoveInput) {
        if (isPureBackward || isPureStrafe) {
          this.rotateTowards(camForwardYaw, isFlashStepping ? 15.0 : 8.5, safeDt);
        } else {
          const moveYaw = Math.atan2(this.moveDir.x, this.moveDir.z);
          this.rotateTowards(moveYaw, isFlashStepping ? 16.0 : 9.0, safeDt);
        }
      }

      slopePitch = -(Math.sin(this.yaw) * this.normalVec.x + Math.cos(this.yaw) * this.normalVec.z);
    }

    const distFromCenter = Math.hypot(this.position.x, this.position.z);
    const maxR = this.worldPhysics.maxRadius;
    if (distFromCenter > maxR) {
      const ratio = maxR / distFromCenter;
      this.position.x *= ratio;
      this.position.z *= ratio;
    }

    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const state = this.resolveState(
      isFlying,
      isSwimming,
      hasWeapon,
      isBlocking,
      horizSpeed,
      forwardInput,
      strafeInput,
      input.sprint || isFlashStepping
    );

    const isFlashActive = this.flashTimer > 0 && this.flashStage > 0;
    const attackProgress = isFlashActive
      ? 1 - this.flashTimer / this.flashDuration
      : this.attackTimer > 0
        ? 1 - this.attackTimer / this.attackDuration
        : 0;
    const activeComboStep = (
      !isFlashActive && this.attackTimer > 0 ? this.comboStep : 0
    ) as ComboStep;
    const activeFlashStage = (isFlashActive ? this.flashStage : 0) as FlashAssaultStage;
    const [winStart, winEnd] = isFlashActive
      ? FLASH_ASSAULT_STAGES[activeFlashStage as ActiveFlashStage].activeWindow
      : activeComboStep >= 1 && activeComboStep <= 6
        ? COMBO_SPECS[activeComboStep as ActiveComboStep].activeWindow
        : [1, 0];
    const isAttackActiveHitWindow =
      (isFlashActive || this.attackTimer > 0) &&
      attackProgress >= winStart &&
      attackProgress <= winEnd;

    this.stepResult.state = state;
    this.stepResult.horizSpeed = horizSpeed;
    this.stepResult.verticalVelocity = this.velocity.y;
    this.stepResult.grounded = this.grounded;
    this.stepResult.attackProgress = attackProgress;
    this.stepResult.isAttackActiveHitWindow = isAttackActiveHitWindow;
    this.stepResult.comboStep = activeComboStep;
    this.stepResult.flashStage = activeFlashStage;
    this.stepResult.attackId = this.attackId;
    this.stepResult.hitReactionProgress =
      this.hitReactionTimer > 0 ? 1 - this.hitReactionTimer / 0.35 : 0;
    this.stepResult.isBlocking = isBlocking;
    this.stepResult.flightTiltX = flightTiltX;
    this.stepResult.flightRollZ = flightRollZ;
    this.stepResult.inWater = inWater;
    this.stepResult.isSwimming = isSwimming;
    this.stepResult.onSteepSlope = onSteepSlope;
    this.stepResult.fallImpactSpeed = fallImpactSpeed;
    this.stepResult.fallDamage = fallDamage;
    this.stepResult.slopePitch = slopePitch;
    this.stepResult.isFlashStepping = isFlashStepping;

    return this.stepResult;
  }

  private rotateTowards(targetYaw: number, turnRate: number, dt: number): void {
    let diff = targetYaw - this.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.yaw += diff * Math.min(1, turnRate * dt);
  }

  private resolveState(
    isFlying: boolean,
    isSwimming: boolean,
    hasWeapon: boolean,
    isBlocking: boolean,
    horizSpeed: number,
    forwardInput: number,
    strafeInput: number,
    sprint: boolean
  ): CharacterLocomotionState {
    if (this.isDead) return 'Death';
    if (this.hitReactionTimer > 0) return 'HitReaction';
    if (this.dodgeTimer > 0) return 'Dodge';
    if (this.flashTimer > 0 && this.flashStage > 0) {
      return FLASH_ASSAULT_STAGES[this.flashStage as ActiveFlashStage].animState;
    }
    if (this.attackTimer > 0) {
      if (this.comboStep === 2) return 'Attack2';
      if (this.comboStep === 3) return 'Attack3';
      if (this.comboStep === 4) return 'Attack4';
      if (this.comboStep === 5) return 'Attack5';
      if (this.comboStep === 6) return 'Attack6';
      return 'Attack1';
    }
    if (isBlocking) return 'Block';

    if (isFlying) {
      if (this.flightTakeoffTimer > 0) return 'FlightTakeoff';
      if (horizSpeed > 4.2 && Math.abs(this.velocity.y) < 5.5) return 'FlightForward';
      if (this.velocity.y > 2.8) return 'FlightAscend';
      if (this.velocity.y < -2.8) return 'FlightDescend';
      return horizSpeed > 1.8 ? 'FlightForward' : 'FlightHover';
    }
    if (isSwimming) {
      return horizSpeed > 0.6 ? 'FlightForward' : 'FlightHover';
    }
    if (this.flightLandTimer > 0) return 'FlightLand';

    if (this.pendingJump || (this.jumpStartHoldTimer > 0 && !this.grounded && this.velocity.y > 0.5)) {
      return 'JumpStart';
    }
    if (!this.grounded) {
      return this.velocity.y > 0.5 ? 'JumpLoop' : 'Fall';
    }
    if (this.landRecoveryTimer > 0) return 'Land';

    if (horizSpeed > 0.35) {
      if (this.startMovingTimer > 0 && horizSpeed < 3.2) return 'StartMoving';
      if (forwardInput < 0 && strafeInput === 0) return 'WalkBackward';
      if (forwardInput === 0 && strafeInput < 0) return 'StrafeLeft';
      if (forwardInput === 0 && strafeInput > 0) return 'StrafeRight';
      if (hasWeapon && horizSpeed > 4.4) return 'CombatRun';
      if (sprint && horizSpeed > 6.0) return 'Sprint';
      if (horizSpeed > 6.2) return 'Jog';
      return 'Walk';
    }

    if (this.stopMovingTimer > 0) return 'StopMoving';
    return hasWeapon ? 'CombatIdle' : 'Idle';
  }
}
