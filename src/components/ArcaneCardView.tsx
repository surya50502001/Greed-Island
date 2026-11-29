/**
 * ArcaneCardView.tsx
 * Dark-obsidian matte Greed Island spell cards with crisp antique-gold hairline rims,
 * corner element diamond gem, plain top-right Lv.X readout, centered spotlight spell emblems,
 * and wide inspector banner artwork matching the Full Grimoire visual style.
 */

import React, { useId } from 'react';
import { ChargeIcon, LockIcon } from './GameIcons';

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
  shortcut?: string;
  compact?: boolean;
  usageCount?: number;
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
    cardId === 'gravity_snare' ||
    cardId === 'spell_nullifier' ||
    cardId === 'arcane_siphon' ||
    cardId === 'hook_tether'
  ) {
    return 'portal';
  }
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

/**
 * Clean centered focal spell emblem floating over matte obsidian (#121116)
 * with a restrained soft radial spotlight — zero busy gradients or cartoon backgrounds.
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
          <stop offset="0%" stopColor={accent.glow} stopOpacity="0.36" />
          <stop offset="44%" stopColor={accent.glow} stopOpacity="0.1" />
          <stop offset="76%" stopColor="#121116" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="120" height="120" fill="#121116" />
      <circle cx="60" cy="58" r="54" fill={`url(#${radId})`} />

      {theme === 'sword' && (
        <g transform="translate(60 58) rotate(-32)">
          {/* Clean steel longsword with warm gold hilt */}
          <path d="M0 -36 L5 -24 L4 14 L-4 14 L-5 -24 Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.9" />
          <line x1="0" y1="-33" x2="0" y2="13" stroke="#ffffff" strokeWidth="1.4" />
          <path d="M-13 14 Q0 19 13 14 L11 18 Q0 22 -11 18 Z" fill="#d4af37" />
          <rect x="-2.4" y="18" width="4.8" height="12" rx="1" fill="#452719" />
          <circle cx="0" cy="32" r="3.4" fill="#d4af37" />
        </g>
      )}

      {theme === 'flight' && (
        <g>
          {/* Swirling cyan wind vortex */}
          <path
            d="M32 62 C32 42 50 32 68 36 C82 39 90 52 84 66 C78 79 62 84 50 77 C41 72 40 60 48 53 C55 47 67 49 71 57 C73 63 68 69 61 69 C56 69 53 65 55 60"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M27 52 C33 35 53 26 73 30 C90 34 97 51 90 67"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.85"
          />
          <circle cx="88" cy="36" r="2" fill="#e0f2fe" />
          <circle cx="34" cy="76" r="1.8" fill="#7dd3fc" />
          <circle cx="82" cy="80" r="1.6" fill="#38bdf8" />
        </g>
      )}

      {theme === 'fire' && (
        <g>
          {/* Crisp layered teardrop flame + floating sparks */}
          <path
            d="M60 22 C74 39 83 54 79 73 C76 85 68 92 60 92 C52 92 44 85 41 73 C37 54 46 39 60 22 Z"
            fill="#f97316"
          />
          <path
            d="M60 36 C69 49 74 61 71 74 C69 83 65 87 60 87 C55 87 51 83 49 74 C46 61 51 49 60 36 Z"
            fill="#fbbf24"
          />
          <path
            d="M60 52 C65 61 67 69 65 77 C64 82 62 84 60 84 C58 84 56 82 55 77 C53 69 55 61 60 52 Z"
            fill="#fef9c3"
          />
          <circle cx="42" cy="40" r="1.7" fill="#fde047" />
          <circle cx="80" cy="44" r="1.5" fill="#fb923c" />
          <circle cx="77" cy="29" r="1.3" fill="#fef08a" />
        </g>
      )}

      {theme === 'portal' && (
        <g>
          {/* Luminous violet dimensional archway */}
          <path
            d="M36 90 V52 C36 36 46 27 60 27 C74 27 84 36 84 52 V90"
            fill="none"
            stroke="#c084fc"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          <path
            d="M42 90 V54 C42 41 49 34 60 34 C71 34 78 41 78 54 V90 Z"
            fill="#7e22ce"
            opacity="0.72"
          />
          <path
            d="M49 90 V57 C49 47 54 42 60 42 C66 42 71 47 71 57 V90 Z"
            fill="#f3e8ff"
            opacity="0.92"
          />
          <circle cx="32" cy="36" r="1.6" fill="#d8b4fe" />
          <circle cx="88" cy="40" r="1.8" fill="#c084fc" />
        </g>
      )}

      {theme === 'stealth' && (
        <g>
          {/* Hooded obsidian cloak with glowing twin eyes */}
          <path
            d="M60 25 C71 25 78 34 78 45 L87 90 L33 90 L42 45 C42 34 49 25 60 25 Z"
            fill="#090710"
            stroke="#c084fc"
            strokeWidth="1.6"
          />
          <path
            d="M60 33 C66 33 70 39 70 46 C70 53 66 58 60 58 C54 58 50 53 50 46 C50 39 54 33 60 33 Z"
            fill="#040308"
          />
          <circle cx="55.5" cy="45" r="2.1" fill="#f3e8ff" />
          <circle cx="64.5" cy="45" r="2.1" fill="#f3e8ff" />
          <circle cx="35" cy="46" r="1.4" fill="#c084fc" opacity="0.85" />
          <circle cx="85" cy="52" r="1.6" fill="#a855f7" opacity="0.85" />
        </g>
      )}

      {theme === 'heal' && (
        <g>
          {/* Luminous emerald sprout */}
          <path d="M60 88 V48" stroke="#4ade80" strokeWidth="2.8" strokeLinecap="round" />
          <path
            d="M60 58 C46 58 37 48 39 36 C51 36 60 45 60 58 Z"
            fill="#22c55e"
            stroke="#bbf7d0"
            strokeWidth="1"
          />
          <path
            d="M60 52 C60 39 69 30 81 30 C83 42 74 52 60 52 Z"
            fill="#4ade80"
            stroke="#dcfce7"
            strokeWidth="1"
          />
          <circle cx="43" cy="70" r="1.6" fill="#86efac" />
          <circle cx="78" cy="64" r="1.8" fill="#4ade80" />
          <circle cx="60" cy="27" r="1.5" fill="#bbf7d0" />
        </g>
      )}

      {theme === 'shield' && (
        <g>
          {/* Dark sapphire heraldic ward shield */}
          <path
            d="M60 26 L83 35 V57 C83 74 72 86 60 92 C48 86 37 74 37 57 V35 Z"
            fill="#0f172a"
            stroke="#93c5fd"
            strokeWidth="2.2"
          />
          <path
            d="M60 34 L75 40 V57 C75 69 68 78 60 83 C52 78 45 69 45 57 V40 Z"
            fill="#1d4ed8"
            opacity="0.55"
          />
          <path d="M60 41 V76 M48 56 H72" stroke="#dbeafe" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      )}

      {(theme === 'beast' || theme === 'arcane') && (
        <g>
          <circle cx="60" cy="58" r="24" fill="none" stroke={accent.gem} strokeWidth="1.5" strokeDasharray="5 3" />
          <polygon points="60,30 80,58 60,86 40,58" fill="none" stroke={accent.gemLight} strokeWidth="1.8" />
          <circle cx="60" cy="58" r="6" fill={accent.gem} />
        </g>
      )}
    </svg>
  );
};

/**
 * Wide dramatic dark-obsidian banner artwork rendered at the top of the
 * Full Grimoire right-hand Card Detail Inspector.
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

      {theme === 'fire' && (
        <g>
          {/* High-velocity diagonal fire lance matching Ignis Bolt reference */}
          <path d="M56 96 L154 24 L172 16 L158 34 L72 102 Z" fill="#f97316" opacity="0.85" />
          <path d="M90 76 L166 20 L146 42 Z" fill="#fef08a" />
          <path d="M128 36 C144 24 166 15 184 12 C175 26 160 40 144 48 Z" fill="#fde047" />
          <circle cx="88" cy="48" r="2" fill="#fde047" />
          <circle cx="192" cy="44" r="2.2" fill="#fb923c" />
          <circle cx="116" cy="82" r="1.6" fill="#fdba74" />
          <circle cx="198" cy="24" r="1.4" fill="#fef9c3" />
        </g>
      )}

      {theme === 'sword' && (
        <g transform="translate(132 54) rotate(-52)">
          <path d="M0 -62 L7 -42 L5.5 28 L-5.5 28 L-7 -42 Z" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1" />
          <line x1="0" y1="-58" x2="0" y2="26" stroke="#ffffff" strokeWidth="1.6" />
          <path d="M-18 28 Q0 34 18 28 L15 33 Q0 38 -15 33 Z" fill="#d4af37" />
          <rect x="-3" y="33" width="6" height="18" rx="1.2" fill="#452719" />
          <circle cx="0" cy="54" r="4" fill="#d4af37" />
        </g>
      )}

      {theme === 'flight' && (
        <g>
          <path
            d="M42 74 C76 42 128 24 196 36 C162 46 132 62 110 78"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M66 86 C108 58 158 46 218 54"
            fill="none"
            stroke="#bae6fd"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="176" cy="36" r="2.5" fill="#e0f2fe" />
          <circle cx="96" cy="42" r="2" fill="#7dd3fc" />
        </g>
      )}

      {theme === 'portal' && (
        <g>
          <path
            d="M96 106 V48 C96 28 112 18 130 18 C148 18 164 28 164 48 V106"
            fill="none"
            stroke="#c084fc"
            strokeWidth="4.5"
          />
          <path
            d="M106 106 V50 C106 34 116 26 130 26 C144 26 154 34 154 50 V106 Z"
            fill="#a855f7"
            opacity="0.7"
          />
          <path
            d="M118 106 V54 C118 42 123 36 130 36 C137 36 142 42 142 54 V106 Z"
            fill="#f3e8ff"
            opacity="0.9"
          />
        </g>
      )}

      {theme === 'stealth' && (
        <g>
          <path
            d="M130 18 C145 18 155 30 155 46 L172 106 L88 106 L105 46 C105 30 115 18 130 18 Z"
            fill="#07050c"
            stroke="#c084fc"
            strokeWidth="1.8"
          />
          <circle cx="122" cy="45" r="2.6" fill="#f3e8ff" />
          <circle cx="138" cy="45" r="2.6" fill="#f3e8ff" />
        </g>
      )}

      {theme === 'heal' && (
        <g>
          <path d="M130 98 V40" stroke="#4ade80" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M130 56 C108 56 96 42 100 26 C117 26 130 39 130 56 Z" fill="#22c55e" stroke="#bbf7d0" strokeWidth="1.2" />
          <path d="M130 48 C130 32 143 20 160 20 C163 36 150 48 130 48 Z" fill="#4ade80" stroke="#dcfce7" strokeWidth="1.2" />
          <circle cx="88" cy="64" r="2" fill="#86efac" />
          <circle cx="174" cy="56" r="2.2" fill="#4ade80" />
        </g>
      )}

      {theme === 'shield' && (
        <g>
          <path
            d="M130 18 L166 31 V60 C166 82 149 96 130 103 C111 96 94 82 94 60 V31 Z"
            fill="#0f172a"
            stroke="#93c5fd"
            strokeWidth="2.4"
          />
          <path d="M130 36 V84 M112 56 H148" stroke="#dbeafe" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      )}

      {(theme === 'beast' || theme === 'arcane') && (
        <g>
          <circle cx="130" cy="54" r="32" fill="none" stroke={accent.gem} strokeWidth="1.8" strokeDasharray="6 4" />
          <polygon points="130,18 162,54 130,90 98,54" fill="none" stroke={accent.gemLight} strokeWidth="2" />
          <circle cx="130" cy="54" r="8" fill={accent.gem} />
        </g>
      )}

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
    shortcut,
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
        {/* Clean centered dark-spotlight vector artwork */}
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <CardArtScene cardId={cardId} category={category} />
        </div>

        {/* Top row: colored diamond + shortcut keycap (left) | Lv.X + right sub-line S-slot / charge pill */}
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
            {shortcut ? (
              <span
                style={{
                  background: '#eab338',
                  color: '#141210',
                  borderRadius: '3px',
                  padding: '0 4px',
                  fontSize: '9px',
                  fontWeight: 800,
                  lineHeight: 1.25,
                }}
              >
                {shortcut}
              </span>
            ) : (
              equippedSlot >= 0 && (
                <span
                  style={{
                    background: '#eab338',
                    color: '#141210',
                    borderRadius: '3px',
                    padding: '0 4px',
                    fontSize: compact ? '7.5px' : '8.5px',
                    fontWeight: 800,
                    lineHeight: 1.25,
                  }}
                >
                  {equippedSlot + 1}
                </span>
              )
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

            {((shortcut && equippedSlot >= 0) || (!isLocked && isChargeBased && charges !== null)) && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                {shortcut && equippedSlot >= 0 && (
                  <span
                    style={{
                      padding: '0 3px',
                      borderRadius: '3px',
                      background: 'rgba(14, 15, 21, 0.85)',
                      color: '#eab338',
                      fontSize: '7.5px',
                      fontWeight: 700,
                      lineHeight: 1.25,
                    }}
                  >
                    S{equippedSlot + 1}
                  </span>
                )}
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
