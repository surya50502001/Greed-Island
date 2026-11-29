/**
 * ModularCharacter.tsx
 * Helpers for dynamic material tinting (eyes, lips, hair, clothing) and
 * bone-socket attachment of swappable .glb cosmetic parts (wizard hat,
 * staff, arcane crown).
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
    if (!sockets.head && /^(mixamorig:?Head|Head|Bip001[\s_]+Head)(_\d+)?$/i.test(n)) {
      sockets.head = obj;
    } else if (
      !sockets.chest &&
      /^(mixamorig:?Spine2|Chest|Spine2|Bip001[\s_]+Spine2)(_\d+)?$/i.test(n)
    ) {
      sockets.chest = obj;
    } else if (
      !sockets.rightHand &&
      /^(RightHand|Hand\.R|Bip001[\s_]+R[\s_]+Hand)(_\d+)?$/i.test(n)
    ) {
      sockets.rightHand = obj;
    } else if (
      !sockets.leftFoot &&
      /^(LeftFoot|Foot\.L|Bip001[\s_]+L[\s_]+Foot)(_\d+)?$/i.test(n)
    ) {
      sockets.leftFoot = obj;
    } else if (
      !sockets.rightFoot &&
      /^(RightFoot|Foot\.R|Bip001[\s_]+R[\s_]+Foot)(_\d+)?$/i.test(n)
    ) {
      sockets.rightFoot = obj;
    }
  });

  return sockets;
}

/**
 * Applies dynamic appearance color tints (eyes, lips, hair, clothing) to
 * cloned materials on a character scene without mutating shared GLTF caches.
 */
export function applyAppearanceTints(
  root: THREE.Object3D,
  config: CharacterAppearanceConfig
): void {
  const outfitTintBoost =
    config.outfitId === 'arcane_coat'
      ? 0.9
      : config.outfitId === 'wanderer_tunic'
        ? 1.15
        : 1.0;

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const meshName = mesh.name || '';
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];

    for (const mat of mats) {
      if (!mat || !(mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      const std = mat as THREE.MeshStandardMaterial;
      const matName = std.name || '';
      const combined = `${meshName} ${matName}`;

      if (/Eye|Iris|Pupil/i.test(combined)) {
        std.color.set(config.colors.eyes);
        std.emissive.set(config.colors.eyes);
        std.emissiveIntensity = 0.85;
        std.roughness = 0.25;
      } else if (/Lip|Mouth/i.test(combined)) {
        std.color.set(config.colors.lips);
        std.roughness = 0.72;
      } else if (/Hair|Bang|Pony/i.test(combined)) {
        std.color.set(config.colors.hair);
        std.roughness = 0.68;
      } else if (/Face|Skin|Head/i.test(matName) && !/Cloth|Hair/i.test(matName)) {
        std.color.set('#f7d8c8');
        std.roughness = 0.92;
      } else if (/Boot|Shoe|Foot/i.test(combined)) {
        if (config.bootsId === 'arcane_greaves') {
          std.color.set('#334155');
          std.metalness = 0.45;
        } else if (config.bootsId === 'leather_boots') {
          std.color.set('#5c3a21');
          std.metalness = 0.05;
        } else {
          std.color.set(config.colors.clothing).multiplyScalar(0.65);
        }
      } else if (/Cloth|Coat|Suit|Shirt|Robe|Jacket|Pants|Body|Outfit|Torso/i.test(combined)) {
        std.color.set(config.colors.clothing).multiplyScalar(outfitTintBoost);
        std.roughness = Math.max(std.roughness ?? 0.72, 0.7);
      }
      std.needsUpdate = true;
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
 * Portals swappable .glb attachments (hat/crown, staff) onto the character's
 * live skeleton bone sockets.
 */
export function ModularCharacterAttachments({
  sockets,
  config,
  handInvScale = 1,
  showStaff = true,
}: ModularCharacterAttachmentsProps) {
  const hairOpt = HAIR_OPTIONS.find((h) => h.id === config.hairId);
  const staffOpt = STAFF_OPTIONS.find((s) => s.id === config.staffId);
  // Keep references to outfit/boots options for future .glb slot expansion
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
