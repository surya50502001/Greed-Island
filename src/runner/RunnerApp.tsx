import React, { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RunnerHUD } from '../components/runner/RunnerHUD';
import { RunnerGame } from './RunnerGame';

interface RunnerSceneProps {
  game: RunnerGame;
}

const RunnerScene: React.FC<RunnerSceneProps> = ({ game }) => {
  const { gl, scene } = useThree();

  useEffect(() => {
    void game.init(gl, scene);
  }, [game, gl, scene]);

  useFrame((state, delta) => {
    game.frame(delta, state.camera as THREE.PerspectiveCamera);
  });

  return <primitive object={game.root} />;
};

export const RunnerApp: React.FC = () => {
  const [helpVisible, setHelpVisible] = useState(true);
  const gameRef = useRef<RunnerGame | null>(null);
  if (!gameRef.current) {
    gameRef.current = new RunnerGame((v) => setHelpVisible(v));
  }
  const game = gameRef.current;

  useEffect(() => {
    return () => {
      game.dispose();
    };
  }, [game]);

  return (
    <div className="runner-root">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        gl={{ antialias: true }}
        camera={{ fov: 62, near: 0.1, far: 1600 }}
      >
        <RunnerScene game={game} />
      </Canvas>
      <RunnerHUD game={game} helpVisible={helpVisible} />
    </div>
  );
};

