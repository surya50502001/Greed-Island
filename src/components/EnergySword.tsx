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

const STEEL_SWORD_URL = '/models/weapons/steel_sword.glb';

/**
 * Authored forged steel longsword (`/models/weapons/steel_sword.glb`) with
 * an electric ice-cyan metallic edge sheen on the blade, brushed bronze-iron crossguard,
 * and leather-wrapped palm grip centered at local (0, 0, 0).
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
    const { scene } = useGLTF(STEEL_SWORD_URL);

    const { clonedSword, bladeMats, clonedMats } = useMemo(() => {
      const cloned = scene.clone(true);
      const matsToDispose: THREE.Material[] = [];
      const edgeMats: THREE.MeshStandardMaterial[] = [];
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
              // Add luminous arcane sheen exclusively to the steel blade material(s)
              if (/blade|steel|edge|metal/i.test(std.name) || std.metalness > 0.6) {
                std.emissive.set('#38bdf8');
                std.emissiveIntensity = 0.65;
                std.roughness = 0.24;
                std.metalness = 0.85;
                edgeMats.push(std);
              }
            }
            return c;
          });
          mesh.material = Array.isArray(mesh.material) ? updated : updated[0];
        }
      });
      return { clonedSword: cloned, bladeMats: edgeMats, clonedMats: matsToDispose };
    }, [scene]);

    useEffect(() => {
      for (const m of bladeMats) {
        m.emissive.set(emissiveColor);
        m.emissiveIntensity = emissiveIntensity;
      }
    }, [bladeMats, emissiveColor, emissiveIntensity]);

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

useGLTF.preload(STEEL_SWORD_URL);
