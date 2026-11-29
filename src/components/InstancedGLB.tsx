import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

export interface InstanceTransform {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
}

export interface WindSwayConfig {
  amplitude: number;
  speed?: number;
}

/** Shared GPU wind/wave clock uniform updated once per frame in WorldAtmosphere (zero allocs). */
export const sharedWindUniform = { value: 0 };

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
}

interface ExtractedPart {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  localMatrix: THREE.Matrix4;
  ownsClonedMaterial: boolean;
}

function applyWindSwayToMaterial(
  baseMat: THREE.Material,
  wind: WindSwayConfig
): THREE.Material {
  const cloned = baseMat.clone();
  const amp = wind.amplitude.toFixed(4);
  const spd = (wind.speed ?? 1.8).toFixed(2);
  const spdZ = ((wind.speed ?? 1.8) * 0.85).toFixed(2);
  const ampZ = (wind.amplitude * 0.65).toFixed(4);

  cloned.customProgramCacheKey = () => `wind_sway_${amp}_${spd}`;
  cloned.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = sharedWindUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uWindTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float swayPhase = instanceMatrix[3][0] * 0.27 + instanceMatrix[3][2] * 0.23;
        #else
          float swayPhase = 0.0;
        #endif
        float heightFactor = max(0.0, transformed.y);
        transformed.x += sin(uWindTime * ${spd} + swayPhase) * ${amp} * heightFactor;
        transformed.z += cos(uWindTime * ${spdZ} + swayPhase * 1.15) * ${ampZ} * heightFactor;`
      );
  };
  cloned.needsUpdate = true;
  return cloned;
}

/**
 * Renders an array of world transforms for any multi-mesh GLB using
 * `THREE.InstancedMesh` (one instanced draw call per sub-mesh).
 */
export function InstancedGLB({
  url,
  instances,
  castShadow = true,
  receiveShadow = true,
  groundAtZero = true,
  targetHeight,
  windSway,
}: InstancedGLBProps) {
  const { scene } = useGLTF(url);
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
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

    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const localMatrix = new THREE.Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld);
        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        if (mat) {
          const finalMat =
            windAmp > 0
              ? applyWindSwayToMaterial(mat, { amplitude: windAmp, speed: windSpeed })
              : mat;
          result.push({
            geometry: mesh.geometry,
            material: finalMat,
            localMatrix,
            ownsClonedMaterial: windAmp > 0,
          });
        }
      }
    });
    return { parts: result, baseOffsetY: offsetY, baseNormScale: normScale };
  }, [scene, groundAtZero, targetHeight, windAmp, windSpeed]);

  useEffect(() => {
    return () => {
      for (const p of parts) {
        if (p.ownsClonedMaterial) {
          p.material.dispose();
        }
      }
    };
  }, [parts]);

  useEffect(() => {
    if (instances.length === 0) return;
    const dummy = new THREE.Object3D();
    const worldM = new THREE.Matrix4();
    const offsetM = new THREE.Matrix4().makeTranslation(0, baseOffsetY, 0);

    parts.forEach((part, partIdx) => {
      const inst = meshRefs.current[partIdx];
      if (!inst) return;
      for (let i = 0; i < instances.length; i++) {
        const item = instances[i];
        dummy.position.set(item.position[0], item.position[1], item.position[2]);
        if (item.rotation) {
          dummy.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
        } else {
          dummy.rotation.set(0, 0, 0);
        }
        if (typeof item.scale === 'number') {
          dummy.scale.setScalar(item.scale * baseNormScale);
        } else if (item.scale) {
          dummy.scale.set(
            item.scale[0] * baseNormScale,
            item.scale[1] * baseNormScale,
            item.scale[2] * baseNormScale
          );
        } else {
          dummy.scale.setScalar(baseNormScale);
        }
        dummy.updateMatrix();
        worldM.multiplyMatrices(dummy.matrix, offsetM).multiply(part.localMatrix);
        inst.setMatrixAt(i, worldM);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
    });
  }, [parts, instances, baseOffsetY, baseNormScale]);

  if (instances.length === 0) return null;

  return (
    <group>
      {parts.map((part, idx) => (
        <instancedMesh
          key={idx}
          ref={(el) => {
            meshRefs.current[idx] = el;
          }}
          args={[part.geometry, part.material, instances.length]}
          castShadow={castShadow}
          receiveShadow={receiveShadow}
          frustumCulled={false}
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
