/**
 * ShadowSovereignAttire.tsx
 * Custom sculpted 3D Shadow Sovereign regalia:
 * - Flowing slit trench-coat skirt with gold-violet hem trim
 * - Fitted obsidian torso coat cuirass & gold lapel accents
 * - High upturned collar & sweeping back shoulder mantle
 * - Flared forearm gauntlet bracers & gloves
 * - Pointed open-front hooded cowl & twin glowing anime violet eye flares
 * - Armored leg greave wraps
 *
 * Built entirely from custom curved BufferGeometry cloth/armor surfaces with a
 * procedural noise vertical reveal shader (feet → head formation and head → feet
 * reversion) and wind flutter (zero primitive shapes).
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
  /** Character-local sweep height in meters (-0.08 = below boots, ~2.38 = above hood). */
  sweepHeightRef: React.MutableRefObject<number>;
  /** 0..1 overall opacity multiplier. */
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
      varying vec3 vWorldPos;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vUv = uv;
        vec3 pos = position;

        // Flutter cloth hem & lower ribbons smoothly with time without tearing bone seams
        float flex = smoothstep(0.15, 1.0, 1.0 - uv.y);
        float wave = sin(uTime * 3.8 + pos.x * 5.2 + pos.z * 4.1) * 0.042 * uWindScale * flex;
        float sway = cos(uTime * 2.4 + pos.y * 3.5) * 0.024 * uWindScale * flex;
        pos.z += wave;
        pos.x += sway;

        vec4 worldPos = modelMatrix * vec4(pos, 1.0);
        vLocalY = worldPos.y;
        vWorldPos = worldPos.xyz;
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
      varying vec3 vWorldPos;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        // Organic wavy shadow-magic materialization boundary (feet -> head or reverse)
        float n1 = noise2D(vec2(vUv.x * 10.0 + uTime * 0.5, vWorldPos.y * 5.0 - uTime * 1.4));
        float n2 = noise2D(vec2(vUv.x * 22.0 - uTime * 1.2, vWorldPos.y * 11.0 + uTime * 0.8));
        float organicWave = (n1 * 0.65 + n2 * 0.35 - 0.5) * 0.16;

        float distBelowWave = (uSweepHeight + organicWave) - vLocalY;
        if (distBelowWave < 0.0) discard;

        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float fresnel = pow(1.0 - abs(dot(n, v)), 2.1);

        // Deep obsidian shadow-slime fabric + imperial violet sheen
        vec3 obsidianBase = vec3(0.032, 0.022, 0.078);
        vec3 shadowSilk = vec3(0.12, 0.055, 0.27);
        vec3 col = mix(obsidianBase, shadowSilk, smoothstep(0.12, 0.88, fresnel));

        // Gold & arcane-violet trim piping along coat hems and lapels (matching Shadow Sovereign regalia)
        float hemBand = smoothstep(0.14, 0.0, vUv.y);
        float topCollarTrim = smoothstep(0.88, 1.0, vUv.y);
        float sideTrim = smoothstep(0.06, 0.0, vUv.x) + smoothstep(0.94, 1.0, vUv.x);
        float goldPiping = clamp(hemBand * 0.85 + topCollarTrim * 0.5 + sideTrim * 0.55, 0.0, 1.0);
        vec3 goldTrimCol = vec3(0.92, 0.72, 0.28);
        col = mix(col, goldTrimCol * 0.95, goldPiping * 0.52);

        // Pulsing violet-cobalt energy runes weaving through the cloth
        float runePulse = 0.6 + 0.4 * sin(vUv.x * 26.0 - uTime * 3.4);
        vec3 rimGlow = mix(vec3(0.32, 0.76, 1.0), vec3(0.72, 0.32, 1.0), fresnel);
        col += rimGlow * (fresnel * 0.9 + hemBand * 0.42 * runePulse);

        // Luminous plasma-violet & cyan transformation burn edge right at the dissolve front
        float burnCore = exp(-pow(distBelowWave / 0.055, 2.0));
        float burnHalo = exp(-pow(distBelowWave / 0.14, 2.0));
        col += vec3(0.82, 0.38, 1.65) * burnHalo * 0.95;
        col += vec3(0.95, 0.98, 2.2) * burnCore * 1.55;

        float edgeTaper = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
        float alpha = clamp((0.88 + fresnel * 0.12) * mix(0.72, 1.0, edgeTaper) * uAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createEyeFlareMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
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
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        // Sharp glowing anime iris + subtle horizontal gleam flare
        float iris = exp(-(p.x * p.x * 6.5 + p.y * p.y * 16.0));
        float flare = exp(-(p.x * p.x * 1.6 + p.y * p.y * 42.0)) * 0.65;
        float pulse = 0.88 + 0.12 * sin(uTime * 7.5);
        float alpha = clamp((iris + flare) * pulse * uIntensity, 0.0, 1.0);
        if (alpha < 0.02) discard;
        vec3 col = mix(vec3(0.72, 0.28, 1.5), vec3(1.6, 1.15, 2.2), iris);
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

  const arcStart = 0.42;
  const arcEnd = Math.PI * 2 - 0.42;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const y = 0.06 - (1 - v) * 0.88;
    const flare = 0.18 + (1 - v) * 0.23;
    const waveDrag = Math.pow(1 - v, 1.5) * 0.14;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = arcStart + u * (arcEnd - arcStart);
      const rearDist = Math.abs(theta - Math.PI);
      const jagged =
        iv === 0
          ? -Math.exp(-rearDist * rearDist * 3.5) * 0.15 + Math.sin(u * Math.PI * 6) * 0.035
          : 0;

      const rx = flare * 1.06;
      const rz = flare * 0.88 + waveDrag * (Math.cos(theta) < 0 ? 1.45 : 0.2);
      positions.push(Math.sin(theta) * rx, y + jagged, Math.cos(theta) * rz);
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

/** Builds fitted Shadow Sovereign torso cuirass / double-breasted longcoat upper jacket. */
function createTorsoCoatGeometry(): THREE.BufferGeometry {
  const segU = 22;
  const segV = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = waist belt, 1 = upper chest/shoulders
    const y = -0.22 + v * 0.42;
    const rx = THREE.MathUtils.lerp(0.165, 0.205, Math.pow(v, 0.85));
    const rz = THREE.MathUtils.lerp(0.135, 0.155, Math.sin(v * Math.PI * 0.75));
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = u * Math.PI * 2;
      const chestV = Math.cos(theta) > 0.7 && v > 0.78 ? -0.025 : 0;
      positions.push(Math.sin(theta) * rx, y + chestV, Math.cos(theta) * rz);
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
    const v = iv / segV;
    const collarBump = v > 0.78 ? (v - 0.78) * 0.58 : 0;
    const y = 0.09 + collarBump - (1 - v) * 1.16;
    const halfWidth = 0.22 + (1 - v) * 0.36;
    const backSweep = -0.11 - (1 - v) * 0.28;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const span = (u - 0.5) * 2;
      const x = span * halfWidth;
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

/** Builds sculpted flared Shadow Sovereign forearm bracer / gauntlet sleeves. */
function createArmBracerGeometry(): THREE.BufferGeometry {
  const segU = 14;
  const segV = 7;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = elbow cuff, 1 = wrist/hand guard
    const y = -0.02 + v * 0.24;
    const cuffFlare = v < 0.22 ? (0.22 - v) * 0.08 : 0;
    const r = THREE.MathUtils.lerp(0.062, 0.048, v) + cuffFlare;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = u * Math.PI * 2;
      positions.push(Math.sin(ang) * r, y, Math.cos(ang) * r);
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

  const startAng = 0.65;
  const endAng = Math.PI * 2 - 0.65;

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    const y = -0.02 + v * 0.31;
    const pinch = Math.pow(v, 1.35);
    const radiusX = THREE.MathUtils.lerp(0.168, 0.056, pinch);
    const radiusZ = THREE.MathUtils.lerp(0.184, 0.112, pinch);
    const tailPointBack = v > 0.72 ? -(v - 0.72) * 0.22 : 0;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const theta = startAng + u * (endAng - startAng);
      const browShadow = v > 0.75 && Math.cos(theta) > 0 ? 0.045 : 0;
      positions.push(
        Math.sin(theta) * radiusX,
        y,
        Math.cos(theta) * radiusZ + tailPointBack + browShadow
      );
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
    const y = -0.05 + v * 0.35;
    const r = THREE.MathUtils.lerp(0.088, 0.074, v);
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = u * Math.PI * 2;
      const frontPoint = Math.cos(ang) > 0.5 && v > 0.85 ? 0.038 : 0;
      positions.push(Math.sin(ang) * r, y + frontPoint, Math.cos(ang) * r * 1.12);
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
  const {
    skirtGeo,
    torsoGeo,
    mantleGeo,
    bracerGeo,
    hoodGeo,
    greaveGeo,
    eyeFlareGeo,
    clothMaterial,
    eyeMaterial,
  } = useMemo(() => {
    return {
      skirtGeo: createTrenchCoatSkirtGeometry(),
      torsoGeo: createTorsoCoatGeometry(),
      mantleGeo: createShoulderMantleCapeGeometry(),
      bracerGeo: createArmBracerGeometry(),
      hoodGeo: createShadowHoodGeometry(),
      greaveGeo: createGreaveWrapGeometry(),
      eyeFlareGeo: new THREE.PlaneGeometry(0.058, 0.032),
      clothMaterial: createShadowClothMaterial(),
      eyeMaterial: createEyeFlareMaterial(),
    };
  }, []);

  const originWorldYRef = useRef(0);

  useEffect(() => {
    return () => {
      skirtGeo.dispose();
      torsoGeo.dispose();
      mantleGeo.dispose();
      bracerGeo.dispose();
      hoodGeo.dispose();
      greaveGeo.dispose();
      eyeFlareGeo.dispose();
      clothMaterial.dispose();
      eyeMaterial.dispose();
    };
  }, [
    skirtGeo,
    torsoGeo,
    mantleGeo,
    bracerGeo,
    hoodGeo,
    greaveGeo,
    eyeFlareGeo,
    clothMaterial,
    eyeMaterial,
  ]);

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
    const elapsed = clock.getElapsedTime();
    clothMaterial.uniforms.uTime.value = elapsed;
    clothMaterial.uniforms.uSweepHeight.value = originWorldYRef.current + sweepHeightRef.current;
    clothMaterial.uniforms.uAlpha.value = formAlphaRef.current;

    // Ignite glowing anime eyes smoothly once sweep height reaches head/eye level (~1.52m)
    const eyeReveal = THREE.MathUtils.smoothstep(sweepHeightRef.current, 1.48, 1.78);
    eyeMaterial.uniforms.uTime.value = elapsed;
    eyeMaterial.uniforms.uIntensity.value = eyeReveal * formAlphaRef.current;
  });

  if (!active) return null;

  const boneRotY = isVrmModel ? Math.PI : 0;
  const eyeForwardZ = isVrmModel ? -0.105 * handInvScale : 0.105 * handInvScale;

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
          <group scale={handInvScale} rotation={[0, boneRotY, 0]}>
            <mesh
              geometry={torsoGeo}
              material={clothMaterial}
              position={[0, -0.02, 0]}
              frustumCulled={false}
            />
            <mesh
              geometry={mantleGeo}
              material={clothMaterial}
              position={[0, 0.1, isVrmModel ? -0.02 : -0.02]}
              frustumCulled={false}
            />
          </group>,
          sockets.chest
        )}

      {sockets.leftLowerArm &&
        createPortal(
          <mesh
            geometry={bracerGeo}
            material={clothMaterial}
            scale={handInvScale}
            position={[0, -0.1 * handInvScale, 0]}
            rotation={[0, boneRotY, 0]}
            frustumCulled={false}
          />,
          sockets.leftLowerArm
        )}

      {sockets.rightLowerArm &&
        createPortal(
          <mesh
            geometry={bracerGeo}
            material={clothMaterial}
            scale={handInvScale}
            position={[0, -0.1 * handInvScale, 0]}
            rotation={[0, boneRotY, 0]}
            frustumCulled={false}
          />,
          sockets.rightLowerArm
        )}

      {sockets.head &&
        createPortal(
          <group>
            <mesh
              geometry={hoodGeo}
              material={clothMaterial}
              scale={handInvScale}
              position={[0, 0.02 * handInvScale, isVrmModel ? 0.01 * handInvScale : -0.01 * handInvScale]}
              rotation={[0, boneRotY, 0]}
              frustumCulled={false}
            />
            {/* Twin glowing anime Shadow Sovereign violet eye flares */}
            <mesh
              geometry={eyeFlareGeo}
              material={eyeMaterial}
              scale={handInvScale}
              position={[-0.036 * handInvScale, 0.088 * handInvScale, eyeForwardZ]}
              rotation={[0, boneRotY, 0.14]}
              frustumCulled={false}
            />
            <mesh
              geometry={eyeFlareGeo}
              material={eyeMaterial}
              scale={handInvScale}
              position={[0.036 * handInvScale, 0.088 * handInvScale, eyeForwardZ]}
              rotation={[0, boneRotY, -0.14]}
              frustumCulled={false}
            />
          </group>,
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
