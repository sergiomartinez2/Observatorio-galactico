import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Finish } from './materials';

export type Vec = [number, number, number];

export interface Placement {
  at?: Vec;
  turn?: Vec;
  scale?: number | Vec;
}

/**
 * Collects parts and welds together those that share a finish, so a model of a hundred pieces is
 * drawn in half a dozen calls. The plating keeps the same scale on every part.
 */
export class Kit {
  private parts = new Map<Finish, THREE.BufferGeometry[]>();
  private base = new THREE.Matrix4();

  constructor(private plateSize = 9) {}

  add(finish: Finish, geometry: THREE.BufferGeometry, place: Placement = {}): this {
    const { at = [0, 0, 0], turn = [0, 0, 0], scale = 1 } = place;
    const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...at),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)),
      s
    );
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geometry.dispose();
    g.applyMatrix4(matrix.premultiply(this.base));
    // Mirrored parts would show their inside
    if (matrix.determinant() < 0) flipFaces(g);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
    }
    if (finish === 'hull' || finish === 'dark' || finish === 'paint' || finish === 'windows' || finish === 'gold') {
      projectPlates(g, finish === 'windows' ? this.plateSize * 0.55 : this.plateSize);
    }
    const list = this.parts.get(finish);
    if (list) list.push(g);
    else this.parts.set(finish, [g]);
    return this;
  }

  /** Repeats a construction around the long axis (Z). */
  around(count: number, build: (index: number) => void, offset = 0): this {
    const before = this.base.clone();
    for (let i = 0; i < count; i++) {
      this.base = before.clone().multiply(new THREE.Matrix4().makeRotationZ(offset + (i / count) * Math.PI * 2));
      build(i);
    }
    this.base = before;
    return this;
  }

  /** Builds the same thing on the left and on the right. */
  mirrored(build: () => void): this {
    build();
    const before = this.base.clone();
    this.base = before.clone().multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
    build();
    this.base = before;
    return this;
  }

  build(finishes: Record<Finish, THREE.Material>): THREE.Group {
    const group = new THREE.Group();
    for (const [finish, list] of this.parts) {
      const merged = mergeGeometries(list);
      for (const g of list) g.dispose();
      if (!merged) continue;
      repairNormals(merged);
      group.add(new THREE.Mesh(merged, finishes[finish]));
    }
    this.parts.clear();
    return group;
  }
}

/** Points at the tip of a cone have no direction, and lighting them would give an invalid colour. */
function repairNormals(g: THREE.BufferGeometry): void {
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(n, i);
    const length = v.length();
    if (length > 0.001) v.divideScalar(length);
    else v.set(0, 0, 1);
    n.setXYZ(i, v.x, v.y, v.z);
  }
}

function flipFaces(g: THREE.BufferGeometry): void {
  for (const attr of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const { array, itemSize } = attr;
    for (let i = 0; i < attr.count; i += 3) {
      for (let k = 0; k < itemSize; k++) {
        const a = (i + 1) * itemSize + k;
        const b = (i + 2) * itemSize + k;
        const t = array[a];
        array[a] = array[b];
        array[b] = t;
      }
    }
  }
}

/** Lays the texture flat on each face according to where it looks, like projecting it from three sides. */
function projectPlates(g: THREE.BufferGeometry, size: number): void {
  const p = g.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.crossVectors(b.clone().sub(a), c.clone().sub(a));
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    [a, b, c].forEach((v, k) => {
      const [s, t] = az > ax && az > ay ? [v.x, v.y] : ax > ay ? [v.z, v.y] : [v.z, v.x];
      uv[(i + k) * 2] = s / size;
      uv[(i + k) * 2 + 1] = t / size;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ---------------------------------------------------------------- Shapes that point along Z

export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

export const tube = (front: number, back: number, length: number, sides = 24, open = false) =>
  new THREE.CylinderGeometry(front, back, length, sides, 1, open).rotateX(Math.PI / 2);

export const ring = (radius: number, thickness: number, sides = 10, segments = 48) =>
  new THREE.TorusGeometry(radius, thickness, sides, segments);

export const ball = (radius: number, detail = 24) => new THREE.SphereGeometry(radius, detail, Math.round(detail * 0.7));

/** Smooth body of revolution from [z, radius] pairs. */
export function hullShape(profile: Array<[number, number]>, segments = 40): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(profile.map(([z, r]) => new THREE.Vector2(Math.max(0.001, r), z)));
  const points = curve.getPoints(profile.length * 8).map((p) => new THREE.Vector2(Math.max(0.001, p.x), p.y));
  // The profile runs from the tail to the nose, which is what makes the outside face outwards
  return new THREE.LatheGeometry(points, segments).rotateX(Math.PI / 2);
}

/** Flat plate cut from an outline and given thickness, standing on the XZ plane. */
export function plate(outline: Array<[number, number]>, thickness: number, bevel = 0.08): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  });
  return g.translate(0, 0, -thickness / 2).rotateX(Math.PI / 2);
}

/** Pipe that goes through the given points. */
export function pipe(points: Vec[], radius: number, segments = 24): THREE.BufferGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), segments, radius, 8);
}
