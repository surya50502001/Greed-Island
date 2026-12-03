/**
 * IgrisVortexDebrisVFX.tsx
 *
 * World-Scale Cataclysm VFX System for Igris Wrath:
 *  - Gigantic sky-piercing layered energy pillar (~280m tall): bright central plasma beam,
 *    layered outer energy sheath, 4 towering 3D helical flame ribbons with ink outlines,
 *    3 orbital arcane rune rings, jagged 3D electrical arcs, and a massive high-altitude
 *    atmospheric energy vortex crown.
 *  - Multi-layer world-scale shockwaves: enormous horizontal magical rune rings across the
 *    landscape, ground-level expanding energy/dust waves, and high-altitude atmospheric
 *    cloud-piercing shockwaves.
 *  - Ground cataclysm: expanded glowing magma fissures, collapsed crater slabs (InstancedMesh),
 *    levitating/orbiting rocks around the epicentre (InstancedMesh), and ballistic rock debris
 *    with gravity, bounce, and settling (InstancedMesh).
 *  - Scalable quality via `reducedEffects` for mobile GPUs.
 */

import {
  MutableRefObject,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Vec3 } from '../domain/math/vec3';
import { getGroundHeight } from '../world/terrain';
import {
  IGRIS_ENV_AFTERMATH_HOLD_SEC,
  IGRIS_ENV_AFTERMATH_TOTAL_SEC,
  tickTerrainDamage,
} from '../world/terrainDamage';
import { attachInkOutline, createSketchedCelMaterial } from '../shaders/cleanSketchedNpr';
import {
  sharedIgrisArrowInFlightState,
  sharedIgrisCataclysmUniform,
  sharedIgrisFurnaceUniform,
  sharedIgrisOriginUniform,
} from './atomicEnvState';
import { createDarkScorchCraterTexture } from './proceduralVfxTextures';

const VORTEX_POOL_SIZE = 2;
const SLABS_PER_CRATER = 28;
const DEBRIS_PER_BLAST = 52;
const FLOATING_ROCKS_PER_BLAST = 32;
const ARCS_PER_BLAST = 18;
const RUNE_RING_COUNT = 3;

interface VortexSlot {
  active: boolean;
  life: number;
  maxLife: number;
  beamDuration: number;
  pos: THREE.Vector3;
  charge01: number;
  waveAccum: number;
  sparkAccum: number;
}

interface CraterSlabState {
  active: boolean;
  baseX: number;
  baseZ: number;
  groundY: number;
  angle: number;
  isInner: boolean;
  targetDrop: number;
  targetTilt: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  yawOffset: number;
}

interface DebrisChunkState {
  active: boolean;
  settled: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scale: number;
}

interface FloatingRockState {
  active: boolean;
  angle: number;
  orbitSpeed: number;
  radius: number;
  baseHeight: number;
  bobAmp: number;
  bobPhase: number;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scale: number;
}

interface ElectricalArcState {
  angle: number;
  heightFrac: number;
  radius: number;
  tilt: number;
  spinOffset: number;
  scaleY: number;
  flickerPhase: number;
}

export interface IgrisVortexDebrisProps {
  playerPosRef?: MutableRefObject<THREE.Vector3>;
  getGroundHeightFn?: (x: number, z: number) => number;
  onPulseShockwave?: (pos: Vec3, colorHex: string, maxRadius: number) => void;
  onEmitSpark?: (pos: Vec3, vx: number, vy: number, vz: number, colorHex: string) => void;
  reducedEffects?: boolean;
}

export interface IgrisVortexDebrisHandle {
  spawnDetonation: (pos: Vec3, charge01: number) => void;
}

/**
 * Closed, volumetric, tapered 3D helical flame ribbon prism with outward normals
 * so `attachInkOutline` renders a thin crisp anime contour around all edges.
 */
function createHelicalRibbonGeometry(
  armPhase: number,
  baseRadius: number,
  topRadius: number,
  height: number,
  turns: number,
  bladeHalfWidth: number,
  bladeThickness = 0.22,
  segments = 76
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = armPhase + t * Math.PI * 2 * turns;
    const r = THREE.MathUtils.lerp(baseRadius, topRadius, Math.pow(t, 0.82));
    const y = t * height;

    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const cx = cos * r;
    const cz = sin * r;

    const taper = Math.max(0.03, Math.pow(Math.sin(t * Math.PI), 0.68));
    const hw = bladeHalfWidth * taper;
    const ht = Math.max(0.04, hw * bladeThickness);

    const wx = cos * 0.52;
    const wy = 0.85;
    const wz = sin * 0.52;
    const nx = cos * 0.85;
    const ny = -0.52;
    const nz = sin * 0.85;

    const ringPts: Array<[number, number, number, number]> = [
      [cx + nx * ht, y + ny * ht, cz + nz * ht, 0.5],
      [cx + wx * hw, y + wy * hw, cz + wz * hw, 0.0],
      [cx - nx * ht, y - ny * ht, cz - nz * ht, 0.5],
      [cx - wx * hw, y - wy * hw, cz - wz * hw, 1.0],
      [cx + nx * ht, y + ny * ht, cz + nz * ht, 0.5],
    ];

    for (const [px, py, pz, vCoord] of ringPts) {
      positions.push(px, py, pz);
      uvs.push(t, vCoord);
    }

    if (i < segments) {
      const a = i * 5;
      const b = (i + 1) * 5;
      for (let k = 0; k < 4; k++) {
        indices.push(a + k, a + k + 1, b + k);
        indices.push(a + k + 1, b + k + 1, b + k);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Towering sky-piercing Lathe energy core spire. */
function createInnerCoreSpireGeometry(
  baseRadius = 2.6,
  waistRadius = 1.45,
  topRadius = 5.4,
  height = 280.0,
  radialSegs = 22
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = t * height;
    const r =
      t < 0.12
        ? THREE.MathUtils.lerp(baseRadius, waistRadius, t / 0.12)
        : THREE.MathUtils.lerp(waistRadius, topRadius, Math.pow((t - 0.12) / 0.88, 1.45));
    pts.push(new THREE.Vector2(Math.max(0.15, r), y));
  }
  const geo = new THREE.LatheGeometry(pts, radialSegs);
  geo.computeVertexNormals();
  return geo;
}

/** Jagged 3D electrical lightning bolt prism for instanced arcs. */
function createLightningArcGeometry(): THREE.BufferGeometry {
  const segs = 7;
  const positions: number[] = [];
  const indices: number[] = [];
  const width = 0.24;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = t * 14.0;
    const jagX = i === 0 || i === segs ? 0 : Math.sin(i * 2.7) * 1.45;
    const jagZ = i === 0 || i === segs ? 0 : Math.cos(i * 3.1) * 1.25;
    const w = width * (1.0 - t * 0.45);
    positions.push(jagX - w, y, jagZ);
    positions.push(jagX + w, y, jagZ);
    positions.push(jagX, y, jagZ + w);
    if (i < segs) {
      const a = i * 3;
      const b = (i + 1) * 3;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
      indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
      indices.push(a + 2, a, b + 2, a, b, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Irregular jagged fractured stone plate for collapsed crater rim (no blocky boxes). */
function createCraterSlabGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.85, 1.45, 0.42, 7, 1).toNonIndexed();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx);
    const radialJag = 0.78 + 0.34 * Math.sin(ang * 3.0 + 1.1) + 0.16 * Math.cos(ang * 5.0);
    const topSlope = vy > 0 ? vx * 0.14 : 0;
    pos.setXYZ(i, vx * radialJag * 1.25, vy + topSlope, vz * radialJag * 0.95);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Sharp angular fractured rock shard for ballistic & floating debris InstancedMesh. */
function createDebrisRockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(0.46, 1).toNonIndexed();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ridge = 0.68 + 0.42 * Math.abs(Math.sin(vx * 5.3 + vy * 3.7 - vz * 4.9));
    const taper = vy > 0 ? 0.82 : 1.12;
    pos.setXYZ(i, vx * ridge * 1.15 * taper, vy * ridge * 0.92, vz * ridge * 0.88 * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Controlled outer plasma sheath shader around the central beam (never blows out to white). */
function createPillarSheathMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        float ndotv = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float fresnel = pow(1.0 - ndotv, 1.5);
        float coreGlow = pow(ndotv, 2.4);

        float flow1 = vnoise(vec2(vUv.x * 12.0, vUv.y * 20.0 - uTime * 6.2));
        float flow2 = vnoise(vec2(vUv.x * 24.0 + uTime * 1.4, vUv.y * 38.0 - uTime * 8.6));
        float streak = smoothstep(0.36, 0.85, flow1 * 0.65 + flow2 * 0.35);

        float vFade = smoothstep(0.0, 0.04, vUv.y) * (1.0 - smoothstep(0.80, 1.0, vUv.y));
        vec3 col = mix(vec3(0.68, 0.08, 0.05), vec3(1.05, 0.36, 0.08), streak);
        col = mix(col, vec3(1.18, 0.78, 0.28), coreGlow * 0.45);

        float alpha = (coreGlow * 0.22 + fresnel * 0.34 + streak * 0.24) * vFade * uOpacity;
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.56));
      }
    `,
  });
}

/** Procedural Arcane Rune Ring shader for both orbital rings and ground-level world rings. */
function createArcaneRuneRingMaterial(
  primaryHex: string,
  secondaryHex: string,
  runeDensity = 28.0
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uPrimary: { value: new THREE.Color(primaryHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
      uRuneDensity: { value: runeDensity },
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
      uniform float uOpacity;
      uniform vec3 uPrimary;
      uniform vec3 uSecondary;
      uniform float uRuneDensity;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      void main() {
        vec2 d = vUv - vec2(0.5);
        float r = length(d) * 2.0;
        if (r > 1.0 || r < 0.58) discard;

        float ang = atan(d.y, d.x);
        float ringBand = smoothstep(0.60, 0.65, r) * (1.0 - smoothstep(0.93, 0.99, r));

        // Double concentric crisp border lines (thick enough to read across 400m landscape)
        float outerLine = exp(-pow((r - 0.92) / 0.028, 2.0));
        float innerLine = exp(-pow((r - 0.66) / 0.024, 2.0));

        // Procedural segmented arcane rune glyphs between inner and outer lines
        float cellAng = (ang + 3.14159265) / 6.2831853 * uRuneDensity;
        float cellId = floor(cellAng);
        float cellF = fract(cellAng);
        float rNorm = clamp((r - 0.68) / 0.23, 0.0, 1.0);

        float glyphSeed = hash21(vec2(cellId, floor(rNorm * 3.0)));
        float glyphBar = step(0.24, cellF) * step(cellF, 0.76);
        float glyphStroke = step(0.42, glyphSeed) * step(0.18, rNorm) * step(rNorm, 0.84) * glyphBar;
        float glyphCross = step(0.60, hash21(vec2(cellId + 7.0, 2.0))) * exp(-pow((rNorm - 0.5) / 0.09, 2.0)) * glyphBar;
        float runes = max(glyphStroke * 0.85, glyphCross) * smoothstep(0.66, 0.71, r) * (1.0 - smoothstep(0.89, 0.93, r));

        float shimmer = 0.78 + 0.22 * sin(ang * 8.0 - uTime * 3.5);
        float energy = (outerLine * 1.15 + innerLine * 0.95 + runes * 1.1) * shimmer;

        vec3 col = mix(uPrimary, uSecondary, clamp(outerLine + runes * 0.6, 0.0, 1.0));
        float alpha = clamp(energy * ringBand * uOpacity, 0.0, 0.92);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * 1.15, alpha);
      }
    `,
  });
}

/** High-altitude swirling crimson-purple-gold storm vortex crown at the top of the pillar. */
function createSkyVortexCrownMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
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
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec2 d = vUv - vec2(0.5);
        float r = length(d) * 2.0;
        if (r > 1.0) discard;

        float ang = atan(d.y, d.x);
        float spiralAng = ang + 5.5 / (r + 0.22) - uTime * 1.35;
        float swirl1 = vnoise(vec2(cos(spiralAng) * 3.2 + r * 4.5, sin(spiralAng) * 3.2 - uTime * 0.4));
        float swirl2 = vnoise(vec2(cos(spiralAng * 2.0) * 5.0, sin(spiralAng * 2.0) * 5.0 + r * 7.0));

        float eyeHole = smoothstep(0.06, 0.24, r);
        float outerFade = 1.0 - smoothstep(0.45, 1.0, r);
        float eyeRim = exp(-pow((r - 0.16) / 0.065, 2.0));

        float cloudBand = smoothstep(0.28, 0.82, swirl1 * 0.65 + swirl2 * 0.35);
        vec3 deepPurple = vec3(0.16, 0.04, 0.20);
        vec3 crimson = vec3(0.95, 0.16, 0.10);
        vec3 goldFire = vec3(1.85, 0.85, 0.28);

        vec3 col = mix(deepPurple, crimson, cloudBand);
        col = mix(col, goldFire, clamp(eyeRim * 1.15 + pow(cloudBand, 2.5) * 0.55, 0.0, 1.0));

        float alpha = clamp((cloudBand * 0.78 * eyeHole + eyeRim * 0.92) * outerFade * uOpacity, 0.0, 0.92);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Instanced 3-band anime cel + thin dark ink rim material for slabs & rock debris. */
function createInstancedCelRockMaterial(
  highlightHex: string,
  midtoneHex: string,
  shadowHex: string,
  rimEmberStrength = 0.35
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    toneMapped: false,
    uniforms: {
      uLightDir: { value: new THREE.Vector3(0.55, 0.82, 0.38).normalize() },
      uHighlight: { value: new THREE.Color(highlightHex) },
      uMidtone: { value: new THREE.Color(midtoneHex) },
      uShadow: { value: new THREE.Color(shadowHex) },
      uEmberRim: { value: new THREE.Color('#ff5a1f') },
      uEmberStrength: { value: rimEmberStrength },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif
        vec4 worldPos = modelMatrix * instMat * vec4(position, 1.0);
        mat3 normalMat = mat3(modelMatrix) * mat3(instMat);
        vWorldNormal = normalize(normalMat * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLightDir;
      uniform vec3 uHighlight;
      uniform vec3 uMidtone;
      uniform vec3 uShadow;
      uniform vec3 uEmberRim;
      uniform float uEmberStrength;

      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float lit = dot(N, normalize(uLightDir)) * 0.5 + 0.5;
        float ndotv = abs(dot(N, V));

        vec3 col;
        if (lit > 0.68) {
          col = uHighlight;
        } else if (lit > 0.34) {
          col = uMidtone;
        } else {
          col = uShadow;
        }

        if (ndotv < 0.22) {
          col = vec3(0.06, 0.04, 0.05);
        } else if (N.y < 0.15) {
          col += uEmberRim * uEmberStrength * (0.4 + 0.6 * (1.0 - max(0.0, N.y)));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Instanced luminous electrical arc material. */
function createInstancedArcMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      void main() {
        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instMat * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(2.1, 1.25, 0.55, uOpacity * 0.85);
      }
    `,
  });
}

/** Sunken magma fissure floor disc inside the collapsed crater. */
function createMagmaFissureMaterial(scorchTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uScorchMap: { value: scorchTex },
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
      uniform sampler2D uScorchMap;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec4 tex = texture2D(uScorchMap, vUv);
        vec2 d = vUv - vec2(0.5);
        float r = length(d) * 2.0;
        if (r > 1.0) discard;

        float n1 = vnoise(d * 30.0 + uTime * 0.22);
        float n2 = vnoise(d * 62.0 - uTime * 0.45);
        float radialEdge = 1.0 - smoothstep(0.40, 0.95, r + (n1 - 0.5) * 0.18);
        float magmaCrack = smoothstep(0.75, 0.91, 1.0 - abs(n1 - n2) * 3.6) * radialEdge;
        float corePool = exp(-r * r * 5.0);

        vec3 ash = vec3(0.07, 0.03, 0.04);
        vec3 crimson = vec3(1.25, 0.20, 0.04);
        vec3 gold = vec3(2.05, 1.15, 0.28);

        vec3 col = mix(ash, crimson, clamp(magmaCrack * 1.25 + corePool * 0.72, 0.0, 1.0));
        col = mix(col, gold, clamp(pow(magmaCrack, 1.75) + corePool * 0.58, 0.0, 1.0));

        float alpha = clamp((radialEdge * 0.75 + tex.a * 0.28 + magmaCrack * 0.48) * (1.0 - smoothstep(0.80, 1.0, r)) * uOpacity, 0.0, 0.94);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * GPU-driven world-space volcanic ashfall & glowing floating cinder storm (`THREE.Points`).
 * Wraps seamlessly inside a 136m × 38m × 136m volume around the camera/player with zero per-frame CPU loops.
 */
function createWorldAshCinderAssets(count: number): {
  ashGeo: THREE.BufferGeometry;
  ashMat: THREE.ShaderMaterial;
} {
  const seedsPos = new Float32Array(count * 3);
  const seedsMeta = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Deterministic golden-ratio quasi-random distribution
    const r1 = (i * 0.6180339887) % 1;
    const r2 = (i * 0.3819660113 + 0.17) % 1;
    const r3 = (i * 0.7548776662 + 0.43) % 1;
    seedsPos[i * 3] = (r1 - 0.5) * 136.0;
    seedsPos[i * 3 + 1] = r2 * 38.0;
    seedsPos[i * 3 + 2] = (r3 - 0.5) * 136.0;

    const isEmber = i % 3 !== 0 ? 1.0 : 0.0; // 2/3 glowing cinders, 1/3 dark volcanic ash flakes
    const sizeSeed = 0.65 + ((i * 0.29) % 0.85);
    const phase = (i * 1.37) % (Math.PI * 2);
    seedsMeta[i * 3] = isEmber;
    seedsMeta[i * 3 + 1] = sizeSeed;
    seedsMeta[i * 3 + 2] = phase;
  }

  const ashGeo = new THREE.BufferGeometry();
  ashGeo.setAttribute('position', new THREE.BufferAttribute(seedsPos, 3));
  ashGeo.setAttribute('aMeta', new THREE.BufferAttribute(seedsMeta, 3));

  const ashMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uIntensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aMeta;
      uniform float uTime;
      uniform vec3 uCenter;
      uniform float uIntensity;
      varying float vIsEmber;
      varying float vPhase;
      varying float vAlpha;

      void main() {
        vIsEmber = aMeta.x;
        vPhase = aMeta.z;
        float speed = 0.75 + aMeta.y * 0.55;

        // Embers drift upward on thermal gale; dark ash flakes drift across & gently settle
        float vy = mix(-1.45, 2.35, vIsEmber) * speed;
        vec3 windDrift = vec3(
          uTime * 4.8 * speed + sin(uTime * 1.4 + vPhase) * 2.2,
          uTime * vy + cos(uTime * 1.1 + vPhase) * 0.9,
          -uTime * 2.6 * speed + cos(uTime * 1.3 + vPhase * 1.3) * 2.0
        );

        vec3 span = vec3(136.0, 38.0, 136.0);
        vec3 halfSpan = vec3(68.0, 6.0, 68.0);
        vec3 rel = mod(position + windDrift - uCenter + halfSpan, span) - halfSpan;
        vec3 worldP = uCenter + rel;

        vec4 mvPosition = viewMatrix * vec4(worldP, 1.0);
        float dist = length(mvPosition.xyz);
        float edgeFade = 1.0 - smoothstep(46.0, 68.0, max(abs(rel.x), abs(rel.z)));
        vAlpha = edgeFade * uIntensity;

        float basePtSize = mix(18.0, 13.5, vIsEmber) * aMeta.y;
        gl_PointSize = clamp(basePtSize * (18.0 / max(dist, 2.5)), 1.5, 16.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vIsEmber;
      varying float vPhase;
      varying float vAlpha;

      void main() {
        vec2 d = gl_PointCoord - vec2(0.5);
        float r = length(d) * 2.0;
        if (r > 1.0 || vAlpha < 0.01) discard;

        float soft = pow(1.0 - r, 1.8);
        float flicker = 0.68 + 0.32 * sin(uTime * 7.5 + vPhase * 3.1);

        vec3 ashCol = vec3(0.11, 0.055, 0.065);
        vec3 cinderOuter = vec3(1.45, 0.32, 0.07);
        vec3 cinderCore = vec3(2.35, 1.15, 0.32);
        vec3 emberCol = mix(cinderOuter, cinderCore, clamp((1.0 - r) * 1.2, 0.0, 1.0)) * flicker;

        vec3 col = mix(ashCol, emberCol, vIsEmber);
        float alpha = soft * vAlpha * mix(0.55, 0.92, vIsEmber);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  });

  return { ashGeo, ashMat };
}

export const IgrisVortexDebrisVFX = forwardRef<IgrisVortexDebrisHandle, IgrisVortexDebrisProps>(
  (
    {
      playerPosRef,
      getGroundHeightFn = getGroundHeight,
      onPulseShockwave,
      onEmitSpark,
      reducedEffects = false,
    },
    ref
  ) => {
    const groundFnRef = useRef(getGroundHeightFn);
    groundFnRef.current = getGroundHeightFn;
    const onShockRef = useRef(onPulseShockwave);
    onShockRef.current = onPulseShockwave;
    const onSparkRef = useRef(onEmitSpark);
    onSparkRef.current = onEmitSpark;
    const reducedRef = useRef(reducedEffects);
    reducedRef.current = reducedEffects;

    const slotsRef = useRef<VortexSlot[]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: IGRIS_ENV_AFTERMATH_TOTAL_SEC,
        beamDuration: 12.5,
        pos: new THREE.Vector3(),
        charge01: 1,
        waveAccum: 0,
        sparkAccum: 0,
      }))
    );

    const slabsRef = useRef<CraterSlabState[][]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () =>
        Array.from({ length: SLABS_PER_CRATER }, () => ({
          active: false,
          baseX: 0,
          baseZ: 0,
          groundY: 0,
          angle: 0,
          isInner: true,
          targetDrop: 0.6,
          targetTilt: 0.4,
          scaleX: 1,
          scaleY: 1,
          scaleZ: 1,
          yawOffset: 0,
        }))
      )
    );

    const debrisRef = useRef<DebrisChunkState[][]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () =>
        Array.from({ length: DEBRIS_PER_BLAST }, () => ({
          active: false,
          settled: false,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          rot: new THREE.Euler(),
          spin: new THREE.Vector3(),
          scale: 1,
        }))
      )
    );

    const floatingRocksRef = useRef<FloatingRockState[][]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () =>
        Array.from({ length: FLOATING_ROCKS_PER_BLAST }, () => ({
          active: false,
          angle: 0,
          orbitSpeed: 0.5,
          radius: 12,
          baseHeight: 6,
          bobAmp: 1.5,
          bobPhase: 0,
          rot: new THREE.Euler(),
          spin: new THREE.Vector3(),
          scale: 1,
        }))
      )
    );

    const arcStates = useMemo<ElectricalArcState[]>(
      () =>
        Array.from({ length: ARCS_PER_BLAST }, (_, idx) => ({
          angle: (idx / ARCS_PER_BLAST) * Math.PI * 2,
          heightFrac: 0.04 + ((idx * 0.37) % 0.78),
          radius: 5.5 + (idx % 5) * 3.8,
          tilt: ((idx % 3) - 1) * 0.32,
          spinOffset: idx * 1.1,
          scaleY: 0.7 + (idx % 4) * 0.35,
          flickerPhase: idx * 2.3,
        })),
      []
    );

    const vortexGroupRefs = useRef<Array<THREE.Group | null>>([]);
    const ribbonMeshRefs = useRef<Array<Array<THREE.Mesh | null>>>(
      Array.from({ length: VORTEX_POOL_SIZE }, () => [null, null, null, null])
    );
    const coreMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const sheathMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const orbitalRingRefs = useRef<Array<Array<THREE.Mesh | null>>>(
      Array.from({ length: VORTEX_POOL_SIZE }, () => [null, null, null])
    );
    const worldRing1Refs = useRef<Array<THREE.Mesh | null>>([]);
    const worldRing2Refs = useRef<Array<THREE.Mesh | null>>([]);
    const skyShockRingRefs = useRef<Array<THREE.Mesh | null>>([]);
    const skyVortexCrownRefs = useRef<Array<THREE.Mesh | null>>([]);
    const fissureMeshRefs = useRef<Array<THREE.Mesh | null>>([]);

    const slabInstancedRef = useRef<THREE.InstancedMesh | null>(null);
    const debrisInstancedRef = useRef<THREE.InstancedMesh | null>(null);
    const floatingInstancedRef = useRef<THREE.InstancedMesh | null>(null);
    const arcInstancedRef = useRef<THREE.InstancedMesh | null>(null);
    const ashPointsRef = useRef<THREE.Points | null>(null);

    const _dummy = useMemo(() => new THREE.Object3D(), []);

    const {
      ribbonGeos,
      ribbonMaterials,
      coreGeo,
      coreMaterials,
      sheathGeo,
      sheathMaterials,
      orbitalRingGeo,
      orbitalRingMaterials,
      worldRingGeo,
      worldRingMaterials1,
      worldRingMaterials2,
      skyShockMaterials,
      skyVortexGeo,
      skyVortexMaterials,
      scorchTex,
      fissureGeo,
      fissureMaterials,
      slabGeo,
      slabMat,
      debrisGeo,
      debrisMat,
      arcGeo,
      arcMat,
      ashGeo,
      ashMat,
    } = useMemo(() => {
      const segs = reducedEffects ? 48 : 76;
      const rGeos = [
        createHelicalRibbonGeometry(0, 5.2, 24.0, 230, 2.5, 2.4, 0.22, segs),
        createHelicalRibbonGeometry(Math.PI * 0.5, 7.0, 29.5, 245, 2.8, 2.2, 0.20, segs),
        createHelicalRibbonGeometry(Math.PI, 4.4, 21.0, 210, 3.1, 2.0, 0.20, segs),
        createHelicalRibbonGeometry(Math.PI * 1.5, 8.2, 33.0, 195, 2.2, 2.1, 0.20, segs),
      ];

      const rMats = Array.from({ length: VORTEX_POOL_SIZE }, () => [
        createSketchedCelMaterial({
          highlightColor: '#ffe082',
          midtoneColor: '#ff3b1f',
          shadowColor: '#991b1b',
          inkHatchColor: '#7f1d1d',
          shadowThreshold: 0.18,
          hatchScale: 0.36,
          hatchThickness: 0.12,
          useNoiseCutout: true,
          taperRibbonV: true,
          cutoutThreshold: 0.34,
          noiseScale: [11, 2.2],
          scrollSpeed: [-2.8, 0.25],
          coreBias: 0.16,
          emissiveBoost: 1.05,
          side: THREE.FrontSide,
        }),
        createSketchedCelMaterial({
          highlightColor: '#ffd54f',
          midtoneColor: '#ef4444',
          shadowColor: '#7f1d1d',
          inkHatchColor: '#5c0f0f',
          shadowThreshold: 0.18,
          hatchScale: 0.36,
          hatchThickness: 0.12,
          useNoiseCutout: true,
          taperRibbonV: true,
          cutoutThreshold: 0.35,
          noiseScale: [10, 2.2],
          scrollSpeed: [-3.2, -0.25],
          coreBias: 0.15,
          emissiveBoost: 1.02,
          side: THREE.FrontSide,
        }),
        createSketchedCelMaterial({
          highlightColor: '#ffe082',
          midtoneColor: '#f97316',
          shadowColor: '#991b1b',
          inkHatchColor: '#7f1d1d',
          shadowThreshold: 0.18,
          hatchScale: 0.36,
          hatchThickness: 0.12,
          useNoiseCutout: true,
          taperRibbonV: true,
          cutoutThreshold: 0.36,
          noiseScale: [12, 2.3],
          scrollSpeed: [-3.6, 0.35],
          coreBias: 0.14,
          emissiveBoost: 1.02,
          side: THREE.FrontSide,
        }),
        createSketchedCelMaterial({
          highlightColor: '#fcd34d',
          midtoneColor: '#dc2626',
          shadowColor: '#7f1d1d',
          inkHatchColor: '#5c0f0f',
          shadowThreshold: 0.18,
          hatchScale: 0.36,
          hatchThickness: 0.12,
          useNoiseCutout: true,
          taperRibbonV: true,
          cutoutThreshold: 0.37,
          noiseScale: [10, 2.1],
          scrollSpeed: [-2.5, -0.35],
          coreBias: 0.14,
          emissiveBoost: 1.00,
          side: THREE.FrontSide,
        }),
      ]);

      // Towering sky-piercing central gold-orange -> crimson energy core column (~280m, crisp structure without whiteout)
      const cGeo = createInnerCoreSpireGeometry(2.4, 1.35, 5.0, 280.0, reducedEffects ? 14 : 22);
      const cMats = Array.from({ length: VORTEX_POOL_SIZE }, () =>
        createSketchedCelMaterial({
          highlightColor: '#fff1b8',
          midtoneColor: '#ff7a18',
          shadowColor: '#b91c1c',
          inkHatchColor: '#7f1d1d',
          shadowThreshold: 0.22,
          hatchThickness: 0.10,
          useNoiseCutout: true,
          taperRibbonV: false,
          cutoutThreshold: 0.28,
          noiseScale: [14, 1.5],
          scrollSpeed: [0, -6.4],
          coreBias: 0.14,
          emissiveBoost: 1.02,
          side: THREE.FrontSide,
        })
      );

      // Volumetric outer plasma sheath (~280m)
      const shGeo = createInnerCoreSpireGeometry(4.8, 3.1, 11.5, 280.0, reducedEffects ? 14 : 20);
      const shMats = Array.from({ length: VORTEX_POOL_SIZE }, () => createPillarSheathMaterial());

      // Orbital arcane rune rings around pillar + massive landscape rune rings
      const orbGeo = new THREE.PlaneGeometry(2, 2);
      const orbMats = Array.from({ length: VORTEX_POOL_SIZE }, () => [
        createArcaneRuneRingMaterial('#ff4500', '#fef08a', 26),
        createArcaneRuneRingMaterial('#f97316', '#fde047', 34),
        createArcaneRuneRingMaterial('#dc2626', '#fbbf24', 42),
      ]);

      const wRingGeo = new THREE.PlaneGeometry(2, 2);
      const wMats1 = Array.from({ length: VORTEX_POOL_SIZE }, () =>
        createArcaneRuneRingMaterial('#ff3b1f', '#fef08a', 52)
      );
      const wMats2 = Array.from({ length: VORTEX_POOL_SIZE }, () =>
        createArcaneRuneRingMaterial('#ea580c', '#fde047', 40)
      );
      const skyShockMats = Array.from({ length: VORTEX_POOL_SIZE }, () =>
        createArcaneRuneRingMaterial('#c026d3', '#fb923c', 36)
      );

      // High-altitude atmospheric vortex crown
      const svGeo = new THREE.PlaneGeometry(2, 2);
      const svMats = Array.from({ length: VORTEX_POOL_SIZE }, () => createSkyVortexCrownMaterial());

      const sTex = createDarkScorchCraterTexture(reducedEffects ? 512 : 1024);
      const fGeo = new THREE.CircleGeometry(1, reducedEffects ? 32 : 48);
      const fMats = Array.from({ length: VORTEX_POOL_SIZE }, () =>
        createMagmaFissureMaterial(sTex)
      );

      const slGeo = createCraterSlabGeometry();
      const slMat = createInstancedCelRockMaterial('#64748b', '#334155', '#1e293b', 0.45);
      const dbGeo = createDebrisRockGeometry();
      const dbMat = createInstancedCelRockMaterial('#94a3b8', '#475569', '#1e293b', 0.34);
      const aGeo = createLightningArcGeometry();
      const aMat = createInstancedArcMaterial();
      const { ashGeo: wAshGeo, ashMat: wAshMat } = createWorldAshCinderAssets(
        reducedEffects ? 180 : 420
      );

      return {
        ribbonGeos: rGeos,
        ribbonMaterials: rMats,
        coreGeo: cGeo,
        coreMaterials: cMats,
        sheathGeo: shGeo,
        sheathMaterials: shMats,
        orbitalRingGeo: orbGeo,
        orbitalRingMaterials: orbMats,
        worldRingGeo: wRingGeo,
        worldRingMaterials1: wMats1,
        worldRingMaterials2: wMats2,
        skyShockMaterials: skyShockMats,
        skyVortexGeo: svGeo,
        skyVortexMaterials: svMats,
        scorchTex: sTex,
        fissureGeo: fGeo,
        fissureMaterials: fMats,
        slabGeo: slGeo,
        slabMat: slMat,
        debrisGeo: dbGeo,
        debrisMat: dbMat,
        arcGeo: aGeo,
        arcMat: aMat,
        ashGeo: wAshGeo,
        ashMat: wAshMat,
      };
    }, [reducedEffects]);

    // Attach crisp thin ink contours onto all 4 helical ribbons & core spire and clean up on unmount
    useEffect(() => {
      const outlineMats: THREE.Material[] = [];
      for (const slotArms of ribbonMeshRefs.current) {
        for (const m of slotArms) {
          if (m) {
            const om = attachInkOutline(m, 0.018, '#1c0707');
            if (om.material instanceof THREE.Material) outlineMats.push(om.material);
          }
        }
      }
      for (const cm of coreMeshRefs.current) {
        if (cm) {
          const om = attachInkOutline(cm, 0.015, '#2e0707');
          if (om.material instanceof THREE.Material) outlineMats.push(om.material);
        }
      }

      return () => {
        for (const om of outlineMats) om.dispose();
        for (const g of ribbonGeos) g.dispose();
        for (const sMats of ribbonMaterials) {
          for (const m of sMats) m.dispose();
        }
        coreGeo.dispose();
        for (const m of coreMaterials) m.dispose();
        sheathGeo.dispose();
        for (const m of sheathMaterials) m.dispose();
        orbitalRingGeo.dispose();
        for (const oMats of orbitalRingMaterials) {
          for (const m of oMats) m.dispose();
        }
        worldRingGeo.dispose();
        for (const m of worldRingMaterials1) m.dispose();
        for (const m of worldRingMaterials2) m.dispose();
        for (const m of skyShockMaterials) m.dispose();
        skyVortexGeo.dispose();
        for (const m of skyVortexMaterials) m.dispose();
        scorchTex.dispose();
        fissureGeo.dispose();
        for (const m of fissureMaterials) m.dispose();
        slabGeo.dispose();
        slabMat.dispose();
        debrisGeo.dispose();
        debrisMat.dispose();
        arcGeo.dispose();
        arcMat.dispose();
        ashGeo.dispose();
        ashMat.dispose();
      };
    }, [
      ribbonGeos,
      ribbonMaterials,
      coreGeo,
      coreMaterials,
      sheathGeo,
      sheathMaterials,
      orbitalRingGeo,
      orbitalRingMaterials,
      worldRingGeo,
      worldRingMaterials1,
      worldRingMaterials2,
      skyShockMaterials,
      skyVortexGeo,
      skyVortexMaterials,
      scorchTex,
      fissureGeo,
      fissureMaterials,
      slabGeo,
      slabMat,
      debrisGeo,
      debrisMat,
      arcGeo,
      arcMat,
      ashGeo,
      ashMat,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        spawnDetonation(pos, charge01) {
          const c = Math.max(0, Math.min(1, charge01));
          const getY = groundFnRef.current;
          const blastY = getY(pos.x, pos.z);
          const isReduced = reducedRef.current;

          let slotIdx = slotsRef.current.findIndex((s) => !s.active);
          if (slotIdx < 0) slotIdx = 0;

          const slot = slotsRef.current[slotIdx];
          slot.active = true;
          slot.maxLife = IGRIS_ENV_AFTERMATH_TOTAL_SEC;
          slot.beamDuration = 11.5 + c * 2.5;
          slot.life = slot.maxLife;
          slot.pos.set(pos.x, blastY, pos.z);
          slot.charge01 = c;
          slot.waveAccum = 0;
          slot.sparkAccum = 0;

          // Seed fractured ground collapse slabs right along the carved 3D crater wall & uplifted rim
          const craterR = 21.0 + c * 13.0;
          const slabPool = slabsRef.current[slotIdx];
          const slabCount = isReduced ? 16 : SLABS_PER_CRATER;
          for (let s = 0; s < SLABS_PER_CRATER; s++) {
            const st = slabPool[s];
            if (s >= slabCount) {
              st.active = false;
              continue;
            }
            const half = Math.floor(slabCount / 2);
            const isInner = s < half;
            const ringIdx = isInner ? s : s - half;
            const ang =
              (ringIdx / Math.max(1, half)) * Math.PI * 2 +
              (isInner ? 0.14 : 0.29) +
              (Math.random() - 0.5) * 0.16;
            const rad = isInner
              ? craterR * (0.64 + Math.random() * 0.22)
              : craterR * (0.98 + Math.random() * 0.26);
            const sx = pos.x + Math.cos(ang) * rad;
            const sz = pos.z + Math.sin(ang) * rad;
            st.active = true;
            st.baseX = sx;
            st.baseZ = sz;
            st.groundY = getY(sx, sz);
            st.angle = ang;
            st.isInner = isInner;
            st.targetDrop = isInner ? 0.45 + Math.random() * 0.5 : -(0.25 + Math.random() * 0.35);
            st.targetTilt = isInner ? -(0.38 + Math.random() * 0.24) : 0.28 + Math.random() * 0.24;
            st.scaleX = (isInner ? 1.55 : 2.1) + Math.random() * 0.75;
            st.scaleY = 1.15 + Math.random() * 0.75;
            st.scaleZ = 1.35 + Math.random() * 0.75;
            st.yawOffset = (Math.random() - 0.5) * 0.4;
          }

          // Spawn ballistic faceted rock debris chunks erupting outward
          const debrisPool = debrisRef.current[slotIdx];
          const debrisCount = isReduced ? 24 : DEBRIS_PER_BLAST;
          for (let d = 0; d < DEBRIS_PER_BLAST; d++) {
            const ch = debrisPool[d];
            if (d >= debrisCount) {
              ch.active = false;
              continue;
            }
            const ang = (d / debrisCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const startR = 1.5 + Math.random() * 8.5;
            const dx = pos.x + Math.cos(ang) * startR;
            const dz = pos.z + Math.sin(ang) * startR;
            const upSpeed = (16.0 + Math.random() * 22.0) * (0.75 + c * 0.45);
            const outSpeed = (8.0 + Math.random() * 20.0) * (0.75 + c * 0.45);
            ch.active = true;
            ch.settled = false;
            ch.pos.set(dx, getY(dx, dz) + 0.35 + Math.random() * 1.4, dz);
            ch.vel.set(Math.cos(ang) * outSpeed, upSpeed, Math.sin(ang) * outSpeed);
            ch.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
            ch.spin.set(
              (Math.random() - 0.5) * 14,
              (Math.random() - 0.5) * 14,
              (Math.random() - 0.5) * 14
            );
            ch.scale = 0.75 + Math.random() * 1.45;
          }

          // Spawn levitating/orbiting boulders suspended around the epicentre
          const floatPool = floatingRocksRef.current[slotIdx];
          const floatCount = isReduced ? 14 : FLOATING_ROCKS_PER_BLAST;
          for (let f = 0; f < FLOATING_ROCKS_PER_BLAST; f++) {
            const fr = floatPool[f];
            if (f >= floatCount) {
              fr.active = false;
              continue;
            }
            fr.active = true;
            fr.angle = (f / floatCount) * Math.PI * 2 + Math.random() * 0.3;
            fr.orbitSpeed = (0.35 + Math.random() * 0.55) * (f % 2 === 0 ? 1 : -1);
            fr.radius = 9.0 + Math.random() * 34.0;
            fr.baseHeight = 3.5 + Math.random() * 28.0;
            fr.bobAmp = 0.8 + Math.random() * 1.8;
            fr.bobPhase = Math.random() * Math.PI * 2;
            fr.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
            fr.spin.set(
              (Math.random() - 0.5) * 1.8,
              (Math.random() - 0.5) * 1.8,
              (Math.random() - 0.5) * 1.8
            );
            fr.scale = 0.85 + Math.random() * 1.9;
          }
        },
      }),
      []
    );

    useFrame(({ clock, camera }, delta) => {
      const dt = Math.min(delta, 0.05);
      const tNow = clock.getElapsedTime();
      const getY = groundFnRef.current;
      const isReduced = reducedRef.current;

      // Advance real physical crater thermal cooling & 76s (> 1 min) environmental storm state
      const aftermath = tickTerrainDamage(dt);

      let maxBeamInferno = 0;
      let maxFlash = 0;
      let maxWaveRad = -1;
      let maxProgress = 0;
      let maxStorm = aftermath.aftermathEnvIntensity;
      let maxCamPullback = 0;
      let maxImpactShake = 0;
      let slabWriteIdx = 0;
      let debrisWriteIdx = 0;
      let floatWriteIdx = 0;
      let arcWriteIdx = 0;

      const slabMesh = slabInstancedRef.current;
      const debrisMesh = debrisInstancedRef.current;
      const floatMesh = floatingInstancedRef.current;
      const arcMesh = arcInstancedRef.current;

      for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
        const slot = slotsRef.current[i];
        const grp = vortexGroupRefs.current[i];
        const fissureMesh = fissureMeshRefs.current[i];
        const wRing1 = worldRing1Refs.current[i];
        const wRing2 = worldRing2Refs.current[i];
        const skyShock = skyShockRingRefs.current[i];
        const skyVortex = skyVortexCrownRefs.current[i];

        if (!slot.active) {
          if (grp) grp.visible = false;
          if (fissureMesh) fissureMesh.visible = false;
          if (wRing1) wRing1.visible = false;
          if (wRing2) wRing2.visible = false;
          if (skyShock) skyShock.visible = false;
          if (skyVortex) skyVortex.visible = false;
          continue;
        }

        slot.life -= dt;
        if (slot.life <= 0) {
          slot.active = false;
          if (grp) grp.visible = false;
          if (fissureMesh) fissureMesh.visible = false;
          if (wRing1) wRing1.visible = false;
          if (wRing2) wRing2.visible = false;
          if (skyShock) skyShock.visible = false;
          if (skyVortex) skyVortex.visible = false;
          for (const st of slabsRef.current[i]) st.active = false;
          for (const ch of debrisRef.current[i]) ch.active = false;
          for (const fr of floatingRocksRef.current[i]) fr.active = false;
          continue;
        }

        const elapsed = slot.maxLife - slot.life;
        const beamActive = elapsed < slot.beamDuration;
        const bp = beamActive ? elapsed / slot.beamDuration : 1.0;
        const rise = Math.min(1, bp * 8.0);
        const beamFade =
          !beamActive
            ? 0
            : bp < 0.72
              ? 1.0
              : Math.pow(Math.max(0, 1 - (bp - 0.72) / 0.28), 1.4);

        // Sustained >= 1 minute (76s) environmental cataclysm fade:
        // holds full strength for 62s, then clears smoothly over 62s -> 76s
        const envFade =
          elapsed <= IGRIS_ENV_AFTERMATH_HOLD_SEC
            ? 1.0
            : Math.max(
                0,
                1 -
                  THREE.MathUtils.smoothstep(
                    elapsed,
                    IGRIS_ENV_AFTERMATH_HOLD_SEC,
                    IGRIS_ENV_AFTERMATH_TOTAL_SEC
                  )
              );

        // Pillar + Ribbons + Sheath + Orbital Rune Rings (erupts for ~12.5s then clears so environment takes center stage!)
        if (grp) {
          if (beamActive && beamFade > 0.005) {
            grp.visible = true;
            grp.position.copy(slot.pos);
            const radScale = (0.95 + slot.charge01 * 0.35) * (0.4 + rise * 0.6);
            const heightScale = (0.92 + slot.charge01 * 0.25) * (0.18 + rise * 0.82);
            grp.scale.set(radScale, heightScale, radScale);

            const arms = ribbonMeshRefs.current[i];
            const armMats = ribbonMaterials[i];
            for (let a = 0; a < 4; a++) {
              const am = arms[a];
              const amt = armMats[a];
              if (am) am.rotation.y += dt * (2.6 + a * 0.55);
              if (amt) {
                amt.uniforms.uTime.value = tNow;
                amt.uniforms.uProgress.value = bp;
                amt.uniforms.uOpacity.value = Math.min(1, bp * 12) * beamFade;
              }
            }

            const coreMesh = coreMeshRefs.current[i];
            const coreMat = coreMaterials[i];
            if (coreMesh) coreMesh.rotation.y -= dt * 5.2;
            if (coreMat) {
              coreMat.uniforms.uTime.value = tNow;
              coreMat.uniforms.uProgress.value = bp;
              coreMat.uniforms.uOpacity.value = Math.min(1, bp * 14) * beamFade;
            }

            const shMesh = sheathMeshRefs.current[i];
            const shMat = sheathMaterials[i];
            if (shMesh) shMesh.rotation.y += dt * 3.1;
            if (shMat) {
              shMat.uniforms.uTime.value = tNow;
              shMat.uniforms.uOpacity.value = Math.min(1, bp * 12) * beamFade;
            }

            const orbRings = orbitalRingRefs.current[i];
            const orbMats = orbitalRingMaterials[i];
            const orbHeights = [22, 68, 128];
            const orbRadii = [18, 28, 38];
            const orbTilts = [0.18, -0.22, 0.14];
            for (let r = 0; r < RUNE_RING_COUNT; r++) {
              const om = orbRings[r];
              const omt = orbMats[r];
              if (om) {
                om.position.set(0, orbHeights[r], 0);
                om.rotation.set(-Math.PI / 2 + orbTilts[r], 0, tNow * (r % 2 === 0 ? 1.2 : -0.95));
                om.scale.setScalar(orbRadii[r] * (0.45 + rise * 0.55));
              }
              if (omt) {
                omt.uniforms.uTime.value = tNow;
                omt.uniforms.uOpacity.value = Math.min(1, bp * 10) * beamFade * 0.88;
              }
            }
          } else {
            grp.visible = false;
          }
        }

        // World-Scale Expanding Horizontal Magical Rune Rings during eruption phase
        if (wRing1) {
          if (beamActive && beamFade > 0.005) {
            wRing1.visible = true;
            wRing1.position.set(slot.pos.x, slot.pos.y + 4.8, slot.pos.z);
            const expand1 = 36 + Math.pow(Math.min(1, bp * 1.4), 0.68) * (310 + slot.charge01 * 90);
            wRing1.scale.setScalar(expand1);
            wRing1.rotation.z = tNow * 0.24;
            worldRingMaterials1[i].uniforms.uTime.value = tNow;
            worldRingMaterials1[i].uniforms.uOpacity.value = Math.min(1, bp * 10) * beamFade * 0.88;
          } else {
            wRing1.visible = false;
          }
        }
        if (wRing2) {
          if (beamActive && beamFade > 0.005) {
            wRing2.visible = true;
            wRing2.position.set(slot.pos.x, slot.pos.y + 6.8, slot.pos.z);
            const expand2 = 22 + Math.pow(Math.min(1, bp * 1.7), 0.72) * (190 + slot.charge01 * 60);
            wRing2.scale.setScalar(expand2);
            wRing2.rotation.z = -tNow * 0.38;
            worldRingMaterials2[i].uniforms.uTime.value = tNow;
            worldRingMaterials2[i].uniforms.uOpacity.value = Math.min(1, bp * 12) * beamFade * 0.82;
          } else {
            wRing2.visible = false;
          }
        }

        // High-Altitude Atmospheric Shockwave Ring visible against storm clouds
        if (skyShock) {
          const skyWaveT = Math.min(1, bp * 1.5);
          if (beamActive && skyWaveT < 0.98) {
            skyShock.visible = true;
            skyShock.position.set(slot.pos.x, slot.pos.y + 78, slot.pos.z);
            skyShock.scale.setScalar(42 + Math.pow(skyWaveT, 0.68) * 360);
            skyShock.rotation.z = tNow * 0.18;
            skyShockMaterials[i].uniforms.uTime.value = tNow;
            skyShockMaterials[i].uniforms.uOpacity.value =
              Math.sin(Math.min(1, skyWaveT) * Math.PI) * 0.78 * beamFade;
          } else {
            skyShock.visible = false;
          }
        }

        // Massive High-Altitude Storm Vortex Crown — lingers in the crimson sky for the full 76s (> 1 min) aftermath!
        if (skyVortex) {
          skyVortex.visible = envFade > 0.01;
          skyVortex.position.set(slot.pos.x, slot.pos.y + 132, slot.pos.z);
          const crownScale =
            (235 + slot.charge01 * 85) * (0.45 + Math.min(1, elapsed * 0.35) * 0.55);
          skyVortex.scale.setScalar(crownScale);
          skyVortexMaterials[i].uniforms.uTime.value = tNow;
          const crownStrength = beamActive ? 0.95 : 0.76;
          skyVortexMaterials[i].uniforms.uOpacity.value =
            Math.min(1, elapsed * 1.6) * crownStrength * envFade;
        }

        // Sunken Caldera Molten Lava Pool seated at the bottom of the carved 3D crater (persists full 76s!)
        if (fissureMesh) {
          fissureMesh.visible = envFade > 0.01;
          fissureMesh.position.set(slot.pos.x, slot.pos.y + 0.12, slot.pos.z);
          const poolRad =
            (9.5 + slot.charge01 * 5.5) * (0.45 + Math.min(1, elapsed * 3.0) * 0.55);
          fissureMesh.scale.setScalar(poolRad);
          const fm = fissureMaterials[i];
          fm.uniforms.uTime.value = tNow;
          fm.uniforms.uOpacity.value = Math.min(1, elapsed * 4.5) * envFade;
        }

        // Fractured crater rim slabs (remain buckled around the 3D crater for >= 66s)
        const collapseT = Math.min(1, elapsed * 4.5);
        const slabSettleScale =
          elapsed < 66.0
            ? 1.0
            : Math.max(0.001, 1 - (elapsed - 66.0) / (IGRIS_ENV_AFTERMATH_TOTAL_SEC - 66.0));
        for (const st of slabsRef.current[i]) {
          if (!st.active || !slabMesh) continue;
          _dummy.position.set(
            st.baseX,
            st.groundY - st.targetDrop * collapseT * slabSettleScale + 0.12 * slabSettleScale,
            st.baseZ
          );
          _dummy.rotation.set(0, -st.angle + st.yawOffset, 0, 'YXZ');
          _dummy.rotateZ(st.targetTilt * collapseT);
          _dummy.scale.set(
            st.scaleX * slabSettleScale,
            st.scaleY * slabSettleScale,
            st.scaleZ * slabSettleScale
          );
          _dummy.updateMatrix();
          slabMesh.setMatrixAt(slabWriteIdx++, _dummy.matrix);
        }

        // Ballistic physics rock debris (bounces on real carved crater & remains scattered for >= 68s)
        const debrisShrink =
          elapsed < 68.0
            ? 1.0
            : Math.max(0.001, 1 - (elapsed - 68.0) / (IGRIS_ENV_AFTERMATH_TOTAL_SEC - 68.0));
        for (const ch of debrisRef.current[i]) {
          if (!ch.active || !debrisMesh) continue;
          if (!ch.settled) {
            ch.vel.y -= 25.0 * dt;
            ch.pos.addScaledVector(ch.vel, dt);
            ch.rot.x += ch.spin.x * dt;
            ch.rot.y += ch.spin.y * dt;
            ch.rot.z += ch.spin.z * dt;

            const groundSurface = getY(ch.pos.x, ch.pos.z) + ch.scale * 0.26;
            if (ch.pos.y <= groundSurface) {
              ch.pos.y = groundSurface;
              if (Math.abs(ch.vel.y) > 0.9) {
                ch.vel.y = Math.abs(ch.vel.y) * 0.42;
                ch.vel.x *= 0.65;
                ch.vel.z *= 0.65;
                ch.spin.multiplyScalar(0.68);
              } else {
                ch.vel.set(0, 0, 0);
                ch.spin.set(0, 0, 0);
                ch.settled = true;
              }
            }
          }

          _dummy.position.copy(ch.pos);
          _dummy.rotation.copy(ch.rot);
          _dummy.scale.setScalar(ch.scale * debrisShrink);
          _dummy.updateMatrix();
          debrisMesh.setMatrixAt(debrisWriteIdx++, _dummy.matrix);
        }

        // Levitating / orbiting rocks suspended in thermal updraft above the crater
        const floatEase = Math.min(1, elapsed * 1.8) * envFade;
        const orbitMult = beamActive ? 1.0 : 0.42;
        for (const fr of floatingRocksRef.current[i]) {
          if (!fr.active || !floatMesh) continue;
          fr.angle += fr.orbitSpeed * orbitMult * dt;
          fr.rot.x += fr.spin.x * orbitMult * dt;
          fr.rot.y += fr.spin.y * orbitMult * dt;
          fr.rot.z += fr.spin.z * orbitMult * dt;
          const bob = Math.sin(tNow * 1.6 + fr.bobPhase) * fr.bobAmp;
          const fx = slot.pos.x + Math.cos(fr.angle) * fr.radius;
          const fz = slot.pos.z + Math.sin(fr.angle) * fr.radius;
          const fy = slot.pos.y + 4.5 + fr.baseHeight * (0.25 + floatEase * 0.75) + bob;

          _dummy.position.set(fx, fy, fz);
          _dummy.rotation.copy(fr.rot);
          _dummy.scale.setScalar(fr.scale * Math.max(0.001, floatEase));
          _dummy.updateMatrix();
          floatMesh.setMatrixAt(floatWriteIdx++, _dummy.matrix);
        }

        // Electrical lightning arcs crackling around the pillar during active eruption
        if (arcMesh && beamActive && beamFade > 0.02) {
          const arcCount = isReduced ? 8 : ARCS_PER_BLAST;
          for (let k = 0; k < arcCount; k++) {
            const st = arcStates[k];
            const flicker = Math.sin(tNow * 24.0 + st.flickerPhase);
            if (flicker < -0.15) continue;
            const a = st.angle + tNow * 1.4;
            const ax = slot.pos.x + Math.cos(a) * st.radius;
            const az = slot.pos.z + Math.sin(a) * st.radius;
            const ay = slot.pos.y + st.heightFrac * 195 * (0.2 + rise * 0.8);
            _dummy.position.set(ax, ay, az);
            _dummy.rotation.set(st.tilt, a, st.tilt * 0.6);
            _dummy.scale.set(
              1.0 + 0.35 * flicker,
              st.scaleY * beamFade,
              1.0 + 0.35 * flicker
            );
            _dummy.updateMatrix();
            arcMesh.setMatrixAt(arcWriteIdx++, _dummy.matrix);
          }
        }

        // Shared environment & atmospheric cataclysm uniforms
        if (envFade > 0.001) {
          sharedIgrisOriginUniform.value.copy(slot.pos);
        }
        if (beamActive) {
          const beamInf = Math.min(1, bp * 7.0) * beamFade;
          if (beamInf > maxBeamInferno) {
            maxBeamInferno = beamInf;
            maxWaveRad = bp * 680;
          }
          const flashVal = bp < 0.09 ? Math.sin((bp / 0.09) * Math.PI) : 0;
          if (flashVal > maxFlash) maxFlash = flashVal;
          if (bp > maxProgress) maxProgress = bp;

          // Cinematic pullback curve during initial eruption only (returns normal camera freedom for the 60s+ aftermath)
          const camCurve =
            bp < 0.14
              ? THREE.MathUtils.smoothstep(bp, 0.0, 0.14)
              : bp < 0.52
                ? 1.0
                : 1.0 - THREE.MathUtils.smoothstep(bp, 0.52, 0.82);
          if (camCurve > maxCamPullback) maxCamPullback = camCurve;

          const impactShake = bp < 0.13 ? Math.sin((bp / 0.13) * Math.PI) : 0;
          if (impactShake > maxImpactShake) maxImpactShake = impactShake;

          slot.waveAccum += dt;
          if (slot.waveAccum >= 0.85 && bp < 0.72) {
            slot.waveAccum -= 0.85;
            onShockRef.current?.(slot.pos, bp < 0.3 ? '#fef08a' : '#ef4444', 58.0);
          }
        }

        // Smoldering crater embers continue rising from the carved caldera throughout the 1m+ aftermath
        slot.sparkAccum += dt;
        const sparkRate = beamActive
          ? isReduced
            ? 0.065
            : 0.032
          : isReduced
            ? 0.24
            : 0.13;
        if (slot.sparkAccum >= sparkRate && envFade > 0.08) {
          slot.sparkAccum -= sparkRate;
          const ang = Math.random() * Math.PI * 2;
          const craterR = 21.0 + slot.charge01 * 13.0;
          const rr = Math.random() * (beamActive ? 16.0 : craterR * 1.15);
          onSparkRef.current?.(
            {
              x: slot.pos.x + Math.cos(ang) * rr,
              y: slot.pos.y + 0.6 + Math.random() * (beamActive ? 24.0 : 5.5),
              z: slot.pos.z + Math.sin(ang) * rr,
            },
            Math.cos(ang) * (beamActive ? 5.5 : 2.2) + 2.4,
            (beamActive ? 14.0 : 4.5) + Math.random() * (beamActive ? 18.0 : 6.5),
            Math.sin(ang) * (beamActive ? 5.5 : 2.2) - 1.2,
            Math.random() > 0.35 ? '#fb923c' : '#fef08a'
          );
        }
      }

      if (slabMesh) {
        slabMesh.count = slabWriteIdx;
        if (slabWriteIdx > 0) slabMesh.instanceMatrix.needsUpdate = true;
      }
      if (debrisMesh) {
        debrisMesh.count = debrisWriteIdx;
        if (debrisWriteIdx > 0) debrisMesh.instanceMatrix.needsUpdate = true;
      }
      if (floatMesh) {
        floatMesh.count = floatWriteIdx;
        if (floatWriteIdx > 0) floatMesh.instanceMatrix.needsUpdate = true;
      }
      if (arcMesh) {
        arcMesh.count = arcWriteIdx;
        if (arcWriteIdx > 0) arcMesh.instanceMatrix.needsUpdate = true;
      }

      // Unified Igris Environment & Sky Driver:
      //  - Ramps in immediately when drawing/charging the bow ("when using it")
      //  - Holds seamless crimson storm while arrow streaks across the world
      //  - Sustains full volcanic world transformation for 76 seconds (> 1 full minute) after impact!
      const chargeEnv = Math.min(1, sharedIgrisFurnaceUniform.value.z) * 0.92;
      const flightEnv = sharedIgrisArrowInFlightState.active
        ? Math.max(0.92, sharedIgrisArrowInFlightState.charge01)
        : 0;
      const targetEnv = Math.min(
        1,
        Math.max(aftermath.aftermathEnvIntensity, maxBeamInferno, chargeEnv, flightEnv)
      );
      const curEnv = sharedIgrisFurnaceUniform.value.y;
      const envRate = targetEnv > curEnv ? 4.2 : 1.5;
      const nextEnv = THREE.MathUtils.lerp(curEnv, targetEnv, 1 - Math.exp(-envRate * dt));

      sharedIgrisFurnaceUniform.value.x = maxBeamInferno > 0.001 ? maxWaveRad : -1;
      sharedIgrisFurnaceUniform.value.y = nextEnv < 0.001 && targetEnv === 0 ? 0 : nextEnv;
      sharedIgrisFurnaceUniform.value.w =
        maxFlash > 0.001
          ? maxFlash
          : THREE.MathUtils.lerp(sharedIgrisFurnaceUniform.value.w, 0, Math.min(1, dt * 8.0));

      sharedIgrisCataclysmUniform.value.set(
        maxBeamInferno > 0.001 ? maxProgress : 0,
        Math.max(maxStorm, nextEnv),
        maxCamPullback > 0.001
          ? maxCamPullback
          : THREE.MathUtils.lerp(sharedIgrisCataclysmUniform.value.z, 0, Math.min(1, dt * 5.0)),
        maxImpactShake
      );

      // Update world-wide volcanic cinder & ashfall storm around player/camera
      const ashPts = ashPointsRef.current;
      if (ashPts) {
        if (nextEnv > 0.015) {
          ashPts.visible = true;
          ashMat.uniforms.uTime.value = tNow;
          if (playerPosRef?.current) {
            ashMat.uniforms.uCenter.value.set(
              playerPosRef.current.x,
              playerPosRef.current.y + 4.0,
              playerPosRef.current.z
            );
          } else {
            ashMat.uniforms.uCenter.value.copy(camera.position);
          }
          ashMat.uniforms.uIntensity.value = Math.min(1, nextEnv * 1.05);
        } else {
          ashPts.visible = false;
        }
      }
    });

    return (
      <group>
        {/* Pooled World-Scale Cataclysm Pillar + Helical Ribbons + Sheath + Orbital Rune Rings */}
        {Array.from({ length: VORTEX_POOL_SIZE }).map((_, i) => (
          <group
            key={`igris-vortex-${i}`}
            ref={(el) => {
              vortexGroupRefs.current[i] = el;
            }}
            visible={false}
          >
            {[0, 1, 2, 3].map((arm) => (
              <mesh
                key={`igris-ribbon-${i}-${arm}`}
                ref={(el) => {
                  ribbonMeshRefs.current[i][arm] = el;
                }}
                geometry={ribbonGeos[arm]}
                material={ribbonMaterials[i][arm]}
                frustumCulled={false}
              />
            ))}
            <mesh
              ref={(el) => {
                coreMeshRefs.current[i] = el;
              }}
              geometry={coreGeo}
              material={coreMaterials[i]}
              frustumCulled={false}
            />
            <mesh
              ref={(el) => {
                sheathMeshRefs.current[i] = el;
              }}
              geometry={sheathGeo}
              material={sheathMaterials[i]}
              frustumCulled={false}
            />
            {[0, 1, 2].map((r) => (
              <mesh
                key={`igris-orb-ring-${i}-${r}`}
                ref={(el) => {
                  orbitalRingRefs.current[i][r] = el;
                }}
                geometry={orbitalRingGeo}
                material={orbitalRingMaterials[i][r]}
                frustumCulled={false}
              />
            ))}
          </group>
        ))}

        {/* World-Scale Horizontal Magical Rune Rings + High-Altitude Shockwave + Sky Vortex Crown */}
        {Array.from({ length: VORTEX_POOL_SIZE }).map((_, i) => (
          <group key={`igris-world-rings-${i}`}>
            <mesh
              ref={(el) => {
                worldRing1Refs.current[i] = el;
              }}
              geometry={worldRingGeo}
              material={worldRingMaterials1[i]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              frustumCulled={false}
            />
            <mesh
              ref={(el) => {
                worldRing2Refs.current[i] = el;
              }}
              geometry={worldRingGeo}
              material={worldRingMaterials2[i]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              frustumCulled={false}
            />
            <mesh
              ref={(el) => {
                skyShockRingRefs.current[i] = el;
              }}
              geometry={worldRingGeo}
              material={skyShockMaterials[i]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              frustumCulled={false}
            />
            <mesh
              ref={(el) => {
                skyVortexCrownRefs.current[i] = el;
              }}
              geometry={skyVortexGeo}
              material={skyVortexMaterials[i]}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
              frustumCulled={false}
            />
          </group>
        ))}

        {/* Pooled Sunken Magma Fissure Seals inside Collapsed Crater */}
        {Array.from({ length: VORTEX_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`igris-fissure-${i}`}
            ref={(el) => {
              fissureMeshRefs.current[i] = el;
            }}
            geometry={fissureGeo}
            material={fissureMaterials[i]}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
            frustumCulled={false}
          />
        ))}

        {/* Batched InstancedMesh for Tilted/Collapsed Crater Ground Slabs */}
        <instancedMesh
          ref={slabInstancedRef}
          args={[slabGeo, slabMat, VORTEX_POOL_SIZE * SLABS_PER_CRATER]}
          count={0}
          frustumCulled={false}
        />

        {/* Batched InstancedMesh for Ballistic Physics-Driven Rock Debris Chunks */}
        <instancedMesh
          ref={debrisInstancedRef}
          args={[debrisGeo, debrisMat, VORTEX_POOL_SIZE * DEBRIS_PER_BLAST]}
          count={0}
          frustumCulled={false}
        />

        {/* Batched InstancedMesh for Levitating/Orbiting Rocks around Epicentre */}
        <instancedMesh
          ref={floatingInstancedRef}
          args={[debrisGeo, debrisMat, VORTEX_POOL_SIZE * FLOATING_ROCKS_PER_BLAST]}
          count={0}
          frustumCulled={false}
        />

        {/* Batched InstancedMesh for Jagged 3D Electrical Arcs */}
        <instancedMesh
          ref={arcInstancedRef}
          args={[arcGeo, arcMat, VORTEX_POOL_SIZE * ARCS_PER_BLAST]}
          count={0}
          frustumCulled={false}
        />

        {/* World-Space Volcanic Ashfall & Glowing Floating Cinder Storm (lasts >= 1 min across environment) */}
        <points
          ref={ashPointsRef}
          geometry={ashGeo}
          material={ashMat}
          visible={false}
          frustumCulled={false}
        />
      </group>
    );
  }
);

IgrisVortexDebrisVFX.displayName = 'IgrisVortexDebrisVFX';
