import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { ISLAND_RADIUS, WATER_LEVEL } from '../types/game';
import {
  generateWorldProps,
  getTerrainColor,
  getTerrainHeight,
  getTerrainSplatWeights,
} from '../world/terrain';
import { InstancedGLB, InstanceTransform, sharedWindUniform } from './InstancedGLB';
import { Landmarks } from './Landmarks';

const TREE_URLS = [
  '/models/nature/CommonTree_1.glb',
  '/models/nature/CommonTree_2.glb',
  '/models/nature/PineTree_1.glb',
  '/models/nature/BirchTree_1.glb',
  '/models/nature/Willow_1.glb',
];

const ROCK_URLS = [
  '/models/nature/Rock_1.glb',
  '/models/nature/Rock_3.glb',
  '/models/nature/Rock_Moss_1.glb',
  '/models/nature/Rock_Moss_3.glb',
];

const RUIN_COLUMN_URLS = [
  '/models/landmarks/Column.glb',
  '/models/landmarks/Column_Broken.glb',
  '/models/landmarks/Column_Broken2.glb',
];

function IslandTerrain() {
  const [diffMap, norMap, roughMap, forestDiff, rockDiff, cobbleDiff] = useTexture([
    '/textures/grass_diff.jpg',
    '/textures/grass_nor.jpg',
    '/textures/grass_rough.jpg',
    '/textures/forest_diff.jpg',
    '/textures/rock_diff.jpg',
    '/textures/cobble_diff.jpg',
  ]);

  useEffect(() => {
    [diffMap, norMap, roughMap, forestDiff, rockDiff, cobbleDiff].forEach((tex, idx) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(185, 185);
      tex.colorSpace = idx === 1 || idx === 2 ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      tex.needsUpdate = true;
    });
  }, [diffMap, norMap, roughMap, forestDiff, rockDiff, cobbleDiff]);

  const geometry = useMemo(() => {
    const size = Math.ceil(ISLAND_RADIUS * 2.35);
    const segments = 360;
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const splats = new Float32Array(pos.count * 4);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getTerrainHeight(x, z);
      pos.setY(i, y);

      const [r, g, b] = getTerrainColor(x, z, y);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;

      const [wGrass, wForest, wRock, wCobble] = getTerrainSplatWeights(x, z, y);
      splats[i * 4] = wGrass;
      splats[i * 4 + 1] = wForest;
      splats[i * 4 + 2] = wRock;
      splats[i * 4 + 3] = wCobble;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSplat', new THREE.BufferAttribute(splats, 4));
    geo.computeVertexNormals();
    return geo;
  }, []);

  // 4-texture PBR splatmap + multi-octave macro tint eliminates repetitive grass tiling
  const terrainMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      map: diffMap,
      normalMap: norMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: roughMap,
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true,
    });
    mat.customProgramCacheKey = () => 'terrain_4tex_splat_v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uForestMap = { value: forestDiff };
      shader.uniforms.uRockMap = { value: rockDiff };
      shader.uniforms.uCobbleMap = { value: cobbleDiff };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aSplat;\nvarying vec4 vSplat;\nvarying vec2 vWorldPosXZ;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvSplat = aSplat;\nvWorldPosXZ = position.xz;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uForestMap;
          uniform sampler2D uRockMap;
          uniform sampler2D uCobbleMap;
          varying vec4 vSplat;
          varying vec2 vWorldPosXZ;`
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec2 tileUv = vWorldPosXZ * 0.14;
            vec4 sw = max(vSplat, vec4(0.0));
            sw /= max(sw.x + sw.y + sw.z + sw.w, 0.001);
            vec4 grassTex = texture2D(map, vMapUv);
            vec4 forestTex = texture2D(uForestMap, tileUv);
            vec4 rockTex = texture2D(uRockMap, tileUv * 0.72);
            vec4 cobbleTex = texture2D(uCobbleMap, tileUv * 1.35);
            vec4 blendedTex = grassTex * sw.x + forestTex * sw.y + rockTex * sw.z + cobbleTex * sw.w;
            diffuseColor *= blendedTex;
            diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.0));
          #endif`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float macroA = sin(vWorldPosXZ.x * 0.028) * cos(vWorldPosXZ.y * 0.031);
          float macroB = sin(vWorldPosXZ.x * 0.075 - vWorldPosXZ.y * 0.068);
          float macroVar = 1.0 + macroA * 0.08 + macroB * 0.045;
          diffuseColor.rgb *= macroVar;`
        );
    };
    return mat;
  }, [diffMap, norMap, roughMap, forestDiff, rockDiff, cobbleDiff]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      terrainMaterial.dispose();
    };
  }, [geometry, terrainMaterial]);

  return <mesh geometry={geometry} material={terrainMaterial} receiveShadow />;
}

function Ocean() {
  const foamRef = useRef<THREE.Mesh>(null);
  const normalMap = useTexture('/textures/grass_nor.jpg');

  useEffect(() => {
    normalMap.wrapS = THREE.RepeatWrapping;
    normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.repeat.set(90, 90);
    normalMap.needsUpdate = true;
  }, [normalMap]);

  const waterGeo = useMemo(() => {
    const geo = new THREE.PlaneGeometry(6400, 6400, 112, 112);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, []);

  const waterMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      color: '#1682b5',
      normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.14,
      metalness: 0.28,
      envMapIntensity: 1.65,
      transparent: true,
      opacity: 0.9,
    });
    mat.customProgramCacheKey = () => 'gpu_ocean_waves_v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaveTime = sharedWindUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uWaveTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          transformed.y += sin(transformed.x * 0.035 + uWaveTime * 1.15) * 0.18
                         + cos(transformed.z * 0.042 + uWaveTime * 0.92) * 0.15;`
        );
    };
    return mat;
  }, [normalMap]);

  useEffect(() => {
    return () => {
      waterGeo.dispose();
      waterMaterial.dispose();
    };
  }, [waterGeo, waterMaterial]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    normalMap.offset.x = t * 0.014;
    normalMap.offset.y = t * 0.01;
    if (foamRef.current) {
      foamRef.current.position.y = WATER_LEVEL + 0.08 + Math.sin(t * 1.3) * 0.05;
    }
  });

  return (
    <group>
      <mesh geometry={waterGeo} material={waterMaterial} position={[0, WATER_LEVEL, 0]} receiveShadow />
      {/* Subtle animated coastal surf ring */}
      <mesh ref={foamRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, WATER_LEVEL + 0.08, 0]}>
        <ringGeometry args={[ISLAND_RADIUS * 0.78, ISLAND_RADIUS * 0.90, 128]} />
        <meshBasicMaterial color="#d8f5ff" transparent opacity={0.14} depthWrite={false} />
      </mesh>
    </group>
  );
}

/**
 * Outer distant alpine mountain silhouettes across the sea (1,220m - 2,400m horizon band),
 * blending into atmospheric fog to evoke an expansive 100-mile continent horizon.
 */
function DistantHorizonMountains() {
  const { geometry, material } = useMemo(() => {
    const geo = new THREE.RingGeometry(1220, 2400, 144, 14);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const ang = Math.atan2(z, x);

      const radialEnv = Math.sin(
        Math.max(0, Math.min(1, (r - 1220) / 1180)) * Math.PI
      );
      const ridge =
        (Math.abs(Math.sin(ang * 7 + 0.5)) * 0.6 +
          Math.abs(Math.cos(ang * 13 - 1.1)) * 0.4) *
        (110 + Math.sin(r * 0.008) * 35);
      const y = -8 + radialEnv * ridge;
      pos.setY(i, y);

      const snowMix = Math.max(0, Math.min(1, (y - 62) / 36));
      colors[i * 3] = 0.38 + snowMix * 0.42;
      colors[i * 3 + 1] = 0.47 + snowMix * 0.36;
      colors[i * 3 + 2] = 0.56 + snowMix * 0.32;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.02,
    });
    return { geometry: geo, material: mat };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return <mesh geometry={geometry} material={material} />;
}

export function World() {
  const propsData = useMemo(() => generateWorldProps(), []);

  const toInstances = (items: typeof propsData.trees, baseScale = 1): InstanceTransform[] =>
    items.map((item) => ({
      position: [item.x, item.y - 0.04, item.z],
      rotation: [0, item.rotation, 0],
      scale: item.scale * baseScale,
    }));

  const treeBuckets = useMemo(
    () =>
      TREE_URLS.map((_, variantIdx) =>
        toInstances(propsData.trees.filter((t) => t.variant === variantIdx), 1.45)
      ),
    [propsData.trees]
  );

  const rockBuckets = useMemo(
    () =>
      ROCK_URLS.map((_, variantIdx) =>
        toInstances(propsData.rocks.filter((r) => r.variant === variantIdx), 1.2)
      ),
    [propsData.rocks]
  );

  const ruinColumnBuckets = useMemo(
    () =>
      RUIN_COLUMN_URLS.map((_, variantIdx) =>
        toInstances(propsData.ruinColumns.filter((c) => c.variant === variantIdx), 1.0)
      ),
    [propsData.ruinColumns]
  );

  const bush0 = useMemo(
    () => toInstances(propsData.bushes.filter((b) => b.variant === 0), 1.15),
    [propsData.bushes]
  );
  const bush1 = useMemo(
    () => toInstances(propsData.bushes.filter((b) => b.variant === 1), 1.15),
    [propsData.bushes]
  );
  const grassInstances = useMemo(
    () => toInstances(propsData.grassTufts, 1.1),
    [propsData.grassTufts]
  );
  const flowerInstances = useMemo(
    () => toInstances(propsData.flowers, 1.1),
    [propsData.flowers]
  );
  const plantInstances = useMemo(
    () => toInstances(propsData.plants, 1.05),
    [propsData.plants]
  );
  const logInstances = useMemo(
    () => toInstances(propsData.fallenLogs.filter((l) => l.variant === 0), 1.2),
    [propsData.fallenLogs]
  );
  const stumpInstances = useMemo(
    () => toInstances(propsData.fallenLogs.filter((l) => l.variant === 1), 1.2),
    [propsData.fallenLogs]
  );

  return (
    <group>
      <IslandTerrain />
      <Ocean />
      <DistantHorizonMountains />
      <Landmarks />

      {/* Ambient fantasy pollen / light motes */}
      <Sparkles count={150} scale={[560, 28, 560]} position={[0, 12, 0]} size={2.4} speed={0.25} color="#fef9c3" opacity={0.45} />

      {/* GPU Wind-Swaying Instanced Trees */}
      {TREE_URLS.map((url, idx) => (
        <InstancedGLB
          key={url}
          url={url}
          instances={treeBuckets[idx]}
          windSway={{ amplitude: 0.025, speed: 1.1 }}
        />
      ))}

      {/* GPU Wind-Swaying Grass, Wildflowers, Ferns & Bushes */}
      <InstancedGLB
        url="/models/nature/Bush_1.glb"
        instances={bush0}
        windSway={{ amplitude: 0.045, speed: 1.4 }}
      />
      <InstancedGLB
        url="/models/nature/BushBerries_1.glb"
        instances={bush1}
        windSway={{ amplitude: 0.045, speed: 1.4 }}
      />
      <InstancedGLB
        url="/models/nature/Grass.glb"
        instances={grassInstances}
        castShadow={false}
        windSway={{ amplitude: 0.14, speed: 2.2 }}
      />
      <InstancedGLB
        url="/models/nature/Flowers.glb"
        instances={flowerInstances}
        castShadow={false}
        windSway={{ amplitude: 0.11, speed: 2.0 }}
      />
      <InstancedGLB
        url="/models/nature/Plant_1.glb"
        instances={plantInstances}
        castShadow={false}
        windSway={{ amplitude: 0.08, speed: 1.8 }}
      />
      <InstancedGLB url="/models/nature/WoodLog_Moss.glb" instances={logInstances} />
      <InstancedGLB url="/models/nature/TreeStump_Moss.glb" instances={stumpInstances} />

      {/* Instanced Rocks & Ancient Ruin Columns */}
      {ROCK_URLS.map((url, idx) => (
        <InstancedGLB key={url} url={url} instances={rockBuckets[idx]} />
      ))}
      {RUIN_COLUMN_URLS.map((url, idx) => (
        <InstancedGLB key={url} url={url} instances={ruinColumnBuckets[idx]} />
      ))}
    </group>
  );
}

TREE_URLS.forEach((url) => useGLTF.preload(url));
ROCK_URLS.forEach((url) => useGLTF.preload(url));
RUIN_COLUMN_URLS.forEach((url) => useGLTF.preload(url));
useGLTF.preload('/models/nature/Bush_1.glb');
useGLTF.preload('/models/nature/BushBerries_1.glb');
useGLTF.preload('/models/nature/Grass.glb');
useGLTF.preload('/models/nature/Flowers.glb');
useGLTF.preload('/models/nature/Plant_1.glb');
useGLTF.preload('/models/nature/WoodLog_Moss.glb');
useGLTF.preload('/models/nature/TreeStump_Moss.glb');
