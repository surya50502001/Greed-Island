import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { EnemyEntity } from '../Enemies';
import {
  IslandEnemyState,
  createIslandEnemyRoster,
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
  staggered: boolean;
  elementalMark: 'gale' | 'ignite' | null;
}

export interface IslandCombatHandle {
  castActiveCard: (
    cardId: GreedCardId,
    cardLevel: number,
    stats: DerivedHunterStats,
    playerYaw: number
  ) => { success: boolean; banner?: string };
  spawnBossNow: () => void;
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
  onDefensePopup: (label: string, color: string, slowMoSec: number) => void;
  onCardDropped: (drop: WorldCardDropEvent) => void;
  onCombatStat: (kind: 'kill' | 'parry' | 'dodge' | 'boss') => void;
  onDamageNumber: (ev: FloatingDamageEvent) => void;
  onBossHudChange: (snap: BossHudSnapshot | null) => void;
  onSynergyReadyChange: (flags: { galePrimed: boolean; ignitePrimed: boolean }) => void;
}

const _proj = new THREE.Vector3();

function EnemyVisualMesh({
  enemy,
  wolfScene,
  spiderScene,
  rockScene,
  crystal1Scene,
  crystal2Scene,
}: {
  enemy: IslandEnemyState;
  wolfScene: THREE.Group;
  spiderScene: THREE.Group;
  rockScene: THREE.Group;
  crystal1Scene: THREE.Group;
  crystal2Scene: THREE.Group;
}) {
  const model = useMemo(() => {
    const group = new THREE.Group();
    if (enemy.archetype === 'moss_wolf') {
      const c = cloneSkinned(wolfScene);
      c.scale.setScalar(0.55);
      group.add(c);
    } else if (enemy.archetype === 'ruins_weaver') {
      const c = cloneSkinned(spiderScene);
      c.scale.setScalar(0.58);
      group.add(c);
    } else if (enemy.archetype === 'stone_sentinel') {
      // Authored .glb Ancient Stone Sentinel (Mossy torso boulders + floating emerald crystal core)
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
      // Spiritheart Guardian Island Boss — imposing levitating crystal & mossy stone relic entity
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
  }, [enemy.archetype, wolfScene, spiderScene, rockScene, crystal1Scene, crystal2Scene]);

  return <primitive object={model} />;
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
      onCardDropped,
      onCombatStat,
      onDamageNumber,
      onBossHudChange,
      onSynergyReadyChange,
    },
    ref
  ) {
    const wolfGltf = useGLTF('/models/enemies/Wolf.glb');
    const spiderGltf = useGLTF('/models/enemies/Spider.glb');
    const rockGltf = useGLTF('/models/nature/Rock_Moss_3.glb');
    const crystal1Gltf = useGLTF('/models/landmarks/Crystal1.glb');
    const crystal2Gltf = useGLTF('/models/landmarks/Crystal2.glb');

    const rosterRef = useRef<IslandEnemyState[]>(createIslandEnemyRoster(bossUnlocked));
    const groupRefs = useRef<Array<THREE.Group | null>>([]);
    const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
    const ringFillRefs = useRef<Array<THREE.Mesh | null>>([]);
    const hpBarFillRefs = useRef<Array<HTMLDivElement | null>>([]);
    const stagBarFillRefs = useRef<Array<HTMLDivElement | null>>([]);
    const markBadgeRefs = useRef<Array<HTMLDivElement | null>>([]);
    const hudSyncAccumRef = useRef(0);
    const prevHpMapRef = useRef<Map<string, number>>(new Map());
    const lastSynergyRef = useRef({ gale: false, ignite: false });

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
        boss.phase = 'patrol';
        boss.x = TEMPLE_CENTER.x - 4;
        boss.z = TEMPLE_CENTER.z - 4;
        boss.y = getPhotorealGroundHeight(boss.x, boss.z);
        prevHpMapRef.current.set(boss.id, boss.hp);
      }
    }, [bossUnlocked]);

    const handleEnemyDeath = (e: IslandEnemyState) => {
      e.alive = false;
      e.hp = 0;
      e.phase = 'patrol';
      e.elementalMark = null;
      e.respawnTimer = e.isBoss ? 45 : 22;
      onCombatStat(e.isBoss ? 'boss' : 'kill');
      onGainNen(Math.round((e.isBoss ? 60 : 18) * stats.nenGainMult));
      vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 0.8, e.z), e.isBoss ? '#5eead4' : '#fbbf24', e.isBoss ? 9.5 : 4.2);

      // Guaranteed drop under Gambler's Dice or Boss kill, otherwise generous archetype drop rate!
      const roll = Math.random();
      if (e.isBoss || gamblersDiceActive || roll <= e.dropChance) {
        onCardDropped({
          id: `drop_${e.id}_${Date.now()}`,
          cardId: e.dropCardId,
          x: e.x,
          y: e.y + 1.1,
          z: e.z,
        });
      }
    };

    const damageEnemy = (
      e: IslandEnemyState,
      baseDamage: number,
      staggerAmt: number,
      camera: THREE.Camera | null,
      size: { width: number; height: number } | null,
      forceCrit = false
    ) => {
      if (!e.alive) return;
      const critRoll = forceCrit || Math.random() < stats.critChance + (spiritSightActive ? 0.3 : 0);
      const staggerMult = e.phase === 'staggered' ? 2.0 : 1.0;
      const diceMult = gamblersDiceActive ? 1.45 : 1.0;
      const shadowMult = shadowOverdriveActive ? 1.6 : 1.0;
      const finalDmg = Math.max(
        1,
        Math.round(baseDamage * stats.attackMult * diceMult * shadowMult * staggerMult * (critRoll ? 1.55 : 1.0))
      );

      e.hp = Math.max(0, e.hp - finalDmg);
      e.hitFlash = 1;
      prevHpMapRef.current.set(e.id, e.hp);

      if (e.phase !== 'staggered') {
        e.stagger += staggerAmt * stats.staggerMult;
        if (e.stagger >= e.maxStagger) {
          e.stagger = 0;
          e.phase = 'staggered';
          e.phaseTimer = e.isBoss ? 3.2 : 2.6;
          onDefensePopup('✦ STAGGER BREAK! 2× DMG ✦', '#fde047', 0.14);
          playSpellCastSound('gravity');
        }
      }

      if (camera && size) {
        _proj.set(e.x, e.y + (e.isBoss ? 4.4 : 2.1), e.z).project(camera);
        if (_proj.z < 1) {
          onDamageNumber({
            x: (_proj.x * 0.5 + 0.5) * size.width,
            y: (-_proj.y * 0.5 + 0.5) * size.height,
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

    const cameraRef = useRef<THREE.Camera | null>(null);
    const sizeRef = useRef<{ width: number; height: number }>({ width: 1280, height: 720 });

    useImperativeHandle(ref, () => ({
      spawnBossNow: () => {
        const boss = rosterRef.current.find((e) => e.isBoss);
        if (!boss) return;
        boss.alive = true;
        boss.hp = boss.maxHp;
        boss.stagger = 0;
        boss.phase = 'chase';
        boss.x = TEMPLE_CENTER.x - 4;
        boss.z = TEMPLE_CENTER.z - 4;
        boss.y = getPhotorealGroundHeight(boss.x, boss.z);
        prevHpMapRef.current.set(boss.id, boss.hp);
        vfxRef.current?.spawnShockwave(new THREE.Vector3(boss.x, boss.y + 1, boss.z), '#5eead4', 12);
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
              // Physically vacuum enemies toward vortex center!
              const pullStrength = e.isBoss ? 0.25 : 0.68;
              e.x += (pullCenterX - e.x) * pullStrength;
              e.z += (pullCenterZ - e.z) * pullStrength;
              e.y = getPhotorealGroundHeight(e.x, e.z);
              e.elementalMark = 'gale';
              e.markTimer = 9.0;
              damageEnemy(e, 24 * rankMult, 24, cameraRef.current, sizeRef.current);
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
                vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 1.1, e.z), '#ff6b35', 11.5);
                onDefensePopup(react.label!, react.color, 0.16);
                onGainNen(Math.round(14 * hunterStats.nenGainMult));
              }
              e.elementalMark = 'ignite';
              e.markTimer = 9.0;
              damageEnemy(
                e,
                42 * rankMult * react.damageMultiplier,
                32 + react.bonusStagger,
                cameraRef.current,
                sizeRef.current,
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
                vfxRef.current?.spawnShockwave(new THREE.Vector3(e.x, e.y + 1.2, e.z), '#38bdf8', 13.0);
                onDefensePopup(react.label!, react.color, 0.18);
                onGainNen(Math.round(18 * hunterStats.nenGainMult));
                // Overload chain arcs to nearby foes!
                for (const other of rosterRef.current) {
                  if (!other.alive || other.id === e.id) continue;
                  if (Math.hypot(other.x - e.x, other.z - e.z) <= 13) {
                    damageEnemy(other, 48 * rankMult, 55, cameraRef.current, sizeRef.current, true);
                  }
                }
              }
              damageEnemy(
                e,
                46 * rankMult * react.damageMultiplier,
                38 + react.bonusStagger,
                cameraRef.current,
                sizeRef.current,
                react.reaction !== null
              );
            }
          }
          return { success: true, banner: triggeredOverload ? '⚡ OVERLOAD CHAIN DETONATION!' : '⚡ Thunder Step!' };
        }

        if (cardId === 'igris_wrath') {
          playSpellCastSound('fire');
          const blastX = p.x + Math.sin(playerYaw) * 7.5;
          const blastZ = p.z + Math.cos(playerYaw) * 7.5;
          const blastY = getPhotorealGroundHeight(blastX, blastZ);
          vfxRef.current?.spawnShockwave(new THREE.Vector3(blastX, blastY + 1.2, blastZ), '#ff5a26', 20);
          onDefensePopup('☄️ IGRIS WRATH — SOLAR FURNACE!', '#ff6a33', 0.28);
          for (const e of rosterRef.current) {
            if (!e.alive) continue;
            if (Math.hypot(e.x - blastX, e.z - blastZ) <= 21) {
              e.elementalMark = 'ignite';
              e.markTimer = 10;
              damageEnemy(e, 145 * rankMult, 120, cameraRef.current, sizeRef.current, true);
            }
          }
          return { success: true, banner: '☄️ IGRIS WRATH UNLEASHED!' };
        }

        if (cardId === 'shadow_sovereign') {
          playSpellCastSound('gravity');
          vfxRef.current?.spawnShockwave(new THREE.Vector3(p.x, p.y + 1.0, p.z), '#c084fc', 16);
          onDefensePopup('👑 SHADOW SOVEREIGN OVERDRIVE!', '#c084fc', 0.25);
          for (const e of rosterRef.current) {
            if (!e.alive) continue;
            if (Math.hypot(e.x - p.x, e.z - p.z) <= 16) {
              damageEnemy(e, 92 * rankMult, 90, cameraRef.current, sizeRef.current, true);
            }
          }
          return { success: true, banner: '👑 SHADOW SOVEREIGN — 12s OVERDRIVE!' };
        }

        return { success: true };
      },
    }));

    useFrame(({ clock, camera, size }, rawDelta) => {
      cameraRef.current = camera;
      sizeRef.current = size;
      const dt = Math.min(rawDelta, 0.05);
      const t = clock.getElapsedTime();
      const playerPos = playerPosRef.current;
      const roster = rosterRef.current;
      const bridgeList = enemiesRef.current;

      let activeBossSnap: BossHudSnapshot | null = null;
      let galePrimed = false;
      let ignitePrimed = false;

      for (let i = 0; i < roster.length; i++) {
        const e = roster[i];
        const b = bridgeList[i];
        const grp = groupRefs.current[i];

        // 1. Detect melee blade damage applied directly to `enemiesRef` by Player.tsx!
        if (b && e.alive) {
          const prevHp = prevHpMapRef.current.get(e.id) ?? e.hp;
          if (b.hp < prevHp) {
            const rawDeltaDmg = prevHp - b.hp;
            // Apply Greed Island attack multipliers, stagger bonus, and Nen gain on every sword hit!
            const bonusMult =
              (stats.attackMult *
                (gamblersDiceActive ? 1.45 : 1) *
                (shadowOverdriveActive ? 1.6 : 1) *
                (e.phase === 'staggered' ? 2.0 : 1.0)) -
              1.0;
            const extraDmg = bonusMult > 0 ? Math.round(rawDeltaDmg * bonusMult) : 0;
            e.hp = Math.max(0, b.hp - extraDmg);
            b.hp = e.hp;
            prevHpMapRef.current.set(e.id, e.hp);
            e.hitFlash = 1;
            onGainNen(Math.round(9 * stats.nenGainMult));

            if (e.phase !== 'staggered') {
              e.stagger += rawDeltaDmg * 0.65 * stats.staggerMult;
              if (e.stagger >= e.maxStagger) {
                e.stagger = 0;
                e.phase = 'staggered';
                e.phaseTimer = e.isBoss ? 3.2 : 2.6;
                onDefensePopup('✦ STAGGER BREAK! 2× DMG ✦', '#fde047', 0.14);
                playSpellCastSound('gravity');
              }
            }
            if (e.hp <= 0) {
              handleEnemyDeath(e);
            }
          }
        }

        // 2. Respawn timer for defeated enemies (Boss stays dormant until re-challenged / respawned)
        if (!e.alive) {
          if (grp) grp.visible = false;
          if (b) {
            b.alive = false;
            b.hp = 0;
          }
          if (!e.isBoss || bossUnlocked) {
            e.respawnTimer -= dt;
            if (e.respawnTimer <= 0) {
              e.alive = true;
              e.hp = e.maxHp;
              e.stagger = 0;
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
        if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 4.5);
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

        // 3. Skill-driven Telegraphed AI State Machine (Patrol -> Chase -> Windup -> Strike -> Recover / Staggered)
        if (e.phase === 'staggered') {
          e.phaseTimer -= dt;
          if (e.phaseTimer <= 0) {
            e.phase = 'chase';
          }
        } else if (e.phase === 'windup') {
          e.phaseTimer -= dt;
          e.yaw = Math.atan2(dx, dz);
          if (e.phaseTimer <= 0) {
            e.phase = 'strike';
            e.phaseTimer = 0.24;
            e.strikeHitApplied = false;
            // Forward lunge velocity during strike
            const dirLen = distToPlayer || 1;
            const lungeSpd = e.archetype === 'moss_wolf' ? 14.5 : e.isBoss ? 10.5 : 8.5;
            e.vx = (dx / dirLen) * lungeSpd;
            e.vz = (dz / dirLen) * lungeSpd;
          }
        } else if (e.phase === 'strike') {
          e.phaseTimer -= dt;
          e.x += e.vx * dt;
          e.z += e.vz * dt;
          e.vx *= Math.exp(-6 * dt);
          e.vz *= Math.exp(-6 * dt);

          // Check player hit ONCE during active strike window -> Perfect Parry / Perfect Dodge check!
          const curDist = Math.hypot(playerPos.x - e.x, playerPos.z - e.z);
          if (!e.strikeHitApplied && !isPlayerDead && curDist <= e.attackRange + 0.85) {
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
              playSwordHitSound(true);
              playSpellCastSound('shield');
              vfxRef.current?.spawnShockwave(new THREE.Vector3(playerPos.x, playerPos.y + 1.1, playerPos.z), '#fde047', 6.5);
              onDefensePopup(`⚡ PERFECT PARRY! +${evalRes.nenGained} NEN`, '#fde047', evalRes.slowMoSec);
              onCombatStat('parry');
              e.stagger = 0;
              e.phase = 'staggered';
              e.phaseTimer = e.isBoss ? 3.2 : 2.6;
              e.vx = -e.vx * 0.7;
              e.vz = -e.vz * 0.7;
            } else if (evalRes.outcome === 'perfect_dodge') {
              playSpellCastSound('dash');
              vfxRef.current?.spawnShockwave(new THREE.Vector3(playerPos.x, playerPos.y + 0.9, playerPos.z), '#38bdf8', 5.2);
              onDefensePopup(`✦ PERFECT DODGE! +${evalRes.nenGained} NEN`, '#38bdf8', evalRes.slowMoSec);
              onCombatStat('dodge');
            } else if (evalRes.outcome === 'block') {
              playSwordHitSound(false);
              onPlayerDamaged(evalRes.damageTaken);
              onDefensePopup('🛡️ BLOCKED', '#93c5fd', 0);
            } else {
              playSwordHitSound(false);
              onPlayerDamaged(evalRes.damageTaken);
            }
          }

          if (e.phase === 'strike' && e.phaseTimer <= 0) {
            e.phase = 'recover';
            e.phaseTimer = e.isBoss ? 1.15 : 1.05;
          }
        } else if (e.phase === 'recover') {
          e.phaseTimer -= dt;
          if (e.phaseTimer <= 0) {
            e.phase = 'chase';
          }
        } else {
          // Patrol / Chase
          if (!isPlayerDead && distToPlayer < e.aggroRadius && distFromHome < 42) {
            e.phase = 'chase';
            e.yaw = Math.atan2(dx, dz);
            if (distToPlayer <= e.attackRange * 0.92) {
              e.phase = 'windup';
              e.phaseTimer = e.windupDuration;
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
        if (b && (Math.abs(b.knockbackX) > 0.01 || Math.abs(b.knockbackZ) > 0.01)) {
          e.x += b.knockbackX * dt;
          e.z += b.knockbackZ * dt;
          const damp = Math.exp(-8 * dt);
          b.knockbackX *= damp;
          b.knockbackZ *= damp;
        }

        e.y = getPhotorealGroundHeight(e.x, e.z);
        const posObj = { x: e.x, y: e.y, z: e.z };
        resolvePhotorealCollision(posObj, undefined, e.isBoss ? 2.2 : 0.85, 2.0);
        e.x = posObj.x;
        e.z = posObj.z;
        e.y = getPhotorealGroundHeight(e.x, e.z);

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

        // Update 3D transform & dramatic combat posture (rearing back during windup, wobbling when staggered!)
        if (grp) {
          const hoverY = e.isBoss
            ? Math.sin(t * 2.4) * 0.45
            : e.archetype === 'stone_sentinel'
            ? Math.sin(t * 2.8 + i) * 0.14
            : 0;
          grp.position.set(e.x, e.y + hoverY, e.z);
          const staggerWobble = e.phase === 'staggered' ? Math.sin(t * 24) * 0.22 : 0;
          const windupPitch = e.phase === 'windup' ? -0.22 : e.phase === 'strike' ? 0.25 : 0;
          grp.rotation.set(windupPitch, e.yaw + staggerWobble, staggerWobble * 0.5);
          const scPulse = 1 + e.hitFlash * 0.08;
          grp.scale.setScalar(scPulse);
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
            const rScale = e.attackRange;
            ring.scale.set(rScale, rScale, 1);
            ringFill.scale.set(rScale * prog, rScale * prog, 1);
          }
        }

        // Update overhead HP/Stagger/Mark DOM refs directly (zero React re-renders per frame!)
        const hpEl = hpBarFillRefs.current[i];
        if (hpEl) hpEl.style.width = `${Math.max(0, (e.hp / e.maxHp) * 100)}%`;
        const stagEl = stagBarFillRefs.current[i];
        if (stagEl) {
          stagEl.style.width = e.phase === 'staggered' ? '100%' : `${Math.min(100, (e.stagger / e.maxStagger) * 100)}%`;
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
            markEl.textContent = '⚠ PARRY [F] / DODGE [V]';
            markEl.style.color = '#ff6b6b';
          } else {
            markEl.textContent = '';
          }
        }

        if (e.isBoss && distToPlayer < 45) {
          activeBossSnap = {
            name: e.name,
            hp: e.hp,
            maxHp: e.maxHp,
            stagger: e.stagger,
            maxStagger: e.maxStagger,
            staggered: e.phase === 'staggered',
            elementalMark: e.elementalMark,
          };
        }
      }

      // Throttled HUD sync for Boss bar & Deck Synergy Ready glow (every 120ms)
      hudSyncAccumRef.current += dt;
      if (hudSyncAccumRef.current >= 0.12) {
        hudSyncAccumRef.current = 0;
        onBossHudChange(activeBossSnap);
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
                crystal1Scene={crystal1Gltf.scene}
                crystal2Scene={crystal2Gltf.scene}
              />

              {/* Clean overhead combat bar (non-bosses; boss gets dramatic top-of-screen bar!) */}
              {!enemy.isBoss && (
                <Html
                  position={[0, enemy.archetype === 'stone_sentinel' ? 4.3 : 2.3, 0]}
                  center
                  distanceFactor={18}
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  <div style={{ width: 96, textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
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
                          background: 'linear-gradient(90deg, #ef4444, #f97316)',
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

            {/* Telegraphed Attack Danger Ring (outer ring + filling countdown disc) */}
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
      </group>
    );
  }
);

useGLTF.preload('/models/enemies/Wolf.glb');
useGLTF.preload('/models/enemies/Spider.glb');
useGLTF.preload('/models/nature/Rock_Moss_3.glb');
useGLTF.preload('/models/landmarks/Crystal1.glb');
useGLTF.preload('/models/landmarks/Crystal2.glb');
