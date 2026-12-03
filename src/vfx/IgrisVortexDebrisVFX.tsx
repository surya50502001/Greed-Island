/**
 * IgrisVortexDebrisVFX.tsx
 *
 * Modular Luminous Anime Magma Vortex + Crater Collapse + Physics Debris System for Igris Wrath:
 *  - 4 twisted, tapered 3D helical flame ribbons + slim inner energy core column, shaded with bright
 *    ufotable-style luminous cel ramps (white-hot -> vivid crimson -> warm gold) and razor-thin ink outlines.
 *  - Fractured ground collapse ring (`InstancedMesh` of angled/sunken stone slabs) + glowing magma fissures.
 *  - Real ballistic rock debris chunks (`InstancedMesh` of faceted rock shards) with velocity, gravity,
 *    angular spin, ground height collision, restitution bounce, friction, and settling.
 */

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { Vec3 } from '../domain/math/vec3';
import { getGroundHeight } from '../world/terrain';
import { attachInkOutline, createSketchedCelMaterial } from '../shaders/cleanSketchedNpr';
import { sharedIgrisFurnaceUniform, sharedIgrisOriginUniform } from './atomicEnvState';
import { createDarkScorchCraterTexture } from './proceduralVfxTextures';

const VORTEX_POOL_SIZE = 3;
const SLABS_PER_CRATER = 24;
const DEBRIS_PER_BLAST = 44;

interface VortexSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  charge01: number;
  waveAccum: number;
  sparkAccum: number;
}

interface CraterSlabState {
  active: boolean;
  baseX: number;
  baseZ: number;
  groundY: number;
  angle: number;
  isInner: boolean;
  targetDrop: number;
  targetTilt: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  yawOffset: number;
}

interface DebrisChunkState {
  active: boolean;
  settled: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  scale: number;
}

export interface IgrisVortexDebrisProps {
  getGroundHeightFn?: (x: number, z: number) => number;
  onPulseShockwave?: (pos: Vec3, colorHex: string, maxRadius: number) => void;
  onEmitSpark?: (pos: Vec3, vx: number, vy: number, vz: number, colorHex: string) => void;
}

export interface IgrisVortexDebrisHandle {
  spawnDetonation: (pos: Vec3, charge01: number) => void;
}

/**
 * Closed, volumetric, tapered 3D helical flame ribbon prism with outward normals
 * so `attachInkOutline` renders a thin crisp anime contour around all edges.
 */
function createHelicalRibbonGeometry(
  armPhase: number,
  baseRadius: number,
  topRadius: number,
  height: number,
  turns: number,
  bladeHalfWidth: number,
  bladeThickness = 0.22,
  segments = 76
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const theta = armPhase + t * Math.PI * 2 * turns;
    const r = THREE.MathUtils.lerp(baseRadius, topRadius, Math.pow(t, 0.85));
    const y = t * height;

    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const cx = cos * r;
    const cz = sin * r;

    const taper = Math.max(0.025, Math.pow(Math.sin(t * Math.PI), 0.72));
    const hw = bladeHalfWidth * taper;
    const ht = Math.max(0.02, hw * bladeThickness);

    const wx = cos * 0.52;
    const wy = 0.85;
    const wz = sin * 0.52;
    const nx = cos * 0.85;
    const ny = -0.52;
    const nz = sin * 0.85;

    const ringPts: Array<[number, number, number, number]> = [
      [cx + nx * ht, y + ny * ht, cz + nz * ht, 0.5],
      [cx + wx * hw, y + wy * hw, cz + wz * hw, 0.0],
      [cx - nx * ht, y - ny * ht, cz - nz * ht, 0.5],
      [cx - wx * hw, y - wy * hw, cz - wz * hw, 1.0],
      [cx + nx * ht, y + ny * ht, cz + nz * ht, 0.5],
    ];

    for (const [px, py, pz, vCoord] of ringPts) {
      positions.push(px, py, pz);
      uvs.push(t, vCoord);
    }

    if (i < segments) {
      const a = i * 5;
      const b = (i + 1) * 5;
      for (let k = 0; k < 4; k++) {
        indices.push(a + k, a + k + 1, b + k);
        indices.push(a + k + 1, b + k + 1, b + k);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Slim central Lathe energy core spire (leaves plenty of negative space around the target). */
function createInnerCoreSpireGeometry(
  baseRadius = 0.62,
  waistRadius = 0.34,
  topRadius = 0.92,
  height = 24.0
): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = t * height;
    const r =
      t < 0.22
        ? THREE.MathUtils.lerp(baseRadius, waistRadius, t / 0.22)
        : THREE.MathUtils.lerp(waistRadius, topRadius, Math.pow((t - 0.22) / 0.78, 1.4));
    pts.push(new THREE.Vector2(Math.max(0.08, r), y));
  }
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.computeVertexNormals();
  return geo;
}

/** Faceted irregular stone slab for collapsed crater tiles. */
function createCraterSlabGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(1.75, 0.36, 1.45, 2, 1, 2).toNonIndexed();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const bevel = 1.0 - (vy > 0 ? 0.14 : 0.04);
    const jag = 1.0 + 0.14 * Math.sin(vx * 3.1 + vz * 2.7);
    pos.setXYZ(i, vx * bevel * jag, vy, vz * bevel * jag);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Faceted basalt/obsidian rock chunk geometry for ballistic debris InstancedMesh. */
function createDebrisRockGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.42, 0).toNonIndexed();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const warp = 0.78 + 0.28 * Math.sin(vx * 6.1 + vy * 4.3 - vz * 5.2);
    pos.setXYZ(i, vx * warp * 1.18, vy * warp * 0.85, vz * warp * 1.05);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Instanced 3-band anime cel + thin dark ink rim material for slabs & rock debris. */
function createInstancedCelRockMaterial(
  highlightHex: string,
  midtoneHex: string,
  shadowHex: string,
  rimEmberStrength = 0.35
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: false,
    depthWrite: true,
    toneMapped: false,
    uniforms: {
      uLightDir: { value: new THREE.Vector3(0.55, 0.82, 0.38).normalize() },
      uHighlight: { value: new THREE.Color(highlightHex) },
      uMidtone: { value: new THREE.Color(midtoneHex) },
      uShadow: { value: new THREE.Color(shadowHex) },
      uEmberRim: { value: new THREE.Color('#ff5a1f') },
      uEmberStrength: { value: rimEmberStrength },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        mat4 instMat = mat4(1.0);
        #ifdef USE_INSTANCING
          instMat = instanceMatrix;
        #endif
        vec4 worldPos = modelMatrix * instMat * vec4(position, 1.0);
        mat3 normalMat = mat3(modelMatrix) * mat3(instMat);
        vWorldNormal = normalize(normalMat * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uLightDir;
      uniform vec3 uHighlight;
      uniform vec3 uMidtone;
      uniform vec3 uShadow;
      uniform vec3 uEmberRim;
      uniform float uEmberStrength;

      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);
        float lit = dot(N, normalize(uLightDir)) * 0.5 + 0.5;
        float ndotv = abs(dot(N, V));

        vec3 col;
        if (lit > 0.68) {
          col = uHighlight;
        } else if (lit > 0.34) {
          col = uMidtone;
        } else {
          col = uShadow;
        }

        // Thin dark anime ink silhouette contour + warm underside magma glow
        if (ndotv < 0.22) {
          col = vec3(0.06, 0.04, 0.05);
        } else if (N.y < 0.15) {
          col += uEmberRim * uEmberStrength * (0.4 + 0.6 * (1.0 - max(0.0, N.y)));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/** Sunken magma fissure floor disc inside the collapsed crater. */
function createMagmaFissureMaterial(scorchTex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uScorchMap: { value: scorchTex },
      uTime: { value: 0 },
      uOpacity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uScorchMap;
      uniform float uTime;
      uniform float uOpacity;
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
        vec4 tex = texture2D(uScorchMap, vUv);
        vec2 d = vUv - vec2(0.5);
        float r = length(d) * 2.0;
        if (r > 1.0) discard;

        float n1 = vnoise(d * 26.0 + uTime * 0.20);
        float n2 = vnoise(d * 54.0 - uTime * 0.42);
        float radialEdge = 1.0 - smoothstep(0.42, 0.94, r + (n1 - 0.5) * 0.18);
        float magmaCrack = smoothstep(0.76, 0.92, 1.0 - abs(n1 - n2) * 3.6) * radialEdge;
        float corePool = exp(-r * r * 5.2);

        vec3 ash = vec3(0.08, 0.04, 0.04);
        vec3 crimson = vec3(1.15, 0.18, 0.03);
        vec3 gold = vec3(1.85, 1.05, 0.25);

        vec3 col = mix(ash, crimson, clamp(magmaCrack * 1.2 + corePool * 0.7, 0.0, 1.0));
        col = mix(col, gold, clamp(pow(magmaCrack, 1.8) + corePool * 0.55, 0.0, 1.0));

        float alpha = clamp((radialEdge * 0.72 + tex.a * 0.28 + magmaCrack * 0.45) * (1.0 - smoothstep(0.80, 1.0, r)) * uOpacity, 0.0, 0.92);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

export const IgrisVortexDebrisVFX = forwardRef<IgrisVortexDebrisHandle, IgrisVortexDebrisProps>(
  ({ getGroundHeightFn = getGroundHeight, onPulseShockwave, onEmitSpark }, ref) => {
    const groundFnRef = useRef(getGroundHeightFn);
    groundFnRef.current = getGroundHeightFn;
    const onShockRef = useRef(onPulseShockwave);
    onShockRef.current = onPulseShockwave;
    const onSparkRef = useRef(onEmitSpark);
    onSparkRef.current = onEmitSpark;

    const slotsRef = useRef<VortexSlot[]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () => ({
        active: false,
        life: 0,
        maxLife: 12.2,
        pos: new THREE.Vector3(),
        charge01: 1,
        waveAccum: 0,
        sparkAccum: 0,
      }))
    );

    const slabsRef = useRef<CraterSlabState[][]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () =>
        Array.from({ length: SLABS_PER_CRATER }, () => ({
          active: false,
          baseX: 0,
          baseZ: 0,
          groundY: 0,
          angle: 0,
          isInner: true,
          targetDrop: 0.6,
          targetTilt: 0.4,
          scaleX: 1,
          scaleY: 1,
          scaleZ: 1,
          yawOffset: 0,
        }))
      )
    );

    const debrisRef = useRef<DebrisChunkState[][]>(
      Array.from({ length: VORTEX_POOL_SIZE }, () =>
        Array.from({ length: DEBRIS_PER_BLAST }, () => ({
          active: false,
          settled: false,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          rot: new THREE.Euler(),
          spin: new THREE.Vector3(),
          scale: 1,
        }))
      )
    );

    const vortexGroupRefs = useRef<Array<THREE.Group | null>>([]);
    const ribbonMeshRefs = useRef<Array<Array<THREE.Mesh | null>>>(
      Array.from({ length: VORTEX_POOL_SIZE }, () => [null, null, null, null])
    );
    const coreMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const fissureMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
    const slabInstancedRef = useRef<THREE.InstancedMesh | null>(null);
    const debrisInstancedRef = useRef<THREE.InstancedMesh | null>(null);

    const _dummy = useMemo(() => new THREE.Object3D(), []);

    const {
      ribbonGeos,
      ribbonMaterials,
      coreGeo,
      coreMaterials,
      scorchTex,
      fissureGeo,
      fissureMaterials,
      slabGeo,
      slabMat,
      debrisGeo,
      debrisMat,
    } = useMemo(() => {
      // 4 twisted, tapered 3D helical flame ribbons with open negative space
      const rGeos = [
        createHelicalRibbonGeometry(0, 1.45, 2.95, 22.5, 2.35, 0.72, 0.22, 76),
        createHelicalRibbonGeometry(Math.PI * 0.5, 1.80, 3.45, 24.5, 2.75, 0.68, 0.20, 76),
        createHelicalRibbonGeometry(Math.PI, 1.15, 2.50, 20.5, 3.05, 0.62, 0.20, 76),
        createHelicalRibbonGeometry(Math.PI * 1.5, 2.10, 3.85, 18.0, 2.15, 0.64, 0.20, 76),
      ];

      const rMats = Array.from({ length: VORTEX_POOL_SIZE }, () => [
        createSketchedCelMaterial({
          highlightColor: '#ffffff',
          midtoneColor: '#ff3b1f',
          shadowColor: '#b91c1c',
          inkHatchColor: '#7f1d1d',
          shadowThreshold: 0.16,
          hatchScale: 0.36,
          hatchThickness: 0.10,
          useNoiseCutout: true,
          taperRibbonV: true,
          cutoutThreshold: 0.34,
          noiseScale: [11, 2.2],
          scrollSpeed: [-2.8, 0.25],
          coreBias: 0.22,
          emissiveBoost: 1.32,
          side: THREE.FrontSide,
        }),
        createSketchedCelMaterial({
          highlightColor: '#fef08a',
          midtoneColor: '#ef4444',
          shadowColor: '#991b1b',
          inkHatchColor: '#7f1d1d',
          shadowThreshold: 0.16,
          hatchScale: 0.36,
          hatchThickness: 0.10,
          useNoiseCutout: true,
          taperRibbonV: true,
          cutoutThreshold: 0.35,
          noiseScale: [10, 2.2],
          scrollSpeed: [-3.2, -0.25],
          coreBias: 0.20,
          emissiveBoost: 1.28,
          side: THREE.FrontSide,
        }),
        createSketchedCelMaterial({
          highlightColor: '#fffbeb',
          midtoneColor: '#f97316',
          shadowColor: '#b91c1c',
          inkHatchColor: '#7f1d1d',
          shadowThreshold: 0.16,
          hatchScale: 0.36,
          hatchThickness: 0.10,
          useNoiseCutout: true,
          taperRibbonV: true,
          cutoutThreshold: 0.36,
          noiseScale: [12, 2.3],
          scrollSpeed: [-3.6, 0.35],
          coreBias: 0.18,
          emissiveBoost: 1.26,
          side: THREE.FrontSide,
        }),
        createSketchedCelMaterial({
          highlightColor: '#fef08a',
          midtoneColor: '#dc2626',
          shadowColor: '#991b1b',
          inkHatchColor: '#7f1d1d',
          shadowThreshold: 0.16,
          hatchScale: 0.36,
          hatchThickness: 0.10,
          useNoiseCutout: true,
          taperRibbonV: true,
          cutoutThreshold: 0.37,
          noiseScale: [10, 2.1],
          scrollSpeed: [-2.5, -0.35],
          coreBias: 0.16,
          emissiveBoost: 1.24,
          side: THREE.FrontSide,
        }),
      ]);

      // Slim central white-gold -> crimson inner energy core column
      const cGeo = createInnerCoreSpireGeometry(0.64, 0.34, 0.94, 24.5);
      const cMats = Array.from({ length: VORTEX_POOL_SIZE }, () =>
        createSketchedCelMaterial({
          highlightColor: '#ffffff',
          midtoneColor: '#fde047',
          shadowColor: '#ff4d1f',
          inkHatchColor: '#b91c1c',
          shadowThreshold: 0.18,
          hatchThickness: 0.08,
          useNoiseCutout: true,
          taperRibbonV: false,
          cutoutThreshold: 0.24,
          noiseScale: [14, 1.4],
          scrollSpeed: [0, -5.2],
          coreBias: 0.28,
          emissiveBoost: 1.42,
          side: THREE.FrontSide,
        })
      );

      const sTex = createDarkScorchCraterTexture(1024);
      const fGeo = new THREE.CircleGeometry(1, 48);
      const fMats = Array.from({ length: VORTEX_POOL_SIZE }, () =>
        createMagmaFissureMaterial(sTex)
      );

      const slGeo = createCraterSlabGeometry();
      const slMat = createInstancedCelRockMaterial('#64748b', '#334155', '#1e293b', 0.42);
      const dbGeo = createDebrisRockGeometry();
      const dbMat = createInstancedCelRockMaterial('#94a3b8', '#475569', '#1e293b', 0.28);

      return {
        ribbonGeos: rGeos,
        ribbonMaterials: rMats,
        coreGeo: cGeo,
        coreMaterials: cMats,
        scorchTex: sTex,
        fissureGeo: fGeo,
        fissureMaterials: fMats,
        slabGeo: slGeo,
        slabMat: slMat,
        debrisGeo: dbGeo,
        debrisMat: dbMat,
      };
    }, []);

    // Attach crisp thin ink contours onto all 4 helical ribbons & core spire and clean up on unmount
    useEffect(() => {
      const outlineMats: THREE.Material[] = [];
      for (const slotArms of ribbonMeshRefs.current) {
        for (const m of slotArms) {
          if (m) {
            const om = attachInkOutline(m, 0.020, '#1c0707');
            if (om.material instanceof THREE.Material) outlineMats.push(om.material);
          }
        }
      }
      for (const cm of coreMeshRefs.current) {
        if (cm) {
          const om = attachInkOutline(cm, 0.016, '#2e0707');
          if (om.material instanceof THREE.Material) outlineMats.push(om.material);
        }
      }

      return () => {
        for (const om of outlineMats) om.dispose();
        for (const g of ribbonGeos) g.dispose();
        for (const sMats of ribbonMaterials) {
          for (const m of sMats) m.dispose();
        }
        coreGeo.dispose();
        for (const m of coreMaterials) m.dispose();
        scorchTex.dispose();
        fissureGeo.dispose();
        for (const m of fissureMaterials) m.dispose();
        slabGeo.dispose();
        slabMat.dispose();
        debrisGeo.dispose();
        debrisMat.dispose();
      };
    }, [
      ribbonGeos,
      ribbonMaterials,
      coreGeo,
      coreMaterials,
      scorchTex,
      fissureGeo,
      fissureMaterials,
      slabGeo,
      slabMat,
      debrisGeo,
      debrisMat,
    ]);

    useImperativeHandle(
      ref,
      () => ({
        spawnDetonation(pos, charge01) {
          const c = Math.max(0, Math.min(1, charge01));
          const getY = groundFnRef.current;
          const blastY = getY(pos.x, pos.z);

          let slotIdx = slotsRef.current.findIndex((s) => !s.active);
          if (slotIdx < 0) slotIdx = 0;

          const slot = slotsRef.current[slotIdx];
          slot.active = true;
          slot.maxLife = 12.2 + c * 2.2;
          slot.life = slot.maxLife;
          slot.pos.set(pos.x, blastY, pos.z);
          slot.charge01 = c;
          slot.waveAccum = 0;
          slot.sparkAccum = 0;

          // Seed fractured ground collapse slabs (inner sunken inward-tilting ring + outer buckled rim)
          const slabPool = slabsRef.current[slotIdx];
          for (let s = 0; s < SLABS_PER_CRATER; s++) {
            const isInner = s < 12;
            const ringIdx = isInner ? s : s - 12;
            const ang = (ringIdx / 12) * Math.PI * 2 + (isInner ? 0.14 : 0.29) + (Math.random() - 0.5) * 0.16;
            const rad = isInner ? 2.4 + Math.random() * 1.9 : 4.8 + Math.random() * 2.8;
            const sx = pos.x + Math.cos(ang) * rad;
            const sz = pos.z + Math.sin(ang) * rad;
            const st = slabPool[s];
            st.active = true;
            st.baseX = sx;
            st.baseZ = sz;
            st.groundY = getY(sx, sz);
            st.angle = ang;
            st.isInner = isInner;
            st.targetDrop = isInner ? 0.42 + Math.random() * 0.42 : -(0.16 + Math.random() * 0.24);
            st.targetTilt = isInner ? -(0.38 + Math.random() * 0.28) : 0.22 + Math.random() * 0.24;
            st.scaleX = (isInner ? 1.05 : 1.35) + Math.random() * 0.45;
            st.scaleY = 0.85 + Math.random() * 0.55;
            st.scaleZ = 1.0 + Math.random() * 0.5;
            st.yawOffset = (Math.random() - 0.5) * 0.4;
          }

          // Spawn ballistic faceted rock debris chunks erupting outward & bouncing back onto terrain
          const debrisPool = debrisRef.current[slotIdx];
          for (let d = 0; d < DEBRIS_PER_BLAST; d++) {
            const ang = (d / DEBRIS_PER_BLAST) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
            const startR = 0.9 + Math.random() * 4.4;
            const dx = pos.x + Math.cos(ang) * startR;
            const dz = pos.z + Math.sin(ang) * startR;
            const upSpeed = (10.5 + Math.random() * 13.5) * (0.72 + c * 0.45);
            const outSpeed = (3.8 + Math.random() * 9.5) * (0.75 + c * 0.4);
            const ch = debrisPool[d];
            ch.active = true;
            ch.settled = false;
            ch.pos.set(dx, getY(dx, dz) + 0.25 + Math.random() * 0.9, dz);
            ch.vel.set(Math.cos(ang) * outSpeed, upSpeed, Math.sin(ang) * outSpeed);
            ch.rot.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
            ch.spin.set(
              (Math.random() - 0.5) * 14,
              (Math.random() - 0.5) * 14,
              (Math.random() - 0.5) * 14
            );
            ch.scale = 0.55 + Math.random() * 1.05;
          }
        },
      }),
      []
    );

    useFrame(({ clock }, delta) => {
      const dt = Math.min(delta, 0.05);
      const tNow = clock.getElapsedTime();
      const getY = groundFnRef.current;

      let maxInferno = 0;
      let maxFlash = 0;
      let maxWaveRad = -1;
      let slabWriteIdx = 0;
      let debrisWriteIdx = 0;

      const slabMesh = slabInstancedRef.current;
      const debrisMesh = debrisInstancedRef.current;

      for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
        const slot = slotsRef.current[i];
        const grp = vortexGroupRefs.current[i];
        const fissureMesh = fissureMeshRefs.current[i];

        if (!slot.active) {
          if (grp) grp.visible = false;
          if (fissureMesh) fissureMesh.visible = false;
          continue;
        }

        slot.life -= dt;
        if (slot.life <= 0) {
          slot.active = false;
          if (grp) grp.visible = false;
          if (fissureMesh) fissureMesh.visible = false;
          for (const st of slabsRef.current[i]) st.active = false;
          for (const ch of debrisRef.current[i]) ch.active = false;
          continue;
        }

        const p = 1 - slot.life / slot.maxLife;
        const rise = Math.min(1, p * 9.5);
        const fadeOut = p < 0.82 ? 1.0 : Math.pow(Math.max(0, 1 - (p - 0.82) / 0.18), 1.35);

        if (grp) {
          grp.visible = true;
          grp.position.copy(slot.pos);
          const radScale = (0.9 + slot.charge01 * 0.35) * (0.45 + rise * 0.55);
          const heightScale = (0.92 + slot.charge01 * 0.22) * (0.28 + rise * 0.72);
          grp.scale.set(radScale, heightScale, radScale);

          const arms = ribbonMeshRefs.current[i];
          const armMats = ribbonMaterials[i];
          for (let a = 0; a < 4; a++) {
            const am = arms[a];
            const amt = armMats[a];
            if (am) am.rotation.y += dt * (4.2 + a * 0.85);
            if (amt) {
              amt.uniforms.uTime.value = tNow;
              amt.uniforms.uProgress.value = p;
              amt.uniforms.uOpacity.value = Math.min(1, p * 14) * fadeOut;
            }
          }

          const coreMesh = coreMeshRefs.current[i];
          const coreMat = coreMaterials[i];
          if (coreMesh) {
            coreMesh.rotation.y -= dt * 6.5;
          }
          if (coreMat) {
            coreMat.uniforms.uTime.value = tNow;
            coreMat.uniforms.uProgress.value = p;
            coreMat.uniforms.uOpacity.value = Math.min(1, p * 16) * fadeOut;
          }
        }

        if (fissureMesh) {
          fissureMesh.visible = true;
          fissureMesh.position.set(slot.pos.x, slot.pos.y + 0.06, slot.pos.z);
          const fissureRad = (7.8 + slot.charge01 * 2.8) * (0.35 + Math.min(1, p * 8) * 0.65);
          fissureMesh.scale.setScalar(fissureRad);
          const fm = fissureMaterials[i];
          fm.uniforms.uTime.value = tNow;
          fm.uniforms.uOpacity.value = Math.min(1, p * 14) * fadeOut;
        }

        // Update collapsed crater slabs (depressing & tilting on impact)
        const collapseT = Math.min(1, p * 18.0);
        const slabSettleScale = p < 0.85 ? 1.0 : Math.max(0.001, 1 - (p - 0.85) / 0.15);
        for (const st of slabsRef.current[i]) {
          if (!st.active || !slabMesh) continue;
          _dummy.position.set(
            st.baseX,
            st.groundY - st.targetDrop * collapseT * slabSettleScale + 0.08 * slabSettleScale,
            st.baseZ
          );
          _dummy.rotation.set(0, -st.angle + st.yawOffset, 0, 'YXZ');
          _dummy.rotateZ(st.targetTilt * collapseT);
          _dummy.scale.set(
            st.scaleX * slabSettleScale,
            st.scaleY * slabSettleScale,
            st.scaleZ * slabSettleScale
          );
          _dummy.updateMatrix();
          slabMesh.setMatrixAt(slabWriteIdx++, _dummy.matrix);
        }

        // Real ballistic physics update on rock debris chunks (gravity, bounce, friction, settle)
        const debrisShrink = p < 0.86 ? 1.0 : Math.max(0.001, 1 - (p - 0.86) / 0.14);
        for (const ch of debrisRef.current[i]) {
          if (!ch.active || !debrisMesh) continue;
          if (!ch.settled) {
            ch.vel.y -= 25.0 * dt;
            ch.pos.addScaledVector(ch.vel, dt);
            ch.rot.x += ch.spin.x * dt;
            ch.rot.y += ch.spin.y * dt;
            ch.rot.z += ch.spin.z * dt;

            const groundSurface = getY(ch.pos.x, ch.pos.z) + ch.scale * 0.22;
            if (ch.pos.y <= groundSurface) {
              ch.pos.y = groundSurface;
              if (Math.abs(ch.vel.y) > 0.85) {
                ch.vel.y = Math.abs(ch.vel.y) * 0.42;
                ch.vel.x *= 0.65;
                ch.vel.z *= 0.65;
                ch.spin.multiplyScalar(0.68);
              } else {
                ch.vel.set(0, 0, 0);
                ch.spin.set(0, 0, 0);
                ch.settled = true;
              }
            }
          }

          _dummy.position.copy(ch.pos);
          _dummy.rotation.copy(ch.rot);
          _dummy.scale.setScalar(ch.scale * debrisShrink);
          _dummy.updateMatrix();
          debrisMesh.setMatrixAt(debrisWriteIdx++, _dummy.matrix);
        }

        const infernoVal = Math.min(1, p * 16) * fadeOut;
        if (infernoVal > maxInferno) {
          maxInferno = infernoVal;
          maxWaveRad = p * 260;
          sharedIgrisOriginUniform.value.copy(slot.pos);
        }
        const flashVal = p < 0.08 ? Math.sin((p / 0.08) * Math.PI) : 0;
        if (flashVal > maxFlash) maxFlash = flashVal;

        slot.waveAccum += dt;
        if (slot.waveAccum >= 0.95 && p < 0.78) {
          slot.waveAccum -= 0.95;
          onShockRef.current?.(slot.pos, p < 0.35 ? '#fef08a' : '#ef4444', 14.5);
        }

        slot.sparkAccum += dt;
        if (slot.sparkAccum >= 0.036) {
          slot.sparkAccum -= 0.036;
          const ang = Math.random() * Math.PI * 2;
          const rr = 0.8 + Math.random() * 3.8;
          onSparkRef.current?.(
            {
              x: slot.pos.x + Math.cos(ang) * rr,
              y: slot.pos.y + 0.5 + Math.random() * 8.0,
              z: slot.pos.z + Math.sin(ang) * rr,
            },
            Math.cos(ang) * 3.2,
            9.0 + Math.random() * 10.0,
            Math.sin(ang) * 3.2,
            Math.random() > 0.35 ? '#fb923c' : '#fef08a'
          );
        }
      }

      if (slabMesh) {
        slabMesh.count = slabWriteIdx;
        if (slabWriteIdx > 0) slabMesh.instanceMatrix.needsUpdate = true;
      }
      if (debrisMesh) {
        debrisMesh.count = debrisWriteIdx;
        if (debrisWriteIdx > 0) debrisMesh.instanceMatrix.needsUpdate = true;
      }

      if (maxInferno > 0.001) {
        sharedIgrisFurnaceUniform.value.x = maxWaveRad;
        sharedIgrisFurnaceUniform.value.y = maxInferno;
        sharedIgrisFurnaceUniform.value.w = maxFlash;
      } else {
        sharedIgrisFurnaceUniform.value.x = -1;
        sharedIgrisFurnaceUniform.value.y = THREE.MathUtils.lerp(
          sharedIgrisFurnaceUniform.value.y,
          0,
          Math.min(1, dt * 6.0)
        );
        sharedIgrisFurnaceUniform.value.w = THREE.MathUtils.lerp(
          sharedIgrisFurnaceUniform.value.w,
          0,
          Math.min(1, dt * 10.0)
        );
      }
    });

    return (
      <group>
        {/* Pooled 4-Ribbon Luminous Helical Magma Vortex + Slim Energy Core Spire */}
        {Array.from({ length: VORTEX_POOL_SIZE }).map((_, i) => (
          <group
            key={`igris-vortex-${i}`}
            ref={(el) => {
              vortexGroupRefs.current[i] = el;
            }}
            visible={false}
          >
            {[0, 1, 2, 3].map((arm) => (
              <mesh
                key={`igris-ribbon-${i}-${arm}`}
                ref={(el) => {
                  ribbonMeshRefs.current[i][arm] = el;
                }}
                geometry={ribbonGeos[arm]}
                material={ribbonMaterials[i][arm]}
                frustumCulled={false}
              />
            ))}
            <mesh
              ref={(el) => {
                coreMeshRefs.current[i] = el;
              }}
              geometry={coreGeo}
              material={coreMaterials[i]}
              frustumCulled={false}
            />
          </group>
        ))}

        {/* Pooled Sunken Magma Fissure Seals inside Collapsed Crater */}
        {Array.from({ length: VORTEX_POOL_SIZE }).map((_, i) => (
          <mesh
            key={`igris-fissure-${i}`}
            ref={(el) => {
              fissureMeshRefs.current[i] = el;
            }}
            geometry={fissureGeo}
            material={fissureMaterials[i]}
            rotation={[-Math.PI / 2, 0, 0]}
            visible={false}
            frustumCulled={false}
          />
        ))}

        {/* Batched InstancedMesh for Tilted/Collapsed Crater Ground Slabs */}
        <instancedMesh
          ref={slabInstancedRef}
          args={[slabGeo, slabMat, VORTEX_POOL_SIZE * SLABS_PER_CRATER]}
          count={0}
          frustumCulled={false}
        />

        {/* Batched InstancedMesh for Ballistic Physics-Driven Rock Debris Chunks */}
        <instancedMesh
          ref={debrisInstancedRef}
          args={[debrisGeo, debrisMat, VORTEX_POOL_SIZE * DEBRIS_PER_BLAST]}
          count={0}
          frustumCulled={false}
        />
      </group>
    );
  }
);

IgrisVortexDebrisVFX.displayName = 'IgrisVortexDebrisVFX';

