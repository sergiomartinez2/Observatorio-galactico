import * as THREE from 'three';
import { createBeing, createCrowd } from '../models/beings';
import { box, Kit, pipe, ring, tube } from '../models/kit';
import { createFinishes, type Finish, type Style } from '../models/materials';
import { seededRandom } from '../noise';
import type { Studio } from '../studio';

/** Council chamber: the ruler speaks to rows of delegates in front of a great window. */

/** Hologram of the home world: thin lines of light that sweep over a ball. */
function createHologram(color: number, clock: { value: number }): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(1.9, 64, 48),
    new THREE.ShaderMaterial({
      uniforms: { time: clock, color: { value: new THREE.Color(color) } },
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
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 x) {
          vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        void main() {
          float land = noise(vLocal * 2.6 + 3.0) * 0.6 + noise(vLocal * 6.0) * 0.3 + noise(vLocal * 14.0) * 0.1;
          float coast = 1.0 - smoothstep(0.0, 0.03, abs(land - 0.52));
          float scan = 0.55 + 0.45 * sin(vLocal.y * 130.0 + time * 3.0);
          float sweep = smoothstep(0.12, 0.0, abs(vLocal.y - sin(time * 0.9))) * 0.7;
          float edge = pow(1.0 - clamp(abs(dot(vNormalView, vToEye)), 0.0, 1.0), 2.4);
          float light = (step(0.52, land) * 0.22 + coast * 1.1) * scan + edge * 1.3 + sweep * 0.35;
          gl_FragColor = vec4(color * light, 1.0);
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

/** Curved step for the audience, open towards the speaker. */
function tier(inner: number, outer: number, height: number, start: number, sweep: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, start, start + sweep, false);
  shape.absarc(0, 0, inner, start + sweep, start, true);
  return new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 64 }).rotateX(Math.PI / 2).translate(0, height, 0);
}

export function buildSpeechScene(studio: Studio, style: Style, accent: number, duration: number): (elapsed: number, dt: number) => void {
  const { scene, camera } = studio;
  const clock = { value: 0 };
  // Indoors: the star outside only grazes the hall and the lamps do the work
  studio.sun.intensity = 0.5;
  scene.environmentIntensity = 0.45;
  const finishes = createFinishes(accent, style, true) as Record<Finish, THREE.Material>;
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];

  // Polished floor with inlaid rings of light
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(24, 24, 0.4, 96).translate(0, -0.2, 0),
    new THREE.MeshStandardMaterial({ color: 0x0d121d, roughness: 0.3, metalness: 0.6, envMapIntensity: 0.35 })
  );
  scene.add(floor);

  const hall = new Kit(3.2);
  hall.add('dark', tube(3.9, 4.4, 0.3, 96), { at: [0, 0.15, 0], turn: up });
  hall.add('hull', tube(3.3, 3.7, 0.3, 96), { at: [0, 0.42, 0], turn: up });
  hall.add('glow', ring(3.92, 0.025, 8, 128), { at: [0, 0.31, 0], turn: up });
  hall.add('glow', ring(3.32, 0.018, 8, 128), { at: [0, 0.575, 0], turn: up });
  for (const r of [5.6, 7.2]) hall.add('glow', ring(r, 0.015, 6, 128), { at: [0, 0.012, 0], turn: up });

  // Lectern, except for those who are too low to be seen behind one
  if (style !== 'industrial') {
    hall.add('dark', box(0.9, 0.12, 0.6), { at: [0, 0.62, 1.55] });
    hall.add('hull', box(0.3, 0.85, 0.22), { at: [0, 1.05, 1.55], turn: [0.1, 0, 0] });
    hall.add('dark', box(1.05, 0.07, 0.5), { at: [0, 1.5, 1.58], turn: [0.32, 0, 0] });
    hall.add('glow', box(1.0, 0.02, 0.02), { at: [0, 1.42, 1.83] });
  }

  // Stands for the audience
  const start = Math.PI * 0.12;
  const sweep = Math.PI * 0.76;
  for (let row = 0; row < 4; row++) {
    const inner = 8 + row * 2.4;
    const height = 0.5 + row * 0.75;
    hall.add('dark', tier(inner, inner + 2.4, height, start, sweep));
    hall.add('glow', new THREE.TorusGeometry(inner, 0.018, 6, 96, sweep).rotateX(Math.PI / 2).rotateY(-start), { at: [0, height + 0.01, 0] });
  }

  // Ribs that rise and meet over the speaker, and the great window between them
  for (let i = -4; i <= 4; i++) {
    const a = i * 0.27;
    const x = Math.sin(a);
    const z = -Math.cos(a);
    hall.add('hull', pipe([[x * 15, 0, z * 13], [x * 15.4, 7, z * 13.4], [x * 11, 12.5, z * 9.5], [x * 2, 14.6, z * 1.5]], 0.34, 40));
    hall.add('glow', pipe([[x * 14.6, 0.2, z * 12.6], [x * 15, 7, z * 13], [x * 10.7, 12.1, z * 9.2]], 0.04, 40));
    if (i % 2 === 0) {
      hall.add('paint', box(1.1, 5.6, 0.05), { at: [x * 13.6, 6.2, z * 11.6], turn: [0, -a, 0] });
      hall.add('glow', ring(0.3, 0.03, 8, 40), { at: [x * 13.5, 7.4, z * 11.5], turn: [0, -a, 0] });
    }
  }
  const built = hall.build(finishes);
  built.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = !(o.material as THREE.MeshStandardMaterial).transparent;
  });
  floor.receiveShadow = true;
  scene.add(built);

  const hologram = createHologram(accent, clock);
  hologram.position.set(0, 5.5, -4.2);
  scene.add(hologram);
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.018, 8, 128), finishes.glow);
  orbit.position.copy(hologram.position);
  orbit.rotation.x = 1.25;
  scene.add(orbit);

  // The speaker is one of them, and so is the audience
  const size = { cientifica: 1.75, industrial: 2.7, cautelosa: 1.8 }[style];
  const speaker = createBeing(style, accent);
  speaker.group.scale.setScalar(size);
  const stage = style === 'cientifica' ? 1.05 : 0.57;
  speaker.group.position.set(0, stage, style === 'industrial' ? 0.3 : 0.75);
  speaker.group.traverse((o) => {
    o.castShadow = o.receiveShadow = true;
  });
  scene.add(speaker.group);

  const rng = seededRandom(3105);
  const places: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  for (let row = 0; row < 4; row++) {
    const radius = 9.4 + row * 2.4;
    const count = 13 + row * 4;
    for (let k = 0; k < count; k++) {
      const a = start + 0.09 + (k / (count - 1)) * (sweep - 0.18) + (rng() - 0.5) * 0.03;
      dummy.position.set(Math.cos(a) * radius, 0.5 + row * 0.75 + (style === 'cientifica' ? 0.45 : 0), Math.sin(a) * radius);
      dummy.lookAt(0, dummy.position.y, 0);
      dummy.scale.setScalar((style === 'industrial' ? 1.25 : 1.45) * (0.92 + rng() * 0.16));
      dummy.updateMatrix();
      places.push(dummy.matrix.clone());
    }
  }
  const model = createBeing(style, accent);
  model.animate(1.2, 0.05);
  const crowd = createCrowd(model, places);
  scene.add(crowd);

  // Warm light on the speaker, the owner's colour from behind
  const spot = new THREE.SpotLight(0xffe9cc, 1100, 40, 0.34, 0.7, 2);
  spot.position.set(4.5, 13, 8);
  spot.target.position.set(0, 1.6, 0.4);
  spot.castShadow = true;
  spot.shadow.mapSize.set(1024, 1024);
  spot.shadow.bias = -0.0004;
  scene.add(spot, spot.target);
  const back = new THREE.PointLight(accent, 60, 22, 2);
  back.position.set(0, 5, -4);
  scene.add(back);

  camera.position.set(9.5, 8.6, 15.5);
  const look = new THREE.Vector3(0, 2.6, -0.4);
  return (elapsed, dt) => {
    clock.value = elapsed;
    hologram.rotation.y += dt * 0.3;
    orbit.rotation.z += dt * 0.4;
    speaker.animate(elapsed, 0.85);
    speaker.group.rotation.y = Math.sin(elapsed * 0.7) * 0.16;
    crowd.position.y = Math.sin(elapsed * 1.1) * 0.012;

    const t = THREE.MathUtils.smootherstep(elapsed / duration, 0, 1);
    camera.position.set(
      THREE.MathUtils.lerp(9.5, -3.1, t),
      THREE.MathUtils.lerp(8.6, 2.3, t),
      THREE.MathUtils.lerp(15.5, 6.4, t)
    );
    look.y = THREE.MathUtils.lerp(3.2, 2.35, t);
    camera.lookAt(look);
  };
}
