import * as THREE from 'three';

/**
 * Pure procedural Canvas2D texture generators for crisp inked magic seals,
 * dark scorched blast craters, and sharp stylized shockwave rings.
 * Falls back cleanly to a tiny 1x1 DataTexture in non-DOM test environments.
 */

function makeFallbackTexture(): THREE.DataTexture {
  const data = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.needsUpdate = true;
  return tex;
}

/** Crisp 1024x1024 geometric anime magic circle calligraphy texture (zero blurry sin haze). */
export function createCrispMagicSealTexture(size = 1024): THREE.Texture {
  if (typeof document === 'undefined') return makeFallbackTexture();
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return makeFallbackTexture();

  const c = size * 0.5;
  const R = size * 0.46;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(c, c);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawPolygon = (sides: number, rad: number, rot: number) => {
    ctx.beginPath();
    for (let i = 0; i <= sides; i++) {
      const a = rot + (i / sides) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  // Concentric inked outer rings
  ctx.shadowBlur = size * 0.014;
  ctx.shadowColor = '#a855f7';
  ctx.strokeStyle = '#d8b4fe';
  ctx.lineWidth = size * 0.009;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = size * 0.0045;
  ctx.strokeStyle = '#67e8f9';
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp radial degree ticks between outer bands
  ctx.shadowBlur = 0;
  ctx.lineWidth = size * 0.003;
  ctx.strokeStyle = '#e9d5ff';
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const inner = i % 6 === 0 ? R * 0.85 : R * 0.89;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * R * 0.96, Math.sin(a) * R * 0.96);
    ctx.stroke();
  }

  // Crisp calligraphic rune glyphs along outer-mid ring
  ctx.shadowBlur = size * 0.008;
  ctx.shadowColor = '#8b5cf6';
  ctx.strokeStyle = '#f3e8ff';
  ctx.lineWidth = size * 0.0045;
  const runeRingR = R * 0.785;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(0, -runeRingR);
    const h = R * 0.055;
    const w = R * 0.032;
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.6);
    ctx.lineTo(0, h * 0.6);
    if (i % 3 === 0) {
      ctx.moveTo(-w, -h * 0.25);
      ctx.lineTo(w, h * 0.2);
      ctx.moveTo(-w * 0.6, h * 0.45);
      ctx.lineTo(w, -h * 0.35);
    } else if (i % 3 === 1) {
      ctx.moveTo(-w, -h * 0.5);
      ctx.lineTo(w, 0);
      ctx.lineTo(-w * 0.7, h * 0.5);
    } else {
      ctx.moveTo(-w, h * 0.35);
      ctx.lineTo(0, -h * 0.5);
      ctx.lineTo(w, h * 0.35);
      ctx.moveTo(-w * 0.8, 0);
      ctx.lineTo(w * 0.8, 0);
    }
    ctx.stroke();
    ctx.restore();
  }

  // Inner seal boundary & hexagram + 8-point geometric star
  ctx.shadowBlur = size * 0.012;
  ctx.shadowColor = '#38bdf8';
  ctx.strokeStyle = '#a5f3fc';
  ctx.lineWidth = size * 0.0065;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.7, 0, Math.PI * 2);
  ctx.stroke();

  ctx.shadowColor = '#a855f7';
  ctx.strokeStyle = '#f5d0fe';
  ctx.lineWidth = size * 0.0055;
  drawPolygon(3, R * 0.69, -Math.PI * 0.5);
  drawPolygon(3, R * 0.69, Math.PI * 0.5);

  ctx.strokeStyle = '#67e8f9';
  ctx.lineWidth = size * 0.004;
  drawPolygon(4, R * 0.48, 0);
  drawPolygon(4, R * 0.48, Math.PI * 0.25);

  // Core sword cross-sigil & razor inner ring
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = size * 0.005;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.24, 0, Math.PI * 2);
  ctx.moveTo(0, -R * 0.46);
  ctx.lineTo(0, R * 0.46);
  ctx.moveTo(-R * 0.34, 0);
  ctx.lineTo(R * 0.34, 0);
  ctx.stroke();

  ctx.restore();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Dark obsidian charred blast crater + jagged fissures (grounds the explosion onto terrain). */
export function createDarkScorchCraterTexture(size = 1024): THREE.Texture {
  if (typeof document === 'undefined') return makeFallbackTexture();
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return makeFallbackTexture();

  const c = size * 0.5;
  const R = size * 0.48;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(c, c, R * 0.04, c, c, R);
  grad.addColorStop(0, 'rgba(5, 2, 12, 0.94)');
  grad.addColorStop(0.32, 'rgba(10, 4, 24, 0.85)');
  grad.addColorStop(0.62, 'rgba(18, 8, 38, 0.52)');
  grad.addColorStop(0.84, 'rgba(12, 5, 26, 0.18)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Radial charred rock cracks etched cleanly outward
  ctx.save();
  ctx.translate(c, c);
  ctx.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const baseAng = (i / 22) * Math.PI * 2 + Math.sin(i * 3.1) * 0.14;
    const len = R * (0.48 + ((i * 37) % 10) * 0.046);
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(168, 85, 247, 0.55)' : 'rgba(3, 1, 8, 0.92)';
    ctx.lineWidth = (i % 3 === 0 ? 0.005 : 0.011) * size;
    ctx.beginPath();
    ctx.moveTo(Math.cos(baseAng) * R * 0.04, Math.sin(baseAng) * R * 0.04);
    for (let s = 1; s <= 5; s++) {
      const f = s / 5;
      const jitter = Math.sin(i * 7.3 + s * 4.1) * 0.08 * (1 - f * 0.4);
      const r = len * f;
      ctx.lineTo(Math.cos(baseAng + jitter) * r, Math.sin(baseAng + jitter) * r);
    }
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Sharp stylized ring gradient texture for crisp anime blast rings without foggy blur. */
export function createStylizedRingTexture(size = 512): THREE.Texture {
  if (typeof document === 'undefined') return makeFallbackTexture();
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return makeFallbackTexture();

  const c = size * 0.5;
  const R = size * 0.48;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(c, c, R * 0.58, c, c, R);
  grad.addColorStop(0, 'rgba(124, 58, 237, 0)');
  grad.addColorStop(0.55, 'rgba(168, 85, 247, 0.35)');
  grad.addColorStop(0.84, 'rgba(216, 180, 254, 0.92)');
  grad.addColorStop(0.93, 'rgba(103, 232, 249, 1)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
