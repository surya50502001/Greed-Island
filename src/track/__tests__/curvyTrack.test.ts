import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CurvyTrackSystem, createTrackFrame } from '../CurvyTrackSystem';
import { DECK_WIDTH } from '../trackLayout';

describe('CurvyTrackSystem', () => {
  it('builds a closed curvy main circuit between 1200m and 2200m with orthonormal banked frames', () => {
    const track = new CurvyTrackSystem(1337);
    expect(track.length).toBeGreaterThan(1200);
    expect(track.length).toBeLessThan(2200);
    expect(track.paths.length).toBe(4);

    const frame = createTrackFrame();
    const worldUp = new THREE.Vector3(0, 1, 0);
    let sawBankedLeftTurn = false;

    for (let i = 0; i < 200; i++) {
      const s = (i / 200) * track.length;
      track.sampleFrame(0, s, frame);
      expect(frame.tan.length()).toBeCloseTo(1, 3);
      expect(frame.side.length()).toBeCloseTo(1, 3);
      expect(frame.up.length()).toBeCloseTo(1, 3);
      expect(Math.abs(frame.tan.dot(frame.side))).toBeLessThan(1e-3);
      expect(Math.abs(frame.tan.dot(frame.up))).toBeLessThan(1e-3);
      expect(Math.abs(frame.side.dot(frame.up))).toBeLessThan(1e-3);

      // Check left-turn curvature kappa > 0.004 produces side.y > 0 (right side raised)
      const main = track.paths[0];
      const idx = Math.floor(track.wrapS(s)) % main.count;
      const iPrev = (idx - 5 + main.count) % main.count;
      const iNext = (idx + 5) % main.count;
      const tPrev = new THREE.Vector3(
        main.tan[iPrev * 3],
        main.tan[iPrev * 3 + 1],
        main.tan[iPrev * 3 + 2]
      );
      const tNext = new THREE.Vector3(
        main.tan[iNext * 3],
        main.tan[iNext * 3 + 1],
        main.tan[iNext * 3 + 2]
      );
      const kappa = new THREE.Vector3().crossVectors(tPrev, tNext).dot(worldUp) / 10;
      if (kappa > 0.004 && Math.abs(frame.bank) > 0.02) {
        expect(frame.side.y).toBeGreaterThan(0);
        sawBankedLeftTurn = true;
      }
    }

    expect(sawBankedLeftTurn).toBe(true);
  });

  it('connects branches seamlessly at DECK_WIDTH and provides a corner-cut ratio > 1.02', () => {
    const track = new CurvyTrackSystem(1337);
    const fMain = createTrackFrame();
    const fBr = createTrackFrame();
    let maxMeanRatio = 0;

    for (let p = 1; p < track.paths.length; p++) {
      const br = track.paths[p];
      for (const sSeam of [br.sStart, br.sEnd]) {
        track.sampleFrame(0, sSeam, fMain);
        track.sampleFrame(br.id, sSeam, fBr);
        const horizDist = Math.hypot(fBr.pos.x - fMain.pos.x, fBr.pos.z - fMain.pos.z);
        expect(horizDist).toBeGreaterThan(DECK_WIDTH - 0.6);
        expect(horizDist).toBeLessThan(DECK_WIDTH + 0.6);
      }

      let sum = 0;
      for (let k = 0; k < br.count; k++) {
        sum += br.progressRatio[k];
      }
      const meanRatio = sum / br.count;
      if (meanRatio > maxMeanRatio) maxMeanRatio = meanRatio;
    }

    expect(maxMeanRatio).toBeGreaterThan(1.02);
  });

  it('generates deterministic obstacles leaving at least one passable lane and keeping seams clear', () => {
    const t1 = new CurvyTrackSystem(1337);
    const t2 = new CurvyTrackSystem(1337);

    expect(t1.obstacles.length).toBeGreaterThan(50);
    expect(t1.obstacles.length).toBe(t2.obstacles.length);
    for (let i = 0; i < t1.obstacles.length; i++) {
      expect(t1.obstacles[i].s).toBeCloseTo(t2.obstacles[i].s, 5);
      expect(t1.obstacles[i].lane).toBe(t2.obstacles[i].lane);
      expect(t1.obstacles[i].type).toBe(t2.obstacles[i].type);
    }

    // Verify no obstacles within 14m of branch seams and every row leaves >= 1 lane free of wall/hazard
    for (let p = 0; p < t1.paths.length; p++) {
      const list = t1.obstaclesByTrack[p];
      const byRow = new Map<number, Set<number>>();

      for (const obs of list) {
        for (let b = 1; b < t1.paths.length; b++) {
          const br = t1.paths[b];
          expect(Math.abs(obs.s - br.sStart)).toBeGreaterThanOrEqual(14 - 1e-4);
          expect(Math.abs(obs.s - br.sEnd)).toBeGreaterThanOrEqual(14 - 1e-4);
        }

        if (obs.type === 'wall' || obs.type === 'hazard') {
          const key = Math.round(obs.s * 10);
          let set = byRow.get(key);
          if (!set) {
            set = new Set<number>();
            byRow.set(key, set);
          }
          set.add(obs.lane);
        }
      }

      for (const blocked of byRow.values()) {
        expect(blocked.size).toBeLessThan(3);
      }
    }
  });
});

