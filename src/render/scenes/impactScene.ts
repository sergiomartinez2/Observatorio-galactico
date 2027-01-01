import * as THREE from 'three';
import type { Planet } from '../../types/simulation';
import { buildOrbitalAsset } from '../models/orbital';
import type { Style } from '../models/materials';
import { createAtmosphere, createPlanetSkin } from '../planets/planetSkin';
import { seededRandom } from '../noise';
import type { Studio } from '../studio';
import { HOME, homeOwner } from './world';
import { createStrikeEffect } from '../strikes';
import { buildDetailedVesselRig, flameClock } from '../vesselMeshBuilder3D';

/** A projectile reaches a world: it hits it, or its shield stops it. */

const HIT_AT = 4.1;

export function buildImpactScene(
  studio: Studio,
  style: Style,
  accent: number,
  duration: number,
  stopped: boolean
): { update: (elapsed: number, dt: number) => void; dispose: () => void } {
  const { scene, camera, sun } = studio;
  scene.environmentIntensity = 0.5;
  sun.position.set(-40, 16, 26);
  sun.intensity = 3.2;

  const R = 10;
  const world = new THREE.Group();
  scene.add(world);
  const planet: Planet = {
    id: 'escena',
    name: '',
    orbitRadius: 1,
    orbitSpeed: 0,
    angle: 0,
    radius: R,
    kind: 'rocoso',
    habitable: true,
    homeworld: true,
    moons: [],
    cfcLevel: 0,
    populationB: 1,
    color: '#ffffff',
  };
  const skin = createPlanetSkin(planet, homeOwner(style, accent), HOME.seed, HOME.size);
  world.userData.ready = skin.ready;
  const ground = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 88), skin.surface);
  world.add(ground);
  let clouds: THREE.Mesh | null = null;
  if (skin.clouds) {
    clouds = new THREE.Mesh(new THREE.SphereGeometry(R * 1.012, 96, 64), skin.clouds);
    world.add(clouds);
  }
  const sunFar = sun.position.clone().multiplyScalar(50);
  world.add(createAtmosphere(R, new THREE.Color(accent).lerp(new THREE.Color(0x7cc4ff), 0.5), sunFar));

  // Traffic around the world, some of which does not make it
  const rng = seededRandom(77);
  const orbiting = Array.from({ length: 7 }, (_, i) => {
    const asset = buildOrbitalAsset(i % 3 === 0 ? 'station' : i % 3 === 1 ? 'satellite' : 'telescope', accent, style);
    asset.scale.setScalar(i % 3 === 0 ? 1.5 : 1.1);
    world.add(asset);
    return { asset, angle: rng() * 6.28, tilt: (rng() - 0.5) * 0.9, radius: R * (1.2 + rng() * 0.28), spin: rng() * 0.4 };
  });

  // Where it strikes: on the lit side, facing the camera
  const point = new THREE.Vector3(-0.28, 0.34, 0.9).normalize();
  const from = new THREE.Vector3(0.35, 0.62, 0.7).normalize();
  const target = point.clone().multiplyScalar(R * (stopped ? 1.24 : 1));
  const rig = buildDetailedVesselRig('rkv', accent, 'escena', 'closeup', 'industrial');
  rig.group.scale.setScalar(0.05);
  scene.add(rig.group);

  const effect = createStrikeEffect(stopped ? 'defensa' : 'impacto', accent, stopped ? point : from, 26);
  effect.group.visible = false;
  if (stopped) {
    // The shield wraps the whole world
    effect.group.scale.setScalar(R);
  } else {
    effect.group.position.copy(target);
    effect.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), point);
    effect.group.scale.setScalar(4.6);
  }
  scene.add(effect.group);
  const flash = new THREE.PointLight(stopped ? accent : 0xffb27a, 0, 90, 1.4);
  flash.position.copy(point).multiplyScalar(R * 1.45);
  scene.add(flash);

  // Wound left on the ground, molten at first
  const scarAge = { value: 0 };
  const scar = new THREE.Mesh(
    new THREE.SphereGeometry(R * 1.004, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { age: scarAge, at: { value: point } },
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform float age;
        uniform vec3 at;
        varying vec3 vDir;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 x) {
          vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        void main() {
          float d = acos(clamp(dot(normalize(vDir), at), -1.0, 1.0));
          float rough = noise(vDir * 9.0) * 0.6 + noise(vDir * 26.0) * 0.4;
          float reach = min(age * 0.9, 0.5);
          float burnt = 1.0 - smoothstep(reach * 0.5, reach + 0.001, d + rough * 0.16);
          float cracks = 1.0 - smoothstep(0.0, 0.07, abs(rough - 0.5));
          float core = 1.0 - smoothstep(0.03, 0.14, d + rough * 0.05);
          float glow = (core * 1.6 + cracks * burnt) * exp(-age * 0.32);
          float wall = exp(-pow((d - age * 0.95) * 16.0, 2.0)) * exp(-age * 0.8);
          vec3 light = vec3(1.0, 0.34, 0.07) * glow * 3.2 + vec3(1.0, 0.62, 0.3) * wall * 3.5;
          float cover = burnt * 0.86;
          gl_FragColor = vec4(light + vec3(0.02, 0.016, 0.014) * cover, max(cover, min(1.0, glow + wall)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    })
  );
  scar.visible = false;
  world.add(scar);

  const start = point.clone().multiplyScalar(R).addScaledVector(from, 62);
  const heading = target.clone().sub(start).normalize();
  const side = new THREE.Vector3().crossVectors(heading, new THREE.Vector3(0, 1, 0)).normalize();
  const position = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const look = new THREE.Vector3();

  return {
    update(elapsed, dt) {
      flameClock.value = elapsed;
      if (clouds) clouds.rotation.y += dt * 0.008;
      for (const s of rig.spinners) s.obj.rotation[s.axis] += dt * s.speed;

      const t = Math.min(1, elapsed / HIT_AT);
      const flight = t * t * (1.6 - 0.6 * t);
      position.lerpVectors(start, target, flight);
      rig.group.position.copy(position);
      rig.group.lookAt(target);
      rig.group.visible = elapsed < HIT_AT;

      const after = elapsed - HIT_AT;
      if (after >= 0) {
        effect.group.visible = effect.update(after);
        flash.intensity = Math.exp(-after * 3.2) * (stopped ? 500 : 1500);
        if (!stopped) {
          scar.visible = true;
          scarAge.value = after;
        }
      }
      for (const o of orbiting) {
        o.angle += dt * 0.16;
        // Those near the blast are thrown away from it
        const shove = !stopped && after > 0 ? Math.max(0, after - 0.4) * 2.2 : 0;
        const x = Math.cos(o.angle) * o.radius;
        const z = Math.sin(o.angle) * o.radius;
        o.asset.position.set(x, Math.sin(o.angle * 1.3 + o.tilt * 5) * o.radius * o.tilt, z);
        const near = Math.max(0, o.asset.position.dot(point) / o.radius);
        o.asset.position.addScaledVector(point, shove * near * 2);
        o.asset.rotation.y += dt * (0.4 + shove * near * 3);
        o.asset.rotation.x += dt * shove * near * 2;
      }

      // First it rides with the projectile, then it pulls back to show the whole world
      const ride = 1 - THREE.MathUtils.smoothstep(elapsed, 2.1, 3.7);
      eye.copy(point).multiplyScalar(R * 2.9).add(new THREE.Vector3(5.5, 2.5, 3)).multiplyScalar(1 + Math.max(0, after) * 0.035);
      eye.lerp(position.clone().addScaledVector(heading, -3.4).addScaledVector(side, 1.7).add(new THREE.Vector3(0, 0.75, 0)), ride);
      look.set(0, 0, 0).lerp(point.clone().multiplyScalar(R * 0.75), 0.6).lerp(position.clone().addScaledVector(heading, 9), ride);
      const shake = after > 0 ? Math.exp(-after * 1.6) * (stopped ? 0.1 : 0.3) : 0;
      camera.position.set(eye.x + Math.sin(elapsed * 61) * shake, eye.y + Math.sin(elapsed * 73) * shake, eye.z);
      camera.lookAt(look);
      studio.renderer.toneMappingExposure = 1 + (after > 0 ? Math.exp(-after * 9) * (stopped ? 0.5 : 1.6) : 0);
      if (elapsed > duration) effect.group.visible = false;
    },
    dispose() {
      skin.dispose();
      effect.dispose();
    },
  };
}
