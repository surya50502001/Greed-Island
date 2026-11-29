import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getTravelPhase,
  SpellTravelEvent,
  WeaponSummonEvent,
} from '../../domain/cards/spellTravel';
import { LightRayCharacter } from './LightRayCharacter';

interface CardTravelEffectsProps {
  activeTravels: SpellTravelEvent[];
  activeWeaponSummons: WeaponSummonEvent[];
  playerPositions: Record<string, { x: number; y: number; z: number }>;
}

function getRingColor(cardId: SpellTravelEvent['cardId']): string {
  if (cardId === 'magnetic_force') return '#38bdf8';
  if (cardId === 'drift') return '#c084fc';
  return '#fbbf24';
}

const VORTEX_COUNT = 140;

function createRuneSigilMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uOpacity: { value: 0.9 },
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
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float angle = atan(p.y, p.x);

        // Outer & inner glowing rotating rune rings
        float outerRing = exp(-pow((r - 0.84) * 38.0, 2.0));
        float midRing = exp(-pow((r - 0.62) * 44.0, 2.0));
        float innerRing = exp(-pow((r - 0.34) * 46.0, 2.0));

        // 6-point hexagram arcane lattice lines & orbital tick notches
        float hexA = abs(cos((angle + uTime * 0.55) * 3.0));
        float starLine = exp(-pow((r * (0.68 + 0.32 * hexA) - 0.54) * 28.0, 2.0)) * step(r, 0.82);
        float ticks = pow(max(cos(angle * 24.0 - uTime * 2.2), 0.0), 8.0)
                    * smoothstep(0.64, 0.68, r) * (1.0 - smoothstep(0.80, 0.84, r));

        float centerGlow = exp(-r * r * 9.0) * 0.45;
        float edgeFade = 1.0 - smoothstep(0.88, 1.0, r);

        float alpha = clamp((outerRing + midRing * 0.85 + innerRing * 0.8 + starLine * 0.55 + ticks * 0.75 + centerGlow) * edgeFade * uOpacity, 0.0, 1.0);
        vec3 col = mix(uColor, vec3(1.0, 0.99, 0.92), clamp(outerRing * 0.5 + centerGlow, 0.0, 1.0)) * 2.5;
        gl_FragColor = vec4(max(col, vec3(0.0)), alpha);
      }
    `,
  });
}

function createVolumetricBeamMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uTime: { value: 0 },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mvPos.xyz);
        vNormalW = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;

      void main() {
        // View-aligned Fresnel cylindrical density (smooth volumetric edge glow, never hard cylinder seams)
        float ndv = clamp(abs(dot(normalize(vNormalW), normalize(vViewDir))), 0.0, 1.0);
        float fresnel = pow(ndv, 1.85);

        // Vertical fade from ground base upward into sky
        float vBot = smoothstep(0.0, 0.05, vUv.y);
        float vTop = 1.0 - smoothstep(0.55, 1.0, vUv.y);

        // Upward-streaming plasma filaments
        float swirl = 0.68 + 0.32 * sin(vUv.x * 18.8495 + uTime * 3.5 - vUv.y * 10.0)
                           * cos(vUv.x * 31.4159 - uTime * 5.0 + vUv.y * 16.0);

        float intensity = fresnel * vBot * vTop * swirl;
        vec3 col = mix(uColor, vec3(1.0, 0.99, 0.94), pow(ndv, 3.0) * 0.7) * 2.7;
        gl_FragColor = vec4(max(col, vec3(0.0)), clamp(intensity * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

function createVortexPointsMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.9 },
      uSize: { value: 28.0 },
    },
    vertexShader: /* glsl */ `
      uniform float uSize;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(uSize / max(-mvPos.z, 1.0), 2.0, 24.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        vec2 p = gl_PointCoord * 2.0 - 1.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;
        float glow = exp(-r2 * 4.5);
        vec3 col = mix(uColor, vec3(1.0, 1.0, 0.96), glow * 0.7) * 2.6;
        gl_FragColor = vec4(col, glow * uOpacity);
      }
    `,
  });
}

function createSoftShockwaveMaterial(colorHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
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
        float ring = exp(-pow((r - 0.80) * 14.0, 2.0));
        float rim = exp(-pow((r - 0.64) * 22.0, 2.0)) * 0.55;
        float mask = 1.0 - smoothstep(0.92, 1.0, r);
        vec3 col = mix(uColor, vec3(1.0, 0.99, 0.92), ring * 0.6) * 2.4;
        gl_FragColor = vec4(col, clamp((ring + rim) * mask * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

function TravelEventVisual({ event }: { event: SpellTravelEvent }) {
  const launchSigilRef = useRef<THREE.Mesh>(null);
  const arriveSigilRef = useRef<THREE.Mesh>(null);
  const beamMeshRef = useRef<THREE.Mesh>(null);
  const vortexRef = useRef<THREE.Points>(null);
  const flashRef = useRef<THREE.Mesh>(null);
  const shock1Ref = useRef<THREE.Mesh>(null);
  const shock2Ref = useRef<THREE.Mesh>(null);

  const color = useMemo(() => getRingColor(event.cardId), [event.cardId]);

  const {
    sigilMatLaunch,
    sigilMatArrive,
    beamMat,
    vortexMat,
    vortexGeo,
    vortexAttr,
    vortexSeeds,
    flashMat,
    shockMat1,
    shockMat2,
  } = useMemo(() => {
    const pos = new Float32Array(VORTEX_COUNT * 3);
    const seeds = new Float32Array(VORTEX_COUNT * 4);
    for (let i = 0; i < VORTEX_COUNT; i++) {
      seeds[i * 4] = (i / VORTEX_COUNT) * Math.PI * 2; // baseAngle
      seeds[i * 4 + 1] = 0.9 + (i % 7) * 0.34; // radius
      seeds[i * 4 + 2] = 0.65 + (i % 5) * 0.25; // speed factor
      seeds[i * 4 + 3] = (i % 13) / 13; // phase offset
    }
    const vGeo = new THREE.BufferGeometry();
    const vAttr = new THREE.BufferAttribute(pos, 3);
    vAttr.setUsage(THREE.DynamicDrawUsage);
    vGeo.setAttribute('position', vAttr);
    vGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 12, 0), 32);

    return {
      sigilMatLaunch: createRuneSigilMaterial(color),
      sigilMatArrive: createRuneSigilMaterial(color),
      beamMat: createVolumetricBeamMaterial(color),
      vortexMat: createVortexPointsMaterial(color),
      vortexGeo: vGeo,
      vortexAttr: vAttr,
      vortexSeeds: seeds,
      flashMat: createSoftShockwaveMaterial('#ffffff'),
      shockMat1: createSoftShockwaveMaterial(color),
      shockMat2: createSoftShockwaveMaterial('#fef9c3'),
    };
  }, [color]);

  useEffect(() => {
    return () => {
      sigilMatLaunch.dispose();
      sigilMatArrive.dispose();
      beamMat.dispose();
      vortexMat.dispose();
      vortexGeo.dispose();
      flashMat.dispose();
      shockMat1.dispose();
      shockMat2.dispose();
    };
  }, [
    sigilMatLaunch,
    sigilMatArrive,
    beamMat,
    vortexMat,
    vortexGeo,
    flashMat,
    shockMat1,
    shockMat2,
  ]);

  useFrame(({ camera, clock }) => {
    const startMs = event.localStartPerfMs ?? performance.now();
    const elapsed = performance.now() - startMs;
    const phase = getTravelPhase(event, elapsed);
    const t = clock.getElapsedTime();

    const isLaunching = phase === 'Preparing' || phase === 'Launching' || phase === 'Transforming';
    const isArriving = phase === 'Descending' || phase === 'Arriving';

    if (launchSigilRef.current) {
      launchSigilRef.current.visible = isLaunching;
      sigilMatLaunch.uniforms.uTime.value = t;
      const launchP = Math.max(0, Math.min(1, elapsed / Math.max(1, event.launchDurationMs)));
      sigilMatLaunch.uniforms.uOpacity.value = Math.sin(Math.min(1, launchP * 1.15) * Math.PI) * 0.95;
      launchSigilRef.current.scale.setScalar(0.85 + launchP * 0.35);
    }

    if (arriveSigilRef.current) {
      arriveSigilRef.current.visible = isArriving;
      sigilMatArrive.uniforms.uTime.value = t * 1.2;
      sigilMatArrive.uniforms.uOpacity.value = phase === 'Arriving' ? 0.95 : 0.72;
    }

    // Volumetric Fresnel energy pillar at Launch or Arrival
    if (beamMeshRef.current) {
      const showBeam = phase === 'Launching' || phase === 'Transforming' || phase === 'Arriving';
      beamMeshRef.current.visible = showBeam;
      if (showBeam) {
        const atDest = phase === 'Arriving';
        beamMeshRef.current.position.set(
          atDest ? event.destinationX : event.originX,
          atDest ? event.destinationY : event.originY,
          atDest ? event.destinationZ : event.originZ
        );
        beamMat.uniforms.uTime.value = t;
        const beamOp =
          phase === 'Transforming'
            ? 0.52
            : phase === 'Launching'
              ? 0.45
              : Math.max(0, 1 - (elapsed - (event.totalDurationMs - 320)) / 320) * 0.55;
        beamMat.uniforms.uOpacity.value = Math.max(0, beamOp);
        beamMeshRef.current.scale.set(atDest ? 1.35 : 1.0, 1.0, atDest ? 1.35 : 1.0);
      }
    }

    // Soft ignition flare right as character becomes sky comet
    if (flashRef.current) {
      const igniteP =
        (elapsed - event.launchDurationMs * 0.42) / Math.max(1, event.launchDurationMs * 0.58);
      const showFlash = igniteP >= 0 && igniteP <= 1;
      flashRef.current.visible = showFlash;
      if (showFlash) {
        flashRef.current.position.set(
          event.originX,
          event.originY + 2.2 + igniteP * (event.arcHeight * 0.5),
          event.originZ
        );
        flashRef.current.lookAt(camera.position);
        const bell = Math.sin(igniteP * Math.PI);
        flashRef.current.scale.setScalar(1.2 + bell * 6.5);
        flashMat.uniforms.uOpacity.value = bell * 0.95;
      }
    }

    // 140-Particle Spiraling Vortex
    if (vortexRef.current) {
      const showVortex = isLaunching || phase === 'Arriving';
      vortexRef.current.visible = showVortex;
      if (showVortex) {
        const atDest = phase === 'Arriving';
        vortexRef.current.position.set(
          atDest ? event.destinationX : event.originX,
          atDest ? event.destinationY : event.originY,
          atDest ? event.destinationZ : event.originZ
        );
        const posArr = vortexAttr.array as Float32Array;
        if (atDest) {
          const p = Math.max(0, Math.min(1, (elapsed - (event.totalDurationMs - 320)) / 320));
          for (let i = 0; i < VORTEX_COUNT; i++) {
            const ang = vortexSeeds[i * 4] + p * 2.5;
            const r = 0.6 + p * 8.5 * vortexSeeds[i * 4 + 2];
            posArr[i * 3] = Math.cos(ang) * r;
            posArr[i * 3 + 1] = 0.25 + (1 - p) * vortexSeeds[i * 4 + 3] * 2.2;
            posArr[i * 3 + 2] = Math.sin(ang) * r;
          }
          vortexMat.uniforms.uOpacity.value = (1 - p) * 0.95;
        } else {
          const p = Math.max(0, Math.min(1, elapsed / Math.max(1, event.launchDurationMs)));
          for (let i = 0; i < VORTEX_COUNT; i++) {
            const spd = vortexSeeds[i * 4 + 2];
            const cyc = (vortexSeeds[i * 4 + 3] + t * 0.9 * spd) % 1;
            const ang = vortexSeeds[i * 4] + t * 5.2 * spd + cyc * 4.0;
            const r = vortexSeeds[i * 4 + 1] * (1.25 - cyc * 0.65);
            posArr[i * 3] = Math.cos(ang) * r;
            posArr[i * 3 + 1] = cyc * (10.0 + p * 18.0);
            posArr[i * 3 + 2] = Math.sin(ang) * r;
          }
          vortexMat.uniforms.uOpacity.value = 0.92;
        }
        vortexAttr.needsUpdate = true;
      }
    }

    // Staggered soft-feathered landing shockwave rings
    if (shock1Ref.current && shock2Ref.current) {
      const showShock = phase === 'Arriving';
      shock1Ref.current.visible = showShock;
      shock2Ref.current.visible = showShock;
      if (showShock) {
        const p1 = Math.max(0, Math.min(1, (elapsed - (event.totalDurationMs - 320)) / 320));
        const p2 = Math.max(0, Math.min(1, (p1 - 0.14) / 0.86));
        shock1Ref.current.scale.setScalar(1.2 + p1 * 12.5);
        shockMat1.uniforms.uOpacity.value = (1 - p1) * 0.95;
        shock2Ref.current.scale.setScalar(0.8 + p2 * 8.5);
        shockMat2.uniforms.uOpacity.value = p2 > 0 ? (1 - p2) * 0.85 : 0;
      }
    }
  });

  const groupScale = event.participantPlayerIds.length > 1 ? 1.4 : 1.0;

  return (
    <group>
      {/* Departure GLSL Sacred Rune Sigil */}
      <mesh
        ref={launchSigilRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[event.originX, event.originY + 0.08, event.originZ]}
        scale={groupScale}
        material={sigilMatLaunch}
      >
        <planeGeometry args={[9.0, 9.0]} />
      </mesh>

      {/* Arrival GLSL Sacred Rune Sigil */}
      <mesh
        ref={arriveSigilRef}
        visible={false}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[event.destinationX, event.destinationY + 0.08, event.destinationZ]}
        scale={groupScale}
        material={sigilMatArrive}
      >
        <planeGeometry args={[9.5, 9.5]} />
      </mesh>

      {/* Volumetric Fresnel Cylindrical Energy Pillar */}
      <mesh ref={beamMeshRef} visible={false} material={beamMat} frustumCulled={false}>
        <cylinderGeometry args={[1.15, 2.35, 52, 36, 1, true]} />
      </mesh>

      {/* Ignition Burst Flare */}
      <mesh ref={flashRef} visible={false} material={flashMat} frustumCulled={false}>
        <planeGeometry args={[2.2, 2.2]} />
      </mesh>

      {/* 140-Particle Spiraling Ascension Vortex & Landing Radial Sparks */}
      <points ref={vortexRef} visible={false} geometry={vortexGeo} material={vortexMat} frustumCulled={false} />

      {/* Dual Feathered Landing Ground Shockwaves */}
      <mesh
        ref={shock1Ref}
        visible={false}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[event.destinationX, event.destinationY + 0.14, event.destinationZ]}
        material={shockMat1}
      >
        <planeGeometry args={[2.0, 2.0]} />
      </mesh>
      <mesh
        ref={shock2Ref}
        visible={false}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[event.destinationX, event.destinationY + 0.18, event.destinationZ]}
        material={shockMat2}
      >
        <planeGeometry args={[2.0, 2.0]} />
      </mesh>

      {/* Individual Volumetric Plasma Comet Streaks */}
      {event.participantPlayerIds.map((pid, idx) => (
        <LightRayCharacter
          key={`${event.eventId}-${pid}`}
          event={event}
          participantIndex={idx}
          totalParticipants={event.participantPlayerIds.length}
        />
      ))}
    </group>
  );
}

function WeaponSummonVisual({
  event,
  pos,
}: {
  event: WeaponSummonEvent;
  pos: { x: number; y: number; z: number };
}) {
  const groupRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const startMs = event.localStartPerfMs ?? performance.now();
    const elapsed = performance.now() - startMs;
    const progress = Math.max(0, Math.min(1, elapsed / event.durationMs));
    const t = clock.getElapsedTime();

    if (groupRef.current) {
      groupRef.current.visible = elapsed < event.durationMs;
      groupRef.current.position.set(pos.x, pos.y + 1.35, pos.z);
    }
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z = t * 4.5;
      ring1Ref.current.scale.setScalar(1.2 - progress * 0.55);
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.x = t * 3.8;
      ring2Ref.current.rotation.y = t * 2.9;
      ring2Ref.current.scale.setScalar(0.6 + Math.sin(progress * Math.PI) * 0.6);
    }
  });

  return (
    <group ref={groupRef}>
      <mesh ref={ring1Ref} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.56, 0.66, 36]} />
        <meshBasicMaterial
          color="#fbbf24"
          toneMapped={false}
          transparent
          opacity={0.92}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={ring2Ref}>
        <ringGeometry args={[0.4, 0.48, 32]} />
        <meshBasicMaterial
          color="#38bdf8"
          toneMapped={false}
          transparent
          opacity={0.88}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

export function CardTravelEffects({
  activeTravels,
  activeWeaponSummons,
  playerPositions,
}: CardTravelEffectsProps) {
  return (
    <>
      {activeTravels.map((ev) => (
        <TravelEventVisual key={ev.eventId} event={ev} />
      ))}
      {activeWeaponSummons.map((ws) => {
        const pos = playerPositions[ws.playerId];
        if (!pos) return null;
        return <WeaponSummonVisual key={ws.eventId} event={ws} pos={pos} />;
      })}
    </>
  );
}
