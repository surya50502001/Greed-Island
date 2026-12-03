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

    // Record T-pose shoulder height to verify the book-hold pose relaxes (slopes down) the shoulder
    mixer.stopAllAction();
    vrm.scene.updateMatrixWorld(true);
    const tPoseShoulderLocal = new THREE.Vector3();
    shoulderL.getWorldPosition(tPoseShoulderLocal);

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

      // 1. Left shoulder slopes slightly down vs T-pose (no raised boxy shrug)
      expect(bookShoulderLocal.y).toBeLessThan(tPoseShoulderLocal.y);
      // 2. Left elbow tucks naturally beside the ribcage
      expect(bookElbowLocal.x).toBeGreaterThan(-0.30);
      expect(bookElbowLocal.x).toBeLessThan(-0.14);
      expect(bookElbowLocal.y).toBeLessThan(bookShoulderLocal.y - 0.18);
      // 3. Natural elbow flexion angle (~55°–120° between upper arm and forearm)
      const upperVec = bookShoulderLocal.clone().sub(bookElbowLocal).normalize();
      const forearmVec = bookHandLocal.clone().sub(bookElbowLocal).normalize();
      const elbowBendDeg = THREE.MathUtils.radToDeg(upperVec.angleTo(forearmVec));
      expect(elbowBendDeg).toBeGreaterThan(55);
      expect(elbowBendDeg).toBeLessThan(120);
      // 4. Hand sits in front-left chest/solar-plexus region
      expect(bookHandLocal.x).toBeGreaterThan(-0.22);
      expect(bookHandLocal.x).toBeLessThan(-0.08);
      expect(bookHandLocal.y).toBeGreaterThan(0.98);
      expect(bookHandLocal.y).toBeLessThan(1.18);
      expect(bookHandLocal.z).toBeLessThan(-0.18);

      // 5. Book open pages (+Y local) tilt UP & back toward character (+Z in VRM -Z-forward),
      //    and spine (+Z local) aligns front-to-back rather than 90° sideways
      const handWorldQ = new THREE.Quaternion();
      const sceneWorldQ = new THREE.Quaternion();
      bookPose.handBone.getWorldQuaternion(handWorldQ);
      vrm.scene.getWorldQuaternion(sceneWorldQ);
      const handInModelQ = sceneWorldQ.invert().multiply(handWorldQ);
      const bookOffsetQ = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(Math.PI, Math.PI / 2 - 0.12, 0)
      );
      const bookInModelQ = handInModelQ.multiply(bookOffsetQ);
      const pagesNormal = new THREE.Vector3(0, 1, 0).applyQuaternion(bookInModelQ).normalize();
      const spineDir = new THREE.Vector3(0, 0, 1).applyQuaternion(bookInModelQ).normalize();
      expect(pagesNormal.y).toBeGreaterThan(0.7);
      expect(pagesNormal.z).toBeGreaterThan(0.15);
      expect(Math.abs(spineDir.z)).toBeGreaterThan(0.55);
    }
    parentGroup.remove(vrm.scene);
  });

  it('retargets animations_mixamo.glb cleanly onto ReadyPlayerMe/Mixamo human.glb without T-posing', () => {
    const cwd = getCwd();
    const humanPath = path.resolve(cwd, 'public/models/human.glb');
    const mixamoPath = path.resolve(cwd, 'public/models/animations_mixamo.glb');
    if (!fs.existsSync(humanPath) || !fs.existsSync(mixamoPath)) return;

    const human = parseGlbHierarchy(humanPath);
    const mixamo = parseGlbHierarchy(mixamoPath);
    const clips = retargetMixamoToVrm(human.scene, mixamo.scene, mixamo.animations);

    expect(clips.map((c) => c.name).sort()).toEqual(['Idle', 'Run', 'Sneak', 'Walk']);

    const mixer = new THREE.AnimationMixer(human.scene);
    const idle = clips.find((c) => c.name === 'Idle')!;
    const action = mixer.clipAction(idle);
    action.play();
    mixer.update(0.25);
    human.scene.updateMatrixWorld(true);

    let shoulderL: THREE.Object3D | null = null;
    let handL: THREE.Object3D | null = null;
    human.scene.traverse((o) => {
      if (o.name === 'LeftArm') shoulderL = o;
      if (o.name === 'LeftHand') handL = o;
    });
    expect(shoulderL).not.toBeNull();
    expect(handL).not.toBeNull();
    const sPos = new THREE.Vector3();
    const hPos = new THREE.Vector3();
    (shoulderL as unknown as THREE.Object3D).getWorldPosition(sPos);
    (handL as unknown as THREE.Object3D).getWorldPosition(hPos);
    // Arms hang naturally downward below the shoulder instead of sticking out in a T-pose
    expect(hPos.y).toBeLessThan(sPos.y - 0.15);
  });

  it('generates Flash Assault IK clips and retargets Mixamo FlashAssault override clips cleanly', () => {
    const cwd = getCwd();
    const hunterPath = path.resolve(cwd, 'public/models/hunter.glb');
    const mixamoPath = path.resolve(cwd, 'public/models/animations_mixamo.glb');
    if (!fs.existsSync(hunterPath) || !fs.existsSync(mixamoPath)) return;

    const vrm = parseGlbHierarchy(hunterPath);
    const ikClips = buildAdventurerAnimationClips(vrm.scene);
    const expectedNames = ['FlashDash', 'FlashSlashH', 'FlashDiag', 'FlashThrust'];
    for (const clipName of expectedNames) {
      const found = ikClips.find((c) => c.name === clipName);
      expect(found).toBeDefined();
      expect(found!.tracks.length).toBeGreaterThan(5);
    }

    // Simulate future mocap additions in animations_mixamo.glb overriding Flash Assault clips
    const mixamo = parseGlbHierarchy(mixamoPath);
    const baseClip = mixamo.animations[0];
    if (!baseClip) return;
    const mockOverrides = ['flash_dash', 'FlashSlashH', 'flash_diag', 'FlashThrust'].map(
      (n) => new THREE.AnimationClip(n, Math.max(0.25, baseClip.duration), baseClip.tracks)
    );
    const retargeted = retargetMixamoToVrm(vrm.scene, mixamo.scene, mockOverrides);
    expect(retargeted.map((c) => c.name).sort()).toEqual(
      ['FlashDash', 'FlashDiag', 'FlashSlashH', 'FlashThrust']
    );
  });

  it('builds procedural AtomicSign, AtomicRelease, AtomicAirSign, AtomicAirRelease without broken wrists', () => {
    const cwd = getCwd();
    const hunterPath = path.resolve(cwd, 'public/models/hunter.glb');
    if (!fs.existsSync(hunterPath)) return;

    const vrm = parseGlbHierarchy(hunterPath);
    const clips = buildAdventurerAnimationClips(vrm.scene);

    const signClip = clips.find((c) => c.name === 'AtomicSign');
    const releaseClip = clips.find((c) => c.name === 'AtomicRelease');
    const airSignClip = clips.find((c) => c.name === 'AtomicAirSign');
    const airReleaseClip = clips.find((c) => c.name === 'AtomicAirRelease');
    expect(signClip).toBeDefined();
    expect(releaseClip).toBeDefined();
    expect(airSignClip).toBeDefined();
    expect(airReleaseClip).toBeDefined();
    expect(signClip!.duration).toBeCloseTo(1.9, 2);
    expect(releaseClip!.duration).toBeCloseTo(2.0, 2);

    const elbowR = vrm.scene.getObjectByName('J_Bip_R_LowerArm')!;
    const handR = vrm.scene.getObjectByName('J_Bip_R_Hand')!;
    const mixer = new THREE.AnimationMixer(vrm.scene);

    const checkSamples: Array<[THREE.AnimationClip, number[]]> = [
      [signClip!, [0, 0.18, 0.48, 0.96, 1.85]],
      [releaseClip!, [0.14, 0.32, 1.45]],
      [airSignClip!, [0.05, 0.38, 1.05, 1.85]],
      [airReleaseClip!, [0.22, 1.5]],
    ];

    for (const [clip, times] of checkSamples) {
      expect(clip.tracks.length).toBeGreaterThan(5);
      expect(clip.tracks.some((t) => t.name === 'J_Bip_R_UpperArm.quaternion')).toBe(true);
      expect(clip.tracks.some((t) => t.name === 'J_Bip_R_LowerArm.quaternion')).toBe(true);
      expect(clip.tracks.some((t) => t.name === 'J_Bip_R_Hand.quaternion')).toBe(true);
      for (const track of clip.tracks) {
        for (let i = 0; i < track.values.length; i++) {
          expect(Number.isFinite(track.values[i])).toBe(true);
        }
      }

      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      for (const t of times) {
        mixer.setTime(t);
        vrm.scene.updateMatrixWorld(true);
        const ePos = new THREE.Vector3();
        const hPos = new THREE.Vector3();
        const hQ = new THREE.Quaternion();
        elbowR.getWorldPosition(ePos);
        handR.getWorldPosition(hPos);
        handR.getWorldQuaternion(hQ);
        const foreDir = hPos.sub(ePos).normalize();
        const fingerDir = new THREE.Vector3(1, 0, 0).applyQuaternion(hQ).normalize();
        const wristBendDeg = THREE.MathUtils.radToDeg(foreDir.angleTo(fingerDir));
        expect(wristBendDeg).toBeLessThan(50);
      }
      action.stop();
    }
  });

  it('keeps arms relaxed below shoulders during all Gale Flight states even when mounted under rotated modelRef', () => {
    const cwd = getCwd();
    const hunterPath = path.resolve(cwd, 'public/models/hunter.glb');
    if (!fs.existsSync(hunterPath)) return;

    const vrm = parseGlbHierarchy(hunterPath);
    const parentGroup = new THREE.Group();
    parentGroup.rotation.y = Math.PI;
    parentGroup.add(vrm.scene);
    parentGroup.updateMatrixWorld(true);

    const clips = buildAdventurerAnimationClips(vrm.scene);
    const flightNames = ['FlightTakeoff', 'FlightHover', 'FlightForward', 'FlightAscend', 'FlightDescend', 'FlightLand'];
    const mixer = new THREE.AnimationMixer(vrm.scene);

    const shoulderL = vrm.scene.getObjectByName('J_Bip_L_UpperArm')!;
    const handL = vrm.scene.getObjectByName('J_Bip_L_Hand')!;
    const shoulderR = vrm.scene.getObjectByName('J_Bip_R_UpperArm')!;
    const handR = vrm.scene.getObjectByName('J_Bip_R_Hand')!;

    for (const name of flightNames) {
      const clip = clips.find((c) => c.name === name);
      expect(clip).toBeDefined();
      const action = mixer.clipAction(clip!);
      action.play();
      for (const frac of [0.1, 0.5, 0.9]) {
        mixer.setTime(clip!.duration * frac);
        parentGroup.updateMatrixWorld(true);
        const sL = new THREE.Vector3();
        const hL = new THREE.Vector3();
        const sR = new THREE.Vector3();
        const hR = new THREE.Vector3();
        shoulderL.getWorldPosition(sL);
        handL.getWorldPosition(hL);
        shoulderR.getWorldPosition(sR);
        handR.getWorldPosition(hR);
        expect(hL.y).toBeLessThan(sL.y - 0.25);
        expect(hR.y).toBeLessThan(sR.y - 0.25);
      }
      action.stop();
    }
  });

  it('retargets CC0 sword_mocap.glb onto hunter.glb with coordinated hip-shoulder whip and horizontal blade sweep', () => {
    const cwd = getCwd();
    const hunterPath = path.resolve(cwd, 'public/models/hunter.glb');
    const swordMocapPath = path.resolve(cwd, 'public/models/sword_mocap.glb');
    if (!fs.existsSync(hunterPath) || !fs.existsSync(swordMocapPath)) return;

    const vrm = parseGlbHierarchy(hunterPath);
    const mocap = parseGlbHierarchy(swordMocapPath);
    const clips = retargetMixamoToVrm(vrm.scene, mocap.scene, mocap.animations);
    const byName = new Map(clips.map((c) => [c.name, c]));

    expect(byName.has('CombatIdle')).toBe(true);
    expect(byName.has('Attack1')).toBe(true);
    expect(byName.has('Block')).toBe(true);

    const attack = byName.get('Attack1')!;
    expect(attack.tracks.length).toBeGreaterThanOrEqual(22);
    for (const track of attack.tracks) {
      for (let i = 0; i < track.values.length; i++) {
        expect(Number.isFinite(track.values[i])).toBe(true);
      }
    }

    const rHand = vrm.scene.getObjectByName('J_Bip_R_Hand')!;
    const lHand = vrm.scene.getObjectByName('J_Bip_L_Hand')!;
    const chest = vrm.scene.getObjectByName('J_Bip_C_UpperChest')!;
    const rToe = vrm.scene.getObjectByName('J_Bip_R_ToeBase')!;

    // Virtual blade tip matching Player.tsx VRM right-hand socket transform
    const swordSocket = new THREE.Group();
    swordSocket.position.set(0.065, -0.022, -0.015);
    swordSocket.rotation.set(-Math.PI / 2, 0, -0.15);
    const bladeTip = new THREE.Object3D();
    bladeTip.position.set(0, 1.24, 0);
    swordSocket.add(bladeTip);
    rHand.add(swordSocket);

    const mixer = new THREE.AnimationMixer(vrm.scene);
    const action = mixer.clipAction(attack);
    action.play();

    const sampleAt = (u: number) => {
      mixer.setTime(Math.min(attack.duration - 1e-4, u * attack.duration));
      vrm.scene.updateMatrixWorld(true);
      const rh = new THREE.Vector3();
      const lh = new THREE.Vector3();
      const tip = new THREE.Vector3();
      const toe = new THREE.Vector3();
      const chestQ = new THREE.Quaternion();
      rHand.getWorldPosition(rh);
      lHand.getWorldPosition(lh);
      bladeTip.getWorldPosition(tip);
      rToe.getWorldPosition(toe);
      chest.getWorldQuaternion(chestQ);
      return { rh, lh, tip, toe, chestQ };
    };

    const s0 = sampleAt(0);
    const sWindup = sampleAt(0.24);
    const sContact = sampleAt(0.38);
    const sFollow = sampleAt(0.54);
    const sRecover = sampleAt(1.0);

    // 1. Anticipation coils right (+X in hunter -Z-forward frame), strike whips across center front (-Z) to left (-X)
    expect(sWindup.tip.x).toBeGreaterThan(0.35);
    expect(-sContact.tip.z).toBeGreaterThan(1.3);
    expect(sContact.tip.y).toBeGreaterThan(0.85);
    expect(sContact.tip.y).toBeLessThan(1.45);
    expect(sFollow.tip.x).toBeLessThan(-0.7);

    // 2. Both hands remain aligned in a cohesive two-handed grip throughout the slash
    for (const sample of [s0, sWindup, sContact, sFollow, sRecover]) {
      expect(sample.rh.distanceTo(sample.lh)).toBeLessThan(0.25);
      expect(sample.toe.y).toBeGreaterThan(-0.02);
      expect(sample.toe.y).toBeLessThan(0.08);
    }

    // 3. Chest torsion follows hip drive significantly between windup and follow-through
    expect(sWindup.chestQ.angleTo(sFollow.chestQ)).toBeGreaterThan(1.0);

    // 4. Recovery returns smoothly near starting guard
    expect(sRecover.tip.distanceTo(s0.tip)).toBeLessThan(0.2);

    action.stop();
    rHand.remove(swordSocket);
  });
});
