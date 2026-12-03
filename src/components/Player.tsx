import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { consumeMangaCameraPunch, consumeMangaHitStop } from '../shaders/cleanSketchedNpr';
import {
  ISLAND_WORLD_PHYSICS,
  WorldPhysicsProvider,
} from '../systems/worldPhysics';
import {
  damageWorldPropsInRadius,
  damageWorldPropsInSegment,
} from '../world/photorealWorld';
import { EnemyEntity } from './Enemies';
import {
  ActiveComboStep,
  ActiveFlashStage,
  CharacterController,
  COMBO_SPECS,
  FLASH_ASSAULT_MAGNET_RANGE,
  FLASH_ASSAULT_STAGES,
} from '../gameplay/character/CharacterController';
import { CharacterAnimationController } from '../gameplay/character/CharacterAnimationController';
import {
  buildAdventurerAnimationClips,
  CharacterFingerFlickPoses,
  computeFingerFlickPoses,
} from '../gameplay/character/HumanAnimationClips';
import { FloatingGrimoireBook } from '../entities/FloatingGrimoireBook';
import {
  createInitialGrimoireState,
  GrimoireCompanionState,
  GrimoireMode,
  playGrimoireFlickSound,
  sampleFingerFlickAnimation,
  stepGrimoireCompanionState,
} from '../systems/grimoireCompanion';
import { retargetMixamoToVrm } from '../gameplay/character/VrmMixamoRetargeter';
import {
  DEFAULT_CHARACTER_MODEL_URL,
  getMissingStatesForClips,
} from '../gameplay/character/CharacterStates';
import { SummonedWeaponMesh } from './SummonedWeaponMesh';
import {
  evaluateTravelCurve,
  SpellTravelEvent,
  SpellWeaponType,
} from '../domain/cards/spellTravel';
import { CombatVFXHandle } from './CombatVFX';
import { SwordSlashRibbon } from '../vfx/SwordSlashRibbon';
import { applyEnemyDamage } from '../domain/enemies/ai';
import { calculateMeleeDamage } from '../domain/combat/rules';
import { Vec3 } from '../domain/math/vec3';
import { MovementInputPayload } from '../network/SignalRClient';
import { Nameplate } from './multiplayer/Nameplate';
import {
  playAtomicChargeAudio,
  playAtomicDomainPulse,
  playAtomicRevertSound,
  playAtomicTransformAudio,
  playFlashAssaultSound,
  playIgrisChargeAudio,
  playIgrisSeismicRumbleSound,
  playIgrisShockwaveHitSound,
  playSwordHitSound,
  playSwordSwingSound,
  stopAtomicAudio,
} from '../gameplay/combat/CombatAudio';
import { samplePlayerNuclearReaction } from '../vfx/nuclearBlastPhysics';
import { CharacterAppearanceConfig } from '../core/characterConfig';
import { COMBAT_STYLES, CombatStyleId } from '../core/combatStyles';
import {
  applyAppearanceTints,
  CharacterBoneSockets,
  findCharacterBoneSockets,
  ModularCharacterAttachments,
} from '../entities/ModularCharacter';
import {
  buildCidCostumeAttachments,
  CidCostumeAttachmentSet,
} from '../entities/CidCostumeBinder';
import { AtomicSwordSignVFX } from '../vfx/AtomicSwordSignVFX';
import { IgrisBowChargeVFX } from '../vfx/IgrisBowChargeVFX';
import { sharedIgrisCataclysmUniform, sharedIgrisFurnaceUniform } from '../vfx/atomicEnvState';
import {
  AtomicCinState,
  AtomicPhase,
  AtomicUiSnapshot,
  buildAtomicUiSnapshot,
  cinematicCamera,
  DUR_CHARGING,
  DUR_REVERTING,
  isCinematicLocked,
  makeAtomicCinState,
  phaseProgress,
  tickAtomicCin,
} from '../systems/AtomicCinematic';

export interface MeleeHitCheckParams {
  attackId: number;
  playerPos: Vec3;
  bladeBase: Vec3;
  bladeTip: Vec3;
  damage: number;
  reach: number;
  isFinisher: boolean;
  comboStep: ActiveComboStep;
  color: string;
}

export interface FloatingDamageEvent {
  x: number;
  y: number;
  amount: number;
  isFinisher: boolean;
  comboStep: number;
}

export interface PlayerTouchBridge {
  setMove: (x: number, y: number) => void;
  setAction: (action: 'sprint' | 'jump' | 'descend' | 'block' | 'flashStep', pressed: boolean) => void;
  triggerAttack: () => void;
  triggerDodge: () => void;
  triggerFlashStep?: () => void;
  triggerSignatureArt?: () => void;
}

export interface PlayerCombatBridge {
  triggerHitReaction: () => void;
  triggerDeath: () => void;
  reviveAtStartingPlaza: (x?: number, z?: number) => void;
  isBlocking: () => boolean;
  triggerSpellDash?: (speed?: number) => void;
  blinkForward?: (distance?: number) => void;
  startIgrisCharge?: (power: number, searingMult?: number) => boolean;
  releaseIgrisArrow?: () => boolean;
  isIgrisCharging?: () => boolean;
}

interface PlayerProps {
  modelUrl?: string;
  appearanceConfig?: CharacterAppearanceConfig;
  combatStyle?: CombatStyleId;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  playerYawRef?: React.MutableRefObject<number>;
  enemiesRef: React.MutableRefObject<EnemyEntity[]>;
  isFlying: boolean;
  hasWeapon: boolean;
  isInvisible: boolean;
  isGrimoireOpen: boolean;
  isRadialOpen?: boolean;
  grimoireStateRef?: React.MutableRefObject<GrimoireCompanionState>;
  onGrimoireModeChange?: (mode: GrimoireMode) => void;
  onInteractGrimoire?: () => void;
  isDead: boolean;
  spellCastCounter?: number;
  weaponType?: SpellWeaponType;
  activeTravel?: SpellTravelEvent | null;
  localPlayerId?: string;
  flightSpeedMultiplier?: number;
  moveSpeedMultiplier?: number;
  weaponAttackBonus?: number;
  isAtomicTransforming?: boolean;
  isShadowSovereign?: boolean;
  atomicRemainingSec?: number;
  atomicTrigger?: { id: number; power: number; searingMult: number } | null;
  atomicCancelNonce?: number;
  onAtomicStateChange?: (snapshot: AtomicUiSnapshot) => void;
  onIgrisChargeChange?: (charging: boolean, charge01: number) => void;
  onIgrisArrowFired?: () => void;
  reducedEffects?: boolean;
  worldPhysics?: WorldPhysicsProvider;
  isCardCastingLocked?: boolean;
  initialSpawn?: { x: number; y: number; z: number; yaw: number } | null;
  characterName?: string | null;
  onLocalStateBroadcast?: (payload: MovementInputPayload) => void;
  combatBridgeRef?: React.MutableRefObject<PlayerCombatBridge | null>;
  touchBridgeRef?: React.MutableRefObject<PlayerTouchBridge | null>;
  vfxRef?: React.RefObject<CombatVFXHandle | null>;
  onDamageNumber?: (ev: FloatingDamageEvent) => void;
  onMeleeHitCheck?: (params: MeleeHitCheckParams) => boolean;
  onComboHit?: (comboStep: number, attackName: string) => void;
  onFallDamage?: (damage: number) => void;
  onPointerLockChange: (locked: boolean) => void;
}

function pointToSegmentDistXZ(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

export function Player({
  modelUrl = DEFAULT_CHARACTER_MODEL_URL,
  appearanceConfig,
  combatStyle = 'MAGE',
  playerPosRef,
  playerYawRef,
  enemiesRef,
  isFlying,
  hasWeapon,
  isInvisible,
  isGrimoireOpen,
  isRadialOpen = false,
  grimoireStateRef: externalGrimoireStateRef,
  onGrimoireModeChange,
  onInteractGrimoire,
  isDead,
  spellCastCounter = 0,
  weaponType = 'Sword',
  activeTravel = null,
  localPlayerId = 'local-player',
  flightSpeedMultiplier = 1,
  moveSpeedMultiplier = 1,
  weaponAttackBonus = 0,
  isAtomicTransforming = false,
  isShadowSovereign = false,
  atomicRemainingSec = 0,
  atomicTrigger = null,
  atomicCancelNonce = 0,
  onAtomicStateChange,
  onIgrisChargeChange,
  onIgrisArrowFired,
  reducedEffects,
  worldPhysics = ISLAND_WORLD_PHYSICS,
  isCardCastingLocked = false,
  initialSpawn = null,
  characterName = null,
  onLocalStateBroadcast,
  combatBridgeRef,
  touchBridgeRef,
  vfxRef,
  onDamageNumber,
  onMeleeHitCheck,
  onComboHit,
  onFallDamage,
  onPointerLockChange,
}: PlayerProps) {
  const { camera, gl } = useThree();
  const baseGltf = useGLTF(modelUrl);
  const cidCostumeGltf = useGLTF('/models/cid_shadow_costume.glb');
  const mixamoGltf = useGLTF('/models/animations_mixamo.glb');
  const swordMocapGltf = useGLTF('/models/sword_mocap.glb');
  const swordCombatPackGltf = useGLTF('/models/sword_combat_pack.glb');
  const archerCombatPackGltf = useGLTF('/models/archer_combat_pack.glb');
  const scene = baseGltf.scene;
  const animations = baseGltf.animations;
  void spellCastCounter;

  const groupRef = useRef<THREE.Group>(null);
  const tiltGroupRef = useRef<THREE.Group>(null);
  const modelRef = useRef<THREE.Group>(null);
  const slashRibbonMeshRef = useRef<THREE.Mesh>(null);
  const weaponGroupRef = useRef<THREE.Group>(null);

  const { generatedClips, mixer, actions } = useMemo(() => {
    const hasNativeLocomotion = animations.some((c) => c.name === 'Walk' || c.name === 'Run');
    const baseClips = hasNativeLocomotion ? animations : buildAdventurerAnimationClips(scene);
    const mocapClips = retargetMixamoToVrm(scene, mixamoGltf.scene, mixamoGltf.animations);
    const swordMocapClips = retargetMixamoToVrm(
      scene,
      swordMocapGltf.scene,
      swordMocapGltf.animations
    );
    const swordPackClips = retargetMixamoToVrm(
      scene,
      swordCombatPackGltf.scene,
      swordCombatPackGltf.animations
    );
    const archerPackClips = retargetMixamoToVrm(
      scene,
      archerCombatPackGltf.scene,
      archerCombatPackGltf.animations
    );
    const mergedMap = new Map<string, THREE.AnimationClip>();
    for (const c of baseClips) mergedMap.set(c.name, c);
    for (const mc of mocapClips) {
      if (mc.tracks.length > 0) mergedMap.set(mc.name, mc);
    }
    for (const sc of swordMocapClips) {
      if (sc.tracks.length > 0) mergedMap.set(sc.name, sc);
    }
    for (const pc of swordPackClips) {
      if (pc.tracks.length > 0) mergedMap.set(pc.name, pc);
    }
    for (const ac of archerPackClips) {
      if (ac.tracks.length > 0) mergedMap.set(ac.name, ac);
    }
    const clips = Array.from(mergedMap.values());

    const m = new THREE.AnimationMixer(scene);
    const act: Record<string, THREE.AnimationAction | null> = {};
    for (const clip of clips) {
      act[clip.name] = m.clipAction(clip);
    }
    return { generatedClips: clips, mixer: m, actions: act };
  }, [scene, animations, mixamoGltf, swordMocapGltf, swordCombatPackGltf, archerCombatPackGltf]);

  const controllerRef = useRef<CharacterController>(
    new CharacterController(
      playerPosRef.current.x,
      playerPosRef.current.z,
      worldPhysics
    )
  );
  const appliedSpawnKeyRef = useRef<string | null>(null);

  useEffect(() => {
    controllerRef.current.setWorldPhysics(worldPhysics);
  }, [worldPhysics]);

  useEffect(() => {
    if (!initialSpawn) return;
    const key = `${initialSpawn.x},${initialSpawn.y},${initialSpawn.z},${initialSpawn.yaw}`;
    if (appliedSpawnKeyRef.current === key) return;
    appliedSpawnKeyRef.current = key;
    const ctrl = controllerRef.current;
    ctrl.position.set(initialSpawn.x, initialSpawn.y, initialSpawn.z);
    ctrl.velocity.set(0, 0, 0);
    ctrl.yaw = initialSpawn.yaw;
    ctrl.grounded = true;
    playerPosRef.current.copy(ctrl.position);
    if (playerYawRef) playerYawRef.current = ctrl.yaw;
  }, [initialSpawn, playerPosRef, playerYawRef]);

  const animControllerRef = useRef<CharacterAnimationController>(
    new CharacterAnimationController()
  );
  const footBonesRef = useRef<THREE.Object3D[]>([]);
  const footPosRef = useRef(new THREE.Vector3());
  const footClearanceRef = useRef<number>(0.06);
  type FingerKind = 'thumb' | 'index' | 'middle' | 'ring' | 'little';
  interface FingerBoneEntry {
    bone: THREE.Object3D;
    restQuat: THREE.Quaternion;
    kind: FingerKind;
  }

  const rightFingersRef = useRef<FingerBoneEntry[]>([]);
  const leftFingersRef = useRef<FingerBoneEntry[]>([]);
  const fingerFlickPosesRef = useRef<CharacterFingerFlickPoses | null>(null);
  const fallbackGrimoireStateRef = useRef<GrimoireCompanionState>(createInitialGrimoireState());
  const grimoireStateRef = externalGrimoireStateRef ?? fallbackGrimoireStateRef;
  const bookWorldPosRef = useRef(new THREE.Vector3());
  const bookHoveredRef = useRef(false);
  const inspectCamBlendRef = useRef(0);
  const flickQuatScratchA = useRef(new THREE.Quaternion());
  const flickQuatScratchB = useRef(new THREE.Quaternion());
  const inspectCamPosScratch = useRef(new THREE.Vector3());
  const inspectCamTgtScratch = useRef(new THREE.Vector3());

  const [rightHandBone, setRightHandBone] = useState<THREE.Object3D | null>(null);
  const [leftHandBone, setLeftHandBone] = useState<THREE.Object3D | null>(null);
  const [boneSockets, setBoneSockets] = useState<CharacterBoneSockets | null>(null);
  const [cidCostume, setCidCostume] = useState<CidCostumeAttachmentSet | null>(null);
  const [handInvScale, setHandInvScale] = useState<number>(1);
  const [modelNormScale, setModelNormScale] = useState<number>(1);
  const [modelOffsetY, setModelOffsetY] = useState<number>(0);

  const camYawRef = useRef(Math.PI);
  const camPitchRef = useRef(0.14);
  const isDraggingRef = useRef(false);
  const rightDownTimeRef = useRef(0);
  const rightDragDistRef = useRef(0);
  const hitEnemiesThisAttackRef = useRef<Set<string>>(new Set());
  const hitPropsThisAttackRef = useRef<Set<string>>(new Set());
  const lastAttackIdRef = useRef<number>(0);
  const finisherShockwaveFiredRef = useRef<boolean>(false);
  const swingWhooshFiredRef = useRef<boolean>(false);
  const hitStopTimerRef = useRef<number>(0);
  const shakeIntensityRef = useRef<number>(0);
  const fovImpulseRef = useRef<number>(0);
  const prevFlashStageRef = useRef<number>(0);
  const afterimageMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const afterimageSlotsRef = useRef<
    Array<{ active: boolean; life: number; maxLife: number; pos: THREE.Vector3; yaw: number; color: THREE.Color }>
  >(
    Array.from({ length: 5 }, () => ({
      active: false,
      life: 0,
      maxLife: 0.28,
      pos: new THREE.Vector3(),
      yaw: 0,
      color: new THREE.Color('#38bdf8'),
    }))
  );
  const afterimageSpawnAccumRef = useRef(0);

  // Reusable swept-blade & projection vectors (zero per-frame allocations)
  const bladeBaseRef = useRef(new THREE.Vector3());
  const bladeTipRef = useRef(new THREE.Vector3());
  const localBladeBaseRef = useRef(new THREE.Vector3());
  const localBladeTipRef = useRef(new THREE.Vector3());
  const prevBladeBaseRef = useRef(new THREE.Vector3());
  const prevBladeTipRef = useRef(new THREE.Vector3());
  const hasPrevBladeRef = useRef(false);
  const impactPointRef = useRef(new THREE.Vector3());
  const projVecRef = useRef(new THREE.Vector3());
  const camLagRef = useRef(new THREE.Vector3());
  const travelCamDesiredRef = useRef(new THREE.Vector3());
  const travelLookRef = useRef(new THREE.Vector3());
  const assistTargetRef = useRef<{ x: number; z: number }>({ x: 0, z: 0 });
  const lastTravelArrivalIdRef = useRef<string | null>(null);
  const lastTravelIgniteIdRef = useRef<string | null>(null);
  const prevStateRef = useRef<string>('Idle');
  const prevFlashStepRef = useRef<boolean>(false);
  const internalYawRef = useRef<number>(0);
  /** Single authoritative cinematic state machine — null when idle. */
  const atomicCinRef = useRef<AtomicCinState | null>(null);
  const lastAtomicTriggerIdRef = useRef<number>(0);
  const lastAtomicCancelNonceRef = useRef<number>(0);
  const lastAtomicUiReportRef = useRef<number>(0);
  const lastReportedPhaseRef = useRef<AtomicPhase>('idle');

  const igrisStateRef = useRef<{
    phase: 'idle' | 'drawing' | 'aiming' | 'releasing';
    elapsed: number;
    chargeElapsed: number;
    charge01: number;
    power: number;
    searingMult: number;
  }>({
    phase: 'idle',
    elapsed: 0,
    chargeElapsed: 0,
    charge01: 0,
    power: 240,
    searingMult: 1,
  });
  const igrisCharge01Ref = useRef(0);
  const igrisMuzzlePosRef = useRef(new THREE.Vector3());
  const igrisCharLightRef = useRef<THREE.PointLight>(null);
  const [igrisBowMode, setIgrisBowMode] = useState<'idle' | 'charging' | 'releasing'>('idle');
  const lastIgrisUiReportRef = useRef(0);
  const prevPlayerPosForArcherRef = useRef(new THREE.Vector3());
  const aimDirVecRef = useRef(new THREE.Vector3());
  const isMobileGpu = useMemo(
    () =>
      typeof window !== 'undefined' &&
      ((window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
        /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)),
    []
  );

  const { afterimageGeo, afterimageMats } =
    useMemo(() => {
      const ag = new THREE.PlaneGeometry(1.0, 1.85);
      ag.translate(0, 0.92, 0);
      const am = Array.from({ length: 5 }, () =>
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          toneMapped: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          uniforms: {
            uColor: { value: new THREE.Color('#38bdf8') },
            uOpacity: { value: 0 },
          },
          vertexShader: /* glsl */ `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            uniform float uOpacity;
            varying vec2 vUv;
            void main() {
              vec2 p = vUv * 2.0 - 1.0;
              float silhouette = exp(-pow(p.x * 1.9, 2.0)) * smoothstep(-0.98, -0.45, p.y) * (1.0 - smoothstep(0.65, 1.0, p.y));
              float streaks = 0.65 + 0.35 * sin(vUv.y * 22.0);
              gl_FragColor = vec4(uColor * 1.5, clamp(silhouette * streaks * uOpacity, 0.0, 0.65));
            }
          `,
        })
      );
      return {
        afterimageGeo: ag,
        afterimageMats: am,
      };
    }, []);

  useEffect(() => {
    return () => {
      afterimageGeo.dispose();
      for (const m of afterimageMats) m.dispose();
    };
  }, [afterimageGeo, afterimageMats]);

  const resetAtomicCinematic = useCallback(
    (notify = true) => {
      atomicCinRef.current = null;
      gl.toneMappingExposure = 1.0;
      stopAtomicAudio();
      vfxRef?.current?.clearAtomicDomain();
      if (notify && lastReportedPhaseRef.current !== 'idle') {
        lastReportedPhaseRef.current = 'idle';
        onAtomicStateChange?.(buildAtomicUiSnapshot(null));
      }
    },
    [gl, vfxRef, onAtomicStateChange]
  );

  // Start cinematic when App emits a new atomicTrigger nonce (single-shot, duplicate-safe)
  useEffect(() => {
    if (!atomicTrigger || atomicTrigger.id === lastAtomicTriggerIdRef.current) return;
    lastAtomicTriggerIdRef.current = atomicTrigger.id;
    if (isDead || atomicCinRef.current !== null) return;

    const ctrl = controllerRef.current;
    ctrl.clearInputs();
    ctrl.velocity.x = 0;
    ctrl.velocity.z = 0;
    isDraggingRef.current = false;

    const next = makeAtomicCinState(
      camYawRef.current,
      atomicTrigger.power,
      atomicTrigger.searingMult,
      ctrl.yaw
    );
    atomicCinRef.current = next;
    lastAtomicUiReportRef.current = 0;
    lastReportedPhaseRef.current = 'transformation';
    playAtomicTransformAudio();
    onAtomicStateChange?.(buildAtomicUiSnapshot(next));
  }, [atomicTrigger, isDead, onAtomicStateChange]);

  // Cancel & cleanly restore everything on death, respawn/cancel nonce, or unmount
  useEffect(() => {
    if (isDead) {
      resetAtomicCinematic(true);
    }
  }, [isDead, resetAtomicCinematic]);

  useEffect(() => {
    if (atomicCancelNonce !== lastAtomicCancelNonceRef.current) {
      lastAtomicCancelNonceRef.current = atomicCancelNonce;
      resetAtomicCinematic(true);
    }
  }, [atomicCancelNonce, resetAtomicCinematic]);

  useEffect(() => {
    return () => {
      resetAtomicCinematic(false);
    };
  }, [resetAtomicCinematic]);

  void atomicRemainingSec;

  const findNearestEnemyTarget = useCallback(
    (maxRange = 7.8): { x: number; z: number } | null => {
      const ctrl = controllerRef.current;
      let bestDistSq = maxRange * maxRange;
      let found = false;
      for (const enemy of enemiesRef.current) {
        if (!enemy.alive || enemy.hp <= 0) continue;
        const dx = enemy.position.x - ctrl.position.x;
        const dz = enemy.position.z - ctrl.position.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          assistTargetRef.current.x = enemy.position.x;
          assistTargetRef.current.z = enemy.position.z;
          found = true;
        }
      }
      return found ? assistTargetRef.current : null;
    },
    [enemiesRef]
  );

  const tryStartFlashAssault = useCallback(() => {
    if (isCinematicLocked(atomicCinRef.current)) return;
    const ctrl = controllerRef.current;
    if (
      ctrl.triggerSignatureArt('flash_assault', {
        hasWeapon,
        isFlying,
        isGrimoireOpen,
        isTraveling: Boolean(activeTravel),
        isCardCastingLocked,
        magnetTarget: findNearestEnemyTarget(FLASH_ASSAULT_MAGNET_RANGE),
      })
    ) {
      hitEnemiesThisAttackRef.current.clear();
hitPropsThisAttackRef.current.clear();
    }
  }, [hasWeapon, isFlying, isGrimoireOpen, activeTravel, isCardCastingLocked, findNearestEnemyTarget]);

  const slashRibbon = useMemo(() => new SwordSlashRibbon(), []);

  useEffect(() => {
    return () => {
      slashRibbon.dispose();
    };
  }, [slashRibbon]);

  // Reusable camera vectors
  const camTargetRef = useRef(new THREE.Vector3());
  const camPosRef = useRef(new THREE.Vector3());

  const releaseIgrisArrowNow = useCallback((): boolean => {
    const ig = igrisStateRef.current;
    if (ig.phase !== 'drawing' && ig.phase !== 'aiming') return false;

    const ctrl = controllerRef.current;
    const camYaw = camYawRef.current;
    const camPitch = camPitchRef.current;
    const cosP = Math.cos(camPitch);
    const dir = aimDirVecRef.current.set(
      -Math.sin(camYaw) * cosP,
      -Math.sin(camPitch),
      -Math.cos(camYaw) * cosP
    );
    if (dir.lengthSq() < 1e-5) dir.set(0, 0, -1);
    dir.normalize();

    ctrl.yaw = camYaw + Math.PI;
    vfxRef?.current?.castIgrisWrathArrow(
      ctrl.position,
      dir,
      ig.power,
      ig.charge01,
      ig.searingMult,
      igrisMuzzlePosRef.current
    );

    shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.24 + ig.charge01 * 0.28);
    fovImpulseRef.current = 6.5 + ig.charge01 * 5.0;

    ig.phase = 'releasing';
    ig.elapsed = 0;
    igrisCharge01Ref.current = 0;
    setIgrisBowMode('releasing');
    onIgrisChargeChange?.(false, 0);
    onIgrisArrowFired?.();
    return true;
  }, [vfxRef, onIgrisChargeChange, onIgrisArrowFired]);

  // Expose combat & touch bridges to parent
  useEffect(() => {
    if (combatBridgeRef) {
      combatBridgeRef.current = {
        triggerHitReaction: () => {
          controllerRef.current.triggerHitReaction(hasWeapon, isGrimoireOpen);
        },
        triggerDeath: () => {
          controllerRef.current.triggerDeath();
        },
        reviveAtStartingPlaza: (x = 0, z = 0) => {
          controllerRef.current.reviveAt(x, z);
        },
        isBlocking: () => hasWeapon && controllerRef.current.getIsBlocking(),
        triggerSpellDash: (speed = 20) => {
          controllerRef.current.triggerSpellDash(speed);
        },
        blinkForward: (distance = 13) => {
          controllerRef.current.blinkForward(distance);
        },
        startIgrisCharge: (power, searingMult = 1) => {
          if (isDead || isCinematicLocked(atomicCinRef.current)) return false;
          const ig = igrisStateRef.current;
          if (ig.phase === 'drawing' || ig.phase === 'aiming') return false;
          ig.phase = 'drawing';
          ig.elapsed = 0;
          ig.chargeElapsed = 0;
          ig.charge01 = 0;
          ig.power = power;
          ig.searingMult = searingMult;
          igrisCharge01Ref.current = 0;
          setIgrisBowMode('charging');
          playIgrisChargeAudio();
          onIgrisChargeChange?.(true, 0);
          return true;
        },
        releaseIgrisArrow: () => releaseIgrisArrowNow(),
        isIgrisCharging: () => {
          const p = igrisStateRef.current.phase;
          return p === 'drawing' || p === 'aiming';
        },
      };
    }
    if (touchBridgeRef) {
      touchBridgeRef.current = {
        setMove: (x, y) => {
          if (isCinematicLocked(atomicCinRef.current)) {
            controllerRef.current.setTouchMove(0, 0);
            return;
          }
          controllerRef.current.setTouchMove(x, y);
        },
        setAction: (action, pressed) => {
          if (isCinematicLocked(atomicCinRef.current)) {
            controllerRef.current.setTouchAction(action, false);
            return;
          }
          controllerRef.current.setTouchAction(action, pressed);
        },
        triggerAttack: () => {
          if (isCinematicLocked(atomicCinRef.current)) return;
          if (
            controllerRef.current.triggerAttack(
              hasWeapon,
              isGrimoireOpen,
              findNearestEnemyTarget(),
              isCardCastingLocked || Boolean(activeTravel)
            )
          ) {
            hitEnemiesThisAttackRef.current.clear();
hitPropsThisAttackRef.current.clear();
          }
        },
        triggerDodge: () => {
          if (isCinematicLocked(atomicCinRef.current)) return;
          controllerRef.current.triggerDodge(isFlying, isGrimoireOpen);
        },
        triggerFlashStep: () => {
          if (isDead || isGrimoireOpen || isCinematicLocked(atomicCinRef.current)) return;
          controllerRef.current.triggerFlashStep();
        },
        triggerSignatureArt: () => {
          tryStartFlashAssault();
        },
      };
    }
    return () => {
      if (combatBridgeRef) combatBridgeRef.current = null;
      if (touchBridgeRef) touchBridgeRef.current = null;
    };
  }, [
    combatBridgeRef,
    touchBridgeRef,
    hasWeapon,
    isFlying,
    isDead,
    isGrimoireOpen,
    isCardCastingLocked,
    activeTravel,
    findNearestEnemyTarget,
    tryStartFlashAssault,
  ]);

  // Configure shadows, PBR lighting, normalize height to ~1.82m, and locate RightHand bone
  useEffect(() => {
    const clipNames = generatedClips.map((c) => c.name);
    const missing = getMissingStatesForClips(clipNames);
    console.info('[Character] Loaded model:', modelUrl, '| Clips:', clipNames);
    if (missing.length > 0) {
      console.warn('[Character] Missing clips for states:', missing.join(', '));
    }

    scene.updateMatrixWorld(true);
    let hand: THREE.Object3D | null = null;
    let leftHand: THREE.Object3D | null = null;
    let headBone: THREE.Object3D | null = null;
    const toeBones: THREE.Object3D[] = [];
    const ankleBones: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const isArray = Array.isArray(mesh.material);
        const rawMats: THREE.Material[] = isArray
          ? (mesh.material as THREE.Material[])
          : [mesh.material as THREE.Material];
        const tunedMats = rawMats.map((mat) => {
          if (!mat) return mat;
          const cloned = mat.userData.__shadowPbrTuned ? mat : mat.clone();
          if (!mat.userData.__shadowPbrTuned) {
            // Material.clone() JSON-clones userData and turns THREE.Color snapshots into plain integers
            delete cloned.userData.__shadowSnap;
            cloned.userData.__shadowPbrTuned = true;
            cloned.userData.__origAlpha = {
              transparent: cloned.transparent,
              opacity: cloned.opacity,
              depthWrite: cloned.depthWrite,
            };
          }
          if ((cloned as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = cloned as THREE.MeshStandardMaterial;
            if (isShadowSovereign) {
              // Preserve Cid's authored coat gabardine, champagne gold, and glowing crimson eyes
              std.envMapIntensity = 0.85;
              if (/Crimson_Eyes/i.test(std.name)) {
                std.emissiveIntensity = 2.4;
                std.toneMapped = false;
              }
            } else {
              std.envMapIntensity = 0.45;
              std.roughness = Math.max(std.roughness ?? 0.72, 0.72);
            }
          }
          cloned.needsUpdate = true;
          return cloned;
        });
        mesh.material = isArray ? tunedMats : tunedMats[0];
      }
      if (!hand && /^(J_Bip_R_Hand|mixamorig:?RightHand|RightHand|Hand\.R|Bip001[\s_]+R[\s_]+Hand)(_\d+)?$/i.test(obj.name)) {
        hand = obj;
      }
      if (!leftHand && /^(J_Bip_L_Hand|mixamorig:?LeftHand|LeftHand|Hand\.L|Bip001[\s_]+L[\s_]+Hand)(_\d+)?$/i.test(obj.name)) {
        leftHand = obj;
      }
      if (!headBone && /^(J_Bip_C_Head|mixamorig:?Head|Head|Bip001[\s_]+Head)(_\d+)?$/i.test(obj.name)) {
        headBone = obj;
      }
      if (/^(J_Bip_(L|R)_ToeBase|(Left|Right)ToeBase|Bip001[\s_]+(L|R)[\s_]+Toe0)(_\d+)?$/i.test(obj.name)) {
        toeBones.push(obj);
      } else if (/^(J_Bip_(L|R)_Foot|(Left|Right)Foot|Foot\.(L|R)|Bip001[\s_]+(L|R)[\s_]+Foot)(_\d+)?$/i.test(obj.name)) {
        ankleBones.push(obj);
      }
    });

    const activeFeet = toeBones.length > 0 ? toeBones : ankleBones;
    footBonesRef.current = activeFeet;

    let normScale = 1;
    let minLocalFootY = 0;
    if (activeFeet.length > 0 && headBone) {
      let minY = Infinity;
      for (const f of activeFeet) {
        f.getWorldPosition(footPosRef.current);
        scene.worldToLocal(footPosRef.current);
        if (footPosRef.current.y < minY) minY = footPosRef.current.y;
      }
      const headPos = new THREE.Vector3();
      (headBone as THREE.Object3D).getWorldPosition(headPos);
      scene.worldToLocal(headPos);
      const span = headPos.y - minY;
      if (span > 0.1) {
        normScale = 1.62 / span;
        minLocalFootY = minY;
      }
    } else {
      const box = new THREE.Box3().setFromObject(scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      normScale = size.y > 0.01 ? 1.82 / size.y : 1;
      const rootWorld = new THREE.Vector3();
      scene.getWorldPosition(rootWorld);
      minLocalFootY = box.min.y - rootWorld.y;
    }

    const clearance = toeBones.length > 0 ? 0.025 : 0.06;
    footClearanceRef.current = clearance;
    setModelNormScale(normScale);
    setModelOffsetY(-minLocalFootY * normScale + clearance);

    if (hand) {
      const worldScale = new THREE.Vector3();
      (hand as THREE.Object3D).getWorldScale(worldScale);
      const modelWorldScale = new THREE.Vector3();
      scene.getWorldScale(modelWorldScale);
      const relScale = (worldScale.x || 1) / (modelWorldScale.x || 1);
      setHandInvScale(1 / ((relScale || 1) * normScale));
      setRightHandBone(hand);
      const sockets = findCharacterBoneSockets(scene);
      setBoneSockets(sockets);
      const cidSet = buildCidCostumeAttachments(scene, cidCostumeGltf.scene, sockets);
      setCidCostume((prev) => {
        prev?.dispose();
        return cidSet;
      });

      const classifyFinger = (name: string): FingerKind => {
        if (/Thumb|Finger0/i.test(name)) return 'thumb';
        if (/Index|Finger1/i.test(name)) return 'index';
        if (/Middle|Finger2/i.test(name)) return 'middle';
        if (/Ring|Finger3/i.test(name)) return 'ring';
        return 'little';
      };

      const fingers: FingerBoneEntry[] = [];
      (hand as THREE.Object3D).traverse((child) => {
        if (child === hand) return;
        if (
          /^(J_Bip_R_(Thumb|Index|Middle|Ring|Little)\d+|(mixamorig:)?RightHand(Thumb|Index|Middle|Ring|Pinky)\d+|.*R[\s_]*Finger\d+)$/i.test(
            child.name
          ) &&
          !/_end_/i.test(child.name)
        ) {
          fingers.push({
            bone: child,
            restQuat: child.quaternion.clone(),
            kind: classifyFinger(child.name),
          });
        }
      });
      rightFingersRef.current = fingers;
    }

    if (leftHand) {
      setLeftHandBone(leftHand);
      const classifyFingerL = (name: string): FingerKind => {
        if (/Thumb|Finger0/i.test(name)) return 'thumb';
        if (/Index|Finger1/i.test(name)) return 'index';
        if (/Middle|Finger2/i.test(name)) return 'middle';
        if (/Ring|Finger3/i.test(name)) return 'ring';
        return 'little';
      };
      const fingersL: FingerBoneEntry[] = [];
      (leftHand as THREE.Object3D).traverse((child) => {
        if (child === leftHand) return;
        if (
          /^(J_Bip_L_(Thumb|Index|Middle|Ring|Little)\d+|(mixamorig:)?LeftHand(Thumb|Index|Middle|Ring|Pinky)\d+|.*L[\s_]*Finger\d+)$/i.test(
            child.name
          ) &&
          !/_end_/i.test(child.name)
        ) {
          fingersL.push({
            bone: child,
            restQuat: child.quaternion.clone(),
            kind: classifyFingerL(child.name),
          });
        }
      });
      leftFingersRef.current = fingersL;
    }

    fingerFlickPosesRef.current = computeFingerFlickPoses(scene);
  }, [scene, generatedClips, modelUrl, cidCostumeGltf.scene]);

  useEffect(() => {
    return () => {
      cidCostume?.dispose();
    };
  }, [cidCostume]);

  // Apply 0.25 opacity when Invisibility is active while preserving VRM alpha flags on restore
  useEffect(() => {
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of materials) {
          if (!mat) continue;
          const orig = mat.userData.__origAlpha as
            | { transparent: boolean; opacity: number; depthWrite: boolean }
            | undefined;
          if (isInvisible) {
            mat.transparent = true;
            mat.opacity = 0.25;
            mat.depthWrite = false;
          } else if (orig) {
            mat.transparent = orig.transparent;
            mat.opacity = orig.opacity;
            mat.depthWrite = orig.depthWrite;
          } else {
            mat.transparent = false;
            mat.opacity = 1.0;
            mat.depthWrite = true;
          }
          mat.needsUpdate = true;
        }
      }
    });
  }, [scene, isInvisible]);

  // Bind AnimationMixer 'finished' event and clean up animation actions on unmount
  useEffect(() => {
    const animCtrl = animControllerRef.current;
    animCtrl.bindMixer(mixer, (finishedState) => {
      controllerRef.current.completeOneShotState(finishedState);
    });
    return () => {
      animCtrl.dispose(actions);
    };
  }, [actions, mixer]);

  // Clear held inputs on full blocking modal/death, and release pointer lock on Radial Dial
  useEffect(() => {
    if (isGrimoireOpen || isDead) {
      controllerRef.current.clearInputs();
      isDraggingRef.current = false;
      if (document.pointerLockElement === gl.domElement) {
        document.exitPointerLock?.();
      }
    } else if (isRadialOpen) {
      isDraggingRef.current = false;
      if (document.pointerLockElement === gl.domElement) {
        document.exitPointerLock?.();
      }
    }
  }, [isGrimoireOpen, isRadialOpen, isDead, gl]);

  // Keyboard, mouse, and window focus listeners
  useEffect(() => {
    const dom = gl.domElement;
    const ctrl = controllerRef.current;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isGrimoireOpen || isCinematicLocked(atomicCinRef.current)) return;
      if (isRadialOpen && /^Key[A-FH-Z]$/.test(e.code)) return;
      if (e.code === 'KeyQ' && !e.repeat && !isRadialOpen) {
        ctrl.triggerDodge(isFlying, isGrimoireOpen);
      }
      if (e.code === 'KeyE' && !e.repeat && !isRadialOpen) {
        tryStartFlashAssault();
      }
      if (e.code === 'KeyR' && !e.repeat && !isRadialOpen) {
        if (
          ctrl.triggerHeavyAttack(
            hasWeapon,
            isGrimoireOpen,
            findNearestEnemyTarget(),
            isCardCastingLocked || Boolean(activeTravel)
          )
        ) {
          hitEnemiesThisAttackRef.current.clear();
hitPropsThisAttackRef.current.clear();
        }
      }
      ctrl.setKey(e.code, true);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      ctrl.setKey(e.code, false);
    };
    const handleWindowBlur = () => {
      ctrl.clearInputs();
      isDraggingRef.current = false;
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        ctrl.clearInputs();
        isDraggingRef.current = false;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (isGrimoireOpen || isRadialOpen || isCinematicLocked(atomicCinRef.current)) return;
      const locked = document.pointerLockElement === dom;
      if (locked || isDraggingRef.current) {
        camYawRef.current -= e.movementX * 0.0032;
        camPitchRef.current = Math.max(
          -0.55,
          Math.min(0.95, camPitchRef.current + e.movementY * 0.0028)
        );
        if (isDraggingRef.current) {
          rightDragDistRef.current += Math.abs(e.movementX) + Math.abs(e.movementY);
        }
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (isGrimoireOpen || isRadialOpen || isCinematicLocked(atomicCinRef.current)) return;
      if (
        e.button === 0 &&
        document.pointerLockElement !== dom &&
        bookHoveredRef.current &&
        grimoireStateRef.current.mode === 'floating'
      ) {
        bookHoveredRef.current = false;
        onInteractGrimoire?.();
        return;
      }
      if (e.button === 0) {
        if (document.pointerLockElement !== dom) {
          dom.requestPointerLock?.();
          isDraggingRef.current = true;
        }
        const igPhase = igrisStateRef.current.phase;
        if (igPhase === 'drawing' || igPhase === 'aiming') {
          releaseIgrisArrowNow();
          return;
        }
        if (
          ctrl.triggerAttack(
            hasWeapon,
            isGrimoireOpen,
            findNearestEnemyTarget(),
            isCardCastingLocked || Boolean(activeTravel)
          )
        ) {
          hitEnemiesThisAttackRef.current.clear();
hitPropsThisAttackRef.current.clear();
        }
      } else if (e.button === 2) {
        isDraggingRef.current = true;
        rightDownTimeRef.current = performance.now();
        rightDragDistRef.current = 0;
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      if (
        e.button === 2 &&
        !isGrimoireOpen &&
        !isRadialOpen &&
        !isCinematicLocked(atomicCinRef.current) &&
        performance.now() - rightDownTimeRef.current < 190 &&
        rightDragDistRef.current < 10
      ) {
        // Quick Right-Click tap branches into Heavy Cyclone / Leap Finisher (hold RMB to orbit camera)
        if (
          ctrl.triggerHeavyAttack(
            hasWeapon,
            isGrimoireOpen,
            findNearestEnemyTarget(),
            isCardCastingLocked || Boolean(activeTravel)
          )
        ) {
          hitEnemiesThisAttackRef.current.clear();
hitPropsThisAttackRef.current.clear();
        } else {
          tryStartFlashAssault();
        }
      }
      isDraggingRef.current = false;
    };

    const handlePointerLock = () => {
      onPointerLockChange(document.pointerLockElement === dom);
    };

    // Touch-drag camera orbit on the 3D canvas (supports multi-touch alongside joystick)
    let activeTouchId: number | null = null;
    let lastTouchX = 0;
    let lastTouchY = 0;

    const handleTouchStart = (e: TouchEvent) => {
      if (isGrimoireOpen || activeTouchId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      activeTouchId = t.identifier;
      lastTouchX = t.clientX;
      lastTouchY = t.clientY;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (isGrimoireOpen || activeTouchId === null || isCinematicLocked(atomicCinRef.current)) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === activeTouchId) {
          const dx = t.clientX - lastTouchX;
          const dy = t.clientY - lastTouchY;
          lastTouchX = t.clientX;
          lastTouchY = t.clientY;
          camYawRef.current -= dx * 0.0055;
          camPitchRef.current = Math.max(
            -0.55,
            Math.min(0.95, camPitchRef.current + dy * 0.0045)
          );
          break;
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeTouchId) {
          activeTouchId = null;
          break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    dom.addEventListener('mousedown', handleMouseDown);
    dom.addEventListener('touchstart', handleTouchStart, { passive: true });
    dom.addEventListener('touchmove', handleTouchMove, { passive: true });
    dom.addEventListener('touchend', handleTouchEnd, { passive: true });
    dom.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    document.addEventListener('pointerlockchange', handlePointerLock);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      dom.removeEventListener('mousedown', handleMouseDown);
      dom.removeEventListener('touchstart', handleTouchStart);
      dom.removeEventListener('touchmove', handleTouchMove);
      dom.removeEventListener('touchend', handleTouchEnd);
      dom.removeEventListener('touchcancel', handleTouchEnd);
      document.removeEventListener('pointerlockchange', handlePointerLock);
    };
  }, [
    gl,
    hasWeapon,
    isFlying,
    isGrimoireOpen,
    isRadialOpen,
    isCardCastingLocked,
    activeTravel,
    onPointerLockChange,
    onInteractGrimoire,
    grimoireStateRef,
    findNearestEnemyTarget,
    tryStartFlashAssault,
  ]);

  const weaponElement = useMemo(() => {
    if (!hasWeapon) return null;
    const isVrmHand = rightHandBone ? /^J_Bip_R_Hand/i.test(rightHandBone.name) : false;
    const isBipedHand = rightHandBone ? /Bip001/i.test(rightHandBone.name) : false;
    const pos: [number, number, number] = isVrmHand
      ? [0.065 * handInvScale, -0.022 * handInvScale, -0.015 * handInvScale]
      : isBipedHand
        ? [0.004 * handInvScale, 0.068 * handInvScale, -0.022 * handInvScale]
        : [0, 0.08 * handInvScale, 0.04 * handInvScale];
    const rot: [number, number, number] = isVrmHand
      ? [-Math.PI / 2, 0, -0.15]
      : isBipedHand
        ? [0, 0, Math.PI / 2 + 0.16]
        : [Math.PI / 2, 0, 0];

    const emissiveColor = isAtomicTransforming
      ? '#c084fc'
      : isShadowSovereign
        ? '#8b5cf6'
        : '#38bdf8';
    const emissiveIntensity = isAtomicTransforming ? 2.15 : isShadowSovereign ? 1.25 : 0.65;

    return (
      <SummonedWeaponMesh
        ref={weaponGroupRef}
        weaponType={weaponType}
        scale={handInvScale}
        position={pos}
        rotation={rot}
        emissiveColor={emissiveColor}
        emissiveIntensity={emissiveIntensity}
      />
    );
  }, [hasWeapon, weaponType, handInvScale, rightHandBone, isAtomicTransforming, isShadowSovereign]);

  useFrame(({ clock }, delta) => {
    const rawDt = Math.min(delta, 0.05);
    const queuedHitStop = consumeMangaHitStop();
    if (queuedHitStop > 0) {
      hitStopTimerRef.current = Math.max(hitStopTimerRef.current, queuedHitStop);
    }
    let dt = rawDt;
    if (hitStopTimerRef.current > 0) {
      hitStopTimerRef.current = Math.max(0, hitStopTimerRef.current - rawDt);
      dt = rawDt * 0.05;
    }
    const ctrl = controllerRef.current;

    const travelIdx = activeTravel
      ? activeTravel.participantPlayerIds.indexOf(localPlayerId)
      : -1;
    const isTravellingNow = Boolean(activeTravel && travelIdx >= 0);

    if (isTravellingNow && activeTravel) {
      const elapsed = performance.now() - (activeTravel.localStartPerfMs ?? performance.now());
      const sample = evaluateTravelCurve(
        activeTravel,
        elapsed,
        travelIdx,
        activeTravel.participantPlayerIds.length
      );
      const prevYaw = ctrl.yaw;
      ctrl.position.set(sample.x, sample.y, sample.z);
      ctrl.velocity.set(0, 0, 0);
      ctrl.yaw = sample.yaw;
      ctrl.clearInputs();
      playerPosRef.current.copy(ctrl.position);
      if (playerYawRef) playerYawRef.current = ctrl.yaw;
      if (groupRef.current) {
        groupRef.current.position.copy(ctrl.position);
        groupRef.current.rotation.y = ctrl.yaw;
      }
      // Always keep the actual Hunter visible inside the translucent light-coat aura
      if (modelRef.current) {
        modelRef.current.visible = true;
      }

      // Continuous heroic sky-flight animation & forward torso tilt/banking
      const flightClipState =
        sample.phase === 'Preparing' ||
        sample.phase === 'Launching' ||
        sample.phase === 'Transforming'
          ? 'FlightAscend'
          : sample.phase === 'Flying'
            ? 'FlightForward'
            : sample.phase === 'Descending'
              ? 'FlightDescend'
              : 'Land';
      animControllerRef.current.update(flightClipState, 0, actions);
      mixer.update(rawDt);

      if (tiltGroupRef.current) {
        let targetPitchTilt = 0;
        let targetBankTilt = 0;
        if (sample.phase === 'Launching' || sample.phase === 'Preparing') {
          targetPitchTilt = 0.22;
        } else if (sample.phase === 'Transforming') {
          targetPitchTilt = THREE.MathUtils.lerp(0.22, 0.72, sample.phaseProgress);
        } else if (sample.phase === 'Flying') {
          targetPitchTilt = THREE.MathUtils.clamp(0.88 - sample.pitch * 0.65, 0.45, 1.15);
          const dyaw = Math.atan2(Math.sin(sample.yaw - prevYaw), Math.cos(sample.yaw - prevYaw));
          targetBankTilt = THREE.MathUtils.clamp(-dyaw * 14, -0.45, 0.45);
        } else if (sample.phase === 'Descending') {
          targetPitchTilt = THREE.MathUtils.lerp(0.75, 0.14, sample.phaseProgress);
        }
        const tiltLerp = 1 - Math.exp(-8.5 * rawDt);
        tiltGroupRef.current.rotation.x = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.x,
          targetPitchTilt,
          tiltLerp
        );
        tiltGroupRef.current.rotation.z = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.z,
          targetBankTilt,
          tiltLerp
        );
      }

      if (
        sample.isTransformedRay &&
        sample.phase === 'Transforming' &&
        lastTravelIgniteIdRef.current !== activeTravel.eventId
      ) {
        lastTravelIgniteIdRef.current = activeTravel.eventId;
        shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.20);
      }

      if (sample.phase === 'Arriving' && lastTravelArrivalIdRef.current !== activeTravel.eventId) {
        lastTravelArrivalIdRef.current = activeTravel.eventId;
        shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.24);
        vfxRef?.current?.spawnShockwave(ctrl.position, '#fbbf24', 6.8);
        vfxRef?.current?.spawnHitImpact(ctrl.position, 0, 1, '#fef08a', true);
      }

      // 4-Act Hero-Focused Sky-Flight Chase Camera
      const rightX = Math.cos(sample.yaw);
      const rightZ = -Math.sin(sample.yaw);
      let flyDist = 6.2;
      let camHeight = 1.65;
      let latShift = 1.7;
      let targetFov = 74;
      let lookY = ctrl.position.y + 1.05;

      if (sample.phase === 'Preparing' || sample.phase === 'Launching' || sample.phase === 'Transforming') {
        // Act 1: Low hero orbital sweep admiring light-coat ignition
        const orbit = elapsed * 0.0014;
        flyDist = 4.6;
        camHeight = 0.25;
        latShift = Math.sin(orbit) * 1.8;
        lookY = ctrl.position.y + 1.25;
        targetFov = sample.phase === 'Transforming' ? 74 : 66;
      } else if (sample.phase === 'Flying') {
        // Act 2: Close hero-chase framing seeing the light-coated Hunter + sparkling stream + continent
        flyDist = 6.2;
        camHeight = 1.65;
        latShift = 1.7;
        lookY = ctrl.position.y + 0.9;
        targetFov = 76;
      } else if (sample.phase === 'Descending') {
        // Act 3: Swooping descent onto landmark town
        flyDist = THREE.MathUtils.lerp(6.2, 4.8, sample.phaseProgress);
        camHeight = THREE.MathUtils.lerp(1.65, 1.35, sample.phaseProgress);
        latShift = THREE.MathUtils.lerp(1.7, 0.4, sample.phaseProgress);
        lookY = ctrl.position.y + 1.1;
        targetFov = THREE.MathUtils.lerp(76, 64, sample.phaseProgress);
      } else {
        // Act 4: Crisp landing shockwave framing
        flyDist = 5.0;
        camHeight = 1.45;
        latShift = 0.35;
        targetFov = 62;
      }

      travelCamDesiredRef.current.set(
        ctrl.position.x - Math.sin(sample.yaw) * flyDist + rightX * latShift,
        ctrl.position.y + camHeight,
        ctrl.position.z - Math.cos(sample.yaw) * flyDist + rightZ * latShift
      );
      const safeGroundCam =
        worldPhysics.getGroundHeight(
          travelCamDesiredRef.current.x,
          travelCamDesiredRef.current.z
        ) + 0.7;
      if (travelCamDesiredRef.current.y < safeGroundCam) {
        travelCamDesiredRef.current.y = safeGroundCam;
      }
      camera.position.lerp(travelCamDesiredRef.current, 1 - Math.exp(-7.5 * rawDt));
      if (shakeIntensityRef.current > 0.002) {
        const s = shakeIntensityRef.current;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s * 0.8;
        camera.position.z += (Math.random() - 0.5) * s;
        shakeIntensityRef.current *= Math.exp(-12 * rawDt);
      }
      travelLookRef.current.set(ctrl.position.x, lookY, ctrl.position.z);
      camera.lookAt(travelLookRef.current);
      if (camera instanceof THREE.PerspectiveCamera) {
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-6 * rawDt));
          camera.updateProjectionMatrix();
        }
      }
      return;
    }

    if (modelRef.current && !modelRef.current.visible) {
      modelRef.current.visible = true;
    }

    const ig = igrisStateRef.current;
    const isIgrisAiming = ig.phase === 'drawing' || ig.phase === 'aiming';
    if (isIgrisAiming) {
      ig.elapsed += rawDt;
      ig.chargeElapsed += rawDt;
      ig.charge01 = Math.min(1, ig.chargeElapsed / 2.2);
      igrisCharge01Ref.current = ig.charge01;
      if (ig.phase === 'drawing' && ig.elapsed >= 0.54) {
        ig.phase = 'aiming';
        ig.elapsed = 0;
      }
      lastIgrisUiReportRef.current += rawDt;
      if (lastIgrisUiReportRef.current >= 0.05) {
        lastIgrisUiReportRef.current = 0;
        onIgrisChargeChange?.(true, ig.charge01);
      }
      if (ig.chargeElapsed >= 5.2) {
        releaseIgrisArrowNow();
      }
    } else if (ig.phase === 'releasing') {
      ig.elapsed += rawDt;
      if (ig.elapsed >= 0.70) {
        ig.phase = 'idle';
        ig.elapsed = 0;
        setIgrisBowMode('idle');
      }
    }

    const cinLockedBeforeStep = isCinematicLocked(atomicCinRef.current);
    const nuclearReaction = !cinLockedBeforeStep
      ? samplePlayerNuclearReaction(ctrl.position)
      : null;
    if (nuclearReaction) {
      if (nuclearReaction.triggeredSeismicAudio) {
        playIgrisSeismicRumbleSound();
        vfxRef?.current?.spawnGroundDust(ctrl.position, 0, 1, 6);
      }
      if (nuclearReaction.triggeredShockAudio) {
        playIgrisShockwaveHitSound();
        vfxRef?.current?.spawnGroundDust(ctrl.position, 1, 0, 8);
      }
      if (nuclearReaction.seismicJolt > 0.01) {
        shakeIntensityRef.current = Math.max(
          shakeIntensityRef.current,
          nuclearReaction.seismicJolt * 0.45
        );
      }
      if (nuclearReaction.shockSlam > 0.01) {
        shakeIntensityRef.current = Math.max(
          shakeIntensityRef.current,
          nuclearReaction.shockSlam * 0.78
        );
      }
      if (nuclearReaction.fovPunch > 0.05) {
        fovImpulseRef.current = Math.max(fovImpulseRef.current, nuclearReaction.fovPunch);
      }
      if (
        nuclearReaction.impulseVx !== 0 ||
        nuclearReaction.impulseVy !== 0 ||
        nuclearReaction.impulseVz !== 0
      ) {
        ctrl.applyExternalImpulse(
          nuclearReaction.impulseVx,
          nuclearReaction.impulseVy,
          nuclearReaction.impulseVz
        );
      }
    }

    prevPlayerPosForArcherRef.current.copy(ctrl.position);
    const effectiveMoveMult = isIgrisAiming ? moveSpeedMultiplier * 0.42 : moveSpeedMultiplier;
    const step = ctrl.update(
      dt,
      camYawRef.current,
      camPitchRef.current,
      isFlying,
      hasWeapon && !isIgrisAiming && ig.phase !== 'releasing',
      isGrimoireOpen || cinLockedBeforeStep,
      flightSpeedMultiplier,
      effectiveMoveMult,
      cinLockedBeforeStep
    );

    if (isIgrisAiming) {
      ctrl.yaw = camYawRef.current + Math.PI;
    }

    // Sync shared player position ref for Enemies & World
    playerPosRef.current.copy(ctrl.position);
    internalYawRef.current = ctrl.yaw;
    if (playerYawRef) playerYawRef.current = ctrl.yaw;

    // Real-world kinetic landing impulse & fall damage feedback
    if (step.fallImpactSpeed > 6.5) {
      const impactShake = Math.min(0.28, (step.fallImpactSpeed - 6.0) * 0.028);
      shakeIntensityRef.current = Math.max(shakeIntensityRef.current, impactShake);
      if (step.fallImpactSpeed > 10.5) {
        vfxRef?.current?.spawnShockwave(ctrl.position, '#cbd5e1', 2.4);
      }
    }
    if (step.fallDamage > 0) {
      onFallDamage?.(step.fallDamage);
      onDamageNumber?.({
        x: 50,
        y: 44,
        amount: step.fallDamage,
        isFinisher: step.fallDamage >= 30,
        comboStep: 0,
      });
    }

    if (onLocalStateBroadcast) {
      onLocalStateBroadcast({
        x: ctrl.position.x,
        y: ctrl.position.y,
        z: ctrl.position.z,
        yaw: ctrl.yaw,
        locomotionState: step.state,
        horizSpeed: step.horizSpeed,
        isFlying,
        hasWeapon,
        isInvisible,
        comboStep: step.comboStep,
      });
    }

    // Update character root transform
    if (groupRef.current) {
      groupRef.current.position.copy(ctrl.position);
      groupRef.current.rotation.y = ctrl.yaw;
    }

    // Update animation state machine & speed-matched AnimationMixer blending
    const activeAtomicPhase = atomicCinRef.current?.phase;
    let archerAnimState: typeof step.state | null = null;
    if (ig.phase === 'drawing') {
      archerAnimState = 'ArcherDraw';
    } else if (ig.phase === 'aiming') {
      if (step.horizSpeed > 0.35) {
        const moveDx = ctrl.position.x - prevPlayerPosForArcherRef.current.x;
        const moveDz = ctrl.position.z - prevPlayerPosForArcherRef.current.z;
        const fwdX = Math.sin(ctrl.yaw);
        const fwdZ = Math.cos(ctrl.yaw);
        const rgtX = Math.cos(ctrl.yaw);
        const rgtZ = -Math.sin(ctrl.yaw);
        const fwdDot = moveDx * fwdX + moveDz * fwdZ;
        const rgtDot = moveDx * rgtX + moveDz * rgtZ;
        if (Math.abs(fwdDot) >= Math.abs(rgtDot)) {
          archerAnimState = fwdDot >= 0 ? 'ArcherWalkForward' : 'ArcherWalkBack';
        } else {
          archerAnimState = rgtDot >= 0 ? 'ArcherWalkRight' : 'ArcherWalkLeft';
        }
      } else {
        archerAnimState = 'ArcherAim';
      }
    } else if (ig.phase === 'releasing') {
      archerAnimState = 'ArcherRelease';
    }

    const animState =
      activeAtomicPhase === 'transformation' || activeAtomicPhase === 'charging'
        ? isFlying
          ? 'AtomicAirSign'
          : 'AtomicSign'
        : activeAtomicPhase === 'detonation'
          ? isFlying
            ? 'AtomicAirRelease'
            : 'AtomicRelease'
          : archerAnimState ?? step.state;
    // Keep coat meshes at exact 1:1 skeleton-bound scale so SkinnedMesh geometry stays cleanly anchored
    if (cidCostume?.coatMeshes.length) {
      for (const cm of cidCostume.coatMeshes) {
        if (cm.scale.x !== 1 || cm.scale.y !== 1 || cm.scale.z !== 1) {
          cm.scale.set(1, 1, 1);
        }
      }
    }
    const attackAnimDuration =
      step.comboStep > 0 && step.flashStage === 0
        ? COMBO_SPECS[step.comboStep as ActiveComboStep].duration
        : undefined;
    animControllerRef.current.update(
      animState,
      step.horizSpeed,
      actions,
      attackAnimDuration,
      step.attackId
    );
    mixer.update(dt);

    // Advance Living Grimoire state machine & evaluate stylish finger-flick summon pose
    const prevGrimMode = grimoireStateRef.current.mode;
    const grimStep = stepGrimoireCompanionState(grimoireStateRef.current, rawDt);
    grimoireStateRef.current = grimStep.state;
    if (grimStep.justSnapped) {
      playGrimoireFlickSound();
    }
    if (grimStep.state.mode !== prevGrimMode) {
      onGrimoireModeChange?.(grimStep.state.mode);
    }

    const activeGrim = grimoireStateRef.current;
    const flickSample =
      activeGrim.mode === 'summoning' && step.comboStep === 0 && step.flashStage === 0
        ? sampleFingerFlickAnimation(activeGrim.elapsed)
        : null;

    if (flickSample && flickSample.armBlend > 0.005) {
      const sidePoses = fingerFlickPosesRef.current?.[activeGrim.flickHand];
      if (sidePoses) {
        const snapT = THREE.MathUtils.clamp(flickSample.flickSnap, 0, 1);
        const w = flickSample.armBlend;

        if (sidePoses.chestBone && sidePoses.chestGlanceQuat && flickSample.upperBodyGlance > 0.005) {
          sidePoses.chestBone.quaternion.slerp(
            sidePoses.chestGlanceQuat,
            flickSample.upperBodyGlance
          );
        }
        if (sidePoses.headBone && sidePoses.headGlanceQuat && flickSample.upperBodyGlance > 0.005) {
          sidePoses.headBone.quaternion.slerp(
            sidePoses.headGlanceQuat,
            flickSample.upperBodyGlance
          );
        }
        if (
          sidePoses.shoulderBone &&
          sidePoses.primed.shoulderQuat &&
          sidePoses.flicked.shoulderQuat
        ) {
          flickQuatScratchA.current
            .copy(sidePoses.primed.shoulderQuat)
            .slerp(sidePoses.flicked.shoulderQuat, snapT);
          sidePoses.shoulderBone.quaternion.slerp(flickQuatScratchA.current, w);
        }

        flickQuatScratchA.current
          .copy(sidePoses.primed.upperQuat)
          .slerp(sidePoses.flicked.upperQuat, snapT);
        sidePoses.upperArmBone.quaternion.slerp(flickQuatScratchA.current, w);

        flickQuatScratchA.current
          .copy(sidePoses.primed.lowerQuat)
          .slerp(sidePoses.flicked.lowerQuat, snapT);
        sidePoses.lowerArmBone.quaternion.slerp(flickQuatScratchA.current, w);

        flickQuatScratchB.current
          .copy(sidePoses.primed.handQuat)
          .slerp(sidePoses.flicked.handQuat, snapT);
        sidePoses.handBone.quaternion.slerp(flickQuatScratchB.current, w);
      }
    }

    // Individual 5-finger articulation:
    // - During Grimoire summon: coiled thumb+middle pinch snapping cleanly into extended index+middle flick!
    // - Otherwise: relaxed natural curve when empty-handed, firm sword grip when weapon is drawn.
    const applyHandFingers = (
      entries: FingerBoneEntry[],
      side: 'R' | 'L',
      pose: 'open' | 'grip' | 'bowstring'
    ) => {
      if (entries.length === 0) return;
      // Right-hand VRM fingers flex inward with negative Z; left-hand fingers flex inward with positive Z
      const cSign = side === 'R' ? -1 : 1;
      const isFlickingHand =
        Boolean(flickSample && flickSample.armBlend > 0.01) && activeGrim.flickHand === side;
      const fw = isFlickingHand && flickSample ? flickSample.armBlend : 0;

      const baseCurl = pose === 'bowstring' ? 0.88 : pose === 'grip' ? 0.78 : 0.34;
      const baseThumbRx = pose === 'bowstring' ? -0.28 : pose === 'grip' ? -0.42 : -0.18;
      const baseThumbRz = pose === 'bowstring' ? 0.16 : pose === 'grip' ? 0.24 : 0.12;

      for (const f of entries) {
        f.bone.quaternion.copy(f.restQuat);
        if (f.kind === 'thumb') {
          if (fw > 0 && flickSample) {
            const pinch = flickSample.thumbPinch;
            const flickRx = pinch * -0.52 + (1 - pinch) * -0.10;
            const flickRy = (pinch * 0.54 + (1 - pinch) * -0.22) * -cSign;
            const flickRz = pinch * 0.38 + (1 - pinch) * 0.04;
            f.bone.rotateX(THREE.MathUtils.lerp(baseThumbRx, flickRx, fw));
            f.bone.rotateY(THREE.MathUtils.lerp(0, flickRy, fw));
            f.bone.rotateZ(cSign * THREE.MathUtils.lerp(baseThumbRz, flickRz, fw));
          } else {
            f.bone.rotateX(baseThumbRx);
            f.bone.rotateZ(cSign * baseThumbRz);
          }
        } else {
          let targetCurl =
            pose === 'bowstring' && f.kind === 'little' ? 0.52 : baseCurl;
          if (fw > 0 && flickSample) {
            const flickCurl =
              f.kind === 'index'
                ? flickSample.indexCurl
                : f.kind === 'middle'
                  ? flickSample.middleCurl
                  : f.kind === 'ring'
                    ? flickSample.ringCurl
                    : flickSample.littleCurl;
            targetCurl = THREE.MathUtils.lerp(targetCurl, flickCurl, fw);
          }
          f.bone.rotateZ(cSign * targetCurl);
        }
      }
    };

    const isTwoHandSlash =
      hasWeapon && (animState === 'Attack1' || animState === 'Attack');
    const rightFingerPose: 'open' | 'grip' | 'bowstring' = isIgrisAiming
      ? 'open'
      : ig.phase === 'releasing'
        ? 'open'
        : hasWeapon
          ? 'grip'
          : 'open';
    const leftFingerPose: 'open' | 'grip' | 'bowstring' = isIgrisAiming
      ? 'open'
      : isTwoHandSlash
        ? 'grip'
        : 'open';
    applyHandFingers(rightFingersRef.current, 'R', rightFingerPose);
    applyHandFingers(leftFingersRef.current, 'L', leftFingerPose);

    // Keep feet grounded on terrain/platforms during grounded animation states
    if (modelRef.current && groupRef.current && step.grounded && step.state !== 'Death') {
      const feet = footBonesRef.current;
      if (feet.length > 0) {
        modelRef.current.updateMatrixWorld(true);
        let minFootY = Infinity;
        for (const bone of feet) {
          bone.getWorldPosition(footPosRef.current);
          groupRef.current.worldToLocal(footPosRef.current);
          if (footPosRef.current.y < minFootY) minFootY = footPosRef.current.y;
        }
        if (minFootY < Infinity) {
          const preserveVerticalHipPose =
            step.state === 'Sprint' ||
            step.state === 'Jog' ||
            step.state === 'CombatIdle' ||
            step.state === 'Attack' ||
            step.state === 'Attack1' ||
            step.state === 'Block';
          if (preserveVerticalHipPose) {
            if (minFootY < footClearanceRef.current) {
              modelRef.current.position.y += footClearanceRef.current - minFootY;
            } else {
              modelRef.current.position.y = THREE.MathUtils.lerp(
                modelRef.current.position.y,
                modelOffsetY,
                1 - Math.exp(-10 * dt)
              );
            }
          } else {
            modelRef.current.position.y += footClearanceRef.current - minFootY;
          }
        }
      }
    } else if (modelRef.current && (!step.grounded || step.state === 'Death')) {
      modelRef.current.position.y = THREE.MathUtils.lerp(
        modelRef.current.position.y,
        modelOffsetY,
        1 - Math.exp(-12 * dt)
      );
    }

    // Subtle posture layer for flight tilt, dash lean, landing squash, and hit stagger
    // (All 4 sword cuts are driven 100% by the skeletal hierarchy for grounded swordsmanship)
    if (step.state === 'Dodge' && prevStateRef.current !== 'Dodge') {
      vfxRef?.current?.spawnShockwave(ctrl.position, '#7dd3fc', 2.6);
    }
    if (step.isFlashStepping && !prevFlashStepRef.current) {
      playFlashAssaultSound(1);
      vfxRef?.current?.spawnShockwave(
        ctrl.position,
        isShadowSovereign ? '#c084fc' : '#38bdf8',
        isFlying ? 4.2 : 3.2
      );
      if (step.grounded) {
        vfxRef?.current?.spawnGroundDust(ctrl.position, -Math.sin(ctrl.yaw), -Math.cos(ctrl.yaw), 4);
      }
      fovImpulseRef.current = Math.max(fovImpulseRef.current, 4.5);
    }
    prevFlashStepRef.current = step.isFlashStepping;
    prevStateRef.current = step.state;

    // ── SINGLE AUTHORITATIVE ATOMIC CINEMATIC STATE MACHINE ───────────────────
    const cin = atomicCinRef.current;
    const isActiveCinematic = cin !== null && cin.phase !== 'idle';
    let transformProgress = 0;

    if (isActiveCinematic && cin) {
      const { enteredPhases } = tickAtomicCin(cin, rawDt);
      if (cin.phase === 'transformation') {
        transformProgress = phaseProgress(cin);
      }

      // Preserve normal non-blinding exposure
      if (gl.toneMappingExposure !== 1.0) {
        gl.toneMappingExposure = 1.0;
      }

      // Fire exact one-shot phase entry hooks (handles multiple crossed phases cleanly)
      for (const entered of enteredPhases) {
        if (entered === 'charging') {
          playAtomicChargeAudio();
          vfxRef?.current?.castAtomicCharge(ctrl.position, DUR_CHARGING);
        } else if (entered === 'detonation') {
          vfxRef?.current?.detonateAtomicBoom(ctrl.position, cin.power, cin.searingMult);
          hitStopTimerRef.current = 0.14;
          shakeIntensityRef.current = 0.34;
          fovImpulseRef.current = 9;
        } else if (entered === 'domain') {
          const exitCam = cinematicCamera({ ...cin, phase: 'detonation', phaseElapsed: 2.0 });
          camYawRef.current = exitCam.orbitYaw;
          camPitchRef.current = 0.16;
          gl.toneMappingExposure = 1.0;
        } else if (entered === 'reverting') {
          playAtomicRevertSound();
          vfxRef?.current?.startAtomicRevert(DUR_REVERTING);
        } else if (entered === 'idle') {
          atomicCinRef.current = null;
          gl.toneMappingExposure = 1.0;
        }
      }

      if (cin.phase === 'domain') {
        cin.domainPulseAccum += rawDt;
        if (cin.domainPulseAccum >= 4.5) {
          cin.domainPulseAccum -= 4.5;
          playAtomicDomainPulse();
        }
      }

      // Report throttled UI snapshot (immediate on phase/subPhase transition)
      const nowPhase = atomicCinRef.current?.phase ?? 'idle';
      lastAtomicUiReportRef.current += rawDt;
      if (nowPhase !== lastReportedPhaseRef.current || lastAtomicUiReportRef.current >= 0.08) {
        lastAtomicUiReportRef.current = 0;
        lastReportedPhaseRef.current = nowPhase;
        onAtomicStateChange?.(buildAtomicUiSnapshot(atomicCinRef.current));
      }
    } else if (gl.toneMappingExposure !== 1.0) {
      gl.toneMappingExposure = 1.0;
    }

    if (tiltGroupRef.current) {
      let targetTiltX = step.flightTiltX;
      let targetTwistY = 0;
      const targetRollZ = step.flightRollZ;
      let targetHoverY = 0;

      if (
        isActiveCinematic &&
        cin &&
        (cin.phase === 'transformation' || cin.phase === 'charging' || cin.phase === 'detonation')
      ) {
        // Hold heroic upright pose (pure camera orbit — never rotating player model!)
        const postureLerp = 1 - Math.exp(-8 * rawDt);
        tiltGroupRef.current.rotation.x = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.x,
          cin.phase === 'detonation' ? -0.06 : 0.02,
          postureLerp
        );
        tiltGroupRef.current.rotation.y = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.y,
          0,
          postureLerp
        );
        tiltGroupRef.current.rotation.z = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.z,
          0,
          postureLerp
        );
        if (cin.phase === 'transformation') {
          // Subtle grounded anticipation stance (feet firmly planted through leg/waist phases)
          targetHoverY =
            transformProgress < 0.72
              ? 0
              : Math.sin(((transformProgress - 0.72) / 0.28) * Math.PI) * 0.1;
        } else if (cin.phase === 'charging') {
          targetHoverY = 0.14 + Math.sin(clock.getElapsedTime() * 3.0) * 0.04;
        } else {
          targetHoverY = 0.24 * (1 - phaseProgress(cin));
        }
        tiltGroupRef.current.position.y = THREE.MathUtils.lerp(
          tiltGroupRef.current.position.y,
          targetHoverY,
          1 - Math.exp(-9 * rawDt)
        );
      } else {
        if (step.state === 'HitReaction') {
          targetTiltX = -0.28 * Math.sin(step.hitReactionProgress * Math.PI);
        } else if (step.state === 'Land') {
          targetTiltX = 0.14;
        } else if (step.state === 'Dodge') {
          targetTiltX = 0.22;
        } else if (step.state === 'Sprint') {
          targetTiltX = 0.05;
        }

        // Normalize multi-turn transform rotation back cleanly toward 0
        if (Math.abs(tiltGroupRef.current.rotation.y) > Math.PI * 2) {
          tiltGroupRef.current.rotation.y = tiltGroupRef.current.rotation.y % (Math.PI * 2);
        }

        const postureLerp = 1 - Math.exp(-14 * dt);
        tiltGroupRef.current.rotation.x = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.x,
          targetTiltX,
          postureLerp
        );
        tiltGroupRef.current.rotation.y = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.y,
          targetTwistY,
          postureLerp
        );
        tiltGroupRef.current.rotation.z = THREE.MathUtils.lerp(
          tiltGroupRef.current.rotation.z,
          targetRollZ,
          postureLerp
        );
        tiltGroupRef.current.position.y = THREE.MathUtils.lerp(
          tiltGroupRef.current.position.y,
          0,
          postureLerp
        );
      }
    }

    // Reset hit set & swept blade history whenever a new attack swing begins
    if (step.attackId !== lastAttackIdRef.current) {
      lastAttackIdRef.current = step.attackId;
      hitEnemiesThisAttackRef.current.clear();
hitPropsThisAttackRef.current.clear();
      finisherShockwaveFiredRef.current = false;
      swingWhooshFiredRef.current = false;
      hasPrevBladeRef.current = false;
      slashRibbon.reset();
    }

    if (weaponGroupRef.current) {
      const isVrmHand = rightHandBone ? /^J_Bip_R_Hand/i.test(rightHandBone.name) : false;
      const isBipedHand = rightHandBone ? /Bip001/i.test(rightHandBone.name) : false;
      if (isVrmHand) {
        weaponGroupRef.current.rotation.set(-Math.PI / 2, 0, -0.15);
      } else if (isBipedHand) {
        weaponGroupRef.current.rotation.set(0, 0, Math.PI / 2 + 0.16);
      } else {
        weaponGroupRef.current.rotation.set(Math.PI / 2, 0, 0);
      }
    }

    // Flash Assault stage transitions: trigger stage audio, VFX crescents/cones/dust, and FOV punch
    if (step.flashStage !== prevFlashStageRef.current) {
      prevFlashStageRef.current = step.flashStage;
      if (step.flashStage > 0) {
        const fs = step.flashStage as ActiveFlashStage;
        const fSpec = FLASH_ASSAULT_STAGES[fs];
        const fColor = isShadowSovereign ? '#a855f7' : '#38bdf8';
        playFlashAssaultSound(fs);
        fovImpulseRef.current = fSpec.fovImpulse;
        const fwdX = Math.sin(ctrl.yaw);
        const fwdZ = Math.cos(ctrl.yaw);

        if (fs === 1) {
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 5);
          vfxRef?.current?.spawnShockwave(ctrl.position, fColor, 2.8);
          vfxRef?.current?.spawnSlashSpark(ctrl.position, -fwdX * 3, 1.2, -fwdZ * 3, fColor);
        } else if (fs === 2) {
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 0.08, fColor, 1.65);
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, -0.14, '#ffffff', 1.4);
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 3);
        } else if (fs === 3) {
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 0.62, isShadowSovereign ? '#c084fc' : '#67e8f9', 1.75);
          vfxRef?.current?.spawnSlashSpark(ctrl.position, fwdX * 2, 2.4, fwdZ * 2, '#fef08a');
        } else {
          vfxRef?.current?.spawnFlashThrustBeam(ctrl.position, ctrl.yaw, fColor);
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 6);
          shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.22);
        }
      }
    }

    // Spawn & decay pooled Ghost Afterimages during FlashStep, FlashDash, FlashThrust, Dodge & Combo 6 Leap Finisher
    if (
      step.isFlashStepping ||
      step.flashStage === 1 ||
      step.flashStage === 4 ||
      step.state === 'Dodge' ||
      step.comboStep === 6
    ) {
      afterimageSpawnAccumRef.current += rawDt;
      if (afterimageSpawnAccumRef.current >= 0.045) {
        afterimageSpawnAccumRef.current = 0;
        for (const slot of afterimageSlotsRef.current) {
          if (slot.active) continue;
          slot.active = true;
          slot.maxLife = 0.24;
          slot.life = slot.maxLife;
          slot.pos.copy(ctrl.position);
          slot.yaw = ctrl.yaw;
          slot.color.set(
            step.comboStep === 6
              ? isShadowSovereign
                ? '#c084fc'
                : '#fbbf24'
              : isShadowSovereign
                ? '#a855f7'
                : '#38bdf8'
          );
          break;
        }
      }
    } else {
      afterimageSpawnAccumRef.current = 0.045;
    }

    for (let i = 0; i < afterimageSlotsRef.current.length; i++) {
      const slot = afterimageSlotsRef.current[i];
      const mesh = afterimageMeshRefs.current[i];
      if (!mesh) continue;
      if (!slot.active) {
        mesh.visible = false;
        continue;
      }
      slot.life -= rawDt;
      if (slot.life <= 0) {
        slot.active = false;
        mesh.visible = false;
        continue;
      }
      const alpha = (slot.life / slot.maxLife) * 0.6;
      mesh.visible = true;
      mesh.position.copy(slot.pos);
      mesh.rotation.y = slot.yaw;
      afterimageMats[i].uniforms.uColor.value.copy(slot.color);
      afterimageMats[i].uniforms.uOpacity.value = alpha;
    }

    if (step.comboStep > 0 || step.flashStage > 0) {
      const isFlash = step.flashStage > 0;
      const activeStep = (isFlash ? step.flashStage : step.comboStep) as ActiveComboStep;
      const flashSpec = isFlash ? FLASH_ASSAULT_STAGES[step.flashStage as ActiveFlashStage] : null;
      const basicSpec = !isFlash ? COMBO_SPECS[activeStep] : null;
      const specName = flashSpec ? flashSpec.name : basicSpec!.name;
      const specDamage = flashSpec ? flashSpec.damage : basicSpec!.damage;
      const specKnockback = flashSpec ? flashSpec.knockback : basicSpec!.knockback;
      const specReach = flashSpec ? flashSpec.reach : basicSpec!.reach;
      const specIsAoe360 = basicSpec ? basicSpec.isAoe360 : false;
      const serverComboStep = flashSpec ? flashSpec.serverComboStep : activeStep;
      const isFinisher = isFlash ? step.flashStage === 4 : activeStep === 6;
      const isHeavyStep = !isFlash && (activeStep === 4 || activeStep === 5 || activeStep === 6);
      const customHitStop = flashSpec
        ? flashSpec.hitStop
        : isFinisher
          ? 0.092
          : isHeavyStep
            ? 0.062
            : 0.044;
      const p = step.attackProgress;

      const trailColor = isShadowSovereign
        ? isFinisher
          ? '#e879f9'
          : isHeavyStep
            ? '#c084fc'
            : '#818cf8'
        : isFinisher
          ? '#fbbf24'
          : isHeavyStep
            ? '#67e8f9'
            : '#38bdf8';

      // High-impact 3D crescent slash arc, dust gust & FOV punch synchronized to every combo step's active cut
      if (!isFlash && p >= 0.24 && !swingWhooshFiredRef.current) {
        swingWhooshFiredRef.current = true;
        playSwordSwingSound();
        const fwdX = Math.sin(ctrl.yaw);
        const fwdZ = Math.cos(ctrl.yaw);
        if (activeStep === 1) {
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 0.36, trailColor, 1.55);
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 0.28, '#ffffff', 1.25);
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 2);
          fovImpulseRef.current = Math.max(fovImpulseRef.current, 2.0);
        } else if (activeStep === 2) {
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, -0.44, trailColor, 1.68);
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, -0.34, '#e0f2fe', 1.38);
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 3);
          fovImpulseRef.current = Math.max(fovImpulseRef.current, 2.5);
        } else if (activeStep === 3) {
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 0.08, trailColor, 1.92);
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, -0.06, '#ffffff', 1.58);
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 4);
          fovImpulseRef.current = Math.max(fovImpulseRef.current, 3.8);
        } else if (activeStep === 4) {
          // 360° Tempest Whirlwind: double opposing crescent rings + radial wind shockwave
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 0.04, trailColor, 2.25);
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw + Math.PI, -0.1, '#ffffff', 2.05);
          vfxRef?.current?.spawnShockwave(ctrl.position, trailColor, 5.4);
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 5);
          fovImpulseRef.current = Math.max(fovImpulseRef.current, 4.6);
          shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.11);
        } else if (activeStep === 5) {
          // Sky-Splitter Cleave: crisp vertical overhead arc + forward sonic burst
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 1.46, trailColor, 2.12);
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 1.38, '#fef08a', 1.75);
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 5);
          fovImpulseRef.current = Math.max(fovImpulseRef.current, 4.4);
          shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.12);
        } else {
          // Astral Leap Breaker (Hit 6): crossed golden/violet finisher arcs + massive ground shockwave
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, 1.34, trailColor, 2.48);
          vfxRef?.current?.spawnFlashSlash(ctrl.position, ctrl.yaw, -0.22, '#ffffff', 2.18);
          vfxRef?.current?.spawnGroundDust(ctrl.position, -fwdX, -fwdZ, 7);
          fovImpulseRef.current = Math.max(fovImpulseRef.current, 6.5);
        }
      }

      // Trigger ground-shatter shockwave on Combo 5 / Combo 6 slam impact frame
      if (
        !isFlash &&
        (activeStep === 5 || activeStep === 6) &&
        p >= 0.42 &&
        !finisherShockwaveFiredRef.current
      ) {
        finisherShockwaveFiredRef.current = true;
        impactPointRef.current.set(
          ctrl.position.x + Math.sin(ctrl.yaw) * 2.2,
          ctrl.position.y,
          ctrl.position.z + Math.cos(ctrl.yaw) * 2.2
        );
        if (activeStep === 6) {
          vfxRef?.current?.spawnFinisherShockwave(impactPointRef.current);
          vfxRef?.current?.spawnShockwave(impactPointRef.current, trailColor, 7.2);
          shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.24);
        } else {
          vfxRef?.current?.spawnShockwave(impactPointRef.current, trailColor, 4.4);
          shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.14);
        }
      }

      // Compute actual world-space blade segment [base -> tip]
      if (weaponGroupRef.current) {
        weaponGroupRef.current.updateMatrixWorld(true);
        bladeBaseRef.current.set(0, 0.16, 0).applyMatrix4(weaponGroupRef.current.matrixWorld);
        bladeTipRef.current.set(0, 1.35, 0).applyMatrix4(weaponGroupRef.current.matrixWorld);
      } else {
        bladeBaseRef.current.set(ctrl.position.x, ctrl.position.y + 1.1, ctrl.position.z);
        bladeTipRef.current.set(
          ctrl.position.x + Math.sin(ctrl.yaw) * 1.4,
          ctrl.position.y + 1.1,
          ctrl.position.z + Math.cos(ctrl.yaw) * 1.4
        );
      }

      // Feed luminous directional blade ribbon trail & sparkling steel/arcane tip sparks on every swing
      if (slashRibbonMeshRef.current && groupRef.current) {
        if (step.isAttackActiveHitWindow) {
          if (hasPrevBladeRef.current) {
            vfxRef?.current?.spawnSlashSpark(
              bladeTipRef.current,
              bladeTipRef.current.x - prevBladeTipRef.current.x,
              bladeTipRef.current.y - prevBladeTipRef.current.y,
              bladeTipRef.current.z - prevBladeTipRef.current.z,
              trailColor
            );
          }
          localBladeBaseRef.current.copy(bladeBaseRef.current);
          localBladeTipRef.current.copy(bladeTipRef.current);
          groupRef.current.worldToLocal(localBladeBaseRef.current);
          groupRef.current.worldToLocal(localBladeTipRef.current);
          slashRibbon.pushSample(localBladeBaseRef.current, localBladeTipRef.current);
          slashRibbon.setStyle(
            isFinisher ? '#fef08a' : '#e0f2fe',
            trailColor,
            isFlash || isFinisher ? 0.98 : isHeavyStep ? 0.90 : 0.82,
            clock.getElapsedTime()
          );
          slashRibbonMeshRef.current.visible = true;
        } else {
          slashRibbonMeshRef.current.visible = slashRibbon.fadeOut(rawDt);
        }
      }

      if (step.isAttackActiveHitWindow) {
        if (step.attackId !== lastAttackIdRef.current) {
          lastAttackIdRef.current = step.attackId;
          hitPropsThisAttackRef.current.clear();
        }
        const pFwdX = Math.sin(ctrl.yaw);
        const pFwdZ = Math.cos(ctrl.yaw);

        // Silent physical sword/Flash-Assault damage against destructible trees & stones (no UI/HP bars shown)
        const meleePropDamage = calculateMeleeDamage(specDamage, weaponAttackBonus);
        const bladePropRadius = specIsAoe360 ? specReach + 0.35 : isFinisher ? 0.95 : 0.72;
        const propSegRes = specIsAoe360
          ? damageWorldPropsInRadius(
              ctrl.position.x,
              ctrl.position.y + 1.0,
              ctrl.position.z,
              specReach + 0.55,
              meleePropDamage,
              { heavy: true, hitSet: hitPropsThisAttackRef.current }
            )
          : damageWorldPropsInSegment(
              bladeBaseRef.current.x,
              bladeBaseRef.current.y,
              bladeBaseRef.current.z,
              bladeTipRef.current.x,
              bladeTipRef.current.y,
              bladeTipRef.current.z,
              bladePropRadius,
              meleePropDamage,
              hitPropsThisAttackRef.current,
              isFinisher || isHeavyStep
            );
        let propSweepHit = propSegRes.hitCount > 0;
        let propSweepDestroy = propSegRes.destroyedCount > 0;
        if (!specIsAoe360 && hasPrevBladeRef.current) {
          const sweptRes = damageWorldPropsInSegment(
            prevBladeTipRef.current.x,
            prevBladeTipRef.current.y,
            prevBladeTipRef.current.z,
            bladeTipRef.current.x,
            bladeTipRef.current.y,
            bladeTipRef.current.z,
            bladePropRadius,
            meleePropDamage,
            hitPropsThisAttackRef.current,
            isFinisher || isHeavyStep
          );
          if (sweptRes.hitCount > 0) propSweepHit = true;
          if (sweptRes.destroyedCount > 0) propSweepDestroy = true;
        }
        if (propSweepHit) {
          hitStopTimerRef.current = Math.max(
            hitStopTimerRef.current,
            propSweepDestroy ? Math.max(0.055, customHitStop) : Math.min(0.038, customHitStop)
          );
          shakeIntensityRef.current = Math.max(
            shakeIntensityRef.current,
            propSweepDestroy ? 0.22 : isFinisher ? 0.14 : 0.055
          );
          playSwordHitSound(propSweepDestroy || isFinisher || isHeavyStep);
        }

        if (onMeleeHitCheck) {
          const hitBoss = onMeleeHitCheck({
            attackId: step.attackId,
            playerPos: { x: ctrl.position.x, y: ctrl.position.y, z: ctrl.position.z },
            bladeBase: { x: bladeBaseRef.current.x, y: bladeBaseRef.current.y, z: bladeBaseRef.current.z },
            bladeTip: { x: bladeTipRef.current.x, y: bladeTipRef.current.y, z: bladeTipRef.current.z },
            damage: calculateMeleeDamage(specDamage, weaponAttackBonus),
            reach: specReach + 1.4,
            isFinisher,
            comboStep: serverComboStep as ActiveComboStep,
            color: trailColor,
          });
          if (hitBoss) {
            hitStopTimerRef.current = Math.max(hitStopTimerRef.current, customHitStop);
            shakeIntensityRef.current = Math.max(shakeIntensityRef.current, isFinisher ? 0.24 : 0.035);
            onComboHit?.(activeStep, specName);
          }
        }

        for (const enemy of enemiesRef.current) {
          if (!enemy.alive || enemy.hp <= 0 || hitEnemiesThisAttackRef.current.has(enemy.id)) {
            continue;
          }
          const hitboxRadius =
            enemy.species === 'colossus' ? 2.6 : enemy.species === 'wolf' ? 0.78 : 0.85;
          const hitboxHeight =
            enemy.species === 'colossus' ? 8.5 : enemy.species === 'wolf' ? 1.25 : 1.1;
          const dx = enemy.position.x - ctrl.position.x;
          const dz = enemy.position.z - ctrl.position.z;
          const dist = Math.hypot(dx, dz);

          // Check vertical overlap between swept blade and enemy hitbox height
          const bladeMinY = Math.min(
            bladeBaseRef.current.y,
            bladeTipRef.current.y,
            hasPrevBladeRef.current ? prevBladeTipRef.current.y : bladeTipRef.current.y
          );
          const bladeMaxY = Math.max(
            bladeBaseRef.current.y,
            bladeTipRef.current.y,
            hasPrevBladeRef.current ? prevBladeTipRef.current.y : bladeTipRef.current.y
          );
          const enemyMinY = enemy.position.y - 0.25;
          const enemyMaxY = enemy.position.y + hitboxHeight + 0.35;
          if (bladeMaxY < enemyMinY || bladeMinY > enemyMaxY) continue;

          // Swept blade-to-hitbox distance in XZ (current blade segment + swept tip/base)
          const currBladeDist = pointToSegmentDistXZ(
            enemy.position.x,
            enemy.position.z,
            bladeBaseRef.current.x,
            bladeBaseRef.current.z,
            bladeTipRef.current.x,
            bladeTipRef.current.z
          );
          let minBladeDist = currBladeDist;
          if (hasPrevBladeRef.current) {
            const sweptTipDist = pointToSegmentDistXZ(
              enemy.position.x,
              enemy.position.z,
              prevBladeTipRef.current.x,
              prevBladeTipRef.current.z,
              bladeTipRef.current.x,
              bladeTipRef.current.z
            );
            const sweptMidDist = pointToSegmentDistXZ(
              enemy.position.x,
              enemy.position.z,
              (prevBladeBaseRef.current.x + prevBladeTipRef.current.x) * 0.5,
              (prevBladeBaseRef.current.z + prevBladeTipRef.current.z) * 0.5,
              (bladeBaseRef.current.x + bladeTipRef.current.x) * 0.5,
              (bladeBaseRef.current.z + bladeTipRef.current.z) * 0.5
            );
            minBladeDist = Math.min(minBladeDist, sweptTipDist, sweptMidDist);
          }

          // Match visual crescent arc & actual blade reach (or forward thrust/dash cone for Flash Assault)
          const dot = (dx * pFwdX + dz * pFwdZ) / (dist || 1);
          const inFrontArc = specIsAoe360
            ? dist < specReach + hitboxRadius
            : dist < specReach + hitboxRadius && (dot > -0.15 || dist < 1.2);
          const bladeTolerance = hitboxRadius + (isFinisher ? 0.65 : 0.48);
          const flashForwardConeHit =
            isFlash && (step.flashStage === 1 || step.flashStage === 4) && dot > 0.45 && dist <= specReach + hitboxRadius;
          const bladeHit = minBladeDist <= bladeTolerance || flashForwardConeHit;

          if (inFrontArc && bladeHit) {
            hitEnemiesThisAttackRef.current.add(enemy.id);
            const invD = 1 / (dist || 1);
            const dirX = dx * invD;
            const dirZ = dz * invD;
            const damage = calculateMeleeDamage(specDamage, weaponAttackBonus);
            const hitResult = applyEnemyDamage(
              enemy,
              damage,
              dirX,
              dirZ,
              specKnockback,
              isFinisher ? 0.36 : 0.24
            );

            // Combat feedback: hit-stop, dynamic camera impulse, steel hit audio & high-impact burst VFX
            hitStopTimerRef.current = Math.max(hitStopTimerRef.current, customHitStop);
            shakeIntensityRef.current = Math.max(
              shakeIntensityRef.current,
              isFinisher ? 0.26 : isHeavyStep ? 0.14 : 0.075
            );
            playSwordHitSound(isFinisher || isHeavyStep);
            vfxRef?.current?.spawnHitImpact(
              enemy.position,
              dirX,
              dirZ,
              trailColor,
              isFinisher || isHeavyStep
            );
            impactPointRef.current.set(
              enemy.position.x - dirX * hitboxRadius * 0.45,
              enemy.position.y + 1.05,
              enemy.position.z - dirZ * hitboxRadius * 0.45
            );
            vfxRef?.current?.spawnSlashSpark(
              impactPointRef.current,
              -dirX * 2.2,
              1.6,
              -dirZ * 2.2,
              isFinisher ? '#fef08a' : trailColor
            );
            vfxRef?.current?.spawnGroundDust(ctrl.position, -pFwdX, -pFwdZ, 3);
            if (hitResult.killed) {
              vfxRef?.current?.spawnDeathShatter(enemy.position);
            }
            onComboHit?.(activeStep, specName);

            if (onDamageNumber) {
              projVecRef.current.set(enemy.position.x, enemy.position.y + 1.5, enemy.position.z);
              projVecRef.current.project(camera);
              if (projVecRef.current.z < 1) {
                onDamageNumber({
                  x: (projVecRef.current.x * 0.5 + 0.5) * 100,
                  y: (-projVecRef.current.y * 0.5 + 0.5) * 100,
                  amount: damage,
                  isFinisher,
                  comboStep: activeStep,
                });
              }
            }
          }
        }
      }

      prevBladeBaseRef.current.copy(bladeBaseRef.current);
      prevBladeTipRef.current.copy(bladeTipRef.current);
      hasPrevBladeRef.current = true;
    } else {
      hasPrevBladeRef.current = false;
      if (slashRibbonMeshRef.current) {
        slashRibbonMeshRef.current.visible = slashRibbon.fadeOut(rawDt);
      }
    }

    // ── CINEMATIC / NORMAL CAMERA (single exclusive camera owner) ──────────────
    const cin2 = atomicCinRef.current;
    const cinCam = cin2 ? cinematicCamera(cin2) : null;
    const useCinCam = cinCam?.active ?? false;

    const isSprintingNow = step.state === 'Sprint' && step.horizSpeed > 8.0;
    const isDashingNow = step.state === 'Dodge' || step.flashStage === 1;
    const isAttackingNow = step.comboStep > 0 || step.flashStage > 1;
    const isAimingBowNow = ig.phase === 'drawing' || ig.phase === 'aiming';
    const igrisPullback = !useCinCam ? THREE.MathUtils.clamp(sharedIgrisCataclysmUniform.value.z, 0, 1) : 0;
    const igrisImpactShake = !useCinCam ? THREE.MathUtils.clamp(sharedIgrisCataclysmUniform.value.w, 0, 1) : 0;
    const igrisCharGlow = Math.max(
      sharedIgrisFurnaceUniform.value.z * 0.75,
      sharedIgrisFurnaceUniform.value.y * 0.95
    );
    if (igrisCharLightRef.current) {
      igrisCharLightRef.current.position.set(
        ctrl.position.x + Math.sin(ctrl.yaw) * 1.6,
        ctrl.position.y + 2.1,
        ctrl.position.z + Math.cos(ctrl.yaw) * 1.6
      );
      igrisCharLightRef.current.intensity = igrisCharGlow * 4.5;
    }
    if (igrisImpactShake > 0.01) {
      shakeIntensityRef.current = Math.max(shakeIntensityRef.current, igrisImpactShake * 0.48);
    }

    const mangaPunch = consumeMangaCameraPunch();
    if (mangaPunch > 0) {
      shakeIntensityRef.current = Math.max(shakeIntensityRef.current, 0.36 * mangaPunch);
      fovImpulseRef.current = Math.max(fovImpulseRef.current, 7.5 * mangaPunch);
    }
    fovImpulseRef.current *= Math.exp(-8.5 * rawDt);
    if (Math.abs(fovImpulseRef.current) < 0.05) fovImpulseRef.current = 0;

    let yaw: number;
    let pitch: number;
    let camDist: number;

    if (useCinCam && cinCam) {
      yaw = cinCam.orbitYaw;
      pitch = cinCam.pitch;
      camDist = cinCam.dist;
    } else {
      yaw = camYawRef.current;
      pitch = camPitchRef.current;
      const baseCamDist = isAimingBowNow
        ? 3.15
        : isFlying && step.horizSpeed > 18
          ? 4.7
          : isDashingNow
            ? 4.35
            : isSprintingNow
              ? 4.15
              : isAttackingNow
                ? 3.34
                : 3.7;
      camDist = THREE.MathUtils.lerp(baseCamDist, 6.2, igrisPullback);
      if (igrisPullback > 0.002) {
        pitch = THREE.MathUtils.lerp(pitch, -0.14, igrisPullback * 0.72);
      }
    }

    if (camera instanceof THREE.PerspectiveCamera) {
      const baseFov =
        useCinCam && cinCam
          ? cinCam.fov
          : isAimingBowNow
            ? 52 - ig.charge01 * 5
            : step.isFlashStepping
              ? 75
              : isFlying && step.horizSpeed > 18
                ? 72
                : isDashingNow
                  ? 71
                  : isSprintingNow
                    ? 68
                    : isAttackingNow
                      ? 64.5
                      : 60 + igrisPullback * 8.5;
      const targetFov = THREE.MathUtils.clamp(baseFov + fovImpulseRef.current, 44, 84);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8.5 * rawDt));
        camera.updateProjectionMatrix();
      }
    }
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const baseShoulderOffset =
      useCinCam && cinCam ? cinCam.lateralOffset : isAimingBowNow ? 0.78 : 0.58; // cinematic: controlled centering
    const shoulderOffset = useCinCam
      ? baseShoulderOffset
      : THREE.MathUtils.lerp(baseShoulderOffset, 0.92, igrisPullback);

    const lagLerp = 1 - Math.exp(-9.5 * rawDt);
    camLagRef.current.lerp(ctrl.position, lagLerp);
    const lagDx = useCinCam ? 0 : THREE.MathUtils.clamp(camLagRef.current.x - ctrl.position.x, -0.55, 0.55);
    const lagDy = useCinCam ? 0 : THREE.MathUtils.clamp(camLagRef.current.y - ctrl.position.y, -0.35, 0.35);
    const lagDz = useCinCam ? 0 : THREE.MathUtils.clamp(camLagRef.current.z - ctrl.position.z, -0.55, 0.55);

    const lookAtY =
      useCinCam && cinCam
        ? ctrl.position.y + cinCam.lookAtHeight
        : ctrl.position.y + (isAttackingNow ? 1.32 : 1.45) + lagDy * 0.45 + igrisPullback * 1.15;
    camTargetRef.current.set(
      ctrl.position.x + lagDx * 0.35 + rightX * (shoulderOffset * 0.65),
      lookAtY,
      ctrl.position.z + lagDz * 0.35 + rightZ * (shoulderOffset * 0.65)
    );

    const horizDist = camDist * Math.cos(pitch);
    const camX = ctrl.position.x + lagDx * 0.65 + Math.sin(yaw) * horizDist + rightX * shoulderOffset;
    const camZ = ctrl.position.z + lagDz * 0.65 + Math.cos(yaw) * horizDist + rightZ * shoulderOffset;
    let camY = lookAtY + camDist * Math.sin(pitch);

    const terrainClearance = useCinCam ? 0.32 : 0.6;
    const terrainUnderCam = worldPhysics.getGroundHeight(camX, camZ) + terrainClearance;
    if (camY < terrainUnderCam) camY = terrainUnderCam;

    camPosRef.current.set(camX, camY, camZ);
    worldPhysics.clampCameraAgainstColliders(camTargetRef.current, camPosRef.current, 0.35);

    // Smooth close-up camera glide when interacting with the floating Ancient Grimoire (`inspecting` mode)
    const wantsInspectCam =
      !useCinCam && grimoireStateRef.current.mode === 'inspecting' ? 1 : 0;
    inspectCamBlendRef.current = THREE.MathUtils.lerp(
      inspectCamBlendRef.current,
      wantsInspectCam,
      1 - Math.exp(-6.8 * rawDt)
    );
    if (inspectCamBlendRef.current > 0.002) {
      const ib = inspectCamBlendRef.current;
      const pFwdX = Math.sin(ctrl.yaw);
      const pFwdZ = Math.cos(ctrl.yaw);
      const bPos = bookWorldPosRef.current;
      inspectCamPosScratch.current.set(
        bPos.x - pFwdX * 0.64,
        bPos.y + 0.12,
        bPos.z - pFwdZ * 0.64
      );
      inspectCamTgtScratch.current.set(bPos.x, bPos.y - 0.01, bPos.z);
      camPosRef.current.lerp(inspectCamPosScratch.current, ib);
      camTargetRef.current.lerp(inspectCamTgtScratch.current, ib);
    }

    const camLerpRate = useCinCam && cinCam ? cinCam.lerpRate : 15;
    camera.position.lerp(camPosRef.current, 1 - Math.exp(-camLerpRate * rawDt));
    if (shakeIntensityRef.current > 0.002) {
      const s = shakeIntensityRef.current;
      camera.position.x += (Math.random() - 0.5) * s;
      camera.position.y += (Math.random() - 0.5) * s * 0.8;
      camera.position.z += (Math.random() - 0.5) * s;
      shakeIntensityRef.current *= Math.exp(-14 * rawDt);
    } else {
      shakeIntensityRef.current = 0;
    }
    camera.lookAt(camTargetRef.current);
  });

  useEffect(() => {
    if (appearanceConfig) {
      applyAppearanceTints(scene, appearanceConfig);
    }
  }, [scene, appearanceConfig]);

  // Hide base character body/clothes (`Body` or `Wolf3D_Body`/`Wolf3D_Outfit_*`) while Cid Shadow Sovereign costume is worn,
  // but KEEP anime `Hair` bangs visible & tinted Shadow raven-black so his face never looks bald inside the hood!
  useEffect(() => {
    let hasFaceOrWolfHead = false;
    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && /^(Face|Wolf3D_Head)$/i.test(obj.name)) {
        hasFaceOrWolfHead = true;
      }
    });
    if (!hasFaceOrWolfHead) return;
    const savedHairColors: Array<{ mat: THREE.MeshStandardMaterial; color: THREE.Color }> = [];
    scene.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      const meshObj = obj as THREE.Mesh;
      if (/^(Body|Wolf3D_Body|Wolf3D_Outfit_)/i.test(meshObj.name)) {
        meshObj.visible = !isShadowSovereign;
      } else if (/^Hair/i.test(meshObj.name)) {
        meshObj.visible = true;
        if (isShadowSovereign) {
          const mats = Array.isArray(meshObj.material) ? meshObj.material : [meshObj.material];
          for (const m of mats) {
            if (m && (m as THREE.MeshStandardMaterial).color) {
              const std = m as THREE.MeshStandardMaterial;
              savedHairColors.push({ mat: std, color: std.color.clone() });
              std.color.set('#14111f');
            }
          }
        }
      }
    });
    return () => {
      for (const { mat, color } of savedHairColors) {
        mat.color.copy(color);
      }
    };
  }, [scene, isShadowSovereign]);

  const isVrmModel = Boolean(scene.getObjectByName('J_Bip_C_Hips'));
  const isSoldierModel = modelUrl.includes('Soldier.glb');
  const styleAccent = COMBAT_STYLES[combatStyle].accentColor;

  return (
    <>
      <group ref={groupRef} position={[0, worldPhysics.getGroundHeight(0, 0), 0]}>
      {characterName && <Nameplate name={characterName} accentColor={styleAccent} />}
      <group ref={tiltGroupRef}>
        <group
          ref={modelRef}
          position={[0, modelOffsetY, 0]}
          rotation={[0, isVrmModel || isSoldierModel ? Math.PI : 0, 0]}
          scale={modelNormScale}
        >
          <primitive object={scene} />
          {isShadowSovereign && cidCostume?.group && <primitive object={cidCostume.group} />}
        </group>
      </group>

      {rightHandBone && weaponElement && createPortal(weaponElement, rightHandBone)}
      {boneSockets && appearanceConfig && !isShadowSovereign && (
        <ModularCharacterAttachments
          sockets={boneSockets}
          config={appearanceConfig}
          handInvScale={handInvScale}
          showStaff={!hasWeapon}
        />
      )}

      {/* Blade-Following Anime Slash Ribbon Trail */}
      <mesh
        ref={slashRibbonMeshRef}
        geometry={slashRibbon.geometry}
        material={slashRibbon.material}
        frustumCulled={false}
        visible={false}
      />
    </group>

      {/* Pure Procedural Cid Kagenou Sword-Sign Ribbon, Magic Seal & Blade-Tip Void Singularity */}
      <AtomicSwordSignVFX
        cinStateRef={atomicCinRef}
        weaponGroupRef={weaponGroupRef}
        playerPosRef={playerPosRef}
        playerYawRef={internalYawRef}
        isFlying={isFlying}
        headBone={boneSockets?.head ?? null}
        reducedEffects={reducedEffects ?? isMobileGpu}
      />

      {/* Subtle warm rim light keeping player character clearly visible during Igris Wrath */}
      <pointLight
        ref={igrisCharLightRef}
        color="#ff7a3c"
        intensity={0}
        distance={12}
        decay={1.6}
      />

      {/* Igris Wrath Crimson Warbow & Flame Arrow Charge VFX */}
      <IgrisBowChargeVFX
        isCharging={igrisBowMode === 'charging'}
        isReleasing={igrisBowMode === 'releasing'}
        charge01Ref={igrisCharge01Ref}
        leftHandBone={leftHandBone}
        rightHandBone={rightHandBone}
        handInvScale={handInvScale}
        playerPosRef={playerPosRef}
        playerYawRef={internalYawRef}
        aimPitchRef={camPitchRef}
        camYawRef={camYawRef}
        muzzleWorldPosRef={igrisMuzzlePosRef}
      />

      {/* World-Space Living Grimoire Companion (materializes beside shoulder, never held in hand) */}
      <FloatingGrimoireBook
        grimoireStateRef={grimoireStateRef}
        playerPosRef={playerPosRef}
        playerYawRef={internalYawRef}
        bookWorldPosRef={bookWorldPosRef}
        onInteractBook={onInteractGrimoire}
        onBookHoverChange={(h) => {
          bookHoveredRef.current = h;
        }}
      />

      {/* Pooled World-Space Flash Assault Dash Afterimages */}
      {afterimageMats.map((mat, i) => (
        <mesh
          key={`flash-afterimg-${i}`}
          ref={(el) => {
            afterimageMeshRefs.current[i] = el;
          }}
          geometry={afterimageGeo}
          material={mat}
          visible={false}
          frustumCulled={false}
        />
      ))}
    </>
  );
}

useGLTF.preload('/models/cid_shadow_costume.glb');
useGLTF.preload('/models/animations_mixamo.glb');
useGLTF.preload('/models/sword_mocap.glb');
useGLTF.preload('/models/sword_combat_pack.glb');
useGLTF.preload('/models/archer_combat_pack.glb');
