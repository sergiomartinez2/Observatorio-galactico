import * as THREE from 'three';
import { createInstanceBatch, withInstanceAlpha } from '../batches';
import { ball, box, hullShape, Kit, pipe, plate, ring, tube } from '../models/kit';
import { createFinishes, getRockTextures, type Finish, type Style } from '../models/materials';
import { fbm3, seededRandom } from '../noise';
import type { Studio } from '../studio';
import { createFlame, flameClock } from '../vesselMeshBuilder3D';

/** Spaceport at dusk: a fleet of rockets takes off among smoke and fire. */

const SKY: Record<Style, { zenith: number; horizon: number; ground: number }> = {
  cientifica: { zenith: 0x040b1c, horizon: 0x2a86a8, ground: 0x24444a },
  industrial: { zenith: 0x0a0506, horizon: 0xb8481c, ground: 0x3a2a22 },
  cautelosa: { zenith: 0x060714, horizon: 0x5b4da0, ground: 0x4a5064 },
};

/** Air that glows on the horizon where the star has just set. */
function createSky(style: Style): THREE.Mesh {
  const { zenith, horizon } = SKY[style];
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 48, 32),
    new THREE.ShaderMaterial({
      uniforms: { zenith: { value: new THREE.Color(zenith) }, horizon: { value: new THREE.Color(horizon) } },
      vertexShader: `
        varying vec3 vDir;
        void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform vec3 zenith;
        uniform vec3 horizon;
        varying vec3 vDir;
        void main() {
          float up = clamp(vDir.y, 0.0, 1.0);
          float sun = pow(clamp(dot(normalize(vDir), normalize(vec3(-0.45, 0.03, -1.0))), 0.0, 1.0), 9.0);
          vec3 c = mix(horizon * (0.55 + sun * 1.5), zenith, pow(up, 0.42));
          gl_FragColor = vec4(c, 1.0 - smoothstep(0.12, 0.75, up) * 0.75);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      fog: false,
    })
  );
  sky.renderOrder = -2;
  return sky;
}

/** Two-stage rocket that stands on y = 0, about five units tall. It is built lying along Z. */
function buildRocket(style: Style): Kit {
  const kit = new Kit(1.8);
  const nose = style === 'cautelosa' ? 6 : 28;
  kit.add('hull', tube(0.34, 0.36, 2.2, nose), { at: [0, 0, 1.45] });
  kit.add('dark', tube(0.35, 0.35, 0.14, nose), { at: [0, 0, 2.62] });
  kit.add('hull', tube(0.3, 0.34, 1.1, nose), { at: [0, 0, 3.24] });
  kit.add('windows', tube(0.313, 0.322, 0.22, nose), { at: [0, 0, 3.3] });
  kit.add('paint', hullShape([[3.78, 0.3], [4.15, 0.27], [4.55, 0.16], [4.9, 0.01]], nose));
  kit.add('glow', ring(0.352, 0.012, 6, 40), { at: [0, 0, 2.5] });
  kit.around(4, () => {
    kit.add('hull', hullShape([[0.12, 0.13], [0.4, 0.145], [1.7, 0.135], [2.1, 0.09], [2.3, 0.01]], 18), { at: [0, 0.48, 0] });
    kit.add('dark', tube(0.09, 0.14, 0.2, 18, true), { at: [0, 0.48, 0.04] });
    kit.add('paint', ring(0.142, 0.014, 6, 24), { at: [0, 0.48, 1.5] });
    kit.add('dark', box(0.05, 0.12, 0.3), { at: [0, 0.36, 1.2] });
  });
  kit.around(
    4,
    () => kit.add('paint', plate([[0, 0], [0.5, -0.15], [0.5, 0.2], [0, 0.95]], 0.03, 0.01), { at: [0.33, 0, 0.35] }),
    Math.PI / 4
  );
  kit.add('dark', tube(0.17, 0.3, 0.32, 26, true), { at: [0, 0, 0.2] });
  kit.add('engine', tube(0.15, 0.15, 0.03, 20), { at: [0, 0, 0.33] });
  return kit;
}

function buildPad(kit: Kit, x: number, z: number): void {
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];
  kit.add('dark', tube(1.45, 1.75, 0.35, 8), { at: [x, 0.1, z], turn: up });
  kit.add('hull', tube(1.1, 1.2, 0.12, 8), { at: [x, 0.33, z], turn: up });
  kit.add('glow', ring(1.42, 0.02, 6, 8), { at: [x, 0.29, z], turn: up });
  // Service tower: four posts, floors and braces
  const tx = x - 1.35;
  for (const [dx, dz] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) {
    kit.add('dark', box(0.06, 5.2, 0.06), { at: [tx + dx, 2.6, z + dz] });
  }
  for (let f = 0; f < 6; f++) {
    const y = 0.6 + f * 0.86;
    kit.add('dark', box(0.52, 0.05, 0.52), { at: [tx, y, z] });
    kit.add('dark', box(0.03, 0.95, 0.03), { at: [tx, y + 0.42, z + 0.23], turn: [0, 0, f % 2 ? 0.5 : -0.5] });
    kit.add('dark', box(0.03, 0.95, 0.03), { at: [tx + 0.23, y + 0.42, z], turn: [f % 2 ? 0.5 : -0.5, 0, 0] });
  }
  for (const y of [2.3, 3.6]) kit.add('paint', box(0.62, 0.09, 0.16), { at: [tx + 0.52, y, z] });
  kit.add('glow', ball(0.05, 10), { at: [tx, 5.3, z] });
}

function createSmokeTexture(): THREE.CanvasTexture {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x / S - 0.5) * 2;
      const dy = (y / S - 0.5) * 2;
      const d = Math.hypot(dx, dy) + (fbm3(x / 22, y / 22, 4, 4) - 0.5) * 0.75;
      const i = (y * S + x) * 4;
      const light = 170 + fbm3(x / 16, y / 16, 9, 4) * 85 - dy * 26;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = light;
      img.data[i + 3] = 255 * (1 - THREE.MathUtils.smoothstep(d, 0.25, 0.92));
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildLaunchScene(studio: Studio, style: Style, accent: number, duration: number): (elapsed: number, dt: number) => void {
  const { scene, camera, sun } = studio;
  const finishes = createFinishes(accent, style, true) as Record<Finish, THREE.Material>;
  const palette = SKY[style];
  const fire = new THREE.Color(style === 'cientifica' ? 0x58c8ff : style === 'cautelosa' ? 0xa58cff : 0xff8a33);

  scene.add(createSky(style));
  scene.fog = new THREE.FogExp2(new THREE.Color(palette.horizon).multiplyScalar(0.28), 0.0085);
  scene.environmentIntensity = 0.45;
  sun.position.set(-26, 13, -34);
  sun.color.set(palette.horizon).lerp(new THREE.Color(0xffffff), 0.45);
  sun.intensity = 2.4;
  const fill = new THREE.DirectionalLight(0xbfd4ff, 0.9);
  fill.position.set(12, 10, 18);
  scene.add(fill);

  // Ground that curves away, with mountains around the port
  const rock = getRockTextures();
  const land = new THREE.PlaneGeometry(420, 420, 170, 170).rotateX(-Math.PI / 2);
  const p = land.getAttribute('position');
  const uv = land.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const d = Math.hypot(x, z + 6);
    const wild = THREE.MathUtils.smoothstep(d, 26, 95);
    const ridge = 1 - Math.abs(fbm3(x * 0.021 + 5, 2, z * 0.021, 5) * 2 - 1);
    p.setY(i, wild * (ridge * 34 - 12) - d * d * 0.00026 + (fbm3(x * 0.3, 1, z * 0.3, 2) - 0.5) * 0.25 * wild);
    uv.setXY(i, x * 0.09, z * 0.09);
  }
  land.computeVertexNormals();
  const ground = new THREE.Mesh(
    land,
    new THREE.MeshStandardMaterial({ color: palette.ground, map: rock.map, normalMap: rock.normalMap, roughness: 0.95 })
  );
  ground.receiveShadow = true;
  scene.add(ground);

  const rng = seededRandom(2718);
  const port = new Kit(2.4);
  const template = buildRocket(style).build(finishes);
  template.rotation.x = -Math.PI / 2;
  const rockets = Array.from({ length: 14 }, (_, i) => {
    const row = Math.floor(i / 5);
    const col = i % 5;
    const x = (col - 2) * 5.4 + (row % 2) * 2.3 + (rng() - 0.5) * 0.6;
    const z = -row * 6.4 - 2;
    buildPad(port, x, z);
    const group = new THREE.Group();
    group.add(template.clone(true));
    group.position.set(x, 0.4, z);
    const flame = createFlame(fire, 0.27, 5.4, 9);
    flame.rotation.x = -Math.PI / 2;
    flame.position.y = 0.12;
    flame.visible = false;
    group.add(flame);
    group.traverse((o) => {
      if (o instanceof THREE.Mesh && o !== flame) o.castShadow = o.receiveShadow = true;
    });
    scene.add(group);
    return { group, flame, x, z, delay: 0.5 + col * 0.38 + row * 0.7, accel: 2.7 + (i % 3) * 0.55 };
  });

  // Control tower, tanks and floodlights at the sides
  const up: [number, number, number] = [-Math.PI / 2, 0, 0];
  for (const side of [-1, 1]) {
    const bx = side * 17.5;
    port.add('hull', tube(0.7, 1.2, 6, 24), { at: [bx, 3, -8], turn: up });
    port.add('dark', tube(1.7, 1.1, 0.7, 32), { at: [bx, 6.3, -8], turn: up });
    port.add('windows', tube(1.72, 1.72, 0.5, 32), { at: [bx, 6.85, -8], turn: up });
    port.add('dark', tube(1.2, 1.75, 0.3, 32), { at: [bx, 7.25, -8], turn: up });
    port.add('glow', ball(0.09, 12), { at: [bx, 8.2, -8] });
    port.add('dark', tube(0.03, 0.03, 0.9, 8), { at: [bx, 7.8, -8], turn: up });
    for (let k = 0; k < 3; k++) {
      port.add('hull', ball(1.15, 28), { at: [bx + side * (2.6 + k * 2.7), 1.35, -3 - k * 2.4] });
      port.add('dark', ring(1.16, 0.06, 6, 40), { at: [bx + side * (2.6 + k * 2.7), 1.35, -3 - k * 2.4], turn: up });
    }
    port.add('gold', pipe([[bx + side * 1.6, 0.4, -3], [bx - side * 1, 0.3, -3.4], [bx - side * 4, 0.25, -3]], 0.1, 20));
  }
  const built = port.build(finishes);
  built.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
  });
  scene.add(built);

  // Smoke: soft puffs that always face the camera, lit from inside by the fire while they are young
  const smoke = createInstanceBatch(
    new THREE.PlaneGeometry(1, 1),
    withInstanceAlpha(new THREE.MeshBasicMaterial({ map: createSmokeTexture(), transparent: true, depthWrite: false }), true)
  );
  scene.add(smoke.object);
  interface Puff {
    at: THREE.Vector3;
    drift: THREE.Vector3;
    age: number;
    life: number;
    size: number;
  }
  const puffs: Puff[] = [];
  const cold = new THREE.Color(palette.horizon).lerp(new THREE.Color(0x8f98a8), 0.62).multiplyScalar(0.62);
  const tint = new THREE.Color();
  let debt = 0;

  const blaze = new THREE.PointLight(fire, 0, 70, 1.7);
  scene.add(blaze);

  const eye = new THREE.Vector3(13.5, 1.6, 15);
  const look = new THREE.Vector3(0, 3, -6);
  camera.position.copy(eye);

  return (elapsed, dt) => {
    flameClock.value = elapsed;
    let lead = 3;
    let burning = 0;
    let low = 0;
    debt += dt;
    const emit = debt > 0.05;
    if (emit) debt = 0;
    for (const r of rockets) {
      const t = elapsed - r.delay;
      if (t < -0.45) continue;
      r.flame.visible = true;
      const throttle = THREE.MathUtils.clamp((t + 0.45) * 1.6, 0.15, 1);
      r.flame.scale.set(throttle, throttle, throttle * (0.93 + Math.sin(elapsed * 37 + r.x) * 0.07));
      burning++;
      if (t > 0) {
        const climb = 0.5 * r.accel * t * t;
        r.group.position.y = 0.4 + climb;
        r.group.rotation.z = -Math.min(0.3, t * 0.03);
        r.group.position.x = r.x + t * t * 0.13;
        lead = Math.max(lead, Math.min(60, climb));
      }
      const y = r.group.position.y;
      if (y < 9) low++;
      if (!emit || y > 75) continue;
      const nearGround = y < 6;
      for (let k = 0; k < (nearGround ? 3 : 1); k++) {
        const a = rng() * Math.PI * 2;
        puffs.push({
          at: new THREE.Vector3(r.group.position.x + (rng() - 0.5) * 0.4, nearGround ? 0.5 : y - 4.4, r.z + (rng() - 0.5) * 0.4),
          drift: nearGround
            ? new THREE.Vector3(Math.cos(a) * (2.4 + rng() * 2.4), 0.5 + rng() * 0.9, Math.sin(a) * (2.4 + rng() * 2.4))
            : new THREE.Vector3((rng() - 0.5) * 0.5, -1.4, (rng() - 0.5) * 0.5),
          age: 0,
          life: nearGround ? 3.4 + rng() * 2 : 2.4 + rng(),
          size: nearGround ? 1.3 + rng() : 0.7 + rng() * 0.4,
        });
      }
    }
    for (let i = puffs.length - 1; i >= 0; i--) {
      const f = puffs[i];
      f.age += dt;
      if (f.age > f.life) {
        puffs[i] = puffs[puffs.length - 1];
        puffs.pop();
        continue;
      }
      f.at.addScaledVector(f.drift, dt);
      f.drift.multiplyScalar(1 - dt * 0.75);
    }
    // Far ones first, so the near ones blend over them
    const distance = (f: Puff) => f.at.distanceToSquared(camera.position);
    puffs.sort((a, b) => distance(b) - distance(a));
    smoke.begin();
    for (const f of puffs) {
      const t = f.age / f.life;
      const young = Math.max(0, 1 - f.age * 2.4);
      tint.copy(cold).lerp(fire, young * 0.75).multiplyScalar(1 + young * 2.6);
      smoke.push(f.at, f.size * (1 + f.age * 1.9), tint, Math.min(1, f.age * 6) * (1 - t) ** 1.3 * 0.62);
    }
    smoke.end();

    blaze.intensity = low * 26 * (0.85 + Math.sin(elapsed * 31) * 0.1 + Math.sin(elapsed * 47) * 0.05);
    blaze.position.set(0, 2.2, -4);

    const t = THREE.MathUtils.smootherstep(elapsed / duration, 0, 1);
    const shake = Math.min(1, burning / 5) * (1 - t) * 0.045;
    eye.set(THREE.MathUtils.lerp(13.5, 6.5, t), THREE.MathUtils.lerp(1.6, 11, t), THREE.MathUtils.lerp(15, 25, t));
    camera.position.set(eye.x + Math.sin(elapsed * 53) * shake, eye.y + Math.sin(elapsed * 61) * shake, eye.z);
    look.y = THREE.MathUtils.damp(look.y, Math.min(34, 3 + lead * 0.52), 1.6, dt);
    camera.lookAt(look);
  };
}
