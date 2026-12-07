import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  GREED_CARD_MAP,
  GreedCardId,
  RANK_COLORS,
} from '../../game/cardsCatalog';
import { getIslandWorldSecrets } from '../../game/worldSecrets';
import { WorldCardDropEvent } from './IslandCombatSystem';
import { CAMPFIRE_OUTPOST_POS, LANDMARK_SPIRE_POS } from '../../world/islandEnvironment';
import { getPhotorealGroundHeight } from '../../world/photorealWorld';
import { playSpellCastSound } from '../../gameplay/combat/CombatAudio';
import { PlacedGLB } from '../InstancedGLB';

export interface NearbyInteractPrompt {
  kind: 'campfire' | 'brazier';
  label: string;
  brazierIndex?: 0 | 1 | 2;
}

export interface GlideTrialStatus {
  active: boolean;
  ringsCleared: number;
  totalRings: number;
  elapsedSec: number;
}

interface IslandActivitiesProps {
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  claimedCaches: Record<string, boolean>;
  litBraziers: [boolean, boolean, boolean];
  dynamicDrops: WorldCardDropEvent[];
  spiritSightActive: boolean;
  onCollectCache: (cacheId: string, cardId: GreedCardId) => void;
  onCollectDynamicDrop: (dropId: string, cardId: GreedCardId) => void;
  onNearbyPromptChange: (prompt: NearbyInteractPrompt | null) => void;
  onGlideTrialStatusChange: (status: GlideTrialStatus | null) => void;
  onGlideTrialCompleted: (elapsedSec: number) => void;
}

/** Synthesizes a crisp glowing holographic Greed Island card face texture for 3D floating drops. */
function createFloatingCardTexture(rank: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 224;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 160, 224);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.5, '#1e293b');
  grad.addColorStop(1, '#090d16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 160, 224);

  // Outer glowing ornate frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 144, 208);

  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 124, 188);

  // Central arcane diamond emblem
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(80, 56);
  ctx.lineTo(124, 112);
  ctx.lineTo(80, 168);
  ctx.lineTo(36, 112);
  ctx.closePath();
  ctx.fill();

  // Rank letter
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(rank, 80, 114);

  ctx.fillStyle = accent;
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('GREED CARD', 80, 192);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Spinning 3D Holographic Greed Island Card Mesh with Rarity Sky-Beam Pillar (Zero Primitives: Plane + Ring). */
function FloatingWorldCard({
  cardId,
  x,
  y,
  z,
  boostBeam,
}: {
  cardId: GreedCardId;
  x: number;
  y: number;
  z: number;
  boostBeam: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const def = GREED_CARD_MAP.get(cardId);
  const accent = def ? RANK_COLORS[def.rank] : '#38bdf8';

  const cardTexture = useMemo(
    () => createFloatingCardTexture(def?.rank ?? 'A', accent),
    [def?.rank, accent]
  );

  useEffect(() => {
    return () => {
      cardTexture.dispose();
    };
  }, [cardTexture]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.rotation.y = t * 2.1 + x * 0.2;
      groupRef.current.position.y = y + Math.sin(t * 2.8 + z) * 0.26;
    }
  });

  const beamHeight = boostBeam ? 36 : 11;

  return (
    <group>
      {/* Spinning Holographic Card Plane */}
      <group ref={groupRef} position={[x, y, z]}>
        <mesh>
          <planeGeometry args={[0.88, 1.24]} />
          <meshBasicMaterial
            map={cardTexture}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Crossed Additive Rarity Light Beam Pillar */}
      <group position={[x, y + beamHeight * 0.42, z]}>
        <mesh>
          <planeGeometry args={[boostBeam ? 1.5 : 0.72, beamHeight]} />
          <meshBasicMaterial
            color={accent}
            transparent
            opacity={boostBeam ? 0.34 : 0.22}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
        <mesh rotation={[0, Math.PI * 0.5, 0]}>
          <planeGeometry args={[boostBeam ? 1.5 : 0.72, beamHeight]} />
          <meshBasicMaterial
            color={accent}
            transparent
            opacity={boostBeam ? 0.34 : 0.22}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Ground Glow Ring */}
      <mesh position={[x, y - 0.95, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.75, 1.15, 32]} />
        <meshBasicMaterial
          color={accent}
          transparent
          opacity={0.75}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/**
 * IslandActivities.tsx
 *
 * Drives the addictive exploration & discovery layer on the island:
 *  - Magnetic 3D World Card Caches & Enemy Card Drops ("BOOK!" collection)
 *  - 3 Ancient Temple Rune Braziers puzzle (lighting all 3 unseals the Spiritheart Boss!)
 *  - 6-Ring Sky-Glide Speedrun Trial off the Emerald Overlook Bluff over the Waterfall
 *  - Cozy Campfire Outpost Rest / Fusion proximity trigger
 */
export function IslandActivities({
  playerPosRef,
  claimedCaches,
  litBraziers,
  dynamicDrops,
  spiritSightActive,
  onCollectCache,
  onCollectDynamicDrop,
  onNearbyPromptChange,
  onGlideTrialStatusChange,
  onGlideTrialCompleted,
}: IslandActivitiesProps) {
  const secrets = useMemo(() => getIslandWorldSecrets(), []);
  const spireTopY = useMemo(
    () => getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z) + 27,
    []
  );

  // Glide Trial runtime state (refs for 60fps zero-alloc checks + light state for ring colors)
  const trialRef = useRef<{ active: boolean; nextRing: number; startSec: number }>({
    active: false,
    nextRing: 0,
    startSec: 0,
  });
  const [activeRingIdx, setActiveRingIdx] = useState<number>(0);
  const lastPromptKeyRef = useRef<string>('');
  const hudAccumRef = useRef(0);

  useFrame(({ clock }, delta) => {
    const p = playerPosRef.current;
    const t = clock.getElapsedTime();

    // 1. Magnetic Card Pickup Check (Static Secret Caches + Dynamic Enemy Drops)
    for (let i = 0; i < secrets.caches.length; i++) {
      const c = secrets.caches[i];
      if (claimedCaches[c.id]) continue;
      const dist = Math.hypot(p.x - c.x, p.y + 0.9 - c.y, p.z - c.z);
      if (dist <= 3.1) {
        playSpellCastSound('shield');
        onCollectCache(c.id, c.cardId);
      }
    }

    for (let i = 0; i < dynamicDrops.length; i++) {
      const d = dynamicDrops[i];
      const dist = Math.hypot(p.x - d.x, p.y + 0.9 - d.y, p.z - d.z);
      if (dist <= 3.5) {
        playSpellCastSound('shield');
        onCollectDynamicDrop(d.id, d.cardId);
      }
    }

    // 2. Sky-Ring Glide Trial Detection
    const tr = trialRef.current;
    const curRing = secrets.glideRings[tr.nextRing];
    if (curRing) {
      const dRing = Math.hypot(p.x - curRing.x, p.y + 1.0 - curRing.y, p.z - curRing.z);
      if (dRing <= curRing.radius + 1.2) {
        playSpellCastSound('dash');
        if (!tr.active) {
          tr.active = true;
          tr.startSec = t;
          tr.nextRing = 1;
          setActiveRingIdx(1);
        } else if (tr.nextRing + 1 >= secrets.glideRings.length) {
          const elapsed = t - tr.startSec;
          tr.active = false;
          tr.nextRing = 0;
          setActiveRingIdx(0);
          onGlideTrialStatusChange(null);
          onGlideTrialCompleted(elapsed);
        } else {
          tr.nextRing += 1;
          setActiveRingIdx(tr.nextRing);
        }
      }
    }
    // Auto-reset trial if elapsed exceeds 45s
    if (tr.active && t - tr.startSec > 45) {
      tr.active = false;
      tr.nextRing = 0;
      setActiveRingIdx(0);
      onGlideTrialStatusChange(null);
    }

    // 3. Throttled Nearby Interaction Prompt & Glide Trial Timer Sync
    hudAccumRef.current += delta;
    if (hudAccumRef.current >= 0.12) {
      hudAccumRef.current = 0;

      if (tr.active) {
        onGlideTrialStatusChange({
          active: true,
          ringsCleared: tr.nextRing,
          totalRings: secrets.glideRings.length,
          elapsedSec: t - tr.startSec,
        });
      }

      let nextPrompt: NearbyInteractPrompt | null = null;
      if (Math.hypot(p.x - CAMPFIRE_OUTPOST_POS.x, p.z - CAMPFIRE_OUTPOST_POS.z) <= 5.8) {
        nextPrompt = {
          kind: 'campfire',
          label: '[E] Campfire — Rest (Full HP/Nen) & Card Fusion',
        };
      } else {
        for (const b of secrets.braziers) {
          if (litBraziers[b.index]) continue;
          if (Math.hypot(p.x - b.x, p.z - b.z) <= 4.6) {
            nextPrompt = {
              kind: 'brazier',
              label: `[E] Awaken ${b.name} (${litBraziers.filter(Boolean).length}/3)`,
              brazierIndex: b.index,
            };
            break;
          }
        }
      }

      const key = nextPrompt ? `${nextPrompt.kind}_${nextPrompt.brazierIndex ?? ''}` : '';
      if (key !== lastPromptKeyRef.current) {
        lastPromptKeyRef.current = key;
        onNearbyPromptChange(nextPrompt);
      }
    }
  });

  return (
    <group name="island-activities">
      {/* Unclaimed Static Island Secret Card Caches */}
      {secrets.caches.map((cache) =>
        claimedCaches[cache.id] ? null : (
          <FloatingWorldCard
            key={cache.id}
            cardId={cache.cardId}
            x={cache.x}
            y={cache.y}
            z={cache.z}
            boostBeam={spiritSightActive}
          />
        )
      )}

      {/* Dynamic World Card Drops popped by defeated monsters & elites */}
      {dynamicDrops.map((drop) => (
        <FloatingWorldCard
          key={drop.id}
          cardId={drop.cardId}
          x={drop.x}
          y={drop.y}
          z={drop.z}
          boostBeam
        />
      ))}

      {/* 3 Ancient Temple Awakening Braziers */}
      {secrets.braziers.map((b) => {
        const isLit = litBraziers[b.index];
        return (
          <group key={b.name} position={[b.x, b.y, b.z]}>
            <PlacedGLB
              url="/models/landmarks/Candelabrum_tall.glb"
              targetHeight={2.8}
              castShadow={false}
            />
            <mesh position={[0, 0.14, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[1.1, 1.5, 28]} />
              <meshBasicMaterial
                color={isLit ? '#34d399' : '#fbbf24'}
                transparent
                opacity={isLit ? 0.85 : 0.45}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            {isLit && (
              <>
                <pointLight position={[0, 3.1, 0]} color="#34d399" intensity={16} distance={20} decay={1.8} />
                {/* Glowing emerald awakening beam shooting straight toward the Spiritheart Spire! */}
                <mesh position={[0, (spireTopY - b.y) * 0.4, 0]}>
                  <planeGeometry args={[0.75, Math.max(12, spireTopY - b.y)]} />
                  <meshBasicMaterial
                    color="#5eead4"
                    transparent
                    opacity={0.32}
                    blending={THREE.AdditiveBlending}
                    depthWrite={false}
                    side={THREE.DoubleSide}
                    toneMapped={false}
                  />
                </mesh>
              </>
            )}
          </group>
        );
      })}

      {/* 6 Floating Sky-Glide Wind Rings over the Emerald Cascade Waterfall & River */}
      {secrets.glideRings.map((ring) => {
        const isNext = ring.index === activeRingIdx;
        const isCleared = ring.index < activeRingIdx;
        const col = isNext ? '#fde047' : isCleared ? '#34d399' : '#38bdf8';
        return (
          <group
            key={`glide-ring-${ring.index}`}
            position={[ring.x, ring.y, ring.z]}
            rotation={[0, ring.yaw, 0]}
          >
            <mesh>
              <ringGeometry args={[ring.radius - 0.42, ring.radius, 36]} />
              <meshBasicMaterial
                color={col}
                transparent
                opacity={isNext ? 0.92 : isCleared ? 0.25 : 0.45}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
