/**
 * proceduralPbrTextures.ts
 *
 * 100% runtime procedural PBR texture synthesizer (zero external image files):
 *  - Botanical deciduous leaf cluster (albedo + alpha cutout)
 *  - Evergreen alpine conifer pine bough (albedo + alpha cutout)
 *  - Fissured organic tree bark (albedo + Sobel tangent normal)
 *  - Tileable terrain & cliff micro-detail PBR normal + roughness maps
 */

import * as THREE from 'three';

export interface ProceduralPbrTexturePack {
  deciduousLeafMap: THREE.CanvasTexture;
  pineFrondMap: THREE.CanvasTexture;
  barkAlbedoMap: THREE.CanvasTexture;
  barkNormalMap: THREE.DataTexture;
  terrainDetailNormalMap: THREE.DataTexture;
  terrainDetailRoughnessMap: THREE.DataTexture;
  dispose: () => void;
}

function makePrng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/** Synthesizes a lush botanical oak/broadleaf cluster with twigs, layered leaf AO, and sunlit tips. */
function createDeciduousLeafTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d')!;
  const rand = makePrng(40219);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.52;

  // Inner organic dark twig network
  ctx.strokeStyle = 'rgba(54, 42, 28, 0.92)';
  ctx.lineCap = 'round';
  for (let b = 0; b < 9; b++) {
    const ang = (b / 9) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const len = size * (0.24 + rand() * 0.16);
    ctx.lineWidth = 4 + rand() * 3.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(
      cx + Math.cos(ang + 0.25) * len * 0.55,
      cy + Math.sin(ang + 0.25) * len * 0.55,
      cx + Math.cos(ang) * len,
      cy + Math.sin(ang) * len
    );
    ctx.stroke();
  }

  // Layer 260 overlapping crisp pointed leaves (dark inner occlusion -> bright sunlit outer crown)
  // Painted in bright neutral olive-white luminance so per-instance forest tints multiply naturally!
  for (let i = 0; i < 260; i++) {
    const layer = i / 260; // 0 = deep interior shadow, 1 = sunlit outer canopy leaves
    const ang = rand() * Math.PI * 2;
    const dist = Math.pow(rand(), 0.62) * (size * 0.41);
    const lx = cx + Math.cos(ang) * dist;
    const ly = cy + Math.sin(ang) * dist;
    const leafLen = 22 + rand() * 24;
    const leafWid = leafLen * (0.44 + rand() * 0.18);
    const rot = ang + (rand() - 0.5) * 1.1;

    const shade = 0.42 + layer * 0.58;
    const r = Math.round((168 + rand() * 34) * shade);
    const g = Math.round((208 + rand() * 36) * shade);
    const b = Math.round((145 + rand() * 26) * shade);

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);

    // Pointed botanical leaf silhouette
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.5, 0);
    ctx.bezierCurveTo(-leafLen * 0.2, -leafWid, leafLen * 0.25, -leafWid * 0.85, leafLen * 0.54, 0);
    ctx.bezierCurveTo(leafLen * 0.25, leafWid * 0.85, -leafLen * 0.2, leafWid, -leafLen * 0.5, 0);
    ctx.closePath();
    ctx.fill();

    // Subtle crisp leaf midrib highlight
    ctx.strokeStyle = `rgba(235, 248, 212, ${0.14 + layer * 0.22})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-leafLen * 0.42, 0);
    ctx.lineTo(leafLen * 0.44, 0);
    ctx.stroke();

    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Synthesizes layered alpine conifer/pine boughs with hundreds of crisp evergreen needles. */
function createPineFrondTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d')!;
  const rand = makePrng(77813);
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.52;

  // Radial woody bough spokes + fine conifer needle sprays
  for (let spoke = 0; spoke < 16; spoke++) {
    const baseAng = (spoke / 16) * Math.PI * 2 + (rand() - 0.5) * 0.16;
    const spokeLen = size * (0.30 + rand() * 0.14);
    const shadeBase = 0.46 + (spoke / 16) * 0.54;

    ctx.strokeStyle = 'rgba(62, 46, 30, 0.88)';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(baseAng) * spokeLen * 0.85, cy + Math.sin(baseAng) * spokeLen * 0.85);
    ctx.stroke();

    // Dense paired needle bursts along each branchlet
    for (let step = 0; step < 26; step++) {
      const t = 0.14 + (step / 25) * 0.86;
      const px = cx + Math.cos(baseAng) * spokeLen * t;
      const py = cy + Math.sin(baseAng) * spokeLen * t;
      const spread = (1 - t * 0.55) * 38 + 10;

      for (const side of [-1, 1]) {
        const nAng = baseAng + side * (0.48 + rand() * 0.42);
        const nLen = spread * (0.65 + rand() * 0.55);
        const lit = shadeBase * (0.72 + t * 0.35);
        const r = Math.round((136 + rand() * 34) * lit);
        const g = Math.round((196 + rand() * 42) * lit);
        const b = Math.round((138 + rand() * 28) * lit);

        ctx.strokeStyle = `rgb(${r},${g},${b})`;
        ctx.lineWidth = 2.6 + rand() * 1.6;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(nAng) * nLen, py + Math.sin(nAng) * nLen);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Tileable fissured organic tree bark albedo + Sobel normal map. */
function createBarkTextures(): { albedo: THREE.CanvasTexture; normal: THREE.DataTexture } {
  const size = 256;
  const canvas = createCanvas(size);
  const ctx = canvas.getContext('2d')!;
  const heights = new Float32Array(size * size);

  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      // Seamless periodic fissured bark ridges
      const furrow =
        Math.sin(u * 14 + Math.sin(v * 3) * 1.4) * 0.42 +
        Math.sin(u * 29 - Math.cos(v * 5) * 1.1) * 0.28 +
        Math.sin(u * 53 + v * 11) * 0.16 +
        Math.cos(v * 18 + u * 7) * 0.14;
      const h = Math.max(0, Math.min(1, 0.5 + furrow * 0.5));
      heights[y * size + x] = h;

      const moss = Math.max(0, Math.sin(u * 3 + v * 2) * Math.cos(v * 4 - u) - 0.45) * 1.4;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(52 + h * 54 - moss * 14);
      img.data[idx + 1] = Math.round(42 + h * 44 + moss * 34);
      img.data[idx + 2] = Math.round(33 + h * 34 - moss * 10);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const albedo = new THREE.CanvasTexture(canvas);
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.repeat.set(2, 4);
  albedo.needsUpdate = true;

  const normalData = new Uint8Array(size * size * 4);
  const strength = 2.8;
  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const dx = (heights[y * size + xNext] - heights[y * size + xPrev]) * strength;
      const dy = (heights[yNext * size + x] - heights[yPrev * size + x]) * strength;
      const len = Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;
    }
  }

  const normal = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.colorSpace = THREE.NoColorSpace;
  normal.repeat.set(2, 4);
  normal.needsUpdate = true;

  return { albedo, normal };
}

/** Seamless periodic micro-detail PBR normal + roughness map for photoreal ground & stratified cliffs. */
function createTerrainDetailMaps(): {
  normal: THREE.DataTexture;
  roughness: THREE.DataTexture;
} {
  const size = 256;
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const n1 = Math.sin(u * 4 + Math.cos(v * 3) * 1.1) * Math.cos(v * 4 - Math.sin(u * 2) * 0.9);
      const n2 = Math.sin(u * 11 + v * 9) * Math.cos(u * 7 - v * 13);
      const n3 = Math.sin(u * 23 - v * 19) * Math.sin(u * 17 + v * 29);
      const n4 = Math.cos(u * 41 + v * 37) * 0.5;
      heights[y * size + x] = 0.5 + n1 * 0.22 + n2 * 0.16 + n3 * 0.1 + n4 * 0.06;
    }
  }

  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);
  const strength = 2.4;

  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const dx = (heights[y * size + xNext] - heights[y * size + xPrev]) * strength;
      const dy = (heights[yNext * size + x] - heights[yPrev * size + x]) * strength;
      const len = Math.hypot(dx, dy, 1);

      const idx = (y * size + x) * 4;
      normalData[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      const rVal = Math.round(Math.max(150, Math.min(248, 224 - heights[y * size + x] * 48)));
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  const normal = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normal.wrapS = THREE.RepeatWrapping;
  normal.wrapT = THREE.RepeatWrapping;
  normal.colorSpace = THREE.NoColorSpace;
  normal.needsUpdate = true;

  const roughness = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;
  roughness.colorSpace = THREE.NoColorSpace;
  roughness.needsUpdate = true;

  return { normal, roughness };
}

export function createProceduralPbrTexturePack(): ProceduralPbrTexturePack {
  const deciduousLeafMap = createDeciduousLeafTexture();
  const pineFrondMap = createPineFrondTexture();
  const bark = createBarkTextures();
  const terrainDetail = createTerrainDetailMaps();

  return {
    deciduousLeafMap,
    pineFrondMap,
    barkAlbedoMap: bark.albedo,
    barkNormalMap: bark.normal,
    terrainDetailNormalMap: terrainDetail.normal,
    terrainDetailRoughnessMap: terrainDetail.roughness,
    dispose: () => {
      deciduousLeafMap.dispose();
      pineFrondMap.dispose();
      bark.albedo.dispose();
      bark.normal.dispose();
      terrainDetail.normal.dispose();
      terrainDetail.roughness.dispose();
    },
  };
}
