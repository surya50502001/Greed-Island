/**
 * GrimoireRadialDial.tsx
 * Non-intrusive, bottom-docked Arcane Card Tray for real-time spell casting & hot-swapping.
 *
 * Design principles:
 * - Zero time dilation / zero slow-mo (100% fair in multiplayer).
 * - Anchored cleanly above the hotbar at the bottom of the screen so the center
 *   3D character (holding the open Grimoire), enemies, and combat sightlines stay 100% clear.
 * - Sorts cards by usage preference (`getPreferredCardIds`) so favorite spells stay up front.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CARD_DEFINITIONS, CardDefinition } from '../types/game';
import {
  ActiveCardSlotIndex,
  AnyCardId,
  CardCooldownMap,
  DEFAULT_MAX_CARD_LEVEL,
} from '../domain/cards/types';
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

const SLOTS_PER_PAGE = 6;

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
  const totalPages = Math.max(1, Math.ceil(preferredIds.length / SLOTS_PER_PAGE));

  const [page, setPage] = useState(0);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setEntered(false);
      setHoveredCardId(null);
      return;
    }
    setPage(0);
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  const flipPage = useCallback(
    (dir: -1 | 1) => {
      if (totalPages <= 1) return;
      setPage((prev) => (prev + dir + totalPages) % totalPages);
    },
    [totalPages]
  );

  // Wheel flip + Q/E flip + 1-4 hover hot-swap (Tab handled cleanly by App)
  useEffect(() => {
    if (!isOpen) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 4) return;
      flipPage(e.deltaY > 0 ? 1 : -1);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyQ') {
        e.preventDefault();
        flipPage(-1);
        return;
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        flipPage(1);
        return;
      }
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
  }, [isOpen, hoveredCardId, flipPage, onEquipCard]);

  if (!isOpen) return null;

  const pageIds = preferredIds.slice(page * SLOTS_PER_PAGE, (page + 1) * SLOTS_PER_PAGE);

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
        left: '50%',
        bottom: '84px',
        transform: `translate(-50%, ${entered ? '0px' : '18px'})`,
        opacity: entered ? 1 : 0,
        transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.18s ease',
        zIndex: 92,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '8px',
        maxWidth: 'min(640px, 95vw)',
      }}
    >
      {/* Compact Hovered Card Tooltip (anchored right above the bottom dock, never over center playfield) */}
      {hoveredDef && hoveredOwned && (
        <div
          style={{
            pointerEvents: 'none',
            padding: '6px 14px',
            borderRadius: '10px',
            background: 'rgba(9, 13, 24, 0.9)',
            border: `1px solid ${hoveredDef.accentColor}88`,
            boxShadow: `0 6px 20px rgba(0, 0, 0, 0.55), 0 0 12px ${hoveredDef.accentColor}2a`,
            backdropFilter: 'blur(10px)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            fontSize: '11px',
            color: '#cbd5e1',
          }}
        >
          <strong style={{ color: '#f8fafc', fontSize: '12px' }}>{hoveredDef.name}</strong>
          <span style={{ color: '#fde68a', fontWeight: 700 }}>Lv.{hoveredOwned.level}</span>
          {hoveredPower !== null && hoveredPower > 0 && (
            <span style={{ color: '#fb923c', fontWeight: 700 }}>PWR {hoveredPower}</span>
          )}
          {hoveredOwned.charges !== null ? (
            <span style={{ color: '#38bdf8', fontWeight: 700 }}>⚡ {hoveredOwned.charges}</span>
          ) : hoveredCd !== null && hoveredCd > 0 ? (
            <span style={{ color: '#6ee7b7', fontWeight: 700 }}>CD {hoveredCd.toFixed(1)}s</span>
          ) : null}
          <span style={{ color: '#94a3b8' }}>— {hoveredDef.description}</span>
          <span style={{ color: '#fbbf24', fontSize: '10px', fontWeight: 700 }}>
            Click Cast · 1–4 Equip
          </span>
        </div>
      )}

      {/* Sleek Bottom-Docked Arcane Card Tray */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        style={{
          pointerEvents: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          padding: '8px 12px 10px',
          borderRadius: '16px',
          background: 'linear-gradient(180deg, rgba(11, 16, 28, 0.88), rgba(7, 10, 19, 0.92))',
          border: '1px solid rgba(212, 175, 55, 0.36)',
          boxShadow: '0 14px 36px rgba(0, 0, 0, 0.62)',
          backdropFilter: 'blur(12px)',
          width: '100%',
        }}
      >
        {/* Dock Header: Mode Tabs + Page Controls + Close */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          {/* Segmented Mode Switcher: Quick Dock | Full Book */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              padding: '2px',
              borderRadius: '999px',
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid rgba(148, 163, 184, 0.22)',
            }}
          >
            <button
              type="button"
              style={{
                ...pillBtnStyle,
                padding: '4px 10px',
                background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.32), rgba(14, 116, 144, 0.52))',
                borderColor: 'rgba(56, 189, 248, 0.65)',
                color: '#e0f2fe',
                cursor: 'default',
              }}
            >
              ✦ Quick Dock
            </button>
            <button
              type="button"
              onClick={onOpenFullBinder}
              style={{
                ...pillBtnStyle,
                padding: '4px 10px',
                background: 'transparent',
                borderColor: 'transparent',
                color: '#cbd5e1',
              }}
            >
              📖 Full Book{' '}
              <span
                style={{
                  marginLeft: '3px',
                  padding: '1px 4px',
                  borderRadius: '4px',
                  background: 'rgba(255,255,255,0.08)',
                  fontSize: '9px',
                  color: '#fde68a',
                }}
              >
                Tab
              </span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {totalPages > 1 && (
              <>
                <button type="button" onClick={() => flipPage(-1)} style={pillBtnStyle}>
                  ◀ [Q]
                </button>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#cbd5e1', padding: '0 2px' }}>
                  {page + 1}/{totalPages}
                </span>
                <button type="button" onClick={() => flipPage(1)} style={pillBtnStyle}>
                  [E] ▶
                </button>
              </>
            )}
            <button type="button" onClick={onClose} style={pillBtnStyle}>
              ✕ [G]
            </button>
          </div>
        </div>

        {/* Single Horizontal Card Row */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          {pageIds.map((cardId) => {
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
                style={{
                  width: '82px',
                  height: '112px',
                  transform: isHovered ? 'translateY(-8px) scale(1.08)' : 'translateY(0) scale(1)',
                  transition: 'transform 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
                  zIndex: isHovered ? 6 : 1,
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
      </div>
    </div>
  );
};

const pillBtnStyle: React.CSSProperties = {
  padding: '4px 10px',
  borderRadius: '999px',
  border: '1px solid rgba(148, 163, 184, 0.28)',
  background: 'rgba(15, 23, 42, 0.85)',
  color: '#e2e8f0',
  fontSize: '11px',
  fontWeight: 700,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};
