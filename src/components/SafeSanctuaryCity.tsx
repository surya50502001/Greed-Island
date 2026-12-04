import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildAdventurerAnimationClips } from '../gameplay/character/HumanAnimationClips';
import { retargetMixamoToVrm } from '../gameplay/character/VrmMixamoRetargeter';
import { getNprCityAtlasTexture } from '../world/nprCityTextures';
import {
  getBannerStandardGeometry,
  getCitadelWaterfallsGeometry,
  getCityPavementGeometry,
  getCityTreeGeometry,
  getCityWallSegmentData,
  getCityWatchtowerData,
  getEnterableGatehouseData,
  getFestivalBuntingGeometry,
  getNoticeBoardGeometry,
  getSanctuaryDomeGeometry,
  getStreetLampGeometry,
} from '../world/nprCityGeometry';
import {
  SAFE_CITY_CENTER,
  SAFE_CITY_DOME_RADIUS,
  SAFE_CITY_ELEVATION,
  SAFE_CITY_UPPER_ELEVATION,
  getBuildingPhysics,
  getSafeCityBuildings,
  getSafeCityDecorativeProps,
  getSafeCityNpcs,
  type DecorativeCityProp,
  type DecorativePropKind,
  type InteractiveBuildingSpec,
  type InteractiveMeshArchetype,
  type SafeCityNpcSpec,
} from '../world/safeCity';

const NPR_CITY_VERTEX_SHADER = /* glsl */ `
  attribute float aSurface;
  uniform float uTime;

  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vSurface;

  void main() {
    vColor = color;
    vUv = uv;
    vSurface = aSurface;

    vec3 localP = position;

    // Gentle wind flutter on hanging cloth banners/buntings (5) and foliage canopy sway (7)
    if (aSurface > 4.5 && aSurface < 5.5) {
      float wave = sin(uTime * 2.8 + localP.x * 0.9 + localP.y * 0.7) * 0.06;
      localP.z += wave * smoothstep(0.5, 4.5, abs(localP.y));
    } else if (aSurface > 6.5) {
      float sway = sin(uTime * 1.9 + localP.x * 0.55 + localP.z * 0.55) * 0.085;
      localP.x += sway * smoothstep(2.0, 6.5, localP.y);
      localP.z += sway * 0.65 * smoothstep(2.0, 6.5, localP.y);
    }

    #ifdef USE_INSTANCING
      vec4 wp = modelMatrix * (instanceMatrix * vec4(localP, 1.0));
      vWorldNormal = normalize(mat3(modelMatrix) * (mat3(instanceMatrix) * normal));
    #else
      vec4 wp = modelMatrix * vec4(localP, 1.0);
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
    #endif

    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const NPR_CITY_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform vec3 uHighlightPos;
  uniform float uHighlightActive;

  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vSurface;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float camDist = length(cameraPosition - vWorldPos);

    float nDotL = dot(N, L);
    float absNDotV = clamp(abs(dot(N, V)), 0.0, 1.0);

    // Sample crisp painted 4x2 architectural texture atlas tile matching aSurface (0..7)
    float surfClamped = clamp(floor(vSurface + 0.5), 0.0, 7.0);
    float colIdx = mod(surfClamped, 4.0);
    float rowIdx = floor(surfClamped / 4.0);
    vec2 tileUv = vec2(0.025) + fract(vUv) * 0.95;
    vec2 atlasUv = vec2(
      (colIdx + tileUv.x) * 0.25,
      1.0 - (rowIdx + 1.0 - tileUv.y) * 0.5
    );
    vec3 texSample = texture2D(uAtlas, atlasUv).rgb;

    int surf = int(surfClamped + 0.1);
    vec3 albedo = vColor * texSample;
    vec3 emissive = vec3(0.0);

    if (surf == 2 || surf == 3 || surf == 5 || surf == 7) {
      // Slightly lift tintable bright roof/stone/foliage values so atlas pattern pops
      albedo *= 1.12;
    } else if (surf == 4) {
      // Warm candlelit leaded windows & glowing street lamps
      float pulse = 0.92 + 0.08 * sin(uTime * 2.2 + vWorldPos.x + vWorldPos.z);
      albedo = mix(vColor, texSample * vColor * 1.18, 0.88);
      emissive = texSample * vColor * 0.58 * pulse;
    }

    // 3-Band Anime NPR Cel Lighting + Warm Sun / Cool Periwinkle Shadow Shift
    float halfLambert = nDotL * 0.5 + 0.5;
    float shadowMask = smoothstep(0.34, 0.46, halfLambert);
    float highlightMask = smoothstep(0.75, 0.87, halfLambert);

    vec3 shadowTint = vec3(0.60, 0.66, 0.85);
    vec3 midTint = vec3(1.0, 0.98, 0.94);
    vec3 hiTint = vec3(1.15, 1.10, 0.98);

    vec3 lightCol = mix(shadowTint, mix(midTint, hiTint, highlightMask), shadowMask);
    lightCol += vec3(0.14, 0.17, 0.22) * smoothstep(-0.2, 0.85, N.y);

    vec3 finalRgb = albedo * lightCol + emissive;

    // Subtle crisp NPR ink pen hatching inside deep cast shadows
    float distFade = 1.0 - smoothstep(34.0, 145.0, camDist);
    if (nDotL < -0.12 && distFade > 0.01 && surf != 4) {
      float diag = sin((gl_FragCoord.x + gl_FragCoord.y) * 0.8);
      float hatch = smoothstep(0.38, 0.85, diag) * smoothstep(-0.12, -0.65, nDotL) * distFade;
      finalRgb *= 1.0 - hatch * 0.2;
    }

    // Crisp Anime Ink Contour Rim along building silhouettes
    float inkThreshold = surf == 3 ? 0.10 : 0.20;
    float inkRim = (1.0 - smoothstep(inkThreshold * 0.42, inkThreshold, absNDotV)) * distFade;
    finalRgb = mix(finalRgb, vec3(0.08, 0.07, 0.11), inkRim * (surf == 4 ? 0.15 : 0.65));

    // Gentle highlight around nearby Guild / Shop counter
    if (uHighlightActive > 0.5) {
      float dHigh = length(vWorldPos.xz - uHighlightPos.xz);
      float aura = (1.0 - smoothstep(2.0, 7.5, dHigh)) * (0.5 + 0.5 * sin(uTime * 4.0));
      finalRgb += vec3(0.24, 0.18, 0.04) * aura * 0.22;
    }

    float aerial = 1.0 - exp(-max(0.0, camDist - 250.0) * 0.00052);
    finalRgb = mix(finalRgb, vec3(0.55, 0.72, 0.90), clamp(aerial * 0.62, 0.0, 0.68));

    gl_FragColor = vec4(finalRgb, 1.0);
  }
`;

const WATERFALL_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WATERFALL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float flow1 = sin(vUv.y * 22.0 + uTime * 7.5 + sin(vUv.x * 12.0) * 0.8);
    float flow2 = sin(vUv.y * 38.0 + uTime * 11.0 - vUv.x * 14.0);
    float foam = smoothstep(0.25, 0.85, flow1 * 0.6 + flow2 * 0.4);
    float edgeFoam = smoothstep(0.32, 0.48, abs(fract(vUv.x) - 0.5));
    vec3 water = mix(vec3(0.24, 0.70, 0.96), vec3(0.92, 0.97, 1.0), clamp(foam * 0.75 + edgeFoam * 0.55, 0.0, 1.0));
    gl_FragColor = vec4(water, 0.90);
  }
`;

const DOME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalDir;
  void main() {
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
    float fresnel = pow(1.0 - abs(dot(normalize(vNormalDir), viewDir)), 2.4);

    float azimuth = atan(rel.z, rel.x);
    vec2 hexUv = vec2(azimuth * 22.0, rel.y * 0.34);
    float hex = hexGrid(hexUv);

    float sweep = 0.5 + 0.5 * sin(rel.y * 0.22 - uTime * 1.5);
    float groundBand = 1.0 - smoothstep(0.0, 0.12, heightNorm);
    float playerProx = 1.0 - smoothstep(4.0, 22.0, distance(vWorldPos, uPlayerPos));

    vec3 cyanCore = vec3(0.22, 0.84, 0.99);
    vec3 goldRune = vec3(0.99, 0.82, 0.34);
    vec3 col = mix(cyanCore, goldRune, groundBand * 0.55 + hex * 0.35);

    float alpha = fresnel * 0.20 + hex * (0.08 + 0.10 * sweep) + groundBand * 0.20 + playerProx * (0.30 * hex + 0.12);
    alpha *= smoothstep(1.0, 0.68, heightNorm) * 0.65 + 0.25;
    alpha = clamp(alpha, 0.015, 0.50);

    gl_FragColor = vec4(col * (1.05 + playerProx * 0.5), alpha);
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
    float outerRing = smoothstep(0.965, 0.988, r) * (1.0 - smoothstep(0.992, 1.0, r));
    float innerRing = smoothstep(0.93, 0.945, r) * (1.0 - smoothstep(0.952, 0.962, r));
    float runes = 0.5 + 0.5 * sin(ang * 64.0 + uTime * 1.4);
    float band = smoothstep(0.925, 0.95, r) * (1.0 - smoothstep(0.97, 0.995, r)) * runes;
    vec3 col = mix(vec3(0.22, 0.85, 1.0), vec3(0.98, 0.82, 0.32), runes * 0.6);
    float alpha = clamp(outerRing * 0.85 + innerRing * 0.55 + band * 0.45, 0.0, 0.92);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

function getBuildingGeo(archetype: InteractiveMeshArchetype): THREE.BufferGeometry {
  if (archetype === 'notice_board') {
    return getNoticeBoardGeometry();
  }
  return getBuildingPhysics(archetype)!.geometry;
}

function getDecorativeGeo(kind: DecorativePropKind): THREE.BufferGeometry {
  switch (kind) {
    case 'wall':
      return getCityWallSegmentData().geometry;
    case 'watchtower':
      return getCityWatchtowerData().geometry;
    case 'gatehouse':
      return getEnterableGatehouseData().geometry;
    case 'banner_red':
      return getBannerStandardGeometry('red');
    case 'banner_blue':
      return getBannerStandardGeometry('blue');
    case 'street_lamp':
      return getStreetLampGeometry();
    case 'bunting':
      return getFestivalBuntingGeometry();
    case 'sakura_tree':
      return getCityTreeGeometry('sakura');
    case 'oak_tree':
      return getCityTreeGeometry('oak');
  }
}

const npcClipCache = new Map<string, THREE.AnimationClip[]>();
const npcMetricsCache = new Map<
  string,
  { isVrm: boolean; rawHeight: number; minY: number }
>();

const InstancedCityPropBatch: React.FC<{
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  items: DecorativeCityProp[];
  castShadow?: boolean;
}> = React.memo(({ geometry, material, items, castShadow = false }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || items.length === 0) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.position[0], it.position[1], it.position[2]);
      dummy.rotation.set(0, it.rotationY, 0);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);

  if (items.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow
      frustumCulled={false}
    />
  );
});

/**
 * Real Rigged Human City NPC loaded from `/models/adventurer_human.glb`, `/models/human.glb`,
 * or `/models/hunter.glb`, animated via Mixamo human mocap clips + role-based clothing tints!
 */
const HumanCityNpc: React.FC<{
  spec: SafeCityNpcSpec;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  isNearActiveService: boolean;
  hasServiceCounter: boolean;
  onSelectBuildingById: (buildingId: string) => void;
}> = React.memo(
  ({ spec, playerPosRef, isNearActiveService, hasServiceCounter, onSelectBuildingById }) => {
    const { scene, animations } = useGLTF(spec.modelUrl);
    const mixamoGltf = useGLTF('/models/animations_mixamo.glb');
    const rootRef = useRef<THREE.Group>(null);
    const mixerRef = useRef<THREE.AnimationMixer | null>(null);
    const walkActionRef = useRef<THREE.AnimationAction | null>(null);
    const idleActionRef = useRef<THREE.AnimationAction | null>(null);
    const isWalkingRef = useRef(false);

    const rigged = useMemo(() => {
      const clone = cloneSkinned(scene);

      let metrics = npcMetricsCache.get(spec.modelUrl);
      if (!metrics) {
        clone.updateMatrixWorld(true);
        const isVrm = Boolean(clone.getObjectByName('J_Bip_C_Hips'));
        const box = new THREE.Box3().setFromObject(clone);
        const size = new THREE.Vector3();
        box.getSize(size);
        metrics = {
          isVrm,
          rawHeight: size.y > 0.05 ? size.y : 1,
          minY: isFinite(box.min.y) ? box.min.y : 0,
        };
        npcMetricsCache.set(spec.modelUrl, metrics);
      }

      const isVrm = metrics.isVrm;
      const targetHeight = spec.role === 'guard' ? 1.78 : spec.role === 'elder' ? 1.64 : 1.7;
      const nScale = targetHeight / metrics.rawHeight;
      const offsetY = -metrics.minY * nScale;

      const clonedMats: THREE.Material[] = [];
      clone.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        // Skip expensive per-frame shadow-map skinning across 26 NPCs
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        const isArray = Array.isArray(mesh.material);
        const rawMats = isArray
          ? (mesh.material as THREE.Material[])
          : [mesh.material as THREE.Material];
        const tuned = rawMats.map((m) => {
          if (!m || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
          const orig = m as THREE.MeshStandardMaterial;
          const isShirt = /Shirt|Tunic|Torso|Cloth|Armor|Coat|Jacket|Body|Dress|Top/i.test(
            orig.name
          );
          const isHair = /Hair/i.test(orig.name);
          if (!isShirt && !isHair) {
            return m;
          }
          const std = orig.clone();
          if (isShirt) {
            std.color.multiply(new THREE.Color(spec.shirtColor)).multiplyScalar(1.35);
          } else if (isHair) {
            std.color.lerp(new THREE.Color(spec.hairColor), 0.72);
          }
          clonedMats.push(std);
          return std;
        });
        mesh.material = isArray ? tuned : tuned[0];
      });

      const mixer = new THREE.AnimationMixer(clone);
      let clipList = npcClipCache.get(spec.modelUrl);
      if (!clipList) {
        const mocap = retargetMixamoToVrm(clone, mixamoGltf.scene, mixamoGltf.animations);
        const hasNative = animations.some((c) => c.name === 'Walk' || c.name === 'Idle');
        const fallback = hasNative ? animations : buildAdventurerAnimationClips(clone);

        const merged = new Map<string, THREE.AnimationClip>();
        for (const c of fallback) merged.set(c.name, c);
        for (const mc of mocap) {
          if (mc.tracks.length > 0) merged.set(mc.name, mc);
        }
        clipList = Array.from(merged.values());
        npcClipCache.set(spec.modelUrl, clipList);
      }

      const actions: Record<string, THREE.AnimationAction> = {};
      for (let i = 0; i < clipList.length; i++) {
        const clip = clipList[i];
        actions[clip.name] = mixer.clipAction(clip);
      }

      return { clone, isVrm, nScale, offsetY, mixer, actions, clonedMats };
    }, [scene, animations, mixamoGltf, spec.modelUrl, spec.hairColor, spec.role, spec.shirtColor]);

    useEffect(() => {
      mixerRef.current = rigged.mixer;
      walkActionRef.current =
        rigged.actions['Walk'] ?? rigged.actions['Run'] ?? rigged.actions['Idle'] ?? null;
      idleActionRef.current =
        rigged.actions['Idle'] ?? rigged.actions['Walk'] ?? null;
      idleActionRef.current?.setLoop(THREE.LoopRepeat, Infinity).play();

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
      const distSq = dxP * dxP + dzP * dzP;
      const isVisible = distSq <= 115 * 115;
      if (grp.visible !== isVisible) grp.visible = isVisible;
      if (!isVisible) return;
      if (distSq > 55 * 55) return;

      const dt = Math.min(delta, 0.05);
      const t = state.clock.elapsedTime + phaseSeed;

      if (spec.patrolRadius > 0.15) {
        const ang = t * (spec.patrolSpeed / Math.max(1, spec.patrolRadius));
        const nextX = spec.homeX + Math.cos(ang) * spec.patrolRadius;
        const nextZ = spec.homeZ + Math.sin(ang) * spec.patrolRadius;
        const vx = nextX - grp.position.x;
        const vz = nextZ - grp.position.z;
        grp.position.set(nextX, spec.homeY, nextZ);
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
      } else {
        const dToPlayer = Math.hypot(dxP, dzP);
        if (dToPlayer < 12) {
          const lookYaw = Math.atan2(
            playerPosRef.current.x - spec.homeX,
            playerPosRef.current.z - spec.homeZ
          );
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

    const showLabel =
      spec.role === 'shopkeeper' ||
      spec.role === 'guildmaster' ||
      spec.role === 'innkeeper' ||
      spec.role === 'alchemist' ||
      spec.role === 'blacksmith';

    return (
      <group
        ref={rootRef}
        position={[spec.homeX, spec.homeY, spec.homeZ]}
        rotation={[0, spec.yaw, 0]}
        onClick={(e) => {
          if (!hasServiceCounter) return;
          const dist = Math.hypot(
            spec.homeX - playerPosRef.current.x,
            spec.homeZ - playerPosRef.current.z
          );
          if (dist <= 16) {
            e.stopPropagation();
            onSelectBuildingById(spec.linkedBuildingId);
          }
        }}
      >
        <group
          position={[0, rigged.offsetY, 0]}
          rotation={[0, rigged.isVrm ? Math.PI : 0, 0]}
          scale={rigged.nScale}
        >
          <primitive object={rigged.clone} />
        </group>

        {showLabel && hasServiceCounter && isNearActiveService && (
          <Html position={[0, 2.25, 0]} center distanceFactor={16} occlude={false}>
            <div
              className={`pointer-events-none select-none whitespace-nowrap rounded-lg border px-2.5 py-0.5 text-center shadow-lg transition ${
                isNearActiveService
                  ? 'border-amber-300 bg-slate-950/95 shadow-amber-400/30'
                  : 'border-cyan-400/40 bg-slate-950/80'
              }`}
            >
              <div className="text-[10.5px] font-bold tracking-wide text-amber-300">
                {spec.name}
              </div>
              <div className="text-[9px] font-medium text-cyan-100">{spec.title}</div>
            </div>
          </Html>
        )}
      </group>
    );
  }
);

export interface SafeSanctuaryCityProps {
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  nearbyBuildingId: string | null;
  reducedEffects?: boolean;
  onSelectBuilding: (building: InteractiveBuildingSpec) => void;
}

export const SafeSanctuaryCity: React.FC<SafeSanctuaryCityProps> = React.memo(
  ({ playerPosRef, nearbyBuildingId, reducedEffects = false, onSelectBuilding }) => {
    const buildings = useMemo(() => getSafeCityBuildings(), []);
    const decorativeProps = useMemo(() => getSafeCityDecorativeProps(), []);
    const cityNpcs = useMemo(() => getSafeCityNpcs(), []);
    const cityAtlasTex = useMemo(() => getNprCityAtlasTexture(), []);

    const buildingById = useMemo(
      () => new Map(buildings.map((b) => [b.id, b])),
      [buildings]
    );

    const decorativeBuckets = useMemo(() => {
      const m = new Map<DecorativePropKind, DecorativeCityProp[]>();
      for (const p of decorativeProps) {
        let list = m.get(p.kind);
        if (!list) {
          list = [];
          m.set(p.kind, list);
        }
        list.push(p);
      }
      return Array.from(m.entries());
    }, [decorativeProps]);

    const pavementGeo = useMemo(
      () => getCityPavementGeometry(SAFE_CITY_ELEVATION, SAFE_CITY_UPPER_ELEVATION),
      []
    );
    const waterfallGeo = useMemo(
      () => getCitadelWaterfallsGeometry(SAFE_CITY_UPPER_ELEVATION - SAFE_CITY_ELEVATION),
      []
    );
    const domeGeo = useMemo(() => getSanctuaryDomeGeometry(SAFE_CITY_DOME_RADIUS), []);

    const cityUniforms = useMemo(
      () => ({
        uAtlas: { value: cityAtlasTex },
        uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
        uTime: { value: 0 },
        uHighlightPos: { value: new THREE.Vector3() },
        uHighlightActive: { value: 0 },
      }),
      [cityAtlasTex]
    );

    const nprCityMaterial = useMemo(
      () =>
        new THREE.ShaderMaterial({
          vertexShader: NPR_CITY_VERTEX_SHADER,
          fragmentShader: NPR_CITY_FRAGMENT_SHADER,
          uniforms: cityUniforms,
          vertexColors: true,
        }),
      [cityUniforms]
    );

    const waterfallUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
    const waterfallMaterial = useMemo(
      () =>
        new THREE.ShaderMaterial({
          vertexShader: WATERFALL_VERTEX_SHADER,
          fragmentShader: WATERFALL_FRAGMENT_SHADER,
          uniforms: waterfallUniforms,
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      [waterfallUniforms]
    );

    const domeUniforms = useMemo(
      () => ({
        uTime: { value: 0 },
        uDomeCenter: {
          value: new THREE.Vector3(SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z),
        },
        uDomeRadius: { value: SAFE_CITY_DOME_RADIUS },
        uPlayerPos: {
          value: new THREE.Vector3(SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z),
        },
      }),
      []
    );

    const sigilUniforms = useMemo(() => ({ uTime: { value: 0 } }), []);
    const pointsRef = useRef<THREE.Points>(null);

    const moteGeo = useMemo(() => {
      const count = 340;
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
      return () => {
        nprCityMaterial.dispose();
        waterfallMaterial.dispose();
        moteGeo.dispose();
      };
    }, [nprCityMaterial, waterfallMaterial, moteGeo]);

    useFrame((state, delta) => {
      const elapsed = state.clock.elapsedTime;
      cityUniforms.uTime.value = elapsed;
      waterfallUniforms.uTime.value = elapsed;
      domeUniforms.uTime.value = elapsed;
      domeUniforms.uPlayerPos.value.copy(playerPosRef.current);
      sigilUniforms.uTime.value = elapsed;

      const nearby = nearbyBuildingId ? buildingById.get(nearbyBuildingId) : null;
      if (nearby) {
        cityUniforms.uHighlightPos.value.set(
          nearby.interactPoint[0],
          nearby.interactPoint[1],
          nearby.interactPoint[2]
        );
        cityUniforms.uHighlightActive.value = 1.0;
      } else {
        cityUniforms.uHighlightActive.value = 0.0;
      }

      if (pointsRef.current) {
        pointsRef.current.rotation.y += delta * 0.035;
      }
    });

    return (
      <group name="AntokibaHavenEnterableNprCity">
        <mesh
          geometry={pavementGeo}
          material={nprCityMaterial}
          position={[SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z]}
          receiveShadow
        />

        <mesh
          geometry={waterfallGeo}
          material={waterfallMaterial}
          position={[SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z]}
        />

        {/* High Citadel Halo Sky-Rings */}
        <group
          position={[
            SAFE_CITY_CENTER.x,
            SAFE_CITY_UPPER_ELEVATION + 27.5,
            SAFE_CITY_CENTER.z - 78,
          ]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <mesh>
            <ringGeometry args={[12.5, 14.2, 64]} />
            <meshBasicMaterial
              color="#7dd3fc"
              transparent
              opacity={0.78}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, 0, -2.5]}>
            <ringGeometry args={[19.0, 20.4, 64]} />
            <meshBasicMaterial
              color="#fde047"
              transparent
              opacity={0.62}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        </group>

        {/* All 32 Enterable Multi-Story Buildings, Market Stalls, Monument & Notice Board */}
        {buildings.map((b) => {
          const isNear = nearbyBuildingId === b.id;

          return (
            <group key={b.id}>
              <mesh
                geometry={getBuildingGeo(b.archetype)}
                material={nprCityMaterial}
                position={b.position}
                rotation={[0, b.rotationY, 0]}
                castShadow={!reducedEffects}
                receiveShadow
              />

              {b.hasServiceCounter && (
                <mesh
                  position={[b.interactPoint[0], b.interactPoint[1] + 0.09, b.interactPoint[2]]}
                  rotation={[-Math.PI / 2, 0, 0]}
                >
                  <ringGeometry args={[isNear ? 1.35 : 0.85, isNear ? 1.9 : 1.2, 32]} />
                  <meshBasicMaterial
                    color={isNear ? '#fbbf24' : '#38bdf8'}
                    transparent
                    opacity={isNear ? 0.85 : 0.35}
                    depthWrite={false}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              )}

              {b.hasServiceCounter && isNear && (
                <Html
                  position={[
                    b.interactPoint[0],
                    b.interactPoint[1] + (b.kind === 'notice_board' ? 3.8 : 3.2),
                    b.interactPoint[2],
                  ]}
                  center
                  distanceFactor={18}
                  occlude={false}
                >
                  <button
                    type="button"
                    onClick={() => onSelectBuilding(b)}
                    className={`pointer-events-auto select-none whitespace-nowrap rounded-lg border px-2.5 py-1 text-center shadow-xl transition ${
                      isNear
                        ? 'border-amber-300 bg-slate-950/95 text-amber-200 shadow-amber-500/30'
                        : 'border-amber-400/60 bg-slate-900/90 text-amber-300'
                    }`}
                  >
                    <div className="text-[11px] font-extrabold tracking-wide">
                      {b.kind === 'notice_board' ? '(!) ' : ''}
                      {b.name}
                    </div>
                    <div className="text-[9.5px] font-semibold text-cyan-200">
                      {isNear ? `Press [E] — Talk to ${b.residentName}` : b.district}
                    </div>
                  </button>
                </Html>
              )}
            </group>
          );
        })}

        {/* Instanced Walls, Climbable Watchtowers, Open-Arch Gatehouses, Lamps, Banners & Trees */}
        {decorativeBuckets.map(([kind, items]) => (
          <InstancedCityPropBatch
            key={kind}
            geometry={getDecorativeGeo(kind)}
            material={nprCityMaterial}
            items={items}
            castShadow={
              !reducedEffects &&
              (kind === 'wall' ||
                kind === 'watchtower' ||
                kind === 'gatehouse' ||
                kind === 'sakura_tree' ||
                kind === 'oak_tree')
            }
          />
        ))}

        {/* 26 Real Rigged Human NPCs inside isolated Suspense so terrain/buildings render without blocking */}
        <React.Suspense fallback={null}>
          {cityNpcs.map((npc) => {
            const linked = buildingById.get(npc.linkedBuildingId);
            return (
              <HumanCityNpc
                key={npc.id}
                spec={npc}
                playerPosRef={playerPosRef}
                isNearActiveService={nearbyBuildingId === npc.linkedBuildingId}
                hasServiceCounter={Boolean(linked?.hasServiceCounter)}
                onSelectBuildingById={(buildingId) => {
                  const b = buildingById.get(buildingId);
                  if (b && b.hasServiceCounter) onSelectBuilding(b);
                }}
              />
            );
          })}
        </React.Suspense>

        {/* Anti-Magic Sanctuary Dome VFX */}
        <group position={[SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z]}>
          <mesh geometry={domeGeo} renderOrder={8}>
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

          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]} renderOrder={7}>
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

          <points ref={pointsRef} geometry={moteGeo}>
            <pointsMaterial
              size={0.55}
              vertexColors
              transparent
              opacity={0.75}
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

useGLTF.preload('/models/animations_mixamo.glb');
