import { useEffect, useMemo } from 'react';
import { Sparkles, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { ISLAND_RADIUS, WATER_LEVEL } from '../types/game';
import {
  FALLEN_LOG_WORLD_SCALE,
  ROCK_WORLD_SCALE,
  TREE_WORLD_SCALE,
  getCachedBenchmarkFlora,
  getCachedWorldProps,
  getRiverCenterX,
  getTerrainHeight,
  getTerrainSurfaceAttributes,
  seededRandom,
} from '../world/terrain';
import {
  InstancedGLB,
  InstanceTransform,
  sharedSunDirUniform,
  sharedWindUniform,
} from './InstancedGLB';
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

// Global terrain plane grid & aligned Antokiba -> Westbridge River Benchmark Corridor patch
const TERRAIN_GLOBAL_SIZE = Math.ceil(ISLAND_RADIUS * 2.35); // 2256m
const TERRAIN_GLOBAL_SEGMENTS = 384;
const TERRAIN_GLOBAL_STEP = TERRAIN_GLOBAL_SIZE / TERRAIN_GLOBAL_SEGMENTS; // 5.875m
const TERRAIN_HALF = TERRAIN_GLOBAL_SIZE * 0.5; // 1128m

// Exact grid-aligned bounds enclosing x in [-220, +60], z in [-60, +200]
const BENCH_IX_MIN = 154; // -223.25m
const BENCH_IX_MAX = 203; // +64.625m
const BENCH_IZ_MIN = 181; // -64.625m
const BENCH_IZ_MAX = 227; // +205.625m
const BENCH_SUBDIV = 4; // 1.46875m vertex spacing inside benchmark corridor

const BENCH_MIN_X = -TERRAIN_HALF + BENCH_IX_MIN * TERRAIN_GLOBAL_STEP;
const BENCH_MAX_X = -TERRAIN_HALF + BENCH_IX_MAX * TERRAIN_GLOBAL_STEP;
const BENCH_MIN_Z = -TERRAIN_HALF + BENCH_IZ_MIN * TERRAIN_GLOBAL_STEP;
const BENCH_MAX_Z = -TERRAIN_HALF + BENCH_IZ_MAX * TERRAIN_GLOBAL_STEP;

function populateTerrainAttributes(
  geo: THREE.PlaneGeometry,
  segX: number,
  segZ: number,
  stepX: number,
  stepZ: number
): Float32Array {
  const pos = geo.attributes.position;
  const stride = segX + 1;
  const rows = segZ + 1;
  const heights = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    heights[i] = y;
    pos.setY(i, y);
  }

  const colors = new Float32Array(pos.count * 3);
  const splats = new Float32Array(pos.count * 4);

  for (let iz = 0; iz < rows; iz++) {
    const izPrev = Math.max(0, iz - 1);
    const izNext = Math.min(segZ, iz + 1);
    const spanZ = izPrev === izNext ? stepZ : (izNext - izPrev) * stepZ;
    for (let ix = 0; ix < stride; ix++) {
      const idx = iz * stride + ix;
      const ixPrev = Math.max(0, ix - 1);
      const ixNext = Math.min(segX, ix + 1);
      const spanX = ixPrev === ixNext ? stepX : (ixNext - ixPrev) * stepX;

      const x = pos.getX(idx);
      const z = pos.getZ(idx);
      const y = heights[idx];
      const dhdx = (heights[iz * stride + ixNext] - heights[iz * stride + ixPrev]) / (spanX || 1);
      const dhdz = (heights[izNext * stride + ix] - heights[izPrev * stride + ix]) / (spanZ || 1);
      const slope = Math.hypot(dhdx, dhdz) * (stepX > 3 ? 1.02 : 1.0);

      const { color, splat } = getTerrainSurfaceAttributes(x, z, y, slope);
      colors[idx * 3] = color[0];
      colors[idx * 3 + 1] = color[1];
      colors[idx * 3 + 2] = color[2];

      splats[idx * 4] = splat[0];
      splats[idx * 4 + 1] = splat[1];
      splats[idx * 4 + 2] = splat[2];
      splats[idx * 4 + 3] = splat[3];
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSplat', new THREE.BufferAttribute(splats, 4));
  geo.computeVertexNormals();
  return heights;
}

function IslandTerrain() {
  const [
    diffMap,
    norMap,
    roughMap,
    forestDiff,
    forestNor,
    rockDiff,
    rockNor,
    cobbleDiff,
    cobbleNor,
  ] = useTexture([
    '/textures/grass_diff.jpg',
    '/textures/grass_nor.jpg',
    '/textures/grass_rough.jpg',
    '/textures/forest_diff.jpg',
    '/textures/forest_nor.jpg',
    '/textures/rock_diff.jpg',
    '/textures/rock_nor.jpg',
    '/textures/cobble_diff.jpg',
    '/textures/cobble_nor.jpg',
  ]);

  useEffect(() => {
    const textures = [
      diffMap,
      norMap,
      roughMap,
      forestDiff,
      forestNor,
      rockDiff,
      rockNor,
      cobbleDiff,
      cobbleNor,
    ];
    textures.forEach((tex, idx) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(195, 195);
      // Diffuse maps are indices 0, 3, 5, 7; normal & roughness maps are linear
      tex.colorSpace =
        idx === 0 || idx === 3 || idx === 5 || idx === 7
          ? THREE.SRGBColorSpace
          : THREE.NoColorSpace;
      tex.needsUpdate = true;
    });
  }, [diffMap, norMap, roughMap, forestDiff, forestNor, rockDiff, rockNor, cobbleDiff, cobbleNor]);

  const { globalGeometry, benchmarkGeometry } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(
      TERRAIN_GLOBAL_SIZE,
      TERRAIN_GLOBAL_SIZE,
      TERRAIN_GLOBAL_SEGMENTS,
      TERRAIN_GLOBAL_SEGMENTS
    );
    geo.rotateX(-Math.PI / 2);
    populateTerrainAttributes(
      geo,
      TERRAIN_GLOBAL_SEGMENTS,
      TERRAIN_GLOBAL_SEGMENTS,
      TERRAIN_GLOBAL_STEP,
      TERRAIN_GLOBAL_STEP
    );

    // Index lookup helper on global plane (world coords -> exact global vertex index)
    const gPos = geo.attributes.position;
    const gNorm = geo.attributes.normal;
    const gColor = geo.attributes.color;
    const gSplat = geo.attributes.aSplat;
    const gLookup = new Map<string, number>();
    for (let i = 0; i < gPos.count; i++) {
      const gx = Math.round((gPos.getX(i) + TERRAIN_HALF) / TERRAIN_GLOBAL_STEP);
      const gz = Math.round((gPos.getZ(i) + TERRAIN_HALF) / TERRAIN_GLOBAL_STEP);
      if (
        gx >= BENCH_IX_MIN - 1 &&
        gx <= BENCH_IX_MAX + 1 &&
        gz >= BENCH_IZ_MIN - 1 &&
        gz <= BENCH_IZ_MAX + 1
      ) {
        gLookup.set(`${gx}_${gz}`, i);
      }
    }

    // Build 4x refined BenchmarkTerrainPatch covering Antokiba West Gate -> Greed Island River
    const patchW = BENCH_MAX_X - BENCH_MIN_X;
    const patchH = BENCH_MAX_Z - BENCH_MIN_Z;
    const patchSegX = (BENCH_IX_MAX - BENCH_IX_MIN) * BENCH_SUBDIV;
    const patchSegZ = (BENCH_IZ_MAX - BENCH_IZ_MIN) * BENCH_SUBDIV;
    const patchStep = TERRAIN_GLOBAL_STEP / BENCH_SUBDIV;

    const patch = new THREE.PlaneGeometry(patchW, patchH, patchSegX, patchSegZ);
    patch.rotateX(-Math.PI / 2);
    patch.translate((BENCH_MIN_X + BENCH_MAX_X) * 0.5, 0, (BENCH_MIN_Z + BENCH_MAX_Z) * 0.5);

    // Align patch UVs identically to the global terrain plane
    const pPos = patch.attributes.position;
    const pUv = patch.attributes.uv;
    for (let i = 0; i < pPos.count; i++) {
      const x = pPos.getX(i);
      const z = pPos.getZ(i);
      pUv.setXY(i, x / TERRAIN_GLOBAL_SIZE + 0.5, 0.5 - z / TERRAIN_GLOBAL_SIZE);
    }
    pUv.needsUpdate = true;

    populateTerrainAttributes(patch, patchSegX, patchSegZ, patchStep, patchStep);

    // Watertight edge seam: linearly interpolate outer boundary vertices onto adjacent global triangle edges
    const pNorm = patch.attributes.normal;
    const pColor = patch.attributes.color;
    const pSplat = patch.attributes.aSplat;

    const blendFromGlobal = (pIdx: number, gIdxA: number, gIdxB: number, t: number) => {
      pPos.setY(pIdx, THREE.MathUtils.lerp(gPos.getY(gIdxA), gPos.getY(gIdxB), t));

      const nx = THREE.MathUtils.lerp(gNorm.getX(gIdxA), gNorm.getX(gIdxB), t);
      const ny = THREE.MathUtils.lerp(gNorm.getY(gIdxA), gNorm.getY(gIdxB), t);
      const nz = THREE.MathUtils.lerp(gNorm.getZ(gIdxA), gNorm.getZ(gIdxB), t);
      const nLen = Math.hypot(nx, ny, nz) || 1;
      pNorm.setXYZ(pIdx, nx / nLen, ny / nLen, nz / nLen);

      pColor.setXYZ(
        pIdx,
        THREE.MathUtils.lerp(gColor.getX(gIdxA), gColor.getX(gIdxB), t),
        THREE.MathUtils.lerp(gColor.getY(gIdxA), gColor.getY(gIdxB), t),
        THREE.MathUtils.lerp(gColor.getZ(gIdxA), gColor.getZ(gIdxB), t)
      );
      pSplat.setXYZW(
        pIdx,
        THREE.MathUtils.lerp(gSplat.getX(gIdxA), gSplat.getX(gIdxB), t),
        THREE.MathUtils.lerp(gSplat.getY(gIdxA), gSplat.getY(gIdxB), t),
        THREE.MathUtils.lerp(gSplat.getZ(gIdxA), gSplat.getZ(gIdxB), t),
        THREE.MathUtils.lerp(gSplat.getW(gIdxA), gSplat.getW(gIdxB), t)
      );
    };

    for (let i = 0; i < pPos.count; i++) {
      const fx = (pPos.getX(i) + TERRAIN_HALF) / TERRAIN_GLOBAL_STEP;
      const fz = (pPos.getZ(i) + TERRAIN_HALF) / TERRAIN_GLOBAL_STEP;
      const onWestEast = Math.abs(fx - BENCH_IX_MIN) < 1e-4 || Math.abs(fx - BENCH_IX_MAX) < 1e-4;
      const onNorthSouth = Math.abs(fz - BENCH_IZ_MIN) < 1e-4 || Math.abs(fz - BENCH_IZ_MAX) < 1e-4;
      if (!onWestEast && !onNorthSouth) continue;

      if (onWestEast) {
        const gx = Math.round(fx);
        const gz0 = Math.floor(fz + 1e-5);
        const gz1 = Math.min(BENCH_IZ_MAX, gz0 + 1);
        const t = Math.max(0, Math.min(1, fz - gz0));
        const gA = gLookup.get(`${gx}_${gz0}`);
        const gB = gLookup.get(`${gx}_${gz1}`);
        if (gA !== undefined && gB !== undefined) blendFromGlobal(i, gA, gB, t);
      } else if (onNorthSouth) {
        const gz = Math.round(fz);
        const gx0 = Math.floor(fx + 1e-5);
        const gx1 = Math.min(BENCH_IX_MAX, gx0 + 1);
        const t = Math.max(0, Math.min(1, fx - gx0));
        const gA = gLookup.get(`${gx0}_${gz}`);
        const gB = gLookup.get(`${gx1}_${gz}`);
        if (gA !== undefined && gB !== undefined) blendFromGlobal(i, gA, gB, t);
      }
    }
    pPos.needsUpdate = true;
    pNorm.needsUpdate = true;
    pColor.needsUpdate = true;
    pSplat.needsUpdate = true;

    // Punch out the coarse interior triangles from the global terrain mesh (zero Z-fighting/overdraw)
    const oldIndex = geo.getIndex();
    if (oldIndex) {
      const keptIndices: number[] = [];
      for (let t = 0; t < oldIndex.count; t += 3) {
        const a = oldIndex.getX(t);
        const b = oldIndex.getX(t + 1);
        const c = oldIndex.getX(t + 2);
        const cx = (gPos.getX(a) + gPos.getX(b) + gPos.getX(c)) / 3;
        const cz = (gPos.getZ(a) + gPos.getZ(b) + gPos.getZ(c)) / 3;
        if (
          cx > BENCH_MIN_X &&
          cx < BENCH_MAX_X &&
          cz > BENCH_MIN_Z &&
          cz < BENCH_MAX_Z
        ) {
          continue;
        }
        keptIndices.push(a, b, c);
      }
      geo.setIndex(keptIndices);
    }

    return { globalGeometry: geo, benchmarkGeometry: patch };
  }, []);

  // Full PBR 4-biome + riverbank sand/gravel splatmap with height-sharpening & dual-octave UV rotation
  const terrainMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      map: diffMap,
      normalMap: norMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: roughMap,
      roughness: 0.9,
      metalness: 0.02,
      vertexColors: true,
    });
    mat.customProgramCacheKey = () => 'terrain_4tex_pbr_splat_v4';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uForestMap = { value: forestDiff };
      shader.uniforms.uForestNor = { value: forestNor };
      shader.uniforms.uRockMap = { value: rockDiff };
      shader.uniforms.uRockNor = { value: rockNor };
      shader.uniforms.uCobbleMap = { value: cobbleDiff };
      shader.uniforms.uCobbleNor = { value: cobbleNor };
      shader.uniforms.uWaterLevel = { value: WATER_LEVEL };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec4 aSplat;\nvarying vec4 vSplat;\nvarying vec3 vWorldPos;'
        )
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvSplat = aSplat;\nvWorldPos = position;'
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uForestMap;
          uniform sampler2D uForestNor;
          uniform sampler2D uRockMap;
          uniform sampler2D uRockNor;
          uniform sampler2D uCobbleMap;
          uniform sampler2D uCobbleNor;
          uniform float uWaterLevel;
          varying vec4 vSplat;
          varying vec3 vWorldPos;

          vec3 rotateNorXY(vec3 n, float c, float s) {
            return vec3(n.x * c + n.y * s, -n.x * s + n.y * c, n.z);
          }`
        )
        .replace(
          '#include <map_fragment>',
          `vec4 terrainSharpSw = vec4(1.0, 0.0, 0.0, 0.0);
          vec3 terrainBlendedNor = vec3(0.0, 0.0, 1.0);
          float terrainGrassRough = 0.88;
          float terrainShoreMask = 0.0;
          float terrainWetMask = 0.0;
          #ifdef USE_MAP
            const float ROT_C = 0.7838;
            const float ROT_S = 0.6210;
            // +U along +X, +V along -Z matching PlaneGeometry tangent frame
            vec2 pUv = vec2(vWorldPos.x, -vWorldPos.z);
            vec2 pUvRot = vec2(pUv.x * ROT_C - pUv.y * ROT_S, pUv.x * ROT_S + pUv.y * ROT_C);

            float tileBlend = smoothstep(
              0.22,
              0.78,
              0.5 +
                0.34 * sin(vWorldPos.x * 0.043 + vWorldPos.z * 0.037) +
                0.16 * cos(vWorldPos.x * 0.11 - vWorldPos.z * 0.095)
            );

            vec4 sw = max(vSplat, vec4(0.0));
            sw /= max(sw.x + sw.y + sw.z + sw.w, 0.001);

            vec4 grassCol = vec4(0.5);
            vec3 grassNor = vec3(0.0, 0.0, 1.0);
            if (sw.x > 0.005) {
              vec2 gUv1 = pUv * 0.08644;
              vec2 gUv2 = pUvRot * 0.048 + vec2(3.1, 7.4);
              grassCol = mix(texture2D(map, gUv1), texture2D(map, gUv2), tileBlend);
              vec3 gn1 = texture2D(normalMap, gUv1).xyz * 2.0 - 1.0;
              vec3 gn2 = rotateNorXY(texture2D(normalMap, gUv2).xyz * 2.0 - 1.0, ROT_C, ROT_S);
              grassNor = normalize(mix(gn1, gn2, tileBlend));
              terrainGrassRough = mix(
                texture2D(roughnessMap, gUv1).g,
                texture2D(roughnessMap, gUv2).g,
                tileBlend
              );
            }

            vec4 forestCol = vec4(0.45);
            vec3 forestNor = vec3(0.0, 0.0, 1.0);
            if (sw.y > 0.005) {
              vec2 fUv1 = pUv * 0.14;
              vec2 fUv2 = pUvRot * 0.068 + vec2(5.2, 1.9);
              forestCol = mix(texture2D(uForestMap, fUv1), texture2D(uForestMap, fUv2), tileBlend);
              vec3 fn1 = texture2D(uForestNor, fUv1).xyz * 2.0 - 1.0;
              vec3 fn2 = rotateNorXY(texture2D(uForestNor, fUv2).xyz * 2.0 - 1.0, ROT_C, ROT_S);
              forestNor = normalize(mix(fn1, fn2, tileBlend));
            }

            vec4 rockCol = vec4(0.5);
            vec3 rockNor = vec3(0.0, 0.0, 1.0);
            if (sw.z > 0.005) {
              vec2 rUv1 = pUv * 0.105;
              vec2 rUv2 = pUvRot * 0.052 + vec2(2.3, 8.7);
              rockCol = mix(texture2D(uRockMap, rUv1), texture2D(uRockMap, rUv2), tileBlend);
              vec3 rn1 = texture2D(uRockNor, rUv1).xyz * 2.0 - 1.0;
              vec3 rn2 = rotateNorXY(texture2D(uRockNor, rUv2).xyz * 2.0 - 1.0, ROT_C, ROT_S);
              rockNor = normalize(mix(rn1, rn2, tileBlend));
            }

            vec4 cobbleCol = vec4(0.6);
            vec3 cobbleNor = vec3(0.0, 0.0, 1.0);
            if (sw.w > 0.005) {
              vec2 cUv = pUv * 0.19;
              cobbleCol = texture2D(uCobbleMap, cUv);
              cobbleNor = texture2D(uCobbleNor, cUv).xyz * 2.0 - 1.0;
            }

            // Height-sharpened splat blending so cobbles & rocks break organically into turf
            vec4 hLum = vec4(grassCol.g, forestCol.g, rockCol.r, cobbleCol.r);
            vec4 hBias = sw + hLum * 0.28;
            float maxH = max(max(hBias.x, hBias.y), max(hBias.z, hBias.w));
            terrainSharpSw = pow(max(hBias - maxH + 0.22, 0.0), vec4(2.2));
            terrainSharpSw /= max(terrainSharpSw.x + terrainSharpSw.y + terrainSharpSw.z + terrainSharpSw.w, 0.001);

            vec4 blendedTex =
              grassCol * terrainSharpSw.x +
              forestCol * terrainSharpSw.y +
              rockCol * terrainSharpSw.z +
              cobbleCol * terrainSharpSw.w;
            terrainBlendedNor = normalize(
              grassNor * terrainSharpSw.x +
              forestNor * terrainSharpSw.y +
              rockNor * terrainSharpSw.z +
              cobbleNor * terrainSharpSw.w
            );

            // Per-pixel riverbank & coastal sand/gravel transition (y < WATER_LEVEL + 1.1)
            float shoreNoise =
              sin(vWorldPos.x * 0.41 + vWorldPos.z * 0.37) * 0.16 +
              cos(vWorldPos.x * 0.93 - vWorldPos.z * 0.89) * 0.09;
            terrainShoreMask =
              (1.0 - smoothstep(uWaterLevel + 0.12, uWaterLevel + 1.1, vWorldPos.y + shoreNoise)) *
              (1.0 - terrainSharpSw.w * 0.85);
            terrainWetMask =
              (1.0 - smoothstep(uWaterLevel - 0.18, uWaterLevel + 0.34, vWorldPos.y + shoreNoise * 0.5)) *
              terrainShoreMask;

            if (terrainShoreMask > 0.005) {
              vec2 sUv1 = pUv * 0.28;
              vec2 sUv2 = pUvRot * 0.17 + vec2(4.4, 2.8);
              vec4 gravelSample = mix(texture2D(uRockMap, sUv1), texture2D(uRockMap, sUv2), tileBlend);
              vec3 sn1 = texture2D(uRockNor, sUv1).xyz * 2.0 - 1.0;
              vec3 sn2 = rotateNorXY(texture2D(uRockNor, sUv2).xyz * 2.0 - 1.0, ROT_C, ROT_S);
              vec3 sandNor = normalize(mix(sn1, sn2, tileBlend)) * vec3(0.65, 0.65, 1.0);
              vec3 sandBase = vec3(0.84) + (gravelSample.rgb - vec3(0.45)) * 0.36;
              blendedTex.rgb = mix(blendedTex.rgb, sandBase, terrainShoreMask);
              terrainBlendedNor = normalize(mix(terrainBlendedNor, sandNor, terrainShoreMask));
            }

            diffuseColor *= blendedTex;
            diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.0));
          #endif`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float macroA = sin(vWorldPos.x * 0.028) * cos(vWorldPos.z * 0.031);
          float macroB = sin(vWorldPos.x * 0.075 - vWorldPos.z * 0.068);
          float macroVar = 1.0 + macroA * 0.08 + macroB * 0.045;
          diffuseColor.rgb *= macroVar;
          diffuseColor.rgb *= mix(1.0, 0.64, terrainWetMask);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `float baseRough =
            terrainGrassRough * roughness * terrainSharpSw.x +
            0.92 * terrainSharpSw.y +
            0.82 * terrainSharpSw.z +
            0.72 * terrainSharpSw.w;
          baseRough = mix(baseRough, 0.84, terrainShoreMask * (1.0 - terrainWetMask));
          float roughnessFactor = mix(baseRough, 0.26, terrainWetMask);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#ifdef USE_NORMALMAP_TANGENTSPACE
            vec3 mapN = terrainBlendedNor;
            mapN.xy *= normalScale;
            normal = normalize( tbn * mapN );
          #endif`
        );
    };
    return mat;
  }, [diffMap, norMap, roughMap, forestDiff, forestNor, rockDiff, rockNor, cobbleDiff, cobbleNor]);

  useEffect(() => {
    return () => {
      globalGeometry.dispose();
      benchmarkGeometry.dispose();
      terrainMaterial.dispose();
    };
  }, [globalGeometry, benchmarkGeometry, terrainMaterial]);

  return (
    <group>
      <mesh geometry={globalGeometry} material={terrainMaterial} receiveShadow />
      <mesh geometry={benchmarkGeometry} material={terrainMaterial} receiveShadow />
    </group>
  );
}

function createWaterDepthTexture(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  size: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;

  for (let py = 0; py < size; py++) {
    const wz = minZ + ((py + 0.5) / size) * spanZ;
    const riverX = getRiverCenterX(wz);
    const riverSlopeX = (getRiverCenterX(wz + 1.0) - getRiverCenterX(wz - 1.0)) * 0.5;
    const inRiverSpan = wz > -680 && wz < 880;
    const flowByte = Math.max(0, Math.min(255, Math.round(((riverSlopeX / 0.8) * 0.5 + 0.5) * 255)));

    for (let px = 0; px < size; px++) {
      const wx = minX + ((px + 0.5) / size) * spanX;
      const h = getTerrainHeight(wx, wz);
      const signedDepth = WATER_LEVEL - h;
      const depthNorm = Math.max(0, Math.min(1, (signedDepth + 2.0) / 8.0));

      const rDist = inRiverSpan ? Math.abs(wx - riverX) : 9999;
      const riverMask = inRiverSpan
        ? Math.max(0, Math.min(1, 1 - (rDist - 12) / 26))
        : 0;

      const idx = (py * size + px) * 4;
      data[idx] = Math.round(depthNorm * 255);
      data[idx + 1] = Math.round(riverMask * 255);
      data[idx + 2] = flowByte;
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function Ocean() {
  const { innerGeo, outerGeo, depthTex, benchDepthTex, waterMaterial } = useMemo(() => {
    const inner = new THREE.PlaneGeometry(TERRAIN_GLOBAL_SIZE, TERRAIN_GLOBAL_SIZE, 224, 224);
    inner.rotateX(-Math.PI / 2);

    const outer = new THREE.PlaneGeometry(6768, 6768, 48, 48); // step = 141m -> 8 * 141 = 1128m exact align with innerGeo
    outer.rotateX(-Math.PI / 2);
    const oPos = outer.attributes.position;
    const oIdx = outer.getIndex();
    if (oIdx) {
      const kept: number[] = [];
      for (let t = 0; t < oIdx.count; t += 3) {
        const a = oIdx.getX(t);
        const b = oIdx.getX(t + 1);
        const c = oIdx.getX(t + 2);
        const cx = (oPos.getX(a) + oPos.getX(b) + oPos.getX(c)) / 3;
        const cz = (oPos.getZ(a) + oPos.getZ(b) + oPos.getZ(c)) / 3;
        if (Math.abs(cx) < TERRAIN_HALF && Math.abs(cz) < TERRAIN_HALF) continue;
        kept.push(a, b, c);
      }
      outer.setIndex(kept);
    }

    const globalDepth = createWaterDepthTexture(
      -TERRAIN_HALF,
      TERRAIN_HALF,
      -TERRAIN_HALF,
      TERRAIN_HALF,
      512
    );
    const benchDepth = createWaterDepthTexture(
      BENCH_MIN_X,
      BENCH_MAX_X,
      BENCH_MIN_Z,
      BENCH_MAX_Z,
      256
    );

    const mat = new THREE.MeshStandardMaterial({
      color: '#1b9ac8',
      roughness: 0.1,
      metalness: 0.04,
      envMapIntensity: 1.15,
      transparent: true,
      opacity: 0.94,
    });

    mat.customProgramCacheKey = () => 'anime_depth_water_v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaveTime = sharedWindUniform;
      shader.uniforms.uSunDir = sharedSunDirUniform;
      shader.uniforms.uDepthTex = { value: globalDepth };
      shader.uniforms.uBenchDepthTex = { value: benchDepth };
      shader.uniforms.uGlobalHalf = { value: TERRAIN_HALF };
      shader.uniforms.uBenchBounds = {
        value: new THREE.Vector4(BENCH_MIN_X, BENCH_MAX_X, BENCH_MIN_Z, BENCH_MAX_Z),
      };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWaveTime;
          uniform vec3 uSunDir;
          uniform sampler2D uDepthTex;
          uniform float uGlobalHalf;
          varying vec3 vWaterWorldPos;
          varying vec3 vViewSunDir;
          varying vec3 vViewAxisX;
          varying vec3 vViewAxisZ;`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec2 wMapUv = clamp((position.xz + uGlobalHalf) / (2.0 * uGlobalHalf), 0.0, 1.0);
          float wRiverMask = texture2D(uDepthTex, wMapUv).g;
          float waveAmp = mix(1.0, 0.25, wRiverMask);
          float dhdx = cos(position.x * 0.035 + uWaveTime * 1.15) * 0.035 * 0.18 * waveAmp;
          float dhdz = -sin(position.z * 0.042 + uWaveTime * 0.92) * 0.042 * 0.15 * waveAmp;
          objectNormal = normalize(vec3(-dhdx, 1.0, -dhdz));`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float wH = (sin(transformed.x * 0.035 + uWaveTime * 1.15) * 0.18
                    + cos(transformed.z * 0.042 + uWaveTime * 0.92) * 0.15) * waveAmp;
          transformed.y += wH;
          vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vViewSunDir = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          vViewAxisX = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
          vViewAxisZ = (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWaveTime;
          uniform sampler2D uDepthTex;
          uniform sampler2D uBenchDepthTex;
          uniform float uGlobalHalf;
          uniform vec4 uBenchBounds;
          varying vec3 vWaterWorldPos;
          varying vec3 vViewSunDir;
          varying vec3 vViewAxisX;
          varying vec3 vViewAxisZ;`
        )
        .replace(
          '#include <map_fragment>',
          `vec2 gUv = clamp((vWaterWorldPos.xz + uGlobalHalf) / (2.0 * uGlobalHalf), 0.0, 1.0);
          vec4 dSample = texture2D(uDepthTex, gUv);
          vec2 bUv = (vWaterWorldPos.xz - vec2(uBenchBounds.x, uBenchBounds.z)) /
                     vec2(uBenchBounds.y - uBenchBounds.x, uBenchBounds.w - uBenchBounds.z);
          if (bUv.x > 0.0 && bUv.x < 1.0 && bUv.y > 0.0 && bUv.y < 1.0) {
            float bBlend = smoothstep(0.0, 0.05, min(min(bUv.x, 1.0 - bUv.x), min(bUv.y, 1.0 - bUv.y)));
            dSample = mix(dSample, texture2D(uBenchDepthTex, bUv), bBlend);
          }

          float waterDepth = mix(-2.0, 6.0, dSample.r);
          if (waterDepth < -0.22) discard;

          float edgeFeather = smoothstep(-0.08, 0.08, waterDepth);
          float posDepth = max(0.0, waterDepth);
          float depthAlpha = mix(0.32, 0.96, smoothstep(0.0, 2.2, posDepth));

          vec3 shallowCol = vec3(0.24, 0.78, 0.76);
          vec3 midCol = vec3(0.07, 0.52, 0.78);
          vec3 deepCol = vec3(0.03, 0.25, 0.46);
          vec3 baseWater = mix(shallowCol, midCol, smoothstep(0.0, 1.15, posDepth));
          baseWater = mix(baseWater, deepCol, smoothstep(1.1, 4.2, posDepth));

          // Animated coastline & riverbank shoreline foam
          float foamNoise =
            sin(vWaterWorldPos.x * 0.85 + uWaveTime * 1.3) *
            cos(vWaterWorldPos.z * 0.92 - uWaveTime * 1.05) * 0.5 + 0.5;
          float foamWaves = sin(posDepth * 26.0 - uWaveTime * 2.8 + foamNoise * 3.8);
          float shoreBand = (1.0 - smoothstep(0.03, 0.45, posDepth)) * smoothstep(-0.04, 0.04, waterDepth);
          float contactRim = 1.0 - smoothstep(0.0, 0.14, posDepth);
          float waterFoam = clamp(
            contactRim * (0.55 + 0.45 * foamNoise) +
            shoreBand * smoothstep(0.28, 0.86, foamWaves) * (0.45 + 0.55 * foamNoise),
            0.0,
            1.0
          );

          diffuseColor.rgb = mix(baseWater, vec3(0.92, 0.98, 1.0), waterFoam * 0.92);
          diffuseColor.a = max(edgeFeather * depthAlpha, waterFoam * 0.9 * edgeFeather);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `float roughnessFactor = mix(0.08, 0.76, waterFoam);`
        )
        .replace(
          '#include <normal_fragment_maps>',
          `vec2 rUv = vWaterWorldPos.xz;
          float riverMask = dSample.g;
          float flowSlopeX = mix(-0.8, 0.8, dSample.b);
          vec2 flowDir = normalize(vec2(flowSlopeX, 1.0));
          vec2 riverFlowUv = rUv - flowDir * (uWaveTime * 2.1);

          // Multi-directional ripples (ocean swells + downstream river current)
          float nxA = cos(rUv.x * 0.62 + rUv.y * 0.48 + uWaveTime * 1.45) * 0.08
                    + cos(rUv.x * 1.35 - rUv.y * 1.1 + uWaveTime * 2.2) * 0.045;
          float nzA = sin(rUv.y * 0.58 - rUv.x * 0.41 + uWaveTime * 1.25) * 0.08
                    + sin(rUv.y * 1.28 + rUv.x * 1.15 - uWaveTime * 2.0) * 0.045;

          float nxR = cos(riverFlowUv.x * 1.4 + riverFlowUv.y * 0.65) * 0.075
                    + sin(riverFlowUv.x * 2.6 - riverFlowUv.y * 1.9) * 0.04;
          float nzR = sin(riverFlowUv.y * 1.15 + riverFlowUv.x * 0.85) * 0.075
                    + cos(riverFlowUv.y * 2.4 + riverFlowUv.x * 1.5) * 0.04;

          float nx = mix(nxA, nxR, riverMask) * (1.0 - waterFoam * 0.7);
          float nz = mix(nzA, nzR, riverMask) * (1.0 - waterFoam * 0.7);
          normal = normalize(normal + vViewAxisX * nx + vViewAxisZ * nz);`
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          float fresnel = pow(1.0 - clamp(dot(normal, geometryViewDir), 0.0, 1.0), 4.0);
          reflectedLight.indirectSpecular += vec3(0.45, 0.76, 0.98) * fresnel * (1.0 - waterFoam) * 0.36;
          vec3 halfSun = normalize(normalize(vViewSunDir) + geometryViewDir);
          float sunSpec = pow(clamp(dot(normal, halfSun), 0.0, 1.0), 190.0);
          reflectedLight.directSpecular += vec3(1.0, 0.94, 0.80) * sunSpec * (1.0 - waterFoam) * 0.55;`
        );
    };

    return {
      innerGeo: inner,
      outerGeo: outer,
      depthTex: globalDepth,
      benchDepthTex: benchDepth,
      waterMaterial: mat,
    };
  }, []);

  useEffect(() => {
    return () => {
      innerGeo.dispose();
      outerGeo.dispose();
      depthTex.dispose();
      benchDepthTex.dispose();
      waterMaterial.dispose();
    };
  }, [innerGeo, outerGeo, depthTex, benchDepthTex, waterMaterial]);

  return (
    <group position={[0, WATER_LEVEL, 0]}>
      <mesh geometry={innerGeo} material={waterMaterial} receiveShadow />
      <mesh geometry={outerGeo} material={waterMaterial} />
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

function makeFoliageTint(x: number, z: number, warmShift = 0.06): [number, number, number] {
  const h = Math.sin(x * 0.173 + z * 0.241) * 43758.5453;
  const f1 = h - Math.floor(h);
  const h2 = Math.cos(x * 0.317 - z * 0.193) * 19341.123;
  const f2 = h2 - Math.floor(h2);
  const l = 0.88 + f1 * 0.24;
  return [
    l * (1 + (f2 - 0.5) * warmShift * 2.2),
    l * (1 + (f1 - 0.45) * warmShift * 1.4),
    l * (1 - (f2 - 0.5) * warmShift * 1.8),
  ];
}

export function World() {
  const propsData = useMemo(() => getCachedWorldProps(), []);
  const benchFlora = useMemo(() => getCachedBenchmarkFlora(), []);
  void seededRandom;

  const toInstances = (
    items: typeof propsData.trees,
    baseScale = 1,
    tintWarmth = 0
  ): InstanceTransform[] =>
    items.map((item) => ({
      position: [item.x, item.y - 0.04, item.z],
      rotation: [0, item.rotation, 0],
      scale: item.scale * baseScale,
      color: tintWarmth > 0 ? makeFoliageTint(item.x, item.z, tintWarmth) : undefined,
    }));

  const treeBuckets = useMemo(
    () =>
      TREE_URLS.map((_, variantIdx) =>
        toInstances(propsData.trees.filter((t) => t.variant === variantIdx), TREE_WORLD_SCALE, 0.075)
      ),
    [propsData.trees]
  );

  const rockBuckets = useMemo(
    () =>
      ROCK_URLS.map((_, variantIdx) =>
        toInstances(propsData.rocks.filter((r) => r.variant === variantIdx), ROCK_WORLD_SCALE, 0.04)
      ),
    [propsData.rocks]
  );

  const ruinColumnBuckets = useMemo(
    () =>
      RUIN_COLUMN_URLS.map((_, variantIdx) =>
        toInstances(propsData.ruinColumns.filter((c) => c.variant === variantIdx), 1.0, 0.03)
      ),
    [propsData.ruinColumns]
  );

  const bush0 = useMemo(
    () => toInstances(propsData.bushes.filter((b) => b.variant === 0), 1.15, 0.08),
    [propsData.bushes]
  );
  const bush1 = useMemo(
    () => toInstances(propsData.bushes.filter((b) => b.variant === 1), 1.15, 0.07),
    [propsData.bushes]
  );
  const grassInstances = useMemo(
    () => toInstances(propsData.grassTufts, 1.1, 0.085),
    [propsData.grassTufts]
  );
  const flowerInstances = useMemo(
    () => toInstances(propsData.flowers, 1.1, 0.05),
    [propsData.flowers]
  );
  const plantInstances = useMemo(
    () => toInstances(propsData.plants, 1.05, 0.075),
    [propsData.plants]
  );
  const benchGrassInstances = useMemo(
    () => toInstances(benchFlora.grassTufts, 1.08, 0.095),
    [benchFlora.grassTufts]
  );
  const benchFlowerInstances = useMemo(
    () => toInstances(benchFlora.flowers, 1.05, 0.05),
    [benchFlora.flowers]
  );
  const benchPlantInstances = useMemo(
    () => toInstances(benchFlora.plants, 1.05, 0.08),
    [benchFlora.plants]
  );
  const logInstances = useMemo(
    () => toInstances(propsData.fallenLogs.filter((l) => l.variant === 0), FALLEN_LOG_WORLD_SCALE, 0.04),
    [propsData.fallenLogs]
  );
  const stumpInstances = useMemo(
    () => toInstances(propsData.fallenLogs.filter((l) => l.variant === 1), FALLEN_LOG_WORLD_SCALE, 0.04),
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

      {/* GPU Wind-Swaying Instanced Trees (stylized SSS + coherent wind + chunked culling) */}
      {TREE_URLS.map((url, idx) => (
        <InstancedGLB
          key={url}
          url={url}
          instances={treeBuckets[idx]}
          chunkSize={220}
          stylizedNature
          windSway={{ amplitude: 0.032, speed: 1.15 }}
        />
      ))}

      {/* GPU Wind-Swaying Grass, Wildflowers, Ferns & Bushes */}
      <InstancedGLB
        url="/models/nature/Bush_1.glb"
        instances={bush0}
        chunkSize={200}
        castShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.055, speed: 1.45 }}
      />
      <InstancedGLB
        url="/models/nature/BushBerries_1.glb"
        instances={bush1}
        chunkSize={200}
        castShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.055, speed: 1.45 }}
      />
      <InstancedGLB
        url="/models/nature/Grass.glb"
        instances={grassInstances}
        chunkSize={140}
        maxDistance={240}
        castShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.16, speed: 2.25 }}
      />
      <InstancedGLB
        url="/models/nature/Flowers.glb"
        instances={flowerInstances}
        chunkSize={140}
        maxDistance={240}
        castShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.12, speed: 2.0 }}
      />
      <InstancedGLB
        url="/models/nature/Plant_1.glb"
        instances={plantInstances}
        chunkSize={140}
        maxDistance={240}
        castShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.09, speed: 1.85 }}
      />

      {/* High-Density Benchmark Meadow & Riverbank Flora (Antokiba -> Westbridge Corridor) */}
      <InstancedGLB
        url="/models/nature/Grass.glb"
        instances={benchGrassInstances}
        chunkSize={75}
        maxDistance={115}
        castShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.17, speed: 2.3 }}
      />
      <InstancedGLB
        url="/models/nature/Flowers.glb"
        instances={benchFlowerInstances}
        chunkSize={75}
        maxDistance={120}
        castShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.12, speed: 2.05 }}
      />
      <InstancedGLB
        url="/models/nature/Plant_1.glb"
        instances={benchPlantInstances}
        chunkSize={75}
        maxDistance={120}
        castShadow={false}
        stylizedNature
        windSway={{ amplitude: 0.09, speed: 1.9 }}
      />

      <InstancedGLB url="/models/nature/WoodLog_Moss.glb" instances={logInstances} chunkSize={200} castShadow={false} stylizedNature />
      <InstancedGLB url="/models/nature/TreeStump_Moss.glb" instances={stumpInstances} chunkSize={200} castShadow={false} stylizedNature />

      {/* Instanced Rocks & Ancient Ruin Columns */}
      {ROCK_URLS.map((url, idx) => (
        <InstancedGLB key={url} url={url} instances={rockBuckets[idx]} chunkSize={220} stylizedNature />
      ))}
      {RUIN_COLUMN_URLS.map((url, idx) => (
        <InstancedGLB key={url} url={url} instances={ruinColumnBuckets[idx]} chunkSize={220} stylizedNature />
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
