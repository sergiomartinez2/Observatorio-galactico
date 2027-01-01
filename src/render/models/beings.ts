import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3, seededRandom } from '../noise';
import { getRockTextures, type Style } from './materials';

/*
 * The inhabitants. Each one stands on y = 0, looks towards +Z and is about one unit tall. The
 * moving parts are separate groups; everything else is welded by material.
 */

export type Species = Style | 'medusa' | 'microbio';

export interface Being {
  group: THREE.Group;
  /**
   * Moves the body; `effort` 0..1 goes from resting to walking, flying or making a speech, and
   * `voice` 0..1 follows each syllable: some open their jaws and others light up.
   */
  animate(time: number, effort: number, voice?: number): void;
}

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Limb that gets thinner along a curve. */
function limb(points: THREE.Vector3[], from: number, to: number, sides = 8, segments = 18): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, segments, 1, sides);
  const p = g.getAttribute('position');
  const centre = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    curve.getPointAt(i / segments, centre);
    const r = THREE.MathUtils.lerp(from, to, i / segments);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      v.fromBufferAttribute(p, k).sub(centre).multiplyScalar(r).add(centre);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

/** Ball stretched into shape. */
function lump(x: number, y: number, z: number, sx: number, sy: number, sz: number, detail = 24): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, detail, Math.round(detail * 0.75)).scale(sx, sy, sz).translate(x, y, z);
}

/** Body of revolution standing on Y from [height, radius] pairs, with optional folds like cloth. */
function gown(profile: Array<[number, number]>, folds = 0, depth = 0, segments = 48): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(profile.map(([y, r]) => new THREE.Vector2(Math.max(0.002, r), y)));
  const pts = curve.getPoints(profile.length * 7).map((p) => new THREE.Vector2(Math.max(0.002, p.x), p.y));
  const g = new THREE.LatheGeometry(pts, segments);
  if (folds > 0) {
    const top = profile[profile.length - 1][0];
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const low = 1 - THREE.MathUtils.clamp(p.getY(i) / top, 0, 1);
      const k = 1 + Math.sin(a * folds + p.getY(i) * 3) * depth * low;
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    g.computeVertexNormals();
  }
  return g;
}

function weld(material: THREE.Material, ...list: THREE.BufferGeometry[]): THREE.Mesh {
  const flat = list.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    return n;
  });
  const merged = mergeGeometries(flat);
  for (const g of flat) g.dispose();
  return new THREE.Mesh(merged, material);
}

/** The colour of their people is the one their bodies have: bright, dull or dark depending on what they are made of. */
function bodyColor(accent: number, light: number, grey = 0.12): THREE.Color {
  const color = new THREE.Color(accent);
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  // Neither a white nor a black people would have a shape left
  return color.setHSL(hsl.h, hsl.s * (1 - grey), THREE.MathUtils.clamp(hsl.l, 0.3, 0.72) * light);
}

const glowing = (color: THREE.ColorRepresentation, power: number) =>
  new THREE.MeshStandardMaterial({ color: 0x050505, emissive: color, emissiveIntensity: power, roughness: 0.5 });

/** Curved membrane between the body and three long fingers. */
function createWing(span: number): THREE.BufferGeometry {
  const rows = 14;
  const cols = 10;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const s = i / rows;
    // Leading edge that arches forward and trailing edge with scallops
    const lead = v3(s * span, Math.sin(s * Math.PI * 0.7) * span * 0.16, 0.16 * span * Math.sin(s * Math.PI * 0.8) - s * s * span * 0.32);
    const chord = span * (0.86 * (1 - s) ** 0.8 + 0.02) * (1 + 0.12 * Math.cos(s * Math.PI * 6));
    for (let j = 0; j <= cols; j++) {
      const t = j / cols;
      pos.push(lead.x, lead.y - Math.sin(t * Math.PI) * span * 0.035, lead.z - t * chord);
      uv.push(s, t);
      if (i < rows && j < cols) {
        const a = i * (cols + 1) + j;
        index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

let veins: THREE.CanvasTexture | null = null;
function getWingVeins(): THREE.CanvasTexture {
  if (veins) return veins;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#16323e';
  ctx.fillRect(0, 0, 256, 256);
  const rng = seededRandom(88);
  ctx.strokeStyle = 'rgba(190,250,255,0.9)';
  const branch = (x: number, y: number, a: number, w: number) => {
    if (w < 0.5) return;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let i = 0; i < 6; i++) {
      a += (rng() - 0.5) * 0.35;
      x += Math.cos(a) * 11;
      y += Math.sin(a) * 11;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    branch(x, y, a + 0.35, w * 0.66);
    branch(x, y, a - 0.4, w * 0.62);
  };
  for (let i = 0; i < 6; i++) branch(0, 246 - i * 14, -0.05 - i * 0.2, 3.4);
  veins = new THREE.CanvasTexture(c);
  veins.colorSpace = THREE.SRGBColorSpace;
  return veins;
}

/** Aethelian: a slender glider of light with a crest, trailing ribbons and glowing veins. */
function createAethelian(accent: number): Being {
  const group = new THREE.Group();
  const skin = new THREE.MeshPhysicalMaterial({
    color: bodyColor(accent, 0.95),
    roughness: 0.34,
    metalness: 0.05,
    clearcoat: 0.6,
    clearcoatRoughness: 0.3,
    iridescence: 0.25,
    iridescenceIOR: 1.4,
  });
  const light = glowing(accent, 2.6);
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a1018, roughness: 0.08, metalness: 0.3 });
  const body = weld(
    skin,
    gown([[0.02, 0.006], [0.16, 0.024], [0.34, 0.044], [0.5, 0.066], [0.62, 0.082], [0.7, 0.066], [0.77, 0.03], [0.84, 0.024]], 0, 0, 28),
    limb([v3(0, 0.74, 0), v3(0, 0.83, 0.012), v3(0, 0.92, 0.03)], 0.032, 0.022),
    lump(0, 0.95, 0.045, 0.04, 0.056, 0.062),
    limb([v3(0, 0.93, 0.08), v3(0, 0.925, 0.115), v3(0, 0.915, 0.14)], 0.026, 0.008),
    limb([v3(0, 0.99, 0.03), v3(0, 1.09, -0.05), v3(0, 1.13, -0.21)], 0.022, 0.002),
    limb([v3(0.02, 0.98, 0.02), v3(0.06, 1.06, -0.05), v3(0.09, 1.07, -0.18)], 0.015, 0.002),
    limb([v3(-0.02, 0.98, 0.02), v3(-0.06, 1.06, -0.05), v3(-0.09, 1.07, -0.18)], 0.015, 0.002),
    limb([v3(0.03, 0.95, 0), v3(0.09, 0.98, -0.05), v3(0.13, 0.96, -0.14)], 0.012, 0.002),
    limb([v3(-0.03, 0.95, 0), v3(-0.09, 0.98, -0.05), v3(-0.13, 0.96, -0.14)], 0.012, 0.002)
  );
  const marks: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) marks.push(lump(0, 0.32 + i * 0.055, 0.043 + Math.sin(i * 0.5) * 0.036, 0.007, 0.012, 0.007, 8));
  const eyes = weld(dark, lump(0.031, 0.957, 0.07, 0.013, 0.019, 0.022, 14), lump(-0.031, 0.957, 0.07, 0.013, 0.019, 0.022, 14));
  group.add(body, eyes, weld(light, ...marks));

  const membrane = new THREE.MeshPhysicalMaterial({
    color: bodyColor(accent, 1.25, 0.3),
    emissive: accent,
    emissiveMap: getWingVeins(),
    emissiveIntensity: 1.5,
    roughness: 0.3,
    transparent: true,
    opacity: 0.6,
    side: THREE.DoubleSide,
    iridescence: 0.35,
    iridescenceIOR: 1.5,
  });
  const wings = [1, -1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.05, 0.69, -0.02);
    const span = 0.82;
    const wing = new THREE.Mesh(createWing(span), membrane);
    const bone = weld(
      skin,
      limb([v3(0, 0, 0.01), v3(0.3 * span, 0.13 * span, 0.11 * span), v3(0.65 * span, 0.158 * span, 0.02 * span), v3(span, 0.129 * span, -0.224 * span)], 0.022, 0.004)
    );
    const inner = new THREE.Group();
    inner.add(wing, bone);
    inner.scale.x = side;
    // Half open, so the membrane shows and not just its edge
    inner.rotation.x = -0.75;
    pivot.add(inner);
    group.add(pivot);
    return pivot;
  });
  const ribbons = [-1, 0, 1].map((k) => {
    const ribbon = weld(k === 0 ? skin : light, limb([v3(k * 0.012, 0.1, 0), v3(k * 0.05, -0.04, -0.06), v3(k * 0.09, -0.2, -0.05), v3(k * 0.05, -0.38, -0.12)], k === 0 ? 0.012 : 0.005, 0.0015));
    group.add(ribbon);
    return ribbon;
  });
  return {
    group,
    animate(t, effort, voice = 0) {
      light.emissiveIntensity = 2.6 + voice * 6;
      membrane.emissiveIntensity = 1.5 + voice * 1.5;
      body.scale.y = eyes.scale.y = 1 + voice * 0.014;
      const flap = Math.sin(t * (2 + effort * 2.4)) * (0.14 + effort * 0.32) + 0.12;
      wings[0].rotation.z = flap;
      wings[1].rotation.z = -flap;
      wings[0].rotation.y = -0.2;
      wings[1].rotation.y = 0.2;
      ribbons.forEach((r, i) => {
        r.rotation.x = Math.sin(t * 1.7 + i) * 0.16;
        r.rotation.z = Math.cos(t * 1.3 + i * 2) * 0.08;
      });
      body.rotation.x = Math.sin(t * 1.1) * 0.02;
    },
  };
}

/** Kryllian: six jointed legs, overlapping iron plates and a furnace for a heart. */
function createKryllian(accent: number): Being {
  const group = new THREE.Group();
  const rock = getRockTextures();
  const shell = new THREE.MeshPhysicalMaterial({
    color: bodyColor(accent, 0.9),
    metalness: 0.62,
    roughness: 0.75,
    roughnessMap: rock.roughnessMap,
    normalMap: rock.normalMap,
    normalScale: new THREE.Vector2(0.5, 0.5),
    clearcoat: 0.35,
    clearcoatRoughness: 0.35,
  });
  const joint = new THREE.MeshStandardMaterial({ color: 0x2a221e, metalness: 0.6, roughness: 0.5 });
  const heat = glowing(new THREE.Color(accent).lerp(new THREE.Color(0xffffff), 0.25), 4);

  // Plates of the back, each one tucked under the next
  const plates: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const z = 0.2 - i * 0.13;
    const size = 0.25 * Math.sin(0.75 + i * 0.42);
    plates.push(
      new THREE.SphereGeometry(1, 30, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)
        .scale(size, size * 0.86, 0.15)
        .rotateX(-0.22)
        .translate(0, 0.4, z)
    );
    plates.push(new THREE.ConeGeometry(0.022, 0.09, 8).rotateX(-0.6).translate(0, 0.4 + size * 0.86, z - 0.03));
  }
  const body = weld(shell, ...plates, lump(0, 0.44, 0.4, 0.13, 0.1, 0.13), lump(0, 0.53, 0.36, 0.09, 0.04, 0.11, 16));
  const under = weld(
    joint,
    lump(0, 0.38, -0.05, 0.2, 0.1, 0.36),
    limb([v3(0, 0.42, 0.22), v3(0, 0.45, 0.32), v3(0, 0.44, 0.4)], 0.09, 0.08)
  );
  const jaws = [1, -1].map((side) => {
    const jaw = weld(shell, limb([v3(0, 0, 0), v3(side * 0.06, -0.02, 0.07), v3(side * 0.02, -0.03, 0.15)], 0.026, 0.003));
    jaw.position.set(side * 0.06, 0.38, 0.5);
    group.add(jaw);
    return jaw;
  });
  const coals = [
    lump(0.06, 0.47, 0.5, 0.017, 0.012, 0.014, 10),
    lump(-0.06, 0.47, 0.5, 0.017, 0.012, 0.014, 10),
    lump(0.035, 0.5, 0.51, 0.01, 0.008, 0.01, 8),
    lump(-0.035, 0.5, 0.51, 0.01, 0.008, 0.01, 8),
  ];
  for (let i = 0; i < 4; i++) {
    const z = 0.13 - i * 0.13;
    const size = 0.25 * Math.sin(0.96 + i * 0.42);
    coals.push(new THREE.TorusGeometry(1, 0.03, 5, 26, Math.PI).scale(size * 0.93, size * 0.78, 0.12).translate(0, 0.4, z));
  }
  group.add(body, under, weld(heat, ...coals));

  const legs = Array.from({ length: 6 }, (_, i) => {
    const side = i % 2 === 0 ? 1 : -1;
    const row = Math.floor(i / 2) - 1;
    const leg = new THREE.Group();
    leg.position.set(side * 0.15, 0.38, row * -0.17);
    const lean = row * -0.11;
    leg.add(
      weld(
        shell,
        limb([v3(0, 0, 0), v3(side * 0.12, 0.1, lean * 0.4), v3(side * 0.24, 0.12, lean)], 0.045, 0.034),
        limb([v3(side * 0.24, 0.12, lean), v3(side * 0.31, -0.08, lean * 1.4), v3(side * 0.34, -0.38, lean * 1.7)], 0.036, 0.008)
      ),
      weld(joint, lump(side * 0.24, 0.12, lean, 0.042, 0.042, 0.042, 12), lump(0, 0, 0, 0.055, 0.055, 0.055, 12))
    );
    group.add(leg);
    return { leg, side, phase: ((i % 2) + (Math.floor(i / 2) % 2)) % 2 };
  });
  return {
    group,
    animate(t, effort, voice = 0) {
      const step = t * (2 + effort * 5);
      for (const { leg, side, phase } of legs) {
        const a = step + phase * Math.PI;
        leg.rotation.y = Math.sin(a) * 0.24 * effort * side;
        leg.rotation.z = Math.max(0, Math.cos(a)) * 0.2 * effort * side;
      }
      const chew = 0.15 + Math.sin(t * 4.2) * 0.14 * (1 - voice) + voice * 0.5;
      jaws[0].rotation.y = -chew;
      jaws[1].rotation.y = chew;
      heat.emissiveIntensity = 3.4 + Math.sin(t * 2.2) * 1.1 + voice * 5;
      body.position.y = under.position.y = Math.abs(Math.sin(step)) * 0.012 * effort;
    },
  };
}

/** Vesperian: tall, veiled in cloth that changes colour, with a mirror instead of a face. */
function createVesperian(accent: number): Being {
  const group = new THREE.Group();
  const cloth = new THREE.MeshPhysicalMaterial({
    color: bodyColor(accent, 0.72),
    roughness: 0.42,
    metalness: 0.25,
    sheen: 1,
    sheenColor: new THREE.Color(accent),
    sheenRoughness: 0.35,
    iridescence: 0.3,
    iridescenceIOR: 1.7,
    side: THREE.DoubleSide,
  });
  const face = new THREE.MeshPhysicalMaterial({ color: 0xc9d2e4, metalness: 1, roughness: 0.05 });
  const skin = new THREE.MeshStandardMaterial({ color: bodyColor(accent, 0.9, 0.45), roughness: 0.5 });
  const light = glowing(accent, 3);
  const mantle = weld(
    cloth,
    gown([[0.02, 0.27], [0.08, 0.235], [0.3, 0.15], [0.52, 0.115], [0.68, 0.135], [0.76, 0.1], [0.81, 0.045]], 11, 0.13, 88),
    new THREE.SphereGeometry(1, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.62).scale(0.085, 0.13, 0.1).rotateX(-0.32).translate(0, 0.91, -0.022)
  );
  group.add(
    mantle,
    weld(skin, limb([v3(0, 0.74, 0), v3(0, 0.82, 0.01), v3(0, 0.88, 0.01)], 0.05, 0.035)),
    weld(face, lump(0, 0.92, 0.02, 0.058, 0.095, 0.068, 28)),
    weld(light, lump(0, 0.945, 0.086, 0.003, 0.026, 0.004, 8), lump(0, 0.6, 0.128, 0.014, 0.022, 0.007, 12))
  );
  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.0045, 8, 64), light);
  halo.position.set(0, 0.96, -0.05);
  group.add(halo);
  const arms = [1, -1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.11, 0.7, 0.01);
    arm.add(
      weld(cloth, limb([v3(0, 0, 0), v3(side * 0.055, -0.12, 0.04), v3(side * 0.04, -0.22, 0.13)], 0.04, 0.055, 14)),
      weld(skin, limb([v3(side * 0.04, -0.21, 0.12), v3(side * 0.02, -0.225, 0.19), v3(side * 0.01, -0.21, 0.25)], 0.018, 0.005))
    );
    group.add(arm);
    return arm;
  });
  return {
    group,
    animate(t, effort, voice = 0) {
      // It has no mouth: its face lights up
      light.emissiveIntensity = 3 + voice * 9;
      halo.scale.setScalar(1 + voice * 0.12);
      halo.rotation.z = t * 0.3;
      halo.rotation.x = Math.sin(t * 0.7) * 0.12;
      arms[0].rotation.x = -0.25 - effort * (0.45 + Math.sin(t * 1.9) * 0.4);
      arms[1].rotation.x = -0.15 - effort * (0.2 + Math.sin(t * 1.4 + 2) * 0.28);
      arms[0].rotation.z = Math.sin(t * 1.2) * 0.12 * effort;
      mantle.rotation.y = Math.sin(t * 0.8) * 0.05;
      cloth.iridescenceIOR = 1.6 + Math.sin(t * 0.5) * 0.3;
    },
  };
}

/** Floating creature with a clear bell and long arms. */
function createJellyfish(accent: number): Being {
  const group = new THREE.Group();
  const bellMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xbdeeff,
    emissive: accent,
    emissiveIntensity: 0.12,
    roughness: 0.12,
    clearcoat: 1,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    iridescence: 0.6,
  });
  const light = glowing(accent, 3);
  const bell = new THREE.Mesh(gown([[0.5, 0.29], [0.53, 0.325], [0.62, 0.33], [0.76, 0.28], [0.88, 0.16], [0.93, 0.002]], 12, 0.05, 72), bellMaterial);
  const organs: THREE.BufferGeometry[] = [lump(0, 0.76, 0, 0.09, 0.05, 0.09, 16)];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    organs.push(new THREE.TorusGeometry(0.055, 0.012, 6, 20).rotateX(1.2).rotateY(-a).translate(Math.cos(a) * 0.12, 0.74, Math.sin(a) * 0.12));
  }
  group.add(bell, weld(light, ...organs));
  const veils = weld(
    bellMaterial,
    ...[0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const x = Math.cos(a);
      const z = Math.sin(a);
      return limb([v3(x * 0.05, 0.72, z * 0.05), v3(x * 0.12, 0.45, z * 0.08), v3(x * 0.05, 0.2, z * 0.12), v3(x * 0.1, 0, z * 0.05)], 0.045, 0.006, 6, 22);
    })
  );
  const threads = weld(
    light,
    ...Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      const x = Math.cos(a);
      const z = Math.sin(a);
      const w = Math.sin(i * 2.7) * 0.06;
      return limb([v3(x * 0.3, 0.52, z * 0.3), v3(x * 0.32 + w, 0.3, z * 0.32), v3(x * 0.26, 0.05, z * 0.26 + w), v3(x * 0.3 + w, -0.2, z * 0.3)], 0.005, 0.0015, 4, 16);
    })
  );
  group.add(veils, threads);
  return {
    group,
    animate(t, effort) {
      const beat = Math.sin(t * (1.6 + effort));
      bell.scale.set(1 + beat * 0.07, 1 - beat * 0.06, 1 + beat * 0.07);
      veils.scale.y = threads.scale.y = 1 + beat * 0.1;
      veils.rotation.y = Math.sin(t * 0.6) * 0.2;
      threads.rotation.y = Math.sin(t * 0.5 + 1) * 0.14;
    },
  };
}

/** Microbe seen as through a microscope: clear skin, a nucleus and little hairs. */
function createMicrobe(accent: number): Being {
  const group = new THREE.Group();
  const skin = new THREE.MeshPhysicalMaterial({
    color: 0xe8f3d8,
    roughness: 0.1,
    clearcoat: 1,
    transparent: true,
    opacity: 0.38,
    side: THREE.DoubleSide,
  });
  const light = glowing(accent, 1.8);
  const shape = new THREE.SphereGeometry(1, 48, 32);
  const p = shape.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = 0.85 + fbm3(p.getX(i) * 1.4 + 5, p.getY(i) * 1.4, p.getZ(i) * 1.4, 2) * 0.35;
    p.setXYZ(i, p.getX(i) * k * 0.2, p.getY(i) * k * 0.2 + 0.5, p.getZ(i) * k * 0.36);
  }
  const hairs: THREE.BufferGeometry[] = [];
  const rng = seededRandom(12);
  for (let i = 0; i < 46; i++) {
    const a = rng() * Math.PI * 2;
    const b = Math.acos(rng() * 2 - 1);
    const n = v3(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a));
    const at = v3(n.x * 0.2, 0.5 + n.y * 0.2, n.z * 0.36);
    hairs.push(limb([at, at.clone().addScaledVector(n, 0.06), at.clone().addScaledVector(n, 0.11).add(v3(0, 0, -0.04))], 0.006, 0.0015, 4, 5));
  }
  const tail = weld(skin, limb([v3(0, 0.5, -0.34), v3(0.06, 0.5, -0.5), v3(-0.06, 0.52, -0.68), v3(0.03, 0.5, -0.86)], 0.018, 0.003, 6));
  const mat = new THREE.MeshStandardMaterial({ color: 0xcfe0b4, roughness: 0.5 });
  shape.computeVertexNormals();
  const cell = new THREE.Mesh(shape, skin);
  group.add(cell, weld(light, lump(0, 0.52, 0.05, 0.075, 0.07, 0.09, 18)), weld(mat, ...hairs, lump(0.06, 0.44, -0.12, 0.03, 0.025, 0.045, 10), lump(-0.07, 0.55, -0.1, 0.025, 0.025, 0.035, 10)), tail);
  return {
    group,
    animate(t) {
      tail.rotation.y = Math.sin(t * 5) * 0.12;
      cell.scale.set(1 + Math.sin(t * 1.4) * 0.03, 1, 1 + Math.cos(t * 1.4) * 0.03);
    },
  };
}

export function createBeing(species: Species, accent: number): Being {
  switch (species) {
    case 'cientifica':
      return createAethelian(accent);
    case 'industrial':
      return createKryllian(accent);
    case 'cautelosa':
      return createVesperian(accent);
    case 'medusa':
      return createJellyfish(accent);
    default:
      return createMicrobe(accent);
  }
}

/** Copies a still being many times, with one drawing per material. */
export function createCrowd(being: Being, places: THREE.Matrix4[]): THREE.Group {
  const crowd = new THREE.Group();
  being.group.updateMatrixWorld(true);
  const m = new THREE.Matrix4();
  being.group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const copies = new THREE.InstancedMesh(o.geometry, o.material as THREE.Material, places.length);
    places.forEach((place, i) => copies.setMatrixAt(i, m.multiplyMatrices(place, o.matrixWorld)));
    copies.instanceMatrix.needsUpdate = true;
    copies.computeBoundingSphere();
    crowd.add(copies);
  });
  return crowd;
}
