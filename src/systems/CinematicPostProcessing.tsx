/**
 * CinematicPostProcessing.tsx
 * R3F post-processing pipeline using Three.js EffectComposer + UnrealBloomPass + OutputPass.
 * Keeps bloom restrained to emissive spell sigils, staff orbs, and sword slash arcs.
 */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

interface CinematicPostProcessingProps {
  bloomStrength?: number;
  bloomRadius?: number;
  bloomThreshold?: number;
  enabled?: boolean;
}

export function CinematicPostProcessing({
  bloomStrength = 0.42,
  bloomRadius = 0.36,
  bloomThreshold = 1.08,
  enabled = true,
}: CinematicPostProcessingProps) {
  const { gl, scene, camera, size } = useThree();

  const { composer, bloomPass } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(size.width, size.height, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    const comp = new EffectComposer(gl, target);
    const renderPass = new RenderPass(scene, camera);
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      bloomStrength,
      bloomRadius,
      bloomThreshold
    );
    const outputPass = new OutputPass();

    comp.addPass(renderPass);
    comp.addPass(bloom);
    comp.addPass(outputPass);
    return { composer: comp, bloomPass: bloom };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useEffect(() => {
    bloomPass.strength = bloomStrength;
    bloomPass.radius = bloomRadius;
    bloomPass.threshold = bloomThreshold;
  }, [bloomPass, bloomStrength, bloomRadius, bloomThreshold]);

  useEffect(() => {
    composer.setSize(size.width, size.height);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  }, [composer, size.width, size.height]);

  useEffect(() => {
    return () => {
      composer.dispose();
    };
  }, [composer]);

  useFrame(() => {
    if (!enabled) return;
    composer.render();
  }, 1);

  return null;
}
