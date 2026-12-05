import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { CARD_DEFINITIONS, LANDMARKS } from './types/game';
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
import {
  getArmorBonuses,
  usePlayerPersistenceStore,
} from './core/playerPersistenceStore';
import {
  SAFE_CITY_SPAWN,
  findNearestInteractiveBuilding,
  isInsideSafeCityDome,
  type InteractiveBuildingSpec,
} from './world/safeCity';
import { getTerrainHeight } from './world/terrain';
import {
  PHOTOREAL_WORLD_HALF_EXTENT,
  getPhotorealGroundHeight,
  resolvePhotorealCollision,
} from './world/photorealWorld';
import { PHOTOREAL_WORLD_PHYSICS } from './systems/worldPhysics';
import { PhotorealProceduralWorld } from './components/PhotorealProceduralWorld';
import { GreedIslandSanctuary } from './components/environment/GreedIslandSanctuary';
import { ISLAND_OVERLOOK_SPAWN } from './world/islandEnvironment';
import { SafeSanctuaryCity } from './components/SafeSanctuaryCity';
import { CityBuildingModal } from './components/CityBuildingModal';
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
  SpellTravelCardId,
  SpellTravelContext,
  SpellTravelEvent,
  SpellWeaponType,
  WeaponSummonEvent,
} from './domain/cards/spellTravel';

const LOCAL_PLAYER_ID = 'local-player';
const EMPTY_PLAYER_POSITIONS: Record<string, { x: number; y: number; z: number }> = {};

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

  const {
    persistence,
    buyItem,
    materializeItem,
    useBestPotion,
    interactWithBuilding,
    markBuildingDiscovered,
    equipArmor,
    addJenny,
    savePosition,
  } = usePlayerPersistenceStore();

  const armorBonuses = useMemo(
    () => getArmorBonuses(persistence.equippedArmorId),
    [persistence.equippedArmorId]
  );

  const styledMaxHp =
    computeStyledMaxHp(deckState.combatStyle, 1) +
    armorBonuses.hpBonus +
    persistence.wellRestedBonusHp;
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
  const [activeBuildingModal, setActiveBuildingModal] = useState<InteractiveBuildingSpec | null>(
    null
  );
  const isShopOpen = activeBuildingModal !== null;
  const [isInSafeDome, setIsInSafeDome] = useState<boolean>(() => {
    const sp = persistence.lastPosition ?? {
      x: ISLAND_OVERLOOK_SPAWN.x,
      y: getPhotorealGroundHeight(ISLAND_OVERLOOK_SPAWN.x, ISLAND_OVERLOOK_SPAWN.z),
      z: ISLAND_OVERLOOK_SPAWN.z,
    };
    return isInsideSafeCityDome(sp.x, sp.z, sp.y);
  });
  const [nearbyBuilding, setNearbyBuilding] = useState<InteractiveBuildingSpec | null>(() => {
    const sp = persistence.lastPosition ?? {
      x: ISLAND_OVERLOOK_SPAWN.x,
      y: getPhotorealGroundHeight(ISLAND_OVERLOOK_SPAWN.x, ISLAND_OVERLOOK_SPAWN.z),
      z: ISLAND_OVERLOOK_SPAWN.z,
    };
    return findNearestInteractiveBuilding(sp.x, sp.y, sp.z);
  });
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
  const [equippedWeaponType] = useState<SpellWeaponType>('Sword');
  const [activeTravels, setActiveTravels] = useState<SpellTravelEvent[]>([]);
  const [activeWeaponSummons] = useState<WeaponSummonEvent[]>([]);
  const [spellModalCard, setSpellModalCard] = useState<SpellTravelCardId | null>(null);
  const [spellContext] = useState<SpellTravelContext | null>(null);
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

  


  const initialSpawnPoint = useMemo(() => {
    const lp = persistence.lastPosition;
    if (
      lp &&
      Number.isFinite(lp.x) &&
      Number.isFinite(lp.z) &&
      Math.hypot(lp.x, lp.z) <= PHOTOREAL_WORLD_HALF_EXTENT - 4
    ) {
      return { x: lp.x, y: getPhotorealGroundHeight(lp.x, lp.z), z: lp.z };
    }
    return {
      x: ISLAND_OVERLOOK_SPAWN.x,
      y: getPhotorealGroundHeight(ISLAND_OVERLOOK_SPAWN.x, ISLAND_OVERLOOK_SPAWN.z),
      z: ISLAND_OVERLOOK_SPAWN.z,
    };
    // Initial mount spawn only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const playerPosRef = useRef<THREE.Vector3>(
    new THREE.Vector3(initialSpawnPoint.x, initialSpawnPoint.y, initialSpawnPoint.z)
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
        const next = prev.timer - 0.2;
        if (next <= 0) return { count: 0, step: 0, attackName: '', timer: 0 };
        return { ...prev, timer: next };
      });
    }, 200);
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

  // Poll Safe City Anti-Magic Dome, interactive building proximity & position persistence
  const lastSavedPosRef = useRef<{ x: number; y: number; z: number; t: number }>({
    x: initialSpawnPoint.x,
    y: initialSpawnPoint.y,
    z: initialSpawnPoint.z,
    t: 0,
  });
  const wasInDomeRef = useRef<boolean>(isInSafeDome);
  useEffect(() => {
    const interval = window.setInterval(() => {
      const p = playerPosRef.current;
      const inside = isInsideSafeCityDome(p.x, p.z, p.y);
      const nearBldg = findNearestInteractiveBuilding(p.x, p.y, p.z);

      if (inside !== wasInDomeRef.current) {
        wasInDomeRef.current = inside;
        setIsInSafeDome(inside);
        if (inside) {
          setIsFlying(false);
          if (isAtomicActive) {
            cancelAtomicCinematic();
          }
          showCastBanner('✦ Antokiba Haven — Anti-Magic Dome Sealed (No Magic Inside)');
        } else {
          showCastBanner('✦ Beyond the Sanctuary Dome — Magic & Card Materialization Unlocked!');
        }
      } else if (inside && isFlying) {
        setIsFlying(false);
      }

      setNearbyBuilding((prev) => (prev?.id === nearBldg?.id ? prev : nearBldg));

      const now = performance.now();
      const prev = lastSavedPosRef.current;
      const movedDist = Math.hypot(p.x - prev.x, p.z - prev.z);
      if (movedDist > 2.5 && now - prev.t > 1200) {
        lastSavedPosRef.current = { x: p.x, y: p.y, z: p.z, t: now };
        savePosition(p.x, p.y, p.z);
      }
    }, 150);
    return () => window.clearInterval(interval);
  }, [isAtomicActive, isFlying, cancelAtomicCinematic, savePosition, showCastBanner]);

  const handleOpenBuilding = useCallback(
    (building: InteractiveBuildingSpec) => {
      markBuildingDiscovered(building.id);
      setActiveBuildingModal(building);
    },
    [markBuildingDiscovered]
  );

  const handlePerformBuildingAction = useCallback(
    (building: InteractiveBuildingSpec) => {
      const res = interactWithBuilding({
        buildingId: building.id,
        buildingName: building.name,
        rewardJenny: building.rewardJenny,
        grantPotionCardId: building.grantPotionCardId,
        wellRestedBonusHp: building.wellRestedBonusHp,
        healAmount: building.healAmount,
      });
      if (building.healAmount && building.healAmount > 0) {
        const nextMax =
          styledMaxHp +
          (building.wellRestedBonusHp &&
          building.wellRestedBonusHp > persistence.wellRestedBonusHp
            ? building.wellRestedBonusHp - persistence.wellRestedBonusHp
            : 0);
        setPlayerHp((prev) => Math.min(nextMax, prev + building.healAmount!));
        vfxRef.current?.castMendPulse(playerPosRef.current);
      } else {
        playSpellCastSound('shield');
      }
      showCastBanner(`✦ ${building.name}: ${res.message}`);
      return { success: res.success, message: res.message };
    },
    [
      interactWithBuilding,
      persistence.wellRestedBonusHp,
      styledMaxHp,
      showCastBanner,
    ]
  );

  const handleMaterializeCard = useCallback(
    (itemId: string) => {
      const p = playerPosRef.current;
      const inDome = isInsideSafeCityDome(p.x, p.z, p.y);
      const res = materializeItem(itemId, inDome);
      showCastBanner(`✦ ${res.message}`);
      if (res.success) {
        playSpellCastSound('shield');
        vfxRef.current?.spawnShockwave(playerPosRef.current, '#10b981', 3.4);
      }
      return res;
    },
    [materializeItem, showCastBanner]
  );

  const handleUsePotion = useCallback(() => {
    if (isDead) return;
    if (playerHp >= styledMaxHp) {
      showCastBanner('✦ HP is already full!');
      return;
    }
    const res = useBestPotion();
    if (!res.success) {
      showCastBanner('✦ No materialized Potions ready! Buy at Antokiba Shop & Gain! outside.');
      return;
    }
    setPlayerHp((prev) => Math.min(styledMaxHp, prev + res.healAmount));
    vfxRef.current?.castMendPulse(playerPosRef.current);
    showCastBanner(`✦ ${res.itemName ?? 'Potion'} (+${res.healAmount} HP)`);
  }, [isDead, playerHp, styledMaxHp, useBestPotion, showCastBanner]);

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

      const p = playerPosRef.current;
      const insideSafeDome = isInsideSafeCityDome(p.x, p.z, p.y);
      if (insideSafeDome && id !== 'weapon' && id !== 'accompany' && id !== 'return') {
        showCastBanner(
          '✦ Anti-Magic Dome: No magic works inside Antokiba Haven! Walk out or use Accompany.'
        );
        return false;
      }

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
      } else if (masterDef) {
        if (deckOwned && deckOwned.charges !== null) {
          deckConsumeCharge(id);
        }
        setSpellCastCounter((c) => c + 1);
        const power = getCardPowerAtLevel(masterDef, level);
        const searingMult = searingBuffTimer > 0 ? 1.3 : 1;

        switch (id) {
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
            vfxRef.current?.castPulseWave(p, 3.6, power, 4.0, masterDef.accentColor, 'fire');
            break;
        }

        if (id !== 'i_am_atomic') {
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
      deckEquipCard,
      deckConsumeCharge,
      recordUsage,
      showCastBanner,
      handleReturnGrimoireToCompanion,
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
      setCardCooldowns((prev) => tickCardCooldowns(prev, 0.25));
    }, 250);
    return () => window.clearInterval(interval);
  }, [hasActiveCooldowns]);

  const handlePlayerHit = useCallback(
    (damage: number, sourceId: string) => {
      if (playerHp <= 0 || isAtomicCinematicLocked) return;
      const p = playerPosRef.current;
      if (sourceId !== 'fall_impact' && isInsideSafeCityDome(p.x, p.z, p.y)) {
        return;
      }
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
      if (armorBonuses.defenseBonus > 0) {
        mitigatedIncoming = Math.max(
          1,
          mitigatedIncoming - Math.round(armorBonuses.defenseBonus * 0.5)
        );
      }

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
      armorBonuses.defenseBonus,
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
    combatBridgeRef.current?.reviveAtStartingPlaza(SAFE_CITY_SPAWN.x, SAFE_CITY_SPAWN.z);
    savePosition(SAFE_CITY_SPAWN.x, SAFE_CITY_SPAWN.y, SAFE_CITY_SPAWN.z);
  }, [styledMaxHp, cancelAtomicCinematic, savePosition, forceDismissGrimoire]);

  const handleWaveCleared = useCallback(
    (completedWave: number, bonusScore: number) => {
      const healAmt = Math.max(15, Math.round(styledMaxHp * 0.25));
      const jennyReward = Math.max(150, Math.round(bonusScore * 0.5));
      setPlayerHp((prev) => Math.min(styledMaxHp, prev + healAmt));
      addJenny(jennyReward);
      showCastBanner(
        `✦ WAVE ${completedWave} CLEARED! (+${bonusScore} PTS · +${jennyReward} J · +${healAmt} HP)`
      );
    },
    [styledMaxHp, addJenny, showCastBanner]
  );

  const handleEnemyKilled = useCallback(
    (species: string) => {
      const reward = species === 'spider' ? 60 : 40;
      addJenny(reward);
    },
    [addJenny]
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

  // Periodic raid scheduler & lifecycle tick (updates HUD at most once per second to avoid 4Hz App re-renders)
  useEffect(() => {
    let lastUiSec = Math.floor(Date.now() / 1000);
    const timer = window.setInterval(() => {
      const now = Date.now() / 1000;
      let statusChanged = false;
      if (now >= nextAutoRaidAtRef.current) {
        spawnPrototypeRaid(false);
        statusChanged = true;
        const span =
          DEFAULT_RAID_SCHEDULER_CONFIG.maxIntervalSec -
          DEFAULT_RAID_SCHEDULER_CONFIG.minIntervalSec;
        nextAutoRaidAtRef.current =
          now + DEFAULT_RAID_SCHEDULER_CONFIG.minIntervalSec + Math.random() * span;
      }

      for (const r of raidsRef.current) {
        const prevStatus = r.status;
        stepRaidLifecycle(r, now);
        if (r.status !== prevStatus) statusChanged = true;
        if (
          r.status === 'Completed' &&
          r.completionStatus === 'victory' &&
          !claimedRewardGrant
        ) {
          const res = claimRaidRewards(r, LOCAL_PLAYER_ID);
          if (res.success && res.grant) {
            applyRewardGrantToInventory(res.grant);
            setClaimedRewardGrant(res.grant);
            statusChanged = true;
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
        statusChanged = true;
      } else if (!liveRaid && activeBossRef.current) {
        activeBossRef.current = null;
        statusChanged = true;
      }

      const wholeSec = Math.floor(now);
      if (statusChanged || (raidsRef.current.length > 0 && wholeSec !== lastUiSec)) {
        lastUiSec = wholeSec;
        setRaidUiTick(now);
      }
    }, 500);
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
      if (e.code === 'Escape' && isShopOpen) {
        e.preventDefault();
        setActiveBuildingModal(null);
        return;
      }
      if (e.code === 'KeyE' && !e.repeat && !isDead && !isGrimoireOpen && !isMapOpen && !isAtomicCinematicLocked) {
        if (isShopOpen) {
          e.preventDefault();
          setActiveBuildingModal(null);
          return;
        }
        if (nearbyBuilding) {
          e.preventDefault();
          e.stopPropagation();
          handleOpenBuilding(nearbyBuilding);
          return;
        }
      }
      if (e.code === 'KeyH' && !e.repeat && !isDead && !isGrimoireOpen && !isMapOpen && !isShopOpen && !isAtomicCinematicLocked) {
        e.preventDefault();
        handleUsePotion();
        return;
      }
      if (e.code === 'Tab' && !isDead && !isGrimoireOpen && !isMapOpen && !isShopOpen && !isAtomicCinematicLocked) {
        e.preventDefault();
        if (!e.repeat) {
          radialHighlightedRef.current = null;
          setIsRadialOpen(true);
        }
        return;
      }
      if (e.repeat || isShopOpen) return;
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
  }, [isDead, isGrimoireOpen, isMapOpen, isShopOpen, nearbyBuilding, isAtomicCinematicLocked, activeLoadout, dispatchGameAction, handleActivateCard, handleUsePotion, handleOpenBuilding]);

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
      setInvisTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.25) : 0));
      setWindstepTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.25) : 0));
      setIronResolveTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.25) : 0));
      setVeilTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.25) : 0));
      setSearingBuffTimer((prev) => (prev > 0 ? Math.max(0, prev - 0.25) : 0));
    }, 250);
    return () => window.clearInterval(interval);
  }, [hasTimedBuffs]);

  const isInvisible = invisTimer > 0;
  const isShadowSovereign = isAtomicActive;

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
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
          position: [initialSpawnPoint.x, initialSpawnPoint.y + 12, initialSpawnPoint.z - 10],
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <WorldAtmosphere
          playerPosRef={playerPosRef}
          atomicIntensity={atomicAtmosphere}
        />

        <Environment resolution={reducedEffects ? 64 : 128}>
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
          <GreedIslandSanctuary reducedEffects={reducedEffects} />
          <Suspense fallback={null}>
            <SafeSanctuaryCity
              playerPosRef={playerPosRef}
              nearbyBuildingId={nearbyBuilding?.id ?? null}
              reducedEffects={reducedEffects}
              onSelectBuilding={handleOpenBuilding}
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
            onEnemyKilled={handleEnemyKilled}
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
                  isGrimoireOpen={isGrimoireOpen || isMapOpen || isShopOpen}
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
                isGrimoireOpen={isGrimoireOpen || isMapOpen || isShopOpen}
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
              playerPositions={
                activeTravels.length === 0 && activeWeaponSummons.length === 0 && !isMultiplayerActive
                  ? EMPTY_PLAYER_POSITIONS
                  : {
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
                    }
              }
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
          bloomThreshold={1.18}
          bloomRadius={0.42}
          bloomStrength={
            atomicPhase === 'detonation'
              ? 0.34
              : atomicPhase === 'charging'
                ? 0.28
                : atomicPhase === 'transformation'
                  ? 0.26
                  : isShadowSovereign
                    ? 0.24
                    : 0.23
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
        persistence={persistence}
        isInSafeDome={isInSafeDome}
        nearbyBuilding={!isShopOpen ? nearbyBuilding : null}
        onOpenNearbyBuilding={() => {
          if (nearbyBuilding) handleOpenBuilding(nearbyBuilding);
        }}
        onMaterializeCard={handleMaterializeCard}
        onUsePotion={handleUsePotion}
        onQuickAccompany={() => handleActivateCard('accompany', true)}
      />
      <CityBuildingModal
        building={!isDead ? activeBuildingModal : null}
        onClose={() => setActiveBuildingModal(null)}
        persistence={persistence}
        playerHp={playerHp}
        maxHp={styledMaxHp}
        isInsideSafeDome={isInSafeDome}
        onBuyItem={buyItem}
        onEquipArmor={equipArmor}
        onMaterializeItem={handleMaterializeCard}
        onPerformBuildingAction={handlePerformBuildingAction}
        onOpenGrimoire={handleOpenGrimoireInspectionDirect}
        onQuickAccompany={() => handleActivateCard('accompany', true)}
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
