import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { PhotorealProceduralWorld } from './components/PhotorealProceduralWorld';
import { GreedIslandSanctuary } from './components/environment/GreedIslandSanctuary';
import {
  BossHudSnapshot,
  CombatTrialSnapshot,
  IslandCombatHandle,
  IslandCombatSystem,
  WorldCardDropEvent,
} from './components/game/IslandCombatSystem';
import {
  GlideTrialStatus,
  IslandActivities,
  NearbyInteractPrompt,
} from './components/game/IslandActivities';
import { CompassMarker, GameHUD } from './components/game/GameHUD';
import { CardBinderModal } from './components/game/CardBinderModal';
import { EnemyEntity } from './components/Enemies';
import {
  FloatingDamageEvent,
  Player,
  PlayerCombatBridge,
  PlayerTouchBridge,
} from './components/Player';
import { CombatVFX, CombatVFXHandle } from './components/CombatVFX';
import { ActiveDamageNumber } from './components/HUD';
import { MobileControls } from './components/MobileControls';
import { SceneErrorBoundary } from './components/SceneErrorBoundary';
import { WorldAtmosphere } from './systems/WorldAtmosphere';
import { CinematicPostProcessing } from './systems/CinematicPostProcessing';
import { PHOTOREAL_WORLD_PHYSICS } from './systems/worldPhysics';
import { getPhotorealGroundHeight } from './world/photorealWorld';
import {
  CAMPFIRE_OUTPOST_POS,
  ISLAND_OVERLOOK_SPAWN,
  TEMPLE_CENTER,
} from './world/islandEnvironment';
import {
  BASE_MODEL_URLS,
  CharacterAppearanceConfig,
  loadCharacterConfig,
} from './core/characterConfig';
import { useResolvedCharacterModelUrl } from './utils/resolveCharacterModelUrl';
import { GREED_CARD_MAP, GreedCardId } from './game/cardsCatalog';
import { useGreedIslandStore } from './game/gameStore';
import { getIslandWorldSecrets } from './game/worldSecrets';
import { playSpellCastSound } from './gameplay/combat/CombatAudio';
import {
  disposeIslandAmbience,
  playBossStingSound,
  playCardBookFanfare,
  updateIslandAmbience,
} from './game/islandAudio';

function wrapAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * App.tsx — Greed Island 2.0 (Lean, Addictive Action-Exploration & Card-Hunt Vertical Slice)
 *
 * Connects:
 *  - Emerald Sanctum cohesive PBR island (Waterfall + Secret Grotto, Multi-Span Bridge,
 *    Overgrown Ancient Temple, Spiritheart Spire Landmark, Hunter Campfire Outpost + Sparring Totem)
 *  - Skill-Driven Combat (Slow-Mo Perfect Dodge + Counter-Slash, Hit-Stop Perfect Parry + Venom Deflect,
 *    Earned Nen Gauge, Elemental Card Reactions, Multi-Phase Spiritheart Guardian Boss)
 *  - Authentic 20-Card Greed Island Binder, "BOOK!" Suction Drops, Free Pockets Campfire Extraction,
 *    3 Repeatable Shrine Trials with Medals, 5 Guiding Spirit Wisps, and Spatial Soundscape.
 */
export function App() {
  const {
    save,
    stats,
    bookToast,
    clearBookToast,
    collectCard,
    collectWildDropToPocket,
    sealPockets,
    dropPocketsAt,
    reclaimLostBeacon,
    rescueWisp,
    equipCard,
    fuseCards,
    lightBrazier,
    recordTrialClear,
    recordCombatStat,
  } = useGreedIslandStore();

  const [characterConfig] = useState<CharacterAppearanceConfig>(() => loadCharacterConfig());
  const resolvedPlayerModelUrl = useResolvedCharacterModelUrl(
    BASE_MODEL_URLS[characterConfig.baseModelId]
  );

  const [reducedEffects, setReducedEffects] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = window.localStorage.getItem('greed_island_reduced_fx');
    if (saved === '1' || saved === 'true') return true;
    if (saved === '0' || saved === 'false') return false;
    return (
      (window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
      /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)
    );
  });
  const toggleReducedEffects = useCallback(() => {
    setReducedEffects((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('greed_island_reduced_fx', next ? '1' : '0');
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  // Core Hunter Vitals & Earned Nen Economy
  const [hp, setHp] = useState(stats.maxHp);
  const [shieldHp, setShieldHp] = useState(0);
  const [nen, setNen] = useState(40);
  const [isFlying, setIsFlying] = useState(false);
  const [cooldowns, setCooldowns] = useState<Partial<Record<GreedCardId, number>>>({});
  const [aegisTimer, setAegisTimer] = useState(0);
  const [spiritSightTimer, setSpiritSightTimer] = useState(0);
  const [gamblersDiceTimer, setGamblersDiceTimer] = useState(0);
  const [shadowOverdriveTimer, setShadowOverdriveTimer] = useState(0);

  // UI, Juice & Discovery State
  const [isBinderOpen, setIsBinderOpen] = useState(false);
  const [binderInitialTab, setBinderInitialTab] = useState<'binder' | 'fusion'>('binder');
  const [nearbyPrompt, setNearbyPrompt] = useState<NearbyInteractPrompt | null>(null);
  const [bossHud, setBossHud] = useState<BossHudSnapshot | null>(null);
  const [glideTrial, setGlideTrial] = useState<GlideTrialStatus | null>(null);
  const [combatTrial, setCombatTrial] = useState<CombatTrialSnapshot | null>(null);
  const [dynamicDrops, setDynamicDrops] = useState<WorldCardDropEvent[]>([]);
  const [synergyFlags, setSynergyFlags] = useState({ galePrimed: false, ignitePrimed: false });
  const [counterSlashReady, setCounterSlashReady] = useState(false);
  const [screenFlash, setScreenFlash] = useState<'parry' | 'dodge' | null>(null);
  const [compassState, setCompassState] = useState<{ yaw: number; markers: CompassMarker[] }>({
    yaw: 0,
    markers: [],
  });
  const [combatPopup, setCombatPopup] = useState<{ text: string; color: string; id: number } | null>(null);
  const [damageNumbers, setDamageNumbers] = useState<ActiveDamageNumber[]>([]);
  const [objectiveHint, setObjectiveHint] = useState(
    'Walk forward along the stone trail for your first Card or test the Campfire Sparring Totem!'
  );
  const [, setIsTouchVisible] = useState(false);
  const [, setPointerLocked] = useState(false);

  // Live Refs shared between Player, Combat & Activities (zero-alloc 60fps loop)
  const initialSpawn = useMemo(
    () => ({
      x: ISLAND_OVERLOOK_SPAWN.x,
      y: getPhotorealGroundHeight(ISLAND_OVERLOOK_SPAWN.x, ISLAND_OVERLOOK_SPAWN.z),
      z: ISLAND_OVERLOOK_SPAWN.z,
    }),
    []
  );
  const playerPosRef = useRef<THREE.Vector3>(
    new THREE.Vector3(initialSpawn.x, initialSpawn.y, initialSpawn.z)
  );
  const playerYawRef = useRef<number>(0);
  const enemiesRef = useRef<EnemyEntity[]>([]);
  const combatBridgeRef = useRef<PlayerCombatBridge | null>(null);
  const touchBridgeRef = useRef<PlayerTouchBridge | null>(null);
  const vfxRef = useRef<CombatVFXHandle | null>(null);
  const combatSysRef = useRef<IslandCombatHandle | null>(null);

  // Perfect Parry & Perfect Dodge timing refs
  const isBlockingRef = useRef(false);
  const blockHoldSecRef = useRef(0);
  const isDodgingRef = useRef(false);
  const dodgeTimerRef = useRef(0);
  const dmgIdRef = useRef(1);
  const popupTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const isDead = hp <= 0;
  const allBraziersLit = save.litBraziers[0] && save.litBraziers[1] && save.litBraziers[2];

  // Clean up spatial WebAudio ambience on unmount
  useEffect(() => () => disposeIslandAmbience(), []);

  // Auto-dismiss Book Toast after 4.2s
  useEffect(() => {
    if (!bookToast) return;
    const t = window.setTimeout(clearBookToast, 4200);
    return () => window.clearTimeout(t);
  }, [bookToast, clearBookToast]);

  // Keep HP capped when MaxHP increases from new Binder cards or Spirit Wisps
  useEffect(() => {
    setHp((prev) => (prev > 0 ? Math.min(stats.maxHp, prev) : 0));
  }, [stats.maxHp]);

  const showCombatPopup = useCallback((text: string, color: string) => {
    setCombatPopup({ text, color, id: Date.now() + Math.random() });
    if (popupTimerRef.current !== null) window.clearTimeout(popupTimerRef.current);
    popupTimerRef.current = window.setTimeout(() => {
      setCombatPopup(null);
      popupTimerRef.current = null;
    }, 2200);
  }, []);

  const triggerScreenFlash = useCallback((kind: 'parry' | 'dodge', durationMs: number) => {
    setScreenFlash(kind);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setScreenFlash(null);
      flashTimerRef.current = null;
    }, durationMs);
  }, []);

  const handleDamageNumber = useCallback((ev: FloatingDamageEvent) => {
    const id = dmgIdRef.current++;
    setDamageNumbers((prev) => [...prev.slice(-9), { ...ev, id }]);
    window.setTimeout(() => {
      setDamageNumbers((prev) => prev.filter((d) => d.id !== id));
    }, 680);
  }, []);

  const handleGainNen = useCallback(
    (amt: number) => {
      setNen((prev) => Math.min(100, prev + amt * (gamblersDiceTimer > 0 ? 2.0 : 1.0)));
    },
    [gamblersDiceTimer]
  );

  const handlePlayerDamaged = useCallback(
    (damage: number) => {
      if (isDead) return;
      setShieldHp((prevShield) => {
        if (prevShield >= damage) return prevShield - damage;
        const leftover = damage - prevShield;
        setHp((prevHp) => {
          const next = Math.max(0, prevHp - leftover);
          if (next <= 0) {
            combatBridgeRef.current?.triggerDeath();
            combatSysRef.current?.cancelCombatTrial();
            const p = playerPosRef.current;
            dropPocketsAt(p.x, p.y, p.z);
          } else {
            combatBridgeRef.current?.triggerHitReaction();
          }
          return next;
        });
        return 0;
      });
    },
    [isDead, dropPocketsAt]
  );

  // Tick cooldowns, buff timers, spatial audio ambience & live Directional Compass every 100ms
  useEffect(() => {
    const secrets = getIslandWorldSecrets();
    const interval = window.setInterval(() => {
      const dt = 0.1;
      if (isBlockingRef.current) blockHoldSecRef.current += dt;
      else blockHoldSecRef.current = 0;

      if (dodgeTimerRef.current > 0) {
        dodgeTimerRef.current = Math.max(0, dodgeTimerRef.current - dt);
        isDodgingRef.current = dodgeTimerRef.current > 0;
      }

      setAegisTimer((v) => Math.max(0, v - dt));
      setSpiritSightTimer((v) => Math.max(0, v - dt));
      setGamblersDiceTimer((v) => Math.max(0, v - dt));
      setShadowOverdriveTimer((v) => Math.max(0, v - dt));
      setCooldowns((prev) => {
        let changed = false;
        const next: Partial<Record<GreedCardId, number>> = {};
        for (const [k, val] of Object.entries(prev)) {
          if (val && val > dt) {
            next[k as GreedCardId] = Number((val - dt).toFixed(2));
            changed = true;
          } else if (val) {
            changed = true;
          }
        }
        return changed ? next : prev;
      });

      const p = playerPosRef.current;
      const yaw = playerYawRef.current;
      updateIslandAmbience(p.x, p.z, performance.now() * 0.001);

      // Compute directional compass markers & live exploration objective hint
      const markers: CompassMarker[] = [];
      const addMarker = (id: string, icon: string, color: string, tx: number, tz: number) => {
        const bearing = Math.atan2(tx - p.x, tz - p.z);
        markers.push({
          id,
          icon,
          color,
          relAngle: wrapAngleRad(bearing - yaw),
          distanceM: Math.hypot(tx - p.x, tz - p.z),
        });
      };

      addMarker('campfire', '🔥', '#fbbf24', CAMPFIRE_OUTPOST_POS.x, CAMPFIRE_OUTPOST_POS.z);
      addMarker('temple', allBraziersLit ? '👑' : '🏛', '#5eead4', TEMPLE_CENTER.x, TEMPLE_CENTER.z);

      if (save.lostPocketBeacon) {
        addMarker('lost_beacon', '💎', '#fde047', save.lostPocketBeacon.x, save.lostPocketBeacon.z);
      }

      let nearestCacheLabel = '';
      let nearestCacheDist = Infinity;
      let nearestCachePos: { x: number; z: number } | null = null;
      for (const c of secrets.caches) {
        if (save.claimedCaches[c.id]) continue;
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d < nearestCacheDist) {
          nearestCacheDist = d;
          nearestCacheLabel = `Undiscovered Card · ${c.label} (${Math.round(d)}m)`;
          nearestCachePos = { x: c.x, z: c.z };
        }
      }
      if (nearestCachePos) {
        addMarker('nearest_card', '✦', '#fde047', nearestCachePos.x, nearestCachePos.z);
      }

      // Nearest unrescued Spirit Wisp
      let nearestWispDist = Infinity;
      let nearestWispPos: { x: number; z: number } | null = null;
      for (const w of secrets.spiritWisps) {
        if (save.rescuedWisps[w.id]) continue;
        const dw = Math.hypot(w.x - p.x, w.z - p.z);
        if (dw < nearestWispDist) {
          nearestWispDist = dw;
          nearestWispPos = { x: w.x, z: w.z };
        }
      }
      if (nearestWispPos && nearestWispDist < 95) {
        addMarker('nearest_wisp', '✧', '#38bdf8', nearestWispPos.x, nearestWispPos.z);
      }

      setCompassState({ yaw, markers });

      let hint = nearestCacheLabel;
      if (save.unsealedPocketCards.length > 0) {
        const dCamp = Math.hypot(CAMPFIRE_OUTPOST_POS.x - p.x, CAMPFIRE_OUTPOST_POS.z - p.z);
        hint = `🔥 Return to Campfire (${Math.round(dCamp)}m) to Seal ${save.unsealedPocketCards.length} Pocket Card(s)!`;
      } else if (!allBraziersLit) {
        const litCount = save.litBraziers.filter(Boolean).length;
        const dTemple = Math.hypot(TEMPLE_CENTER.x - p.x, TEMPLE_CENTER.z - p.z);
        if (nearestCacheDist > 42 || litCount > 0) {
          hint = `Ancient Temple Braziers (${litCount}/3 lit · ${Math.round(dTemple)}m) · ${nearestCacheLabel || 'Explore!'}`;
        }
      } else if (save.bossDefeatedCount === 0) {
        const dBoss = Math.hypot(TEMPLE_CENTER.x - p.x, TEMPLE_CENTER.z - p.z);
        hint = `✦ Spiritheart Guardian Awakened at the Ancient Temple! (${Math.round(dBoss)}m)`;
      } else if (!hint) {
        hint = `Island Master · ${stats.discoveredCount}/${stats.totalCards} Cards · ${stats.wispsRescued}/5 Wisps!`;
      }
      setObjectiveHint(hint);
    }, 100);
    return () => window.clearInterval(interval);
  }, [
    save.claimedCaches,
    save.rescuedWisps,
    save.litBraziers,
    save.bossDefeatedCount,
    save.unsealedPocketCards.length,
    save.lostPocketBeacon,
    allBraziersLit,
    stats.discoveredCount,
    stats.totalCards,
    stats.wispsRescued,
  ]);

  // Cast an Active Deck Card (Keys 1..4) fueled by Earned Nen!
  const handleActivateSlot = useCallback(
    (slotIdx: 0 | 1 | 2 | 3) => {
      if (isDead || isBinderOpen) return;
      const cardId = save.activeDeck[slotIdx];
      if (!cardId) return;
      const def = GREED_CARD_MAP.get(cardId);
      if (!def) return;

      if ((cooldowns[cardId] ?? 0) > 0) return;
      if (nen < def.nenCost) {
        showCombatPopup(`NEED ${def.nenCost} NEN! (ATTACK / PARRY / DODGE)`, '#38bdf8');
        return;
      }

      if (cardId === 'gale_wings') {
        setIsFlying((prev) => {
          const next = !prev;
          playSpellCastSound('dash');
          showCombatPopup(next ? '🪽 GALE WINGS — FLIGHT ACTIVE!' : '🪽 Flight Landed', '#2dd4bf');
          return next;
        });
        setCooldowns((prev) => ({ ...prev, [cardId]: def.cooldownSec }));
        return;
      }

      if (def.nenCost > 0) setNen((prev) => Math.max(0, prev - def.nenCost));
      setCooldowns((prev) => ({ ...prev, [cardId]: def.cooldownSec }));

      if (cardId === 'aegis_ward') {
        playSpellCastSound('shield');
        setShieldHp(45);
        setAegisTimer(8);
        vfxRef.current?.spawnShockwave(playerPosRef.current, '#60a5fa', 4.5);
        showCombatPopup('🛡️ AEGIS WARD — PARRY WINDOW WIDENED!', '#60a5fa');
        return;
      }
      if (cardId === 'spirit_sight') {
        playSpellCastSound('shield');
        setSpiritSightTimer(20);
        showCombatPopup('👁️ SPIRIT SIGHT — CARD BEAMS REVEALED & +30% CRIT!', '#fde047');
        return;
      }
      if (cardId === 'mending_dew') {
        playSpellCastSound('shield');
        setHp((prev) => Math.min(stats.maxHp, prev + 50));
        vfxRef.current?.castMendPulse(playerPosRef.current);
        showCombatPopup('💧 MENDING DEW (+50 HP)', '#4ade80');
        return;
      }
      if (cardId === 'gamblers_dice') {
        playSpellCastSound('gravity');
        setGamblersDiceTimer(35);
        showCombatPopup("🎲 GAMBLER'S DICE — 2× NEN & LOOT (HIGH RISK!)", '#f59e0b');
        return;
      }
      if (cardId === 'shadow_sovereign') {
        setShadowOverdriveTimer(12);
      }

      const cardLevel = save.binder[cardId]?.level ?? 1;
      if (cardId === 'thunder_step') {
        combatBridgeRef.current?.blinkForward?.(7.5);
      }
      const res = combatSysRef.current?.castActiveCard(
        cardId,
        cardLevel,
        stats,
        playerYawRef.current
      );
      if (res?.banner) {
        showCombatPopup(res.banner, def.accentColor);
      }
    },
    [isDead, isBinderOpen, save.activeDeck, save.binder, cooldowns, nen, stats, showCombatPopup]
  );

  // Contextual [E] Interaction: Campfire Seal/Rest/Fusion, Ancient Temple Brazier, or Shrine Trial!
  const handleTriggerInteract = useCallback(() => {
    if (!nearbyPrompt || isDead) return;
    if (nearbyPrompt.kind === 'campfire') {
      const sealedCount = sealPockets();
      if (sealedCount > 0) {
        playCardBookFanfare('S');
        setNen(100);
        showCombatPopup(`✦ BOOK! SEALED ${sealedCount} POCKET CARD${sealedCount > 1 ? 'S' : ''} (+MAX NEN)!`, '#fde047');
      } else {
        playSpellCastSound('shield');
        setNen((prev) => Math.max(prev, 65));
        showCombatPopup('🔥 CAMPFIRE RESTED — FULL HP & FUSION READY', '#fbbf24');
      }
      setHp(stats.maxHp);
      vfxRef.current?.castMendPulse(playerPosRef.current);
      setBinderInitialTab('fusion');
      setIsBinderOpen(true);
    } else if (nearbyPrompt.kind === 'brazier' && nearbyPrompt.brazierIndex !== undefined) {
      playSpellCastSound('fire');
      const allLitNow = lightBrazier(nearbyPrompt.brazierIndex);
      vfxRef.current?.spawnShockwave(playerPosRef.current, '#34d399', 7.0);
      if (allLitNow) {
        playBossStingSound(false);
        showCombatPopup('✦ ALL 3 BRAZIERS LIT — SPIRITHEART GUARDIAN AWAKENED! ✦', '#5eead4');
        combatSysRef.current?.spawnBossNow();
      } else {
        showCombatPopup('✦ ANCIENT BRAZIER AWAKENED!', '#34d399');
      }
    } else if (
      nearbyPrompt.kind === 'trial_shrine' &&
      nearbyPrompt.trialKind &&
      nearbyPrompt.shrineX !== undefined &&
      nearbyPrompt.shrineZ !== undefined
    ) {
      combatSysRef.current?.startCombatTrial(
        nearbyPrompt.trialKind,
        nearbyPrompt.shrineX,
        nearbyPrompt.shrineZ
      );
      showCombatPopup(
        nearbyPrompt.trialKind === 'no_hit_duel'
          ? '🛡️ NO-HIT GUARDIAN DUEL BEGUN — PARRY & DODGE!'
          : '⚔️ WHISPERWOOD COMBAT WAVE BEGUN!',
        '#fbbf24'
      );
    }
  }, [nearbyPrompt, isDead, stats.maxHp, sealPockets, lightBrazier, showCombatPopup]);

  const handleRevive = useCallback(() => {
    setHp(stats.maxHp);
    setNen(50);
    setShieldHp(0);
    setIsFlying(false);
    combatBridgeRef.current?.reviveAtStartingPlaza(
      CAMPFIRE_OUTPOST_POS.x - 2,
      CAMPFIRE_OUTPOST_POS.z + 2
    );
    showCombatPopup('✦ RECOVERED AT HUNTER CAMPFIRE', '#34d399');
  }, [stats.maxHp, showCombatPopup]);

  // Global Keyboard Bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'KeyF') {
        if (!isBlockingRef.current) blockHoldSecRef.current = 0;
        isBlockingRef.current = true;
      }
      if ((e.code === 'KeyV' || e.code === 'ControlLeft') && !e.repeat) {
        dodgeTimerRef.current = 0.42;
        isDodgingRef.current = true;
      }
      if (e.repeat) return;

      if (e.code === 'Escape' && isBinderOpen) {
        e.preventDefault();
        setIsBinderOpen(false);
        return;
      }
      if ((e.code === 'KeyB' || e.code === 'KeyG') && !isDead) {
        e.preventDefault();
        setBinderInitialTab('binder');
        setIsBinderOpen((v) => !v);
        return;
      }
      if (e.code === 'KeyR' && isDead) {
        e.preventDefault();
        handleRevive();
        return;
      }
      if (isBinderOpen || isDead) return;

      if (e.code === 'KeyE' && nearbyPrompt) {
        e.preventDefault();
        handleTriggerInteract();
      } else if (e.code === 'Digit1') {
        handleActivateSlot(0);
      } else if (e.code === 'Digit2') {
        handleActivateSlot(1);
      } else if (e.code === 'Digit3') {
        handleActivateSlot(2);
      } else if (e.code === 'Digit4') {
        handleActivateSlot(3);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyF') {
        isBlockingRef.current = false;
        blockHoldSecRef.current = 0;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isBinderOpen, isDead, nearbyPrompt, handleTriggerInteract, handleActivateSlot, handleRevive]);

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative', overflow: 'hidden' }}>
      <Canvas
        shadows
        dpr={[1, reducedEffects ? 1.15 : 1.5]}
        gl={{
          antialias: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        camera={{
          fov: 60,
          near: 0.15,
          far: 16000,
          position: [initialSpawn.x, initialSpawn.y + 8, initialSpawn.z - 10],
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <WorldAtmosphere
          playerPosRef={playerPosRef}
          atomicIntensity={shadowOverdriveTimer > 0 ? 0.55 : 0}
        />

        <Environment resolution={reducedEffects ? 64 : 128}>
          <Lightformer form="rect" intensity={1.5} color="#bfe4ff" position={[0, 12, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[24, 24, 1]} />
          <Lightformer form="circle" intensity={2.6} color="#fff4db" position={[14, 9, -8]} scale={[8, 8, 1]} />
          <Lightformer form="rect" intensity={0.95} color="#cbe6ff" position={[-12, 5, 10]} rotation={[0, -Math.PI / 4, 0]} scale={[18, 10, 1]} />
          <Lightformer form="rect" intensity={0.65} color="#5b7c4e" position={[0, -8, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[24, 24, 1]} />
        </Environment>

        {/* Cohesive Emerald Sanctum Fantasy Island */}
        <SceneErrorBoundary label="World">
          <Suspense fallback={null}>
            <PhotorealProceduralWorld
              playerPosRef={playerPosRef}
              reducedEffects={reducedEffects}
            />
          </Suspense>
          <GreedIslandSanctuary reducedEffects={reducedEffects} />
        </SceneErrorBoundary>

        {/* Handcrafted Exploration Secrets, BOOK! Suction, Shrine Trials & Guiding Spirit Wisps */}
        <SceneErrorBoundary label="Activities">
          <Suspense fallback={null}>
            <IslandActivities
              playerPosRef={playerPosRef}
              claimedCaches={save.claimedCaches}
              rescuedWisps={save.rescuedWisps}
              litBraziers={save.litBraziers}
              lostPocketBeacon={save.lostPocketBeacon}
              unsealedPocketCount={save.unsealedPocketCards.length}
              dynamicDrops={dynamicDrops}
              spiritSightActive={spiritSightTimer > 0}
              onCollectCache={(cacheId, cardId) => collectCard(cardId, cacheId)}
              onCollectDynamicDrop={(dropId, cardId) => {
                setDynamicDrops((prev) => prev.filter((d) => d.id !== dropId));
                collectWildDropToPocket(cardId);
              }}
              onReclaimLostBeacon={() => {
                const count = reclaimLostBeacon();
                if (count > 0) {
                  showCombatPopup(`💎 RECLAIMED ${count} UNSEALED POCKET CARD(S)!`, '#fde047');
                }
              }}
              onRescueWisp={(wispId, wispName) => {
                const total = rescueWisp(wispId);
                showCombatPopup(`✧ ${wispName} RESCUED (${total}/5) — +10 MAX HP & +6% NEN!`, '#5eead4');
              }}
              onNearbyPromptChange={setNearbyPrompt}
              onGlideTrialStatusChange={setGlideTrial}
              onGlideTrialCompleted={(sec) => {
                const medal = recordTrialClear('glide', sec);
                playCardBookFanfare('SS');
                showCombatPopup(
                  `🪽 SKY-RING TRIAL CLEARED IN ${sec.toFixed(1)}s — ${medal.toUpperCase()} MEDAL!`,
                  '#fde047'
                );
              }}
            />
          </Suspense>
        </SceneErrorBoundary>

        {/* Skill-Driven Telegraphed Combat, Slow-Mo, Counter-Slash, Archetypes & Multi-Phase Boss */}
        <SceneErrorBoundary label="Combat">
          <Suspense fallback={null}>
            <IslandCombatSystem
              ref={combatSysRef}
              enemiesRef={enemiesRef}
              playerPosRef={playerPosRef}
              isBlockingRef={isBlockingRef}
              blockHoldSecRef={blockHoldSecRef}
              isDodgingRef={isDodgingRef}
              isPlayerDead={isDead}
              aegisActive={aegisTimer > 0}
              gamblersDiceActive={gamblersDiceTimer > 0}
              shadowOverdriveActive={shadowOverdriveTimer > 0}
              spiritSightActive={spiritSightTimer > 0}
              bossUnlocked={allBraziersLit}
              stats={stats}
              vfxRef={vfxRef}
              onGainNen={handleGainNen}
              onPlayerDamaged={handlePlayerDamaged}
              onDefensePopup={(label, color, slowMoSec, kind) => {
                showCombatPopup(label, color);
                if (kind === 'parry') triggerScreenFlash('parry', Math.max(240, slowMoSec * 1000));
                else if (kind === 'dodge') triggerScreenFlash('dodge', Math.max(360, slowMoSec * 1000));
              }}
              onCounterSlashReadyChange={setCounterSlashReady}
              onBlinkForward={(dist) => combatBridgeRef.current?.blinkForward?.(dist)}
              onCardDropped={(drop) => setDynamicDrops((prev) => [...prev.slice(-10), drop])}
              onCombatStat={recordCombatStat}
              onDamageNumber={handleDamageNumber}
              onBossHudChange={setBossHud}
              onCombatTrialStatusChange={setCombatTrial}
              onCombatTrialCompleted={(kind, sec) => {
                const medal = recordTrialClear(kind, sec);
                playCardBookFanfare('S');
                showCombatPopup(
                  `${kind === 'no_hit_duel' ? '🛡️ NO-HIT DUEL' : '⚔️ COMBAT WAVE'} CLEARED IN ${sec.toFixed(1)}s — ${medal.toUpperCase()} MEDAL!`,
                  '#fde047'
                );
              }}
              onCombatTrialFailed={(_, reason) => {
                showCombatPopup(`✕ TRIAL FAILED: ${reason}`, '#f87171');
              }}
              onSynergyReadyChange={setSynergyFlags}
            />
          </Suspense>
        </SceneErrorBoundary>

        <CombatVFX
          ref={vfxRef}
          enemiesRef={enemiesRef}
          playerPosRef={playerPosRef}
          shieldActive={shieldHp > 0 || aegisTimer > 0}
          windstepActive={shadowOverdriveTimer > 0 || counterSlashReady}
          reducedEffects={reducedEffects}
          getGroundHeightFn={getPhotorealGroundHeight}
          onDamageNumber={handleDamageNumber}
        />

        {resolvedPlayerModelUrl && (
          <SceneErrorBoundary label="Player">
            <Suspense fallback={null}>
              <Player
                modelUrl={resolvedPlayerModelUrl}
                appearanceConfig={characterConfig}
                playerPosRef={playerPosRef}
                playerYawRef={playerYawRef}
                enemiesRef={enemiesRef}
                isFlying={isFlying}
                hasWeapon={true}
                isInvisible={false}
                isGrimoireOpen={isBinderOpen}
                isDead={isDead}
                flightSpeedMultiplier={1.2}
                moveSpeedMultiplier={stats.moveSpeedMult * (shadowOverdriveTimer > 0 ? 1.45 : 1)}
                weaponAttackBonus={Math.round((stats.attackMult - 1) * 28)}
                isShadowSovereign={shadowOverdriveTimer > 0}
                reducedEffects={reducedEffects}
                worldPhysics={PHOTOREAL_WORLD_PHYSICS}
                combatBridgeRef={combatBridgeRef}
                touchBridgeRef={touchBridgeRef}
                vfxRef={vfxRef}
                onDamageNumber={handleDamageNumber}
                onFallDamage={(dmg) => handlePlayerDamaged(dmg)}
                onPointerLockChange={setPointerLocked}
              />
            </Suspense>
          </SceneErrorBoundary>
        )}

        <CinematicPostProcessing
          reducedEffects={reducedEffects}
          bloomThreshold={1.18}
          bloomRadius={0.42}
          bloomStrength={shadowOverdriveTimer > 0 ? 0.3 : 0.23}
        />
      </Canvas>

      {/* Sleek Diegetic HUD with Directional Compass, Slow-Mo Vignette & Free Pockets Tension */}
      <GameHUD
        hp={hp}
        maxHp={stats.maxHp}
        shieldHp={shieldHp}
        nen={nen}
        save={save}
        stats={stats}
        cooldowns={cooldowns}
        synergyFlags={synergyFlags}
        counterSlashReady={counterSlashReady}
        screenFlash={screenFlash}
        playerYaw={compassState.yaw}
        compassMarkers={compassState.markers}
        isFlying={isFlying}
        isDead={isDead}
        aegisTimer={aegisTimer}
        spiritSightTimer={spiritSightTimer}
        gamblersDiceTimer={gamblersDiceTimer}
        shadowOverdriveTimer={shadowOverdriveTimer}
        bossHud={bossHud}
        nearbyPrompt={nearbyPrompt}
        glideTrial={glideTrial}
        combatTrial={combatTrial}
        bookToast={bookToast}
        combatPopup={combatPopup}
        objectiveHint={objectiveHint}
        damageNumbers={damageNumbers}
        reducedEffects={reducedEffects}
        onActivateSlot={handleActivateSlot}
        onOpenBinder={() => {
          setBinderInitialTab('binder');
          setIsBinderOpen(true);
        }}
        onTriggerInteract={handleTriggerInteract}
        onRevive={handleRevive}
        onToggleReducedEffects={toggleReducedEffects}
      />

      {/* 20-Card Greed Island Restricted Binder & Campfire Card Fusion Modal */}
      <CardBinderModal
        isOpen={isBinderOpen}
        initialTab={binderInitialTab}
        save={save}
        stats={stats}
        onEquipCard={equipCard}
        onFuseCards={fuseCards}
        onClose={() => setIsBinderOpen(false)}
      />

      {/* Preserve Mobile Touch Support */}
      <MobileControls
        touchBridgeRef={touchBridgeRef}
        isFlying={isFlying}
        hasWeapon={true}
        isGrimoireOpen={isBinderOpen || isDead}
        isMapOpen={false}
        onVisibilityChange={setIsTouchVisible}
        onToggleGrimoire={() => setIsBinderOpen((v) => !v)}
        onToggleMap={() => setIsBinderOpen((v) => !v)}
      />
    </div>
  );
}

export default App;
