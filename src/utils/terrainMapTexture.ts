/**
 * terrainMapTexture.ts
 * Generates and caches a high-resolution topographic island map image directly
 * from `getTerrainHeight(x, z)` with bathymetry gradients, coastline glow,
 * directional hillshade relief, and elevation contour lines.
 */

import { WATER_LEVEL } from '../domain/world/island';
import { WORLD_MAP_SPAN } from '../domain/world/mapProjection';
import { getTerrainHeight } from '../world/terrain';

const cachedBySize = new Map<number, string>();

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

export function getIslandTopographicDataUrl(size = 512): string {
  if (typeof document === 'undefined') return '';
  const existing = cachedBySize.get(size);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const halfSpan = WORLD_MAP_SPAN / 2;
  const step = WORLD_MAP_SPAN / size;

  // Pre-sample heights on a (size + 1) grid for fast hillshade & contours
  const stride = size + 1;
  const heights = new Float32Array(stride * stride);
  for (let py = 0; py < stride; py++) {
    const wz = -halfSpan + py * step;
    for (let px = 0; px < stride; px++) {
      const wx = -halfSpan + px * step;
      heights[py * stride + px] = getTerrainHeight(wx, wz);
    }
  }

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const idx = py * stride + px;
      const h = heights[idx];
      const hx = heights[py * stride + px + 1];
      const hz = heights[(py + 1) * stride + px];

      // Directional sunlight from NW (-X, -Z)
      const dx = (hx - h) / step;
      const dz = (hz - h) / step;
      const shade = Math.max(0.68, Math.min(1.24, 0.96 - dx * 0.45 - dz * 0.45));

      let r = 8;
      let g = 20;
      let b = 36;

      if (h < WATER_LEVEL - 0.15) {
        // Ocean bathymetry
        const depthT = Math.max(0, Math.min(1, (WATER_LEVEL - h) / 4.5));
        r = lerp(16, 6, depthT);
        g = lerp(74, 22, depthT);
        b = lerp(102, 42, depthT);
      } else if (h < WATER_LEVEL + 0.55) {
        // Luminous shallow coastline & sandy beach
        const shoreT = (h - (WATER_LEVEL - 0.15)) / 0.7;
        r = lerp(34, 152, shoreT);
        g = lerp(146, 154, shoreT);
        b = lerp(158, 114, shoreT);
      } else {
        // Highland terrain with elevation gradient
        const elevT = Math.max(0, Math.min(1, (h - 0.5) / 22));
        if (elevT < 0.35) {
          const t = elevT / 0.35;
          r = lerp(34, 46, t);
          g = lerp(84, 108, t);
          b = lerp(62, 74, t);
        } else if (elevT < 0.75) {
          const t = (elevT - 0.35) / 0.4;
          r = lerp(46, 86, t);
          g = lerp(108, 118, t);
          b = lerp(74, 96, t);
        } else {
          const t = (elevT - 0.75) / 0.25;
          r = lerp(86, 178, t);
          g = lerp(118, 192, t);
          b = lerp(96, 214, t);
        }

        r *= shade;
        g *= shade;
        b *= shade;

        // Crisp golden topographic contour lines every 3.5m of altitude
        const contourInterval = 3.5;
        const c0 = Math.floor(h / contourInterval);
        const cx = Math.floor(hx / contourInterval);
        const cz = Math.floor(hz / contourInterval);
        if (c0 !== cx || c0 !== cz) {
          r = lerp(r, 232, 0.36);
          g = lerp(g, 196, 0.36);
          b = lerp(b, 108, 0.36);
        }
      }

      // Subtle glowing shoreline edge
      if (h >= WATER_LEVEL - 0.12 && h <= WATER_LEVEL + 0.18) {
        r = lerp(r, 103, 0.42);
        g = lerp(g, 232, 0.42);
        b = lerp(b, 249, 0.42);
      }

      const outIdx = (py * size + px) * 4;
      data[outIdx] = Math.max(0, Math.min(255, Math.round(r)));
      data[outIdx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      data[outIdx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      data[outIdx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  cachedBySize.set(size, url);
  return url;
}
