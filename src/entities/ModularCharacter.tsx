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
  rightHand: THREE.Object3D | null;
  leftFoot: THREE.Object3D | null;
  rightFoot: THREE.Object3D | null;
}

export function findCharacterBoneSockets(root: THREE.Object3D): CharacterBoneSockets {
  const sockets: CharacterBoneSockets = {
    head: null,
    chest: null,
    rightHand: null,
    leftFoot: null,
    rightFoot: null,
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
