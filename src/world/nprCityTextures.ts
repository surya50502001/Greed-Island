import * as THREE from 'three';

/**
 * nprCityTextures.ts
 *
 * Generates a single 1024x512 (4x2 tiles of 256x256) procedural anime-style
 * painted architectural texture atlas via HTML5 Canvas2D, with zero external
 * image assets required and safe headless fallback for unit tests.
 *
 * Tile mapping corresponds directly to the vertex `aSurface` attribute (0..7):
 *   0 = Warm Stucco Plaster
 *   1 = Carved Oak Timber Planks
 *   2 = Scalloped Ceramic / Slate Roof Shingles (neutral tintable)
 *   3 = Chiseled Medieval Ashlar Masonry & Cobblestones (neutral tintable)
 *   4 = Warm Candlelit Leaded Window Lattice & Glowing Lanterns
 *   5 = Woven Guild Banner & Market Awning Canvas (neutral tintable)
 *   6 = Carved Monument Marble & Citadel Stone
 *   7 = Painted Botanical Leaf & Sakura Blossom Clusters (neutral tintable)
 */

let cachedAtlasTexture: THREE.Texture | null = null;

function pseudoRand(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function drawPlasterTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number): void {
  ctx.fillStyle = '#f3ece0';
  ctx.fillRect(ox, oy, size, size);

  // Subtle hand-painted trowel strokes
  for (let i = 0; i < 240; i++) {
    const x = ox + pseudoRand(i * 3.1) * size;
    const y = oy + pseudoRand(i * 7.3) * size;
    const w = 14 + pseudoRand(i * 1.9) * 28;
    const h = 6 + pseudoRand(i * 5.7) * 14;
    const shade = 228 + Math.floor(pseudoRand(i * 11.1) * 22);
    ctx.fillStyle = `rgba(${shade}, ${shade - 8}, ${shade - 18}, 0.25)`;
    ctx.fillRect(x, y, w, h);
  }
  // Fine plaster speckles
  for (let i = 0; i < 320; i++) {
    const x = ox + pseudoRand(i * 13.7 + 500) * size;
    const y = oy + pseudoRand(i * 19.3 + 500) * size;
    ctx.fillStyle = pseudoRand(i * 2.1) > 0.5 ? 'rgba(130,110,90,0.09)' : 'rgba(255,250,240,0.22)';
    ctx.fillRect(x, y, 2, 2);
  }
}

function drawTimberTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, size: number): void {
  ctx.fillStyle = '#e5d4c0';
  ctx.fillRect(ox, oy, size, size);

  const plankCount = 6;
  const pw = size / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const px = ox + p * pw;
    const v = 212 + Math.floor(pseudoRand(p * 17.1) * 32);
    ctx.fillStyle = `rgb(${v}, ${Math.floor(v * 0.92)}, ${Math.floor(v * 0.84)})`;
    ctx.fillRect(px, oy, pw, size);

    // Painted wood grain fibers
    for (let g = 0; g < 22; g++) {
      const gx = px + pseudoRand(p * 100 + g) * (pw - 4);
      ctx.fillStyle = g % 3 === 0 ? 'rgba(65, 40, 20, 0.14)' : 'rgba(255, 240, 220, 0.14)';
      ctx.fillRect(gx, oy, 1.5, size);
    }

    // Crisp plank dark seam & highlight
    ctx.fillStyle = 'rgba(42, 24, 12, 0.42)';
    ctx.fillRect(px, oy, 2.5, size);
    ctx.fillStyle = 'rgba(255, 245, 232, 0.22)';
    ctx.fillRect(px + 2.5, oy, 1.5, size);
  }
  // Horizontal beam nail accents
  for (let r = 0; r < 2; r++) {
    const ry = oy + (r === 0 ? 18 : size - 20);
    for (let p = 0; p < plankCount; p++) {
      ctx.fillStyle = 'rgba(40, 28, 22, 0.45)';
      ctx.beginPath();
      ctx.arc(ox + (p + 0.5) * pw, ry, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawShingleRoofTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number
): void {
  ctx.fillStyle = '#d4d8df';
  ctx.fillRect(ox, oy, size, size);

  const rows = 8;
  const cols = 8;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    const y0 = oy + r * rh;
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x0 = ox + c * cw + offset;
      const lum = 205 + Math.floor(pseudoRand(r * 31 + c * 17) * 40);
      ctx.fillStyle = `rgb(${lum}, ${lum + 3}, ${Math.min(255, lum + 8)})`;
      ctx.fillRect(x0 + 1, y0 + 1, cw - 2, rh - 2);

      // Painted top specular edge
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(x0 + 2, y0 + 2, cw - 4, 2.5);

      // Crisp dark under-shingle shadow lip (characteristic anime roof line)
      ctx.fillStyle = 'rgba(25, 32, 48, 0.42)';
      ctx.fillRect(x0, y0 + rh - 4, cw, 4);

      // Side shingle divider
      ctx.fillStyle = 'rgba(30, 38, 56, 0.30)';
      ctx.fillRect(x0, y0, 2, rh);
    }
  }
}

function drawAshlarStoneTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number
): void {
  // Deep mortar bed
  ctx.fillStyle = '#6c727d';
  ctx.fillRect(ox, oy, size, size);

  const rows = 6;
  const cols = 4;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    const y0 = oy + r * rh;
    const shift = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x0 = ox + c * cw + shift;
      const lum = 200 + Math.floor(pseudoRand(r * 23 + c * 47) * 42);
      const warm = Math.floor((pseudoRand(r * 13 + c * 5) - 0.5) * 14);
      ctx.fillStyle = `rgb(${lum + warm}, ${lum}, ${lum - warm})`;
      ctx.fillRect(x0 + 2.5, y0 + 2.5, cw - 5, rh - 5);

      // Chiseled top & left bright chamfer highlight
      ctx.fillStyle = 'rgba(255, 252, 245, 0.34)';
      ctx.fillRect(x0 + 2.5, y0 + 2.5, cw - 5, 3);
      ctx.fillRect(x0 + 2.5, y0 + 2.5, 3, rh - 5);

      // Bottom stone bevel shadow
      ctx.fillStyle = 'rgba(38, 42, 52, 0.35)';
      ctx.fillRect(x0 + 2.5, y0 + rh - 5.5, cw - 5, 3);
    }
  }
}

function drawLeadedWindowTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number
): void {
  const grad = ctx.createRadialGradient(
    ox + size * 0.5,
    oy + size * 0.48,
    size * 0.08,
    ox + size * 0.5,
    oy + size * 0.5,
    size * 0.65
  );
  grad.addColorStop(0, '#fff7cc');
  grad.addColorStop(0.55, '#fbbf24');
  grad.addColorStop(1, '#b45309');
  ctx.fillStyle = grad;
  ctx.fillRect(ox, oy, size, size);

  // Crisp medieval leaded window grid panes (3x4 + border frame)
  ctx.strokeStyle = '#29201b';
  ctx.lineWidth = 6;
  ctx.strokeRect(ox + 3, oy + 3, size - 6, size - 6);

  ctx.lineWidth = 4;
  for (let i = 1; i < 3; i++) {
    const x = ox + (i / 3) * size;
    ctx.beginPath();
    ctx.moveTo(x, oy);
    ctx.lineTo(x, oy + size);
    ctx.stroke();
  }
  for (let j = 1; j < 4; j++) {
    const y = oy + (j / 4) * size;
    ctx.beginPath();
    ctx.moveTo(ox, y);
    ctx.lineTo(ox + size, y);
    ctx.stroke();
  }
}

function drawWovenClothTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number
): void {
  ctx.fillStyle = '#f2eee7';
  ctx.fillRect(ox, oy, size, size);

  for (let y = 0; y < size; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(40, 35, 35, 0.08)' : 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(ox, oy + y, size, 3);
  }
  for (let x = 0; x < size; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(40, 35, 35, 0.06)' : 'rgba(255, 255, 255, 0.12)';
    ctx.fillRect(ox + x, oy, 3, size);
  }
  // Subtle border trim accent
  ctx.strokeStyle = 'rgba(245, 200, 90, 0.45)';
  ctx.lineWidth = 5;
  ctx.strokeRect(ox + 8, oy + 8, size - 16, size - 16);
}

function drawCarvedMarbleTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number
): void {
  ctx.fillStyle = '#eceff5';
  ctx.fillRect(ox, oy, size, size);

  for (let i = 0; i < 36; i++) {
    ctx.strokeStyle = 'rgba(130, 145, 170, 0.18)';
    ctx.lineWidth = 2 + pseudoRand(i * 4.1) * 3;
    ctx.beginPath();
    const y0 = oy + pseudoRand(i * 9.2) * size;
    ctx.moveTo(ox, y0);
    ctx.bezierCurveTo(
      ox + size * 0.33,
      y0 + (pseudoRand(i) - 0.5) * 45,
      ox + size * 0.66,
      y0 + (pseudoRand(i + 2) - 0.5) * 45,
      ox + size,
      y0 + (pseudoRand(i + 4) - 0.5) * 30
    );
    ctx.stroke();
  }
}

function drawFoliageClusterTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  size: number
): void {
  ctx.fillStyle = '#c8c8c8';
  ctx.fillRect(ox, oy, size, size);

  for (let i = 0; i < 180; i++) {
    const cx = ox + pseudoRand(i * 5.1) * size;
    const cy = oy + pseudoRand(i * 8.9) * size;
    const rad = 10 + pseudoRand(i * 3.7) * 18;
    const lum = 185 + Math.floor(pseudoRand(i * 12.3) * 65);
    ctx.fillStyle = `rgba(${lum}, ${lum}, ${lum}, 0.85)`;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function getNprCityAtlasTexture(): THREE.Texture {
  if (cachedAtlasTexture) return cachedAtlasTexture;

  if (typeof document === 'undefined') {
    const data = new Uint8Array([235, 228, 214, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    cachedAtlasTexture = fallback;
    return fallback;
  }

  const tileSize = 256;
  const cols = 4;
  const rows = 2;
  const canvas = document.createElement('canvas');
  canvas.width = tileSize * cols;
  canvas.height = tileSize * rows;
  const ctx = canvas.getContext('2d')!;

  drawPlasterTile(ctx, 0 * tileSize, 0 * tileSize, tileSize);
  drawTimberTile(ctx, 1 * tileSize, 0 * tileSize, tileSize);
  drawShingleRoofTile(ctx, 2 * tileSize, 0 * tileSize, tileSize);
  drawAshlarStoneTile(ctx, 3 * tileSize, 0 * tileSize, tileSize);

  drawLeadedWindowTile(ctx, 0 * tileSize, 1 * tileSize, tileSize);
  drawWovenClothTile(ctx, 1 * tileSize, 1 * tileSize, tileSize);
  drawCarvedMarbleTile(ctx, 2 * tileSize, 1 * tileSize, tileSize);
  drawFoliageClusterTile(ctx, 3 * tileSize, 1 * tileSize, tileSize);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;

  cachedAtlasTexture = tex;
  return tex;
}
