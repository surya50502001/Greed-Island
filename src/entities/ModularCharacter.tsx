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
  chest: THREE.Object3D | null;
  hips: THREE.Object3D | null;
  rightHand: THREE.Object3D | null;
  leftFoot: THREE.Object3D | null;
  rightFoot: THREE.Object3D | null;
  leftLowerLeg: THREE.Object3D | null;
  rightLowerLeg: THREE.Object3D | null;
  leftUpperArm: THREE.Object3D | null;
  rightUpperArm: THREE.Object3D | null;
  leftLowerArm: THREE.Object3D | null;
  rightLowerArm: THREE.Object3D | null;
}

export function findCharacterBoneSockets(root: THREE.Object3D): CharacterBoneSockets {
  const sockets: CharacterBoneSockets = {
    head: null,
    chest: null,
    hips: null,
    rightHand: null,
    leftFoot: null,
    rightFoot: null,
    leftLowerLeg: null,
    rightLowerLeg: null,
    leftUpperArm: null,
    rightUpperArm: null,
    leftLowerArm: null,
    rightLowerArm: null,
  };

  root.traverse((obj) => {
    const n = obj.name;
    if (!sockets.head && /^(J_Bip_C_Head|mixamorig:?Head|Head|Bip001[\s_]+Head)(_\d+)?$/i.test(n)) {
      sockets.head = obj;
    } else if (
      !sockets.chest &&
      /^(J_Bip_C_UpperChest|J_Bip_C_Chest|mixamorig:?Spine2|Chest|Spine2|Bip001[\s_]+Spine2)(_\d+)?$/i.test(n)
    ) {
      sockets.chest = obj;
    } else if (
      !sockets.hips &&
      /^(J_Bip_C_Hips|mixamorig:?Hips|Hips|Bip001[\s_]+Pelvis)(_\d+)?$/i.test(n)
    ) {
      sockets.hips = obj;
    } else if (
      !sockets.rightHand &&
      /^(J_Bip_R_Hand|mixamorig:?RightHand|RightHand|Hand\.R|Bip001[\s_]+R[\s_]+Hand)(_\d+)?$/i.test(n)
    ) {
      sockets.rightHand = obj;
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
      /^(J_Bip_L_LowerLeg|mixamorig:?LeftLeg|LeftLeg|Bip001[\s_]+L[\s_]+Calf)(_\d+)?$/i.test(n)
    ) {
      sockets.leftLowerLeg = obj;
    } else if (
      !sockets.rightLowerLeg &&
      /^(J_Bip_R_LowerLeg|mixamorig:?RightLeg|RightLeg|Bip001[\s_]+R[\s_]+Calf)(_\d+)?$/i.test(n)
    ) {
      sockets.rightLowerLeg = obj;
    } else if (
      !sockets.leftUpperArm &&
      /^(J_Bip_L_UpperArm|mixamorig:?LeftArm|LeftUpperArm|UpperArm\.L|Bip001[\s_]+L[\s_]+UpperArm)(_\d+)?$/i.test(n)
    ) {
      sockets.leftUpperArm = obj;
    } else if (
      !sockets.rightUpperArm &&
      /^(J_Bip_R_UpperArm|mixamorig:?RightArm|RightUpperArm|UpperArm\.R|Bip001[\s_]+R[\s_]+UpperArm)(_\d+)?$/i.test(n)
    ) {
      sockets.rightUpperArm = obj;
    } else if (
      !sockets.leftLowerArm &&
      /^(J_Bip_L_LowerArm|mixamorig:?LeftForeArm|LeftLowerArm|LowerArm\.L|Bip001[\s_]+L[\s_]+Forearm)(_\d+)?$/i.test(n)
    ) {
      sockets.leftLowerArm = obj;
    } else if (
      !sockets.rightLowerArm &&
      /^(J_Bip_R_LowerArm|mixamorig:?RightForeArm|RightLowerArm|LowerArm\.R|Bip001[\s_]+R[\s_]+Forearm)(_\d+)?$/i.test(n)
    ) {
      sockets.rightLowerArm = obj;
    }
  });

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
    }
  });
}

interface ShadowMatSnapshot {
  color: THREE.Color;
  emissive?: THREE.Color;
  emissiveIntensity?: number;
  roughness?: number;
  metalness?: number;
}

const SHADOW_COLOR_BOOTS = new THREE.Color('#19132e');
const SHADOW_COLOR_PANTS = new THREE.Color('#100c1f');
const SHADOW_COLOR_COAT = new THREE.Color('#0c091a');
const SHADOW_COLOR_HAIR = new THREE.Color('#130f26');
const SHADOW_COLOR_EYE = new THREE.Color('#38bdf8');
const SHADOW_EMISSIVE_EYE = new THREE.Color('#a855f7');
const SHADOW_EMISSIVE_RIM = new THREE.Color('#4c1d95');
const SHADOW_WAVE_FLASH = new THREE.Color('#818cf8');
const TEMP_COL = new THREE.Color();

/**
 * Progressively transforms the character's entire clothing, boots, hair, and eyes
 * from legs (sweep01 = 0) up to head (sweep01 = 1) into Shadow Sovereign attire,
 * or restores original appearance cleanly when deactivated.
 */
export function applyShadowSovereignTransition(
  root: THREE.Object3D,
  _config: CharacterAppearanceConfig | undefined,
  active: boolean,
  sweep01: number
): void {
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

      if (!typed.userData.__shadowSnap) {
        typed.userData.__shadowSnap = {
          color: typed.color.clone(),
          emissive: isStd ? (typed as THREE.MeshStandardMaterial).emissive.clone() : undefined,
          emissiveIntensity: isStd ? (typed as THREE.MeshStandardMaterial).emissiveIntensity : undefined,
          roughness: isStd ? (typed as THREE.MeshStandardMaterial).roughness : undefined,
          metalness: isStd ? (typed as THREE.MeshStandardMaterial).metalness : undefined,
        } satisfies ShadowMatSnapshot;
      }
      const snap = typed.userData.__shadowSnap as ShadowMatSnapshot;

      if (!active) {
        typed.color.copy(snap.color);
        if (isStd && snap.emissive) {
          const std = typed as THREE.MeshStandardMaterial;
          std.emissive.copy(snap.emissive);
          std.emissiveIntensity = snap.emissiveIntensity ?? 0;
          std.roughness = snap.roughness ?? 0.72;
          std.metalness = snap.metalness ?? 0;
        }
        typed.needsUpdate = true;
        continue;
      }

      if (/FaceMouth|FaceBrow|FaceEyelash|FaceEyeline|EyeWhite|EyeHighlight|GlassesLow|SKIN/i.test(matName)) {
        continue;
      }

      const isEye = /EyeIris|Eye|Iris|Pupil/i.test(combined);
      const isHair = /HairBack|Hair_0|Hair|Beard|Bang|Pony/i.test(combined);
      const isBoots = /Shoes|Footwear|Boot|Shoe/i.test(combined);
      const isLower = /Bottoms|Pants|Skirt|Leg|Greave/i.test(combined);
      const isUpper = /Tops|CLOTH|Outfit_Top|Cloth|Coat|Suit|Shirt|Robe|Jacket|Outfit|Torso|Body/i.test(
        combined
      );

      if (!isEye && !isHair && !isBoots && !isLower && !isUpper) continue;

      const slotHeight = isBoots
        ? 0.1
        : isLower
          ? 0.36
          : isUpper
            ? 0.62
            : isHair
              ? 0.85
              : 0.9;

      const delta = sweep01 - slotHeight;
      if (delta < -0.05) {
        typed.color.copy(snap.color);
        if (isStd && snap.emissive) {
          (typed as THREE.MeshStandardMaterial).emissive.copy(snap.emissive);
          (typed as THREE.MeshStandardMaterial).emissiveIntensity = snap.emissiveIntensity ?? 0;
        }
        continue;
      }

      const progress = Math.min(1, Math.max(0, (delta + 0.05) / 0.14));
      const wavePeak = Math.max(0, 1 - Math.abs(sweep01 - slotHeight) / 0.15);

      const targetCol = isEye
        ? SHADOW_COLOR_EYE
        : isHair
          ? SHADOW_COLOR_HAIR
          : isBoots
            ? SHADOW_COLOR_BOOTS
            : isLower
              ? SHADOW_COLOR_PANTS
              : SHADOW_COLOR_COAT;

      TEMP_COL.copy(snap.color).lerp(targetCol, progress);
      if (wavePeak > 0.05) {
        TEMP_COL.lerp(SHADOW_WAVE_FLASH, wavePeak * 0.55);
      }
      typed.color.copy(TEMP_COL);

      if (isStd) {
        const std = typed as THREE.MeshStandardMaterial;
        if (isEye) {
          std.emissive.copy(SHADOW_EMISSIVE_EYE).lerp(SHADOW_COLOR_EYE, 0.4);
          std.emissiveIntensity = 1.65 * progress + wavePeak * 0.8;
        } else {
          std.emissive.copy(SHADOW_EMISSIVE_RIM).lerp(SHADOW_WAVE_FLASH, wavePeak);
          std.emissiveIntensity = 0.22 * progress + wavePeak * 1.45;
          std.metalness = isBoots ? 0.55 : 0.25;
          std.roughness = 0.48;
        }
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
