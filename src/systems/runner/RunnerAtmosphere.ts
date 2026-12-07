import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const _sunOffset = new THREE.Vector3(48, 72, 32);
const _rimOffset = new THREE.Vector3();

function createSkyCanvasTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#6fb3f2');
  grad.addColorStop(0.55, '#a8d3f7');
  grad.addColorStop(0.85, '#dceeff');
  grad.addColorStop(1.0, '#eddcc4');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class RunnerAtmosphere {
  private readonly skyTex: THREE.CanvasTexture;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly rim: THREE.DirectionalLight;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene, renderer?: THREE.WebGLRenderer) {
    this.scene = scene;
    this.skyTex = createSkyCanvasTexture();
    scene.background = this.skyTex;
    scene.fog = new THREE.Fog('#dfe9f3', 140, 950);

    this.hemi = new THREE.HemisphereLight('#d6ebff', '#a9845a', 0.9);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 220;
    this.sun.shadow.camera.left = -40;
    this.sun.shadow.camera.right = 40;
    this.sun.shadow.camera.top = 40;
    this.sun.shadow.camera.bottom = -40;
    this.sun.shadow.bias = -0.0005;
    this.sun.position.copy(_sunOffset);
    scene.add(this.sun);
    scene.add(this.sun.target);

    this.rim = new THREE.DirectionalLight('#dfe8ff', 1.1);
    this.rim.position.set(-16, 18, -24);
    scene.add(this.rim);
    scene.add(this.rim.target);

    if (renderer) {
      this.initEnvironment(renderer);
    }
  }

  initEnvironment(renderer: THREE.WebGLRenderer): void {
    if (this.envRT) return;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    this.envRT = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.5;
    room.dispose();
    pmrem.dispose();
  }

  update(playerPos: THREE.Vector3, playerForward: THREE.Vector3): void {
    this.sun.position.copy(playerPos).add(_sunOffset);
    this.sun.target.position.copy(playerPos);
    this.sun.target.updateMatrixWorld();

    _rimOffset.copy(playerPos).addScaledVector(playerForward, -14);
    _rimOffset.y += 12;
    this.rim.position.copy(_rimOffset);
    this.rim.target.position.copy(playerPos);
    this.rim.target.updateMatrixWorld();
  }

  dispose(): void {
    this.skyTex.dispose();
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    this.scene.environment = null;
  }
}

