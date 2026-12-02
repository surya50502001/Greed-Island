/**
 * IgrisBowChargeVFX.tsx
 *
 * Renders the authored `.glb` Igris Crimson Warbow in the left hand and the
 * blazing `.glb` Flame Greatarrow in the right hand while charging "Igris Wrath",
 * along with a Sukuna-style Furnace convergence ring and inward-drawn ember vortex.
 */

import { useEffect, useMemo, useRef } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

const EMBER_COUNT = 36;

export interface IgrisBowChargeVFXProps {
  isCharging: boolean;
  isReleasing: boolean;
  charge01Ref: React.MutableRefObject<number>;
  leftHandBone: THREE.Object3D | null;
  rightHandBone: THREE.Object3D | null;
  handInvScale: number;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  playerYawRef: React.MutableRefObject<number>;
  aimPitchRef: React.MutableRefObject<number>;
}

export function IgrisBowChargeVFX({
  isCharging,
  isReleasing,
  charge01Ref,
  leftHandBone,
  rightHandBone,
  handInvScale,
}: IgrisBowChargeVFXProps) {
  const bowGltf = useGLTF('/models/weapons/igris_flame_bow.glb');
  const arrowGltf = useGLTF('/models/weapons/igris_flame_arrow.glb');

  const bowModel = useMemo(() => bowGltf.scene.clone(true), [bowGltf.scene]);
  const arrowModel = useMemo(() => arrowGltf.scene.clone(true), [arrowGltf.scene]);

  const bowGroupRef = useRef<THREE.Group>(null);
  const arrowGroupRef = useRef<THREE.Group>(null);
  const sigilRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const emberPointsRef = useRef<THREE.Points>(null);

  const emberSeeds = useMemo(
    () =>
      Array.from({ length: EMBER_COUNT }, () => ({
        angle: Math.random() * Math.PI * 2,
        elevation: (Math.random() - 0.5) * Math.PI,
        speed: 0.7 + Math.random() * 0.9,
        phase: Math.random(),
        radius: 0.55 + Math.random() * 0.95,
      })),
    []
  );

  const { sigilGeo, sigilMat, emberGeo, emberMat } = useMemo(() => {
    const sGeo = new THREE.RingGeometry(0.18, 0.42, 32);
    const sMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uCharge: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uCharge;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float a = atan(p.y, p.x);
          float spokes = 0.55 + 0.45 * sin(a * 8.0 - uTime * 7.0);
          float ring = smoothstep(0.42, 0.62, r) * (1.0 - smoothstep(0.84, 1.0, r));
          vec3 crimson = vec3(1.4, 0.16, 0.05);
          vec3 gold = vec3(1.7, 0.85, 0.25);
          vec3 col = mix(crimson, gold, uCharge * 0.65 + spokes * 0.25);
          float alpha = ring * spokes * (0.35 + uCharge * 0.65);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
        }
      `,
    });

    const eGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(EMBER_COUNT * 3);
    eGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const eMat = new THREE.PointsMaterial({
      color: '#ff6b1a',
      size: 0.075,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return { sigilGeo: sGeo, sigilMat: sMat, emberGeo: eGeo, emberMat: eMat };
  }, []);

  useEffect(() => {
    return () => {
      sigilGeo.dispose();
      sigilMat.dispose();
      emberGeo.dispose();
      emberMat.dispose();
    };
  }, [sigilGeo, sigilMat, emberGeo, emberMat]);

  useFrame(({ clock }) => {
    const active = isCharging || isReleasing;
    if (!active) return;

    const t = clock.getElapsedTime();
    const charge = THREE.MathUtils.clamp(charge01Ref.current, 0, 1);

    sigilMat.uniforms.uTime.value = t;
    sigilMat.uniforms.uCharge.value = charge;
    emberMat.opacity = isCharging ? 0.35 + charge * 0.65 : 0;

    if (sigilRef.current) {
      sigilRef.current.visible = isCharging;
      sigilRef.current.rotation.z = t * (2.4 + charge * 4.5);
      const s = 0.55 + charge * 0.95;
      sigilRef.current.scale.set(s, s, s);
    }

    if (lightRef.current) {
      lightRef.current.intensity = isCharging ? 1.8 + charge * 6.5 : 0;
    }

    if (emberPointsRef.current && isCharging) {
      const attr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < EMBER_COUNT; i++) {
        const seed = emberSeeds[i];
        const prog = (t * seed.speed + seed.phase) % 1;
        const r = seed.radius * (1 - prog) * (0.45 + charge * 0.85);
        const swirl = seed.angle + prog * 4.2;
        const x = Math.cos(swirl) * Math.cos(seed.elevation) * r;
        const y = Math.sin(seed.elevation) * r;
        const z = 0.55 + Math.sin(swirl) * Math.cos(seed.elevation) * r;
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }
  });

  if (!isCharging && !isReleasing) return null;

  const isLeftVrm = leftHandBone ? /^J_Bip_L_Hand/i.test(leftHandBone.name) : false;
  const isRightVrm = rightHandBone ? /^J_Bip_R_Hand/i.test(rightHandBone.name) : false;

  const bowNode = (
    <group
      ref={bowGroupRef}
      scale={handInvScale * 0.92}
      rotation={isLeftVrm ? [Math.PI / 2, 0, Math.PI / 2] : [0, Math.PI / 2, 0]}
      position={[0, 0.04 * handInvScale, 0]}
    >
      <primitive object={bowModel} />
    </group>
  );

  const arrowNode = isCharging ? (
    <group
      ref={arrowGroupRef}
      scale={handInvScale * 0.95}
      rotation={isRightVrm ? [-Math.PI / 2, 0, 0] : [Math.PI / 2, 0, 0]}
      position={[0, 0.04 * handInvScale, 0]}
    >
      <primitive object={arrowModel} />
      <mesh ref={sigilRef} geometry={sigilGeo} material={sigilMat} position={[0, 0, 0.62]} />
      <points ref={emberPointsRef} geometry={emberGeo} material={emberMat} />
      <pointLight
        ref={lightRef}
        position={[0, 0, 0.68]}
        color="#ff5a1f"
        intensity={2.5}
        distance={7.5}
        decay={1.8}
      />
    </group>
  ) : null;

  return (
    <>
      {leftHandBone && createPortal(bowNode, leftHandBone)}
      {rightHandBone && arrowNode && createPortal(arrowNode, rightHandBone)}
    </>
  );
}

useGLTF.preload('/models/weapons/igris_flame_bow.glb');
useGLTF.preload('/models/weapons/igris_flame_arrow.glb');
