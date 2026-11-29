/**
 * CharacterCustomizerModal.tsx
 * Start Screen & In-Game Settings UI for entering the player's name,
 * previewing the rigged 3D character, swapping .glb cosmetics, and tinting colors.
 */

import React, { Suspense, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import {
  BASE_MODEL_URLS,
  BOOTS_OPTIONS,
  CharacterAppearanceConfig,
  HAIR_OPTIONS,
  OUTFIT_OPTIONS,
  STAFF_OPTIONS,
} from '../core/characterConfig';
import {
  applyAppearanceTints,
  findCharacterBoneSockets,
  ModularCharacterAttachments,
} from '../entities/ModularCharacter';

interface CharacterCustomizerModalProps {
  isOpen: boolean;
  isStartScreen: boolean;
  config: CharacterAppearanceConfig;
  onChange: (next: CharacterAppearanceConfig) => void;
  onConfirm: () => void;
}

function CharacterTurntablePreview({ config }: { config: CharacterAppearanceConfig }) {
  const modelUrl = BASE_MODEL_URLS[config.baseModelId];
  const { scene } = useGLTF(modelUrl);
  const groupRef = useRef<THREE.Group>(null);

  const { cloned, scale, offsetY, sockets } = useMemo(() => {
    const c = cloneSkinned(scene);
    c.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(c);
    const size = new THREE.Vector3();
    box.getSize(size);
    const s = size.y > 0.01 ? 1.85 / size.y : 1;
    const oy = isFinite(box.min.y) ? -box.min.y * s : 0;
    const sock = findCharacterBoneSockets(c);
    return { cloned: c, scale: s, offsetY: oy, sockets: sock };
  }, [scene]);

  useMemo(() => {
    applyAppearanceTints(cloned, config);
  }, [cloned, config]);

  useFrame((_, delta) => {
    if (groupRef.current) {
      groupRef.current.rotation.y += Math.min(delta, 0.05) * 0.55;
    }
  });

  return (
    <group ref={groupRef} position={[0, -0.95, 0]}>
      <group position={[0, offsetY, 0]} scale={scale}>
        <primitive object={cloned} />
      </group>
      <ModularCharacterAttachments
        sockets={sockets}
        config={config}
        handInvScale={1 / Math.max(0.01, scale)}
        showStaff
      />
    </group>
  );
}

const COLOR_SWATCHES: Array<{ key: keyof CharacterAppearanceConfig['colors']; label: string }> = [
  { key: 'clothing', label: 'Outfit' },
  { key: 'hair', label: 'Hair' },
  { key: 'eyes', label: 'Eyes' },
  { key: 'lips', label: 'Lips' },
  { key: 'staffOrb', label: 'Staff Orb' },
];

export const CharacterCustomizerModal: React.FC<CharacterCustomizerModalProps> = ({
  isOpen,
  isStartScreen,
  config,
  onChange,
  onConfirm,
}) => {
  if (!isOpen) return null;

  const updateColor = (key: keyof CharacterAppearanceConfig['colors'], value: string) => {
    onChange({
      ...config,
      colors: { ...config.colors, [key]: value },
    });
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

          {/* Swappable Modular Parts */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#cbd5e1' }}>
              Head / Hair
              <select
                value={config.hairId}
                onChange={(e) => onChange({ ...config, hairId: e.target.value as CharacterAppearanceConfig['hairId'] })}
                style={selectStyle}
              >
                {HAIR_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#cbd5e1' }}>
              Outfit / Suit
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

            <label style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px', color: '#cbd5e1' }}>
              Magic Staff
              <select
                value={config.staffId}
                onChange={(e) => onChange({ ...config, staffId: e.target.value as CharacterAppearanceConfig['staffId'] })}
                style={selectStyle}
              >
                {STAFF_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>{o.label}</option>
                ))}
              </select>
            </label>
          </div>

          {/* Dynamic Color Tinting */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', paddingTop: '4px' }}>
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
          </div>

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
