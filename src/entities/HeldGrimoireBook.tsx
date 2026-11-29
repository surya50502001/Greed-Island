import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

interface HeldGrimoireBookProps {
  scale?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
}

const ARCANE_GRIMOIRE_URL = '/models/weapons/arcane_grimoire.glb';

/**
 * Authored 3D open Arcane Grimoire (`/models/weapons/arcane_grimoire.glb`)
 * carried in the character's left palm whenever the Grimoire / Card Dock (`[G]`) is open.
 */
export function HeldGrimoireBook({
  scale = 1,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
}: HeldGrimoireBookProps) {
  const { scene } = useGLTF(ARCANE_GRIMOIRE_URL);
  const rootRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const animScaleRef = useRef(0.05);

  const clonedBook = useMemo(() => {
    const cloned = scene.clone(true);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const tuned = mats.map((m) => {
          if (!m) return m;
          const next = m.clone();
          if ((next as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = next as THREE.MeshStandardMaterial;
            if (/ParchmentPages/i.test(std.name)) {
              std.color.set('#cbb790');
              std.roughness = 0.96;
              std.metalness = 0.0;
            } else if (/ArcaneRuneInk/i.test(std.name)) {
              std.emissiveIntensity = 0.85;
            }
          }
          return next;
        });
        mesh.material = Array.isArray(mesh.material) ? tuned : tuned[0];
      }
    });
    return cloned;
  }, [scene]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    animScaleRef.current = THREE.MathUtils.lerp(
      animScaleRef.current,
      1,
      1 - Math.exp(-16 * dt)
    );
    if (rootRef.current) {
      const s = scale * animScaleRef.current;
      rootRef.current.scale.setScalar(s);
      rootRef.current.position.y = position[1] + Math.sin(clock.getElapsedTime() * 3.0) * 0.004 * scale;
    }
    if (haloRef.current) {
      haloRef.current.rotation.z = clock.getElapsedTime() * 1.2;
    }
  });

  return (
    <group ref={rootRef} position={position} rotation={rotation} scale={scale * 0.05}>
      <primitive object={clonedBook} />
      {/* Subtle floating arcane rune halo just above open pages */}
      <mesh ref={haloRef} position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.075, 0.09, 28]} />
        <meshBasicMaterial
          color="#38bdf8"
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

useGLTF.preload(ARCANE_GRIMOIRE_URL);
