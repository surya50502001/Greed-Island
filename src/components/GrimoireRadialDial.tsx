/**
 * GrimoireRadialDial.tsx
 * Top-floating "Grimoire — Cards" horizontal carousel + detached Detail Inspector,
 * anchored cleanly in the upper third above the character's head so combat,
 * movement, 3D held Grimoire, and the bottom hotbar stay 100% unobstructed.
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
import {
  indexToShortcut,
  isExactMatch,
  isValidPrefix,
  shortcutToIndex,
} from '../utils/shortcutLabels';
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
  const [shortcutBuffer, setShortcutBuffer] = useState('');
  const [shortcutInvalid, setShortcutInvalid] = useState(false);
  const justOpenedRef = useRef(false);
  const resolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const displayIds = filterMode === 'recent' ? recentIds : allPreferredIds;
  const isWideInspector = viewportWidth >= 740;
  const cardsPerPage = viewportWidth >= 740 ? 5 : 3;
  const totalPages = Math.max(1, Math.ceil(displayIds.length / cardsPerPage));

  useEffect(() => {
    if (!isOpen) {
      setEntered(false);
      setShortcutBuffer('');
      setShortcutInvalid(false);
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
      return;
    }
    setPage(0);
    setShortcutBuffer('');
    setShortcutInvalid(false);
    justOpenedRef.current = true;
    const guardTimer = setTimeout(() => {
      justOpenedRef.current = false;
    }, 140);
    if (!selectedCardId || !displayIds.includes(selectedCardId)) {
      const midIdx = Math.min(Math.floor(cardsPerPage / 2), Math.max(0, displayIds.length - 1));
      setSelectedCardId(displayIds[midIdx] ?? displayIds[0] ?? null);
    }
    const raf = requestAnimationFrame(() => setEntered(true));
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(guardTimer);
    };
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

  // Wheel / Arrow paging + A-F, H-Z alphabetical quick-cast + Enter/Space cast + 1-4 equip slot
  useEffect(() => {
    if (!isOpen) return;

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 6) return;
      stepPage(e.deltaY > 0 ? 1 : -1);
    };

    const castByOneBasedIndex = (oneBasedIdx: number) => {
      const targetId = displayIds[oneBasedIdx - 1];
      if (!targetId) return;
      setShortcutBuffer('');
      onCastCard(targetId);
      onClose();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        stepPage(-1);
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        stepPage(1);
        return;
      }
      if (e.code === 'Backspace' && shortcutBuffer) {
        e.preventDefault();
        e.stopPropagation();
        setShortcutBuffer((prev) => prev.slice(0, -1));
        return;
      }
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (shortcutBuffer) {
          const bufIdx = shortcutToIndex(shortcutBuffer);
          if (bufIdx >= 1 && bufIdx <= displayIds.length) {
            if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
            castByOneBasedIndex(bufIdx);
            return;
          }
        }
        if (selectedCardId) {
          onCastCard(selectedCardId);
          onClose();
        }
        return;
      }

      if (selectedCardId) {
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
          return;
        }
      }

      if (justOpenedRef.current) return;
      if (e.code === 'KeyG' || e.key.toUpperCase() === 'G') return;

      const letter = e.key.toUpperCase();
      if (!/^[A-FH-Z]$/.test(letter)) return;

      e.preventDefault();
      e.stopPropagation();

      const total = displayIds.length;
      const nextBuffer = shortcutBuffer + letter;
      const nextIsExact = isExactMatch(nextBuffer, total);
      const nextIsPrefix = isValidPrefix(nextBuffer, total);

      if (!nextIsPrefix && !nextIsExact) {
        setShortcutBuffer(nextBuffer);
        setShortcutInvalid(true);
        setTimeout(() => {
          setShortcutBuffer('');
          setShortcutInvalid(false);
        }, 380);
        return;
      }

      setShortcutInvalid(false);
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);

      const idx = shortcutToIndex(nextBuffer);
      if (idx >= 1 && idx <= total) {
        setSelectedCardId(displayIds[idx - 1]);
        setPage(Math.floor((idx - 1) / cardsPerPage));
      }

      const isAlsoPrefix =
        isValidPrefix(nextBuffer + 'A', total) || isValidPrefix(nextBuffer + 'B', total);

      if (nextIsExact && !isAlsoPrefix) {
        castByOneBasedIndex(idx);
      } else {
        setShortcutBuffer(nextBuffer);
        if (nextIsExact) {
          resolveTimerRef.current = setTimeout(() => {
            castByOneBasedIndex(idx);
          }, 360);
        }
      }
    };

    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown, true);
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
    };
  }, [
    isOpen,
    displayIds,
    cardsPerPage,
    selectedCardId,
    shortcutBuffer,
    stepPage,
    onCastCard,
    onEquipCard,
    onClose,
  ]);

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
  const activeIndex = activeId ? displayIds.indexOf(activeId) : -1;
  const selectedShortcut = activeIndex >= 0 ? indexToShortcut(activeIndex + 1) : '';

  return (
    <div
      style={{
        position: 'fixed',
        top: viewportWidth < 740 ? '34px' : '26px',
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
          padding: viewportWidth < 740 ? '12px 8px 6px' : '13px 10px 7px',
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
            {shortcutBuffer ? `Quick Cast: ${shortcutBuffer}` : 'Grimoire — Cards'}
          </span>
          {shortcutInvalid && (
            <span style={{ color: '#f87171', fontSize: '9px', fontWeight: 700 }}>×</span>
          )}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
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

          <div style={{ display: 'flex', alignItems: 'center', gap: viewportWidth < 740 ? '6px' : '7px' }}>
            {pageIds.map((cardId, idx) => {
              const def = resolveCardMeta(cardId);
              const master = getMasterCard(cardId);
              const owned = deckState.ownedCards[cardId];
              const equippedSlot = deckState.activeDeck.indexOf(cardId);
              const isSelected = activeId === cardId;
              const isActive =
                ((cardId === 'flight' || cardId === 'gale_flight') && isFlying) ||
                (cardId === 'weapon' && hasWeapon) ||
                ((cardId === 'invisibility' || cardId === 'phantom_cloak') && isInvisible);
              const keyLabel = indexToShortcut(safePage * cardsPerPage + idx + 1);

              return (
                <div
                  key={cardId}
                  style={{
                    width: viewportWidth < 740 ? '64px' : '76px',
                    height: viewportWidth < 740 ? '80px' : '92px',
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
                    shortcut={keyLabel}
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

      {/* Detached Detail Inspector: Side Card Panel (>=740px) OR Ultra-Slim 1-Row Strip (<740px) */}
      {selDef && selOwned && activeId && (
        isWideInspector ? (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            style={{
              pointerEvents: 'auto',
              position: 'relative',
              width: '205px',
              padding: '8px 9px',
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
                  width: '40px',
                  height: '48px',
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
                  style={{ fontSize: '11.5px', fontWeight: 700, color: '#f5efe2', lineHeight: 1.2 }}
                >
                  {selDef.name}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '2px' }}>
                  <span style={{ color: '#eab338', fontSize: '9.5px', letterSpacing: '1px' }}>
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
                    <span style={{ color: '#7dd3fc', fontWeight: 700 }}>⚡ {selOwned.charges}</span>
                  ) : selCd !== null && selCd > 0 ? (
                    <span style={{ color: '#cbd5e1' }}>CD {selCd.toFixed(1)}s</span>
                  ) : (
                    <span>Toggle</span>
                  )}
                </div>
              </div>
            </div>

            <div style={{ fontSize: '10px', color: '#b8b5ad', lineHeight: 1.3 }}>
              {selDef.description}
            </div>

            <button
              type="button"
              onClick={() => {
                onCastCard(activeId);
                onClose();
              }}
              style={{
                width: '100%',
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
              Cast [{selectedShortcut || 'Enter'}]
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <div style={{ display: 'inline-flex', gap: '3px', flex: 1 }}>
                {([0, 1, 2, 3] as ActiveCardSlotIndex[]).map((slotIdx) => {
                  const isInSlot = deckState.activeDeck[slotIdx] === activeId;
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      title={`Equip to Slot ${slotIdx + 1}`}
                      onClick={() => onEquipCard(activeId, slotIdx)}
                      style={{
                        flex: 1,
                        height: '22px',
                        borderRadius: '4px',
                        border: `1px solid ${isInSlot ? '#eab338' : 'rgba(150, 124, 75, 0.35)'}`,
                        background: isInSlot ? '#eab338' : '#1a1b23',
                        color: isInSlot ? '#141210' : '#cbd5e1',
                        fontSize: '9.5px',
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
                  padding: '3px 7px',
                  height: '22px',
                  borderRadius: '4px',
                  border: '1px solid rgba(150, 124, 75, 0.38)',
                  background: '#1a1b23',
                  color: '#e2e8f0',
                  fontSize: '9.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Details
              </button>
            </div>
          </div>
        ) : (
          <div
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            style={{
              pointerEvents: 'auto',
              maxWidth: '94vw',
              padding: '5px 8px',
              borderRadius: '6px',
              background: 'rgba(14, 15, 20, 0.92)',
              border: '1px solid rgba(168, 138, 82, 0.55)',
              boxShadow: '0 8px 20px rgba(0, 0, 0, 0.6)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <span
              className="gi-serif"
              style={{
                fontSize: '10.5px',
                fontWeight: 700,
                color: '#f5efe2',
                whiteSpace: 'nowrap',
                maxWidth: '105px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {selDef.name}
            </span>
            <button
              type="button"
              onClick={() => {
                onCastCard(activeId);
                onClose();
              }}
              style={{
                padding: '3px 8px',
                borderRadius: '4px',
                border: '1px solid #f7c948',
                background: '#eab338',
                color: '#141210',
                fontSize: '10px',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              Cast [{selectedShortcut || 'Enter'}]
            </button>
            <div style={{ display: 'inline-flex', gap: '2px' }}>
              {([0, 1, 2, 3] as ActiveCardSlotIndex[]).map((slotIdx) => {
                const isInSlot = deckState.activeDeck[slotIdx] === activeId;
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    onClick={() => onEquipCard(activeId, slotIdx)}
                    style={{
                      width: '20px',
                      height: '20px',
                      borderRadius: '3px',
                      border: `1px solid ${isInSlot ? '#eab338' : 'rgba(150, 124, 75, 0.35)'}`,
                      background: isInSlot ? '#eab338' : '#1a1b23',
                      color: isInSlot ? '#141210' : '#cbd5e1',
                      fontSize: '9.5px',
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
                padding: '3px 6px',
                borderRadius: '4px',
                border: '1px solid rgba(150, 124, 75, 0.38)',
                background: '#1a1b23',
                color: '#e2e8f0',
                fontSize: '9.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Details
            </button>
            <button
              type="button"
              aria-label="Close cards"
              onClick={onClose}
              style={{
                width: '18px',
                height: '18px',
                borderRadius: '999px',
                background: '#13151d',
                border: '1px solid rgba(168, 138, 82, 0.6)',
                color: '#f5efe2',
                fontSize: '10px',
                lineHeight: 1,
                cursor: 'pointer',
              }}
            >
              ×
            </button>
          </div>
        )
      )}
    </div>
  );
};
