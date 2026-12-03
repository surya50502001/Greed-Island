import * as THREE from 'three';

/**
 * Pure procedural sculpted BufferGeometry builders for multi-species realistic-yet-NPR
 * trees, splintered stumps, and stratified boulders / colossal stone monoliths.
 *
 * Strictly zero raw Three.js geometric primitives (Box/Sphere/Cylinder/Cone/Torus);
 * every asset is built parametrically from fluted splines, branched limb tubes, cupped
 * botanical frond clusters, and Voronoi-planar fractured rock polyhedra.
 */

interface MeshBuilderBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

function createEmptyBuffers(): MeshBuilderBuffers {
  return {
    positions: [],
    normals: [],
    uvs: [],
    colors: [],
    indices: [],
  };
}

function finalizeBuffers(buf: MeshBuilderBuffers, recomputeNormals = false): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  if (buf.normals.length === buf.positions.length && !recomputeNormals) {
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  }
  geo.setIndex(buf.indices);
  if (recomputeNormals || buf.normals.length !== buf.positions.length) {
    geo.computeVertexNormals();
  }
  return geo;
}

function hashFloat(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Appends an organic fluted limb or trunk following a 3D spline with root buttresses,
 * gnarl twist, and taperedbark vertex AO colors into `buf`.
 */
function appendSculptedLimbTube(
  buf: MeshBuilderBuffers,
  opts: {
    startX: number;
    startY: number;
    startZ: number;
    endX: number;
    endY: number;
    endZ: number;
    midOffsetX: number;
    midOffsetY: number;
    midOffsetZ: number;
    baseRadius: number;
    topRadius: number;
    segU: number;
    segV: number;
    rootFlare?: number;
    fluteCount?: number;
    fluteAmp?: number;
    twist?: number;
    uvScaleY?: number;
    baseAo?: number;
    topAo?: number;
    shatteredCap?: boolean;
  }
): void {
  const vertBase = buf.positions.length / 3;
  const p0 = new THREE.Vector3(opts.startX, opts.startY, opts.startZ);
  const p1 = new THREE.Vector3(
    (opts.startX + opts.endX) * 0.5 + opts.midOffsetX,
    (opts.startY + opts.endY) * 0.5 + opts.midOffsetY,
    (opts.startZ + opts.endZ) * 0.5 + opts.midOffsetZ
  );
  const p2 = new THREE.Vector3(opts.endX, opts.endY, opts.endZ);

  const center = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const normalRef = new THREE.Vector3(0, 0, 1);
  const binormal = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const fluteN = opts.fluteCount ?? 5;
  const fluteA = opts.fluteAmp ?? 0.14;
  const flare = opts.rootFlare ?? 0;
  const twist = opts.twist ?? 0.4;
  const uvYScale = opts.uvScaleY ?? 2.4;
  const baseAo = opts.baseAo ?? 0.52;
  const topAo = opts.topAo ?? 0.94;

  for (let iv = 0; iv <= opts.segV; iv++) {
    const t = iv / opts.segV;
    const inv = 1 - t;
    // Quadratic Bezier spine position
    center.set(
      inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x,
      inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y,
      inv * inv * p0.z + 2 * inv * t * p1.z + t * t * p2.z
    );
    tangent
      .set(
        2 * inv * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
        2 * inv * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
        2 * inv * (p1.z - p0.z) + 2 * t * (p2.z - p1.z)
      )
      .normalize();

    if (Math.abs(tangent.dot(normalRef)) > 0.92) {
      normalRef.set(1, 0, 0);
    } else {
      normalRef.set(0, 0, 1);
    }
    binormal.crossVectors(tangent, normalRef).normalize();
    radial.crossVectors(binormal, tangent).normalize();

    const rootEase = t < 0.28 ? Math.pow(1 - t / 0.28, 2) * flare : 0;
    const baseR = THREE.MathUtils.lerp(opts.baseRadius, opts.topRadius, Math.pow(t, 0.78)) + rootEase;
    const ao = THREE.MathUtils.lerp(baseAo, topAo, Math.min(1, t * 1.25));
    const mossTint = flare > 0 && t < 0.2 ? (1 - t / 0.2) * 0.12 : 0;

    for (let iu = 0; iu <= opts.segU; iu++) {
      const u = iu / opts.segU;
      const ang = u * Math.PI * 2 + t * twist;
      const fluteFactor =
        t < 0.42
          ? 1 + Math.sin(ang * fluteN + t * 2.2) * fluteA * (1 - t / 0.42)
          : 1 + Math.sin(ang * (fluteN - 1)) * (fluteA * 0.25);

      const r = baseR * fluteFactor;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      let vx = center.x + (radial.x * cosA + binormal.x * sinA) * r;
      let vy = center.y + (radial.y * cosA + binormal.y * sinA) * r;
      let vz = center.z + (radial.z * cosA + binormal.z * sinA) * r;

      // Optional splintered crown peaks for felled/snapped trunks & stumps
      if (opts.shatteredCap && iv === opts.segV) {
        const spike = 0.08 + hashFloat(iu * 3.7 + 1.9) * 0.42;
        vy += (iu % 2 === 0 ? 1 : -0.35) * spike;
        vx += cosA * 0.04;
        vz += sinA * 0.04;
      }

      buf.positions.push(vx, vy, vz);
      buf.uvs.push(u, t * uvYScale);
      buf.colors.push(ao - mossTint * 0.45, ao + mossTint * 0.55, ao - mossTint * 0.65);
    }
  }

  for (let iv = 0; iv < opts.segV; iv++) {
    for (let iu = 0; iu < opts.segU; iu++) {
      const a = vertBase + iv * (opts.segU + 1) + iu;
      const b = a + 1;
      const c = a + (opts.segU + 1);
      const d = c + 1;
      buf.indices.push(a, c, b, b, c, d);
    }
  }

  // Optional jagged heartwood cap for splintered stumps
  if (opts.shatteredCap) {
    const capCenterIdx = buf.positions.length / 3;
    buf.positions.push(p2.x, p2.y + 0.06, p2.z);
    buf.uvs.push(0.5, 0.5);
    buf.colors.push(1.02, 0.88, 0.62); // pale warm exposed heartwood
    const topRingStart = vertBase + opts.segV * (opts.segU + 1);
    for (let iu = 0; iu < opts.segU; iu++) {
      buf.indices.push(topRingStart + iu, capCenterIdx, topRingStart + iu + 1);
    }
  }
}

/** Variant 0 Trunk: Gnarled Broadleaf Oak with spreading heavy limbs. */
export function createOakTrunkGeometry(): THREE.BufferGeometry {
  const buf = createEmptyBuffers();
  appendSculptedLimbTube(buf, {
    startX: 0,
    startY: -0.35,
    startZ: 0,
    endX: 0.25,
    endY: 5.5,
    endZ: -0.15,
    midOffsetX: -0.28,
    midOffsetY: 0,
    midOffsetZ: 0.22,
    baseRadius: 0.46,
    topRadius: 0.16,
    segU: 10,
    segV: 8,
    rootFlare: 0.34,
    fluteCount: 5,
    fluteAmp: 0.18,
    twist: 0.55,
  });

  // 4 primary spreading oak limbs
  const limbs = [
    { sy: 3.1, ex: 1.75, ey: 5.45, ez: 0.65, mx: 0.45, mz: 0.15, br: 0.18, tr: 0.06 },
    { sy: 3.5, ex: -1.65, ey: 5.7, ez: 0.85, mx: -0.35, mz: 0.25, br: 0.17, tr: 0.06 },
    { sy: 3.8, ex: 0.45, ey: 6.1, ez: -1.65, mx: 0.15, mz: -0.45, br: 0.16, tr: 0.05 },
    { sy: 4.3, ex: -0.95, ey: 6.5, ez: -1.05, mx: -0.2, mz: -0.2, br: 0.14, tr: 0.05 },
  ];
  for (const lm of limbs) {
    appendSculptedLimbTube(buf, {
      startX: 0.08,
      startY: lm.sy,
      startZ: -0.05,
      endX: lm.ex,
      endY: lm.ey,
      endZ: lm.ez,
      midOffsetX: lm.mx,
      midOffsetY: 0.28,
      midOffsetZ: lm.mz,
      baseRadius: lm.br,
      topRadius: lm.tr,
      segU: 6,
      segV: 4,
      twist: 0.25,
      baseAo: 0.72,
      topAo: 0.96,
    });
  }
  return finalizeBuffers(buf, true);
}

/** Variant 1 Trunk: Cathedral Ancient Elder with colossal fluted buttresses and forked weeping limbs. */
export function createAncientElderTrunkGeometry(): THREE.BufferGeometry {
  const buf = createEmptyBuffers();
  appendSculptedLimbTube(buf, {
    startX: 0,
    startY: -0.55,
    startZ: 0,
    endX: -0.35,
    endY: 6.8,
    endZ: 0.2,
    midOffsetX: 0.42,
    midOffsetY: 0.1,
    midOffsetZ: -0.35,
    baseRadius: 0.72,
    topRadius: 0.22,
    segU: 12,
    segV: 9,
    rootFlare: 0.62,
    fluteCount: 6,
    fluteAmp: 0.24,
    twist: 0.95,
    uvScaleY: 3.2,
  });

  // Heavy bifurcated cathedral trunk arm
  appendSculptedLimbTube(buf, {
    startX: 0.12,
    startY: 2.8,
    startZ: -0.08,
    endX: 2.35,
    endY: 6.9,
    endZ: 1.45,
    midOffsetX: 0.55,
    midOffsetY: 0.65,
    midOffsetZ: 0.3,
    baseRadius: 0.34,
    topRadius: 0.11,
    segU: 7,
    segV: 5,
    twist: 0.45,
    baseAo: 0.68,
    topAo: 0.95,
  });

  const branches = [
    { sy: 4.1, ex: -2.65, ey: 6.7, ez: 1.35, mx: -0.6, mz: 0.35 },
    { sy: 4.6, ex: 1.55, ey: 7.5, ez: -2.45, mx: 0.4, mz: -0.65 },
    { sy: 5.0, ex: -1.95, ey: 7.6, ez: -1.95, mx: -0.4, mz: -0.45 },
    { sy: 5.6, ex: 0.35, ey: 8.4, ez: 2.15, mx: 0.1, mz: 0.55 },
  ];
  for (const br of branches) {
    appendSculptedLimbTube(buf, {
      startX: -0.1,
      startY: br.sy,
      startZ: 0.05,
      endX: br.ex,
      endY: br.ey,
      endZ: br.ez,
      midOffsetX: br.mx,
      midOffsetY: 0.45,
      midOffsetZ: br.mz,
      baseRadius: 0.21,
      topRadius: 0.07,
      segU: 6,
      segV: 4,
      twist: 0.2,
      baseAo: 0.72,
      topAo: 0.96,
    });
  }
  return finalizeBuffers(buf, true);
}

/** Variant 2 Trunk: Alpine Conifer Spruce straight tapering trunk with branch collars. */
export function createAlpinePineTrunkGeometry(): THREE.BufferGeometry {
  const buf = createEmptyBuffers();
  appendSculptedLimbTube(buf, {
    startX: 0,
    startY: -0.35,
    startZ: 0,
    endX: 0.12,
    endY: 10.6,
    endZ: -0.08,
    midOffsetX: -0.12,
    midOffsetY: 0,
    midOffsetZ: 0.1,
    baseRadius: 0.39,
    topRadius: 0.055,
    segU: 9,
    segV: 9,
    rootFlare: 0.26,
    fluteCount: 5,
    fluteAmp: 0.14,
    twist: 0.25,
    uvScaleY: 3.6,
  });

  // Lower dead resinous branch stubs
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4;
    const y = 2.0 + i * 0.95;
    appendSculptedLimbTube(buf, {
      startX: 0,
      startY: y,
      startZ: 0,
      endX: Math.cos(a) * 1.25,
      endY: y - 0.18,
      endZ: Math.sin(a) * 1.25,
      midOffsetX: Math.cos(a) * 0.25,
      midOffsetY: 0.1,
      midOffsetZ: Math.sin(a) * 0.25,
      baseRadius: 0.09,
      topRadius: 0.025,
      segU: 5,
      segV: 3,
      baseAo: 0.65,
      topAo: 0.85,
    });
  }
  return finalizeBuffers(buf, true);
}

/** Variant 3 Trunk: Colossal Redwood World-Conifer with deeply fluted massive base and high canopy limbs. */
export function createColossalRedwoodTrunkGeometry(): THREE.BufferGeometry {
  const buf = createEmptyBuffers();
  appendSculptedLimbTube(buf, {
    startX: 0,
    startY: -0.75,
    startZ: 0,
    endX: 0.18,
    endY: 11.8,
    endZ: 0.12,
    midOffsetX: -0.15,
    midOffsetY: 0,
    midOffsetZ: -0.1,
    baseRadius: 0.86,
    topRadius: 0.16,
    segU: 12,
    segV: 10,
    rootFlare: 0.72,
    fluteCount: 7,
    fluteAmp: 0.26,
    twist: 0.38,
    uvScaleY: 4.5,
  });

  const highBoughs = [
    { y: 5.5, a: 0.2, len: 2.35 },
    { y: 6.4, a: 2.3, len: 2.15 },
    { y: 7.3, a: 4.2, len: 2.05 },
    { y: 8.4, a: 1.1, len: 1.75 },
    { y: 9.5, a: 3.4, len: 1.45 },
  ];
  for (const b of highBoughs) {
    appendSculptedLimbTube(buf, {
      startX: 0,
      startY: b.y,
      startZ: 0,
      endX: Math.cos(b.a) * b.len,
      endY: b.y + 0.55,
      endZ: Math.sin(b.a) * b.len,
      midOffsetX: Math.cos(b.a) * 0.45,
      midOffsetY: -0.22,
      midOffsetZ: Math.sin(b.a) * 0.45,
      baseRadius: 0.22,
      topRadius: 0.06,
      segU: 6,
      segV: 4,
      baseAo: 0.68,
      topAo: 0.92,
    });
  }
  return finalizeBuffers(buf, true);
}

/** Shattered splintered stump revealed cleanly when any tree is felled/chopped down. */
export function createSplinteredStumpGeometry(): THREE.BufferGeometry {
  const buf = createEmptyBuffers();
  appendSculptedLimbTube(buf, {
    startX: 0,
    startY: -0.35,
    startZ: 0,
    endX: 0.04,
    endY: 1.18,
    endZ: -0.02,
    midOffsetX: -0.02,
    midOffsetY: 0,
    midOffsetZ: 0.02,
    baseRadius: 0.56,
    topRadius: 0.42,
    segU: 11,
    segV: 4,
    rootFlare: 0.42,
    fluteCount: 5,
    fluteAmp: 0.22,
    twist: 0.15,
    uvScaleY: 0.9,
    baseAo: 0.54,
    topAo: 0.88,
    shatteredCap: true,
  });
  return finalizeBuffers(buf, true);
}

export interface FrondCardSpec {
  cx: number;
  cy: number;
  cz: number;
  size: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  cup: number;
  ao: number;
}

/**
 * Shared curved botanical frond patch assembler with sunlit dome normals and deep NPR vertex AO.
 */
export function buildBotanicalCanopyGeometry(cardSpecs: ReadonlyArray<FrondCardSpec>): THREE.BufferGeometry {
  const buf = createEmptyBuffers();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const vPos = new THREE.Vector3();
  const vNorm = new THREE.Vector3();

  let avgY = 0;
  for (const s of cardSpecs) avgY += s.cy;
  avgY /= Math.max(1, cardSpecs.length);

  let vertBase = 0;
  for (const spec of cardSpecs) {
    e.set(spec.rotX, spec.rotY, spec.rotZ);
    q.setFromEuler(e);
    const half = spec.size * 0.5;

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
        buf.positions.push(wx, wy, wz);

        vNorm.set(wx, (wy - avgY) * 1.18 + 1.5, wz).normalize();
        buf.normals.push(vNorm.x, vNorm.y, vNorm.z);
        buf.uvs.push(u, v);

        const shade = Math.max(0.42, Math.min(1.16, spec.ao + (wy - avgY) * 0.085));
        buf.colors.push(shade, shade, shade);
      }
    }

    for (let iy = 0; iy < 2; iy++) {
      for (let ix = 0; ix < 2; ix++) {
        const a = vertBase + iy * 3 + ix;
        const b = a + 1;
        const c = a + 3;
        const d = c + 1;
        buf.indices.push(a, b, c, b, d, c);
      }
    }
    vertBase += 9;
  }

  return finalizeBuffers(buf, false);
}

/** Variant 0 Canopy: Multi-lobe Gnarled Oak billowing leaf clouds. */
export function createOakCrownGeometry(): THREE.BufferGeometry {
  const specs: FrondCardSpec[] = [
    // Asymmetric lower boughs following limbs
    { cx: 1.7, cy: 4.9, cz: 0.6, size: 4.3, rotX: 0.42, rotY: 0.25, rotZ: 0.16, cup: 0.36, ao: 0.66 },
    { cx: -1.75, cy: 5.2, cz: 0.85, size: 4.4, rotX: -0.32, rotY: 1.75, rotZ: -0.2, cup: 0.36, ao: 0.68 },
    { cx: 0.45, cy: 5.4, cz: -1.75, size: 4.3, rotX: 0.36, rotY: 3.25, rotZ: 0.12, cup: 0.36, ao: 0.65 },
    { cx: -0.75, cy: 5.0, cz: 1.65, size: 4.1, rotX: -0.34, rotY: 4.85, rotZ: -0.1, cup: 0.36, ao: 0.7 },
    // Full mid crown lobes
    { cx: 1.85, cy: 6.4, cz: -0.85, size: 4.8, rotX: 0.24, rotY: 0.9, rotZ: 0.22, cup: 0.39, ao: 0.85 },
    { cx: -1.8, cy: 6.7, cz: -1.0, size: 4.7, rotX: 0.28, rotY: 2.55, rotZ: -0.24, cup: 0.39, ao: 0.84 },
    { cx: 0.95, cy: 6.8, cz: 1.65, size: 4.6, rotX: -0.24, rotY: 4.1, rotZ: 0.16, cup: 0.38, ao: 0.88 },
    { cx: -1.25, cy: 6.5, cz: 1.45, size: 4.5, rotX: -0.22, rotY: 5.5, rotZ: -0.16, cup: 0.38, ao: 0.86 },
    // Crossed overhead sunlit discs
    { cx: 0.1, cy: 6.4, cz: 0.0, size: 5.8, rotX: 1.26, rotY: 0.45, rotZ: 0.0, cup: 0.28, ao: 0.93 },
    { cx: 0.25, cy: 7.9, cz: -0.2, size: 5.2, rotX: 1.42, rotY: 1.9, rotZ: 0.08, cup: 0.34, ao: 1.04 },
    { cx: 0.9, cy: 8.3, cz: 0.55, size: 4.2, rotX: 0.2, rotY: 1.2, rotZ: 0.14, cup: 0.35, ao: 1.06 },
    { cx: -0.85, cy: 8.4, cz: -0.55, size: 4.2, rotX: -0.18, rotY: 3.7, rotZ: -0.12, cup: 0.35, ao: 1.08 },
  ];
  return buildBotanicalCanopyGeometry(specs);
}

/** Variant 1 Canopy: Ancient Cathedral Elder with wide sprawling boughs and weeping curtains. */
export function createAncientElderCrownGeometry(): THREE.BufferGeometry {
  const specs: FrondCardSpec[] = [];
  // Wide sprawling upper umbrella boughs (radius ~4.8m!)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.25;
    const rad = 2.85 + (i % 2) * 0.45;
    specs.push({
      cx: Math.cos(a) * rad,
      cy: 7.4 + (i % 3) * 0.65,
      cz: Math.sin(a) * rad,
      size: 5.1,
      rotX: 1.18,
      rotY: a,
      rotZ: 0.12,
      cup: 0.42,
      ao: 0.86,
    });
    // Hanging weeping curtain drapes off outer boughs
    specs.push({
      cx: Math.cos(a) * (rad + 0.65),
      cy: 5.15 + (i % 2) * 0.45,
      cz: Math.sin(a) * (rad + 0.65),
      size: 3.85,
      rotX: 0.16,
      rotY: a + Math.PI * 0.5,
      rotZ: 0.08,
      cup: 0.34,
      ao: 0.72,
    });
  }
  // Towering central cathedral dome layers
  specs.push(
    { cx: 0.0, cy: 8.4, cz: 0.0, size: 6.4, rotX: 1.38, rotY: 0.4, rotZ: 0.0, cup: 0.36, ao: 0.96 },
    { cx: 1.1, cy: 9.7, cz: -0.7, size: 5.2, rotX: 0.35, rotY: 1.1, rotZ: 0.15, cup: 0.38, ao: 1.06 },
    { cx: -1.1, cy: 9.8, cz: 0.8, size: 5.2, rotX: -0.32, rotY: 3.9, rotZ: -0.15, cup: 0.38, ao: 1.06 },
    { cx: 0.0, cy: 10.6, cz: 0.0, size: 4.8, rotX: 1.45, rotY: 2.3, rotZ: 0.05, cup: 0.36, ao: 1.14 }
  );
  return buildBotanicalCanopyGeometry(specs);
}

/** Variant 2 Canopy: 7-Tiered Alpine Conifer / Spruce tapering cleanly to windblown peak. */
export function createAlpinePineCrownGeometry(): THREE.BufferGeometry {
  const specs: FrondCardSpec[] = [];
  const tiers = [
    { y: 2.9, size: 5.6, ao: 0.62 },
    { y: 4.5, size: 5.0, ao: 0.70 },
    { y: 6.1, size: 4.4, ao: 0.78 },
    { y: 7.6, size: 3.7, ao: 0.86 },
    { y: 9.0, size: 3.0, ao: 0.96 },
    { y: 10.3, size: 2.3, ao: 1.04 },
    { y: 11.4, size: 1.6, ao: 1.12 },
  ];
  for (let i = 0; i < tiers.length; i++) {
    const t = tiers[i];
    specs.push({
      cx: 0,
      cy: t.y,
      cz: 0,
      size: t.size,
      rotX: Math.PI * 0.5 + 0.15,
      rotY: i * 1.18,
      rotZ: 0.1,
      cup: 0.46,
      ao: t.ao,
    });
    specs.push({
      cx: Math.cos(i * 2.1) * 0.18,
      cy: t.y + 0.42,
      cz: Math.sin(i * 2.1) * 0.18,
      size: t.size * 0.9,
      rotX: 0.24,
      rotY: i * 1.68,
      rotZ: 0.08,
      cup: 0.32,
      ao: t.ao + 0.06,
    });
    specs.push({
      cx: 0,
      cy: t.y + 0.42,
      cz: 0,
      size: t.size * 0.88,
      rotX: -0.22,
      rotY: i * 1.68 + Math.PI * 0.5,
      rotZ: -0.08,
      cup: 0.32,
      ao: t.ao + 0.05,
    });
  }
  return buildBotanicalCanopyGeometry(specs);
}

/** Variant 3 Canopy: Towering World-Conifer / Sequoia layered cathedral shelves starting mid-trunk. */
export function createColossalRedwoodCrownGeometry(): THREE.BufferGeometry {
  const specs: FrondCardSpec[] = [];
  const shelves = [
    { y: 5.8, rad: 1.85, size: 5.4, ao: 0.72 },
    { y: 7.4, rad: 1.65, size: 5.2, ao: 0.82 },
    { y: 9.0, rad: 1.35, size: 4.8, ao: 0.92 },
    { y: 10.6, rad: 0.95, size: 4.2, ao: 1.02 },
    { y: 12.1, rad: 0.45, size: 3.3, ao: 1.12 },
  ];
  for (let s = 0; s < shelves.length; s++) {
    const sh = shelves[s];
    const lobes = s === shelves.length - 1 ? 2 : 4;
    for (let k = 0; k < lobes; k++) {
      const a = (k / lobes) * Math.PI * 2 + s * 0.85;
      specs.push({
        cx: Math.cos(a) * sh.rad,
        cy: sh.y + (k % 2) * 0.35,
        cz: Math.sin(a) * sh.rad,
        size: sh.size * 0.88,
        rotX: 1.24,
        rotY: a,
        rotZ: 0.14,
        cup: 0.4,
        ao: sh.ao,
      });
      specs.push({
        cx: Math.cos(a) * sh.rad * 0.78,
        cy: sh.y + 0.55,
        cz: Math.sin(a) * sh.rad * 0.78,
        size: sh.size * 0.8,
        rotX: 0.25,
        rotY: a + 0.5,
        rotZ: 0.08,
        cup: 0.3,
        ao: sh.ao + 0.08,
      });
    }
  }
  // Crown apex turret
  specs.push({
    cx: 0,
    cy: 13.0,
    cz: 0,
    size: 3.1,
    rotX: 0.18,
    rotY: 0.6,
    rotZ: 0,
    cup: 0.35,
    ao: 1.15,
  });
  return buildBotanicalCanopyGeometry(specs);
}

/**
 * Generates an indexed subdivided icosahedral geodesic mesh base (no SphereGeometry primitive)
 * and sculpts it into stratified faceted boulders or towering crag monoliths via planar Voronoi cuts.
 */
function buildSculptedStoneGeometry(opts: {
  seed: number;
  radiusX: number;
  radiusY: number;
  radiusZ: number;
  subdivisions: number;
  flatnessBottom: number;
  strataFreq: number;
  strataAmp: number;
  taperTop: number;
  slantX: number;
  mossStrength: number;
  voronoiCuts: ReadonlyArray<{ nx: number; ny: number; nz: number; dist: number; bevel: number }>;
}): THREE.BufferGeometry {
  const phi = (1 + Math.sqrt(5)) * 0.5;
  const baseVerts: Array<[number, number, number]> = [
    [-1, phi, 0],
    [1, phi, 0],
    [-1, -phi, 0],
    [1, -phi, 0],
    [0, -1, phi],
    [0, 1, phi],
    [0, -1, -phi],
    [0, 1, -phi],
    [phi, 0, -1],
    [phi, 0, 1],
    [-phi, 0, -1],
    [-phi, 0, 1],
  ].map(([vx, vy, vz]) => {
    const len = Math.hypot(vx, vy, vz) || 1;
    return [vx / len, vy / len, vz / len];
  });

  let faces: Array<[number, number, number]> = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const verts = baseVerts.slice();
  const midpointCache = new Map<string, number>();

  const getMid = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    const cached = midpointCache.get(key);
    if (cached !== undefined) return cached;
    const va = verts[a];
    const vb = verts[b];
    const mx = (va[0] + vb[0]) * 0.5;
    const my = (va[1] + vb[1]) * 0.5;
    const mz = (va[2] + vb[2]) * 0.5;
    const len = Math.hypot(mx, my, mz) || 1;
    const idx = verts.length;
    verts.push([mx / len, my / len, mz / len]);
    midpointCache.set(key, idx);
    return idx;
  };

  for (let sub = 0; sub < opts.subdivisions; sub++) {
    const nextFaces: Array<[number, number, number]> = [];
    for (const [i0, i1, i2] of faces) {
      const a = getMid(i0, i1);
      const b = getMid(i1, i2);
      const c = getMid(i2, i0);
      nextFaces.push([i0, a, c], [i1, b, a], [i2, c, b], [a, b, c]);
    }
    faces = nextFaces;
  }

  // Sculpt vertices with strata, Voronoi cleavage planes, and grounded skirt
  const sculpted: Array<[number, number, number]> = new Array(verts.length);
  for (let i = 0; i < verts.length; i++) {
    let [nx, ny, nz] = verts[i];

    // Apply planar Voronoi rock cleavage cuts (creates crisp flat stone faces + chiseled edges)
    let rScale = 1.0;
    for (const cut of opts.voronoiCuts) {
      const cLen = Math.hypot(cut.nx, cut.ny, cut.nz) || 1;
      const d = (nx * cut.nx + ny * cut.ny + nz * cut.nz) / cLen;
      if (d > cut.dist) {
        const excess = d - cut.dist;
        rScale *= Math.max(0.45, 1.0 - excess * cut.bevel);
      }
    }

    // Organic crag roughness noise
    const n1 = Math.sin(nx * 3.1 + opts.seed) * Math.cos(nz * 2.9 - opts.seed * 0.7);
    const n2 = Math.sin(ny * opts.strataFreq + nx * 1.4) * opts.strataAmp;
    rScale *= 0.92 + n1 * 0.14 + n2;

    // Taper toward top peak (for spires & boulders) and flatten bottom into skirted anchor
    const heightT = Math.max(0, (ny + 1) * 0.5);
    const radialTaper = 1.0 - Math.pow(heightT, 1.3) * opts.taperTop;

    let x = nx * opts.radiusX * rScale * radialTaper + heightT * opts.slantX;
    let z = nz * opts.radiusZ * rScale * radialTaper;
    // Center bottom near -0.55..0 and peak at +height above ground
    let y = (ny + opts.flatnessBottom) * opts.radiusY * rScale;
    if (ny < -0.35) {
      // Wide sturdy bedrock footing so rocks embed solidly into sloped cliffs/banks
      const skirt = 1 + Math.abs(ny + 0.35) * 0.42;
      x *= skirt;
      z *= skirt;
      y = Math.max(-0.55 * opts.radiusY, y * 0.85);
    }

    sculpted[i] = [x, y, z];
  }

  // Emit rock triangles with mixed crisp facet normals + rich geological vertex colors
  const buf = createEmptyBuffers();
  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fNorm = new THREE.Vector3();

  for (const [ia, ib, ic] of faces) {
    const a = sculpted[ia];
    const b = sculpted[ib];
    const c = sculpted[ic];
    pA.set(a[0], a[1], a[2]);
    pB.set(b[0], b[1], b[2]);
    pC.set(c[0], c[1], c[2]);
    e1.subVectors(pB, pA);
    e2.subVectors(pC, pA);
    fNorm.crossVectors(e1, e2).normalize();

    const baseIdx = buf.positions.length / 3;
    const triVerts = [a, b, c];
    for (const tv of triVerts) {
      buf.positions.push(tv[0], tv[1], tv[2]);
      buf.normals.push(fNorm.x, fNorm.y, fNorm.z);
      buf.uvs.push(tv[0] * 0.28 + tv[2] * 0.14, tv[1] * 0.32);

      // Sedimentary strata bands + base crevice AO + upper moss patina
      const strataTint = 0.92 + Math.sin(tv[1] * opts.strataFreq * 1.9 + tv[0] * 0.6) * 0.11;
      const heightAo = THREE.MathUtils.clamp(0.62 + (tv[1] / Math.max(0.8, opts.radiusY)) * 0.42, 0.48, 1.08);
      const mossCap = opts.mossStrength * Math.max(0, fNorm.y - 0.52) * 1.45;
      const cr = Math.min(1.12, strataTint * heightAo * (1 - mossCap * 0.25));
      const cg = Math.min(1.15, strataTint * heightAo * (1 + mossCap * 0.22));
      const cb = Math.min(1.1, strataTint * heightAo * (1 - mossCap * 0.38));
      buf.colors.push(cr, cg, cb);
    }
    buf.indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
  }

  return finalizeBuffers(buf, false);
}

/** Stone Variant 0: Heavy weathered mossy granite field boulder. */
export function createMossyBoulderGeometry(): THREE.BufferGeometry {
  return buildSculptedStoneGeometry({
    seed: 1.7,
    radiusX: 1.42,
    radiusY: 1.25,
    radiusZ: 1.32,
    subdivisions: 2,
    flatnessBottom: 0.62,
    strataFreq: 2.8,
    strataAmp: 0.08,
    taperTop: 0.22,
    slantX: 0.15,
    mossStrength: 0.85,
    voronoiCuts: [
      { nx: 0.8, ny: 0.55, nz: 0.2, dist: 0.52, bevel: 0.72 },
      { nx: -0.65, ny: 0.42, nz: -0.6, dist: 0.58, bevel: 0.68 },
      { nx: 0.1, ny: 0.92, nz: -0.35, dist: 0.62, bevel: 0.65 },
    ],
  });
}

/** Stone Variant 1: Sharp diagonal fractured angular crag rock. */
export function createAngularCragGeometry(): THREE.BufferGeometry {
  return buildSculptedStoneGeometry({
    seed: 4.3,
    radiusX: 1.48,
    radiusY: 1.85,
    radiusZ: 1.24,
    subdivisions: 2,
    flatnessBottom: 0.65,
    strataFreq: 4.2,
    strataAmp: 0.12,
    taperTop: 0.42,
    slantX: 0.45,
    mossStrength: 0.28,
    voronoiCuts: [
      { nx: 0.9, ny: 0.25, nz: 0.3, dist: 0.42, bevel: 0.95 },
      { nx: -0.78, ny: 0.35, nz: 0.45, dist: 0.44, bevel: 0.92 },
      { nx: 0.2, ny: 0.45, nz: -0.88, dist: 0.46, bevel: 0.88 },
      { nx: -0.25, ny: 0.85, nz: -0.45, dist: 0.52, bevel: 0.82 },
    ],
  });
}

/** Stone Variant 2: Broad horizontal river/meadow flat stone slab. */
export function createFlatSlabGeometry(): THREE.BufferGeometry {
  return buildSculptedStoneGeometry({
    seed: 8.9,
    radiusX: 1.88,
    radiusY: 0.72,
    radiusZ: 1.62,
    subdivisions: 2,
    flatnessBottom: 0.58,
    strataFreq: 5.5,
    strataAmp: 0.11,
    taperTop: 0.14,
    slantX: 0.08,
    mossStrength: 0.62,
    voronoiCuts: [
      { nx: 0.08, ny: 0.98, nz: -0.1, dist: 0.45, bevel: 1.05 },
      { nx: 0.85, ny: 0.25, nz: 0.4, dist: 0.62, bevel: 0.72 },
      { nx: -0.72, ny: 0.3, nz: -0.58, dist: 0.6, bevel: 0.74 },
    ],
  });
}

/** Stone Variant 3: Colossal Towering Stratified Cliff Monolith Spire (enormous landmark crag!). */
export function createColossalMonolithGeometry(): THREE.BufferGeometry {
  return buildSculptedStoneGeometry({
    seed: 13.4,
    radiusX: 1.92,
    radiusY: 2.95,
    radiusZ: 1.65,
    subdivisions: 2,
    flatnessBottom: 0.68,
    strataFreq: 3.4,
    strataAmp: 0.16,
    taperTop: 0.56,
    slantX: 0.72,
    mossStrength: 0.22,
    voronoiCuts: [
      { nx: 0.88, ny: 0.22, nz: 0.35, dist: 0.44, bevel: 0.98 },
      { nx: -0.85, ny: 0.18, nz: -0.42, dist: 0.46, bevel: 0.94 },
      { nx: 0.15, ny: 0.35, nz: 0.92, dist: 0.48, bevel: 0.90 },
      { nx: -0.3, ny: 0.42, nz: -0.85, dist: 0.45, bevel: 0.90 },
      { nx: 0.45, ny: 0.88, nz: 0.1, dist: 0.58, bevel: 0.75 },
    ],
  });
}

