import * as THREE from 'three';
import { MINE_POOL_SIZE, PROJECTILE_POOL_SIZE } from './constants';

export interface ProjectileSlot {
  alive: boolean;
  ownerIndex: number;
  damage: number;
  life: number;
  pierce: boolean;
  trackId: number;
  sApprox: number;
  colorHex: string;
  lastHitRunner: number;
  readonly pos: THREE.Vector3;
  readonly prevPos: THREE.Vector3;
  readonly vel: THREE.Vector3;
}

export interface MineSlot {
  alive: boolean;
  trackId: number;
  s: number;
  laneX: number;
  ownerIndex: number;
  life: number;
  readonly worldPos: THREE.Vector3;
  readonly up: THREE.Vector3;
}

const _ab = new THREE.Vector3();
const _ac = new THREE.Vector3();
const _closest = new THREE.Vector3();

/**
 * Exact segment-to-sphere intersection test using zero heap allocations.
 */
export function segmentSphereHit(
  a: THREE.Vector3,
  b: THREE.Vector3,
  center: THREE.Vector3,
  radius: number
): boolean {
  _ab.subVectors(b, a);
  _ac.subVectors(center, a);
  const abLenSq = _ab.lengthSq();
  if (abLenSq <= 1e-8) {
    return _ac.lengthSq() <= radius * radius;
  }
  let t = _ac.dot(_ab) / abLenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  _closest.copy(a).addScaledVector(_ab, t);
  return _closest.distanceToSquared(center) <= radius * radius;
}

export class ProjectilePool {
  readonly items: ProjectileSlot[] = [];
  readonly mines: MineSlot[] = [];
  activeCount = 0;

  constructor() {
    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      this.items.push({
        alive: false,
        ownerIndex: -1,
        damage: 0,
        life: 0,
        pierce: false,
        trackId: 0,
        sApprox: 0,
        colorHex: '#ffd23f',
        lastHitRunner: -1,
        pos: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
      });
    }

    for (let i = 0; i < MINE_POOL_SIZE; i++) {
      this.mines.push({
        alive: false,
        trackId: 0,
        s: 0,
        laneX: 0,
        ownerIndex: -1,
        life: 0,
        worldPos: new THREE.Vector3(),
        up: new THREE.Vector3(0, 1, 0),
      });
    }
  }

  clear(): void {
    for (let i = 0; i < this.items.length; i++) {
      this.items[i].alive = false;
    }
    for (let i = 0; i < this.mines.length; i++) {
      this.mines[i].alive = false;
    }
    this.activeCount = 0;
  }

  spawnProjectile(
    ownerIndex: number,
    posX: number,
    posY: number,
    posZ: number,
    velX: number,
    velY: number,
    velZ: number,
    damage: number,
    pierce: boolean,
    trackId: number,
    sApprox: number,
    colorHex: string
  ): boolean {
    for (let i = 0; i < this.items.length; i++) {
      const slot = this.items[i];
      if (!slot.alive) {
        slot.alive = true;
        slot.ownerIndex = ownerIndex;
        slot.pos.set(posX, posY, posZ);
        slot.prevPos.set(posX, posY, posZ);
        slot.vel.set(velX, velY, velZ);
        slot.damage = damage;
        slot.life = 0.9;
        slot.pierce = pierce;
        slot.trackId = trackId;
        slot.sApprox = sApprox;
        slot.colorHex = colorHex;
        slot.lastHitRunner = -1;
        this.activeCount++;
        return true;
      }
    }
    return false;
  }

  spawnMine(
    ownerIndex: number,
    trackId: number,
    s: number,
    laneX: number,
    worldPos: THREE.Vector3,
    up: THREE.Vector3
  ): boolean {
    for (let i = 0; i < this.mines.length; i++) {
      const m = this.mines[i];
      if (!m.alive) {
        m.alive = true;
        m.ownerIndex = ownerIndex;
        m.trackId = trackId;
        m.s = s;
        m.laneX = laneX;
        m.life = 18;
        m.worldPos.copy(worldPos);
        m.up.copy(up);
        return true;
      }
    }
    return false;
  }
}

