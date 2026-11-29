import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Sparkles, useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { getTerrainHeight } from '../world/terrain';
import { PlacedGLB } from './InstancedGLB';

function StartingPlaza() {
  const beaconRef = useRef<THREE.Group>(null);
  const y = getTerrainHeight(0, 0);

  const [cobbleDiff, cobbleNor] = useTexture([
    '/textures/cobble_diff.jpg',
    '/textures/cobble_nor.jpg',
  ]);

  useEffect(() => {
    [cobbleDiff, cobbleNor].forEach((tex, idx) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(6, 6);
      tex.colorSpace = idx === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
    });
  }, [cobbleDiff, cobbleNor]);

  useFrame(({ clock }) => {
    if (beaconRef.current) {
      beaconRef.current.rotation.y = clock.getElapsedTime() * 0.7;
      beaconRef.current.position.y = 4.9 + Math.sin(clock.getElapsedTime() * 2) * 0.35;
    }
  });

  const yHouse1 = getTerrainHeight(-16, -11) - y;
  const yHouse2 = getTerrainHeight(16, -12) - y;
  const yHouse3 = getTerrainHeight(-17, 13) - y;
  const yGazebo = getTerrainHeight(16, 13) - y;
  const yMarket = getTerrainHeight(13, 4) - y;
  const yWell = getTerrainHeight(8, -11) - y;
  const yFire = getTerrainHeight(-9, 10) - y;

  return (
    <group position={[0, y, 0]}>
      {/* Central Cobblestone Dais (matches getGroundHeight heights +0.45 / +0.56) */}
      <mesh receiveShadow position={[0, 0.2, 0]}>
        <cylinderGeometry args={[9.5, 10.5, 0.5, 32]} />
        <meshStandardMaterial
          map={cobbleDiff}
          normalMap={cobbleNor}
          color="#d8d4cb"
          roughness={0.85}
        />
      </mesh>
      <mesh receiveShadow position={[0, 0.48, 0]}>
        <cylinderGeometry args={[6.2, 6.5, 0.16, 32]} />
        <meshStandardMaterial
          map={cobbleDiff}
          normalMap={cobbleNor}
          color="#ebe6dc"
          roughness={0.78}
        />
      </mesh>

      {/* Glowing Runic Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.57, 0]}>
        <ringGeometry args={[4.4, 4.9, 40]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.85} toneMapped={false} />
      </mesh>

      {/* 4 Ancient Stone Pillars + Authored Crystal Crowns */}
      {[
        [7.4, 7.4, 0.78],
        [-7.4, 7.4, -0.78],
        [7.4, -7.4, 2.35],
        [-7.4, -7.4, -2.35],
      ].map(([px, pz, rotY], idx) => (
        <group key={idx} position={[px, 0.42, pz]} rotation={[0, rotY, 0]}>
          <PlacedGLB url="/models/landmarks/Column.glb" targetHeight={4.2} />
          <PlacedGLB url="/models/landmarks/Crystal2.glb" position={[0, 4.25, 0]} targetHeight={0.95} />
        </group>
      ))}

      {/* Central Floating Authored Crystal Beacon */}
      <group ref={beaconRef} position={[0, 4.9, 0]}>
        <PlacedGLB url="/models/landmarks/Crystal4.glb" targetHeight={1.65} />
      </group>

      {/* Walled Town Hub Architecture */}
      <PlacedGLB url="/models/landmarks/House_1.glb" position={[-16, yHouse1, -11]} rotation={[0, 0.65, 0]} targetHeight={6.4} />
      <PlacedGLB url="/models/landmarks/House_2.glb" position={[16, yHouse2, -12]} rotation={[0, -0.7, 0]} targetHeight={6.8} />
      <PlacedGLB url="/models/landmarks/House_1.glb" position={[-17, yHouse3, 13]} rotation={[0, 2.1, 0]} targetHeight={6.0} />
      <PlacedGLB url="/models/landmarks/Gazebo.glb" position={[16, yGazebo, 13]} rotation={[0, -2.3, 0]} targetHeight={4.8} />
      <PlacedGLB url="/models/landmarks/MarketStand_1.glb" position={[13, yMarket, 4]} rotation={[0, -1.9, 0]} targetHeight={3.2} />
      <PlacedGLB url="/models/landmarks/Well.glb" position={[8, yWell, -11]} rotation={[0, 0.3, 0]} targetHeight={2.6} />
      <PlacedGLB url="/models/landmarks/Bonfire_Lit.glb" position={[-9, yFire, 10]} targetHeight={1.2} />
      <pointLight position={[-9, yFire + 1.4, 10]} color="#ff9233" intensity={8} distance={16} />

      {/* Outer Walled Town Gates & Walls */}
      <PlacedGLB url="/models/landmarks/Entrance.glb" position={[0, 0.05, -23]} targetHeight={6.2} />
      <PlacedGLB url="/models/landmarks/ModularStoneWall.glb" position={[-10.5, 0.05, -22.5]} rotation={[0, 0.25, 0]} targetHeight={3.8} />
      <PlacedGLB url="/models/landmarks/ModularStoneWall.glb" position={[10.5, 0.05, -22.5]} rotation={[0, -0.25, 0]} targetHeight={3.8} />
      <PlacedGLB url="/models/landmarks/ModularStoneWall.glb" position={[-23, 0.05, 0]} rotation={[0, Math.PI / 2, 0]} targetHeight={3.8} />
      <PlacedGLB url="/models/landmarks/ModularStoneWall.glb" position={[23, 0.05, 0]} rotation={[0, Math.PI / 2, 0]} targetHeight={3.8} />

      {/* Pathways, Benches, Fences & Plaza Vegetation */}
      <PlacedGLB url="/models/landmarks/Path_Straight.glb" position={[0, 0.05, 13]} targetHeight={0.25} />
      <PlacedGLB url="/models/landmarks/Path_Straight.glb" position={[0, 0.05, -13]} targetHeight={0.25} />
      <PlacedGLB url="/models/landmarks/Bench_1.glb" position={[6.5, 0.45, 0]} rotation={[0, -Math.PI / 2, 0]} targetHeight={0.9} />
      <PlacedGLB url="/models/landmarks/Bench_1.glb" position={[-6.5, 0.45, 0]} rotation={[0, Math.PI / 2, 0]} targetHeight={0.9} />
      <PlacedGLB url="/models/landmarks/Fence.glb" position={[11, 0.05, 3.5]} rotation={[0, Math.PI / 2, 0]} targetHeight={1.2} />
      <PlacedGLB url="/models/landmarks/Fence.glb" position={[-11, 0.05, -3.5]} rotation={[0, Math.PI / 2, 0]} targetHeight={1.2} />
      <PlacedGLB url="/models/nature/Flowers.glb" position={[8.5, 0.25, 4.5]} targetHeight={0.65} />
      <PlacedGLB url="/models/nature/Flowers.glb" position={[-8.5, 0.25, -4.5]} targetHeight={0.65} />
      <PlacedGLB url="/models/nature/BushBerries_1.glb" position={[10.5, 0.05, -5.5]} targetHeight={1.4} />
      <PlacedGLB url="/models/nature/BushBerries_1.glb" position={[-10.5, 0.05, 5.5]} targetHeight={1.4} />

      <Sparkles count={28} scale={[16, 6, 16]} position={[0, 3, 0]} size={2.4} speed={0.3} color="#7dd3fc" opacity={0.65} />
    </group>
  );
}

function AncientRuins() {
  const relicRef = useRef<THREE.Group>(null);
  const cx = -145;
  const cz = -115;
  const y = getTerrainHeight(cx, cz);

  const [rockDiff, rockNor] = useTexture([
    '/textures/rock_diff.jpg',
    '/textures/rock_nor.jpg',
  ]);

  useEffect(() => {
    [rockDiff, rockNor].forEach((tex, idx) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(5, 5);
      tex.colorSpace = idx === 0 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
    });
  }, [rockDiff, rockNor]);

  useFrame(({ clock }) => {
    if (relicRef.current) {
      relicRef.current.rotation.y = clock.getElapsedTime() * 1.1;
      relicRef.current.position.y = 2.9 + Math.sin(clock.getElapsedTime() * 2.4) * 0.25;
    }
  });

  return (
    <group position={[cx, y, cz]}>
      {/* Textured Ruin Floor (matches getGroundHeight +0.35) */}
      <mesh receiveShadow position={[0, 0.15, 0]}>
        <cylinderGeometry args={[11, 12, 0.4, 12]} />
        <meshStandardMaterial map={rockDiff} normalMap={rockNor} color="#949c8c" roughness={0.92} />
      </mesh>

      <PlacedGLB url="/models/landmarks/Entrance.glb" position={[0, 0.35, -8.5]} targetHeight={7.2} />
      <PlacedGLB url="/models/landmarks/Entrance.glb" position={[0, 0.35, 9.5]} targetHeight={6.4} />

      <PlacedGLB url="/models/landmarks/Column.glb" position={[-7.2, 0.3, 2.5]} targetHeight={5.2} />
      <PlacedGLB url="/models/landmarks/Column_Broken.glb" position={[6.8, 0.3, 3.2]} targetHeight={3.6} />
      <PlacedGLB url="/models/landmarks/Column_Broken2.glb" position={[-6.5, 0.3, -3.5]} rotation={[0, 0.8, 0]} targetHeight={2.8} />
      <PlacedGLB url="/models/landmarks/Column_Broken.glb" position={[7.2, 0.3, -3.0]} rotation={[0, -0.5, 0]} targetHeight={4.2} />

      <PlacedGLB url="/models/landmarks/ModularStoneWall.glb" position={[-9.5, 0.1, 0]} rotation={[0, Math.PI / 2, 0]} targetHeight={3.2} />
      <PlacedGLB url="/models/landmarks/ModularStoneWall.glb" position={[9.5, 0.1, 0]} rotation={[0, Math.PI / 2, 0]} targetHeight={3.2} />

      <PlacedGLB url="/models/landmarks/Candelabrum_tall.glb" position={[-2.6, 0.35, 0]} targetHeight={2.1} />
      <PlacedGLB url="/models/landmarks/Candelabrum_tall.glb" position={[2.6, 0.35, 0]} targetHeight={2.1} />
      <PlacedGLB url="/models/nature/Rock_Moss_1.glb" position={[5.2, 0.25, -5.8]} targetHeight={1.6} />
      <PlacedGLB url="/models/nature/Rock_Moss_3.glb" position={[-5.4, 0.25, 6.2]} targetHeight={1.4} />
      <PlacedGLB url="/models/nature/Plant_1.glb" position={[4.5, 0.35, 5.5]} targetHeight={1.1} />

      {/* Central Ruin Relic Crystal */}
      <group ref={relicRef} position={[0, 2.9, 0]}>
        <PlacedGLB url="/models/landmarks/Crystal1.glb" targetHeight={1.8} />
      </group>
      <pointLight position={[0, 3.2, 0]} color="#ff9d3b" intensity={10} distance={22} />
      <Sparkles count={28} scale={[16, 6, 16]} position={[0, 2.8, 0]} size={2.3} speed={0.35} color="#fbbf24" opacity={0.7} />
    </group>
  );
}

function CrystalPeak() {
  const floatRef = useRef<THREE.Group>(null);
  const cx = 155;
  const cz = -135;
  const y = getTerrainHeight(cx, cz);

  useFrame(({ clock }) => {
    if (floatRef.current) {
      floatRef.current.rotation.y = clock.getElapsedTime() * 0.45;
      floatRef.current.position.y = 8.4 + Math.sin(clock.getElapsedTime() * 1.5) * 0.5;
    }
  });

  return (
    <group position={[cx, y - 0.4, cz]}>
      <PlacedGLB url="/models/landmarks/Crystal1.glb" position={[0, 0, 0]} rotation={[0.05, 0.2, -0.05]} targetHeight={9.6} />
      <PlacedGLB url="/models/landmarks/Crystal2.glb" position={[-3.6, -0.4, 2.0]} rotation={[0.2, 0.6, 0.25]} targetHeight={6.2} />
      <PlacedGLB url="/models/landmarks/Crystal4.glb" position={[3.4, -0.3, -1.8]} rotation={[-0.18, 0.1, -0.26]} targetHeight={6.8} />
      <PlacedGLB url="/models/landmarks/Crystal1.glb" position={[1.8, -0.5, 3.8]} rotation={[0.3, -0.4, 0.12]} targetHeight={4.8} />
      <PlacedGLB url="/models/landmarks/Crystal2.glb" position={[-2.0, -0.5, -3.6]} rotation={[-0.25, 0.4, 0.2]} targetHeight={5.2} />

      <PlacedGLB url="/models/nature/Rock_Snow_1.glb" position={[-5.2, -0.8, -2.5]} targetHeight={2.6} />
      <PlacedGLB url="/models/nature/Rock_Snow_1.glb" position={[4.8, -0.9, 2.8]} rotation={[0, 1.4, 0]} targetHeight={2.4} />
      <PlacedGLB url="/models/landmarks/Bonfire_Lit.glb" position={[0, 0.2, 5.5]} targetHeight={1.5} />

      <group ref={floatRef} position={[0, 8.4, 0]}>
        {[0, 1, 2].map((i) => {
          const angle = (i / 3) * Math.PI * 2;
          return (
            <PlacedGLB
              key={i}
              url="/models/landmarks/Crystal2.glb"
              position={[Math.cos(angle) * 4.4, 0, Math.sin(angle) * 4.4]}
              rotation={[0.35, angle, 0.2]}
              targetHeight={1.4}
            />
          );
        })}
      </group>
      <pointLight position={[0, 5.5, 0]} color="#4de8ff" intensity={15} distance={32} />
      <Sparkles count={40} scale={[16, 11, 16]} position={[0, 5.5, 0]} size={2.9} speed={0.4} color="#67e8f9" opacity={0.75} />
    </group>
  );
}

function ForestShrine() {
  const cx = 10;
  const cz = 175;
  const y = getTerrainHeight(cx, cz);

  const [cobbleDiff, cobbleNor] = useTexture([
    '/textures/cobble_diff.jpg',
    '/textures/cobble_nor.jpg',
  ]);

  return (
    <group position={[cx, y, cz]}>
      {/* Textured Shrine Platform (matches getGroundHeight +0.36) */}
      <mesh receiveShadow position={[0, 0.18, 0]}>
        <cylinderGeometry args={[8.5, 9.2, 0.36, 24]} />
        <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#6c7d6e" roughness={0.9} />
      </mesh>

      <PlacedGLB url="/models/landmarks/Entrance.glb" position={[0, 0.36, -6.0]} targetHeight={5.8} />
      <PlacedGLB url="/models/nature/Willow_1.glb" position={[0, 0.35, 1.8]} targetHeight={9.5} />
      <PlacedGLB url="/models/landmarks/Candelabrum_tall.glb" position={[-3.8, 0.36, -2.5]} targetHeight={2.3} />
      <PlacedGLB url="/models/landmarks/Candelabrum_tall.glb" position={[3.8, 0.36, -2.5]} targetHeight={2.3} />
      <PlacedGLB url="/models/nature/Rock_Moss_1.glb" position={[-5.2, 0.3, 3.2]} targetHeight={1.5} />
      <PlacedGLB url="/models/nature/Rock_Moss_3.glb" position={[5.0, 0.3, 2.8]} targetHeight={1.4} />
      <PlacedGLB url="/models/nature/BushBerries_1.glb" position={[-6.4, 0.15, -1.5]} targetHeight={1.5} />
      <PlacedGLB url="/models/nature/BushBerries_1.glb" position={[6.4, 0.15, -1.5]} targetHeight={1.5} />
      <PlacedGLB url="/models/nature/Flowers.glb" position={[-2.5, 0.36, 4.5]} targetHeight={0.7} />
      <PlacedGLB url="/models/nature/Flowers.glb" position={[2.5, 0.36, 4.5]} targetHeight={0.7} />

      <pointLight position={[0, 3.8, 0]} color="#4ef58e" intensity={10} distance={24} />
      <Sparkles count={36} scale={[16, 7, 16]} position={[0, 3.5, 0]} size={2.5} speed={0.3} color="#6ee7b7" opacity={0.75} />
    </group>
  );
}

function CoastalOutpost({
  cx,
  cz,
  accent,
}: {
  cx: number;
  cz: number;
  accent: string;
}) {
  const y = getTerrainHeight(cx, cz);
  const [cobbleDiff, cobbleNor] = useTexture([
    '/textures/cobble_diff.jpg',
    '/textures/cobble_nor.jpg',
  ]);

  return (
    <group position={[cx, y, cz]}>
      {/* Ground overlook pad matching getGroundHeight (+0.32) */}
      <mesh receiveShadow position={[0, 0.16, 0]}>
        <cylinderGeometry args={[7.8, 8.6, 0.32, 24]} />
        <meshStandardMaterial map={cobbleDiff} normalMap={cobbleNor} color="#cfc8ba" roughness={0.86} />
      </mesh>
      <PlacedGLB url="/models/landmarks/Gazebo.glb" position={[0, 0.32, 0]} targetHeight={5.2} />
      <PlacedGLB url="/models/landmarks/Column.glb" position={[-5.2, 0.3, -4.0]} targetHeight={4.2} />
      <PlacedGLB url="/models/landmarks/Column.glb" position={[5.2, 0.3, -4.0]} targetHeight={4.2} />
      <PlacedGLB url="/models/landmarks/Bonfire_Lit.glb" position={[0, 0.32, 4.5]} targetHeight={1.25} />
      <PlacedGLB url="/models/landmarks/Bench_1.glb" position={[-4.2, 0.32, 2.6]} rotation={[0, 0.7, 0]} targetHeight={0.9} />
      <PlacedGLB url="/models/landmarks/Crystal4.glb" position={[0, 5.2, 0]} targetHeight={1.3} />
      <pointLight position={[0, 4.6, 0]} color={accent} intensity={9} distance={20} />
      <Sparkles count={22} scale={[12, 6, 12]} position={[0, 2.8, 0]} size={2.2} speed={0.35} color={accent} opacity={0.7} />
    </group>
  );
}

export function Landmarks() {
  return (
    <group>
      <StartingPlaza />
      <AncientRuins />
      <CrystalPeak />
      <ForestShrine />
      <CoastalOutpost cx={-165} cz={125} accent="#34d399" />
      <CoastalOutpost cx={175} cz={115} accent="#fbbf24" />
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
