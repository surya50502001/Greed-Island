/**
 * ArcaneCardView.tsx
 * Physical Greed Island spell card with warm ivory parchment face, matte espresso frame,
 * muted metallic rarity trim, dark-ink vector crest, and clean scannable telemetry.
 */

import React from 'react';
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

const RARITY_RIM: Record<string, string> = {
  Common: '#8c7b65',
  Rare: '#4a7c9b',
  Epic: '#7e5a9b',
  Mythic: '#c99a3b',
  Legendary: '#b45309',
};

const ARCHETYPE_INK: Record<string, string> = {
  Vanguard: '#9a3412',
  Strider: '#0f766e',
  Bastion: '#1e40af',
  Trickster: '#6b21a8',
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
  const ink = '#1c1917';
  const seal = ARCHETYPE_INK[category] ?? '#78350f';

  const renderGlyph = () => {
    if (cardId === 'weapon' || cardId === 'crimson_cleave' || cardId === 'summon_weapon') {
      return (
        <g>
          <path d="M32 7 L36.5 22 L34.5 42 L29.5 42 L27.5 22 Z" fill={ink} />
          <path d="M21 42 L43 42 L41 45.5 L23 45.5 Z" fill={seal} />
          <rect x="30" y="45.5" width="4" height="10" rx="1" fill={ink} />
          <circle cx="32" cy="57" r="2.2" fill={seal} />
        </g>
      );
    }
    if (cardId === 'flight' || cardId === 'gale_flight' || cardId === 'windstep') {
      return (
        <g>
          <path
            d="M31 37 C20 35 12 25 9 15 C18 17 25 22 30 28 C25 20 20 13 18 8 C26 12 31 19 32 27 C33 19 38 12 46 8 C44 13 39 20 34 28 C39 22 46 17 55 15 C52 25 44 35 33 37 Z"
            fill={seal}
            opacity={0.85}
          />
          <path d="M32 52 L32 18 M25 25 L32 17 L39 25" stroke={ink} strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </g>
      );
    }
    if (cardId === 'invisibility' || cardId === 'phantom_cloak' || cardId === 'binder_insight' || cardId === 'mirage_decoy') {
      return (
        <g>
          <path
            d="M10 32 Q32 13 54 32 Q32 51 10 32 Z"
            fill="none"
            stroke={ink}
            strokeWidth="2.3"
          />
          <circle cx="32" cy="32" r="8.5" fill={seal} />
          <circle cx="32" cy="32" r="3.6" fill={ink} />
          <circle cx="29.5" cy="29.5" r="1.7" fill="#f3ead8" />
        </g>
      );
    }
    if (cardId === 'ignis_bolt' || cardId === 'blaze_nova' || cardId === 'searing_brand' || cardId === 'titan_surge') {
      return (
        <g>
          <path
            d="M32 8 C41 19 47 28 45 40 C43 49 38 54 32 55 C26 54 21 49 19 40 C17 28 24 19 32 8 Z"
            fill={seal}
          />
          <path
            d="M32 21 C37 28 38.5 34 37 42 C36 47 34 50 32 51 C30 50 28 47 27 42 C25.5 34 28 28 32 21 Z"
            fill="#f3ead8"
          />
        </g>
      );
    }
    if (cardId === 'aegis_barrier' || cardId === 'veil_sanctuary' || cardId === 'iron_resolve' || cardId === 'stone_bulwark') {
      return (
        <g>
          <path
            d="M32 9 L50 16 V32 C50 44 41 52 32 56 C23 52 14 44 14 32 V16 Z"
            fill="rgba(28, 25, 23, 0.1)"
            stroke={ink}
            strokeWidth="2.4"
          />
          <path d="M32 16 L43 20.5 V31 C43 39 37.5 45 32 48 C26.5 45 21 39 21 31 V20.5 Z" fill={seal} opacity={0.78} />
          <path d="M32 20 V44 M23 30 H41" stroke="#f3ead8" strokeWidth="2.1" strokeLinecap="round" />
        </g>
      );
    }
    if (cardId === 'mend_pulse') {
      return (
        <g>
          <circle cx="32" cy="32" r="20" fill="none" stroke={ink} strokeWidth="1.8" strokeDasharray="4 3" />
          <path d="M27 17 H37 V27 H47 V37 H37 V47 H27 V37 H17 V27 H27 Z" fill={seal} />
        </g>
      );
    }
    if (cardId === 'astral_passage' || cardId === 'gravity_snare' || cardId === 'spell_nullifier' || cardId === 'arcane_siphon' || cardId === 'hook_tether') {
      return (
        <g>
          <circle cx="32" cy="32" r="19" fill="none" stroke={ink} strokeWidth="2" />
          <ellipse cx="32" cy="32" rx="22" ry="8.5" transform="rotate(-28 32 32)" fill="none" stroke={seal} strokeWidth="2" />
          <ellipse cx="32" cy="32" rx="22" ry="8.5" transform="rotate(28 32 32)" fill="none" stroke={ink} strokeWidth="1.4" opacity={0.7} />
          <circle cx="32" cy="32" r="4.5" fill={seal} />
        </g>
      );
    }

    const catGlyph = category === 'Vanguard' ? 'I' : category === 'Strider' ? 'II' : category === 'Bastion' ? 'III' : 'IV';
    return (
      <g>
        <polygon points="32,10 52,32 32,54 12,32" fill="none" stroke={ink} strokeWidth="2" />
        <text x="32" y="38" textAnchor="middle" fill={seal} fontSize="18" fontFamily="Cinzel, Georgia, serif" fontWeight="bold">
          {catGlyph}
        </text>
      </g>
    );
  };

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" style={{ display: 'block', flexShrink: 0 }}>
      <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(68, 54, 38, 0.16)" strokeWidth="1" />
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
    onClick,
    onMouseEnter,
    onMouseLeave,
  }) => {
    const rimColor = isActive
      ? '#15803d'
      : isSelected
        ? '#eab308'
        : RARITY_RIM[rarity] ?? '#8c7b65';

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
          padding: '3px',
          borderRadius: '5px',
          border: `1.5px solid ${rimColor}`,
          background: '#1a1715',
          boxShadow: isSelected
            ? '0 10px 22px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(234, 179, 8, 0.45)'
            : isActive
              ? '0 6px 16px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(34, 197, 94, 0.5)'
              : '0 6px 14px rgba(0, 0, 0, 0.42)',
          cursor: 'pointer',
          textAlign: 'left',
          opacity: isLocked ? 0.58 : 1,
          filter: isLocked ? 'grayscale(0.55)' : 'none',
          transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
          display: 'flex',
        }}
      >
        {/* Aged Ivory Parchment Card Face */}
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: '2.5px',
            border: '1px solid rgba(87, 73, 56, 0.35)',
            background: '#f3ead8',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: compact ? '4px 4px 5px' : '6px 6px 7px',
            boxSizing: 'border-box',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {/* Top corner stamps: Level + Equipped Slot */}
          <div
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '2px',
              fontSize: compact ? '8.5px' : '9.5px',
              fontWeight: 700,
              color: '#57534e',
              letterSpacing: '0.02em',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
              <span>{isLocked ? 'Locked' : `Lv.${level}`}</span>
              {isSoulbound && <LockIcon size={8.5} color="#78350f" />}
            </span>
            {equippedSlot >= 0 ? (
              <span
                style={{
                  background: '#1c1917',
                  color: '#f3ead8',
                  padding: '0.5px 4px',
                  borderRadius: '2px',
                  fontSize: '8px',
                  fontWeight: 800,
                }}
              >
                {equippedSlot + 1}
              </span>
            ) : shortcut ? (
              <span style={{ color: '#78716c', fontWeight: 700 }}>{shortcut}</span>
            ) : null}
          </div>

          {/* Ink Emblem */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1 }}>
            <CardSvgEmblem
              cardId={cardId}
              category={category}
              size={compact ? 30 : 44}
            />
          </div>

          {/* Full Un-Truncated Card Name + Optional Ammo/Cooldown */}
          <div style={{ width: '100%', textAlign: 'center' }}>
            <div
              className="gi-serif"
              style={{
                fontSize: compact ? '9px' : '10.5px',
                fontWeight: 700,
                color: '#1c1917',
                lineHeight: 1.12,
                whiteSpace: 'normal',
                wordBreak: 'break-word',
              }}
            >
              {name}
            </div>

            {(cooldownSec > 0 || (!isLocked && isChargeBased && charges !== null) || isLocked || (!compact && copies > 0)) && (
              <div
                style={{
                  marginTop: '2px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px',
                  fontSize: '8.5px',
                  fontWeight: 800,
                }}
              >
                {cooldownSec > 0 ? (
                  <span style={{ color: '#b45309' }}>{Math.ceil(cooldownSec)}s</span>
                ) : !isLocked && isChargeBased && charges !== null ? (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '1.5px',
                      color: charges > 0 ? '#0369a1' : '#b91c1c',
                    }}
                  >
                    <ChargeIcon size={8} color={charges > 0 ? '#0369a1' : '#b91c1c'} />
                    {charges}
                  </span>
                ) : isLocked ? (
                  <span style={{ color: '#78716c' }}>{category}</span>
                ) : null}
                {!compact && !isLocked && copies > 0 && (
                  <span style={{ color: '#78350f' }}>+{copies}</span>
                )}
              </div>
            )}
          </div>
        </div>
      </button>
    );
  }
);

ArcaneCardView.displayName = 'ArcaneCardView';
