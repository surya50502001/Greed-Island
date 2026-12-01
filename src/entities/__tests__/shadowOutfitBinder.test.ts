import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  bindOutfitToCharacterSkeleton,
  classifyOutfitPart,
  isExcludedBodyIdentityMesh,
  resolveCanonicalBoneKey,
  validateSkinnedMeshWeights,
} from '../ShadowOutfitBinder';
import { findCharacterBoneSockets } from '../ModularCharacter';

function makeRig(prefix: 'vrm' | 'mixamo'): { root: THREE.Group; bones: THREE.Bone[] } {
  const root = new THREE.Group();
  const names =
    prefix === 'vrm'
      ? {
          hips: 'J_Bip_C_Hips',
          spine: 'J_Bip_C_Spine',
          chest: 'J_Bip_C_UpperChest',
          head: 'J_Bip_C_Head',
          legL: 'J_Bip_L_LowerLeg',
          footL: 'J_Bip_L_Foot',
        }
      : {
          hips: 'mixamorig:Hips',
          spine: 'mixamorig:Spine',
          chest: 'mixamorig:Spine2',
          head: 'mixamorig:Head',
          legL: 'mixamorig:LeftLeg',
          footL: 'mixamorig:LeftFoot',
        };

  const hips = new THREE.Bone();
  hips.name = names.hips;
  hips.position.set(0, 0.9, 0);

  const spine = new THREE.Bone();
  spine.name = names.spine;
  spine.position.set(0, 0.15, 0);

  const chest = new THREE.Bone();
  chest.name = names.chest;
  chest.position.set(0, 0.25, 0);

  const head = new THREE.Bone();
  head.name = names.head;
  head.position.set(0, 0.3, 0);

  const legL = new THREE.Bone();
  legL.name = names.legL;
  legL.position.set(-0.1, -0.42, 0);

  const footL = new THREE.Bone();
  footL.name = names.footL;
  footL.position.set(0, -0.4, 0);

  root.add(hips);
  hips.add(spine);
  spine.add(chest);
  chest.add(head);
  hips.add(legL);
  legL.add(footL);
  root.updateMatrixWorld(true);

  return { root, bones: [hips, spine, chest, head, legL, footL] };
}

describe('ShadowOutfitBinder cross-skeleton compatibility', () => {
  it('resolves canonical bone keys across VRM, Mixamo, ReadyPlayerMe, and Quaternius rigs', () => {
    expect(resolveCanonicalBoneKey('J_Bip_C_Hips')).toBe('hips');
    expect(resolveCanonicalBoneKey('mixamorig:Hips_01')).toBe('hips');
    expect(resolveCanonicalBoneKey('Hips')).toBe('hips');
    expect(resolveCanonicalBoneKey('J_Bip_L_LowerLeg')).toBe('leftLowerLeg');
    expect(resolveCanonicalBoneKey('UpperArm.L')).toBe('leftUpperArm');
    expect(resolveCanonicalBoneKey('mixamorig:LeftForeArm')).toBe('leftLowerArm');
  });

  it('classifies garment pieces into 9-phase assembly slots and excludes face/hair/skin identity meshes', () => {
    expect(classifyOutfitPart('shadow_boot_L', 'BootMat')).toBe('leftBoot');
    expect(classifyOutfitPart('shadow_boot_R', 'BootMat')).toBe('rightBoot');
    expect(classifyOutfitPart('shadow_boot_R_1', 'ShadowLeather')).toBe('rightBoot');
    expect(classifyOutfitPart('shadow_pants', 'Cloth')).toBe('pants');
    expect(classifyOutfitPart('shadow_belt', 'Leather')).toBe('belt');
    expect(classifyOutfitPart('shadow_inner_tunic', 'Cloth')).toBe('innerTunic');
    expect(classifyOutfitPart('shadow_longcoat', 'Coat')).toBe('longcoat');
    expect(classifyOutfitPart('shadow_gloves', 'Leather')).toBe('gloves');
    expect(classifyOutfitPart('shadow_collar_shoulders', 'GoldTrim')).toBe('collarShoulders');
    expect(classifyOutfitPart('shadow_hood', 'Cowl')).toBe('hood');
    expect(classifyOutfitPart('shadow_cloak', 'Cape')).toBe('cloak');

    expect(isExcludedBodyIdentityMesh('Face', 'N00_000_Face')).toBe(true);
    expect(isExcludedBodyIdentityMesh('Hair001', 'HairMat')).toBe(true);
    expect(isExcludedBodyIdentityMesh('Body', 'Body_00_SKIN')).toBe(true);
    expect(isExcludedBodyIdentityMesh('shadow_longcoat', 'ShadowCloth')).toBe(false);
  });

  it('re-binds Mixamo SkinnedMesh garments onto a live VRM skeleton and preserves skin weights', () => {
    const vrmTarget = makeRig('vrm');
    const mixamoOutfit = makeRig('mixamo');

    // Construct a minimal valid SkinnedMesh coat + excluded duplicate face mesh
    const geo = new THREE.BoxGeometry(0.4, 0.6, 0.25);
    const vCount = geo.getAttribute('position').count;
    const indices = new Uint16Array(vCount * 4);
    const weights = new Float32Array(vCount * 4);
    for (let i = 0; i < vCount; i++) {
      indices[i * 4] = 2; // mixamorig:Spine2 (chest)
      weights[i * 4] = 1.0;
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));

    const coatMesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ name: 'ShadowCoat' }));
    coatMesh.name = 'shadow_longcoat';
    coatMesh.bind(new THREE.Skeleton(mixamoOutfit.bones));
    mixamoOutfit.root.add(coatMesh);

    const dupFace = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial({ name: 'Face_00_SKIN' }));
    dupFace.name = 'Face';
    mixamoOutfit.root.add(dupFace);

    expect(validateSkinnedMeshWeights(coatMesh).valid).toBe(true);

    const sockets = findCharacterBoneSockets(vrmTarget.root);
    const bound = bindOutfitToCharacterSkeleton(mixamoOutfit.root, vrmTarget.root, sockets, true);

    expect(bound.parts.length).toBe(1);
    expect(bound.parts[0].slot).toBe('longcoat');
    const reboundSkinned = bound.parts[0].mesh as THREE.SkinnedMesh;
    expect(reboundSkinned.isSkinnedMesh).toBe(true);
    // Bone index 2 should now reference VRM's J_Bip_C_UpperChest!
    expect(reboundSkinned.skeleton.bones[2].name).toBe('J_Bip_C_UpperChest');
    expect(bound.parts[0].revealUniform).toBeDefined();

    bound.dispose();
  });
});
