import type { Civilization, Planet } from '../../types/simulation';
import { fbm3, noise3, seededRandom } from '../noise';

/*
 * Paints the skin of a planet: colour, relief, shine, night lights and clouds. It works on plain
 * numbers so it can run in the background, away from the page.
 */

export interface PlanetSpec {
  kind: Planet['kind'];
  home: boolean;
  habitable: boolean;
  doctrine: Civilization['doctrine'] | null;
  unified: boolean;
  accent: number;
  seed: number;
  /** Craters of attacks; the recent ones still glow. */
  scars?: Array<{ seed: number; size: number; fresh: boolean }>;
  /** Width of the picture; the height is half of it. */
  width: number;
}

export interface PlanetMaps {
  width: number;
  height: number;
  color: Uint8Array;
  normal: Uint8Array;
  rough: Uint8Array;
  lights: Uint8Array | null;
  clouds: Uint8Array | null;
}

type Rgb = [number, number, number];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 1 along the middle of the noise, 0 elsewhere: draws veins, cracks and rivers. */
const vein = (n: number, width: number) => 1 - smooth(0, width, Math.abs(n - 0.5));

function blend(out: Rgb, to: Rgb, t: number): void {
  out[0] += (to[0] - out[0]) * t;
  out[1] += (to[1] - out[1]) * t;
  out[2] += (to[2] - out[2]) * t;
}

interface LivingPalette {
  sea: number;
  deep: Rgb;
  shallow: Rgb;
  shore: Rgb;
  low: Rgb;
  wild: Rgb;
  high: Rgb;
  /** Latitude (0 equator, 1 pole) where the ice starts. */
  ice: number;
  cloud: Rgb;
  cover: number;
}

function livingPalette(spec: PlanetSpec): LivingPalette {
  if (spec.home && spec.doctrine === 'industrial') {
    return {
      sea: 0.44,
      deep: [16, 22, 30],
      shallow: [52, 58, 58],
      shore: [70, 54, 46],
      low: [112, 64, 40],
      wild: [58, 46, 42],
      high: [134, 116, 104],
      ice: 1.3,
      cloud: [186, 160, 142],
      cover: 0.54,
    };
  }
  if (spec.home && spec.doctrine === 'cautelosa') {
    return {
      sea: 0.47,
      deep: [14, 26, 54],
      shallow: [58, 84, 122],
      shore: [112, 116, 128],
      low: [82, 94, 98],
      wild: [92, 84, 118],
      high: [156, 160, 176],
      ice: 0.62,
      cloud: [226, 230, 244],
      cover: 0.5,
    };
  }
  if (spec.home) {
    return {
      sea: 0.53,
      deep: [8, 34, 78],
      shallow: [30, 126, 146],
      shore: [206, 190, 140],
      low: [70, 122, 66],
      wild: [30, 78, 52],
      high: [128, 114, 98],
      ice: 0.86,
      cloud: [255, 255, 255],
      cover: 0.52,
    };
  }
  return {
    sea: spec.kind === 'oceánico' ? 0.575 : 0.5,
    deep: [6, 42, 74],
    shallow: [24, 142, 142],
    shore: [178, 170, 146],
    low: [64, 116, 98],
    wild: [84, 70, 116],
    high: [120, 118, 126],
    ice: 0.88,
    cloud: [246, 252, 255],
    cover: 0.5,
  };
}

const GAS_PALETTES: Rgb[][] = [
  [[116, 92, 70], [214, 184, 144], [238, 222, 194], [170, 112, 74]],
  [[44, 78, 128], [106, 158, 196], [196, 226, 236], [66, 104, 164]],
  [[124, 82, 96], [206, 156, 142], [240, 214, 190], [156, 96, 108]],
  [[84, 98, 76], [172, 180, 132], [230, 226, 186], [122, 128, 84]],
];

export function paintPlanet(spec: PlanetSpec): PlanetMaps {
  const { width, kind } = spec;
  const height = width / 2;
  const count = width * height;
  const color = new Uint8Array(count * 4);
  const normal = new Uint8Array(count * 4);
  const rough = new Uint8Array(count * 4);
  const relief = new Float32Array(count);
  const living = spec.home || spec.habitable || kind === 'oceánico';
  const gas = kind === 'gigante_gaseoso' && !living;
  const scars = (gas ? [] : spec.scars ?? []).map((s) => {
    const r = seededRandom(s.seed);
    const y = r() * 1.2 - 0.6;
    const a = r() * Math.PI * 2;
    const ring = Math.sqrt(1 - y * y);
    return { ...s, at: [Math.cos(a) * ring, y, Math.sin(a) * ring] as Rgb, near: Math.cos(Math.min(3, s.size * 3.2)) };
  });
  const lights =
    (living && (spec.home || spec.habitable)) || scars.some((s) => s.fresh) ? new Uint8Array(count * 4) : null;
  const clouds = living ? new Uint8Array(count * 4) : null;

  const rng = seededRandom(spec.seed);
  const ox = rng() * 60;
  const oy = rng() * 60;
  const oz = rng() * 60;
  const pal = livingPalette(spec);
  const gasPal = GAS_PALETTES[Math.floor(rng() * GAS_PALETTES.length)];
  const bands = 9 + rng() * 9;
  const rust = rng();
  const accent: Rgb = [(spec.accent >> 16) & 255, (spec.accent >> 8) & 255, spec.accent & 255];

  const pointOnSphere = (): Rgb => {
    const y = rng() * 1.5 - 0.75;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  };
  const craterCount = living || gas ? 0 : kind === 'rocoso' ? 90 : kind === 'desértico' ? 22 : 14;
  const craters = Array.from({ length: craterCount }, () => {
    const size = 0.025 + rng() ** 3 * 0.24;
    return { at: pointOnSphere(), size, near: Math.cos(size * 1.6), fresh: rng() };
  });
  const storm = pointOnSphere();
  const cityScale = width / 9;
  // On a small picture the cracks need to be wider, or they would break into dots
  const crack = Math.max(1, 1000 / width);
  const c: Rgb = [0, 0, 0];

  for (let y = 0; y < height; y++) {
    const theta = (1 - (y + 0.5) / height) * Math.PI;
    const py = Math.cos(theta);
    const ring = Math.sin(theta);
    const lat = Math.abs(py);
    for (let x = 0; x < width; x++) {
      const phi = ((x + 0.5) / width) * Math.PI * 2;
      const px = -Math.cos(phi) * ring;
      const pz = Math.sin(phi) * ring;
      const i = y * width + x;
      const o = i * 4;
      const sx = px + ox;
      const sy = py + oy;
      const sz = pz + oz;
      let h = 0;
      let shine = 0.9;

      if (gas) {
        // A great storm drags the bands around it
        const dx = px - storm[0];
        const dy = (py - storm[1]) * 2.1;
        const dz = pz - storm[2];
        const pull = Math.exp(-(dx * dx + dy * dy + dz * dz) * 16);
        const wave = fbm3(sx * 2.2, sy * 2.2, sz * 2.2, 3) - 0.5;
        const shear = fbm3(sx * 3 + wave * 2, sy * 19 + wave * 3, sz * 3, 5, 7) - 0.5;
        const band = py + wave * 0.08 + shear * 0.09 + pull * 0.24 * Math.sin(Math.atan2(dy, dx) * 2 + pull * 9);
        const tone = 0.5 + 0.5 * Math.sin(band * bands * 2 + noise3(band * 9, 3, 7) * 5);
        const pick = tone * 2.999;
        const k = Math.floor(pick);
        c[0] = gasPal[k][0];
        c[1] = gasPal[k][1];
        c[2] = gasPal[k][2];
        blend(c, gasPal[k + 1], pick - k);
        blend(c, [186, 84, 58], smooth(0.35, 0.95, pull) * 0.75);
        const dim = 0.82 + shear * 0.9;
        c[0] *= dim;
        c[1] *= dim;
        c[2] *= dim;
        blend(c, gasPal[0], smooth(0.75, 1, lat) * 0.6);
        h = shear * 0.05;
      } else if (living) {
        const warp = fbm3(sx * 1.5, sy * 1.5, sz * 1.5, 3, 5);
        const land = fbm3(sx * 1.75 + warp * 1.1, sy * 1.75 + warp, sz * 1.75, 6) + (warp - 0.5) * 0.18;
        const ice = smooth(pal.ice, pal.ice + 0.05, lat + (warp - 0.5) * 0.22);
        if (land < pal.sea) {
          const depth = clamp01((pal.sea - land) / 0.13);
          c[0] = pal.shallow[0];
          c[1] = pal.shallow[1];
          c[2] = pal.shallow[2];
          blend(c, pal.deep, Math.pow(depth, 0.55));
          shine = 0.24 + ice * 0.4;
          h = pal.sea;
        } else {
          const e = (land - pal.sea) / 0.2;
          const wet = noise3(sx * 4 + 9, sy * 4, sz * 4);
          c[0] = pal.shore[0];
          c[1] = pal.shore[1];
          c[2] = pal.shore[2];
          blend(c, pal.low, smooth(0.02, 0.12, e));
          blend(c, pal.wild, smooth(0.38, 0.66, wet) * smooth(0.06, 0.2, e));
          blend(c, pal.high, smooth(0.5, 0.85, e));
          if (pal.ice < 1.2) blend(c, [236, 242, 248], smooth(0.86, 1.05, e));
          const grain = 0.82 + noise3(sx * 34, sy * 34, sz * 34) * 0.36;
          c[0] *= grain;
          c[1] *= grain;
          c[2] *= grain;
          h = land + (e > 0.35 ? (noise3(sx * 16, sy * 16, sz * 16) - 0.5) * 0.05 : 0);

          if (lights && ice < 0.4) {
            let glow = 0;
            let tint: Rgb = [255, 186, 104];
            if (spec.home) {
              const region = smooth(0.5, 0.72, noise3(sx * 7 + 3, sy * 7, sz * 7));
              const speck = smooth(0.56, 0.82, noise3(px * cityScale + 40, py * cityScale + 40, pz * cityScale + 40, 3));
              const coast = 1 - smooth(0.05, 0.4, e);
              glow = region * speck * (0.45 + coast * 0.7);
              if (spec.unified) {
                // One people: a single network joins every city
                tint = accent;
                glow += vein(fbm3(sx * 5, sy * 5, sz * 5, 2, 13), 0.014) * 0.55 * smooth(0.02, 0.1, e);
              }
              if (spec.doctrine === 'industrial') {
                const lava = vein(fbm3(sx * 3.4 + 8, sy * 3.4, sz * 3.4, 4, 29), 0.012) * smooth(0.2, 0.5, e);
                if (lava > glow) {
                  glow = lava;
                  tint = [255, 84, 20];
                }
              }
            } else {
              // Forests that shine in the dark
              glow = smooth(0.62, 0.86, wet) * smooth(0.5, 0.8, noise3(sx * 40, sy * 40, sz * 40)) * 0.5;
              tint = [70, 235, 205];
            }
            lights[o] = tint[0] * clamp01(glow);
            lights[o + 1] = tint[1] * clamp01(glow);
            lights[o + 2] = tint[2] * clamp01(glow);
          }
        }
        if (ice > 0) {
          blend(c, [232, 241, 248], ice);
          h += ice * 0.02;
        }
        if (clouds) {
          const cw = fbm3(sx * 1.8 + 21, sy * 2.6, sz * 1.8, 3, 41);
          const cl = fbm3(sx * 2.4 + cw * 2.4, sy * 4.2 + cw * 1.2, sz * 2.4 + 30, 5, 43);
          clouds[o] = pal.cloud[0];
          clouds[o + 1] = pal.cloud[1];
          clouds[o + 2] = pal.cloud[2];
          clouds[o + 3] = smooth(pal.cover, pal.cover + 0.2, cl) * 240;
        }
      } else if (kind === 'helado') {
        const warp = fbm3(sx * 2, sy * 2, sz * 2, 4);
        const broad = vein(fbm3(sx * 1.9 + warp, sy * 1.9, sz * 1.9, 4, 11), 0.02 * crack);
        const thin = vein(fbm3(sx * 5 + warp, sy * 5, sz * 5 + 7, 4, 17), 0.014 * crack);
        c[0] = 176 + warp * 70;
        c[1] = 202 + warp * 46;
        c[2] = 222 + warp * 30;
        blend(c, [84, 142, 184], smooth(0.48, 0.7, noise3(sx * 2.6, sy * 2.6 + 9, sz * 2.6)) * 0.55);
        blend(c, [146, 96, 72], broad * 0.75);
        blend(c, [96, 132, 160], thin * 0.55);
        h = warp * 0.1 - broad * 0.05 - thin * 0.03;
        shine = 0.32 + warp * 0.3;
      } else if (kind === 'desértico') {
        const base = fbm3(sx * 1.9, sy * 1.9, sz * 1.9, 6);
        const canyon = vein(fbm3(sx * 2.3 + 14, sy * 2.3, sz * 2.3, 5, 23), 0.018 * crack) * smooth(0.48, 0.6, base);
        const dunes = Math.sin((sx + sz * 0.6 + base * 1.4) * 95) * smooth(0.52, 0.42, base);
        c[0] = 152 + base * 104;
        c[1] = 96 + base * 92;
        c[2] = 56 + base * 72;
        blend(c, [112, 58, 36], smooth(0.52, 0.72, noise3(sx * 3, sy * 3, sz * 3 + 5)) * 0.65);
        blend(c, [66, 38, 30], canyon * 0.85);
        blend(c, [240, 236, 230], smooth(0.93, 0.98, lat + (base - 0.5) * 0.14));
        h = base * 0.34 - canyon * 0.1 + dunes * 0.004;
      } else {
        const base = fbm3(sx * 2.2, sy * 2.2, sz * 2.2, 6);
        const maria = smooth(0.52, 0.62, fbm3(sx * 1.2 + 6, sy * 1.2, sz * 1.2, 4, 19));
        const tone = 74 + base * 118 - maria * 42;
        c[0] = tone * (1 + rust * 0.2);
        c[1] = tone;
        c[2] = tone * (1.05 - rust * 0.24);
        h = base * 0.26;
      }

      for (const k of craters) {
        const dot = px * k.at[0] + py * k.at[1] + pz * k.at[2];
        if (dot < k.near) continue;
        const d = Math.acos(Math.min(1, dot)) / k.size;
        const depth = k.size * 0.42;
        if (d < 1) h += (d * d - 1) * depth + (d < 0.18 ? depth * 0.4 : 0);
        else h += (1 - smooth(1, 1.6, d)) * depth * 0.32;
        const light = smooth(0.8, 1.05, d) * (1 - smooth(1.05, 1.6, d)) * 34 * k.fresh - (1 - smooth(0.7, 1.05, d)) * 14;
        c[0] += light;
        c[1] += light;
        c[2] += light;
      }

      for (const k of scars) {
        const dot = px * k.at[0] + py * k.at[1] + pz * k.at[2];
        if (dot < k.near) continue;
        const rag = fbm3(sx * 11, sy * 11, sz * 11, 3, 61);
        const d = Math.acos(Math.min(1, dot)) / k.size;
        const frayed = d + (rag - 0.5) * 1.5;
        const burnt = 1 - smooth(0.9, 2.3, frayed);
        blend(c, [30, 25, 23], burnt * (k.fresh ? 0.92 : 0.66));
        blend(c, [96, 84, 74], (1 - smooth(0, 0.35, Math.abs(d - 1.02))) * 0.5);
        shine += (0.95 - shine) * burnt;
        // It digs through land and sea alike
        h += d < 1 ? (d * d - 1) * k.size * 0.3 : (1 - smooth(1, 1.5, d)) * k.size * 0.09;
        if (lights) {
          const dark = 1 - burnt;
          const molten = k.fresh ? Math.max((1 - smooth(0.15, 0.85, frayed)) * 0.9, vein(rag, 0.05) * burnt * 0.8) : 0;
          lights[o] = lights[o] * dark + 255 * molten;
          lights[o + 1] = lights[o + 1] * dark + 88 * molten;
          lights[o + 2] = lights[o + 2] * dark + 22 * molten;
        }
        if (clouds && k.fresh) {
          const ash = (1 - smooth(1, 2.7, frayed)) * smooth(0.36, 0.62, fbm3(sx * 6 + 4, sy * 6, sz * 6, 4, 71)) * smooth(0.3, 1.1, d);
          if (ash > 0.02) {
            const mixed: Rgb = [clouds[o], clouds[o + 1], clouds[o + 2]];
            blend(mixed, [62, 54, 50], ash);
            clouds[o] = mixed[0];
            clouds[o + 1] = mixed[1];
            clouds[o + 2] = mixed[2];
            clouds[o + 3] = Math.max(clouds[o + 3] * (1 - ash), ash * 225);
          }
        }
      }

      relief[i] = h;
      color[o] = Math.min(255, Math.max(0, c[0]));
      color[o + 1] = Math.min(255, Math.max(0, c[1]));
      color[o + 2] = Math.min(255, Math.max(0, c[2]));
      color[o + 3] = 255;
      rough[o] = rough[o + 1] = rough[o + 2] = shine * 255;
      rough[o + 3] = 255;
      if (lights) lights[o + 3] = 255;
    }
  }

  // Slopes of the relief, measured on the ground and not on the stretched picture
  const strength = gas ? 1.2 : 2.4;
  for (let y = 0; y < height; y++) {
    const ring = Math.max(0.08, Math.sin(((y + 0.5) / height) * Math.PI));
    const up = Math.min(height - 1, y + 1) * width;
    const down = Math.max(0, y - 1) * width;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const right = y * width + ((x + 1) % width);
      const left = y * width + ((x + width - 1) % width);
      const scale = (width / (Math.PI * 4)) * strength * 0.16;
      const dx = ((relief[left] - relief[right]) * scale) / ring;
      const dy = (relief[down + x] - relief[up + x]) * scale;
      const len = Math.sqrt(dx * dx + dy * dy + 1);
      const o = i * 4;
      normal[o] = (dx / len) * 127.5 + 127.5;
      normal[o + 1] = (dy / len) * 127.5 + 127.5;
      normal[o + 2] = (1 / len) * 127.5 + 127.5;
      normal[o + 3] = 255;
    }
  }
  return { width, height, color, normal, rough, lights, clouds };
}
