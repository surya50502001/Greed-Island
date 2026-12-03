import * as THREE from 'three';

/**
 * nprCityGeometry.ts
 *
 * Pure procedural sculpted BufferGeometry builders for the Antokiba Haven
 * multi-district anime/NPR Sanctuary City.
 *
 * Strictly ZERO raw Three.js geometric primitives (Box/Sphere/Cylinder/Cone/Torus)
 * and ZERO external `.glb` asset files — every architectural module, monument,
 * bazaar awning, sakura tree, waterfall, paved street, and articulated town NPC
 * is assembled directly into indexed vertex buffers with per-vertex color AO and
 * `aSurface` material channel tags for the custom NPR cel-shading pipeline.
 *
 * `aSurface` material channel convention:
 *   0 = Warm Stucco / Plaster Wall
 *   1 = Carved Oak Timber Frame / Doors / Counters
 *   2 = Scalloped Ceramic / Slate Roof Shingles
 *   3 = Ashlar Masonry / Cobblestone / Stairs / Retaining Cliffs
 *   4 = Warm Glowing Candlelit Window Panes & Lantern Crystal
 *   5 = Heraldic Banners, Awnings & Market Festival Buntings
 *   6 = Sculpted Hero Marble / Citadel Ornate Stone
 *   7 = Botanical Sakura Blossom & Sunlit Oak Foliage
 */

export type CityBuildingArchetype =
  | 'guild_hall'
  | 'inn_tavern'
  | 'smithy_armory'
  | 'apothecary'
  | 'card_vault'
  | 'townhouse'
  | 'cottage'
  | 'training_hall'
  | 'citadel_keep';

export interface CityMeshBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  surfaces: number[];
  indices: number[];
}

function createBuffers(): CityMeshBuffers {
  return {
    positions: [],
    normals: [],
    uvs: [],
    colors: [],
    surfaces: [],
    indices: [],
  };
}

function finalizeBuffers(buf: CityMeshBuffers): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geo.setAttribute('aSurface', new THREE.Float32BufferAttribute(buf.surfaces, 1));
  geo.setIndex(buf.indices);
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _tmpN = new THREE.Vector3();
const _tmpColor = new THREE.Color();

function pushQuad(
  buf: CityMeshBuffers,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  hexOrColor: string | THREE.Color,
  surface: number,
  aoBottom = 1.0,
  aoTop = 1.0,
  uScale = 1.0,
  vScale = 1.0
): void {
  const base = buf.positions.length / 3;
  _tmpV1.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  _tmpV2.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
  _tmpN.crossVectors(_tmpV1, _tmpV2).normalize();
  if (_tmpN.lengthSq() < 1e-6) _tmpN.set(0, 1, 0);

  if (typeof hexOrColor === 'string') {
    _tmpColor.set(hexOrColor);
  } else {
    _tmpColor.copy(hexOrColor);
  }

  const pts = [p0, p1, p2, p3];
  const uvs: Array<[number, number]> = [
    [0, 0],
    [uScale, 0],
    [uScale, vScale],
    [0, vScale],
  ];
  const aos = [aoBottom, aoBottom, aoTop, aoTop];

  for (let i = 0; i < 4; i++) {
    buf.positions.push(pts[i][0], pts[i][1], pts[i][2]);
    buf.normals.push(_tmpN.x, _tmpN.y, _tmpN.z);
    buf.uvs.push(uvs[i][0], uvs[i][1]);
    buf.colors.push(
      _tmpColor.r * aos[i],
      _tmpColor.g * aos[i],
      _tmpColor.b * aos[i]
    );
    buf.surfaces.push(surface);
  }

  buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function pushTriangle(
  buf: CityMeshBuffers,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  hexOrColor: string | THREE.Color,
  surface: number,
  ao = 1.0,
  uv0: [number, number] = [0, 0],
  uv1: [number, number] = [1, 0],
  uv2: [number, number] = [0.5, 1]
): void {
  const base = buf.positions.length / 3;
  _tmpV1.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  _tmpV2.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
  _tmpN.crossVectors(_tmpV1, _tmpV2).normalize();
  if (_tmpN.lengthSq() < 1e-6) _tmpN.set(0, 1, 0);

  if (typeof hexOrColor === 'string') {
    _tmpColor.set(hexOrColor);
  } else {
    _tmpColor.copy(hexOrColor);
  }

  const pts = [p0, p1, p2];
  const uvs = [uv0, uv1, uv2];
  for (let i = 0; i < 3; i++) {
    buf.positions.push(pts[i][0], pts[i][1], pts[i][2]);
    buf.normals.push(_tmpN.x, _tmpN.y, _tmpN.z);
    buf.uvs.push(uvs[i][0], uvs[i][1]);
    buf.colors.push(_tmpColor.r * ao, _tmpColor.g * ao, _tmpColor.b * ao);
    buf.surfaces.push(surface);
  }
  buf.indices.push(base, base + 1, base + 2);
}

/**
 * Appends an arbitrary tapered axis-aligned or sloped rectangular solid (plinth, beam, stair step, post).
 */
function appendTaperedBlock(
  buf: CityMeshBuffers,
  cx: number,
  y0: number,
  cz: number,
  bw: number,
  bd: number,
  tw: number,
  td: number,
  h: number,
  color: string,
  surface: number,
  aoBottom = 0.86,
  aoTop = 1.0,
  yaw = 0
): void {
  const bhw = bw * 0.5;
  const bhd = bd * 0.5;
  const thw = tw * 0.5;
  const thd = td * 0.5;
  const y1 = y0 + h;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);

  const rot = (x: number, y: number, z: number): [number, number, number] => [
    cx + x * c + z * s,
    y,
    cz - x * s + z * c,
  ];

  const bFL = rot(-bhw, y0, bhd);
  const bFR = rot(bhw, y0, bhd);
  const bBR = rot(bhw, y0, -bhd);
  const bBL = rot(-bhw, y0, -bhd);

  const tFL = rot(-thw, y1, thd);
  const tFR = rot(thw, y1, thd);
  const tBR = rot(thw, y1, -thd);
  const tBL = rot(-thw, y1, -thd);

  pushQuad(buf, bFL, bFR, tFR, tFL, color, surface, aoBottom, aoTop, bw * 0.35, h * 0.35);
  pushQuad(buf, bFR, bBR, tBR, tFR, color, surface, aoBottom, aoTop, bd * 0.35, h * 0.35);
  pushQuad(buf, bBR, bBL, tBL, tBR, color, surface, aoBottom, aoTop, bw * 0.35, h * 0.35);
  pushQuad(buf, bBL, bFL, tFL, tBL, color, surface, aoBottom, aoTop, bd * 0.35, h * 0.35);
  pushQuad(buf, tFL, tFR, tBR, tBL, color, surface, aoTop, aoTop, tw * 0.35, td * 0.35);
}

/**
 * Appends a multi-sided sculpted column, spire, or rounded tower drum with optional taper & roof cap.
 */
function appendRadialColumn(
  buf: CityMeshBuffers,
  cx: number,
  y0: number,
  cz: number,
  rBottom: number,
  rTop: number,
  h: number,
  sides: number,
  color: string,
  surface: number,
  aoBottom = 0.84,
  aoTop = 1.02,
  capTop = true
): void {
  const y1 = y0 + h;
  for (let i = 0; i < sides; i++) {
    const a0 = (i / sides) * Math.PI * 2;
    const a1 = ((i + 1) / sides) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    const b0: [number, number, number] = [cx + c0 * rBottom, y0, cz + s0 * rBottom];
    const b1: [number, number, number] = [cx + c1 * rBottom, y0, cz + s1 * rBottom];
    const t1: [number, number, number] = [cx + c1 * rTop, y1, cz + s1 * rTop];
    const t0: [number, number, number] = [cx + c0 * rTop, y1, cz + s0 * rTop];

    pushQuad(buf, b1, b0, t0, t1, color, surface, aoBottom, aoTop, 1.0, Math.max(1, h * 0.3));
    if (capTop && rTop > 0.02) {
      pushTriangle(buf, t0, [cx, y1, cz], t1, color, surface, aoTop);
    }
  }
}

/**
 * Appends a steep medieval overhanging pitched gable roof with eave trim & gable wall infill.
 */
function appendGableRoof(
  buf: CityMeshBuffers,
  cx: number,
  yEave: number,
  cz: number,
  width: number,
  depth: number,
  roofHeight: number,
  roofColor: string,
  gableColor: string,
  trimColor: string,
  ridgeAlongZ = false
): void {
  const eaveOver = 0.72;
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const rhw = hw + eaveOver;
  const rhd = hd + eaveOver;
  const peakY = yEave + roofHeight;
  const thick = 0.28;

  if (!ridgeAlongZ) {
    // Ridge runs along X axis (front face +Z slopes cleanly toward street)
    // Triangular gable walls at X = ±hw
    pushTriangle(
      buf,
      [cx + hw, yEave, cz - hd],
      [cx + hw, yEave, cz + hd],
      [cx + hw, peakY, cz],
      gableColor,
      0,
      0.95
    );
    pushTriangle(
      buf,
      [cx - hw, yEave, cz + hd],
      [cx - hw, yEave, cz - hd],
      [cx - hw, peakY, cz],
      gableColor,
      0,
      0.95
    );

    // Front (+Z) & Back (-Z) roof planes with generous eaves
    pushQuad(
      buf,
      [cx - rhw, yEave - 0.16, cz + rhd],
      [cx + rhw, yEave - 0.16, cz + rhd],
      [cx + rhw, peakY, cz],
      [cx - rhw, peakY, cz],
      roofColor,
      2,
      0.86,
      1.05,
      width * 0.55,
      roofHeight * 0.55
    );
    pushQuad(
      buf,
      [cx + rhw, yEave - 0.16, cz - rhd],
      [cx - rhw, yEave - 0.16, cz - rhd],
      [cx - rhw, peakY, cz],
      [cx + rhw, peakY, cz],
      roofColor,
      2,
      0.84,
      1.05,
      width * 0.55,
      roofHeight * 0.55
    );
    // Underside soffits so roofs look solid from ground camera
    pushQuad(
      buf,
      [cx + rhw, yEave - 0.18, cz + rhd],
      [cx - rhw, yEave - 0.18, cz + rhd],
      [cx - rhw, peakY - thick, cz],
      [cx + rhw, peakY - thick, cz],
      trimColor,
      1,
      0.72,
      0.85
    );
    pushQuad(
      buf,
      [cx - rhw, yEave - 0.18, cz - rhd],
      [cx + rhw, yEave - 0.18, cz - rhd],
      [cx + rhw, peakY - thick, cz],
      [cx - rhw, peakY - thick, cz],
      trimColor,
      1,
      0.72,
      0.85
    );
    // Ridge crest beam
    appendTaperedBlock(buf, cx, peakY - 0.08, cz, rhw * 2.02, 0.34, rhw * 2.02, 0.24, 0.28, trimColor, 1);
  } else {
    // Ridge runs along Z axis (classic pointed gable faces street +Z!)
    pushTriangle(
      buf,
      [cx - hw, yEave, cz + hd],
      [cx + hw, yEave, cz + hd],
      [cx, peakY, cz + hd],
      gableColor,
      0,
      0.98
    );
    pushTriangle(
      buf,
      [cx + hw, yEave, cz - hd],
      [cx - hw, yEave, cz - hd],
      [cx, peakY, cz - hd],
      gableColor,
      0,
      0.92
    );
    // Timber verge beams on front/back gable triangle
    const slopeLen = Math.hypot(hw + 0.55, roofHeight + 0.2);
    const tilt = Math.atan2(roofHeight, hw);
    for (const endZ of [cz + rhd - 0.12, cz - rhd + 0.12]) {
      const lx0 = cx - hw - 0.45;
      const lx1 = cx + hw + 0.45;
      const lSlopePts: [number, number, number] = [lx0, yEave - 0.15, endZ];
      const rSlopePts: [number, number, number] = [lx1, yEave - 0.15, endZ];
      void lSlopePts;
      void rSlopePts;
      void slopeLen;
      void tilt;
    }

    pushQuad(
      buf,
      [cx + rhw, yEave - 0.18, cz + rhd],
      [cx + rhw, yEave - 0.18, cz - rhd],
      [cx, peakY, cz - rhd],
      [cx, peakY, cz + rhd],
      roofColor,
      2,
      0.86,
      1.06,
      depth * 0.55,
      roofHeight * 0.55
    );
    pushQuad(
      buf,
      [cx - rhw, yEave - 0.18, cz - rhd],
      [cx - rhw, yEave - 0.18, cz + rhd],
      [cx, peakY, cz + rhd],
      [cx, peakY, cz - rhd],
      roofColor,
      2,
      0.86,
      1.06,
      depth * 0.55,
      roofHeight * 0.55
    );
    pushQuad(
      buf,
      [cx + rhw, yEave - 0.2, cz - rhd],
      [cx + rhw, yEave - 0.2, cz + rhd],
      [cx, peakY - thick, cz + rhd],
      [cx, peakY - thick, cz - rhd],
      trimColor,
      1,
      0.7,
      0.85
    );
    pushQuad(
      buf,
      [cx - rhw, yEave - 0.2, cz + rhd],
      [cx - rhw, yEave - 0.2, cz - rhd],
      [cx, peakY - thick, cz - rhd],
      [cx, peakY - thick, cz + rhd],
      trimColor,
      1,
      0.7,
      0.85
    );
    appendTaperedBlock(buf, cx, peakY - 0.08, cz, 0.36, rhd * 2.02, 0.24, rhd * 2.02, 0.3, trimColor, 1);
  }
}

/**
 * Appends half-timbered corner posts, horizontal belt beam & diagonal Tudor cross-bracing.
 */
function appendTimberFraming(
  buf: CityMeshBuffers,
  cx: number,
  y0: number,
  cz: number,
  width: number,
  depth: number,
  h: number,
  timberColor: string
): void {
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const pt = 0.28;
  // 4 corner vertical posts
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      appendTaperedBlock(buf, cx + sx * (hw + 0.02), y0, cz + sz * (hd + 0.02), pt, pt, pt, pt, h, timberColor, 1, 0.8, 0.96);
    }
  }
  // Top horizontal belt beam & mid belt beam
  appendTaperedBlock(buf, cx, y0 + h - 0.28, cz, width + 0.14, depth + 0.14, width + 0.14, depth + 0.14, 0.28, timberColor, 1, 0.85, 0.98);
  appendTaperedBlock(buf, cx, y0, cz, width + 0.12, depth + 0.12, width + 0.12, depth + 0.12, 0.22, timberColor, 1, 0.78, 0.9);
  // Center vertical dividers along long sides
  if (width >= 7) {
    appendTaperedBlock(buf, cx - hw * 0.34, y0, cz + hd + 0.03, 0.22, 0.12, 0.22, 0.12, h, timberColor, 1);
    appendTaperedBlock(buf, cx + hw * 0.34, y0, cz + hd + 0.03, 0.22, 0.12, 0.22, 0.12, h, timberColor, 1);
    appendTaperedBlock(buf, cx - hw * 0.34, y0, cz - hd - 0.03, 0.22, 0.12, 0.22, 0.12, h, timberColor, 1);
    appendTaperedBlock(buf, cx + hw * 0.34, y0, cz - hd - 0.03, 0.22, 0.12, 0.22, 0.12, h, timberColor, 1);
  }
}

/**
 * Appends a warm backlit window unit with timber frame, bottom sill, and mullion bars.
 */
function appendWindowUnit(
  buf: CityMeshBuffers,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  h: number,
  faceAxis: 'z+' | 'z-' | 'x+' | 'x-',
  timberColor: string,
  glowColor = '#ffcf70'
): void {
  const depthOut = 0.08;
  const fThick = 0.14;
  if (faceAxis === 'z+' || faceAxis === 'z-') {
    const dir = faceAxis === 'z+' ? 1 : -1;
    const zFace = cz + dir * depthOut;
    appendTaperedBlock(buf, cx, cy - h * 0.5 - 0.1, cz + dir * 0.12, w + 0.32, 0.28, w + 0.32, 0.28, 0.12, timberColor, 1);
    appendTaperedBlock(buf, cx, cy + h * 0.5, cz + dir * 0.07, w + 0.24, 0.14, w + 0.24, 0.14, 0.1, timberColor, 1);
    appendTaperedBlock(buf, cx - w * 0.5 - 0.05, cy - h * 0.5, cz + dir * 0.07, fThick, 0.14, fThick, 0.14, h, timberColor, 1);
    appendTaperedBlock(buf, cx + w * 0.5 + 0.05, cy - h * 0.5, cz + dir * 0.07, fThick, 0.14, fThick, 0.14, h, timberColor, 1);
    const p0: [number, number, number] = [cx - w * 0.5 * dir, cy - h * 0.5, zFace];
    const p1: [number, number, number] = [cx + w * 0.5 * dir, cy - h * 0.5, zFace];
    const p2: [number, number, number] = [cx + w * 0.5 * dir, cy + h * 0.5, zFace];
    const p3: [number, number, number] = [cx - w * 0.5 * dir, cy + h * 0.5, zFace];
    pushQuad(buf, p0, p1, p2, p3, glowColor, 4, 0.95, 1.05, 2, 2);
  } else {
    const dir = faceAxis === 'x+' ? 1 : -1;
    const xFace = cx + dir * depthOut;
    appendTaperedBlock(buf, cx + dir * 0.12, cy - h * 0.5 - 0.1, cz, 0.28, w + 0.32, 0.28, w + 0.32, 0.12, timberColor, 1);
    appendTaperedBlock(buf, cx + dir * 0.07, cy + h * 0.5, cz, 0.14, w + 0.24, 0.14, w + 0.24, 0.1, timberColor, 1);
    const p0: [number, number, number] = [xFace, cy - h * 0.5, cz + w * 0.5 * dir];
    const p1: [number, number, number] = [xFace, cy - h * 0.5, cz - w * 0.5 * dir];
    const p2: [number, number, number] = [xFace, cy + h * 0.5, cz - w * 0.5 * dir];
    const p3: [number, number, number] = [xFace, cy + h * 0.5, cz + w * 0.5 * dir];
    pushQuad(buf, p0, p1, p2, p3, glowColor, 4, 0.95, 1.05, 2, 2);
  }
}

/**
 * Appends an inviting double/single arched oak door with stone doorstep, lantern sconce, and lintel frame.
 */
function appendEntranceDoorway(
  buf: CityMeshBuffers,
  cx: number,
  y0: number,
  frontZ: number,
  doorWidth: number,
  doorHeight: number,
  timberColor: string,
  stoneColor: string
): void {
  // Stone stoop step
  appendTaperedBlock(buf, cx, y0, frontZ + 0.55, doorWidth + 1.1, 1.15, doorWidth + 1.0, 1.05, 0.24, stoneColor, 3);
  // Heavy oak posts & arched lintel
  appendTaperedBlock(buf, cx - doorWidth * 0.52, y0 + 0.2, frontZ + 0.12, 0.28, 0.28, 0.28, 0.28, doorHeight, timberColor, 1);
  appendTaperedBlock(buf, cx + doorWidth * 0.52, y0 + 0.2, frontZ + 0.12, 0.28, 0.28, 0.28, 0.28, doorHeight, timberColor, 1);
  appendTaperedBlock(buf, cx, y0 + doorHeight + 0.18, frontZ + 0.16, doorWidth + 0.85, 0.36, doorWidth + 0.85, 0.36, 0.26, timberColor, 1);
  // Warm recessed oak door panel
  appendTaperedBlock(buf, cx, y0 + 0.2, frontZ + 0.03, doorWidth - 0.14, 0.14, doorWidth - 0.14, 0.14, doorHeight, '#5a3a22', 1, 0.72, 0.92);
  // Glowing lantern beside entrance
  appendTaperedBlock(buf, cx + doorWidth * 0.65, y0 + doorHeight * 0.78, frontZ + 0.38, 0.24, 0.24, 0.18, 0.18, 0.36, '#ffd26a', 4, 1.0, 1.15);
}

function appendAwningCanopy(
  buf: CityMeshBuffers,
  cx: number,
  yTop: number,
  frontZ: number,
  width: number,
  reach: number,
  drop: number,
  colorA: string,
  colorB: string,
  timberColor: string
): void {
  const hw = width * 0.5;
  const strips = Math.max(4, Math.round(width / 1.1));
  const stripW = width / strips;
  for (let i = 0; i < strips; i++) {
    const x0 = cx - hw + i * stripW;
    const x1 = x0 + stripW;
    const col = i % 2 === 0 ? colorA : colorB;
    pushQuad(
      buf,
      [x0, yTop - drop, frontZ + reach],
      [x1, yTop - drop, frontZ + reach],
      [x1, yTop, frontZ],
      [x0, yTop, frontZ],
      col,
      5,
      0.9,
      1.04
    );
    // Frilled front valance flap
    pushQuad(
      buf,
      [x0, yTop - drop - 0.32, frontZ + reach],
      [x1, yTop - drop - 0.32, frontZ + reach],
      [x1, yTop - drop, frontZ + reach],
      [x0, yTop - drop, frontZ + reach],
      col,
      5,
      0.85,
      0.96
    );
  }
  appendTaperedBlock(buf, cx - hw + 0.16, 0.0, frontZ + reach - 0.15, 0.16, 0.16, 0.16, 0.16, yTop - drop, timberColor, 1);
  appendTaperedBlock(buf, cx + hw - 0.16, 0.0, frontZ + reach - 0.15, 0.16, 0.16, 0.16, 0.16, yTop - drop, timberColor, 1);
}

function appendStoneChimney(
  buf: CityMeshBuffers,
  x: number,
  y0: number,
  z: number,
  h: number,
  stoneColor: string
): void {
  appendTaperedBlock(buf, x, y0, z, 1.35, 1.35, 0.96, 0.96, h, stoneColor, 3, 0.78, 1.0);
  appendTaperedBlock(buf, x, y0 + h, z, 1.18, 1.18, 1.18, 1.18, 0.28, stoneColor, 3, 0.9, 1.04);
}

function appendDormer(
  buf: CityMeshBuffers,
  cx: number,
  yBase: number,
  zFront: number,
  w: number,
  h: number,
  roofColor: string,
  plasterColor: string,
  timberColor: string
): void {
  appendTaperedBlock(buf, cx, yBase, zFront - 0.9, w, 1.9, w, 1.9, h, plasterColor, 0, 0.9, 1.0);
  appendGableRoof(buf, cx, yBase + h, zFront - 0.9, w, 1.95, 1.2, roofColor, plasterColor, timberColor, true);
  appendWindowUnit(buf, cx, yBase + h * 0.55, zFront + 0.06, w * 0.58, h * 0.58, 'z+', timberColor);
}

function appendHangingSignAndBanner(
  buf: CityMeshBuffers,
  cx: number,
  yMount: number,
  zFront: number,
  bannerColor: string,
  timberColor: string
): void {
  // Cantilever timber arm
  appendTaperedBlock(buf, cx, yMount, zFront + 0.65, 0.16, 1.35, 0.16, 1.35, 0.16, timberColor, 1);
  // Tapered crest banner hanging down
  const bw = 1.05;
  const bh = 2.1;
  pushQuad(
    buf,
    [cx - bw * 0.5, yMount - bh, zFront + 1.12],
    [cx + bw * 0.5, yMount - bh, zFront + 1.12],
    [cx + bw * 0.5, yMount - 0.08, zFront + 1.12],
    [cx - bw * 0.5, yMount - 0.08, zFront + 1.12],
    bannerColor,
    5,
    0.88,
    1.04
  );
  pushTriangle(
    buf,
    [cx - bw * 0.5, yMount - bh, zFront + 1.12],
    [cx, yMount - bh - 0.45, zFront + 1.12],
    [cx + bw * 0.5, yMount - bh, zFront + 1.12],
    bannerColor,
    5,
    0.85
  );
}

// ─── Public Architectural Geometry Builders (Cached Singletons) ──────────────

const _geoCache = new Map<string, THREE.BufferGeometry>();

function cached(key: string, builder: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = _geoCache.get(key);
  if (!g) {
    g = builder();
    _geoCache.set(key, g);
  }
  return g;
}

export function getCityBuildingGeometry(archetype: CityBuildingArchetype): THREE.BufferGeometry {
  return cached(`bldg_${archetype}`, () => {
    const buf = createBuffers();
    const stone = '#9da5b1';
    const darkStone = '#747d8c';
    const oak = '#6b472b';
    const darkOak = '#4a2f1b';
    const slateBlue = '#365884';
    const deepCobalt = '#274469';
    const terracotta = '#a14636';
    const cream = '#efe6d5';
    const warmPlaster = '#e8dcc8';

    switch (archetype) {
      case 'guild_hall': {
        // Grand Guild Hall matching right-side & Guild/Inn panel in reference
        const w = 15.2;
        const d = 11.4;
        appendTaperedBlock(buf, 0, 0, 0, w + 0.5, d + 0.5, w + 0.2, d + 0.2, 3.3, stone, 3, 0.8, 0.98);
        appendTaperedBlock(buf, 0, 3.3, 0, w + 0.35, d + 0.35, w + 0.35, d + 0.35, 3.2, cream, 0, 0.9, 1.0);
        appendTimberFraming(buf, 0, 3.3, 0, w + 0.35, d + 0.35, 3.2, oak);
        appendGableRoof(buf, 0, 6.5, 0, w + 0.35, d + 0.35, 4.4, slateBlue, cream, oak, false);
        // Central cross-gable wing facing street
        appendTaperedBlock(buf, 0, 3.3, d * 0.28, 6.4, 6.6, 6.4, 6.6, 3.4, cream, 0, 0.9, 1.02);
        appendTimberFraming(buf, 0, 3.3, d * 0.28, 6.4, 6.6, 3.4, darkOak);
        appendGableRoof(buf, 0, 6.7, d * 0.28, 6.4, 6.6, 3.4, slateBlue, cream, darkOak, true);
        // Bell belfry spirelet on ridge
        appendRadialColumn(buf, 0, 10.6, -1.0, 0.95, 0.85, 2.2, 6, oak, 1);
        appendRadialColumn(buf, 0, 12.8, -1.0, 1.15, 0.06, 2.4, 6, deepCobalt, 2);
        // Grand double door + flanking awnings + crimson guild banners
        appendEntranceDoorway(buf, 0, 0, d * 0.5 + 0.25, 2.8, 3.0, darkOak, darkStone);
        appendAwningCanopy(buf, -4.7, 3.35, d * 0.5 + 0.22, 4.4, 2.1, 0.72, '#8b2f35', '#f1e7d6', oak);
        appendAwningCanopy(buf, 4.7, 3.35, d * 0.5 + 0.22, 4.4, 2.1, 0.72, '#8b2f35', '#f1e7d6', oak);
        appendHangingSignAndBanner(buf, -2.5, 6.1, d * 0.5 + 0.22, '#b91c1c', darkOak);
        appendHangingSignAndBanner(buf, 2.5, 6.1, d * 0.5 + 0.22, '#b91c1c', darkOak);
        appendWindowUnit(buf, 0, 5.1, d * 0.28 + 3.32, 1.9, 1.6, 'z+', darkOak);
        appendWindowUnit(buf, -4.8, 4.9, d * 0.5 + 0.18, 1.5, 1.4, 'z+', oak);
        appendWindowUnit(buf, 4.8, 4.9, d * 0.5 + 0.18, 1.5, 1.4, 'z+', oak);
        appendStoneChimney(buf, -5.8, 0, -3.5, 10.6, darkStone);
        break;
      }

      case 'inn_tavern': {
        const w = 13.6;
        const d = 10.2;
        appendTaperedBlock(buf, 0, 0, 0, w, d, w, d, 3.1, stone, 3, 0.8, 0.96);
        // Jetty overhang second story
        appendTaperedBlock(buf, 0, 3.1, 0.25, w + 0.9, d + 0.9, w + 0.9, d + 0.9, 3.0, warmPlaster, 0, 0.9, 1.0);
        appendTimberFraming(buf, 0, 3.1, 0.25, w + 0.9, d + 0.9, 3.0, oak);
        appendGableRoof(buf, 0, 6.1, 0.25, w + 0.9, d + 0.9, 3.9, terracotta, warmPlaster, oak, false);
        appendDormer(buf, -3.2, 6.2, d * 0.5 + 0.45, 2.2, 1.65, terracotta, warmPlaster, oak);
        appendDormer(buf, 3.2, 6.2, d * 0.5 + 0.45, 2.2, 1.65, terracotta, warmPlaster, oak);
        appendEntranceDoorway(buf, 0, 0, d * 0.5, 2.3, 2.65, darkOak, darkStone);
        appendAwningCanopy(buf, -4.2, 3.15, d * 0.5, 4.2, 2.2, 0.72, '#2d5b88', '#efe4cf', oak);
        appendHangingSignAndBanner(buf, 2.6, 3.1, d * 0.5 + 0.4, '#d97706', oak);
        appendWindowUnit(buf, 4.1, 1.75, d * 0.5, 1.6, 1.25, 'z+', oak);
        appendWindowUnit(buf, 0, 4.6, d * 0.5 + 0.72, 1.6, 1.35, 'z+', oak);
        appendWindowUnit(buf, -4.2, 4.6, d * 0.5 + 0.72, 1.4, 1.35, 'z+', oak);
        appendWindowUnit(buf, 4.2, 4.6, d * 0.5 + 0.72, 1.4, 1.35, 'z+', oak);
        appendStoneChimney(buf, 5.2, 0, -2.8, 10.2, darkStone);
        break;
      }

      case 'smithy_armory': {
        const w = 11.8;
        const d = 9.4;
        appendTaperedBlock(buf, 0, 0, 0, w, d, w - 0.2, d - 0.2, 3.4, darkStone, 3, 0.78, 0.95);
        appendTaperedBlock(buf, 0, 3.4, 0, w - 0.2, d - 0.2, w - 0.2, d - 0.2, 2.4, '#dfd3c1', 0);
        appendTimberFraming(buf, 0, 3.4, 0, w - 0.2, d - 0.2, 2.4, darkOak);
        appendGableRoof(buf, 0, 5.8, 0, w - 0.2, d - 0.2, 3.3, deepCobalt, '#dfd3c1', darkOak, false);
        appendEntranceDoorway(buf, -1.6, 0, d * 0.5 - 0.08, 2.4, 2.7, darkOak, stone);
        appendAwningCanopy(buf, 2.8, 3.4, d * 0.5 - 0.08, 4.6, 2.4, 0.75, '#991b1b', '#e7d8c5', darkOak);
        // Forge glowing furnace hearth window on porch + massive stone chimney
        appendWindowUnit(buf, 2.8, 1.5, d * 0.5 - 0.08, 2.0, 1.5, 'z+', darkOak, '#fb923c');
        appendWindowUnit(buf, -2.5, 4.5, d * 0.5 - 0.1, 1.4, 1.2, 'z+', darkOak);
        appendWindowUnit(buf, 2.5, 4.5, d * 0.5 - 0.1, 1.4, 1.2, 'z+', darkOak);
        appendHangingSignAndBanner(buf, -3.7, 3.4, d * 0.5 - 0.05, '#b45309', darkOak);
        appendStoneChimney(buf, 4.2, 0, -2.2, 9.8, '#5a6270');
        break;
      }

      case 'apothecary': {
        const w = 9.6;
        const d = 8.4;
        appendTaperedBlock(buf, 0, 0, 0, w, d, w, d, 0.7, stone, 3);
        appendTaperedBlock(buf, 0, 0.7, 0, w, d, w, d, 2.7, warmPlaster, 0);
        appendTaperedBlock(buf, 0, 3.4, 0, w + 0.4, d + 0.4, w + 0.4, d + 0.4, 2.4, cream, 0);
        appendTimberFraming(buf, 0, 0.7, 0, w, d, 2.7, oak);
        appendTimberFraming(buf, 0, 3.4, 0, w + 0.4, d + 0.4, 2.4, oak);
        appendGableRoof(buf, 0, 5.8, 0, w + 0.4, d + 0.4, 3.6, '#2d6a6c', cream, oak, true);
        // Side octagonal alchemist turret with conical roof
        appendRadialColumn(buf, w * 0.5 + 0.5, 0, -0.5, 2.1, 2.0, 6.2, 8, stone, 3);
        appendRadialColumn(buf, w * 0.5 + 0.5, 6.2, -0.5, 2.45, 0.08, 3.5, 8, '#2d6a6c', 2);
        appendEntranceDoorway(buf, -0.8, 0, d * 0.5, 1.9, 2.4, darkOak, stone);
        appendAwningCanopy(buf, 2.4, 3.25, d * 0.5, 3.4, 1.85, 0.6, '#0f766e', '#ecfdf5', oak);
        appendWindowUnit(buf, 2.2, 1.7, d * 0.5, 1.3, 1.2, 'z+', oak, '#6ee7b7');
        appendWindowUnit(buf, 0, 4.6, d * 0.5 + 0.2, 1.5, 1.3, 'z+', oak);
        appendHangingSignAndBanner(buf, -2.6, 3.4, d * 0.5, '#0d9488', oak);
        break;
      }

      case 'card_vault': {
        const w = 12.6;
        const d = 10.2;
        appendTaperedBlock(buf, 0, 0, 0, w + 0.4, d + 0.4, w, d, 3.5, '#cbd5e1', 6, 0.85, 1.0);
        appendTaperedBlock(buf, 0, 3.5, 0, w - 0.3, d - 0.3, w - 0.3, d - 0.3, 2.9, '#f1f5f9', 6, 0.9, 1.0);
        appendGableRoof(buf, 0, 6.4, 0, w - 0.3, d - 0.3, 3.8, '#2b4d82', '#f1f5f9', '#475569', false);
        // Front pillars & arcane finials
        appendRadialColumn(buf, -2.5, 0, d * 0.5 + 0.7, 0.42, 0.36, 3.6, 8, '#e2e8f0', 6);
        appendRadialColumn(buf, 2.5, 0, d * 0.5 + 0.7, 0.42, 0.36, 3.6, 8, '#e2e8f0', 6);
        appendRadialColumn(buf, -5.2, 6.4, d * 0.42, 0.8, 0.06, 2.8, 6, '#2563eb', 2);
        appendRadialColumn(buf, 5.2, 6.4, d * 0.42, 0.8, 0.06, 2.8, 6, '#2563eb', 2);
        appendEntranceDoorway(buf, 0, 0, d * 0.5 + 0.12, 2.5, 2.9, '#334155', '#94a3b8');
        appendWindowUnit(buf, 0, 4.9, d * 0.5 - 0.12, 2.0, 1.6, 'z+', '#334155', '#7dd3fc');
        appendWindowUnit(buf, -3.8, 4.9, d * 0.5 - 0.12, 1.3, 1.5, 'z+', '#334155', '#7dd3fc');
        appendWindowUnit(buf, 3.8, 4.9, d * 0.5 - 0.12, 1.3, 1.5, 'z+', '#334155', '#7dd3fc');
        appendHangingSignAndBanner(buf, -4.2, 3.4, d * 0.5 + 0.2, '#1d4ed8', darkOak);
        appendHangingSignAndBanner(buf, 4.2, 3.4, d * 0.5 + 0.2, '#1d4ed8', darkOak);
        break;
      }

      case 'training_hall': {
        const w = 12.0;
        const d = 8.8;
        appendTaperedBlock(buf, 0, 0, 0, w, d, w, d, 0.7, darkStone, 3);
        appendTaperedBlock(buf, 0, 0.7, 0, w, d, w, d, 3.2, '#e2d7c5', 0);
        appendTimberFraming(buf, 0, 0.7, 0, w, d, 3.2, darkOak);
        appendGableRoof(buf, 0, 3.9, 0, w, d, 3.4, terracotta, '#e2d7c5', darkOak, false);
        appendEntranceDoorway(buf, 0, 0, d * 0.5, 2.6, 2.75, darkOak, stone);
        appendAwningCanopy(buf, 0, 3.6, d * 0.5, 8.6, 2.2, 0.65, '#991b1b', '#f3e8d8', darkOak);
        appendHangingSignAndBanner(buf, -4.9, 3.5, d * 0.5, '#b91c1c', darkOak);
        appendHangingSignAndBanner(buf, 4.9, 3.5, d * 0.5, '#b91c1c', darkOak);
        appendWindowUnit(buf, -3.5, 2.1, d * 0.5, 1.3, 1.15, 'z+', darkOak);
        appendWindowUnit(buf, 3.5, 2.1, d * 0.5, 1.3, 1.15, 'z+', darkOak);
        break;
      }

      case 'townhouse': {
        const w = 8.4;
        const d = 8.6;
        appendTaperedBlock(buf, 0, 0, 0, w, d, w, d, 2.9, stone, 3, 0.82, 0.96);
        appendTaperedBlock(buf, 0, 2.9, 0.22, w + 0.55, d + 0.55, w + 0.55, d + 0.55, 2.8, cream, 0);
        appendTimberFraming(buf, 0, 2.9, 0.22, w + 0.55, d + 0.55, 2.8, oak);
        appendGableRoof(buf, 0, 5.7, 0.22, w + 0.55, d + 0.55, 3.4, slateBlue, cream, oak, true);
        appendEntranceDoorway(buf, -1.2, 0, d * 0.5, 1.75, 2.35, darkOak, darkStone);
        appendAwningCanopy(buf, 1.9, 2.8, d * 0.5, 3.2, 1.7, 0.55, '#1d4ed8', '#f5ebd8', oak);
        appendWindowUnit(buf, 1.9, 1.65, d * 0.5, 1.4, 1.15, 'z+', oak);
        appendWindowUnit(buf, -1.6, 4.3, d * 0.5 + 0.48, 1.2, 1.2, 'z+', oak);
        appendWindowUnit(buf, 1.6, 4.3, d * 0.5 + 0.48, 1.2, 1.2, 'z+', oak);
        appendStoneChimney(buf, 2.8, 0, -2.5, 8.9, darkStone);
        break;
      }

      case 'cottage': {
        const w = 7.6;
        const d = 7.2;
        appendTaperedBlock(buf, 0, 0, 0, w, d, w, d, 0.75, stone, 3);
        appendTaperedBlock(buf, 0, 0.75, 0, w, d, w, d, 2.7, warmPlaster, 0);
        appendTimberFraming(buf, 0, 0.75, 0, w, d, 2.7, oak);
        appendGableRoof(buf, 0, 3.45, 0, w, d, 3.1, slateBlue, warmPlaster, oak, true);
        appendEntranceDoorway(buf, -1.0, 0, d * 0.5, 1.65, 2.25, darkOak, stone);
        appendWindowUnit(buf, 1.75, 2.05, d * 0.5, 1.35, 1.15, 'z+', oak);
        appendWindowUnit(buf, 0, 4.5, d * 0.5, 1.1, 0.95, 'z+', oak);
        appendStoneChimney(buf, -2.5, 0, -1.8, 6.8, darkStone);
        break;
      }

      case 'citadel_keep': {
        // Soaring High Sanctum Citadel Castle on Northern Cliff Terrace
        const w = 26.0;
        const d = 18.0;
        appendTaperedBlock(buf, 0, 0, 0, w, d, w - 0.8, d - 0.8, 9.0, '#cbd5e1', 6, 0.82, 1.0);
        // Crenellated curtain wall top
        for (let bx = -w * 0.46; bx <= w * 0.46; bx += 2.6) {
          appendTaperedBlock(buf, bx, 9.0, d * 0.46, 1.25, 0.8, 1.25, 0.8, 1.15, '#e2e8f0', 6);
        }
        // Central grand castle keep rising behind
        appendTaperedBlock(buf, 0, 7.5, -1.0, 14.0, 12.0, 13.0, 11.2, 8.5, '#e2e8f0', 6, 0.86, 1.04);
        appendGableRoof(buf, 0, 16.0, -1.0, 13.0, 11.2, 5.2, '#2d538a', '#e2e8f0', '#475569', false);
        // Central Grand Sanctum Spire
        appendRadialColumn(buf, 0, 16.0, -1.5, 2.6, 2.2, 7.5, 8, '#f1f5f9', 6);
        appendRadialColumn(buf, 0, 23.5, -1.5, 3.0, 0.1, 6.5, 8, '#284b7e', 2);
        // 4 Corner Royal Turrets with pointed cobalt roofs
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const tx = sx * 12.2;
            const tz = sz * 8.2;
            appendRadialColumn(buf, tx, 0, tz, 2.6, 2.35, 13.2, 10, '#cbd5e1', 6, 0.8, 1.0);
            appendRadialColumn(buf, tx, 13.2, tz, 3.0, 0.1, 5.8, 10, '#2b4f82', 2);
            appendWindowUnit(buf, tx, 9.5, tz + 2.4, 0.9, 1.6, 'z+', '#334155', '#93c5fd');
          }
        }
        // Monumental Castle Gate & Twin Radiant Windows
        appendEntranceDoorway(buf, 0, 0, d * 0.5 - 0.35, 4.2, 4.8, '#3b2819', '#64748b');
        appendWindowUnit(buf, -5.5, 5.2, d * 0.5 - 0.38, 1.7, 2.6, 'z+', '#334155', '#fde68a');
        appendWindowUnit(buf, 5.5, 5.2, d * 0.5 - 0.38, 1.7, 2.6, 'z+', '#334155', '#fde68a');
        appendWindowUnit(buf, 0, 12.5, 4.6, 2.6, 3.2, 'z+', '#334155', '#93c5fd');
        appendHangingSignAndBanner(buf, -3.5, 8.2, d * 0.5 - 0.25, '#b91c1c', darkOak);
        appendHangingSignAndBanner(buf, 3.5, 8.2, d * 0.5 - 0.25, '#b91c1c', darkOak);
        break;
      }
    }

    return finalizeBuffers(buf);
  });
}

export function getCityWallSegmentGeometry(): THREE.BufferGeometry {
  return cached('city_wall_seg', () => {
    const buf = createBuffers();
    const stone = '#94a3b8';
    const capStone = '#cbd5e1';
    const w = 16.4;
    const d = 2.8;
    const h = 7.2;
    // Battered stone base + upper wall
    appendTaperedBlock(buf, 0, 0, 0, w, d + 1.0, w, d, h, stone, 3, 0.76, 0.98);
    // Walkway parapet shelf
    appendTaperedBlock(buf, 0, h, 0, w, d + 0.5, w, d + 0.5, 0.36, capStone, 3, 0.9, 1.04);
    // Merlon battlements front & back
    const numMerlons = 5;
    for (let i = 0; i < numMerlons; i++) {
      const mx = -w * 0.4 + (i / (numMerlons - 1)) * w * 0.8;
      appendTaperedBlock(buf, mx, h + 0.36, d * 0.52, 1.75, 0.68, 1.65, 0.68, 1.15, capStone, 3, 0.88, 1.04);
    }
    return finalizeBuffers(buf);
  });
}

export function getCityWatchtowerGeometry(): THREE.BufferGeometry {
  return cached('city_watchtower', () => {
    const buf = createBuffers();
    const stone = '#94a3b8';
    const oak = '#6b472b';
    const cream = '#e8dcc8';
    const slateBlue = '#365884';
    // Battered stone lower keep
    appendTaperedBlock(buf, 0, 0, 0, 5.4, 5.4, 4.6, 4.6, 8.2, stone, 3, 0.76, 0.98);
    // Timber overhanging lookout gallery
    appendTaperedBlock(buf, 0, 8.2, 0, 5.6, 5.6, 5.6, 5.6, 3.0, cream, 0, 0.9, 1.0);
    appendTimberFraming(buf, 0, 8.2, 0, 5.6, 5.6, 3.0, oak);
    // Pointed slate belfry roof
    appendRadialColumn(buf, 0, 11.2, 0, 4.3, 0.1, 4.6, 4, slateBlue, 2, 0.88, 1.06);
    appendWindowUnit(buf, 0, 9.6, 2.8, 1.3, 1.1, 'z+', oak, '#fde68a');
    appendWindowUnit(buf, 0, 9.6, -2.8, 1.3, 1.1, 'z-', oak, '#fde68a');
    appendHangingSignAndBanner(buf, 0, 7.6, 2.4, '#1d4ed8', oak);
    return finalizeBuffers(buf);
  });
}

export function getCityGatehouseGeometry(): THREE.BufferGeometry {
  return cached('city_gatehouse', () => {
    const buf = createBuffers();
    const stone = '#9ca3af';
    const lightStone = '#cbd5e1';
    const slateBlue = '#345580';
    const oak = '#5c3c24';
    // Flanking Twin Stone Gate Towers
    for (const sx of [-1, 1]) {
      const tx = sx * 6.0;
      appendTaperedBlock(buf, tx, 0, 0, 5.4, 5.8, 4.8, 5.2, 10.6, stone, 3, 0.78, 1.0);
      appendTaperedBlock(buf, tx, 10.6, 0, 5.4, 5.6, 5.4, 5.6, 0.45, lightStone, 3);
      appendRadialColumn(buf, tx, 11.05, 0, 3.7, 0.08, 4.4, 6, slateBlue, 2);
      appendWindowUnit(buf, tx, 7.0, 2.65, 0.85, 1.45, 'z+', oak, '#fde68a');
    }
    // Overhead Archway Bridge spanning 7.2m clear doorway!
    appendTaperedBlock(buf, 0, 6.2, 0, 7.6, 4.6, 7.6, 4.6, 4.4, stone, 3, 0.85, 1.02);
    appendTaperedBlock(buf, 0, 10.6, 0, 8.0, 5.0, 8.0, 5.0, 0.4, lightStone, 3);
    // Battlements across bridge
    for (const bx of [-2.4, 0, 2.4]) {
      appendTaperedBlock(buf, bx, 11.0, 2.1, 1.4, 0.6, 1.4, 0.6, 1.1, lightStone, 3);
    }
    // Archway Chamfered Shoulder Wedges
    appendTaperedBlock(buf, -2.9, 4.8, 0, 1.8, 4.6, 0.5, 4.6, 1.4, stone, 3);
    appendTaperedBlock(buf, 2.9, 4.8, 0, 1.8, 4.6, 0.5, 4.6, 1.4, stone, 3);
    // Banners flanking hero gate
    appendHangingSignAndBanner(buf, -3.5, 9.6, 2.35, '#b91c1c', oak);
    appendHangingSignAndBanner(buf, 3.5, 9.6, 2.35, '#b91c1c', oak);
    return finalizeBuffers(buf);
  });
}

export function getMarketStallGeometry(variant: 0 | 1 | 2): THREE.BufferGeometry {
  return cached(`market_stall_${variant}`, () => {
    const buf = createBuffers();
    const oak = '#6b472b';
    const plank = '#8a5d38';
    const stripeA = variant === 0 ? '#b91c1c' : variant === 1 ? '#1d4ed8' : '#0f766e';
    const stripeB = '#f3ead8';
    // Wooden counter & shelf
    appendTaperedBlock(buf, 0, 0, 0.45, 4.4, 1.35, 4.4, 1.35, 1.05, oak, 1, 0.78, 0.96);
    appendTaperedBlock(buf, 0, 1.05, 0.45, 4.65, 1.55, 4.65, 1.55, 0.14, plank, 1);
    // Corner awning posts
    for (const sx of [-1, 1]) {
      for (const sz of [-0.9, 1.05]) {
        appendTaperedBlock(buf, sx * 2.05, 0, sz, 0.2, 0.2, 0.2, 0.2, sz > 0 ? 2.65 : 3.25, oak, 1);
      }
    }
    // Sloped Striped Market Canopy
    const strips = 5;
    const sw = 4.9 / strips;
    for (let i = 0; i < strips; i++) {
      const x0 = -2.45 + i * sw;
      const x1 = x0 + sw;
      const col = i % 2 === 0 ? stripeA : stripeB;
      pushQuad(buf, [x0, 2.6, 1.35], [x1, 2.6, 1.35], [x1, 3.3, -1.1], [x0, 3.3, -1.1], col, 5, 0.92, 1.04);
      pushQuad(buf, [x0, 2.25, 1.35], [x1, 2.25, 1.35], [x1, 2.6, 1.35], [x0, 2.6, 1.35], col, 5, 0.86, 0.96);
    }
    // Display crates / fruit baskets / potion vials on counter
    appendTaperedBlock(buf, -1.35, 1.19, 0.45, 0.95, 0.8, 1.05, 0.85, 0.36, variant === 2 ? '#10b981' : '#f59e0b', 5);
    appendTaperedBlock(buf, 0.0, 1.19, 0.45, 0.95, 0.8, 1.05, 0.85, 0.36, variant === 1 ? '#60a5fa' : '#ef4444', 5);
    appendTaperedBlock(buf, 1.35, 1.19, 0.45, 0.95, 0.8, 1.05, 0.85, 0.36, '#a3e635', 5);
    return finalizeBuffers(buf);
  });
}

export function getHeroStatueMonumentGeometry(): THREE.BufferGeometry {
  return cached('hero_statue_monument', () => {
    const buf = createBuffers();
    const stone = '#94a3b8';
    const marble = '#d8dee9';
    const bronze = '#64748b';
    // 3-tier Octagonal Stepped Plaza Pedestal
    appendRadialColumn(buf, 0, 0, 0, 8.8, 8.5, 0.42, 8, stone, 3, 0.8, 0.98);
    appendRadialColumn(buf, 0, 0.42, 0, 7.2, 6.9, 0.42, 8, stone, 3, 0.82, 1.0);
    appendRadialColumn(buf, 0, 0.84, 0, 5.6, 5.3, 0.45, 8, '#cbd5e1', 6, 0.86, 1.02);
    // Tall Sculpted Statue Plinth
    appendTaperedBlock(buf, 0, 1.29, 0, 4.2, 4.2, 3.6, 3.6, 3.2, '#cbd5e1', 6, 0.85, 1.04);
    appendTaperedBlock(buf, 0, 4.49, 0, 4.0, 4.0, 4.0, 4.0, 0.4, marble, 6);

    // Sculpted Founder Knight Figure (Marble & Bronze Cel)
    const yBase = 4.89;
    // Boots & Armored Greaves
    appendTaperedBlock(buf, -0.45, yBase, 0, 0.48, 0.56, 0.42, 0.48, 2.0, marble, 6);
    appendTaperedBlock(buf, 0.45, yBase, 0, 0.48, 0.56, 0.42, 0.48, 2.0, marble, 6);
    // Armored Cuirass & Pauldrons
    appendTaperedBlock(buf, 0, yBase + 2.0, 0, 1.15, 0.72, 1.48, 0.88, 2.1, marble, 6);
    appendTaperedBlock(buf, -0.95, yBase + 3.5, 0, 0.65, 0.75, 0.55, 0.65, 0.58, bronze, 6);
    appendTaperedBlock(buf, 0.95, yBase + 3.5, 0, 0.65, 0.75, 0.55, 0.65, 0.58, bronze, 6);
    // Hero Flowing Draped Stone Cloak sweeping backward
    pushQuad(
      buf,
      [-1.4, yBase + 0.35, -1.6],
      [1.4, yBase + 0.35, -1.6],
      [0.85, yBase + 3.9, -0.42],
      [-0.85, yBase + 3.9, -0.42],
      bronze,
      6,
      0.78,
      1.02
    );
    // Sculpted Head & Hair Crest
    appendRadialColumn(buf, 0, yBase + 4.15, 0.05, 0.46, 0.38, 0.92, 8, marble, 6);
    // Raised Right Arm + Towering Greatsword held skyward
    appendTaperedBlock(buf, 1.08, yBase + 3.6, 0.25, 0.42, 0.42, 0.34, 0.34, 1.9, marble, 6);
    appendTaperedBlock(buf, 1.08, yBase + 5.2, 0.35, 0.95, 0.2, 0.95, 0.2, 0.16, '#fbbf24', 6);
    appendTaperedBlock(buf, 1.08, yBase + 5.36, 0.35, 0.24, 0.1, 0.04, 0.04, 3.6, '#e2e8f0', 6);
    return finalizeBuffers(buf);
  });
}

export function getNoticeBoardGeometry(): THREE.BufferGeometry {
  return cached('notice_board', () => {
    const buf = createBuffers();
    const oak = '#5c3c22';
    const plank = '#7c5332';
    // Side posts + A-frame roof + flyer board
    appendTaperedBlock(buf, -1.55, 0, 0, 0.24, 0.24, 0.22, 0.22, 2.75, oak, 1);
    appendTaperedBlock(buf, 1.55, 0, 0, 0.24, 0.24, 0.22, 0.22, 2.75, oak, 1);
    appendTaperedBlock(buf, 0, 0.95, 0, 2.95, 0.18, 2.95, 0.18, 1.65, plank, 1);
    appendGableRoof(buf, 0, 2.65, 0, 3.3, 0.95, 0.65, '#345580', plank, oak, false);
    // Glowing bounty parchment notices pinned cleanly
    pushQuad(buf, [-1.15, 1.25, 0.11], [-0.45, 1.25, 0.11], [-0.45, 2.2, 0.11], [-1.15, 2.2, 0.11], '#fef3c7', 4);
    pushQuad(buf, [-0.25, 1.45, 0.11], [0.42, 1.45, 0.11], [0.42, 2.35, 0.11], [-0.25, 2.35, 0.11], '#fde68a', 4);
    pushQuad(buf, [0.58, 1.2, 0.11], [1.22, 1.2, 0.11], [1.22, 2.05, 0.11], [0.58, 2.05, 0.11], '#fef08a', 4);
    return finalizeBuffers(buf);
  });
}

export function getBannerStandardGeometry(variant: 'red' | 'blue'): THREE.BufferGeometry {
  return cached(`banner_std_${variant}`, () => {
    const buf = createBuffers();
    const oak = '#47301d';
    const stone = '#94a3b8';
    const cloth = variant === 'red' ? '#b91c1c' : '#1d4ed8';
    appendRadialColumn(buf, 0, 0, 0, 0.45, 0.36, 0.5, 6, stone, 3);
    appendRadialColumn(buf, 0, 0.5, 0, 0.11, 0.08, 4.9, 6, oak, 1);
    appendTaperedBlock(buf, 0.65, 5.1, 0, 1.45, 0.1, 1.45, 0.1, 0.1, oak, 1);
    pushQuad(buf, [0.18, 2.2, 0.06], [1.22, 2.2, 0.06], [1.22, 5.05, 0.06], [0.18, 5.05, 0.06], cloth, 5);
    pushQuad(buf, [1.22, 2.2, -0.06], [0.18, 2.2, -0.06], [0.18, 5.05, -0.06], [1.22, 5.05, -0.06], cloth, 5);
    pushTriangle(buf, [0.18, 2.2, 0.06], [0.7, 1.5, 0.06], [1.22, 2.2, 0.06], '#fbbf24', 5);
    return finalizeBuffers(buf);
  });
}

export function getStreetLampGeometry(): THREE.BufferGeometry {
  return cached('street_lamp', () => {
    const buf = createBuffers();
    const iron = '#334155';
    appendRadialColumn(buf, 0, 0, 0, 0.32, 0.22, 0.55, 6, '#64748b', 3);
    appendRadialColumn(buf, 0, 0.55, 0, 0.1, 0.07, 3.6, 6, iron, 1);
    appendTaperedBlock(buf, 0.32, 3.95, 0, 0.72, 0.1, 0.72, 0.1, 0.1, iron, 1);
    // Glowing Lantern Housing
    appendTaperedBlock(buf, 0.62, 3.45, 0, 0.34, 0.34, 0.4, 0.4, 0.48, '#ffd666', 4, 1.0, 1.15);
    appendRadialColumn(buf, 0.62, 3.93, 0, 0.28, 0.04, 0.24, 4, iron, 1);
    return finalizeBuffers(buf);
  });
}

export function getFestivalBuntingGeometry(): THREE.BufferGeometry {
  return cached('festival_bunting', () => {
    const buf = createBuffers();
    const span = 15.0;
    const hw = span * 0.5;
    const palette = ['#dc2626', '#f59e0b', '#2563eb', '#10b981', '#fef08a'];
    const segs = 14;
    // Catenary rope strip + hanging pennants
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const x0 = -hw + t0 * span;
      const x1 = -hw + t1 * span;
      const sag0 = -Math.sin(t0 * Math.PI) * 1.6;
      const sag1 = -Math.sin(t1 * Math.PI) * 1.6;
      const col = palette[i % palette.length];
      pushTriangle(
        buf,
        [x0 + 0.06, sag0, 0.05],
        [(x0 + x1) * 0.5, (sag0 + sag1) * 0.5 - 0.85, 0.08],
        [x1 - 0.06, sag1, 0.05],
        col,
        5,
        0.98
      );
      pushTriangle(
        buf,
        [x1 - 0.06, sag1, -0.05],
        [(x0 + x1) * 0.5, (sag0 + sag1) * 0.5 - 0.85, -0.08],
        [x0 + 0.06, sag0, -0.05],
        col,
        5,
        0.92
      );
    }
    return finalizeBuffers(buf);
  });
}

export function getCityTreeGeometry(variant: 'sakura' | 'oak'): THREE.BufferGeometry {
  return cached(`city_tree_${variant}`, () => {
    const buf = createBuffers();
    const bark = variant === 'sakura' ? '#5e4034' : '#58412b';
    const foliageA = variant === 'sakura' ? '#f472b6' : '#4d9b44';
    const foliageB = variant === 'sakura' ? '#fbcfe8' : '#74c356';

    // Curved tapered trunk & 3 main spreading limbs
    appendRadialColumn(buf, 0, 0, 0, 0.55, 0.3, 3.2, 7, bark, 1, 0.72, 0.94);
    appendTaperedBlock(buf, -0.75, 2.7, 0.45, 0.28, 0.28, 0.16, 0.16, 1.8, bark, 1, 0.8, 0.96, 0.4);
    appendTaperedBlock(buf, 0.78, 2.6, -0.45, 0.28, 0.28, 0.16, 0.16, 1.8, bark, 1, 0.8, 0.96, -0.4);

    // Sculpted layered painterly canopy lobes (polyhedral faceted blossom domes)
    const lobes: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number; col: string }> = [
      { x: 0, y: 5.2, z: 0, rx: 3.1, ry: 2.0, rz: 3.1, col: foliageA },
      { x: -1.8, y: 4.4, z: 1.2, rx: 2.2, ry: 1.5, rz: 2.2, col: foliageB },
      { x: 1.9, y: 4.5, z: -1.0, rx: 2.3, ry: 1.6, rz: 2.3, col: foliageB },
      { x: 0.4, y: 6.3, z: 0.4, rx: 2.0, ry: 1.4, rz: 2.0, col: foliageB },
    ];
    for (const lb of lobes) {
      appendRadialColumn(buf, lb.x, lb.y - lb.ry * 0.45, lb.z, lb.rx * 0.68, lb.rx * 0.96, lb.ry * 0.55, 8, lb.col, 7, 0.74, 0.96, false);
      appendRadialColumn(buf, lb.x, lb.y + lb.ry * 0.1, lb.z, lb.rx * 0.96, lb.rx * 0.36, lb.ry * 0.62, 8, lb.col, 7, 0.94, 1.08, true);
    }
    return finalizeBuffers(buf);
  });
}

/**
 * Builds the entire Antokiba Haven stone pavement, Town Square dais, radial boulevards,
 * outer ring road, North Citadel retaining cliffs, and connecting Hero Staircase.
 */
export function getCityPavementGeometry(
  lowerY: number,
  upperY: number
): THREE.BufferGeometry {
  return cached(`city_pavement_${lowerY}_${upperY}`, () => {
    const buf = createBuffers();
    const plazaCol = '#d5cfc4';
    const roadCol = '#b8b2a6';
    const cliffCol = '#7b8491';
    const trimCol = '#e6dfd3';
    const y0 = 0.08; // local relative to SAFE_CITY_ELEVATION

    // 1. Central Town Square Octagonal Flagstone Disc (r = 31m)
    const segs = 24;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      pushTriangle(
        buf,
        [0, y0 + 0.04, 0],
        [Math.cos(a1) * 31, y0 + 0.04, Math.sin(a1) * 31],
        [Math.cos(a0) * 31, y0 + 0.04, Math.sin(a0) * 31],
        plazaCol,
        3,
        1.0
      );
      // Outer Ring Boulevard (r = 56..68m)
      pushQuad(
        buf,
        [Math.cos(a0) * 56, y0 + 0.02, Math.sin(a0) * 56],
        [Math.cos(a1) * 56, y0 + 0.02, Math.sin(a1) * 56],
        [Math.cos(a1) * 68, y0 + 0.02, Math.sin(a1) * 68],
        [Math.cos(a0) * 68, y0 + 0.02, Math.sin(a0) * 68],
        roadCol,
        3,
        0.96,
        0.98,
        2,
        2
      );
    }

    // 2. Cardinal Radial Boulevards (S/E/W out to gatehouses r = 108m, N to staircase)
    pushQuad(buf, [-6.5, y0 + 0.03, 30], [6.5, y0 + 0.03, 30], [6.5, y0 + 0.03, 110], [-6.5, y0 + 0.03, 110], roadCol, 3, 1, 1, 3, 16);
    pushQuad(buf, [30, y0 + 0.03, 6.0], [30, y0 + 0.03, -6.0], [110, y0 + 0.03, -6.0], [110, y0 + 0.03, 6.0], roadCol, 3, 1, 1, 16, 3);
    pushQuad(buf, [-110, y0 + 0.03, 6.0], [-110, y0 + 0.03, -6.0], [-30, y0 + 0.03, -6.0], [-30, y0 + 0.03, 6.0], roadCol, 3, 1, 1, 16, 3);
    pushQuad(buf, [-6.5, y0 + 0.03, -34], [6.5, y0 + 0.03, -34], [6.5, y0 + 0.03, -30], [-6.5, y0 + 0.03, -30], roadCol, 3, 1, 1, 3, 2);

    // Diagonal Market Street & Residential Walkways
    for (const ang of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      const ca = Math.cos(ang);
      const sa = Math.sin(ang);
      const px = -sa * 3.8;
      const pz = ca * 3.8;
      pushQuad(
        buf,
        [ca * 29 - px, y0 + 0.025, sa * 29 - pz],
        [ca * 29 + px, y0 + 0.025, sa * 29 + pz],
        [ca * 64 + px, y0 + 0.025, sa * 64 + pz],
        [ca * 64 - px, y0 + 0.025, sa * 64 - pz],
        plazaCol,
        3,
        0.96,
        0.98
      );
    }

    // 3. Grand North Citadel Retaining Cliff & Walkable Staircase (z = -34 -> -56, y = 0 -> upperY - lowerY)
    const rise = upperY - lowerY;
    const stairSteps = 18;
    for (let s = 0; s < stairSteps; s++) {
      const t0 = s / stairSteps;
      const zMid = -34 - t0 * 22;
      const stepH = ((s + 1) / stairSteps) * rise;
      appendTaperedBlock(buf, 0, 0, zMid, 12.6, 22 / stairSteps + 0.35, 12.6, 22 / stairSteps + 0.35, stepH + 0.05, trimCol, 3, 0.88, 1.02);
    }
    // Flanking Stone Balustrades & Cliff Retaining Buttresses along Citadel Front
    appendTaperedBlock(buf, -7.2, 0, -45, 1.8, 22, 1.8, 22, rise * 0.55 + 1.2, trimCol, 3);
    appendTaperedBlock(buf, 7.2, 0, -45, 1.8, 22, 1.8, 22, rise * 0.55 + 1.2, trimCol, 3);
    appendTaperedBlock(buf, -28, 0, -68, 40, 26, 36, 24, rise + 0.08, cliffCol, 3, 0.78, 0.98);
    appendTaperedBlock(buf, 28, 0, -68, 40, 26, 36, 24, rise + 0.08, cliffCol, 3, 0.78, 0.98);
    appendTaperedBlock(buf, 0, 0, -76, 44, 40, 42, 38, rise + 0.08, trimCol, 3, 0.84, 1.0);

    return finalizeBuffers(buf);
  });
}

/**
 * Twin cascading waterfall channels pouring off the Citadel Cliff into Lower Plaza splash basins.
 */
export function getCitadelWaterfallsGeometry(riseHeight: number): THREE.BufferGeometry {
  return cached(`citadel_waterfalls_${riseHeight}`, () => {
    const buf = createBuffers();
    const waterCol = '#7dd3fc';
    const foamCol = '#e0f2fe';
    for (const wx of [-14.5, 14.5]) {
      pushQuad(
        buf,
        [wx - 2.6, 0.1, -36.5],
        [wx + 2.6, 0.1, -36.5],
        [wx + 2.2, riseHeight + 0.25, -54.5],
        [wx - 2.2, riseHeight + 0.25, -54.5],
        waterCol,
        4,
        0.95,
        1.05,
        2,
        5
      );
      // Splash pool stone basin + foam disc at cliff foot
      appendRadialColumn(buf, wx, 0.05, -35.5, 4.2, 3.9, 0.55, 10, '#94a3b8', 3, 0.85, 1.0, false);
      appendRadialColumn(buf, wx, 0.05, -35.5, 3.6, 3.6, 0.36, 10, foamCol, 4, 1.0, 1.05, true);
    }
    return finalizeBuffers(buf);
  });
}

/**
 * Parametric dome hemisphere built cleanly via indexed quads/triangles (zero SphereGeometry).
 */
export function getSanctuaryDomeGeometry(radius: number, segU = 56, segV = 24): THREE.BufferGeometry {
  return cached(`sanctuary_dome_${radius}`, () => {
    const buf = createBuffers();
    const col = '#38bdf8';
    const maxPhi = Math.PI * 0.52;
    for (let iv = 0; iv < segV; iv++) {
      const v0 = iv / segV;
      const v1 = (iv + 1) / segV;
      const p0Ang = v0 * maxPhi;
      const p1Ang = v1 * maxPhi;
      const r0 = Math.sin(p0Ang) * radius;
      const y0 = Math.cos(p0Ang) * radius;
      const r1 = Math.sin(p1Ang) * radius;
      const y1 = Math.cos(p1Ang) * radius;
      for (let iu = 0; iu < segU; iu++) {
        const a0 = (iu / segU) * Math.PI * 2;
        const a1 = ((iu + 1) / segU) * Math.PI * 2;
        const c0 = Math.cos(a0);
        const s0 = Math.sin(a0);
        const c1 = Math.cos(a1);
        const s1 = Math.sin(a1);
        if (iv === 0) {
          pushTriangle(buf, [0, radius, 0], [c1 * r1, y1, s1 * r1], [c0 * r1, y1, s0 * r1], col, 4);
        } else {
          pushQuad(
            buf,
            [c0 * r1, y1, s0 * r1],
            [c0 * r0, y0, s0 * r0],
            [c1 * r0, y0, s1 * r0],
            [c1 * r1, y1, s1 * r1],
            col,
            4
          );
        }
      }
    }
    return finalizeBuffers(buf);
  });
}

/**
 * Pure Procedural NPR Stylized Anime Humanoid Part Geometries (head, torso, arms, legs, spear/apron)
 * so every Antokiba NPC renders cleanly with articulated animation & zero external `.glb` assets.
 */
export interface ProceduralNpcPartGeos {
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  arm: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  prop: THREE.BufferGeometry | null;
}

export function getProceduralNpcPartGeometries(
  role: 'shopkeeper' | 'citizen' | 'guard' | 'guildmaster' | 'innkeeper' | 'blacksmith' | 'alchemist' | 'elder',
  shirtColor: string,
  hairColor: string
): ProceduralNpcPartGeos {
  const key = `npc_${role}_${shirtColor}_${hairColor}`;
  const cachedTorso = _geoCache.get(`${key}_torso`);
  if (cachedTorso) {
    return {
      torso: cachedTorso,
      head: _geoCache.get(`${key}_head`)!,
      arm: _geoCache.get(`${key}_arm`)!,
      leg: _geoCache.get(`${key}_leg`)!,
      prop: _geoCache.get(`${key}_prop`) ?? null,
    };
  }

  // Torso (waist at 0, shoulders at +0.58)
  const bTorso = createBuffers();
  const trousers = '#334155';
  const skin = '#f5d0bc';
  appendTaperedBlock(bTorso, 0, -0.04, 0, 0.36, 0.24, 0.44, 0.26, 0.62, shirtColor, 5, 0.85, 1.04);
  if (role === 'shopkeeper' || role === 'blacksmith' || role === 'innkeeper' || role === 'alchemist') {
    // Merchant apron or belt tabard
    appendTaperedBlock(bufSafe(bTorso), 0, -0.18, 0.12, 0.32, 0.06, 0.26, 0.06, 0.62, role === 'blacksmith' ? '#78350f' : '#f8fafc', 5, 0.9, 1.02);
  }
  if (role === 'guildmaster' || role === 'guard') {
    // Shoulder cloak mantle
    appendTaperedBlock(bTorso, 0, 0.48, -0.08, 0.52, 0.24, 0.46, 0.18, 0.22, role === 'guildmaster' ? '#b91c1c' : '#1e3a8a', 5);
  }
  const torso = finalizeBuffers(bTorso);

  // Head + Stylized Hair Crown (centered around y = 0.16)
  const bHead = createBuffers();
  appendRadialColumn(bHead, 0, 0.02, 0, 0.16, 0.18, 0.28, 8, skin, 0, 0.92, 1.02);
  appendRadialColumn(bHead, 0, 0.24, -0.02, 0.195, 0.14, 0.14, 8, hairColor, 1, 0.88, 1.04);
  appendTaperedBlock(bHead, 0, 0.08, -0.14, 0.28, 0.12, 0.32, 0.12, 0.22, hairColor, 1);
  // Crisp anime eyes
  pushQuad(bHead, [-0.09, 0.14, 0.165], [-0.04, 0.14, 0.165], [-0.04, 0.185, 0.165], [-0.09, 0.185, 0.165], '#0f172a', 1);
  pushQuad(bHead, [0.04, 0.14, 0.165], [0.09, 0.14, 0.165], [0.09, 0.185, 0.165], [0.04, 0.185, 0.165], '#0f172a', 1);
  const head = finalizeBuffers(bHead);

  // Arm (origin at shoulder = 0, hangs down to -0.55)
  const bArm = createBuffers();
  appendTaperedBlock(bArm, 0, -0.34, 0, 0.13, 0.13, 0.15, 0.15, 0.34, shirtColor, 5, 0.88, 1.0);
  appendTaperedBlock(bArm, 0, -0.54, 0, 0.1, 0.1, 0.12, 0.12, 0.2, skin, 0, 0.92, 1.0);
  const arm = finalizeBuffers(bArm);

  // Leg (origin at hip = 0, descends to -0.78)
  const bLeg = createBuffers();
  appendTaperedBlock(bLeg, 0, -0.52, 0, 0.15, 0.16, 0.18, 0.18, 0.52, trousers, 5, 0.85, 0.98);
  appendTaperedBlock(bLeg, 0, -0.78, 0.03, 0.16, 0.22, 0.15, 0.17, 0.26, '#451a03', 1, 0.78, 0.94);
  const leg = finalizeBuffers(bLeg);

  let prop: THREE.BufferGeometry | null = null;
  if (role === 'guard') {
    const bProp = createBuffers();
    appendRadialColumn(bProp, 0, -0.45, 0.06, 0.035, 0.03, 1.95, 6, '#5c3c24', 1);
    appendTaperedBlock(bProp, 0, 1.5, 0.06, 0.09, 0.03, 0.01, 0.01, 0.34, '#e2e8f0', 6);
    prop = finalizeBuffers(bProp);
  } else if (role === 'blacksmith') {
    const bProp = createBuffers();
    appendRadialColumn(bProp, 0, -0.52, 0.18, 0.03, 0.03, 0.45, 6, '#451a03', 1);
    appendTaperedBlock(bProp, 0, -0.58, 0.24, 0.18, 0.32, 0.18, 0.32, 0.14, '#64748b', 6);
    prop = finalizeBuffers(bProp);
  } else if (role === 'shopkeeper') {
    const bProp = createBuffers();
    appendTaperedBlock(bProp, 0, -0.52, 0.16, 0.24, 0.18, 0.24, 0.18, 0.06, '#fef3c7', 4);
    prop = finalizeBuffers(bProp);
  }

  _geoCache.set(`${key}_torso`, torso);
  _geoCache.set(`${key}_head`, head);
  _geoCache.set(`${key}_arm`, arm);
  _geoCache.set(`${key}_leg`, leg);
  if (prop) _geoCache.set(`${key}_prop`, prop);

  return { torso, head, arm, leg, prop };
}

function bufSafe(b: CityMeshBuffers): CityMeshBuffers {
  return b;
}
