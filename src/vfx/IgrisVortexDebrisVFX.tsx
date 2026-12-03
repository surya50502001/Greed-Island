/**
 * IgrisVortexDebrisVFX.tsx
 *
 * Pure Volumetric Nuclear Cataclysm & Real Blast Physics System for Igris Wrath:
 *  - Zero geometric cylinders, zero corkscrew ribbons, zero flat magic rune circles.
 *  - Boiling hemispherical ground fireball transitioning via thermal buoyancy and Hill's
 *    toroidal vorticity into a wide-spreading nuclear mushroom cloud (wider than tall).
 *  - Terrain-hugging horizontal pyroclastic base surge & ground firestorm racing across
 *    240m–320m+ radius (500m–640m across the landscape) + lingering caldera ground fires.
 *  - Sedov-Taylor supersonic Mach-stem dust wall & Wilson atmospheric condensation cloud
 *    expanding up to 680m across terrain, cliffs, and river.
 *  - 96 ballistic earth/basalt ejecta boulders per blast under Earth gravity (9.81 m/s^2)
 *    with quadratic air drag, terrain collision bounce, and impact debris sparks.
 *  - World-wide radioactive ashfall & drifting ember storm lasting 76s (> 1 full minute).
 */

import {
  MutableRefObject,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Vec3 } from '../domain/math/vec3';
import { getGroundHeight } from '../world/terrain';
import {
  IGRIS_ENV_AFTERMATH_HOLD_SEC,
  IGRIS_ENV_AFTERMATH_TOTAL_SEC,
  tickTerrainDamage,
} from '../world/terrainDamage';
import {
  computeSedovBlastRadius,
  getActiveNuclearDetonations,
  stepNuclearDetonations,
} from './nuclearBlastPhysics';
import {
  sharedIgrisArrowInFlightState,
  sharedIgrisCataclysmUniform,
  sharedIgrisFurnaceUniform,
  sharedIgrisOriginUniform,
} from './atomicEnvState';

const VORTEX_POOL_SIZE = 2;
const DESKTOP_PLUME_PUFFS = 1500;
const REDUCED_PLUME_PUFFS = 720;
const DESKTOP_SHOCK_PUFFS = 480;
const REDUCED_SHOCK_PUFFS = 220;
const RIM_SLABS_PER_CRATER = 64;
const EJECTA_PER_BLAST = 96;
const EARTH_GRAVITY = 9.81;

const enum PuffKind {
  CoreAndCap = 0,
  BaseSurge = 1,
  LingeringFire = 2,
}

interface DetonationSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  charge01: number;
  sparkAccum: number;
  fireballLightPos: THREE.Vector3;
  fireballLightIntensity: number;
}

interface PlumePuffState {
  active: boolean;
  kind: PuffKind;
  angle: number;
  radialParam: number;
  heightParam: number;
  speedParam: number;
  baseSize: number;
  maxSize: number;
  seed: number;
  phase: number;
  vortexPhase: number;
  lifeOffset: number;
}

interface ShockPuffSeed {
  angle: number;
  elev: number; // 0 = ground mach-stem dust, >0 = upper Wilson condensation dome
  jitterR: number;
  size: number;
  seed: number;
}

interface RimMegalithState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  angle: number;
  tilt: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  yawOffset: number;
}

interface BallisticEjectaState {
  active: boolean;
  settled: boolean;
  bounces: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scale: number;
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

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Pure non-primitive fractured basalt boulder geometry constructed directly from an icosahedral
 * octahedral seed + recursive planar fracture displacement (zero Three.js raw geometric primitives).
 */
function createFracturedBasaltGeometry(flatSlab = false): THREE.BufferGeometry {
  const phi = (1 + Math.sqrt(5)) / 2;
  const baseVerts: Array<[number, number, number]> = [
    [-1, phi, 0],
    [1, phi, 0],
    [-1, -phi, 0],
    [1, -phi, 0],
    [0, -1, phi],
    [0, 1, phi],
    [0, -1, -phi],
    [0, 1, -phi],
    [phi, 0, -1],
    [phi, 0, 1],
    [-phi, 0, -1],
    [-phi, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l];
  });

  const baseFaces: Array<[number, number, number]> = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];

  const positions: number[] = [];
  const pushSubdividedFace = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ) => {
    const mid = (p: [number, number, number], q: [number, number, number]): [number, number, number] => {
      const mx = p[0] + q[0];
      const my = p[1] + q[1];
      const mz = p[2] + q[2];
      const l = Math.hypot(mx, my, mz) || 1;
      return [mx / l, my / l, mz / l];
    };
    const ab = mid(a, b);
    const bc = mid(b, c);
    const ca = mid(c, a);
    const tris: Array<[[number, number, number], [number, number, number], [number, number, number]]> = [
      [a, ab, ca],
      [b, bc, ab],
      [c, ca, bc],
      [ab, bc, ca],
    ];
    for (const [p0, p1, p2] of tris) {
      for (const [vx, vy, vz] of [p0, p1, p2]) {
        const ridge =
          0.72 +
          0.34 * Math.abs(Math.sin(vx * 4.7 + vy * 3.1 - vz * 5.3)) +
          0.16 * Math.cos(vy * 6.2 + vz * 2.9);
        if (flatSlab) {
          const sx = vx * ridge * 1.45;
          const sy = vy * ridge * 0.38 + (vx * 0.14);
          const sz = vz * ridge * 1.08;
          positions.push(sx, sy, sz);
        } else {
          const taper = vy > 0 ? 0.84 : 1.08;
          positions.push(vx * ridge * 0.56 * taper, vy * ridge * 0.48, vz * ridge * 0.52 * taper);
        }
      }
    }
  };

  for (const [ia, ib, ic] of baseFaces) {
    pushSubdividedFace(baseVerts[ia], baseVerts[ib], baseVerts[ic]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Volumetric Turbulent Fire & Soot Shader (`THREE.Points`):
 *  - Shreds every puff edge using multi-octave scrolling FBM turbulence (zero circular dots or polygons).
 *  - Physical Blackbody temperature ramp: white-gold plasma -> fiery amber -> crimson ember -> dark curling soot.
 *  - Self-shadowed cauliflower smoke folds so rising mushroom plumes look deeply volumetric.
 */
function createVolumetricFireSmokeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uViewportHeight: { value: 900 },
      uMaxPointPx: { value: 290 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aMeta; // x = worldDiameterM, y = temperature(0..1), z = opacity(0..1), w = seed
      uniform float uViewportHeight;
      uniform float uMaxPointPx;
      varying float vTemp;
      varying float vAlpha;
      varying float vSeed;
      varying float vCamFade;

      void main() {
        vTemp = aMeta.y;
        vAlpha = aMeta.z;
        vSeed = aMeta.w;

        vec4 mvPos = viewMatrix * vec4(position, 1.0);
        float dist = max(1.5, -mvPos.z);
        vCamFade = smoothstep(2.2, 11.0, dist);

        // Accurate perspective world-meter to screen-pixel scaling
        float pxPerMeter = uViewportHeight * 0.5 * projectionMatrix[1][1] / dist;
        gl_PointSize = clamp(aMeta.x * pxPerMeter, 2.0, uMaxPointPx);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vTemp;
      varying float vAlpha;
      varying float vSeed;
      varying float vCamFade;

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

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * vnoise(p);
          p = p * 2.07 + vec2(11.3, 7.7);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float effAlpha = vAlpha * vCamFade;
        if (effAlpha < 0.008) discard;

        vec2 p = gl_PointCoord - vec2(0.5);
        float r = length(p) * 2.0;
        if (r > 1.0) discard;

        // Per-particle UV rotation + upward thermal convection turbulence
        float ang = vSeed * 6.28318 + uTime * (0.35 + fract(vSeed * 7.1) * 0.45) * (vSeed > 0.5 ? 1.0 : -1.0);
        float cs = cos(ang);
        float sn = sin(ang);
        vec2 rp = mat2(cs, -sn, sn, cs) * p;

        vec2 nUv = rp * 4.4 + vec2(vSeed * 19.3, -uTime * (0.95 + vTemp * 1.4));
        float turb1 = fbm(nUv);
        float turb2 = fbm(nUv * 2.2 - vec2(uTime * 0.65, uTime * 1.1));
        float billow = turb1 * 0.65 + turb2 * 0.35;

        // Shred puff edge organically into real flame licks & cauliflower smoke folds
        float radialMask = 1.0 - smoothstep(0.18, 0.98, r + (billow - 0.46) * 0.72);
        if (radialMask < 0.02) discard;

        // Local temperature spikes inside inner flame folds vs cooler outer soot edges
        float localTemp = clamp(vTemp * (1.25 - r * 0.48) + (billow - 0.48) * 0.32 * step(0.08, vTemp), 0.0, 1.0);

        // Cauliflower smoke self-shadowing (top-lit warm rim, deep soot fold crevices)
        float foldShade = clamp(0.42 + billow * 0.65 - p.y * 0.42, 0.18, 1.0);
        vec3 sootSmoke = vec3(0.065, 0.048, 0.052) * foldShade + vec3(0.08, 0.02, 0.015) * (1.0 - r);
        vec3 crimsonEmber = vec3(1.12, 0.16, 0.03);
        vec3 moltenOrange = vec3(1.85, 0.64, 0.10);
        vec3 plasmaCore = vec3(2.45, 2.05, 1.18);

        vec3 col = sootSmoke;
        col = mix(col, crimsonEmber, smoothstep(0.14, 0.42, localTemp));
        col = mix(col, moltenOrange, smoothstep(0.40, 0.72, localTemp));
        col = mix(col, plasmaCore, smoothstep(0.70, 0.96, localTemp));

        // Hot fire puffs glow more strongly; smoke puffs stay richly opaque and billowing
        float density = radialMask * effAlpha * mix(0.62, 0.88, smoothstep(0.15, 0.85, localTemp));
        gl_FragColor = vec4(col, clamp(density, 0.0, 0.92));
      }
    `,
  });
}

/**
 * Volumetric Wilson Vapor Cloud & Supersonic Mach-Stem Dust Wall Shader (`THREE.Points`):
 *  - Soft atmospheric condensation vapor high in the air + dense ground-skimming pulverized dust wall.
 */
function createShockVaporDustMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uViewportHeight: { value: 900 },
      uMaxPointPx: { value: 260 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aMeta; // x = worldDiameterM, y = isVaporDome(0=dust,1=vapor), z = opacity, w = seed
      uniform float uViewportHeight;
      uniform float uMaxPointPx;
      varying float vIsVapor;
      varying float vAlpha;
      varying float vSeed;

      void main() {
        vIsVapor = aMeta.y;
        vAlpha = aMeta.z;
        vSeed = aMeta.w;
        vec4 mvPos = viewMatrix * vec4(position, 1.0);
        float dist = max(2.0, -mvPos.z);
        float camFade = smoothstep(2.5, 12.0, dist);
        vAlpha *= camFade;
        float pxPerMeter = uViewportHeight * 0.5 * projectionMatrix[1][1] / dist;
        gl_PointSize = clamp(aMeta.x * pxPerMeter, 2.0, uMaxPointPx);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vIsVapor;
      varying float vAlpha;
      varying float vSeed;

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
        if (vAlpha < 0.008) discard;
        vec2 p = gl_PointCoord - vec2(0.5);
        float r = length(p) * 2.0;
        if (r > 1.0) discard;

        float n = vnoise(p * 4.5 + vec2(vSeed * 17.0, -uTime * 1.4));
        float soft = 1.0 - smoothstep(0.12, 0.96, r + (n - 0.5) * 0.55);
        if (soft < 0.02) discard;

        vec3 dustCol = mix(vec3(0.18, 0.13, 0.11), vec3(0.46, 0.27, 0.18), n);
        vec3 vaporCol = mix(vec3(0.88, 0.72, 0.65), vec3(1.15, 0.96, 0.88), n);
        vec3 col = mix(dustCol, vaporCol, vIsVapor);

        gl_FragColor = vec4(col, clamp(soft * vAlpha, 0.0, 0.68));
      }
    `,
  });
}

/** Instanced stratified volcanic basalt & fractured bedrock shader with crisp mineral grain & ember under-glow. */
function createInstancedBasaltRockMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    toneMapped: false,
    uniforms: {
      uLightDir: { value: new THREE.Vector3(0.55, 0.82, 0.38).normalize() },
      uEmberColor: { value: new THREE.Color('#ff5318') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif
        vec4 wp = modelMatrix * instMat * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * mat3(instMat) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLightDir;
      uniform vec3 uEmberColor;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        float ndl = clamp(dot(N, normalize(uLightDir)) * 0.55 + 0.45, 0.0, 1.0);
        float strata = sin(vWorldPos.y * 4.2 + vWorldPos.x * 0.85) * 0.5 + 0.5;
        float grain = fract(sin(dot(floor(vWorldPos.xz * 3.5), vec2(12.9898, 78.233))) * 43758.5453);

        vec3 darkCrevice = vec3(0.08, 0.068, 0.072);
        vec3 slateRock = vec3(0.24, 0.22, 0.225);
        vec3 shearedClay = vec3(0.36, 0.25, 0.19);
        vec3 litSurface = mix(slateRock, shearedClay, strata * 0.65) * (0.86 + grain * 0.24);
        vec3 col = mix(darkCrevice, litSurface, smoothstep(0.18, 0.92, ndl));

        float ashCap = smoothstep(0.55, 0.95, N.y) * 0.35;
        col = mix(col, vec3(0.29, 0.26, 0.25), ashCap);

        float underGlow = clamp(0.45 - N.y, 0.0, 0.8);
        col += uEmberColor * underGlow * 0.48;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * GPU-driven world-space volcanic/nuclear ashfall & glowing floating cinder storm (`THREE.Points`).
 * Persists smoothly around the player across a 150m × 42m × 150m volume for >= 1 full minute.
 */
function createWorldFalloutAssets(count: number): {
  ashGeo: THREE.BufferGeometry;
  ashMat: THREE.ShaderMaterial;
} {
  const seedsPos = new Float32Array(count * 3);
  const seedsMeta = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r1 = (i * 0.6180339887) % 1;
    const r2 = (i * 0.3819660113 + 0.17) % 1;
    const r3 = (i * 0.7548776662 + 0.43) % 1;
    seedsPos[i * 3] = (r1 - 0.5) * 150.0;
    seedsPos[i * 3 + 1] = r2 * 42.0;
    seedsPos[i * 3 + 2] = (r3 - 0.5) * 150.0;

    const isEmber = i % 3 === 0 ? 1.0 : 0.0; // 2/3 falling nuclear soot ash, 1/3 glowing airborne cinders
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
      uEmberGlow: { value: 1 },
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
        float speed = 0.72 + aMeta.y * 0.58;

        float vy = mix(-1.85, 1.95, vIsEmber) * speed;
        vec3 windDrift = vec3(
          uTime * 5.2 * speed + sin(uTime * 1.5 + vPhase) * 2.4,
          uTime * vy + cos(uTime * 1.2 + vPhase) * 0.95,
          -uTime * 3.1 * speed + cos(uTime * 1.3 + vPhase * 1.3) * 2.2
        );

        vec3 span = vec3(150.0, 42.0, 150.0);
        vec3 halfSpan = vec3(75.0, 6.0, 75.0);
        vec3 rel = mod(position + windDrift - uCenter + halfSpan, span) - halfSpan;
        vec3 worldP = uCenter + rel;

        vec4 mvPosition = viewMatrix * vec4(worldP, 1.0);
        float dist = length(mvPosition.xyz);
        float edgeFade = 1.0 - smoothstep(52.0, 75.0, max(abs(rel.x), abs(rel.z)));
        vAlpha = edgeFade * uIntensity;

        float basePtSize = mix(19.0, 14.5, vIsEmber) * aMeta.y;
        gl_PointSize = clamp(basePtSize * (18.0 / max(dist, 2.5)), 1.5, 16.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uEmberGlow;
      varying float vIsEmber;
      varying float vPhase;
      varying float vAlpha;

      void main() {
        vec2 d = gl_PointCoord - vec2(0.5);
        float r = length(d) * 2.0;
        if (r > 1.0 || vAlpha < 0.01) discard;

        float soft = pow(1.0 - r, 1.75);
        float flicker = 0.65 + 0.35 * sin(uTime * 7.8 + vPhase * 3.1);

        vec3 ashCol = vec3(0.08, 0.05, 0.055);
        vec3 cinderOuter = vec3(1.35, 0.28, 0.05);
        vec3 cinderCore = vec3(2.2, 0.95, 0.24);
        vec3 emberCol = mix(cinderOuter, cinderCore, clamp((1.0 - r) * 1.2, 0.0, 1.0)) * flicker * uEmberGlow;

        vec3 col = mix(ashCol, emberCol, vIsEmber);
        float alpha = soft * vAlpha * mix(0.62, 0.92, vIsEmber);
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
      onEmitSpark,
      reducedEffects = false,
    },
    ref
  ) => {
    const { size } = useThree();
    const groundFnRef = useRef(getGroundHeightFn);
    groundFnRef.current = getGroundHeightFn;
    const onSparkRef = useRef(onEmitSpark);
    onSparkRef.current = onEmitSpark;
    const reducedRef = useRef(reducedEffects);
    reducedRef.current = reducedEffects;

    const puffsPerSlot = reducedEffects ? REDUCED_PLUME_PUFFS : DESKTOP_PLUME_PUFFS;
    const shockPerSlot = reducedEffects ? REDUCED_SHOCK_PUFFS : DESKTOP_SHOCK_PUFFS;

    const slotsRef = useRef<DetonationSlot[]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: IGRIS_ENV_AFTERMATH_TOTAL_SEC,
        pos: new THREE.Vector3(),
        charge01: 1,
        sparkAccum: 0,
        fireballLightPos: new THREE.Vector3(),
        fireballLightIntensity: 0,
      }))
    );

    const puffStatesRef = useRef<PlumePuffState[][]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () =>
        Array.from({ length: puffsPerSlot }, () => ({
          active: false,
          kind: PuffKind.CoreAndCap,
          angle: 0,
          radialParam: 0,
          heightParam: 0,
          speedParam: 1,
          baseSize: 12,
          maxSize: 28,
          seed: 0,
          phase: 0,
          vortexPhase: 0,
          lifeOffset: 0,
        }))
      )
    );

    const shockSeedsRef = useRef<ShockPuffSeed[]>(
      Array.from({ length: shockPerSlot }, (_, idx) => {
        const isVaporDome = idx % 5 < 2; // 40% high Wilson condensation dome, 60% terrain Mach-stem dust wall
        return {
          angle: (idx / shockPerSlot) * Math.PI * 2 + ((idx * 0.618) % 0.14),
          elev: isVaporDome ? 0.12 + ((idx * 0.37) % 0.86) : 0,
          jitterR: (((idx * 0.754) % 1) - 0.5) * 14.0,
          size: isVaporDome ? 24.0 + ((idx * 13) % 20) : 16.0 + ((idx * 11) % 16),
          seed: (idx * 0.41421356) % 1,
        };
      })
    );

    const rimSlabsRef = useRef<RimMegalithState[][]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () =>
        Array.from({ length: RIM_SLABS_PER_CRATER }, () => ({
          active: false,
          x: 0,
          y: 0,
          z: 0,
          angle: 0,
          tilt: 0,
          scaleX: 1,
          scaleY: 1,
          scaleZ: 1,
          yawOffset: 0,
        }))
      )
    );

    const ejectaRef = useRef<BallisticEjectaState[][]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () =>
        Array.from({ length: EJECTA_PER_BLAST }, () => ({
          active: false,
          settled: false,
          bounces: 0,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          rot: new THREE.Euler(),
          spin: new THREE.Vector3(),
          scale: 1,
        }))
      )
    );

    const rimInstancedRef = useRef<THREE.InstancedMesh | null>(null);
    const ejectaInstancedRef = useRef<THREE.InstancedMesh | null>(null);
    const fireballLightRef = useRef<THREE.PointLight | null>(null);
    const ashPointsRef = useRef<THREE.Points | null>(null);
    const _dummy = useMemo(() => new THREE.Object3D(), []);

    const {
      plumeGeo,
      plumePosAttr,
      plumeMetaAttr,
      plumeMat,
      shockGeo,
      shockPosAttr,
      shockMetaAttr,
      shockMat,
      rimGeo,
      ejectaGeo,
      rockMat,
      ashGeo,
      ashMat,
    } = useMemo(() => {
      const totalPlume = VORTEX_POOL_SIZE * puffsPerSlot;
      const pPos = new Float32Array(totalPlume * 3);
      const pMeta = new Float32Array(totalPlume * 4);
      const pGeo = new THREE.BufferGeometry();
      const pPosAttr = new THREE.BufferAttribute(pPos, 3);
      pPosAttr.setUsage(THREE.DynamicDrawUsage);
      const pMetaAttr = new THREE.BufferAttribute(pMeta, 4);
      pMetaAttr.setUsage(THREE.DynamicDrawUsage);
      pGeo.setAttribute('position', pPosAttr);
      pGeo.setAttribute('aMeta', pMetaAttr);
      pGeo.setDrawRange(0, 0);

      const pMat = createVolumetricFireSmokeMaterial();

      const totalShock = VORTEX_POOL_SIZE * shockPerSlot;
      const sPos = new Float32Array(totalShock * 3);
      const sMeta = new Float32Array(totalShock * 4);
      const sGeo = new THREE.BufferGeometry();
      const sPosAttr = new THREE.BufferAttribute(sPos, 3);
      sPosAttr.setUsage(THREE.DynamicDrawUsage);
      const sMetaAttr = new THREE.BufferAttribute(sMeta, 4);
      sMetaAttr.setUsage(THREE.DynamicDrawUsage);
      sGeo.setAttribute('position', sPosAttr);
      sGeo.setAttribute('aMeta', sMetaAttr);
      sGeo.setDrawRange(0, 0);

      const sMat = createShockVaporDustMaterial();

      const rGeo = createFracturedBasaltGeometry(true);
      const eGeo = createFracturedBasaltGeometry(false);
      const rMat = createInstancedBasaltRockMaterial();
      const { ashGeo: fAshGeo, ashMat: fAshMat } = createWorldFalloutAssets(
        reducedEffects ? 200 : 480
      );

      return {
        plumeGeo: pGeo,
        plumePosAttr: pPosAttr,
        plumeMetaAttr: pMetaAttr,
        plumeMat: pMat,
        shockGeo: sGeo,
        shockPosAttr: sPosAttr,
        shockMetaAttr: sMetaAttr,
        shockMat: sMat,
        rimGeo: rGeo,
        ejectaGeo: eGeo,
        rockMat: rMat,
        ashGeo: fAshGeo,
        ashMat: fAshMat,
      };
    }, [puffsPerSlot, shockPerSlot, reducedEffects]);

    useEffect(() => {
      return () => {
        plumeGeo.dispose();
        plumeMat.dispose();
        shockGeo.dispose();
        shockMat.dispose();
        rimGeo.dispose();
        ejectaGeo.dispose();
        rockMat.dispose();
        ashGeo.dispose();
        ashMat.dispose();
      };
    }, [
      plumeGeo,
      plumeMat,
      shockGeo,
      shockMat,
      rimGeo,
      ejectaGeo,
      rockMat,
      ashGeo,
      ashMat,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        spawnDetonation(pos, charge01) {
          const c = clamp01(charge01);
          const getY = groundFnRef.current;
          const blastY = getY(pos.x, pos.z);
          const isReduced = reducedRef.current;

          let slotIdx = slotsRef.current.findIndex((s) => !s.active);
          if (slotIdx < 0) slotIdx = 0;

          const slot = slotsRef.current[slotIdx];
          slot.active = true;
          slot.maxLife = IGRIS_ENV_AFTERMATH_TOTAL_SEC;
          slot.life = slot.maxLife;
          slot.pos.set(pos.x, blastY, pos.z);
          slot.charge01 = c;
          slot.sparkAccum = 0;
          slot.fireballLightPos.set(pos.x, blastY + 12, pos.z);
          slot.fireballLightIntensity = 1.0;

          // Seed volumetric fire/smoke puffs across 3 distinct fluid regimes:
          //  46% Core Fireball + Rising Toroidal Mushroom Cap
          //  42% Horizontal Terrain-Hugging Pyroclastic Base Surge (massive ground length!)
          //  12% Persistent Crater & Fissure Ground Fires (burns across the 76s aftermath)
          const puffs = puffStatesRef.current[slotIdx];
          const capEnd = Math.floor(puffs.length * 0.46);
          const surgeEnd = capEnd + Math.floor(puffs.length * 0.42);
          for (let k = 0; k < puffs.length; k++) {
            const pf = puffs[k];
            pf.active = true;
            pf.angle = Math.random() * Math.PI * 2;
            pf.seed = Math.random();
            pf.phase = Math.random() * Math.PI * 2;
            pf.vortexPhase = Math.random() * Math.PI * 2;

            if (k < capEnd) {
              pf.kind = PuffKind.CoreAndCap;
              pf.radialParam = Math.pow(Math.random(), 0.55);
              pf.heightParam = Math.random();
              pf.speedParam = 0.72 + Math.random() * 0.65;
              pf.baseSize = 14.0 + Math.random() * 14.0;
              pf.maxSize = 32.0 + Math.random() * 24.0;
              pf.lifeOffset = Math.random() * 0.45;
            } else if (k < surgeEnd) {
              pf.kind = PuffKind.BaseSurge;
              pf.radialParam = 0.35 + Math.random() * 0.78;
              pf.heightParam = Math.random();
              pf.speedParam = 0.72 + Math.random() * 0.62;
              pf.baseSize = 11.0 + Math.random() * 11.0;
              pf.maxSize = 26.0 + Math.random() * 22.0;
              pf.lifeOffset = Math.random() * 0.25;
            } else {
              pf.kind = PuffKind.LingeringFire;
              pf.radialParam = Math.pow(Math.random(), 0.7) * (58.0 + c * 38.0);
              pf.heightParam = 0.5 + Math.random() * 0.9;
              pf.speedParam = 0.7 + Math.random() * 0.65;
              pf.baseSize = 7.5 + Math.random() * 7.0;
              pf.maxSize = 18.0 + Math.random() * 14.0;
              pf.lifeOffset = Math.random();
            }
          }

          // Seed multi-zone geological wreckage:
          //  - Outer uplifted shattered rim megaliths (0.92R .. 1.16R)
          //  - Inner terraced escarpment shelf slabs (0.48R .. 0.82R)
          //  - Caldera floor & fault canyon bedrock outcrops (0.16R .. 1.54R)
          const craterR = 24.0 + c * 14.0;
          const rimPool = rimSlabsRef.current[slotIdx];
          const rimCount = isReduced ? 28 : RIM_SLABS_PER_CRATER;
          const rimRingEnd = Math.floor(rimCount * 0.45);
          const shelfRingEnd = Math.floor(rimCount * 0.78);
          for (let s = 0; s < RIM_SLABS_PER_CRATER; s++) {
            const st = rimPool[s];
            if (s >= rimCount) {
              st.active = false;
              continue;
            }
            let ang: number;
            let rad: number;
            if (s < rimRingEnd) {
              ang = (s / rimRingEnd) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
              rad = craterR * (0.92 + Math.random() * 0.24);
              st.tilt = 0.28 + Math.random() * 0.34;
              st.scaleX = 2.1 + Math.random() * 1.4;
              st.scaleY = 1.6 + Math.random() * 1.1;
              st.scaleZ = 1.9 + Math.random() * 1.2;
            } else if (s < shelfRingEnd) {
              ang = ((s - rimRingEnd) / Math.max(1, shelfRingEnd - rimRingEnd)) * Math.PI * 2 + Math.random() * 0.25;
              rad = craterR * (0.48 + Math.random() * 0.34);
              st.tilt = -(0.22 + Math.random() * 0.28);
              st.scaleX = 1.6 + Math.random() * 1.1;
              st.scaleY = 1.2 + Math.random() * 0.9;
              st.scaleZ = 1.5 + Math.random() * 1.0;
            } else {
              ang = Math.random() * Math.PI * 2;
              rad = craterR * (0.16 + Math.random() * 1.38);
              st.tilt = (Math.random() - 0.5) * 0.45;
              st.scaleX = 1.2 + Math.random() * 1.4;
              st.scaleY = 1.4 + Math.random() * 1.3;
              st.scaleZ = 1.2 + Math.random() * 1.3;
            }
            const sx = pos.x + Math.cos(ang) * rad;
            const sz = pos.z + Math.sin(ang) * rad;
            st.active = true;
            st.x = sx;
            st.z = sz;
            st.y = getY(sx, sz);
            st.angle = ang;
            st.yawOffset = (Math.random() - 0.5) * 0.55;
          }

          // Launch 96 high-arc ballistic rock/earth chunks across 25m..220m horizontally
          const ejectaPool = ejectaRef.current[slotIdx];
          const ejectaCount = isReduced ? 44 : EJECTA_PER_BLAST;
          for (let d = 0; d < EJECTA_PER_BLAST; d++) {
            const ch = ejectaPool[d];
            if (d >= ejectaCount) {
              ch.active = false;
              continue;
            }
            const ang = (d / ejectaCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const startR = 3.0 + Math.random() * (craterR * 0.55);
            const dx = pos.x + Math.cos(ang) * startR;
            const dz = pos.z + Math.sin(ang) * startR;
            const upSpeed = (18.0 + Math.random() * 26.0) * (0.75 + c * 0.4);
            const outSpeed = (14.0 + Math.random() * 34.0) * (0.75 + c * 0.45);
            ch.active = true;
            ch.settled = false;
            ch.bounces = 0;
            ch.pos.set(dx, getY(dx, dz) + 0.6 + Math.random() * 1.8, dz);
            ch.vel.set(Math.cos(ang) * outSpeed, upSpeed, Math.sin(ang) * outSpeed);
            ch.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
            ch.spin.set(
              (Math.random() - 0.5) * 11,
              (Math.random() - 0.5) * 11,
              (Math.random() - 0.5) * 11
            );
            ch.scale = 1.1 + Math.random() * 2.1;
          }
        },
      }),
      []
    );

    useFrame(({ clock, camera }, delta) => {
      const dt = Math.min(delta, 0.05);
      const tNow = clock.getElapsedTime();
      const getY = groundFnRef.current;

      // Advance real physical blast waves + crater thermal aging
      stepNuclearDetonations(dt);
      const aftermath = tickTerrainDamage(dt);
      const detEvents = getActiveNuclearDetonations();

      plumeMat.uniforms.uTime.value = tNow;
      plumeMat.uniforms.uViewportHeight.value = Math.max(360, size.height);
      shockMat.uniforms.uTime.value = tNow;
      shockMat.uniforms.uViewportHeight.value = Math.max(360, size.height);

      const pPosArr = plumePosAttr.array as Float32Array;
      const pMetaArr = plumeMetaAttr.array as Float32Array;
      const sPosArr = shockPosAttr.array as Float32Array;
      const sMetaArr = shockMetaAttr.array as Float32Array;

      let plumeWriteCount = 0;
      let shockWriteCount = 0;
      let rimWriteIdx = 0;
      let ejectaWriteIdx = 0;

      let maxWaveRad = -1;
      let maxFlash = 0;
      let maxProgress = 0;
      let maxFireballLight = 0;
      const lightCenter = _dummy.position.set(0, 0, 0);

      const rimMesh = rimInstancedRef.current;
      const ejectaMesh = ejectaInstancedRef.current;

      for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
        const slot = slotsRef.current[i];
        if (!slot.active) continue;

        slot.life -= dt;
        if (slot.life <= 0) {
          slot.active = false;
          for (const st of rimSlabsRef.current[i]) st.active = false;
          for (const ch of ejectaRef.current[i]) ch.active = false;
          continue;
        }

        const elapsed = slot.maxLife - slot.life;
        const c = slot.charge01;
        const envFade =
          elapsed <= IGRIS_ENV_AFTERMATH_HOLD_SEC
            ? 1.0
            : Math.max(
                0,
                1 -
                  smoothstep(
                    IGRIS_ENV_AFTERMATH_HOLD_SEC,
                    IGRIS_ENV_AFTERMATH_TOTAL_SEC,
                    elapsed
                  )
              );

        // Real Sedov-Taylor shockwave front across the landscape (races out to ~680m!)
        const shockR = computeSedovBlastRadius(elapsed, c);
        if (elapsed < 14.0 && shockR > maxWaveRad) {
          maxWaveRad = shockR;
        }
        if (elapsed < 0.42) {
          const flash = Math.sin((elapsed / 0.42) * Math.PI);
          if (flash > maxFlash) maxFlash = flash;
        }

        const plumeT = clamp01(elapsed / 24.0);
        if (elapsed < 24.0 && plumeT > maxProgress) {
          maxProgress = plumeT;
        }

        sharedIgrisOriginUniform.value.copy(slot.pos);

        // Fireball rise & horizontal expansion parameters (wider mushroom cap, NOT a thin stick!)
        const fireballHold = smoothstep(0.0, 1.5, elapsed);
        const capRise = smoothstep(0.9, 13.5, elapsed) * (88.0 + c * 42.0) + fireballHold * 12.0;
        const capExpand = (46.0 + c * 22.0) + smoothstep(1.2, 16.0, elapsed) * (105.0 + c * 52.0); // up to ~195m radius (~390m wide mushroom head!)
        const capThickness = 22.0 + smoothstep(1.5, 14.0, elapsed) * (36.0 + c * 16.0);
        const plumeDissipate = elapsed < 24.0 ? 1.0 : Math.max(0, 1.0 - smoothstep(24.0, 56.0, elapsed));

        // Update dynamic nuclear fireball pointLight position & intensity
        const fbLight =
          elapsed < 2.2
            ? 1.0
            : elapsed < 22.0
              ? 1.0 - smoothstep(2.2, 22.0, elapsed) * 0.72
              : 0.28 * envFade;
        if (fbLight > maxFireballLight) {
          maxFireballLight = fbLight;
          lightCenter.set(slot.pos.x, slot.pos.y + Math.min(82.0, 14.0 + capRise * 0.55), slot.pos.z);
        }

        // 1. Update Volumetric Fireball, Base-Surge Firestorm & Toroidal Mushroom Plume Particles
        const puffs = puffStatesRef.current[i];
        for (let k = 0; k < puffs.length; k++) {
          const pf = puffs[k];
          if (!pf.active) continue;

          let wx = slot.pos.x;
          let wy = slot.pos.y;
          let wz = slot.pos.z;
          let sizeM = 12.0;
          let temp = 0.0;
          let alpha = 0.0;

          if (pf.kind === PuffKind.CoreAndCap) {
            if (plumeDissipate <= 0.01) continue;
            // Toroidal Hill's vortex flow:
            //  0..1.5s: boiling hemispherical fireball on ground (0..78m wide)
            //  1.5..24s: buoyant lift + wide outward toroidal cap curling over & tumbling down outer skirt
            const tLocal = Math.max(0, elapsed - pf.lifeOffset * 0.45);
            const liftBlend = smoothstep(0.5, 2.8, tLocal);

            // Continuous toroidal roll angle inside the mushroom head
            const rollAng = pf.vortexPhase + tLocal * (0.95 + pf.speedParam * 0.65);
            const torusMinorR = (14.0 + pf.radialParam * 22.0) * (0.35 + liftBlend * 0.85);
            const majorRingR = capExpand * (0.28 + 0.42 * pf.heightParam);

            // Split between wide billowing cap (72%) and suctioned turbulent stem (28%)
            const isStem = pf.heightParam < 0.28 && liftBlend > 0.15;
            if (isStem) {
              const stemH = ((pf.heightParam / 0.28 + tLocal * 0.14 * pf.speedParam) % 1.0) * capRise;
              const stemFrac = stemH / Math.max(1, capRise);
              // Wide trumpet-base suction near ground tapering smoothly into mushroom head
              const stemR =
                (16.0 + (1.0 - stemFrac) * 28.0 + stemFrac * 18.0) * (0.55 + pf.radialParam * 0.55);
              const swirlA = pf.angle + tLocal * 0.45;
              wx = slot.pos.x + Math.cos(swirlA) * stemR;
              wz = slot.pos.z + Math.sin(swirlA) * stemR;
              wy = slot.pos.y + 3.0 + stemH;
              sizeM = pf.baseSize * (0.85 + stemFrac * 1.15);
              temp = clamp01((1.0 - elapsed / 11.5) * (0.55 + 0.45 * (1.0 - pf.radialParam)));
            } else {
              // Toroidal mushroom head: inner gas shoots up, flares far radially outward, curls down
              const radialFromAxis = Math.max(
                4.0,
                (1.0 - liftBlend) * pf.radialParam * 74.0 * fireballHold +
                  liftBlend * (majorRingR + Math.cos(rollAng) * torusMinorR * 1.35)
              );
              const capOffsetY =
                (1.0 - liftBlend) * (2.0 + Math.sqrt(Math.max(0, 1.0 - pf.radialParam * pf.radialParam)) * 46.0 * fireballHold) +
                liftBlend * (capRise + Math.sin(rollAng) * (capThickness * 0.55));
              // Gentle downwind drift after 10s so mushroom anvil spreads organically across sky
              const driftX = Math.max(0, elapsed - 8.0) * (1.8 + pf.heightParam * 1.5);
              const driftZ = Math.max(0, elapsed - 8.0) * -0.9;
              const swirlA = pf.angle + Math.sin(tLocal * 0.35 + pf.phase) * 0.25;
              wx = slot.pos.x + Math.cos(swirlA) * radialFromAxis + driftX;
              wz = slot.pos.z + Math.sin(swirlA) * radialFromAxis + driftZ;
              wy = Math.max(slot.pos.y + 4.0, slot.pos.y + capOffsetY);
              sizeM = THREE.MathUtils.lerp(pf.baseSize, pf.maxSize, smoothstep(0.0, 14.0, elapsed));
              // Inner boiling plasma stays hot; outer curled skirt cools into dense churning volcanic soot
              const innerHeat = clamp01(0.5 + 0.5 * Math.sin(rollAng));
              const cooling = 1.0 - smoothstep(1.2, 16.5, elapsed) * (0.48 + (1.0 - innerHeat) * 0.46);
              temp = clamp01(cooling * (0.55 + innerHeat * 0.45));
            }
            alpha = smoothstep(0.0, 0.25, elapsed) * plumeDissipate * 0.92;
          } else if (pf.kind === PuffKind.BaseSurge) {
            // Horizontal Pyroclastic Fire & Soil Base Surge: races radially across terrain up to 240..330m!
            const surgeMaxR = 230.0 + c * 95.0;
            const tSurge = Math.max(0, elapsed - pf.lifeOffset * 0.35);
            const surgeProgress = clamp01(Math.pow(tSurge / 14.5, 0.56));
            const rDist = Math.min(
              surgeMaxR,
              (12.0 + surgeProgress * surgeMaxR * pf.radialParam) * pf.speedParam
            );
            const swirlA = pf.angle + Math.sin(tSurge * 0.6 + pf.phase) * 0.14;
            wx = slot.pos.x + Math.cos(swirlA) * rDist;
            wz = slot.pos.z + Math.sin(swirlA) * rDist;
            const gY = getY(wx, wz);
            // Rolling ground-hugging fire/dust curtain curling upward at leading front
            const curlHeight =
              (4.5 + pf.heightParam * 22.0) * (0.45 + surgeProgress * 0.85) +
              Math.max(0, tSurge - 8.0) * 0.55;
            wy = gY + curlHeight;
            sizeM = THREE.MathUtils.lerp(pf.baseSize, pf.maxSize, smoothstep(0.0, 10.0, tSurge));
            const fireFade = 1.0 - smoothstep(0.8, 10.5, tSurge);
            temp = clamp01(fireFade * (0.52 + (1.0 - pf.heightParam) * 0.48));
            const surgeLifeFade = tSurge < 16.0 ? 1.0 : Math.max(0, 1.0 - smoothstep(16.0, 38.0, tSurge));
            alpha = smoothstep(0.0, 0.2, tSurge) * surgeLifeFade * 0.88;
          } else {
            // Lingering Caldera & Scorched Wasteland Ground Fires (persists full 76s aftermath!)
            const cycleDur = 3.2 + pf.speedParam * 2.4;
            const ageMod = ((elapsed + pf.lifeOffset * cycleDur) % cycleDur) / cycleDur;
            const rDist = pf.radialParam;
            const driftWind = ageMod * 11.5;
            wx = slot.pos.x + Math.cos(pf.angle) * rDist + driftWind;
            wz = slot.pos.z + Math.sin(pf.angle) * rDist - driftWind * 0.45;
            const gY = getY(wx, wz);
            wy = gY + 1.2 + ageMod * (16.0 + pf.heightParam * 18.0);
            sizeM = THREE.MathUtils.lerp(pf.baseSize * 0.6, pf.maxSize * 1.15, ageMod);
            temp = clamp01((1.0 - ageMod * 1.15) * (0.55 + 0.35 * (1.0 - rDist / 95.0)));
            alpha =
              Math.sin(ageMod * Math.PI) *
              smoothstep(0.4, 2.2, elapsed) *
              envFade *
              0.78;
          }

          if (alpha <= 0.01) continue;
          const idx3 = plumeWriteCount * 3;
          const idx4 = plumeWriteCount * 4;
          pPosArr[idx3] = wx;
          pPosArr[idx3 + 1] = wy;
          pPosArr[idx3 + 2] = wz;
          pMetaArr[idx4] = sizeM;
          pMetaArr[idx4 + 1] = temp;
          pMetaArr[idx4 + 2] = alpha;
          pMetaArr[idx4 + 3] = pf.seed;
          plumeWriteCount++;
        }

        // 2. Update Supersonic Wilson Vapor Cloud & Terrain-Hugging Mach-Stem Shock Curtain
        if (elapsed < 11.5 && shockR > 4.0) {
          const shockAlphaBase = 1.0 - smoothstep(2.8, 11.5, elapsed);
          const vaporAlphaBase = 1.0 - smoothstep(0.7, 3.6, elapsed);
          const seeds = shockSeedsRef.current;

          for (let k = 0; k < seeds.length; k++) {
            const sd = seeds[k];
            const isVapor = sd.elev > 0;
            const baseA = isVapor ? vaporAlphaBase * 0.46 : shockAlphaBase * 0.62;
            if (baseA <= 0.015) continue;

            const r = Math.max(2.0, shockR + sd.jitterR);
            let wx: number;
            let wy: number;
            let wz: number;
            if (isVapor) {
              // High-altitude Wilson cloud hemispherical mist shell centered above blast
              const phi = sd.elev * (Math.PI * 0.44);
              const horizR = r * Math.cos(phi);
              wx = slot.pos.x + Math.cos(sd.angle) * horizR;
              wz = slot.pos.z + Math.sin(sd.angle) * horizR;
              wy = slot.pos.y + 8.0 + r * Math.sin(phi) * 0.45;
            } else {
              // Terrain-hugging supersonic Mach-stem pulverized dust skirt skimming real topography
              wx = slot.pos.x + Math.cos(sd.angle) * r;
              wz = slot.pos.z + Math.sin(sd.angle) * r;
              wy = getY(wx, wz) + 5.5 + (1.0 - shockAlphaBase) * 9.0;
            }

            const idx3 = shockWriteCount * 3;
            const idx4 = shockWriteCount * 4;
            sPosArr[idx3] = wx;
            sPosArr[idx3 + 1] = wy;
            sPosArr[idx3 + 2] = wz;
            sMetaArr[idx4] = sd.size * (0.75 + Math.min(1.6, shockR / 180.0));
            sMetaArr[idx4 + 1] = isVapor ? 1.0 : 0.0;
            sMetaArr[idx4 + 2] = baseA;
            sMetaArr[idx4 + 3] = sd.seed;
            shockWriteCount++;
          }
        }

        // 3. Upheaved Basalt Crater Rim Megaliths (persist across carved crater)
        const rimEase = Math.min(1, elapsed * 4.5);
        const rimFade =
          elapsed < 68.0
            ? 1.0
            : Math.max(0.001, 1 - (elapsed - 68.0) / (IGRIS_ENV_AFTERMATH_TOTAL_SEC - 68.0));
        for (const st of rimSlabsRef.current[i]) {
          if (!st.active || !rimMesh) continue;
          _dummy.position.set(st.x, st.y - 0.35 + rimEase * 0.55, st.z);
          _dummy.rotation.set(0, -st.angle + st.yawOffset, 0, 'YXZ');
          _dummy.rotateZ(st.tilt * rimEase);
          _dummy.scale.set(st.scaleX * rimFade, st.scaleY * rimFade, st.scaleZ * rimFade);
          _dummy.updateMatrix();
          rimMesh.setMatrixAt(rimWriteIdx++, _dummy.matrix);
        }

        // 4. Ballistic Ejecta Boulders under real Earth Gravity (9.81 m/s^2) + Quadratic Drag + Terrain Bounce
        const ejectaFade =
          elapsed < 66.0
            ? 1.0
            : Math.max(0.001, 1 - (elapsed - 66.0) / (IGRIS_ENV_AFTERMATH_TOTAL_SEC - 66.0));
        for (const ch of ejectaRef.current[i]) {
          if (!ch.active || !ejectaMesh) continue;
          if (!ch.settled) {
            const speedSq = ch.vel.lengthSq();
            if (speedSq > 0.01) {
              const speed = Math.sqrt(speedSq);
              const dragCoeff = 0.014;
              const dragAccel = -dragCoeff * speed;
              ch.vel.x += ch.vel.x * dragAccel * dt;
              ch.vel.y += ch.vel.y * dragAccel * dt;
              ch.vel.z += ch.vel.z * dragAccel * dt;
            }
            ch.vel.y -= EARTH_GRAVITY * dt;
            ch.pos.addScaledVector(ch.vel, dt);
            ch.rot.x += ch.spin.x * dt;
            ch.rot.y += ch.spin.y * dt;
            ch.rot.z += ch.spin.z * dt;

            const groundSurface = getY(ch.pos.x, ch.pos.z) + ch.scale * 0.24;
            if (ch.pos.y <= groundSurface) {
              ch.pos.y = groundSurface;
              if (ch.bounces === 0 && Math.abs(ch.vel.y) > 4.5) {
                onSparkRef.current?.(
                  { x: ch.pos.x, y: groundSurface + 0.3, z: ch.pos.z },
                  ch.vel.x * 0.2,
                  4.5 + Math.random() * 4.5,
                  ch.vel.z * 0.2,
                  '#fb923c'
                );
              }
              ch.bounces++;
              if (Math.abs(ch.vel.y) > 1.35 && ch.bounces <= 3) {
                ch.vel.y = Math.abs(ch.vel.y) * 0.36;
                ch.vel.x *= 0.58;
                ch.vel.z *= 0.58;
                ch.spin.multiplyScalar(0.62);
              } else {
                ch.vel.set(0, 0, 0);
                ch.spin.set(0, 0, 0);
                ch.settled = true;
              }
            }
          }

          _dummy.position.copy(ch.pos);
          _dummy.rotation.copy(ch.rot);
          _dummy.scale.setScalar(ch.scale * ejectaFade);
          _dummy.updateMatrix();
          ejectaMesh.setMatrixAt(ejectaWriteIdx++, _dummy.matrix);
        }

        // Smoldering incandescent sparks drifting upward across the crater floor
        slot.sparkAccum += dt;
        const sparkRate = elapsed < 8.0 ? 0.045 : 0.14;
        if (slot.sparkAccum >= sparkRate && envFade > 0.08) {
          slot.sparkAccum -= sparkRate;
          const ang = Math.random() * Math.PI * 2;
          const craterR = 24.0 + c * 14.0;
          const rr = Math.random() * (elapsed < 8.0 ? craterR * 1.45 : craterR * 1.15);
          const sx = slot.pos.x + Math.cos(ang) * rr;
          const sz = slot.pos.z + Math.sin(ang) * rr;
          onSparkRef.current?.(
            {
              x: sx,
              y: getY(sx, sz) + 0.5 + Math.random() * 3.5,
              z: sz,
            },
            Math.cos(ang) * 2.8 + 2.4,
            5.0 + Math.random() * 9.5,
            Math.sin(ang) * 2.8 - 1.2,
            Math.random() > 0.35 ? '#fb923c' : '#fef08a'
          );
        }
      }

      // Sync buffer counts & upload GPU data cleanly
      plumeGeo.setDrawRange(0, plumeWriteCount);
      if (plumeWriteCount > 0) {
        plumePosAttr.needsUpdate = true;
        plumeMetaAttr.needsUpdate = true;
      }

      shockGeo.setDrawRange(0, shockWriteCount);
      if (shockWriteCount > 0) {
        shockPosAttr.needsUpdate = true;
        shockMetaAttr.needsUpdate = true;
      }

      if (rimMesh) {
        rimMesh.count = rimWriteIdx;
        if (rimWriteIdx > 0) rimMesh.instanceMatrix.needsUpdate = true;
      }
      if (ejectaMesh) {
        ejectaMesh.count = ejectaWriteIdx;
        if (ejectaWriteIdx > 0) ejectaMesh.instanceMatrix.needsUpdate = true;
      }

      // Also track active shockwave radius if detonation physics event is still expanding
      for (let i = 0; i < detEvents.length; i++) {
        const r = computeSedovBlastRadius(detEvents[i].ageSec, detEvents[i].charge01);
        if (detEvents[i].ageSec < 14.0 && r > maxWaveRad) {
          maxWaveRad = r;
        }
      }

      // Unified Environmental Sky, Wind & Fallout Storm State:
      //  - Engages immediately on bow draw/charge ("when using it")
      //  - Continues seamlessly during arrow flight
      //  - Sustains volcanic fallout storm for 76 seconds (> 1 full minute) after impact!
      const chargeEnv = Math.min(1, sharedIgrisFurnaceUniform.value.z) * 0.92;
      const flightEnv = sharedIgrisArrowInFlightState.active
        ? Math.max(0.92, sharedIgrisArrowInFlightState.charge01)
        : 0;
      const targetEnv = Math.min(
        1,
        Math.max(aftermath.aftermathEnvIntensity, plumeWriteCount > 0 ? 0.5 : 0, chargeEnv, flightEnv)
      );
      const curEnv = sharedIgrisFurnaceUniform.value.y;
      const envRate = targetEnv > curEnv ? 4.5 : 1.5;
      const nextEnv = THREE.MathUtils.lerp(curEnv, targetEnv, 1 - Math.exp(-envRate * dt));

      sharedIgrisFurnaceUniform.value.x = maxWaveRad;
      sharedIgrisFurnaceUniform.value.y = nextEnv < 0.001 && targetEnv === 0 ? 0 : nextEnv;
      sharedIgrisFurnaceUniform.value.w =
        maxFlash > 0.001
          ? maxFlash
          : THREE.MathUtils.lerp(sharedIgrisFurnaceUniform.value.w, 0, Math.min(1, dt * 7.5));

      sharedIgrisCataclysmUniform.value.set(
        maxProgress,
        Math.max(aftermath.aftermathEnvIntensity, nextEnv),
        0,
        0
      );

      // Dynamic physical fireball light casting real illumination onto cliffs, terrain & forest
      if (fireballLightRef.current) {
        if (maxFireballLight > 0.01) {
          fireballLightRef.current.position.copy(lightCenter);
          fireballLightRef.current.intensity = maxFireballLight * 420.0;
        } else {
          fireballLightRef.current.intensity = 0;
        }
      }

      // World-wide nuclear fallout ash & glowing cinders drifting around the player
      const ashPts = ashPointsRef.current;
      if (ashPts) {
        if (nextEnv > 0.015) {
          ashPts.visible = true;
          ashMat.uniforms.uTime.value = tNow;
          ashMat.uniforms.uEmberGlow.value = 0.55 + aftermath.maxMoltenHeat * 0.65;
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
        {/* Real Dynamic Nuclear Fireball Illumination Light */}
        <pointLight
          ref={fireballLightRef}
          color="#ff6b2b"
          intensity={0}
          distance={680}
          decay={1.15}
        />

        {/* Volumetric Turbulent Fireball, Base-Surge Firestorm & Toroidal Mushroom Plume */}
        <points geometry={plumeGeo} material={plumeMat} frustumCulled={false} renderOrder={4} />

        {/* Supersonic Sedov-Taylor Mach-Stem Dust Wall & Wilson Vapor Dome */}
        <points geometry={shockGeo} material={shockMat} frustumCulled={false} renderOrder={3} />

        {/* Fractured Basalt Crater Rim Megaliths */}
        <instancedMesh
          ref={rimInstancedRef}
          args={[rimGeo, rockMat, VORTEX_POOL_SIZE * RIM_SLABS_PER_CRATER]}
          count={0}
          castShadow
          receiveShadow
          frustumCulled={false}
        />

        {/* Ballistic Earth/Basalt Ejecta Boulders under 9.81 m/s^2 Gravity + Air Drag */}
        <instancedMesh
          ref={ejectaInstancedRef}
          args={[ejectaGeo, rockMat, VORTEX_POOL_SIZE * EJECTA_PER_BLAST]}
          count={0}
          castShadow
          receiveShadow
          frustumCulled={false}
        />

        {/* World-Wide Nuclear Ashfall & Glowing Cinder Fallout Storm (>= 1 min aftermath) */}
        <points
          ref={ashPointsRef}
          geometry={ashGeo}
          material={ashMat}
          visible={false}
          frustumCulled={false}
          renderOrder={5}
        />
      </group>
    );
  }
);

IgrisVortexDebrisVFX.displayName = 'IgrisVortexDebrisVFX';
