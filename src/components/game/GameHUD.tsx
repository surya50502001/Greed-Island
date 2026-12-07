import {
  GREED_CARD_MAP,
  GreedCardId,
  RANK_COLORS,
} from '../../game/cardsCatalog';
import { BookToastEvent, DerivedHunterStats, GreedIslandSaveState } from '../../game/gameStore';
import { BossHudSnapshot, CombatTrialSnapshot } from './IslandCombatSystem';
import { GlideTrialStatus, NearbyInteractPrompt } from './IslandActivities';
import { ActiveDamageNumber } from '../HUD';

export interface CompassMarker {
  id: string;
  icon: string;
  color: string;
  /** Relative signed angle in radians [-PI, +PI] from player forward heading (0 = straight ahead). */
  relAngle: number;
  distanceM: number;
}

interface GameHUDProps {
  hp: number;
  maxHp: number;
  shieldHp: number;
  nen: number;
  save: GreedIslandSaveState;
  stats: DerivedHunterStats;
  cooldowns: Partial<Record<GreedCardId, number>>;
  synergyFlags: { galePrimed: boolean; ignitePrimed: boolean };
  counterSlashReady: boolean;
  screenFlash: 'parry' | 'dodge' | null;
  playerYaw: number;
  compassMarkers: CompassMarker[];
  isFlying: boolean;
  isDead: boolean;
  aegisTimer: number;
  spiritSightTimer: number;
  gamblersDiceTimer: number;
  shadowOverdriveTimer: number;
  bossHud: BossHudSnapshot | null;
  nearbyPrompt: NearbyInteractPrompt | null;
  glideTrial: GlideTrialStatus | null;
  combatTrial: CombatTrialSnapshot | null;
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

const CARDINALS: ReadonlyArray<{ label: string; angle: number }> = [
  { label: 'N', angle: 0 },
  { label: 'NE', angle: Math.PI * 0.25 },
  { label: 'E', angle: Math.PI * 0.5 },
  { label: 'SE', angle: Math.PI * 0.75 },
  { label: 'S', angle: Math.PI },
  { label: 'SW', angle: -Math.PI * 0.75 },
  { label: 'W', angle: -Math.PI * 0.5 },
  { label: 'NW', angle: -Math.PI * 0.25 },
];

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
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
  counterSlashReady,
  screenFlash,
  playerYaw,
  compassMarkers,
  isFlying,
  isDead,
  aegisTimer,
  spiritSightTimer,
  gamblersDiceTimer,
  shadowOverdriveTimer,
  bossHud,
  nearbyPrompt,
  glideTrial,
  combatTrial,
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
  const unsealedCount = save.unsealedPocketCards.length;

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
      {/* Cinematic Slow-Motion Cyan Vignette / Perfect Parry Gold Edge Flash */}
      {screenFlash && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            pointerEvents: 'none',
            background:
              screenFlash === 'dodge'
                ? 'radial-gradient(circle at center, transparent 48%, rgba(56, 189, 248, 0.34) 100%)'
                : 'radial-gradient(circle at center, transparent 52%, rgba(253, 224, 71, 0.38) 100%)',
            transition: 'opacity 140ms ease',
          }}
        />
      )}

      {/* Floating Damage Numbers (unified 0..100% viewport coordinates!) */}
      {damageNumbers.map((d) => (
        <div
          key={d.id}
          style={{
            position: 'fixed',
            left: `${d.x}%`,
            top: `${d.y}%`,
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

      {/* Top-Left Unsealed Free Pockets Extraction Tension / Lost Beacon Pill */}
      {(unsealedCount > 0 || save.lostPocketBeacon) && (
        <div
          style={{
            position: 'absolute',
            top: 14,
            left: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {unsealedCount > 0 && (
            <div
              style={{
                background: 'rgba(15, 23, 42, 0.86)',
                backdropFilter: 'blur(8px)',
                border: '1.5px solid #f59e0b',
                borderRadius: 10,
                padding: '7px 12px',
                fontSize: 11.5,
                fontWeight: 800,
                color: '#fde68a',
                boxShadow: '0 0 18px rgba(245, 158, 11, 0.32)',
              }}
            >
              🃏 {unsealedCount} UNSEALED POCKET CARD{unsealedCount > 1 ? 'S' : ''} · Return to 🔥 Campfire to Seal!
            </div>
          )}
          {save.lostPocketBeacon && (
            <div
              style={{
                background: 'rgba(69, 10, 10, 0.84)',
                border: '1px solid #f87171',
                borderRadius: 10,
                padding: '6px 12px',
                fontSize: 11,
                fontWeight: 800,
                color: '#fecaca',
              }}
            >
              💎 {save.lostPocketBeacon.cards.length} Dropped Card(s) — Follow Golden Beacon to Reclaim!
            </div>
          )}
        </div>
      )}

      {/* Top-Center Diegetic Directional Compass Ribbon + Objective Bar */}
      <div
        style={{
          position: 'absolute',
          top: 12,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
        }}
      >
        {/* Horizontal Compass Tape */}
        <div
          style={{
            position: 'relative',
            width: 'min(360px, 68vw)',
            height: 26,
            background: 'rgba(10, 15, 24, 0.72)',
            backdropFilter: 'blur(10px)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            borderRadius: 999,
            overflow: 'hidden',
            boxShadow: '0 4px 16px rgba(0,0,0,0.35)',
          }}
        >
          {/* Center Heading Tick */}
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: '50%',
              width: 1.5,
              background: 'rgba(251, 191, 36, 0.65)',
              transform: 'translateX(-50%)',
            }}
          />
          {CARDINALS.map((c) => {
            const rel = wrapAngle(c.angle - playerYaw);
            if (Math.abs(rel) > Math.PI * 0.58) return null;
            const pct = 50 + (rel / (Math.PI * 0.58)) * 46;
            return (
              <span
                key={c.label}
                style={{
                  position: 'absolute',
                  left: `${pct}%`,
                  top: '50%',
                  transform: 'translate(-50%, -50%)',
                  fontSize: c.label.length === 1 ? 10.5 : 9,
                  fontWeight: c.label.length === 1 ? 900 : 700,
                  color: c.label === 'N' ? '#fbbf24' : 'rgba(203, 213, 225, 0.65)',
                }}
              >
                {c.label}
              </span>
            );
          })}
          {compassMarkers.map((m) => {
            const clamped = Math.max(-Math.PI * 0.55, Math.min(Math.PI * 0.55, m.relAngle));
            const pct = 50 + (clamped / (Math.PI * 0.58)) * 46;
            return (
              <span
                key={m.id}
                style={{
                  position: 'absolute',
                  left: `${pct}%`,
                  top: '50%',
                  transform: 'translate(-50%, -50%)',
                  fontSize: 13,
                  color: m.color,
                  textShadow: `0 0 8px ${m.color}`,
                }}
              >
                {m.icon}
              </span>
            );
          })}
        </div>

        <div
          style={{
            background: 'rgba(10, 15, 24, 0.68)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            borderRadius: 999,
            padding: '4px 15px',
            fontSize: 11.5,
            fontWeight: 700,
            letterSpacing: 0.35,
            color: '#e2e8f0',
          }}
        >
          🧭 {objectiveHint}
        </div>

        {/* Active Sky-Ring Glide Trial Timer */}
        {glideTrial && (
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.88)',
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

        {/* Active Combat Wave / No-Hit Duel Trial Banner */}
        {combatTrial && (
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.9)',
              border: `1.5px solid ${combatTrial.kind === 'no_hit_duel' ? '#c084fc' : '#fb923c'}`,
              borderRadius: 12,
              padding: '6px 16px',
              fontSize: 13,
              fontWeight: 800,
              color: combatTrial.kind === 'no_hit_duel' ? '#e9d5ff' : '#fed7aa',
              boxShadow: '0 0 18px rgba(251, 146, 60, 0.35)',
            }}
          >
            {combatTrial.kind === 'no_hit_duel'
              ? `🛡️ NO-HIT GUARDIAN DUEL · DO NOT GET HIT · ${combatTrial.elapsedSec.toFixed(1)}s`
              : `⚔️ COMBAT WAVE TRIAL · ${combatTrial.totalEnemies - combatTrial.remainingEnemies}/${combatTrial.totalEnemies} DEFEATED · ${combatTrial.elapsedSec.toFixed(1)}s`}
          </div>
        )}

        {/* Spiritheart Guardian Boss Health, Crystal Shield & Stagger Bar */}
        {bossHud && (
          <div
            style={{
              width: 'min(520px, 84vw)',
              background: 'rgba(9, 13, 22, 0.86)',
              backdropFilter: 'blur(10px)',
              border: `1.5px solid ${bossHud.phase === 2 ? 'rgba(244, 63, 94, 0.65)' : 'rgba(94, 234, 212, 0.45)'}`,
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
                color: bossHud.phase === 2 ? '#fda4af' : '#5eead4',
              }}
            >
              <span>✦ {bossHud.name} ✦</span>
              <span>
                {bossHud.crystalShield > 0
                  ? `💎 CRYSTAL SHIELD ${bossHud.crystalShield}`
                  : bossHud.staggered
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
                  background:
                    bossHud.phase === 2
                      ? 'linear-gradient(90deg, #e11d48, #fb7185, #fde047)'
                      : 'linear-gradient(90deg, #0d9488, #2dd4bf, #99f6e4)',
                  transition: 'width 120ms ease',
                }}
              />
            </div>
            {bossHud.crystalShield > 0 && (
              <div
                style={{
                  height: 5,
                  marginTop: 4,
                  borderRadius: 4,
                  background: 'rgba(30, 41, 59, 0.9)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.min(100, (bossHud.crystalShield / Math.max(1, bossHud.maxCrystalShield)) * 100)}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #22d3ee, #a5f3fc)',
                  }}
                />
              </div>
            )}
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

      {/* Top-Right Quick Binder, Wisps Counter & FX Toggle */}
      <div
        style={{
          position: 'absolute',
          top: 14,
          right: 16,
          display: 'flex',
          gap: 8,
          pointerEvents: 'auto',
          alignItems: 'center',
        }}
      >
        <div
          title="Forest Spirit Wisps Rescued (Each upgrades Campfire Max HP & Nen Gain!)"
          style={{
            background: 'rgba(15, 23, 42, 0.78)',
            border: '1px solid rgba(94, 234, 212, 0.4)',
            color: '#99f6e4',
            borderRadius: 10,
            padding: '7px 10px',
            fontWeight: 800,
            fontSize: 11.5,
          }}
        >
          ✧ {stats.wispsRescued}/5
        </div>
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
            width: 288,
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
            <span>
              {bookToast.unsealedNotice
                ? '🃏 FREE POCKET DROP!'
                : `✦ BOOK! ${bookToast.isNew ? 'NEW CARD' : `RANK UP Lv.${bookToast.level}`}`}
            </span>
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
          {bookToast.unsealedNotice && (
            <div style={{ fontSize: 11, fontWeight: 800, color: '#fbbf24', marginTop: 6 }}>
              🔥 Unsealed! Rest at Campfire [E] to Seal into Binder!
            </div>
          )}
          {bookToast.autoEquippedSlot !== null && (
            <div style={{ fontSize: 11, fontWeight: 800, color: '#34d399', marginTop: 6 }}>
              ✓ Auto-equipped to Deck Slot [{bookToast.autoEquippedSlot + 1}]!
            </div>
          )}
        </div>
      )}

      {/* Contextual Interact Prompt ([E] Campfire / Brazier / Trial Shrine) */}
      {nearbyPrompt && !isDead && (
        <div
          style={{
            position: 'absolute',
            bottom: 142,
            left: '50%',
            transform: 'translateX(-50%)',
            pointerEvents: 'auto',
          }}
        >
          <button
            onClick={onTriggerInteract}
            style={{
              background: 'rgba(15, 23, 42, 0.92)',
              border: '1.5px solid #fbbf24',
              color: '#fef08a',
              borderRadius: 10,
              padding: '9px 18px',
              fontWeight: 800,
              fontSize: 13,
              cursor: 'pointer',
              boxShadow: '0 4px 20px rgba(251, 191, 36, 0.28)',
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
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 7 }}>
          {isFlying && <BuffChip label="🪽 FLIGHT" color="#2dd4bf" />}
          {counterSlashReady && <BuffChip label="⚡ COUNTER-SLASH!" color="#38bdf8" />}
          {aegisTimer > 0 && <BuffChip label={`🛡️ PARRY+ ${Math.ceil(aegisTimer)}s`} color="#60a5fa" />}
          {spiritSightTimer > 0 && <BuffChip label={`👁️ SIGHT ${Math.ceil(spiritSightTimer)}s`} color="#fde047" />}
          {gamblersDiceTimer > 0 && <BuffChip label={`🎲 GREED 2× ${Math.ceil(gamblersDiceTimer)}s`} color="#f59e0b" />}
          {shadowOverdriveTimer > 0 && <BuffChip label={`👑 OVERDRIVE ${Math.ceil(shadowOverdriveTimer)}s`} color="#c084fc" />}
        </div>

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
        {counterSlashReady && !isDead && (
          <div
            style={{
              background: 'rgba(2, 132, 199, 0.92)',
              border: '1px solid #7dd3fc',
              color: '#f0f9ff',
              borderRadius: 999,
              padding: '3px 14px',
              fontSize: 11,
              fontWeight: 900,
              letterSpacing: 0.7,
              boxShadow: '0 0 16px rgba(56, 189, 248, 0.65)',
            }}
          >
            ⚡ COUNTER-SLASH PRIMED — CLICK LMB TO BLINK-CRIT!
          </div>
        )}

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
          <div style={{ fontSize: 14, color: '#cbd5e1', textAlign: 'center', maxWidth: 420 }}>
            {save.lostPocketBeacon
              ? `Your Binder is safe! ${save.lostPocketBeacon.cards.length} Unsealed Pocket Card(s) await at your Golden Recovery Beacon.`
              : 'Your Binder cards are safe. Recover at the Hunter Campfire!'}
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
