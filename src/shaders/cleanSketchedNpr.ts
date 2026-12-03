/**
 * cleanSketchedNpr.ts
 *
 * Reusable "Clean Sketched NPR" (manga-ink) rendering primitives for Three.js:
 *  1. `createSketchedCelMaterial(options)` — Hard 3-band cel shader with diagonal
 *     screen-space ink hatching inside shadow bands and optional scrolling UV
 *     noise cutout (`discard`, `transparent: false`) for stylized fire/energy ribbons.
 *  2. `attachInkOutline(mesh, thickness, color)` — Inverted-hull (`THREE.BackSide`)
 *     normal-extruded black ink outline child mesh with non-z-fighting `renderOrder`.
 *  3. `triggerMangaImpactFrame(durationMs)` — Triggers a crisp high-contrast B&W
 *     manga impact flash + camera punch consumed by post-processing & Player camera.
 */

import * as THREE from 'three';

export interface SketchedCelMaterialOptions {
  highlightColor?: THREE.ColorRepresentation;
  midtoneColor?: THREE.ColorRepresentation;
  shadowColor?: THREE.ColorRepresentation;
  inkHatchColor?: THREE.ColorRepresentation;
  lightDir?: THREE.Vector3;
  highlightThreshold?: number;
  shadowThreshold?: number;
  hatchScale?: number;
  hatchThickness?: number;
  useNoiseCutout?: boolean;
  taperRibbonV?: boolean;
  cutoutThreshold?: number;
  noiseScale?: [number, number];
  scrollSpeed?: [number, number];
  coreBias?: number;
  emissiveBoost?: number;
  side?: THREE.Side;
}

export interface MangaImpactState {
  /** Intensity 0..1 of the high-contrast B&W manga impact frame. */
  flash01: number;
  /** Remaining camera punch kick (consumed by Player camera). */
  cameraPunch: number;
}

const DEFAULT_LIGHT_DIR = new THREE.Vector3(0.55, 0.78, 0.42).normalize();

const mangaImpactInternal = {
  endTimeMs: 0,
  durationMs: 75,
  pendingCamPunch: 0,
  pendingHitStopSec: 0,
};

/**
 * Shared uniform consumed by `CinematicPostProcessing` to trigger a brief
 * high-contrast black/white manga impact frame on heavy hits (e.g. Igris arrow impact).
 */
export const sharedMangaImpactUniform = {
  value: new THREE.Vector4(0, 0, 0, 0), // x = active 0..1, y = progress 0..1
};

/** Trigger a brief high-contrast black/white manga impact frame, hit-stop, and camera punch. */
export function triggerMangaImpactFrame(durationMs = 75, hitStopSec = 0.065): void {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const safeDur = Math.max(30, durationMs);
  mangaImpactInternal.durationMs = safeDur;
  mangaImpactInternal.endTimeMs = now + safeDur;
  mangaImpactInternal.pendingCamPunch = Math.max(mangaImpactInternal.pendingCamPunch, 1.0);
  mangaImpactInternal.pendingHitStopSec = Math.max(mangaImpactInternal.pendingHitStopSec, hitStopSec);
  sharedMangaImpactUniform.value.set(1, 0, 0, 0);
}

/** Step & sample the active manga impact frame state once per frame. */
export function sampleMangaImpactState(): MangaImpactState {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const remaining = mangaImpactInternal.endTimeMs - now;
  if (remaining > 0) {
    const p = 1 - Math.min(1, remaining / mangaImpactInternal.durationMs);
    sharedMangaImpactUniform.value.set(1, p, 0, 0);
    return { flash01: 1, cameraPunch: mangaImpactInternal.pendingCamPunch };
  }
  if (sharedMangaImpactUniform.value.x !== 0) {
    sharedMangaImpactUniform.value.set(0, 0, 0, 0);
  }
  return { flash01: 0, cameraPunch: mangaImpactInternal.pendingCamPunch };
}

/** Consume queued camera punch impulse triggered by `triggerMangaImpactFrame`. */
export function consumeMangaCameraPunch(): number {
  const p = mangaImpactInternal.pendingCamPunch;
  mangaImpactInternal.pendingCamPunch = 0;
  return p;
}

/** Consume queued brief hit-stop dilation triggered by `triggerMangaImpactFrame`. */
export function consumeMangaHitStop(): number {
  const h = mangaImpactInternal.pendingHitStopSec;
  mangaImpactInternal.pendingHitStopSec = 0;
  return h;
}

/**
 * Custom opaque ShaderMaterial implementing 3-band cel shading, diagonal
 * screen-space ink hatching in shadow bands, and optional UV noise `discard`
 * cutouts for stylized anime fire/energy ribbons (`transparent: false`).
 */
export function createSketchedCelMaterial(
  options: SketchedCelMaterialOptions = {}
): THREE.ShaderMaterial {
  const {
    highlightColor = '#fff7ed',
    midtoneColor = '#dc2626',
    shadowColor = '#450a0a',
    inkHatchColor = '#09090b',
    lightDir = DEFAULT_LIGHT_DIR,
    highlightThreshold = 0.64,
    shadowThreshold = 0.28,
    hatchScale = 0.32,
    hatchThickness = 0.24,
    useNoiseCutout = false,
    taperRibbonV = false,
    cutoutThreshold = 0.42,
    noiseScale = [8, 3],
    scrollSpeed = [-1.8, -3.2],
    coreBias = 0.0,
    emissiveBoost = 1.0,
    side = THREE.DoubleSide,
  } = options;

  return new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    toneMapped: false,
    side,
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uOpacity: { value: 1 },
      uHighlightColor: { value: new THREE.Color(highlightColor) },
      uMidtoneColor: { value: new THREE.Color(midtoneColor) },
      uShadowColor: { value: new THREE.Color(shadowColor) },
      uInkHatchColor: { value: new THREE.Color(inkHatchColor) },
      uLightDir: { value: lightDir.clone().normalize() },
      uHighlightThresh: { value: highlightThreshold },
      uShadowThresh: { value: shadowThreshold },
      uHatchScale: { value: hatchScale },
      uHatchThick: { value: hatchThickness },
      uUseNoiseCutout: { value: useNoiseCutout ? 1 : 0 },
      uTaperRibbonV: { value: taperRibbonV ? 1 : 0 },
      uCutoutThreshold: { value: cutoutThreshold },
      uNoiseScale: { value: new THREE.Vector2(noiseScale[0], noiseScale[1]) },
      uScrollSpeed: { value: new THREE.Vector2(scrollSpeed[0], scrollSpeed[1]) },
      uCoreBias: { value: coreBias },
      uEmissiveBoost: { value: emissiveBoost },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uHighlightColor;
      uniform vec3 uMidtoneColor;
      uniform vec3 uShadowColor;
      uniform vec3 uInkHatchColor;
      uniform vec3 uLightDir;
      uniform float uHighlightThresh;
      uniform float uShadowThresh;
      uniform float uHatchScale;
      uniform float uHatchThick;
      uniform float uUseNoiseCutout;
      uniform float uTaperRibbonV;
      uniform float uCutoutThreshold;
      uniform vec2 uNoiseScale;
      uniform vec2 uScrollSpeed;
      uniform float uCoreBias;
      uniform float uEmissiveBoost;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewDir);

        float litRaw = dot(N, normalize(uLightDir)) * 0.5 + 0.5;
        float rim = 1.0 - max(0.0, abs(dot(N, V)));

        if (uUseNoiseCutout > 0.5) {
          vec2 nUv = vUv * uNoiseScale + uScrollSpeed * uTime;
          float n1 = vnoise(nUv);
          float n2 = vnoise(nUv * 2.15 + vec2(4.7, -uTime * 1.4));
          float field = n1 * 0.64 + n2 * 0.36;

          if (uTaperRibbonV > 0.5) {
            float ribbonBell = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
            float endTaper = smoothstep(0.0, 0.025, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
            field = field * 0.68 + ribbonBell * 0.38 - (1.0 - endTaper) * 0.45;
          }

          float cutoff = mix(0.98, uCutoutThreshold, clamp(uOpacity, 0.0, 1.0));
          if (field < cutoff) discard;

          // Bias shading toward core highlight inside thick flame center vs dark shadow edges
          litRaw = mix(litRaw, clamp(field + (1.0 - rim) * 0.25, 0.0, 1.0), 0.72);
        } else if (uOpacity <= 0.01) {
          discard;
        }

        float celVal = clamp(litRaw + uCoreBias - rim * 0.16, 0.0, 1.0);

        // Hard 3-band anime cel ramp
        vec3 col;
        if (celVal >= uHighlightThresh) {
          col = uHighlightColor;
        } else if (celVal >= uShadowThresh) {
          col = uMidtoneColor;
        } else {
          // Crisp diagonal screen-space ink hatching inside shadow band
          float diagA = fract((gl_FragCoord.x + gl_FragCoord.y) * uHatchScale);
          float hatch = step(diagA, uHatchThick);
          col = mix(uShadowColor, uInkHatchColor, hatch * 0.85);
        }

        gl_FragColor = vec4(col * uEmissiveBoost, 1.0);
      }
    `,
  });
}

/**
 * Attaches an inverted-hull (`THREE.BackSide`) black ink outline child mesh to `mesh`
 * using extrusions along vertex normals and non-z-fighting `renderOrder`.
 * Automatically syncs UV noise discard uniforms if `mesh.material` uses `uUseNoiseCutout`.
 */
export function attachInkOutline(
  mesh: THREE.Mesh,
  thickness = 0.035,
  color: THREE.ColorRepresentation = '#09090b'
): THREE.Mesh {
  const existing = mesh.getObjectByName('__inkOutline__');
  if (existing) {
    mesh.remove(existing);
    if ((existing as THREE.Mesh).material && 'dispose' in (existing as THREE.Mesh).material) {
      ((existing as THREE.Mesh).material as THREE.Material).dispose();
    }
  }

  const parentMat = mesh.material instanceof THREE.ShaderMaterial ? mesh.material : null;
  const syncNoise = parentMat?.uniforms?.uUseNoiseCutout?.value > 0.5;

  const outlineMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
    toneMapped: false,
    uniforms: {
      uThickness: { value: thickness },
      uInkColor: { value: new THREE.Color(color) },
      uUseNoiseCutout: syncNoise
        ? parentMat!.uniforms.uUseNoiseCutout
        : { value: 0 },
      uTaperRibbonV: syncNoise && parentMat?.uniforms?.uTaperRibbonV
        ? parentMat.uniforms.uTaperRibbonV
        : { value: 0 },
      uTime: parentMat?.uniforms?.uTime ?? { value: 0 },
      uOpacity: parentMat?.uniforms?.uOpacity ?? { value: 1 },
      uCutoutThreshold: parentMat?.uniforms?.uCutoutThreshold ?? { value: 0.42 },
      uNoiseScale: parentMat?.uniforms?.uNoiseScale ?? { value: new THREE.Vector2(8, 3) },
      uScrollSpeed: parentMat?.uniforms?.uScrollSpeed ?? { value: new THREE.Vector2(-1.8, -3.2) },
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        float nLenSq = dot(normal, normal);
        vec3 n = nLenSq > 1e-6 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
        vec3 extruded = position + n * uThickness;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      uniform float uUseNoiseCutout;
      uniform float uTaperRibbonV;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uCutoutThreshold;
      uniform vec2 uNoiseScale;
      uniform vec2 uScrollSpeed;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.5);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        if (uUseNoiseCutout > 0.5) {
          vec2 nUv = vUv * uNoiseScale + uScrollSpeed * uTime;
          float n1 = vnoise(nUv);
          float n2 = vnoise(nUv * 2.15 + vec2(4.7, -uTime * 1.4));
          float field = n1 * 0.64 + n2 * 0.36;
          if (uTaperRibbonV > 0.5) {
            float ribbonBell = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
            float endTaper = smoothstep(0.0, 0.025, vUv.x) * smoothstep(1.0, 0.72, vUv.x);
            field = field * 0.68 + ribbonBell * 0.38 - (1.0 - endTaper) * 0.45;
          }
          float cutoff = mix(0.98, uCutoutThreshold + 0.03, clamp(uOpacity, 0.0, 1.0));
          if (field < cutoff) discard;
        } else if (uOpacity <= 0.01) {
          discard;
        }
        gl_FragColor = vec4(uInkColor, 1.0);
      }
    `,
  });

  if (!mesh.renderOrder) mesh.renderOrder = 2;
  const outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
  outlineMesh.name = '__inkOutline__';
  outlineMesh.renderOrder = mesh.renderOrder - 1;
  outlineMesh.frustumCulled = mesh.frustumCulled;
  mesh.add(outlineMesh);
  return outlineMesh;
}

