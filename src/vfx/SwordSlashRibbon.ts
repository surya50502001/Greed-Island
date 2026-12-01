import * as THREE from 'three';

const MAX_RIBBON_SAMPLES = 32;

const _tmpDirA = new THREE.Vector3();
const _tmpDirB = new THREE.Vector3();
const _tmpMidBase = new THREE.Vector3();
const _tmpMidTip = new THREE.Vector3();
const _tmpCurBase = new THREE.Vector3();
const _tmpCurTip = new THREE.Vector3();
const _tmpLastBase = new THREE.Vector3();
const _tmpLastTip = new THREE.Vector3();

/**
 * Dynamic blade-following anime slash ribbon trail.
 * Maintains a fixed-size ring/shift buffer of (base, tip) sample pairs in local character space
 * with zero per-frame allocations and a NaN-safe additive HDR shader for UnrealBloomPass.
 */
export class SwordSlashRibbon {
  public readonly geometry: THREE.BufferGeometry;
  public readonly material: THREE.ShaderMaterial;

  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly posAttr: THREE.BufferAttribute;
  private readonly uvAttr: THREE.BufferAttribute;

  private sampleCount = 0;
  private opacity = 0;

  constructor() {
    const vertCount = MAX_RIBBON_SAMPLES * 2;
    this.positions = new Float32Array(vertCount * 3);
    this.uvs = new Float32Array(vertCount * 2);

    const indices: number[] = [];
    for (let i = 0; i < MAX_RIBBON_SAMPLES - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.uvAttr = new THREE.BufferAttribute(this.uvs, 2);
    this.uvAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('uv', this.uvAttr);
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);
    // Keep a generous bounding sphere so frustum culling never clips active sword arcs
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 4.5);

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColorCore: { value: new THREE.Color('#ffffff') },
        uColorEdge: { value: new THREE.Color('#67e8f9') },
        uOpacity: { value: 0.0 },
        uTime: { value: 0.0 },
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
          float uClamp = clamp(vUv.x, 0.0, 1.0);
          float vClamp = clamp(vUv.y, 0.0, 1.0);

          // Fade smoothly from tail (u=0) to leading edge (u=1), with crisp leading tip taper
          float tailFade = pow(max(uClamp, 0.0), 1.35);
          float leadSoft = 1.0 - smoothstep(0.96, 1.0, uClamp);

          // Strongest sheen strictly along the outer cutting edge (v -> 1), feathering cleanly near blade spine
          float innerFade = smoothstep(0.32, 0.62, vClamp);
          float outerSoft = 1.0 - smoothstep(0.94, 1.0, vClamp);
          float edgeCore = pow(clamp(smoothstep(0.65, 0.96, vClamp), 0.0, 1.0), 1.5);

          float streaks = 0.82 + 0.18 * sin(vClamp * 22.0 - uClamp * 10.0 + uTime * 18.0);
          float alpha = clamp(tailFade * leadSoft * innerFade * outerSoft * streaks * uOpacity * 0.78, 0.0, 1.0);

          vec3 col = mix(uColorEdge, uColorCore, edgeCore) * 1.25;
          gl_FragColor = vec4(max(col, vec3(0.0)), alpha);
        }
      `,
    });
  }

  private appendRaw(base: THREE.Vector3, tip: THREE.Vector3): void {
    if (this.sampleCount >= MAX_RIBBON_SAMPLES) {
      // Shift samples left by 1 pair (2 vertices = 6 floats)
      this.positions.copyWithin(0, 6, MAX_RIBBON_SAMPLES * 6);
      this.sampleCount = MAX_RIBBON_SAMPLES - 1;
    }

    const offset = this.sampleCount * 6;
    this.positions[offset] = base.x;
    this.positions[offset + 1] = base.y;
    this.positions[offset + 2] = base.z;
    this.positions[offset + 3] = tip.x;
    this.positions[offset + 4] = tip.y;
    this.positions[offset + 5] = tip.z;
    this.sampleCount++;
  }

  /**
   * Pushes the current frame's blade [base -> tip] segment (in local ribbon space).
   * Inserts an arc-preserving midpoint sample so fast swings render curved anime crescents.
   */
  public pushSample(base: THREE.Vector3, tip: THREE.Vector3): void {
    _tmpCurBase.copy(base);
    // Match exact physical blade length (no oversized crescent bloat)
    _tmpDirA.subVectors(tip, base);
    _tmpCurTip.copy(base).addScaledVector(_tmpDirA, 1.0);

    if (this.sampleCount > 0) {
      const lastOff = (this.sampleCount - 1) * 6;
      _tmpLastBase.set(
        this.positions[lastOff],
        this.positions[lastOff + 1],
        this.positions[lastOff + 2]
      );
      _tmpLastTip.set(
        this.positions[lastOff + 3],
        this.positions[lastOff + 4],
        this.positions[lastOff + 5]
      );

      // Avoid degenerate zero-area quads when hit-stop pauses motion
      if (_tmpLastTip.distanceToSquared(_tmpCurTip) < 0.0004 && _tmpLastBase.distanceToSquared(_tmpCurBase) < 0.0004) {
        return;
      }

      // Interpolate 1 spherical-length-preserved midpoint for curved arc smoothing
      _tmpDirA.subVectors(_tmpLastTip, _tmpLastBase);
      _tmpDirB.subVectors(_tmpCurTip, _tmpCurBase);
      const lenA = _tmpDirA.length();
      const lenB = _tmpDirB.length();
      if (lenA > 0.01 && lenB > 0.01) {
        const midLen = (lenA + lenB) * 0.5;
        _tmpMidBase.addVectors(_tmpLastBase, _tmpCurBase).multiplyScalar(0.5);
        _tmpDirA.normalize();
        _tmpDirB.normalize();
        _tmpMidTip.addVectors(_tmpDirA, _tmpDirB);
        if (_tmpMidTip.lengthSq() > 0.0001) {
          _tmpMidTip.normalize().multiplyScalar(midLen).add(_tmpMidBase);
        } else {
          _tmpMidTip.addVectors(_tmpLastTip, _tmpCurTip).multiplyScalar(0.5);
        }
        this.appendRaw(_tmpMidBase, _tmpMidTip);
      }
    }

    this.appendRaw(_tmpCurBase, _tmpCurTip);
    this.opacity = 1.0;
    this.syncBuffers();
  }

  /** Smoothly fades out remaining samples after the active hit window ends. Returns true while still visible. */
  public fadeOut(dt: number): boolean {
    if (this.sampleCount < 2 || this.opacity <= 0.01) {
      this.opacity = 0;
      this.geometry.setDrawRange(0, 0);
      this.material.uniforms.uOpacity.value = 0;
      return false;
    }
    this.opacity = Math.max(0, this.opacity - dt * 7.8);
    this.material.uniforms.uOpacity.value = this.opacity;
    return this.opacity > 0.01;
  }

  public setStyle(coreHex: string, edgeHex: string, opacityScale: number, time: number): void {
    this.material.uniforms.uColorCore.value.set(coreHex);
    this.material.uniforms.uColorEdge.value.set(edgeHex);
    this.material.uniforms.uOpacity.value = Math.max(0, this.opacity * opacityScale);
    this.material.uniforms.uTime.value = time;
  }

  public reset(): void {
    this.sampleCount = 0;
    this.opacity = 0;
    this.geometry.setDrawRange(0, 0);
    this.material.uniforms.uOpacity.value = 0;
  }

  private syncBuffers(): void {
    if (this.sampleCount < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    const denom = this.sampleCount - 1;
    for (let i = 0; i < this.sampleCount; i++) {
      const u = i / denom;
      const uvOff = i * 4;
      this.uvs[uvOff] = u;
      this.uvs[uvOff + 1] = 0;
      this.uvs[uvOff + 2] = u;
      this.uvs[uvOff + 3] = 1;
    }

    this.posAttr.needsUpdate = true;
    this.uvAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, (this.sampleCount - 1) * 6);
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
