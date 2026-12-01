import { forwardRef, useEffect, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

interface EnergySwordProps {
  scale?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  emissiveColor?: string;
  emissiveIntensity?: number;
}

const SHADOW_SLIME_SWORD_URL = '/models/weapons/shadow_slime_sword.glb';

/**
 * Authored Shadow Slime Sword (`/models/weapons/shadow_slime_sword.glb`),
 * forged from pitch-obsidian hardened slime with a razor-edged metallic sheen
 * and crossguard grip centered at local (0, 0, 0), blade tip at +Y (1.355m).
 * Used as the primary combat blade for both regular swordplay and Atomic form.
 */
export const EnergySword = forwardRef<THREE.Group, EnergySwordProps>(
  (
    {
      scale = 1,
      position = [0, 0, 0],
      rotation = [0, 0, 0],
      emissiveColor = '#38bdf8',
      emissiveIntensity = 0.65,
    },
    ref
  ) => {
    const { scene } = useGLTF(SHADOW_SLIME_SWORD_URL);

    const { clonedSword, edgeMats, bladeBodyMats, clonedMats } = useMemo(() => {
      const cloned = scene.clone(true);
      const matsToDispose: THREE.Material[] = [];
      const rimMats: THREE.MeshStandardMaterial[] = [];
      const flatMats: THREE.MeshStandardMaterial[] = [];
      cloned.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const rawMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const updated = rawMats.map((m) => {
            if (!m) return m;
            const c = m.clone();
            matsToDispose.push(c);
            if ((c as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
              const std = c as THREE.MeshStandardMaterial;
              if (/edge|steel|metal/i.test(std.name)) {
                std.emissive.set('#38bdf8');
                std.emissiveIntensity = 0.55;
                std.roughness = 0.14;
                std.metalness = 0.78;
                rimMats.push(std);
              } else if (/blade/i.test(std.name)) {
                // Keep the core flat of the obsidian slime blade deep ink-black with subtle rim tint
                std.emissive.set('#38bdf8');
                std.emissiveIntensity = 0.08;
                std.roughness = 0.18;
                std.metalness = 0.45;
                flatMats.push(std);
              }
            }
            return c;
          });
          mesh.material = Array.isArray(mesh.material) ? updated : updated[0];
        }
      });
      return {
        clonedSword: cloned,
        edgeMats: rimMats,
        bladeBodyMats: flatMats,
        clonedMats: matsToDispose,
      };
    }, [scene]);

    useEffect(() => {
      for (const m of edgeMats) {
        m.emissive.set(emissiveColor);
        m.emissiveIntensity = emissiveIntensity;
      }
      for (const m of bladeBodyMats) {
        m.emissive.set(emissiveColor);
        m.emissiveIntensity = emissiveIntensity * 0.14;
      }
    }, [edgeMats, bladeBodyMats, emissiveColor, emissiveIntensity]);

    useEffect(() => {
      return () => {
        for (const m of clonedMats) m.dispose();
      };
    }, [clonedMats]);

    return (
      <group ref={ref} scale={scale} position={position} rotation={rotation}>
        <primitive object={clonedSword} />
      </group>
    );
  }
);

EnergySword.displayName = 'EnergySword';

useGLTF.preload(SHADOW_SLIME_SWORD_URL);
