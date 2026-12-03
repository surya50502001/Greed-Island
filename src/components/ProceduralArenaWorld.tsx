import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  ARENA_RADIUS,
  ArenaPropTransform,
  SANCTUARY_PLAZA_RADIUS,
  getArenaGroundHeight,
  getArenaSurfaceColor,
  getArenaTerrainNormal,
  getCachedArenaLayout,
} from '../world/proceduralArena';
import { sharedWindUniform } from './InstancedGLB';
import {
  sharedAtomicOriginUniform,
  sharedAtomicShockUniform,
  sharedIgrisCraterGeomUniform,
  sharedIgrisCraterStateUniform,
  sharedIgrisFurnaceUniform,
  sharedIgrisOriginUniform,
} from '../vfx/atomicEnvState';
import { getTerrainDamageRevision } from '../world/terrainDamage';
import { createCrispMagicSealTexture } from '../vfx/proceduralVfxTextures';

interface ProceduralArenaWorldProps {
  reducedEffects?: boolean;
}

const TERRAIN_SPAN = ARENA_RADIUS * 2.85;
const TERRAIN_SEGMENTS = 144;
const FIREFLY_COUNT = 72;

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();

function createMergedGeometry(parts: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }>): THREE.BufferGeometry {
  const valid = parts.map((p) => {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    if (p.matrix) g.applyMatrix4(p.matrix);
    p.geo.dispose();
    return g;
  });

  let totalVerts = 0;
  for (const g of valid) {
    totalVerts += g.attributes.position.count;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of valid) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    for (let i = 0; i < pAttr.count; i++) {
      const idx = (offset + i) * 3;
      pos[idx] = pAttr.getX(i);
      pos[idx + 1] = pAttr.getY(i);
      pos[idx + 2] = pAttr.getZ(i);
      norm[idx] = nAttr.getX(i);
      norm[idx + 1] = nAttr.getY(i);
      norm[idx + 2] = nAttr.getZ(i);
    }
    offset += pAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return merged;
}

function displaceFacetedRockGeometry(baseRadius: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(baseRadius, 1).toNonIndexed();
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const warp =
      0.78 +
      0.24 * Math.sin(vx * 3.1 + seed) * Math.cos(vz * 2.7 - seed * 0.6) +
      0.14 * Math.cos(vy * 3.8 + seed * 1.4);
    pos.setXYZ(i, vx * warp * 1.15, vy * warp * 0.78 + baseRadius * 0.36, vz * warp * 1.05);
  }
  geo.computeVertexNormals();
  return geo;
}

function injectFoliageSwayAndAtomicShock(
  mat: THREE.MeshStandardMaterial,
  windAmp: number,
  maxH: number
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = sharedWindUniform;
    shader.uniforms.uAtomicOrigin = sharedAtomicOriginUniform;
    shader.uniforms.uAtomicShock = sharedAtomicShockUniform;
    shader.uniforms.uIgrisOrigin = sharedIgrisOriginUniform;
    shader.uniforms.uIgrisFurnace = sharedIgrisFurnaceUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform vec3 uAtomicOrigin;
        uniform vec4 uAtomicShock;
        uniform vec3 uIgrisOrigin;
        uniform vec4 uIgrisFurnace;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hFrac = clamp(position.y / ${maxH.toFixed(2)}, 0.0, 1.0);
        vec3 instWorld = vec3(0.0);
        #ifdef USE_INSTANCING
          instWorld = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float phase = instWorld.x * 0.27 + instWorld.z * 0.31;
        transformed.x += sin(uWindTime * 2.1 + phase + hFrac * 1.4) * ${windAmp.toFixed(3)} * hFrac;
        transformed.z += cos(uWindTime * 1.7 + phase * 1.1) * ${(windAmp * 0.7).toFixed(3)} * hFrac;
        if (uAtomicShock.x >= 0.0 && uAtomicShock.y > 0.005) {
          vec2 dA = instWorld.xz - uAtomicOrigin.xz;
          float dLen = length(dA);
          float band = exp(-pow((dLen - uAtomicShock.x) / 10.0, 2.0));
          vec2 dir = dLen > 0.1 ? dA / dLen : vec2(1.0, 0.0);
          transformed.xz += dir * band * uAtomicShock.y * 1.8 * hFrac;
          transformed.y -= band * uAtomicShock.y * 0.45 * hFrac;
        }
        if (uIgrisFurnace.x >= 0.0 && uIgrisFurnace.y > 0.005) {
          vec2 dI = instWorld.xz - uIgrisOrigin.xz;
          float dLenI = length(dI);
          float bandI = exp(-pow((dLenI - uIgrisFurnace.x) / 18.0, 2.0));
          vec2 dirI = dLenI > 0.1 ? dI / dLenI : vec2(1.0, 0.0);
          transformed.xz += dirI * bandI * uIgrisFurnace.y * 2.2 * hFrac;
          transformed.y -= bandI * uIgrisFurnace.y * 0.55 * hFrac;
        }`
      );
  };
}

function populateInstances(
  mesh: THREE.InstancedMesh | null,
  items: ArenaPropTransform[],
  extraScaleY = 1
): void {
  if (!mesh) return;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    _dummy.position.set(it.x, it.y, it.z);
    _dummy.rotation.set(0, it.rotation, 0);
    _dummy.scale.set(it.scale, it.scale * extraScaleY, it.scale);
    _dummy.updateMatrix();
    mesh.setMatrixAt(i, _dummy.matrix);
    _tmpColor.setRGB(it.tint[0], it.tint[1], it.tint[2]);
    mesh.setColorAt(i, _tmpColor);
  }
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

export function ProceduralArenaWorld({ reducedEffects = false }: ProceduralArenaWorldProps) {
  const layout = useMemo(() => getCachedArenaLayout(), []);

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyRef = useRef<THREE.InstancedMesh>(null);
  const pineTrunkRef = useRef<THREE.InstancedMesh>(null);
  const pineCrownRef = useRef<THREE.InstancedMesh>(null);
  const outerPineTrunkRef = useRef<THREE.InstancedMesh>(null);
  const outerPineCrownRef = useRef<THREE.InstancedMesh>(null);
  const bushRef = useRef<THREE.InstancedMesh>(null);
  const fernRef = useRef<THREE.InstancedMesh>(null);
  const logRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const pillarRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const flowerRef = useRef<THREE.InstancedMesh>(null);
  const fireflyRef = useRef<THREE.InstancedMesh>(null);
  const crystalRefs = useRef<Array<THREE.Group | null>>([]);
  const isleRefs = useRef<Array<THREE.Group | null>>([]);
  const arenaDmgRevRef = useRef(-1);

  const fireflySeeds = useMemo(() => {
    const seeds: Array<{ angle: number; radius: number; yBase: number; speed: number; phase: number; size: number }> = [];
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const h1 = Math.sin(i * 12.9898 + 1.3) * 43758.5453;
      const r1 = h1 - Math.floor(h1);
      const h2 = Math.sin(i * 78.233 + 2.9) * 29431.712;
      const r2 = h2 - Math.floor(h2);
      const h3 = Math.sin(i * 41.17 + 0.7) * 19381.41;
      const r3 = h3 - Math.floor(h3);
      seeds.push({
        angle: r1 * Math.PI * 2,
        radius: 13.5 + r2 * 36.0,
        yBase: 0.9 + r3 * 3.8,
        speed: 0.35 + (i % 5) * 0.11,
        phase: i * 1.17,
        size: 0.055 + (i % 3) * 0.022,
      });
    }
    return seeds;
  }, []);

  const {
    terrainGeo,
    terrainMat,
    plazaSealTex,
    plazaSealGeo,
    plazaSealMat,
    trunkGeo,
    trunkMat,
    canopyGeo,
    canopyMat,
    pineTrunkGeo,
    pineCrownGeo,
    pineCrownMat,
    bushGeo,
    bushMat,
    fernGeo,
    fernMat,
    logGeo,
    logMat,
    rockGeo,
    rockMat,
    pillarGeo,
    pillarMat,
    lintelGeo,
    stoneTrimMat,
    grassGeo,
    grassMat,
    flowerGeo,
    flowerMat,
    fireflyGeo,
    fireflyMat,
    crystalGeo,
    isleBodyGeo,
    isleCapGeo,
  } = useMemo(() => {
    // 1. Sculpted stylized meadow + central sanctuary ground mesh
    const tGeo = new THREE.PlaneGeometry(TERRAIN_SPAN, TERRAIN_SPAN, TERRAIN_SEGMENTS, TERRAIN_SEGMENTS);
    tGeo.rotateX(-Math.PI / 2);
    const pos = tGeo.attributes.position;
    const cols = new Float32Array(pos.count * 3);
    const tmpN = { x: 0, y: 1, z: 0 };

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getArenaGroundHeight(x, z);
      pos.setY(i, y);
      getArenaTerrainNormal(x, z, tmpN);
      const slope = 1 - tmpN.y;
      const { color } = getArenaSurfaceColor(x, z, slope);
      cols[i * 3] = color[0];
      cols[i * 3 + 1] = color[1];
      cols[i * 3 + 2] = color[2];
    }
    tGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    tGeo.computeVertexNormals();

    const tMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true,
    });
    tMat.onBeforeCompile = (shader) => {
      shader.uniforms.uAtomicOrigin = sharedAtomicOriginUniform;
      shader.uniforms.uAtomicShock = sharedAtomicShockUniform;
      shader.uniforms.uIgrisOrigin = sharedIgrisOriginUniform;
      shader.uniforms.uIgrisFurnace = sharedIgrisFurnaceUniform;
      shader.uniforms.uIgrisCraterGeom = sharedIgrisCraterGeomUniform;
      shader.uniforms.uIgrisCraterState = sharedIgrisCraterStateUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorldPos;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWorldPos;
          uniform vec3 uAtomicOrigin;
          uniform vec4 uAtomicShock;
          uniform vec3 uIgrisOrigin;
          uniform vec4 uIgrisFurnace;
          uniform vec4 uIgrisCraterGeom[4];
          uniform vec4 uIgrisCraterState[4];`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float dRing = length(vWorldPos.xz - uAtomicOrigin.xz);
          if (uAtomicShock.w > 0.01) {
            float domFade = smoothstep(58.0, 12.0, dRing) * uAtomicShock.w;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.42, 0.34, 0.68), domFade * 0.65);
          }
          if (uAtomicShock.x >= 0.0 && uAtomicShock.y > 0.005) {
            float waveBand = exp(-pow((dRing - uAtomicShock.x) / 3.8, 2.0)) * uAtomicShock.y;
            diffuseColor.rgb += vec3(0.55, 0.32, 1.1) * waveBand * 1.3;
          }
          for (int ci = 0; ci < 4; ci++) {
            vec4 cg = uIgrisCraterGeom[ci];
            if (cg.z > 0.1) {
              vec4 cs = uIgrisCraterState[ci];
              float dC = length(vWorldPos.xz - cg.xy);
              if (dC < cg.w) {
                float scorchM = (1.0 - smoothstep(cg.z * 0.9, cg.w, dC)) * cs.x;
                diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.04, 0.03, 0.032), clamp(scorchM * 0.92, 0.0, 0.95));
                float coreM = (1.0 - smoothstep(0.0, cg.z * 0.65, dC)) * cs.y;
                diffuseColor.rgb += vec3(1.55, 0.36, 0.06) * coreM * 0.85;
              }
            }
          }
          if (uIgrisFurnace.y > 0.005) {
            float dIgris = length(vWorldPos.xz - uIgrisOrigin.xz);
            if (uIgrisFurnace.x >= 0.0) {
              float waveI = exp(-pow((dIgris - uIgrisFurnace.x) / 14.0, 2.0)) * uIgrisFurnace.y;
              diffuseColor.rgb += vec3(1.15, 0.38, 0.10) * waveI * 0.85;
            }
            float epI = smoothstep(75.0, 8.0, dIgris) * uIgrisFurnace.y;
            diffuseColor.rgb += vec3(0.52, 0.14, 0.04) * epI * 0.38;
          }`
        );
    };

    // 2. Central sanctuary carved floor seal
    const sTex = createCrispMagicSealTexture(1024);
    const sGeo = new THREE.PlaneGeometry(SANCTUARY_PLAZA_RADIUS * 1.75, SANCTUARY_PLAZA_RADIUS * 1.75);
    const sMat = new THREE.MeshBasicMaterial({
      map: sTex,
      color: '#93c5fd',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // 3. Sculpted Broad-Leaf Forest Tree Trunk + Layered Umbrella Canopy
    const trk = createMergedGeometry([
      // Root flare base
      {
        geo: new THREE.CylinderGeometry(0.28, 0.48, 0.75, 7),
        matrix: new THREE.Matrix4().makeTranslation(0, 0.36, 0),
      },
      // Tapered main trunk
      {
        geo: new THREE.CylinderGeometry(0.16, 0.29, 3.15, 7),
        matrix: new THREE.Matrix4().makeTranslation(0, 1.95, 0),
      },
      // Left upper bough
      {
        geo: new THREE.CylinderGeometry(0.08, 0.14, 1.35, 6),
        matrix: new THREE.Matrix4().makeTranslation(0.42, 3.05, 0.08).multiply(new THREE.Matrix4().makeRotationZ(-0.62)),
      },
      // Right upper bough
      {
        geo: new THREE.CylinderGeometry(0.07, 0.12, 1.2, 6),
        matrix: new THREE.Matrix4().makeTranslation(-0.36, 2.9, -0.14).multiply(new THREE.Matrix4().makeRotationZ(0.58)),
      },
    ]);
    const trkMat = new THREE.MeshStandardMaterial({
      color: '#463226',
      roughness: 0.94,
      flatShading: true,
    });

    const cnp = createMergedGeometry([
      {
        geo: new THREE.IcosahedronGeometry(1.75, 1),
        matrix: new THREE.Matrix4().makeTranslation(0, 4.15, 0).scale(new THREE.Vector3(1.15, 0.78, 1.15)),
      },
      {
        geo: new THREE.IcosahedronGeometry(1.22, 1),
        matrix: new THREE.Matrix4().makeTranslation(0.95, 3.65, 0.52).scale(new THREE.Vector3(1.08, 0.82, 1.05)),
      },
      {
        geo: new THREE.IcosahedronGeometry(1.18, 1),
        matrix: new THREE.Matrix4().makeTranslation(-0.92, 3.72, -0.45).scale(new THREE.Vector3(1.06, 0.82, 1.06)),
      },
      {
        geo: new THREE.IcosahedronGeometry(1.05, 1),
        matrix: new THREE.Matrix4().makeTranslation(-0.18, 3.68, 0.88).scale(new THREE.Vector3(1.05, 0.8, 1.0)),
      },
      {
        geo: new THREE.IcosahedronGeometry(1.1, 1),
        matrix: new THREE.Matrix4().makeTranslation(0.08, 4.95, -0.1).scale(new THREE.Vector3(1.05, 0.84, 1.05)),
      },
    ]);
    const cnpMat = new THREE.MeshStandardMaterial({
      color: '#225c3c',
      roughness: 0.86,
      flatShading: true,
    });
    injectFoliageSwayAndAtomicShock(cnpMat, 0.16, 5.8);

    // 4. Towering Conifer / Pine Trunk & 4-Tier Overlapping Crown
    const pTrk = createMergedGeometry([
      {
        geo: new THREE.CylinderGeometry(0.24, 0.42, 0.7, 7),
        matrix: new THREE.Matrix4().makeTranslation(0, 0.34, 0),
      },
      {
        geo: new THREE.CylinderGeometry(0.11, 0.24, 3.85, 7),
        matrix: new THREE.Matrix4().makeTranslation(0, 2.25, 0),
      },
    ]);

    const pCrn = createMergedGeometry([
      {
        geo: new THREE.ConeGeometry(1.75, 2.15, 7),
        matrix: new THREE.Matrix4().makeTranslation(0, 2.75, 0),
      },
      {
        geo: new THREE.ConeGeometry(1.44, 2.0, 7),
        matrix: new THREE.Matrix4().makeTranslation(0, 3.85, 0).multiply(new THREE.Matrix4().makeRotationY(0.32)),
      },
      {
        geo: new THREE.ConeGeometry(1.12, 1.85, 7),
        matrix: new THREE.Matrix4().makeTranslation(0, 4.9, 0).multiply(new THREE.Matrix4().makeRotationY(0.64)),
      },
      {
        geo: new THREE.ConeGeometry(0.76, 1.65, 7),
        matrix: new THREE.Matrix4().makeTranslation(0, 5.9, 0).multiply(new THREE.Matrix4().makeRotationY(0.95)),
      },
    ]);
    const pCrnMat = new THREE.MeshStandardMaterial({
      color: '#174d3b',
      roughness: 0.87,
      flatShading: true,
    });
    injectFoliageSwayAndAtomicShock(pCrnMat, 0.13, 6.7);

    // 5. Forest Undergrowth: Bushes, Radial Ferns, Mossy Fallen Logs, Faceted Boulders & Ruin Columns
    const bGeo = createMergedGeometry([
      {
        geo: new THREE.IcosahedronGeometry(0.72, 1),
        matrix: new THREE.Matrix4().makeTranslation(0, 0.48, 0).scale(new THREE.Vector3(1.22, 0.8, 1.12)),
      },
      {
        geo: new THREE.IcosahedronGeometry(0.48, 1),
        matrix: new THREE.Matrix4().makeTranslation(0.46, 0.36, 0.26),
      },
      {
        geo: new THREE.IcosahedronGeometry(0.44, 1),
        matrix: new THREE.Matrix4().makeTranslation(-0.42, 0.34, -0.22),
      },
    ]);
    const bMat = new THREE.MeshStandardMaterial({
      color: '#286e44',
      roughness: 0.86,
      flatShading: true,
    });
    injectFoliageSwayAndAtomicShock(bMat, 0.08, 1.2);

    const fernParts: Array<{ geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = [];
    for (let f = 0; f < 6; f++) {
      const ang = (f / 6) * Math.PI * 2 + (f % 2) * 0.18;
      const tilt = 0.72 + (f % 2) * 0.16;
      const frondM = new THREE.Matrix4()
        .makeRotationY(ang)
        .multiply(new THREE.Matrix4().makeRotationX(tilt))
        .multiply(new THREE.Matrix4().makeTranslation(0, 0.42, 0))
        .multiply(new THREE.Matrix4().makeScale(1.6, 1.0, 0.32));
      fernParts.push({
        geo: new THREE.ConeGeometry(0.14, 0.86, 4),
        matrix: frondM,
      });
    }
    const fGeo = createMergedGeometry(fernParts);
    const fMat = new THREE.MeshStandardMaterial({
      color: '#2d7a47',
      roughness: 0.84,
      flatShading: true,
    });
    injectFoliageSwayAndAtomicShock(fMat, 0.11, 0.9);

    const lgGeo = createMergedGeometry([
      {
        geo: new THREE.CylinderGeometry(0.24, 0.30, 2.5, 7),
        matrix: new THREE.Matrix4().makeRotationZ(Math.PI / 2),
      },
      {
        geo: new THREE.CylinderGeometry(0.08, 0.13, 0.65, 6),
        matrix: new THREE.Matrix4().makeTranslation(0.45, 0.26, 0.14).multiply(new THREE.Matrix4().makeRotationZ(-0.52)),
      },
    ]);
    const lgMat = new THREE.MeshStandardMaterial({
      color: '#4a3527',
      roughness: 0.94,
      flatShading: true,
    });

    const rGeo = displaceFacetedRockGeometry(0.95, 1.7);
    const rMat = new THREE.MeshStandardMaterial({
      color: '#52606d',
      roughness: 0.92,
      metalness: 0.06,
      flatShading: true,
    });

    const pilGeo = createMergedGeometry([
      {
        geo: new THREE.BoxGeometry(1.05, 0.45, 1.05),
        matrix: new THREE.Matrix4().makeTranslation(0, 0.22, 0),
      },
      {
        geo: new THREE.CylinderGeometry(0.36, 0.42, 3.6, 8),
        matrix: new THREE.Matrix4().makeTranslation(0, 2.2, 0),
      },
      {
        geo: new THREE.BoxGeometry(0.96, 0.36, 0.96),
        matrix: new THREE.Matrix4().makeTranslation(0, 4.15, 0),
      },
    ]);
    const pilMat = new THREE.MeshStandardMaterial({
      color: '#94a3b8',
      roughness: 0.78,
      metalness: 0.12,
      flatShading: true,
    });

    const lntGeo = new THREE.BoxGeometry(1, 0.56, 0.92);
    const stTrimMat = new THREE.MeshStandardMaterial({
      color: '#64748b',
      roughness: 0.78,
      metalness: 0.15,
      flatShading: true,
    });

    // 6. Stylized Grass Blade Tuft & Wildflowers
    const gGeo = createMergedGeometry([
      {
        geo: new THREE.ConeGeometry(0.08, 0.62, 4),
        matrix: new THREE.Matrix4().makeTranslation(-0.1, 0.31, 0).multiply(new THREE.Matrix4().makeRotationZ(0.14)),
      },
      {
        geo: new THREE.ConeGeometry(0.09, 0.78, 4),
        matrix: new THREE.Matrix4().makeTranslation(0.02, 0.39, 0.06),
      },
      {
        geo: new THREE.ConeGeometry(0.075, 0.56, 4),
        matrix: new THREE.Matrix4().makeTranslation(0.12, 0.28, -0.05).multiply(new THREE.Matrix4().makeRotationZ(-0.16)),
      },
    ]);
    const gMat = new THREE.MeshStandardMaterial({
      color: '#32824b',
      roughness: 0.86,
      flatShading: true,
    });
    injectFoliageSwayAndAtomicShock(gMat, 0.16, 0.8);

    const flGeo = createMergedGeometry([
      {
        geo: new THREE.CylinderGeometry(0.02, 0.03, 0.36, 5),
        matrix: new THREE.Matrix4().makeTranslation(0, 0.18, 0),
      },
      {
        geo: new THREE.OctahedronGeometry(0.12, 0),
        matrix: new THREE.Matrix4().makeTranslation(0, 0.4, 0),
      },
    ]);
    const flMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.65,
      emissive: '#38bdf8',
      emissiveIntensity: 0.25,
      flatShading: true,
    });
    injectFoliageSwayAndAtomicShock(flMat, 0.14, 0.5);

    const ffGeo = new THREE.OctahedronGeometry(1, 0);
    const ffMat = new THREE.MeshBasicMaterial({
      color: '#bef264',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const cryGeo = new THREE.OctahedronGeometry(0.55, 0);
    const iBody = new THREE.ConeGeometry(1, 1.45, 7);
    iBody.rotateX(Math.PI);
    const iCap = new THREE.CylinderGeometry(1.04, 1.0, 0.42, 7);

    return {
      terrainGeo: tGeo,
      terrainMat: tMat,
      plazaSealTex: sTex,
      plazaSealGeo: sGeo,
      plazaSealMat: sMat,
      trunkGeo: trk,
      trunkMat: trkMat,
      canopyGeo: cnp,
      canopyMat: cnpMat,
      pineTrunkGeo: pTrk,
      pineCrownGeo: pCrn,
      pineCrownMat: pCrnMat,
      bushGeo: bGeo,
      bushMat: bMat,
      fernGeo: fGeo,
      fernMat: fMat,
      logGeo: lgGeo,
      logMat: lgMat,
      rockGeo: rGeo,
      rockMat: rMat,
      pillarGeo: pilGeo,
      pillarMat: pilMat,
      lintelGeo: lntGeo,
      stoneTrimMat: stTrimMat,
      grassGeo: gGeo,
      grassMat: gMat,
      flowerGeo: flGeo,
      flowerMat: flMat,
      fireflyGeo: ffGeo,
      fireflyMat: ffMat,
      crystalGeo: cryGeo,
      isleBodyGeo: iBody,
      isleCapGeo: iCap,
    };
  }, []);

  useEffect(() => {
    populateInstances(trunkRef.current, layout.trees);
    populateInstances(canopyRef.current, layout.trees);
    populateInstances(pineTrunkRef.current, layout.pines);
    populateInstances(pineCrownRef.current, layout.pines);
    populateInstances(outerPineTrunkRef.current, layout.outerPines);
    populateInstances(outerPineCrownRef.current, layout.outerPines);
    populateInstances(bushRef.current, layout.bushes);
    populateInstances(fernRef.current, layout.ferns);
    populateInstances(logRef.current, layout.fallenLogs);
    populateInstances(rockRef.current, layout.rocks);
    const allPillars = [...layout.ruinPillars, ...layout.gatePillars];
    populateInstances(pillarRef.current, allPillars);
    populateInstances(grassRef.current, layout.grassTufts);
    populateInstances(flowerRef.current, layout.flowers);
  }, [layout]);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      terrainMat.dispose();
      plazaSealTex.dispose();
      plazaSealGeo.dispose();
      plazaSealMat.dispose();
      trunkGeo.dispose();
      trunkMat.dispose();
      canopyGeo.dispose();
      canopyMat.dispose();
      pineTrunkGeo.dispose();
      pineCrownGeo.dispose();
      pineCrownMat.dispose();
      bushGeo.dispose();
      bushMat.dispose();
      fernGeo.dispose();
      fernMat.dispose();
      logGeo.dispose();
      logMat.dispose();
      rockGeo.dispose();
      rockMat.dispose();
      pillarGeo.dispose();
      pillarMat.dispose();
      lintelGeo.dispose();
      stoneTrimMat.dispose();
      grassGeo.dispose();
      grassMat.dispose();
      flowerGeo.dispose();
      flowerMat.dispose();
      fireflyGeo.dispose();
      fireflyMat.dispose();
      crystalGeo.dispose();
      isleBodyGeo.dispose();
      isleCapGeo.dispose();
    };
  }, [
    terrainGeo,
    terrainMat,
    plazaSealTex,
    plazaSealGeo,
    plazaSealMat,
    trunkGeo,
    trunkMat,
    canopyGeo,
    canopyMat,
    pineTrunkGeo,
    pineCrownGeo,
    pineCrownMat,
    bushGeo,
    bushMat,
    fernGeo,
    fernMat,
    logGeo,
    logMat,
    rockGeo,
    rockMat,
    pillarGeo,
    pillarMat,
    lintelGeo,
    stoneTrimMat,
    grassGeo,
    grassMat,
    flowerGeo,
    flowerMat,
    fireflyGeo,
    fireflyMat,
    crystalGeo,
    isleBodyGeo,
    isleCapGeo,
  ]);

  useFrame(({ clock }) => {
    const curDmgRev = getTerrainDamageRevision();
    if (curDmgRev !== arenaDmgRevRef.current) {
      arenaDmgRevRef.current = curDmgRev;
      const pos = terrainGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, getArenaGroundHeight(pos.getX(i), pos.getZ(i)));
      }
      pos.needsUpdate = true;
      terrainGeo.computeVertexNormals();
    }
    const t = clock.getElapsedTime();
    for (let i = 0; i < layout.crystals.length; i++) {
      const grp = crystalRefs.current[i];
      const cfg = layout.crystals[i];
      if (!grp) continue;
      grp.position.y = cfg.y + Math.sin(t * 1.9 + cfg.phaseOffset) * 0.24;
      grp.rotation.y = t * 0.85 + cfg.phaseOffset;
    }
    for (let i = 0; i < layout.floatingIsles.length; i++) {
      const grp = isleRefs.current[i];
      const cfg = layout.floatingIsles[i];
      if (!grp) continue;
      grp.position.y = cfg.y + Math.sin(t * cfg.bobSpeed + cfg.bobOffset) * 0.85;
    }
    const ffMesh = fireflyRef.current;
    if (ffMesh && !reducedEffects) {
      for (let i = 0; i < fireflySeeds.length; i++) {
        const s = fireflySeeds[i];
        const a = s.angle + Math.sin(t * s.speed * 0.4 + s.phase) * 0.14;
        const fx = Math.cos(a) * s.radius + Math.cos(t * s.speed + s.phase) * 0.65;
        const fz = Math.sin(a) * s.radius + Math.sin(t * s.speed * 0.85 + s.phase) * 0.65;
        const fy = getArenaGroundHeight(fx, fz) + s.yBase + Math.sin(t * 1.6 + s.phase) * 0.42;
        const pulse = s.size * (0.7 + 0.35 * Math.sin(t * 2.4 + s.phase * 1.7));
        _dummy.position.set(fx, fy, fz);
        _dummy.rotation.set(0, t + s.phase, 0);
        _dummy.scale.setScalar(pulse);
        _dummy.updateMatrix();
        ffMesh.setMatrixAt(i, _dummy.matrix);
      }
      ffMesh.count = fireflySeeds.length;
      ffMesh.instanceMatrix.needsUpdate = true;
    }
  });

  const pillarCount = layout.ruinPillars.length + layout.gatePillars.length;

  return (
    <group>
      {/* Pure Procedural Terrain */}
      <mesh geometry={terrainGeo} material={terrainMat} receiveShadow />

      {/* Central Sanctuary Rune Inlay */}
      <mesh
        geometry={plazaSealGeo}
        material={plazaSealMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.03, 0]}
      />

      {/* Sanctuary Outer Stone Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <ringGeometry args={[SANCTUARY_PLAZA_RADIUS - 0.35, SANCTUARY_PLAZA_RADIUS + 0.15, 64]} />
        <meshBasicMaterial color="#67e8f9" transparent opacity={0.48} />
      </mesh>

      {/* Deep Thick Procedural Forest: Broad-Leaf Trees, Towering Pines, Backdrop Ridge Pines, Ferns, Logs & Boulders */}
      <instancedMesh
        ref={trunkRef}
        args={[trunkGeo, trunkMat, Math.max(1, layout.trees.length)]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={canopyRef}
        args={[canopyGeo, canopyMat, Math.max(1, layout.trees.length)]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={pineTrunkRef}
        args={[pineTrunkGeo, trunkMat, Math.max(1, layout.pines.length)]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={pineCrownRef}
        args={[pineCrownGeo, pineCrownMat, Math.max(1, layout.pines.length)]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={outerPineTrunkRef}
        args={[pineTrunkGeo, trunkMat, Math.max(1, layout.outerPines.length)]}
      />
      <instancedMesh
        ref={outerPineCrownRef}
        args={[pineCrownGeo, pineCrownMat, Math.max(1, layout.outerPines.length)]}
      />
      <instancedMesh
        ref={bushRef}
        args={[bushGeo, bushMat, Math.max(1, layout.bushes.length)]}
        receiveShadow
      />
      <instancedMesh
        ref={fernRef}
        args={[fernGeo, fernMat, Math.max(1, layout.ferns.length)]}
        receiveShadow
      />
      <instancedMesh
        ref={logRef}
        args={[logGeo, logMat, Math.max(1, layout.fallenLogs.length)]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={rockRef}
        args={[rockGeo, rockMat, Math.max(1, layout.rocks.length)]}
        castShadow
        receiveShadow
      />
      <instancedMesh
        ref={pillarRef}
        args={[pillarGeo, pillarMat, Math.max(1, pillarCount)]}
        castShadow
        receiveShadow
      />

      {/* Grass, Wildflowers & Forest Fireflies */}
      {!reducedEffects && (
        <>
          <instancedMesh
            ref={grassRef}
            args={[grassGeo, grassMat, Math.max(1, layout.grassTufts.length)]}
            receiveShadow
          />
          <instancedMesh
            ref={flowerRef}
            args={[flowerGeo, flowerMat, Math.max(1, layout.flowers.length)]}
          />
          <instancedMesh
            ref={fireflyRef}
            args={[fireflyGeo, fireflyMat, FIREFLY_COUNT]}
          />
        </>
      )}

      {/* 4 Cardinal Torii / Shrine Gate Lintels */}
      {layout.gateLintels.map((gl, idx) => (
        <mesh
          key={`gate-lintel-${idx}`}
          geometry={lintelGeo}
          material={stoneTrimMat}
          position={[gl.x, gl.y, gl.z]}
          rotation={[0, gl.rotation, 0]}
          scale={[gl.width, 1, 1]}
          castShadow
          receiveShadow
        />
      ))}

      {/* Glowing Stone Sanctuary Lanterns */}
      {layout.lanterns.map((ln, idx) => (
        <group
          key={`lantern-${idx}`}
          position={[ln.x, ln.y, ln.z]}
          rotation={[0, ln.rotation, 0]}
        >
          <mesh material={stoneTrimMat} position={[0, 0.9, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.16, 0.24, 1.8, 6]} />
          </mesh>
          <mesh position={[0, 1.98, 0]}>
            <octahedronGeometry args={[0.24, 0]} />
            <meshStandardMaterial
              color={ln.color}
              emissive={ln.color}
              emissiveIntensity={2.0}
              roughness={0.2}
            />
          </mesh>
          {!reducedEffects && (
            <pointLight position={[0, 2.1, 0]} color={ln.color} intensity={3.2} distance={14} decay={2} />
          )}
        </group>
      ))}

      {/* Hovering Mana Crystals */}
      {layout.crystals.map((cr, idx) => (
        <group
          key={`crystal-${idx}`}
          ref={(el) => {
            crystalRefs.current[idx] = el;
          }}
          position={[cr.x, cr.y, cr.z]}
          scale={[cr.scale, cr.scale * 1.65, cr.scale]}
        >
          <mesh geometry={crystalGeo} castShadow>
            <meshStandardMaterial
              color={cr.color}
              emissive={cr.color}
              emissiveIntensity={1.65}
              roughness={0.18}
              metalness={0.25}
              flatShading
            />
          </mesh>
        </group>
      ))}

      {/* Distant Stylized Floating Horizon Monoliths */}
      {layout.floatingIsles.map((isle, idx) => (
        <group
          key={`isle-${idx}`}
          ref={(el) => {
            isleRefs.current[idx] = el;
          }}
          position={[isle.x, isle.y, isle.z]}
          rotation={[0, isle.rotation, 0]}
        >
          <mesh
            geometry={isleBodyGeo}
            material={rockMat}
            scale={[isle.radius, isle.height, isle.radius]}
          />
          <mesh
            geometry={isleCapGeo}
            material={bushMat}
            position={[0, isle.height * 0.72, 0]}
            scale={[isle.radius, 1, isle.radius]}
          />
          {isle.hasCrystal && (
            <mesh
              geometry={crystalGeo}
              position={[0, isle.height * 0.95 + 1.4, 0]}
              scale={[1.1, 2.3, 1.1]}
            >
              <meshStandardMaterial
                color="#38bdf8"
                emissive="#38bdf8"
                emissiveIntensity={1.5}
                flatShading
              />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

