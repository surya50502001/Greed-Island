import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { CARD_DEFINITIONS, INVISIBILITY_DURATION, LANDMARKS } from './types/game';
import {
  createSkyTravelEvent,
  getAllTravelLandmarks,
  TravelLandmark,
} from './systems/travelSpellSystem';
import {
  ActiveCardLoadout,
  ActiveCardSlotIndex,
  AnyCardId,
  CardCooldownMap,
} from './domain/cards/types';
import {
  canActivateCard,
  getEffectiveCardCooldown,
  getFlightSpeedMultiplier,
  getInvisibilityDuration,
  getWeaponAttackBonus,
  tickCardCooldowns,
} from './domain/cards/rules';
import {
  getCardCooldownAtLevel,
  getCardPowerAtLevel,
  getMasterCard,
} from './core/cards';
import {
  calculateMitigatedDamage,
  computeEffectiveCooldown,
  computeStyledMaxHp,
} from './core/combatStyles';
import { usePlayerDeckStore } from './core/playerDeckStore';
import { getTerrainHeight } from './world/terrain';
import {
  PHOTOREAL_WORLD_HALF_EXTENT,
  getPhotorealGroundHeight,
  resolvePhotorealCollision,
} from './world/photorealWorld';
import { PHOTOREAL_WORLD_PHYSICS } from './systems/worldPhysics';
import { PhotorealProceduralWorld } from './components/PhotorealProceduralWorld';
import { EnemyEntity } from './components/Enemies';
import { ProceduralEnemies } from './components/ProceduralEnemies';
import {
  ArenaWaveStatus,
  spawnArenaWaveEnemies,
} from './domain/enemies/arenaWaves';
import {
  FloatingDamageEvent,
  MeleeHitCheckParams,
  Player,
  PlayerCombatBridge,
  PlayerTouchBridge,
} from './components/Player';
import { CombatVFX, CombatVFXHandle } from './components/CombatVFX';
import { GrimoireOverlay } from './components/GrimoireOverlay';
import { RadialSpellWheel } from './components/RadialSpellWheel';
import { ActiveDamageNumber, HUD } from './components/HUD';
import { MobileControls } from './components/MobileControls';
import {
  applyPlayerDamage,
  PLAYER_DAMAGE_COOLDOWN,
} from './gameplay/combat/HealthSystem';
import {
  playSpellCastSound,
  stopAtomicAudio,
} from './gameplay/combat/CombatAudio';
import { AtomicPhase, AtomicUiSnapshot, TransformSubPhase } from './systems/AtomicCinematic';
import {
  BASE_MODEL_URLS,
  CharacterAppearanceConfig,
  loadCharacterConfig,
} from './core/characterConfig';
import { CinematicPostProcessing } from './systems/CinematicPostProcessing';
import { WorldAtmosphere } from './systems/WorldAtmosphere';
import { GatherSpellVFX } from './vfx/GatherSpellVFX';
import {
  createInitialGrimoireState,
  exitGrimoireInspection,
  forceHideGrimoire,
  GrimoireCompanionState,
  GrimoireMode,
  playGrimoireBookCoverSound,
  toggleGrimoireInspection,
  toggleGrimoireSummon,
} from './systems/grimoireCompanion';
import { SceneErrorBoundary } from './components/SceneErrorBoundary';
import { useResolvedCharacterModelUrl } from './utils/resolveCharacterModelUrl';
import {
  DEFAULT_RAID_SCHEDULER_CONFIG,
  RaidEvent,
} from './domain/raids/types';
import {
  createRaidEvent,
  forceStartGatheringRaid,
  joinRaid,
  leaveRaid,
  rollRaidTier,
  selectRaidSpawnLocation,
  stepRaidLifecycle,
} from './domain/raids/scheduler';
import {
  BossEncounterState,
  FENRIR_BOSS_CONFIG,
} from './domain/bosses/types';
import {
  applyBossDamage,
  createBossEncounterState,
} from './domain/bosses/encounter';
import { claimRaidRewards } from './domain/rewards/rules';
import { RaidRewardGrant } from './domain/rewards/types';
import {
  GameActionId,
  getSlotIndexForAction,
  resolveKeyboardGameAction,
} from './domain/input/controls';
import { IslandMapModal } from './components/raids/IslandMapModal';
import { RaidRewardModal } from './components/raids/RaidRewardModal';
import {
  GreedSignalRClient,
  MovementInputPayload,
  RemotePlayerSnapshot,
} from './network/SignalRClient';
import { RemotePlayer } from './components/multiplayer/RemotePlayer';
import { CardTravelEffects } from './components/cards/CardTravelEffects';
import { AccompanyInviteBanner, SpellCardModal } from './components/cards/SpellCardModal';
import {
  AccompanyInvite,
  createOfflineSpellTravelEvent,
  getOfflineTowns,
  SPELL_WEAPON_POOL,
  SpellTravelCardId,
  SpellTravelContext,
  SpellTravelEvent,
  SpellWeaponType,
  WeaponSummonEvent,
} from './domain/cards/spellTravel';

const LOCAL_PLAYER_ID = 'local-player';

export function App() {
  // ── Milestone-A: Persistent Binder & Deck Store ──────────────────────────
  const {
    state: deckState,
    setState: setDeckState,
    grantCopy: deckGrantCopy,
    equipCard: deckEquipCard,
    unequipSlot: deckUnequipSlot,
    consumeCharge: deckConsumeCharge,
    recordUsage,
  } = usePlayerDeckStore();

  const styledMaxHp = computeStyledMaxHp(deckState.combatStyle, 1);
  const [playerHp, setPlayerHp] = useState(styledMaxHp);
  const [isFlying, setIsFlying] = useState(false);
  const [hasWeapon, setHasWeapon] = useState(false);
  const [invisTimer, setInvisTimer] = useState(0);
  const [shieldHp, setShieldHp] = useState(0);
  const shieldHpRef = useRef(0);
  const [windstepTimer, setWindstepTimer] = useState(0);
  const [ironResolveTimer, setIronResolveTimer] = useState(0);
  const [veilTimer, setVeilTimer] = useState(0);
  const [searingBuffTimer, setSearingBuffTimer] = useState(0);
  const stoneBulwarkPowerRef = useRef(0);
  const [stoneBulwarkActive, setStoneBulwarkActive] = useState(false);
  const [atomicPhase, setAtomicPhase] = useState<AtomicPhase>('idle');
  const [atomicSubPhase, setAtomicSubPhase] = useState<TransformSubPhase | null>(null);
  const [atomicDomainTimer, setAtomicDomainTimer] = useState(0);
  const [atomicFlash, setAtomicFlash] = useState(0);
  const [atomicAtmosphere, setAtomicAtmosphere] = useState(0);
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
        // Ignore storage errors
      }
      return next;
    });
  }, []);
  const [atomicTrigger, setAtomicTrigger] = useState<{
    id: number;
    power: number;
    searingMult: number;
  } | null>(null);
  const [atomicCancelNonce, setAtomicCancelNonce] = useState(0);
  const atomicTriggerSeqRef = useRef(0);
  const [igrisChargeUi, setIgrisChargeUi] = useState<{ charging: boolean; charge01: number }>({
    charging: false,
    charge01: 0,
  });
  const igrisHoldKeyRef = useRef<string | null>(null);
  const igrisPendingCooldownRef = useRef<number>(0);
  const lastAtomicBannerPhaseRef = useRef<AtomicPhase>('idle');
  const isAtomicCinematicLocked =
    atomicPhase === 'transformation' ||
    atomicPhase === 'charging' ||
    atomicPhase === 'detonation';
  const isAtomicActive = atomicPhase !== 'idle';
  const isAtomicDomainBuffed = atomicPhase === 'domain';
  const grimoireStateRef = useRef<GrimoireCompanionState>(createInitialGrimoireState());
  const [grimoireMode, setGrimoireMode] = useState<GrimoireMode>('hidden');
  const isGrimoireOpen = grimoireMode === 'inspecting';

  const forceDismissGrimoire = useCallback(() => {
    const next = forceHideGrimoire(grimoireStateRef.current);
    grimoireStateRef.current = next;
    setGrimoireMode(next.mode);
  }, []);

  const handleToggleGrimoire = useCallback(() => {
    const next = toggleGrimoireSummon(grimoireStateRef.current, hasWeapon);
    grimoireStateRef.current = next;
    setGrimoireMode(next.mode);
    if (next.mode === 'dismissing') {
      playGrimoireBookCoverSound(false);
    }
  }, [hasWeapon]);

  const handleInteractGrimoire = useCallback(() => {
    const prev = grimoireStateRef.current;
    const next = toggleGrimoireInspection(prev);
    if (next === prev) return;
    grimoireStateRef.current = next;
    setGrimoireMode(next.mode);
    playGrimoireBookCoverSound(next.mode === 'inspecting');
  }, []);

  const handleReturnGrimoireToCompanion = useCallback(() => {
    const prev = grimoireStateRef.current;
    const next = exitGrimoireInspection(prev);
    if (next === prev) return;
    grimoireStateRef.current = next;
    setGrimoireMode(next.mode);
    playGrimoireBookCoverSound(false);
  }, []);

  const handleOpenGrimoireInspectionDirect = useCallback(() => {
    const next: GrimoireCompanionState = {
      ...grimoireStateRef.current,
      mode: 'inspecting',
      elapsed: 0,
      flickCueFired: true,
    };
    grimoireStateRef.current = next;
    setGrimoireMode('inspecting');
    playGrimoireBookCoverSound(true);
  }, []);
  const [isRadialOpen, setIsRadialOpen] = useState(false);
  const radialHighlightedRef = useRef<AnyCardId | null>(null);
  const [spellCastCounter, setSpellCastCounter] = useState(0);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [mapTravelMode, setMapTravelMode] = useState<'accompany' | 'return' | null>(null);
  const allTravelLandmarks = useMemo(() => getAllTravelLandmarks(), []);
  const [isTouchVisible, setIsTouchVisible] = useState(false);
  const [, setPointerLocked] = useState(false);
  const [characterConfig] = useState<CharacterAppearanceConfig>(() =>
    loadCharacterConfig()
  );
  const resolvedPlayerModelUrl = useResolvedCharacterModelUrl(
    BASE_MODEL_URLS[characterConfig.baseModelId]
  );
  const [castBanner, setCastBanner] = useState<string | null>(null);
  const castBannerTimerRef = useRef<number | null>(null);

  const showCastBanner = useCallback((message: string) => {
    setCastBanner(message);
    if (castBannerTimerRef.current !== null) {
      window.clearTimeout(castBannerTimerRef.current);
    }
    castBannerTimerRef.current = window.setTimeout(() => {
      setCastBanner(null);
      castBannerTimerRef.current = null;
    }, 2500);
  }, []);

  const handleIgrisChargeChange = useCallback((charging: boolean, charge01: number) => {
    setIgrisChargeUi({ charging, charge01 });
  }, []);

  const handleIgrisArrowFired = useCallback(() => {
    igrisHoldKeyRef.current = null;
    const cd = igrisPendingCooldownRef.current;
    igrisPendingCooldownRef.current = 0;
    if (cd > 0) {
      setCardCooldowns((prev) => ({ ...prev, igris_wrath: cd }));
    }
    showCastBanner('✦ IGRIS WRATH — FURNACE UNLEASHED!');
  }, [showCastBanner]);

  useEffect(() => {
    return () => {
      if (castBannerTimerRef.current !== null) {
        window.clearTimeout(castBannerTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setPlayerHp((prev) => Math.min(prev, styledMaxHp));
  }, [styledMaxHp]);

  // Multiplayer Shared World, Identity & PvP State
  const signalRRef = useRef<GreedSignalRClient | null>(null);
  const remoteSnapshotsRef = useRef<Record<string, RemotePlayerSnapshot>>({});
  const hitPvpTargetsRef = useRef<{ attackId: number; targets: Set<string> }>({
    attackId: -1,
    targets: new Set(),
  });
  const [isMultiplayerActive] = useState(false);
  const [mpLocalPlayerId] = useState<string | null>(null);
  const [mpCharacterName] = useState<string | null>(null);
  const [mpRoomPlayers] = useState<RemotePlayerSnapshot[]>([]);
  const [mpLocalSpawn] = useState<{
    x: number;
    y: number;
    z: number;
    yaw: number;
  } | null>(null);

  // Active 4-Slot Loadout (derived from unified deckState), Cooldowns & Materials
  const activeLoadout = useMemo<ActiveCardLoadout>(
    () => ({ slots: deckState.activeDeck }),
    [deckState.activeDeck]
  );
  const [equippedWeaponType, setEquippedWeaponType] = useState<SpellWeaponType>('Sword');
  const [activeTravels, setActiveTravels] = useState<SpellTravelEvent[]>([]);
  const [activeWeaponSummons, setActiveWeaponSummons] = useState<WeaponSummonEvent[]>([]);
  const [spellModalCard, setSpellModalCard] = useState<SpellTravelCardId | null>(null);
  const [spellContext, setSpellContext] = useState<SpellTravelContext | null>(null);
  const [spellModalError, setSpellModalError] = useState<string | null>(null);
  const [spellModalBusy, setSpellModalBusy] = useState(false);
  const [pendingAccompanyInvite, setPendingAccompanyInvite] = useState<AccompanyInvite | null>(null);
  const [acceptedCompanions, setAcceptedCompanions] = useState<
    Array<{ playerId: string; characterName: string }>
  >([]);
  const offlineVisitedTownsRef = useRef<Set<string>>(
    new Set(LANDMARKS.map((l) => l.id))
  );
  const [cardCooldowns, setCardCooldowns] = useState<CardCooldownMap>({});
  const [, setCardMaterials] = useState<Record<string, number>>({});

  // Raid Event & Boss Prototype State (throttled UI sync from domain refs)
  const raidsRef = useRef<RaidEvent[]>([]);
  const activeBossRef = useRef<BossEncounterState | null>(null);
  const hitBossAttackIdRef = useRef<number>(-1);
  const raidSeqRef = useRef<number>(1);
  const nextAutoRaidAtRef = useRef<number>(Math.floor(Date.now() / 1000) + 25);
  const [raidUiTick, setRaidUiTick] = useState<number>(Math.floor(Date.now() / 1000));
  const [dismissedRaidIds, setDismissedRaidIds] = useState<Set<string>>(() => new Set());
  const [selectedMapRaidId, setSelectedMapRaidId] = useState<string | null>(null);
  const [trackedRaidId, setTrackedRaidId] = useState<string | null>(null);
  const [claimedRewardGrant, setClaimedRewardGrant] = useState<RaidRewardGrant | null>(null);

  


  const playerPosRef = useRef<THREE.Vector3>(
    new THREE.Vector3(0, getPhotorealGroundHeight(0, 0), 0)
  );
  const playerYawRef = useRef<number>(0);
  const enemiesRef = useRef<EnemyEntity[]>(
    spawnArenaWaveEnemies(1, getPhotorealGroundHeight)
  );
  const [waveStatus, setWaveStatus] = useState<ArenaWaveStatus>({
    wave: 1,
    totalInWave: enemiesRef.current.length,
    aliveCount: enemiesRef.current.length,
    kills: 0,
    score: 0,
    clearingCountdown: 0,
  });
  const [waveResetNonce, setWaveResetNonce] = useState(0);
  const combatBridgeRef = useRef<PlayerCombatBridge | null>(null);
  const touchBridgeRef = useRef<PlayerTouchBridge | null>(null);
  const vfxRef = useRef<CombatVFXHandle | null>(null);
  const lastDamageTimeRef = useRef<number>(0);
  const dmgIdRef = useRef<number>(1);
  const [damageNumbers, setDamageNumbers] = useState<ActiveDamageNumber[]>([]);
  const [comboState, setComboState] = useState<{
    count: number;
    step: number;
    attackName: string;
    timer: number;
  }>({ count: 0, step: 0, attackName: '', timer: 0 });

  const handleDamageNumber = useCallback((ev: FloatingDamageEvent) => {
    const id = dmgIdRef.current++;
    setDamageNumbers((prev) => [...prev.slice(-9), { ...ev, id }]);
    window.setTimeout(() => {
      setDamageNumbers((prev) => prev.filter((item) => item.id !== id));
    }, 680);
  }, []);

  const handleComboHit = useCallback((comboStep: number, attackName: string) => {
    setComboState((prev) => ({
      count: prev.count + 1,
      step: comboStep,
      attackName,
      timer: 2.6,
    }));
  }, []);

  useEffect(() => {
    if (comboState.timer <= 0) return;
    const interval = window.setInterval(() => {
      setComboState((prev) => {
        const next = prev.timer - 0.1;
        if (next <= 0) return { count: 0, step: 0, attackName: '', timer: 0 };
        return { ...prev, timer: next };
      });
    }, 100);
    return () => window.clearInterval(interval);
  }, [comboState.timer > 0]);

  const isDead = playerHp <= 0;

  const handleLocalStateBroadcast = useCallback(
    (payload: MovementInputPayload) => {
      if (!isMultiplayerActive) return;
      signalRRef.current?.sendMovement(payload);
    },
    [isMultiplayerActive]
  );

  useEffect(() => {
    return () => {
      void signalRRef.current?.disconnect();
    };
  }, []);

  const startOfflineTravel = useCallback(
    (ev: SpellTravelEvent) => {
      setActiveTravels((prev) => [...prev, ev]);
      window.setTimeout(() => {
        setActiveTravels((prev) => prev.filter((t) => t.eventId !== ev.eventId));
        const destTown = getOfflineTowns().find((t) => t.name === ev.destinationLabel);
        if (destTown) offlineVisitedTownsRef.current.add(destTown.id);
      }, ev.totalDurationMs + 100);
    },
    []
  );

  const handleSelectMapTravel = useCallback(
    (landmark: TravelLandmark, cardId: 'accompany' | 'return') => {
      const def = CARD_DEFINITIONS.find((c) => c.id === cardId);
      const entry = deckState.ownedCards[cardId];
      const cd = getEffectiveCardCooldown(def, entry?.level ?? 1);
      setMapTravelMode(null);
      setIsMapOpen(false);
      forceDismissGrimoire();

      if (isMultiplayerActive && signalRRef.current) {
        void signalRRef.current
          .activateSpellTravel({
            cardId,
            destinationType: 'town',
            targetId: landmark.id,
            companionPlayerIds: acceptedCompanions.map((c) => c.playerId),
          })
          .then((res) => {
            if (res.success && cd > 0) {
              setCardCooldowns((prev) => ({ ...prev, [cardId]: cd }));
            }
          });
      } else {
        const ev = createSkyTravelEvent(
          cardId,
          LOCAL_PLAYER_ID,
          {
            x: playerPosRef.current.x,
            y: playerPosRef.current.y,
            z: playerPosRef.current.z,
          },
          landmark
        );
        startOfflineTravel(ev);
        showCastBanner(`✦ ${cardId === 'accompany' ? 'Accompany' : 'Return'} → ${landmark.name}`);
        if (cd > 0) {
          setCardCooldowns((prev) => ({ ...prev, [cardId]: cd }));
        }
      }
      recordUsage(cardId);
    },
    [deckState.ownedCards, isMultiplayerActive, acceptedCompanions, startOfflineTravel, showCastBanner, recordUsage]
  );

  const handleConfirmSpellTravel = useCallback(
    async (params: {
      cardId: SpellTravelCardId;
      destinationType: 'town' | 'player';
      targetId: string;
      companionPlayerIds: string[];
    }) => {
      setSpellModalBusy(true);
      setSpellModalError(null);
      try {
        const entry = deckState.ownedCards[params.cardId];
        const level = entry?.level ?? 1;
        const def = CARD_DEFINITIONS.find((c) => c.id === params.cardId);
        const cd = getEffectiveCardCooldown(def, level);

        if (isMultiplayerActive && signalRRef.current) {
          const res = await signalRRef.current.activateSpellTravel(params);
          if (!res.success) {
            setSpellModalError(res.error ?? 'Spell activation failed.');
            return;
          }
          if (cd > 0) setCardCooldowns((prev) => ({ ...prev, [params.cardId]: cd }));
          setSpellModalCard(null);
          setAcceptedCompanions([]);
        } else {
          const town = getOfflineTowns().find((t) => t.id === params.targetId);
          if (!town) {
            setSpellModalError('Select a valid destination.');
            return;
          }
          const ev = createOfflineSpellTravelEvent(
            params.cardId,
            LOCAL_PLAYER_ID,
            {
              x: playerPosRef.current.x,
              y: playerPosRef.current.y,
              z: playerPosRef.current.z,
            },
            { x: town.x, y: town.y, z: town.z, label: town.name }
          );
          startOfflineTravel(ev);
          if (cd > 0) setCardCooldowns((prev) => ({ ...prev, [params.cardId]: cd }));
          setSpellModalCard(null);
        }
      } finally {
        setSpellModalBusy(false);
      }
    },
    [deckState.ownedCards, isMultiplayerActive, startOfflineTravel]
  );

  const cancelAtomicCinematic = useCallback(() => {
    lastAtomicBannerPhaseRef.current = 'idle';
    setAtomicCancelNonce((n) => n + 1);
    setAtomicPhase('idle');
    setAtomicDomainTimer(0);
    setAtomicFlash(0);
    setAtomicAtmosphere(0);
    stopAtomicAudio();
    vfxRef.current?.clearAtomicDomain();
  }, []);

  const handleAtomicStateChange = useCallback(
    (snap: AtomicUiSnapshot) => {
      setAtomicPhase(snap.phase);
      setAtomicSubPhase(snap.transformSubPhase);
      setAtomicDomainTimer(snap.domainRemaining);
      setAtomicFlash(snap.flash);
      setAtomicAtmosphere(snap.atmosphereIntensity);

      if (snap.phase !== lastAtomicBannerPhaseRef.current) {
        lastAtomicBannerPhaseRef.current = snap.phase;
        if (snap.phase === 'charging') {
          showCastBanner('✦ SHADOW SOVEREIGN AWAKENED — BARRIER CONVERGING...');
        } else if (snap.phase === 'detonation') {
          showCastBanner('✦ I AM ATOMIC ✦');
        } else if (snap.phase === 'domain') {
          showCastBanner('✦ SHADOW SOVEREIGN DOMAIN · 30s · 480m');
        } else if (snap.phase === 'reverting') {
          showCastBanner('✦ Shadow Sovereign Domain fading...');
        }
      }
    },
    [showCastBanner]
  );

  const handleActivateCard = useCallback(
    (id: AnyCardId, autoEquipIfNeeded = false): boolean => {
      if (isDead || isAtomicCinematicLocked) return false;
      const check = canActivateCard(id, activeLoadout, cardCooldowns);
      if (!check.allowed) {
        if (check.reason === 'not_equipped' && autoEquipIfNeeded) {
          const emptyIdx = activeLoadout.slots.findIndex((s) => s === null);
          const targetSlot = (emptyIdx >= 0 ? emptyIdx : 3) as ActiveCardSlotIndex;
          deckEquipCard(id, targetSlot);
        } else {
          return false;
        }
      }

      const masterDef = getMasterCard(id);
      const deckOwned = deckState.ownedCards[id];
      const level = deckOwned?.level ?? 1;
      const def = CARD_DEFINITIONS.find((c) => c.id === id);

      if (masterDef && deckOwned && deckOwned.charges !== null && deckOwned.charges <= 0) {
        showCastBanner(`${masterDef.name}: No charges left — fuse/grant a duplicate copy`);
        return false;
      }

      const cd = masterDef
        ? computeEffectiveCooldown(
            getCardCooldownAtLevel(masterDef, level),
            deckState.combatStyle
          )
        : getEffectiveCardCooldown(def, level);

      if (id === 'flight' || id === 'gale_flight') {
        setIsFlying((prev) => !prev);
        playSpellCastSound('dash');
        vfxRef.current?.spawnShockwave(playerPosRef.current, '#38bdf8', 3.4);
      } else if (id === 'weapon') {
        setHasWeapon((prev) => !prev);
        playSpellCastSound('slash');
        vfxRef.current?.spawnShockwave(playerPosRef.current, '#eab338', 2.6);
      } else if (id === 'invisibility' || id === 'phantom_cloak') {
        setInvisTimer(getInvisibilityDuration(level, INVISIBILITY_DURATION));
        setSpellCastCounter((c) => c + 1);
        playSpellCastSound('dash');
        vfxRef.current?.spawnShockwave(playerPosRef.current, '#c084fc', 3.2);
        showCastBanner(`✦ ${masterDef?.name ?? 'Invisibility'} (Lv.${level})`);
      } else if (id === 'mend_pulse') {
        const healAmount = masterDef
          ? Math.round(getCardPowerAtLevel(masterDef, level))
          : 25 + 5 * (level - 1);
        setPlayerHp((prev) => Math.min(styledMaxHp, prev + healAmount));
        setSpellCastCounter((c) => c + 1);
        vfxRef.current?.castMendPulse(playerPosRef.current);
        showCastBanner(`✦ Mend Pulse (Lv.${level} · +${healAmount} HP)`);
      } else if (masterDef) {
        if (deckOwned && deckOwned.charges !== null) {
          deckConsumeCharge(id);
        }
        setSpellCastCounter((c) => c + 1);
        const power = getCardPowerAtLevel(masterDef, level);
        const searingMult = searingBuffTimer > 0 ? 1.3 : 1;
        const origin = playerPosRef.current;
        const yaw = playerYawRef.current;

        switch (id) {
          case 'ignis_bolt':
            vfxRef.current?.castIgnisBolt(origin, yaw, power, searingMult);
            break;
          case 'crimson_cleave':
            vfxRef.current?.castCrimsonCleave(origin, yaw, power, searingMult);
            break;
          case 'blaze_nova':
            vfxRef.current?.castBlazeNova(origin, power, searingMult);
            break;
          case 'flame_spiral':
            vfxRef.current?.castFlameSpiral(origin, yaw, 0.25);
            break;
          case 'titan_surge':
            combatBridgeRef.current?.triggerSpellDash?.(21);
            vfxRef.current?.castTitanSurge(origin, yaw, power, searingMult);
            break;
          case 'searing_brand':
            setSearingBuffTimer(8);
            vfxRef.current?.castSearingBrand(origin, yaw, power);
            break;
          case 'gravity_snare':
            vfxRef.current?.castGravitySnare(origin, yaw, power);
            break;
          case 'hook_tether':
            vfxRef.current?.castHookTether(origin, yaw, power);
            break;
          case 'windstep':
            setWindstepTimer(7);
            vfxRef.current?.castPulseWave(origin, 3.2, 0, 0, '#22d3ee', 'dash');
            break;
          case 'astral_passage':
            vfxRef.current?.castPulseWave(origin, 3.2, 0, 0, '#a855f7', 'dash');
            combatBridgeRef.current?.blinkForward?.(13);
            vfxRef.current?.spawnShockwave(playerPosRef.current, '#d8b4fe', 4.0);
            break;
          case 'aegis_barrier': {
            const shieldAmt = Math.round(power);
            shieldHpRef.current = shieldAmt;
            setShieldHp(shieldAmt);
            vfxRef.current?.castPulseWave(origin, 3.8, 0, 0, '#6366f1', 'shield');
            break;
          }
          case 'veil_sanctuary':
            setVeilTimer(8);
            vfxRef.current?.castSanctuaryDome(origin, 8);
            break;
          case 'iron_resolve':
            setIronResolveTimer(6);
            vfxRef.current?.castPulseWave(origin, 3.4, 0, 0, '#94a3b8', 'shield');
            break;
          case 'stone_bulwark':
            stoneBulwarkPowerRef.current = Math.round(power);
            setStoneBulwarkActive(true);
            vfxRef.current?.castPulseWave(origin, 3.0, 0, 0, '#a8a29e', 'shield');
            break;
          case 'mirage_decoy':
            vfxRef.current?.castMirageDecoy(origin, yaw, 5.5);
            break;
          case 'spell_nullifier':
            vfxRef.current?.castPulseWave(origin, 6.5, 18, 9.5, '#e879f9', 'gravity');
            break;
          case 'binder_insight':
            setSearingBuffTimer(10);
            vfxRef.current?.castPulseWave(origin, 9.5, 0, 0, '#f59e0b', 'shield');
            break;
          case 'arcane_siphon':
            setCardCooldowns((prev) => tickCardCooldowns(prev, 2.5));
            vfxRef.current?.castPulseWave(origin, 5.2, 16, 4.5, '#8b5cf6', 'gravity');
            break;
          case 'i_am_atomic': {
            if (isAtomicActive) return false;
            forceDismissGrimoire();
            setHasWeapon(true);
            const nextId = ++atomicTriggerSeqRef.current;
            lastAtomicBannerPhaseRef.current = 'transformation';
            setAtomicPhase('transformation');
            setAtomicAtmosphere(0.14);
            setAtomicTrigger({ id: nextId, power, searingMult });
            showCastBanner('✦ "I... Am... Atomic..."');
            recordUsage(id);
            if (cd > 0) setCardCooldowns((prev) => ({ ...prev, [id]: cd }));
            return true;
          }
          case 'igris_wrath': {
            if (combatBridgeRef.current?.isIgrisCharging?.()) {
              combatBridgeRef.current?.releaseIgrisArrow?.();
              return true;
            }
            forceDismissGrimoire();
            const started = combatBridgeRef.current?.startIgrisCharge?.(power, searingMult);
            if (!started) return false;
            igrisPendingCooldownRef.current = cd;
            showCastBanner('✦ IGRIS WRATH · OPEN FURNACE — HOLD TO CHARGE, RELEASE / LMB TO FIRE');
            recordUsage(id);
            return true;
          }
          default:
            vfxRef.current?.castPulseWave(origin, 3.6, power, 4.0, masterDef.accentColor, 'fire');
            break;
        }

        if (id === 'flame_spiral') {
          showCastBanner('✦ Flame Spiral (Lv.' + level + ' · -25% Target HP)');
        } else if (id !== 'i_am_atomic') {
          showCastBanner(
            power > 0
              ? `✦ ${masterDef.name} (Lv.${level} · Power ${power})`
              : `✦ ${masterDef.name} (Lv.${level})`
          );
        }
      } else if (id === 'accompany' || id === 'return') {
        handleReturnGrimoireToCompanion();
        setMapTravelMode(id === 'accompany' ? 'accompany' : 'return');
        setIsMapOpen(true);
        recordUsage(id);
        return true;
      } else if (id === 'magnetic_force') {
        setSpellModalError(null);
        setAcceptedCompanions([]);
        setSpellModalCard(id as SpellTravelCardId);
        if (isMultiplayerActive && signalRRef.current) {
          void signalRRef.current.getSpellTravelContext().then((ctx) => {
            if (ctx) setSpellContext(ctx);
          });
        } else {
          setSpellContext({
            visitedTownIds: Array.from(offlineVisitedTownsRef.current),
            metPlayers: [],
            allTowns: getOfflineTowns(),
          });
        }
        recordUsage(id);
        return true;
      } else if (id === 'drift') {
        if (isMultiplayerActive && signalRRef.current) {
          void signalRRef.current.activateSpellTravel({ cardId: 'drift' }).then((res) => {
            if (res.success && cd > 0) {
              setCardCooldowns((prev) => ({ ...prev, [id]: cd }));
            }
          });
        } else {
          const undiscovered = getOfflineTowns().filter(
            (t) => !offlineVisitedTownsRef.current.has(t.id)
          );
          const pool = undiscovered.length > 0 ? undiscovered : getOfflineTowns();
          const chosen = pool[Math.floor(Math.random() * pool.length)];
          startOfflineTravel(
            createOfflineSpellTravelEvent(
              'drift',
              LOCAL_PLAYER_ID,
              {
                x: playerPosRef.current.x,
                y: playerPosRef.current.y,
                z: playerPosRef.current.z,
              },
              { x: chosen.x, y: chosen.y, z: chosen.z, label: chosen.name }
            )
          );
          if (cd > 0) setCardCooldowns((prev) => ({ ...prev, [id]: cd }));
        }
        recordUsage(id);
        return true;
      } else if (id === 'summon_weapon') {
        if (isMultiplayerActive && signalRRef.current) {
          void signalRRef.current.activateSummonRandomWeapon().then((res) => {
            if (res.success && cd > 0) {
              setCardCooldowns((prev) => ({ ...prev, [id]: cd }));
            }
          });
        } else {
          const chosenWeapon =
            SPELL_WEAPON_POOL[Math.floor(Math.random() * SPELL_WEAPON_POOL.length)];
          const ev: WeaponSummonEvent = {
            eventId: `offline-ws-${Date.now()}`,
            playerId: LOCAL_PLAYER_ID,
            weaponType: chosenWeapon,
            startTimestampMs: Date.now(),
            durationMs: 1500,
            localStartPerfMs: performance.now(),
          };
          setActiveWeaponSummons((prev) => [...prev, ev]);
          setEquippedWeaponType(chosenWeapon);
          setHasWeapon(true);
          window.setTimeout(() => {
            setActiveWeaponSummons((prev) => prev.filter((w) => w.eventId !== ev.eventId));
          }, ev.durationMs + 200);
          if (cd > 0) setCardCooldowns((prev) => ({ ...prev, [id]: cd }));
        }
        recordUsage(id);
        return true;
      } else {
        return false;
      }

      recordUsage(id);
      if (cd > 0) {
        setCardCooldowns((prev) => ({ ...prev, [id]: cd }));
      }
      return true;
    },
    [
      isDead,
      activeLoadout,
      cardCooldowns,
      deckState.ownedCards,
      deckState.combatStyle,
      isAtomicCinematicLocked,
      isAtomicActive,
      searingBuffTimer,
      styledMaxHp,
      deckEquipCard,
      deckConsumeCharge,
      recordUsage,
      showCastBanner,
      isMultiplayerActive,
      startOfflineTravel,
    ]
  );

  const handleEquipCard = useCallback(
    (cardId: AnyCardId, slotIndex: ActiveCardSlotIndex) => {
      deckEquipCard(cardId, slotIndex);
      recordUsage(cardId);
    },
    [deckEquipCard, recordUsage]
  );

  const handleUnequipSlot = useCallback(
    (slotIndex: ActiveCardSlotIndex) => {
      const removed = activeLoadout.slots[slotIndex];
      deckUnequipSlot(slotIndex);
      if (removed === 'flight' || removed === 'gale_flight') setIsFlying(false);
      if (removed === 'weapon') setHasWeapon(false);
    },
    [activeLoadout, deckUnequipSlot]
  );

  const applyRewardGrantToInventory = useCallback(
    (grant: RaidRewardGrant) => {
      for (const item of grant.items) {
        if (item.cardId) {
          deckGrantCopy(item.cardId, item.quantity);
        }
      }
      setCardMaterials((prev) => {
        const next = { ...prev };
        for (const item of grant.items) {
          if (!item.cardId) {
            next[item.id] = (next[item.id] ?? 0) + item.quantity;
          }
        }
        return next;
      });
    },
    [deckGrantCopy]
  );

  const hasActiveCooldowns = Object.keys(cardCooldowns).length > 0;
  useEffect(() => {
    if (!hasActiveCooldowns) return;
    const interval = window.setInterval(() => {
      setCardCooldowns((prev) => tickCardCooldowns(prev, 0.2));
    }, 200);
    return () => window.clearInterval(interval);
  }, [hasActiveCooldowns]);

  const handlePlayerHit = useCallback(
    (damage: number, sourceId: string) => {
      if (playerHp <= 0 || isAtomicCinematicLocked) return;
      const now = performance.now();
      if (now - lastDamageTimeRef.current < PLAYER_DAMAGE_COOLDOWN * 1000) {
        return;
      }

      const isBlocking = combatBridgeRef.current?.isBlocking() ?? false;
      let mitigatedIncoming = calculateMitigatedDamage(
        damage,
        'physical',
        deckState.combatStyle
      );

      if (ironResolveTimer > 0) {
        mitigatedIncoming = Math.max(1, Math.round(mitigatedIncoming * 0.55));
      }
      if (isAtomicActive) {
        mitigatedIncoming = Math.max(1, Math.round(mitigatedIncoming * 0.5));
      }
      if (veilTimer > 0) {
        mitigatedIncoming = Math.max(1, Math.round(mitigatedIncoming * 0.5));
      }
      if (stoneBulwarkPowerRef.current > 0) {
        const counterDmg = stoneBulwarkPowerRef.current;
        stoneBulwarkPowerRef.current = 0;
        setStoneBulwarkActive(false);
        mitigatedIncoming = Math.max(1, Math.round(mitigatedIncoming * 0.5));
        vfxRef.current?.castPulseWave(
          playerPosRef.current,
          4.8,
          counterDmg,
          10.5,
          '#a8a29e',
          'slash'
        );
      }

      if (shieldHpRef.current > 0) {
        const absorbed = Math.min(shieldHpRef.current, mitigatedIncoming);
        shieldHpRef.current -= absorbed;
        setShieldHp(shieldHpRef.current);
        vfxRef.current?.spawnShockwave(playerPosRef.current, '#818cf8', 2.4);
        mitigatedIncoming -= absorbed;
        if (mitigatedIncoming <= 0) {
          lastDamageTimeRef.current = now;
          return;
        }
      }

      const result = applyPlayerDamage(
        playerHp,
        { amount: mitigatedIncoming, sourceId },
        isBlocking
      );
      if (result.wasBlocked) return;

      lastDamageTimeRef.current = now;
      setPlayerHp(result.nextHp);

      if (result.isFatal) {
        forceDismissGrimoire();
        setIsFlying(false);
        shieldHpRef.current = 0;
        setShieldHp(0);
        setWindstepTimer(0);
        setIronResolveTimer(0);
        setVeilTimer(0);
        setSearingBuffTimer(0);
        stoneBulwarkPowerRef.current = 0;
        setStoneBulwarkActive(false);
        cancelAtomicCinematic();
        combatBridgeRef.current?.triggerDeath();
      } else if (ironResolveTimer <= 0 && !isAtomicCinematicLocked) {
        combatBridgeRef.current?.triggerHitReaction();
      }
    },
    [
      playerHp,
      deckState.combatStyle,
      ironResolveTimer,
      veilTimer,
      isAtomicActive,
      isAtomicCinematicLocked,
      cancelAtomicCinematic,
    ]
  );


  const handleRevive = useCallback(() => {
    setPlayerHp(styledMaxHp);
    setIsFlying(false);
    forceDismissGrimoire();
    shieldHpRef.current = 0;
    setShieldHp(0);
    setWindstepTimer(0);
    setIronResolveTimer(0);
    setVeilTimer(0);
    setSearingBuffTimer(0);
    stoneBulwarkPowerRef.current = 0;
    setStoneBulwarkActive(false);
    cancelAtomicCinematic();
    lastDamageTimeRef.current = 0;
    setWaveResetNonce((n) => n + 1);
    combatBridgeRef.current?.reviveAtStartingPlaza();
  }, [styledMaxHp, cancelAtomicCinematic]);

  const handleWaveCleared = useCallback(
    (completedWave: number, bonusScore: number) => {
      const healAmt = Math.max(15, Math.round(styledMaxHp * 0.25));
      setPlayerHp((prev) => Math.min(styledMaxHp, prev + healAmt));
      showCastBanner(
        `✦ WAVE ${completedWave} CLEARED! (+${bonusScore} PTS · +${healAmt} HP)`
      );
    },
    [styledMaxHp, showCastBanner]
  );

  // Unused raid scaffolding kept cleanly disabled in Step-1 Procedural Arena loop
  void raidSeqRef;
  void nextAutoRaidAtRef;
  void raidUiTick;
  void setRaidUiTick;
  void dismissedRaidIds;
  void setDismissedRaidIds;
  void selectedMapRaidId;
  void setSelectedMapRaidId;
  void trackedRaidId;
  void setTrackedRaidId;
  void createRaidEvent;
  void forceStartGatheringRaid;
  void joinRaid;
  void leaveRaid;
  void rollRaidTier;
  void selectRaidSpawnLocation;
  const spawnPrototypeRaid = useCallback((immediateGathering = false) => {
    const now = Date.now() / 1000;
    const activeCount = raidsRef.current.filter(
      (r) => r.status === 'Upcoming' || r.status === 'Gathering' || r.status === 'InProgress'
    ).length;
    if (activeCount >= DEFAULT_RAID_SCHEDULER_CONFIG.maxSimultaneousRaids) return;

    const seq = raidSeqRef.current++;
    const seed = Math.floor(now * 1000) + seq * 7919;
    const loc = selectRaidSpawnLocation(seed, raidsRef.current, getTerrainHeight);
    if (!loc) return;

    const tier = rollRaidTier(Math.random, DEFAULT_RAID_SCHEDULER_CONFIG.tierProbabilities);
    const raid = createRaidEvent({
      raidId: `raid-${seq}`,
      bossId: FENRIR_BOSS_CONFIG.bossId,
      bossName: FENRIR_BOSS_CONFIG.displayName,
      bossTitle: FENRIR_BOSS_CONFIG.title,
      bossMaxHp: FENRIR_BOSS_CONFIG.maxHp,
      rewardTableId: FENRIR_BOSS_CONFIG.rewardTableId,
      tier,
      location: loc,
      nowSec: now,
      startImmediatelyInGathering: immediateGathering,
    });
    raidsRef.current = [...raidsRef.current.slice(-4), raid];
    if (!activeBossRef.current) {
      activeBossRef.current = createBossEncounterState(raid.raidId, FENRIR_BOSS_CONFIG, loc);
    }
    setRaidUiTick(now);
  }, []);

  // Periodic raid scheduler & lifecycle tick (4Hz UI sync)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = Date.now() / 1000;
      if (now >= nextAutoRaidAtRef.current) {
        spawnPrototypeRaid(false);
        const span =
          DEFAULT_RAID_SCHEDULER_CONFIG.maxIntervalSec -
          DEFAULT_RAID_SCHEDULER_CONFIG.minIntervalSec;
        nextAutoRaidAtRef.current =
          now + DEFAULT_RAID_SCHEDULER_CONFIG.minIntervalSec + Math.random() * span;
      }

      for (const r of raidsRef.current) {
        stepRaidLifecycle(r, now);
        if (
          r.status === 'Completed' &&
          r.completionStatus === 'victory' &&
          !claimedRewardGrant
        ) {
          const res = claimRaidRewards(r, LOCAL_PLAYER_ID);
          if (res.success && res.grant) {
            applyRewardGrantToInventory(res.grant);
            setClaimedRewardGrant(res.grant);
          }
        }
      }

      // Ensure activeBossRef tracks the current Gathering/InProgress raid
      const liveRaid =
        raidsRef.current.find((r) => r.status === 'InProgress') ??
        raidsRef.current.find((r) => r.status === 'Gathering' || r.status === 'Upcoming') ??
        null;
      if (liveRaid && activeBossRef.current?.raidId !== liveRaid.raidId) {
        activeBossRef.current = createBossEncounterState(
          liveRaid.raidId,
          FENRIR_BOSS_CONFIG,
          liveRaid.location
        );
      } else if (!liveRaid) {
        activeBossRef.current = null;
      }

      setRaidUiTick(now);
    }, 250);
    return () => window.clearInterval(timer);
  }, [spawnPrototypeRaid, claimedRewardGrant, applyRewardGrantToInventory]);

  const handleJoinRaid = useCallback((raidId: string) => {
    const raid = raidsRef.current.find((r) => r.raidId === raidId);
    if (!raid) return;
    joinRaid(raid, LOCAL_PLAYER_ID, 'Hunter (You)', Date.now() / 1000);
    setRaidUiTick(Date.now() / 1000);
  }, []);

  const handleLeaveRaid = useCallback((raidId: string) => {
    const raid = raidsRef.current.find((r) => r.raidId === raidId);
    if (!raid) return;
    leaveRaid(raid, LOCAL_PLAYER_ID);
    setRaidUiTick(Date.now() / 1000);
  }, []);

  const handleBeginEncounter = useCallback((raidId: string) => {
    const raid = raidsRef.current.find((r) => r.raidId === raidId);
    if (!raid) return;
    forceStartGatheringRaid(raid, Date.now() / 1000);
    setRaidUiTick(Date.now() / 1000);
  }, []);

  const handleMeleeBossCheck = useCallback(
    (params: MeleeHitCheckParams): boolean => {
      let hitAnything = false;

      // 1. Check PvP hits against alive remote players (server-authoritative damage)
      if (isMultiplayerActive && signalRRef.current) {
        if (hitPvpTargetsRef.current.attackId !== params.attackId) {
          hitPvpTargetsRef.current = { attackId: params.attackId, targets: new Set() };
        }
        for (const rp of Object.values(remoteSnapshotsRef.current)) {
          if (!rp.isAlive || hitPvpTargetsRef.current.targets.has(rp.playerId)) continue;
          const dist = Math.hypot(rp.x - params.playerPos.x, rp.z - params.playerPos.z);
          if (dist <= params.reach + 0.6 && Math.abs(rp.y - params.playerPos.y) < 3.5) {
            hitPvpTargetsRef.current.targets.add(rp.playerId);
            signalRRef.current.requestAttack({
              targetPlayerId: rp.playerId,
              comboStep: params.comboStep,
            });
            hitAnything = true;
          }
        }
      }

      // 2. Check Raid Boss hit
      const boss = activeBossRef.current;
      const raid = raidsRef.current.find((r) => r.raidId === boss?.raidId);
      if (!boss || !raid || raid.status !== 'InProgress' || boss.aiState === 'Defeated') {
        return hitAnything;
      }
      if (hitBossAttackIdRef.current === params.attackId) {
        return hitAnything;
      }

      const dx = boss.position.x - params.playerPos.x;
      const dz = boss.position.z - params.playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > params.reach + 1.2) return hitAnything;

      hitBossAttackIdRef.current = params.attackId;
      const isWeakPoint = boss.weakPointExposed;
      const res = applyBossDamage(boss, FENRIR_BOSS_CONFIG, params.damage, isWeakPoint);
      if (res.appliedDamage <= 0) return false;

      const participant = raid.participants.find((p) => p.playerId === LOCAL_PLAYER_ID);
      if (participant) {
        participant.totalDamageDealt += res.appliedDamage;
        participant.hitsLanded += 1;
      }

      const invD = 1 / (dist || 1);
      vfxRef.current?.spawnHitImpact(
        boss.position,
        dx * invD,
        dz * invD,
        params.color,
        params.isFinisher || res.brokeShield
      );
      handleDamageNumber({
        x: 50,
        y: 36,
        amount: res.appliedDamage,
        isFinisher: params.isFinisher || isWeakPoint,
        comboStep: params.comboStep,
      });

      if (res.defeated) {
        raid.bossHp = 0;
        stepRaidLifecycle(raid, Date.now() / 1000);
        const rewardRes = claimRaidRewards(raid, LOCAL_PLAYER_ID);
        if (rewardRes.success && rewardRes.grant) {
          applyRewardGrantToInventory(rewardRes.grant);
          setClaimedRewardGrant(rewardRes.grant);
        }
      }
      return true;
    },
    [handleDamageNumber, applyRewardGrantToInventory, isMultiplayerActive]
  );

  const handleSpellBossCheck = useCallback(
    (
      pos: { x: number; y: number; z: number },
      radius: number,
      damage: number,
      _label: string,
      isCrit = true,
      maxHpReductionRatio?: number
    ): boolean => {
      const boss = activeBossRef.current;
      const raid = raidsRef.current.find((r) => r.raidId === boss?.raidId);
      if (!boss || !raid || raid.status !== 'InProgress' || boss.aiState === 'Defeated') {
        return false;
      }
      const dx = boss.position.x - pos.x;
      const dz = boss.position.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > radius + 1.5) return false;

      const isWeakPoint = boss.weakPointExposed;
      const resolvedDamage =
        maxHpReductionRatio && maxHpReductionRatio > 0
          ? Math.max(damage, Math.round(FENRIR_BOSS_CONFIG.maxHp * maxHpReductionRatio))
          : damage;
      const res = applyBossDamage(boss, FENRIR_BOSS_CONFIG, resolvedDamage, isWeakPoint);
      if (res.appliedDamage <= 0) return false;

      const participant = raid.participants.find((p) => p.playerId === LOCAL_PLAYER_ID);
      if (participant) {
        participant.totalDamageDealt += res.appliedDamage;
        participant.hitsLanded += 1;
      }

      const invD = 1 / (dist || 1);
      vfxRef.current?.spawnHitImpact(
        boss.position,
        dx * invD,
        dz * invD,
        '#f97316',
        isCrit || res.brokeShield
      );
      handleDamageNumber({
        x: 50,
        y: 36,
        amount: res.appliedDamage,
        isFinisher: isCrit || isWeakPoint,
        comboStep: 4,
      });

      if (res.defeated) {
        raid.bossHp = 0;
        stepRaidLifecycle(raid, Date.now() / 1000);
        const rewardRes = claimRaidRewards(raid, LOCAL_PLAYER_ID);
        if (rewardRes.success && rewardRes.grant) {
          applyRewardGrantToInventory(rewardRes.grant);
          setClaimedRewardGrant(rewardRes.grant);
        }
      }
      return true;
    },
    [handleDamageNumber, applyRewardGrantToInventory]
  );

  const dispatchGameAction = useCallback(
    (action: GameActionId) => {
      if (isDead) {
        if (action === 'revive') handleRevive();
        return;
      }
      if (isAtomicCinematicLocked) return;
      switch (action) {
        case 'toggleGrimoire':
          setIsMapOpen(false);
          handleToggleGrimoire();
          break;
        case 'interactGrimoire':
          if (!isMapOpen) {
            handleInteractGrimoire();
          }
          break;
        case 'toggleMap':
          handleReturnGrimoireToCompanion();
          setIsMapOpen((prev) => !prev);
          break;
        case 'closeOverlay':
          handleReturnGrimoireToCompanion();
          setIsMapOpen(false);
          break;
        case 'atomicBurst':
          handleActivateCard('i_am_atomic', true);
          break;
        case 'igrisWrath':
          handleActivateCard('igris_wrath', true);
          break;
        default: {
          const slotIdx = getSlotIndexForAction(action);
          if (slotIdx !== null) {
            const cardId = activeLoadout.slots[slotIdx];
            if (cardId) handleActivateCard(cardId);
          }
          break;
        }
      }
    },
    [
      isDead,
      isAtomicCinematicLocked,
      isMapOpen,
      handleRevive,
      handleToggleGrimoire,
      handleInteractGrimoire,
      handleReturnGrimoireToCompanion,
      activeLoadout,
      handleActivateCard,
    ]
  );

  // Grimoire, Radial Spell Wheel (Hold Tab) & Island Map keybindings + Revival
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && !isDead && !isGrimoireOpen && !isMapOpen && !isAtomicCinematicLocked) {
        e.preventDefault();
        if (!e.repeat) {
          radialHighlightedRef.current = null;
          setIsRadialOpen(true);
        }
        return;
      }
      if (e.repeat) return;
      const action = resolveKeyboardGameAction(
        e.code,
        isDead,
        isGrimoireOpen,
        isMapOpen
      );
      if (action) {
        if (action === 'igrisWrath') {
          if (!combatBridgeRef.current?.isIgrisCharging?.()) {
            igrisHoldKeyRef.current = e.code;
          }
        } else {
          const slotIdx = getSlotIndexForAction(action);
          if (slotIdx !== null && activeLoadout.slots[slotIdx] === 'igris_wrath') {
            if (!combatBridgeRef.current?.isIgrisCharging?.()) {
              igrisHoldKeyRef.current = e.code;
            }
          }
        }
        dispatchGameAction(action);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (igrisHoldKeyRef.current === e.code) {
        igrisHoldKeyRef.current = null;
        if (combatBridgeRef.current?.isIgrisCharging?.()) {
          combatBridgeRef.current?.releaseIgrisArrow?.();
        }
      }
      if (e.code === 'Tab') {
        e.preventDefault();
        const hoveredCard = radialHighlightedRef.current;
        radialHighlightedRef.current = null;
        setIsRadialOpen(false);
        if (hoveredCard && !isDead && !isAtomicCinematicLocked) {
          handleActivateCard(hoveredCard, true);
        }
      }
    };
    const onWindowBlur = () => {
      radialHighlightedRef.current = null;
      setIsRadialOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [isDead, isGrimoireOpen, isMapOpen, isAtomicCinematicLocked, activeLoadout, dispatchGameAction, handleActivateCard]);

  const activeSceneRaid =
    raidsRef.current.find((r) => r.status === 'InProgress') ??
    raidsRef.current.find((r) => r.status === 'Gathering' || r.status === 'Upcoming') ??
    null;

  const nearbyGatheringRaid =
    raidsRef.current.find(
      (r) =>
        (r.status === 'Gathering' || r.status === 'Upcoming') &&
        Math.hypot(
          r.location.x - playerPosRef.current.x,
          r.location.z - playerPosRef.current.z
        ) <= 17
    ) ?? null;
  void activeSceneRaid;
  void nearbyGatheringRaid;
  void handleJoinRaid;
  void handleLeaveRaid;
  void handleBeginEncounter;

  // Cleanup any active Atomic audio on unmount
  useEffect(() => {
    return () => {
      stopAtomicAudio();
    };
  }, []);

  // Invisibility & active spell buff countdown timers (Atomic timing is driven by Player's delta-time state machine)
  const hasTimedBuffs =
    invisTimer > 0 ||
    windstepTimer > 0 ||
    ironResolveTimer > 0 ||
    veilTimer > 0 ||
    searingBuffTimer > 0;
  useEffect(() => {
    if (!hasTimedBuffs) return;
    const interval = window.setInterval(() => {
      setInvisTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.1) : 0));
      setWindstepTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.1) : 0));
      setIronResolveTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.1) : 0));
      setVeilTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.1) : 0));
      setSearingBuffTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.1) : 0));
    }, 100);
    return () => window.clearInterval(interval);
  }, [hasTimedBuffs]);

  const isInvisible = invisTimer > 0;
  const isShadowSovereign = isAtomicActive;

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
      <Canvas
        shadows="soft"
        dpr={[1, 2]}
        gl={{
          antialias: false,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        camera={{ fov: 60, near: 0.15, far: 16000, position: [0, 31, -8] }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <WorldAtmosphere
          playerPosRef={playerPosRef}
          atomicIntensity={atomicAtmosphere}
        />

        <Environment resolution={256}>
          <Lightformer
            form="rect"
            intensity={1.5}
            color="#bfe4ff"
            position={[0, 12, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[24, 24, 1]}
          />
          <Lightformer
            form="circle"
            intensity={2.6}
            color="#fff4db"
            position={[14, 9, -8]}
            scale={[8, 8, 1]}
          />
          <Lightformer
            form="rect"
            intensity={0.95}
            color="#cbe6ff"
            position={[-12, 5, 10]}
            rotation={[0, -Math.PI / 4, 0]}
            scale={[18, 10, 1]}
          />
          <Lightformer
            form="rect"
            intensity={0.65}
            color="#5b7c4e"
            position={[0, -8, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[24, 24, 1]}
          />
        </Environment>

        <SceneErrorBoundary label="World">
          <Suspense fallback={null}>
            <PhotorealProceduralWorld
              playerPosRef={playerPosRef}
              reducedEffects={reducedEffects}
            />
          </Suspense>
        </SceneErrorBoundary>

        <SceneErrorBoundary label="Enemies">
          <ProceduralEnemies
            enemiesRef={enemiesRef}
            playerPosRef={playerPosRef}
            isInvisible={isInvisible}
            isFlying={isFlying}
            isPlayerDead={isDead}
            keepClearRadius={isAtomicCinematicLocked ? 4.2 : 1.75}
            waveResetNonce={waveResetNonce}
            getGroundHeightFn={getPhotorealGroundHeight}
            resolveCollisionFn={resolvePhotorealCollision}
            maxRadius={PHOTOREAL_WORLD_HALF_EXTENT}
            onPlayerHit={handlePlayerHit}
            onWaveStatusChange={setWaveStatus}
            onWaveCleared={handleWaveCleared}
          />
        </SceneErrorBoundary>

        <CombatVFX
          ref={vfxRef}
          enemiesRef={enemiesRef}
          playerPosRef={playerPosRef}
          shieldActive={shieldHp > 0 || ironResolveTimer > 0}
          windstepActive={windstepTimer > 0}
          reducedEffects={reducedEffects}
          getGroundHeightFn={getPhotorealGroundHeight}
          onDamageNumber={handleDamageNumber}
          onHitBossAt={handleSpellBossCheck}
        />

        {resolvedPlayerModelUrl && (
          <SceneErrorBoundary
            label="Player"
            fallback={
              <Suspense fallback={null}>
                <Player
                  modelUrl="/models/human.glb"
                  appearanceConfig={characterConfig}
                  combatStyle={deckState.combatStyle}
                  playerPosRef={playerPosRef}
                  playerYawRef={playerYawRef}
                  enemiesRef={enemiesRef}
                  isFlying={isFlying}
                  hasWeapon={hasWeapon}
                  isInvisible={isInvisible}
                  isGrimoireOpen={isGrimoireOpen || isMapOpen}
                  isRadialOpen={isRadialOpen}
                  grimoireStateRef={grimoireStateRef}
                  onGrimoireModeChange={setGrimoireMode}
                  onInteractGrimoire={handleInteractGrimoire}
                  isDead={isDead}
                  spellCastCounter={spellCastCounter}
                  weaponType={equippedWeaponType}
                  activeTravel={
                    activeTravels.find((t) =>
                      t.participantPlayerIds.includes(mpLocalPlayerId ?? LOCAL_PLAYER_ID)
                    ) ?? null
                  }
                  localPlayerId={mpLocalPlayerId ?? LOCAL_PLAYER_ID}
                  flightSpeedMultiplier={
                    getFlightSpeedMultiplier(deckState.ownedCards['gale_flight']?.level ?? 1) *
                    (isAtomicDomainBuffed ? 1.35 : 1)
                  }
                  moveSpeedMultiplier={
                    (windstepTimer > 0 ? 1.4 : 1) * (isAtomicDomainBuffed ? 1.35 : 1)
                  }
                  weaponAttackBonus={
                    getWeaponAttackBonus(deckState.ownedCards['weapon']?.level ?? 1) +
                    (searingBuffTimer > 0 ? 8 : 0) +
                    (isAtomicDomainBuffed ? 25 : 0)
                  }
                  isAtomicTransforming={isAtomicCinematicLocked}
                  isShadowSovereign={isShadowSovereign}
                  atomicRemainingSec={atomicDomainTimer}
                  atomicTrigger={atomicTrigger}
                  atomicCancelNonce={atomicCancelNonce}
                  onAtomicStateChange={handleAtomicStateChange}
                  onIgrisChargeChange={handleIgrisChargeChange}
                  onIgrisArrowFired={handleIgrisArrowFired}
                  reducedEffects={reducedEffects}
                  worldPhysics={PHOTOREAL_WORLD_PHYSICS}
                  isCardCastingLocked={isAtomicCinematicLocked}
                  initialSpawn={mpLocalSpawn}
                  characterName={isMultiplayerActive ? mpCharacterName : null}
                  onLocalStateBroadcast={isMultiplayerActive ? handleLocalStateBroadcast : undefined}
                  combatBridgeRef={combatBridgeRef}
                  touchBridgeRef={touchBridgeRef}
                  vfxRef={vfxRef}
                  onDamageNumber={handleDamageNumber}
                  onMeleeHitCheck={handleMeleeBossCheck}
                  onComboHit={handleComboHit}
                  onFallDamage={(dmg) => handlePlayerHit(dmg, 'fall_impact')}
                  onPointerLockChange={setPointerLocked}
                />
              </Suspense>
            }
          >
            <Suspense fallback={null}>
              <Player
                modelUrl={resolvedPlayerModelUrl}
                appearanceConfig={characterConfig}
                combatStyle={deckState.combatStyle}
                playerPosRef={playerPosRef}
                playerYawRef={playerYawRef}
                enemiesRef={enemiesRef}
                isFlying={isFlying}
                hasWeapon={hasWeapon}
                isInvisible={isInvisible}
                isGrimoireOpen={isGrimoireOpen || isMapOpen}
                isRadialOpen={isRadialOpen}
                grimoireStateRef={grimoireStateRef}
                onGrimoireModeChange={setGrimoireMode}
                onInteractGrimoire={handleInteractGrimoire}
                isDead={isDead}
                spellCastCounter={spellCastCounter}
                weaponType={equippedWeaponType}
                activeTravel={
                  activeTravels.find((t) =>
                    t.participantPlayerIds.includes(mpLocalPlayerId ?? LOCAL_PLAYER_ID)
                  ) ?? null
                }
                localPlayerId={mpLocalPlayerId ?? LOCAL_PLAYER_ID}
                flightSpeedMultiplier={
                  getFlightSpeedMultiplier(deckState.ownedCards['gale_flight']?.level ?? 1) *
                  (isAtomicDomainBuffed ? 1.35 : 1)
                }
                moveSpeedMultiplier={
                  (windstepTimer > 0 ? 1.4 : 1) * (isAtomicDomainBuffed ? 1.35 : 1)
                }
                weaponAttackBonus={
                  getWeaponAttackBonus(deckState.ownedCards['weapon']?.level ?? 1) +
                  (searingBuffTimer > 0 ? 8 : 0) +
                  (isAtomicDomainBuffed ? 25 : 0)
                }
                isAtomicTransforming={isAtomicCinematicLocked}
                isShadowSovereign={isShadowSovereign}
                atomicRemainingSec={atomicDomainTimer}
                atomicTrigger={atomicTrigger}
                atomicCancelNonce={atomicCancelNonce}
                onAtomicStateChange={handleAtomicStateChange}
                onIgrisChargeChange={handleIgrisChargeChange}
                onIgrisArrowFired={handleIgrisArrowFired}
                reducedEffects={reducedEffects}
                worldPhysics={PHOTOREAL_WORLD_PHYSICS}
                isCardCastingLocked={isAtomicCinematicLocked}
                initialSpawn={mpLocalSpawn}
                characterName={isMultiplayerActive ? mpCharacterName : null}
                onLocalStateBroadcast={isMultiplayerActive ? handleLocalStateBroadcast : undefined}
                combatBridgeRef={combatBridgeRef}
                touchBridgeRef={touchBridgeRef}
                vfxRef={vfxRef}
                onDamageNumber={handleDamageNumber}
                onMeleeHitCheck={handleMeleeBossCheck}
                onComboHit={handleComboHit}
                onFallDamage={(dmg) => handlePlayerHit(dmg, 'fall_impact')}
                onPointerLockChange={setPointerLocked}
              />
            </Suspense>
          </SceneErrorBoundary>
        )}

        <SceneErrorBoundary label="RemotePlayers">
          <Suspense fallback={null}>
            {isMultiplayerActive &&
              mpRoomPlayers
                .filter((p) => p.playerId !== mpLocalPlayerId)
                .map((rp) => (
                  <RemotePlayer
                    key={rp.playerId}
                    initialSnapshot={rp}
                    snapshotsRef={remoteSnapshotsRef}
                    activeTravels={activeTravels}
                  />
                ))}
          </Suspense>
        </SceneErrorBoundary>

        <SceneErrorBoundary label="TravelVFX">
          <Suspense fallback={null}>
            <CardTravelEffects
              activeTravels={activeTravels}
              activeWeaponSummons={activeWeaponSummons}
              playerPositions={{
                [mpLocalPlayerId ?? LOCAL_PLAYER_ID]: {
                  x: playerPosRef.current.x,
                  y: playerPosRef.current.y,
                  z: playerPosRef.current.z,
                },
                ...Object.fromEntries(
                  Object.entries(remoteSnapshotsRef.current).map(([pid, s]) => [
                    pid,
                    { x: s.x, y: s.y, z: s.z },
                  ])
                ),
              }}
            />
          </Suspense>
        </SceneErrorBoundary>

        <SceneErrorBoundary label="GatherVFX">
          <Suspense fallback={null}>
            <GatherSpellVFX
              active={false}
              originRef={playerPosRef}
              accentColor={characterConfig.colors.staffOrb}
            />
          </Suspense>
        </SceneErrorBoundary>
        <CinematicPostProcessing
          reducedEffects={reducedEffects}
          bloomStrength={
            atomicPhase === 'detonation'
              ? 0.34
              : atomicPhase === 'charging'
                ? 0.28
                : atomicPhase === 'transformation'
                  ? 0.26
                  : isShadowSovereign
                    ? 0.24
                    : 0.2
          }
        />
      </Canvas>

      {isGrimoireOpen && !isDead && (
        <GrimoireOverlay
          isOpen={isGrimoireOpen && !isDead}
          isFlying={isFlying}
          hasWeapon={hasWeapon}
          isInvisible={isInvisible}
          deckState={deckState}
          onDeckStateChange={setDeckState}
          loadout={activeLoadout}
          cooldowns={cardCooldowns}
          onActivateCard={(cardId) => handleActivateCard(cardId, true)}
          onEquipCard={handleEquipCard}
          onUnequipSlot={handleUnequipSlot}
          onClose={handleReturnGrimoireToCompanion}
          onDismissBook={handleToggleGrimoire}
        />
      )}
      <RadialSpellWheel
        isOpen={isRadialOpen && !isGrimoireOpen && !isMapOpen && !isDead}
        deckState={deckState}
        loadout={activeLoadout}
        cooldowns={cardCooldowns}
        onCastCard={(cardId) => handleActivateCard(cardId, true)}
        onHighlightChange={(cardId) => {
          radialHighlightedRef.current = cardId;
        }}
        onOpenFullGrimoire={() => {
          radialHighlightedRef.current = null;
          setIsRadialOpen(false);
          handleOpenGrimoireInspectionDirect();
        }}
        onClose={() => {
          radialHighlightedRef.current = null;
          setIsRadialOpen(false);
        }}
      />
      <HUD
        playerName={characterConfig.playerName}
        hp={playerHp}
        maxHp={styledMaxHp}
        shieldHp={shieldHp}
        windstepActive={windstepTimer > 0}
        ironResolveActive={ironResolveTimer > 0}
        searingActive={searingBuffTimer > 0}
        stoneBulwarkActive={stoneBulwarkActive}
        atomicPhase={atomicPhase}
        atomicSubPhase={atomicSubPhase}
        atomicTransforming={isAtomicCinematicLocked}
        atomicDomainTimer={atomicDomainTimer}
        atomicFlash={atomicFlash}
        reducedEffects={reducedEffects}
        onToggleReducedEffects={toggleReducedEffects}
        isDead={isDead}
        isFlying={isFlying}
        hasWeapon={hasWeapon}
        invisTimer={invisTimer}
        isGrimoireOpen={isGrimoireOpen}
        grimoireMode={grimoireMode}
        onInteractGrimoire={handleInteractGrimoire}
        hideKeyboardHints={isTouchVisible}
        damageNumbers={damageNumbers}
        comboCount={comboState.count}
        comboStep={comboState.step}
        comboAttackName={comboState.attackName}
        comboTimer={comboState.timer}
        loadout={activeLoadout}
        cooldowns={cardCooldowns}
        onActivateSlotCard={handleActivateCard}
        multiplayerStatus={null}
        onRevive={handleRevive}
        deckState={deckState}
        castBanner={castBanner}
        igrisCharge={igrisChargeUi}
        waveStatus={waveStatus}
        showInlineFlashStep={!isTouchVisible}
        onFlashStepStart={() => {
          touchBridgeRef.current?.setAction('flashStep', true);
          touchBridgeRef.current?.triggerFlashStep?.();
        }}
        onFlashStepEnd={() => {
          touchBridgeRef.current?.setAction('flashStep', false);
        }}
      />
      <IslandMapModal
        isOpen={isMapOpen && !isDead}
        raids={raidsRef.current}
        playerPos={{
          x: playerPosRef.current.x,
          y: playerPosRef.current.y,
          z: playerPosRef.current.z,
        }}
        playerYaw={playerYawRef.current}
        remotePlayers={mpRoomPlayers}
        nowSec={raidUiTick}
        selectedRaidId={selectedMapRaidId}
        trackedRaidId={trackedRaidId}
        travelMode={mapTravelMode}
        travelLandmarks={allTravelLandmarks}
        onSelectTravelDestination={handleSelectMapTravel}
        onCancelTravelMode={() => setMapTravelMode(null)}
        onSelectRaid={setSelectedMapRaidId}
        onTrackRaid={setTrackedRaidId}
        onSpawnPrototypeRaid={() => spawnPrototypeRaid(false)}
        onClose={() => {
          setIsMapOpen(false);
          setMapTravelMode(null);
        }}
      />
      <RaidRewardModal
        grant={claimedRewardGrant}
        onClose={() => setClaimedRewardGrant(null)}
      />
      <SpellCardModal
        cardId={spellModalCard}
        context={spellContext}
        acceptedCompanions={acceptedCompanions}
        errorMessage={spellModalError}
        isBusy={spellModalBusy}
        onInviteCompanions={(targetIds, label) => {
          void signalRRef.current?.inviteToAccompany(targetIds, label);
        }}
        onConfirmTravel={handleConfirmSpellTravel}
        onClose={() => setSpellModalCard(null)}
      />
      <AccompanyInviteBanner
        invite={pendingAccompanyInvite}
        onRespond={(inviteId, accept) => {
          void signalRRef.current?.respondAccompanyInvite(inviteId, accept);
          setPendingAccompanyInvite(null);
        }}
      />
      <MobileControls
        touchBridgeRef={touchBridgeRef}
        isFlying={isFlying}
        hasWeapon={hasWeapon}
        isGrimoireOpen={isGrimoireOpen || isDead}
        isMapOpen={isMapOpen}
        onVisibilityChange={setIsTouchVisible}
        onToggleGrimoire={() => dispatchGameAction('toggleGrimoire')}
        onToggleMap={() => dispatchGameAction('toggleMap')}
      />
    </div>
  );

}

export default App;
