import { MutableRefObject, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { sharedWindUniform } from '../components/InstancedGLB';

interface WorldAtmosphereProps {
  playerPosRef: MutableRefObject<THREE.Vector3>;
}

const SUN_OFFSET = new THREE.Vector3(95, 62, -55);
const SHADOW_BOX_SIZE = 110;
const SHADOW_TEXEL = SHADOW_BOX_SIZE / 2048;

/**
 * Production sky dome (GPU procedural sky gradient + sunlit cumulus bands + sun glow),
 * exponential horizon fog, warm hemisphere fill, and a player-tracking 2048px sun shadow
 * frustum that maintains crisp shadows across the 2.5x expanded island at 60 FPS.
 */
export function WorldAtmosphere({ playerPosRef }: WorldAtmosphereProps) {
  const { camera } = useThree();
  const skyMeshRef = useRef<THREE.Mesh>(null);
  const sunLightRef = useRef<THREE.DirectionalLight>(null);

  const skyMaterial = useMemo(() => {
    const sunDir = SUN_OFFSET.clone().normalize();
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: sunDir },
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

          vec3 zenith = vec3(0.18, 0.48, 0.88);
          vec3 midSky = vec3(0.48, 0.76, 0.96);
          vec3 horizon = vec3(0.84, 0.91, 0.97);

          vec3 col = mix(horizon, midSky, smoothstep(0.0, 0.28, h));
          col = mix(col, zenith, smoothstep(0.26, 0.88, h));

          // Warm golden-sun horizon scatter
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += vec3(1.0, 0.86, 0.62) * pow(sunDot, 7.0) * 0.24 * (1.0 - h * 0.6);
          col += vec3(1.0, 0.95, 0.82) * smoothstep(0.994, 0.9992, sunDot) * 1.15;

          // Drifting sunlit cumulus cloud bands above horizon
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.18) * 1.65 + vec2(uTime * 0.008, uTime * 0.004);
            float n = fbm(cloudUv);
            float cloudMask = smoothstep(0.49, 0.74, n) * smoothstep(0.03, 0.24, dir.y);
            vec3 cloudLit = mix(vec3(0.92, 0.95, 0.99), vec3(1.0, 0.98, 0.93), pow(sunDot, 2.0));
            col = mix(col, cloudLit, cloudMask * 0.78);
          }

          // Blend slightly below horizon into ocean haze color
          if (dir.y < 0.0) {
            col = mix(horizon, vec3(0.68, 0.82, 0.92), clamp(-dir.y * 4.0, 0.0, 1.0));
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
      const px = Math.round(playerPosRef.current.x / SHADOW_TEXEL) * SHADOW_TEXEL;
      const py = playerPosRef.current.y;
      const pz = Math.round(playerPosRef.current.z / SHADOW_TEXEL) * SHADOW_TEXEL;
      sun.target.position.set(px, py, pz);
      sun.position.set(px + SUN_OFFSET.x, py + SUN_OFFSET.y, pz + SUN_OFFSET.z);
      sun.target.updateMatrixWorld();
    }
  });

  return (
    <>
      <fogExp2 attach="fog" args={['#b8daf2', 0.00058]} />

      <mesh ref={skyMeshRef} material={skyMaterial} frustumCulled={false}>
        <sphereGeometry args={[3600, 36, 22]} />
      </mesh>

      <ambientLight intensity={0.38} color="#fff2df" />
      <hemisphereLight args={['#cde8ff', '#4a6b44', 0.78]} />

      <directionalLight
        ref={sunLightRef}
        castShadow
        position={[SUN_OFFSET.x, SUN_OFFSET.y, SUN_OFFSET.z]}
        color="#ffe2ba"
        intensity={1.85}
        shadow-bias={-0.0003}
        shadow-normalBias={0.03}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-near={10}
        shadow-camera-far={280}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={55}
        shadow-camera-bottom={-55}
      />
    </>
  );
}
