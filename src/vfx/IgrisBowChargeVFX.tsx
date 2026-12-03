/**
 * IgrisBowChargeVFX.tsx
 *
 * Sukuna "Fuga / Open Furnace" Pure-Fire Hand-Cast Sequence & Blazing Flame Arrow:
 *  - Zero wooden/metal bow, zero bowstring, zero solid metal arrow.
 *  - Morphs continuously between the player's open hands across 3 unmistakable phases:
 *     1) Summon Fireball (0% -> 34%): roaring turbulent volumetric fireball ignites between the palms.
 *     2) Twist (28% -> 72%): fireball compresses and spins violently into a helical plasma vortex.
 *     3) Stretch into Flame Arrow (62% -> 100%): twisted flames stretch longitudinally into a
 *        razor-sharp, incandescent pure-fire Sukuna Flame Arrow ready to launch.
 *  - Exports `buildSculptedGreatarrowGroup` as the pure compressed-flame projectile for CombatVFX.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { sharedIgrisFurnaceUniform } from './atomicEnvState';

const HAND_FIRE_PUFFS = 220;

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
  camYawRef?: React.MutableRefObject<number>;
  muzzleWorldPosRef?: React.MutableRefObject<THREE.Vector3>;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Custom tapered 3D twisted flame-tongue ribbon prism along Z (`zStart -> zEnd`).
 * Built directly from parametric triangles (zero raw Three.js geometric primitives).
 */
function createFlameTongueRibbonGeometry(
  strandPhase: number,
  zStart: number,
  zEnd: number,
  baseRadius: number,
  tipRadius: number,
  turns: number,
  halfWidth: number,
  segments = 44
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const z = THREE.MathUtils.lerp(zStart, zEnd, t);
    const theta = strandPhase + t * Math.PI * 2 * turns;
    const bulge = Math.sin(t * Math.PI);
    const r = THREE.MathUtils.lerp(baseRadius, tipRadius, t) * (0.55 + 0.65 * bulge);

    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const cx = cos * r;
    const cy = sin * r;

    const taper = Math.max(0.04, Math.pow(bulge, 0.72));
    const hw = halfWidth * taper;
    const ht = Math.max(0.008, hw * 0.34);

    // Local ribbon cross-section oriented radially + tangentially
    const wx = -sin;
    const wy = cos;
    const nx = cos;
    const ny = sin;

    const ringPts: Array<[number, number, number, number]> = [
      [cx + nx * ht, cy + ny * ht, z, 0.5],
      [cx + wx * hw, cy + wy * hw, z, 0.0],
      [cx - nx * ht, cy - ny * ht, z, 0.5],
      [cx - wx * hw, cy - wy * hw, z, 1.0],
      [cx + nx * ht, cy + ny * ht, z, 0.5],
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

/**
 * Parametric organic plasma spindle/core geometry along Z (`zBack -> zTip`),
 * smoothly tapering to a razor-sharp arrowhead point at +Z and fiery tail at -Z.
 */
function createPlasmaArrowCoreGeometry(
  zBack = -1.05,
  zTip = 1.48,
  maxRadius = 0.095,
  lengthSegs = 28,
  radialSegs = 14
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= lengthSegs; iz++) {
    const t = iz / lengthSegs;
    const z = THREE.MathUtils.lerp(zBack, zTip, t);
    // Arrow profile: slender tail -> swelling blazing waist -> flared broadhead shoulder -> sharp needle tip
    let r = maxRadius;
    if (t < 0.72) {
      const u = t / 0.72;
      r *= 0.25 + Math.sin(u * Math.PI * 0.85) * 0.65;
    } else if (t < 0.80) {
      const u = (t - 0.72) / 0.08;
      r *= THREE.MathUtils.lerp(0.68, 1.42, u);
    } else {
      const u = (t - 0.80) / 0.20;
      r *= 1.42 * (1.0 - Math.pow(u, 0.85));
    }
    r = Math.max(0.001, r);

    for (let ir = 0; ir <= radialSegs; ir++) {
      const v = ir / radialSegs;
      const phi = v * Math.PI * 2;
      const lobe = 1.0 + (t > 0.70 ? 0.22 * Math.cos(phi * 4.0) : 0.08 * Math.sin(phi * 3.0 + t * 12.0));
      positions.push(Math.cos(phi) * r * lobe, Math.sin(phi) * r * lobe, z);
      uvs.push(t, v);
    }
  }

  const stride = radialSegs + 1;
  for (let iz = 0; iz < lengthSegs; iz++) {
    for (let ir = 0; ir < radialSegs; ir++) {
      const a = iz * stride + ir;
      const b = a + 1;
      const c = a + stride;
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

/** Animated swirling pure-flame material for the twisted strands & compressed arrow core. */
function createPureFlameShaderMaterial(
  coreHot = true,
  intensity = 1.0
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uTwistSpin: { value: 0 },
      uIntensity: { value: intensity },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uTwistSpin;
      varying vec2 vUv;
      varying vec3 vNormalV;
      void main() {
        vUv = uv;
        vec3 pos = position;
        // Subtle organic flame ripple along shaft/strands
        float wave = sin(uv.x * 16.0 - uTime * 14.0 + uTwistSpin) * 0.016 * sin(uv.x * 3.14159);
        pos.xy += normal.xy * wave;
        vNormalV = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uIntensity;
      varying vec2 vUv;
      varying vec3 vNormalV;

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
        float flowA = vnoise(vec2(vUv.x * 12.0 - uTime * 7.5, vUv.y * 6.0 + uTime * 2.4));
        float flowB = vnoise(vec2(vUv.x * 24.0 - uTime * 11.5, vUv.y * 12.0 - uTime * 3.8));
        float flame = flowA * 0.62 + flowB * 0.38;

        float edgeV = 1.0 - abs(vUv.y - 0.5) * 2.0;
        float lenFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.88, 1.0, vUv.x));
        float mask = ${coreHot ? 'smoothstep(0.18, 0.78, flame + 0.32)' : 'smoothstep(0.28, 0.84, flame + edgeV * 0.35)'};

        vec3 crimson = vec3(1.35, 0.18, 0.04);
        vec3 molten = vec3(2.15, 0.78, 0.12);
        vec3 whiteHot = vec3(2.8, 2.35, 1.45);

        vec3 col = mix(crimson, molten, smoothstep(0.25, 0.68, flame + ${coreHot ? '0.28' : '0.0'}));
        col = mix(col, whiteHot, smoothstep(0.65, 0.96, flame + ${coreHot ? '0.35' : '0.05'}));

        float alpha = mask * lenFade * ${coreHot ? '0.92' : '0.78'} * uOpacity;
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(col * uIntensity, clamp(alpha, 0.0, 0.96));
      }
    `,
  });
}

/** Volumetric turbulent flame cloud shader (`THREE.Points`) for fireball, twisting vortex, and arrow wake. */
function createHandFirePointsMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uViewportHeight: { value: 900 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aMeta; // x = worldDiameterM, y = temp(0..1), z = opacity, w = seed
      uniform float uViewportHeight;
      varying float vTemp;
      varying float vAlpha;
      varying float vSeed;

      void main() {
        vTemp = aMeta.y;
        vAlpha = aMeta.z;
        vSeed = aMeta.w;
        vec4 mvPos = viewMatrix * vec4(position, 1.0);
        float dist = max(0.6, -mvPos.z);
        float pxPerM = uViewportHeight * 0.5 * projectionMatrix[1][1] / dist;
        gl_PointSize = clamp(aMeta.x * pxPerM, 2.0, 190.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying float vTemp;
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
        if (vAlpha < 0.01) discard;
        vec2 p = gl_PointCoord - vec2(0.5);
        float r = length(p) * 2.0;
        if (r > 1.0) discard;

        float ang = vSeed * 6.28318 + uTime * (1.8 + fract(vSeed * 9.0) * 1.8);
        float cs = cos(ang);
        float sn = sin(ang);
        vec2 rp = mat2(cs, -sn, sn, cs) * p;
        float n = vnoise(rp * 4.8 + vec2(vSeed * 15.0, -uTime * 3.8));
        float n2 = vnoise(rp * 9.5 + vec2(-uTime * 2.1, uTime * 5.2));
        float turb = n * 0.65 + n2 * 0.35;

        float mask = 1.0 - smoothstep(0.16, 0.96, r + (turb - 0.45) * 0.68);
        if (mask < 0.02) discard;

        float localT = clamp(vTemp * (1.25 - r * 0.42) + (turb - 0.45) * 0.35, 0.0, 1.0);
        vec3 darkFlame = vec3(0.22, 0.03, 0.02);
        vec3 crimson = vec3(1.25, 0.16, 0.03);
        vec3 orange = vec3(2.05, 0.72, 0.10);
        vec3 whiteGold = vec3(2.75, 2.35, 1.38);

        vec3 col = darkFlame;
        col = mix(col, crimson, smoothstep(0.12, 0.40, localT));
        col = mix(col, orange, smoothstep(0.38, 0.72, localT));
        col = mix(col, whiteGold, smoothstep(0.70, 0.96, localT));

        gl_FragColor = vec4(col, clamp(mask * vAlpha, 0.0, 0.94));
      }
    `,
  });
}

/**
 * Pure-Fire Sukuna Flame Arrow projectile group (used in CombatVFX projectile flight):
 *  - Zero solid metal/wood parts: compressed white-gold plasma lance core +
 *    4 twisted helical flame strands + outer turbulent crimson plasma sheath.
 */
export function buildSculptedGreatarrowGroup(intensity = 1): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const coreMat = createPureFlameShaderMaterial(true, 1.15 * intensity);
  const strandMat = createPureFlameShaderMaterial(false, 1.05 * intensity);
  mats.push(coreMat, strandMat);

  // Compressed incandescent white-gold plasma core spear
  const coreGeo = createPlasmaArrowCoreGeometry(-1.05, 1.54, 0.088, 28, 14);
  geos.push(coreGeo);
  group.add(new THREE.Mesh(coreGeo, coreMat));

  // Secondary wider translucent flame envelope around core
  const envelopeGeo = createPlasmaArrowCoreGeometry(-1.25, 1.46, 0.165, 24, 14);
  geos.push(envelopeGeo);
  group.add(new THREE.Mesh(envelopeGeo, strandMat));

  // 4 twisted helical flame ribbons coiling around the compressed fire shaft
  for (let i = 0; i < 4; i++) {
    const strandGeo = createFlameTongueRibbonGeometry(
      (i * Math.PI) / 2,
      -1.22,
      1.18,
      0.24,
      0.04,
      2.2,
      0.085,
      36
    );
    geos.push(strandGeo);
    group.add(new THREE.Mesh(strandGeo, strandMat));
  }

  return {
    group,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

export function IgrisBowChargeVFX({
  isCharging,
  isReleasing,
  charge01Ref,
  leftHandBone,
  rightHandBone,
  playerPosRef,
  playerYawRef,
  aimPitchRef,
  camYawRef,
  muzzleWorldPosRef,
}: IgrisBowChargeVFXProps) {
  const { size } = useThree();
  const worldAimGroupRef = useRef<THREE.Group>(null);
  const stretchedArrowGroupRef = useRef<THREE.Group>(null);
  const twistGroupRef = useRef<THREE.Group>(null);
  const releaseFlashRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const twistAngleRef = useRef(0);

  const arrowAsset = useMemo(() => buildSculptedGreatarrowGroup(1.18), []);

  const puffSeeds = useMemo(
    () =>
      Array.from({ length: HAND_FIRE_PUFFS }, (_, i) => ({
        angle: (i / HAND_FIRE_PUFFS) * Math.PI * 2 * 5.0 + (i % 7) * 0.41,
        elev: Math.acos(1 - 2 * ((i + 0.5) / HAND_FIRE_PUFFS)),
        radFrac: 0.25 + ((i * 0.6180339) % 0.75),
        zFrac: ((i * 0.381966) % 1) * 2 - 1, // -1 (tail) .. +1 (tip)
        speed: 1.4 + ((i * 0.29) % 2.1),
        size: 0.14 + ((i * 0.17) % 0.26),
        seed: (i * 0.754877) % 1,
      })),
    []
  );

  const {
    fireGeo,
    firePosAttr,
    fireMetaAttr,
    fireMat,
    twistStrandGeos,
    twistStrandMat,
    flashCoreGeo,
    flashCoreMat,
  } = useMemo(() => {
    const fPos = new Float32Array(HAND_FIRE_PUFFS * 3);
    const fMeta = new Float32Array(HAND_FIRE_PUFFS * 4);
    const fGeo = new THREE.BufferGeometry();
    const posA = new THREE.BufferAttribute(fPos, 3);
    posA.setUsage(THREE.DynamicDrawUsage);
    const metaA = new THREE.BufferAttribute(fMeta, 4);
    metaA.setUsage(THREE.DynamicDrawUsage);
    fGeo.setAttribute('position', posA);
    fGeo.setAttribute('aMeta', metaA);
    const fMat = createHandFirePointsMaterial();

    // 6 helical flame ribbons used during the Fireball -> Twist -> Stretch morph
    const sGeos = Array.from({ length: 6 }, (_, i) =>
      createFlameTongueRibbonGeometry(
        (i / 6) * Math.PI * 2,
        -0.48,
        0.48,
        0.26,
        0.22,
        1.8,
        0.095,
        36
      )
    );
    const sMat = createPureFlameShaderMaterial(false, 1.25);

    const flGeo = createPlasmaArrowCoreGeometry(-0.42, 0.52, 0.28, 18, 12);
    const flMat = createPureFlameShaderMaterial(true, 1.35);

    return {
      fireGeo: fGeo,
      firePosAttr: posA,
      fireMetaAttr: metaA,
      fireMat: fMat,
      twistStrandGeos: sGeos,
      twistStrandMat: sMat,
      flashCoreGeo: flGeo,
      flashCoreMat: flMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      arrowAsset.dispose();
      fireGeo.dispose();
      fireMat.dispose();
      for (const g of twistStrandGeos) g.dispose();
      twistStrandMat.dispose();
      flashCoreGeo.dispose();
      flashCoreMat.dispose();
    };
  }, [
    arrowAsset,
    fireGeo,
    fireMat,
    twistStrandGeos,
    twistStrandMat,
    flashCoreGeo,
    flashCoreMat,
  ]);

  const _frontPalmPos = useMemo(() => new THREE.Vector3(), []);
  const _backPalmPos = useMemo(() => new THREE.Vector3(), []);
  const _anchorPos = useMemo(() => new THREE.Vector3(), []);
  const _shoulderForward = useMemo(() => new THREE.Vector3(), []);
  const _aimDir = useMemo(() => new THREE.Vector3(), []);
  const _fwdZ = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const _aimQuat = useMemo(() => new THREE.Quaternion(), []);

  useFrame(({ clock }, delta) => {
    const active = isCharging || isReleasing;
    const grp = worldAimGroupRef.current;
    if (!grp) return;

    if (!active) {
      grp.visible = false;
      sharedIgrisFurnaceUniform.value.z = 0;
      twistAngleRef.current = 0;
      return;
    }

    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const charge = clamp01(charge01Ref.current);

    // Engage apocalyptic crimson sky tension immediately as the flames ignite in the hands
    sharedIgrisFurnaceUniform.value.z = isCharging
      ? Math.min(1, 0.42 + charge * 0.58)
      : isReleasing
        ? 0.94
        : 0;

    // Exact camera-aligned firing axis
    const yaw = camYawRef ? camYawRef.current : playerYawRef.current + Math.PI;
    const pitch = aimPitchRef.current;
    const cosP = Math.cos(pitch);
    _aimDir.set(-Math.sin(yaw) * cosP, -Math.sin(pitch), -Math.cos(yaw) * cosP).normalize();

    const pPos = playerPosRef.current;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    _shoulderForward.set(
      pPos.x - rightX * 0.14 + _aimDir.x * 0.72,
      pPos.y + 1.38 + _aimDir.y * 0.72,
      pPos.z - rightZ * 0.14 + _aimDir.z * 0.72
    );

    if (leftHandBone) {
      leftHandBone.getWorldPosition(_frontPalmPos);
      const relX = _frontPalmPos.x - pPos.x;
      const relZ = _frontPalmPos.z - pPos.z;
      const fwdDot = relX * _aimDir.x + relZ * _aimDir.z;
      if (fwdDot < 0.48) {
        _frontPalmPos.addScaledVector(_aimDir, 0.48 - fwdDot);
      }
      _frontPalmPos.y = Math.max(_frontPalmPos.y, pPos.y + 1.24);
    } else {
      _frontPalmPos.copy(_shoulderForward);
    }

    let handSep = 0.25 + charge * 0.58;
    if (rightHandBone) {
      rightHandBone.getWorldPosition(_backPalmPos);
      const measuredSep = _frontPalmPos.distanceTo(_backPalmPos);
      if (measuredSep > 0.12 && measuredSep < 1.35) {
        handSep = THREE.MathUtils.lerp(handSep, measuredSep, 0.55);
      }
      // Position flame core between the two hands (closer to front hand as arrow stretches forward)
      const stretchMidBias = 0.5 + smoothstep(0.58, 0.96, charge) * 0.22;
      _anchorPos.lerpVectors(_backPalmPos, _frontPalmPos, stretchMidBias);
    } else {
      _anchorPos.copy(_frontPalmPos).addScaledVector(_aimDir, -0.15);
    }

    grp.visible = true;
    grp.position.copy(_anchorPos);
    _aimQuat.setFromUnitVectors(_fwdZ, _aimDir);
    grp.quaternion.copy(_aimQuat);

    if (muzzleWorldPosRef) {
      muzzleWorldPosRef.current.copy(_frontPalmPos).addScaledVector(_aimDir, 0.75);
    }

    // 3-Stage Sukuna Fuga Morphing Curves:
    //  Stage 1 (0.00 -> 0.36): Summon roaring volumetric fireball between palms
    //  Stage 2 (0.28 -> 0.72): Twist fireball into a tightly coiled helical vortex
    //  Stage 3 (0.60 -> 0.98): Stretch the twisted flames longitudinally into a sharp Flame Arrow!
    const effCharge = isReleasing ? 1.0 : charge;
    const summonT = smoothstep(0.0, 0.26, effCharge);
    const twistT = smoothstep(0.28, 0.72, effCharge);
    const stretchT = smoothstep(0.60, 0.96, effCharge);
    const releaseFade = isReleasing ? 0.35 : 1.0;

    // Spin rate ramps wildly during Twist phase and holds blazing vortex torque when stretched
    const spinRate = 3.5 + twistT * 19.0 + stretchT * 7.5;
    twistAngleRef.current += dt * spinRate;

    // 1. Update Volumetric Fireball / Vortex / Stretched Arrow Flame Puffs
    const pPosArr = firePosAttr.array as Float32Array;
    const pMetaArr = fireMetaAttr.array as Float32Array;
    fireMat.uniforms.uTime.value = t;
    fireMat.uniforms.uViewportHeight.value = Math.max(360, size.height);

    // Radial compression as fireball twists -> sharp tight shaft when stretched
    const sphereRadius = (0.24 + summonT * 0.24) * (1.0 - twistT * 0.35) * (1.0 - stretchT * 0.52);
    const stretchHalfLen = 0.16 + stretchT * 1.18 + Math.max(0, handSep - 0.3) * 0.25;

    for (let i = 0; i < HAND_FIRE_PUFFS; i++) {
      const sd = puffSeeds[i];
      const lifeProg = (t * sd.speed + sd.seed) % 1;

      // Spherical coordinates during Summon -> compress into helical vortex -> stretch along Z shaft
      const sinE = Math.sin(sd.elev);
      const cosE = Math.cos(sd.elev);
      const twistAng =
        sd.angle +
        twistAngleRef.current * (0.45 + twistT * 0.85) +
        sd.zFrac * (2.5 + twistT * 6.5);

      // Pure fireball radial vs stretched arrow longitudinal profile
      const arrowTaper =
        stretchT > 0.05
          ? sd.zFrac > 0.45
            ? Math.max(0.15, 1.0 - (sd.zFrac - 0.45) / 0.55)
            : 1.0 + (0.45 - sd.zFrac) * 0.28
          : 1.0;
      const rLocal = sphereRadius * sd.radFrac * (0.75 + 0.35 * sinE) * arrowTaper * (1.0 + lifeProg * 0.22);

      const lx = Math.cos(twistAng) * rLocal;
      const ly = Math.sin(twistAng) * rLocal;
      const lz =
        (1.0 - stretchT) * cosE * (0.28 + summonT * 0.18) +
        stretchT * (sd.zFrac * stretchHalfLen - lifeProg * 0.28);

      const i3 = i * 3;
      const i4 = i * 4;
      pPosArr[i3] = lx;
      pPosArr[i3 + 1] = ly;
      pPosArr[i3 + 2] = lz;

      const puffDia =
        sd.size *
        (0.75 + summonT * 0.45) *
        (1.0 - stretchT * 0.28) *
        (1.0 - lifeProg * 0.32);
      const temp = clamp01(0.55 + effCharge * 0.45 - sd.radFrac * 0.28 - lifeProg * 0.22);
      const alpha =
        Math.sin(lifeProg * Math.PI) *
        (0.55 + summonT * 0.45) *
        releaseFade;

      pMetaArr[i4] = puffDia;
      pMetaArr[i4 + 1] = temp;
      pMetaArr[i4 + 2] = alpha;
      pMetaArr[i4 + 3] = sd.seed;
    }
    firePosAttr.needsUpdate = true;
    fireMetaAttr.needsUpdate = true;

    // 2. Twisted Helical Flame Strands (grow during Twist, stretch along Z as Flame Arrow forms)
    if (twistGroupRef.current) {
      const showTwist = isCharging && twistT > 0.04;
      twistGroupRef.current.visible = showTwist;
      if (showTwist) {
        twistGroupRef.current.rotation.z = twistAngleRef.current;
        const radShrink = 1.15 - stretchT * 0.58;
        const zStretch = 0.65 + stretchT * 2.15;
        twistGroupRef.current.scale.set(radShrink, radShrink, zStretch);
        twistStrandMat.uniforms.uTime.value = t;
        twistStrandMat.uniforms.uTwistSpin.value = twistAngleRef.current;
        twistStrandMat.uniforms.uOpacity.value = twistT * (1.0 - stretchT * 0.35);
      }
    }

    // 3. Stretched Sukuna Pure-Fire Flame Arrow (emerges smoothly as twist stretches into final arrow!)
    if (stretchedArrowGroupRef.current) {
      const showArrow = isCharging && stretchT > 0.06;
      stretchedArrowGroupRef.current.visible = showArrow;
      if (showArrow) {
        stretchedArrowGroupRef.current.rotation.z = twistAngleRef.current * 0.85;
        const lenScale = 0.42 + stretchT * 0.72;
        const girthScale = 0.65 + stretchT * 0.42;
        stretchedArrowGroupRef.current.scale.set(girthScale, girthScale, lenScale);
        stretchedArrowGroupRef.current.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
            obj.material.uniforms.uTime.value = t;
            obj.material.uniforms.uTwistSpin.value = twistAngleRef.current;
            obj.material.uniforms.uOpacity.value = stretchT;
          }
        });
      }
    }

    // 4. Inner Glowing Plasma Heart (pulsing fireball core -> sharp release flare)
    if (releaseFlashRef.current) {
      releaseFlashRef.current.visible = true;
      const coreScale = isReleasing
        ? 0.55
        : (0.45 + summonT * 0.45) * (1.0 - stretchT * 0.45);
      releaseFlashRef.current.scale.set(coreScale, coreScale, coreScale + stretchT * 1.15);
      flashCoreMat.uniforms.uTime.value = t;
      flashCoreMat.uniforms.uOpacity.value = (0.65 + effCharge * 0.35) * releaseFade;
    }

    if (lightRef.current) {
      lightRef.current.intensity = isCharging ? 3.5 + charge * 11.0 : 2.0;
    }
  });

  if (!isCharging && !isReleasing) return null;

  return (
    <group ref={worldAimGroupRef} visible={false}>
      {/* Dynamic Turbulent Volumetric Fireball -> Vortex -> Flame Wake */}
      <points geometry={fireGeo} material={fireMat} frustumCulled={false} renderOrder={4} />

      {/* Incandescent Inner Fireball / Stretched Spindle Core */}
      <mesh ref={releaseFlashRef} geometry={flashCoreGeo} material={flashCoreMat} />

      {/* Twisting Helical Flame Strands (Phase 2 Twist -> Phase 3 Stretch) */}
      <group ref={twistGroupRef} visible={false}>
        {twistStrandGeos.map((g, idx) => (
          <mesh key={`twist-flame-${idx}`} geometry={g} material={twistStrandMat} />
        ))}
      </group>

      {/* Final Stretched Sukuna Pure-Fire Flame Arrow (Phase 3) */}
      <group ref={stretchedArrowGroupRef} visible={false}>
        <primitive object={arrowAsset.group} />
      </group>

      {/* Intense Warm Furnace Point Light */}
      <pointLight
        ref={lightRef}
        position={[0, 0.12, 0.25]}
        color="#ff6b1a"
        intensity={4.5}
        distance={18}
        decay={1.8}
      />
    </group>
  );
}
