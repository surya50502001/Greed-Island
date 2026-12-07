/**
 * cardsCatalog.ts — Greed Island 2.0 Master 20-Card Restricted Binder
 *
 * Authentic Hunter x Hunter Greed Island card-hunt design:
 *  - Cards #001-#010: Active Deck Spell/Combat/Traversal/Greed cards fueled by earned Nen (0-100)
 *    with elemental combo reactions (GALE + IGNITE -> FIRESTORM, IGNITE + THUNDER -> OVERLOAD).
 *  - Cards #011-#020: Passive Discovery & Boss Trophy cards found in island secrets, trials,
 *    elite drops, and the Spiritheart Guardian Boss — granting permanent Hunter stat upgrades.
 */

export type CardRank = 'C' | 'B' | 'A' | 'S' | 'SS';
export type CardFamily = 'combat' | 'traversal' | 'greed' | 'relic';
export type ElementalMark = 'gale' | 'ignite';

export type GreedCardId =
  | 'tempest_gale'
  | 'crimson_cleave'
  | 'thunder_step'
  | 'aegis_ward'
  | 'gale_wings'
  | 'spirit_sight'
  | 'mending_dew'
  | 'gamblers_dice'
  | 'igris_wrath'
  | 'shadow_sovereign'
  | 'waterfall_pearl'
  | 'temple_sigil'
  | 'moss_wolf_fang'
  | 'weaver_silk'
  | 'sentinel_core'
  | 'whisperwood_amber'
  | 'spiritheart_shard'
  | 'hunters_compass'
  | 'bridge_keystone'
  | 'rulers_blessing';

export interface PassiveBonusSpec {
  maxHp?: number;
  attackBonus?: number;
  nenGainMult?: number;
  moveSpeedMult?: number;
  critChance?: number;
  staggerMult?: number;
}

export interface GreedCardDef {
  slotNumber: number; // #001 .. #020
  id: GreedCardId;
  name: string;
  rank: CardRank;
  family: CardFamily;
  equipable: boolean;
  nenCost: number;
  cooldownSec: number;
  accentColor: string;
  icon: string;
  shortEffect: string;
  synergyHint?: string;
  appliesMark?: ElementalMark;
  detonatesMark?: ElementalMark;
  passiveBonus?: PassiveBonusSpec;
  whereToFind: string;
}

export const RANK_COLORS: Record<CardRank, string> = {
  C: '#94a3b8',
  B: '#38bdf8',
  A: '#a855f7',
  S: '#f59e0b',
  SS: '#f43f5e',
};

export const GREED_CARDS_CATALOG: ReadonlyArray<GreedCardDef> = [
  // ── Active Combat, Traversal & Greed Cards (#001-#010) ─────────────────────────
  {
    slotNumber: 1,
    id: 'tempest_gale',
    name: 'Tempest Gale',
    rank: 'A',
    family: 'combat',
    equipable: true,
    nenCost: 25,
    cooldownSec: 4.5,
    accentColor: '#34d399',
    icon: '🌀',
    shortEffect: 'Pulls all nearby foes into a wind vortex & applies GALE mark.',
    synergyHint: 'Prime GALE -> Detonate with Crimson Cleave for FIRESTORM (2.2× AoE)!',
    appliesMark: 'gale',
    whereToFind: 'Starting Overlook Shrine (Starter Card)',
  },
  {
    slotNumber: 2,
    id: 'crimson_cleave',
    name: 'Crimson Cleave',
    rank: 'A',
    family: 'combat',
    equipable: true,
    nenCost: 30,
    cooldownSec: 4.0,
    accentColor: '#fb7185',
    icon: '🔥',
    shortEffect: 'Wide blazing slash applying IGNITE. Detonates GALE into FIRESTORM!',
    synergyHint: 'Detonates GALE (Firestorm) & primes IGNITE for Thunder Step!',
    appliesMark: 'ignite',
    detonatesMark: 'gale',
    whereToFind: 'Overlook Trail Starter Cache (Right ahead of spawn!)',
  },
  {
    slotNumber: 3,
    id: 'thunder_step',
    name: 'Thunder Step',
    rank: 'S',
    family: 'combat',
    equipable: true,
    nenCost: 35,
    cooldownSec: 5.0,
    accentColor: '#38bdf8',
    icon: '⚡',
    shortEffect: 'Lightning dash-strike through foes. Detonates IGNITE into OVERLOAD chain!',
    synergyHint: 'Detonates IGNITE -> Chain Lightning + instant Stagger Break!',
    detonatesMark: 'ignite',
    whereToFind: 'Secret Waterfall Grotto or Campfire Card Fusion',
  },
  {
    slotNumber: 4,
    id: 'aegis_ward',
    name: 'Aegis Ward',
    rank: 'B',
    family: 'combat',
    equipable: true,
    nenCost: 20,
    cooldownSec: 7.0,
    accentColor: '#60a5fa',
    icon: '🛡️',
    shortEffect: 'Grants 45 Nen Shield & widens Perfect Parry window for 8s.',
    whereToFind: 'Starting Hunter Kit',
  },
  {
    slotNumber: 5,
    id: 'gale_wings',
    name: 'Gale Wings',
    rank: 'A',
    family: 'traversal',
    equipable: true,
    nenCost: 0,
    cooldownSec: 1.0,
    accentColor: '#2dd4bf',
    icon: '🪽',
    shortEffect: 'Toggles 3D Wind Flight & Cliff Gliding across the island.',
    whereToFind: 'Starting Hunter Kit (Use for the Sky-Ring Glide Trial!)',
  },
  {
    slotNumber: 6,
    id: 'spirit_sight',
    name: 'Spirit Sight',
    rank: 'B',
    family: 'traversal',
    equipable: true,
    nenCost: 20,
    cooldownSec: 10.0,
    accentColor: '#fde047',
    icon: '👁️',
    shortEffect: 'Highlights hidden Card Caches with sky-beams & +30% Crit for 20s.',
    whereToFind: 'Campfire Outpost Relic Cache',
  },
  {
    slotNumber: 7,
    id: 'mending_dew',
    name: 'Mending Dew',
    rank: 'C',
    family: 'traversal',
    equipable: true,
    nenCost: 25,
    cooldownSec: 6.0,
    accentColor: '#4ade80',
    icon: '💧',
    shortEffect: 'Restores 50 HP immediately in golden restorative mist.',
    whereToFind: 'Emerald Plunge Pool Shoreline Cache',
  },
  {
    slotNumber: 8,
    id: 'gamblers_dice',
    name: "Gambler's Dice",
    rank: 'S',
    family: 'greed',
    equipable: true,
    nenCost: 30,
    cooldownSec: 18.0,
    accentColor: '#f59e0b',
    icon: '🎲',
    shortEffect: 'HIGH STAKES (35s): 2× Nen gain & 1.45× Attack, but take 1.65× damage!',
    whereToFind: 'Ancient River Bridge Guard Cache',
  },
  {
    slotNumber: 9,
    id: 'igris_wrath',
    name: 'Igris Wrath',
    rank: 'SS',
    family: 'combat',
    equipable: true,
    nenCost: 100,
    cooldownSec: 8.0,
    accentColor: '#ff5a26',
    icon: '☄️',
    shortEffect: 'ULTIMATE (100 Nen): Unleashes a Solar Furnace cataclysm across 18m!',
    synergyHint: 'Build 100 Nen via combos, Perfect Dodges & Parries to unleash!',
    whereToFind: 'Complete the Sky-Ring Glide Trial above the Waterfall',
  },
  {
    slotNumber: 10,
    id: 'shadow_sovereign',
    name: 'Shadow Sovereign',
    rank: 'SS',
    family: 'combat',
    equipable: true,
    nenCost: 100,
    cooldownSec: 10.0,
    accentColor: '#c084fc',
    icon: '👑',
    shortEffect: 'ULTIMATE (100 Nen): 12s Shadow Overdrive (+45% Speed, +60% Attack, Shadow Burst)!',
    whereToFind: 'Awaken all 3 Ancient Temple Braziers',
  },

  // ── Passive Discovery & Boss Trophy Cards (#011-#020) ──────────────────────────
  {
    slotNumber: 11,
    id: 'waterfall_pearl',
    name: 'Waterfall Pearl',
    rank: 'A',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#22d3ee',
    icon: '🫧',
    shortEffect: 'Passive: +20% Nen Gain from all attacks, dodges & parries.',
    passiveBonus: { nenGainMult: 0.2 },
    whereToFind: 'Secret Waterfall Grotto behind the Emerald Cascade',
  },
  {
    slotNumber: 12,
    id: 'temple_sigil',
    name: 'Temple Sigil',
    rank: 'A',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#34d399',
    icon: '🏛️',
    shortEffect: 'Passive: +25 Max HP & +10% Stagger Break power.',
    passiveBonus: { maxHp: 25, staggerMult: 0.1 },
    whereToFind: 'Ancient Temple Courtyard Altar',
  },
  {
    slotNumber: 13,
    id: 'moss_wolf_fang',
    name: 'Moss Wolf Fang',
    rank: 'B',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#a3e635',
    icon: '🐺',
    shortEffect: 'Passive: +12% Sword Attack Damage.',
    passiveBonus: { attackBonus: 0.12 },
    whereToFind: 'Dropped by Moss Stalker Wolves in Whisperwood',
  },
  {
    slotNumber: 14,
    id: 'weaver_silk',
    name: 'Weaver Silk',
    rank: 'B',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#e879f9',
    icon: '🕸️',
    shortEffect: 'Passive: +10% Movement Speed across the island.',
    passiveBonus: { moveSpeedMult: 0.1 },
    whereToFind: 'Dropped by Ruins Weaver Spiders near the Temple Road',
  },
  {
    slotNumber: 15,
    id: 'sentinel_core',
    name: 'Sentinel Core',
    rank: 'A',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#fbbf24',
    icon: '🪨',
    shortEffect: 'Passive: +35 Max HP & +20% Stagger Break power.',
    passiveBonus: { maxHp: 35, staggerMult: 0.2 },
    whereToFind: 'Dropped by Ancient Stone Sentinels guarding the ruins',
  },
  {
    slotNumber: 16,
    id: 'whisperwood_amber',
    name: 'Whisperwood Amber',
    rank: 'B',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#fb923c',
    icon: '🍂',
    shortEffect: 'Passive: +12% Critical Hit Chance.',
    passiveBonus: { critChance: 0.12 },
    whereToFind: 'Deep Whisperwood Hollow Mossy Log Cache',
  },
  {
    slotNumber: 17,
    id: 'spiritheart_shard',
    name: 'Spiritheart Shard',
    rank: 'S',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#5eead4',
    icon: '💎',
    shortEffect: 'Passive: +25% Nen Gain & +15% Attack Damage.',
    passiveBonus: { nenGainMult: 0.25, attackBonus: 0.15 },
    whereToFind: 'Summit of the Spiritheart Spire (Fly up to claim!)',
  },
  {
    slotNumber: 18,
    id: 'hunters_compass',
    name: "Hunter's Compass",
    rank: 'C',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#93c5fd',
    icon: '🧭',
    shortEffect: 'Passive: +8% Movement Speed & +8% Crit Chance.',
    passiveBonus: { moveSpeedMult: 0.08, critChance: 0.08 },
    whereToFind: 'Western Riverbend Overlook Cache',
  },
  {
    slotNumber: 19,
    id: 'bridge_keystone',
    name: 'Bridge Keystone',
    rank: 'B',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#cbd5e1',
    icon: '🌉',
    shortEffect: 'Passive: +20 Max HP & +10% Attack Damage.',
    passiveBonus: { maxHp: 20, attackBonus: 0.1 },
    whereToFind: 'Hidden beneath the Ancient Stone River Bridge',
  },
  {
    slotNumber: 20,
    id: 'rulers_blessing',
    name: "Ruler's Blessing",
    rank: 'SS',
    family: 'relic',
    equipable: false,
    nenCost: 0,
    cooldownSec: 0,
    accentColor: '#f43f5e',
    icon: '🏆',
    shortEffect: 'CROWN RELIC: +50 Max HP, +25% Attack, +25% Nen Gain, +15% Speed!',
    passiveBonus: {
      maxHp: 50,
      attackBonus: 0.25,
      nenGainMult: 0.25,
      moveSpeedMult: 0.15,
    },
    whereToFind: 'Defeat the Spiritheart Guardian Boss at the Ancient Temple!',
  },
];

export const GREED_CARD_MAP: ReadonlyMap<GreedCardId, GreedCardDef> = new Map(
  GREED_CARDS_CATALOG.map((c) => [c.id, c])
);

export interface CardFusionRecipe {
  id: string;
  inputA: GreedCardId;
  inputB: GreedCardId;
  result: GreedCardId;
  description: string;
}

export const CARD_FUSION_RECIPES: ReadonlyArray<CardFusionRecipe> = [
  {
    id: 'fuse_thunder_step',
    inputA: 'tempest_gale',
    inputB: 'crimson_cleave',
    result: 'thunder_step',
    description: 'Fuse Gale + Flame mastery to forge S-Rank Thunder Step!',
  },
  {
    id: 'fuse_gamblers_dice',
    inputA: 'aegis_ward',
    inputB: 'spirit_sight',
    result: 'gamblers_dice',
    description: "Fuse Ward + Sight to forge S-Rank Gambler's Dice!",
  },
  {
    id: 'fuse_igris_wrath',
    inputA: 'crimson_cleave',
    inputB: 'thunder_step',
    result: 'igris_wrath',
    description: 'Fuse Flame + Lightning to forge SS-Rank Ultimate Igris Wrath!',
  },
];

export function getCardRankMultiplier(level: number): number {
  return 1 + Math.max(0, level - 1) * 0.18;
}

