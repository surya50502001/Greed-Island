import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  GREED_CARD_MAP,
  GreedCardId,
  RANK_COLORS,
} from '../../game/cardsCatalog';
import { getIslandWorldSecrets, SpiritWispSpec } from '../../game/worldSecrets';
import { LostPocketBeacon } from '../../game/gameStore';
import { WorldCardDropEvent } from './IslandCombatSystem';
import { CAMPFIRE_OUTPOST_POS, LANDMARK_SPIRE_POS } from '../../world/islandEnvironment';
import { getPhotorealGroundHeight } from '../../world/photorealWorld';
import { playSpellCastSound } from '../../gameplay/combat/CombatAudio';
import { playCardBookFanfare } from '../../game/islandAudio';
import { PlacedGLB } from '../InstancedGLB';

export interface NearbyInteractPrompt {
  kind: 'campfire' | 'brazier' | 'trial_shrine';
  label: string;
  brazierIndex?: 0 | 1 | 2;
  trialKind?: 'combat_wave' | 'no_hit_duel';
  shrineX?: number;
  shrineZ?: number;
}

export interface GlideTrialStatus {
  active: boolean;
  ringsCleared: number;
  totalRings: number;
  elapsedSec: number;
}

interface SuctionCardFlight {
  id: string;
  cardId: GreedCardId;
  startX: number;
  startY: number;
  startZ: number;
  age: number;
  duration: number;
}

interface IslandActivitiesProps {
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  claimedCaches: Record<string, boolean>;
  rescuedWisps: Record<string, boolean>;
  litBraziers: [boolean, boolean, boolean];
  lostPocketBeacon: LostPocketBeacon | null;
  unsealedPocketCount: number;
  dynamicDrops: WorldCardDropEvent[];
  spiritSightActive: boolean;
  onCollectCache: (cacheId: string, cardId: GreedCardId) => void;
  onCollectDynamicDrop: (dropId: string, cardId: GreedCardId) => void;
  onReclaimLostBeacon: () => void;
  onRescueWisp: (wispId: string, wispName: string) => void;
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

  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 144, 208);

  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 124, 188);

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(80, 56);
  ctx.lineTo(124, 112);
  ctx.lineTo(80, 168);
  ctx.lineTo(36, 112);
  ctx.closePath();
  ctx.fill();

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

/** Soft radial glow texture for Spirit Wisps & BOOK! suction sparkles. */
function createWispGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(48, 48, 4, 48, 48, 46);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.32, 'rgba(94, 234, 212, 0.92)');
  g.addColorStop(0.68, 'rgba(56, 189, 248, 0.35)');
  g.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 96, 96);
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
      <group ref={groupRef} position={[x, y, z]}>
        <mesh>
          <planeGeometry args={[0.88, 1.24]} />
          <meshBasicMaterial map={cardTexture} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>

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

/** Iconic "BOOK!" spiral suction card flying into the player's Grimoire upon pickup! */
function BookSuctionCardVisual({
  flight,
  playerPosRef,
  onDone,
}: {
  flight: SuctionCardFlight;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  onDone: (id: string) => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const ageRef = useRef(0);
  const doneRef = useRef(false);
  const def = GREED_CARD_MAP.get(flight.cardId);
  const accent = def ? RANK_COLORS[def.rank] : '#fde047';
  const cardTexture = useMemo(
    () => createFloatingCardTexture(def?.rank ?? 'A', accent),
    [def?.rank, accent]
  );

  useEffect(() => {
    return () => cardTexture.dispose();
  }, [cardTexture]);

  useFrame((_, delta) => {
    if (doneRef.current) return;
    ageRef.current += Math.min(delta, 0.05);
    const t = Math.min(1, ageRef.current / flight.duration);
    const ease = t * t * (3 - 2 * t);
    const p = playerPosRef.current;

    if (meshRef.current) {
      const spiralR = (1 - ease) * 1.1;
      const spiralAng = t * Math.PI * 4.5;
      const arcLift = Math.sin(t * Math.PI) * 1.65;
      meshRef.current.position.set(
        THREE.MathUtils.lerp(flight.startX, p.x, ease) + Math.cos(spiralAng) * spiralR * t,
        THREE.MathUtils.lerp(flight.startY, p.y + 1.35, ease) + arcLift,
        THREE.MathUtils.lerp(flight.startZ, p.z, ease) + Math.sin(spiralAng) * spiralR * t
      );
      meshRef.current.rotation.set(t * 2.5, t * 14.0, t * 1.8);
      const scale = Math.max(0.08, 1.0 - ease * 0.85);
      meshRef.current.scale.setScalar(scale);
    }

    if (t >= 1) {
      doneRef.current = true;
      onDone(flight.id);
    }
  });

  return (
    <mesh ref={meshRef} position={[flight.startX, flight.startY, flight.startZ]}>
      <planeGeometry args={[0.92, 1.28]} />
      <meshBasicMaterial map={cardTexture} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

/** Guiding Ethereal Forest Spirit Wisp that beckons players toward nearby hidden cards! */
function SpiritWispNode({
  wisp,
  wispTexture,
  playerPosRef,
}: {
  wisp: SpiritWispSpec;
  wispTexture: THREE.CanvasTexture;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const spriteRef = useRef<THREE.Sprite>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const p = playerPosRef.current;
    const dist = Math.hypot(p.x - wisp.x, p.z - wisp.z);
    // When player gets within 14m, wisp playfully darts partway toward its secret card target to point the way!
    const guidePull = Math.max(0, Math.min(1, (14 - dist) / 9)) * 0.16;
    const gx = THREE.MathUtils.lerp(wisp.x, wisp.guideTargetX, guidePull);
    const gz = THREE.MathUtils.lerp(wisp.z, wisp.guideTargetZ, guidePull);
    if (groupRef.current) {
      groupRef.current.position.set(
        gx + Math.cos(t * 1.7 + wisp.x) * 0.65,
        wisp.y + Math.sin(t * 2.6 + wisp.z) * 0.42,
        gz + Math.sin(t * 1.5 + wisp.z) * 0.65
      );
    }
    if (spriteRef.current) {
      const pulse = 1.65 + Math.sin(t * 5.2 + wisp.x) * 0.25;
      spriteRef.current.scale.set(pulse, pulse, 1);
    }
  });

  return (
    <group ref={groupRef} position={[wisp.x, wisp.y, wisp.z]}>
      <sprite ref={spriteRef} scale={[1.7, 1.7, 1]}>
        <spriteMaterial
          map={wispTexture}
          transparent
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </sprite>
      <pointLight color="#5eead4" intensity={6} distance={11} decay={2} />
    </group>
  );
}

/**
 * IslandActivities.tsx
 *
 * Drives the addictive exploration & discovery layer on the island:
 *  - Magnetic 3D World Card Caches & Enemy Card Drops with iconic "BOOK!" spiral suction animation
 *  - 3 Ancient Temple Rune Braziers puzzle + Spiritheart Spire sky-pillar awakening
 *  - 3 Repeatable Shrine Trials (Sky-Ring Glide, Whisperwood Combat Wave, Temple No-Hit Duel)
 *  - 5 Guiding Forest Spirit Wisps upgrading Campfire Sanctuary Blessing
 *  - Golden Lost Free-Pocket Recovery Beacon when falling with unsealed cards
 */
export function IslandActivities({
  playerPosRef,
  claimedCaches,
  rescuedWisps,
  litBraziers,
  lostPocketBeacon,
  unsealedPocketCount,
  dynamicDrops,
  spiritSightActive,
  onCollectCache,
  onCollectDynamicDrop,
  onReclaimLostBeacon,
  onRescueWisp,
  onNearbyPromptChange,
  onGlideTrialStatusChange,
  onGlideTrialCompleted,
}: IslandActivitiesProps) {
  const secrets = useMemo(() => getIslandWorldSecrets(), []);
  const spireTopY = useMemo(
    () => getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z) + 27,
    []
  );
  const wispTexture = useMemo(() => createWispGlowTexture(), []);
  useEffect(() => () => wispTexture.dispose(), [wispTexture]);

  const [suctionFlights, setSuctionFlights] = useState<SuctionCardFlight[]>([]);
  const trialRef = useRef<{ active: boolean; nextRing: number; startSec: number }>({
    active: false,
    nextRing: 0,
    startSec: 0,
  });
  const [activeRingIdx, setActiveRingIdx] = useState<number>(0);
  const lastPromptKeyRef = useRef<string>('');
  const hudAccumRef = useRef(0);
  const allBraziersLit = litBraziers[0] && litBraziers[1] && litBraziers[2];

  const launchSuction = (cardId: GreedCardId, sx: number, sy: number, sz: number) => {
    const def = GREED_CARD_MAP.get(cardId);
    playCardBookFanfare(def?.rank ?? 'A');
    setSuctionFlights((prev) => [
      ...prev.slice(-5),
      {
        id: `suction_${Date.now()}_${Math.random()}`,
        cardId,
        startX: sx,
        startY: sy,
        startZ: sz,
        age: 0,
        duration: 0.56,
      },
    ]);
  };

  useFrame(({ clock }, delta) => {
    const p = playerPosRef.current;
    const t = clock.getElapsedTime();

    // 1. Magnetic Card Pickup Check with "BOOK!" suction flight
    for (let i = 0; i < secrets.caches.length; i++) {
      const c = secrets.caches[i];
      if (claimedCaches[c.id]) continue;
      const dist = Math.hypot(p.x - c.x, p.y + 0.9 - c.y, p.z - c.z);
      if (dist <= 3.3) {
        launchSuction(c.cardId, c.x, c.y, c.z);
        onCollectCache(c.id, c.cardId);
      }
    }

    for (let i = 0; i < dynamicDrops.length; i++) {
      const d = dynamicDrops[i];
      const dist = Math.hypot(p.x - d.x, p.y + 0.9 - d.y, p.z - d.z);
      if (dist <= 3.7) {
        launchSuction(d.cardId, d.x, d.y, d.z);
        onCollectDynamicDrop(d.id, d.cardId);
      }
    }

    // 2. Reclaim Lost Free-Pocket Recovery Beacon
    if (lostPocketBeacon) {
      const dBeacon = Math.hypot(p.x - lostPocketBeacon.x, p.z - lostPocketBeacon.z);
      if (dBeacon <= 3.6) {
        playCardBookFanfare('S');
        onReclaimLostBeacon();
      }
    }

    // 3. Rescue Guiding Spirit Wisps
    for (let i = 0; i < secrets.spiritWisps.length; i++) {
      const w = secrets.spiritWisps[i];
      if (rescuedWisps[w.id]) continue;
      const dw = Math.hypot(p.x - w.x, p.z - w.z);
      if (dw <= 3.1) {
        playCardBookFanfare('B');
        onRescueWisp(w.id, w.name);
      }
    }

    // 4. Sky-Ring Glide Trial Detection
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
    if (tr.active && t - tr.startSec > 48) {
      tr.active = false;
      tr.nextRing = 0;
      setActiveRingIdx(0);
      onGlideTrialStatusChange(null);
    }

    // 5. Throttled Nearby Interaction Prompt & Glide Trial Timer Sync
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
          label:
            unsealedPocketCount > 0
              ? `[E] Campfire — SEAL ${unsealedPocketCount} Pocket Card${unsealedPocketCount > 1 ? 's' : ''}, Rest & Fusion!`
              : '[E] Campfire — Rest (Full HP/Nen) & Card Fusion',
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
        if (!nextPrompt) {
          for (const sh of secrets.trialShrines) {
            if (Math.hypot(p.x - sh.x, p.z - sh.z) <= 4.8) {
              nextPrompt = {
                kind: 'trial_shrine',
                label: `[E] Start ${sh.name}`,
                trialKind: sh.kind,
                shrineX: sh.x,
                shrineZ: sh.z,
              };
              break;
            }
          }
        }
      }

      const key = nextPrompt
        ? `${nextPrompt.kind}_${nextPrompt.brazierIndex ?? nextPrompt.trialKind ?? ''}_${unsealedPocketCount}`
        : '';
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

      {/* Active Iconic "BOOK!" Spiral Suction Cards flying into the Player's Grimoire */}
      {suctionFlights.map((flight) => (
        <BookSuctionCardVisual
          key={flight.id}
          flight={flight}
          playerPosRef={playerPosRef}
          onDone={(id) => setSuctionFlights((prev) => prev.filter((f) => f.id !== id))}
        />
      ))}

      {/* Fallen Hunter Golden Recovery Beacon for Unsealed Pocket Cards */}
      {lostPocketBeacon && (
        <group position={[lostPocketBeacon.x, lostPocketBeacon.y, lostPocketBeacon.z]}>
          <mesh position={[0, 18, 0]}>
            <planeGeometry args={[1.6, 36]} />
            <meshBasicMaterial
              color="#fbbf24"
              transparent
              opacity={0.45}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0, 18, 0]} rotation={[0, Math.PI * 0.5, 0]}>
            <planeGeometry args={[1.6, 36]} />
            <meshBasicMaterial
              color="#fbbf24"
              transparent
              opacity={0.45}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0, 0.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.4, 2.0, 32]} />
            <meshBasicMaterial
              color="#fde047"
              transparent
              opacity={0.85}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

      {/* 5 Guiding Forest Spirit Wisps */}
      {secrets.spiritWisps.map((wisp) =>
        rescuedWisps[wisp.id] ? null : (
          <SpiritWispNode
            key={wisp.id}
            wisp={wisp}
            wispTexture={wispTexture}
            playerPosRef={playerPosRef}
          />
        )
      )}

      {/* 2 Repeatable Combat / No-Hit Duel Shrine Pedestals */}
      {secrets.trialShrines.map((sh) => {
        const col = sh.kind === 'combat_wave' ? '#fb923c' : '#c084fc';
        return (
          <group key={sh.id} position={[sh.x, sh.y, sh.z]}>
            <PlacedGLB url="/models/landmarks/Column_Broken.glb" targetHeight={2.0} castShadow={false} />
            <PlacedGLB
              url="/models/landmarks/Crystal2.glb"
              position={[0, 2.0, 0]}
              targetHeight={1.6}
              castShadow={false}
            />
            <mesh position={[0, 0.16, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[1.4, 1.95, 32]} />
              <meshBasicMaterial
                color={col}
                transparent
                opacity={0.78}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            <pointLight position={[0, 2.6, 0]} color={col} intensity={10} distance={16} decay={2} />
          </group>
        );
      })}

      {/* 3 Ancient Temple Awakening Braziers */}
      {secrets.braziers.map((b) => {
        const isLit = litBraziers[b.index];
        return (
          <group key={b.name} position={[b.x, b.y, b.z]}>
            <PlacedGLB url="/models/landmarks/Candelabrum_tall.glb" targetHeight={2.8} castShadow={false} />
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

      {/* Monumental Awakened Spiritheart Spire Sky-Beam once all 3 Temple Braziers are lit! */}
      {allBraziersLit && (
        <group position={[LANDMARK_SPIRE_POS.x, spireTopY + 55, LANDMARK_SPIRE_POS.z]}>
          <mesh>
            <planeGeometry args={[4.2, 120]} />
            <meshBasicMaterial
              color="#5eead4"
              transparent
              opacity={0.36}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh rotation={[0, Math.PI * 0.5, 0]}>
            <planeGeometry args={[4.2, 120]} />
            <meshBasicMaterial
              color="#5eead4"
              transparent
              opacity={0.36}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </group>
      )}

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
