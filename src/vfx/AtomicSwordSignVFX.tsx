/**
 * AtomicSwordSignVFX.tsx
 *
 * Pure procedural Cid Kagenou-inspired Sword Sign & Void Singularity VFX:
 *   - Live 3D glowing ribbon pouring directly off the rigged sword tip while carving the sign
 *   - Crisp inked Canvas2D floating arcane magic seal inscribed in front of the blade
 *   - Gravitational snap-contraction onto the sword tip into a high-contrast dark obsidian void core
 *   - Focused blade-edge PointLight keeping the caster's own silhouette crisp (no dress change, no fog wall)
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { AtomicCinState } from '../systems/AtomicCinematic';
import { getTransformSubPhase, phaseProgress } from '../systems/AtomicCinematic';
import { createCrispMagicSealTexture } from './proceduralVfxTextures';

const TRAIL_SEGMENTS = 44;

export interface AtomicSwordSignVFXProps {
  cinStateRef: React.MutableRefObject<AtomicCinState | null>;
  weaponGroupRef: React.MutableRefObject<THREE.Group | null>;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  playerYawRef?: React.MutableRefObject<number>;
  bladeBaseWorldRef?: React.MutableRefObject<THREE.Vector3>;
  bladeTipWorldRef?: React.MutableRefObject<THREE.Vector3>;
  isFlying?: boolean;
  headBone?: THREE.Object3D | null;
  reducedEffects?: boolean;
}

export function AtomicSwordSignVFX({
  cinStateRef,
  weaponGroupRef,
  playerPosRef,
  playerYawRef,
  bladeBaseWorldRef,
  bladeTipWorldRef,
  isFlying = false,
  headBone = null,
  reducedEffects = false,
}: AtomicSwordSignVFXProps) {
  const rootRef = useRef<THREE.Group>(null);
  const sealGroupRef = useRef<THREE.Group>(null);
  const mainSealRef = useRef<THREE.Mesh>(null);
  const innerSealRef = useRef<THREE.Mesh>(null);
  const voidCoreRef = useRef<THREE.Group>(null);
  const orbitalsGroupRef = useRef<THREE.Group>(null);
  const orbitalARef = useRef<THREE.Mesh>(null);
  const orbitalBRef = useRef<THREE.Mesh>(null);
  const crossFlareRef = useRef<THREE.Mesh>(null);
  const skyHaloRef = useRef<THREE.Mesh>(null);
  const eyeGlintRef = useRef<THREE.Mesh>(null);
  const eyeWorldVecRef = useRef(new THREE.Vector3());
  const lightRef = useRef<THREE.PointLight>(null);

  const trailTipHistRef = useRef<THREE.Vector3[]>(
    Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3())
  );
  const trailBaseHistRef = useRef<THREE.Vector3[]>(
    Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3())
  );
  const trailCountRef = useRef(0);
  const hasPrevSampleRef = useRef(false);
  const sealPosRef = useRef(new THREE.Vector3());
  const focusPosRef = useRef(new THREE.Vector3());
  const bladeBaseVecRef = useRef(new THREE.Vector3());
  const bladeTipVecRef = useRef(new THREE.Vector3());

  const {
    sealTex,
    sealGeo,
    mainSealMat,
    innerSealMat,
    trailGeo,
    trailMat,
    voidCoreGeo,
    voidCoreMat,
    voidRimGeo,
    voidRimMat,
    orbitalGeo,
    orbitalMatA,
    orbitalMatB,
    flareMat,
    skyHaloMat,
    eyeGlintMat,
  } = useMemo(() => {
    const tex = createCrispMagicSealTexture(1024);
    const sGeo = new THREE.PlaneGeometry(1, 1);
    const msMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      color: '#e9d5ff',
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const isMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      color: '#67e8f9',
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const tGeo = new THREE.BufferGeometry();
    const posArr = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const uvArr = new Float32Array(TRAIL_SEGMENTS * 2 * 2);
    const idxArr: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const u = i / Math.max(1, TRAIL_SEGMENTS - 1);
      uvArr[i * 4] = u;
      uvArr[i * 4 + 1] = 0;
      uvArr[i * 4 + 2] = u;
      uvArr[i * 4 + 3] = 1;
      if (i < TRAIL_SEGMENTS - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idxArr.push(a, c, b, b, c, d);
      }
    }
    tGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    tGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    tGeo.setIndex(idxArr);

    const tMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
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
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          // Razor-bright tip leading edge (vUv.x -> 0), tapering smoothly along tail
          float along = pow(clamp(1.0 - vUv.x, 0.0, 1.0), 1.5);
          float across = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
          float edgeBoost = pow(vUv.y, 3.0);
          vec3 violet = vec3(0.66, 0.30, 1.45);
          vec3 tipWhite = vec3(1.1, 1.45, 1.85);
          vec3 col = mix(violet, tipWhite, edgeBoost * 0.75 + along * 0.25);
          float alpha = along * across * uOpacity;
          if (alpha < 0.015) discard;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
        }
      `,
    });

    // High-contrast obsidian void singularity + bright edge ring on blade tip
    const vcGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const vcMat = new THREE.MeshBasicMaterial({
      color: '#05010d',
      transparent: true,
      opacity: 0.96,
      depthWrite: true,
    });
    const vrGeo = new THREE.TorusGeometry(1.16, 0.09, 10, 40);
    const vrMat = new THREE.MeshBasicMaterial({
      color: '#c084fc',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const createOrbitalRingMat = (phaseShift: number) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uShift: { value: phaseShift },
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
          uniform float uShift;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            float ang = atan(p.y, p.x);
            float ringCore = exp(-pow((r - 0.86) * 64.0, 2.0));
            float ringBloom = exp(-pow((r - 0.86) * 20.0, 2.0)) * 0.65;
            float comet = 0.55 + 0.45 * sin(ang * 2.0 - uTime * 7.5 + uShift);
            vec3 col = mix(vec3(0.90, 0.34, 1.45), vec3(1.55, 1.42, 1.85), ringCore);
            float alpha = (ringCore + ringBloom) * comet * uOpacity;
            if (alpha < 0.01) discard;
            gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
          }
        `,
      });

    const orbGeo = new THREE.PlaneGeometry(1, 1);
    const orbMatA = createOrbitalRingMat(0.0);
    const orbMatB = createOrbitalRingMat(2.2);

    const flMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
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
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float d = length(p);
          float hRay = exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 2.4);
          float vRay = exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 3.2);
          float core = exp(-d * d * 24.0);
          float val = (core * 1.4 + hRay * 1.15 + vRay * 0.85) * uOpacity;
          if (val < 0.01) discard;
          vec3 col = mix(vec3(0.95, 0.42, 1.45), vec3(1.8, 1.65, 2.0), clamp(core + hRay * 0.5, 0.0, 1.0));
          gl_FragColor = vec4(col, clamp(val, 0.0, 1.0));
        }
      `,
    });

    return {
      sealTex: tex,
      sealGeo: sGeo,
      mainSealMat: msMat,
      innerSealMat: isMat,
      trailGeo: tGeo,
      trailMat: tMat,
      voidCoreGeo: vcGeo,
      voidCoreMat: vcMat,
      voidRimGeo: vrGeo,
      voidRimMat: vrMat,
      orbitalGeo: orbGeo,
      orbitalMatA: orbMatA,
      orbitalMatB: orbMatB,
      flareMat: flMat,
      skyHaloMat: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uOpacity: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float r = length(p);
            float coreBand = exp(-pow((r - 0.84) * 34.0, 2.0));
            float outerBloom = exp(-pow((r - 0.84) * 11.0, 2.0)) * 0.72;
            vec3 col = mix(vec3(0.72, 0.24, 1.48), vec3(1.65, 1.25, 1.95), coreBand);
            float alpha = (coreBand * 1.15 + outerBloom) * uOpacity;
            if (alpha < 0.01) discard;
            gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
          }
        `,
      }),
      eyeGlintMat: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uOpacity: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uOpacity;
          varying vec2 vUv;
          void main() {
            vec2 p = vUv * 2.0 - 1.0;
            float d = length(p);
            float hStreak = exp(-abs(p.y) * 34.0) * exp(-abs(p.x) * 3.0);
            float vStreak = exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 6.0);
            float core = exp(-d * d * 36.0);
            float val = (core * 1.5 + hStreak * 1.25 + vStreak * 0.65) * uOpacity;
            if (val < 0.01) discard;
            vec3 col = mix(vec3(1.45, 0.22, 0.12), vec3(2.0, 1.45, 1.05), clamp(core, 0.0, 1.0));
            gl_FragColor = vec4(col, clamp(val, 0.0, 1.0));
          }
        `,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      sealTex.dispose();
      sealGeo.dispose();
      mainSealMat.dispose();
      innerSealMat.dispose();
      trailGeo.dispose();
      trailMat.dispose();
      voidCoreGeo.dispose();
      voidCoreMat.dispose();
      voidRimGeo.dispose();
      voidRimMat.dispose();
      orbitalGeo.dispose();
      orbitalMatA.dispose();
      orbitalMatB.dispose();
      flareMat.dispose();
      skyHaloMat.dispose();
      eyeGlintMat.dispose();
    };
  }, [
    sealTex,
    sealGeo,
    mainSealMat,
    innerSealMat,
    trailGeo,
    trailMat,
    voidCoreGeo,
    voidCoreMat,
    voidRimGeo,
    voidRimMat,
    orbitalGeo,
    orbitalMatA,
    orbitalMatB,
    flareMat,
    skyHaloMat,
    eyeGlintMat,
  ]);

  useFrame(({ clock, camera }) => {
    const root = rootRef.current;
    if (!root) return;

    const cin = cinStateRef.current;
    const phase = cin?.phase ?? 'idle';
    const showTrailPhase = phase === 'transformation' || phase === 'charging';
    const showBurstFade = phase === 'detonation' && (cin?.phaseElapsed ?? 9) < 0.45;
    const active = Boolean(cin && (showTrailPhase || showBurstFade));

    root.visible = active;
    if (!active || !cin) {
      trailCountRef.current = 0;
      hasPrevSampleRef.current = false;
      if (lightRef.current) lightRef.current.intensity = 0;
      return;
    }

    const tNow = clock.getElapsedTime();
    const pos = playerPosRef.current;
    const yaw = playerYawRef?.current ?? cin.charYaw;
    const fwdX = Math.sin(yaw);
    const fwdZ = Math.cos(yaw);
    const tip = bladeTipVecRef.current;
    const base = bladeBaseVecRef.current;
    if (weaponGroupRef.current) {
      weaponGroupRef.current.updateMatrixWorld(true);
      base.set(0, 0.16, 0).applyMatrix4(weaponGroupRef.current.matrixWorld);
      tip.set(0, 1.35, 0).applyMatrix4(weaponGroupRef.current.matrixWorld);
    } else if (bladeTipWorldRef && bladeBaseWorldRef) {
      base.copy(bladeBaseWorldRef.current);
      tip.copy(bladeTipWorldRef.current);
    } else {
      base.set(pos.x, pos.y + 1.05, pos.z);
      tip.set(pos.x + fwdX * 1.1, pos.y + 1.25, pos.z + fwdZ * 1.1);
    }
    const subInfo = getTransformSubPhase(cin);

    // 1. Live world-space sword ribbon tracing Cid's strokes
    if (phase === 'transformation' && subInfo.signProgress > 0.01) {
      const tipArr = trailTipHistRef.current;
      const baseArr = trailBaseHistRef.current;
      const moved = !hasPrevSampleRef.current || tipArr[0].distanceToSquared(tip) > 0.0004;
      if (moved) {
        for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
          tipArr[i].copy(tipArr[i - 1]);
          baseArr[i].copy(baseArr[i - 1]);
        }
        // Emphasize crisp edge ribbon near outer blade half so seal calligraphy reads clearly
        baseArr[0].copy(base).lerp(tip, 0.56);
        tipArr[0].copy(tip);
        hasPrevSampleRef.current = true;
        if (trailCountRef.current < TRAIL_SEGMENTS) trailCountRef.current++;
      }
      trailMat.uniforms.uOpacity.value = reducedEffects ? 0.65 : 0.92;
    } else if (phase === 'charging') {
      // Compress drawn sword trail inward toward blade tip before detonation
      const tipArr = trailTipHistRef.current;
      const baseArr = trailBaseHistRef.current;
      const cp = phaseProgress(cin);
      for (let i = 0; i < trailCountRef.current; i++) {
        tipArr[i].lerp(tip, 0.16);
        baseArr[i].lerp(tip, 0.18);
      }
      trailMat.uniforms.uOpacity.value = Math.max(0, (1 - cp * 1.35) * 0.85);
    } else {
      trailMat.uniforms.uOpacity.value = Math.max(
        0,
        (1 - (cin.phaseElapsed / 0.35)) * 0.75
      );
    }

    const posAttr = trailGeo.getAttribute('position') as THREE.BufferAttribute;
    const count = trailCountRef.current;
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const idx = Math.min(i, Math.max(0, count - 1));
      const bPt = count > 0 ? trailBaseHistRef.current[idx] : tip;
      const tPt = count > 0 ? trailTipHistRef.current[idx] : tip;
      posAttr.setXYZ(i * 2, bPt.x, bPt.y, bPt.z);
      posAttr.setXYZ(i * 2 + 1, tPt.x, tPt.y, tPt.z);
    }
    posAttr.needsUpdate = true;
    trailGeo.setDrawRange(0, count >= 2 ? (count - 1) * 6 : 0);

    // 2. Overhead Glowing Magic Circle inscribed directly ABOVE Cid's head as his blade circles overhead!
    if (sealGroupRef.current && mainSealRef.current && innerSealRef.current) {
      const overheadAnchor = sealPosRef.current.set(
        pos.x + fwdX * 0.08,
        pos.y + 2.38,
        pos.z + fwdZ * 0.08
      );

      let sealScale = 0.01;
      let sealAlpha = 0;
      if (phase === 'transformation') {
        const sp = subInfo.signProgress;
        sealScale = 0.35 + sp * 1.45;
        sealAlpha = Math.min(1, sp * 1.55) * 0.96;
        sealGroupRef.current.position.copy(overheadAnchor);
      } else if (phase === 'charging') {
        const cp = phaseProgress(cin);
        const snapT = THREE.MathUtils.clamp(cp / 0.72, 0, 1);
        const easedSnap = snapT * snapT * snapT;
        const focusPt = focusPosRef.current.copy(base).lerp(tip, 0.58);
        sealGroupRef.current.position.copy(overheadAnchor).lerp(focusPt, easedSnap);
        sealScale = THREE.MathUtils.lerp(1.8, 0.16, easedSnap);
        sealAlpha = (1 - Math.max(0, (cp - 0.72) / 0.28)) * 0.98;
      } else {
        sealAlpha = 0;
      }

      sealGroupRef.current.visible = sealAlpha > 0.02;
      if (sealGroupRef.current.visible) {
        // Horizontal halo plane above Cid's head!
        sealGroupRef.current.rotation.set(Math.PI * 0.5, 0, yaw);
        mainSealRef.current.scale.setScalar(sealScale);
        mainSealRef.current.rotation.z = tNow * 1.15;
        mainSealMat.opacity = sealAlpha;

        innerSealRef.current.position.z = 0.06;
        innerSealRef.current.scale.setScalar(sealScale * 0.62);
        innerSealRef.current.rotation.z = -tNow * 1.85;
        innerSealMat.opacity = sealAlpha * 0.9;
      }
    }

    // 3. Dark Obsidian Void Compression Singularity on Blade Center ("...Am...")
    if (voidCoreRef.current) {
      const showCore = phase === 'charging' || showBurstFade;
      voidCoreRef.current.visible = showCore;
      if (showCore) {
        voidCoreRef.current.position.copy(base).lerp(tip, 0.58);
        voidCoreRef.current.lookAt(camera.position);
        if (phase === 'charging') {
          const cp = phaseProgress(cin);
          const pinch = cp > 0.72 ? (cp - 0.72) / 0.28 : 0;
          const r = THREE.MathUtils.lerp(0.05, 0.24, Math.sin(Math.min(1, cp * 1.35) * Math.PI * 0.5)) *
            (1 - pinch * 0.55);
          voidCoreRef.current.scale.setScalar(r);
          voidRimMat.opacity = Math.min(1, cp * 1.8) * (1 - pinch * 0.2);
          voidRimMat.color.set(pinch > 0.15 ? '#67e8f9' : '#c084fc');
        } else {
          const boom = cin.phaseElapsed / 0.45;
          voidCoreRef.current.scale.setScalar(0.16 + boom * 1.45);
          voidRimMat.opacity = Math.max(0, 1 - boom);
        }
      }
    }

    // 4. Tilted Glowing Electron Orbital Rings & Crossguard Star Flare (Anime S1E5 / S1E20)
    if (orbitalsGroupRef.current && orbitalARef.current && orbitalBRef.current) {
      const showOrbitals = !reducedEffects && (phase === 'transformation' || phase === 'charging');
      orbitalsGroupRef.current.visible = showOrbitals;
      if (showOrbitals) {
        const op =
          phase === 'transformation'
            ? Math.min(1, subInfo.signProgress * 1.4) * 0.85
            : 0.92 * (1 - Math.max(0, (phaseProgress(cin) - 0.82) / 0.18));
        orbitalsGroupRef.current.position.set(pos.x, pos.y + 1.18, pos.z);
        const s = phase === 'charging' ? THREE.MathUtils.lerp(2.4, 1.35, phaseProgress(cin)) : 2.1 + subInfo.signProgress * 0.4;
        orbitalARef.current.scale.set(s, s * 0.72, 1);
        orbitalARef.current.rotation.set(0.95 + Math.sin(tNow * 0.8) * 0.12, tNow * 1.45, 0.55);
        orbitalMatA.uniforms.uTime.value = tNow;
        orbitalMatA.uniforms.uOpacity.value = op;

        orbitalBRef.current.scale.set(s * 0.92, s * 0.68, 1);
        orbitalBRef.current.rotation.set(-0.85, -tNow * 1.25, -0.62);
        orbitalMatB.uniforms.uTime.value = tNow;
        orbitalMatB.uniforms.uOpacity.value = op * 0.9;
      }
    }

    if (crossFlareRef.current) {
      const showFlare = phase === 'charging' || showBurstFade;
      crossFlareRef.current.visible = showFlare;
      if (showFlare) {
        crossFlareRef.current.position.copy(base).lerp(tip, 0.15);
        crossFlareRef.current.lookAt(camera.position);
        const cp = phase === 'charging' ? phaseProgress(cin) : 1 - cin.phaseElapsed / 0.45;
        const fScale = 0.55 + Math.sin(Math.min(1, cp) * Math.PI) * 1.45;
        crossFlareRef.current.scale.setScalar(Math.max(0.1, fScale));
        flareMat.uniforms.uOpacity.value = THREE.MathUtils.clamp(cp * 1.35, 0, 1);
      }
    }

    // 5. Blood-Moon Poster Airborne Halo Ring & Crimson Eye Glint when casting Atomic while flying
    if (skyHaloRef.current) {
      const showHalo = isFlying && (phase === 'transformation' || phase === 'charging' || showBurstFade);
      skyHaloRef.current.visible = showHalo;
      if (showHalo) {
        skyHaloRef.current.position.set(pos.x, pos.y + 3.05, pos.z);
        skyHaloRef.current.rotation.set(Math.PI * 0.5, 0, 0);
        const haloGrow =
          phase === 'transformation'
            ? THREE.MathUtils.lerp(1.8, 4.8, Math.min(1, cin.phaseElapsed / 0.55))
            : phase === 'charging'
              ? 4.8 + Math.sin(tNow * 3.2) * 0.12
              : 4.8 + (cin.phaseElapsed / 0.45) * 3.5;
        skyHaloRef.current.scale.setScalar(haloGrow);
        skyHaloMat.uniforms.uOpacity.value =
          phase === 'detonation'
            ? Math.max(0, 1 - cin.phaseElapsed / 0.45) * 0.95
            : Math.min(1, cin.totalElapsed * 3.2) * 0.95;
      }
    }

    if (eyeGlintRef.current) {
      const showEye = isFlying && (phase === 'transformation' || phase === 'charging');
      eyeGlintRef.current.visible = showEye;
      if (showEye) {
        const eyePos = eyeWorldVecRef.current;
        if (headBone) {
          headBone.updateMatrixWorld(true);
          headBone.getWorldPosition(eyePos);
          // Offset slightly forward & right to sit cleanly over right eye under hood shadow
          const rgtX = Math.cos(yaw);
          const rgtZ = -Math.sin(yaw);
          eyePos.x += fwdX * 0.13 + rgtX * 0.036;
          eyePos.y += 0.055;
          eyePos.z += fwdZ * 0.13 + rgtZ * 0.036;
        } else {
          eyePos.set(pos.x + fwdX * 0.13, pos.y + 1.68, pos.z + fwdZ * 0.13);
        }
        eyeGlintRef.current.position.copy(eyePos);
        eyeGlintRef.current.lookAt(camera.position);
        const pulse = 0.28 + 0.05 * Math.sin(tNow * 9.0);
        eyeGlintRef.current.scale.set(pulse * 1.45, pulse * 0.85, 1);
        eyeGlintMat.uniforms.uOpacity.value = Math.min(1, cin.totalElapsed * 4.0) * 0.96;
      }
    }

    // 6. Crisp Sword-Blade Rim Light keeping face/hair/stance clear against eclipse sky
    if (lightRef.current) {
      lightRef.current.position.set(
        tip.x + fwdX * 0.35,
        tip.y + 0.35,
        tip.z + fwdZ * 0.35
      );
      lightRef.current.intensity =
        phase === 'transformation'
          ? 2.4 + subInfo.signProgress * 2.2
          : phase === 'charging'
            ? 4.6
            : 2.5;
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      <pointLight ref={lightRef} color="#c084fc" intensity={0} distance={7.5} decay={2} />

      <mesh geometry={trailGeo} material={trailMat} frustumCulled={false} />

      <group ref={sealGroupRef} visible={false}>
        <mesh
          ref={mainSealRef}
          geometry={sealGeo}
          material={mainSealMat}
          frustumCulled={false}
        />
        <mesh
          ref={innerSealRef}
          geometry={sealGeo}
          material={innerSealMat}
          frustumCulled={false}
        />
      </group>

      <group ref={voidCoreRef} visible={false}>
        <mesh geometry={voidCoreGeo} material={voidCoreMat} frustumCulled={false} />
        <mesh geometry={voidRimGeo} material={voidRimMat} frustumCulled={false} />
      </group>

      <group ref={orbitalsGroupRef} visible={false}>
        <mesh ref={orbitalARef} geometry={orbitalGeo} material={orbitalMatA} frustumCulled={false} />
        <mesh ref={orbitalBRef} geometry={orbitalGeo} material={orbitalMatB} frustumCulled={false} />
      </group>

      <mesh ref={crossFlareRef} geometry={orbitalGeo} material={flareMat} visible={false} frustumCulled={false} />
      <mesh ref={skyHaloRef} geometry={orbitalGeo} material={skyHaloMat} visible={false} frustumCulled={false} />
      <mesh ref={eyeGlintRef} geometry={orbitalGeo} material={eyeGlintMat} visible={false} frustumCulled={false} />
    </group>
  );
}
