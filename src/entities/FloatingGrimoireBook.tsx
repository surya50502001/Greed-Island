import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  GRIMOIRE_DISMISS_DURATION,
  GRIMOIRE_DISTORTION_START,
  GRIMOIRE_MATERIALIZE_START,
  GRIMOIRE_SUMMON_DURATION,
  GrimoireCompanionState,
} from '../systems/grimoireCompanion';

export interface FloatingGrimoireBookProps {
  grimoireStateRef: React.MutableRefObject<GrimoireCompanionState>;
  playerPosRef: React.MutableRefObject<THREE.Vector3>;
  playerYawRef: React.MutableRefObject<number>;
  /** Shared world position of the floating/inspecting book so the camera can frame it smoothly. */
  bookWorldPosRef?: React.MutableRefObject<THREE.Vector3>;
  /** Invoked when the player clicks directly on the floating 3D Grimoire. */
  onInteractBook?: () => void;
  /** Notifies parent when the cursor hovers over the floating 3D Grimoire. */
  onBookHoverChange?: (hovered: boolean) => void;
}

function createLeatherCoverTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich dark aged oxblood-espresso leather base
    const grad = ctx.createRadialGradient(256, 256, 40, 256, 256, 360);
    grad.addColorStop(0, '#3a2218');
    grad.addColorStop(0.7, '#291710');
    grad.addColorStop(1, '#1c0f0a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Deterministic fine pebble leather grain (no external images)
    for (let y = 0; y < 512; y += 3) {
      for (let x = 0; x < 512; x += 3) {
        const h = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const n = h - Math.floor(h);
        ctx.fillStyle = n > 0.5 ? 'rgba(255, 228, 196, 0.032)' : 'rgba(0, 0, 0, 0.065)';
        ctx.fillRect(x, y, 2, 2);
      }
    }

    // Blind-tooled & antique gold inset border lines
    ctx.strokeStyle = 'rgba(186, 148, 78, 0.58)';
    ctx.lineWidth = 4;
    ctx.strokeRect(34, 34, 444, 444);

    ctx.strokeStyle = 'rgba(18, 8, 4, 0.7)';
    ctx.lineWidth = 3;
    ctx.strokeRect(44, 44, 424, 424);

    ctx.strokeStyle = 'rgba(186, 148, 78, 0.36)';
    ctx.lineWidth = 2;
    ctx.strokeRect(54, 54, 404, 404);

    // Corner filigree geometric diamonds
    const corners: Array<[number, number]> = [
      [68, 68],
      [444, 68],
      [68, 444],
      [444, 444],
    ];
    ctx.strokeStyle = 'rgba(196, 158, 86, 0.52)';
    ctx.lineWidth = 2.5;
    for (const [cx, cy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 14);
      ctx.lineTo(cx + 14, cy);
      ctx.lineTo(cx, cy + 14);
      ctx.lineTo(cx - 14, cy);
      ctx.closePath();
      ctx.stroke();
    }

    // Central geometric Greed Island binder compass seal
    ctx.save();
    ctx.translate(256, 256);
    ctx.strokeStyle = 'rgba(204, 166, 92, 0.65)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 76, 0, Math.PI * 2);
    ctx.stroke();

    // Inscribed octagram / compass geometry
    for (let r = 0; r < 2; r++) {
      ctx.save();
      ctx.rotate((r * Math.PI) / 4);
      ctx.strokeRect(-52, -52, 104, 104);
      ctx.restore();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createParchmentEdgeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d9c8a1';
    ctx.fillRect(0, 0, 256, 256);
    // Fine stacked paper leaf striations
    for (let i = 0; i < 256; i += 2) {
      const shade = i % 4 === 0 ? 'rgba(92, 68, 38, 0.22)' : 'rgba(255, 248, 228, 0.18)';
      ctx.fillStyle = shade;
      ctx.fillRect(i, 0, 1, 256);
    }
    // Subtle aged deckle edge darkening at top/bottom
    const edgeGrad = ctx.createLinearGradient(0, 0, 0, 256);
    edgeGrad.addColorStop(0, 'rgba(82, 58, 32, 0.25)');
    edgeGrad.addColorStop(0.15, 'rgba(82, 58, 32, 0)');
    edgeGrad.addColorStop(0.85, 'rgba(82, 58, 32, 0)');
    edgeGrad.addColorStop(1, 'rgba(82, 58, 32, 0.28)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createCurvedPageLeafGeometry(
  width: number,
  height: number,
  side: 'L' | 'R',
  archHeight = 0.016
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 14, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    // Normalized distance from spine (0 at spine, 1 at outer fore-edge)
    const u = (x + width * 0.5) / width;
    const distFromSpine = side === 'R' ? u : 1 - u;
    // Gull-wing arch: rises smoothly from spine, crests mid-page, settles toward fore-edge
    const zLift = Math.sin(distFromSpine * Math.PI) * archHeight;
    pos.setZ(i, zLift);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSpatialDistortionMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uStrength: { value: 0 },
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
      uniform float uStrength;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        // Elliptical vertical rift proportion matching book silhouette
        p.x *= 1.25;
        float r = length(p);
        if (r > 1.0) discard;

        // Subtle concentric spatial refraction rings (no giant magic circle, no white flash)
        float angle = atan(p.y, p.x);
        float warp = sin(r * 22.0 - uTime * 9.0 + sin(angle * 3.0) * 0.65);
        float outerFade = smoothstep(1.0, 0.18, r);
        float seam = exp(-abs(p.x) * 11.0) * smoothstep(0.92, 0.1, abs(p.y));
        float ring = smoothstep(0.35, 0.95, warp) * exp(-pow((r - 0.52) * 3.6, 2.0));

        // Dark refractive indigo core + restrained antique-gold spatial seam
        vec3 darkBend = vec3(0.06, 0.08, 0.16);
        vec3 goldSeam = vec3(0.82, 0.68, 0.42);
        vec3 mistRim = vec3(0.38, 0.56, 0.78);

        vec3 col = mix(darkBend, mistRim, ring * 0.65);
        col = mix(col, goldSeam, seam * 0.75);

        float alpha = clamp((outerFade * 0.34 + ring * 0.32 + seam * 0.48) * uStrength, 0.0, 0.78);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Physical 3D Ancient Grimoire Companion:
 * - Materializes from a subtle spatial distortion beside the player's shoulder right after the finger-flick.
 * - Tracks player movement smoothly in world space without clipping.
 * - Features genuine hinged leather covers, raised spine ribs, brass corner hardware,
 *   central geometric seal, layered parchment blocks, and subtly fluttering top leaves.
 */
export const FloatingGrimoireBook: React.FC<FloatingGrimoireBookProps> = ({
  grimoireStateRef,
  playerPosRef,
  playerYawRef,
  bookWorldPosRef,
  onInteractBook,
  onBookHoverChange,
}) => {
  const anchorGroupRef = useRef<THREE.Group>(null);
  const bookSpinGroupRef = useRef<THREE.Group>(null);
  const leftCoverPivotRef = useRef<THREE.Group>(null);
  const rightCoverPivotRef = useRef<THREE.Group>(null);
  const flutterLeafLRef = useRef<THREE.Group>(null);
  const flutterLeafRRef = useRef<THREE.Group>(null);
  const claspRef = useRef<THREE.Mesh>(null);
  const bookmarkRef = useRef<THREE.Mesh>(null);
  const distortionMeshRef = useRef<THREE.Mesh>(null);
  const warmLightRef = useRef<THREE.PointLight>(null);

  const [hovered, setHovered] = useState(false);

  const initializedPosRef = useRef(false);
  const smoothedPosRef = useRef(new THREE.Vector3());
  const prevPosRef = useRef(new THREE.Vector3());
  const smoothedQuatRef = useRef(new THREE.Quaternion());
  const openAngleRef = useRef(0);
  const bookScaleRef = useRef(0.001);

  // Reusable scratch math objects (zero per-frame GC)
  const _targetPos = useMemo(() => new THREE.Vector3(), []);
  const _targetQuat = useMemo(() => new THREE.Quaternion(), []);
  const _lookMat = useMemo(() => new THREE.Matrix4(), []);
  const _euler = useMemo(() => new THREE.Euler(), []);
  const _up = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const _camFocusDir = useMemo(() => new THREE.Vector3(), []);

  const {
    leatherMat,
    innerLiningMat,
    brassMat,
    parchmentFaceMat,
    parchmentEdgeMat,
    ribbonMat,
    distortionMat,
    leatherTex,
    edgeTex,
    curvedLeafLGeo,
    curvedLeafRGeo,
  } = useMemo(() => {
    const lTex = createLeatherCoverTexture();
    const eTex = createParchmentEdgeTexture();
    const cLeafL = createCurvedPageLeafGeometry(0.220, 0.318, 'L', 0.018);
    const cLeafR = createCurvedPageLeafGeometry(0.220, 0.318, 'R', 0.018);

    const lMat = new THREE.MeshStandardMaterial({
      map: lTex,
      roughness: 0.76,
      metalness: 0.08,
    });
    const inMat = new THREE.MeshStandardMaterial({
      color: '#3c261a',
      roughness: 0.88,
      metalness: 0.02,
    });
    const bMat = new THREE.MeshStandardMaterial({
      color: '#c5a059',
      roughness: 0.32,
      metalness: 0.84,
    });
    const pfMat = new THREE.MeshStandardMaterial({
      color: '#e5d7b7',
      roughness: 0.92,
      metalness: 0.0,
    });
    const peMat = new THREE.MeshStandardMaterial({
      map: eTex,
      roughness: 0.86,
      metalness: 0.06,
    });
    const rbMat = new THREE.MeshStandardMaterial({
      color: '#6e1d24',
      roughness: 0.82,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    const dMat = createSpatialDistortionMaterial();

    return {
      leatherMat: lMat,
      innerLiningMat: inMat,
      brassMat: bMat,
      parchmentFaceMat: pfMat,
      parchmentEdgeMat: peMat,
      ribbonMat: rbMat,
      distortionMat: dMat,
      leatherTex: lTex,
      edgeTex: eTex,
      curvedLeafLGeo: cLeafL,
      curvedLeafRGeo: cLeafR,
    };
  }, []);

  useEffect(() => {
    return () => {
      leatherMat.dispose();
      innerLiningMat.dispose();
      brassMat.dispose();
      parchmentFaceMat.dispose();
      parchmentEdgeMat.dispose();
      ribbonMat.dispose();
      distortionMat.dispose();
      leatherTex.dispose();
      edgeTex.dispose();
      curvedLeafLGeo.dispose();
      curvedLeafRGeo.dispose();
    };
  }, [
    leatherMat,
    innerLiningMat,
    brassMat,
    parchmentFaceMat,
    parchmentEdgeMat,
    ribbonMat,
    distortionMat,
    leatherTex,
    edgeTex,
  ]);

  useEffect(() => {
    if (!hovered) return;
    const prev = document.body.style.cursor;
    document.body.style.cursor = 'pointer';
    return () => {
      document.body.style.cursor = prev;
    };
  }, [hovered]);

  useFrame(({ clock, camera }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const gs = grimoireStateRef.current;
    const anchor = anchorGroupRef.current;
    if (!anchor) return;

    if (gs.mode === 'hidden') {
      anchor.visible = false;
      initializedPosRef.current = false;
      openAngleRef.current = 0;
      bookScaleRef.current = 0.001;
      if (hovered) {
        setHovered(false);
        onBookHoverChange?.(false);
      }
      return;
    }

    const pPos = playerPosRef.current;
    const pYaw = playerYawRef.current;
    // Character forward = (sin(yaw), 0, cos(yaw)), Character anatomical right = (-cos(yaw), 0, sin(yaw))
    const fwdX = Math.sin(pYaw);
    const fwdZ = Math.cos(pYaw);
    const rightX = -Math.cos(pYaw);
    const rightZ = Math.sin(pYaw);

    const isInspecting = gs.mode === 'inspecting';
    // Companion floats beside the right-front shoulder (or left-front if summoned with left hand)
    const sideSign = gs.flickHand === 'L' ? -1 : 1;

    if (isInspecting) {
      // Positioned cleanly in front-right of the player so over-the-shoulder camera glides straight in without head clipping
      _targetPos.set(
        pPos.x + fwdX * 0.88 + rightX * (0.42 * sideSign),
        pPos.y + 1.36,
        pPos.z + fwdZ * 0.88 + rightZ * (0.42 * sideSign)
      );
    } else {
      const hoverBob = Math.sin(t * 2.15) * 0.034;
      _targetPos.set(
        pPos.x + rightX * (0.72 * sideSign) + fwdX * 0.40,
        pPos.y + 1.40 + hoverBob,
        pPos.z + rightZ * (0.72 * sideSign) + fwdZ * 0.40
      );
    }

    if (!initializedPosRef.current) {
      smoothedPosRef.current.copy(_targetPos);
      prevPosRef.current.copy(_targetPos);
      initializedPosRef.current = true;
    } else {
      const posRate = isInspecting ? 11.5 : 8.5;
      smoothedPosRef.current.lerp(_targetPos, 1 - Math.exp(-posRate * dt));
    }

    // Guarantee zero clipping through the character torso cylinder (min radial clearance 0.58m)
    if (!isInspecting) {
      const dx = smoothedPosRef.current.x - pPos.x;
      const dz = smoothedPosRef.current.z - pPos.z;
      const horizDist = Math.hypot(dx, dz);
      const minClearance = 0.58;
      if (horizDist < minClearance) {
        const nx = horizDist > 1e-4 ? dx / horizDist : rightX * sideSign;
        const nz = horizDist > 1e-4 ? dz / horizDist : rightZ * sideSign;
        smoothedPosRef.current.x = pPos.x + nx * minClearance;
        smoothedPosRef.current.z = pPos.z + nz * minClearance;
      }
    }

    const vx = (smoothedPosRef.current.x - prevPosRef.current.x) / Math.max(dt, 1e-4);
    const vz = (smoothedPosRef.current.z - prevPosRef.current.z) / Math.max(dt, 1e-4);
    prevPosRef.current.copy(smoothedPosRef.current);

    anchor.visible = true;
    anchor.position.copy(smoothedPosRef.current);
    if (bookWorldPosRef) {
      bookWorldPosRef.current.copy(smoothedPosRef.current);
    }

    // Spatial distortion strength & materialization scale
    let distortionStrength = 0;
    let desiredScale = 1;
    let desiredHalfOpenRad = 0.36 + Math.sin(t * 1.8) * 0.04; // ~41deg ajar while floating

    if (gs.mode === 'summoning') {
      const e = gs.elapsed;
      if (e >= GRIMOIRE_DISTORTION_START) {
        const rise = smoothstep(GRIMOIRE_DISTORTION_START, 0.39, e);
        const fade = 1 - smoothstep(0.46, GRIMOIRE_SUMMON_DURATION, e);
        distortionStrength = rise * fade;
      }
      if (e < GRIMOIRE_MATERIALIZE_START) {
        desiredScale = 0.001;
        desiredHalfOpenRad = 0;
      } else {
        const matP = smoothstep(GRIMOIRE_MATERIALIZE_START, GRIMOIRE_SUMMON_DURATION - 0.04, e);
        desiredScale = Math.max(0.001, matP);
        // Opens slightly only as it finishes rotating into its floating posture
        desiredHalfOpenRad = smoothstep(0.48, GRIMOIRE_SUMMON_DURATION, e) * 0.36;
      }
    } else if (gs.mode === 'inspecting') {
      desiredScale = 1.08;
      // Full believable physical hinge open (~164deg spread across both covers)
      desiredHalfOpenRad = 1.43;
      distortionStrength = 0;
    } else if (gs.mode === 'dismissing') {
      const e = gs.elapsed;
      // First snap cover shut (0..0.22s), then fold into subtle distortion (0.18..0.46s)
      const closeP = smoothstep(0, 0.22, e);
      desiredHalfOpenRad = (1 - closeP) * 0.32;
      const vanishP = 1 - smoothstep(0.18, GRIMOIRE_DISMISS_DURATION, e);
      desiredScale = Math.max(0.001, vanishP);
      distortionStrength =
        smoothstep(0.12, 0.26, e) * (1 - smoothstep(0.32, GRIMOIRE_DISMISS_DURATION, e)) * 0.85;
    }

    if (gs.mode === 'summoning' && gs.elapsed >= GRIMOIRE_MATERIALIZE_START) {
      bookScaleRef.current = desiredScale;
    } else if (gs.mode === 'dismissing') {
      bookScaleRef.current = desiredScale;
    } else {
      bookScaleRef.current = THREE.MathUtils.lerp(
        bookScaleRef.current,
        desiredScale,
        1 - Math.exp(-12 * dt)
      );
    }

    openAngleRef.current = THREE.MathUtils.lerp(
      openAngleRef.current,
      desiredHalfOpenRad,
      1 - Math.exp(-10.5 * dt)
    );

    // Orientation:
    // - In `inspecting`: spine vertical/tilted back slightly (~16deg), open pages facing camera squarely!
    // - In `floating`/`summoning`: tilted ~34deg forward-up, angled slightly inward toward the player's gaze,
    //   with subtle materialize spin-in and velocity banking.
    if (isInspecting) {
      _camFocusDir.copy(camera.position).sub(smoothedPosRef.current);
      if (_camFocusDir.lengthSq() < 1e-4) _camFocusDir.set(0, 0.2, 1);
      _lookMat.lookAt(
        smoothedPosRef.current.clone().add(_camFocusDir),
        smoothedPosRef.current,
        _up
      );
      _targetQuat.setFromRotationMatrix(_lookMat);
    } else {
      const materializeSpin =
        gs.mode === 'summoning'
          ? (1 - smoothstep(GRIMOIRE_MATERIALIZE_START, GRIMOIRE_SUMMON_DURATION, gs.elapsed)) * 0.85
          : 0;
      const bankPitch = THREE.MathUtils.clamp((vx * fwdX + vz * fwdZ) * -0.022, -0.18, 0.18);
      const bankRoll = THREE.MathUtils.clamp((vx * rightX + vz * rightZ) * -0.022, -0.18, 0.18);
      // Spine points down-back (-Z/Y) with open pages tilted comfortably upward & slightly toward player/camera
      _euler.set(
        0.52 + Math.sin(t * 1.45) * 0.035 + bankPitch,
        pYaw + Math.PI - sideSign * 0.38 + materializeSpin + Math.sin(t * 0.9) * 0.04,
        sideSign * 0.12 + Math.cos(t * 1.6) * 0.03 + bankRoll,
        'YXZ'
      );
      _targetQuat.setFromEuler(_euler);
    }

    smoothedQuatRef.current.slerp(_targetQuat, 1 - Math.exp(-10 * dt));

    if (bookSpinGroupRef.current) {
      bookSpinGroupRef.current.visible = bookScaleRef.current > 0.015;
      const hoverBoost = hovered && gs.mode === 'floating' ? 1.05 : 1.0;
      bookSpinGroupRef.current.scale.setScalar(bookScaleRef.current * hoverBoost);
      bookSpinGroupRef.current.quaternion.copy(smoothedQuatRef.current);
    }

    // Physical cover hinge angles:
    // Closed (halfOpen = 0): both covers folded forward (+Z) meeting neatly over the page block!
    // Open (halfOpen = pi/2): covers spread wide left (-X) and right (+X) facing +Z!
    // Specifically: at openAngle = pi/2 (90deg), left cover extends along -X and right cover along +X;
    // at openAngle = 0 (closed), left cover rotates +90deg around Y to point +Z, right cover rotates -90deg around Y to point +Z!
    const halfOpen = openAngleRef.current;
    const foldFromFlat = Math.PI * 0.5 - halfOpen;
    if (leftCoverPivotRef.current) {
      leftCoverPivotRef.current.rotation.y = foldFromFlat;
    }
    if (rightCoverPivotRef.current) {
      rightCoverPivotRef.current.rotation.y = -foldFromFlat;
    }

    // Subtle page leaf movement when ajar or open
    const speedMag = Math.min(1, Math.hypot(vx, vz) / 7.5);
    const flutterAmp = smoothstep(0.18, 0.55, halfOpen) * (0.045 + speedMag * 0.08);
    if (flutterLeafLRef.current) {
      flutterLeafLRef.current.rotation.y =
        -0.06 - Math.abs(Math.sin(t * (3.1 + speedMag * 4.0))) * flutterAmp;
    }
    if (flutterLeafRRef.current) {
      flutterLeafRRef.current.rotation.y =
        0.06 + Math.abs(Math.cos(t * (2.7 + speedMag * 4.0) + 0.8)) * flutterAmp;
    }

    if (claspRef.current) {
      claspRef.current.rotation.y = -smoothstep(0.05, 0.45, halfOpen) * 1.15;
    }

    if (bookmarkRef.current) {
      bookmarkRef.current.rotation.z = Math.sin(t * 2.6) * (0.08 + speedMag * 0.18);
      bookmarkRef.current.rotation.x = 0.12 + speedMag * 0.22;
    }

    // Spatial distortion billboard faces camera cleanly
    if (distortionMeshRef.current) {
      distortionMeshRef.current.visible = distortionStrength > 0.01;
      if (distortionStrength > 0.01) {
        distortionMeshRef.current.quaternion.copy(camera.quaternion);
        const dScale = 0.72 + distortionStrength * 0.42;
        distortionMeshRef.current.scale.set(dScale, dScale * 1.18, 1);
        distortionMat.uniforms.uTime.value = t;
        distortionMat.uniforms.uStrength.value = distortionStrength;
      }
    }

    if (warmLightRef.current) {
      warmLightRef.current.intensity =
        bookScaleRef.current > 0.1 ? (isInspecting ? 0.85 : hovered ? 0.55 : 0.32) : 0;
    }
  });

  // Dimensions of the ancient tome (meters, realistic Folio proportions)
  const coverW = 0.245;
  const coverH = 0.345;
  const coverThick = 0.012;
  const spineHalfW = 0.032;
  const pageW = 0.224;
  const pageH = 0.322;
  const pageThick = 0.025;

  return (
    <group ref={anchorGroupRef} visible={false}>
      {/* Subtle spatial distortion lens from which the Grimoire materializes */}
      <mesh ref={distortionMeshRef} material={distortionMat} visible={false}>
        <planeGeometry args={[0.56, 0.56]} />
      </mesh>

      {/* Soft warm parchment/brass fill light so leather & corners catch believable specular highlights */}
      <pointLight
        ref={warmLightRef}
        position={[0, 0.12, 0.22]}
        color="#f6d592"
        intensity={0.32}
        distance={2.2}
        decay={2}
      />

      {/* Articulated 3D Ancient Grimoire */}
      <group
        ref={bookSpinGroupRef}
        onPointerOver={(e) => {
          if (grimoireStateRef.current.mode === 'floating') {
            e.stopPropagation();
            setHovered(true);
            onBookHoverChange?.(true);
          }
        }}
        onPointerOut={() => {
          if (hovered) {
            setHovered(false);
            onBookHoverChange?.(false);
          }
        }}
        onClick={(e) => {
          if (grimoireStateRef.current.mode === 'floating') {
            e.stopPropagation();
            onInteractBook?.();
          }
        }}
      >
        {/* ── BOUND LEATHER SPINE & RAISED RIBS ── */}
        <group position={[0, 0, -0.008]}>
          {/* Rounded leather spine cylinder */}
          <mesh material={leatherMat} castShadow receiveShadow scale={[1, 1, 0.42]}>
            <cylinderGeometry args={[spineHalfW + 0.004, spineHalfW + 0.004, coverH, 14]} />
          </mesh>
          {/* 5 raised classical spine ribs */}
          {[-0.125, -0.062, 0, 0.062, 0.125].map((ry, i) => (
            <mesh key={i} position={[0, ry, -0.004]} material={leatherMat} castShadow scale={[1.08, 1, 0.48]}>
              <cylinderGeometry args={[spineHalfW + 0.006, spineHalfW + 0.006, 0.012, 12]} />
            </mesh>
          ))}
          {/* Top & bottom antique brass spine caps */}
          <mesh position={[0, coverH * 0.5 - 0.009, -0.002]} material={brassMat} castShadow>
            <boxGeometry args={[spineHalfW * 2 + 0.014, 0.018, 0.018]} />
          </mesh>
          <mesh position={[0, -coverH * 0.5 + 0.009, -0.002]} material={brassMat} castShadow>
            <boxGeometry args={[spineHalfW * 2 + 0.014, 0.018, 0.018]} />
          </mesh>
          {/* Crimson silk bookmark tail */}
          <mesh
            ref={bookmarkRef}
            position={[0.004, -coverH * 0.5 - 0.042, 0.006]}
            material={ribbonMat}
          >
            <planeGeometry args={[0.018, 0.095]} />
          </mesh>
        </group>

        {/* ── LEFT HINGED COVER & LEFT PAGE BLOCK (Front Cover when closed) ── */}
        <group ref={leftCoverPivotRef} position={[-spineHalfW, 0, 0]}>
          {/* Outer leather board */}
          <mesh
            position={[-coverW * 0.5, 0, -coverThick * 0.5]}
            material={leatherMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[coverW, coverH, coverThick]} />
          </mesh>
          {/* Inner pastedown endpaper */}
          <mesh
            position={[-coverW * 0.5, 0, 0.001]}
            material={innerLiningMat}
            receiveShadow
          >
            <planeGeometry args={[coverW - 0.018, coverH - 0.018]} />
          </mesh>

          {/* Raised Brass Central Arcane Seal on Outer Front Cover */}
          <group position={[-coverW * 0.5, 0, -coverThick - 0.0025]} rotation={[0, Math.PI, 0]}>
            <mesh material={brassMat}>
              <ringGeometry args={[0.048, 0.058, 32]} />
            </mesh>
            <mesh material={brassMat} rotation={[0, 0, Math.PI / 4]}>
              <ringGeometry args={[0.032, 0.039, 4]} />
            </mesh>
            <mesh material={brassMat}>
              <ringGeometry args={[0.032, 0.039, 4]} />
            </mesh>
            <mesh material={brassMat}>
              <circleGeometry args={[0.011, 16]} />
            </mesh>
          </group>

          {/* Brass Corner Guards (Outer Left Edge) */}
          {[1, -1].map((sy) => (
            <group
              key={`l-corner-${sy}`}
              position={[-coverW + 0.018, sy * (coverH * 0.5 - 0.018), -coverThick * 0.5]}
            >
              <mesh material={brassMat} castShadow>
                <boxGeometry args={[0.038, 0.038, coverThick + 0.004]} />
              </mesh>
            </group>
          ))}

          {/* Articulated Brass Clasp on Fore-Edge */}
          <mesh
            ref={claspRef}
            position={[-coverW - 0.002, 0, -coverThick * 0.3]}
            material={brassMat}
            castShadow
          >
            <boxGeometry args={[0.016, 0.046, 0.026]} />
          </mesh>

          {/* Left Stepped Parchment Page Block */}
          <mesh
            position={[-pageW * 0.5 - 0.004, 0, pageThick * 0.5]}
            material={[
              parchmentEdgeMat,
              parchmentEdgeMat,
              parchmentEdgeMat,
              parchmentEdgeMat,
              parchmentFaceMat,
              parchmentFaceMat,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[pageW, pageH, pageThick]} />
          </mesh>

          {/* Fluttering Top Left Curved Parchment Leaf */}
          <group ref={flutterLeafLRef} position={[-0.004, 0, pageThick + 0.0015]}>
            <mesh
              position={[-pageW * 0.49, 0, 0]}
              geometry={curvedLeafLGeo}
              material={parchmentFaceMat}
              castShadow
              receiveShadow
            />
          </group>
        </group>

        {/* ── RIGHT HINGED COVER & RIGHT PAGE BLOCK (Back Cover when closed) ── */}
        <group ref={rightCoverPivotRef} position={[spineHalfW, 0, 0]}>
          {/* Outer leather board */}
          <mesh
            position={[coverW * 0.5, 0, -coverThick * 0.5]}
            material={leatherMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[coverW, coverH, coverThick]} />
          </mesh>
          {/* Inner pastedown endpaper */}
          <mesh
            position={[coverW * 0.5, 0, 0.001]}
            material={innerLiningMat}
            receiveShadow
          >
            <planeGeometry args={[coverW - 0.018, coverH - 0.018]} />
          </mesh>

          {/* Brass Corner Guards (Outer Right Edge) */}
          {[1, -1].map((sy) => (
            <group
              key={`r-corner-${sy}`}
              position={[coverW - 0.018, sy * (coverH * 0.5 - 0.018), -coverThick * 0.5]}
            >
              <mesh material={brassMat} castShadow>
                <boxGeometry args={[0.038, 0.038, coverThick + 0.004]} />
              </mesh>
            </group>
          ))}

          {/* Right Stepped Parchment Page Block */}
          <mesh
            position={[pageW * 0.5 + 0.004, 0, pageThick * 0.5]}
            material={[
              parchmentEdgeMat,
              parchmentEdgeMat,
              parchmentEdgeMat,
              parchmentEdgeMat,
              parchmentFaceMat,
              parchmentFaceMat,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[pageW, pageH, pageThick]} />
          </mesh>

          {/* Fluttering Top Right Curved Parchment Leaf */}
          <group ref={flutterLeafRRef} position={[0.004, 0, pageThick + 0.0015]}>
            <mesh
              position={[pageW * 0.49, 0, 0]}
              geometry={curvedLeafRGeo}
              material={parchmentFaceMat}
              castShadow
              receiveShadow
            />
          </group>
        </group>
      </group>
    </group>
  );
};
