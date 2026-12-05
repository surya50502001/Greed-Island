import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { sharedSunDirUniform, sharedWindUniform } from '../InstancedGLB';
import {
  WATERFALL_LIP_POS,
  WATERFALL_POOL_CENTER,
  WATERFALL_POOL_RADIUS,
  WATERFALL_SPRING_CENTER,
  WATERFALL_TOP_Y,
} from '../../world/islandEnvironment';
import { PHOTOREAL_WATER_LEVEL } from '../../world/photorealWorld';

interface WaterfallAndRiverProps {
  reducedEffects?: boolean;
}

/**
 * Builds a sculpted parabolic cascading waterfall ribbon BufferGeometry arcing naturally
 * from the rocky bluff lip down over a mid-cliff shelf into the emerald plunge pool.
 */
function createWaterfallCurtainGeometry(opts: {
  lipX: number;
  lipZ: number;
  topY: number;
  bottomY: number;
  reachX: number;
  widthTop: number;
  widthBottom: number;
  ledgeBulge: number;
  segsU?: number;
  segsV?: number;
}): THREE.BufferGeometry {
  const segsU = opts.segsU ?? 18;
  const segsV = opts.segsV ?? 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const dropH = opts.topY - opts.bottomY;

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV; // 0 = top lip, 1 = plunge pool impact
    // Natural projectile gravity curve with subtle stepped rock ledge bounce around v=0.45
    const arcX = Math.pow(v, 0.74) * opts.reachX + Math.sin(v * Math.PI * 2) * opts.ledgeBulge;
    const y = opts.topY - Math.pow(v, 1.18) * dropH;
    const halfW = THREE.MathUtils.lerp(opts.widthTop, opts.widthBottom, v) * 0.5;

    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const s = u * 2 - 1; // -1..1 across waterfall width
      // Organic curved water sheet bulge (slightly convex outward at center, hugging cliff at edges)
      const curveOut = (1 - s * s) * (0.95 + v * 0.85);
      const rippleRidge = Math.sin(u * Math.PI * 5 + v * 3) * 0.24 * Math.sin(v * Math.PI);
      const wx = opts.lipX - arcX - curveOut + rippleRidge;
      const wz = opts.lipZ + s * halfW;
      positions.push(wx, y, wz);
      uvs.push(u, v);
    }
  }

  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * (segsU + 1) + iu;
      const b = a + 1;
      const c = a + (segsU + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Soft radial cloud texture for rising waterfall mist and atmospheric spray. */
function createSoftMistTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(242, 250, 255, 0.88)');
  grad.addColorStop(0.38, 'rgba(218, 240, 248, 0.44)');
  grad.addColorStop(0.72, 'rgba(190, 224, 238, 0.12)');
  grad.addColorStop(1.0, 'rgba(180, 218, 235, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * WaterfallAndRiver.tsx
 *
 * Renders the Emerald Cascade Waterfall, Upper Highland Spring Pool, Crystal Turquoise Plunge Pool
 * with concentric impact ripples & churning whitewater foam cauldron, and volumetric rising mist spray.
 */
export function WaterfallAndRiver({ reducedEffects = false }: WaterfallAndRiverProps) {
  const {
    mainFallGeo,
    northTrickleGeo,
    southTrickleGeo,
    fallMaterial,
    plungePoolMaterial,
    springPoolMaterial,
    mistGeometry,
    mistMaterial,
    mistTexture,
  } = useMemo(() => {
    const mainFall = createWaterfallCurtainGeometry({
      lipX: WATERFALL_LIP_POS.x,
      lipZ: WATERFALL_LIP_POS.z,
      topY: WATERFALL_TOP_Y + 0.1,
      bottomY: PHOTOREAL_WATER_LEVEL - 0.4,
      reachX: 8.8,
      widthTop: 10.6,
      widthBottom: 13.8,
      ledgeBulge: 0.72,
    });

    const northTrickle = createWaterfallCurtainGeometry({
      lipX: WATERFALL_LIP_POS.x + 0.4,
      lipZ: WATERFALL_LIP_POS.z - 6.8,
      topY: WATERFALL_TOP_Y - 0.3,
      bottomY: PHOTOREAL_WATER_LEVEL - 0.3,
      reachX: 7.4,
      widthTop: 3.1,
      widthBottom: 4.5,
      ledgeBulge: 0.55,
      segsU: 10,
      segsV: 20,
    });

    const southTrickle = createWaterfallCurtainGeometry({
      lipX: WATERFALL_LIP_POS.x + 0.5,
      lipZ: WATERFALL_LIP_POS.z + 7.0,
      topY: WATERFALL_TOP_Y - 0.25,
      bottomY: PHOTOREAL_WATER_LEVEL - 0.3,
      reachX: 7.6,
      widthTop: 3.3,
      widthBottom: 4.8,
      ledgeBulge: 0.62,
      segsU: 10,
      segsV: 20,
    });

    // Animated cascading water shader: turquoise depth, fast multi-octave foam streaks & Fresnel sheen
    const fallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: sharedWindUniform,
        uSunDir: sharedSunDirUniform,
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vWPos;
        varying vec3 vWNorm;
        void main() {
          vUv = uv;
          vec3 p = position;
          // Subtle living water pulsation along cascade sheet
          float pulse = sin(uv.y * 16.0 - uTime * 7.5 + uv.x * 9.0) * 0.14 * sin(uv.y * 3.14159);
          p.x -= pulse;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWPos = wp.xyz;
          vWNorm = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWPos;
        varying vec3 vWNorm;

        float wfHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float wfNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wfHash(i), wfHash(i + vec2(1.0, 0.0)), u.x),
            mix(wfHash(i + vec2(0.0, 1.0)), wfHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float wfFbm(vec2 p) {
          float s = 0.0;
          float a = 0.52;
          for (int i = 0; i < 3; i++) {
            s += a * wfNoise(p);
            p = p * 2.1 + vec2(4.7, 9.2);
            a *= 0.5;
          }
          return s;
        }

        void main() {
          // Fast downward streaks accelerating with gravity
          float flowA = wfFbm(vec2(vUv.x * 9.5, vUv.y * 4.5 - uTime * 2.35));
          float flowB = wfFbm(vec2(vUv.x * 19.0 + 3.1, vUv.y * 8.0 - uTime * 3.85));
          float streak = smoothstep(0.32, 0.78, flowA * 0.58 + flowB * 0.42);

          // Foamy lip crest at top, turbulent mid-ledge aeration, boiling splash mist at base
          float topLipFoam = 1.0 - smoothstep(0.0, 0.16, vUv.y);
          float midLedgeFoam = exp(-pow((vUv.y - 0.48) / 0.10, 2.0)) * 0.55;
          float baseSplashFoam = smoothstep(0.76, 1.0, vUv.y);
          float foamAmt = clamp(streak * 0.72 + topLipFoam * 0.75 + midLedgeFoam + baseSplashFoam * 0.88, 0.0, 1.0);

          vec3 deepAqua = vec3(0.14, 0.56, 0.62);
          vec3 brightAqua = vec3(0.42, 0.82, 0.84);
          vec3 whiteFoam = vec3(0.95, 0.99, 1.0);

          vec3 waterCol = mix(deepAqua, brightAqua, flowA);
          waterCol = mix(waterCol, whiteFoam, smoothstep(0.35, 0.88, foamAmt));

          // Fresnel sky sheen & warm sunlit shimmer across falling spray
          vec3 viewDir = normalize(cameraPosition - vWPos);
          vec3 n = normalize(vWNorm);
          float fresnel = pow(1.0 - abs(dot(viewDir, n)), 2.5);
          float sunCatch = max(dot(n, normalize(uSunDir)), 0.0) * 0.35 + 0.65;
          waterCol = waterCol * sunCatch + vec3(0.75, 0.92, 0.98) * fresnel * 0.28;

          // Soft organic side edge feathering so waterfall ribbons blend seamlessly into rock walls
          float sideFeather = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
          float topFeather = smoothstep(0.0, 0.05, vUv.y);
          float alpha = sideFeather * topFeather * clamp(0.56 + foamAmt * 0.42, 0.0, 0.95);
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    });

    // Crystal turquoise plunge pool water disc seamlessly merging with valley river
    const poolMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: sharedWindUniform,
        uSunDir: sharedSunDirUniform,
        uImpactPos: {
          value: new THREE.Vector2(WATERFALL_LIP_POS.x - 9.2, WATERFALL_LIP_POS.z),
        },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec2 uImpactPos;
        varying vec2 vUv;
        varying vec3 vWPos;

        float pHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float pNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x),
            mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec2 centered = vUv * 2.0 - 1.0;
          float rad = length(centered);
          if (rad > 1.0) discard;

          float impactDist = length(vWPos.xz - uImpactPos);
          // Expanding concentric shock ripples radiating outward from the waterfall plunge cauldron
          float waveRings = sin(impactDist * 2.3 - uTime * 4.8) * 0.5 + 0.5;
          float ringFade = exp(-impactDist * 0.095);
          float churnNoise = pNoise(vWPos.xz * 0.85 - vec2(uTime * 1.4, uTime * 0.7));
          float fineNoise = pNoise(vWPos.xz * 2.1 + vec2(uTime * 1.1, -uTime * 1.6));

          vec3 n = normalize(vec3(
            (churnNoise - 0.5) * 0.34 + (waveRings - 0.5) * ringFade * 0.32,
            1.0,
            (fineNoise - 0.5) * 0.34
          ));
          vec3 viewDir = normalize(cameraPosition - vWPos);
          vec3 sunDir = normalize(uSunDir);

          float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.1);
          vec3 deepEmerald = vec3(0.05, 0.34, 0.38);
          vec3 shallowTurquoise = vec3(0.18, 0.64, 0.58);
          vec3 skyRefl = vec3(0.66, 0.86, 0.96);

          vec3 col = mix(deepEmerald, shallowTurquoise, smoothstep(0.25, 0.92, rad));
          col = mix(col, skyRefl, clamp(0.18 + fresnel * 0.68, 0.0, 0.88));

          // Boiling whitewater plunge cauldron & concentric foam rings
          float cauldronFoam = exp(-pow(impactDist / 6.2, 2.0)) * (0.68 + churnNoise * 0.45);
          float rippleFoam = smoothstep(0.62, 0.94, waveRings * 0.65 + fineNoise * 0.5) * ringFade * 0.75;
          float shoreFoam = smoothstep(0.76, 0.96, rad) * smoothstep(0.42, 0.82, churnNoise) * 0.55;
          float totalFoam = clamp(cauldronFoam + rippleFoam + shoreFoam, 0.0, 1.0);
          col = mix(col, vec3(0.95, 0.99, 1.0), totalFoam * 0.92);

          // Crisp golden sun specular glint
          vec3 halfV = normalize(sunDir + viewDir);
          float spec = pow(max(dot(n, halfV), 0.0), 110.0);
          col += vec3(1.0, 0.96, 0.85) * spec * (1.0 - totalFoam * 0.7) * 1.35;

          float edgeAlpha = 1.0 - smoothstep(0.76, 1.0, rad);
          float alpha = edgeAlpha * clamp(0.84 + totalFoam * 0.16, 0.0, 0.96);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    // Highland upper spring pool feeding the waterfall lip
    const springMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: sharedWindUniform,
        uSunDir: sharedSunDirUniform,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec2 vUv;
        varying vec3 vWPos;

        float sHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float sNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(sHash(i), sHash(i + vec2(1.0, 0.0)), u.x),
            mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;

          // Gentle flow accelerating westward (-X) toward the waterfall cliff lip
          float n1 = sNoise(vWPos.xz * 0.55 + vec2(uTime * 1.25, 0.0));
          float n2 = sNoise(vWPos.xz * 1.3 + vec2(uTime * 1.9, uTime * 0.3));
          vec3 col = mix(vec3(0.14, 0.56, 0.58), vec3(0.36, 0.78, 0.76), n1 * 0.65 + n2 * 0.35);

          vec3 viewDir = normalize(cameraPosition - vWPos);
          vec3 n = normalize(vec3((n1 - 0.5) * 0.22, 1.0, (n2 - 0.5) * 0.22));
          float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
          col = mix(col, vec3(0.72, 0.90, 0.98), fresnel * 0.55);

          float lipFoam = smoothstep(-0.35, -0.95, p.x) * (0.45 + n2 * 0.55);
          col = mix(col, vec3(0.95, 0.99, 1.0), lipFoam * 0.75);

          float alpha = (1.0 - smoothstep(0.68, 1.0, r)) * 0.88;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    // GPU-animated atmospheric mist & waterfall spray cloud rising continuously from the plunge cauldron
    const mistCount = reducedEffects ? 55 : 130;
    const mistPositions = new Float32Array(mistCount * 3);
    const mistSeeds = new Float32Array(mistCount * 3); // x: phase, y: size, z: rise speed
    for (let i = 0; i < mistCount; i++) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const rad = Math.sqrt((i + 0.5) / mistCount) * 14.5;
      mistPositions[i * 3] = WATERFALL_LIP_POS.x - 8.8 + Math.cos(a) * rad * 0.85;
      mistPositions[i * 3 + 1] = PHOTOREAL_WATER_LEVEL + 0.6 + (i % 7) * 0.45;
      mistPositions[i * 3 + 2] = WATERFALL_LIP_POS.z + Math.sin(a) * rad * 1.15;

      mistSeeds[i * 3] = (i * 0.37) % 1;
      mistSeeds[i * 3 + 1] = 8.5 + (i % 5) * 3.4;
      mistSeeds[i * 3 + 2] = 0.14 + (i % 4) * 0.04;
    }

    const mistGeo = new THREE.BufferGeometry();
    mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPositions, 3));
    mistGeo.setAttribute('aSeed', new THREE.BufferAttribute(mistSeeds, 3));

    const mistTex = createSoftMistTexture();
    const mistMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: sharedWindUniform,
        uMap: { value: mistTex },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        attribute vec3 aSeed;
        varying float vAlpha;
        void main() {
          float life = fract(aSeed.x + uTime * aSeed.z);
          vec3 p = position;
          // Drift gently outward & upward as sunlit mist plume
          p.y += life * 11.5;
          p.x -= life * 5.2 + sin(uTime * 0.7 + aSeed.x * 6.28) * 1.6;
          p.z += cos(uTime * 0.55 + aSeed.x * 12.56) * 2.2 * life;

          vAlpha = sin(life * 3.14159) * (1.0 - life * 0.35);
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          float size = aSeed.y * (0.75 + life * 0.85);
          gl_PointSize = clamp(size * (310.0 / max(-mvPos.z, 1.0)), 8.0, 220.0);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying float vAlpha;
        void main() {
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * vAlpha * 0.34;
          if (a < 0.004) discard;
          gl_FragColor = vec4(tex.rgb * vec3(0.92, 0.98, 1.0), a);
        }
      `,
    });

    return {
      mainFallGeo: mainFall,
      northTrickleGeo: northTrickle,
      southTrickleGeo: southTrickle,
      fallMaterial: fallMat,
      plungePoolMaterial: poolMat,
      springPoolMaterial: springMat,
      mistGeometry: mistGeo,
      mistMaterial: mistMat,
      mistTexture: mistTex,
    };
  }, [reducedEffects]);

  useEffect(() => {
    return () => {
      mainFallGeo.dispose();
      northTrickleGeo.dispose();
      southTrickleGeo.dispose();
      fallMaterial.dispose();
      plungePoolMaterial.dispose();
      springPoolMaterial.dispose();
      mistGeometry.dispose();
      mistMaterial.dispose();
      mistTexture.dispose();
    };
  }, [
    mainFallGeo,
    northTrickleGeo,
    southTrickleGeo,
    fallMaterial,
    plungePoolMaterial,
    springPoolMaterial,
    mistGeometry,
    mistMaterial,
    mistTexture,
  ]);

  return (
    <group name="emerald-cascade-waterfall">
      {/* Upper Highland Spring Pool feeding the cascade lip */}
      <mesh
        position={[WATERFALL_SPRING_CENTER.x - 2.2, WATERFALL_TOP_Y - 0.14, WATERFALL_SPRING_CENTER.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={springPoolMaterial}
        renderOrder={2}
      >
        <planeGeometry args={[24, 17]} />
      </mesh>

      {/* Multi-layered cascading waterfall curtains */}
      <mesh geometry={mainFallGeo} material={fallMaterial} renderOrder={3} />
      <mesh geometry={northTrickleGeo} material={fallMaterial} renderOrder={3} />
      <mesh geometry={southTrickleGeo} material={fallMaterial} renderOrder={3} />

      {/* Crystal Emerald Plunge Pool surface & churning splash cauldron */}
      <mesh
        position={[WATERFALL_POOL_CENTER.x, PHOTOREAL_WATER_LEVEL + 0.04, WATERFALL_POOL_CENTER.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={plungePoolMaterial}
        renderOrder={2}
      >
        <planeGeometry args={[WATERFALL_POOL_RADIUS * 2.25, WATERFALL_POOL_RADIUS * 2.25]} />
      </mesh>

      {/* Rising sunlit waterfall mist & spray cloud */}
      <points
        geometry={mistGeometry}
        material={mistMaterial}
        frustumCulled={false}
        renderOrder={4}
      />
    </group>
  );
}

