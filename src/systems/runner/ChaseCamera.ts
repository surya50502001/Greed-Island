import * as THREE from 'three';
import { createRng } from '../../gameplay/runner/rng';

const _desiredPos = new THREE.Vector3();
const _desiredLook = new THREE.Vector3();
const _curPos = new THREE.Vector3();
const _curLook = new THREE.Vector3();
const _camUp = new THREE.Vector3(0, 1, 0);
const _rollQuat = new THREE.Quaternion();
const _viewDir = new THREE.Vector3();

export class ChaseCamera {
  private readonly rng = createRng(55123);
  private initialized = false;
  private shakeStrength = 0;
  private currentFov = 62;
  private currentRoll = 0;

  addShake(amount: number): void {
    this.shakeStrength = Math.min(0.85, Math.max(this.shakeStrength, amount));
  }

  snap(playerPos: THREE.Vector3, forward: THREE.Vector3, up: THREE.Vector3): void {
    _curPos
      .copy(playerPos)
      .addScaledVector(forward, -7.5)
      .addScaledVector(up, 3.2);
    _curLook
      .copy(playerPos)
      .addScaledVector(forward, 10.0)
      .addScaledVector(up, 1.2);
    this.initialized = true;
    this.currentRoll = 0;
    this.currentFov = 62;
    this.shakeStrength = 0;
  }

  update(
    camera: THREE.PerspectiveCamera,
    playerPos: THREE.Vector3,
    forward: THREE.Vector3,
    up: THREE.Vector3,
    speed: number,
    boosting: boolean,
    trackBank: number,
    dt: number
  ): void {
    if (!this.initialized) {
      this.snap(playerPos, forward, up);
    }

    _desiredPos
      .copy(playerPos)
      .addScaledVector(forward, -7.5)
      .addScaledVector(up, 3.2);
    _desiredLook
      .copy(playerPos)
      .addScaledVector(forward, 10.0)
      .addScaledVector(up, 1.2);

    const posAlpha = 1 - Math.exp(-8 * dt);
    const lookAlpha = 1 - Math.exp(-12 * dt);

    _curPos.lerp(_desiredPos, posAlpha);
    _curLook.lerp(_desiredLook, lookAlpha);

    camera.position.copy(_curPos);
    if (this.shakeStrength > 0.005) {
      camera.position.x += (this.rng.next() - 0.5) * this.shakeStrength;
      camera.position.y += (this.rng.next() - 0.5) * this.shakeStrength * 0.7;
      this.shakeStrength *= Math.exp(-10 * dt);
    } else {
      this.shakeStrength = 0;
    }

    camera.up.set(0, 1, 0);
    camera.lookAt(_curLook);

    // Subtle banked roll (<= 40% of track bank)
    const targetRoll = -trackBank * 0.35;
    this.currentRoll += (targetRoll - this.currentRoll) * Math.min(1, 7 * dt);
    if (Math.abs(this.currentRoll) > 1e-4) {
      _viewDir.subVectors(_curLook, _curPos).normalize();
      _rollQuat.setFromAxisAngle(_viewDir, this.currentRoll);
      camera.quaternion.premultiply(_rollQuat);
    }

    // Dynamic FOV (62 -> 74)
    const speedFrac = Math.min(1, Math.max(0, (speed - 14) / 34));
    const targetFov = 62 + speedFrac * 8 + (boosting ? 4 : 0);
    const prevFov = this.currentFov;
    this.currentFov += (targetFov - this.currentFov) * Math.min(1, 6 * dt);
    if (Math.abs(this.currentFov - camera.fov) > 0.05 || Math.abs(this.currentFov - prevFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }
    void _camUp;
  }
}

