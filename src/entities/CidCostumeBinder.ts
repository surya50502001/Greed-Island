import * as THREE from 'three';
import type { CharacterBoneSockets } from './ModularCharacter';
import type { CanonicalBoneKey } from './ShadowOutfitBinder';

export interface CidBoundBoneGroup {
  bone: THREE.Object3D;
  group: THREE.Group;
}

export interface CidCostumeAttachmentSet {
  boneGroups: CidBoundBoneGroup[];
  dispose: () => void;
}

const EXCLUDED_IDENTITY_RE =
  /^(EyeLeft|EyeRight|Wolf3D_Head|Wolf3D_Body|Wolf3D_Outfit_Bottom|Wolf3D_Outfit_Footwear|Wolf3D_Teeth|Cid_Anime_Hair)(_Mesh)?$/i;

const CID_SOURCE_BONE_MAP: Array<{
  re: RegExp;
  cidBone: string;
  targetKey: CanonicalBoneKey;
  scaleBoost?: number;
  offsetY?: number;
  armRef?: 'L_UPPER' | 'R_UPPER' | 'L_LOWER' | 'R_LOWER';
}> = [
  { re: /Cid_Sim_Hood/i, cidBone: 'Head', targetKey: 'head', scaleBoost: 1.36, offsetY: 0.055 },
  {
    re: /Cid_(Sculpted_Collar|Collar_GoldBorder|Collar_Bead|Collar_Tassel|Throat_Diamond|Lapel_GoldTab)/i,
    cidBone: 'Spine2',
    targetKey: 'upperChest',
    scaleBoost: 1.04,
    offsetY: -0.075,
  },
  { re: /Cid_Slime_Torso/i, cidBone: 'Spine2', targetKey: 'upperChest', scaleBoost: 1.03 },
  {
    re: /Cid_(Sim_Longcoat|Waist_Sash|Waist_GoldStripe|Hip_XStrap)/i,
    cidBone: 'Hips',
    targetKey: 'hips',
    scaleBoost: 1.04,
  },
  {
    re: /Cid_(Short_CoatSleeve_L|Slime_Arm_L)/i,
    cidBone: 'LeftArm',
    targetKey: 'leftUpperArm',
    scaleBoost: 1.06,
    armRef: 'L_UPPER',
  },
  {
    re: /Cid_(Short_CoatSleeve_R|Slime_Arm_R)/i,
    cidBone: 'RightArm',
    targetKey: 'rightUpperArm',
    scaleBoost: 1.06,
    armRef: 'R_UPPER',
  },
  {
    re: /Cid_(Purple_Gauntlet_L|Arm_GoldBand_L)/i,
    cidBone: 'LeftForeArm',
    targetKey: 'leftLowerArm',
    scaleBoost: 1.06,
    armRef: 'L_LOWER',
  },
  {
    re: /Cid_(Purple_Gauntlet_R|Arm_GoldBand_R)/i,
    cidBone: 'RightForeArm',
    targetKey: 'rightLowerArm',
    scaleBoost: 1.06,
    armRef: 'R_LOWER',
  },
];

function splitGeometryByXSign(geo: THREE.BufferGeometry): {
  left: THREE.BufferGeometry | null;
  right: THREE.BufferGeometry | null;
} {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo.clone();
  const pos = nonIndexed.getAttribute('position');
  const norm = nonIndexed.getAttribute('normal');
  const uv = nonIndexed.getAttribute('uv');
  if (!pos) {
    nonIndexed.dispose();
    return { left: null, right: null };
  }

  const leftPos: number[] = [];
  const rightPos: number[] = [];
  const leftNorm: number[] = [];
  const rightNorm: number[] = [];
  const leftUv: number[] = [];
  const rightUv: number[] = [];

  for (let i = 0; i + 2 < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const dstPos = cx >= 0 ? leftPos : rightPos;
    const dstNorm = cx >= 0 ? leftNorm : rightNorm;
    const dstUv = cx >= 0 ? leftUv : rightUv;

    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      dstPos.push(pos.getX(idx), pos.getY(idx), pos.getZ(idx));
      if (norm) dstNorm.push(norm.getX(idx), norm.getY(idx), norm.getZ(idx));
      if (uv) dstUv.push(uv.getX(idx), uv.getY(idx));
    }
  }

  nonIndexed.dispose();

  const buildGeo = (p: number[], n: number[], u: number[]): THREE.BufferGeometry | null => {
    if (p.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    if (n.length === p.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    if (u.length === (p.length / 3) * 2) g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    if (!n.length) g.computeVertexNormals();
    return g;
  };

  return {
    left: buildGeo(leftPos, leftNorm, leftUv),
    right: buildGeo(rightPos, rightNorm, rightUv),
  };
}

function tuneCidMaterial(raw: THREE.Material, clonedMats: THREE.Material[]): THREE.Material {
  const mat = raw.clone();
  clonedMats.push(mat);
  mat.side = THREE.DoubleSide;
  if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    const std = mat as THREE.MeshStandardMaterial;
    std.envMapIntensity = 0.85;
    if (/Gold|Diamond/i.test(std.name)) {
      std.metalness = Math.max(std.metalness, 0.85);
      std.roughness = Math.min(std.roughness, 0.25);
    }
  }
  mat.needsUpdate = true;
  return mat;
}

/**
 * Extracts all Cid Kagenou garment meshes from `cid_shadow_costume.glb` (excluding its
 * internal Wolf3D face/hair/body) and attaches them directly to the player's own rigged
 * skeleton bones so the player's real character model remains inside the costume.
 */
export function buildCidCostumeAttachments(
  targetScene: THREE.Object3D,
  cidScene: THREE.Object3D,
  sockets: CharacterBoneSockets
): CidCostumeAttachmentSet {
  targetScene.updateMatrixWorld(true);
  cidScene.updateMatrixWorld(true);

  const isVrm0 = Boolean(targetScene.getObjectByName('J_Bip_C_Hips'));
  const yFlipQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    isVrm0 ? Math.PI : 0
  );

  const getCidBonePos = (name: string): THREE.Vector3 | null => {
    const obj = cidScene.getObjectByName(name);
    if (!obj) return null;
    const v = new THREE.Vector3();
    obj.getWorldPosition(v);
    return v;
  };

  const getTargetBoneFrame = (
    key: CanonicalBoneKey
  ): { bone: THREE.Object3D; pos: THREE.Vector3; invWorldQuat: THREE.Quaternion; worldScale: number } | null => {
    const bone = sockets[key];
    if (!bone) return null;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    bone.getWorldPosition(pos);
    bone.getWorldQuaternion(quat);
    bone.getWorldScale(scl);
    return {
      bone,
      pos,
      invWorldQuat: quat.invert(),
      worldScale: scl.x || 1,
    };
  };

  const cidHipsPos = getCidBonePos('Hips') ?? new THREE.Vector3(0, 1.019, 0);
  const cidHeadPos = getCidBonePos('Head') ?? new THREE.Vector3(0, 1.638, 0);
  const targetHips = getTargetBoneFrame('hips');
  const targetHead = getTargetBoneFrame('head');

  const cidSpan = Math.max(0.2, cidHeadPos.y - cidHipsPos.y);
  const targetSpan =
    targetHips && targetHead ? Math.max(0.2, targetHead.pos.y - targetHips.pos.y) : cidSpan;
  const charScale = THREE.MathUtils.clamp(targetSpan / cidSpan, 0.72, 1.18);

  // Compute A-pose -> T-pose limb alignment quaternions (in flipped root space)
  const computeArmDelta = (
    cidStartName: string,
    cidEndName: string,
    targetStartKey: CanonicalBoneKey,
    targetEndKey: CanonicalBoneKey
  ): THREE.Quaternion => {
    const c0 = getCidBonePos(cidStartName);
    const c1 = getCidBonePos(cidEndName);
    const t0 = getTargetBoneFrame(targetStartKey);
    const t1 = getTargetBoneFrame(targetEndKey);
    if (!c0 || !c1 || !t0 || !t1) return new THREE.Quaternion();
    const cidDir = c1.clone().sub(c0).applyQuaternion(yFlipQuat).normalize();
    const tgtDir = t1.pos.clone().sub(t0.pos).normalize();
    return new THREE.Quaternion().setFromUnitVectors(cidDir, tgtDir);
  };

  const armQuats = {
    L_UPPER: computeArmDelta('LeftArm', 'LeftForeArm', 'leftUpperArm', 'leftLowerArm'),
    R_UPPER: computeArmDelta('RightArm', 'RightForeArm', 'rightUpperArm', 'rightLowerArm'),
    L_LOWER: computeArmDelta('LeftForeArm', 'LeftHand', 'leftLowerArm', 'leftHand'),
    R_LOWER: computeArmDelta('RightForeArm', 'RightHand', 'rightLowerArm', 'rightHand'),
  };

  const groupMap = new Map<THREE.Object3D, THREE.Group>();
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const getOrCreateGroupForBone = (bone: THREE.Object3D): THREE.Group => {
    let grp = groupMap.get(bone);
    if (!grp) {
      grp = new THREE.Group();
      grp.name = `CidCostume_${bone.name}`;
      groupMap.set(bone, grp);
    }
    return grp;
  };

  const addBakedPiece = (
    bakedGeo: THREE.BufferGeometry,
    rawMat: THREE.Material | THREE.Material[],
    cidOrigin: THREE.Vector3,
    targetKey: CanonicalBoneKey,
    scaleBoost: number,
    extraRootQuat?: THREE.Quaternion,
    offsetY = 0
  ) => {
    const frame = getTargetBoneFrame(targetKey);
    if (!frame) {
      bakedGeo.dispose();
      return;
    }

    const totalScale = (charScale * scaleBoost) / frame.worldScale;
    const combinedRot = frame.invWorldQuat.clone();
    if (extraRootQuat) combinedRot.multiply(extraRootQuat);
    combinedRot.multiply(yFlipQuat);

    bakedGeo.translate(-cidOrigin.x, -cidOrigin.y, -cidOrigin.z);
    bakedGeo.applyQuaternion(combinedRot);
    bakedGeo.scale(totalScale, totalScale, totalScale);
    if (offsetY !== 0) {
      const localOffset = new THREE.Vector3(0, offsetY / frame.worldScale, 0).applyQuaternion(
        frame.invWorldQuat
      );
      bakedGeo.translate(localOffset.x, localOffset.y, localOffset.z);
    }
    geometriesToDispose.push(bakedGeo);

    const mat = Array.isArray(rawMat)
      ? rawMat.map((m) => tuneCidMaterial(m, materialsToDispose))
      : tuneCidMaterial(rawMat, materialsToDispose);

    const mesh = new THREE.Mesh(bakedGeo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    getOrCreateGroupForBone(frame.bone).add(mesh);
  };

  cidScene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (EXCLUDED_IDENTITY_RE.test(mesh.name)) return;

    const worldBaked = mesh.geometry.clone();
    worldBaked.applyMatrix4(mesh.matrixWorld);

    // Merged L/R boot pieces must split cleanly by X sign so left & right legs stride independently
    if (/Cid_Boot_(PurpleCuffs|ShinGuards)/i.test(mesh.name)) {
      const { left, right } = splitGeometryByXSign(worldBaked);
      worldBaked.dispose();
      const cidLeftLeg = getCidBonePos('LeftLeg') ?? new THREE.Vector3(0.125, 0.567, 0);
      const cidRightLeg = getCidBonePos('RightLeg') ?? new THREE.Vector3(-0.125, 0.567, 0);
      if (left) addBakedPiece(left, mesh.material, cidLeftLeg, 'leftLowerLeg', 1.04);
      if (right) addBakedPiece(right, mesh.material, cidRightLeg, 'rightLowerLeg', 1.04);
      return;
    }

    const mapping = CID_SOURCE_BONE_MAP.find((m) => m.re.test(mesh.name));
    if (!mapping) {
      worldBaked.dispose();
      return;
    }

    const cidOrigin = getCidBonePos(mapping.cidBone) ?? cidHipsPos;
    const extraQuat = mapping.armRef ? armQuats[mapping.armRef] : undefined;
    addBakedPiece(
      worldBaked,
      mesh.material,
      cidOrigin,
      mapping.targetKey,
      mapping.scaleBoost ?? 1.04,
      extraQuat,
      mapping.offsetY ?? 0
    );
  });

  const boneGroups: CidBoundBoneGroup[] = Array.from(groupMap.entries()).map(([bone, group]) => ({
    bone,
    group,
  }));

  return {
    boneGroups,
    dispose: () => {
      for (const g of geometriesToDispose) g.dispose();
      for (const m of materialsToDispose) m.dispose();
    },
  };
}
