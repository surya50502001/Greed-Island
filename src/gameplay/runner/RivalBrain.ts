import { CyborgRunner } from '../../entities/CyborgRunner';
import {
  CurvyTrackSystem,
  IndexRange,
  createHopTargetResult,
} from '../../track/CurvyTrackSystem';
import { LANE_INDICES, LANE_SPACING } from '../../track/trackLayout';
import { MAX_GEAR } from './constants';
import { SeededRng, createRng } from './rng';

const _obsRange: IndexRange = { start: 0, end: 0 };
const _coinRange: IndexRange = { start: 0, end: 0 };
const _hopProbe = createHopTargetResult();

export class RivalBrain {
  private readonly rng: SeededRng;
  private readonly fireReactionDelayTicks = 15; // 0.25s reaction delay
  private aimHoldTicks = 0;

  constructor(seed: number) {
    this.rng = createRng(seed);
  }

  think(
    runner: CyborgRunner,
    player: CyborgRunner,
    track: CurvyTrackSystem,
    tick: number
  ): void {
    if (runner.respawnTimer > 0 || runner.finished) {
      runner.intent.fireHeld = false;
      runner.intent.boostHeld = false;
      runner.intent.sprintHeld = false;
      return;
    }

    // Continuous rubber-banding & combat pacing every 9 ticks (~0.15s)
    const shouldDecide = (tick + runner.index * 2) % 9 === 0;
    if (shouldDecide) {
      this.makeTacticalDecision(runner, player, track);
    }

    // Combat aim & firing evaluation
    const dsAhead = player.s - runner.s;
    const isShooter = runner.archetype === 'chaser' || runner.archetype === 'sniper';
    const inFront = dsAhead > 6 && dsAhead < 45;
    if (isShooter && inFront && runner.trackId === player.trackId) {
      const latDiff = Math.abs(player.laneX - runner.laneX);
      if (latDiff < 3.0) {
        this.aimHoldTicks++;
        runner.intent.fireHeld = this.aimHoldTicks >= this.fireReactionDelayTicks;
      } else {
        this.aimHoldTicks = 0;
        runner.intent.fireHeld = false;
      }
    } else {
      this.aimHoldTicks = 0;
      runner.intent.fireHeld = false;
    }

    // Bruiser melee when close and adjacent
    if (
      runner.archetype === 'bruiser' &&
      Math.abs(dsAhead) < 3.0 &&
      Math.abs(player.laneX - runner.laneX) < 2.2 &&
      runner.trackId === player.trackId &&
      runner.meleeCooldownTimer <= 0
    ) {
      runner.intent.melee = true;
    }
  }

  private makeTacticalDecision(
    runner: CyborgRunner,
    player: CyborgRunner,
    track: CurvyTrackSystem
  ): void {
    const sw = track.wrapS(runner.s);
    const lookAhead = 18 + runner.speed * 0.9;

    // 1. Rubber-band gear + boost
    const deltaToPlayer = player.s - runner.s; // >0 means rival is behind
    let targetGear = 3;
    if (deltaToPlayer > 35) targetGear = MAX_GEAR;
    else if (deltaToPlayer > 12) targetGear = 4;
    else if (deltaToPlayer < -35) targetGear = 1;
    else if (deltaToPlayer < -15) targetGear = 2;

    if (runner.gear < targetGear) runner.intent.gearUp = true;
    else if (runner.gear > targetGear) runner.intent.gearDown = true;

    runner.intent.boostHeld = deltaToPlayer > 30 && runner.boost > 50;
    runner.intent.sprintHeld = deltaToPlayer > 8;

    // 2. Branch hop consideration at seams
    if (runner.trackId === 0 && !runner.hop.active) {
      const branchChance =
        runner.archetype === 'evader' || runner.archetype === 'sniper' ? 0.7 : 0.35;
      for (const dir of [-1, 1] as const) {
        if (runner.laneIndex === dir) {
          track.findHopTarget(0, runner.s, runner.pos, dir, _hopProbe);
          if (_hopProbe.found && this.rng.chance(branchChance)) {
            runner.intent.laneDir = dir;
            return;
          }
        }
      }
    }

    // 3. Look ahead on runner's track for obstacles
    const sMin = sw;
    const sMax = sw + lookAhead;
    track.queryObstacleRange(runner.trackId, sMin, sMax, _obsRange);
    const obsList = track.obstaclesByTrack[runner.trackId];

    // Evaluate lane danger scores
    const laneDanger = [0, 0, 0];
    let currentLaneBlockingType: string | null = null;

    for (let i = _obsRange.start; i < _obsRange.end; i++) {
      const obs = obsList[i];
      if (!obs.alive) continue;
      if (obs.type === 'boost') {
        laneDanger[obs.lane + 1] -= 0.4;
        continue;
      }
      if (obs.type === 'ramp') continue;
      const dist = obs.s - sw;
      const weight = 1 - Math.min(1, dist / lookAhead);
      const li = obs.lane + 1;
      if (obs.type === 'wall' || obs.type === 'hazard') {
        laneDanger[li] += 3.0 + weight;
      } else if (obs.type === 'barrierLow' || obs.type === 'gantry') {
        laneDanger[li] += 1.5 + weight;
      }
      if (obs.lane === runner.laneIndex && dist > 1 && dist < 16) {
        currentLaneBlockingType = obs.type;
      }
    }

    // Coin preference for evader
    if (runner.archetype === 'evader') {
      track.queryCoinRange(runner.trackId, sMin, sMax, _coinRange);
      const coins = track.coinsByTrack[runner.trackId];
      for (let i = _coinRange.start; i < _coinRange.end; i++) {
        if (!coins[i].alive) continue;
        const cLane = Math.round(coins[i].laneX / LANE_SPACING) + 1;
        if (cLane >= 0 && cLane <= 2) {
          laneDanger[cLane] -= 0.35;
        }
      }
    }

    // Chaser prefers player's lane when safe
    if (runner.archetype === 'chaser' && runner.trackId === player.trackId) {
      const pLane = player.laneIndex + 1;
      laneDanger[pLane] -= 0.6;
    }

    // Evade if player is right behind & firing
    const playerBehindClose =
      runner.s - player.s > 0 && runner.s - player.s < 8 && player.intent.fireHeld;
    if (playerBehindClose && runner.dodgeCooldownTimer <= 0 && this.rng.chance(0.45)) {
      runner.intent.dodge = true;
    }

    const curIdx = runner.laneIndex + 1;
    // Handle immediate obstacle in current lane
    if (currentLaneBlockingType === 'barrierLow' && runner.grounded && this.rng.chance(0.85)) {
      runner.intent.jump = true;
      return;
    }
    if (currentLaneBlockingType === 'gantry' && runner.slideTimer <= 0) {
      runner.intent.slide = true;
      return;
    }
    if (currentLaneBlockingType === 'hazard' && runner.grounded && this.rng.chance(0.35)) {
      runner.intent.jump = true;
    }

    // Choose best lane if current lane is risky or another lane is notably better
    let bestIdx = curIdx;
    let bestScore = laneDanger[curIdx];
    for (let li = 0; li < 3; li++) {
      if (laneDanger[li] + 0.35 < bestScore) {
        bestScore = laneDanger[li];
        bestIdx = li;
      }
    }

    if (bestIdx !== curIdx) {
      runner.intent.laneDir = bestIdx > curIdx ? 1 : -1;
    } else if (playerBehindClose) {
      const alt = curIdx === 0 ? 1 : curIdx === 2 ? -1 : this.rng.chance(0.5) ? 1 : -1;
      if (laneDanger[curIdx + alt] < 2.0) {
        runner.intent.laneDir = alt as -1 | 1;
      }
    }

    // Gadget usage
    if (runner.gadgetCooldown <= 0 && runner.hp < runner.stats.maxHp * 0.55) {
      runner.intent.gadget = true;
    }
    void LANE_INDICES;
  }
}

