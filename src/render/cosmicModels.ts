import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Stars, pulsars and black holes, drawn by formulas instead of pictures. */

const glslNoise = `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
    return v;
  }
`;

/** Shared clock for everything that boils or spins here. */
export const cosmicClock = { value: 0 };

/** Boiling surface of a star, with darker spots and dimmer edges. */
export function createStarSurface(radius: number, color: THREE.ColorRepresentation): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 64, 48),
    new THREE.ShaderMaterial({
      uniforms: { time: cosmicClock, color: { value: new THREE.Color(color) } },
      vertexShader: `
        varying vec3 vLocal;
        varying vec3 vNormalView;
        varying vec3 vToEye;
        void main() {
          vLocal = normalize(position);
          vec4 eye = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vToEye = normalize(-eye.xyz);
          gl_Position = projectionMatrix * eye;
        }
      `,
      fragmentShader: `
        uniform float time;
        uniform vec3 color;
        varying vec3 vLocal;
        varying vec3 vNormalView;
        varying vec3 vToEye;
        ${glslNoise}
        void main() {
          float t = time * 0.05;
          vec3 p = vLocal * 5.0;
          float flow = fbm(p + vec3(t, -t * 0.7, t * 0.4));
          float grains = fbm(vLocal * 22.0 + flow * 3.0 + vec3(0.0, t * 2.0, 0.0));
          float spots = smoothstep(0.34, 0.2, fbm(vLocal * 2.6 + vec3(t * 0.3)));
          float facing = clamp(dot(vNormalView, vToEye), 0.0, 1.0);
          float limb = 0.42 + 0.58 * pow(facing, 0.55);
          float heat = (0.55 + grains * 0.95 + flow * 0.45) * (1.0 - spots * 0.75) * limb;
          vec3 tint = mix(color * color, mix(color, vec3(1.0), 0.35), clamp(heat * 0.75, 0.0, 1.0));
          gl_FragColor = vec4(tint * heat * 1.05, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
}

/** Cone of light that fades with the distance. */
export function createBeam(radius: number, length: number, color: THREE.ColorRepresentation, power: number): THREE.Mesh {
  const g = new THREE.ConeGeometry(radius, length, 28, 1, true);
  g.rotateX(Math.PI).translate(0, length / 2, 0);
  return new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: { time: cosmicClock, color: { value: new THREE.Color(color) }, power: { value: power }, size: { value: length } },
      vertexShader: `
        uniform float size;
        varying float vAlong;
        varying vec3 vNormalView;
        varying vec3 vToEye;
        void main() {
          vAlong = position.y / size;
          vec4 eye = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vToEye = normalize(-eye.xyz);
          gl_Position = projectionMatrix * eye;
        }
      `,
      fragmentShader: `
        uniform float time;
        uniform vec3 color;
        uniform float power;
        varying float vAlong;
        varying vec3 vNormalView;
        varying vec3 vToEye;
        void main() {
          float along = clamp(vAlong, 0.0, 1.0);
          float facing = clamp(abs(dot(vNormalView, vToEye)), 0.0, 1.0);
          float waves = 0.85 + 0.15 * sin(along * 60.0 - time * 14.0);
          float light = pow(1.0 - along, 2.0) * pow(facing, 1.5) * waves * power;
          gl_FragColor = vec4(mix(color, vec3(1.0), pow(1.0 - along, 8.0)) * light, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
}

/** Lines of the magnetic field that leave one pole and return by the other. */
export function createMagneticField(radius: number, color: THREE.ColorRepresentation): THREE.Mesh {
  const loops: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 8; k++) {
    const turn = (k / 8) * Math.PI * 2;
    for (const size of [2.4, 3.9]) {
      const points: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) {
        const a = 0.24 + (i / 24) * (Math.PI - 0.48);
        const r = radius * size * Math.sin(a) ** 2;
        points.push(new THREE.Vector3(Math.sin(a) * r * Math.cos(turn), Math.cos(a) * r, Math.sin(a) * r * Math.sin(turn)));
      }
      loops.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, radius * 0.02, 5));
    }
  }
  const merged = mergeGeometries(loops);
  for (const g of loops) g.dispose();
  return new THREE.Mesh(
    merged,
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
}

/**
 * Black hole seen as light really travels near it. Every pixel follows its own ray, bends it with the
 * hole's gravity and collects the light of the hot disc, so the far side of the disc shows above and
 * below the shadow. Mesh units: the event horizon has the given radius.
 */
export function createBlackHole(horizon: number, discRadius: number, steps: number): THREE.Mesh {
  const outer = discRadius / horizon;
  const bound = outer * 1.12;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(bound * horizon, 32, 24),
    new THREE.ShaderMaterial({
      defines: { STEPS: steps },
      uniforms: {
        time: cosmicClock,
        horizon: { value: horizon },
        outer: { value: outer },
        bound: { value: bound },
        eye: { value: new THREE.Vector3() },
      },
      vertexShader: `
        varying vec3 vLocal;
        void main() {
          vLocal = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        uniform float horizon;
        uniform float outer;
        uniform float bound;
        uniform vec3 eye;
        varying vec3 vLocal;
        ${glslNoise}

        vec4 disc(vec3 hit, vec3 ray) {
          float r = length(hit.xz);
          float inner = 1.7;
          if (r < inner || r > outer) return vec4(0.0);
          float t = (r - inner) / (outer - inner);
          // Closer gas turns faster, which winds the clouds into spirals
          float turn = atan(hit.z, hit.x) + time * 1.9 / pow(r, 1.5);
          vec3 at = vec3(cos(turn) * r, sin(turn) * r, r * 2.2);
          float gas = fbm(at * vec3(0.9, 0.9, 1.7));
          float fine = noise(vec3(cos(turn), sin(turn), r * 5.0) * vec3(3.0, 3.0, 1.0));
          float density = smoothstep(0.0, 0.05, t) * pow(1.0 - t, 1.5) * smoothstep(0.22, 0.75, gas * 0.8 + fine * 0.35);
          vec3 heat = mix(vec3(1.0, 0.88, 0.7), vec3(1.0, 0.42, 0.12), smoothstep(0.0, 0.4, t));
          heat = mix(heat, vec3(0.55, 0.1, 0.05), smoothstep(0.4, 1.0, t));
          // Gas that comes towards us shines brighter than gas that moves away
          vec3 flow = normalize(vec3(hit.z, 0.0, -hit.x));
          float beaming = min(2.6, pow(1.0 + 0.5 * dot(flow, -ray) / sqrt(max(r, 1.0)), 3.0));
          return vec4(heat * beaming * (0.95 / (0.5 + t * 2.2)), clamp(density * 1.35, 0.0, 1.0));
        }

        void main() {
          vec3 from = eye / horizon;
          vec3 ray = normalize(vLocal / horizon - from);
          // Jump to the edge of the region where gravity matters
          float b = dot(from, ray);
          float gapSq = b * b - (dot(from, from) - bound * bound);
          if (gapSq < 0.0) discard;
          vec3 p = from + ray * max(0.0, -b - sqrt(gapSq));
          vec3 v = ray;
          float spin = dot(cross(p, v), cross(p, v));
          vec3 light = vec3(0.0);
          float seen = 1.0;
          float shadow = 0.0;
          for (int i = 0; i < STEPS; i++) {
            float r = length(p);
            if (r < 1.0) { shadow = 1.0; break; }
            if (r > bound * 1.02 && dot(p, v) > 0.0) break;
            float dt = clamp((r - 0.9) * 0.16, 0.03, bound * 0.09);
            vec3 before = p;
            v += -1.5 * spin * p / pow(r, 5.0) * dt;
            p += v * dt;
            if (before.y * p.y < 0.0) {
              vec3 hit = mix(before, p, before.y / (before.y - p.y));
              vec4 gas = disc(hit, normalize(v));
              light += gas.rgb * gas.a * seen;
              seen *= 1.0 - gas.a;
              if (seen < 0.02) break;
            }
          }
          float cover = max(1.0 - seen, shadow);
          if (cover < 0.004) discard;
          gl_FragColor = vec4(light, cover);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.a = cover;
        }
      `,
      transparent: true,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      side: THREE.BackSide,
    })
  );
  const material = mesh.material as THREE.ShaderMaterial;
  mesh.onBeforeRender = (_r, _s, camera) => {
    mesh.worldToLocal((material.uniforms.eye.value as THREE.Vector3).setFromMatrixPosition(camera.matrixWorld));
  };
  return mesh;
}
