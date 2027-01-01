import * as THREE from 'three';
import { FLOOR, type DomeGame } from '../../games/dome';
import type { HuntGame } from '../../games/hunt';
import { SHIP, type LandingGame } from '../../games/landing';
import type { MirrorsGame } from '../../games/mirrors';
import { RIM, type PulseGame } from '../../games/pulse';
import { cosmicClock, createStarSurface } from '../cosmicModels';
import { box, Kit, ring, tube } from '../models/kit';
import { createFinishes, getRockTextures, type Finish } from '../models/materials';
import { fbm3, seededRandom } from '../noise';
import { createWorld } from '../scenes/world';
import { enableShadows } from '../studio';
import { buildDetailedVesselRig, flameClock } from '../vesselMeshBuilder3D';
import { addShip } from './classicViews';
import type { GameView, Stage } from './stage';

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

// ------------------------------------------------------------------ The landing

export function landingView(stage: Stage, game: LandingGame): GameView {
  const { look, scene, studio } = stage;
  const u = stage.unit;
  // Low sun of a world without air: long shadows and a black sky
  studio.sun.position.set(-36, 15, 12);
  studio.sun.intensity = 4;
  scene.environmentIntensity = 0.16;
  stage.nebula(0.45);
  const giant = createWorld(stage.fixed, studio.sun.position, 5.4 * u, look.style, stage.hex(look.other));
  giant.group.position.set(4.2 * u, 5.5 * u, -26 * u);

  // The ground follows the heights of the rules where the ship flies, and is free elsewhere
  const wide = 9;
  // It comes up to the camera, because on a phone the ground is seen almost to one's feet
  const deep = 17.5;
  const land = new THREE.PlaneGeometry(wide * 2, deep, 360, 175).rotateX(-Math.PI / 2);
  const p = land.getAttribute('position') as THREE.BufferAttribute;
  const uv = land.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i) - deep / 2 + 4.8;
    const away = Math.abs(z);
    const inside = Math.abs(x) < game.width ? 1 : 0;
    const line = -(inside ? game.heightAt(x) : game.ground[x < 0 ? 0 : game.ground.length - 1]);
    const ridge = 1 - Math.abs(fbm3(x * 0.55 + 4, 2, z * 0.55, 5) * 2 - 1);
    const wild = THREE.MathUtils.smoothstep(away, 0.1, 1.5);
    const flatPad = Math.abs(x - game.pad.home) < game.pad.half + game.pad.sway + 0.12 ? THREE.MathUtils.smoothstep(away, 0.25, 1.1) : 1;
    const far = z > 0.3 ? -0.84 - (z - 0.3) * 0.02 + ridge * 0.1 : -0.78 + ridge * 0.62 * THREE.MathUtils.smoothstep(away, 0.4, 7) + Math.max(0, away - 4) * 0.055 * ridge;
    const rough = (fbm3(x * 5, 1, z * 5, 3) - 0.5) * 0.045 * flatPad * (away < 0.06 ? 0 : 1);
    p.setXYZ(i, x, THREE.MathUtils.lerp(line, far, wild * flatPad) + rough, z);
    uv.setXY(i, x * 0.55, z * 0.55);
  }
  land.computeVertexNormals();
  const ground = new THREE.Mesh(land, new THREE.MeshStandardMaterial({ ...getRockTextures(), color: 0xa39a90, roughness: 1, metalness: 0 }));
  ground.scale.setScalar(u);
  ground.receiveShadow = true;
  stage.fixed.add(ground);
  const boulders = stage.rocks(46, 5, stage.fixed);
  const rng = seededRandom(5);
  for (let i = 0; i < 46; i++) {
    const x = (rng() * 2 - 1) * 3.2;
    const z = -0.5 - rng() * 5;
    boulders.set(i, new THREE.Vector3(x * u, (-0.7 + Math.abs(z) * 0.03) * u, z * u), (0.02 + rng() ** 3 * 0.13) * u, rng() * 40, rng() * 6);
  }
  boulders.done();

  const finishes = createFinishes(stage.hex(look.other), look.style, true) as Record<Finish, THREE.Material>;
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];
  const half = game.pad.half;
  const kit = new Kit(0.5);
  kit.add('dark', tube(half * 1.02, half * 1.12, 0.05, 8), { at: [0, -0.025, 0], turn: up });
  kit.add('hull', tube(half * 0.96, half * 0.96, 0.012, 48), { at: [0, 0.004, 0], turn: up });
  kit.add('paint', ring(half * 0.62, 0.008, 6, 48), { at: [0, 0.011, 0], turn: up });
  kit.add('glow', ring(half * 0.95, 0.006, 6, 48), { at: [0, 0.012, 0], turn: up });
  for (const s of [-1, 1]) kit.add('dark', box(0.014, 0.2, 0.014), { at: [s * half * 1.06, 0.08, -0.12] });
  const pad = kit.build(finishes);
  enableShadows(pad);
  pad.scale.setScalar(u);
  // It hangs from a plain group, because this one grows with the window by itself
  const slide = new THREE.Group();
  slide.add(pad);
  stage.fixed.add(slide);
  pad.position.y = -game.pad.y * u;
  if (game.pad.sway > 0) {
    const long = game.pad.half + game.pad.sway;
    const track = new Kit(0.5);
    for (const s of [-1, 1]) track.add('dark', box(long * 2, 0.012, 0.014), { at: [0, 0.006, s * half * 0.5] });
    for (const s of [-1, 1]) track.add('glow', box(0.014, 0.05, half * 1.3), { at: [s * long, 0.02, 0] });
    const rails = track.build(finishes);
    enableShadows(rails);
    rails.scale.setScalar(u);
    rails.position.copy(stage.at(game.pad.home, game.pad.y));
    stage.fixed.add(rails);
  }

  const rig = addShip(stage, look.color, buildDetailedVesselRig('colony', stage.hex(look.color), 'modulo', 'closeup', look.style), SHIP * 3 * u);
  enableShadows(rig.group);
  const pivot = new THREE.Group();
  scene.add(pivot);
  pivot.add(rig.group);
  rig.group.rotation.x = -Math.PI / 2;
  // Standing on its tail, right where the rules think its feet are
  for (const f of rig.plumes) f.visible = false;
  rig.group.updateMatrixWorld(true);
  const solid = new THREE.Box3();
  rig.group.traverse((o) => {
    if (o instanceof THREE.Mesh && o.visible) solid.expandByObject(o);
  });
  for (const f of rig.plumes) f.visible = true;
  rig.group.position.y = -SHIP * u - solid.min.y;
  const fire = new THREE.PointLight(0xffc890, 0, 2.4 * u, 1.5);
  scene.add(fire);
  studio.sun.shadow.camera.far = 200;
  const place = new THREE.Vector3();
  let broken = false;

  return {
    update(dt) {
      flameClock.value += dt;
      const s = game.ship;
      slide.position.x = game.pad.x * u;
      stage.at(s.x, s.y, 0, pivot.position);
      pivot.rotation.z = -s.lean;
      pivot.scale.setScalar(stage.grown);
      pivot.visible = game.state !== 'rota';
      for (const f of rig.plumes) f.scale.set(1, 1, Math.max(0.001, game.burning * (0.85 + Math.random() * 0.25)));
      for (const x of rig.spinners) x.obj.rotation[x.axis] += dt * x.speed;
      fire.position.copy(pivot.position).add(place.set(0, -SHIP * 1.9 * u, 0.12 * u));
      fire.intensity = game.burning * 1.7 * u;
      // The jet lifts the dust when it gets near
      const height = game.heightAt(s.x) - s.y - SHIP;
      if (game.burning > 0.3 && height < 0.42 && game.state === 'vuela') {
        stage.at(s.x, game.heightAt(s.x), 0, place);
        for (let i = 0; i < 5; i++) {
          const a = Math.random() * Math.PI * 2;
          const v = (0.35 + Math.random() * 0.6) * u * (1 - height * 1.6);
          stage.speck(place.x, place.y + 0.02 * u, place.z, Math.cos(a) * v, Math.random() * 0.12 * u, Math.sin(a) * v, 0.9, 0.05 * u, stage.color('#B9A58E'), 0.09);
        }
      }
      if (game.side) {
        stage.speck(pivot.position.x - Math.sign(game.side) * SHIP * 0.6 * u, pivot.position.y + SHIP * 0.5 * u, 0, -Math.sign(game.side) * u * 0.7, 0, 0, 0.25, 0.022 * u, stage.color('#CFE4FF'), 0.5);
      }
      // Lights that show where to go, and whether the speed is right
      const ok = game.gentle ? '#6EE7B7' : look.danger;
      for (const side of [-1, 1]) {
        const blink = 0.55 + 0.45 * Math.sin(stage.time * 6);
        stage.glow(game.pad.x + side * half * 1.06, game.pad.y - 0.185, 0.07, ok, blink, -0.12);
        stage.glow(game.pad.x + side * half * 0.95, game.pad.y - 0.02, 0.05, look.other, 0.8);
      }
      if (game.wind) stage.speck((Math.random() * 2 - 1) * 2 * u, (Math.random() * 2 - 1) * u, 0.3 * u, game.wind * 14 * u, 0, 0, 0.7, 0.012 * u, stage.color('#D9CDBE'), 0.35);
      if (game.state === 'rota' && !broken) {
        broken = true;
        stage.shake = 1;
        stage.boom(pivot.position, 0.24, 'impacto', 1.7);
      } else if (game.state !== 'rota') broken = false;
      giant.group.rotation.y += dt * 0.008;
      stage.take(game.sparks);
    },
    dispose: () => giant.dispose(),
  };
}

// ------------------------------------------------------------------ The dome

export function domeView(stage: Stage, game: DomeGame): GameView {
  const { look, scene, studio } = stage;
  const u = stage.unit;
  studio.sun.position.set(-26, 5, -30);
  studio.sun.color.set(0xffa873);
  studio.sun.intensity = 2.2;
  scene.environmentIntensity = 0.4;
  const moonlight = new THREE.DirectionalLight(0x9fb8ff, 0.7);
  moonlight.position.set(14, 20, 24);
  moonlight.intensity = 1.5;
  scene.add(moonlight);

  // The air over the horizon, just after sunset
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 110),
    new THREE.ShaderMaterial({
      uniforms: { low: { value: stage.color(look.other) }, base: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 low; varying vec2 vUv;
        void main() {
          float h = max(0.0, vUv.y - 0.125);
          vec3 c = mix(vec3(1.0, 0.36, 0.1), low * 0.16, smoothstep(0.0, 0.11, h)) * exp(-h * 9.0) * (0.3 + 0.75 * exp(-pow((vUv.x - 0.3) * 4.0, 2.0)));
          c += vec3(0.008, 0.02, 0.06) * exp(-h * 2.4);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
      ...additive,
    })
  );
  sky.renderOrder = -1;
  sky.position.set(0, -FLOOR * u + 46, -66);
  stage.fixed.add(sky);

  const land = new THREE.PlaneGeometry(90, 82, 220, 140).rotateX(-Math.PI / 2);
  const p = land.getAttribute('position') as THREE.BufferAttribute;
  const uv = land.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i) - 19;
    const ridge = 1 - Math.abs(fbm3(x * 0.07 + 9, 3, z * 0.07, 5) * 2 - 1);
    const far = THREE.MathUtils.smoothstep(-z, 7, 34);
    p.setXYZ(i, x, far * (ridge * 7.5 - 2.2) + (fbm3(x * 0.8, 1, z * 0.8, 3) - 0.5) * 0.3 * Math.min(1, Math.abs(z) * 0.3), z);
    uv.setXY(i, x * 0.14, z * 0.14);
  }
  land.computeVertexNormals();
  const ground = new THREE.Mesh(land, new THREE.MeshStandardMaterial({ ...getRockTextures(), color: 0x59606c, roughness: 1, metalness: 0 }));
  ground.position.y = -(FLOOR + 0.012) * u;
  stage.fixed.add(ground);

  const finishes = createFinishes(stage.hex(look.other), look.style, true) as Record<Finish, THREE.Material>;
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];
  const rng = seededRandom(91);
  const cities = game.cities.map((c) => {
    const kit = new Kit(0.16);
    for (let i = 0; i < 26; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 0.125;
      const h = (0.03 + rng() ** 2 * 0.16) * (1.25 - r * 5);
      const w = 0.011 + rng() * 0.016;
      const at: [number, number, number] = [Math.cos(a) * r, h / 2, Math.sin(a) * r * 0.9 - 0.03];
      kit.add(i % 3 ? 'windows' : 'hull', i % 4 ? box(w, h, w) : tube(w * 0.4, w * 0.62, h, 12), { at, turn: i % 4 ? [0, rng(), 0] : up });
      if (h > 0.11) kit.add('glow', box(0.003, 0.02, 0.003), { at: [at[0], h + 0.01, at[2]] });
    }
    kit.add('dark', tube(0.15, 0.16, 0.012, 32), { at: [0, 0.002, -0.03], turn: up });
    kit.add('glow', ring(0.15, 0.0025, 6, 48), { at: [0, 0.01, -0.03], turn: up });
    const group = kit.build(finishes);
    group.scale.setScalar(u * 1.2);
    group.position.copy(stage.at(c.x, FLOOR));
    stage.fixed.add(group);
    return { group, fallen: 0 };
  });
  const guns = game.bases.map((x) => {
    const kit = new Kit(0.2);
    kit.add('dark', tube(0.055, 0.07, 0.03, 8), { at: [0, 0.012, 0], turn: up });
    kit.add('hull', box(0.05, 0.035, 0.06), { at: [0, 0.045, 0] });
    for (const s of [-1, 1]) kit.add('dark', tube(0.008, 0.01, 0.1, 12), { at: [s * 0.014, 0.09, 0], turn: up });
    kit.add('glow', box(0.052, 0.004, 0.062), { at: [0, 0.03, 0] });
    const group = kit.build(finishes);
    group.scale.setScalar(u);
    group.position.copy(stage.at(x, FLOOR));
    stage.fixed.add(group);
    return group;
  });
  const rocks = stage.rocks(34, 5);
  const lamps = Array.from({ length: 4 }, () => {
    const l = new THREE.PointLight(0xffb27a, 0, 1.6 * u, 1.3);
    scene.add(l);
    return l;
  });
  const known = new Set<number>();
  const place = new THREE.Vector3();
  const tail = new THREE.Vector3();

  return {
    update(dt) {
      if (game.shake > 0.95) stage.shake = 1;
      game.warheads.forEach((w, i) => {
        if (w.dead || game.time < w.at) {
          if (i < 34) rocks.hide(i);
          return;
        }
        stage.at(w.x, w.y, 0, place);
        if (i < 34) rocks.set(i, place, 0.021 * u, w.id + 0.4, game.time * 2);
        stage.glowAt(place, 0.075 * u, stage.color('#FFB070'), 0.95);
        const v = Math.hypot(w.vx, w.vy);
        tail.set(-w.vx / v, w.vy / v, 0);
        for (let k = 1; k < 9; k++) stage.glow(w.x - (w.vx / v) * k * 0.028, w.y - (w.vy / v) * k * 0.028, 0.045 - k * 0.0035, look.danger, 0.5 - k * 0.05);
        stage.speck(place.x, place.y, place.z, tail.x * u * 0.05 + (Math.random() - 0.5) * 0.25, tail.y * u * 0.05, (Math.random() - 0.5) * 0.25, 1.6, 0.03 * u, stage.color('#8A7A78'), 0.14);
      });
      rocks.done();
      for (const m of game.interceptors) {
        const d = Math.max(0.001, Math.hypot(m.x - m.x0, m.y - m.y0));
        stage.glow(m.x, m.y, 0.05, look.color, 1.4);
        for (let k = 1; k < 12 && k * 0.03 < d; k++) stage.glow(m.x - ((m.x - m.x0) / d) * k * 0.03, m.y - ((m.y - m.y0) / d) * k * 0.03, 0.028, look.color, 0.55 * (1 - k / 12));
        stage.glow(m.tx, m.ty, 0.03, look.color, 0.6 + 0.4 * Math.sin(stage.time * 20));
      }
      let lamp = 0;
      for (const b of game.blasts) {
        if (!known.has(b.id)) {
          known.add(b.id);
          stage.boom(stage.at(b.x, b.y), b.r * 1.05, 'impacto', 3.1);
        }
        if (lamp < lamps.length) {
          lamps[lamp].position.copy(stage.at(b.x, b.y, 0.12));
          lamps[lamp++].intensity = Math.max(0, 1 - b.age) * 34 * u;
        }
        stage.glow(b.x, b.y, b.r * 1.9, '#FFB070', Math.max(0, 1 - b.age) * 0.55);
      }
      for (; lamp < lamps.length; lamp++) lamps[lamp].intensity = 0;
      cities.forEach((c, i) => {
        const city = game.cities[i];
        if (city.alive) {
          stage.glow(city.x, FLOOR - 0.03, 0.22, look.other, 0.12);
          return;
        }
        // It comes down and goes on burning
        c.fallen = Math.min(1, c.fallen + dt * 1.1);
        c.group.scale.set(u * 1.2, u * 1.2 * (1 - c.fallen * 0.82), u * 1.2);
        c.group.rotation.z = c.fallen * 0.05;
        stage.at(city.x + (Math.random() - 0.5) * 0.2, FLOOR - 0.01, -0.03, place);
        stage.speck(place.x, place.y, place.z, (Math.random() - 0.5) * 0.4, (0.1 + Math.random() * 0.16) * u, 0, 1.4, 0.06 * u, stage.color(Math.random() < 0.5 ? '#FF7A35' : '#5A4038'), 0.28);
        stage.glow(city.x, FLOOR - 0.03, 0.2, '#FF6A2A', 0.3 + Math.random() * 0.12);
      });
      guns.forEach((g, i) => (g.rotation.z = THREE.MathUtils.clamp((i ? 1 : -1) * 0.5 - game.aim.x * 0.15, -0.8, 0.8)));
      // The sight
      const wait = game.reload > 0 ? 0.35 : 1;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + stage.time;
        stage.glow(game.aim.x + Math.cos(a) * 0.05, game.aim.y + Math.sin(a) * 0.05, 0.011, '#FFFFFF', wait);
      }
      stage.glow(game.aim.x, game.aim.y, 0.014, look.color, 1.2 * wait);
      stage.take(game.sparks);
    },
  };
}

// ------------------------------------------------------------------ The hunt

export function huntView(stage: Stage, game: HuntGame): GameView {
  const { look, scene, studio, camera } = stage;
  stage.nebula(1.5);
  studio.sun.position.set(-36, 20, 4);
  studio.sun.intensity = 3.6;
  scene.environmentIntensity = 0.45;
  const NEAR = 9;
  const FAR = 190;
  const world = createWorld(scene, studio.sun.position, 46, look.style, stage.hex(look.other));
  world.group.position.set(58, -46, -190);
  const rigs = Array.from({ length: 9 }, () => {
    const rig = buildDetailedVesselRig('von_neumann', stage.hex(look.danger), 'sonda', 'galaxy', 'cautelosa');
    scene.add(rig.group);
    return rig;
  });
  const beams = Array.from({ length: 4 }, () => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.1, 1, 10, 1, true).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ color: stage.color(look.color).clone().multiplyScalar(3.4), toneMapped: false, ...additive })
    );
    scene.add(mesh);
    return mesh;
  });
  const belt = stage.rocks(40, 5);
  const rng = seededRandom(3);
  const around = Array.from({ length: 40 }, () => ({ x: (rng() - 0.5) * 150, y: (rng() - 0.5) * 90, z: -60 - rng() * 190, r: 0.5 + rng() ** 3 * 5, seed: rng() * 40 }));
  const place = new THREE.Vector3();
  const from = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const dir = new THREE.Vector3();
  const known = new Set<number>();
  /** In front of the same point of the window, as far as it has to be. */
  const spot = (x: number, y: number, depth: number, into: THREE.Vector3) => {
    const far = NEAR + (FAR - NEAR) * depth ** 1.7;
    const k = far / camera.position.z;
    return into.set(x * stage.unit * k, -y * stage.unit * k, camera.position.z - far);
  };

  return {
    update(dt) {
      flameClock.value += dt;
      if (game.hurt > 0.97) stage.shake = 1;
      let n = 0;
      for (const d of game.drones) {
        if (d.dead || d.gone || game.time < d.at || n >= rigs.length) continue;
        const rig = rigs[n++];
        rig.group.visible = true;
        spot(d.x, d.y, d.depth, place);
        rig.group.position.copy(place);
        rig.group.rotation.set(Math.sin(d.age * 1.5 + d.phase) * 0.3, Math.sin(d.age * 1.9 + d.phase) * 0.45, Math.cos(d.age * 1.9 + d.phase) * 0.7);
        rig.group.scale.setScalar((d.hull > 1 ? 7 : 5) / 36);
        for (const s of rig.spinners) s.obj.rotation[s.axis] += dt * s.speed;
        // From far away only their lights can be seen
        stage.glowAt(place, 1 + d.depth * 3.4, stage.color(look.danger), 0.22 + d.depth * 0.75);
        if (d.hit > 0) stage.glowAt(place, 5, stage.color('#FFFFFF'), d.hit);
        if (d.depth < 0.35) stage.glowAt(place, 6, stage.color(look.danger), (0.35 - d.depth) * (0.8 + 0.5 * Math.sin(stage.time * 22)));
      }
      for (; n < rigs.length; n++) rigs[n].group.visible = false;

      beams.forEach((m, i) => {
        const b = game.bolts[i];
        m.visible = b !== undefined;
        if (!b) return;
        spot(b.x, b.y, b.depth, place);
        from.set(b.side * stage.unit * 0.85, -stage.unit * 0.95, camera.position.z - 12);
        dir.copy(place).sub(from);
        m.position.copy(from);
        m.scale.set(1, dir.length(), 1);
        m.quaternion.setFromUnitVectors(up, dir.normalize());
        (m.material as THREE.MeshBasicMaterial).opacity = 1 - b.age / 0.22;
        stage.glowAt(from, 1.4, stage.color(look.color), 1 - b.age / 0.22);
        if (b.hit) stage.glowAt(place, 3, stage.color('#FFFFFF'), 1 - b.age / 0.22);
      });
      for (const b of game.blasts) {
        if (known.has(b.id)) continue;
        known.add(b.id);
        spot(b.x, b.y, b.depth, place);
        const far = camera.position.z - place.z;
        stage.boom(place, (4 + far * 0.035) / stage.unit, 'impacto', 2.4);
        for (let i = 0; i < 40; i++) {
          stage.speck(place.x, place.y, place.z, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.3) * 30, 0.9, 0.12 + Math.random() * 0.4 * (0.4 + far / 90), stage.color(i % 3 ? '#FFB070' : look.danger), 0.9);
        }
      }
      around.forEach((a, i) => {
        a.z += dt * 9;
        if (a.z > 10) a.z -= 240;
        belt.set(i, place.set(a.x, a.y, a.z), a.r, a.seed, stage.time * 0.25);
      });
      belt.done();
      for (let i = 0; i < 2; i++) stage.speck((Math.random() - 0.5) * 50, (Math.random() - 0.5) * 34, -60, 0, 0, 70, 1.3, 0.05, stage.color('#BFD2FF'), 0.6);
      // The sight closes and turns red on a target
      const r = game.locked ? 0.062 : 0.09;
      const tint = game.locked ? look.danger : '#FFFFFF';
      for (let i = 0; i < 28; i++) {
        if (i % 7 > 4) continue;
        const a = (i / 28) * Math.PI * 2 + (game.locked ? stage.time * 3 : 0.12);
        stage.glow(game.aim.x + Math.cos(a) * r, game.aim.y + Math.sin(a) * r, 0.011, tint, 1.3);
      }
      stage.glow(game.aim.x, game.aim.y, 0.012, tint, 1.4);
      studio.renderer.toneMappingExposure = 1 + game.hurt * 0.9;
      game.sparks.queue.length = 0;
    },
    dispose: () => world.dispose(),
  };
}

// ------------------------------------------------------------------ The mirrors

export function mirrorsView(stage: Stage, game: MirrorsGame): GameView {
  const { look, scene, studio } = stage;
  const u = stage.unit;
  const cell = game.cell * u;
  stage.nebula(1.1);
  studio.sun.position.set(-40, 10, 26);
  studio.sun.intensity = 2.6;
  scene.environmentIntensity = 0.7;
  const sunAt = game.place(game.star.c, game.star.r);
  const star = createStarSurface(cell * 0.36, '#FFE2A6');
  stage.at(sunAt.x - game.cell * 0.15, sunAt.y, 0, star.position);
  stage.fixed.add(star);
  const goalAt = game.place(game.goal.c, game.goal.r);
  const ice = createWorld(stage.fixed, studio.sun.position, cell * 0.34, look.style, stage.hex(look.other), { seed: 88, size: 768, kind: 'helado', home: false });
  stage.at(goalAt.x, goalAt.y, 0, ice.group.position);

  const finishes = createFinishes(stage.hex(look.other), look.style, true) as Record<Finish, THREE.Material>;
  const golden = new THREE.MeshStandardMaterial({ color: 0xffc35a, metalness: 0.9, roughness: 0.2, envMapIntensity: 2.6, emissive: 0x8a5410, emissiveIntensity: 0.55 });
  const mirrors = game.mirrors.map((m) => {
    // Seven hexagons of gold on a frame, like those of a great telescope
    const kit = new Kit(0.5);
    const hex = (x: number, y: number) => new THREE.CylinderGeometry(0.118, 0.118, 0.012, 6).rotateX(Math.PI / 2).translate(x, y, 0.014);
    const tiles = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      tiles.add(new THREE.Mesh(i === 6 ? hex(0, 0) : hex(Math.cos(a) * 0.212, Math.sin(a) * 0.212), golden));
    }
    kit.add('dark', ring(0.35, 0.014, 6, 6));
    kit.add('hull', tube(0.05, 0.07, 0.1, 12), { at: [0, 0, -0.06] });
    for (const s of [-1, 1]) {
      kit.add('solar', box(0.2, 0.09, 0.004), { at: [s * 0.47, 0, -0.05] });
      kit.add('dark', box(0.3, 0.008, 0.008), { at: [s * 0.3, 0, -0.05] });
    }
    const body = kit.build(finishes);
    body.add(tiles);
    // Leaning back, so its face can be seen
    body.rotation.x = -0.98;
    const pivot = new THREE.Group();
    pivot.add(body);
    pivot.scale.setScalar(cell);
    const at = game.place(m.c, m.r);
    stage.at(at.x, at.y, 0, pivot.position);
    stage.fixed.add(pivot);
    return { pivot, angle: m.slash ? Math.PI / 4 : -Math.PI / 4 };
  });

  const beam = (power: number) =>
    new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, power: { value: power }, size: { value: 1 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float time; uniform float power; uniform float size; varying vec2 vUv;
        void main() {
          float d = abs(vUv.y - 0.5) * 2.0;
          float light = exp(-pow(d / 0.1, 2.0)) * 1.7 + exp(-d * 5.0) * 0.2;
          float run = 0.85 + 0.15 * sin(vUv.x * size * 9.0 - time * 16.0);
          gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.32), vec3(1.0, 0.96, 0.86), exp(-pow(d / 0.2, 2.0))) * light * run * power, 1.0);
          #include <colorspace_fragment>
        }`,
      ...additive,
    });
  const beams = Array.from({ length: 30 }, () => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), beam(1));
    mesh.renderOrder = 3;
    scene.add(mesh);
    return mesh;
  });
  const warm = new THREE.PointLight(0xffdca0, 0, cell * 6, 1.2);
  warm.position.copy(ice.group.position).add(new THREE.Vector3(0, 0, cell));
  scene.add(warm);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();

  return {
    update(dt) {
      cosmicClock.value += dt * 2;
      star.rotation.y += dt * 0.2;
      ice.group.rotation.y += dt * 0.15;
      stage.glow(sunAt.x - game.cell * 0.15, sunAt.y, game.cell * 1.25, '#FFB347', 0.8 + Math.sin(stage.time * 2) * 0.06);
      // A faint board, so the cells can be counted
      for (let c = 0; c < game.cols; c++) {
        for (let r = 0; r < game.rows; r++) {
          const at = game.place(c, r);
          stage.glow(at.x, at.y, 0.011, '#8FA8FF', 0.5, -0.1);
        }
      }
      game.mirrors.forEach((m, i) => {
        const v = mirrors[i];
        const want = m.slash ? Math.PI / 4 : -Math.PI / 4;
        v.angle += (want - v.angle) * Math.min(1, dt * 11);
        v.pivot.rotation.z = v.angle;
        const at = game.place(m.c, m.r);
        if (m.lit) stage.glow(at.x, at.y, game.cell * 0.5, '#FFD890', 0.6);
        if (game.usingKeys && i === game.cursor) {
          for (let k = 0; k < 20; k++) {
            const q = (k / 20) * Math.PI * 2 + stage.time;
            stage.glow(at.x + Math.cos(q) * game.cell * 0.52, at.y + Math.sin(q) * game.cell * 0.52, 0.012, '#FFFFFF', 1);
          }
        }
      });
      beams.forEach((mesh, i) => {
        mesh.visible = i < game.ray.length - 1;
        if (!mesh.visible) return;
        const p = game.place(game.ray[i].c, game.ray[i].r);
        const q = game.place(game.ray[i + 1].c, game.ray[i + 1].r);
        stage.at(p.x, p.y, 0.05, a);
        stage.at(q.x, q.y, 0.05, b);
        mesh.position.copy(a).lerp(b, 0.5);
        mesh.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
        mesh.scale.set(a.distanceTo(b), cell * stage.grown * (0.34 + game.done * 0.25), 1);
        const un = (mesh.material as THREE.ShaderMaterial).uniforms;
        un.time.value = stage.time;
        un.size.value = a.distanceTo(b) / u;
        un.power.value = game.solved ? 1.8 : 1;
      });
      warm.intensity = Math.min(1, game.done * 2) * 60 * cell;
      if (game.done > 0) stage.glow(goalAt.x, goalAt.y, game.cell * (0.8 + game.done * 0.8), '#FFE3A8', Math.min(1, game.done * 2));
      stage.take(game.sparks);
    },
    dispose: () => ice.dispose(),
  };
}

// ------------------------------------------------------------------ The pulse

export function pulseView(stage: Stage, game: PulseGame): GameView {
  const { look, scene, studio } = stage;
  stage.nebula(1.3);
  studio.sun.intensity = 0.6;
  const star = createStarSurface(1, look.other);
  scene.add(star);
  const un = { time: { value: 0 }, color: { value: stage.color(look.other) }, beat: { value: 0 }, flare: { value: 0 }, danger: { value: stage.color(look.danger) } };
  const corona = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: un,
      vertexShader: `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float time; uniform vec3 color; uniform vec3 danger; uniform float beat; uniform float flare; varying vec2 vAt;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y); }
        float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 3.1; a *= 0.5; } return v; }
        void main() {
          // The star has radius 0.36 here; the gas streams out of it
          float r = length(vAt) / ${RIM.toFixed(3)};
          float a = atan(vAt.y, vAt.x);
          vec2 dir = vec2(cos(a), sin(a));
          float rays = fbm(dir * 3.2 + vec2(time * 0.09, -time * 0.07)) * fbm(dir * 9.0 - time * 0.13);
          float streams = fbm(vec2(a * 5.0, r * 2.4 - time * 0.9));
          float fall = exp(-(r - 1.0) * (2.6 - beat * 0.9)) * step(0.93, r);
          float light = fall * (0.2 + rays * 1.9 + streams * 0.45) * (1.0 + beat * 1.2);
          float burst = flare * exp(-(r - 1.0) * 1.1) * step(0.95, r) * smoothstep(0.5, 0.8, fbm(dir * 2.0 + time)) * 2.5;
          vec3 c = mix(color, vec3(1.0), clamp(exp(-(r - 1.0) * 7.0), 0.0, 1.0) * 0.6);
          gl_FragColor = vec4(c * light + danger * burst, 1.0) * (1.0 - smoothstep(0.7, 0.98, length(vAt)));
          #include <colorspace_fragment>
        }`,
      ...additive,
    })
  );
  scene.add(corona);
  const rings = Array.from({ length: 9 }, () => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 2.3),
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, color: { value: new THREE.Color() }, power: { value: 1 } },
        vertexShader: `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float time; uniform vec3 color; uniform float power; varying vec2 vAt;
          void main() {
            float r = length(vAt); float a = atan(vAt.y, vAt.x);
            float wob = sin(a * 14.0 + time * 4.0) * 0.0014 + sin(a * 37.0 - time * 7.0) * 0.0009;
            float d = r - 1.0 + wob;
            float light = exp(-pow(d / 0.0085, 2.0)) * 1.35 + exp(-abs(d) * 30.0) * 0.3 + exp(-max(0.0, d) * 10.0) * step(0.0, d) * 0.06;
            gl_FragColor = vec4(mix(color * color, vec3(1.0), exp(-pow(d / 0.006, 2.0)) * 0.2) * light * power, 1.0);
            #include <colorspace_fragment>
          }`,
        ...additive,
      })
    );
    scene.add(mesh);
    return mesh;
  });
  let before = game.lives;

  return {
    update(dt) {
      cosmicClock.value += dt * (2 + game.flare * 8);
      const k = stage.unit;
      if (game.lives < before) {
        before = game.lives;
        stage.shake = 0.8;
      }
      const size = RIM * k * (1 + game.beat * 0.045 - game.flare * 0.03 * Math.sin(stage.time * 50));
      star.scale.setScalar(size * 0.985);
      star.rotation.y += dt * 0.12;
      corona.scale.setScalar(k);
      un.time.value = stage.time;
      un.beat.value = game.beat;
      un.flare.value = game.flare;
      stage.glow(0, 0, RIM * 2.1, look.other, 0.16 + game.beat * 0.3, -0.1);
      let n = 0;
      for (const w of game.waves) {
        if (w.done || n >= rings.length) continue;
        const r = game.radius(w);
        if (r > 2.2 || r < RIM * 0.9) continue;
        const mesh = rings[n++];
        mesh.visible = true;
        mesh.position.z = 0.4 * k;
        mesh.scale.setScalar(r * k);
        const q = (mesh.material as THREE.ShaderMaterial).uniforms;
        q.time.value = stage.time + w.id;
        q.color.value.copy(stage.color(w.trap ? look.danger : look.color));
        // Brighter the closer, so the next one is never in doubt
        q.power.value = THREE.MathUtils.clamp(1.5 - (r - RIM) * 1.05, 0.12, 1.5);
      }
      for (; n < rings.length; n++) rings[n].visible = false;
      stage.take(game.sparks);
    },
  };
}
