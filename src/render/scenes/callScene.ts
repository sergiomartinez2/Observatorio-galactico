import * as THREE from 'three';
import type { CallMood } from '../../types/simulation';
import type { Stage } from '../games/stage';
import { createBeing } from '../models/beings';
import type { Style } from '../models/materials';
import { enableShadows } from '../studio';
import type { FleetLook } from './fleets';
import { createWorld } from './world';

/*
 * Two rulers on a call. Each one is a projection made of light, with its own world behind, and how it
 * feels is told by everything at once: the colour of its light, how it stands, how it moves and what
 * floats around it.
 */

export const MOOD_COLOR: Record<CallMood, string> = {
  contento: '#FFD76B',
  tranquilo: '#BFE3FF',
  enfadado: '#FF4436',
  asustado: '#7FA8FF',
  triste: '#8497B8',
  desconfiado: '#B7D06A',
  burlon: '#FF9BE0',
  orgulloso: '#FFC53D',
};

interface Body {
  /** Forwards when positive, like somebody who shouts or hangs their head. */
  lean: number;
  /** Towards the other one when positive. */
  turn: number;
  lift: number;
  size: number;
  shake: number;
  pace: number;
  /** Small jumps of who is enjoying it. */
  hop: number;
  sway: number;
  effort: number;
  light: number;
}

const BODY: Record<CallMood, Body> = {
  contento: { lean: 0.02, turn: 0.42, lift: 0.03, size: 1.02, shake: 0, pace: 1.25, hop: 0.035, sway: 0.04, effort: 0.55, light: 1.15 },
  tranquilo: { lean: 0, turn: 0.38, lift: 0, size: 1, shake: 0, pace: 0.85, hop: 0, sway: 0.015, effort: 0.22, light: 0.9 },
  enfadado: { lean: 0.24, turn: 0.55, lift: 0, size: 1.1, shake: 0.011, pace: 2.1, hop: 0, sway: 0, effort: 1, light: 1.35 },
  asustado: { lean: -0.2, turn: 0.12, lift: -0.05, size: 0.92, shake: 0.008, pace: 2.4, hop: 0, sway: 0, effort: 0.2, light: 0.62 },
  triste: { lean: 0.34, turn: 0.2, lift: -0.07, size: 0.95, shake: 0, pace: 0.45, hop: 0, sway: 0.01, effort: 0.04, light: 0.5 },
  desconfiado: { lean: 0.07, turn: -0.3, lift: 0, size: 0.99, shake: 0, pace: 0.6, hop: 0, sway: 0.02, effort: 0.12, light: 0.7 },
  burlon: { lean: -0.06, turn: 0.35, lift: 0.01, size: 1.02, shake: 0, pace: 1.5, hop: 0.012, sway: 0.15, effort: 0.5, light: 1.05 },
  orgulloso: { lean: -0.15, turn: 0.28, lift: 0.05, size: 1.08, shake: 0, pace: 0.7, hop: 0, sway: 0.01, effort: 0.35, light: 1.2 },
};

/** They are not equally tall, and one of them does not even touch the ground. */
const BUILD: Record<Style, { size: number; hover: number }> = {
  cientifica: { size: 0.84, hover: 0.24 },
  industrial: { size: 1.02, hover: 0 },
  cautelosa: { size: 1, hover: 0 },
};

export interface CallFrame {
  /** 0 or 1, or nobody. */
  speaking: 0 | 1 | null;
  /** Whether there is a voice right now, or only a pause. */
  voice: boolean;
  moods: [CallMood, CallMood];
  /** Set to 1 with every syllable; the scene lets it fade. */
  beat: number;
  /** With a real voice, how loud it is right now, from 0 to 1. */
  level: (() => number) | null;
  /** Grows with every line, so a gesture begins with it. */
  line: number;
  /** They greet or say goodbye: with a bow, a stomp or open arms. */
  gesture: boolean;
  /** 0 before they pick up, 1 while they talk, back to 0 when it is over. */
  on: [number, number];
  /** Who has hung up on whom. */
  hung: 0 | 1 | null;
}

const { lerp, clamp, damp, smoothstep } = THREE.MathUtils;

export function buildCall(stage: Stage, looks: [FleetLook, FleetLook]) {
  const { scene, studio } = stage;
  stage.nebula(0.55);
  studio.sun.position.set(0, 26, 30);
  studio.sun.intensity = 1.1;
  scene.environmentIntensity = 0.42;
  const u = stage.unit;

  const sides = looks.map((look, i) => {
    const being = createBeing(look.style, look.color);
    enableShadows(being.group);
    const pivot = new THREE.Group();
    pivot.add(being.group);
    scene.add(pivot);
    // Its world, far behind
    const world = createWorld(scene, new THREE.Vector3(i ? 30 : -30, 18, 14), 0.8 * u, look.style, look.color);
    const tone = new THREE.Color(MOOD_COLOR.tranquilo);
    const uniforms = { time: { value: 0 }, power: { value: 0 }, color: { value: tone } };
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.5, 1.42, 64, 1, true).translate(0, 0.71, 0),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vE; void main() { vUv = uv; vec4 e = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-e.xyz); gl_Position = projectionMatrix * e; }`,
        fragmentShader: `uniform float time; uniform float power; uniform vec3 color; varying vec2 vUv; varying vec3 vN; varying vec3 vE;
          void main() {
            float edge = pow(1.0 - clamp(abs(dot(normalize(vN), normalize(vE))), 0.0, 1.0), 1.6);
            float scan = 0.72 + 0.28 * sin(vUv.y * 150.0 - time * 7.0);
            float sweep = exp(-pow((fract(vUv.y - time * 0.16) - 0.5) * 9.0, 2.0)) * 0.5;
            gl_FragColor = vec4(color * (edge * 0.5 + 0.035 + sweep * 0.12) * scan * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.3) * power, 1.0);
            #include <colorspace_fragment>
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    );
    scene.add(shaft);
    const lamp = new THREE.PointLight(0xffffff, 0, 9 * u, 1.3);
    const rim = new THREE.PointLight(look.color, 0, 7 * u, 1.3);
    scene.add(lamp, rim);
    return { look, being, pivot, world, tone, uniforms, shaft, lamp, rim, build: BUILD[look.style], now: { ...BODY.tranquilo }, clock: i * 3, beat: 0, focus: 0.5, gesture: 9, color: MOOD_COLOR.tranquilo };
  });
  const mood = new THREE.Color();
  const place = new THREE.Vector3();
  let line = -1;
  let camera = 0;
  let wave = 0;

  return {
    update(frame: CallFrame, dt: number, compact: boolean): void {
      const unit = stage.unit;
      const view = stage.view();
      // So small, all those stars would be a snowfall
      stage.far.traverse((o) => {
        if (o instanceof THREE.Points) o.geometry.setDrawRange(0, compact ? 800 : Infinity);
      });
      const tall = view.by > view.bx * 1.15;
      if (frame.line !== line) {
        line = frame.line;
        if (frame.gesture && frame.speaking !== null) sides[frame.speaking].gesture = 0;
      }
      wave = damp(wave, frame.voice ? 1 : 0, 9, dt);
      camera = damp(camera, frame.speaking === null ? 0 : frame.speaking ? 1 : -1, 2.2, dt);
      stage.camera.position.x += camera * (tall ? 0.05 : 0.14) * unit;
      stage.camera.position.y += (compact ? 0 : tall ? -0.3 : -0.24) * unit;
      stage.camera.position.z *= compact ? 1 : 0.98;
      stage.camera.rotation.y = -camera * 0.012;

      const spots = sides.map((side, i) => {
        const dir = i ? -1 : 1;
        const on = frame.on[i];
        const feels = frame.moods[i];
        const want = BODY[feels];
        const own = side.now;
        for (const key of Object.keys(own) as Array<keyof Body>) own[key] = damp(own[key], want[key], 4, dt);
        side.color = MOOD_COLOR[feels];
        side.tone.lerp(mood.set(side.color), Math.min(1, dt * 4));
        const talks = frame.speaking === i;
        side.focus = damp(side.focus, talks ? 1 : frame.speaking === null ? 0.6 : 0.25, 5, dt);
        side.gesture += dt;
        if (frame.level) side.beat = damp(side.beat, talks ? frame.level() : 0, 26, dt);
        else side.beat = talks && frame.beat > 0 ? Math.max(side.beat, frame.beat) : side.beat * Math.exp(-9 * dt);
        side.clock += dt * own.pace * (talks ? 1.25 : 1);
        const t = side.clock;

        // Side by side; on a phone, one above the other
        const x = tall ? -dir * 0.3 : -dir * clamp(view.bx * 0.52, 0.5, compact ? 1.5 : 1.02);
        const floor = tall ? (i ? 0.92 : -0.28) : compact ? 0.78 : 0.56;
        const size = side.build.size * (compact ? 1.34 : tall ? 0.88 : clamp(view.bx / 1.55, 0.8, 1.04)) * own.size * lerp(0.93, 1.07, side.focus);
        const hop = Math.abs(Math.sin(t * 4)) * own.hop + (talks && frame.voice ? Math.abs(Math.sin(t * 5.5)) * 0.008 : 0);
        const shake = own.shake * (talks ? 1.4 : 1);
        const bow = Math.sin(Math.PI * smoothstep(side.gesture, 0.1, 1.3)) * (side.gesture < 1.3 ? 1 : 0);
        const greet = side.look.style === 'industrial' ? 0 : bow;
        const stomp = side.look.style === 'industrial' && side.gesture < 1.2 ? Math.abs(Math.sin(side.gesture * 7.8)) * 0.07 : 0;
        if (stomp > 0.066 && Math.random() < 0.3) stage.shake = Math.max(stage.shake, 0.22);

        stage.at(x, floor, 0, side.pivot.position);
        side.pivot.position.x += Math.sin(stage.time * 83 + i) * shake * unit;
        side.pivot.position.y += (Math.cos(stage.time * 71 + i) * shake + hop + stomp + own.lift + side.build.hover * size) * unit;
        // A projection that fails when somebody hangs up
        const bad = frame.hung === i ? (Math.sin(stage.time * 90) > 0 ? 1 : 0.2) : on < 1 ? (Math.sin(stage.time * 60) > -0.4 ? 1 : 0.55) : 1;
        const tallness = Math.max(0.0001, smoothstep(on, 0, 1) * bad);
        side.pivot.scale.set(size * unit * Math.min(1, on * 1.6 + 0.001), size * unit * tallness, size * unit * Math.min(1, on * 1.6 + 0.001));
        side.pivot.visible = on > 0.01;
        side.pivot.rotation.set(own.lean + greet * 0.34, dir * own.turn + Math.sin(t * 0.8) * own.sway * 0.6, Math.sin(t * 2) * own.sway, 'YXZ');
        // The listener nods now and then
        if (!talks && frame.voice && own.lean < 0.2) side.pivot.rotation.x += Math.max(0, Math.sin(stage.time * 2.3 + i * 2)) ** 6 * 0.09;
        side.being.animate(t, clamp(own.effort + (talks && frame.voice ? 0.28 : 0) + greet * 0.5, 0, 1.15), side.beat);

        const [fx, fy] = [x, floor];
        side.shaft.position.copy(stage.at(fx, fy + 0.02, 0, place));
        side.shaft.scale.setScalar(unit * (compact ? 1.25 : 1) * (tall ? 0.85 : 1));
        side.uniforms.time.value = stage.time;
        side.uniforms.power.value = on * own.light * lerp(0.55, 1.25, side.focus) * bad;
        // Anger does not burn steadily
        const flame = feels === 'enfadado' ? 0.82 + Math.sin(stage.time * 23) * 0.12 + Math.sin(stage.time * 41) * 0.08 : feels === 'asustado' ? 0.75 + Math.sin(stage.time * 31) * 0.2 : 1;
        side.lamp.color.copy(side.tone);
        side.lamp.intensity = on * own.light * lerp(3.5, 8.5, side.focus) * unit * flame * (1 + side.beat * 0.3);
        side.lamp.position.copy(stage.at(x + dir * 0.35, floor - 0.95, 0.85, place));
        side.rim.intensity = on * 7 * unit;
        side.rim.position.copy(stage.at(x - dir * 0.5, floor - 0.8, -0.7, place));

        // The ring it stands on
        for (let k = 0; k < 40; k++) {
          const a = (k / 40) * Math.PI * 2 + stage.time * 0.25 * dir;
          stage.glow(x + Math.cos(a) * 0.5, floor + Math.sin(a) * 0.1, 0.026, side.color, on * lerp(0.35, 0.95, side.focus), Math.sin(a) * 0.5);
        }
        stage.glow(x, floor - 0.5, 0.95, side.color, on * own.light * 0.16 * lerp(0.6, 1.3, side.focus), -0.7);
        float(stage, feels, x, floor, on * lerp(0.35, 1, side.focus));

        side.world.group.position.copy(stage.at(x * (tall ? 1.9 : 1.75), floor - (tall ? 0.75 : 0.78), -4.2, place));
        side.world.group.rotation.y += dt * 0.03;
        side.world.group.scale.setScalar((unit / u) * (tall ? 0.8 : 1));
        return { x, y: floor - 0.55 };
      });

      frame.beat = 0;

      // The voice, from one to the other
      if (wave > 0.02 && frame.speaking !== null) {
        const from = spots[frame.speaking];
        const to = spots[1 - frame.speaking];
        const tint = sides[frame.speaking].color;
        const [gapX, gapY] = [to.x - from.x, to.y - from.y];
        const far = Math.hypot(gapX, gapY);
        for (let k = 0; k < 46; k++) {
          const s = 0.27 + (k / 45) * 0.46;
          const loud = Math.sin((k / 45) * Math.PI) * (0.35 + 0.65 * Math.abs(Math.sin(stage.time * 9 - k * 0.55) * Math.sin(stage.time * 3.7 + k * 0.31)));
          const off = Math.sin(stage.time * 15 - k * 0.72) * 0.075 * loud * (compact ? 1.4 : 1);
          stage.glow(from.x + gapX * s - (gapY / far) * off, from.y + gapY * s + (gapX / far) * off, 0.022 + loud * 0.014, tint, wave * (0.35 + loud), 0.2);
        }
      }
    },
    dispose(): void {
      for (const s of sides) s.world.dispose();
    },
  };
}

/** What floats around somebody who feels like that. */
function float(stage: Stage, mood: CallMood, x: number, floor: number, power: number): void {
  const unit = stage.unit;
  const at = new THREE.Vector3();
  const speck = (dx: number, dy: number, vx: number, vy: number, life: number, size: number, color: string, force = 1) => {
    stage.at(x + dx, floor + dy, 0.15, at);
    stage.speck(at.x, at.y, at.z, vx * unit, -vy * unit, 0, life, size * unit, stage.color(color), force * power);
  };
  const r = Math.random;
  switch (mood) {
    case 'contento':
      if (r() < 0.35) speck((r() - 0.5) * 0.9, -r() * 0.5, (r() - 0.5) * 0.1, -0.35 - r() * 0.3, 1.2, 0.02 + r() * 0.02, r() < 0.5 ? '#FFE9A0' : '#9DFFC2');
      break;
    case 'enfadado':
      for (let i = 0; i < 2; i++) if (r() < 0.7) speck((r() - 0.5) * 0.5, -0.5 - r() * 0.5, (r() - 0.5) * 0.9, -0.5 - r() * 0.8, 0.55, 0.018 + r() * 0.026, r() < 0.5 ? '#FF5A36' : '#FFB347', 1.2);
      break;
    case 'asustado':
      if (r() < 0.3) speck((r() - 0.5) * 0.45, -0.85 - r() * 0.15, (r() - 0.5) * 0.3, 0.45, 0.7, 0.018, '#CFE2FF', 0.9);
      break;
    case 'triste':
      if (r() < 0.22) speck((r() - 0.5) * 0.7, -1, 0, 0.3, 2, 0.016, '#9DB4DA', 0.8);
      break;
    case 'desconfiado': {
      // A thin line that looks the other one up and down
      const y = -0.55 - Math.sin(stage.time * 1.4) * 0.45;
      for (let k = 0; k < 16; k++) stage.glow(x - 0.34 + (k / 15) * 0.68, floor + y, 0.02, '#CBE47A', 0.5 * power, 0.5);
      break;
    }
    case 'burlon':
      if (r() < 0.25) speck((r() - 0.5) * 0.5, -0.8, (r() - 0.5) * 0.8, -0.5, 0.8, 0.03, ['#FF9BE0', '#FFE28A', '#9BE8FF'][Math.floor(r() * 3)]);
      break;
    case 'orgulloso':
      for (let k = 0; k < 14; k++) {
        const a = -Math.PI * (0.08 + (k / 13) * 0.84);
        const long = 0.5 + Math.sin(stage.time * 1.6 + k) * 0.03;
        stage.glow(x + Math.cos(a) * long, floor - 0.62 + Math.sin(a) * long, 0.035, '#FFD56B', 0.55 * power, -0.4);
      }
      break;
    default:
      break;
  }
}
