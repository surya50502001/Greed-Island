import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { getTerrainHeight } from '../world/terrain';
import { InstancedGLB, InstanceTransform, PlacedGLB } from './InstancedGLB';

type TownBucketKey =
  | 'house1'
  | 'house2'
  | 'wall'
  | 'entrance'
  | 'market'
  | 'gazebo'
  | 'well'
  | 'bonfire'
  | 'bench'
  | 'fence'
  | 'path'
  | 'candelabrum'
  | 'column'
  | 'columnBroken'
  | 'columnBroken2'
  | 'crystal2'
  | 'rockMoss1'
  | 'rockMoss3'
  | 'bushBerries'
  | 'flowers';

function createEmptyBuckets(): Record<TownBucketKey, InstanceTransform[]> {
  return {
    house1: [],
    house2: [],
    wall: [],
    entrance: [],
    market: [],
    gazebo: [],
    well: [],
    bonfire: [],
    bench: [],
    fence: [],
    path: [],
    candelabrum: [],
    column: [],
    columnBroken: [],
    columnBroken2: [],
    crystal2: [],
    rockMoss1: [],
    rockMoss3: [],
    bushBerries: [],
    flowers: [],
  };
}

function addInstance(
  buckets: Record<TownBucketKey, InstanceTransform[]>,
  key: TownBucketKey,
  x: number,
  z: number,
  scale = 1,
  rotY = 0,
  yOffset = 0
): void {
  buckets[key].push({
    position: [x, getTerrainHeight(x, z) + yOffset, z],
    rotation: [0, rotY, 0],
    scale,
  });
}

function addWallRing(
  buckets: Record<TownBucketKey, InstanceTransform[]>,
  cx: number,
  cz: number,
  radius: number,
  segmentsPerArc = 5
): void {
  // Four fortified curtain wall arcs around N/S/E/W town gates
  const gateOpenHalf = 0.24;
  for (let q = 0; q < 4; q++) {
    const startA = q * (Math.PI / 2) + gateOpenHalf;
    const endA = (q + 1) * (Math.PI / 2) - gateOpenHalf;
    for (let i = 0; i < segmentsPerArc; i++) {
      const a = startA + ((i + 0.5) / segmentsPerArc) * (endA - startA);
      const wx = cx + Math.cos(a) * radius;
      const wz = cz + Math.sin(a) * radius;
      addInstance(buckets, 'wall', wx, wz, 1.0, -a + Math.PI / 2);
    }
    // Corner watchtower columns + candelabrum beacons
    const cornerA = (q + 0.5) * (Math.PI / 2);
    const tx = cx + Math.cos(cornerA) * (radius + 1.4);
    const tz = cz + Math.sin(cornerA) * (radius + 1.4);
    addInstance(buckets, 'column', tx, tz, 1.15, 0);
    addInstance(buckets, 'crystal2', tx, tz, 1.05, cornerA, 4.75);
  }
}

function generateTownArchitecture(): Record<TownBucketKey, InstanceTransform[]> {
  const b = createEmptyBuckets();

  // =========================================================================
  // 1. ANTOKIBA (HOMETOWN) — (0, 0): Full Walled Fantasy Town & Bazaar Square
  // =========================================================================
  // 4 grand arched stone town gates (N, S, E, W)
  addInstance(b, 'entrance', 0, -39, 1.05, 0);
  addInstance(b, 'entrance', 0, 39, 1.05, Math.PI);
  addInstance(b, 'entrance', 39, 0, 1.05, -Math.PI / 2);
  addInstance(b, 'entrance', -39, 0, 1.05, Math.PI / 2);
  addWallRing(b, 0, 0, 38.5, 5);

  // Cardinal paved cobblestone avenues radiating to all 4 gates
  for (const dist of [13, 21, 29]) {
    addInstance(b, 'path', 0, -dist, 1.0, 0, 0.05);
    addInstance(b, 'path', 0, dist, 1.0, 0, 0.05);
    addInstance(b, 'path', dist, 0, 1.0, Math.PI / 2, 0.05);
    addInstance(b, 'path', -dist, 0, 1.0, Math.PI / 2, 0.05);
  }

  // Central Plaza pillars, benches & stone well
  for (const [px, pz, rot] of [
    [7.6, 7.6, 0.78],
    [-7.6, 7.6, -0.78],
    [7.6, -7.6, 2.35],
    [-7.6, -7.6, -2.35],
  ] as const) {
    addInstance(b, 'column', px, pz, 1.0, rot, 0.42);
    addInstance(b, 'crystal2', px, pz, 1.0, rot, 4.65);
  }
  addInstance(b, 'bench', 6.8, 0, 1.0, -Math.PI / 2, 0.44);
  addInstance(b, 'bench', -6.8, 0, 1.0, Math.PI / 2, 0.44);
  addInstance(b, 'well', 9.2, -11.5, 1.0, 0.35);
  addInstance(b, 'bonfire', -9.8, 10.5, 1.0);
  addInstance(b, 'candelabrum', -3.6, -15, 1.0, 0);
  addInstance(b, 'candelabrum', 3.6, -15, 1.0, 0);
  addInstance(b, 'candelabrum', -3.6, 15, 1.0, 0);
  addInstance(b, 'candelabrum', 3.6, 15, 1.0, 0);

  // Market Bazaar Quarter + Gazebos
  for (const [mx, mz, mrot] of [
    [13.5, 5.5, -1.7],
    [15.5, 10.5, -2.0],
    [12.5, -5.5, -1.3],
    [-13.5, 5.5, 1.7],
    [-15.5, 10.5, 2.0],
    [-13.5, -5.5, 1.3],
  ] as const) {
    addInstance(b, 'market', mx, mz, 1.05, mrot);
  }
  addInstance(b, 'gazebo', 16.5, 16.5, 1.05, -2.3);
  addInstance(b, 'gazebo', -16.5, -16.5, 1.05, 0.8);

  // 16 Timber & Stone Town Houses in 4 Residential / Guild Quarters
  const antokibaHouses: Array<[number, number, number, number, 'house1' | 'house2']> = [
    [-18, -12, 0.65, 1.02, 'house1'],
    [-27, -14, 0.4, 1.15, 'house2'],
    [-14, -24, 1.2, 0.96, 'house1'],
    [-25, -25, 0.78, 1.12, 'house2'],
    [18, -13, -0.7, 1.08, 'house2'],
    [28, -14, -0.35, 0.98, 'house1'],
    [15, -25, -1.1, 1.14, 'house2'],
    [25, -26, -0.82, 1.0, 'house1'],
    [-18, 13, 2.15, 0.98, 'house1'],
    [-28, 14, 2.55, 1.12, 'house2'],
    [-14, 25, 1.85, 1.04, 'house1'],
    [-25, 26, 2.35, 1.08, 'house2'],
    [18, 22, -2.4, 1.15, 'house2'],
    [28, 14, -2.15, 0.96, 'house1'],
    [14, 27, -1.85, 1.05, 'house1'],
    [27, 25, -2.35, 1.12, 'house2'],
  ];
  for (const [hx, hz, hrot, hs, kind] of antokibaHouses) {
    addInstance(b, kind, hx, hz, hs, hrot);
  }

  // Garden fences, flowers & berry hedges around Antokiba
  for (const [fx, fz] of [
    [8.5, 4.5],
    [-8.5, -4.5],
    [11.5, -14],
    [-11.5, 14],
    [19, 8],
    [-19, -8],
  ] as const) {
    addInstance(b, 'flowers', fx, fz, 1.05);
    addInstance(b, 'bushBerries', fx + 2.2, fz - 1.2, 1.0);
  }
  addInstance(b, 'fence', 11.2, 3.8, 1.0, Math.PI / 2);
  addInstance(b, 'fence', -11.2, -3.8, 1.0, Math.PI / 2);

  // =========================================================================
  // 2. MASADORA (-320, 260) — Spell Card Bazaar & Plains City
  // =========================================================================
  const mx = -320;
  const mz = 260;
  addInstance(b, 'entrance', mx, mz - 36, 1.05, 0);
  addInstance(b, 'entrance', mx, mz + 36, 1.05, Math.PI);
  addInstance(b, 'entrance', mx + 36, mz, 1.05, -Math.PI / 2);
  addInstance(b, 'entrance', mx - 36, mz, 1.05, Math.PI / 2);
  addWallRing(b, mx, mz, 35.5, 4);
  addInstance(b, 'well', mx + 7, mz - 7, 1.0, 0.4, 0.35);
  addInstance(b, 'gazebo', mx, mz, 1.15, 0.2, 0.4);
  addInstance(b, 'gazebo', mx - 15, mz + 14, 1.0, 1.1);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addInstance(b, 'market', mx + Math.cos(a) * 11, mz + Math.sin(a) * 11, 1.05, -a + Math.PI / 2);
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.18;
    const rad = i % 2 === 0 ? 22 : 27;
    addInstance(
      b,
      i % 2 === 0 ? 'house2' : 'house1',
      mx + Math.cos(a) * rad,
      mz + Math.sin(a) * rad,
      0.98 + (i % 3) * 0.08,
      -a - Math.PI / 2
    );
  }

  // =========================================================================
  // 3. SOUFRABI PORT (520, 310) — Seaside Harbor & Lighthouse Town
  // =========================================================================
  const sx = 520;
  const sz = 310;
  addInstance(b, 'entrance', sx - 33, sz, 1.0, Math.PI / 2);
  addInstance(b, 'entrance', sx, sz - 33, 1.0, 0);
  addInstance(b, 'well', sx - 8, sz + 8, 1.0, 0.2, 0.35);
  addInstance(b, 'bonfire', sx + 6, sz - 8, 1.1, 0, 0.35);
  addInstance(b, 'gazebo', sx, sz, 1.12, 0.6, 0.38);
  // Harbor Crystal Lighthouse
  addInstance(b, 'column', sx + 14, sz + 12, 2.1, 0);
  addInstance(b, 'crystal2', sx + 14, sz + 12, 1.8, 0, 8.8);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 1.65 - 0.6;
    const rad = 18 + (i % 2) * 7;
    addInstance(
      b,
      i % 2 === 0 ? 'house1' : 'house2',
      sx + Math.cos(a) * rad,
      sz + Math.sin(a) * rad,
      1.0 + (i % 3) * 0.06,
      -a + Math.PI / 2
    );
  }
  for (let i = -2; i <= 2; i++) {
    addInstance(b, 'market', sx + i * 5.2, sz + 14, 1.0, Math.PI);
  }

  // =========================================================================
  // 4. LIMEIRO FORTRESS (-480, -340) — Northern Citadel & Colosseum
  // =========================================================================
  const lx = -480;
  const lz = -340;
  addInstance(b, 'entrance', lx, lz - 34, 1.15, 0);
  addInstance(b, 'entrance', lx, lz + 34, 1.15, Math.PI);
  addInstance(b, 'entrance', lx + 34, lz, 1.15, -Math.PI / 2);
  addInstance(b, 'entrance', lx - 34, lz, 1.15, Math.PI / 2);
  addWallRing(b, lx, lz, 33, 4);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    addInstance(
      b,
      i % 3 === 0 ? 'columnBroken' : 'column',
      lx + Math.cos(a) * 12,
      lz + Math.sin(a) * 12,
      1.25,
      a,
      0.35
    );
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    addInstance(b, 'house2', lx + Math.cos(a) * 23, lz + Math.sin(a) * 23, 1.05, -a);
  }

  // =========================================================================
  // 5. RUBICUTA RUINS (-220, -490) — Ancient Temple Valley
  // =========================================================================
  const rx = -220;
  const rz = -490;
  addInstance(b, 'entrance', rx, rz - 12, 1.2, 0, 0.35);
  addInstance(b, 'entrance', rx, rz + 13, 1.1, Math.PI, 0.35);
  addInstance(b, 'column', rx - 9, rz + 3, 1.25, 0, 0.3);
  addInstance(b, 'columnBroken', rx + 9, rz + 4, 1.15, 0.4, 0.3);
  addInstance(b, 'columnBroken2', rx - 8.5, rz - 4, 1.05, 0.9, 0.3);
  addInstance(b, 'columnBroken', rx + 9, rz - 3.5, 1.25, -0.5, 0.3);
  addInstance(b, 'wall', rx - 12.5, rz, 1.0, Math.PI / 2, 0.1);
  addInstance(b, 'wall', rx + 12.5, rz, 1.0, Math.PI / 2, 0.1);
  addInstance(b, 'candelabrum', rx - 3.2, rz, 1.1, 0, 0.35);
  addInstance(b, 'candelabrum', rx + 3.2, rz, 1.1, 0, 0.35);
  addInstance(b, 'rockMoss1', rx + 6, rz - 7, 1.15, 0.3, 0.2);
  addInstance(b, 'rockMoss3', rx - 6, rz + 7, 1.1, 1.1, 0.2);

  // =========================================================================
  // 6. AIAI FOREST SHRINE (35, 510) — Emerald Grove Sanctuary
  // =========================================================================
  const fx = 35;
  const fz = 510;
  addInstance(b, 'entrance', fx, fz - 7.5, 1.0, 0, 0.36);
  addInstance(b, 'candelabrum', fx - 4.2, fz - 3.0, 1.05, 0, 0.36);
  addInstance(b, 'candelabrum', fx + 4.2, fz - 3.0, 1.05, 0, 0.36);
  addInstance(b, 'rockMoss1', fx - 5.6, fz + 3.6, 1.1, 0.2, 0.25);
  addInstance(b, 'rockMoss3', fx + 5.6, fz + 3.4, 1.05, 1.4, 0.25);
  addInstance(b, 'bushBerries', fx - 7.0, fz - 1.5, 1.05);
  addInstance(b, 'bushBerries', fx + 7.0, fz - 1.5, 1.05);
  addInstance(b, 'flowers', fx - 2.8, fz + 5.0, 1.1, 0, 0.36);
  addInstance(b, 'flowers', fx + 2.8, fz + 5.0, 1.1, 0, 0.36);

  // =========================================================================
  // 7. EMERALD CLIFFS (-560, 120) — Western Coastal Outpost
  // =========================================================================
  const ex = -560;
  const ez = 120;
  addInstance(b, 'gazebo', ex, ez, 1.08, 0.4, 0.32);
  addInstance(b, 'column', ex - 6.0, ez - 4.5, 1.05, 0, 0.3);
  addInstance(b, 'column', ex + 6.0, ez - 4.5, 1.05, 0, 0.3);
  addInstance(b, 'bonfire', ex, ez + 5.2, 1.1, 0, 0.32);
  addInstance(b, 'bench', ex - 4.8, ez + 2.8, 1.0, 0.7, 0.32);
  addInstance(b, 'house1', ex - 16, ez + 8, 0.95, 1.1);
  addInstance(b, 'house2', ex + 15, ez - 10, 0.98, -0.7);
  addInstance(b, 'house1', ex - 12, ez - 15, 0.94, 0.4);

  // =========================================================================
  // 8. DORIAS VILLAGE (410, 40) — Eastern Crossroads Village
  // =========================================================================
  const dx = 410;
  const dz = 40;
  addInstance(b, 'gazebo', dx, dz, 1.05, 0.3, 0.32);
  addInstance(b, 'well', dx + 6.5, dz - 5.0, 1.0, 0.2, 0.3);
  addInstance(b, 'bonfire', dx - 6.0, dz + 5.5, 1.0, 0, 0.3);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.2;
    addInstance(
      b,
      i % 2 === 0 ? 'house1' : 'house2',
      dx + Math.cos(a) * 19,
      dz + Math.sin(a) * 19,
      0.98 + (i % 2) * 0.08,
      -a - Math.PI / 2
    );
  }
  addInstance(b, 'market', dx + 9, dz + 7, 1.0, -2.1);
  addInstance(b, 'market', dx - 9, dz - 7, 1.0, 0.9);
  addInstance(b, 'fence', dx + 13, dz, 1.0, Math.PI / 2);

  return b;
}

function TownPlazasAndAnimatedLandmarks() {
  const antokibaBeaconRef = useRef<THREE.Group>(null);
  const rubicutaRelicRef = useRef<THREE.Group>(null);
  const crystalOrbitRef = useRef<THREE.Group>(null);

  const yAntokiba = getTerrainHeight(0, 0);
  const yMasadora = getTerrainHeight(-320, 260);
  const ySoufrabi = getTerrainHeight(520, 310);
  const yLimeiro = getTerrainHeight(-480, -340);
  const yPeak = getTerrainHeight(490, -390);
  const yForest = getTerrainHeight(35, 510);
  const yRubicuta = getTerrainHeight(-220, -490);
  const yCliffs = getTerrainHeight(-560, 120);
  const yDorias = getTerrainHeight(410, 40);

  const [cobbleDiff, cobbleNor, rockDiff, rockNor] = useTexture([
    '/textures/cobble_diff.jpg',
    '/textures/cobble_nor.jpg',
    '/textures/rock_diff.jpg',
    '/textures/rock_nor.jpg',
  ]);

  useEffect(() => {
    [cobbleDiff, cobbleNor, rockDiff, rockNor].forEach((tex, idx) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(6, 6);
      tex.colorSpace = idx % 2 === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
    });
  }, [cobbleDiff, cobbleNor, rockDiff, rockNor]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (antokibaBeaconRef.current) {
      antokibaBeaconRef.current.rotation.y = t * 0.7;
      antokibaBeaconRef.current.position.y = 5.2 + Math.sin(t * 2) * 0.35;
    }
    if (rubicutaRelicRef.current) {
      rubicutaRelicRef.current.rotation.y = t * 1.1;
      rubicutaRelicRef.current.position.y = 3.1 + Math.sin(t * 2.4) * 0.25;
    }
    if (crystalOrbitRef.current) {
      crystalOrbitRef.current.rotation.y = t * 0.45;
      crystalOrbitRef.current.position.y = 14.5 + Math.sin(t * 1.5) * 0.6;
    }
  });

  return (
    <group>
      {/* Antokiba Central Stepped Cobblestone Dais + Floating Beacon */}
      <group position={[0, yAntokiba, 0]}>
        <mesh receiveShadow position={[0, 0.22, 0]}>
          <cylinderGeometry args={[10.8, 11.8, 0.48, 32]} />
          <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#d8d4cb" roughness={0.85} />
        </mesh>
        <mesh receiveShadow position={[0, 0.48, 0]}>
          <cylinderGeometry args={[6.6, 6.9, 0.16, 32]} />
          <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#ebe6dc" roughness={0.78} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.57, 0]}>
          <ringGeometry args={[4.6, 5.1, 40]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} toneMapped={false} />
        </mesh>
        <group ref={antokibaBeaconRef} position={[0, 5.2, 0]}>
          <PlacedGLB url="/models/landmarks/Crystal4.glb" targetHeight={1.8} />
        </group>
        <pointLight position={[-9.8, 2.2, 10.5]} color="#ff9233" intensity={9} distance={18} />
        <Sparkles count={32} scale={[18, 7, 18]} position={[0, 3.2, 0]} size={2.5} speed={0.3} color="#7dd3fc" opacity={0.65} />
      </group>

      {/* Masadora Plaza Dais */}
      <group position={[-320, yMasadora, 260]}>
        <mesh receiveShadow position={[0, 0.2, 0]}>
          <cylinderGeometry args={[11.5, 12.6, 0.4, 32]} />
          <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#dfd8c8" roughness={0.85} />
        </mesh>
        <Sparkles count={24} scale={[18, 6, 18]} position={[0, 3, 0]} size={2.3} speed={0.3} color="#fde047" opacity={0.6} />
      </group>

      {/* Soufrabi Harbor Plaza Dais + Lighthouse Glow */}
      <group position={[520, ySoufrabi, 310]}>
        <mesh receiveShadow position={[0, 0.19, 0]}>
          <cylinderGeometry args={[10.5, 11.4, 0.38, 28]} />
          <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#d6d2c7" roughness={0.85} />
        </mesh>
        <pointLight position={[14, 10, 12]} color="#fde047" intensity={16} distance={42} />
      </group>

      {/* Limeiro Citadel Courtyard */}
      <group position={[-480, yLimeiro, -340]}>
        <mesh receiveShadow position={[0, 0.19, 0]}>
          <cylinderGeometry args={[12.5, 13.5, 0.38, 24]} />
          <meshStandardMaterial map={rockDiff} normalMap={rockNor} color="#8e948b" roughness={0.9} />
        </mesh>
      </group>

      {/* Rubicuta Ruins Temple Floor & Animated Floating Relic */}
      <group position={[-220, yRubicuta, -490]}>
        <mesh receiveShadow position={[0, 0.17, 0]}>
          <cylinderGeometry args={[11.6, 12.5, 0.36, 16]} />
          <meshStandardMaterial map={rockDiff} normalMap={rockNor} color="#949c8c" roughness={0.92} />
        </mesh>
        <group ref={rubicutaRelicRef} position={[0, 3.1, 0]}>
          <PlacedGLB url="/models/landmarks/Crystal1.glb" targetHeight={2.0} />
        </group>
        <pointLight position={[0, 3.5, 0]} color="#ff9d3b" intensity={11} distance={24} />
        <Sparkles count={28} scale={[16, 6, 16]} position={[0, 3, 0]} size={2.3} speed={0.35} color="#fbbf24" opacity={0.7} />
      </group>

      {/* Crystal Peak Towering 16m Horizon Crystal Spire */}
      <group position={[490, yPeak - 0.5, -390]}>
        <PlacedGLB url="/models/landmarks/Crystal1.glb" position={[0, 0, 0]} rotation={[0.05, 0.2, -0.05]} targetHeight={16.5} />
        <PlacedGLB url="/models/landmarks/Crystal2.glb" position={[-5.4, -0.4, 3.2]} rotation={[0.2, 0.6, 0.25]} targetHeight={10.5} />
        <PlacedGLB url="/models/landmarks/Crystal4.glb" position={[5.2, -0.3, -2.8]} rotation={[-0.18, 0.1, -0.26]} targetHeight={11.5} />
        <PlacedGLB url="/models/landmarks/Crystal1.glb" position={[2.8, -0.5, 5.4]} rotation={[0.3, -0.4, 0.12]} targetHeight={8.2} />
        <PlacedGLB url="/models/landmarks/Crystal2.glb" position={[-3.2, -0.5, -5.0]} rotation={[-0.25, 0.4, 0.2]} targetHeight={8.6} />
        <PlacedGLB url="/models/nature/Rock_Snow_1.glb" position={[-7.5, -0.9, -3.5]} targetHeight={3.8} />
        <PlacedGLB url="/models/nature/Rock_Snow_1.glb" position={[7.0, -0.9, 4.0]} rotation={[0, 1.4, 0]} targetHeight={3.5} />
        <PlacedGLB url="/models/landmarks/Bonfire_Lit.glb" position={[0, 0.2, 7.6]} targetHeight={1.6} />
        <group ref={crystalOrbitRef} position={[0, 14.5, 0]}>
          {[0, 1, 2].map((i) => {
            const angle = (i / 3) * Math.PI * 2;
            return (
              <PlacedGLB
                key={i}
                url="/models/landmarks/Crystal2.glb"
                position={[Math.cos(angle) * 6.8, 0, Math.sin(angle) * 6.8]}
                rotation={[0.35, angle, 0.2]}
                targetHeight={2.2}
              />
            );
          })}
        </group>
        <pointLight position={[0, 9, 0]} color="#4de8ff" intensity={18} distance={40} />
        <Sparkles count={46} scale={[22, 16, 22]} position={[0, 9, 0]} size={3.1} speed={0.4} color="#67e8f9" opacity={0.78} />
      </group>

      {/* Aiai Forest Shrine Sacred Platform & Ancient Willow */}
      <group position={[35, yForest, 510]}>
        <mesh receiveShadow position={[0, 0.18, 0]}>
          <cylinderGeometry args={[8.8, 9.5, 0.36, 24]} />
          <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#6c7d6e" roughness={0.9} />
        </mesh>
        <PlacedGLB url="/models/nature/Willow_1.glb" position={[0, 0.35, 2.0]} targetHeight={11.0} />
        <pointLight position={[0, 4.0, 0]} color="#4ef58e" intensity={11} distance={26} />
        <Sparkles count={36} scale={[16, 7, 16]} position={[0, 3.6, 0]} size={2.5} speed={0.3} color="#6ee7b7" opacity={0.75} />
      </group>

      {/* Emerald Cliffs & Dorias Village Ground Pads */}
      <group position={[-560, yCliffs, 120]}>
        <mesh receiveShadow position={[0, 0.16, 0]}>
          <cylinderGeometry args={[8.0, 8.8, 0.32, 24]} />
          <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#cfc8ba" roughness={0.86} />
        </mesh>
      </group>
      <group position={[410, yDorias, 40]}>
        <mesh receiveShadow position={[0, 0.16, 0]}>
          <cylinderGeometry args={[8.4, 9.2, 0.32, 24]} />
          <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#d6cebe" roughness={0.86} />
        </mesh>
      </group>
    </group>
  );
}

export function Landmarks() {
  const buckets = useMemo(() => generateTownArchitecture(), []);

  return (
    <group>
      <TownPlazasAndAnimatedLandmarks />

      {/* GPU-Instanced Continent-Scale Town Architecture (60 FPS across 9 towns) */}
      <InstancedGLB url="/models/landmarks/House_1.glb" instances={buckets.house1} targetHeight={6.4} />
      <InstancedGLB url="/models/landmarks/House_2.glb" instances={buckets.house2} targetHeight={6.9} />
      <InstancedGLB url="/models/landmarks/ModularStoneWall.glb" instances={buckets.wall} targetHeight={4.0} />
      <InstancedGLB url="/models/landmarks/Entrance.glb" instances={buckets.entrance} targetHeight={6.4} />
      <InstancedGLB url="/models/landmarks/MarketStand_1.glb" instances={buckets.market} targetHeight={3.2} />
      <InstancedGLB url="/models/landmarks/Gazebo.glb" instances={buckets.gazebo} targetHeight={5.0} />
      <InstancedGLB url="/models/landmarks/Well.glb" instances={buckets.well} targetHeight={2.6} />
      <InstancedGLB url="/models/landmarks/Bonfire_Lit.glb" instances={buckets.bonfire} targetHeight={1.25} />
      <InstancedGLB url="/models/landmarks/Bench_1.glb" instances={buckets.bench} targetHeight={0.9} />
      <InstancedGLB url="/models/landmarks/Fence.glb" instances={buckets.fence} targetHeight={1.2} />
      <InstancedGLB url="/models/landmarks/Path_Straight.glb" instances={buckets.path} targetHeight={0.25} />
      <InstancedGLB url="/models/landmarks/Candelabrum_tall.glb" instances={buckets.candelabrum} targetHeight={2.2} />
      <InstancedGLB url="/models/landmarks/Column.glb" instances={buckets.column} targetHeight={4.3} />
      <InstancedGLB url="/models/landmarks/Column_Broken.glb" instances={buckets.columnBroken} targetHeight={3.6} />
      <InstancedGLB url="/models/landmarks/Column_Broken2.glb" instances={buckets.columnBroken2} targetHeight={2.9} />
      <InstancedGLB url="/models/landmarks/Crystal2.glb" instances={buckets.crystal2} targetHeight={0.95} />
      <InstancedGLB url="/models/nature/Rock_Moss_1.glb" instances={buckets.rockMoss1} targetHeight={1.55} />
      <InstancedGLB url="/models/nature/Rock_Moss_3.glb" instances={buckets.rockMoss3} targetHeight={1.45} />
      <InstancedGLB url="/models/nature/BushBerries_1.glb" instances={buckets.bushBerries} targetHeight={1.45} />
      <InstancedGLB url="/models/nature/Flowers.glb" instances={buckets.flowers} targetHeight={0.68} castShadow={false} />
    </group>
  );
}

[
  '/models/landmarks/Gazebo.glb',
  '/models/landmarks/House_1.glb',
  '/models/landmarks/House_2.glb',
  '/models/landmarks/Well.glb',
  '/models/landmarks/MarketStand_1.glb',
  '/models/landmarks/Path_Straight.glb',
  '/models/landmarks/Fence.glb',
  '/models/landmarks/Bench_1.glb',
  '/models/landmarks/Bonfire_Lit.glb',
  '/models/landmarks/Column.glb',
  '/models/landmarks/Column_Broken.glb',
  '/models/landmarks/Column_Broken2.glb',
  '/models/landmarks/Entrance.glb',
  '/models/landmarks/ModularStoneWall.glb',
  '/models/landmarks/Candelabrum_tall.glb',
  '/models/landmarks/Crystal1.glb',
  '/models/landmarks/Crystal2.glb',
  '/models/landmarks/Crystal4.glb',
  '/models/nature/Rock_Snow_1.glb',
].forEach((url) => useGLTF.preload(url));
