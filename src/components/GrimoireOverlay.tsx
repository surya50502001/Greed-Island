/**
 * GrimoireOverlay.tsx
 * Non-blocking right-docked "Full Grimoire" panel matching the dark-obsidian
 * & antique-gold reference design. Leaves the character, 3D held book, world,
 * and bottom hotbar clearly visible on the left while supporting full deck
 * filtering, searching, sorting, equipping, casting, and card fusion/upgrades.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CARD_DEFINITIONS, CardDefinition } from '../types/game';
import {
  ActiveCardLoadout,
  ActiveCardSlotIndex,
  AnyCardId,
  CardCooldownMap,
  CardInventory,
  DEFAULT_MAX_CARD_LEVEL,
  OwnedCardEntry,
} from '../domain/cards/types';
import { getCardUpgradeCost } from '../domain/cards/rules';
import {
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
  indexToShortcut,
  isExactMatch,
  isValidPrefix,
  shortcutToIndex,
} from '../utils/shortcutLabels';
import { ArcaneCardView, CardDetailBanner, getRarityStars } from './ArcaneCardView';
import { ChargeIcon, LockIcon, SparkIcon, SwordIcon } from './GameIcons';
import './GrimoireOverlay.css';

export interface GrimoireOverlayProps {
  isOpen: boolean;
  isFlying: boolean;
  hasWeapon: boolean;
  isInvisible: boolean;
  inventory: CardInventory;
  loadout: ActiveCardLoadout;
  cooldowns: CardCooldownMap;
  onActivateCard: (id: AnyCardId) => boolean;
  onEquipCard: (id: AnyCardId, slot: ActiveCardSlotIndex) => void;
  onUnequipSlot: (slot: ActiveCardSlotIndex) => void;
  onUpgradeCard: (id: AnyCardId) => void;
  onClose: () => void;
  deckState?: PlayerDeckState;
  onDeckStateChange?: (next: PlayerDeckState) => void;
  onSwitchToDial?: () => void;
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

function resolveCardDefinition(cardId: AnyCardId): CardDefinition<AnyCardId> {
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
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#967c4b" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <polyline points="12 7 12 12 15.5 14" />
  </svg>
);

const SearchIcon: React.FC = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#78716c" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

export function GrimoireOverlay({
  isOpen,
  isFlying,
  hasWeapon,
  isInvisible,
  inventory,
  loadout,
  cooldowns,
  onActivateCard,
  onEquipCard,
  onUnequipSlot,
  onUpgradeCard,
  onClose,
  deckState,
  onDeckStateChange,
  onSwitchToDial,
}: GrimoireOverlayProps) {
  const [categoryFilter, setCategoryFilter] = useState<'All' | CardCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('rarity');
  const [page, setPage] = useState(0);
  const [selectedCardId, setSelectedCardId] = useState<AnyCardId | null>(null);
  const [targetSlot, setTargetSlot] = useState<ActiveCardSlotIndex>(0);
  const [shortcutBuffer, setShortcutBuffer] = useState('');
  const binderResolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Merge owned deckState cards, legacy inventory cards, and locked catalog entries
  const allEntries = useMemo(() => {
    if (!deckState) {
      return Object.values(inventory.cards);
    }
    const map = new Map<string, OwnedCardEntry>();
    for (const owned of Object.values(deckState.ownedCards)) {
      map.set(owned.cardId, {
        cardId: owned.cardId,
        level: owned.level,
        duplicates: owned.copies,
      });
    }
    for (const invEntry of Object.values(inventory.cards)) {
      if (
        !map.has(invEntry.cardId) &&
        invEntry.cardId !== 'flight' &&
        invEntry.cardId !== 'invisibility'
      ) {
        map.set(invEntry.cardId, invEntry);
      }
    }
    for (const master of MASTER_CARD_CATALOG) {
      if (!map.has(master.id)) {
        map.set(master.id, {
          cardId: master.id,
          level: 0,
          duplicates: 0,
        });
      }
    }
    return Array.from(map.values());
  }, [deckState, inventory]);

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
      const cat = getMasterCard(entry.cardId)?.category;
      if (cat && cat in counts) {
        counts[cat] += 1;
      }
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
        deckCard: deckState?.ownedCards[entry.cardId],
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
      // Unlocked cards always appear before locked ones in Rarity/Level sorts
      const aLocked = deckState && !a.deckCard ? 1 : 0;
      const bLocked = deckState && !b.deckCard ? 1 : 0;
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
  }, [allEntries, deckState, categoryFilter, searchQuery, sortMode]);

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
    if (!isOpen) {
      setShortcutBuffer('');
      if (binderResolveTimerRef.current) clearTimeout(binderResolveTimerRef.current);
      return;
    }
    setCategoryFilter('All');
    setSearchQuery('');
    setPage(0);
    setSelectedCardId(null);
    setShortcutBuffer('');
  }, [isOpen]);

  // Ensure a valid card stays selected
  useEffect(() => {
    if (!isOpen || visibleItems.length === 0) return;
    if (!selectedCardId || !visibleItems.some((item) => item.def.id === selectedCardId)) {
      setSelectedCardId(visibleItems[0].def.id);
    }
  }, [isOpen, visibleItems, selectedCardId]);

  // Sync default equip slot highlight to currently selected card's equipped slot (or first free slot)
  useEffect(() => {
    if (!selectedCardId) return;
    const eqIdx = loadout.slots.indexOf(selectedCardId);
    if (eqIdx >= 0) {
      setTargetSlot(eqIdx as ActiveCardSlotIndex);
      return;
    }
    const emptyIdx = loadout.slots.indexOf(null);
    if (emptyIdx >= 0) {
      setTargetSlot(emptyIdx as ActiveCardSlotIndex);
    }
  }, [selectedCardId, loadout.slots]);

  const handleActivate = useCallback(
    (id: AnyCardId) => {
      const ok = onActivateCard(id);
      if (ok) onClose();
    },
    [onActivateCard, onClose]
  );

  // Keyboard navigation + A-F, H-Z quick-cast (respecting input focus)
  useEffect(() => {
    if (!isOpen) return;

    const castItemByIndex = (oneBasedIdx: number) => {
      const item = visibleItems[oneBasedIdx - 1];
      if (!item) return;
      const locked = Boolean(deckState && !item.deckCard);
      setShortcutBuffer('');
      setSelectedCardId(item.def.id);
      setPage(Math.floor((oneBasedIdx - 1) / CARDS_PER_PAGE));
      if (!locked) {
        handleActivate(item.def.id);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setPage((prev) => (prev > 0 ? prev - 1 : totalPages - 1));
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        setPage((prev) => (prev + 1) % totalPages);
        return;
      }
      if (e.code === 'Enter' && shortcutBuffer) {
        const idx = shortcutToIndex(shortcutBuffer);
        if (idx >= 1 && idx <= visibleItems.length) {
          e.preventDefault();
          if (binderResolveTimerRef.current) clearTimeout(binderResolveTimerRef.current);
          castItemByIndex(idx);
        }
        return;
      }

      if (e.code === 'KeyG' || e.key.toUpperCase() === 'G') return;
      const letter = e.key.toUpperCase();
      if (!/^[A-FH-Z]$/.test(letter)) return;

      e.preventDefault();
      e.stopPropagation();

      const total = visibleItems.length;
      const nextBuffer = shortcutBuffer + letter;
      const nextIsExact = isExactMatch(nextBuffer, total);
      const nextIsPrefix = isValidPrefix(nextBuffer, total);

      if (!nextIsPrefix && !nextIsExact) {
        setShortcutBuffer('');
        return;
      }
      if (binderResolveTimerRef.current) clearTimeout(binderResolveTimerRef.current);

      const idx = shortcutToIndex(nextBuffer);
      if (idx >= 1 && idx <= total) {
        setSelectedCardId(visibleItems[idx - 1].def.id);
        setPage(Math.floor((idx - 1) / CARDS_PER_PAGE));
      }

      const isAlsoPrefix =
        isValidPrefix(nextBuffer + 'A', total) || isValidPrefix(nextBuffer + 'B', total);

      if (nextIsExact && !isAlsoPrefix) {
        castItemByIndex(idx);
      } else {
        setShortcutBuffer(nextBuffer);
        if (nextIsExact) {
          binderResolveTimerRef.current = setTimeout(() => castItemByIndex(idx), 360);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (binderResolveTimerRef.current) clearTimeout(binderResolveTimerRef.current);
    };
  }, [isOpen, totalPages, visibleItems, deckState, shortcutBuffer, handleActivate]);

  if (!isOpen) return null;

  const selectedItem =
    visibleItems.find((it) => it.def.id === selectedCardId) ?? visibleItems[0] ?? null;

  const selDef = selectedItem?.def ?? null;
  const selEntry = selectedItem?.entry ?? null;
  const selDeck = selectedItem?.deckCard;
  const selMaster = selDef ? getMasterCard(selDef.id) : undefined;
  const selLocked = Boolean(deckState && !selDeck);
  const selLevel = selDeck ? selDeck.level : selEntry ? selEntry.level : 1;
  const selCopies = selDeck ? selDeck.copies : selEntry ? selEntry.duplicates : 0;
  const selCharges = selDeck?.charges ?? null;
  const selCdRemaining = selDef ? cooldowns[selDef.id] ?? 0 : 0;
  const selEquippedSlot = selDef ? loadout.slots.indexOf(selDef.id) : -1;
  const selIsActive = selDef ? activeMap[selDef.id] ?? false : false;

  // Compute stats for inspector
  const currentPower = selMaster && !selLocked ? getCardPowerAtLevel(selMaster, selLevel) : selMaster?.basePower ?? 0;
  const nextPower =
    selMaster && selLevel < MAX_CARD_LEVEL
      ? getCardPowerAtLevel(selMaster, Math.max(1, selLevel) + 1)
      : currentPower;
  const baseCd = selMaster ? getCardCooldownAtLevel(selMaster, Math.max(1, selLevel)) : selDef?.cooldownSeconds ?? 0;

  const masterCopiesNeeded =
    selMaster && selDeck ? getCopiesRequiredForNextLevel(selMaster, selDeck.level) : null;
  const canFuseMaster = Boolean(
    deckState &&
      onDeckStateChange &&
      selMaster &&
      selDeck &&
      masterCopiesNeeded !== null &&
      selDeck.copies >= masterCopiesNeeded &&
      selDeck.level < MAX_CARD_LEVEL
  );

  const selMaxLevel = selDef?.maxLevel ?? MAX_CARD_LEVEL;
  const legacyUpgradeCost = selDef && selEntry ? getCardUpgradeCost(selEntry.level) : 0;
  const canUpgradeLegacy = Boolean(
    selDef &&
      selEntry &&
      !selMaster &&
      selEntry.level < selMaxLevel &&
      selEntry.duplicates >= legacyUpgradeCost
  );

  const outOfCharges = Boolean(selMaster && selDeck && selCharges !== null && selCharges <= 0);
  const canCastSelected = Boolean(!selLocked && !outOfCharges && selCdRemaining <= 0);

  return (
    <aside
      aria-label="Full Grimoire"
      className="full-grimoire-panel"
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Overlapping Ornate Arched Top Plaque */}
      <div className="full-grimoire-plaque">
        <span style={{ color: '#eab338', fontSize: '9px' }}>◆</span>
        <span className="gi-serif" style={{ fontSize: '13.5px', fontWeight: 700, letterSpacing: '0.06em', color: '#f5efe2' }}>
          Full Grimoire
        </span>
        <span style={{ color: '#eab338', fontSize: '9px' }}>◆</span>
      </div>

      {/* Circular Close Button */}
      <button
        type="button"
        className="full-grimoire-close"
        aria-label="Close Full Grimoire"
        onClick={onClose}
      >
        ×
      </button>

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

      {/* Search, Sort & Quick Cast Switcher */}
      <div className="full-grimoire-toolbar">
        <div className="full-grimoire-search">
          <SearchIcon />
          <input
            type="text"
            value={searchQuery}
            placeholder="Search cards..."
            aria-label="Search cards"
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

        {onSwitchToDial && (
          <button
            type="button"
            className="full-grimoire-quickbtn"
            onClick={onSwitchToDial}
            title="Switch to Quick-Cast Bar [Tab]"
          >
            Quick Cast [Tab]
          </button>
        )}
      </div>

      {/* Split Two-Column Interior: 2-Col Card Grid (Left) + Selected Inspector (Right) */}
      <div className="full-grimoire-body">
        {/* Left Column: 2-Column Compact Grid + Pagination */}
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
            <div className="full-grimoire-grid">
              {pageItems.map(({ entry, def, deckCard }, idx) => {
                const locked = Boolean(deckState && !deckCard);
                const level = deckCard ? deckCard.level : entry.level;
                const equippedIdx = loadout.slots.indexOf(def.id);
                const master = getMasterCard(def.id);
                const shortcut = indexToShortcut(safePage * CARDS_PER_PAGE + idx + 1);
                return (
                  <div key={def.id} style={{ minHeight: '78px' }}>
                    <ArcaneCardView
                      cardId={def.id}
                      name={def.name}
                      rarity={def.rarity}
                      category={def.category}
                      accentColor={def.accentColor}
                      glowColor={def.glowColor}
                      level={level}
                      copies={deckCard?.copies ?? entry.duplicates}
                      charges={deckCard?.charges ?? null}
                      isChargeBased={Boolean(master && master.chargesPerCopy !== null)}
                      isSoulbound={deckCard?.isSoulbound ?? false}
                      equippedSlot={equippedIdx}
                      shortcut={shortcut}
                      cooldownSec={cooldowns[def.id] ?? 0}
                      isActive={activeMap[def.id] ?? false}
                      isSelected={selDef?.id === def.id}
                      isLocked={locked}
                      compact
                      onClick={() => setSelectedCardId(def.id)}
                    />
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
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              ‹
            </button>
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#e7e5e4', fontVariantNumeric: 'tabular-nums' }}>
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              className="full-grimoire-pagebtn"
              disabled={safePage >= totalPages - 1}
              aria-label="Next page"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            >
              ›
            </button>
          </div>
        </div>

        {/* Right Column: Selected Card Detail Panel */}
        {selDef && (
          <div className="full-grimoire-inspector">
            {/* Top Dramatic Vignetted Artwork Banner */}
            <div style={{ position: 'relative', height: '82px', flexShrink: 0, overflow: 'hidden' }}>
              <CardDetailBanner cardId={selDef.id} category={selDef.category} />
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
              {/* Name */}
              <div
                className="gi-serif"
                style={{ fontSize: '15px', fontWeight: 700, color: '#f5efe2', lineHeight: 1.15 }}
              >
                {selDef.name}
              </div>

              {/* Stars + Level */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '11.5px', letterSpacing: '1px' }}>
                  <span style={{ color: '#eab338' }}>{'★'.repeat(getRarityStars(selDef.rarity))}</span>
                  <span style={{ color: '#44403c' }}>{'★'.repeat(5 - getRarityStars(selDef.rarity))}</span>
                </span>
                <span style={{ fontSize: '11px', fontWeight: 700, color: selLocked ? '#78716c' : '#e7e5e4' }}>
                  {selLocked ? 'Locked' : `Lv.${selLevel} / ${selDef.maxLevel}`}
                </span>
              </div>

              {/* Description */}
              <p style={{ margin: 0, fontSize: '11px', color: '#a8a29e', lineHeight: 1.38 }}>
                {selDef.description}
              </p>

              <div style={{ height: '1px', background: 'rgba(150, 124, 75, 0.2)', margin: '2px 0' }} />

              {/* 3-Row Compact Icon Stats */}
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

              {/* Equip Target Slot Picker (1-4) + Cast shortcut */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                {([0, 1, 2, 3] as ActiveCardSlotIndex[]).map((slotIdx) => {
                  const isAssignedHere = loadout.slots[slotIdx] === selDef.id;
                  const isTarget = targetSlot === slotIdx;
                  return (
                    <button
                      key={slotIdx}
                      type="button"
                      disabled={selLocked}
                      title={
                        isAssignedHere
                          ? `Unequip Slot ${slotIdx + 1}`
                          : `Assign Slot ${slotIdx + 1}`
                      }
                      onClick={() => {
                        setTargetSlot(slotIdx);
                        if (isAssignedHere) {
                          onUnequipSlot(slotIdx);
                        } else if (!selLocked) {
                          onEquipCard(selDef.id, slotIdx);
                        }
                      }}
                      style={{
                        flex: 1,
                        padding: '4px 0',
                        borderRadius: '4px',
                        border: `1px solid ${
                          isAssignedHere
                            ? '#eab338'
                            : isTarget
                              ? 'rgba(234, 179, 56, 0.55)'
                              : 'rgba(150, 124, 75, 0.28)'
                        }`,
                        background: isAssignedHere ? 'rgba(234, 179, 56, 0.22)' : '#181a22',
                        color: isAssignedHere ? '#fde68a' : '#b8b2a6',
                        fontSize: '10px',
                        fontWeight: 700,
                        cursor: selLocked ? 'not-allowed' : 'pointer',
                      }}
                    >
                      S{slotIdx + 1}
                    </button>
                  );
                })}
                <button
                  type="button"
                  disabled={!canCastSelected}
                  onClick={() => canCastSelected && handleActivate(selDef.id)}
                  style={{
                    padding: '4px 9px',
                    borderRadius: '4px',
                    border: `1px solid ${canCastSelected ? '#967c4b' : 'rgba(120, 113, 108, 0.25)'}`,
                    background: '#181a22',
                    color: canCastSelected ? '#f5efe2' : '#78716c',
                    fontSize: '10px',
                    fontWeight: 700,
                    cursor: canCastSelected ? 'pointer' : 'not-allowed',
                  }}
                >
                  {selCdRemaining > 0
                    ? `${Math.ceil(selCdRemaining)}s`
                    : selIsActive
                      ? 'Stop'
                      : 'Cast'}
                </button>
              </div>

              {/* Primary Solid Gold Equip Button */}
              <button
                type="button"
                disabled={selLocked}
                className="full-grimoire-primary-btn"
                onClick={() => {
                  if (selLocked) return;
                  if (selEquippedSlot >= 0 && selEquippedSlot === targetSlot) {
                    onUnequipSlot(selEquippedSlot as ActiveCardSlotIndex);
                  } else {
                    onEquipCard(selDef.id, targetSlot);
                  }
                }}
              >
                {selLocked
                  ? 'Locked'
                  : selEquippedSlot >= 0 && selEquippedSlot === targetSlot
                    ? `Unequip (Slot ${selEquippedSlot + 1})`
                    : `Equip (Slot ${targetSlot + 1})`}
              </button>

              {/* Secondary Dark Gold-Trimmed Upgrade Button */}
              {selMaster && deckState && onDeckStateChange ? (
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
                    ? '↑ Upgrade'
                    : selLevel >= MAX_CARD_LEVEL
                      ? '★ Max Level'
                      : masterCopiesNeeded !== null && canFuseMaster
                        ? `↑ Upgrade (${selCopies}/${masterCopiesNeeded})`
                        : `↑ Upgrade (${selCopies}/${masterCopiesNeeded ?? '?'})`}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canUpgradeLegacy}
                  className="full-grimoire-secondary-btn"
                  onClick={() => canUpgradeLegacy && onUpgradeCard(selDef.id)}
                >
                  {selLevel >= selMaxLevel
                    ? '★ Max Level'
                    : `↑ Upgrade (${selCopies}/${legacyUpgradeCost})`}
                </button>
              )}

              {/* Subtle Dev Helper: Grant +1 Copy */}
              {deckState && onDeckStateChange && (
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
                  {selLocked ? '+1 Copy (Test Unlock)' : '+1 Copy (Test)'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
