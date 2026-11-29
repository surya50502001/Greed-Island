/**
 * GatherSpellVFX.tsx
 * Swirling THREE.Points particle vortex, emissive ground sigil, and
 * instanced floating .glb rock debris (zero primitive rock meshes).
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

interface GatherSpellVFXProps {
  active: boolean;
  originRef: React.MutableRefObject<THREE.Vector3>;
  accentColor?: string;
}

const VORTEX_PARTICLES = 220;
const DEBRIS_COUNT = 14;

export function GatherSpellVFX({
  active,
  originRef,
  accentColor = '#fbbf24',
}: GatherSpellVFXProps) {
  const rootRef = useRef<THREE.Group>(null);
  const pointsRef = useRef<THREE.Points>(null);
  const sigilRef = useRef<THREE.Group>(null);
  const rockInstRef = useRef<THREE.InstancedMesh>(null);
  const intensityRef = useRef(0);

  const rockGltf = useGLTF('/models/nature/Rock_1.glb');

  // Extract first mesh geometry & material from Rock_1.glb (no BoxGeometry/SphereGeometry!)
  const { rockGeo, rockMat } = useMemo(() => {
    let foundGeo: THREE.BufferGeometry | null = null;
    let foundMat: THREE.Material | null = null;
    rockGltf.scene.traverse((obj) => {
      if (!foundGeo && (obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        foundGeo = mesh.geometry;
        foundMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      }
    });
    const clonedMat: THREE.Material = foundMat
      ? (foundMat as THREE.Material).clone()
      : new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.9 });
    return {
      rockGeo: foundGeo ?? new THREE.BufferGeometry(),
      rockMat: clonedMat,
    };
  }, [rockGltf.scene]);

  useEffect(() => {
    return () => {
      rockMat.dispose();
    };
  }, [rockMat]);

  // Particle vortex geometry
  const { particleGeo, particleSeeds } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(VORTEX_PARTICLES * 3);
    const colors = new Float32Array(VORTEX_PARTICLES * 3);
    const seeds = new Float32Array(VORTEX_PARTICLES * 4);

    const cPrimary = new THREE.Color(accentColor);
    const cSecondary = new THREE.Color('#38bdf8');
    const cCore = new THREE.Color('#fef08a');

    for (let i = 0; i < VORTEX_PARTICLES; i++) {
      const angle = (i / VORTEX_PARTICLES) * Math.PI * 2 * 3;
      const radius = 0.85 + (i % 13) * 0.19;
      const height = ((i % 19) / 19) * 3.4;
      const speed = 0.85 + (i % 7) * 0.22;

      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = height;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      seeds[i * 4] = angle;
      seeds[i * 4 + 1] = radius;
      seeds[i * 4 + 2] = height;
      seeds[i * 4 + 3] = speed;

      const c = i % 5 === 0 ? cCore : i % 2 === 0 ? cPrimary : cSecondary;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return { particleGeo: geo, particleSeeds: seeds };
  }, [accentColor]);

  useEffect(() => () => { particleGeo.dispose(); }, [particleGeo]);

  // Debris orbit seeds
  const debrisSeeds = useMemo(() => {
    return Array.from({ length: DEBRIS_COUNT }, (_, i) => ({
      angle: (i / DEBRIS_COUNT) * Math.PI * 2,
      radius: 1.35 + (i % 4) * 0.55,
      baseY: 0.35 + (i % 5) * 0.45,
      speed: 0.9 + (i % 3) * 0.35,
      scale: 0.14 + (i % 4) * 0.055,
      rotSpeed: 1.2 + (i % 5) * 0.4,
    }));
  }, []);

  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const target = active ? 1 : 0;
    intensityRef.current = THREE.MathUtils.lerp(
      intensityRef.current,
      target,
      1 - Math.exp(-(active ? 7 : 5) * dt)
    );

    const k = intensityRef.current;
    if (!rootRef.current) return;
    rootRef.current.visible = k > 0.01;
    if (!rootRef.current.visible) return;

    rootRef.current.position.copy(originRef.current);

    // Update particle vortex spiral
    if (pointsRef.current) {
      const posAttr = particleGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < VORTEX_PARTICLES; i++) {
        const baseA = particleSeeds[i * 4];
        const baseR = particleSeeds[i * 4 + 1];
        const baseH = particleSeeds[i * 4 + 2];
        const spd = particleSeeds[i * 4 + 3];

        const cycle = (baseH + t * spd * 1.4) % 3.6;
        const spiralR = baseR * (0.45 + 0.55 * Math.sin((cycle / 3.6) * Math.PI)) * k;
        const a = baseA + t * spd * 2.1 - cycle * 0.7;
        posAttr.setXYZ(i, Math.cos(a) * spiralR, cycle * k, Math.sin(a) * spiralR);
      }
      posAttr.needsUpdate = true;
    }

    // Update ground sigil ring
    if (sigilRef.current) {
      sigilRef.current.rotation.y = t * 0.9;
      sigilRef.current.scale.setScalar(0.35 + k * 0.85);
    }

    // Update levitating .glb rock debris
    if (rockInstRef.current) {
      for (let i = 0; i < DEBRIS_COUNT; i++) {
        const s = debrisSeeds[i];
        const a = s.angle + t * s.speed;
        const r = s.radius * (0.5 + 0.5 * k);
        const y = (s.baseY + Math.sin(t * 2.2 + i) * 0.35) * k;
        dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
        dummy.rotation.set(t * s.rotSpeed, a, t * s.rotSpeed * 0.7);
        dummy.scale.setScalar(s.scale * k);
        dummy.updateMatrix();
        rockInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      rockInstRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      {/* Swirling Particle Vortex */}
      <points ref={pointsRef} geometry={particleGeo}>
        <pointsMaterial
          size={0.075}
          vertexColors
          transparent
          opacity={0.9}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      {/* Emissive Spell Sigil Ring (bloom-ready) */}
      <group ref={sigilRef} position={[0, 0.08, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.65, 1.78, 48]} />
          <meshStandardMaterial
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={2.1}
            toneMapped={false}
            transparent
            opacity={0.85}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, Math.PI / 6]}>
          <ringGeometry args={[1.15, 1.24, 6]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={1.8}
            toneMapped={false}
            transparent
            opacity={0.75}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Instanced Floating .glb Rock Debris */}
      <instancedMesh
        ref={rockInstRef}
        args={[rockGeo, rockMat, DEBRIS_COUNT]}
        castShadow
      />
    </group>
  );
}
