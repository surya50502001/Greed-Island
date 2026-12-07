import * as THREE from 'three';
import { createRng } from '../gameplay/runner/rng';
import {
  DECK_WIDTH,
  LANE_INDICES,
  LANE_SPACING,
  MAIN_LOOP_CONTROL_POINTS,
  SAMPLE_STEP,
  TRACK_BRANCH_DEFS,
  TrackBranchKind,
  evalTrackKeys,
} from './trackLayout';

export interface TrackFrame {
  pos: THREE.Vector3;
  tan: THREE.Vector3;
  side: THREE.Vector3;
  up: THREE.Vector3;
  ratio: number;
  bank: number;
}

export function createTrackFrame(): TrackFrame {
  return {
    pos: new THREE.Vector3(),
    tan: new THREE.Vector3(0, 0, 1),
    side: new THREE.Vector3(-1, 0, 0),
    up: new THREE.Vector3(0, 1, 0),
    ratio: 1,
    bank: 0,
  };
}

export interface HopTargetResult {
  found: boolean;
  trackId: number;
  laneIndex: -1 | 0 | 1;
  laneX: number;
  dy: number;
  horizDist: number;
}

export function createHopTargetResult(): HopTargetResult {
  return {
    found: false,
    trackId: 0,
    laneIndex: 0,
    laneX: 0,
    dy: 0,
    horizDist: 0,
  };
}

export type ObstacleType =
  | 'barrierLow'
  | 'gantry'
  | 'wall'
  | 'hazard'
  | 'ramp'
  | 'boost';

export interface TrackObstacle {
  id: number;
  trackId: number;
  s: number;
  lane: -1 | 0 | 1;
  laneX: number;
  type: ObstacleType;
  halfLen: number;
  halfWidth: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  matrix: THREE.Matrix4;
}

export interface TrackCoin {
  id: number;
  trackId: number;
  s: number;
  laneX: number;
  height: number;
  alive: boolean;
  respawnAt: number;
  worldPos: THREE.Vector3;
}

export interface IndexRange {
  start: number;
  end: number;
}

export class TrackPath {
  readonly id: number;
  readonly name: string;
  readonly kind: TrackBranchKind;
  readonly sStart: number;
  readonly sEnd: number;
  readonly isLoop: boolean;
  readonly sideSign: number;
  readonly curve: THREE.CatmullRomCurve3;
  readonly count: number;
  readonly pos: Float32Array;
  readonly tan: Float32Array;
  readonly side: Float32Array;
  readonly up: Float32Array;
  readonly progressRatio: Float32Array;
  readonly bank: Float32Array;
  readonly seamOpen: Uint8Array;

  constructor(params: {
    id: number;
    name: string;
    kind: TrackBranchKind;
    sStart: number;
    sEnd: number;
    isLoop: boolean;
    sideSign: number;
    curve: THREE.CatmullRomCurve3;
    count: number;
  }) {
    this.id = params.id;
    this.name = params.name;
    this.kind = params.kind;
    this.sStart = params.sStart;
    this.sEnd = params.sEnd;
    this.isLoop = params.isLoop;
    this.sideSign = params.sideSign;
    this.curve = params.curve;
    this.count = params.count;
    this.pos = new Float32Array(params.count * 3);
    this.tan = new Float32Array(params.count * 3);
    this.side = new Float32Array(params.count * 3);
    this.up = new Float32Array(params.count * 3);
    this.progressRatio = new Float32Array(params.count);
    this.bank = new Float32Array(params.count);
    this.seamOpen = new Uint8Array(params.count);
  }
}

const WORLD_UP = new THREE.Vector3(0, 1, 0);

// Scratch objects used during construction & queries (never leaked)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _qA = new THREE.Quaternion();
const _scratchFrameFrom = createTrackFrame();
const _scratchFrameCand = createTrackFrame();
const _scratchHopDir = new THREE.Vector3();
const _scratchPtLeft = new THREE.Vector3();
const _scratchPtRight = new THREE.Vector3();
const _scratchBasisX = new THREE.Vector3();
const _scratchMat = new THREE.Matrix4();

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export class CurvyTrackSystem {
  readonly length: number;
  readonly paths: readonly TrackPath[];
  readonly obstacles: TrackObstacle[] = [];
  readonly coins: TrackCoin[] = [];
  readonly obstaclesByTrack: TrackObstacle[][] = [];
  readonly coinsByTrack: TrackCoin[][] = [];

  constructor(seed = 1337) {
    const mainPts = MAIN_LOOP_CONTROL_POINTS.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const mainCurve = new THREE.CatmullRomCurve3(mainPts, true, 'centripetal');
    const mainLength = mainCurve.getLength();
    this.length = mainLength;

    const mainCount = Math.ceil(mainLength / SAMPLE_STEP);
    const mainPath = new TrackPath({
      id: 0,
      name: 'MAIN CIRCUIT',
      kind: 'main',
      sStart: 0,
      sEnd: mainLength,
      isLoop: true,
      sideSign: 1,
      curve: mainCurve,
      count: mainCount,
    });

    // Sample main positions & tangents
    for (let i = 0; i < mainCount; i++) {
      const u = i / mainCount;
      mainCurve.getPointAt(u, _vA);
      mainCurve.getTangentAt(u, _vB).normalize();
      mainPath.pos[i * 3] = _vA.x;
      mainPath.pos[i * 3 + 1] = _vA.y;
      mainPath.pos[i * 3 + 2] = _vA.z;
      mainPath.tan[i * 3] = _vB.x;
      mainPath.tan[i * 3 + 1] = _vB.y;
      mainPath.tan[i * 3 + 2] = _vB.z;
      mainPath.progressRatio[i] = 1;
    }

    // Compute signed curvature & smooth with +-15 box filter
    const rawKappa = new Float32Array(mainCount);
    for (let i = 0; i < mainCount; i++) {
      const iPrev = (i - 5 + mainCount) % mainCount;
      const iNext = (i + 5) % mainCount;
      _vA.set(mainPath.tan[iPrev * 3], mainPath.tan[iPrev * 3 + 1], mainPath.tan[iPrev * 3 + 2]);
      _vB.set(mainPath.tan[iNext * 3], mainPath.tan[iNext * 3 + 1], mainPath.tan[iNext * 3 + 2]);
      _vC.crossVectors(_vA, _vB);
      rawKappa[i] = _vC.dot(WORLD_UP) / 10;
    }

    const smoothKappa = new Float32Array(mainCount);
    for (let i = 0; i < mainCount; i++) {
      let sum = 0;
      for (let d = -15; d <= 15; d++) {
        sum += rawKappa[(i + d + mainCount) % mainCount];
      }
      smoothKappa[i] = sum / 31;
    }

    // Build banked side & up vectors for main
    for (let i = 0; i < mainCount; i++) {
      _vA.set(mainPath.tan[i * 3], mainPath.tan[i * 3 + 1], mainPath.tan[i * 3 + 2]).normalize();
      _vB.crossVectors(_vA, WORLD_UP).normalize(); // side (right from runner POV)
      _vC.crossVectors(_vB, _vA).normalize(); // up

      const roll = -clamp(smoothKappa[i] * 20, -0.38, 0.38);
      mainPath.bank[i] = roll;

      _qA.setFromAxisAngle(_vA, roll);
      _vB.applyQuaternion(_qA).normalize();
      _vC.applyQuaternion(_qA).normalize();

      mainPath.side[i * 3] = _vB.x;
      mainPath.side[i * 3 + 1] = _vB.y;
      mainPath.side[i * 3 + 2] = _vB.z;
      mainPath.up[i * 3] = _vC.x;
      mainPath.up[i * 3 + 1] = _vC.y;
      mainPath.up[i * 3 + 2] = _vC.z;
    }

    const allPaths: TrackPath[] = [mainPath];

    // Build branch paths
    for (const def of TRACK_BRANCH_DEFS) {
      const iStart = clamp(Math.round((def.sStartFrac * mainLength) / SAMPLE_STEP), 10, mainCount - 20);
      const iEnd = clamp(Math.round((def.sEndFrac * mainLength) / SAMPLE_STEP), iStart + 20, mainCount - 10);
      const branchCount = iEnd - iStart + 1;
      const sStart = iStart * SAMPLE_STEP;
      const sEnd = iEnd * SAMPLE_STEP;

      // Average curvature determines inside of turn: kappa > 0 (left turn) -> -side (-1)
      let kappaSum = 0;
      for (let i = iStart; i <= iEnd; i++) {
        kappaSum += smoothKappa[i];
      }
      const avgKappa = kappaSum / branchCount;
      const sideSign = avgKappa >= 0 ? -1 : 1;

      const ctrlPts: THREE.Vector3[] = [];
      for (let i = iStart; i <= iEnd; i += 10) {
        const f = (i - iStart) / (iEnd - iStart);
        const ox = evalTrackKeys(def.offXKeys, f);
        const oy = evalTrackKeys(def.offYKeys, f);
        _vA.set(mainPath.pos[i * 3], mainPath.pos[i * 3 + 1], mainPath.pos[i * 3 + 2]);
        _vB.set(mainPath.side[i * 3], mainPath.side[i * 3 + 1], mainPath.side[i * 3 + 2]);
        _vC.set(mainPath.up[i * 3], mainPath.up[i * 3 + 1], mainPath.up[i * 3 + 2]);
        ctrlPts.push(
          new THREE.Vector3()
            .copy(_vA)
            .addScaledVector(_vB, sideSign * ox)
            .addScaledVector(_vC, oy)
        );
      }
      if ((iEnd - iStart) % 10 !== 0) {
        const i = iEnd;
        const ox = evalTrackKeys(def.offXKeys, 1);
        const oy = evalTrackKeys(def.offYKeys, 1);
        _vA.set(mainPath.pos[i * 3], mainPath.pos[i * 3 + 1], mainPath.pos[i * 3 + 2]);
        _vB.set(mainPath.side[i * 3], mainPath.side[i * 3 + 1], mainPath.side[i * 3 + 2]);
        _vC.set(mainPath.up[i * 3], mainPath.up[i * 3 + 1], mainPath.up[i * 3 + 2]);
        ctrlPts.push(
          new THREE.Vector3()
            .copy(_vA)
            .addScaledVector(_vB, sideSign * ox)
            .addScaledVector(_vC, oy)
        );
      }

      const branchCurve = new THREE.CatmullRomCurve3(ctrlPts, false, 'centripetal');
      const branchPath = new TrackPath({
        id: def.id,
        name: def.name,
        kind: def.kind,
        sStart,
        sEnd,
        isLoop: false,
        sideSign,
        curve: branchCurve,
        count: branchCount,
      });

      for (let k = 0; k < branchCount; k++) {
        const u = k / (branchCount - 1);
        const mainIdx = iStart + k;
        branchCurve.getPointAt(u, _vA);
        branchCurve.getTangentAt(u, _vB).normalize();

        _vC.crossVectors(_vB, WORLD_UP).normalize(); // side
        _vD.crossVectors(_vC, _vB).normalize(); // up

        const roll = mainPath.bank[mainIdx];
        branchPath.bank[k] = roll;
        _qA.setFromAxisAngle(_vB, roll);
        _vC.applyQuaternion(_qA).normalize();
        _vD.applyQuaternion(_qA).normalize();

        branchPath.pos[k * 3] = _vA.x;
        branchPath.pos[k * 3 + 1] = _vA.y;
        branchPath.pos[k * 3 + 2] = _vA.z;
        branchPath.tan[k * 3] = _vB.x;
        branchPath.tan[k * 3 + 1] = _vB.y;
        branchPath.tan[k * 3 + 2] = _vB.z;
        branchPath.side[k * 3] = _vC.x;
        branchPath.side[k * 3 + 1] = _vC.y;
        branchPath.side[k * 3 + 2] = _vC.z;
        branchPath.up[k * 3] = _vD.x;
        branchPath.up[k * 3 + 1] = _vD.y;
        branchPath.up[k * 3 + 2] = _vD.z;

        const ox = evalTrackKeys(def.offXKeys, u);
        const oy = evalTrackKeys(def.offYKeys, u);
        if (Math.abs(ox - DECK_WIDTH) < 0.5 && Math.abs(oy) < 0.3) {
          if (sideSign > 0) {
            mainPath.seamOpen[mainIdx] |= 2; // right edge of main open
            branchPath.seamOpen[k] |= 1; // left edge of branch open
          } else {
            mainPath.seamOpen[mainIdx] |= 1; // left edge of main open
            branchPath.seamOpen[k] |= 2; // right edge of branch open
          }
        }
      }

      // Local progress ratio = mainSegLen / branchSegLen
      const rawRatio = new Float32Array(branchCount);
      for (let k = 0; k < branchCount; k++) {
        const k0 = Math.max(0, k - 2);
        const k1 = Math.min(branchCount - 1, k + 2);
        const m0 = iStart + k0;
        const m1 = iStart + k1;
        const mainSeg = Math.hypot(
          mainPath.pos[m1 * 3] - mainPath.pos[m0 * 3],
          mainPath.pos[m1 * 3 + 1] - mainPath.pos[m0 * 3 + 1],
          mainPath.pos[m1 * 3 + 2] - mainPath.pos[m0 * 3 + 2]
        );
        const brSeg = Math.hypot(
          branchPath.pos[k1 * 3] - branchPath.pos[k0 * 3],
          branchPath.pos[k1 * 3 + 1] - branchPath.pos[k0 * 3 + 1],
          branchPath.pos[k1 * 3 + 2] - branchPath.pos[k0 * 3 + 2]
        );
        rawRatio[k] = brSeg > 1e-4 ? clamp(mainSeg / brSeg, 0.65, 1.6) : 1;
      }
      for (let k = 0; k < branchCount; k++) {
        let sum = 0;
        let c = 0;
        for (let d = -4; d <= 4; d++) {
          const idx = k + d;
          if (idx >= 0 && idx < branchCount) {
            sum += rawRatio[idx];
            c++;
          }
        }
        branchPath.progressRatio[k] = sum / c;
      }

      allPaths.push(branchPath);
    }

    this.paths = allPaths;
    for (let i = 0; i < allPaths.length; i++) {
      this.obstaclesByTrack.push([]);
      this.coinsByTrack.push([]);
    }

    this.generateContent(seed);
  }

  wrapS(s: number): number {
    const m = s % this.length;
    return m < 0 ? m + this.length : m;
  }

  isActive(trackId: number, s: number): boolean {
    const path = this.paths[trackId];
    if (!path) return false;
    if (path.isLoop) return true;
    const sw = this.wrapS(s);
    return sw >= path.sStart && sw <= path.sEnd;
  }

  sampleFrame(trackId: number, s: number, out: TrackFrame): void {
    const path = this.paths[trackId] ?? this.paths[0];
    const count = path.count;
    let i0: number;
    let i1: number;
    let t: number;

    if (path.isLoop) {
      const sw = this.wrapS(s);
      const idxF = (sw / this.length) * count;
      i0 = Math.floor(idxF) % count;
      if (i0 < 0) i0 += count;
      i1 = (i0 + 1) % count;
      t = idxF - Math.floor(idxF);
    } else {
      const span = Math.max(1e-4, path.sEnd - path.sStart);
      const u = clamp((this.wrapS(s) - path.sStart) / span, 0, 1);
      const idxF = u * (count - 1);
      i0 = Math.floor(idxF);
      i1 = Math.min(i0 + 1, count - 1);
      t = idxF - i0;
    }

    const a = i0 * 3;
    const b = i1 * 3;
    const inv = 1 - t;

    out.pos.set(
      path.pos[a] * inv + path.pos[b] * t,
      path.pos[a + 1] * inv + path.pos[b + 1] * t,
      path.pos[a + 2] * inv + path.pos[b + 2] * t
    );
    out.tan
      .set(
        path.tan[a] * inv + path.tan[b] * t,
        path.tan[a + 1] * inv + path.tan[b + 1] * t,
        path.tan[a + 2] * inv + path.tan[b + 2] * t
      )
      .normalize();
    out.up
      .set(
        path.up[a] * inv + path.up[b] * t,
        path.up[a + 1] * inv + path.up[b + 1] * t,
        path.up[a + 2] * inv + path.up[b + 2] * t
      )
      .normalize();

    out.side.crossVectors(out.tan, out.up).normalize();
    out.up.crossVectors(out.side, out.tan).normalize();

    out.ratio = path.progressRatio[i0] * inv + path.progressRatio[i1] * t;
    out.bank = path.bank[i0] * inv + path.bank[i1] * t;
  }

  lanePoint(
    trackId: number,
    s: number,
    laneX: number,
    height: number,
    out: THREE.Vector3,
    frameScratch?: TrackFrame
  ): THREE.Vector3 {
    const f = frameScratch ?? _scratchFrameCand;
    this.sampleFrame(trackId, s, f);
    out.copy(f.pos).addScaledVector(f.side, laneX).addScaledVector(f.up, height);
    return out;
  }

  findHopTarget(
    fromTrack: number,
    s: number,
    worldPos: THREE.Vector3,
    dir: -1 | 1,
    out: HopTargetResult
  ): void {
    out.found = false;
    out.horizDist = Infinity;

    const sw = this.wrapS(s);
    this.sampleFrame(fromTrack, sw, _scratchFrameFrom);
    _scratchHopDir.copy(_scratchFrameFrom.side).multiplyScalar(dir);

    for (let pIdx = 0; pIdx < this.paths.length; pIdx++) {
      const path = this.paths[pIdx];
      if (path.id === fromTrack) continue;
      if (!this.isActive(path.id, sw)) continue;

      this.sampleFrame(path.id, sw, _scratchFrameCand);

      // Candidate edge lanes: -1 (-LANE_SPACING) and +1 (+LANE_SPACING)
      _scratchPtLeft.copy(_scratchFrameCand.pos).addScaledVector(_scratchFrameCand.side, -LANE_SPACING);
      _scratchPtRight.copy(_scratchFrameCand.pos).addScaledVector(_scratchFrameCand.side, LANE_SPACING);

      const dLeft = Math.hypot(_scratchPtLeft.x - worldPos.x, _scratchPtLeft.z - worldPos.z);
      const dRight = Math.hypot(_scratchPtRight.x - worldPos.x, _scratchPtRight.z - worldPos.z);

      const chooseLeft = dLeft <= dRight;
      const targetPt = chooseLeft ? _scratchPtLeft : _scratchPtRight;
      const horizDist = chooseLeft ? dLeft : dRight;
      const laneIndex: -1 | 1 = chooseLeft ? -1 : 1;
      const laneX = laneIndex * LANE_SPACING;
      const dy = targetPt.y - worldPos.y;

      if (horizDist > 9.0 || Math.abs(dy) > 6.0) continue;

      // Ensure candidate edge actually lies on the requested hop side
      const dx = targetPt.x - worldPos.x;
      const dz = targetPt.z - worldPos.z;
      const dot = dx * _scratchHopDir.x + dz * _scratchHopDir.z;
      if (dot <= 0.5) continue;

      if (horizDist < out.horizDist) {
        out.found = true;
        out.trackId = path.id;
        out.laneIndex = laneIndex;
        out.laneX = laneX;
        out.dy = dy;
        out.horizDist = horizDist;
      }
    }
  }

  private isNearBranchSeam(s: number): boolean {
    const sw = this.wrapS(s);
    for (let i = 1; i < this.paths.length; i++) {
      const b = this.paths[i];
      if (Math.abs(sw - b.sStart) < 14 || Math.abs(sw - b.sEnd) < 14) {
        return true;
      }
    }
    return false;
  }

  private addObstacle(
    trackId: number,
    s: number,
    lane: -1 | 0 | 1,
    type: ObstacleType,
    halfLen: number,
    halfWidth: number,
    hp: number
  ): void {
    const laneX = lane * LANE_SPACING;
    this.sampleFrame(trackId, s, _scratchFrameCand);
    _scratchPtLeft.copy(_scratchFrameCand.pos).addScaledVector(_scratchFrameCand.side, laneX);

    // Basis: X = left (-side), Y = up, Z = tan
    _scratchBasisX.copy(_scratchFrameCand.side).multiplyScalar(-1);
    const mat = new THREE.Matrix4().makeBasis(
      _scratchBasisX,
      _scratchFrameCand.up,
      _scratchFrameCand.tan
    );
    mat.setPosition(_scratchPtLeft);

    const obs: TrackObstacle = {
      id: this.obstacles.length,
      trackId,
      s,
      lane,
      laneX,
      type,
      halfLen,
      halfWidth,
      hp,
      maxHp: hp,
      alive: true,
      matrix: mat,
    };
    this.obstacles.push(obs);
    this.obstaclesByTrack[trackId].push(obs);
  }

  private addCoin(trackId: number, s: number, laneX: number, height: number): void {
    this.lanePoint(trackId, s, laneX, height, _scratchPtLeft, _scratchFrameCand);
    const coin: TrackCoin = {
      id: this.coins.length,
      trackId,
      s,
      laneX,
      height,
      alive: true,
      respawnAt: 0,
      worldPos: new THREE.Vector3().copy(_scratchPtLeft),
    };
    this.coins.push(coin);
    this.coinsByTrack[trackId].push(coin);
  }

  generateContent(seed = 1337): void {
    this.obstacles.length = 0;
    this.coins.length = 0;
    for (let i = 0; i < this.paths.length; i++) {
      this.obstaclesByTrack[i].length = 0;
      this.coinsByTrack[i].length = 0;
    }

    const rng = createRng(seed);

    for (let pIdx = 0; pIdx < this.paths.length; pIdx++) {
      const path = this.paths[pIdx];
      let s = path.id === 0 ? 80 : path.sStart + 40;
      const sLimit = path.sEnd - 20;

      while (s < sLimit) {
        if (!this.isNearBranchSeam(s)) {
          // Determine row pattern
          const roll = rng.next();
          // Track which lanes are blocked (wall/hazard) or have gantry/barrierLow
          const laneBlocked = [false, false, false];
          const laneHasLow = [false, false, false];
          const laneOccupied = [false, false, false];

          const pickLaneIdx = (): number => rng.int(0, 2);

          if (roll < 0.22) {
            // Low barrier in 1-2 lanes
            const count = rng.chance(0.45) ? 2 : 1;
            const first = pickLaneIdx();
            this.addObstacle(path.id, s, LANE_INDICES[first], 'barrierLow', 0.4, 1.05, 30);
            laneHasLow[first] = true;
            laneOccupied[first] = true;
            if (count === 2) {
              const second = (first + rng.int(1, 2)) % 3;
              this.addObstacle(path.id, s, LANE_INDICES[second], 'barrierLow', 0.4, 1.05, 30);
              laneHasLow[second] = true;
              laneOccupied[second] = true;
            }
          } else if (roll < 0.40) {
            // High gantry in 1-3 lanes (if 3, slide-required)
            const count = rng.chance(0.25) ? 3 : rng.chance(0.5) ? 2 : 1;
            const startIdx = pickLaneIdx();
            for (let k = 0; k < count; k++) {
              const li = (startIdx + k) % 3;
              if (!laneHasLow[li]) {
                this.addObstacle(path.id, s, LANE_INDICES[li], 'gantry', 0.35, 1.1, 30);
                laneOccupied[li] = true;
              }
            }
          } else if (roll < 0.54) {
            // Cover wall in 1 lane (leaves 2 free) + optional low barrier in another
            const wallLane = pickLaneIdx();
            this.addObstacle(path.id, s, LANE_INDICES[wallLane], 'wall', 0.45, 1.1, 9999);
            laneBlocked[wallLane] = true;
            laneOccupied[wallLane] = true;
            if (rng.chance(0.4)) {
              const other = (wallLane + 1) % 3;
              this.addObstacle(path.id, s, LANE_INDICES[other], 'barrierLow', 0.4, 1.05, 30);
              laneHasLow[other] = true;
              laneOccupied[other] = true;
            }
          } else if (roll < 0.68) {
            // Hazard strip 1 lane, 10m long
            const hazLane = pickLaneIdx();
            this.addObstacle(path.id, s, LANE_INDICES[hazLane], 'hazard', 5.0, 1.05, 9999);
            laneBlocked[hazLane] = true;
            laneOccupied[hazLane] = true;
          } else if (roll < 0.82) {
            // Ramp 1 lane + coin arc over it (8 coins on parabola peak 3.2m)
            const rampLane = pickLaneIdx();
            const laneX = LANE_INDICES[rampLane] * LANE_SPACING;
            this.addObstacle(path.id, s, LANE_INDICES[rampLane], 'ramp', 2.5, 1.1, 9999);
            laneOccupied[rampLane] = true;
            for (let c = 0; c < 8; c++) {
              const cs = s - 2 + c * 1.3;
              if (cs >= path.sStart + 5 && cs <= path.sEnd - 5) {
                const u = c / 7;
                const h = 0.8 + 4 * u * (1 - u) * 2.4;
                this.addCoin(path.id, cs, laneX, h);
              }
            }
          } else {
            // Boost pad 1 lane
            const boostLane = pickLaneIdx();
            this.addObstacle(path.id, s, LANE_INDICES[boostLane], 'boost', 3.0, 1.1, 9999);
            laneOccupied[boostLane] = true;
          }

          // Place a coin line (6 coins, 3.5m spacing) in a free lane 45% of rows (or when not a ramp row)
          if (roll >= 0.82 || (roll < 0.68 && rng.chance(0.55))) {
            const freeLanes: number[] = [];
            for (let li = 0; li < 3; li++) {
              if (!laneBlocked[li] && !laneOccupied[li]) {
                freeLanes.push(li);
              }
            }
            if (freeLanes.length > 0) {
              const chosen = freeLanes[rng.int(0, freeLanes.length - 1)];
              const laneX = LANE_INDICES[chosen] * LANE_SPACING;
              for (let c = 0; c < 6; c++) {
                const cs = s - 5 + c * 3.5;
                if (cs >= path.sStart + 10 && cs <= path.sEnd - 10 && !this.isNearBranchSeam(cs)) {
                  this.addCoin(path.id, cs, laneX, 0.9);
                }
              }
            }
          }
        }

        s += rng.range(22, 34);
      }

      // Sort per-track lists by s
      this.obstaclesByTrack[path.id].sort((a, b) => a.s - b.s);
      this.coinsByTrack[path.id].sort((a, b) => a.s - b.s);
    }

    // Keep _scratchMat referenced cleanly if needed
    void _scratchMat;
  }

  queryObstacleRange(trackId: number, sMin: number, sMax: number, out: IndexRange): void {
    const arr = this.obstaclesByTrack[trackId];
    if (!arr || arr.length === 0) {
      out.start = 0;
      out.end = 0;
      return;
    }
    out.start = lowerBoundObstacle(arr, sMin);
    out.end = upperBoundObstacle(arr, sMax);
  }

  queryCoinRange(trackId: number, sMin: number, sMax: number, out: IndexRange): void {
    const arr = this.coinsByTrack[trackId];
    if (!arr || arr.length === 0) {
      out.start = 0;
      out.end = 0;
      return;
    }
    out.start = lowerBoundCoin(arr, sMin);
    out.end = upperBoundCoin(arr, sMax);
  }
}

function lowerBoundObstacle(arr: readonly TrackObstacle[], sMin: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].s < sMin) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBoundObstacle(arr: readonly TrackObstacle[], sMax: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].s <= sMax) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function lowerBoundCoin(arr: readonly TrackCoin[], sMin: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].s < sMin) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBoundCoin(arr: readonly TrackCoin[], sMax: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid].s <= sMax) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
