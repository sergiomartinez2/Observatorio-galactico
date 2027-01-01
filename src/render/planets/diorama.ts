import * as THREE from 'three';
import type { Civilization, Planet } from '../../types/simulation';
import { createBeing, type Being, type Species } from '../models/beings';
import { ball, box, Kit, pipe, ring, tube } from '../models/kit';
import { createFinishes, getRockTextures, type Finish } from '../models/materials';
import { fbm3, noise3, seededRandom } from '../noise';
import { createRock, getRockMaterial } from '../vesselMeshBuilder3D';

/** A round slice of a world with its ground, its buildings or plants and those who live there. */

const RADIUS = 3.2;
const FLOOR = -0.95;

type Rgb = [number, number, number];

interface Landscape {
  species: Species | null;
  accent: number;
  ground: { low: Rgb; mid: Rgb; high: Rgb };
  /** Height of the relief and level of the liquid, if there is any. */
  relief: number;
  liquid: { level: number; color: number; glow?: number } | null;
}

function describe(planet: Planet, owner: Civilization | null): Landscape {
  if (planet.homeworld && owner) {
    const accent = owner.colorHex;
    if (owner.doctrine === 'cientifica') {
      return {
        species: 'cientifica',
        accent,
        ground: { low: [0.62, 0.6, 0.46], mid: [0.16, 0.38, 0.3], high: [0.5, 0.56, 0.56] },
        relief: 0.95,
        liquid: { level: -0.05, color: 0x1b8fae },
      };
    }
    if (owner.doctrine === 'industrial') {
      return {
        species: 'industrial',
        accent,
        ground: { low: [0.1, 0.075, 0.065], mid: [0.26, 0.17, 0.13], high: [0.36, 0.29, 0.26] },
        relief: 1.1,
        liquid: { level: -0.1, color: 0x1a0602, glow: 0xff4a10 },
      };
    }
    return {
      species: 'cautelosa',
      accent,
      ground: { low: [0.3, 0.34, 0.42], mid: [0.42, 0.45, 0.54], high: [0.86, 0.9, 0.96] },
      relief: 0.8,
      liquid: null,
    };
  }
  if (planet.habitable || planet.kind === 'oceánico') {
    return {
      species: 'medusa',
      accent: 0x2dd4bf,
      ground: { low: [0.56, 0.52, 0.4], mid: [0.2, 0.34, 0.3], high: [0.34, 0.28, 0.44] },
      relief: 0.9,
      liquid: { level: 0.12, color: 0x138a94 },
    };
  }
  switch (planet.kind) {
    case 'helado':
      return {
        species: 'microbio',
        accent: 0x67d5ff,
        ground: { low: [0.4, 0.62, 0.76], mid: [0.72, 0.85, 0.93], high: [0.95, 0.98, 1] },
        relief: 0.8,
        liquid: null,
      };
    case 'gigante_gaseoso':
      return {
        species: 'microbio',
        accent: 0xffc46b,
        ground: { low: [0.5, 0.36, 0.25], mid: [0.8, 0.66, 0.48], high: [0.97, 0.91, 0.8] },
        relief: 0.75,
        liquid: null,
      };
    case 'desértico':
      return {
        species: 'microbio',
        accent: 0xfbbf24,
        ground: { low: [0.42, 0.24, 0.14], mid: [0.72, 0.46, 0.27], high: [0.86, 0.68, 0.47] },
        relief: 0.9,
        liquid: null,
      };
    default:
      return {
        species: 'microbio',
        accent: 0xa3e635,
        ground: { low: [0.2, 0.2, 0.22], mid: [0.38, 0.37, 0.37], high: [0.56, 0.55, 0.54] },
        relief: 0.9,
        liquid: null,
      };
  }
}

export interface Diorama {
  group: THREE.Group;
  update(dt: number, time: number): void;
}

export function createDiorama(planet: Planet, owner: Civilization | null, seed: number): Diorama {
  const land = describe(planet, owner);
  const group = new THREE.Group();
  const rng = seededRandom(seed);
  const shift = rng() * 40;
  const gas = planet.kind === 'gigante_gaseoso' && !planet.homeworld && !planet.habitable;
  const dunes = planet.kind === 'desértico' && !planet.homeworld && !planet.habitable;

  // The last attacks left craters here too
  const craters = (planet.scars ?? []).slice(-2).map((s) => {
    const r = seededRandom(s.seed);
    const a = r() * Math.PI * 2;
    const far = 0.9 + r() * 0.9;
    return { x: Math.cos(a) * far, z: Math.sin(a) * far, size: 0.42 + s.size * 1.6 };
  });
  const burnt = (x: number, z: number): number => {
    let most = 0;
    for (const c of craters) most = Math.max(most, 1 - THREE.MathUtils.smoothstep(Math.hypot(x - c.x, z - c.z) / c.size, 0.8, 1.9));
    return most;
  };

  /** Height of the ground, flattened towards the rim. */
  const heightAt = (x: number, z: number): number => {
    const d = Math.hypot(x, z) / RADIUS;
    const broad = fbm3(x * 0.55 + shift, 3, z * 0.55, 4);
    const fine = noise3(x * 3.2 + shift, 8, z * 3.2);
    let h = (broad - 0.47) * 2.1 + (fine - 0.5) * 0.09;
    if (dunes) h = (broad - 0.45) * 1.1 + (1 - Math.abs(Math.sin(x * 2.1 + z * 0.9 + broad * 7))) * 0.24;
    if (gas) h = (broad - 0.45) * 1.7 + fbm3(x * 1.6 + shift, 1, z * 1.6, 3) * 0.4;
    h = h * land.relief * (1 - Math.max(0, d - 0.82) * 2.4);
    for (const c of craters) {
      const k = Math.hypot(x - c.x, z - c.z) / c.size;
      if (k < 1.7) h += k < 1 ? (k * k - 1) * 0.5 + 0.14 : 0.14 * (1 - THREE.MathUtils.smoothstep(k, 1, 1.7));
    }
    return h;
  };

  // ------------------------------------------------------------ Ground
  const rings = 72;
  const spokes = 144;
  const pos: number[] = [0, heightAt(0, 0), 0];
  const index: number[] = [];
  for (let r = 1; r <= rings; r++) {
    const rad = (r / rings) * RADIUS;
    for (let s = 0; s < spokes; s++) {
      const a = (s / spokes) * Math.PI * 2;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      pos.push(x, heightAt(x, z), z);
      const here = 1 + (r - 1) * spokes + s;
      const next = 1 + (r - 1) * spokes + ((s + 1) % spokes);
      if (r === 1) index.push(0, next, here);
      else index.push(here - spokes, next - spokes, here, next - spokes, next, here);
    }
  }
  const ground = new THREE.BufferGeometry();
  ground.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  ground.setIndex(index);
  ground.computeVertexNormals();
  const gp = ground.getAttribute('position');
  const gn = ground.getAttribute('normal');
  const colors = new Float32Array(gp.count * 3);
  const uvs = new Float32Array(gp.count * 2);
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const y = gp.getY(i);
    const z = gp.getZ(i);
    const steep = 1 - gn.getY(i);
    const base = land.liquid ? land.liquid.level : -0.3;
    const t = THREE.MathUtils.clamp((y - base) / (0.75 * land.relief) + (noise3(x * 4, 2, z * 4) - 0.5) * 0.25, 0, 1);
    const { low, mid, high } = land.ground;
    const ash = burnt(x, z) * 0.85;
    for (let k = 0; k < 3; k++) {
      let c = t < 0.35 ? THREE.MathUtils.lerp(low[k], mid[k], t / 0.35) : THREE.MathUtils.lerp(mid[k], high[k], (t - 0.35) / 0.65);
      if (!gas) c *= 1 - Math.min(0.55, steep * 0.9);
      c += (0.13 - c) * ash;
      // The palette is written as seen on screen; light needs linear values
      colors[i * 3 + k] = Math.pow(c, 2.2);
    }
    uvs[i * 2] = x * 0.42;
    uvs[i * 2 + 1] = z * 0.42;
  }
  ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  ground.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  const rock = getRockTextures();
  group.add(
    new THREE.Mesh(
      ground,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        normalMap: gas ? null : rock.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: planet.kind === 'helado' ? 0.42 : 0.92,
      })
    )
  );

  // Cut through the ground, with its layers
  const cutPos: number[] = [];
  const cutUv: number[] = [];
  const cutColor: number[] = [];
  const cutIndex: number[] = [];
  const steps = 10;
  for (let s = 0; s <= spokes; s++) {
    const a = (s / spokes) * Math.PI * 2;
    const x = Math.cos(a) * RADIUS;
    const z = Math.sin(a) * RADIUS;
    const top = heightAt(x, z);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      const y = THREE.MathUtils.lerp(top, FLOOR, t);
      const taper = 1 - t * t * 0.1;
      cutPos.push(x * taper, y, z * taper);
      cutUv.push(a * 1.4, y * 0.5);
      const band = 0.34 + 0.32 * noise3(3, (y + fbm3(x, 1, z, 2) * 0.2) * 11, 7);
      for (const c of land.ground.mid) cutColor.push(Math.pow(band * (0.55 + c), 2.2));
      if (s < spokes && k < steps) {
        const i = s * (steps + 1) + k;
        cutIndex.push(i, i + steps + 1, i + 1, i + 1, i + steps + 1, i + steps + 2);
      }
    }
  }
  const cut = new THREE.BufferGeometry();
  cut.setAttribute('position', new THREE.Float32BufferAttribute(cutPos, 3));
  cut.setAttribute('uv', new THREE.Float32BufferAttribute(cutUv, 2));
  cut.setAttribute('color', new THREE.Float32BufferAttribute(cutColor, 3));
  cut.setIndex(cutIndex);
  cut.computeVertexNormals();
  group.add(
    new THREE.Mesh(
      cut,
      new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: rock.normalMap, roughness: 0.95, side: THREE.DoubleSide })
    )
  );

  // Stand
  const finishes = createFinishes(land.accent, owner?.doctrine ?? 'cautelosa', true);
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];
  const stand = new Kit(1.6);
  stand.add('dark', tube(RADIUS * 0.93, RADIUS * 0.86, 0.2, 96), { at: [0, FLOOR - 0.08, 0], turn: up });
  stand.add('glow', ring(RADIUS * 0.935, 0.014, 8, 128), { at: [0, FLOOR + 0.0, 0], turn: up });
  group.add(stand.build(finishes));

  let liquid: THREE.Mesh | null = null;
  if (land.liquid) {
    const { level, color, glow } = land.liquid;
    liquid = new THREE.Mesh(
      new THREE.CylinderGeometry(RADIUS * 0.992, RADIUS * 0.985, 0.02, 128).translate(0, level, 0),
      glow
        ? new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveMap: rock.map, emissiveIntensity: 15, roughness: 0.6 })
        : new THREE.MeshPhysicalMaterial({
            color,
            roughness: 0.05,
            metalness: 0,
            transparent: true,
            opacity: 0.72,
            clearcoat: 1,
            clearcoatRoughness: 0.03,
            normalMap: rock.normalMap,
            normalScale: new THREE.Vector2(0.12, 0.12),
          })
    );
    group.add(liquid);
  }

  // ------------------------------------------------------------ Buildings, plants and stones
  const taken: Array<[number, number, number]> = craters.map((c) => [c.x, c.z, c.size]);
  /** Looks for a dry, free and fairly flat spot. */
  const place = (size: number, minR: number, maxR: number): [number, number, number] | null => {
    for (let tries = 0; tries < 40; tries++) {
      const a = rng() * Math.PI * 2;
      const r = minR + Math.sqrt(rng()) * (maxR - minR);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = heightAt(x, z);
      if (land.liquid && y < land.liquid.level + 0.05) continue;
      if (taken.some(([tx, tz, ts]) => Math.hypot(tx - x, tz - z) < ts + size)) continue;
      taken.push([x, z, size]);
      return [x, y, z];
    }
    return null;
  };

  const kit = new Kit(land.species === 'cientifica' ? 2.6 : 0.7);
  if (land.species === 'cientifica') buildCrystalCity(kit, place, rng);
  else if (land.species === 'industrial') buildFoundry(kit, place, rng);
  else if (land.species === 'cautelosa') buildHiddenCity(kit, place, rng);
  const built = kit.build(finishes as Record<Finish, THREE.Material>);
  group.add(built);

  if (land.species === 'medusa') group.add(createReef(place, rng, land.accent));
  if (planet.kind === 'helado' && !planet.homeworld) group.add(createIceSpikes(place, rng));
  if (land.species === 'microbio' && !gas) {
    for (let i = 0; i < 9; i++) {
      const at = place(0.22, 0.3, 2.8);
      if (!at) continue;
      const size = 0.1 + rng() * 0.2;
      const stone = new THREE.Mesh(createRock(`${seed}-${i}`, size, 8), getRockMaterial());
      stone.position.set(at[0], at[1] + size * 0.2, at[2]);
      stone.rotation.y = rng() * 6;
      group.add(stone);
    }
  }

  // ------------------------------------------------------------ Those who live there
  const walkers: Array<{ being: Being; radius: number; angle: number; speed: number; lift: number; stride: boolean }> = [];
  if (land.species) {
    const walks = land.species === 'industrial' || land.species === 'cautelosa';
    const count = planet.homeworld ? 6 : land.species === 'medusa' ? 5 : 3;
    const size = { cientifica: 0.8, industrial: 0.62, cautelosa: 0.62, medusa: 0.62, microbio: 0.62 }[land.species];
    for (let i = 0; i < count; i++) {
      const being = createBeing(land.species, land.accent);
      being.group.scale.setScalar(size * (0.85 + rng() * 0.3));
      group.add(being.group);
      walkers.push({
        being,
        radius: 0.75 + (i % 3) * 0.85,
        angle: (i / count) * Math.PI * 2,
        speed: walks ? 0.05 + (i % 3) * 0.012 : land.species === 'cientifica' ? 0.24 - (i % 3) * 0.04 : 0.06,
        lift: walks ? 0 : 1.05 + (i % 3) * 0.38,
        stride: walks,
      });
    }
  }

  return {
    group,
    update(dt, time) {
      for (const w of walkers) {
        w.angle += dt * w.speed;
        const x = Math.cos(w.angle) * w.radius;
        const z = Math.sin(w.angle) * w.radius;
        const surface = Math.max(heightAt(x, z), land.liquid ? land.liquid.level : -9);
        const y = w.stride ? surface - 0.01 : w.lift + Math.sin(time * 1.2 + w.angle * 3) * 0.08;
        w.being.group.position.set(x, y, z);
        const ahead = w.angle + 0.1;
        w.being.group.lookAt(
          group.position.x + Math.cos(ahead) * w.radius,
          y + group.position.y,
          group.position.z + Math.sin(ahead) * w.radius
        );
        w.being.animate(time + w.radius * 5, w.stride ? 0.55 : 0.75);
      }
      if (liquid) {
        const m = liquid.material as THREE.MeshStandardMaterial;
        if (m.emissiveIntensity > 1.5) m.emissiveIntensity = 14 + Math.sin(time * 1.3) * 2.5;
      }
    },
  };
}

type Place = (size: number, minR: number, maxR: number) => [number, number, number] | null;

/** Groups of tapered crystals joined by glowing bridges. */
function buildCrystalCity(kit: Kit, place: Place, rng: () => number): void {
  for (let c = 0; c < 7; c++) {
    const at = place(0.42, 0.2, 2.6);
    if (!at) continue;
    const [x, y, z] = at;
    const main = 0.9 + rng() * 1.1;
    for (let i = 0; i < 6; i++) {
      const a = (i / 5) * Math.PI * 2 + rng();
      const r = i === 0 ? 0 : 0.13 + rng() * 0.1;
      const h = i === 0 ? main : main * (0.28 + rng() * 0.4);
      const w = i === 0 ? 0.11 : 0.05 + rng() * 0.035;
      const lean: [number, number, number] = i === 0 ? [0, rng(), 0] : [Math.sin(a) * 0.12, rng(), -Math.cos(a) * 0.12];
      const base: [number, number, number] = [x + Math.cos(a) * r, y - 0.12, z + Math.sin(a) * r];
      kit.add(i % 3 === 1 ? 'paint' : 'hull', new THREE.CylinderGeometry(w * 0.72, w, h, 6).translate(0, h / 2, 0), { at: base, turn: lean });
      kit.add(i === 0 ? 'mirror' : 'hull', new THREE.ConeGeometry(w * 0.72, w * 2.6, 6).translate(0, h + w * 1.3, 0), { at: base, turn: lean });
      if (i === 0) {
        kit.add('windows', new THREE.CylinderGeometry(w * 0.8, w * 0.93, h * 0.55, 6).translate(0, h * 0.42, 0), { at: base, turn: lean });
        for (const k of [0.55, 0.82]) kit.add('glow', ring(w * 1.75, 0.008, 6, 40), { at: [x, y - 0.12 + h * k, z], turn: [Math.PI / 2, 0, 0] });
      }
    }
    // Floating garden
    if (c % 3 === 0) {
      const top = y + main + 0.35;
      kit.add('garden', ball(0.17, 20), { at: [x + 0.32, top, z], scale: [1, 0.34, 1] });
      kit.add('hull', new THREE.ConeGeometry(0.16, 0.16, 20).rotateX(Math.PI), { at: [x + 0.32, top - 0.09, z] });
      kit.add('glow', ball(0.02, 10), { at: [x + 0.32, top - 0.19, z] });
    }
  }
}

/** Chimneys, tanks and furnaces. */
function buildFoundry(kit: Kit, place: Place, rng: () => number): void {
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];
  for (let c = 0; c < 8; c++) {
    const at = place(0.4, 0.2, 2.65);
    if (!at) continue;
    const [x, y0, z] = at;
    const y = y0 - 0.12;
    if (c % 2 === 0) {
      const h = 0.55 + rng() * 0.4;
      kit.add('hull', box(0.46, h, 0.36), { at: [x, y + h / 2, z] });
      kit.add('dark', box(0.52, 0.08, 0.42), { at: [x, y + h, z] });
      kit.add('windows', box(0.47, 0.09, 0.2), { at: [x, y + h * 0.68, z] });
      kit.add('heat', box(0.2, 0.15, 0.37), { at: [x, y + 0.24, z] });
      for (const dx of [-0.13, 0.13]) {
        const tall = 0.5 + rng() * 0.5;
        kit.add('dark', tube(0.045, 0.068, tall, 18), { at: [x + dx, y + h + tall / 2, z], turn: up });
        kit.add('paint', tube(0.053, 0.053, 0.04, 18), { at: [x + dx, y + h + tall * 0.8, z], turn: up });
        kit.add('heat', tube(0.034, 0.034, 0.02, 14), { at: [x + dx, y + h + tall, z], turn: up });
      }
      kit.add('gold', pipe([[x + 0.23, y + 0.42, z + 0.08], [x + 0.4, y + 0.36, z + 0.16], [x + 0.38, y - 0.05, z + 0.24]], 0.022, 14));
    } else {
      const r = 0.15 + rng() * 0.07;
      kit.add('hull', ball(r, 24), { at: [x, y + r + 0.16, z] });
      kit.add('dark', ring(r, 0.014, 6, 32), { at: [x, y + r + 0.16, z], turn: up });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        kit.add('dark', tube(0.012, 0.016, 0.36, 8), { at: [x + Math.cos(a) * r * 0.8, y + 0.14, z + Math.sin(a) * r * 0.8], turn: up });
      }
      kit.add('glow', ball(0.016, 8), { at: [x, y + r * 2 + 0.18, z] });
    }
  }
}

/** Mirror domes and thin slabs that hardly show any light. */
function buildHiddenCity(kit: Kit, place: Place, rng: () => number): void {
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];
  for (let c = 0; c < 11; c++) {
    const at = place(0.32, 0.2, 2.65);
    if (!at) continue;
    const [x, y0, z] = at;
    const y = y0 - 0.1;
    if (c % 3 === 0) {
      const r = 0.24 + rng() * 0.14;
      kit.add('mirror', new THREE.SphereGeometry(r, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), { at: [x, y + 0.06, z], scale: [1, 0.8, 1] });
      kit.add('dark', tube(r * 1.06, r * 1.12, 0.12, 48), { at: [x, y + 0.03, z], turn: up });
      kit.add('glow', ring(r * 1.065, 0.004, 6, 64), { at: [x, y + 0.09, z], turn: up });
    } else {
      const h = 0.7 + rng() * 1.1;
      const turn: [number, number, number] = [0, rng() * Math.PI, 0];
      kit.add('dark', box(0.17, h, 0.05), { at: [x, y + h / 2, z], turn });
      kit.add('hull', box(0.24, 0.16, 0.14), { at: [x, y + 0.08, z], turn });
      kit.add('glow', box(0.012, h * 0.55, 0.053), { at: [x, y + h * 0.58, z], turn });
    }
  }
}

/** Corals and stems that end in bulbs of light. */
function createReef(place: Place, rng: () => number, accent: number): THREE.Group {
  const reef = new Kit(1);
  for (let c = 0; c < 15; c++) {
    const at = place(0.16, 0.1, 2.75);
    if (!at) continue;
    const [x, y, z] = at;
    if (c % 3 === 0) {
      for (let k = 0; k < 4; k++) {
        const r = 0.2 - k * 0.035;
        reef.add('paint', new THREE.CylinderGeometry(r, r * 0.55, 0.035, 28), {
          at: [x + (rng() - 0.5) * 0.08, y + 0.08 + k * 0.1, z + (rng() - 0.5) * 0.08],
          turn: [(rng() - 0.5) * 0.3, 0, (rng() - 0.5) * 0.3],
        });
      }
      reef.add('garden', tube(0.03, 0.05, 0.42, 10), { at: [x, y + 0.17, z], turn: [-Math.PI / 2, 0, 0] });
    } else {
      for (let k = 0; k < 4; k++) {
        const h = 0.4 + rng() * 0.75;
        const dx = (rng() - 0.5) * 0.5;
        const dz = (rng() - 0.5) * 0.5;
        reef.add('garden', pipe([[x, y - 0.05, z], [x + dx * 0.2, y + h * 0.5, z + dz * 0.2], [x + dx, y + h, z + dz]], 0.012, 14));
        reef.add('glow', ball(0.028 + rng() * 0.02, 14), { at: [x + dx, y + h, z + dz], scale: [1, 1.3, 1] });
      }
    }
  }
  return reef.build(createFinishes(accent, 'cientifica', true));
}

function createIceSpikes(place: Place, rng: () => number): THREE.Group {
  const group = new THREE.Group();
  const ice = new THREE.MeshPhysicalMaterial({
    color: 0xc4ecff,
    roughness: 0.08,
    transmission: 0.85,
    thickness: 0.4,
    ior: 1.31,
    attenuationColor: new THREE.Color(0x5bb8e8),
    attenuationDistance: 0.9,
    flatShading: true,
  });
  for (let c = 0; c < 8; c++) {
    const at = place(0.3, 0.3, 2.7);
    if (!at) continue;
    for (let i = 0; i < 4; i++) {
      const h = (i === 0 ? 0.7 : 0.35) + rng() * 0.45;
      const w = h * 0.13;
      const spike = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.12, w, h, 6).translate(0, h / 2 - 0.08, 0), ice);
      spike.position.set(at[0] + (rng() - 0.5) * 0.2, at[1], at[2] + (rng() - 0.5) * 0.2);
      spike.rotation.set((rng() - 0.5) * 0.7, rng() * 3, (rng() - 0.5) * 0.7);
      group.add(spike);
    }
  }
  return group;
}
