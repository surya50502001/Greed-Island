import * as THREE from 'three';
import { createRng } from '../../gameplay/runner/rng';

const MAX_PARTICLES = 800;
const _tmpCol = new THREE.Color();
const _tmpDir = new THREE.Vector3();

const VERTEX_SHADER = `
  attribute float aSize;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = color;
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (280.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.005) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = dot(uv, uv);
    if (d > 0.25) discard;
    float soft = 1.0 - smoothstep(0.06, 0.25, d);
    gl_FragColor = vec4(vColor, soft * vAlpha);
  }
`;

export class SparkBurstVFX {
  readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly rng = createRng(88421);

  private readonly posAttr: THREE.BufferAttribute;
  private readonly colAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;

  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly velocities = new Float32Array(MAX_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_PARTICLES * 3);
  private readonly sizes = new Float32Array(MAX_PARTICLES);
  private readonly alphas = new Float32Array(MAX_PARTICLES);
  private readonly life = new Float32Array(MAX_PARTICLES);
  private readonly maxLife = new Float32Array(MAX_PARTICLES);
  private cursor = 0;

  constructor() {
    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.positions, 3);
    this.colAttr = new THREE.BufferAttribute(this.colors, 3);
    this.sizeAttr = new THREE.BufferAttribute(this.sizes, 1);
    this.alphaAttr = new THREE.BufferAttribute(this.alphas, 1);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('color', this.colAttr);
    this.geometry.setAttribute('aSize', this.sizeAttr);
    this.geometry.setAttribute('aAlpha', this.alphaAttr);

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  emit(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    count: number,
    colorHex: string,
    speed: number,
    spread: number,
    size = 0.35,
    lifetime = 0.42
  ): void {
    _tmpCol.set(colorHex);
    _tmpDir.set(dx, dy, dz);
    if (_tmpDir.lengthSq() > 1e-6) _tmpDir.normalize();
    else _tmpDir.set(0, 1, 0);

    for (let i = 0; i < count; i++) {
      const idx = this.cursor;
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;

      const i3 = idx * 3;
      this.positions[i3] = x + (this.rng.next() - 0.5) * 0.14;
      this.positions[i3 + 1] = y + (this.rng.next() - 0.5) * 0.14;
      this.positions[i3 + 2] = z + (this.rng.next() - 0.5) * 0.14;

      const sp = speed * (0.55 + this.rng.next() * 0.85);
      this.velocities[i3] = (_tmpDir.x + (this.rng.next() - 0.5) * spread) * sp;
      this.velocities[i3 + 1] = (_tmpDir.y + (this.rng.next() - 0.5) * spread) * sp;
      this.velocities[i3 + 2] = (_tmpDir.z + (this.rng.next() - 0.5) * spread) * sp;

      this.colors[i3] = _tmpCol.r;
      this.colors[i3 + 1] = _tmpCol.g;
      this.colors[i3 + 2] = _tmpCol.b;

      this.sizes[idx] = size * (0.7 + this.rng.next() * 0.6);
      const l = lifetime * (0.65 + this.rng.next() * 0.6);
      this.life[idx] = l;
      this.maxLife[idx] = l;
      this.alphas[idx] = 1;
    }
  }

  update(dt: number): void {
    let anyAlive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const rem = this.life[i];
      if (rem <= 0) {
        this.alphas[i] = 0;
        continue;
      }
      anyAlive = true;
      const next = rem - dt;
      this.life[i] = next;
      if (next <= 0) {
        this.alphas[i] = 0;
        continue;
      }
      const i3 = i * 3;
      this.velocities[i3 + 1] -= 9.5 * dt;
      this.positions[i3] += this.velocities[i3] * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += this.velocities[i3 + 2] * dt;
      this.alphas[i] = next / this.maxLife[i];
    }

    if (anyAlive || this.posAttr.version === 0) {
      this.posAttr.needsUpdate = true;
      this.colAttr.needsUpdate = true;
      this.sizeAttr.needsUpdate = true;
      this.alphaAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

