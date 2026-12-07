export type ProstheticSlot =
  | 'armL'
  | 'armR'
  | 'legL'
  | 'legR'
  | 'spine'
  | 'cranial'
  | 'faceVisor';

export interface CyborgPalette {
  suit: string;
  armor: string;
  armorDark: string;
  accent: string;
  visor: string;
}

export interface HeroStats {
  accel: number;
  topSpeed: number;
  maxHp: number;
  dodgeCooldown: number;
  handling: number;
}

export interface HeroDef {
  id: string;
  name: string;
  callsign: string;
  bio: string;
  palette: CyborgPalette;
  prosthetics: readonly ProstheticSlot[];
  runnerBlades?: boolean;
  stats: HeroStats;
  passive: string;
}

export type RivalArchetype = 'chaser' | 'evader' | 'bruiser' | 'sniper';

export interface RivalDef {
  id: string;
  name: string;
  archetype: RivalArchetype;
  palette: CyborgPalette;
  prosthetics: readonly ProstheticSlot[];
  runnerBlades?: boolean;
  stats: HeroStats;
  weaponId: string;
}

export const CYBORG_HEROES: readonly HeroDef[] = [
  {
    id: 'rivet',
    name: 'Kaito Arashi',
    callsign: 'RIVET',
    bio: 'Circuit test pilot with a reinforced left servo-arm and spine rig.',
    palette: {
      suit: '#2e3238',
      armor: '#ff6a1a',
      armorDark: '#1b1e23',
      accent: '#ffc21a',
      visor: '#ffb422',
    },
    prosthetics: ['armL', 'spine', 'faceVisor'],
    stats: {
      accel: 1.0,
      topSpeed: 1.0,
      maxHp: 100,
      dodgeCooldown: 1.0,
      handling: 1.0,
    },
    passive: 'Balanced chassis — reliable acceleration and recoil control.',
  },
  {
    id: 'sable',
    name: 'Sable Okonkwo',
    callsign: 'SABLE',
    bio: 'Track sprinter fitted with dual carbon-alloy runner blades.',
    palette: {
      suit: '#ece7dd',
      armor: '#d7263d',
      armorDark: '#23262b',
      accent: '#ff5a1f',
      visor: '#ff4242',
    },
    prosthetics: ['legL', 'legR', 'cranial'],
    runnerBlades: true,
    stats: {
      accel: 1.12,
      topSpeed: 1.03,
      maxHp: 90,
      dodgeCooldown: 0.9,
      handling: 1.05,
    },
    passive: 'Carbon Blades — +12% acceleration out of corners.',
  },
  {
    id: 'torque',
    name: 'Mara Lindqvist',
    callsign: 'TORQUE',
    bio: 'Heavy breach specialist with hydraulic right limb and trauma plating.',
    palette: {
      suit: '#59613a',
      armor: '#ffc21a',
      armorDark: '#22261c',
      accent: '#9be22d',
      visor: '#ffd23f',
    },
    prosthetics: ['armR', 'spine', 'legL'],
    stats: {
      accel: 0.94,
      topSpeed: 0.96,
      maxHp: 125,
      dodgeCooldown: 1.1,
      handling: 0.95,
    },
    passive: 'Breach Frame — 125 base HP for surviving heavy collisions.',
  },
  {
    id: 'juno',
    name: 'Juno Vey',
    callsign: 'JUNO',
    bio: 'Telemetry scout with gyro-linked limbs and rapid micro-evasion.',
    palette: {
      suit: '#2457c5',
      armor: '#f1ede4',
      armorDark: '#1b263b',
      accent: '#ffb703',
      visor: '#ffe680',
    },
    prosthetics: ['cranial', 'legR', 'armL', 'spine'],
    stats: {
      accel: 1.02,
      topSpeed: 1.0,
      maxHp: 95,
      dodgeCooldown: 0.75,
      handling: 1.15,
    },
    passive: 'Gyro Link — 25% faster dodge cooldown and +15% lane agility.',
  },
];

export const RIVAL_RUNNERS: readonly RivalDef[] = [
  {
    id: 'vandal',
    name: 'VANDAL',
    archetype: 'chaser',
    palette: {
      suit: '#1d1f24',
      armor: '#c8102e',
      armorDark: '#121316',
      accent: '#ff5a1f',
      visor: '#ff3b30',
    },
    prosthetics: ['armR', 'faceVisor', 'legR'],
    stats: { accel: 1.02, topSpeed: 1.0, maxHp: 95, dodgeCooldown: 1.0, handling: 1.0 },
    weaponId: 'pulse-carbine',
  },
  {
    id: 'wisp',
    name: 'WISP',
    archetype: 'evader',
    palette: {
      suit: '#222a24',
      armor: '#2f9e5a',
      armorDark: '#151a16',
      accent: '#9be22d',
      visor: '#b7f54c',
    },
    prosthetics: ['legL', 'legR', 'cranial'],
    runnerBlades: true,
    stats: { accel: 1.08, topSpeed: 1.02, maxHp: 85, dodgeCooldown: 0.85, handling: 1.12 },
    weaponId: 'arc-smg',
  },
  {
    id: 'brick',
    name: 'BRICK',
    archetype: 'bruiser',
    palette: {
      suit: '#2b2420',
      armor: '#b5532a',
      armorDark: '#1a1614',
      accent: '#ffc21a',
      visor: '#ff9b3d',
    },
    prosthetics: ['armL', 'armR', 'spine', 'legL'],
    stats: { accel: 0.95, topSpeed: 0.98, maxHp: 120, dodgeCooldown: 1.15, handling: 0.92 },
    weaponId: 'scatter-breaker',
  },
  {
    id: 'needle',
    name: 'NEEDLE',
    archetype: 'sniper',
    palette: {
      suit: '#23262b',
      armor: '#d9a400',
      armorDark: '#16181c',
      accent: '#f4f1ea',
      visor: '#fff4d6',
    },
    prosthetics: ['cranial', 'faceVisor', 'armR'],
    stats: { accel: 0.98, topSpeed: 1.01, maxHp: 90, dodgeCooldown: 0.95, handling: 1.05 },
    weaponId: 'rail-lance',
  },
  {
    id: 'static',
    name: 'STATIC',
    archetype: 'chaser',
    palette: {
      suit: '#e5e0d5',
      armor: '#ff5a1f',
      armorDark: '#23262b',
      accent: '#ffc21a',
      visor: '#ff8a2b',
    },
    prosthetics: ['armL', 'spine', 'legR', 'faceVisor'],
    stats: { accel: 1.04, topSpeed: 1.01, maxHp: 95, dodgeCooldown: 0.95, handling: 1.05 },
    weaponId: 'arc-smg',
  },
];

export function getHeroById(id: string): HeroDef {
  for (let i = 0; i < CYBORG_HEROES.length; i++) {
    if (CYBORG_HEROES[i].id === id) return CYBORG_HEROES[i];
  }
  return CYBORG_HEROES[0];
}

export function getRivalById(id: string): RivalDef {
  for (let i = 0; i < RIVAL_RUNNERS.length; i++) {
    if (RIVAL_RUNNERS[i].id === id) return RIVAL_RUNNERS[i];
  }
  return RIVAL_RUNNERS[0];
}

