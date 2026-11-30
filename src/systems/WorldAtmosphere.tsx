import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { sharedSunDirUniform, sharedWindUniform } from '../components/InstancedGLB';

interface WorldAtmosphereProps {
  playerPosRef: MutableRefObject<THREE.Vector3>;
}

const SUN_OFFSET = new THREE.Vector3(95, 62, -55);
const SUN_DIR = SUN_OFFSET.clone().normalize();
const DESKTOP_SHADOW_HALF = 68;
const MOBILE_SHADOW_HALF = 52;

/**
 * Semi-realistic anime fantasy sky dome (Ghibli azure zenith, cumulus cloud bands, warm Mie sun glow),
 * atmospheric horizon fog, cool-vs-warm painterly key/rim lighting, and adaptive texel-snapped sun shadows.
 */
export function WorldAtmosphere({ playerPosRef }: WorldAtmosphereProps) {
  const { camera } = useThree();
  const skyMeshRef = useRef<THREE.Mesh>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);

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

          vec3 zenith = vec3(0.15, 0.44, 0.86);
          vec3 midSky = vec3(0.42, 0.74, 0.96);
          vec3 horizon = vec3(0.86, 0.92, 0.97);

          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
          col = mix(col, zenith, smoothstep(0.26, 0.88, h));

          // Warm golden-sun Mie horizon scatter + soft solar disc (bloom-calibrated)
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += vec3(1.0, 0.86, 0.62) * pow(sunDot, 7.0) * 0.22 * (1.0 - h * 0.6);
          col += vec3(1.0, 0.95, 0.84) * smoothstep(0.9945, 0.9993, sunDot) * 0.68;

          // Drifting sunlit cumulus cloud bands above horizon
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.65 + vec2(uTime * 0.008, uTime * 0.004);
            float n = fbm(cloudUv);
            float cloudMask = smoothstep(0.48, 0.74, n) * smoothstep(0.03, 0.24, dir.y);
            vec3 cloudLit = mix(vec3(0.91, 0.95, 0.99), vec3(1.0, 0.98, 0.93), pow(sunDot, 2.0));
            col = mix(col, cloudLit, cloudMask * 0.8);
          }

          // Blend slightly below horizon into ocean haze color
          if (dir.y < 0.0) {
            col = mix(horizon, vec3(0.70, 0.84, 0.94), clamp(-dir.y * 4.0, 0.0, 1.0));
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

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    sharedWindUniform.value = t;
    skyMaterial.uniforms.uTime.value = t;

    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(camera.position);
    }

    const sun = sunLightRef.current;
    if (sun) {
      // Snap shadow camera target to texel grid around player to eliminate shadow shimmer
      const px = Math.round(playerPosRef.current.x / shadowTexel) * shadowTexel;
      const py = playerPosRef.current.y;
      const pz = Math.round(playerPosRef.current.z / shadowTexel) * shadowTexel;
      sun.target.position.set(px, py, pz);
      sun.position.set(px + SUN_OFFSET.x, py + SUN_OFFSET.y, pz + SUN_OFFSET.z);
      sun.target.updateMatrixWorld();
    }
  });

  return (
    <>
      <fogExp2 attach="fog" args={['#c4e2f6', 0.00046]} />

      <mesh ref={skyMeshRef} material={skyMaterial} frustumCulled={false}>
        <sphereGeometry args={[3600, 36, 22]} />
      </mesh>

      <ambientLight intensity={0.14} color="#d8e6ff" />
      <hemisphereLight args={['#9fd5ff', '#4b6e42', 0.62]} />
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
