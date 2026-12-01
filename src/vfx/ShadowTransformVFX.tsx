/**
 * ShadowTransformVFX.tsx
 * Choreographed 3D Shadow Transformation VFX anchored directly to the active character
 * skeleton sockets across Phases 1–9:
 *   - 3D CatmullRomCurve3 TubeGeometry helical orbital ribbons (zero rectangular planes, zero flat RingGeometry)
 *   - Contoured wisp motes rising along the active limb / body part
 *   - 1 pooled character rim/fill PointLight keeping face, hair & dark cloth readable
 *   - 1 controlled Phase 9 inward contraction & purple energy pulse (no white screen flash)
 *   - Mobile `reducedEffects` mode & zero per-frame allocations.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CharacterBoneSockets } from '../entities/ModularCharacter';
import {
  AtomicCinState,
  getTransformSubPhase,
} from '../systems/AtomicCinematic';

const RIBBON_COUNT = 4;
const WISP_POOL_SIZE = 24;

interface WispSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
}

export interface ShadowTransformVFXProps {
  cinStateRef: React.MutableRefObject<AtomicCinState | null>;
  sockets: CharacterBoneSockets | null;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  reducedEffects?: boolean;
}

/** Builds a curved 3D helical arc TubeGeometry that wraps cleanly around limbs/torso without planes. */
function createOrbitalStrandGeometry(turns = 0.85, radialPitch = 0.28): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * Math.PI * 2 * turns;
    const r = 1.0 - t * 0.14;
    const y = (t - 0.5) * radialPitch;
    pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 24, 0.016, 6, false);
}

function createEnergyStrandMaterial(baseColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.FrontSide,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color(baseColor) },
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
        float taper = sin(vUv.x * 3.14159265);
        float flow = smoothstep(0.0, 0.35, fract(vUv.x * 1.5 - uTime * 1.6)) *
                     (1.0 - smoothstep(0.65, 1.0, fract(vUv.x * 1.5 - uTime * 1.6)));
        float alpha = taper * (0.45 + 0.55 * flow) * uOpacity;
        if (alpha < 0.02) discard;
        vec3 col = mix(uColor, vec3(0.78, 0.72, 1.0), flow * 0.45);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createContourPulseMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: true,
    side: THREE.FrontSide,
    uniforms: {
      uOpacity: { value: 0 },
      uColor: { value: new THREE.Color('#7c3aed') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float rim = pow(1.0 - abs(dot(n, v)), 2.8);
        float alpha = clamp(rim * uOpacity, 0.0, 0.55);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(uColor * 1.15, alpha);
      }
    `,
  });
}

export function ShadowTransformVFX({
  cinStateRef,
  sockets,
  playerPosRef,
  reducedEffects = false,
}: ShadowTransformVFXProps) {
  const rootRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const pulseSphereRef = useRef<THREE.Mesh>(null);
  const ribbonRefs = useRef<Array<THREE.Mesh | null>>([]);
  const wispMeshRefs = useRef<Array<THREE.Mesh | null>>([]);

  const wispsRef = useRef<WispSlot[]>(
    Array.from({ length: WISP_POOL_SIZE }, () => ({
      active: false,
      life: 0,
      maxLife: 0.7,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      scale: 1,
    }))
  );
  const wispAccumRef = useRef(0);
  const targetAnchorPosRef = useRef(new THREE.Vector3());
  const smoothAnchorPosRef = useRef(new THREE.Vector3());
  const boneTmpRef = useRef(new THREE.Vector3());
  const hasInitializedAnchorRef = useRef(false);

  const {
    strandGeo,
    strandMats,
    wispGeo,
    wispMat,
    pulseGeo,
    pulseMat,
  } = useMemo(() => {
    const sGeo = createOrbitalStrandGeometry(0.9, 0.34);
    const sMats = [
      createEnergyStrandMaterial('#7c3aed'),
      createEnergyStrandMaterial('#6366f1'),
      createEnergyStrandMaterial('#a855f7'),
      createEnergyStrandMaterial('#38bdf8'),
    ];
    const wGeo = new THREE.OctahedronGeometry(0.028, 0);
    wGeo.scale(0.65, 2.1, 0.65);
    const wMat = new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const pGeo = new THREE.IcosahedronGeometry(1.0, 2);
    const pMat = createContourPulseMaterial();

    return {
      strandGeo: sGeo,
      strandMats: sMats,
      wispGeo: wGeo,
      wispMat: wMat,
      pulseGeo: pGeo,
      pulseMat: pMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      strandGeo.dispose();
      for (const m of strandMats) m.dispose();
      wispGeo.dispose();
      wispMat.dispose();
      pulseGeo.dispose();
      pulseMat.dispose();
    };
  }, [strandGeo, strandMats, wispGeo, wispMat, pulseGeo, pulseMat]);

  useFrame(({ clock }, delta) => {
    const group = rootRef.current;
    if (!group) return;

    const cin = cinStateRef.current;
    const active = Boolean(cin && cin.phase !== 'idle');
    if (!active) {
      hasInitializedAnchorRef.current = false;
      for (const w of wispsRef.current) w.active = false;
    }

    const phase = cin?.phase ?? 'idle';
    const subInfo = getTransformSubPhase(cin);
    const subPhase = subInfo.subPhase;
    const subProgress = subInfo.subProgress;
    const auraPulse = subInfo.partReveals.auraPulse;

    const isTransformActive = active && (phase === 'transformation' || phase === 'reverting');
    group.visible = isTransformActive || (active && auraPulse > 0.02);

    if (!group.visible) {
      if (lightRef.current) lightRef.current.intensity = 0;
      return;
    }

    const dt = Math.min(delta, 0.05);
    const elapsed = clock.getElapsedTime();
    const base = playerPosRef.current;

    // Resolve exact bone-socket world anchor for the active Phase 1–9 target limb/body zone
    let radiusTarget = 0.45;
    let ribbonOpacity = phase === 'reverting' ? 0.45 : 0.78;
    const anchor = targetAnchorPosRef.current;

    const copySocketOrOffset = (bone: THREE.Object3D | null | undefined, fallbackY: number) => {
      if (bone) {
        bone.getWorldPosition(boneTmpRef.current);
        anchor.copy(boneTmpRef.current);
      } else {
        anchor.set(base.x, base.y + fallbackY, base.z);
      }
    };

    if (phase === 'reverting') {
      copySocketOrOffset(sockets?.chest, 1.15);
      radiusTarget = 0.56;
    } else {
      switch (subPhase) {
        case 'leftLeg':
          copySocketOrOffset(sockets?.leftFoot ?? sockets?.leftLowerLeg, 0.2);
          anchor.y += subProgress * 0.34;
          radiusTarget = 0.24;
          break;
        case 'rightLeg':
          copySocketOrOffset(sockets?.rightFoot ?? sockets?.rightLowerLeg, 0.2);
          anchor.y += subProgress * 0.34;
          radiusTarget = 0.24;
          break;
        case 'thighsWaist':
          copySocketOrOffset(sockets?.hips, 0.85);
          radiusTarget = 0.38;
          break;
        case 'torso':
          copySocketOrOffset(sockets?.chest ?? sockets?.spine, 1.12);
          radiusTarget = 0.44;
          break;
        case 'arms':
          copySocketOrOffset(sockets?.chest, 1.18);
          radiusTarget = 0.56;
          break;
        case 'collarShoulders':
          copySocketOrOffset(sockets?.neck ?? sockets?.upperChest, 1.38);
          radiusTarget = 0.42;
          break;
        case 'head':
          // Keep energy halo pushed outward & dimmer so face/hair/identity remain clear
          copySocketOrOffset(sockets?.head, 1.56);
          radiusTarget = 0.52;
          ribbonOpacity = 0.38;
          break;
        case 'hoodCloak':
          copySocketOrOffset(sockets?.upperChest ?? sockets?.head, 1.32);
          radiusTarget = 0.55;
          break;
        case 'finalReveal': {
          // Energy contracts smoothly toward character before the single controlled pulse
          copySocketOrOffset(sockets?.hips ?? sockets?.chest, 0.98);
          const contract = Math.max(0.15, 1 - subProgress * 0.82);
          radiusTarget = 0.72 * contract;
          ribbonOpacity = 0.75 * (1 - subProgress);
          break;
        }
      }
    }

    if (!hasInitializedAnchorRef.current) {
      smoothAnchorPosRef.current.copy(anchor);
      hasInitializedAnchorRef.current = true;
    } else {
      smoothAnchorPosRef.current.lerp(anchor, 1 - Math.exp(-10 * dt));
    }

    // Subtle controlled rim/fill PointLight keeping fabric folds and face well-lit
    if (lightRef.current) {
      lightRef.current.position.set(
        smoothAnchorPosRef.current.x + 0.35,
        smoothAnchorPosRef.current.y + 0.3,
        smoothAnchorPosRef.current.z + 0.85
      );
      lightRef.current.intensity = isTransformActive ? 1.8 + auraPulse * 1.4 : auraPulse * 1.4;
    }

    const activeRibbonCount = reducedEffects ? 2 : RIBBON_COUNT;
    for (let i = 0; i < RIBBON_COUNT; i++) {
      const mesh = ribbonRefs.current[i];
      const mat = strandMats[i];
      if (!mesh || !mat) continue;
      const show = isTransformActive && i < activeRibbonCount && ribbonOpacity > 0.02;
      mesh.visible = show;
      if (!show) continue;

      mesh.position.copy(smoothAnchorPosRef.current);
      const scaleR = radiusTarget * (0.85 + i * 0.14);
      mesh.scale.set(scaleR, 0.75 + radiusTarget * 0.9, scaleR);
      mesh.rotation.set(
        0.24 * Math.sin(i * 1.7 + elapsed * 0.9),
        elapsed * (2.6 + i * 0.65) + (i * Math.PI) / 2,
        0.22 * Math.cos(i * 2.1 + elapsed * 1.1)
      );
      mat.uniforms.uTime.value = elapsed + i * 0.4;
      mat.uniforms.uOpacity.value = ribbonOpacity;
    }

    // Controlled Phase 9 single dimensional pulse sphere (non-blinding Fresnel rim)
    if (pulseSphereRef.current) {
      const showPulse = auraPulse > 0.02;
      pulseSphereRef.current.visible = showPulse;
      if (showPulse) {
        pulseSphereRef.current.position.set(base.x, base.y + 1.05, base.z);
        const expandR = 0.65 + (1 - Math.cos(subProgress * Math.PI * 0.5)) * 2.6;
        pulseSphereRef.current.scale.setScalar(expandR);
        pulseMat.uniforms.uOpacity.value = auraPulse * 0.65;
      }
    }

    // Contoured rising wisps orbiting the active anatomical anchor
    wispAccumRef.current += dt;
    const spawnInterval = reducedEffects ? 0.095 : 0.045;
    const wispLimit = reducedEffects ? 10 : WISP_POOL_SIZE;
    if (isTransformActive && subPhase !== 'finalReveal' && wispAccumRef.current >= spawnInterval) {
      wispAccumRef.current = 0;
      for (let i = 0; i < wispLimit; i++) {
        const w = wispsRef.current[i];
        if (w.active) continue;
        const ang = Math.random() * Math.PI * 2;
        w.active = true;
        w.maxLife = 0.52 + Math.random() * 0.25;
        w.life = w.maxLife;
        w.pos.set(
          smoothAnchorPosRef.current.x + Math.cos(ang) * radiusTarget,
          smoothAnchorPosRef.current.y - 0.08 + Math.random() * 0.16,
          smoothAnchorPosRef.current.z + Math.sin(ang) * radiusTarget
        );
        w.vel.set(-Math.cos(ang) * 0.18, 0.95 + Math.random() * 0.65, -Math.sin(ang) * 0.18);
        w.scale = 0.65 + Math.random() * 0.45;
        break;
      }
    }

    for (let i = 0; i < WISP_POOL_SIZE; i++) {
      const w = wispsRef.current[i];
      const mesh = wispMeshRefs.current[i];
      if (!mesh) continue;
      if (!w.active) {
        mesh.visible = false;
        continue;
      }
      w.life -= dt;
      if (w.life <= 0) {
        w.active = false;
        mesh.visible = false;
        continue;
      }
      w.pos.addScaledVector(w.vel, dt);
      const t = w.life / w.maxLife;
      mesh.visible = true;
      mesh.position.copy(w.pos);
      mesh.scale.setScalar(w.scale * Math.sin(t * Math.PI));
    }
  });

  return (
    <group ref={rootRef} visible={false}>
      <pointLight ref={lightRef} color="#b794f4" intensity={0} distance={4.5} decay={2} />

      {Array.from({ length: RIBBON_COUNT }).map((_, i) => (
        <mesh
          key={`transform-ribbon-${i}`}
          ref={(el) => {
            ribbonRefs.current[i] = el;
          }}
          geometry={strandGeo}
          material={strandMats[i]}
          visible={false}
          frustumCulled={false}
        />
      ))}

      <mesh
        ref={pulseSphereRef}
        geometry={pulseGeo}
        material={pulseMat}
        visible={false}
        frustumCulled={false}
      />

      {Array.from({ length: WISP_POOL_SIZE }).map((_, i) => (
        <mesh
          key={`transform-wisp-${i}`}
          ref={(el) => {
            wispMeshRefs.current[i] = el;
          }}
          geometry={wispGeo}
          material={wispMat}
          visible={false}
          frustumCulled={false}
        />
      ))}
    </group>
  );
}
