import React, { useMemo, useRef, useState } from 'react';
import {
  ActiveCardLoadout,
  AnyCardId,
  CardCooldownMap,
} from '../domain/cards/types';
import type { PlayerDeckState } from '../core/playerDeckStore';
import { CardArtScene, getRarityVisuals } from './ArcaneCardView';
import { resolveCardDefinition } from './GrimoireOverlay';
import './GrimoireOverlay.css';

interface RadialSpellWheelProps {
  isOpen: boolean;
  deckState: PlayerDeckState;
  loadout: ActiveCardLoadout;
  cooldowns: CardCooldownMap;
  onCastCard: (id: AnyCardId) => boolean;
  onHighlightChange?: (id: AnyCardId | null) => void;
  onOpenFullGrimoire: () => void;
  onClose: () => void;
}

const PRIORITY_WHEEL_CARDS: AnyCardId[] = [
  'flame_spiral',
  'i_am_atomic',
  'weapon',
  'gale_flight',
  'blaze_nova',
  'ignis_bolt',
  'mend_pulse',
  'phantom_cloak',
];

export const RadialSpellWheel: React.FC<RadialSpellWheelProps> = ({
  isOpen,
  deckState,
  loadout,
  cooldowns,
  onCastCard,
  onHighlightChange,
  onOpenFullGrimoire,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const wheelCards = useMemo(() => {
    const ordered: AnyCardId[] = [];
    const seen = new Set<AnyCardId>();
    const addIfOwned = (id: AnyCardId | null) => {
      if (!id || seen.has(id)) return;
      if (!deckState.ownedCards[id] && id !== 'weapon') return;
      seen.add(id);
      ordered.push(id);
    };

    for (const s of loadout.slots) addIfOwned(s);
    for (const p of PRIORITY_WHEEL_CARDS) {
      if (ordered.length >= 8) break;
      addIfOwned(p);
    }
    for (const id of Object.keys(deckState.ownedCards)) {
      if (ordered.length >= 8) break;
      addIfOwned(id);
    }
    return ordered.slice(0, 8).map((id) => ({
      id,
      def: resolveCardDefinition(id),
      owned: deckState.ownedCards[id],
      cd: cooldowns[id] ?? 0,
    }));
  }, [deckState.ownedCards, loadout.slots, cooldowns]);

  if (!isOpen || wheelCards.length === 0) return null;

  const radius = 152;
  const highlighted = hoveredIdx !== null ? wheelCards[hoveredIdx] ?? null : null;

  const updateHovered = (idx: number | null) => {
    setHoveredIdx(idx);
    onHighlightChange?.(idx !== null ? wheelCards[idx]?.id ?? null : null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const cx = box.left + box.width * 0.5;
    const cy = box.top + box.height * 0.5;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < 42) {
      updateHovered(null);
      return;
    }
    const rawAngle = Math.atan2(dy, dx);
    // Node 0 starts at top (-PI / 2)
    const normalized = (rawAngle + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
    const step = (Math.PI * 2) / wheelCards.length;
    const idx = Math.floor((normalized + step * 0.5) / step) % wheelCards.length;
    updateHovered(idx);
  };

  return (
    <div
      className="radial-wheel-backdrop"
      role="dialog"
      aria-label="Quick Spell Radial Wheel"
      onPointerMove={handlePointerMove}
      onClick={() => {
        if (highlighted) {
          const outOfCharges =
            highlighted.owned?.charges !== null && (highlighted.owned?.charges ?? 0) <= 0;
          if (highlighted.cd <= 0 && !outOfCharges) {
            onCastCard(highlighted.id);
          }
        }
        onClose();
      }}
    >
      <div ref={containerRef} className="radial-wheel-container">
        {/* Subtle glowing radial ring */}
        <svg
          width="100%"
          height="100%"
          viewBox="-220 -220 440 440"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
          aria-hidden="true"
        >
          <circle
            cx="0"
            cy="0"
            r={radius}
            fill="none"
            stroke="rgba(234, 179, 56, 0.25)"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <circle
            cx="0"
            cy="0"
            r="102"
            fill="none"
            stroke="rgba(234, 179, 56, 0.16)"
            strokeWidth="1"
          />
        </svg>

        {wheelCards.map((item, idx) => {
          const angle = -Math.PI / 2 + (idx / wheelCards.length) * Math.PI * 2;
          const x = Math.cos(angle) * radius;
          const y = Math.sin(angle) * radius;
          const outOfCharges = item.owned?.charges !== null && (item.owned?.charges ?? 0) <= 0;
          const disabled = item.cd > 0 || outOfCharges;
          const rarityVis = getRarityVisuals(item.def.rarity);
          const isHl = hoveredIdx === idx;
          return (
            <button
              key={item.id}
              type="button"
              data-radial-card={item.id}
              className={`radial-wheel-node ${isHl ? 'is-highlighted' : ''} ${disabled ? 'is-disabled' : ''}`}
              style={{
                left: `calc(50% + ${x.toFixed(1)}px)`,
                top: `calc(50% + ${y.toFixed(1)}px)`,
                borderColor: isHl ? '#fde047' : rarityVis.border,
              }}
              onClick={(e) => {
                e.stopPropagation();
                if (!disabled) onCastCard(item.id);
                onClose();
              }}
            >
              <CardArtScene
                cardId={item.id}
                category={item.def.category}
                rarity={item.def.rarity}
                iconSize={30}
              />
              <span
                style={{
                  fontSize: '9.5px',
                  fontWeight: 700,
                  lineHeight: 1.1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '70px',
                }}
              >
                {item.def.name}
              </span>
              {item.cd > 0 && (
                <span style={{ fontSize: '8.5px', color: '#fde047', fontWeight: 800 }}>
                  {Math.ceil(item.cd)}s
                </span>
              )}
            </button>
          );
        })}

        {/* Center Hub Preview */}
        <div className="radial-wheel-hub">
          {highlighted ? (
            <>
              <span
                className="gi-serif"
                style={{ fontSize: '13px', fontWeight: 700, color: '#fde68a', lineHeight: 1.15 }}
              >
                {highlighted.def.name}
              </span>
              <span
                style={{
                  fontSize: '9px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  color: getRarityVisuals(highlighted.def.rarity).accent,
                  marginTop: '3px',
                  fontWeight: 700,
                }}
              >
                {highlighted.def.rarity}
              </span>
              <span style={{ fontSize: '9.5px', color: '#a8a29e', marginTop: '4px' }}>
                {highlighted.cd > 0
                  ? `Cooldown ${Math.ceil(highlighted.cd)}s`
                  : 'Click / Release Tab'}
              </span>
            </>
          ) : (
            <>
              <span
                className="gi-serif"
                style={{ fontSize: '12px', fontWeight: 700, color: '#eab338' }}
              >
                Arcane Wheel
              </span>
              <span style={{ fontSize: '9.5px', color: '#a8a29e', marginTop: '4px' }}>
                Aim &amp; Click to Cast
              </span>
              <button
                type="button"
                style={{
                  marginTop: '6px',
                  pointerEvents: 'auto',
                  background: 'rgba(234, 179, 56, 0.16)',
                  border: '1px solid rgba(234, 179, 56, 0.45)',
                  borderRadius: '999px',
                  color: '#fde68a',
                  fontSize: '9px',
                  fontWeight: 700,
                  padding: '2px 8px',
                  cursor: 'pointer',
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                  onOpenFullGrimoire();
                }}
              >
                Open Binder [G]
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
