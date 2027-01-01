import * as THREE from 'three';
import { fbm3, seededRandom } from './noise';

/*
 * High dynamic range surroundings, computed instead of loaded. Bright areas are many times brighter
 * than white, which is what gives metals their sharp highlights and glass its reflections.
 */

function toTexture(data: Float32Array, width: number, height: number): THREE.DataTexture {
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(65000, data[i]));
  const tex = new THREE.DataTexture(half, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.LinearSRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Direction of a pixel of an equirectangular image. */
function direction(x: number, y: number, width: number, height: number, out: THREE.Vector3): THREE.Vector3 {
  const phi = ((x + 0.5) / width - 0.5) * Math.PI * 2;
  const theta = ((y + 0.5) / height - 0.5) * Math.PI;
  return out.set(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi));
}

interface Softbox {
  dir: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
  /** Angular size in radians. */
  size: number;
}

const environments = new Map<number, THREE.DataTexture>();

/** Studio lighting for a given accent colour: warm sun, cool rim and a strip of the owner's colour. */
export function getStudioEnvironment(accent: number): THREE.DataTexture {
  const cached = environments.get(accent);
  if (cached) return cached;

  const width = 256;
  const height = 128;
  const data = new Float32Array(width * height * 4);
  const boxes: Softbox[] = [
    { dir: new THREE.Vector3(0.65, 0.6, 0.5), color: new THREE.Color(1, 0.91, 0.78), intensity: 9, size: 0.34 },
    { dir: new THREE.Vector3(-0.8, 0.25, -0.6), color: new THREE.Color(0.5, 0.72, 1), intensity: 4.5, size: 0.55 },
    { dir: new THREE.Vector3(-0.5, 0.75, 0.55), color: new THREE.Color(0.85, 0.92, 1), intensity: 1.5, size: 0.7 },
    { dir: new THREE.Vector3(0.35, -0.6, -0.7), color: new THREE.Color(accent), intensity: 2.6, size: 0.6 },
  ];
  for (const b of boxes) b.dir.normalize();

  const dir = new THREE.Vector3();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      direction(x, y, width, height, dir);
      const up = dir.y * 0.5 + 0.5;
      let r = 0.018 + up * 0.03;
      let g = 0.024 + up * 0.045;
      let b = 0.045 + up * 0.09;
      for (const box of boxes) {
        const angle = Math.acos(Math.min(1, Math.max(-1, dir.dot(box.dir))));
        const glow = 1 - THREE.MathUtils.smoothstep(angle, box.size * 0.55, box.size);
        const power = glow * box.intensity;
        r += box.color.r * power;
        g += box.color.g * power;
        b += box.color.b * power;
      }
      const i = (y * width + x) * 4;
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 1;
    }
  }
  const tex = toTexture(data, width, height);
  environments.set(accent, tex);
  return tex;
}

let starfield: THREE.DataTexture | null = null;

/** Stars and faint nebulae seen behind the close-up views. */
export function getStarfield(): THREE.DataTexture {
  if (starfield) return starfield;
  const width = 2048;
  const height = 1024;
  const data = new Float32Array(width * height * 4);

  // The nebulae are smooth, so a small grid is enough
  const gw = 256;
  const gh = 128;
  const grid = new Float32Array(gw * gh * 3);
  const dir = new THREE.Vector3();
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      direction(x, y, gw, gh, dir);
      const warp = fbm3(dir.x * 2 + 9, dir.y * 2, dir.z * 2, 3, 5);
      const cloud = fbm3(dir.x * 2.4 + warp * 1.8, dir.y * 2.4, dir.z * 2.4 + warp, 5, 21);
      const band = Math.exp(-((dir.y * 0.9 + dir.x * 0.35) ** 2) * 9);
      const density = Math.max(0, cloud - 0.46) * 2.2 * (0.35 + band);
      const tint = fbm3(dir.x * 1.6, dir.y * 1.6 + 4, dir.z * 1.6, 3, 77);
      const i = (y * gw + x) * 3;
      grid[i] = 0.0022 + density * (0.05 + tint * 0.09);
      grid[i + 1] = 0.0032 + density * 0.05;
      grid[i + 2] = 0.0068 + density * (0.15 - tint * 0.05);
    }
  }
  for (let y = 0; y < height; y++) {
    const fy = Math.min(gh - 1.001, Math.max(0, (y / height) * gh - 0.5));
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = (x / width) * gw;
      const x0 = Math.floor(fx) % gw;
      const x1 = (x0 + 1) % gw;
      const tx = fx - Math.floor(fx);
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = grid[(y0 * gw + x0) * 3 + c] * (1 - tx) + grid[(y0 * gw + x1) * 3 + c] * tx;
        const b = grid[((y0 + 1) * gw + x0) * 3 + c] * (1 - tx) + grid[((y0 + 1) * gw + x1) * 3 + c] * tx;
        data[i + c] = a * (1 - ty) + b * ty;
      }
      data[i + 3] = 1;
    }
  }

  const rng = seededRandom(4242);
  for (let s = 0; s < 5200; s++) {
    // Even spread over the sphere, not over the image
    const theta = Math.asin(rng() * 2 - 1);
    const sx = rng() * width;
    const sy = (theta / Math.PI + 0.5) * height;
    if (sy < 3 || sy >= height - 3) continue;
    const power = 0.05 + rng() ** 14 * 1.6;
    const warm = rng();
    // Near the poles the image is squeezed, so the star is drawn wider to look round
    const squeeze = Math.max(0.12, Math.cos(theta));
    const reach = Math.min(12, Math.ceil(2 / squeeze));
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const px = Math.floor(sx) + dx;
        const py = Math.floor(sy) + dy;
        const d2 = ((px + 0.5 - sx) * squeeze) ** 2 + (py + 0.5 - sy) ** 2;
        const k = power * Math.exp(-d2 * 1.9);
        const i = (py * width + ((px + width) % width)) * 4;
        data[i] += k * (0.75 + warm * 0.4);
        data[i + 1] += k * 0.9;
        data[i + 2] += k * (1.2 - warm * 0.45);
      }
    }
  }
  starfield = toTexture(data, width, height);
  return starfield;
}
