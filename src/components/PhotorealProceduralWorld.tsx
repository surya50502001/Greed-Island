/**
 * PhotorealProceduralWorld.tsx
 *
 * 100% Runtime Procedural PBR 1,000 km Open-World Continent:
 *  - 3-Ring camera-centered streaming LOD terrain clipmap (260m near / 1.56km mid / 11km horizon)
 *    with world-space triplanar stratified cliff rock, sunlit emerald/olive meadow grass,
 *    sandy riverbanks, alpine granite mountain peaks, micro-detail PBR normals, and Rayleigh blue haze.
 *  - Streaming winding sunlit valley river with procedural PBR reflective ripple water shader.
 *  - Sculpted monumental stratified natural Stone Arches & distant Floating Sky-Cliff Monoliths.
 *  - 11,000+ streaming multi-species photoreal forest trees (sculpted flared bark trunks +
 *    multi-frond botanical alpha-cutout leaf-cluster PBR crowns + endless valley canopy sea).
 *  - Streaming foreground wind-swept grass blades, crisp white wildflower clusters, and meadow shrubs.
 *
 * Zero raw Box/Sphere/Cylinder/Cone/Torus primitives, zero external images,
 * zero per-frame heap allocations, complete GPU disposal on unmount.
 */

import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  DISTANT_STONE_ARCHES,
  FLOATING_MONOLITHS,
  FloatingMonolithSpec,
  MonumentalStoneArchSpec,
  PHOTOREAL_WATER_LEVEL,
  STONE_CELL_SALT,
  TREE_CELL_SALT,
  fbm2D,
  getPhotorealGroundHeight,
  getPhotorealTerrainNormal,
  getValleyRiverCenterX,
  getValleyRiverHalfWidth,
  hash2D,
  sampleCellStone,
  sampleCellTree,
  samplePhotorealBiome,
} from '../world/photorealWorld';
import {
  STONE_NEAR_CELL_SIZE,
  TREE_NEAR_CELL_SIZE,
  getPropDamageRevision,
  tickDestructibleProps,
} from '../world/destructibleProps';
import {
  createAlpinePineCrownGeometry,
  createAlpinePineTrunkGeometry,
  createAncientElderCrownGeometry,
  createAncientElderTrunkGeometry,
  createAngularCragGeometry,
  createColossalMonolithGeometry,
  createColossalRedwoodCrownGeometry,
  createColossalRedwoodTrunkGeometry,
  createFlatSlabGeometry,
  createMossyBoulderGeometry,
  createOakCrownGeometry,
  createOakTrunkGeometry,
  createSplinteredStumpGeometry,
} from '../world/nprNatureGeometry';
import {
  getTerrainDamageRevision,
  sampleTerrainBlastFlora,
} from '../world/terrainDamage';
import { createProceduralPbrTexturePack } from '../world/proceduralPbrTextures';
import { sharedSunDirUniform, sharedWindUniform } from './InstancedGLB';
import {
  sharedAtomicOriginUniform,
  sharedAtomicShockUniform,
  sharedIgrisCataclysmUniform,
  sharedIgrisCraterGeomUniform,
  sharedIgrisCraterStateUniform,
  sharedIgrisFurnaceUniform,
  sharedIgrisOriginUniform,
} from '../vfx/atomicEnvState';

interface PhotorealProceduralWorldProps {
  playerPosRef: MutableRefObject<THREE.Vector3>;
  reducedEffects?: boolean;
}

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _tmpNorm = { x: 0, y: 1, z: 0 };
const _yawQuat = new THREE.Quaternion();
const _leanQuat = new THREE.Quaternion();
const _leanAxis = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);

// Streaming LOD terrain ring specs (balanced vertex density for crisp craters with ~2.3x faster clipmap updates!)
const RING0_SIZE = 260;
const RING0_SEGS = 128;
const RING0_SNAP = 14;

const RING1_SIZE = 1480;
const RING1_SEGS = 112;
const RING1_SNAP = 64;

const RING2_SIZE = 11200;
const RING2_SEGS = 72;
const RING2_SNAP = 240;

const MAX_NEAR_OAK = 720;
const MAX_NEAR_ELDER = 520;
const MAX_NEAR_PINE = 700;
const MAX_NEAR_REDWOOD = 340;
const MAX_STUMPS = 256;
const MAX_STONES_MOSSY = 360;
const MAX_STONES_CRAG = 280;
const MAX_STONES_SLAB = 260;
const MAX_STONES_MONOLITH = 180;
const MAX_FAR_CANOPY = 5400;
const MAX_GRASS_TUFTS = 3000;
const MAX_WILDFLOWERS = 620;
const MAX_SHRUBS = 220;

// ── Custom Sculpted Procedural Geometries (Zero Raw Primitives) ────────────────────────────

function createClipmapGridGeometry(size: number, segs: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  // Pre-allocate river proximity attribute so terrain shader knows exact sandy/wet riverbanks
  const count = geo.attributes.position.count;
  geo.setAttribute('aRiverMask', new THREE.BufferAttribute(new Float32Array(count), 1));
  geo.setAttribute('aMeadowMask', new THREE.BufferAttribute(new Float32Array(count), 1));
  return geo;
}

function updateClipmapGrid(
  geo: THREE.BufferGeometry,
  centerX: number,
  centerZ: number,
  size: number,
  segs: number,
  innerHoleHalf: number,
  innerDropY: number
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const riverAttr = geo.attributes.aRiverMask as THREE.BufferAttribute;
  const meadowAttr = geo.attributes.aMeadowMask as THREE.BufferAttribute;
  const half = size * 0.5;
  const step = size / segs;
  const stride = segs + 1;

  for (let iz = 0; iz <= segs; iz++) {
    const lz = -half + iz * step;
    const wz = centerZ + lz;
    for (let ix = 0; ix <= segs; ix++) {
      const lx = -half + ix * step;
      const wx = centerX + lx;
      const idx = iz * stride + ix;

      const sample = samplePhotorealBiome(wx, wz);
      let y = sample.height;

      // Tuck outer LOD ring cleanly underneath the overlapping higher-res inner ring (zero cracks & zero Z-fighting)
      if (innerHoleHalf > 0) {
        const edgeDist = Math.max(Math.abs(lx), Math.abs(lz));
        if (edgeDist < innerHoleHalf) {
          y -= innerDropY;
        }
      }

      pos.setXYZ(idx, lx, y, lz);

      const bankNorm = Math.max(
        0,
        Math.min(1, 1 - (sample.riverDist - sample.riverWidth * 0.65) / 16.0)
      );
      riverAttr.setX(idx, bankNorm);
      meadowAttr.setX(idx, sample.meadowMask);
    }
  }

  pos.needsUpdate = true;
  riverAttr.needsUpdate = true;
  meadowAttr.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

/**
 * Custom sculpted parametric monumental natural Stone Arch BufferGeometry.
 * Features wide flared bedrock piers, organic stratified sandstone cross-section, and sweeping catenary span.
 */
function createStratifiedArchGeometry(spec: MonumentalStoneArchSpec): THREE.BufferGeometry {
  const segU = 68;
  const segV = 26;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const halfSpan = spec.span * 0.5;
  const leftBaseY = getPhotorealGroundHeight(
    spec.centerX - Math.cos(spec.yaw) * halfSpan,
    spec.centerZ - Math.sin(spec.yaw) * halfSpan
  );
  const rightBaseY = getPhotorealGroundHeight(
    spec.centerX + Math.cos(spec.yaw) * halfSpan,
    spec.centerZ + Math.sin(spec.yaw) * halfSpan
  );
  const baseFloor = Math.min(leftBaseY, rightBaseY) - 18;

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU; // 0 = left pier deep underground, 0.5 = arch apex, 1 = right pier deep underground
    const s = u * 2 - 1; // -1..1
    const archCurve = Math.max(0, 1 - s * s);
    const xC = s * halfSpan;
    const yC = baseFloor + Math.pow(archCurve, 0.78) * (spec.height + 18);
    // Natural geological curve & slight sweep
    const zC = Math.sin(u * Math.PI) * 9.5 + Math.sin(u * Math.PI * 3) * 2.4;

    // Tangent along arch curve
    const ds = 0.01;
    const sNext = Math.min(1, s + ds);
    const sPrev = Math.max(-1, s - ds);
    const tx = (sNext - sPrev) * halfSpan;
    const ty =
      (Math.pow(Math.max(0, 1 - sNext * sNext), 0.78) -
        Math.pow(Math.max(0, 1 - sPrev * sPrev), 0.78)) *
      (spec.height + 18);
    const tLen = Math.hypot(tx, ty) || 1;
    // Normal in XY plane perpendicular to arch spine
    const nx = -ty / tLen;
    const ny = tx / tLen;

    // Thicker weathered bedrock piers at feet, sculptural tapered span at crown
    const pierFlare = 1 + Math.pow(Math.abs(s), 2.4) * 0.92;
    const rx = spec.thickness * pierFlare * (0.88 + 0.18 * Math.sin(u * Math.PI * 7));
    const rz = spec.thickness * 0.82 * pierFlare;

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const phi = v * Math.PI * 2;
      const cPhi = Math.cos(phi);
      const sPhi = Math.sin(phi);

      // Horizontal sedimentary strata ledges & rock irregularity
      const strataRidge =
        1 +
        Math.sin((yC + ny * cPhi * rx) * 0.38) * 0.09 +
        Math.cos(phi * 3 + u * 18) * 0.11 +
        Math.sin(phi * 5 - u * 11) * 0.06;

      const radN = cPhi * rx * strataRidge;
      const radB = sPhi * rz * strataRidge;

      const px = xC + nx * radN;
      const py = yC + ny * radN;
      const pz = zC + radB;

      positions.push(px, py, pz);
      uvs.push(u * 8, v * 3);
    }
  }

  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * (segV + 1) + iv;
      const b = a + 1;
      const c = a + (segV + 1);
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted floating rocky sky-cliff monolith with stratified crag underside & flat mossy plateau top. */
function createFloatingMonolithGeometry(spec: FloatingMonolithSpec): THREE.BufferGeometry {
  const segU = 36;
  const segV = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0 = jagged bottom crag tip, 0.78 = cliff rim, 1 = grassy plateau center
    let y: number;
    let rFrac: number;
    if (v <= 0.78) {
      const t = v / 0.78;
      y = -spec.depth * (1 - Math.pow(t, 0.72));
      rFrac = Math.pow(t, 0.58);
    } else {
      const t = (v - 0.78) / 0.22;
      y = Math.sin(t * Math.PI) * 3.8;
      rFrac = 1 - t;
    }

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const ang = u * Math.PI * 2;
      const crag =
        0.78 +
        0.22 * Math.sin(ang * 3 + spec.bobPhase) +
        0.14 * Math.cos(ang * 5 - v * 9) +
        0.09 * Math.sin(y * 0.24 + ang * 2);
      const rx = spec.radiusX * rFrac * crag;
      const rz = spec.radiusZ * rFrac * crag;
      positions.push(Math.cos(ang) * rx, y, Math.sin(ang) * rz);
      uvs.push(u * 4, v * 3);
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = a + (segU + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a lush multi-frond botanical deciduous broadleaf canopy by assembling organically curved,
 * pitched leaf-cluster shells mapped to our runtime alpha-cutout leaf texture (zero spheres/cones!).
 */
function createBotanicalCanopyGeometry(
  cardSpecs: ReadonlyArray<{
    cx: number;
    cy: number;
    cz: number;
    size: number;
    rotX: number;
    rotY: number;
    rotZ: number;
    cup: number;
    ao: number;
  }>
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vNorm = new THREE.Vector3();

  // Compute approximate canopy center for soft spherical canopy normals (gives photoreal rounded sunlit tree volume!)
  let avgY = 0;
  for (const s of cardSpecs) avgY += s.cy;
  avgY /= Math.max(1, cardSpecs.length);

  let vertBase = 0;
  for (const spec of cardSpecs) {
    e.set(spec.rotX, spec.rotY, spec.rotZ);
    q.setFromEuler(e);
    const half = spec.size * 0.5;

    // 3x3 curved botanical frond patch (cupped organically so cards never look flat!)
    for (let iy = 0; iy <= 2; iy++) {
      const v = iy / 2;
      const ly = (v - 0.5) * spec.size;
      for (let ix = 0; ix <= 2; ix++) {
        const u = ix / 2;
        const lx = (u - 0.5) * spec.size;
        const r2 = ((u - 0.5) * 2) ** 2 + ((v - 0.5) * 2) ** 2;
        const lz = -r2 * spec.cup * half;

        vPos.set(lx, ly, lz).applyQuaternion(q);
        const wx = spec.cx + vPos.x;
        const wy = spec.cy + vPos.y;
        const wz = spec.cz + vPos.z;
        positions.push(wx, wy, wz);

        // Soft volumetric canopy normal blended upward for photoreal sunlit crown shading
        vNorm.set(wx, (wy - avgY) * 1.15 + 1.4, wz).normalize();
        normals.push(vNorm.x, vNorm.y, vNorm.z);
        uvs.push(u, v);

        // Subtle vertex AO: deeper shadows underneath, warm bright sunlight on upper crown tips
        const shade = Math.max(0.46, Math.min(1.12, spec.ao + (wy - avgY) * 0.08));
        colors.push(shade, shade, shade);
      }
    }

    for (let iy = 0; iy < 2; iy++) {
      for (let ix = 0; ix < 2; ix++) {
        const a = vertBase + iy * 3 + ix;
        const b = a + 1;
        const c = a + 3;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }
    vertBase += 9;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/** Lush compact multi-card canopy cluster for the endless 9,200-tree distant valley forest sea. */
function createFarCanopySeaGeometry(): THREE.BufferGeometry {
  const specs = [
    { cx: 0, cy: 7.2, cz: 0, size: 12.8, rotX: Math.PI * 0.5, rotY: 0.3, rotZ: 0.0, cup: 0.38, ao: 0.98 },
    { cx: 0, cy: 6.2, cz: 0, size: 12.2, rotX: 0.22, rotY: 0.6, rotZ: 0.0, cup: 0.26, ao: 0.84 },
    { cx: 0, cy: 6.2, cz: 0, size: 12.2, rotX: -0.2, rotY: 2.15, rotZ: 0.0, cup: 0.26, ao: 0.84 },
    { cx: 2.4, cy: 5.8, cz: 1.6, size: 9.4, rotX: Math.PI * 0.44, rotY: 1.5, rotZ: 0.15, cup: 0.34, ao: 0.88 },
    { cx: -2.2, cy: 6.4, cz: -1.8, size: 9.6, rotX: Math.PI * 0.46, rotY: 3.8, rotZ: -0.14, cup: 0.34, ao: 0.92 },
  ];
  return createBotanicalCanopyGeometry(specs);
}

function createWildShrubGeometry(): THREE.BufferGeometry {
  const specs = [
    { cx: 0, cy: 0.85, cz: 0, size: 2.1, rotX: 1.32, rotY: 0.3, rotZ: 0.1, cup: 0.36, ao: 0.96 },
    { cx: 0.45, cy: 0.65, cz: 0.25, size: 1.75, rotX: 0.35, rotY: 1.2, rotZ: 0.12, cup: 0.32, ao: 0.82 },
    { cx: -0.45, cy: 0.68, cz: -0.25, size: 1.8, rotX: -0.32, rotY: 2.9, rotZ: -0.12, cup: 0.32, ao: 0.84 },
    { cx: 0, cy: 0.62, cz: 0.4, size: 1.7, rotX: -0.24, rotY: 4.5, rotZ: 0.08, cup: 0.32, ao: 0.86 },
  ];
  return createBotanicalCanopyGeometry(specs);
}

/** 7 curved tapered arched grass blades fanning naturally from dark olive soil root to sunlit emerald tip. */
function createMeadowGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const bladeCount = 7;
  let vBase = 0;

  for (let b = 0; b < bladeCount; b++) {
    const ang = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.32;
    const ox = Math.cos(ang) * (0.08 + (b % 3) * 0.06);
    const oz = Math.sin(ang) * (0.08 + (b % 3) * 0.06);
    const h = 0.42 + (b % 4) * 0.12;
    const w = 0.055;
    const lean = 0.18 + (b % 3) * 0.09;

    const cA = Math.cos(ang);
    const sA = Math.sin(ang);
    // Blade width perpendicular to lean direction
    const px = -sA;
    const pz = cA;

    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const halfW = w * (1 - t * 0.92);
      const bx = ox + cA * lean * t * t;
      const by = h * t;
      const bz = oz + sA * lean * t * t;

      // Rich olive soil shadow at base -> vibrant sunlit grass green at tip
      const r = THREE.MathUtils.lerp(0.14, 0.42, t);
      const g = THREE.MathUtils.lerp(0.24, 0.56, t);
      const bl = THREE.MathUtils.lerp(0.05, 0.12, t);

      if (s === segs) {
        positions.push(bx, by, bz);
        normals.push(cA * 0.25, 0.94, sA * 0.25);
        colors.push(r, g, bl);
      } else {
        positions.push(bx - px * halfW, by, bz - pz * halfW);
        normals.push(cA * 0.25, 0.94, sA * 0.25);
        colors.push(r, g, bl);

        positions.push(bx + px * halfW, by, bz + pz * halfW);
        normals.push(cA * 0.25, 0.94, sA * 0.25);
        colors.push(r, g, bl);
      }
    }

    // Quads for segments 0..2, triangle tip for final segment
    indices.push(vBase + 0, vBase + 1, vBase + 2, vBase + 1, vBase + 3, vBase + 2);
    indices.push(vBase + 2, vBase + 3, vBase + 4, vBase + 3, vBase + 5, vBase + 4);
    indices.push(vBase + 4, vBase + 5, vBase + 6);
    vBase += 7;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/** Clustered sunlit white meadow wildflowers (frame 00:00 foreground detail!). */
function createWhiteWildflowerClusterGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vBase = 0;

  const blooms = [
    { x: 0.0, y: 0.46, z: 0.0, r: 0.11 },
    { x: 0.17, y: 0.39, z: 0.11, r: 0.095 },
    { x: -0.16, y: 0.42, z: 0.08, r: 0.09 },
    { x: 0.06, y: 0.35, z: -0.17, r: 0.085 },
    { x: -0.11, y: 0.37, z: -0.14, r: 0.09 },
  ];

  for (const fl of blooms) {
    // Slender green stem triangle
    positions.push(fl.x - 0.015, 0, fl.z, fl.x + 0.015, 0, fl.z, fl.x, fl.y, fl.z);
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    colors.push(0.16, 0.34, 0.09, 0.16, 0.34, 0.09, 0.24, 0.46, 0.12);
    indices.push(vBase, vBase + 1, vBase + 2);
    vBase += 3;

    // 5 crisp white petals fanning around golden blossom center
    const centerIdx = vBase;
    positions.push(fl.x, fl.y + 0.012, fl.z);
    normals.push(0, 1, 0);
    colors.push(0.96, 0.85, 0.28); // golden center
    vBase += 1;

    const petals = 5;
    for (let p = 0; p < petals; p++) {
      const a0 = (p / petals) * Math.PI * 2;
      const a1 = a0 + 0.55;
      positions.push(
        fl.x + Math.cos(a0) * fl.r,
        fl.y + 0.02,
        fl.z + Math.sin(a0) * fl.r,
        fl.x + Math.cos(a1) * fl.r,
        fl.y + 0.02,
        fl.z + Math.sin(a1) * fl.r
      );
      normals.push(0, 1, 0, 0, 1, 0);
      colors.push(0.97, 0.98, 0.95, 0.97, 0.98, 0.95);
      indices.push(centerIdx, vBase, vBase + 1);
      vBase += 2;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

/** Custom ribbon BufferGeometry tracking the exact winding valley river spline. */
function createValleyRiverRibbonGeometry(segsZ = 240, segsX = 8): THREE.BufferGeometry {
  const count = (segsZ + 1) * (segsX + 1);
  const pos = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const indices: number[] = [];

  for (let iz = 0; iz <= segsZ; iz++) {
    const v = iz / segsZ;
    for (let ix = 0; ix <= segsX; ix++) {
      const u = ix / segsX;
      const idx = iz * (segsX + 1) + ix;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v * 90;
    }
  }

  for (let iz = 0; iz < segsZ; iz++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = iz * (segsX + 1) + ix;
      const b = a + 1;
      const c = a + (segsX + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function updateValleyRiverRibbon(
  geo: THREE.BufferGeometry,
  centerZ: number,
  halfSpanZ: number,
  segsZ: number,
  segsX: number
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let iz = 0; iz <= segsZ; iz++) {
    const t = iz / segsZ;
    const wz = centerZ - halfSpanZ + t * halfSpanZ * 2;
    const cx = getValleyRiverCenterX(wz);
    const halfW = getValleyRiverHalfWidth(wz) * 1.38;
    for (let ix = 0; ix <= segsX; ix++) {
      const u = ix / segsX;
      const wx = cx + (u - 0.5) * 2 * halfW;
      const idx = iz * (segsX + 1) + ix;
      pos.setXYZ(idx, wx, PHOTOREAL_WATER_LEVEL, wz);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

// ── Photoreal Procedural PBR Shader Materials ──────────────────────────────────────────────

/**
 * World-space Photoreal Procedural PBR Terrain Material:
 *  - Sunlit emerald/olive/ochre rolling meadow grass & dark mossy forest floor
 *  - Triplanar horizontal sedimentary stratified rock on cliffs & escarpments
 *  - Pale warm sandy/pebble banks along the winding river
 *  - Towering alpine granite mountain scree & subtle high-peak ridge highlights
 *  - Physical Rayleigh blue aerial perspective haze over distant mountain ranges
 */
function createPhotorealTerrainMaterial(
  detailNormal: THREE.DataTexture,
  detailRough: THREE.DataTexture
): THREE.MeshStandardMaterial {
  detailNormal.repeat.set(1, 1);
  detailRough.repeat.set(1, 1);

  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.92,
    metalness: 0.03,
    normalMap: detailNormal,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap: detailRough,
    envMapIntensity: 0.34,
  });

  mat.customProgramCacheKey = () => 'photoreal_procedural_pbr_terrain_v4_igris_craters';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = sharedWindUniform;
    shader.uniforms.uSunDir = sharedSunDirUniform;
    shader.uniforms.uAtomicOrigin = sharedAtomicOriginUniform;
    shader.uniforms.uAtomicShock = sharedAtomicShockUniform;
    shader.uniforms.uIgrisOrigin = sharedIgrisOriginUniform;
    shader.uniforms.uIgrisFurnace = sharedIgrisFurnaceUniform;
    shader.uniforms.uIgrisCraterGeom = sharedIgrisCraterGeomUniform;
    shader.uniforms.uIgrisCraterState = sharedIgrisCraterStateUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aRiverMask;
        attribute float aMeadowMask;
        varying vec3 vWPos;
        varying vec3 vWNorm;
        varying float vRiverMask;
        varying float vMeadowMask;
        varying float vCamDist;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp4 = modelMatrix * vec4(transformed, 1.0);
        vWPos = wp4.xyz;
        vWNorm = normalize(mat3(modelMatrix) * objectNormal);
        vRiverMask = aRiverMask;
        vMeadowMask = aMeadowMask;
        vCamDist = length(cameraPosition - wp4.xyz);`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        #ifdef USE_NORMALMAP
          vNormalMapUv = (modelMatrix * vec4(position, 1.0)).xz * 0.19;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = (modelMatrix * vec4(position, 1.0)).xz * 0.19;
        #endif`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform vec3 uSunDir;
        uniform vec3 uAtomicOrigin;
        uniform vec4 uAtomicShock;
        uniform vec3 uIgrisOrigin;
        uniform vec4 uIgrisFurnace;
        uniform vec4 uIgrisCraterGeom[4];
        uniform vec4 uIgrisCraterState[4];
        varying vec3 vWPos;
        varying vec3 vWNorm;
        varying float vRiverMask;
        varying float vMeadowMask;
        varying float vCamDist;

        float phHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.53);
          return fract(p.x * p.y);
        }
        float phNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(phHash(i), phHash(i + vec2(1.0, 0.0)), u.x),
            mix(phHash(i + vec2(0.0, 1.0)), phHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float phFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * phNoise(p);
            p = p * 2.04 + vec2(11.3, 7.1);
            a *= 0.5;
          }
          return v;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wn = normalize(vWNorm);
        float slope = clamp(1.0 - wn.y, 0.0, 1.0);
        float h = vWPos.y;

        float macroVar = phFbm(vWPos.xz * 0.0085);
        float midVar = phFbm(vWPos.xz * 0.048);
        float microVar = phNoise(vWPos.xz * 0.42);

        // 1. Lush sunlit wildflower meadow grass vs deep cool woodland floor
        vec3 grassLush = vec3(0.22, 0.34, 0.088);
        vec3 grassSunlit = vec3(0.36, 0.44, 0.125);
        vec3 grassDryOchre = vec3(0.42, 0.36, 0.14);
        vec3 forestFloor = vec3(0.105, 0.175, 0.058);

        vec3 meadowCol = mix(grassLush, grassSunlit, smoothstep(0.32, 0.72, midVar));
        meadowCol = mix(meadowCol, grassDryOchre, smoothstep(0.62, 0.88, macroVar) * 0.52);
        vec3 groundCol = mix(forestFloor, meadowCol, clamp(vMeadowMask * 0.85 + 0.15, 0.0, 1.0));
        groundCol *= 0.86 + microVar * 0.28;

        // 2. Warm sandy/pebble riverbanks (frame 00:04!)
        float sandMask = clamp(vRiverMask * smoothstep(3.8, 0.6, h) * (1.0 - smoothstep(0.22, 0.45, slope)), 0.0, 1.0);
        vec3 drySand = vec3(0.54, 0.48, 0.35) * (0.9 + microVar * 0.2);
        vec3 wetGravel = vec3(0.22, 0.20, 0.15);
        vec3 bankCol = mix(wetGravel, drySand, smoothstep(-0.25, 0.9, h));
        groundCol = mix(groundCol, bankCol, sandMask);

        // 3. Stratified sedimentary cliff rock & alpine mountain granite
        float strataWarp = phFbm(vec2(vWPos.x * 0.025 + vWPos.z * 0.025, h * 0.04)) * 5.2;
        float strataBand = sin(h * 0.95 + strataWarp) * 0.5 + 0.5;
        float strataFine = sin(h * 2.8 + strataWarp * 1.7) * 0.5 + 0.5;
        vec3 rockDark = vec3(0.145, 0.135, 0.145);
        vec3 rockWarmStrata = vec3(0.31, 0.23, 0.17);
        vec3 rockSlate = vec3(0.26, 0.28, 0.31);
        vec3 cliffCol = mix(rockDark, rockWarmStrata, strataBand * 0.72);
        cliffCol = mix(cliffCol, rockSlate, smoothstep(48.0, 165.0, h) * 0.68);
        cliffCol *= 0.78 + strataFine * 0.34 + microVar * 0.12;

        float rockBlend = smoothstep(0.16, 0.42, slope + smoothstep(72.0, 185.0, h) * 0.46);
        groundCol = mix(groundCol, cliffCol, rockBlend);

        // Subtle high-altitude pale limestone/alpine scree ridge dusting on tallest peaks
        float peakDust = smoothstep(205.0, 325.0, h) * (1.0 - smoothstep(0.38, 0.68, slope)) * (0.55 + macroVar * 0.45);
        groundCol = mix(groundCol, vec3(0.62, 0.66, 0.70), peakDust * 0.62);

        // Reactive Atomic Shockwave ring glow sweeping over terrain
        if (uAtomicShock.x >= 0.0 && uAtomicShock.y > 0.005) {
          float distA = length(vWPos.xz - uAtomicOrigin.xz);
          float ringA = exp(-pow((distA - uAtomicShock.x) / 14.0, 2.0)) * uAtomicShock.y;
          groundCol += vec3(0.32, 0.58, 1.05) * ringA * 0.45;
        }

        // Persistent High-Detail Geological Blast Craters: exposed sheared strata walls, ash-dusted scour, basalt crust & magma canyons
        float veinBaseA = phFbm(vWPos.xz * 0.14);
        float veinBaseB = phFbm(vWPos.xz * 0.29 + vec2(4.2, -3.1));
        float tectonicCrack = smoothstep(0.80, 0.955, 1.0 - abs(veinBaseA - veinBaseB) * 4.2);

        for (int ci = 0; ci < 4; ci++) {
          vec4 cg = uIgrisCraterGeom[ci];
          if (cg.z > 0.1) {
            vec4 cs = uIgrisCraterState[ci];
            vec2 relC = vWPos.xz - cg.xy;
            float distC = length(relC);
            if (distC < cg.w * 1.08) {
              float angC = atan(relC.y, relC.x);
              float radialStreak = phNoise(vec2(angC * 12.0, distC * 0.08));
              float warpedDist = distC + (radialStreak - 0.5) * 7.5;
              float rockGrain = phFbm(vWPos.xz * 0.55);

              // 1. Outer radial blast scour & ash-dusted scorched wasteland (contrasty ash + clay + charcoal streaks!)
              float scorchZone = (1.0 - smoothstep(cg.z * 0.96, cg.w, warpedDist)) * cs.x;
              vec3 ashDust = mix(vec3(0.24, 0.21, 0.20), vec3(0.11, 0.082, 0.072), rockGrain);
              vec3 bakedClay = vec3(0.32, 0.18, 0.12);
              vec3 sootSoil = mix(ashDust, bakedClay, smoothstep(0.55, 0.92, radialStreak) * 0.55);
              groundCol = mix(groundCol, sootSoil, clamp(scorchZone * 0.90, 0.0, 0.93));

              // 2. Uplifted Shattered Rim & Steep Stratified Cliff Walls (exposed pale slate & burnt sandstone strata!)
              float cliffExposure = smoothstep(0.18, 0.52, slope) * (1.0 - smoothstep(cg.z * 0.95, cg.z * 1.65, distC));
              float rawStrata = sin(h * 1.45 + phFbm(vWPos.xz * 0.09) * 4.2) * 0.5 + 0.5;
              vec3 shearedRock = mix(vec3(0.16, 0.145, 0.155), vec3(0.42, 0.31, 0.24), rawStrata * 0.78);
              shearedRock *= 0.72 + rockGrain * 0.48;
              groundCol = mix(groundCol, shearedRock, clamp(cliffExposure * 0.92 * cs.x, 0.0, 0.95));

              // 3. Fractured gunmetal-basalt caldera plates (crisp crevice contrast instead of flat void black)
              float calderaMask = (1.0 - smoothstep(cg.z * 0.72, cg.z * 1.06, warpedDist)) * cs.x;
              float plateFacet = smoothstep(0.28, 0.72, rockGrain);
              vec3 basaltPlate = mix(vec3(0.065, 0.055, 0.062), vec3(0.20, 0.17, 0.165), plateFacet);
              basaltPlate = mix(basaltPlate, shearedRock * 1.05, cliffExposure * 0.65);
              groundCol = mix(groundCol, basaltPlate, clamp(calderaMask * (1.0 - cliffExposure * 0.35), 0.0, 0.95));

              // 4. Molten magma rivers strictly inside deep floor & canyon fissures (> 65s)
              float molten = cs.y;
              if (molten > 0.01) {
                float pulseM = 0.84 + 0.16 * sin(uWindTime * 2.6 - distC * 0.14 + float(ci) * 1.7);
                float corePool = (1.0 - smoothstep(0.0, cg.z * 0.44, distC)) * (0.35 + 0.65 * smoothstep(0.45, 0.82, veinBaseA));
                float veinReach = 1.0 - smoothstep(cg.z * 0.32, cg.w * 0.85, warpedDist);
                float magmaAmt = clamp((corePool * 0.85 + tectonicCrack * veinReach * 1.35) * molten * pulseM, 0.0, 1.5);
                vec3 lavaCol = mix(vec3(1.35, 0.24, 0.04), vec3(2.45, 1.18, 0.25), clamp(magmaAmt * 0.75, 0.0, 1.0));
                groundCol += lavaCol * magmaAmt;
              }
            }
          }
        }

        // Reactive Igris Wrath Nuclear Blast Wave, Thermal Flash & Volcanic Environment Wash across terrain
        if (uIgrisFurnace.y > 0.005) {
          float distI = length(vWPos.xz - uIgrisOrigin.xz);
          if (uIgrisFurnace.x >= 0.0) {
            float frontDiff = distI - uIgrisFurnace.x;
            float shockCrest = exp(-pow(frontDiff / 16.0, 2.0)) * uIgrisFurnace.y;
            float blastDirDot = clamp(dot(wn, normalize(vec3(uIgrisOrigin.x - vWPos.x, 12.0, uIgrisOrigin.z - vWPos.z))), 0.0, 1.0);
            groundCol += vec3(1.55, 0.52, 0.14) * shockCrest * (0.38 + blastDirDot * 0.65);
          }
          float epicentreGlow = smoothstep(260.0, 14.0, distI) * uIgrisFurnace.y;
          groundCol += vec3(0.46, 0.11, 0.035) * epicentreGlow * 0.36;
          if (uIgrisFurnace.w > 0.01) {
            vec3 toFireball = normalize(vec3(uIgrisOrigin.x - vWPos.x, 26.0, uIgrisOrigin.z - vWPos.z));
            float facing = clamp(dot(wn, toFireball), 0.0, 1.0);
            float radAtten = smoothstep(520.0, 20.0, distI);
            groundCol += vec3(1.45, 0.68, 0.24) * facing * radAtten * uIgrisFurnace.w * 0.85;
          }
          groundCol = mix(groundCol, groundCol * vec3(1.14, 0.80, 0.72), clamp(uIgrisFurnace.y * 0.50, 0.0, 0.50));
        }

        diffuseColor.rgb = groundCol;`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // Sharp procedural rock-fracture & strata micro-normal relief inside blast craters and scour trenches
        float reliefWeight = 0.0;
        for (int ci = 0; ci < 4; ci++) {
          vec4 cg = uIgrisCraterGeom[ci];
          if (cg.z > 0.1) {
            float dR = length(vWPos.xz - cg.xy);
            reliefWeight = max(reliefWeight, 1.0 - smoothstep(cg.z * 0.85, cg.w * 0.65, dR));
          }
        }
        if (reliefWeight > 0.02) {
          float e = 0.24;
          float hC = phFbm(vWPos.xz * 0.48) * 0.7 + sin(vWPos.y * 2.2 + phNoise(vWPos.xz * 0.25) * 3.0) * 0.3;
          float hX = phFbm((vWPos.xz + vec2(e, 0.0)) * 0.48) * 0.7 + sin(vWPos.y * 2.2 + phNoise((vWPos.xz + vec2(e, 0.0)) * 0.25) * 3.0) * 0.3;
          float hZ = phFbm((vWPos.xz + vec2(0.0, e)) * 0.48) * 0.7 + sin(vWPos.y * 2.2 + phNoise((vWPos.xz + vec2(0.0, e)) * 0.25) * 3.0) * 0.3;
          vec3 worldBump = vec3((hC - hX) / e, 0.0, (hC - hZ) / e) * (0.48 * reliefWeight);
          normal = normalize(normal + (viewMatrix * vec4(worldBump, 0.0)).xyz);
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Physical Rayleigh blue aerial perspective (transitions to crimson-purple storm haze during Igris Wrath)
        float aerialT = 1.0 - exp(-max(0.0, vCamDist - 220.0) * 0.00058);
        float altClear = 1.0 - smoothstep(90.0, 420.0, vWPos.y) * 0.28;
        vec3 mountainHaze = mix(vec3(0.46, 0.62, 0.80), vec3(0.38, 0.11, 0.18), clamp(uIgrisFurnace.y, 0.0, 1.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mountainHaze, clamp(aerialT * altClear * 0.76, 0.0, 0.82));
        #include <dithering_fragment>`
      );
  };

  return mat;
}

/** Triplanar stratified red-brown & charcoal sedimentary rock PBR material for monumental Stone Arches & Monoliths. */
function createStratifiedRockMaterial(
  detailNormal: THREE.DataTexture,
  detailRough: THREE.DataTexture
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.9,
    metalness: 0.04,
    normalMap: detailNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: detailRough,
    envMapIntensity: 0.32,
  });
  mat.customProgramCacheKey = () => 'photoreal_stratified_arch_rock_v2_igris';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uIgrisFurnace = sharedIgrisFurnaceUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec4 uIgrisFurnace;
        varying vec3 vWPos;
        varying vec3 vWNorm;
        varying float vCamDist;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp4 = modelMatrix * vec4(transformed, 1.0);
        vWPos = wp4.xyz;
        vWNorm = normalize(mat3(modelMatrix) * objectNormal);
        vCamDist = length(cameraPosition - wp4.xyz);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec4 uIgrisFurnace;
        varying vec3 vWPos;
        varying vec3 vWNorm;
        varying float vCamDist;
        float rHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float rNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(rHash(i), rHash(i + vec2(1.0, 0.0)), u.x),
            mix(rHash(i + vec2(0.0, 1.0)), rHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wn = normalize(vWNorm);
        float n = rNoise(vWPos.xz * 0.06 + vWPos.y * 0.04) * 3.8 + rNoise(vWPos.xy * 0.18) * 1.4;
        float layerA = sin(vWPos.y * 0.85 + n) * 0.5 + 0.5;
        float layerB = sin(vWPos.y * 2.4 - n * 1.3) * 0.5 + 0.5;
        vec3 darkBasalt = vec3(0.11, 0.09, 0.085);
        vec3 rustSandstone = vec3(0.28, 0.175, 0.125);
        vec3 warmOchreRock = vec3(0.35, 0.26, 0.18);
        vec3 col = mix(darkBasalt, rustSandstone, layerA * 0.78);
        col = mix(col, warmOchreRock, smoothstep(0.62, 0.94, layerB) * 0.45);
        // Mossy grass cap on flat upper surfaces (floating monolith tops & arch crown crevices)
        float topMoss = smoothstep(0.62, 0.88, wn.y);
        col = mix(col, vec3(0.22, 0.34, 0.11), topMoss * 0.88);
        diffuseColor.rgb = col;`
      )
      .replace(
        '#include <dithering_fragment>',
        `float aerialT = 1.0 - exp(-max(0.0, vCamDist - 240.0) * 0.00052);
        vec3 archHaze = mix(vec3(0.46, 0.62, 0.80), vec3(0.38, 0.11, 0.18), clamp(uIgrisFurnace.y, 0.0, 1.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, archHaze, clamp(aerialT * 0.7, 0.0, 0.76));
        #include <dithering_fragment>`
      );
  };
  return mat;
}

/**
 * Stylized NPR + realistic stratified stone shader for instanced boulders, crags, river slabs, and giant monoliths.
 * Combines planar granite/sandstone mineral detail, 3-band NPR cel lighting, screen-space crevice hatching,
 * and grazing silhouette ink contour accent while honoring craters and atmospheric haze.
 */
function createStylizedRockPropMaterial(
  detailNormal: THREE.DataTexture,
  detailRough: THREE.DataTexture
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.04,
    normalMap: detailNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: detailRough,
    envMapIntensity: 0.3,
  });
  mat.customProgramCacheKey = () => 'npr_stylized_stone_prop_v1_igris';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = sharedSunDirUniform;
    shader.uniforms.uIgrisOrigin = sharedIgrisOriginUniform;
    shader.uniforms.uIgrisFurnace = sharedIgrisFurnaceUniform;
    shader.uniforms.uIgrisCraterGeom = sharedIgrisCraterGeomUniform;
    shader.uniforms.uIgrisCraterState = sharedIgrisCraterStateUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRockWPos;
        varying vec3 vRockWNorm;
        varying float vRockCamDist;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 wp4 = modelMatrix * vec4(transformed, 1.0);
        vec3 wnLocal = objectNormal;
        #ifdef USE_INSTANCING
          wp4 = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          wnLocal = mat3(instanceMatrix) * objectNormal;
        #endif
        vRockWPos = wp4.xyz;
        vRockWNorm = normalize(mat3(modelMatrix) * wnLocal);
        vRockCamDist = length(cameraPosition - wp4.xyz);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uIgrisOrigin;
        uniform vec4 uIgrisFurnace;
        uniform vec4 uIgrisCraterGeom[4];
        uniform vec4 uIgrisCraterState[4];
        varying vec3 vRockWPos;
        varying vec3 vRockWNorm;
        varying float vRockCamDist;
        float rpHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float rpNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(rpHash(i), rpHash(i + vec2(1.0, 0.0)), u.x),
            mix(rpHash(i + vec2(0.0, 1.0)), rpHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 wnR = normalize(vRockWNorm);
        float strataWarp = rpNoise(vRockWPos.xz * 0.24 + vRockWPos.y * 0.08) * 3.2;
        float vein = sin(vRockWPos.y * 2.6 + strataWarp + rpNoise(vRockWPos.xz * 0.65) * 2.1);
        float mineralGrain = rpNoise(vRockWPos.xy * 1.4 + vRockWPos.yz * 1.3);
        vec3 mineralCol = mix(vec3(0.46, 0.44, 0.43), vec3(0.84, 0.80, 0.75), mineralGrain * 0.72 + (vein * 0.5 + 0.5) * 0.28);
        diffuseColor.rgb = diffuseColor.rgb * mineralCol * 1.48;
        float creviceBand = smoothstep(0.62, 0.96, abs(vein));
        diffuseColor.rgb *= mix(1.0, 0.76, creviceBand * 0.35);`
      )
      .replace(
        '#include <dithering_fragment>',
        `vec3 wnLit = normalize(vRockWNorm);
        vec3 sunN = normalize(uSunDir);
        vec3 viewD = normalize(cameraPosition - vRockWPos);
        float nDotL = dot(wnLit, sunN);

        // Stylized NPR 3-band geological cel terminator with crisp shadow cool-shift
        float celMid = smoothstep(-0.16, 0.14, nDotL);
        float celHi = smoothstep(0.42, 0.72, nDotL);
        float celLight = mix(0.56, mix(0.95, 1.24, celHi), celMid);
        vec3 nprRockTint = mix(vec3(0.75, 0.82, 0.98), vec3(1.06, 1.02, 0.93), celMid);
        gl_FragColor.rgb *= celLight * nprRockTint;

        // Clean NPR shadow ink pen hatching in shadowed cleavage faces (distance faded)
        float distFade = 1.0 - smoothstep(26.0, 125.0, vRockCamDist);
        if (nDotL < -0.08 && distFade > 0.01) {
          float diag = sin((gl_FragCoord.x + gl_FragCoord.y) * 0.78);
          float hatch = smoothstep(0.28, 0.78, diag) * smoothstep(-0.08, -0.58, nDotL) * distFade;
          gl_FragColor.rgb *= 1.0 - hatch * 0.32;
        }

        // Crisp NPR grazing ink rim outline along silhouette rock edges
        float rimN = abs(dot(wnLit, viewD));
        float inkRim = (1.0 - smoothstep(0.11, 0.26, rimN)) * distFade;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.06, 0.055, 0.065), inkRim * 0.72);

        // Crater scorch & Igris blast flash
        for (int ci = 0; ci < 4; ci++) {
          vec4 cg = uIgrisCraterGeom[ci];
          if (cg.z > 0.1) {
            float dC = length(vRockWPos.xz - cg.xy);
            if (dC < cg.w) {
              vec4 cs = uIgrisCraterState[ci];
              float sAmt = (1.0 - smoothstep(cg.z, cg.w, dC)) * cs.x;
              gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.05, 0.036, 0.03), clamp(sAmt * 0.84, 0.0, 0.88));
              gl_FragColor.rgb += vec3(1.15, 0.32, 0.05) * sAmt * cs.y * 0.35;
            }
          }
        }
        if (uIgrisFurnace.y > 0.005) {
          float distFI = length(vRockWPos.xz - uIgrisOrigin.xz);
          float waveFI = uIgrisFurnace.x >= 0.0 ? exp(-pow((distFI - uIgrisFurnace.x) / 22.0, 2.0)) * uIgrisFurnace.y : 0.0;
          gl_FragColor.rgb += vec3(1.05, 0.34, 0.09) * waveFI * 0.45;
        }

        // Atmospheric distance aerial haze
        float aerialR = 1.0 - exp(-max(0.0, vRockCamDist - 220.0) * 0.00058);
        vec3 rockHaze = mix(vec3(0.46, 0.62, 0.80), vec3(0.38, 0.11, 0.18), clamp(uIgrisFurnace.y, 0.0, 1.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, rockHaze, clamp(aerialR * 0.72, 0.0, 0.78));
        #include <dithering_fragment>`
      );
  };
  return mat;
}

/** Photoreal animated winding river PBR water shader (Fresnel reflections, scrolling wave ripples, nuclear shockwave heave). */
function createPhotorealRiverWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: sharedWindUniform,
      uSunDir: sharedSunDirUniform,
      uIgrisOrigin: sharedIgrisOriginUniform,
      uIgrisFurnace: sharedIgrisFurnaceUniform,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uIgrisOrigin;
      uniform vec4 uIgrisFurnace;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying float vShockHeave;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float heave = 0.0;
        if (uIgrisFurnace.x >= 0.0 && uIgrisFurnace.y > 0.005) {
          float distW = length(wp.xz - uIgrisOrigin.xz);
          float crest = exp(-pow((distW - uIgrisFurnace.x) / 15.0, 2.0)) * uIgrisFurnace.y;
          float chop = sin(distW * 0.55 - uTime * 9.5) * exp(-max(0.0, uIgrisFurnace.x - distW) * 0.015) * step(distW, uIgrisFurnace.x) * uIgrisFurnace.y;
          heave = clamp(crest * 2.35 + chop * 0.65, -0.45, 2.6);
          wp.y += heave;
        }
        vShockHeave = heave;
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uIgrisOrigin;
      uniform vec4 uIgrisFurnace;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying float vShockHeave;

      float wHash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }
      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 flowA = vWPos.xz * 0.24 + vec2(0.0, -uTime * 0.85);
        vec2 flowB = vWPos.xz * 0.56 + vec2(uTime * 0.35, -uTime * 1.45);
        float rA = wNoise(flowA);
        float rB = wNoise(flowB);

        vec3 n = normalize(vec3((rA - 0.5) * 0.24 + (rB - 0.5) * 0.14, 1.0, (rB - 0.5) * 0.26));
        vec3 viewDir = normalize(cameraPosition - vWPos);
        vec3 sunDir = normalize(uSunDir);

        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);
        vec3 deepWater = vec3(0.11, 0.27, 0.33);
        vec3 shallowWater = vec3(0.26, 0.44, 0.39);
        vec3 skyRefl = mix(vec3(0.62, 0.79, 0.93), vec3(0.92, 0.28, 0.16), clamp(uIgrisFurnace.y * 0.85, 0.0, 1.0));

        // Edge shallow bank blend across river ribbon U (0..1)
        float edgeMask = 1.0 - smoothstep(0.0, 0.18, min(vUv.x, 1.0 - vUv.x));
        vec3 waterCol = mix(deepWater, shallowWater, edgeMask * 0.75);
        waterCol = mix(waterCol, skyRefl, clamp(0.24 + fresnel * 0.72, 0.0, 0.92));

        // Crisp golden sun specular sparkle
        vec3 halfV = normalize(sunDir + viewDir);
        float spec = pow(max(dot(n, halfV), 0.0), 96.0);
        waterCol += vec3(1.0, 0.95, 0.82) * spec * 1.15;

        // Expanding Igris Wrath nuclear shockwave crest, churned foam & boiling water reflections
        if (uIgrisFurnace.x >= 0.0 && uIgrisFurnace.y > 0.005) {
          float distW = length(vWPos.xz - uIgrisOrigin.xz);
          float waveW = exp(-pow((distW - uIgrisFurnace.x) / 16.0, 2.0)) * uIgrisFurnace.y;
          waterCol = mix(waterCol, vec3(0.95, 0.88, 0.82), clamp(vShockHeave * 0.45 + waveW * 0.48, 0.0, 0.82));
          waterCol += vec3(1.35, 0.45, 0.12) * waveW * 0.55;
        }

        // Soft shoreline foam shimmer
        float foam = edgeMask * smoothstep(0.45, 0.85, rB) * 0.42;
        waterCol = mix(waterCol, vec3(0.92, 0.96, 0.98), foam);

        // Distance atmospheric blend (transitions to crimson-purple storm haze during Igris Wrath)
        float camDist = length(cameraPosition - vWPos);
        float haze = 1.0 - exp(-max(0.0, camDist - 200.0) * 0.00060);
        vec3 riverHaze = mix(vec3(0.52, 0.68, 0.84), vec3(0.38, 0.11, 0.18), clamp(uIgrisFurnace.y, 0.0, 1.0));
        waterCol = mix(waterCol, riverHaze, clamp(haze * 0.70, 0.0, 0.78));

        float alpha = smoothstep(0.0, 0.09, min(vUv.x, 1.0 - vUv.x)) * 0.92;
        gl_FragColor = vec4(waterCol, alpha);
      }
    `,
  });
}

/** Enhances foliage materials with backlit sun subsurface scattering, gentle wind sway, aerial haze & atomic shock. */
function injectPhotorealFoliageShader(
  mat: THREE.MeshStandardMaterial,
  windAmp: number,
  maxH: number,
  isFarSea: boolean,
  isBark = false
): void {
  mat.customProgramCacheKey = () =>
    `photoreal_npr_foliage_v5_${windAmp.toFixed(2)}_${maxH.toFixed(1)}_${isFarSea ? 1 : 0}_${isBark ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = sharedWindUniform;
    shader.uniforms.uSunDir = sharedSunDirUniform;
    shader.uniforms.uAtomicOrigin = sharedAtomicOriginUniform;
    shader.uniforms.uAtomicShock = sharedAtomicShockUniform;
    shader.uniforms.uIgrisOrigin = sharedIgrisOriginUniform;
    shader.uniforms.uIgrisFurnace = sharedIgrisFurnaceUniform;
    shader.uniforms.uIgrisCataclysm = sharedIgrisCataclysmUniform;
    shader.uniforms.uIgrisCraterGeom = sharedIgrisCraterGeomUniform;
    shader.uniforms.uIgrisCraterState = sharedIgrisCraterStateUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform vec3 uAtomicOrigin;
        uniform vec4 uAtomicShock;
        uniform vec3 uIgrisOrigin;
        uniform vec4 uIgrisFurnace;
        uniform vec4 uIgrisCataclysm;
        varying float vFolHFrac;
        varying vec3 vFolWPos;
        varying vec3 vFolWNorm;
        varying float vFolCamDist;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hFrac = clamp(position.y / ${maxH.toFixed(2)}, 0.0, 1.0);
        vFolHFrac = hFrac;
        vec3 instOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float phase = instOrigin.x * 0.17 + instOrigin.z * 0.21;
        float stormGust = 1.0 + clamp(uIgrisFurnace.y, 0.0, 1.0) * 1.65;
        float gustFreq = 1.0 + clamp(uIgrisFurnace.y, 0.0, 1.0) * 0.95;
        transformed.x += sin(uWindTime * 1.9 * gustFreq + phase + hFrac * 1.3) * ${windAmp.toFixed(3)} * stormGust * hFrac;
        transformed.z += cos(uWindTime * 1.5 * gustFreq + phase * 1.15) * ${(windAmp * 0.72).toFixed(3)} * stormGust * hFrac;
        if (uAtomicShock.x >= 0.0 && uAtomicShock.y > 0.005) {
          vec2 dA = instOrigin.xz - uAtomicOrigin.xz;
          float dLen = length(dA);
          float band = exp(-pow((dLen - uAtomicShock.x) / 14.0, 2.0));
          vec2 dir = dLen > 0.1 ? dA / dLen : vec2(1.0, 0.0);
          transformed.xz += dir * band * uAtomicShock.y * 2.0 * hFrac;
        }
        // Two-Phase Nuclear Blast Wind: outward Positive-Phase shock front followed by inward Negative-Phase afterwind
        if (uIgrisFurnace.y > 0.005 && uIgrisFurnace.x >= 0.0) {
          vec2 dI = instOrigin.xz - uIgrisOrigin.xz;
          float dLenI = length(dI);
          vec2 dirI = dLenI > 0.1 ? dI / dLenI : vec2(1.0, 0.0);
          float distFromFront = dLenI - uIgrisFurnace.x;
          float posFront = exp(-pow(distFromFront / 20.0, 2.0)) * uIgrisFurnace.y;
          float posTail = smoothstep(55.0, 0.0, -distFromFront) * step(distFromFront, 0.0) * uIgrisFurnace.y;
          float afterwind = step(distFromFront, -48.0) * smoothstep(260.0, 24.0, dLenI) * smoothstep(0.05, 0.45, uIgrisCataclysm.x) * (1.0 - smoothstep(0.65, 1.0, uIgrisCataclysm.x));
          float flutter = 0.82 + 0.18 * sin(uWindTime * 16.0 + phase);
          float bend = (posFront * 4.4 + posTail * 1.6 - afterwind * 1.35) * flutter * hFrac;
          transformed.xz += dirI * bend;
          transformed.y -= abs(bend) * 0.24 * hFrac;
        }`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 fw4 = modelMatrix * vec4(transformed, 1.0);
        vec3 fwnLocal = objectNormal;
        #ifdef USE_INSTANCING
          fw4 = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          fwnLocal = mat3(instanceMatrix) * objectNormal;
        #endif
        vFolWPos = fw4.xyz;
        vFolWNorm = normalize(mat3(modelMatrix) * fwnLocal);
        vFolCamDist = length(cameraPosition - fw4.xyz);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uIgrisOrigin;
        uniform vec4 uIgrisFurnace;
        uniform vec4 uIgrisCraterGeom[4];
        uniform vec4 uIgrisCraterState[4];
        varying float vFolHFrac;
        varying vec3 vFolWPos;
        varying vec3 vFolWNorm;
        varying float vFolCamDist;`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Stylized Botanical NPR cel diffuse bands, cool shadow shift, and subtle ink hatching
        vec3 nW = normalize(vFolWNorm);
        vec3 sunN = normalize(uSunDir);
        vec3 viewD = normalize(cameraPosition - vFolWPos);
        float nDotL = dot(nW, sunN);
        float celMid = smoothstep(-0.18, 0.14, nDotL);
        float celHi = smoothstep(0.38, 0.68, nDotL);
        float celLight = mix(0.68, mix(0.98, 1.24, celHi), celMid);
        vec3 nprTint = mix(vec3(0.78, 0.86, 0.99), vec3(1.06, 1.02, 0.92), celMid);
        gl_FragColor.rgb *= celLight * nprTint;

        float hatchDist = 1.0 - smoothstep(22.0, 95.0, vFolCamDist);
        if (nDotL < -0.10 && hatchDist > 0.01) {
          float diag = sin((gl_FragCoord.x + gl_FragCoord.y) * 0.78);
          float hatchMask = smoothstep(0.28, 0.76, diag) * smoothstep(-0.10, -0.58, nDotL) * hatchDist;
          gl_FragColor.rgb *= 1.0 - hatchMask * ${isBark ? '0.32' : '0.16'};
        }
        ${isBark ? `float barkRim = (1.0 - smoothstep(0.12, 0.27, abs(dot(nW, viewD)))) * hatchDist;
        gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.065, 0.055, 0.055), barkRim * 0.68);` : ''}

        // Warm sunlit leaf subsurface scattering translucency
        ${isBark ? '' : `float sss = pow(clamp(dot(viewD, -sunN), 0.0, 1.0), 3.0);
        gl_FragColor.rgb += gl_FragColor.rgb * vec3(0.55, 0.65, 0.18) * sss * 0.44;`}

        // Persistent scorched canopy/trunk char & smoldering ember tips near carved nuclear craters
        for (int ci = 0; ci < 4; ci++) {
          vec4 cg = uIgrisCraterGeom[ci];
          if (cg.z > 0.1) {
            float dC = length(vFolWPos.xz - cg.xy);
            if (dC < cg.w) {
              vec4 cs = uIgrisCraterState[ci];
              float sAmt = (1.0 - smoothstep(cg.z, cg.w, dC)) * cs.x;
              gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.045, 0.032, 0.028), clamp(sAmt * 0.86, 0.0, 0.90));
              float emberRim = smoothstep(0.55, 0.98, vFolHFrac) * sAmt * cs.y;
              gl_FragColor.rgb += vec3(1.35, 0.36, 0.06) * emberRim * 0.52;
            }
          }
        }

        // Igris Wrath crimson-orange blast illumination on forest canopies & grass
        if (uIgrisFurnace.y > 0.005) {
          float distFI = length(vFolWPos.xz - uIgrisOrigin.xz);
          float waveFI = uIgrisFurnace.x >= 0.0 ? exp(-pow((distFI - uIgrisFurnace.x) / 22.0, 2.0)) * uIgrisFurnace.y : 0.0;
          float nearGlow = smoothstep(150.0, 12.0, distFI) * uIgrisFurnace.y * 0.35;
          gl_FragColor.rgb += vec3(1.10, 0.38, 0.10) * (waveFI * 0.55 + nearGlow) * (0.4 + 0.6 * vFolHFrac);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(1.16, 0.82, 0.76), clamp(uIgrisFurnace.y * 0.42, 0.0, 0.42));
        }

        // Rayleigh blue aerial perspective (transitions to crimson-purple storm haze during Igris Wrath)
        float aerialF = 1.0 - exp(-max(0.0, vFolCamDist - 220.0) * 0.00058);
        vec3 folHaze = mix(vec3(0.46, 0.62, 0.80), vec3(0.38, 0.11, 0.18), clamp(uIgrisFurnace.y, 0.0, 1.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, folHaze, clamp(aerialF * 0.72, 0.0, 0.78));
        #include <dithering_fragment>`
      );
  };
}

// ── Main Photoreal Procedural World Component ──────────────────────────────────────────────

export function PhotorealProceduralWorld({
  playerPosRef,
  reducedEffects = false,
}: PhotorealProceduralWorldProps) {
  const ring0Ref = useRef<THREE.Mesh>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const riverRef = useRef<THREE.Mesh>(null);

  const oakTrunkRef = useRef<THREE.InstancedMesh>(null);
  const oakCrownRef = useRef<THREE.InstancedMesh>(null);
  const elderTrunkRef = useRef<THREE.InstancedMesh>(null);
  const elderCrownRef = useRef<THREE.InstancedMesh>(null);
  const pineTrunkRef = useRef<THREE.InstancedMesh>(null);
  const pineCrownRef = useRef<THREE.InstancedMesh>(null);
  const redwoodTrunkRef = useRef<THREE.InstancedMesh>(null);
  const redwoodCrownRef = useRef<THREE.InstancedMesh>(null);
  const stumpRef = useRef<THREE.InstancedMesh>(null);
  const mossyBoulderRef = useRef<THREE.InstancedMesh>(null);
  const angularCragRef = useRef<THREE.InstancedMesh>(null);
  const flatSlabRef = useRef<THREE.InstancedMesh>(null);
  const colossalMonolithRef = useRef<THREE.InstancedMesh>(null);
  const farCanopyRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const flowerRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const monolithRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Track snapped world cells so streaming updates stagger across frames cleanly (zero movement hitches)
  const snapRef = useRef({
    hasInit: false,
    r0x: Number.NaN,
    r0z: Number.NaN,
    r1x: Number.NaN,
    r1z: Number.NaN,
    r2x: Number.NaN,
    r2z: Number.NaN,
    riverZ: Number.NaN,
    nearTreeX: Number.NaN,
    nearTreeZ: Number.NaN,
    nearStoneX: Number.NaN,
    nearStoneZ: Number.NaN,
    farTreeX: Number.NaN,
    farTreeZ: Number.NaN,
    grassX: Number.NaN,
    grassZ: Number.NaN,
    dmgRev: -1,
    propRev: -1,
    craterR1: false,
    craterR2: false,
    craterFar: false,
    craterGrass: false,
  });

  const assets = useMemo(() => {
    const texPack = createProceduralPbrTexturePack();

    const ring0Geo = createClipmapGridGeometry(RING0_SIZE, RING0_SEGS);
    const ring1Geo = createClipmapGridGeometry(RING1_SIZE, RING1_SEGS);
    const ring2Geo = createClipmapGridGeometry(RING2_SIZE, RING2_SEGS);
    const terrainMat = createPhotorealTerrainMaterial(
      texPack.terrainDetailNormalMap,
      texPack.terrainDetailRoughnessMap
    );

    const riverGeo = createValleyRiverRibbonGeometry(240, 8);
    const riverMat = createPhotorealRiverWaterMaterial();

    const archGeos = DISTANT_STONE_ARCHES.map((spec) => createStratifiedArchGeometry(spec));
    const monolithGeos = FLOATING_MONOLITHS.map((spec) => createFloatingMonolithGeometry(spec));
    const rockMat = createStratifiedRockMaterial(
      texPack.terrainDetailNormalMap,
      texPack.terrainDetailRoughnessMap
    );

    const oakTrunkGeo = createOakTrunkGeometry();
    const elderTrunkGeo = createAncientElderTrunkGeometry();
    const pineTrunkGeo = createAlpinePineTrunkGeometry();
    const redwoodTrunkGeo = createColossalRedwoodTrunkGeometry();
    const stumpGeo = createSplinteredStumpGeometry();
    const barkMat = new THREE.MeshStandardMaterial({
      map: texPack.barkAlbedoMap,
      normalMap: texPack.barkNormalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.25,
    });
    injectPhotorealFoliageShader(barkMat, 0.04, 11.5, false, true);

    const oakCrownGeo = createOakCrownGeometry();
    const elderCrownGeo = createAncientElderCrownGeometry();
    const decidCrownMat = new THREE.MeshStandardMaterial({
      map: texPack.deciduousLeafMap,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.34,
    });
    injectPhotorealFoliageShader(decidCrownMat, 0.22, 11.2, false);

    const pineCrownGeo = createAlpinePineCrownGeometry();
    const redwoodCrownGeo = createColossalRedwoodCrownGeometry();
    const pineCrownMat = new THREE.MeshStandardMaterial({
      map: texPack.pineFrondMap,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.3,
    });
    injectPhotorealFoliageShader(pineCrownMat, 0.18, 13.5, false);

    const mossyBoulderGeo = createMossyBoulderGeometry();
    const angularCragGeo = createAngularCragGeometry();
    const flatSlabGeo = createFlatSlabGeometry();
    const colossalMonolithGeo = createColossalMonolithGeometry();
    const stonePropMat = createStylizedRockPropMaterial(
      texPack.terrainDetailNormalMap,
      texPack.terrainDetailRoughnessMap
    );

    const farCanopyGeo = createFarCanopySeaGeometry();
    const farCanopyMat = new THREE.MeshStandardMaterial({
      map: texPack.deciduousLeafMap,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.26,
    });
    injectPhotorealFoliageShader(farCanopyMat, 0.12, 11.0, true);

    const shrubGeo = createWildShrubGeometry();
    const shrubMat = new THREE.MeshStandardMaterial({
      map: texPack.deciduousLeafMap,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.32,
    });
    injectPhotorealFoliageShader(shrubMat, 0.11, 1.8, false);

    const grassGeo = createMeadowGrassTuftGeometry();
    const grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.3,
    });
    injectPhotorealFoliageShader(grassMat, 0.14, 0.82, false);

    const flowerGeo = createWhiteWildflowerClusterGeometry();
    const flowerMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.02,
      envMapIntensity: 0.35,
    });
    injectPhotorealFoliageShader(flowerMat, 0.11, 0.55, false);

    return {
      texPack,
      ring0Geo,
      ring1Geo,
      ring2Geo,
      terrainMat,
      riverGeo,
      riverMat,
      archGeos,
      monolithGeos,
      rockMat,
      oakTrunkGeo,
      elderTrunkGeo,
      pineTrunkGeo,
      redwoodTrunkGeo,
      stumpGeo,
      barkMat,
      oakCrownGeo,
      elderCrownGeo,
      decidCrownMat,
      pineCrownGeo,
      redwoodCrownGeo,
      pineCrownMat,
      mossyBoulderGeo,
      angularCragGeo,
      flatSlabGeo,
      colossalMonolithGeo,
      stonePropMat,
      farCanopyGeo,
      farCanopyMat,
      shrubGeo,
      shrubMat,
      grassGeo,
      grassMat,
      flowerGeo,
      flowerMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      assets.texPack.dispose();
      assets.ring0Geo.dispose();
      assets.ring1Geo.dispose();
      assets.ring2Geo.dispose();
      assets.terrainMat.dispose();
      assets.riverGeo.dispose();
      assets.riverMat.dispose();
      assets.archGeos.forEach((g) => g.dispose());
      assets.monolithGeos.forEach((g) => g.dispose());
      assets.rockMat.dispose();
      assets.oakTrunkGeo.dispose();
      assets.elderTrunkGeo.dispose();
      assets.pineTrunkGeo.dispose();
      assets.redwoodTrunkGeo.dispose();
      assets.stumpGeo.dispose();
      assets.barkMat.dispose();
      assets.oakCrownGeo.dispose();
      assets.elderCrownGeo.dispose();
      assets.decidCrownMat.dispose();
      assets.pineCrownGeo.dispose();
      assets.redwoodCrownGeo.dispose();
      assets.pineCrownMat.dispose();
      assets.mossyBoulderGeo.dispose();
      assets.angularCragGeo.dispose();
      assets.flatSlabGeo.dispose();
      assets.colossalMonolithGeo.dispose();
      assets.stonePropMat.dispose();
      assets.farCanopyGeo.dispose();
      assets.farCanopyMat.dispose();
      assets.shrubGeo.dispose();
      assets.shrubMat.dispose();
      assets.grassGeo.dispose();
      assets.grassMat.dispose();
      assets.flowerGeo.dispose();
      assets.flowerMat.dispose();
    };
  }, [assets]);

  useFrame(({ clock }, delta) => {
    tickDestructibleProps(Math.min(0.05, delta));

    const px = playerPosRef.current.x;
    const pz = playerPosRef.current.z;
    const snap = snapRef.current;
    const curDmgRev = getTerrainDamageRevision();
    const dmgDirty = curDmgRev !== snap.dmgRev;
    if (dmgDirty) {
      snap.dmgRev = curDmgRev;
      snap.craterR1 = true;
      snap.craterR2 = true;
      snap.craterFar = true;
      snap.craterGrass = true;
    }
    const curPropRev = getPropDamageRevision();
    const propDirty = curPropRev !== snap.propRev;
    if (propDirty) {
      snap.propRev = curPropRev;
    }

    const firstInit = !snap.hasInit;
    let didHeavyRebuild = false;

    // 1. Update inner Ring 0 immediately on crater impact or snap crossing
    const r0x = Math.round(px / RING0_SNAP) * RING0_SNAP;
    const r0z = Math.round(pz / RING0_SNAP) * RING0_SNAP;
    if (firstInit || dmgDirty || (!didHeavyRebuild && (r0x !== snap.r0x || r0z !== snap.r0z))) {
      snap.r0x = r0x;
      snap.r0z = r0z;
      updateClipmapGrid(assets.ring0Geo, r0x, r0z, RING0_SIZE, RING0_SEGS, 0, 0);
      if (ring0Ref.current) ring0Ref.current.position.set(r0x, 0, r0z);
      if (!firstInit) didHeavyRebuild = true;
    }

    const r1x = Math.round(px / RING1_SNAP) * RING1_SNAP;
    const r1z = Math.round(pz / RING1_SNAP) * RING1_SNAP;
    if (firstInit || (!didHeavyRebuild && (snap.craterR1 || r1x !== snap.r1x || r1z !== snap.r1z))) {
      snap.r1x = r1x;
      snap.r1z = r1z;
      snap.craterR1 = false;
      updateClipmapGrid(assets.ring1Geo, r1x, r1z, RING1_SIZE, RING1_SEGS, RING0_SIZE * 0.47, 0.65);
      if (ring1Ref.current) ring1Ref.current.position.set(r1x, 0, r1z);
      if (!firstInit) didHeavyRebuild = true;
    }

    const r2x = Math.round(px / RING2_SNAP) * RING2_SNAP;
    const r2z = Math.round(pz / RING2_SNAP) * RING2_SNAP;
    if (firstInit || (!didHeavyRebuild && (snap.craterR2 || r2x !== snap.r2x || r2z !== snap.r2z))) {
      snap.r2x = r2x;
      snap.r2z = r2z;
      snap.craterR2 = false;
      updateClipmapGrid(assets.ring2Geo, r2x, r2z, RING2_SIZE, RING2_SEGS, RING1_SIZE * 0.47, 4.5);
      if (ring2Ref.current) ring2Ref.current.position.set(r2x, 0, r2z);
      if (!firstInit) didHeavyRebuild = true;
    }

    // 2. Stream Valley River Water Spline Ribbon
    const riverZ = Math.round(pz / 220) * 220;
    if (firstInit || (!didHeavyRebuild && riverZ !== snap.riverZ)) {
      snap.riverZ = riverZ;
      updateValleyRiverRibbon(assets.riverGeo, riverZ, 2400, 240, 8);
      if (!firstInit) didHeavyRebuild = true;
    }

    // 3. Stream Near/Mid High-Detail Varied Forest Trees & Giant Groves (0..310m, 14m cells)
    const nearCell = TREE_NEAR_CELL_SIZE;
    const ntX = Math.round(px / (nearCell * 2)) * (nearCell * 2);
    const ntZ = Math.round(pz / (nearCell * 2)) * (nearCell * 2);
    if (
      firstInit ||
      dmgDirty ||
      propDirty ||
      (!didHeavyRebuild && (ntX !== snap.nearTreeX || ntZ !== snap.nearTreeZ))
    ) {
      snap.nearTreeX = ntX;
      snap.nearTreeZ = ntZ;
      if (!firstInit && !propDirty && !dmgDirty) didHeavyRebuild = true;

      const oTrunk = oakTrunkRef.current;
      const oCrown = oakCrownRef.current;
      const eTrunk = elderTrunkRef.current;
      const eCrown = elderCrownRef.current;
      const pTrunk = pineTrunkRef.current;
      const pCrown = pineCrownRef.current;
      const rTrunk = redwoodTrunkRef.current;
      const rCrown = redwoodCrownRef.current;
      const stumps = stumpRef.current;

      if (oTrunk && oCrown && eTrunk && eCrown && pTrunk && pCrown && rTrunk && rCrown && stumps) {
        const radiusCells = reducedEffects ? 17 : 22;
        const cOriginX = Math.round(ntX / nearCell);
        const cOriginZ = Math.round(ntZ / nearCell);
        const maxOak = reducedEffects ? 420 : MAX_NEAR_OAK;
        const maxElder = reducedEffects ? 300 : MAX_NEAR_ELDER;
        const maxPine = reducedEffects ? 420 : MAX_NEAR_PINE;
        const maxRedwood = reducedEffects ? 200 : MAX_NEAR_REDWOOD;
        let oT = 0, oC = 0;
        let eT = 0, eC = 0;
        let pT = 0, pC = 0;
        let rT = 0, rC = 0;
        let sCount = 0;

        for (let dz = -radiusCells; dz <= radiusCells; dz++) {
          for (let dx = -radiusCells; dx <= radiusCells; dx++) {
            if (dx * dx + dz * dz > radiusCells * radiusCells) continue;
            const tree = sampleCellTree(cOriginX + dx, cOriginZ + dz, nearCell, TREE_CELL_SALT);
            if (!tree) continue;

            // Destroyed trees display splintered stump once felling begins
            if (tree.destroyed && tree.fallProgress > 0.14 && sCount < MAX_STUMPS) {
              _dummy.position.set(tree.x, tree.y, tree.z);
              _dummy.rotation.set(0, tree.yaw, 0);
              const stumpScale =
                tree.scale *
                (tree.variant === 'ancient_elder' || tree.variant === 'colossal_redwood' ? 1.48 : 0.95);
              _dummy.scale.setScalar(stumpScale);
              _dummy.updateMatrix();
              stumps.setMatrixAt(sCount, _dummy.matrix);
              const dShade = 1 - tree.damageRatio * 0.25;
              _tmpColor.setRGB(dShade, dShade * 0.92, dShade * 0.85);
              stumps.setColorAt(sCount, _tmpColor);
              sCount++;
            }

            if (tree.destroyed && tree.fallProgress >= 0.99) {
              continue;
            }

            _dummy.position.set(tree.x, tree.y, tree.z);
            const fallEase = tree.destroyed ? 1 - Math.pow(1 - tree.fallProgress, 2) : 0;
            const tilt =
              (tree.leanAngle ?? 0) +
              Math.sin(tree.wobblePhase) * tree.wobble * 0.075 +
              fallEase * 1.48;
            if (Math.abs(tilt) > 0.004) {
              _yawQuat.setFromAxisAngle(_upAxis, tree.yaw);
              _leanAxis.set(-(tree.pushDirZ ?? 0), 0, tree.pushDirX ?? 1).normalize();
              _leanQuat.setFromAxisAngle(_leanAxis, tilt);
              _dummy.quaternion.copy(_leanQuat).multiply(_yawQuat);
            } else {
              _dummy.rotation.set(0, tree.yaw, 0);
            }
            const fallSink = tree.destroyed ? fallEase * 0.45 : 0;
            _dummy.position.y = tree.y - fallSink;
            _dummy.scale.setScalar(tree.scale);
            _dummy.updateMatrix();

            _tmpColor.setRGB(tree.tint[0], tree.tint[1], tree.tint[2]);
            const barkShade = 1 - tree.damageRatio * 0.42 - (tree.scorchFactor ?? 0) * 0.45;
            const barkR = Math.max(0.24, barkShade);
            const barkG = Math.max(0.2, barkShade * 0.95);
            const barkB = Math.max(0.18, barkShade * 0.9);

            if (tree.variant === 'colossal_redwood') {
              if (rT < maxRedwood) {
                rTrunk.setMatrixAt(rT, _dummy.matrix);
                _tmpColor.setRGB(barkR, barkG, barkB);
                rTrunk.setColorAt(rT, _tmpColor);
                rT++;
                if (!tree.crownStripped && rC < maxRedwood) {
                  rCrown.setMatrixAt(rC, _dummy.matrix);
                  _tmpColor.setRGB(tree.tint[0], tree.tint[1], tree.tint[2]);
                  rCrown.setColorAt(rC, _tmpColor);
                  rC++;
                }
              }
            } else if (tree.variant === 'alpine_pine') {
              if (pT < maxPine) {
                pTrunk.setMatrixAt(pT, _dummy.matrix);
                _tmpColor.setRGB(barkR, barkG, barkB);
                pTrunk.setColorAt(pT, _tmpColor);
                pT++;
                if (!tree.crownStripped && pC < maxPine) {
                  pCrown.setMatrixAt(pC, _dummy.matrix);
                  _tmpColor.setRGB(tree.tint[0], tree.tint[1], tree.tint[2]);
                  pCrown.setColorAt(pC, _tmpColor);
                  pC++;
                }
              }
            } else if (tree.variant === 'ancient_elder') {
              if (eT < maxElder) {
                eTrunk.setMatrixAt(eT, _dummy.matrix);
                _tmpColor.setRGB(barkR, barkG, barkB);
                eTrunk.setColorAt(eT, _tmpColor);
                eT++;
                if (!tree.crownStripped && eC < maxElder) {
                  eCrown.setMatrixAt(eC, _dummy.matrix);
                  _tmpColor.setRGB(tree.tint[0], tree.tint[1], tree.tint[2]);
                  eCrown.setColorAt(eC, _tmpColor);
                  eC++;
                }
              }
            } else {
              if (oT < maxOak) {
                oTrunk.setMatrixAt(oT, _dummy.matrix);
                _tmpColor.setRGB(barkR, barkG, barkB);
                oTrunk.setColorAt(oT, _tmpColor);
                oT++;
                if (!tree.crownStripped && oC < maxOak) {
                  oCrown.setMatrixAt(oC, _dummy.matrix);
                  _tmpColor.setRGB(tree.tint[0], tree.tint[1], tree.tint[2]);
                  oCrown.setColorAt(oC, _tmpColor);
                  oC++;
                }
              }
            }
          }
        }

        const flushPair = (
          tr: THREE.InstancedMesh,
          tCount: number,
          cr: THREE.InstancedMesh,
          cCount: number
        ) => {
          tr.count = tCount;
          cr.count = cCount;
          tr.instanceMatrix.needsUpdate = true;
          if (tr.instanceColor) tr.instanceColor.needsUpdate = true;
          cr.instanceMatrix.needsUpdate = true;
          if (cr.instanceColor) cr.instanceColor.needsUpdate = true;
        };
        flushPair(oTrunk, oT, oCrown, oC);
        flushPair(eTrunk, eT, eCrown, eC);
        flushPair(pTrunk, pT, pCrown, pC);
        flushPair(rTrunk, rT, rCrown, rC);
        stumps.count = sCount;
        stumps.instanceMatrix.needsUpdate = true;
        if (stumps.instanceColor) stumps.instanceColor.needsUpdate = true;
      }
    }

    // 3B. Stream Multi-Variant Sculpted Boulders, Crags, Slabs & Enormous Monolith Formations
    const stoneCell = STONE_NEAR_CELL_SIZE;
    const nsX = Math.round(px / (stoneCell * 2)) * (stoneCell * 2);
    const nsZ = Math.round(pz / (stoneCell * 2)) * (stoneCell * 2);
    if (
      firstInit ||
      dmgDirty ||
      propDirty ||
      (!didHeavyRebuild && (nsX !== snap.nearStoneX || nsZ !== snap.nearStoneZ))
    ) {
      snap.nearStoneX = nsX;
      snap.nearStoneZ = nsZ;
      if (!firstInit && !propDirty && !dmgDirty) didHeavyRebuild = true;

      const mBould = mossyBoulderRef.current;
      const aCrag = angularCragRef.current;
      const fSlab = flatSlabRef.current;
      const cMono = colossalMonolithRef.current;

      if (mBould && aCrag && fSlab && cMono) {
        const sRadiusCells = reducedEffects ? 15 : 20; // ~360m stone visibility
        const sOriginX = Math.round(nsX / stoneCell);
        const sOriginZ = Math.round(nsZ / stoneCell);
        let mC = 0, aC = 0, fC = 0, monoC = 0;

        for (let dz = -sRadiusCells; dz <= sRadiusCells; dz++) {
          for (let dx = -sRadiusCells; dx <= sRadiusCells; dx++) {
            if (dx * dx + dz * dz > sRadiusCells * sRadiusCells) continue;
            const st = sampleCellStone(sOriginX + dx, sOriginZ + dz, stoneCell, STONE_CELL_SALT);
            if (!st || st.destroyed) continue;

            const jolt = Math.sin(st.wobblePhase) * st.wobble * 0.055;
            _dummy.position.set(st.x, st.y, st.z);
            _dummy.rotation.set(st.pitchTilt + jolt, st.yaw, st.rollTilt - jolt * 0.8);
            _dummy.scale.set(st.scale, st.scale * st.scaleYMult, st.scale);
            _dummy.updateMatrix();
            _tmpColor.setRGB(st.tint[0], st.tint[1], st.tint[2]);

            if (st.variant === 'colossal_monolith') {
              if (monoC < MAX_STONES_MONOLITH) {
                cMono.setMatrixAt(monoC, _dummy.matrix);
                cMono.setColorAt(monoC, _tmpColor);
                monoC++;
              }
            } else if (st.variant === 'angular_crag') {
              if (aC < MAX_STONES_CRAG) {
                aCrag.setMatrixAt(aC, _dummy.matrix);
                aCrag.setColorAt(aC, _tmpColor);
                aC++;
              }
            } else if (st.variant === 'flat_slab') {
              if (fC < MAX_STONES_SLAB) {
                fSlab.setMatrixAt(fC, _dummy.matrix);
                fSlab.setColorAt(fC, _tmpColor);
                fC++;
              }
            } else if (mC < MAX_STONES_MOSSY) {
              mBould.setMatrixAt(mC, _dummy.matrix);
              mBould.setColorAt(mC, _tmpColor);
              mC++;
            }
          }
        }

        const flushStone = (m: THREE.InstancedMesh, cnt: number) => {
          m.count = cnt;
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
        };
        flushStone(mBould, mC);
        flushStone(aCrag, aC);
        flushStone(fSlab, fC);
        flushStone(cMono, monoC);
      }
    }

    // 4. Stream Endless Valley Forest Canopy Sea (~190m..1,560m around player, ~2x fewer cell evals)
    const farCell = 34;
    const ftX = Math.round(px / 136) * 136;
    const ftZ = Math.round(pz / 136) * 136;
    if (firstInit || (!didHeavyRebuild && (snap.craterFar || ftX !== snap.farTreeX || ftZ !== snap.farTreeZ))) {
      snap.farTreeX = ftX;
      snap.farTreeZ = ftZ;
      snap.craterFar = false;
      if (!firstInit) didHeavyRebuild = true;

      const farMesh = farCanopyRef.current;
      if (farMesh) {
        const outerRCells = reducedEffects ? 34 : 46; // ~1,564m panoramic forest valley sea
        const innerSkipSq = (reducedEffects ? 6 : 8) ** 2;
        const cOriginX = Math.round(ftX / farCell);
        const cOriginZ = Math.round(ftZ / farCell);
        const maxFar = reducedEffects ? 3000 : MAX_FAR_CANOPY;
        let fCount = 0;

        for (let dz = -outerRCells; dz <= outerRCells && fCount < maxFar; dz++) {
          for (let dx = -outerRCells; dx <= outerRCells && fCount < maxFar; dx++) {
            const d2 = dx * dx + dz * dz;
            if (d2 < innerSkipSq || d2 > outerRCells * outerRCells) continue;

            const tree = sampleCellTree(cOriginX + dx, cOriginZ + dz, farCell, 7);
            if (!tree || tree.crownStripped || tree.destroyed) continue;

            const crownScale = tree.scale * 1.68;
            _dummy.position.set(tree.x, tree.y - 0.5, tree.z);
            _dummy.rotation.set(0, tree.yaw, 0);
            _dummy.scale.set(crownScale, crownScale * (tree.isPine ? 1.25 : 0.96), crownScale);
            _dummy.updateMatrix();
            farMesh.setMatrixAt(fCount, _dummy.matrix);

            // Subtle tonal depth variation across the continuous valley forest canopy
            const patchTint = 0.86 + (fbm2D(tree.x * 0.008, tree.z * 0.008, 2) * 0.5 + 0.5) * 0.3;
            _tmpColor.setRGB(
              Math.min(1, tree.tint[0] * patchTint * 1.15),
              Math.min(1, tree.tint[1] * patchTint * 1.15),
              Math.min(1, tree.tint[2] * patchTint * 1.1)
            );
            farMesh.setColorAt(fCount, _tmpColor);
            fCount++;
          }
        }

        farMesh.count = fCount;
        farMesh.instanceMatrix.needsUpdate = true;
        if (farMesh.instanceColor) farMesh.instanceColor.needsUpdate = true;
      }
    }

    // 5. Stream Foreground Lush Grass Blades, White Wildflowers & Meadow Scrub Bushes
    const gSnapX = Math.round(px / 12) * 12;
    const gSnapZ = Math.round(pz / 12) * 12;
    if (
      firstInit ||
      (!didHeavyRebuild && (snap.craterGrass || gSnapX !== snap.grassX || gSnapZ !== snap.grassZ))
    ) {
      snap.grassX = gSnapX;
      snap.grassZ = gSnapZ;
      snap.craterGrass = false;
      if (!firstInit) didHeavyRebuild = true;

      const gMesh = grassRef.current;
      const fMesh = flowerRef.current;
      const sMesh = shrubRef.current;

      if (gMesh && fMesh && sMesh) {
        const grassCell = 2.6;
        const gRad = reducedEffects ? 20 : 28; // ~73m meadow grass radius
        const cX = Math.round(gSnapX / grassCell);
        const cZ = Math.round(gSnapZ / grassCell);
        const maxG = reducedEffects ? 1500 : MAX_GRASS_TUFTS;
        const maxF = reducedEffects ? 340 : MAX_WILDFLOWERS;
        const maxS = reducedEffects ? 110 : MAX_SHRUBS;
        let gCount = 0;
        let fCount = 0;
        let sCount = 0;

        for (let dz = -gRad; dz <= gRad; dz++) {
          for (let dx = -gRad; dx <= gRad; dx++) {
            if (dx * dx + dz * dz > gRad * gRad) continue;
            const cx = cX + dx;
            const cz = cZ + dz;
            const r0 = hash2D(cx * 3 + 17, cz * 7 - 23);
            const r1 = hash2D(cx * 5 - 31, cz * 11 + 13);
            const r2 = hash2D(cx * 13 + 7, cz * 17 - 41);

            const wx = (cx + 0.1 + r0 * 0.8) * grassCell;
            const wz = (cz + 0.1 + r1 * 0.8) * grassCell;
            const blast = sampleTerrainBlastFlora(wx, wz, true);
            if (blast.obliterated) continue;
            const scorch = blast.scorchFactor;
            // Thin out scorched meadow tufts closest to blast rim so ash earth shows through
            if (scorch > 0.35 && r0 < scorch * 0.78) continue;

            const biome = samplePhotorealBiome(wx, wz);

            if (biome.height < PHOTOREAL_WATER_LEVEL + 1.35 || biome.alpineFactor > 0.45) continue;

            const wantsGrass = gCount < maxG && r2 < 0.56 + biome.meadowMask * 0.34;
            const wantsFlower =
              fCount < maxF && scorch < 0.18 && biome.meadowMask > 0.35 && r2 > 0.86;
            const wantsShrub = sCount < maxS && r2 < 0.065;
            if (!wantsGrass && !wantsFlower && !wantsShrub) continue;

            getPhotorealTerrainNormal(wx, wz, _tmpNorm);
            if (_tmpNorm.y < (scorch > 0.15 ? 0.62 : 0.78)) continue;

            // Grass tufts carpeting sunlit bluff meadows & woodland edges (charred near craters)
            if (gCount < maxG && r2 < 0.56 + biome.meadowMask * 0.34) {
              const sc = (0.82 + r0 * 0.76) * (1 - scorch * 0.48);
              _dummy.position.set(wx, biome.height - 0.05, wz);
              _dummy.rotation.set(0, r1 * Math.PI * 2, 0);
              _dummy.scale.set(sc, sc * (0.85 + r2 * 0.45) * (1 - scorch * 0.35), sc);
              _dummy.updateMatrix();
              gMesh.setMatrixAt(gCount, _dummy.matrix);

              const sunShade = 0.82 + r0 * 0.34;
              const gr = sunShade * (1 - scorch * 0.82) + 0.12 * scorch;
              const gg = sunShade * (0.98 + r1 * 0.08) * (1 - scorch * 0.90) + 0.06 * scorch;
              const gb = sunShade * 0.88 * (1 - scorch * 0.88) + 0.05 * scorch;
              _tmpColor.setRGB(gr, gg, gb);
              gMesh.setColorAt(gCount, _tmpColor);
              gCount++;
            }

            // Crisp white wildflower patches (incinerated wherever scorch > 0.18)
            if (
              fCount < maxF &&
              scorch < 0.18 &&
              biome.meadowMask > 0.35 &&
              r2 > 0.86 &&
              Math.hypot(wx, wz) > 4.5
            ) {
              const sc = 0.78 + r1 * 0.62;
              _dummy.position.set(wx, biome.height - 0.03, wz);
              _dummy.rotation.set(0, r0 * Math.PI * 2, 0);
              _dummy.scale.setScalar(sc);
              _dummy.updateMatrix();
              fMesh.setMatrixAt(fCount, _dummy.matrix);
              fCount++;
            }

            // Gnarled leafy shrubs along cliff rim & meadow clearings (charred in scorch ring)
            if (
              sCount < maxS &&
              r2 < 0.065 &&
              Math.hypot(wx, wz - 8) > 15
            ) {
              const sc = (0.65 + r0 * 0.85) * (1 - scorch * 0.35);
              _dummy.position.set(wx, biome.height - 0.12, wz);
              _dummy.rotation.set(0, r1 * Math.PI * 2, 0);
              _dummy.scale.setScalar(sc);
              _dummy.updateMatrix();
              sMesh.setMatrixAt(sCount, _dummy.matrix);
              _tmpColor.setRGB(
                (0.24 + r0 * 0.1) * (1 - scorch * 0.75) + 0.09 * scorch,
                (0.39 + r1 * 0.12) * (1 - scorch * 0.88) + 0.05 * scorch,
                0.14 * (1 - scorch * 0.85) + 0.04 * scorch
              );
              sMesh.setColorAt(sCount, _tmpColor);
              sCount++;
            }
          }
        }

        gMesh.count = gCount;
        fMesh.count = fCount;
        sMesh.count = sCount;
        gMesh.instanceMatrix.needsUpdate = true;
        if (gMesh.instanceColor) gMesh.instanceColor.needsUpdate = true;
        fMesh.instanceMatrix.needsUpdate = true;
        sMesh.instanceMatrix.needsUpdate = true;
        if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
      }
    }

    snap.hasInit = true;

    // 6. Subtle majestic floating drift on distant Sky-Cliff Monoliths
    const t = clock.getElapsedTime();
    for (let i = 0; i < FLOATING_MONOLITHS.length; i++) {
      const m = monolithRefs.current[i];
      if (!m) continue;
      const spec = FLOATING_MONOLITHS[i];
      m.position.y = spec.y + Math.sin(t * 0.28 + spec.bobPhase) * 2.4;
    }
  });

  return (
    <group>
      {/* 3-Ring Seamless Streaming Procedural PBR Terrain Clipmap (1,000 km Continent) */}
      <mesh
        ref={ring0Ref}
        geometry={assets.ring0Geo}
        material={assets.terrainMat}
        receiveShadow
        frustumCulled={false}
      />
      <mesh
        ref={ring1Ref}
        geometry={assets.ring1Geo}
        material={assets.terrainMat}
        receiveShadow
        frustumCulled={false}
      />
      <mesh
        ref={ring2Ref}
        geometry={assets.ring2Geo}
        material={assets.terrainMat}
        frustumCulled={false}
      />

      {/* Sunlit Winding Valley River (Procedural PBR Reflective Water) */}
      <mesh
        ref={riverRef}
        geometry={assets.riverGeo}
        material={assets.riverMat}
        frustumCulled={false}
        renderOrder={2}
      />

      {/* Monumental Stratified Natural Stone Arches spanning the forest valleys */}
      {DISTANT_STONE_ARCHES.map((spec, idx) => (
        <mesh
          key={`stone-arch-${idx}`}
          geometry={assets.archGeos[idx]}
          material={assets.rockMat}
          position={[spec.centerX, 0, spec.centerZ]}
          rotation={[0, spec.yaw, 0]}
          castShadow={idx === 0}
          receiveShadow
        />
      ))}

      {/* Towering Floating Sky-Cliff Monoliths drifting high in the distance */}
      {FLOATING_MONOLITHS.map((spec, idx) => (
        <mesh
          key={`sky-monolith-${idx}`}
          ref={(el) => {
            monolithRefs.current[idx] = el;
          }}
          geometry={assets.monolithGeos[idx]}
          material={assets.rockMat}
          position={[spec.x, spec.y, spec.z]}
          rotation={[0, spec.yaw, 0]}
        />
      ))}

      {/* Tier 1: High-Detail Streaming Multi-Species Forest & Titan Groves (Near/Mid 310m) */}
      <instancedMesh
        ref={oakTrunkRef}
        args={[assets.oakTrunkGeo, assets.barkMat, MAX_NEAR_OAK]}
        castShadow={!reducedEffects}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={oakCrownRef}
        args={[assets.oakCrownGeo, assets.decidCrownMat, MAX_NEAR_OAK]}
        castShadow={!reducedEffects}
        frustumCulled={false}
      />
      <instancedMesh
        ref={elderTrunkRef}
        args={[assets.elderTrunkGeo, assets.barkMat, MAX_NEAR_ELDER]}
        castShadow={!reducedEffects}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={elderCrownRef}
        args={[assets.elderCrownGeo, assets.decidCrownMat, MAX_NEAR_ELDER]}
        castShadow={!reducedEffects}
        frustumCulled={false}
      />
      <instancedMesh
        ref={pineTrunkRef}
        args={[assets.pineTrunkGeo, assets.barkMat, MAX_NEAR_PINE]}
        castShadow={!reducedEffects}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={pineCrownRef}
        args={[assets.pineCrownGeo, assets.pineCrownMat, MAX_NEAR_PINE]}
        castShadow={!reducedEffects}
        frustumCulled={false}
      />
      <instancedMesh
        ref={redwoodTrunkRef}
        args={[assets.redwoodTrunkGeo, assets.barkMat, MAX_NEAR_REDWOOD]}
        castShadow={!reducedEffects}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={redwoodCrownRef}
        args={[assets.redwoodCrownGeo, assets.pineCrownMat, MAX_NEAR_REDWOOD]}
        castShadow={!reducedEffects}
        frustumCulled={false}
      />
      <instancedMesh
        ref={stumpRef}
        args={[assets.stumpGeo, assets.barkMat, MAX_STUMPS]}
        receiveShadow
        frustumCulled={false}
      />

      {/* Sculpted Multi-Variant Boulders, Crags, Slabs & Enormous Stone Monoliths */}
      <instancedMesh
        ref={mossyBoulderRef}
        args={[assets.mossyBoulderGeo, assets.stonePropMat, MAX_STONES_MOSSY]}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={angularCragRef}
        args={[assets.angularCragGeo, assets.stonePropMat, MAX_STONES_CRAG]}
        castShadow={!reducedEffects}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={flatSlabRef}
        args={[assets.flatSlabGeo, assets.stonePropMat, MAX_STONES_SLAB]}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={colossalMonolithRef}
        args={[assets.colossalMonolithGeo, assets.stonePropMat, MAX_STONES_MONOLITH]}
        castShadow
        receiveShadow
        frustumCulled={false}
      />

      {/* Tier 2: Endless Valley Forest Canopy Sea */}
      <instancedMesh
        ref={farCanopyRef}
        args={[assets.farCanopyGeo, assets.farCanopyMat, MAX_FAR_CANOPY]}
        frustumCulled={false}
      />

      {/* Foreground Sunlit Meadow Grass Blades, Crisp White Wildflowers & Scrub Bushes */}
      <instancedMesh
        ref={grassRef}
        args={[assets.grassGeo, assets.grassMat, MAX_GRASS_TUFTS]}
        receiveShadow={!reducedEffects}
        frustumCulled={false}
      />
      <instancedMesh
        ref={flowerRef}
        args={[assets.flowerGeo, assets.flowerMat, MAX_WILDFLOWERS]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={shrubRef}
        args={[assets.shrubGeo, assets.shrubMat, MAX_SHRUBS]}
        frustumCulled={false}
      />
    </group>
  );
}
