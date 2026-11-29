import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  evaluateTravelCurve,
  SpellTravelCardId,
  SpellTravelEvent,
} from '../../domain/cards/spellTravel';

interface LightRayCharacterProps {
  event: SpellTravelEvent;
  participantIndex: number;
  totalParticipants: number;
}

function getCardPalette(cardId: SpellTravelCardId): {
  core: string;
  aura: string;
} {
  switch (cardId) {
    case 'magnetic_force':
      return { core: '#f0f9ff', aura: '#38bdf8' };
    case 'drift':
      return { core: '#fdf4ff', aura: '#c084fc' };
    case 'accompany':
    case 'return':
    default:
      return { core: '#fefce8', aura: '#fbbf24' };
  }
}

const TRAIL_SEGMENTS = 24;
const MOTE_COUNT = 28;

/**
 * HDR arcane comet silhouette + ribbon streak + Points vortex used during
 * `Accompany`, `Return`, `Magnetic Force`, and `Drift` sky-flight travel.
 * Strictly zero primitive meshes and zero per-frame allocations in `useFrame`.
 */
export function LightRayCharacter({
  event,
  participantIndex,
  totalParticipants,
}: LightRayCharacterProps) {
  const groupRef = useRef<THREE.Group>(null);
  const flareRef = useRef<THREE.Group>(null);
  const motesRef = useRef<THREE.Points>(null);

  const palette = useMemo(() => getCardPalette(event.cardId), [event.cardId]);

  // Pre-allocated ring history buffer (x, y, z)
  const history = useMemo(() => new Float32Array(TRAIL_SEGMENTS * 3), []);
  const histCountRef = useRef(0);

  // Ribbon BufferGeometry (2 verts per sample)
  const { ribbonGeo, ribbonMat, posAttr } = useMemo(() => {
    const positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const uvs = new Float32Array(TRAIL_SEGMENTS * 2 * 2);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 600);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uCore: { value: new THREE.Color(palette.core) },
        uAura: { value: new THREE.Color(palette.aura) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCore;
        uniform vec3 uAura;
        varying vec2 vUv;
        void main() {
          float headFade = 1.0 - vUv.x;
          float edgeSoft = sin(vUv.y * 3.14159265);
          float alpha = pow(max(headFade, 0.0), 1.4) * pow(max(edgeSoft, 0.0), 0.7) * 0.92;
          vec3 col = mix(uAura, uCore, pow(edgeSoft, 2.0)) * 2.4;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    return { ribbonGeo: geo, ribbonMat: mat, posAttr: attr };
  }, [palette]);

  // HDR Points vortex around comet head
  const motesGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(MOTE_COUNT * 3);
    for (let i = 0; i < MOTE_COUNT; i++) {
      const a = (i / MOTE_COUNT) * Math.PI * 2;
      const r = 0.45 + (i % 4) * 0.28;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = ((i % 7) - 3) * 0.25;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return geo;
  }, []);

  useFrame(({ clock }) => {
    const startMs = event.localStartPerfMs ?? performance.now();
    const elapsedMs = performance.now() - startMs;
    const sample = evaluateTravelCurve(event, elapsedMs, participantIndex, totalParticipants);

    if (groupRef.current) {
      groupRef.current.visible = sample.isTransformedRay;
      groupRef.current.position.set(sample.x, sample.y + 0.95, sample.z);
    }

    const t = clock.getElapsedTime();
    if (flareRef.current) {
      flareRef.current.rotation.set(sample.pitch, sample.yaw, t * 4.2);
      const pulse = 1 + Math.sin(t * 14) * 0.1;
      flareRef.current.scale.setScalar(pulse);
    }
    if (motesRef.current) {
      motesRef.current.rotation.y = t * 5.2;
      motesRef.current.rotation.z = t * 2.1;
    }

    if (!sample.isTransformedRay) {
      histCountRef.current = 0;
      ribbonGeo.setDrawRange(0, 0);
      return;
    }

    // Shift history buffer back and prepend current world point
    for (let i = Math.min(histCountRef.current, TRAIL_SEGMENTS - 1); i > 0; i--) {
      history[i * 3] = history[(i - 1) * 3];
      history[i * 3 + 1] = history[(i - 1) * 3 + 1];
      history[i * 3 + 2] = history[(i - 1) * 3 + 2];
    }
    history[0] = sample.x;
    history[1] = sample.y + 0.95;
    history[2] = sample.z;
    histCountRef.current = Math.min(TRAIL_SEGMENTS, histCountRef.current + 1);

    const n = histCountRef.current;
    if (n < 2) {
      ribbonGeo.setDrawRange(0, 0);
      return;
    }

    const posArr = posAttr.array as Float32Array;
    const uvArr = (ribbonGeo.attributes.uv as THREE.BufferAttribute).array as Float32Array;
    const sideX = Math.cos(sample.yaw);
    const sideZ = -Math.sin(sample.yaw);

    for (let i = 0; i < n; i++) {
      const frac = i / (n - 1);
      const halfW = (1 - frac) * 0.72 + 0.08;
      const hx = history[i * 3];
      const hy = history[i * 3 + 1];
      const hz = history[i * 3 + 2];

      const v0 = i * 6;
      posArr[v0] = hx - sideX * halfW;
      posArr[v0 + 1] = hy;
      posArr[v0 + 2] = hz - sideZ * halfW;
      posArr[v0 + 3] = hx + sideX * halfW;
      posArr[v0 + 4] = hy;
      posArr[v0 + 5] = hz + sideZ * halfW;

      const u0 = i * 4;
      uvArr[u0] = frac;
      uvArr[u0 + 1] = 0;
      uvArr[u0 + 2] = frac;
      uvArr[u0 + 3] = 1;
    }

    posAttr.needsUpdate = true;
    (ribbonGeo.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    ribbonGeo.setDrawRange(0, (n - 1) * 6);
  });

  return (
    <>
      <group ref={groupRef} visible={false}>
        <group ref={flareRef}>
          {/* Crossed HDR comet flare planes */}
          <mesh>
            <planeGeometry args={[1.35, 3.2]} />
            <meshBasicMaterial
              color={palette.core}
              toneMapped={false}
              transparent
              opacity={0.88}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[1.35, 3.2]} />
            <meshBasicMaterial
              color={palette.aura}
              toneMapped={false}
              transparent
              opacity={0.82}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>

        <points ref={motesRef} geometry={motesGeo}>
          <pointsMaterial
            color={palette.core}
            size={0.22}
            toneMapped={false}
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </points>
      </group>

      {/* World-space HDR Comet Ribbon */}
      <mesh geometry={ribbonGeo} material={ribbonMat} frustumCulled={false} />
    </>
  );
}
