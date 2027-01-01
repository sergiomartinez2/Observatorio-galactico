import * as THREE from 'three';
import type { ThreatId } from '../../types/simulation';
import type { Stage } from '../games/stage';
import { buildOrbitalAsset, type OrbitalKind } from '../models/orbital';
import { createThreatBody, type ThreatBody } from '../threat';
import { seededRandom } from '../noise';
import { buildDetailedVesselRig, flameClock, type DetailedVesselRig } from '../vesselMeshBuilder3D';
import { THREAT_LIGHT } from './finalScene';
import type { FleetLook } from './fleets';
import { createWorld, type World } from './world';

/** The tools with which the scenes of the decisions and of the events are made. */

/** Seconds that each of them takes. */
export const MOMENT_SECONDS = 3.9;

export interface Cast {
  /** Who it is about, and the others. */
  a: FleetLook;
  b: FleetLook;
  c: FleetLook;
  threat?: ThreatId;
}

export const { smoothstep, lerp, clamp } = THREE.MathUtils;
export const YOU = '#FFE08A';
export const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;
export const GLOWING = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

export interface Home {
  world: World;
  /** In units, like everything here: 1 is half of the shorter side and y grows downwards. */
  put(x: number, y: number, size?: number, z?: number): void;
  /** How much its cities shine: 1 is the usual. */
  lights(power: number): void;
}
export interface Ship {
  rig: DetailedVesselRig;
  fly(x: number, y: number, tx: number, ty: number, options?: { z?: number; size?: number; roll?: number }): void;
  hide(): void;
}

/** The tools every scene is made with. */
export class Set3D {
  t = 0;
  private done = new Set<string>();
  private clean: Array<() => void> = [];
  private readonly u: number;
  private place = new THREE.Vector3();
  private aim = new THREE.Vector3();

  constructor(readonly stage: Stage, readonly cast: Cast) {
    this.u = stage.unit;
    stage.nebula(0.9);
    stage.scene.environmentIntensity = 0.3;
    this.light(-38, 20, 12, 3.8);
  }

  /** On a narrow screen everything comes closer to the middle. */
  get narrow(): number {
    return Math.min(1, this.stage.view().bx / 1.45);
  }

  light(x: number, y: number, z: number, power: number): void {
    this.stage.studio.sun.position.set(x, y, z);
    this.stage.studio.sun.intensity = power;
  }
  /** Seen from its night side, when what matters are the lights of its cities. */
  night(): void {
    this.light(34, 16, -30, 2.6);
    this.stage.scene.environmentIntensity = 0.16;
  }

  onDispose(fn: () => void): void {
    this.clean.push(fn);
  }
  dispose(): void {
    for (const fn of this.clean) fn();
  }

  tick(t: number): void {
    // Played again from the beginning: everything can happen once more
    if (t < this.t) this.done.clear();
    this.t = t;
  }
  /** Something that happens once, at its moment. */
  once(name: string, at: number, run: () => void): void {
    if (this.t < at || this.t > at + 0.6 || this.done.has(name)) return;
    this.done.add(name);
    run();
  }

  /** Something of our own, in its place. */
  pin(what: THREE.Object3D, x: number, y: number, z = 0, size = 1): void {
    what.visible = size > 0.002;
    what.position.set(x * this.narrow * this.u, -y * this.u, z * this.u);
    what.scale.setScalar(Math.max(0.0001, size));
  }
  /** A point of the scene, in the world. */
  spot(x: number, y: number, z = 0.1): THREE.Vector3 {
    return this.stage.at(x * this.narrow, y, z, this.place);
  }

  home(look: FleetLook, radius: number, options: Parameters<typeof createWorld>[5] = {}): Home {
    const { stage, u } = this;
    const world = createWorld(stage.fixed, stage.studio.sun.position, radius * u, look.style, look.color, options);
    const ground = (world.group.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
    this.onDispose(() => world.dispose());
    return {
      world,
      put: (x, y, size = 1, z = 0) => {
        world.group.position.set(x * this.narrow * u, -y * u, z * u);
        world.group.scale.setScalar(Math.max(0.0001, size * lerp(0.72, 1, this.narrow)));
        world.group.visible = size > 0.002;
        world.group.rotation.y = this.t * 0.09 + 0.5;
      },
      lights: (power) => {
        ground.emissiveIntensity = 1.7 * power;
      },
    };
  }

  ship(look: FleetLook, kind: 'colony' | 'rkv' | 'von_neumann' = 'colony'): Ship {
    const { stage, u } = this;
    const rig = buildDetailedVesselRig(kind, look.color, `momento-${kind}`, 'galaxy', look.style);
    stage.fixed.add(rig.group);
    return {
      rig,
      fly: (x, y, tx, ty, { z = 0, size = 0.16, roll = 0 } = {}) => {
        rig.group.visible = size > 0.002;
        rig.group.scale.setScalar(Math.max(0.00001, (size * u) / 36));
        rig.group.position.set(x * this.narrow * u, -y * u, z * u);
        this.aim.set(tx * this.narrow * u, -ty * u, z * u).multiplyScalar(stage.grown);
        rig.group.lookAt(this.aim);
        rig.group.rotateZ(roll);
        for (const s of rig.spinners) s.obj.rotation[s.axis] = this.t * s.speed;
      },
      hide: () => {
        rig.group.visible = false;
      },
    };
  }

  asset(kind: OrbitalKind, look: FleetLook): { put(x: number, y: number, size: number, turn: number, z?: number): void } {
    const model = buildOrbitalAsset(kind, look.color, look.style);
    this.stage.fixed.add(model);
    return {
      put: (x, y, size, turn, z = 0) => {
        model.visible = size > 0.001;
        model.position.set(x * this.narrow * this.u, -y * this.u, z * this.u);
        model.scale.setScalar(Math.max(0.0001, size * this.u));
        model.rotation.set(0.5, turn, 0.2);
      },
    };
  }

  /** A skin of light around a world: stains that grow, a shield of cells or, with 'aire', an even haze. */
  veil(radius: number, color: string, cells: boolean | 'aire' = false): (x: number, y: number, power: number, fill: number) => void {
    const uniforms = { time: { value: 0 }, power: { value: 0 }, fill: { value: 1 }, color: { value: new THREE.Color(color) } };
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius * this.u, 72, 48),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `varying vec3 vL; varying vec3 vN; varying vec3 vE;
          void main() { vL = normalize(position); vec4 e = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-e.xyz); gl_Position = projectionMatrix * e; }`,
        fragmentShader: `uniform float time; uniform float power; uniform float fill; uniform vec3 color; varying vec3 vL; varying vec3 vN; varying vec3 vE;
          ${NOISE}
          float cell(vec2 p) { p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
          void main() {
            float facing = clamp(dot(normalize(vN), normalize(vE)), 0.0, 1.0);
            float edge = pow(1.0 - facing, 2.2);
            float gas = noise(vL * 3.1 + vec3(0.0, time * 0.35, time * 0.12)) * 0.62 + noise(vL * 8.0 - time * 0.3) * 0.38;
            float reach = smoothstep(1.0 - fill, 1.0 - fill + 0.22, ${cells === 'aire' ? '(0.5 + gas * 0.5)' : cells ? '(vL.y * 0.5 + 0.5)' : 'gas'});
            float lines = ${cells === 'aire' ? '0.25 + 0.45 * noise(vL * vec3(5.0, 17.0, 5.0) + vec3(time * 0.2, 0.0, 0.0))' : cells ? '1.0 - smoothstep(0.02, 0.14, cell(vec2(atan(vL.z, vL.x) * 6.0, vL.y * 9.0)))' : 'smoothstep(0.45, 0.62, gas) * (1.0 - smoothstep(0.62, 0.8, gas))'};
            float light = (edge * 1.1 + lines * ${cells === 'aire' ? '0.55' : cells ? '0.5' : '0.75'} + ${cells === true ? '0.03' : 'gas * 0.16'}) * reach;
            gl_FragColor = vec4(color * light * power, 1.0);
            #include <colorspace_fragment>
          }`,
        ...GLOWING,
      })
    );
    this.stage.fixed.add(mesh);
    return (x, y, power, fill) => {
      mesh.visible = power > 0.004;
      mesh.position.set(x * this.narrow * this.u, -y * this.u, 0);
      mesh.scale.setScalar(lerp(0.72, 1, this.narrow));
      uniforms.time.value = this.stage.time;
      uniforms.power.value = power;
      uniforms.fill.value = fill;
    };
  }

  /** A line of light between two points. */
  line(color: string): (x0: number, y0: number, x1: number, y1: number, width: number, power: number) => void {
    const uniforms = { time: { value: 0 }, power: { value: 0 }, size: { value: 1 }, color: { value: new THREE.Color(color) } };
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float time; uniform float power; uniform float size; uniform vec3 color; varying vec2 vUv;
          void main() {
            float d = abs(vUv.y - 0.5) * 2.0;
            float light = exp(-pow(d / 0.11, 2.0)) * 1.5 + exp(-d * 5.0) * 0.2;
            float run = 0.6 + 0.4 * sin(vUv.x * size * 16.0 - time * 17.0);
            gl_FragColor = vec4(mix(color, vec3(1.0), exp(-pow(d / 0.07, 2.0)) * 0.5) * light * run * power, 1.0);
            #include <colorspace_fragment>
          }`,
        ...GLOWING,
      })
    );
    mesh.renderOrder = 3;
    this.stage.scene.add(mesh);
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    return (x0, y0, x1, y1, width, power) => {
      mesh.visible = power > 0.004;
      if (!mesh.visible) return;
      this.stage.at(x0 * this.narrow, y0, 0.05, from);
      this.stage.at(x1 * this.narrow, y1, 0.05, to);
      mesh.position.copy(from).lerp(to, 0.5);
      mesh.rotation.z = Math.atan2(to.y - from.y, to.x - from.x);
      mesh.scale.set(Math.max(0.001, from.distanceTo(to)), width * this.stage.unit, 1);
      uniforms.time.value = this.stage.time;
      uniforms.power.value = power;
      uniforms.size.value = from.distanceTo(to) / this.stage.unit;
    };
  }

  /** Rings that open from a point, one after another. */
  waves(x: number, y: number, color: string, power: number, from = 0.3, to = 1.9, count = 3): void {
    for (let i = 0; i < count; i++) {
      const k = (this.t * 0.55 + i / count) % 1;
      const r = lerp(from, to, k);
      const dots = 54;
      for (let j = 0; j < dots; j++) {
        const a = (j / dots) * Math.PI * 2;
        this.glow(x + (Math.cos(a) * r) / this.narrow, y + Math.sin(a) * r, 0.045 + k * 0.03, color, power * (1 - k) * smoothstep(k, 0, 0.1) * 0.75);
      }
    }
  }

  glow(x: number, y: number, r: number, color: string, power = 1, z = 0.1): void {
    this.stage.glow(x * this.narrow, y, r, color, power, z);
  }
  /** The person: a light that is never the same twice. */
  you(x: number, y: number, power = 1): void {
    const s = this.stage;
    this.glow(x, y, 0.34, YOU, 0.55 * power);
    this.glow(x, y, 0.13, '#FFF6DC', 1.25 * power);
    for (let i = 0; i < 5; i++) {
      const a = s.time * (1.1 + i * 0.23) + i * 1.9;
      this.glow(x + Math.cos(a) * (0.1 + i * 0.014), y + Math.sin(a * 1.3) * (0.08 + i * 0.012), 0.03, YOU, 0.9 * power);
    }
  }
  boom(x: number, y: number, size: number, kind: 'impacto' | 'milagro' | 'amenaza' | 'asteroide' = 'impacto', pace = 1.9): void {
    this.stage.boom(this.stage.at(x * this.narrow, y, 0.1, new THREE.Vector3()), size, kind, pace);
  }
  burst(x: number, y: number, color: string, count = 30, force = 0.9): void {
    this.stage.burst(this.stage.at(x * this.narrow, y, 0.15, this.place), color, count, force);
  }
  speck(x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, power = 1): void {
    const { stage } = this;
    stage.at(x * this.narrow, y, 0.12, this.place);
    stage.speck(this.place.x, this.place.y, this.place.z, vx * stage.unit, -vy * stage.unit, 0, life, size * stage.unit, stage.color(color), power);
  }

  enemy(): { body: ThreatBody; put(x: number, y: number, size: number, power?: number, z?: number): void } {
    const kind = this.cast.threat ?? 'marea';
    const body = createThreatBody(kind, 5.5 * clamp(this.stage.view().h / 620, 0.24, 1), THREAT_LIGHT[kind], 3600);
    this.stage.fixed.add(body.group);
    this.onDispose(() => body.dispose());
    return {
      body,
      put: (x, y, size, power = 1, z = -1.4) => {
        body.group.position.set(x * this.narrow * this.u, -y * this.u, z * this.u);
        body.group.scale.setScalar(size * this.u);
        body.update(this.stage.time * 1.2 + 4);
        body.setPower(THREAT_LIGHT[kind] * power * 0.8);
      },
    };
  }
}

export type Play = (t: number, dt: number) => void;
export type Build = (s: Set3D) => Play;

/** A convoy between two points. \`turn\` is when it gives up and goes back. */
export function convoy(s: Set3D, look: FleetLook, count: number, size = 0.27) {
  const rng = seededRandom(count * 7 + 3);
  const ships = Array.from({ length: count }, () => ({ ship: s.ship(look), lag: rng(), up: (rng() - 0.5) * 0.3, z: (rng() - 0.3) * 0.5, size: size * (0.65 + rng() * 0.7) }));
  return (path: (k: number) => [number, number], at: (lag: number) => number) => {
    for (const { ship, lag, up, z, size: own } of ships) {
      const k = at(lag);
      const [x, y] = path(clamp(k, 0, 1));
      const [nx, ny] = path(clamp(k, 0, 1) + 0.02);
      const seen = smoothstep(k, 0, 0.08) * (1 - smoothstep(k, 0.9, 1));
      ship.fly(x, y + up * seen, nx, ny + up * seen, { z, size: own * seen });
    }
  };
}

/** Two homes, one on each side. */
export function pair(s: Set3D, radius = 0.36): [Home, Home] {
  const a = s.home(s.cast.a, radius);
  const b = s.home(s.cast.b, radius);
  return [a, b];
}
export const FAR = 0.98;

/** Station, ark or arsenal that bursts: because of a spark of yours, or all by itself. */
export function burstingStation(s: Set3D, yours = true): Play {
  const home = s.home(s.cast.a, 0.62);
  const station = s.asset('station', s.cast.a);
  const AT = 1.8;
  return (t) => {
    home.put(-0.72, 0.5);
    const whole = t < AT;
    station.put(0.42, -0.14, whole ? 0.62 : 0, t * 0.4);
    // A spark of yours that slips in, or something that has been shaking for a while
    const k = smoothstep(t, 0.3, AT);
    if (whole && yours) s.you(lerp(-0.5, 0.42, k), lerp(-0.85, -0.14, k), 0.55);
    if (whole && !yours) s.glow(0.42, -0.14, 0.2 + k * 0.4, '#FF6A3D', k * (0.7 + Math.sin(t * 37) * 0.4));
    if (t > AT - (yours ? 0.7 : 1.5) && whole) for (let i = 0; i < 2; i++) s.speck(0.42 + (Math.random() - 0.5) * 0.3, -0.14 + (Math.random() - 0.5) * 0.2, Math.random() - 0.5, Math.random() - 0.5, 0.35, 0.03, '#FFD27A');
    s.once('estalla', AT, () => {
      s.boom(0.42, -0.14, 0.3, 'impacto', 1.5);
      s.burst(0.42, -0.14, '#FFB070', 90, 1.4);
      s.burst(0.42, -0.14, css(s.cast.a.color), 40, 1);
      s.stage.shake = 0.8;
    });
    // One thing takes the next with it
    if (!yours)
      [[0.72, -0.34, 0.4], [0.16, -0.36, 0.75], [0.6, 0.12, 1.15]].forEach(([x, y, later], i) =>
        s.once(`otra${i}`, AT + later, () => {
          s.boom(x, y, 0.15, 'impacto', 2);
          s.burst(x, y, '#FFD09A', 50, 1);
          s.stage.shake = 0.5;
        })
      );
    if (!whole) s.glow(0.42, -0.14, 0.7, '#FF8A3D', Math.exp(-(t - AT) * 1.6) * 1.2);
  };
}
