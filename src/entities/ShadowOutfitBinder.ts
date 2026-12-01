/**
 * ShadowOutfitBinder.ts
 * Cross-skeleton clothing binding, skin-weight validation, PBR cutout reveal-mask
 * material patching, and cloak secondary spring dynamics for Shadow Sovereign
 * `.glb` outfit assets.
 *
 * Supports canonical joint mapping across VRM (`J_Bip_*`), Mixamo (`mixamorig:*`),
 * ReadyPlayerMe (unprefixed humanoid), and Quaternius (`UpperArm.L`) skeletons.
 */

import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { PartRevealMap } from '../systems/AtomicCinematic';
import type { CharacterBoneSockets } from './ModularCharacter';

export type CanonicalBoneKey = keyof CharacterBoneSockets;

export type OutfitGarmentSlot =
  | 'leftBoot'
  | 'rightBoot'
  | 'pants'
  | 'belt'
  | 'innerTunic'
  | 'longcoat'
  | 'sleeves'
  | 'gloves'
  | 'collarShoulders'
  | 'hood'
  | 'cloak';

export interface BoundOutfitPart {
  mesh: THREE.Mesh;
  slot: OutfitGarmentSlot;
  revealUniform: { value: number };
  edgeColorUniform: { value: THREE.Color };
  timeUniform: { value: number };
  windUniform: { value: number };
  minY: number;
  maxY: number;
}

export interface BoundShadowOutfit {
  group: THREE.Group;
  parts: BoundOutfitPart[];
  dispose: () => void;
}

export interface SkinWeightValidationResult {
  valid: boolean;
  vertexCount: number;
  invalidWeightCount: number;
  maxWeightSumError: number;
}

const CANONICAL_BONE_MATCHERS: Array<{ key: CanonicalBoneKey; re: RegExp }> = [
  { key: 'hips', re: /^(J_Bip_C_Hips|mixamorig:?Hips|Hips|Bip001[\s_]+Pelvis)(_\d+)?$/i },
  { key: 'spine', re: /^(J_Bip_C_Spine|mixamorig:?Spine|Spine|Abdomen|Bip001[\s_]+Spine)(_\d+)?$/i },
  {
    key: 'upperChest',
    re: /^(J_Bip_C_UpperChest|mixamorig:?Spine2|Spine2|Bip001[\s_]+Spine2)(_\d+)?$/i,
  },
  {
    key: 'chest',
    re: /^(J_Bip_C_Chest|mixamorig:?Spine1|Chest|Torso|Spine1|Bip001[\s_]+Spine1)(_\d+)?$/i,
  },
  { key: 'neck', re: /^(J_Bip_C_Neck|mixamorig:?Neck|Neck|Bip001[\s_]+Neck)(_\d+)?$/i },
  { key: 'head', re: /^(J_Bip_C_Head|mixamorig:?Head|Head|Bip001[\s_]+Head)(_\d+)?$/i },
  {
    key: 'leftShoulder',
    re: /^(J_Bip_L_Shoulder|mixamorig:?LeftShoulder|LeftShoulder|Shoulder\.L|Bip001[\s_]+L[\s_]+Clavicle)(_\d+)?$/i,
  },
  {
    key: 'rightShoulder',
    re: /^(J_Bip_R_Shoulder|mixamorig:?RightShoulder|RightShoulder|Shoulder\.R|Bip001[\s_]+R[\s_]+Clavicle)(_\d+)?$/i,
  },
  {
    key: 'leftUpperArm',
    re: /^(J_Bip_L_UpperArm|mixamorig:?LeftArm|LeftArm|UpperArm\.L|Bip001[\s_]+L[\s_]+UpperArm)(_\d+)?$/i,
  },
  {
    key: 'rightUpperArm',
    re: /^(J_Bip_R_UpperArm|mixamorig:?RightArm|RightArm|UpperArm\.R|Bip001[\s_]+R[\s_]+UpperArm)(_\d+)?$/i,
  },
  {
    key: 'leftLowerArm',
    re: /^(J_Bip_L_LowerArm|mixamorig:?LeftForeArm|LeftForeArm|LowerArm\.L|Bip001[\s_]+L[\s_]+Forearm)(_\d+)?$/i,
  },
  {
    key: 'rightLowerArm',
    re: /^(J_Bip_R_LowerArm|mixamorig:?RightForeArm|RightForeArm|LowerArm\.R|Bip001[\s_]+R[\s_]+Forearm)(_\d+)?$/i,
  },
  {
    key: 'leftHand',
    re: /^(J_Bip_L_Hand|mixamorig:?LeftHand|LeftHand|Hand\.L|Bip001[\s_]+L[\s_]+Hand)(_\d+)?$/i,
  },
  {
    key: 'rightHand',
    re: /^(J_Bip_R_Hand|mixamorig:?RightHand|RightHand|Hand\.R|Bip001[\s_]+R[\s_]+Hand)(_\d+)?$/i,
  },
  {
    key: 'leftUpperLeg',
    re: /^(J_Bip_L_UpperLeg|mixamorig:?LeftUpLeg|LeftUpLeg|UpperLeg\.L|Bip001[\s_]+L[\s_]+Thigh)(_\d+)?$/i,
  },
  {
    key: 'rightUpperLeg',
    re: /^(J_Bip_R_UpperLeg|mixamorig:?RightUpLeg|RightUpLeg|UpperLeg\.R|Bip001[\s_]+R[\s_]+Thigh)(_\d+)?$/i,
  },
  {
    key: 'leftLowerLeg',
    re: /^(J_Bip_L_LowerLeg|mixamorig:?LeftLeg|LeftLeg|LowerLeg\.L|Bip001[\s_]+L[\s_]+Calf)(_\d+)?$/i,
  },
  {
    key: 'rightLowerLeg',
    re: /^(J_Bip_R_LowerLeg|mixamorig:?RightLeg|RightLeg|LowerLeg\.R|Bip001[\s_]+R[\s_]+Calf)(_\d+)?$/i,
  },
  {
    key: 'leftFoot',
    re: /^(J_Bip_L_Foot|mixamorig:?LeftFoot|LeftFoot|Foot\.L|Bip001[\s_]+L[\s_]+Foot)(_\d+)?$/i,
  },
  {
    key: 'rightFoot',
    re: /^(J_Bip_R_Foot|mixamorig:?RightFoot|RightFoot|Foot\.R|Bip001[\s_]+R[\s_]+Foot)(_\d+)?$/i,
  },
  {
    key: 'leftToe',
    re: /^(J_Bip_L_ToeBase|mixamorig:?LeftToeBase|LeftToeBase|Toe\.L|Bip001[\s_]+L[\s_]+Toe0)(_\d+)?$/i,
  },
  {
    key: 'rightToe',
    re: /^(J_Bip_R_ToeBase|mixamorig:?RightToeBase|RightToeBase|Toe\.R|Bip001[\s_]+R[\s_]+Toe0)(_\d+)?$/i,
  },
];

export function resolveCanonicalBoneKey(boneName: string): CanonicalBoneKey | null {
  for (const m of CANONICAL_BONE_MATCHERS) {
    if (m.re.test(boneName)) return m.key;
  }
  return null;
}

/** Excludes face/hair/body skin meshes inside external outfits so the player's identity stays intact. */
export function isExcludedBodyIdentityMesh(meshName: string, matName: string): boolean {
  const combined = `${meshName} ${matName}`;
  return /Face|Mouth|Brow|Eyelash|Eyeline|EyeWhite|EyeIris|EyeHighlight|Hair|Teeth|Tongue|BODY_SKIN|_SKIN\b/i.test(
    combined
  );
}

/** Classifies a garment mesh into one of the 9 transformation assembly slots. */
export function classifyOutfitPart(meshName: string, matName: string): OutfitGarmentSlot {
  const combined = `${meshName} ${matName}`;
  if (/boot|shoe|greave/i.test(combined)) {
    return /(_R(?:$|[^a-z])|right|(?:^|[^a-z])R_)/i.test(combined) ? 'rightBoot' : 'leftBoot';
  }
  if (/belt|buckle|sash|waist/i.test(combined)) return 'belt';
  if (/pant|trouser|bottom|thigh|legging/i.test(combined)) return 'pants';
  if (/inner|tunic|shirt|under/i.test(combined)) return 'innerTunic';
  if (/glove|gauntlet|wrist|bracer/i.test(combined)) return 'gloves';
  if (/sleeve|arm/i.test(combined)) return 'sleeves';
  if (/collar|shoulder|mantle|pauldron|lapel/i.test(combined)) return 'collarShoulders';
  if (/hood|cowl/i.test(combined)) return 'hood';
  if (/cloak|cape/i.test(combined)) return 'cloak';
  return 'longcoat';
}

/** Validates skinning weights & indices on a SkinnedMesh geometry. */
export function validateSkinnedMeshWeights(mesh: THREE.SkinnedMesh): SkinWeightValidationResult {
  const geo = mesh.geometry;
  const weightAttr = geo.getAttribute('skinWeight');
  const posAttr = geo.getAttribute('position');
  if (!weightAttr || !posAttr) {
    return { valid: false, vertexCount: posAttr?.count ?? 0, invalidWeightCount: posAttr?.count ?? 0, maxWeightSumError: 1 };
  }

  let invalid = 0;
  let maxErr = 0;
  for (let i = 0; i < weightAttr.count; i++) {
    const w0 = weightAttr.getX(i);
    const w1 = weightAttr.getY(i);
    const w2 = weightAttr.getZ(i);
    const w3 = weightAttr.getW(i);
    if (!Number.isFinite(w0) || !Number.isFinite(w1) || !Number.isFinite(w2) || !Number.isFinite(w3)) {
      invalid++;
      continue;
    }
    const sum = w0 + w1 + w2 + w3;
    const err = Math.abs(sum - 1);
    if (err > maxErr) maxErr = err;
    if (sum < 0.05) invalid++;
  }

  return {
    valid: invalid === 0 && maxErr < 0.08,
    vertexCount: weightAttr.count,
    invalidWeightCount: invalid,
    maxWeightSumError: maxErr,
  };
}

/**
 * Patches a `MeshStandardMaterial` with a directional contour cutout reveal (`alphaTest`-style `discard`)
 * so clothing visibly assembles upward/along limbs with full PBR shading and zero transparent overdraw.
 */
function patchGarmentMaterialWithReveal(
  rawMat: THREE.Material,
  slot: OutfitGarmentSlot,
  minY: number,
  maxY: number,
  sharedRevealUniform?: { value: number },
  sharedEdgeColorUniform?: { value: THREE.Color },
  sharedTimeUniform?: { value: number },
  sharedWindUniform?: { value: number },
  clothWaveDirZ = 1
): {
  material: THREE.MeshStandardMaterial;
  revealUniform: { value: number };
  edgeColorUniform: { value: THREE.Color };
  timeUniform: { value: number };
  windUniform: { value: number };
} {
  const mat = (
    (rawMat as THREE.MeshStandardMaterial).isMeshStandardMaterial
      ? rawMat.clone()
      : new THREE.MeshStandardMaterial({
          color: (rawMat as THREE.MeshBasicMaterial)?.color?.clone() ?? new THREE.Color('#1a162b'),
          map: (rawMat as THREE.MeshBasicMaterial)?.map ?? null,
          roughness: 0.62,
          metalness: slot === 'belt' ? 0.55 : 0.14,
        })
  ) as THREE.MeshStandardMaterial;

  mat.side = THREE.DoubleSide;
  mat.transparent = false;
  mat.depthWrite = true;
  mat.roughness = Math.min(Math.max(mat.roughness ?? 0.6, 0.24), 0.85);

  const revealUniform = sharedRevealUniform ?? { value: 0 };
  const edgeColorUniform = sharedEdgeColorUniform ?? { value: new THREE.Color('#a855f7') };
  const timeUniform = sharedTimeUniform ?? { value: 0 };
  const windUniform = sharedWindUniform ?? { value: 0.2 };
  const span = Math.max(0.05, maxY - minY);
  const topDown = slot === 'hood' || slot === 'cloak' || slot === 'sleeves' ? 1.0 : 0.0;
  const isFlowCloth = slot === 'cloak' || slot === 'longcoat';

  mat.customProgramCacheKey = () => `shadow-garment-reveal-${slot}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uShadowReveal = revealUniform;
    shader.uniforms.uShadowEdgeColor = edgeColorUniform;
    shader.uniforms.uClothTime = timeUniform;
    shader.uniforms.uClothWind = windUniform;
    shader.uniforms.uMinY = { value: minY };
    shader.uniforms.uSpanY = { value: span };
    shader.uniforms.uTopDown = { value: topDown };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uClothTime;
        uniform float uClothWind;
        varying float vGarmentHeightNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vGarmentHeightNorm = clamp((position.y - ${minY.toFixed(4)}) / ${span.toFixed(4)}, 0.0, 1.0);
        ${
          isFlowCloth
            ? `
        float hemFlex = pow(clamp(1.0 - vGarmentHeightNorm, 0.0, 1.0), 1.45);
        float clothWave = sin(uClothTime * (3.2 + uClothWind * 3.5) + transformed.x * 6.5 - vGarmentHeightNorm * 5.0) * (0.018 + uClothWind * 0.042) * hemFlex;
        float clothDrag = (${clothWaveDirZ.toFixed(1)}) * (uClothWind * ${slot === 'cloak' ? '0.24' : '0.07'} * hemFlex);
        transformed.z += clothDrag + clothWave;
        transformed.x += cos(uClothTime * 2.6 + transformed.y * 4.2) * (0.012 + uClothWind * 0.018) * hemFlex;
        `
            : ''
        }`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uShadowReveal;
        uniform vec3 uShadowEdgeColor;
        uniform float uTopDown;
        varying float vGarmentHeightNorm;`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if (uShadowReveal <= 0.002) discard;
        float progressAxis = mix(vGarmentHeightNorm, 1.0 - vGarmentHeightNorm, uTopDown);
        float revealDist = uShadowReveal - progressAxis;
        if (revealDist < 0.0) discard;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float edgeGlow = exp(-pow(max(0.0, uShadowReveal - mix(vGarmentHeightNorm, 1.0 - vGarmentHeightNorm, uTopDown)) / 0.06, 2.0));
        float assemblyActive = smoothstep(0.0, 0.08, uShadowReveal) * (1.0 - smoothstep(0.92, 1.0, uShadowReveal));
        totalEmissiveRadiance += uShadowEdgeColor * edgeGlow * assemblyActive * 1.35;`
      );
  };
  mat.needsUpdate = true;

  return { material: mat, revealUniform, edgeColorUniform, timeUniform, windUniform };
}

/**
 * Re-binds an authored external Shadow outfit `.glb` directly onto the target player character's
 * live `THREE.Skeleton` across VRM, Mixamo, ReadyPlayerMe, and Quaternius skeletons.
 */
export function bindOutfitToCharacterSkeleton(
  outfitScene: THREE.Object3D,
  targetCharacterRoot: THREE.Object3D,
  sockets: CharacterBoneSockets,
  isVrmModel: boolean
): BoundShadowOutfit {
  const cloned = cloneSkinned(outfitScene);
  cloned.updateMatrixWorld(true);
  targetCharacterRoot.updateMatrixWorld(true);

  const group = new THREE.Group();
  group.name = 'ShadowSovereignBoundOutfit';

  // Compute uniform scale & facing direction matching target skeleton
  let outfitHipsY = 0.9;
  const footTmp = new THREE.Vector3();
  const toeTmp = new THREE.Vector3();
  let hasFoot = false;
  let hasToe = false;
  cloned.traverse((obj) => {
    const key = resolveCanonicalBoneKey(obj.name);
    if (key === 'hips') {
      const wp = new THREE.Vector3();
      obj.getWorldPosition(wp);
      if (wp.y > 0.1) outfitHipsY = wp.y;
    } else if (key === 'leftFoot') {
      obj.getWorldPosition(footTmp);
      hasFoot = true;
    } else if (key === 'leftToe') {
      obj.getWorldPosition(toeTmp);
      hasToe = true;
    }
  });
  let targetHipsY = outfitHipsY;
  if (sockets.hips) {
    const wp = new THREE.Vector3();
    const localWp = new THREE.Vector3();
    sockets.hips.getWorldPosition(wp);
    targetCharacterRoot.worldToLocal(localWp.copy(wp));
    if (localWp.y > 0.05) targetHipsY = localWp.y;
  }
  const outfitFacesNegZ = hasFoot && hasToe ? toeTmp.z < footTmp.z : false;
  const fitScale = THREE.MathUtils.clamp(targetHipsY / Math.max(0.1, outfitHipsY), 0.25, 4.0);
  group.scale.setScalar(fitScale);
  group.rotation.y = outfitFacesNegZ !== isVrmModel ? Math.PI : 0;
  targetCharacterRoot.add(group);

  // Map target skeleton bones AND their original rest-pose boneInverses from target's existing SkinnedMeshes
  const targetBoneByName = new Map<string, THREE.Bone>();
  const targetBoneByCanonical = new Map<CanonicalBoneKey, THREE.Bone>();
  const targetBindInverseByBone = new Map<THREE.Bone, THREE.Matrix4>();
  let targetSrcBindMatrix: THREE.Matrix4 | null = null;

  targetCharacterRoot.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) {
      const bone = obj as THREE.Bone;
      targetBoneByName.set(bone.name, bone);
      const canon = resolveCanonicalBoneKey(bone.name);
      if (canon && !targetBoneByCanonical.has(canon)) {
        targetBoneByCanonical.set(canon, bone);
      }
    }
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const sm = obj as THREE.SkinnedMesh;
      if (!targetSrcBindMatrix) {
        targetSrcBindMatrix = sm.bindMatrix.clone();
      }
      const skel = sm.skeleton;
      if (skel) {
        for (let bi = 0; bi < skel.bones.length; bi++) {
          const b = skel.bones[bi];
          const inv = skel.boneInverses[bi];
          if (b && inv && !targetBindInverseByBone.has(b)) {
            targetBindInverseByBone.set(b, inv.clone());
          }
        }
      }
    }
  });

  const parts: BoundOutfitPart[] = [];
  const toAttach: THREE.Object3D[] = [];

  cloned.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const firstMatName = rawMats[0]?.name ?? '';
    if (isExcludedBodyIdentityMesh(mesh.name, firstMatName)) {
      mesh.visible = false;
      return;
    }
    toAttach.push(mesh);
  });

  targetCharacterRoot.updateMatrixWorld(true);
  const rootBindMatrix = targetSrcBindMatrix ?? new THREE.Matrix4();
  // In VRM (-Z forward), back is +Z (+1); in Mixamo (+Z forward), back is -Z (-1)
  const clothWaveDirZ = outfitFacesNegZ ? 1 : -1;

  for (const node of toAttach) {
    const mesh = node as THREE.Mesh;
    const slot = classifyOutfitPart(mesh.name, (mesh.material as THREE.Material)?.name ?? '');
    mesh.userData.__isShadowOutfitMesh = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;

    const geo = mesh.geometry.clone();
    geo.computeBoundingBox();
    const minY = geo.boundingBox?.min.y ?? 0;
    const maxY = geo.boundingBox?.max.y ?? 1.6;

    const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const sharedReveal = { value: 0 };
    const sharedEdge = { value: new THREE.Color('#a855f7') };
    const sharedTime = { value: 0 };
    const sharedWind = { value: 0.2 };
    const patchedFirst = patchGarmentMaterialWithReveal(
      rawMats[0],
      slot,
      minY,
      maxY,
      sharedReveal,
      sharedEdge,
      sharedTime,
      sharedWind,
      clothWaveDirZ
    );
    mesh.geometry = geo;
    mesh.material =
      rawMats.length > 1
        ? [
            patchedFirst.material,
            ...rawMats
              .slice(1)
              .map((m) =>
                patchGarmentMaterialWithReveal(
                  m,
                  slot,
                  minY,
                  maxY,
                  sharedReveal,
                  sharedEdge,
                  sharedTime,
                  sharedWind,
                  clothWaveDirZ
                ).material
              ),
          ]
        : patchedFirst.material;

    group.add(mesh);

    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
      const skinned = mesh as THREE.SkinnedMesh;
      const oldSkel = skinned.skeleton;
      if (oldSkel && oldSkel.bones.length > 0) {
        const reboundBones: THREE.Bone[] = [];
        const reboundInverses: THREE.Matrix4[] = [];

        for (let i = 0; i < oldSkel.bones.length; i++) {
          const origBone = oldSkel.bones[i];
          const canon = resolveCanonicalBoneKey(origBone.name);
          const matchedTarget =
            targetBoneByName.get(origBone.name) ??
            (canon ? targetBoneByCanonical.get(canon) : undefined) ??
            targetBoneByCanonical.get('hips');

          if (matchedTarget) {
            reboundBones.push(matchedTarget);
            const restInv = targetBindInverseByBone.get(matchedTarget);
            if (restInv) {
              reboundInverses.push(restInv.clone());
            } else if (oldSkel.boneInverses[i]) {
              reboundInverses.push(oldSkel.boneInverses[i].clone());
            } else {
              matchedTarget.updateMatrixWorld(true);
              reboundInverses.push(matchedTarget.matrixWorld.clone().invert());
            }
          } else {
            reboundBones.push(origBone);
            reboundInverses.push(oldSkel.boneInverses[i]?.clone() ?? new THREE.Matrix4());
          }
        }

        const nextSkeleton = new THREE.Skeleton(reboundBones, reboundInverses);
        skinned.bind(nextSkeleton, rootBindMatrix.clone());
      }
    }

    mesh.visible = false;
    parts.push({
      mesh,
      slot,
      revealUniform: sharedReveal,
      edgeColorUniform: sharedEdge,
      timeUniform: sharedTime,
      windUniform: sharedWind,
      minY,
      maxY,
    });
  }

  return {
    group,
    parts,
    dispose: () => {
      targetCharacterRoot.remove(group);
      for (const p of parts) {
        p.mesh.geometry.dispose();
        const mats = Array.isArray(p.mesh.material) ? p.mesh.material : [p.mesh.material];
        for (const m of mats) m?.dispose();
      }
    },
  };
}

/** Maps 9-phase `PartRevealMap` values cleanly to every bound garment mesh. */
export function applyPartRevealsToOutfit(
  outfit: BoundShadowOutfit,
  reveals: PartRevealMap
): void {
  for (const part of outfit.parts) {
    const val = reveals[part.slot];
    part.revealUniform.value = val;
    part.mesh.visible = val > 0.005;
  }
}

/** Updates GPU cloak & coat-hem secondary wave uniforms cleanly in `useFrame` (zero JS bone allocations). */
export function updateCloakSecondaryMotion(
  outfit: BoundShadowOutfit,
  elapsedSec: number,
  horizSpeed: number,
  yawRate: number
): void {
  const wind = THREE.MathUtils.clamp(horizSpeed / 11 + Math.abs(yawRate) * 0.05, 0.18, 1.0);
  for (const part of outfit.parts) {
    part.timeUniform.value = elapsedSec;
    part.windUniform.value = wind;
  }
}
