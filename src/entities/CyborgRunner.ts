import * as THREE from 'three';
import {
  CyborgPalette,
  HeroDef,
  HeroStats,
  ProstheticSlot,
  RivalArchetype,
  RivalDef,
} from '../core/cyborgRoster';
import {
  ArmorGearItem,
  GadgetGearItem,
  ResolvedLoadout,
  ThrusterGearItem,
  WeaponGearItem,
} from '../state/gearCatalog';

export interface RunnerIntent {
  laneDir: -1 | 0 | 1;
  jump: boolean;
  slide: boolean;
  dodge: boolean;
  boostHeld: boolean;
  fireHeld: boolean;
  melee: boolean;
  gadget: boolean;
  gearUp: boolean;
  gearDown: boolean;
  sprintHeld: boolean;
}

export function createEmptyIntent(): RunnerIntent {
  return {
    laneDir: 0,
    jump: false,
    slide: false,
    dodge: false,
    boostHeld: false,
    fireHeld: false,
    melee: false,
    gadget: false,
    gearUp: false,
    gearDown: false,
    sprintHeld: false,
  };
}

export interface HopState {
  active: boolean;
  fromTrack: number;
  toTrack: number;
  t: number;
  dur: number;
  fromX: number;
  toX: number;
  toLaneIndex: -1 | 0 | 1;
  arc: number;
}

export interface RunnerResolvedStats {
  accel: number;
  topSpeed: number;
  maxHp: number;
  maxShield: number;
  damageReduction: number;
  dodgeCooldown: number;
  handling: number;
  weapon: WeaponGearItem;
  thruster: ThrusterGearItem;
  gadget: GadgetGearItem;
  armor: ArmorGearItem;
}

export function resolveRunnerStats(
  base: HeroStats,
  loadout: ResolvedLoadout
): RunnerResolvedStats {
  return {
    accel: base.accel,
    topSpeed: base.topSpeed * loadout.armor.speedMul,
    maxHp: base.maxHp,
    maxShield: loadout.armor.maxShield,
    damageReduction: loadout.armor.damageReduction,
    dodgeCooldown: base.dodgeCooldown * loadout.armor.dodgeCdMul,
    handling: base.handling,
    weapon: loadout.weapon,
    thruster: loadout.thruster,
    gadget: loadout.gadget,
    armor: loadout.armor,
  };
}

export type RunnerControlSource = 'local' | 'ai' | 'remote';

export class CyborgRunner {
  readonly index: number;
  defId: string;
  displayName: string;
  readonly isRival: boolean;
  readonly archetype: RivalArchetype | null;
  controlSource: RunnerControlSource;

  palette: CyborgPalette;
  prosthetics: readonly ProstheticSlot[];
  runnerBlades: boolean;
  baseStats: HeroStats;
  stats: RunnerResolvedStats;

  // Track-space state
  trackId = 0;
  s = 0;
  laneIndex: -1 | 0 | 1 = 0;
  laneX = 0;
  lateralVel = 0;
  height = 0;
  vy = 0;
  grounded = true;

  speed = 0;
  gear = 1;
  boost = 100;

  // Combat & vitals
  hp: number;
  shield: number;
  overshield = 0;
  overshieldTimer = 0;
  heat = 0;
  overheated = false;
  overheatTimer = 0;

  fireCooldown = 0;
  gadgetCooldown = 0;
  meleeTimer = 0;
  meleeCooldownTimer = 0;
  dodgeTimer = 0;
  dodgeCooldownTimer = 0;
  dodgeDir: -1 | 0 | 1 = 1;
  slideTimer = 0;
  staggerTimer = 0;
  stunTimer = 0;
  invulnTimer = 0;
  respawnTimer = 0;
  shiftCooldownTimer = 0;
  dashTimer = 0;
  dashSpeedBonus = 0;
  lastDamageBy = -1;

  readonly hop: HopState = {
    active: false,
    fromTrack: 0,
    toTrack: 0,
    t: 0,
    dur: 0.22,
    fromX: 0,
    toX: 0,
    toLaneIndex: 0,
    arc: 0.6,
  };

  coinsThisRun = 0;
  finished = false;
  finishTime = 0;
  place = 1;

  readonly intent: RunnerIntent = createEmptyIntent();

  // World transforms (interpolated in view)
  readonly pos = new THREE.Vector3();
  readonly prevPos = new THREE.Vector3();
  readonly forward = new THREE.Vector3(0, 0, 1);
  readonly side = new THREE.Vector3(-1, 0, 0);
  readonly up = new THREE.Vector3(0, 1, 0);
  readonly quat = new THREE.Quaternion();
  readonly prevQuat = new THREE.Quaternion();

  constructor(params: {
    index: number;
    def: HeroDef | RivalDef;
    isRival: boolean;
    archetype?: RivalArchetype;
    controlSource: RunnerControlSource;
    loadout: ResolvedLoadout;
  }) {
    this.index = params.index;
    this.defId = params.def.id;
    this.displayName = 'callsign' in params.def ? params.def.callsign : params.def.name;
    this.isRival = params.isRival;
    this.archetype = params.archetype ?? null;
    this.controlSource = params.controlSource;
    this.palette = params.def.palette;
    this.prosthetics = params.def.prosthetics;
    this.runnerBlades = Boolean(params.def.runnerBlades);
    this.baseStats = params.def.stats;
    this.stats = resolveRunnerStats(this.baseStats, params.loadout);
    this.hp = this.stats.maxHp;
    this.shield = this.stats.maxShield;
  }

  applyHeroAndLoadout(def: HeroDef, loadout: ResolvedLoadout): void {
    const prevMaxHp = Math.max(1, this.stats.maxHp);
    const prevMaxShield = Math.max(1, this.stats.maxShield);
    const hpRatio = this.hp / prevMaxHp;
    const shieldRatio = this.stats.maxShield > 0 ? this.shield / prevMaxShield : 1;

    this.defId = def.id;
    this.displayName = def.callsign;
    this.palette = def.palette;
    this.prosthetics = def.prosthetics;
    this.runnerBlades = Boolean(def.runnerBlades);
    this.baseStats = def.stats;
    this.stats = resolveRunnerStats(this.baseStats, loadout);

    this.hp = Math.min(this.stats.maxHp, Math.max(1, Math.round(hpRatio * this.stats.maxHp)));
    this.shield = Math.min(this.stats.maxShield, Math.round(shieldRatio * this.stats.maxShield));
  }

  applyLoadoutOnly(loadout: ResolvedLoadout): void {
    this.stats = resolveRunnerStats(this.baseStats, loadout);
    if (this.shield > this.stats.maxShield) {
      this.shield = this.stats.maxShield;
    }
  }

  resetForRace(sStart: number, laneIndex: -1 | 0 | 1, laneX: number): void {
    this.trackId = 0;
    this.s = sStart;
    this.laneIndex = laneIndex;
    this.laneX = laneX;
    this.lateralVel = 0;
    this.height = 0;
    this.vy = 0;
    this.grounded = true;
    this.speed = 0;
    this.gear = 1;
    this.boost = 100;
    this.hp = this.stats.maxHp;
    this.shield = this.stats.maxShield;
    this.overshield = 0;
    this.overshieldTimer = 0;
    this.heat = 0;
    this.overheated = false;
    this.overheatTimer = 0;
    this.fireCooldown = 0;
    this.gadgetCooldown = 0;
    this.meleeTimer = 0;
    this.meleeCooldownTimer = 0;
    this.dodgeTimer = 0;
    this.dodgeCooldownTimer = 0;
    this.slideTimer = 0;
    this.staggerTimer = 0;
    this.stunTimer = 0;
    this.invulnTimer = 0;
    this.respawnTimer = 0;
    this.shiftCooldownTimer = 0;
    this.dashTimer = 0;
    this.dashSpeedBonus = 0;
    this.lastDamageBy = -1;
    this.hop.active = false;
    this.coinsThisRun = 0;
    this.finished = false;
    this.finishTime = 0;
    this.place = this.index + 1;
    this.clearIntentEdgeFlags();
  }

  clearIntentEdgeFlags(): void {
    this.intent.laneDir = 0;
    this.intent.jump = false;
    this.intent.slide = false;
    this.intent.dodge = false;
    this.intent.melee = false;
    this.intent.gadget = false;
    this.intent.gearUp = false;
    this.intent.gearDown = false;
  }

  takeDamage(rawAmount: number, attackerIndex: number): boolean {
    if (this.respawnTimer > 0 || this.invulnTimer > 0 || this.dodgeTimer > 0) {
      return false;
    }
    let dmg = rawAmount * (1 - this.stats.damageReduction);
    if (attackerIndex >= 0) {
      this.lastDamageBy = attackerIndex;
    }

    if (this.overshield > 0) {
      const absorbed = Math.min(this.overshield, dmg);
      this.overshield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0 && this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
    }
    if (dmg > 0) {
      this.hp = Math.max(0, this.hp - dmg);
    }
    return true;
  }
}

