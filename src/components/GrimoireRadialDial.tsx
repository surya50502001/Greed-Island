/**
 * GrimoireRadialDial.tsx
 * Top-floating "Grimoire — Cards" horizontal carousel + detached Detail Inspector,
 * anchored cleanly in the upper third above the character's head so combat,
 * movement, 3D held Grimoire, and the bottom hotbar stay 100% unobstructed.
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
import { ArcaneCardView, CardArtScene, getRarityStars } from './ArcaneCardView';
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
  const allPreferredIds = useMemo(() => getPreferredCardIds(deckState), [deckState]);

  const recentIds = useMemo(() => {
    const activeSet = new Set(deckState.activeDeck.filter(Boolean) as string[]);
    const list = allPreferredIds.filter(
      (id) => (deckState.cardUsageCounts[id] ?? 0) > 0 || activeSet.has(id)
    );
    return list.length > 0 ? list : allPreferredIds;
  }, [allPreferredIds, deckState]);

  const [filterMode, setFilterMode] = useState<'all' | 'recent'>('all');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [entered, setEntered] = useState(false);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const displayIds = filterMode === 'recent' ? recentIds : allPreferredIds;
  const isWideInspector = viewportWidth >= 960;
  const cardsPerPage = viewportWidth >= 780 ? 5 : 3;
  const totalPages = Math.max(1, Math.ceil(displayIds.length / cardsPerPage));

  useEffect(() => {
    if (!isOpen) {
      setEntered(false);
      return;
    }
    setPage(0);
    if (!selectedCardId || !displayIds.includes(selectedCardId)) {
      const midIdx = Math.min(Math.floor(cardsPerPage / 2), Math.max(0, displayIds.length - 1));
      setSelectedCardId(displayIds[midIdx] ?? displayIds[0] ?? null);
    }
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(raf);
  }, [isOpen, displayIds, cardsPerPage, selectedCardId]);

  const stepPage = useCallback(
    (dir: -1 | 1) => {
      if (totalPages <= 1) return;
      setPage((prev) => {
        const next = (prev + dir + totalPages) % totalPages;
        const nextStart = next * cardsPerPage;
        const mid = nextStart + Math.min(Math.floor(cardsPerPage / 2), Math.max(0, displayIds.length - nextStart - 1));
        if (displayIds[mid]) setSelectedCardId(displayIds[mid]);
        return next;
      });
    },
    [totalPages, cardsPerPage, displayIds]
  );

  // Wheel / Arrow / Q-E paging + Enter/E cast + 1-4 equip slot
  useEffect(() => {
    if (!isOpen) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 6) return;
      stepPage(e.deltaY > 0 ? 1 : -1);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyQ') {
        e.preventDefault();
        stepPage(-1);
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        stepPage(1);
        return;
      }
      if (selectedCardId) {
        if (e.code === 'KeyE' || e.code === 'Enter') {
          e.preventDefault();
          onCastCard(selectedCardId);
          onClose();
          return;
        }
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
          onEquipCard(selectedCardId, slotIdx);
        }
      }
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen, selectedCardId, stepPage, onCastCard, onEquipCard, onClose]);

  if (!isOpen) return null;

  const safePage = Math.min(page, totalPages - 1);
  const pageIds = displayIds.slice(safePage * cardsPerPage, (safePage + 1) * cardsPerPage);
  const activeId = selectedCardId && displayIds.includes(selectedCardId) ? selectedCardId : pageIds[0] ?? null;
  const selOwned = activeId ? deckState.ownedCards[activeId] : undefined;
  const selDef = activeId ? resolveCardMeta(activeId) : null;
  const selMaster = activeId ? getMasterCard(activeId) : undefined;
  const selPower =
    selMaster && selOwned ? getCardPowerAtLevel(selMaster, selOwned.level) : null;
  const selCd =
    selMaster && selOwned ? getCardCooldownAtLevel(selMaster, selOwned.level) : null;
  const starsCount = selDef ? getRarityStars(selDef.rarity) : 3;

  return (
    <div
      style={{
        position: 'fixed',
        top: viewportWidth < 760 ? '36px' : '28px',
        left: '50%',
        transform: `translate(-50%, ${entered ? '0px' : '-8px'})`,
        opacity: entered ? 1 : 0,
        transition: 'transform 0.18s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.14s ease',
        zIndex: 92,
        pointerEvents: 'none',
        width: 'min(96vw, 840px)',
        display: 'flex',
        flexDirection: isWideInspector ? 'row' : 'column',
        alignItems: isWideInspector ? 'flex-start' : 'center',
        justifyContent: 'center',
        gap: '8px',
      }}
    >
      {/* Left / Primary Carousel Panel */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        style={{
          pointerEvents: 'auto',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: viewportWidth < 760 ? '12px 8px 6px' : '13px 11px 7px',
          borderRadius: '8px',
          background: 'rgba(14, 15, 20, 0.9)',
          border: '1px solid rgba(168, 138, 82, 0.55)',
          boxShadow: '0 12px 30px rgba(0, 0, 0, 0.62)',
          backdropFilter: 'blur(8px)',
        }}
      >
        {/* Ornate Top Header Plaque overlapping top border */}
        <div
          style={{
            position: 'absolute',
            top: '-11px',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '2px 12px',
            borderRadius: '999px',
            background: '#13151d',
            border: '1px solid rgba(168, 138, 82, 0.72)',
            boxShadow: '0 3px 10px rgba(0,0,0,0.58)',
            whiteSpace: 'nowrap',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <span style={{ color: '#eab338', fontSize: '8px' }}>◆</span>
          <span
            className="gi-serif"
            style={{ color: '#f5efe2', fontSize: '10.5px', fontWeight: 700, letterSpacing: '0.06em' }}
          >
            Grimoire — Cards
          </span>
          <span style={{ color: '#eab338', fontSize: '8px' }}>◆</span>
        </div>

        {/* Sub-filter strip: Recent | All | Full Book */}
        <div
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '6px',
            padding: '0 2px',
            gap: '6px',
          }}
        >
          <div style={{ display: 'inline-flex', gap: '5px' }}>
            <button
              type="button"
              onClick={() => {
                setFilterMode('recent');
                setPage(0);
              }}
              style={{
                padding: '2px 8px',
                borderRadius: '999px',
                border: `1px solid ${filterMode === 'recent' ? '#eab338' : 'rgba(150, 124, 75, 0.28)'}`,
                background: filterMode === 'recent' ? '#eab338' : '#1a1b23',
                color: filterMode === 'recent' ? '#141210' : '#b8b2a6',
                fontSize: '9.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Recent ({recentIds.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                setPage(0);
              }}
              style={{
                padding: '2px 8px',
                borderRadius: '999px',
                border: `1px solid ${filterMode === 'all' ? '#eab338' : 'rgba(150, 124, 75, 0.28)'}`,
                background: filterMode === 'all' ? '#eab338' : '#1a1b23',
                color: filterMode === 'all' ? '#141210' : '#b8b2a6',
                fontSize: '9.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              All ({allPreferredIds.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenFullBinder}
            style={{
              padding: '2px 7px',
              borderRadius: '4px',
              border: '1px solid rgba(168, 138, 82, 0.4)',
              background: '#1a1b23',
              color: '#e7e5e4',
              fontSize: '9.5px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <BookIcon size={9.5} color="#eab338" />
            <span>Full Book [Tab]</span>
          </button>
        </div>

        {/* Horizontal Card Row + Left/Right Gold Chevrons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <button
            type="button"
            onClick={() => stepPage(-1)}
            disabled={totalPages <= 1}
            aria-label="Previous cards"
            style={{
              background: 'none',
              border: 'none',
              color: totalPages > 1 ? '#eab338' : '#475569',
              fontSize: '16px',
              fontWeight: 700,
              cursor: totalPages > 1 ? 'pointer' : 'default',
              padding: '2px',
            }}
          >
            ‹
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: viewportWidth < 760 ? '6px' : '7px' }}>
            {pageIds.map((cardId) => {
              const def = resolveCardMeta(cardId);
              const master = getMasterCard(cardId);
              const owned = deckState.ownedCards[cardId];
              const equippedSlot = deckState.activeDeck.indexOf(cardId);
              const isSelected = activeId === cardId;
              const isActive =
                ((cardId === 'flight' || cardId === 'gale_flight') && isFlying) ||
                (cardId === 'weapon' && hasWeapon) ||
                ((cardId === 'invisibility' || cardId === 'phantom_cloak') && isInvisible);

              return (
                <div
                  key={cardId}
                  style={{
                    width: viewportWidth < 760 ? '58px' : '70px',
                    height: viewportWidth < 760 ? '74px' : '88px',
                    transform: isSelected ? 'translateY(-2px) scale(1.05)' : 'scale(0.98)',
                    transition: 'transform 0.15s cubic-bezier(0.16, 1, 0.3, 1)',
                    zIndex: isSelected ? 4 : 1,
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
                    isSelected={isSelected}
                    compact
                    onClick={() => {
                      if (isSelected) {
                        onCastCard(cardId);
                        onClose();
                      } else {
                        setSelectedCardId(cardId);
                      }
                    }}
                  />
                </div>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => stepPage(1)}
            disabled={totalPages <= 1}
            aria-label="Next cards"
            style={{
              background: 'none',
              border: 'none',
              color: totalPages > 1 ? '#eab338' : '#475569',
              fontSize: '16px',
              fontWeight: 700,
              cursor: totalPages > 1 ? 'pointer' : 'default',
              padding: '2px',
            }}
          >
            ›
          </button>
        </div>

        {/* Pagination Dots */}
        {totalPages > 1 && (
          <div style={{ display: 'flex', gap: '5px', marginTop: '6px' }}>
            {Array.from({ length: totalPages }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Page ${idx + 1}`}
                onClick={() => setPage(idx)}
                style={{
                  width: idx === safePage ? '7px' : '5px',
                  height: idx === safePage ? '7px' : '5px',
                  borderRadius: '999px',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  background: idx === safePage ? '#eab338' : 'rgba(203, 213, 225, 0.35)',
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Detached Detail Inspector Panel */}
      {selDef && selOwned && activeId && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          style={{
            pointerEvents: 'auto',
            position: 'relative',
            width: isWideInspector ? '225px' : 'min(92vw, 350px)',
            padding: '9px 10px',
            borderRadius: '8px',
            background: 'rgba(14, 15, 20, 0.92)',
            border: '1px solid rgba(168, 138, 82, 0.55)',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
          }}
        >
          <button
            type="button"
            aria-label="Close cards"
            onClick={onClose}
            style={{
              position: 'absolute',
              top: '-8px',
              right: '-8px',
              width: '20px',
              height: '20px',
              borderRadius: '999px',
              background: '#13151d',
              border: '1px solid rgba(168, 138, 82, 0.68)',
              color: '#f5efe2',
              fontSize: '11px',
              lineHeight: 1,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            ×
          </button>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <div
              style={{
                width: isWideInspector ? '44px' : '38px',
                height: isWideInspector ? '54px' : '46px',
                borderRadius: '4px',
                border: '1px solid #967c4b',
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              <CardArtScene cardId={activeId} category={selDef.category} />
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                className="gi-serif"
                style={{ fontSize: '12px', fontWeight: 700, color: '#f5efe2', lineHeight: 1.2 }}
              >
                {selDef.name}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '2px' }}>
                <span style={{ color: '#eab338', fontSize: '10px', letterSpacing: '1px' }}>
                  {'★'.repeat(starsCount)}
                </span>
                <span style={{ color: '#cbd5e1', fontSize: '9.5px', fontWeight: 700 }}>
                  Lv.{selOwned.level}
                </span>
              </div>
              <div style={{ fontSize: '9.5px', color: '#94a3b8', marginTop: '1px' }}>
                {selPower !== null && selPower > 0 && (
                  <span style={{ color: '#fb923c', fontWeight: 700, marginRight: '6px' }}>PWR {selPower}</span>
                )}
                {selOwned.charges !== null ? (
                  <span style={{ color: '#7dd3fc', fontWeight: 700 }}>⚡ {selOwned.charges} left</span>
                ) : selCd !== null && selCd > 0 ? (
                  <span style={{ color: '#cbd5e1' }}>CD {selCd.toFixed(1)}s</span>
                ) : (
                  <span>Toggle Ability</span>
                )}
              </div>
            </div>
          </div>

          <div style={{ fontSize: '10.5px', color: '#b8b5ad', lineHeight: 1.3 }}>
            {selDef.description}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                onCastCard(activeId);
                onClose();
              }}
              style={{
                flex: 1,
                minWidth: '72px',
                padding: '4px 8px',
                borderRadius: '4px',
                border: '1px solid #f7c948',
                background: '#eab338',
                color: '#141210',
                fontSize: '10.5px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Cast [E]
            </button>

            <div style={{ display: 'inline-flex', gap: '3px' }}>
              {([0, 1, 2, 3] as ActiveCardSlotIndex[]).map((slotIdx) => {
                const isInSlot = deckState.activeDeck[slotIdx] === activeId;
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    title={`Equip to Slot ${slotIdx + 1}`}
                    onClick={() => onEquipCard(activeId, slotIdx)}
                    style={{
                      width: '22px',
                      height: '24px',
                      borderRadius: '4px',
                      border: `1px solid ${isInSlot ? '#eab338' : 'rgba(150, 124, 75, 0.35)'}`,
                      background: isInSlot ? '#eab338' : '#1a1b23',
                      color: isInSlot ? '#141210' : '#cbd5e1',
                      fontSize: '10px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {slotIdx + 1}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onOpenFullBinder}
              style={{
                padding: '4px 8px',
                borderRadius: '4px',
                border: '1px solid rgba(150, 124, 75, 0.38)',
                background: '#1a1b23',
                color: '#e2e8f0',
                fontSize: '10.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Details
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
