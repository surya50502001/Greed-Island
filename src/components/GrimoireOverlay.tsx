/**
 * GrimoireOverlay.tsx
 * Unified, non-blocking right-docked Grimoire ("Binder") panel.
 * Features an interactive 4-slot Active Loadout bar with live animated card art,
 * category tabs, search/sort, kinetic card previews, arrow/1-4/Enter navigation,
 * instant spell casting, and card copy fusion.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CARD_DEFINITIONS, CardDefinition } from '../types/game';
import {
  ActiveCardLoadout,
  ActiveCardSlotIndex,
  AnyCardId,
  CardCooldownMap,
  DEFAULT_MAX_CARD_LEVEL,
  OwnedCardEntry,
} from '../domain/cards/types';
import {
  HEROIC_CARD_IDS,
  HEROIC_TRUMP_CARDS,
  MASTER_CARD_CATALOG,
  MAX_CARD_LEVEL,
  getCardCooldownAtLevel,
  getCardPowerAtLevel,
  getCopiesRequiredForNextLevel,
  getMasterCard,
} from '../core/cards';
import type { CardCategory } from '../core/cards';
import type { PlayerDeckState } from '../core/playerDeckStore';
import { fuseCard, grantCardCopy } from '../core/playerDeckStore';
import {
  ArcaneCardView,
  CardArtScene,
  CardDetailBanner,
  getRarityVisuals,
} from './ArcaneCardView';
import { ChargeIcon, LockIcon, SparkIcon, SwordIcon } from './GameIcons';
import './GrimoireOverlay.css';

export interface GrimoireOverlayProps {
  isOpen: boolean;
  isFlying: boolean;
  hasWeapon: boolean;
  isInvisible: boolean;
  deckState: PlayerDeckState;
  onDeckStateChange: (next: PlayerDeckState) => void;
  loadout: ActiveCardLoadout;
  cooldowns: CardCooldownMap;
  onActivateCard: (id: AnyCardId) => boolean;
  onEquipCard: (id: AnyCardId, slot: ActiveCardSlotIndex) => void;
  onUnequipSlot: (slot: ActiveCardSlotIndex) => void;
  onClose: () => void;
}

type SortMode = 'rarity' | 'level' | 'name';

const RARITY_RANK: Record<string, number> = {
  Mythic: 5,
  Legendary: 4,
  Epic: 3,
  Rare: 2,
  Common: 1,
};

const CARDS_PER_PAGE = 6;

export function resolveCardDefinition(cardId: AnyCardId): CardDefinition<AnyCardId> {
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
      effectType:
        master.id === 'gale_flight'
          ? 'toggle'
          : master.id === 'phantom_cloak'
            ? 'duration'
            : 'instant',
    };
  }
  const found = CARD_DEFINITIONS.find((c) => c.id === cardId);
  if (found) return found;
  return {
    id: cardId,
    name: cardId
      .split('_')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' '),
    category: 'BOSS RELIC',
    rarity: 'Mythic',
    description: 'Rare relic card obtained from an island encounter.',
    accentColor: '#c084fc',
    glowColor: '#fde047',
    maxLevel: DEFAULT_MAX_CARD_LEVEL,
    cooldownSeconds: 0,
    effectType: 'passive',
  };
}

const ClockIcon: React.FC = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#967c4b"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <polyline points="12 7 12 12 15.5 14" />
  </svg>
);

const SearchIcon: React.FC = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="#78716c"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

export function GrimoireOverlay({
  isOpen,
  isFlying,
  hasWeapon,
  isInvisible,
  deckState,
  onDeckStateChange,
  loadout,
  cooldowns,
  onActivateCard,
  onEquipCard,
  onUnequipSlot,
  onClose,
}: GrimoireOverlayProps) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | CardCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('rarity');
  const [page, setPage] = useState(0);
  const [pageAnimDir, setPageAnimDir] = useState<'next' | 'prev'>('next');
  const [pageAnimNonce, setPageAnimNonce] = useState(0);
  const [selectedCardId, setSelectedCardId] = useState<AnyCardId | null>(null);

  // Build unified card list from owned cards + full master catalog (excluding duplicate legacy aliases)
  const allEntries = useMemo(() => {
    const map = new Map<string, OwnedCardEntry>();
    for (const owned of Object.values(deckState.ownedCards)) {
      if (owned.cardId === 'flight' || owned.cardId === 'invisibility') continue;
      map.set(owned.cardId, {
        cardId: owned.cardId,
        level: owned.level,
        duplicates: owned.copies,
      });
    }
    for (const master of [...MASTER_CARD_CATALOG, ...HEROIC_TRUMP_CARDS]) {
      if (!map.has(master.id)) {
        map.set(master.id, {
          cardId: master.id,
          level: 0,
          duplicates: 0,
        });
      }
    }
    return Array.from(map.values());
  }, [deckState.ownedCards]);

  // Category tab counts
  const categoryCounts = useMemo(() => {
    const counts: Record<'All' | CardCategory, number> = {
      All: allEntries.length,
      Vanguard: 0,
      Strider: 0,
      Bastion: 0,
      Trickster: 0,
    };
    for (const entry of allEntries) {
      const cat = (getMasterCard(entry.cardId)?.category ??
        resolveCardDefinition(entry.cardId).category) as CardCategory;
      if (cat in counts) counts[cat] += 1;
    }
    return counts;
  }, [allEntries]);

  // Filtered + sorted cards
  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = allEntries
      .map((entry) => ({
        entry,
        def: resolveCardDefinition(entry.cardId),
        deckCard: deckState.ownedCards[entry.cardId],
      }))
      .filter(({ entry, def }) => {
        if (categoryFilter !== 'All') {
          const masterCat = getMasterCard(entry.cardId)?.category;
          if (masterCat !== categoryFilter && def.category !== categoryFilter) {
            return false;
          }
        }
        if (query) {
          const haystack = `${def.name} ${def.description} ${def.category} ${def.rarity}`.toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      });

    filtered.sort((a, b) => {
      const aLocked = !a.deckCard ? 1 : 0;
      const bLocked = !b.deckCard ? 1 : 0;
      if (aLocked !== bLocked) return aLocked - bLocked;

      if (sortMode === 'level') {
        const lvlDiff = (b.deckCard?.level ?? b.entry.level) - (a.deckCard?.level ?? a.entry.level);
        if (lvlDiff !== 0) return lvlDiff;
      } else if (sortMode === 'rarity') {
        const rarDiff = (RARITY_RANK[b.def.rarity] ?? 0) - (RARITY_RANK[a.def.rarity] ?? 0);
        if (rarDiff !== 0) return rarDiff;
      }
      return a.def.name.localeCompare(b.def.name);
    });

    return filtered;
  }, [allEntries, deckState.ownedCards, categoryFilter, searchQuery, sortMode]);

  const totalPages = Math.max(1, Math.ceil(visibleItems.length / CARDS_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const pageItems = visibleItems.slice(
    safePage * CARDS_PER_PAGE,
    (safePage + 1) * CARDS_PER_PAGE
  );

  // Active toggle map
  const activeMap: Record<string, boolean> = {
    flight: isFlying,
    gale_flight: isFlying,
    weapon: hasWeapon,
    invisibility: isInvisible,
    phantom_cloak: isInvisible,
  };

  // Reset filters/selection when opened
  useEffect(() => {
    if (!isOpen) return;
    setCategoryFilter('All');
    setSearchQuery('');
    setPage(0);
    setSelectedCardId(null);
  }, [isOpen]);

  // Keep a valid card selected
  useEffect(() => {
    if (!isOpen || visibleItems.length === 0) return;
    if (!selectedCardId || !visibleItems.some((item) => item.def.id === selectedCardId)) {
      setSelectedCardId(visibleItems[0].def.id);
    }
  }, [isOpen, visibleItems, selectedCardId]);

  const handleActivate = useCallback(
    (id: AnyCardId) => {
      const ok = onActivateCard(id);
      if (ok) onClose();
    },
    [onActivateCard, onClose]
  );

  const handleSlotToggle = useCallback(
    (slotIdx: ActiveCardSlotIndex, cardId: AnyCardId | null, locked: boolean) => {
      if (!cardId) return;
      if (loadout.slots[slotIdx] === cardId) {
        onUnequipSlot(slotIdx);
      } else if (!locked) {
        onEquipCard(cardId, slotIdx);
      }
    },
    [loadout.slots, onEquipCard, onUnequipSlot]
  );

  const selectedItem =
    visibleItems.find((it) => it.def.id === selectedCardId) ?? visibleItems[0] ?? null;

  // Intuitive keyboard navigation: Arrow keys browse grid, 1–4 assign slot, Enter casts
  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (visibleItems.length > 0) {
        const curIdx = Math.max(
          0,
          visibleItems.findIndex((it) => it.def.id === (selectedItem?.def.id ?? null))
        );
        let nextIdx: number | null = null;
        if (e.code === 'ArrowLeft') {
          nextIdx = (curIdx - 1 + visibleItems.length) % visibleItems.length;
        } else if (e.code === 'ArrowRight') {
          nextIdx = (curIdx + 1) % visibleItems.length;
        } else if (e.code === 'ArrowUp') {
          nextIdx = curIdx >= 2 ? curIdx - 2 : curIdx;
        } else if (e.code === 'ArrowDown') {
          nextIdx = curIdx + 2 < visibleItems.length ? curIdx + 2 : visibleItems.length - 1;
        }

        if (nextIdx !== null) {
          e.preventDefault();
          e.stopPropagation();
          setSelectedCardId(visibleItems[nextIdx].def.id);
          setPage(Math.floor(nextIdx / CARDS_PER_PAGE));
          return;
        }
      }

      if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3' || e.code === 'Digit4') {
        if (!selectedItem) return;
        e.preventDefault();
        e.stopPropagation();
        const slotIdx = (Number(e.code.slice(-1)) - 1) as ActiveCardSlotIndex;
        const locked = !selectedItem.deckCard;
        handleSlotToggle(slotIdx, selectedItem.def.id, locked);
        return;
      }

      if (e.code === 'Enter' && selectedItem) {
        e.preventDefault();
        e.stopPropagation();
        const locked = !selectedItem.deckCard;
        if (!locked) {
          handleActivate(selectedItem.def.id);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, visibleItems, selectedItem, handleSlotToggle, handleActivate]);

  if (!isOpen) return null;

  const selDef = selectedItem?.def ?? null;
  const selEntry = selectedItem?.entry ?? null;
  const selDeck = selectedItem?.deckCard;
  const selMaster = selDef ? getMasterCard(selDef.id) : undefined;
  const selLocked = Boolean(!selDeck);
  const selLevel = selDeck ? selDeck.level : selEntry ? selEntry.level : 1;
  const selCopies = selDeck ? selDeck.copies : selEntry ? selEntry.duplicates : 0;
  const selCharges = selDeck?.charges ?? null;
  const selCdRemaining = selDef ? cooldowns[selDef.id] ?? 0 : 0;
  const selEquippedSlot = selDef ? loadout.slots.indexOf(selDef.id) : -1;
  const selIsActive = selDef ? activeMap[selDef.id] ?? false : false;

  const currentPower =
    selMaster && !selLocked
      ? getCardPowerAtLevel(selMaster, selLevel)
      : selMaster?.basePower ?? 0;
  const nextPower =
    selMaster && selLevel < MAX_CARD_LEVEL
      ? getCardPowerAtLevel(selMaster, Math.max(1, selLevel) + 1)
      : currentPower;
  const baseCd = selMaster
    ? getCardCooldownAtLevel(selMaster, Math.max(1, selLevel))
    : selDef?.cooldownSeconds ?? 0;

  const masterCopiesNeeded =
    selMaster && selDeck ? getCopiesRequiredForNextLevel(selMaster, selDeck.level) : null;
  const canFuseMaster = Boolean(
    selMaster &&
      selDeck &&
      masterCopiesNeeded !== null &&
      selDeck.copies >= masterCopiesNeeded &&
      selDeck.level < MAX_CARD_LEVEL
  );

  const outOfCharges = Boolean(selMaster && selDeck && selCharges !== null && selCharges <= 0);
  const canCastSelected = Boolean(!selLocked && !outOfCharges && selCdRemaining <= 0);

  return (
    <aside
      aria-label="Spell Grimoire"
      className="full-grimoire-panel"
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Overlapping Ornate Arched Top Plaque */}
      <div className="full-grimoire-plaque">
        <span style={{ color: '#eab338', fontSize: '9px' }}>◆</span>
        <span
          className="gi-serif"
          style={{
            fontSize: '13.5px',
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: '#f5efe2',
          }}
        >
          Spell Grimoire
        </span>
        <span style={{ color: '#eab338', fontSize: '9px' }}>◆</span>
      </div>

      {/* Circular Close Button */}
      <button
        type="button"
        className="full-grimoire-close"
        aria-label="Close Spell Grimoire"
        onClick={onClose}
      >
        ×
      </button>

      {/* Interactive Active 4-Slot Loadout Bar */}
      <div className="full-grimoire-loadout-bar" aria-label="Active Loadout Slots 1 to 4">
        {([0, 1, 2, 3] as ActiveCardSlotIndex[]).map((slotIdx) => {
          const equippedId = loadout.slots[slotIdx];
          const eqDef = equippedId ? resolveCardDefinition(equippedId) : null;
          const isSelectedHere = Boolean(selDef && equippedId === selDef.id);
          return (
            <button
              key={slotIdx}
              type="button"
              disabled={!selDef || (selLocked && !isSelectedHere)}
              className={`full-grimoire-slot ${isSelectedHere ? 'is-selected-card' : ''}`}
              title={
                isSelectedHere
                  ? `Click or press ${slotIdx + 1} to unequip Slot ${slotIdx + 1}`
                  : selDef && !selLocked
                    ? `Click or press ${slotIdx + 1} to equip ${selDef.name}`
                    : `Slot ${slotIdx + 1}`
              }
              onClick={() => handleSlotToggle(slotIdx, selDef?.id ?? null, selLocked)}
            >
              <div className="full-grimoire-slot-thumb">
                {eqDef ? (
                  <CardArtScene
                    cardId={eqDef.id}
                    category={eqDef.category}
                    rarity={eqDef.rarity}
                    iconSize={18}
                  />
                ) : (
                  <span>—</span>
                )}
              </div>
              <div className="full-grimoire-slot-meta">
                <span className="full-grimoire-slot-key">SLOT {slotIdx + 1}</span>
                <span className="full-grimoire-slot-name">
                  {eqDef ? eqDef.name : 'Empty'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Category Filter Pills Row */}
      <div className="full-grimoire-tabs">
        {(['All', 'Vanguard', 'Strider', 'Bastion', 'Trickster'] as const).map((cat) => {
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              className={`full-grimoire-tab ${active ? 'is-active' : ''}`}
              onClick={() => {
                setCategoryFilter(cat);
                setPage(0);
              }}
            >
              {cat} ({categoryCounts[cat]})
            </button>
          );
        })}
      </div>

      {/* Search & Sort Toolbar */}
      <div className="full-grimoire-toolbar">
        <div className="full-grimoire-search">
          <SearchIcon />
          <input
            type="text"
            value={searchQuery}
            placeholder="Search spells..."
            aria-label="Search spells"
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(0);
            }}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setSearchQuery('');
                setPage(0);
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#a8a29e',
                fontSize: '12px',
                cursor: 'pointer',
                padding: 0,
                lineHeight: 1,
              }}
            >
              ×
            </button>
          )}
        </div>

        <select
          className="full-grimoire-select"
          aria-label="Sort cards"
          value={sortMode}
          onChange={(e) => {
            setSortMode(e.target.value as SortMode);
            setPage(0);
          }}
        >
          <option value="rarity">Rarity</option>
          <option value="level">Level</option>
          <option value="name">Name</option>
        </select>
      </div>

      {/* Split Two-Column Interior: 2-Col Card Grid (Left) + Selected Inspector (Right) */}
      <div className="full-grimoire-body">
        <div className="full-grimoire-left">
          {pageItems.length === 0 ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                color: '#78716c',
                fontSize: '11.5px',
                padding: '16px',
              }}
            >
              No cards match the current filter.
            </div>
          ) : (
            <div
              key={`${categoryFilter}-${safePage}-${pageAnimNonce}`}
              className={`full-grimoire-grid ${pageAnimDir === 'prev' ? 'page-turn-prev' : 'page-turn-next'}`}
            >
              {pageItems.map(({ entry, def, deckCard }, idx) => {
                const locked = !deckCard;
                const level = deckCard ? deckCard.level : entry.level;
                const equippedIdx = loadout.slots.indexOf(def.id);
                const cdRem = cooldowns[def.id] ?? 0;
                const noCharges = Boolean(deckCard && deckCard.charges !== null && deckCard.charges <= 0);
                const canQuickCast = !locked && !noCharges && cdRem <= 0;
                const isSelected = selDef?.id === def.id;
                return (
                  <div
                    key={def.id}
                    className={`full-grimoire-card-cell ${isSelected ? 'is-selected' : ''}`}
                    style={{ animationDelay: `${idx * 28}ms` }}
                  >
                    <ArcaneCardView
                      cardId={def.id}
                      name={def.name}
                      rarity={def.rarity}
                      category={def.category}
                      level={level}
                      owned={!locked}
                      charges={deckCard?.charges ?? null}
                      equippedSlot={equippedIdx >= 0 ? equippedIdx : null}
                      cooldownSeconds={cdRem}
                      isActive={activeMap[def.id] ?? false}
                      isSelected={isSelected}
                      compact
                      onClick={() => setSelectedCardId(def.id)}
                      onDoubleClick={() => {
                        if (canQuickCast) handleActivate(def.id);
                      }}
                    />
                    {canQuickCast && (
                      <button
                        type="button"
                        className="full-grimoire-quickcast"
                        title={`Quick Cast ${def.name} (Double-Click)`}
                        aria-label={`Quick Cast ${def.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleActivate(def.id);
                        }}
                      >
                        ▶
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Footer */}
          <div className="full-grimoire-pager">
            <button
              type="button"
              className="full-grimoire-pagebtn"
              disabled={safePage === 0}
              aria-label="Previous page"
              onClick={() => {
                setPageAnimDir('prev');
                setPageAnimNonce((n) => n + 1);
                setPage((p) => Math.max(0, p - 1));
              }}
            >
              ‹
            </button>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#e7e5e4',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              className="full-grimoire-pagebtn"
              disabled={safePage >= totalPages - 1}
              aria-label="Next page"
              onClick={() => {
                setPageAnimDir('next');
                setPageAnimNonce((n) => n + 1);
                setPage((p) => Math.min(totalPages - 1, p + 1));
              }}
            >
              ›
            </button>
          </div>
        </div>

        {/* Right Column: Selected Card Detail Panel */}
        {selDef && (() => {
          const selRarityVis = getRarityVisuals(selDef.rarity);
          return (
          <div className="full-grimoire-inspector" data-inspector-card={selDef.id}>
            {/* 1. Large, clear ability logo (shared AbilityLogo component) */}
            <div style={{ position: 'relative', flexShrink: 0 }}>
              <CardDetailBanner
                cardId={selDef.id}
                category={selDef.category}
                rarity={selDef.rarity}
                locked={selLocked}
              />
              {selDeck?.isSoulbound && (
                <span
                  style={{
                    position: 'absolute',
                    top: '6px',
                    right: '6px',
                    padding: '1.5px 5px',
                    borderRadius: '4px',
                    background: 'rgba(14, 15, 21, 0.85)',
                    border: '1px solid rgba(234, 179, 56, 0.45)',
                    color: '#eab338',
                    fontSize: '9px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                  }}
                >
                  <LockIcon size={8} color="#eab338" />
                  Bound
                </span>
              )}
            </div>

            <div className="full-grimoire-inspector-body">
              {/* 2. Ability name */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                <div
                  className="gi-serif"
                  style={{ fontSize: '15px', fontWeight: 700, color: '#f5efe2', lineHeight: 1.15 }}
                >
                  {selDef.name}
                </div>
                {HEROIC_CARD_IDS.has(selDef.id) && (
                  <span
                    style={{
                      padding: '1.5px 6px',
                      borderRadius: '4px',
                      background: 'rgba(234, 179, 56, 0.14)',
                      border: '1px solid rgba(234, 179, 56, 0.55)',
                      color: '#fde68a',
                      fontSize: '8.5px',
                      fontWeight: 800,
                      letterSpacing: '0.06em',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    HEROIC TRUMP
                  </span>
                )}
              </div>

              {/* 3. Rarity */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '1.5px 7px',
                    borderRadius: '4px',
                    background: selLocked ? 'rgba(100, 116, 139, 0.14)' : selRarityVis.badgeBg,
                    border: `1px solid ${selLocked ? 'rgba(100, 116, 139, 0.32)' : selRarityVis.border}`,
                    color: selLocked ? '#94a3b8' : selRarityVis.accent,
                    fontSize: '9.5px',
                    fontWeight: 700,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                  }}
                >
                  {selRarityVis.label}
                </span>
                <span style={{ fontSize: '10px', color: '#78716c', fontWeight: 600 }}>
                  {selDef.category}
                </span>
              </div>

              {/* 4. Level or ownership status */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    color: selLocked ? '#94a3b8' : '#e7e5e4',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {selLocked ? 'Locked · Unowned' : `Owned · Lv.${selLevel} / ${selDef.maxLevel}`}
                </span>
                {selIsActive ? (
                  <span
                    style={{
                      fontSize: '9.5px',
                      fontWeight: 700,
                      color: '#fde047',
                      letterSpacing: '0.06em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Active
                  </span>
                ) : selEquippedSlot >= 0 ? (
                  <span style={{ fontSize: '10px', fontWeight: 600, color: '#eab338' }}>
                    Slot #{selEquippedSlot + 1}
                  </span>
                ) : null}
              </div>

              <p style={{ margin: 0, fontSize: '11px', color: '#a8a29e', lineHeight: 1.38 }}>
                {selDef.description}
              </p>

              <div style={{ height: '1px', background: 'rgba(150, 124, 75, 0.2)', margin: '2px 0' }} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                <div className="full-grimoire-stat-row">
                  <span className="full-grimoire-stat-label">
                    <SwordIcon size={12} color="#eab338" />
                    <span>Power</span>
                  </span>
                  <span style={{ fontWeight: 700, color: '#f5efe2', fontVariantNumeric: 'tabular-nums' }}>
                    {currentPower > 0 ? currentPower : 'Utility'}
                    {currentPower > 0 && nextPower > currentPower && (
                      <span style={{ color: '#4ade80', marginLeft: '5px' }}>▸ {nextPower}</span>
                    )}
                  </span>
                </div>

                <div className="full-grimoire-stat-row">
                  <span className="full-grimoire-stat-label">
                    <ClockIcon />
                    <span>Cooldown</span>
                  </span>
                  <span style={{ fontWeight: 700, color: '#f5efe2', fontVariantNumeric: 'tabular-nums' }}>
                    {baseCd > 0 ? `${baseCd.toFixed(1)} s` : 'Instant'}
                  </span>
                </div>

                <div className="full-grimoire-stat-row">
                  <span className="full-grimoire-stat-label">
                    {selMaster && selMaster.chargesPerCopy !== null ? (
                      <>
                        <ChargeIcon size={11} color="#38bdf8" />
                        <span>Charges</span>
                      </>
                    ) : (
                      <>
                        <SparkIcon size={11} color="#eab338" />
                        <span>Copies</span>
                      </>
                    )}
                  </span>
                  <span style={{ fontWeight: 700, color: '#f5efe2', fontVariantNumeric: 'tabular-nums' }}>
                    {selMaster && selMaster.chargesPerCopy !== null
                      ? `${selCharges ?? 0} / 5`
                      : masterCopiesNeeded !== null
                        ? `${selCopies} / ${masterCopiesNeeded}`
                        : `${selCopies}`}
                  </span>
                </div>
              </div>

              <div style={{ flex: 1 }} />

              <div style={{ fontSize: '10px', color: '#a8a29e', textAlign: 'center' }}>
                {selLocked
                  ? 'Obtain copies in chests or raids to unlock'
                  : selEquippedSlot >= 0
                    ? `Equipped in Slot ${selEquippedSlot + 1} · Press ${selEquippedSlot + 1} to unequip`
                    : 'Press 1–4 or click a top slot to equip'}
              </div>

              <div className="full-grimoire-quickslots" aria-label="Quick Assign Slots">
                {([0, 1, 2, 3] as ActiveCardSlotIndex[]).map((slotIdx) => {
                  const isInSlot = loadout.slots[slotIdx] === selDef.id;
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      disabled={selLocked}
                      className={`full-grimoire-quickslot-pill ${isInSlot ? 'is-equipped' : ''}`}
                      onClick={() => handleSlotToggle(slotIdx, selDef.id, selLocked)}
                    >
                      {isInSlot ? `✓ #${slotIdx + 1}` : `Slot ${slotIdx + 1}`}
                    </button>
                  );
                })}
              </div>

              {/* Primary Action: Cast Spell */}
              <button
                type="button"
                disabled={!canCastSelected}
                className="full-grimoire-primary-btn"
                onClick={() => canCastSelected && handleActivate(selDef.id)}
              >
                {selLocked
                  ? 'Locked'
                  : outOfCharges
                    ? 'Out of Charges'
                    : selCdRemaining > 0
                      ? `Cooldown (${Math.ceil(selCdRemaining)}s)`
                      : selIsActive
                        ? 'Deactivate [Enter]'
                        : 'Cast Spell [Enter]'}
              </button>

              {/* Secondary Action: Fuse / Upgrade */}
              {selMaster && (
                <button
                  type="button"
                  disabled={!canFuseMaster}
                  className="full-grimoire-secondary-btn"
                  onClick={() => {
                    if (!canFuseMaster) return;
                    const result = fuseCard(deckState, selDef.id);
                    if (result.success) onDeckStateChange(result.state);
                  }}
                >
                  {selLocked
                    ? '↑ Fuse Copies'
                    : selLevel >= MAX_CARD_LEVEL
                      ? '★ Max Level'
                      : `↑ Upgrade (${selCopies}/${masterCopiesNeeded ?? '?'})`}
                </button>
              )}

              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={() => onDeckStateChange(grantCardCopy(deckState, selDef.id, 1))}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#78716c',
                    fontSize: '9.5px',
                    cursor: 'pointer',
                    padding: '2px 0 0',
                    textAlign: 'center',
                  }}
                >
                  {selLocked ? '+1 Copy (Dev Unlock)' : '+1 Copy (Dev)'}
                </button>
              )}
            </div>
          </div>
          );
        })()}
      </div>

      {/* Compact Keyboard Hint Footer */}
      <div className="full-grimoire-keyhints">
        <span>
          <span className="full-grimoire-keycap">↑↓←→</span> Browse
        </span>
        <span>
          <span className="full-grimoire-keycap">1–4</span> Equip
        </span>
        <span>
          <span className="full-grimoire-keycap">DblClick / Enter</span> Cast
        </span>
        <span>
          <span className="full-grimoire-keycap">Hold Tab</span> Wheel
        </span>
      </div>
    </aside>
  );
}
