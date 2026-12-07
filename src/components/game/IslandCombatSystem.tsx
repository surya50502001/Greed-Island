import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { EnemyEntity } from '../Enemies';
import {
  BossHazardRuneState,
  EnemyProjectileState,
  IslandEnemyState,
  createIslandEnemyRoster,
  evaluateBossPhaseTransition,
  evaluateDefensiveTiming,
  evaluateElementalReaction,
} from '../../game/combatEngine';
import {
  GREED_CARD_MAP,
  GreedCardId,
  getCardRankMultiplier,
} from '../../game/cardsCatalog';
import { DerivedHunterStats } from '../../game/gameStore';
import {
  getPhotorealGroundHeight,
  resolvePhotorealCollision,
} from '../../world/photorealWorld';
import { TEMPLE_CENTER } from '../../world/islandEnvironment';
import { playSpellCastSound, playSwordHitSound } from '../../gameplay/combat/CombatAudio';
import {
  playBossStingSound,
  playEnemyTelegraphSound,
  playParryClangSound,
  playPerfectDodgeSound,
} from '../../game/islandAudio';
import { triggerMangaImpactFrame } from '../../shaders/cleanSketchedNpr';
import { CombatVFXHandle } from '../CombatVFX';
import { FloatingDamageEvent } from '../Player';

export interface WorldCardDropEvent {
  id: string;
  cardId: GreedCardId;
  x: number;
  y: number;
  z: number;
}

export interface BossHudSnapshot {
  name: string;
  hp: number;
  maxHp: number;
  stagger: number;
  maxStagger: number;
  crystalShield: number;
  maxCrystalShield: number;
  phase: 1 | 2;
  staggered: boolean;
  elementalMark: 'gale' | 'ignite' | null;
}

export type ActiveCombatTrialKind = 'combat_wave' | 'no_hit_duel';

export interface CombatTrialSnapshot {
  kind: ActiveCombatTrialKind;
  remainingEnemies: number;
  totalEnemies: number;
  elapsedSec: number;
}

export interface IslandCombatHandle {
  castActiveCard: (
    cardId: GreedCardId,
    cardLevel: number,
    stats: DerivedHunterStats,
    playerYaw: number
  ) => { success: boolean; banner?: string };
  spawnBossNow: () => void;
  startCombatTrial: (kind: ActiveCombatTrialKind, originX: number, originZ: number) => void;
  cancelCombatTrial: () => void;
  getNearestMarkedEnemyState: () => { hasGale: boolean; hasIgnite: boolean };
}

interface IslandCombatSystemProps {
  /** Shared array read by Player.tsx for native melee blade collision! */
  enemiesRef: React.MutableRefObject<EnemyEntity[]>;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  isBlockingRef: React.MutableRefObject<boolean>;
  blockHoldSecRef: React.MutableRefObject<number>;
  isDodgingRef: React.MutableRefObject<boolean>;
  isPlayerDead: boolean;
  aegisActive: boolean;
  gamblersDiceActive: boolean;
  shadowOverdriveActive: boolean;
  spiritSightActive: boolean;
  bossUnlocked: boolean;
  stats: DerivedHunterStats;
  vfxRef: React.RefObject<CombatVFXHandle | null>;
  onGainNen: (amount: number) => void;
  onPlayerDamaged: (damage: number) => void;
  onDefensePopup: (
    label: string,
    color: string,
    slowMoSec: number,
    kind?: 'parry' | 'dodge' | 'counter' | 'other'
  ) => void;
  onCounterSlashReadyChange?: (ready: boolean) => void;
  onBlinkForward?: (distance: number) => void;
  onCardDropped: (drop: WorldCardDropEvent) => void;
  onCombatStat: (kind: 'kill' | 'parry' | 'dodge' | 'boss') => void;
  onDamageNumber: (ev: FloatingDamageEvent) => void;
  onBossHudChange: (snap: BossHudSnapshot | null) => void;
  onCombatTrialStatusChange?: (snap: CombatTrialSnapshot | null) => void;
  onCombatTrialCompleted?: (kind: ActiveCombatTrialKind, elapsedSec: number) => void;
  onCombatTrialFailed?: (kind: ActiveCombatTrialKind, reason: string) => void;
  onSynergyReadyChange: (flags: { galePrimed: boolean; ignitePrimed: boolean }) => void;
}

const _proj = new THREE.Vector3();
const MAX_PROJECTILES = 10;
const MAX_HAZARDS = 4;

function EnemyVisualMesh({
  enemy,
  wolfScene,
  spiderScene,
  rockScene,
  columnScene,
  swordScene,
  crystal1Scene,
  crystal2Scene,
  crystal4Scene,
}: {
  enemy: IslandEnemyState;
  wolfScene: THREE.Group;
  spiderScene: THREE.Group;
  rockScene: THREE.Group;
  columnScene: THREE.Group;
  swordScene: THREE.Group;
  crystal1Scene: THREE.Group;
  crystal2Scene: THREE.Group;
  crystal4Scene: THREE.Group;
}) {
  const model = useMemo(() => {
    const group = new THREE.Group();
    if (enemy.archetype === 'training_dummy') {
      // Authored .glb Campfire Sparring Totem (zero raw primitives!)
      const post = columnScene.clone(true);
      post.scale.set(0.46, 0.42, 0.46);
      group.add(post);

      const core = crystal4Scene.clone(true);
      core.scale.setScalar(1.35);
      core.position.set(0, 1.55, 0);
      group.add(core);

      const arm = swordScene.clone(true);
      arm.scale.setScalar(1.2);
      arm.position.set(0.58, 1.35, 0.12);
      arm.rotation.set(0.25, 0, -Math.PI * 0.42);
      group.add(arm);
    } else if (enemy.archetype === 'moss_wolf') {
      const c = cloneSkinned(wolfScene);
      c.scale.setScalar(0.55);
      group.add(c);
    } else if (enemy.archetype === 'ruins_weaver') {
      const c = cloneSkinned(spiderScene);
      c.scale.setScalar(0.58);
      group.add(c);
    } else if (enemy.archetype === 'stone_sentinel') {
      const body = rockScene.clone(true);
      body.scale.set(2.4, 2.2, 2.2);
      body.position.set(0, 1.35, 0);
      group.add(body);

      const leftShoulder = rockScene.clone(true);
      leftShoulder.scale.set(1.25, 1.15, 1.25);
      leftShoulder.position.set(-1.35, 2.2, 0);
      group.add(leftShoulder);

      const rightShoulder = rockScene.clone(true);
      rightShoulder.scale.set(1.25, 1.15, 1.25);
      rightShoulder.position.set(1.35, 2.2, 0);
      group.add(rightShoulder);

      const core = crystal2Scene.clone(true);
      core.scale.setScalar(1.9);
      core.position.set(0, 2.65, 0.35);
      group.add(core);
    } else {
      // Spiritheart Guardian Island Boss
      const spireCore = crystal1Scene.clone(true);
      spireCore.scale.setScalar(4.8);
      spireCore.position.set(0, 3.8, 0);
      group.add(spireCore);

      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2;
        const arm = rockScene.clone(true);
        arm.scale.set(1.9, 1.6, 1.9);
        arm.position.set(Math.cos(ang) * 2.4, 2.8, Math.sin(ang) * 2.4);
        group.add(arm);

        const shard = crystal2Scene.clone(true);
        shard.scale.setScalar(2.4);
        shard.position.set(Math.cos(ang + 0.4) * 3.1, 4.6, Math.sin(ang + 0.4) * 3.1);
        group.add(shard);
      }
    }

    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return group;
  }, [
    enemy.archetype,
    wolfScene,
    spiderScene,
    rockScene,
    columnScene,
    swordScene,
    crystal1Scene,
    crystal2Scene,
    crystal4Scene,
  ]);

  return <primitive object={model} />;
}

function ProjectileVisual({ crystalScene }: { crystalScene: THREE.Group }) {
  const clone = useMemo(() => {
    const c = crystalScene.clone(true);
    c.scale.setScalar(0.9);
    return c;
  }, [crystalScene]);
  return <primitive object={clone} />;
}

export const IslandCombatSystem = forwardRef<IslandCombatHandle, IslandCombatSystemProps>(
  function IslandCombatSystem(
    {
      enemiesRef,
      playerPosRef,
      isBlockingRef,
      blockHoldSecRef,
      isDodgingRef,
      isPlayerDead,
      aegisActive,
      gamblersDiceActive,
      shadowOverdriveActive,
      spiritSightActive,
      bossUnlocked,
      stats,
      vfxRef,
      onGainNen,
      onPlayerDamaged,
      onDefensePopup,
      onCounterSlashReadyChange,
      onBlinkForward,
      onCardDropped,
      onCombatStat,
      onDamageNumber,
      onBossHudChange,
      onCombatTrialStatusChange,
      onCombatTrialCompleted,
      onCombatTrialFailed,
      onSynergyReadyChange,
    },
    ref
  ) {
    const wolfGltf = useGLTF('/models/enemies/Wolf.glb');
    const spiderGltf = useGLTF('/models/enemies/Spider.glb');
    const rockGltf = useGLTF('/models/nature/Rock_Moss_3.glb');
    const columnGltf = useGLTF('/models/landmarks/Column_Broken.glb');
    const swordGltf = useGLTF('/models/weapons/steel_sword.glb');
    const crystal1Gltf = useGLTF('/models/landmarks/Crystal1.glb');
    const crystal2Gltf = useGLTF('/models/landmarks/Crystal2.glb');
    const crystal4Gltf = useGLTF('/models/landmarks/Crystal4.glb');

    const rosterRef = useRef<IslandEnemyState[]>(createIslandEnemyRoster(bossUnlocked));
    const groupRefs = useRef<Array<THREE.Group | null>>([]);
    const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
    const ringFillRefs = useRef<Array<THREE.Mesh | null>>([]);
    const bossShieldRingRef = useRef<THREE.Mesh | null>(null);
    const hpBarFillRefs = useRef<Array<HTMLDivElement | null>>([]);
    const stagBarFillRefs = useRef<Array<HTMLDivElement | null>>([]);
    const markBadgeRefs = useRef<Array<HTMLDivElement | null>>([]);

    // Fixed-pool refs for venom spit projectiles & Phase-2 boss hazard runes (zero allocations/remounts!)
    const projectilesRef = useRef<EnemyProjectileState[]>([]);
    const projMeshRefs = useRef<Array<THREE.Group | null>>([]);
    const hazardsRef = useRef<BossHazardRuneState[]>([]);
    const hazardRingRefs = useRef<Array<THREE.Mesh | null>>([]);
    const hazardFillRefs = useRef<Array<THREE.Mesh | null>>([]);

    // Skill-combat juice state: real slow-motion timer & Perfect Dodge Counter-Slash window!
    const slowMoTimerRef = useRef(0);
    const counterSlashTimerRef = useRef(0);
    const lastCounterReadyRef = useRef(false);

    // Active Shrine Combat Trial state
    const activeTrialRef = useRef<{
      kind: ActiveCombatTrialKind;
      enemyIds: string[];
      startTimeSec: number;
      elapsedSec: number;
    } | null>(null);

    const hudSyncAccumRef = useRef(0);
    const prevHpMapRef = useRef<Map<string, number>>(new Map());
    const lastSynergyRef = useRef({ gale: false, ignite: false });
    const cameraRef = useRef<THREE.Camera | null>(null);
    const clockTimeRef = useRef(0);

    // Sync initial bridges into `enemiesRef` so Player.tsx melee hits work seamlessly
    useEffect(() => {
      const bridge: EnemyEntity[] = rosterRef.current.map((e) => {
        prevHpMapRef.current.set(e.id, e.hp);
        return {
          id: e.id,
          species: e.archetype === 'ruins_weaver' ? 'spider' : 'wolf',
          aiState: 'Patrol',
          home: { x: e.homeX, y: e.y, z: e.homeZ },
          position: { x: e.x, y: e.y, z: e.z },
          patrolTarget: { x: e.homeX, y: e.y, z: e.homeZ },
          patrolRadius: 8,
          hp: e.hp,
          maxHp: e.maxHp,
          alive: e.alive,
          respawnTimer: 0,
          chasing: false,
          targetPlayerId: null,
          hitFlash: 0,
          staggerTimer: 0,
          idleTimer: 0,
          yaw: e.yaw,
          attackCooldown: 0,
          knockbackX: 0,
          knockbackZ: 0,
        };
      });
      enemiesRef.current = bridge;
    }, [enemiesRef]);

    // Wake up the Spiritheart Guardian Boss whenever all 3 Temple Braziers become lit
    useEffect(() => {
      if (!bossUnlocked) return;
      const boss = rosterRef.current.find((e) => e.isBoss);
      if (boss && !boss.alive && boss.respawnTimer <= 0) {
        boss.alive = true;
        boss.hp = boss.maxHp;
        boss.stagger = 0;
        boss.bossPhase = 1;
        boss.crystalShield = 0;
        boss.phase = 'patrol';
        boss.x = TEMPLE_CENTER.x - 4;
        boss.z = TEMPLE_CENTER.z - 4;
        boss.y = getPhotorealGroundHeight(boss.x, boss.z);
        prevHpMapRef.current.set(boss.id, boss.hp);
      }
    }, [bossUnlocked]);

    const applyPlayerHit = (damage: number) => {
      if (activeTrialRef.current?.kind === 'no_hit_duel') {
        // Taking damage fails the No-Hit Duel immediately!
        const failedKind = activeTrialRef.current.kind;
        for (const id of activeTrialRef.current.enemyIds) {
          const te = rosterRef.current.find((r) => r.id === id);
          if (te) {
            te.alive = false;
            te.phase = 'patrol';
          }
        }
        activeTrialRef.current = null;
        onCombatTrialStatusChange?.(null);
        onCombatTrialFailed?.(failedKind, 'Took a hit! Try Perfect Parry [F] or Dodge [V]!');
      }
      onPlayerDamaged(damage);
    };

    const handleEnemyDeath = (e: IslandEnemyState) => {
      if (e.isDummy) {
        // Sparring Totem resets smoothly so you can practice combos endlessly!
        e.hp = e.maxHp;
        prevHpMapRef.current.set(e.id, e.hp);
        onDefensePopup('✦ SPARRING TOTEM RESET — GREAT COMBO!', '#34d399', 0, 'other');
        return;
      }

      e.alive = false;
      e.hp = 0;
      e.crystalShield = 0;
      e.phase = 'patrol';
      e.elementalMark = null;
      e.respawnTimer = e.isTrialEnemy ? 99999 : e.isBoss ? 45 : 22;
      onCombatStat(e.isBoss ? 'boss' : 'kill');
      onGainNen(Math.round((e.isBoss ? 65 : 20) * stats.nenGainMult));
      triggerMangaImpactFrame(e.isBoss ? 85 : 42, e.isBoss ? 0.065 : 0.035);
      vfxRef.current?.spawnShockwave(
        new THREE.Vector3(e.x, e.y + 0.8, e.z),
        e.isBoss ? '#5eead4' : '#fbbf24',
        e.isBoss ? 11.5 : 4.5
      );

      // Check active Shrine Combat Trial completion!
      const trial = activeTrialRef.current;
      if (trial && e.isTrialEnemy) {
        const remaining = trial.enemyIds.filter((id) => {
          const foe = rosterRef.current.find((r) => r.id === id);
          return foe && foe.alive;
        }).length;
        if (remaining === 0) {
          const completedKind = trial.kind;
          const elapsed = Math.max(0.5, clockTimeRef.current - trial.startTimeSec);
          activeTrialRef.current = null;
          onCombatTrialStatusChange?.(null);
          onCombatTrialCompleted?.(completedKind, elapsed);
        }
      }

      // Guaranteed drop under Gambler's Dice or Boss kill, otherwise generous archetype drop rate!
      if (!e.isTrialEnemy) {
        const roll = Math.random();
        if (e.isBoss || gamblersDiceActive || roll <= e.dropChance) {
          onCardDropped({
            id: `drop_${e.id}_${Date.now()}`,
            cardId: e.dropCardId,
            x: e.x,
            y: e.y + 1.15,
            z: e.z,
          });
        }
      }
    };

    const damageEnemy = (
      e: IslandEnemyState,
      baseDamage: number,
      staggerAmt: number,
      camera: THREE.Camera | null,
      forceCrit = false
    ) => {
      if (!e.alive) return;
      const critRoll = forceCrit || Math.random() < stats.critChance + (spiritSightActive ? 0.3 : 0);
      const staggerMult = e.phase === 'staggered' ? 2.0 : 1.0;
      const diceMult = gamblersDiceActive ? 1.45 : 1.0;
      const shadowMult = shadowOverdriveActive ? 1.6 : 1.0;
      let finalDmg = Math.max(
        1,
        Math.round(baseDamage * stats.attackMult * diceMult * shadowMult * staggerMult * (critRoll ? 1.55 : 1.0))
      );

      // Boss Phase 2 Crystal Shield absorbs 60% of HP damage until shattered!
      if (e.crystalShield > 0) {
        const shieldBreakAmt = Math.round(finalDmg * 0.85 + staggerAmt * 0.9);
        e.crystalShield = Math.max(0, e.crystalShield - shieldBreakAmt);
        finalDmg = Math.max(1, Math.round(finalDmg * 0.4));
        if (e.crystalShield <= 0) {
          e.phase = 'staggered';
          e.phaseTimer = 3.6;
          e.stagger = 0;
          triggerMangaImpactFrame(75, 0.055);
          playParryClangSound();
          vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 2.5, e.z), '#5eead4', 12);
          onDefensePopup('💎 CRYSTAL SHIELD SHATTERED! 2× DMG!', '#5eead4', 0.22, 'parry');
        }
      }

      e.hp = Math.max(0, e.hp - finalDmg);
      e.hitFlash = 1;
      prevHpMapRef.current.set(e.id, e.hp);

      // Boss Phase 2 transition check (<55% HP)
      if (evaluateBossPhaseTransition(e)) {
        playBossStingSound(true);
        triggerMangaImpactFrame(80, 0.055);
        vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 2.2, e.z), '#f43f5e', 14);
        onDefensePopup('✦ PHASE 2: CRYSTAL AEGIS & ARENA RUNES! ✦', '#f43f5e', 0.2, 'other');
      }

      if (e.phase !== 'staggered') {
        e.stagger += staggerAmt * stats.staggerMult;
        if (e.stagger >= e.maxStagger) {
          e.stagger = 0;
          e.phase = 'staggered';
          e.phaseTimer = e.isBoss ? 3.2 : 2.6;
          triggerMangaImpactFrame(60, 0.045);
          onDefensePopup('✦ STAGGER BREAK! 2× DMG ✦', '#fde047', 0.16, 'parry');
          playSpellCastSound('gravity');
        }
      }

      // Emit 0..100 percentage screen coords matching Player.tsx + GameHUD.tsx!
      if (camera) {
        _proj.set(e.x, e.y + (e.isBoss ? 4.4 : 2.0), e.z).project(camera);
        if (_proj.z < 1) {
          onDamageNumber({
            x: (_proj.x * 0.5 + 0.5) * 100,
            y: (-_proj.y * 0.5 + 0.5) * 100,
            amount: finalDmg,
            isFinisher: critRoll || e.phase === 'staggered',
            comboStep: critRoll ? 4 : 2,
          });
        }
      }

      if (e.hp <= 0) {
        handleEnemyDeath(e);
      }
    };

    const spawnVenomSpit = (e: IslandEnemyState, target: THREE.Vector3) => {
      if (projectilesRef.current.length >= MAX_PROJECTILES) return;
      const sx = e.x;
      const sy = e.y + (e.isBoss ? 3.2 : 1.15);
      const sz = e.z;
      const dx = target.x - sx;
      const dy = target.y + 1.0 - sy;
      const dz = target.z - sz;
      const len = Math.hypot(dx, dy, dz) || 1;
      const speed = e.isBoss ? 19.5 : 16.5;
      projectilesRef.current.push({
        id: `proj_${Date.now()}_${Math.random()}`,
        sourceEnemyId: e.id,
        x: sx,
        y: sy,
        z: sz,
        vx: (dx / len) * speed,
        vy: (dy / len) * speed,
        vz: (dz / len) * speed,
        damage: e.attackDamage,
        age: 0,
        maxAge: 2.8,
        reflected: false,
        color: e.isBoss ? '#5eead4' : '#c084fc',
      });
      playSpellCastSound('fire');
    };

    const spawnBossHazardRunes = (playerPos: THREE.Vector3, boss: IslandEnemyState) => {
      hazardsRef.current = [];
      const offsets: Array<[number, number]> = [
        [0, 0],
        [Math.cos(boss.yaw + 0.9) * 6.5, Math.sin(boss.yaw + 0.9) * 6.5],
        [Math.cos(boss.yaw - 1.1) * 7.2, Math.sin(boss.yaw - 1.1) * 7.2],
      ];
      offsets.slice(0, MAX_HAZARDS).forEach(([ox, oz], idx) => {
        const hx = playerPos.x + ox;
        const hz = playerPos.z + oz;
        hazardsRef.current.push({
          id: `haz_${Date.now()}_${idx}`,
          x: hx,
          y: getPhotorealGroundHeight(hx, hz),
          z: hz,
          radius: 3.4,
          elapsed: 0,
          detonateAt: 1.35 + idx * 0.16,
          detonated: false,
        });
      });
      playEnemyTelegraphSound(true);
    };

    useImperativeHandle(ref, () => ({
      spawnBossNow: () => {
        const boss = rosterRef.current.find((e) => e.isBoss);
        if (!boss) return;
        boss.alive = true;
        boss.hp = boss.maxHp;
        boss.stagger = 0;
        boss.bossPhase = 1;
        boss.crystalShield = 0;
        boss.phase = 'chase';
        boss.x = TEMPLE_CENTER.x - 4;
        boss.z = TEMPLE_CENTER.z - 4;
        boss.y = getPhotorealGroundHeight(boss.x, boss.z);
        prevHpMapRef.current.set(boss.id, boss.hp);
        playBossStingSound(false);
        vfxRef.current?.spawnShockwave(new THREE.Vector3(boss.x, boss.y + 1, boss.z), '#5eead4', 14);
      },
      startCombatTrial: (kind, originX, originZ) => {
        // Cancel any previous trial enemies
        for (const r of rosterRef.current) {
          if (r.isTrialEnemy) {
            r.alive = false;
            r.phase = 'patrol';
          }
        }
        const ids =
          kind === 'combat_wave'
            ? ['trial_wave_wolf_1', 'trial_wave_wolf_2', 'trial_wave_weaver_1']
            : ['trial_duel_sentinel'];

        ids.forEach((id, idx) => {
          const foe = rosterRef.current.find((r) => r.id === id);
          if (!foe) return;
          const ang = (idx / ids.length) * Math.PI * 2 + 0.4;
          const dist = kind === 'combat_wave' ? 9.5 : 8.0;
          foe.x = originX + Math.cos(ang) * dist;
          foe.z = originZ + Math.sin(ang) * dist;
          foe.homeX = originX;
          foe.homeZ = originZ;
          foe.y = getPhotorealGroundHeight(foe.x, foe.z);
          foe.hp = foe.maxHp;
          foe.stagger = 0;
          foe.elementalMark = null;
          foe.phase = 'chase';
          foe.alive = true;
          prevHpMapRef.current.set(foe.id, foe.hp);
          vfxRef.current?.spawnShockwave(new THREE.Vector3(foe.x, foe.y + 0.8, foe.z), '#fbbf24', 5.5);
        });

        activeTrialRef.current = {
          kind,
          enemyIds: ids,
          startTimeSec: clockTimeRef.current,
          elapsedSec: 0,
        };
        playBossStingSound(false);
        onCombatTrialStatusChange?.({
          kind,
          remainingEnemies: ids.length,
          totalEnemies: ids.length,
          elapsedSec: 0,
        });
      },
      cancelCombatTrial: () => {
        if (!activeTrialRef.current) return;
        for (const id of activeTrialRef.current.enemyIds) {
          const foe = rosterRef.current.find((r) => r.id === id);
          if (foe) {
            foe.alive = false;
            foe.phase = 'patrol';
          }
        }
        activeTrialRef.current = null;
        onCombatTrialStatusChange?.(null);
      },
      getNearestMarkedEnemyState: () => {
        const p = playerPosRef.current;
        let hasGale = false;
        let hasIgnite = false;
        for (const e of rosterRef.current) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - p.x, e.z - p.z) > 22) continue;
          if (e.elementalMark === 'gale') hasGale = true;
          if (e.elementalMark === 'ignite') hasIgnite = true;
        }
        return { hasGale, hasIgnite };
      },
      castActiveCard: (cardId, cardLevel, hunterStats, playerYaw) => {
        const p = playerPosRef.current;
        const rankMult = getCardRankMultiplier(cardLevel);
        const def = GREED_CARD_MAP.get(cardId);
        if (!def) return { success: false };

        if (cardId === 'tempest_gale') {
          playSpellCastSound('dash');
          const pullCenterX = p.x + Math.sin(playerYaw) * 5.2;
          const pullCenterZ = p.z + Math.cos(playerYaw) * 5.2;
          const centerY = getPhotorealGroundHeight(pullCenterX, pullCenterZ);
          vfxRef.current?.spawnShockwave(new THREE.Vector3(pullCenterX, centerY + 0.6, pullCenterZ), '#34d399', 11.5);
          let hitCount = 0;
          for (const e of rosterRef.current) {
            if (!e.alive) continue;
            const d = Math.hypot(e.x - pullCenterX, e.z - pullCenterZ);
            if (d <= 12.5) {
              hitCount++;
              if (!e.isDummy) {
                const pullStrength = e.isBoss ? 0.25 : 0.68;
                e.x += (pullCenterX - e.x) * pullStrength;
                e.z += (pullCenterZ - e.z) * pullStrength;
                e.y = getPhotorealGroundHeight(e.x, e.z);
              }
              e.elementalMark = 'gale';
              e.markTimer = 9.0;
              damageEnemy(e, 24 * rankMult, 24, cameraRef.current);
            }
          }
          return {
            success: true,
            banner: hitCount > 0 ? `🌀 TEMPEST GALE — ${hitCount} FOE${hitCount > 1 ? 'S' : ''} PRIMED [GALE]!` : '🌀 Tempest Gale!',
          };
        }

        if (cardId === 'crimson_cleave') {
          playSpellCastSound('fire');
          const slashX = p.x + Math.sin(playerYaw) * 3.6;
          const slashZ = p.z + Math.cos(playerYaw) * 3.6;
          vfxRef.current?.spawnShockwave(new THREE.Vector3(slashX, p.y + 1.0, slashZ), '#fb7185', 8.5);
          let reactionLabel: string | undefined;
          for (const e of rosterRef.current) {
            if (!e.alive) continue;
            const d = Math.hypot(e.x - slashX, e.z - slashZ);
            if (d <= 9.2) {
              const react = evaluateElementalReaction(e.elementalMark, 'crimson_cleave');
              if (react.reaction === 'firestorm') {
                reactionLabel = react.label ?? undefined;
                triggerMangaImpactFrame(65, 0.048);
                vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 1.1, e.z), '#ff6b35', 11.5);
                onDefensePopup(react.label!, react.color, 0.16, 'other');
                onGainNen(Math.round(14 * hunterStats.nenGainMult));
              }
              e.elementalMark = 'ignite';
              e.markTimer = 9.0;
              damageEnemy(
                e,
                42 * rankMult * react.damageMultiplier,
                32 + react.bonusStagger,
                cameraRef.current,
                react.reaction !== null
              );
            }
          }
          return { success: true, banner: reactionLabel ?? '🔥 Crimson Cleave!' };
        }

        if (cardId === 'thunder_step') {
          playSpellCastSound('slash');
          const targetX = p.x + Math.sin(playerYaw) * 8.5;
          const targetZ = p.z + Math.cos(playerYaw) * 8.5;
          vfxRef.current?.spawnShockwave(new THREE.Vector3(targetX, p.y + 1.0, targetZ), '#38bdf8', 9.5);
          let triggeredOverload = false;
          for (const e of rosterRef.current) {
            if (!e.alive) continue;
            const d = Math.hypot(e.x - targetX, e.z - targetZ);
            if (d <= 10.5) {
              const react = evaluateElementalReaction(e.elementalMark, 'thunder_step');
              if (react.reaction === 'overload') {
                triggeredOverload = true;
                e.elementalMark = null;
                triggerMangaImpactFrame(70, 0.052);
                vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 1.2, e.z), '#38bdf8', 13.0);
                onDefensePopup(react.label!, react.color, 0.18, 'other');
                onGainNen(Math.round(18 * hunterStats.nenGainMult));
                for (const other of rosterRef.current) {
                  if (!other.alive || other.id === e.id) continue;
                  if (Math.hypot(other.x - e.x, other.z - e.z) <= 13) {
                    damageEnemy(other, 48 * rankMult, 55, cameraRef.current, true);
                  }
                }
              }
              damageEnemy(
                e,
                46 * rankMult * react.damageMultiplier,
                38 + react.bonusStagger,
                cameraRef.current,
                react.reaction !== null
              );
            }
          }
          return { success: true, banner: triggeredOverload ? '⚡ OVERLOAD CHAIN DETONATION!' : '⚡ Thunder Step!' };
        }

        if (cardId === 'igris_wrath') {
          playSpellCastSound('fire');
          triggerMangaImpactFrame(90, 0.065);
          const blastX = p.x + Math.sin(playerYaw) * 7.5;
          const blastZ = p.z + Math.cos(playerYaw) * 7.5;
          const blastY = getPhotorealGroundHeight(blastX, blastZ);
          vfxRef.current?.spawnShockwave(new THREE.Vector3(blastX, blastY + 1.2, blastZ), '#ff5a26', 20);
          onDefensePopup('☄️ IGRIS WRATH — SOLAR FURNACE!', '#ff6a33', 0.28, 'other');
          for (const e of rosterRef.current) {
            if (!e.alive) continue;
            if (Math.hypot(e.x - blastX, e.z - blastZ) <= 21) {
              e.elementalMark = 'ignite';
              e.markTimer = 10;
              damageEnemy(e, 145 * rankMult, 120, cameraRef.current, true);
            }
          }
          return { success: true, banner: '☄️ IGRIS WRATH UNLEASHED!' };
        }

        if (cardId === 'shadow_sovereign') {
          playSpellCastSound('gravity');
          triggerMangaImpactFrame(75, 0.055);
          vfxRef.current?.spawnShockwave(new THREE.Vector3(p.x, p.y + 1.0, p.z), '#c084fc', 16);
          onDefensePopup('👑 SHADOW SOVEREIGN OVERDRIVE!', '#c084fc', 0.25, 'other');
          for (const e of rosterRef.current) {
            if (!e.alive) continue;
            if (Math.hypot(e.x - p.x, e.z - p.z) <= 16) {
              damageEnemy(e, 92 * rankMult, 90, cameraRef.current, true);
            }
          }
          return { success: true, banner: '👑 SHADOW SOVEREIGN — 12s OVERDRIVE!' };
        }

        return { success: true };
      },
    }));

    useFrame(({ clock, camera }, rawDelta) => {
      cameraRef.current = camera;
      const realDt = Math.min(rawDelta, 0.05);
      const t = clock.getElapsedTime();
      clockTimeRef.current = t;

      // Real Cinematic Slow-Motion Time Dilation on Perfect Dodge / Perfect Parry!
      let timeScale = 1.0;
      if (slowMoTimerRef.current > 0) {
        slowMoTimerRef.current = Math.max(0, slowMoTimerRef.current - realDt);
        timeScale = 0.26;
      }
      const dt = realDt * timeScale;

      if (counterSlashTimerRef.current > 0) {
        counterSlashTimerRef.current = Math.max(0, counterSlashTimerRef.current - realDt);
      }
      const counterReadyNow = counterSlashTimerRef.current > 0;
      if (counterReadyNow !== lastCounterReadyRef.current) {
        lastCounterReadyRef.current = counterReadyNow;
        onCounterSlashReadyChange?.(counterReadyNow);
      }

      const playerPos = playerPosRef.current;
      const roster = rosterRef.current;
      const bridgeList = enemiesRef.current;

      let activeBossSnap: BossHudSnapshot | null = null;
      let galePrimed = false;
      let ignitePrimed = false;

      // ── Update Active Venom Spit & Boss Crystal Projectiles ──────────────────
      const projs = projectilesRef.current;
      for (let pi = projs.length - 1; pi >= 0; pi--) {
        const pr = projs[pi];
        pr.age += dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.z += pr.vz * dt;

        let remove = pr.age >= pr.maxAge;

        if (!pr.reflected && !isPlayerDead) {
          const distP = Math.hypot(playerPos.x - pr.x, playerPos.y + 1.0 - pr.y, playerPos.z - pr.z);
          if (distP <= 1.65) {
            const evalRes = evaluateDefensiveTiming({
              rawDamage: pr.damage,
              isBlocking: isBlockingRef.current,
              blockHoldSec: blockHoldSecRef.current,
              isDodging: isDodgingRef.current,
              aegisActive,
              gamblersDiceActive,
              nenGainMult: stats.nenGainMult,
            });
            if (evalRes.nenGained > 0) onGainNen(evalRes.nenGained);

            if (evalRes.outcome === 'perfect_parry') {
              // DEFLECT VENOM ORB STRAIGHT BACK AT THE SHOOTER!
              pr.reflected = true;
              pr.age = 0;
              pr.vx = -pr.vx * 1.6;
              pr.vy = -pr.vy * 1.4;
              pr.vz = -pr.vz * 1.6;
              pr.color = '#fde047';
              slowMoTimerRef.current = Math.max(slowMoTimerRef.current, 0.18);
              triggerMangaImpactFrame(55, 0.045);
              playParryClangSound();
              vfxRef.current?.spawnShockwave(new THREE.Vector3(pr.x, pr.y, pr.z), '#fde047', 5.5);
              onDefensePopup(`⚡ VENOM DEFLECTED! +${evalRes.nenGained} NEN`, '#fde047', 0.18, 'parry');
              onCombatStat('parry');
            } else if (evalRes.outcome === 'perfect_dodge') {
              slowMoTimerRef.current = Math.max(slowMoTimerRef.current, evalRes.slowMoSec);
              counterSlashTimerRef.current = 3.5;
              playPerfectDodgeSound();
              vfxRef.current?.spawnShockwave(new THREE.Vector3(playerPos.x, playerPos.y + 0.9, playerPos.z), '#38bdf8', 5.2);
              onDefensePopup(`✦ PERFECT DODGE — COUNTER READY! +${evalRes.nenGained} NEN`, '#38bdf8', evalRes.slowMoSec, 'dodge');
              onCombatStat('dodge');
              remove = true;
            } else {
              playSwordHitSound(false, 1);
              applyPlayerHit(evalRes.damageTaken);
              remove = true;
            }
          }
        } else if (pr.reflected) {
          for (const foe of roster) {
            if (!foe.alive || foe.isDummy) continue;
            if (Math.hypot(foe.x - pr.x, foe.y + 1.1 - pr.y, foe.z - pr.z) <= 2.3) {
              damageEnemy(foe, pr.damage * 2.5, 95, camera, true);
              vfxRef.current?.spawnShockwave(new THREE.Vector3(foe.x, foe.y + 1.0, foe.z), '#fde047', 7.0);
              remove = true;
              break;
            }
          }
        }

        if (remove) {
          projs.splice(pi, 1);
        }
      }

      // Sync projectile mesh pool transforms
      for (let pi = 0; pi < MAX_PROJECTILES; pi++) {
        const mesh = projMeshRefs.current[pi];
        if (!mesh) continue;
        const pr = projs[pi];
        if (pr) {
          mesh.visible = true;
          mesh.position.set(pr.x, pr.y, pr.z);
          mesh.rotation.set(t * 7, t * 9, 0);
        } else {
          mesh.visible = false;
        }
      }

      // ── Update Boss Phase 2 Arena Hazard Runes ───────────────────────────────
      const hazards = hazardsRef.current;
      for (let hi = hazards.length - 1; hi >= 0; hi--) {
        const hz = hazards[hi];
        hz.elapsed += dt;
        if (!hz.detonated && hz.elapsed >= hz.detonateAt) {
          hz.detonated = true;
          playSpellCastSound('fire');
          vfxRef.current?.spawnShockwave(new THREE.Vector3(hz.x, hz.y + 0.4, hz.z), '#f43f5e', hz.radius * 1.45);
          if (!isPlayerDead && Math.hypot(playerPos.x - hz.x, playerPos.z - hz.z) <= hz.radius && playerPos.y < hz.y + 2.2) {
            if (isDodgingRef.current) {
              slowMoTimerRef.current = Math.max(slowMoTimerRef.current, 0.34);
              counterSlashTimerRef.current = 3.5;
              playPerfectDodgeSound();
              onGainNen(Math.round(35 * stats.nenGainMult));
              onDefensePopup('✦ RUNE PERFECT DODGE — COUNTER READY!', '#38bdf8', 0.34, 'dodge');
              onCombatStat('dodge');
            } else {
              applyPlayerHit(24);
            }
          }
        }
        if (hz.elapsed >= hz.detonateAt + 0.35) {
          hazards.splice(hi, 1);
        }
      }

      for (let hi = 0; hi < MAX_HAZARDS; hi++) {
        const hr = hazardRingRefs.current[hi];
        const hf = hazardFillRefs.current[hi];
        const hz = hazards[hi];
        if (!hr || !hf) continue;
        if (hz && !hz.detonated) {
          const p01 = Math.min(1, hz.elapsed / hz.detonateAt);
          hr.visible = true;
          hf.visible = true;
          hr.position.set(hz.x, hz.y + 0.16, hz.z);
          hf.position.set(hz.x, hz.y + 0.17, hz.z);
          hr.scale.set(hz.radius, hz.radius, 1);
          hf.scale.set(hz.radius * p01, hz.radius * p01, 1);
        } else {
          hr.visible = false;
          hf.visible = false;
        }
      }

      // ── Update All Island Enemies, Boss & Campfire Sparring Totem ────────────
      for (let i = 0; i < roster.length; i++) {
        const e = roster[i];
        const b = bridgeList[i];
        const grp = groupRefs.current[i];

        // 1. Detect melee blade damage applied directly to `enemiesRef` by Player.tsx!
        if (b && e.alive) {
          const prevHp = prevHpMapRef.current.get(e.id) ?? e.hp;
          if (b.hp < prevHp) {
            const rawDeltaDmg = prevHp - b.hp;
            const isCounterSlash = counterSlashTimerRef.current > 0;
            if (isCounterSlash) {
              counterSlashTimerRef.current = 0;
              onBlinkForward?.(3.2);
              triggerMangaImpactFrame(65, 0.048);
              playParryClangSound();
              vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 1.1, e.z), '#38bdf8', 7.5);
              onDefensePopup('⚡ COUNTER-SLASH! 2.2× CRIT!', '#38bdf8', 0.14, 'counter');
            }

            const bonusMult =
              stats.attackMult *
                (gamblersDiceActive ? 1.45 : 1) *
                (shadowOverdriveActive ? 1.6 : 1) *
                (e.phase === 'staggered' ? 2.0 : 1.0) *
                (isCounterSlash ? 2.2 : 1.0) -
              1.0;
            let extraDmg = bonusMult > 0 ? Math.round(rawDeltaDmg * bonusMult) : 0;

            // Boss Phase 2 Crystal Shield mitigation on melee hits
            if (e.crystalShield > 0) {
              e.crystalShield = Math.max(0, e.crystalShield - Math.round((rawDeltaDmg + extraDmg) * 0.9));
              extraDmg = Math.round(extraDmg * 0.35);
              if (e.crystalShield <= 0) {
                e.phase = 'staggered';
                e.phaseTimer = 3.6;
                e.stagger = 0;
                triggerMangaImpactFrame(75, 0.055);
                playParryClangSound();
                onDefensePopup('💎 CRYSTAL SHIELD SHATTERED! 2× DMG!', '#5eead4', 0.22, 'parry');
              }
            }

            e.hp = Math.max(0, b.hp - extraDmg);
            b.hp = e.hp;
            prevHpMapRef.current.set(e.id, e.hp);
            e.hitFlash = 1;
            onGainNen(Math.round((isCounterSlash ? 18 : 10) * stats.nenGainMult));

            if (evaluateBossPhaseTransition(e)) {
              playBossStingSound(true);
              triggerMangaImpactFrame(80, 0.055);
              vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 2.2, e.z), '#f43f5e', 14);
              onDefensePopup('✦ PHASE 2: CRYSTAL AEGIS & ARENA RUNES! ✦', '#f43f5e', 0.2, 'other');
            }

            if (e.phase !== 'staggered') {
              e.stagger += (rawDeltaDmg * 0.7 + (isCounterSlash ? 48 : 0)) * stats.staggerMult;
              if (e.stagger >= e.maxStagger) {
                e.stagger = 0;
                e.phase = 'staggered';
                e.phaseTimer = e.isBoss ? 3.2 : 2.6;
                triggerMangaImpactFrame(60, 0.045);
                onDefensePopup('✦ STAGGER BREAK! 2× DMG ✦', '#fde047', 0.16, 'parry');
                playSpellCastSound('gravity');
              }
            }
            if (e.hp <= 0) {
              handleEnemyDeath(e);
            }
          }
        }

        // 2. Respawn timer for defeated enemies
        if (!e.alive) {
          if (grp) grp.visible = false;
          if (ringRefs.current[i]) ringRefs.current[i]!.visible = false;
          if (ringFillRefs.current[i]) ringFillRefs.current[i]!.visible = false;
          if (e.isBoss && bossShieldRingRef.current) bossShieldRingRef.current.visible = false;
          if (b) {
            b.alive = false;
            b.hp = 0;
          }
          if (!e.isTrialEnemy && (!e.isBoss || bossUnlocked)) {
            e.respawnTimer -= dt;
            if (e.respawnTimer <= 0) {
              e.alive = true;
              e.hp = e.maxHp;
              e.stagger = 0;
              e.bossPhase = 1;
              e.crystalShield = 0;
              e.phase = 'patrol';
              e.x = e.homeX;
              e.z = e.homeZ;
              e.y = getPhotorealGroundHeight(e.x, e.z);
              prevHpMapRef.current.set(e.id, e.hp);
            }
          }
          continue;
        }

        if (grp) grp.visible = true;
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - realDt * 4.5);
        if (e.markTimer > 0) {
          e.markTimer -= dt;
          if (e.markTimer <= 0) e.elementalMark = null;
        }

        const dx = playerPos.x - e.x;
        const dz = playerPos.z - e.z;
        const distToPlayer = Math.hypot(dx, dz);
        const distFromHome = Math.hypot(e.x - e.homeX, e.z - e.homeZ);

        if (distToPlayer < 22) {
          if (e.elementalMark === 'gale') galePrimed = true;
          if (e.elementalMark === 'ignite') ignitePrimed = true;
        }

        // Boss Phase 2 periodic Arena Hazard Runes!
        if (e.isBoss && e.bossPhase === 2 && !isPlayerDead && distToPlayer < 32 && e.phase !== 'staggered') {
          e.hazardCooldown -= dt;
          if (e.hazardCooldown <= 0) {
            e.hazardCooldown = 6.2;
            spawnBossHazardRunes(playerPos, e);
          }
        }

        // 3. Skill-driven Telegraphed AI State Machine
        if (e.phase === 'staggered') {
          e.phaseTimer -= dt;
          if (e.phaseTimer <= 0) {
            e.phase = e.isDummy ? 'patrol' : 'chase';
            if (e.isDummy) e.phaseTimer = 2.8;
          }
        } else if (e.phase === 'windup') {
          e.phaseTimer -= dt;
          e.yaw = Math.atan2(dx, dz);
          if (e.phaseTimer <= 0) {
            e.phase = 'strike';
            e.phaseTimer = e.attackKind === 'ground_slam' ? 0.30 : 0.24;
            e.strikeHitApplied = false;

            if (e.attackKind === 'venom_spit' && distToPlayer > 4.2) {
              spawnVenomSpit(e, playerPos);
              e.strikeHitApplied = true; // Projectile handles hit check!
            } else if (e.attackKind === 'ground_slam') {
              playSpellCastSound('gravity');
              vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 0.35, e.z), '#ff6b35', e.attackRange * 1.15);
            } else if (!e.isDummy) {
              const dirLen = distToPlayer || 1;
              const lungeSpd = e.archetype === 'moss_wolf' ? 14.5 : e.isBoss ? 11.2 : 8.5;
              e.vx = (dx / dirLen) * lungeSpd;
              e.vz = (dz / dirLen) * lungeSpd;
              if (e.isBoss && e.bossPhase === 2) {
                spawnVenomSpit(e, playerPos);
              }
            }
          }
        } else if (e.phase === 'strike') {
          e.phaseTimer -= dt;
          if (!e.isDummy) {
            e.x += e.vx * dt;
            e.z += e.vz * dt;
            e.vx *= Math.exp(-6 * dt);
            e.vz *= Math.exp(-6 * dt);
          }

          const curDist = Math.hypot(playerPos.x - e.x, playerPos.z - e.z);
          const jumpedOverSlam = e.attackKind === 'ground_slam' && playerPos.y > e.y + 1.1;

          if (!e.strikeHitApplied && !isPlayerDead && !jumpedOverSlam && curDist <= e.attackRange + 0.75) {
            e.strikeHitApplied = true;
            const evalRes = evaluateDefensiveTiming({
              rawDamage: e.attackDamage,
              isBlocking: isBlockingRef.current,
              blockHoldSec: blockHoldSecRef.current,
              isDodging: isDodgingRef.current,
              aegisActive,
              gamblersDiceActive,
              nenGainMult: stats.nenGainMult,
            });

            if (evalRes.nenGained > 0) onGainNen(evalRes.nenGained);

            if (evalRes.outcome === 'perfect_parry') {
              slowMoTimerRef.current = Math.max(slowMoTimerRef.current, evalRes.slowMoSec);
              triggerMangaImpactFrame(65, 0.048);
              playParryClangSound();
              vfxRef.current?.spawnShockwave(new THREE.Vector3(playerPos.x, playerPos.y + 1.1, playerPos.z), '#fde047', 6.8);
              onDefensePopup(`⚡ PERFECT PARRY! +${evalRes.nenGained} NEN`, '#fde047', evalRes.slowMoSec, 'parry');
              onCombatStat('parry');
              e.stagger = 0;
              e.phase = 'staggered';
              e.phaseTimer = e.isBoss ? 3.2 : 2.6;
              e.vx = -e.vx * 0.7;
              e.vz = -e.vz * 0.7;
            } else if (evalRes.outcome === 'perfect_dodge') {
              slowMoTimerRef.current = Math.max(slowMoTimerRef.current, evalRes.slowMoSec);
              counterSlashTimerRef.current = 3.5;
              playPerfectDodgeSound();
              vfxRef.current?.spawnShockwave(new THREE.Vector3(playerPos.x, playerPos.y + 0.9, playerPos.z), '#38bdf8', 5.6);
              onDefensePopup(`✦ PERFECT DODGE — COUNTER READY! +${evalRes.nenGained} NEN`, '#38bdf8', evalRes.slowMoSec, 'dodge');
              onCombatStat('dodge');
            } else if (e.isDummy) {
              // Practice dummy deals 0 damage so players can safely drill parry/dodge timing!
              onDefensePopup('🎯 TIP: PRESS [F] PARRY OR [V] DODGE ON RED RING!', '#fbbf24', 0, 'other');
            } else if (evalRes.outcome === 'block') {
              playSwordHitSound(false, 1);
              applyPlayerHit(evalRes.damageTaken);
              onDefensePopup('🛡️ BLOCKED', '#93c5fd', 0, 'other');
            } else {
              playSwordHitSound(false, 1);
              applyPlayerHit(evalRes.damageTaken);
            }
          }

          if (e.phase === 'strike' && e.phaseTimer <= 0) {
            e.phase = 'recover';
            e.phaseTimer = e.isDummy ? 2.6 : e.isBoss ? 1.1 : 1.05;
          }
        } else if (e.phase === 'recover') {
          e.phaseTimer -= dt;
          if (e.phaseTimer <= 0) {
            e.phase = e.isDummy ? 'patrol' : 'chase';
          }
        } else {
          // Patrol / Chase
          if (e.isDummy) {
            // Campfire Sparring Totem periodically telegraphs a safe practice swing when player is nearby!
            if (!isPlayerDead && distToPlayer <= e.aggroRadius) {
              e.yaw = Math.atan2(dx, dz);
              e.phaseTimer -= dt;
              if (e.phaseTimer <= 0 && distToPlayer <= e.attackRange + 0.8) {
                e.phase = 'windup';
                e.phaseTimer = e.windupDuration;
                playEnemyTelegraphSound(false);
              }
            } else {
              e.phaseTimer = 2.6;
            }
          } else if (!isPlayerDead && distToPlayer < e.aggroRadius && (e.isTrialEnemy || distFromHome < 44)) {
            e.phase = 'chase';
            e.yaw = Math.atan2(dx, dz);
            const readyRange = e.attackKind === 'venom_spit' ? e.attackRange : e.attackRange * 0.92;
            if (distToPlayer <= readyRange) {
              e.phase = 'windup';
              e.phaseTimer = e.windupDuration;
              playEnemyTelegraphSound(e.isBoss || e.archetype === 'stone_sentinel');
            } else {
              const step = e.moveSpeed * dt;
              e.x += (dx / distToPlayer) * step;
              e.z += (dz / distToPlayer) * step;
            }
          } else {
            e.phase = 'patrol';
            const orbitAng = t * 0.32 + i * 1.9;
            const targetX = e.homeX + Math.cos(orbitAng) * 4.5;
            const targetZ = e.homeZ + Math.sin(orbitAng) * 4.5;
            const pdx = targetX - e.x;
            const pdz = targetZ - e.z;
            const pd = Math.hypot(pdx, pdz);
            if (pd > 0.3) {
              e.yaw = Math.atan2(pdx, pdz);
              const step = Math.min(pd, e.moveSpeed * 0.36 * dt);
              e.x += (pdx / pd) * step;
              e.z += (pdz / pd) * step;
            }
          }
        }

        // Apply melee knockback from Player.tsx bridge
        if (b && !e.isDummy && (Math.abs(b.knockbackX) > 0.01 || Math.abs(b.knockbackZ) > 0.01)) {
          e.x += b.knockbackX * dt;
          e.z += b.knockbackZ * dt;
          const damp = Math.exp(-8 * dt);
          b.knockbackX *= damp;
          b.knockbackZ *= damp;
        }

        e.y = getPhotorealGroundHeight(e.x, e.z);
        if (!e.isDummy) {
          const posObj = { x: e.x, y: e.y, z: e.z };
          resolvePhotorealCollision(posObj, undefined, e.isBoss ? 2.2 : 0.85, 2.0);
          e.x = posObj.x;
          e.z = posObj.z;
          e.y = getPhotorealGroundHeight(e.x, e.z);
        }

        // Sync back to Player.tsx `enemiesRef` bridge
        if (b) {
          b.position.x = e.x;
          b.position.y = e.y;
          b.position.z = e.z;
          b.hp = e.hp;
          b.alive = e.alive;
          b.yaw = e.yaw;
          b.hitFlash = e.hitFlash;
        }

        // Update 3D transform & combat posture
        if (grp) {
          const hoverY = e.isBoss
            ? Math.sin(t * 2.4) * 0.45
            : e.archetype === 'stone_sentinel'
            ? Math.sin(t * 2.8 + i) * 0.14
            : 0;
          grp.position.set(e.x, e.y + hoverY, e.z);
          const staggerWobble = e.phase === 'staggered' ? Math.sin(t * 24) * 0.22 : 0;
          const hitWobble = e.isDummy ? Math.sin(e.hitFlash * Math.PI * 3) * 0.25 : 0;
          const windupPitch = e.phase === 'windup' ? -0.24 : e.phase === 'strike' ? 0.26 : 0;
          grp.rotation.set(windupPitch + hitWobble, e.yaw + staggerWobble, staggerWobble * 0.5);
          const scPulse = 1 + e.hitFlash * 0.08;
          grp.scale.setScalar(scPulse);
        }

        // Boss Phase 2 Crystal Shield Aura Ring
        if (e.isBoss && bossShieldRingRef.current) {
          bossShieldRingRef.current.visible = e.crystalShield > 0;
          if (e.crystalShield > 0) {
            bossShieldRingRef.current.position.set(e.x, e.y + 3.2, e.z);
            bossShieldRingRef.current.rotation.z = t * 1.4;
          }
        }

        // Update crisp 3D Ground Telegraph Danger Ring during `windup`!
        const ring = ringRefs.current[i];
        const ringFill = ringFillRefs.current[i];
        if (ring && ringFill) {
          const showTelegraph = e.phase === 'windup';
          ring.visible = showTelegraph;
          ringFill.visible = showTelegraph;
          if (showTelegraph) {
            const prog = 1 - Math.max(0, e.phaseTimer / e.windupDuration);
            ring.position.set(e.x, e.y + 0.14, e.z);
            ringFill.position.set(e.x, e.y + 0.15, e.z);
            const rScale = e.attackKind === 'venom_spit' ? 2.6 : e.attackRange;
            ring.scale.set(rScale, rScale, 1);
            ringFill.scale.set(rScale * prog, rScale * prog, 1);
          }
        }

        // Update overhead HP/Stagger/Mark DOM refs directly (zero React re-renders per frame!)
        const hpEl = hpBarFillRefs.current[i];
        if (hpEl) hpEl.style.width = `${Math.max(0, (e.hp / e.maxHp) * 100)}%`;
        const stagEl = stagBarFillRefs.current[i];
        if (stagEl) {
          stagEl.style.width =
            e.phase === 'staggered' ? '100%' : `${Math.min(100, (e.stagger / e.maxStagger) * 100)}%`;
          stagEl.style.background = e.phase === 'staggered' ? '#fde047' : '#38bdf8';
        }
        const markEl = markBadgeRefs.current[i];
        if (markEl) {
          if (e.phase === 'staggered') {
            markEl.textContent = '★ STAGGERED 2×';
            markEl.style.color = '#fde047';
          } else if (e.elementalMark === 'gale') {
            markEl.textContent = '🌀 GALE — HIT W/ FLAME!';
            markEl.style.color = '#34d399';
          } else if (e.elementalMark === 'ignite') {
            markEl.textContent = '🔥 IGNITE — HIT W/ THUNDER!';
            markEl.style.color = '#fb7185';
          } else if (e.phase === 'windup') {
            markEl.textContent =
              e.attackKind === 'ground_slam'
                ? '⚠ SLAM! JUMP / PARRY [F]'
                : e.attackKind === 'venom_spit'
                ? '⚠ VENOM! DEFLECT [F]'
                : '⚠ PARRY [F] / DODGE [V]';
            markEl.style.color = '#ff6b6b';
          } else if (e.isDummy) {
            markEl.textContent = '⚔️ SPARRING TOTEM';
            markEl.style.color = '#fde68a';
          } else {
            markEl.textContent = '';
          }
        }

        if (e.isBoss && distToPlayer < 48) {
          activeBossSnap = {
            name: e.bossPhase === 2 ? `${e.name} · AWAKENED` : e.name,
            hp: e.hp,
            maxHp: e.maxHp,
            stagger: e.stagger,
            maxStagger: e.maxStagger,
            crystalShield: e.crystalShield,
            maxCrystalShield: e.maxCrystalShield,
            phase: e.bossPhase,
            staggered: e.phase === 'staggered',
            elementalMark: e.elementalMark,
          };
        }
      }

      // Throttled HUD sync for Boss bar, Shrine Combat Trial & Deck Synergy Ready glow (every 120ms)
      hudSyncAccumRef.current += realDt;
      if (hudSyncAccumRef.current >= 0.12) {
        hudSyncAccumRef.current = 0;
        onBossHudChange(activeBossSnap);
        if (activeTrialRef.current) {
          const tr = activeTrialRef.current;
          const remaining = tr.enemyIds.filter((id) => roster.find((r) => r.id === id)?.alive).length;
          onCombatTrialStatusChange?.({
            kind: tr.kind,
            remainingEnemies: remaining,
            totalEnemies: tr.enemyIds.length,
            elapsedSec: Math.max(0, t - tr.startTimeSec),
          });
        }
        if (
          lastSynergyRef.current.gale !== galePrimed ||
          lastSynergyRef.current.ignite !== ignitePrimed
        ) {
          lastSynergyRef.current = { gale: galePrimed, ignite: ignitePrimed };
          onSynergyReadyChange({ galePrimed, ignitePrimed });
        }
      }
    });

    return (
      <group name="island-combat-system">
        {rosterRef.current.map((enemy, idx) => (
          <group key={enemy.id}>
            <group
              ref={(el) => {
                groupRefs.current[idx] = el;
              }}
              position={[enemy.x, enemy.y, enemy.z]}
              visible={enemy.alive}
            >
              <EnemyVisualMesh
                enemy={enemy}
                wolfScene={wolfGltf.scene}
                spiderScene={spiderGltf.scene}
                rockScene={rockGltf.scene}
                columnScene={columnGltf.scene}
                swordScene={swordGltf.scene}
                crystal1Scene={crystal1Gltf.scene}
                crystal2Scene={crystal2Gltf.scene}
                crystal4Scene={crystal4Gltf.scene}
              />

              {/* Clean overhead combat bar */}
              {!enemy.isBoss && (
                <Html
                  position={[0, enemy.archetype === 'stone_sentinel' ? 4.3 : 2.35, 0]}
                  center
                  distanceFactor={18}
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  <div style={{ width: 106, textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
                    <div
                      ref={(el) => {
                        markBadgeRefs.current[idx] = el;
                      }}
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        letterSpacing: 0.4,
                        textShadow: '0 1px 4px #000',
                        marginBottom: 2,
                        whiteSpace: 'nowrap',
                      }}
                    />
                    <div
                      style={{
                        height: 6,
                        background: 'rgba(10,14,20,0.8)',
                        borderRadius: 4,
                        overflow: 'hidden',
                        border: '1px solid rgba(255,255,255,0.22)',
                      }}
                    >
                      <div
                        ref={(el) => {
                          hpBarFillRefs.current[idx] = el;
                        }}
                        style={{
                          width: '100%',
                          height: '100%',
                          background: enemy.isDummy
                            ? 'linear-gradient(90deg, #10b981, #fbbf24)'
                            : 'linear-gradient(90deg, #ef4444, #f97316)',
                        }}
                      />
                    </div>
                    <div
                      style={{
                        height: 3,
                        marginTop: 2,
                        background: 'rgba(10,14,20,0.7)',
                        borderRadius: 3,
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        ref={(el) => {
                          stagBarFillRefs.current[idx] = el;
                        }}
                        style={{
                          width: '0%',
                          height: '100%',
                          background: '#38bdf8',
                        }}
                      />
                    </div>
                  </div>
                </Html>
              )}
            </group>

            {/* Telegraphed Attack Danger Ring */}
            <mesh
              ref={(el) => {
                ringRefs.current[idx] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <ringGeometry args={[0.92, 1.0, 40]} />
              <meshBasicMaterial
                color="#ff4545"
                transparent
                opacity={0.85}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            <mesh
              ref={(el) => {
                ringFillRefs.current[idx] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <circleGeometry args={[0.92, 36]} />
              <meshBasicMaterial
                color="#ff6b35"
                transparent
                opacity={0.28}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}

        {/* Boss Phase 2 Crystal Shield Aura Ring */}
        <mesh ref={bossShieldRingRef} visible={false}>
          <ringGeometry args={[3.4, 3.85, 48]} />
          <meshBasicMaterial
            color="#5eead4"
            transparent
            opacity={0.78}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>

        {/* Pooled Venom Spit / Boss Crystal Projectiles (authored .glb shards!) */}
        {Array.from({ length: MAX_PROJECTILES }).map((_, pi) => (
          <group
            key={`enemy-proj-${pi}`}
            ref={(el) => {
              projMeshRefs.current[pi] = el;
            }}
            visible={false}
          >
            <ProjectileVisual crystalScene={crystal4Gltf.scene} />
          </group>
        ))}

        {/* Pooled Boss Phase 2 Arena Hazard Runes */}
        {Array.from({ length: MAX_HAZARDS }).map((_, hi) => (
          <group key={`boss-haz-${hi}`}>
            <mesh
              ref={(el) => {
                hazardRingRefs.current[hi] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <ringGeometry args={[0.88, 1.0, 36]} />
              <meshBasicMaterial
                color="#f43f5e"
                transparent
                opacity={0.9}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
            <mesh
              ref={(el) => {
                hazardFillRefs.current[hi] = el;
              }}
              rotation={[-Math.PI / 2, 0, 0]}
              visible={false}
            >
              <circleGeometry args={[0.88, 32]} />
              <meshBasicMaterial
                color="#fb7185"
                transparent
                opacity={0.32}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          </group>
        ))}
      </group>
    );
  }
);

useGLTF.preload('/models/enemies/Wolf.glb');
useGLTF.preload('/models/enemies/Spider.glb');
useGLTF.preload('/models/nature/Rock_Moss_3.glb');
useGLTF.preload('/models/landmarks/Column_Broken.glb');
useGLTF.preload('/models/weapons/steel_sword.glb');
useGLTF.preload('/models/landmarks/Crystal1.glb');
useGLTF.preload('/models/landmarks/Crystal2.glb');
useGLTF.preload('/models/landmarks/Crystal4.glb');
