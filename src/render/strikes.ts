import * as THREE from 'three';
import type { StrikeKind } from '../types/simulation';
import { seededRandom } from './noise';

/*
 * What an attack looks like: a ball of fire, shock waves and sparks when it hits, or a shield that
 * lights up when it is stopped. Everything is drawn around the origin with a radius of about one, so
 * the same effect serves the map and the close-up scenes.
 */

const noiseGlsl = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;
const viewVertex = `
  varying vec3 vLocal;
  varying vec3 vNormalView;
  varying vec3 vToEye;
  void main() {
    vLocal = position;
    vec4 eye = modelViewMatrix * vec4(position, 1.0);
    vNormalView = normalize(normalMatrix * normal);
    vToEye = normalize(-eye.xyz);
    gl_Position = projectionMatrix * eye;
  }
`;
const finish = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const ballGeometry = new THREE.SphereGeometry(1, 40, 28);
const ringGeometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
let sparkGeometry: THREE.BufferGeometry | null = null;
for (const g of [ballGeometry, ringGeometry]) g.userData.shared = true;

function getSparkGeometry(): THREE.BufferGeometry {
  if (sparkGeometry) return sparkGeometry;
  const n = 260;
  const rng = seededRandom(909);
  const dir = new Float32Array(n * 3);
  const extra = new Float32Array(n * 2);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize().multiplyScalar(0.35 + rng() ** 2 * 1.5);
    dir.set([v.x, v.y, v.z], i * 3);
    extra.set([0.35 + rng() * 0.65, rng()], i * 2);
  }
  sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute('position', new THREE.BufferAttribute(dir, 3));
  sparkGeometry.setAttribute('extra', new THREE.BufferAttribute(extra, 2));
  sparkGeometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
  sparkGeometry.userData.shared = true;
  return sparkGeometry;
}

const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
};

function fireball(age: { value: number }, color: THREE.Color, power: number): THREE.Mesh {
  return new THREE.Mesh(
    ballGeometry,
    new THREE.ShaderMaterial({
      uniforms: { age, color: { value: color }, power: { value: power } },
      vertexShader: viewVertex,
      fragmentShader: `
        uniform float age;
        uniform float power;
        uniform vec3 color;
        varying vec3 vLocal;
        varying vec3 vNormalView;
        varying vec3 vToEye;
        ${noiseGlsl}
        void main() {
          float facing = clamp(dot(vNormalView, vToEye), 0.0, 1.0);
          float gas = noise(vLocal * 3.0 + age * 2.5) * 0.6 + noise(vLocal * 8.0 - age * 4.0) * 0.4;
          // The fire breaks up from the edges as it cools down
          float body = smoothstep(age * 0.95, age * 0.95 + 0.35, gas) * pow(facing, 0.8);
          float heat = pow(1.0 - age, 2.2);
          vec3 tint = mix(color, vec3(1.0, 0.95, 0.85), clamp(heat * 1.4 * facing, 0.0, 1.0));
          gl_FragColor = vec4(tint * body * (0.3 + heat * 4.2) * power * (1.0 - smoothstep(0.7, 1.0, age)), 1.0);
          ${finish}
        }
      `,
      ...additive,
    })
  );
}

function shockRing(age: { value: number }, color: THREE.Color, width: number, power: number): THREE.Mesh {
  return new THREE.Mesh(
    ringGeometry,
    new THREE.ShaderMaterial({
      uniforms: { age, color: { value: color }, width: { value: width }, power: { value: power } },
      vertexShader: `varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float age;
        uniform vec3 color;
        uniform float width;
        uniform float power;
        varying vec2 vAt;
        void main() {
          float r = length(vAt);
          float front = 1.0 - pow(1.0 - age, 2.6);
          float d = r - front * 0.96;
          float wave = exp(-d * d / (width * width)) + 0.12 * exp(-max(0.0, -d) * 7.0) * step(d, 0.0);
          float light = wave * pow(1.0 - age, 1.6) * (1.0 - smoothstep(0.96, 1.0, r));
          gl_FragColor = vec4(mix(color, vec3(1.0), 0.35) * light * 1.6 * power, 1.0);
          ${finish}
        }
      `,
      side: THREE.DoubleSide,
      ...additive,
    })
  );
}

function sparks(age: { value: number }, color: THREE.Color, size: { value: number }, power: number): THREE.Points {
  const points = new THREE.Points(
    getSparkGeometry(),
    new THREE.ShaderMaterial({
      uniforms: { age, color: { value: color }, size, power: { value: power } },
      vertexShader: `
        uniform float age;
        uniform float size;
        attribute vec2 extra;
        varying float vLife;
        varying float vMix;
        void main() {
          float t = clamp(age / extra.x, 0.0, 1.0);
          vLife = 1.0 - t;
          vMix = extra.y;
          vec4 eye = modelViewMatrix * vec4(position * (1.0 - pow(1.0 - t, 2.4)) * 1.6, 1.0);
          gl_Position = projectionMatrix * eye;
          gl_PointSize = size * (0.5 + extra.y) * (0.35 + vLife);
        }
      `,
      fragmentShader: `
        uniform vec3 color;
        uniform float power;
        varying float vLife;
        varying float vMix;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float light = pow(max(0.0, 1.0 - d), 1.6) * vLife * vLife;
          gl_FragColor = vec4(mix(color, vec3(1.0, 0.92, 0.75), vMix * 0.7) * light * 5.0 * power, 1.0);
          ${finish}
        }
      `,
      ...additive,
    })
  );
  points.frustumCulled = false;
  return points;
}

function shield(age: { value: number }, color: THREE.Color, hit: THREE.Vector3): THREE.Mesh {
  return new THREE.Mesh(
    ballGeometry,
    new THREE.ShaderMaterial({
      uniforms: { age, color: { value: color }, hit: { value: hit } },
      vertexShader: viewVertex,
      fragmentShader: `
        uniform float age;
        uniform vec3 color;
        uniform vec3 hit;
        varying vec3 vLocal;
        varying vec3 vNormalView;
        varying vec3 vToEye;
        float cell(vec2 p) {
          // Distance to the edge of a honeycomb
          p.x *= 1.1547;
          p.y += mod(floor(p.x), 2.0) * 0.5;
          p = abs(fract(p) - 0.5);
          return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0);
        }
        void main() {
          float edge = pow(1.0 - clamp(abs(dot(vNormalView, vToEye)), 0.0, 1.0), 2.2);
          float away = acos(clamp(dot(normalize(vLocal), hit), -1.0, 1.0));
          vec2 grid = vec2(atan(vLocal.z, vLocal.x) * 5.0, vLocal.y * 9.0);
          float lines = 1.0 - smoothstep(0.03, 0.12, cell(grid));
          float front = age * 4.2;
          float wave = exp(-pow((away - front) * 2.6, 2.0)) + 0.5 * exp(-away * 3.0) * (1.0 - age);
          float light = (lines * 0.9 + 0.18) * wave + edge * (1.0 - age) * 0.8;
          gl_FragColor = vec4(mix(color, vec3(1.0), wave * 0.4) * light * 2.4 * (1.0 - smoothstep(0.75, 1.0, age)), 1.0);
          ${finish}
        }
      `,
      side: THREE.DoubleSide,
      ...additive,
    })
  );
}

export interface StrikeEffect {
  group: THREE.Group;
  /** Moves the effect on; returns false once it is over. */
  update(seconds: number): boolean;
  dispose(): void;
}

const FIRE: Record<StrikeKind, number> = { impacto: 0xff7a2e, defensa: 0xff7a2e, asteroide: 0xc99a6b, amenaza: 0xff2f6a, milagro: 0xffe9a8 };
const DURATION: Record<StrikeKind, number> = { impacto: 5, defensa: 3.6, asteroide: 3.4, amenaza: 5.5, milagro: 3.2 };

/**
 * Builds an effect around the origin. `from` is the direction the projectile came from, `pixel` the
 * size of the sparks on screen and `power` how bright it is.
 */
export function createStrikeEffect(
  kind: StrikeKind,
  defender: THREE.ColorRepresentation,
  from: THREE.Vector3,
  pixel = 9,
  power = 1
): StrikeEffect {
  const group = new THREE.Group();
  const age = { value: 0 };
  const fire = new THREE.Color(FIRE[kind]);
  const hit = from.clone().normalize();
  const blast = new THREE.Group();
  const ball = fireball(age, fire, power);
  const spread = sparks(age, fire, { value: pixel }, power);
  blast.add(ball, spread);
  group.add(blast);
  const rings: THREE.Mesh[] = [];
  let dome: THREE.Mesh | null = null;

  if (kind === 'defensa') {
    dome = shield(age, new THREE.Color(defender), hit);
    dome.scale.setScalar(1.2);
    group.add(dome);
    // The projectile breaks against the shield, outside
    blast.position.copy(hit).multiplyScalar(1.25);
    blast.scale.setScalar(0.45);
  } else {
    for (let i = 0; i < (kind === 'asteroide' ? 1 : 2); i++) {
      const ring = shockRing(age, i === 0 ? fire : new THREE.Color(0xbfe4ff), i === 0 ? 0.05 : 0.025, power);
      ring.rotation.set(i * 0.9, 0, i * 0.5);
      ring.scale.setScalar(i === 0 ? 3.4 : 2.5);
      rings.push(ring);
      group.add(ring);
    }
  }

  const life = DURATION[kind];
  return {
    group,
    update(seconds) {
      const t = Math.min(1, seconds / life);
      age.value = t;
      ball.scale.setScalar(0.25 + (1 - (1 - t) ** 3) * (kind === 'asteroide' ? 0.6 : 1));
      return t < 1;
    },
    dispose() {
      group.traverse((o) => ((o as THREE.Mesh).material as THREE.Material | undefined)?.dispose());
      group.removeFromParent();
    },
  };
}
