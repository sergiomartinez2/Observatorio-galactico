import * as THREE from 'three';
import { ball, box, hullShape, Kit, pipe, plate, ring, tube } from './kit';
import { createFinishes, type Finish, type Style } from './materials';

export type OrbitalKind = 'station' | 'telescope' | 'harvester' | 'satellite';

/** One model per owner and kind; every copy in orbit shares it. */
const templates = new Map<string, THREE.Group>();

/** Stations, telescopes, miners and satellites, about one unit wide. */
export function buildOrbitalAsset(kind: OrbitalKind, accent: number, style: Style): THREE.Group {
  const key = `${kind}-${accent}-${style}`;
  let template = templates.get(key);
  if (!template) {
    const finishes = createFinishes(accent, style, false);
    for (const m of Object.values(finishes)) m.userData.shared = true;
    template = (kind === 'station' ? station(style) : kind === 'telescope' ? telescope() : kind === 'harvester' ? harvester() : satellite()).build(
      finishes as Record<Finish, THREE.Material>
    );
    template.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.userData.shared = true;
    });
    templates.set(key, template);
  }
  return template.clone(true);
}

function solarWing(kit: Kit, x: number, y: number, z: number, w: number, d: number): void {
  kit.add('solar', box(w, 0.012, d), { at: [x, y, z] });
  kit.add('dark', box(w, 0.018, 0.02), { at: [x, y, z] });
}

function station(style: Style): Kit {
  const kit = new Kit(1.1);
  // The axis of the station points up, so it is built lying down and then raised
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];
  if (style === 'industrial') {
    kit.add('hull', box(0.3, 0.62, 0.3));
    kit.add('dark', box(0.44, 0.2, 0.44));
    kit.add('heat', tube(0.1, 0.1, 0.02, 20), { at: [0, 0, 0.225] });
    for (const [x, z] of [[0.46, 0], [-0.46, 0], [0, 0.46], [0, -0.46]] as const) {
      kit.add('dark', box(Math.abs(x) + 0.05, 0.05, Math.abs(z) + 0.05), { at: [x / 2, 0, z / 2] });
      kit.add('hull', box(0.22, 0.26, 0.22), { at: [x, 0, z] });
      kit.add('windows', box(0.225, 0.06, 0.225), { at: [x, 0.06, z] });
      kit.add('dark', ball(0.09, 14), { at: [x, -0.2, z] });
    }
    kit.add('gold', pipe([[0.16, 0.2, 0.16], [0.34, 0.26, 0.34], [0.46, 0.14, 0.1]], 0.02, 14));
    kit.add('dark', tube(0.03, 0.06, 0.3, 10), { at: [0, 0.45, 0], turn: up });
    kit.add('glow', ball(0.025, 8), { at: [0, 0.62, 0] });
  } else if (style === 'cautelosa') {
    // A dark diamond with a thin lit edge
    kit.add('hull', new THREE.OctahedronGeometry(0.34, 0), { scale: [1, 1.35, 1] });
    kit.add('dark', ring(0.55, 0.035, 6, 6), { turn: up });
    kit.add('glow', ring(0.59, 0.008, 5, 6), { turn: up });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      kit.add('dark', box(0.3, 0.02, 0.03), { at: [Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4], turn: [0, a, 0] });
    }
    kit.add('windows', box(0.36, 0.02, 0.36), { turn: [0, Math.PI / 4, 0], at: [0, 0.1, 0] });
    kit.add('mirror', ball(0.07, 16), { at: [0, 0.5, 0] });
  } else {
    kit.add('hull', hullShape([[-0.32, 0.03], [-0.2, 0.13], [0.05, 0.1], [0.22, 0.14], [0.34, 0.03]], 24), { turn: up });
    kit.add('hull', ring(0.45, 0.055, 12, 48), { turn: up });
    kit.add('windows', new THREE.TorusGeometry(0.45, 0.0565, 6, 48), { turn: up, scale: [1, 1, 0.4] });
    kit.add('glow', ring(0.505, 0.005, 5, 48), { turn: up });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      kit.add('hull', box(0.34, 0.025, 0.03), { at: [Math.cos(a) * 0.27, 0, -Math.sin(a) * 0.27], turn: [0, a, 0] });
    }
    kit.add('garden', ball(0.1, 16), { at: [0, 0.27, 0], scale: [1, 0.6, 1] });
    kit.add('glass', ball(0.125, 20), { at: [0, 0.27, 0], scale: [1, 0.75, 1] });
    kit.mirrored(() => {
      kit.add('dark', box(0.5, 0.015, 0.015), { at: [0.3, -0.28, 0] });
      solarWing(kit, 0.42, -0.28, 0, 0.34, 0.24);
    });
  }
  return kit;
}

function telescope(): Kit {
  const kit = new Kit(0.9);
  // Honeycomb of golden mirrors over a folded sunshade
  const cell = 0.075;
  for (let q = -2; q <= 2; q++) {
    for (let r = -2; r <= 2; r++) {
      if (Math.abs(q + r) > 2 || (q === 0 && r === 0)) continue;
      const x = cell * 1.76 * (q + r / 2);
      const y = cell * 1.53 * r;
      const back = (x * x + y * y) * 0.7;
      kit.add('mirror', new THREE.CylinderGeometry(cell * 0.97, cell * 0.97, 0.012, 6).rotateX(Math.PI / 2), {
        at: [x, y + 0.1, back],
        turn: [y * -1.1, x * 1.1, 0],
      });
    }
  }
  kit.add('dark', tube(0.035, 0.035, 0.1, 12), { at: [0, 0.1, 0.02] });
  for (const a of [0.5, 2.6, -1.57]) {
    kit.add('dark', pipe([[Math.cos(a) * 0.28, Math.sin(a) * 0.28 + 0.1, 0.06], [0, 0.1, 0.42]], 0.006, 4));
  }
  kit.add('hull', tube(0.04, 0.03, 0.03, 14), { at: [0, 0.1, 0.42] });
  for (let i = 0; i < 4; i++) {
    kit.add(i === 0 ? 'mirror' : 'gold', plate([[0, -0.42], [0.3, -0.12], [0.3, 0.12], [0, 0.42], [-0.3, 0.12], [-0.3, -0.12]], 0.004, 0), {
      at: [0, -0.16 - i * 0.022, 0.06],
      scale: 1 + i * 0.05,
    });
  }
  kit.add('hull', box(0.13, 0.1, 0.13), { at: [0, -0.3, 0.04] });
  kit.add('glow', box(0.03, 0.03, 0.005), { at: [0, -0.3, 0.11] });
  solarWing(kit, 0.2, -0.32, 0.04, 0.26, 0.12);
  return kit;
}

function harvester(): Kit {
  const kit = new Kit(0.8);
  kit.add('hull', box(0.26, 0.2, 0.4));
  kit.add('paint', box(0.27, 0.05, 0.26), { at: [0, 0.05, 0] });
  kit.add('windows', box(0.16, 0.05, 0.02), { at: [0, 0.07, 0.205] });
  kit.mirrored(() => {
    kit.add('dark', ball(0.1, 16), { at: [0.22, 0, -0.08], scale: [1, 1, 1.5] });
    kit.add('gold', ring(0.101, 0.01, 6, 24), { at: [0.22, 0, -0.08] });
    // Grabbing arms
    kit.add('dark', pipe([[0.1, -0.08, 0.18], [0.26, -0.12, 0.34], [0.12, -0.06, 0.52]], 0.018, 12));
    kit.add('paint', new THREE.ConeGeometry(0.03, 0.12, 8).rotateX(Math.PI / 2), { at: [0.1, -0.055, 0.56], turn: [0, -0.5, 0] });
    kit.add('dark', tube(0.045, 0.07, 0.09, 16, true), { at: [0.07, 0, -0.24] });
    kit.add('engine', tube(0.045, 0.045, 0.01, 14), { at: [0.07, 0, -0.215] });
  });
  kit.add('heat', new THREE.ConeGeometry(0.05, 0.14, 12).rotateX(Math.PI / 2), { at: [0, -0.06, 0.27] });
  kit.add('dark', tube(0.006, 0.006, 0.2, 6), { at: [0.06, 0.18, -0.1], turn: [Math.PI / 2, 0, 0] });
  return kit;
}

function satellite(): Kit {
  const kit = new Kit(0.5);
  kit.add('gold', box(0.11, 0.13, 0.11));
  kit.add('dark', box(0.115, 0.03, 0.115), { at: [0, 0.03, 0] });
  kit.mirrored(() => {
    kit.add('dark', box(0.07, 0.01, 0.01), { at: [0.08, 0, 0] });
    solarWing(kit, 0.2, 0, 0, 0.17, 0.12);
  });
  kit.add('hull', new THREE.SphereGeometry(0.075, 18, 8, 0, Math.PI * 2, 0, 1), { at: [0, 0.14, 0], turn: [Math.PI, 0, 0] });
  kit.add('dark', tube(0.004, 0.004, 0.09, 6), { at: [0, 0.11, 0], turn: [Math.PI / 2, 0, 0] });
  kit.add('glow', ball(0.012, 8), { at: [0, -0.08, 0] });
  return kit;
}

/** Three hoops of solar collectors around a star of the given radius, as a single shape. */
export function createDysonGeometry(radius: number, merge: (list: THREE.BufferGeometry[]) => THREE.BufferGeometry): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const r = radius * (2.2 + k * 0.45);
    const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI * (0.28 + k * 0.24), k * 0.9, 0));
    parts.push(new THREE.TorusGeometry(r, 0.2, 4, 40).applyMatrix4(tilt));
    const panels = 18 + k * 4;
    for (let i = 0; i < panels; i++) {
      const a = (i / panels) * Math.PI * 2;
      const size = ((Math.PI * 2 * r) / panels) * 0.8;
      parts.push(
        new THREE.BoxGeometry(0.16, size, radius * (i % 3 === 0 ? 0.5 : 0.34))
          .translate(r, 0, 0)
          .applyMatrix4(new THREE.Matrix4().makeRotationZ(a).premultiply(tilt))
      );
    }
  }
  const merged = merge(parts);
  for (const g of parts) g.dispose();
  return merged;
}
