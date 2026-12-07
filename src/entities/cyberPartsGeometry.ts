import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface CyberPartGeometries {
  limbShell: THREE.BufferGeometry;
  jointCap: THREE.BufferGeometry;
  chestPlate: THREE.BufferGeometry;
  titanChestPlate: THREE.BufferGeometry;
  backPlate: THREE.BufferGeometry;
  pauldron: THREE.BufferGeometry;
  faceVisor: THREE.BufferGeometry;
  cranialPlate: THREE.BufferGeometry;
  runnerBlade: THREE.BufferGeometry;
  gadgetUnit: THREE.BufferGeometry;
  thrusters: Record<string, THREE.BufferGeometry>;
  weapons: Record<string, THREE.BufferGeometry>;
  weaponMuzzles: Record<string, THREE.Vector3>;
  dispose(): void;
}

function makeExtrudedWeapon(points: Array<[number, number]>, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  // Shape X = forward barrel (+X), Shape Y = up (+Y), Extrude Z = thickness
  // Rotate Y by -PI/2 so +X barrel maps to +Z forward!
  geo.translate(0, 0, -thickness * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createThrusterNozzle(rTop: number, rBot: number, len: number, xOff: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(rTop, 0),
    new THREE.Vector2(rTop * 0.85, -len * 0.35),
    new THREE.Vector2(rBot, -len),
    new THREE.Vector2(rBot * 0.72, -len),
    new THREE.Vector2(0, -len * 0.25),
  ];
  const nozzle = new THREE.LatheGeometry(pts, 12);
  // Tilt slightly downward/backward
  nozzle.rotateX(-0.35);
  nozzle.translate(xOff, -0.08, -0.09);
  nozzle.computeVertexNormals();
  return nozzle;
}

let cachedParts: CyberPartGeometries | null = null;

export function getCyberPartGeometries(): CyberPartGeometries {
  if (cachedParts) return cachedParts;

  // 1. Unit-height ridged prosthetic limb shell (y = 0..1 along +Y)
  const shellPts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0.02),
    new THREE.Vector2(0.068, 0.03),
    new THREE.Vector2(0.076, 0.14),
    new THREE.Vector2(0.066, 0.22),
    new THREE.Vector2(0.078, 0.35),
    new THREE.Vector2(0.078, 0.65),
    new THREE.Vector2(0.066, 0.78),
    new THREE.Vector2(0.074, 0.88),
    new THREE.Vector2(0.064, 0.98),
    new THREE.Vector2(0, 0.99),
  ];
  const limbShell = new THREE.LatheGeometry(shellPts, 14);
  limbShell.computeVertexNormals();

  // 2. Grooved mechanical joint cap
  const capPts: THREE.Vector2[] = [
    new THREE.Vector2(0, -0.055),
    new THREE.Vector2(0.048, -0.05),
    new THREE.Vector2(0.064, -0.02),
    new THREE.Vector2(0.052, 0.0),
    new THREE.Vector2(0.064, 0.02),
    new THREE.Vector2(0.048, 0.05),
    new THREE.Vector2(0, 0.055),
  ];
  const jointCap = new THREE.LatheGeometry(capPts, 14);
  jointCap.computeVertexNormals();

  // 3. Chest plate (tactical angular armor)
  const chestShape = new THREE.Shape();
  chestShape.moveTo(-0.15, -0.1);
  chestShape.lineTo(-0.08, -0.15);
  chestShape.lineTo(0.08, -0.15);
  chestShape.lineTo(0.15, -0.1);
  chestShape.lineTo(0.18, 0.08);
  chestShape.lineTo(0.1, 0.16);
  chestShape.lineTo(0.04, 0.11);
  chestShape.lineTo(-0.04, 0.11);
  chestShape.lineTo(-0.1, 0.16);
  chestShape.lineTo(-0.18, 0.08);
  chestShape.closePath();

  const chestPlate = new THREE.ExtrudeGeometry(chestShape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  chestPlate.translate(0, 0.04, 0.09);
  chestPlate.computeVertexNormals();

  const titanChestPlate = chestPlate.clone();
  titanChestPlate.scale(1.18, 1.15, 1.35);

  // 4. Spine / back armor plate
  const backShape = new THREE.Shape();
  backShape.moveTo(-0.065, -0.18);
  backShape.lineTo(0.065, -0.18);
  backShape.lineTo(0.095, 0.04);
  backShape.lineTo(0.12, 0.17);
  backShape.lineTo(0, 0.21);
  backShape.lineTo(-0.12, 0.17);
  backShape.lineTo(-0.095, 0.04);
  backShape.closePath();
  const backPlate = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  backPlate.translate(0, 0.02, -0.145);
  backPlate.computeVertexNormals();

  // 5. Pauldron shoulder guard
  const pauldronShape = new THREE.Shape();
  pauldronShape.moveTo(-0.08, -0.02);
  pauldronShape.lineTo(0.08, -0.02);
  pauldronShape.lineTo(0.1, 0.05);
  pauldronShape.lineTo(0.04, 0.1);
  pauldronShape.lineTo(-0.04, 0.1);
  pauldronShape.lineTo(-0.1, 0.05);
  pauldronShape.closePath();
  const pauldron = new THREE.ExtrudeGeometry(pauldronShape, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  pauldron.translate(0, 0.02, -0.06);
  pauldron.computeVertexNormals();

  // 6. Face visor band
  const visorShape = new THREE.Shape();
  visorShape.moveTo(-0.095, -0.022);
  visorShape.lineTo(0.095, -0.022);
  visorShape.lineTo(0.105, 0.018);
  visorShape.lineTo(0.04, 0.028);
  visorShape.lineTo(-0.04, 0.028);
  visorShape.lineTo(-0.105, 0.018);
  visorShape.closePath();
  const faceVisor = new THREE.ExtrudeGeometry(visorShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1,
  });
  faceVisor.translate(0, 0.09, 0.065);
  faceVisor.computeVertexNormals();

  // 7. Cranial cybernetic crest
  const cranialShape = new THREE.Shape();
  cranialShape.moveTo(-0.035, 0);
  cranialShape.lineTo(0.035, 0);
  cranialShape.lineTo(0.045, 0.09);
  cranialShape.lineTo(0.02, 0.16);
  cranialShape.lineTo(-0.02, 0.16);
  cranialShape.lineTo(-0.045, 0.09);
  cranialShape.closePath();
  const cranialPlate = new THREE.ExtrudeGeometry(cranialShape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  cranialPlate.translate(0, 0.12, -0.06);
  cranialPlate.computeVertexNormals();

  // 8. Curved carbon J-blade for Sable/Wisp runner legs (mounted on Foot socket)
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(-0.02, 0.06);
  bladeShape.lineTo(0.02, 0.06);
  bladeShape.lineTo(0.025, -0.06);
  bladeShape.lineTo(0.09, -0.14);
  bladeShape.lineTo(0.16, -0.15);
  bladeShape.lineTo(0.16, -0.18);
  bladeShape.lineTo(0.07, -0.175);
  bladeShape.lineTo(-0.02, -0.08);
  bladeShape.closePath();
  const runnerBlade = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  runnerBlade.translate(0, 0, -0.0225);
  runnerBlade.rotateY(-Math.PI / 2);
  runnerBlade.computeVertexNormals();

  // 9. Hip gadget puck
  const gadgetShape = new THREE.Shape();
  gadgetShape.moveTo(-0.055, -0.065);
  gadgetShape.lineTo(0.055, -0.065);
  gadgetShape.lineTo(0.07, 0);
  gadgetShape.lineTo(0.055, 0.065);
  gadgetShape.lineTo(-0.055, 0.065);
  gadgetShape.lineTo(-0.07, 0);
  gadgetShape.closePath();
  const gadgetUnit = new THREE.ExtrudeGeometry(gadgetShape, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1,
  });
  gadgetUnit.translate(0, 0, -0.02);
  gadgetUnit.computeVertexNormals();

  // 10. Thruster pack variants (merged housing + nozzles)
  const makePackHousing = (w: number, h: number, d: number): THREE.BufferGeometry => {
    const s = new THREE.Shape();
    s.moveTo(-w, -h * 0.6);
    s.lineTo(w, -h * 0.6);
    s.lineTo(w * 0.85, h * 0.6);
    s.lineTo(0, h * 0.78);
    s.lineTo(-w * 0.85, h * 0.6);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: d,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    g.translate(0, 0.04, -d - 0.14);
    g.computeVertexNormals();
    return g;
  };

  const stockPack = mergeGeometries([
    makePackHousing(0.11, 0.16, 0.08),
    createThrusterNozzle(0.036, 0.048, 0.12, -0.065),
    createThrusterNozzle(0.036, 0.048, 0.12, 0.065),
  ]);

  const kestrelPack = mergeGeometries([
    makePackHousing(0.14, 0.19, 0.07),
    createThrusterNozzle(0.028, 0.038, 0.18, -0.09),
    createThrusterNozzle(0.028, 0.038, 0.18, 0.09),
  ]);

  const emberPack = mergeGeometries([
    makePackHousing(0.16, 0.18, 0.1),
    createThrusterNozzle(0.048, 0.072, 0.16, -0.095),
    createThrusterNozzle(0.048, 0.072, 0.16, 0.095),
  ]);

  // 11. Weapon silhouettes (14+ point side profiles)
  const pulseCarbine = makeExtrudedWeapon(
    [
      [-0.14, -0.02],
      [-0.14, 0.06],
      [-0.04, 0.06],
      [0.02, 0.09],
      [0.14, 0.09],
      [0.18, 0.07],
      [0.44, 0.07],
      [0.44, 0.03],
      [0.32, 0.03],
      [0.28, -0.01],
      [0.14, -0.01],
      [0.11, -0.11],
      [0.05, -0.11],
      [0.06, -0.02],
      [-0.02, -0.02],
      [-0.05, -0.1],
      [-0.1, -0.1],
      [-0.08, -0.02],
    ],
    0.07
  );

  const arcSmg = makeExtrudedWeapon(
    [
      [-0.08, -0.01],
      [-0.08, 0.07],
      [0.04, 0.085],
      [0.22, 0.085],
      [0.25, 0.055],
      [0.32, 0.055],
      [0.32, 0.025],
      [0.22, 0.02],
      [0.16, -0.02],
      [0.11, -0.13],
      [0.06, -0.13],
      [0.07, -0.02],
      [0.0, -0.02],
      [-0.03, -0.1],
      [-0.07, -0.1],
      [-0.05, -0.01],
    ],
    0.065
  );

  const scatterBreaker = makeExtrudedWeapon(
    [
      [-0.16, -0.03],
      [-0.16, 0.05],
      [-0.04, 0.06],
      [0.08, 0.08],
      [0.4, 0.08],
      [0.4, 0.045],
      [0.44, 0.045],
      [0.44, 0.02],
      [0.34, 0.02],
      [0.31, -0.04],
      [0.14, -0.04],
      [0.1, -0.02],
      [0.0, -0.02],
      [-0.03, -0.11],
      [-0.09, -0.11],
      [-0.07, -0.03],
    ],
    0.085
  );

  const railLance = makeExtrudedWeapon(
    [
      [-0.18, -0.03],
      [-0.18, 0.07],
      [-0.02, 0.075],
      [0.05, 0.11],
      [0.22, 0.11],
      [0.25, 0.08],
      [0.64, 0.08],
      [0.64, 0.05],
      [0.48, 0.05],
      [0.48, 0.02],
      [0.62, 0.02],
      [0.62, -0.01],
      [0.2, -0.01],
      [0.15, -0.06],
      [0.02, -0.04],
      [-0.02, -0.12],
      [-0.08, -0.12],
      [-0.06, -0.03],
    ],
    0.08
  );

  cachedParts = {
    limbShell,
    jointCap,
    chestPlate,
    titanChestPlate,
    backPlate,
    pauldron,
    faceVisor,
    cranialPlate,
    runnerBlade,
    gadgetUnit,
    thrusters: {
      'stock-jets': stockPack,
      'kestrel-v': kestrelPack,
      'ember-ab': emberPack,
    },
    weapons: {
      'pulse-carbine': pulseCarbine,
      'arc-smg': arcSmg,
      'scatter-breaker': scatterBreaker,
      'rail-lance': railLance,
    },
    weaponMuzzles: {
      'pulse-carbine': new THREE.Vector3(0, 0.05, 0.46),
      'arc-smg': new THREE.Vector3(0, 0.04, 0.34),
      'scatter-breaker': new THREE.Vector3(0, 0.04, 0.46),
      'rail-lance': new THREE.Vector3(0, 0.05, 0.66),
    },
    dispose(): void {
      limbShell.dispose();
      jointCap.dispose();
      chestPlate.dispose();
      titanChestPlate.dispose();
      backPlate.dispose();
      pauldron.dispose();
      faceVisor.dispose();
      cranialPlate.dispose();
      runnerBlade.dispose();
      gadgetUnit.dispose();
      for (const g of Object.values(this.thrusters)) g.dispose();
      for (const g of Object.values(this.weapons)) g.dispose();
      cachedParts = null;
    },
  };

  return cachedParts;
}

