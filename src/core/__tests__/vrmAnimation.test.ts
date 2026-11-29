import { describe, expect, it } from 'vitest';
// @ts-expect-error Node built-in used strictly inside Vitest runtime
import * as fs from 'node:fs';
// @ts-expect-error Node built-in used strictly inside Vitest runtime
import * as path from 'node:path';
import * as THREE from 'three';
import { retargetMixamoToVrm } from '../../gameplay/character/VrmMixamoRetargeter';
import {
  buildAdventurerAnimationClips,
  computeLeftArmBookHoldPose,
} from '../../gameplay/character/HumanAnimationClips';

const getCwd = (): string =>
  (globalThis as unknown as { process: { cwd(): string } }).process.cwd();

function parseGlbHierarchy(glbPath: string): {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
} {
  const raw = fs.readFileSync(glbPath) as Uint8Array;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const chunkLen = view.getUint32(12, true);
  const jsonText = new TextDecoder('utf-8').decode(raw.subarray(20, 20 + chunkLen));
  const json = JSON.parse(jsonText);
  const binStart = 20 + chunkLen + 8;
  const binBuf = raw.subarray(binStart);

  const jointSet = new Set<number>();
  for (const skin of json.skins ?? []) {
    for (const j of skin.joints ?? []) jointSet.add(j);
  }

  const objects: THREE.Object3D[] = (json.nodes ?? []).map((n: any, idx: number) => {
    const obj = jointSet.has(idx) ? new THREE.Bone() : new THREE.Object3D();
    // Mirror GLTFLoader's PropertyBinding.sanitizeNodeName (strips ':' from mixamorig:Hips)
    obj.name = THREE.PropertyBinding.sanitizeNodeName(n.name ?? `node_${idx}`);
    if (n.translation) obj.position.fromArray(n.translation);
    if (n.rotation) obj.quaternion.fromArray(n.rotation);
    if (n.scale) obj.scale.fromArray(n.scale);
    return obj;
  });

  (json.nodes ?? []).forEach((n: any, idx: number) => {
    for (const childIdx of n.children ?? []) {
      objects[idx].add(objects[childIdx]);
    }
  });

  const sceneRoot = new THREE.Group();
  const activeScene = json.scenes?.[json.scene ?? 0] ?? { nodes: [] };
  for (const rootIdx of activeScene.nodes ?? []) {
    sceneRoot.add(objects[rootIdx]);
  }
  sceneRoot.updateMatrixWorld(true);

  const readAccessor = (accIdx: number): Float32Array => {
    const acc = json.accessors[accIdx];
    const bv = json.bufferViews[acc.bufferView];
    const byteOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const numComps =
      acc.type === 'VEC3' ? 3 : acc.type === 'VEC4' ? 4 : acc.type === 'SCALAR' ? 1 : 1;
    const count = acc.count * numComps;
    return new Float32Array(
      binBuf.buffer,
      binBuf.byteOffset + byteOffset,
      count
    );
  };

  const animations: THREE.AnimationClip[] = (json.animations ?? []).map((anim: any) => {
    const tracks: THREE.KeyframeTrack[] = [];
    for (const ch of anim.channels ?? []) {
      if (ch.target?.node === undefined) continue;
      const sampler = anim.samplers[ch.sampler];
      const times = readAccessor(sampler.input);
      const values = readAccessor(sampler.output);
      const nodeName = objects[ch.target.node]?.name ?? '';
      if (ch.target.path === 'rotation') {
        tracks.push(new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values));
      } else if (ch.target.path === 'translation') {
        tracks.push(new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values));
      }
    }
    return new THREE.AnimationClip(anim.name ?? 'clip', -1, tracks);
  });

  return { scene: sceneRoot, animations };
}

describe('VRM animation & dual-arm IK verification', () => {
  it('retargets sanitized Mixamo Idle/Walk/Run bones cleanly without 0-track clips', () => {
    const cwd = getCwd();
    const hunterPath = path.resolve(cwd, 'public/models/hunter.glb');
    const mixamoPath = path.resolve(cwd, 'public/models/animations_mixamo.glb');
    if (!fs.existsSync(hunterPath) || !fs.existsSync(mixamoPath)) {
      return;
    }

    const vrm = parseGlbHierarchy(hunterPath);
    const mixamo = parseGlbHierarchy(mixamoPath);

    const clips = retargetMixamoToVrm(vrm.scene, mixamo.scene, mixamo.animations);
    const byName = new Map(clips.map((c) => [c.name, c]));

    expect(byName.has('Idle')).toBe(true);
    expect(byName.has('Walk')).toBe(true);
    expect(byName.has('Run')).toBe(true);
    expect(byName.get('Idle')!.tracks.length).toBeGreaterThanOrEqual(15);

    // Verify Idle lowers arms downward from horizontal T-pose
    const mixer = new THREE.AnimationMixer(vrm.scene);
    const idleAction = mixer.clipAction(byName.get('Idle')!);
    idleAction.play();
    mixer.update(0.1);
    vrm.scene.updateMatrixWorld(true);

    const upperArmL = vrm.scene.getObjectByName('J_Bip_L_UpperArm')!;
    const handL = vrm.scene.getObjectByName('J_Bip_L_Hand')!;
    const pArm = new THREE.Vector3();
    const pHand = new THREE.Vector3();
    upperArmL.getWorldPosition(pArm);
    handL.getWorldPosition(pHand);
    expect(pHand.y).toBeLessThan(pArm.y - 0.2);
  });

  it('builds dual-arm IK CombatIdle and Attack1..Attack4 clips with natural elbow flexion', () => {
    const cwd = getCwd();
    const hunterPath = path.resolve(cwd, 'public/models/hunter.glb');
    if (!fs.existsSync(hunterPath)) return;

    const vrm = parseGlbHierarchy(hunterPath);
    const clips = buildAdventurerAnimationClips(vrm.scene);
    const byName = new Map(clips.map((c) => [c.name, c]));

    for (const clipName of ['CombatIdle', 'Attack1', 'Attack2', 'Attack3', 'Attack4']) {
      const clip = byName.get(clipName);
      expect(clip).toBeDefined();
      expect(clip!.tracks.some((t) => t.name === 'J_Bip_L_UpperArm.quaternion')).toBe(true);
      expect(clip!.tracks.some((t) => t.name === 'J_Bip_L_LowerArm.quaternion')).toBe(true);
      expect(clip!.tracks.some((t) => t.name === 'J_Bip_R_Hand.quaternion')).toBe(true);
    }

    // Evaluate CombatIdle at t=0 to verify both elbows bend naturally forward (elbow behind wrist in VRM +Z)
    const mixer = new THREE.AnimationMixer(vrm.scene);
    const combatIdle = mixer.clipAction(byName.get('CombatIdle')!);
    combatIdle.play();
    combatIdle.time = 0;
    mixer.update(0);
    vrm.scene.updateMatrixWorld(true);

    const handL = vrm.scene.getObjectByName('J_Bip_L_Hand')!;
    const elbowL = vrm.scene.getObjectByName('J_Bip_L_LowerArm')!;
    const shoulderL = vrm.scene.getObjectByName('J_Bip_L_UpperArm')!;
    const handR = vrm.scene.getObjectByName('J_Bip_R_Hand')!;
    const elbowR = vrm.scene.getObjectByName('J_Bip_R_LowerArm')!;
    const pShoulderL = new THREE.Vector3();
    const pElbowL = new THREE.Vector3();
    const pHandL = new THREE.Vector3();
    const pElbowR = new THREE.Vector3();
    const pHandR = new THREE.Vector3();
    shoulderL.getWorldPosition(pShoulderL);
    elbowL.getWorldPosition(pElbowL);
    handL.getWorldPosition(pHandL);
    elbowR.getWorldPosition(pElbowR);
    handR.getWorldPosition(pHandR);
    expect(pHandL.y).toBeLessThan(pShoulderL.y);
    expect(pElbowL.z).toBeGreaterThan(pHandL.z + 0.05); // left elbow behind left wrist
    expect(pElbowR.z).toBeGreaterThan(pHandR.z + 0.05); // right elbow behind right wrist

    // Also verify [G] left-hand open-Grimoire hold pose WHILE mounted under a Math.PI-rotated,
    // translated & scaled parent (mirroring Player.tsx modelRef + groupRef) AND Mixamo Idle active
    const parentGroup = new THREE.Group();
    parentGroup.position.set(14, 2.5, -9);
    parentGroup.rotation.y = Math.PI;
    parentGroup.scale.setScalar(1.08);
    parentGroup.add(vrm.scene);
    parentGroup.updateMatrixWorld(true);

    const mixamoPath = path.resolve(cwd, 'public/models/animations_mixamo.glb');
    if (fs.existsSync(mixamoPath)) {
      const mixamo = parseGlbHierarchy(mixamoPath);
      const mocapClips = retargetMixamoToVrm(vrm.scene, mixamo.scene, mixamo.animations);
      const idleClip = mocapClips.find((c) => c.name === 'Idle')!;
      const idleAction = mixer.clipAction(idleClip);
      idleAction.play();
      mixer.update(0.25);
    } else {
      mixer.stopAllAction();
    }
    const bookPose = computeLeftArmBookHoldPose(vrm.scene);
    expect(bookPose).not.toBeNull();
    if (bookPose) {
      if (bookPose.shoulderBone && bookPose.shoulderQuat) {
        bookPose.shoulderBone.quaternion.copy(bookPose.shoulderQuat);
      }
      bookPose.upperArmBone.quaternion.copy(bookPose.upperQuat);
      bookPose.lowerArmBone.quaternion.copy(bookPose.lowerQuat);
      bookPose.handBone.quaternion.copy(bookPose.handQuat);
      parentGroup.updateMatrixWorld(true);
      const bookShoulderLocal = new THREE.Vector3();
      const bookElbowLocal = new THREE.Vector3();
      const bookHandLocal = new THREE.Vector3();
      bookPose.upperArmBone.getWorldPosition(bookShoulderLocal);
      bookPose.lowerArmBone.getWorldPosition(bookElbowLocal);
      bookPose.handBone.getWorldPosition(bookHandLocal);
      vrm.scene.worldToLocal(bookShoulderLocal);
      vrm.scene.worldToLocal(bookElbowLocal);
      vrm.scene.worldToLocal(bookHandLocal);
      expect(bookHandLocal.x).toBeLessThan(-0.14); // strictly on character's LEFT side, never crossed to right
      expect(bookHandLocal.y).toBeGreaterThan(0.95);
      expect(bookHandLocal.y).toBeLessThan(1.22); // chest/solar-plexus height, never cheek/ear!
      expect(bookHandLocal.z).toBeLessThan(-0.2); // in front of torso (VRM -Z forward)
      expect(bookElbowLocal.y).toBeLessThan(bookShoulderLocal.y - 0.12);
    }
    parentGroup.remove(vrm.scene);
  });
});
