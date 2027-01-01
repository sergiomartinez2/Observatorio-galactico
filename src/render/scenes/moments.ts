import * as THREE from 'three';
import type { EventMoment, MomentKind } from '../../types/simulation';
import { cosmicClock, createBeam, createStarSurface } from '../cosmicModels';
import type { OrbitalKind } from '../models/orbital';
import type { Stage } from '../games/stage';
import { seededRandom } from '../noise';
import { flameClock } from '../vesselMeshBuilder3D';
import { EVENT_SCENES } from './events';
import type { FleetLook } from './fleets';
import { burstingStation, convoy, css, FAR, lerp, MOMENT_SECONDS, pair, Set3D, smoothstep, YOU, type Build, type Cast, type Play } from './momentKit';

export { MOMENT_SECONDS };

/*
 * What every decision looks like. Each scene lasts a few seconds and is told with the real worlds and
 * ships of whoever it is about. They serve both for the whole screen and, over and over again, for
 * the picture of a card, so nothing in them may depend on having been seen from the beginning.
 * Those of what happens by itself are in `events.ts`.
 */

/** Something that comes from above towards a home. */
function falling(s: Set3D, kind: 'roca' | 'bala', hit: 'choca' | 'pasa' | 'acecha'): Play {
  const home = s.home(s.cast.a, 0.5);
  const rocks = kind === 'roca' ? s.stage.rocks(1, 16) : null;
  const shot = kind === 'bala' ? s.ship(s.cast.b, 'rkv') : null;
  const place = new THREE.Vector3();
  const HIT = 2;
  let seen = 9;
  return (t) => {
    const gone = hit === 'choca' ? smoothstep(t, HIT, HIT + 1) : 0;
    home.put(-0.45, 0.16);
    home.lights(1 - gone * 0.75);
    const k = hit === 'acecha' ? 0.2 + (t / MOMENT_SECONDS) * 0.5 : Math.min(1.5, t / HIT);
    let x = lerp(1.35, -0.16, k * k * 0.5 + k * 0.5);
    let y = lerp(-0.85, -0.1, k * k * 0.5 + k * 0.5);
    if (hit === 'pasa') {
      // Your light takes it somewhere else
      const turn = smoothstep(k, 0.45, 1.4);
      y -= turn * 1.1;
      x -= turn * 0.5;
      s.you(x + 0.05, y + 0.1, smoothstep(k, 0.25, 0.5));
    }
    const flying = hit !== 'choca' || t < HIT;
    if (rocks) {
      if (flying) rocks.set(0, s.stage.at(x * s.narrow, y, 0.1, place), 0.13 * s.stage.unit, 4.2, t * 1.6);
      else rocks.hide(0);
      rocks.done();
    } else if (flying) shot!.fly(x, y, x - 1, y + (hit === 'pasa' && k > 0.5 ? -0.9 : 0.5), { size: 0.42, z: 0.1 });
    else shot!.hide();
    if (flying) {
      s.glow(x, y, 0.3, kind === 'roca' ? '#FF8A3D' : '#FF4D5E', 0.45);
      for (let i = 0; i < 3; i++) s.speck(x + 0.05, y - 0.03, 0.5 + Math.random() * 0.4, -0.3 - Math.random() * 0.2, 0.7, 0.05 + Math.random() * 0.05, Math.random() < 0.5 ? '#FFB46B' : '#FF6A3D', 0.55);
    }
    if (hit === 'choca')
      s.once('choque', HIT, () => {
        s.boom(-0.16, -0.1, 0.36, 'impacto', 1.35);
        s.burst(-0.16, -0.1, '#FF8A3D', 70, 1.5);
        s.stage.shake = 1;
        seen = 0;
      });
    if (t > HIT && hit === 'choca') {
      seen += 0.016;
      s.glow(-0.2, -0.06, 0.5, '#FF6A2A', Math.exp(-(t - HIT) * 1.1) * 1.2);
    }
  };
}

const SCENES: Record<Exclude<MomentKind, 'discurso' | 'despegue' | EventMoment>, Build> = {
  /** A whole people dreams the same dream. */
  sueno(s) {
    s.night();
    const home = s.home(s.cast.a, 0.66);
    const veil = s.veil(0.72, YOU);
    return (t) => {
      const on = smoothstep(t, 0.5, 2) * (1 - smoothstep(t, 3.1, 3.9) * 0.6);
      home.put(0, 0.08);
      home.lights(0.5 + on * 1.3);
      veil(0, 0.08, on * 0.85, 0.35 + on * 0.5);
      s.you(Math.sin(t * 1.2) * 0.16, lerp(-1.05, -0.74, smoothstep(t, 0, 1.3)), 0.9);
      for (let i = 0; i < 2; i++) s.speck((Math.random() - 0.5) * 0.9, -0.72, (Math.random() - 0.5) * 0.1, 0.55, 1.1, 0.022, YOU, 0.8 * on);
    };
  },

  golpe: (s) => falling(s, 'roca', 'choca'),
  disparo: (s) => falling(s, 'bala', 'choca'),
  desvio: (s) => falling(s, 'bala', 'pasa'),
  roza: (s) => falling(s, 'roca', 'pasa'),
  acecho: (s) => falling(s, 'roca', 'acecha'),
  bala: (s) => falling(s, 'bala', 'acecha'),

  /** It closes around the world just in time. */
  escudo(s) {
    const home = s.home(s.cast.a, 0.5);
    const dome = s.veil(0.66, css(s.cast.a.color), true);
    const rocks = s.stage.rocks(5, 7);
    const place = new THREE.Vector3();
    const rain = [-0.5, 0.35, -2.5, -1.3, -0.95].map((a, i) => ({ a, at: 1.5 + i * 0.36 }));
    let flash = 0;
    return (t, dt) => {
      flash = Math.max(0, flash - dt * 3);
      home.put(0, 0.1);
      dome(0, 0.1, smoothstep(t, 0.3, 1.4) * (1.1 + flash * 1.6), smoothstep(t, 0.3, 1.4) * 1.25);
      if (t < 1.5) s.you(0, lerp(-1, -0.58, smoothstep(t, 0, 0.9)), 1 - smoothstep(t, 0.9, 1.5));
      rain.forEach(({ a, at }, i) => {
        const left = at - t;
        if (left < 0 || left > 1.3) rocks.hide(i);
        else {
          const d = 0.66 + left * 0.95;
          const [x, y] = [Math.cos(a) * d, 0.1 + Math.sin(a) * d];
          rocks.set(i, s.stage.at(x * s.narrow, y, 0.05, place), 0.055 * s.stage.unit, i + 1.3, t * 3);
          s.speck(x, y, Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.5, 0.045, '#FF8A3D', 0.6);
        }
        s.once(`roca${i}`, at, () => {
          flash = 1;
          s.boom(Math.cos(a) * 0.68, 0.1 + Math.sin(a) * 0.68, 0.11, 'impacto', 3);
          s.burst(Math.cos(a) * 0.68, 0.1 + Math.sin(a) * 0.68, css(s.cast.a.color), 26, 0.8);
        });
      });
      rocks.done();
    };
  },

  /** Those who leave and those who open the door. */
  caravana(s) {
    const [a, b] = pair(s);
    const fleet = convoy(s, s.cast.a, 9);
    return (t) => {
      a.put(-FAR, 0.16);
      b.put(FAR, -0.08);
      a.lights(0.7);
      b.lights(0.8 + smoothstep(t, 2, 3.6) * 1.1);
      fleet((k) => [lerp(-0.8, 0.84, k), lerp(0.1, -0.06, k) - Math.sin(k * Math.PI) * 0.34], (lag) => (t - lag * 1.1) / 2.9);
      s.glow(FAR, -0.08, 0.6, css(s.cast.b.color), smoothstep(t, 2, 3.6) * 0.35, -0.3);
    };
  },

  /** They get to the door and it does not open. */
  vuelven(s) {
    const [a, b] = pair(s);
    const fleet = convoy(s, s.cast.a, 7);
    const wall = s.veil(0.45, css(s.cast.b.color), true);
    return (t) => {
      a.put(-FAR, 0.16);
      b.put(FAR, -0.08);
      b.lights(1 - smoothstep(t, 1, 2) * 0.5);
      wall(FAR, -0.08, smoothstep(t, 0.9, 1.7) * 1.1, 1.2);
      // Out to the gate and back again
      const go = (k: number): [number, number] => {
        const out = k < 0.5 ? k * 2 : 2 - k * 2;
        return [lerp(-0.8, 0.4, out), lerp(0.1, -0.02, out) - Math.sin(out * Math.PI * 0.5) * 0.28 + (k > 0.5 ? 0.22 : 0)];
      };
      fleet(go, (lag) => (t - lag * 0.7) / 3.6);
    };
  },

  comercio(s) {
    const [a, b] = pair(s);
    const there = convoy(s, s.cast.a, 5, 0.23);
    const back = convoy(s, s.cast.b, 5, 0.23);
    return (t) => {
      a.put(-FAR, 0.1);
      b.put(FAR, 0.1);
      a.lights(1.1);
      b.lights(1.1);
      there((k) => [lerp(-0.8, 0.82, k), 0.06 - Math.sin(k * Math.PI) * 0.4], (lag) => ((t + 1.2) * 0.34 + lag) % 1);
      back((k) => [lerp(0.8, -0.82, k), 0.14 + Math.sin(k * Math.PI) * 0.34], (lag) => ((t + 1.2) * 0.34 + lag) % 1);
    };
  },

  guerra(s) {
    const rng = seededRandom(17);
    const side = (look: FleetLook, dir: number) =>
      Array.from({ length: 6 }, (_, i) => ({ ship: s.ship(look), x: dir * (0.72 + rng() * 0.5), y: -0.5 + (i / 5) * 1.05 + (rng() - 0.5) * 0.12, z: (rng() - 0.4) * 0.5, size: 0.34 + rng() * 0.2, wave: rng() * 6, falls: rng() < 0.34 ? 1 + rng() * 2 : 99 }));
    const left = side(s.cast.a, -1);
    const right = side(s.cast.b, 1);
    const shots = Array.from({ length: 8 }, (_, i) => s.line(css((i % 2 ? s.cast.b : s.cast.a).color)));
    const turns = Array.from({ length: 8 }, () => ({ from: Math.floor(rng() * 6), to: Math.floor(rng() * 6), at: rng(), pace: 0.8 + rng() * 0.5 }));
    return (t) => {
      const near = smoothstep(t, 0, 1) * 0.16;
      for (const [fleet, dir] of [[left, -1], [right, 1]] as const) {
        fleet.forEach((f, i) => {
          const gone = smoothstep(t, f.falls, f.falls + 0.25);
          const x = f.x - dir * near;
          const y = f.y + Math.sin(t * 1.3 + f.wave) * 0.03;
          f.ship.fly(x, y, -dir * 2, y, { z: f.z, size: f.size * (1 - gone), roll: Math.sin(t + f.wave) * 0.25 });
          s.once(`cae${dir}${i}`, f.falls, () => {
            s.boom(x, y, 0.14, 'impacto', 2.4);
            s.burst(x, y, '#FFB070', 40, 1);
          });
        });
      }
      turns.forEach((shot, i) => {
        const k = (t * shot.pace + shot.at) % 1;
        const mine = i % 2 ? right : left;
        const theirs = i % 2 ? left : right;
        const dir = i % 2 ? 1 : -1;
        const on = smoothstep(t, 0.4, 0.8) * (k < 0.3 ? Math.sin((k / 0.3) * Math.PI) : 0);
        const [p, q] = [mine[shot.from], theirs[shot.to]];
        shots[i](p.x - dir * (near + 0.08), p.y, q.x + dir * (near + 0.06), q.y, 0.11, on * 1.3);
        if (on > 0.5) s.glow(q.x + dir * near, q.y, 0.1, '#FFD9A0', on);
      });
    };
  },

  sabotaje: (s) => burstingStation(s),

  /** City by city. */
  apagon(s) {
    s.night();
    const home = s.home(s.cast.a, 0.68);
    return (t) => {
      const k = smoothstep(t, 0.7, 2.7);
      const flicker = k > 0 && k < 1 ? (Math.sin(t * 47) > 0.2 ? 1 : 0.45) : 1;
      home.put(0, 0.1);
      home.lights(Math.max(0.02, (1.4 - k * 1.4) * flicker));
      s.glow(0, 0.1, 1, css(s.cast.a.color), 0.16 * (1 - k), -0.9);
      if (k > 0 && k < 1 && Math.random() < 0.25) s.burst((Math.random() - 0.5) * 0.9, 0.1 + (Math.random() - 0.5) * 0.8, '#CFE4FF', 5, 0.3);
    };
  },

  fiesta(s) {
    s.night();
    const home = s.home(s.cast.a, 0.62);
    const hues = ['#FF6B8A', '#FFD86B', '#6BE0FF', '#9DFF8A', '#C79BFF', css(s.cast.a.color)];
    const rng = seededRandom(9);
    const rockets = Array.from({ length: 13 }, (_, i) => ({ a: -Math.PI * (0.08 + rng() * 0.84), at: 0.25 + i * 0.25, r: 0.82 + rng() * 0.3, hue: hues[i % hues.length] }));
    return (t) => {
      home.put(0, 0.3);
      home.lights(1.5 + Math.sin(t * 5) * 0.2);
      rockets.forEach((r, i) => {
        const left = r.at - t;
        if (left > 0 && left < 0.4) s.glow(Math.cos(r.a) * (r.r - left * 0.6), 0.3 + Math.sin(r.a) * (r.r - left * 0.6), 0.03, '#FFF1D0', 1);
        s.once(`cohete${i}`, r.at, () => {
          const [x, y] = [Math.cos(r.a) * r.r, 0.3 + Math.sin(r.a) * r.r];
          s.burst(x, y, r.hue, 46, 0.75);
          s.burst(x, y, '#FFFFFF', 10, 0.4);
        });
        if (t > r.at) s.glow(Math.cos(r.a) * r.r, 0.3 + Math.sin(r.a) * r.r, 0.3, r.hue, Math.exp(-(t - r.at) * 5) * 1.1);
      });
    };
  },

  /** Thousands of small lights that go up towards you. */
  culto(s) {
    s.night();
    const home = s.home(s.cast.a, 0.72);
    return (t) => {
      const on = smoothstep(t, 0.2, 1.4);
      home.put(0, 0.5);
      home.lights(1 + on * 0.8);
      s.you(0, -0.66, 0.6 + on * 0.7 + Math.sin(t * 4) * 0.08);
      for (let i = 0; i < 5; i++) {
        const x = (Math.random() - 0.5) * 1.15;
        const y = 0.5 - Math.sqrt(Math.max(0, 0.5 - x * x)) * (0.3 + Math.random() * 0.7);
        const life = 1.7 + Math.random() * 0.5;
        s.speck(x, y, (-x / life) * 1.6, ((-0.66 - y) / life) * 1.9, life, 0.022 + Math.random() * 0.02, YOU, on);
      }
    };
  },

  senal(s) {
    s.night();
    const home = s.home(s.cast.a, 0.44);
    return (t) => {
      home.put(0, 0.1);
      home.lights(1.1 + Math.max(0, Math.sin(t * 6)) * 0.7);
      s.waves(0, 0.1, css(s.cast.a.color), 1, 0.45, 2, 4);
      s.glow(0, 0.1, 0.8, css(s.cast.a.color), 0.25 + Math.max(0, Math.sin(t * 6)) * 0.2, -0.5);
    };
  },

  /** One speaks and the other answers. */
  mensaje(s) {
    const [a, b] = pair(s, 0.4);
    const there = s.line(css(s.cast.a.color));
    const back = s.line(css(s.cast.b.color));
    return (t) => {
      const go = smoothstep(t, 0.3, 1.2);
      const answer = smoothstep(t, 1.7, 2.6);
      a.put(-FAR, 0.1);
      b.put(FAR, 0.1);
      a.lights(1 + go * 0.5);
      b.lights(0.8 + answer * 0.9);
      there(-0.66, 0.02, lerp(-0.66, 0.66, go), 0.02, 0.17, go > 0 ? 1.1 : 0);
      back(0.66, 0.16, lerp(0.66, -0.66, answer), 0.16, 0.17, answer > 0 ? 1.1 : 0);
      if (go < 1 && go > 0) s.glow(lerp(-0.66, 0.66, go), 0.02, 0.14, '#FFFFFF', 0.9);
      if (answer < 1 && answer > 0) s.glow(lerp(0.66, -0.66, answer), 0.16, 0.14, '#FFFFFF', 0.9);
      s.glow(FAR, 0.1, 0.62, css(s.cast.b.color), answer * 0.3, -0.4);
    };
  },

  /** A star that is used up, with somebody living next to it. */
  estrella(s) {
    const star = createStarSurface(0.46 * s.stage.unit, '#FFD27A');
    s.stage.fixed.add(star);
    s.light(-30, 4, 16, 4);
    const home = s.home(s.cast.a, 0.2);
    return (t, dt) => {
      cosmicClock.value += dt * 3;
      const swell = 1 + Math.sin(Math.min(t, 1.9) * 5) * 0.05 + smoothstep(t, 1.2, 1.9) * 0.28;
      const fall = smoothstep(t, 1.9, 3);
      const size = swell * (1 - fall * 0.72);
      star.position.set(-0.36 * s.narrow * s.stage.unit, 0, 0).divideScalar(s.stage.grown);
      star.scale.setScalar(size);
      s.glow(-0.36, 0, 1.15 * size, '#FFB347', 0.85 * (1 - fall * 0.8), -0.2);
      s.once('suelta', 1.9, () => {
        s.burst(-0.36, 0, '#FFD27A', 90, 1.5);
        s.stage.shake = 0.5;
      });
      if (fall > 0 && fall < 1) s.waves(-0.36, 0, '#FFCF87', 0.8, 0.3, 1.8, 2);
      const a = -0.5 + t * 0.16;
      home.put(-0.36 + Math.cos(a) * 1.12, Math.sin(a) * 0.5 + 0.1);
      home.lights(1 + fall);
      s.stage.studio.sun.intensity = 4 * (1 - fall * 0.93);
    };
  },

  plaga(s) {
    const [a, b] = pair(s, 0.44);
    const ill = s.veil(0.47, '#FF2F55');
    const carrier = s.ship(s.cast.a);
    return (t) => {
      const k = smoothstep(t, 0.1, 2.6);
      a.put(-FAR * 0.86, 0.08);
      b.put(FAR, -0.02, 0.8);
      a.lights(1 - k * 0.55);
      ill(-FAR * 0.86, 0.08, 0.35 + k * 1.1, 0.25 + k * 0.6);
      const go = smoothstep(t, 1.1, 3.7);
      const [x, y] = [lerp(-0.5, 0.72, go), lerp(0, -0.02, go) - Math.sin(go * Math.PI) * 0.2];
      carrier.fly(x, y, x + 0.4, y - Math.cos(go * Math.PI) * 0.12, { size: go > 0 && go < 1 ? 0.34 : 0 });
      if (go > 0 && go < 1) {
        s.glow(x, y, 0.17, '#FF2F55', 0.55);
        s.speck(x, y, (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1, 0.8, 0.03, '#FF2F55', 0.5);
      }
    };
  },

  /** Piece by piece, in orbit. */
  construir(s) {
    const home = s.home(s.cast.a, 0.5);
    const kinds: OrbitalKind[] = ['station', 'satellite', 'telescope', 'satellite', 'station', 'harvester', 'satellite', 'telescope'];
    const pieces = kinds.map((k) => s.asset(k, s.cast.a));
    return (t) => {
      home.put(0, 0.08);
      home.lights(1.2);
      pieces.forEach((p, i) => {
        const at = 0.25 + i * 0.3;
        const k = smoothstep(t, at, at + 0.75);
        const a = (i / pieces.length) * Math.PI * 2 + t * 0.35;
        const r = lerp(1.9, 0.86, k);
        const [x, y] = [Math.cos(a) * r, 0.08 + Math.sin(a) * r * 0.36];
        p.put(x, y, k > 0 ? 0.24 : 0, a * 2, Math.sin(a) * 0.5);
        s.once(`pieza${i}`, at + 0.72, () => s.burst(x, y, '#BFE4FF', 22, 0.5));
        if (k > 0.92 && Math.random() < 0.06) s.burst(x, y, '#FFE2A0', 4, 0.3);
      });
      // What is already in place holds together
      const closed = smoothstep(t, 2.6, 3.4);
      for (let j = 0; j < 60 * closed; j++) {
        const a = (j / 60) * Math.PI * 2 + t * 0.35;
        s.glow(Math.cos(a) * 0.86, 0.08 + Math.sin(a) * 0.31, 0.025, css(s.cast.a.color), 0.8 * closed, Math.sin(a) * 0.5);
      }
    };
  },

  /** Where there was ice, somebody can live. */
  nace(s) {
    const ice = s.home(s.cast.a, 0.56, { seed: 88, size: 768, kind: 'helado', home: false });
    const green = s.home(s.cast.a, 0.56);
    const veil = s.veil(0.62, '#8DFFB0');
    return (t) => {
      const on = t > 1.7;
      ice.put(0, 0.08, on ? 0 : 1);
      green.put(0, 0.08, on ? 1 : 0);
      green.lights(smoothstep(t, 2, 3.5) * 1.6);
      if (t < 1.9) s.you(lerp(0.9, 0.05, smoothstep(t, 0, 1.6)), lerp(-0.9, -0.1, smoothstep(t, 0, 1.6)), 1);
      veil(0, 0.08, smoothstep(t, 1.3, 1.8) * (1 - smoothstep(t, 2.2, 3.5)) * 1.3, 0.95);
      s.glow(0, 0.08, 1.3, '#EFFFE8', Math.exp(-Math.abs(t - 1.7) * 5) * 1.6);
      s.once('brota', 1.7, () => {
        s.burst(0, 0.08, '#8DFFB0', 90, 1.5);
        s.burst(0, 0.08, YOU, 40, 1.1);
      });
    };
  },

  /** When you are the one to be afraid of. */
  tormenta(s) {
    const home = s.home(s.cast.a, 0.56);
    const bolts = Array.from({ length: 12 }, () => s.line('#CFE0FF'));
    const strikes = [0.9, 1.5, 1.95, 2.7];
    const rng = seededRandom(4);
    const shapes = strikes.map(() => Array.from({ length: 4 }, () => (rng() - 0.5) * 0.34));
    return (t) => {
      const near = strikes.find((at) => t >= at && t < at + 0.28);
      const flash = near === undefined ? 0 : (1 - (t - near) / 0.28) * (Math.sin((t - near) * 90) > -0.4 ? 1 : 0.3);
      home.put(0, 0.36);
      home.lights(0.9 - smoothstep(t, 0.8, 2.8) * 0.6);
      s.stage.studio.sun.intensity = 1 + flash * 7;
      // A light that no longer looks kind
      const rage = smoothstep(t, 0, 0.8);
      s.glow(0, -0.78, 0.7 + flash * 0.4, '#FF5A3D', 0.55 * rage);
      s.glow(0, -0.78, 0.22, '#FFF2DC', 1.2 * rage);
      const n = near === undefined ? -1 : strikes.indexOf(near);
      bolts.forEach((bolt, i) => {
        if (n < 0 || i >= 4) return bolt(0, 0, 0, 0, 0, 0);
        const point = (k: number): [number, number] => [(k === 0 || k === 4 ? 0 : shapes[n][k - 1]) + (k / 4) * (shapes[n][3] * 1.3), lerp(-0.74, -0.06, k / 4)];
        const [p, q] = [point(i), point(i + 1)];
        bolt(p[0], p[1], q[0], q[1], 0.16, flash * 2.4);
      });
      strikes.forEach((at, i) =>
        s.once(`rayo${i}`, at, () => {
          s.stage.shake = 0.75;
          s.boom(shapes[i][3] * 1.3, -0.06, 0.15, 'amenaza', 2.6);
          s.burst(shapes[i][3] * 1.3, -0.06, '#FFD2A0', 36, 0.9);
        })
      );
    };
  },

  /** It fills the sky behind them. */
  amenaza(s) {
    const home = s.home(s.cast.a, 0.34);
    const enemy = s.enemy();
    return (t) => {
      const k = smoothstep(t, 0, MOMENT_SECONDS);
      enemy.put(0.1, -0.22, lerp(0.75, 1.15, k), 0.9 + k * 0.5);
      home.put(-0.5, 0.42);
      home.lights(1 - Math.max(0, Math.sin(t * 9)) * 0.45 * k);
      s.stage.shake = Math.max(s.stage.shake, 0.22 * k);
      s.stage.studio.sun.intensity = 3.4 - k * 2.2;
    };
  },

  /** For now. */
  retirada(s) {
    const home = s.home(s.cast.a, 0.44);
    const enemy = s.enemy();
    return (t) => {
      const k = smoothstep(t, 0.9, MOMENT_SECONDS);
      enemy.put(lerp(0.3, 1.5, k), lerp(-0.2, -0.75, k), lerp(0.95, 0.3, k), 1.15 - k * 0.6, lerp(-1.4, -4, k));
      home.put(-0.45, 0.3);
      home.lights(0.5 + k);
      s.you(lerp(-0.25, 0.1, k), lerp(-0.3, -0.24, k), 0.9 - k * 0.3);
      s.stage.studio.sun.intensity = 1.2 + k * 2.6;
    };
  },

  /** And a world goes out. */
  devora(s) {
    const home = s.home(s.cast.a, 0.44);
    const enemy = s.enemy();
    return (t) => {
      const k = smoothstep(t, 0.3, 2.5);
      const gone = smoothstep(t, 2.1, 3.3);
      enemy.put(lerp(0.9, 0.05, k), lerp(-0.7, 0, k), lerp(0.7, 1.25, k), 1 + k * 0.35, lerp(-2, -0.55, k));
      home.put(0, 0.12, 1 - gone);
      home.lights(Math.max(0, 1 - k * 1.1));
      s.stage.studio.sun.intensity = 3.6 * (1 - k * 0.85);
      if (k > 0.35 && gone < 1)
        for (let i = 0; i < 7; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 0.42 * (1 - gone);
          s.speck(Math.cos(a) * r, 0.12 + Math.sin(a) * r, Math.cos(a + 1.3) * 0.5, Math.sin(a + 1.3) * 0.5 - 0.15, 1.1, 0.03 + Math.random() * 0.03, i % 2 ? s.stage.look.danger : '#FFB48A', 0.9);
        }
      s.once('cae', 2.3, () => {
        s.stage.shake = 0.9;
        s.boom(0, 0.12, 0.3, 'amenaza', 1.3);
      });
    };
  },

  /** A door in one sky that opens in another. */
  puente(s) {
    const [a, b] = pair(s, 0.34);
    const fleet = convoy(s, s.cast.a, 5, 0.22);
    const gate = (x: number, on: number, color: string) => {
      for (let i = 0; i < 64; i++) {
        const k = i / 64;
        const turn = k * Math.PI * 8 + s.stage.time * 3.4;
        const r = (0.05 + k * 0.25) * on;
        s.glow(x + Math.cos(turn) * r * 0.62, 0.06 + Math.sin(turn) * r, 0.035 + k * 0.02, i % 3 ? color : '#FFFFFF', 0.75 * on);
      }
      s.glow(x, 0.06, 0.4 * on, color, 0.55 * on);
    };
    return (t) => {
      const on = smoothstep(t, 0.3, 1.5);
      a.put(-1.16, 0.1);
      b.put(1.16, 0.1);
      b.lights(1 + smoothstep(t, 2, 3.5));
      gate(-0.46, on, css(s.cast.a.color));
      gate(0.46, on, css(s.cast.b.color));
      // In through one and out through the other, with nothing in between
      fleet((k) => (k < 0.5 ? [lerp(-0.95, -0.46, k * 2), 0.06] : [lerp(0.46, 0.95, k * 2 - 1), 0.06]), (lag) => (t - 1.3 - lag * 0.9) / 1.7);
      s.once('abre', 0.9, () => {
        s.burst(-0.46, 0.06, css(s.cast.a.color), 40, 0.9);
        s.burst(0.46, 0.06, css(s.cast.b.color), 40, 0.9);
      });
    };
  },

  /** One light goes on, and then all the others. */
  idea(s) {
    s.night();
    const home = s.home(s.cast.a, 0.62);
    const rng = seededRandom(21);
    const nodes = Array.from({ length: 26 }, () => {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * 0.5;
      return { x: Math.cos(a) * r, y: 0.08 + Math.sin(a) * r, d: 0 };
    });
    nodes[0] = { x: -0.06, y: 0.02, d: 0 };
    for (const n of nodes) n.d = Math.hypot(n.x - nodes[0].x, n.y - nodes[0].y);
    const links = nodes.slice(1, 15).map((n) => ({ n, draw: s.line(css(s.cast.a.color)), from: nodes.filter((m) => m.d < n.d).sort((p, q) => Math.hypot(p.x - n.x, p.y - n.y) - Math.hypot(q.x - n.x, q.y - n.y))[0] ?? nodes[0] }));
    return (t) => {
      home.put(0, 0.08);
      home.lights(0.25 + smoothstep(t, 1.4, 3.2) * 1.6);
      const reach = Math.max(0, t - 0.9) * 0.34;
      s.glow(nodes[0].x, nodes[0].y, 0.2, YOU, smoothstep(t, 0.2, 0.8) * 1.3, 0.72);
      for (const n of nodes) s.glow(n.x, n.y, 0.055, '#E8F6FF', smoothstep(reach - n.d, 0, 0.12) * 1.1, 0.7);
      for (const { n, from, draw } of links) {
        const k = smoothstep(reach - from.d, 0, Math.max(0.05, n.d - from.d + 0.06));
        draw(from.x, from.y, lerp(from.x, n.x, k), lerp(from.y, n.y, k), 0.035, k * 0.8);
      }
      s.glow(0, 0.08, 1.05, css(s.cast.a.color), smoothstep(t, 2, 3.5) * 0.3, -0.8);
    };
  },

  /** You come down, and they answer. */
  encuentro(s) {
    s.night();
    const home = s.home(s.cast.a, 0.64);
    const veil = s.veil(0.7, css(s.cast.a.color));
    return (t) => {
      const near = smoothstep(t, 0.1, 1.6);
      const answer = smoothstep(t, 1.6, 2.7);
      home.put(-0.34, 0.24);
      home.lights(0.6 + answer * 1.3);
      veil(-0.34, 0.24, answer * 0.5, 0.75);
      const [x, y] = [lerp(1.3, 0.5, near), lerp(-0.9, -0.34, near) + Math.sin(t * 2) * 0.02];
      s.you(x, y, 1 + answer * 0.25);
      if (answer > 0)
        for (let i = 0; i < 3; i++) {
          const k = Math.random();
          s.speck(lerp(0.05, x, k), lerp(-0.1, y, k), (x - 0.05) * 0.5, (y + 0.1) * 0.5, 0.7, 0.022, Math.random() < 0.5 ? YOU : css(s.cast.a.color), answer);
        }
      if (answer > 0) s.waves(x, y, YOU, answer * 0.5, 0.12, 0.7, 2);
    };
  },

  /** Somebody goes, and a star stays. */
  vela(s) {
    s.night();
    const home = s.home(s.cast.a, 0.74);
    return (t) => {
      const k = smoothstep(t, 0.8, 3.1);
      home.put(0, 0.46);
      home.lights(0.5 - k * 0.3);
      const y = lerp(0.1, -0.74, k);
      const beat = 0.85 + Math.sin(t * 7) * 0.15 * (1 - k);
      s.glow(Math.sin(t * 1.4) * 0.05 * k, y, 0.16 + (1 - k) * 0.05, '#FFD59A', beat, 0.75);
      s.speck(Math.sin(t * 1.4) * 0.05 * k, y, (Math.random() - 0.5) * 0.05, 0.08, 1.1, 0.02, '#FFD59A', 0.6);
      if (k > 0.95) s.waves(0, -0.74, '#FFD59A', 0.35, 0.05, 0.5, 2);
    };
  },

  /** They look for you with everything they have. */
  busca(s) {
    s.night();
    const home = s.home(s.cast.a, 0.6);
    const lamps = Array.from({ length: 5 }, (_, i) => {
      const beam = createBeam(0.16 * s.stage.unit, 2.6 * s.stage.unit, s.cast.a.color, 1.15);
      s.stage.fixed.add(beam);
      return { beam, at: -0.8 + i * 0.4, wave: i * 1.7 };
    });
    return (t, dt) => {
      cosmicClock.value += dt;
      home.put(0, 0.74);
      home.lights(1.2);
      const [x, y] = [0.62 + Math.sin(t * 0.7) * 0.1, -0.5];
      const found = smoothstep(t, 2.6, 3.2);
      for (const l of lamps) {
        const sweep = Math.sin(t * 1.25 + l.wave) * 0.75;
        const aim = lerp(sweep, Math.atan2(x - l.at * 0.5, 0.74 - y - 0.45), found);
        l.beam.position.set((l.at * 0.5 * s.narrow * s.stage.unit) / s.stage.grown, -0.3 * s.stage.unit / s.stage.grown, 0);
        l.beam.rotation.z = -aim;
      }
      s.you(x, y, 0.35 + found * 0.9);
    };
  },

  /** You go out before they can see you. */
  oculta(s) {
    s.night();
    const home = s.home(s.cast.a, 0.5);
    return (t) => {
      const k = smoothstep(t, 0.9, 2.5);
      home.put(-0.5, 0.26);
      home.lights(1.1 - k * 0.3);
      const [x, y] = [lerp(0.3, 0.72, k), lerp(-0.12, -0.4, k)];
      if (k < 1) s.you(x, y, 1 - k);
      if (k > 0 && k < 1) for (let i = 0; i < 4; i++) s.speck(x + (Math.random() - 0.5) * 0.2, y + (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0.9, 0.022, YOU, 1 - k * 0.5);
      // What is left is dust like any other
      s.glow(x, y, 0.05, '#AFC3E8', k * 0.7);
    };
  },

  /** A machine as big as a continent, pointed at you. */
  caza(s) {
    const home = s.home(s.cast.a, 0.58);
    const dish = s.asset('telescope', s.cast.a);
    const ray = s.line('#FF4D5E');
    return (t) => {
      const on = smoothstep(t, 0.9, 1.2) * (1 - smoothstep(t, 3.4, 3.8));
      home.put(-0.86, 0.46);
      home.lights(1 - on * 0.35);
      dish.put(-0.34, 0.06, 0.66, 0.9 + t * 0.05, 0.2);
      const shake = on * 0.025;
      const [x, y] = [0.74 + Math.sin(t * 61) * shake, -0.36 + Math.sin(t * 73) * shake];
      ray(-0.28, 0.06, x, y, 0.24, on * (1.3 + Math.sin(t * 40) * 0.3));
      if (on < 0.05 && t < 0.9) s.glow(-0.28, 0.06, 0.2 + t * 0.1, '#FF4D5E', t);
      s.you(x, y, 1 - on * 0.55);
      if (on > 0.5) for (let i = 0; i < 4; i++) s.speck(x, y, Math.random() * 0.9, (Math.random() - 0.6) * 0.9, 0.6, 0.03, i % 2 ? YOU : '#FF8A7A', 0.9);
    };
  },

  /** Older than anybody, and still on. */
  reliquia(s) {
    s.light(-30, 24, 22, 3);
    const u = s.stage.unit;
    const slab = new THREE.Group();
    const stone = new THREE.MeshStandardMaterial({ color: 0x77839c, metalness: 0.55, roughness: 0.34, envMapIntensity: 3 });
    slab.add(new THREE.Mesh(new THREE.BoxGeometry(0.42 * u, 1.08 * u, 0.13 * u), stone));
    const ink = new THREE.MeshBasicMaterial({ color: new THREE.Color(s.cast.a.color).multiplyScalar(2), transparent: true, toneMapped: false });
    const rng = seededRandom(58);
    for (let i = 0; i < 34; i++) {
      const wide = rng() < 0.5;
      const mark = new THREE.Mesh(new THREE.BoxGeometry((wide ? 0.05 + rng() * 0.1 : 0.008) * u, (wide ? 0.008 : 0.04 + rng() * 0.08) * u, 0.134 * u), ink);
      mark.position.set((rng() - 0.5) * 0.3 * u, (rng() - 0.5) * 0.94 * u, 0);
      slab.add(mark);
    }
    s.stage.fixed.add(slab);
    return (t) => {
      slab.rotation.set(0.12, -0.7 + t * 0.34, 0.07);
      slab.position.y = Math.sin(t * 0.9) * 0.02 * u;
      const on = smoothstep(t, 0.4, 1.9);
      ink.opacity = on * (0.75 + Math.sin(t * 5) * 0.25);
      s.glow(0, 0, 0.95, css(s.cast.a.color), on * 0.35, -0.4);
      for (let i = 0; i < 2; i++) s.speck((Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 1.3, 0.04, -0.05, 1.6, 0.014, '#C9D6EE', 0.5);
    };
  },

  /** Something that lost its crew a long time ago. */
  pecio(s) {
    s.light(-26, 16, 26, 2.4);
    const wreck = s.ship(s.cast.b);
    const rocks = s.stage.rocks(22, 5);
    const rng = seededRandom(33);
    const debris = Array.from({ length: 22 }, () => ({ x: (rng() - 0.5) * 2.8, y: (rng() - 0.5) * 1.5, z: (rng() - 0.6) * 1.2, r: 0.014 + rng() ** 2 * 0.06, seed: rng() * 20 }));
    const place = new THREE.Vector3();
    for (const p of wreck.rig.plumes) p.visible = false;
    return (t) => {
      wreck.fly(-0.1 + t * 0.05, 0.02, 0.9, 0.3, { size: 0.95, roll: t * 0.24 + 0.6 });
      debris.forEach((d, i) => rocks.set(i, s.stage.at((d.x + t * 0.05) * s.narrow, d.y, d.z, place), d.r * s.stage.unit, d.seed, t * 0.7));
      rocks.done();
      // One lamp still works
      if (Math.sin(t * 9) > 0.55) s.glow(0.08, -0.05, 0.16, '#FF6B5A', 1, 0.3);
      if (Math.random() < 0.05) s.burst(-0.15, 0.04, '#BFE4FF', 12, 0.35);
      const k = smoothstep(t, 1, 2.6);
      s.you(lerp(1.3, 0.55, k), lerp(-0.9, -0.42, k), k * 0.8);
    };
  },

  /** A mind that nobody was expecting. */
  mente(s) {
    const color = css(s.cast.a.color);
    const nodes = Array.from({ length: 70 }, (_, i) => {
      const up = 1 - (2 * (i + 0.5)) / 70;
      const a = i * 2.39996;
      const flat = Math.sqrt(1 - up * up);
      return new THREE.Vector3(Math.cos(a) * flat, up, Math.sin(a) * flat).multiplyScalar(0.58);
    });
    const links = Array.from({ length: 30 }, (_, i) => ({ p: i * 2, q: (i * 2 + 5 + (i % 3) * 3) % 70, draw: s.line(color) }));
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    return (t) => {
      const turn = t * 0.5;
      const on = 0.35 + smoothstep(t, 0.3, 2.2) * 0.65;
      nodes.forEach((n, i) => {
        p.copy(n).applyAxisAngle(up, turn);
        const beat = Math.max(0, Math.sin(t * 4 - n.length() * 3 - i * 0.37));
        s.glow(p.x / s.narrow, p.y, 0.035 + beat * 0.05, beat > 0.6 ? '#FFFFFF' : color, on * (0.35 + beat) * (0.6 + p.z * 0.6), p.z);
      });
      links.forEach((l, i) => {
        p.copy(nodes[l.p]).applyAxisAngle(up, turn);
        q.copy(nodes[l.q]).applyAxisAngle(up, turn);
        l.draw(p.x / s.narrow, p.y, q.x / s.narrow, q.y, 0.025, on * 0.5 * Math.max(0, Math.sin(t * 3 + i)));
      });
      s.glow(0, 0, 0.5 + Math.sin(t * 3) * 0.05, color, on * 0.9);
      s.glow(0, 0, 0.16, '#FFFFFF', on);
    };
  },

  /** What is left of a star, on its way. */
  rio(s) {
    return (t) => {
      const wave = (x: number) => Math.sin(x * 2.1 + t * 0.7) * 0.28 - x * 0.14;
      for (let i = 0; i < 9; i++) {
        const x = -1.9 + Math.random() * 3.6;
        s.speck(x, wave(x) + (Math.random() - 0.5) * 0.3, 0.5, Math.cos(x * 2.1 + t * 0.7) * 0.29 - 0.07, 1.3, 0.016 + Math.random() ** 3 * 0.05, ['#FFD98A', '#8AD8FF', '#C79BFF', '#FFFFFF'][i % 4], 0.9);
      }
      for (let i = 0; i < 46; i++) {
        const x = -2 + (i / 45) * 4;
        s.glow(x, wave(x), 0.28, i % 2 ? '#5FA8FF' : '#C07BFF', 0.1, -0.2);
      }
      const x = lerp(-1.5, 1.1, smoothstep(t, 0, MOMENT_SECONDS));
      s.you(x, wave(x) - 0.02, 0.8 + t * 0.12);
    };
  },
};

/** Puts one of them on a stage. */
export function buildMoment(stage: Stage, kind: Exclude<MomentKind, 'discurso' | 'despegue'>, cast: Cast, lift: number) {
  const set = new Set3D(stage, cast);
  const play = { ...SCENES, ...EVENT_SCENES }[kind](set);
  return {
    /** To be called between \`begin\` and \`end\` of the stage. */
    update(t: number, dt: number): void {
      flameClock.value += dt;
      set.tick(t);
      // A camera that is never quite still, and that leaves room for the words below
      const k = t / MOMENT_SECONDS;
      const { camera } = stage;
      camera.position.x += (k - 0.5) * 0.9;
      camera.position.y += -lift * stage.unit;
      camera.position.z *= 1.05 - k * 0.08;
      camera.rotation.y = (k - 0.5) * 0.028;
      play(t, dt);
    },
    dispose: () => set.dispose(),
  };
}
