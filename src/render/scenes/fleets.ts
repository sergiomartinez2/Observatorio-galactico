import * as THREE from 'three';
import type { Style } from '../models/materials';
import { InstancedRig } from '../instancedRig';
import { seededRandom } from '../noise';
import { buildDetailedVesselRig, flameClock } from '../vesselMeshBuilder3D';

/** The fleets of the civilizations, seen from behind, and the beam each of them fires. */

const PER_FLEET = 24;
/** Length of the models. */
const LONG = 36;

/** Whose ships they are: it decides their colour and their shape. */
export interface FleetLook {
  color: number;
  style: Style;
}

export interface Fleets {
  /** `fight` is how much they are firing and `fallen` how much of each one is gone, all 0..1. */
  update(elapsed: number, fight: number, fallen: (index: number) => number): void;
  dispose(): void;
}

export function createFleets(scene: THREE.Scene, looks: FleetLook[], enemy: THREE.Vector3, options: { spread?: number; low?: number; beams?: boolean } = {}): Fleets {
  const { spread = 13, low = -3.5, beams = true } = options;
  const rng = seededRandom(31);
  // Where a ship bursts
  const flashes = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vAt; void main() { float d = length(vAt); gl_FragColor = vec4(vec3(1.0, 0.55, 0.2) * pow(max(0.0, 1.0 - d), 2.4) * 1.3 + vec3(1.0, 0.9, 0.7) * pow(max(0.0, 1.0 - d * 2.4), 1.5) * 2.2, 1.0);
        #include <colorspace_fragment>
      }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    PER_FLEET * Math.max(1, looks.length)
  );
  flashes.frustumCulled = false;
  scene.add(flashes);
  const fleets = looks.map(({ color, style }, i) => {
    const rig = new InstancedRig(buildDetailedVesselRig('colony', color, `flota-${i}`, 'galaxy', style), PER_FLEET);
    scene.add(rig.group);
    const side = looks.length === 1 ? 0 : i - (looks.length - 1) / 2;
    const ships = Array.from({ length: PER_FLEET }, () => ({
      at: new THREE.Vector3(side * spread + (rng() - 0.5) * 11, low + (rng() - 0.5) * 6 + Math.abs(side) * 1.5, rng() * 15 - 1),
      sway: rng() * 6.28,
      lead: rng(),
      size: (1.5 + rng() ** 3 * 4.2) / LONG,
      dies: rng(),
    }));
    // All of them fire as one
    const from = new THREE.Vector3(side * spread, low + 1, 0);
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.18, from.distanceTo(enemy), 20, 1, true).rotateX(Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: { color: { value: new THREE.Color(color) }, power: { value: 0 }, time: { value: 0 } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vE;
          void main() { vUv = uv; vec4 eye = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-eye.xyz); gl_Position = projectionMatrix * eye; }`,
        fragmentShader: `uniform vec3 color; uniform float power; uniform float time; varying vec2 vUv; varying vec3 vN; varying vec3 vE;
          void main() {
            float middle = pow(clamp(abs(dot(vN, vE)), 0.0, 1.0), 2.5);
            float pulse = 0.75 + 0.25 * sin(vUv.y * 90.0 - time * 34.0);
            gl_FragColor = vec4(mix(color, vec3(1.0), middle * 0.55) * middle * pulse * power, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
    );
    beam.position.copy(from).lerp(enemy, 0.5);
    beam.lookAt(enemy);
    beam.visible = beams;
    scene.add(beam);
    return { rig, ships, beam };
  });

  const matrix = new THREE.Matrix4();
  const spin = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const place = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const roll = new THREE.Quaternion();
  const ahead = new THREE.Vector3(0, 0, 1);
  const flat = new THREE.Quaternion();
  let before = 0;
  const { smoothstep } = THREE.MathUtils;

  return {
    update(elapsed, fight, fallen) {
      const dt = THREE.MathUtils.clamp(elapsed - before, 0, 0.1);
      before = elapsed;
      flameClock.value += dt;
      let burning = 0;
      fleets.forEach((f, i) => {
        const out = fallen(i);
        const u = (f.beam.material as THREE.ShaderMaterial).uniforms;
        u.time.value = elapsed;
        u.power.value = 2.4 * fight * (1 - out) * (0.85 + 0.15 * Math.sin(elapsed * 31 + i));
        f.rig.spin(dt);
        f.ships.forEach((ship, k) => {
          const arrive = smoothstep(elapsed, ship.lead * 1.4, 2.6 + ship.lead * 1.2);
          // They go out one after another, not all at once
          const gone = smoothstep(out, ship.dies * 0.8, ship.dies * 0.8 + 0.2);
          place.copy(ship.at);
          place.z += (1 - arrive) * 46 + gone * 5;
          place.x += Math.sin(elapsed * 0.8 + ship.sway) * 0.35 + (ship.dies - 0.5) * gone * 9;
          place.y += Math.cos(elapsed * 0.7 + ship.sway) * 0.3 - gone * ship.dies * 9;
          spin.setFromRotationMatrix(matrix.lookAt(enemy, place, up));
          // They lean as they sway, and tumble when they are hit
          spin.multiply(roll.setFromAxisAngle(ahead, Math.cos(elapsed * 0.8 + ship.sway) * 0.16 + gone * (ship.dies - 0.5) * 9));
          scale.setScalar(Math.max(0.00001, ship.size * (1 - smoothstep(gone, 0.45, 0.8))));
          f.rig.set(k, matrix.compose(place, spin, scale));
          const fire = Math.sin(Math.PI * gone);
          if (fire > 0.02) flashes.setMatrixAt(burning++, matrix.compose(place, flat, scale.setScalar(ship.size * LONG * 0.5 * fire)));
        });
        f.rig.done();
      });
      flashes.count = burning;
      flashes.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      flashes.dispose();
      for (const f of fleets) {
        f.rig.dispose();
        f.beam.geometry.dispose();
        (f.beam.material as THREE.Material).dispose();
      }
    },
  };
}
