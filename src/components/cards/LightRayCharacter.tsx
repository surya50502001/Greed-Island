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
  spark: string;
} {
  switch (cardId) {
    case 'magnetic_force':
      return { core: '#f0f9ff', aura: '#38bdf8', spark: '#bae6fd' };
    case 'drift':
      return { core: '#fdf4ff', aura: '#c084fc', spark: '#f5d0fe' };
    case 'accompany':
    case 'return':
    default:
      return { core: '#fefce8', aura: '#fbbf24', spark: '#fde68a' };
  }
}

const TRAIL_SEGMENTS = 48;
const SPARKLE_COUNT = 260;
const COAT_SPARKLE_COUNT = 70;

const _tVec = new THREE.Vector3();
const _cVec = new THREE.Vector3();
const _sVec = new THREE.Vector3();

/**
 * Translucent Fresnel light-coat aura wrapping the visible flying Hunter +
 * behind-body sparkling curved light-ray ribbon + 260 twinkling 4-point diamond
 * star-sparkles swirling around the hero and trailing across the sky.
 * Zero opaque blobs blocking the character and zero per-frame allocations.
 */
export function LightRayCharacter({
  event,
  participantIndex,
  totalParticipants,
}: LightRayCharacterProps) {
  const coatGroupRef = useRef<THREE.Group>(null);
  const sparklesRef = useRef<THREE.Points>(null);

  const palette = useMemo(() => getCardPalette(event.cardId), [event.cardId]);

  const history = useMemo(() => new Float32Array(TRAIL_SEGMENTS * 3), []);
  const histCountRef = useRef(0);

  const {
    coatMat,
    ribbonGeo,
    ribbonMat,
    posAttr,
    sparklesGeo,
    sparklesAttr,
    sparkleSeeds,
    sparklesMat,
  } = useMemo(() => {
    // 1. Translucent Fresnel Elliptical Light-Coat Aura (rim-only glow around the flying body; center stays transparent)
    const cMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uCore: { value: new THREE.Color(palette.core) },
        uAura: { value: new THREE.Color(palette.aura) },
        uTime: { value: 0 },
        uOpacity: { value: 0 },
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
        uniform float uOpacity;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          // Elliptical silhouette matching human torso/legs ratio
          vec2 ep = vec2(p.x * 1.45, p.y * 0.92);
          float r = length(ep);
          if (r > 1.0) discard;

          // Hollow center so the actual Hunter character inside renders sharp and unobstructed
          float rimBand = exp(-pow((r - 0.56) * 5.2, 2.0));
          float outerHalo = exp(-r * r * 3.0) * 0.34;
          float outerFade = 1.0 - smoothstep(0.84, 1.0, r);
          float slipstream = 0.72 + 0.28 * sin(p.y * 14.0 - uTime * 18.0 + p.x * 5.0);

          // Shimmering micro-sparkles along the outer light coat
          vec2 cell = floor(vec2(vUv.x * 18.0, vUv.y * 20.0 - uTime * 4.2));
          float glint = pow(max(hash21(cell), 0.0), 11.0) * (0.45 + 0.55 * sin(uTime * 15.0 + cell.x * 4.0));

          float alpha = clamp(((rimBand * 0.92 + outerHalo) * slipstream + glint * 0.7) * outerFade * uOpacity, 0.0, 1.0);
          vec3 col = mix(uAura, uCore, clamp(rimBand * 0.75 + glint, 0.0, 1.0)) * 2.4;
          gl_FragColor = vec4(max(col, vec3(0.0)), alpha);
        }
      `,
    });

    // 2. View-Aligned Sparkling Curved Light-Ray Ribbon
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
    rGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1800);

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

        float hash21(vec2 p) {
          p = fract(p * vec2(234.12, 567.89));
          p += dot(p, p + 34.12);
          return fract(p.x * p.y);
        }

        void main() {
          float headFade = pow(max(1.0 - vUv.x, 0.0), 1.25);
          float edgeSoft = pow(max(sin(vUv.y * 3.14159265), 0.0), 0.85);
          float stream = 0.72 + 0.28 * sin(vUv.x * 34.0 - uTime * 22.0);

          // Twinkling embedded star glints streaming inside the ribbon
          vec2 uvCell = floor(vec2(vUv.x * 48.0 - uTime * 10.0, vUv.y * 9.0));
          float starSeed = hash21(uvCell);
          float twinkle = 0.5 + 0.5 * sin(uTime * 16.0 + starSeed * 40.0);
          float sparkle = step(0.84, starSeed) * twinkle * 1.45;

          float alpha = clamp((headFade * edgeSoft * stream * 0.88) + sparkle * headFade * edgeSoft, 0.0, 1.0);
          vec3 col = mix(uAura, uCore, clamp(pow(edgeSoft, 2.0) + sparkle * 0.5, 0.0, 1.0)) * (2.5 + sparkle * 0.8);
          gl_FragColor = vec4(max(col, vec3(0.0)), alpha);
        }
      `,
    });

    // 3. 260-Point Twinkling 4-Point Diamond Star-Sparkles
    const sPos = new Float32Array(SPARKLE_COUNT * 3);
    const seeds = new Float32Array(SPARKLE_COUNT * 4);
    const attrSeeds = new Float32Array(SPARKLE_COUNT * 3);
    for (let i = 0; i < SPARKLE_COUNT; i++) {
      seeds[i * 4] = (i % 47) / 47; // normalized trail position
      seeds[i * 4 + 1] = (i < COAT_SPARKLE_COUNT ? 0.58 : 0.95) + (i % 7) * 0.22; // radial orbit/scatter
      seeds[i * 4 + 2] = (i % 13) * 0.62; // angular phase
      seeds[i * 4 + 3] = ((i % 5) - 2) * 0.35; // lateral wobble

      attrSeeds[i * 3] = (i % 19) * 0.53; // twinkle phase
      attrSeeds[i * 3 + 1] = 8.0 + (i % 7) * 2.8; // twinkle speed
      attrSeeds[i * 3 + 2] = i % 3 === 0 ? 1.55 : i % 2 === 0 ? 1.15 : 0.85; // point size scale
    }
    const sGeo = new THREE.BufferGeometry();
    const sAttr = new THREE.BufferAttribute(sPos, 3);
    sAttr.setUsage(THREE.DynamicDrawUsage);
    sGeo.setAttribute('position', sAttr);
    sGeo.setAttribute('aSeed', new THREE.BufferAttribute(attrSeeds, 3));
    sGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1800);

    const sMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uCore: { value: new THREE.Color(palette.core) },
        uSpark: { value: new THREE.Color(palette.spark) },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aSeed;
        uniform float uTime;
        varying float vTwinkle;
        varying float vPhase;
        void main() {
          float tw = 0.35 + 0.65 * pow(max(sin(uTime * aSeed.y + aSeed.x), 0.0), 3.0);
          vTwinkle = tw;
          vPhase = aSeed.x;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp((38.0 * aSeed.z * (0.7 + 0.45 * tw)) / max(-mvPos.z, 1.0), 3.0, 30.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uCore;
        uniform vec3 uSpark;
        varying float vTwinkle;
        varying float vPhase;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0;
          float r2 = dot(p, p);
          if (r2 > 1.0) discard;
          // Crisp 4-point diamond star glint + radiant core
          float horiz = exp(-abs(p.x) * 3.0) * exp(-abs(p.y) * 14.0);
          float vert = exp(-abs(p.y) * 3.0) * exp(-abs(p.x) * 14.0);
          float core = exp(-r2 * 10.0);
          float halo = exp(-r2 * 3.5) * 0.32;
          float intensity = clamp((horiz + vert + core + halo) * vTwinkle, 0.0, 1.0);
          vec3 col = mix(uSpark, uCore, clamp(core + (horiz + vert) * 0.4, 0.0, 1.0)) * 2.9;
          gl_FragColor = vec4(max(col, vec3(0.0)), intensity);
        }
      `,
    });

    return {
      coatMat: cMat,
      ribbonGeo: rGeo,
      ribbonMat: rMat,
      posAttr: pAttr,
      sparklesGeo: sGeo,
      sparklesAttr: sAttr,
      sparkleSeeds: seeds,
      sparklesMat: sMat,
    };
  }, [palette]);

  useEffect(() => {
    return () => {
      coatMat.dispose();
      ribbonGeo.dispose();
      ribbonMat.dispose();
      sparklesGeo.dispose();
      sparklesMat.dispose();
    };
  }, [coatMat, ribbonGeo, ribbonMat, sparklesGeo, sparklesMat]);

  useFrame(({ camera, clock }) => {
    const startMs = event.localStartPerfMs ?? performance.now();
    const elapsedMs = performance.now() - startMs;
    const sample = evaluateTravelCurve(event, elapsedMs, participantIndex, totalParticipants);
    const t = clock.getElapsedTime();

    const showCoat = sample.phase !== 'Arriving' && sample.phase !== 'Completed';
    if (coatGroupRef.current) {
      coatGroupRef.current.visible = showCoat;
      if (showCoat) {
        coatGroupRef.current.position.set(sample.x, sample.y + 0.95, sample.z);
        coatGroupRef.current.lookAt(camera.position);
        coatMat.uniforms.uTime.value = t;
        const coatFade =
          sample.phase === 'Preparing' || sample.phase === 'Launching'
            ? Math.min(1, sample.phaseProgress * 1.6)
            : sample.phase === 'Descending'
              ? Math.max(0.2, 1 - sample.phaseProgress * 0.8)
              : 1.0;
        coatMat.uniforms.uOpacity.value = 0.88 * coatFade;
      }
    }

    const showTrail =
      sample.phase === 'Transforming' ||
      sample.phase === 'Flying' ||
      sample.phase === 'Descending';

    if (sparklesRef.current) {
      sparklesRef.current.visible = showCoat && histCountRef.current >= 1;
    }

    if (!showTrail) {
      histCountRef.current = 0;
      ribbonGeo.setDrawRange(0, 0);
      if (showCoat && sparklesRef.current) {
        // Pre-ignition & arrival swirling coat sparkles tightly around the Hunter
        const sArr = sparklesAttr.array as Float32Array;
        sparklesMat.uniforms.uTime.value = t;
        for (let i = 0; i < SPARKLE_COUNT; i++) {
          const rad = sparkleSeeds[i * 4 + 1] * 0.9;
          const ph = sparkleSeeds[i * 4 + 2] + t * 5.2;
          const lift = ((i % 17) / 17) * 1.9;
          sArr[i * 3] = sample.x + Math.cos(ph) * rad;
          sArr[i * 3 + 1] = sample.y + 0.15 + lift;
          sArr[i * 3 + 2] = sample.z + Math.sin(ph) * rad;
        }
        sparklesAttr.needsUpdate = true;
      }
      return;
    }

    // Anchor trail cleanly slightly behind the light-coated Hunter's waist so body stays clear
    const fwdX = Math.sin(sample.yaw);
    const fwdZ = Math.cos(sample.yaw);
    const anchorX = sample.x - fwdX * 0.55;
    const anchorY = sample.y + 0.88;
    const anchorZ = sample.z - fwdZ * 0.55;

    for (let i = Math.min(histCountRef.current, TRAIL_SEGMENTS - 1); i > 0; i--) {
      history[i * 3] = history[(i - 1) * 3];
      history[i * 3 + 1] = history[(i - 1) * 3 + 1];
      history[i * 3 + 2] = history[(i - 1) * 3 + 2];
    }
    history[0] = anchorX;
    history[1] = anchorY;
    history[2] = anchorZ;
    histCountRef.current = Math.min(TRAIL_SEGMENTS, histCountRef.current + 1);

    const n = histCountRef.current;
    if (n >= 2) {
      const posArr = posAttr.array as Float32Array;
      const uvArr = (ribbonGeo.attributes.uv as THREE.BufferAttribute).array as Float32Array;
      ribbonMat.uniforms.uTime.value = t;

      for (let i = 0; i < n; i++) {
        const frac = i / (n - 1);
        const halfW = (1 - frac) * 0.92 + 0.08;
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
    }

    // 70 swirling sparkles tightly hugging the light coat + 190 lingering star-sparkles down the wake
    const sArr = sparklesAttr.array as Float32Array;
    sparklesMat.uniforms.uTime.value = t;
    for (let i = 0; i < SPARKLE_COUNT; i++) {
      const rad = sparkleSeeds[i * 4 + 1];
      const ph = sparkleSeeds[i * 4 + 2] + t * 5.8;
      if (i < COAT_SPARKLE_COUNT) {
        const offsetAlong = ((i % 9) - 4) * 0.22;
        sArr[i * 3] = sample.x + Math.cos(ph) * rad - fwdX * offsetAlong;
        sArr[i * 3 + 1] = sample.y + 0.95 + Math.sin(ph * 1.4) * rad * 0.72;
        sArr[i * 3 + 2] = sample.z + Math.sin(ph) * rad - fwdZ * offsetAlong;
      } else {
        const segIdx = Math.min(Math.max(n - 1, 0), Math.floor(sparkleSeeds[i * 4] * Math.max(n - 1, 1)));
        const wob = sparkleSeeds[i * 4 + 3];
        sArr[i * 3] = history[segIdx * 3] + Math.cos(ph) * rad + wob;
        sArr[i * 3 + 1] = history[segIdx * 3 + 1] + Math.sin(ph * 1.3) * rad * 0.65;
        sArr[i * 3 + 2] = history[segIdx * 3 + 2] + Math.sin(ph) * rad - wob;
      }
    }
    sparklesAttr.needsUpdate = true;
  });

  return (
    <>
      {/* Translucent Elliptical Fresnel Light-Coat Aura Wrapping the Flying Hunter */}
      <group ref={coatGroupRef} visible={false}>
        <mesh material={coatMat} frustumCulled={false}>
          <planeGeometry args={[2.3, 2.9]} />
        </mesh>
      </group>

      {/* Sparkling View-Aligned Curved Light-Ray Ribbon */}
      <mesh geometry={ribbonGeo} material={ribbonMat} frustumCulled={false} />

      {/* 260 Twinkling 4-Point Diamond Star-Sparkles */}
      <points
        ref={sparklesRef}
        visible={false}
        geometry={sparklesGeo}
        material={sparklesMat}
        frustumCulled={false}
      />
    </>
  );
}
