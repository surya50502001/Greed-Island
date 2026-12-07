import * as THREE from 'three';
import { createRng } from '../gameplay/runner/rng';

export interface TrackTextureSet {
  deck: THREE.CanvasTexture;
  chevron: THREE.CanvasTexture;
  hazard: THREE.CanvasTexture;
  boost: THREE.CanvasTexture;
  switchArrow: THREE.CanvasTexture;
  ground: THREE.CanvasTexture;
  dispose(): void;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export function createTrackTextures(): TrackTextureSet {
  const rng = createRng(90210);

  // 1. Deck texture (512 x 1024): warm concrete #cfc8b8, dashed lane dividers, safety yellow edge bands
  const deckCanvas = document.createElement('canvas');
  deckCanvas.width = 512;
  deckCanvas.height = 1024;
  const dctx = deckCanvas.getContext('2d')!;
  dctx.fillStyle = '#cfc8b8';
  dctx.fillRect(0, 0, 512, 1024);

  // Subtle concrete aggregate noise (seeded)
  for (let i = 0; i < 6500; i++) {
    const x = rng.range(0, 512);
    const y = rng.range(0, 1024);
    const sz = rng.range(1, 3);
    dctx.fillStyle = rng.chance(0.5) ? 'rgba(255,250,240,0.16)' : 'rgba(90,85,76,0.14)';
    dctx.fillRect(x, y, sz, sz);
  }

  // Expansion joint lines
  dctx.fillStyle = 'rgba(85, 80, 72, 0.25)';
  for (let y = 0; y < 1024; y += 256) {
    dctx.fillRect(0, y, 512, 4);
  }

  // Edge safety yellow bands (0.25m on 8.36m inner deck ~ 16px each side)
  dctx.fillStyle = '#ffc21a';
  dctx.fillRect(4, 0, 18, 1024);
  dctx.fillRect(512 - 22, 0, 18, 1024);

  // Inner dark trim hairline inside yellow
  dctx.fillStyle = '#23262b';
  dctx.fillRect(24, 0, 4, 1024);
  dctx.fillRect(512 - 28, 0, 4, 1024);

  // Dashed lane dividers between lanes (-1|0 and 0|+1): at x ~ 1/3 and 2/3
  // Deck inner width = 8.36m, lane spacing = 2.6m -> dividers at +-1.3m => 0.5 +- 1.3/8.36 = 0.344, 0.656
  dctx.fillStyle = '#f4f1ea';
  const div1 = Math.round(512 * 0.344);
  const div2 = Math.round(512 * 0.656);
  for (let y = 24; y < 1024; y += 128) {
    dctx.fillRect(div1 - 5, y, 10, 72);
    dctx.fillRect(div2 - 5, y, 10, 72);
  }

  const deck = finalizeTexture(deckCanvas, 1, 1);

  // 2. Chevron texture (white on signal orange #ff5a1f)
  const chevCanvas = document.createElement('canvas');
  chevCanvas.width = 256;
  chevCanvas.height = 256;
  const cctx = chevCanvas.getContext('2d')!;
  cctx.fillStyle = '#ff5a1f';
  cctx.fillRect(0, 0, 256, 256);
  cctx.fillStyle = '#f4f1ea';
  for (let x = -128; x < 384; x += 64) {
    cctx.beginPath();
    cctx.moveTo(x, 0);
    cctx.lineTo(x + 28, 0);
    cctx.lineTo(x + 92, 128);
    cctx.lineTo(x + 28, 256);
    cctx.lineTo(x, 256);
    cctx.lineTo(x + 64, 128);
    cctx.closePath();
    cctx.fill();
  }
  const chevron = finalizeTexture(chevCanvas, 1, 1);

  // 3. Hazard stripes (black #15171a / #ffc21a)
  const hazCanvas = document.createElement('canvas');
  hazCanvas.width = 256;
  hazCanvas.height = 256;
  const hctx = hazCanvas.getContext('2d')!;
  hctx.fillStyle = '#15171a';
  hctx.fillRect(0, 0, 256, 256);
  hctx.fillStyle = '#ffc21a';
  for (let i = -256; i < 512; i += 64) {
    hctx.beginPath();
    hctx.moveTo(i, 0);
    hctx.lineTo(i + 32, 0);
    hctx.lineTo(i + 288, 256);
    hctx.lineTo(i + 256, 256);
    hctx.closePath();
    hctx.fill();
  }
  // Caution red border lines
  hctx.fillStyle = '#e23b2e';
  hctx.fillRect(0, 0, 14, 256);
  hctx.fillRect(242, 0, 14, 256);
  const hazard = finalizeTexture(hazCanvas, 1, 3);

  // 4. Boost arrows (lime #9be22d on graphite #23262b)
  const boostCanvas = document.createElement('canvas');
  boostCanvas.width = 256;
  boostCanvas.height = 512;
  const bctx = boostCanvas.getContext('2d')!;
  bctx.fillStyle = '#23262b';
  bctx.fillRect(0, 0, 256, 512);
  bctx.fillStyle = '#9be22d';
  for (let y = 40; y < 512; y += 160) {
    bctx.beginPath();
    bctx.moveTo(32, y + 90);
    bctx.lineTo(128, y);
    bctx.lineTo(224, y + 90);
    bctx.lineTo(224, y + 130);
    bctx.lineTo(128, y + 40);
    bctx.lineTo(32, y + 130);
    bctx.closePath();
    bctx.fill();
  }
  bctx.fillRect(8, 0, 10, 512);
  bctx.fillRect(238, 0, 10, 512);
  const boost = finalizeTexture(boostCanvas, 1, 1);

  // 5. Switch arrow decal (branch seam indicator)
  const swCanvas = document.createElement('canvas');
  swCanvas.width = 256;
  swCanvas.height = 256;
  const sctx = swCanvas.getContext('2d')!;
  sctx.clearRect(0, 0, 256, 256);
  sctx.fillStyle = '#ffc21a';
  sctx.strokeStyle = '#14171c';
  sctx.lineWidth = 8;
  for (let y = 32; y < 224; y += 84) {
    sctx.beginPath();
    sctx.moveTo(48, y + 48);
    sctx.lineTo(128, y);
    sctx.lineTo(208, y + 48);
    sctx.lineTo(182, y + 72);
    sctx.lineTo(128, y + 36);
    sctx.lineTo(74, y + 72);
    sctx.closePath();
    sctx.fill();
    sctx.stroke();
  }
  const switchArrow = finalizeTexture(swCanvas, 1, 1);
  switchArrow.wrapS = THREE.ClampToEdgeWrapping;
  switchArrow.wrapT = THREE.ClampToEdgeWrapping;

  // 6. Ground texture (sand #e2c9a0 with subtle darker service-road grid #c9ad83)
  const grCanvas = document.createElement('canvas');
  grCanvas.width = 512;
  grCanvas.height = 512;
  const gctx = grCanvas.getContext('2d')!;
  gctx.fillStyle = '#e2c9a0';
  gctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 4000; i++) {
    const x = rng.range(0, 512);
    const y = rng.range(0, 512);
    const sz = rng.range(1, 3);
    gctx.fillStyle = rng.chance(0.5) ? 'rgba(201,173,131,0.35)' : 'rgba(244,232,208,0.28)';
    gctx.fillRect(x, y, sz, sz);
  }
  gctx.strokeStyle = '#c9ad83';
  gctx.lineWidth = 3;
  gctx.strokeRect(1.5, 1.5, 509, 509);
  gctx.lineWidth = 1;
  gctx.beginPath();
  gctx.moveTo(256, 0);
  gctx.lineTo(256, 512);
  gctx.moveTo(0, 256);
  gctx.lineTo(512, 256);
  gctx.stroke();
  const ground = finalizeTexture(grCanvas, 100, 100);

  return {
    deck,
    chevron,
    hazard,
    boost,
    switchArrow,
    ground,
    dispose(): void {
      deck.dispose();
      chevron.dispose();
      hazard.dispose();
      boost.dispose();
      switchArrow.dispose();
      ground.dispose();
    },
  };
}

