/**
 * GrimoireOverlay.tsx
 *
 * Close-up Ancient Open-Book Card Album interface for the Living Grimoire (`inspecting` mode).
 * Presents two symmetrical aged-parchment pages bound at a central leather spine,
 * each containing hand-inked rectangular card slots where collected cards rest inside
 * corner slits and empty slots remain visibly inscribed on the parchment.
 *
 * Reuses 100% of the existing PlayerDeckState, MASTER_CARD_CATALOG, HEROIC_TRUMP_CARDS,
 * CARD_DEFINITIONS, loadout equipping, spell activation, and copy fusion logic.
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
  /** Closes close-up inspection and returns the Grimoire to floating companion mode. */
  onClose: () => void;
  /** Dismisses the floating Grimoire companion completely ([G]). */
  onDismissBook?: () => void;
}

type SortMode = 'rarity' | 'level' | 'name';

const RARITY_RANK: Record<string, number> = {
  Mythic: 5,
  Legendary: 4,
  Epic: 3,
  Rare: 2,
  Common: 1,
};

const SLOTS_PER_PAGE = 4;
const SLOTS_PER_SPREAD = SLOTS_PER_PAGE * 2; // 4 on Left Page + 4 on Right Page = 8 per open spread
const TOTAL_ALBUM_POCKETS = 32; // 4 full spreads of numbered ancient binder pockets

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
    stroke="#7c5d32"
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
    stroke="#6b5233"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

/**
 * Hand-drawn sepia ink rectangular border & album corner slits rendered inside every parchment slot.
 */
const HandDrawnSlotBorderSvg: React.FC<{ hasCard: boolean }> = ({ hasCard }) => (
  <svg
    className="grimoire-slot-ink-svg"
    viewBox="0 0 160 200"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    {/* Outer hand-inked sepia rectangular rule (slight organic double-stroke look) */}
    <path
      d="M 6 7 Q 80 5.5 154 7 Q 155.5 100 154 193 Q 80 194.5 6 193 Q 4.5 100 6 7 Z"
      fill="none"
      stroke={hasCard ? 'rgba(92, 62, 30, 0.55)' : 'rgba(104, 72, 38, 0.62)'}
      strokeWidth="1.5"
    />
    {/* Inner fine rule */}
    <rect
      x="10.5"
      y="11.5"
      width="139"
      height="177"
      rx="2"
      fill="none"
      stroke="rgba(116, 82, 44, 0.32)"
      strokeWidth="0.9"
      strokeDasharray={hasCard ? undefined : '4 3'}
    />
    {/* Four hand-drawn diagonal album corner mounting slits */}
    <path
      d="M 4 22 L 21 5 M 139 5 L 156 22 M 4 178 L 21 195 M 139 195 L 156 178"
      fill="none"
      stroke="rgba(82, 53, 24, 0.68)"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

interface ResolvedCardSlotItem {
  entry: OwnedCardEntry;
  def: CardDefinition<AnyCardId>;
  deckCard: PlayerDeckState['ownedCards'][string] | undefined;
}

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
  onDismissBook,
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

  const visibleItems: ResolvedCardSlotItem[] = useMemo(() => {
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

  // Total album pockets: in unfiltered 'All' view, show at least TOTAL_ALBUM_POCKETS (32) so empty binder slots remain visible
  const isUnfilteredAll = categoryFilter === 'All' && searchQuery.trim() === '';
  const totalSlotsCount = isUnfilteredAll
    ? Math.max(TOTAL_ALBUM_POCKETS, Math.ceil(visibleItems.length / SLOTS_PER_SPREAD) * SLOTS_PER_SPREAD)
    : Math.max(SLOTS_PER_SPREAD, Math.ceil(visibleItems.length / SLOTS_PER_SPREAD) * SLOTS_PER_SPREAD);

  const totalSpreads = Math.max(1, Math.ceil(totalSlotsCount / SLOTS_PER_SPREAD));
  const safeSpread = Math.min(page, totalSpreads - 1);
  const spreadStartIdx = safeSpread * SLOTS_PER_SPREAD;

  const spreadSlots: Array<{ slotNumber: number; item: ResolvedCardSlotItem | null }> = useMemo(() => {
    const arr: Array<{ slotNumber: number; item: ResolvedCardSlotItem | null }> = [];
    for (let i = 0; i < SLOTS_PER_SPREAD; i++) {
      const globalIdx = spreadStartIdx + i;
      arr.push({
        slotNumber: globalIdx + 1,
        item: globalIdx < visibleItems.length ? visibleItems[globalIdx] : null,
      });
    }
    return arr;
  }, [spreadStartIdx, visibleItems]);

  const leftPageSlots = spreadSlots.slice(0, SLOTS_PER_PAGE);
  const rightPageSlots = spreadSlots.slice(SLOTS_PER_PAGE, SLOTS_PER_SPREAD);

  const activeMap: Record<string, boolean> = {
    flight: isFlying,
    gale_flight: isFlying,
    weapon: hasWeapon,
    invisibility: isInvisible,
    phantom_cloak: isInvisible,
  };

  useEffect(() => {
    if (!isOpen) return;
    setCategoryFilter('All');
    setSearchQuery('');
    setPage(0);
    setSelectedCardId(null);
  }, [isOpen]);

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

  // Keyboard navigation: Arrow keys browse slots across pages, 1–4 assign quick-slot, Enter casts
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
          const nextSpread = Math.floor(nextIdx / SLOTS_PER_SPREAD);
          if (nextSpread !== safeSpread) {
            setPageAnimDir(nextSpread > safeSpread ? 'next' : 'prev');
            setPageAnimNonce((n) => n + 1);
            setPage(nextSpread);
          }
          setSelectedCardId(visibleItems[nextIdx].def.id);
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
  }, [isOpen, visibleItems, selectedItem, safeSpread, handleSlotToggle, handleActivate]);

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

  const renderAlbumPageSlot = (
    slotObj: { slotNumber: number; item: ResolvedCardSlotItem | null },
    animIdx: number
  ) => {
    const slotLabel = `NO. ${String(slotObj.slotNumber).padStart(3, '0')}`;
    const cardItem = slotObj.item;

    // Empty / Unclaimed Parchment Slot (or Locked Uncollected Card Slot)
    if (!cardItem || !cardItem.deckCard) {
      const isLockedCatalogCard = Boolean(cardItem && !cardItem.deckCard);
      const isSelected = Boolean(cardItem && selDef?.id === cardItem.def.id);
      return (
        <div
          key={`slot-${slotObj.slotNumber}`}
          data-album-slot={slotObj.slotNumber}
          data-slot-empty="true"
          className={`grimoire-album-slot is-empty-slot ${isSelected ? 'is-selected' : ''}`}
          onClick={() => {
            if (cardItem) setSelectedCardId(cardItem.def.id);
          }}
          style={{ cursor: cardItem ? 'pointer' : 'default' }}
        >
          <HandDrawnSlotBorderSvg hasCard={false} />
          <div className="grimoire-empty-slot-interior">
            <span className="grimoire-slot-number">{slotLabel}</span>
            <span className="grimoire-empty-emblem" aria-hidden="true">
              ◇
            </span>
            <span className="grimoire-empty-caption">
              {isLockedCatalogCard ? cardItem!.def.name : 'Empty Slot'}
            </span>
            {isLockedCatalogCard && (
              <span className="grimoire-empty-subcaption">Uncollected</span>
            )}
          </div>
        </div>
      );
    }

    const { entry, def, deckCard } = cardItem;
    const level = deckCard.level || entry.level;
    const equippedIdx = loadout.slots.indexOf(def.id);
    const cdRem = cooldowns[def.id] ?? 0;
    const noCharges = Boolean(deckCard.charges !== null && deckCard.charges <= 0);
    const canQuickCast = !noCharges && cdRem <= 0;
    const isSelected = selDef?.id === def.id;

    return (
      <div
        key={def.id}
        data-album-slot={slotObj.slotNumber}
        data-slot-empty="false"
        className={`grimoire-album-slot has-card ${isSelected ? 'is-selected' : ''}`}
        style={{ animationDelay: `${animIdx * 24}ms` }}
      >
        <HandDrawnSlotBorderSvg hasCard />
        <span className="grimoire-slot-number-tag">{slotLabel}</span>
        <div className="grimoire-slot-card-mount">
          <ArcaneCardView
            cardId={def.id}
            name={def.name}
            rarity={def.rarity}
            category={def.category}
            level={level}
            owned
            charges={deckCard.charges ?? null}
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
      </div>
    );
  };

  const leftPageNum = safeSpread * 2 + 1;
  const rightPageNum = safeSpread * 2 + 2;

  return (
    <div
      className="grimoire-album-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        aria-label="Spell Grimoire"
        className="grimoire-album-stage"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* ── ANCIENT LEATHER OPEN-BOOK CARD ALBUM (TWO PARCHMENT PAGES) ── */}
        <div className="grimoire-open-book">
          {/* Brass Corner Protectors on Outer Leather Tome */}
          <span className="grimoire-brass-corner tl" aria-hidden="true" />
          <span className="grimoire-brass-corner tr" aria-hidden="true" />
          <span className="grimoire-brass-corner bl" aria-hidden="true" />
          <span className="grimoire-brass-corner br" aria-hidden="true" />

          {/* Top Bound Leather Toolbar: Loadout Slots + Category Ink Tabs + Search */}
          <header className="grimoire-book-topbar">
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

            <div className="grimoire-book-controls-row">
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

              <div className="full-grimoire-toolbar">
                <div className="full-grimoire-search">
                  <SearchIcon />
                  <input
                    type="text"
                    value={searchQuery}
                    placeholder="Filter binder..."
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
                      className="grimoire-clear-search"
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
            </div>
          </header>

          {/* ── TWO PARCHMENT ALBUM PAGES SPREAD ── */}
          <div className="grimoire-parchment-spread">
            {/* Real 3D flipping parchment leaf overlay on page turn */}
            {pageAnimNonce > 0 && (
              <div
                key={`flip-${pageAnimNonce}`}
                className={`grimoire-flip-leaf ${
                  pageAnimDir === 'prev' ? 'is-prev' : 'is-next'
                }`}
                aria-hidden="true"
              />
            )}

            {/* LEFT PARCHMENT PAGE */}
            <div className="grimoire-parchment-page is-left-page">
              <div className="grimoire-page-running-head">
                <span>GREED ISLAND BINDER</span>
                <span>PAGE {leftPageNum}</span>
              </div>

              <div className="grimoire-page-slots-grid">
                {leftPageSlots.map((slotObj, idx) => renderAlbumPageSlot(slotObj, idx))}
              </div>

              <div className="grimoire-page-footer">
                <button
                  type="button"
                  className="grimoire-turn-btn"
                  disabled={safeSpread === 0}
                  aria-label="Previous page"
                  onClick={() => {
                    setPageAnimDir('prev');
                    setPageAnimNonce((n) => n + 1);
                    setPage((p) => Math.max(0, p - 1));
                  }}
                >
                  ‹ Prev Pages
                </button>
                <span className="grimoire-folio-num">— {leftPageNum} —</span>
              </div>
            </div>

            {/* BOUND CENTRAL SPINE CREASE & STITCHING */}
            <div className="grimoire-book-spine-gutter" aria-hidden="true">
              <span className="grimoire-spine-stitch top" />
              <span className="grimoire-spine-stitch mid" />
              <span className="grimoire-spine-stitch bot" />
            </div>

            {/* RIGHT PARCHMENT PAGE */}
            <div className="grimoire-parchment-page is-right-page">
              <div className="grimoire-page-running-head">
                <span>{categoryFilter === 'All' ? 'ARCANE CATALOGUE' : `${categoryFilter.toUpperCase()} CHAPTER`}</span>
                <span>PAGE {rightPageNum}</span>
              </div>

              <div className="grimoire-page-slots-grid">
                {rightPageSlots.map((slotObj, idx) => renderAlbumPageSlot(slotObj, idx + SLOTS_PER_PAGE))}
              </div>

              <div className="grimoire-page-footer">
                <span className="grimoire-folio-num">— {rightPageNum} —</span>
                <button
                  type="button"
                  className="grimoire-turn-btn"
                  disabled={safeSpread >= totalSpreads - 1}
                  aria-label="Next page"
                  onClick={() => {
                    setPageAnimDir('next');
                    setPageAnimNonce((n) => n + 1);
                    setPage((p) => Math.min(totalSpreads - 1, p + 1));
                  }}
                >
                  Next Pages ›
                </button>
              </div>
            </div>
          </div>

          {/* Tome Footer Hints + Return / Dismiss Actions */}
          <footer className="grimoire-book-bottombar">
            <div className="full-grimoire-keyhints">
              <span>
                <span className="full-grimoire-keycap">↑↓←→</span> Select Slot
              </span>
              <span>
                <span className="full-grimoire-keycap">1–4</span> Equip
              </span>
              <span>
                <span className="full-grimoire-keycap">Enter</span> Cast
              </span>
              <span>
                <span className="full-grimoire-keycap">Spread {safeSpread + 1}/{totalSpreads}</span>
              </span>
            </div>

            <div className="grimoire-book-action-group">
              <button
                type="button"
                className="grimoire-return-btn"
                onClick={onClose}
                title="Close album view and keep Grimoire floating beside you (Esc / B)"
              >
                Close Pages [Esc]
              </button>
              {onDismissBook && (
                <button
                  type="button"
                  className="grimoire-dismiss-btn"
                  onClick={onDismissBook}
                  title="Close and dismiss the floating Grimoire ([G])"
                >
                  Dismiss [G]
                </button>
              )}
            </div>
          </footer>
        </div>

        {/* ── SELECTED CARD INSPECTOR FOLIO ── */}
        {selDef && (() => {
          const selRarityVis = getRarityVisuals(selDef.rarity);
          return (
            <aside className="full-grimoire-inspector" data-inspector-card={selDef.id}>
              {/* 1. Large, clear ability logo */}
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
                  <span style={{ fontSize: '10px', color: '#a8a29e', fontWeight: 600 }}>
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

                <p style={{ margin: 0, fontSize: '11px', color: '#c7c1b6', lineHeight: 1.42 }}>
                  {selDef.description}
                </p>

                <div style={{ height: '1px', background: 'rgba(197, 160, 89, 0.22)', margin: '2px 0' }} />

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
                      : 'Press 1–4 or click a slot below to equip'}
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
            </aside>
          );
        })()}
      </section>
    </div>
  );
}
