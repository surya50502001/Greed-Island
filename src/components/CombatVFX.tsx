import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getGroundHeight } from '../world/terrain';
import { Vec3 } from '../domain/math/vec3';

export interface CombatVFXHandle {
  spawnHitImpact: (
    pos: Vec3,
    dirX: number,
    dirZ: number,
    colorHex: string,
    isFinisher: boolean
  ) => void;
  spawnSlashSpark: (
    pos: Vec3,
    velDirX: number,
    velDirY: number,
    velDirZ: number,
    colorHex?: string
  ) => void;
  spawnDeathShatter: (pos: Vec3) => void;
  spawnFinisherShockwave: (pos: Vec3) => void;
  spawnShockwave: (pos: Vec3, colorHex?: string, maxRadius?: number) => void;
}

interface SparkSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  color: THREE.Color;
  scale: number;
  gravity: number;
}

interface BurstSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  color: THREE.Color;
  maxScale: number;
}

interface ShockwaveSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  color: THREE.Color;
  maxRadius: number;
}

const SPARK_POOL_SIZE = 64;
const BURST_POOL_SIZE = 8;
const SHOCKWAVE_POOL_SIZE = 4;

/**
 * Builds a tapered anime crescent blade-arc geometry with UVs (u = arc 0..1, v = inner 0..outer 1).
 */
export function createCrescentArcGeometry(
  innerRadius: number,
  maxWidth: number,
  arcAngle: number,
  segments = 36
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const startAngle = -arcAngle * 0.5;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = startAngle + t * arcAngle;
    const taper = Math.pow(Math.max(Math.sin(t * Math.PI), 0.0), 0.75);
    const rIn = innerRadius + (1 - taper) * maxWidth * 0.28;
    const rOut = innerRadius + taper * maxWidth;

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    positions.push(cos * rIn, sin * rIn, 0);
    positions.push(cos * rOut, sin * rOut, 0);
    uvs.push(t, 0);
    uvs.push(t, 1);

    if (i < segments) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Custom GLSL anime blade-slash shader with white-hot cutting edge,
 * gradient energy tail, and sweeping speed streaks.
 */
export function createAnimeSlashMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColorCore: { value: new THREE.Color('#ffffff') },
      uColorEdge: { value: new THREE.Color('#38bdf8') },
      uOpacity: { value: 0.9 },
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
      uniform vec3 uColorCore;
      uniform vec3 uColorEdge;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        float arcMask = pow(max(sin(vUv.x * 3.14159265), 0.0), 0.65);
        float edgeGlow = clamp(smoothstep(0.55, 0.96, vUv.y), 0.0, 1.0);
        float innerFade = smoothstep(0.0, 0.35, vUv.y);
        float outerSoft = 1.0 - smoothstep(0.94, 1.0, vUv.y);
        float streaks = 0.72 + 0.28 * sin(vUv.y * 24.0 - vUv.x * 10.0 + uTime * 22.0);
        float alpha = clamp(arcMask * innerFade * outerSoft * streaks * uOpacity, 0.0, 1.0);
        vec3 col = mix(uColorEdge, uColorCore, pow(edgeGlow, 1.4));
        gl_FragColor = vec4(max(col * 1.35, vec3(0.0)), alpha);
      }
    `,
  });
}

/** Soft billboarded HDR 4-point cross-flare + radial starburst impact material. */
function createStarburstMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#fef08a') },
      uOpacity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float core = exp(-r * r * 14.0);
        float halo = exp(-r * r * 3.8) * 0.65;
        float crossH = exp(-abs(p.y) * 18.0) * exp(-abs(p.x) * 2.6);
        float crossV = exp(-abs(p.x) * 18.0) * exp(-abs(p.y) * 2.6);
        float diag = exp(-abs(p.x - p.y) * 22.0) * exp(-r * 3.5) * 0.45
                   + exp(-abs(p.x + p.y) * 22.0) * exp(-r * 3.5) * 0.45;
        float edgeMask = 1.0 - smoothstep(0.65, 1.0, r);
        float intensity = clamp((core * 1.6 + halo + crossH + crossV + diag) * edgeMask, 0.0, 2.5);
        vec3 col = mix(uColor, vec3(1.0, 1.0, 0.98), clamp(core * 0.9, 0.0, 1.0)) * 2.6;
        gl_FragColor = vec4(max(col, vec3(0.0)), clamp(intensity * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

export const CombatVFX = forwardRef<CombatVFXHandle>((_, ref) => {
  const sparkMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const burstMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const shockwaveGroupRefs = useRef<Array<THREE.Group | null>>([]);

  const sparksRef = useRef<SparkSlot[]>(
    Array.from({ length: SPARK_POOL_SIZE }, () => ({
      active: false,
      life: 0,
      maxLife: 0.28,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      color: new THREE.Color('#67e8f9'),
      scale: 1,
      gravity: 18,
    }))
  );

  const burstsRef = useRef<BurstSlot[]>(
    Array.from({ length: BURST_POOL_SIZE }, () => ({
      active: false,
      life: 0,
      maxLife: 0.22,
      pos: new THREE.Vector3(),
      color: new THREE.Color('#fef08a'),
      maxScale: 1.8,
    }))
  );

  const shockwavesRef = useRef<ShockwaveSlot[]>(
    Array.from({ length: SHOCKWAVE_POOL_SIZE }, () => ({
      active: false,
      life: 0,
      maxLife: 0.5,
      pos: new THREE.Vector3(),
      color: new THREE.Color('#fde047'),
      maxRadius: 4.4,
    }))
  );

  const {
    sparkGeo,
    burstGeo,
    burstMaterials,
    shockRingGeo,
    shockDiscGeo,
    shockPillarGeo,
  } = useMemo(() => {
    const sg = new THREE.OctahedronGeometry(0.08, 0);
    sg.scale(0.38, 2.4, 0.38);
    const bg = new THREE.PlaneGeometry(1.4, 1.4);
    const bmats = Array.from({ length: BURST_POOL_SIZE }, () => createStarburstMaterial());
    const srg = new THREE.RingGeometry(0.65, 1.0, 40);
    const sdg = new THREE.CircleGeometry(0.95, 36);
    const spg = new THREE.CylinderGeometry(0.18, 0.55, 2.6, 16, 1, true);
    spg.translate(0, 1.3, 0);
    return {
      sparkGeo: sg,
      burstGeo: bg,
      burstMaterials: bmats,
      shockRingGeo: srg,
      shockDiscGeo: sdg,
      shockPillarGeo: spg,
    };
  }, []);

  useEffect(() => {
    return () => {
      sparkGeo.dispose();
      burstGeo.dispose();
      for (const m of burstMaterials) m.dispose();
      shockRingGeo.dispose();
      shockDiscGeo.dispose();
      shockPillarGeo.dispose();
    };
  }, [sparkGeo, burstGeo, burstMaterials, shockRingGeo, shockDiscGeo, shockPillarGeo]);

  useImperativeHandle(ref, () => ({
    spawnHitImpact(pos, dirX, dirZ, colorHex, isFinisher) {
      const count = isFinisher ? 20 : 12;
      let spawned = 0;
      for (const slot of sparksRef.current) {
        if (slot.active) continue;
        slot.active = true;
        slot.maxLife = isFinisher ? 0.38 : 0.28;
        slot.life = slot.maxLife;
        slot.gravity = 18;
        slot.pos.set(pos.x, pos.y + 0.78 + (Math.random() - 0.5) * 0.45, pos.z);
        const spread = (Math.random() - 0.5) * 2.4;
        const speed = (isFinisher ? 11.5 : 8.2) + Math.random() * 5.0;
        slot.vel.set(
          (dirX + spread * 0.7) * speed,
          3.2 + Math.random() * (isFinisher ? 5.8 : 3.8),
          (dirZ + spread * 0.7) * speed
        );
        slot.color.set(spawned % 3 === 0 ? '#fef9c3' : colorHex);
        slot.scale = isFinisher ? 1.55 : 1.1;
        spawned++;
        if (spawned >= count) break;
      }

      for (const burst of burstsRef.current) {
        if (burst.active) continue;
        burst.active = true;
        burst.maxLife = isFinisher ? 0.30 : 0.22;
        burst.life = burst.maxLife;
        burst.pos.set(pos.x, pos.y + 0.88, pos.z);
        burst.color.set(isFinisher ? '#fef08a' : colorHex);
        burst.maxScale = isFinisher ? 2.8 : 1.9;
        break;
      }
    },

    spawnSlashSpark(pos, velDirX, velDirY, velDirZ, colorHex = '#67e8f9') {
      let spawned = 0;
      for (const slot of sparksRef.current) {
        if (slot.active) continue;
        slot.active = true;
        slot.maxLife = 0.22 + Math.random() * 0.14;
        slot.life = slot.maxLife;
        slot.gravity = 9;
        slot.pos.set(
          pos.x + (Math.random() - 0.5) * 0.14,
          pos.y + (Math.random() - 0.5) * 0.14,
          pos.z + (Math.random() - 0.5) * 0.14
        );
        slot.vel.set(
          velDirX * 2.5 + (Math.random() - 0.5) * 3.4,
          velDirY * 2.5 + 1.2 + Math.random() * 2.4,
          velDirZ * 2.5 + (Math.random() - 0.5) * 3.4
        );
        slot.color.set(spawned === 0 ? '#fef9c3' : colorHex);
        slot.scale = 0.72;
        spawned++;
        if (spawned >= 2) break;
      }
    },

    spawnDeathShatter(pos) {
      let spawned = 0;
      for (const slot of sparksRef.current) {
        if (slot.active) continue;
        slot.active = true;
        slot.maxLife = 0.52 + Math.random() * 0.26;
        slot.life = slot.maxLife;
        const isDarkAsh = spawned % 3 === 0;
        slot.gravity = isDarkAsh ? 14 : -4.5; // luminous soul embers float upward!
        slot.pos.set(
          pos.x + (Math.random() - 0.5) * 0.75,
          pos.y + 0.25 + Math.random() * 1.15,
          pos.z + (Math.random() - 0.5) * 0.75
        );
        const angle = Math.random() * Math.PI * 2;
        const radSpeed = 2.5 + Math.random() * 5.2;
        slot.vel.set(
          Math.cos(angle) * radSpeed,
          (isDarkAsh ? 3.0 : 2.2) + Math.random() * 4.5,
          Math.sin(angle) * radSpeed
        );
        slot.color.set(isDarkAsh ? '#1e293b' : spawned % 2 === 0 ? '#67e8f9' : '#f8fafc');
        slot.scale = isDarkAsh ? 1.35 : 0.95;
        spawned++;
        if (spawned >= 22) break;
      }

      for (const burst of burstsRef.current) {
        if (burst.active) continue;
        burst.active = true;
        burst.maxLife = 0.32;
        burst.life = burst.maxLife;
        burst.pos.set(pos.x, pos.y + 0.9, pos.z);
        burst.color.set('#38bdf8');
        burst.maxScale = 2.6;
        break;
      }
    },

    spawnFinisherShockwave(pos) {
      for (const sw of shockwavesRef.current) {
        if (sw.active) continue;
        sw.active = true;
        sw.maxLife = 0.5;
        sw.life = sw.maxLife;
        sw.pos.set(pos.x, getGroundHeight(pos.x, pos.z) + 0.08, pos.z);
        sw.color.set('#fde047');
        sw.maxRadius = 4.6;
        break;
      }
    },

    spawnShockwave(pos, colorHex = '#fde047', maxRadius = 4.6) {
      for (const sw of shockwavesRef.current) {
        if (sw.active) continue;
        sw.active = true;
        sw.maxLife = 0.45;
        sw.life = sw.maxLife;
        sw.pos.set(pos.x, getGroundHeight(pos.x, pos.z) + 0.08, pos.z);
        sw.color.set(colorHex);
        sw.maxRadius = maxRadius;
        break;
      }
    },
  }));

  const tempLook = useRef(new THREE.Vector3());

  useFrame(({ camera }, delta) => {
    const dt = Math.min(delta, 0.05);

    // Update pooled sparks & soul-shatter shards
    for (let i = 0; i < SPARK_POOL_SIZE; i++) {
      const slot = sparksRef.current[i];
      const mesh = sparkMeshRefs.current[i];
      if (!mesh) continue;
      if (!slot.active) {
        mesh.visible = false;
        continue;
      }
      slot.life -= dt;
      if (slot.life <= 0) {
        slot.active = false;
        mesh.visible = false;
        continue;
      }
      slot.vel.y -= slot.gravity * dt;
      slot.pos.addScaledVector(slot.vel, dt);
      const t = slot.life / slot.maxLife;
      mesh.visible = true;
      mesh.position.copy(slot.pos);
      tempLook.current.copy(slot.pos).add(slot.vel);
      mesh.lookAt(tempLook.current);
      mesh.rotateX(Math.PI / 2);
      mesh.scale.setScalar(slot.scale * (0.4 + 0.85 * t));
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.copy(slot.color);
      mat.opacity = Math.min(1, t * 1.45);
    }

    // Update pooled starburst hit flashes
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const burst = burstsRef.current[i];
      const mesh = burstMeshRefs.current[i];
      if (!mesh) continue;
      if (!burst.active) {
        mesh.visible = false;
        continue;
      }
      burst.life -= dt;
      if (burst.life <= 0) {
        burst.active = false;
        mesh.visible = false;
        continue;
      }
      const p = 1 - burst.life / burst.maxLife;
      mesh.visible = true;
      mesh.position.copy(burst.pos);
      mesh.lookAt(camera.position);
      mesh.scale.setScalar(0.5 + p * burst.maxScale);
      const mat = burstMaterials[i];
      mat.uniforms.uColor.value.copy(burst.color);
      mat.uniforms.uOpacity.value = Math.max(0, 1.0 - p);
    }

    // Update pooled ground shockwaves
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const sw = shockwavesRef.current[i];
      const group = shockwaveGroupRefs.current[i];
      if (!group) continue;
      if (!sw.active) {
        group.visible = false;
        continue;
      }
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        group.visible = false;
        continue;
      }
      const p = 1 - sw.life / sw.maxLife;
      group.visible = true;
      group.position.copy(sw.pos);

      const ringMesh = group.children[0] as THREE.Mesh | undefined;
      const discMesh = group.children[1] as THREE.Mesh | undefined;
      const pillarMesh = group.children[2] as THREE.Mesh | undefined;

      if (ringMesh) {
        const s = 0.6 + p * sw.maxRadius;
        ringMesh.scale.set(s, s, 1);
        const rm = ringMesh.material as THREE.MeshBasicMaterial;
        rm.color.copy(sw.color);
        rm.opacity = (1 - p) * 0.92;
      }
      if (discMesh) {
        const s = 0.4 + p * (sw.maxRadius * 0.72);
        discMesh.scale.set(s, s, 1);
        const dm = discMesh.material as THREE.MeshBasicMaterial;
        dm.color.copy(sw.color);
        dm.opacity = (1 - p) * 0.34;
      }
      if (pillarMesh) {
        const ps = 1 - p * 0.65;
        pillarMesh.scale.set(0.7 + p * 1.4, 0.4 + (1 - p) * 1.1, 0.7 + p * 1.4);
        (pillarMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0,
          (1 - p * 1.35) * 0.55 * ps
        );
      }
    }
  });

  return (
    <group>
      {Array.from({ length: SPARK_POOL_SIZE }).map((_, i) => (
        <mesh
          key={`spark-${i}`}
          ref={(el) => {
            sparkMeshRefs.current[i] = el;
          }}
          geometry={sparkGeo}
          visible={false}
        >
          <meshBasicMaterial
            color="#67e8f9"
            toneMapped={false}
            transparent
            opacity={0.95}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ))}

      {Array.from({ length: BURST_POOL_SIZE }).map((_, i) => (
        <mesh
          key={`burst-${i}`}
          ref={(el) => {
            burstMeshRefs.current[i] = el;
          }}
          geometry={burstGeo}
          material={burstMaterials[i]}
          visible={false}
        />
      ))}

      {Array.from({ length: SHOCKWAVE_POOL_SIZE }).map((_, i) => (
        <group
          key={`sw-${i}`}
          ref={(el) => {
            shockwaveGroupRefs.current[i] = el;
          }}
          visible={false}
        >
          <mesh geometry={shockRingGeo} rotation={[-Math.PI / 2, 0, 0]}>
            <meshBasicMaterial
              color="#fde047"
              toneMapped={false}
              transparent
              opacity={0.9}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh geometry={shockDiscGeo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
            <meshBasicMaterial
              color="#f97316"
              toneMapped={false}
              transparent
              opacity={0.35}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh geometry={shockPillarGeo}>
            <meshBasicMaterial
              color="#fb923c"
              toneMapped={false}
              transparent
              opacity={0.5}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
});

CombatVFX.displayName = 'CombatVFX';
