/**
 * ShadowSovereignAttire.tsx
 * Custom sculpted 3D Shadow Sovereign regalia (flowing slit trench-coat skirt,
 * asymmetrical shoulder mantle & high collar, hooded cowl, glowing anime eye flares,
 * and leg greave wraps) built entirely from custom curved BufferGeometry cloth surfaces
 * with a GLSL leg-to-head dissolve edge and wind animation (zero primitive shapes).
 */

import { useEffect, useMemo, useRef } from 'react';
import { createPortal, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CharacterBoneSockets } from './ModularCharacter';

export interface ShadowSovereignAttireProps {
  sockets: CharacterBoneSockets;
  handInvScale?: number;
  isVrmModel?: boolean;
  active: boolean;
  /** World-normalized sweep height in character-local meters (0 = boots, 2.0 = above head). */
  sweepHeightRef: React.MutableRefObject<number>;
  /** 0..1 overall fade strength (ramping down cleanly near the end of the 60s form). */
  formAlphaRef: React.MutableRefObject<number>;
}

function createShadowClothMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uSweepHeight: { value: 2.4 },
      uAlpha: { value: 1.0 },
      uWindScale: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uWindScale;
      varying vec2 vUv;
      varying float vLocalY;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vUv = uv;
        vec3 pos = position;

        // Flutter cloth hem & lower ribbons smoothly with time without tearing bone seams
        float flex = smoothstep(0.1, 1.0, 1.0 - uv.y);
        float wave = sin(uTime * 3.8 + pos.x * 5.2 + pos.z * 4.1) * 0.045 * uWindScale * flex;
        float sway = cos(uTime * 2.4 + pos.y * 3.5) * 0.025 * uWindScale * flex;
        pos.z += wave;
        pos.x += sway;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vLocalY = worldPos.y;
        vec4 mvPos = viewMatrix * worldPos;
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSweepHeight;
      uniform float uAlpha;
      varying vec2 vUv;
      varying float vLocalY;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        // Leg-to-head vertical transformation sweep reveal (discard above uSweepHeight)
        float distBelowWave = uSweepHeight - vLocalY;
        if (distBelowWave < 0.0) discard;

        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(n, v)), 2.2);

        // Deep obsidian slime fabric + subtle cobalt-violet iridescence
        vec3 obsidianBase = vec3(0.035, 0.025, 0.085);
        vec3 shadowSilk = vec3(0.11, 0.06, 0.25);
        vec3 col = mix(obsidianBase, shadowSilk, smoothstep(0.15, 0.9, fresnel));

        // Hem trim rune accents & slime wisps
        float hemBand = smoothstep(0.16, 0.0, vUv.y);
        float runePulse = 0.65 + 0.35 * sin(vUv.x * 24.0 - uTime * 3.2);
        vec3 rimGlow = mix(vec3(0.22, 0.74, 0.97), vec3(0.66, 0.33, 0.97), fresnel);
        col += rimGlow * (fresnel * 0.85 + hemBand * 0.45 * runePulse);

        // White-cyan transformation burn edge right at uSweepHeight
        float sweepEdge = exp(-pow(distBelowWave / 0.075, 2.0));
        col += vec3(0.65, 0.92, 1.8) * sweepEdge * 1.4;

        float edgeTaper = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
        float alpha = clamp((0.86 + fresnel * 0.14) * mix(0.65, 1.0, edgeTaper) * uAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Builds a curved wrap skirt / open-front Shadow trench-coat geometry hanging from hips. */
function createTrenchCoatSkirtGeometry(): THREE.BufferGeometry {
  const segU = 28;
  const segV = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Open at front (-0.4..+0.4 rad around +Z), wrapping around back & flanks
  const arcStart = 0.42;
  const arcEnd = Math.PI * 2 - 0.42;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 1 = waist top, 0 = jagged coat hem near ankles
    const y = 0.06 - (1 - v) * 0.84;
    const flare = 0.18 + (1 - v) * 0.21;
    const waveDrag = Math.pow(1 - v, 1.5) * 0.12;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = arcStart + u * (arcEnd - arcStart);
      // Asymmetric jagged split notch at the rear tail
      const rearDist = Math.abs(theta - Math.PI);
      const jagged =
        iv === 0
          ? -Math.exp(-rearDist * rearDist * 3.5) * 0.14 + Math.sin(u * Math.PI * 6) * 0.035
          : 0;

      const rx = flare * 1.06;
      const rz = flare * 0.88 + waveDrag * (Math.cos(theta) < 0 ? 1.4 : 0.2);
      const x = Math.sin(theta) * rx;
      const z = Math.cos(theta) * rz;

      positions.push(x, y + jagged, z);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds Shadow's high upturned collar & sweeping back cloak cape anchored at upper chest. */
function createShoulderMantleCapeGeometry(): THREE.BufferGeometry {
  const segU = 26;
  const segV = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 1 = upturned collar rim around shoulders, 0 = sweeping cape tails
    const collarBump = v > 0.78 ? (v - 0.78) * 0.55 : 0;
    const y = 0.09 + collarBump - (1 - v) * 1.12;
    const halfWidth = 0.21 + (1 - v) * 0.34;
    const backSweep = -0.11 - (1 - v) * 0.26;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU; // 0..1 across left-to-right shoulders
      const span = (u - 0.5) * 2; // -1..+1
      const x = span * halfWidth;
      // Wrap forward around shoulder edges & curve gently around torso
      const shoulderWrap = Math.pow(Math.abs(span), 2.1) * 0.14;
      const z = backSweep + shoulderWrap;
      const tailNotch = iv === 0 ? -Math.cos(span * Math.PI * 2.5) * 0.08 : 0;

      positions.push(x, y + tailNotch, z);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a pointed open-front Shadow hood draping over head/neck while keeping glowing eyes visible. */
function createShadowHoodGeometry(): THREE.BufferGeometry {
  const segU = 22;
  const segV = 12;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Leaves front viewport wide open (theta in [0.65 .. 2*PI - 0.65])
  const startAng = 0.65;
  const endAng = Math.PI * 2 - 0.65;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = neck drape, 1 = pointed peak at crown
    const y = -0.02 + v * 0.31;
    const pinch = Math.pow(v, 1.35);
    const radiusX = THREE.MathUtils.lerp(0.165, 0.055, pinch);
    const radiusZ = THREE.MathUtils.lerp(0.18, 0.11, pinch);
    const tailPointBack = v > 0.72 ? -(v - 0.72) * 0.22 : 0;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = startAng + u * (endAng - startAng);
      const browShadow = v > 0.75 && Math.cos(theta) > 0 ? 0.04 : 0;
      const x = Math.sin(theta) * radiusX;
      const z = Math.cos(theta) * radiusZ + tailPointBack + browShadow;
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Builds curved tapered Shadow greave cuff wraps encircling lower shins / boots. */
function createGreaveWrapGeometry(): THREE.BufferGeometry {
  const segU = 18;
  const segV = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const y = -0.04 + v * 0.32;
    const r = THREE.MathUtils.lerp(0.085, 0.072, v);
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = u * Math.PI * 2;
      const frontPoint = Math.cos(ang) > 0.5 && v > 0.85 ? 0.035 : 0;
      positions.push(Math.sin(ang) * r, y + frontPoint, Math.cos(ang) * r * 1.1);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function ShadowSovereignAttire({
  sockets,
  handInvScale = 1,
  isVrmModel = false,
  active,
  sweepHeightRef,
  formAlphaRef,
}: ShadowSovereignAttireProps) {
  const { skirtGeo, mantleGeo, hoodGeo, greaveGeo, clothMaterial } = useMemo(() => {
    return {
      skirtGeo: createTrenchCoatSkirtGeometry(),
      mantleGeo: createShoulderMantleCapeGeometry(),
      hoodGeo: createShadowHoodGeometry(),
      greaveGeo: createGreaveWrapGeometry(),
      clothMaterial: createShadowClothMaterial(),
    };
  }, []);

  const originWorldYRef = useRef(0);

  useEffect(() => {
    return () => {
      skirtGeo.dispose();
      mantleGeo.dispose();
      hoodGeo.dispose();
      greaveGeo.dispose();
      clothMaterial.dispose();
    };
  }, [skirtGeo, mantleGeo, hoodGeo, greaveGeo, clothMaterial]);

  const tempPos = useRef(new THREE.Vector3());

  useFrame(({ clock }) => {
    if (!active) return;
    if (sockets.leftFoot) {
      sockets.leftFoot.getWorldPosition(tempPos.current);
      originWorldYRef.current = tempPos.current.y - 0.06;
    } else if (sockets.hips) {
      sockets.hips.getWorldPosition(tempPos.current);
      originWorldYRef.current = tempPos.current.y - 0.95;
    }
    clothMaterial.uniforms.uTime.value = clock.getElapsedTime();
    clothMaterial.uniforms.uSweepHeight.value = originWorldYRef.current + sweepHeightRef.current;
    clothMaterial.uniforms.uAlpha.value = formAlphaRef.current;
  });

  if (!active) return null;

  const boneRotY = isVrmModel ? Math.PI : 0;

  return (
    <>
      {sockets.hips &&
        createPortal(
          <mesh
            geometry={skirtGeo}
            material={clothMaterial}
            scale={handInvScale}
            position={[0, 0.02 * handInvScale, 0]}
            rotation={[0, boneRotY, 0]}
            frustumCulled={false}
          />,
          sockets.hips
        )}

      {sockets.chest &&
        createPortal(
          <mesh
            geometry={mantleGeo}
            material={clothMaterial}
            scale={handInvScale}
            position={[0, 0.1 * handInvScale, isVrmModel ? 0.02 * handInvScale : -0.02 * handInvScale]}
            rotation={[0, boneRotY, 0]}
            frustumCulled={false}
          />,
          sockets.chest
        )}

      {sockets.head &&
        createPortal(
          <mesh
            geometry={hoodGeo}
            material={clothMaterial}
            scale={handInvScale}
            position={[0, 0.02 * handInvScale, isVrmModel ? 0.01 * handInvScale : -0.01 * handInvScale]}
            rotation={[0, boneRotY, 0]}
            frustumCulled={false}
          />,
          sockets.head
        )}

      {sockets.leftLowerLeg &&
        createPortal(
          <mesh
            geometry={greaveGeo}
            material={clothMaterial}
            scale={handInvScale}
            position={[0, -0.18 * handInvScale, 0]}
            rotation={[0, boneRotY, 0]}
            frustumCulled={false}
          />,
          sockets.leftLowerLeg
        )}

      {sockets.rightLowerLeg &&
        createPortal(
          <mesh
            geometry={greaveGeo}
            material={clothMaterial}
            scale={handInvScale}
            position={[0, -0.18 * handInvScale, 0]}
            rotation={[0, boneRotY, 0]}
            frustumCulled={false}
          />,
          sockets.rightLowerLeg
        )}
    </>
  );
}
