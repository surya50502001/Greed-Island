import * as THREE from 'three';
import { CYBORG_HEROES, getHeroById } from '../core/cyborgRoster';
import { CyborgRigView, loadCyborgRigAssets } from '../entities/CyborgRigView';
import { RunnerInput } from '../gameplay/runner/RunnerInput';
import { RunnerSimulation } from '../gameplay/runner/RunnerSimulation';
import { RACE_LAPS } from '../gameplay/runner/constants';
import { RaceResultEntry, RunnerHudStore, runnerHudStore } from '../state/RunnerHudStore';
import { sharedArmory } from '../state/SharedArmoryStore';
import { ChaseCamera } from '../systems/runner/ChaseCamera';
import { RunnerAtmosphere } from '../systems/runner/RunnerAtmosphere';
import { CurvyTrackSystem } from '../track/CurvyTrackSystem';
import { TrackView } from '../track/TrackView';
import { CombatVFXView } from '../vfx/runner/CombatVFXView';
import { SparkBurstVFX } from '../vfx/runner/SparkBurstVFX';

const _thrusterWorldPos = new THREE.Vector3();

export class RunnerGame {
  readonly root = new THREE.Group();
  readonly track: CurvyTrackSystem;
  readonly sim: RunnerSimulation;
  readonly trackView: TrackView;
  readonly hudStore: RunnerHudStore;
  readonly cameraCtrl = new ChaseCamera();
  readonly sparks = new SparkBurstVFX();
  readonly combatVfx = new CombatVFXView();
  readonly input: RunnerInput;

  private atmosphere: RunnerAtmosphere | null = null;
  private readonly rigViews: CyborgRigView[] = [];
  private readonly unsubArmory: () => void;

  private loading = true;
  private armoryOpen = false;
  private helpVisible = true;
  private hudPublishAccum = 0;
  private elapsedTime = 0;
  private disposed = false;
  private readonly killFeed: string[] = [];

  private readonly onHelpToggle?: (visible: boolean) => void;

  constructor(onHelpToggle?: (visible: boolean) => void) {
    this.onHelpToggle = onHelpToggle;
    this.hudStore = runnerHudStore;
    this.track = new CurvyTrackSystem(1337);
    this.trackView = new TrackView(this.track);
    this.root.add(this.trackView.group);
    this.root.add(this.sparks.points);
    this.root.add(this.combatVfx.group);

    const armoryState = sharedArmory.getState();
    const loadout = sharedArmory.resolveLoadout();

    this.sim = new RunnerSimulation(this.track, {
      seed: 42,
      rivals: 5,
      localHeroId: armoryState.activeHeroId,
      localLoadout: loadout,
      onLocalCredits: (delta) => sharedArmory.addCredits(delta),
    });

    this.input = new RunnerInput({
      onHeroSelect: (idx) => {
        const hero = CYBORG_HEROES[idx];
        if (hero) this.switchHero(hero.id);
      },
      onToggleArmory: () => {
        this.setArmoryOpen(!this.armoryOpen);
      },
      onClosePanels: () => {
        if (this.armoryOpen) this.setArmoryOpen(false);
      },
      onToggleHelp: () => {
        this.helpVisible = !this.helpVisible;
        this.onHelpToggle?.(this.helpVisible);
      },
      onRestart: () => {
        if (this.sim.raceOver) this.restart();
      },
    });

    this.unsubArmory = sharedArmory.subscribe(() => {
      const nextState = sharedArmory.getState();
      const nextLoadout = sharedArmory.resolveLoadout();
      this.sim.setLocalHero(nextState.activeHeroId, nextLoadout);
      const localRig = this.rigViews[0];
      if (localRig) {
        const def = getHeroById(nextState.activeHeroId);
        localRig.configureAppearance(
          def.palette,
          def.prosthetics,
          Boolean(def.runnerBlades),
          nextLoadout
        );
      }
      this.publishHud();
    });
  }

  async init(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Promise<void> {
    this.atmosphere = new RunnerAtmosphere(scene, renderer);
    this.input.attachCanvas(renderer.domElement);

    const [rigAssets] = await Promise.all([
      loadCyborgRigAssets(),
      this.trackView.loadSceneryRocks(),
    ]);
    if (this.disposed) return;

    for (let i = 0; i < this.sim.runners.length; i++) {
      const r = this.sim.runners[i];
      const view = new CyborgRigView(rigAssets);
      const loadout = {
        weapon: r.stats.weapon,
        thruster: r.stats.thruster,
        gadget: r.stats.gadget,
        armor: r.stats.armor,
      };
      view.configureAppearance(r.palette, r.prosthetics, r.runnerBlades, loadout);
      this.rigViews.push(view);
      this.root.add(view.root);
    }

    const local = this.sim.localRunner;
    this.cameraCtrl.snap(local.pos, local.forward, local.up);
    this.atmosphere.update(local.pos, local.forward);

    this.loading = false;
    this.publishHud();
  }

  switchHero(heroId: string): void {
    sharedArmory.selectHero(heroId);
  }

  setArmoryOpen(open: boolean): void {
    this.armoryOpen = open;
    this.sim.paused = open;
    this.publishHud();
  }

  restart(): void {
    this.sim.reset(42);
    this.killFeed.length = 0;
    for (let i = 0; i < this.track.obstacles.length; i++) {
      this.trackView.setObstacleAlive(i, true);
    }
    for (let i = 0; i < this.track.coins.length; i++) {
      this.trackView.setCoinAlive(i, true);
    }
    const local = this.sim.localRunner;
    this.cameraCtrl.snap(local.pos, local.forward, local.up);
    this.publishHud();
  }

  frame(rawDt: number, camera: THREE.PerspectiveCamera): void {
    if (this.disposed || this.loading) return;
    const dt = rawDt > 0.1 ? 0.1 : rawDt < 0 ? 0 : rawDt;
    this.elapsedTime += dt;

    if (!this.sim.paused) {
      this.input.consumeIntent(this.sim.localRunner.intent);
      this.sim.step(dt);
      this.drainSimEvents();
    }

    const countdownActive = this.sim.countdown > 0;
    for (let i = 0; i < this.sim.runners.length; i++) {
      const r = this.sim.runners[i];
      const rig = this.rigViews[i];
      if (!rig) continue;
      rig.update(r, this.sim.alpha, dt, this.elapsedTime, countdownActive);

      // Boost flame particles from thruster socket
      if (
        !this.sim.paused &&
        !countdownActive &&
        r.intent.boostHeld &&
        r.boost > 1 &&
        r.respawnTimer <= 0 &&
        rig.getThrusterWorldPos(_thrusterWorldPos)
      ) {
        this.sparks.emit(
          _thrusterWorldPos.x,
          _thrusterWorldPos.y,
          _thrusterWorldPos.z,
          -r.forward.x,
          -r.forward.y,
          -r.forward.z,
          1,
          '#ff7a22',
          9,
          0.35,
          0.26,
          0.18
        );
      }
    }

    // Sync coin respawns on TrackView at ~10 Hz or on event
    this.combatVfx.update(this.sim.projectiles, this.elapsedTime);
    this.sparks.update(dt);
    this.trackView.update(this.elapsedTime);

    const local = this.sim.localRunner;
    this.cameraCtrl.update(
      camera,
      local.pos,
      local.forward,
      local.up,
      local.speed,
      local.intent.boostHeld && local.boost > 1,
      this.getCurrentTrackBank(local.trackId, local.s),
      dt
    );

    if (this.atmosphere) {
      this.atmosphere.update(local.pos, local.forward);
    }

    this.hudPublishAccum += dt;
    if (this.hudPublishAccum >= 0.1) {
      this.hudPublishAccum = 0;
      this.publishHud();
    }
  }

  private getCurrentTrackBank(trackId: number, s: number): number {
    const path = this.track.paths[trackId] ?? this.track.paths[0];
    if (path.isLoop) {
      const idx = Math.floor(this.track.wrapS(s)) % path.count;
      return path.bank[idx] ?? 0;
    }
    const span = Math.max(1, path.sEnd - path.sStart);
    const u = Math.max(0, Math.min(1, (this.track.wrapS(s) - path.sStart) / span));
    const idx = Math.min(path.count - 1, Math.floor(u * (path.count - 1)));
    return path.bank[idx] ?? 0;
  }

  private drainSimEvents(): void {
    for (let i = 0; i < this.sim.eventCount; i++) {
      const ev = this.sim.events[i];
      if (ev.type === 'coin') {
        this.trackView.setCoinAlive(ev.value, false);
        this.sparks.emit(ev.x, ev.y, ev.z, 0, 1, 0, 8, '#ffc93a', 6, 1.2, 0.28, 0.32);
      } else if (ev.type === 'barrierBroken') {
        this.trackView.setObstacleAlive(ev.value, false);
        this.sparks.emit(ev.x, ev.y, ev.z, 0, 1, 0, 18, '#ff5a1f', 11, 1.6, 0.38, 0.45);
        if (ev.runnerIndex === 0) this.cameraCtrl.addShake(0.25);
      } else if (ev.type === 'muzzle') {
        this.sparks.emit(ev.x, ev.y, ev.z, ev.dx, ev.dy, ev.dz, 5, '#ffd23f', 14, 0.5, 0.24, 0.14);
      } else if (ev.type === 'impact') {
        this.sparks.emit(ev.x, ev.y, ev.z, 0, 1, 0, 10, '#fff4d6', 8, 1.5, 0.25, 0.25);
      } else if (ev.type === 'hit') {
        this.sparks.emit(ev.x, ev.y, ev.z, 0, 1, 0, 12, '#e23b2e', 9, 1.4, 0.3, 0.32);
        if (ev.runnerIndex === 0) this.cameraCtrl.addShake(0.45);
      } else if (ev.type === 'ko') {
        this.sparks.emit(ev.x, ev.y, ev.z, 0, 1, 0, 26, '#ff6a1a', 12, 1.8, 0.45, 0.55);
        const victim = this.sim.runners[ev.runnerIndex];
        const killer = ev.value >= 0 ? this.sim.runners[ev.value] : null;
        const msg = killer
          ? `${killer.displayName} KO'D ${victim?.displayName ?? 'RUNNER'}`
          : `${victim?.displayName ?? 'RUNNER'} CRASHED`;
        this.killFeed.unshift(msg);
        if (this.killFeed.length > 4) this.killFeed.pop();
        if (ev.runnerIndex === 0) this.cameraCtrl.addShake(0.75);
      } else if (ev.type === 'boostPad') {
        this.sparks.emit(ev.x, ev.y + 0.3, ev.z, 0, 1, 0, 8, '#9be22d', 8, 1.2, 0.3, 0.25);
      } else if (ev.type === 'mine') {
        this.sparks.emit(ev.x, ev.y + 0.2, ev.z, 0, 1, 0, 8, '#ff5a1f', 6, 1.4, 0.25, 0.25);
      }
    }
    this.sim.clearEvents();
  }

  private publishHud(): void {
    const local = this.sim.localRunner;
    const armory = sharedArmory.getState();
    const curLap = Math.min(RACE_LAPS, Math.floor(local.s / this.track.length) + 1);
    const trackPath = this.track.paths[local.trackId] ?? this.track.paths[0];

    const results: RaceResultEntry[] = this.sim.raceOver
      ? this.sim.runners
          .slice()
          .sort((a, b) => a.place - b.place)
          .map((r) => ({
            id: r.defId,
            name: r.displayName,
            place: r.place,
            finished: r.finished,
            finishTime: r.finishTime,
            isLocal: r.index === 0,
          }))
      : [];

    this.hudStore.publish({
      loading: this.loading,
      countdown: Math.ceil(this.sim.countdown),
      speedKmh: Math.round(local.speed * 3.6),
      gear: local.gear,
      boost: Math.round(local.boost),
      hp: Math.round(local.hp),
      maxHp: local.stats.maxHp,
      shield: Math.round(local.shield),
      maxShield: local.stats.maxShield,
      overshield: Math.round(local.overshield),
      heat: Math.round(local.heat),
      overheated: local.overheated,
      credits: armory.credits,
      runCoins: local.coinsThisRun,
      place: local.place,
      total: this.sim.runners.length,
      lap: curLap,
      laps: RACE_LAPS,
      raceTime: this.sim.raceTime,
      gadgetCdFrac:
        local.stats.gadget.cooldown > 0
          ? Math.max(0, Math.min(1, local.gadgetCooldown / local.stats.gadget.cooldown))
          : 0,
      weaponName: local.stats.weapon.name,
      gadgetName: local.stats.gadget.name,
      thrusterName: local.stats.thruster.name,
      armorName: local.stats.armor.name,
      heroId: armory.activeHeroId,
      trackName: trackPath.name,
      armoryOpen: this.armoryOpen,
      raceOver: this.sim.raceOver,
      results,
      killFeed: [...this.killFeed],
    });
  }

  dispose(): void {
    this.disposed = true;
    this.unsubArmory();
    this.input.dispose();
    this.sim.dispose();
    this.trackView.dispose();
    this.sparks.dispose();
    this.combatVfx.dispose();
    if (this.atmosphere) this.atmosphere.dispose();
    for (const rv of this.rigViews) rv.dispose();
  }
}
