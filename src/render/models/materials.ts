import * as THREE from 'three';
import { seededRandom, tileFbm } from '../noise';

/*
 * Physically based materials painted by code: plating with seams and rivets, solar cells, lit
 * windows and rock. The textures are shared by every model.
 */

interface PaintedTextures {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function canvas(size: number, height = size): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = height;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function texture(c: HTMLCanvasElement, color: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Turns a grey height picture into a normal map that repeats without seams. */
function normalFromHeight(source: HTMLCanvasElement, strength: number): HTMLCanvasElement {
  const { width: w, height: h } = source;
  const src = source.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [out, ctx] = canvas(w, h);
  const img = ctx.createImageData(w, h);
  const at = (x: number, y: number) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * w + x) * 4;
      img.data[i] = (dx / len) * 127.5 + 127.5;
      img.data[i + 1] = (dy / len) * 127.5 + 127.5;
      img.data[i + 2] = (1 / len) * 127.5 + 127.5;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

let plating: PaintedTextures | null = null;

/** Irregular plates with seams, rivets, vents and wear. */
function getPlating(): PaintedTextures {
  if (plating) return plating;
  const S = 1024;
  const rng = seededRandom(90210);
  const [albedo, a] = canvas(S);
  const [height, h] = canvas(S);
  const [rough, r] = canvas(S);
  a.fillStyle = '#d9dde3';
  a.fillRect(0, 0, S, S);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, S, S);
  r.fillStyle = '#8c8c8c';
  r.fillRect(0, 0, S, S);
  const grey = (v: number) => `rgb(${v | 0},${v | 0},${v | 0})`;

  const plate = (x: number, y: number, w: number, d: number) => {
    const tone = 196 + rng() * 46;
    const cool = rng() * 8;
    a.fillStyle = `rgb(${(tone - cool) | 0},${tone | 0},${(tone + cool) | 0})`;
    a.fillRect(x, y, w, d);
    h.fillStyle = grey(116 + rng() * 26);
    h.fillRect(x, y, w, d);
    r.fillStyle = grey(96 + rng() * 80);
    r.fillRect(x, y, w, d);

    const kind = rng();
    if (kind < 0.14 && w > 60 && d > 40) {
      // Vent
      const vx = x + w * 0.2;
      const vw = w * 0.6;
      for (let v = 0; v < 6; v++) {
        const vy = y + d * (0.25 + v * 0.09);
        h.fillStyle = grey(52);
        h.fillRect(vx, vy, vw, d * 0.045);
        a.fillStyle = 'rgba(30,36,46,0.75)';
        a.fillRect(vx, vy, vw, d * 0.045);
      }
    } else if (kind < 0.24 && w > 50 && d > 50) {
      // Hatch
      const m = Math.min(w, d);
      h.fillStyle = grey(168);
      h.fillRect(x + w / 2 - m * 0.26, y + d / 2 - m * 0.26, m * 0.52, m * 0.52);
      a.strokeStyle = 'rgba(40,48,60,0.7)';
      a.lineWidth = 2;
      a.strokeRect(x + w / 2 - m * 0.26, y + d / 2 - m * 0.26, m * 0.52, m * 0.52);
    } else if (kind < 0.32) {
      a.fillStyle = 'rgba(70,80,96,0.35)';
      a.fillRect(x, y, w, d);
    }
    // Rivets along the edges
    if (w > 40 && d > 40) {
      h.fillStyle = grey(196);
      for (let k = 10; k < w - 6; k += 18) {
        h.fillRect(x + k, y + 6, 3, 3);
        h.fillRect(x + k, y + d - 9, 3, 3);
      }
    }
    // Seams
    h.strokeStyle = grey(34);
    h.lineWidth = 3;
    h.strokeRect(x, y, w, d);
    a.strokeStyle = 'rgba(42,50,62,0.85)';
    a.lineWidth = 2;
    a.strokeRect(x, y, w, d);
  };

  const split = (x: number, y: number, w: number, d: number, depth: number) => {
    if (depth === 0 || (w < 90 && d < 90) || (depth < 3 && rng() < 0.18)) {
      plate(x, y, w, d);
      return;
    }
    const cut = 0.32 + rng() * 0.36;
    if (w > d) {
      split(x, y, w * cut, d, depth - 1);
      split(x + w * cut, y, w * (1 - cut), d, depth - 1);
    } else {
      split(x, y, w, d * cut, depth - 1);
      split(x, y + d * cut, w, d * (1 - cut), depth - 1);
    }
  };
  split(0, 0, S, S, 6);

  // Streaks and stains
  for (let i = 0; i < 260; i++) {
    const x = rng() * S;
    const y = rng() * S;
    a.fillStyle = `rgba(${rng() < 0.5 ? '36,40,50' : '255,255,255'},${(0.02 + rng() * 0.05).toFixed(3)})`;
    a.fillRect(x, y, 2 + rng() * 5, 20 + rng() * 120);
    r.fillStyle = `rgba(255,255,255,${(rng() * 0.12).toFixed(3)})`;
    r.fillRect(x, y, 4 + rng() * 26, 4 + rng() * 40);
  }
  plating = {
    map: texture(albedo, true),
    normalMap: texture(normalFromHeight(height, 2.6), false),
    roughnessMap: texture(rough, false),
  };
  return plating;
}

let solarCells: THREE.CanvasTexture | null = null;
export function getSolarCells(): THREE.CanvasTexture {
  if (solarCells) return solarCells;
  const S = 512;
  const [c, ctx] = canvas(S);
  const rng = seededRandom(515);
  ctx.fillStyle = '#c3ccd8';
  ctx.fillRect(0, 0, S, S);
  const n = 8;
  const cell = S / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = rng() * 16;
      const g = ctx.createLinearGradient(x * cell, y * cell, (x + 1) * cell, (y + 1) * cell);
      g.addColorStop(0, `rgb(${14 + k | 0},${34 + k | 0},${92 + k | 0})`);
      g.addColorStop(1, `rgb(${8 + k | 0},${20 + k | 0},${58 + k | 0})`);
      ctx.fillStyle = g;
      ctx.fillRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
      ctx.fillStyle = 'rgba(190,205,225,0.5)';
      for (let l = 1; l < 4; l++) ctx.fillRect(x * cell + 2, y * cell + (l * cell) / 4, cell - 4, 1);
    }
  }
  solarCells = texture(c, true);
  return solarCells;
}

let windows: THREE.CanvasTexture | null = null;
/** Rows of lit cabins, some of them empty. */
function getWindows(): THREE.CanvasTexture {
  if (windows) return windows;
  const S = 512;
  const [c, ctx] = canvas(S);
  const rng = seededRandom(777);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < 16; y++) {
    if (y % 4 === 3) continue;
    for (let x = 0; x < 32; x++) {
      if (rng() < 0.34) continue;
      const warm = rng();
      const v = 0.45 + rng() * 0.55;
      ctx.fillStyle = `rgb(${(255 * v) | 0},${((205 + warm * 40) * v) | 0},${((130 + warm * 115) * v) | 0})`;
      ctx.fillRect(x * 16 + 4, y * 32 + 11, 8, 10);
    }
  }
  windows = texture(c, true);
  return windows;
}

let rock: PaintedTextures | null = null;
export function getRockTextures(): PaintedTextures {
  if (rock) return rock;
  const S = 512;
  const [albedo, a] = canvas(S);
  const [height, h] = canvas(S);
  const [rough, r] = canvas(S);
  const ai = a.createImageData(S, S);
  const hi = h.createImageData(S, S);
  const ri = r.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const base = tileFbm(u, v, 5, 6, 3);
      const crack = 1 - Math.abs(tileFbm(u, v, 4, 4, 91) * 2 - 1);
      const fine = tileFbm(u, v, 48, 2, 9);
      const groove = Math.max(0, crack - 0.86) * 5;
      const tone = 34 + base * 128 + fine * 34 - groove * 46;
      const rust = tileFbm(u, v, 3, 3, 31);
      const i = (y * S + x) * 4;
      ai.data[i] = tone * (1 + rust * 0.24);
      ai.data[i + 1] = tone * (0.97 + rust * 0.04);
      ai.data[i + 2] = tone * (0.98 - rust * 0.12);
      hi.data[i] = hi.data[i + 1] = hi.data[i + 2] = Math.max(0, base * 170 + fine * 60 - groove * 70);
      ri.data[i] = ri.data[i + 1] = ri.data[i + 2] = 200 + fine * 55;
      ai.data[i + 3] = hi.data[i + 3] = ri.data[i + 3] = 255;
    }
  }
  a.putImageData(ai, 0, 0);
  h.putImageData(hi, 0, 0);
  r.putImageData(ri, 0, 0);
  rock = {
    map: texture(albedo, true),
    normalMap: texture(normalFromHeight(height, 5), false),
    roughnessMap: texture(rough, false),
  };
  return rock;
}

export type Finish =
  | 'hull'
  | 'dark'
  | 'paint'
  | 'glow'
  | 'windows'
  | 'solar'
  | 'gold'
  | 'heat'
  | 'engine'
  | 'glass'
  | 'garden'
  | 'mirror';

export type Style = 'cientifica' | 'industrial' | 'cautelosa';

const HULL_TINT: Record<Style, number> = { cientifica: 0xb4bfc9, industrial: 0x94796a, cautelosa: 0x353c4c };
/** How much of the owner's colour the hull itself takes: enough to know whose it is from afar. */
const LIVERY: Record<Style, number> = { cientifica: 0.42, industrial: 0.5, cautelosa: 0.36 };
const DARK_TINT: Record<Style, number> = { cientifica: 0x4c5a6e, industrial: 0x3d342e, cautelosa: 0x171b25 };

/** Set of finishes for one owner. `fine` adds varnish and real glass, meant for close-ups. */
export function createFinishes(accent: number, style: Style, fine: boolean): Record<Finish, THREE.Material> {
  const plates = getPlating();
  const color = new THREE.Color(accent);
  const plated = (tint: THREE.ColorRepresentation, metalness: number, roughness: number) => ({
    color: tint,
    map: plates.map,
    normalMap: plates.normalMap,
    roughnessMap: plates.roughnessMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    metalness,
    roughness,
  });
  const Painted = fine ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const varnish = fine ? { clearcoat: 0.7, clearcoatRoughness: 0.18 } : {};

  return {
    hull: new Painted({
      ...plated(new THREE.Color(HULL_TINT[style]).lerp(color, LIVERY[style]), style === 'cientifica' ? 0.25 : 0.65, style === 'cientifica' ? 0.62 : 0.85),
      ...(style === 'cientifica' ? varnish : {}),
    }),
    dark: new THREE.MeshStandardMaterial(plated(DARK_TINT[style], 0.75, 0.8)),
    paint: new Painted({ ...plated(color.clone().lerp(new THREE.Color(0xffffff), 0.08), 0.3, 0.6), ...varnish }),
    glow: new THREE.MeshStandardMaterial({ color: 0x050505, emissive: color, emissiveIntensity: 3.2, roughness: 0.4 }),
    windows: new THREE.MeshStandardMaterial({
      color: 0x10141c,
      emissive: 0xffffff,
      emissiveMap: getWindows(),
      emissiveIntensity: 2.4,
      metalness: 0.4,
      roughness: 0.25,
    }),
    solar: new Painted({
      color: 0xffffff,
      map: getSolarCells(),
      metalness: 0.55,
      roughness: 0.22,
      side: THREE.DoubleSide,
      ...(fine ? { clearcoat: 1, clearcoatRoughness: 0.05 } : {}),
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xd9a441,
      metalness: 1,
      roughness: 0.34,
      normalMap: getRockTextures().normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      side: THREE.DoubleSide,
    }),
    heat: new THREE.MeshStandardMaterial({
      color: 0x2a2320,
      emissive: new THREE.Color(0xff5a1f).lerp(color, 0.75),
      emissiveIntensity: style === 'industrial' ? 1.5 : 0.55,
      metalness: 0.5,
      roughness: 0.6,
      side: THREE.DoubleSide,
    }),
    engine: new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: color.clone().lerp(new THREE.Color(0xffffff), 0.62),
      emissiveIntensity: fine ? 11 : 5,
    }),
    glass: fine
      ? new THREE.MeshPhysicalMaterial({
          color: 0xf2fbff,
          metalness: 0,
          roughness: 0.02,
          transmission: 1,
          thickness: 0.05,
          ior: 1.03,
          clearcoat: 1,
          clearcoatRoughness: 0.02,
          transparent: true,
        })
      : new THREE.MeshStandardMaterial({ color: 0xbfe9ff, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.28 }),
    garden: new THREE.MeshStandardMaterial({
      color: 0x4f9a4c,
      roughness: 0.9,
    }),
    mirror: new THREE.MeshStandardMaterial({
      color: style === 'cientifica' ? 0xf6c45a : 0xaab4c2,
      metalness: 1,
      roughness: 0.12,
    }),
  };
}
