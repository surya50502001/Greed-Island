import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { sharedWindUniform } from '../InstancedGLB';
import {
  LANDMARK_SPIRE_POS,
  TEMPLE_CENTER,
  WATERFALL_POOL_CENTER,
} from '../../world/islandEnvironment';
import { getPhotorealGroundHeight, hash2D } from '../../world/photorealWorld';

interface IslandAtmosphereFXProps {
  reducedEffects?: boolean;
}

interface SunbeamSpec {
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  color: [number, number, number];
  opacity: number;
}

/**
 * IslandAtmosphereFX.tsx
 *
 * Adds cinematic depth and Kena-inspired fantasy atmosphere without clutter:
 *  - Soft volumetric-feel sunbeam / god-ray light shafts filtering into the Ancient Temple,
 *    the Emerald Cascade mist, and sunlit forest glades (cross-faded shader planes, zero primitives).
 *  - Gently drifting enchanted golden pollen & emerald-teal temple spirit fireflies (`THREE.Points`).
 */
export function IslandAtmosphereFX({ reducedEffects = false }: IslandAtmosphereFXProps) {
  const {
    sunbeamGeometry,
    sunbeamMaterial,
    fireflyGeometry,
    fireflyMaterial,
  } = useMemo(() => {
    const templeY = getPhotorealGroundHeight(TEMPLE_CENTER.x, TEMPLE_CENTER.z);
    const beams: SunbeamSpec[] = [
      // Hero golden-emerald light shaft crowning the Ancient Temple Courtyard & Spiritheart Altar
      {
        x: TEMPLE_CENTER.x,
        y: templeY + 18,
        z: TEMPLE_CENTER.z,
        width: 14,
        height: 44,
        color: [0.76, 0.98, 0.90],
        opacity: 0.13,
      },
      // Radiant landmark halo shaft behind the Spiritheart Spire
      {
        x: LANDMARK_SPIRE_POS.x,
        y: templeY + 26,
        z: LANDMARK_SPIRE_POS.z,
        width: 18,
        height: 52,
        color: [0.58, 0.96, 0.92],
        opacity: 0.11,
      },
      // Warm sunlit shaft catching the waterfall mist spray
      {
        x: WATERFALL_POOL_CENTER.x + 2,
        y: 15,
        z: WATERFALL_POOL_CENTER.z,
        width: 16,
        height: 36,
        color: [1.0, 0.95, 0.80],
        opacity: 0.105,
      },
      // Dappled forest glade sunbeams along the mossy cobblestone temple trail
      {
        x: 24,
        y: getPhotorealGroundHeight(24, 52) + 15,
        z: 52,
        width: 11,
        height: 34,
        color: [1.0, 0.94, 0.76],
        opacity: 0.085,
      },
      {
        x: -14,
        y: getPhotorealGroundHeight(-14, 72) + 14,
        z: 72,
        width: 11,
        height: 32,
        color: [1.0, 0.95, 0.78],
        opacity: 0.08,
      },
    ];

    // Batch all crossed sunbeam quads into 1 single draw call with per-beam color & opacity
    const bPos: number[] = [];
    const bNorm: number[] = [];
    const bUv: number[] = [];
    const bCol: number[] = [];
    const bAlpha: number[] = [];
    const bIdx: number[] = [];
    const tiltQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, 0.42, -0.34));
    const vTmp = new THREE.Vector3();
    const nTmp = new THREE.Vector3();
    let vBase = 0;

    for (const beam of beams) {
      const hw = beam.width * 0.5;
      const hh = beam.height * 0.5;
      for (let plane = 0; plane < 2; plane++) {
        const localCorners: ReadonlyArray<[number, number, number, number, number]> =
          plane === 0
            ? [
                [-hw, -hh, 0, 0, 0],
                [hw, -hh, 0, 1, 0],
                [hw, hh, 0, 1, 1],
                [-hw, hh, 0, 0, 1],
              ]
            : [
                [0, -hh, -hw, 0, 0],
                [0, -hh, hw, 1, 0],
                [0, hh, hw, 1, 1],
                [0, hh, -hw, 0, 1],
              ];
        nTmp.set(plane === 0 ? 0 : 1, 0, plane === 0 ? 1 : 0).applyQuaternion(tiltQ).normalize();

        for (const [lx, ly, lz, u, v] of localCorners) {
          vTmp.set(lx, ly, lz).applyQuaternion(tiltQ);
          bPos.push(beam.x + vTmp.x, beam.y + vTmp.y, beam.z + vTmp.z);
          bNorm.push(nTmp.x, nTmp.y, nTmp.z);
          bUv.push(u, v);
          bCol.push(beam.color[0], beam.color[1], beam.color[2]);
          bAlpha.push(beam.opacity);
        }
        bIdx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
        vBase += 4;
      }
    }

    const beamGeo = new THREE.BufferGeometry();
    beamGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3));
    beamGeo.setAttribute('normal', new THREE.Float32BufferAttribute(bNorm, 3));
    beamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2));
    beamGeo.setAttribute('color', new THREE.Float32BufferAttribute(bCol, 3));
    beamGeo.setAttribute('aOpacity', new THREE.Float32BufferAttribute(bAlpha, 1));
    beamGeo.setIndex(bIdx);

    const beamMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexColors: true,
      uniforms: {
        uTime: sharedWindUniform,
      },
      vertexShader: /* glsl */ `
        attribute float aOpacity;
        varying vec2 vUv;
        varying vec3 vWPos;
        varying vec3 vWNorm;
        varying vec3 vBeamCol;
        varying float vBeamOp;
        void main() {
          vUv = uv;
          vBeamCol = color;
          vBeamOp = aOpacity;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          vWNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWPos;
        varying vec3 vWNorm;
        varying vec3 vBeamCol;
        varying float vBeamOp;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWPos);
          // Fade smoothly when looking edge-on so crossed planes never show a hard seam
          float viewFade = pow(abs(dot(normalize(vWNorm), viewDir)), 1.35);
          float xMask = pow(sin(vUv.x * 3.14159), 2.1);
          float yMask = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
          float shimmer = 0.82 + 0.18 * sin(vUv.x * 11.0 + uTime * 0.45 + vWPos.x * 0.05);
          float alpha = viewFade * xMask * yMask * shimmer * vBeamOp;
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(vBeamCol, alpha);
        }
      `,
    });

    // Enchanted forest pollen & Kena-style spirit fireflies concentrated in glades, waterfall & temple
    const count = reducedEffects ? 110 : 260;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3); // x: phase, y: size, z: speed

    for (let i = 0; i < count; i++) {
      const r0 = hash2D(i * 17 + 211, 719);
      const r1 = hash2D(i * 29 - 83, 541);
      const r2 = hash2D(i * 43 + 37, 907);

      let x: number;
      let z: number;
      let isTempleSpirit = false;

      if (i < count * 0.34) {
        // Ancient Temple Sanctuary jade-turquoise spirit fireflies
        const ang = r0 * Math.PI * 2;
        const rad = Math.sqrt(r1) * 32;
        x = TEMPLE_CENTER.x + Math.cos(ang) * rad;
        z = TEMPLE_CENTER.z + Math.sin(ang) * rad;
        isTempleSpirit = true;
      } else if (i < count * 0.56) {
        // Waterfall mist & plunge pool luminous droplets/fireflies
        const ang = r0 * Math.PI * 2;
        const rad = Math.sqrt(r1) * 26;
        x = WATERFALL_POOL_CENTER.x + Math.cos(ang) * rad;
        z = WATERFALL_POOL_CENTER.z + Math.sin(ang) * rad;
      } else {
        // Warm sunlit golden forest pollen across the overlook & enchanted forest valley
        x = (r0 - 0.5) * 230;
        z = -10 + r1 * 185;
      }

      const gy = getPhotorealGroundHeight(x, z);
      const y = Math.max(0.8, gy) + 0.9 + r2 * (isTempleSpirit ? 9.5 : 6.2);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      if (isTempleSpirit) {
        // Soft jade-cyan spirit glow
        colors[i * 3] = 0.42 + r2 * 0.25;
        colors[i * 3 + 1] = 0.96;
        colors[i * 3 + 2] = 0.84 + r0 * 0.14;
      } else {
        // Warm golden sunlit forest pollen
        colors[i * 3] = 1.0;
        colors[i * 3 + 1] = 0.93 + r2 * 0.06;
        colors[i * 3 + 2] = 0.62 + r1 * 0.2;
      }

      seeds[i * 3] = r0 * 6.28318;
      seeds[i * 3 + 1] = isTempleSpirit ? 3.8 + r2 * 3.4 : 2.6 + r2 * 2.5;
      seeds[i * 3 + 2] = 0.45 + r1 * 0.55;
    }

    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    ffGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    ffGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3));

    const ffMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
      uniforms: {
        uTime: sharedWindUniform,
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec3 aSeed;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = color;
          vec3 p = position;
          float t = uTime * aSeed.z + aSeed.x;
          p.x += sin(t * 0.9) * 1.45;
          p.y += sin(t * 1.35 + aSeed.x) * 0.95;
          p.z += cos(t * 0.8 + aSeed.x * 1.3) * 1.45;

          vTwinkle = 0.35 + 0.65 * (sin(t * 2.4) * 0.5 + 0.5);
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          float distFade = 1.0 - smoothstep(95.0, 210.0, -mvPos.z);
          vTwinkle *= distFade;
          gl_PointSize = clamp(aSeed.y * (180.0 / max(-mvPos.z, 1.0)), 1.5, 16.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
          if (d > 1.0) discard;
          float glow = pow(1.0 - d, 2.2);
          gl_FragColor = vec4(vColor * 1.4, glow * vTwinkle * 0.85);
        }
      `,
    });

    return {
      sunbeamGeometry: beamGeo,
      sunbeamMaterial: beamMat,
      fireflyGeometry: ffGeo,
      fireflyMaterial: ffMat,
    };
  }, [reducedEffects]);

  useEffect(() => {
    return () => {
      sunbeamGeometry.dispose();
      sunbeamMaterial.dispose();
      fireflyGeometry.dispose();
      fireflyMaterial.dispose();
    };
  }, [sunbeamGeometry, sunbeamMaterial, fireflyGeometry, fireflyMaterial]);

  return (
    <group name="island-atmosphere-fx">
      {/* Batched single-draw-call volumetric sunlight shafts filtering through canopy & temple */}
      {!reducedEffects && (
        <mesh
          geometry={sunbeamGeometry}
          material={sunbeamMaterial}
          frustumCulled={false}
          renderOrder={4}
        />
      )}

      {/* Drifting golden pollen & ancient temple spirit fireflies */}
      <points
        geometry={fireflyGeometry}
        material={fireflyMaterial}
        frustumCulled={false}
        renderOrder={4}
      />
    </group>
  );
}
