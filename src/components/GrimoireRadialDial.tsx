/**
 * GrimoireRadialDial.tsx
 * Real-time, non-blocking spinning Arcane Radial Dial for instant combat spell switching.
 *
 * Design principles:
 * - Zero time dilation / zero slow-mo (100% fair in multiplayer).
 * - Center-clear transparent layout so the player retains full battlefield sightlines
 *   and uninterrupted WASD movement while choosing or swapping cards.
 * - Sorts cards by usage preference (`getPreferredCardIds`) so favorite spells stay up front.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CARD_DEFINITIONS, CardDefinition } from '../types/game';
import { ActiveCardSlotIndex, AnyCardId, CardCooldownMap, DEFAULT_MAX_CARD_LEVEL } from '../domain/cards/types';
import {
  MAX_CARD_LEVEL,
  getCardCooldownAtLevel,
  getCardPowerAtLevel,
  getMasterCard,
} from '../core/cards';
import { PlayerDeckState, getPreferredCardIds } from '../core/playerDeckStore';
import { ArcaneCardView } from './ArcaneCardView';

interface GrimoireRadialDialProps {
  isOpen: boolean;
  deckState: PlayerDeckState;
  cooldowns: CardCooldownMap;
  isFlying: boolean;
  hasWeapon: boolean;
  isInvisible: boolean;
  onCastCard: (cardId: AnyCardId) => void;
  onEquipCard: (cardId: AnyCardId, slot: ActiveCardSlotIndex) => void;
  onOpenFullBinder: () => void;
  onClose: () => void;
}

const SLOTS_PER_RING = 8;

function resolveCardMeta(cardId: string): CardDefinition<AnyCardId> {
  const master = getMasterCard(cardId);
  if (master) {
    return {
      id: master.id,
      name: master.name,
      category: master.category,
      rarity: master.rarity,
      description: master.description,
      accentColor: master.accentColor,
      glowColor: master.glowColor,
      maxLevel: MAX_CARD_LEVEL,
      cooldownSeconds: master.baseCooldown,
    };
  }
  const legacy = CARD_DEFINITIONS.find((c) => c.id === cardId);
  if (legacy) return legacy;
  return {
    id: cardId,
    name: cardId.replace(/_/g, ' '),
    category: 'BOSS RELIC',
    rarity: 'Mythic',
    description: 'Arcane relic card.',
    accentColor: '#c084fc',
    glowColor: '#fde047',
    maxLevel: DEFAULT_MAX_CARD_LEVEL,
    cooldownSeconds: 0,
  };
}

export const GrimoireRadialDial: React.FC<GrimoireRadialDialProps> = ({
  isOpen,
  deckState,
  cooldowns,
  isFlying,
  hasWeapon,
  isInvisible,
  onCastCard,
  onEquipCard,
  onOpenFullBinder,
  onClose,
}) => {
  const preferredIds = useMemo(() => getPreferredCardIds(deckState), [deckState]);
  const totalPages = Math.max(1, Math.ceil(preferredIds.length / SLOTS_PER_RING));

  const [page, setPage] = useState(0);
  const [spinDeg, setSpinDeg] = useState(0);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setEntered(false);
      setHoveredCardId(null);
      return;
    }
    setPage(0);
    setSpinDeg(0);
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  const spinPage = useCallback(
    (dir: -1 | 1) => {
      if (totalPages <= 1) return;
      setPage((prev) => (prev + dir + totalPages) % totalPages);
      setSpinDeg((prev) => prev + dir * 45);
    },
    [totalPages]
  );

  // Wheel spin + Q/E spin + 1-4 hover hot-swap + Tab to Full Binder
  useEffect(() => {
    if (!isOpen) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 4) return;
      spinPage(e.deltaY > 0 ? 1 : -1);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyQ') {
        e.preventDefault();
        spinPage(-1);
        return;
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        spinPage(1);
        return;
      }
      // Pressing 1-4 while hovering a card hot-swaps it straight into that slot!
      if (hoveredCardId) {
        const slotMap: Record<string, ActiveCardSlotIndex> = {
          Digit1: 0,
          Digit2: 1,
          Digit3: 2,
          Digit4: 3,
        };
        const slotIdx = slotMap[e.code];
        if (slotIdx !== undefined) {
          e.preventDefault();
          e.stopPropagation();
          onEquipCard(hoveredCardId, slotIdx);
        }
      }
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen, hoveredCardId, spinPage, onEquipCard, onOpenFullBinder]);

  if (!isOpen) return null;

  const pageIds = preferredIds.slice(page * SLOTS_PER_RING, (page + 1) * SLOTS_PER_RING);
  const ringRadius = typeof window !== 'undefined' && window.innerWidth < 760 ? 148 : 205;

  const hoveredOwned = hoveredCardId ? deckState.ownedCards[hoveredCardId] : undefined;
  const hoveredDef = hoveredCardId ? resolveCardMeta(hoveredCardId) : null;
  const hoveredMaster = hoveredCardId ? getMasterCard(hoveredCardId) : undefined;
  const hoveredPower =
    hoveredMaster && hoveredOwned ? getCardPowerAtLevel(hoveredMaster, hoveredOwned.level) : null;
  const hoveredCd =
    hoveredMaster && hoveredOwned ? getCardCooldownAtLevel(hoveredMaster, hoveredOwned.level) : null;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 92,
        pointerEvents: 'none', // Never block world visibility or movement!
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Subtle central arcane ring (pointer-events: none so character sightline is clear) */}
      <div
        style={{
          position: 'relative',
          width: `${ringRadius * 2 + 130}px`,
          height: `${ringRadius * 2 + 130}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: entered ? 'scale(1)' : 'scale(0.68)',
          opacity: entered ? 1 : 0,
          transition: 'transform 0.24s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease',
        }}
      >
        {/* Rotating SVG rune compass ring */}
        <svg
          width={ringRadius * 2 + 80}
          height={ringRadius * 2 + 80}
          viewBox="0 0 400 400"
          style={{
            position: 'absolute',
            pointerEvents: 'none',
            transform: `rotate(${spinDeg}deg)`,
            transition: 'transform 0.36s cubic-bezier(0.16, 1, 0.3, 1)',
            filter: 'drop-shadow(0 0 18px rgba(56, 189, 248, 0.25))',
          }}
        >
          <circle
            cx="200"
            cy="200"
            r="176"
            fill="none"
            stroke="rgba(212, 175, 55, 0.28)"
            strokeWidth="1.5"
            strokeDasharray="8 6"
          />
          <circle
            cx="200"
            cy="200"
            r="116"
            fill="none"
            stroke="rgba(56, 189, 248, 0.22)"
            strokeWidth="1.2"
          />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
            <line
              key={deg}
              x1="200"
              y1="24"
              x2="200"
              y2="38"
              stroke="rgba(251, 191, 36, 0.45)"
              strokeWidth="1.5"
              transform={`rotate(${deg} 200 200)`}
            />
          ))}
        </svg>

        {/* Radial Cards */}
        {pageIds.map((cardId, i) => {
          const count = Math.max(1, pageIds.length);
          const angleRad = ((i / count) * Math.PI * 2) - Math.PI / 2;
          const x = Math.cos(angleRad) * ringRadius;
          const y = Math.sin(angleRad) * ringRadius;

          const def = resolveCardMeta(cardId);
          const master = getMasterCard(cardId);
          const owned = deckState.ownedCards[cardId];
          const equippedSlot = deckState.activeDeck.indexOf(cardId);
          const isHovered = hoveredCardId === cardId;
          const isActive =
            ((cardId === 'flight' || cardId === 'gale_flight') && isFlying) ||
            (cardId === 'weapon' && hasWeapon) ||
            ((cardId === 'invisibility' || cardId === 'phantom_cloak') && isInvisible);

          return (
            <div
              key={cardId}
              onMouseDown={(e) => e.stopPropagation()}
              style={{
                position: 'absolute',
                width: '92px',
                height: '124px',
                transform: `translate(${x}px, ${y}px) scale(${isHovered ? 1.15 : entered ? 1 : 0.4})`,
                transition:
                  'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease',
                pointerEvents: 'auto',
                zIndex: isHovered ? 12 : 4,
              }}
            >
              <ArcaneCardView
                cardId={cardId}
                name={def.name}
                rarity={def.rarity}
                category={def.category}
                accentColor={def.accentColor}
                glowColor={def.glowColor}
                level={owned?.level ?? 1}
                copies={owned?.copies ?? 0}
                charges={owned?.charges ?? null}
                isChargeBased={Boolean(master && master.chargesPerCopy !== null)}
                isSoulbound={owned?.isSoulbound ?? false}
                equippedSlot={equippedSlot}
                cooldownSec={cooldowns[cardId] ?? 0}
                isActive={isActive}
                isSelected={isHovered}
                usageCount={deckState.cardUsageCounts[cardId] ?? 0}
                compact
                onMouseEnter={() => setHoveredCardId(cardId)}
                onMouseLeave={() => setHoveredCardId((prev) => (prev === cardId ? null : prev))}
                onClick={() => {
                  onCastCard(cardId);
                  onClose();
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Top Segmented Mode Tabs: Combat Dial (active) | Full Grimoire */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          top: '16px',
          left: '50%',
          transform: 'translateX(-50%)',
          pointerEvents: 'auto',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: '4px',
          borderRadius: '999px',
          background: 'rgba(9, 13, 24, 0.9)',
          border: '1px solid rgba(212, 175, 55, 0.38)',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
          backdropFilter: 'blur(10px)',
        }}
      >
        <button
          type="button"
          style={{
            ...pillBtnStyle,
            background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.32), rgba(14, 116, 144, 0.55))',
            borderColor: 'rgba(56, 189, 248, 0.7)',
            color: '#e0f2fe',
            cursor: 'default',
          }}
        >
          ✦ Combat Dial
        </button>
        <button
          type="button"
          onClick={onOpenFullBinder}
          style={{
            ...pillBtnStyle,
            background: 'transparent',
            borderColor: 'transparent',
            color: '#cbd5e1',
          }}
        >
          📖 Full Grimoire{' '}
          <span
            style={{
              marginLeft: '4px',
              padding: '1px 5px',
              borderRadius: '4px',
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.16)',
              fontSize: '9px',
              color: '#fde68a',
            }}
          >
            Tab
          </span>
        </button>
      </div>

      {/* Top Hovered Card Compact Inspector Pill (never obscures character center) */}
      {hoveredDef && hoveredOwned && (
        <div
          style={{
            position: 'fixed',
            top: '64px',
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'none',
            padding: '8px 16px',
            borderRadius: '14px',
            background: 'rgba(9, 13, 24, 0.88)',
            border: `1px solid ${hoveredDef.accentColor}88`,
            boxShadow: `0 8px 28px rgba(0, 0, 0, 0.55), 0 0 16px ${hoveredDef.accentColor}33`,
            backdropFilter: 'blur(10px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '3px',
            maxWidth: 'min(420px, 90vw)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: 800, color: '#f8fafc' }}>
            <span>{hoveredDef.name}</span>
            <span style={{ color: '#fde68a', fontSize: '11px' }}>Lv.{hoveredOwned.level}</span>
            {hoveredPower !== null && hoveredPower > 0 && (
              <span style={{ color: '#fb923c', fontSize: '11px' }}>PWR {hoveredPower}</span>
            )}
            {hoveredOwned.charges !== null ? (
              <span style={{ color: '#38bdf8', fontSize: '11px' }}>⚡ {hoveredOwned.charges}</span>
            ) : hoveredCd !== null && hoveredCd > 0 ? (
              <span style={{ color: '#6ee7b7', fontSize: '11px' }}>CD {hoveredCd.toFixed(1)}s</span>
            ) : null}
          </div>
          <div style={{ fontSize: '11px', color: '#94a3b8', textAlign: 'center' }}>
            {hoveredDef.description}
          </div>
          <div style={{ fontSize: '10px', color: '#cbd5e1', marginTop: '2px' }}>
            <strong style={{ color: '#fbbf24' }}>Click</strong> Cast &amp; Close ·{' '}
            <strong style={{ color: '#38bdf8' }}>Press 1–4</strong> Equip Slot
          </div>
        </div>
      )}

      {/* Bottom Floating Action Bar (Spin Page + Open Full Binder + Close) */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          position: 'fixed',
          bottom: '92px',
          left: '50%',
          transform: 'translateX(-50%)',
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 12px',
          borderRadius: '999px',
          background: 'rgba(10, 14, 24, 0.84)',
          border: '1px solid rgba(212, 175, 55, 0.35)',
          backdropFilter: 'blur(10px)',
          boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
        }}
      >
        {totalPages > 1 && (
          <>
            <button type="button" onClick={() => spinPage(-1)} style={pillBtnStyle}>
              ◀ [Q]
            </button>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#cbd5e1', padding: '0 4px' }}>
              Ring {page + 1}/{totalPages}
            </span>
            <button type="button" onClick={() => spinPage(1)} style={pillBtnStyle}>
              [E] ▶
            </button>
          </>
        )}
        <button
          type="button"
          onClick={onOpenFullBinder}
          style={{
            ...pillBtnStyle,
            background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.35), rgba(120, 53, 15, 0.5))',
            borderColor: 'rgba(251, 191, 36, 0.6)',
            color: '#fde68a',
          }}
        >
          📖 Full Grimoire [Tab]
        </button>
        <button type="button" onClick={onClose} style={pillBtnStyle}>
          ✕ [G]
        </button>
      </div>
    </div>
  );
};

const pillBtnStyle: React.CSSProperties = {
  padding: '5px 11px',
  borderRadius: '999px',
  border: '1px solid rgba(148, 163, 184, 0.3)',
  background: 'rgba(15, 23, 42, 0.8)',
  color: '#e2e8f0',
  fontSize: '11px',
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};
