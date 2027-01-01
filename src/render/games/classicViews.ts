import * as THREE from 'three';
import type { ConstellationGame } from '../../games/constellation';
import type { FlightGame } from '../../games/flight';
import { PLANET, RADIUS, type ShieldGame } from '../../games/shield';
import type { SlingGame } from '../../games/sling';
import type { TuningGame } from '../../games/tuning';
import { cosmicClock, createBlackHole, createStarSurface } from '../cosmicModels';
import { seededRandom } from '../noise';
import { createStarDiffractionTexture } from '../proceduralTextures3D';
import { createWorld } from '../scenes/world';
import { buildDetailedVesselRig, flameClock, type DetailedVesselRig } from '../vesselMeshBuilder3D';
import type { GameView, Stage } from './stage';

const noise = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;
const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending } as const;

/** A ship of the game, with its flames alive. `length` is how long it should look, in the world. */
export function addShip(stage: Stage, color: string, style: DetailedVesselRig | null, length: number, kind: 'colony' | 'rkv' | 'von_neumann' = 'colony', detail: 'galaxy' | 'closeup' = 'galaxy') {
  const rig = style ?? buildDetailedVesselRig(kind, stage.hex(color), `juego-${color}`, detail, stage.look.style);
  rig.group.scale.setScalar(length / 36);
  stage.scene.add(rig.group);
  return rig;
}

const spin = (rig: DetailedVesselRig, dt: number) => {
  for (const s of rig.spinners) s.obj.rotation[s.axis] += dt * s.speed;
};

// ------------------------------------------------------------------ The shield

export function shieldView(stage: Stage, game: ShieldGame): GameView {
  const { look, scene, studio } = stage;
  stage.nebula();
  studio.sun.position.set(-38, 20, 10);
  studio.sun.intensity = 4.2;
  scene.environmentIntensity = 0.22;
  const u0 = stage.unit;
  const world = createWorld(scene, studio.sun.position, PLANET * u0, look.style, stage.hex(look.other));
  const rocks = stage.rocks(36, 7);
  const friends = Array.from({ length: 3 }, () => addShip(stage, look.other, null, 0.17 * u0));

  // A piece of a sphere that follows the arc of the rules, towards the camera and away from it
  const uniforms = { flash: { value: 0 }, time: { value: 0 }, color: { value: stage.color(look.color) } };
  const wall = new THREE.Mesh(
    new THREE.SphereGeometry(RADIUS, 72, 28, -game.half, game.half * 2, Math.PI / 2 - 0.62, 1.24).rotateY(Math.PI).rotateX(Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vE;
        void main() { vUv = uv; vec4 eye = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-eye.xyz); gl_Position = projectionMatrix * eye; }`,
      fragmentShader: `uniform float flash; uniform float time; uniform vec3 color; varying vec2 vUv; varying vec3 vN; varying vec3 vE;
        ${noise}
        float cell(vec2 p) { p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
        void main() {
          float edge = pow(1.0 - clamp(abs(dot(vN, vE)), 0.0, 1.0), 1.5);
          float lines = 1.0 - smoothstep(0.02, 0.13, cell(vUv * vec2(20.0, 9.0)));
          vec2 side = smoothstep(vec2(0.0), vec2(0.07, 0.16), vUv) * smoothstep(vec2(0.0), vec2(0.07, 0.16), 1.0 - vUv);
          float fade = side.x * side.y;
          float flow = noise(vec3(vUv * vec2(9.0, 5.0), time * 0.9));
          float light = edge * 0.42 + lines * (0.2 + flash * 1.1) + flow * 0.07 + flash * 0.25;
          gl_FragColor = vec4(mix(color * color, vec3(1.0), flash * 0.45) * light * fade, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide,
      ...additive,
    })
  );
  scene.add(wall);
  const fire = new THREE.PointLight(stage.color(look.danger), 0, 40 * u0, 1.5);
  scene.add(fire);
  const place = new THREE.Vector3();
  const from = new THREE.Vector3();
  let before = game.lives;

  return {
    update(dt) {
      flameClock.value += dt;
      const u = stage.unit;
      world.group.scale.setScalar(u / u0);
      world.group.rotation.y += dt * 0.06;
      if (world.clouds) world.clouds.rotation.y += dt * 0.02;
      wall.scale.setScalar(u);
      wall.rotation.z = -game.angle;
      uniforms.flash.value = game.flash;
      uniforms.time.value = stage.time;
      if (game.lives < before) {
        before = game.lives;
        stage.shake = 1;
      }
      fire.intensity = game.hurt * 7 * u;
      fire.position.set(0, 0, u * 0.6);
      const view = stage.view();
      let ship = 0;
      game.things.forEach((t, i) => {
        if (t.done || game.time < t.at) {
          if (i < 36) rocks.hide(i);
          return;
        }
        const cx = Math.cos(t.angle);
        const cy = Math.sin(t.angle);
        const edge = Math.min((view.bx - 0.06) / Math.max(0.001, Math.abs(cx)), (view.by - 0.06) / Math.max(0.001, Math.abs(cy)));
        if (t.d > edge) stage.glow(cx * edge, cy * edge, 0.17, t.friend ? look.other : look.danger, 0.9);
        stage.at(cx * t.d, cy * t.d, 0, place);
        if (t.friend) {
          rocks.hide(i);
          const rig = friends[ship++ % friends.length];
          rig.group.visible = true;
          rig.group.position.copy(place);
          rig.group.lookAt(0, 0, 0);
          rig.group.scale.setScalar((0.17 * u) / 36);
          spin(rig, dt);
          stage.glowAt(place, 0.13 * u, stage.color(look.other), 0.35);
          return;
        }
        rocks.set(i, place, t.size * u * 1.12, t.seed, game.time * 1.4);
        // It burns on its way in: fire at the front and a tail that is left behind
        from.copy(place).multiplyScalar(1 / Math.max(0.001, place.length()));
        const heat = THREE.MathUtils.smoothstep(1.7 - t.d, 0, 0.7);
        stage.glowAt(place, t.size * u * 2.2, stage.color('#FF7A2D'), 0.12 + heat * 0.35);
        for (let k = 0; k < 2; k++) {
          const j = t.size * u * 0.7;
          const back = t.size * u * (0.5 + Math.random());
          stage.speck(
            place.x + from.x * back + (Math.random() - 0.5) * j, place.y + from.y * back + (Math.random() - 0.5) * j, place.z + (Math.random() - 0.5) * j,
            from.x * u * 0.16, from.y * u * 0.16, 0, 0.45 + Math.random() * 0.5, t.size * u * (0.35 + Math.random() * 0.5),
            stage.color(Math.random() < 0.4 ? '#FFC27A' : look.danger), 0.35 + heat * 0.5
          );
        }
      });
      for (; ship < friends.length; ship++) friends[ship].group.visible = false;
      rocks.done();
      for (const b of game.sparks.queue) if (b.count > 14) stage.boom(stage.at(b.x, b.y), b.count > 28 ? 0.13 : 0.075, b.color === look.danger ? 'amenaza' : 'impacto', 3);
      stage.take(game.sparks);
    },
    dispose: () => world.dispose(),
  };
}

// ------------------------------------------------------------------ The tuning

export function tuningView(stage: Stage, game: TuningGame): GameView {
  const { look, scene, studio } = stage;
  stage.nebula(0.8);
  studio.sun.position.set(4, 36, 12);
  studio.sun.intensity = 4;
  scene.environmentIntensity = 0.2;
  const u0 = stage.unit;
  const mine = createWorld(scene, studio.sun.position, 0.46 * u0, 'cientifica', 0xffd27a, { seed: 5, size: 768 });
  const theirs = createWorld(scene, studio.sun.position, 0.46 * u0, look.style, stage.hex(look.other));
  const u = {
    time: { value: 0 }, a: { value: new THREE.Vector2() }, b: { value: new THREE.Vector2() }, near: { value: 0 }, reach: { value: 1 }, burst: { value: 0 },
    mine: { value: stage.color(look.color) }, other: { value: stage.color(look.other) },
  };
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: `varying vec2 vAt; uniform float reach; void main() { vAt = position.xy * vec2(reach * 2.0, 2.4); gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 0.0, 1.0); }`,
      fragmentShader: `uniform float time; uniform vec2 a; uniform vec2 b; uniform float near; uniform float reach; uniform float burst; uniform vec3 mine; uniform vec3 other; varying vec2 vAt;
        ${noise}
        // A thread of plasma: a white heart, a halo and loose filaments around it
        vec3 thread(vec2 w, vec3 tint, float seed, float force) {
          float env = cos(clamp(abs(vAt.x) / (reach + 0.3), 0.0, 1.0) * 1.3);
          float ph = vAt.x * w.x * 2.6 + time * 3.4;
          float y = sin(ph) * w.y * env;
          float slope = cos(ph) * w.y * env * w.x * 2.6;
          float d = abs(vAt.y - y) / sqrt(1.0 + slope * slope);
          float n = noise(vec3(vAt.x * 7.0 - time * 2.6, vAt.y * 4.0, seed + time * 1.3)) - 0.5;
          float d2 = abs(vAt.y - y + n * 0.11) / sqrt(1.0 + slope * slope);
          float heart = exp(-pow(d / 0.0075, 2.0));
          float halo = exp(-d * 30.0) * 0.3 + exp(-d * 8.0) * 0.035;
          float hair = exp(-pow(d2 / 0.0035, 2.0)) * (0.25 + force * 0.6);
          float flow = 0.75 + 0.35 * noise(vec3(vAt.x * 16.0 - time * 11.0, seed, 0.0));
          return mix(tint * tint, vec3(1.0), heart * 0.22) * (heart * 1.5 + halo + hair) * flow;
        }
        void main() {
          vec3 light = thread(b, other, 4.0, 0.1) + thread(a, mine, 11.0, near);
          light *= 1.0 + near * 0.45 + burst * 1.2;
          float fade = 1.0 - smoothstep(reach - 0.22, reach, abs(vAt.x));
          gl_FragColor = vec4(light * fade, 1.0);
          #include <colorspace_fragment>
        }`,
      ...additive,
    })
  );
  sheet.renderOrder = 2;
  scene.add(sheet);
  return {
    update(dt) {
      const view = stage.view();
      const k = stage.unit;
      const goal = game.goal();
      u.time.value = game.time;
      u.a.value.set(game.mine.f, game.mine.a);
      u.b.value.set(goal.f, goal.a);
      u.near.value += ((game.match > game.close ? 1 : 0) - u.near.value) * Math.min(1, dt * 8);
      u.reach.value = view.bx;
      u.burst.value = game.burst;
      sheet.scale.setScalar(k);
      const side = view.bx + 0.06;
      for (const [w, s] of [[mine, -1], [theirs, 1]] as const) {
        w.group.position.copy(stage.at(side * s, 0, -0.25));
        w.group.scale.setScalar(k / u0);
        w.group.rotation.y += dt * 0.05;
        stage.glow((side - 0.33) * s, 0, 0.24, s < 0 ? look.color : look.other, 0.3 + u.near.value * 0.4);
      }
      // Words that travel along the threads
      for (let i = 0; i < 9; i++) {
        const x = (((i / 9 + game.time * 0.13) % 1) * 2 - 1) * (view.bx - 0.2);
        const env = Math.cos(Math.min(1, Math.abs(x) / (view.bx + 0.3)) * 1.3);
        stage.glow(x, -Math.sin(x * game.mine.f * 2.6 + game.time * 3.4) * game.mine.a * env, 0.035, look.color, 0.8);
        stage.glow(-x, Math.sin(x * goal.f * 2.6 - game.time * 3.4) * goal.a * env, 0.035, look.other, 0.8);
      }
      stage.take(game.sparks);
    },
    dispose() {
      mine.dispose();
      theirs.dispose();
    },
  };
}

// ------------------------------------------------------------------ The flight

export function flightView(stage: Stage, game: FlightGame): GameView {
  const { look, scene, studio, camera } = stage;
  stage.free = true;
  stage.nebula(1.2);
  studio.sun.position.set(-34, 26, 6);
  studio.sun.intensity = 5;
  scene.environmentIntensity = 0.4;
  scene.fog = new THREE.FogExp2(0x020308, 0.009);
  const DEEP = 30;
  const rocks = stage.rocks(60, 8);
  const belt = stage.rocks(70, 4);
  const rng = seededRandom(77);
  const around = Array.from({ length: 70 }, () => {
    const a = rng() * Math.PI * 2;
    const r = 15 + rng() * 42;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.7 + 3, z: -rng() * 190, r: 0.35 + rng() ** 3 * 4.5, seed: rng() * 50, turn: rng() };
  });
  const rig = addShip(stage, look.color, buildDetailedVesselRig('colony', stage.hex(look.color), 'piloto', 'closeup', 'cautelosa'), 3.2);
  const lamp = new THREE.PointLight(0xffe2a8, 9, 26, 1.7);
  scene.add(lamp);
  const place = new THREE.Vector3();
  const look3 = new THREE.Vector3(0, -1.2, -14);
  const forward = new THREE.Vector3();
  let before = game.lives;

  return {
    update(dt) {
      flameClock.value += dt;
      const v = stage.view();
      if (game.lives < before) {
        before = game.lives;
        stage.shake = 1;
        stage.boom(rig.group.position, 0.16, 'amenaza', 2.6);
      }
      const j = look.reduceMotion ? 0 : stage.shake ** 2 * 0.4;
      camera.position.set(Math.sin(stage.time * 61) * j, 6.6 + Math.sin(stage.time * 73) * j, 12.5);
      camera.lookAt(look3);
      camera.rotateZ(look.reduceMotion ? 0 : -game.lean * 0.09);
      camera.updateMatrixWorld();
      // As wide, where the ship is, as the rules believe
      camera.getWorldDirection(forward);
      const d = place.set(0, 0, 0).sub(camera.position).dot(forward);
      const k = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * d * v.s) / v.h;

      rig.group.position.set(game.x * k, 0, 0);
      rig.group.rotation.set(0.04, Math.PI - game.lean * 0.5, game.lean * 1.15, 'YXZ');
      rig.group.scale.setScalar((k * 0.46) / 36);
      rig.group.visible = game.safe === 0 || Math.floor(game.time * 14) % 2 === 0;
      spin(rig, dt);
      lamp.position.set(game.x * k, 1.6, -2.5);
      // Where the camera looks, there is the sky
      stage.far.position.y = -205;
      // Two lines of fire that bend when it turns
      for (let i = rig.group.visible ? 0 : 99; i < 40; i++) {
        const back = k * 0.16 + i * 0.1;
        for (const s of [-1, 1]) {
          place.set(game.x * k + s * k * 0.022 - game.lean * i * i * 0.0017, -i * 0.005, back);
          stage.glowAt(place, 0.17 * (1 - i / 60), stage.color(i < 6 ? '#DCEBFF' : '#5FA8FF'), 0.26 * (1 - i / 40) ** 1.5);
        }
      }

      const going = game.speed() * DEEP;
      let n = 0;
      for (const p of game.pieces) {
        const z = (p.y - game.shipY) * DEEP;
        if (z > 11) continue;
        const near = THREE.MathUtils.smoothstep(z, -75, -40);
        place.set(p.x * k, 0, z);
        if (p.light) {
          const beat = 1 + Math.sin(game.time * 7 + p.y * 5) * 0.15;
          stage.glowAt(place, 0.8 * beat, stage.color('#FFC04D'), 0.85 * near);
        } else if (n < 60) {
          rocks.set(n++, place, p.r * k * 1.18, p.seed, game.time * p.spin);
          // A red warning where it would hit
          if (z < 0) stage.glowAt(place, p.r * k * 1.9, stage.color(look.danger), 0.13 + 0.16 * near);
        }
      }
      for (; n < 60; n++) rocks.hide(n);
      rocks.done();
      around.forEach((a, i) => {
        a.z += going * dt;
        if (a.z > 16) a.z -= 200;
        place.set(a.x, a.y, a.z);
        belt.set(i, place, a.r, a.seed, stage.time * 0.2 + a.turn);
      });
      belt.done();
      // Dust that says how fast it goes
      for (let i = 0; i < 3; i++) stage.speck((Math.random() - 0.5) * 34, (Math.random() - 0.35) * 16, -60, 0, 0, going * 2.1, 1.3, 0.05, stage.color('#BFD2FF'), 0.7);
      for (const b of game.sparks.queue) stage.burst(rig.group.position, b.color, b.count, b.force * 0.55);
      game.sparks.queue.length = 0;
    },
  };
}

// ------------------------------------------------------------------ The constellation

function digit(text: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.font = '600 62px "IBM Plex Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, 48, 52);
  return new THREE.CanvasTexture(c);
}

export function constellationView(stage: Stage, game: ConstellationGame): GameView {
  const { look, scene, studio } = stage;
  stage.nebula(1.9);
  studio.sun.intensity = 0.4;
  const spikes = createStarDiffractionTexture();
  const hues = ['#9DB8FF', '#FFF1D8', '#FFC48A', '#CFE0FF', '#FF9E7A', '#FFF7E8', '#8FD0FF'];
  const stars = game.stars.map((_, i) => {
    const body = createStarSurface(1, hues[i]);
    const flare = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: spikes, color: stage.color(hues[i]).clone(), ...additive })
    );
    const number = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: digit(String(i + 1)), transparent: true, depthWrite: false }));
    scene.add(body, flare, number);
    return { body, flare, number, hue: hues[i] };
  });
  const threadMaterial = (power: number, color: string) =>
    new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, color: { value: stage.color(color) }, power: { value: power } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float time; uniform vec3 color; uniform float power; varying vec2 vUv; ${noise}
        void main() {
          float n = noise(vec3(vUv.x * 9.0 - time * 1.6, time, 3.0)) - 0.5;
          float d = abs(vUv.y - 0.5 + n * 0.16 * sin(vUv.x * 3.14159)) * 2.0;
          float light = exp(-pow(d / 0.1, 2.0)) * 1.6 + exp(-d * 5.0) * 0.28;
          gl_FragColor = vec4(mix(color, vec3(1.0), exp(-pow(d / 0.06, 2.0)) * 0.6) * light * power * smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x)), 1.0);
          #include <colorspace_fragment>
        }`,
      ...additive,
    });
  const quiet = game.stars.map(() => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), threadMaterial(0.1, '#8FA8FF')));
  const said = Array.from({ length: 10 }, () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1), threadMaterial(1.5, look.color)));
  scene.add(...quiet, ...said);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const join = (mesh: THREE.Mesh, i: number, j: number, width: number) => {
    stage.at(game.stars[i].x, game.stars[i].y, -0.02, a);
    stage.at(game.stars[j].x, game.stars[j].y, -0.02, b);
    mesh.visible = true;
    mesh.position.copy(a).lerp(b, 0.5);
    mesh.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
    mesh.scale.set(a.distanceTo(b), width * stage.unit, 1);
    (mesh.material as THREE.ShaderMaterial).uniforms.time.value = game.time + i;
  };

  return {
    update(dt) {
      cosmicClock.value += dt * 3;
      const k = stage.unit;
      const mine = game.mode === 'repetir';
      game.stars.forEach((s, i) => {
        const m = stars[i];
        const beat = 1 + Math.sin(game.time * 2 + i) * 0.05 + s.lit * 0.75;
        stage.at(s.x, s.y, 0, m.body.position);
        m.body.scale.setScalar(0.032 * k * beat);
        m.body.rotation.y += dt * 0.5;
        m.flare.position.copy(m.body.position);
        m.flare.scale.setScalar(k * (0.5 + s.lit * 1.1 + (mine ? 0.08 : 0)));
        (m.flare.material as THREE.MeshBasicMaterial).color.copy(stage.color(m.hue)).multiplyScalar(1.6 + s.lit * 5);
        stage.at(s.x * 1.26, s.y * 1.26, 0, m.number.position);
        m.number.scale.setScalar(0.17 * k);
        (m.number.material as THREE.MeshBasicMaterial).opacity = mine ? 0.95 : 0.35;
        stage.glow(s.x, s.y, 0.13 + 0.42 * s.lit, m.hue, 0.7 + s.lit * 0.8);
        join(quiet[i], i, (i + 1) % game.stars.length, 0.035);
      });
      said.forEach((mesh, i) => {
        if (mine && i < game.done - 1) join(mesh, game.order[i], game.order[i + 1], 0.07);
        else mesh.visible = false;
      });
      if (game.wrong > 0) stage.glow(0, 0, 1.9, look.danger, game.wrong * 0.3, -0.5);
      stage.take(game.sparks);
    },
  };
}

// ------------------------------------------------------------------ The sling

export function slingView(stage: Stage, game: SlingGame): GameView {
  const { look, scene, studio } = stage;
  stage.nebula(1.3);
  studio.sun.position.set(-36, 18, 14);
  studio.sun.intensity = 4.4;
  scene.environmentIntensity = 0.3;
  const u0 = stage.unit;
  const world = createWorld(scene, studio.sun.position, 0.1 * u0, look.style, stage.hex(look.other));
  const holes = game.wells.map((w, i) => {
    const hole = createBlackHole(w.r * u0 * 0.5, w.r * u0 * 3.9, 90);
    hole.rotation.set(0.36 + i * 0.08, 0, -0.3 + i * 0.35);
    scene.add(hole);
    return hole;
  });
  const rocks = stage.rocks(1, 14);
  const place = new THREE.Vector3();
  return {
    update(dt) {
      cosmicClock.value += dt;
      const k = stage.unit;
      holes.forEach((h, i) => {
        stage.at(game.wells[i].x, game.wells[i].y, 0, h.position);
        h.scale.setScalar(k / u0);
      });
      stage.at(game.goal.x, game.goal.y, 0, world.group.position);
      world.group.scale.setScalar(k / u0);
      world.group.rotation.y += dt * 0.2;

      // The ring it has to reach: beads of light that turn
      const grow = 1 + Math.min(0.6, game.won * 0.7);
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2 + stage.time * 0.35;
        stage.glow(game.goal.x + Math.cos(a) * game.ring * grow, game.goal.y + Math.sin(a) * game.ring * grow, i % 4 ? 0.017 : 0.034, '#FFE08A', game.won ? 1.5 : 0.9);
      }
      game.old.forEach((t, n) => {
        for (let i = 0; i < t.length; i += 2) stage.glow(t[i].x, t[i].y, 0.016, look.danger, 0.25 + n * 0.1);
      });
      const flying = game.flying;
      if (flying) {
        game.trail.forEach((p, i) => {
          if (i % 2 === 0) stage.glow(p.x, p.y, 0.05, look.color, (i / game.trail.length) * 0.55);
        });
        stage.at(flying.x, flying.y, 0, place);
        rocks.set(0, place, 0.05 * k, 3.1, stage.time * 4);
        stage.glowAt(place, 0.13 * k, stage.color(look.color), 0.55);
        for (let i = 0; i < 3; i++) {
          stage.speck(place.x, place.y, place.z, (-flying.vx * 0.3 + (Math.random() - 0.5) * 0.3) * k, (flying.vy * 0.3 + (Math.random() - 0.5) * 0.3) * k, 0, 0.5, 0.022 * k, stage.color('#FFC98A'), 0.8);
        }
      } else if (!game.result && !game.won) {
        for (const d of game.preview()) stage.glow(d.x, d.y, 0.03, '#FFFFFF', 0.9 * (1 - d.k));
        stage.at(game.from.x, game.from.y, 0, place);
        rocks.set(0, place, 0.055 * k, 3.1, stage.time * 0.7);
        stage.glowAt(place, 0.16 * k, stage.color(look.color), 0.4);
      } else rocks.hide(0);
      rocks.done();
      for (const b of game.sparks.queue) if (b.count > 20) stage.boom(stage.at(b.x, b.y), 0.09, b.color === look.danger ? 'amenaza' : 'milagro', 2.8);
      stage.take(game.sparks);
    },
    dispose: () => world.dispose(),
  };
}
