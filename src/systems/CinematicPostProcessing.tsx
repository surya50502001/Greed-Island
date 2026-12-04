/**
 * CinematicPostProcessing.tsx
 * R3F post-processing pipeline using Three.js EffectComposer + NaNSanitizePass + UnrealBloomPass + OutputPass.
 * Disables HalfFloat MSAA on mobile GPUs and strips NaN/Inf HDR pixels before bloom blur so
 * Android/iOS WebGL2 drivers never corrupt screen tiles into black rectangles.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  sharedAtomicDistortCenterUniform,
  sharedAtomicShockUniform,
  sharedIgrisFurnaceUniform,
} from '../vfx/atomicEnvState';
import {
  sampleMangaImpactState,
  sharedMangaImpactUniform,
} from '../shaders/cleanSketchedNpr';

interface CinematicPostProcessingProps {
  bloomStrength?: number;
  bloomRadius?: number;
  bloomThreshold?: number;
  enabled?: boolean;
  reducedEffects?: boolean;
}

const NaNSanitizeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAtomicShock: { value: new THREE.Vector4(-1, 0, 0, 0) },
    uIgrisFurnace: { value: new THREE.Vector4(-1, 0, 0, 0) },
    uMangaImpact: { value: new THREE.Vector4(0, 0, 0, 0) },
    uDistortCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uDistortEnabled: { value: 1 },
    uTime: { value: 0 },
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
    uniform vec4 uAtomicShock;
    uniform vec4 uIgrisFurnace;
    uniform vec4 uMangaImpact;
    uniform vec2 uDistortCenter;
    uniform float uDistortEnabled;
    uniform float uTime;
    varying vec2 vUv;

    vec3 sanitizePixel(vec3 c) {
      vec3 finite = vec3(
        (c.r >= 0.0 && c.r < 65000.0) ? c.r : 0.0,
        (c.g >= 0.0 && c.g < 65000.0) ? c.g : 0.0,
        (c.b >= 0.0 && c.b < 65000.0) ? c.b : 0.0
      );
      return clamp(finite, 0.0, 12.0);
    }

    void main() {
      vec2 sampleUv = vUv;
      float chromaOffset = 0.0;
      vec2 radialDir = vec2(0.0);

      if (uDistortEnabled > 0.5) {
        vec2 delta = vUv - uDistortCenter;
        float dist = length(delta);
        radialDir = dist > 0.001 ? delta / dist : vec2(0.0);

        // Subtle late-charge atmospheric spatial pinch toward caster core
        if (uAtomicShock.z > 0.72) {
          float pinch = ((uAtomicShock.z - 0.72) / 0.28) * 0.0042 * smoothstep(0.65, 0.05, dist);
          sampleUv = clamp(vUv + radialDir * pinch, vec2(0.002), vec2(0.998));
        }

        // Expanding radial detonation shock-ripple & crisp chromatic dispersion along blast crest
        if (uAtomicShock.y > 0.01) {
          float waveR = clamp(0.92 - uAtomicShock.y * 0.88, 0.04, 0.92);
          float band = exp(-pow((dist - waveR) / 0.11, 2.0)) * uAtomicShock.y;
          float waveDisp = sin((dist - waveR) * 38.0) * 0.0075 * band;
          sampleUv = clamp(vUv - radialDir * waveDisp, vec2(0.002), vec2(0.998));
          chromaOffset = band * 0.0032;
        }

        // Subtle heat-haze convective shimmer & radial blast ripple during Igris Furnace inferno
        if (uIgrisFurnace.y > 0.01) {
          float heatShimmer = sin(vUv.y * 46.0 - uTime * 9.5 + vUv.x * 14.0) * 0.0011 * uIgrisFurnace.y;
          sampleUv = clamp(sampleUv + vec2(heatShimmer, heatShimmer * 0.45), vec2(0.002), vec2(0.998));
        }
        if (uIgrisFurnace.w > 0.01) {
          float wavePos = clamp(0.06 + (1.0 - uIgrisFurnace.w) * 0.72, 0.06, 0.85);
          float bandF = exp(-pow((dist - wavePos) / 0.12, 2.0)) * uIgrisFurnace.w;
          float rippleF = sin((dist - wavePos) * 34.0) * 0.0065 * bandF;
          sampleUv = clamp(sampleUv - radialDir * rippleF, vec2(0.002), vec2(0.998));
          chromaOffset = max(chromaOffset, bandF * 0.0026);
        }
      }

      vec4 centerPx = texture2D(tDiffuse, sampleUv);
      vec3 col = sanitizePixel(centerPx.rgb);
      if (chromaOffset > 0.0001) {
        float rCh = sanitizePixel(texture2D(tDiffuse, clamp(sampleUv + radialDir * chromaOffset, vec2(0.002), vec2(0.998))).rgb).r;
        float bCh = sanitizePixel(texture2D(tDiffuse, clamp(sampleUv - radialDir * chromaOffset, vec2(0.002), vec2(0.998))).rgb).b;
        col = vec3(rCh, col.g, bCh);
      }

      // Ultra-brief Anime Impact Frame + Whiteout Radial Burst on detonation peak
      if (uDistortEnabled > 0.5 && uAtomicShock.y > 0.85) {
        vec2 d = vUv - uDistortCenter;
        float ang = atan(d.y, d.x);
        float rad = length(d);
        float rays = pow(abs(sin(ang * 24.0 + sin(ang * 7.0) * 1.4)), 8.0);
        if (uAtomicShock.y > 0.935) {
          // 2-4 frame high-contrast B&W jagged slash impact frame (S1E5)
          float lum = dot(col, vec3(0.299, 0.587, 0.114));
          float bw = step(0.22, lum + rays * 0.42 * smoothstep(0.05, 0.45, rad));
          col = mix(vec3(0.02, 0.01, 0.05), vec3(1.15, 1.05, 1.35), bw);
        } else {
          // Brief whiteout speed-line burst transitioning cleanly back into scene (S1E20)
          float flashT = (uAtomicShock.y - 0.85) / 0.085;
          float speedLines = 0.5 + 0.5 * rays * smoothstep(0.08, 0.6, rad);
          col = mix(col, vec3(1.25, 1.18, 1.40), flashT * 0.72 * speedLines);
        }
      }

      // Controlled Cataclysm Color Grading & Exposure Balance (crimson/orange highlights, deep-purple shadows, no whiteout)
      float furnaceGrade = clamp(uIgrisFurnace.y, 0.0, 1.0);
      float furnaceCharge = clamp(uIgrisFurnace.z, 0.0, 1.0);
      float furnaceFlash = clamp(uIgrisFurnace.w, 0.0, 1.0);
      if (furnaceGrade > 0.005 || furnaceCharge > 0.04 || furnaceFlash > 0.005) {
        float lumF = dot(col, vec3(0.299, 0.587, 0.114));
        float gradeAmt = clamp(furnaceGrade * 0.78 + furnaceCharge * 0.22, 0.0, 1.0);

        vec3 shadowTint = col * vec3(0.86, 0.76, 0.98);
        vec3 midTint = col * vec3(1.08, 0.94, 0.88);
        vec3 highTint = col * vec3(1.22, 1.02, 0.82);
        vec3 graded = mix(shadowTint, midTint, smoothstep(0.06, 0.48, lumF));
        graded = mix(graded, highTint, smoothstep(0.45, 1.10, lumF));

        float gradedLum = dot(graded, vec3(0.299, 0.587, 0.114));
        graded = mix(vec3(gradedLum), graded, 1.22);
        // Highlight roll-off so central energy pillar structure stays crisp without whiteout
        graded = graded / (1.0 + max(0.0, gradedLum - 0.88) * 0.48 * furnaceGrade);
        col = mix(col, graded, gradeAmt);

        float vigDist = length(vUv - vec2(0.5));
        float vigMask = smoothstep(0.46, 0.98, vigDist);
        col = mix(col, col * vec3(0.76, 0.58, 0.72), vigMask * gradeAmt * 0.34);
      }

      // High-Contrast Black & White Manga Impact Frame (triggered by triggerMangaImpactFrame)
      if (uMangaImpact.x > 0.5) {
        vec2 md = vUv - vec2(0.5);
        float mAng = atan(md.y, md.x);
        float mRad = length(md);
        float speedRays = pow(abs(sin(mAng * 26.0 + cos(mAng * 9.0) * 1.3)), 7.0);
        float lumM = dot(col, vec3(0.299, 0.587, 0.114));
        float bw = step(0.30, lumM + speedRays * 0.44 * smoothstep(0.06, 0.58, mRad));
        col = mix(vec3(0.018, 0.016, 0.024), vec3(1.18, 1.16, 1.12), bw);
      }

      gl_FragColor = vec4(col, clamp(centerPx.a, 0.0, 1.0));
    }
  `,
};

export function CinematicPostProcessing({
  bloomStrength = 0.2,
  bloomRadius = 0.34,
  bloomThreshold = 1.32,
  enabled = true,
  reducedEffects = false,
}: CinematicPostProcessingProps) {
  const { gl, scene, camera, size } = useThree();
  const baseBloomRef = useRef({ strength: bloomStrength, threshold: bloomThreshold });
  baseBloomRef.current.strength = bloomStrength;
  baseBloomRef.current.threshold = bloomThreshold;

  const isMobileGpu =
    typeof window !== 'undefined' &&
    ((window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
      /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));

  const { composer, bloomPass, sanitizePass, renderTarget } = useMemo(() => {
    const target = new THREE.WebGLRenderTarget(size.width, size.height, {
      type: THREE.HalfFloatType,
      samples: isMobileGpu || reducedEffects ? 0 : 2,
      stencilBuffer: false,
    });
    const comp = new EffectComposer(gl, target);
    const renderPass = new RenderPass(scene, camera);
    const sp = new ShaderPass(NaNSanitizeShader);
    sp.uniforms.uAtomicShock = sharedAtomicShockUniform;
    sp.uniforms.uIgrisFurnace = sharedIgrisFurnaceUniform;
    sp.uniforms.uMangaImpact = sharedMangaImpactUniform;
    sp.uniforms.uDistortCenter = sharedAtomicDistortCenterUniform;
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      bloomStrength,
      bloomRadius,
      bloomThreshold
    );
    const outputPass = new OutputPass();

    comp.addPass(renderPass);
    comp.addPass(sp);
    comp.addPass(bloom);
    comp.addPass(outputPass);
    return { composer: comp, bloomPass: bloom, sanitizePass: sp, renderTarget: target };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, isMobileGpu, reducedEffects]);

  useEffect(() => {
    sanitizePass.uniforms.uDistortEnabled.value = reducedEffects ? 0 : 1;
  }, [sanitizePass, reducedEffects]);

  useEffect(() => {
    bloomPass.strength = bloomStrength;
    bloomPass.radius = bloomRadius;
    bloomPass.threshold = bloomThreshold;
  }, [bloomPass, bloomStrength, bloomRadius, bloomThreshold]);

  useEffect(() => {
    composer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, isMobileGpu || reducedEffects ? 1.15 : 1.5)
    );
    composer.setSize(size.width, size.height);
  }, [composer, size.width, size.height, isMobileGpu, reducedEffects]);

  useEffect(() => {
    return () => {
      bloomPass.dispose();
      sanitizePass.dispose();
      composer.dispose();
      renderTarget.dispose();
    };
  }, [bloomPass, sanitizePass, composer, renderTarget]);

  useFrame(({ clock }) => {
    if (!enabled) {
      gl.render(scene, camera);
      return;
    }
    sampleMangaImpactState();
    const igY = sharedIgrisFurnaceUniform.value.y;
    const igZ = sharedIgrisFurnaceUniform.value.z;
    const igW = sharedIgrisFurnaceUniform.value.w;
    const hasCinematicFx =
      igY > 0.01 ||
      sharedAtomicShockUniform.value.y > 0.01 ||
      sharedMangaImpactUniform.value.x > 0.01 ||
      baseBloomRef.current.strength > 0.22;
    if (reducedEffects && !hasCinematicFx) {
      gl.render(scene, camera);
      return;
    }
    sanitizePass.uniforms.uTime.value = clock.getElapsedTime();
    bloomPass.strength =
      baseBloomRef.current.strength + igY * 0.03 + igZ * 0.03 + igW * 0.04;
    bloomPass.threshold = Math.max(1.24, baseBloomRef.current.threshold - igY * 0.06 - igW * 0.04);
    composer.render();
  }, 1);

  return null;
}
