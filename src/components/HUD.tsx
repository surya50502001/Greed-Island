import React from 'react';
import { CARD_DEFINITIONS, INVISIBILITY_DURATION, PLAYER_MAX_HP } from '../types/game';
import {
  ActiveCardLoadout,
  AnyCardId,
  CardCooldownMap,
  CardInventory,
} from '../domain/cards/types';
import { FloatingDamageEvent } from './Player';
import { ConnectionStatus } from '../network/SignalRClient';
import { getMasterCard } from '../core/cards';
import { COMBAT_STYLES } from '../core/combatStyles';
import type { PlayerDeckState } from '../core/playerDeckStore';
import {
  ChargeIcon,
  CustomizeIcon,
  EyeIcon,
  renderHotbarSvgIcon,
  SwordIcon,
  WingIcon,
} from './GameIcons';

export interface ActiveDamageNumber extends FloatingDamageEvent {
  id: number;
}

interface HUDProps {
  playerName?: string;
  hp: number;
  maxHp?: number;
  isDead: boolean;
  isFlying: boolean;
  hasWeapon: boolean;
  invisTimer: number;
  isGrimoireOpen: boolean;
  hideKeyboardHints?: boolean;
  damageNumbers?: ActiveDamageNumber[];
  comboCount?: number;
  comboStep?: number;
  comboAttackName?: string;
  comboTimer?: number;
  inventory?: CardInventory;
  loadout?: ActiveCardLoadout;
  cooldowns?: CardCooldownMap;
  onActivateSlotCard?: (cardId: AnyCardId) => void;
  multiplayerStatus?: ConnectionStatus | null;
  onRevive: () => void;
  onOpenSettings?: () => void;
  deckState?: PlayerDeckState;
  castBanner?: string | null;
}

export const HUD: React.FC<HUDProps> = ({
  playerName = 'Hunter',
  hp,
  maxHp = PLAYER_MAX_HP,
  isDead,
  isFlying,
  hasWeapon,
  invisTimer,
  isGrimoireOpen,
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
}) => {
  const activeStyle = deckState ? COMBAT_STYLES[deckState.combatStyle] : null;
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
        padding: hideKeyboardHints ? '10px 12px 10px' : '18px 24px 24px',
        zIndex: 10,
      }}
    >
      {/* Top bar: Player HP (left, away from top-right touch toggle) + Active Ability Pills */}
      <div
        style={{
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '10px',
        }}
      >
        {/* Player Health Plate */}
        <div
          style={{
            position: hideKeyboardHints ? 'fixed' : 'static',
            top: hideKeyboardHints ? 'calc(12px + env(safe-area-inset-top, 0px))' : undefined,
            left: hideKeyboardHints ? 'calc(104px + env(safe-area-inset-left, 0px))' : undefined,
            alignSelf: 'flex-start',
            marginTop: hideKeyboardHints ? undefined : '138px',
            width: hideKeyboardHints ? '128px' : '160px',
            padding: hideKeyboardHints ? '5px 8px' : '6px 10px',
            borderRadius: '4px',
            background: 'rgba(20, 18, 16, 0.82)',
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
          </div>
        </div>
        {onOpenSettings && !isDead && (
          <button
            type="button"
            onClick={onOpenSettings}
            style={{
              position: 'fixed',
              top: '50px',
              right: '10px',
              zIndex: 22,
              pointerEvents: 'auto',
              padding: '5px 10px',
              borderRadius: '4px',
              background: 'rgba(20, 18, 16, 0.8)',
              border: '1px solid rgba(212, 184, 128, 0.34)',
              color: '#f5e6c8',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <CustomizeIcon size={12} color="#d4af37" />
            <span>Customize</span>
          </button>
        )}

        {/* Active ability tags (sleek dark-stone & brass, zero emoji clutter) */}
        <div
          style={{
            display: 'flex',
            gap: '6px',
            flexWrap: 'wrap',
            justifyContent: 'center',
            marginTop: hideKeyboardHints ? '72px' : undefined,
          }}
        >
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
              gap: hideKeyboardHints ? '6px' : '8px',
              pointerEvents: 'auto',
              flexWrap: 'wrap',
              justifyContent: 'center',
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
                ((cardId === 'invisibility' || cardId === 'phantom_cloak') && isInvisible);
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
                    minWidth: hideKeyboardHints ? '60px' : '86px',
                    minHeight: hideKeyboardHints ? '44px' : '56px',
                    padding: hideKeyboardHints ? '4px 6px' : '6px 9px',
                    borderRadius: '4px',
                    border: `1px solid ${
                      isCardActive
                        ? '#d4af37'
                        : outOfCharges
                          ? 'rgba(220, 38, 38, 0.6)'
                          : cardId
                            ? 'rgba(212, 184, 128, 0.36)'
                            : 'rgba(168, 162, 158, 0.2)'
                    }`,
                    background: isCardActive
                      ? 'rgba(66, 48, 22, 0.88)'
                      : 'rgba(20, 18, 16, 0.84)',
                    boxShadow: isCardActive ? '0 0 10px rgba(212, 175, 55, 0.32)' : '0 3px 10px rgba(0,0,0,0.42)',
                    color: outOfCharges ? '#fca5a5' : cardId ? '#f5e6c8' : '#78716c',
                    fontSize: hideKeyboardHints ? '9px' : '10.5px',
                    fontWeight: 700,
                    cursor: !isDisabled ? 'pointer' : 'default',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '2px',
                    opacity: cd > 0 || outOfCharges ? 0.6 : 1,
                    touchAction: 'manipulation',
                  }}
                >
                  {!hideKeyboardHints && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '3px',
                        left: '5px',
                        fontSize: '8.5px',
                        color: '#a8a29e',
                        fontWeight: 700,
                      }}
                    >
                      {idx + 1}
                    </span>
                  )}
                  {owned && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '3px',
                        right: '5px',
                        fontSize: '8.5px',
                        color: '#d4af37',
                        fontWeight: 700,
                      }}
                    >
                      Lv.{owned.level}
                    </span>
                  )}
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '6px' }}>
                    {renderHotbarSvgIcon(
                      cardId,
                      hideKeyboardHints ? 14 : 16,
                      isCardActive ? '#fbbf24' : '#e7e5e4'
                    )}
                  </span>
                  <span style={{ maxWidth: '84px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {label}
                  </span>
                  {cd > 0 ? (
                    <span style={{ fontSize: '9px', color: '#f59e0b' }}>
                      {Math.ceil(cd)}s
                    </span>
                  ) : charges !== null ? (
                    <span
                      style={{
                        fontSize: '9px',
                        color: charges > 0 ? '#7dd3fc' : '#f87171',
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '2px',
                      }}
                    >
                      <ChargeIcon size={8} color={charges > 0 ? '#7dd3fc' : '#f87171'} />
                      {charges}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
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
              ? 'Click card to cast  •  1–4 Equip Slot  •  Tab Full Book'
              : 'Press [G] Combat Dial  •  [M] World Map'}
          </div>
        )}
      </div>
    </div>
  );
};
