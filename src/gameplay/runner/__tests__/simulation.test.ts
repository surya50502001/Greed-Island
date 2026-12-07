import { describe, expect, it } from 'vitest';
import { CurvyTrackSystem } from '../../../track/CurvyTrackSystem';
import { RunnerSimulation } from '../RunnerSimulation';
import { FIXED_DT, PROJECTILE_POOL_SIZE } from '../constants';

function driveScriptedRun(seed: number) {
  const track = new CurvyTrackSystem(1337);
  let localCoins = 0;
  const sim = new RunnerSimulation(track, {
    seed,
    rivals: 5,
    onLocalCredits: (d) => {
      localCoins += d;
    },
  });

  for (let t = 0; t < 1800; t++) {
    const local = sim.localRunner;
    local.intent.gearUp = t === 190 || t === 240 || t === 300;
    local.intent.boostHeld = t > 220 && t < 360;
    local.intent.fireHeld = t % 40 < 15;
    if (t === 400) local.intent.laneDir = 1;
    if (t === 550) local.intent.jump = true;
    if (t === 700) local.intent.slide = true;
    if (t === 850) local.intent.dodge = true;
    if (t === 950) local.intent.gadget = true;

    sim.tick(FIXED_DT);
    expect(sim.projectiles.activeCount).toBeLessThanOrEqual(PROJECTILE_POOL_SIZE);
  }

  return {
    hash: sim.computeStateHash(),
    runners: sim.runners.map((r) => ({ s: r.s, coins: r.coinsThisRun })),
    localCoins,
  };
}

describe('RunnerSimulation', () => {
  it('runs deterministically with identical hashes across runs and advances all runners', () => {
    const runA = driveScriptedRun(42);
    const runB = driveScriptedRun(42);

    expect(runA.hash).toBe(runB.hash);
    for (const r of runA.runners) {
      expect(r.s).toBeGreaterThan(300);
    }
  });

  it('collects coins for local runner and triggers credit callback', () => {
    const track = new CurvyTrackSystem(1337);
    let creditsEarned = 0;
    const sim = new RunnerSimulation(track, {
      seed: 99,
      rivals: 0,
      onLocalCredits: (delta) => {
        creditsEarned += delta;
      },
    });

    // Place local runner directly in front of first coin on main track after countdown
    const firstCoin = track.coinsByTrack[0][0];
    expect(firstCoin).toBeDefined();

    for (let t = 0; t < 200; t++) {
      sim.tick(FIXED_DT);
    }
    const local = sim.localRunner;
    local.s = firstCoin.s - 0.5;
    local.laneX = firstCoin.laneX;
    local.height = Math.max(0, firstCoin.height - 0.8);
    local.gear = 1;

    for (let t = 0; t < 15; t++) {
      sim.tick(FIXED_DT);
    }

    expect(local.coinsThisRun).toBeGreaterThanOrEqual(1);
    expect(creditsEarned).toBeGreaterThanOrEqual(1);
  });
});

