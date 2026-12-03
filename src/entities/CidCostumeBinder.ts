import * as THREE from 'three';
import type { CharacterBoneSockets } from './ModularCharacter';
import { CanonicalBoneKey, resolveCanonicalBoneKey } from './ShadowOutfitBinder';

export interface CidCostumeAttachmentSet {
  /** Root group placed directly under `modelRef` (character local space at (0,0,0)), holding SkinnedMeshes bound to targetSkeleton. */
  group: THREE.Group;
  /** Longcoat SkinnedMeshes so mid-air Atomic pose can flare the cloak wide horizontally. */
  coatMeshes: THREE.Mesh[];
  dispose: () => void;
}

const EXCLUDED_IDENTITY_RE =
  /^(EyeLeft|EyeRight|Wolf3D_Head|Wolf3D_Body|Wolf3D_Outfit_Bottom|Wolf3D_Outfit_Footwear|Wolf3D_Teeth|Cid_Anime_Hair)(_Mesh)?$/i;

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

function tuneCidMaterial(
  raw: THREE.Material,
  clonedMats: THREE.Material[],
  singleSided = false
): THREE.Material {
  const mat = raw.clone();
  clonedMats.push(mat);
  mat.side = singleSided ? THREE.FrontSide : THREE.DoubleSide;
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
 * Builds a dark Shadow-Slime gloved hands subset SkinnedMesh from the target's `Body` mesh
 * so the player's real 5-finger hands still grip weapons while the red/default torso/sleeves remain hidden.
 */
function buildShadowHandsSubset(
  bodyMesh: THREE.SkinnedMesh,
  geometriesToDispose: THREE.BufferGeometry[],
  materialsToDispose: THREE.Material[]
): THREE.SkinnedMesh | null {
  const skel = bodyMesh.skeleton;
  if (!skel || !skel.bones.length) return null;

  const allowedBones = new Set<number>();
  skel.bones.forEach((b, idx) => {
    if (/(Hand|Thumb|Index|Middle|Ring|Little|Finger)/i.test(b.name)) {
      allowedBones.add(idx);
    }
  });
  if (allowedBones.size === 0) return null;

  const srcGeo = bodyMesh.geometry;
  const nonIdx = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  const posAttr = nonIdx.getAttribute('position');
  const normAttr = nonIdx.getAttribute('normal');
  const uvAttr = nonIdx.getAttribute('uv');
  const siAttr = nonIdx.getAttribute('skinIndex');
  const swAttr = nonIdx.getAttribute('skinWeight');
  if (!posAttr || !siAttr || !swAttr) {
    nonIdx.dispose();
    return null;
  }

  const outPos: number[] = [];
  const outNorm: number[] = [];
  const outUv: number[] = [];
  const outSi: number[] = [];
  const outSw: number[] = [];

  for (let i = 0; i + 2 < posAttr.count; i += 3) {
    let isHandOrNeck = false;
    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      // Pick dominant skin bone of vertex
      const weights = [swAttr.getX(idx), swAttr.getY(idx), swAttr.getZ(idx), swAttr.getW(idx)];
      const indices = [siAttr.getX(idx), siAttr.getY(idx), siAttr.getZ(idx), siAttr.getW(idx)];
      let bestK = 0;
      for (let w = 1; w < 4; w++) {
        if (weights[w] > weights[bestK]) bestK = w;
      }
      if (allowedBones.has(indices[bestK])) {
        isHandOrNeck = true;
        break;
      }
    }
    if (!isHandOrNeck) continue;

    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      outPos.push(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
      if (normAttr) outNorm.push(normAttr.getX(idx), normAttr.getY(idx), normAttr.getZ(idx));
      if (uvAttr) outUv.push(uvAttr.getX(idx), uvAttr.getY(idx));
      outSi.push(siAttr.getX(idx), siAttr.getY(idx), siAttr.getZ(idx), siAttr.getW(idx));
      outSw.push(swAttr.getX(idx), swAttr.getY(idx), swAttr.getZ(idx), swAttr.getW(idx));
    }
  }
  nonIdx.dispose();
  if (outPos.length === 0) return null;

  const outGeo = new THREE.BufferGeometry();
  outGeo.setAttribute('position', new THREE.Float32BufferAttribute(outPos, 3));
  if (outNorm.length === outPos.length) {
    outGeo.setAttribute('normal', new THREE.Float32BufferAttribute(outNorm, 3));
  } else {
    outGeo.computeVertexNormals();
  }
  if (outUv.length === (outPos.length / 3) * 2) {
    outGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outUv, 2));
  }
  outGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(outSi, 4));
  outGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(outSw, 4));
  geometriesToDispose.push(outGeo);

  const gloveMat = new THREE.MeshStandardMaterial({
    color: '#110d1e',
    roughness: 0.42,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  materialsToDispose.push(gloveMat);

  const handsMesh = new THREE.SkinnedMesh(outGeo, gloveMat);
  handsMesh.castShadow = true;
  handsMesh.receiveShadow = true;
  handsMesh.frustumCulled = false;
  handsMesh.bind(skel, bodyMesh.bindMatrix.clone());
  return handsMesh;
}

/**
 * Extracts all Cid Kagenou garment meshes from `cid_shadow_costume.glb` (excluding its
 * internal Wolf3D face/hair/body) and builds real `SkinnedMesh`es weighted smoothly across
 * the target character's live `Skeleton`, so sleeves, collar, hood, and longcoat deform cleanly
 * with every spine bend, arm slash, and flight hover while the player character stays inside.
 */
export function buildCidCostumeAttachments(
  targetScene: THREE.Object3D,
  cidScene: THREE.Object3D,
  sockets: CharacterBoneSockets
): CidCostumeAttachmentSet {
  targetScene.updateMatrixWorld(true);
  cidScene.updateMatrixWorld(true);

  const group = new THREE.Group();
  group.name = 'CidCostumeSkinnedRoot';
  const coatMeshes: THREE.Mesh[] = [];
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  // Find primary target SkinnedMesh + Skeleton
  let primarySkinned: THREE.SkinnedMesh | null = null;
  let bodySkinned: THREE.SkinnedMesh | null = null;
  targetScene.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      if (!primarySkinned && sm.skeleton?.bones.length) {
        primarySkinned = sm;
      }
      if (/^Body/i.test(sm.name) && !bodySkinned) {
        bodySkinned = sm;
      }
    }
  });

  if (!primarySkinned || !(primarySkinned as THREE.SkinnedMesh).skeleton) {
    return { group, coatMeshes, dispose: () => {} };
  }

  const targetSkinned = primarySkinned as THREE.SkinnedMesh;
  const targetSkeleton = targetSkinned.skeleton;
  const targetInvSceneMatrix = new THREE.Matrix4().copy(targetScene.matrixWorld).invert();

  // Optional Shadow-gloved hands subset when target has separate `Body` mesh
  if (bodySkinned) {
    const handsSubset = buildShadowHandsSubset(bodySkinned, geometriesToDispose, materialsToDispose);
    if (handsSubset) group.add(handsSubset);
  }

  // Build CanonicalBoneKey -> index in targetSkeleton.bones
  const boneIndexByKey = new Map<CanonicalBoneKey, number>();
  targetSkeleton.bones.forEach((b, idx) => {
    const k = resolveCanonicalBoneKey(b.name);
    if (k && !boneIndexByKey.has(k)) {
      boneIndexByKey.set(k, idx);
    }
  });
  for (const [k, bObj] of Object.entries(sockets)) {
    const key = k as CanonicalBoneKey;
    if (bObj && !boneIndexByKey.has(key)) {
      const idx = targetSkeleton.bones.indexOf(bObj as THREE.Bone);
      if (idx >= 0) boneIndexByKey.set(key, idx);
    }
  }

  const getBoneIdx = (key: CanonicalBoneKey, fallback = 0): number =>
    boneIndexByKey.get(key) ?? boneIndexByKey.get('hips') ?? fallback;

  const isVrm0 = Boolean(targetScene.getObjectByName('J_Bip_C_Hips'));
  const yFlipQuat = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    isVrm0 ? Math.PI : 0
  );

  const getCidBoneScenePos = (name: string): THREE.Vector3 | null => {
    const obj = cidScene.getObjectByName(name);
    if (!obj) return null;
    const v = new THREE.Vector3();
    obj.getWorldPosition(v);
    cidScene.worldToLocal(v);
    return v;
  };

  const getTargetBoneLocalPos = (key: CanonicalBoneKey): THREE.Vector3 | null => {
    const b = sockets[key];
    if (!b) return null;
    const v = new THREE.Vector3();
    b.getWorldPosition(v);
    v.applyMatrix4(targetInvSceneMatrix);
    return v;
  };

  const cidHipsPos = getCidBoneScenePos('Hips') ?? new THREE.Vector3(0, 1.019, 0);
  const cidUpperChestPos = getCidBoneScenePos('Spine2') ?? new THREE.Vector3(0, 1.367, 0);
  const cidHeadPos = getCidBoneScenePos('Head') ?? new THREE.Vector3(0, 1.638, 0);

  const tgtHipsPos = getTargetBoneLocalPos('hips') ?? new THREE.Vector3(0, 0.904, 0);
  const tgtSpinePos = getTargetBoneLocalPos('spine') ?? tgtHipsPos.clone().add(new THREE.Vector3(0, 0.1, 0));
  const tgtChestPos = getTargetBoneLocalPos('chest') ?? tgtHipsPos.clone().add(new THREE.Vector3(0, 0.19, 0));
  const tgtUpperChestPos =
    getTargetBoneLocalPos('upperChest') ?? new THREE.Vector3(0, 1.172, 0);
  const tgtHeadPos = getTargetBoneLocalPos('head') ?? new THREE.Vector3(0, 1.393, 0);

  const tgtUpperArmL = getTargetBoneLocalPos('leftUpperArm') ?? new THREE.Vector3(-0.13, 1.26, 0.02);
  const tgtLowerArmL = getTargetBoneLocalPos('leftLowerArm') ?? new THREE.Vector3(-0.33, 1.26, 0.02);
  const tgtHandL = getTargetBoneLocalPos('leftHand') ?? new THREE.Vector3(-0.54, 1.26, 0.02);

  const tgtUpperArmR = getTargetBoneLocalPos('rightUpperArm') ?? new THREE.Vector3(0.13, 1.26, 0.02);
  const tgtLowerArmR = getTargetBoneLocalPos('rightLowerArm') ?? new THREE.Vector3(0.33, 1.26, 0.02);
  const tgtHandR = getTargetBoneLocalPos('rightHand') ?? new THREE.Vector3(0.54, 1.26, 0.02);

  const cidSpan = Math.max(0.2, cidHeadPos.y - cidHipsPos.y);
  const tgtSpan = Math.max(0.2, tgtHeadPos.y - tgtHipsPos.y);
  const charScale = THREE.MathUtils.clamp(tgtSpan / cidSpan, 0.75, 1.16);

  const computeArmDelta = (
    cidStartName: string,
    cidEndName: string,
    tgtStart: THREE.Vector3,
    tgtEnd: THREE.Vector3
  ): THREE.Quaternion => {
    const c0 = getCidBoneScenePos(cidStartName);
    const c1 = getCidBoneScenePos(cidEndName);
    if (!c0 || !c1) return new THREE.Quaternion();
    const cidDir = c1.clone().sub(c0).applyQuaternion(yFlipQuat).normalize();
    const tgtDir = tgtEnd.clone().sub(tgtStart).normalize();
    return new THREE.Quaternion().setFromUnitVectors(cidDir, tgtDir);
  };

  const armQuatL = computeArmDelta('LeftArm', 'LeftForeArm', tgtUpperArmL, tgtLowerArmL);
  const armQuatR = computeArmDelta('RightArm', 'RightForeArm', tgtUpperArmR, tgtLowerArmR);

  const idxHips = getBoneIdx('hips');
  const idxSpine = getBoneIdx('spine', idxHips);
  const idxChest = getBoneIdx('chest', idxSpine);
  const idxUpperChest = getBoneIdx('upperChest', idxChest);
  const idxNeck = getBoneIdx('neck', idxUpperChest);
  const idxHead = getBoneIdx('head', idxNeck);
  const idxUpperArmL = getBoneIdx('leftUpperArm', idxUpperChest);
  const idxShoulderL = getBoneIdx('leftShoulder', idxUpperChest);
  const idxLowerArmL = getBoneIdx('leftLowerArm', idxUpperArmL);
  const idxHandL = getBoneIdx('leftHand', idxLowerArmL);
  const idxShoulderR = getBoneIdx('rightShoulder', idxUpperChest);
  const idxUpperArmR = getBoneIdx('rightUpperArm', idxUpperChest);
  const idxLowerArmR = getBoneIdx('rightLowerArm', idxUpperArmR);
  const idxHandR = getBoneIdx('rightHand', idxLowerArmR);
  const idxUpperLegL = getBoneIdx('leftUpperLeg', idxHips);
  const idxLowerLegL = getBoneIdx('leftLowerLeg', idxUpperLegL);
  const idxFootL = getBoneIdx('leftFoot', idxLowerLegL);
  const idxUpperLegR = getBoneIdx('rightUpperLeg', idxHips);
  const idxLowerLegR = getBoneIdx('rightLowerLeg', idxUpperLegR);
  const idxFootR = getBoneIdx('rightFoot', idxLowerLegR);

  const cidSceneInv = new THREE.Matrix4().copy(cidScene.matrixWorld).invert();

  /** Transforms a baked Cid-root-local geometry into `targetScene` rest pose. */
  const placeGeoInTargetSpace = (
    geo: THREE.BufferGeometry,
    cidOrigin: THREE.Vector3,
    tgtOrigin: THREE.Vector3,
    scaleBoost = 1.03,
    rotQuat?: THREE.Quaternion,
    offsetY = 0,
    offsetZ = 0
  ) => {
    const s = charScale * scaleBoost;
    geo.translate(-cidOrigin.x, -cidOrigin.y, -cidOrigin.z);
    if (rotQuat) {
      geo.applyQuaternion(rotQuat);
    }
    geo.scale(s, s, s);
    geo.translate(tgtOrigin.x, tgtOrigin.y + offsetY, tgtOrigin.z + offsetZ);
  };

  type WeightRule =
    | 'longcoat'
    | 'torso'
    | 'collar'
    | 'hood'
    | 'armL'
    | 'armR'
    | 'forearmL'
    | 'forearmR'
    | 'thighL'
    | 'thighR'
    | 'legL'
    | 'legR';

  const applySkinWeights = (geo: THREE.BufferGeometry, rule: WeightRule) => {
    const pos = geo.getAttribute('position');
    const n = pos.count;
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);

    const v = new THREE.Vector3();
    const uArmLenL = Math.max(0.05, tgtLowerArmL.distanceTo(tgtUpperArmL));
    const fArmLenL = Math.max(0.05, tgtHandL.distanceTo(tgtLowerArmL));
    const uArmLenR = Math.max(0.05, tgtLowerArmR.distanceTo(tgtUpperArmR));
    const fArmLenR = Math.max(0.05, tgtHandR.distanceTo(tgtLowerArmR));
    const dirUpperL = tgtLowerArmL.clone().sub(tgtUpperArmL).normalize();
    const dirUpperR = tgtLowerArmR.clone().sub(tgtUpperArmR).normalize();

    const setW = (
      i: number,
      b0: number,
      w0: number,
      b1 = 0,
      w1 = 0,
      b2 = 0,
      w2 = 0,
      b3 = 0,
      w3 = 0
    ) => {
      const sum = w0 + w1 + w2 + w3 || 1;
      const o = i * 4;
      si[o] = b0;
      si[o + 1] = b1;
      si[o + 2] = b2;
      si[o + 3] = b3;
      sw[o] = w0 / sum;
      sw[o + 1] = w1 / sum;
      sw[o + 2] = w2 / sum;
      sw[o + 3] = w3 / sum;
    };

    const hipsY = tgtHipsPos.y;
    const spineY = tgtSpinePos.y;
    const chestY = tgtChestPos.y;
    const uChestY = tgtUpperChestPos.y;

    const weighCollarOrMantle = (i: number) => {
      const ax = Math.abs(v.x);
      if (ax <= 0.115) {
        setW(i, idxUpperChest, 0.80, idxNeck, 0.20);
        return;
      }
      const isLeft = isVrm0 ? v.x < 0 : v.x >= 0;
      const idxClav = isLeft ? idxShoulderL : idxShoulderR;
      const idxArm = isLeft ? idxUpperArmL : idxUpperArmR;
      const sideBlend = THREE.MathUtils.clamp((ax - 0.115) / 0.14, 0, 1);
      const outerTipBlend = THREE.MathUtils.clamp((ax - 0.20) / 0.18, 0, 1);
      const wClav = 0.56 * sideBlend;
      const wArm = 0.26 * outerTipBlend;
      const wChest = Math.max(0.18, 1 - wClav - wArm);
      setW(i, idxChest, wChest * 0.15, idxUpperChest, wChest * 0.85, idxClav, wClav, idxArm, wArm);
    };

    const weighArmSegment = (
      i: number,
      upperPos: THREE.Vector3,
      dirUpper: THREE.Vector3,
      uArmLen: number,
      fArmLen: number,
      idxClav: number,
      idxUpperArm: number,
      idxLowerArm: number,
      idxHand: number
    ) => {
      const along = v.clone().sub(upperPos).dot(dirUpper);
      const u = along / uArmLen;
      if (u < 0.22) {
        const t = THREE.MathUtils.clamp(u / 0.22, 0, 1);
        setW(
          i,
          idxUpperArm,
          0.45 + 0.55 * t,
          idxClav,
          0.40 * (1 - t),
          idxUpperChest,
          0.15 * (1 - t)
        );
      } else if (u < 0.84) {
        setW(i, idxUpperArm, 1.0);
      } else if (u < 1.16) {
        const t = THREE.MathUtils.clamp((u - 0.84) / 0.32, 0, 1);
        setW(i, idxLowerArm, t, idxUpperArm, 1 - t);
      } else {
        const wristStartU = 1.0 + Math.min(0.62, 0.55 * (fArmLen / uArmLen));
        const wristFrac = THREE.MathUtils.clamp(
          (u - wristStartU) / Math.max(0.15, (fArmLen / uArmLen) * 0.45),
          0,
          1
        );
        setW(i, idxLowerArm, 1 - 0.32 * wristFrac, idxHand, 0.32 * wristFrac);
      }
    };

    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i);
      switch (rule) {
        case 'hood':
          setW(i, idxHead, 0.92, idxNeck, 0.08);
          break;
        case 'collar':
          weighCollarOrMantle(i);
          break;
        case 'torso': {
          if (v.y >= uChestY) {
            setW(i, idxUpperChest, 1.0);
          } else if (v.y >= chestY) {
            const t = THREE.MathUtils.clamp((v.y - chestY) / Math.max(0.02, uChestY - chestY), 0, 1);
            setW(i, idxUpperChest, t, idxChest, 1 - t);
          } else if (v.y >= spineY) {
            const t = THREE.MathUtils.clamp((v.y - spineY) / Math.max(0.02, chestY - spineY), 0, 1);
            setW(i, idxChest, t, idxSpine, 1 - t);
          } else {
            const t = THREE.MathUtils.clamp((v.y - hipsY) / Math.max(0.02, spineY - hipsY), 0, 1);
            setW(i, idxSpine, t, idxHips, 1 - t);
          }
          break;
        }
        case 'longcoat': {
          if (v.y >= uChestY) {
            const ax = Math.abs(v.x);
            if (ax > 0.125) {
              const isLeft = isVrm0 ? v.x < 0 : v.x >= 0;
              const shBlend = THREE.MathUtils.clamp((ax - 0.125) / 0.06, 0, 1) * 0.22;
              setW(i, idxUpperChest, 0.9 - shBlend, idxChest, 0.1, isLeft ? idxShoulderL : idxShoulderR, shBlend);
            } else {
              setW(i, idxUpperChest, 0.9, idxChest, 0.1);
            }
          } else if (v.y >= chestY) {
            const t = THREE.MathUtils.clamp((v.y - chestY) / Math.max(0.02, uChestY - chestY), 0, 1);
            setW(i, idxUpperChest, t, idxChest, 1 - t);
          } else if (v.y >= spineY) {
            const t = THREE.MathUtils.clamp((v.y - spineY) / Math.max(0.02, chestY - spineY), 0, 1);
            setW(i, idxChest, t, idxSpine, 1 - t);
          } else if (v.y >= hipsY - 0.05) {
            const t = THREE.MathUtils.clamp((v.y - (hipsY - 0.05)) / Math.max(0.02, spineY - (hipsY - 0.05)), 0, 1);
            setW(i, idxSpine, t, idxHips, 1 - t);
          } else {
            // Swept open-front coattails follow hips predominantly with gentle leg drape near thighs
            const drop = THREE.MathUtils.clamp((hipsY - 0.05 - v.y) / 0.72, 0, 1);
            const outerWingAtten = 1 - THREE.MathUtils.clamp((Math.abs(v.x) - 0.30) / 0.34, 0, 1) * 0.65;
            const legW = 0.22 * drop * outerWingAtten;
            const isLeftSide = isVrm0 ? v.x < 0 : v.x >= 0;
            const nearCenter = 1 - THREE.MathUtils.clamp(Math.abs(v.x) / 0.14, 0, 1);
            const sideLeg = isLeftSide ? idxUpperLegL : idxUpperLegR;
            const oppLeg = isLeftSide ? idxUpperLegR : idxUpperLegL;
            setW(
              i,
              idxHips,
              1 - legW,
              sideLeg,
              legW * (1 - 0.5 * nearCenter),
              oppLeg,
              legW * (0.5 * nearCenter)
            );
          }
          break;
        }
        case 'armL':
        case 'forearmL':
          weighArmSegment(i, tgtUpperArmL, dirUpperL, uArmLenL, fArmLenL, idxShoulderL, idxUpperArmL, idxLowerArmL, idxHandL);
          break;
        case 'armR':
        case 'forearmR':
          weighArmSegment(i, tgtUpperArmR, dirUpperR, uArmLenR, fArmLenR, idxShoulderR, idxUpperArmR, idxLowerArmR, idxHandR);
          break;
        case 'thighL': {
          const hipBlend = THREE.MathUtils.clamp((v.y - (hipsY - 0.1)) / 0.1, 0, 1);
          const kneeBlend = THREE.MathUtils.clamp((0.56 - v.y) / 0.08, 0, 1);
          setW(i, idxUpperLegL, Math.max(0.1, 1 - hipBlend * 0.5 - kneeBlend * 0.45), idxHips, hipBlend * 0.5, idxLowerLegL, kneeBlend * 0.45);
          break;
        }
        case 'thighR': {
          const hipBlend = THREE.MathUtils.clamp((v.y - (hipsY - 0.1)) / 0.1, 0, 1);
          const kneeBlend = THREE.MathUtils.clamp((0.56 - v.y) / 0.08, 0, 1);
          setW(i, idxUpperLegR, Math.max(0.1, 1 - hipBlend * 0.5 - kneeBlend * 0.45), idxHips, hipBlend * 0.5, idxLowerLegR, kneeBlend * 0.45);
          break;
        }
        case 'legL':
          setW(i, idxLowerLegL, v.y > 0.14 ? 0.92 : 0.45, idxFootL, v.y > 0.14 ? 0.08 : 0.55);
          break;
        case 'legR':
          setW(i, idxLowerLegR, v.y > 0.14 ? 0.92 : 0.45, idxFootR, v.y > 0.14 ? 0.08 : 0.55);
          break;
      }
    }

    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  };

  const addSkinnedGarment = (
    geo: THREE.BufferGeometry,
    rawMat: THREE.Material | THREE.Material[],
    rule: WeightRule,
    singleSided = false
  ) => {
    applySkinWeights(geo, rule);
    geometriesToDispose.push(geo);

    const mat = Array.isArray(rawMat)
      ? rawMat.map((m) => tuneCidMaterial(m, materialsToDispose, singleSided))
      : tuneCidMaterial(rawMat, materialsToDispose, singleSided);

    const skinned = new THREE.SkinnedMesh(geo, mat);
    skinned.castShadow = true;
    skinned.receiveShadow = true;
    skinned.frustumCulled = false;
    skinned.bind(targetSkeleton, targetSkinned.bindMatrix.clone());
    group.add(skinned);
    return skinned;
  };

  // Detect whether cid_shadow_costume.glb is natively authored in hunter.glb's VRM0 T-pose (1.60m, no Wolf3D Hips)
  const isNativeHunterFit = !cidScene.getObjectByName('Hips');
  const nativeScale = isNativeHunterFit ? THREE.MathUtils.clamp(tgtSpan / (1.393 - 0.904), 0.8, 1.25) : 1.0;
  const nativeYOffset = isNativeHunterFit ? tgtHipsPos.y - 0.904 * nativeScale : 0;
  const nonVrmFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), isVrm0 ? 0 : Math.PI);

  cidScene.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (EXCLUDED_IDENTITY_RE.test(mesh.name)) return;

    // Bake into Cid root-local coordinate frame
    const localBaked = mesh.geometry.clone();
    const toCidRoot = new THREE.Matrix4().multiplyMatrices(cidSceneInv, mesh.matrixWorld);
    localBaked.applyMatrix4(toCidRoot);

    const isTwoShellPart = /Cid_(Sim_Longcoat|Sim_Hood|Sculpted_Collar)(_Inner)?$/i.test(mesh.name);

    if (isNativeHunterFit) {
      if (!isVrm0) localBaked.applyQuaternion(nonVrmFlip);
      if (Math.abs(nativeScale - 1.0) > 0.005) {
        localBaked.scale(nativeScale, nativeScale, nativeScale);
      }
      if (Math.abs(nativeYOffset) > 0.001) {
        localBaked.translate(0, nativeYOffset, 0);
      }

      if (/Cid_Sim_Hood(_Inner)?$/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'hood', isTwoShellPart);
        return;
      }
      if (/Cid_(Sculpted_Collar(_Inner)?|Collar_GoldBorder|Collar_Bead|Collar_Tassel|Throat_Diamond|Lapel_GoldTab)/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'collar', isTwoShellPart);
        return;
      }
      if (/Cid_Slime_Torso/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'torso', false);
        return;
      }
      if (/Cid_(Sim_Longcoat(_Inner)?|Waist_Sash|Waist_GoldStripe|Hip_XStrap)/i.test(mesh.name)) {
        const sm = addSkinnedGarment(localBaked, mesh.material, 'longcoat', isTwoShellPart);
        if (/Cid_Sim_Longcoat/i.test(mesh.name)) {
          coatMeshes.push(sm);
        }
        return;
      }
      if (/Cid_(Short_CoatSleeve_L|Slime_Arm_L|Purple_Gauntlet_L|Arm_GoldBand_L)/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'armL', false);
        return;
      }
      if (/Cid_(Short_CoatSleeve_R|Slime_Arm_R|Purple_Gauntlet_R|Arm_GoldBand_R)/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'armR', false);
        return;
      }
      if (/Cid_Slime_Leg_L/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'thighL', false);
        return;
      }
      if (/Cid_Slime_Leg_R/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'thighR', false);
        return;
      }
      if (/Cid_Boot_(Shin|Cuff|GoldStripe)_L/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'legL', false);
        return;
      }
      if (/Cid_Boot_(Shin|Cuff|GoldStripe)_R/i.test(mesh.name)) {
        addSkinnedGarment(localBaked, mesh.material, 'legR', false);
        return;
      }
      localBaked.dispose();
      return;
    }

    if (/Cid_Boot_(PurpleCuffs|ShinGuards)/i.test(mesh.name)) {
      const { left, right } = splitGeometryByXSign(localBaked);
      localBaked.dispose();
      const cidLegL = getCidBoneScenePos('LeftLeg') ?? new THREE.Vector3(0.125, 0.567, 0);
      const cidLegR = getCidBoneScenePos('RightLeg') ?? new THREE.Vector3(-0.125, 0.567, 0);
      const tgtLegL = getTargetBoneLocalPos('leftLowerLeg') ?? new THREE.Vector3(-0.078, 0.511, 0);
      const tgtLegR = getTargetBoneLocalPos('rightLowerLeg') ?? new THREE.Vector3(0.078, 0.511, 0);
      if (left) {
        placeGeoInTargetSpace(left, cidLegL, tgtLegL, 1.04, yFlipQuat);
        addSkinnedGarment(left, mesh.material, 'legL');
      }
      if (right) {
        placeGeoInTargetSpace(right, cidLegR, tgtLegR, 1.04, yFlipQuat);
        addSkinnedGarment(right, mesh.material, 'legR');
      }
      return;
    }

    if (/Cid_Sim_Hood/i.test(mesh.name)) {
      // Shift hood up over hair crown & slightly toward back of skull so face/eyes frame cleanly in front
      const backZ = isVrm0 ? 0.025 : -0.025;
      placeGeoInTargetSpace(localBaked, cidHeadPos, tgtHeadPos, 1.32, yFlipQuat, 0.055, backZ);
      addSkinnedGarment(localBaked, mesh.material, 'hood');
      return;
    }

    if (/Cid_(Sculpted_Collar|Collar_GoldBorder|Collar_Bead|Collar_Tassel|Throat_Diamond|Lapel_GoldTab)/i.test(mesh.name)) {
      placeGeoInTargetSpace(localBaked, cidUpperChestPos, tgtUpperChestPos, 1.04, yFlipQuat, -0.055);
      addSkinnedGarment(localBaked, mesh.material, 'collar');
      return;
    }

    if (/Cid_Slime_Torso/i.test(mesh.name)) {
      placeGeoInTargetSpace(localBaked, cidUpperChestPos, tgtUpperChestPos, 1.02, yFlipQuat);
      addSkinnedGarment(localBaked, mesh.material, 'torso');
      return;
    }

    if (/Cid_(Sim_Longcoat|Waist_Sash|Waist_GoldStripe|Hip_XStrap)/i.test(mesh.name)) {
      placeGeoInTargetSpace(localBaked, cidHipsPos, tgtHipsPos, 1.04, yFlipQuat);
      addSkinnedGarment(localBaked, mesh.material, 'longcoat');
      return;
    }

    if (/Cid_(Short_CoatSleeve_L|Slime_Arm_L)/i.test(mesh.name)) {
      const cidShoulderL = getCidBoneScenePos('LeftArm') ?? new THREE.Vector3(0.166, 1.503, -0.038);
      const comb = armQuatL.clone().multiply(yFlipQuat);
      placeGeoInTargetSpace(localBaked, cidShoulderL, tgtUpperArmL, 1.05, comb);
      addSkinnedGarment(localBaked, mesh.material, 'armL');
      return;
    }

    if (/Cid_(Short_CoatSleeve_R|Slime_Arm_R)/i.test(mesh.name)) {
      const cidShoulderR = getCidBoneScenePos('RightArm') ?? new THREE.Vector3(-0.166, 1.503, -0.038);
      const comb = armQuatR.clone().multiply(yFlipQuat);
      placeGeoInTargetSpace(localBaked, cidShoulderR, tgtUpperArmR, 1.05, comb);
      addSkinnedGarment(localBaked, mesh.material, 'armR');
      return;
    }

    if (/Cid_(Purple_Gauntlet_L|Arm_GoldBand_L)/i.test(mesh.name)) {
      const cidElbowL = getCidBoneScenePos('LeftForeArm') ?? new THREE.Vector3(0.31, 1.258, -0.06);
      const comb = armQuatL.clone().multiply(yFlipQuat);
      placeGeoInTargetSpace(localBaked, cidElbowL, tgtLowerArmL, 1.05, comb);
      addSkinnedGarment(localBaked, mesh.material, 'forearmL');
      return;
    }

    if (/Cid_(Purple_Gauntlet_R|Arm_GoldBand_R)/i.test(mesh.name)) {
      const cidElbowR = getCidBoneScenePos('RightForeArm') ?? new THREE.Vector3(-0.31, 1.258, -0.06);
      const comb = armQuatR.clone().multiply(yFlipQuat);
      placeGeoInTargetSpace(localBaked, cidElbowR, tgtLowerArmR, 1.05, comb);
      addSkinnedGarment(localBaked, mesh.material, 'forearmR');
      return;
    }

    localBaked.dispose();
  });

  return {
    group,
    coatMeshes,
    dispose: () => {
      for (const g of geometriesToDispose) g.dispose();
      for (const m of materialsToDispose) m.dispose();
    },
  };
}
