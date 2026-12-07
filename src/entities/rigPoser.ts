import * as THREE from 'three';

const JOINT_ORDER = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
] as const;

const LIMB_CHILD: Record<string, string> = {
  LeftArm: 'LeftForeArm',
  LeftForeArm: 'LeftHand',
  RightArm: 'RightForeArm',
  RightForeArm: 'RightHand',
  LeftUpLeg: 'LeftLeg',
  LeftLeg: 'LeftFoot',
  RightUpLeg: 'RightLeg',
  RightLeg: 'RightFoot',
};

interface JointBind {
  name: string;
  node: THREE.Object3D;
  parentName: string | null;
  restLocalQuat: THREE.Quaternion;
  restLocalPos: THREE.Vector3;
  restRootQuat: THREE.Quaternion;
  restRootQuatInv: THREE.Quaternion;
  restDir: THREE.Vector3 | null;
  curRootQuat: THREE.Quaternion;
  curDeltaQuat: THREE.Quaternion;
}

export interface PoseInputState {
  speed: number;
  grounded: boolean;
  sliding: boolean;
  aiming: boolean;
  meleeActive: boolean;
  staggered: boolean;
  countdownActive: boolean;
  boosting: boolean;
}

// Preallocated scratch objects (zero per-frame heap allocations)
const _rootWorldQuat = new THREE.Quaternion();
const _rootWorldQuatInv = new THREE.Quaternion();
const _nodeWorldQuat = new THREE.Quaternion();
const _posA = new THREE.Vector3();
const _posB = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _deltaQ = new THREE.Quaternion();
const _alignQ = new THREE.Quaternion();
const _parentInvQ = new THREE.Quaternion();
const _carriedDir = new THREE.Vector3();
const _targetDir = new THREE.Vector3();
const _hipsDelta = new THREE.Quaternion();
const _chestDelta = new THREE.Quaternion();

export function normalizeJointName(raw: string): string {
  return raw.replace(/^mixamorig:/, '');
}

export function collectJointMap(root: THREE.Object3D): Map<string, THREE.Object3D> {
  const map = new Map<string, THREE.Object3D>();
  root.traverse((obj) => {
    const clean = normalizeJointName(obj.name);
    if (!map.has(clean)) {
      map.set(clean, obj);
    }
  });
  return map;
}

/**
 * Rig-agnostic directional skeletal poser.
 * Works identically on Ready Player Me human.glb and fallback articulated rigs.
 */
export class DirectionalRigPoser {
  private readonly joints = new Map<string, JointBind>();
  private readonly ordered: JointBind[] = [];

  private runPhase = 0;
  private aimBlend = 0;
  private slideBlend = 0;
  private jumpBlend = 0;
  private meleeBlend = 0;
  private staggerBlend = 0;

  constructor(root: THREE.Object3D, jointMap: Map<string, THREE.Object3D>) {
    root.updateMatrixWorld(true);
    root.getWorldQuaternion(_rootWorldQuat);
    _rootWorldQuatInv.copy(_rootWorldQuat).invert();

    for (let i = 0; i < JOINT_ORDER.length; i++) {
      const name = JOINT_ORDER[i];
      const node = jointMap.get(name);
      if (!node) continue;

      node.getWorldQuaternion(_nodeWorldQuat);
      const restRootQuat = new THREE.Quaternion().copy(_rootWorldQuatInv).multiply(_nodeWorldQuat).normalize();
      const restRootQuatInv = restRootQuat.clone().invert();

      let restDir: THREE.Vector3 | null = null;
      const childName = LIMB_CHILD[name];
      if (childName) {
        const child = jointMap.get(childName);
        if (child) {
          node.getWorldPosition(_posA);
          child.getWorldPosition(_posB);
          _posB.sub(_posA).applyQuaternion(_rootWorldQuatInv);
          if (_posB.lengthSq() > 1e-6) {
            restDir = _posB.clone().normalize();
          }
        }
      }

      const parentName = node.parent ? normalizeJointName(node.parent.name) : null;
      const bind: JointBind = {
        name,
        node,
        parentName,
        restLocalQuat: node.quaternion.clone(),
        restLocalPos: node.position.clone(),
        restRootQuat,
        restRootQuatInv,
        restDir,
        curRootQuat: restRootQuat.clone(),
        curDeltaQuat: new THREE.Quaternion(),
      };
      this.joints.set(name, bind);
      this.ordered.push(bind);
    }
  }

  private setDeltaJoint(name: string, rx: number, ry: number, rz: number): void {
    const j = this.joints.get(name);
    if (!j) return;
    _euler.set(rx, ry, rz, 'YXZ');
    _deltaQ.setFromEuler(_euler);

    const parent = j.parentName ? this.joints.get(j.parentName) : undefined;
    if (parent) {
      // Q_root = parent.curDeltaQuat * delta * restRootQuat  OR character-space delta
      // Using character-space delta relative to parent's delta keeps spine angles additive cleanly
      j.curDeltaQuat.copy(parent.curDeltaQuat).multiply(_deltaQ);
      j.curRootQuat.copy(j.curDeltaQuat).multiply(j.restRootQuat);
      _parentInvQ.copy(parent.curRootQuat).invert();
      j.node.quaternion.copy(_parentInvQ).multiply(j.curRootQuat).normalize();
    } else {
      j.curDeltaQuat.copy(_deltaQ);
      j.curRootQuat.copy(_deltaQ).multiply(j.restRootQuat);
      j.node.quaternion.copy(j.curRootQuat).normalize();
    }
  }

  private setDirJoint(
    name: string,
    anchorDelta: THREE.Quaternion,
    dx: number,
    dy: number,
    dz: number
  ): void {
    const j = this.joints.get(name);
    if (!j || !j.restDir) return;
    const parent = j.parentName ? this.joints.get(j.parentName) : undefined;
    const parentDelta = parent ? parent.curDeltaQuat : _hipsDelta;
    const parentRoot = parent ? parent.curRootQuat : j.restRootQuat;

    _carriedDir.copy(j.restDir).applyQuaternion(parentDelta).normalize();
    _targetDir.set(dx, dy, dz).normalize().applyQuaternion(anchorDelta);

    _alignQ.setFromUnitVectors(_carriedDir, _targetDir);
    j.curRootQuat.copy(_alignQ).multiply(parentDelta).multiply(j.restRootQuat).normalize();
    j.curDeltaQuat.copy(j.curRootQuat).multiply(j.restRootQuatInv);

    _parentInvQ.copy(parentRoot).invert();
    j.node.quaternion.copy(_parentInvQ).multiply(j.curRootQuat).normalize();
  }

  update(state: PoseInputState, dt: number): void {
    const blendRate = Math.min(1, dt * 14);
    const aimRate = Math.min(1, dt / 0.15);

    this.aimBlend += ((state.aiming ? 1 : 0) - this.aimBlend) * aimRate;
    this.slideBlend += ((state.sliding ? 1 : 0) - this.slideBlend) * blendRate;
    this.jumpBlend += ((!state.grounded && !state.sliding ? 1 : 0) - this.jumpBlend) * blendRate;
    this.meleeBlend += ((state.meleeActive ? 1 : 0) - this.meleeBlend) * blendRate;
    this.staggerBlend += ((state.staggered ? 1 : 0) - this.staggerBlend) * blendRate;

    const moveNorm = Math.min(1, state.speed / 12);
    if (!state.countdownActive && state.grounded && !state.sliding) {
      const freq = 1.1 + state.speed * 0.055;
      this.runPhase += freq * Math.PI * 2 * dt;
    } else if (state.countdownActive) {
      this.runPhase += 1.8 * dt;
    }

    const p = this.runPhase;
    const sL = Math.sin(p) * moveNorm;
    const sR = Math.sin(p + Math.PI) * moveNorm;

    // Spine / Hips rotations
    const baseLean = state.countdownActive ? 0.08 : (0.12 + state.speed * 0.005) * (1 - this.slideBlend);
    const lean =
      baseLean -
      this.slideBlend * 0.62 -
      this.staggerBlend * 0.35 +
      (state.boosting ? 0.14 : 0);

    const hipsYaw = sL * 0.09 * (1 - this.slideBlend);
    const chestYaw = -sL * 0.12 * (1 - this.slideBlend) + this.meleeBlend * 0.45;

    const hipsNode = this.joints.get('Hips');
    if (hipsNode) {
      const runBob = Math.abs(Math.sin(p)) * 0.045 * moveNorm;
      const slideDrop = -0.52 * this.slideBlend;
      const jumpLift = 0.08 * this.jumpBlend;
      const idleBreath = state.countdownActive ? Math.sin(p) * 0.012 : 0;
      hipsNode.node.position.set(
        hipsNode.restLocalPos.x,
        hipsNode.restLocalPos.y + runBob + slideDrop + jumpLift + idleBreath,
        hipsNode.restLocalPos.z
      );
    }

    this.setDeltaJoint('Hips', lean * 0.35, hipsYaw, 0);
    this.setDeltaJoint('Spine', lean * 0.25, chestYaw * 0.3, 0);
    this.setDeltaJoint('Spine1', lean * 0.25, chestYaw * 0.35, 0);
    this.setDeltaJoint('Spine2', lean * 0.25, chestYaw * 0.35, 0);
    this.setDeltaJoint('Neck', -lean * 0.35, -chestYaw * 0.4, 0);
    this.setDeltaJoint('Head', -lean * 0.35 + this.slideBlend * 0.38, -chestYaw * 0.4, 0);

    // Keep shoulders at rest
    this.setDeltaJoint('LeftShoulder', 0, 0, 0);
    this.setDeltaJoint('RightShoulder', 0, 0, 0);

    const hipsBind = this.joints.get('Hips');
    const chestBind = this.joints.get('Spine2');
    if (hipsBind) _hipsDelta.copy(hipsBind.curDeltaQuat);
    else _hipsDelta.identity();
    if (chestBind) _chestDelta.copy(chestBind.curDeltaQuat);
    else _chestDelta.identity();

    // --- Legs (in Hips space) ---
    const runThighL = sL * 0.74;
    const runThighR = sR * 0.74;
    const runFlexL = Math.max(0, -sL) * 1.35 + Math.max(0, sL) * 0.22;
    const runFlexR = Math.max(0, -sR) * 1.35 + Math.max(0, sR) * 0.22;

    // Blend run with jump tuck & slide forward kick
    const thighPitchL =
      runThighL * (1 - this.jumpBlend - this.slideBlend) +
      0.95 * this.jumpBlend +
      1.32 * this.slideBlend;
    const thighPitchR =
      runThighR * (1 - this.jumpBlend - this.slideBlend) +
      0.72 * this.jumpBlend +
      1.15 * this.slideBlend;

    const shinPitchL =
      (runThighL - runFlexL) * (1 - this.jumpBlend - this.slideBlend) +
      -0.85 * this.jumpBlend +
      1.05 * this.slideBlend;
    const shinPitchR =
      (runThighR - runFlexR) * (1 - this.jumpBlend - this.slideBlend) +
      -0.95 * this.jumpBlend +
      0.45 * this.slideBlend;

    this.setDirJoint(
      'LeftUpLeg',
      _hipsDelta,
      0.04,
      -Math.cos(thighPitchL),
      Math.sin(thighPitchL)
    );
    this.setDirJoint(
      'LeftLeg',
      _hipsDelta,
      0.02,
      -Math.cos(shinPitchL),
      Math.sin(shinPitchL)
    );
    this.setDirJoint(
      'RightUpLeg',
      _hipsDelta,
      -0.04,
      -Math.cos(thighPitchR),
      Math.sin(thighPitchR)
    );
    this.setDirJoint(
      'RightLeg',
      _hipsDelta,
      -0.02,
      -Math.cos(shinPitchR),
      Math.sin(shinPitchR)
    );

    // Keep feet near rest local
    const lf = this.joints.get('LeftFoot');
    if (lf) lf.node.quaternion.copy(lf.restLocalQuat);
    const rf = this.joints.get('RightFoot');
    if (rf) rf.node.quaternion.copy(rf.restLocalQuat);

    // --- Arms (in Spine2 space) ---
    // Left arm: run swing or melee punch
    const armRunL = -sL * 0.62 - this.slideBlend * 0.55;
    const foreRunL = armRunL + 1.32;
    const lxArm = 0.18 * (1 - this.meleeBlend) + 0.08 * this.meleeBlend;
    const lyArm = -Math.cos(armRunL) * (1 - this.meleeBlend) + 0.08 * this.meleeBlend;
    const lzArm = Math.sin(armRunL) * (1 - this.meleeBlend) + 0.98 * this.meleeBlend;

    const lxFore = 0.1 * (1 - this.meleeBlend) + 0.04 * this.meleeBlend;
    const lyFore = -Math.cos(foreRunL) * (1 - this.meleeBlend) + 0.08 * this.meleeBlend;
    const lzFore = Math.sin(foreRunL) * (1 - this.meleeBlend) + 0.99 * this.meleeBlend;

    this.setDirJoint('LeftArm', _chestDelta, lxArm, lyArm, lzArm);
    this.setDirJoint('LeftForeArm', _chestDelta, lxFore, lyFore, lzFore);

    // Right arm: run swing blended with weapon aim forward
    const armRunR = -sR * 0.62 - this.slideBlend * 0.35;
    const foreRunR = armRunR + 1.25;
    const rxArm = -0.18 * (1 - this.aimBlend) - 0.14 * this.aimBlend;
    const ryArm = -Math.cos(armRunR) * (1 - this.aimBlend) - 0.1 * this.aimBlend;
    const rzArm = Math.sin(armRunR) * (1 - this.aimBlend) + 0.98 * this.aimBlend;

    const rxFore = -0.1 * (1 - this.aimBlend) - 0.04 * this.aimBlend;
    const ryFore = -Math.cos(foreRunR) * (1 - this.aimBlend) + 0.02 * this.aimBlend;
    const rzFore = Math.sin(foreRunR) * (1 - this.aimBlend) + 0.99 * this.aimBlend;

    this.setDirJoint('RightArm', _chestDelta, rxArm, ryArm, rzArm);
    this.setDirJoint('RightForeArm', _chestDelta, rxFore, ryFore, rzFore);

    const lh = this.joints.get('LeftHand');
    if (lh) lh.node.quaternion.copy(lh.restLocalQuat);
    const rh = this.joints.get('RightHand');
    if (rh) rh.node.quaternion.copy(rh.restLocalQuat);
  }
}

