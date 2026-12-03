/**
 * IgrisBowChargeVFX.tsx
 *
 * World-Space Heroic Igris Crimson-Obsidian Greatbow & Blazing Furnace Greatarrow:
 *  - Anchors cleanly to the character's live Left Hand grip while orienting strictly along
 *    the true camera aim direction (eliminating crooked hand-bone Euler twisting).
 *  - Renders an ornate sculpted recurve Greatbow (~2.25m) with glowing crimson furnace veins,
 *    golden knight collars, an arcane riser halo, and a live dynamic taut bowstring pulling
 *    back cleanly with the right draw hand and snapping forward on release.
 *  - Renders a massive blazing Greatarrow with obsidian spearhead, molten plasma core,
 *    crimson energy fletching, spinning Sukuna Furnace convergence seals, and drawn embers.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sharedIgrisFurnaceUniform } from './atomicEnvState';
import { attachInkOutline, createSketchedCelMaterial } from '../shaders/cleanSketchedNpr';

const EMBER_COUNT = 72;

export interface IgrisBowChargeVFXProps {
  isCharging: boolean;
  isReleasing: boolean;
  charge01Ref: React.MutableRefObject<number>;
  leftHandBone: THREE.Object3D | null;
  rightHandBone: THREE.Object3D | null;
  handInvScale: number;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  playerYawRef: React.MutableRefObject<number>;
  aimPitchRef: React.MutableRefObject<number>;
  camYawRef?: React.MutableRefObject<number>;
  muzzleWorldPosRef?: React.MutableRefObject<THREE.Vector3>;
}

/**
 * Shared sculptural Blazing Greatarrow mesh group (used in both bow charge & projectile flight).
 * Forward arrow direction = +Z, total length ~2.25m before parent scaling.
 */
export function buildSculptedGreatarrowGroup(intensity = 1): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const obsidianMat = createSketchedCelMaterial({
    highlightColor: '#3f3f46',
    midtoneColor: '#18181b',
    shadowColor: '#09090b',
    hatchScale: 0.45,
  });
  const goldMat = createSketchedCelMaterial({
    highlightColor: '#fef08a',
    midtoneColor: '#eab308',
    shadowColor: '#854d0e',
    hatchScale: 0.45,
  });
  const plasmaMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2 * intensity, 0.72 * intensity, 0.14 * intensity),
    toneMapped: false,
  });
  const crimsonGlowMat = createSketchedCelMaterial({
    highlightColor: '#fed7aa',
    midtoneColor: '#ef4444',
    shadowColor: '#7f1d1d',
    emissiveBoost: 1.15,
  });
  mats.push(obsidianMat, goldMat, plasmaMat, crimsonGlowMat);

  // Main forged octagonal spear shaft along Z (-0.95 -> +0.85)
  const shaftGeo = new THREE.CylinderGeometry(0.034, 0.04, 1.88, 8);
  shaftGeo.rotateX(Math.PI / 2);
  shaftGeo.translate(0, 0, -0.04);
  geos.push(shaftGeo);
  group.add(new THREE.Mesh(shaftGeo, obsidianMat));

  // Superheated plasma spine running down the core of the shaft
  const coreGeo = new THREE.CylinderGeometry(0.018, 0.022, 1.82, 6);
  coreGeo.rotateX(Math.PI / 2);
  coreGeo.translate(0, 0, -0.01);
  geos.push(coreGeo);
  group.add(new THREE.Mesh(coreGeo, plasmaMat));

  // Decorative gold Knight collars along shaft
  for (const cz of [-0.75, -0.15, 0.35, 0.78]) {
    const collarGeo = new THREE.TorusGeometry(0.048, 0.014, 6, 12);
    geos.push(collarGeo);
    const m = new THREE.Mesh(collarGeo, goldMat);
    m.position.set(0, 0, cz);
    group.add(m);
  }

  // Broad multi-faceted Obsidian & Sunfire Broadhead (+0.76 -> +1.52)
  const headOuterGeo = new THREE.ConeGeometry(0.175, 0.78, 4);
  headOuterGeo.rotateX(Math.PI / 2);
  headOuterGeo.scale(1.25, 0.44, 1);
  headOuterGeo.translate(0, 0, 1.14);
  geos.push(headOuterGeo);
  group.add(new THREE.Mesh(headOuterGeo, obsidianMat));

  const headInnerGeo = new THREE.ConeGeometry(0.135, 0.7, 4);
  headInnerGeo.rotateX(Math.PI / 2);
  headInnerGeo.scale(1.18, 0.55, 1);
  headInnerGeo.translate(0, 0, 1.18);
  geos.push(headInnerGeo);
  group.add(new THREE.Mesh(headInnerGeo, plasmaMat));

  // Extruded crimson stabilizer fins (closed 3D blades so ink outlines wrap crisply)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.56, 0.02);
  finShape.lineTo(0.68, 0.19);
  finShape.lineTo(0.14, 0.165);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.008, bevelEnabled: false });
  finGeo.translate(0, 0, -0.004);
  // Orient blade along -Z toward tail (-0.98 -> -0.34)
  finGeo.rotateY(Math.PI / 2);
  finGeo.translate(0, 0.026, -0.34);
  geos.push(finGeo);

  for (let i = 0; i < 3; i++) {
    const fin = new THREE.Mesh(finGeo, crimsonGlowMat);
    fin.rotation.z = (i * Math.PI * 2) / 3;
    group.add(fin);
  }

  // Attach crisp manga ink outlines onto all sculpted parts
  const partMeshes: THREE.Mesh[] = [];
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) partMeshes.push(obj);
  });
  for (const pm of partMeshes) {
    const outline = attachInkOutline(pm, 0.012, '#09090b');
    if (outline.material instanceof THREE.Material) mats.push(outline.material);
  }

  return {
    group,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

function buildHeroicWarbowGroup(): {
  group: THREE.Group;
  upperTipLocal: THREE.Vector3;
  lowerTipLocal: THREE.Vector3;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const obsidianMat = createSketchedCelMaterial({
    highlightColor: '#3f3f46',
    midtoneColor: '#18181b',
    shadowColor: '#09090b',
    hatchScale: 0.42,
  });
  const crimsonArmorMat = createSketchedCelMaterial({
    highlightColor: '#fca5a5',
    midtoneColor: '#b91c1c',
    shadowColor: '#450a0a',
    hatchScale: 0.42,
  });
  const goldTrimMat = createSketchedCelMaterial({
    highlightColor: '#fef08a',
    midtoneColor: '#eab308',
    shadowColor: '#854d0e',
    hatchScale: 0.42,
  });
  const magmaVeinMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 0.45, 0.08),
    toneMapped: false,
  });
  mats.push(obsidianMat, crimsonArmorMat, goldTrimMat, magmaVeinMat);

  // Sculpted central riser grip (around [0, 0, +0.14])
  const riserGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.42, 8);
  riserGeo.translate(0, 0, 0.14);
  geos.push(riserGeo);
  group.add(new THREE.Mesh(riserGeo, obsidianMat));

  // Protective Crimson Winged Hand-Guard in front of the grip
  const guardShape = new THREE.Shape();
  guardShape.moveTo(0, -0.28);
  guardShape.lineTo(0.20, -0.18);
  guardShape.lineTo(0.32, 0);
  guardShape.lineTo(0.20, 0.18);
  guardShape.lineTo(0, 0.28);
  guardShape.lineTo(-0.06, 0);
  guardShape.closePath();
  const guardGeo = new THREE.ExtrudeGeometry(guardShape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  guardGeo.center();
  guardGeo.rotateY(Math.PI / 2);
  guardGeo.translate(0, 0, 0.25);
  geos.push(guardGeo);
  group.add(new THREE.Mesh(guardGeo, crimsonArmorMat));

  // Gold filigree trim ring around the riser grip
  const riserTrimGeo = new THREE.TorusGeometry(0.065, 0.014, 6, 16);
  riserTrimGeo.rotateX(Math.PI / 2);
  riserTrimGeo.translate(0, 0, 0.15);
  geos.push(riserTrimGeo);
  group.add(new THREE.Mesh(riserTrimGeo, goldTrimMat));

  // Sweeping Upper & Lower Armored Recurve Limbs via CatmullRomCurve3 (tip-to-tip ~2.25m)
  const buildLimb = (signY: 1 | -1): THREE.Vector3 => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, signY * 0.16, 0.14),
      new THREE.Vector3(0, signY * 0.50, 0.28),
      new THREE.Vector3(0, signY * 0.88, 0.10),
      new THREE.Vector3(0, signY * 1.12, -0.20),
    ]);
    const limbGeo = new THREE.TubeGeometry(curve, 22, 0.042, 8, false);
    geos.push(limbGeo);
    group.add(new THREE.Mesh(limbGeo, obsidianMat));

    // Crimson armor spine backing the limb curve
    const spineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, signY * 0.22, 0.19),
      new THREE.Vector3(0, signY * 0.52, 0.32),
      new THREE.Vector3(0, signY * 0.88, 0.135),
    ]);
    const spineGeo = new THREE.TubeGeometry(spineCurve, 16, 0.022, 6, false);
    geos.push(spineGeo);
    group.add(new THREE.Mesh(spineGeo, crimsonArmorMat));

    // Glowing furnace vein inlaid along the leading edge of each limb
    const veinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, signY * 0.18, 0.215),
      new THREE.Vector3(0, signY * 0.52, 0.345),
      new THREE.Vector3(0, signY * 0.88, 0.158),
      new THREE.Vector3(0, signY * 1.09, -0.14),
    ]);
    const veinGeo = new THREE.TubeGeometry(veinCurve, 18, 0.015, 5, false);
    geos.push(veinGeo);
    group.add(new THREE.Mesh(veinGeo, magmaVeinMat));

    // Gold Knight Collars at limb shoulders
    const collarGeo = new THREE.TorusGeometry(0.052, 0.014, 6, 12);
    collarGeo.rotateX(Math.PI / 2);
    collarGeo.translate(0, signY * 0.52, 0.28);
    geos.push(collarGeo);
    group.add(new THREE.Mesh(collarGeo, goldTrimMat));

    // Swept Crimson Horn-Blade Tip Fin
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, signY * 1.04, -0.14),
      new THREE.Vector3(0, signY * 1.15, -0.25),
      new THREE.Vector3(0, signY * 1.24, -0.34),
    ]);
    const tipSpikeGeo = new THREE.TubeGeometry(hornCurve, 8, 0.024, 6, false);
    geos.push(tipSpikeGeo);
    group.add(new THREE.Mesh(tipSpikeGeo, goldTrimMat));

    return new THREE.Vector3(0, signY * 1.12, -0.20);
  };

  const upperTipLocal = buildLimb(1);
  const lowerTipLocal = buildLimb(-1);

  const bowParts: THREE.Mesh[] = [];
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) bowParts.push(obj);
  });
  for (const bp of bowParts) {
    const outline = attachInkOutline(bp, 0.011, '#09090b');
    if (outline.material instanceof THREE.Material) mats.push(outline.material);
  }

  return {
    group,
    upperTipLocal,
    lowerTipLocal,
    dispose: () => {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}

export function IgrisBowChargeVFX({
  isCharging,
  isReleasing,
  charge01Ref,
  leftHandBone,
  rightHandBone,
  playerPosRef,
  playerYawRef,
  aimPitchRef,
  camYawRef,
  muzzleWorldPosRef,
}: IgrisBowChargeVFXProps) {
  const worldAimGroupRef = useRef<THREE.Group>(null);
  const bowRigRef = useRef<THREE.Group>(null);
  const arrowHolderRef = useRef<THREE.Group>(null);
  const sigilRef = useRef<THREE.Mesh>(null);
  const outerSigilRef = useRef<THREE.Mesh>(null);
  const haloRingRef = useRef<THREE.Mesh>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const emberPointsRef = useRef<THREE.Points>(null);

  const bowAsset = useMemo(() => buildHeroicWarbowGroup(), []);
  const arrowAsset = useMemo(() => buildSculptedGreatarrowGroup(1.15), []);

  useEffect(() => {
    return () => {
      bowAsset.dispose();
      arrowAsset.dispose();
    };
  }, [bowAsset, arrowAsset]);

  // Dynamic 3-vertex bowstring geometry (Upper Tip -> Nock Point -> Lower Tip)
  const { stringGeo, stringMat } = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const pts = new Float32Array([
      bowAsset.upperTipLocal.x,
      bowAsset.upperTipLocal.y,
      bowAsset.upperTipLocal.z,
      0,
      0,
      -0.18,
      bowAsset.lowerTipLocal.x,
      bowAsset.lowerTipLocal.y,
      bowAsset.lowerTipLocal.z,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color(2.4, 0.78, 0.25),
      transparent: true,
      opacity: 0.95,
      toneMapped: false,
    });
    return { stringGeo: geo, stringMat: mat };
  }, [bowAsset]);

  const stringLine = useMemo(() => new THREE.Line(stringGeo, stringMat), [stringGeo, stringMat]);

  const emberSeeds = useMemo(
    () =>
      Array.from({ length: EMBER_COUNT }, () => ({
        angle: Math.random() * Math.PI * 2,
        elevation: (Math.random() - 0.5) * Math.PI,
        speed: 0.9 + Math.random() * 1.15,
        phase: Math.random(),
        radius: 0.65 + Math.random() * 1.35,
      })),
    []
  );

  const { sigilGeo, sigilMat, emberGeo, emberMat } = useMemo(() => {
    const sGeo = new THREE.RingGeometry(0.14, 0.38, 48);
    const sMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uCharge: { value: 0 },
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
        uniform float uCharge;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float a = atan(p.y, p.x);
          float spokes = smoothstep(0.55, 0.96, sin(a * 8.0 - uTime * 7.5));
          float inner = exp(-pow((r - 0.56) * 24.0, 2.0));
          float outer = exp(-pow((r - 0.88) * 26.0, 2.0));
          vec3 crimson = vec3(1.5, 0.14, 0.03);
          vec3 moltenGold = vec3(1.8, 0.85, 0.18);
          vec3 col = mix(crimson, moltenGold, clamp(inner * 0.65 + spokes * 0.35, 0.0, 1.0));
          float alpha = (inner * 0.72 + outer * (0.35 + 0.65 * spokes)) * (0.4 + uCharge * 0.6);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
        }
      `,
    });

    const eGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(EMBER_COUNT * 3);
    eGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const eMat = new THREE.PointsMaterial({
      color: '#ff8a2b',
      size: 0.048,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    return { sigilGeo: sGeo, sigilMat: sMat, emberGeo: eGeo, emberMat: eMat };
  }, []);

  useEffect(() => {
    return () => {
      stringGeo.dispose();
      stringMat.dispose();
      sigilGeo.dispose();
      sigilMat.dispose();
      emberGeo.dispose();
      emberMat.dispose();
    };
  }, [stringGeo, stringMat, sigilGeo, sigilMat, emberGeo, emberMat]);

  const _bowPos = useMemo(() => new THREE.Vector3(), []);
  const _shoulderForward = useMemo(() => new THREE.Vector3(), []);
  const _drawHandPos = useMemo(() => new THREE.Vector3(), []);
  const _aimDir = useMemo(() => new THREE.Vector3(), []);
  const _fwdZ = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  const _aimQuat = useMemo(() => new THREE.Quaternion(), []);
  const _cantQuat = useMemo(() => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.22), []);

  useFrame(({ clock }) => {
    const active = isCharging || isReleasing;
    const grp = worldAimGroupRef.current;
    if (!grp) return;

    if (!active) {
      grp.visible = false;
      sharedIgrisFurnaceUniform.value.z = 0;
      return;
    }

    const t = clock.getElapsedTime();
    const charge = THREE.MathUtils.clamp(charge01Ref.current, 0, 1);
    // Immediately engage Open Furnace sky & lighting tension as soon as player starts drawing the bow
    sharedIgrisFurnaceUniform.value.z = isCharging
      ? Math.min(1, 0.38 + charge * 0.62)
      : isReleasing
        ? 0.92
        : 0;

    // 1. Exact world-space camera aim vector
    const yaw = camYawRef ? camYawRef.current : playerYawRef.current + Math.PI;
    const pitch = aimPitchRef.current;
    const cosP = Math.cos(pitch);
    _aimDir.set(-Math.sin(yaw) * cosP, -Math.sin(pitch), -Math.cos(yaw) * cosP).normalize();

    // 2. Anchor bow cleanly in front of the left shoulder/hand with guaranteed forward clearance
    //    so early Draw frames never clip the bow or arrow inside the character mesh.
    const pPos = playerPosRef.current;
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    _shoulderForward.set(
      pPos.x - rightX * 0.24 + _aimDir.x * 0.62,
      pPos.y + 1.38 + _aimDir.y * 0.62,
      pPos.z - rightZ * 0.24 + _aimDir.z * 0.62
    );
    if (leftHandBone) {
      leftHandBone.getWorldPosition(_bowPos);
      // Keep bow hand extended forward along the aim line while still following live arm elevation
      const relX = _bowPos.x - pPos.x;
      const relZ = _bowPos.z - pPos.z;
      const fwdDot = relX * _aimDir.x + relZ * _aimDir.z;
      if (fwdDot < 0.48) {
        _bowPos.addScaledVector(_aimDir, 0.48 - fwdDot);
      }
      _bowPos.y = Math.max(_bowPos.y, pPos.y + 1.24);
    } else {
      _bowPos.copy(_shoulderForward);
    }

    grp.visible = true;
    grp.position.copy(_bowPos);
    _aimQuat.setFromUnitVectors(_fwdZ, _aimDir).multiply(_cantQuat);
    grp.quaternion.copy(_aimQuat);

    if (muzzleWorldPosRef) {
      muzzleWorldPosRef.current.copy(_bowPos).addScaledVector(_aimDir, 0.85);
    }

    // 3. Measure right-hand pullback along the bow's -Z draw axis so the bowstring & arrow track the draw hand cleanly
    let drawPull = isCharging ? 0.14 + charge * 0.56 : 0.0;
    if (isCharging && rightHandBone) {
      rightHandBone.getWorldPosition(_drawHandPos);
      const measuredBack = -_drawHandPos.sub(_bowPos).dot(_aimDir);
      if (measuredBack > 0.08 && measuredBack < 0.9) {
        drawPull = THREE.MathUtils.lerp(drawPull, measuredBack, 0.45);
      }
    }

    // Update live dynamic bowstring vertex at Nock (`z = -0.18 - drawPull`)
    const strPos = stringGeo.getAttribute('position') as THREE.BufferAttribute;
    strPos.setXYZ(1, 0, 0, -0.18 - drawPull);
    strPos.needsUpdate = true;

    // Subtle bow limb flex when fully drawn
    if (bowRigRef.current) {
      bowRigRef.current.scale.set(1, 1 - charge * 0.045, 1 + charge * 0.08);
    }

    // Align the sculpted Greatarrow cleanly on the riser rest & string nock pointing dead-on +Z
    if (arrowHolderRef.current) {
      arrowHolderRef.current.visible = isCharging;
      // Arrow tail is at -0.95 local Z, so placing arrow holder at (0.82 - drawPull) locks tail cleanly onto string nock!
      arrowHolderRef.current.position.set(0, 0.02, 0.78 - drawPull);
      const aScale = 0.92 + charge * 0.22;
      arrowHolderRef.current.scale.setScalar(aScale);
    }

    sigilMat.uniforms.uTime.value = t;
    sigilMat.uniforms.uCharge.value = charge;
    emberMat.opacity = isCharging ? 0.45 + charge * 0.55 : 0;

    if (sigilRef.current) {
      sigilRef.current.visible = isCharging;
      sigilRef.current.rotation.z = t * (2.6 + charge * 5.0);
      const s = 0.65 + charge * 1.15;
      sigilRef.current.scale.set(s, s, s);
    }
    if (outerSigilRef.current) {
      outerSigilRef.current.visible = isCharging;
      outerSigilRef.current.rotation.z = -t * (1.8 + charge * 3.5);
      const s = 0.95 + charge * 1.55;
      outerSigilRef.current.scale.set(s, s, s);
    }
    if (haloRingRef.current) {
      haloRingRef.current.rotation.z = t * 1.9;
    }

    if (lightRef.current) {
      lightRef.current.intensity = isCharging ? 2.5 + charge * 9.5 : 1.2;
    }

    if (emberPointsRef.current && isCharging) {
      const attr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < EMBER_COUNT; i++) {
        const seed = emberSeeds[i];
        const prog = (t * seed.speed + seed.phase) % 1;
        const r = seed.radius * (1 - prog) * (0.5 + charge * 0.95);
        const swirl = seed.angle + prog * 4.8;
        const x = Math.cos(swirl) * Math.cos(seed.elevation) * r;
        const y = Math.sin(seed.elevation) * r;
        const z = 1.05 - drawPull * 0.5 + Math.sin(swirl) * Math.cos(seed.elevation) * r;
        attr.setXYZ(i, x, y, z);
      }
      attr.needsUpdate = true;
    }
  });

  if (!isCharging && !isReleasing) return null;

  return (
    <group ref={worldAimGroupRef} visible={false}>
      {/* Heroic Igris Crimson-Obsidian Recurve Warbow + Live Drawn Bowstring */}
      <group ref={bowRigRef}>
        <primitive object={bowAsset.group} />
        <primitive object={stringLine} />
        <mesh ref={haloRingRef} position={[0, 0, -0.04]} material={sigilMat}>
          <ringGeometry args={[0.32, 0.42, 32]} />
        </mesh>
      </group>

      {/* Nocked Blazing Greatarrow + Twin Sukuna Furnace Convergence Rings ahead of Spearhead */}
      <group ref={arrowHolderRef} visible={isCharging}>
        <primitive object={arrowAsset.group} />
        <mesh ref={sigilRef} geometry={sigilGeo} material={sigilMat} position={[0, 0, 1.56]} />
        <mesh ref={outerSigilRef} geometry={sigilGeo} material={sigilMat} position={[0, 0, 1.15]} />
      </group>

      <points ref={emberPointsRef} geometry={emberGeo} material={emberMat} />
      <pointLight
        ref={lightRef}
        position={[0, 0.1, 0.8]}
        color="#ff5a1f"
        intensity={4.5}
        distance={10}
        decay={1.8}
      />
    </group>
  );
}
