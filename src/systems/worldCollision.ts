import {
  FALLEN_LOG_WORLD_SCALE,
  ROCK_WORLD_SCALE,
  TREE_WORLD_SCALE,
  getCachedWorldProps,
  getTerrainHeight,
} from '../world/terrain';
import { TownInstanceTransform, getCachedTownArchitecture } from '../world/townLayout';

interface CylinderCollider {
  kind: 'cyl';
  id: number;
  x: number;
  z: number;
  minY: number;
  maxY: number;
  radius: number;
}

interface ObbCollider {
  kind: 'obb';
  id: number;
  x: number;
  z: number;
  minY: number;
  maxY: number;
  hx: number;
  hz: number;
  cosR: number;
  sinR: number;
}

type WorldCollider = CylinderCollider | ObbCollider;

const CELL_SIZE = 24;
let cachedGrid: Map<number, WorldCollider[]> | null = null;

function hashCell(cx: number, cz: number): number {
  return ((cx + 512) << 12) | ((cz + 512) & 0xfff);
}

function getScaleScalar(t: TownInstanceTransform): number {
  if (typeof t.scale === 'number') return t.scale;
  if (Array.isArray(t.scale)) return t.scale[0];
  return 1;
}

function insertIntoGrid(grid: Map<number, WorldCollider[]>, col: WorldCollider): void {
  let reachX: number;
  let reachZ: number;
  if (col.kind === 'cyl') {
    reachX = col.radius;
    reachZ = col.radius;
  } else {
    reachX = Math.abs(col.hx * col.cosR) + Math.abs(col.hz * col.sinR);
    reachZ = Math.abs(col.hx * col.sinR) + Math.abs(col.hz * col.cosR);
  }
  const minCx = Math.floor((col.x - reachX - 2) / CELL_SIZE);
  const maxCx = Math.floor((col.x + reachX + 2) / CELL_SIZE);
  const minCz = Math.floor((col.z - reachZ - 2) / CELL_SIZE);
  const maxCz = Math.floor((col.z + reachZ + 2) / CELL_SIZE);

  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const key = hashCell(cx, cz);
      let list = grid.get(key);
      if (!list) {
        list = [];
        grid.set(key, list);
      }
      list.push(col);
    }
  }
}

function getCollisionGrid(): Map<number, WorldCollider[]> {
  if (cachedGrid) return cachedGrid;

  const grid = new Map<number, WorldCollider[]>();
  let nextId = 1;

  const addCyl = (x: number, minY: number, z: number, height: number, radius: number) => {
    insertIntoGrid(grid, {
      kind: 'cyl',
      id: nextId++,
      x,
      z,
      minY,
      maxY: minY + height,
      radius,
    });
  };

  const addObb = (
    x: number,
    minY: number,
    z: number,
    height: number,
    hx: number,
    hz: number,
    rotY: number
  ) => {
    insertIntoGrid(grid, {
      kind: 'obb',
      id: nextId++,
      x,
      z,
      minY,
      maxY: minY + height,
      hx,
      hz,
      cosR: Math.cos(rotY),
      sinR: Math.sin(rotY),
    });
  };

  // 1. Town architecture from shared townLayout.ts
  const arch = getCachedTownArchitecture();

  for (const h of arch.house1) {
    const s = getScaleScalar(h);
    addObb(h.position[0], h.position[1], h.position[2], 6.4 * s, 2.02 * s, 2.51 * s, h.rotation?.[1] ?? 0);
  }
  for (const h of arch.house2) {
    const s = getScaleScalar(h);
    addObb(h.position[0], h.position[1], h.position[2], 6.9 * s, 2.35 * s, 3.63 * s, h.rotation?.[1] ?? 0);
  }
  for (const h of arch.house3) {
    const s = getScaleScalar(h);
    addObb(h.position[0], h.position[1], h.position[2], 6.6 * s, 2.2 * s, 3.0 * s, h.rotation?.[1] ?? 0);
  }
  for (const h of arch.house4) {
    const s = getScaleScalar(h);
    addObb(h.position[0], h.position[1], h.position[2], 3.8 * s, 2.9 * s, 3.15 * s, h.rotation?.[1] ?? 0);
  }
  for (const inn of arch.inn) {
    const s = getScaleScalar(inn);
    addObb(inn.position[0], inn.position[1], inn.position[2], 7.8 * s, 2.9 * s, 3.8 * s, inn.rotation?.[1] ?? 0);
  }
  for (const bt of arch.bellTower) {
    const s = getScaleScalar(bt);
    addObb(bt.position[0], bt.position[1], bt.position[2], 11.5 * s, 1.8 * s, 1.8 * s, bt.rotation?.[1] ?? 0);
  }
  for (const wt of arch.watchTower) {
    const s = getScaleScalar(wt);
    addObb(wt.position[0], wt.position[1], wt.position[2], 11.0 * s, 2.1 * s, 2.1 * s, wt.rotation?.[1] ?? 0);
  }
  for (const st of arch.squareTower) {
    const s = getScaleScalar(st);
    addObb(st.position[0], st.position[1], st.position[2], 13.0 * s, 2.1 * s, 2.2 * s, st.rotation?.[1] ?? 0);
  }
  for (const bs of arch.blacksmith) {
    const s = getScaleScalar(bs);
    addObb(bs.position[0], bs.position[1], bs.position[2], 6.2 * s, 2.3 * s, 2.9 * s, bs.rotation?.[1] ?? 0);
  }
  for (const mill of arch.mill) {
    const s = getScaleScalar(mill);
    addCyl(mill.position[0], mill.position[1], mill.position[2], 10.2 * s, 2.4 * s);
  }
  for (const sm of arch.sawmill) {
    const s = getScaleScalar(sm);
    addObb(sm.position[0], sm.position[1], sm.position[2], 6.6 * s, 4.2 * s, 3.2 * s, sm.rotation?.[1] ?? 0);
  }
  // Bridge stone arch parapets aligned along bridge side rails (center roadway stays unobstructed)
  for (const br of arch.bridge) {
    const s = getScaleScalar(br);
    addObb(br.position[0], br.position[1], br.position[2], 4.2 * s, 0.55 * s, 2.6 * s, br.rotation?.[1] ?? 0);
  }
  for (const w of arch.wall) {
    const s = getScaleScalar(w);
    addObb(w.position[0], w.position[1], w.position[2], 4.0 * s, 0.67 * s, 2.0 * s, w.rotation?.[1] ?? 0);
  }
  // Entrance arches: side-pillar cylinders only so the central roadway stays open
  for (const e of arch.entrance) {
    const s = getScaleScalar(e);
    const rotY = e.rotation?.[1] ?? 0;
    const sinR = Math.sin(rotY);
    const cosR = Math.cos(rotY);
    const offset = 2.0 * s;
    addCyl(e.position[0] + offset * sinR, e.position[1], e.position[2] + offset * cosR, 6.4 * s, 0.45 * s);
    addCyl(e.position[0] - offset * sinR, e.position[1], e.position[2] - offset * cosR, 6.4 * s, 0.45 * s);
  }
  for (const m of arch.market) {
    const s = getScaleScalar(m);
    addObb(m.position[0], m.position[1], m.position[2], 3.2 * s, 1.45 * s, 1.8 * s, m.rotation?.[1] ?? 0);
  }
  for (const m of arch.market2) {
    const s = getScaleScalar(m);
    addObb(m.position[0], m.position[1], m.position[2], 3.2 * s, 1.45 * s, 1.8 * s, m.rotation?.[1] ?? 0);
  }
  for (const w of arch.well) {
    const s = getScaleScalar(w);
    addCyl(w.position[0], w.position[1], w.position[2], 2.6 * s, 0.95 * s);
  }
  for (const f of arch.fence) {
    const s = getScaleScalar(f);
    addObb(f.position[0], f.position[1], f.position[2], 1.2 * s, 1.45 * s, 0.14 * s, f.rotation?.[1] ?? 0);
  }
  for (const c of arch.column) {
    const s = getScaleScalar(c);
    addCyl(c.position[0], c.position[1], c.position[2], 4.3 * s, 0.6 * s);
  }
  for (const c of arch.columnBroken) {
    const s = getScaleScalar(c);
    addCyl(c.position[0], c.position[1], c.position[2], 3.6 * s, 0.6 * s);
  }
  for (const c of arch.columnBroken2) {
    const s = getScaleScalar(c);
    addCyl(c.position[0], c.position[1], c.position[2], 2.9 * s, 0.6 * s);
  }
  for (const r of arch.rockMoss1) {
    const s = getScaleScalar(r);
    addCyl(r.position[0], r.position[1], r.position[2], 1.55 * s, 0.95 * s);
  }
  for (const r of arch.rockMoss3) {
    const s = getScaleScalar(r);
    addCyl(r.position[0], r.position[1], r.position[2], 1.45 * s, 0.9 * s);
  }
  for (const b of arch.bonfire) {
    const s = getScaleScalar(b);
    addCyl(b.position[0], b.position[1], b.position[2], 1.25 * s, 0.65 * s);
  }
  for (const gz of arch.gazebo) {
    const s = getScaleScalar(gz);
    // Register corner support posts rather than center floor so players can walk inside gazebos
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + (gz.rotation?.[1] ?? 0) + Math.PI / 4;
      addCyl(
        gz.position[0] + Math.cos(a) * 2.1 * s,
        gz.position[1],
        gz.position[2] + Math.sin(a) * 2.1 * s,
        4.6 * s,
        0.32 * s
      );
    }
  }

  // 2. Forest trunks, rocks, fallen logs/stumps & ancient ruins across the continent
  const props = getCachedWorldProps();
  for (const t of props.trees) {
    const s = t.scale * TREE_WORLD_SCALE;
    addCyl(t.x, t.y - 0.1, t.z, 6.2 * s, 0.45 * s);
  }
  for (const r of props.rocks) {
    const s = r.scale * ROCK_WORLD_SCALE;
    addCyl(r.x, r.y - 0.1, r.z, 1.75 * s, 1.0 * s);
  }
  for (const log of props.fallenLogs) {
    const s = log.scale * FALLEN_LOG_WORLD_SCALE;
    if (log.variant === 1) {
      addCyl(log.x, log.y - 0.1, log.z, 1.2 * s, 0.55 * s);
    } else {
      addObb(log.x, log.y - 0.1, log.z, 0.95 * s, 0.5 * s, 1.25 * s, log.rotation);
    }
  }
  for (const c of props.ruinColumns) {
    addCyl(c.x, c.y - 0.1, c.z, 4.0 * c.scale, 0.6 * c.scale);
  }

  // 3. Crystal Peak central spire cluster (490, -390)
  addCyl(490, getTerrainHeight(490, -390) - 0.6, -390, 17.0, 3.2);

  cachedGrid = grid;
  return grid;
}

const _visitedIds = new Set<number>();

function pushOutCircleCyl(
  pos: { x: number; y: number; z: number },
  vel: { x: number; z: number } | undefined,
  col: CylinderCollider,
  actorRadius: number
): boolean {
  const dx = pos.x - col.x;
  const dz = pos.z - col.z;
  const minDist = col.radius + actorRadius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist) return false;

  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-5 ? dx / dist : 1;
  const nz = dist > 1e-5 ? dz / dist : 0;
  const pen = minDist - dist;
  pos.x += nx * pen;
  pos.z += nz * pen;

  if (vel) {
    const vn = vel.x * nx + vel.z * nz;
    if (vn < 0) {
      vel.x -= nx * vn;
      vel.z -= nz * vn;
    }
  }
  return true;
}

function pushOutCircleObb(
  pos: { x: number; y: number; z: number },
  vel: { x: number; z: number } | undefined,
  col: ObbCollider,
  actorRadius: number
): boolean {
  const dx = pos.x - col.x;
  const dz = pos.z - col.z;
  const lx = dx * col.cosR - dz * col.sinR;
  const lz = dx * col.sinR + dz * col.cosR;

  const clx = Math.max(-col.hx, Math.min(col.hx, lx));
  const clz = Math.max(-col.hz, Math.min(col.hz, lz));

  let dlx = lx - clx;
  let dlz = lz - clz;
  const distSq = dlx * dlx + dlz * dlz;

  let nLocalX = 0;
  let nLocalZ = 0;
  let pen = 0;

  if (distSq > 1e-8) {
    if (distSq >= actorRadius * actorRadius) return false;
    const dist = Math.sqrt(distSq);
    nLocalX = dlx / dist;
    nLocalZ = dlz / dist;
    pen = actorRadius - dist;
  } else {
    // Center of actor is inside the OBB: push out along nearest face
    const ox = col.hx - Math.abs(lx);
    const oz = col.hz - Math.abs(lz);
    if (ox < oz) {
      nLocalX = lx >= 0 ? 1 : -1;
      nLocalZ = 0;
      pen = ox + actorRadius;
    } else {
      nLocalX = 0;
      nLocalZ = lz >= 0 ? 1 : -1;
      pen = oz + actorRadius;
    }
  }

  const nx = nLocalX * col.cosR + nLocalZ * col.sinR;
  const nz = -nLocalX * col.sinR + nLocalZ * col.cosR;

  pos.x += nx * pen;
  pos.z += nz * pen;

  if (vel) {
    const vn = vel.x * nx + vel.z * nz;
    if (vn < 0) {
      vel.x -= nx * vn;
      vel.z -= nz * vn;
    }
  }
  return true;
}

/**
 * Resolves solid horizontal collisions for players & creatures using an O(1) spatial hash.
 * Vertical span checks let jumping or flying actors clear walls & rooftops naturally.
 */
export function resolveWorldCollision(
  pos: { x: number; y: number; z: number },
  vel?: { x: number; z: number },
  actorRadius = 0.44,
  actorHeight = 1.82
): boolean {
  const grid = getCollisionGrid();
  let collidedAny = false;
  const minY = pos.y + 0.15;
  const maxY = pos.y + actorHeight;

  for (let pass = 0; pass < 2; pass++) {
    const cMinX = Math.floor((pos.x - actorRadius - 4) / CELL_SIZE);
    const cMaxX = Math.floor((pos.x + actorRadius + 4) / CELL_SIZE);
    const cMinZ = Math.floor((pos.z - actorRadius - 4) / CELL_SIZE);
    const cMaxZ = Math.floor((pos.z + actorRadius + 4) / CELL_SIZE);

    _visitedIds.clear();
    let passHit = false;

    for (let cx = cMinX; cx <= cMaxX; cx++) {
      for (let cz = cMinZ; cz <= cMaxZ; cz++) {
        const list = grid.get(hashCell(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const col = list[i];
          if (_visitedIds.has(col.id)) continue;
          _visitedIds.add(col.id);
          if (maxY <= col.minY || minY >= col.maxY) continue;

          if (col.kind === 'cyl') {
            if (pushOutCircleCyl(pos, vel, col, actorRadius)) {
              passHit = true;
              collidedAny = true;
            }
          } else {
            if (pushOutCircleObb(pos, vel, col, actorRadius)) {
              passHit = true;
              collidedAny = true;
            }
          }
        }
      }
    }
    if (!passHit) break;
  }

  return collidedAny;
}

function pointInsideCollider(
  px: number,
  py: number,
  pz: number,
  col: WorldCollider,
  margin: number
): boolean {
  if (py < col.minY - margin || py > col.maxY + margin) return false;
  if (col.kind === 'cyl') {
    const dx = px - col.x;
    const dz = pz - col.z;
    const r = col.radius + margin;
    return dx * dx + dz * dz < r * r;
  }
  const dx = px - col.x;
  const dz = pz - col.z;
  const lx = dx * col.cosR - dz * col.sinR;
  const lz = dx * col.sinR + dz * col.cosR;
  return Math.abs(lx) < col.hx + margin && Math.abs(lz) < col.hz + margin;
}

/**
 * Prevents the third-person camera from clipping behind or inside solid buildings and stone walls.
 */
export function clampCameraAgainstColliders(
  anchor: { x: number; y: number; z: number },
  desiredCam: { x: number; y: number; z: number },
  margin = 0.35
): void {
  const grid = getCollisionGrid();
  const steps = 10;

  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    const px = anchor.x + (desiredCam.x - anchor.x) * t;
    const py = anchor.y + (desiredCam.y - anchor.y) * t;
    const pz = anchor.z + (desiredCam.z - anchor.z) * t;

    const cx = Math.floor(px / CELL_SIZE);
    const cz = Math.floor(pz / CELL_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = grid.get(hashCell(cx + dx, cz + dz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          if (pointInsideCollider(px, py, pz, list[i], margin)) {
            const safeT = Math.max(0.22, (s - 1) / steps);
            desiredCam.x = anchor.x + (desiredCam.x - anchor.x) * safeT;
            desiredCam.y = anchor.y + (desiredCam.y - anchor.y) * safeT;
            desiredCam.z = anchor.z + (desiredCam.z - anchor.z) * safeT;
            return;
          }
        }
      }
    }
  }
}
