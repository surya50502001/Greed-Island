export type GearSlot = 'weapon' | 'thruster' | 'gadget' | 'armor';

export interface WeaponGearItem {
  id: string;
  slot: 'weapon';
  name: string;
  price: number;
  summary: string;
  damage: number;
  fireRate: number;
  projSpeed: number;
  spread: number;
  pellets: number;
  heatPerShot: number;
  pierce: boolean;
  tracerColor: string;
}

export interface ThrusterGearItem {
  id: string;
  slot: 'thruster';
  name: string;
  price: number;
  summary: string;
  boostAccel: number;
  boostBonus: number;
  drainPerSec: number;
  regenPerSec: number;
}

export interface GadgetGearItem {
  id: string;
  slot: 'gadget';
  name: string;
  price: number;
  summary: string;
  cooldown: number;
  overshieldAmount: number;
  overshieldDuration: number;
  dashDistance: number;
}

export interface ArmorGearItem {
  id: string;
  slot: 'armor';
  name: string;
  price: number;
  summary: string;
  maxShield: number;
  damageReduction: number;
  speedMul: number;
  dodgeCdMul: number;
}

export type GearItem =
  | WeaponGearItem
  | ThrusterGearItem
  | GadgetGearItem
  | ArmorGearItem;

export interface ResolvedLoadout {
  weapon: WeaponGearItem;
  thruster: ThrusterGearItem;
  gadget: GadgetGearItem;
  armor: ArmorGearItem;
}

export const GEAR_CATALOG: readonly GearItem[] = [
  // Weapons
  {
    id: 'pulse-carbine',
    slot: 'weapon',
    name: 'VX-9 Pulse Carbine',
    price: 0,
    summary: 'Reliable medium-rate rifle with flat trajectory and low heat.',
    damage: 10,
    fireRate: 7,
    projSpeed: 120,
    spread: 0.01,
    pellets: 1,
    heatPerShot: 7,
    pierce: false,
    tracerColor: '#ffd23f',
  },
  {
    id: 'arc-smg',
    slot: 'weapon',
    name: 'Wasp Arc SMG',
    price: 650,
    summary: 'High-cadence submachine gun for shredding barriers and shields.',
    damage: 5,
    fireRate: 14,
    projSpeed: 110,
    spread: 0.035,
    pellets: 1,
    heatPerShot: 4,
    pierce: false,
    tracerColor: '#ffe680',
  },
  {
    id: 'scatter-breaker',
    slot: 'weapon',
    name: 'Breaker-12 Scattergun',
    price: 450,
    summary: '6-pellet close-quarters blast built for brawling in traffic.',
    damage: 6,
    fireRate: 1.8,
    projSpeed: 95,
    spread: 0.06,
    pellets: 6,
    heatPerShot: 22,
    pierce: false,
    tracerColor: '#ff9b3d',
  },
  {
    id: 'rail-lance',
    slot: 'weapon',
    name: 'Halberd Rail Lance',
    price: 900,
    summary: 'Piercing hyper-velocity slug that punches straight through rivals.',
    damage: 48,
    fireRate: 0.8,
    projSpeed: 260,
    spread: 0,
    pellets: 1,
    heatPerShot: 40,
    pierce: true,
    tracerColor: '#fff4d6',
  },

  // Thrusters
  {
    id: 'stock-jets',
    slot: 'thruster',
    name: 'MK-1 Stock Jets',
    price: 0,
    summary: 'Standard twin-nozzle boost rig with balanced reserve recovery.',
    boostAccel: 18,
    boostBonus: 8,
    drainPerSec: 28,
    regenPerSec: 6,
  },
  {
    id: 'kestrel-v',
    slot: 'thruster',
    name: 'Kestrel-V Burners',
    price: 500,
    summary: 'Rapid-spool nozzles for punchy corner exits and faster top boost.',
    boostAccel: 24,
    boostBonus: 11,
    drainPerSec: 30,
    regenPerSec: 7,
  },
  {
    id: 'ember-ab',
    slot: 'thruster',
    name: 'Ember Afterburner',
    price: 800,
    summary: 'Wide-flare high-thrust booster with rapid capacitor recharge.',
    boostAccel: 20,
    boostBonus: 14,
    drainPerSec: 34,
    regenPerSec: 10,
  },

  // Gadgets
  {
    id: 'emp-mine',
    slot: 'gadget',
    name: 'EMP Snap Mine',
    price: 0,
    summary: 'Drops a shock mine behind you that stuns pursuing runners.',
    cooldown: 6,
    overshieldAmount: 0,
    overshieldDuration: 0,
    dashDistance: 0,
  },
  {
    id: 'aegis-shield',
    slot: 'gadget',
    name: 'Aegis Pulse Cell',
    price: 400,
    summary: 'Generates +40 temporary overshield for 5 seconds on activation.',
    cooldown: 12,
    overshieldAmount: 40,
    overshieldDuration: 5,
    dashDistance: 0,
  },
  {
    id: 'grapple-dash',
    slot: 'gadget',
    name: 'Zip-Coil Dash',
    price: 600,
    summary: 'Surges 14 meters forward with brief invulnerability frames.',
    cooldown: 8,
    overshieldAmount: 0,
    overshieldDuration: 0,
    dashDistance: 14,
  },

  // Armor
  {
    id: 'weave-plating',
    slot: 'armor',
    name: 'Composite Weave',
    price: 0,
    summary: 'Lightweight ballistic laminate providing 25 shield capacity.',
    maxShield: 25,
    damageReduction: 0,
    speedMul: 1.0,
    dodgeCdMul: 1.0,
  },
  {
    id: 'titan-plates',
    slot: 'armor',
    name: 'Titan Exo-Plates',
    price: 550,
    summary: 'Heavy shoulder & chest armor: 50 shield and 10% damage reduction.',
    maxShield: 50,
    damageReduction: 0.1,
    speedMul: 0.97,
    dodgeCdMul: 1.0,
  },
  {
    id: 'reflex-mesh',
    slot: 'armor',
    name: 'Reflex Micro-Mesh',
    price: 700,
    summary: 'Articulated ceramic weave: 35 shield and 25% faster dodge cooldown.',
    maxShield: 35,
    damageReduction: 0,
    speedMul: 1.0,
    dodgeCdMul: 0.75,
  },
];

export const DEFAULT_LOADOUT_IDS: Record<GearSlot, string> = {
  weapon: 'pulse-carbine',
  thruster: 'stock-jets',
  gadget: 'emp-mine',
  armor: 'weave-plating',
};

const GEAR_BY_ID = new Map<string, GearItem>();
for (const item of GEAR_CATALOG) {
  GEAR_BY_ID.set(item.id, item);
}

export function getGearById(id: string): GearItem | undefined {
  return GEAR_BY_ID.get(id);
}

export function getGearBySlot(slot: GearSlot): GearItem[] {
  return GEAR_CATALOG.filter((g) => g.slot === slot);
}

export function resolveLoadoutFromIds(loadout: Record<GearSlot, string>): ResolvedLoadout {
  const weapon = GEAR_BY_ID.get(loadout.weapon);
  const thruster = GEAR_BY_ID.get(loadout.thruster);
  const gadget = GEAR_BY_ID.get(loadout.gadget);
  const armor = GEAR_BY_ID.get(loadout.armor);

  return {
    weapon: (weapon?.slot === 'weapon' ? weapon : GEAR_BY_ID.get(DEFAULT_LOADOUT_IDS.weapon)) as WeaponGearItem,
    thruster: (thruster?.slot === 'thruster'
      ? thruster
      : GEAR_BY_ID.get(DEFAULT_LOADOUT_IDS.thruster)) as ThrusterGearItem,
    gadget: (gadget?.slot === 'gadget' ? gadget : GEAR_BY_ID.get(DEFAULT_LOADOUT_IDS.gadget)) as GadgetGearItem,
    armor: (armor?.slot === 'armor' ? armor : GEAR_BY_ID.get(DEFAULT_LOADOUT_IDS.armor)) as ArmorGearItem,
  };
}

