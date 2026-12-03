import React from 'react';
import { CARD_DEFINITIONS, INVISIBILITY_DURATION, PLAYER_MAX_HP } from '../types/game';
import {
  ActiveCardLoadout,
  AnyCardId,
  CardCooldownMap,
} from '../domain/cards/types';
import { FloatingDamageEvent } from './Player';
import { ConnectionStatus } from '../network/SignalRClient';
import { getMasterCard } from '../core/cards';
import { COMBAT_STYLES } from '../core/combatStyles';
import type { PlayerDeckState } from '../core/playerDeckStore';
import {
  SHOP_ITEM_MAP,
  type PersistedPlayerState,
} from '../core/playerPersistenceStore';
import {
  getSafeCityBuildings,
  type InteractiveBuildingSpec,
} from '../world/safeCity';
import {
  ChargeIcon,
  EyeIcon,
  SwordIcon,
  WingIcon,
} from './GameIcons';
import { CardArtScene } from './ArcaneCardView';
import type { ArenaWaveStatus } from '../domain/enemies/arenaWaves';
import type { GrimoireMode } from '../systems/grimoireCompanion';
import {
  AtomicPhase,
  DUR_DOMAIN,
  TRANSFORM_SUBPHASE_WINDOWS,
  TransformSubPhase,
} from '../systems/AtomicCinematic';

export interface ActiveDamageNumber extends FloatingDamageEvent {
  id: number;
}

interface HUDProps {
  playerName?: string;
  hp: number;
  maxHp?: number;
  shieldHp?: number;
  windstepActive?: boolean;
  ironResolveActive?: boolean;
  searingActive?: boolean;
  stoneBulwarkActive?: boolean;
  atomicPhase?: AtomicPhase;
  atomicSubPhase?: TransformSubPhase | null;
  atomicTransforming?: boolean;
  atomicDomainTimer?: number;
  atomicFlash?: number;
  reducedEffects?: boolean;
  onToggleReducedEffects?: () => void;
  isDead: boolean;
  isFlying: boolean;
  hasWeapon: boolean;
  invisTimer: number;
  isGrimoireOpen: boolean;
  grimoireMode?: GrimoireMode;
  onInteractGrimoire?: () => void;
  hideKeyboardHints?: boolean;
  damageNumbers?: ActiveDamageNumber[];
  comboCount?: number;
  comboStep?: number;
  comboAttackName?: string;
  comboTimer?: number;
  loadout?: ActiveCardLoadout;
  cooldowns?: CardCooldownMap;
  onActivateSlotCard?: (cardId: AnyCardId) => void;
  multiplayerStatus?: ConnectionStatus | null;
  onRevive: () => void;
  onOpenSettings?: () => void;
  deckState?: PlayerDeckState;
  castBanner?: string | null;
  igrisCharge?: { charging: boolean; charge01: number };
  waveStatus?: ArenaWaveStatus | null;
  showInlineFlashStep?: boolean;
  onFlashStepStart?: () => void;
  onFlashStepEnd?: () => void;
  persistence?: PersistedPlayerState;
  isInSafeDome?: boolean;
  nearbyBuilding?: InteractiveBuildingSpec | null;
  onOpenNearbyBuilding?: () => void;
  onMaterializeCard?: (itemId: string) => void;
  onUsePotion?: () => void;
  onQuickAccompany?: () => void;
}

export const HUD: React.FC<HUDProps> = ({
  playerName = 'Hunter',
  hp,
  maxHp = PLAYER_MAX_HP,
  shieldHp = 0,
  windstepActive = false,
  ironResolveActive = false,
  searingActive = false,
  stoneBulwarkActive = false,
  atomicPhase = 'idle',
  atomicSubPhase = null,
  atomicTransforming = false,
  atomicDomainTimer = 0,
  atomicFlash = 0,
  reducedEffects = false,
  onToggleReducedEffects,
  isDead,
  isFlying,
  hasWeapon,
  invisTimer,
  isGrimoireOpen,
  grimoireMode = 'hidden',
  onInteractGrimoire,
  hideKeyboardHints = false,
  damageNumbers = [],
  comboCount = 0,
  comboStep = 0,
  comboAttackName = '',
  comboTimer = 0,
  loadout,
  cooldowns = {},
  onActivateSlotCard,
  multiplayerStatus = null,
  onRevive,
  onOpenSettings,
  deckState,
  castBanner = null,
  igrisCharge,
  waveStatus = null,
  showInlineFlashStep = true,
  onFlashStepStart,
  onFlashStepEnd,
  persistence,
  isInSafeDome = false,
  nearbyBuilding = null,
  onOpenNearbyBuilding,
  onMaterializeCard,
  onUsePotion,
  onQuickAccompany,
}) => {
  const totalBuildings = getSafeCityBuildings().length;
  const discoveredCount = persistence?.discoveredBuildings.length ?? 0;
  const activeStyle = deckState ? COMBAT_STYLES[deckState.combatStyle] : null;
  const equippedArmor = persistence?.equippedArmorId
    ? SHOP_ITEM_MAP.get(persistence.equippedArmorId)
    : undefined;
  const totalPotions = persistence
    ? Object.values(persistence.potions).reduce((s, n) => s + (n > 0 ? n : 0), 0)
    : 0;
  const sealedCardEntries = persistence
    ? Object.entries(persistence.sealedCards).filter(([, count]) => count > 0)
    : [];
  void onOpenSettings;
  const isInvisible = invisTimer > 0;
  const invisPct = Math.max(0, Math.min(100, (invisTimer / INVISIBILITY_DURATION) * 100));
  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  const hpColor = hpPct > 55 ? '#22c55e' : hpPct > 25 ? '#f59e0b' : '#ef4444';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        pointerEvents: 'none',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: hideKeyboardHints ? '6px 8px 6px' : '18px 24px 24px',
        zIndex: 10,
        boxShadow:
          atomicDomainTimer > 0
            ? 'inset 0 0 85px rgba(109, 40, 217, 0.42), inset 0 0 32px rgba(56, 189, 248, 0.25)'
            : undefined,
      }}
    >
      {/* Screen-blinding full-screen white flash removed cleanly per Stage 1 art direction */}
      {void atomicFlash}
      {/* Top bar: Player HP (left, away from top-right touch toggle) + Active Ability Pills */}
      <div
        style={{
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          gap: '8px',
        }}
      >
        {waveStatus && waveStatus.bossName && waveStatus.bossMaxHp ? (
          <div
            style={{
              position: 'fixed',
              top: hideKeyboardHints ? 'calc(44px + env(safe-area-inset-top, 0px))' : '14px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: hideKeyboardHints ? 'min(220px, 56vw)' : 'min(420px, 46vw)',
              padding: hideKeyboardHints ? '4px 9px 5px' : '7px 14px 8px',
              borderRadius: '8px',
              background: hideKeyboardHints ? 'rgba(12, 14, 22, 0.68)' : 'rgba(12, 14, 22, 0.86)',
              border:
                waveStatus.clearingCountdown > 0
                  ? '1px solid rgba(52, 211, 153, 0.75)'
                  : '1px solid rgba(234, 179, 56, 0.45)',
              boxShadow: '0 6px 22px rgba(0, 0, 0, 0.52)',
              backdropFilter: 'blur(8px)',
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
                fontSize: '11px',
                fontWeight: 700,
                letterSpacing: '0.06em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <span className="gi-serif" style={{ color: '#f5e6c8', textTransform: 'uppercase' }}>
                {waveStatus.bossName}
              </span>
              <span style={{ color: '#cbd5e1', fontSize: '10px' }}>
                {waveStatus.clearingCountdown > 0
                  ? `SLAIN · REVIVES IN ${
                      waveStatus.clearingCountdown >= 60
                        ? `${Math.floor(waveStatus.clearingCountdown / 60)}:${String(Math.floor(waveStatus.clearingCountdown % 60)).padStart(2, '0')}`
                        : `${Math.ceil(waveStatus.clearingCountdown)}s`
                    }`
                  : `${waveStatus.bossHp ?? 0} / ${waveStatus.bossMaxHp}`}
              </span>
            </div>
            <div
              style={{
                width: '100%',
                height: '7px',
                borderRadius: '999px',
                background: 'rgba(30, 41, 59, 0.9)',
                overflow: 'hidden',
                border: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <div
                style={{
                  width: `${Math.max(0, Math.min(100, ((waveStatus.bossHp ?? 0) / Math.max(1, waveStatus.bossMaxHp)) * 100))}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #dc2626 0%, #f97316 65%, #fbbf24 100%)',
                  transition: 'width 0.14s ease-out',
                }}
              />
            </div>
          </div>
        ) : waveStatus ? (
          <div
            style={{
              position: 'fixed',
              top: hideKeyboardHints ? 'calc(44px + env(safe-area-inset-top, 0px))' : '14px',
              left: '50%',
              transform: 'translateX(-50%)',
              padding: hideKeyboardHints ? '3px 9px' : '6px 14px',
              borderRadius: '999px',
              background:
                waveStatus.clearingCountdown > 0
                  ? 'linear-gradient(135deg, rgba(16, 42, 34, 0.85), rgba(20, 83, 45, 0.82))'
                  : hideKeyboardHints
                    ? 'rgba(15, 23, 42, 0.68)'
                    : 'rgba(15, 23, 42, 0.88)',
              border:
                waveStatus.clearingCountdown > 0
                  ? '1px solid rgba(52, 211, 153, 0.82)'
                  : '1px solid rgba(56, 189, 248, 0.52)',
              color: waveStatus.clearingCountdown > 0 ? '#a7f3d0' : '#e0f2fe',
              fontSize: hideKeyboardHints ? '9.5px' : '11px',
              fontWeight: 800,
              letterSpacing: '0.07em',
              fontVariantNumeric: 'tabular-nums',
              display: 'inline-flex',
              alignItems: 'center',
              gap: hideKeyboardHints ? '6px' : '10px',
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.45)',
              backdropFilter: 'blur(8px)',
              whiteSpace: 'nowrap',
            }}
          >
            <span>WAVE {waveStatus.wave}</span>
            <span style={{ opacity: 0.45 }}>•</span>
            {waveStatus.clearingCountdown > 0 ? (
              <span>
                CLEARED · REVIVES IN{' '}
                {waveStatus.clearingCountdown >= 60
                  ? `${Math.floor(waveStatus.clearingCountdown / 60)}:${String(Math.floor(waveStatus.clearingCountdown % 60)).padStart(2, '0')}`
                  : `${Math.ceil(waveStatus.clearingCountdown)}s`}
              </span>
            ) : (
              <span>
                FOES {waveStatus.aliveCount}/{waveStatus.totalInWave}
              </span>
            )}
            <span style={{ opacity: 0.45 }}>•</span>
            <span style={{ color: '#fde047' }}>SCORE {waveStatus.score}</span>
          </div>
        ) : null}

        {/* Player Health Plate */}
        <div
          style={{
            position: hideKeyboardHints ? 'fixed' : 'static',
            top: hideKeyboardHints ? 'calc(8px + env(safe-area-inset-top, 0px))' : undefined,
            left: hideKeyboardHints ? 'calc(80px + env(safe-area-inset-left, 0px))' : undefined,
            alignSelf: 'flex-start',
            marginTop: hideKeyboardHints ? undefined : '0px',
            width: hideKeyboardHints ? '114px' : '168px',
            padding: hideKeyboardHints ? '4px 6px' : '6px 10px',
            borderRadius: '4px',
            background: hideKeyboardHints ? 'rgba(20, 18, 16, 0.66)' : 'rgba(20, 18, 16, 0.82)',
            border: '1px solid rgba(212, 184, 128, 0.36)',
            boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
            display: 'flex',
            flexDirection: 'column',
            gap: '3px',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '4px',
              fontSize: '11px',
              fontWeight: 700,
              color: '#e7e5e4',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span
              className="gi-serif"
              style={{
                color: '#f5e6c8',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                maxWidth: '88px',
              }}
            >
              {playerName}
            </span>
            <span>
              {hp} / {maxHp}
              {shieldHp > 0 ? ` (+${shieldHp})` : ''}
            </span>
          </div>
          {activeStyle && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '9px',
                fontWeight: 700,
                color: '#d6d3d1',
                letterSpacing: '0.07em',
                textTransform: 'uppercase',
              }}
            >
              <span
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '1px',
                  transform: 'rotate(45deg)',
                  background: activeStyle.accentColor,
                  display: 'inline-block',
                }}
              />
              <span>{activeStyle.name}</span>
            </div>
          )}
          <div
            style={{
              width: '100%',
              height: '6px',
              borderRadius: '2px',
              background: 'rgba(255, 255, 255, 0.1)',
              overflow: 'hidden',
              position: 'relative',
            }}
          >
            <div
              style={{
                width: `${hpPct}%`,
                height: '100%',
                background: hpColor,
                transition: 'width 0.18s ease-out, background 0.2s ease',
              }}
            />
            {shieldHp > 0 && (
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  height: '100%',
                  width: `${Math.min(100, (shieldHp / maxHp) * 100)}%`,
                  background: 'rgba(129, 140, 248, 0.85)',
                  transition: 'width 0.15s ease-out',
                }}
              />
            )}
          </div>
        </div>

        {/* Active ability tags (sleek dark-stone & brass, zero emoji clutter) */}
        {/* Active ability tags (tucked neatly under HP bar so center hero remains clear) */}
        <div
          style={{
            display: 'flex',
            gap: hideKeyboardHints ? '4px' : '6px',
            flexWrap: 'wrap',
            justifyContent: 'flex-start',
            alignSelf: 'flex-start',
            maxWidth: hideKeyboardHints ? '220px' : '320px',
            marginTop: hideKeyboardHints ? '36px' : undefined,
          }}
        >
          {persistence && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.86)',
                border: '1px solid rgba(251, 191, 36, 0.55)',
                color: '#fde047',
                fontSize: '11px',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {persistence.jenny.toLocaleString()} J
            </div>
          )}

          {equippedArmor && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(15, 23, 42, 0.85)',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                color: '#bae6fd',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              {equippedArmor.name} (+{equippedArmor.defenseBonus ?? 0} DEF)
            </div>
          )}

          {totalPotions > 0 && (
            <button
              type="button"
              onClick={() => onUsePotion?.()}
              style={{
                pointerEvents: 'auto',
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 42, 34, 0.88)',
                border: '1px solid rgba(52, 211, 153, 0.65)',
                color: '#a7f3d0',
                fontSize: '11px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Potion x{totalPotions} {hideKeyboardHints ? '' : '[H]'}
            </button>
          )}

          {isInSafeDome && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(8, 47, 73, 0.86)',
                border: '1px solid rgba(34, 211, 238, 0.72)',
                color: '#a5f3fc',
                fontSize: '11px',
                fontWeight: 700,
              }}
            >
              Antokiba Haven · Anti-Magic Dome · {discoveredCount}/{totalBuildings} Buildings
            </div>
          )}

          {multiplayerStatus && multiplayerStatus !== 'connected' && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.84)',
                border: `1px solid ${
                  multiplayerStatus === 'reconnecting'
                    ? 'rgba(212, 175, 55, 0.7)'
                    : 'rgba(220, 38, 38, 0.7)'
                }`,
                color: '#f5e6c8',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              {multiplayerStatus === 'reconnecting'
                ? 'Reconnecting...'
                : multiplayerStatus === 'connecting'
                  ? 'Connecting...'
                  : 'Disconnected'}
            </div>
          )}

          {isFlying && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.82)',
                border: '1px solid rgba(212, 184, 128, 0.45)',
                color: '#e7e5e4',
                fontSize: '11px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <WingIcon size={12} color="#d4af37" />
              <span>Flight Active</span>
            </div>
          )}

          {hasWeapon && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.82)',
                border: '1px solid rgba(212, 184, 128, 0.45)',
                color: '#f5e6c8',
                fontSize: '11px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <SwordIcon size={12} color="#d4af37" />
              <span>Weapon Drawn</span>
            </div>
          )}

          {isInvisible && (
            <div
              style={{
                position: 'relative',
                overflow: 'hidden',
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.84)',
                border: '1px solid rgba(168, 85, 247, 0.55)',
                color: '#f5e6c8',
                fontSize: '11px',
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <EyeIcon size={12} color="#d8b4fe" />
              <span>Stealth · {invisTimer.toFixed(1)}s</span>
              <div
                style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  height: '2px',
                  width: `${invisPct}%`,
                  background: '#d4af37',
                  transition: 'width 0.1s linear',
                }}
              />
            </div>
          )}

          {windstepActive && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.82)',
                border: '1px solid rgba(34, 211, 238, 0.55)',
                color: '#a5f3fc',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              Windstep +40%
            </div>
          )}

          {ironResolveActive && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.82)',
                border: '1px solid rgba(148, 163, 184, 0.55)',
                color: '#e2e8f0',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              Iron Resolve
            </div>
          )}

          {searingActive && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.82)',
                border: '1px solid rgba(245, 158, 11, 0.6)',
                color: '#fde68a',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              Searing +30%
            </div>
          )}

          {stoneBulwarkActive && (
            <div
              style={{
                padding: '4px 10px',
                borderRadius: '4px',
                background: 'rgba(20, 18, 16, 0.82)',
                border: '1px solid rgba(168, 162, 158, 0.55)',
                color: '#e7e5e4',
                fontSize: '11px',
                fontWeight: 600,
              }}
            >
              Bulwark Ready
            </div>
          )}

          {(atomicPhase !== 'idle' || atomicTransforming || atomicDomainTimer > 0) && (
            <div
              style={{
                padding: '5px 12px',
                borderRadius: '4px',
                background:
                  'linear-gradient(135deg, rgba(15, 10, 34, 0.92), rgba(76, 29, 149, 0.85))',
                border: '1px solid rgba(168, 85, 247, 0.85)',
                boxShadow: '0 0 18px rgba(124, 58, 237, 0.6)',
                color: '#e9d5ff',
                fontSize: '11px',
                fontWeight: 800,
                letterSpacing: '0.05em',
                fontVariantNumeric: 'tabular-nums',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px',
                minWidth: '175px',
              }}
            >
              <div>
                {atomicPhase === 'transformation'
                  ? TRANSFORM_SUBPHASE_WINDOWS.find((w) => w.id === atomicSubPhase)?.label ??
                    'INSCRIBING ARCANE SIGN...'
                  : atomicPhase === 'charging'
                    ? '✦ "...AM..." CONVERGING CORE ✦'
                    : atomicPhase === 'detonation'
                      ? '✦ I AM ATOMIC ✦'
                      : atomicPhase === 'reverting'
                        ? 'SHADOW AURA FADING...'
                        : atomicTransforming
                          ? 'INSCRIBING ARCANE SIGN...'
                          : `SHADOW DOMAIN · ${atomicDomainTimer.toFixed(1)}s`}
              </div>
              {onToggleReducedEffects && (
                <button
                  type="button"
                  onClick={onToggleReducedEffects}
                  style={{
                    pointerEvents: 'auto',
                    marginTop: '2px',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    border: '1px solid rgba(168, 85, 247, 0.5)',
                    background: reducedEffects ? 'rgba(56, 189, 248, 0.25)' : 'rgba(15, 23, 42, 0.65)',
                    color: '#cbd5e1',
                    fontSize: '9px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {reducedEffects ? 'FX: MOBILE / REDUCED' : 'FX: FULL'}
                </button>
              )}
              {atomicPhase === 'domain' && atomicDomainTimer > 0 && (
                <div
                  style={{
                    width: '100%',
                    height: '3px',
                    borderRadius: '2px',
                    background: 'rgba(15, 23, 42, 0.75)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(0, Math.min(100, (atomicDomainTimer / DUR_DOMAIN) * 100))}%`,
                      height: '100%',
                      background: 'linear-gradient(90deg, #38bdf8, #a855f7, #f0abfc)',
                      transition: 'width 80ms linear',
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Anime Combo Counter & Sword Art Callout */}
      {comboCount > 0 && !isDead && (
        <div
          key={comboCount}
          className="combo-callout"
          style={{
            position: 'fixed',
            right: '28px',
            top: '36%',
            pointerEvents: 'none',
            padding: '10px 18px',
            borderRadius: '8px',
            background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.88), rgba(30, 41, 59, 0.78))',
            borderLeft: `4px solid ${
              comboStep === 4
                ? '#f97316'
                : comboStep === 3
                  ? '#fde047'
                  : comboStep === 2
                    ? '#c084fc'
                    : '#38bdf8'
            }`,
            boxShadow: `0 8px 28px rgba(0, 0, 0, 0.45), 0 0 18px ${
              comboStep === 4 ? 'rgba(249, 115, 22, 0.35)' : 'rgba(56, 189, 248, 0.2)'
            }`,
            backdropFilter: 'blur(10px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-end',
            gap: '4px',
            zIndex: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
            <span
              style={{
                fontSize: '30px',
                fontWeight: 900,
                fontStyle: 'italic',
                lineHeight: 1,
                color:
                  comboStep === 4
                    ? '#fde047'
                    : comboStep === 3
                      ? '#fef08a'
                      : comboStep === 2
                        ? '#e9d5ff'
                        : '#7dd3fc',
                textShadow: '0 2px 10px rgba(0,0,0,0.8)',
              }}
            >
              {comboCount}
            </span>
            <span
              style={{
                fontSize: '11px',
                fontWeight: 800,
                letterSpacing: '0.14em',
                color: '#cbd5e1',
              }}
            >
              HIT{comboCount > 1 ? 'S' : ''}
            </span>
          </div>
          <div
            style={{
              fontSize: '11px',
              fontWeight: 800,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: '#f8fafc',
            }}
          >
            {comboAttackName}
          </div>
          <div
            style={{
              width: '120px',
              height: '3px',
              borderRadius: '999px',
              background: 'rgba(255, 255, 255, 0.14)',
              overflow: 'hidden',
              marginTop: '2px',
            }}
          >
            <div
              style={{
                width: `${Math.max(0, Math.min(100, (comboTimer / 2.6) * 100))}%`,
                height: '100%',
                background:
                  comboStep === 4
                    ? 'linear-gradient(90deg, #f97316, #fde047)'
                    : 'linear-gradient(90deg, #38bdf8, #c084fc)',
                transition: 'width 0.1s linear',
              }}
            />
          </div>
        </div>
      )}

      {/* Floating Anime Damage Numbers */}
      {damageNumbers.map((dn) => (
        <div
          key={dn.id}
          className="floating-dmg"
          style={{
            position: 'fixed',
            left: `${dn.x}%`,
            top: `${dn.y}%`,
            pointerEvents: 'none',
            fontWeight: 900,
            fontStyle: 'italic',
            fontSize: dn.isFinisher ? '28px' : dn.comboStep === 3 ? '22px' : '19px',
            color: dn.isFinisher
              ? '#fef08a'
              : dn.comboStep === 3
                ? '#facc15'
                : dn.comboStep === 2
                  ? '#e9d5ff'
                  : '#a5f3fc',
            WebkitTextStroke: dn.isFinisher ? '1px rgba(154, 52, 18, 0.95)' : '0.8px rgba(15, 23, 42, 0.9)',
            textShadow: dn.isFinisher
              ? '0 0 16px rgba(249, 115, 22, 0.95), 0 3px 6px rgba(0,0,0,0.95)'
              : '0 0 10px rgba(56, 189, 248, 0.55), 0 2px 5px rgba(0, 0, 0, 0.95)',
            letterSpacing: '0.03em',
            zIndex: 25,
          }}
        >
          {dn.isFinisher ? `${dn.amount} BREAKER!` : dn.amount}
        </div>
      ))}

      {/* Death & Revival Overlay */}
      {isDead && (
        <div
          style={{
            pointerEvents: 'auto',
            padding: '24px 32px',
            borderRadius: '18px',
            background: 'rgba(10, 14, 26, 0.88)',
            border: '1.5px solid rgba(239, 68, 68, 0.6)',
            boxShadow: '0 16px 48px rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(12px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '22px', fontWeight: 800, color: '#fca5a5', letterSpacing: '0.04em' }}>
            YOU HAVE FALLEN
          </div>
          <div style={{ fontSize: '13px', color: '#cbd5e1' }}>
            Return to the Starting Plaza to restore your health.
          </div>
          <button
            type="button"
            onClick={onRevive}
            style={{
              marginTop: '4px',
              padding: '10px 20px',
              borderRadius: '10px',
              border: '1px solid rgba(56, 189, 248, 0.7)',
              background: 'linear-gradient(135deg, #0284c7, #0369a1)',
              color: '#f8fafc',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 0 18px rgba(56, 189, 248, 0.35)',
            }}
          >
            Revive at Starting Plaza [R]
          </button>
        </div>
      )}

      {/* Bottom-center Active Card Slots (PC & Mobile) + Keyboard Hints (Desktop only) */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
          paddingBottom: hideKeyboardHints ? 'env(safe-area-inset-bottom, 0px)' : undefined,
        }}
      >
        {!hideKeyboardHints && isFlying && !isGrimoireOpen && !isDead && (
          <div
            style={{
              padding: '6px 14px',
              borderRadius: '999px',
              background: 'rgba(10, 22, 40, 0.72)',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              color: '#bae6fd',
              fontSize: '12px',
              fontWeight: 500,
              backdropFilter: 'blur(8px)',
            }}
          >
            WASD Fly &nbsp;•&nbsp; Space Ascend &nbsp;•&nbsp; C Descend &nbsp;•&nbsp; Shift Boost
          </div>
        )}

        {!isDead && igrisCharge?.charging && (
          <div
            style={{
              position: 'fixed',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -50%)',
              pointerEvents: 'none',
              width: `${Math.round(34 - igrisCharge.charge01 * 14)}px`,
              height: `${Math.round(34 - igrisCharge.charge01 * 14)}px`,
              borderRadius: '50%',
              border: `2px solid ${igrisCharge.charge01 >= 0.98 ? '#fde047' : '#ef4444'}`,
              boxShadow: '0 0 12px rgba(239, 68, 68, 0.7)',
            }}
          />
        )}

        {!isDead && igrisCharge?.charging && (
          <div
            style={{
              width: '230px',
              padding: '6px 10px',
              borderRadius: '10px',
              background: 'rgba(18, 8, 8, 0.88)',
              border: `1px solid ${igrisCharge.charge01 >= 0.98 ? 'rgba(253, 224, 71, 0.85)' : 'rgba(239, 68, 68, 0.7)'}`,
              boxShadow: '0 4px 18px rgba(239, 68, 68, 0.35)',
              backdropFilter: 'blur(8px)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '10px',
                fontWeight: 800,
                letterSpacing: '0.06em',
                color: igrisCharge.charge01 >= 0.98 ? '#fef08a' : '#fca5a5',
                marginBottom: '4px',
              }}
            >
              <span>
                {igrisCharge.charge01 >= 0.98
                  ? '✦ FURNACE MAX · FLAME ARROW'
                  : igrisCharge.charge01 >= 0.64
                    ? 'IGRIS WRATH · STRETCHING ARROW'
                    : igrisCharge.charge01 >= 0.30
                      ? 'IGRIS WRATH · TWISTING FLAME'
                      : 'IGRIS WRATH · SUMMON FIREBALL'}
              </span>
              <span>{Math.round(igrisCharge.charge01 * 100)}%</span>
            </div>
            <div
              style={{
                height: '6px',
                borderRadius: '999px',
                background: 'rgba(255,255,255,0.12)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.round(igrisCharge.charge01 * 100)}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, #dc2626 0%, #f97316 55%, #fef08a 100%)',
                  transition: 'width 40ms linear',
                }}
              />
            </div>
          </div>
        )}

        {!isDead && nearbyBuilding && (
          <button
            type="button"
            onClick={() => onOpenNearbyBuilding?.()}
            style={{
              pointerEvents: 'auto',
              padding: '7px 16px',
              borderRadius: '999px',
              background: 'linear-gradient(135deg, rgba(120, 53, 15, 0.92), rgba(30, 41, 59, 0.92))',
              border: '1px solid rgba(251, 191, 36, 0.85)',
              color: '#fef08a',
              fontSize: '12px',
              fontWeight: 800,
              letterSpacing: '0.04em',
              cursor: 'pointer',
              boxShadow: '0 6px 20px rgba(251, 191, 36, 0.35)',
            }}
          >
            {hideKeyboardHints
              ? `Tap: ${nearbyBuilding.name}`
              : `Press [E] or Click — ${nearbyBuilding.name} (${nearbyBuilding.residentName})`}
          </button>
        )}

        {!isDead && sealedCardEntries.length > 0 && (
          <div
            style={{
              pointerEvents: 'auto',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '6px 12px',
              borderRadius: '10px',
              background: 'rgba(15, 23, 42, 0.88)',
              border: `1px solid ${
                isInSafeDome ? 'rgba(56, 189, 248, 0.5)' : 'rgba(52, 211, 153, 0.7)'
              }`,
              backdropFilter: 'blur(8px)',
            }}
          >
            <span
              style={{
                fontSize: '11px',
                fontWeight: 700,
                color: isInSafeDome ? '#67e8f9' : '#6ee7b7',
              }}
            >
              {isInSafeDome
                ? 'Sealed Card Materials (Exit Dome / Accompany to Gain!):'
                : 'Card Materials Ready:'}
            </span>
            {sealedCardEntries.map(([itemId, count]) => {
              const def = SHOP_ITEM_MAP.get(itemId);
              return (
                <button
                  key={itemId}
                  type="button"
                  onClick={() => onMaterializeCard?.(itemId)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '6px',
                    border: `1px solid ${
                      isInSafeDome ? 'rgba(148, 163, 184, 0.45)' : 'rgba(16, 185, 129, 0.8)'
                    }`,
                    background: isInSafeDome
                      ? 'rgba(30, 41, 59, 0.8)'
                      : 'rgba(16, 185, 129, 0.25)',
                    color: isInSafeDome ? '#cbd5e1' : '#ecfdf5',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {def?.name ?? itemId} x{count} · {isInSafeDome ? 'Sealed' : 'Gain!'}
                </button>
              );
            })}
            {isInSafeDome && onQuickAccompany && (
              <button
                type="button"
                onClick={() => onQuickAccompany()}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid rgba(56, 189, 248, 0.75)',
                  background: 'rgba(14, 116, 144, 0.45)',
                  color: '#e0f2fe',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Accompany Out
              </button>
            )}
          </div>
        )}

        {!isDead && castBanner && (
          <div
            style={{
              padding: '6px 14px',
              borderRadius: '999px',
              background: 'rgba(15, 23, 42, 0.88)',
              border: '1px solid rgba(251, 191, 36, 0.65)',
              color: '#fef08a',
              fontSize: '12px',
              fontWeight: 800,
              letterSpacing: '0.04em',
              boxShadow: '0 4px 18px rgba(251, 191, 36, 0.25)',
              backdropFilter: 'blur(8px)',
            }}
          >
            {castBanner}
          </div>
        )}

        {!isDead && loadout && (
          <div
            style={{
              display: 'flex',
              gap: hideKeyboardHints ? '5px' : '8px',
              pointerEvents: 'auto',
              flexWrap: 'wrap',
              justifyContent: 'center',
              alignItems: 'center',
            }}
          >
            {loadout.slots.map((cardId, idx) => {
              const masterDef = cardId ? getMasterCard(cardId) : undefined;
              const def = cardId
                ? CARD_DEFINITIONS.find((c) => c.id === cardId)
                : undefined;
              const owned = cardId ? deckState?.ownedCards[cardId] : undefined;
              const charges = owned?.charges ?? null;
              const outOfCharges = Boolean(
                masterDef && owned && charges !== null && charges <= 0
              );
              const cd = cardId ? cooldowns[cardId] ?? 0 : 0;
              const isCardActive =
                ((cardId === 'flight' || cardId === 'gale_flight') && isFlying) ||
                (cardId === 'weapon' && hasWeapon) ||
                (cardId === 'invisibility' && isInvisible);
              const label = masterDef
                ? masterDef.name
                : def
                  ? def.name
                  : cardId
                    ? cardId.replace(/_/g, ' ')
                    : 'Empty';
              const isDisabled = !cardId || cd > 0 || outOfCharges;

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={isDisabled}
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => !isDisabled && cardId && onActivateSlotCard?.(cardId)}
                  style={{
                    position: 'relative',
                    width: hideKeyboardHints ? '46px' : '82px',
                    height: hideKeyboardHints ? '46px' : '74px',
                    padding: 0,
                    borderRadius: '6px',
                    border: `${isCardActive ? '1.5px' : '1px'} solid ${
                      isCardActive
                        ? '#f7c948'
                        : outOfCharges
                          ? 'rgba(220, 38, 38, 0.7)'
                          : cardId
                            ? '#967c4b'
                            : 'rgba(150, 124, 75, 0.25)'
                    }`,
                    background: hideKeyboardHints ? 'rgba(18, 17, 22, 0.76)' : '#121116',
                    boxShadow: isCardActive
                      ? '0 0 14px rgba(247, 201, 72, 0.48)'
                      : '0 4px 12px rgba(0, 0, 0, 0.52), inset 0 0 0 1px rgba(212, 175, 55, 0.14)',
                    cursor: !isDisabled ? 'pointer' : 'default',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    opacity: outOfCharges ? 0.6 : 1,
                    touchAction: 'manipulation',
                  }}
                >
                  {/* Clean centered vector ability logo */}
                  {cardId ? (
                    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
                      <CardArtScene
                        cardId={cardId}
                        category={masterDef?.category ?? def?.category ?? 'Vanguard'}
                        rarity={masterDef?.rarity ?? def?.rarity ?? 'Common'}
                        iconSize={hideKeyboardHints ? 20 : 32}
                      />
                    </div>
                  ) : null}

                  {/* Top-left slot number badge + top-right plain Lv.X */}
                  <div
                    style={{
                      position: 'relative',
                      zIndex: 2,
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: hideKeyboardHints ? '2px 3px 0' : '4px 5px 0',
                      width: '100%',
                    }}
                  >
                    <span
                      style={{
                        background: '#181920',
                        border: '1px solid rgba(150, 124, 75, 0.45)',
                        color: '#f1f5f9',
                        padding: hideKeyboardHints ? '0 3px' : '0 4.5px',
                        borderRadius: '3px',
                        fontSize: hideKeyboardHints ? '7.5px' : '8.5px',
                        fontWeight: 700,
                        lineHeight: 1.3,
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                      {charges !== null && (
                        <span
                          style={{
                            color: charges > 0 ? '#7dd3fc' : '#f87171',
                            fontSize: hideKeyboardHints ? '7px' : '8px',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '1px',
                          }}
                        >
                          <ChargeIcon size={hideKeyboardHints ? 6 : 7} color={charges > 0 ? '#7dd3fc' : '#f87171'} />
                          {charges}
                        </span>
                      )}
                      {owned && !hideKeyboardHints && (
                        <span
                          style={{
                            fontSize: '8.5px',
                            color: '#f1f5f9',
                            fontWeight: 600,
                            lineHeight: 1,
                            textShadow: '0 1px 2px rgba(0,0,0,0.9)',
                          }}
                        >
                          Lv.{owned.level}
                        </span>
                      )}
                    </span>
                  </div>

                  {/* Spacer pushing title cleanly to bottom */}
                  <div style={{ flex: 1 }} />

                  {/* Bottom card label (crisp bone-white, zero overlap) */}
                  <div
                    style={{
                      position: 'relative',
                      zIndex: 2,
                      padding: hideKeyboardHints ? '0 2px 2px' : '0 4px 4px',
                      width: '100%',
                      display: 'flex',
                      justifyContent: 'center',
                    }}
                  >
                    <span
                      style={{
                        color: outOfCharges ? '#fca5a5' : cardId ? '#f5efe2' : '#78716c',
                        fontSize: hideKeyboardHints ? '7.5px' : '9.5px',
                        fontWeight: 600,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        textShadow: '0 1px 3px rgba(0,0,0,0.95)',
                      }}
                    >
                      {label}
                    </span>
                  </div>

                  {/* Cooldown Dimming Overlay */}
                  {cd > 0 && (
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        zIndex: 4,
                        background: 'rgba(8, 10, 14, 0.74)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span
                        className="gi-serif"
                        style={{ color: '#f7c948', fontSize: hideKeyboardHints ? '11px' : '14px', fontWeight: 700 }}
                      >
                        {Math.ceil(cd)}s
                      </span>
                    </div>
                  )}
                </button>
              );
            })}

            {showInlineFlashStep && onFlashStepStart && (
              <button
                type="button"
                aria-label="Flash Step"
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onFlashStepStart();
                }}
                onPointerUp={() => onFlashStepEnd?.()}
                onPointerCancel={() => onFlashStepEnd?.()}
                onPointerLeave={() => onFlashStepEnd?.()}
                style={{
                  position: 'relative',
                  width: hideKeyboardHints ? '46px' : '82px',
                  height: hideKeyboardHints ? '46px' : '74px',
                  padding: hideKeyboardHints ? '2px' : '6px',
                  borderRadius: '6px',
                  border: '1.5px solid rgba(56, 189, 248, 0.7)',
                  background: 'linear-gradient(160deg, rgba(14, 30, 52, 0.88), rgba(15, 23, 42, 0.88))',
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5), 0 0 12px rgba(56, 189, 248, 0.22)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: hideKeyboardHints ? '2px' : '4px',
                  color: '#e0f2fe',
                  touchAction: 'manipulation',
                }}
              >
                <span style={{ fontSize: hideKeyboardHints ? '14px' : '18px', lineHeight: 1 }}>💨</span>
                <span style={{ fontSize: hideKeyboardHints ? '7.5px' : '9.5px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                  Flash Step
                </span>
              </button>
            )}
          </div>
        )}

        {!isDead && grimoireMode === 'floating' && (
          <button
            type="button"
            onClick={() => onInteractGrimoire?.()}
            style={{
              pointerEvents: 'auto',
              padding: '5px 14px',
              borderRadius: '999px',
              background: 'rgba(26, 18, 12, 0.86)',
              border: '1px solid rgba(197, 160, 89, 0.58)',
              color: '#f3e5c8',
              fontSize: '11.5px',
              fontWeight: 600,
              letterSpacing: '0.04em',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.48)',
              backdropFilter: 'blur(6px)',
            }}
          >
            {hideKeyboardHints
              ? 'Open Grimoire Pages'
              : 'Grimoire Active  •  [B / Click Book] Open Pages  •  [G] Dismiss'}
          </button>
        )}

        {!hideKeyboardHints && !isDead && (
          <div
            style={{
              padding: '7px 16px',
              borderRadius: '999px',
              background: 'rgba(15, 23, 42, 0.68)',
              border: '1px solid rgba(255, 255, 255, 0.16)',
              color: '#cbd5e1',
              fontSize: '12px',
              fontWeight: 500,
              letterSpacing: '0.03em',
              backdropFilter: 'blur(8px)',
            }}
          >
            {isGrimoireOpen
              ? '1–4 Equip Slot  •  Enter Cast  •  Esc / B Return  •  G Dismiss'
              : grimoireMode === 'floating' || grimoireMode === 'summoning'
                ? hasWeapon
                  ? 'LMB Combo  •  [E / RMB] Flash Assault  •  [B] Open Book  •  [G] Dismiss'
                  : 'Press [1–4] Cast  •  [B] Open Book  •  [V] Atomic  •  [G] Dismiss'
                : hasWeapon
                  ? 'LMB Combo  •  [E / RMB] Flash Assault  •  [V] Atomic  •  [X] Igris Wrath  •  [G] Grimoire'
                  : 'Press [1–4] Cast  •  [V] Atomic  •  [X] Igris Wrath  •  [G] Summon Grimoire'}
          </div>
        )}
      </div>
    </div>
  );
};
