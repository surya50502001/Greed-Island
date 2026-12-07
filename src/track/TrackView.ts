import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RUNNER_ASSETS } from '../core/runnerAssets';
import { createRng } from '../gameplay/runner/rng';
import { CurvyTrackSystem, ObstacleType } from './CurvyTrackSystem';
import { TrackPropGeometries, buildDeckGeometry, createTrackPropGeometries } from './trackGeometry';
import { GROUND_Y } from './trackLayout';
import { TrackTextureSet, createTrackTextures } from './trackTextures';

interface ObstacleInstanceRef {
  type: ObstacleType;
  instanceIndex: number;
}

const _matZero = new THREE.Matrix4().makeScale(0, 0, 0);
const _matTemp = new THREE.Matrix4();
const _quatSpin = new THREE.Quaternion();
const _quatBase = new THREE.Quaternion();
const _vecPos = new THREE.Vector3();
const _vecUp = new THREE.Vector3();
const _vecLeft = new THREE.Vector3();
const _vecScale = new THREE.Vector3(1, 1, 1);

export class TrackView {
  readonly group = new THREE.Group();
  private readonly track: CurvyTrackSystem;
  private readonly textures: TrackTextureSet;
  private readonly props: TrackPropGeometries;
  private readonly deckGeos: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly obstacleMeshes = new Map<ObstacleType, THREE.InstancedMesh>();
  private readonly obstacleRefs: ObstacleInstanceRef[] = [];
  private readonly coinMesh: THREE.InstancedMesh;
  private readonly coinBaseQuats: THREE.Quaternion[] = [];
  private readonly coinUps: THREE.Vector3[] = [];
  private readonly rockMeshes: THREE.InstancedMesh[] = [];
  private disposed = false;

  constructor(track: CurvyTrackSystem) {
    this.track = track;
    this.textures = createTrackTextures();
    this.props = createTrackPropGeometries();

    // Shared deck materials
    const deckTopMat = new THREE.MeshStandardMaterial({
      map: this.textures.deck,
      roughness: 0.78,
      metalness: 0.08,
    });
    const deckTrimMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.62,
      metalness: 0.25,
    });
    this.materials.push(deckTopMat, deckTrimMat);

    // 1. Build deck mesh per path
    for (let i = 0; i < track.paths.length; i++) {
      const path = track.paths[i];
      const geo = buildDeckGeometry(path, 2);
      this.deckGeos.push(geo);
      const mesh = new THREE.Mesh(geo, [deckTopMat, deckTrimMat]);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      mesh.name = `TrackDeck_${path.name}`;
      this.group.add(mesh);
    }

    // 2. Ground plane at y = GROUND_Y
    const groundGeo = new THREE.PlaneGeometry(4000, 4000);
    groundGeo.rotateX(-Math.PI / 2);
    this.deckGeos.push(groundGeo);
    const groundMat = new THREE.MeshStandardMaterial({
      map: this.textures.ground,
      roughness: 0.94,
      metalness: 0.02,
    });
    this.materials.push(groundMat);
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = GROUND_Y;
    groundMesh.receiveShadow = true;
    this.group.add(groundMesh);

    // 3. Obstacles grouped into InstancedMeshes by type
    const obsBuckets: Record<ObstacleType, number[]> = {
      barrierLow: [],
      gantry: [],
      wall: [],
      hazard: [],
      ramp: [],
      boost: [],
    };
    for (let i = 0; i < track.obstacles.length; i++) {
      obsBuckets[track.obstacles[i].type].push(i);
    }

    const obsMats: Record<ObstacleType, THREE.MeshStandardMaterial> = {
      barrierLow: new THREE.MeshStandardMaterial({
        color: '#ff5a1f',
        map: this.textures.chevron,
        roughness: 0.52,
        metalness: 0.2,
      }),
      gantry: new THREE.MeshStandardMaterial({
        color: '#2b2f36',
        map: this.textures.hazard,
        roughness: 0.48,
        metalness: 0.38,
      }),
      wall: new THREE.MeshStandardMaterial({
        color: '#8a94a0',
        roughness: 0.8,
        metalness: 0.15,
      }),
      hazard: new THREE.MeshStandardMaterial({
        map: this.textures.hazard,
        roughness: 0.65,
        metalness: 0.1,
        emissive: '#3a1a00',
        emissiveIntensity: 0.35,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
      ramp: new THREE.MeshStandardMaterial({
        color: '#ffc21a',
        map: this.textures.hazard,
        roughness: 0.45,
        metalness: 0.22,
      }),
      boost: new THREE.MeshStandardMaterial({
        map: this.textures.boost,
        roughness: 0.45,
        metalness: 0.15,
        emissive: '#355c08',
        emissiveIntensity: 0.45,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    };

    const obsGeos: Record<ObstacleType, THREE.BufferGeometry> = {
      barrierLow: this.props.barrierLow,
      gantry: this.props.gantry,
      wall: this.props.wall,
      hazard: this.props.hazard,
      ramp: this.props.ramp,
      boost: this.props.boost,
    };

    const obsTypes: ObstacleType[] = ['barrierLow', 'gantry', 'wall', 'hazard', 'ramp', 'boost'];
    this.obstacleRefs.length = track.obstacles.length;

    for (const type of obsTypes) {
      const mat = obsMats[type];
      this.materials.push(mat);
      const list = obsBuckets[type];
      if (list.length === 0) continue;

      const im = new THREE.InstancedMesh(obsGeos[type], mat, list.length);
      im.castShadow = type !== 'hazard' && type !== 'boost';
      im.receiveShadow = true;
      im.frustumCulled = false;

      for (let idx = 0; idx < list.length; idx++) {
        const obsId = list[idx];
        const obs = track.obstacles[obsId];
        im.setMatrixAt(idx, obs.alive ? obs.matrix : _matZero);
        this.obstacleRefs[obsId] = { type, instanceIndex: idx };
      }
      im.instanceMatrix.needsUpdate = true;
      this.obstacleMeshes.set(type, im);
      this.group.add(im);
    }

    // 4. Coins InstancedMesh
    const coinMat = new THREE.MeshStandardMaterial({
      color: '#ffc93a',
      metalness: 0.85,
      roughness: 0.25,
      emissive: '#5a3d00',
      emissiveIntensity: 0.55,
    });
    this.materials.push(coinMat);
    const coinCount = Math.max(1, track.coins.length);
    this.coinMesh = new THREE.InstancedMesh(this.props.coin, coinMat, coinCount);
    this.coinMesh.castShadow = true;
    this.coinMesh.frustumCulled = false;

    const frame = {
      pos: new THREE.Vector3(),
      tan: new THREE.Vector3(),
      side: new THREE.Vector3(),
      up: new THREE.Vector3(),
      ratio: 1,
      bank: 0,
    };
    for (let i = 0; i < track.coins.length; i++) {
      const coin = track.coins[i];
      track.sampleFrame(coin.trackId, coin.s, frame);
      _vecLeft.copy(frame.side).multiplyScalar(-1);
      _matTemp.makeBasis(_vecLeft, frame.up, frame.tan);
      const q = new THREE.Quaternion().setFromRotationMatrix(_matTemp);
      this.coinBaseQuats.push(q);
      this.coinUps.push(frame.up.clone());
      _matTemp.setPosition(coin.worldPos);
      this.coinMesh.setMatrixAt(i, coin.alive ? _matTemp : _matZero);
    }
    this.coinMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.coinMesh);

    // 5. Support Pylons under elevated decks every 14m where deck > GROUND_Y + 2
    const pylonMatrices: THREE.Matrix4[] = [];
    for (let p = 0; p < track.paths.length; p++) {
      const path = track.paths[p];
      const step = 14;
      for (let i = 0; i < path.count; i += step) {
        const px = path.pos[i * 3];
        const py = path.pos[i * 3 + 1];
        const pz = path.pos[i * 3 + 2];
        const height = py - 0.75 - GROUND_Y;
        if (height > 2.0) {
          const m = new THREE.Matrix4();
          m.makeScale(1, height, 1);
          m.setPosition(px, GROUND_Y, pz);
          pylonMatrices.push(m);
        }
      }
    }
    if (pylonMatrices.length > 0) {
      const pylonMat = new THREE.MeshStandardMaterial({
        color: '#b9b2a4',
        roughness: 0.85,
        metalness: 0.1,
      });
      this.materials.push(pylonMat);
      const pylonMesh = new THREE.InstancedMesh(this.props.pylon, pylonMat, pylonMatrices.length);
      pylonMesh.castShadow = true;
      pylonMesh.receiveShadow = true;
      pylonMesh.frustumCulled = false;
      for (let i = 0; i < pylonMatrices.length; i++) {
        pylonMesh.setMatrixAt(i, pylonMatrices[i]);
      }
      pylonMesh.instanceMatrix.needsUpdate = true;
      this.group.add(pylonMesh);
    }

    // 6. Branch switch chevron decals on main + branches at sStart & sEnd
    const decalMatrices: THREE.Matrix4[] = [];
    for (let p = 1; p < track.paths.length; p++) {
      const b = track.paths[p];
      const seamPositions = [b.sStart + 5, b.sEnd - 6];
      for (const sVal of seamPositions) {
        track.sampleFrame(0, sVal, frame);
        const edgeLaneX = b.sideSign * 2.6;
        _vecPos.copy(frame.pos).addScaledVector(frame.side, edgeLaneX);
        _vecLeft.copy(frame.side).multiplyScalar(-1);
        const m = new THREE.Matrix4().makeBasis(_vecLeft, frame.up, frame.tan);
        m.setPosition(_vecPos);
        decalMatrices.push(m);
      }
    }
    if (decalMatrices.length > 0) {
      const decalMat = new THREE.MeshBasicMaterial({
        map: this.textures.switchArrow,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      this.materials.push(decalMat);
      const decalMesh = new THREE.InstancedMesh(
        this.props.switchDecal,
        decalMat,
        decalMatrices.length
      );
      decalMesh.frustumCulled = false;
      for (let i = 0; i < decalMatrices.length; i++) {
        decalMesh.setMatrixAt(i, decalMatrices[i]);
      }
      decalMesh.instanceMatrix.needsUpdate = true;
      this.group.add(decalMesh);
    }
  }

  async loadSceneryRocks(): Promise<void> {
    const loader = new GLTFLoader();
    const rng = createRng(7711);
    const main = this.track.paths[0];

    // Precompute valid scatter matrices (120 boulders across the rock models)
    const placements: THREE.Matrix4[] = [];
    let attempts = 0;
    while (placements.length < 120 && attempts < 1800) {
      attempts++;
      const rx = rng.range(-390, 440);
      const rz = rng.range(-160, 440);
      let tooClose = false;
      for (let i = 0; i < main.count; i += 6) {
        const dx = rx - main.pos[i * 3];
        const dz = rz - main.pos[i * 3 + 2];
        if (dx * dx + dz * dz < 26 * 26) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      const scale = rng.range(3.0, 14.0);
      const yaw = rng.range(0, Math.PI * 2);
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(rx, GROUND_Y - 0.35, rz),
        q,
        new THREE.Vector3(scale, scale * rng.range(0.7, 1.2), scale)
      );
      placements.push(m);
    }

    const perRock = Math.ceil(placements.length / RUNNER_ASSETS.rockGlbs.length);
    for (let r = 0; r < RUNNER_ASSETS.rockGlbs.length; r++) {
      if (this.disposed) return;
      try {
        const gltf = await loader.loadAsync(RUNNER_ASSETS.rockGlbs[r]);
        if (this.disposed) return;
        let foundMesh: THREE.Mesh | null = null;
        gltf.scene.traverse((obj) => {
          if (!foundMesh && (obj as THREE.Mesh).isMesh) {
            foundMesh = obj as THREE.Mesh;
          }
        });
        if (!foundMesh) continue;
        const mesh = foundMesh as THREE.Mesh;
        const start = r * perRock;
        const end = Math.min(placements.length, start + perRock);
        const count = end - start;
        if (count <= 0) continue;

        const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const im = new THREE.InstancedMesh(mesh.geometry, mat, count);
        im.castShadow = true;
        im.receiveShadow = true;
        im.frustumCulled = false;
        for (let i = 0; i < count; i++) {
          im.setMatrixAt(i, placements[start + i]);
        }
        im.instanceMatrix.needsUpdate = true;
        this.rockMeshes.push(im);
        this.group.add(im);
      } catch {
        // Ignore missing optional scenery rocks
      }
    }
  }

  setObstacleAlive(id: number, alive: boolean): void {
    const ref = this.obstacleRefs[id];
    if (!ref) return;
    const im = this.obstacleMeshes.get(ref.type);
    if (!im) return;
    im.setMatrixAt(ref.instanceIndex, alive ? this.track.obstacles[id].matrix : _matZero);
    im.instanceMatrix.needsUpdate = true;
  }

  setCoinAlive(id: number, alive: boolean): void {
    const coin = this.track.coins[id];
    if (!coin) return;
    if (!alive) {
      this.coinMesh.setMatrixAt(id, _matZero);
      this.coinMesh.instanceMatrix.needsUpdate = true;
    } else {
      _matTemp.compose(coin.worldPos, this.coinBaseQuats[id], _vecScale);
      this.coinMesh.setMatrixAt(id, _matTemp);
      this.coinMesh.instanceMatrix.needsUpdate = true;
    }
  }

  update(timeSec: number): void {
    // Scroll hazard & boost UV slightly for dynamic readability
    this.textures.hazard.offset.y = -(timeSec * 0.5) % 1;
    this.textures.boost.offset.y = -(timeSec * 2.2) % 1;

    // Spin alive coins cleanly about their track up vector (zero alloc)
    const coins = this.track.coins;
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (!c.alive) continue;
      _vecUp.copy(this.coinUps[i]);
      const angle = timeSec * 3.0 + i * 0.35;
      _quatSpin.setFromAxisAngle(_vecUp, angle);
      _quatBase.copy(_quatSpin).multiply(this.coinBaseQuats[i]);
      _vecPos.copy(c.worldPos).addScaledVector(_vecUp, Math.sin(timeSec * 3.5 + i) * 0.08);
      _matTemp.compose(_vecPos, _quatBase, _vecScale);
      this.coinMesh.setMatrixAt(i, _matTemp);
    }
    this.coinMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.disposed = true;
    this.textures.dispose();
    this.props.dispose();
    for (const g of this.deckGeos) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
