import * as THREE from 'three';
import type { VesselKind } from '../types/simulation';
import { ball, box, hullShape, Kit, pipe, plate, ring, tube } from './models/kit';
import { createFinishes, getRockTextures, type Finish, type Style } from './models/materials';
import { fbm3, noise3, seededRandom } from './noise';

export interface DetailedVesselRig {
  group: THREE.Group;
  spinners: Array<{ obj: THREE.Object3D; speed: number; axis: 'z' | 'y' }>;
  /** Exhausts, whose length can be scaled to make them flicker. */
  plumes: THREE.Mesh[];
}

/** Shared clock that animates every exhaust. */
export const flameClock = { value: 0 };

const flameVertex = `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vToEye;
  void main() {
    vUv = uv;
    vec4 at = vec4(position, 1.0);
    vec3 facing = normal;
    #ifdef USE_INSTANCING
      at = instanceMatrix * at;
      facing = mat3(instanceMatrix) * facing;
    #endif
    vec4 eye = modelViewMatrix * at;
    vNormalView = normalize(normalMatrix * facing);
    vToEye = normalize(-eye.xyz);
    gl_Position = projectionMatrix * eye;
  }
`;
const flameFragment = `
  uniform float time;
  uniform vec3 color;
  uniform float power;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vToEye;
  void main() {
    // Clamped because a power of a value a hair below zero is not a number and would blacken the screen
    float along = clamp(1.0 - vUv.y, 0.0, 1.0);                  // 0 at the nozzle, 1 at the tip
    float facing = clamp(abs(dot(vNormalView, vToEye)), 0.0, 1.0); // soft edges, dense centre
    float shocks = 0.72 + 0.28 * sin(along * 46.0 - time * 22.0);
    float flicker = 0.9 + 0.1 * sin(time * 41.0 + along * 9.0);
    float body = pow(facing, 1.6) * pow(1.0 - along, 1.7);
    vec3 heat = mix(color, vec3(1.0), pow(1.0 - along, 3.0) * facing);
    gl_FragColor = vec4(heat * body * shocks * flicker * power, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

let flameGradient: THREE.CanvasTexture | null = null;
/** The same fading and bands as the effect, painted on a picture. */
function getFlameGradient(): THREE.CanvasTexture {
  if (flameGradient) return flameGradient;
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (let y = 0; y < 256; y++) {
    const along = y / 255;
    const v = Math.round(Math.pow(1 - along, 1.4) * (0.75 + 0.25 * Math.sin(along * 46)) * 255);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 4, 1);
  }
  flameGradient = new THREE.CanvasTexture(c);
  return flameGradient;
}

/** Exhaust that burns towards -Z from the given point. */
export function createFlame(
  color: THREE.Color,
  radius: number,
  length: number,
  power = 7,
  endRadius = radius * 0.12
): THREE.Mesh {
  const geometry = new THREE.CylinderGeometry(radius, endRadius, length, 28, 12, true)
    .translate(0, -length / 2, 0)
    .rotateX(Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: { time: flameClock, color: { value: color }, power: { value: power } },
    vertexShader: flameVertex,
    fragmentShader: flameFragment,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  // Ray tracing cannot run the effect, so it sees a faint glowing cone that lights the hull
  material.userData.traceAs = new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: color.clone().lerp(new THREE.Color(0xffffff), 0.1),
    emissiveMap: getFlameGradient(),
    emissiveIntensity: power,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geometry, material);
}

const STYLE_OF_KIND: Record<VesselKind, Style> = {
  colony: 'cientifica',
  von_neumann: 'industrial',
  rkv: 'cautelosa',
  asteroid: 'industrial',
};

/** Finishes for ships on the map are shared by all the ships of an owner. */
const mapFinishes = new Map<string, Record<Finish, THREE.Material>>();
function finishesFor(accent: number, style: Style, closeup: boolean): Record<Finish, THREE.Material> {
  if (closeup) return createFinishes(accent, style, true);
  const key = `${accent}-${style}`;
  let set = mapFinishes.get(key);
  if (!set) {
    set = createFinishes(accent, style, false);
    for (const m of Object.values(set)) m.userData.shared = true;
    mapFinishes.set(key, set);
  }
  return set;
}

/**
 * Builds a ship facing +Z, about 40 units long. Used both on the map and in the close-up.
 * The style follows its owner: elegant for scientists, brutal for industrialists, stealthy for the wary.
 */
export function buildDetailedVesselRig(
  kind: VesselKind,
  civColorHex: number,
  seedId: string,
  detailLevel: 'galaxy' | 'closeup' = 'closeup',
  owner?: Style
): DetailedVesselRig {
  const style = owner ?? STYLE_OF_KIND[kind];
  if (detailLevel === 'closeup') return buildRig(kind, civColorHex, style, seedId, true);

  // On the map every ship of the same class is a copy of one model
  let last = 0;
  for (let i = 0; i < seedId.length; i++) last = (last * 31 + seedId.charCodeAt(i)) % 5;
  const key = kind === 'asteroid' ? `roca-${last}` : `${kind}-${civColorHex}-${style}`;
  let template = templates.get(key);
  if (!template) {
    template = buildRig(kind, civColorHex, style, key, false);
    template.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.userData.shared = true;
      (o.material as THREE.Material).userData.shared = true;
    });
    templates.set(key, template);
  }
  return copyRig(template);
}

const templates = new Map<string, DetailedVesselRig>();

function copyRig(source: DetailedVesselRig): DetailedVesselRig {
  const group = source.group.clone(true);
  const twins = new Map<THREE.Object3D, THREE.Object3D>();
  const originals: THREE.Object3D[] = [];
  source.group.traverse((o) => originals.push(o));
  let i = 0;
  group.traverse((o) => twins.set(originals[i++], o));
  return {
    group,
    spinners: source.spinners.map((s) => ({ ...s, obj: twins.get(s.obj)! })),
    plumes: source.plumes.map((p) => twins.get(p) as THREE.Mesh),
  };
}

function buildRig(kind: VesselKind, civColorHex: number, style: Style, seedId: string, closeup: boolean): DetailedVesselRig {
  if (kind === 'asteroid') return buildAsteroid(seedId, closeup);

  const rig: DetailedVesselRig = { group: new THREE.Group(), spinners: [], plumes: [] };
  const finishes = finishesFor(civColorHex, style, closeup);
  const flameColor = new THREE.Color(kind === 'rkv' ? 0xff7a3c : civColorHex);
  const make: Maker = {
    rig,
    finishes,
    q: closeup ? 1 : 0.45,
    flame(at, radius, length) {
      const flame = createFlame(flameColor, radius, length, closeup ? 7 : 3);
      flame.position.set(...at);
      rig.group.add(flame);
      rig.plumes.push(flame);
    },
    spinner(kit, z, speed) {
      const obj = kit.build(finishes);
      obj.position.z = z;
      rig.group.add(obj);
      rig.spinners.push({ obj, speed, axis: 'z' });
    },
  };

  if (kind === 'rkv') buildLance(make);
  else if (style === 'industrial') buildForge(make);
  else if (style === 'cautelosa') buildShade(make);
  else buildArk(make);
  return rig;
}

interface Maker {
  rig: DetailedVesselRig;
  finishes: Record<Finish, THREE.Material>;
  /** Quality of round shapes, 0..1. */
  q: number;
  flame(at: [number, number, number], radius: number, length: number): void;
  spinner(kit: Kit, z: number, speed: number): void;
}

const sides = (q: number, full: number) => Math.max(8, Math.round(full * q));

/** Aethel: a garden under a glass dome, two rings that turn to make gravity and petals to cool down. */
function buildArk({ rig, finishes, q, flame, spinner }: Maker): void {
  const kit = new Kit(7);
  const n = sides(q, 48);
  kit.add('hull', hullShape([[-13, 1.5], [-10, 2.7], [-4, 2.2], [2, 1.55], [7, 2.0], [9.6, 3.1], [10.4, 3.25]], n));
  kit.add('paint', tube(3.32, 3.32, 0.5, n), { at: [0, 0, 10.5] });
  kit.add('glow', ring(3.36, 0.07, 8, n), { at: [0, 0, 10.85] });
  // Living quarters around the neck
  kit.add('windows', tube(1.72, 1.66, 2.6, n), { at: [0, 0, 3.4] });
  kit.add('windows', tube(2.33, 2.6, 2.2, n), { at: [0, 0, -5.9] });

  // Garden dome
  kit.add('garden', tube(2.95, 2.95, 0.35, n), { at: [0, 0, 10.9] });
  const rng = seededRandom('arca');
  for (let i = 0; i < Math.round(46 * q) + 10; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 2.6;
    const h = 0.25 + rng() * 0.75 * (1 - r / 3.4);
    kit.add(rng() < 0.12 ? 'glow' : 'garden', new THREE.IcosahedronGeometry(0.16 + rng() * 0.22, 0), {
      at: [Math.cos(a) * r, Math.sin(a) * r, 11 + h],
      scale: [1, 1, 1.5],
    });
  }
  kit.add('glass', new THREE.SphereGeometry(3.05, n, Math.round(n / 2), 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), {
    at: [0, 0, 11],
    scale: [1, 1, 1.1],
  });
  kit.around(6, () => {
    kit.add('hull', new THREE.TorusGeometry(3.12, 0.06, 6, sides(q, 24), Math.PI / 2).rotateY(-Math.PI / 2), {
      at: [0, 0, 11],
      scale: [1, 1, 1.1],
    });
  });

  // Cooling petals
  kit.around(6, () => {
    kit.add('hull', plate([[-0.5, -3.6], [0.5, -3.6], [1.15, 0.4], [0, 4.2], [-1.15, 0.4]], 0.1, 0.05), {
      at: [0, 4.7, -8.2],
      turn: [0.42, 0, 0],
    });
    kit.add('heat', plate([[-0.32, -3], [0.32, -3], [0.75, 0.2], [0, 3.2], [-0.75, 0.2]], 0.04, 0.01), {
      at: [0, 4.82, -8.2],
      turn: [0.42, 0, 0],
    });
    kit.add('dark', pipe([[0, 1.9, -7], [0, 3.1, -9], [0, 3.9, -9.8]], 0.12, 8));
  });

  // Four engines on arms
  kit.around(
    4,
    () => {
      kit.add('hull', hullShape([[-3.4, 0.95], [-1.6, 1.12], [1, 0.82], [2.6, 0.12]], sides(q, 28)), { at: [0, 3.6, -12.2] });
      kit.add('dark', tube(0.72, 1.02, 1.1, sides(q, 28), true), { at: [0, 3.6, -16] });
      kit.add('paint', ring(1.08, 0.09, 8, sides(q, 28)), { at: [0, 3.6, -13.6] });
      kit.add('engine', tube(0.66, 0.66, 0.08, sides(q, 24)), { at: [0, 3.6, -15.8] });
      kit.add('dark', box(0.35, 2.2, 1.1), { at: [0, 2.3, -12] });
    },
    Math.PI / 4
  );
  kit.add('engine', tube(1.05, 1.05, 0.1, n), { at: [0, 0, -13.2] });
  kit.add('dark', tube(1.1, 1.6, 1.4, n, true), { at: [0, 0, -13.6] });

  // Antenna
  kit.add('hull', new THREE.SphereGeometry(1.3, sides(q, 28), 10, 0, Math.PI * 2, 0, 0.9), { at: [0, 3.2, 6.2], turn: [Math.PI, 0, 0] });
  kit.add('dark', tube(0.05, 0.05, 1.2, 8), { at: [0, 2.6, 6.2], turn: [Math.PI / 2, 0, 0] });
  rig.group.add(kit.build(finishes));

  for (const [z, radius, speed] of [[1.2, 7.2, 0.4], [-2.4, 6.1, -0.46]] as const) {
    const wheel = new Kit(6);
    wheel.add('hull', ring(radius, 0.82, sides(q, 18), sides(q, 96)));
    wheel.add('windows', new THREE.TorusGeometry(radius, 0.835, 6, sides(q, 96)), { scale: [1, 1, 0.42] });
    wheel.add('glow', ring(radius + 0.8, 0.05, 6, sides(q, 96)));
    wheel.around(5, () => {
      wheel.add('hull', tube(0.2, 0.2, radius - 1.7, 10), { at: [0, radius / 2 + 0.55, 0], turn: [Math.PI / 2, 0, 0] });
      wheel.add('paint', box(0.8, 0.7, 1.3), { at: [0, radius - 0.75, 0] });
    });
    wheel.add('dark', tube(2.15, 2.15, 1, sides(q, 36)));
    spinner(wheel, z, speed);
  }
  for (const [x, y] of [[2.55, 2.55], [-2.55, 2.55], [2.55, -2.55], [-2.55, -2.55]]) flame([x, y, -16.3], 0.85, 9);
  flame([0, 0, -14], 1.25, 13);
}

/** Kryll: a flying foundry with drills, ore tanks, pipes and furnaces. */
function buildForge({ rig, finishes, q, flame, spinner }: Maker): void {
  const kit = new Kit(6);
  const n = sides(q, 32);
  // Armoured core in stepped blocks
  kit.add('hull', box(5.2, 4.4, 9), { at: [0, 0, -1] });
  kit.add('dark', box(6.4, 2.4, 7), { at: [0, -0.4, -1.4] });
  kit.add('hull', box(3.8, 5.6, 5), { at: [0, 0.3, -2.4] });
  kit.add('paint', box(5.35, 0.7, 5.4), { at: [0, 1.4, 0.4] });
  kit.add('hull', box(3.4, 1.6, 3.4), { at: [0, 3.5, -2.2] });
  kit.add('windows', box(3.5, 0.6, 2.4), { at: [0, 3.7, -1.8] });
  kit.add('dark', tube(0.12, 0.12, 2.6, 8), { at: [1.1, 5.4, -3], turn: [Math.PI / 2, 0, 0] });
  kit.add('dark', tube(0.09, 0.09, 1.8, 8), { at: [-0.9, 5, -2.6], turn: [Math.PI / 2, 0, 0] });
  kit.add('glow', ball(0.14, 10), { at: [1.1, 6.75, -3] });

  // Furnace mouths
  kit.mirrored(() => {
    kit.add('dark', tube(1.05, 1.05, 1.4, n, true), { at: [2.9, -0.2, -1], turn: [0, Math.PI / 2, 0] });
    kit.add('heat', tube(0.86, 0.86, 0.06, n), { at: [3.35, -0.2, -1], turn: [0, Math.PI / 2, 0] });
    for (let i = 0; i < 4; i++) kit.add('dark', box(0.1, 0.12, 1.9), { at: [3.62, -0.8 + i * 0.4, -1] });

    // Ore tanks tied to the sides
    for (const [y, z] of [[-1.7, 3.2], [1.6, 3.2], [-1.7, -5.6], [1.6, -5.6]]) {
      kit.add('dark', ball(1.35, n), { at: [4.1, y, z] });
      kit.add('paint', ring(1.37, 0.12, 8, n), { at: [4.1, y, z] });
      kit.add('hull', box(1.6, 0.3, 0.3), { at: [2.7, y, z] });
    }
    // Pipes
    kit.add('gold', pipe([[2.3, 1.9, -5], [3, 2.6, -2], [2.7, 2.5, 1], [2.1, 1.7, 3.4]], 0.17, 20));
    kit.add('dark', pipe([[1.9, -2.3, -5.4], [2.6, -2.9, -2], [2.4, -2.8, 1.6], [1.6, -2, 4]], 0.22, 20));
    // Radiators glowing with waste heat
    for (let i = 0; i < 3; i++) kit.add('heat', box(3.4, 0.08, 1.5), { at: [4.7, 3.1, -5.4 + i * 1.9], turn: [0, 0, 0.42] });
    kit.add('dark', box(0.3, 0.3, 5.8), { at: [3.2, 2.45, -3.5] });

    // Folding arms with claws
    kit.add('hull', box(0.7, 0.7, 4.6), { at: [2.6, -2.6, 6], turn: [0.12, 0.2, 0] });
    kit.add('dark', ball(0.62, 14), { at: [3.05, -2.9, 8.2] });
    kit.add('paint', box(0.5, 0.5, 3.6), { at: [2.6, -2.9, 9.8], turn: [0, -0.25, 0] });
    for (const t of [-0.5, 0.5]) kit.add('dark', new THREE.ConeGeometry(0.22, 1.7, 8).rotateX(Math.PI / 2), { at: [2.15 + t * 0.7, -2.9, 12], turn: [0, t * 0.4, 0] });
  });

  // Trusses towards the drill
  kit.around(4, () => {
    kit.add('dark', box(0.26, 0.26, 5.2), { at: [1.5, 1.5, 6] });
    kit.add('dark', box(0.14, 3.6, 0.14), { at: [1.5, 0, 5], turn: [0.6, 0, 0] });
    kit.add('dark', box(0.14, 3.6, 0.14), { at: [1.5, 0, 7.2], turn: [-0.6, 0, 0] });
  });
  kit.add('hull', tube(2.2, 2.5, 1.3, 8), { at: [0, 0, 8.6] });

  // Engine block
  kit.add('dark', box(5.6, 5, 2), { at: [0, 0, -7] });
  for (const x of [-1.5, 1.5]) {
    for (const y of [-1.4, 1.4]) {
      kit.add('hull', tube(0.8, 1.35, 2.2, n, true), { at: [x, y, -9] });
      kit.add('paint', ring(1.32, 0.1, 6, n), { at: [x, y, -10] });
      kit.add('engine', tube(0.75, 0.75, 0.08, n), { at: [x, y, -8.4] });
      flame([x, y, -10], 1.15, 8.5);
    }
  }
  rig.group.add(kit.build(finishes));

  // Drill
  const drill = new Kit(5);
  drill.add('dark', new THREE.ConeGeometry(1.9, 5.4, 8).rotateX(Math.PI / 2), { at: [0, 0, 3] });
  // Three cutting edges that wind around the cone
  for (let edge = 0; edge < 3; edge++) {
    const path: Array<[number, number, number]> = [];
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const a = (edge / 3) * Math.PI * 2 + t * Math.PI * 2.6;
      const r = 1.84 * (1 - t) + 0.02;
      path.push([Math.cos(a) * r, Math.sin(a) * r, 0.42 + t * 5.2]);
    }
    drill.add(edge === 0 ? 'heat' : 'gold', pipe(path, 0.2, Math.round(110 * q) + 20));
  }
  spinner(drill, 9.2, -1.6);
}

/** Vesper: a faceted, matt blade that shows almost no light. */
function buildShade({ rig, finishes, q, flame }: Maker): void {
  const kit = new Kit(8);
  // Faceted fuselage: a six-sided spindle pressed flat
  const facet = (profile: Array<[number, number]>) => {
    const points = profile.map(([z, r]) => new THREE.Vector2(Math.max(0.001, r), z));
    const g = new THREE.LatheGeometry(points, 6).rotateX(Math.PI / 2).toNonIndexed();
    g.computeVertexNormals();
    return g;
  };
  kit.add('hull', facet([[-12, 0.8], [-9.5, 3.4], [-1, 3], [9, 1.3], [16, 0.02]]), { scale: [1.15, 0.42, 1] });
  kit.add('dark', facet([[-9, 0.6], [-7, 1.7], [0, 1.6], [5, 0.02]]), { at: [0, 1.05, 0], scale: [0.95, 0.55, 1] });
  // Low, dark bridge with a single slit of light
  kit.mirrored(() => {
    kit.add('windows', box(0.95, 0.08, 0.42), { at: [0.62, 1.66, 0.4], turn: [0.06, 0, -0.32] });
    kit.add('hull', plate([[0.5, 6], [3.2, -1], [10.4, -9.2], [9.6, -11.4], [4.2, -8.8], [0.5, -10]], 0.34, 0.14), { at: [1.2, 0, 0], turn: [0, 0, -0.06] });
    kit.add('dark', plate([[1.6, 2], [3.4, -2], [7.8, -7.6], [6.8, -8], [3.4, -6], [1.6, -7]], 0.16, 0.06), { at: [1.2, 0.3, 0], turn: [0, 0, -0.06] });
    kit.add('glow', box(0.07, 0.07, 9.2), { at: [6.9, -0.24, -4.6], turn: [0, -0.71, 0] });
    kit.add('hull', plate([[0, -8.6], [0.4, -12.2], [3.4, -13.2], [2.8, -11.4]], 0.18, 0.08), { at: [2.4, 0.7, 0], turn: [0, 0, 1.05] });
    kit.add('glow', box(0.06, 0.06, 7), { at: [1.85, 0.62, 6], turn: [0, -0.16, 0] });
    // Engines hidden in slots
    kit.add('dark', box(2.2, 0.9, 3), { at: [2.1, 0, -10.6] });
    kit.add('engine', box(1.7, 0.34, 0.1), { at: [2.1, 0, -12.08] });
  });
  // Sensors folded under the belly
  kit.around(3, (i) => {
    kit.add('dark', tube(0.05, 0.05, 6, 6), { at: [0.4 + i * 0.1, -1.2, 11 + i], turn: [0.05 * i, 0, 0] });
  });
  kit.add('mirror', ball(0.55, sides(q, 24)), { at: [0, -1.1, 6.5] });
  rig.group.add(kit.build(finishes));

  // Listening dish that turns flat on the back
  const dish = new Kit(5);
  dish.add('dark', tube(1.75, 2.05, 0.3, sides(q, 48)), { turn: [-Math.PI / 2, 0, 0] });
  dish.add('glow', new THREE.TorusGeometry(1.5, 0.045, 6, sides(q, 48), Math.PI * 1.4).rotateX(Math.PI / 2), { at: [0, 0.17, 0] });
  dish.add('hull', box(2.6, 0.22, 0.4), { at: [0, 0.22, 0] });
  dish.add('mirror', ball(0.34, sides(q, 20)), { at: [0, 0.35, 0] });
  const turret = dish.build(finishes);
  turret.position.set(0, 1.85, -4.2);
  rig.group.add(turret);
  rig.spinners.push({ obj: turret, speed: 0.5, axis: 'y' });

  flame([2.1, 0, -12.2], 0.7, 7);
  flame([-2.1, 0, -12.2], 0.7, 7);
}

/** Weapon: a tungsten lance on a rail of magnetic coils. */
function buildLance({ rig, finishes, q, flame, spinner }: Maker): void {
  const kit = new Kit(6);
  const n = sides(q, 40);
  kit.add('mirror', hullShape([[4, 1.5], [9, 1.15], [14, 0.62], [19, 0.02]], n));
  kit.add('dark', tube(1.5, 1.75, 17, n), { at: [0, 0, -4.4] });
  for (let i = 0; i < 9; i++) {
    const z = 3 - i * 1.7;
    kit.add('gold', ring(1.95, 0.26, 10, n), { at: [0, 0, z] });
    kit.add('dark', ring(2.35, 0.1, 6, n), { at: [0, 0, z - 0.4] });
    if (i % 3 === 0) kit.add('glow', ring(2.22, 0.07, 6, n), { at: [0, 0, z + 0.4] });
  }
  kit.around(4, () => {
    kit.add('hull', box(0.4, 0.5, 16.5), { at: [0, 2.6, -4.4] });
    kit.add('hull', plate([[-0.1, 3], [0.1, 3], [0.1, -4], [-0.1, -4]], 3.2, 0.03), { at: [0, 4.2, -9.6] });
    kit.add('heat', plate([[-0.14, 1.6], [0.14, 1.6], [0.14, -3.6], [-0.14, -3.6]], 1.8, 0.01), { at: [0, 4.4, -9.6] });
    kit.add('glow', box(0.1, 0.1, 6.4), { at: [0, 5.85, -10.1] });
  });
  kit.add('hull', tube(2.1, 3.1, 3.4, n, true), { at: [0, 0, -14.4] });
  kit.add('dark', tube(2.35, 2.35, 1.2, n), { at: [0, 0, -12.8] });
  kit.add('engine', tube(1.95, 1.95, 0.1, n), { at: [0, 0, -13.6] });
  rig.group.add(kit.build(finishes));

  const collar = new Kit(5);
  collar.add('dark', ring(3, 0.2, 8, n));
  collar.around(6, () => collar.add('paint', box(0.5, 0.7, 1.4), { at: [0, 3.05, 0] }));
  spinner(collar, 1.4, 2.4);

  flame([0, 0, -15.6], 2.7, 20);
  // Shock wave that opens from the nose
  const shock = createFlame(new THREE.Color(0xff5a6e), 0.25, 15, 0.7, 5.2);
  shock.position.z = 20.2;
  rig.group.add(shock);
  rig.plumes.push(shock);
}

let rockMaterial: THREE.MeshStandardMaterial | null = null;
let oreMaterial: THREE.MeshStandardMaterial | null = null;

/** Rock with craters, cracks and veins of metal. */
export function createRock(seed: string, radius: number, detail: number): THREE.BufferGeometry {
  const rng = seededRandom(seed);
  const shift = rng() * 100;
  const craters = Array.from({ length: 16 }, () => {
    const dir = new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
    return { dir, size: 0.16 + rng() ** 2 * 0.55, depth: 0.07 + rng() * 0.1 };
  });
  const stretch = new THREE.Vector3(1, 0.72 + rng() * 0.2, 1.1 + rng() * 0.3);
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(p.count * 2);
  const v = new THREE.Vector3();
  const centre = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    if (i % 3 === 0) {
      centre.set(0, 0, 0);
      for (let k = 0; k < 3; k++) centre.add(v.fromBufferAttribute(p, i + k));
    }
    v.fromBufferAttribute(p, i).normalize();
    // Ridges give broken edges; plain noise would look like a potato
    const ridge = 1 - Math.abs(fbm3(v.x * 2.1 + shift, v.y * 2.1, v.z * 2.1 + 40, 4) * 2 - 1);
    let r = 0.62 + fbm3(v.x * 1.3 + shift, v.y * 1.3, v.z * 1.3, 4) * 0.42 + ridge * 0.24;
    r += (noise3(v.x * 9 + shift, v.y * 9, v.z * 9) - 0.5) * 0.045;
    for (const c of craters) {
      const d = v.distanceTo(c.dir) / c.size;
      if (d < 1.35) r += d < 1 ? (d * d - 1) * c.depth : (1.35 - d) * c.depth * 0.55;
    }
    // Each triangle takes the picture from the side it looks at, so nothing is stretched
    const ax = Math.abs(centre.x);
    const ay = Math.abs(centre.y);
    const az = Math.abs(centre.z);
    const [s, t] = ax > ay && ax > az ? [v.z, v.y] : az > ay ? [v.x, v.y] : [v.x, v.z];
    uv[i * 2] = s * 0.9;
    uv[i * 2 + 1] = t * 0.9;
    v.multiply(stretch).multiplyScalar(r * radius);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // Neighbouring triangles share the shading, so the surface looks rounded and not cut
  const smooth = smoothNormals(g);
  return smooth;
}

function smoothNormals(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeVertexNormals();
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const sum = sums.get(k) ?? new THREE.Vector3();
    sums.set(k, sum.add(v.fromBufferAttribute(n, i)));
  }
  for (let i = 0; i < p.count; i++) {
    v.copy(sums.get(key(i))!).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export function getRockMaterial(): THREE.MeshStandardMaterial {
  if (!rockMaterial) {
    const t = getRockTextures();
    rockMaterial = new THREE.MeshStandardMaterial({ ...t, color: 0x8d867f, metalness: 0.08, roughness: 1 });
    rockMaterial.normalScale.set(1.2, 1.2);
    rockMaterial.userData.shared = true;
  }
  return rockMaterial;
}

function buildAsteroid(seedId: string, closeup: boolean): DetailedVesselRig {
  const rng = seededRandom(seedId);
  const group = new THREE.Group();
  oreMaterial ??= new THREE.MeshStandardMaterial({ color: 0xc8a064, metalness: 1, roughness: 0.28 });
  oreMaterial.userData.shared = true;
  group.add(new THREE.Mesh(createRock(seedId, 7.6, closeup ? 34 : 7), getRockMaterial()));

  const dir = new THREE.Vector3();
  for (let i = 0; i < (closeup ? 26 : 6); i++) {
    dir.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize();
    const isOre = rng() < 0.4;
    const size = 0.2 + rng() * (isOre ? 0.5 : 0.8);
    const piece = new THREE.Mesh(
      isOre ? new THREE.OctahedronGeometry(size, 0) : createRock(`${seedId}-${i}`, size, closeup ? 5 : 1),
      isOre ? oreMaterial : getRockMaterial()
    );
    piece.position.copy(dir).multiply(new THREE.Vector3(6.6, 5.2, 7.6)).multiplyScalar(isOre ? 1 : 1.35 + rng() * 0.35);
    piece.rotation.set(rng() * 6, rng() * 6, rng() * 6);
    group.add(piece);
  }
  // Beacons of whoever pushed it
  const beacon = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffa02e, emissiveIntensity: 7 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), beacon);
    lamp.position.set(Math.cos(a) * 5.6, Math.sin(a) * 4.6, -6);
    group.add(lamp);
  }
  return { group, spinners: [], plumes: [] };
}
