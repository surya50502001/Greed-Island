import React, { useEffect, useRef, useState } from 'react';
import { BookIcon, CustomizeIcon, GamepadIcon, MapIcon } from './GameIcons';
import { isTouchControlPreferred } from '../domain/input/controls';
import { PlayerTouchBridge } from './Player';

interface MobileControlsProps {
  touchBridgeRef: React.MutableRefObject<PlayerTouchBridge | null>;
  isFlying: boolean;
  hasWeapon: boolean;
  isGrimoireOpen: boolean;
  isMapOpen?: boolean;
  onToggleGrimoire: () => void;
  onToggleMap: () => void;
  onOpenSettings?: () => void;
  onVisibilityChange?: (visible: boolean) => void;
}

const JOYSTICK_RADIUS = 30;

type HoldAction = 'jump' | 'descend' | 'block' | 'flashStep';

export const MobileControls: React.FC<MobileControlsProps> = ({
  touchBridgeRef,
  isFlying,
  hasWeapon,
  isGrimoireOpen,
  isMapOpen = false,
  onToggleGrimoire,
  onToggleMap,
  onOpenSettings,
  onVisibilityChange,
}) => {
  const [visible, setVisible] = useState<boolean>(() => isTouchControlPreferred());
  const [isPortrait, setIsPortrait] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );
  const manualOverrideRef = useRef(false);

  // React to device capability / viewport orientation changes unless user manually toggled
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const coarseMql = window.matchMedia?.('(pointer: coarse)');
    const handleEnvChange = () => {
      setIsPortrait(window.innerHeight > window.innerWidth);
      if (!manualOverrideRef.current) {
        setVisible(isTouchControlPreferred());
      }
    };
    coarseMql?.addEventListener?.('change', handleEnvChange);
    window.addEventListener('resize', handleEnvChange);
    window.addEventListener('orientationchange', handleEnvChange);
    return () => {
      coarseMql?.removeEventListener?.('change', handleEnvChange);
      window.removeEventListener('resize', handleEnvChange);
      window.removeEventListener('orientationchange', handleEnvChange);
    };
  }, []);

  useEffect(() => {
    onVisibilityChange?.(visible);
  }, [visible, onVisibilityChange]);

  const [sprintLocked, setSprintLocked] = useState(false);
  const [heldActions, setHeldActions] = useState<Record<HoldAction, boolean>>({
    jump: false,
    descend: false,
    block: false,
    flashStep: false,
  });
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickBaseRef = useRef<HTMLDivElement>(null);
  const stickPointerId = useRef<number | null>(null);
  const actionPointerIds = useRef<Record<HoldAction, number | null>>({
    jump: null,
    descend: null,
    block: null,
    flashStep: null,
  });

  const overlayBlocking = isGrimoireOpen || isMapOpen;

  // Release all touch inputs when hidden, overlay opens, or window loses focus
  useEffect(() => {
    const releaseAll = () => {
      setKnobOffset({ x: 0, y: 0 });
      stickPointerId.current = null;
      actionPointerIds.current = { jump: null, descend: null, block: null, flashStep: null };
      setHeldActions({ jump: false, descend: false, block: false, flashStep: false });
      setSprintLocked(false);
      touchBridgeRef.current?.setMove(0, 0);
      touchBridgeRef.current?.setAction('sprint', false);
      touchBridgeRef.current?.setAction('jump', false);
      touchBridgeRef.current?.setAction('descend', false);
      touchBridgeRef.current?.setAction('block', false);
      touchBridgeRef.current?.setAction('flashStep', false);
    };

    if (!visible || overlayBlocking) {
      releaseAll();
    }

    const handleBlur = () => releaseAll();
    const handleVisibility = () => {
      if (document.hidden) releaseAll();
    };

    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [visible, overlayBlocking, touchBridgeRef]);

  // Release state-specific held buttons when gameplay state changes (e.g. flight or weapon toggled)
  useEffect(() => {
    if (!hasWeapon || isFlying) {
      actionPointerIds.current.block = null;
      setHeldActions((prev) => (prev.block ? { ...prev, block: false } : prev));
      touchBridgeRef.current?.setAction('block', false);
    }
    if (!isFlying) {
      actionPointerIds.current.descend = null;
      setHeldActions((prev) => (prev.descend ? { ...prev, descend: false } : prev));
      touchBridgeRef.current?.setAction('descend', false);
    }
  }, [hasWeapon, isFlying, touchBridgeRef]);

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = stickBaseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > JOYSTICK_RADIUS) {
      dx = (dx / dist) * JOYSTICK_RADIUS;
      dy = (dy / dist) * JOYSTICK_RADIUS;
    }
    setKnobOffset({ x: dx, y: dy });
    // Screen Y down is negative forward movement
    touchBridgeRef.current?.setMove(dx / JOYSTICK_RADIUS, -dy / JOYSTICK_RADIUS);
  };

  const resetJoystick = (e?: React.PointerEvent<HTMLDivElement>) => {
    if (e) {
      const target = e.currentTarget;
      if (target.hasPointerCapture?.(e.pointerId)) {
        target.releasePointerCapture(e.pointerId);
      }
    }
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    touchBridgeRef.current?.setMove(0, 0);
  };

  const bindHoldHandlers = (action: HoldAction, onPressExtra?: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable in synthetic test environments
      }
      actionPointerIds.current[action] = e.pointerId;
      setHeldActions((prev) => ({ ...prev, [action]: true }));
      touchBridgeRef.current?.setAction(action, true);
      onPressExtra?.();
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (actionPointerIds.current[action] !== e.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      actionPointerIds.current[action] = null;
      setHeldActions((prev) => ({ ...prev, [action]: false }));
      touchBridgeRef.current?.setAction(action, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (actionPointerIds.current[action] !== e.pointerId) return;
      actionPointerIds.current[action] = null;
      setHeldActions((prev) => ({ ...prev, [action]: false }));
      touchBridgeRef.current?.setAction(action, false);
    },
    onLostPointerCapture: () => {
      if (actionPointerIds.current[action] === null) return;
      actionPointerIds.current[action] = null;
      setHeldActions((prev) => ({ ...prev, [action]: false }));
      touchBridgeRef.current?.setAction(action, false);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const btnSize = 40;
  const actionColumns = hasWeapon && !isFlying ? 3 : 2;

  const actionBtnStyle = (
    accent = 'rgba(255,255,255,0.22)',
    active = false
  ): React.CSSProperties => ({
    width: `${btnSize}px`,
    height: `${btnSize}px`,
    minWidth: `${btnSize}px`,
    minHeight: `${btnSize}px`,
    borderRadius: '50%',
    border: `1.5px solid ${active ? '#38bdf8' : accent}`,
    background: active ? 'rgba(14, 116, 144, 0.58)' : 'rgba(11, 14, 21, 0.28)',
    color: '#f8fafc',
    fontSize: '9px',
    fontWeight: 700,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '1px',
    boxShadow: '0 2px 8px rgba(0,0,0,0.24)',
    touchAction: 'none',
    userSelect: 'none',
    WebkitTouchCallout: 'none',
    cursor: 'pointer',
    padding: 0,
  });

  const bottomOffset = isPortrait
    ? 'calc(56px + env(safe-area-inset-bottom, 0px))'
    : 'calc(8px + env(safe-area-inset-bottom, 0px))';

  return (
    <>
      {/* Top-right compact utility bar: Map, Book, and Touch toggle */}
      <div
        style={{
          position: 'fixed',
          top: 'calc(8px + env(safe-area-inset-top, 0px))',
          right: 'calc(8px + env(safe-area-inset-right, 0px))',
          zIndex: 25,
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
        }}
      >
        {visible && (
          <>
            <button
              type="button"
              aria-label="Toggle Island Map"
              onContextMenu={(e) => e.preventDefault()}
              onClick={onToggleMap}
              style={{
                padding: isPortrait ? '4px 7px' : '4px 9px',
                minHeight: '26px',
                borderRadius: '4px',
                border: `1px solid ${isMapOpen ? '#d4af37' : 'rgba(212, 184, 128, 0.32)'}`,
                background: isMapOpen ? 'rgba(66, 48, 22, 0.78)' : 'rgba(16, 18, 24, 0.56)',
                color: isMapOpen ? '#f5e6c8' : '#e7e5e4',
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.03em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                touchAction: 'manipulation',
                cursor: 'pointer',
              }}
            >
              <MapIcon size={12} color={isMapOpen ? '#f5e6c8' : '#d6d3d1'} />
              {!isPortrait && <span>{isMapOpen ? 'Close' : 'Map'}</span>}
            </button>

            <button
              type="button"
              aria-label="Toggle Grimoire"
              onContextMenu={(e) => e.preventDefault()}
              onClick={onToggleGrimoire}
              style={{
                padding: isPortrait ? '4px 7px' : '4px 9px',
                minHeight: '26px',
                borderRadius: '4px',
                border: `1px solid ${isGrimoireOpen ? '#d4af37' : 'rgba(212, 184, 128, 0.32)'}`,
                background: isGrimoireOpen ? 'rgba(66, 48, 22, 0.78)' : 'rgba(16, 18, 24, 0.56)',
                color: isGrimoireOpen ? '#f5e6c8' : '#e7e5e4',
                fontSize: '10px',
                fontWeight: 700,
                letterSpacing: '0.03em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                touchAction: 'manipulation',
                cursor: 'pointer',
              }}
            >
              <BookIcon size={12} color={isGrimoireOpen ? '#f5e6c8' : '#d6d3d1'} />
              {!isPortrait && <span>{isGrimoireOpen ? 'Close' : 'Book'}</span>}
            </button>

            {onOpenSettings && (
              <button
                type="button"
                aria-label="Customize Character & Style"
                title="Customize Character & Style"
                onContextMenu={(e) => e.preventDefault()}
                onClick={onOpenSettings}
                style={{
                  width: '26px',
                  height: '26px',
                  padding: 0,
                  borderRadius: '4px',
                  border: '1px solid rgba(212, 184, 128, 0.32)',
                  background: 'rgba(16, 18, 24, 0.56)',
                  color: '#f5e6c8',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  touchAction: 'manipulation',
                  cursor: 'pointer',
                }}
              >
                <CustomizeIcon size={12} color="#d4af37" />
              </button>
            )}
          </>
        )}

        <button
          type="button"
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => {
            manualOverrideRef.current = true;
            setVisible((v) => !v);
          }}
          style={{
            padding: '4px 8px',
            minHeight: '26px',
            borderRadius: '4px',
            border: '1px solid rgba(212, 184, 128, 0.24)',
            background: 'rgba(16, 18, 24, 0.52)',
            color: '#cbd5e1',
            fontSize: '10px',
            fontWeight: 600,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            touchAction: 'manipulation',
            cursor: 'pointer',
          }}
        >
          {visible ? 'Hide' : (
            <>
              <GamepadIcon size={12} color="#d6d3d1" />
              <span>Touch</span>
            </>
          )}
        </button>
      </div>

      {visible && (
        <div
          onContextMenu={(e) => e.preventDefault()}
          style={{
            position: 'fixed',
            inset: 0,
            pointerEvents: 'none',
            zIndex: 20,
          }}
        >
          {/* Left Virtual Joystick (compact & translucent so world view stays unobstructed) */}
          {!overlayBlocking && (
            <div
              ref={stickBaseRef}
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                try {
                  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                } catch {
                  // Ignore
                }
                stickPointerId.current = e.pointerId;
                updateJoystick(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (stickPointerId.current !== e.pointerId) return;
                updateJoystick(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                if (stickPointerId.current === e.pointerId) resetJoystick(e);
              }}
              onPointerCancel={(e) => {
                if (stickPointerId.current === e.pointerId) resetJoystick(e);
              }}
              onLostPointerCapture={() => {
                if (stickPointerId.current !== null) resetJoystick();
              }}
              style={{
                position: 'absolute',
                left: 'calc(10px + env(safe-area-inset-left, 0px))',
                bottom: bottomOffset,
                width: `${JOYSTICK_RADIUS * 2 + 12}px`,
                height: `${JOYSTICK_RADIUS * 2 + 12}px`,
                borderRadius: '50%',
                background: 'rgba(11, 14, 21, 0.18)',
                border: '1.5px solid rgba(255, 255, 255, 0.20)',
                pointerEvents: 'auto',
                touchAction: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <span style={{ position: 'absolute', top: '3px', fontSize: '8px', color: 'rgba(226,232,240,0.45)', pointerEvents: 'none' }}>⌃</span>
              <span style={{ position: 'absolute', bottom: '3px', fontSize: '8px', color: 'rgba(226,232,240,0.45)', pointerEvents: 'none' }}>⌄</span>
              <span style={{ position: 'absolute', left: '5px', fontSize: '8px', color: 'rgba(226,232,240,0.45)', pointerEvents: 'none' }}>‹</span>
              <span style={{ position: 'absolute', right: '5px', fontSize: '8px', color: 'rgba(226,232,240,0.45)', pointerEvents: 'none' }}>›</span>
              <div
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  background: 'rgba(125, 211, 252, 0.56)',
                  border: '1.5px solid rgba(255,255,255,0.82)',
                  boxShadow: '0 0 8px rgba(56, 189, 248, 0.35)',
                  transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
                  transition: stickPointerId.current === null ? 'transform 0.12s ease-out' : 'none',
                }}
              />
            </div>
          )}

          {/* Low-profile corner Action Cluster (edge-hugging, max 2 rows high so view stays clear) */}
          <div
            style={{
              position: 'absolute',
              right: 'calc(10px + env(safe-area-inset-right, 0px))',
              bottom: bottomOffset,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: '6px',
              pointerEvents: 'auto',
            }}
          >
            {!overlayBlocking && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${actionColumns}, ${btnSize}px)`,
                  gap: '6px',
                }}
              >
                {/* Flash Step high-speed Shunpo movement (works walking or flying only while clicked/held) */}
                <button
                  type="button"
                  aria-label="Flash Step"
                  {...bindHoldHandlers('flashStep', () => {
                    touchBridgeRef.current?.triggerFlashStep?.();
                  })}
                  style={actionBtnStyle('rgba(56, 189, 248, 0.72)', heldActions.flashStep)}
                >
                  <span style={{ fontSize: '13px', lineHeight: 1 }}>💨</span>
                  <span style={{ fontSize: '8px', lineHeight: 1 }}>Step</span>
                </button>

                {/* Sprint toggle [Shift] */}
                <button
                  type="button"
                  aria-label="Toggle Sprint"
                  onContextMenu={(e) => e.preventDefault()}
                  onClick={() => {
                    const next = !sprintLocked;
                    setSprintLocked(next);
                    touchBridgeRef.current?.setAction('sprint', next);
                  }}
                  style={actionBtnStyle('rgba(56, 189, 248, 0.42)', sprintLocked)}
                >
                  <span style={{ fontSize: '13px', lineHeight: 1 }}>⚡</span>
                  <span style={{ fontSize: '8px', lineHeight: 1 }}>{isFlying ? 'Boost' : 'Sprint'}</span>
                </button>

                {/* Jump / Ascend [Space] */}
                <button
                  type="button"
                  aria-label={isFlying ? 'Ascend' : 'Jump'}
                  {...bindHoldHandlers('jump')}
                  style={actionBtnStyle('rgba(125, 211, 252, 0.48)', heldActions.jump)}
                >
                  <span style={{ fontSize: '13px', lineHeight: 1 }}>⬆️</span>
                  <span style={{ fontSize: '8px', lineHeight: 1 }}>{isFlying ? 'Ascend' : 'Jump'}</span>
                </button>

                {/* Dodge [Q] or Flight Descend [C] */}
                {isFlying ? (
                  <button
                    type="button"
                    aria-label="Descend"
                    {...bindHoldHandlers('descend')}
                    style={actionBtnStyle('rgba(56, 189, 248, 0.48)', heldActions.descend)}
                  >
                    <span style={{ fontSize: '13px', lineHeight: 1 }}>⬇️</span>
                    <span style={{ fontSize: '8px', lineHeight: 1 }}>Down</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="Dodge"
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      touchBridgeRef.current?.triggerDodge();
                    }}
                    style={actionBtnStyle('rgba(255, 255, 255, 0.28)')}
                  >
                    <span style={{ fontSize: '13px', lineHeight: 1 }}>↩️</span>
                    <span style={{ fontSize: '8px', lineHeight: 1 }}>Dodge</span>
                  </button>
                )}

                {/* Block [F] (when weapon summoned & grounded) */}
                {hasWeapon && !isFlying && (
                  <button
                    type="button"
                    aria-label="Block"
                    {...bindHoldHandlers('block')}
                    style={actionBtnStyle('rgba(251, 191, 36, 0.55)', heldActions.block)}
                  >
                    <span style={{ fontSize: '13px', lineHeight: 1 }}>🛡️</span>
                    <span style={{ fontSize: '8px', lineHeight: 1 }}>Block</span>
                  </button>
                )}

                {/* Flash Assault Signature Art [E / RMB Tap] */}
                {hasWeapon && !isFlying && (
                  <button
                    type="button"
                    aria-label="Flash Assault"
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      touchBridgeRef.current?.triggerSignatureArt?.();
                    }}
                    style={actionBtnStyle('rgba(168, 85, 247, 0.65)')}
                  >
                    <span style={{ fontSize: '13px', lineHeight: 1 }}>✦</span>
                    <span style={{ fontSize: '8px', lineHeight: 1 }}>Art</span>
                  </button>
                )}

                {/* Attack [Left Click] (when weapon summoned) */}
                {hasWeapon && (
                  <button
                    type="button"
                    aria-label="Attack"
                    onContextMenu={(e) => e.preventDefault()}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      touchBridgeRef.current?.triggerAttack();
                    }}
                    style={actionBtnStyle('rgba(34, 211, 238, 0.68)')}
                  >
                    <span style={{ fontSize: '14px', lineHeight: 1 }}>⚔️</span>
                    <span style={{ fontSize: '8px', lineHeight: 1 }}>Attack</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
