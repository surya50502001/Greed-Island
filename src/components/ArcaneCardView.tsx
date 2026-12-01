import React from 'react';
import { AbilityLogo } from './AbilityLogos';
import { ChargeIcon } from './GameIcons';

export interface ArcaneCardViewProps {
  cardId: string;
  name: string;
  category: string;
  rarity: string;
  level?: number;
  maxLevel?: number;
  owned?: boolean;
  equippedSlot?: number | null;
  charges?: number | null;
  isSelected?: boolean;
  isActive?: boolean;
  cooldownSeconds?: number;
  compact?: boolean;
  onClick?: () => void;
  onDoubleClick?: () => void;
}

export interface RarityVisuals {
  label: string;
  accent: string;
  border: string;
  selectedBorder: string;
  surfaceTint: string;
  badgeBg: string;
}

export function getRarityVisuals(rarity: string): RarityVisuals {
  switch (rarity) {
    case 'Mythic':
      return {
        label: 'Mythic',
        accent: '#eab338',
        border: 'rgba(234, 179, 56, 0.46)',
        selectedBorder: '#facc15',
        surfaceTint: 'rgba(234, 179, 56, 0.08)',
        badgeBg: 'rgba(234, 179, 56, 0.14)',
      };
    case 'Epic':
      return {
        label: 'Epic',
        accent: '#c084fc',
        border: 'rgba(192, 132, 252, 0.4)',
        selectedBorder: '#d8b4fe',
        surfaceTint: 'rgba(192, 132, 252, 0.07)',
        badgeBg: 'rgba(192, 132, 252, 0.14)',
      };
    case 'Rare':
      return {
        label: 'Rare',
        accent: '#38bdf8',
        border: 'rgba(56, 189, 248, 0.36)',
        selectedBorder: '#7dd3fc',
        surfaceTint: 'rgba(56, 189, 248, 0.06)',
        badgeBg: 'rgba(56, 189, 248, 0.12)',
      };
    default:
      return {
        label: 'Common',
        accent: '#94a3b8',
        border: 'rgba(148, 163, 184, 0.3)',
        selectedBorder: '#cbd5e1',
        surfaceTint: 'rgba(148, 163, 184, 0.05)',
        badgeBg: 'rgba(148, 163, 184, 0.12)',
      };
  }
}

export function getRarityStars(rarity: string): number {
  switch (rarity) {
    case 'Mythic':
      return 5;
    case 'Epic':
      return 4;
    case 'Rare':
      return 3;
    default:
      return 2;
  }
}

export function resolveArtTheme(_cardId: string, category: string) {
  switch (category) {
    case 'Vanguard':
      return {
        accent: '#f97316',
        border: 'rgba(249, 115, 22, 0.35)',
        elementColor: '#fb923c',
        bg: '#13151c',
      };
    case 'Strider':
    case 'AERIAL SPELL':
      return {
        accent: '#38bdf8',
        border: 'rgba(56, 189, 248, 0.35)',
        elementColor: '#38bdf8',
        bg: '#13151c',
      };
    case 'Bastion':
      return {
        accent: '#6366f1',
        border: 'rgba(99, 102, 241, 0.35)',
        elementColor: '#818cf8',
        bg: '#13151c',
      };
    case 'Trickster':
    case 'ILLUSION':
      return {
        accent: '#c084fc',
        border: 'rgba(192, 132, 252, 0.35)',
        elementColor: '#c084fc',
        bg: '#13151c',
      };
    default:
      return {
        accent: '#eab338',
        border: 'rgba(234, 179, 56, 0.35)',
        elementColor: '#eab338',
        bg: '#13151c',
      };
  }
}

/**
 * Clean centered vector ability-logo container used in compact HUD hotbar slots
 * and Grimoire loadout bar thumbnails.
 */
export const CardArtScene: React.FC<{
  cardId: string;
  category: string;
  rarity?: string;
  locked?: boolean;
  iconSize?: number | string;
}> = ({ cardId, rarity = 'Common', locked = false, iconSize = '58%' }) => {
  const rarityVis = getRarityVisuals(rarity);
  const logoColor = locked ? '#64748b' : rarityVis.accent;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: '#12141b',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AbilityLogo
        cardId={cardId}
        size={iconSize}
        color={logoColor}
        strokeWidth={2.5}
      />
    </div>
  );
};

/**
 * Shared emblem header for the Grimoire selected-card inspector.
 * Uses the exact same AbilityLogo component as the card grid.
 */
export const CardDetailBanner: React.FC<{
  cardId: string;
  category: string;
  rarity?: string;
  locked?: boolean;
}> = ({ cardId, rarity = 'Common', locked = false }) => {
  const rarityVis = getRarityVisuals(rarity);
  const logoColor = locked ? '#64748b' : rarityVis.accent;

  return (
    <div
      style={{
        width: '100%',
        height: '92px',
        borderRadius: '6px',
        border: `1px solid ${locked ? 'rgba(100, 116, 139, 0.3)' : rarityVis.border}`,
        background: locked ? '#11131a' : `linear-gradient(180deg, ${rarityVis.surfaceTint} 0%, #11131a 100%)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
      }}
    >
      <AbilityLogo
        cardId={cardId}
        size={66}
        color={logoColor}
        strokeWidth={2.3}
      />
    </div>
  );
};

/** Direct alias to the shared AbilityLogo component. */
export const CardSvgEmblem: React.FC<{
  cardId: string;
  size?: number;
  color?: string;
}> = ({ cardId, size = 34, color = '#e2e8f0' }) => (
  <AbilityLogo cardId={cardId} size={size} color={color} />
);

/**
 * Grimoire Card View.
 *
 * Presents information strictly in order:
 * 1. Large, clear ability logo
 * 2. Ability name
 * 3. Rarity (with restrained rarity-specific border & accent)
 * 4. Level or ownership status
 */
export const ArcaneCardView: React.FC<ArcaneCardViewProps> = ({
  cardId,
  name,
  rarity,
  level = 1,
  owned = true,
  equippedSlot = null,
  charges = null,
  isSelected = false,
  isActive = false,
  cooldownSeconds = 0,
  compact = false,
  onClick,
  onDoubleClick,
}) => {
  const rarityVis = getRarityVisuals(rarity);
  const isLocked = !owned;
  const onCooldown = cooldownSeconds > 0;
  const outOfCharges = owned && charges !== null && charges <= 0;

  const borderColor = isActive
    ? '#eab338'
    : isSelected
      ? rarityVis.selectedBorder
      : isLocked
        ? 'rgba(100, 116, 139, 0.28)'
        : rarityVis.border;

  const boxShadow = isActive
    ? '0 0 0 1px rgba(234, 179, 56, 0.45), 0 4px 14px rgba(0, 0, 0, 0.5)'
    : isSelected
      ? `0 0 0 1px ${rarityVis.border}, 0 4px 12px rgba(0, 0, 0, 0.45)`
      : '0 2px 6px rgba(0, 0, 0, 0.35)';

  const logoColor = isLocked ? '#64748b' : isActive ? '#facc15' : rarityVis.accent;
  const logoSize = compact ? 50 : 56;

  const statusText = isLocked
    ? 'Locked'
    : outOfCharges
      ? `Lv.${level} · Empty`
      : `Lv.${level}`;

  return (
    <button
      type="button"
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      data-card-id={cardId}
      data-card-state={[
        isSelected ? 'selected' : '',
        isLocked ? 'locked' : 'owned',
        equippedSlot !== null ? 'equipped' : '',
        isActive ? 'active' : '',
        onCooldown ? 'cooldown' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: compact ? '106px' : '132px',
        padding: compact ? '8px 7px 7px' : '12px 10px 10px',
        borderRadius: '6px',
        border: `${isSelected || isActive ? '1.5px' : '1px'} solid ${borderColor}`,
        background: isSelected
          ? `linear-gradient(180deg, ${rarityVis.surfaceTint} 0%, #171a24 100%)`
          : isLocked
            ? '#101218'
            : `linear-gradient(180deg, ${rarityVis.surfaceTint} 0%, #13151e 100%)`,
        boxShadow,
        cursor: 'pointer',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: compact ? '3px' : '5px',
        overflow: 'hidden',
        textAlign: 'center',
        opacity: isLocked ? 0.62 : outOfCharges ? 0.72 : 1,
        transition: 'border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease',
      }}
    >
      {/* Top rarity hairline accent */}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '2px',
          background: isLocked ? 'rgba(100, 116, 139, 0.35)' : rarityVis.accent,
          opacity: isSelected || isActive ? 0.95 : 0.6,
          pointerEvents: 'none',
        }}
      />

      {/* Restrained corner state indicators (equipped slot / active state) */}
      {equippedSlot !== null && (
        <span
          title={`Equipped in Slot ${equippedSlot + 1}`}
          style={{
            position: 'absolute',
            top: '5px',
            left: '5px',
            padding: '1px 4.5px',
            borderRadius: '3px',
            background: '#1c1f2b',
            border: '1px solid rgba(234, 179, 56, 0.5)',
            color: '#f5e6c8',
            fontSize: '8.5px',
            fontWeight: 700,
            lineHeight: 1.25,
            pointerEvents: 'none',
          }}
        >
          #{equippedSlot + 1}
        </span>
      )}

      {isActive && (
        <span
          style={{
            position: 'absolute',
            top: '5px',
            right: '5px',
            padding: '1px 4px',
            borderRadius: '3px',
            background: 'rgba(234, 179, 56, 0.18)',
            border: '1px solid rgba(234, 179, 56, 0.65)',
            color: '#fde047',
            fontSize: '7.5px',
            fontWeight: 800,
            letterSpacing: '0.06em',
            lineHeight: 1.25,
            pointerEvents: 'none',
          }}
        >
          ON
        </span>
      )}

      {/* 1. Large, clear ability logo */}
      <div
        style={{
          flex: 1,
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          paddingTop: compact ? '2px' : '4px',
          minHeight: compact ? '42px' : '54px',
        }}
      >
        <AbilityLogo
          cardId={cardId}
          size={logoSize}
          color={logoColor}
          strokeWidth={2.4}
        />
      </div>

      {/* 2. Ability name */}
      <div
        style={{
          width: '100%',
          fontSize: compact ? '11px' : '12.5px',
          fontWeight: 600,
          color: isLocked ? '#94a3b8' : '#f5efe2',
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          letterSpacing: '0.01em',
        }}
      >
        {name}
      </div>

      {/* 3. Rarity */}
      <div
        style={{
          fontSize: compact ? '8.5px' : '9.5px',
          fontWeight: 700,
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: isLocked ? '#64748b' : rarityVis.accent,
          lineHeight: 1.15,
        }}
      >
        {rarityVis.label}
      </div>

      {/* 4. Level or ownership status */}
      <div
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '4px',
          fontSize: compact ? '9px' : '10px',
          fontWeight: 600,
          color: isLocked
            ? '#64748b'
            : outOfCharges
              ? '#f87171'
              : '#cbd5e1',
          lineHeight: 1.15,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span>{statusText}</span>
        {owned && charges !== null && charges > 0 && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '1.5px',
              color: '#7dd3fc',
            }}
          >
            <ChargeIcon size={8} color="#7dd3fc" />
            {charges}
          </span>
        )}
      </div>

      {/* Cooldown overlay */}
      {onCooldown && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'rgba(10, 12, 18, 0.74)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '2px',
            zIndex: 3,
          }}
        >
          <span
            className="gi-serif"
            style={{
              color: '#f7c948',
              fontSize: compact ? '15px' : '18px',
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {Math.ceil(cooldownSeconds)}s
          </span>
          <span
            style={{
              fontSize: '8px',
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#94a3b8',
            }}
          >
            Cooldown
          </span>
        </div>
      )}
    </button>
  );
};
