import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { EnemyDomainState } from '../domain/enemies/types';

export interface ProceduralBossMonsterProps {
  enemy: EnemyDomainState;
}

/**
 * Pure procedural towering boss monster ("Ancient Forest Colossus", ~9.4m tall).
 * Clean modular rig:
 *  - Articulated heavy basalt-obsidian legs & stomping feet
 *  - Armored monolith torso with emerald moss pauldrons & pulsing arcane core crystal
 *  - Crowned horned head with glowing eyes
 *  - Massive articulated arms + floating runic gauntlets
 *  - Counter-rotating back runic halo & grounded presence ring
 */
export function ProceduralBossMonster({ enemy }: ProceduralBossMonsterProps) {
  const rootRef = useRef<THREE.Group>(null);
  const rigRef = useRef<THREE.Group>(null);
  const torsoRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const haloOuterRef = useRef<THREE.Mesh>(null);
  const haloInnerRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const auraRingRef = useRef<THREE.Mesh>(null);

  const prevPosRef = useRef(new THREE.Vector3(enemy.position.x, enemy.position.y, enemy.position.z));
  const walkPhaseRef = useRef(0);
  const deathProgressRef = useRef(0);
  const wasFlashingRef = useRef(false);

  const materials = useMemo(() => {
    const obsidianMat = new THREE.MeshStandardMaterial({
      color: '#1b1f2b',
      emissive: '#000000',
      emissiveIntensity: 0,
      roughness: 0.68,
      metalness: 0.34,
      flatShading: true,
    });
    const basaltTrimMat = new THREE.MeshStandardMaterial({
      color: '#31394d',
      emissive: '#000000',
      emissiveIntensity: 0,
      roughness: 0.58,
      metalness: 0.42,
      flatShading: true,
    });
    const mossMat = new THREE.MeshStandardMaterial({
      color: '#255c3e',
      roughness: 0.88,
      metalness: 0.05,
      flatShading: true,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#22d3ee',
      emissiveIntensity: 2.1,
      roughness: 0.16,
      metalness: 0.15,
      toneMapped: false,
    });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: '#f43f5e',
      emissive: '#fb7185',
      emissiveIntensity: 2.6,
      roughness: 0.15,
      toneMapped: false,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: '#818cf8',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });
    const auraMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    return {
      obsidianMat,
      basaltTrimMat,
      mossMat,
      coreMat,
      eyeMat,
      haloMat,
      auraMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      materials.obsidianMat.dispose();
      materials.basaltTrimMat.dispose();
      materials.mossMat.dispose();
      materials.coreMat.dispose();
      materials.eyeMat.dispose();
      materials.haloMat.dispose();
      materials.auraMat.dispose();
    };
  }, [materials]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const root = rootRef.current;
    if (!root) return;

    root.position.set(enemy.position.x, enemy.position.y, enemy.position.z);
    root.rotation.y = enemy.yaw;

    if (!enemy.alive) {
      deathProgressRef.current = Math.min(1, deathProgressRef.current + dt * 1.1);
      const p = deathProgressRef.current;
      root.visible = p < 0.99;
      if (rigRef.current) {
        rigRef.current.position.y = -p * 3.8;
        rigRef.current.scale.setScalar(Math.max(0.01, 1 - p * 0.75));
      }
      return;
    }

    deathProgressRef.current = 0;
    root.visible = true;
    if (rigRef.current) {
      rigRef.current.scale.setScalar(1);
    }

    // Horizontal movement speed drives procedural stride cycle
    const dx = enemy.position.x - prevPosRef.current.x;
    const dz = enemy.position.z - prevPosRef.current.z;
    const moveSpeed = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
    prevPosRef.current.set(enemy.position.x, enemy.position.y, enemy.position.z);

    const strideBlend = THREE.MathUtils.clamp(moveSpeed / 2.6, 0, 1);
    walkPhaseRef.current += dt * (2.2 + strideBlend * 3.4);
    const wp = walkPhaseRef.current;

    // Hit flash & stagger recoil
    const flashing = enemy.hitFlash > 0;
    if (flashing !== wasFlashingRef.current) {
      wasFlashingRef.current = flashing;
      if (flashing) {
        materials.obsidianMat.emissive.set('#ef4444');
        materials.obsidianMat.emissiveIntensity = 1.1;
        materials.basaltTrimMat.emissive.set('#f97316');
        materials.basaltTrimMat.emissiveIntensity = 0.85;
      } else {
        materials.obsidianMat.emissive.set('#000000');
        materials.obsidianMat.emissiveIntensity = 0;
        materials.basaltTrimMat.emissive.set('#000000');
        materials.basaltTrimMat.emissiveIntensity = 0;
      }
    }

    // Attack slam pulse right after attack triggers (cooldown ~2.4s -> active window > 1.75s)
    const attackSwing =
      enemy.attackCooldown > 1.75
        ? Math.sin(((enemy.attackCooldown - 1.75) / 0.65) * Math.PI)
        : 0;

    const breathe = Math.sin(t * 1.9) * 0.11;
    const strideBob = Math.abs(Math.sin(wp)) * 0.24 * strideBlend;

    if (rigRef.current) {
      rigRef.current.position.y = strideBob;
    }

    if (torsoRef.current) {
      torsoRef.current.position.y = 4.65 + breathe;
      torsoRef.current.rotation.x = attackSwing * 0.32 + (flashing ? -0.09 : 0);
      torsoRef.current.rotation.z = Math.sin(wp) * 0.05 * strideBlend;
    }

    if (headRef.current) {
      headRef.current.rotation.y = Math.sin(t * 0.8) * 0.14;
      headRef.current.rotation.x = -attackSwing * 0.18 + Math.sin(t * 1.5) * 0.04;
    }

    if (leftLegRef.current && rightLegRef.current) {
      const legSwing = Math.sin(wp) * 0.42 * strideBlend;
      leftLegRef.current.rotation.x = legSwing;
      rightLegRef.current.rotation.x = -legSwing;
    }

    if (leftArmRef.current && rightArmRef.current) {
      const armWalk = Math.sin(wp) * 0.34 * strideBlend;
      const slamAngle = -attackSwing * 1.25;
      leftArmRef.current.rotation.x = -armWalk + slamAngle;
      rightArmRef.current.rotation.x = armWalk + slamAngle;
      leftArmRef.current.rotation.z = 0.12 + attackSwing * 0.16;
      rightArmRef.current.rotation.z = -0.12 - attackSwing * 0.16;
    }

    if (haloOuterRef.current && haloInnerRef.current) {
      haloOuterRef.current.rotation.z = t * 0.55;
      haloInnerRef.current.rotation.z = -t * 0.95;
    }

    if (coreRef.current) {
      const pulse = 1 + Math.sin(t * 3.8) * 0.1 + attackSwing * 0.28;
      coreRef.current.scale.setScalar(pulse);
      coreRef.current.rotation.y = t * 1.1;
    }

    if (auraRingRef.current) {
      auraRingRef.current.rotation.z = -t * 0.4;
      materials.auraMat.color.set(attackSwing > 0.15 ? '#f43f5e' : '#38bdf8');
      materials.auraMat.opacity = 0.26 + attackSwing * 0.38;
    }
  });

  return (
    <group ref={rootRef}>
      {/* Grounded boss presence ring */}
      <mesh
        ref={auraRingRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.06, 0]}
        material={materials.auraMat}
      >
        <ringGeometry args={[3.15, 3.65, 36]} />
      </mesh>

      <group ref={rigRef}>
        {/* Left Heavy Leg */}
        <group ref={leftLegRef} position={[-1.18, 3.05, 0]}>
          {/* Thigh */}
          <mesh position={[0, -0.75, 0]} material={materials.obsidianMat} castShadow receiveShadow>
            <cylinderGeometry args={[0.56, 0.46, 1.65, 7]} />
          </mesh>
          {/* Knee Plate */}
          <mesh position={[0, -1.45, 0.34]} material={materials.basaltTrimMat} castShadow>
            <octahedronGeometry args={[0.42, 0]} />
          </mesh>
          {/* Shin / Greave */}
          <mesh position={[0, -2.2, 0.05]} material={materials.obsidianMat} castShadow receiveShadow>
            <cylinderGeometry args={[0.48, 0.64, 1.55, 7]} />
          </mesh>
          {/* Heavy Foot */}
          <mesh position={[0, -2.85, 0.22]} material={materials.basaltTrimMat} castShadow receiveShadow>
            <boxGeometry args={[1.18, 0.44, 1.55]} />
          </mesh>
        </group>

        {/* Right Heavy Leg */}
        <group ref={rightLegRef} position={[1.18, 3.05, 0]}>
          <mesh position={[0, -0.75, 0]} material={materials.obsidianMat} castShadow receiveShadow>
            <cylinderGeometry args={[0.56, 0.46, 1.65, 7]} />
          </mesh>
          <mesh position={[0, -1.45, 0.34]} material={materials.basaltTrimMat} castShadow>
            <octahedronGeometry args={[0.42, 0]} />
          </mesh>
          <mesh position={[0, -2.2, 0.05]} material={materials.obsidianMat} castShadow receiveShadow>
            <cylinderGeometry args={[0.48, 0.64, 1.55, 7]} />
          </mesh>
          <mesh position={[0, -2.85, 0.22]} material={materials.basaltTrimMat} castShadow receiveShadow>
            <boxGeometry args={[1.18, 0.44, 1.55]} />
          </mesh>
        </group>

        {/* Upper Body & Torso Monolith */}
        <group ref={torsoRef} position={[0, 4.65, 0]}>
          {/* Pelvis / Waist Core */}
          <mesh position={[0, -1.15, 0]} material={materials.basaltTrimMat} castShadow receiveShadow>
            <cylinderGeometry args={[1.15, 0.92, 1.15, 8]} />
          </mesh>

          {/* Broad Armored Chest */}
          <mesh position={[0, 0.55, 0]} material={materials.obsidianMat} castShadow receiveShadow>
            <cylinderGeometry args={[2.05, 1.25, 2.55, 8]} />
          </mesh>

          {/* Sculpted Chest Armor Plates */}
          <mesh position={[-0.95, 0.72, 1.05]} rotation={[0.14, 0.22, 0.08]} material={materials.basaltTrimMat} castShadow>
            <boxGeometry args={[1.35, 1.45, 0.52]} />
          </mesh>
          <mesh position={[0.95, 0.72, 1.05]} rotation={[0.14, -0.22, -0.08]} material={materials.basaltTrimMat} castShadow>
            <boxGeometry args={[1.35, 1.45, 0.52]} />
          </mesh>

          {/* Glowing Arcane Heart Core */}
          <mesh ref={coreRef} position={[0, 0.65, 1.38]} material={materials.coreMat}>
            <octahedronGeometry args={[0.62, 0]} />
          </mesh>

          {/* Massive Shoulder Pauldrons with Forest Moss Crests */}
          <group position={[-2.35, 1.45, 0]}>
            <mesh material={materials.basaltTrimMat} castShadow receiveShadow>
              <dodecahedronGeometry args={[1.05, 0]} />
            </mesh>
            <mesh position={[0, 0.52, 0]} scale={[1.15, 0.55, 1.05]} material={materials.mossMat} castShadow>
              <icosahedronGeometry args={[0.78, 1]} />
            </mesh>
          </group>
          <group position={[2.35, 1.45, 0]}>
            <mesh material={materials.basaltTrimMat} castShadow receiveShadow>
              <dodecahedronGeometry args={[1.05, 0]} />
            </mesh>
            <mesh position={[0, 0.52, 0]} scale={[1.15, 0.55, 1.05]} material={materials.mossMat} castShadow>
              <icosahedronGeometry args={[0.78, 1]} />
            </mesh>
          </group>

          {/* Counter-Rotating Runic Back Halo */}
          <group position={[0, 1.25, -1.65]}>
            <mesh ref={haloOuterRef} material={materials.haloMat}>
              <torusGeometry args={[2.55, 0.09, 6, 28]} />
            </mesh>
            <mesh ref={haloInnerRef} material={materials.coreMat}>
              <torusGeometry args={[1.85, 0.055, 6, 24]} />
            </mesh>
          </group>

          {/* Crowned Horned Head */}
          <group ref={headRef} position={[0, 2.38, 0.18]}>
            {/* Faceted Obsidian Helm */}
            <mesh material={materials.obsidianMat} castShadow receiveShadow scale={[1.0, 1.18, 1.05]}>
              <octahedronGeometry args={[0.92, 0]} />
            </mesh>
            {/* Glowing Boss Eyes */}
            <mesh position={[-0.32, 0.08, 0.78]} material={materials.eyeMat}>
              <boxGeometry args={[0.26, 0.11, 0.12]} />
            </mesh>
            <mesh position={[0.32, 0.08, 0.78]} material={materials.eyeMat}>
              <boxGeometry args={[0.26, 0.11, 0.12]} />
            </mesh>
            {/* Sweeping Twin Antler Horns */}
            <mesh position={[-0.78, 0.85, -0.08]} rotation={[0.18, 0, 0.58]} material={materials.basaltTrimMat} castShadow>
              <coneGeometry args={[0.22, 1.85, 6]} />
            </mesh>
            <mesh position={[0.78, 0.85, -0.08]} rotation={[0.18, 0, -0.58]} material={materials.basaltTrimMat} castShadow>
              <coneGeometry args={[0.22, 1.85, 6]} />
            </mesh>
            {/* Crown Center Spire */}
            <mesh position={[0, 1.05, 0.05]} material={materials.coreMat}>
              <octahedronGeometry args={[0.28, 0]} />
            </mesh>
          </group>

          {/* Left Massive Articulated Arm */}
          <group ref={leftArmRef} position={[-2.65, 1.05, 0]}>
            <mesh position={[0, -0.95, 0]} material={materials.obsidianMat} castShadow receiveShadow>
              <cylinderGeometry args={[0.52, 0.44, 2.0, 7]} />
            </mesh>
            <mesh position={[0, -2.35, 0.18]} material={materials.basaltTrimMat} castShadow receiveShadow>
              <cylinderGeometry args={[0.58, 0.46, 2.0, 7]} />
            </mesh>
            {/* Heavy Runic Fist / Gauntlet */}
            <mesh position={[0, -3.55, 0.35]} material={materials.obsidianMat} castShadow>
              <dodecahedronGeometry args={[0.76, 0]} />
            </mesh>
            <mesh position={[0, -3.55, 0.82]} material={materials.coreMat}>
              <octahedronGeometry args={[0.28, 0]} />
            </mesh>
          </group>

          {/* Right Massive Articulated Arm */}
          <group ref={rightArmRef} position={[2.65, 1.05, 0]}>
            <mesh position={[0, -0.95, 0]} material={materials.obsidianMat} castShadow receiveShadow>
              <cylinderGeometry args={[0.52, 0.44, 2.0, 7]} />
            </mesh>
            <mesh position={[0, -2.35, 0.18]} material={materials.basaltTrimMat} castShadow receiveShadow>
              <cylinderGeometry args={[0.58, 0.46, 2.0, 7]} />
            </mesh>
            <mesh position={[0, -3.55, 0.35]} material={materials.obsidianMat} castShadow>
              <dodecahedronGeometry args={[0.76, 0]} />
            </mesh>
            <mesh position={[0, -3.55, 0.82]} material={materials.coreMat}>
              <octahedronGeometry args={[0.28, 0]} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}

