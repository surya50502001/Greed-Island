/**
 * terrainMapTexture.ts
 * Generates and caches a high-resolution multi-biome topographic island map image
 * directly from `getTerrainHeight(x, z)` and `getTerrainColor(x, z, y)` with
 * bathymetry gradients, coastline glow, NW hillshade relief, and contour lines.
 */

import { WATER_LEVEL } from '../domain/world/island';
import { WORLD_MAP_SPAN } from '../domain/world/mapProjection';
import { getTerrainColor, getTerrainHeight } from '../world/terrain';
import {
  PHOTOREAL_WATER_LEVEL,
  samplePhotorealBiome,
} from '../world/photorealWorld';

const cachedBySize = new Map<number, string>();
const cachedPhotorealByKey = new Map<string, string>();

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
    const wz = -halfSpan + py * step;
    for (let px = 0; px < size; px++) {
      const wx = -halfSpan + px * step;
      const idx = py * stride + px;
      const h = heights[idx];
      const hx = heights[py * stride + px + 1];
      const hz = heights[(py + 1) * stride + px];

      const dx = (hx - h) / step;
      const dz = (hz - h) / step;
      const shade = Math.max(0.65, Math.min(1.26, 0.96 - dx * 0.48 - dz * 0.48));

      let r = 8;
      let g = 20;
      let b = 36;

      if (h < WATER_LEVEL - 0.15) {
        const depthT = Math.max(0, Math.min(1, (WATER_LEVEL - h) / 4.5));
        r = lerp(16, 6, depthT);
        g = lerp(74, 22, depthT);
        b = lerp(102, 42, depthT);
      } else if (h < WATER_LEVEL + 0.55) {
        const shoreT = (h - (WATER_LEVEL - 0.15)) / 0.7;
        r = lerp(34, 152, shoreT);
        g = lerp(146, 154, shoreT);
        b = lerp(158, 114, shoreT);
      } else {
        // Multi-biome color synced with 3D world terrain colors
        const [tr, tg, tb] = getTerrainColor(wx, wz, h);
        r = tr * 138 * shade;
        g = tg * 138 * shade;
        b = tb * 132 * shade;

        // Golden topographic contour lines every 4.5m altitude
        const contourInterval = 4.5;
        const c0 = Math.floor(h / contourInterval);
        const cx = Math.floor(hx / contourInterval);
        const cz = Math.floor(hz / contourInterval);
        if (c0 !== cx || c0 !== cz) {
          r = lerp(r, 234, 0.38);
          g = lerp(g, 198, 0.38);
          b = lerp(b, 108, 0.38);
        }
      }

      // Luminous shoreline rim
      if (h >= WATER_LEVEL - 0.14 && h <= WATER_LEVEL + 0.22) {
        r = lerp(r, 103, 0.46);
        g = lerp(g, 232, 0.46);
        b = lerp(b, 249, 0.46);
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

/**
 * Generates and caches a crisp satellite-topographic map directly from `samplePhotorealBiome(wx, wz)`
 * for the 1,000 km procedural continent: turquoise valley river, sandy banks, sunlit meadow bluff,
 * dense emerald valley forests, and hillshaded alpine mountain ranges with golden elevation contours.
 */
export function getPhotorealTopographicDataUrl(size = 512, worldSpan = 3200): string {
  if (typeof document === 'undefined') return '';
  const key = `${size}_${worldSpan}`;
  const existing = cachedPhotorealByKey.get(key);
  if (existing) return existing;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const halfSpan = worldSpan / 2;
  const step = worldSpan / size;

  const stride = size + 1;
  const heights = new Float32Array(stride * stride);
  const forests = new Float32Array(stride * stride);
  const riverMasks = new Float32Array(stride * stride);

  for (let py = 0; py < stride; py++) {
    const wz = -halfSpan + py * step;
    for (let px = 0; px < stride; px++) {
      const wx = -halfSpan + px * step;
      const sample = samplePhotorealBiome(wx, wz);
      const idx = py * stride + px;
      heights[idx] = sample.height;
      forests[idx] = sample.forestDensity;
      riverMasks[idx] =
        sample.riverDist < sample.riverWidth * 1.15
          ? 1
          : sample.riverDist < sample.riverWidth + 14
            ? 0.5
            : 0;
    }
  }

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const idx = py * stride + px;
      const h = heights[idx];
      const hx = heights[py * stride + px + 1];
      const hz = heights[(py + 1) * stride + px];

      const dx = (hx - h) / step;
      const dz = (hz - h) / step;
      const shade = Math.max(0.56, Math.min(1.34, 0.96 - dx * 0.55 - dz * 0.55));
      const rMask = riverMasks[idx];

      let r: number;
      let g: number;
      let b: number;

      if (h <= PHOTOREAL_WATER_LEVEL + 0.15 || rMask > 0.8) {
        r = 24;
        g = 118;
        b = 152;
      } else if (rMask > 0.25 && h < 4.5) {
        // Warm sandy riverbanks
        r = 178 * shade;
        g = 160 * shade;
        b = 118 * shade;
      } else if (h > 92) {
        // Towering alpine granite peaks & pale ridge crests
        const peakT = Math.min(1, (h - 92) / 190);
        r = lerp(92, 198, peakT) * shade;
        g = lerp(96, 206, peakT) * shade;
        b = lerp(104, 218, peakT) * shade;
      } else {
        // Sunlit emerald meadows vs dense deep forest canopy
        const f = forests[idx];
        r = lerp(92, 38, f) * shade;
        g = lerp(136, 86, f) * shade;
        b = lerp(46, 36, f) * shade;
      }

      // Crisp golden topographic contour lines every 22m altitude
      const contourStep = 22;
      if (
        Math.floor(h / contourStep) !== Math.floor(hx / contourStep) ||
        Math.floor(h / contourStep) !== Math.floor(hz / contourStep)
      ) {
        r = lerp(r, 232, 0.34);
        g = lerp(g, 196, 0.34);
        b = lerp(b, 112, 0.34);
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
  cachedPhotorealByKey.set(key, url);
  return url;
}
