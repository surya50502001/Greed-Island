/**
 * ArcaneCardView.tsx
 * Self-explanatory kinetic anime spell cards: each card features an unmistakable
 * looping micro-animation showing what the spell actually does at a glance,
 * with zero shortcut-letter or badge clutter.
 */

import React, { useId } from 'react';
import { ChargeIcon, LockIcon } from './GameIcons';
import './CardArtAnimations.css';

export interface ArcaneCardVisualProps {
  cardId: string;
  name: string;
  rarity: string;
  category: string;
  accentColor: string;
  glowColor: string;
  level: number;
  copies?: number;
  charges?: number | null;
  isChargeBased?: boolean;
  isSoulbound?: boolean;
  equippedSlot?: number;
  cooldownSec?: number;
  isActive?: boolean;
  isSelected?: boolean;
  isLocked?: boolean;
  compact?: boolean;
  onClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

export function getRarityStars(rarity: string): number {
  if (rarity === 'Legendary' || rarity === 'Mythic') return 5;
  if (rarity === 'Epic') return 4;
  if (rarity === 'Rare') return 3;
  return 2;
}

export type CardArtTheme =
  | 'sword'
  | 'flight'
  | 'stealth'
  | 'fire'
  | 'shield'
  | 'heal'
  | 'portal'
  | 'beast'
  | 'arcane';

export function resolveArtTheme(cardId: string, category: string): CardArtTheme {
  if (
    cardId === 'weapon' ||
    cardId === 'crimson_cleave' ||
    cardId === 'summon_weapon' ||
    cardId === 'titan_surge'
  ) {
    return 'sword';
  }
  if (cardId === 'flight' || cardId === 'gale_flight' || cardId === 'windstep') {
    return 'flight';
  }
  if (
    cardId === 'invisibility' ||
    cardId === 'phantom_cloak' ||
    cardId === 'binder_insight' ||
    cardId === 'mirage_decoy'
  ) {
    return 'stealth';
  }
  if (cardId === 'ignis_bolt' || cardId === 'blaze_nova' || cardId === 'searing_brand') {
    return 'fire';
  }
  if (
    cardId === 'aegis_barrier' ||
    cardId === 'veil_sanctuary' ||
    cardId === 'iron_resolve' ||
    cardId === 'stone_bulwark'
  ) {
    return 'shield';
  }
  if (cardId === 'mend_pulse') {
    return 'heal';
  }
  if (
    cardId === 'astral_passage' ||
    cardId === 'accompany' ||
    cardId === 'return' ||
    cardId === 'drift' ||
    cardId === 'magnetic_force' ||
    cardId === 'gravity_snare' ||
    cardId === 'spell_nullifier' ||
    cardId === 'arcane_siphon' ||
    cardId === 'hook_tether'
  ) {
    return 'portal';
  }
  if (cardId === 'i_am_atomic') return 'arcane';
  if (/wolf|tamer|beast/i.test(cardId)) return 'beast';
  if (category === 'Vanguard') return 'fire';
  if (category === 'Strider') return 'flight';
  if (category === 'Bastion') return 'shield';
  return 'arcane';
}

const THEME_ACCENT: Record<CardArtTheme, { gem: string; gemLight: string; glow: string }> = {
  sword: { gem: '#f59e0b', gemLight: '#fde68a', glow: '#f59e0b' },
  flight: { gem: '#38bdf8', gemLight: '#bae6fd', glow: '#38bdf8' },
  fire: { gem: '#fb923c', gemLight: '#fef08a', glow: '#f97316' },
  portal: { gem: '#a855f7', gemLight: '#e9d5ff', glow: '#a855f7' },
  stealth: { gem: '#c084fc', gemLight: '#f3e8ff', glow: '#9333ea' },
  heal: { gem: '#22c55e', gemLight: '#bbf7d0', glow: '#22c55e' },
  shield: { gem: '#60a5fa', gemLight: '#dbeafe', glow: '#3b82f6' },
  beast: { gem: '#e8b948', gemLight: '#fef3c7', glow: '#eab308' },
  arcane: { gem: '#e8b948', gemLight: '#fef3c7', glow: '#c084fc' },
};

/** Renders the kinetic spell scene inside a normalized 120×120 viewBox. */
function renderKineticArtwork(cardId: string, category: string, accent: { gem: string; gemLight: string; glow: string }) {
  switch (cardId) {
    // ── WEAPON / SUMMON ENERGY SWORD: Sweeping crescent blade slash ──
    case 'weapon':
      return (
        <g>
          <path
            d="M24 72 C32 32, 74 22, 96 44"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="5"
            strokeLinecap="round"
            className="ca-arc-flash"
          />
          <path
            d="M28 74 C36 38, 74 28, 94 48"
            fill="none"
            stroke="#fef9c3"
            strokeWidth="2"
            strokeLinecap="round"
            className="ca-arc-flash"
          />
          <g className="ca-slash-sweep">
            <g transform="translate(60 66)">
              <path d="M0 -40 L4.5 -27 L3.5 10 L-3.5 10 L-4.5 -27 Z" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1.2" />
              <line x1="0" y1="-37" x2="0" y2="9" stroke="#ffffff" strokeWidth="1.4" />
              <path d="M-12 10 Q0 15 12 10 L10 14 Q0 18 -10 14 Z" fill="#f59e0b" />
              <rect x="-2.2" y="14" width="4.4" height="10" rx="1" fill="#451a03" />
              <circle cx="0" cy="25.5" r="3" fill="#fbbf24" />
            </g>
          </g>
          <circle cx="88" cy="36" r="2.2" fill="#fde047" className="ca-flare-pop" />
        </g>
      );

    // ── GALE FLIGHT / FLIGHT: Beating wings & upward wind currents ──
    case 'gale_flight':
    case 'flight':
      return (
        <g>
          <path d="M34 86 Q30 62 36 42" fill="none" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" className="ca-wind-rise-1" />
          <path d="M86 86 Q90 62 84 42" fill="none" stroke="#bae6fd" strokeWidth="2" strokeLinecap="round" className="ca-wind-rise-2" />
          <g className="ca-float-y">
            {/* Left wing */}
            <path
              d="M56 58 C42 40, 22 36, 18 46 C26 52, 32 58, 26 65 C38 66, 48 64, 56 62 Z"
              fill="#38bdf8"
              stroke="#e0f2fe"
              strokeWidth="1.2"
              className="ca-wing-l"
            />
            {/* Right wing */}
            <path
              d="M64 58 C78 40, 98 36, 102 46 C94 52, 88 58, 94 65 C82 66, 72 64, 64 62 Z"
              fill="#38bdf8"
              stroke="#e0f2fe"
              strokeWidth="1.2"
              className="ca-wing-r"
            />
            {/* Hunter silhouette center */}
            <circle cx="60" cy="52" r="5" fill="#f0f9ff" />
            <path d="M55 59 L60 56 L65 59 L63 75 L57 75 Z" fill="#bae6fd" />
          </g>
        </g>
      );

    // ── PHANTOM CLOAK / INVISIBILITY: Fading shadow hunter + ghostly outline ──
    case 'phantom_cloak':
    case 'invisibility':
      return (
        <g>
          {/* Dashed residual outline */}
          <path
            d="M60 27 C70 27, 77 35, 77 46 L86 88 L34 88 L43 46 C43 35, 50 27, 60 27 Z"
            fill="none"
            stroke="#c084fc"
            strokeWidth="1.5"
            strokeDasharray="4 4"
            opacity="0.6"
          />
          <g className="ca-stealth-fade">
            <path
              d="M60 27 C70 27, 77 35, 77 46 L86 88 L34 88 L43 46 C43 35, 50 27, 60 27 Z"
              fill="#1e1036"
              stroke="#e9d5ff"
              strokeWidth="1.6"
            />
            <circle cx="55.5" cy="46" r="2.2" fill="#f3e8ff" />
            <circle cx="64.5" cy="46" r="2.2" fill="#f3e8ff" />
          </g>
          {/* Crossed-out detection eye at top-right */}
          <g transform="translate(88 32)" opacity="0.9">
            <path d="M-9 0 Q0 -6 9 0 Q0 6 -9 0 Z" fill="none" stroke="#c084fc" strokeWidth="1.5" />
            <circle cx="0" cy="0" r="2.2" fill="#e9d5ff" />
            <line x1="-8" y1="6" x2="8" y2="-6" stroke="#f43f5e" strokeWidth="2" strokeLinecap="round" />
          </g>
        </g>
      );

    // ── MEND PULSE: Beating emerald pulse + rising healing '+' motes ──
    case 'mend_pulse':
      return (
        <g>
          <circle cx="60" cy="60" r="24" fill="none" stroke="#4ade80" strokeWidth="2" className="ca-nova-ring" />
          <g className="ca-pulse-beat">
            <path
              d="M60 80 C44 68, 36 58, 36 47 C36 39, 43 34, 50 34 C55 34, 58 37, 60 41 C62 37, 65 34, 70 34 C77 34, 84 39, 84 47 C84 58, 76 68, 60 80 Z"
              fill="#16a34a"
              stroke="#bbf7d0"
              strokeWidth="1.8"
            />
            <path d="M60 47 V63 M52 55 H68" stroke="#ecfdf5" strokeWidth="3.2" strokeLinecap="round" />
          </g>
          <path d="M32 52 V60 M28 56 H36" stroke="#86efac" strokeWidth="2.2" strokeLinecap="round" className="ca-float-plus-1" />
          <path d="M88 44 V52 M84 48 H92" stroke="#bbf7d0" strokeWidth="2.2" strokeLinecap="round" className="ca-float-plus-2" />
        </g>
      );

    // ── IGNIS BOLT: High-velocity fire lance streaking diagonally + impact flare ──
    case 'ignis_bolt':
      return (
        <g>
          <line x1="22" y1="92" x2="72" y2="42" stroke="#f97316" strokeWidth="3" strokeDasharray="5 4" opacity="0.45" />
          <g className="ca-lance-fly">
            <path d="M24 88 L78 34 L88 28 L82 40 L34 94 Z" fill="#f97316" />
            <path d="M40 74 L84 30 L68 50 Z" fill="#fde047" />
            <path d="M68 38 L92 24 L80 48 Z" fill="#fef9c3" />
          </g>
          <g transform="translate(88 28)" className="ca-flare-pop">
            <path d="M0 -14 L3 -3 L14 0 L3 3 L0 14 L-3 3 L-14 0 L-3 -3 Z" fill="#fef08a" />
          </g>
        </g>
      );

    // ── CRIMSON CLEAVE: Wide 180-degree forward crimson shockwave arc ──
    case 'crimson_cleave':
      return (
        <g>
          <g className="ca-cleave-wave">
            <path
              d="M28 76 C30 42, 66 24, 96 42 C72 34, 46 48, 40 78 Z"
              fill="#dc2626"
              stroke="#fca5a5"
              strokeWidth="1.6"
            />
            <path
              d="M34 74 C38 46, 68 32, 92 46"
              fill="none"
              stroke="#fef08a"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </g>
          <circle cx="78" cy="40" r="2.2" fill="#fca5a5" className="ca-flare-pop" />
        </g>
      );

    // ── TITAN SURGE: Gap-closing dash figure + ground shockwave smash ──
    case 'titan_surge':
      return (
        <g>
          <line x1="18" y1="54" x2="46" y2="54" stroke="#fdba74" strokeWidth="2.2" strokeLinecap="round" className="ca-chevron-1" />
          <line x1="20" y1="66" x2="42" y2="66" stroke="#ea580c" strokeWidth="2" strokeLinecap="round" className="ca-chevron-2" />
          <g className="ca-dash-lunge">
            <circle cx="56" cy="46" r="6" fill="#fed7aa" />
            <path d="M46 76 L54 54 L66 56 L62 78 Z" fill="#ea580c" stroke="#fef3c7" strokeWidth="1.2" />
          </g>
          <ellipse cx="84" cy="76" rx="14" ry="5" fill="none" stroke="#fbbf24" strokeWidth="2.4" className="ca-flare-pop" />
        </g>
      );

    // ── SEARING BRAND: Rotating flame reticle locking & branding target ──
    case 'searing_brand':
      return (
        <g>
          <circle cx="60" cy="58" r="24" fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeDasharray="8 5" className="ca-spin-slow" />
          <polygon points="60,30 84,58 60,86 36,58" fill="none" stroke="#fde68a" strokeWidth="1.6" className="ca-spin-rev" />
          <path
            d="M60 40 C67 49, 71 57, 68 66 C66 72, 63 75, 60 75 C57 75, 54 72, 52 66 C49 57, 53 49, 60 40 Z"
            fill="#f97316"
            className="ca-pulse-beat"
          />
          <circle cx="60" cy="61" r="4" fill="#fef9c3" />
        </g>
      );

    // ── BLAZE NOVA: Radial 360° fiery eruption rings ──
    case 'blaze_nova':
      return (
        <g>
          <circle cx="60" cy="58" r="28" fill="none" stroke="#f43f5e" strokeWidth="3.2" className="ca-nova-ring" />
          <circle cx="60" cy="58" r="24" fill="none" stroke="#fbbf24" strokeWidth="2.4" className="ca-nova-ring-delay" />
          <g className="ca-pulse-beat">
            <path
              d="M60 32 L66 48 L84 44 L70 58 L84 72 L66 68 L60 84 L54 68 L36 72 L50 58 L36 44 L54 48 Z"
              fill="#fb7185"
              stroke="#fef08a"
              strokeWidth="1.4"
            />
            <circle cx="60" cy="58" r="7" fill="#fef9c3" />
          </g>
        </g>
      );

    // ── ASTRAL PASSAGE: Figure warping through twin portals ──
    case 'astral_passage':
      return (
        <g>
          <ellipse cx="34" cy="60" rx="10" ry="20" fill="none" stroke="#a855f7" strokeWidth="2.6" />
          <ellipse cx="86" cy="56" rx="10" ry="20" fill="none" stroke="#e9d5ff" strokeWidth="2.6" />
          <path d="M36 58 Q60 32 84 54" fill="none" stroke="#c084fc" strokeWidth="2" strokeDasharray="4 3" />
          <g className="ca-warp-blink">
            <circle cx="60" cy="50" r="4.5" fill="#f3e8ff" />
            <path d="M55 68 L60 55 L65 68 Z" fill="#c084fc" />
          </g>
        </g>
      );

    // ── WINDSTEP: Sprinter + racing cyan wind chevrons ──
    case 'windstep':
      return (
        <g>
          <g className="ca-chevron-1">
            <path d="M26 44 L36 54 L26 64" fill="none" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M40 44 L50 54 L40 64" fill="none" stroke="#a5f3fc" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <g className="ca-chevron-2">
            <path d="M56 44 L66 54 L56 64" fill="none" stroke="#22d3ee" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <path d="M22 76 H96" stroke="#67e8f9" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
          <circle cx="78" cy="42" r="5" fill="#e0f2fe" className="ca-float-y" />
          <path d="M68 72 L76 49 L85 52 L80 72 Z" fill="#06b6d4" stroke="#cffafe" strokeWidth="1.2" />
        </g>
      );

    // ── HOOK TETHER: Energy grapple latching onto target & pulling ──
    case 'hook_tether':
      return (
        <g>
          <circle cx="88" cy="34" r="7" fill="none" stroke="#38bdf8" strokeWidth="2" opacity="0.75" />
          <circle cx="88" cy="34" r="3" fill="#bae6fd" />
          <g className="ca-hook-shoot">
            <line x1="28" y1="86" x2="78" y2="40" stroke="#38bdf8" strokeWidth="2.8" strokeDasharray="5 3" />
            <path d="M70 36 L82 36 L82 48" fill="none" stroke="#e0f2fe" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        </g>
      );

    // ── AEGIS BARRIER: Rotating hexagonal shield deflecting incoming bolts ──
    case 'aegis_barrier':
      return (
        <g>
          <polygon
            points="60,26 86,42 86,74 60,90 34,74 34,42"
            fill="rgba(59,130,246,0.18)"
            stroke="#60a5fa"
            strokeWidth="2.6"
            className="ca-dome-shimmer"
          />
          <polygon
            points="60,34 79,46 79,70 60,82 41,70 41,46"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="1.4"
            strokeDasharray="6 4"
            className="ca-spin-slow"
          />
          <circle cx="60" cy="50" r="5" fill="#e0f2fe" />
          <path d="M53 72 L60 56 L67 72 Z" fill="#93c5fd" />
          {/* Incoming red bolt deflecting off barrier */}
          <path d="M84 42 L96 34" stroke="#f87171" strokeWidth="3" strokeLinecap="round" className="ca-bolt-deflect" />
        </g>
      );

    // ── VEIL SANCTUARY: Protective dome blocking falling projectiles ──
    case 'veil_sanctuary':
      return (
        <g>
          <path
            d="M24 82 C24 44, 42 32, 60 32 C78 32, 96 44, 96 82 Z"
            fill="rgba(99,102,241,0.22)"
            stroke="#818cf8"
            strokeWidth="2.6"
            className="ca-dome-shimmer"
          />
          <line x1="22" y1="82" x2="98" y2="82" stroke="#c7d2fe" strokeWidth="2" />
          <circle cx="60" cy="60" r="4.5" fill="#e0e7ff" />
          <path d="M54 80 L60 65 L66 80 Z" fill="#a5b4fc" />
          <path d="M74 34 L86 24" stroke="#fb7185" strokeWidth="2.8" strokeLinecap="round" className="ca-bolt-deflect" />
        </g>
      );

    // ── IRON RESOLVE: Heavy armored crest resisting shockwave ──
    case 'iron_resolve':
      return (
        <g>
          <circle cx="60" cy="58" r="29" fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="6 4" className="ca-spin-rev" />
          <path
            d="M60 30 L82 40 V62 C82 76, 70 86, 60 90 C50 86, 38 76, 38 62 V40 Z"
            fill="#334155"
            stroke="#e2e8f0"
            strokeWidth="2.4"
            className="ca-pulse-beat"
          />
          <path d="M60 38 V80 M46 52 H74" stroke="#fbbf24" strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );

    // ── STONE BULWARK: Counter shield bouncing attack backward ──
    case 'stone_bulwark':
      return (
        <g>
          <path
            d="M36 34 H58 V78 L47 86 L36 78 Z"
            fill="#57534e"
            stroke="#e7e5e4"
            strokeWidth="2.2"
          />
          <path d="M62 56 L84 44 M76 42 L85 43 L83 52" fill="none" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="ca-reflect-arrow" />
        </g>
      );

    // ── SPELL NULLIFIER: Shattering incoming magic orb with glowing X ──
    case 'spell_nullifier':
      return (
        <g>
          <circle cx="60" cy="58" r="18" fill="rgba(232,121,249,0.22)" stroke="#e879f9" strokeWidth="2" className="ca-pulse-beat" />
          <path d="M40 38 L80 78 M80 38 L40 78" stroke="#f0abfc" strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="34" cy="60" r="2.2" fill="#f5d0fe" className="ca-flare-pop" />
          <circle cx="86" cy="54" r="2.2" fill="#f5d0fe" className="ca-flare-pop" />
        </g>
      );

    // ── BINDER INSIGHT: Sweeping golden eye beam scanning card silhouettes ──
    case 'binder_insight':
      return (
        <g>
          <rect x="28" y="64" width="16" height="22" rx="2" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.2" />
          <rect x="52" y="64" width="16" height="22" rx="2" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.2" />
          <rect x="76" y="64" width="16" height="22" rx="2" fill="#1e293b" stroke="#fbbf24" strokeWidth="1.2" />
          <polygon points="60,40 38,76 82,76" fill="rgba(251,191,36,0.2)" className="ca-eye-sweep" />
          <path d="M42 36 Q60 22 78 36 Q60 50 42 36 Z" fill="#0f172a" stroke="#fbbf24" strokeWidth="2" />
          <circle cx="60" cy="36" r="4.5" fill="#fef08a" />
        </g>
      );

    // ── MIRAGE DECOY: Figure splitting into solid + ghostly twin ──
    case 'mirage_decoy':
      return (
        <g>
          <g transform="translate(46 58)">
            <circle cx="0" cy="-14" r="5" fill="#f5d0fe" />
            <path d="M-7 16 L0 -8 L7 16 Z" fill="#d946ef" />
          </g>
          <g transform="translate(56 58)" className="ca-decoy-split">
            <circle cx="0" cy="-14" r="5" fill="none" stroke="#f0abfc" strokeWidth="1.6" strokeDasharray="3 2" />
            <path d="M-7 16 L0 -8 L7 16 Z" fill="rgba(217,70,239,0.28)" stroke="#f0abfc" strokeWidth="1.4" strokeDasharray="3 2" />
          </g>
        </g>
      );

    // ── GRAVITY SNARE: Singularity vortex pulling particles inward ──
    case 'gravity_snare':
      return (
        <g>
          <g className="ca-spin-slow">
            <circle cx="60" cy="58" r="28" fill="none" stroke="#7c3aed" strokeWidth="2" strokeDasharray="10 6" />
            <circle cx="60" cy="58" r="18" fill="none" stroke="#c4b5fd" strokeWidth="1.8" strokeDasharray="6 5" />
          </g>
          <circle cx="60" cy="58" r="8" fill="#1e1b4b" stroke="#ddd6fe" strokeWidth="2" className="ca-pulse-beat" />
          <circle cx="60" cy="58" r="3" fill="#c4b5fd" className="ca-suck-1" />
          <circle cx="60" cy="58" r="3" fill="#a78bfa" className="ca-suck-2" />
        </g>
      );

    // ── ARCANE SIPHON: Draining glowing energy stream from enemy to caster ──
    case 'arcane_siphon':
      return (
        <g>
          <circle cx="86" cy="58" r="11" fill="rgba(139,92,246,0.25)" stroke="#a78bfa" strokeWidth="2" />
          <circle cx="34" cy="58" r="11" fill="rgba(250,204,21,0.25)" stroke="#fde047" strokeWidth="2" className="ca-pulse-beat" />
          <line x1="46" y1="58" x2="74" y2="58" stroke="#c4b5fd" strokeWidth="1.6" strokeDasharray="3 3" />
          <circle cx="60" cy="58" r="3.2" fill="#ddd6fe" className="ca-siphon-1" />
          <circle cx="60" cy="58" r="2.6" fill="#fef08a" className="ca-siphon-2" />
        </g>
      );

    // ── ACCOMPANY: Squad of 3 golden comets flying together to a town ──
    case 'accompany':
      return (
        <g>
          {/* Destination town beacon */}
          <path d="M84 48 V34 L90 28 L96 34 V48 Z" fill="#fef08a" opacity="0.9" />
          {/* 3 arcing light-ray comets */}
          <path d="M22 80 Q50 34 86 38" fill="none" stroke="#f59e0b" strokeWidth="3.2" strokeLinecap="round" className="ca-comet-arc" />
          <path d="M26 88 Q56 44 88 42" fill="none" stroke="#fef08a" strokeWidth="2.4" strokeLinecap="round" className="ca-comet-arc" />
          <path d="M18 72 Q46 26 84 34" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" className="ca-comet-arc" />
        </g>
      );

    // ── RETURN: Single golden light beam recalling to home turret ──
    case 'return':
      return (
        <g>
          <path d="M52 78 V44 L60 32 L68 44 V78 Z" fill="#78350f" stroke="#fbbf24" strokeWidth="1.8" />
          <path d="M24 88 Q42 52 60 34" fill="none" stroke="#fde047" strokeWidth="3.4" strokeLinecap="round" className="ca-comet-arc" />
          <circle cx="60" cy="30" r="4.5" fill="#fef9c3" className="ca-pulse-beat" />
        </g>
      );

    // ── DRIFT: Winding violet portal arc to an unknown '?' island ──
    case 'drift':
      return (
        <g>
          <path d="M24 84 C36 42, 62 76, 82 36" fill="none" stroke="#c084fc" strokeWidth="3" strokeLinecap="round" className="ca-comet-arc" />
          <circle cx="84" cy="36" r="11" fill="rgba(94,234,212,0.18)" stroke="#5eead4" strokeWidth="1.8" className="ca-pulse-beat" />
          <text x="84" y="41" textAnchor="middle" fill="#ccfbf1" fontSize="14" fontWeight="800">?</text>
        </g>
      );

    // ── MAGNETIC FORCE: Blue-white lightning arc linking two hunter figures ──
    case 'magnetic_force':
      return (
        <g>
          <circle cx="32" cy="70" r="5" fill="#e0f2fe" />
          <path d="M26 86 L32 76 L38 86 Z" fill="#38bdf8" />
          <circle cx="88" cy="38" r="5" fill="#fef9c3" />
          <path d="M82 54 L88 44 L94 54 Z" fill="#0ea5e9" />
          <path d="M36 68 Q56 32 82 40" fill="none" stroke="#7dd3fc" strokeWidth="3.2" strokeLinecap="round" className="ca-comet-arc" />
        </g>
      );

    // ── I AM ATOMIC: Hooded Shadow silhouette + converging cobalt-violet rings + booming atomic dome/beam ──
    case 'i_am_atomic':
      return (
        <g>
          {/* Outer & inner counter-rotating atomic compression magic rings */}
          <circle
            cx="60"
            cy="64"
            r="40"
            fill="none"
            stroke="#6366f1"
            strokeWidth="1.8"
            strokeDasharray="6 4"
            className="ca-spin-slow"
          />
          <circle
            cx="60"
            cy="64"
            r="28"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="1.6"
            strokeDasharray="4 4"
            className="ca-spin-rev"
          />
          {/* Expanding atomic dome + vertical cobalt-violet sky pillar */}
          <path
            d="M46 102 L55 10 L65 10 L74 102 Z"
            fill="#a855f7"
            opacity="0.72"
            className="ca-atomic-pillar"
          />
          <circle
            cx="60"
            cy="66"
            r="34"
            fill="none"
            stroke="#c084fc"
            strokeWidth="2.8"
            className="ca-atomic-dome"
          />
          <circle
            cx="60"
            cy="66"
            r="24"
            fill="none"
            stroke="#7dd3fc"
            strokeWidth="2.2"
            className="ca-atomic-dome"
          />
          {/* Incandescent singularity flash core */}
          <circle cx="60" cy="64" r="11" fill="#e0f2fe" className="ca-atomic-core" />
          {/* Hooded Shadow Sovereign silhouette */}
          <path
            d="M60 28 C51 28 45 36 47 47 L38 78 L49 74 L60 88 L71 74 L82 78 L73 47 C75 36 69 28 60 28 Z"
            fill="#0b0816"
            stroke="#a855f7"
            strokeWidth="1.4"
          />
          {/* Piercing cobalt-violet eyes */}
          <ellipse cx="55.5" cy="43" rx="2.4" ry="1.2" fill="#38bdf8" />
          <ellipse cx="64.5" cy="43" rx="2.4" ry="1.2" fill="#38bdf8" />
          {/* Raised Shadow katana */}
          <line x1="69" y1="68" x2="88" y2="26" stroke="#c084fc" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="69" y1="68" x2="88" y2="26" stroke="#ffffff" strokeWidth="1.0" strokeLinecap="round" />
        </g>
      );

    // ── SUMMON WEAPON: Spinning golden rune ring cycling sword / axe / bow ──
    case 'summon_weapon':
      return (
        <g>
          <circle cx="60" cy="58" r="28" fill="none" stroke="#fbbf24" strokeWidth="1.8" strokeDasharray="5 4" className="ca-spin-slow" />
          <circle cx="60" cy="58" r="20" fill="none" stroke="#38bdf8" strokeWidth="1.4" strokeDasharray="3 3" className="ca-spin-rev" />
          {/* Weapon 1: Sword */}
          <g className="ca-cycle-1" transform="translate(60 58) rotate(-30)">
            <path d="M0 -24 L3 -16 L2.5 8 L-2.5 8 L-3 -16 Z" fill="#e0f2fe" />
            <rect x="-8" y="8" width="16" height="3" fill="#fbbf24" />
            <rect x="-2" y="11" width="4" height="7" fill="#78350f" />
          </g>
          {/* Weapon 2: Battle Axe */}
          <g className="ca-cycle-2" transform="translate(60 58) rotate(12)">
            <rect x="-2" y="-22" width="4" height="42" fill="#b45309" />
            <path d="M2 -18 C14 -20, 18 -6, 12 2 C8 -2, 4 -4, 2 -4 Z" fill="#bae6fd" stroke="#38bdf8" strokeWidth="1" />
          </g>
          {/* Weapon 3: Arcane Bow */}
          <g className="ca-cycle-3" transform="translate(60 58)">
            <path d="M-6 -20 C12 -10, 12 10, -6 20" fill="none" stroke="#fde047" strokeWidth="2.8" strokeLinecap="round" />
            <line x1="-6" y1="-20" x2="-6" y2="20" stroke="#e0f2fe" strokeWidth="1.2" />
            <line x1="-10" y1="0" x2="14" y2="0" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" />
          </g>
        </g>
      );

    // ── FALLBACK (Relic / Custom Cards) ──
    default: {
      const theme = resolveArtTheme(cardId, category);
      const tAcc = THEME_ACCENT[theme];
      return (
        <g>
          <circle cx="60" cy="58" r="25" fill="none" stroke={tAcc.gem} strokeWidth="1.6" strokeDasharray="5 3" className="ca-spin-slow" />
          <polygon points="60,30 82,58 60,86 38,58" fill="none" stroke={tAcc.gemLight} strokeWidth="1.8" className="ca-pulse-beat" />
          <circle cx="60" cy="58" r="6" fill={accent.gem} />
        </g>
      );
    }
  }
}

/**
 * Animated spell hologram floating over matte obsidian (#121116)
 * so players immediately recognize what each card does visually.
 */
export const CardArtScene: React.FC<{
  cardId: string;
  category: string;
  accentColor?: string;
  glowColor?: string;
}> = ({ cardId, category }) => {
  const uid = useId().replace(/:/g, '');
  const theme = resolveArtTheme(cardId, category);
  const accent = THEME_ACCENT[theme];
  const radId = `spot-${uid}`;

  return (
    <svg
      viewBox="0 0 120 120"
      preserveAspectRatio="xMidYMid slice"
      style={{ width: '100%', height: '100%', display: 'block', background: '#121116' }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={radId} cx="50%" cy="48%" r="48%">
          <stop offset="0%" stopColor={accent.glow} stopOpacity="0.4" />
          <stop offset="48%" stopColor={accent.glow} stopOpacity="0.12" />
          <stop offset="80%" stopColor="#121116" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="120" height="120" fill="#121116" />
      <circle cx="60" cy="58" r="54" fill={`url(#${radId})`} />
      {renderKineticArtwork(cardId, category, accent)}
    </svg>
  );
};

/**
 * Wide dramatic dark-obsidian kinetic banner artwork rendered at the top of the
 * Grimoire Card Detail Inspector.
 */
export const CardDetailBanner: React.FC<{
  cardId: string;
  category: string;
}> = ({ cardId, category }) => {
  const uid = useId().replace(/:/g, '');
  const theme = resolveArtTheme(cardId, category);
  const accent = THEME_ACCENT[theme];
  const radId = `ban-${uid}`;
  const fadeId = `fade-${uid}`;

  return (
    <svg
      viewBox="0 0 260 110"
      preserveAspectRatio="xMidYMid slice"
      style={{ width: '100%', height: '100%', display: 'block', background: '#0e0f15' }}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={radId} cx="52%" cy="46%" r="58%">
          <stop offset="0%" stopColor={accent.glow} stopOpacity="0.48" />
          <stop offset="50%" stopColor={accent.glow} stopOpacity="0.14" />
          <stop offset="85%" stopColor="#0e0f15" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={fadeId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="62%" stopColor="#121319" stopOpacity="0" />
          <stop offset="100%" stopColor="#121319" stopOpacity="1" />
        </linearGradient>
      </defs>

      <rect width="260" height="110" fill="#0e0f15" />
      <ellipse cx="136" cy="52" rx="115" ry="52" fill={`url(#${radId})`} />
      <g transform="translate(70, -4)">
        {renderKineticArtwork(cardId, category, accent)}
      </g>
      <rect width="260" height="110" fill={`url(#${fadeId})`} />
    </svg>
  );
};

export function CardSvgEmblem({
  cardId,
  category,
  size = 44,
}: {
  cardId: string;
  category: string;
  accentColor?: string;
  glowColor?: string;
  size?: number;
}) {
  return (
    <div style={{ width: size, height: size, borderRadius: '4px', overflow: 'hidden', flexShrink: 0 }}>
      <CardArtScene cardId={cardId} category={category} />
    </div>
  );
}

export const ArcaneCardView: React.FC<ArcaneCardVisualProps> = React.memo(
  ({
    cardId,
    name,
    rarity,
    category,
    level,
    charges = null,
    isChargeBased = false,
    isSoulbound = false,
    equippedSlot = -1,
    cooldownSec = 0,
    isActive = false,
    isSelected = false,
    isLocked = false,
    compact = false,
    onClick,
    onMouseEnter,
    onMouseLeave,
  }) => {
    const theme = resolveArtTheme(cardId, category);
    const accent = THEME_ACCENT[theme];

    const borderStyle = isSelected
      ? '2px solid #f7c948'
      : isActive
        ? '1.5px solid #4ade80'
        : '1px solid #967c4b';

    const boxShadow = isSelected
      ? '0 0 14px rgba(247, 201, 72, 0.58), 0 0 26px rgba(234, 179, 56, 0.25)'
      : isActive
        ? '0 0 10px rgba(74, 222, 128, 0.3)'
        : '0 4px 10px rgba(0, 0, 0, 0.48), inset 0 0 0 1px rgba(212, 175, 55, 0.14)';

    return (
      <button
        type="button"
        onClick={onClick}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        aria-label={`${name} (${rarity})`}
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          padding: 0,
          borderRadius: '6px',
          border: borderStyle,
          background: '#121116',
          boxShadow,
          cursor: 'pointer',
          textAlign: 'center',
          opacity: isLocked ? 0.55 : 1,
          filter: isLocked ? 'grayscale(0.55)' : 'none',
          transition: 'border-color 0.14s ease, box-shadow 0.14s ease, transform 0.14s ease',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        {/* Kinetic animated spell scene */}
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <CardArtScene cardId={cardId} category={category} />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(180deg, rgba(12,11,16,0.35) 0%, rgba(12,11,16,0) 34%, rgba(12,11,16,0.85) 100%)',
            }}
          />
        </div>

        {/* Top row: element gem + optional slot badge (left) | Lv.X + charge count (right) */}
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            padding: compact ? '4px 5px 0' : '6px 7px 0',
            width: '100%',
            pointerEvents: 'none',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3.5px' }}>
            <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
              <polygon points="5,0 10,5 5,10 0,5" fill={accent.gem} />
              <polygon points="5,1.6 8.4,5 5,5" fill={accent.gemLight} opacity="0.65" />
            </svg>
            {equippedSlot >= 0 && (
              <span
                style={{
                  background: '#eab338',
                  color: '#141210',
                  borderRadius: '3px',
                  padding: '0 4px',
                  fontSize: compact ? '8px' : '9px',
                  fontWeight: 800,
                  lineHeight: 1.25,
                }}
              >
                {equippedSlot + 1}
              </span>
            )}
          </span>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: '2px',
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2.5px',
                color: isLocked ? '#78716c' : '#f1f5f9',
                fontSize: compact ? '8.5px' : '10px',
                fontWeight: 600,
                lineHeight: 1,
                textShadow: '0 1px 2px rgba(0, 0, 0, 0.9)',
              }}
            >
              {isSoulbound && <LockIcon size={8} color="#eab338" />}
              <span>{isLocked ? 'Locked' : `Lv.${level}`}</span>
            </span>

            {!isLocked && isChargeBased && charges !== null && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '1.5px',
                  padding: '0 3.5px',
                  borderRadius: '3px',
                  background: 'rgba(14, 15, 21, 0.85)',
                  fontSize: '7.5px',
                  fontWeight: 700,
                  lineHeight: 1.25,
                  color: charges > 0 ? '#7dd3fc' : '#f87171',
                }}
              >
                <ChargeIcon size={6.5} color={charges > 0 ? '#7dd3fc' : '#f87171'} />
                <span>{charges}</span>
              </span>
            )}
          </div>
        </div>

        {/* Bottom Area: Crisp single-line bone-white Title */}
        <div
          style={{
            position: 'relative',
            zIndex: 2,
            padding: compact ? '0 3.5px 4px' : '0 6px 6px',
            width: '100%',
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              fontSize: compact ? '8.5px' : '11px',
              fontWeight: 600,
              letterSpacing: compact ? '-0.01em' : '0',
              color: '#f5efe2',
              lineHeight: 1.15,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              textShadow: '0 1px 3px rgba(0, 0, 0, 0.95)',
            }}
          >
            {name}
          </div>
        </div>

        {/* Full-card Cooldown Dimming Overlay */}
        {cooldownSec > 0 && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 4,
              background: 'rgba(8, 10, 14, 0.74)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <span
              className="gi-serif"
              style={{
                color: '#f7c948',
                fontSize: compact ? '13px' : '16px',
                fontWeight: 700,
                textShadow: '0 2px 6px rgba(0,0,0,0.9)',
              }}
            >
              {Math.ceil(cooldownSec)}s
            </span>
          </div>
        )}
      </button>
    );
  }
);

ArcaneCardView.displayName = 'ArcaneCardView';
