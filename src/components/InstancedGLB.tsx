import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import {
  sharedAtomicOriginUniform,
  sharedAtomicShockUniform,
  sharedIgrisFurnaceUniform,
  sharedIgrisOriginUniform,
} from '../vfx/atomicEnvState';

export interface InstanceTransform {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  color?: [number, number, number];
}

export interface WindSwayConfig {
  amplitude: number;
  speed?: number;
}

/** Shared GPU wind/wave clock uniform updated once per frame in WorldAtmosphere (zero allocs). */
export const sharedWindUniform = { value: 0 };

/** Shared sun world-direction uniform for foliage backlit subsurface scattering. */
export const sharedSunDirUniform = {
  value: new THREE.Vector3(95, 62, -55).normalize(),
};

interface InstancedGLBProps {
  url: string;
  instances: InstanceTransform[];
  castShadow?: boolean;
  receiveShadow?: boolean;
  /** Shift geometry base so its bounding box min.y sits at y=0 before instancing */
  groundAtZero?: boolean;
  /** Optional reference height (meters) normalizing mesh height before applying per-instance scale */
  targetHeight?: number;
  /** Optional GPU vertex wind-sway (trees, grass, flowers, bushes) */
  windSway?: WindSwayConfig;
  /** Enable painterly anime foliage SSS, canopy AO gradient, and bark/stone micro-grain */
  stylizedNature?: boolean;
  /** World-space spatial chunk size in meters for tight per-chunk frustum/shadow culling (0 disables). */
  chunkSize?: number;
  /** Optional horizontal distance culling radius (meters from camera) for small ground clutter. */
  maxDistance?: number;
}

interface ExtractedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
  ownsClonedMaterial: boolean;
  isFoliage: boolean;
  tintWeight: number;
}

interface InstanceChunk {
  key: string;
  items: InstanceTransform[];
}

const _dummyObj = new THREE.Object3D();
const _worldM = new THREE.Matrix4();
const _offsetM = new THREE.Matrix4();
const _tmpColor = new THREE.Color();

interface PartShaderMeta {
  localUp: THREE.Vector3;
  localMinH: number;
  localSpanH: number;
  partWorldHeight: number;
  isFoliage: boolean;
  isCanopy: boolean;
  stylizedNature: boolean;
}

function enhanceInstancedMaterial(
  baseMat: THREE.Material,
  wind: WindSwayConfig,
  meta: PartShaderMeta
): THREE.Material {
  const cloned = baseMat.clone();

  if ((cloned as THREE.MeshStandardMaterial).isMeshStandardMaterial && meta.stylizedNature) {
    const std = cloned as THREE.MeshStandardMaterial;
    std.roughness = Math.max(std.roughness ?? 0.78, meta.isFoliage ? 0.82 : 0.84);
    std.envMapIntensity = meta.isFoliage ? 0.30 : 0.36;
  }

  const amp = wind.amplitude.toFixed(4);
  const spd = (wind.speed ?? 1.8).toFixed(2);
  const ux = meta.localUp.x.toFixed(4);
  const uy = meta.localUp.y.toFixed(4);
  const uz = meta.localUp.z.toFixed(4);
  const minH = meta.localMinH.toFixed(5);
  const invSpanH = (1 / Math.max(1e-5, meta.localSpanH)).toFixed(4);
  const worldH = meta.partWorldHeight.toFixed(3);
  const foliageFlag = meta.isFoliage ? 1 : 0;
  const canopyFlag = meta.isCanopy ? 1 : 0;
  const styleFlag = meta.stylizedNature ? 1 : 0;

  cloned.customProgramCacheKey = () =>
    `inst_glbpbr_v2_${amp}_${spd}_${ux}_${uy}_${uz}_${minH}_${invSpanH}_${worldH}_f${foliageFlag}_c${canopyFlag}_s${styleFlag}`;

  cloned.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = sharedWindUniform;
    shader.uniforms.uSunDir = sharedSunDirUniform;
    shader.uniforms.uAtomicOrigin = sharedAtomicOriginUniform;
    shader.uniforms.uAtomicShock = sharedAtomicShockUniform;
    shader.uniforms.uIgrisOrigin = sharedIgrisOriginUniform;
    shader.uniforms.uIgrisFurnace = sharedIgrisFurnaceUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform vec3 uSunDir;
        uniform vec3 uAtomicOrigin;
        uniform vec4 uAtomicShock;
        uniform vec3 uIgrisOrigin;
        uniform vec4 uIgrisFurnace;
        varying float vStylizedH;
        varying vec3 vStylizedWorldPos;
        varying vec3 vViewSunDir;`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        ${
          canopyFlag
            ? `objectNormal = normalize(mix(objectNormal, vec3(${ux}, ${uy}, ${uz}), 0.38));`
            : ''
        }`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hNorm = clamp((dot(transformed, vec3(${ux}, ${uy}, ${uz})) - (${minH})) * (${invSpanH}), 0.0, 1.0);
        vStylizedH = hNorm;
        vViewSunDir = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
        vec3 instWorldOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          instWorldOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        vec3 worldWindDelta = vec3(0.0);
        ${
          wind.amplitude > 0
            ? `
          float swayPhase = instWorldOrigin.x * 0.19 + instWorldOrigin.z * 0.16;
          float gust = sin(instWorldOrigin.x * 0.045 + instWorldOrigin.z * 0.032 - uWindTime * 0.85);
          ${
            foliageFlag
              ? `
            float swayBend = pow(hNorm, 1.35) * (${amp}) * (${worldH});
            float flutter = sin(uWindTime * (${( (wind.speed ?? 1.8) * 2.6 ).toFixed(2)}) + instWorldOrigin.x * 1.7 + instWorldOrigin.z * 2.1 + hNorm * 4.0) * (${(wind.amplitude * 0.28).toFixed(4)}) * (${worldH}) * hNorm;
            worldWindDelta.x = sin(uWindTime * ${spd} + swayPhase + gust * 0.8) * swayBend + flutter;
            worldWindDelta.z = cos(uWindTime * ${((wind.speed ?? 1.8) * 0.82).toFixed(2)} + swayPhase * 1.12 + gust * 0.7) * swayBend * 0.68 - flutter * 0.55;
            `
              : `
            float trunkBend = pow(hNorm, 2.0) * (${(wind.amplitude * 0.36).toFixed(4)}) * (${worldH});
            worldWindDelta.x = sin(uWindTime * ${spd} + swayPhase + gust * 0.8) * trunkBend;
            worldWindDelta.z = cos(uWindTime * ${((wind.speed ?? 1.8) * 0.82).toFixed(2)} + swayPhase * 1.12 + gust * 0.7) * trunkBend * 0.68;
            `
          }
          if (uAtomicShock.z > 0.01) {
            vec2 toOrigin = uAtomicOrigin.xz - instWorldOrigin.xz;
            float distToOrigin = length(toOrigin);
            float tPull = smoothstep(42.0, 4.0, distToOrigin) * uAtomicShock.z;
            vec2 pullDir = distToOrigin > 0.05 ? toOrigin / distToOrigin : vec2(0.0);
            float tremble = sin(uWindTime * 22.0 + instWorldOrigin.x * 3.1 + instWorldOrigin.z * 2.7) * 0.08;
            float pullAmp = hNorm * tPull * ${foliageFlag ? '0.45' : '0.18'} * (${worldH});
            worldWindDelta.xz += pullDir * pullAmp + vec2(tremble * tPull * hNorm);
          }
          if (uAtomicShock.y > 0.01 && uAtomicShock.x > 0.1) {
            vec2 fromOrigin = instWorldOrigin.xz - uAtomicOrigin.xz;
            float distFromBlast = length(fromOrigin);
            float waveMask = exp(-pow((distFromBlast - uAtomicShock.x) / 14.0, 2.0)) * uAtomicShock.y;
            vec2 blastDir = distFromBlast > 0.05 ? fromOrigin / distFromBlast : vec2(1.0, 0.0);
            float gustAmp = hNorm * waveMask * ${foliageFlag ? '1.15' : '0.42'} * min(4.0, ${worldH});
            worldWindDelta.xz += blastDir * gustAmp;
            worldWindDelta.y += hNorm * waveMask * ${foliageFlag ? '0.18' : '0.04'};
          }
          if (uIgrisFurnace.y > 0.01 && uIgrisFurnace.x > 0.1) {
            vec2 fromIgris = instWorldOrigin.xz - uIgrisOrigin.xz;
            float distI = length(fromIgris);
            float waveI = exp(-pow((distI - uIgrisFurnace.x) / 22.0, 2.0)) * uIgrisFurnace.y;
            float thermalSway = smoothstep(140.0, 12.0, distI) * uIgrisFurnace.y * 0.35;
            vec2 dirI = distI > 0.05 ? fromIgris / distI : vec2(1.0, 0.0);
            float gustI = hNorm * (waveI * 1.35 + thermalSway) * ${foliageFlag ? '1.25' : '0.45'} * min(4.0, ${worldH});
            worldWindDelta.xz += dirI * gustI;
            worldWindDelta.y += hNorm * waveI * ${foliageFlag ? '0.22' : '0.05'};
          }
        `
            : ''
        }`
      )
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_BATCHING
          mvPosition = batchingMatrix * mvPosition;
        #endif
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition.xyz += worldWindDelta;
        vStylizedWorldPos = (modelMatrix * mvPosition).xyz;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
          vec4 worldPosition = vec4( transformed, 1.0 );
          #ifdef USE_BATCHING
            worldPosition = batchingMatrix * worldPosition;
          #endif
          #ifdef USE_INSTANCING
            worldPosition = instanceMatrix * worldPosition;
          #endif
          worldPosition.xyz += worldWindDelta;
          worldPosition = modelMatrix * worldPosition;
        #endif`
      );

    if (styleFlag) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vStylizedH;
          varying vec3 vStylizedWorldPos;
          varying vec3 vViewSunDir;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          ${
            foliageFlag
              ? `
            float leafGrain = 0.94 + 0.06 * sin(vStylizedWorldPos.x * 5.2 + vStylizedWorldPos.y * 7.1) * cos(vStylizedWorldPos.z * 5.7 - vStylizedWorldPos.y * 4.3);
            float crownAO = mix(${canopyFlag ? '0.75' : '0.68'}, 1.15, smoothstep(0.02, 0.90, vStylizedH));
            diffuseColor.rgb *= leafGrain * crownAO;
            `
              : `
            float rootAO = mix(0.76, 1.0, smoothstep(0.0, 0.24, vStylizedH));
            float matGrain = 0.95 + 0.05 * sin(vStylizedWorldPos.y * 9.5 + sin(vStylizedWorldPos.x * 13.0 + vStylizedWorldPos.z * 13.0));
            diffuseColor.rgb *= rootAO * matGrain;
            `
          }`
        );

      if (foliageFlag) {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          float backLit = pow(clamp(dot(geometryViewDir, -normalize(vViewSunDir)), 0.0, 1.0), 2.8);
          float sunWrap = clamp(dot(geometryNormal, normalize(vViewSunDir)) * 0.5 + 0.5, 0.0, 1.0);
          float skyRim = pow(1.0 - clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0), 2.6);
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.54, 0.72, 0.16) * (backLit * 0.58 + sunWrap * 0.12) * vStylizedH;
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.42, 0.68, 0.92) * skyRim * 0.14 * (0.35 + 0.65 * vStylizedH);`
        );
      }
    }
  };
  cloned.needsUpdate = true;
  return cloned;
}

function InstancedChunkMesh({
  parts,
  items,
  baseOffsetY,
  baseNormScale,
  castShadow,
  receiveShadow,
  spherePadding,
  maxDistance,
}: {
  parts: ExtractedPart[];
  items: InstanceTransform[];
  baseOffsetY: number;
  baseNormScale: number;
  castShadow: boolean;
  receiveShadow: boolean;
  spherePadding: number;
  maxDistance: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const boundsRef = useRef<{ cx: number; cz: number; cullRadiusSq: number }>({
    cx: 0,
    cz: 0,
    cullRadiusSq: Infinity,
  });

  useEffect(() => {
    if (items.length === 0) return;
    _offsetM.makeTranslation(0, baseOffsetY, 0);

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < items.length; i++) {
      const p = items[i].position;
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[2] < minZ) minZ = p[2];
      if (p[2] > maxZ) maxZ = p[2];
    }
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const halfDiag = Math.hypot((maxX - minX) * 0.5, (maxZ - minZ) * 0.5);
    const maxDist = maxDistance > 0 ? maxDistance + halfDiag + spherePadding : Infinity;
    boundsRef.current.cx = cx;
    boundsRef.current.cz = cz;
    boundsRef.current.cullRadiusSq = maxDist * maxDist;

    parts.forEach((part, partIdx) => {
      const inst = meshRefs.current[partIdx];
      if (!inst) return;
      let hasAnyColor = false;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        _dummyObj.position.set(item.position[0], item.position[1], item.position[2]);
        if (item.rotation) {
          _dummyObj.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
        } else {
          _dummyObj.rotation.set(0, 0, 0);
        }
        if (typeof item.scale === 'number') {
          _dummyObj.scale.setScalar(item.scale * baseNormScale);
        } else if (item.scale) {
          _dummyObj.scale.set(
            item.scale[0] * baseNormScale,
            item.scale[1] * baseNormScale,
            item.scale[2] * baseNormScale
          );
        } else {
          _dummyObj.scale.setScalar(baseNormScale);
        }
        _dummyObj.updateMatrix();
        _worldM.multiplyMatrices(_dummyObj.matrix, _offsetM).multiply(part.localMatrix);
        inst.setMatrixAt(i, _worldM);

        if (item.color && part.tintWeight > 0) {
          hasAnyColor = true;
          const tw = part.tintWeight;
          _tmpColor.setRGB(
            1 + (item.color[0] - 1) * tw,
            1 + (item.color[1] - 1) * tw,
            1 + (item.color[2] - 1) * tw
          );
          inst.setColorAt(i, _tmpColor);
        }
      }
      inst.instanceMatrix.needsUpdate = true;
      if (hasAnyColor && inst.instanceColor) {
        inst.instanceColor.needsUpdate = true;
      }
      inst.computeBoundingSphere();
      if (inst.boundingSphere) {
        inst.boundingSphere.radius += spherePadding;
      }
    });
  }, [parts, items, baseOffsetY, baseNormScale, spherePadding, maxDistance]);

  useFrame(({ camera }) => {
    if (maxDistance <= 0 || !groupRef.current) return;
    const dx = camera.position.x - boundsRef.current.cx;
    const dz = camera.position.z - boundsRef.current.cz;
    groupRef.current.visible = dx * dx + dz * dz <= boundsRef.current.cullRadiusSq;
  });

  return (
    <group ref={groupRef}>
      {parts.map((part, idx) => (
        <instancedMesh
          key={idx}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[part.geometry, part.material, items.length]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
          frustumCulled
        />
      ))}
    </group>
  );
}

/**
 * Renders an array of world transforms for any multi-mesh GLB using spatially
 * chunked `THREE.InstancedMesh` batches with per-chunk frustum & shadow culling.
 */
export function InstancedGLB({
  url,
  instances,
  castShadow = true,
  receiveShadow = true,
  groundAtZero = true,
  targetHeight,
  windSway,
  stylizedNature = false,
  chunkSize = 220,
  maxDistance = 0,
}: InstancedGLBProps) {
  const { scene } = useGLTF(url);
  const windAmp = windSway?.amplitude ?? 0;
  const windSpeed = windSway?.speed ?? 1.8;

  const { parts, baseOffsetY, baseNormScale } = useMemo(() => {
    const result: ExtractedPart[] = [];
    scene.updateMatrixWorld(true);
    const rootInv = new THREE.Matrix4().copy(scene.matrixWorld).invert();
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    const offsetY = groundAtZero && isFinite(box.min.y) ? -box.min.y : 0;
    const normScale = targetHeight && size.y > 0.01 ? targetHeight / size.y : 1;
    const partWorldHeight = (size.y > 0.01 ? size.y : 1) * normScale;

    const invRot = new THREE.Matrix3();
    const localUp = new THREE.Vector3();
    const corner = new THREE.Vector3();

    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const localMatrix = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (mat) {
          if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
          const gBox = mesh.geometry.boundingBox;

          invRot.setFromMatrix4(localMatrix).invert();
          localUp.set(0, 1, 0).applyMatrix3(invRot).normalize();

          let minH = Infinity;
          let maxH = -Infinity;
          if (gBox) {
            for (let cx = 0; cx <= 1; cx++) {
              for (let cy = 0; cy <= 1; cy++) {
                for (let cz = 0; cz <= 1; cz++) {
                  corner.set(
                    cx ? gBox.max.x : gBox.min.x,
                    cy ? gBox.max.y : gBox.min.y,
                    cz ? gBox.max.z : gBox.min.z
                  );
                  const h = corner.dot(localUp);
                  if (h < minH) minH = h;
                  if (h > maxH) maxH = h;
                }
              }
            }
          } else {
            minH = 0;
            maxH = 1;
          }

          const isFoliage = /green|leaf|foliage|canopy|grass|plant|bush|moss|flower|cyan|yellow|berry/i.test(
            mat.name
          );
          const isCanopy = isFoliage && /green|leaf|foliage|canopy|bush/i.test(mat.name);
          const needsCustomMat = windAmp > 0 || stylizedNature;
          const finalMat = needsCustomMat
            ? enhanceInstancedMaterial(
                mat,
                { amplitude: windAmp, speed: windSpeed },
                {
                  localUp: localUp.clone(),
                  localMinH: isFinite(minH) ? minH : 0,
                  localSpanH: isFinite(maxH - minH) ? Math.max(1e-4, maxH - minH) : 1,
                  partWorldHeight,
                  isFoliage,
                  isCanopy,
                  stylizedNature,
                }
              )
            : mat;

          result.push({
            geometry: mesh.geometry,
            material: finalMat,
            localMatrix,
            ownsClonedMaterial: needsCustomMat,
            isFoliage,
            tintWeight: isFoliage ? 1.0 : stylizedNature ? 0.3 : 0.0,
          });
        }
      }
    });
    return { parts: result, baseOffsetY: offsetY, baseNormScale: normScale };
  }, [scene, groundAtZero, targetHeight, windAmp, windSpeed, stylizedNature]);

  useEffect(() => {
    return () => {
      for (const p of parts) {
        if (p.ownsClonedMaterial) {
          p.material.dispose();
        }
      }
    };
  }, [parts]);

  const chunks = useMemo<InstanceChunk[]>(() => {
    if (instances.length === 0) return [];
    if (chunkSize <= 0 || instances.length <= 1) {
      return [{ key: 'all', items: instances }];
    }
    const grouped = new Map<string, InstanceTransform[]>();
    for (let i = 0; i < instances.length; i++) {
      const item = instances[i];
      const cx = Math.floor(item.position[0] / chunkSize);
      const cz = Math.floor(item.position[2] / chunkSize);
      const key = `${cx}_${cz}`;
      let list = grouped.get(key);
      if (!list) {
        list = [];
        grouped.set(key, list);
      }
      list.push(item);
    }
    const res: InstanceChunk[] = [];
    grouped.forEach((items, key) => res.push({ key, items }));
    return res;
  }, [instances, chunkSize]);

  if (chunks.length === 0) return null;

  const spherePadding = windAmp > 0 ? 3.0 : 1.0;

  return (
    <group>
      {chunks.map((chunk) => (
        <InstancedChunkMesh
          key={`${chunk.key}_${chunk.items.length}`}
          parts={parts}
          items={chunk.items}
          baseOffsetY={baseOffsetY}
          baseNormScale={baseNormScale}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
          spherePadding={spherePadding}
          maxDistance={maxDistance}
        />
      ))}
    </group>
  );
}

interface PlacedGLBProps {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
  targetHeight?: number;
  groundAtZero?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
}

/**
 * Places a single static GLB prop/building with automatic grounding and optional height normalization.
 */
export function PlacedGLB({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  scale = 1,
  targetHeight,
  groundAtZero = true,
  castShadow = true,
  receiveShadow = true,
}: PlacedGLBProps) {
  const { scene } = useGLTF(url);

  const { cloned, normScale, offsetY } = useMemo(() => {
    const clone = scene.clone(true);
    clone.updateMatrixWorld(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = castShadow;
        obj.receiveShadow = receiveShadow;
      }
    });
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);
    const s = targetHeight && size.y > 0.01 ? (targetHeight / size.y) * scale : scale;
    const oy = groundAtZero && isFinite(box.min.y) ? -box.min.y * s : 0;
    return { cloned: clone, normScale: s, offsetY: oy };
  }, [scene, scale, targetHeight, groundAtZero, castShadow, receiveShadow]);

  return (
    <group position={position} rotation={rotation}>
      <group position={[0, offsetY, 0]} scale={normScale}>
        <primitive object={cloned} />
      </group>
    </group>
  );
}
