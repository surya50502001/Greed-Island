import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { stepEnemyAI } from '../domain/enemies/ai';
import { EnemyDomainState, EnemyTarget } from '../domain/enemies/types';
import {
  ArenaWaveStatus,
  BOSS_MONSTER_NAME,
  WAVE_CLEAR_DELAY_SEC,
  spawnArenaWaveEnemies,
} from '../domain/enemies/arenaWaves';
import { ProceduralBossMonster } from '../entities/ProceduralBossMonster';
import {
  ARENA_PLAYABLE_RADIUS,
  getArenaGroundHeight,
  resolveArenaCollision,
} from '../world/proceduralArena';
import {
  SAFE_CITY_CENTER,
  SAFE_CITY_DOME_RADIUS,
  distanceToSafeCityCenter,
  isInsideSafeCityDome,
} from '../world/safeCity';

interface ProceduralEnemiesProps {
  enemiesRef: React.MutableRefObject<EnemyDomainState[]>;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  isInvisible: boolean;
  isFlying?: boolean;
  isPlayerDead: boolean;
  keepClearRadius?: number;
  waveResetNonce?: number;
  getGroundHeightFn?: (x: number, z: number) => number;
  resolveCollisionFn?: (
    pos: { x: number; y: number; z: number },
    vel?: { x: number; z: number },
    actorRadius?: number,
    actorHeight?: number
  ) => boolean;
  maxRadius?: number;
  onPlayerHit?: (damage: number, enemyId: string) => void;
  onEnemyKilled?: (species: string) => void;
  onWaveStatusChange?: (status: ArenaWaveStatus) => void;
  onWaveCleared?: (completedWave: number, bonusScore: number) => void;
}

function ProceduralEnemyActor({ enemy }: { enemy: EnemyDomainState }) {
  const groupRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const limbARef = useRef<THREE.Mesh>(null);
  const limbBRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const hpBarGroupRef = useRef<THREE.Group>(null);
  const hpFillRef = useRef<THREE.Mesh>(null);
  const deathScaleRef = useRef(1);
  const wasFlashingRef = useRef(false);

  const isSlime = enemy.species === 'wolf';

  const { shellMat, coreMat, ringMat } = useMemo(() => {
    const sMat = new THREE.MeshStandardMaterial({
      color: isSlime ? '#1e113a' : '#26293b',
      emissive: '#000000',
      emissiveIntensity: 0,
      roughness: isSlime ? 0.28 : 0.62,
      metalness: isSlime ? 0.12 : 0.48,
      flatShading: true,
    });
    const cMat = new THREE.MeshStandardMaterial({
      color: isSlime ? '#38bdf8' : '#c084fc',
      emissive: isSlime ? '#22d3ee' : '#a855f7',
      emissiveIntensity: 1.65,
      roughness: 0.2,
    });
    const rMat = new THREE.MeshBasicMaterial({
      color: isSlime ? '#67e8f9' : '#c084fc',
      transparent: true,
      opacity: 0.78,
    });
    return { shellMat: sMat, coreMat: cMat, ringMat: rMat };
  }, [isSlime]);

  useEffect(() => {
    return () => {
      shellMat.dispose();
      coreMat.dispose();
      ringMat.dispose();
    };
  }, [shellMat, coreMat, ringMat]);

  useFrame(({ clock, camera }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const g = groupRef.current;
    if (!g) return;

    g.position.set(enemy.position.x, enemy.position.y, enemy.position.z);
    g.rotation.y = enemy.yaw;

    if (!enemy.alive) {
      deathScaleRef.current = Math.max(0, deathScaleRef.current - dt * 4.2);
      g.visible = deathScaleRef.current > 0.02;
      g.scale.setScalar(deathScaleRef.current);
      if (hpBarGroupRef.current) hpBarGroupRef.current.visible = false;
      return;
    }

    deathScaleRef.current = 1;
    g.visible = true;
    g.scale.setScalar(1);

    // Hit flash
    const flashing = enemy.hitFlash > 0;
    if (flashing !== wasFlashingRef.current) {
      wasFlashingRef.current = flashing;
      if (flashing) {
        shellMat.emissive.set('#ef4444');
        shellMat.emissiveIntensity = 1.45;
      } else {
        shellMat.emissive.set('#000000');
        shellMat.emissiveIntensity = 0;
      }
    }

    if (bodyRef.current) {
      if (isSlime) {
        const hopFreq = enemy.chasing ? 8.5 : 4.2;
        const hopPhase = Math.abs(Math.sin(t * hopFreq + enemy.home.x));
        const squash = 1 + (hopPhase - 0.5) * 0.28;
        const stretchXZ = 1 / Math.sqrt(Math.max(0.65, squash));
        bodyRef.current.position.y = 0.52 + hopPhase * 0.42;
        bodyRef.current.scale.set(stretchXZ, squash, stretchXZ);
      } else {
        const bob = Math.sin(t * 2.8 + enemy.home.z) * 0.14;
        bodyRef.current.position.y = 1.15 + bob;
        const lunge = enemy.attackCooldown > 1.05 ? Math.sin(((enemy.attackCooldown - 1.05) / 0.35) * Math.PI) : 0;
        if (limbARef.current && limbBRef.current) {
          limbARef.current.position.z = 0.25 + lunge * 0.65;
          limbBRef.current.position.z = 0.25 + lunge * 0.65;
          limbARef.current.rotation.y = t * 1.4;
          limbBRef.current.rotation.y = -t * 1.4;
        }
        if (ringRef.current) {
          ringRef.current.rotation.z = t * 2.2;
        }
      }
    }

    if (hpBarGroupRef.current && hpFillRef.current) {
      const showHp = enemy.hp < enemy.maxHp;
      hpBarGroupRef.current.visible = showHp;
      if (showHp) {
        hpBarGroupRef.current.lookAt(camera.position);
        const pct = Math.max(0.01, enemy.hp / enemy.maxHp);
        hpFillRef.current.scale.x = pct;
        hpFillRef.current.position.x = -(1 - pct) * 0.42;
      }
    }
  });

  return (
    <group ref={groupRef}>
      <group ref={bodyRef}>
        {isSlime ? (
          <>
            {/* Shadow Slime: glossy faceted obsidian-violet shell + bright inner core */}
            <mesh material={shellMat} castShadow receiveShadow>
              <icosahedronGeometry args={[0.58, 1]} />
            </mesh>
            <mesh material={coreMat} scale={0.48}>
              <octahedronGeometry args={[0.58, 0]} />
            </mesh>
            {/* Glowing cyan anime eyes */}
            <mesh position={[-0.18, 0.1, 0.5]} material={coreMat}>
              <boxGeometry args={[0.1, 0.1, 0.08]} />
            </mesh>
            <mesh position={[0.18, 0.1, 0.5]} material={coreMat}>
              <boxGeometry args={[0.1, 0.1, 0.08]} />
            </mesh>
          </>
        ) : (
          <>
            {/* Obsidian Sentinel: levitating faceted stone-prism golem + orbiting gauntlets */}
            <mesh material={shellMat} castShadow receiveShadow scale={[0.92, 1.25, 0.84]}>
              <octahedronGeometry args={[0.68, 0]} />
            </mesh>
            <mesh position={[0, 0.12, 0.44]} material={coreMat}>
              <boxGeometry args={[0.38, 0.11, 0.1]} />
            </mesh>
            <mesh
              ref={ringRef}
              position={[0, -0.1, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              material={ringMat}
            >
              <torusGeometry args={[0.82, 0.045, 6, 20]} />
            </mesh>
            <mesh ref={limbARef} position={[-0.86, -0.05, 0.25]} material={shellMat} castShadow>
              <octahedronGeometry args={[0.26, 0]} />
            </mesh>
            <mesh ref={limbBRef} position={[0.86, -0.05, 0.25]} material={shellMat} castShadow>
              <octahedronGeometry args={[0.26, 0]} />
            </mesh>
          </>
        )}
      </group>

      {/* Overhead HP Bar */}
      <group ref={hpBarGroupRef} position={[0, isSlime ? 1.45 : 2.25, 0]} visible={false}>
        <mesh>
          <planeGeometry args={[0.88, 0.11]} />
          <meshBasicMaterial color="#0f172a" transparent opacity={0.85} side={THREE.DoubleSide} />
        </mesh>
        <mesh ref={hpFillRef} position={[0, 0, 0.01]}>
          <planeGeometry args={[0.84, 0.07]} />
          <meshBasicMaterial color="#ef4444" side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}

export function ProceduralEnemies({
  enemiesRef,
  playerPosRef,
  isInvisible,
  isFlying = false,
  isPlayerDead,
  keepClearRadius = 1.75,
  waveResetNonce = 0,
  getGroundHeightFn = getArenaGroundHeight,
  resolveCollisionFn = resolveArenaCollision,
  maxRadius = ARENA_PLAYABLE_RADIUS,
  onPlayerHit,
  onEnemyKilled,
  onWaveStatusChange,
  onWaveCleared,
}: ProceduralEnemiesProps) {
  const initialBoss = enemiesRef.current.find((e) => e.species === 'colossus');
  const waveStateRef = useRef<ArenaWaveStatus>({
    wave: 1,
    totalInWave: enemiesRef.current.length,
    aliveCount: enemiesRef.current.filter((e) => e.alive).length,
    kills: 0,
    score: 0,
    clearingCountdown: 0,
    bossName: initialBoss ? BOSS_MONSTER_NAME : undefined,
    bossHp: initialBoss ? Math.ceil(initialBoss.hp) : undefined,
    bossMaxHp: initialBoss ? initialBoss.maxHp : undefined,
  });
  const alivePrevMapRef = useRef<Map<string, boolean>>(new Map());
  const lastResetNonceRef = useRef(waveResetNonce);
  const lastUiReportRef = useRef(0);
  const [, setWaveRenderKey] = useState(1);

  // Keep prevAlive map seeded on initial mount
  useEffect(() => {
    const m = new Map<string, boolean>();
    for (const e of enemiesRef.current) m.set(e.id, e.alive);
    alivePrevMapRef.current = m;
    onWaveStatusChange?.({ ...waveStateRef.current });
  }, [enemiesRef, onWaveStatusChange]);

  // Reset current wave cleanly on revive / restart nonce
  useEffect(() => {
    if (waveResetNonce === lastResetNonceRef.current) return;
    lastResetNonceRef.current = waveResetNonce;
    const waveNum = waveStateRef.current.wave;
    const spawned = spawnArenaWaveEnemies(waveNum, getGroundHeightFn);
    enemiesRef.current.splice(0, enemiesRef.current.length, ...spawned);
    const m = new Map<string, boolean>();
    for (const e of spawned) m.set(e.id, e.alive);
    alivePrevMapRef.current = m;
    waveStateRef.current.totalInWave = spawned.length;
    waveStateRef.current.aliveCount = spawned.length;
    waveStateRef.current.clearingCountdown = 0;
    setWaveRenderKey((k) => k + 1);
    onWaveStatusChange?.({ ...waveStateRef.current });
  }, [waveResetNonce, enemiesRef, onWaveStatusChange, getGroundHeightFn]);

  const targetRef = useRef<EnemyTarget[]>([
    {
      id: 'local-player',
      position: { x: 0, y: 0, z: 0 },
      isDead: false,
      isInvisible: false,
    },
  ]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const playerPos = playerPosRef.current;
    const t0 = targetRef.current[0];
    t0.position.x = playerPos.x;
    t0.position.y = playerPos.y;
    t0.position.z = playerPos.z;
    const playerInSafeDome = isInsideSafeCityDome(playerPos.x, playerPos.z, playerPos.y);
    t0.isDead = isPlayerDead;
    t0.isInvisible = isInvisible || playerInSafeDome;
    t0.isFlying = isFlying;

    const ws = waveStateRef.current;
    let aliveCount = 0;
    let dirty = false;

    for (const enemy of enemiesRef.current) {
      // Prevent individual enemy auto-respawn during wave combat
      if (!enemy.alive) {
        enemy.respawnTimer = 999999;
      }

      const hitEvent = stepEnemyAI(enemy, targetRef.current, dt, getGroundHeightFn);

      if (enemy.alive) {
        aliveCount++;
        const isBoss = enemy.species === 'colossus';
        const effectiveKeepClear = isBoss ? Math.max(keepClearRadius, 3.6) : keepClearRadius;
        // Keep clean personal standoff from player & cinematic camera
        const pdx = enemy.position.x - playerPos.x;
        const pdz = enemy.position.z - playerPos.z;
        const pDist = Math.hypot(pdx, pdz);
        if (pDist < effectiveKeepClear) {
          const nx = pDist > 1e-4 ? pdx / pDist : 1;
          const nz = pDist > 1e-4 ? pdz / pDist : 0;
          enemy.position.x = playerPos.x + nx * effectiveKeepClear;
          enemy.position.z = playerPos.z + nz * effectiveKeepClear;
        }
        resolveCollisionFn(
          enemy.position,
          undefined,
          isBoss ? 1.65 : 0.62,
          isBoss ? 6.0 : 1.25
        );
        const r = Math.hypot(enemy.position.x, enemy.position.z);
        const maxR = isBoss ? maxRadius - 4 : maxRadius - 2;
        if (r > maxR) {
          const ratio = maxR / r;
          enemy.position.x *= ratio;
          enemy.position.z *= ratio;
        }
        // Keep hostile monsters outside Antokiba Haven Anti-Magic Sanctuary Dome
        const cityDist = distanceToSafeCityCenter(enemy.position.x, enemy.position.z);
        const minSafeClearance = SAFE_CITY_DOME_RADIUS + (isBoss ? 5.0 : 2.5);
        if (cityDist < minSafeClearance) {
          const cdx = enemy.position.x - SAFE_CITY_CENTER.x;
          const cdz = enemy.position.z - SAFE_CITY_CENTER.z;
          const nx = cityDist > 1e-4 ? cdx / cityDist : -1;
          const nz = cityDist > 1e-4 ? cdz / cityDist : 0;
          enemy.position.x = SAFE_CITY_CENTER.x + nx * minSafeClearance;
          enemy.position.z = SAFE_CITY_CENTER.z + nz * minSafeClearance;
        }
        enemy.position.y = getGroundHeightFn(enemy.position.x, enemy.position.z);
      }

      const prevAlive = alivePrevMapRef.current.get(enemy.id);
      if (prevAlive === true && !enemy.alive) {
        ws.kills += 1;
        ws.score +=
          enemy.species === 'colossus'
            ? 1000
            : enemy.species === 'spider'
              ? 150
              : 100;
        dirty = true;
        onEnemyKilled?.(enemy.species);
      }
      alivePrevMapRef.current.set(enemy.id, enemy.alive);

      if (hitEvent) {
        onPlayerHit?.(hitEvent.damage, hitEvent.enemyId);
      }
    }

    // Gentle enemy-to-enemy crowd separation so slimes/sentinels never stack onto each other
    const list = enemiesRef.current;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.alive) continue;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const d = Math.hypot(dx, dz);
        const minSep = 1.45;
        if (d < minSep) {
          const push = (minSep - d) * 0.5;
          const nx = d > 1e-4 ? dx / d : 1;
          const nz = d > 1e-4 ? dz / d : 0;
          a.position.x -= nx * push;
          a.position.z -= nz * push;
          b.position.x += nx * push;
          b.position.z += nz * push;
        }
      }
    }

    const activeBoss = enemiesRef.current.find((e) => e.species === 'colossus');
    const nextBossHp = activeBoss ? Math.max(0, Math.ceil(activeBoss.hp)) : undefined;
    const nextBossMaxHp = activeBoss ? activeBoss.maxHp : undefined;
    const nextBossName = activeBoss ? BOSS_MONSTER_NAME : undefined;
    if (
      ws.bossHp !== nextBossHp ||
      ws.bossMaxHp !== nextBossMaxHp ||
      ws.bossName !== nextBossName
    ) {
      ws.bossName = nextBossName;
      ws.bossHp = nextBossHp;
      ws.bossMaxHp = nextBossMaxHp;
      dirty = true;
    }

    if (ws.aliveCount !== aliveCount) {
      ws.aliveCount = aliveCount;
      dirty = true;
    }

    // Wave clear -> countdown -> spawn Wave N + 1
    if (aliveCount === 0 && ws.totalInWave > 0) {
      if (ws.clearingCountdown <= 0) {
        const bonus = ws.wave * 250;
        ws.score += bonus;
        ws.clearingCountdown = WAVE_CLEAR_DELAY_SEC;
        onWaveCleared?.(ws.wave, bonus);
        dirty = true;
      } else {
        ws.clearingCountdown = Math.max(0, ws.clearingCountdown - dt);
        lastUiReportRef.current += dt;
        if (lastUiReportRef.current >= 0.15) {
          lastUiReportRef.current = 0;
          dirty = true;
        }
        if (ws.clearingCountdown === 0) {
          ws.wave += 1;
          const nextEnemies = spawnArenaWaveEnemies(ws.wave, getGroundHeightFn);
          enemiesRef.current.splice(0, enemiesRef.current.length, ...nextEnemies);
          alivePrevMapRef.current.clear();
          for (const ne of nextEnemies) alivePrevMapRef.current.set(ne.id, ne.alive);
          ws.totalInWave = nextEnemies.length;
          ws.aliveCount = nextEnemies.length;
          setWaveRenderKey((k) => k + 1);
          dirty = true;
        }
      }
    }

    if (dirty) {
      onWaveStatusChange?.({ ...ws });
    }
  });

  return (
    <group>
      {enemiesRef.current.map((enemy) =>
        enemy.species === 'colossus' ? (
          <ProceduralBossMonster key={enemy.id} enemy={enemy} />
        ) : (
          <ProceduralEnemyActor key={enemy.id} enemy={enemy} />
        )
      )}
    </group>
  );
}
