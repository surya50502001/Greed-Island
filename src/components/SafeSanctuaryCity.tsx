import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { InstancedGLB, type InstanceTransform } from './InstancedGLB';
import { buildAdventurerAnimationClips } from '../gameplay/character/HumanAnimationClips';
import {
  SAFE_CITY_CENTER,
  SAFE_CITY_DOME_RADIUS,
  SAFE_CITY_ELEVATION,
  SAFE_CITY_MODEL_URLS,
  SHOPKEEPER_POS,
  getSafeCityNpcs,
  getSafeCityProps,
  type SafeCityModelKey,
  type SafeCityNpcSpec,
} from '../world/safeCity';

const SAFE_CITY_TARGET_HEIGHTS: Record<SafeCityModelKey, number> = {
  house1: 6.4,
  house2: 6.9,
  house3: 6.6,
  house4: 3.6,
  inn: 7.8,
  bellTower: 11.5,
  blacksmith: 6.2,
  watchTower: 11.0,
  wall: 4.0,
  entrance: 6.4,
  market1: 3.2,
  market2: 3.2,
  gazebo: 5.0,
  well: 2.6,
  bonfire: 1.25,
  bench: 0.9,
};

const DOME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalDir;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalDir = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const DOME_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDomeCenter;
  uniform float uDomeRadius;
  uniform vec3 uPlayerPos;
  varying vec3 vWorldPos;
  varying vec3 vNormalDir;
  varying vec2 vUv;

  float hexDist(vec2 p) {
    p = abs(p);
    return max(dot(p, normalize(vec2(1.0, 1.73205))), p.x);
  }

  float hexGrid(vec2 uv) {
    vec2 r = vec2(1.0, 1.73205);
    vec2 h = r * 0.5;
    vec2 a = mod(uv, r) - h;
    vec2 b = mod(uv - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float edge = 0.5 - hexDist(gv);
    return 1.0 - smoothstep(0.015, 0.055, edge);
  }

  void main() {
    vec3 rel = vWorldPos - uDomeCenter;
    float heightNorm = clamp(rel.y / uDomeRadius, 0.0, 1.0);
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - abs(dot(normalize(vNormalDir), viewDir)), 2.2);

    float azimuth = atan(rel.z, rel.x);
    vec2 hexUv = vec2(azimuth * 14.0, rel.y * 0.42);
    float hex = hexGrid(hexUv);

    float sweep = 0.5 + 0.5 * sin(rel.y * 0.25 - uTime * 1.6);
    float groundBand = 1.0 - smoothstep(0.0, 0.14, heightNorm);
    float playerProx = 1.0 - smoothstep(3.0, 16.0, distance(vWorldPos, uPlayerPos));

    vec3 cyanCore = vec3(0.22, 0.82, 0.98);
    vec3 goldRune = vec3(0.98, 0.80, 0.32);
    vec3 col = mix(cyanCore, goldRune, groundBand * 0.55 + hex * 0.35);

    float alpha = fresnel * 0.28 + hex * (0.14 + 0.18 * sweep) + groundBand * 0.24 + playerProx * (0.28 * hex + 0.14);
    alpha *= smoothstep(1.0, 0.72, heightNorm) * 0.65 + 0.25;
    alpha = clamp(alpha, 0.03, 0.58);

    gl_FragColor = vec4(col * (1.05 + playerProx * 0.6), alpha);
  }
`;

const SIGIL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SIGIL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.y, p.x);
    float outerRing = smoothstep(0.96, 0.985, r) * (1.0 - smoothstep(0.992, 1.0, r));
    float innerRing = smoothstep(0.92, 0.935, r) * (1.0 - smoothstep(0.942, 0.955, r));
    float runes = 0.5 + 0.5 * sin(ang * 48.0 + uTime * 1.5);
    float band = smoothstep(0.915, 0.945, r) * (1.0 - smoothstep(0.965, 0.995, r)) * runes;
    vec3 col = mix(vec3(0.22, 0.85, 1.0), vec3(0.98, 0.82, 0.32), runes * 0.6);
    float alpha = clamp(outerRing * 0.85 + innerRing * 0.55 + band * 0.45, 0.0, 0.92);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const SafeCityNpcActor: React.FC<{
  spec: SafeCityNpcSpec;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  isNearShop: boolean;
}> = React.memo(({ spec, playerPosRef, isNearShop }) => {
  const { scene, animations } = useGLTF('/models/adventurer_human.glb');
  const rootRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const walkActionRef = useRef<THREE.AnimationAction | null>(null);
  const idleActionRef = useRef<THREE.AnimationAction | null>(null);
  const isWalkingRef = useRef(false);

  const rigged = useMemo(() => {
    const clone = cloneSkinned(scene);
    const clonedMats: THREE.Material[] = [];
    let headBone: THREE.Object3D | null = null;
    const toeBones: THREE.Object3D[] = [];
    const ankleBones: THREE.Object3D[] = [];

    clone.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const isArray = Array.isArray(mesh.material);
        const rawMats = isArray ? (mesh.material as THREE.Material[]) : [mesh.material as THREE.Material];
        const tuned = rawMats.map((m) => {
          if (!m) return m;
          const cm = m.clone();
          if ((cm as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = cm as THREE.MeshStandardMaterial;
            if (/Shirt|Tunic|Torso|Cloth|Armor|Coat|Jacket/i.test(std.name)) {
              std.color.set(spec.shirtColor);
            } else if (/Hair/i.test(std.name)) {
              std.color.set(spec.hairColor);
            } else if (/Face/i.test(std.name)) {
              std.color.set('#f6d7c6');
              std.roughness = 0.9;
            } else if (/Eye/i.test(std.name)) {
              std.emissive.set(spec.role === 'shopkeeper' ? '#f59e0b' : '#38bdf8');
              std.emissiveIntensity = 0.35;
            }
          }
          clonedMats.push(cm);
          return cm;
        });
        mesh.material = isArray ? tuned : tuned[0];
      }
      if (!headBone && /^(mixamorig:?Head|Head|Bip001[\s_]+Head)(_\d+)?$/i.test(obj.name)) {
        headBone = obj;
      }
      if (/^((Left|Right)ToeBase|Bip001[\s_]+(L|R)[\s_]+Toe0)(_\d+)?$/i.test(obj.name)) {
        toeBones.push(obj);
      } else if (/^((Left|Right)Foot|Foot\.(L|R)|Bip001[\s_]+(L|R)[\s_]+Foot)(_\d+)?$/i.test(obj.name)) {
        ankleBones.push(obj);
      }
    });

    const activeFeet = toeBones.length > 0 ? toeBones : ankleBones;
    let nScale = 1;
    let minLocalY = 0;
    const tmp = new THREE.Vector3();
    if (activeFeet.length > 0 && headBone) {
      let minY = Infinity;
      for (const f of activeFeet) {
        f.getWorldPosition(tmp);
        clone.worldToLocal(tmp);
        if (tmp.y < minY) minY = tmp.y;
      }
      const hp = new THREE.Vector3();
      (headBone as THREE.Object3D).getWorldPosition(hp);
      clone.worldToLocal(hp);
      const span = hp.y - minY;
      if (span > 0.1) {
        nScale = (spec.role === 'guard' ? 1.74 : 1.64) / span;
        minLocalY = minY;
      }
    }

    const offsetY = -minLocalY * nScale + (toeBones.length > 0 ? 0.02 : 0.08);
    const hasNative = animations.some((c) => c.name === 'Walk');
    const clips = hasNative ? animations : buildAdventurerAnimationClips(clone);
    const mixer = new THREE.AnimationMixer(clone);
    const actions: Record<string, THREE.AnimationAction> = {};
    for (const clip of clips) {
      actions[clip.name] = mixer.clipAction(clip);
    }

    return { clone, nScale, offsetY, mixer, actions, clonedMats };
  }, [scene, animations, spec.hairColor, spec.role, spec.shirtColor]);

  useEffect(() => {
    mixerRef.current = rigged.mixer;
    walkActionRef.current = rigged.actions['Walk'] ?? null;
    idleActionRef.current = rigged.actions['Idle'] ?? null;
    idleActionRef.current?.play();

    return () => {
      rigged.mixer.stopAllAction();
      for (const m of rigged.clonedMats) m.dispose();
    };
  }, [rigged]);

  const phaseSeed = useMemo(() => {
    let h = 0;
    for (let i = 0; i < spec.id.length; i++) h = (h * 31 + spec.id.charCodeAt(i)) | 0;
    return (Math.abs(h) % 628) / 100;
  }, [spec.id]);

  useFrame((state, delta) => {
    const grp = rootRef.current;
    if (!grp) return;

    const dxP = grp.position.x - playerPosRef.current.x;
    const dzP = grp.position.z - playerPosRef.current.z;
    if (dxP * dxP + dzP * dzP > 135 * 135) return;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime + phaseSeed;

    if (spec.patrolRadius > 0.1) {
      const ang = t * (spec.patrolSpeed / Math.max(1, spec.patrolRadius));
      const nextX = spec.homeX + Math.cos(ang) * spec.patrolRadius;
      const nextZ = spec.homeZ + Math.sin(ang) * spec.patrolRadius;
      const vx = nextX - grp.position.x;
      const vz = nextZ - grp.position.z;
      grp.position.set(nextX, SAFE_CITY_ELEVATION, nextZ);
      if (vx * vx + vz * vz > 1e-6) {
        const targetYaw = Math.atan2(vx, vz);
        let diff = targetYaw - grp.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        grp.rotation.y += diff * Math.min(1, dt * 6);
      }
      if (!isWalkingRef.current && walkActionRef.current) {
        idleActionRef.current?.fadeOut(0.2);
        walkActionRef.current.reset().fadeIn(0.2).play();
        isWalkingRef.current = true;
      }
    } else if (spec.role === 'shopkeeper') {
      // Face towards the player gently when nearby
      const dToPlayer = Math.hypot(dxP, dzP);
      if (dToPlayer < 12) {
        const lookYaw = Math.atan2(playerPosRef.current.x - spec.homeX, playerPosRef.current.z - spec.homeZ);
        let diff = lookYaw - grp.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        grp.rotation.y += diff * Math.min(1, dt * 5);
      } else {
        grp.rotation.y = spec.yaw;
      }
    }

    mixerRef.current?.update(dt);
  });

  const isShopkeeper = spec.role === 'shopkeeper';

  return (
    <group
      ref={rootRef}
      position={[spec.homeX, SAFE_CITY_ELEVATION, spec.homeZ]}
      rotation={[0, spec.yaw, 0]}
    >
      <primitive
        object={rigged.clone}
        scale={[rigged.nScale, rigged.nScale, rigged.nScale]}
        position={[0, rigged.offsetY, 0]}
      />
      {isShopkeeper && (
        <Html position={[0, 2.35, 0]} center distanceFactor={14} occlude={false}>
          <div className="pointer-events-none select-none whitespace-nowrap rounded-lg border border-amber-300/60 bg-slate-950/90 px-2.5 py-1 text-center shadow-lg shadow-amber-500/20">
            <div className="text-[11px] font-bold tracking-wider text-amber-300">
              {spec.name}
            </div>
            <div className="text-[10px] font-semibold text-cyan-200">
              {isNearShop ? 'Press [E] Gear & Potion Shop' : 'Armor & Potions (Card Material)'}
            </div>
          </div>
        </Html>
      )}
    </group>
  );
});

export interface SafeSanctuaryCityProps {
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  isNearShop: boolean;
}

export const SafeSanctuaryCity: React.FC<SafeSanctuaryCityProps> = React.memo(
  ({ playerPosRef, isNearShop }) => {
    const cityProps = useMemo(() => getSafeCityProps(), []);
    const cityNpcs = useMemo(() => getSafeCityNpcs(), []);

    const propBuckets = useMemo(() => {
      const grouped = new Map<SafeCityModelKey, InstanceTransform[]>();
      for (const prop of cityProps) {
        let arr = grouped.get(prop.key);
        if (!arr) {
          arr = [];
          grouped.set(prop.key, arr);
        }
        arr.push({
          position: prop.position,
          rotation: [0, prop.rotationY, 0],
          scale: prop.scale,
        });
      }
      return Array.from(grouped.entries());
    }, [cityProps]);

    const domeUniforms = useMemo(
      () => ({
        uTime: { value: 0 },
        uDomeCenter: {
          value: new THREE.Vector3(SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z),
        },
        uDomeRadius: { value: SAFE_CITY_DOME_RADIUS },
        uPlayerPos: { value: new THREE.Vector3(SHOPKEEPER_POS.x, SAFE_CITY_ELEVATION, SHOPKEEPER_POS.z) },
      }),
      []
    );

    const sigilUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
    const pointsRef = useRef<THREE.Points>(null);

    const moteGeo = useMemo(() => {
      const count = 260;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const cyan = new THREE.Color('#38bdf8');
      const gold = new THREE.Color('#fbbf24');
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2;
        const elev = ((i * 73) % 100) / 100;
        const r = SAFE_CITY_DOME_RADIUS * Math.cos(elev * Math.PI * 0.44);
        positions[i * 3] = Math.cos(ang) * r;
        positions[i * 3 + 1] = Math.sin(elev * Math.PI * 0.44) * SAFE_CITY_DOME_RADIUS;
        positions[i * 3 + 2] = Math.sin(ang) * r;
        const c = i % 3 === 0 ? gold : cyan;
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      return geo;
    }, []);

    useEffect(() => {
      return () => moteGeo.dispose();
    }, [moteGeo]);

    useFrame((state, delta) => {
      domeUniforms.uTime.value = state.clock.elapsedTime;
      domeUniforms.uPlayerPos.value.copy(playerPosRef.current);
      sigilUniforms.uTime.value = state.clock.elapsedTime;
      if (pointsRef.current) {
        pointsRef.current.rotation.y += delta * 0.045;
      }
    });

    return (
      <group name="AntokibaHavenSafeCity">
        {/* City Buildings, Walls, Towers & Plaza Props via InstancedGLB */}
        {propBuckets.map(([modelKey, instances]) => (
          <InstancedGLB
            key={modelKey}
            url={SAFE_CITY_MODEL_URLS[modelKey]}
            instances={instances}
            targetHeight={SAFE_CITY_TARGET_HEIGHTS[modelKey]}
            groundAtZero={true}
            castShadow={modelKey !== 'bonfire' && modelKey !== 'bench'}
            receiveShadow={true}
            chunkSize={128}
            maxDistance={520}
          />
        ))}

        {/* Populated Citizens, Sanctuary Guards & Quartermaster Shopkeeper */}
        {cityNpcs.map((npc) => (
          <SafeCityNpcActor
            key={npc.id}
            spec={npc}
            playerPosRef={playerPosRef}
            isNearShop={isNearShop}
          />
        ))}

        {/* Shopkeeper Plaza Beacon Ring */}
        <mesh
          position={[SHOPKEEPER_POS.x, SAFE_CITY_ELEVATION + 0.08, SHOPKEEPER_POS.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[1.4, 2.05, 48]} />
          <meshBasicMaterial
            color={isNearShop ? '#fbbf24' : '#38bdf8'}
            transparent
            opacity={isNearShop ? 0.72 : 0.36}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Anti-Magic Sanctuary Dome VFX Barrier */}
        <group position={[SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z]}>
          <mesh renderOrder={8}>
            <sphereGeometry args={[SAFE_CITY_DOME_RADIUS, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
            <shaderMaterial
              vertexShader={DOME_VERTEX_SHADER}
              fragmentShader={DOME_FRAGMENT_SHADER}
              uniforms={domeUniforms}
              transparent
              depthWrite={false}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Ground Anti-Magic Boundary Sigil */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.1, 0]} renderOrder={7}>
            <planeGeometry args={[SAFE_CITY_DOME_RADIUS * 2.04, SAFE_CITY_DOME_RADIUS * 2.04]} />
            <shaderMaterial
              vertexShader={SIGIL_VERTEX_SHADER}
              fragmentShader={SIGIL_FRAGMENT_SHADER}
              uniforms={sigilUniforms}
              transparent
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>

          {/* Orbiting Sanctuary Mote Particles */}
          <points ref={pointsRef} geometry={moteGeo}>
            <pointsMaterial
              size={0.48}
              vertexColors
              transparent
              opacity={0.72}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
              sizeAttenuation
            />
          </points>
        </group>
      </group>
    );
  }
);

useGLTF.preload('/models/adventurer_human.glb');
