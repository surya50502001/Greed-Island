/**
 * ArcaneCardView.tsx
 * Crafted dark-fantasy relic card component with notched crest silhouette,
 * bespoke SVG archetype emblems, metallic rarity glow, and clean glass badges.
 */

import React from 'react';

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

const RARITY_BORDER: Record<string, string> = {
  Common: 'rgba(148, 163, 184, 0.55)',
  Rare: 'rgba(56, 189, 248, 0.78)',
  Epic: 'rgba(192, 132, 252, 0.85)',
  Mythic: 'rgba(251, 191, 36, 0.92)',
  Legendary: 'rgba(251, 146, 60, 0.95)',
};

export function CardSvgEmblem({
  cardId,
  category,
  accentColor,
  glowColor,
  size = 44,
}: {
  cardId: string;
  category: string;
  accentColor: string;
  glowColor: string;
  size?: number;
}) {
  const stroke = glowColor || '#fde68a';
  const fill = accentColor || '#38bdf8';

  const renderGlyph = () => {
    if (cardId === 'weapon' || cardId === 'crimson_cleave' || cardId === 'summon_weapon') {
      return (
        <g>
          <path
            d="M32 7 L37 22 L35 42 L29 42 L27 22 Z"
            fill={stroke}
            opacity={0.92}
          />
          <path d="M21 42 L43 42 L41 46 L23 46 Z" fill="#fbbf24" />
          <rect x="29.5" y="46" width="5" height="10" rx="1.5" fill="#94a3b8" />
          <path d="M16 18 Q32 8 48 18" stroke={fill} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </g>
      );
    }
    if (cardId === 'flight' || cardId === 'gale_flight' || cardId === 'windstep') {
      return (
        <g>
          <path
            d="M31 36 C20 34 11 24 8 14 C17 16 25 22 30 28 C25 20 20 13 18 8 C26 12 31 19 32 27 C33 19 38 12 46 8 C44 13 39 20 34 28 C39 22 47 16 56 14 C53 24 44 34 33 36 Z"
            fill={stroke}
            opacity={0.9}
          />
          <path d="M32 52 L32 18 M25 25 L32 17 L39 25" stroke="#ffffff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        </g>
      );
    }
    if (cardId === 'invisibility' || cardId === 'phantom_cloak' || cardId === 'binder_insight' || cardId === 'mirage_decoy') {
      return (
        <g>
          <path
            d="M10 32 Q32 12 54 32 Q32 52 10 32 Z"
            fill="rgba(15,23,42,0.7)"
            stroke={stroke}
            strokeWidth="2.4"
          />
          <circle cx="32" cy="32" r="9" fill={fill} opacity={0.9} />
          <circle cx="32" cy="32" r="4" fill="#090d16" />
          <circle cx="29" cy="29" r="2" fill="#ffffff" />
        </g>
      );
    }
    if (cardId === 'ignis_bolt' || cardId === 'blaze_nova' || cardId === 'searing_brand' || cardId === 'titan_surge') {
      return (
        <g>
          <path
            d="M32 8 C41 19 47 28 45 40 C43 49 38 54 32 55 C26 54 21 49 19 40 C17 28 24 19 32 8 Z"
            fill={fill}
            opacity={0.9}
          />
          <path
            d="M32 20 C37 27 39 34 37 42 C36 47 34 50 32 51 C30 50 28 47 27 42 C25 34 28 27 32 20 Z"
            fill="#fef08a"
          />
        </g>
      );
    }
    if (cardId === 'aegis_barrier' || cardId === 'veil_sanctuary' || cardId === 'iron_resolve' || cardId === 'stone_bulwark') {
      return (
        <g>
          <path
            d="M32 9 L50 16 V32 C50 44 41 52 32 56 C23 52 14 44 14 32 V16 Z"
            fill="rgba(30,41,59,0.75)"
            stroke={stroke}
            strokeWidth="2.5"
          />
          <path d="M32 16 L43 20.5 V31 C43 39 37.5 45 32 48 C26.5 45 21 39 21 31 V20.5 Z" fill={fill} opacity={0.45} />
          <path d="M32 20 V44 M23 30 H41" stroke="#f8fafc" strokeWidth="2.2" strokeLinecap="round" />
        </g>
      );
    }
    if (cardId === 'mend_pulse') {
      return (
        <g>
          <circle cx="32" cy="32" r="21" fill="none" stroke={stroke} strokeWidth="2" strokeDasharray="5 3" />
          <path d="M27 17 H37 V27 H47 V37 H37 V47 H27 V37 H17 V27 H27 Z" fill={fill} stroke="#ecfdf5" strokeWidth="1.5" />
        </g>
      );
    }
    if (cardId === 'astral_passage' || cardId === 'gravity_snare' || cardId === 'spell_nullifier' || cardId === 'arcane_siphon' || cardId === 'hook_tether') {
      return (
        <g>
          <circle cx="32" cy="32" r="20" fill="none" stroke={stroke} strokeWidth="2" opacity={0.85} />
          <ellipse cx="32" cy="32" rx="22" ry="9" transform="rotate(-28 32 32)" fill="none" stroke={fill} strokeWidth="2" />
          <ellipse cx="32" cy="32" rx="22" ry="9" transform="rotate(28 32 32)" fill="none" stroke="#f8fafc" strokeWidth="1.5" opacity={0.8} />
          <circle cx="32" cy="32" r="5" fill={stroke} />
        </g>
      );
    }

    // Fallback rune crest based on category
    const catGlyph = category === 'Vanguard' ? '✦' : category === 'Strider' ? '◈' : category === 'Bastion' ? '❖' : '✧';
    return (
      <g>
        <polygon points="32,9 53,32 32,55 11,32" fill="none" stroke={stroke} strokeWidth="2.2" />
        <text x="32" y="38" textAnchor="middle" fill={fill} fontSize="22" fontWeight="bold">
          {catGlyph}
        </text>
      </g>
    );
  };

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ display: 'block', flexShrink: 0 }}>
      <defs>
        <radialGradient id={`halo-${cardId}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={fill} stopOpacity="0.34" />
          <stop offset="100%" stopColor={fill} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="32" cy="32" r="28" fill={`url(#halo-${cardId})`} />
      {renderGlyph()}
    </svg>
  );
}

export const ArcaneCardView: React.FC<ArcaneCardVisualProps> = React.memo(
  ({
    cardId,
    name,
    rarity,
    category,
    accentColor,
    glowColor,
    level,
    copies = 0,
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
    usageCount = 0,
    onClick,
    onMouseEnter,
    onMouseLeave,
  }) => {
    const borderCol = isActive
      ? '#22c55e'
      : isSelected
        ? '#fde047'
        : RARITY_BORDER[rarity] ?? 'rgba(148, 163, 184, 0.5)';

    const clipShape =
      'polygon(10px 0%, calc(100% - 10px) 0%, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0% calc(100% - 10px), 0% 10px)';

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
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          textAlign: 'left',
          opacity: isLocked ? 0.56 : 1,
          filter: isLocked ? 'grayscale(0.45)' : 'none',
          transform: isSelected ? 'translateY(-3px) scale(1.03)' : 'none',
          transition: 'transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), filter 0.18s ease',
        }}
      >
        {/* Metallic beveled outer rim */}
        <div
          style={{
            width: '100%',
            height: '100%',
            padding: '1.5px',
            clipPath: clipShape,
            background: `linear-gradient(145deg, ${borderCol}, rgba(15,23,42,0.85) 55%, ${accentColor}88)`,
            boxShadow: isSelected || isActive ? `0 0 18px ${accentColor}55` : '0 8px 20px rgba(0,0,0,0.45)',
          }}
        >
          {/* Obsidian glass inner card */}
          <div
            style={{
              width: '100%',
              height: '100%',
              clipPath: clipShape,
              background: `radial-gradient(circle at 50% 24%, ${accentColor}26 0%, rgba(12, 16, 28, 0.96) 62%, rgba(7, 10, 18, 0.99) 100%)`,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: compact ? '6px 6px 7px' : '8px 8px 9px',
              boxSizing: 'border-box',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* Top meta strip */}
            <div
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '4px',
                fontSize: compact ? '9px' : '10px',
                fontWeight: 800,
                letterSpacing: '0.04em',
              }}
            >
              <span style={{ color: '#e2e8f0' }}>
                {isLocked ? 'LOCKED' : `Lv.${level}`}
                {isSoulbound ? ' 🔒' : ''}
              </span>
              {equippedSlot >= 0 ? (
                <span
                  style={{
                    color: '#38bdf8',
                    background: 'rgba(56, 189, 248, 0.16)',
                    padding: '1px 5px',
                    borderRadius: '99px',
                  }}
                >
                  S{equippedSlot + 1}
                </span>
              ) : shortcut ? (
                <span style={{ color: '#94a3b8' }}>{shortcut}</span>
              ) : null}
            </div>

            {/* Central emblem */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1 }}>
              <CardSvgEmblem
                cardId={cardId}
                category={category}
                accentColor={accentColor}
                glowColor={glowColor}
                size={compact ? 38 : 48}
              />
            </div>

            {/* Title & resource footer */}
            <div style={{ width: '100%', textAlign: 'center' }}>
              <div
                style={{
                  fontSize: compact ? '10px' : '11px',
                  fontWeight: 800,
                  color: '#f8fafc',
                  lineHeight: 1.15,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {name}
              </div>
              <div
                style={{
                  marginTop: '3px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  fontSize: '9px',
                  fontWeight: 700,
                }}
              >
                {cooldownSec > 0 ? (
                  <span style={{ color: '#fde047' }}>⏳ {Math.ceil(cooldownSec)}s</span>
                ) : !isLocked && isChargeBased && charges !== null ? (
                  <span style={{ color: charges > 0 ? '#38bdf8' : '#ef4444' }}>⚡ {charges}</span>
                ) : !isLocked ? (
                  <span style={{ color: '#6ee7b7' }}>∞ Ready</span>
                ) : (
                  <span style={{ color: '#64748b' }}>{category}</span>
                )}
                {!isLocked && copies > 0 && (
                  <span style={{ color: '#fbbf24' }}>· {copies}c</span>
                )}
                {usageCount > 0 && (
                  <span style={{ color: '#c084fc' }} title={`Cast/used ${usageCount} times`}>
                    ★{usageCount}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </button>
    );
  }
);
