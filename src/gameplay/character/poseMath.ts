import * as THREE from 'three';

/**
 * Shared pose math for hand-authored skeletal clips.
 * A "character-space delta" Euler rotates a bone relative to its bind orientation,
 * expressed in character axes (X right-ish, Y up, Z forward for +Z rigs; VRM 0.0
 * rigs face -Z so X/Z components are conjugated).
 */
export interface BoneBindInfo {
  bone: THREE.Bone;
  bindLocalQuat: THREE.Quaternion;
  worldBindQuat: THREE.Quaternion;
  worldBindQuatInv: THREE.Quaternion;
  hipsRestPos: THREE.Vector3;
  hipsUnitScale: number;
  isVrm0?: boolean;
}

export type PoseSpec = Record<string, [number, number, number]>;

const _euler = new THREE.Euler();
const _charQ = new THREE.Quaternion();

export function charDeltaQuaternion(
  info: BoneBindInfo,
  rx: number,
  ry: number,
  rz: number,
  out = new THREE.Quaternion()
): THREE.Quaternion {
  const isVrm0 = Boolean(info.isVrm0);
  _euler.set(isVrm0 ? -rx : rx, ry, isVrm0 ? -rz : rz, 'XYZ');
  _charQ.setFromEuler(_euler);
  out.copy(info.worldBindQuatInv).multiply(_charQ).multiply(info.worldBindQuat);
  return out.premultiply(info.bindLocalQuat).normalize();
}

export function charDeltaQuat(
  info: BoneBindInfo,
  rx: number,
  ry: number,
  rz: number
): [number, number, number, number] {
  const q = charDeltaQuaternion(info, rx, ry, rz);
  return [q.x, q.y, q.z, q.w];
}
