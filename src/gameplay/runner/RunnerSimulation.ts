import * as THREE from 'three';
import { CYBORG_HEROES, RIVAL_RUNNERS, getHeroById } from '../../core/cyborgRoster';
import { CyborgRunner } from '../../entities/CyborgRunner';
import {
  DEFAULT_LOADOUT_IDS,
  ResolvedLoadout,
  resolveLoadoutFromIds,
} from '../../state/gearCatalog';
import {
  CurvyTrackSystem,
  IndexRange,
  createHopTargetResult,
  createTrackFrame,
} from '../../track/CurvyTrackSystem';
import { LANE_INDICES, LANE_SPACING } from '../../track/trackLayout';
import { ProjectilePool, segmentSphereHit } from './ProjectilePool';
import { RivalBrain } from './RivalBrain';
import {
  RunnerNetSnapshot,
  RunnerNetTransport,
  createEmptyNetSnapshot,
} from './RunnerNetHooks';
import {
  BARRIER_SMASH_CREDITS,
  COIN_RESPAWN_SECONDS,
  COUNTDOWN_SECONDS,
  DECEL_RATE,
  DODGE_DURATION,
  FIXED_DT,
  GEAR_ACCELS,
  GEAR_SHIFT_COOLDOWN,
  GEAR_TOP_SPEEDS,
  GRAVITY,
  HEAT_DECAY_PER_SEC,
  JUMP_VELOCITY,
  KO_CREDITS,
  LANE_CHANGE_SPEED,
  MAX_GEAR,
  MAX_SUBSTEPS,
  MELEE_COOLDOWN,
  MELEE_DAMAGE,
  MELEE_LATERAL_TOLERANCE,
  MELEE_RANGE_MAX,
  MELEE_RANGE_MIN,
  OVERHEAT_LOCKOUT_SEC,
  RACE_LAPS,
  RAMP_LAUNCH_VELOCITY,
  RESPAWN_DURATION,
  SIM_EVENT_POOL_SIZE,
  SLIDE_DURATION,
  SPRINT_SPEED_MULT,
  STAGGER_DURATION,
  STUN_DURATION,
} from './constants';
import { SeededRng, createRng } from './rng';

export type SimEventType =
  | 'coin'
  | 'hit'
  | 'ko'
  | 'barrierBroken'
  | 'muzzle'
  | 'impact'
  | 'mine'
  | 'boostPad'
  | 'lap'
  | 'finish';

export interface SimEvent {
  type: SimEventType;
  runnerIndex: number;
  value: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface RunnerSimulationOptions {
  seed?: number;
  rivals?: number;
  localHeroId?: string;
  localLoadout?: ResolvedLoadout;
  netTransport?: RunnerNetTransport | null;
  onLocalCredits?: (delta: number) => void;
}

const _frameA = createTrackFrame();
const _frameB = createTrackFrame();
const _hopRes = createHopTargetResult();
const _obsRange: IndexRange = { start: 0, end: 0 };
const _coinRange: IndexRange = { start: 0, end: 0 };
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecLeft = new THREE.Vector3();
const _matBasis = new THREE.Matrix4();

export class RunnerSimulation {
  readonly track: CurvyTrackSystem;
  readonly runners: CyborgRunner[] = [];
  readonly projectiles = new ProjectilePool();
  readonly events: SimEvent[] = [];
  eventCount = 0;

  private readonly brains: RivalBrain[] = [];
  private readonly remoteBuffers = new Map<number, RunnerNetSnapshot>();
  private readonly netTransport: RunnerNetTransport | null;
  private readonly netUnsubscribe: (() => void) | null = null;
  private readonly onLocalCredits?: (delta: number) => void;
  private readonly outSnapshot: RunnerNetSnapshot = createEmptyNetSnapshot();
  private rng: SeededRng;

  tickCount = 0;
  accumulator = 0;
  alpha = 0;
  paused = false;

  countdown = COUNTDOWN_SECONDS;
  raceTime = 0;
  raceOver = false;
  postFinishTimer = 0;

  private readonly rankOrder: number[] = [];

  constructor(track: CurvyTrackSystem, opts: RunnerSimulationOptions = {}) {
    this.track = track;
    const seed = opts.seed ?? 42;
    this.rng = createRng(seed);
    this.netTransport = opts.netTransport ?? null;
    this.onLocalCredits = opts.onLocalCredits;

    for (let i = 0; i < SIM_EVENT_POOL_SIZE; i++) {
      this.events.push({
        type: 'coin',
        runnerIndex: 0,
        value: 0,
        x: 0,
        y: 0,
        z: 0,
        dx: 0,
        dy: 1,
        dz: 0,
      });
    }

    const heroDef = getHeroById(opts.localHeroId ?? CYBORG_HEROES[0].id);
    const localLoadout = opts.localLoadout ?? resolveLoadoutFromIds(DEFAULT_LOADOUT_IDS);

    this.runners.push(
      new CyborgRunner({
        index: 0,
        def: heroDef,
        isRival: false,
        controlSource: 'local',
        loadout: localLoadout,
      })
    );

    const rivalCount = Math.min(opts.rivals ?? 5, RIVAL_RUNNERS.length);
    for (let i = 0; i < rivalCount; i++) {
      const rDef = RIVAL_RUNNERS[i];
      const rLoadout = resolveLoadoutFromIds({
        ...DEFAULT_LOADOUT_IDS,
        weapon: rDef.weaponId,
      });
      this.runners.push(
        new CyborgRunner({
          index: i + 1,
          def: rDef,
          isRival: true,
          archetype: rDef.archetype,
          controlSource: 'ai',
          loadout: rLoadout,
        })
      );
      this.brains.push(new RivalBrain(seed + 101 * (i + 1)));
    }

    for (let i = 0; i < this.runners.length; i++) {
      this.rankOrder.push(i);
    }

    if (this.netTransport) {
      this.netUnsubscribe = this.netTransport.onRemote((snap) => {
        this.applyRemoteSnapshot(snap);
      });
    }

    this.reset(seed);
  }

  get localRunner(): CyborgRunner {
    return this.runners[0];
  }

  setLocalHero(heroId: string, loadout: ResolvedLoadout): void {
    const def = getHeroById(heroId);
    this.runners[0].applyHeroAndLoadout(def, loadout);
  }

  setLocalLoadout(loadout: ResolvedLoadout): void {
    this.runners[0].applyLoadoutOnly(loadout);
  }

  reset(seed = 42): void {
    this.rng = createRng(seed);
    this.tickCount = 0;
    this.accumulator = 0;
    this.alpha = 0;
    this.countdown = COUNTDOWN_SECONDS;
    this.raceTime = 0;
    this.raceOver = false;
    this.postFinishTimer = 0;
    this.eventCount = 0;
    this.projectiles.clear();
    this.remoteBuffers.clear();

    // Reset track obstacles & coins
    for (let i = 0; i < this.track.obstacles.length; i++) {
      const obs = this.track.obstacles[i];
      obs.alive = true;
      obs.hp = obs.maxHp;
    }
    for (let i = 0; i < this.track.coins.length; i++) {
      const coin = this.track.coins[i];
      coin.alive = true;
      coin.respawnAt = 0;
    }

    // Stagger grid positions cleanly at s = 8..16
    for (let i = 0; i < this.runners.length; i++) {
      const row = Math.floor(i / 3);
      const col = i % 3;
      const laneIdx = LANE_INDICES[col];
      const sStart = 16 - row * 5;
      const r = this.runners[i];
      r.resetForRace(sStart, laneIdx, laneIdx * LANE_SPACING);
      this.syncRunnerWorldPose(r, true);
    }
    this.updateRankings();
  }

  private pushEvent(
    type: SimEventType,
    runnerIndex: number,
    value: number,
    x: number,
    y: number,
    z: number,
    dx = 0,
    dy = 1,
    dz = 0
  ): void {
    if (this.eventCount >= SIM_EVENT_POOL_SIZE) return;
    const ev = this.events[this.eventCount++];
    ev.type = type;
    ev.runnerIndex = runnerIndex;
    ev.value = value;
    ev.x = x;
    ev.y = y;
    ev.z = z;
    ev.dx = dx;
    ev.dy = dy;
    ev.dz = dz;
  }

  clearEvents(): void {
    this.eventCount = 0;
  }

  step(frameDt: number): void {
    if (this.paused) return;
    const clamped = frameDt > 0.1 ? 0.1 : frameDt < 0 ? 0 : frameDt;
    this.accumulator += clamped;

    let substeps = 0;
    while (this.accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
      this.tick(FIXED_DT);
      this.accumulator -= FIXED_DT;
      substeps++;
    }
    if (substeps === MAX_SUBSTEPS && this.accumulator > FIXED_DT) {
      this.accumulator = FIXED_DT;
    }
    this.alpha = this.accumulator / FIXED_DT;
  }

  tick(dt = FIXED_DT): void {
    this.tickCount++;

    if (this.countdown > 0) {
      this.countdown = Math.max(0, this.countdown - dt);
      for (let i = 0; i < this.runners.length; i++) {
        this.syncRunnerWorldPose(this.runners[i], true);
      }
      return;
    }

    this.raceTime += dt;

    // Coin respawns
    const coins = this.track.coins;
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (!c.alive && c.respawnAt > 0 && this.raceTime >= c.respawnAt) {
        c.alive = true;
        c.respawnAt = 0;
      }
    }

    // AI decisions
    const local = this.runners[0];
    for (let i = 1; i < this.runners.length; i++) {
      const r = this.runners[i];
      if (r.controlSource === 'ai') {
        this.brains[i - 1]?.think(r, local, this.track, this.tickCount);
      }
    }

    // Update runners
    for (let i = 0; i < this.runners.length; i++) {
      const r = this.runners[i];
      if (r.controlSource === 'remote') {
        this.stepRemoteRunner(r, dt);
      } else {
        this.stepRunner(r, dt);
      }
    }

    // Update projectiles & mines
    this.stepProjectiles(dt);
    this.stepMines(dt);

    // Update race progress / rankings
    this.updateRankings();

    if (local.finished && !this.raceOver) {
      this.postFinishTimer += dt;
      let allDone = true;
      for (let i = 0; i < this.runners.length; i++) {
        if (!this.runners[i].finished) {
          allDone = false;
          break;
        }
      }
      if (allDone || this.postFinishTimer >= 20) {
        this.raceOver = true;
      }
    }

    // Publish local snapshot every 3 ticks if transport connected
    if (this.netTransport && this.tickCount % 3 === 0) {
      this.writeSnapshot(0, this.outSnapshot);
      this.netTransport.sendLocal(this.outSnapshot);
    }
  }

  private stepRunner(r: CyborgRunner, dt: number): void {
    // 1. Decay timers
    if (r.fireCooldown > 0) r.fireCooldown = Math.max(0, r.fireCooldown - dt);
    if (r.gadgetCooldown > 0) r.gadgetCooldown = Math.max(0, r.gadgetCooldown - dt);
    if (r.meleeTimer > 0) r.meleeTimer = Math.max(0, r.meleeTimer - dt);
    if (r.meleeCooldownTimer > 0) r.meleeCooldownTimer = Math.max(0, r.meleeCooldownTimer - dt);
    if (r.dodgeTimer > 0) r.dodgeTimer = Math.max(0, r.dodgeTimer - dt);
    if (r.dodgeCooldownTimer > 0) r.dodgeCooldownTimer = Math.max(0, r.dodgeCooldownTimer - dt);
    if (r.slideTimer > 0) r.slideTimer = Math.max(0, r.slideTimer - dt);
    if (r.staggerTimer > 0) r.staggerTimer = Math.max(0, r.staggerTimer - dt);
    if (r.stunTimer > 0) r.stunTimer = Math.max(0, r.stunTimer - dt);
    if (r.invulnTimer > 0) r.invulnTimer = Math.max(0, r.invulnTimer - dt);
    if (r.shiftCooldownTimer > 0) r.shiftCooldownTimer = Math.max(0, r.shiftCooldownTimer - dt);
    if (r.dashTimer > 0) {
      r.dashTimer = Math.max(0, r.dashTimer - dt);
      if (r.dashTimer === 0) r.dashSpeedBonus = 0;
    }

    if (r.overshieldTimer > 0) {
      r.overshieldTimer = Math.max(0, r.overshieldTimer - dt);
      if (r.overshieldTimer === 0) r.overshield = 0;
    }

    // Weapon heat & overheat lockout
    if (r.overheated) {
      r.overheatTimer -= dt;
      r.heat = Math.max(0, r.heat - HEAT_DECAY_PER_SEC * 1.3 * dt);
      if (r.overheatTimer <= 0) {
        r.overheated = false;
        r.overheatTimer = 0;
      }
    } else if (!r.intent.fireHeld && r.heat > 0) {
      r.heat = Math.max(0, r.heat - HEAT_DECAY_PER_SEC * dt);
    }

    // Respawn handling
    if (r.respawnTimer > 0) {
      r.respawnTimer = Math.max(0, r.respawnTimer - dt);
      r.speed = 0;
      r.clearIntentEdgeFlags();
      if (r.respawnTimer === 0) {
        r.hp = r.stats.maxHp;
        r.shield = r.stats.maxShield;
        r.speed = 10;
        r.height = 0;
        r.vy = 0;
        r.grounded = true;
        r.invulnTimer = 1.5;
      }
      this.syncRunnerWorldPose(r, false);
      return;
    }

    // Finished autopilot coast
    if (r.finished) {
      r.speed = Math.max(12, r.speed * 0.985);
      this.track.sampleFrame(r.trackId, r.s, _frameA);
      r.s += r.speed * dt * _frameA.ratio;
      r.clearIntentEdgeFlags();
      this.syncRunnerWorldPose(r, false);
      return;
    }

    const intent = r.intent;

    // 2. Gear shifting & speed
    if (r.shiftCooldownTimer <= 0) {
      if (intent.gearUp && r.gear < MAX_GEAR) {
        r.gear++;
        r.shiftCooldownTimer = GEAR_SHIFT_COOLDOWN;
      } else if (intent.gearDown && r.gear > 0) {
        r.gear--;
        r.shiftCooldownTimer = GEAR_SHIFT_COOLDOWN;
      }
    }

    const isStunned = r.stunTimer > 0;
    const isStaggered = r.staggerTimer > 0;
    const boosting = !isStunned && intent.boostHeld && r.boost > 1;
    let targetTop = GEAR_TOP_SPEEDS[r.gear] * r.stats.topSpeed;
    if (intent.sprintHeld) {
      targetTop *= SPRINT_SPEED_MULT;
    }
    if (boosting) {
      targetTop += r.stats.thruster.boostBonus;
      r.boost = Math.max(0, r.boost - r.stats.thruster.drainPerSec * dt);
    } else {
      r.boost = Math.min(100, r.boost + r.stats.thruster.regenPerSec * dt);
    }
    if (r.dashTimer > 0) {
      targetTop += r.dashSpeedBonus;
    }
    if (isStunned) {
      targetTop *= 0.35;
    } else if (isStaggered) {
      targetTop *= 0.65;
    }

    const accel =
      (GEAR_ACCELS[r.gear] * r.stats.accel + (boosting ? r.stats.thruster.boostAccel : 0)) *
      (r.dashTimer > 0 ? 2.8 : 1);

    if (r.speed < targetTop) {
      r.speed = Math.min(targetTop, r.speed + accel * dt);
    } else if (r.speed > targetTop) {
      r.speed = Math.max(targetTop, r.speed - DECEL_RATE * dt);
    }

    // 3. Lane change & track hopping
    if (!isStunned && intent.laneDir !== 0 && !r.hop.active) {
      const nextLane = r.laneIndex + intent.laneDir;
      if (nextLane >= -1 && nextLane <= 1) {
        r.laneIndex = nextLane as -1 | 0 | 1;
      } else {
        this.track.findHopTarget(r.trackId, r.s, r.pos, intent.laneDir, _hopRes);
        if (_hopRes.found) {
          this.startHop(r, _hopRes.trackId, _hopRes.laneIndex, _hopRes.laneX, _hopRes.dy, _hopRes.horizDist);
        }
      }
    }

    // Dodge action
    if (!isStunned && intent.dodge && r.dodgeCooldownTimer <= 0 && r.dodgeTimer <= 0) {
      r.dodgeTimer = DODGE_DURATION;
      r.dodgeCooldownTimer = 1.4 * r.stats.dodgeCooldown;
      r.invulnTimer = Math.max(r.invulnTimer, DODGE_DURATION);
      const dir = intent.laneDir !== 0 ? intent.laneDir : r.laneIndex === 1 ? -1 : r.laneIndex === -1 ? 1 : 1;
      r.dodgeDir = dir;
      if (!r.hop.active) {
        const nextLane = r.laneIndex + dir;
        if (nextLane >= -1 && nextLane <= 1) {
          r.laneIndex = nextLane as -1 | 0 | 1;
        }
      }
    }

    const desiredLaneX = r.laneIndex * LANE_SPACING;
    const prevLaneX = r.laneX;
    if (!r.hop.active) {
      const dx = desiredLaneX - r.laneX;
      const stepX = LANE_CHANGE_SPEED * r.stats.handling * (r.dodgeTimer > 0 ? 1.55 : 1) * dt;
      if (Math.abs(dx) <= stepX) {
        r.laneX = desiredLaneX;
      } else {
        r.laneX += Math.sign(dx) * stepX;
      }
    }
    r.lateralVel = (r.laneX - prevLaneX) / dt;

    // 4. Forward progress along track
    const prevLap = Math.floor(r.s / this.track.length);
    this.track.sampleFrame(r.trackId, r.s, _frameA);
    r.s += r.speed * dt * _frameA.ratio;
    const newLap = Math.floor(r.s / this.track.length);

    if (newLap > prevLap && newLap > 0) {
      this.pushEvent('lap', r.index, newLap + 1, r.pos.x, r.pos.y, r.pos.z);
      if (newLap >= RACE_LAPS && !r.finished) {
        r.finished = true;
        r.finishTime = this.raceTime;
        this.pushEvent('finish', r.index, r.place, r.pos.x, r.pos.y, r.pos.z);
      }
    }

    // Forced merge near branch exit
    if (r.trackId !== 0 && !r.hop.active) {
      const path = this.track.paths[r.trackId];
      const sw = this.track.wrapS(r.s);
      if (sw >= path.sEnd - 8 || sw < path.sStart - 2) {
        const targetLaneIdx: -1 | 1 = path.sideSign > 0 ? 1 : -1;
        this.startHop(r, 0, targetLaneIdx, targetLaneIdx * LANE_SPACING, 0, 5);
      }
    }

    // Advance active hop
    if (r.hop.active) {
      r.hop.t += dt / r.hop.dur;
      if (r.hop.t >= 1) {
        r.hop.active = false;
        r.trackId = r.hop.toTrack;
        r.laneIndex = r.hop.toLaneIndex;
        r.laneX = r.hop.toX;
      }
    }

    // 5. Vertical jump / slide / gravity
    if (!isStunned && intent.jump && r.grounded) {
      r.vy = JUMP_VELOCITY;
      r.grounded = false;
      r.slideTimer = 0;
    }
    if (!isStunned && intent.slide) {
      r.slideTimer = SLIDE_DURATION;
      if (!r.grounded && r.vy > -20) {
        r.vy = -20; // fast slam cancel
      }
    }

    if (!r.grounded || r.vy !== 0) {
      r.vy += GRAVITY * dt;
      r.height += r.vy * dt;
      if (r.height <= 0) {
        r.height = 0;
        r.vy = 0;
        r.grounded = true;
      }
    }

    // 6. Track obstacles & coin interactions (skip during mid-air cross-track hop)
    if (!r.hop.active) {
      this.resolveTrackCollisions(r, dt, boosting);
    }

    // 7. Combat: fire, melee, gadget
    if (!isStunned && !r.finished) {
      if (intent.fireHeld && !r.overheated && r.fireCooldown <= 0) {
        this.fireWeapon(r);
      }
      if (intent.melee && r.meleeCooldownTimer <= 0) {
        this.performMelee(r);
      }
      if (intent.gadget && r.gadgetCooldown <= 0) {
        this.activateGadget(r);
      }
    }

    // 8. Check KO
    if (r.hp <= 0 && r.respawnTimer <= 0) {
      this.handleKO(r);
    }

    r.clearIntentEdgeFlags();
    this.syncRunnerWorldPose(r, false);
  }

  private startHop(
    r: CyborgRunner,
    toTrack: number,
    toLaneIndex: -1 | 0 | 1,
    toX: number,
    dy: number,
    horizDist: number
  ): void {
    const isFlush = Math.abs(dy) < 0.5 && horizDist < 4.5;
    r.hop.active = true;
    r.hop.fromTrack = r.trackId;
    r.hop.toTrack = toTrack;
    r.hop.t = 0;
    r.hop.dur = isFlush ? 0.22 : 0.5;
    r.hop.fromX = r.laneX;
    r.hop.toX = toX;
    r.hop.toLaneIndex = toLaneIndex;
    r.hop.arc = isFlush ? 0.6 : 2.2 + Math.max(0, dy);
  }

  private resolveTrackCollisions(r: CyborgRunner, dt: number, boosting: boolean): void {
    const sw = this.track.wrapS(r.s);
    this.track.queryObstacleRange(r.trackId, sw - 6, sw + 6, _obsRange);
    const obsList = this.track.obstaclesByTrack[r.trackId];

    for (let i = _obsRange.start; i < _obsRange.end; i++) {
      const obs = obsList[i];
      if (!obs.alive) continue;

      const ds = Math.abs(sw - obs.s);
      const dx = Math.abs(r.laneX - obs.laneX);
      if (ds >= obs.halfLen + 0.4 || dx >= obs.halfWidth + 0.45) continue;

      if (obs.type === 'ramp') {
        if (r.grounded && r.vy <= 2) {
          r.vy = RAMP_LAUNCH_VELOCITY;
          r.grounded = false;
        }
        continue;
      }

      if (obs.type === 'boost') {
        r.speed = Math.min(GEAR_TOP_SPEEDS[MAX_GEAR] + 18, r.speed + 28 * dt);
        r.boost = Math.min(100, r.boost + 45 * dt);
        if (this.tickCount % 12 === 0) {
          this.pushEvent('boostPad', r.index, 1, r.pos.x, r.pos.y, r.pos.z);
        }
        continue;
      }

      if (obs.type === 'hazard') {
        if (r.grounded && r.invulnTimer <= 0 && r.dodgeTimer <= 0) {
          r.takeDamage(30 * dt, -1);
        }
        continue;
      }

      // Physical barriers
      let cleared = false;
      if (obs.type === 'barrierLow' && r.height > 0.9) cleared = true;
      if (obs.type === 'gantry' && (r.slideTimer > 0 || r.height > 1.85)) cleared = true;
      if (cleared) continue;

      if (boosting && (obs.type === 'barrierLow' || obs.type === 'gantry')) {
        obs.alive = false;
        obs.hp = 0;
        this.pushEvent('barrierBroken', r.index, obs.id, obs.matrix.elements[12], obs.matrix.elements[13] + 0.6, obs.matrix.elements[14]);
        if (r.index === 0) {
          this.onLocalCredits?.(BARRIER_SMASH_CREDITS);
        }
        continue;
      }

      if (r.invulnTimer <= 0 && r.dodgeTimer <= 0) {
        r.takeDamage(15, -1);
        r.speed *= 0.45;
        if (r.gear > 0) r.gear--;
        r.staggerTimer = STAGGER_DURATION;
        r.invulnTimer = 0.65;
        this.pushEvent('hit', r.index, 15, r.pos.x, r.pos.y + 1.0, r.pos.z);
        if (obs.type === 'barrierLow' || obs.type === 'gantry') {
          obs.alive = false;
          obs.hp = 0;
          this.pushEvent('barrierBroken', r.index, obs.id, obs.matrix.elements[12], obs.matrix.elements[13] + 0.6, obs.matrix.elements[14]);
        }
      }
    }

    // Coin collection
    this.track.queryCoinRange(r.trackId, sw - 2, sw + 2, _coinRange);
    const coinList = this.track.coinsByTrack[r.trackId];
    for (let i = _coinRange.start; i < _coinRange.end; i++) {
      const coin = coinList[i];
      if (!coin.alive) continue;
      if (
        Math.abs(sw - coin.s) < 1.1 &&
        Math.abs(r.laneX - coin.laneX) < 1.0 &&
        Math.abs(r.height + 1.0 - coin.height) < 1.3
      ) {
        coin.alive = false;
        coin.respawnAt = this.raceTime + COIN_RESPAWN_SECONDS;
        r.coinsThisRun++;
        this.pushEvent('coin', r.index, coin.id, coin.worldPos.x, coin.worldPos.y, coin.worldPos.z);
        if (r.index === 0) {
          this.onLocalCredits?.(1);
        }
      }
    }
  }

  private fireWeapon(r: CyborgRunner): void {
    const w = r.stats.weapon;
    r.fireCooldown = 1 / w.fireRate;
    r.heat = Math.min(100, r.heat + w.heatPerShot);
    if (r.heat >= 100) {
      r.overheated = true;
      r.overheatTimer = OVERHEAT_LOCKOUT_SEC;
    }

    // Muzzle world origin: pos + up*1.35 + forward*0.8 - side*0.28
    _vecA
      .copy(r.pos)
      .addScaledVector(r.up, r.slideTimer > 0 ? 0.7 : 1.32)
      .addScaledVector(r.forward, 0.85)
      .addScaledVector(r.side, 0.25);

    this.pushEvent(
      'muzzle',
      r.index,
      0,
      _vecA.x,
      _vecA.y,
      _vecA.z,
      r.forward.x,
      r.forward.y,
      r.forward.z
    );

    const spreadMult = r.isRival ? 1.6 : 1.0;
    const sw = this.track.wrapS(r.s);

    for (let p = 0; p < w.pellets; p++) {
      const sx = (this.rng.next() - 0.5) * 2 * w.spread * spreadMult;
      const sy = (this.rng.next() - 0.5) * 2 * w.spread * spreadMult;
      _vecB
        .copy(r.forward)
        .addScaledVector(r.side, sx)
        .addScaledVector(r.up, sy)
        .normalize();

      const vx = _vecB.x * w.projSpeed + r.forward.x * r.speed;
      const vy = _vecB.y * w.projSpeed + r.forward.y * r.speed;
      const vz = _vecB.z * w.projSpeed + r.forward.z * r.speed;

      this.projectiles.spawnProjectile(
        r.index,
        _vecA.x,
        _vecA.y,
        _vecA.z,
        vx,
        vy,
        vz,
        w.damage,
        w.pierce,
        r.trackId,
        sw,
        w.tracerColor
      );
    }
  }

  private performMelee(r: CyborgRunner): void {
    r.meleeTimer = 0.28;
    r.meleeCooldownTimer = MELEE_COOLDOWN;

    // Check rivals in range
    for (let i = 0; i < this.runners.length; i++) {
      if (i === r.index) continue;
      const other = this.runners[i];
      if (other.respawnTimer > 0 || other.trackId !== r.trackId) continue;
      const ds = other.s - r.s;
      const dx = Math.abs(other.laneX - r.laneX);
      if (ds >= MELEE_RANGE_MIN && ds <= MELEE_RANGE_MAX && dx <= MELEE_LATERAL_TOLERANCE) {
        if (other.takeDamage(MELEE_DAMAGE, r.index)) {
          other.staggerTimer = 0.8;
          other.speed *= 0.4;
          this.pushEvent('hit', other.index, MELEE_DAMAGE, other.pos.x, other.pos.y + 1.1, other.pos.z);
          if (other.hp <= 0 && other.respawnTimer <= 0) {
            this.handleKO(other);
          }
        }
      }
    }

    // Smash destructible obstacle within 4m ahead in same lane
    const sw = this.track.wrapS(r.s);
    this.track.queryObstacleRange(r.trackId, sw - 0.5, sw + 4.5, _obsRange);
    const obsList = this.track.obstaclesByTrack[r.trackId];
    for (let i = _obsRange.start; i < _obsRange.end; i++) {
      const obs = obsList[i];
      if (!obs.alive) continue;
      if (obs.type !== 'barrierLow' && obs.type !== 'gantry') continue;
      if (Math.abs(obs.laneX - r.laneX) <= obs.halfWidth + 0.5) {
        obs.alive = false;
        obs.hp = 0;
        this.pushEvent('barrierBroken', r.index, obs.id, obs.matrix.elements[12], obs.matrix.elements[13] + 0.6, obs.matrix.elements[14]);
        if (r.index === 0) {
          this.onLocalCredits?.(BARRIER_SMASH_CREDITS);
        }
      }
    }
  }

  private activateGadget(r: CyborgRunner): void {
    const g = r.stats.gadget;
    r.gadgetCooldown = g.cooldown;

    if (g.id === 'emp-mine') {
      const sw = this.track.wrapS(r.s - 2);
      this.track.lanePoint(r.trackId, sw, r.laneX, 0.05, _vecA, _frameA);
      this.projectiles.spawnMine(r.index, r.trackId, sw, r.laneX, _vecA, _frameA.up);
      this.pushEvent('mine', r.index, 0, _vecA.x, _vecA.y, _vecA.z);
    } else if (g.id === 'aegis-shield') {
      r.overshield = g.overshieldAmount;
      r.overshieldTimer = g.overshieldDuration;
    } else if (g.id === 'grapple-dash') {
      r.dashTimer = 0.3;
      r.dashSpeedBonus = g.dashDistance / 0.3;
      r.invulnTimer = Math.max(r.invulnTimer, 0.35);
    }
  }

  private stepProjectiles(dt: number): void {
    const items = this.projectiles.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.alive) continue;

      p.prevPos.copy(p.pos);
      p.pos.addScaledVector(p.vel, dt);
      const speedMag = p.vel.length();
      p.sApprox = this.track.wrapS(p.sApprox + speedMag * dt * 0.85);
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        this.projectiles.activeCount--;
        continue;
      }

      // Hit test vs runners
      let consumed = false;
      for (let rIdx = 0; rIdx < this.runners.length; rIdx++) {
        if (rIdx === p.ownerIndex || rIdx === p.lastHitRunner) continue;
        const target = this.runners[rIdx];
        if (target.respawnTimer > 0 || target.invulnTimer > 0 || target.dodgeTimer > 0) continue;

        _vecC.copy(target.pos).addScaledVector(target.up, target.slideTimer > 0 ? 0.6 : 1.1);
        if (segmentSphereHit(p.prevPos, p.pos, _vecC, 0.8)) {
          if (target.takeDamage(p.damage, p.ownerIndex)) {
            this.pushEvent('impact', p.ownerIndex, p.damage, p.pos.x, p.pos.y, p.pos.z);
            this.pushEvent('hit', target.index, p.damage, _vecC.x, _vecC.y, _vecC.z);
            if (target.hp <= 0 && target.respawnTimer <= 0) {
              this.handleKO(target);
            }
          }
          p.lastHitRunner = rIdx;
          if (!p.pierce) {
            p.alive = false;
            this.projectiles.activeCount--;
            consumed = true;
            break;
          }
        }
      }
      if (consumed) continue;

      // Hit test vs destructible / solid obstacles on track
      this.track.queryObstacleRange(p.trackId, p.sApprox - 4, p.sApprox + 4, _obsRange);
      const obsList = this.track.obstaclesByTrack[p.trackId];
      for (let o = _obsRange.start; o < _obsRange.end; o++) {
        const obs = obsList[o];
        if (!obs.alive) continue;
        if (obs.type !== 'wall' && obs.type !== 'barrierLow' && obs.type !== 'gantry') continue;
        _vecC.set(obs.matrix.elements[12], obs.matrix.elements[13] + 0.9, obs.matrix.elements[14]);
        if (segmentSphereHit(p.prevPos, p.pos, _vecC, 1.15)) {
          if (obs.type !== 'wall') {
            obs.hp -= p.damage;
            if (obs.hp <= 0) {
              obs.alive = false;
              this.pushEvent('barrierBroken', p.ownerIndex, obs.id, _vecC.x, _vecC.y, _vecC.z);
              if (p.ownerIndex === 0) {
                this.onLocalCredits?.(BARRIER_SMASH_CREDITS);
              }
            }
          }
          this.pushEvent('impact', p.ownerIndex, 0, p.pos.x, p.pos.y, p.pos.z);
          p.alive = false;
          this.projectiles.activeCount--;
          break;
        }
      }
    }
  }

  private stepMines(dt: number): void {
    const mines = this.projectiles.mines;
    for (let i = 0; i < mines.length; i++) {
      const m = mines[i];
      if (!m.alive) continue;
      m.life -= dt;
      if (m.life <= 0) {
        m.alive = false;
        continue;
      }

      for (let rIdx = 0; rIdx < this.runners.length; rIdx++) {
        if (rIdx === m.ownerIndex) continue;
        const target = this.runners[rIdx];
        if (target.respawnTimer > 0 || target.trackId !== m.trackId) continue;
        const sw = this.track.wrapS(target.s);
        if (Math.abs(sw - m.s) < 1.2 && Math.abs(target.laneX - m.laneX) < 1.2) {
          m.alive = false;
          target.stunTimer = STUN_DURATION;
          target.speed *= 0.3;
          target.takeDamage(18, m.ownerIndex);
          this.pushEvent('impact', m.ownerIndex, 18, m.worldPos.x, m.worldPos.y + 0.5, m.worldPos.z);
          if (target.hp <= 0 && target.respawnTimer <= 0) {
            this.handleKO(target);
          }
          break;
        }
      }
    }
  }

  private handleKO(victim: CyborgRunner): void {
    victim.respawnTimer = RESPAWN_DURATION;
    victim.speed = 0;
    const killer = victim.lastDamageBy;
    this.pushEvent('ko', victim.index, killer, victim.pos.x, victim.pos.y + 1.0, victim.pos.z);
    if (killer === 0) {
      this.onLocalCredits?.(KO_CREDITS);
    }
  }

  private stepRemoteRunner(r: CyborgRunner, dt: number): void {
    const snap = this.remoteBuffers.get(r.index);
    if (snap) {
      r.trackId = snap.trackId;
      r.hp = snap.hp;
      r.shield = snap.shield;
      r.speed = snap.speed;
      r.s = snap.s + snap.speed * dt;
      r.laneX += (snap.laneX - r.laneX) * Math.min(1, 14 * dt);
      r.height += (snap.height - r.height) * Math.min(1, 14 * dt);
    }
    this.syncRunnerWorldPose(r, false);
  }

  private syncRunnerWorldPose(r: CyborgRunner, snapImmediate: boolean): void {
    r.prevPos.copy(r.pos);
    r.prevQuat.copy(r.quat);

    if (r.hop.active) {
      const t = r.hop.t;
      const smooth = t * t * (3 - 2 * t);
      this.track.lanePoint(r.hop.fromTrack, r.s, r.hop.fromX, 0, _vecA, _frameA);
      this.track.lanePoint(r.hop.toTrack, r.s, r.hop.toX, 0, _vecB, _frameB);

      r.pos.lerpVectors(_vecA, _vecB, smooth);
      r.forward.lerpVectors(_frameA.tan, _frameB.tan, smooth).normalize();
      r.up.lerpVectors(_frameA.up, _frameB.up, smooth).normalize();
      r.side.crossVectors(r.forward, r.up).normalize();
      r.up.crossVectors(r.side, r.forward).normalize();

      const arcH = Math.sin(Math.PI * t) * r.hop.arc + r.height;
      r.pos.addScaledVector(r.up, arcH);
    } else {
      this.track.sampleFrame(r.trackId, r.s, _frameA);
      r.forward.copy(_frameA.tan);
      r.side.copy(_frameA.side);
      r.up.copy(_frameA.up);
      r.pos
        .copy(_frameA.pos)
        .addScaledVector(_frameA.side, r.laneX)
        .addScaledVector(_frameA.up, r.height);
    }

    // Basis: +X = left (-side), +Y = up, +Z = forward (tan)
    _vecLeft.copy(r.side).multiplyScalar(-1);
    _matBasis.makeBasis(_vecLeft, r.up, r.forward);
    r.quat.setFromRotationMatrix(_matBasis);

    if (snapImmediate) {
      r.prevPos.copy(r.pos);
      r.prevQuat.copy(r.quat);
    }
  }

  private updateRankings(): void {
    this.rankOrder.sort((aIdx, bIdx) => {
      const a = this.runners[aIdx];
      const b = this.runners[bIdx];
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.s - a.s;
    });
    for (let i = 0; i < this.rankOrder.length; i++) {
      this.runners[this.rankOrder[i]].place = i + 1;
    }
  }

  writeSnapshot(runnerIndex: number, out: RunnerNetSnapshot): void {
    const r = this.runners[runnerIndex];
    if (!r) return;
    out.id = r.index;
    out.tick = this.tickCount;
    out.heroId = r.defId;
    out.trackId = r.trackId;
    out.s = r.s;
    out.laneX = r.laneX;
    out.height = r.height;
    out.speed = r.speed;
    out.hp = r.hp;
    out.shield = r.shield;
    out.flags =
      (r.slideTimer > 0 ? 1 : 0) |
      (r.dodgeTimer > 0 ? 2 : 0) |
      (r.intent.boostHeld ? 4 : 0) |
      (r.intent.fireHeld ? 8 : 0);
  }

  applyRemoteSnapshot(snap: RunnerNetSnapshot): void {
    if (snap.id <= 0 || snap.id >= this.runners.length) return;
    this.remoteBuffers.set(snap.id, { ...snap });
  }

  computeStateHash(): number {
    let hash = this.tickCount * 17;
    for (let i = 0; i < this.runners.length; i++) {
      const r = this.runners[i];
      hash += Math.round(r.s * 100) + Math.round(r.laneX * 100) + Math.round(r.hp * 100) + Math.round(r.speed * 100);
    }
    return hash;
  }

  dispose(): void {
    if (this.netUnsubscribe) {
      this.netUnsubscribe();
    }
  }
}
