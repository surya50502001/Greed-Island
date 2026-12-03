import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import {
  getBannerStandardGeometry,
  getCitadelWaterfallsGeometry,
  getCityBuildingGeometry,
  getCityGatehouseGeometry,
  getCityPavementGeometry,
  getCityTreeGeometry,
  getCityWallSegmentGeometry,
  getCityWatchtowerGeometry,
  getFestivalBuntingGeometry,
  getHeroStatueMonumentGeometry,
  getMarketStallGeometry,
  getNoticeBoardGeometry,
  getProceduralNpcPartGeometries,
  getSanctuaryDomeGeometry,
  getStreetLampGeometry,
} from '../world/nprCityGeometry';
import {
  SAFE_CITY_CENTER,
  SAFE_CITY_DOME_RADIUS,
  SAFE_CITY_ELEVATION,
  SAFE_CITY_UPPER_ELEVATION,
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
      float wave = sin(uTime * 2.8 + localP.x * 0.9 + localP.y * 0.7) * 0.065;
      localP.z += wave * smoothstep(0.5, 4.5, abs(localP.y));
    } else if (aSurface > 6.5) {
      float sway = sin(uTime * 1.9 + localP.x * 0.55 + localP.z * 0.55) * 0.09;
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
  uniform vec3 uSunDir;
  uniform float uTime;
  uniform vec3 uHighlightPos;
  uniform float uHighlightActive;

  varying vec3 vColor;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying float vSurface;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float camDist = length(cameraPosition - vWorldPos);

    float nDotL = dot(N, L);
    float absNDotV = clamp(abs(dot(N, V)), 0.0, 1.0);

    vec3 albedo = vColor;
    vec3 emissive = vec3(0.0);

    int surf = int(vSurface + 0.5);

    if (surf == 0) {
      // Stucco plaster: subtle warm plaster variation
      float plaster = 0.96 + 0.04 * sin(vWorldPos.x * 5.0) * cos(vWorldPos.y * 6.0);
      albedo *= plaster;
    } else if (surf == 1) {
      // Carved oak timber grain
      float grain = 0.91 + 0.09 * sin(vWorldPos.y * 16.0 + vWorldPos.x * 4.5 + vWorldPos.z * 4.5);
      albedo *= grain;
    } else if (surf == 2) {
      // Scalloped roof slate / terracotta shingles
      float row = floor(vUv.y * 4.2);
      float colShift = mod(row, 2.0) * 0.5;
      float tileX = fract(vUv.x * 5.5 + colShift);
      float tileY = fract(vUv.y * 4.2);
      float mortar = smoothstep(0.0, 0.14, tileY) * smoothstep(0.0, 0.1, tileX) * (1.0 - smoothstep(0.92, 1.0, tileX));
      float shingleTint = 0.92 + 0.12 * hash21(vec2(floor(vUv.x * 5.5 + colShift), row));
      albedo *= shingleTint * mix(0.76, 1.06, mortar);
    } else if (surf == 3) {
      // Ashlar masonry & courtyard cobblestones
      float bx = floor(vWorldPos.x * 0.72 + vWorldPos.z * 0.72 + floor(vWorldPos.y * 1.4) * 0.5);
      float by = floor(vWorldPos.y * 1.4 + vWorldPos.z * 0.72);
      float brickTone = 0.91 + 0.14 * hash21(vec2(bx, by));
      float lineY = abs(fract(vWorldPos.y * 1.4) - 0.5);
      float lineX = abs(fract((vWorldPos.x + vWorldPos.z) * 0.72 + mod(floor(vWorldPos.y * 1.4), 2.0) * 0.5) - 0.5);
      float seam = smoothstep(0.42, 0.49, max(lineX, lineY));
      albedo *= brickTone * mix(1.0, 0.78, seam * 0.55);
    } else if (surf == 4) {
      // Warm candlelit windows, lanterns, or bounty flyers with dark iron mullions
      float mx = abs(fract(vUv.x) - 0.5);
      float my = abs(fract(vUv.y) - 0.5);
      float mullion = smoothstep(0.41, 0.48, max(mx, my));
      float pulse = 0.94 + 0.06 * sin(uTime * 2.2 + vWorldPos.x + vWorldPos.z);
      albedo = mix(albedo * 1.15, vec3(0.18, 0.14, 0.12), mullion * 0.85);
      emissive = albedo * (1.0 - mullion * 0.85) * 0.55 * pulse;
    } else if (surf == 5) {
      // Heraldic guild cloth banners & striped awnings
      float weave = 0.95 + 0.05 * sin(vWorldPos.y * 18.0);
      albedo *= weave;
    } else if (surf == 6) {
      // Sculpted heroic marble & citadel ornate stone
      float vein = 0.95 + 0.08 * sin(vWorldPos.y * 1.8 + sin(vWorldPos.x * 2.3) * 1.4);
      albedo *= vein;
    } else if (surf == 7) {
      // Botanical sakura blossoms & sunlit oak foliage
      float dapple = 0.92 + 0.12 * sin(vWorldPos.x * 3.8 + vWorldPos.z * 3.4 + vWorldPos.y * 2.2);
      albedo *= dapple;
    }

    // 3-Band Anime NPR Cel Lighting + Warm Sun / Cool Periwinkle Shadow Shift
    float halfLambert = nDotL * 0.5 + 0.5;
    float shadowMask = smoothstep(0.36, 0.48, halfLambert);
    float highlightMask = smoothstep(0.76, 0.88, halfLambert);

    vec3 shadowTint = vec3(0.56, 0.63, 0.82); // Crisp anime cool cobalt-violet shadow
    vec3 midTint = vec3(1.0, 0.98, 0.94);
    vec3 hiTint = vec3(1.16, 1.11, 0.98);

    vec3 lightCol = mix(shadowTint, mix(midTint, hiTint, highlightMask), shadowMask);
    // Warm sunlit sky fill on upward normals
    float skyFill = smoothstep(-0.2, 0.8, N.y) * 0.12;
    lightCol += vec3(0.12, 0.15, 0.22) * skyFill;

    vec3 finalRgb = albedo * lightCol + emissive;

    // Subtle crisp NPR shadow pen hatching (near/mid distance)
    float distFade = 1.0 - smoothstep(32.0, 145.0, camDist);
    if (nDotL < -0.1 && distFade > 0.01 && surf != 4) {
      float diag = sin((gl_FragCoord.x + gl_FragCoord.y) * 0.82);
      float hatch = smoothstep(0.35, 0.85, diag) * smoothstep(-0.1, -0.65, nDotL) * distFade;
      finalRgb *= 1.0 - hatch * 0.22;
    }

    // Crisp Anime Ink Contour Rim on silhouettes (buildings, characters, roofs)
    float inkThreshold = surf == 3 ? 0.12 : 0.22;
    float inkRim = (1.0 - smoothstep(inkThreshold * 0.45, inkThreshold, absNDotV)) * distFade;
    finalRgb = mix(finalRgb, vec3(0.08, 0.07, 0.11), inkRim * (surf == 4 ? 0.15 : 0.72));

    // Gentle golden interaction pulse highlight around the currently targeted building entrance
    if (uHighlightActive > 0.5) {
      float dHigh = length(vWorldPos.xz - uHighlightPos.xz);
      float aura = (1.0 - smoothstep(3.5, 11.5, dHigh)) * (0.5 + 0.5 * sin(uTime * 4.0));
      finalRgb += vec3(0.25, 0.18, 0.04) * aura * 0.28;
    }

    // Soft atmospheric valley aerial perspective far from town
    float aerial = 1.0 - exp(-max(0.0, camDist - 240.0) * 0.00055);
    finalRgb = mix(finalRgb, vec3(0.55, 0.72, 0.90), clamp(aerial * 0.65, 0.0, 0.7));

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

    float alpha = fresnel * 0.22 + hex * (0.09 + 0.12 * sweep) + groundBand * 0.22 + playerProx * (0.30 * hex + 0.12);
    alpha *= smoothstep(1.0, 0.68, heightNorm) * 0.65 + 0.25;
    alpha = clamp(alpha, 0.018, 0.52);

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
  switch (archetype) {
    case 'market_0':
      return getMarketStallGeometry(0);
    case 'market_1':
      return getMarketStallGeometry(1);
    case 'market_2':
      return getMarketStallGeometry(2);
    case 'hero_statue':
      return getHeroStatueMonumentGeometry();
    case 'notice_board':
      return getNoticeBoardGeometry();
    default:
      return getCityBuildingGeometry(archetype);
  }
}

function getDecorativeGeo(kind: DecorativePropKind): THREE.BufferGeometry {
  switch (kind) {
    case 'wall':
      return getCityWallSegmentGeometry();
    case 'watchtower':
      return getCityWatchtowerGeometry();
    case 'gatehouse':
      return getCityGatehouseGeometry();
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

/** Instanced batch for decorative procedural fortress walls, lamps, banners & park sakura trees. */
const InstancedCityPropBatch: React.FC<{
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
  items: DecorativeCityProp[];
}> = React.memo(({ geometry, material, items }) => {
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
      castShadow
      receiveShadow
      frustumCulled={false}
    />
  );
});

/** Pure Procedural Articulated NPR Humanoid Citizen / Shopkeeper / Guard. */
const ProceduralCityNpc: React.FC<{
  spec: SafeCityNpcSpec;
  material: THREE.ShaderMaterial;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  isNearActiveBuilding: boolean;
  onSelectBuildingById: (buildingId: string) => void;
}> = React.memo(({ spec, material, playerPosRef, isNearActiveBuilding, onSelectBuildingById }) => {
  const parts = useMemo(
    () => getProceduralNpcPartGeometries(spec.role, spec.shirtColor, spec.hairColor),
    [spec.role, spec.shirtColor, spec.hairColor]
  );

  const rootRef = useRef<THREE.Group>(null);
  const bodyBounceRef = useRef<THREE.Group>(null);
  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);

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
    if (dxP * dxP + dzP * dzP > 155 * 155) return;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime + phaseSeed;

    let swingAmp = 0;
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
      swingAmp = 0.52;
    } else {
      const dToPlayer = Math.hypot(dxP, dzP);
      if (dToPlayer < 14) {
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

    const walkCycle = Math.sin(t * 5.4) * swingAmp;
    const idleWave = swingAmp > 0 ? 0 : Math.sin(t * 2.2) * 0.08;

    if (leftLegRef.current && rightLegRef.current) {
      leftLegRef.current.rotation.x = walkCycle;
      rightLegRef.current.rotation.x = -walkCycle;
    }
    if (leftArmRef.current && rightArmRef.current) {
      leftArmRef.current.rotation.x = -walkCycle * 0.8 + idleWave;
      rightArmRef.current.rotation.x = walkCycle * 0.8 - (spec.role === 'guard' ? 0.35 : idleWave);
    }
    if (bodyBounceRef.current) {
      bodyBounceRef.current.position.y =
        swingAmp > 0 ? Math.abs(Math.sin(t * 5.4)) * 0.045 : Math.sin(t * 2.1) * 0.015;
    }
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
        const dist = Math.hypot(
          spec.homeX - playerPosRef.current.x,
          spec.homeZ - playerPosRef.current.z
        );
        if (dist <= 20) {
          e.stopPropagation();
          onSelectBuildingById(spec.linkedBuildingId);
        }
      }}
    >
      <group ref={bodyBounceRef}>
        <mesh geometry={parts.torso} material={material} position={[0, 0.82, 0]} />
        <mesh geometry={parts.head} material={material} position={[0, 1.4, 0]} />
        <group ref={leftArmRef} position={[-0.29, 1.32, 0]}>
          <mesh geometry={parts.arm} material={material} />
        </group>
        <group ref={rightArmRef} position={[0.29, 1.32, 0]}>
          <mesh geometry={parts.arm} material={material} />
          {parts.prop && <mesh geometry={parts.prop} material={material} />}
        </group>
        <group ref={leftLegRef} position={[-0.11, 0.78, 0]}>
          <mesh geometry={parts.leg} material={material} />
        </group>
        <group ref={rightLegRef} position={[0.11, 0.78, 0]}>
          <mesh geometry={parts.leg} material={material} />
        </group>
      </group>

      {showLabel && (
        <Html position={[0, 2.25, 0]} center distanceFactor={18} occlude={false}>
          <div
            className={`pointer-events-none select-none whitespace-nowrap rounded-lg border px-2.5 py-0.5 text-center shadow-lg transition ${
              isNearActiveBuilding
                ? 'border-amber-300 bg-slate-950/95 shadow-amber-400/30'
                : 'border-cyan-400/40 bg-slate-950/80'
            }`}
          >
            <div className="text-[10.5px] font-bold tracking-wide text-amber-300">{spec.name}</div>
            <div className="text-[9px] font-medium text-cyan-100">{spec.title}</div>
          </div>
        </Html>
      )}
    </group>
  );
});

export interface SafeSanctuaryCityProps {
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  nearbyBuildingId: string | null;
  claimedBuildings: Record<string, boolean>;
  onSelectBuilding: (building: InteractiveBuildingSpec) => void;
}

export const SafeSanctuaryCity: React.FC<SafeSanctuaryCityProps> = React.memo(
  ({ playerPosRef, nearbyBuildingId, claimedBuildings, onSelectBuilding }) => {
    const buildings = useMemo(() => getSafeCityBuildings(), []);
    const decorativeProps = useMemo(() => getSafeCityDecorativeProps(), []);
    const cityNpcs = useMemo(() => getSafeCityNpcs(), []);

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
        uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
        uTime: { value: 0 },
        uHighlightPos: { value: new THREE.Vector3() },
        uHighlightActive: { value: 0 },
      }),
      []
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
          nearby.position[0],
          nearby.position[1],
          nearby.position[2]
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
      <group name="AntokibaHavenProceduralNprCity">
        {/* Paved Town Square, Concentric Boulevard, Cardinal Avenues & North Citadel Staircase */}
        <mesh
          geometry={pavementGeo}
          material={nprCityMaterial}
          position={[SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z]}
          receiveShadow
        />

        {/* Twin Cascading Citadel Waterfalls */}
        <mesh
          geometry={waterfallGeo}
          material={waterfallMaterial}
          position={[SAFE_CITY_CENTER.x, SAFE_CITY_ELEVATION, SAFE_CITY_CENTER.z]}
        />

        {/* High Citadel Sanctuary Halo Sky-Rings */}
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

        {/* All 33 Interactive Buildings, Stalls, Monument & Notice Board */}
        {buildings.map((b) => {
          const isNear = nearbyBuildingId === b.id;
          const isImportantHub =
            b.kind === 'guild_hall' ||
            b.kind === 'armory_shop' ||
            b.kind === 'potion_shop' ||
            b.kind === 'inn' ||
            b.kind === 'card_vault' ||
            b.kind === 'citadel' ||
            b.kind === 'notice_board' ||
            b.kind === 'monument';
          const unclaimed =
            !claimedBuildings[b.id] &&
            (Boolean(b.rewardJenny) || Boolean(b.grantPotionCardId));

          return (
            <group key={b.id}>
              <mesh
                geometry={getBuildingGeo(b.archetype)}
                material={nprCityMaterial}
                position={b.position}
                rotation={[0, b.rotationY, 0]}
                castShadow
                receiveShadow
                onClick={(e) => {
                  const p = playerPosRef.current;
                  if (Math.hypot(p.x - b.interactPoint[0], p.z - b.interactPoint[2]) <= 24) {
                    e.stopPropagation();
                    onSelectBuilding(b);
                  }
                }}
              />

              {/* Interactive Doorstep / Porch Sigil Ring */}
              <mesh
                position={[b.interactPoint[0], b.interactPoint[1] + 0.09, b.interactPoint[2]]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <ringGeometry args={[isNear ? 1.5 : 1.0, isNear ? 2.15 : 1.4, 32]} />
                <meshBasicMaterial
                  color={isNear ? '#fbbf24' : unclaimed ? '#fde047' : '#38bdf8'}
                  transparent
                  opacity={isNear ? 0.85 : isImportantHub ? 0.42 : 0.24}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                />
              </mesh>

              {/* Floating Interactive Label when Nearby OR Major Landmark */}
              {(isNear || (isImportantHub && b.kind === 'notice_board')) && (
                <Html
                  position={[
                    b.interactPoint[0],
                    b.interactPoint[1] + (b.kind === 'notice_board' ? 3.8 : 4.2),
                    b.interactPoint[2],
                  ]}
                  center
                  distanceFactor={20}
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
                      {isNear ? 'Press [E] or Click to Enter / Interact' : b.district}
                    </div>
                  </button>
                </Html>
              )}
            </group>
          );
        })}

        {/* Instanced Procedural City Walls, Gatehouses, Watchtowers, Lamps, Banners & Sakura Trees */}
        {decorativeBuckets.map(([kind, items]) => (
          <InstancedCityPropBatch
            key={kind}
            geometry={getDecorativeGeo(kind)}
            material={nprCityMaterial}
            items={items}
          />
        ))}

        {/* 26 Articulated Procedural NPR Citizens, Merchants, Officers & Guards */}
        {cityNpcs.map((npc) => (
          <ProceduralCityNpc
            key={npc.id}
            spec={npc}
            material={nprCityMaterial}
            playerPosRef={playerPosRef}
            isNearActiveBuilding={nearbyBuildingId === npc.linkedBuildingId}
            onSelectBuildingById={(buildingId) => {
              const b = buildingById.get(buildingId);
              if (b) onSelectBuilding(b);
            }}
          />
        ))}

        {/* Anti-Magic Sanctuary Dome VFX (Parametric Hemisphere + Ground Rune Ring + Motes) */}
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
