import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { getTerrainHeight } from '../world/terrain';
import { getCachedTownArchitecture } from '../world/townLayout';
import { InstancedGLB, PlacedGLB } from './InstancedGLB';

/**
 * Animated floating relics, atmospheric lighting, and Crystal Peak monoliths.
 * Strictly obeys the Zero-Primitive rule: zero raw geometric slabs or cylinders.
 */
function AnimatedWorldLandmarksAndLights() {
  const antokibaBeaconRef = useRef<THREE.Group>(null);
  const rubicutaRelicRef = useRef<THREE.Group>(null);
  const crystalOrbitRef = useRef<THREE.Group>(null);

  const yAntokiba = getTerrainHeight(0, 0);
  const ySoufrabi = getTerrainHeight(520, 310);
  const yPeak = getTerrainHeight(490, -390);
  const yForest = getTerrainHeight(35, 510);
  const yRubicuta = getTerrainHeight(-220, -490);
  const yColosseum = getTerrainHeight(175, -140);
  const yCrucible = getTerrainHeight(320, -280);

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
      {/* Antokiba Central Plaza Floating Arcane Beacon */}
      <group position={[0, yAntokiba, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
          <ringGeometry args={[4.6, 5.05, 48]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.78} toneMapped={false} />
        </mesh>
        <group ref={antokibaBeaconRef} position={[0, 5.2, 0]}>
          <PlacedGLB url="/models/landmarks/Crystal4.glb" targetHeight={1.8} />
        </group>
        <pointLight position={[-9.8, 2.2, 10.5]} color="#ff9233" intensity={9} distance={18} />
        <Sparkles count={32} scale={[18, 7, 18]} position={[0, 3.2, 0]} size={2.5} speed={0.3} color="#7dd3fc" opacity={0.65} />
      </group>

      {/* Masadora Bazaar Warm Ambient Sparkles */}
      <group position={[-320, getTerrainHeight(-320, 260), 260]}>
        <Sparkles count={24} scale={[20, 6, 20]} position={[0, 3, 0]} size={2.3} speed={0.3} color="#fde047" opacity={0.55} />
      </group>

      {/* Soufrabi Harbor Lighthouse Glow */}
      <group position={[520, ySoufrabi, 310]}>
        <pointLight position={[15, 11, 13]} color="#fde047" intensity={18} distance={48} />
      </group>

      {/* Rubicuta Ruins Temple Animated Relic */}
      <group position={[-220, yRubicuta, -490]}>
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

      {/* Aiai Forest Shrine Ancient Willow */}
      <group position={[35, yForest, 510]}>
        <PlacedGLB url="/models/nature/Willow_1.glb" position={[0, 0.1, 2.0]} targetHeight={11.0} />
        <pointLight position={[0, 4.0, 0]} color="#4ef58e" intensity={11} distance={26} />
        <Sparkles count={36} scale={[16, 7, 16]} position={[0, 3.6, 0]} size={2.5} speed={0.3} color="#6ee7b7" opacity={0.75} />
      </group>

      {/* Grand Duel Colosseum Combat Ring Runes & Torchlight */}
      <group position={[175, yColosseum, -140]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
          <ringGeometry args={[12.5, 13.1, 64]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.55} toneMapped={false} />
        </mesh>
        <pointLight position={[0, 6.0, 0]} color="#fbbf24" intensity={14} distance={36} />
      </group>

      {/* Crimson Crucible Volcanic Arena Runes & Embers */}
      <group position={[320, yCrucible, -280]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
          <ringGeometry args={[11.2, 11.8, 64]} />
          <meshBasicMaterial color="#ef4444" transparent opacity={0.6} toneMapped={false} />
        </mesh>
        <pointLight position={[0, 5.5, 0]} color="#f97316" intensity={16} distance={38} />
        <Sparkles count={34} scale={[24, 9, 24]} position={[0, 4, 0]} size={2.6} speed={0.45} color="#fb923c" opacity={0.72} />
      </group>
    </group>
  );
}

export function Landmarks() {
  const buckets = useMemo(() => getCachedTownArchitecture(), []);

  return (
    <group>
      <AnimatedWorldLandmarksAndLights />

      {/* GPU-Instanced Continent-Scale Town, Arena & Bridge Architecture (spatially chunked) */}
      <InstancedGLB url="/models/landmarks/House_1.glb" instances={buckets.house1} targetHeight={6.4} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/House_2.glb" instances={buckets.house2} targetHeight={6.9} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/House_3.glb" instances={buckets.house3} targetHeight={6.6} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/House_4.glb" instances={buckets.house4} targetHeight={3.6} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Inn.glb" instances={buckets.inn} targetHeight={7.8} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Bell_Tower.glb" instances={buckets.bellTower} targetHeight={11.5} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Blacksmith.glb" instances={buckets.blacksmith} targetHeight={6.2} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Mill.glb" instances={buckets.mill} targetHeight={10.2} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Sawmill.glb" instances={buckets.sawmill} targetHeight={6.6} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/WatchTowerWRoof.glb" instances={buckets.watchTower} targetHeight={11.0} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/LargeSquareTower.glb" instances={buckets.squareTower} targetHeight={13.0} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Dock_Wide.glb" instances={buckets.dock} targetHeight={1.6} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Dock_Long.glb" instances={buckets.dockLong} targetHeight={3.2} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Bridge.glb" instances={buckets.bridge} targetHeight={4.2} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/ModularStoneWall.glb" instances={buckets.wall} targetHeight={4.0} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Entrance.glb" instances={buckets.entrance} targetHeight={6.4} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/MarketStand_1.glb" instances={buckets.market} targetHeight={3.2} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/MarketStand_2.glb" instances={buckets.market2} targetHeight={3.2} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Gazebo.glb" instances={buckets.gazebo} targetHeight={5.0} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Well.glb" instances={buckets.well} targetHeight={2.6} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Bonfire_Lit.glb" instances={buckets.bonfire} targetHeight={1.25} chunkSize={240} castShadow={false} />
      <InstancedGLB url="/models/landmarks/Bench_1.glb" instances={buckets.bench} targetHeight={0.9} chunkSize={240} castShadow={false} />
      <InstancedGLB url="/models/landmarks/Fence.glb" instances={buckets.fence} targetHeight={1.2} chunkSize={240} castShadow={false} />
      <InstancedGLB url="/models/landmarks/Path_Straight.glb" instances={buckets.path} targetHeight={0.25} chunkSize={240} castShadow={false} />
      <InstancedGLB url="/models/landmarks/Candelabrum_tall.glb" instances={buckets.candelabrum} targetHeight={2.2} chunkSize={240} castShadow={false} />
      <InstancedGLB url="/models/landmarks/Column.glb" instances={buckets.column} targetHeight={4.3} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Column_Broken.glb" instances={buckets.columnBroken} targetHeight={3.6} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Column_Broken2.glb" instances={buckets.columnBroken2} targetHeight={2.9} chunkSize={240} />
      <InstancedGLB url="/models/landmarks/Crystal2.glb" instances={buckets.crystal2} targetHeight={0.95} chunkSize={240} castShadow={false} />
      <InstancedGLB url="/models/nature/Rock_Moss_1.glb" instances={buckets.rockMoss1} targetHeight={1.55} chunkSize={240} castShadow={false} stylizedNature />
      <InstancedGLB url="/models/nature/Rock_Moss_3.glb" instances={buckets.rockMoss3} targetHeight={1.45} chunkSize={240} castShadow={false} stylizedNature />
      <InstancedGLB url="/models/nature/BushBerries_1.glb" instances={buckets.bushBerries} targetHeight={1.45} chunkSize={240} castShadow={false} stylizedNature windSway={{ amplitude: 0.055, speed: 1.45 }} />
      <InstancedGLB url="/models/nature/Flowers.glb" instances={buckets.flowers} targetHeight={0.68} chunkSize={240} castShadow={false} stylizedNature windSway={{ amplitude: 0.12, speed: 2.0 }} />
    </group>
  );
}

[
  '/models/landmarks/Gazebo.glb',
  '/models/landmarks/House_1.glb',
  '/models/landmarks/House_2.glb',
  '/models/landmarks/House_3.glb',
  '/models/landmarks/House_4.glb',
  '/models/landmarks/Inn.glb',
  '/models/landmarks/Bell_Tower.glb',
  '/models/landmarks/Blacksmith.glb',
  '/models/landmarks/Mill.glb',
  '/models/landmarks/Sawmill.glb',
  '/models/landmarks/WatchTowerWRoof.glb',
  '/models/landmarks/LargeSquareTower.glb',
  '/models/landmarks/Dock_Wide.glb',
  '/models/landmarks/Dock_Long.glb',
  '/models/landmarks/Bridge.glb',
  '/models/landmarks/Well.glb',
  '/models/landmarks/MarketStand_1.glb',
  '/models/landmarks/MarketStand_2.glb',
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
