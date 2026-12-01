import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { sharedSunDirUniform, sharedWindUniform } from '../components/InstancedGLB';
import { sharedAtomicShockUniform } from '../vfx/atomicEnvState';

interface WorldAtmosphereProps {
  playerPosRef: MutableRefObject<THREE.Vector3>;
  /** 0 = normal daylight sky; 1 = Shadow Sovereign eclipse violet-cobalt domain. */
  atomicIntensity?: number;
}

const SUN_OFFSET = new THREE.Vector3(95, 62, -55);
const SUN_DIR = SUN_OFFSET.clone().normalize();
const DESKTOP_SHADOW_HALF = 68;
const MOBILE_SHADOW_HALF = 52;

/**
 * Semi-realistic anime fantasy sky dome (Ghibli azure zenith, cumulus cloud bands, warm Mie sun glow),
 * atmospheric horizon fog, cool-vs-warm painterly key/rim lighting, and adaptive texel-snapped sun shadows.
 */
export function WorldAtmosphere({
  playerPosRef,
  atomicIntensity = 0,
}: WorldAtmosphereProps) {
  const { camera } = useThree();
  const skyMeshRef = useRef<THREE.Mesh>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);
  const fogRef = useRef<THREE.FogExp2>(null);
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const atomicBlendRef = useRef(0);
  const dayFogCol = useMemo(() => new THREE.Color('#c4e2f6'), []);
  const atomicFogCol = useMemo(() => new THREE.Color('#1d1438'), []);
  const dayAmbCol = useMemo(() => new THREE.Color('#d8e6ff'), []);
  const atomicAmbCol = useMemo(() => new THREE.Color('#7c5cff'), []);
  const daySunCol = useMemo(() => new THREE.Color('#ffe5be'), []);
  const atomicSunCol = useMemo(() => new THREE.Color('#93c5fd'), []);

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

          vec3 zenith = mix(vec3(0.15, 0.44, 0.86), vec3(0.025, 0.02, 0.11), uAtomicBlend);
          vec3 midSky = mix(vec3(0.42, 0.74, 0.96), vec3(0.08, 0.055, 0.24), uAtomicBlend);
          vec3 horizon = mix(vec3(0.86, 0.92, 0.97), vec3(0.20, 0.12, 0.44), uAtomicBlend);

          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
          col = mix(col, zenith, smoothstep(0.26, 0.88, h));

          // Warm golden-sun Mie horizon scatter (shifts to violet-cyan eclipse glow during Atomic Domain)
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          vec3 sunHaloCol = mix(vec3(1.0, 0.86, 0.62), vec3(0.45, 0.35, 1.0), uAtomicBlend);
          vec3 sunCoreCol = mix(vec3(1.0, 0.95, 0.84), vec3(0.4, 0.85, 1.0), uAtomicBlend);
          col += sunHaloCol * pow(sunDot, 7.0) * 0.22 * (1.0 - h * 0.6);
          col += sunCoreCol * smoothstep(0.9945, 0.9993, sunDot) * 0.68;

          // Drifting sunlit cumulus cloud bands above horizon
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.65 + vec2(uTime * 0.008, uTime * 0.004);
            float n = fbm(cloudUv);
            float cloudMask = smoothstep(0.48, 0.74, n) * smoothstep(0.03, 0.24, dir.y);
            vec3 cloudDay = mix(vec3(0.91, 0.95, 0.99), vec3(1.0, 0.98, 0.93), pow(sunDot, 2.0));
            vec3 cloudAtomic = mix(vec3(0.14, 0.10, 0.32), vec3(0.45, 0.30, 0.78), pow(sunDot, 2.0));
            vec3 cloudLit = mix(cloudDay, cloudAtomic, uAtomicBlend);
            col = mix(col, cloudLit, cloudMask * 0.8);
          }

          // Blend slightly below horizon into ocean haze color
          if (dir.y < 0.0) {
            vec3 oceanHaze = mix(vec3(0.70, 0.84, 0.94), vec3(0.12, 0.09, 0.26), uAtomicBlend);
            col = mix(horizon, oceanHaze, clamp(-dir.y * 4.0, 0.0, 1.0));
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

    if (fogRef.current) {
      fogRef.current.color.copy(dayFogCol).lerp(atomicFogCol, Math.min(1, b + shockPulse * 0.25));
      fogRef.current.density = THREE.MathUtils.lerp(0.00046, 0.00058, b) + shockPulse * 0.00018;
    }
    if (ambientRef.current) {
      ambientRef.current.color.copy(dayAmbCol).lerp(atomicAmbCol, b);
      ambientRef.current.intensity = THREE.MathUtils.lerp(0.14, 0.28, b) + shockPulse * 0.14 - chargeTension * 0.04;
    }
    if (hemiRef.current) {
      hemiRef.current.intensity = THREE.MathUtils.lerp(0.62, 0.42, b) + shockPulse * 0.28;
    }

    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(camera.position);
    }

    const sun = sunLightRef.current;
    if (sun) {
      sun.color.copy(daySunCol).lerp(atomicSunCol, Math.min(1, b + shockPulse * 0.65));
      sun.intensity = THREE.MathUtils.lerp(2.35, 1.25, b) * (1 - chargeTension * 0.22) + shockPulse * 2.85;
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
      <fogExp2 ref={fogRef} attach="fog" args={['#c4e2f6', 0.00046]} />

      <mesh ref={skyMeshRef} material={skyMaterial} frustumCulled={false}>
        <sphereGeometry args={[3600, 36, 22]} />
      </mesh>

      <ambientLight ref={ambientRef} intensity={0.14} color="#d8e6ff" />
      <hemisphereLight ref={hemiRef} args={['#9fd5ff', '#4b6e42', 0.62]} />
      <directionalLight position={[-75, 34, 52]} color="#a6d4ff" intensity={0.34} />

      <directionalLight
        ref={sunLightRef}
        castShadow
        position={[SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z]}
        color="#ffe5be"
        intensity={2.35}
        shadow-bias={-0.00025}
        shadow-normalBias={0.025}
        shadow-radius={2}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={10}
        shadow-camera-far={300}
        shadow-camera-left={-shadowHalf}
        shadow-camera-right={shadowHalf}
        shadow-camera-top={shadowHalf}
        shadow-camera-bottom={-shadowHalf}
      />
    </>
  );
}
