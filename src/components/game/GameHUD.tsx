import {
  GREED_CARD_MAP,
  GreedCardId,
  RANK_COLORS,
} from '../../game/cardsCatalog';
import { BookToastEvent, DerivedHunterStats, GreedIslandSaveState } from '../../game/gameStore';
import { BossHudSnapshot } from './IslandCombatSystem';
import { GlideTrialStatus, NearbyInteractPrompt } from './IslandActivities';
import { ActiveDamageNumber } from '../HUD';

interface GameHUDProps {
  hp: number;
  maxHp: number;
  shieldHp: number;
  nen: number;
  save: GreedIslandSaveState;
  stats: DerivedHunterStats;
  cooldowns: Partial<Record<GreedCardId, number>>;
  synergyFlags: { galePrimed: boolean; ignitePrimed: boolean };
  isFlying: boolean;
  isDead: boolean;
  aegisTimer: number;
  spiritSightTimer: number;
  gamblersDiceTimer: number;
  shadowOverdriveTimer: number;
  bossHud: BossHudSnapshot | null;
  nearbyPrompt: NearbyInteractPrompt | null;
  glideTrial: GlideTrialStatus | null;
  bookToast: BookToastEvent | null;
  combatPopup: { text: string; color: string; id: number } | null;
  objectiveHint: string;
  damageNumbers: ActiveDamageNumber[];
  reducedEffects: boolean;
  onActivateSlot: (slotIdx: 0 | 1 | 2 | 3) => void;
  onOpenBinder: () => void;
  onTriggerInteract: () => void;
  onRevive: () => void;
  onToggleReducedEffects: () => void;
}

export function GameHUD({
  hp,
  maxHp,
  shieldHp,
  nen,
  save,
  stats,
  cooldowns,
  synergyFlags,
  isFlying,
  isDead,
  aegisTimer,
  spiritSightTimer,
  gamblersDiceTimer,
  shadowOverdriveTimer,
  bossHud,
  nearbyPrompt,
  glideTrial,
  bookToast,
  combatPopup,
  objectiveHint,
  damageNumbers,
  reducedEffects,
  onActivateSlot,
  onOpenBinder,
  onTriggerInteract,
  onRevive,
  onToggleReducedEffects,
}: GameHUDProps) {
  const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
  const nenPct = Math.max(0, Math.min(100, nen));
  const ultReady = nen >= 100;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
        color: '#f8fafc',
        userSelect: 'none',
        zIndex: 20,
      }}
    >
      {/* Floating Damage Numbers */}
      {damageNumbers.map((d) => (
        <div
          key={d.id}
          style={{
            position: 'fixed',
            left: d.x,
            top: d.y,
            transform: 'translate(-50%, -50%)',
            fontWeight: 900,
            fontSize: d.isFinisher ? 26 : 18,
            color: d.isFinisher ? '#fde047' : '#ffffff',
            textShadow: '0 2px 8px rgba(0,0,0,0.92)',
            pointerEvents: 'none',
          }}
        >
          {d.amount}
          {d.isFinisher ? '!' : ''}
        </div>
      ))}

      {/* Top-Center Exploration Compass & Objective Bar */}
      <div
        style={{
          position: 'absolute',
          top: 14,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <div
          style={{
            background: 'rgba(10, 15, 24, 0.72)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            borderRadius: 999,
            padding: '6px 18px',
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: 0.4,
            color: '#e2e8f0',
            boxShadow: '0 4px 18px rgba(0,0,0,0.35)',
          }}
        >
          🧭 {objectiveHint}
        </div>

        {/* Active Sky-Ring Glide Trial Timer */}
        {glideTrial && (
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid #38bdf8',
              borderRadius: 12,
              padding: '6px 16px',
              fontSize: 13,
              fontWeight: 800,
              color: '#7dd3fc',
              boxShadow: '0 0 18px rgba(56,189,248,0.35)',
            }}
          >
            🪽 SKY-RING TRIAL · {glideTrial.ringsCleared}/{glideTrial.totalRings} ·{' '}
            {glideTrial.elapsedSec.toFixed(1)}s
          </div>
        )}

        {/* Spiritheart Guardian Boss Health & Stagger Bar */}
        {bossHud && (
          <div
            style={{
              width: 'min(520px, 84vw)',
              background: 'rgba(9, 13, 22, 0.84)',
              backdropFilter: 'blur(10px)',
              border: '1px solid rgba(94, 234, 212, 0.45)',
              borderRadius: 12,
              padding: '10px 14px',
              boxShadow: '0 8px 28px rgba(0,0,0,0.55)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: 1.2,
                textTransform: 'uppercase',
                marginBottom: 5,
                color: '#5eead4',
              }}
            >
              <span>✦ {bossHud.name} ✦</span>
              <span>
                {bossHud.staggered
                  ? '★ STAGGERED 2× DMG'
                  : bossHud.elementalMark === 'gale'
                  ? '🌀 GALE PRIMED'
                  : bossHud.elementalMark === 'ignite'
                  ? '🔥 IGNITE PRIMED'
                  : `${bossHud.hp} / ${bossHud.maxHp}`}
              </span>
            </div>
            <div
              style={{
                height: 10,
                borderRadius: 6,
                background: 'rgba(30, 41, 59, 0.9)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.max(0, (bossHud.hp / bossHud.maxHp) * 100)}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #0d9488, #2dd4bf, #99f6e4)',
                  transition: 'width 120ms ease',
                }}
              />
            </div>
            <div
              style={{
                height: 4,
                marginTop: 4,
                borderRadius: 4,
                background: 'rgba(30, 41, 59, 0.9)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: bossHud.staggered
                    ? '100%'
                    : `${Math.min(100, (bossHud.stagger / bossHud.maxStagger) * 100)}%`,
                  height: '100%',
                  background: bossHud.staggered ? '#fde047' : '#38bdf8',
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Quick Binder & FX Toggle */}
      <div
        style={{
          position: 'absolute',
          top: 14,
          right: 16,
          display: 'flex',
          gap: 8,
          pointerEvents: 'auto',
        }}
      >
        <button
          onClick={onOpenBinder}
          style={{
            background: 'rgba(15, 23, 42, 0.82)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(251, 191, 36, 0.5)',
            color: '#fde68a',
            borderRadius: 10,
            padding: '7px 14px',
            fontWeight: 800,
            fontSize: 12,
            cursor: 'pointer',
            letterSpacing: 0.5,
          }}
        >
          📖 BINDER {stats.discoveredCount}/{stats.totalCards} [B]
        </button>
        <button
          onClick={onToggleReducedEffects}
          title="Toggle Reduced Graphics Mode"
          style={{
            background: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid rgba(148, 163, 184, 0.3)',
            color: '#cbd5e1',
            borderRadius: 10,
            padding: '7px 10px',
            fontWeight: 700,
            fontSize: 11,
            cursor: 'pointer',
          }}
        >
          {reducedEffects ? 'FX: LOW' : 'FX: HIGH'}
        </button>
      </div>

      {/* Center Skill / Synergy Popup */}
      {combatPopup && (
        <div
          key={combatPopup.id}
          style={{
            position: 'absolute',
            top: '27%',
            left: '50%',
            transform: 'translateX(-50%)',
            fontSize: 22,
            fontWeight: 900,
            letterSpacing: 1.2,
            color: combatPopup.color,
            textShadow: `0 0 18px ${combatPopup.color}, 0 2px 8px #000`,
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
          }}
        >
          {combatPopup.text}
        </div>
      )}

      {/* Iconic "✦ BOOK! ✦" Card Acquisition Celebration Banner */}
      {bookToast && (
        <div
          key={bookToast.id}
          style={{
            position: 'absolute',
            top: 84,
            right: 20,
            width: 280,
            background: 'linear-gradient(135deg, rgba(15,23,42,0.95), rgba(30,41,59,0.94))',
            border: `2px solid ${RANK_COLORS[bookToast.card.rank]}`,
            borderRadius: 14,
            padding: '12px 14px',
            boxShadow: `0 0 26px ${RANK_COLORS[bookToast.card.rank]}55`,
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 11,
              fontWeight: 900,
              letterSpacing: 1.1,
              color: RANK_COLORS[bookToast.card.rank],
            }}
          >
            <span>✦ BOOK! {bookToast.isNew ? 'NEW CARD' : `RANK UP Lv.${bookToast.level}`}</span>
            <span>
              #{String(bookToast.card.slotNumber).padStart(3, '0')} · {bookToast.card.rank}
            </span>
          </div>
          <div style={{ fontSize: 16, fontWeight: 900, marginTop: 4 }}>
            {bookToast.card.icon} {bookToast.card.name}
          </div>
          <div style={{ fontSize: 11.5, color: '#cbd5e1', marginTop: 4, lineHeight: 1.35 }}>
            {bookToast.card.shortEffect}
          </div>
          {bookToast.autoEquippedSlot !== null && (
            <div style={{ fontSize: 11, fontWeight: 800, color: '#34d399', marginTop: 6 }}>
              ✓ Auto-equipped to Deck Slot [{bookToast.autoEquippedSlot + 1}]!
            </div>
          )}
        </div>
      )}

      {/* Contextual Interact Prompt ([E] Campfire / Brazier) */}
      {nearbyPrompt && !isDead && (
        <div
          style={{
            position: 'absolute',
            bottom: 132,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'auto',
          }}
        >
          <button
            onClick={onTriggerInteract}
            style={{
              background: 'rgba(15, 23, 42, 0.9)',
              border: '1px solid #fbbf24',
              color: '#fef08a',
              borderRadius: 10,
              padding: '9px 18px',
              fontWeight: 800,
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: '0 4px 20px rgba(251, 191, 36, 0.25)',
            }}
          >
            ✦ {nearbyPrompt.label}
          </button>
        </div>
      )}

      {/* Bottom-Left HP, Earned Nen Gauge & Active Buff Pills */}
      <div
        style={{
          position: 'absolute',
          bottom: 22,
          left: 20,
          width: 245,
          background: 'rgba(10, 15, 24, 0.78)',
          backdropFilter: 'blur(10px)',
          border: '1px solid rgba(148, 163, 184, 0.22)',
          borderRadius: 14,
          padding: '11px 14px',
        }}
      >
        {/* Active Buff Chips */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 7 }}>
          {isFlying && <BuffChip label="🪽 FLIGHT" color="#2dd4bf" />}
          {aegisTimer > 0 && <BuffChip label={`🛡️ PARRY+ ${Math.ceil(aegisTimer)}s`} color="#60a5fa" />}
          {spiritSightTimer > 0 && <BuffChip label={`👁️ SIGHT ${Math.ceil(spiritSightTimer)}s`} color="#fde047" />}
          {gamblersDiceTimer > 0 && <BuffChip label={`🎲 GREED 2× ${Math.ceil(gamblersDiceTimer)}s`} color="#f59e0b" />}
          {shadowOverdriveTimer > 0 && <BuffChip label={`👑 OVERDRIVE ${Math.ceil(shadowOverdriveTimer)}s`} color="#c084fc" />}
        </div>

        {/* HP Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 800 }}>
          <span style={{ color: '#f87171' }}>HP</span>
          <span>
            {Math.ceil(hp)} / {maxHp}
            {shieldHp > 0 ? ` (+${Math.ceil(shieldHp)})` : ''}
          </span>
        </div>
        <div
          style={{
            height: 8,
            marginTop: 3,
            marginBottom: 8,
            background: 'rgba(30, 41, 59, 0.9)',
            borderRadius: 5,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${hpPct}%`,
              height: '100%',
              background: 'linear-gradient(90deg, #dc2626, #ef4444, #fb923c)',
              transition: 'width 100ms ease',
            }}
          />
        </div>

        {/* Earned Nen Gauge */}
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, fontWeight: 800 }}>
          <span style={{ color: ultReady ? '#fde047' : '#38bdf8' }}>
            {ultReady ? '⚡ NEN MAX — ULT READY!' : 'NEN AURA'}
          </span>
          <span>{Math.floor(nen)} / 100</span>
        </div>
        <div
          style={{
            height: 8,
            marginTop: 3,
            background: 'rgba(30, 41, 59, 0.9)',
            borderRadius: 5,
            overflow: 'hidden',
            boxShadow: ultReady ? '0 0 12px rgba(253, 224, 71, 0.6)' : 'none',
          }}
        >
          <div
            style={{
              width: `${nenPct}%`,
              height: '100%',
              background: ultReady
                ? 'linear-gradient(90deg, #f59e0b, #fde047, #38bdf8)'
                : 'linear-gradient(90deg, #0284c7, #38bdf8, #5eead4)',
              transition: 'width 90ms ease',
            }}
          />
        </div>
      </div>

      {/* Bottom-Center 4-Slot Active Greed Island Combat Deck */}
      <div
        style={{
          position: 'absolute',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 7,
        }}
      >
        <div style={{ display: 'flex', gap: 10, pointerEvents: 'auto' }}>
          {([0, 1, 2, 3] as const).map((slotIdx) => {
            const cardId = save.activeDeck[slotIdx];
            const def = cardId ? GREED_CARD_MAP.get(cardId) : null;
            const cd = cardId ? cooldowns[cardId] ?? 0 : 0;
            const hasEnoughNen = def ? nen >= def.nenCost : false;
            const isSynergyPrimed =
              (cardId === 'crimson_cleave' && synergyFlags.galePrimed) ||
              (cardId === 'thunder_step' && synergyFlags.ignitePrimed);
            const ready = Boolean(def && cd <= 0 && hasEnoughNen);

            return (
              <button
                key={slotIdx}
                onClick={() => onActivateSlot(slotIdx)}
                style={{
                  position: 'relative',
                  width: 90,
                  height: 82,
                  borderRadius: 12,
                  background: def
                    ? ready
                      ? 'rgba(15, 23, 42, 0.9)'
                      : 'rgba(15, 23, 42, 0.6)'
                    : 'rgba(15, 23, 42, 0.45)',
                  border: isSynergyPrimed
                    ? '2px solid #fde047'
                    : def && ready
                    ? `2px solid ${def.accentColor}`
                    : '1px solid rgba(148, 163, 184, 0.25)',
                  boxShadow: isSynergyPrimed
                    ? '0 0 20px rgba(253, 224, 71, 0.7)'
                    : ready && def
                    ? `0 4px 16px ${def.accentColor}33`
                    : 'none',
                  color: '#f8fafc',
                  cursor: def ? 'pointer' : 'default',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: 4,
                  opacity: def && !ready ? 0.58 : 1,
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: 4,
                    left: 6,
                    fontSize: 10,
                    fontWeight: 900,
                    color: '#94a3b8',
                  }}
                >
                  {slotIdx + 1}
                </span>
                {def && def.nenCost > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 6,
                      fontSize: 10,
                      fontWeight: 800,
                      color: hasEnoughNen ? '#38bdf8' : '#ef4444',
                    }}
                  >
                    {def.nenCost}
                  </span>
                )}
                <span style={{ fontSize: 22 }}>{def ? def.icon : '＋'}</span>
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    marginTop: 2,
                    textAlign: 'center',
                    lineHeight: 1.1,
                    color: def ? '#f1f5f9' : '#64748b',
                  }}
                >
                  {def ? def.name : 'Empty'}
                </span>
                {isSynergyPrimed && (
                  <span
                    style={{
                      position: 'absolute',
                      bottom: -8,
                      background: '#fde047',
                      color: '#0f172a',
                      fontSize: 9,
                      fontWeight: 900,
                      padding: '1px 6px',
                      borderRadius: 99,
                    }}
                  >
                    SYNERGY!
                  </span>
                )}
                {cd > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: 'rgba(2, 6, 23, 0.65)',
                      borderRadius: 10,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 16,
                      fontWeight: 900,
                    }}
                  >
                    {cd.toFixed(1)}s
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div
          style={{
            fontSize: 11,
            color: 'rgba(226, 232, 240, 0.78)',
            textShadow: '0 1px 4px #000',
            letterSpacing: 0.3,
          }}
        >
          WASD Move · LMB Slash · F Perfect Parry · V Dodge · 1–4 Cast Cards · B Binder · E Interact
        </div>
      </div>

      {/* Clean Defeat / Respawn Overlay */}
      {isDead && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(5, 8, 15, 0.78)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            pointerEvents: 'auto',
          }}
        >
          <div style={{ fontSize: 34, fontWeight: 900, color: '#f87171', letterSpacing: 2 }}>
            HUNTER FALLEN
          </div>
          <div style={{ fontSize: 14, color: '#cbd5e1' }}>
            Your Binder cards are safe. Recover at the Hunter Campfire!
          </div>
          <button
            onClick={onRevive}
            style={{
              background: 'linear-gradient(135deg, #0d9488, #10b981)',
              border: 'none',
              borderRadius: 12,
              padding: '12px 28px',
              color: '#fff',
              fontSize: 15,
              fontWeight: 900,
              cursor: 'pointer',
              boxShadow: '0 6px 24px rgba(16, 185, 129, 0.45)',
            }}
          >
            ✦ Respawn at Campfire [R]
          </button>
        </div>
      )}
    </div>
  );
}

function BuffChip({ label, color }: { label: string; color: string }) {
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 800,
        padding: '2px 7px',
        borderRadius: 99,
        background: `${color}22`,
        border: `1px solid ${color}88`,
        color,
      }}
    >
      {label}
    </span>
  );
}
