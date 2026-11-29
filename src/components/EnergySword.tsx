import { forwardRef, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

interface EnergySwordProps {
  scale?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
}

const STEEL_SWORD_URL = '/models/weapons/steel_sword.glb';

/**
 * Authored forged steel longsword (`/models/weapons/steel_sword.glb`) with
 * tapered diamond steel blade, dark fuller, brushed bronze-iron crossguard,
 * leather-wrapped palm grip centered at local (0, 0, 0), and faceted pommel.
 */
export const EnergySword = forwardRef<THREE.Group, EnergySwordProps>(
  ({ scale = 1, position = [0, 0, 0], rotation = [0, 0, 0] }, ref) => {
    const { scene } = useGLTF(STEEL_SWORD_URL);

    const clonedSword = useMemo(() => {
      const cloned = scene.clone(true);
      cloned.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        }
      });
      return cloned;
    }, [scene]);

    return (
      <group ref={ref} scale={scale} position={position} rotation={rotation}>
        <primitive object={clonedSword} />
      </group>
    );
  }
);

EnergySword.displayName = 'EnergySword';

useGLTF.preload(STEEL_SWORD_URL);
