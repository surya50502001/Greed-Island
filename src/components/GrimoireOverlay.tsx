/**
 * GrimoireOverlay.tsx
 *
 * Wide Horizontal Ancient Open-Book Card Album (`inspecting` mode).
 * Procedural CSS + SVG leather tome, brass corner hardware, central spine medallions,
 * stacked parchment page edges, and symmetrical Left + Right pages (3x2 = 6 slots per page,
 * 12 slots per spread) with hand-inked compass-star empty slots and a toggleable Details drawer.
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
  onDismissBook?: () => void;
}

const RARITY_RANK: Record<string, number> = {
  Mythic: 5,
  Legendary: 4,
  Epic: 3,
  Rare: 2,
  Common: 1,
};

const SLOTS_PER_PAGE = 6; // 3 columns x 2 rows per page
const SLOTS_PER_SPREAD = SLOTS_PER_PAGE * 2; // 12 slots per horizontal open spread
const TOTAL_ALBUM_POCKETS = 36; // 3 full horizontal spreads (36 pockets)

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

/** Hand-inked sepia border + 4-point compass-star watermark for empty parchment slots. */
const HandDrawnEmptySlotSvg: React.FC = () => (
  <svg
    className="grimoire-slot-ink-svg"
    viewBox="0 0 160 200"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <rect
      x="6"
      y="6"
      width="148"
      height="188"
      rx="3"
      fill="none"
      stroke="rgba(104, 72, 38, 0.52)"
      strokeWidth="1.4"
    />
    <rect
      x="11"
      y="11"
      width="138"
      height="178"
      rx="2"
      fill="none"
      stroke="rgba(116, 82, 44, 0.28)"
      strokeWidth="0.9"
    />
    {/* Corner filigree */}
    <path
      d="M 6 22 L 22 6 M 138 6 L 154 22 M 6 178 L 22 194 M 138 194 L 154 178"
      fill="none"
      stroke="rgba(96, 64, 30, 0.58)"
      strokeWidth="1.4"
      strokeLinecap="round"
    />
    {/* Central 4-point compass-star watermark */}
    <g transform="translate(80, 100)" opacity="0.38">
      <circle cx="0" cy="0" r="19" fill="none" stroke="#6b4a24" strokeWidth="1.1" />
      <path
        d="M 0 -28 L 6 -6 L 28 0 L 6 6 L 0 28 L -6 6 L -28 0 L -6 -6 Z"
        fill="none"
        stroke="#6b4a24"
        strokeWidth="1.2"
      />
    </g>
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
  const [page, setPage] = useState(0);
  const [pageAnimDir, setPageAnimDir] = useState<'next' | 'prev'>('next');
  const [pageAnimNonce, setPageAnimNonce] = useState(0);
  const [selectedCardId, setSelectedCardId] = useState<AnyCardId | null>(null);
  const [showDetails, setShowDetails] = useState(false);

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

  const visibleItems: ResolvedCardSlotItem[] = useMemo(() => {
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
        return true;
      });

    filtered.sort((a, b) => {
      const aLocked = !a.deckCard ? 1 : 0;
      const bLocked = !b.deckCard ? 1 : 0;
      if (aLocked !== bLocked) return aLocked - bLocked;
      const rarDiff = (RARITY_RANK[b.def.rarity] ?? 0) - (RARITY_RANK[a.def.rarity] ?? 0);
      if (rarDiff !== 0) return rarDiff;
      return a.def.name.localeCompare(b.def.name);
    });

    return filtered;
  }, [allEntries, deckState.ownedCards, categoryFilter]);

  const totalSlotsCount =
    categoryFilter === 'All'
      ? Math.max(TOTAL_ALBUM_POCKETS, Math.ceil(visibleItems.length / SLOTS_PER_SPREAD) * SLOTS_PER_SPREAD)
      : Math.max(SLOTS_PER_SPREAD, Math.ceil(visibleItems.length / SLOTS_PER_SPREAD) * SLOTS_PER_SPREAD);

  const totalSpreads = Math.max(1, Math.ceil(totalSlotsCount / SLOTS_PER_SPREAD));
  const safeSpread = Math.min(page, totalSpreads - 1);
  const spreadStartIdx = safeSpread * SLOTS_PER_SPREAD;

  const spreadSlots = useMemo(() => {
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
    setPage(0);
    setSelectedCardId(null);
    setShowDetails(false);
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

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      if (e.code === 'KeyR') {
        e.preventDefault();
        e.stopPropagation();
        setShowDetails((v) => !v);
        return;
      }

      if ((e.code === 'KeyF' || e.code === 'Enter') && selectedItem) {
        e.preventDefault();
        e.stopPropagation();
        if (selectedItem.deckCard) {
          handleActivate(selectedItem.def.id);
        }
        return;
      }

      if (e.code === 'KeyE' && selectedItem && selectedItem.deckCard) {
        e.preventDefault();
        e.stopPropagation();
        const emptySlot = loadout.slots.findIndex((s) => s === null);
        const targetSlot = (emptySlot >= 0 ? emptySlot : 0) as ActiveCardSlotIndex;
        handleSlotToggle(targetSlot, selectedItem.def.id, false);
        return;
      }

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
          nextIdx = curIdx >= 3 ? curIdx - 3 : curIdx;
        } else if (e.code === 'ArrowDown') {
          nextIdx = curIdx + 3 < visibleItems.length ? curIdx + 3 : visibleItems.length - 1;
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
        handleSlotToggle(slotIdx, selectedItem.def.id, !selectedItem.deckCard);
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, visibleItems, selectedItem, safeSpread, loadout.slots, handleSlotToggle, handleActivate]);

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

  const renderSlot = (slotObj: { slotNumber: number; item: ResolvedCardSlotItem | null }) => {
    const cardItem = slotObj.item;
    if (!cardItem || !cardItem.deckCard) {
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
        >
          <HandDrawnEmptySlotSvg />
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
      >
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
      </div>
    );
  };

  return (
    <div
      className="grimoire-album-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        aria-label="Spell Grimoire"
        className="grimoire-horizontal-stage"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* ── FLOATING TOP BAR ABOVE THE BOOK ── */}
        <header className="grimoire-floating-header">
          <div className="grimoire-title-plaque">
            <span className="grimoire-title-star" aria-hidden="true">✦</span>
            <span className="gi-serif grimoire-title-text">Grimoire</span>
          </div>

          <div className="grimoire-category-pills">
            {(['All', 'Vanguard', 'Strider', 'Bastion', 'Trickster'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`grimoire-cat-pill ${categoryFilter === cat ? 'is-active' : ''}`}
                onClick={() => {
                  setCategoryFilter(cat);
                  setPage(0);
                }}
              >
                {cat}
              </button>
            ))}
          </div>
        </header>

        {/* ── WIDE HORIZONTAL OPEN LEATHER & PARCHMENT TOME ── */}
        <div className="grimoire-tome-frame">
          {/* Left Page-Turn Arrow */}
          <button
            type="button"
            className="grimoire-side-arrow is-left"
            disabled={safeSpread === 0}
            aria-label="Previous page"
            onClick={() => {
              setPageAnimDir('prev');
              setPageAnimNonce((n) => n + 1);
              setPage((p) => Math.max(0, p - 1));
            }}
          >
            ‹
          </button>

          <div className="grimoire-open-book">
            {/* Ornate Brass Corners */}
            <span className="grimoire-brass-corner tl" aria-hidden="true" />
            <span className="grimoire-brass-corner tr" aria-hidden="true" />
            <span className="grimoire-brass-corner bl" aria-hidden="true" />
            <span className="grimoire-brass-corner br" aria-hidden="true" />

            {/* Central Spine Brass Medallions */}
            <span className="grimoire-spine-medallion top" aria-hidden="true" />
            <span className="grimoire-spine-medallion bot" aria-hidden="true" />

            <div className="grimoire-parchment-spread">
              {pageAnimNonce > 0 && (
                <div
                  key={`flip-${pageAnimNonce}`}
                  className={`grimoire-flip-leaf ${
                    pageAnimDir === 'prev' ? 'is-prev' : 'is-next'
                  }`}
                  aria-hidden="true"
                />
              )}

              {/* LEFT PARCHMENT PAGE (3x2 = 6 slots) */}
              <div className="grimoire-parchment-page is-left-page">
                <div className="grimoire-page-slots-grid">
                  {leftPageSlots.map((slotObj) => renderSlot(slotObj))}
                </div>
              </div>

              {/* CENTRAL LEATHER SPINE GUTTER */}
              <div className="grimoire-book-spine-gutter" aria-hidden="true" />

              {/* RIGHT PARCHMENT PAGE (3x2 = 6 slots) */}
              <div className="grimoire-parchment-page is-right-page">
                <div className="grimoire-page-slots-grid">
                  {rightPageSlots.map((slotObj) => renderSlot(slotObj))}
                </div>
              </div>
            </div>
          </div>

          {/* Right Page-Turn Arrow */}
          <button
            type="button"
            className="grimoire-side-arrow is-right"
            disabled={safeSpread >= totalSpreads - 1}
            aria-label="Next page"
            onClick={() => {
              setPageAnimDir('next');
              setPageAnimNonce((n) => n + 1);
              setPage((p) => Math.min(totalSpreads - 1, p + 1));
            }}
          >
            ›
          </button>

          {/* Toggleable Card Details Drawer (R) */}
          {showDetails && selDef && (() => {
            const selRarityVis = getRarityVisuals(selDef.rarity);
            return (
              <aside className="grimoire-details-drawer" data-inspector-card={selDef.id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="gi-serif" style={{ fontSize: '14px', fontWeight: 700, color: '#f5efe2' }}>
                    {selDef.name}
                  </span>
                  <button
                    type="button"
                    className="grimoire-details-close"
                    onClick={() => setShowDetails(false)}
                    aria-label="Close details"
                  >
                    ×
                  </button>
                </div>

                <CardDetailBanner
                  cardId={selDef.id}
                  category={selDef.category}
                  rarity={selDef.rarity}
                  locked={selLocked}
                />

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span
                    style={{
                      padding: '1.5px 7px',
                      borderRadius: '4px',
                      background: selLocked ? 'rgba(100, 116, 139, 0.14)' : selRarityVis.badgeBg,
                      border: `1px solid ${selLocked ? 'rgba(100, 116, 139, 0.32)' : selRarityVis.border}`,
                      color: selLocked ? '#94a3b8' : selRarityVis.accent,
                      fontSize: '9.5px',
                      fontWeight: 700,
                      textTransform: 'uppercase',
                    }}
                  >
                    {selRarityVis.label}
                  </span>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#e7e5e4' }}>
                    {selLocked ? 'Locked' : `Lv.${selLevel} / ${selDef.maxLevel}`}
                  </span>
                </div>

                <p style={{ margin: 0, fontSize: '11px', color: '#c7c1b6', lineHeight: 1.4 }}>
                  {selDef.description}
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#d6d3d1' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <SwordIcon size={12} color="#eab338" /> Power
                    </span>
                    <strong>
                      {currentPower > 0 ? currentPower : 'Utility'}
                      {currentPower > 0 && nextPower > currentPower ? ` ▸ ${nextPower}` : ''}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <SparkIcon size={11} color="#eab338" /> Cooldown
                    </span>
                    <strong>{baseCd > 0 ? `${baseCd.toFixed(1)} s` : 'Instant'}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      {selMaster && selMaster.chargesPerCopy !== null ? (
                        <><ChargeIcon size={11} color="#38bdf8" /> Charges</>
                      ) : (
                        <><LockIcon size={11} color="#eab338" /> Copies</>
                      )}
                    </span>
                    <strong>
                      {selMaster && selMaster.chargesPerCopy !== null
                        ? `${selCharges ?? 0} / 5`
                        : masterCopiesNeeded !== null
                          ? `${selCopies} / ${masterCopiesNeeded}`
                          : `${selCopies}`}
                    </strong>
                  </div>
                </div>

                <div className="full-grimoire-quickslots">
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
                          ? 'Deactivate [F]'
                          : 'Use Spell [F]'}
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
                    }}
                  >
                    +1 Copy (Dev)
                  </button>
                )}
              </aside>
            );
          })()}
        </div>

        {/* ── FLOATING BOTTOM BAR BELOW THE BOOK ── */}
        <footer className="grimoire-floating-footer">
          <div className="grimoire-page-indicator">
            <span>Page {safeSpread + 1} / {totalSpreads}</span>
            <div className="grimoire-page-dots">
              {Array.from({ length: totalSpreads }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`Go to spread ${idx + 1}`}
                  className={`grimoire-page-dot ${idx === safeSpread ? 'is-active' : ''}`}
                  onClick={() => {
                    if (idx === safeSpread) return;
                    setPageAnimDir(idx > safeSpread ? 'next' : 'prev');
                    setPageAnimNonce((n) => n + 1);
                    setPage(idx);
                  }}
                />
              ))}
            </div>
          </div>

          <div className="grimoire-bottom-controls">
            <button type="button" className="grimoire-hint-btn" onClick={() => {
              if (!selDef || selLocked) return;
              const targetSlot = (selEquippedSlot >= 0 ? selEquippedSlot : 0) as ActiveCardSlotIndex;
              handleSlotToggle(targetSlot, selDef.id, false);
            }}>
              <span className="grimoire-keycap">E</span> Equip
            </button>
            <button type="button" className="grimoire-hint-btn" onClick={() => setShowDetails((v) => !v)}>
              <span className="grimoire-keycap">R</span> Details
            </button>
            <button type="button" className="grimoire-hint-btn" onClick={() => selDef && canCastSelected && handleActivate(selDef.id)}>
              <span className="grimoire-keycap">F</span> Use
            </button>
            <button type="button" className="grimoire-hint-btn" onClick={onClose}>
              <span className="grimoire-keycap">Esc</span> Close
            </button>
            {onDismissBook && (
              <button type="button" className="grimoire-hint-btn" onClick={onDismissBook}>
                <span className="grimoire-keycap">G</span> Dismiss
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
}
