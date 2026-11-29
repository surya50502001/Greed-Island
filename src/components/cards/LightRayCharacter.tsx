import { useEffect, useMemo, useRef } from 'react';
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

const TRAIL_SEGMENTS = 32;
const MOTE_COUNT = 90;

const _tVec = new THREE.Vector3();
const _cVec = new THREE.Vector3();
const _sVec = new THREE.Vector3();

/**
 * Volumetric HDR plasma comet head (feathered radial billboard) +
 * view-aligned 3D curved energy ribbon + 90-point star-dust wake.
 * Zero intersecting cardboard planes and zero per-frame allocations.
 */
export function LightRayCharacter({
  event,
  participantIndex,
  totalParticipants,
}: LightRayCharacterProps) {
  const headMeshRef = useRef<THREE.Mesh>(null);
  const motesRef = useRef<THREE.Points>(null);

  const palette = useMemo(() => getCardPalette(event.cardId), [event.cardId]);

  const history = useMemo(() => new Float32Array(TRAIL_SEGMENTS * 3), []);
  const histCountRef = useRef(0);

  const {
    headMat,
    ribbonGeo,
    ribbonMat,
    posAttr,
    motesGeo,
    motesAttr,
    moteSeeds,
    motesMat,
  } = useMemo(() => {
    const hMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uCore: { value: new THREE.Color(palette.core) },
        uAura: { value: new THREE.Color(palette.aura) },
        uTime: { value: 0 },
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
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float core = exp(-r * r * 12.0);
          float halo = exp(-r * r * 3.2) * 0.72;
          float flare = (exp(-abs(p.x) * 16.0) + exp(-abs(p.y) * 16.0)) * exp(-r * 3.0) * 0.45;
          float mask = 1.0 - smoothstep(0.78, 1.0, r);
          vec3 col = mix(uAura, uCore, clamp(core * 1.1, 0.0, 1.0)) * 2.8;
          gl_FragColor = vec4(max(col, vec3(0.0)), clamp((core + halo + flare) * mask, 0.0, 1.0));
        }
      `,
    });

    const positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const uvs = new Float32Array(TRAIL_SEGMENTS * 2 * 2);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const rGeo = new THREE.BufferGeometry();
    const pAttr = new THREE.BufferAttribute(positions, 3);
    pAttr.setUsage(THREE.DynamicDrawUsage);
    rGeo.setAttribute('position', pAttr);
    rGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    rGeo.setIndex(indices);
    rGeo.setDrawRange(0, 0);
    rGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 900);

    const rMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uCore: { value: new THREE.Color(palette.core) },
        uAura: { value: new THREE.Color(palette.aura) },
        uTime: { value: 0 },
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
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float headFade = pow(max(1.0 - vUv.x, 0.0), 1.35);
          float edgeSoft = pow(max(sin(vUv.y * 3.14159265), 0.0), 0.75);
          float stream = 0.76 + 0.24 * sin(vUv.x * 26.0 - uTime * 22.0);
          float alpha = clamp(headFade * edgeSoft * stream * 0.96, 0.0, 1.0);
          vec3 col = mix(uAura, uCore, pow(edgeSoft, 2.2)) * 2.7;
          gl_FragColor = vec4(max(col, vec3(0.0)), alpha);
        }
      `,
    });

    const mPos = new Float32Array(MOTE_COUNT * 3);
    const seeds = new Float32Array(MOTE_COUNT * 3);
    for (let i = 0; i < MOTE_COUNT; i++) {
      seeds[i * 3] = (i % 29) / 29; // trail index fraction
      seeds[i * 3 + 1] = ((i % 7) - 3) * 0.38; // radial scatter
      seeds[i * 3 + 2] = (i % 11) * 0.57; // phase
    }
    const mGeo = new THREE.BufferGeometry();
    const mAttr = new THREE.BufferAttribute(mPos, 3);
    mAttr.setUsage(THREE.DynamicDrawUsage);
    mGeo.setAttribute('position', mAttr);
    mGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 900);

    const mMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uCore: { value: new THREE.Color(palette.core) },
      },
      vertexShader: /* glsl */ `
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(24.0 / max(-mvPos.z, 1.0), 2.0, 20.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCore;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(p, p);
          if (r2 > 1.0) discard;
          float g = exp(-r2 * 4.5);
          gl_FragColor = vec4(uCore * 2.6, g * 0.9);
        }
      `,
    });

    return {
      headMat: hMat,
      ribbonGeo: rGeo,
      ribbonMat: rMat,
      posAttr: pAttr,
      motesGeo: mGeo,
      motesAttr: mAttr,
      moteSeeds: seeds,
      motesMat: mMat,
    };
  }, [palette]);

  useEffect(() => {
    return () => {
      headMat.dispose();
      ribbonGeo.dispose();
      ribbonMat.dispose();
      motesGeo.dispose();
      motesMat.dispose();
    };
  }, [headMat, ribbonGeo, ribbonMat, motesGeo, motesMat]);

  useFrame(({ camera, clock }) => {
    const startMs = event.localStartPerfMs ?? performance.now();
    const elapsedMs = performance.now() - startMs;
    const sample = evaluateTravelCurve(event, elapsedMs, participantIndex, totalParticipants);
    const t = clock.getElapsedTime();

    if (headMeshRef.current) {
      headMeshRef.current.visible = sample.isTransformedRay;
      if (sample.isTransformedRay) {
        headMeshRef.current.position.set(sample.x, sample.y + 1.0, sample.z);
        headMeshRef.current.lookAt(camera.position);
        const pulse = 1.0 + Math.sin(t * 14) * 0.08;
        headMeshRef.current.scale.setScalar(pulse);
        headMat.uniforms.uTime.value = t;
      }
    }

    if (motesRef.current) {
      motesRef.current.visible = sample.isTransformedRay && histCountRef.current >= 2;
    }

    if (!sample.isTransformedRay) {
      histCountRef.current = 0;
      ribbonGeo.setDrawRange(0, 0);
      return;
    }

    // Shift world trail history and prepend current comet head
    for (let i = Math.min(histCountRef.current, TRAIL_SEGMENTS - 1); i > 0; i--) {
      history[i * 3] = history[(i - 1) * 3];
      history[i * 3 + 1] = history[(i - 1) * 3 + 1];
      history[i * 3 + 2] = history[(i - 1) * 3 + 2];
    }
    history[0] = sample.x;
    history[1] = sample.y + 1.0;
    history[2] = sample.z;
    histCountRef.current = Math.min(TRAIL_SEGMENTS, histCountRef.current + 1);

    const n = histCountRef.current;
    if (n < 2) {
      ribbonGeo.setDrawRange(0, 0);
      return;
    }

    const posArr = posAttr.array as Float32Array;
    const uvArr = (ribbonGeo.attributes.uv as THREE.BufferAttribute).array as Float32Array;
    ribbonMat.uniforms.uTime.value = t;

    for (let i = 0; i < n; i++) {
      const frac = i / (n - 1);
      const halfW = (1 - frac) * 0.88 + 0.08;
      const hx = history[i * 3];
      const hy = history[i * 3 + 1];
      const hz = history[i * 3 + 2];

      const nextIdx = Math.min(i + 1, n - 1);
      const prevIdx = Math.max(i - 1, 0);
      _tVec.set(
        history[prevIdx * 3] - history[nextIdx * 3],
        history[prevIdx * 3 + 1] - history[nextIdx * 3 + 1],
        history[prevIdx * 3 + 2] - history[nextIdx * 3 + 2]
      );
      if (_tVec.lengthSq() < 1e-6) _tVec.set(0, 1, 0);
      else _tVec.normalize();

      _cVec.set(camera.position.x - hx, camera.position.y - hy, camera.position.z - hz).normalize();
      _sVec.crossVectors(_tVec, _cVec);
      if (_sVec.lengthSq() < 1e-6) _sVec.set(1, 0, 0);
      else _sVec.normalize();

      const v0 = i * 6;
      posArr[v0] = hx - _sVec.x * halfW;
      posArr[v0 + 1] = hy - _sVec.y * halfW;
      posArr[v0 + 2] = hz - _sVec.z * halfW;
      posArr[v0 + 3] = hx + _sVec.x * halfW;
      posArr[v0 + 4] = hy + _sVec.y * halfW;
      posArr[v0 + 5] = hz + _sVec.z * halfW;

      const u0 = i * 4;
      uvArr[u0] = frac;
      uvArr[u0 + 1] = 0;
      uvArr[u0 + 2] = frac;
      uvArr[u0 + 3] = 1;
    }

    posAttr.needsUpdate = true;
    (ribbonGeo.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    ribbonGeo.setDrawRange(0, (n - 1) * 6);

    // Populate streaming star-dust wake along recorded trail points
    const mArr = motesAttr.array as Float32Array;
    for (let i = 0; i < MOTE_COUNT; i++) {
      const segIdx = Math.min(n - 1, Math.floor(moteSeeds[i * 3] * (n - 1)));
      const rad = moteSeeds[i * 3 + 1];
      const ph = moteSeeds[i * 3 + 2] + t * 5.0;
      mArr[i * 3] = history[segIdx * 3] + Math.cos(ph) * rad;
      mArr[i * 3 + 1] = history[segIdx * 3 + 1] + Math.sin(ph * 1.3) * rad * 0.6;
      mArr[i * 3 + 2] = history[segIdx * 3 + 2] + Math.sin(ph) * rad;
    }
    motesAttr.needsUpdate = true;
  });

  return (
    <>
      {/* Billboarded Soft Plasma Comet Head */}
      <mesh ref={headMeshRef} visible={false} material={headMat} frustumCulled={false}>
        <planeGeometry args={[4.4, 4.4]} />
      </mesh>

      {/* View-Aligned Volumetric Sky Comet Ribbon */}
      <mesh geometry={ribbonGeo} material={ribbonMat} frustumCulled={false} />

      {/* 90-Point Streaming Star-Dust Wake */}
      <points ref={motesRef} visible={false} geometry={motesGeo} material={motesMat} frustumCulled={false} />
    </>
  );
}
