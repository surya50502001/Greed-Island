import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { getTerrainHeight } from '../world/terrain';
import { generateTownArchitecture } from '../world/townLayout';
import { InstancedGLB, PlacedGLB } from './InstancedGLB';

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
