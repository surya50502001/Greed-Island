import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CyborgPalette, ProstheticSlot } from '../core/cyborgRoster';
import { RUNNER_ASSETS } from '../core/runnerAssets';
import { ResolvedLoadout } from '../state/gearCatalog';
import { CyborgRunner } from './CyborgRunner';
import { CyberPartGeometries, getCyberPartGeometries } from './cyberPartsGeometry';
import { buildProceduralCyborgSkeleton } from './proceduralCyborgSkeleton';
import { DirectionalRigPoser, collectJointMap } from './rigPoser';

export interface LoadedCyborgAssets {
  humanGltf: GLTF | null;
}

let cachedLoadPromise: Promise<LoadedCyborgAssets> | null = null;

export function loadCyborgRigAssets(): Promise<LoadedCyborgAssets> {
  if (cachedLoadPromise) return cachedLoadPromise;
  const loader = new GLTFLoader();
  cachedLoadPromise = loader
    .loadAsync(RUNNER_ASSETS.humanRigGlb)
    .then((gltf) => ({ humanGltf: gltf }))
    .catch(() => ({ humanGltf: null }));
  return cachedLoadPromise;
}

const _posLerp = new THREE.Vector3();
const _quatLerp = new THREE.Quaternion();
const _rollQuat = new THREE.Quaternion();
const _forwardAxis = new THREE.Vector3(0, 0, 1);
const _upVec = new THREE.Vector3(0, 1, 0);
const _boneDir = new THREE.Vector3();
const _worldPosTmp = new THREE.Vector3();

export class CyborgRigView {
  readonly root = new THREE.Group();
  private readonly rigContainer = new THREE.Group();
  private readonly parts: CyberPartGeometries;

  private readonly armorMat: THREE.MeshStandardMaterial;
  private readonly armorDarkMat: THREE.MeshStandardMaterial;
  private readonly accentMat: THREE.MeshStandardMaterial;
  private readonly visorMat: THREE.MeshStandardMaterial;

  private readonly clonedMaterials: THREE.Material[] = [];
  private readonly outfitTopMats: THREE.MeshStandardMaterial[] = [];
  private readonly outfitDarkMats: THREE.MeshStandardMaterial[] = [];

  private joints = new Map<string, THREE.Object3D>();
  private poser: DirectionalRigPoser | null = null;
  private fallbackDispose: (() => void) | null = null;

  private readonly prostheticGroupRefs: THREE.Object3D[] = [];
  private chestMesh: THREE.Mesh | null = null;
  private thrusterMesh: THREE.Mesh | null = null;
  private weaponMesh: THREE.Mesh | null = null;
  private gadgetMesh: THREE.Mesh | null = null;
  private pauldronLMesh: THREE.Mesh | null = null;
  private pauldronRMesh: THREE.Mesh | null = null;

  private currentProsthetics: readonly ProstheticSlot[] = [];
  private currentRunnerBlades = false;
  private currentLoadout: ResolvedLoadout | null = null;

  constructor(assets: LoadedCyborgAssets) {
    this.parts = getCyberPartGeometries();
    this.root.add(this.rigContainer);

    this.armorMat = new THREE.MeshStandardMaterial({
      color: '#ff6a1a',
      metalness: 0.55,
      roughness: 0.32,
    });
    this.armorDarkMat = new THREE.MeshStandardMaterial({
      color: '#1b1e23',
      metalness: 0.4,
      roughness: 0.55,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: '#ffc21a',
      metalness: 0.3,
      roughness: 0.35,
      emissive: '#ffc21a',
      emissiveIntensity: 0.35,
    });
    this.visorMat = new THREE.MeshStandardMaterial({
      color: '#ffb422',
      metalness: 0.4,
      roughness: 0.2,
      emissive: '#ffb422',
      emissiveIntensity: 0.6,
    });

    if (assets.humanGltf) {
      const cloned = SkeletonUtils.clone(assets.humanGltf.scene);
      cloned.traverse((obj) => {
        if ((obj as THREE.SkinnedMesh).isSkinnedMesh || (obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          if (mesh.name === 'Wolf3D_Beard' || mesh.name === 'Wolf3D_Headwear') {
            mesh.visible = false;
          }
          mesh.frustumCulled = false;
          mesh.castShadow = true;
          mesh.receiveShadow = true;

          // Clone material per runner instance to prevent shared cache mutation
          const cloneOne = (mat: THREE.Material): THREE.Material => {
            const c = mat.clone();
            this.clonedMaterials.push(c);
            const std = c as THREE.MeshStandardMaterial;
            if (std.isMeshStandardMaterial) {
              if (mat.name === 'Wolf3D_Outfit_Top') {
                this.outfitTopMats.push(std);
              } else if (
                mat.name === 'Wolf3D_Outfit_Bottom' ||
                mat.name === 'Wolf3D_Outfit_Footwear'
              ) {
                this.outfitDarkMats.push(std);
              }
            }
            return c;
          };

          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map(cloneOne);
          } else if (mesh.material) {
            mesh.material = cloneOne(mesh.material);
          }
        }
      });
      this.rigContainer.add(cloned);
      this.joints = collectJointMap(cloned);
      this.poser = new DirectionalRigPoser(cloned, this.joints);
    } else {
      const fallback = buildProceduralCyborgSkeleton('#2e3238', '#1b1e23');
      this.fallbackDispose = fallback.dispose;
      this.rigContainer.add(fallback.root);
      this.joints = fallback.joints;
      this.poser = new DirectionalRigPoser(fallback.root, this.joints);
    }
  }

  configureAppearance(
    palette: CyborgPalette,
    prosthetics: readonly ProstheticSlot[],
    runnerBlades: boolean,
    loadout: ResolvedLoadout
  ): void {
    this.armorMat.color.set(palette.armor);
    this.armorDarkMat.color.set(palette.armorDark);
    this.accentMat.color.set(palette.accent);
    this.accentMat.emissive.set(palette.accent);
    this.visorMat.color.set(palette.visor);
    this.visorMat.emissive.set(palette.visor);

    for (const m of this.outfitTopMats) {
      m.color.set(palette.suit);
    }
    for (const m of this.outfitDarkMats) {
      m.color.set(palette.armorDark);
    }

    this.currentProsthetics = prosthetics;
    this.currentRunnerBlades = runnerBlades;
    this.currentLoadout = loadout;

    this.rebuildProstheticAttachments();
    this.applyLoadoutMeshes(loadout);
  }

  setLoadout(loadout: ResolvedLoadout): void {
    this.currentLoadout = loadout;
    this.applyLoadoutMeshes(loadout);
  }

  private clearGroupRefs(list: THREE.Object3D[]): void {
    for (let i = 0; i < list.length; i++) {
      const obj = list[i];
      if (obj.parent) obj.parent.remove(obj);
    }
    list.length = 0;
  }

  private attachLimbShell(boneName: string, childName: string, radiusScale: number): void {
    const bone = this.joints.get(boneName);
    const child = this.joints.get(childName);
    if (!bone || !child) return;

    const len = child.position.length();
    if (len < 0.05) return;

    const shell = new THREE.Mesh(this.parts.limbShell, this.armorMat);
    shell.castShadow = true;
    shell.scale.set(radiusScale, len, radiusScale);
    _boneDir.copy(child.position).normalize();
    shell.quaternion.setFromUnitVectors(_upVec, _boneDir);
    bone.add(shell);
    this.prostheticGroupRefs.push(shell);

    const cap = new THREE.Mesh(this.parts.jointCap, this.armorDarkMat);
    cap.scale.setScalar(radiusScale);
    bone.add(cap);
    this.prostheticGroupRefs.push(cap);
  }

  private rebuildProstheticAttachments(): void {
    this.clearGroupRefs(this.prostheticGroupRefs);
    const kit = new Set(this.currentProsthetics);

    if (kit.has('armL')) {
      this.attachLimbShell('LeftArm', 'LeftForeArm', 0.92);
      this.attachLimbShell('LeftForeArm', 'LeftHand', 0.8);
      const hand = this.joints.get('LeftHand');
      if (hand) {
        const cap = new THREE.Mesh(this.parts.jointCap, this.armorMat);
        cap.scale.set(0.85, 1.1, 0.85);
        hand.add(cap);
        this.prostheticGroupRefs.push(cap);
      }
      const sh = this.joints.get('LeftShoulder');
      if (sh) {
        const paul = new THREE.Mesh(this.parts.pauldron, this.armorMat);
        paul.castShadow = true;
        paul.position.set(0.05, 0.02, 0);
        sh.add(paul);
        this.prostheticGroupRefs.push(paul);
      }
    }

    if (kit.has('armR')) {
      this.attachLimbShell('RightArm', 'RightForeArm', 0.92);
      this.attachLimbShell('RightForeArm', 'RightHand', 0.8);
      const hand = this.joints.get('RightHand');
      if (hand) {
        const cap = new THREE.Mesh(this.parts.jointCap, this.armorMat);
        cap.scale.set(0.85, 1.1, 0.85);
        hand.add(cap);
        this.prostheticGroupRefs.push(cap);
      }
      const sh = this.joints.get('RightShoulder');
      if (sh) {
        const paul = new THREE.Mesh(this.parts.pauldron, this.armorMat);
        paul.castShadow = true;
        paul.position.set(-0.05, 0.02, 0);
        sh.add(paul);
        this.prostheticGroupRefs.push(paul);
      }
    }

    if (kit.has('legL')) {
      this.attachLimbShell('LeftUpLeg', 'LeftLeg', 1.15);
      this.attachLimbShell('LeftLeg', 'LeftFoot', 0.95);
      const foot = this.joints.get('LeftFoot');
      if (foot) {
        const geo = this.currentRunnerBlades ? this.parts.runnerBlade : this.parts.jointCap;
        const m = new THREE.Mesh(geo, this.currentRunnerBlades ? this.armorMat : this.armorDarkMat);
        m.castShadow = true;
        if (this.currentRunnerBlades) {
          m.rotation.x = -0.75;
        }
        foot.add(m);
        this.prostheticGroupRefs.push(m);
      }
    }

    if (kit.has('legR')) {
      this.attachLimbShell('RightUpLeg', 'RightLeg', 1.15);
      this.attachLimbShell('RightLeg', 'RightFoot', 0.95);
      const foot = this.joints.get('RightFoot');
      if (foot) {
        const geo = this.currentRunnerBlades ? this.parts.runnerBlade : this.parts.jointCap;
        const m = new THREE.Mesh(geo, this.currentRunnerBlades ? this.armorMat : this.armorDarkMat);
        m.castShadow = true;
        if (this.currentRunnerBlades) {
          m.rotation.x = -0.75;
        }
        foot.add(m);
        this.prostheticGroupRefs.push(m);
      }
    }

    if (kit.has('spine')) {
      const spine2 = this.joints.get('Spine2');
      if (spine2) {
        const bp = new THREE.Mesh(this.parts.backPlate, this.armorDarkMat);
        bp.castShadow = true;
        spine2.add(bp);
        this.prostheticGroupRefs.push(bp);
      }
    }

    if (kit.has('cranial')) {
      const head = this.joints.get('Head');
      if (head) {
        const cp = new THREE.Mesh(this.parts.cranialPlate, this.armorMat);
        cp.castShadow = true;
        head.add(cp);
        this.prostheticGroupRefs.push(cp);
      }
    }

    if (kit.has('faceVisor')) {
      const head = this.joints.get('Head');
      if (head) {
        const fv = new THREE.Mesh(this.parts.faceVisor, this.visorMat);
        head.add(fv);
        this.prostheticGroupRefs.push(fv);
      }
    }
  }

  private applyLoadoutMeshes(loadout: ResolvedLoadout): void {
    const spine2 = this.joints.get('Spine2');
    const rightHand = this.joints.get('RightHand');
    const hips = this.joints.get('Hips');
    const shL = this.joints.get('LeftShoulder');
    const shR = this.joints.get('RightShoulder');

    // Remove previous loadout meshes
    if (this.chestMesh?.parent) this.chestMesh.parent.remove(this.chestMesh);
    if (this.thrusterMesh?.parent) this.thrusterMesh.parent.remove(this.thrusterMesh);
    if (this.weaponMesh?.parent) this.weaponMesh.parent.remove(this.weaponMesh);
    if (this.gadgetMesh?.parent) this.gadgetMesh.parent.remove(this.gadgetMesh);
    if (this.pauldronLMesh?.parent) this.pauldronLMesh.parent.remove(this.pauldronLMesh);
    if (this.pauldronRMesh?.parent) this.pauldronRMesh.parent.remove(this.pauldronRMesh);

    if (spine2) {
      const chestGeo =
        loadout.armor.id === 'titan-plates' ? this.parts.titanChestPlate : this.parts.chestPlate;
      this.chestMesh = new THREE.Mesh(chestGeo, this.armorMat);
      this.chestMesh.castShadow = true;
      spine2.add(this.chestMesh);

      const thrusterGeo =
        this.parts.thrusters[loadout.thruster.id] ?? this.parts.thrusters['stock-jets'];
      this.thrusterMesh = new THREE.Mesh(thrusterGeo, this.armorDarkMat);
      this.thrusterMesh.castShadow = true;
      spine2.add(this.thrusterMesh);
    }

    if (loadout.armor.id === 'titan-plates') {
      if (shL) {
        this.pauldronLMesh = new THREE.Mesh(this.parts.pauldron, this.armorMat);
        this.pauldronLMesh.scale.setScalar(1.25);
        this.pauldronLMesh.position.set(0.06, 0.03, 0);
        shL.add(this.pauldronLMesh);
      }
      if (shR) {
        this.pauldronRMesh = new THREE.Mesh(this.parts.pauldron, this.armorMat);
        this.pauldronRMesh.scale.setScalar(1.25);
        this.pauldronRMesh.position.set(-0.06, 0.03, 0);
        shR.add(this.pauldronRMesh);
      }
    }

    if (rightHand) {
      const wGeo = this.parts.weapons[loadout.weapon.id] ?? this.parts.weapons['pulse-carbine'];
      this.weaponMesh = new THREE.Mesh(wGeo, this.armorDarkMat);
      this.weaponMesh.castShadow = true;
      // Align weapon barrel (+Z) along RightHand bone (+Y) so it aims straight ahead
      this.weaponMesh.rotation.set(-Math.PI / 2, 0, -0.55);
      this.weaponMesh.position.set(0, 0.08, 0.02);
      rightHand.add(this.weaponMesh);
    }

    if (hips) {
      this.gadgetMesh = new THREE.Mesh(this.parts.gadgetUnit, this.accentMat);
      this.gadgetMesh.position.set(0.16, 0.02, 0.02);
      this.gadgetMesh.rotation.y = Math.PI * 0.5;
      hips.add(this.gadgetMesh);
    }
  }

  getThrusterWorldPos(out: THREE.Vector3): boolean {
    if (!this.thrusterMesh) return false;
    this.thrusterMesh.getWorldPosition(_worldPosTmp);
    out.copy(_worldPosTmp);
    return true;
  }

  update(runner: CyborgRunner, alpha: number, dt: number, timeSec: number, countdownActive: boolean): void {
    // Respawn / KO hide
    if (runner.respawnTimer > 0) {
      this.root.visible = false;
      return;
    }

    // Invuln blink
    if (runner.invulnTimer > 0 && runner.dodgeTimer <= 0) {
      this.root.visible = Math.floor(timeSec * 16) % 2 === 0;
    } else {
      this.root.visible = true;
    }

    // Interpolate world transform
    _posLerp.lerpVectors(runner.prevPos, runner.pos, alpha);
    _quatLerp.slerpQuaternions(runner.prevQuat, runner.quat, alpha);
    this.root.position.copy(_posLerp);
    this.root.quaternion.copy(_quatLerp);

    // Visual-only lean & dodge barrel roll
    let roll = -runner.lateralVel * 0.022;
    if (runner.dodgeTimer > 0) {
      const frac = 1 - runner.dodgeTimer / 0.35;
      roll += runner.dodgeDir * frac * Math.PI * 2;
    }
    _rollQuat.setFromAxisAngle(_forwardAxis, roll);
    this.rigContainer.quaternion.copy(_rollQuat);

    // Overshield pulse on armor emissive
    if (runner.overshield > 0) {
      const pulse = 0.35 + Math.sin(timeSec * 10) * 0.25;
      this.armorMat.emissive.set(this.accentMat.color);
      this.armorMat.emissiveIntensity = pulse;
    } else {
      this.armorMat.emissiveIntensity = 0;
    }

    if (this.poser) {
      this.poser.update(
        {
          speed: runner.speed,
          grounded: runner.grounded,
          sliding: runner.slideTimer > 0,
          aiming: runner.intent.fireHeld || runner.fireCooldown > 0,
          meleeActive: runner.meleeTimer > 0,
          staggered: runner.staggerTimer > 0 || runner.stunTimer > 0,
          countdownActive,
          boosting: runner.intent.boostHeld && runner.boost > 1,
        },
        dt
      );
    }
    void this.currentLoadout;
  }

  dispose(): void {
    this.armorMat.dispose();
    this.armorDarkMat.dispose();
    this.accentMat.dispose();
    this.visorMat.dispose();
    for (const m of this.clonedMaterials) m.dispose();
    if (this.fallbackDispose) this.fallbackDispose();
  }
}
