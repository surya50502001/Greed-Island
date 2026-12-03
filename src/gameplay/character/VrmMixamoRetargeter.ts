/**
 * VrmMixamoRetargeter.ts
 * Retargets Mixamo and CC0 UE/Godot humanoid T-pose motion-capture clips
 * (`animations_mixamo.glb` and `sword_mocap.glb`) cleanly onto BOTH:
 * - VRM 0.0 (`J_Bip_*`) skeletons such as `public/models/hunter.glb` (-Z facing)
 * - Standard Mixamo / ReadyPlayerMe (`Hips`, `LeftArm`, etc.) skeletons such as `public/models/human.glb` (+Z facing)
 * Locks horizontal root drift on looping locomotion while preserving bounded pelvis weight shifts on sword stances.
 */

import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const CLIP_NAME_MAP: Record<string, string> = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Run',
  sneak_pose: 'Sneak',
  // CC0 sword mocap clips (`public/models/sword_mocap.glb`)
  sword_idle: 'CombatIdle',
  sword_horizontal_slash: 'Attack1',
  two_handed_horizontal_swing: 'Attack1',
  sword_block: 'Block',
  attack: 'Attack',
  attack1: 'Attack1',
  // Mixamo 6-hit sword combat pack (`public/models/sword_combat_pack.glb`)
  combo_1: 'Attack1',
  combo_2: 'Attack2',
  combo_3: 'Attack3',
  combo_4: 'Attack4',
  combo_5: 'Attack5',
  combo_6: 'Attack6',
  combat_idle: 'CombatIdle',
  combat_run: 'CombatRun',
  // Flash Assault mocap override hooks
  flash_dash: 'FlashDash',
  flashdash: 'FlashDash',
  FlashDash: 'FlashDash',
  flash_slash_h: 'FlashSlashH',
  flashslashh: 'FlashSlashH',
  FlashSlashH: 'FlashSlashH',
  flash_diag: 'FlashDiag',
  flashdiag: 'FlashDiag',
  FlashDiag: 'FlashDiag',
  flash_thrust: 'FlashThrust',
  flashthrust: 'FlashThrust',
  FlashThrust: 'FlashThrust',
  // Mixamo Longbow Aiming Pack (`public/models/archer_combat_pack.glb`)
  archer_draw: 'ArcherDraw',
  Archer_Draw: 'ArcherDraw',
  archer_aim: 'ArcherAim',
  Archer_Aim: 'ArcherAim',
  archer_release: 'ArcherRelease',
  Archer_Release: 'ArcherRelease',
  archer_idle: 'ArcherIdle',
  Archer_Idle: 'ArcherIdle',
  archer_walk_forward: 'ArcherWalkForward',
  Archer_Walk_Forward: 'ArcherWalkForward',
  archer_walk_back: 'ArcherWalkBack',
  Archer_Walk_Back: 'ArcherWalkBack',
  archer_walk_left: 'ArcherWalkLeft',
  Archer_Walk_Left: 'ArcherWalkLeft',
  archer_walk_right: 'ArcherWalkRight',
  Archer_Walk_Right: 'ArcherWalkRight',
};

const COMBAT_WEIGHT_SHIFT_CLIPS = new Set<string>([
  'CombatIdle',
  'Attack',
  'Attack1',
  'Attack2',
  'Attack3',
  'Attack4',
  'Attack5',
  'Attack6',
  'Block',
  'ArcherDraw',
  'ArcherAim',
  'ArcherRelease',
  'ArcherIdle',
  'ArcherWalkForward',
  'ArcherWalkBack',
  'ArcherWalkLeft',
  'ArcherWalkRight',
]);

/** Maps canonical Mixamo role keys -> ordered alias candidates (Mixamo + UE/Godot UAL/Mesh2Motion). */
const SOURCE_BONE_ALIASES: Record<string, string[]> = {
  'mixamorig:Hips': ['mixamorig:Hips', 'mixamorigHips', 'Hips', 'pelvis'],
  'mixamorig:Spine': ['mixamorig:Spine', 'mixamorigSpine', 'Spine', 'spine_01'],
  'mixamorig:Spine1': ['mixamorig:Spine1', 'mixamorigSpine1', 'Spine1', 'spine_02'],
  'mixamorig:Spine2': ['mixamorig:Spine2', 'mixamorigSpine2', 'Spine2', 'spine_03'],
  'mixamorig:Neck': ['mixamorig:Neck', 'mixamorigNeck', 'Neck', 'neck_01'],
  'mixamorig:Head': ['mixamorig:Head', 'mixamorigHead', 'Head', 'head'],
  'mixamorig:LeftShoulder': ['mixamorig:LeftShoulder', 'mixamorigLeftShoulder', 'LeftShoulder', 'clavicle_l'],
  'mixamorig:LeftArm': ['mixamorig:LeftArm', 'mixamorigLeftArm', 'LeftArm', 'upperarm_l'],
  'mixamorig:LeftForeArm': ['mixamorig:LeftForeArm', 'mixamorigLeftForeArm', 'LeftForeArm', 'lowerarm_l'],
  'mixamorig:LeftHand': ['mixamorig:LeftHand', 'mixamorigLeftHand', 'LeftHand', 'hand_l'],
  'mixamorig:RightShoulder': ['mixamorig:RightShoulder', 'mixamorigRightShoulder', 'RightShoulder', 'clavicle_r'],
  'mixamorig:RightArm': ['mixamorig:RightArm', 'mixamorigRightArm', 'RightArm', 'upperarm_r'],
  'mixamorig:RightForeArm': ['mixamorig:RightForeArm', 'mixamorigRightForeArm', 'RightForeArm', 'lowerarm_r'],
  'mixamorig:RightHand': ['mixamorig:RightHand', 'mixamorigRightHand', 'RightHand', 'hand_r'],
  'mixamorig:LeftUpLeg': ['mixamorig:LeftUpLeg', 'mixamorigLeftUpLeg', 'LeftUpLeg', 'thigh_l'],
  'mixamorig:LeftLeg': ['mixamorig:LeftLeg', 'mixamorigLeftLeg', 'LeftLeg', 'calf_l'],
  'mixamorig:LeftFoot': ['mixamorig:LeftFoot', 'mixamorigLeftFoot', 'LeftFoot', 'foot_l'],
  'mixamorig:LeftToeBase': ['mixamorig:LeftToeBase', 'mixamorigLeftToeBase', 'LeftToeBase', 'ball_l'],
  'mixamorig:RightUpLeg': ['mixamorig:RightUpLeg', 'mixamorigRightUpLeg', 'RightUpLeg', 'thigh_r'],
  'mixamorig:RightLeg': ['mixamorig:RightLeg', 'mixamorigRightLeg', 'RightLeg', 'calf_r'],
  'mixamorig:RightFoot': ['mixamorig:RightFoot', 'mixamorigRightFoot', 'RightFoot', 'foot_r'],
  'mixamorig:RightToeBase': ['mixamorig:RightToeBase', 'mixamorigRightToeBase', 'RightToeBase', 'ball_r'],
};

const VRM_TO_MIXAMO_BONE: Record<string, string> = {
  J_Bip_C_Hips: 'mixamorig:Hips',
  J_Bip_C_Spine: 'mixamorig:Spine',
  J_Bip_C_Chest: 'mixamorig:Spine1',
  J_Bip_C_UpperChest: 'mixamorig:Spine2',
  J_Bip_C_Neck: 'mixamorig:Neck',
  J_Bip_C_Head: 'mixamorig:Head',
  J_Bip_L_Shoulder: 'mixamorig:LeftShoulder',
  J_Bip_L_UpperArm: 'mixamorig:LeftArm',
  J_Bip_L_LowerArm: 'mixamorig:LeftForeArm',
  J_Bip_L_Hand: 'mixamorig:LeftHand',
  J_Bip_R_Shoulder: 'mixamorig:RightShoulder',
  J_Bip_R_UpperArm: 'mixamorig:RightArm',
  J_Bip_R_LowerArm: 'mixamorig:RightForeArm',
  J_Bip_R_Hand: 'mixamorig:RightHand',
  J_Bip_L_UpperLeg: 'mixamorig:LeftUpLeg',
  J_Bip_L_LowerLeg: 'mixamorig:LeftLeg',
  J_Bip_L_Foot: 'mixamorig:LeftFoot',
  J_Bip_L_ToeBase: 'mixamorig:LeftToeBase',
  J_Bip_R_UpperLeg: 'mixamorig:RightUpLeg',
  J_Bip_R_LowerLeg: 'mixamorig:RightLeg',
  J_Bip_R_Foot: 'mixamorig:RightFoot',
  J_Bip_R_ToeBase: 'mixamorig:RightToeBase',
};

const STANDARD_HUMANOID_TO_MIXAMO: Record<string, string> = {
  Hips: 'mixamorig:Hips',
  Spine: 'mixamorig:Spine',
  Spine1: 'mixamorig:Spine1',
  Spine2: 'mixamorig:Spine2',
  Neck: 'mixamorig:Neck',
  Head: 'mixamorig:Head',
  LeftShoulder: 'mixamorig:LeftShoulder',
  LeftArm: 'mixamorig:LeftArm',
  LeftForeArm: 'mixamorig:LeftForeArm',
  LeftHand: 'mixamorig:LeftHand',
  RightShoulder: 'mixamorig:RightShoulder',
  RightArm: 'mixamorig:RightArm',
  RightForeArm: 'mixamorig:RightForeArm',
  RightHand: 'mixamorig:RightHand',
  LeftUpLeg: 'mixamorig:LeftUpLeg',
  LeftLeg: 'mixamorig:LeftLeg',
  LeftFoot: 'mixamorig:LeftFoot',
  LeftToeBase: 'mixamorig:LeftToeBase',
  RightUpLeg: 'mixamorig:RightUpLeg',
  RightLeg: 'mixamorig:RightLeg',
  RightFoot: 'mixamorig:RightFoot',
  RightToeBase: 'mixamorig:RightToeBase',
};

const ROT_Y_PI = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const ROT_Y_PI_INV = ROT_Y_PI.clone().invert();

function resolveStandardMixamoName(nodeName: string): string | undefined {
  const clean = nodeName.replace(/^mixamorig:?/i, '').replace(/_\d+$/, '');
  return STANDARD_HUMANOID_TO_MIXAMO[clean];
}

/**
 * Converts `idle`, `walk`, `run`, `sneak_pose` from `animations_mixamo.glb`
 * onto a VRM 0.0 skeleton (`hunter.glb`) or Mixamo/ReadyPlayerMe skeleton (`human.glb`).
 * Returns `[]` for incompatible rigs.
 */
export function retargetMixamoToVrm(
  targetScene: THREE.Object3D,
  mixamoScene: THREE.Object3D,
  mixamoAnimations: THREE.AnimationClip[],
  fps = 30
): THREE.AnimationClip[] {
  const targetRoot = cloneSkinned(targetScene);
  targetRoot.updateMatrixWorld(true);

  const targetNodes = new Map<string, THREE.Object3D>();
  targetRoot.traverse((obj) => {
    if (obj.name && !targetNodes.has(obj.name)) {
      targetNodes.set(obj.name, obj);
    }
  });

  const vrmHips = targetNodes.get('J_Bip_C_Hips');
  const isVrm0 = Boolean(vrmHips);
  const targetHips =
    vrmHips ??
    targetNodes.get('Hips') ??
    targetNodes.get('mixamorigHips') ??
    targetNodes.get('mixamorig:Hips');

  if (!targetHips) return [];

  const mappedBones: Array<{
    targetBone: THREE.Object3D;
    mixamoName: string;
    restWorldQ: THREE.Quaternion;
    parentTarget: THREE.Object3D | null;
  }> = [];

  const seenMixamo = new Set<string>();
  targetRoot.traverse((obj) => {
    const mixamoName = isVrm0
      ? VRM_TO_MIXAMO_BONE[obj.name]
      : resolveStandardMixamoName(obj.name);
    if (!mixamoName || seenMixamo.has(mixamoName)) return;
    seenMixamo.add(mixamoName);
    const restWorldQ = new THREE.Quaternion();
    obj.getWorldQuaternion(restWorldQ).normalize();
    mappedBones.push({
      targetBone: obj,
      mixamoName,
      restWorldQ,
      parentTarget: obj.parent,
    });
  });

  if (mappedBones.length < 10) return [];

  const targetHipsWorldPos = new THREE.Vector3();
  targetHips.getWorldPosition(targetHipsWorldPos);
  const targetHipsLocalRest = targetHips.position.clone();
  const targetHipsParentWorldQ = new THREE.Quaternion();
  if (targetHips.parent) {
    targetHips.parent.getWorldQuaternion(targetHipsParentWorldQ);
  }
  const targetHipsParentWorldQInv = targetHipsParentWorldQ.clone().invert();

  const sourceRoot = cloneSkinned(mixamoScene);
  sourceRoot.updateMatrixWorld(true);
  const sourceNodes = new Map<string, THREE.Object3D>();
  const sourceNodesLower = new Map<string, THREE.Object3D>();
  sourceRoot.traverse((obj) => {
    if (obj.name) {
      const normalized = obj.name.replace(/:/g, '');
      if (!sourceNodes.has(obj.name)) sourceNodes.set(obj.name, obj);
      if (!sourceNodes.has(normalized)) sourceNodes.set(normalized, obj);
      const lower = obj.name.toLowerCase();
      const lowerNorm = normalized.toLowerCase();
      if (!sourceNodesLower.has(lower)) sourceNodesLower.set(lower, obj);
      if (!sourceNodesLower.has(lowerNorm)) sourceNodesLower.set(lowerNorm, obj);
    }
  });

  const getSourceNode = (canonicalMixamoName: string): THREE.Object3D | undefined => {
    const candidates = SOURCE_BONE_ALIASES[canonicalMixamoName] ?? [canonicalMixamoName];
    for (const candidate of candidates) {
      const norm = candidate.replace(/:/g, '');
      const hit =
        sourceNodes.get(candidate) ??
        sourceNodes.get(norm) ??
        sourceNodesLower.get(candidate.toLowerCase()) ??
        sourceNodesLower.get(norm.toLowerCase());
      if (hit) return hit;
    }
    return undefined;
  };

  const sourceRestWorldQInv = new Map<string, THREE.Quaternion>();
  for (const entry of mappedBones) {
    const src = getSourceNode(entry.mixamoName);
    if (src) {
      const q = new THREE.Quaternion();
      src.getWorldQuaternion(q).normalize().invert();
      sourceRestWorldQInv.set(entry.mixamoName, q);
    }
  }

  const srcHips = getSourceNode('mixamorig:Hips');
  const srcHipsRestPos = new THREE.Vector3();
  if (srcHips) srcHips.getWorldPosition(srcHipsRestPos);
  const heightScale =
    srcHipsRestPos.y > 0.01 ? targetHipsWorldPos.y / srcHipsRestPos.y : 0.01;

  const mixer = new THREE.AnimationMixer(sourceRoot);
  const resultClips: THREE.AnimationClip[] = [];

  const srcWorldQ = new THREE.Quaternion();
  const deltaWorldMixamo = new THREE.Quaternion();
  const deltaWorldTarget = new THREE.Quaternion();
  const desiredWorldQ = new THREE.Quaternion();
  const parentWorldQ = new THREE.Quaternion();
  const localQ = new THREE.Quaternion();
  const srcHipsPos = new THREE.Vector3();

  const hipsDeltaVec = new THREE.Vector3();

  for (const rawClip of mixamoAnimations) {
    const outName =
      CLIP_NAME_MAP[rawClip.name] ?? CLIP_NAME_MAP[rawClip.name.toLowerCase()];
    if (!outName || rawClip.duration <= 0) continue;

    const preserveHorizWeightShift = COMBAT_WEIGHT_SHIFT_CLIPS.has(outName);
    const action = mixer.clipAction(rawClip);
    action.reset();
    action.enabled = true;
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();

    const frameCount = Math.max(2, Math.round(rawClip.duration * fps) + 1);
    const dt = rawClip.duration / (frameCount - 1);

    const times = new Float32Array(frameCount);
    const quatBuffers = new Map<string, Float32Array>();
    for (const entry of mappedBones) {
      if (getSourceNode(entry.mixamoName)) {
        quatBuffers.set(entry.targetBone.name, new Float32Array(frameCount * 4));
      }
    }
    const hipsPosValues = new Float32Array(frameCount * 3);

    for (let f = 0; f < frameCount; f++) {
      const t = Math.min(rawClip.duration - 1e-5, f * dt);
      times[f] = f * dt;

      mixer.setTime(t);
      sourceRoot.updateMatrixWorld(true);

      if (srcHips) {
        srcHips.getWorldPosition(srcHipsPos);
        const worldDeltaY = (srcHipsPos.y - srcHipsRestPos.y) * heightScale;
        let worldDeltaX = 0;
        let worldDeltaZ = 0;
        if (preserveHorizWeightShift) {
          worldDeltaX = THREE.MathUtils.clamp((srcHipsPos.x - srcHipsRestPos.x) * heightScale, -0.35, 0.35);
          worldDeltaZ = THREE.MathUtils.clamp((srcHipsPos.z - srcHipsRestPos.z) * heightScale, -0.35, 0.35);
        }
        hipsDeltaVec.set(worldDeltaX, worldDeltaY, worldDeltaZ);
        if (isVrm0) {
          hipsDeltaVec.applyQuaternion(ROT_Y_PI);
        }
        hipsDeltaVec.applyQuaternion(targetHipsParentWorldQInv);
        hipsPosValues[f * 3] = targetHipsLocalRest.x + hipsDeltaVec.x;
        hipsPosValues[f * 3 + 1] = targetHipsLocalRest.y + hipsDeltaVec.y;
        hipsPosValues[f * 3 + 2] = targetHipsLocalRest.z + hipsDeltaVec.z;
      }

      const computedWorldQ = new Map<THREE.Object3D, THREE.Quaternion>();

      for (const entry of mappedBones) {
        const src = getSourceNode(entry.mixamoName);
        const srcRestInv = sourceRestWorldQInv.get(entry.mixamoName);
        const buf = quatBuffers.get(entry.targetBone.name);
        if (!src || !srcRestInv || !buf) continue;

        src.getWorldQuaternion(srcWorldQ).normalize();
        deltaWorldMixamo.multiplyQuaternions(srcWorldQ, srcRestInv);
        if (isVrm0) {
          // Conjugate Mixamo (+Z forward) world delta into VRM 0.0 (-Z forward) space
          deltaWorldTarget
            .multiplyQuaternions(ROT_Y_PI, deltaWorldMixamo)
            .multiply(ROT_Y_PI_INV);
        } else {
          deltaWorldTarget.copy(deltaWorldMixamo);
        }

        desiredWorldQ.multiplyQuaternions(deltaWorldTarget, entry.restWorldQ).normalize();
        computedWorldQ.set(entry.targetBone, desiredWorldQ.clone());

        if (entry.parentTarget && computedWorldQ.has(entry.parentTarget)) {
          parentWorldQ.copy(computedWorldQ.get(entry.parentTarget)!);
        } else if (entry.parentTarget) {
          entry.parentTarget.getWorldQuaternion(parentWorldQ);
        } else {
          parentWorldQ.identity();
        }

        localQ.multiplyQuaternions(parentWorldQ.invert(), desiredWorldQ).normalize();
        buf[f * 4] = localQ.x;
        buf[f * 4 + 1] = localQ.y;
        buf[f * 4 + 2] = localQ.z;
        buf[f * 4 + 3] = localQ.w;
      }
    }

    action.stop();
    mixer.uncacheAction(rawClip);

    const tracks: THREE.KeyframeTrack[] = [];
    if (srcHips) {
      tracks.push(new THREE.VectorKeyframeTrack(`${targetHips.name}.position`, times, hipsPosValues));
    }
    for (const [boneName, buf] of quatBuffers.entries()) {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${boneName}.quaternion`, times, buf));
    }

    if (tracks.length >= 10) {
      resultClips.push(new THREE.AnimationClip(outName, rawClip.duration, tracks));
    }
  }

  return resultClips;
}
