import * as THREE from 'three';
import { TrackPath } from './CurvyTrackSystem';
import { DECK_WIDTH, SAMPLE_STEP } from './trackLayout';

/**
 * Builds swept deck geometry with top lane surface (group 0) and curbs/sides/underside (group 1).
 * Omits curb lip height on edges where seamOpen indicates an active branch seam.
 */
export function buildDeckGeometry(path: TrackPath, renderStep = 2): THREE.BufferGeometry {
  const halfW = DECK_WIDTH * 0.5;
  const curbW = 0.22;
  const outerW = halfW + 0.16;
  const deckDepth = 0.8;

  const indices: number[] = [];
  for (let i = 0; i < path.count; i += renderStep) {
    indices.push(i);
  }
  if (!path.isLoop && indices[indices.length - 1] !== path.count - 1) {
    indices.push(path.count - 1);
  }
  const ringSamples = path.isLoop ? indices.length + 1 : indices.length;

  // Profile has 10 vertices per ring (split into top-deck group & trim/curb/underside group):
  // Top surface (2 verts per ring):
  //   0: left deck edge (-halfW + curbW, 0)  UV u=0
  //   1: right deck edge (halfW - curbW, 0)  UV u=1
  // Trim/curb/underside (8 verts per ring):
  //   2: left deck inner (-halfW + curbW, 0)
  //   3: left curb inner (-halfW + curbW, leftCurbH)
  //   4: left curb outer (-outerW, leftCurbH)
  //   5: left bottom (-outerW, -deckDepth)
  //   6: right bottom (outerW, -deckDepth)
  //   7: right curb outer (outerW, rightCurbH)
  //   8: right curb inner (halfW - curbW, rightCurbH)
  //   9: right deck inner (halfW - curbW, 0)

  const vertsPerRing = 10;
  const totalVerts = ringSamples * vertsPerRing;
  const positions = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);

  const px = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();

  // Trim colors: graphite #2b2f36 and signal orange reflector #ff5a1f on curb outer edge
  const colGraphite = new THREE.Color('#2b2f36');
  const colReflector = new THREE.Color('#ff5a1f');
  const colUnder = new THREE.Color('#1d2025');
  const colWhite = new THREE.Color('#ffffff');

  for (let r = 0; r < ringSamples; r++) {
    const sampleIdx = path.isLoop && r === ringSamples - 1 ? indices[0] : indices[r];
    const base = sampleIdx * 3;
    px.set(path.pos[base], path.pos[base + 1], path.pos[base + 2]);
    side.set(path.side[base], path.side[base + 1], path.side[base + 2]);
    up.set(path.up[base], path.up[base + 1], path.up[base + 2]);

    const seam = path.seamOpen[sampleIdx];
    const leftCurbH = (seam & 1) !== 0 ? 0.0 : 0.22;
    const rightCurbH = (seam & 2) !== 0 ? 0.0 : 0.22;

    const vCoord =
      path.isLoop && r === ringSamples - 1
        ? (path.count * SAMPLE_STEP) / 8
        : (sampleIdx * SAMPLE_STEP) / 8;

    const profile: Array<[number, number, number, THREE.Color]> = [
      [-halfW + curbW, 0.0, 0.0, colWhite],
      [halfW - curbW, 0.0, 1.0, colWhite],
      [-halfW + curbW, 0.0, 0.0, colGraphite],
      [-halfW + curbW, leftCurbH, 0.1, colGraphite],
      [-outerW, leftCurbH, 0.2, colReflector],
      [-outerW, -deckDepth, 0.4, colUnder],
      [outerW, -deckDepth, 0.6, colUnder],
      [outerW, rightCurbH, 0.8, colReflector],
      [halfW - curbW, rightCurbH, 0.9, colGraphite],
      [halfW - curbW, 0.0, 1.0, colGraphite],
    ];

    for (let k = 0; k < vertsPerRing; k++) {
      const vi = r * vertsPerRing + k;
      const [sx, sy, uVal, col] = profile[k];
      positions[vi * 3] = px.x + side.x * sx + up.x * sy;
      positions[vi * 3 + 1] = px.y + side.y * sx + up.y * sy;
      positions[vi * 3 + 2] = px.z + side.z * sx + up.z * sy;
      uvs[vi * 2] = uVal;
      uvs[vi * 2 + 1] = vCoord;
      colors[vi * 3] = col.r;
      colors[vi * 3 + 1] = col.g;
      colors[vi * 3 + 2] = col.b;
    }
  }

  const topIndices: number[] = [];
  const trimIndices: number[] = [];

  for (let r = 0; r < ringSamples - 1; r++) {
    const a = r * vertsPerRing;
    const b = (r + 1) * vertsPerRing;

    // Top surface quad (0, 1) -> outward normal +up
    // side increases from 0 (-halfW) to 1 (+halfW), forward increases from a to b
    // Winding: (a+0, b+0, b+1) & (a+0, b+1, a+1)
    // Wait: let's check cross(b+0 - a+0, a+1 - a+0) = cross(tan, side) = -up,
    // so (a+0, b+1, b+0) & (a+0, a+1, b+1) gives cross(side, tan) = +up!
    topIndices.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);

    // Trim quads around profile: (2->3->4->5->6->7->8->9)
    for (let p = 2; p <= 8; p++) {
      const pNext = p + 1;
      trimIndices.push(a + p, b + p, b + pNext, a + p, b + pNext, a + pNext);
    }
  }

  // Cap start and end on non-loop branches
  if (!path.isLoop) {
    const first = 0;
    const last = (ringSamples - 1) * vertsPerRing;
    trimIndices.push(
      first + 2, first + 5, first + 6,
      first + 2, first + 6, first + 9,
      last + 2, last + 6, last + 5,
      last + 2, last + 9, last + 6
    );
  }

  const allIndices = new Uint32Array(topIndices.length + trimIndices.length);
  allIndices.set(topIndices, 0);
  allIndices.set(trimIndices, topIndices.length);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(new THREE.BufferAttribute(allIndices, 1));
  geo.addGroup(0, topIndices.length, 0);
  geo.addGroup(topIndices.length, trimIndices.length, 1);
  geo.computeVertexNormals();
  return geo;
}

export interface TrackPropGeometries {
  barrierLow: THREE.BufferGeometry;
  gantry: THREE.BufferGeometry;
  wall: THREE.BufferGeometry;
  ramp: THREE.BufferGeometry;
  hazard: THREE.BufferGeometry;
  boost: THREE.BufferGeometry;
  coin: THREE.BufferGeometry;
  pylon: THREE.BufferGeometry;
  switchDecal: THREE.BufferGeometry;
  dispose(): void;
}

export function createTrackPropGeometries(): TrackPropGeometries {
  // 1. Low Barrier: chamfered trapezoid 2.2w x 1.0h, depth 0.5
  const barShape = new THREE.Shape();
  barShape.moveTo(-1.1, 0);
  barShape.lineTo(1.1, 0);
  barShape.lineTo(0.95, 0.85);
  barShape.lineTo(0.75, 1.0);
  barShape.lineTo(-0.75, 1.0);
  barShape.lineTo(-0.95, 0.85);
  barShape.closePath();

  const barrierLow = new THREE.ExtrudeGeometry(barShape, {
    depth: 0.46,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  barrierLow.translate(0, 0, -0.23);
  barrierLow.computeVertexNormals();

  // 2. High Gantry: legs at lane edges (+-1.1), beam bottom 1.15m, top 1.75m, depth 0.4
  const gantryShape = new THREE.Shape();
  gantryShape.moveTo(-1.22, 0);
  gantryShape.lineTo(-0.95, 0);
  gantryShape.lineTo(-0.95, 1.15);
  gantryShape.lineTo(0.95, 1.15);
  gantryShape.lineTo(0.95, 0);
  gantryShape.lineTo(1.22, 0);
  gantryShape.lineTo(1.22, 1.62);
  gantryShape.lineTo(1.06, 1.78);
  gantryShape.lineTo(-1.06, 1.78);
  gantryShape.lineTo(-1.22, 1.62);
  gantryShape.closePath();

  const gantry = new THREE.ExtrudeGeometry(gantryShape, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  gantry.translate(0, 0, -0.18);
  gantry.computeVertexNormals();

  // 3. Cover Wall: 2.3w x 2.2h slab with notched top silhouette, depth 0.6
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-1.15, 0);
  wallShape.lineTo(1.15, 0);
  wallShape.lineTo(1.15, 1.85);
  wallShape.lineTo(0.85, 2.2);
  wallShape.lineTo(0.35, 2.2);
  wallShape.lineTo(0.2, 1.95);
  wallShape.lineTo(-0.2, 1.95);
  wallShape.lineTo(-0.35, 2.2);
  wallShape.lineTo(-0.85, 2.2);
  wallShape.lineTo(-1.15, 1.85);
  wallShape.closePath();

  const wall = new THREE.ExtrudeGeometry(wallShape, {
    depth: 0.52,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  wall.translate(0, 0, -0.26);
  wall.computeVertexNormals();

  // 4. Ramp: side-profile wedge with lip, length 5m (along +Z), height 1.4m, extruded 2.3m across lane
  const rampShape = new THREE.Shape();
  rampShape.moveTo(-2.5, 0);
  rampShape.lineTo(2.5, 0);
  rampShape.lineTo(2.5, 1.4);
  rampShape.lineTo(2.1, 1.4);
  rampShape.lineTo(-0.5, 0.42);
  rampShape.lineTo(-2.5, 0.08);
  rampShape.closePath();

  const ramp = new THREE.ExtrudeGeometry(rampShape, {
    depth: 2.22,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  // Extrusion is along +Z (0..2.22). Center Z then rotate Y -PI/2 so X (-2.5..2.5) maps to +Z!
  ramp.translate(0, 0, -1.11);
  ramp.rotateY(-Math.PI / 2);
  ramp.computeVertexNormals();

  // 5. Hazard & Boost decals (PlaneGeometry lying flat on deck)
  const hazard = new THREE.PlaneGeometry(2.3, 10);
  hazard.rotateX(-Math.PI / 2);
  hazard.translate(0, 0.03, 0);

  const boost = new THREE.PlaneGeometry(2.3, 6);
  boost.rotateX(-Math.PI / 2);
  boost.translate(0, 0.03, 0);

  // 6. Coin: LatheGeometry upright disc with rim lip and beveled face
  const coinPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.045),
    new THREE.Vector2(0.28, -0.045),
    new THREE.Vector2(0.34, -0.065),
    new THREE.Vector2(0.41, -0.055),
    new THREE.Vector2(0.42, 0.0),
    new THREE.Vector2(0.41, 0.055),
    new THREE.Vector2(0.34, 0.065),
    new THREE.Vector2(0.28, 0.045),
    new THREE.Vector2(0.0, 0.045),
  ];
  const coin = new THREE.LatheGeometry(coinPts, 20);
  coin.rotateX(Math.PI / 2);
  coin.computeVertexNormals();

  // 7. Pylon: LatheGeometry tapered support column, unit height 1m (y = 0..1) with flared base & cap
  const pylonPts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.95, 0.0),
    new THREE.Vector2(0.95, 0.05),
    new THREE.Vector2(0.72, 0.1),
    new THREE.Vector2(0.55, 0.25),
    new THREE.Vector2(0.46, 0.82),
    new THREE.Vector2(0.78, 0.94),
    new THREE.Vector2(0.85, 1.0),
    new THREE.Vector2(0.0, 1.0),
  ];
  const pylon = new THREE.LatheGeometry(pylonPts, 14);
  pylon.computeVertexNormals();

  // 8. Switch decal
  const switchDecal = new THREE.PlaneGeometry(2.6, 5.5);
  switchDecal.rotateX(-Math.PI / 2);
  switchDecal.translate(0, 0.035, 0);

  return {
    barrierLow,
    gantry,
    wall,
    ramp,
    hazard,
    boost,
    coin,
    pylon,
    switchDecal,
    dispose(): void {
      barrierLow.dispose();
      gantry.dispose();
      wall.dispose();
      ramp.dispose();
      hazard.dispose();
      boost.dispose();
      coin.dispose();
      pylon.dispose();
      switchDecal.dispose();
    },
  };
}

