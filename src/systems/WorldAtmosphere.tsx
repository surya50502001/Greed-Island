import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { sharedSunDirUniform, sharedWindUniform } from '../components/InstancedGLB';
import { sharedAtomicShockUniform, sharedIgrisFurnaceUniform } from '../vfx/atomicEnvState';

interface WorldAtmosphereProps {
  playerPosRef: MutableRefObject<THREE.Vector3>;
  /** 0 = normal daylight sky; 1 = Shadow Sovereign eclipse violet-cobalt domain. */
  atomicIntensity?: number;
}

const SUN_OFFSET = new THREE.Vector3(132, 74, -82);
const SUN_DIR = SUN_OFFSET.clone().normalize();
const DESKTOP_SHADOW_HALF = 88;
const MOBILE_SHADOW_HALF = 56;

/**
 * Photoreal Rayleigh + Mie procedural daylight sky dome (deep cobalt zenith,
 * volumetric-feel 3D-lit sunlit cumulus clouds, crisp alpine aerial perspective haze),
 * texel-snapped sun shadows, and seamless eclipse transition during "I Am Atomic".
 */
export function WorldAtmosphere({
  playerPosRef,
  atomicIntensity = 0,
}: WorldAtmosphereProps) {
  const { camera } = useThree();
  const skyMeshRef = useRef<THREE.Mesh>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const fillLightRef = useRef<THREE.DirectionalLight>(null);
  const fogRef = useRef<THREE.FogExp2>(null);
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const atomicBlendRef = useRef(0);
  const dayFogCol = useMemo(() => new THREE.Color('#9dc4da'), []);
  const atomicFogCol = useMemo(() => new THREE.Color('#1d1438'), []);
  const furnaceFogCol = useMemo(() => new THREE.Color('#3d1220'), []);
  const dayAmbCol = useMemo(() => new THREE.Color('#cde2f0'), []);
  const atomicAmbCol = useMemo(() => new THREE.Color('#7c5cff'), []);
  const furnaceAmbCol = useMemo(() => new THREE.Color('#ff6a33'), []);
  const dayHemiSkyCol = useMemo(() => new THREE.Color('#96d0ef'), []);
  const furnaceHemiSkyCol = useMemo(() => new THREE.Color('#8a2438'), []);
  const dayHemiGndCol = useMemo(() => new THREE.Color('#2c4824'), []);
  const furnaceHemiGndCol = useMemo(() => new THREE.Color('#261018'), []);
  const daySunCol = useMemo(() => new THREE.Color('#ffebd0'), []);
  const atomicSunCol = useMemo(() => new THREE.Color('#93c5fd'), []);
  const furnaceSunCol = useMemo(() => new THREE.Color('#ff5a26'), []);

  const isMobileGpu =
    typeof window !== 'undefined' &&
    ((window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
      /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent));

  const shadowMapSize = isMobileGpu ? 1024 : 2048;
  const shadowHalf = isMobileGpu ? MOBILE_SHADOW_HALF : DESKTOP_SHADOW_HALF;
  const shadowTexel = (shadowHalf * 2) / shadowMapSize;

  const skyMaterial = useMemo(() => {
    sharedSunDirUniform.value.copy(SUN_DIR);
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: SUN_DIR.clone() },
        uAtomicBlend: { value: 0 },
        uAtomicShock: sharedAtomicShockUniform,
        uIgrisFurnace: sharedIgrisFurnaceUniform,
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform float uAtomicBlend;
        uniform vec4 uAtomicShock;
        uniform vec4 uIgrisFurnace;
        varying vec3 vDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = p * 2.02 + vec2(13.1, 7.7);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, 0.0, 1.0);

          // Crisp photoreal Rayleigh daylight sky (cobalt zenith -> cerulean mid -> sunlit pale alpine horizon)
          vec3 zenith = mix(vec3(0.095, 0.31, 0.72), vec3(0.025, 0.02, 0.11), uAtomicBlend);
          vec3 midSky = mix(vec3(0.32, 0.61, 0.90), vec3(0.08, 0.055, 0.24), uAtomicBlend);
          vec3 horizon = mix(vec3(0.76, 0.87, 0.96), vec3(0.20, 0.12, 0.44), uAtomicBlend);

          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.24, h));
          col = mix(col, zenith, smoothstep(0.22, 0.86, h));

          // Warm golden-sun Mie scatter (shifts to violet-cyan eclipse glow during Atomic Domain)
          vec3 sunDirN = normalize(uSunDir);
          float sunDot = max(dot(dir, sunDirN), 0.0);
          vec3 sunHaloCol = mix(vec3(1.0, 0.90, 0.72), vec3(0.45, 0.35, 1.0), uAtomicBlend);
          vec3 sunCoreCol = mix(vec3(1.0, 0.97, 0.88), vec3(0.4, 0.85, 1.0), uAtomicBlend);
          col += sunHaloCol * pow(sunDot, 6.0) * 0.26 * (1.0 - h * 0.55);
          col += sunCoreCol * smoothstep(0.995, 0.9994, sunDot) * 0.85;

          // Photoreal scattered 3D-lit cumulus clouds (sunlit bright crowns + shadowed cool blue bases)
          if (dir.y > 0.015) {
            vec2 cloudUv = dir.xz / (dir.y + 0.16) * 1.45 + vec2(uTime * 0.006, uTime * 0.003);
            vec2 warp = vec2(fbm(cloudUv * 0.65 + 4.1), fbm(cloudUv * 0.65 - 2.7)) * 0.35;
            float baseC = fbm(cloudUv + warp);
            float detailC = fbm(cloudUv * 2.4 + warp * 1.4 - vec2(uTime * 0.005, 0.0));
            float density = smoothstep(0.44, 0.74, baseC * 0.76 + detailC * 0.24);

            // Directional self-shadow offset toward the sun for realistic sunlit puffs vs cool cloud bottoms
            vec2 sunStep = sunDirN.xz / max(sunDirN.y + 0.35, 0.35) * 0.18;
            float litSample = fbm(cloudUv + warp + sunStep);
            float cloudLitFactor = clamp(0.45 + (baseC - litSample) * 2.4 + pow(sunDot, 2.5) * 0.35, 0.0, 1.0);

            vec3 cloudBrightDay = vec3(0.99, 0.985, 0.96);
            vec3 cloudShadowDay = vec3(0.56, 0.68, 0.82);
            vec3 cloudDay = mix(cloudShadowDay, cloudBrightDay, cloudLitFactor);

            vec3 cloudAtomic = mix(vec3(0.14, 0.10, 0.32), vec3(0.45, 0.30, 0.78), cloudLitFactor);
            vec3 cloudCol = mix(cloudDay, cloudAtomic, uAtomicBlend);

            float horizonFade = smoothstep(0.015, 0.16, dir.y);
            col = mix(col, cloudCol, density * horizonFade * 0.88);
          }

          // Smooth alpine mist haze below horizon
          if (dir.y < 0.0) {
            vec3 lowerHaze = mix(vec3(0.56, 0.72, 0.88), vec3(0.12, 0.09, 0.26), uAtomicBlend);
            col = mix(horizon, lowerHaze, clamp(-dir.y * 4.0, 0.0, 1.0));
          }

          // Reactive Atomic detonation atmospheric shock crest across dome & horizon (zero whiteout)
          if (uAtomicShock.z > 0.01) {
            float horizonPull = exp(-abs(h - 0.14) * 9.0) * uAtomicShock.z * 0.22;
            col = mix(col, col * vec3(0.76, 0.68, 0.95), uAtomicShock.z * 0.35);
            col += vec3(0.45, 0.24, 0.88) * horizonPull;
          }
          if (uAtomicShock.y > 0.01) {
            float crestPos = clamp(uAtomicShock.x * 0.0065, 0.02, 0.95);
            float skyWave = exp(-pow((h - crestPos) * 8.5, 2.0)) * uAtomicShock.y;
            vec3 shockTint = mix(vec3(0.45, 0.22, 0.95), vec3(0.28, 0.82, 1.25), h);
            col += shockTint * (skyWave * 0.58 + uAtomicShock.y * (1.0 - h) * 0.18);
          }

          // Dramatic crimson, blood-eclipse & volcanic obsidian storm transformation when using Igris Wrath & during 1m+ aftermath
          float furnaceCharge = clamp(uIgrisFurnace.z, 0.0, 1.0);
          float furnaceSky = clamp(max(uIgrisFurnace.y, furnaceCharge * 0.88), 0.0, 1.0);
          if (furnaceSky > 0.005) {
            float stormT = smoothstep(0.0, 0.82, furnaceSky);
            vec3 stormZenith = vec3(0.075, 0.018, 0.13);  // abyssal obsidian-crimson zenith
            vec3 stormMid    = vec3(0.46, 0.065, 0.13);   // deep blood-crimson storm mid-sky
            vec3 stormHoriz  = vec3(0.96, 0.28, 0.08);    // blazing volcanic furnace horizon
            vec3 stormSky = mix(stormHoriz, stormMid, smoothstep(0.0, 0.30, abs(h)));
            stormSky = mix(stormSky, stormZenith, smoothstep(0.25, 0.84, abs(h)));

            // Blood-Crimson Eclipsed Furnace Sun & Vermilion Corona burning through the storm sky
            float eclipseCorona = pow(sunDot, 5.5) * 0.48 + pow(sunDot, 22.0) * 0.65;
            float solarRing = exp(-pow((sunDot - 0.9968) * 420.0, 2.0));
            float solarDarkCore = smoothstep(0.9978, 0.9995, sunDot);
            vec3 furnaceSunGlow = vec3(1.35, 0.26, 0.07) * eclipseCorona + vec3(2.1, 0.72, 0.18) * solarRing * 1.25;
            stormSky += furnaceSunGlow * (1.0 - h * 0.35);
            stormSky = mix(stormSky, vec3(0.14, 0.02, 0.04), solarDarkCore * 0.82);

            // Swirling heavy volcanic ash cloud deck + illuminated molten-ember undersides
            if (dir.y > 0.01) {
              vec2 sUv = dir.xz / (dir.y + 0.22) * 1.15;
              float angS = atan(sUv.y, sUv.x) + uTime * (0.10 + furnaceCharge * 0.08);
              float radS = length(sUv);
              vec2 swirlUv = vec2(cos(angS), sin(angS)) * radS + vec2(uTime * 0.028, -uTime * 0.020);
              float sCloud1 = fbm(swirlUv * 0.95);
              float sCloud2 = fbm(swirlUv * 2.15 + vec2(3.7, -2.1));
              float sDensity = smoothstep(0.30, 0.78, sCloud1 * 0.68 + sCloud2 * 0.32);

              vec3 cloudDark = vec3(0.065, 0.018, 0.095);
              vec3 cloudCrimson = vec3(0.82, 0.14, 0.10);
              vec3 cloudEmber = vec3(1.28, 0.44, 0.11);
              float underLit = clamp(1.0 - sCloud2 * 1.12 + (1.0 - h) * 0.38, 0.0, 1.0);
              vec3 stormCloudCol = mix(cloudDark, cloudCrimson, sCloud1);
              stormCloudCol = mix(stormCloudCol, cloudEmber, pow(underLit, 2.1) * 0.68);
              // Backlight cloud rims near the eclipsed blood sun
              stormCloudCol += vec3(1.25, 0.32, 0.09) * pow(sunDot, 4.0) * (1.0 - sDensity * 0.55) * 0.42;

              // Distant crimson-gold sheet & fork lightning flashes rolling across the storm clouds
              float az = atan(dir.z, dir.x);
              float flashCell = floor(uTime * 3.1);
              float flashSeed = hash(vec2(flashCell, 19.3));
              float flashPulse = smoothstep(0.74, 0.98, flashSeed) * (1.0 - fract(uTime * 3.1));
              float boltAng = (hash(vec2(flashCell, 7.1)) - 0.5) * 6.28318;
              float angDiff = abs(atan(sin(az - boltAng), cos(az - boltAng)));
              float boltLine = exp(-angDiff * 38.0) * smoothstep(0.02, 0.38, h) * (1.0 - smoothstep(0.45, 0.78, h));
              float sheetGlow = exp(-angDiff * 3.5) * sDensity * 0.48;
              stormCloudCol += vec3(1.55, 0.52, 0.38) * flashPulse * (boltLine * 1.65 + sheetGlow);

              float sHorizFade = smoothstep(0.01, 0.14, dir.y);
              stormSky = mix(stormSky, stormCloudCol, sDensity * sHorizFade * 0.92);
            }

            // Below-horizon volcanic mist so cliff overlooks & valleys blend seamlessly
            if (dir.y < 0.0) {
              stormSky = mix(stormHoriz * 0.72, vec3(0.24, 0.06, 0.09), clamp(-dir.y * 4.2, 0.0, 1.0));
            }

            // Atmospheric ember haze band near horizon & bow-charge crimson omen pulse
            float rimHaze = exp(-abs(h - 0.045) * 9.0);
            stormSky += vec3(0.92, 0.28, 0.09) * rimHaze * (0.44 + furnaceCharge * 0.22) * stormT;
            if (uIgrisFurnace.w > 0.01) {
              float crestH = clamp(uIgrisFurnace.x * 0.0025, 0.02, 0.85);
              float waveBand = exp(-pow((h - crestH) * 7.5, 2.0)) * uIgrisFurnace.w;
              stormSky += vec3(1.15, 0.48, 0.16) * waveBand * 0.48;
            }

            col = mix(col, stormSky, stormT * 0.98);
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }, []);

  useEffect(() => {
    return () => {
      skyMaterial.dispose();
    };
  }, [skyMaterial]);

  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);
    sharedWindUniform.value = t;
    skyMaterial.uniforms.uTime.value = t;

    atomicBlendRef.current = THREE.MathUtils.lerp(
      atomicBlendRef.current,
      atomicIntensity,
      1 - Math.exp(-2.8 * dt)
    );
    const b = atomicBlendRef.current;
    skyMaterial.uniforms.uAtomicBlend.value = b;

    const shockPulse = sharedAtomicShockUniform.value.y;
    const chargeTension = sharedAtomicShockUniform.value.z;
    const furnaceCharge = Math.min(1, sharedIgrisFurnaceUniform.value.z);
    const furnaceInferno = Math.min(
      1,
      Math.max(sharedIgrisFurnaceUniform.value.y, furnaceCharge * 0.85)
    );
    const furnaceFlash = Math.min(1, sharedIgrisFurnaceUniform.value.w);

    if (fogRef.current) {
      fogRef.current.color
        .copy(dayFogCol)
        .lerp(atomicFogCol, Math.min(1, b + shockPulse * 0.25))
        .lerp(furnaceFogCol, furnaceInferno * 0.96);
      fogRef.current.density =
        THREE.MathUtils.lerp(0.00115, 0.0021, b) +
        shockPulse * 0.00035 +
        furnaceInferno * 0.00145;
    }
    if (ambientRef.current) {
      ambientRef.current.color
        .copy(dayAmbCol)
        .lerp(atomicAmbCol, b)
        .lerp(furnaceAmbCol, furnaceInferno * 0.85);
      ambientRef.current.intensity =
        (THREE.MathUtils.lerp(0.22, 0.32, b) +
          shockPulse * 0.14 -
          chargeTension * 0.04) *
          (1 + furnaceInferno * 0.25);
    }
    if (hemiRef.current) {
      hemiRef.current.color.copy(dayHemiSkyCol).lerp(furnaceHemiSkyCol, furnaceInferno * 0.92);
      hemiRef.current.groundColor.copy(dayHemiGndCol).lerp(furnaceHemiGndCol, furnaceInferno * 0.92);
      hemiRef.current.intensity =
        (THREE.MathUtils.lerp(0.78, 0.45, b) + shockPulse * 0.28) *
        (1 - furnaceInferno * 0.35);
    }
    if (fillLightRef.current) {
      fillLightRef.current.intensity = 0.42 * (1 - furnaceInferno * 0.72);
    }

    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(camera.position);
    }

    const sun = sunLightRef.current;
    if (sun) {
      sun.color
        .copy(daySunCol)
        .lerp(atomicSunCol, Math.min(1, b + shockPulse * 0.65))
        .lerp(furnaceSunCol, Math.min(1, furnaceInferno * 0.92 + furnaceFlash * 0.35));
      const baseSunInt = THREE.MathUtils.lerp(2.85, 1.35, b) * (1 - chargeTension * 0.22);
      sun.intensity =
        THREE.MathUtils.lerp(baseSunInt, 1.05, furnaceInferno * 0.88) +
        shockPulse * 2.85 +
        furnaceFlash * 0.85;
      // Snap shadow camera target to texel grid around player to eliminate shadow shimmer;
      // swing key-light angle during detonation shockwave so real shadows sweep across terrain.
      const px = Math.round(playerPosRef.current.x / shadowTexel) * shadowTexel;
      const py = playerPosRef.current.y;
      const pz = Math.round(playerPosRef.current.z / shadowTexel) * shadowTexel;
      const shockSwing = shockPulse > 0.005 ? Math.sin(t * 2.8) * shockPulse * 24 : 0;
      sun.target.position.set(px, py, pz);
      sun.position.set(
        px + SUN_OFFSET.x + shockSwing,
        py + SUN_OFFSET.y - shockPulse * 14,
        pz + SUN_OFFSET.z - shockSwing * 0.65
      );
      sun.target.updateMatrixWorld();
    }
  });

  return (
    <>
      <fogExp2 ref={fogRef} attach="fog" args={['#9dc4da', 0.00115]} />

      <mesh ref={skyMeshRef} material={skyMaterial} frustumCulled={false}>
        <sphereGeometry args={[12500, 40, 24]} />
      </mesh>

      <ambientLight ref={ambientRef} intensity={0.24} color="#cde2f0" />
      <hemisphereLight ref={hemiRef} args={['#96d0ef', '#2c4824', 0.78]} />
      <directionalLight ref={fillLightRef} position={[-95, 42, 68]} color="#a2d2f4" intensity={0.44} />

      <directionalLight
        ref={sunLightRef}
        castShadow
        position={[SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z]}
        color="#ffebd0"
        intensity={2.85}
        shadow-bias={-0.00025}
        shadow-normalBias={0.025}
        shadow-radius={2}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={10}
        shadow-camera-far={380}
        shadow-camera-left={-shadowHalf}
        shadow-camera-right={shadowHalf}
        shadow-camera-top={shadowHalf}
        shadow-camera-bottom={-shadowHalf}
      />
    </>
  );
}
