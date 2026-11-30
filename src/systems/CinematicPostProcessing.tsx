/**
 * CinematicPostProcessing.tsx
 * R3F post-processing pipeline using Three.js EffectComposer + NaNSanitizePass + UnrealBloomPass + OutputPass.
 * Disables HalfFloat MSAA on mobile GPUs and strips NaN/Inf HDR pixels before bloom blur so
 * Android/iOS WebGL2 drivers never corrupt screen tiles into black rectangles.
 */

import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

interface CinematicPostProcessingProps {
  bloomStrength?: number;
  bloomRadius?: number;
  bloomThreshold?: number;
  enabled?: boolean;
}

const NaNSanitizeShader = {
  uniforms: {
    tDiffuse: { value: null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 finite = vec3(
        (c.r >= 0.0 && c.r < 65000.0) ? c.r : 0.0,
        (c.g >= 0.0 && c.g < 65000.0) ? c.g : 0.0,
        (c.b >= 0.0 && c.b < 65000.0) ? c.b : 0.0
      );
      gl_FragColor = vec4(clamp(finite, 0.0, 12.0), clamp(c.a, 0.0, 1.0));
    }
  `,
};

export function CinematicPostProcessing({
  bloomStrength = 0.42,
  bloomRadius = 0.36,
  bloomThreshold = 1.08,
  enabled = true,
}: CinematicPostProcessingProps) {
  const { gl, scene, camera, size } = useThree();

  const isMobileGpu =
    typeof window !== 'undefined' &&
    ((window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
      /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));

  const { composer, bloomPass, renderTarget } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(size.width, size.height, {
      type: THREE.HalfFloatType,
      samples: isMobileGpu ? 0 : 4,
    });
    const comp = new EffectComposer(gl, target);
    const renderPass = new RenderPass(scene, camera);
    const sanitizePass = new ShaderPass(NaNSanitizeShader);
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      bloomStrength,
      bloomRadius,
      bloomThreshold
    );
    const outputPass = new OutputPass();

    comp.addPass(renderPass);
    comp.addPass(sanitizePass);
    comp.addPass(bloom);
    comp.addPass(outputPass);
    return { composer: comp, bloomPass: bloom, renderTarget: target };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, isMobileGpu]);

  useEffect(() => {
    bloomPass.strength = bloomStrength;
    bloomPass.radius = bloomRadius;
    bloomPass.threshold = bloomThreshold;
  }, [bloomPass, bloomStrength, bloomRadius, bloomThreshold]);

  useEffect(() => {
    composer.setSize(size.width, size.height);
    composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileGpu ? 1.5 : 2));
  }, [composer, size.width, size.height, isMobileGpu]);

  useEffect(() => {
    return () => {
      composer.dispose();
      renderTarget.dispose();
    };
  }, [composer, renderTarget]);

  useFrame(() => {
    if (!enabled) return;
    composer.render();
  }, 1);

  return null;
}
