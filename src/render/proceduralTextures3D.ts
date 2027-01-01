import * as THREE from 'three';
import { fbm3, seededRandom } from './noise';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createStarGlowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(0.12, 'rgba(255, 255, 255, 0.58)');
  g.addColorStop(0.28, 'rgba(215, 232, 255, 0.22)');
  g.addColorStop(0.56, 'rgba(135, 175, 255, 0.05)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Wisps of gas that fade towards the edge. The opacity is written straight into the texture, with a
 * touch of noise, because a canvas rounds such faint values and leaves a visible weave.
 */
function createGasTexture(density: number, contrast: number, seed: number): THREE.DataTexture {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  const rng = seededRandom(seed);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S - 0.5;
      const v = (y + 0.5) / S - 0.5;
      const warp = fbm3(u * 5 + 3, v * 5, seed, 3, seed);
      const gas = fbm3(u * 7 + warp * 2.6, v * 7 + warp * 1.8, seed + 5, 5, seed);
      const fall = Math.max(0, 1 - Math.hypot(u, v) * 2.04 - (warp - 0.5) * 0.35);
      const shape = fall * fall * (3 - 2 * fall);
      const alpha = density * shape * Math.max(0, 1 + (gas - 0.5) * contrast) * Math.min(1, (0.5 - Math.max(Math.abs(u), Math.abs(v))) * 12);
      const i = (y * S + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.max(0, Math.min(255, alpha * 255 + rng() - 0.5));
    }
  }
  const tex = new THREE.DataTexture(data, S, S);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

export function createNebulaCloudTexture(): THREE.DataTexture {
  return createGasTexture(0.78, 3.4, 40491);
}

export function createAccretionDiskTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  const cx = 256;
  const cy = 256;
  const g = ctx.createRadialGradient(cx, cy, 78, cx, cy, 252);
  g.addColorStop(0.0, 'rgba(0, 0, 0, 0.0)');
  g.addColorStop(0.06, 'rgba(255, 250, 232, 0.98)');
  g.addColorStop(0.18, 'rgba(255, 204, 112, 0.88)');
  g.addColorStop(0.42, 'rgba(234, 110, 42, 0.52)');
  g.addColorStop(0.72, 'rgba(130, 46, 36, 0.18)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle spiral plasma streaks
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 180; i++) {
    const r = 92 + (i % 60) * 2.4;
    const a0 = i * 0.61;
    const span = 0.55 + (i % 5) * 0.22;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 240, 200, 0.18)' : 'rgba(255, 145, 70, 0.11)';
    ctx.lineWidth = 1.2 + (i % 3);
    ctx.beginPath();
    ctx.arc(0, 0, r, a0, a0 + span);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createStarDiffractionTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const core = ctx.createRadialGradient(128, 128, 0, 128, 128, 120);
  core.addColorStop(0.0, 'rgba(255,255,255,0.82)');
  core.addColorStop(0.09, 'rgba(255,255,255,0.52)');
  core.addColorStop(0.24, 'rgba(205,228,255,0.18)');
  core.addColorStop(0.55, 'rgba(125,170,255,0.035)');
  core.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 256, 256);

  const hGrad = ctx.createLinearGradient(0, 128, 256, 128);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.45, 'rgba(215,235,255,0.2)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,0.56)');
  hGrad.addColorStop(0.55, 'rgba(215,235,255,0.2)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 127, 256, 2);

  const vGrad = ctx.createLinearGradient(128, 0, 128, 256);
  vGrad.addColorStop(0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.45, 'rgba(215,235,255,0.18)');
  vGrad.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  vGrad.addColorStop(0.55, 'rgba(215,235,255,0.18)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(127, 0, 2, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSpiralDustTexture(): THREE.DataTexture {
  return createGasTexture(0.6, 2.4, 99103);
}
