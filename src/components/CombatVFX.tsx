import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getGroundHeight } from '../world/terrain';
import { Vec3 } from '../domain/math/vec3';
import { EnemyDomainState } from '../domain/enemies/types';
import { applyEnemyDamage } from '../domain/enemies/ai';

function getEnemyHitboxRadius(species: EnemyDomainState['species']): number {
  if (species === 'colossus') return 2.6;
  return species === 'wolf' ? 0.78 : 0.85;
}
import {
  playAtomicExplosionSound,
  playIgrisFurnaceExplosionSound,
  playIgrisReleaseSound,
  playSpellCastSound,
  playSpellExplosionSound,
} from '../gameplay/combat/CombatAudio';
import type { FloatingDamageEvent } from './Player';
import {
  resetAtomicEnvState,
  sharedAtomicDistortCenterUniform,
  sharedAtomicOriginUniform,
  sharedAtomicShockUniform,
  sharedIgrisFurnaceUniform,
  sharedIgrisOriginUniform,
} from '../vfx/atomicEnvState';
import { buildSculptedGreatarrowGroup } from '../vfx/IgrisBowChargeVFX';
import {
  createCrispMagicSealTexture,
  createDarkScorchCraterTexture,
} from '../vfx/proceduralVfxTextures';

export const ATOMIC_DOMAIN_RADIUS = 480;

export interface CombatVFXProps {
  enemiesRef?: React.MutableRefObject<EnemyDomainState[]>;
  playerPosRef?: React.MutableRefObject<THREE.Vector3>;
  shieldActive?: boolean;
  windstepActive?: boolean;
  reducedEffects?: boolean;
  getGroundHeightFn?: (x: number, z: number) => number;
  onDamageNumber?: (ev: FloatingDamageEvent) => void;
  onHitBossAt?: (
    pos: Vec3,
    radius: number,
    damage: number,
    label: string,
    isCrit?: boolean,
    maxHpReductionRatio?: number
  ) => boolean;
}

export interface CombatVFXHandle {
  spawnHitImpact: (
    pos: Vec3,
    dirX: number,
    dirZ: number,
    colorHex: string,
    isFinisher: boolean
  ) => void;
  spawnSlashSpark: (
    pos: Vec3,
    velDirX: number,
    velDirY: number,
    velDirZ: number,
    colorHex?: string
  ) => void;
  spawnDeathShatter: (pos: Vec3) => void;
  spawnFinisherShockwave: (pos: Vec3) => void;
  spawnShockwave: (pos: Vec3, colorHex?: string, maxRadius?: number) => void;
  castIgnisBolt: (origin: Vec3, yaw: number, power: number, searingMult?: number) => void;
  castCrimsonCleave: (origin: Vec3, yaw: number, power: number, searingMult?: number) => void;
  castBlazeNova: (origin: Vec3, power: number, searingMult?: number) => void;
  castFlameSpiral: (origin: Vec3, yaw: number, hpFraction?: number) => void;
  castIgrisWrathArrow: (
    origin: Vec3,
    dir: Vec3,
    power: number,
    charge01: number,
    searingMult?: number,
    muzzlePos?: Vec3
  ) => void;
  castTitanSurge: (origin: Vec3, yaw: number, power: number, searingMult?: number) => void;
  castSearingBrand: (origin: Vec3, yaw: number, power: number) => void;
  castGravitySnare: (origin: Vec3, yaw: number, power: number) => void;
  castHookTether: (origin: Vec3, yaw: number, power: number) => void;
  castMendPulse: (origin: Vec3) => void;
  castSanctuaryDome: (origin: Vec3, durationSec?: number) => void;
  castMirageDecoy: (origin: Vec3, yaw: number, durationSec?: number) => void;
  castPulseWave: (
    origin: Vec3,
    radius: number,
    power: number,
    knockback: number,
    colorHex: string,
    sound?: 'fire' | 'slash' | 'shield' | 'heal' | 'gravity' | 'dash'
  ) => void;
  castAtomicCharge: (origin: Vec3, chargeDuration?: number) => void;
  detonateAtomicBoom: (origin: Vec3, power: number, searingMult?: number) => void;
  startAtomicRevert: (durationSec?: number) => void;
  clearAtomicDomain: () => void;
  spawnFlashSlash: (
    pos: Vec3,
    yaw: number,
    rollRad: number,
    colorHex?: string,
    scale?: number
  ) => void;
  spawnFlashThrustBeam: (pos: Vec3, yaw: number, colorHex?: string) => void;
  spawnGroundDust: (pos: Vec3, dirX: number, dirZ: number, count?: number) => void;
}

interface SparkSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  scale: number;
  gravity: number;
}

interface BurstSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  color: THREE.Color;
  maxScale: number;
}

interface ShockwaveSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  color: THREE.Color;
  maxRadius: number;
}

interface FireLanceSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  power: number;
  trailAccum: number;
}

interface CleaveWaveSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  yaw: number;
  power: number;
  hitBoss: boolean;
  hitEnemyIds: Set<string>;
}

interface ZoneSlot {
  active: boolean;
  kind: 'gravity' | 'sanctuary' | 'decoy';
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  power: number;
  tickAccum: number;
  hitBoss: boolean;
}

interface TetherSlot {
  active: boolean;
  life: number;
  maxLife: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
}

interface DelayedSlamSlot {
  active: boolean;
  timer: number;
  power: number;
}

interface HeroSlashSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  yaw: number;
  roll: number;
  scale: number;
  color: THREE.Color;
}

interface SonicConeSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  yaw: number;
  color: THREE.Color;
}

interface DustSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
}

interface FlameSpiralSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  radius: number;
  hpFraction: number;
  sparkAccum: number;
  hitBoss: boolean;
  hitEnemyIds: Set<string>;
}

interface IgrisArrowSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  power: number;
  charge01: number;
  trailAccum: number;
}

interface IgrisFurnaceSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  radius: number;
  charge01: number;
  sparkAccum: number;
  waveAccum: number;
}

const SPARK_POOL_SIZE = 128;
const BURST_POOL_SIZE = 12;
const SHOCKWAVE_POOL_SIZE = 8;
const FIRE_LANCE_POOL_SIZE = 6;
const CLEAVE_WAVE_POOL_SIZE = 4;
const FLAME_SPIRAL_POOL_SIZE = 4;
const IGRIS_ARROW_POOL_SIZE = 4;
const IGRIS_FURNACE_POOL_SIZE = 3;
const ZONE_POOL_SIZE = 4;
const TETHER_POOL_SIZE = 4;
const SLAM_POOL_SIZE = 4;
const HERO_SLASH_POOL_SIZE = 6;
const SONIC_CONE_POOL_SIZE = 2;
const DUST_POOL_SIZE = 16;

/**
 * Builds a tapered anime crescent blade-arc geometry with UVs (u = arc 0..1, v = inner 0..outer 1).
 */
export function createCrescentArcGeometry(
  innerRadius: number,
  maxWidth: number,
  arcAngle: number,
  segments = 36
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const startAngle = -arcAngle * 0.5;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = startAngle + t * arcAngle;
    const taper = Math.pow(Math.max(Math.sin(t * Math.PI), 0.0), 0.75);
    const rIn = innerRadius + (1 - taper) * maxWidth * 0.28;
    const rOut = innerRadius + taper * maxWidth;

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    positions.push(cos * rIn, sin * rIn, 0);
    positions.push(cos * rOut, sin * rOut, 0);
    uvs.push(t, 0);
    uvs.push(t, 1);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom GLSL anime blade-slash shader with white-hot cutting edge,
 * UV-scrolling speed streaks, and procedural noise alpha erosion.
 */
export function createAnimeSlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColorCore: { value: new THREE.Color('#ffffff') },
      uColorEdge: { value: new THREE.Color('#38bdf8') },
      uOpacity: { value: 0.9 },
      uTime: { value: 0 },
      uProgress: { value: 0.5 },
      uErosion: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColorCore;
      uniform vec3 uColorEdge;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uProgress;
      uniform float uErosion;
      varying vec2 vUv;

      float slashHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float slashNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(slashHash(i), slashHash(i + vec2(1.0, 0.0)), u.x),
          mix(slashHash(i + vec2(0.0, 1.0)), slashHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float arcMask = pow(max(sin(vUv.x * 3.14159265), 0.0), 0.65);
        float edgeGlow = clamp(smoothstep(0.55, 0.96, vUv.y), 0.0, 1.0);
        float innerFade = smoothstep(0.0, 0.32, vUv.y);
        float outerSoft = 1.0 - smoothstep(0.94, 1.0, vUv.y);
        float streaks = 0.72 + 0.28 * sin(vUv.y * 24.0 - vUv.x * 12.0 + uTime * 24.0 - uProgress * 8.0);

        float erosionAlpha = 1.0;
        if (uErosion > 0.01) {
          float n = slashNoise(vec2(vUv.x * 14.0 - uProgress * 6.5, vUv.y * 7.5 + uProgress * 2.0));
          erosionAlpha = smoothstep(uErosion - 0.18, uErosion + 0.25, n * (0.45 + vUv.y * 0.65));
        }

        float alpha = clamp(arcMask * innerFade * outerSoft * streaks * erosionAlpha * uOpacity, 0.0, 1.0);
        vec3 col = mix(uColorEdge, uColorCore, pow(edgeGlow, 1.4));
        gl_FragColor = vec4(max(col * 1.45, vec3(0.0)), alpha);
      }
    `,
  });
}

/** Piercing sonic thrust cone shader for Flash Assault Stage 4. */
function createSonicConeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#38bdf8') },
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
      uniform float uProgress;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        float widthMask = 1.0 - smoothstep(0.0, mix(0.65, 0.1, vUv.y), abs(vUv.x - 0.5) * 2.0);
        float lanceStreak = 0.7 + 0.3 * sin(vUv.y * 28.0 - uTime * 42.0 - uProgress * 10.0);
        float lengthFade = smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float alpha = clamp(widthMask * lanceStreak * lengthFade * uOpacity, 0.0, 1.0);
        vec3 col = mix(uColor, vec3(1.0, 1.0, 1.0), pow(widthMask, 2.2)) * 2.1;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Builds a multi-strand 3D rising helical ribbon geometry for Flame Spiral (Zero-Primitive VFX mesh).
 */
export function createFlameSpiralGeometry(
  arms = 3,
  segments = 64,
  baseRadius = 0.55,
  topRadius = 2.65,
  height = 4.1,
  turns = 2.5
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let vertOffset = 0;
  for (let arm = 0; arm < arms; arm++) {
    const phase = (arm / arms) * Math.PI * 2;
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const angle = phase + t * Math.PI * 2 * turns;
      const r = THREE.MathUtils.lerp(baseRadius, topRadius, Math.pow(t, 0.85));
      const yCenter = t * height;
      const halfWidth = Math.sin(Math.pow(t, 0.65) * Math.PI) * 0.44 + 0.06;

      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const x = cos * r;
      const z = sin * r;

      // Tilt ribbon edge inward-and-upward to read crisply from top-down AND side cameras
      positions.push(x * 0.86, yCenter - halfWidth, z * 0.86);
      positions.push(x * 1.14, yCenter + halfWidth, z * 1.14);
      uvs.push(t, 0);
      uvs.push(t, 1);

      if (i < segments) {
        const b = vertOffset + i * 2;
        indices.push(b, b + 1, b + 2);
        indices.push(b + 1, b + 3, b + 2);
      }
    }
    vertOffset += (segments + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Procedural Three.js GLSL swirling fire-vortex shader with turbulent licking flame tongues. */
function createFlameSpiralMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        float whip = sin(vUv.x * 18.0 - uTime * 20.0) * 0.14 * (0.3 + vUv.x);
        p.x += normalize(vec2(p.x + 0.0001, p.z + 0.0001)).x * whip;
        p.z += normalize(vec2(p.x + 0.0001, p.z + 0.0001)).y * whip;
        p.y += uProgress * 0.55;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float flameNoise(vec2 p) {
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
        float ribbonEdge = sin(vUv.y * 3.14159265);
        float lengthMask = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.62, vUv.x);
        float n1 = flameNoise(vec2(vUv.x * 16.0 - uTime * 11.0, vUv.y * 5.0));
        float n2 = flameNoise(vec2(vUv.x * 32.0 - uTime * 18.0, vUv.y * 10.0 + 3.1));
        float licks = smoothstep(0.24, 0.85, n1 * 0.65 + n2 * 0.45 + ribbonEdge * 0.35);

        vec3 sootTip = vec3(0.06, 0.015, 0.015);
        vec3 crimson = vec3(0.76, 0.06, 0.015);
        vec3 amber = vec3(0.96, 0.34, 0.03);
        vec3 goldVein = vec3(1.18, 0.76, 0.16);
        vec3 col = mix(sootTip, crimson, smoothstep(0.15, 0.55, licks));
        col = mix(col, amber, smoothstep(0.45, 0.85, ribbonEdge * n1));
        col = mix(col, goldVein, pow(ribbonEdge * n1, 2.2));

        float alpha = clamp(ribbonEdge * lengthMask * smoothstep(0.18, 0.65, licks) * uOpacity, 0.0, 0.90);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Sukuna-style Furnace textured multi-octave turbulent firestorm & dark smoke vortex shader. */
function createIgrisFurnaceMaterial(isInnerCore = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: isInnerCore ? THREE.AdditiveBlending : THREE.NormalBlending,
    side: isInnerCore ? THREE.FrontSide : THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 0 },
      uIsCore: { value: isInnerCore ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      varying vec2 vUv;
      varying vec3 vNormView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec3 p = position;
        float angle = atan(p.z, p.x);
        float flare = 1.0 + pow(vUv.y, 1.55) * 0.48;
        p.xz *= flare;
        float radialLen = max(0.001, length(p.xz));
        vec2 radialDir = p.xz / radialLen;
        // Organic billow & jagged rising flame silhouette ripples along column edges
        float ripple =
          sin(angle * 7.0 + vUv.y * 9.0 - uTime * 7.5) * 0.11 +
          cos(angle * 13.0 - vUv.y * 14.0 + uTime * 11.0) * 0.055;
        p.xz += radialDir * ripple * (0.25 + vUv.y * 0.85);
        float twist = sin(vUv.y * 7.0 - uTime * 6.5) * 0.10 * vUv.y;
        p.x += twist;
        p.z += cos(vUv.y * 6.5 - uTime * 6.0) * 0.10 * vUv.y;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vViewPos = -mvPos.xyz;
        vNormView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uProgress;
      uniform float uOpacity;
      uniform float uIsCore;
      varying vec2 vUv;
      varying vec3 vNormView;
      varying vec3 vViewPos;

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

      float fbm4(vec2 p) {
        float sum = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          sum += amp * vnoise(p);
          p = p * 2.07 + vec2(11.3, 17.7);
          amp *= 0.5;
        }
        return sum;
      }

      void main() {
        float yFade = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.60, vUv.y);
        // Periodic cylindrical wrap + diagonal spiral lift
        float swirlU = vUv.x + vUv.y * 0.95;
        vec2 baseUv = vec2(swirlU * 14.0, vUv.y * 8.0 - uTime * 3.8);

        // 2-stage domain warp creates crisp billowing fire & smoke tendrils
        float warpX = fbm4(baseUv + vec2(-uTime * 1.4, uTime * 0.9));
        float warpY = fbm4(baseUv * 1.4 + vec2(5.2, -uTime * 2.4));
        vec2 warped = vec2(swirlU * 18.0, vUv.y * 12.0 - uTime * 5.8) + vec2(warpX, warpY) * 2.6;

        // Contrast-stretched FBM (full 0..1 dynamic range so gaps between flames carve cleanly!)
        float rawBody = fbm4(warped);
        float body = clamp((rawBody - 0.24) * 2.15, 0.0, 1.0);
        float fineFlicker = clamp((fbm4(warped * 2.4 - vec2(0.0, uTime * 6.5)) - 0.25) * 2.1, 0.0, 1.0);
        float tongueRibs = pow(0.5 + 0.5 * sin(swirlU * 56.548 + warpX * 6.2 - uTime * 5.2), 2.8);
        float heat = body * 0.56 + fineFlicker * 0.22 + tongueRibs * 0.36;
        // Thin out smoothly toward the upper crown into licking flame tips
        heat -= smoothstep(0.45, 1.0, vUv.y) * 0.34;

        vec3 col;
        float alpha;
        // Aggressive view-space silhouette fade eliminates all hard cone edges cleanly
        float ndotv = abs(dot(normalize(vNormView), normalize(vViewPos)));
        float edgeFeather = smoothstep(0.22, 0.76, ndotv);
        if (uIsCore > 0.5) {
          float coreMask = smoothstep(0.60, 0.94, heat);
          if (coreMask < 0.02) discard;
          vec3 cRed = vec3(0.72, 0.08, 0.015);
          vec3 cOrange = vec3(0.98, 0.32, 0.03);
          vec3 cGold = vec3(1.24, 0.76, 0.16);
          col = mix(cRed, cOrange, coreMask);
          col = mix(col, cGold, pow(coreMask, 2.0));
          alpha = clamp(yFade * coreMask * edgeFeather * 0.56 * uOpacity, 0.0, 0.55);
        } else {
          // Bold dark volcanic smoke + sharp crimson/orange flames kept below whiteout bloom threshold
          float edgeCut = smoothstep(0.42, 0.52, heat);
          if (edgeCut < 0.02 || edgeFeather < 0.01) discard;

          vec3 sootSmoke = vec3(0.045, 0.018, 0.018);
          vec3 deepCrimson = vec3(0.68, 0.045, 0.012);
          vec3 fireOrange = vec3(0.96, 0.28, 0.025);
          vec3 hotGold = vec3(1.18, 0.68, 0.12);

          col = mix(sootSmoke, deepCrimson, smoothstep(0.42, 0.62, heat));
          col = mix(col, fireOrange, smoothstep(0.62, 0.80, heat));
          col = mix(col, hotGold, pow(smoothstep(0.78, 0.96, heat), 1.6) * (1.0 - vUv.y * 0.3));

          alpha = clamp(yFade * edgeCut * edgeFeather * 0.94 * uOpacity, 0.0, 0.94);
        }
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Scorched crater + glowing magma fissure ground seal under Furnace detonation. */
function createIgrisCraterMaterial(scorchTex: THREE.Texture): THREE.ShaderMaterial {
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
        float n1 = vnoise(d * 28.0 + uTime * 0.18);
        float n2 = vnoise(d * 56.0 - uTime * 0.35);
        float scorchBody = (1.0 - smoothstep(0.32, 0.88, r + (n1 - 0.5) * 0.22));
        float magmaCrack = smoothstep(0.83, 0.95, 1.0 - abs(n1 - n2) * 3.8) * scorchBody;
        float fireRing = exp(-pow((r - 0.36) * 10.0, 2.0)) * (0.4 + 0.6 * sin(atan(d.y, d.x) * 16.0 - uTime * 5.0));

        vec3 ash = vec3(0.02, 0.012, 0.01);
        vec3 ember = vec3(1.12, 0.24, 0.025);
        vec3 col = mix(ash, ember, clamp(magmaCrack * 1.1 + fireRing * 0.55, 0.0, 1.0));
        float alpha = clamp((scorchBody * 0.78 + tex.a * 0.35 + magmaCrack * 0.35 + fireRing * 0.25) * (1.0 - smoothstep(0.78, 1.0, r)) * uOpacity, 0.0, 0.88);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Expanding thermobaric Furnace hemisphere dome & crown flash shader. */
function createIgrisDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        vNormView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormView;
      varying vec3 vViewPos;

      void main() {
        vec3 N = normalize(vNormView);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - max(0.0, abs(dot(N, V))), 2.35);
        float pulse = 0.78 + 0.22 * sin(vUv.y * 22.0 - uTime * 11.0);
        vec3 cEdge = vec3(1.15, 0.14, 0.03);
        vec3 cGold = vec3(1.45, 0.65, 0.16);
        vec3 col = mix(cEdge, cGold, fresnel);
        float band = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.20, vUv.y);
        float alpha = clamp((0.06 + fresnel * 0.62) * pulse * band * uOpacity, 0.0, 0.46);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Soft procedural dust puff billboard shader (zero external sprites needed). */
function createDustPuffMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uOpacity: { value: 0 },
      uProgress: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uProgress;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float wisp = 0.85 + 0.15 * sin(ang * 5.0 + uProgress * 4.0) * cos(ang * 3.0);
        float mask = 1.0 - smoothstep(0.2, 0.95 * wisp, r);
        vec3 col = mix(vec3(0.76, 0.84, 0.92), vec3(0.55, 0.62, 0.70), r);
        gl_FragColor = vec4(col, clamp(mask * uOpacity, 0.0, 0.55));
      }
    `,
  });
}

/** Soft billboarded HDR 4-point cross-flare + radial starburst impact material. */
function createStarburstMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#fef08a') },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float core = exp(-r * r * 14.0);
        float halo = exp(-r * r * 3.8) * 0.65;
        float crossH = exp(-abs(p.y) * 18.0) * exp(-abs(p.x) * 2.6);
        float crossV = exp(-abs(p.x) * 18.0) * exp(-abs(p.y) * 2.6);
        float diag = exp(-abs(p.x - p.y) * 22.0) * exp(-r * 3.5) * 0.45
                   + exp(-abs(p.x + p.y) * 22.0) * exp(-r * 3.5) * 0.45;
        float edgeMask = 1.0 - smoothstep(0.65, 1.0, r);
        float intensity = clamp((core * 1.6 + halo + crossH + crossV + diag) * edgeMask, 0.0, 2.5);
        vec3 col = mix(uColor, vec3(1.0, 1.0, 0.98), clamp(core * 0.9, 0.0, 1.0)) * 2.6;
        gl_FragColor = vec4(max(col, vec3(0.0)), clamp(intensity * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

/** Incandescent crossed fire-lance ribbon shader (uv.y = 0 tail -> 1 white-hot spearhead). */
function createFireLanceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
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
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float xDist = abs(vUv.x - 0.5) * 2.0;
        float headTaper = smoothstep(1.0, 0.58, vUv.y);
        float coreWidth = mix(0.28, 0.62, headTaper) * smoothstep(0.0, 0.25, vUv.y);
        float radial = exp(-pow(xDist / max(coreWidth, 0.06), 2.0) * 3.0);
        float ripple = 0.78 + 0.22 * sin(vUv.y * 22.0 - uTime * 34.0 + xDist * 4.0);
        float tailFade = smoothstep(0.0, 0.72, vUv.y);
        float tipFade = 1.0 - smoothstep(0.92, 1.0, vUv.y);
        float alpha = clamp(radial * ripple * tailFade * tipFade * 1.4, 0.0, 1.0);
        vec3 outerFlame = vec3(1.5, 0.36, 0.06);
        vec3 innerCore = vec3(2.4, 1.95, 1.15);
        vec3 col = mix(outerFlame, innerCore, pow(radial, 1.6) * smoothstep(0.35, 0.9, vUv.y));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Swirling ground rune shader for Gravity Snare, Veil Sanctuary, and Mirage Decoy zones. */
function createRuneZoneMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColorOuter: { value: new THREE.Color('#7c3aed') },
      uColorInner: { value: new THREE.Color('#e9d5ff') },
      uSwirlSpeed: { value: 3.5 },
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
      uniform vec3 uColorOuter;
      uniform vec3 uColorInner;
      uniform float uSwirlSpeed;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float spiral = sin(ang * 5.0 + r * 12.0 - uTime * uSwirlSpeed) * 0.5 + 0.5;
        float outerRing = exp(-pow((r - 0.86) * 14.0, 2.0));
        float midRing = exp(-pow((r - 0.52) * 16.0, 2.0)) * (0.65 + 0.35 * sin(ang * 8.0 + uTime * 4.0));
        float coreGlow = exp(-r * r * 6.5) * 0.7;
        float edgeMask = 1.0 - smoothstep(0.88, 1.0, r);
        float intensity = clamp((outerRing * 1.15 + midRing * 0.85 + spiral * 0.45 * (1.0 - r) + coreGlow) * edgeMask, 0.0, 1.8);
        vec3 col = mix(uColorOuter, uColorInner, clamp(coreGlow + outerRing * 0.65, 0.0, 1.0)) * 1.5;
        gl_FragColor = vec4(col, clamp(intensity * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

/** Energy beam shader for Hook Tether & Mirage Decoy hologram flares. */
function createTetherBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#38bdf8') },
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
      uniform vec3 uColor;
      varying vec2 vUv;

      void main() {
        float edge = abs(vUv.x - 0.5) * 2.0;
        float core = exp(-edge * edge * 7.5);
        float pulse = 0.7 + 0.3 * sin(vUv.y * 28.0 - uTime * 36.0);
        float ends = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        float alpha = clamp(core * pulse * ends * uOpacity, 0.0, 1.0);
        vec3 col = mix(uColor, vec3(1.0), pow(core, 2.0)) * 1.8;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Custom open hemispherical lattice dome BufferGeometry (zero SphereGeometry primitive). */
function createAtomicDomeGeometry(radSeg = 48, ringSeg = 20): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ir = 0; ir <= ringSeg; ir++) {
    const v = ir / ringSeg; // 0 = base horizon, 1 = zenith pole
    const phi = v * (Math.PI * 0.5);
    const y = Math.sin(phi);
    const r = Math.cos(phi);

    for (let ia = 0; ia <= radSeg; ia++) {
      const u = ia / radSeg;
      const theta = u * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      positions.push(x, y, z);
      normals.push(x, y, z);
      uvs.push(u, v);
    }
  }

  for (let ir = 0; ir < ringSeg; ir++) {
    for (let ia = 0; ia < radSeg; ia++) {
      const a = ir * (radSeg + 1) + ia;
      const b = a + 1;
      const c = a + (radSeg + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Multi-layer half-map geometric cobalt-violet Atomic Magic Circle shader with hexagram & rotating rune bands. */
function createAtomicMagicCircleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uExpand: { value: 0.05 },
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
      uniform float uExpand;
      uniform float uOpacity;
      varying vec2 vUv;

      // Signed distance to a regular triangle outline of circumradius R rotated by rot
      float triOutline(vec2 p, float R, float rot) {
        float c = cos(rot);
        float s = sin(rot);
        vec2 q = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
        float a = atan(q.y, q.x);
        float seg = 2.0943951; // 2*PI/3
        float d = cos(floor(0.5 + a / seg) * seg - a) * length(q);
        return abs(d - R * 0.5);
      }

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p) / max(uExpand, 0.02);
        if (r > 1.03) discard;

        vec2 ps = p / max(uExpand, 0.02);
        float ang = atan(ps.y, ps.x);

        // Concentric arcane rings
        float ringOuter = exp(-pow((r - 0.97) * 58.0, 2.0));
        float ringOuterB = exp(-pow((r - 0.90) * 52.0, 2.0));
        float ringMidA = exp(-pow((r - 0.72) * 48.0, 2.0));
        float ringMidB = exp(-pow((r - 0.48) * 44.0, 2.0));
        float ringInner = exp(-pow((r - 0.18) * 36.0, 2.0));

        // Dual counter-rotating hexagram geometric triangles
        float tri1 = exp(-pow(triOutline(ps, 0.72, uTime * 0.28) * 52.0, 2.0)) * step(r, 0.75);
        float tri2 = exp(-pow(triOutline(ps, 0.72, uTime * 0.28 + 1.0471975) * 52.0, 2.0)) * step(r, 0.75);
        float triInner = exp(-pow(triOutline(ps, 0.45, -uTime * 0.45) * 48.0, 2.0)) * step(r, 0.48);

        // Radial geometric spokes & arcane rune glyph bands
        float spokeA = pow(abs(cos(ang * 4.0 + uTime * 0.55)), 28.0) * smoothstep(0.16, 0.25, r) * (1.0 - smoothstep(0.95, 1.0, r));
        float spokeB = pow(abs(sin(ang * 6.0 - uTime * 0.42)), 34.0) * smoothstep(0.45, 0.52, r) * (1.0 - smoothstep(0.96, 1.01, r));
        float glyphOuter = (0.5 + 0.5 * sin(ang * 42.0 + uTime * 2.4)) * exp(-pow((r - 0.82) * 24.0, 2.0));
        float glyphInner = (0.5 + 0.5 * sin(ang * 24.0 - uTime * 2.8)) * exp(-pow((r - 0.34) * 28.0, 2.0));

        float intensity =
          ringOuter * 1.55 +
          ringOuterB * 0.95 +
          ringMidA * 1.15 +
          ringMidB * 1.0 +
          ringInner * 1.25 +
          (tri1 + tri2 + triInner * 0.85) * 0.95 +
          spokeA * 0.75 +
          spokeB * 0.75 +
          glyphOuter * 0.95 +
          glyphInner * 0.75;

        vec3 cobalt = vec3(0.24, 0.78, 1.0);
        vec3 violet = vec3(0.74, 0.32, 1.0);
        vec3 coreWhite = vec3(1.15, 0.95, 1.45);
        vec3 col = mix(cobalt, violet, 0.5 + 0.5 * sin(ang * 3.0 + r * 6.0 - uTime * 1.6)) * 1.55;
        col = mix(col, coreWhite, clamp((tri1 + tri2) * 0.4 + ringOuter * 0.35, 0.0, 0.75));
        float alpha = clamp(intensity * uOpacity, 0.0, 1.0);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Hexagonal Honeycomb ("Honey Bee") Atomic Containment Barrier Dome shader. */
function createAtomicDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uOpacity: { value: 0 },
      uBuild: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;
      void main() {
        vUv = uv;
        vLocalDir = normalize(position);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlash;
      uniform float uOpacity;
      uniform float uBuild;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      varying vec3 vLocalDir;

      // Exact 2D hexagonal honeycomb distance & cell ID
      vec4 hexGrid(vec2 p) {
        const vec2 s = vec2(1.0, 1.7320508);
        vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
        vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
        return dot(h.xy, h.xy) < dot(h.zw, h.zw)
          ? vec4(h.xy, hC.xy)
          : vec4(h.zw, hC.zw + 0.5);
      }

      float hexEdgeDist(vec2 p) {
        p = abs(p);
        return 0.5 - max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
      }

      void main() {
        // Reveal dome from apex downward (or ground upward) as honeycomb barrier forms
        float buildMask = smoothstep(uBuild + 0.08, max(0.0, uBuild - 0.14), 1.0 - vUv.y);
        if (buildMask < 0.01) discard;

        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float ndv = abs(dot(n, v));
        float rim = pow(clamp(1.0 - ndv, 0.0, 1.0), 2.15);
        float horizonBand = smoothstep(0.18, 0.0, vUv.y);

        // Equirectangular / spherical honeycomb mapping with uniform aspect correction
        float lat = asin(clamp(vLocalDir.y, -1.0, 1.0));
        float lon = atan(vLocalDir.z, vLocalDir.x);
        vec2 hexUv = vec2(lon * cos(lat * 0.68), lat) * 11.5;
        vec4 hx = hexGrid(hexUv);
        float edgeD = hexEdgeDist(hx.xy);

        // Crisp glowing honeycomb cell borders + pulsing cell energy tiles
        float hexLine = smoothstep(0.065, 0.014, edgeD);
        float hexGlow = smoothstep(0.18, 0.0, edgeD) * 0.42;
        float cellHash = fract(sin(dot(hx.zw, vec2(127.1, 311.7))) * 43758.5453);
        float cellPulse = 0.5 + 0.5 * sin(uTime * 3.8 + cellHash * 6.2831 + vUv.y * 8.0);
        float activeTile = step(0.68, cellPulse * (0.6 + 0.4 * cellHash)) * 0.34;
        float buildWave = exp(-pow((1.0 - vUv.y - uBuild) * 10.0, 2.0)) * step(uBuild, 0.99);

        vec3 deepViolet = vec3(0.52, 0.14, 0.98);
        vec3 honeyMagenta = vec3(1.12, 0.36, 1.48);
        vec3 rimCobalt = vec3(0.24, 0.52, 1.42);
        vec3 coreWhite = vec3(1.45, 1.15, 1.75);

        vec3 col = mix(deepViolet, rimCobalt, rim * 0.65);
        col = mix(col, honeyMagenta, clamp(hexLine * 0.85 + activeTile, 0.0, 1.0));
        col = mix(col, coreWhite, clamp(hexLine * 0.45 + buildWave * 0.8 + uFlash * 0.65, 0.0, 0.92));

        // Readable honeycomb across entire dome + stronger Fresnel rim
        float energy =
          (hexLine * 0.82 + hexGlow + activeTile * 0.65) * (0.42 + rim * 0.72) +
          rim * 0.78 +
          horizonBand * 0.42 +
          buildWave * 0.95;
        float alpha = clamp(energy * buildMask * uOpacity, 0.0, 0.90);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Outer 3D atmospheric pressure & chromatic shockwave ripple hemisphere for multi-layer detonation depth. */
function createAtomicRippleDomeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float rim = pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), 3.4);
        float ripple = 0.5 + 0.5 * sin(vUv.y * 42.0 - uTime * 16.0);
        vec3 col = mix(vec3(0.42, 0.25, 1.1), vec3(0.32, 0.92, 1.45), ripple * 0.6 + rim * 0.4);
        float alpha = clamp((rim * 0.95 + ripple * 0.16) * uOpacity, 0.0, 0.68);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Genuine 3D sculpted LatheGeometry energy beam / pillar profile (zero flat crossed planes). */
function createAtomicColumnGeometry(
  baseRadius: number,
  waistRadius: number,
  topRadius: number,
  height: number,
  radialSegments = 24
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = t * height;
    // Narrow taut waist near caster flaring smoothly skyward
    const r =
      t < 0.2
        ? THREE.MathUtils.lerp(baseRadius, waistRadius, t / 0.2)
        : THREE.MathUtils.lerp(waistRadius, topRadius, Math.pow((t - 0.2) / 0.8, 1.45));
    pts.push(new THREE.Vector2(Math.max(0.05, r), y));
  }
  return new THREE.LatheGeometry(pts, radialSegments);
}

/** 3D volumetric cylindrical Fresnel + helical plasma column shader (readable from all 360 camera angles). */
function createAtomicVolumetricColumnMaterial(isOuterMantle = false): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        // Volumetric cylindrical core soft-edge attenuation
        float viewFacing = abs(dot(n, v));
        float volumeCore = pow(clamp(viewFacing, 0.0, 1.0), ${isOuterMantle ? '1.85' : '1.25'});
        float vertFade = smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        ${
          isOuterMantle
            ? `
        // Vertical aurora curtain ribbons rippling upward along the blast cylinder
        float curtainA = 0.5 + 0.5 * sin(vUv.x * 25.13274 + sin(vUv.y * 4.5 - uTime * 4.2) * 1.1);
        float curtainB = 0.5 + 0.5 * sin(vUv.x * 43.98229 - uTime * 2.8 + vUv.y * 3.0);
        float aurora = pow(curtainA * 0.65 + curtainB * 0.35, 1.6);
        vec3 col = mix(vec3(0.56, 0.20, 1.38), vec3(0.92, 0.78, 1.65), aurora);
        float alpha = clamp(volumeCore * (0.24 + 0.76 * aurora) * vertFade * uOpacity, 0.0, 0.82);
        `
            : `
        float verticalStreaks = 0.70 + 0.30 * sin(vUv.x * 37.6991 + sin(vUv.y * 12.0 - uTime * 15.0) * 0.8);
        vec3 col = mix(vec3(0.68, 0.32, 1.48), vec3(1.35, 1.25, 1.85), pow(viewFacing, 1.8) * verticalStreaks);
        float alpha = clamp(volumeCore * verticalStreaks * vertFade * uOpacity, 0.0, 0.95);
        `
        }
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** 3D volumetric torus plasma shockwave shader for layered radial detonation depth. */
function createAtomicShockTorusMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float fresnel = pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), 1.6);
        float veins = 0.55 + 0.45 * sin(vUv.x * 37.699 - uTime * 14.0 + vUv.y * 12.566);
        vec3 col = mix(vec3(0.62, 0.25, 1.45), vec3(0.35, 0.92, 1.65), veins * 0.65 + fresnel * 0.35);
        float alpha = clamp((0.35 + fresnel * 0.75) * veins * uOpacity, 0.0, 0.88);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

const ATOMIC_RING_COUNT = 4;
const ATOMIC_LIGHTNING_POOL = 6;
const ATOMIC_DEBRIS_POOL = 14;
const ATOMIC_PUFF_POOL = 16;
const ATOMIC_DOMAIN_PILLAR_COUNT = 6;

const ATOMIC_RING_CONFIGS: ReadonlyArray<{
  radius: number;
  height: number;
  tiltX: number;
  tiltZ: number;
  spinSpeed: number;
}> = [
  { radius: 2.8, height: 1.05, tiltX: 0.22, tiltZ: -0.14, spinSpeed: 1.85 },
  { radius: 4.1, height: 1.85, tiltX: -0.34, tiltZ: 0.26, spinSpeed: -2.35 },
  { radius: 5.4, height: 2.55, tiltX: 0.42, tiltZ: 0.18, spinSpeed: 2.9 },
  { radius: 6.7, height: 1.55, tiltX: -0.18, tiltZ: -0.38, spinSpeed: -1.5 },
];

const ATOMIC_DOMAIN_PILLAR_LAYOUT: ReadonlyArray<{ angle: number; dist: number; scale: number }> = [
  { angle: 0.35, dist: 46, scale: 0.62 },
  { angle: 1.45, dist: 72, scale: 0.78 },
  { angle: 2.48, dist: 54, scale: 0.58 },
  { angle: 3.55, dist: 86, scale: 0.82 },
  { angle: 4.62, dist: 62, scale: 0.66 },
  { angle: 5.58, dist: 96, scale: 0.75 },
];

/** Curved open cylindrical ribbon band for tilted rotating arcane rune rings (zero primitives). */
function createAtomicRuneBandGeometry(segments = 48, halfHeight = 0.24): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const theta = u * Math.PI * 2;
    const x = Math.cos(theta);
    const z = Math.sin(theta);
    positions.push(x, -halfHeight, z);
    uvs.push(u, 0);
    positions.push(x, halfHeight, z);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/** Glowing scrolling arcane rune-glyph ring band shader. */
function createAtomicRuneBandMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uIntensity: { value: 1.0 },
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
      uniform float uIntensity;
      varying vec2 vUv;

      float hash11(float p) {
        return fract(sin(p * 127.1) * 43758.5453);
      }

      void main() {
        float yEdge = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
        float borderLine = exp(-pow((vUv.y - 0.12) * 32.0, 2.0)) + exp(-pow((vUv.y - 0.88) * 32.0, 2.0));

        // Procedural glowing arcane glyph ticks scrolling along the ring band
        float cell = floor(vUv.x * 48.0 + uTime * 3.5);
        float localX = fract(vUv.x * 48.0 + uTime * 3.5);
        float glyphSeed = hash11(cell);
        float glyphV = smoothstep(0.24, 0.34, vUv.y) * smoothstep(0.76, 0.66, vUv.y);
        float glyphBar = step(0.2, localX) * step(localX, 0.78) * step(0.32, glyphSeed);
        float glyphSlash = exp(-pow(((localX - 0.5) - (vUv.y - 0.5) * (glyphSeed > 0.5 ? 1.2 : -1.2)) * 12.0, 2.0));
        float glyph = glyphV * (glyphBar * 0.55 + glyphSlash * 0.95);

        float signal = borderLine * 1.15 + glyph * 1.25;
        vec3 violet = vec3(0.72, 0.3, 1.35);
        vec3 cyan = vec3(0.35, 0.88, 1.5);
        vec3 col = mix(violet, cyan, 0.4 + 0.4 * sin(vUv.x * 18.84 - uTime * 4.0)) * uIntensity;
        col += vec3(0.95, 0.95, 1.5) * glyphSlash * glyphV * 0.6;
        float alpha = clamp(signal * yEdge * uOpacity, 0.0, 1.0);
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Radial glowing seismic ground crack shader beneath the caster during charging & detonation. */
function createGroundCrackMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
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
      uniform float uProgress;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;

        float ang = atan(p.y, p.x);
        // Jagged radial fracture spokes warped slightly by sinusoidal ridges
        float warp = sin(r * 16.0 + ang * 3.0) * 0.14 + cos(r * 28.0 - ang * 5.0) * 0.06;
        float crackA = pow(abs(cos((ang + warp) * 5.0)), 38.0);
        float crackB = pow(abs(sin((ang - warp * 1.3) * 7.0 + 0.6)), 46.0) * 0.8;
        float reach = smoothstep(uProgress + 0.06, max(0.01, uProgress - 0.15), r);
        float centerGlow = exp(-r * r * 14.0) * 0.7;

        float cracks = (crackA + crackB) * smoothstep(0.05, 0.18, r) * (1.0 - smoothstep(0.75, 1.0, r));
        float pulse = 0.8 + 0.2 * sin(uTime * 10.0 - r * 14.0);
        float mask = (cracks * reach + centerGlow * uProgress) * pulse;

        vec3 col = mix(vec3(0.68, 0.22, 1.35), vec3(1.4, 0.92, 1.85), clamp(cracks * 1.2 + centerGlow, 0.0, 1.0));
        float alpha = clamp(mask * uOpacity, 0.0, 1.0);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Volumetric 3D forked plasma lightning TubeGeometry (solid volume from all camera angles). */
function createLightningArcGeometry(segments = 12): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const v = i / segments;
    const taper = Math.sin(v * Math.PI);
    const jitterX = i === 0 || i === segments ? 0 : Math.sin(i * 4.7) * 0.44 * taper;
    const jitterZ = i === 0 || i === segments ? 0 : Math.cos(i * 6.3) * 0.36 * taper;
    pts.push(new THREE.Vector3(jitterX, v * 4.8, jitterZ));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, segments * 2, 0.065, 5, false);
}

/** Crackling electric violet-white plasma lightning shader. */
function createLightningArcMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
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

      void main() {
        float core = 1.0 - abs(vUv.x - 0.5) * 2.0;
        core = pow(clamp(core, 0.0, 1.0), 1.6);
        float tipFade = smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        float flicker = 0.65 + 0.35 * sin(uTime * 48.0 + vUv.y * 18.0);
        vec3 col = mix(vec3(0.68, 0.32, 1.55), vec3(1.6, 1.9, 2.4), core);
        gl_FragColor = vec4(col, clamp(core * tipFade * flicker * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

/** Angular faceted rock-crystal debris shard BufferGeometry (custom vertices, zero primitives). */
function createDebrisShardGeometry(): THREE.BufferGeometry {
  const verts = new Float32Array([
    0.0, 0.22, 0.0,
    -0.13, 0.03, 0.11,
    0.15, 0.01, 0.09,
    0.09, -0.02, -0.14,
    -0.12, 0.02, -0.1,
    0.01, -0.19, 0.02,
  ]);
  const idx = [
    0, 1, 2,
    0, 2, 3,
    0, 3, 4,
    0, 4, 1,
    5, 2, 1,
    5, 3, 2,
    5, 4, 3,
    5, 1, 4,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export const CombatVFX = forwardRef<CombatVFXHandle, CombatVFXProps>(
  (
    {
      enemiesRef,
      playerPosRef,
      shieldActive = false,
      windstepActive = false,
      reducedEffects,
      getGroundHeightFn = getGroundHeight,
      onDamageNumber,
      onHitBossAt,
    },
    ref
  ) => {
    const { camera } = useThree();
    const cameraRef = useRef(camera);
    cameraRef.current = camera;

    const enemiesLatestRef = useRef(enemiesRef);
    enemiesLatestRef.current = enemiesRef;
    const groundHeightRef = useRef(getGroundHeightFn);
    groundHeightRef.current = getGroundHeightFn;
    const resolveGroundY = (x: number, z: number) => groundHeightRef.current(x, z);
    const onDamageLatestRef = useRef(onDamageNumber);
    onDamageLatestRef.current = onDamageNumber;
    const onHitBossLatestRef = useRef(onHitBossAt);
    onHitBossLatestRef.current = onHitBossAt;

    const sparkMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const burstMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const shockwaveGroupRefs = useRef<Array<THREE.Group | null>>([]);
    const lanceGroupRefs = useRef<Array<THREE.Group | null>>([]);
    const cleaveMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const flameSpiralMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const igrisArrowGroupRefs = useRef<Array<THREE.Group | null>>([]);
    const igrisFurnaceMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const igrisFurnaceCoreMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const igrisFurnaceDomeMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const igrisFurnaceSpiralMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const igrisFurnaceScorchMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const igrisArrowBuilds = useMemo(
      () => Array.from({ length: IGRIS_ARROW_POOL_SIZE }, () => buildSculptedGreatarrowGroup(1.35)),
      []
    );
    const zoneGroupRefs = useRef<Array<THREE.Group | null>>([]);
    const tetherMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const auraGroupRef = useRef<THREE.Group | null>(null);
    const shieldRing1Ref = useRef<THREE.Mesh | null>(null);
    const shieldRing2Ref = useRef<THREE.Mesh | null>(null);
    const windRingRef = useRef<THREE.Mesh | null>(null);
    const isMobileGpu = useMemo(
      () =>
        typeof window !== 'undefined' &&
        ((window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
          /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)),
      []
    );
    const useReducedFx = Boolean(reducedEffects ?? isMobileGpu);
    const activeLightningLimit = useReducedFx ? 3 : ATOMIC_LIGHTNING_POOL;
    const activeDebrisLimit = useReducedFx ? 7 : ATOMIC_DEBRIS_POOL;
    const activePuffLimit = useReducedFx ? 8 : ATOMIC_PUFF_POOL;
    const activeDomainPillarLimit = useReducedFx ? 3 : ATOMIC_DOMAIN_PILLAR_COUNT;

    const atomicGroupRef = useRef<THREE.Group | null>(null);
    const atomicLightRef = useRef<THREE.PointLight | null>(null);
    const atomicProjRef = useRef(new THREE.Vector3());
    const atomicCircleMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicScorchMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicGroundSealMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicVoidCoreMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicVoidShellMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicSkyCircleMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicCrackMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicDomeMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicRippleDomeMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicShockTorusMeshRef = useRef<THREE.Mesh | null>(null);
    const atomicShockRing2MeshRef = useRef<THREE.Mesh | null>(null);
    const atomicPillarGroupRef = useRef<THREE.Group | null>(null);
    const atomicRuneRingRefs = useRef<Array<THREE.Mesh | null>>([]);
    const atomicLightningRefs = useRef<Array<THREE.Mesh | null>>([]);
    const atomicDebrisRefs = useRef<Array<THREE.Mesh | null>>([]);
    const atomicPuffRefs = useRef<Array<THREE.Mesh | null>>([]);
    const atomicDomainPillarRefs = useRef<Array<THREE.Group | null>>([]);
    const heroSlashMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const sonicConeGroupRefs = useRef<Array<THREE.Group | null>>([]);
    const dustMeshRefs = useRef<Array<THREE.Mesh | null>>([]);

    const heroSlashesRef = useRef<HeroSlashSlot[]>(
      Array.from({ length: HERO_SLASH_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 0.26,
        pos: new THREE.Vector3(),
        yaw: 0,
        roll: 0,
        scale: 1,
        color: new THREE.Color('#38bdf8'),
      }))
    );

    const sonicConesRef = useRef<SonicConeSlot[]>(
      Array.from({ length: SONIC_CONE_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 0.34,
        pos: new THREE.Vector3(),
        yaw: 0,
        color: new THREE.Color('#38bdf8'),
      }))
    );

    const dustRef = useRef<DustSlot[]>(
      Array.from({ length: DUST_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 0.44,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: 1,
      }))
    );

    const atomicDebrisSeeds = useMemo(
      () =>
        Array.from({ length: ATOMIC_DEBRIS_POOL }, (_, i) => ({
          angle: (i / ATOMIC_DEBRIS_POOL) * Math.PI * 2 + (i % 3) * 0.27,
          radius: 2.2 + (i % 5) * 1.35,
          liftSpeed: 0.75 + (i % 4) * 0.38,
          spinX: 1.4 + (i % 3) * 0.9,
          spinY: 1.9 + (i % 4) * 0.7,
          scale: 0.75 + (i % 4) * 0.35,
        })),
      []
    );

    const atomicPuffSeeds = useMemo(
      () =>
        Array.from({ length: ATOMIC_PUFF_POOL }, (_, i) => ({
          angle: (i / ATOMIC_PUFF_POOL) * Math.PI * 2 + (i % 2) * 0.19,
          startR: 2.2 + (i % 3) * 1.4,
          endR: 22 + (i % 4) * 6.5,
          peakY: 3.6 + (i % 4) * 2.2,
          baseScale: 2.6 + (i % 3) * 1.15,
          delay: (i % 4) * 0.045,
          spin: (i % 2 === 0 ? 1 : -1) * (0.8 + (i % 3) * 0.35),
        })),
      []
    );

    const atomicStateRef = useRef<{
      phase: 'idle' | 'charging' | 'domain' | 'reverting';
      origin: THREE.Vector3;
      chargeElapsed: number;
      chargeDuration: number;
      domainRemaining: number;
      detonateAge: number;
      revertElapsed: number;
      revertDuration: number;
      tickAccum: number;
      sparkAccum: number;
      domainPulseAccum: number;
      wave2Fired: boolean;
      wave3Fired: boolean;
      power: number;
    }>({
      phase: 'idle',
      origin: new THREE.Vector3(),
      chargeElapsed: 0,
      chargeDuration: 4.0,
      domainRemaining: 0,
      detonateAge: 0,
      revertElapsed: 0,
      revertDuration: 3.0,
      tickAccum: 0,
      sparkAccum: 0,
      domainPulseAccum: 0,
      wave2Fired: false,
      wave3Fired: false,
      power: 280,
    });

    const sparksRef = useRef<SparkSlot[]>(
      Array.from({ length: SPARK_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 0.28,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        color: new THREE.Color('#67e8f9'),
        scale: 1,
        gravity: 18,
      }))
    );

    const burstsRef = useRef<BurstSlot[]>(
      Array.from({ length: BURST_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 0.22,
        pos: new THREE.Vector3(),
        color: new THREE.Color('#fef08a'),
        maxScale: 1.8,
      }))
    );

    const shockwavesRef = useRef<ShockwaveSlot[]>(
      Array.from({ length: SHOCKWAVE_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 0.5,
        pos: new THREE.Vector3(),
        color: new THREE.Color('#fde047'),
        maxRadius: 4.4,
      }))
    );

    const fireLancesRef = useRef<FireLanceSlot[]>(
      Array.from({ length: FIRE_LANCE_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 1.35,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        power: 38,
        trailAccum: 0,
      }))
    );

    const cleaveWavesRef = useRef<CleaveWaveSlot[]>(
      Array.from({ length: CLEAVE_WAVE_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 0.44,
        pos: new THREE.Vector3(),
        dir: new THREE.Vector3(0, 0, 1),
        yaw: 0,
        power: 44,
        hitBoss: false,
        hitEnemyIds: new Set<string>(),
      }))
    );

    const flameSpiralsRef = useRef<FlameSpiralSlot[]>(
      Array.from({ length: FLAME_SPIRAL_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 1.15,
        pos: new THREE.Vector3(),
        radius: 4.5,
        hpFraction: 0.25,
        sparkAccum: 0,
        hitBoss: false,
        hitEnemyIds: new Set<string>(),
      }))
    );

    const igrisArrowsRef = useRef<IgrisArrowSlot[]>(
      Array.from({ length: IGRIS_ARROW_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 2.2,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        power: 240,
        charge01: 1,
        trailAccum: 0,
      }))
    );

    const igrisFurnacesRef = useRef<IgrisFurnaceSlot[]>(
      Array.from({ length: IGRIS_FURNACE_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 11.2,
        pos: new THREE.Vector3(),
        radius: 12,
        charge01: 1,
        sparkAccum: 0,
        waveAccum: 0,
      }))
    );

    const zonesRef = useRef<ZoneSlot[]>(
      Array.from({ length: ZONE_POOL_SIZE }, () => ({
        active: false,
        kind: 'gravity',
        life: 0,
        maxLife: 3.2,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        power: 0,
        tickAccum: 0,
        hitBoss: false,
      }))
    );

    const tethersRef = useRef<TetherSlot[]>(
      Array.from({ length: TETHER_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 0.28,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
      }))
    );

    const slamsRef = useRef<DelayedSlamSlot[]>(
      Array.from({ length: SLAM_POOL_SIZE }, () => ({
        active: false,
        timer: 0,
        power: 36,
      }))
    );

    const {
      sparkGeo,
      burstGeo,
      burstMaterials,
      shockRingGeo,
      shockDiscGeo,
      shockFlareGeo,
      lancePlaneGeo,
      lanceMaterial,
      cleaveGeo,
      cleaveMaterials,
      flameSpiralGeo,
      flameSpiralMaterials,
      igrisFurnaceGeo,
      igrisFurnaceMaterials,
      igrisFurnaceCoreMaterials,
      igrisFurnaceDomeGeo,
      igrisFurnaceDomeMaterials,
      igrisSpiralGeo,
      igrisSpiralMaterials,
      igrisScorchGeo,
      igrisScorchMaterials,
      zoneGeo,
      zoneMaterials,
      decoyHologramGeo,
      tetherGeo,
      tetherMaterials,
      auraRingGeo,
      atomicCircleGeo,
      atomicCircleMat,
      atomicSkyCircleMat,
      atomicScorchTex,
      atomicSealTex,
      atomicScorchGeo,
      atomicScorchMat,
      atomicGroundSealGeo,
      atomicGroundSealMat,
      atomicVoidCoreGeo,
      atomicVoidCoreMat,
      atomicVoidShellMat,
      atomicPuffGeo,
      atomicPuffMat,
      atomicDomeGeo,
      atomicDomeMat,
      atomicRippleDomeMat,
      atomicBeamCoreGeo,
      atomicBeamMantleGeo,
      atomicDomainPillarGeo,
      atomicBeamCoreMat,
      atomicBeamMantleMat,
      atomicDomainPillarMat,
      atomicShockTorusGeo,
      atomicShockTorusMat,
      atomicRuneBandGeo,
      atomicRuneBandMat,
      atomicCrackGeo,
      atomicCrackMat,
      atomicLightningGeo,
      atomicLightningMat,
      atomicDebrisGeo,
      atomicDebrisMat,
      heroSlashGeo,
      heroSlashMaterials,
      sonicConeGeo,
      sonicConeMaterials,
      sonicRingGeo,
      dustGeo,
      dustMaterials,
    } = useMemo(() => {
      const sg = new THREE.OctahedronGeometry(0.08, 0);
      sg.scale(0.38, 2.4, 0.38);
      const bg = new THREE.PlaneGeometry(1.4, 1.4);
      const bmats = Array.from({ length: BURST_POOL_SIZE }, () => createStarburstMaterial());
      const srg = new THREE.RingGeometry(0.65, 1.0, 40);
      const sdg = new THREE.CircleGeometry(0.95, 36);
      const sfg = new THREE.PlaneGeometry(1.3, 2.7);
      sfg.translate(0, 1.35, 0);

      const lpg = new THREE.PlaneGeometry(0.75, 2.8);
      const lm = createFireLanceMaterial();

      const cg = createCrescentArcGeometry(0.7, 2.1, Math.PI * 0.9, 36);
      const cmats = Array.from({ length: CLEAVE_WAVE_POOL_SIZE }, () => {
        const m = createAnimeSlashMaterial();
        m.uniforms.uColorCore.value.set('#fef08a');
        m.uniforms.uColorEdge.value.set('#dc2626');
        return m;
      });
      const fsg = createFlameSpiralGeometry(3, 64, 0.55, 2.65, 4.1, 2.5);
      const fsmats = Array.from({ length: FLAME_SPIRAL_POOL_SIZE }, () =>
        createFlameSpiralMaterial()
      );
      const ifg = createAtomicColumnGeometry(0.68, 0.42, 1.48, 1.0, 44);
      const ifmats = Array.from({ length: IGRIS_FURNACE_POOL_SIZE }, () =>
        createIgrisFurnaceMaterial(false)
      );
      const ifCoreMats = Array.from({ length: IGRIS_FURNACE_POOL_SIZE }, () =>
        createIgrisFurnaceMaterial(true)
      );
      const ifDomeGeo = new THREE.SphereGeometry(1, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.56);
      const ifDomeMats = Array.from({ length: IGRIS_FURNACE_POOL_SIZE }, () =>
        createIgrisDomeMaterial()
      );
      const isg = createFlameSpiralGeometry(4, 72, 0.44, 1.38, 1.0, 2.35);
      const ismats = Array.from({ length: IGRIS_FURNACE_POOL_SIZE }, () =>
        createFlameSpiralMaterial()
      );

      const zg = new THREE.PlaneGeometry(12, 12);
      const zmats = Array.from({ length: ZONE_POOL_SIZE }, () => createRuneZoneMaterial());
      const dhg = new THREE.PlaneGeometry(1.2, 2.2);
      dhg.translate(0, 1.15, 0);

      const tg = new THREE.PlaneGeometry(0.55, 1.0);
      const tmats = Array.from({ length: TETHER_POOL_SIZE }, () => createTetherBeamMaterial());

      const arg = new THREE.RingGeometry(0.92, 1.06, 40);

      const acg = new THREE.CircleGeometry(ATOMIC_DOMAIN_RADIUS, 96);
      const acm = createAtomicMagicCircleMaterial();
      const ascm = createAtomicMagicCircleMaterial();
      const scorchTex = createDarkScorchCraterTexture(1024);
      const iscGeo = new THREE.CircleGeometry(1, 48);
      const iscMats = Array.from({ length: IGRIS_FURNACE_POOL_SIZE }, () =>
        createIgrisCraterMaterial(scorchTex)
      );
      const sealTex = createCrispMagicSealTexture(1024);
      const ascrG = new THREE.CircleGeometry(48, 48);
      const ascrM = new THREE.MeshBasicMaterial({
        map: scorchTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.NormalBlending,
      });
      const agsG = new THREE.PlaneGeometry(1, 1);
      const agsM = new THREE.MeshBasicMaterial({
        map: sealTex,
        color: '#e9d5ff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const avcG = new THREE.IcosahedronGeometry(1.0, 2);
      const avcM = new THREE.MeshBasicMaterial({
        color: '#04010a',
        transparent: true,
        opacity: 0.97,
        depthWrite: true,
        blending: THREE.NormalBlending,
      });
      const avsM = new THREE.MeshBasicMaterial({
        color: '#a855f7',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        toneMapped: false,
      });
      const apfG = new THREE.IcosahedronGeometry(1.0, 1);
      const apfM = new THREE.MeshStandardMaterial({
        color: '#110724',
        emissive: '#6d28d9',
        emissiveIntensity: 0.65,
        roughness: 0.85,
        metalness: 0.05,
        flatShading: true,
        transparent: true,
        opacity: 0.94,
      });
      const adg = createAtomicDomeGeometry(48, 20);
      const adm = createAtomicDomeMaterial();
      const ardm = createAtomicRippleDomeMaterial();
      const abcg = createAtomicColumnGeometry(1.1, 1.55, 4.4, 480, isMobileGpu ? 18 : 28);
      const abmg = createAtomicColumnGeometry(2.05, 2.95, 8.6, 480, isMobileGpu ? 18 : 28);
      const adpg = createAtomicColumnGeometry(0.75, 0.45, 1.35, 118, isMobileGpu ? 12 : 20);
      const abcm = createAtomicVolumetricColumnMaterial(false);
      const abmm = createAtomicVolumetricColumnMaterial(true);
      const adpm = createAtomicVolumetricColumnMaterial(true);
      const astg = new THREE.TorusGeometry(1.0, 0.115, 12, isMobileGpu ? 36 : 56);
      const astm = createAtomicShockTorusMaterial();
      const arbg = createAtomicRuneBandGeometry(48, 0.24);
      const arbm = createAtomicRuneBandMaterial();
      const ackg = new THREE.CircleGeometry(14, 48);
      const ackm = createGroundCrackMaterial();
      const alg = createLightningArcGeometry(12);
      const alm = createLightningArcMaterial();
      const adbg = createDebrisShardGeometry();
      const adbm = new THREE.MeshStandardMaterial({
        color: '#2b1d4a',
        emissive: '#7c3aed',
        emissiveIntensity: 0.9,
        roughness: 0.45,
        metalness: 0.25,
        transparent: true,
        opacity: 0.95,
      });

      const hsg = createCrescentArcGeometry(0.65, 1.85, Math.PI * 0.94, 36);
      const hsm = Array.from({ length: HERO_SLASH_POOL_SIZE }, () => createAnimeSlashMaterial());
      const scg = new THREE.PlaneGeometry(1.25, 6.4);
      scg.translate(0, 3.2, 0);
      const scm = Array.from({ length: SONIC_CONE_POOL_SIZE }, () => createSonicConeMaterial());
      const srg2 = new THREE.RingGeometry(0.45, 0.72, 32);
      const dpg = new THREE.PlaneGeometry(1.25, 1.25);
      const dpm = Array.from({ length: DUST_POOL_SIZE }, () => createDustPuffMaterial());

      return {
        sparkGeo: sg,
        burstGeo: bg,
        burstMaterials: bmats,
        shockRingGeo: srg,
        shockDiscGeo: sdg,
        shockFlareGeo: sfg,
        lancePlaneGeo: lpg,
        lanceMaterial: lm,
        cleaveGeo: cg,
        cleaveMaterials: cmats,
        flameSpiralGeo: fsg,
        flameSpiralMaterials: fsmats,
        igrisFurnaceGeo: ifg,
        igrisFurnaceMaterials: ifmats,
        igrisFurnaceCoreMaterials: ifCoreMats,
        igrisFurnaceDomeGeo: ifDomeGeo,
        igrisFurnaceDomeMaterials: ifDomeMats,
        igrisSpiralGeo: isg,
        igrisSpiralMaterials: ismats,
        igrisScorchGeo: iscGeo,
        igrisScorchMaterials: iscMats,
        zoneGeo: zg,
        zoneMaterials: zmats,
        decoyHologramGeo: dhg,
        tetherGeo: tg,
        tetherMaterials: tmats,
        auraRingGeo: arg,
        atomicCircleGeo: acg,
        atomicCircleMat: acm,
        atomicSkyCircleMat: ascm,
        atomicScorchTex: scorchTex,
        atomicSealTex: sealTex,
        atomicScorchGeo: ascrG,
        atomicScorchMat: ascrM,
        atomicGroundSealGeo: agsG,
        atomicGroundSealMat: agsM,
        atomicVoidCoreGeo: avcG,
        atomicVoidCoreMat: avcM,
        atomicVoidShellMat: avsM,
        atomicPuffGeo: apfG,
        atomicPuffMat: apfM,
        atomicDomeGeo: adg,
        atomicDomeMat: adm,
        atomicRippleDomeMat: ardm,
        atomicBeamCoreGeo: abcg,
        atomicBeamMantleGeo: abmg,
        atomicDomainPillarGeo: adpg,
        atomicBeamCoreMat: abcm,
        atomicBeamMantleMat: abmm,
        atomicDomainPillarMat: adpm,
        atomicShockTorusGeo: astg,
        atomicShockTorusMat: astm,
        atomicRuneBandGeo: arbg,
        atomicRuneBandMat: arbm,
        atomicCrackGeo: ackg,
        atomicCrackMat: ackm,
        atomicLightningGeo: alg,
        atomicLightningMat: alm,
        atomicDebrisGeo: adbg,
        atomicDebrisMat: adbm,
        heroSlashGeo: hsg,
        heroSlashMaterials: hsm,
        sonicConeGeo: scg,
        sonicConeMaterials: scm,
        sonicRingGeo: srg2,
        dustGeo: dpg,
        dustMaterials: dpm,
      };
    }, []);

    useEffect(() => {
      return () => {
        sparkGeo.dispose();
        burstGeo.dispose();
        for (const m of burstMaterials) m.dispose();
        shockRingGeo.dispose();
        shockDiscGeo.dispose();
        shockFlareGeo.dispose();
        lancePlaneGeo.dispose();
        lanceMaterial.dispose();
        cleaveGeo.dispose();
        for (const m of cleaveMaterials) m.dispose();
        flameSpiralGeo.dispose();
        for (const m of flameSpiralMaterials) m.dispose();
        igrisFurnaceGeo.dispose();
        for (const m of igrisFurnaceMaterials) m.dispose();
        for (const m of igrisFurnaceCoreMaterials) m.dispose();
        igrisFurnaceDomeGeo.dispose();
        for (const m of igrisFurnaceDomeMaterials) m.dispose();
        igrisSpiralGeo.dispose();
        for (const m of igrisSpiralMaterials) m.dispose();
        igrisScorchGeo.dispose();
        for (const m of igrisScorchMaterials) m.dispose();
        for (const ab of igrisArrowBuilds) ab.dispose();
        zoneGeo.dispose();
        for (const m of zoneMaterials) m.dispose();
        decoyHologramGeo.dispose();
        tetherGeo.dispose();
        for (const m of tetherMaterials) m.dispose();
        auraRingGeo.dispose();
        atomicCircleGeo.dispose();
        atomicCircleMat.dispose();
        atomicSkyCircleMat.dispose();
        atomicScorchTex.dispose();
        atomicSealTex.dispose();
        atomicScorchGeo.dispose();
        atomicScorchMat.dispose();
        atomicGroundSealGeo.dispose();
        atomicGroundSealMat.dispose();
        atomicVoidCoreGeo.dispose();
        atomicVoidCoreMat.dispose();
        atomicVoidShellMat.dispose();
        atomicPuffGeo.dispose();
        atomicPuffMat.dispose();
        atomicDomeGeo.dispose();
        atomicDomeMat.dispose();
        atomicRippleDomeMat.dispose();
        atomicBeamCoreGeo.dispose();
        atomicBeamMantleGeo.dispose();
        atomicDomainPillarGeo.dispose();
        atomicBeamCoreMat.dispose();
        atomicBeamMantleMat.dispose();
        atomicDomainPillarMat.dispose();
        atomicShockTorusGeo.dispose();
        atomicShockTorusMat.dispose();
        atomicRuneBandGeo.dispose();
        atomicRuneBandMat.dispose();
        atomicCrackGeo.dispose();
        atomicCrackMat.dispose();
        atomicLightningGeo.dispose();
        atomicLightningMat.dispose();
        atomicDebrisGeo.dispose();
        atomicDebrisMat.dispose();
        heroSlashGeo.dispose();
        for (const m of heroSlashMaterials) m.dispose();
        sonicConeGeo.dispose();
        for (const m of sonicConeMaterials) m.dispose();
        sonicRingGeo.dispose();
        dustGeo.dispose();
        for (const m of dustMaterials) m.dispose();
        resetAtomicEnvState();
      };
    }, [
      sparkGeo,
      burstGeo,
      burstMaterials,
      shockRingGeo,
      shockDiscGeo,
      shockFlareGeo,
      lancePlaneGeo,
      lanceMaterial,
      cleaveGeo,
      cleaveMaterials,
      flameSpiralGeo,
      flameSpiralMaterials,
      igrisFurnaceGeo,
      igrisFurnaceMaterials,
      igrisFurnaceCoreMaterials,
      igrisFurnaceDomeGeo,
      igrisFurnaceDomeMaterials,
      igrisSpiralGeo,
      igrisSpiralMaterials,
      igrisScorchGeo,
      igrisScorchMaterials,
      igrisArrowBuilds,
      zoneGeo,
      zoneMaterials,
      decoyHologramGeo,
      tetherGeo,
      tetherMaterials,
      auraRingGeo,
      atomicCircleGeo,
      atomicCircleMat,
      atomicSkyCircleMat,
      atomicScorchTex,
      atomicSealTex,
      atomicScorchGeo,
      atomicScorchMat,
      atomicGroundSealGeo,
      atomicGroundSealMat,
      atomicVoidCoreGeo,
      atomicVoidCoreMat,
      atomicVoidShellMat,
      atomicPuffGeo,
      atomicPuffMat,
      atomicDomeGeo,
      atomicDomeMat,
      atomicRippleDomeMat,
      atomicBeamCoreGeo,
      atomicBeamMantleGeo,
      atomicDomainPillarGeo,
      atomicBeamCoreMat,
      atomicBeamMantleMat,
      atomicDomainPillarMat,
      atomicShockTorusGeo,
      atomicShockTorusMat,
      atomicRuneBandGeo,
      atomicRuneBandMat,
      atomicCrackGeo,
      atomicCrackMat,
      atomicLightningGeo,
      atomicLightningMat,
      atomicDebrisGeo,
      atomicDebrisMat,
      heroSlashGeo,
      heroSlashMaterials,
      sonicConeGeo,
      sonicConeMaterials,
      sonicRingGeo,
      dustGeo,
      dustMaterials,
    ]);

    const tempLook = useRef(new THREE.Vector3());
    const projVecRef = useRef(new THREE.Vector3());
    const tempUp = useRef(new THREE.Vector3(0, 1, 0));
    const tempDir = useRef(new THREE.Vector3());
    const tempQuat = useRef(new THREE.Quaternion());
    const windTrailAccumRef = useRef(0);

    const emitHitImpact = useCallback(
      (pos: Vec3, dirX: number, dirZ: number, colorHex: string, isFinisher: boolean) => {
        const count = isFinisher ? 22 : 12;
        let spawned = 0;
        for (const slot of sparksRef.current) {
          if (slot.active) continue;
          slot.active = true;
          slot.maxLife = isFinisher ? 0.42 : 0.28;
          slot.life = slot.maxLife;
          slot.gravity = 18;
          slot.pos.set(pos.x, pos.y + 0.78 + (Math.random() - 0.5) * 0.45, pos.z);
          const spread = (Math.random() - 0.5) * 2.4;
          const speed = (isFinisher ? 12.2 : 8.2) + Math.random() * 5.2;
          slot.vel.set(
            (dirX + spread * 0.7) * speed,
            3.2 + Math.random() * (isFinisher ? 6.2 : 3.8),
            (dirZ + spread * 0.7) * speed
          );
          slot.color.set(spawned % 3 === 0 ? '#fef9c3' : colorHex);
          slot.scale = isFinisher ? 1.55 : 1.1;
          spawned++;
          if (spawned >= count) break;
        }

        for (const burst of burstsRef.current) {
          if (burst.active) continue;
          burst.active = true;
          burst.maxLife = isFinisher ? 0.32 : 0.22;
          burst.life = burst.maxLife;
          burst.pos.set(pos.x, pos.y + 0.9, pos.z);
          burst.color.set(isFinisher ? '#fef08a' : colorHex);
          burst.maxScale = isFinisher ? 3.1 : 1.9;
          break;
        }
      },
      []
    );

    const emitSlashSpark = useCallback(
      (
        pos: Vec3,
        velDirX: number,
        velDirY: number,
        velDirZ: number,
        colorHex = '#67e8f9',
        count = 2
      ) => {
        let spawned = 0;
        for (const slot of sparksRef.current) {
          if (slot.active) continue;
          slot.active = true;
          slot.maxLife = 0.24 + Math.random() * 0.16;
          slot.life = slot.maxLife;
          slot.gravity = 8.5;
          slot.pos.set(
            pos.x + (Math.random() - 0.5) * 0.18,
            pos.y + (Math.random() - 0.5) * 0.18,
            pos.z + (Math.random() - 0.5) * 0.18
          );
          slot.vel.set(
            velDirX * 2.4 + (Math.random() - 0.5) * 3.4,
            velDirY * 2.4 + 1.2 + Math.random() * 2.4,
            velDirZ * 2.4 + (Math.random() - 0.5) * 3.4
          );
          slot.color.set(spawned === 0 ? '#fef9c3' : colorHex);
          slot.scale = 0.76;
          spawned++;
          if (spawned >= count) break;
        }
      },
      []
    );

    const emitDeathShatter = useCallback((pos: Vec3) => {
      let spawned = 0;
      for (const slot of sparksRef.current) {
        if (slot.active) continue;
        slot.active = true;
        slot.maxLife = 0.52 + Math.random() * 0.26;
        slot.life = slot.maxLife;
        const isDarkAsh = spawned % 3 === 0;
        slot.gravity = isDarkAsh ? 14 : -4.5;
        slot.pos.set(
          pos.x + (Math.random() - 0.5) * 0.75,
          pos.y + 0.25 + Math.random() * 1.15,
          pos.z + (Math.random() - 0.5) * 0.75
        );
        const angle = Math.random() * Math.PI * 2;
        const radSpeed = 2.5 + Math.random() * 5.2;
        slot.vel.set(
          Math.cos(angle) * radSpeed,
          (isDarkAsh ? 3.0 : 2.2) + Math.random() * 4.5,
          Math.sin(angle) * radSpeed
        );
        slot.color.set(isDarkAsh ? '#1e293b' : spawned % 2 === 0 ? '#67e8f9' : '#f8fafc');
        slot.scale = isDarkAsh ? 1.35 : 0.95;
        spawned++;
        if (spawned >= 22) break;
      }

      for (const burst of burstsRef.current) {
        if (burst.active) continue;
        burst.active = true;
        burst.maxLife = 0.32;
        burst.life = burst.maxLife;
        burst.pos.set(pos.x, pos.y + 0.9, pos.z);
        burst.color.set('#38bdf8');
        burst.maxScale = 2.6;
        break;
      }
    }, []);

    const emitShockwave = useCallback((pos: Vec3, colorHex = '#fde047', maxRadius = 4.6) => {
      for (const sw of shockwavesRef.current) {
        if (sw.active) continue;
        sw.active = true;
        sw.maxLife = 0.48;
        sw.life = sw.maxLife;
        sw.pos.set(pos.x, resolveGroundY(pos.x, pos.z) + 0.09, pos.z);
        sw.color.set(colorHex);
        sw.maxRadius = maxRadius;
        break;
      }
    }, []);

    const emitDamagePopup = useCallback((pos: Vec3, amount: number, isFinisher: boolean) => {
      const cb = onDamageLatestRef.current;
      if (!cb) return;
      projVecRef.current.set(pos.x, pos.y + 1.55, pos.z).project(cameraRef.current);
      if (projVecRef.current.z < 1) {
        cb({
          x: (projVecRef.current.x * 0.5 + 0.5) * 100,
          y: (-projVecRef.current.y * 0.5 + 0.5) * 100,
          amount,
          isFinisher,
          comboStep: isFinisher ? 4 : 1,
        });
      }
    }, []);

    const damageEnemy = useCallback(
      (
        enemy: EnemyDomainState,
        rawDamage: number,
        dirX: number,
        dirZ: number,
        knockback: number,
        colorHex: string,
        isFinisher: boolean
      ) => {
        const dmg = Math.max(1, Math.round(rawDamage));
        const res = applyEnemyDamage(
          enemy,
          dmg,
          dirX,
          dirZ,
          knockback,
          isFinisher ? 0.34 : 0.24
        );
        if (!res.damaged) return;
        emitHitImpact(enemy.position, dirX, dirZ, colorHex, isFinisher);
        if (res.killed) {
          emitDeathShatter(enemy.position);
        }
        emitDamagePopup(enemy.position, dmg, isFinisher);
      },
      [emitHitImpact, emitDeathShatter, emitDamagePopup]
    );

    const damageRadiusAt = useCallback(
      (
        center: Vec3,
        radius: number,
        damage: number,
        knockback: number,
        colorHex: string,
        label: string,
        isCrit: boolean
      ) => {
        const enemies = enemiesLatestRef.current?.current;
        if (enemies) {
          for (const enemy of enemies) {
            if (!enemy.alive || enemy.hp <= 0) continue;
            const hitbox = getEnemyHitboxRadius(enemy.species);
            const dx = enemy.position.x - center.x;
            const dz = enemy.position.z - center.z;
            const dist = Math.hypot(dx, dz);
            if (dist <= radius + hitbox) {
              const inv = dist > 0.001 ? 1 / dist : 0;
              const nx = dist > 0.001 ? dx * inv : 0;
              const nz = dist > 0.001 ? dz * inv : 1;
              damageEnemy(enemy, damage, nx, nz, knockback, colorHex, isCrit);
            }
          }
        }
        onHitBossLatestRef.current?.(center, radius + 1.2, Math.round(damage), label, isCrit);
      },
      [damageEnemy]
    );

    const findBestTargetInCone = useCallback(
      (origin: Vec3, fwdX: number, fwdZ: number, maxRange: number, minCos: number) => {
        const enemies = enemiesLatestRef.current?.current;
        if (!enemies) return null;
        let best: EnemyDomainState | null = null;
        let bestScore = Infinity;
        for (const enemy of enemies) {
          if (!enemy.alive || enemy.hp <= 0) continue;
          const dx = enemy.position.x - origin.x;
          const dz = enemy.position.z - origin.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.2 || dist > maxRange) continue;
          const cos = (dx * fwdX + dz * fwdZ) / dist;
          if (cos < minCos) continue;
          const score = dist * (1.35 - cos * 0.45);
          if (score < bestScore) {
            bestScore = score;
            best = enemy;
          }
        }
        return best;
      },
      []
    );

    useImperativeHandle(
      ref,
      () => ({
        spawnHitImpact: emitHitImpact,
        spawnSlashSpark(pos, velDirX, velDirY, velDirZ, colorHex = '#67e8f9') {
          emitSlashSpark(pos, velDirX, velDirY, velDirZ, colorHex, 2);
        },
        spawnDeathShatter: emitDeathShatter,
        spawnFinisherShockwave(pos) {
          emitShockwave(pos, '#fde047', 4.6);
        },
        spawnShockwave: emitShockwave,

        castIgnisBolt(origin, yaw, power, searingMult = 1) {
          playSpellCastSound('fire');
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          const lockedTarget = findBestTargetInCone(origin, fwdX, fwdZ, 30, 0.74);

          const startPos = new THREE.Vector3(
            origin.x + fwdX * 0.9,
            origin.y + 1.18,
            origin.z + fwdZ * 0.9
          );

          let dirX = fwdX;
          let dirY = -0.02;
          let dirZ = fwdZ;
          if (lockedTarget) {
            const tx = lockedTarget.position.x - startPos.x;
            const ty = lockedTarget.position.y + 0.95 - startPos.y;
            const tz = lockedTarget.position.z - startPos.z;
            const len = Math.hypot(tx, ty, tz) || 1;
            dirX = tx / len;
            dirY = ty / len;
            dirZ = tz / len;
          }

          emitShockwave(origin, '#f97316', 2.4);
          emitSlashSpark(startPos, -dirX, 0.6, -dirZ, '#fef08a', 6);

          for (const slot of fireLancesRef.current) {
            if (slot.active) continue;
            slot.active = true;
            slot.maxLife = 1.35;
            slot.life = slot.maxLife;
            slot.pos.copy(startPos);
            slot.vel.set(dirX * 34, dirY * 34, dirZ * 34);
            slot.power = Math.round(power * searingMult);
            slot.trailAccum = 0;
            break;
          }
        },

        castCrimsonCleave(origin, yaw, power, searingMult = 1) {
          playSpellCastSound('slash');
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          emitShockwave(origin, '#dc2626', 3.1);

          for (const wave of cleaveWavesRef.current) {
            if (wave.active) continue;
            wave.active = true;
            wave.maxLife = 0.44;
            wave.life = wave.maxLife;
            wave.pos.set(origin.x + fwdX * 1.1, origin.y + 1.05, origin.z + fwdZ * 1.1);
            wave.dir.set(fwdX, 0, fwdZ);
            wave.yaw = yaw;
            wave.power = Math.round(power * searingMult);
            wave.hitBoss = false;
            wave.hitEnemyIds.clear();
            break;
          }
        },

        castBlazeNova(origin, power, searingMult = 1) {
          playSpellExplosionSound(1.3);
          const finalDmg = Math.round(power * searingMult);
          emitShockwave(origin, '#f43f5e', 8.2);
          emitShockwave(origin, '#fde047', 5.4);
          emitHitImpact(origin, 0, 1, '#fb7185', true);

          for (let k = 0; k < 28; k++) {
            const ang = (k / 28) * Math.PI * 2;
            emitSlashSpark(
              { x: origin.x, y: origin.y + 0.9, z: origin.z },
              Math.cos(ang) * 4.5,
              1.6 + Math.random() * 2.2,
              Math.sin(ang) * 4.5,
              k % 2 === 0 ? '#f43f5e' : '#fbbf24',
              1
            );
          }
          damageRadiusAt(origin, 7.8, finalDmg, 11.5, '#f43f5e', 'Blaze Nova', true);
        },

        castFlameSpiral(origin, yaw, hpFraction = 0.25) {
          playSpellCastSound('fire');
          playSpellExplosionSound(1.1);
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          const lockedTarget = findBestTargetInCone(origin, fwdX, fwdZ, 28, 0.35);
          const tx = lockedTarget ? lockedTarget.position.x : origin.x + fwdX * 6.0;
          const tz = lockedTarget ? lockedTarget.position.z : origin.z + fwdZ * 6.0;
          const ty = resolveGroundY(tx, tz) + 0.08;

          emitShockwave({ x: tx, y: ty, z: tz }, '#f97316', 5.4);
          emitShockwave({ x: tx, y: ty, z: tz }, '#fde047', 3.4);
          emitHitImpact({ x: tx, y: ty + 0.8, z: tz }, fwdX, fwdZ, '#fb923c', true);

          for (let k = 0; k < 22; k++) {
            const ang = (k / 22) * Math.PI * 2;
            emitSlashSpark(
              { x: tx + Math.cos(ang) * 1.1, y: ty + 0.4, z: tz + Math.sin(ang) * 1.1 },
              Math.cos(ang + 1.1) * 3.8,
              3.2 + Math.random() * 2.6,
              Math.sin(ang + 1.1) * 3.8,
              k % 2 === 0 ? '#f97316' : '#fef08a',
              1
            );
          }

          for (const spiral of flameSpiralsRef.current) {
            if (spiral.active) continue;
            spiral.active = true;
            spiral.maxLife = 1.15;
            spiral.life = spiral.maxLife;
            spiral.pos.set(tx, ty, tz);
            spiral.radius = 4.6;
            spiral.hpFraction = hpFraction;
            spiral.sparkAccum = 0;
            spiral.hitBoss = false;
            spiral.hitEnemyIds.clear();
            break;
          }
        },

        castIgrisWrathArrow(origin, dir, power, charge01, searingMult = 1, muzzlePos) {
          const c = Math.max(0, Math.min(1, charge01));
          playIgrisReleaseSound();
          const len = Math.hypot(dir.x, dir.y, dir.z) || 1;
          const dx = dir.x / len;
          const dy = dir.y / len;
          const dz = dir.z / len;
          const speed = 58 + c * 32;
          // Single-blow obliteration against the Colossus & arena waves
          const finalPower = Math.max(Math.round(power * (18 + c * 28) * searingMult), 9999);

          const hasMuzzle = muzzlePos && (muzzlePos.x !== 0 || muzzlePos.y !== 0 || muzzlePos.z !== 0);
          const startX = hasMuzzle ? muzzlePos.x + dx * 0.45 : origin.x + dx * 1.15;
          const startY = hasMuzzle ? muzzlePos.y + dy * 0.45 : origin.y + 1.45 + dy * 1.15;
          const startZ = hasMuzzle ? muzzlePos.z + dz * 0.45 : origin.z + dz * 1.15;

          emitShockwave(origin, '#ef4444', 4.6 + c * 2.8);
          emitShockwave(origin, '#fde047', 2.8 + c * 1.8);
          for (let k = 0; k < 20; k++) {
            const a = (k / 20) * Math.PI * 2;
            emitSlashSpark(
              { x: startX, y: startY, z: startZ },
              Math.cos(a) * 4.5 - dx * 5.5,
              1.0 + Math.random() * 2.6,
              Math.sin(a) * 4.5 - dz * 5.5,
              k % 2 === 0 ? '#ef4444' : '#fde047',
              1
            );
          }

          for (const slot of igrisArrowsRef.current) {
            if (slot.active) continue;
            slot.active = true;
            slot.maxLife = 2.4;
            slot.life = slot.maxLife;
            slot.pos.set(startX, startY, startZ);
            slot.vel.set(dx * speed, dy * speed, dz * speed);
            slot.power = finalPower;
            slot.charge01 = c;
            slot.trailAccum = 0;
            break;
          }
        },

        castTitanSurge(origin, yaw, power, searingMult = 1) {
          playSpellCastSound('dash');
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          emitShockwave(origin, '#ea580c', 3.0);
          emitSlashSpark(
            { x: origin.x, y: origin.y + 0.9, z: origin.z },
            -fwdX * 3.5,
            1.4,
            -fwdZ * 3.5,
            '#fdba74',
            10
          );

          for (const slam of slamsRef.current) {
            if (slam.active) continue;
            slam.active = true;
            slam.timer = 0.22;
            slam.power = Math.round(power * searingMult);
            break;
          }
        },

        castSearingBrand(origin, yaw, power) {
          playSpellCastSound('fire');
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          emitShockwave(origin, '#f59e0b', 4.8);

          const enemies = enemiesLatestRef.current?.current;
          if (enemies) {
            for (const enemy of enemies) {
              if (!enemy.alive || enemy.hp <= 0) continue;
              const dx = enemy.position.x - origin.x;
              const dz = enemy.position.z - origin.z;
              const dist = Math.hypot(dx, dz);
              if (dist > 11.5 || dist < 0.01) continue;
              const cos = (dx * fwdX + dz * fwdZ) / dist;
              if (cos > 0.35) {
                emitShockwave(enemy.position, '#f59e0b', 2.4);
                damageEnemy(enemy, power, dx / dist, dz / dist, 3.0, '#fde047', false);
              }
            }
          }
          onHitBossLatestRef.current?.(origin, 11.5, Math.round(power), 'Searing Brand', false);
        },

        castGravitySnare(origin, yaw, power) {
          playSpellCastSound('gravity');
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          const target = findBestTargetInCone(origin, fwdX, fwdZ, 12, 0.45);
          const gx = target ? target.position.x : origin.x + fwdX * 5.2;
          const gz = target ? target.position.z : origin.z + fwdZ * 5.2;
          const gy = resolveGroundY(gx, gz) + 0.12;
          const gPos = { x: gx, y: gy, z: gz };
          emitShockwave(gPos, '#7c3aed', 5.5);

          for (const z of zonesRef.current) {
            if (z.active) continue;
            z.active = true;
            z.kind = 'gravity';
            z.maxLife = 3.2;
            z.life = z.maxLife;
            z.pos.set(gx, gy, gz);
            z.vel.set(0, 0, 0);
            z.power = power;
            z.tickAccum = 0;
            z.hitBoss = false;
            break;
          }
        },

        castHookTether(origin, yaw, power) {
          playSpellCastSound('dash');
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          const target = findBestTargetInCone(origin, fwdX, fwdZ, 17, 0.55);

          const startPos = { x: origin.x + fwdX * 0.7, y: origin.y + 1.15, z: origin.z + fwdZ * 0.7 };
          const endPos = target
            ? { x: target.position.x, y: target.position.y + 0.9, z: target.position.z }
            : { x: origin.x + fwdX * 12, y: origin.y + 1.0, z: origin.z + fwdZ * 12 };

          for (const t of tethersRef.current) {
            if (t.active) continue;
            t.active = true;
            t.maxLife = 0.28;
            t.life = t.maxLife;
            t.start.set(startPos.x, startPos.y, startPos.z);
            t.end.set(endPos.x, endPos.y, endPos.z);
            break;
          }

          if (target) {
            const pullX = origin.x + fwdX * 1.9;
            const pullZ = origin.z + fwdZ * 1.9;
            target.position.x = THREE.MathUtils.lerp(target.position.x, pullX, 0.85);
            target.position.z = THREE.MathUtils.lerp(target.position.z, pullZ, 0.85);
            target.position.y = resolveGroundY(target.position.x, target.position.z);
            emitShockwave(target.position, '#38bdf8', 2.8);
            damageEnemy(target, power, -fwdX, -fwdZ, 1.0, '#38bdf8', false);
          } else {
            emitShockwave(endPos, '#38bdf8', 2.2);
            onHitBossLatestRef.current?.(origin, 14, Math.round(power), 'Hook Tether', false);
          }
        },

        castMendPulse(origin) {
          playSpellCastSound('heal');
          emitShockwave(origin, '#10b981', 4.4);
          emitHitImpact(origin, 0, 1, '#6ee7b7', false);
          for (let k = 0; k < 18; k++) {
            const ang = (k / 18) * Math.PI * 2;
            emitSlashSpark(
              {
                x: origin.x + Math.cos(ang) * 0.95,
                y: origin.y + 0.35,
                z: origin.z + Math.sin(ang) * 0.95,
              },
              Math.cos(ang) * 0.4,
              2.6 + Math.random() * 1.6,
              Math.sin(ang) * 0.4,
              '#6ee7b7',
              1
            );
          }
        },

        castSanctuaryDome(origin, durationSec = 8) {
          playSpellCastSound('shield');
          const gy = resolveGroundY(origin.x, origin.z) + 0.1;
          emitShockwave(origin, '#6366f1', 5.8);
          for (const z of zonesRef.current) {
            if (z.active) continue;
            z.active = true;
            z.kind = 'sanctuary';
            z.maxLife = durationSec;
            z.life = durationSec;
            z.pos.set(origin.x, gy, origin.z);
            z.vel.set(0, 0, 0);
            z.power = 0;
            z.tickAccum = 0;
            z.hitBoss = false;
            break;
          }
        },

        castMirageDecoy(origin, yaw, durationSec = 5.5) {
          playSpellCastSound('dash');
          const fwdX = Math.sin(yaw);
          const fwdZ = Math.cos(yaw);
          const gy = resolveGroundY(origin.x, origin.z) + 0.1;
          emitShockwave(origin, '#d946ef', 2.8);
          for (const z of zonesRef.current) {
            if (z.active) continue;
            z.active = true;
            z.kind = 'decoy';
            z.maxLife = durationSec;
            z.life = durationSec;
            z.pos.set(origin.x + fwdX * 1.2, gy, origin.z + fwdZ * 1.2);
            z.vel.set(fwdX * 3.8, 0, fwdZ * 3.8);
            z.power = 0;
            z.tickAccum = 0;
            z.hitBoss = false;
            break;
          }
        },

        castPulseWave(origin, radius, power, knockback, colorHex, sound = 'shield') {
          playSpellCastSound(sound);
          emitShockwave(origin, colorHex, radius);
          emitHitImpact(origin, 0, 1, colorHex, power > 0);
          if (power > 0 || knockback > 0) {
            damageRadiusAt(origin, radius, power, knockback, colorHex, 'Spell Counter', false);
          }
        },

        castAtomicCharge(origin, chargeDuration = 4.0) {
          const gy = resolveGroundY(origin.x, origin.z) + 0.16;
          const at = atomicStateRef.current;
          at.phase = 'charging';
          at.origin.set(origin.x, gy, origin.z);
          at.chargeElapsed = 0;
          at.chargeDuration = Math.max(0.5, chargeDuration);
          at.domainRemaining = 0;
          at.detonateAge = 0;
          at.revertElapsed = 0;
          at.revertDuration = 3.0;
          at.tickAccum = 0;
          at.sparkAccum = 0;
          at.domainPulseAccum = 0;
          at.wave2Fired = false;
          at.wave3Fired = false;
          at.power = 280;
          emitShockwave(origin, '#38bdf8', 7.5);
          emitShockwave(origin, '#a855f7', 4.5);
        },

        detonateAtomicBoom(origin, power, searingMult = 1) {
          playAtomicExplosionSound();
          const finalPower = Math.round(power * searingMult);
          const gy = resolveGroundY(origin.x, origin.z) + 0.16;
          const at = atomicStateRef.current;
          at.phase = 'domain';
          at.origin.set(origin.x, gy, origin.z);
          at.chargeElapsed = at.chargeDuration;
          at.domainRemaining = 35.0; // stays alive until startAtomicRevert or clearAtomicDomain
          at.detonateAge = 0;
          at.revertElapsed = 0;
          at.tickAccum = 0;
          at.sparkAccum = 0;
          at.domainPulseAccum = 0;
          at.wave2Fired = false;
          at.wave3Fired = false;
          at.power = finalPower;

          emitShockwave(origin, '#e0f2fe', 46);
          emitShockwave(origin, '#a855f7', 28);
          emitHitImpact(origin, 0, 1, '#c084fc', true);

          const sparkCount = isMobileGpu ? 22 : 44;
          for (let k = 0; k < sparkCount; k++) {
            const ang = (k / sparkCount) * Math.PI * 2;
            emitSlashSpark(
              { x: origin.x, y: origin.y + 1.1, z: origin.z },
              Math.cos(ang) * 8.5,
              2.4 + Math.random() * 5.0,
              Math.sin(ang) * 8.5,
              k % 2 === 0 ? '#38bdf8' : '#c084fc',
              1
            );
          }

          // Half-map 480m radius total obliteration: every enemy & boss in range is eradicated instantaneously
          const enemies = enemiesLatestRef.current?.current;
          if (enemies) {
            for (const enemy of enemies) {
              if (!enemy.alive || enemy.hp <= 0) continue;
              const hitbox = getEnemyHitboxRadius(enemy.species);
              const dx = enemy.position.x - origin.x;
              const dz = enemy.position.z - origin.z;
              const dist = Math.hypot(dx, dz);
              if (dist <= ATOMIC_DOMAIN_RADIUS + hitbox) {
                const inv = dist > 0.001 ? 1 / dist : 0;
                const nx = dist > 0.001 ? dx * inv : 0;
                const nz = dist > 0.001 ? dz * inv : 1;
                const obliterateDmg = Math.max(finalPower, Math.ceil(enemy.hp + 9999));
                damageEnemy(enemy, obliterateDmg, nx, nz, 18.0, '#c084fc', true);
              }
            }
          }
          onHitBossLatestRef.current?.(
            origin,
            ATOMIC_DOMAIN_RADIUS + 1.2,
            Math.max(finalPower, 999999),
            'I Am Atomic · OBLITERATED',
            true
          );
        },

        startAtomicRevert(durationSec = 3.0) {
          const at = atomicStateRef.current;
          if (at.phase === 'idle') return;
          at.phase = 'reverting';
          at.revertElapsed = 0;
          at.revertDuration = Math.max(0.25, durationSec);
        },

        clearAtomicDomain() {
          const at = atomicStateRef.current;
          at.phase = 'idle';
          at.domainRemaining = 0;
          at.revertElapsed = 0;
          resetAtomicEnvState();
        },

        spawnFlashSlash(pos, yaw, rollRad, colorHex = '#38bdf8', scale = 1.55) {
          for (const slot of heroSlashesRef.current) {
            if (slot.active) continue;
            slot.active = true;
            slot.maxLife = 0.26;
            slot.life = slot.maxLife;
            slot.pos.set(
              pos.x + Math.sin(yaw) * 0.85,
              pos.y + 1.05,
              pos.z + Math.cos(yaw) * 0.85
            );
            slot.yaw = yaw;
            slot.roll = rollRad;
            slot.scale = scale;
            slot.color.set(colorHex);
            break;
          }
        },

        spawnFlashThrustBeam(pos, yaw, colorHex = '#38bdf8') {
          emitShockwave(pos, colorHex, 3.8);
          for (const slot of sonicConesRef.current) {
            if (slot.active) continue;
            slot.active = true;
            slot.maxLife = 0.34;
            slot.life = slot.maxLife;
            slot.pos.set(
              pos.x + Math.sin(yaw) * 0.75,
              pos.y + 1.02,
              pos.z + Math.cos(yaw) * 0.75
            );
            slot.yaw = yaw;
            slot.color.set(colorHex);
            break;
          }
        },

        spawnGroundDust(pos, dirX, dirZ, count = 4) {
          let spawned = 0;
          const gy = resolveGroundY(pos.x, pos.z);
          for (const d of dustRef.current) {
            if (d.active) continue;
            d.active = true;
            d.maxLife = 0.38 + Math.random() * 0.14;
            d.life = d.maxLife;
            const spreadAngle = (Math.random() - 0.5) * 1.8;
            const vx = dirX * Math.cos(spreadAngle) - dirZ * Math.sin(spreadAngle);
            const vz = dirX * Math.sin(spreadAngle) + dirZ * Math.cos(spreadAngle);
            d.pos.set(
              pos.x + (Math.random() - 0.5) * 0.55,
              gy + 0.32 + Math.random() * 0.25,
              pos.z + (Math.random() - 0.5) * 0.55
            );
            d.vel.set(vx * (1.8 + Math.random() * 1.6), 0.7 + Math.random() * 0.8, vz * (1.8 + Math.random() * 1.6));
            d.scale = 0.75 + Math.random() * 0.55;
            spawned++;
            if (spawned >= count) break;
          }
        },
      }),
      [
        emitHitImpact,
        emitSlashSpark,
        emitDeathShatter,
        emitShockwave,
        damageEnemy,
        damageRadiusAt,
        findBestTargetInCone,
      ]
    );

    useFrame(({ camera: activeCam, clock }, delta) => {
      cameraRef.current = activeCam;
      const dt = Math.min(delta, 0.05);
      const tNow = clock.elapsedTime;
      lanceMaterial.uniforms.uTime.value = tNow;

      // Update pooled sparks
      for (let i = 0; i < SPARK_POOL_SIZE; i++) {
        const slot = sparksRef.current[i];
        const mesh = sparkMeshRefs.current[i];
        if (!mesh) continue;
        if (!slot.active) {
          mesh.visible = false;
          continue;
        }
        slot.life -= dt;
        if (slot.life <= 0) {
          slot.active = false;
          mesh.visible = false;
          continue;
        }
        slot.vel.y -= slot.gravity * dt;
        slot.pos.addScaledVector(slot.vel, dt);
        const t = slot.life / slot.maxLife;
        mesh.visible = true;
        mesh.position.copy(slot.pos);
        tempLook.current.copy(slot.pos).add(slot.vel);
        mesh.lookAt(tempLook.current);
        mesh.rotateX(Math.PI / 2);
        mesh.scale.setScalar(slot.scale * (0.4 + 0.85 * t));
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.color.copy(slot.color);
        mat.opacity = Math.min(1, t * 1.45);
      }

      // Update pooled starburst hit flashes
      for (let i = 0; i < BURST_POOL_SIZE; i++) {
        const burst = burstsRef.current[i];
        const mesh = burstMeshRefs.current[i];
        if (!mesh) continue;
        if (!burst.active) {
          mesh.visible = false;
          continue;
        }
        burst.life -= dt;
        if (burst.life <= 0) {
          burst.active = false;
          mesh.visible = false;
          continue;
        }
        const p = 1 - burst.life / burst.maxLife;
        mesh.visible = true;
        mesh.position.copy(burst.pos);
        mesh.lookAt(activeCam.position);
        mesh.scale.setScalar(0.5 + p * burst.maxScale);
        const mat = burstMaterials[i];
        mat.uniforms.uColor.value.copy(burst.color);
        mat.uniforms.uOpacity.value = Math.max(0, 1.0 - p);
      }

      // Update pooled ground shockwaves (Ring + Disc + Crossed Vertical Shader Flare)
      for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
        const sw = shockwavesRef.current[i];
        const group = shockwaveGroupRefs.current[i];
        if (!group) continue;
        if (!sw.active) {
          group.visible = false;
          continue;
        }
        sw.life -= dt;
        if (sw.life <= 0) {
          sw.active = false;
          group.visible = false;
          continue;
        }
        const p = 1 - sw.life / sw.maxLife;
        group.visible = true;
        group.position.copy(sw.pos);

        const ringMesh = group.children[0] as THREE.Mesh | undefined;
        const discMesh = group.children[1] as THREE.Mesh | undefined;
        const flareA = group.children[2] as THREE.Mesh | undefined;
        const flareB = group.children[3] as THREE.Mesh | undefined;

        if (ringMesh) {
          const s = 0.6 + p * sw.maxRadius;
          ringMesh.scale.set(s, s, 1);
          const rm = ringMesh.material as THREE.MeshBasicMaterial;
          rm.color.copy(sw.color);
          rm.opacity = (1 - p) * 0.92;
        }
        if (discMesh) {
          const s = 0.4 + p * (sw.maxRadius * 0.72);
          discMesh.scale.set(s, s, 1);
          const dm = discMesh.material as THREE.MeshBasicMaterial;
          dm.color.copy(sw.color);
          dm.opacity = (1 - p) * 0.34;
        }
        const flareOpacity = Math.max(0, (1 - p * 1.35) * 0.52);
        const flareScaleXZ = 0.65 + p * 1.45;
        const flareScaleY = 0.4 + (1 - p) * 1.1;
        for (const fm of [flareA, flareB]) {
          if (!fm) continue;
          fm.scale.set(flareScaleXZ, flareScaleY, flareScaleXZ);
          (fm.material as THREE.MeshBasicMaterial).color.copy(sw.color);
          (fm.material as THREE.MeshBasicMaterial).opacity = flareOpacity;
        }
      }

      // Update pooled Ignis Bolt Fire Lances
      const enemies = enemiesLatestRef.current?.current;
      for (let i = 0; i < FIRE_LANCE_POOL_SIZE; i++) {
        const slot = fireLancesRef.current[i];
        const grp = lanceGroupRefs.current[i];
        if (!grp) continue;
        if (!slot.active) {
          grp.visible = false;
          continue;
        }

        slot.life -= dt;
        slot.pos.addScaledVector(slot.vel, dt);
        slot.trailAccum += dt;
        if (slot.trailAccum >= 0.022) {
          slot.trailAccum = 0;
          emitSlashSpark(
            slot.pos,
            -slot.vel.x * 0.08,
            0.7,
            -slot.vel.z * 0.08,
            Math.random() > 0.4 ? '#f97316' : '#fef08a',
            2
          );
        }

        let detonated = slot.life <= 0;
        const groundY = resolveGroundY(slot.pos.x, slot.pos.z);
        if (!detonated && slot.pos.y <= groundY + 0.18) {
          slot.pos.y = groundY + 0.2;
          detonated = true;
        }

        if (!detonated && enemies) {
          for (const enemy of enemies) {
            if (!enemy.alive || enemy.hp <= 0) continue;
            const hitbox = getEnemyHitboxRadius(enemy.species);
            const dx = enemy.position.x - slot.pos.x;
            const dy = enemy.position.y + 0.95 - slot.pos.y;
            const dz = enemy.position.z - slot.pos.z;
            if (dx * dx + dz * dz <= (1.2 + hitbox) * (1.2 + hitbox) && Math.abs(dy) < 2.2) {
              detonated = true;
              break;
            }
          }
        }

        if (
          !detonated &&
          onHitBossLatestRef.current?.(slot.pos, 2.3, slot.power, 'Ignis Bolt', true)
        ) {
          detonated = true;
          slot.power = Math.round(slot.power * 0.45); // still allow nearby mob splash
        }

        if (detonated) {
          slot.active = false;
          grp.visible = false;
          playSpellExplosionSound(1.0);
          emitShockwave(slot.pos, '#f97316', 4.2);
          emitHitImpact(slot.pos, 0, 1, '#f97316', true);
          for (let k = 0; k < 14; k++) {
            const a = (k / 14) * Math.PI * 2;
            emitSlashSpark(
              slot.pos,
              Math.cos(a) * 3.4,
              1.8 + Math.random() * 2,
              Math.sin(a) * 3.4,
              k % 2 === 0 ? '#f97316' : '#fef08a',
              1
            );
          }
          damageRadiusAt(slot.pos, 3.0, slot.power, 8.5, '#f97316', 'Ignis Bolt', true);
          continue;
        }

        grp.visible = true;
        grp.position.copy(slot.pos);
        tempDir.current.copy(slot.vel).normalize();
        tempQuat.current.setFromUnitVectors(tempUp.current, tempDir.current);
        grp.quaternion.copy(tempQuat.current);
      }

      // Update pooled Crimson Cleave waves
      for (let i = 0; i < CLEAVE_WAVE_POOL_SIZE; i++) {
        const wave = cleaveWavesRef.current[i];
        const mesh = cleaveMeshRefs.current[i];
        if (!mesh) continue;
        if (!wave.active) {
          mesh.visible = false;
          continue;
        }
        wave.life -= dt;
        if (wave.life <= 0) {
          wave.active = false;
          mesh.visible = false;
          continue;
        }

        wave.pos.addScaledVector(wave.dir, 24 * dt);
        wave.pos.y = resolveGroundY(wave.pos.x, wave.pos.z) + 1.05;

        const p = 1 - wave.life / wave.maxLife;
        mesh.visible = true;
        mesh.position.copy(wave.pos);
        mesh.rotation.set(Math.PI * 0.5 - 0.22, wave.yaw, -Math.PI * 0.5);
        const s = 1.65 + p * 1.15;
        mesh.scale.set(s, s, s);
        const mat = cleaveMaterials[i];
        mat.uniforms.uTime.value = tNow;
        mat.uniforms.uOpacity.value = Math.max(0, (1 - p * p) * 0.95);

        emitSlashSpark(wave.pos, -wave.dir.x, 0.5, -wave.dir.z, '#f87171', 1);

        if (enemies) {
          for (const enemy of enemies) {
            if (!enemy.alive || enemy.hp <= 0 || wave.hitEnemyIds.has(enemy.id)) continue;
            const hitbox = getEnemyHitboxRadius(enemy.species);
            const d = Math.hypot(
              enemy.position.x - wave.pos.x,
              enemy.position.z - wave.pos.z
            );
            if (d <= 2.65 + hitbox) {
              wave.hitEnemyIds.add(enemy.id);
              damageEnemy(
                enemy,
                wave.power,
                wave.dir.x,
                wave.dir.z,
                9.2,
                '#dc2626',
                true
              );
            }
          }
        }
        if (
          !wave.hitBoss &&
          onHitBossLatestRef.current?.(wave.pos, 3.0, wave.power, 'Crimson Cleave', true)
        ) {
          wave.hitBoss = true;
        }
      }

      // Update pooled Three.js Flame Spiral vortices (-25% Max HP per target)
      for (let i = 0; i < FLAME_SPIRAL_POOL_SIZE; i++) {
        const spiral = flameSpiralsRef.current[i];
        const mesh = flameSpiralMeshRefs.current[i];
        if (!mesh) continue;
        if (!spiral.active) {
          mesh.visible = false;
          continue;
        }
        spiral.life -= dt;
        if (spiral.life <= 0) {
          spiral.active = false;
          mesh.visible = false;
          continue;
        }

        const progress = 1 - spiral.life / spiral.maxLife;
        const fadeIn = Math.min(1, progress * 7.5);
        const fadeOut = Math.pow(Math.max(0, 1 - Math.max(0, progress - 0.55) / 0.45), 1.4);
        const sScale = 0.72 + Math.sin(Math.min(1, progress * 1.4) * Math.PI * 0.5) * 0.52;

        mesh.visible = true;
        mesh.position.copy(spiral.pos);
        mesh.rotation.y += dt * 7.8;
        mesh.scale.set(sScale, 0.85 + progress * 0.35, sScale);

        const mat = flameSpiralMaterials[i];
        mat.uniforms.uTime.value = tNow;
        mat.uniforms.uProgress.value = progress;
        mat.uniforms.uOpacity.value = Math.min(fadeIn, fadeOut) * 1.05;

        spiral.sparkAccum += dt;
        if (spiral.sparkAccum >= 0.055) {
          spiral.sparkAccum -= 0.055;
          const ang = Math.random() * Math.PI * 2;
          const r = 0.8 + Math.random() * 1.9;
          emitSlashSpark(
            {
              x: spiral.pos.x + Math.cos(ang) * r,
              y: spiral.pos.y + 0.5 + Math.random() * 2.0,
              z: spiral.pos.z + Math.sin(ang) * r,
            },
            -Math.sin(ang) * 2.8,
            3.6 + Math.random() * 2.4,
            Math.cos(ang) * 2.8,
            Math.random() > 0.4 ? '#fb923c' : '#fef08a',
            1
          );
        }

        const enemies = enemiesLatestRef.current?.current;
        if (enemies) {
          for (const enemy of enemies) {
            if (!enemy.alive || enemy.hp <= 0 || spiral.hitEnemyIds.has(enemy.id)) continue;
            const hitbox = getEnemyHitboxRadius(enemy.species);
            const dx = enemy.position.x - spiral.pos.x;
            const dz = enemy.position.z - spiral.pos.z;
            const dist = Math.hypot(dx, dz);
            if (dist <= spiral.radius + hitbox) {
              spiral.hitEnemyIds.add(enemy.id);
              const inv = dist > 0.001 ? 1 / dist : 0;
              const pctDamage = Math.max(1, Math.round(enemy.maxHp * spiral.hpFraction));
              damageEnemy(
                enemy,
                pctDamage,
                dx * inv,
                dz * inv,
                8.8,
                '#fb923c',
                true
              );
            }
          }
        }
        if (
          !spiral.hitBoss &&
          onHitBossLatestRef.current?.(
            spiral.pos,
            spiral.radius + 1.0,
            1,
            'Flame Spiral',
            true,
            spiral.hpFraction
          )
        ) {
          spiral.hitBoss = true;
        }
      }

      // Update pooled Igris Wrath Flame Arrows
      const fwdZAxis = tempUp.current.set(0, 0, 1);
      for (let i = 0; i < IGRIS_ARROW_POOL_SIZE; i++) {
        const slot = igrisArrowsRef.current[i];
        const grp = igrisArrowGroupRefs.current[i];
        if (!grp) continue;
        if (!slot.active) {
          grp.visible = false;
          continue;
        }

        slot.life -= dt;
        slot.pos.addScaledVector(slot.vel, dt);
        slot.trailAccum += dt;
        if (slot.trailAccum >= 0.012) {
          slot.trailAccum = 0;
          emitSlashSpark(
            slot.pos,
            -slot.vel.x * 0.08 + (Math.random() - 0.5) * 3.5,
            1.2 + Math.random() * 2.4,
            -slot.vel.z * 0.08 + (Math.random() - 0.5) * 3.5,
            Math.random() > 0.35 ? '#ef4444' : '#fde047',
            3
          );
        }

        let detonated = slot.life <= 0;
        const groundY = resolveGroundY(slot.pos.x, slot.pos.z);
        if (!detonated && slot.pos.y <= groundY + 0.35) {
          slot.pos.y = groundY + 0.1;
          detonated = true;
        }

        if (!detonated && enemies) {
          for (const enemy of enemies) {
            if (!enemy.alive || enemy.hp <= 0) continue;
            const hitbox = getEnemyHitboxRadius(enemy.species);
            const hitCenterY = enemy.position.y + (enemy.species === 'colossus' ? 4.2 : 1.0);
            const vertTol = enemy.species === 'colossus' ? 9.5 : 2.6;
            const dx = enemy.position.x - slot.pos.x;
            const dy = hitCenterY - slot.pos.y;
            const dz = enemy.position.z - slot.pos.z;
            if (dx * dx + dz * dz <= (2.2 + hitbox) * (2.2 + hitbox) && Math.abs(dy) < vertTol) {
              detonated = true;
              break;
            }
          }
        }

        if (
          !detonated &&
          onHitBossLatestRef.current?.(slot.pos, 3.6, slot.power, 'Igris Wrath', true)
        ) {
          detonated = true;
        }

        if (detonated) {
          slot.active = false;
          grp.visible = false;
          const blastY = resolveGroundY(slot.pos.x, slot.pos.z) + 0.08;
          const blastRadius = 15.0 + slot.charge01 * 11.0;
          playIgrisFurnaceExplosionSound(Math.max(0.65, slot.charge01));
          emitShockwave({ x: slot.pos.x, y: blastY, z: slot.pos.z }, '#ef4444', blastRadius * 1.45);
          emitShockwave({ x: slot.pos.x, y: blastY, z: slot.pos.z }, '#fb923c', blastRadius * 1.05);
          emitShockwave({ x: slot.pos.x, y: blastY, z: slot.pos.z }, '#fef08a', blastRadius * 0.72);
          emitHitImpact({ x: slot.pos.x, y: blastY + 2.2, z: slot.pos.z }, 0, 1, '#ef4444', true);

          for (let k = 0; k < 44; k++) {
            const a = (k / 44) * Math.PI * 2;
            const spd = 6.5 + Math.random() * 11.5 * (0.65 + slot.charge01);
            emitSlashSpark(
              { x: slot.pos.x, y: blastY + 0.8 + Math.random() * 2.5, z: slot.pos.z },
              Math.cos(a) * spd,
              7.5 + Math.random() * 14.0,
              Math.sin(a) * spd,
              k % 3 === 0 ? '#fef08a' : k % 2 === 0 ? '#f97316' : '#ef4444',
              2
            );
          }

          const lethalDmg = Math.max(slot.power, 99999);
          damageRadiusAt(
            { x: slot.pos.x, y: blastY, z: slot.pos.z },
            blastRadius,
            lethalDmg,
            18.5,
            '#ef4444',
            'Igris Wrath',
            true
          );
          onHitBossLatestRef.current?.(
            { x: slot.pos.x, y: blastY, z: slot.pos.z },
            blastRadius,
            lethalDmg,
            'Igris Wrath',
            true
          );

          for (const furnace of igrisFurnacesRef.current) {
            if (furnace.active) continue;
            furnace.active = true;
            furnace.maxLife = 12.2 + slot.charge01 * 2.2;
            furnace.life = furnace.maxLife;
            furnace.pos.set(slot.pos.x, blastY, slot.pos.z);
            furnace.radius = blastRadius * 0.58;
            furnace.charge01 = slot.charge01;
            furnace.sparkAccum = 0;
            furnace.waveAccum = 0;
            break;
          }
          continue;
        }

        grp.visible = true;
        grp.position.copy(slot.pos);
        tempDir.current.copy(slot.vel).normalize();
        tempQuat.current.setFromUnitVectors(fwdZAxis, tempDir.current);
        grp.quaternion.copy(tempQuat.current);
        const arrowScale = 2.6 + slot.charge01 * 1.4;
        grp.scale.setScalar(arrowScale);
      }
      tempUp.current.set(0, 1, 0);

      // Update pooled Sukuna-style Furnace Thermobaric Pillars (10.6s-12.2s cinematic inferno)
      let maxFurnaceInferno = 0;
      let maxFurnaceFlash = 0;
      let maxFurnaceWaveRadius = -1;
      for (let i = 0; i < IGRIS_FURNACE_POOL_SIZE; i++) {
        const furnace = igrisFurnacesRef.current[i];
        const mesh = igrisFurnaceMeshRefs.current[i];
        const coreMesh = igrisFurnaceCoreMeshRefs.current[i];
        const domeMesh = igrisFurnaceDomeMeshRefs.current[i];
        const spiralMesh = igrisFurnaceSpiralMeshRefs.current[i];
        const scorchMesh = igrisFurnaceScorchMeshRefs.current[i];
        if (!mesh) continue;
        if (!furnace.active) {
          mesh.visible = false;
          if (coreMesh) coreMesh.visible = false;
          if (domeMesh) domeMesh.visible = false;
          if (spiralMesh) spiralMesh.visible = false;
          if (scorchMesh) scorchMesh.visible = false;
          continue;
        }
        furnace.life -= dt;
        if (furnace.life <= 0) {
          furnace.active = false;
          mesh.visible = false;
          if (coreMesh) coreMesh.visible = false;
          if (domeMesh) domeMesh.visible = false;
          if (spiralMesh) spiralMesh.visible = false;
          if (scorchMesh) scorchMesh.visible = false;
          continue;
        }
        const p = 1 - furnace.life / furnace.maxLife;
        const rise = Math.min(1, p * 11.0);
        // Sustained 10s+ crimson-gold thermobaric inferno at peak intensity before graceful dissipation
        const fadeOut =
          p < 0.80 ? 1.0 : Math.pow(Math.max(0, 1 - (p - 0.80) / 0.20), 1.35);
        const pulse = 0.94 + 0.06 * Math.sin(tNow * 14.0 + i);

        mesh.visible = true;
        mesh.position.copy(furnace.pos);
        mesh.rotation.y += dt * 4.6;
        // Sized cleanly so the sculpted dark-smoke & crimson-flame tornado reads sharply over the crater
        const radScale = (3.1 + furnace.charge01 * 1.4) * (0.42 + rise * 0.58) * pulse;
        const heightScale = (28.0 + furnace.charge01 * 12.0) * (0.28 + rise * 0.72);
        mesh.scale.set(radScale, heightScale, radScale);

        const mat = igrisFurnaceMaterials[i];
        mat.uniforms.uTime.value = tNow;
        mat.uniforms.uProgress.value = p;
        mat.uniforms.uOpacity.value = Math.min(1, p * 14) * fadeOut;

        if (coreMesh) {
          coreMesh.visible = true;
          coreMesh.position.copy(furnace.pos);
          coreMesh.rotation.y -= dt * 7.2;
          coreMesh.scale.set(radScale * 0.24, heightScale * 1.08, radScale * 0.24);
          const cMat = igrisFurnaceCoreMaterials[i];
          cMat.uniforms.uTime.value = tNow * 1.35 + 2.1;
          cMat.uniforms.uProgress.value = p;
          cMat.uniforms.uOpacity.value = Math.min(1, p * 18) * fadeOut * 0.75;
        }

        if (spiralMesh) {
          spiralMesh.visible = true;
          spiralMesh.position.copy(furnace.pos);
          spiralMesh.rotation.y += dt * 6.4;
          spiralMesh.scale.set(radScale * 1.15, heightScale * 0.96, radScale * 1.15);
          const spMat = igrisSpiralMaterials[i];
          spMat.uniforms.uTime.value = tNow * 0.9;
          spMat.uniforms.uProgress.value = p * 0.35;
          spMat.uniforms.uOpacity.value = Math.min(1, p * 14) * fadeOut * 0.92;
        }

        if (scorchMesh) {
          scorchMesh.visible = true;
          scorchMesh.position.set(furnace.pos.x, furnace.pos.y + 0.06, furnace.pos.z);
          const scorchRad = (9.5 + furnace.charge01 * 3.5) * (0.35 + Math.min(1, p * 6) * 0.65);
          scorchMesh.scale.setScalar(scorchRad);
          const scMat = igrisScorchMaterials[i];
          scMat.uniforms.uTime.value = tNow;
          scMat.uniforms.uOpacity.value = Math.min(1, p * 14) * fadeOut;
        }

        if (domeMesh) {
          const domeP = Math.min(1, p * 5.5);
          const domeFade = p < 0.18 ? Math.min(1, p * 22) * (1 - p / 0.18) : 0;
          domeMesh.visible = domeFade > 0.01;
          domeMesh.position.copy(furnace.pos);
          const domeRad = (8.0 + furnace.charge01 * 4.5) * (0.5 + domeP * 1.45);
          domeMesh.scale.set(domeRad, domeRad * 0.85, domeRad);
          const dMat = igrisFurnaceDomeMaterials[i];
          dMat.uniforms.uTime.value = tNow;
          dMat.uniforms.uOpacity.value = domeFade * 0.72;
        }

        const infernoVal = Math.min(1, p * 16) * fadeOut;
        if (infernoVal > maxFurnaceInferno) {
          maxFurnaceInferno = infernoVal;
          maxFurnaceWaveRadius = (1 - furnace.life / furnace.maxLife) * 280;
          sharedIgrisOriginUniform.value.copy(furnace.pos);
        }
        const flashVal = p < 0.09 ? Math.sin((p / 0.09) * Math.PI) : 0;
        if (flashVal > maxFurnaceFlash) maxFurnaceFlash = flashVal;

        furnace.waveAccum += dt;
        if (furnace.waveAccum >= 0.9 && p < 0.78) {
          furnace.waveAccum -= 0.9;
          emitShockwave(furnace.pos, p < 0.35 ? '#fef08a' : '#ef4444', furnace.radius * 2.1);
        }

        furnace.sparkAccum += dt;
        if (furnace.sparkAccum >= 0.032) {
          furnace.sparkAccum -= 0.032;
          const ang = Math.random() * Math.PI * 2;
          const rr = (0.25 + Math.random() * 0.9) * furnace.radius;
          emitSlashSpark(
            {
              x: furnace.pos.x + Math.cos(ang) * rr,
              y: furnace.pos.y + 0.8 + Math.random() * 14.0,
              z: furnace.pos.z + Math.sin(ang) * rr,
            },
            Math.cos(ang) * 3.4,
            9.5 + Math.random() * 10.5,
            Math.sin(ang) * 3.4,
            Math.random() > 0.38 ? '#fb923c' : '#fde047',
            1
          );
        }
      }
      if (maxFurnaceInferno > 0.001) {
        sharedIgrisFurnaceUniform.value.x = maxFurnaceWaveRadius;
        sharedIgrisFurnaceUniform.value.y = maxFurnaceInferno;
        sharedIgrisFurnaceUniform.value.w = maxFurnaceFlash;
      } else {
        sharedIgrisFurnaceUniform.value.x = -1;
        sharedIgrisFurnaceUniform.value.y = THREE.MathUtils.lerp(
          sharedIgrisFurnaceUniform.value.y,
          0,
          Math.min(1, dt * 6.0)
        );
        sharedIgrisFurnaceUniform.value.w = THREE.MathUtils.lerp(
          sharedIgrisFurnaceUniform.value.w,
          0,
          Math.min(1, dt * 10.0)
        );
      }

      // Update pooled Zone effects (Gravity Snare, Veil Sanctuary, Mirage Decoy)
      for (let i = 0; i < ZONE_POOL_SIZE; i++) {
        const z = zonesRef.current[i];
        const grp = zoneGroupRefs.current[i];
        if (!grp) continue;
        if (!z.active) {
          grp.visible = false;
          continue;
        }
        z.life -= dt;
        if (z.life <= 0) {
          z.active = false;
          grp.visible = false;
          if (z.kind === 'decoy') {
            emitShockwave(z.pos, '#d946ef', 3.4);
          }
          continue;
        }

        if (z.kind === 'decoy') {
          z.pos.addScaledVector(z.vel, dt);
          z.vel.multiplyScalar(Math.exp(-1.1 * dt));
          z.pos.y = resolveGroundY(z.pos.x, z.pos.z) + 0.1;
        }

        const fadeIn = Math.min(1, (z.maxLife - z.life) * 4);
        const fadeOut = Math.min(1, z.life * 2.2);
        const opacity = Math.min(fadeIn, fadeOut) * 0.92;

        grp.visible = true;
        grp.position.copy(z.pos);

        const groundMesh = grp.children[0] as THREE.Mesh | undefined;
        const decoyHoloA = grp.children[1] as THREE.Mesh | undefined;
        const decoyHoloB = grp.children[2] as THREE.Mesh | undefined;
        const mat = zoneMaterials[i];
        mat.uniforms.uTime.value = tNow;
        mat.uniforms.uOpacity.value = opacity;

        if (z.kind === 'gravity') {
          mat.uniforms.uColorOuter.value.set('#7c3aed');
          mat.uniforms.uColorInner.value.set('#ddd6fe');
          mat.uniforms.uSwirlSpeed.value = 5.4;
          if (groundMesh) groundMesh.scale.set(0.9, 0.9, 1);
          if (decoyHoloA) decoyHoloA.visible = false;
          if (decoyHoloB) decoyHoloB.visible = false;

          if (Math.random() < 0.55) {
            const ang = Math.random() * Math.PI * 2;
            const r = 3.2 + Math.random() * 2.4;
            emitSlashSpark(
              {
                x: z.pos.x + Math.cos(ang) * r,
                y: z.pos.y + 0.65,
                z: z.pos.z + Math.sin(ang) * r,
              },
              -Math.cos(ang) * 2.5,
              0.3,
              -Math.sin(ang) * 2.5,
              '#c4b5fd',
              1
            );
          }

          z.tickAccum += dt;
          const doTick = z.tickAccum >= 0.45;
          if (doTick) z.tickAccum -= 0.45;
          const tickDmg = Math.max(2, Math.round(z.power * 0.2));

          if (enemies) {
            for (const enemy of enemies) {
              if (!enemy.alive || enemy.hp <= 0) continue;
              const dx = z.pos.x - enemy.position.x;
              const dz = z.pos.z - enemy.position.z;
              const dist = Math.hypot(dx, dz);
              if (dist <= 8.5) {
                if (dist > 0.7) {
                  const pull = Math.min(dist - 0.5, 5.2 * dt);
                  enemy.position.x += (dx / dist) * pull;
                  enemy.position.z += (dz / dist) * pull;
                  enemy.position.y = resolveGroundY(enemy.position.x, enemy.position.z);
                }
                if (doTick) {
                  damageEnemy(
                    enemy,
                    tickDmg,
                    0,
                    0,
                    0.4,
                    '#a78bfa',
                    false
                  );
                }
              }
            }
          }
          if (!z.hitBoss && onHitBossLatestRef.current?.(z.pos, 7.5, Math.round(z.power), 'Gravity Snare', false)) {
            z.hitBoss = true;
          }
        } else if (z.kind === 'sanctuary') {
          mat.uniforms.uColorOuter.value.set('#4f46e5');
          mat.uniforms.uColorInner.value.set('#a5b4fc');
          mat.uniforms.uSwirlSpeed.value = 1.8;
          if (groundMesh) groundMesh.scale.set(1.0, 1.0, 1);
          if (decoyHoloA) decoyHoloA.visible = false;
          if (decoyHoloB) decoyHoloB.visible = false;

          if (enemies) {
            for (const enemy of enemies) {
              if (!enemy.alive || enemy.hp <= 0) continue;
              const dx = enemy.position.x - z.pos.x;
              const dz = enemy.position.z - z.pos.z;
              const dist = Math.hypot(dx, dz);
              if (dist < 5.6 && dist > 0.05) {
                const push = 4.2 * dt;
                enemy.position.x += (dx / dist) * push;
                enemy.position.z += (dz / dist) * push;
              }
            }
          }
        } else {
          mat.uniforms.uColorOuter.value.set('#d946ef');
          mat.uniforms.uColorInner.value.set('#f5d0fe');
          mat.uniforms.uSwirlSpeed.value = 3.2;
          if (groundMesh) groundMesh.scale.set(0.35, 0.35, 1);
          for (const hm of [decoyHoloA, decoyHoloB]) {
            if (!hm) continue;
            hm.visible = true;
            hm.position.y = Math.sin(tNow * 4.5) * 0.12;
            (hm.material as THREE.MeshBasicMaterial).opacity = opacity * 0.65;
          }
          if (enemies) {
            for (const enemy of enemies) {
              if (!enemy.alive || enemy.hp <= 0) continue;
              const dx = z.pos.x - enemy.position.x;
              const dz = z.pos.z - enemy.position.z;
              const dist = Math.hypot(dx, dz);
              if (dist > 1.2 && dist < 11) {
                enemy.position.x += (dx / dist) * 2.4 * dt;
                enemy.position.z += (dz / dist) * 2.4 * dt;
                enemy.position.y = resolveGroundY(enemy.position.x, enemy.position.z);
              }
            }
          }
        }
      }

      // Update pooled Hook Tether energy beams
      for (let i = 0; i < TETHER_POOL_SIZE; i++) {
        const t = tethersRef.current[i];
        const mesh = tetherMeshRefs.current[i];
        if (!mesh) continue;
        if (!t.active) {
          mesh.visible = false;
          continue;
        }
        t.life -= dt;
        if (t.life <= 0) {
          t.active = false;
          mesh.visible = false;
          continue;
        }
        const len = t.start.distanceTo(t.end);
        if (len < 0.05) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        mesh.position.copy(t.start).add(t.end).multiplyScalar(0.5);
        tempDir.current.copy(t.end).sub(t.start).normalize();
        tempQuat.current.setFromUnitVectors(tempUp.current, tempDir.current);
        mesh.quaternion.copy(tempQuat.current);
        mesh.scale.set(1, len, 1);
        const mat = tetherMaterials[i];
        mat.uniforms.uTime.value = tNow;
        mat.uniforms.uOpacity.value = t.life / t.maxLife;
      }

      // Update Titan Surge delayed landing slams
      for (let i = 0; i < SLAM_POOL_SIZE; i++) {
        const slam = slamsRef.current[i];
        if (!slam.active) continue;
        slam.timer -= dt;
        if (slam.timer <= 0) {
          slam.active = false;
          const pPos = playerPosRef?.current;
          if (pPos) {
            playSpellExplosionSound(1.1);
            emitShockwave(pPos, '#ea580c', 5.6);
            emitHitImpact(pPos, 0, 1, '#fdba74', true);
            damageRadiusAt(pPos, 5.2, slam.power, 12.0, '#ea580c', 'Titan Surge', true);
          }
        }
      }

      // Active player buff aura rings (Aegis Barrier / Iron Resolve / Windstep)
      if (auraGroupRef.current && playerPosRef?.current) {
        const hasAnyAura = shieldActive || windstepActive;
        auraGroupRef.current.visible = hasAnyAura;
        if (hasAnyAura) {
          auraGroupRef.current.position.copy(playerPosRef.current);
          if (shieldRing1Ref.current) {
            shieldRing1Ref.current.visible = shieldActive;
            shieldRing1Ref.current.rotation.z = tNow * 2.1;
            shieldRing1Ref.current.rotation.x = Math.PI * 0.5 + Math.sin(tNow * 2.4) * 0.25;
            shieldRing1Ref.current.position.y = 1.05 + Math.sin(tNow * 3.1) * 0.08;
          }
          if (shieldRing2Ref.current) {
            shieldRing2Ref.current.visible = shieldActive;
            shieldRing2Ref.current.rotation.z = -tNow * 2.8;
            shieldRing2Ref.current.rotation.y = Math.cos(tNow * 2.1) * 0.35;
            shieldRing2Ref.current.rotation.x = Math.PI * 0.5 - Math.cos(tNow * 2.4) * 0.28;
            shieldRing2Ref.current.position.y = 1.05 - Math.sin(tNow * 3.1) * 0.08;
          }
          if (windRingRef.current) {
            windRingRef.current.visible = windstepActive;
            windRingRef.current.rotation.z = tNow * 6.0;
            const pulse = 0.88 + Math.sin(tNow * 8.0) * 0.1;
            windRingRef.current.scale.set(pulse, pulse, 1);
          }
          if (windstepActive) {
            windTrailAccumRef.current += dt;
            if (windTrailAccumRef.current >= 0.09) {
              windTrailAccumRef.current = 0;
              emitSlashSpark(
                {
                  x: playerPosRef.current.x,
                  y: playerPosRef.current.y + 0.3,
                  z: playerPosRef.current.z,
                },
                0,
                1.4,
                0,
                '#22d3ee',
                1
              );
            }
          }
        }
      }

      // Update Cinematic Atomic Barrier, Detonation & 30-second Half-Map Shadow Sovereign Domain
      if (atomicGroupRef.current) {
        const at = atomicStateRef.current;
        if (at.phase === 'idle') {
          atomicGroupRef.current.visible = false;
          if (atomicLightRef.current) atomicLightRef.current.intensity = 0;
          resetAtomicEnvState();
        } else {
          atomicGroupRef.current.visible = true;
          atomicGroupRef.current.position.copy(at.origin);
          sharedAtomicOriginUniform.value.copy(at.origin);
          const originProj = atomicProjRef.current.copy(at.origin);
          originProj.y += 1.25;
          originProj.project(cameraRef.current);
          if (originProj.z <= 1.05 && Number.isFinite(originProj.x) && Number.isFinite(originProj.y)) {
            sharedAtomicDistortCenterUniform.value.set(
              THREE.MathUtils.clamp(originProj.x * 0.5 + 0.5, 0.08, 0.92),
              THREE.MathUtils.clamp(originProj.y * 0.5 + 0.5, 0.08, 0.92)
            );
          } else {
            sharedAtomicDistortCenterUniform.value.set(0.5, 0.5);
          }

          atomicCircleMat.uniforms.uTime.value = tNow;
          atomicSkyCircleMat.uniforms.uTime.value = -tNow * 0.65;
          atomicDomeMat.uniforms.uTime.value = tNow;
          atomicRippleDomeMat.uniforms.uTime.value = tNow;
          atomicBeamCoreMat.uniforms.uTime.value = tNow;
          atomicBeamMantleMat.uniforms.uTime.value = tNow;
          atomicDomainPillarMat.uniforms.uTime.value = tNow * 0.45;
          atomicShockTorusMat.uniforms.uTime.value = tNow;
          atomicRuneBandMat.uniforms.uTime.value = tNow;
          atomicCrackMat.uniforms.uTime.value = tNow;
          atomicLightningMat.uniforms.uTime.value = tNow;

          if (at.phase === 'charging') {
            at.chargeElapsed += dt;
            const cp = Math.min(1, at.chargeElapsed / Math.max(0.5, at.chargeDuration));
            const easeOut = 1 - Math.pow(1 - cp, 2.2);
            // Final 0.5s silence window compression right before detonation (1.3s..1.8s)
            const silenceT = cp > 0.72 ? (cp - 0.72) / 0.28 : 0;

            sharedAtomicShockUniform.value.set(-1, 0, Math.min(1, cp * 1.05), 0);

            if (atomicLightRef.current) {
              atomicLightRef.current.color.set(silenceT > 0.25 ? '#67e8f9' : '#c084fc');
              atomicLightRef.current.distance = 20;
              atomicLightRef.current.decay = 1.7;
              atomicLightRef.current.position.set(
                Math.cos(tNow * 1.4) * 1.6,
                2.25,
                Math.sin(tNow * 1.4) * 1.6
              );
              atomicLightRef.current.intensity = 1.8 + cp * 2.4 - silenceT * 0.85;
            }

            // Form the glowing Hexagonal Honeycomb ("Honey Bee") Containment Dome BEFORE detonation!
            if (atomicDomeMeshRef.current) {
              atomicDomeMeshRef.current.visible = true;
              const chargeDomeR = THREE.MathUtils.lerp(6.5, 28.0, easeOut);
              atomicDomeMeshRef.current.scale.setScalar(chargeDomeR);
              atomicDomeMat.uniforms.uBuild.value = Math.min(1.0, cp * 1.25);
              atomicDomeMat.uniforms.uFlash.value = silenceT * 0.35;
              atomicDomeMat.uniforms.uOpacity.value = Math.min(1, cp * 2.0) * 0.88;
            }
            if (atomicRippleDomeMeshRef.current) atomicRippleDomeMeshRef.current.visible = false;
            if (atomicShockTorusMeshRef.current) atomicShockTorusMeshRef.current.visible = false;
            if (atomicShockRing2MeshRef.current) atomicShockRing2MeshRef.current.visible = false;
            if (atomicVoidCoreMeshRef.current) atomicVoidCoreMeshRef.current.visible = false;
            if (atomicVoidShellMeshRef.current) atomicVoidShellMeshRef.current.visible = false;
            if (atomicPillarGroupRef.current) atomicPillarGroupRef.current.visible = false;
            for (let pfIdx = 0; pfIdx < ATOMIC_PUFF_POOL; pfIdx++) {
              const pf = atomicPuffRefs.current[pfIdx];
              if (pf) pf.visible = false;
            }

            if (atomicScorchMeshRef.current) {
              atomicScorchMeshRef.current.visible = cp > 0.08;
              atomicScorchMeshRef.current.scale.setScalar(0.18 + easeOut * 0.28);
              atomicScorchMat.opacity = Math.min(0.45, cp * 0.45);
            }

            if (atomicGroundSealMeshRef.current) {
              atomicGroundSealMeshRef.current.visible = cp > 0.04;
              atomicGroundSealMeshRef.current.scale.setScalar(6.5 + easeOut * 14);
              atomicGroundSealMeshRef.current.rotation.z = tNow * 0.35;
              atomicGroundSealMat.opacity = Math.min(1, cp * 2.2) * (0.94 - silenceT * 0.25);
            }

            // Perimeter ground ring kept subtle so center silhouette & ground seal read sharply
            if (atomicCircleMeshRef.current) {
              atomicCircleMeshRef.current.visible = true;
              const chargeCircleRatio = THREE.MathUtils.lerp(0.012, 0.04, easeOut) * (1 - silenceT * 0.14);
              atomicCircleMat.uniforms.uExpand.value = chargeCircleRatio;
              atomicCircleMat.uniforms.uOpacity.value = Math.min(1, cp * 2.2) * 0.52;
            }

            if (atomicSkyCircleMeshRef.current) {
              atomicSkyCircleMeshRef.current.visible = false;
            }

            // Ground cracks radiate outward beneath the caster
            if (atomicCrackMeshRef.current) {
              atomicCrackMeshRef.current.visible = true;
              atomicCrackMat.uniforms.uProgress.value = easeOut;
              atomicCrackMat.uniforms.uOpacity.value = Math.min(1, cp * 1.9) * 0.88;
            }

            // Wide perimeter hairline rune bands (never blocking Cid in center)
            atomicRuneBandMat.uniforms.uOpacity.value = Math.min(1, cp * 2.0) * 0.62;
            atomicRuneBandMat.uniforms.uIntensity.value = 1.0 + cp * 0.85 + silenceT * 0.55;
            for (let rIdx = 0; rIdx < ATOMIC_RING_COUNT; rIdx++) {
              const ringMesh = atomicRuneRingRefs.current[rIdx];
              if (!ringMesh) continue;
              const cfg = ATOMIC_RING_CONFIGS[rIdx];
              const ringReveal = THREE.MathUtils.clamp((cp - rIdx * 0.12) / 0.35, 0, 1);
              ringMesh.visible = ringReveal > 0.02;
              if (ringMesh.visible) {
                const compress = 1 - silenceT * 0.2;
                const rad = (cfg.radius + 1.2) * (0.55 + 0.45 * ringReveal) * compress;
                ringMesh.position.y = cfg.height * 0.72 + Math.sin(tNow * 2.4 + rIdx) * 0.14;
                ringMesh.scale.set(rad, 0.45 + cp * 0.25, rad);
                ringMesh.rotation.set(
                  cfg.tiltX + Math.sin(tNow * 1.1 + rIdx) * 0.08,
                  tNow * cfg.spinSpeed * (1 + cp * 1.6),
                  cfg.tiltZ + Math.cos(tNow * 1.3 + rIdx) * 0.08
                );
              }
            }

            // Crackling 3D lightning arcs snapping around outer perimeter (never blocking character)
            atomicLightningMat.uniforms.uOpacity.value =
              cp > 0.25 ? Math.min(1, (cp - 0.25) * 1.8) * (silenceT > 0.3 ? 0.35 : 0.86) : 0;
            for (let lIdx = 0; lIdx < ATOMIC_LIGHTNING_POOL; lIdx++) {
              const bolt = atomicLightningRefs.current[lIdx];
              if (!bolt) continue;
              const enabled = lIdx < activeLightningLimit && cp > 0.25;
              const pulseGate = Math.sin(tNow * (11 + lIdx * 3.7) + lIdx * 2.1) > -0.15;
              bolt.visible = enabled && pulseGate;
              if (bolt.visible) {
                const ang = tNow * (1.2 + lIdx * 0.45) + lIdx * 1.15;
                const rad = 3.8 + (lIdx % 3) * 1.65;
                bolt.position.set(Math.cos(ang) * rad, 0.15, Math.sin(ang) * rad);
                bolt.rotation.set(
                  Math.sin(tNow * 9 + lIdx) * 0.35,
                  ang + Math.PI * 0.5,
                  Math.cos(tNow * 8 + lIdx) * 0.35
                );
                const s = 0.65 + cp * 0.85;
                bolt.scale.set(s, s, s);
              }
            }

            // Floating debris shards levitating & spiraling upward
            atomicDebrisMat.opacity = Math.min(0.95, cp * 2.2);
            for (let dIdx = 0; dIdx < ATOMIC_DEBRIS_POOL; dIdx++) {
              const shard = atomicDebrisRefs.current[dIdx];
              if (!shard) continue;
              shard.visible = dIdx < activeDebrisLimit;
              if (shard.visible) {
                const seed = atomicDebrisSeeds[dIdx];
                const orbitAng = seed.angle + at.chargeElapsed * (0.45 + cp * 0.95);
                const r = seed.radius * (1 - cp * 0.22);
                const y = 0.2 + Math.min(5.2, at.chargeElapsed * seed.liftSpeed * (0.7 + cp * 0.9));
                shard.position.set(Math.cos(orbitAng) * r, y, Math.sin(orbitAng) * r);
                shard.rotation.set(tNow * seed.spinX, tNow * seed.spinY, orbitAng);
                shard.scale.setScalar(seed.scale);
              }
            }

            for (let pIdx = 0; pIdx < ATOMIC_DOMAIN_PILLAR_COUNT; pIdx++) {
              const pillar = atomicDomainPillarRefs.current[pIdx];
              if (pillar) pillar.visible = false;
            }
          } else {
            const isReverting = at.phase === 'reverting';
            let fadeTail = 1.0;

            if (isReverting) {
              at.revertElapsed += dt;
              fadeTail = Math.max(0, 1 - at.revertElapsed / Math.max(0.25, at.revertDuration));
              sharedAtomicShockUniform.value.set(-1, 0, 0, fadeTail);
              if (fadeTail <= 0.005) {
                at.phase = 'idle';
                atomicGroupRef.current.visible = false;
                if (atomicLightRef.current) atomicLightRef.current.intensity = 0;
                resetAtomicEnvState();
              }
            } else {
              at.detonateAge += dt;
              at.domainRemaining = Math.max(0, at.domainRemaining - dt);
              if (at.domainRemaining <= 0) {
                at.phase = 'idle';
                atomicGroupRef.current.visible = false;
                if (atomicLightRef.current) atomicLightRef.current.intensity = 0;
                resetAtomicEnvState();
              }
            }

            if (at.phase !== 'idle') {
              // Staggered ground-level energy shockwave ripples during detonation (0.22s & 0.48s)
              if (!isReverting && !at.wave2Fired && at.detonateAge >= 0.22) {
                at.wave2Fired = true;
                emitShockwave(at.origin, '#38bdf8', 64);
              }
              if (!isReverting && !at.wave3Fired && at.detonateAge >= 0.48) {
                at.wave3Fired = true;
                emitShockwave(at.origin, '#c084fc', 88);
              }

              // Half-map rapid dome/circle expansion during initial 1.6s, then steady 480m domain
              const boomExpand = Math.min(1, at.detonateAge / 1.55);
              const easedBoom = 1 - Math.pow(1 - boomExpand, 3);
              const flashDecay = Math.max(0, 1 - at.detonateAge / 1.25);
              const domainPulse = 0.88 + 0.12 * Math.sin(tNow * 2.2);

              if (!isReverting) {
                const shockBlastI = Math.max(0, 1 - at.detonateAge / 2.25);
                const shockBlastR = at.detonateAge * 76;
                sharedAtomicShockUniform.value.set(
                  shockBlastR,
                  shockBlastI * shockBlastI,
                  0,
                  fadeTail
                );
              }

              if (atomicLightRef.current) {
                const detPulse = !isReverting ? Math.max(0, 1 - at.detonateAge / 1.55) : 0;
                atomicLightRef.current.color.set(detPulse > 0.25 ? '#c4b5fd' : '#8b5cf6');
                atomicLightRef.current.position.set(0, 5.5 + detPulse * 4.0, 0);
                atomicLightRef.current.distance = 32 + detPulse * 105;
                atomicLightRef.current.decay = detPulse > 0.2 ? 1.4 : 1.75;
                atomicLightRef.current.intensity = (2.4 + detPulse * 14.0) * fadeTail;
              }

              // NormalBlending charred crater scorch disc (dark high-contrast focal base on ground)
              if (atomicScorchMeshRef.current) {
                atomicScorchMeshRef.current.visible = fadeTail > 0.02;
                const scorchExp = isReverting ? 1.0 : Math.min(1, 0.32 + (at.detonateAge / 0.42) * 0.68);
                atomicScorchMeshRef.current.scale.setScalar(scorchExp);
                atomicScorchMat.opacity = 0.94 * fadeTail;
              }

              // Crisp inked ground seal expanding cleanly over scorch crater
              if (atomicGroundSealMeshRef.current) {
                atomicGroundSealMeshRef.current.visible = fadeTail > 0.02;
                const sealExp = isReverting ? 48 : THREE.MathUtils.lerp(18, 48, Math.min(1, at.detonateAge / 0.85));
                atomicGroundSealMeshRef.current.scale.setScalar(sealExp);
                atomicGroundSealMeshRef.current.rotation.z = tNow * 0.14;
                atomicGroundSealMat.opacity = (0.34 + flashDecay * 0.64) * fadeTail;
              }

              if (atomicCircleMeshRef.current) {
                atomicCircleMeshRef.current.visible = true;
                atomicCircleMat.uniforms.uExpand.value = THREE.MathUtils.lerp(0.06, 1.0, easedBoom);
                atomicCircleMat.uniforms.uOpacity.value =
                  (0.18 * domainPulse + flashDecay * 0.44) * fadeTail;
              }

              // High-contrast Small-Magic-style dark obsidian explosion sphere + neon rim
              const voidLife = !isReverting && at.detonateAge < 1.42;
              if (atomicVoidCoreMeshRef.current) {
                atomicVoidCoreMeshRef.current.visible = voidLife;
                if (voidLife) {
                  const t = at.detonateAge;
                  const r =
                    t < 0.28
                      ? THREE.MathUtils.lerp(1.4, 12.2, 1 - Math.pow(1 - t / 0.28, 2.5))
                      : t < 0.62
                        ? 12.2 - (t - 0.28) * 3.5
                        : THREE.MathUtils.lerp(11.0, 0.2, (t - 0.62) / 0.8);
                  atomicVoidCoreMeshRef.current.scale.setScalar(Math.max(0.1, r));
                  atomicVoidCoreMeshRef.current.rotation.y = tNow * 1.4;
                  atomicVoidCoreMat.opacity = t < 1.05 ? 0.96 : Math.max(0, 1 - (t - 1.05) / 0.37) * 0.96;
                }
              }
              if (atomicVoidShellMeshRef.current) {
                atomicVoidShellMeshRef.current.visible = voidLife;
                if (voidLife && atomicVoidCoreMeshRef.current) {
                  atomicVoidShellMeshRef.current.scale.setScalar(atomicVoidCoreMeshRef.current.scale.x * 1.08);
                  atomicVoidShellMat.opacity = Math.max(0, 1 - at.detonateAge / 1.42) * 0.88;
                }
              }

              // Stylized cel-shaded billowing dark/violet smoke clouds expanding outward cleanly
              const puffFade =
                !isReverting && at.detonateAge < 1.75
                  ? Math.min(0.92, (1 - Math.max(0, (at.detonateAge - 1.05) / 0.7)) * 0.92)
                  : 0;
              atomicPuffMat.opacity = puffFade;
              for (let pfIdx = 0; pfIdx < ATOMIC_PUFF_POOL; pfIdx++) {
                const puff = atomicPuffRefs.current[pfIdx];
                if (!puff) continue;
                const seed = atomicPuffSeeds[pfIdx];
                const pt = (at.detonateAge - seed.delay) / 1.65;
                const showPuff = !isReverting && pfIdx < activePuffLimit && pt > 0 && pt < 1 && puffFade > 0.02;
                puff.visible = showPuff;
                if (showPuff) {
                  const easeP = 1 - Math.pow(1 - pt, 2.2);
                  const rad = THREE.MathUtils.lerp(seed.startR, seed.endR, easeP);
                  const y = 0.8 + Math.sin(pt * Math.PI) * seed.peakY;
                  const s = seed.baseScale * Math.sin(Math.pow(pt, 0.48) * Math.PI);
                  puff.position.set(Math.cos(seed.angle) * rad, y, Math.sin(seed.angle) * rad);
                  puff.rotation.set(tNow * seed.spin, seed.angle + tNow * 0.9, tNow * seed.spin * 0.6);
                  puff.scale.setScalar(Math.max(0.05, s));
                }
              }

              // Overhead rotating sky magic circle
              if (atomicSkyCircleMeshRef.current) {
                const skyFadeIn = Math.min(1, Math.max(0, (at.detonateAge - 0.55) / 1.1));
                atomicSkyCircleMeshRef.current.visible = skyFadeIn * fadeTail > 0.01;
                atomicSkyCircleMeshRef.current.position.y = 92;
                atomicSkyCircleMeshRef.current.rotation.z = tNow * 0.09;
                atomicSkyCircleMat.uniforms.uExpand.value = 0.85;
                atomicSkyCircleMat.uniforms.uOpacity.value = 0.48 * domainPulse * skyFadeIn * fadeTail;
              }

              // Ground cracks glow brightly at detonation, then linger faintly across domain
              if (atomicCrackMeshRef.current) {
                atomicCrackMeshRef.current.visible = fadeTail > 0.02;
                atomicCrackMat.uniforms.uProgress.value = 1.0;
                atomicCrackMat.uniforms.uOpacity.value =
                  (0.32 + flashDecay * 0.65) * fadeTail;
              }

              // Charging rune rings expand rapidly & dissolve over first 1.2s of detonation
              const ringBurstLife = Math.max(0, 1 - at.detonateAge / 1.15);
              atomicRuneBandMat.uniforms.uOpacity.value = ringBurstLife * 0.9 * fadeTail;
              atomicRuneBandMat.uniforms.uIntensity.value = 1.65;
              for (let rIdx = 0; rIdx < ATOMIC_RING_COUNT; rIdx++) {
                const ringMesh = atomicRuneRingRefs.current[rIdx];
                if (!ringMesh) continue;
                ringMesh.visible = !isReverting && ringBurstLife > 0.02;
                if (ringMesh.visible) {
                  const cfg = ATOMIC_RING_CONFIGS[rIdx];
                  const rad = cfg.radius + (1 - ringBurstLife) * (28 + rIdx * 9);
                  ringMesh.scale.set(rad, 1.45 * ringBurstLife, rad);
                  ringMesh.rotation.y += dt * cfg.spinSpeed * 3.5;
                }
              }

              // Layered 3D plasma shock tori expanding across arena terrain & oblique blast plane
              const torusLife = Math.max(0, 1 - at.detonateAge / 1.65);
              atomicShockTorusMat.uniforms.uOpacity.value = torusLife * 0.92 * fadeTail;
              if (atomicShockTorusMeshRef.current) {
                atomicShockTorusMeshRef.current.visible = !isReverting && torusLife > 0.02;
                if (atomicShockTorusMeshRef.current.visible) {
                  const tBoom = 1 - Math.pow(1 - Math.min(1, at.detonateAge / 1.6), 2.5);
                  const tr = 2.0 + tBoom * 112;
                  atomicShockTorusMeshRef.current.position.y = 0.8 + tBoom * 2.8;
                  atomicShockTorusMeshRef.current.scale.set(tr, tr, 1.2 + torusLife * 1.8);
                  atomicShockTorusMeshRef.current.rotation.set(Math.PI / 2, 0, tNow * 1.4);
                }
              }
              if (atomicShockRing2MeshRef.current) {
                const ring2Life = Math.max(0, 1 - at.detonateAge / 1.28);
                atomicShockRing2MeshRef.current.visible = !isReverting && ring2Life > 0.02;
                if (atomicShockRing2MeshRef.current.visible) {
                  const t2 = 1 - Math.pow(1 - Math.min(1, at.detonateAge / 1.25), 2.2);
                  const tr2 = 2.4 + t2 * 76;
                  atomicShockRing2MeshRef.current.position.y = 2.2 + t2 * 12.0;
                  atomicShockRing2MeshRef.current.scale.set(tr2, tr2, 1.0 + ring2Life * 1.4);
                  atomicShockRing2MeshRef.current.rotation.set(
                    Math.PI / 2 + 0.36,
                    0.24,
                    -tNow * 2.1
                  );
                }
              }

              // 3D volumetric forked lightning bolts bursting radially
              const boltLife = Math.max(0, 1 - at.detonateAge / 0.85);
              atomicLightningMat.uniforms.uOpacity.value = boltLife * 0.92;
              for (let lIdx = 0; lIdx < ATOMIC_LIGHTNING_POOL; lIdx++) {
                const bolt = atomicLightningRefs.current[lIdx];
                if (!bolt) continue;
                bolt.visible = !isReverting && lIdx < activeLightningLimit && boltLife > 0.03;
                if (bolt.visible) {
                  const ang = lIdx * 1.05 + at.detonateAge * 4.0;
                  const rad = 5 + (1 - boltLife) * 28;
                  bolt.position.set(Math.cos(ang) * rad, 0.3, Math.sin(ang) * rad);
                  bolt.scale.setScalar(1.6 + (1 - boltLife) * 2.2);
                }
              }

              // Floating debris blasts radially outward through 3D space
              const debrisLife = Math.max(0, 1 - at.detonateAge / 1.9);
              atomicDebrisMat.opacity = debrisLife * 0.95;
              for (let dIdx = 0; dIdx < ATOMIC_DEBRIS_POOL; dIdx++) {
                const shard = atomicDebrisRefs.current[dIdx];
                if (!shard) continue;
                shard.visible = !isReverting && dIdx < activeDebrisLimit && debrisLife > 0.03;
                if (shard.visible) {
                  const seed = atomicDebrisSeeds[dIdx];
                  const blast = 1 - debrisLife;
                  const r = seed.radius + blast * 48;
                  const y = Math.max(0.15, 2.2 + blast * 13 - blast * blast * 11.2);
                  shard.position.set(Math.cos(seed.angle) * r, y, Math.sin(seed.angle) * r);
                  shard.rotation.x += dt * seed.spinX * 4;
                  shard.rotation.y += dt * seed.spinY * 4;
                  shard.scale.setScalar(seed.scale * (0.45 + 0.55 * debrisLife));
                }
              }

              // Brief expanding shockwave rim shell during 1.35s detonation ONLY (zero persistent haze bubble!)
              const domeR = THREE.MathUtils.lerp(28, ATOMIC_DOMAIN_RADIUS, easedBoom);
              if (atomicDomeMeshRef.current) {
                const showShockDome = !isReverting && at.detonateAge < 1.65;
                atomicDomeMeshRef.current.visible = showShockDome;
                if (showShockDome) {
                  const shockDecay = Math.max(0, 1 - at.detonateAge / 1.65);
                  atomicDomeMeshRef.current.scale.setScalar(domeR);
                  atomicDomeMat.uniforms.uBuild.value = 1.0;
                  atomicDomeMat.uniforms.uFlash.value = shockDecay * shockDecay * 0.72;
                  atomicDomeMat.uniforms.uOpacity.value = shockDecay * 0.85 * fadeTail;
                }
              }
              if (atomicRippleDomeMeshRef.current) {
                const rippleLife = Math.max(0, 1 - at.detonateAge / 1.75);
                atomicRippleDomeMeshRef.current.visible = !isReverting && rippleLife > 0.02;
                if (atomicRippleDomeMeshRef.current.visible) {
                  atomicRippleDomeMeshRef.current.scale.setScalar(domeR * (1.14 + (1 - rippleLife) * 0.14));
                  atomicRippleDomeMat.uniforms.uOpacity.value = rippleLife * 0.78 * fadeTail;
                }
              }

              // Central sculpted 3D volumetric plasma column + helical mantle on detonation
              if (atomicPillarGroupRef.current) {
                const pillarLife = Math.max(0, 1 - at.detonateAge / 3.4);
                atomicPillarGroupRef.current.visible = !isReverting && pillarLife > 0.01;
                if (atomicPillarGroupRef.current.visible) {
                  const pScaleXZ = 0.65 + Math.sin((1 - pillarLife) * Math.PI) * 1.85;
                  atomicPillarGroupRef.current.position.y = 0;
                  atomicPillarGroupRef.current.scale.set(pScaleXZ, 1, pScaleXZ);
                  atomicPillarGroupRef.current.rotation.y = tNow * 1.6;
                  atomicBeamCoreMat.uniforms.uOpacity.value = pillarLife * 0.88;
                  atomicBeamMantleMat.uniforms.uOpacity.value = pillarLife * 0.72;
                }
              }

              // Ambient 3D sculpted energy pillars rising across the Shadow Sovereign domain
              const pillarFadeIn = Math.min(1, Math.max(0, (at.detonateAge - 0.6) / 1.2));
              atomicDomainPillarMat.uniforms.uOpacity.value =
                0.38 * domainPulse * pillarFadeIn * fadeTail;
              for (let pIdx = 0; pIdx < ATOMIC_DOMAIN_PILLAR_COUNT; pIdx++) {
                const pillar = atomicDomainPillarRefs.current[pIdx];
                if (!pillar) continue;
                const show = pIdx < activeDomainPillarLimit && pillarFadeIn * fadeTail > 0.015;
                pillar.visible = show;
                if (show) {
                  const layout = ATOMIC_DOMAIN_PILLAR_LAYOUT[pIdx];
                  const breath = layout.scale * (0.85 + 0.15 * Math.sin(tNow * 1.8 + pIdx));
                  pillar.position.set(
                    Math.cos(layout.angle) * layout.dist,
                    0,
                    Math.sin(layout.angle) * layout.dist
                  );
                  pillar.scale.set(breath * 1.25, 1.0, breath * 1.25);
                  pillar.rotation.y = tNow * 0.55 + pIdx;
                }
              }

              // Sustained domain ticks & rising ambient embers across the 30-second domain (stopped during reverting)
              if (!isReverting) {
                at.tickAccum += dt;
                if (at.tickAccum >= 2.5) {
                  at.tickAccum -= 2.5;
                  const tickCenter = playerPosRef?.current ?? at.origin;
                  emitShockwave(tickCenter, '#7c3aed', 9.5);
                  damageRadiusAt(
                    tickCenter,
                    42,
                    Math.max(12, Math.round(at.power * 0.14)),
                    3.5,
                    '#818cf8',
                    'Atomic Pressure',
                    false
                  );
                }

                at.sparkAccum += dt;
                const sparkInterval = isMobileGpu ? 0.14 : 0.075;
                if (at.sparkAccum >= sparkInterval && playerPosRef?.current) {
                  at.sparkAccum = 0;
                  const a = Math.random() * Math.PI * 2;
                  const r = 1.5 + Math.random() * 14;
                  emitSlashSpark(
                    {
                      x: playerPosRef.current.x + Math.cos(a) * r,
                      y: playerPosRef.current.y + 0.35,
                      z: playerPosRef.current.z + Math.sin(a) * r,
                    },
                    0,
                    2.6 + Math.random() * 1.8,
                    0,
                    Math.random() > 0.45 ? '#38bdf8' : '#c084fc',
                    1
                  );
                }
              }
            }
          }
        }
      }

      // Update pooled Hero-Space Flash Assault Slashes
      for (let i = 0; i < HERO_SLASH_POOL_SIZE; i++) {
        const hs = heroSlashesRef.current[i];
        const mesh = heroSlashMeshRefs.current[i];
        if (!mesh) continue;
        if (!hs.active) {
          mesh.visible = false;
          continue;
        }
        hs.life -= dt;
        if (hs.life <= 0) {
          hs.active = false;
          mesh.visible = false;
          continue;
        }
        const p = 1 - hs.life / hs.maxLife;
        mesh.visible = true;
        mesh.position.copy(hs.pos);
        // Orient flat crescent into character yaw & configurable diagonal/horizontal roll
        mesh.rotation.set(Math.PI * 0.5, hs.yaw, -Math.PI * 0.5 + hs.roll, 'YXZ');
        const s = hs.scale * (0.85 + p * 0.38);
        mesh.scale.set(s, s, s);
        const mat = heroSlashMaterials[i];
        mat.uniforms.uTime.value = tNow;
        mat.uniforms.uProgress.value = p;
        mat.uniforms.uErosion.value = p * 0.92;
        mat.uniforms.uColorEdge.value.copy(hs.color);
        mat.uniforms.uOpacity.value = Math.max(0, (1 - p * p) * 1.0);
      }

      // Update pooled Sonic Thrust Cones (Flash Assault Stage 4)
      for (let i = 0; i < SONIC_CONE_POOL_SIZE; i++) {
        const sc = sonicConesRef.current[i];
        const grp = sonicConeGroupRefs.current[i];
        if (!grp) continue;
        if (!sc.active) {
          grp.visible = false;
          continue;
        }
        sc.life -= dt;
        if (sc.life <= 0) {
          sc.active = false;
          grp.visible = false;
          continue;
        }
        const p = 1 - sc.life / sc.maxLife;
        grp.visible = true;
        grp.position.copy(sc.pos);
        // Point +Y beam geometry horizontally along sc.yaw
        grp.rotation.set(Math.PI * 0.5, sc.yaw, 0, 'YXZ');
        const mat = sonicConeMaterials[i];
        mat.uniforms.uTime.value = tNow;
        mat.uniforms.uProgress.value = p;
        mat.uniforms.uOpacity.value = Math.max(0, 1 - p * p);
        mat.uniforms.uColor.value.copy(sc.color);

        const coneA = grp.children[0] as THREE.Mesh | undefined;
        const coneB = grp.children[1] as THREE.Mesh | undefined;
        const ring = grp.children[2] as THREE.Mesh | undefined;
        const widthScale = 1.0 - p * 0.35;
        const lenScale = 0.55 + p * 0.65;
        if (coneA) coneA.scale.set(widthScale, lenScale, 1);
        if (coneB) coneB.scale.set(widthScale, lenScale, 1);
        if (ring) {
          const rs = 0.7 + p * 2.8;
          ring.scale.set(rs, rs, 1);
          ring.position.y = p * 2.4;
          (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - p) * 0.85);
        }
      }

      // Update pooled Ground Dust puffs
      for (let i = 0; i < DUST_POOL_SIZE; i++) {
        const d = dustRef.current[i];
        const mesh = dustMeshRefs.current[i];
        if (!mesh) continue;
        if (!d.active) {
          mesh.visible = false;
          continue;
        }
        d.life -= dt;
        if (d.life <= 0) {
          d.active = false;
          mesh.visible = false;
          continue;
        }
        const p = 1 - d.life / d.maxLife;
        d.pos.addScaledVector(d.vel, dt);
        d.vel.multiplyScalar(Math.exp(-4.5 * dt));
        mesh.visible = true;
        mesh.position.copy(d.pos);
        mesh.lookAt(activeCam.position);
        mesh.scale.setScalar(d.scale * (0.7 + p * 0.9));
        const mat = dustMaterials[i];
        mat.uniforms.uProgress.value = p;
        mat.uniforms.uOpacity.value = Math.max(0, (1 - p) * 0.5);
      }
    });

    return (
      <group>
        {/* Pooled hit & spell sparks */}
        {Array.from({ length: SPARK_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`spark-${i}`}
            ref={(el) => {
              sparkMeshRefs.current[i] = el;
            }}
            geometry={sparkGeo}
            visible={false}
          >
            <meshBasicMaterial
              color="#67e8f9"
              toneMapped={false}
              transparent
              opacity={0.95}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}

        {/* Pooled starburst impact flashes */}
        {Array.from({ length: BURST_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`burst-${i}`}
            ref={(el) => {
              burstMeshRefs.current[i] = el;
            }}
            geometry={burstGeo}
            material={burstMaterials[i]}
            visible={false}
          />
        ))}

        {/* Pooled ground shockwaves */}
        {Array.from({ length: SHOCKWAVE_POOL_SIZE }).map((_, i) => (
          <group
            key={`sw-${i}`}
            ref={(el) => {
              shockwaveGroupRefs.current[i] = el;
            }}
            visible={false}
          >
            <mesh geometry={shockRingGeo} rotation={[-Math.PI / 2, 0, 0]}>
              <meshBasicMaterial
                color="#fde047"
                toneMapped={false}
                transparent
                opacity={0.9}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={shockDiscGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
              <meshBasicMaterial
                color="#f97316"
                toneMapped={false}
                transparent
                opacity={0.35}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={shockFlareGeo}>
              <meshBasicMaterial
                color="#fb923c"
                toneMapped={false}
                transparent
                opacity={0.5}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={shockFlareGeo} rotation={[0, Math.PI / 2, 0]}>
              <meshBasicMaterial
                color="#fb923c"
                toneMapped={false}
                transparent
                opacity={0.5}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ))}

        {/* Pooled Ignis Bolt fire-lance projectiles */}
        {Array.from({ length: FIRE_LANCE_POOL_SIZE }).map((_, i) => (
          <group
            key={`lance-${i}`}
            ref={(el) => {
              lanceGroupRefs.current[i] = el;
            }}
            visible={false}
          >
            <mesh geometry={lancePlaneGeo} material={lanceMaterial} />
            <mesh
              geometry={lancePlaneGeo}
              material={lanceMaterial}
              rotation={[0, Math.PI / 2, 0]}
            />
          </group>
        ))}

        {/* Pooled Crimson Cleave advancing slash waves */}
        {Array.from({ length: CLEAVE_WAVE_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`cleave-${i}`}
            ref={(el) => {
              cleaveMeshRefs.current[i] = el;
            }}
            geometry={cleaveGeo}
            material={cleaveMaterials[i]}
            visible={false}
          />
        ))}

        {/* Pooled Three.js Flame Spiral helices */}
        {Array.from({ length: FLAME_SPIRAL_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`flame-spiral-${i}`}
            ref={(el) => {
              flameSpiralMeshRefs.current[i] = el;
            }}
            geometry={flameSpiralGeo}
            material={flameSpiralMaterials[i]}
            visible={false}
            frustumCulled={false}
          />
        ))}

        {/* Pooled Igris Wrath Blazing Greatarrows */}
        {igrisArrowBuilds.map((arrowBuild, i) => (
          <group
            key={`igris-arrow-${i}`}
            ref={(el) => {
              igrisArrowGroupRefs.current[i] = el;
            }}
            visible={false}
          >
            <primitive object={arrowBuild.group} />
          </group>
        ))}

        {/* Pooled Sukuna-style Furnace Thermobaric Pillars + Core + Shock Dome */}
        {Array.from({ length: IGRIS_FURNACE_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`igris-furnace-${i}`}
            ref={(el) => {
              igrisFurnaceMeshRefs.current[i] = el;
            }}
            geometry={igrisFurnaceGeo}
            material={igrisFurnaceMaterials[i]}
            visible={false}
            frustumCulled={false}
          />
        ))}
        {Array.from({ length: IGRIS_FURNACE_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`igris-furnace-core-${i}`}
            ref={(el) => {
              igrisFurnaceCoreMeshRefs.current[i] = el;
            }}
            geometry={igrisFurnaceGeo}
            material={igrisFurnaceCoreMaterials[i]}
            visible={false}
            frustumCulled={false}
          />
        ))}
        {Array.from({ length: IGRIS_FURNACE_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`igris-furnace-dome-${i}`}
            ref={(el) => {
              igrisFurnaceDomeMeshRefs.current[i] = el;
            }}
            geometry={igrisFurnaceDomeGeo}
            material={igrisFurnaceDomeMaterials[i]}
            visible={false}
            frustumCulled={false}
          />
        ))}
        {Array.from({ length: IGRIS_FURNACE_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`igris-furnace-spiral-${i}`}
            ref={(el) => {
              igrisFurnaceSpiralMeshRefs.current[i] = el;
            }}
            geometry={igrisSpiralGeo}
            material={igrisSpiralMaterials[i]}
            visible={false}
            frustumCulled={false}
          />
        ))}
        {Array.from({ length: IGRIS_FURNACE_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`igris-furnace-scorch-${i}`}
            ref={(el) => {
              igrisFurnaceScorchMeshRefs.current[i] = el;
            }}
            geometry={igrisScorchGeo}
            material={igrisScorchMaterials[i]}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
            frustumCulled={false}
          />
        ))}

        {/* Pooled Zone Spells (Gravity Snare, Veil Sanctuary, Mirage Decoy) */}
        {Array.from({ length: ZONE_POOL_SIZE }).map((_, i) => (
          <group
            key={`zone-${i}`}
            ref={(el) => {
              zoneGroupRefs.current[i] = el;
            }}
            visible={false}
          >
            <mesh
              geometry={zoneGeo}
              material={zoneMaterials[i]}
              rotation={[-Math.PI / 2, 0, 0]}
            />
            <mesh geometry={decoyHologramGeo} visible={false}>
              <meshBasicMaterial
                color="#e879f9"
                toneMapped={false}
                transparent
                opacity={0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={decoyHologramGeo} rotation={[0, Math.PI / 2, 0]} visible={false}>
              <meshBasicMaterial
                color="#f5d0fe"
                toneMapped={false}
                transparent
                opacity={0.55}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ))}

        {/* Pooled Hook Tether arcane beams */}
        {Array.from({ length: TETHER_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`tether-${i}`}
            ref={(el) => {
              tetherMeshRefs.current[i] = el;
            }}
            geometry={tetherGeo}
            material={tetherMaterials[i]}
            visible={false}
          />
        ))}

        {/* Persistent Active Player Buff Rings */}
        <group ref={auraGroupRef} visible={false}>
          <mesh ref={shieldRing1Ref} geometry={auraRingGeo} visible={false}>
            <meshBasicMaterial
              color="#818cf8"
              toneMapped={false}
              transparent
              opacity={0.78}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh ref={shieldRing2Ref} geometry={auraRingGeo} visible={false}>
            <meshBasicMaterial
              color="#eab338"
              toneMapped={false}
              transparent
              opacity={0.62}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh
            ref={windRingRef}
            geometry={auraRingGeo}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.16, 0]}
            visible={false}
          >
            <meshBasicMaterial
              color="#22d3ee"
              toneMapped={false}
              transparent
              opacity={0.72}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>

        {/* Half-Map (480m) 3D Atomic Barrier, Shock Tori, Sculpted Columns, Cracks, Lightning & Domain Pillars */}
        <group ref={atomicGroupRef} visible={false}>
          <pointLight ref={atomicLightRef} color="#c4b5fd" intensity={0} distance={48} decay={1.5} />
          <mesh
            ref={atomicScorchMeshRef}
            geometry={atomicScorchGeo}
            material={atomicScorchMat}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.03, 0]}
            visible={false}
            frustumCulled={false}
          />
          <mesh
            ref={atomicGroundSealMeshRef}
            geometry={atomicGroundSealGeo}
            material={atomicGroundSealMat}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.05, 0]}
            visible={false}
            frustumCulled={false}
          />
          <mesh
            ref={atomicCircleMeshRef}
            geometry={atomicCircleGeo}
            material={atomicCircleMat}
            rotation={[-Math.PI / 2, 0, 0]}
            frustumCulled={false}
          />
          <mesh
            ref={atomicVoidCoreMeshRef}
            geometry={atomicVoidCoreGeo}
            material={atomicVoidCoreMat}
            position={[0, 2.4, 0]}
            visible={false}
            frustumCulled={false}
          />
          <mesh
            ref={atomicVoidShellMeshRef}
            geometry={atomicVoidCoreGeo}
            material={atomicVoidShellMat}
            position={[0, 2.4, 0]}
            visible={false}
            frustumCulled={false}
          />
          {Array.from({ length: ATOMIC_PUFF_POOL }).map((_, i) => (
            <mesh
              key={`atomic-puff-${i}`}
              ref={(el) => {
                atomicPuffRefs.current[i] = el;
              }}
              geometry={atomicPuffGeo}
              material={atomicPuffMat}
              visible={false}
              frustumCulled={false}
            />
          ))}
          <mesh
            ref={atomicSkyCircleMeshRef}
            geometry={atomicCircleGeo}
            material={atomicSkyCircleMat}
            rotation={[Math.PI / 2, 0, 0]}
            position={[0, 92, 0]}
            visible={false}
            frustumCulled={false}
          />
          <mesh
            ref={atomicCrackMeshRef}
            geometry={atomicCrackGeo}
            material={atomicCrackMat}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[0, 0.06, 0]}
            visible={false}
            frustumCulled={false}
          />
          <mesh
            ref={atomicDomeMeshRef}
            geometry={atomicDomeGeo}
            material={atomicDomeMat}
            frustumCulled={false}
          />
          <mesh
            ref={atomicRippleDomeMeshRef}
            geometry={atomicDomeGeo}
            material={atomicRippleDomeMat}
            visible={false}
            frustumCulled={false}
          />
          <mesh
            ref={atomicShockTorusMeshRef}
            geometry={atomicShockTorusGeo}
            material={atomicShockTorusMat}
            visible={false}
            frustumCulled={false}
          />
          <mesh
            ref={atomicShockRing2MeshRef}
            geometry={atomicShockTorusGeo}
            material={atomicShockTorusMat}
            visible={false}
            frustumCulled={false}
          />
          {Array.from({ length: ATOMIC_RING_COUNT }).map((_, i) => (
            <mesh
              key={`atomic-ring-${i}`}
              ref={(el) => {
                atomicRuneRingRefs.current[i] = el;
              }}
              geometry={atomicRuneBandGeo}
              material={atomicRuneBandMat}
              visible={false}
              frustumCulled={false}
            />
          ))}
          {Array.from({ length: ATOMIC_LIGHTNING_POOL }).map((_, i) => (
            <mesh
              key={`atomic-bolt-${i}`}
              ref={(el) => {
                atomicLightningRefs.current[i] = el;
              }}
              geometry={atomicLightningGeo}
              material={atomicLightningMat}
              visible={false}
              frustumCulled={false}
            />
          ))}
          {Array.from({ length: ATOMIC_DEBRIS_POOL }).map((_, i) => (
            <mesh
              key={`atomic-debris-${i}`}
              ref={(el) => {
                atomicDebrisRefs.current[i] = el;
              }}
              geometry={atomicDebrisGeo}
              material={atomicDebrisMat}
              visible={false}
              frustumCulled={false}
            />
          ))}
          <group ref={atomicPillarGroupRef} visible={false}>
            <mesh
              geometry={atomicBeamCoreGeo}
              material={atomicBeamCoreMat}
              frustumCulled={false}
            />
            <mesh
              geometry={atomicBeamMantleGeo}
              material={atomicBeamMantleMat}
              frustumCulled={false}
            />
          </group>
          {Array.from({ length: ATOMIC_DOMAIN_PILLAR_COUNT }).map((_, i) => (
            <group
              key={`atomic-domain-pillar-${i}`}
              ref={(el) => {
                atomicDomainPillarRefs.current[i] = el;
              }}
              visible={false}
            >
              <mesh
                geometry={atomicDomainPillarGeo}
                material={atomicDomainPillarMat}
                frustumCulled={false}
              />
            </group>
          ))}
        </group>

        {/* Pooled Hero-Space Flash Assault Crescent Slashes */}
        {Array.from({ length: HERO_SLASH_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`hero-slash-${i}`}
            ref={(el) => {
              heroSlashMeshRefs.current[i] = el;
            }}
            geometry={heroSlashGeo}
            material={heroSlashMaterials[i]}
            visible={false}
          />
        ))}

        {/* Pooled Sonic Thrust Cones (Flash Assault Stage 4) */}
        {Array.from({ length: SONIC_CONE_POOL_SIZE }).map((_, i) => (
          <group
            key={`sonic-${i}`}
            ref={(el) => {
              sonicConeGroupRefs.current[i] = el;
            }}
            visible={false}
          >
            <mesh geometry={sonicConeGeo} material={sonicConeMaterials[i]} />
            <mesh
              geometry={sonicConeGeo}
              material={sonicConeMaterials[i]}
              rotation={[0, Math.PI / 2, 0]}
            />
            <mesh geometry={sonicRingGeo} rotation={[-Math.PI / 2, 0, 0]}>
              <meshBasicMaterial
                color="#e0f2fe"
                toneMapped={false}
                transparent
                opacity={0.85}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        ))}

        {/* Pooled Soft Ground Dust Puffs */}
        {Array.from({ length: DUST_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`dust-${i}`}
            ref={(el) => {
              dustMeshRefs.current[i] = el;
            }}
            geometry={dustGeo}
            material={dustMaterials[i]}
            visible={false}
          />
        ))}
      </group>
    );
  }
);

CombatVFX.displayName = 'CombatVFX';
