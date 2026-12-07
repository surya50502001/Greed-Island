import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { InstancedGLB, PlacedGLB, sharedWindUniform } from '../InstancedGLB';
import {
  CAMPFIRE_OUTPOST_POS,
  DrapedVineSpec,
  LANDMARK_SPIRE_POS,
  RuinPropSpec,
  TEMPLE_CENTER,
  getAncientTempleLayout,
} from '../../world/islandEnvironment';
import { getPhotorealGroundHeight } from '../../world/photorealWorld';

interface AncientTempleRuinsProps {
  reducedEffects?: boolean;
}

const RUIN_PRELOAD_URLS = [
  '/models/landmarks/Entrance.glb',
  '/models/landmarks/Column.glb',
  '/models/landmarks/Column_Broken.glb',
  '/models/landmarks/Column_Broken2.glb',
  '/models/landmarks/ModularStoneWall.glb',
  '/models/landmarks/Gazebo.glb',
  '/models/landmarks/Bell_Tower.glb',
  '/models/landmarks/LargeSquareTower.glb',
  '/models/landmarks/WatchTowerWRoof.glb',
  '/models/landmarks/Bridge.glb',
  '/models/landmarks/Path_Straight.glb',
  '/models/landmarks/Well.glb',
  '/models/landmarks/Bonfire_Lit.glb',
  '/models/landmarks/Bench_1.glb',
  '/models/landmarks/Candelabrum_tall.glb',
  '/models/landmarks/Crystal1.glb',
  '/models/landmarks/Crystal2.glb',
  '/models/landmarks/Crystal4.glb',
] as const;

/**
 * Enhances a cloned ruin MeshStandardMaterial with world-space upward moss accumulation,
 * weathered lichen color breakup, and soft crevice ambient darkening (never mutating shared GLTF cache).
 */
function createWeatheredMossStoneMaterial(baseMat: THREE.Material): THREE.Material {
  const cloned = baseMat.clone();
  if ((cloned as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
    const std = cloned as THREE.MeshStandardMaterial;
    std.roughness = Math.max(std.roughness ?? 0.85, 0.84);
    std.metalness = Math.min(std.metalness ?? 0.05, 0.08);
    std.envMapIntensity = 0.42;
  }

  cloned.customProgramCacheKey = () => 'ancient_mossy_ruin_stone_v1';
  cloned.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRuinWPos;
        varying vec3 vRuinWNorm;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 rwp = modelMatrix * vec4(transformed, 1.0);
        vRuinWPos = rwp.xyz;
        vRuinWNorm = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRuinWPos;
        varying vec3 vRuinWNorm;
        float rnHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.5);
          return fract(p.x * p.y);
        }
        float rnNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(rnHash(i), rnHash(i + vec2(1.0, 0.0)), u.x),
            mix(rnHash(i + vec2(0.0, 1.0)), rnHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 rN = normalize(vRuinWNorm);
        float stonePatina = rnNoise(vRuinWPos.xz * 0.42 + vRuinWPos.y * 0.35);
        float lichen = rnNoise(vRuinWPos.xy * 1.15 - vRuinWPos.zy * 0.95);
        // Subtle weathered warm-grey ancient stone variation
        diffuseColor.rgb *= mix(vec3(0.76, 0.78, 0.74), vec3(0.98, 0.95, 0.88), stonePatina);
        // Lush emerald-olive moss clinging to upward-facing ledges, roof eaves & damp lower stone seams
        float upMoss = smoothstep(0.42, 0.82, rN.y) * smoothstep(0.26, 0.74, stonePatina * 0.65 + lichen * 0.35);
        float creepMoss = smoothstep(0.60, 0.92, lichen) * smoothstep(26.0, 14.0, vRuinWPos.y) * 0.48;
        float mossAmt = clamp(upMoss * 0.82 + creepMoss, 0.0, 0.86);
        vec3 mossCol = mix(vec3(0.14, 0.27, 0.11), vec3(0.28, 0.42, 0.15), lichen);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossCol, mossAmt);`
      );
  };
  cloned.needsUpdate = true;
  return cloned;
}

/** Places a single weathered ancient stone GLB structure with cloned mossy stone materials. */
function MossyRuinStructure({
  spec,
  castShadow,
}: {
  spec: RuinPropSpec;
  castShadow: boolean;
}) {
  const { scene } = useGLTF(spec.url);

  const { cloned, normScale, offsetY, ownedMaterials } = useMemo(() => {
    const clone = scene.clone(true);
    const mats: THREE.Material[] = [];
    clone.updateMatrixWorld(true);
    clone.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) => {
            const enhanced = createWeatheredMossStoneMaterial(m);
            mats.push(enhanced);
            return enhanced;
          });
        } else if (mesh.material) {
          const enhanced = createWeatheredMossStoneMaterial(mesh.material);
          mats.push(enhanced);
          mesh.material = enhanced;
        }
      }
    });
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);
    const s =
      spec.targetHeight && size.y > 0.01
        ? (spec.targetHeight / size.y) * spec.scale
        : spec.scale;
    const oy = isFinite(box.min.y) ? -box.min.y * s : 0;
    return { cloned: clone, normScale: s, offsetY: oy, ownedMaterials: mats };
  }, [scene, spec.scale, spec.targetHeight, castShadow]);

  useEffect(() => {
    return () => {
      for (const m of ownedMaterials) m.dispose();
    };
  }, [ownedMaterials]);

  return (
    <group position={spec.position} rotation={spec.rotation}>
      <group position={[0, offsetY, 0]} scale={normScale}>
        <primitive object={cloned} />
      </group>
    </group>
  );
}

/** Synthesizes a leafy hanging jungle vine alpha-cutout CanvasTexture for draped temple vines. */
function createHangingVineTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 512);

  // Winding woody vine stem down the center
  ctx.strokeStyle = '#334d22';
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let y = 0; y <= 512; y += 16) {
    const x = 128 + Math.sin(y * 0.032) * 20;
    if (y === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Secondary tendrils & hanging ivy leaves
  for (let i = 0; i < 68; i++) {
    const t = i / 68;
    const y = t * 500 + 6;
    const stemX = 128 + Math.sin(y * 0.032) * 20;
    const side = i % 2 === 0 ? 1 : -1;
    const spread = 16 + ((i * 37) % 58);
    const lx = stemX + side * spread;
    const ly = y + ((i * 19) % 24) - 10;
    const leafLen = 22 + ((i * 29) % 24);
    const leafWid = leafLen * 0.56;
    const ang = side * (0.55 + ((i * 13) % 10) * 0.08);

    const shade = 0.65 + ((i * 17) % 10) * 0.035;
    const r = Math.round(58 * shade);
    const g = Math.round(126 * shade);
    const b = Math.round(46 * shade);

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.4, 0);
    ctx.bezierCurveTo(-leafLen * 0.1, -leafWid, leafLen * 0.35, -leafWid * 0.7, leafLen * 0.6, 0);
    ctx.bezierCurveTo(leafLen * 0.35, leafWid * 0.7, -leafLen * 0.1, leafWid, -leafLen * 0.4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Organic swaying catenary vines draped across ancient arches, colonnades, and the landmark spire. */
function DrapedTempleVines({ vines }: { vines: ReadonlyArray<DrapedVineSpec> }) {
  const { geometry, material, texture } = useMemo(() => {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const swayWeights: number[] = [];
    const indices: number[] = [];

    const segs = 14;
    let vBase = 0;

    for (const v of vines) {
      const a = new THREE.Vector3(...v.start);
      const b = new THREE.Vector3(...v.end);
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length() || 1;
      const sideA = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
      if (sideA.lengthSq() < 0.01) sideA.set(1, 0, 0);

      // Build two crossed organic ribbon strips per vine so it has full 3D volume from all camera angles
      for (let strip = 0; strip < 2; strip++) {
        const perp =
          strip === 0
            ? new THREE.Vector3(0, 1, 0)
            : sideA.clone();
        const norm =
          strip === 0
            ? sideA.clone()
            : new THREE.Vector3(0, 1, 0);

        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const sagCurve = 4 * t * (1 - t); // 0 at ends, 1 at center
          const cx = THREE.MathUtils.lerp(a.x, b.x, t);
          const cy = THREE.MathUtils.lerp(a.y, b.y, t) - sagCurve * v.sag;
          const cz = THREE.MathUtils.lerp(a.z, b.z, t);
          const halfW = v.width * (0.72 + 0.35 * Math.sin(t * Math.PI + v.seed));

          for (const s of [-1, 1]) {
            positions.push(
              cx + perp.x * halfW * s,
              cy + perp.y * halfW * s,
              cz + perp.z * halfW * s
            );
            normals.push(norm.x, norm.y, norm.z);
            uvs.push(s === -1 ? 0 : 1, t * Math.max(1.2, len * 0.24));
            swayWeights.push(sagCurve);
          }
        }

        for (let i = 0; i < segs; i++) {
          const r0 = vBase + i * 2;
          indices.push(r0, r0 + 1, r0 + 2, r0 + 1, r0 + 3, r0 + 2);
        }
        vBase += (segs + 1) * 2;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('aSway', new THREE.Float32BufferAttribute(swayWeights, 1));
    geo.setIndex(indices);

    const tex = createHangingVineTexture();
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.36,
      side: THREE.DoubleSide,
      roughness: 0.84,
      metalness: 0.02,
      envMapIntensity: 0.35,
    });
    mat.customProgramCacheKey = () => 'temple_draped_vine_sway_v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = sharedWindUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uWindTime;
          attribute float aSway;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float phaseV = position.x * 0.28 + position.z * 0.24;
          transformed.x += sin(uWindTime * 1.45 + phaseV) * 0.22 * aSway;
          transformed.z += cos(uWindTime * 1.15 + phaseV * 1.2) * 0.16 * aSway;`
        );
    };

    return { geometry: geo, material: mat, texture: tex };
  }, [vines]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      texture.dispose();
    };
  }, [geometry, material, texture]);

  return <mesh geometry={geometry} material={material} receiveShadow />;
}

/**
 * Hero Visual Landmark Centerpiece — The Spiritheart Sanctum Relic & Glowing Ancient Sigil.
 * Slowly levitating jade-turquoise crystal cluster suspended above the temple spire & altar,
 * creating an unmistakable glowing fantasy focal point visible across the entire island.
 */
function SpiritheartLandmarkBeacon() {
  const altarCrystalRef = useRef<THREE.Group>(null);
  const spireCrownRef = useRef<THREE.Group>(null);

  const altarY = useMemo(
    () => getPhotorealGroundHeight(TEMPLE_CENTER.x, TEMPLE_CENTER.z),
    []
  );
  const spireBaseY = useMemo(
    () => getPhotorealGroundHeight(LANDMARK_SPIRE_POS.x, LANDMARK_SPIRE_POS.z),
    []
  );
  const campY = useMemo(
    () => getPhotorealGroundHeight(CAMPFIRE_OUTPOST_POS.x, CAMPFIRE_OUTPOST_POS.z),
    []
  );
  const campLightRef = useRef<THREE.PointLight>(null);

  const sigilMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: sharedWindUniform,
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float ang = atan(p.y, p.x);

          float outerRing = exp(-pow((r - 0.86) * 26.0, 2.0));
          float innerRing = exp(-pow((r - 0.56) * 22.0, 2.0));
          float runes = smoothstep(0.3, 0.85, sin(ang * 12.0 + uTime * 0.55) * 0.5 + 0.5)
                      * smoothstep(0.60, 0.72, r) * (1.0 - smoothstep(0.76, 0.84, r));
          float coreGlow = exp(-r * r * 5.2) * 0.45;
          float pulse = 0.78 + 0.22 * sin(uTime * 1.8);

          vec3 col = mix(vec3(0.18, 0.88, 0.76), vec3(0.68, 0.98, 0.92), outerRing + innerRing);
          float alpha = clamp((outerRing * 0.9 + innerRing * 0.65 + runes * 0.75 + coreGlow) * pulse, 0.0, 1.0)
                      * (1.0 - smoothstep(0.92, 1.0, r));
          gl_FragColor = vec4(col * 1.35, alpha * 0.62);
        }
      `,
    });
  }, []);

  useEffect(() => {
    return () => {
      sigilMaterial.dispose();
    };
  }, [sigilMaterial]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (altarCrystalRef.current) {
      altarCrystalRef.current.rotation.y = t * 0.45;
      altarCrystalRef.current.position.y = altarY + 3.8 + Math.sin(t * 1.4) * 0.32;
    }
    if (spireCrownRef.current) {
      spireCrownRef.current.rotation.y = -t * 0.28;
      spireCrownRef.current.position.y = spireBaseY + 28.4 + Math.sin(t * 1.05 + 1.2) * 0.55;
    }
    if (campLightRef.current) {
      campLightRef.current.intensity = 15 + Math.sin(t * 7.5) * 2.4 + Math.cos(t * 13.2) * 1.1;
    }
  });

  return (
    <group name="spiritheart-landmark">
      {/* Cozy Hunter's Campfire warm flickering glow */}
      <pointLight
        ref={campLightRef}
        position={[CAMPFIRE_OUTPOST_POS.x, campY + 1.8, CAMPFIRE_OUTPOST_POS.z]}
        color="#ff9944"
        intensity={16}
        distance={22}
        decay={1.8}
      />

      {/* Ancient glowing rune sigil inlaid on the sanctuary courtyard floor */}
      <mesh
        position={[TEMPLE_CENTER.x, altarY + 0.14, TEMPLE_CENTER.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={sigilMaterial}
      >
        <planeGeometry args={[12.5, 12.5]} />
      </mesh>

      {/* Levitating courtyard Spiritheart crystal inside the overgrown temple gazebo */}
      <group
        ref={altarCrystalRef}
        position={[TEMPLE_CENTER.x, altarY + 3.8, TEMPLE_CENTER.z]}
      >
        <PlacedGLB url="/models/landmarks/Crystal4.glb" targetHeight={2.6} castShadow={false} />
        <pointLight color="#5ef2d6" intensity={16} distance={26} decay={1.7} />
      </group>

      {/* Towering skyline beacon crystal cluster hovering above the 27m Spiritheart Spire */}
      <group
        ref={spireCrownRef}
        position={[LANDMARK_SPIRE_POS.x, spireBaseY + 28.4, LANDMARK_SPIRE_POS.z]}
      >
        <PlacedGLB
          url="/models/landmarks/Crystal1.glb"
          position={[0, 0, 0]}
          targetHeight={7.8}
          castShadow={false}
        />
        <PlacedGLB
          url="/models/landmarks/Crystal2.glb"
          position={[-3.2, -1.6, 1.8]}
          rotation={[0.28, 0.7, 0.22]}
          targetHeight={4.2}
          castShadow={false}
        />
        <PlacedGLB
          url="/models/landmarks/Crystal4.glb"
          position={[3.0, -1.2, -2.0]}
          rotation={[-0.22, -0.5, -0.26]}
          targetHeight={4.6}
          castShadow={false}
        />
        <pointLight color="#74f9e2" intensity={34} distance={62} decay={1.6} />
      </group>
    </group>
  );
}

/**
 * AncientTempleRuins.tsx
 *
 * Composes the Ancient Overgrown Temple Sanctuary, Spiritheart Sanctum Spire Landmark,
 * Ancient Arched River Bridge, draped jungle vines, and waterfall/shoreline rockwork.
 */
export function AncientTempleRuins({ reducedEffects = false }: AncientTempleRuinsProps) {
  const layout = useMemo(() => getAncientTempleLayout(), []);
  const instancedEntries = useMemo(
    () => Object.entries(layout.instancedByUrl),
    [layout]
  );

  return (
    <group name="ancient-temple-ruins">
      {/* Unique weathered mossy ruin structures & River Bridge */}
      {layout.heroStructures.map((spec, idx) => (
        <MossyRuinStructure
          key={`${spec.url}-${idx}`}
          spec={spec}
          castShadow={!reducedEffects}
        />
      ))}

      {/* Instanced ruin columns, walls, path slabs, mossy boulders, overgrown trees & ferns */}
      {instancedEntries.map(([url, instances]) => {
        const isFoliage =
          url.includes('Tree') ||
          url.includes('Willow') ||
          url.includes('Bush') ||
          url.includes('Plant') ||
          url.includes('Flower');
        return (
          <InstancedGLB
            key={url}
            url={url}
            instances={instances}
            chunkSize={140}
            castShadow={!reducedEffects && !url.includes('Plant') && !url.includes('Flower') && !url.includes('Path')}
            receiveShadow
            stylizedNature
            windSway={
              isFoliage
                ? { amplitude: url.includes('Plant') ? 0.08 : 0.032, speed: 1.35 }
                : undefined
            }
          />
        );
      })}

      {/* Swaying draped jungle vines spanning arches, columns & landmark towers */}
      <DrapedTempleVines vines={layout.vines} />

      {/* Hero Landmark Focal Point — Levitating Spiritheart Sanctum Crystals */}
      <SpiritheartLandmarkBeacon />
    </group>
  );
}

RUIN_PRELOAD_URLS.forEach((url) => useGLTF.preload(url));
