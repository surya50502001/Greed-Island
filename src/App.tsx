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
  CardInventory,
} from './domain/cards/types';
import {
  addCardToInventory,
  canActivateCard,
  createStarterInventory,
  getEffectiveCardCooldown,
  getFlightSpeedMultiplier,
  getInvisibilityDuration,
  getWeaponAttackBonus,
  tickCardCooldowns,
  upgradeCard,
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
import { getGroundHeight, getTerrainHeight } from './world/terrain';
import { World } from './components/World';
import { MiniMap } from './components/MiniMap';
import { createInitialEnemies, Enemies, EnemyEntity } from './components/Enemies';
import {
  FloatingDamageEvent,
  MeleeHitCheckParams,
  Player,
  PlayerCombatBridge,
  PlayerTouchBridge,
} from './components/Player';
import { CombatVFX, CombatVFXHandle } from './components/CombatVFX';
import { GrimoireOverlay } from './components/GrimoireOverlay';
import { GrimoireRadialDial } from './components/GrimoireRadialDial';
import { ActiveDamageNumber, HUD } from './components/HUD';
import { MobileControls } from './components/MobileControls';
import {
  applyPlayerDamage,
  PLAYER_DAMAGE_COOLDOWN,
} from './gameplay/combat/HealthSystem';
import {
  BASE_MODEL_URLS,
  CharacterAppearanceConfig,
  loadCharacterConfig,
  saveCharacterConfig,
} from './core/characterConfig';
import { CharacterCustomizerModal } from './components/CharacterCustomizerModal';
import { CinematicPostProcessing } from './systems/CinematicPostProcessing';
import { WorldAtmosphere } from './systems/WorldAtmosphere';
import { GatherSpellVFX } from './vfx/GatherSpellVFX';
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
import { RaidBossActor } from './components/raids/RaidBossActor';
import { RaidNotifications } from './components/raids/RaidNotifications';
import { IslandMapModal } from './components/raids/IslandMapModal';
import { RaidGatheringPanel } from './components/raids/RaidGatheringPanel';
import { RaidEncounterHUD } from './components/raids/RaidEncounterHUD';
import { RaidRewardModal } from './components/raids/RaidRewardModal';
import {
  applyWorldDamage,
  mergeWorldPlayers,
  removeWorldPlayer,
  upsertWorldPlayer,
} from './domain/multiplayer/validation';
import {
  ConnectionStatus,
  GreedSignalRClient,
  MovementInputPayload,
  RemotePlayerSnapshot,
} from './network/SignalRClient';
import { MultiplayerLobby } from './components/multiplayer/MultiplayerLobby';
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
  const [grimoireMode, setGrimoireMode] = useState<'closed' | 'radial' | 'binder'>('closed');
  const isRadialOpen = grimoireMode === 'radial';
  const isBinderOpen = grimoireMode === 'binder';
  const isAnyGrimoireOpen = grimoireMode !== 'closed';
  const [spellCastCounter, setSpellCastCounter] = useState(0);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [mapTravelMode, setMapTravelMode] = useState<'accompany' | 'return' | null>(null);
  const allTravelLandmarks = useMemo(() => getAllTravelLandmarks(), []);
  const [isTouchVisible, setIsTouchVisible] = useState(false);
  const [, setPointerLocked] = useState(false);
  const [characterConfig, setCharacterConfig] = useState<CharacterAppearanceConfig>(() =>
    loadCharacterConfig()
  );
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(true);
  const [isStartScreen, setIsStartScreen] = useState(true);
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

  useEffect(() => {
    return () => {
      if (castBannerTimerRef.current !== null) {
        window.clearTimeout(castBannerTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setPlayerHp((prev) => (isStartScreen ? styledMaxHp : Math.min(prev, styledMaxHp)));
  }, [styledMaxHp, isStartScreen]);

  const handleUpdateCharacterConfig = useCallback((next: CharacterAppearanceConfig) => {
    setCharacterConfig(next);
    saveCharacterConfig(next);
  }, []);

  const handleConfirmCustomizer = useCallback(() => {
    setCharacterConfig((prev) => {
      const normalized = { ...prev, playerName: prev.playerName.trim() || 'Hunter' };
      saveCharacterConfig(normalized);
      return normalized;
    });
    setIsCustomizerOpen(false);
    setIsStartScreen(false);
  }, []);

  // Multiplayer Shared World, Identity & PvP State
  const signalRRef = useRef<GreedSignalRClient | null>(null);
  const remoteSnapshotsRef = useRef<Record<string, RemotePlayerSnapshot>>({});
  const hitPvpTargetsRef = useRef<{ attackId: number; targets: Set<string> }>({
    attackId: -1,
    targets: new Set(),
  });
  const [isLobbyOpen, setIsLobbyOpen] = useState(true);
  const [isMultiplayerActive, setIsMultiplayerActive] = useState(false);
  const [mpBusy, setMpBusy] = useState(false);
  const [mpStatus, setMpStatus] = useState<string | null>(null);
  const [mpConnectionStatus, setMpConnectionStatus] = useState<ConnectionStatus>('disconnected');
  const [mpLocalPlayerId, setMpLocalPlayerId] = useState<string | null>(null);
  const [mpCharacterName, setMpCharacterName] = useState<string | null>(null);
  const [mpRoomPlayers, setMpRoomPlayers] = useState<RemotePlayerSnapshot[]>([]);
  const [mpLocalSpawn, setMpLocalSpawn] = useState<{
    x: number;
    y: number;
    z: number;
    yaw: number;
  } | null>(null);

  const mpSelfIdRef = useRef<string | null>(null);
  const mpReconnectTokenRef = useRef<string | null>(null);
  const mpCharNameRef = useRef<string | null>(null);

  // Local Card Inventory, Active 4-Slot Loadout (derived from deckState), Cooldowns & Materials
  const [cardInventory, setCardInventory] = useState<CardInventory>(() =>
    createStarterInventory()
  );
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

  


  const playerPosRef = useRef<THREE.Vector3>(new THREE.Vector3(0, getGroundHeight(0, 0), 0));
  const playerYawRef = useRef<number>(0);
  const enemiesRef = useRef<EnemyEntity[]>(createInitialEnemies());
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

  const ensureSignalRConnected = useCallback(async () => {
    if (!signalRRef.current) {
      signalRRef.current = new GreedSignalRClient();
    }
    await signalRRef.current.connect({
      onConnectionStateChange: (status) => {
        setMpConnectionStatus(status);
      },
      onPlayerJoined: (snapshot) => {
        if (snapshot.playerId === mpSelfIdRef.current) return;
        remoteSnapshotsRef.current[snapshot.playerId] = snapshot;
        setMpRoomPlayers((prev) => upsertWorldPlayer(prev, snapshot));
      },
      onPlayerMoved: (snapshot) => {
        if (snapshot.playerId === mpSelfIdRef.current) return;
        remoteSnapshotsRef.current[snapshot.playerId] = snapshot;
      },
      onPlayerLeft: (payload) => {
        delete remoteSnapshotsRef.current[payload.playerId];
        setMpRoomPlayers((prev) => removeWorldPlayer(prev, payload.playerId));
      },
      onPlayerDamaged: (ev) => {
        const selfId = mpSelfIdRef.current;
        if (ev.targetPlayerId === selfId) {
          setPlayerHp(ev.currentHealth);
          if (ev.isAlive) {
            combatBridgeRef.current?.triggerHitReaction();
          }
          handleDamageNumber({
            x: 50,
            y: 44,
            amount: ev.damage,
            isFinisher: ev.comboStep === 4,
            comboStep: ev.comboStep,
          });
        } else {
          const target = remoteSnapshotsRef.current[ev.targetPlayerId];
          if (target) {
            remoteSnapshotsRef.current[ev.targetPlayerId] = {
              ...target,
              currentHealth: ev.currentHealth,
              maxHealth: ev.maxHealth,
              isAlive: ev.isAlive,
            };
            vfxRef.current?.spawnHitImpact(
              { x: target.x, y: target.y, z: target.z },
              0,
              1,
              ev.comboStep === 4 ? '#fb923c' : '#67e8f9',
              ev.comboStep === 4
            );
            handleDamageNumber({
              x: 50,
              y: 36,
              amount: ev.damage,
              isFinisher: ev.comboStep === 4,
              comboStep: ev.comboStep,
            });
          }
          setMpRoomPlayers((prev) =>
            applyWorldDamage(prev, ev.targetPlayerId, ev.currentHealth, ev.maxHealth, ev.isAlive)
          );
        }
      },
      onPlayerDied: (ev) => {
        if (ev.playerId === mpSelfIdRef.current) {
          setPlayerHp(0);
          setGrimoireMode('closed');
          setIsFlying(false);
          combatBridgeRef.current?.triggerDeath();
        } else {
          const target = remoteSnapshotsRef.current[ev.playerId];
          if (target) {
            remoteSnapshotsRef.current[ev.playerId] = {
              ...target,
              currentHealth: 0,
              isAlive: false,
            };
          }
          setMpRoomPlayers((prev) =>
            applyWorldDamage(prev, ev.playerId, 0, 100, false)
          );
        }
      },
      onPlayerRespawned: (ev) => {
        const p = ev.player;
        if (p.playerId === mpSelfIdRef.current) {
          setPlayerHp(p.currentHealth);
          setIsFlying(false);
          combatBridgeRef.current?.reviveAtStartingPlaza(p.x, p.z);
        } else {
          remoteSnapshotsRef.current[p.playerId] = p;
          setMpRoomPlayers((prev) => upsertWorldPlayer(prev, p));
        }
      },
      onSpellTravelStarted: (ev) => {
        const stamped: SpellTravelEvent = { ...ev, localStartPerfMs: performance.now() };
        setActiveTravels((prev) => [...prev.filter((t) => t.eventId !== ev.eventId), stamped]);
        window.setTimeout(() => {
          setActiveTravels((prev) => prev.filter((t) => t.eventId !== ev.eventId));
        }, ev.totalDurationMs + 350);
      },
      onSpellTravelCompleted: (payload) => {
        setActiveTravels((prev) => prev.filter((t) => t.eventId !== payload.eventId));
        for (const p of payload.players) {
          if (p.playerId !== mpSelfIdRef.current) {
            remoteSnapshotsRef.current[p.playerId] = p;
          }
        }
      },
      onWeaponSummonStarted: (ev) => {
        const stamped: WeaponSummonEvent = { ...ev, localStartPerfMs: performance.now() };
        setActiveWeaponSummons((prev) => [...prev, stamped]);
        if (ev.playerId === mpSelfIdRef.current) {
          setEquippedWeaponType(ev.weaponType);
          setHasWeapon(true);
        } else {
          const existing = remoteSnapshotsRef.current[ev.playerId];
          if (existing) {
            remoteSnapshotsRef.current[ev.playerId] = {
              ...existing,
              hasWeapon: true,
              weaponType: ev.weaponType,
            };
          }
        }
        window.setTimeout(() => {
          setActiveWeaponSummons((prev) => prev.filter((w) => w.eventId !== ev.eventId));
        }, ev.durationMs + 200);
      },
      onAccompanyInviteReceived: (invite) => {
        setPendingAccompanyInvite(invite);
      },
      onAccompanyInviteResponded: (res) => {
        if (res.accepted) {
          setAcceptedCompanions((prev) =>
            prev.some((c) => c.playerId === res.playerId)
              ? prev
              : [...prev, { playerId: res.playerId, characterName: res.characterName }]
          );
        }
      },
      onReconnected: () => {
        const selfId = mpSelfIdRef.current;
        const token = mpReconnectTokenRef.current;
        const charName = mpCharNameRef.current;
        if (!selfId || !token || !charName || !signalRRef.current) return;
        void signalRRef.current.reconnectWorld(selfId, token, charName).then((res) => {
          if (!res.success) {
            setMpStatus(res.error ?? 'Failed to restore session after reconnect.');
            return;
          }
          const activeIds = new Set(res.players.map((p) => p.playerId));
          for (const existingId of Object.keys(remoteSnapshotsRef.current)) {
            if (!activeIds.has(existingId)) {
              delete remoteSnapshotsRef.current[existingId];
            }
          }
          for (const p of res.players) {
            if (p.playerId === selfId) {
              setPlayerHp(p.currentHealth);
              if (!p.isAlive) combatBridgeRef.current?.triggerDeath();
            } else {
              remoteSnapshotsRef.current[p.playerId] = p;
            }
          }
          setMpRoomPlayers((prev) => mergeWorldPlayers(prev, res.players, selfId));
        });
      },
      onDisconnected: () => {
        setMpStatus('Disconnected from multiplayer server.');
      },
    });
  }, [handleDamageNumber]);

  const handleEnterWorld = useCallback(
    async (characterName: string) => {
      setMpBusy(true);
      setMpStatus(null);
      try {
        await ensureSignalRConnected();
        const res = await signalRRef.current!.enterWorld(characterName);
        if (!res.success) {
          setMpStatus(res.error ?? 'Failed to enter world.');
          return;
        }
        mpSelfIdRef.current = res.playerId ?? null;
        mpReconnectTokenRef.current = res.reconnectToken ?? null;
        mpCharNameRef.current = res.characterName ?? characterName;
        setMpLocalPlayerId(res.playerId ?? null);
        setMpCharacterName(res.characterName ?? characterName);
        setMpRoomPlayers((prev) =>
          mergeWorldPlayers(prev, res.players, res.playerId ?? null)
        );

        for (const p of res.players) {
          if (p.playerId === res.playerId) {
            delete remoteSnapshotsRef.current[p.playerId];
            setMpLocalSpawn({ x: p.x, y: p.y, z: p.z, yaw: p.yaw });
            setPlayerHp(p.currentHealth);
          } else {
            const existing = remoteSnapshotsRef.current[p.playerId];
            if (!existing || p.timestampMs >= existing.timestampMs) {
              remoteSnapshotsRef.current[p.playerId] = p;
            }
          }
        }
        setIsMultiplayerActive(true);
        setIsLobbyOpen(false);
      } catch (err) {
        setMpStatus(
          err instanceof Error && err.message.includes('VITE_MULTIPLAYER_URL')
            ? err.message
            : 'Could not reach multiplayer server. Check backend URL.'
        );
      } finally {
        setMpBusy(false);
      }
    },
    [ensureSignalRConnected]
  );

  const handlePlaySolo = useCallback(() => {
    void signalRRef.current?.disconnect();
    mpSelfIdRef.current = null;
    mpReconnectTokenRef.current = null;
    mpCharNameRef.current = null;
    remoteSnapshotsRef.current = {};
    setIsMultiplayerActive(false);
    setMpConnectionStatus('disconnected');
    setMpRoomPlayers([]);
    setIsLobbyOpen(false);
  }, []);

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
      const entry = cardInventory.cards[cardId];
      const cd = getEffectiveCardCooldown(def, entry?.level ?? 1);
      setMapTravelMode(null);
      setIsMapOpen(false);
      setGrimoireMode('closed');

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
    [cardInventory, isMultiplayerActive, acceptedCompanions, startOfflineTravel, showCastBanner, recordUsage]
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
        const entry = cardInventory.cards[params.cardId];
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
    [cardInventory, isMultiplayerActive, startOfflineTravel]
  );

  const handleActivateCard = useCallback(
    (id: AnyCardId, autoEquipIfNeeded = false): boolean => {
      if (isDead) return false;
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

      const entry = cardInventory.cards[id];
      const masterDef = getMasterCard(id);
      const deckOwned = deckState.ownedCards[id];
      const level = deckOwned?.level ?? entry?.level ?? 1;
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
      } else if (id === 'weapon') {
        setHasWeapon((prev) => !prev);
      } else if (id === 'invisibility' || id === 'phantom_cloak') {
        setInvisTimer(getInvisibilityDuration(level, INVISIBILITY_DURATION));
        setSpellCastCounter((c) => c + 1);
        showCastBanner(`✦ ${masterDef?.name ?? 'Invisibility'} (Lv.${level})`);
      } else if (id === 'mend_pulse') {
        const healAmount = masterDef
          ? Math.round(getCardPowerAtLevel(masterDef, level))
          : 25 + 5 * (level - 1);
        setPlayerHp((prev) => Math.min(styledMaxHp, prev + healAmount));
        setSpellCastCounter((c) => c + 1);
        showCastBanner(`✦ Mend Pulse (Lv.${level} · +${healAmount} HP)`);
      } else if (masterDef) {
        if (deckOwned && deckOwned.charges !== null) {
          deckConsumeCharge(id);
        }
        setSpellCastCounter((c) => c + 1);
        const power = getCardPowerAtLevel(masterDef, level);
        showCastBanner(
          power > 0
            ? `✦ ${masterDef.name} (Lv.${level} · Power ${power})`
            : `✦ ${masterDef.name} (Lv.${level})`
        );
      } else if (id === 'accompany' || id === 'return') {
        setGrimoireMode('closed');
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
      cardInventory,
      deckState.ownedCards,
      deckState.combatStyle,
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

  const handleUpgradeCard = useCallback((cardId: AnyCardId) => {
    const def = CARD_DEFINITIONS.find((c) => c.id === cardId);
    setCardInventory((prev) => upgradeCard(prev, cardId, def).inventory);
  }, []);

  const applyRewardGrantToInventory = useCallback((grant: RaidRewardGrant) => {
    setCardInventory((prev) => {
      let next = prev;
      for (const item of grant.items) {
        if (item.cardId) {
          next = addCardToInventory(next, item.cardId, item.quantity);
        }
      }
      return next;
    });
    setCardMaterials((prev) => {
      const next = { ...prev };
      for (const item of grant.items) {
        if (!item.cardId) {
          next[item.id] = (next[item.id] ?? 0) + item.quantity;
        }
      }
      return next;
    });
  }, []);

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
      if (playerHp <= 0) return;
      const now = performance.now();
      if (now - lastDamageTimeRef.current < PLAYER_DAMAGE_COOLDOWN * 1000) {
        return;
      }

      const isBlocking = combatBridgeRef.current?.isBlocking() ?? false;
      const mitigatedIncoming = calculateMitigatedDamage(
        damage,
        'physical',
        deckState.combatStyle
      );
      const result = applyPlayerDamage(
        playerHp,
        { amount: mitigatedIncoming, sourceId },
        isBlocking
      );
      if (result.wasBlocked) return;

      lastDamageTimeRef.current = now;
      setPlayerHp(result.nextHp);

      if (result.isFatal) {
        setGrimoireMode('closed');
        setIsFlying(false);
        combatBridgeRef.current?.triggerDeath();
      } else {
        combatBridgeRef.current?.triggerHitReaction();
      }
    },
    [playerHp, deckState.combatStyle]
  );


  const handleRevive = useCallback(() => {
    setPlayerHp(styledMaxHp);
    setIsFlying(false);
    setGrimoireMode('closed');
    lastDamageTimeRef.current = 0;
    combatBridgeRef.current?.reviveAtStartingPlaza();
  }, [styledMaxHp]);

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

  const dispatchGameAction = useCallback(
    (action: GameActionId) => {
      if (isDead) {
        if (action === 'revive') handleRevive();
        return;
      }
      switch (action) {
        case 'toggleGrimoire':
          setIsMapOpen(false);
          setGrimoireMode((prev) => (prev === 'closed' ? 'radial' : 'closed'));
          break;
        case 'toggleMap':
          setGrimoireMode('closed');
          setIsMapOpen((prev) => !prev);
          break;
        case 'closeOverlay':
          setGrimoireMode('closed');
          setIsMapOpen(false);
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
    [isDead, handleRevive, activeLoadout, handleActivateCard]
  );

  // Grimoire & Island Map keybindings + Tab dial/binder switcher + Revival
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (isCustomizerOpen) return;
      if (e.code === 'Tab' && isAnyGrimoireOpen && !isDead) {
        e.preventDefault();
        setGrimoireMode((prev) => (prev === 'radial' ? 'binder' : 'radial'));
        return;
      }
      const action = resolveKeyboardGameAction(
        e.code,
        isDead,
        isAnyGrimoireOpen,
        isMapOpen
      );
      if (action) dispatchGameAction(action);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDead, isAnyGrimoireOpen, isMapOpen, isCustomizerOpen, dispatchGameAction]);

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

  // Invisibility countdown timer
  useEffect(() => {
    if (invisTimer <= 0) return;
    const interval = window.setInterval(() => {
      setInvisTimer((prev) => {
        const next = prev - 0.1;
        return next <= 0 ? 0 : next;
      });
    }, 100);
    return () => window.clearInterval(interval);
  }, [invisTimer > 0]);

  const isInvisible = invisTimer > 0;

  return (
    <div style={{ width: '100vw', height: '100vh', position: 'relative' }}>
      <Canvas
        shadows="soft"
        dpr={[1, 2]}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 0.95,
        }}
        camera={{ fov: 60, near: 0.1, far: 1800, position: [0, 6, 10] }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <WorldAtmosphere playerPosRef={playerPosRef} />

        <Environment resolution={256}>
          <Lightformer
            form="rect"
            intensity={2.2}
            color="#e0f4ff"
            position={[0, 12, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            scale={[24, 24, 1]}
          />
          <Lightformer
            form="circle"
            intensity={3.0}
            color="#fff6e0"
            position={[12, 10, 8]}
            scale={[8, 8, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.4}
            color="#d8f0ff"
            position={[-10, 5, -10]}
            rotation={[0, Math.PI / 4, 0]}
            scale={[18, 10, 1]}
          />
          <Lightformer
            form="rect"
            intensity={1.1}
            color="#9bbf8a"
            position={[0, -8, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            scale={[24, 24, 1]}
          />
        </Environment>

        <Suspense fallback={null}>
          <World />
          <Enemies
            enemiesRef={enemiesRef}
            playerPosRef={playerPosRef}
            isInvisible={isInvisible}
            isFlying={isFlying}
            isPlayerDead={isDead}
            onPlayerHit={handlePlayerHit}
          />
          <CombatVFX ref={vfxRef} />
          <RaidBossActor
            raid={activeSceneRaid}
            bossRef={activeBossRef}
            playerPosRef={playerPosRef}
            isInvisible={isInvisible}
            isPlayerDead={isDead}
            onBossAttackHit={(dmg, abilityName) => handlePlayerHit(dmg, abilityName)}
          />
          <Player
            modelUrl={BASE_MODEL_URLS[characterConfig.baseModelId]}
            appearanceConfig={characterConfig}
            combatStyle={deckState.combatStyle}
            playerPosRef={playerPosRef}
            playerYawRef={playerYawRef}
            enemiesRef={enemiesRef}
            isFlying={isFlying}
            hasWeapon={hasWeapon}
            isInvisible={isInvisible}
            isGrimoireOpen={isBinderOpen || isMapOpen || isLobbyOpen || isCustomizerOpen}
            isRadialOpen={isRadialOpen}
            isDead={isDead}
            spellCastCounter={spellCastCounter}
            weaponType={equippedWeaponType}
            activeTravel={
              activeTravels.find((t) =>
                t.participantPlayerIds.includes(mpLocalPlayerId ?? LOCAL_PLAYER_ID)
              ) ?? null
            }
            localPlayerId={mpLocalPlayerId ?? LOCAL_PLAYER_ID}
            flightSpeedMultiplier={getFlightSpeedMultiplier(
              deckState.ownedCards['gale_flight']?.level ??
                cardInventory.cards['flight']?.level ??
                1
            )}
            weaponAttackBonus={getWeaponAttackBonus(
              deckState.ownedCards['weapon']?.level ??
                cardInventory.cards['weapon']?.level ??
                1
            )}
            initialSpawn={mpLocalSpawn}
            characterName={isMultiplayerActive ? mpCharacterName : null}
            onLocalStateBroadcast={isMultiplayerActive ? handleLocalStateBroadcast : undefined}
            combatBridgeRef={combatBridgeRef}
            touchBridgeRef={touchBridgeRef}
            vfxRef={vfxRef}
            onDamageNumber={handleDamageNumber}
            onMeleeHitCheck={handleMeleeBossCheck}
            onComboHit={handleComboHit}
            onPointerLockChange={setPointerLocked}
          />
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
        <GatherSpellVFX
          active={isBinderOpen && !isDead}
          originRef={playerPosRef}
          accentColor={characterConfig.colors.staffOrb}
        />
        <CinematicPostProcessing />
      </Canvas>

      {isRadialOpen && !isDead && (
        <GrimoireRadialDial
          isOpen={isRadialOpen && !isDead}
          deckState={deckState}
          cooldowns={cardCooldowns}
          isFlying={isFlying}
          hasWeapon={hasWeapon}
          isInvisible={isInvisible}
          onCastCard={(cardId) => handleActivateCard(cardId, true)}
          onEquipCard={handleEquipCard}
          onOpenFullBinder={() => setGrimoireMode('binder')}
          onClose={() => setGrimoireMode('closed')}
        />
      )}

      {isBinderOpen && !isDead && (
        <GrimoireOverlay
          isOpen={isBinderOpen && !isDead}
          isFlying={isFlying}
          hasWeapon={hasWeapon}
          isInvisible={isInvisible}
          inventory={cardInventory}
          loadout={activeLoadout}
          cooldowns={cardCooldowns}
          onActivateCard={(cardId) => handleActivateCard(cardId, true)}
          onEquipCard={handleEquipCard}
          onUnequipSlot={handleUnequipSlot}
          onUpgradeCard={handleUpgradeCard}
          onSwitchToDial={() => setGrimoireMode('radial')}
          onClose={() => setGrimoireMode('closed')}
          deckState={deckState}
          onDeckStateChange={setDeckState}
        />
      )}
      <HUD
        playerName={characterConfig.playerName}
        hp={playerHp}
        maxHp={styledMaxHp}
        isDead={isDead}
        isFlying={isFlying}
        hasWeapon={hasWeapon}
        invisTimer={invisTimer}
        isGrimoireOpen={isAnyGrimoireOpen}
        hideKeyboardHints={isTouchVisible}
        damageNumbers={damageNumbers}
        comboCount={comboState.count}
        comboStep={comboState.step}
        comboAttackName={comboState.attackName}
        comboTimer={comboState.timer}
        inventory={cardInventory}
        loadout={activeLoadout}
        cooldowns={cardCooldowns}
        onActivateSlotCard={handleActivateCard}
        multiplayerStatus={isMultiplayerActive ? mpConnectionStatus : null}
        onRevive={handleRevive}
        onOpenSettings={() => {
          setIsStartScreen(false);
          setIsCustomizerOpen(true);
        }}
        deckState={deckState}
        castBanner={castBanner}
      />
      <CharacterCustomizerModal
        isOpen={isCustomizerOpen}
        isStartScreen={isStartScreen}
        config={characterConfig}
        onChange={handleUpdateCharacterConfig}
        onConfirm={handleConfirmCustomizer}
        deckState={deckState}
        onDeckStateChange={setDeckState}
      />
      <RaidEncounterHUD
        raid={activeSceneRaid}
        boss={activeBossRef.current}
        nowSec={raidUiTick}
      />
      <RaidNotifications
        raids={raidsRef.current}
        playerPos={{
          x: playerPosRef.current.x,
          y: playerPosRef.current.y,
          z: playerPosRef.current.z,
        }}
        nowSec={raidUiTick}
        hidden={isAnyGrimoireOpen || isMapOpen || isCustomizerOpen}
        dismissedIds={dismissedRaidIds}
        trackedRaidId={trackedRaidId}
        onDismiss={(id) =>
          setDismissedRaidIds((prev) => new Set(prev).add(id))
        }
        onReopenAll={() => setDismissedRaidIds(new Set())}
        onViewOnMap={(id) => {
          setSelectedMapRaidId(id);
          setGrimoireMode('closed');
          setIsMapOpen(true);
        }}
        onClearTrack={() => setTrackedRaidId(null)}
      />
      {nearbyGatheringRaid && !isDead && (
        <RaidGatheringPanel
          raid={nearbyGatheringRaid}
          localPlayerId={LOCAL_PLAYER_ID}
          nowSec={raidUiTick}
          onJoin={handleJoinRaid}
          onLeave={handleLeaveRaid}
          onBeginEncounter={handleBeginEncounter}
        />
      )}
      <MiniMap
        playerPosRef={playerPosRef}
        playerYawRef={playerYawRef}
        remoteSnapshotsRef={remoteSnapshotsRef}
        raids={raidsRef.current}
        trackedRaidId={trackedRaidId}
        isCompact={isTouchVisible}
        hidden={isLobbyOpen || isMapOpen || isDead}
        onOpenFullMap={() => {
          setGrimoireMode('closed');
          setIsMapOpen(true);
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
        remotePlayers={Object.values(remoteSnapshotsRef.current)}
        nowSec={raidUiTick}
        selectedRaidId={selectedMapRaidId}
        trackedRaidId={trackedRaidId}
        travelMode={mapTravelMode}
        travelLandmarks={allTravelLandmarks}
        onSelectTravelDestination={handleSelectMapTravel}
        onCancelTravelMode={() => setMapTravelMode(null)}
        onSelectRaid={setSelectedMapRaidId}
        onTrackRaid={setTrackedRaidId}
        onSpawnPrototypeRaid={() => spawnPrototypeRaid(true)}
        onClose={() => {
          setMapTravelMode(null);
          setIsMapOpen(false);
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
      <MultiplayerLobby
        isOpen={isLobbyOpen}
        statusMessage={mpStatus}
        isBusy={mpBusy}
        onEnterWorld={handleEnterWorld}
        onPlaySolo={handlePlaySolo}
      />
      <MobileControls
        touchBridgeRef={touchBridgeRef}
        isFlying={isFlying}
        hasWeapon={hasWeapon}
        isGrimoireOpen={isAnyGrimoireOpen || isDead}
        isMapOpen={isMapOpen}
        onVisibilityChange={setIsTouchVisible}
        onToggleGrimoire={() => dispatchGameAction('toggleGrimoire')}
        onToggleMap={() => dispatchGameAction('toggleMap')}
        onOpenSettings={() => {
          setIsStartScreen(false);
          setIsCustomizerOpen(true);
        }}
      />
    </div>
  );

}

export default App;
