import * as THREE from 'three';
import type { ThreatId } from '../../types/simulation';
import { InstancedRig } from '../instancedRig';
import type { Style } from '../models/materials';
import { seededRandom } from '../noise';
import type { Studio } from '../studio';
import { createStrikeEffect } from '../strikes';
import { createThreatBody } from '../threat';
import { buildDetailedVesselRig, flameClock } from '../vesselMeshBuilder3D';
import { THREAT_LIGHT } from './finalScene';
import type { FleetLook } from './fleets';
import { createWorld } from './world';

/** The short scenes of a guardian game: what wakes up, what falls, who joins and who finds out. */

export interface ShortScene {
  update: (elapsed: number, dt: number) => void;
  dispose: () => void;
}

const { smoothstep, lerp } = THREE.MathUtils;

/** Something opens its eyes in the galaxy where nobody lives. */
export function buildAwakening(studio: Studio, threat: ThreatId, duration: number): ShortScene {
  const { scene, camera, sun } = studio;
  sun.intensity = 0.4;
  scene.environmentIntensity = 0.15;
  const light = THREAT_LIGHT[threat];
  const body = createThreatBody(threat, 9, 0, 6500);
  scene.add(body.group);
  // Stars that go out as it takes them
  const rng = seededRandom(5);
  const n = 900;
  const at = new Float32Array(n * 3);
  const own = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2;
    const r = 9 + rng() ** 0.6 * 60;
    at.set([Math.cos(a) * r, (rng() - 0.5) * 9, Math.sin(a) * r], i * 3);
    own[i] = rng();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
  geometry.setAttribute('own', new THREE.BufferAttribute(own, 1));
  const eaten = { value: 0 };
  const stars = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { eaten },
      vertexShader: `attribute float own; uniform float eaten; varying float vLight;
        void main() {
          float r = length(position.xz);
          vec3 p = position * (1.0 - 0.55 * smoothstep(r - 9.0, r + 2.0, eaten));
          vLight = 1.0 - smoothstep(r - 6.0, r, eaten);
          vec4 eye = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * eye;
          gl_PointSize = (2.0 + own * 7.0) * 42.0 / max(8.0, -eye.z);
        }`,
      fragmentShader: `varying float vLight; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * pow(max(0.0, 1.0 - d), 2.0) * vLight * 1.5, 1.0); }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  stars.frustumCulled = false;
  scene.add(stars);

  return {
    update(t) {
      const wake = smoothstep(t, 2.1, 4.6);
      const open = smoothstep(t, 2.9, 3.3);
      body.group.scale.setScalar(2 + wake * 9 + Math.max(0, t - 5) * 1.6);
      body.update(t * (0.4 + wake * 1.4));
      body.setPower(light * (wake * 1.1 + open * (1 - smoothstep(t, 3.3, 4.4)) * 1.8));
      eaten.value = smoothstep(t, 2.6, duration) * 62;
      // Close at first, in the dark; then back, when it is seen whole
      const back = smoothstep(t, 2.8, 5.2);
      const a = 0.5 + t * 0.06;
      const r = lerp(17, 46, back);
      camera.position.set(Math.sin(a) * r, lerp(3, 17, back), Math.cos(a) * r);
      const shake = open * (1 - smoothstep(t, 3.4, 5)) * 0.4;
      camera.position.x += Math.sin(t * 61) * shake;
      camera.position.y += Math.sin(t * 73) * shake;
      camera.lookAt(0, 0, 0);
      studio.renderer.toneMappingExposure = smoothstep(t, 0, 1.2) * (1 - smoothstep(t, duration - 0.7, duration) * 0.9);
    },
    dispose() {
      body.dispose();
      geometry.dispose();
    },
  };
}

/** It reaches a world and covers its sky. */
export function buildRaid(studio: Studio, threat: ThreatId, style: Style, accent: number, duration: number): ShortScene {
  const { scene, camera, sun } = studio;
  scene.environmentIntensity = 0.4;
  sun.position.set(-34, 14, 24);
  sun.intensity = 3;
  const R = 9;
  const world = createWorld(scene, sun.position, R, style, accent);
  const light = THREAT_LIGHT[threat];
  const body = createThreatBody(threat, 8, light, 5200);
  scene.add(body.group);
  const red = new THREE.PointLight(new THREE.Color(threat === 'marea' ? 0xff2e4d : threat === 'devorador' ? 0xffa31a : 0xa855f7), 0, 90, 1.1);
  scene.add(red);
  const hits = [
    { at: 3.5, dir: new THREE.Vector3(0.5, 0.45, 0.74) },
    { at: 4.2, dir: new THREE.Vector3(0.1, 0.1, 0.99) },
    { at: 4.8, dir: new THREE.Vector3(0.72, -0.1, 0.68) },
    { at: 5.3, dir: new THREE.Vector3(0.35, -0.42, 0.84) },
  ].map(({ at, dir }) => {
    const effect = createStrikeEffect('amenaza', accent, dir, 16, 0.9);
    dir.normalize();
    effect.group.position.copy(dir).multiplyScalar(R);
    effect.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    effect.group.scale.setScalar(2.1);
    effect.group.visible = false;
    world.group.add(effect.group);
    return { at, effect };
  });

  return {
    update(t, dt) {
      world.group.rotation.y += dt * 0.03;
      const come = smoothstep(t, 0.2, 3.6);
      body.group.position.set(lerp(70, 17, come), lerp(34, 9, come), lerp(-90, -21, come));
      body.group.scale.setScalar(lerp(10, 21, come));
      body.update(t * 1.3);
      body.setPower(light * (0.7 + come * 0.5));
      red.position.copy(body.group.position).multiplyScalar(0.7);
      red.position.z += 14;
      red.intensity = come * 900;
      // The day goes away
      sun.intensity = 3 * (1 - come * 0.82);
      let shake = 0;
      for (const h of hits) {
        const age = t - h.at;
        h.effect.group.visible = age >= 0 && h.effect.update(age);
        if (age >= 0) shake += Math.exp(-age * 3.5) * 0.28;
      }
      const a = -0.25 + t * 0.045;
      camera.position.set(Math.sin(a) * 27 + Math.sin(t * 59) * shake, 2.5 + t * 0.35 + Math.sin(t * 71) * shake, Math.cos(a) * 27);
      camera.lookAt(2.5, 1.5, 0);
      studio.renderer.toneMappingExposure = smoothstep(t, 0, 0.5) * (1 - smoothstep(t, duration - 0.5, duration) * 0.9);
    },
    dispose() {
      world.dispose();
      body.dispose();
      for (const h of hits) h.effect.dispose();
    },
  };
}

/** It speaks: nothing else can be seen. */
export function buildVoice(studio: Studio, threat: ThreatId, duration: number): ShortScene {
  const { scene, camera, sun } = studio;
  sun.intensity = 0.3;
  scene.environmentIntensity = 0.1;
  const light = THREAT_LIGHT[threat];
  const body = createThreatBody(threat, 11, light, 6500);
  scene.add(body.group);
  return {
    update(t) {
      // Each word shakes it
      const talk = smoothstep(t, 1.1, 1.6) * (1 - smoothstep(t, duration - 1.4, duration - 0.6));
      const word = Math.max(0, Math.sin(t * 5.1)) * Math.max(0, Math.sin(t * 1.7 + 0.6)) * talk;
      body.group.scale.setScalar(13 * (1 + word * 0.11));
      body.update(t * 0.8 + word * 0.2, word * 0.025);
      body.setPower(light * (0.55 + word * 1.5));
      const near = smoothstep(t, 0, duration);
      camera.position.set(Math.sin(t * 0.2) * 3, lerp(6, 3, near), lerp(40, 23, near));
      camera.lookAt(0, 0, 0);
      studio.renderer.toneMappingExposure = smoothstep(t, 0, 0.8) * (1 - smoothstep(t, duration - 0.6, duration) * 0.9);
    },
    dispose: () => body.dispose(),
  };
}

/** Fleets that used to aim at each other turn round and fly together. */
export function buildAlliance(studio: Studio, looks: FleetLook[], duration: number): ShortScene {
  const { scene, camera, sun } = studio;
  scene.environmentIntensity = 0.55;
  sun.position.set(20, 18, 30);
  sun.intensity = 3;
  const PER = 30;
  const rng = seededRandom(12);
  const groups = looks.map(({ color, style }, i) => {
    const rig = new InstancedRig(buildDetailedVesselRig('colony', color, `alianza-${i}`, 'galaxy', style), PER);
    scene.add(rig.group);
    const side = i % 2 ? 1 : -1;
    return { rig, side, ships: Array.from({ length: PER }, () => ({ a: rng() * Math.PI * 2, r: 3.2 + rng() * 3.4, z: (rng() - 0.5) * 22, y: (rng() - 0.5) * 9, d: rng(), size: (2.6 + rng() ** 3 * 4.6) / 36 })) };
  });
  const knot = createStrikeEffect('milagro', 0xffffff, new THREE.Vector3(0, 0, 1), 16, 0.8);
  // Just the light, without the waves of a blow
  knot.group.scale.setScalar(2.4);
  for (const extra of knot.group.children.slice(1)) extra.visible = false;
  knot.group.visible = false;
  scene.add(knot.group);
  const matrix = new THREE.Matrix4();
  const spin = new THREE.Quaternion();
  const at = new THREE.Vector3();
  const next = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const size = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const JOIN = 2.7;

  const place = (g: (typeof groups)[number], k: number, t: number, into: THREE.Vector3) => {
    const s = g.ships[k];
    const join = smoothstep(t, 1.2 + s.d * 0.8, JOIN + 0.5 + s.d * 0.9);
    // Apart: each one on its side, facing the other. Together: a single river that turns
    const ax = g.side * (26 - t * 4.2 + s.r);
    const angle = s.a + (g.side > 0 ? Math.PI : 0) * 0.3 + t * 1.15;
    const flow = ((s.z + t * 9 + 40) % 44) - 22;
    return into.set(
      lerp(ax, Math.cos(angle) * s.r, join),
      lerp(s.y, Math.sin(angle) * s.r, join),
      lerp(s.z * 0.5, -flow, join)
    );
  };

  return {
    update(t, dt) {
      flameClock.value += dt;
      for (const g of groups) {
        g.rig.spin(dt);
        for (let k = 0; k < PER; k++) {
          place(g, k, t, at);
          place(g, k, t + 0.05, next);
          dir.copy(next).sub(at);
          if (dir.lengthSq() > 16 || dir.lengthSq() < 1e-8) dir.set(0, 0, -1);
          spin.setFromRotationMatrix(matrix.lookAt(next.copy(at).add(dir), at, up));
          g.rig.set(k, matrix.compose(at, spin, size.setScalar(g.ships[k].size)));
        }
        g.rig.done();
      }
      const age = t - JOIN;
      knot.group.visible = age >= 0 && knot.update(age);
      const turn = smoothstep(t, 1.5, duration);
      camera.position.set(lerp(0, 15, turn), lerp(2, 7, turn), lerp(34, 23, turn));
      camera.lookAt(0, 0, 0);
      studio.renderer.toneMappingExposure = smoothstep(t, 0, 0.5) * (1 + (age > 0 ? Math.exp(-age * 4) * 0.8 : 0)) * (1 - smoothstep(t, duration - 0.5, duration) * 0.9);
    },
    dispose() {
      knot.dispose();
      for (const g of groups) g.rig.dispose();
    },
  };
}

/** A whole planet turns its lights towards you. */
export function buildFound(studio: Studio, style: Style, accent: number, friendly: boolean, duration: number): ShortScene {
  const { scene, camera, sun } = studio;
  scene.environmentIntensity = 0.3;
  // Seen from its night side
  sun.position.set(-26, 12, -34);
  sun.intensity = 2.2;
  const R = 9;
  const world = createWorld(scene, sun.position, R, style, accent);
  const rng = seededRandom(8);
  const tint = new THREE.Color(friendly ? 0xffe2a0 : 0xff5a5a);
  const beams = Array.from({ length: 26 }, () => {
    const dir = new THREE.Vector3((rng() - 0.5) * 1.7, (rng() - 0.5) * 1.5, 0.35 + rng() * 0.8).normalize();
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.05, 1, 14, 1, true).translate(0, 0.5, 0),
      new THREE.ShaderMaterial({
        uniforms: { color: { value: tint }, power: { value: 0 } },
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vE; void main() { vUv = uv; vec4 eye = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-eye.xyz); gl_Position = projectionMatrix * eye; }`,
        fragmentShader: `uniform vec3 color; uniform float power; varying vec2 vUv; varying vec3 vN; varying vec3 vE;
          void main() { gl_FragColor = vec4(color * pow(clamp(abs(dot(vN, vE)), 0.0, 1.0), 2.0) * pow(max(0.0, 1.0 - vUv.y), 1.5) * power, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    );
    mesh.position.copy(dir).multiplyScalar(R * 1.005);
    scene.add(mesh);
    // Each one starts looking anywhere
    return { mesh, lost: dir.clone().add(new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(1.5)).normalize(), when: 1.6 + rng() * 2.2, sway: rng() * 6 };
  });
  const up = new THREE.Vector3(0, 1, 0);
  const to = new THREE.Vector3();

  return {
    update(t) {
      const a = Math.sin(t * 0.13) * 0.12;
      camera.position.set(Math.sin(a) * 30, 1.5, 30 - t * 0.5);
      camera.lookAt(0, 0, 0);
      let all = 0;
      for (const b of beams) {
        const seen = smoothstep(t, b.when, b.when + 0.7);
        all += seen / beams.length;
        to.copy(camera.position).sub(b.mesh.position).normalize();
        b.lost.applyAxisAngle(up, Math.sin(t * 1.1 + b.sway) * 0.006);
        to.lerpVectors(b.lost, to, seen).normalize();
        b.mesh.quaternion.setFromUnitVectors(up, to);
        b.mesh.scale.set(1, 20, 1);
        (b.mesh.material as THREE.ShaderMaterial).uniforms.power.value = smoothstep(t, 0.3, 1.2) * (0.55 + seen * 1.1);
      }
      world.group.rotation.y = 0.6;
      // Until they blind
      studio.renderer.toneMappingExposure = smoothstep(t, 0, 0.6) * (1 + all ** 3 * 1.1 * smoothstep(t, 3.6, duration - 0.6)) * (1 - smoothstep(t, duration - 0.45, duration) * 0.9);
    },
    dispose() {
      world.dispose();
      for (const b of beams) {
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
      }
    },
  };
}
