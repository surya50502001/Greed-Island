import * as THREE from 'three';
import { BoneBindInfo, PoseSpec, charDeltaQuaternion } from './poseMath';

type Vec3Tuple = [number, number, number];

interface SwordPoseKeyframe {
  time: number;
  hipsOffsetY: number;
  /** Optional character-space forward (+Z) / back (-Z) root hip shift in meters. */
  hipsOffsetZ?: number;
  pose: PoseSpec;
  /** Target right wrist position in character space [Right, Up, Forward] relative to Hips rest foot base, meter units. */
  wristTarget: Vec3Tuple;
  /** Elbow pole hint in character space [Right, Up, Forward] (direction right elbow points toward). */
  elbowPole: Vec3Tuple;
  /** Desired sword blade direction in character space [Right, Up, Forward]. */
  bladeDir: Vec3Tuple;
  /** Target left wrist position in character space [Right, Up, Forward]. */
  leftWristTarget: Vec3Tuple;
  /** Elbow pole hint in character space [Right, Up, Forward] (direction left elbow points toward). */
  leftElbowPole: Vec3Tuple;
}

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _m1 = new THREE.Matrix4();
const _m2 = new THREE.Matrix4();

function buildOrthonormalBasis(
  xAxis: THREE.Vector3,
  zAxis: THREE.Vector3,
  outMat: THREE.Matrix4
): THREE.Matrix4 {
  const x = _v1.copy(xAxis).normalize();
  const y = _v2.crossVectors(zAxis, x).normalize();
  const z = _v3.crossVectors(x, y).normalize();
  return outMat.makeBasis(x, y, z);
}

/**
 * Character axes [Right, Up, Forward] -> Scene axes (unrotated `scene` passed to AnimationMixer).
 * VRM 0.0 (`hunter.glb`) models face -Z with +X as character Right, then `Player.tsx` rotates `modelRef` by PI.
 * Standard/Biped models face +Z with -X as character Right.
 */
function charVecToScene(
  vec: Vec3Tuple,
  isVrm0: boolean,
  out = new THREE.Vector3()
): THREE.Vector3 {
  const [r, u, f] = vec;
  return out.set(isVrm0 ? r : -r, u, isVrm0 ? -f : f);
}

function getBladeLocalDir(handBoneName: string): THREE.Vector3 {
  const isVrmHand = /^J_Bip_R_Hand/i.test(handBoneName);
  const isBipedHand = /Bip001/i.test(handBoneName);
  const rot = isVrmHand
    ? new THREE.Euler(-Math.PI / 2, 0, -0.15)
    : isBipedHand
      ? new THREE.Euler(0, 0, Math.PI / 2 + 0.16)
      : new THREE.Euler(Math.PI / 2, 0, 0);
  return new THREE.Vector3(0, 1, 0).applyEuler(rot).normalize();
}

/**
 * Solves either right ('R') or left ('L') arm with analytical 2-bone IK on the currently posed skeleton,
 * plus optional blade-direction alignment for the weapon hand.
 */
function solveArmFrame(
  side: 'R' | 'L',
  scene: THREE.Object3D,
  bindMap: Map<string, BoneBindInfo>,
  isVrm0: boolean,
  hipWorldBaseY: number,
  unitScale: number,
  wristTargetChar: Vec3Tuple,
  elbowPoleChar: Vec3Tuple,
  bladeDirChar: Vec3Tuple | null,
  bladeLocalDir: THREE.Vector3 | null
): {
  upperArmQ: [number, number, number, number];
  lowerArmQ: [number, number, number, number];
  handQ: [number, number, number, number];
} | null {
  const uInfo = bindMap.get(`UpperArm.${side}`);
  const lInfo = bindMap.get(`LowerArm.${side}`);
  const hInfo = bindMap.get(`Hand.${side}`);
  if (!uInfo || !lInfo || !hInfo) return null;

  const uBone = uInfo.bone;
  const lBone = lInfo.bone;
  const hBone = hInfo.bone;

  // Reset arm chain to bind local pose so we measure clean bone lengths & rest hinge frame
  // under the already-posed spine & clavicle.
  uBone.quaternion.copy(uInfo.bindLocalQuat);
  lBone.quaternion.copy(lInfo.bindLocalQuat);
  hBone.quaternion.copy(hInfo.bindLocalQuat);
  scene.updateMatrixWorld(true);

  const S = new THREE.Vector3();
  const E0 = new THREE.Vector3();
  const W0 = new THREE.Vector3();
  uBone.getWorldPosition(S);
  lBone.getWorldPosition(E0);
  hBone.getWorldPosition(W0);

  const L1 = S.distanceTo(E0);
  const L2 = E0.distanceTo(W0);
  if (L1 < 1e-4 || L2 < 1e-4) return null;

  const parentWorldQ = new THREE.Quaternion();
  if (uBone.parent) {
    uBone.parent.getWorldQuaternion(parentWorldQ).normalize();
  }
  const uWorldBindCur = new THREE.Quaternion();
  uBone.getWorldQuaternion(uWorldBindCur).normalize();

  // Compute target wrist & elbow pole in scene space (scaled from human-meter units to rig units)
  const Wtgt = charVecToScene(wristTargetChar, isVrm0, new THREE.Vector3());
  Wtgt.multiplyScalar(unitScale);
  Wtgt.y += hipWorldBaseY;

  const Ptgt = charVecToScene(elbowPoleChar, isVrm0, new THREE.Vector3());
  Ptgt.multiplyScalar(unitScale);
  Ptgt.y += hipWorldBaseY;

  const toWrist = Wtgt.clone().sub(S);
  const rawDist = toWrist.length();
  const minDist = Math.abs(L1 - L2) + 0.02 * unitScale;
  const maxDist = (L1 + L2) * 0.992;
  const d = THREE.MathUtils.clamp(rawDist, minDist, maxDist);
  const uDir =
    rawDist > 1e-5
      ? toWrist.normalize()
      : new THREE.Vector3(side === 'R' ? 1 : -1, -0.5, 0).normalize();

  const cosA = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const a = L1 * cosA;
  const h = L1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));

  // Orthonormal bend direction pointing toward elbowPoleChar
  const bendDir = Ptgt.clone().sub(S).addScaledVector(uDir, -Ptgt.clone().sub(S).dot(uDir));
  if (bendDir.lengthSq() < 1e-6) {
    bendDir.set(0, -1, 0).addScaledVector(uDir, uDir.y);
  }
  bendDir.normalize();

  const Etgt = S.clone().addScaledVector(uDir, a).addScaledVector(bendDir, h);
  const d1Tgt = Etgt.clone().sub(S).normalize();
  const d2Tgt = S.clone().addScaledVector(uDir, d).sub(Etgt).normalize();

  // Bind forearm flexion frame under current clavicle:
  // Flexing LowerArm forward moves wrist toward character Forward (`fwdBind`),
  // so rest hinge axis = d1Cur x fwdBind (works uniformly for both R (+U) and L (-U)).
  const d1Cur = E0.clone().sub(S).normalize();
  const clavDeltaQ = uWorldBindCur.clone().multiply(uInfo.worldBindQuatInv);
  const fwdBind = charVecToScene([0, 0, 1], isVrm0, new THREE.Vector3())
    .applyQuaternion(clavDeltaQ)
    .normalize();
  const zCur = new THREE.Vector3().crossVectors(d1Cur, fwdBind);
  if (zCur.lengthSq() < 1e-5) {
    zCur.set(0, side === 'R' ? 1 : -1, 0).applyQuaternion(clavDeltaQ);
  }
  zCur.normalize();

  // Target hinge axis (`bendDir x uDir` matches `d1Tgt x d2Tgt` for both R (+U) and L (-U))
  const zTgt = new THREE.Vector3().crossVectors(bendDir, uDir).normalize();

  buildOrthonormalBasis(d1Cur, zCur, _m1);
  buildOrthonormalBasis(d1Tgt, zTgt, _m2);
  const mDelta1 = _m2.clone().multiply(_m1.clone().transpose());
  const qDelta1 = new THREE.Quaternion().setFromRotationMatrix(mDelta1).normalize();

  const uTargetWorldQ = qDelta1.multiply(uWorldBindCur).normalize();
  const uLocalQ = parentWorldQ.clone().invert().multiply(uTargetWorldQ).normalize();
  uBone.quaternion.copy(uLocalQ);
  scene.updateMatrixWorld(true);

  // Measure actual forearm direction after rotating UpperArm, then bend LowerArm onto d2Tgt
  const Ecur = new THREE.Vector3();
  const Wcur = new THREE.Vector3();
  lBone.getWorldPosition(Ecur);
  hBone.getWorldPosition(Wcur);
  const d2Cur = Wcur.clone().sub(Ecur).normalize();

  const lCurWorldQ = new THREE.Quaternion();
  lBone.getWorldQuaternion(lCurWorldQ).normalize();

  const qDelta2 = new THREE.Quaternion().setFromUnitVectors(d2Cur, d2Tgt);
  let lTargetWorldQ = qDelta2.multiply(lCurWorldQ).normalize();

  // Distribute forearm pronation/supination twist along the forearm axis (`d2Tgt`) before solving
  // wrist flexion, so the forearm + gauntlet rotate cleanly instead of twisting the wrist >100 deg.
  if (bladeDirChar && bladeLocalDir) {
    lBone.quaternion.copy(uTargetWorldQ.clone().invert().multiply(lTargetWorldQ).normalize());
    hBone.quaternion.copy(hInfo.bindLocalQuat);
    scene.updateMatrixWorld(true);
    const hPreWorldQ = new THREE.Quaternion();
    hBone.getWorldQuaternion(hPreWorldQ).normalize();
    const preBladeWorld = bladeLocalDir.clone().applyQuaternion(hPreWorldQ).normalize();
    const tgtBladeWorld = charVecToScene(bladeDirChar, isVrm0, _v4).normalize();

    const curPerp = preBladeWorld.clone().addScaledVector(d2Tgt, -preBladeWorld.dot(d2Tgt));
    const tgtPerp = tgtBladeWorld.clone().addScaledVector(d2Tgt, -tgtBladeWorld.dot(d2Tgt));
    if (curPerp.lengthSq() > 0.04 && tgtPerp.lengthSq() > 0.04) {
      curPerp.normalize();
      tgtPerp.normalize();
      const cosRoll = THREE.MathUtils.clamp(curPerp.dot(tgtPerp), -1, 1);
      const sinRoll = _v1.crossVectors(curPerp, tgtPerp).dot(d2Tgt);
      const rawRoll = Math.atan2(sinRoll, cosRoll);
      const forearmRoll = THREE.MathUtils.clamp(rawRoll * 0.68, -1.55, 1.55);
      const qRoll = new THREE.Quaternion().setFromAxisAngle(d2Tgt, forearmRoll);
      lTargetWorldQ = qRoll.multiply(lTargetWorldQ).normalize();
    }
  }

  const lLocalQ = uTargetWorldQ.clone().invert().multiply(lTargetWorldQ).normalize();
  lBone.quaternion.copy(lLocalQ);
  scene.updateMatrixWorld(true);

  const hNeutralWorldQ = new THREE.Quaternion();
  hBone.getWorldQuaternion(hNeutralWorldQ).normalize();

  let hLocalQ: THREE.Quaternion;
  if (bladeDirChar && bladeLocalDir) {
    const curBladeWorld = bladeLocalDir.clone().applyQuaternion(hNeutralWorldQ).normalize();
    const tgtBladeWorld = charVecToScene(bladeDirChar, isVrm0, _v4).normalize();
    const qBladeAlign = new THREE.Quaternion().setFromUnitVectors(curBladeWorld, tgtBladeWorld);
    const hTargetWorldQ = qBladeAlign.multiply(hNeutralWorldQ).normalize();
    hLocalQ = lTargetWorldQ.clone().invert().multiply(hTargetWorldQ).normalize();
  } else {
    hLocalQ = hInfo.bindLocalQuat.clone();
  }

  return {
    upperArmQ: [uLocalQ.x, uLocalQ.y, uLocalQ.z, uLocalQ.w],
    lowerArmQ: [lLocalQ.x, lLocalQ.y, lLocalQ.z, lLocalQ.w],
    handQ: [hLocalQ.x, hLocalQ.y, hLocalQ.z, hLocalQ.w],
  };
}

function buildIKSwordClip(
  name: string,
  duration: number,
  keyframes: SwordPoseKeyframe[],
  scene: THREE.Object3D,
  bindMap: Map<string, BoneBindInfo>
): THREE.AnimationClip {
  const isVrm0 = /^J_Bip_C_Hips$/i.test(bindMap.get('Hips')?.bone.name ?? '');
  const hInfoR = bindMap.get('Hand.R');
  const hInfoL = bindMap.get('Hand.L');
  const bladeLocalDir = getBladeLocalDir(hInfoR?.bone.name ?? '');

  // Save ALL bind transforms so posing `scene` during clip generation never leaves dirty state
  const saved = new Map<THREE.Bone, { pos: THREE.Vector3; quat: THREE.Quaternion }>();
  for (const info of bindMap.values()) {
    if (!saved.has(info.bone)) {
      saved.set(info.bone, {
        pos: info.bone.position.clone(),
        quat: info.bone.quaternion.clone(),
      });
    }
    info.bone.quaternion.copy(info.bindLocalQuat);
  }
  const hipsInfo = bindMap.get('Hips');
  let hipWorldBaseY = 0.98;
  let rigUnitScale = 1;
  if (hipsInfo) {
    hipsInfo.bone.position.copy(hipsInfo.hipsRestPos);
    scene.updateMatrixWorld(true);
    const hipWPos = new THREE.Vector3();
    hipsInfo.bone.getWorldPosition(hipWPos);
    const footBone = bindMap.get('Foot.L')?.bone ?? bindMap.get('Foot.R')?.bone;
    if (footBone) {
      const footWPos = new THREE.Vector3();
      footBone.getWorldPosition(footWPos);
      const pelvisHeight = Math.max(0.1, hipWPos.y - footWPos.y);
      rigUnitScale = pelvisHeight / 0.88;
      hipWorldBaseY = footWPos.y;
    } else {
      rigUnitScale = 1 / hipsInfo.hipsUnitScale;
      hipWorldBaseY = 0;
    }
  }

  const fkBoneNames = new Set<string>();
  keyframes.forEach((kf) => Object.keys(kf.pose).forEach((b) => fkBoneNames.add(b)));

  const times = keyframes.map((kf) => kf.time);
  const fkTrackValues = new Map<string, number[]>();
  fkBoneNames.forEach((b) => fkTrackValues.set(b, []));

  const ikUpperArmR: number[] = [];
  const ikLowerArmR: number[] = [];
  const ikHandR: number[] = [];
  const ikUpperArmL: number[] = [];
  const ikLowerArmL: number[] = [];
  const ikHandL: number[] = [];
  const hipsPosValues: number[] = [];

  for (const kf of keyframes) {
    // Reset all skeleton bones to bind before applying this keyframe's FK poses
    for (const info of bindMap.values()) {
      info.bone.quaternion.copy(info.bindLocalQuat);
    }
    if (hipsInfo) {
      const forwardSign = isVrm0 ? -1 : 1;
      hipsInfo.bone.position.set(
        hipsInfo.hipsRestPos.x,
        hipsInfo.hipsRestPos.y + kf.hipsOffsetY * hipsInfo.hipsUnitScale,
        hipsInfo.hipsRestPos.z + forwardSign * (kf.hipsOffsetZ ?? 0) * hipsInfo.hipsUnitScale
      );
      hipsPosValues.push(
        hipsInfo.bone.position.x,
        hipsInfo.bone.position.y,
        hipsInfo.bone.position.z
      );
    }

    for (const boneName of fkBoneNames) {
      const info = bindMap.get(boneName);
      if (!info) continue;
      const rot = kf.pose[boneName] ?? [0, 0, 0];
      charDeltaQuaternion(info, rot[0], rot[1], rot[2], _q1);
      info.bone.quaternion.copy(_q1);
      fkTrackValues.get(boneName)!.push(_q1.x, _q1.y, _q1.z, _q1.w);
    }

    scene.updateMatrixWorld(true);

    const ikR = solveArmFrame(
      'R',
      scene,
      bindMap,
      isVrm0,
      hipWorldBaseY,
      rigUnitScale,
      kf.wristTarget,
      kf.elbowPole,
      kf.bladeDir,
      bladeLocalDir
    );
    if (ikR) {
      ikUpperArmR.push(...ikR.upperArmQ);
      ikLowerArmR.push(...ikR.lowerArmQ);
      ikHandR.push(...ikR.handQ);
    }

    const ikL = solveArmFrame(
      'L',
      scene,
      bindMap,
      isVrm0,
      hipWorldBaseY,
      rigUnitScale,
      kf.leftWristTarget,
      kf.leftElbowPole,
      null,
      null
    );
    if (ikL) {
      ikUpperArmL.push(...ikL.upperArmQ);
      ikLowerArmL.push(...ikL.lowerArmQ);
      ikHandL.push(...ikL.handQ);
    }
  }

  // Restore exact original bone transforms
  for (const [bone, orig] of saved.entries()) {
    bone.position.copy(orig.pos);
    bone.quaternion.copy(orig.quat);
  }
  scene.updateMatrixWorld(true);

  const tracks: THREE.KeyframeTrack[] = [];
  for (const boneName of fkBoneNames) {
    const info = bindMap.get(boneName);
    const vals = fkTrackValues.get(boneName);
    if (info && vals && vals.length === times.length * 4) {
      tracks.push(new THREE.QuaternionKeyframeTrack(`${info.bone.name}.quaternion`, times, vals));
    }
  }

  const uInfoR = bindMap.get('UpperArm.R');
  const lInfoR = bindMap.get('LowerArm.R');
  if (uInfoR && ikUpperArmR.length === times.length * 4) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${uInfoR.bone.name}.quaternion`, times, ikUpperArmR));
  }
  if (lInfoR && ikLowerArmR.length === times.length * 4) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${lInfoR.bone.name}.quaternion`, times, ikLowerArmR));
  }
  if (hInfoR && ikHandR.length === times.length * 4) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${hInfoR.bone.name}.quaternion`, times, ikHandR));
  }

  const uInfoL = bindMap.get('UpperArm.L');
  const lInfoL = bindMap.get('LowerArm.L');
  if (uInfoL && ikUpperArmL.length === times.length * 4) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${uInfoL.bone.name}.quaternion`, times, ikUpperArmL));
  }
  if (lInfoL && ikLowerArmL.length === times.length * 4) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${lInfoL.bone.name}.quaternion`, times, ikLowerArmL));
  }
  if (hInfoL && ikHandL.length === times.length * 4) {
    tracks.push(new THREE.QuaternionKeyframeTrack(`${hInfoL.bone.name}.quaternion`, times, ikHandL));
  }

  if (hipsInfo && hipsPosValues.length === times.length * 3) {
    tracks.push(new THREE.VectorKeyframeTrack(`${hipsInfo.bone.name}.position`, times, hipsPosValues));
  }

  return new THREE.AnimationClip(name, duration, tracks);
}

/**
 * Builds the 5 sword-combat clips (`CombatIdle`, `Attack1`..`Attack4`, `Attack`)
 * using dual-arm anatomical 2-bone IK so both arms and the blade articulate naturally.
 */
export function buildSwordComboClips(
  scene: THREE.Object3D,
  bindMap: Map<string, BoneBindInfo>,
  _armDown: number
): THREE.AnimationClip[] {
  void _armDown;

  // Predatory low athletic combat stance (aggressive crouch, forward torso poise)
  const readyStance = (breath = 0): SwordPoseKeyframe => ({
    time: 0,
    hipsOffsetY: -0.10 + breath * 0.015,
    wristTarget: [0.25, 0.90 + breath * 0.016, 0.34],
    elbowPole: [0.40, 0.78, -0.08],
    bladeDir: [-0.14, 0.44, 0.88],
    leftWristTarget: [-0.24, 0.88 + breath * 0.014, 0.22],
    leftElbowPole: [-0.38, 0.80, -0.10],
    pose: {
      Hips: [0.12, -0.22, 0],
      Torso: [0.14 + breath * 0.02, 0.1, 0],
      MidTorso: [0.09, 0.08, 0],
      Chest: [0.08, 0.1, 0],
      Head: [-0.12, -0.06, 0],
      'Clavicle.R': [0, 0.08, 0.04],
      'Clavicle.L': [0, -0.06, -0.04],
      'UpperLeg.L': [-0.42, 0.08, 0.07],
      'LowerLeg.L': [0.70, 0, 0],
      'Foot.L': [-0.22, 0, 0],
      'UpperLeg.R': [0.32, -0.16, -0.08],
      'LowerLeg.R': [0.48, 0, 0],
      'Foot.R': [0.14, 0, 0],
    },
  });

  const combatIdleClip = buildIKSwordClip(
    'CombatIdle',
    1.8,
    [readyStance(0), { ...readyStance(1), time: 0.9 }, { ...readyStance(0), time: 1.8 }],
    scene,
    bindMap
  );

  // ATTACK 1 — Predatory Cross Cleave (0.36s)
  const attack1Keyframes: SwordPoseKeyframe[] = [
    readyStance(0),
    {
      time: 0.07,
      hipsOffsetY: -0.12,
      wristTarget: [0.50, 1.42, 0.02],
      elbowPole: [0.62, 1.12, -0.28],
      bladeDir: [0.56, 0.66, -0.46],
      leftWristTarget: [-0.24, 1.0, 0.36],
      leftElbowPole: [-0.44, 0.84, -0.08],
      pose: {
        Hips: [0.14, -0.38, 0],
        Torso: [0.14, -0.26, 0],
        MidTorso: [0.10, -0.22, 0],
        Chest: [0.10, -0.22, 0],
        Head: [-0.08, 0.38, 0],
        'Clavicle.R': [0, -0.18, 0.16],
        'Clavicle.L': [0, 0.08, -0.05],
        'UpperLeg.L': [-0.48, 0.08, 0.07],
        'LowerLeg.L': [0.76, 0, 0],
        'UpperLeg.R': [0.38, -0.16, -0.08],
        'LowerLeg.R': [0.48, 0, 0],
      },
    },
    {
      time: 0.145,
      hipsOffsetY: -0.16,
      wristTarget: [0.18, 1.12, 0.64],
      elbowPole: [0.50, 0.92, 0.06],
      bladeDir: [0.22, 0.22, 0.95],
      leftWristTarget: [-0.36, 0.88, 0.02],
      leftElbowPole: [-0.46, 0.84, -0.24],
      pose: {
        Hips: [0.18, 0.12, 0],
        Torso: [0.22, 0.12, 0],
        MidTorso: [0.16, 0.08, 0],
        Chest: [0.15, 0.06, 0],
        Head: [-0.14, -0.08, 0],
        'Clavicle.R': [0, 0.10, 0.04],
        'Clavicle.L': [0, -0.10, -0.04],
        'UpperLeg.L': [-0.62, 0.06, 0.07],
        'LowerLeg.L': [0.94, 0, 0],
        'Foot.L': [-0.24, 0, 0],
        'UpperLeg.R': [0.48, -0.14, -0.08],
        'LowerLeg.R': [0.36, 0, 0],
      },
    },
    {
      time: 0.225,
      hipsOffsetY: -0.15,
      wristTarget: [-0.36, 0.84, 0.48],
      elbowPole: [0.20, 0.78, 0.16],
      bladeDir: [-0.82, -0.24, 0.52],
      leftWristTarget: [-0.42, 0.86, -0.18],
      leftElbowPole: [-0.48, 0.88, -0.32],
      pose: {
        Hips: [0.16, 0.36, 0],
        Torso: [0.22, 0.26, 0],
        MidTorso: [0.15, 0.22, 0],
        Chest: [0.16, 0.24, 0],
        Head: [-0.14, -0.34, 0],
        'Clavicle.R': [0, 0.26, -0.05],
        'Clavicle.L': [0, -0.16, -0.04],
        'UpperLeg.L': [-0.60, 0.06, 0.07],
        'LowerLeg.L': [0.92, 0, 0],
        'Foot.L': [-0.24, 0, 0],
        'UpperLeg.R': [0.46, -0.14, -0.08],
        'LowerLeg.R': [0.34, 0, 0],
      },
    },
    { ...readyStance(0), time: 0.36 },
  ];

  const attack1Clip = buildIKSwordClip('Attack1', 0.36, attack1Keyframes, scene, bindMap);
  const attackAliasClip = attack1Clip.clone();
  attackAliasClip.name = 'Attack';

  // ATTACK 2 — Rising Rip Slash (0.38s)
  const attack2Keyframes: SwordPoseKeyframe[] = [
    {
      time: 0,
      hipsOffsetY: -0.15,
      wristTarget: [-0.34, 0.84, 0.44],
      elbowPole: [0.18, 0.76, 0.1],
      bladeDir: [-0.8, -0.35, 0.48],
      leftWristTarget: [-0.38, 0.86, -0.14],
      leftElbowPole: [-0.48, 0.88, -0.3],
      pose: {
        Hips: [0.16, 0.34, 0],
        Torso: [0.2, 0.24, 0],
        MidTorso: [0.14, 0.2, 0],
        Chest: [0.14, 0.22, 0],
        Head: [-0.12, -0.32, 0],
        'Clavicle.R': [0, 0.24, -0.04],
        'Clavicle.L': [0, -0.14, -0.04],
        'UpperLeg.L': [-0.46, 0.06, 0.06],
        'LowerLeg.L': [0.7, 0, 0],
        'UpperLeg.R': [0.36, -0.14, -0.06],
        'LowerLeg.R': [0.42, 0, 0],
      },
    },
    {
      time: 0.075,
      hipsOffsetY: -0.17,
      wristTarget: [-0.38, 0.78, 0.38],
      elbowPole: [0.14, 0.72, -0.06],
      bladeDir: [-0.86, -0.4, 0.3],
      leftWristTarget: [-0.4, 0.88, -0.16],
      leftElbowPole: [-0.48, 0.9, -0.32],
      pose: {
        Hips: [0.16, 0.42, 0],
        Torso: [0.18, 0.28, 0],
        MidTorso: [0.12, 0.24, 0],
        Chest: [0.12, 0.26, 0],
        Head: [-0.1, -0.38, 0],
        'Clavicle.R': [0, 0.26, -0.05],
        'Clavicle.L': [0, -0.16, -0.04],
        'UpperLeg.L': [0.2, 0.06, 0.06],
        'LowerLeg.L': [0.4, 0, 0],
        'UpperLeg.R': [-0.48, -0.14, -0.06],
        'LowerLeg.R': [0.74, 0, 0],
      },
    },
    {
      time: 0.155,
      hipsOffsetY: -0.12,
      wristTarget: [0.16, 1.12, 0.62],
      elbowPole: [0.46, 0.86, 0.1],
      bladeDir: [0.14, 0.2, 0.96],
      leftWristTarget: [-0.3, 0.96, 0.2],
      leftElbowPole: [-0.46, 0.88, -0.18],
      pose: {
        Hips: [0.14, -0.08, 0],
        Torso: [0.16, -0.1, 0],
        MidTorso: [0.08, -0.06, 0],
        Chest: [0.06, -0.02, 0],
        Head: [-0.08, 0.06, 0],
        'Clavicle.R': [0, 0.06, 0.08],
        'UpperLeg.L': [-0.42, 0.06, 0.06],
        'LowerLeg.L': [0.66, 0, 0],
        'UpperLeg.R': [0.24, -0.12, -0.06],
        'LowerLeg.R': [0.38, 0, 0],
      },
    },
    {
      time: 0.245,
      hipsOffsetY: -0.08,
      wristTarget: [0.48, 1.52, 0.4],
      elbowPole: [0.58, 1.08, -0.06],
      bladeDir: [0.62, 0.66, 0.42],
      leftWristTarget: [-0.26, 1.04, 0.36],
      leftElbowPole: [-0.44, 0.88, -0.1],
      pose: {
        Hips: [0.12, -0.34, 0],
        Torso: [0.08, -0.26, 0],
        MidTorso: [0.02, -0.22, 0],
        Chest: [-0.02, -0.22, 0],
        Head: [-0.04, 0.36, 0],
        'Clavicle.R': [0, -0.18, 0.16],
        'UpperLeg.L': [-0.48, 0.06, 0.06],
        'LowerLeg.L': [0.72, 0, 0],
        'UpperLeg.R': [0.36, -0.16, -0.06],
        'LowerLeg.R': [0.34, 0, 0],
      },
    },
    { ...readyStance(0), time: 0.38 },
  ];

  const attack2Clip = buildIKSwordClip('Attack2', 0.38, attack2Keyframes, scene, bindMap);

  // ATTACK 3 — Low Crescent Sweep (0.46s)
  const attack3Keyframes: SwordPoseKeyframe[] = [
    {
      time: 0,
      hipsOffsetY: -0.13,
      wristTarget: [0.52, 1.0, 0.02],
      elbowPole: [0.6, 0.86, -0.26],
      bladeDir: [0.86, 0.04, -0.5],
      leftWristTarget: [-0.14, 0.98, 0.36],
      leftElbowPole: [-0.38, 0.84, -0.1],
      pose: {
        Hips: [0.14, -0.48, 0],
        Torso: [0.14, -0.3, 0],
        MidTorso: [0.1, -0.24, 0],
        Chest: [0.1, -0.26, 0],
        Head: [-0.06, 0.42, 0],
        'Clavicle.R': [0, -0.18, 0.1],
        'UpperLeg.L': [-0.48, 0.08, 0.08],
        'LowerLeg.L': [0.76, 0, 0],
        'UpperLeg.R': [0.38, -0.14, -0.08],
        'LowerLeg.R': [0.52, 0, 0],
      },
    },
    {
      time: 0.115,
      hipsOffsetY: -0.16,
      wristTarget: [0.42, 1.0, 0.48],
      elbowPole: [0.56, 0.86, -0.08],
      bladeDir: [0.66, 0.0, 0.75],
      leftWristTarget: [-0.28, 0.96, 0.24],
      leftElbowPole: [-0.46, 0.88, -0.18],
      pose: {
        Hips: [0.18, 0.06, 0],
        Torso: [0.22, 0.1, -0.05],
        MidTorso: [0.14, 0.08, 0],
        Chest: [0.14, 0.1, 0],
        Head: [-0.12, -0.08, 0],
        'Clavicle.R': [0, 0.1, 0.04],
        'UpperLeg.L': [-0.58, 0.06, 0.08],
        'LowerLeg.L': [0.9, 0, 0],
        'UpperLeg.R': [0.44, -0.14, -0.08],
        'LowerLeg.R': [0.4, 0, 0],
      },
    },
    {
      time: 0.23,
      hipsOffsetY: -0.155,
      wristTarget: [0.06, 0.98, 0.64],
      elbowPole: [0.44, 0.86, 0.14],
      bladeDir: [-0.16, 0.02, 0.98],
      leftWristTarget: [-0.38, 0.92, -0.08],
      leftElbowPole: [-0.48, 0.88, -0.28],
      pose: {
        Hips: [0.18, 0.34, 0],
        Torso: [0.22, 0.26, -0.05],
        MidTorso: [0.14, 0.22, 0],
        Chest: [0.14, 0.26, 0],
        Head: [-0.12, -0.3, 0],
        'Clavicle.R': [0, 0.22, -0.03],
        'UpperLeg.L': [-0.62, 0.06, 0.08],
        'LowerLeg.L': [0.94, 0, 0],
        'UpperLeg.R': [0.48, -0.14, -0.08],
        'LowerLeg.R': [0.36, 0, 0],
      },
    },
    {
      time: 0.33,
      hipsOffsetY: -0.14,
      wristTarget: [-0.38, 0.96, 0.44],
      elbowPole: [0.2, 0.84, 0.16],
      bladeDir: [-0.9, 0.04, 0.44],
      leftWristTarget: [-0.42, 0.88, -0.2],
      leftElbowPole: [-0.5, 0.88, -0.34],
      pose: {
        Hips: [0.16, 0.48, 0],
        Torso: [0.2, 0.32, 0],
        MidTorso: [0.12, 0.26, 0],
        Chest: [0.12, 0.28, 0],
        Head: [-0.1, -0.38, 0],
        'Clavicle.R': [0, 0.28, -0.05],
        'UpperLeg.L': [-0.56, 0.06, 0.08],
        'LowerLeg.L': [0.84, 0, 0],
        'UpperLeg.R': [0.42, -0.14, -0.08],
        'LowerLeg.R': [0.4, 0, 0],
      },
    },
    { ...readyStance(0), time: 0.46 },
  ];

  const attack3Clip = buildIKSwordClip('Attack3', 0.46, attack3Keyframes, scene, bindMap);

  // ATTACK 4 — Leaping Arcane Breaker Finisher (0.62s)
  const attack4Keyframes: SwordPoseKeyframe[] = [
    {
      time: 0,
      hipsOffsetY: -0.12,
      wristTarget: [0.24, 1.2, 0.3],
      elbowPole: [0.48, 0.96, -0.04],
      bladeDir: [0.15, 0.92, 0.36],
      leftWristTarget: [0.02, 1.18, 0.3],
      leftElbowPole: [-0.38, 0.94, 0.04],
      pose: {
        Hips: [0.12, -0.12, 0],
        Torso: [0.08, 0, 0],
        MidTorso: [0.06, 0, 0],
        Chest: [0.04, 0, 0],
        Head: [-0.04, 0.04, 0],
        'Clavicle.R': [0, -0.02, 0.14],
        'UpperLeg.L': [-0.46, 0.06, 0.06],
        'LowerLeg.L': [0.74, 0, 0],
        'UpperLeg.R': [0.34, -0.14, -0.06],
        'LowerLeg.R': [0.48, 0, 0],
      },
    },
    {
      // Athletic forward leap apex
      time: 0.16,
      hipsOffsetY: 0.24,
      wristTarget: [0.14, 2.02, 0.12],
      elbowPole: [0.44, 1.66, 0.28],
      bladeDir: [0.04, 0.78, -0.62],
      leftWristTarget: [-0.02, 1.96, 0.14],
      leftElbowPole: [-0.4, 1.62, 0.28],
      pose: {
        Hips: [0.08, -0.08, 0],
        Torso: [-0.14, 0, 0],
        MidTorso: [-0.14, 0, 0],
        Chest: [-0.16, -0.02, 0],
        Head: [0.16, 0, 0],
        'Clavicle.R': [0, -0.04, 0.28],
        'Clavicle.L': [0, 0.04, -0.24],
        'UpperLeg.L': [-0.32, 0.06, 0.06],
        'LowerLeg.L': [0.64, 0, 0],
        'UpperLeg.R': [0.22, -0.14, -0.06],
        'LowerLeg.R': [0.48, 0, 0],
      },
    },
    {
      time: 0.25,
      hipsOffsetY: -0.06,
      wristTarget: [0.12, 1.24, 0.58],
      elbowPole: [0.44, 1.02, 0.16],
      bladeDir: [0.02, 0.34, 0.94],
      leftWristTarget: [-0.14, 1.18, 0.44],
      leftElbowPole: [-0.42, 0.98, 0.08],
      pose: {
        Hips: [0.18, 0.08, 0],
        Torso: [0.24, 0.06, 0],
        MidTorso: [0.16, 0.04, 0],
        Chest: [0.18, 0.04, 0],
        Head: [-0.14, -0.02, 0],
        'Clavicle.R': [0, 0.08, 0.1],
        'UpperLeg.L': [-0.58, 0.06, 0.07],
        'LowerLeg.L': [0.9, 0, 0],
        'UpperLeg.R': [0.48, -0.12, -0.07],
        'LowerLeg.R': [0.36, 0, 0],
      },
    },
    {
      time: 0.35,
      hipsOffsetY: -0.18,
      wristTarget: [0.06, 0.72, 0.62],
      elbowPole: [0.38, 0.92, 0.12],
      bladeDir: [-0.06, -0.48, 0.87],
      leftWristTarget: [-0.36, 0.82, -0.1],
      leftElbowPole: [-0.48, 0.94, -0.28],
      pose: {
        Hips: [0.22, 0.14, 0],
        Torso: [0.30, 0.1, 0],
        MidTorso: [0.22, 0.08, 0],
        Chest: [0.22, 0.08, 0],
        Head: [-0.2, -0.06, 0],
        'Clavicle.R': [0, 0.18, -0.05],
        'Clavicle.L': [0, -0.12, -0.05],
        'UpperLeg.L': [-0.68, 0.06, 0.08],
        'LowerLeg.L': [1.02, 0, 0],
        'Foot.L': [-0.24, 0, 0],
        'UpperLeg.R': [0.54, -0.12, -0.08],
        'LowerLeg.R': [0.34, 0, 0],
      },
    },
    {
      time: 0.45,
      hipsOffsetY: -0.18,
      wristTarget: [0.06, 0.72, 0.62],
      elbowPole: [0.38, 0.92, 0.12],
      bladeDir: [-0.06, -0.48, 0.87],
      leftWristTarget: [-0.38, 0.82, -0.12],
      leftElbowPole: [-0.48, 0.94, -0.28],
      pose: {
        Hips: [0.22, 0.16, 0],
        Torso: [0.30, 0.1, 0],
        MidTorso: [0.22, 0.08, 0],
        Chest: [0.22, 0.08, 0],
        Head: [-0.18, -0.06, 0],
        'Clavicle.R': [0, 0.18, -0.05],
        'Clavicle.L': [0, -0.12, -0.05],
        'UpperLeg.L': [-0.68, 0.06, 0.08],
        'LowerLeg.L': [1.02, 0, 0],
        'UpperLeg.R': [0.54, -0.12, -0.08],
        'LowerLeg.R': [0.36, 0, 0],
      },
    },
    { ...readyStance(0), time: 0.62 },
  ];

  const attack4Clip = buildIKSwordClip('Attack4', 0.62, attack4Keyframes, scene, bindMap);

  // ── FLASH ASSAULT CLIP 1: FlashDash (0.22s low explosive sprint-crouch dash with sword drawn low) ──
  const flashDashKeyframes: SwordPoseKeyframe[] = [
    { ...readyStance(0), time: 0 },
    {
      time: 0.08,
      hipsOffsetY: -0.22,
      hipsOffsetZ: 0.16,
      wristTarget: [0.34, 0.72, -0.18],
      elbowPole: [0.46, 0.78, -0.35],
      bladeDir: [0.32, -0.08, -0.94],
      leftWristTarget: [-0.22, 0.94, 0.42],
      leftElbowPole: [-0.36, 0.86, 0.05],
      pose: {
        Hips: [0.24, -0.32, 0],
        Torso: [0.34, 0.16, 0],
        MidTorso: [0.24, 0.12, 0],
        Chest: [0.22, 0.12, 0],
        Head: [-0.36, 0.06, 0],
        'UpperLeg.L': [-0.72, 0.06, 0.08],
        'LowerLeg.L': [1.05, 0, 0],
        'Foot.L': [-0.26, 0, 0],
        'UpperLeg.R': [0.58, -0.1, -0.08],
        'LowerLeg.R': [0.46, 0, 0],
      },
    },
    {
      time: 0.22,
      hipsOffsetY: -0.18,
      hipsOffsetZ: 0.18,
      wristTarget: [0.38, 0.82, 0.12],
      elbowPole: [0.48, 0.86, -0.22],
      bladeDir: [0.78, 0.04, -0.62],
      leftWristTarget: [-0.28, 0.92, 0.34],
      leftElbowPole: [-0.4, 0.85, -0.06],
      pose: {
        Hips: [0.2, -0.45, 0],
        Torso: [0.28, 0.18, 0],
        MidTorso: [0.18, 0.16, 0],
        Chest: [0.16, 0.18, 0],
        Head: [-0.28, 0.08, 0],
        'UpperLeg.L': [-0.62, 0.08, 0.08],
        'LowerLeg.L': [0.92, 0, 0],
        'UpperLeg.R': [0.48, -0.12, -0.08],
        'LowerLeg.R': [0.42, 0, 0],
      },
    },
  ];
  const flashDashClip = buildIKSwordClip('FlashDash', 0.22, flashDashKeyframes, scene, bindMap);

  // ── FLASH ASSAULT CLIP 2: FlashSlashH (0.26s rapid horizontal right-to-left cross flash) ──
  const flashSlashHKeyframes: SwordPoseKeyframe[] = [
    {
      time: 0,
      hipsOffsetY: -0.16,
      hipsOffsetZ: 0.1,
      wristTarget: [0.48, 0.96, 0.06],
      elbowPole: [0.56, 0.88, -0.26],
      bladeDir: [0.95, 0.06, -0.28],
      leftWristTarget: [-0.32, 0.92, 0.2],
      leftElbowPole: [-0.44, 0.84, -0.1],
      pose: {
        Hips: [0.16, -0.52, 0],
        Torso: [0.18, -0.22, 0],
        MidTorso: [0.12, -0.16, 0],
        Chest: [0.12, -0.14, 0],
        Head: [-0.14, 0.42, 0],
        'UpperLeg.L': [-0.48, 0.08, 0.08],
        'LowerLeg.L': [0.78, 0, 0],
        'UpperLeg.R': [0.4, -0.12, -0.08],
        'LowerLeg.R': [0.52, 0, 0],
      },
    },
    {
      time: 0.11,
      hipsOffsetY: -0.14,
      hipsOffsetZ: 0.15,
      wristTarget: [0.04, 1.0, 0.56],
      elbowPole: [0.36, 0.9, 0.04],
      bladeDir: [0.06, 0.06, 0.99],
      leftWristTarget: [-0.38, 0.9, 0.04],
      leftElbowPole: [-0.48, 0.82, -0.2],
      pose: {
        Hips: [0.16, 0.18, 0],
        Torso: [0.22, 0.16, 0],
        MidTorso: [0.16, 0.14, 0],
        Chest: [0.14, 0.18, 0],
        Head: [-0.16, -0.24, 0],
        'UpperLeg.L': [-0.56, 0.08, 0.08],
        'LowerLeg.L': [0.88, 0, 0],
        'UpperLeg.R': [0.44, -0.12, -0.08],
        'LowerLeg.R': [0.46, 0, 0],
      },
    },
    {
      time: 0.26,
      hipsOffsetY: -0.14,
      hipsOffsetZ: 0.08,
      wristTarget: [-0.48, 0.98, 0.18],
      elbowPole: [-0.12, 0.92, 0.14],
      bladeDir: [-0.94, 0.08, 0.32],
      leftWristTarget: [-0.4, 0.88, -0.12],
      leftElbowPole: [-0.5, 0.84, -0.28],
      pose: {
        Hips: [0.14, 0.56, 0],
        Torso: [0.18, 0.28, 0],
        MidTorso: [0.12, 0.22, 0],
        Chest: [0.1, 0.24, 0],
        Head: [-0.12, -0.48, 0],
        'UpperLeg.L': [-0.52, 0.08, 0.08],
        'LowerLeg.L': [0.82, 0, 0],
        'UpperLeg.R': [0.42, -0.12, -0.08],
        'LowerLeg.R': [0.48, 0, 0],
      },
    },
  ];
  const flashSlashHClip = buildIKSwordClip('FlashSlashH', 0.26, flashSlashHKeyframes, scene, bindMap);

  // ── FLASH ASSAULT CLIP 3: FlashDiag (0.28s 35deg rising gale diagonal strike) ──
  const flashDiagKeyframes: SwordPoseKeyframe[] = [
    {
      time: 0,
      hipsOffsetY: -0.16,
      hipsOffsetZ: 0.06,
      wristTarget: [-0.36, 0.72, 0.22],
      elbowPole: [-0.05, 0.78, 0.04],
      bladeDir: [-0.74, -0.44, 0.5],
      leftWristTarget: [-0.36, 0.9, -0.08],
      leftElbowPole: [-0.48, 0.85, -0.24],
      pose: {
        Hips: [0.16, 0.48, 0],
        Torso: [0.2, 0.24, 0],
        MidTorso: [0.14, 0.18, 0],
        Chest: [0.12, 0.2, 0],
        Head: [-0.14, -0.36, 0],
        'UpperLeg.L': [-0.54, 0.08, 0.08],
        'LowerLeg.L': [0.86, 0, 0],
        'UpperLeg.R': [0.44, -0.12, -0.08],
        'LowerLeg.R': [0.46, 0, 0],
      },
    },
    {
      time: 0.13,
      hipsOffsetY: -0.08,
      hipsOffsetZ: 0.14,
      wristTarget: [0.16, 1.18, 0.5],
      elbowPole: [0.42, 0.96, 0.04],
      bladeDir: [0.22, 0.58, 0.78],
      leftWristTarget: [-0.32, 0.96, 0.14],
      leftElbowPole: [-0.45, 0.84, -0.16],
      pose: {
        Hips: [0.06, -0.12, 0],
        Torso: [0.04, -0.08, 0],
        MidTorso: [0.02, -0.06, 0],
        Chest: [0.0, -0.08, 0],
        Head: [-0.04, 0.12, 0],
        'UpperLeg.L': [-0.4, 0.08, 0.07],
        'LowerLeg.L': [0.64, 0, 0],
        'UpperLeg.R': [0.3, -0.14, -0.08],
        'LowerLeg.R': [0.44, 0, 0],
      },
    },
    {
      time: 0.28,
      hipsOffsetY: -0.04,
      hipsOffsetZ: 0.1,
      wristTarget: [0.46, 1.44, 0.2],
      elbowPole: [0.54, 1.12, -0.12],
      bladeDir: [0.68, 0.66, 0.3],
      leftWristTarget: [-0.34, 0.9, 0.1],
      leftElbowPole: [-0.46, 0.82, -0.18],
      pose: {
        Hips: [-0.02, -0.44, 0],
        Torso: [-0.08, -0.22, 0],
        MidTorso: [-0.06, -0.18, 0],
        Chest: [-0.06, -0.2, 0],
        Head: [0.06, 0.36, 0],
        'UpperLeg.L': [-0.34, 0.08, 0.07],
        'LowerLeg.L': [0.54, 0, 0],
        'UpperLeg.R': [0.26, -0.14, -0.08],
        'LowerLeg.R': [0.38, 0, 0],
      },
    },
  ];
  const flashDiagClip = buildIKSwordClip('FlashDiag', 0.28, flashDiagKeyframes, scene, bindMap);

  // ── FLASH ASSAULT CLIP 4: FlashThrust (0.44s coiled backdraw -> explosive straight piercing lunge) ──
  const flashThrustKeyframes: SwordPoseKeyframe[] = [
    {
      time: 0,
      hipsOffsetY: -0.14,
      hipsOffsetZ: -0.1,
      wristTarget: [0.34, 0.92, -0.06],
      elbowPole: [0.48, 0.9, -0.34],
      bladeDir: [0.02, 0.04, 0.99],
      leftWristTarget: [-0.26, 0.96, 0.34],
      leftElbowPole: [-0.4, 0.88, -0.04],
      pose: {
        Hips: [0.14, -0.48, 0],
        Torso: [0.16, -0.2, 0],
        MidTorso: [0.1, -0.16, 0],
        Chest: [0.08, -0.18, 0],
        Head: [-0.12, 0.38, 0],
        'UpperLeg.L': [-0.4, 0.08, 0.08],
        'LowerLeg.L': [0.76, 0, 0],
        'UpperLeg.R': [0.44, -0.12, -0.08],
        'LowerLeg.R': [0.56, 0, 0],
      },
    },
    {
      time: 0.12,
      hipsOffsetY: -0.2,
      hipsOffsetZ: -0.14,
      wristTarget: [0.3, 0.88, -0.12],
      elbowPole: [0.46, 0.86, -0.38],
      bladeDir: [0.0, 0.04, 1.0],
      leftWristTarget: [-0.24, 0.94, 0.38],
      leftElbowPole: [-0.4, 0.86, -0.04],
      pose: {
        Hips: [0.18, -0.54, 0],
        Torso: [0.22, -0.22, 0],
        MidTorso: [0.14, -0.18, 0],
        Chest: [0.1, -0.18, 0],
        Head: [-0.16, 0.44, 0],
        'UpperLeg.L': [-0.46, 0.08, 0.08],
        'LowerLeg.L': [0.84, 0, 0],
        'UpperLeg.R': [0.5, -0.12, -0.08],
        'LowerLeg.R': [0.64, 0, 0],
      },
    },
    {
      time: 0.22,
      hipsOffsetY: -0.18,
      hipsOffsetZ: 0.28,
      wristTarget: [0.06, 1.02, 0.82],
      elbowPole: [0.34, 0.94, 0.18],
      bladeDir: [0.0, 0.02, 1.0],
      leftWristTarget: [-0.38, 0.88, -0.24],
      leftElbowPole: [-0.5, 0.86, -0.36],
      pose: {
        Hips: [0.22, -0.18, 0],
        Torso: [0.28, 0.1, 0],
        MidTorso: [0.2, 0.1, 0],
        Chest: [0.18, 0.12, 0],
        Head: [-0.22, 0.04, 0],
        'UpperLeg.L': [-0.74, 0.06, 0.08],
        'LowerLeg.L': [1.08, 0, 0],
        'Foot.L': [-0.28, 0, 0],
        'UpperLeg.R': [0.62, -0.12, -0.08],
        'LowerLeg.R': [0.26, 0, 0],
      },
    },
    {
      time: 0.34,
      hipsOffsetY: -0.16,
      hipsOffsetZ: 0.24,
      wristTarget: [0.06, 1.02, 0.78],
      elbowPole: [0.34, 0.94, 0.18],
      bladeDir: [0.0, 0.02, 1.0],
      leftWristTarget: [-0.36, 0.88, -0.2],
      leftElbowPole: [-0.48, 0.86, -0.34],
      pose: {
        Hips: [0.2, -0.14, 0],
        Torso: [0.24, 0.08, 0],
        MidTorso: [0.18, 0.08, 0],
        Chest: [0.16, 0.1, 0],
        Head: [-0.18, 0.04, 0],
        'UpperLeg.L': [-0.68, 0.06, 0.08],
        'LowerLeg.L': [0.98, 0, 0],
        'UpperLeg.R': [0.54, -0.12, -0.08],
        'LowerLeg.R': [0.3, 0, 0],
      },
    },
    { ...readyStance(0), time: 0.44 },
  ];
  const flashThrustClip = buildIKSwordClip('FlashThrust', 0.44, flashThrustKeyframes, scene, bindMap);

  // ── ATOMIC SWORD SIGN (1.9s rapid 1s Cid Kagenou blade seal + compression stillness) ──
  const signStanceBase: SwordPoseKeyframe['pose'] = {
    Hips: [0.04, -0.06, 0],
    Torso: [0.04, 0.04, 0],
    MidTorso: [0.03, 0.03, 0],
    Chest: [0.02, 0.04, 0],
    Head: [0.02, -0.04, 0],
    'Clavicle.R': [0, 0.06, 0.03],
    'Clavicle.L': [0, -0.05, -0.04],
    'UpperLeg.L': [-0.14, 0.05, 0.06],
    'LowerLeg.L': [0.24, 0, 0],
    'Foot.L': [-0.08, 0, 0],
    'UpperLeg.R': [0.10, -0.08, -0.06],
    'LowerLeg.R': [0.18, 0, 0],
    'Foot.R': [0.06, 0, 0],
  };

  const atomicSignKeyframes: SwordPoseKeyframe[] = [
    { ...readyStance(0), time: 0 },
    // 1. Raise blade cleanly in front-right above eye level (forearm forward-up, blade upright-outward)
    {
      time: 0.18,
      hipsOffsetY: -0.02,
      wristTarget: [0.22, 1.36, 0.34],
      elbowPole: [0.36, 1.12, 0.08],
      bladeDir: [0.22, 0.86, -0.46],
      leftWristTarget: [-0.28, 0.90, 0.14],
      leftElbowPole: [-0.42, 0.96, -0.14],
      pose: { ...signStanceBase, Torso: [-0.04, 0.04, 0], Head: [-0.12, 0, 0] },
    },
    // 2. Carve full 360-degree glowing circle ABOVE & IN FRONT of him with <35 deg wrist flexion
    {
      time: 0.33,
      hipsOffsetY: -0.02,
      wristTarget: [-0.02, 1.38, 0.36],
      elbowPole: [0.28, 1.14, 0.16],
      bladeDir: [-0.74, 0.56, -0.37],
      leftWristTarget: [-0.30, 0.90, 0.12],
      leftElbowPole: [-0.42, 0.96, -0.14],
      pose: { ...signStanceBase, Torso: [-0.05, 0.10, 0], Head: [-0.14, 0.06, 0] },
    },
    {
      time: 0.48,
      hipsOffsetY: -0.02,
      wristTarget: [0.10, 1.44, 0.24],
      elbowPole: [0.34, 1.16, 0.04],
      bladeDir: [0.06, 0.88, -0.47],
      leftWristTarget: [-0.30, 0.88, 0.12],
      leftElbowPole: [-0.42, 0.96, -0.14],
      pose: { ...signStanceBase, Torso: [-0.06, 0.0, 0], Head: [-0.16, 0, 0] },
    },
    {
      time: 0.62,
      hipsOffsetY: -0.02,
      wristTarget: [0.28, 1.36, 0.32],
      elbowPole: [0.42, 1.12, 0.04],
      bladeDir: [0.80, 0.44, -0.41],
      leftWristTarget: [-0.30, 0.88, 0.12],
      leftElbowPole: [-0.42, 0.96, -0.14],
      pose: { ...signStanceBase, Torso: [-0.04, -0.10, 0], Head: [-0.14, -0.06, 0] },
    },
    {
      time: 0.75,
      hipsOffsetY: -0.02,
      wristTarget: [0.22, 1.36, 0.34],
      elbowPole: [0.38, 1.12, 0.08],
      bladeDir: [0.20, 0.72, 0.66],
      leftWristTarget: [-0.28, 0.92, 0.16],
      leftElbowPole: [-0.42, 0.94, -0.12],
      pose: { ...signStanceBase, Torso: [-0.04, 0.04, 0], Head: [-0.10, 0, 0] },
    },
    // 3. Decisive diagonal slash DOWN towards his RIGHT side (+X) with composed low sabre guard
    {
      time: 0.96,
      hipsOffsetY: -0.06,
      wristTarget: [0.36, 0.86, 0.14],
      elbowPole: [0.44, 1.04, -0.08],
      bladeDir: [0.32, -0.22, 0.92],
      leftWristTarget: [-0.30, 0.88, 0.12],
      leftElbowPole: [-0.42, 0.96, -0.14],
      pose: {
        ...signStanceBase,
        Torso: [0.08, -0.22, 0],
        Chest: [0.06, -0.18, 0],
        Head: [0.04, 0.12, 0],
      },
    },
    // 4. Composed Shadow stillness at right side while Honeycomb Dome forms (0.96 -> 1.90s)
    {
      time: 1.90,
      hipsOffsetY: -0.06,
      wristTarget: [0.36, 0.86, 0.14],
      elbowPole: [0.44, 1.04, -0.08],
      bladeDir: [0.32, -0.22, 0.92],
      leftWristTarget: [-0.30, 0.88, 0.12],
      leftElbowPole: [-0.42, 0.96, -0.14],
      pose: {
        ...signStanceBase,
        Torso: [0.08, -0.20, 0],
        Chest: [0.06, -0.16, 0],
        Head: [0.04, 0.10, 0],
      },
    },
  ];
  const atomicSignClip = buildIKSwordClip('AtomicSign', 1.9, atomicSignKeyframes, scene, bindMap);

  // ── ATOMIC RELEASE (2.0s decisive release slash -> composed aftermath) ──────
  const atomicReleaseKeyframes: SwordPoseKeyframe[] = [
    { ...atomicSignKeyframes[atomicSignKeyframes.length - 1], time: 0 },
    {
      time: 0.14,
      hipsOffsetY: -0.08,
      wristTarget: [0.06, 1.18, 0.28],
      elbowPole: [0.28, 1.04, -0.02],
      bladeDir: [-0.82, 0.44, -0.36],
      leftWristTarget: [-0.34, 0.94, 0.10],
      leftElbowPole: [-0.44, 0.92, -0.16],
      pose: { ...signStanceBase, Torso: [0.08, -0.26, 0], Chest: [0.06, -0.22, 0] },
    },
    {
      time: 0.32,
      hipsOffsetY: -0.10,
      hipsOffsetZ: 0.14,
      wristTarget: [0.52, 1.12, 0.14],
      elbowPole: [0.42, 1.00, -0.16],
      bladeDir: [0.22, 0.14, 0.96],
      leftWristTarget: [-0.48, 1.00, -0.04],
      leftElbowPole: [-0.50, 0.92, -0.22],
      pose: {
        ...signStanceBase,
        Torso: [-0.08, 0.30, 0],
        Chest: [-0.06, 0.26, 0],
        Head: [-0.10, -0.16, 0],
        'UpperLeg.L': [-0.36, 0.06, 0.08],
        'LowerLeg.L': [0.56, 0, 0],
        'UpperLeg.R': [0.24, -0.10, -0.08],
        'LowerLeg.R': [0.24, 0, 0],
      },
    },
    {
      time: 1.45,
      hipsOffsetY: -0.08,
      wristTarget: [0.50, 1.06, 0.08],
      elbowPole: [0.38, 0.96, -0.16],
      bladeDir: [0.22, 0.18, 0.96],
      leftWristTarget: [-0.42, 0.94, -0.02],
      leftElbowPole: [-0.46, 0.88, -0.20],
      pose: { ...signStanceBase, Torso: [-0.04, 0.16, 0], Head: [-0.06, -0.08, 0] },
    },
    { ...readyStance(0), time: 2.0 },
  ];
  const atomicReleaseClip = buildIKSwordClip('AtomicRelease', 2.0, atomicReleaseKeyframes, scene, bindMap);

  // ── ATOMIC AIR HOVER POSE (Blood-Moon Poster Sovereign Levitation Pose while flying) ──
  // Arms spread symmetrically ~38° downward-outward, thin slime sword extending cleanly
  // forward-outward at natural wrist alignment, legs together vertically with pointed toes & tucked chin.
  const airHoverPoseBase: SwordPoseKeyframe['pose'] = {
    Hips: [-0.02, 0, 0],
    Torso: [-0.03, 0, 0],
    MidTorso: [-0.02, 0, 0],
    Chest: [-0.04, 0, 0],
    Head: [0.11, 0, 0],
    'Clavicle.R': [0, 0.04, -0.06],
    'Clavicle.L': [0, -0.04, 0.06],
    'UpperLeg.L': [-0.05, 0.02, -0.03],
    'LowerLeg.L': [0.12, 0, 0],
    'Foot.L': [0.46, 0, 0],
    'UpperLeg.R': [0.06, -0.02, 0.03],
    'LowerLeg.R': [0.24, 0, 0],
    'Foot.R': [0.50, 0, 0],
  };

  const atomicAirSignKeyframes: SwordPoseKeyframe[] = [
    {
      time: 0,
      hipsOffsetY: 0.04,
      wristTarget: [0.40, 0.98, 0.06],
      elbowPole: [0.30, 1.12, -0.12],
      bladeDir: [0.12, -0.34, 0.93],
      leftWristTarget: [-0.40, 0.98, 0.06],
      leftElbowPole: [-0.30, 1.12, -0.12],
      pose: airHoverPoseBase,
    },
    // Smooth weightless ascent into iconic Blood-Moon outstretched ~38° silhouette
    {
      time: 0.38,
      hipsOffsetY: 0.16,
      wristTarget: [0.44, 0.94, 0.08],
      elbowPole: [0.32, 1.12, -0.14],
      bladeDir: [0.10, -0.30, 0.95],
      leftWristTarget: [-0.44, 0.94, 0.08],
      leftElbowPole: [-0.32, 1.12, -0.14],
      pose: airHoverPoseBase,
    },
    {
      time: 1.05,
      hipsOffsetY: 0.21,
      wristTarget: [0.46, 0.93, 0.08],
      elbowPole: [0.32, 1.12, -0.14],
      bladeDir: [0.10, -0.28, 0.95],
      leftWristTarget: [-0.46, 0.93, 0.08],
      leftElbowPole: [-0.32, 1.12, -0.14],
      pose: { ...airHoverPoseBase, Head: [0.13, 0, 0] },
    },
    {
      time: 1.90,
      hipsOffsetY: 0.22,
      wristTarget: [0.45, 0.92, 0.08],
      elbowPole: [0.32, 1.12, -0.14],
      bladeDir: [0.10, -0.28, 0.95],
      leftWristTarget: [-0.45, 0.92, 0.08],
      leftElbowPole: [-0.32, 1.12, -0.14],
      pose: { ...airHoverPoseBase, Head: [0.14, 0, 0] },
    },
  ];
  const atomicAirSignClip = buildIKSwordClip('AtomicAirSign', 1.9, atomicAirSignKeyframes, scene, bindMap);

  const atomicAirReleaseKeyframes: SwordPoseKeyframe[] = [
    { ...atomicAirSignKeyframes[atomicAirSignKeyframes.length - 1], time: 0 },
    {
      time: 0.22,
      hipsOffsetY: 0.26,
      wristTarget: [0.50, 0.96, 0.08],
      elbowPole: [0.34, 1.12, -0.14],
      bladeDir: [0.14, -0.22, 0.96],
      leftWristTarget: [-0.50, 0.96, 0.08],
      leftElbowPole: [-0.34, 1.12, -0.14],
      pose: {
        ...airHoverPoseBase,
        Torso: [-0.08, 0, 0],
        Chest: [-0.10, 0, 0],
        Head: [0.06, 0, 0],
      },
    },
    {
      time: 1.50,
      hipsOffsetY: 0.20,
      wristTarget: [0.46, 0.94, 0.08],
      elbowPole: [0.32, 1.12, -0.14],
      bladeDir: [0.10, -0.28, 0.95],
      leftWristTarget: [-0.46, 0.94, 0.08],
      leftElbowPole: [-0.32, 1.12, -0.14],
      pose: airHoverPoseBase,
    },
    {
      time: 2.0,
      hipsOffsetY: 0.06,
      wristTarget: [0.36, 1.00, 0.12],
      elbowPole: [0.28, 1.10, -0.14],
      bladeDir: [0.12, -0.34, 0.93],
      leftWristTarget: [-0.36, 1.00, 0.12],
      leftElbowPole: [-0.28, 1.10, -0.14],
      pose: airHoverPoseBase,
    },
  ];
  const atomicAirReleaseClip = buildIKSwordClip('AtomicAirRelease', 2.0, atomicAirReleaseKeyframes, scene, bindMap);

  return [
    combatIdleClip,
    attack1Clip,
    attack2Clip,
    attack3Clip,
    attack4Clip,
    attackAliasClip,
    flashDashClip,
    flashSlashHClip,
    flashDiagClip,
    flashThrustClip,
    atomicSignClip,
    atomicReleaseClip,
    atomicAirSignClip,
    atomicAirReleaseClip,
  ];
}

export interface LeftArmBookHoldPose {
  shoulderBone?: THREE.Bone;
  shoulderQuat?: THREE.Quaternion;
  upperArmBone: THREE.Bone;
  lowerArmBone: THREE.Bone;
  handBone: THREE.Bone;
  upperQuat: THREE.Quaternion;
  lowerQuat: THREE.Quaternion;
  handQuat: THREE.Quaternion;
}

/**
 * Computes anatomical 2-bone IK local quaternions so the character's left hand holds
 * an open Grimoire comfortably at low-chest / solar-plexus height, overriding any
 * Mixamo clavicle lift cleanly. Restores all bind transforms before returning.
 */
export function solveLeftArmBookHold(
  scene: THREE.Object3D,
  bindMap: Map<string, BoneBindInfo>
): LeftArmBookHoldPose | null {
  const cInfo = bindMap.get('Clavicle.L');
  const uInfo = bindMap.get('UpperArm.L');
  const lInfo = bindMap.get('LowerArm.L');
  const hInfo = bindMap.get('Hand.L');
  if (!uInfo || !lInfo || !hInfo) return null;

  const saved = new Map<THREE.Bone, { pos: THREE.Vector3; quat: THREE.Quaternion }>();
  for (const info of bindMap.values()) {
    if (!saved.has(info.bone)) {
      saved.set(info.bone, {
        pos: info.bone.position.clone(),
        quat: info.bone.quaternion.clone(),
      });
    }
  }

  // Neutralize any mounted parent/world transform (e.g. Player modelRef Math.PI rotation)
  // so world-space IK positions & directions evaluate strictly in model bind space.
  const origParent = scene.parent;
  const origPos = scene.position.clone();
  const origQuat = scene.quaternion.clone();
  const origScale = scene.scale.clone();

  try {
    scene.parent = null;
    scene.position.set(0, 0, 0);
    scene.quaternion.identity();
    scene.scale.set(1, 1, 1);

    for (const info of bindMap.values()) {
      info.bone.quaternion.copy(info.bindLocalQuat);
    }

    const isVrm0 = Boolean(uInfo.isVrm0);
    const hipsInfo = bindMap.get('Hips');
    let hipWorldBaseY = 0.98;
    let rigUnitScale = 1;
    if (hipsInfo) {
      hipsInfo.bone.position.copy(hipsInfo.hipsRestPos);
      scene.updateMatrixWorld(true);
      const hipWPos = new THREE.Vector3();
      hipsInfo.bone.getWorldPosition(hipWPos);
      const footBone = bindMap.get('Foot.L')?.bone ?? bindMap.get('Foot.R')?.bone;
      if (footBone) {
        const footWPos = new THREE.Vector3();
        footBone.getWorldPosition(footWPos);
        rigUnitScale = Math.max(0.1, hipWPos.y - footWPos.y) / 0.88;
        hipWorldBaseY = footWPos.y;
      } else {
        rigUnitScale = 1 / hipsInfo.hipsUnitScale;
        hipWorldBaseY = 0;
      }
    } else {
      scene.updateMatrixWorld(true);
    }

    // Gently slope left clavicle down & slightly forward before solving 2-bone IK
    // so the shoulder looks naturally relaxed rather than boxy/T-posed.
    const relaxedShoulderQ = cInfo
      ? charDeltaQuaternion(cInfo, 0, 0.06, -0.14)
      : undefined;
    if (cInfo && relaxedShoulderQ) {
      cInfo.bone.quaternion.copy(relaxedShoulderQ);
      scene.updateMatrixWorld(true);
    }

    // Natural ~90deg tucked-elbow reading posture at front-left solar plexus / chest
    const ik = solveArmFrame(
      'L',
      scene,
      bindMap,
      isVrm0,
      hipWorldBaseY,
      rigUnitScale,
      [-0.15, 1.08, 0.26],
      [-0.24, 0.82, -0.06],
      null,
      null
    );

    let result: LeftArmBookHoldPose | null = null;
    if (ik) {
      const upperQuat = new THREE.Quaternion(...ik.upperArmQ);
      const lowerQuat = new THREE.Quaternion(...ik.lowerArmQ);

      uInfo.bone.quaternion.copy(upperQuat);
      lInfo.bone.quaternion.copy(lowerQuat);
      hInfo.bone.quaternion.copy(hInfo.bindLocalQuat);
      scene.updateMatrixWorld(true);

      const lowerWorldQ = new THREE.Quaternion();
      lInfo.bone.getWorldQuaternion(lowerWorldQ).normalize();
      const handWorldQ = new THREE.Quaternion();
      hInfo.bone.getWorldQuaternion(handWorldQ).normalize();

      const curPalmWorld = new THREE.Vector3(0, -1, 0).applyQuaternion(handWorldQ).normalize();
      const tgtPalmWorld = charVecToScene([0.16, 0.88, -0.44], isVrm0, new THREE.Vector3()).normalize();
      const qAlign = new THREE.Quaternion().setFromUnitVectors(curPalmWorld, tgtPalmWorld);
      const desiredHandWorldQ = qAlign.multiply(handWorldQ).normalize();
      const handQuat = lowerWorldQ.clone().invert().multiply(desiredHandWorldQ).normalize();

      result = {
        shoulderBone: cInfo?.bone,
        shoulderQuat: relaxedShoulderQ,
        upperArmBone: uInfo.bone,
        lowerArmBone: lInfo.bone,
        handBone: hInfo.bone,
        upperQuat,
        lowerQuat,
        handQuat,
      };
    }

    return result;
  } finally {
    for (const [bone, orig] of saved.entries()) {
      bone.position.copy(orig.pos);
      bone.quaternion.copy(orig.quat);
    }
    scene.parent = origParent;
    scene.position.copy(origPos);
    scene.quaternion.copy(origQuat);
    scene.scale.copy(origScale);
    scene.updateMatrixWorld(true);
  }
}

export interface ArmFlickKeyPose {
  shoulderQuat?: THREE.Quaternion;
  upperQuat: THREE.Quaternion;
  lowerQuat: THREE.Quaternion;
  handQuat: THREE.Quaternion;
}

export interface SingleSideFlickPoseSet {
  shoulderBone?: THREE.Bone;
  upperArmBone: THREE.Bone;
  lowerArmBone: THREE.Bone;
  handBone: THREE.Bone;
  chestBone?: THREE.Bone;
  chestGlanceQuat?: THREE.Quaternion;
  headBone?: THREE.Bone;
  headGlanceQuat?: THREE.Quaternion;
  primed: ArmFlickKeyPose;
  flicked: ArmFlickKeyPose;
}

export interface CharacterFingerFlickPoses {
  R: SingleSideFlickPoseSet | null;
  L: SingleSideFlickPoseSet | null;
}

/**
 * Precomputes anatomical 2-bone IK + palm twist + subtle upper-body glance quaternions
 * for the stylish Grimoire finger-flick summon ('R' when empty-handed, 'L' when sword is held).
 */
export function solveFingerFlickPoses(
  scene: THREE.Object3D,
  bindMap: Map<string, BoneBindInfo>
): CharacterFingerFlickPoses {
  const saved = new Map<THREE.Bone, { pos: THREE.Vector3; quat: THREE.Quaternion }>();
  for (const info of bindMap.values()) {
    if (!saved.has(info.bone)) {
      saved.set(info.bone, {
        pos: info.bone.position.clone(),
        quat: info.bone.quaternion.clone(),
      });
    }
  }

  const origParent = scene.parent;
  const origPos = scene.position.clone();
  const origQuat = scene.quaternion.clone();
  const origScale = scene.scale.clone();

  try {
    scene.parent = null;
    scene.position.set(0, 0, 0);
    scene.quaternion.identity();
    scene.scale.set(1, 1, 1);

    const resetBind = () => {
      for (const info of bindMap.values()) {
        info.bone.quaternion.copy(info.bindLocalQuat);
      }
    };
    resetBind();

    const sampleArm = bindMap.get('UpperArm.R') ?? bindMap.get('UpperArm.L');
    const isVrm0 = Boolean(sampleArm?.isVrm0);
    const hipsInfo = bindMap.get('Hips');
    let hipWorldBaseY = 0.98;
    let rigUnitScale = 1;
    if (hipsInfo) {
      hipsInfo.bone.position.copy(hipsInfo.hipsRestPos);
      scene.updateMatrixWorld(true);
      const hipWPos = new THREE.Vector3();
      hipsInfo.bone.getWorldPosition(hipWPos);
      const footBone = bindMap.get('Foot.L')?.bone ?? bindMap.get('Foot.R')?.bone;
      if (footBone) {
        const footWPos = new THREE.Vector3();
        footBone.getWorldPosition(footWPos);
        rigUnitScale = Math.max(0.1, hipWPos.y - footWPos.y) / 0.88;
        hipWorldBaseY = footWPos.y;
      } else {
        rigUnitScale = 1 / hipsInfo.hipsUnitScale;
        hipWorldBaseY = 0;
      }
    } else {
      scene.updateMatrixWorld(true);
    }

    const chestInfo = bindMap.get('Chest') ?? bindMap.get('MidTorso');
    const headInfo = bindMap.get('Head');

    const solveSide = (side: 'R' | 'L'): SingleSideFlickPoseSet | null => {
      const cInfo = bindMap.get(`Clavicle.${side}`);
      const uInfo = bindMap.get(`UpperArm.${side}`);
      const lInfo = bindMap.get(`LowerArm.${side}`);
      const hInfo = bindMap.get(`Hand.${side}`);
      if (!uInfo || !lInfo || !hInfo) return null;

      const s = side === 'R' ? 1 : -1;

      const solveKey = (
        shoulderEuler: [number, number, number],
        wristChar: Vec3Tuple,
        elbowChar: Vec3Tuple,
        palmNormalChar: Vec3Tuple,
        wristCockZ: number
      ): ArmFlickKeyPose | null => {
        resetBind();
        if (hipsInfo) hipsInfo.bone.position.copy(hipsInfo.hipsRestPos);
        const shoulderQuat = cInfo
          ? charDeltaQuaternion(cInfo, shoulderEuler[0], shoulderEuler[1], shoulderEuler[2])
          : undefined;
        if (cInfo && shoulderQuat) {
          cInfo.bone.quaternion.copy(shoulderQuat);
        }
        scene.updateMatrixWorld(true);

        const ik = solveArmFrame(
          side,
          scene,
          bindMap,
          isVrm0,
          hipWorldBaseY,
          rigUnitScale,
          wristChar,
          elbowChar,
          null,
          null
        );
        if (!ik) return null;

        const upperQuat = new THREE.Quaternion(...ik.upperArmQ);
        const lowerQuat = new THREE.Quaternion(...ik.lowerArmQ);
        uInfo.bone.quaternion.copy(upperQuat);
        lInfo.bone.quaternion.copy(lowerQuat);
        hInfo.bone.quaternion.copy(hInfo.bindLocalQuat);
        scene.updateMatrixWorld(true);

        const lowerWorldQ = new THREE.Quaternion();
        lInfo.bone.getWorldQuaternion(lowerWorldQ).normalize();
        const handWorldQ = new THREE.Quaternion();
        hInfo.bone.getWorldQuaternion(handWorldQ).normalize();

        const curPalmWorld = new THREE.Vector3(0, -1, 0).applyQuaternion(handWorldQ).normalize();
        const tgtPalmWorld = charVecToScene(palmNormalChar, isVrm0, new THREE.Vector3()).normalize();
        const qAlign = new THREE.Quaternion().setFromUnitVectors(curPalmWorld, tgtPalmWorld);
        const desiredHandWorldQ = qAlign.multiply(handWorldQ).normalize();
        const handQuat = lowerWorldQ.clone().invert().multiply(desiredHandWorldQ).normalize();

        // Crisp wrist cock / pronation-supination snap so the hand whip is visibly sharp
        const cockQ = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(wristCockZ * 0.55, 0, wristCockZ, 'XYZ')
        );
        handQuat.multiply(cockQ).normalize();

        return {
          shoulderQuat,
          upperQuat,
          lowerQuat,
          handQuat,
        };
      };

      // 1. Primed Pinch Pose: hand raised near upper chest/collarbone, wrist cocked inward
      const primed = solveKey(
        [0, -s * 0.08, -s * 0.08],
        [s * 0.24, 1.35, 0.34],
        [s * 0.3, 0.98, 0.08],
        [-s * 0.52, 0.62, 0.58],
        s * 0.34
      );

      // 2. Snapped Flick Pose: sharp outward-upward wrist whip toward spatial distortion point
      const flicked = solveKey(
        [0, s * 0.06, -s * 0.03],
        [s * 0.39, 1.44, 0.43],
        [s * 0.34, 1.03, 0.14],
        [s * 0.34, 0.54, 0.77],
        -s * 0.38
      );

      if (!primed || !flicked) return null;

      const chestGlanceQuat = chestInfo
        ? charDeltaQuaternion(chestInfo, -0.04, -s * 0.11, 0)
        : undefined;
      const headGlanceQuat = headInfo
        ? charDeltaQuaternion(headInfo, 0.03, -s * 0.16, 0)
        : undefined;

      return {
        shoulderBone: cInfo?.bone,
        upperArmBone: uInfo.bone,
        lowerArmBone: lInfo.bone,
        handBone: hInfo.bone,
        chestBone: chestInfo?.bone,
        chestGlanceQuat,
        headBone: headInfo?.bone,
        headGlanceQuat,
        primed,
        flicked,
      };
    };

    return {
      R: solveSide('R'),
      L: solveSide('L'),
    };
  } finally {
    for (const [bone, orig] of saved.entries()) {
      bone.position.copy(orig.pos);
      bone.quaternion.copy(orig.quat);
    }
    scene.parent = origParent;
    scene.position.copy(origPos);
    scene.quaternion.copy(origQuat);
    scene.scale.copy(origScale);
    scene.updateMatrixWorld(true);
  }
}
