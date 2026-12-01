/**
 * ModularCharacter.tsx
 * Helpers for dynamic material tinting (supporting both PBR MeshStandardMaterial
 * and VRM unlit MeshBasicMaterial) and bone-socket lookup across Mixamo,
 * VRoid (J_Bip_*), and Quaternius skeletons.
 */

import { Suspense, useMemo } from 'react';
import { createPortal } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  BOOTS_OPTIONS,
  CharacterAppearanceConfig,
  HAIR_OPTIONS,
  OUTFIT_OPTIONS,
  STAFF_OPTIONS,
} from '../core/characterConfig';

export interface CharacterBoneSockets {
  head: THREE.Object3D | null;
  neck: THREE.Object3D | null;
  chest: THREE.Object3D | null;
  upperChest: THREE.Object3D | null;
  spine: THREE.Object3D | null;
  hips: THREE.Object3D | null;
  leftHand: THREE.Object3D | null;
  rightHand: THREE.Object3D | null;
  leftFoot: THREE.Object3D | null;
  rightFoot: THREE.Object3D | null;
  leftToe: THREE.Object3D | null;
  rightToe: THREE.Object3D | null;
  leftLowerLeg: THREE.Object3D | null;
  rightLowerLeg: THREE.Object3D | null;
  leftUpperLeg: THREE.Object3D | null;
  rightUpperLeg: THREE.Object3D | null;
  leftShoulder: THREE.Object3D | null;
  rightShoulder: THREE.Object3D | null;
  leftUpperArm: THREE.Object3D | null;
  rightUpperArm: THREE.Object3D | null;
  leftLowerArm: THREE.Object3D | null;
  rightLowerArm: THREE.Object3D | null;
}

export function findCharacterBoneSockets(root: THREE.Object3D): CharacterBoneSockets {
  const sockets: CharacterBoneSockets = {
    head: null,
    neck: null,
    chest: null,
    upperChest: null,
    spine: null,
    hips: null,
    leftHand: null,
    rightHand: null,
    leftFoot: null,
    rightFoot: null,
    leftToe: null,
    rightToe: null,
    leftLowerLeg: null,
    rightLowerLeg: null,
    leftUpperLeg: null,
    rightUpperLeg: null,
    leftShoulder: null,
    rightShoulder: null,
    leftUpperArm: null,
    rightUpperArm: null,
    leftLowerArm: null,
    rightLowerArm: null,
  };

  root.traverse((obj) => {
    const n = obj.name;
    if (!sockets.head && /^(J_Bip_C_Head|mixamorig:?Head|Head|Bip001[\s_]+Head)(_\d+)?$/i.test(n)) {
      sockets.head = obj;
    } else if (!sockets.neck && /^(J_Bip_C_Neck|mixamorig:?Neck|Neck|Bip001[\s_]+Neck)(_\d+)?$/i.test(n)) {
      sockets.neck = obj;
    } else if (
      !sockets.upperChest &&
      /^(J_Bip_C_UpperChest|mixamorig:?Spine2|Spine2|Bip001[\s_]+Spine2)(_\d+)?$/i.test(n)
    ) {
      sockets.upperChest = obj;
    } else if (
      !sockets.chest &&
      /^(J_Bip_C_Chest|J_Bip_C_UpperChest|mixamorig:?Spine2|mixamorig:?Spine1|Chest|Torso|Spine1|Bip001[\s_]+Spine1)(_\d+)?$/i.test(n)
    ) {
      sockets.chest = obj;
    } else if (
      !sockets.spine &&
      /^(J_Bip_C_Spine|mixamorig:?Spine|Spine|Abdomen|Bip001[\s_]+Spine)(_\d+)?$/i.test(n)
    ) {
      sockets.spine = obj;
    } else if (
      !sockets.hips &&
      /^(J_Bip_C_Hips|mixamorig:?Hips|Hips|Bip001[\s_]+Pelvis)(_\d+)?$/i.test(n)
    ) {
      sockets.hips = obj;
    } else if (
      !sockets.leftHand &&
      /^(J_Bip_L_Hand|mixamorig:?LeftHand|LeftHand|Hand\.L|Bip001[\s_]+L[\s_]+Hand)(_\d+)?$/i.test(n)
    ) {
      sockets.leftHand = obj;
    } else if (
      !sockets.rightHand &&
      /^(J_Bip_R_Hand|mixamorig:?RightHand|RightHand|Hand\.R|Bip001[\s_]+R[\s_]+Hand)(_\d+)?$/i.test(n)
    ) {
      sockets.rightHand = obj;
    } else if (
      !sockets.leftToe &&
      /^(J_Bip_L_ToeBase|mixamorig:?LeftToeBase|LeftToeBase|Toe\.L|Bip001[\s_]+L[\s_]+Toe0)(_\d+)?$/i.test(n)
    ) {
      sockets.leftToe = obj;
    } else if (
      !sockets.rightToe &&
      /^(J_Bip_R_ToeBase|mixamorig:?RightToeBase|RightToeBase|Toe\.R|Bip001[\s_]+R[\s_]+Toe0)(_\d+)?$/i.test(n)
    ) {
      sockets.rightToe = obj;
    } else if (
      !sockets.leftFoot &&
      /^(J_Bip_L_Foot|mixamorig:?LeftFoot|LeftFoot|Foot\.L|Bip001[\s_]+L[\s_]+Foot)(_\d+)?$/i.test(n)
    ) {
      sockets.leftFoot = obj;
    } else if (
      !sockets.rightFoot &&
      /^(J_Bip_R_Foot|mixamorig:?RightFoot|RightFoot|Foot\.R|Bip001[\s_]+R[\s_]+Foot)(_\d+)?$/i.test(n)
    ) {
      sockets.rightFoot = obj;
    } else if (
      !sockets.leftLowerLeg &&
      /^(J_Bip_L_LowerLeg|mixamorig:?LeftLeg|LeftLeg|LowerLeg\.L|Bip001[\s_]+L[\s_]+Calf)(_\d+)?$/i.test(n)
    ) {
      sockets.leftLowerLeg = obj;
    } else if (
      !sockets.rightLowerLeg &&
      /^(J_Bip_R_LowerLeg|mixamorig:?RightLeg|RightLeg|LowerLeg\.R|Bip001[\s_]+R[\s_]+Calf)(_\d+)?$/i.test(n)
    ) {
      sockets.rightLowerLeg = obj;
    } else if (
      !sockets.leftUpperLeg &&
      /^(J_Bip_L_UpperLeg|mixamorig:?LeftUpLeg|LeftUpLeg|UpperLeg\.L|Bip001[\s_]+L[\s_]+Thigh)(_\d+)?$/i.test(n)
    ) {
      sockets.leftUpperLeg = obj;
    } else if (
      !sockets.rightUpperLeg &&
      /^(J_Bip_R_UpperLeg|mixamorig:?RightUpLeg|RightUpLeg|UpperLeg\.R|Bip001[\s_]+R[\s_]+Thigh)(_\d+)?$/i.test(n)
    ) {
      sockets.rightUpperLeg = obj;
    } else if (
      !sockets.leftShoulder &&
      /^(J_Bip_L_Shoulder|mixamorig:?LeftShoulder|LeftShoulder|Shoulder\.L|Bip001[\s_]+L[\s_]+Clavicle)(_\d+)?$/i.test(n)
    ) {
      sockets.leftShoulder = obj;
    } else if (
      !sockets.rightShoulder &&
      /^(J_Bip_R_Shoulder|mixamorig:?RightShoulder|RightShoulder|Shoulder\.R|Bip001[\s_]+R[\s_]+Clavicle)(_\d+)?$/i.test(n)
    ) {
      sockets.rightShoulder = obj;
    } else if (
      !sockets.leftUpperArm &&
      /^(J_Bip_L_UpperArm|mixamorig:?LeftArm|LeftArm|UpperArm\.L|Bip001[\s_]+L[\s_]+UpperArm)(_\d+)?$/i.test(n)
    ) {
      sockets.leftUpperArm = obj;
    } else if (
      !sockets.rightUpperArm &&
      /^(J_Bip_R_UpperArm|mixamorig:?RightArm|RightArm|UpperArm\.R|Bip001[\s_]+R[\s_]+UpperArm)(_\d+)?$/i.test(n)
    ) {
      sockets.rightUpperArm = obj;
    } else if (
      !sockets.leftLowerArm &&
      /^(J_Bip_L_LowerArm|mixamorig:?LeftForeArm|LeftForeArm|LowerArm\.L|Bip001[\s_]+L[\s_]+Forearm)(_\d+)?$/i.test(n)
    ) {
      sockets.leftLowerArm = obj;
    } else if (
      !sockets.rightLowerArm &&
      /^(J_Bip_R_LowerArm|mixamorig:?RightForeArm|RightForeArm|LowerArm\.R|Bip001[\s_]+R[\s_]+Forearm)(_\d+)?$/i.test(n)
    ) {
      sockets.rightLowerArm = obj;
    }
  });

  if (!sockets.chest && sockets.upperChest) sockets.chest = sockets.upperChest;
  return sockets;
}

/**
 * Applies dynamic appearance color tints to cloned materials on a character scene
 * without mutating shared GLTF caches. Preserves VRM face/skin/eye/glasses textures.
 */
export function applyAppearanceTints(
  root: THREE.Object3D,
  config: CharacterAppearanceConfig
): void {
  const outfitTintBoost =
    config.outfitId === 'arcane_coat'
      ? 0.85
      : config.outfitId === 'wanderer_tunic'
        ? 1.12
        : 1.0;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const meshName = mesh.name || '';
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (!mat) continue;
      const isStd = Boolean((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial);
      const isBasic = Boolean((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial);
      if (!isStd && !isBasic) continue;

      const typed = mat as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
      const matName = typed.name || '';
      const combined = `${meshName} ${matName}`;

      // Never overwrite delicate VRM face features, eyebrows, eyelashes, eye whites, skin, or glasses lenses
      if (
        /FaceMouth|FaceBrow|FaceEyelash|FaceEyeline|EyeWhite|EyeHighlight|GlassesLow|SKIN/i.test(
          matName
        )
      ) {
        continue;
      }

      if (/EyeIris|Eye|Iris|Pupil/i.test(combined)) {
        if (typed.map) {
          typed.color.set(config.colors.eyes);
        } else {
          typed.color.set(config.colors.eyes);
          if (isStd) {
            const std = typed as THREE.MeshStandardMaterial;
            std.emissive.set(config.colors.eyes);
            std.emissiveIntensity = 0.65;
          }
        }
      } else if (/HairBack|Hair_0|Hair|Beard|Bang|Pony/i.test(combined)) {
        typed.color.set(config.colors.hair);
      } else if (/Shoes|Footwear|Boot|Shoe/i.test(combined)) {
        if (config.bootsId === 'arcane_greaves') {
          typed.color.set('#475569');
          if (isStd) (typed as THREE.MeshStandardMaterial).metalness = 0.4;
        } else if (config.bootsId === 'leather_boots') {
          typed.color.set('#7c4a2d');
          if (isStd) (typed as THREE.MeshStandardMaterial).metalness = 0.05;
        } else {
          typed.color.set(config.colors.clothing);
        }
      } else if (/Tops|Bottoms|CLOTH|Outfit_Top|Outfit_Bottom|Cloth|Coat|Suit|Shirt|Robe|Jacket|Pants|Outfit|Torso/i.test(combined)) {
        // VRM unlit MeshBasicMaterial renders full-bright without lighting; gently tame pure-white multipliers so sweaters don't clip
        const unlitBalance = isBasic ? 0.84 : 1.0;
        typed.color.set(config.colors.clothing).multiplyScalar(outfitTintBoost * unlitBalance);
      }
      typed.needsUpdate = true;
      delete typed.userData.__shadowSnap;
    }
  });
}

interface ShadowMatSnapshot {
  color: THREE.Color;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
  visible?: boolean;
  transparent: boolean;
  opacity: number;
  depthWrite: boolean;
}

const SHADOW_RIM_ACCENT = new THREE.Color('#8b5cf6');
const SHADOW_BOOT_ACCENT = new THREE.Color('#6366f1');

export interface ShadowRevealProgress {
  /** Overall normalized sweep (0..1.08) used for pulse contour feedback. */
  sweep01: number;
  /** True only when an authored external Shadow outfit .glb has replaced the base garment slots. */
  hasExternalOutfit: boolean;
  /** Per-slot replacement weights (0..1) when external outfit meshes cover that base slot. */
  shoesReplaced01?: number;
  bottomsReplaced01?: number;
  topsReplaced01?: number;
}

/**
 * Non-destructive Shadow transformation pass on base character meshes:
 * - Strictly preserves face, eyes, hair, skin, and facial structure (NO black silhouette darkening).
 * - Never crushes base clothing textures into flat black under dark ambient lighting.
 * - When an authored external outfit `.glb` is bound (`hasExternalOutfit = true`), cleanly masks out
 *   only the covered base cloth sub-materials (`Shoes`, `Bottoms`, `Tops`) as each garment forms.
 * - Otherwise, pulses a subtle contoured rim highlight along the active anatomical zone without
 *   pretending color tinting is a new outfit.
 */
export function applyShadowSovereignTransition(
  root: THREE.Object3D,
  _config: CharacterAppearanceConfig | undefined,
  active: boolean,
  sweepOrProgress: number | ShadowRevealProgress
): void {
  const opts: ShadowRevealProgress =
    typeof sweepOrProgress === 'number'
      ? { sweep01: sweepOrProgress, hasExternalOutfit: false }
      : sweepOrProgress;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (mesh.userData.__isShadowOutfitMesh) return;
    const meshName = mesh.name || '';
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (!mat) continue;
      const isStd = Boolean((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial);
      const isBasic = Boolean((mat as THREE.MeshBasicMaterial).isMeshBasicMaterial);
      if (!isStd && !isBasic) continue;

      const typed = mat as THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
      const matName = typed.name || '';
      const combined = `${meshName} ${matName}`;

      const existingSnap = typed.userData.__shadowSnap as ShadowMatSnapshot | undefined;
      if (!existingSnap || !(existingSnap.color instanceof THREE.Color)) {
        typed.userData.__shadowSnap = {
          color: typed.color.clone(),
          emissive: isStd ? (typed as THREE.MeshStandardMaterial).emissive.clone() : undefined,
          emissiveIntensity: isStd ? (typed as THREE.MeshStandardMaterial).emissiveIntensity : undefined,
          roughness: isStd ? (typed as THREE.MeshStandardMaterial).roughness : undefined,
          metalness: isStd ? (typed as THREE.MeshStandardMaterial).metalness : undefined,
          visible: typed.visible,
          transparent: typed.transparent,
          opacity: typed.opacity,
          depthWrite: typed.depthWrite,
        } satisfies ShadowMatSnapshot;
      }
      const snap = typed.userData.__shadowSnap as ShadowMatSnapshot;

      if (!active) {
        if (snap.color instanceof THREE.Color) {
          typed.color.copy(snap.color);
        }
        typed.visible = snap.visible ?? true;
        typed.transparent = snap.transparent;
        typed.opacity = snap.opacity;
        typed.depthWrite = snap.depthWrite;
        if (isStd) {
          const std = typed as THREE.MeshStandardMaterial;
          if (snap.emissive instanceof THREE.Color) {
            std.emissive.copy(snap.emissive);
          }
          std.emissiveIntensity = snap.emissiveIntensity ?? 0;
          std.roughness = snap.roughness ?? 0.72;
          std.metalness = snap.metalness ?? 0;
        }
        typed.needsUpdate = true;
        continue;
      }

      // Strictly preserve face, eyes, hair, skin, and glasses identity & lighting
      if (
        /FaceMouth|FaceBrow|FaceEyelash|FaceEyeline|EyeWhite|EyeHighlight|EyeIris|Glasses|Hair|SKIN/i.test(
          combined
        )
      ) {
        continue;
      }

      const isBoots = /Shoes|Footwear|Boot|Shoe/i.test(combined);
      const isLower = /Bottoms|Pants|Skirt|Leg|Greave/i.test(combined);
      const isUpper = /Tops|CLOTH|Outfit_Top|Cloth|Coat|Suit|Shirt|Robe|Jacket|Outfit|Torso/i.test(
        combined
      );

      if (!isBoots && !isLower && !isUpper) continue;

      if (opts.hasExternalOutfit) {
        const replaced = isBoots
          ? (opts.shoesReplaced01 ?? 0)
          : isLower
            ? (opts.bottomsReplaced01 ?? 0)
            : (opts.topsReplaced01 ?? 0);
        // Hide covered base clothing cleanly once the newly rigged garment settles over it
        const hideUnderCloth = replaced > 0.65;
        typed.visible = !hideUnderCloth;
        if (snap.color instanceof THREE.Color) {
          typed.color.copy(snap.color);
        }
        if (isStd && snap.emissive instanceof THREE.Color) {
          (typed as THREE.MeshStandardMaterial).emissive.copy(snap.emissive);
          (typed as THREE.MeshStandardMaterial).emissiveIntensity = snap.emissiveIntensity ?? 0;
        }
        typed.needsUpdate = true;
        continue;
      }

      // Without external outfit .glb loaded yet: keep full original lighting/albedo readability
      // and pulse only a subtle narrow contour wave while assembling.
      typed.visible = true;
      if (snap.color instanceof THREE.Color) {
        typed.color.copy(snap.color);
      }
      const slotHeight = isBoots ? 0.14 : isLower ? 0.42 : 0.7;
      const wavePeak = Math.max(0, 1 - Math.abs(opts.sweep01 - slotHeight) / 0.18);

      if (isStd) {
        const std = typed as THREE.MeshStandardMaterial;
        const baseEm = snap.emissive instanceof THREE.Color ? snap.emissive : SHADOW_RIM_ACCENT;
        std.emissive
          .copy(baseEm)
          .lerp(isBoots ? SHADOW_BOOT_ACCENT : SHADOW_RIM_ACCENT, wavePeak * 0.75);
        std.emissiveIntensity = (snap.emissiveIntensity ?? 0) + wavePeak * 0.65;
      }
      typed.needsUpdate = true;
    }
  });
}

function AttachedGlbProp({
  url,
  position,
  rotation,
  scale,
  tintColor,
  emissiveOrbColor,
}: {
  url: string;
  position: [number, number, number];
  rotation: [number, number, number];
  scale: number;
  tintColor?: string;
  emissiveOrbColor?: string;
}) {
  const gltf = useGLTF(url);

  const cloned = useMemo(() => {
    const c = cloneSkinned(gltf.scene);
    c.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const nextMats = mats.map((m) => {
          if (!m) return m;
          const cm = m.clone();
          if ((cm as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = cm as THREE.MeshStandardMaterial;
            if (emissiveOrbColor && /Orb|Crystal|Gem|Tip|Glow|Magic/i.test(`${mesh.name} ${std.name}`)) {
              std.color.set(emissiveOrbColor);
              std.emissive.set(emissiveOrbColor);
              std.emissiveIntensity = 2.4;
              std.toneMapped = false;
            } else if (tintColor) {
              std.color.lerp(new THREE.Color(tintColor), 0.55);
            }
          }
          return cm;
        });
        mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
      }
    });
    return c;
  }, [gltf.scene, tintColor, emissiveOrbColor]);

  return (
    <group position={position} rotation={rotation} scale={scale}>
      <primitive object={cloned} />
    </group>
  );
}

interface ModularCharacterAttachmentsProps {
  sockets: CharacterBoneSockets;
  config: CharacterAppearanceConfig;
  handInvScale?: number;
  showStaff?: boolean;
}

/**
 * Portals optional .glb attachments onto the character's live skeleton bone sockets.
 */
export function ModularCharacterAttachments({
  sockets,
  config,
  handInvScale = 1,
  showStaff = true,
}: ModularCharacterAttachmentsProps) {
  const hairOpt = HAIR_OPTIONS.find((h) => h.id === config.hairId);
  const staffOpt = STAFF_OPTIONS.find((s) => s.id === config.staffId);
  void OUTFIT_OPTIONS;
  void BOOTS_OPTIONS;

  return (
    <>
      {sockets.head && hairOpt?.modelUrl && (
        <Suspense fallback={null}>
          {createPortal(
            <AttachedGlbProp
              url={hairOpt.modelUrl}
              position={[0, 0.16 * handInvScale, 0]}
              rotation={[0, 0, 0]}
              scale={0.34 * handInvScale}
              tintColor={config.colors.hair}
              emissiveOrbColor={config.colors.staffOrb}
            />,
            sockets.head
          )}
        </Suspense>
      )}

      {showStaff && sockets.rightHand && staffOpt?.modelUrl && (
        <Suspense fallback={null}>
          {createPortal(
            <AttachedGlbProp
              url={staffOpt.modelUrl}
              position={[0, 0.04 * handInvScale, 0.02 * handInvScale]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={0.85 * handInvScale}
              emissiveOrbColor={config.colors.staffOrb}
            />,
            sockets.rightHand
          )}
        </Suspense>
      )}
    </>
  );
}
