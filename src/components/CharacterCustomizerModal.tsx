/**
 * CharacterCustomizerModal.tsx
 * Start Screen & In-Game Settings UI for entering the player's name,
 * previewing the rigged 3D character, swapping .glb cosmetics, and tinting colors.
 */

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  BASE_MODEL_OPTIONS,
  BASE_MODEL_URLS,
  BOOTS_OPTIONS,
  CharacterAppearanceConfig,
  DEFAULT_CHARACTER_CONFIG,
  OUTFIT_OPTIONS,
} from '../core/characterConfig';
import {
  applyAppearanceTints,
  findCharacterBoneSockets,
  ModularCharacterAttachments,
} from '../entities/ModularCharacter';
import { buildAdventurerAnimationClips } from '../gameplay/character/HumanAnimationClips';
import { retargetMixamoToVrm } from '../gameplay/character/VrmMixamoRetargeter';
import { MASTER_CARD_CATALOG } from '../core/cards';
import { COMBAT_STYLE_LIST } from '../core/combatStyles';
import type { PlayerDeckState } from '../core/playerDeckStore';
import {
  setSoulboundCard,
  clearSoulboundCard,
  setCombatStyle,
} from '../core/playerDeckStore';
import type { CombatStyleId } from '../core/combatStyles';

interface CharacterCustomizerModalProps {
  isOpen: boolean;
  isStartScreen: boolean;
  config: CharacterAppearanceConfig;
  onChange: (next: CharacterAppearanceConfig) => void;
  onConfirm: () => void;
  /** Optional deck state for Combat Style & Soul-Bound selection on start screen. */
  deckState?: PlayerDeckState;
  onDeckStateChange?: (next: PlayerDeckState) => void;
}

function CharacterTurntablePreview({
  config,
}: {
  config: CharacterAppearanceConfig;
}) {
  const modelUrl = BASE_MODEL_URLS[config.baseModelId];
  const { scene } = useGLTF(modelUrl);
  const mixamoGltf = useGLTF('/models/animations_mixamo.glb');
  const groupRef = useRef<THREE.Group>(null);

  const { cloned, scale, offsetY, sockets, isVrmModel, mixer } = useMemo(() => {
    const c = cloneSkinned(scene);
    c.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(c);
    const size = new THREE.Vector3();
    box.getSize(size);
    const s = size.y > 0.01 ? 1.82 / size.y : 1;
    const oy = isFinite(box.min.y) ? -box.min.y * s : 0;
    const sock = findCharacterBoneSockets(c);
    const vrm = Boolean(c.getObjectByName('J_Bip_C_Hips'));

    // Clone materials on preview instance so tinting never mutates cached GLTF materials
    c.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const clonedMats = mats.map((m) => (m ? m.clone() : m));
        mesh.material = Array.isArray(mesh.material) ? clonedMats : clonedMats[0];
      }
    });

    const m = new THREE.AnimationMixer(c);
    const mocap = retargetMixamoToVrm(c, mixamoGltf.scene, mixamoGltf.animations);
    const fallback = buildAdventurerAnimationClips(c);
    const idleClip =
      mocap.find((clip) => clip.name === 'Idle') ??
      fallback.find((clip) => clip.name === 'Idle');
    if (idleClip) {
      const action = m.clipAction(idleClip);
      action.setLoop(THREE.LoopRepeat, Infinity).play();
    }

    return { cloned: c, scale: s, offsetY: oy, sockets: sock, isVrmModel: vrm, mixer: m };
  }, [scene, mixamoGltf]);

  useEffect(() => {
    applyAppearanceTints(cloned, config);
  }, [cloned, config]);

  useEffect(() => {
    return () => {
      mixer.stopAllAction();
    };
  }, [mixer]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    mixer.update(dt);
    if (groupRef.current) {
      groupRef.current.rotation.y += dt * 0.55;
    }
  });

  return (
    <group ref={groupRef} position={[0, -0.95, 0]}>
      <group
        position={[0, offsetY, 0]}
        rotation={[0, isVrmModel ? Math.PI : 0, 0]}
        scale={scale}
      >
        <primitive object={cloned} />
      </group>
      <ModularCharacterAttachments
        sockets={sockets}
        config={config}
        handInvScale={1 / Math.max(0.01, scale)}
        showStaff={false}
      />
    </group>
  );
}

const COLOR_SWATCHES: Array<{ key: keyof CharacterAppearanceConfig['colors']; label: string }> = [
  { key: 'clothing', label: 'Outfit Tint' },
  { key: 'hair', label: 'Hair Tint' },
  { key: 'eyes', label: 'Eye Iris' },
];

export const CharacterCustomizerModal: React.FC<CharacterCustomizerModalProps> = ({
  isOpen,
  isStartScreen,
  config,
  onChange,
  onConfirm,
  deckState,
  onDeckStateChange,
}) => {
  const [activeTab, setActiveTab] = useState<'appearance' | 'identity'>('appearance');

  if (!isOpen) return null;

  const updateColor = (key: keyof CharacterAppearanceConfig['colors'], value: string) => {
    onChange({
      ...config,
      colors: { ...config.colors, [key]: value },
    });
  };

  const soulboundCount = deckState
    ? deckState.soulboundCardIds.filter(Boolean).length
    : 0;

  const handleToggleSoulbound = (cardId: string) => {
    if (!deckState || !onDeckStateChange) return;
    const owned = deckState.ownedCards[cardId];
    if (owned?.isSoulbound) {
      onDeckStateChange(clearSoulboundCard(deckState, cardId));
    } else {
      const result = setSoulboundCard(deckState, cardId);
      if (result.success) onDeckStateChange(result.state);
    }
  };

  const handleSetCombatStyle = (styleId: CombatStyleId) => {
    if (!deckState || !onDeckStateChange) return;
    onDeckStateChange(setCombatStyle(deckState, styleId));
  };

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 120,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: isStartScreen
          ? 'radial-gradient(ellipse at 50% 45%, rgba(28, 20, 48, 0.82), rgba(7, 9, 18, 0.96))'
          : 'rgba(6, 8, 16, 0.82)',
        backdropFilter: 'blur(10px)',
        padding: '20px',
        pointerEvents: 'auto',
      }}
    >
      <div
        style={{
          width: 'min(920px, 95vw)',
          maxHeight: '90vh',
          display: 'grid',
          gridTemplateColumns: 'minmax(260px, 1fr) minmax(320px, 1.25fr)',
          gap: '20px',
          background: 'linear-gradient(165deg, rgba(18, 20, 36, 0.96), rgba(10, 12, 22, 0.98))',
          border: '1.5px solid rgba(212, 176, 96, 0.45)',
          borderRadius: '14px',
          padding: '22px',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.72)',
          color: '#f1f5f9',
          overflowY: 'auto',
        }}
      >
        {/* Left: Live 3D Turntable Preview */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            background: 'radial-gradient(circle at 50% 45%, rgba(56, 38, 86, 0.45), rgba(8, 10, 18, 0.9))',
            border: '1px solid rgba(212, 176, 96, 0.28)',
            borderRadius: '10px',
            minHeight: '340px',
            overflow: 'hidden',
            position: 'relative',
          }}
        >
          <div
            style={{
              position: 'absolute',
              top: 10,
              left: 12,
              zIndex: 2,
              fontSize: '12px',
              fontWeight: 700,
              color: '#fde68a',
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
            }}
          >
            {config.playerName.trim() || 'Hunter'}
          </div>
          <Canvas camera={{ position: [0, 0.4, 3.1], fov: 42 }}>
            <ambientLight intensity={0.75} />
            <directionalLight position={[4, 6, 5]} intensity={1.8} color="#ffd9a0" />
            <Environment resolution={128}>
              <Lightformer form="rect" intensity={1.6} color="#fff2d6" position={[0, 6, 4]} scale={[10, 10, 1]} />
            </Environment>
            <Suspense fallback={null}>
              <CharacterTurntablePreview config={config} />
            </Suspense>
          </Canvas>
        </div>

        {/* Right: Name, Parts & Color Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: '#fde68a', letterSpacing: '0.04em' }}>
              {isStartScreen ? 'GREED ISLAND — CHARACTER SETUP' : 'CHARACTER SETTINGS'}
            </div>
            <div style={{ fontSize: '12px', color: '#94a3b8', marginTop: '2px' }}>
              Customize your hunter name, modular gear, and appearance.
            </div>
          </div>

          {/* Player Name */}
          <label style={{ display: 'flex', flexDirection: 'column', gap: '5px', fontSize: '12px', fontWeight: 600, color: '#cbd5e1' }}>
            Hunter Name
            <input
              type="text"
              maxLength={20}
              value={config.playerName}
              onChange={(e) => onChange({ ...config, playerName: e.target.value })}
              placeholder="Enter your name..."
              style={{
                padding: '9px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(212, 176, 96, 0.4)',
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#f8fafc',
                fontSize: '14px',
                fontWeight: 600,
                outline: 'none',
              }}
            />
          </label>

          {/* Tab Bar: Appearance | Combat Identity */}
          <div style={{ display: 'flex', gap: '6px', borderBottom: '1px solid rgba(212,176,96,0.2)', paddingBottom: '6px' }}>
            {(['appearance', 'identity'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                style={{
                  padding: '5px 14px',
                  borderRadius: '8px 8px 0 0',
                  border: 'none',
                  background: activeTab === tab ? 'rgba(212,176,96,0.18)' : 'transparent',
                  color: activeTab === tab ? '#fde68a' : '#94a3b8',
                  fontSize: '11px',
                  fontWeight: 700,
                  letterSpacing: '0.07em',
                  textTransform: 'uppercase',
                  cursor: 'pointer',
                  borderBottom: activeTab === tab ? '2px solid #fbbf24' : '2px solid transparent',
                }}
              >
                {tab === 'appearance' ? '✦ Appearance' : '⚔ Combat Identity'}
              </button>
            ))}
          </div>

          {activeTab === 'appearance' && (
            <>
              {/* Swappable Character Model & Modular Options */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#cbd5e1', gridColumn: '1 / -1' }}>
                  Character Model
                  <select
                    value={config.baseModelId}
                    onChange={(e) => onChange({ ...config, baseModelId: e.target.value as CharacterAppearanceConfig['baseModelId'] })}
                    style={selectStyle}
                  >
                    {BASE_MODEL_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#cbd5e1' }}>
                  Outfit Style
                  <select
                    value={config.outfitId}
                    onChange={(e) => onChange({ ...config, outfitId: e.target.value as CharacterAppearanceConfig['outfitId'] })}
                    style={selectStyle}
                  >
                    {OUTFIT_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#cbd5e1' }}>
                  Boots
                  <select
                    value={config.bootsId}
                    onChange={(e) => onChange({ ...config, bootsId: e.target.value as CharacterAppearanceConfig['bootsId'] })}
                    style={selectStyle}
                  >
                    {BOOTS_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Dynamic Color Tinting */}
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', paddingTop: '4px' }}>
                {COLOR_SWATCHES.map(({ key, label }) => (
                  <label
                    key={key}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '11px',
                      color: '#cbd5e1',
                      background: 'rgba(15, 23, 42, 0.7)',
                      padding: '5px 9px',
                      borderRadius: '8px',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="color"
                      value={config.colors[key]}
                      onChange={(e) => updateColor(key, e.target.value)}
                      style={{ width: '20px', height: '20px', border: 'none', background: 'none', cursor: 'pointer', padding: 0 }}
                    />
                    {label}
                  </label>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      outfitId: 'default',
                      bootsId: 'default',
                      colors: { ...DEFAULT_CHARACTER_CONFIG.colors },
                    })
                  }
                  style={{
                    padding: '6px 10px',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.25)',
                    background: 'rgba(15, 23, 42, 0.7)',
                    color: '#94a3b8',
                    fontSize: '11px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Reset Original
                </button>
              </div>
            </>
          )}

          {activeTab === 'identity' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', overflowY: 'auto', maxHeight: '340px' }}>
              {/* ── Combat Style ───────────────────────────────────────────── */}
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, color: '#fde68a', letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: '8px' }}>
                  Combat Style
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  {COMBAT_STYLE_LIST.map((style) => {
                    const isSelected = deckState?.combatStyle === style.id;
                    return (
                      <button
                        key={style.id}
                        type="button"
                        onClick={() => handleSetCombatStyle(style.id)}
                        style={{
                          padding: '10px 10px 8px',
                          borderRadius: '10px',
                          border: `1.5px solid ${isSelected ? style.accentColor : 'rgba(148,163,184,0.2)'}`,
                          background: isSelected
                            ? `linear-gradient(135deg, ${style.accentColor}22, rgba(10,12,22,0.95))`
                            : 'rgba(15,23,42,0.75)',
                          color: '#f1f5f9',
                          cursor: 'pointer',
                          textAlign: 'left',
                          boxShadow: isSelected ? `0 0 12px ${style.accentColor}44` : 'none',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <div style={{ fontSize: '18px', marginBottom: '2px' }}>{style.iconEmoji}</div>
                        <div style={{ fontSize: '12px', fontWeight: 800, color: isSelected ? style.accentColor : '#e2e8f0' }}>
                          {style.name}
                        </div>
                        <div style={{ fontSize: '10px', color: '#94a3b8', marginTop: '2px', lineHeight: 1.4 }}>
                          {style.tagline}
                        </div>
                        <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '1px' }}>
                          <div style={{ fontSize: '9px', color: '#64748b' }}>HP {style.baseHp} · ATK×{style.physicalAttack}</div>
                          <div style={{ fontSize: '9px', color: '#64748b' }}>MDEF {style.magicDefense} · CD-{style.cooldownHaste}%</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ── Soul-Bound Attribute Cards ─────────────────────────────── */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, color: '#fde68a', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                    Soul-Bound Attributes
                  </div>
                  <div style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    color: soulboundCount >= 3 ? '#fbbf24' : '#94a3b8',
                    background: soulboundCount >= 3 ? 'rgba(251,191,36,0.15)' : 'rgba(148,163,184,0.1)',
                    padding: '2px 8px',
                    borderRadius: '99px',
                    border: `1px solid ${soulboundCount >= 3 ? 'rgba(251,191,36,0.4)' : 'rgba(148,163,184,0.2)'}`,
                  }}>
                    {soulboundCount}/3 Bound
                  </div>
                </div>
                <div style={{ fontSize: '10px', color: '#64748b', marginBottom: '8px', lineHeight: 1.5 }}>
                  Choose 3 core attribute cards. Soul-bound cards are protected from drops, theft, and trades.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '6px' }}>
                  {MASTER_CARD_CATALOG.map((card) => {
                    const owned = deckState?.ownedCards[card.id];
                    const isBound = owned?.isSoulbound ?? false;
                    const canBind = !isBound && soulboundCount < 3;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        disabled={!canBind && !isBound}
                        onClick={() => handleToggleSoulbound(card.id)}
                        title={
                          isBound
                            ? 'Click to remove Soul-Bound status'
                            : soulboundCount >= 3
                              ? 'Soul-Bound slots full (3/3)'
                              : `Bind "${card.name}" as a Soul-Bound Attribute`
                        }
                        style={{
                          padding: '7px 9px',
                          borderRadius: '8px',
                          border: `1.5px solid ${isBound ? '#fbbf24' : 'rgba(148,163,184,0.2)'}`,
                          background: isBound
                            ? 'linear-gradient(135deg, rgba(251,191,36,0.15), rgba(10,12,22,0.9))'
                            : 'rgba(15,23,42,0.6)',
                          color: isBound ? '#fde68a' : !canBind ? '#475569' : '#cbd5e1',
                          cursor: canBind || isBound ? 'pointer' : 'not-allowed',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          textAlign: 'left',
                          fontSize: '10px',
                          fontWeight: 600,
                          opacity: !canBind && !isBound ? 0.5 : 1,
                          transition: 'all 0.15s ease',
                        }}
                      >
                        <span style={{ fontSize: '14px', flexShrink: 0 }}>{isBound ? '🔒' : '◇'}</span>
                        <div>
                          <div style={{ fontWeight: 700 }}>{card.name}</div>
                          <div style={{ fontSize: '9px', color: isBound ? '#fbbf24' : '#64748b' }}>
                            {card.category} · {card.rarity}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Confirm Button */}
          <button
            type="button"
            onClick={onConfirm}
            style={{
              marginTop: 'auto',
              padding: '12px 18px',
              borderRadius: '10px',
              border: '1.5px solid rgba(251, 191, 36, 0.7)',
              background: 'linear-gradient(135deg, #b45309, #d97706)',
              color: '#fefce8',
              fontSize: '14px',
              fontWeight: 800,
              letterSpacing: '0.06em',
              cursor: 'pointer',
              boxShadow: '0 6px 20px rgba(217, 119, 6, 0.35)',
            }}
          >
            {isStartScreen ? '✦ ENTER GREED ISLAND' : '✦ SAVE & RESUME'}
          </button>
        </div>
      </div>
    </div>
  );
};

const selectStyle: React.CSSProperties = {
  padding: '8px 10px',
  borderRadius: '8px',
  border: '1px solid rgba(212, 176, 96, 0.32)',
  background: 'rgba(15, 23, 42, 0.85)',
  color: '#f8fafc',
  fontSize: '12px',
  fontWeight: 600,
};
