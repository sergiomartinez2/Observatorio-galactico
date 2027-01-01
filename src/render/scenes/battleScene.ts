import * as THREE from 'three';
import { WIDE, type Battle } from '../../games/battle';
import type { ThreatId } from '../../types/simulation';
import type { Studio } from '../studio';
import { createStrikeEffect, type StrikeEffect } from '../strikes';
import { createThreatBody } from '../threat';
import { createFleets, type FleetLook } from './fleets';
import { THREAT_LIGHT } from './finalScene';

/** Draws the last battle. The board of the game is a plane that stands between the fleets and the enemy. */

const EYE = 30;
const PLANE = 3;
const MAX_SHOTS = 48;

export interface BattleView {
  /** From a point of the window, -1..1 each way, to a point of the board. */
  toBoard(nx: number, ny: number): { x: number; y: number };
  update(battle: Battle, elapsed: number, dt: number): void;
  dispose(): void;
}

export function buildBattleScene(studio: Studio, threat: ThreatId, threatColor: string, looks: FleetLook[], still: boolean): BattleView {
  const { scene, camera, sun } = studio;
  scene.environmentIntensity = 0.35;
  sun.position.set(30, 22, 34);
  sun.intensity = 2.2;

  const enemy = new THREE.Vector3(0, 9, -50);
  const light = THREAT_LIGHT[threat];
  const body = createThreatBody(threat, threat === 'marea' ? 7 : 8, light, 5200);
  body.group.position.copy(enemy);
  scene.add(body.group);
  const fleets = createFleets(scene, looks, enemy, { low: -9, spread: 12 });

  // ---------------------------------------------------------------- The shots and where they will fall
  const hot = new THREE.Color(threatColor);
  const ball = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(0.34, 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    MAX_SHOTS
  );
  const halo = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      uniforms: { color: { value: hot } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 color; varying vec2 vUv; void main() { float d = length(vUv) * 2.0; gl_FragColor = vec4(mix(color, vec3(1.0), pow(max(0.0, 1.0 - d * 1.6), 2.0)) * pow(max(0.0, 1.0 - d), 2.2) * 2.2, 1.0);
        #include <colorspace_fragment>
      }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
    MAX_SHOTS * 5
  );
  const ringGeometry = new THREE.RingGeometry(0.86, 1, 48);
  const mark = new THREE.InstancedMesh(
    ringGeometry,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    MAX_SHOTS * 2
  );
  for (const m of [ball, halo, mark]) {
    m.frustumCulled = false;
    m.count = 0;
    scene.add(m);
  }

  // ---------------------------------------------------------------- The person
  const me = new THREE.Group();
  const heart = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.9, 2.1), toneMapped: false }));
  const aura = new THREE.Mesh(
    new THREE.CircleGeometry(1, 64),
    new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, hit: { value: 0 } },
      vertexShader: `varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform float time; uniform float hit; varying vec2 vAt;
        void main() {
          float r = length(vAt); float a = atan(vAt.y, vAt.x);
          float edge = exp(-pow((r - 0.93) * 17.0, 2.0)) * (0.75 + 0.25 * sin(a * 12.0 + time * 3.0));
          float inside = pow(r, 3.0) * 0.28 * step(r, 0.97) + exp(-r * 5.0) * 0.7;
          vec3 c = mix(vec3(1.0, 0.86, 0.5), vec3(1.0), hit);
          gl_FragColor = vec4(c * (edge * (1.4 + hit * 2.5) + inside * (1.0 + hit)), 1.0);
          #include <colorspace_fragment>
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const glowLight = new THREE.PointLight(0xffe2a0, 60, 26, 1.6);
  me.add(heart, aura, glowLight);
  scene.add(me);
  const trail: THREE.Vector3[] = Array.from({ length: 14 }, () => new THREE.Vector3(0, -3, PLANE));

  // ---------------------------------------------------------------- Where it can be hurt
  const star = new THREE.Group();
  const starRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const starCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 3.4, 3.1), toneMapped: false }));
  star.add(starRing, starCore);
  scene.add(star);

  // Kept hidden, so the first burst does not stop the battle to be prepared
  const spare = createStrikeEffect('impacto', 0xffe2a0, new THREE.Vector3(0, 0, 1), 7, 0.8);
  spare.group.visible = false;
  scene.add(spare.group);
  const effects: Array<{ effect: StrikeEffect; age: number }> = [];
  const burst = (x: number, y: number, kind: 'impacto' | 'milagro' | 'amenaza', size: number) => {
    if (effects.length > 10) return;
    const effect = createStrikeEffect(kind, 0xffe2a0, new THREE.Vector3(0, 0.3, 1), 7, 0.8);
    effect.group.position.set(x, y, PLANE - 0.5);
    effect.group.scale.setScalar(size * grain);
    // Only the fire: its waves would be taken for the rings that say where to go
    for (const extra of effect.group.children.slice(1)) extra.visible = false;
    scene.add(effect.group);
    effects.push({ effect, age: 0 });
  };

  // The pulse: a thin wave that sweeps the board without hiding it
  const wave = new THREE.Mesh(
    new THREE.RingGeometry(0.965, 1, 96),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.9, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  );
  wave.visible = false;
  scene.add(wave);
  let waveAge = 9;
  let waveSize = 1;

  let scaleX = 10;
  let scaleY = 10;
  let grain = 1;
  let hit = 0;
  let shake = 0;
  let broken = 0;
  let pain = 0;
  const fit = () => {
    const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (EYE - PLANE);
    // Inside the window, leaving room for the bars above and below
    scaleX = Math.min((halfH * camera.aspect * 0.9) / WIDE, 11);
    scaleY = halfH * 0.78;
    // On a narrow screen everything is drawn smaller
    grain = Math.min(1, Math.sqrt(scaleX * scaleY) / 10);
  };
  fit();

  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const size = new THREE.Vector3();
  const color = new THREE.Color();
  const white = new THREE.Color(0xffffff);

  return {
    toBoard(nx, ny) {
      const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * (EYE - PLANE);
      return { x: (nx * halfH * camera.aspect) / scaleX, y: (ny * halfH) / scaleY };
    },
    update(battle, elapsed, dt) {
      fit();
      hit = Math.max(0, hit - dt * 4);
      shake = Math.max(0, shake - dt * 1.9);
      pain = Math.max(0, pain - dt * 1.5);
      for (const e of battle.events) {
        const x = e.x * scaleX;
        const y = e.y * scaleY;
        if (e.kind === 'parado') {
          hit = 1;
          burst(x, y, 'milagro', e.heavy ? 1.5 : 0.85);
        } else if (e.kind === 'herida') {
          shake = Math.min(1, shake + (e.heavy ? 0.8 : 0.45));
          burst(x, y, 'amenaza', e.heavy ? 2.4 : 1.5);
        } else if (e.kind === 'golpe') {
          hit = 1;
          pain = 1;
          shake = Math.min(1, shake + 0.25);
          burst(x, y, 'milagro', 2.2);
        } else if (e.kind === 'pulso' || e.kind === 'sacrificio') {
          wave.position.set(x, y, PLANE);
          waveAge = 0;
          waveSize = e.kind === 'pulso' ? 26 : 40;
          hit = 1;
          pain = 1;
          shake = Math.max(shake, e.kind === 'pulso' ? 0.3 : 1);
        } else if (e.kind === 'furia') shake = 0.8;
      }

      // The enemy: smaller and more torn the worse it is doing
      if (battle.over === 'gana') broken = Math.min(1, broken + dt * 0.45);
      const whole = 15 + (1 - battle.enemy) * 2.5;
      body.group.scale.setScalar(whole * (1 + pain * 0.12 * Math.sin(elapsed * 50)));
      body.update(elapsed * 1.4, Math.max(broken, (1 - battle.enemy) * 0.12 + pain * 0.05));
      body.setPower(light * (1.15 + pain * 1.3));

      const calm = battle.time < 1.2 ? battle.time / 1.2 : 1;
      fleets.update(elapsed + 2, battle.over ? 0 : calm * (0.55 + 0.45 * Math.sin(elapsed * 1.7) ** 2), () => (1 - battle.fleet) * 0.92);

      let balls = 0;
      let halos = 0;
      let marks = 0;
      turn.identity();
      for (const s of battle.shots) {
        if (balls >= MAX_SHOTS) break;
        const k = Math.min(1, s.age / s.life);
        const go = k * k * (1.5 - 0.5 * k);
        const tx = s.x * scaleX;
        const ty = s.y * scaleY;
        const big = s.heavy ? 1.8 : 1;
        for (let j = 0; j < 5; j++) {
          const g = Math.max(0, go - j * 0.035);
          at.set(
            THREE.MathUtils.lerp(enemy.x + s.fx * 16, tx, g),
            THREE.MathUtils.lerp(enemy.y, ty, g) + Math.sin(g * Math.PI) * 3.5,
            THREE.MathUtils.lerp(enemy.z + 8, PLANE, g)
          );
          if (j === 0) ball.setMatrixAt(balls++, matrix.compose(at, turn, size.setScalar(big * grain)));
          halo.setMatrixAt(halos++, matrix.compose(at, turn, size.setScalar((2.9 - j * 0.4) * big * grain)));
        }
        // Where it will fall: a ring that closes, and turns from white to red as time runs out
        const urgent = THREE.MathUtils.smoothstep(k, 0.35, 0.95);
        color.copy(white).lerp(hot, urgent).multiplyScalar(0.35 + urgent * 1.5);
        at.set(tx, ty, PLANE);
        mark.setColorAt(marks, color);
        mark.setMatrixAt(marks++, matrix.compose(at, turn, size.setScalar((0.75 + (1 - k) * 2.3) * big * grain)));
        mark.setColorAt(marks, color);
        mark.setMatrixAt(marks++, matrix.compose(at, turn, size.setScalar(0.5 * big * grain)));
      }
      ball.count = balls;
      halo.count = halos;
      mark.count = marks;
      for (const m of [ball, halo, mark]) m.instanceMatrix.needsUpdate = true;
      if (mark.instanceColor) mark.instanceColor.needsUpdate = true;

      me.position.set(battle.orb.x * scaleX, battle.orb.y * scaleY, PLANE);
      me.visible = battle.over !== 'pierde';
      const reach = battle.reach * Math.min(Math.sqrt(scaleX * scaleY), scaleX * 1.6);
      aura.scale.setScalar(reach * (1 + hit * 0.12));
      (aura.material as THREE.ShaderMaterial).uniforms.time.value = elapsed;
      (aura.material as THREE.ShaderMaterial).uniforms.hit.value = hit;
      heart.scale.setScalar(grain * (battle.sacrificed ? 1.9 : 1) * (1 + Math.sin(elapsed * 5) * 0.07 + hit * 0.3));
      glowLight.intensity = 60 + hit * 160 + (battle.sacrificed ? 120 : 0);
      trail.pop();
      trail.unshift(me.position.clone());
      if (me.visible) {
        for (let i = 1; i < trail.length && halos < MAX_SHOTS * 5; i += 2) {
          halo.setMatrixAt(halos++, matrix.compose(trail[i], turn, size.setScalar(0.9 * (1 - i / trail.length))));
        }
        halo.count = halos;
      }

      star.visible = battle.opening !== null;
      if (battle.opening) {
        const o = battle.opening;
        const left = 1 - o.age / o.life;
        star.position.set(o.x * scaleX, o.y * scaleY, PLANE);
        starRing.scale.setScalar((0.9 + left * 1.9) * grain);
        starRing.rotation.z = elapsed * 1.6;
        starCore.rotation.set(elapsed * 2, elapsed * 2.6, 0);
        starCore.scale.setScalar((0.9 + Math.sin(elapsed * 12) * 0.16) * grain);
      }

      for (let i = effects.length - 1; i >= 0; i--) {
        effects[i].age += dt * 1.7;
        if (effects[i].effect.update(effects[i].age)) continue;
        effects[i].effect.dispose();
        effects.splice(i, 1);
      }

      waveAge += dt;
      wave.visible = waveAge < 0.8;
      if (wave.visible) {
        const k = waveAge / 0.8;
        wave.scale.setScalar(waveSize * (1 - (1 - k) ** 2.4));
        (wave.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      }

      const jolt = still ? 0 : shake * shake * 0.55;
      camera.position.set(Math.sin(elapsed * 61) * jolt, Math.sin(elapsed * 73) * jolt, EYE);
      camera.lookAt(camera.position.x, camera.position.y, 0);
      const end = battle.over === 'pierde' ? Math.max(0.08, 1 - broken) : 1;
      studio.renderer.toneMappingExposure = (1 + hit * 0.06) * end;
    },
    dispose() {
      body.dispose();
      spare.dispose();
      fleets.dispose();
      for (const e of effects) e.effect.dispose();
      for (const m of [ball, halo, mark]) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
        m.dispose();
      }
    },
  };
}
