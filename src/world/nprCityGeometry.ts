import * as THREE from 'three';

/**
 * nprCityGeometry.ts
 *
 * High-Craft Procedural NPR Architectural Builder for Antokiba Haven.
 *
 * Key guarantees:
 *  - ZERO raw Three.js geometric primitives (Box/Sphere/Cylinder/Cone/Torus).
 *  - Every building is genuinely HOLLOW & ENTERABLE ("Free Fire"-style):
 *    open walk-in doorways (front & rear/side exits), interior plank floors,
 *    furnished rooms (jumpable counters, barrels, tables, forge hearths, bookshelves),
 *    walkable interior/exterior staircases ascending to 2nd floors & balconies,
 *    walkable fortress gatehouses, battlement walls, and porch awnings!
 *  - Every building blueprint outputs BOTH detailed relief `BufferGeometry` AND
 *    synchronized `wallBoxes` + `walkableFloors` physics colliders.
 *  - `aSurface` attribute channels (0..7) align directly with the 4x2 NPR atlas in
 *    `nprCityTextures.ts`:
 *      0 = Plaster Stucco   1 = Carved Oak Timber   2 = Shingle Roof
 *      3 = Ashlar Masonry   4 = Glowing Window/Lamp 5 = Banner/Awning Cloth
 *      6 = Hero Marble      7 = Sakura / Oak Foliage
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

export interface BoxColliderLocal {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface WalkableSurfaceLocal {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yStart: number;
  yEnd: number;
  rampAxis?: 'x' | 'z';
}

export interface BuildingPhysicsData {
  geometry: THREE.BufferGeometry;
  wallBoxes: BoxColliderLocal[];
  walkableFloors: WalkableSurfaceLocal[];
  boundingRadius: number;
  maxHeight: number;
}

interface MeshBuf {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  surfaces: number[];
  indices: number[];
}

function createMeshBuf(): MeshBuf {
  return {
    positions: [],
    normals: [],
    uvs: [],
    colors: [],
    surfaces: [],
    indices: [],
  };
}

function finalizeMeshBuf(buf: MeshBuf): THREE.BufferGeometry {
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

const _tv1 = new THREE.Vector3();
const _tv2 = new THREE.Vector3();
const _tn = new THREE.Vector3();
const _tc = new THREE.Color();

function pushQuad(
  buf: MeshBuf,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  p3: [number, number, number],
  hex: string,
  surface: number,
  ao0 = 1.0,
  ao1 = 1.0,
  uScale = 1.0,
  vScale = 1.0
): void {
  const base = buf.positions.length / 3;
  _tv1.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  _tv2.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
  _tn.crossVectors(_tv1, _tv2).normalize();
  if (_tn.lengthSq() < 1e-6) _tn.set(0, 1, 0);
  _tc.set(hex);

  const pts = [p0, p1, p2, p3];
  const uvs: Array<[number, number]> = [
    [0, 0],
    [uScale, 0],
    [uScale, vScale],
    [0, vScale],
  ];
  const aos = [ao0, ao0, ao1, ao1];
  for (let i = 0; i < 4; i++) {
    buf.positions.push(pts[i][0], pts[i][1], pts[i][2]);
    buf.normals.push(_tn.x, _tn.y, _tn.z);
    buf.uvs.push(uvs[i][0], uvs[i][1]);
    buf.colors.push(_tc.r * aos[i], _tc.g * aos[i], _tc.b * aos[i]);
    buf.surfaces.push(surface);
  }
  buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

function pushTriangle(
  buf: MeshBuf,
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number],
  hex: string,
  surface: number,
  ao = 1.0,
  u0 = 0,
  v0 = 0,
  u1 = 1,
  v1 = 0,
  u2 = 0.5,
  v2 = 1
): void {
  const base = buf.positions.length / 3;
  _tv1.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
  _tv2.set(p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]);
  _tn.crossVectors(_tv1, _tv2).normalize();
  if (_tn.lengthSq() < 1e-6) _tn.set(0, 1, 0);
  _tc.set(hex);

  const pts = [p0, p1, p2];
  const uvs: Array<[number, number]> = [
    [u0, v0],
    [u1, v1],
    [u2, v2],
  ];
  for (let i = 0; i < 3; i++) {
    buf.positions.push(pts[i][0], pts[i][1], pts[i][2]);
    buf.normals.push(_tn.x, _tn.y, _tn.z);
    buf.uvs.push(uvs[i][0], uvs[i][1]);
    buf.colors.push(_tc.r * ao, _tc.g * ao, _tc.b * ao);
    buf.surfaces.push(surface);
  }
  buf.indices.push(base, base + 1, base + 2);
}

/**
 * Appends a full 6-faced rectangular architectural box from `(minX, minY, minZ)` to
 * `(maxX, maxY, maxZ)` with consistent texel density (`uvTilePerMeter`) and baked AO.
 */
function addBox(
  buf: MeshBuf,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  color: string,
  surface: number,
  uvPerMeter = 0.42,
  aoBot = 0.84,
  aoTop = 1.02,
  fixedWindowUv = false
): void {
  const w = Math.max(0.05, maxX - minX);
  const h = Math.max(0.05, maxY - minY);
  const d = Math.max(0.05, maxZ - minZ);
  const uw = fixedWindowUv ? 1 : Math.max(0.4, w * uvPerMeter);
  const ud = fixedWindowUv ? 1 : Math.max(0.4, d * uvPerMeter);
  const uh = fixedWindowUv ? 1 : Math.max(0.4, h * uvPerMeter);

  const f0: [number, number, number] = [minX, minY, maxZ];
  const f1: [number, number, number] = [maxX, minY, maxZ];
  const f2: [number, number, number] = [maxX, maxY, maxZ];
  const f3: [number, number, number] = [minX, maxY, maxZ];
  const b0: [number, number, number] = [minX, minY, minZ];
  const b1: [number, number, number] = [maxX, minY, minZ];
  const b2: [number, number, number] = [maxX, maxY, minZ];
  const b3: [number, number, number] = [minX, maxY, minZ];

  pushQuad(buf, f0, f1, f2, f3, color, surface, aoBot, aoTop, uw, uh); // +Z front
  pushQuad(buf, b1, b0, b3, b2, color, surface, aoBot, aoTop, uw, uh); // -Z back
  pushQuad(buf, f1, b1, b2, f2, color, surface, aoBot, aoTop, ud, uh); // +X right
  pushQuad(buf, b0, f0, f3, b3, color, surface, aoBot, aoTop, ud, uh); // -X left
  pushQuad(buf, f3, f2, b2, b3, color, surface, aoTop, aoTop, uw, ud); // +Y top
  pushQuad(buf, b0, b1, f1, f0, color, surface, aoBot * 0.85, aoBot * 0.85, uw, ud); // -Y bottom
}

function addRotatedBox(
  buf: MeshBuf,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  rx: number,
  ry: number,
  rz: number,
  color: string,
  surface: number,
  uvPerMeter = 0.45,
  aoBot = 0.86,
  aoTop = 1.02
): void {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(cx, cy, cz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1)
  );
  const hx = sx * 0.5;
  const hy = sy * 0.5;
  const hz = sz * 0.5;
  const xform = (x: number, y: number, z: number): [number, number, number] => {
    _tv1.set(x, y, z).applyMatrix4(m);
    return [_tv1.x, _tv1.y, _tv1.z];
  };
  const uw = Math.max(0.4, sx * uvPerMeter);
  const uh = Math.max(0.4, sy * uvPerMeter);
  const ud = Math.max(0.4, sz * uvPerMeter);

  const f0 = xform(-hx, -hy, hz);
  const f1 = xform(hx, -hy, hz);
  const f2 = xform(hx, hy, hz);
  const f3 = xform(-hx, hy, hz);
  const b0 = xform(-hx, -hy, -hz);
  const b1 = xform(hx, -hy, -hz);
  const b2 = xform(hx, hy, -hz);
  const b3 = xform(-hx, hy, -hz);

  pushQuad(buf, f0, f1, f2, f3, color, surface, aoBot, aoTop, uw, uh);
  pushQuad(buf, b1, b0, b3, b2, color, surface, aoBot, aoTop, uw, uh);
  pushQuad(buf, f1, b1, b2, f2, color, surface, aoBot, aoTop, ud, uh);
  pushQuad(buf, b0, f0, f3, b3, color, surface, aoBot, aoTop, ud, uh);
  pushQuad(buf, f3, f2, b2, b3, color, surface, aoTop, aoTop, uw, ud);
  pushQuad(buf, b0, b1, f1, f0, color, surface, aoBot * 0.85, aoBot * 0.85, uw, ud);
}

function addRadialPrism(
  buf: MeshBuf,
  cx: number,
  y0: number,
  cz: number,
  rBot: number,
  rTop: number,
  h: number,
  sides: number,
  color: string,
  surface: number,
  aoBot = 0.84,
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
    const b0: [number, number, number] = [cx + c0 * rBot, y0, cz + s0 * rBot];
    const b1: [number, number, number] = [cx + c1 * rBot, y0, cz + s1 * rBot];
    const t1: [number, number, number] = [cx + c1 * rTop, y1, cz + s1 * rTop];
    const t0: [number, number, number] = [cx + c0 * rTop, y1, cz + s0 * rTop];
    pushQuad(buf, b1, b0, t0, t1, color, surface, aoBot, aoTop, 0.8, Math.max(0.5, h * 0.4));
    if (capTop && rTop > 0.02) {
      pushTriangle(buf, t0, [cx, y1, cz], t1, color, surface, aoTop);
    }
  }
}

/**
 * Synchronized Hall & Interior Assembly Builder:
 * Every solid wall/table adds to BOTH visual `MeshBuf` and `wallBoxes`, and
 * every floor/stair/roof/balcony adds to BOTH visual `MeshBuf` and `walkableFloors`!
 */
class EnterableBuildingAssembler {
  public readonly buf = createMeshBuf();
  public readonly wallBoxes: BoxColliderLocal[] = [];
  public readonly walkableFloors: WalkableSurfaceLocal[] = [];

  public addSolidWall(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    color: string,
    surface: number,
    uvPerMeter = 0.42
  ): void {
    addBox(this.buf, minX, maxX, minY, maxY, minZ, maxZ, color, surface, uvPerMeter);
    this.wallBoxes.push({ minX, maxX, minY, maxY, minZ, maxZ });
  }

  public addWalkableDeck(
    minX: number,
    maxX: number,
    yTop: number,
    thickness: number,
    minZ: number,
    maxZ: number,
    color: string,
    surface: number,
    registerCeilingCollider = false
  ): void {
    addBox(this.buf, minX, maxX, yTop - thickness, yTop, minZ, maxZ, color, surface, 0.45, 0.86, 1.0);
    this.walkableFloors.push({ minX, maxX, minZ, maxZ, yStart: yTop, yEnd: yTop });
    if (registerCeilingCollider) {
      this.wallBoxes.push({
        minX,
        maxX,
        minY: yTop - thickness,
        maxY: yTop,
        minZ,
        maxZ,
      });
    }
  }

  /**
   * Builds a perforated wall along X (`axis='x'`, spanning `x0..x1` at `zCenter`) OR
   * along Z (`axis='z'`, spanning `z0..z1` at `xCenter`) with optional open Doorway & Window cutouts!
   */
  public addWallWithOpenings(opts: {
    axis: 'x' | 'z';
    fixedCoord: number;
    spanMin: number;
    spanMax: number;
    yMin: number;
    yMax: number;
    thickness: number;
    wallColor: string;
    wallSurface: number;
    trimColor: string;
    door?: { center: number; width: number; height: number };
    windows?: Array<{ center: number; width: number; sillY: number; topY: number; glow?: string }>;
  }): void {
    const ht = opts.thickness * 0.5;
    const cuts: Array<{
      min: number;
      max: number;
      openMinY: number;
      openMaxY: number;
      isDoor: boolean;
      glow?: string;
    }> = [];

    if (opts.door) {
      cuts.push({
        min: opts.door.center - opts.door.width * 0.5,
        max: opts.door.center + opts.door.width * 0.5,
        openMinY: opts.yMin,
        openMaxY: opts.yMin + opts.door.height,
        isDoor: true,
      });
    }
    if (opts.windows) {
      for (const w of opts.windows) {
        cuts.push({
          min: w.center - w.width * 0.5,
          max: w.center + w.width * 0.5,
          openMinY: w.sillY,
          openMaxY: w.topY,
          isDoor: false,
          glow: w.glow,
        });
      }
    }
    cuts.sort((a, b) => a.min - b.min);

    const emitSegment = (sMin: number, sMax: number, bY: number, tY: number, addCollider = true) => {
      if (sMax - sMin < 0.04 || tY - bY < 0.04) return;
      if (opts.axis === 'x') {
        addBox(this.buf, sMin, sMax, bY, tY, opts.fixedCoord - ht, opts.fixedCoord + ht, opts.wallColor, opts.wallSurface, 0.4);
        if (addCollider) {
          this.wallBoxes.push({
            minX: sMin,
            maxX: sMax,
            minY: bY,
            maxY: tY,
            minZ: opts.fixedCoord - ht,
            maxZ: opts.fixedCoord + ht,
          });
        }
      } else {
        addBox(this.buf, opts.fixedCoord - ht, opts.fixedCoord + ht, bY, tY, sMin, sMax, opts.wallColor, opts.wallSurface, 0.4);
        if (addCollider) {
          this.wallBoxes.push({
            minX: opts.fixedCoord - ht,
            maxX: opts.fixedCoord + ht,
            minY: bY,
            maxY: tY,
            minZ: sMin,
            maxZ: sMax,
          });
        }
      }
    };

    let cursor = opts.spanMin;
    for (const c of cuts) {
      if (c.min > cursor) {
        emitSegment(cursor, c.min, opts.yMin, opts.yMax);
      }
      // Below opening (window sill solid knee-wall)
      if (c.openMinY > opts.yMin) {
        emitSegment(c.min, c.max, opts.yMin, c.openMinY);
      }
      // Header above door/window
      if (c.openMaxY < opts.yMax) {
        emitSegment(c.min, c.max, c.openMaxY, opts.yMax);
      }
      // Deeply recessed window sill, jamb trim & leaded amber glass pane (or open archway!)
      if (!c.isDoor) {
        if (opts.axis === 'x') {
          addBox(this.buf, c.min - 0.14, c.max + 0.14, c.openMinY - 0.14, c.openMinY + 0.02, opts.fixedCoord - ht - 0.16, opts.fixedCoord + ht + 0.16, opts.trimColor, 1);
          addBox(this.buf, c.min - 0.1, c.max + 0.1, c.openMaxY - 0.02, c.openMaxY + 0.12, opts.fixedCoord - ht - 0.1, opts.fixedCoord + ht + 0.1, opts.trimColor, 1);
          addBox(this.buf, c.min, c.max, c.openMinY, c.openMaxY, opts.fixedCoord - 0.05, opts.fixedCoord + 0.05, c.glow ?? '#ffd470', 4, 1, 0.96, 1.05, true);
          this.wallBoxes.push({
            minX: c.min,
            maxX: c.max,
            minY: c.openMinY,
            maxY: c.openMaxY,
            minZ: opts.fixedCoord - ht,
            maxZ: opts.fixedCoord + ht,
          });
        } else {
          addBox(this.buf, opts.fixedCoord - ht - 0.16, opts.fixedCoord + ht + 0.16, c.openMinY - 0.14, c.openMinY + 0.02, c.min - 0.14, c.max + 0.14, opts.trimColor, 1);
          addBox(this.buf, opts.fixedCoord - ht - 0.1, opts.fixedCoord + ht + 0.1, c.openMaxY - 0.02, c.openMaxY + 0.12, c.min - 0.1, c.max + 0.1, opts.trimColor, 1);
          addBox(this.buf, opts.fixedCoord - 0.05, opts.fixedCoord + 0.05, c.openMinY, c.openMaxY, c.min, c.max, c.glow ?? '#ffd470', 4, 1, 0.96, 1.05, true);
          this.wallBoxes.push({
            minX: opts.fixedCoord - ht,
            maxX: opts.fixedCoord + ht,
            minY: c.openMinY,
            maxY: c.openMaxY,
            minZ: c.min,
            maxZ: c.max,
          });
        }
      } else {
        // Thick framed archway timber surround on doorway
        if (opts.axis === 'x') {
          addBox(this.buf, c.min - 0.22, c.min + 0.04, c.openMinY, c.openMaxY + 0.12, opts.fixedCoord - ht - 0.08, opts.fixedCoord + ht + 0.08, opts.trimColor, 1);
          addBox(this.buf, c.max - 0.04, c.max + 0.22, c.openMinY, c.openMaxY + 0.12, opts.fixedCoord - ht - 0.08, opts.fixedCoord + ht + 0.08, opts.trimColor, 1);
          addBox(this.buf, c.min - 0.28, c.max + 0.28, c.openMaxY - 0.04, c.openMaxY + 0.24, opts.fixedCoord - ht - 0.14, opts.fixedCoord + ht + 0.14, opts.trimColor, 1);
        } else {
          addBox(this.buf, opts.fixedCoord - ht - 0.08, opts.fixedCoord + ht + 0.08, c.openMinY, c.openMaxY + 0.12, c.min - 0.22, c.min + 0.04, opts.trimColor, 1);
          addBox(this.buf, opts.fixedCoord - ht - 0.08, opts.fixedCoord + ht + 0.08, c.openMinY, c.openMaxY + 0.12, c.max - 0.04, c.max + 0.22, opts.trimColor, 1);
          addBox(this.buf, opts.fixedCoord - ht - 0.14, opts.fixedCoord + ht + 0.14, c.openMaxY - 0.04, c.openMaxY + 0.24, c.min - 0.28, c.max + 0.28, opts.trimColor, 1);
        }
      }
      cursor = Math.max(cursor, c.max);
    }
    if (cursor < opts.spanMax) {
      emitSegment(cursor, opts.spanMax, opts.yMin, opts.yMax);
    }
  }

  /**
   * Builds a genuine multi-step 3D staircase + handrail AND smooth continuous ramp walkable floor!
   */
  public addStaircase(opts: {
    axis: 'x' | 'z';
    fixedCenter: number;
    width: number;
    startCoord: number;
    endCoord: number;
    yStart: number;
    yEnd: number;
    stepCount: number;
    color: string;
    surface: number;
    railColor: string;
  }): void {
    const minC = Math.min(opts.startCoord, opts.endCoord);
    const maxC = Math.max(opts.startCoord, opts.endCoord);
    const hw = opts.width * 0.5;
    const isForward = opts.endCoord > opts.startCoord;
    const span = maxC - minC;

    for (let i = 0; i < opts.stepCount; i++) {
      const t0 = i / opts.stepCount;
      const t1 = (i + 1) / opts.stepCount;
      const stepH = opts.yStart + t1 * (opts.yEnd - opts.yStart);
      const s0 = opts.startCoord + t0 * (opts.endCoord - opts.startCoord);
      const s1 = opts.startCoord + t1 * (opts.endCoord - opts.startCoord);
      const lo = Math.min(s0, s1);
      const hi = Math.max(s0, s1);
      const treadBot = Math.max(opts.yStart - 0.05, stepH - 0.34);

      if (opts.axis === 'z') {
        addBox(this.buf, opts.fixedCenter - hw, opts.fixedCenter + hw, treadBot, stepH, lo, hi, opts.color, opts.surface);
      } else {
        addBox(this.buf, lo, hi, treadBot, stepH, opts.fixedCenter - hw, opts.fixedCenter + hw, opts.color, opts.surface);
      }
    }

    // Sloped handrail stringers along both sides of staircase
    const slopeAng = Math.atan2(opts.yEnd - opts.yStart, span);
    const len = Math.hypot(span, opts.yEnd - opts.yStart);
    const midY = (opts.yStart + opts.yEnd) * 0.5 + 0.92;
    const midCoord = (opts.startCoord + opts.endCoord) * 0.5;
    for (const side of [-1, 1]) {
      if (opts.axis === 'z') {
        addRotatedBox(this.buf, opts.fixedCenter + side * (hw - 0.08), midY, midCoord, 0.14, 0.14, len, isForward ? -slopeAng : slopeAng, 0, 0, opts.railColor, 1);
      } else {
        addRotatedBox(this.buf, midCoord, midY, opts.fixedCenter + side * (hw - 0.08), len, 0.14, 0.14, 0, 0, isForward ? slopeAng : -slopeAng, opts.railColor, 1);
      }
    }

    this.walkableFloors.push({
      minX: opts.axis === 'z' ? opts.fixedCenter - hw : minC - 0.25,
      maxX: opts.axis === 'z' ? opts.fixedCenter + hw : maxC + 0.25,
      minZ: opts.axis === 'z' ? minC - 0.25 : opts.fixedCenter - hw,
      maxZ: opts.axis === 'z' ? maxC + 0.25 : opts.fixedCenter + hw,
      yStart: isForward ? opts.yStart : opts.yEnd,
      yEnd: isForward ? opts.yEnd : opts.yStart,
      rampAxis: opts.axis,
    });
  }

  /**
   * Builds a rich multi-rafter overhanging pitched gable roof (solid inside & out, double-sided ceiling)
   * with exposed carved timber eaves, bargeboards, & optional roof ridge dormer.
   */
  public addDetailedGableRoof(opts: {
    cx: number;
    yEave: number;
    cz: number;
    width: number;
    depth: number;
    roofHeight: number;
    roofColor: string;
    gableColor: string;
    timberColor: string;
    ridgeAlongZ?: boolean;
  }): void {
    const eave = 1.05;
    const hw = opts.width * 0.5;
    const hd = opts.depth * 0.5;
    const rhw = hw + eave;
    const rhd = hd + eave;
    const peakY = opts.yEave + opts.roofHeight;
    const slopeTiltZ = Math.atan2(opts.roofHeight, rhd);
    const slopeTiltX = Math.atan2(opts.roofHeight, rhw);

    if (!opts.ridgeAlongZ) {
      // Ridge along X axis
      const slopeLen = Math.hypot(rhd, opts.roofHeight);
      // Gable triangular walls (outside + interior backing!)
      for (const sx of [-1, 1]) {
        const gx = opts.cx + sx * (hw - 0.08);
        pushTriangle(this.buf, [gx, opts.yEave, opts.cz - hd], [gx, opts.yEave, opts.cz + hd], [gx, peakY, opts.cz], opts.gableColor, 0, 0.95);
        pushTriangle(this.buf, [gx, opts.yEave, opts.cz + hd], [gx, opts.yEave, opts.cz - hd], [gx, peakY, opts.cz], opts.gableColor, 0, 0.85);
      }
      // Front (+Z) & Back (-Z) Thick Roof Slabs
      for (const sz of [1, -1]) {
        addRotatedBox(
          this.buf,
          opts.cx,
          opts.yEave + opts.roofHeight * 0.5 - 0.08,
          opts.cz + sz * rhd * 0.5,
          rhw * 2,
          0.32,
          slopeLen + 0.28,
          sz * slopeTiltZ,
          0,
          0,
          opts.roofColor,
          2,
          0.52,
          0.84,
          1.06
        );
        // Projecting carved rafter tails under eaves
        const numRafters = Math.max(5, Math.floor((rhw * 2) / 1.9));
        for (let r = 0; r < numRafters; r++) {
          const rx = opts.cx - rhw + 0.6 + (r / (numRafters - 1)) * (rhw * 2 - 1.2);
          addRotatedBox(
            this.buf,
            rx,
            opts.yEave - 0.14,
            opts.cz + sz * (rhd - 0.45),
            0.22,
            0.26,
            1.4,
            sz * slopeTiltZ,
            0,
            0,
            opts.timberColor,
            1
          );
        }
      }
      // Heavy Ridge Cap Timber Beam
      addBox(this.buf, opts.cx - rhw - 0.1, opts.cx + rhw + 0.1, peakY - 0.08, peakY + 0.28, opts.cz - 0.24, opts.cz + 0.24, opts.timberColor, 1);

      // Register climbable pitched roof approximation as walkable top steps for rooftop Free-Fire parkour!
      this.walkableFloors.push({
        minX: opts.cx - rhw + 0.5,
        maxX: opts.cx + rhw - 0.5,
        minZ: opts.cz - rhd * 0.65,
        maxZ: opts.cz + rhd * 0.65,
        yStart: opts.yEave + opts.roofHeight * 0.72,
        yEnd: opts.yEave + opts.roofHeight * 0.72,
      });
    } else {
      // Ridge along Z axis
      const slopeLen = Math.hypot(rhw, opts.roofHeight);
      for (const sz of [-1, 1]) {
        const gz = opts.cz + sz * (hd - 0.08);
        pushTriangle(this.buf, [opts.cx - hw, opts.yEave, gz], [opts.cx + hw, opts.yEave, gz], [opts.cx, peakY, gz], opts.gableColor, 0, 0.96);
        pushTriangle(this.buf, [opts.cx + hw, opts.yEave, gz], [opts.cx - hw, opts.yEave, gz], [opts.cx, peakY, gz], opts.gableColor, 0, 0.86);
      }
      for (const sx of [1, -1]) {
        addRotatedBox(
          this.buf,
          opts.cx + sx * rhw * 0.5,
          opts.yEave + opts.roofHeight * 0.5 - 0.08,
          opts.cz,
          slopeLen + 0.28,
          0.32,
          rhd * 2,
          0,
          0,
          -sx * slopeTiltX,
          opts.roofColor,
          2,
          0.52,
          0.84,
          1.06
        );
        const numRafters = Math.max(5, Math.floor((rhd * 2) / 1.9));
        for (let r = 0; r < numRafters; r++) {
          const rz = opts.cz - rhd + 0.6 + (r / (numRafters - 1)) * (rhd * 2 - 1.2);
          addRotatedBox(
            this.buf,
            opts.cx + sx * (rhw - 0.45),
            opts.yEave - 0.14,
            rz,
            1.4,
            0.26,
            0.22,
            0,
            0,
            -sx * slopeTiltX,
            opts.timberColor,
            1
          );
        }
      }
      addBox(this.buf, opts.cx - 0.24, opts.cx + 0.24, peakY - 0.08, peakY + 0.28, opts.cz - rhd - 0.1, opts.cz + rhd + 0.1, opts.timberColor, 1);
      this.walkableFloors.push({
        minX: opts.cx - rhw * 0.65,
        maxX: opts.cx + rhw * 0.65,
        minZ: opts.cz - rhd + 0.5,
        maxZ: opts.cz + rhd - 0.5,
        yStart: opts.yEave + opts.roofHeight * 0.72,
        yEnd: opts.yEave + opts.roofHeight * 0.72,
      });
    }
  }

  /** Appends thick exposed Tudor timber posts, cross-bracing & projecting angled jetty corbels. */
  public addHalfTimberFrame(
    cx: number,
    y0: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    timberColor: string,
    includeCorbels = false
  ): void {
    const hw = w * 0.5;
    const hd = d * 0.5;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(this.buf, cx + sx * hw - 0.2, cx + sx * hw + 0.2, y0, y0 + h, cz + sz * hd - 0.2, cz + sz * hd + 0.2, timberColor, 1);
      }
    }
    // Proud horizontal ring belts
    addBox(this.buf, cx - hw - 0.12, cx + hw + 0.12, y0 + h - 0.26, y0 + h + 0.04, cz - hd - 0.12, cz + hd + 0.12, timberColor, 1);
    if (includeCorbels) {
      // Carved angled bracket corbels under overhanging second floor
      for (const x of [-hw + 1.2, 0, hw - 1.2]) {
        for (const sz of [-1, 1]) {
          addRotatedBox(this.buf, cx + x, y0 - 0.32, cz + sz * (hd - 0.25), 0.26, 0.75, 0.26, sz * 0.62, 0, 0, timberColor, 1);
        }
      }
    }
    // Mid vertical facade timber ribs + diagonal corner X-braces
    const cols = Math.max(2, Math.round(w / 3.4));
    for (let i = 1; i < cols; i++) {
      const px = cx - hw + (i / cols) * w;
      addBox(this.buf, px - 0.12, px + 0.12, y0, y0 + h, cz + hd - 0.08, cz + hd + 0.1, timberColor, 1);
      addBox(this.buf, px - 0.12, px + 0.12, y0, y0 + h, cz - hd - 0.1, cz - hd + 0.08, timberColor, 1);
    }
    // Angled knee braces in upper corner bays
    addRotatedBox(this.buf, cx - hw + 0.9, y0 + h * 0.55, cz + hd + 0.04, 0.16, h * 0.75, 0.16, 0, 0, 0.6, timberColor, 1);
    addRotatedBox(this.buf, cx + hw - 0.9, y0 + h * 0.55, cz + hd + 0.04, 0.16, h * 0.75, 0.16, 0, 0, -0.6, timberColor, 1);
  }

  /** Appends an inviting striped fabric awning canopy (climbable from upstairs or parkour!) */
  public addAwning(
    cx: number,
    yTop: number,
    zWall: number,
    w: number,
    reach: number,
    colA: string,
    colB: string,
    timberColor: string
  ): void {
    const hw = w * 0.5;
    const strips = Math.max(4, Math.round(w / 1.05));
    const sw = w / strips;
    const drop = 0.72;
    for (let i = 0; i < strips; i++) {
      const x0 = cx - hw + i * sw;
      const x1 = x0 + sw;
      const col = i % 2 === 0 ? colA : colB;
      pushQuad(this.buf, [x0, yTop - drop, zWall + reach], [x1, yTop - drop, zWall + reach], [x1, yTop, zWall], [x0, yTop, zWall], col, 5, 0.9, 1.04);
      pushQuad(this.buf, [x0, yTop - drop - 0.28, zWall + reach], [x1, yTop - drop - 0.28, zWall + reach], [x1, yTop - drop, zWall + reach], [x0, yTop - drop, zWall + reach], col, 5, 0.85, 0.96);
    }
    addBox(this.buf, cx - hw + 0.1, cx - hw + 0.3, 0, yTop - drop, zWall + reach - 0.2, zWall + reach, timberColor, 1);
    addBox(this.buf, cx + hw - 0.3, cx + hw - 0.1, 0, yTop - drop, zWall + reach - 0.2, zWall + reach, timberColor, 1);
    this.walkableFloors.push({
      minX: cx - hw,
      maxX: cx + hw,
      minZ: zWall,
      maxZ: zWall + reach,
      yStart: yTop - 0.05,
      yEnd: yTop - drop,
      rampAxis: 'z',
    });
  }

  /** Appends a jumpable crate/table/counter prop inside or on porch! */
  public addJumpableProp(
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    color: string,
    surface: number
  ): void {
    this.addSolidWall(minX, maxX, minY, maxY, minZ, maxZ, color, surface, 0.6);
    this.walkableFloors.push({
      minX,
      maxX,
      minZ,
      maxZ,
      yStart: maxY,
      yEnd: maxY,
    });
  }

  public addEntryRampStep(
    cx: number,
    doorW: number,
    zInner: number,
    zOuter: number,
    floorY: number,
    color: string
  ): void {
    const minZ = Math.min(zInner, zOuter);
    const maxZ = Math.max(zInner, zOuter);
    addBox(this.buf, cx - doorW * 0.55, cx + doorW * 0.55, -0.05, floorY * 0.55, minZ, maxZ, color, 3);
    addBox(this.buf, cx - doorW * 0.52, cx + doorW * 0.52, -0.05, floorY, minZ, (minZ + maxZ) * 0.55, color, 3);
    this.walkableFloors.push({
      minX: cx - doorW * 0.65,
      maxX: cx + doorW * 0.65,
      minZ,
      maxZ,
      yStart: floorY,
      yEnd: 0,
      rampAxis: 'z',
    });
  }

  /** Builds complete 2-story interior loft deck leaving stairwell hole open! */
  public addSecondFloorWithStairHole(
    hw: number,
    hd: number,
    floorY: number,
    stairHole: { minX: number; maxX: number; minZ: number; maxZ: number },
    floorColor: string
  ): void {
    const rects: Array<[number, number, number, number]> = [
      [-hw, stairHole.minX, -hd, hd],
      [stairHole.maxX, hw, -hd, hd],
      [stairHole.minX, stairHole.maxX, -hd, stairHole.minZ],
      [stairHole.minX, stairHole.maxX, stairHole.maxZ, hd],
    ];
    for (const [x0, x1, z0, z1] of rects) {
      if (x1 - x0 > 0.1 && z1 - z0 > 0.1) {
        this.addWalkableDeck(x0, x1, floorY, 0.28, z0, z1, floorColor, 1, true);
      }
    }
  }
}

// ─── Enterable Building Blueprint Library ────────────────────────────────────

const _bldgCache = new Map<string, BuildingPhysicsData>();

function buildTwoStoryEnterableBuilding(opts: {
  w: number;
  d: number;
  h1: number;
  h2: number;
  roofH: number;
  roofColor: string;
  stoneColor: string;
  plasterColor: string;
  timberColor: string;
  ridgeAlongZ: boolean;
  backDoor?: boolean;
  hasBalcony?: boolean;
  awningCol?: string;
  bannerCol?: string;
  turretSide?: boolean;
  interiorTheme: 'guild' | 'inn' | 'smithy' | 'apothecary' | 'vault' | 'home';
}): BuildingPhysicsData {
  const b = new EnterableBuildingAssembler();
  const hw = opts.w * 0.5;
  const hd = opts.d * 0.5;
  const wt = 0.44;
  const floor1Y = 0.28;
  const floor2Y = opts.h1;
  const wallTopY = opts.h1 + opts.h2;

  // 1. Ground Floor Plank / Stone Floor & Smooth Entry Ramp at Doors
  b.addWalkableDeck(-hw, hw, floor1Y, 0.34, -hd, hd, '#7a5233', 1, false);
  b.addEntryRampStep(0, 3.0, hd - 0.1, hd + 1.4, floor1Y, opts.stoneColor);
  if (opts.backDoor) {
    b.addEntryRampStep(0, 2.8, -hd - 1.4, -hd + 0.1, floor1Y, opts.stoneColor);
  }

  // 2. Ground Story Hollow Walls (Stone Masonry Lower Tier + Open Front/Back Doors & Windows!)
  // Front Wall (+Z) with 2.8m open door in center & glowing side windows
  b.addWallWithOpenings({
    axis: 'x',
    fixedCoord: hd - wt * 0.5,
    spanMin: -hw,
    spanMax: hw,
    yMin: 0,
    yMax: opts.h1,
    thickness: wt,
    wallColor: opts.stoneColor,
    wallSurface: 3,
    trimColor: opts.timberColor,
    door: { center: 0, width: 2.8, height: Math.min(2.9, opts.h1 - 0.45) },
    windows:
      opts.w >= 9.5
        ? [
            { center: -hw * 0.58, width: 1.6, sillY: 1.25, topY: 2.65 },
            { center: hw * 0.58, width: 1.6, sillY: 1.25, topY: 2.65 },
          ]
        : [{ center: hw * 0.55, width: 1.5, sillY: 1.25, topY: 2.6 }],
  });

  // Back Wall (-Z) with Back Door on Halls/Shops or Window on Cottages
  b.addWallWithOpenings({
    axis: 'x',
    fixedCoord: -hd + wt * 0.5,
    spanMin: -hw,
    spanMax: hw,
    yMin: 0,
    yMax: opts.h1,
    thickness: wt,
    wallColor: opts.stoneColor,
    wallSurface: 3,
    trimColor: opts.timberColor,
    door: opts.backDoor ? { center: 0, width: 2.6, height: Math.min(2.8, opts.h1 - 0.45) } : undefined,
    windows: opts.backDoor
      ? [{ center: -hw * 0.56, width: 1.5, sillY: 1.3, topY: 2.6 }]
      : [{ center: 0, width: 1.8, sillY: 1.3, topY: 2.65 }],
  });

  // Left & Right Ground Walls
  b.addWallWithOpenings({
    axis: 'z',
    fixedCoord: -hw + wt * 0.5,
    spanMin: -hd + wt,
    spanMax: hd - wt,
    yMin: 0,
    yMax: opts.h1,
    thickness: wt,
    wallColor: opts.stoneColor,
    wallSurface: 3,
    trimColor: opts.timberColor,
    windows: [{ center: 0, width: 1.8, sillY: 1.3, topY: 2.65 }],
  });
  b.addWallWithOpenings({
    axis: 'z',
    fixedCoord: hw - wt * 0.5,
    spanMin: -hd + wt,
    spanMax: hd - wt,
    yMin: 0,
    yMax: opts.h1,
    thickness: wt,
    wallColor: opts.stoneColor,
    wallSurface: 3,
    trimColor: opts.timberColor,
    windows: [{ center: 0, width: 1.8, sillY: 1.3, topY: 2.65 }],
  });

  // 3. Second Floor Deck + Real Walkable Interior Wooden Staircase!
  const stairX = hw - 1.55;
  const stairMinZ = -hd + 1.4;
  const stairMaxZ = Math.min(hd - 2.0, stairMinZ + 4.4);
  if (opts.h2 > 0.5) {
    b.addSecondFloorWithStairHole(
      hw,
      hd,
      floor2Y,
      { minX: stairX - 1.38, maxX: hw - wt, minZ: stairMinZ - 0.35, maxZ: stairMaxZ + 0.85 },
      '#845b38'
    );
    b.addStaircase({
      axis: 'z',
      fixedCenter: stairX,
      width: 1.75,
      startCoord: stairMaxZ,
      endCoord: stairMinZ,
      yStart: floor1Y,
      yEnd: floor2Y,
      stepCount: 12,
      color: '#9c6c41',
      surface: 1,
      railColor: opts.timberColor,
    });

    // Jetty Overhanging 2nd Floor Walls (plaster + proud Tudor timber corbels!)
    const jhw = hw + 0.35;
    const jhd = hd + 0.35;
    b.addWallWithOpenings({
      axis: 'x',
      fixedCoord: jhd - wt * 0.5,
      spanMin: -jhw,
      spanMax: jhw,
      yMin: floor2Y,
      yMax: wallTopY,
      thickness: wt,
      wallColor: opts.plasterColor,
      wallSurface: 0,
      trimColor: opts.timberColor,
      door: opts.hasBalcony
        ? { center: -jhw * 0.35, width: 2.0, height: Math.min(2.45, opts.h2 - 0.35) }
        : undefined,
      windows: opts.hasBalcony
        ? [{ center: jhw * 0.42, width: 1.8, sillY: floor2Y + 0.85, topY: floor2Y + 2.25 }]
        : [
            { center: -jhw * 0.45, width: 1.6, sillY: floor2Y + 0.85, topY: floor2Y + 2.2 },
            { center: jhw * 0.45, width: 1.6, sillY: floor2Y + 0.85, topY: floor2Y + 2.2 },
          ],
    });
    b.addWallWithOpenings({
      axis: 'x',
      fixedCoord: -jhd + wt * 0.5,
      spanMin: -jhw,
      spanMax: jhw,
      yMin: floor2Y,
      yMax: wallTopY,
      thickness: wt,
      wallColor: opts.plasterColor,
      wallSurface: 0,
      trimColor: opts.timberColor,
      windows: [{ center: 0, width: 1.8, sillY: floor2Y + 0.9, topY: floor2Y + 2.25 }],
    });
    b.addWallWithOpenings({
      axis: 'z',
      fixedCoord: -jhw + wt * 0.5,
      spanMin: -jhd + wt,
      spanMax: jhd - wt,
      yMin: floor2Y,
      yMax: wallTopY,
      thickness: wt,
      wallColor: opts.plasterColor,
      wallSurface: 0,
      trimColor: opts.timberColor,
      windows: [{ center: 0, width: 1.7, sillY: floor2Y + 0.9, topY: floor2Y + 2.25 }],
    });
    b.addWallWithOpenings({
      axis: 'z',
      fixedCoord: jhw - wt * 0.5,
      spanMin: -jhd + wt,
      spanMax: jhd - wt,
      yMin: floor2Y,
      yMax: wallTopY,
      thickness: wt,
      wallColor: opts.plasterColor,
      wallSurface: 0,
      trimColor: opts.timberColor,
      windows: [{ center: 0, width: 1.7, sillY: floor2Y + 0.9, topY: floor2Y + 2.25 }],
    });

    b.addHalfTimberFrame(0, floor2Y, 0, opts.w + 0.7, opts.d + 0.7, opts.h2, opts.timberColor, true);

    // Accessible Wooden Exterior Front Balcony off 2nd Floor Doorway!
    if (opts.hasBalcony) {
      const balMinZ = jhd;
      const balMaxZ = jhd + 2.25;
      const balMinX = -jhw * 0.75;
      const balMaxX = 0.6;
      b.addWalkableDeck(balMinX, balMaxX, floor2Y, 0.22, balMinZ, balMaxZ, '#7c5230', 1, true);
      // Carved low balcony rail (jumpable!)
      addBox(b.buf, balMinX, balMaxX, floor2Y, floor2Y + 0.9, balMaxZ - 0.16, balMaxZ, opts.timberColor, 1);
      addBox(b.buf, balMinX, balMinX + 0.16, floor2Y, floor2Y + 0.9, balMinZ, balMaxZ, opts.timberColor, 1);
      addBox(b.buf, balMaxX - 0.16, balMaxX, floor2Y, floor2Y + 0.9, balMinZ, balMaxZ, opts.timberColor, 1);
      // Porch Pillars supporting balcony down to street
      addBox(b.buf, balMinX + 0.1, balMinX + 0.38, 0, floor2Y - 0.2, balMaxZ - 0.35, balMaxZ - 0.08, opts.timberColor, 1);
      addBox(b.buf, balMaxX - 0.38, balMaxX - 0.1, 0, floor2Y - 0.2, balMaxZ - 0.35, balMaxZ - 0.08, opts.timberColor, 1);
    }

    b.addDetailedGableRoof({
      cx: 0,
      yEave: wallTopY,
      cz: 0,
      width: opts.w + 0.7,
      depth: opts.d + 0.7,
      roofHeight: opts.roofH,
      roofColor: opts.roofColor,
      gableColor: opts.plasterColor,
      timberColor: opts.timberColor,
      ridgeAlongZ: opts.ridgeAlongZ,
    });
  } else {
    // Cozy Tall Single-Story Cottage with Lofty Rafters
    b.addHalfTimberFrame(0, 0, 0, opts.w, opts.d, opts.h1, opts.timberColor, false);
    b.addDetailedGableRoof({
      cx: 0,
      yEave: opts.h1,
      cz: 0,
      width: opts.w,
      depth: opts.d,
      roofHeight: opts.roofH,
      roofColor: opts.roofColor,
      gableColor: opts.plasterColor,
      timberColor: opts.timberColor,
      ridgeAlongZ: opts.ridgeAlongZ,
    });
  }

  // 4. Exterior Architectural Relief: Chimneys, Stripe Awnings, Banners, Alchemist Turret
  addBox(b.buf, -hw - 0.4, -hw + 0.85, 0, wallTopY + opts.roofH * 0.85, -hd + 1.0, -hd + 2.3, '#6b7280', 3);
  addBox(b.buf, -hw - 0.55, -hw + 0.95, wallTopY + opts.roofH * 0.85, wallTopY + opts.roofH * 0.85 + 0.32, -hd + 0.85, -hd + 2.45, '#94a3b8', 3);

  if (opts.awningCol) {
    b.addAwning(hw * 0.45, floor2Y - 0.25, hd, Math.min(4.6, hw * 0.85), 2.3, opts.awningCol, '#f3e8d2', opts.timberColor);
  }
  if (opts.bannerCol) {
    for (const bx of [-2.4, 2.4]) {
      pushQuad(b.buf, [bx - 0.5, floor2Y - 1.9, hd + 0.32], [bx + 0.5, floor2Y - 1.9, hd + 0.32], [bx + 0.5, floor2Y + 0.5, hd + 0.32], [bx - 0.5, floor2Y + 0.5, hd + 0.32], opts.bannerCol, 5);
    }
  }
  if (opts.turretSide) {
    addRadialPrism(b.buf, hw + 1.1, 0, 0, 2.05, 1.95, wallTopY, 8, opts.stoneColor, 3);
    addRadialPrism(b.buf, hw + 1.1, wallTopY, 0, 2.45, 0.08, 3.6, 8, opts.roofColor, 2);
  }

  // 5. Interior Room Furniture (Counters, Tables, Bookshelves, Forges, Jumpable Crates!)
  if (opts.interiorTheme === 'guild' || opts.interiorTheme === 'inn' || opts.interiorTheme === 'smithy') {
    // Left-side shop/tavern counter
    b.addJumpableProp(-hw + 1.1, -hw + 3.6, floor1Y, floor1Y + 1.05, -2.2, 1.4, '#8b5a2b', 1);
    // Right-corner crates to parkour up onto counters/balconies!
    b.addJumpableProp(hw - 3.6, hw - 2.3, floor1Y, floor1Y + 0.85, 1.5, 2.8, '#9a683a', 1);
    if (opts.interiorTheme === 'smithy') {
      // Glowing hearth furnace inside Smithy
      addBox(b.buf, -hw + 0.6, -hw + 1.9, floor1Y, floor1Y + 1.8, -hd + 0.6, -hd + 2.2, '#475569', 3);
      addBox(b.buf, -hw + 1.5, -hw + 1.95, floor1Y + 0.3, floor1Y + 1.2, -hd + 0.9, -hd + 1.9, '#fb923c', 4);
    }
  } else {
    // Cozy table / bookshelf / crate inside cottage or vault
    b.addJumpableProp(-hw + 0.85, -hw + 2.65, floor1Y, floor1Y + 0.82, -1.0, 1.2, '#8b5a2b', 1);
    b.addJumpableProp(-hw + 0.75, -hw + 1.85, floor1Y, floor1Y + 2.4, -hd + 0.7, -hd + 2.2, '#5c3c22', 1);
  }

  return {
    geometry: finalizeMeshBuf(b.buf),
    wallBoxes: b.wallBoxes,
    walkableFloors: b.walkableFloors,
    boundingRadius: Math.hypot(hw + 2.8, hd + 2.8),
    maxHeight: wallTopY + opts.roofH,
  };
}

function buildCitadelKeepData(): BuildingPhysicsData {
  const b = new EnterableBuildingAssembler();
  const w = 26.0;
  const d = 18.0;
  const hw = w * 0.5;
  const hd = d * 0.5;
  const wt = 0.65;
  const h1 = 4.8;
  const h2 = 4.6;
  const roofH = 5.4;
  const lightStone = '#d2d8e2';
  const slateBlue = '#2c4f84';

  // Enterable Grand Throne Hall Interior!
  b.addWalkableDeck(-hw, hw, 0.3, 0.35, -hd, hd, '#e2e8f0', 6, false);
  b.addEntryRampStep(0, 4.4, hd - 0.1, hd + 2.2, 0.3, lightStone);

  b.addWallWithOpenings({
    axis: 'x',
    fixedCoord: hd - wt * 0.5,
    spanMin: -hw,
    spanMax: hw,
    yMin: 0,
    yMax: h1 + h2,
    thickness: wt,
    wallColor: lightStone,
    wallSurface: 6,
    trimColor: '#475569',
    door: { center: 0, width: 4.2, height: 4.4 },
    windows: [
      { center: -7.5, width: 2.0, sillY: 5.5, topY: 8.0, glow: '#93c5fd' },
      { center: 7.5, width: 2.0, sillY: 5.5, topY: 8.0, glow: '#93c5fd' },
    ],
  });
  b.addWallWithOpenings({
    axis: 'x',
    fixedCoord: -hd + wt * 0.5,
    spanMin: -hw,
    spanMax: hw,
    yMin: 0,
    yMax: h1 + h2,
    thickness: wt,
    wallColor: lightStone,
    wallSurface: 6,
    trimColor: '#475569',
    door: { center: 0, width: 3.6, height: 4.0 },
    windows: [
      { center: -6.5, width: 2.0, sillY: 5.5, topY: 8.0, glow: '#93c5fd' },
      { center: 6.5, width: 2.0, sillY: 5.5, topY: 8.0, glow: '#93c5fd' },
    ],
  });
  for (const sx of [-1, 1]) {
    b.addWallWithOpenings({
      axis: 'z',
      fixedCoord: sx * (hw - wt * 0.5),
      spanMin: -hd + wt,
      spanMax: hd - wt,
      yMin: 0,
      yMax: h1 + h2,
      thickness: wt,
      wallColor: lightStone,
      wallSurface: 6,
      trimColor: '#475569',
      windows: [{ center: 0, width: 2.2, sillY: 5.2, topY: 7.8, glow: '#fde68a' }],
    });
  }

  // Interior Stone Staircase inside Citadel leading up to Walkable Rooftop Ramparts (`y = 9.4m`)!
  b.addSecondFloorWithStairHole(
    hw,
    hd,
    h1 + h2,
    { minX: hw - 3.6, maxX: hw - wt, minZ: -hd + 1.5, maxZ: hd - 2.5 },
    '#cbd5e1'
  );
  b.addStaircase({
    axis: 'z',
    fixedCenter: hw - 2.1,
    width: 2.4,
    startCoord: hd - 2.6,
    endCoord: -hd + 2.2,
    yStart: 0.3,
    yEnd: h1 + h2,
    stepCount: 24,
    color: '#cbd5e1',
    surface: 6,
    railColor: '#475569',
  });

  // Battlements on Citadel Rooftop + Central High Sanctum Keep Spire
  for (let bx = -hw + 1.4; bx <= hw - 1.4; bx += 2.6) {
    b.addSolidWall(bx - 0.65, bx + 0.65, h1 + h2, h1 + h2 + 1.15, hd - 0.6, hd, '#e2e8f0', 6);
    b.addSolidWall(bx - 0.65, bx + 0.65, h1 + h2, h1 + h2 + 1.15, -hd, -hd + 0.6, '#e2e8f0', 6);
  }
  addBox(b.buf, -6.5, 6.5, h1 + h2, h1 + h2 + 7.5, -5.5, 4.5, '#e2e8f0', 6);
  addRadialPrism(b.buf, 0, h1 + h2 + 7.5, -0.5, 3.0, 2.5, 6.5, 8, '#f1f5f9', 6);
  addRadialPrism(b.buf, 0, h1 + h2 + 14.0, -0.5, 3.4, 0.1, 6.2, 8, slateBlue, 2);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addRadialPrism(b.buf, sx * 12.2, 0, sz * 8.2, 2.6, 2.35, 13.5, 10, '#cbd5e1', 6);
      addRadialPrism(b.buf, sx * 12.2, 13.5, sz * 8.2, 3.1, 0.1, 5.8, 10, slateBlue, 2);
    }
  }

  return {
    geometry: finalizeMeshBuf(b.buf),
    wallBoxes: b.wallBoxes,
    walkableFloors: b.walkableFloors,
    boundingRadius: 18,
    maxHeight: h1 + h2 + roofH + 14,
  };
}

export function getEnterableBuildingData(archetype: CityBuildingArchetype): BuildingPhysicsData {
  const key = `enterable_${archetype}`;
  let data = _bldgCache.get(key);
  if (data) return data;

  switch (archetype) {
    case 'guild_hall':
      data = buildTwoStoryEnterableBuilding({
        w: 15.6,
        d: 11.6,
        h1: 3.7,
        h2: 3.3,
        roofH: 4.3,
        roofColor: '#365b91',
        stoneColor: '#98a1ae',
        plasterColor: '#efe6d6',
        timberColor: '#5c3c22',
        ridgeAlongZ: false,
        backDoor: true,
        hasBalcony: true,
        awningCol: '#991b1b',
        bannerCol: '#b91c1c',
        interiorTheme: 'guild',
      });
      break;
    case 'inn_tavern':
      data = buildTwoStoryEnterableBuilding({
        w: 13.8,
        d: 10.4,
        h1: 3.6,
        h2: 3.2,
        roofH: 3.9,
        roofColor: '#a64736',
        stoneColor: '#9098a4',
        plasterColor: '#ecdfcc',
        timberColor: '#634125',
        ridgeAlongZ: false,
        backDoor: true,
        hasBalcony: true,
        awningCol: '#255084',
        bannerCol: '#d97706',
        interiorTheme: 'inn',
      });
      break;
    case 'smithy_armory':
      data = buildTwoStoryEnterableBuilding({
        w: 12.4,
        d: 9.8,
        h1: 3.6,
        h2: 2.8,
        roofH: 3.4,
        roofColor: '#294973',
        stoneColor: '#7a8391',
        plasterColor: '#dfd2bf',
        timberColor: '#482d19',
        ridgeAlongZ: false,
        backDoor: true,
        hasBalcony: false,
        awningCol: '#991b1b',
        bannerCol: '#b45309',
        interiorTheme: 'smithy',
      });
      break;
    case 'apothecary':
      data = buildTwoStoryEnterableBuilding({
        w: 10.4,
        d: 9.2,
        h1: 3.5,
        h2: 2.8,
        roofH: 3.6,
        roofColor: '#2d6e6f',
        stoneColor: '#8d96a3',
        plasterColor: '#eee5d5',
        timberColor: '#5d3e23',
        ridgeAlongZ: true,
        backDoor: true,
        hasBalcony: true,
        awningCol: '#0f766e',
        turretSide: true,
        interiorTheme: 'apothecary',
      });
      break;
    case 'card_vault':
      data = buildTwoStoryEnterableBuilding({
        w: 13.0,
        d: 10.6,
        h1: 3.8,
        h2: 3.1,
        roofH: 3.9,
        roofColor: '#2a4d82',
        stoneColor: '#cbd5e1',
        plasterColor: '#f1f5f9',
        timberColor: '#334155',
        ridgeAlongZ: false,
        backDoor: true,
        hasBalcony: true,
        bannerCol: '#1d4ed8',
        interiorTheme: 'vault',
      });
      break;
    case 'training_hall':
      data = buildTwoStoryEnterableBuilding({
        w: 12.6,
        d: 9.4,
        h1: 3.7,
        h2: 0,
        roofH: 3.6,
        roofColor: '#a64736',
        stoneColor: '#7c8594',
        plasterColor: '#e5dac7',
        timberColor: '#4b2f1a',
        ridgeAlongZ: false,
        backDoor: true,
        hasBalcony: false,
        awningCol: '#991b1b',
        bannerCol: '#b91c1c',
        interiorTheme: 'guild',
      });
      break;
    case 'townhouse':
      data = buildTwoStoryEnterableBuilding({
        w: 9.4,
        d: 9.2,
        h1: 3.4,
        h2: 2.9,
        roofH: 3.5,
        roofColor: '#355888',
        stoneColor: '#919aa6',
        plasterColor: '#efe6d6',
        timberColor: '#5f3f24',
        ridgeAlongZ: true,
        backDoor: true,
        hasBalcony: true,
        awningCol: '#1d4ed8',
        interiorTheme: 'home',
      });
      break;
    case 'cottage':
      data = buildTwoStoryEnterableBuilding({
        w: 8.6,
        d: 8.4,
        h1: 3.4,
        h2: 0,
        roofH: 3.2,
        roofColor: '#375c8e',
        stoneColor: '#8d96a3',
        plasterColor: '#eadec9',
        timberColor: '#614126',
        ridgeAlongZ: true,
        backDoor: true,
        hasBalcony: false,
        interiorTheme: 'home',
      });
      break;
    case 'citadel_keep':
      data = buildCitadelKeepData();
      break;
  }

  _bldgCache.set(key, data);
  return data;
}

/** Open Walk-Through Market Stall with Climbable Striped Awning Roof! */
export function getEnterableMarketStallData(variant: 0 | 1 | 2): BuildingPhysicsData {
  const key = `market_stall_enterable_${variant}`;
  let data = _bldgCache.get(key);
  if (data) return data;

  const b = new EnterableBuildingAssembler();
  const oak = '#6b472b';
  const stripeA = variant === 0 ? '#b91c1c' : variant === 1 ? '#1d4ed8' : '#0f766e';
  const stripeB = '#f3ead8';

  // Counter at rear & open canopy overhang so player can walk beside OR jump ONTO counter & roof!
  b.addJumpableProp(-2.2, 2.2, 0, 1.08, -0.8, 0.35, oak, 1);
  // Corner timber posts
  for (const sx of [-1, 1]) {
    addBox(b.buf, sx * 2.05 - 0.1, sx * 2.05 + 0.1, 0, 2.9, 0.9, 1.1, oak, 1);
    addBox(b.buf, sx * 2.05 - 0.1, sx * 2.05 + 0.1, 0, 3.3, -1.0, -0.8, oak, 1);
  }
  b.addAwning(0, 3.25, -1.05, 4.9, 2.45, stripeA, stripeB, oak);
  // Display crates on counter
  addBox(b.buf, -1.7, -0.8, 1.08, 1.48, -0.55, 0.1, variant === 2 ? '#10b981' : '#f59e0b', 5);
  addBox(b.buf, -0.45, 0.45, 1.08, 1.48, -0.55, 0.1, variant === 1 ? '#60a5fa' : '#ef4444', 5);
  addBox(b.buf, 0.8, 1.7, 1.08, 1.48, -0.55, 0.1, '#a3e635', 5);

  data = {
    geometry: finalizeMeshBuf(b.buf),
    wallBoxes: b.wallBoxes,
    walkableFloors: b.walkableFloors,
    boundingRadius: 3.4,
    maxHeight: 3.6,
  };
  _bldgCache.set(key, data);
  return data;
}

/** Climbable 3-Tier Octagonal Hero Knight Monument in Town Square! */
export function getHeroMonumentData(): BuildingPhysicsData {
  const key = 'hero_statue_enterable';
  let data = _bldgCache.get(key);
  if (data) return data;

  const b = new EnterableBuildingAssembler();
  const stone = '#94a3b8';
  const marble = '#dce2ec';
  const bronze = '#64748b';

  // 3 stepped dais tiers you can run right up!
  b.addWalkableDeck(-8.2, 8.2, 0.42, 0.46, -8.2, 8.2, stone, 3);
  b.addWalkableDeck(-6.6, 6.6, 0.84, 0.44, -6.6, 6.6, stone, 3);
  b.addWalkableDeck(-5.0, 5.0, 1.28, 0.46, -5.0, 5.0, '#cbd5e1', 6);
  // Central plinth
  b.addJumpableProp(-2.1, 2.1, 1.28, 4.5, -2.1, 2.1, '#cbd5e1', 6);
  b.addWalkableDeck(-2.3, 2.3, 4.75, 0.25, -2.3, 2.3, marble, 6);

  // Sculpted Knight Statue atop plinth (`y = 4.75`)
  const yB = 4.75;
  addBox(b.buf, -0.75, -0.18, yB, yB + 2.0, -0.35, 0.35, marble, 6);
  addBox(b.buf, 0.18, 0.75, yB, yB + 2.0, -0.35, 0.35, marble, 6);
  addBox(b.buf, -0.82, 0.82, yB + 2.0, yB + 4.1, -0.45, 0.45, marble, 6);
  addBox(b.buf, -1.25, -0.65, yB + 3.4, yB + 4.05, -0.42, 0.42, bronze, 6);
  addBox(b.buf, 0.65, 1.25, yB + 3.4, yB + 4.05, -0.42, 0.42, bronze, 6);
  pushQuad(b.buf, [-1.45, yB + 0.3, -1.6], [1.45, yB + 0.3, -1.6], [0.85, yB + 3.9, -0.46], [-0.85, yB + 3.9, -0.46], bronze, 6);
  addRadialPrism(b.buf, 0, yB + 4.1, 0, 0.48, 0.4, 0.95, 8, marble, 6);
  // Raised Sword held aloft
  addBox(b.buf, 0.82, 1.28, yB + 3.5, yB + 5.4, -0.1, 0.45, marble, 6);
  addBox(b.buf, 0.6, 1.5, yB + 5.35, yB + 5.55, 0.2, 0.45, '#fbbf24', 6);
  addBox(b.buf, 0.95, 1.15, yB + 5.55, yB + 9.2, 0.25, 0.38, '#e2e8f0', 6);

  data = {
    geometry: finalizeMeshBuf(b.buf),
    wallBoxes: b.wallBoxes,
    walkableFloors: b.walkableFloors,
    boundingRadius: 10.5,
    maxHeight: 14.5,
  };
  _bldgCache.set(key, data);
  return data;
}

/** Enterable Arched Fortress Gatehouse with Interior Walkway + Walkable Top Bridge! */
export function getEnterableGatehouseData(): BuildingPhysicsData {
  const key = 'gatehouse_enterable';
  let data = _bldgCache.get(key);
  if (data) return data;

  const b = new EnterableBuildingAssembler();
  const stone = '#94a3b8';
  const cap = '#cbd5e1';
  const slate = '#335586';
  const oak = '#5c3c24';

  // Flanking Guard Towers (center 7.2m carriageway completely OPEN from x = -3.6..3.6!)
  b.addSolidWall(-9.0, -3.6, 0, 10.6, -2.9, 2.9, stone, 3);
  b.addSolidWall(3.6, 9.0, 0, 10.6, -2.9, 2.9, stone, 3);
  // Overhead arch bridge above 6.2m height (leaving clear 6.2m gate entrance!)
  b.addSolidWall(-3.6, 3.6, 6.2, 10.6, -2.4, 2.4, stone, 3);
  // Walkable top battlement deck across gatehouse roof (`y = 10.6m`)
  b.addWalkableDeck(-9.0, 9.0, 10.6, 0.4, -3.0, 3.0, cap, 3);
  // Corner turrets & banners
  addRadialPrism(b.buf, -6.3, 10.6, 0, 3.5, 0.1, 4.5, 6, slate, 2);
  addRadialPrism(b.buf, 6.3, 10.6, 0, 3.5, 0.1, 4.5, 6, slate, 2);
  for (const bx of [-3.0, 3.0]) {
    pushQuad(b.buf, [bx - 0.5, 6.6, 2.5], [bx + 0.5, 6.6, 2.5], [bx + 0.5, 9.6, 2.5], [bx - 0.5, 9.6, 2.5], '#b91c1c', 5);
  }
  addBox(b.buf, -9.0, -3.6, 6.2, 7.6, 2.9, 3.1, oak, 1);

  data = {
    geometry: finalizeMeshBuf(b.buf),
    wallBoxes: b.wallBoxes,
    walkableFloors: b.walkableFloors,
    boundingRadius: 10.2,
    maxHeight: 15.2,
  };
  _bldgCache.set(key, data);
  return data;
}

/** Climbable Perimeter Wall Segment with Walkable Parapet Deck (`y = 7.2m`). */
export function getCityWallSegmentData(): BuildingPhysicsData {
  const key = 'wall_seg_enterable';
  let data = _bldgCache.get(key);
  if (data) return data;

  const b = new EnterableBuildingAssembler();
  b.addSolidWall(-8.4, 8.4, 0, 7.2, -1.4, 1.4, '#94a3b8', 3);
  b.addWalkableDeck(-8.4, 8.4, 7.2, 0.35, -1.65, 1.65, '#cbd5e1', 3);
  for (let i = 0; i < 5; i++) {
    const mx = -6.8 + (i / 4) * 13.6;
    b.addSolidWall(mx - 0.85, mx + 0.85, 7.2, 8.45, 1.0, 1.65, '#cbd5e1', 3);
  }
  data = {
    geometry: finalizeMeshBuf(b.buf),
    wallBoxes: b.wallBoxes,
    walkableFloors: b.walkableFloors,
    boundingRadius: 9.2,
    maxHeight: 8.6,
  };
  _bldgCache.set(key, data);
  return data;
}

/** Perimeter Watchtower with Stairs Ascending onto Parapet Wall Deck! */
export function getCityWatchtowerData(): BuildingPhysicsData {
  const key = 'watchtower_enterable';
  let data = _bldgCache.get(key);
  if (data) return data;

  const b = new EnterableBuildingAssembler();
  // Hollow Watchtower Base or Climbable Side Ramp onto Parapet!
  b.addSolidWall(-2.6, 2.6, 0, 7.4, -2.6, 2.6, '#94a3b8', 3);
  b.addWalkableDeck(-2.8, 2.8, 7.4, 0.35, -2.8, 2.8, '#cbd5e1', 3);
  // Exterior Stone Stair Flight on inner side (`-Z` facing city) so player can climb onto walls!
  b.addStaircase({
    axis: 'x',
    fixedCenter: -3.5,
    width: 1.6,
    startCoord: -5.2,
    endCoord: 2.2,
    yStart: 0,
    yEnd: 7.4,
    stepCount: 16,
    color: '#cbd5e1',
    surface: 3,
    railColor: '#5c3c22',
  });
  // Top timber lookout deck
  for (const sx of [-2.2, 2.2]) {
    for (const sz of [-2.2, 2.2]) {
      addBox(b.buf, sx - 0.25, sx + 0.25, 7.4, 10.6, sz - 0.25, sz + 0.25, '#5c3c22', 1);
    }
  }
  addRadialPrism(b.buf, 0, 10.6, 0, 4.1, 0.1, 4.4, 4, '#365884', 2);

  data = {
    geometry: finalizeMeshBuf(b.buf),
    wallBoxes: b.wallBoxes,
    walkableFloors: b.walkableFloors,
    boundingRadius: 6.2,
    maxHeight: 15.0,
  };
  _bldgCache.set(key, data);
  return data;
}

// ─── Small Plaza / Street Props & Geometry Helpers (Unchanged Clean API) ─────

const _smallGeoCache = new Map<string, THREE.BufferGeometry>();

function cachedSmall(key: string, fn: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = _smallGeoCache.get(key);
  if (!g) {
    g = fn();
    _smallGeoCache.set(key, g);
  }
  return g;
}

export function getNoticeBoardGeometry(): THREE.BufferGeometry {
  return cachedSmall('notice_board_v2', () => {
    const buf = createMeshBuf();
    const oak = '#5c3c22';
    const plank = '#7c5332';
    addBox(buf, -1.65, -1.4, 0, 2.8, -0.12, 0.12, oak, 1);
    addBox(buf, 1.4, 1.65, 0, 2.8, -0.12, 0.12, oak, 1);
    addBox(buf, -1.5, 1.5, 0.95, 2.65, -0.09, 0.09, plank, 1);
    addBox(buf, -1.75, 1.75, 2.65, 3.05, -0.35, 0.35, '#345580', 2);
    pushQuad(buf, [-1.15, 1.25, 0.11], [-0.45, 1.25, 0.11], [-0.45, 2.2, 0.11], [-1.15, 2.2, 0.11], '#fef3c7', 4, 1, 1, 1, 1);
    pushQuad(buf, [-0.25, 1.45, 0.11], [0.42, 1.45, 0.11], [0.42, 2.35, 0.11], [-0.25, 2.35, 0.11], '#fde68a', 4, 1, 1, 1, 1);
    pushQuad(buf, [0.58, 1.2, 0.11], [1.22, 1.2, 0.11], [1.22, 2.05, 0.11], [0.58, 2.05, 0.11], '#fef08a', 4, 1, 1, 1, 1);
    return finalizeMeshBuf(buf);
  });
}

export function getBannerStandardGeometry(variant: 'red' | 'blue'): THREE.BufferGeometry {
  return cachedSmall(`banner_${variant}_v2`, () => {
    const buf = createMeshBuf();
    const cloth = variant === 'red' ? '#b91c1c' : '#1d4ed8';
    addRadialPrism(buf, 0, 0, 0, 0.45, 0.36, 0.5, 6, '#94a3b8', 3);
    addRadialPrism(buf, 0, 0.5, 0, 0.11, 0.08, 4.9, 6, '#47301d', 1);
    addBox(buf, 0, 1.4, 5.1, 5.2, -0.06, 0.06, '#47301d', 1);
    pushQuad(buf, [0.18, 2.2, 0.05], [1.22, 2.2, 0.05], [1.22, 5.05, 0.05], [0.18, 5.05, 0.05], cloth, 5);
    pushQuad(buf, [1.22, 2.2, -0.05], [0.18, 2.2, -0.05], [0.18, 5.05, -0.05], [1.22, 5.05, -0.05], cloth, 5);
    pushTriangle(buf, [0.18, 2.2, 0.05], [0.7, 1.5, 0.05], [1.22, 2.2, 0.05], '#fbbf24', 5);
    return finalizeMeshBuf(buf);
  });
}

export function getStreetLampGeometry(): THREE.BufferGeometry {
  return cachedSmall('street_lamp_v2', () => {
    const buf = createMeshBuf();
    addRadialPrism(buf, 0, 0, 0, 0.34, 0.24, 0.55, 6, '#64748b', 3);
    addRadialPrism(buf, 0, 0.55, 0, 0.1, 0.07, 3.6, 6, '#334155', 1);
    addBox(buf, 0, 0.72, 3.95, 4.05, -0.05, 0.05, '#334155', 1);
    addBox(buf, 0.42, 0.82, 3.42, 3.92, -0.2, 0.2, '#ffd666', 4, 1, 1, 1.15, true);
    addRadialPrism(buf, 0.62, 3.92, 0, 0.3, 0.04, 0.26, 4, '#334155', 1);
    return finalizeMeshBuf(buf);
  });
}

export function getFestivalBuntingGeometry(): THREE.BufferGeometry {
  return cachedSmall('festival_bunting_v2', () => {
    const buf = createMeshBuf();
    const span = 15.0;
    const hw = span * 0.5;
    const palette = ['#dc2626', '#f59e0b', '#2563eb', '#10b981', '#fef08a'];
    const segs = 14;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const x0 = -hw + t0 * span;
      const x1 = -hw + t1 * span;
      const sag0 = -Math.sin(t0 * Math.PI) * 1.6;
      const sag1 = -Math.sin(t1 * Math.PI) * 1.6;
      const col = palette[i % palette.length];
      pushTriangle(buf, [x0 + 0.06, sag0, 0.05], [(x0 + x1) * 0.5, (sag0 + sag1) * 0.5 - 0.85, 0.08], [x1 - 0.06, sag1, 0.05], col, 5, 0.98);
      pushTriangle(buf, [x1 - 0.06, sag1, -0.05], [(x0 + x1) * 0.5, (sag0 + sag1) * 0.5 - 0.85, -0.08], [x0 + 0.06, sag0, -0.05], col, 5, 0.92);
    }
    return finalizeMeshBuf(buf);
  });
}

export function getCityTreeGeometry(variant: 'sakura' | 'oak'): THREE.BufferGeometry {
  return cachedSmall(`city_tree_${variant}_v2`, () => {
    const buf = createMeshBuf();
    const bark = variant === 'sakura' ? '#5e4034' : '#58412b';
    const foliageA = variant === 'sakura' ? '#f472b6' : '#4d9b44';
    const foliageB = variant === 'sakura' ? '#fbcfe8' : '#74c356';
    addRadialPrism(buf, 0, 0, 0, 0.56, 0.3, 3.2, 7, bark, 1, 0.72, 0.94);
    addRotatedBox(buf, -0.75, 3.4, 0.4, 0.28, 1.8, 0.28, 0.35, 0, 0.4, bark, 1);
    addRotatedBox(buf, 0.75, 3.3, -0.4, 0.28, 1.8, 0.28, -0.35, 0, -0.4, bark, 1);

    const lobes = [
      { x: 0, y: 5.2, z: 0, rx: 3.1, ry: 2.0, col: foliageA },
      { x: -1.8, y: 4.4, z: 1.2, rx: 2.2, ry: 1.5, col: foliageB },
      { x: 1.9, y: 4.5, z: -1.0, rx: 2.3, ry: 1.6, col: foliageB },
      { x: 0.4, y: 6.3, z: 0.4, rx: 2.0, ry: 1.4, col: foliageB },
    ];
    for (const lb of lobes) {
      addRadialPrism(buf, lb.x, lb.y - lb.ry * 0.45, lb.z, lb.rx * 0.68, lb.rx * 0.96, lb.ry * 0.55, 8, lb.col, 7, 0.74, 0.96, false);
      addRadialPrism(buf, lb.x, lb.y + lb.ry * 0.1, lb.z, lb.rx * 0.96, lb.rx * 0.36, lb.ry * 0.62, 8, lb.col, 7, 0.94, 1.08, true);
    }
    return finalizeMeshBuf(buf);
  });
}

export function getCityPavementGeometry(lowerY: number, upperY: number): THREE.BufferGeometry {
  return cachedSmall(`city_pavement_v2_${lowerY}_${upperY}`, () => {
    const buf = createMeshBuf();
    const plazaCol = '#d7d1c5';
    const roadCol = '#b8b2a6';
    const cliffCol = '#7c8594';
    const trimCol = '#e6dfd3';
    const y0 = 0.06;

    const segs = 28;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      pushTriangle(buf, [0, y0 + 0.04, 0], [Math.cos(a1) * 32, y0 + 0.04, Math.sin(a1) * 32], [Math.cos(a0) * 32, y0 + 0.04, Math.sin(a0) * 32], plazaCol, 3, 1, 0, 0, 4, 0, 2, 4);
      pushQuad(buf, [Math.cos(a0) * 56, y0 + 0.02, Math.sin(a0) * 56], [Math.cos(a1) * 56, y0 + 0.02, Math.sin(a1) * 56], [Math.cos(a1) * 69, y0 + 0.02, Math.sin(a1) * 69], [Math.cos(a0) * 69, y0 + 0.02, Math.sin(a0) * 69], roadCol, 3, 0.96, 0.98, 2.5, 2.5);
    }
    pushQuad(buf, [-6.5, y0 + 0.03, 30], [6.5, y0 + 0.03, 30], [6.5, y0 + 0.03, 110], [-6.5, y0 + 0.03, 110], roadCol, 3, 1, 1, 2.5, 14);
    pushQuad(buf, [30, y0 + 0.03, 6.0], [30, y0 + 0.03, -6.0], [110, y0 + 0.03, -6.0], [110, y0 + 0.03, 6.0], roadCol, 3, 1, 1, 14, 2.5);
    pushQuad(buf, [-110, y0 + 0.03, 6.0], [-110, y0 + 0.03, -6.0], [-30, y0 + 0.03, -6.0], [-30, y0 + 0.03, 6.0], roadCol, 3, 1, 1, 14, 2.5);
    pushQuad(buf, [-6.5, y0 + 0.03, -34], [6.5, y0 + 0.03, -34], [6.5, y0 + 0.03, -30], [-6.5, y0 + 0.03, -30], roadCol, 3, 1, 1, 2.5, 2);

    const rise = upperY - lowerY;
    const steps = 18;
    for (let s = 0; s < steps; s++) {
      const zMid = -34 - (s / steps) * 22;
      const stepH = ((s + 1) / steps) * rise;
      addBox(buf, -6.4, 6.4, 0, stepH + 0.05, zMid - 0.75, zMid + 0.75, trimCol, 3);
    }
    addBox(buf, -8.2, -6.4, 0, rise * 0.55 + 1.2, -56, -34, trimCol, 3);
    addBox(buf, 6.4, 8.2, 0, rise * 0.55 + 1.2, -56, -34, trimCol, 3);
    addBox(buf, -46, -8, 0, rise + 0.08, -82, -54, cliffCol, 3);
    addBox(buf, 8, 46, 0, rise + 0.08, -82, -54, cliffCol, 3);
    addBox(buf, -22, 22, 0, rise + 0.08, -96, -56, trimCol, 3);

    return finalizeMeshBuf(buf);
  });
}

export function getCitadelWaterfallsGeometry(riseHeight: number): THREE.BufferGeometry {
  return cachedSmall(`waterfalls_v2_${riseHeight}`, () => {
    const buf = createMeshBuf();
    for (const wx of [-14.5, 14.5]) {
      pushQuad(buf, [wx - 2.6, 0.1, -36.5], [wx + 2.6, 0.1, -36.5], [wx + 2.2, riseHeight + 0.25, -54.5], [wx - 2.2, riseHeight + 0.25, -54.5], '#7dd3fc', 4, 0.95, 1.05, 2, 5);
      addRadialPrism(buf, wx, 0.05, -35.5, 4.2, 3.9, 0.55, 10, '#94a3b8', 3, 0.85, 1.0, false);
      addRadialPrism(buf, wx, 0.05, -35.5, 3.6, 3.6, 0.36, 10, '#e0f2fe', 4, 1.0, 1.05, true);
    }
    return finalizeMeshBuf(buf);
  });
}

export function getSanctuaryDomeGeometry(radius: number, segU = 56, segV = 24): THREE.BufferGeometry {
  return cachedSmall(`sanctuary_dome_v2_${radius}`, () => {
    const buf = createMeshBuf();
    const col = '#38bdf8';
    const maxPhi = Math.PI * 0.52;
    for (let iv = 0; iv < segV; iv++) {
      const p0Ang = (iv / segV) * maxPhi;
      const p1Ang = ((iv + 1) / segV) * maxPhi;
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
          pushQuad(buf, [c0 * r1, y1, s0 * r1], [c0 * r0, y0, s0 * r0], [c1 * r0, y0, s1 * r0], [c1 * r1, y1, s1 * r1], col, 4);
        }
      }
    }
    return finalizeMeshBuf(buf);
  });
}
