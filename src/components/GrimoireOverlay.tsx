/**
 * GrimoireOverlay.tsx
 * Full-screen DOM overlay presenting the Grimoire as a premium two-page fantasy book.
 * Handles: card browsing, page navigation, card inspection, quick-cast input, and activation.
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { canActivateCard, getCardUpgradeCost } from '../domain/cards/rules';
import {
  MASTER_CARD_CATALOG,
  getMasterCard,
  getCopiesRequiredForNextLevel,
  getCardPowerAtLevel,
  getCardCooldownAtLevel,
  MAX_CARD_LEVEL,
  getCategoryAccentColor,
} from '../core/cards';
import type { CardCategory } from '../core/cards';
import type { OwnedCardState, PlayerDeckState } from '../core/playerDeckStore';
import { fuseCard, grantCardCopy } from '../core/playerDeckStore';
import {
  indexToShortcut,
  isExactMatch,
  isValidPrefix,
  shortcutToIndex,
} from '../utils/shortcutLabels';
import { getSpreadLayout, getTotalSpreads } from '../utils/pageLayout';
import { ArcaneCardView } from './ArcaneCardView';
import './GrimoireOverlay.css';

// ─── Artwork Canvas Renderer ─────────────────────────────────────────────────

function drawCardArt(canvas: HTMLCanvasElement, card: CardDefinition<AnyCardId>, isActive: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  // Background
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#060310');
  bg.addColorStop(0.5, '#0d0820');
  bg.addColorStop(1, '#030108');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const cx = W / 2;
  const cy = H / 2;

  // Halo
  const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, W * 0.45);
  halo.addColorStop(0, card.accentColor + '44');
  halo.addColorStop(0.5, card.glowColor + '1a');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, W * 0.45, 0, Math.PI * 2);
  ctx.fill();

  // Outer ring
  ctx.strokeStyle = card.glowColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, W * 0.33, 0, Math.PI * 2);
  ctx.stroke();

  // Icon based on card id
  ctx.save();
  ctx.translate(cx, cy);

  if (card.id === 'flight' || card.id === 'gale_flight') {
    // Twin wings
    ctx.fillStyle = card.glowColor;
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.scale(dir * (W / 320), W / 320);
      ctx.beginPath();
      ctx.moveTo(6, 12);
      ctx.quadraticCurveTo(32, -22, 46, -12);
      ctx.quadraticCurveTo(30, 2, 38, 12);
      ctx.quadraticCurveTo(20, 14, 10, 20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    // Central arrow
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, (W / 320) * 22);
    ctx.lineTo(0, -(W / 320) * 24);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-(W / 320) * 8, -(W / 320) * 14);
    ctx.lineTo(0, -(W / 320) * 24);
    ctx.lineTo((W / 320) * 8, -(W / 320) * 14);
    ctx.stroke();
  } else if (card.id === 'weapon') {
    // Energy sword
    const s = W / 320;
    ctx.save();
    ctx.rotate(-Math.PI / 5);
    // Blade glow
    const bladeGlow = ctx.createLinearGradient(0, -s * 46, 0, s * 18);
    bladeGlow.addColorStop(0, '#ffffff');
    bladeGlow.addColorStop(0.3, '#a5f3fc');
    bladeGlow.addColorStop(1, card.accentColor + '88');
    ctx.fillStyle = bladeGlow;
    ctx.beginPath();
    ctx.moveTo(0, -s * 46);
    ctx.lineTo(s * 7, -s * 30);
    ctx.lineTo(s * 5, s * 16);
    ctx.lineTo(-s * 5, s * 16);
    ctx.lineTo(-s * 7, -s * 30);
    ctx.closePath();
    ctx.fill();
    // Crossguard
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-s * 18, s * 14, s * 36, s * 6);
    // Hilt
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-s * 4, s * 20, s * 8, s * 16);
    ctx.restore();
  } else if (card.id === 'invisibility' || card.id === 'phantom_cloak') {
    // Spectral eye
    const s = W / 320;
    ctx.strokeStyle = card.glowColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-s * 38, 0);
    ctx.quadraticCurveTo(0, -s * 28, s * 38, 0);
    ctx.quadraticCurveTo(0, s * 28, -s * 38, 0);
    ctx.stroke();
    // Iris
    const iris = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 12);
    iris.addColorStop(0, '#ffffff');
    iris.addColorStop(0.4, card.accentColor);
    iris.addColorStop(1, card.glowColor + '88');
    ctx.fillStyle = iris;
    ctx.beginPath();
    ctx.arc(0, 0, s * 12, 0, Math.PI * 2);
    ctx.fill();
    // Pupil
    ctx.fillStyle = '#0a0618';
    ctx.beginPath();
    ctx.arc(0, 0, s * 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Generic rune symbol
    const s = W / 320;
    ctx.strokeStyle = card.glowColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, s * 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = card.accentColor;
    ctx.font = `bold ${s * 28}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✦', 0, 0);
  }

  ctx.restore();

  // Active glow overlay
  if (isActive) {
    ctx.fillStyle = 'rgba(74, 222, 128, 0.12)';
    ctx.fillRect(0, 0, W, H);
  }
}

// ─── Mini Card Art Component ──────────────────────────────────────────────────

function CardArtCanvas({
  card,
  isActive,
  size = 200,
}: {
  card: CardDefinition<AnyCardId>;
  isActive: boolean;
  size?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = size;
    canvas.height = size;
    drawCardArt(canvas, card, isActive);
  }, [card, isActive, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: '100%', display: 'block' }}
    />
  );
}

// ─── Rarity Helpers ───────────────────────────────────────────────────────────

function rarityClass(rarity: string): string {
  return `rarity-${rarity.toLowerCase()}`;
}

function rarityLabel(rarity: string): string {
  const stars: Record<string, string> = {
    Common: '◆',
    Rare: '◆◆',
    Epic: '◆◆◆',
    Mythic: '✦✦✦✦',
    Legendary: '★★★★★',
  };
  return `${stars[rarity] ?? '◆'} ${rarity}`;
}

// ─── Single Card in Grid ──────────────────────────────────────────────────────

interface GrimoireCardItemProps {
  card: CardDefinition<AnyCardId>;
  entry: OwnedCardEntry;
  deckCardState?: OwnedCardState;
  isLocked?: boolean;
  equippedSlot: number; // -1 if not equipped
  cooldownSec: number;
  cardIndex: number; // 0-based
  totalCards: number;
  isActive: boolean;
  isSelected: boolean;
  isShortcutMatch: boolean;
  onSelect: (id: AnyCardId) => void;
}

const GrimoireCardItem = React.memo(function GrimoireCardItem({
  card,
  entry,
  deckCardState,
  isLocked = false,
  equippedSlot,
  cooldownSec,
  cardIndex,
  isActive,
  isSelected,
  isShortcutMatch,
  onSelect,
}: GrimoireCardItemProps) {
  const shortcut = indexToShortcut(cardIndex + 1);
  const masterDef = getMasterCard(card.id);
  const level = deckCardState?.level ?? entry.level;
  const copies = deckCardState?.copies ?? entry.duplicates;
  const charges = deckCardState?.charges ?? null;
  const isSoulbound = deckCardState?.isSoulbound ?? false;
  const isChargeBased = masterDef?.chargesPerCopy !== null && masterDef?.chargesPerCopy !== undefined;

  return (
    <div className="grimoire-card-slot">
      <div style={{ width: '100%', height: '100%', maxWidth: '128px' }}>
        <ArcaneCardView
          cardId={card.id}
          name={card.name}
          rarity={card.rarity}
          category={card.category}
          accentColor={card.accentColor}
          glowColor={card.glowColor}
          level={level}
          copies={copies}
          charges={charges}
          isChargeBased={isChargeBased}
          isSoulbound={isSoulbound}
          equippedSlot={equippedSlot}
          cooldownSec={cooldownSec}
          isActive={isActive}
          isSelected={isSelected || isShortcutMatch}
          isLocked={isLocked}
          shortcut={shortcut}
          compact
          onClick={() => onSelect(card.id)}
        />
      </div>
    </div>
  );
});

// ─── Empty Slot ───────────────────────────────────────────────────────────────

function EmptySlot() {
  return <div className="grimoire-card-slot empty" />;
}

// ─── Inspection Panel ─────────────────────────────────────────────────────────

interface InspectionPanelProps {
  card: CardDefinition<AnyCardId>;
  entry: OwnedCardEntry;
  loadout: ActiveCardLoadout;
  cooldownSec: number;
  cardIndex: number;
  isActive: boolean;
  onActivate: (id: AnyCardId) => void;
  onEquip: (id: AnyCardId, slot: ActiveCardSlotIndex) => void;
  onUnequipSlot: (slot: ActiveCardSlotIndex) => void;
  onUpgrade: (id: AnyCardId) => void;
  /** Milestone-A extras — optional so existing callers don't break */
  deckCardState?: OwnedCardState;
  onFuse?: (id: string) => void;
  onDebugGrantCopy?: (id: string) => void;
}

function InspectionPanel({
  card,
  entry,
  loadout,
  cooldownSec,
  cardIndex,
  isActive,
  onActivate,
  onEquip,
  onUnequipSlot,
  onUpgrade,
  deckCardState,
  onFuse,
  onDebugGrantCopy,
}: InspectionPanelProps) {
  const shortcut = indexToShortcut(cardIndex + 1);
  const equippedSlot = loadout.slots.indexOf(card.id);
  const maxLevel = card.maxLevel ?? DEFAULT_MAX_CARD_LEVEL;
  const isMaxLevel = entry.level >= maxLevel;
  const upgradeCost = getCardUpgradeCost(entry.level);
  const canUpgrade = !isMaxLevel && entry.duplicates >= upgradeCost;
  const activationCheck = canActivateCard(card.id, loadout, { [card.id]: cooldownSec });

  // Milestone-A: master card extras
  const masterDef = getMasterCard(card.id);
  const isChargeBased = masterDef?.chargesPerCopy !== null && masterDef?.chargesPerCopy !== undefined;
  const charges = deckCardState?.charges ?? null;
  const copies = deckCardState?.copies ?? entry.duplicates;
  const isSoulbound = deckCardState?.isSoulbound ?? false;
  const deckLevel = deckCardState?.level ?? entry.level;

  const masterCopiesRequired = masterDef
    ? getCopiesRequiredForNextLevel(masterDef, deckLevel)
    : upgradeCost;
  const canFuse =
    onFuse &&
    masterDef &&
    deckLevel < MAX_CARD_LEVEL &&
    masterCopiesRequired !== null &&
    copies >= masterCopiesRequired;

  const powerAtLevel = masterDef ? getCardPowerAtLevel(masterDef, deckLevel) : null;
  const cooldownAtLevel = masterDef ? getCardCooldownAtLevel(masterDef, deckLevel) : null;

  const isLocked = Boolean(onDebugGrantCopy && masterDef && !deckCardState);
  const outOfCharges = Boolean(
    !isLocked && isChargeBased && charges !== null && charges <= 0
  );
  const canCastNow = !isLocked && !outOfCharges && activationCheck.allowed;

  return (
    <div
      className={`grimoire-inspection-panel ${rarityClass(card.rarity)}`}
      style={{ '--card-accent': getComputedRarityAccent(card.rarity) } as React.CSSProperties}
    >
      {/* Large card preview */}
      <div
        className={`grimoire-inspection-card-preview ${rarityClass(card.rarity)}`}
        style={{ '--card-accent': getComputedRarityAccent(card.rarity) } as React.CSSProperties}
      >
        <CardArtCanvas card={card as CardDefinition} isActive={isActive} size={320} />
      </div>

      {/* Details */}
      <div className="grimoire-inspection-details">
        {/* Name + soul-bound badge */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div className="grimoire-inspection-name">{card.name}</div>
          {isSoulbound && (
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              color: '#fbbf24',
              background: 'rgba(251,191,36,0.15)',
              border: '1px solid rgba(251,191,36,0.4)',
              padding: '2px 7px',
              borderRadius: '99px',
              letterSpacing: '0.07em',
            }}>
              🔒 SOUL-BOUND
            </span>
          )}
          {/* Charge badge for charge-based cards */}
          {isChargeBased && charges !== null && (
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              color: charges > 0 ? '#38bdf8' : '#ef4444',
              background: charges > 0 ? 'rgba(56,189,248,0.12)' : 'rgba(239,68,68,0.12)',
              border: `1px solid ${charges > 0 ? 'rgba(56,189,248,0.35)' : 'rgba(239,68,68,0.35)'}`,
              padding: '2px 7px',
              borderRadius: '99px',
            }}>
              ⚡ {charges} Charges
            </span>
          )}
          {!isChargeBased && masterDef && (
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              color: '#6ee7b7',
              background: 'rgba(16,185,129,0.1)',
              border: '1px solid rgba(16,185,129,0.3)',
              padding: '2px 7px',
              borderRadius: '99px',
            }}>
              ∞ Cooldown
            </span>
          )}
        </div>

        <div className="grimoire-inspection-row">
          <span className="grimoire-inspection-label">Category</span>
          <span className="grimoire-inspection-value">{card.category}</span>
        </div>
        <div className="grimoire-inspection-row">
          <span className="grimoire-inspection-label">Rarity</span>
          <span className="grimoire-inspection-value">{rarityLabel(card.rarity)}</span>
        </div>
        <div className="grimoire-inspection-row">
          <span className="grimoire-inspection-label">Level</span>
          <span className="grimoire-inspection-value">
            Lv.{deckLevel} / {MAX_CARD_LEVEL}
            {powerAtLevel !== null && powerAtLevel > 0 ? ` · Power ${powerAtLevel}` : ''}
            {cooldownAtLevel !== null && cooldownAtLevel > 0 ? ` · CD ${cooldownAtLevel.toFixed(1)}s` : ''}
          </span>
        </div>
        <div className="grimoire-inspection-row">
          <span className="grimoire-inspection-label">Copies</span>
          <span className="grimoire-inspection-value">
            {copies}{' '}
            {deckLevel >= MAX_CARD_LEVEL
              ? '(MAX LEVEL)'
              : masterCopiesRequired !== null
                ? `/ ${masterCopiesRequired} to fuse`
                : `(Next: ${upgradeCost})`}
          </span>
        </div>
        <div className="grimoire-inspection-row">
          <span className="grimoire-inspection-label">Quick-Cast</span>
          <span className="grimoire-inspection-value"
            style={{ fontFamily: 'Cinzel, monospace', letterSpacing: '0.1em' }}>
            G → {shortcut}
          </span>
        </div>
        <div className="grimoire-inspection-row">
          <span className="grimoire-inspection-label">Status</span>
          <span
            className="grimoire-inspection-value"
            style={{ color: isActive ? '#4ade80' : equippedSlot >= 0 ? '#7dd3fc' : '#94a3b8' }}
          >
            {isActive ? '● Active' : equippedSlot >= 0 ? `Slot ${equippedSlot + 1}` : '○ Unequipped'}
          </span>
        </div>

        <div className="grimoire-inspection-desc">{card.description}</div>

        {/* 4 Active Slot Equip Controls */}
        <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
          {([0, 1, 2, 3] as ActiveCardSlotIndex[]).map((slotIdx) => {
            const isThisSlot = equippedSlot === slotIdx;
            return (
              <button
                key={slotIdx}
                type="button"
                disabled={isLocked}
                onClick={() => (isThisSlot ? onUnequipSlot(slotIdx) : onEquip(card.id, slotIdx))}
                style={{
                  flex: 1,
                  padding: '5px 4px',
                  borderRadius: '6px',
                  border: `1px solid ${isThisSlot ? '#38bdf8' : 'rgba(212,176,96,0.35)'}`,
                  background: isThisSlot ? 'rgba(14, 116, 144, 0.7)' : 'rgba(15, 23, 42, 0.75)',
                  color: isLocked ? '#64748b' : '#f8fafc',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: isLocked ? 'not-allowed' : 'pointer',
                  opacity: isLocked ? 0.55 : 1,
                }}
              >
                {isThisSlot ? `Unequip ${slotIdx + 1}` : `Slot ${slotIdx + 1}`}
              </button>
            );
          })}
        </div>

        {/* ── Fuse / Upgrade Button (Milestone-A) ─────────────────────── */}
        {masterDef ? (
          <button
            type="button"
            disabled={!canFuse}
            onClick={() => canFuse && onFuse!(card.id)}
            style={{
              marginTop: '6px',
              width: '100%',
              padding: '7px 10px',
              borderRadius: '8px',
              border: `1px solid ${canFuse ? '#fbbf24' : 'rgba(148,163,184,0.25)'}`,
              background: canFuse
                ? 'linear-gradient(135deg, #92400e, #d97706)'
                : 'rgba(30, 41, 59, 0.6)',
              color: canFuse ? '#ffffff' : '#94a3b8',
              fontSize: '12px',
              fontWeight: 700,
              cursor: canFuse ? 'pointer' : 'not-allowed',
            }}
          >
            {isLocked
              ? '🔒 UNLOCK CARD FIRST'
              : deckLevel >= MAX_CARD_LEVEL
                ? '★ MAX LEVEL REACHED'
                : canFuse
                  ? `⚗ FUSE → LV.${deckLevel + 1} (${masterCopiesRequired} copies)`
                  : `FUSE NEEDS ${masterCopiesRequired ?? '?'} COPIES`}
          </button>
        ) : (
          /* Legacy domain-card fallback upgrade button */
          <button
            type="button"
            disabled={!canUpgrade}
            onClick={() => onUpgrade(card.id)}
            style={{
              marginTop: '6px',
              width: '100%',
              padding: '7px 10px',
              borderRadius: '8px',
              border: `1px solid ${canUpgrade ? '#fbbf24' : 'rgba(148,163,184,0.25)'}`,
              background: canUpgrade
                ? 'linear-gradient(135deg, #b45309, #d97706)'
                : 'rgba(30, 41, 59, 0.6)',
              color: canUpgrade ? '#ffffff' : '#94a3b8',
              fontSize: '12px',
              fontWeight: 700,
              cursor: canUpgrade ? 'pointer' : 'not-allowed',
            }}
          >
            {isMaxLevel
              ? '★ MAX LEVEL REACHED'
              : canUpgrade
                ? `▲ UPGRADE TO LV.${entry.level + 1} (${upgradeCost} DUP)`
                : `UPGRADE NEEDS ${upgradeCost} DUP`}
          </button>
        )}

        {/* ── Debug: Grant +1 Copy ─────────────────────────────────────── */}
        {onDebugGrantCopy && (
          <button
            type="button"
            onClick={() => onDebugGrantCopy(card.id)}
            title="DEV: Grant +1 duplicate copy (and +5 charges for charge-based cards)"
            style={{
              marginTop: '4px',
              width: '100%',
              padding: '5px 10px',
              borderRadius: '8px',
              border: '1px dashed rgba(74,222,128,0.4)',
              background: 'rgba(16, 185, 129, 0.08)',
              color: '#4ade80',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
              letterSpacing: '0.04em',
            }}
          >
            {isLocked ? '🧪 Test Grant +1 Copy (Unlock)' : '🧪 Test Grant +1 Copy'}
          </button>
        )}

        <button
          type="button"
          disabled={!canCastNow}
          className={`grimoire-cast-btn ${isActive ? 'active-state' : ''} ${rarityClass(card.rarity)}`}
          style={{
            opacity: canCastNow ? 1 : 0.5,
            cursor: canCastNow ? 'pointer' : 'not-allowed',
          }}
          onClick={() => canCastNow && onActivate(card.id)}
        >
          {isLocked
            ? 'CARD LOCKED'
            : outOfCharges
              ? 'NO CHARGES (0 ⚡)'
              : activationCheck.reason === 'not_equipped'
                ? 'EQUIP TO SLOT FIRST'
                : activationCheck.reason === 'on_cooldown'
                  ? `COOLDOWN (${Math.ceil(cooldownSec)}s)`
                  : isActive
                    ? '✦ DEACTIVATE'
                    : '✦ CAST SPELL'}
        </button>
      </div>
    </div>
  );
}

function getComputedRarityAccent(rarity: string): string {
  const map: Record<string, string> = {
    Common: '#94a3b8',
    Rare: '#38bdf8',
    Epic: '#c084fc',
    Mythic: '#f5c842',
    Legendary: '#fb923c',
  };
  return map[rarity] ?? '#c09a30';
}

// ─── Quick-Cast Display ────────────────────────────────────────────────────────

interface QuickCastDisplayProps {
  inputBuffer: string;
  isValidPfx: boolean;
  isMatch: boolean;
  isInvalid: boolean;
  totalCards: number;
}

function QuickCastDisplay({
  inputBuffer,
  isValidPfx,
  isMatch,
  isInvalid,
}: QuickCastDisplayProps) {
  const inputClass = [
    'grimoire-quickcast-input',
    isInvalid ? 'invalid' : '',
    isMatch ? 'match' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="grimoire-quickcast">
      <div className="grimoire-quickcast-label">Quick-Cast</div>
      <div className={inputClass}>
        {inputBuffer || <span style={{ opacity: 0.3 }}>_</span>}
        <span className="grimoire-quickcast-cursor" />
      </div>
      <div className="grimoire-quickcast-hint">
        {isInvalid
          ? 'Unknown shortcut — try again'
          : isMatch
          ? 'Press Enter or wait to cast'
          : isValidPfx && inputBuffer
          ? `Continue typing…`
          : 'Type shortcut (A–F, H–Z, AA… · G closes)'}
      </div>
    </div>
  );
}

// ─── Main GrimoireOverlay ─────────────────────────────────────────────────────

interface GrimoireOverlayProps {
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
  /**
   * Optional: new Milestone-A deck state. When provided, the binder shows
   * charge counts, soul-bound badges, copy counts, Fuse button, and Debug Grant.
   */
  deckState?: PlayerDeckState;
  onDeckStateChange?: (next: PlayerDeckState) => void;
  onSwitchToDial?: () => void;
}

/** Delay (ms) before a single-char shortcut that is ALSO a prefix resolves */
const AMBIGUOUS_RESOLVE_MS = 380;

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
      effectType: master.id === 'gale_flight' ? 'toggle' : master.id === 'phantom_cloak' ? 'duration' : 'instant',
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
    description: 'Rare boss-exclusive card obtained from a World Raid.',
    accentColor: '#c084fc',
    glowColor: '#fde047',
    maxLevel: DEFAULT_MAX_CARD_LEVEL,
    cooldownSeconds: 0,
    effectType: 'passive',
  };
}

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

  const allBinderEntries = useMemo(() => {
    if (!deckState) {
      return Object.values(inventory.cards);
    }
    const map = new Map<string, OwnedCardEntry>();
    // 1. Owned deck cards first (includes Energy Sword 'weapon' + unlocked starters)
    for (const owned of Object.values(deckState.ownedCards)) {
      map.set(owned.cardId, {
        cardId: owned.cardId,
        level: owned.level,
        duplicates: owned.copies,
      });
    }
    // 2. Include any legacy/raid cards from inventory not already in deckState
    for (const invEntry of Object.values(inventory.cards)) {
      if (!map.has(invEntry.cardId) && invEntry.cardId !== 'flight' && invEntry.cardId !== 'invisibility') {
        map.set(invEntry.cardId, invEntry);
      }
    }
    // 3. Include all 20 MASTER_CARD_CATALOG cards so all 4 category filters are populated & unlockable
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

  // Category filter: when a category is selected, show only cards that match.
  const ownedEntries = useMemo(() => {
    if (categoryFilter === 'All') return allBinderEntries;
    return allBinderEntries.filter((e) => {
      const masterDef = getMasterCard(e.cardId);
      return masterDef?.category === categoryFilter;
    });
  }, [allBinderEntries, categoryFilter]);

  const cards = useMemo(
    () => ownedEntries.map((e) => resolveCardDefinition(e.cardId)),
    [ownedEntries]
  );
  const totalCards = cards.length;

  const [currentSpread, setCurrentSpread] = useState(0);
  const [selectedCardId, setSelectedCardId] = useState<AnyCardId | null>(null);
  const [pageTurning, setPageTurning] = useState(false);
  const [confirmCard, setConfirmCard] = useState<string | null>(null);

  // Quick-cast state
  const [inputBuffer, setInputBuffer] = useState('');
  const [isInvalid, setIsInvalid] = useState(false);
  const resolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const justOpenedRef = useRef(false);

  const totalSpreads = getTotalSpreads(totalCards);
  const spread = getSpreadLayout(currentSpread, totalCards);

  // Active map — includes new master-card aliases alongside legacy domain IDs
  const activeMap: Record<string, boolean> = {
    flight: isFlying,
    gale_flight: isFlying,
    weapon: hasWeapon,
    invisibility: isInvisible,
    phantom_cloak: isInvisible,
  };

  // Reset state on open/close
  useEffect(() => {
    if (isOpen) {
      setCurrentSpread(0);
      setSelectedCardId(null);
      setInputBuffer('');
      setIsInvalid(false);
      setConfirmCard(null);
      setCategoryFilter('All');
      justOpenedRef.current = true;
      // Prevent G keydown from landing in quick-cast
      const t = setTimeout(() => { justOpenedRef.current = false; }, 160);
      return () => clearTimeout(t);
    }
  }, [isOpen]);

  // Cleanup resolve timer on unmount
  useEffect(() => {
    return () => { if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current); };
  }, []);

  // ─── Shortcut helpers ──────────────────────────────────────────────────────

  const matchedCardIndex = useMemo(() => {
    if (!inputBuffer) return -1;
    const idx = shortcutToIndex(inputBuffer);
    if (idx >= 1 && idx <= totalCards) return idx - 1; // 0-based
    return -1;
  }, [inputBuffer, totalCards]);

  const isValidPfx = useMemo(() => {
    if (!inputBuffer) return false;
    return isValidPrefix(inputBuffer, totalCards);
  }, [inputBuffer, totalCards]);

  const isMatch = matchedCardIndex >= 0;

  // Navigate to the spread that contains a matched card
  const navigateToCard = useCallback((zeroBasedIdx: number) => {
    const targetSpread = Math.floor(zeroBasedIdx / 10);
    if (targetSpread !== currentSpread) {
      setPageTurning(true);
      setTimeout(() => {
        setCurrentSpread(targetSpread);
        setPageTurning(false);
      }, 400);
    }
  }, [currentSpread]);

  // Activate a card by its collection index (0-based)
  const activateByIndex = useCallback((zeroBasedIdx: number) => {
    if (zeroBasedIdx < 0 || zeroBasedIdx >= totalCards) return;
    const card = cards[zeroBasedIdx];
    if (!card) return;
    setConfirmCard(card.name);
    setSelectedCardId(card.id);
    setTimeout(() => {
      onActivateCard(card.id);
      onClose();
    }, 500);
  }, [cards, totalCards, onActivateCard, onClose]);

  // ─── Keyboard input handler ────────────────────────────────────────────────

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      // Skip G-key on immediate open
      if (justOpenedRef.current && e.code === 'KeyG') return;

      if (e.code === 'Escape') {
        if (inputBuffer) {
          setInputBuffer('');
          setIsInvalid(false);
          if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
        } else {
          onClose();
        }
        return;
      }

      if (e.code === 'Backspace') {
        setInputBuffer((prev) => prev.slice(0, -1));
        setIsInvalid(false);
        if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
        return;
      }

      // Enter = confirm match
      if (e.code === 'Enter') {
        if (isMatch) {
          if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
          activateByIndex(matchedCardIndex);
          setInputBuffer('');
        }
        return;
      }

      // Page navigation with arrow keys
      if (e.code === 'ArrowLeft' && !inputBuffer) {
        navigatePage(-1);
        return;
      }
      if (e.code === 'ArrowRight' && !inputBuffer) {
        navigatePage(1);
        return;
      }

      // G is reserved exclusively for opening/closing the Grimoire (handled by App)
      if (e.code === 'KeyG' || e.key.toUpperCase() === 'G') return;

      // Letter keys → build shortcut buffer
      const letter = e.key.toUpperCase();
      if (!/^[A-Z]$/.test(letter)) return;

      const nextBuffer = inputBuffer + letter;
      const nextIsExact = isExactMatch(nextBuffer, totalCards);
      const nextIsPrefix = isValidPrefix(nextBuffer, totalCards);

      if (!nextIsPrefix && !nextIsExact) {
        // Invalid
        setInputBuffer(nextBuffer);
        setIsInvalid(true);
        setTimeout(() => {
          setInputBuffer('');
          setIsInvalid(false);
        }, 500);
        return;
      }

      setInputBuffer(nextBuffer);
      setIsInvalid(false);

      // Scroll to card if it's a prefix match
      const idx = shortcutToIndex(nextBuffer);
      if (idx >= 1 && idx <= totalCards) {
        navigateToCard(idx - 1);
      }

      // Clear any existing timer
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);

      if (nextIsExact) {
        // Check if nextBuffer is ALSO a prefix for something longer
        const isAlsoPrefix = isValidPrefix(nextBuffer + 'A', totalCards) ||
          isValidPrefix(nextBuffer + 'B', totalCards);

        if (isAlsoPrefix) {
          // Ambiguous — wait for more input or timeout
          resolveTimerRef.current = setTimeout(() => {
            const finalIdx = shortcutToIndex(nextBuffer);
            if (finalIdx >= 1 && finalIdx <= totalCards) {
              activateByIndex(finalIdx - 1);
              setInputBuffer('');
            }
          }, AMBIGUOUS_RESOLVE_MS);
        } else {
          // Unambiguous exact match — activate immediately
          activateByIndex(idx - 1);
          setInputBuffer('');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, inputBuffer, isMatch, matchedCardIndex, activateByIndex, navigateToCard, totalCards]);

  // ─── Page Navigation ──────────────────────────────────────────────────────

  const navigatePage = useCallback((dir: -1 | 1) => {
    const next = currentSpread + dir;
    if (next < 0 || next >= totalSpreads) return;
    setPageTurning(true);
    setTimeout(() => {
      setCurrentSpread(next);
      setPageTurning(false);
    }, 400);
  }, [currentSpread, totalSpreads]);

  // Card click handler
  // Activate from card click or inspection panel and close Grimoire
  const handleActivate = useCallback((id: AnyCardId) => {
    if (!canActivateCard(id, loadout, cooldowns).allowed) return;
    const idx = cards.findIndex((c) => c.id === id);
    setConfirmCard(cards[idx]?.name ?? '');
    setSelectedCardId(id);
    onActivateCard(id);
    setTimeout(() => {
      onClose();
    }, 180);
  }, [cards, loadout, cooldowns, onActivateCard, onClose]);

  const handleCardSelect = useCallback((id: AnyCardId) => {
    const isMobileViewport =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth <= 960);

    // On mobile, tapping an equipped, ready card immediately activates it and closes the Grimoire
    if (isMobileViewport && canActivateCard(id, loadout, cooldowns).allowed) {
      handleActivate(id);
      return;
    }

    setSelectedCardId((prev) => (prev === id ? null : id));
  }, [loadout, cooldowns, handleActivate]);

  // Auto-select the first visible card when opening or switching category filter
  useEffect(() => {
    if (!isOpen || cards.length === 0) return;
    if (!selectedCardId || !cards.some((c) => c.id === selectedCardId)) {
      setSelectedCardId(cards[0].id);
    }
  }, [isOpen, cards, selectedCardId]);

  if (!isOpen) return null;

  const selectedCard = selectedCardId ? cards.find((c) => c.id === selectedCardId) ?? null : null;
  const selectedEntry = selectedCard
    ? ownedEntries.find((e) => e.cardId === selectedCard.id) ?? inventory.cards[selectedCard.id] ?? null
    : null;
  const selectedCardIndex = selectedCard ? cards.indexOf(selectedCard) : -1;

  // Build page columns
  function renderCardSlots(indices: number[]) {
    return indices.map((ci, slotIdx) => {
      if (ci === -1) return <EmptySlot key={`empty-${slotIdx}`} />;
      const card = cards[ci];
      const entry = card
        ? ownedEntries.find((e) => e.cardId === card.id) ?? inventory.cards[card.id]
        : undefined;
      if (!card || !entry) return <EmptySlot key={`missing-${slotIdx}`} />;
      const isMatch = matchedCardIndex === ci;
      const deckCard = deckState?.ownedCards[card.id];
      const isLocked = Boolean(deckState && !deckCard);
      return (
        <GrimoireCardItem
          key={card.id}
          card={card}
          entry={entry}
          deckCardState={deckCard}
          isLocked={isLocked}
          equippedSlot={loadout.slots.indexOf(card.id)}
          cooldownSec={cooldowns[card.id] ?? 0}
          cardIndex={ci}
          totalCards={totalCards}
          isActive={activeMap[card.id] ?? false}
          isSelected={selectedCardId === card.id}
          isShortcutMatch={isMatch}
          onSelect={handleCardSelect}
        />
      );
    });
  }

  return (
    <div
      className="grimoire-overlay"
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Confirmation flash */}
      {confirmCard && (
        <div className="grimoire-confirm-flash" key={confirmCard}>
          <div className="grimoire-confirm-text">✦ {confirmCard.toUpperCase()} ✦</div>
        </div>
      )}

      <div className="grimoire-book-container">
        {/* Top Action Controls: Segmented Mode Tabs (Combat Dial | Full Grimoire) + Close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
          {onSwitchToDial && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px',
                borderRadius: '999px',
                background: 'rgba(9, 13, 24, 0.88)',
                border: '1px solid rgba(212, 175, 55, 0.38)',
              }}
            >
              <button
                type="button"
                className="grimoire-close-btn"
                style={{
                  background: 'transparent',
                  borderColor: 'transparent',
                  color: '#cbd5e1',
                  padding: '5px 11px',
                }}
                onClick={onSwitchToDial}
              >
                ✦ Combat Dial{' '}
                <span
                  style={{
                    marginLeft: '4px',
                    padding: '1px 5px',
                    borderRadius: '4px',
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.16)',
                    fontSize: '9px',
                    color: '#7dd3fc',
                  }}
                >
                  Tab
                </span>
              </button>
              <button
                type="button"
                className="grimoire-close-btn"
                style={{
                  background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.38), rgba(120, 53, 15, 0.55))',
                  borderColor: 'rgba(251, 191, 36, 0.65)',
                  color: '#fde68a',
                  padding: '5px 11px',
                  cursor: 'default',
                }}
              >
                📖 Full Grimoire
              </button>
            </div>
          )}
          <button
            type="button"
            className="grimoire-close-btn"
            onClick={onClose}
          >
            ✕ Close Grimoire [G / Esc]
          </button>
        </div>

        {/* ── Category Filter Bar ─────────────────────────────────────── */}
        <div style={{
          display: 'flex',
          gap: '6px',
          flexWrap: 'wrap',
          justifyContent: 'center',
          margin: '6px 0 4px',
        }}>
          {(['All', 'Vanguard', 'Strider', 'Bastion', 'Trickster'] as const).map((cat) => {
            const isActive = categoryFilter === cat;
            const accent = cat === 'All' ? '#94a3b8' : getCategoryAccentColor(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => { setCategoryFilter(cat); setCurrentSpread(0); setSelectedCardId(null); }}
                style={{
                  padding: '4px 14px',
                  borderRadius: '20px',
                  border: `1.5px solid ${isActive ? accent : 'rgba(148,163,184,0.25)'}`,
                  background: isActive ? `${accent}22` : 'rgba(10,12,22,0.75)',
                  color: isActive ? accent : '#94a3b8',
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.07em',
                  cursor: 'pointer',
                  textTransform: 'uppercase',
                  transition: 'all 0.15s ease',
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Active 4-Slot Loadout Bar (clearly separated from owned card inventory) */}
        <div className="grimoire-active-loadout-bar">
          <div className="grimoire-active-loadout-title">ACTIVE DECK SLOTS (1–4)</div>
          <div className="grimoire-active-loadout-grid">
            {loadout.slots.map((slotCardId, idx) => {
              const slotDef = slotCardId
                ? resolveCardDefinition(slotCardId)
                : undefined;
              const slotDeckEntry = slotCardId ? deckState?.ownedCards[slotCardId] : undefined;
              const slotEntry = slotCardId ? inventory.cards[slotCardId] : undefined;
              const slotLevel = slotDeckEntry?.level ?? slotEntry?.level;
              const slotCharges = slotDeckEntry?.charges ?? null;
              const slotCd = slotCardId ? cooldowns[slotCardId] ?? 0 : 0;
              const slotActive = slotCardId ? activeMap[slotCardId] ?? false : false;
              return (
                <div
                  key={idx}
                  className={`grimoire-loadout-chip ${slotActive ? 'is-active' : ''}`}
                  style={{
                    borderColor: slotActive
                      ? '#22c55e'
                      : slotDef
                        ? getComputedRarityAccent(slotDef.rarity)
                        : 'rgba(148, 163, 184, 0.22)',
                  }}
                >
                  <button
                    type="button"
                    disabled={!slotCardId}
                    onClick={() => {
                      if (!slotCardId) return;
                      if (canActivateCard(slotCardId, loadout, cooldowns).allowed) {
                        handleActivate(slotCardId);
                      } else {
                        setSelectedCardId(slotCardId);
                      }
                    }}
                    className="grimoire-loadout-chip-main"
                  >
                    <span className="grimoire-loadout-slot-num">SLOT {idx + 1}</span>
                    <span className="grimoire-loadout-slot-name">
                      {slotDef ? slotDef.name : 'Empty'}
                    </span>
                    <span className="grimoire-loadout-slot-meta">
                      {slotLevel
                        ? slotCd > 0
                          ? `CD ${Math.ceil(slotCd)}s`
                          : slotCharges !== null
                            ? `Lv.${slotLevel} · ⚡${slotCharges}`
                            : `Lv.${slotLevel}`
                        : 'Tap card below to equip'}
                    </span>
                  </button>
                  {slotCardId && (
                    <button
                      type="button"
                      aria-label={`Unequip slot ${idx + 1}`}
                      onClick={() => onUnequipSlot(idx as ActiveCardSlotIndex)}
                      className="grimoire-loadout-unequip"
                    >
                      ✕
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* THE BOOK */}
        <div className={`grimoire-book ${pageTurning ? 'grimoire-page-turn-anim' : ''}`}>
          {/* ── SPINE ── */}
          <div className="grimoire-spine">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="grimoire-spine-band" />
            ))}
          </div>

          {/* ── LEFT PAGE ── */}
          <div className="grimoire-page grimoire-page-left">
            <div className="grimoire-page-inner">
              <div className="grimoire-page-header">
                <div className="grimoire-page-title">Spells & Abilities</div>
                <div className="grimoire-page-number">
                  Spread {currentSpread + 1} of {totalSpreads}
                </div>
              </div>
              <div className="grimoire-ornament">— ✦ —</div>
              <div className="grimoire-page-divider" />

              {totalCards === 0 ? (
                <div
                  style={{
                    padding: '24px 12px',
                    textAlign: 'center',
                    color: '#94a3b8',
                    fontSize: '13px',
                    lineHeight: 1.5,
                  }}
                >
                  Your Grimoire inventory is empty. Defeat Raid Bosses on the island to collect cards.
                </div>
              ) : (
                <div className="grimoire-card-grid">
                  {renderCardSlots(spread.leftCards)}
                </div>
              )}

              <div className="grimoire-page-divider" style={{ marginTop: 'auto' }} />
              <div
                className="grimoire-page-number"
                style={{ textAlign: 'left', marginTop: 2 }}
              >
                Cards {spread.startCardIndex + 1}–
                {Math.min(spread.startCardIndex + 5, totalCards)} of {totalCards}
              </div>
            </div>
          </div>

          {/* ── RIGHT PAGE ── */}
          <div className="grimoire-page grimoire-page-right">
            <div className="grimoire-page-inner">
              <div className="grimoire-page-header">
                <div className="grimoire-page-title">Collected Grimoire</div>
                <div className="grimoire-page-number">
                  {spread.endCardIndex > spread.startCardIndex + 5
                    ? `Cards ${spread.startCardIndex + 6}–${spread.endCardIndex} of ${totalCards}`
                    : '—'}
                </div>
              </div>
              <div className="grimoire-ornament">— ✦ —</div>
              <div className="grimoire-page-divider" />

              <div className="grimoire-card-grid">
                {renderCardSlots(spread.rightCards)}
              </div>

              <div className="grimoire-page-divider" style={{ marginTop: 'auto' }} />
              <div
                className="grimoire-page-number"
                style={{ textAlign: 'right', marginTop: 2 }}
              >
                Greed Island · Arcane Registry
              </div>
            </div>
          </div>
        </div>

        {/* ── INSPECTION PANEL (right side) ── */}
        {selectedCard && selectedEntry && (
          <InspectionPanel
            key={selectedCard.id}
            card={selectedCard}
            entry={selectedEntry}
            loadout={loadout}
            cooldownSec={cooldowns[selectedCard.id] ?? 0}
            cardIndex={selectedCardIndex}
            isActive={activeMap[selectedCard.id] ?? false}
            onActivate={handleActivate}
            onEquip={onEquipCard}
            onUnequipSlot={onUnequipSlot}
            onUpgrade={onUpgradeCard}
            deckCardState={deckState?.ownedCards[selectedCard.id]}
            onFuse={
              deckState && onDeckStateChange
                ? (id) => {
                    const result = fuseCard(deckState, id);
                    if (result.success) onDeckStateChange(result.state);
                  }
                : undefined
            }
            onDebugGrantCopy={
              deckState && onDeckStateChange
                ? (id) => onDeckStateChange(grantCardCopy(deckState, id, 1))
                : undefined
            }
          />
        )}

        {/* ── PAGE NAVIGATION ── */}
        <div className="grimoire-nav">
          <button
            type="button"
            className="grimoire-nav-btn"
            onClick={() => navigatePage(-1)}
            disabled={currentSpread === 0}
            aria-label="Previous spread"
          >
            ◀
          </button>

          <div className="grimoire-nav-label">
            {Array.from({ length: totalSpreads }, (_, i) => (
              <span
                key={i}
                onClick={() => {
                  if (i !== currentSpread) {
                    setPageTurning(true);
                    setTimeout(() => { setCurrentSpread(i); setPageTurning(false); }, 400);
                  }
                }}
                style={{
                  display: 'inline-block',
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  margin: '0 3px',
                  cursor: 'pointer',
                  background: i === currentSpread
                    ? 'rgba(212,176,96,0.9)'
                    : 'rgba(212,176,96,0.25)',
                  border: '1px solid rgba(212,176,96,0.4)',
                }}
              />
            ))}
          </div>

          <button
            type="button"
            className="grimoire-nav-btn"
            onClick={() => navigatePage(1)}
            disabled={currentSpread >= totalSpreads - 1}
            aria-label="Next spread"
          >
            ▶
          </button>
        </div>

        {/* ── QUICK-CAST DISPLAY ── */}
        <QuickCastDisplay
          inputBuffer={inputBuffer}
          isValidPfx={isValidPfx}
          isMatch={isMatch}
          isInvalid={isInvalid}
          totalCards={totalCards}
        />
      </div>
    </div>
  );
}
