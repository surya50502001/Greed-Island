import * as THREE from 'three';

export interface ProceduralSkeletonResult {
  root: THREE.Group;
  joints: Map<string, THREE.Object3D>;
  dispose(): void;
}

function makeOrganicSegmentGeo(length: number, rTop: number, rMid: number, rBot: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(rBot * 0.85, 0),
    new THREE.Vector2(rBot, length * 0.12),
    new THREE.Vector2(rMid, length * 0.56),
    new THREE.Vector2(rTop, length * 0.88),
    new THREE.Vector2(rTop * 0.85, length),
    new THREE.Vector2(0, length),
  ];
  const geo = new THREE.LatheGeometry(pts, 12);
  geo.computeVertexNormals();
  return geo;
}

function makeTorsoGeo(height: number, wBot: number, wTop: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-wBot, 0);
  shape.lineTo(wBot, 0);
  shape.lineTo(wTop, height * 0.82);
  shape.lineTo(wTop * 0.72, height);
  shape.lineTo(-wTop * 0.72, height);
  shape.lineTo(-wTop, height * 0.82);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.09);
  geo.computeVertexNormals();
  return geo;
}

function makeHeadGeo(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.06, 0.01),
    new THREE.Vector2(0.085, 0.06),
    new THREE.Vector2(0.105, 0.13),
    new THREE.Vector2(0.095, 0.2),
    new THREE.Vector2(0.05, 0.24),
    new THREE.Vector2(0, 0.245),
  ];
  const geo = new THREE.LatheGeometry(pts, 14);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Fallback articulated humanoid skeleton when human.glb is unavailable.
 * Uses only sculpted LatheGeometry / ExtrudeGeometry organic segments (zero primitives).
 */
export function buildProceduralCyborgSkeleton(
  suitColor: string,
  darkColor: string
): ProceduralSkeletonResult {
  const root = new THREE.Group();
  root.name = 'ProceduralCyborgRoot';
  const joints = new Map<string, THREE.Object3D>();
  const geos: THREE.BufferGeometry[] = [];

  const suitMat = new THREE.MeshStandardMaterial({
    color: suitColor,
    roughness: 0.65,
    metalness: 0.15,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: '#c99374',
    roughness: 0.62,
    metalness: 0.05,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: darkColor,
    roughness: 0.52,
    metalness: 0.35,
  });

  const makeJoint = (name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    joints.set(name, g);
    return g;
  };

  const hips = makeJoint('Hips', root, 0, 1.0, 0);
  const pelvisGeo = makeTorsoGeo(0.16, 0.14, 0.15);
  geos.push(pelvisGeo);
  const pelvisMesh = new THREE.Mesh(pelvisGeo, darkMat);
  pelvisMesh.position.y = -0.08;
  pelvisMesh.castShadow = true;
  hips.add(pelvisMesh);

  const spine = makeJoint('Spine', hips, 0, 0.1, 0);
  const spine1 = makeJoint('Spine1', spine, 0, 0.12, 0);
  const spine2 = makeJoint('Spine2', spine1, 0, 0.14, 0);
  const chestGeo = makeTorsoGeo(0.28, 0.14, 0.2);
  geos.push(chestGeo);
  const chestMesh = new THREE.Mesh(chestGeo, suitMat);
  chestMesh.position.y = -0.08;
  chestMesh.castShadow = true;
  spine2.add(chestMesh);

  const neck = makeJoint('Neck', spine2, 0, 0.22, 0);
  const head = makeJoint('Head', neck, 0, 0.08, 0);
  const headGeo = makeHeadGeo();
  geos.push(headGeo);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  head.add(headMesh);

  // Arms (+X = left, -X = right)
  const upperArmGeo = makeOrganicSegmentGeo(0.26, 0.055, 0.052, 0.045);
  const foreArmGeo = makeOrganicSegmentGeo(0.24, 0.044, 0.048, 0.036);
  geos.push(upperArmGeo, foreArmGeo);

  for (const side of ['Left', 'Right'] as const) {
    const s = side === 'Left' ? 1 : -1;
    const sh = makeJoint(`${side}Shoulder`, spine2, s * 0.16, 0.18, 0);
    const arm = makeJoint(`${side}Arm`, sh, s * 0.06, 0, 0);
    const armMesh = new THREE.Mesh(upperArmGeo, suitMat);
    armMesh.rotation.z = s > 0 ? Math.PI : -Math.PI;
    armMesh.castShadow = true;
    arm.add(armMesh);

    const fore = makeJoint(`${side}ForeArm`, arm, 0, -0.26, 0);
    const foreMesh = new THREE.Mesh(foreArmGeo, skinMat);
    foreMesh.rotation.z = Math.PI;
    foreMesh.castShadow = true;
    fore.add(foreMesh);

    makeJoint(`${side}Hand`, fore, 0, -0.24, 0);
  }

  // Legs
  const thighGeo = makeOrganicSegmentGeo(0.42, 0.082, 0.075, 0.06);
  const shinGeo = makeOrganicSegmentGeo(0.41, 0.058, 0.064, 0.044);
  geos.push(thighGeo, shinGeo);

  for (const side of ['Left', 'Right'] as const) {
    const s = side === 'Left' ? 1 : -1;
    const upLeg = makeJoint(`${side}UpLeg`, hips, s * 0.1, -0.04, 0);
    const upMesh = new THREE.Mesh(thighGeo, darkMat);
    upMesh.rotation.z = Math.PI;
    upMesh.castShadow = true;
    upLeg.add(upMesh);

    const leg = makeJoint(`${side}Leg`, upLeg, 0, -0.42, 0);
    const legMesh = new THREE.Mesh(shinGeo, darkMat);
    legMesh.rotation.z = Math.PI;
    legMesh.castShadow = true;
    leg.add(legMesh);

    makeJoint(`${side}Foot`, leg, 0, -0.41, 0);
  }

  return {
    root,
    joints,
    dispose(): void {
      for (const g of geos) g.dispose();
      suitMat.dispose();
      skinMat.dispose();
      darkMat.dispose();
    },
  };
}

