/**
 * GrimoireRadialDial.tsx
 * Non-intrusive, single-row floating card filmstrip anchored directly above the hotbar.
 * Never wraps into a center-screen wall and uses zero opaque background panels,
 * keeping the character, 3D held Grimoire, and combat sightlines unobstructed.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { BookIcon } from './GameIcons';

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
  const stripRef = useRef<HTMLDivElement>(null);

  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setEntered(false);
      setHoveredCardId(null);
      return;
    }
    if (stripRef.current) stripRef.current.scrollLeft = 0;
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, [isOpen]);

  const scrollStrip = useCallback((deltaPx: number) => {
    if (!stripRef.current) return;
    stripRef.current.scrollBy({ left: deltaPx, behavior: 'smooth' });
  }, []);

  // Mouse wheel horizontal scroll + Q/E nudge + 1-4 hover equip (Tab handled in App)
  useEffect(() => {
    if (!isOpen) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 2 || !stripRef.current) return;
      stripRef.current.scrollLeft += e.deltaY * 0.9;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyQ') {
        e.preventDefault();
        scrollStrip(-180);
        return;
      }
      if (e.code === 'KeyE') {
        e.preventDefault();
        scrollStrip(180);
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
  }, [isOpen, hoveredCardId, scrollStrip, onEquipCard]);

  if (!isOpen) return null;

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
        bottom: '76px',
        transform: `translate(-50%, ${entered ? '0px' : '14px'})`,
        opacity: entered ? 1 : 0,
        transition: 'transform 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.16s ease',
        zIndex: 92,
        pointerEvents: 'none',
        width: 'min(94vw, 680px)',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
      }}
    >
      {/* Slim minimal floating header bar directly above the card filmstrip */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        style={{
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          padding: '0 6px',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '14px',
            padding: '4px 10px',
            borderRadius: '4px',
            background: 'rgba(20, 18, 16, 0.78)',
            border: '1px solid rgba(212, 184, 128, 0.28)',
          }}
        >
          <button
            type="button"
            className="gi-serif"
            style={{
              background: 'none',
              border: 'none',
              borderBottom: '2px solid #d4af37',
              padding: '2px 0',
              color: '#f5e6c8',
              fontSize: '10.5px',
              fontWeight: 700,
              letterSpacing: '0.08em',
              cursor: 'default',
            }}
          >
            QUICK CAST
          </button>
          <button
            type="button"
            className="gi-serif"
            onClick={onOpenFullBinder}
            style={{
              background: 'none',
              border: 'none',
              borderBottom: '2px solid transparent',
              padding: '2px 0',
              color: '#a8a29e',
              fontSize: '10.5px',
              fontWeight: 700,
              letterSpacing: '0.08em',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <BookIcon size={11} color="#d6d3d1" />
            <span>GRIMOIRE</span>
          </button>
        </div>

        {/* Quiet hovered-card descriptor pill on desktop/hover */}
        {hoveredDef && hoveredOwned && (
          <div
            style={{
              pointerEvents: 'none',
              padding: '4px 10px',
              borderRadius: '4px',
              background: 'rgba(20, 18, 16, 0.84)',
              border: '1px solid rgba(212, 184, 128, 0.28)',
              color: '#e7e5e4',
              fontSize: '10.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              maxWidth: '62%',
              overflow: 'hidden',
              whiteSpace: 'nowrap',
            }}
          >
            <strong style={{ color: '#f5e6c8' }}>{hoveredDef.name}</strong>
            {hoveredPower !== null && hoveredPower > 0 && (
              <span style={{ color: '#f59e0b', fontWeight: 700 }}>PWR {hoveredPower}</span>
            )}
            {hoveredCd !== null && hoveredCd > 0 && hoveredOwned.charges === null && (
              <span style={{ color: '#a8a29e' }}>{hoveredCd.toFixed(1)}s</span>
            )}
            <span style={{ color: '#a8a29e', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {hoveredDef.description}
            </span>
          </div>
        )}
      </div>

      {/* Single non-wrapping horizontal filmstrip directly over the 3D world */}
      <div
        ref={stripRef}
        className="gi-scroll-strip"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          pointerEvents: 'auto',
          display: 'flex',
          flexWrap: 'nowrap',
          alignItems: 'flex-end',
          gap: '8px',
          overflowX: 'auto',
          overflowY: 'visible',
          padding: '10px 6px 4px',
          touchAction: 'pan-x',
          maskImage:
            'linear-gradient(90deg, transparent 0%, #000 3%, #000 97%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(90deg, transparent 0%, #000 3%, #000 97%, transparent 100%)',
        }}
      >
        {preferredIds.map((cardId) => {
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
                flexShrink: 0,
                width: '76px',
                height: '102px',
                transform: isHovered ? 'translateY(-6px)' : 'translateY(0)',
                transition: 'transform 0.16s cubic-bezier(0.16, 1, 0.3, 1)',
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
  );
};
