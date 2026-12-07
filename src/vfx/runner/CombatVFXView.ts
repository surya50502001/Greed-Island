import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MINE_POOL_SIZE, PROJECTILE_POOL_SIZE } from '../../gameplay/runner/constants';
import { ProjectilePool } from '../../gameplay/runner/ProjectilePool';

const _matZero = new THREE.Matrix4().makeScale(0, 0, 0);
const _matTemp = new THREE.Matrix4();
const _quatTemp = new THREE.Quaternion();
const _dirTemp = new THREE.Vector3();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _scaleOne = new THREE.Vector3(1, 1, 1);
const _colTemp = new THREE.Color();

export class CombatVFXView {
  readonly group = new THREE.Group();
  private readonly tracerGeo: THREE.BufferGeometry;
  private readonly tracerMat: THREE.MeshBasicMaterial;
  private readonly tracerMesh: THREE.InstancedMesh;

  private readonly mineGeo: THREE.BufferGeometry;
  private readonly mineMat: THREE.MeshStandardMaterial;
  private readonly mineMesh: THREE.InstancedMesh;

  constructor() {
    // Crossed-plane tracer geometry (1.6m long along Z)
    const p1 = new THREE.PlaneGeometry(0.11, 1.6);
    p1.rotateX(Math.PI / 2);
    const p2 = new THREE.PlaneGeometry(0.11, 1.6);
    p2.rotateX(Math.PI / 2);
    p2.rotateZ(Math.PI / 2);
    this.tracerGeo = mergeGeometries([p1, p2]);
    p1.dispose();
    p2.dispose();

    this.tracerMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
    });
    this.tracerMesh = new THREE.InstancedMesh(
      this.tracerGeo,
      this.tracerMat,
      PROJECTILE_POOL_SIZE
    );
    this.tracerMesh.frustumCulled = false;
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      this.tracerMesh.setMatrixAt(i, _matZero);
      this.tracerMesh.setColorAt(i, _colTemp.set('#ffd23f'));
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.tracerMesh);

    // Authored Lathe mine puck (zero CylinderGeometry)
    const minePts: THREE.Vector2[] = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.36, 0),
      new THREE.Vector2(0.38, 0.06),
      new THREE.Vector2(0.28, 0.13),
      new THREE.Vector2(0.14, 0.16),
      new THREE.Vector2(0, 0.17),
    ];
    this.mineGeo = new THREE.LatheGeometry(minePts, 14);
    this.mineGeo.computeVertexNormals();
    this.mineMat = new THREE.MeshStandardMaterial({
      color: '#23262b',
      emissive: '#ff4818',
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.5,
    });
    this.mineMesh = new THREE.InstancedMesh(this.mineGeo, this.mineMat, MINE_POOL_SIZE);
    this.mineMesh.frustumCulled = false;
    for (let i = 0; i < MINE_POOL_SIZE; i++) {
      this.mineMesh.setMatrixAt(i, _matZero);
    }
    this.mineMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.mineMesh);
  }

  update(pool: ProjectilePool, timeSec: number): void {
    const items = pool.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (!p.alive) {
        this.tracerMesh.setMatrixAt(i, _matZero);
        continue;
      }
      _dirTemp.copy(p.vel).normalize();
      _quatTemp.setFromUnitVectors(_zAxis, _dirTemp);
      _matTemp.compose(p.pos, _quatTemp, _scaleOne);
      this.tracerMesh.setMatrixAt(i, _matTemp);
      _colTemp.set(p.colorHex);
      this.tracerMesh.setColorAt(i, _colTemp);
    }
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    if (this.tracerMesh.instanceColor) {
      this.tracerMesh.instanceColor.needsUpdate = true;
    }

    const mines = pool.mines;
    for (let i = 0; i < mines.length; i++) {
      const m = mines[i];
      if (!m.alive) {
        this.mineMesh.setMatrixAt(i, _matZero);
        continue;
      }
      _quatTemp.setFromUnitVectors(_yAxis, m.up);
      _matTemp.compose(m.worldPos, _quatTemp, _scaleOne);
      this.mineMesh.setMatrixAt(i, _matTemp);
    }
    this.mineMesh.instanceMatrix.needsUpdate = true;
    this.mineMat.emissiveIntensity = 0.45 + 0.65 * (0.5 + 0.5 * Math.sin(timeSec * 12));
  }

  dispose(): void {
    this.tracerGeo.dispose();
    this.tracerMat.dispose();
    this.mineGeo.dispose();
    this.mineMat.dispose();
  }
}

