import * as THREE from 'three';
import type { ThreatId } from '../types/simulation';
import { seededRandom } from './noise';

/*
 * What is coming. Drawn around the origin with a radius of about one, so the same body serves the
 * map, where it is a stain among the galaxies, and the last scene, where it fills the sky.
 */

const COLORS: Record<ThreatId, [number, number]> = {
  marea: [0xff2e4d, 0xff9a5a],
  devorador: [0xffa31a, 0xfff0c2],
  silencio: [0xa855f7, 0xe3c8ff],
};

const noiseGlsl = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;
const finish = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };

interface Shared {
  time: { value: number };
  /** 0 whole, 1 scattered: how it ends when it loses. */
  broken: { value: number };
  power: { value: number };
  size: { value: number };
}

/** Thousands of specks that turn, each at its own pace, and stretch towards where they are going. */
function swarm(count: number, kind: ThreatId, u: Shared): THREE.Points {
  const rng = seededRandom(kind.length * 977 + count);
  const at = new Float32Array(count * 3);
  const own = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    let r: number;
    let y: number;
    if (kind === 'devorador') {
      r = 0.5 + rng() ** 1.3 * 0.9;
      y = (rng() - 0.5) * 0.05 * r;
    } else if (kind === 'silencio') {
      const shell = 0.4 + Math.floor(rng() * 4) * 0.2;
      const up = rng() * 2 - 1;
      r = shell * Math.sqrt(1 - up * up);
      y = shell * up;
    } else {
      r = rng() ** 0.7;
      y = (rng() + rng() + rng() - 1.5) * 0.42 * (1.1 - r * 0.6);
    }
    at.set([Math.cos(angle) * r, y, Math.sin(angle) * r], i * 3);
    own.set([rng(), rng(), rng()], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
  geometry.setAttribute('own', new THREE.BufferAttribute(own, 3));
  const [main, light] = COLORS[kind];
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...u, tone: { value: new THREE.Color(main) }, light: { value: new THREE.Color(light) } },
      vertexShader: `
        uniform float time; uniform float broken; uniform float size;
        attribute vec3 own;
        varying float vMix; varying float vFade;
        void main() {
          vec3 p = position;
          float r = length(p.xz);
          float turn = time * ${kind === 'silencio' ? '0.05' : '(0.35 / (0.3 + r))'} * (0.7 + own.x * 0.6);
          float c = cos(turn), s = sin(turn);
          p.xz = mat2(c, -s, s, c) * p.xz;
          ${kind === 'marea' ? 'p += 0.06 * sin(vec3(time * 0.9 + own.x * 40.0, time * 0.7 + own.y * 40.0, time * 0.8 + own.z * 40.0));' : ''}
          ${kind === 'silencio' ? 'p *= 1.0 + 0.05 * sin(time * 0.8 - length(p) * 9.0);' : ''}
          p += normalize(own - 0.5 + p * 0.6) * broken * (0.6 + own.y * 3.4);
          vMix = own.z;
          vFade = (1.0 - smoothstep(0.35, 1.0, broken)) * (0.5 + 0.5 * sin(time * (1.0 + own.y * 2.0) + own.x * 6.28));
          vec4 eye = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * eye;
          // The specks shrink with the body, or from far away they would melt into a blot
          float seen = projectionMatrix[1][1] * length(modelMatrix[0].xyz) / max(0.001, -eye.z);
          gl_PointSize = size * (0.5 + own.y * own.y * 1.8) * clamp(seen / 0.25, 0.3, 2.0);
        }
      `,
      fragmentShader: `
        uniform vec3 tone; uniform vec3 light; uniform float power;
        varying float vMix; varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = pow(max(0.0, 1.0 - d), 1.8) * (0.25 + vFade);
          gl_FragColor = vec4(mix(tone, light, vMix * vMix) * a * power, 1.0);
          ${finish}
        }
      `,
      ...glow,
    })
  );
  points.frustumCulled = false;
  return points;
}

/** The body itself: a cloud for the swarm, a hole for the devourer, rings of nothing for the silence. */
function core(kind: ThreatId, u: Shared): THREE.Mesh[] {
  const [main, light] = COLORS[kind];
  const uniforms = { ...u, tone: { value: new THREE.Color(main) }, light: { value: new THREE.Color(light) } };
  const vertexShader = `
    varying vec3 vLocal; varying vec3 vN; varying vec3 vE;
    void main() {
      vLocal = position;
      vec4 eye = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal); vE = normalize(-eye.xyz);
      gl_Position = projectionMatrix * eye;
    }
  `;
  if (kind === 'devorador') {
    const hole = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 48, 32),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader: `
          uniform vec3 light; uniform float power; uniform float broken;
          varying vec3 vN; varying vec3 vE;
          void main() {
            float edge = pow(1.0 - clamp(dot(vN, vE), 0.0, 1.0), 5.0);
            gl_FragColor = vec4(light * edge * power * 0.8, 1.0 - smoothstep(0.2, 0.9, broken));
            ${finish}
          }
        `,
        transparent: true,
      })
    );
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 1.25, 96, 8).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader,
        fragmentShader: `
          uniform vec3 tone; uniform vec3 light; uniform float time; uniform float power; uniform float broken;
          varying vec3 vLocal;
          ${noiseGlsl}
          void main() {
            float r = length(vLocal.xz);
            float a = atan(vLocal.z, vLocal.x) + time * 0.5 / (0.25 + r);
            float gas = noise(vec3(cos(a) * r * 7.0, sin(a) * r * 7.0, r * 9.0)) * 0.7 + noise(vec3(cos(a) * r * 22.0, sin(a) * r * 22.0, time * 0.2)) * 0.3;
            float body = smoothstep(0.34, 0.4, r) * (1.0 - smoothstep(0.45, 1.25, r));
            vec3 tint = mix(light, tone, smoothstep(0.38, 0.85, r));
            gl_FragColor = vec4(tint * body * (0.2 + gas * 1.1) * power * 0.5 * (1.0 - smoothstep(0.0, 0.8, broken)), 1.0);
            ${finish}
          }
        `,
        side: THREE.DoubleSide,
        ...glow,
      })
    );
    hole.renderOrder = 1;
    return [hole, disc];
  }
  const layers = kind === 'silencio' ? [0.36, 0.66, 1] : [1];
  return layers.map((r, i) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(r, 56, 40),
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, shift: { value: i * 2.1 } },
        vertexShader,
        fragmentShader: `
          uniform vec3 tone; uniform float time; uniform float power; uniform float broken; uniform float shift;
          varying vec3 vLocal; varying vec3 vN; varying vec3 vE;
          ${noiseGlsl}
          void main() {
            float facing = clamp(dot(vN, vE), 0.0, 1.0);
            float gas = noise(vLocal * 3.2 + vec3(time * 0.12, shift, -time * 0.09)) * 0.65 + noise(vLocal * 8.0 - time * 0.16) * 0.35;
            ${
              kind === 'silencio'
                ? 'float light = pow(1.0 - facing, 2.6) * (0.35 + gas) * (0.7 + 0.3 * sin(time * 1.1 - shift * 1.5));'
                : 'float light = pow(facing, 1.7) * smoothstep(0.34, 0.78, gas) * 0.55;'
            }
            gl_FragColor = vec4(tone * light * power * (1.0 - smoothstep(0.0, 0.7, broken)), 1.0);
            ${finish}
          }
        `,
        side: THREE.FrontSide,
        ...glow,
      })
    );
    return mesh;
  });
}

export interface ThreatBody {
  kind: ThreatId;
  group: THREE.Group;
  update(seconds: number, broken?: number): void;
  setPower(power: number): void;
  dispose(): void;
}

export function createThreatBody(kind: ThreatId, pixel: number, power = 1, count = 3600): ThreatBody {
  const u: Shared = { time: { value: 0 }, broken: { value: 0 }, power: { value: power }, size: { value: pixel } };
  const group = new THREE.Group();
  group.add(...core(kind, u), swarm(count, kind, u));
  if (kind === 'devorador') group.rotation.set(0.35, 0, 0.2);
  return {
    kind,
    group,
    update(seconds, broken = 0) {
      u.time.value = seconds;
      u.broken.value = broken;
    },
    setPower(next) {
      u.power.value = next;
    },
    dispose() {
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose();
        (mesh.material as THREE.Material | undefined)?.dispose();
      });
      group.removeFromParent();
    },
  };
}

/** It wakes up in the empty galaxy and heads for the middle of the other three. */
const FROM = new THREE.Vector3(3600, -280, 3600);
const TO = new THREE.Vector3(-60, 120, 160);

export function threatPosition(progress: number, out: THREE.Vector3): THREE.Vector3 {
  const t = Math.min(1, Math.max(0, progress));
  return out.copy(FROM).lerp(TO, t * 0.86).add(new THREE.Vector3(Math.sin(t * 5) * 260, Math.sin(t * 3.2) * 220, Math.cos(t * 4) * 200));
}
