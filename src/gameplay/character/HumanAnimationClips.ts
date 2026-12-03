import * as THREE from 'three';
import { BoneBindInfo, PoseSpec, charDeltaQuat } from './poseMath';
import {
  buildSwordComboClips,
  CharacterFingerFlickPoses,
  LeftArmBookHoldPose,
  solveFingerFlickPoses,
  solveLeftArmBookHold,
} from './SwordComboClips';

export type { CharacterFingerFlickPoses, LeftArmBookHoldPose };

function makePoseClip(
  name: string,
  duration: number,
  keyframes: Array<{ time: number; pose: PoseSpec; hipsOffsetY?: number }>,
  bindMap: Map<string, BoneBindInfo>
): THREE.AnimationClip {
  const tracks: THREE.KeyframeTrack[] = [];
  const boneNames = new Set<string>();
  keyframes.forEach((kf) => Object.keys(kf.pose).forEach((b) => boneNames.add(b)));

  const times = keyframes.map((kf) => kf.time);

  for (const boneName of boneNames) {
    const info = bindMap.get(boneName);
    if (!info) continue;
    const values: number[] = [];
    for (const kf of keyframes) {
      const rot = kf.pose[boneName] ?? [0, 0, 0];
      const q = charDeltaQuat(info, rot[0], rot[1], rot[2]);
      values.push(q[0], q[1], q[2], q[3]);
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(`${info.bone.name}.quaternion`, times, values));
  }

  const hipsInfo = bindMap.get('Hips');
  if (hipsInfo && keyframes.some((kf) => kf.hipsOffsetY !== undefined)) {
    const posValues: number[] = [];
    for (const kf of keyframes) {
      posValues.push(
        hipsInfo.hipsRestPos.x,
        hipsInfo.hipsRestPos.y + (kf.hipsOffsetY ?? 0) * hipsInfo.hipsUnitScale,
        hipsInfo.hipsRestPos.z
      );
    }
    tracks.push(new THREE.VectorKeyframeTrack(`${hipsInfo.bone.name}.position`, times, posValues));
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

const BIPED_ALIASES: Array<[RegExp, string]> = [
  [/^Bip001[\s_]+Pelvis(_\d+)?$/i, 'Hips'],
  [/^Bip001[\s_]+Spine(_\d+)?$/i, 'Torso'],
  [/^Bip001[\s_]+Spine1(_\d+)?$/i, 'MidTorso'],
  [/^Bip001[\s_]+Spine2(_\d+)?$/i, 'Chest'],
  [/^Bip001[\s_]+Head(_\d+)?$/i, 'Head'],
  [/^Bip001[\s_]+L[\s_]+Clavicle(_\d+)?$/i, 'Clavicle.L'],
  [/^Bip001[\s_]+L[\s_]+UpperArm(_\d+)?$/i, 'UpperArm.L'],
  [/^Bip001[\s_]+L[\s_]+Forearm(_\d+)?$/i, 'LowerArm.L'],
  [/^Bip001[\s_]+L[\s_]+Hand(_\d+)?$/i, 'Hand.L'],
  [/^Bip001[\s_]+R[\s_]+Clavicle(_\d+)?$/i, 'Clavicle.R'],
  [/^Bip001[\s_]+R[\s_]+UpperArm(_\d+)?$/i, 'UpperArm.R'],
  [/^Bip001[\s_]+R[\s_]+Forearm(_\d+)?$/i, 'LowerArm.R'],
  [/^Bip001[\s_]+R[\s_]+Hand(_\d+)?$/i, 'Hand.R'],
  [/^Bip001[\s_]+L[\s_]+Thigh(_\d+)?$/i, 'UpperLeg.L'],
  [/^Bip001[\s_]+L[\s_]+Calf(_\d+)?$/i, 'LowerLeg.L'],
  [/^Bip001[\s_]+L[\s_]+Foot(_\d+)?$/i, 'Foot.L'],
  [/^Bip001[\s_]+R[\s_]+Thigh(_\d+)?$/i, 'UpperLeg.R'],
  [/^Bip001[\s_]+R[\s_]+Calf(_\d+)?$/i, 'LowerLeg.R'],
  [/^Bip001[\s_]+R[\s_]+Foot(_\d+)?$/i, 'Foot.R'],
  [/^Bip001[\s_]+Xtra[\s_]+Coat[\s_]+R02[\s_]+001(_\d+)?$/i, 'CoatSide.R'],
  [/^Bip001[\s_]+Xtra[\s_]+Coat[\s_]+R02[\s_]+001Opp(_\d+)?$/i, 'CoatSide.L'],
  [/^Bip001[\s_]+Xtra[\s_]+Coat[\s_]+R03[\s_]+001(_\d+)?$/i, 'CoatBack.R'],
  [/^Bip001[\s_]+Xtra[\s_]+Coat[\s_]+R03[\s_]+001Opp(_\d+)?$/i, 'CoatBack.L'],
  // Ready Player Me / standard Mixamo humanoid skeleton aliases
  [/^(mixamorig:)?Hips$/i, 'Hips'],
  [/^(mixamorig:)?Spine$/i, 'Torso'],
  [/^(mixamorig:)?Spine1$/i, 'MidTorso'],
  [/^(mixamorig:)?Spine2$/i, 'Chest'],
  [/^(mixamorig:)?Head$/i, 'Head'],
  [/^(mixamorig:)?LeftShoulder$/i, 'Clavicle.L'],
  [/^(mixamorig:)?LeftArm$/i, 'UpperArm.L'],
  [/^(mixamorig:)?LeftForeArm$/i, 'LowerArm.L'],
  [/^(mixamorig:)?LeftHand$/i, 'Hand.L'],
  [/^(mixamorig:)?RightShoulder$/i, 'Clavicle.R'],
  [/^(mixamorig:)?RightArm$/i, 'UpperArm.R'],
  [/^(mixamorig:)?RightForeArm$/i, 'LowerArm.R'],
  [/^(mixamorig:)?RightHand$/i, 'Hand.R'],
  [/^(mixamorig:)?LeftUpLeg$/i, 'UpperLeg.L'],
  [/^(mixamorig:)?LeftLeg$/i, 'LowerLeg.L'],
  [/^(mixamorig:)?LeftFoot$/i, 'Foot.L'],
  [/^(mixamorig:)?RightUpLeg$/i, 'UpperLeg.R'],
  [/^(mixamorig:)?RightLeg$/i, 'LowerLeg.R'],
  [/^(mixamorig:)?RightFoot$/i, 'Foot.R'],
  // VRoid (VRM 0.0) J_Bip_* skeleton aliases
  [/^J_Bip_C_Hips$/i, 'Hips'],
  [/^J_Bip_C_Spine$/i, 'Torso'],
  [/^J_Bip_C_Chest$/i, 'MidTorso'],
  [/^J_Bip_C_UpperChest$/i, 'Chest'],
  [/^J_Bip_C_Head$/i, 'Head'],
  [/^J_Bip_L_Shoulder$/i, 'Clavicle.L'],
  [/^J_Bip_L_UpperArm$/i, 'UpperArm.L'],
  [/^J_Bip_L_LowerArm$/i, 'LowerArm.L'],
  [/^J_Bip_L_Hand$/i, 'Hand.L'],
  [/^J_Bip_R_Shoulder$/i, 'Clavicle.R'],
  [/^J_Bip_R_UpperArm$/i, 'UpperArm.R'],
  [/^J_Bip_R_LowerArm$/i, 'LowerArm.R'],
  [/^J_Bip_R_Hand$/i, 'Hand.R'],
  [/^J_Bip_L_UpperLeg$/i, 'UpperLeg.L'],
  [/^J_Bip_L_LowerLeg$/i, 'LowerLeg.L'],
  [/^J_Bip_L_Foot$/i, 'Foot.L'],
  [/^J_Bip_R_UpperLeg$/i, 'UpperLeg.R'],
  [/^J_Bip_R_LowerLeg$/i, 'LowerLeg.R'],
  [/^J_Bip_R_Foot$/i, 'Foot.R'],
];

function collectBoneBindMap(scene: THREE.Object3D): Map<string, BoneBindInfo> {
  scene.updateMatrixWorld(true);
  const bindMap = new Map<string, BoneBindInfo>();
  const worldScale = new THREE.Vector3();
  scene.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      const bone = obj as THREE.Bone;
      const worldQ = new THREE.Quaternion();
      bone.getWorldQuaternion(worldQ).normalize();
      bone.getWorldScale(worldScale);
      const restPos = bone.position.clone();
      const unitScale = worldScale.y > 0.001 ? 1 / worldScale.y : 1;
      const info: BoneBindInfo = {
        bone,
        bindLocalQuat: bone.quaternion.clone().normalize(),
        worldBindQuat: worldQ,
        worldBindQuatInv: worldQ.clone().invert(),
        hipsRestPos: restPos,
        hipsUnitScale: unitScale,
      };
      bindMap.set(bone.name, info);
      for (const [pattern, canonical] of BIPED_ALIASES) {
        if (pattern.test(bone.name) && !bindMap.has(canonical)) {
          bindMap.set(canonical, info);
        }
      }
    }
  });
  if (bindMap.has('J_Bip_C_Hips')) {
    for (const info of bindMap.values()) {
      info.isVrm0 = true;
    }
  }
  return bindMap;
}

export function computeLeftArmBookHoldPose(
  scene: THREE.Object3D
): LeftArmBookHoldPose | null {
  const bindMap = collectBoneBindMap(scene);
  if (bindMap.size === 0) return null;
  return solveLeftArmBookHold(scene, bindMap);
}

export function computeFingerFlickPoses(
  scene: THREE.Object3D
): CharacterFingerFlickPoses | null {
  const bindMap = collectBoneBindMap(scene);
  if (bindMap.size === 0) return null;
  return solveFingerFlickPoses(scene, bindMap);
}

/**
 * Temporarily detaches `scene` from any parent transform (e.g. Player `modelRef` Y=PI rotation)
 * so bind-pose world quaternions evaluate strictly in model-local bind space.
 */
function withNeutralSceneRoot<T>(scene: THREE.Object3D, fn: () => T): T {
  const origParent = scene.parent;
  const origPos = scene.position.clone();
  const origQuat = scene.quaternion.clone();
  const origScale = scene.scale.clone();

  try {
    scene.parent = null;
    scene.position.set(0, 0, 0);
    scene.quaternion.identity();
    scene.scale.set(1, 1, 1);
    return fn();
  } finally {
    scene.parent = origParent;
    scene.position.copy(origPos);
    scene.quaternion.copy(origQuat);
    scene.scale.copy(origScale);
    scene.updateMatrixWorld(true);
  }
}

/**
 * Builds complete, keyframed THREE.AnimationClips bound directly to the
 * loaded humanoid skeleton (supports Quaternius and Biped/Mixamo rigs).
 */
export function buildAdventurerAnimationClips(scene: THREE.Object3D): THREE.AnimationClip[] {
  return withNeutralSceneRoot(scene, () => buildAdventurerAnimationClipsInner(scene));
}

function buildAdventurerAnimationClipsInner(scene: THREE.Object3D): THREE.AnimationClip[] {
  const bindMap = collectBoneBindMap(scene);
  if (bindMap.size === 0) return [];

  // Auto-calibrate armDown from the skeleton's rest posture (T-pose ≈ 1.4 rad vs A-pose ≈ 0.35 rad)
  let armDown = 1.4;
  const upperArmL = bindMap.get('UpperArm.L')?.bone;
  const lowerArmL = bindMap.get('LowerArm.L')?.bone;
  if (upperArmL && lowerArmL) {
    const pUp = new THREE.Vector3();
    const pLow = new THREE.Vector3();
    upperArmL.getWorldPosition(pUp);
    lowerArmL.getWorldPosition(pLow);
    const armDir = pLow.sub(pUp);
    if (armDir.lengthSq() > 1e-6) {
      armDir.normalize();
      // Angle below horizontal (+X/+Z plane): 0 = T-pose, PI/2 = straight down
      const restDroopRad = Math.asin(THREE.MathUtils.clamp(-armDir.y, -1, 1));
      armDown = THREE.MathUtils.clamp(1.4 - Math.max(0, restDroopRad), 0.28, 1.45);
    }
  }

  const clips: THREE.AnimationClip[] = [
    // 1. Natural Breathing & Weight-Shift Anime Idle
    makePoseClip(
      'Idle',
      2.4,
      [
        {
          time: 0,
          hipsOffsetY: 0,
          pose: {
            Torso: [0.02, -0.02, 0],
            Chest: [-0.02, 0, 0],
            Head: [0.02, -0.03, 0],
            'UpperArm.L': [0.05, 0, -armDown],
            'LowerArm.L': [-0.26, 0, 0],
            'UpperArm.R': [0.05, 0, armDown],
            'LowerArm.R': [-0.26, 0, 0],
            'UpperLeg.L': [-0.03, 0, 0.03],
            'LowerLeg.L': [0.06, 0, 0],
            'UpperLeg.R': [0.03, 0, -0.03],
            'LowerLeg.R': [0.06, 0, 0],
            'CoatBack.L': [0.06, 0, 0],
            'CoatBack.R': [0.06, 0, 0],
          },
        },
        {
          time: 1.2,
          hipsOffsetY: 0.018,
          pose: {
            Torso: [0.05, 0.04, 0],
            Chest: [0.03, 0.02, 0],
            Head: [-0.02, 0.06, 0],
            'UpperArm.L': [0.1, 0, -(armDown - 0.04)],
            'LowerArm.L': [-0.36, 0, 0],
            'UpperArm.R': [0.1, 0, armDown - 0.04],
            'LowerArm.R': [-0.36, 0, 0],
            'UpperLeg.L': [-0.03, 0, 0.03],
            'LowerLeg.L': [0.06, 0, 0],
            'UpperLeg.R': [0.03, 0, -0.03],
            'LowerLeg.R': [0.06, 0, 0],
            'CoatBack.L': [0.12, 0, 0],
            'CoatBack.R': [0.12, 0, 0],
          },
        },
        {
          time: 2.4,
          hipsOffsetY: 0,
          pose: {
            Torso: [0.02, -0.02, 0],
            Chest: [-0.02, 0, 0],
            Head: [0.02, -0.03, 0],
            'UpperArm.L': [0.05, 0, -armDown],
            'LowerArm.L': [-0.26, 0, 0],
            'UpperArm.R': [0.05, 0, armDown],
            'LowerArm.R': [-0.26, 0, 0],
            'UpperLeg.L': [-0.03, 0, 0.03],
            'LowerLeg.L': [0.06, 0, 0],
            'UpperLeg.R': [0.03, 0, -0.03],
            'LowerLeg.R': [0.06, 0, 0],
            'CoatBack.L': [0.06, 0, 0],
            'CoatBack.R': [0.06, 0, 0],
          },
        },
      ],
      bindMap
    ),

    // 2. Expressive Bipedal Walk Cycle (0.78s loop)
    makePoseClip(
      'Walk',
      0.78,
      [
        {
          time: 0,
          hipsOffsetY: -0.02,
          pose: {
            Hips: [0.05, 0.12, 0],
            Torso: [0.08, -0.12, 0],
            'UpperLeg.L': [-0.64, 0, 0.02],
            'LowerLeg.L': [0.22, 0, 0],
            'Foot.L': [-0.14, 0, 0],
            'UpperLeg.R': [0.56, 0, -0.02],
            'LowerLeg.R': [0.32, 0, 0],
            'Foot.R': [0.24, 0, 0],
            'UpperArm.L': [0.56, 0, -armDown],
            'LowerArm.L': [-0.25, 0, 0],
            'UpperArm.R': [-0.54, 0, armDown],
            'LowerArm.R': [-0.68, 0, 0],
            'CoatBack.L': [0.32, 0, 0.04],
            'CoatBack.R': [0.24, 0, -0.04],
            'CoatSide.L': [0.18, 0, 0.05],
            'CoatSide.R': [0.24, 0, -0.05],
          },
        },
        {
          time: 0.195,
          hipsOffsetY: 0.032,
          pose: {
            Hips: [0.05, 0, 0.03],
            Torso: [0.08, 0, 0],
            'UpperLeg.L': [-0.08, 0, 0.02],
            'LowerLeg.L': [0.1, 0, 0],
            'Foot.L': [0, 0, 0],
            'UpperLeg.R': [-0.32, 0, -0.02],
            'LowerLeg.R': [0.92, 0, 0],
            'Foot.R': [-0.18, 0, 0],
            'UpperArm.L': [0, 0, -armDown],
            'LowerArm.L': [-0.42, 0, 0],
            'UpperArm.R': [0, 0, armDown],
            'LowerArm.R': [-0.42, 0, 0],
            'CoatBack.L': [0.28, 0, -0.03],
            'CoatBack.R': [0.3, 0, 0.03],
            'CoatSide.L': [0.14, 0, 0.04],
            'CoatSide.R': [0.14, 0, -0.04],
          },
        },
        {
          time: 0.39,
          hipsOffsetY: -0.02,
          pose: {
            Hips: [0.05, -0.12, 0],
            Torso: [0.08, 0.12, 0],
            'UpperLeg.L': [0.56, 0, 0.02],
            'LowerLeg.L': [0.32, 0, 0],
            'Foot.L': [0.24, 0, 0],
            'UpperLeg.R': [-0.64, 0, -0.02],
            'LowerLeg.R': [0.22, 0, 0],
            'Foot.R': [-0.14, 0, 0],
            'UpperArm.L': [-0.54, 0, -armDown],
            'LowerArm.L': [-0.68, 0, 0],
            'UpperArm.R': [0.56, 0, armDown],
            'LowerArm.R': [-0.25, 0, 0],
            'CoatBack.L': [0.24, 0, -0.04],
            'CoatBack.R': [0.32, 0, 0.04],
            'CoatSide.L': [0.24, 0, 0.05],
            'CoatSide.R': [0.18, 0, -0.05],
          },
        },
        {
          time: 0.585,
          hipsOffsetY: 0.032,
          pose: {
            Hips: [0.05, 0, -0.03],
            Torso: [0.08, 0, 0],
            'UpperLeg.L': [-0.32, 0, 0.02],
            'LowerLeg.L': [0.92, 0, 0],
            'Foot.L': [-0.18, 0, 0],
            'UpperLeg.R': [-0.08, 0, -0.02],
            'LowerLeg.R': [0.1, 0, 0],
            'Foot.R': [0, 0, 0],
            'UpperArm.L': [0, 0, -armDown],
            'LowerArm.L': [-0.42, 0, 0],
            'UpperArm.R': [0, 0, armDown],
            'LowerArm.R': [-0.42, 0, 0],
            'CoatBack.L': [0.3, 0, 0.03],
            'CoatBack.R': [0.28, 0, -0.03],
            'CoatSide.L': [0.14, 0, 0.04],
            'CoatSide.R': [0.14, 0, -0.04],
          },
        },
        {
          time: 0.78,
          hipsOffsetY: -0.02,
          pose: {
            Hips: [0.05, 0.12, 0],
            Torso: [0.08, -0.12, 0],
            'UpperLeg.L': [-0.64, 0, 0.02],
            'LowerLeg.L': [0.22, 0, 0],
            'Foot.L': [-0.14, 0, 0],
            'UpperLeg.R': [0.56, 0, -0.02],
            'LowerLeg.R': [0.32, 0, 0],
            'Foot.R': [0.24, 0, 0],
            'UpperArm.L': [0.56, 0, -armDown],
            'LowerArm.L': [-0.25, 0, 0],
            'UpperArm.R': [-0.54, 0, armDown],
            'LowerArm.R': [-0.68, 0, 0],
            'CoatBack.L': [0.32, 0, 0.04],
            'CoatBack.R': [0.24, 0, -0.04],
            'CoatSide.L': [0.18, 0, 0.05],
            'CoatSide.R': [0.24, 0, -0.05],
          },
        },
      ],
      bindMap
    ),

    // 3. Fluid Athletic Sprint Cycle (0.50s loop — dynamic elbow open/close, relaxed hands, natural forward drive)
    makePoseClip(
      'Run',
      0.5,
      [
        {
          // Left Foot Strike / Right Leg Push-Off (Right arm drives forward, Left arm opens back)
          time: 0,
          hipsOffsetY: -0.05,
          pose: {
            Hips: [0.13, 0.16, 0],
            Torso: [0.2, -0.2, 0],
            Chest: [0.09, -0.12, 0],
            Head: [-0.28, 0, 0],
            'Clavicle.L': [0, 0.12, 0],
            'Clavicle.R': [0, -0.12, 0],
            'UpperLeg.L': [-0.9, 0, 0.03],
            'LowerLeg.L': [0.32, 0, 0],
            'Foot.L': [-0.12, 0, 0],
            'UpperLeg.R': [0.82, 0, -0.03],
            'LowerLeg.R': [0.72, 0, 0],
            'Foot.R': [0.54, 0, 0],
            'UpperArm.L': [0.7, 0.14, -(armDown - 0.05)],
            'LowerArm.L': [-0.68, 0, 0],
            'Hand.L': [0.12, 0, 0.08],
            'UpperArm.R': [-0.8, -0.14, armDown - 0.05],
            'LowerArm.R': [-1.42, 0, 0],
            'Hand.R': [-0.08, 0, -0.08],
            'CoatBack.L': [0.92, 0, 0.08],
            'CoatBack.R': [0.84, 0, -0.08],
            'CoatSide.L': [0.58, 0, 0.12],
            'CoatSide.R': [0.62, 0, -0.12],
          },
        },
        {
          // Mid-Stride Drive (Left Supporting, Right Knee Driving Forward, Arms Passing)
          time: 0.125,
          hipsOffsetY: -0.015,
          pose: {
            Hips: [0.13, 0, 0.02],
            Torso: [0.2, 0, 0],
            Chest: [0.09, 0, 0],
            Head: [-0.28, 0, 0],
            'UpperLeg.L': [0.16, 0, 0.03],
            'LowerLeg.L': [0.42, 0, 0],
            'Foot.L': [0.18, 0, 0],
            'UpperLeg.R': [-0.92, 0, -0.03],
            'LowerLeg.R': [1.52, 0, 0],
            'Foot.R': [-0.08, 0, 0],
            'UpperArm.L': [0.02, 0.08, -armDown],
            'LowerArm.L': [-1.08, 0, 0],
            'Hand.L': [0.04, 0, 0.06],
            'UpperArm.R': [0.02, -0.08, armDown],
            'LowerArm.R': [-1.08, 0, 0],
            'Hand.R': [0.04, 0, -0.06],
            'CoatBack.L': [1.02, 0, -0.05],
            'CoatBack.R': [1.02, 0, 0.05],
            'CoatSide.L': [0.64, 0, 0.1],
            'CoatSide.R': [0.64, 0, -0.1],
          },
        },
        {
          // Right Foot Strike / Left Leg Push-Off (Left arm drives forward, Right arm opens back)
          time: 0.25,
          hipsOffsetY: -0.05,
          pose: {
            Hips: [0.13, -0.16, 0],
            Torso: [0.2, 0.2, 0],
            Chest: [0.09, 0.12, 0],
            Head: [-0.28, 0, 0],
            'Clavicle.L': [0, -0.12, 0],
            'Clavicle.R': [0, 0.12, 0],
            'UpperLeg.L': [0.82, 0, 0.03],
            'LowerLeg.L': [0.72, 0, 0],
            'Foot.L': [0.54, 0, 0],
            'UpperLeg.R': [-0.9, 0, -0.03],
            'LowerLeg.R': [0.32, 0, 0],
            'Foot.R': [-0.12, 0, 0],
            'UpperArm.L': [-0.8, 0.14, -(armDown - 0.05)],
            'LowerArm.L': [-1.42, 0, 0],
            'Hand.L': [-0.08, 0, 0.08],
            'UpperArm.R': [0.7, -0.14, armDown - 0.05],
            'LowerArm.R': [-0.68, 0, 0],
            'Hand.R': [0.12, 0, -0.08],
            'CoatBack.L': [0.84, 0, -0.08],
            'CoatBack.R': [0.92, 0, 0.08],
            'CoatSide.L': [0.62, 0, 0.12],
            'CoatSide.R': [0.58, 0, -0.12],
          },
        },
        {
          // Mid-Stride Drive (Right Supporting, Left Knee Driving Forward, Arms Passing)
          time: 0.375,
          hipsOffsetY: -0.015,
          pose: {
            Hips: [0.13, 0, -0.02],
            Torso: [0.2, 0, 0],
            Chest: [0.09, 0, 0],
            Head: [-0.28, 0, 0],
            'UpperLeg.L': [-0.92, 0, 0.03],
            'LowerLeg.L': [1.52, 0, 0],
            'Foot.L': [-0.08, 0, 0],
            'UpperLeg.R': [0.16, 0, -0.03],
            'LowerLeg.R': [0.42, 0, 0],
            'Foot.R': [0.18, 0, 0],
            'UpperArm.L': [0.02, 0.08, -armDown],
            'LowerArm.L': [-1.08, 0, 0],
            'Hand.L': [0.04, 0, 0.06],
            'UpperArm.R': [0.02, -0.08, armDown],
            'LowerArm.R': [-1.08, 0, 0],
            'Hand.R': [0.04, 0, -0.06],
            'CoatBack.L': [1.02, 0, 0.05],
            'CoatBack.R': [1.02, 0, -0.05],
            'CoatSide.L': [0.64, 0, 0.1],
            'CoatSide.R': [0.64, 0, -0.1],
          },
        },
        {
          time: 0.5,
          hipsOffsetY: -0.05,
          pose: {
            Hips: [0.13, 0.16, 0],
            Torso: [0.2, -0.2, 0],
            Chest: [0.09, -0.12, 0],
            Head: [-0.28, 0, 0],
            'Clavicle.L': [0, 0.12, 0],
            'Clavicle.R': [0, -0.12, 0],
            'UpperLeg.L': [-0.9, 0, 0.03],
            'LowerLeg.L': [0.32, 0, 0],
            'Foot.L': [-0.12, 0, 0],
            'UpperLeg.R': [0.82, 0, -0.03],
            'LowerLeg.R': [0.72, 0, 0],
            'Foot.R': [0.54, 0, 0],
            'UpperArm.L': [0.7, 0.14, -(armDown - 0.05)],
            'LowerArm.L': [-0.68, 0, 0],
            'Hand.L': [0.12, 0, 0.08],
            'UpperArm.R': [-0.8, -0.14, armDown - 0.05],
            'LowerArm.R': [-1.42, 0, 0],
            'Hand.R': [-0.08, 0, -0.08],
            'CoatBack.L': [0.92, 0, 0.08],
            'CoatBack.R': [0.84, 0, -0.08],
            'CoatSide.L': [0.58, 0, 0.12],
            'CoatSide.R': [0.62, 0, -0.12],
          },
        },
      ],
      bindMap
    ),

    // 4. Strafe Left & Strafe Right Cycles (0.64s)
    makePoseClip(
      'StrafeLeft',
      0.64,
      [
        {
          time: 0,
          hipsOffsetY: -0.02,
          pose: {
            Torso: [0.06, 0.14, 0.06],
            'UpperLeg.L': [-0.22, 0, 0.42],
            'LowerLeg.L': [0.28, 0, 0],
            'UpperLeg.R': [0.12, 0, -0.14],
            'LowerLeg.R': [0.32, 0, 0],
            'UpperArm.L': [-0.22, 0, -armDown],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [0.18, 0, armDown],
            'LowerArm.R': [-0.5, 0, 0],
          },
        },
        {
          time: 0.32,
          hipsOffsetY: 0.025,
          pose: {
            Torso: [0.06, -0.08, -0.05],
            'UpperLeg.L': [0.1, 0, 0.06],
            'LowerLeg.L': [0.24, 0, 0],
            'UpperLeg.R': [-0.2, 0, -0.34],
            'LowerLeg.R': [0.42, 0, 0],
            'UpperArm.L': [0.18, 0, -armDown],
            'LowerArm.L': [-0.48, 0, 0],
            'UpperArm.R': [-0.22, 0, armDown],
            'LowerArm.R': [-0.48, 0, 0],
          },
        },
        {
          time: 0.64,
          hipsOffsetY: -0.02,
          pose: {
            Torso: [0.06, 0.14, 0.06],
            'UpperLeg.L': [-0.22, 0, 0.42],
            'LowerLeg.L': [0.28, 0, 0],
            'UpperLeg.R': [0.12, 0, -0.14],
            'LowerLeg.R': [0.32, 0, 0],
            'UpperArm.L': [-0.22, 0, -armDown],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [0.18, 0, armDown],
            'LowerArm.R': [-0.5, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'StrafeRight',
      0.64,
      [
        {
          time: 0,
          hipsOffsetY: -0.02,
          pose: {
            Torso: [0.06, -0.14, -0.06],
            'UpperLeg.R': [-0.22, 0, -0.42],
            'LowerLeg.R': [0.28, 0, 0],
            'UpperLeg.L': [0.12, 0, 0.14],
            'LowerLeg.L': [0.32, 0, 0],
            'UpperArm.L': [0.18, 0, -armDown],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [-0.22, 0, armDown],
            'LowerArm.R': [-0.5, 0, 0],
          },
        },
        {
          time: 0.32,
          hipsOffsetY: 0.025,
          pose: {
            Torso: [0.06, 0.08, 0.05],
            'UpperLeg.R': [0.1, 0, -0.06],
            'LowerLeg.R': [0.24, 0, 0],
            'UpperLeg.L': [-0.2, 0, 0.34],
            'LowerLeg.L': [0.42, 0, 0],
            'UpperArm.L': [-0.22, 0, -armDown],
            'LowerArm.L': [-0.48, 0, 0],
            'UpperArm.R': [0.18, 0, armDown],
            'LowerArm.R': [-0.48, 0, 0],
          },
        },
        {
          time: 0.64,
          hipsOffsetY: -0.02,
          pose: {
            Torso: [0.06, -0.14, -0.06],
            'UpperLeg.R': [-0.22, 0, -0.42],
            'LowerLeg.R': [0.28, 0, 0],
            'UpperLeg.L': [0.12, 0, 0.14],
            'LowerLeg.L': [0.32, 0, 0],
            'UpperArm.L': [0.18, 0, -armDown],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [-0.22, 0, armDown],
            'LowerArm.R': [-0.5, 0, 0],
          },
        },
      ],
      bindMap
    ),

    // 6. JumpStart / JumpLoop / Fall / Land
    makePoseClip(
      'JumpStart',
      0.22,
      [
        {
          time: 0,
          hipsOffsetY: -0.08,
          pose: {
            Torso: [0.18, 0, 0],
            'UpperLeg.L': [-0.52, 0, 0.04],
            'LowerLeg.L': [0.85, 0, 0],
            'UpperLeg.R': [-0.52, 0, -0.04],
            'LowerLeg.R': [0.85, 0, 0],
            'UpperArm.L': [0.32, 0, -armDown],
            'LowerArm.L': [-0.4, 0, 0],
            'UpperArm.R': [0.32, 0, armDown],
            'LowerArm.R': [-0.4, 0, 0],
          },
        },
        {
          time: 0.22,
          hipsOffsetY: 0.03,
          pose: {
            Torso: [0.08, 0, 0],
            'UpperLeg.L': [-0.65, 0, 0.05],
            'LowerLeg.L': [0.95, 0, 0],
            'UpperLeg.R': [-0.15, 0, -0.05],
            'LowerLeg.R': [0.42, 0, 0],
            'UpperArm.L': [-0.65, 0, -1.12],
            'LowerArm.L': [-0.6, 0, 0],
            'UpperArm.R': [-0.65, 0, 1.12],
            'LowerArm.R': [-0.6, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'JumpLoop',
      0.8,
      [
        {
          time: 0,
          pose: {
            Torso: [0.08, 0, 0],
            'UpperLeg.L': [-0.52, 0, 0.05],
            'LowerLeg.L': [0.85, 0, 0],
            'UpperLeg.R': [-0.18, 0, -0.05],
            'LowerLeg.R': [0.4, 0, 0],
            'UpperArm.L': [-0.48, 0, -1.16],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [-0.48, 0, 1.16],
            'LowerArm.R': [-0.5, 0, 0],
            'CoatBack.L': [0.5, 0, 0],
            'CoatBack.R': [0.5, 0, 0],
          },
        },
        {
          time: 0.4,
          pose: {
            Torso: [0.1, 0, 0],
            'UpperLeg.L': [-0.44, 0, 0.05],
            'LowerLeg.L': [0.74, 0, 0],
            'UpperLeg.R': [-0.26, 0, -0.05],
            'LowerLeg.R': [0.52, 0, 0],
            'UpperArm.L': [-0.36, 0, -1.12],
            'LowerArm.L': [-0.42, 0, 0],
            'UpperArm.R': [-0.36, 0, 1.12],
            'LowerArm.R': [-0.42, 0, 0],
            'CoatBack.L': [0.65, 0, 0],
            'CoatBack.R': [0.65, 0, 0],
          },
        },
        {
          time: 0.8,
          pose: {
            Torso: [0.08, 0, 0],
            'UpperLeg.L': [-0.52, 0, 0.05],
            'LowerLeg.L': [0.85, 0, 0],
            'UpperLeg.R': [-0.18, 0, -0.05],
            'LowerLeg.R': [0.4, 0, 0],
            'UpperArm.L': [-0.48, 0, -1.16],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [-0.48, 0, 1.16],
            'LowerArm.R': [-0.5, 0, 0],
            'CoatBack.L': [0.5, 0, 0],
            'CoatBack.R': [0.5, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'Fall',
      0.8,
      [
        {
          time: 0,
          pose: {
            Torso: [0.05, 0, 0],
            'UpperLeg.L': [-0.3, 0, 0.05],
            'LowerLeg.L': [0.52, 0, 0],
            'UpperLeg.R': [-0.14, 0, -0.05],
            'LowerLeg.R': [0.34, 0, 0],
            'UpperArm.L': [-0.28, 0, -1.06],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [-0.28, 0, 1.06],
            'LowerArm.R': [-0.5, 0, 0],
            'CoatBack.L': [0.75, 0, 0],
            'CoatBack.R': [0.75, 0, 0],
          },
        },
        {
          time: 0.4,
          pose: {
            Torso: [0.08, 0, 0],
            'UpperLeg.L': [-0.22, 0, 0.05],
            'LowerLeg.L': [0.42, 0, 0],
            'UpperLeg.R': [-0.24, 0, -0.05],
            'LowerLeg.R': [0.48, 0, 0],
            'UpperArm.L': [-0.38, 0, -1.0],
            'LowerArm.L': [-0.58, 0, 0],
            'UpperArm.R': [-0.38, 0, 1.0],
            'LowerArm.R': [-0.58, 0, 0],
            'CoatBack.L': [0.88, 0, 0],
            'CoatBack.R': [0.88, 0, 0],
          },
        },
        {
          time: 0.8,
          pose: {
            Torso: [0.05, 0, 0],
            'UpperLeg.L': [-0.3, 0, 0.05],
            'LowerLeg.L': [0.52, 0, 0],
            'UpperLeg.R': [-0.14, 0, -0.05],
            'LowerLeg.R': [0.34, 0, 0],
            'UpperArm.L': [-0.28, 0, -1.06],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [-0.28, 0, 1.06],
            'LowerArm.R': [-0.5, 0, 0],
            'CoatBack.L': [0.75, 0, 0],
            'CoatBack.R': [0.75, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'Land',
      0.18,
      [
        {
          time: 0,
          hipsOffsetY: -0.14,
          pose: {
            Torso: [0.18, 0, 0],
            'UpperLeg.L': [-0.45, 0, 0.05],
            'LowerLeg.L': [0.78, 0, 0],
            'UpperLeg.R': [-0.45, 0, -0.05],
            'LowerLeg.R': [0.78, 0, 0],
            'UpperArm.L': [0.18, 0, -armDown],
            'LowerArm.L': [-0.42, 0, 0],
            'UpperArm.R': [0.18, 0, armDown],
            'LowerArm.R': [-0.42, 0, 0],
          },
        },
        {
          time: 0.18,
          hipsOffsetY: 0,
          pose: {
            'UpperArm.L': [0.05, 0, -armDown],
            'LowerArm.L': [-0.26, 0, 0],
            'UpperArm.R': [0.05, 0, armDown],
            'LowerArm.R': [-0.26, 0, 0],
          },
        },
      ],
      bindMap
    ),

    // 7. Sword combat clips are appended via 2-bone IK builder below
    makePoseClip(
      'Block',
      0.8,
      [
        {
          time: 0,
          hipsOffsetY: -0.06,
          pose: {
            Hips: [0.08, -0.2, 0],
            Chest: [0.1, 0.15, 0],
            'UpperArm.R': [-0.95, 0.45, armDown - 0.3],
            'LowerArm.R': [-1.05, -0.35, 0],
            'UpperArm.L': [-0.55, -0.2, -(armDown - 0.2)],
            'LowerArm.L': [-0.8, 0, 0],
            'UpperLeg.L': [-0.28, 0, 0.06],
            'LowerLeg.L': [0.44, 0, 0],
            'UpperLeg.R': [0.22, 0, -0.06],
            'LowerLeg.R': [0.3, 0, 0],
          },
        },
        {
          time: 0.8,
          hipsOffsetY: -0.06,
          pose: {
            Hips: [0.08, -0.2, 0],
            Chest: [0.1, 0.15, 0],
            'UpperArm.R': [-0.95, 0.45, armDown - 0.3],
            'LowerArm.R': [-1.05, -0.35, 0],
            'UpperArm.L': [-0.55, -0.2, -(armDown - 0.2)],
            'LowerArm.L': [-0.8, 0, 0],
            'UpperLeg.L': [-0.28, 0, 0.06],
            'LowerLeg.L': [0.44, 0, 0],
            'UpperLeg.R': [0.22, 0, -0.06],
            'LowerLeg.R': [0.3, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'Dodge',
      0.36,
      [
        {
          time: 0,
          hipsOffsetY: -0.14,
          pose: {
            Hips: [0.26, 0, 0],
            Chest: [0.32, 0, 0],
            'UpperLeg.L': [-0.55, 0, 0.05],
            'LowerLeg.L': [0.88, 0, 0],
            'UpperLeg.R': [0.25, 0, -0.05],
            'LowerLeg.R': [0.55, 0, 0],
            'UpperArm.L': [0.42, 0, -armDown],
            'LowerArm.L': [-0.45, 0, 0],
            'UpperArm.R': [0.42, 0, armDown],
            'LowerArm.R': [-0.45, 0, 0],
          },
        },
        {
          time: 0.36,
          hipsOffsetY: -0.04,
          pose: {
            Hips: [0.08, 0, 0],
            Chest: [0.1, 0, 0],
            'UpperArm.L': [0.1, 0, -armDown],
            'LowerArm.L': [-0.25, 0, 0],
            'UpperArm.R': [0.1, 0, armDown],
            'LowerArm.R': [-0.25, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'HitReaction',
      0.35,
      [
        {
          time: 0,
          hipsOffsetY: 0,
          pose: {
            'UpperArm.L': [0.04, 0, -armDown],
            'LowerArm.L': [-0.22, 0, 0],
            'UpperArm.R': [0.04, 0, armDown],
            'LowerArm.R': [-0.22, 0, 0],
          },
        },
        {
          time: 0.14,
          hipsOffsetY: -0.04,
          pose: {
            Torso: [-0.28, 0, 0],
            Head: [-0.32, 0, 0],
            'UpperArm.L': [-0.25, 0, -1.2],
            'LowerArm.L': [-0.5, 0, 0],
            'UpperArm.R': [-0.25, 0, 1.2],
            'LowerArm.R': [-0.5, 0, 0],
          },
        },
        {
          time: 0.35,
          hipsOffsetY: 0,
          pose: {
            'UpperArm.L': [0.04, 0, -armDown],
            'LowerArm.L': [-0.22, 0, 0],
            'UpperArm.R': [0.04, 0, armDown],
            'LowerArm.R': [-0.22, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'Death',
      0.85,
      [
        {
          time: 0,
          hipsOffsetY: 0,
          pose: {
            Torso: [-0.15, 0, 0],
            'UpperArm.L': [0.04, 0, -armDown],
            'LowerArm.L': [-0.22, 0, 0],
            'UpperArm.R': [0.04, 0, armDown],
            'LowerArm.R': [-0.22, 0, 0],
          },
        },
        {
          time: 0.45,
          hipsOffsetY: -0.42,
          pose: {
            Hips: [0.65, 0, 0],
            'UpperLeg.L': [-0.45, 0, 0.08],
            'LowerLeg.L': [0.85, 0, 0],
            'UpperLeg.R': [-0.35, 0, -0.08],
            'LowerLeg.R': [0.75, 0, 0],
            'UpperArm.L': [-0.4, 0, -1.0],
            'UpperArm.R': [-0.4, 0, 1.0],
          },
        },
        {
          time: 0.85,
          hipsOffsetY: -0.82,
          pose: {
            Hips: [1.45, 0, 0],
            Chest: [0.2, 0, 0],
            'UpperLeg.L': [-0.2, 0, 0.1],
            'LowerLeg.L': [0.3, 0, 0],
            'UpperLeg.R': [-0.15, 0, -0.1],
            'LowerLeg.R': [0.25, 0, 0],
            'UpperArm.L': [-0.35, 0, -0.8],
            'UpperArm.R': [-0.35, 0, 0.8],
          },
        },
      ],
      bindMap
    ),

    // 8. Composed Magical Anime Flight (arms relaxed down along sides, subtle coat billow)
    makePoseClip(
      'FlightTakeoff',
      0.28,
      [
        {
          time: 0,
          hipsOffsetY: -0.04,
          pose: {
            Torso: [0.06, 0, 0],
            Head: [-0.04, 0, 0],
            'UpperLeg.L': [-0.14, 0, 0.03],
            'LowerLeg.L': [0.28, 0, 0],
            'UpperLeg.R': [-0.1, 0, -0.03],
            'LowerLeg.R': [0.22, 0, 0],
            'UpperArm.L': [0.1, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.16, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.1, 0, armDown - 0.02],
            'LowerArm.R': [-0.16, 0, 0],
            'Hand.R': [0, 0, 0.05],
            'CoatBack.L': [0.22, 0, 0.03],
            'CoatBack.R': [0.24, 0, -0.03],
          },
        },
        {
          time: 0.28,
          hipsOffsetY: 0.02,
          pose: {
            Torso: [0.04, 0, 0],
            Head: [0.02, 0, 0],
            'UpperLeg.L': [-0.3, 0, 0.03],
            'LowerLeg.L': [0.54, 0, 0],
            'UpperLeg.R': [-0.1, 0, -0.03],
            'LowerLeg.R': [0.2, 0, 0],
            'UpperArm.L': [0.1, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.18, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.12, 0, armDown - 0.02],
            'LowerArm.R': [-0.18, 0, 0],
            'Hand.R': [0, 0, 0.05],
            'CoatBack.L': [0.34, 0, 0.04],
            'CoatBack.R': [0.38, 0, -0.04],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'FlightHover',
      1.6,
      [
        {
          time: 0,
          hipsOffsetY: 0,
          pose: {
            Torso: [0.05, -0.03, 0],
            Head: [0.02, 0, 0],
            'UpperLeg.L': [-0.34, 0, 0.03],
            'LowerLeg.L': [0.6, 0, 0],
            'UpperLeg.R': [-0.1, 0, -0.03],
            'LowerLeg.R': [0.2, 0, 0],
            'UpperArm.L': [0.08, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.18, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.12, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.05],
            'CoatBack.L': [0.35, 0, 0.05],
            'CoatBack.R': [0.42, 0, -0.05],
          },
        },
        {
          time: 0.8,
          hipsOffsetY: 0.06,
          pose: {
            Torso: [0.08, 0.03, 0],
            Head: [0, 0, 0],
            'UpperLeg.L': [-0.14, 0, 0.03],
            'LowerLeg.L': [0.26, 0, 0],
            'UpperLeg.R': [-0.32, 0, -0.03],
            'LowerLeg.R': [0.58, 0, 0],
            'UpperArm.L': [0.12, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.2, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.08, 0, armDown - 0.02],
            'LowerArm.R': [-0.18, 0, 0],
            'Hand.R': [0, 0, 0.05],
            'CoatBack.L': [0.48, 0, -0.05],
            'CoatBack.R': [0.36, 0, 0.05],
          },
        },
        {
          time: 1.6,
          hipsOffsetY: 0,
          pose: {
            Torso: [0.05, -0.03, 0],
            Head: [0.02, 0, 0],
            'UpperLeg.L': [-0.34, 0, 0.03],
            'LowerLeg.L': [0.6, 0, 0],
            'UpperLeg.R': [-0.1, 0, -0.03],
            'LowerLeg.R': [0.2, 0, 0],
            'UpperArm.L': [0.08, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.18, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.12, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.05],
            'CoatBack.L': [0.35, 0, 0.05],
            'CoatBack.R': [0.42, 0, -0.05],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'FlightForward',
      0.9,
      [
        {
          time: 0,
          pose: {
            Torso: [-0.06, 0, 0],
            Head: [-0.24, 0, 0],
            'UpperLeg.L': [0.24, 0, 0.03],
            'LowerLeg.L': [0.36, 0, 0],
            'UpperLeg.R': [0.06, 0, -0.03],
            'LowerLeg.R': [0.16, 0, 0],
            'UpperArm.L': [0.18, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.16, 0, 0],
            'Hand.L': [0, 0, -0.04],
            'UpperArm.R': [0.24, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.04],
            'CoatBack.L': [0.75, 0, 0.06],
            'CoatBack.R': [0.85, 0, -0.06],
            'CoatSide.L': [0.55, 0, 0.08],
            'CoatSide.R': [0.62, 0, -0.08],
          },
        },
        {
          time: 0.45,
          hipsOffsetY: 0.03,
          pose: {
            Torso: [-0.04, 0, 0],
            Head: [-0.22, 0, 0],
            'UpperLeg.L': [0.06, 0, 0.03],
            'LowerLeg.L': [0.18, 0, 0],
            'UpperLeg.R': [0.26, 0, -0.03],
            'LowerLeg.R': [0.38, 0, 0],
            'UpperArm.L': [0.24, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.2, 0, 0],
            'Hand.L': [0, 0, -0.04],
            'UpperArm.R': [0.18, 0, armDown - 0.02],
            'LowerArm.R': [-0.16, 0, 0],
            'Hand.R': [0, 0, 0.04],
            'CoatBack.L': [0.88, 0, -0.06],
            'CoatBack.R': [0.75, 0, 0.06],
            'CoatSide.L': [0.62, 0, 0.08],
            'CoatSide.R': [0.55, 0, -0.08],
          },
        },
        {
          time: 0.9,
          pose: {
            Torso: [-0.06, 0, 0],
            Head: [-0.24, 0, 0],
            'UpperLeg.L': [0.24, 0, 0.03],
            'LowerLeg.L': [0.36, 0, 0],
            'UpperLeg.R': [0.06, 0, -0.03],
            'LowerLeg.R': [0.16, 0, 0],
            'UpperArm.L': [0.18, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.16, 0, 0],
            'Hand.L': [0, 0, -0.04],
            'UpperArm.R': [0.24, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.04],
            'CoatBack.L': [0.75, 0, 0.06],
            'CoatBack.R': [0.85, 0, -0.06],
            'CoatSide.L': [0.55, 0, 0.08],
            'CoatSide.R': [0.62, 0, -0.08],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'FlightAscend',
      0.9,
      [
        {
          time: 0,
          pose: {
            Torso: [-0.12, 0, 0],
            Head: [-0.18, 0, 0],
            'UpperLeg.L': [-0.38, 0, 0.03],
            'LowerLeg.L': [0.66, 0, 0],
            'UpperLeg.R': [-0.12, 0, -0.03],
            'LowerLeg.R': [0.26, 0, 0],
            'UpperArm.L': [0.14, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.16, 0, 0],
            'Hand.L': [0, 0, -0.04],
            'UpperArm.R': [0.18, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.04],
            'CoatBack.L': [0.45, 0, 0],
            'CoatBack.R': [0.55, 0, 0],
          },
        },
        {
          time: 0.45,
          hipsOffsetY: 0.04,
          pose: {
            Torso: [-0.09, 0, 0],
            Head: [-0.16, 0, 0],
            'UpperLeg.L': [-0.22, 0, 0.03],
            'LowerLeg.L': [0.44, 0, 0],
            'UpperLeg.R': [-0.3, 0, -0.03],
            'LowerLeg.R': [0.54, 0, 0],
            'UpperArm.L': [0.18, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.2, 0, 0],
            'Hand.L': [0, 0, -0.04],
            'UpperArm.R': [0.14, 0, armDown - 0.02],
            'LowerArm.R': [-0.16, 0, 0],
            'Hand.R': [0, 0, 0.04],
            'CoatBack.L': [0.58, 0, 0],
            'CoatBack.R': [0.48, 0, 0],
          },
        },
        {
          time: 0.9,
          pose: {
            Torso: [-0.12, 0, 0],
            Head: [-0.18, 0, 0],
            'UpperLeg.L': [-0.38, 0, 0.03],
            'LowerLeg.L': [0.66, 0, 0],
            'UpperLeg.R': [-0.12, 0, -0.03],
            'LowerLeg.R': [0.26, 0, 0],
            'UpperArm.L': [0.14, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.16, 0, 0],
            'Hand.L': [0, 0, -0.04],
            'UpperArm.R': [0.18, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.04],
            'CoatBack.L': [0.45, 0, 0],
            'CoatBack.R': [0.55, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'FlightDescend',
      0.9,
      [
        {
          time: 0,
          pose: {
            Torso: [0.1, 0, 0],
            Head: [0.08, 0, 0],
            'UpperLeg.L': [-0.15, 0, 0.03],
            'LowerLeg.L': [0.3, 0, 0],
            'UpperLeg.R': [-0.3, 0, -0.03],
            'LowerLeg.R': [0.52, 0, 0],
            'UpperArm.L': [0.1, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.16, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.14, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.05],
            'CoatBack.L': [0.85, 0, 0],
            'CoatBack.R': [0.75, 0, 0],
          },
        },
        {
          time: 0.45,
          pose: {
            Torso: [0.12, 0, 0],
            Head: [0.1, 0, 0],
            'UpperLeg.L': [-0.26, 0, 0.03],
            'LowerLeg.L': [0.46, 0, 0],
            'UpperLeg.R': [-0.18, 0, -0.03],
            'LowerLeg.R': [0.34, 0, 0],
            'UpperArm.L': [0.14, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.2, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.1, 0, armDown - 0.02],
            'LowerArm.R': [-0.16, 0, 0],
            'Hand.R': [0, 0, 0.05],
            'CoatBack.L': [0.75, 0, 0],
            'CoatBack.R': [0.88, 0, 0],
          },
        },
        {
          time: 0.9,
          pose: {
            Torso: [0.1, 0, 0],
            Head: [0.08, 0, 0],
            'UpperLeg.L': [-0.15, 0, 0.03],
            'LowerLeg.L': [0.3, 0, 0],
            'UpperLeg.R': [-0.3, 0, -0.03],
            'LowerLeg.R': [0.52, 0, 0],
            'UpperArm.L': [0.1, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.16, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.14, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.05],
            'CoatBack.L': [0.85, 0, 0],
            'CoatBack.R': [0.75, 0, 0],
          },
        },
      ],
      bindMap
    ),
    makePoseClip(
      'FlightLand',
      0.26,
      [
        {
          time: 0,
          hipsOffsetY: -0.08,
          pose: {
            Torso: [0.12, 0, 0],
            'UpperLeg.L': [-0.36, 0, 0.04],
            'LowerLeg.L': [0.64, 0, 0],
            'UpperLeg.R': [-0.36, 0, -0.04],
            'LowerLeg.R': [0.64, 0, 0],
            'UpperArm.L': [0.1, 0, -(armDown - 0.02)],
            'LowerArm.L': [-0.2, 0, 0],
            'Hand.L': [0, 0, -0.05],
            'UpperArm.R': [0.1, 0, armDown - 0.02],
            'LowerArm.R': [-0.2, 0, 0],
            'Hand.R': [0, 0, 0.05],
          },
        },
        {
          time: 0.26,
          hipsOffsetY: 0,
          pose: {
            'UpperArm.L': [0.05, 0, -armDown],
            'LowerArm.L': [-0.22, 0, 0],
            'Hand.L': [0, 0, -0.04],
            'UpperArm.R': [0.05, 0, armDown],
            'LowerArm.R': [-0.22, 0, 0],
            'Hand.R': [0, 0, 0.04],
          },
        },
      ],
      bindMap
    ),
  ];

  clips.push(...buildSwordComboClips(scene, bindMap, armDown));

  return clips;
}
