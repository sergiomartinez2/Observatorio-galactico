import * as THREE from 'three';
import type { EventMoment } from '../../types/simulation';
import { cosmicClock, createBeam, createBlackHole, createStarSurface } from '../cosmicModels';
import { seededRandom } from '../noise';
import type { FleetLook } from './fleets';
import { burstingStation, clamp, convoy, css, FAR, lerp, pair, smoothstep, type Build, type Play, type Set3D } from './momentKit';

/*
 * What happens in the galaxy without anybody asking: a colony that leaves, a war inside a people, a
 * star that dies. Each one has its own scene, made with the same tools as those of the decisions.
 */

const RED = '#FF4D5E';
const GOLD = '#FFC96B';

/** How far towards us the skin of a ball is, so a light can be laid on it. */
const skin = (radius: number, x: number, y: number) => Math.sqrt(Math.max(0, radius * radius - x * x - y * y)) + 0.03;

/** Cities of a world: points spread over the face that is seen. */
function cities(count: number, radius: number, seed: number): Array<{ x: number; y: number; z: number; beat: number }> {
  const rng = seededRandom(seed);
  return Array.from({ length: count }, () => {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * radius * 0.84;
    const [x, y] = [Math.cos(a) * r, Math.sin(a) * r];
    return { x, y, z: skin(radius, x, y), beat: rng() * 6 };
  });
}

/** From one city to another over the sky of their world. */
function arc(p: { x: number; y: number }, q: { x: number; y: number }, k: number, radius: number): [number, number, number] {
  const [x, y] = [lerp(p.x, q.x, k), lerp(p.y, q.y, k)];
  const up = Math.sin(k * Math.PI);
  return [x, y - up * 0.16, skin(radius, x, y) + up * 0.28];
}

/** A star in its place: with its light, its size and its glow. */
function sunAt(s: Set3D, radius: number, color: string): (x: number, y: number, size: number, glow?: number) => void {
  const star = createStarSurface(radius * s.stage.unit, color);
  s.stage.fixed.add(star);
  return (x, y, size, glow = 0.8) => {
    s.pin(star, x, y, 0, size);
    s.glow(x, y, radius * 2.5 * size, color, glow, -0.2);
  };
}

function hole(s: Set3D, radius: number): (x: number, y: number, size: number) => void {
  const u = s.stage.unit;
  const body = new THREE.Group();
  body.add(createBlackHole(radius * u, radius * 3.9 * u, 90));
  body.rotation.set(0.3, 0, -0.16);
  s.stage.fixed.add(body);
  return (x, y, size) => s.pin(body, x, y, 0, size);
}

/** Two fleets, one in front of the other. `turn` is how much they have turned their backs. */
function facing(s: Set3D, count = 5) {
  const rng = seededRandom(31);
  const side = (look: FleetLook, dir: number) =>
    Array.from({ length: count }, (_, i) => ({ ship: s.ship(look), dir, y: -0.46 + (i / (count - 1)) * 0.95 + (rng() - 0.5) * 0.08, back: rng() * 0.3, z: (rng() - 0.4) * 0.4, size: 0.3 + rng() * 0.14, wave: rng() * 6 }));
  const all = [...side(s.cast.a, -1), ...side(s.cast.b, 1)];
  return (near: (dir: number) => number, turn: number, weapons: string, power: number) => {
    for (const f of all) {
      const x = f.dir * (near(f.dir) + f.back);
      const y = f.y + Math.sin(s.t * 1.2 + f.wave) * 0.02;
      const a = turn * Math.PI;
      f.ship.fly(x, y, x - f.dir * Math.cos(a) * 2, y - Math.sin(a) * 2, { z: f.z, size: f.size });
      s.glow(x - f.dir * 0.17 * Math.cos(a), y, 0.09, weapons, power * (0.75 + Math.sin(s.t * 9 + f.wave) * 0.25), f.z + 0.1);
    }
  };
}

/** A star that bursts, and what it leaves behind. */
function supernova(s: Set3D, leaves: 'pulsar' | 'agujero'): Play {
  const star = sunAt(s, 0.34, '#FFB36B');
  const AT = 1.45;
  const rest = leaves === 'agujero' ? hole(s, 0.13) : null;
  const faro = new THREE.Group();
  if (!rest) {
    for (const up of [0, Math.PI]) {
      const beam = createBeam(0.1 * s.stage.unit, 1.9 * s.stage.unit, '#9FD0FF', 1.6);
      beam.rotation.z = up;
      faro.add(beam);
    }
    s.stage.fixed.add(faro);
  }
  const rng = seededRandom(12);
  const shell = Array.from({ length: 150 }, () => ({ a: rng() * Math.PI * 2, r: 0.6 + rng() * 0.55, size: 0.14 + rng() * 0.3, hue: ['#FF7A4D', '#FF4D8A', '#6BB8FF', '#FFD9A0'][Math.floor(rng() * 4)] }));
  return (t, dt) => {
    cosmicClock.value += dt * 3;
    const before = smoothstep(t, 0, AT);
    const shrink = smoothstep(t, AT - 0.3, AT);
    if (t < AT) star(0, 0, (1 + before * 0.55 + Math.sin(t * 22) * 0.02 * before) * (1 - shrink * 0.75), 0.7 + before * 0.5);
    else star(0, 0, 0, 0);
    s.once('estalla', AT, () => {
      s.stage.shake = 1;
      s.burst(0, 0, '#FFE3B0', 150, 2.4);
      s.burst(0, 0, '#FF7AA8', 90, 1.7);
    });
    const age = t - AT;
    if (age < 0) return void (faro.visible = false);
    s.glow(0, 0, 3.4, '#FFF3DC', Math.exp(-age * 2.6) * 2.2);
    const out = 1 - Math.exp(-age * 1.25);
    for (const p of shell) s.glow(Math.cos(p.a) * p.r * out * 1.25, Math.sin(p.a) * p.r * out * 0.92, p.size * (0.6 + out), p.hue, 0.15 * (1 - out * 0.4));
    const left = smoothstep(age, 0.5, 1.4);
    if (rest) rest(0, 0, left);
    else {
      faro.visible = left > 0.01;
      s.pin(faro, 0, 0, 0, Math.max(0.001, left));
      faro.rotation.set(0.5, 0, t * 3.4);
      s.glow(0, 0, 0.2, '#CFE6FF', left * (1.1 + Math.sin(t * 20) * 0.4));
    }
  };
}

/** Good times, arriving or leaving. */
function golden(s: Set3D, ends: boolean): Play {
  const home = s.home(s.cast.a, 0.6);
  const air = s.veil(0.625, GOLD, 'aire');
  const parade = Array.from({ length: 7 }, (_, i) => ({ ship: s.ship(s.cast.a), a: (i / 7) * Math.PI * 2 }));
  return (t) => {
    const k = smoothstep(t, 0.2, 2.6);
    const gold = ends ? 1 - k : k;
    home.put(0, 0.08);
    home.lights(0.8 + gold * 0.9);
    air(0, 0.08, 0.1 + gold * 0.85, 0.4 + gold * 0.6);
    s.stage.studio.sun.intensity = 1.2 + gold * 3.8;
    s.glow(0, 0.02, 1.7, GOLD, gold * 0.5, -0.9);
    for (const { ship, a } of parade) {
      const turn = a + t * 0.55;
      const at = (n: number): [number, number, number] => [Math.cos(n) * 1.02, 0.08 + Math.sin(n) * 0.34, Math.sin(n) * 0.95];
      const [x, y, z] = at(turn);
      const [nx, ny] = at(turn + 0.1);
      ship.fly(x, y, nx, ny, { z, size: 0.25 * smoothstep(gold, 0.05, 0.6) });
    }
    if (Math.random() < gold * 0.9) {
      const x = (Math.random() - 0.5) * 1.5;
      s.speck(x, 0.5, (Math.random() - 0.5) * 0.08, ends ? 0.25 : -0.5, 1.7, 0.02 + Math.random() * 0.02, GOLD, 0.9);
    }
  };
}

export const EVENT_SCENES: Record<EventMoment, Build> = {
  /** The thread that tied a colony to its capital breaks, and it lights up in a colour of its own. */
  independencia(s) {
    const mother = s.home(s.cast.a, 0.44);
    const colony = s.home(s.cast.a, 0.4, { seed: 41, size: 1024, kind: 'desértico' });
    const free = s.home({ color: 0xffc96b, style: s.cast.a.style }, 0.4, { seed: 41, size: 1024, kind: 'desértico' });
    const thread = s.line(css(s.cast.a.color));
    const rest = s.line(css(s.cast.a.color));
    const governors = convoy(s, s.cast.a, 4, 0.24);
    const AT = 1.6;
    s.light(-10, 18, 26, 2.6);
    return (t) => {
      const pull = smoothstep(t, 0.3, AT);
      const loose = smoothstep(t, AT, AT + 0.7);
      const own = t > AT + 0.55;
      mother.put(-FAR, 0.2);
      mother.lights(1.3 - loose * 0.5);
      const shake = pull * (1 - loose) * 0.014;
      const [cx, cy] = [0.6 + loose * 0.16 + Math.sin(t * 57) * shake, -0.04 + Math.sin(t * 71) * shake];
      colony.put(cx, cy, own ? 0 : 1);
      free.put(cx, cy, own ? 1 : 0);
      colony.lights(1.2 * (1 - smoothstep(t, 0.9, AT + 0.3)));
      free.lights(smoothstep(t, AT + 0.6, 3.2) * 2.4);
      // It gets thinner and trembles, until it gives way in the middle
      const tremble = Math.sin(t * 64) * 0.016 * pull;
      const [x0, y0, x1, y1] = [-0.6, 0.13, cx - 0.36, cy + 0.02];
      const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2 + tremble];
      const bright = 1.2 * (1 - loose);
      thread(x0, y0, lerp(mx, x0, loose), lerp(my, y0, loose) + loose * 0.1, 0.17 - pull * 0.08, bright);
      rest(lerp(mx, x1, loose), lerp(my, y1, loose) + loose * 0.1, x1, y1, 0.17 - pull * 0.08, bright);
      if (t < AT) s.glow(mx, my, 0.1 + pull * 0.16, lerp(0, 1, pull) > 0.5 ? '#FFFFFF' : css(s.cast.a.color), pull * 0.9);
      s.once('rompe', AT, () => {
        s.stage.shake = 0.5;
        s.burst(mx, my, '#FFFFFF', 46, 1);
        s.burst(mx, my, css(s.cast.a.color), 60, 1.2);
      });
      s.glow(cx, cy, 0.95, GOLD, smoothstep(t, AT + 0.5, 3) * 0.5, -0.5);
      s.once('suya', AT + 0.55, () => s.burst(cx, cy, GOLD, 80, 1.2));
      if (own) s.waves(cx, cy, GOLD, smoothstep(t, AT + 0.6, 2.9) * 0.55, 0.42, 1, 2);
      [2.7, 3.05, 3.4].forEach((at, i) =>
        s.once(`cohete${i}`, at, () => s.burst(cx + [-0.3, 0.34, 0.02][i], cy - [0.44, 0.38, 0.56][i], [GOLD, '#FF8AA0', '#8AE6FF'][i], 40, 0.55))
      );
      // Those who came to give orders go home
      governors((k) => [lerp(0.5, -0.78, k), lerp(0.16, 0.3, k) + Math.sin(k * Math.PI) * 0.26], (lag) => (t - AT - 0.3 - lag * 0.5) / 1.9);
    };
  },

  /** It begins in one square, and by dawn nobody obeys any more. */
  bandera(s) {
    s.night();
    const R = 0.68;
    const world = s.home(s.cast.a, R, { seed: 41, size: 1024 });
    const old = css(s.cast.a.color);
    const square = { x: -0.16, y: 0.12 };
    const towns = cities(60, R, 37).map((c) => ({ ...c, d: Math.hypot(c.x - square.x, c.y - square.y) })).sort((p, q) => p.d - q.d);
    const leaving = [14, 26, 40].map((i, n) => ({ from: towns[i], at: 1.5 + n * 0.35, ship: s.ship(s.cast.a) }));
    return (t) => {
      const reach = Math.max(0, t - 0.7) * 0.46;
      world.put(-0.1, 0.12);
      world.lights(0.35);
      for (const c of towns) {
        const k = smoothstep(reach - c.d, 0, 0.09);
        // The light of the capital goes off before the new one comes on
        const power = k < 0.5 ? 0.75 * (1 - k * 2) : (k * 2 - 1) * (1.05 + Math.sin(t * 6 + c.beat) * 0.15);
        s.glow(c.x - 0.1, 0.12 + c.y, k < 0.5 ? 0.046 : 0.056, k < 0.5 ? old : GOLD, power, c.z);
      }
      const lit = smoothstep(t, 0.3, 0.8);
      s.glow(square.x - 0.1, 0.12 + square.y, 0.1 + lit * 0.07, '#FFF0C8', lit * (1 + Math.sin(t * 9) * 0.15), skin(R, square.x, square.y));
      for (const at of [0.7, 1.5, 2.3]) {
        const age = t - at;
        if (age > 0 && age < 1.5) for (let j = 0; j < 40; j++) {
          const a = (j / 40) * Math.PI * 2;
          const [x, y] = [square.x + Math.cos(a) * age * 0.46, square.y + Math.sin(a) * age * 0.46];
          if (Math.hypot(x, y) < R * 0.97) s.glow(x - 0.1, 0.12 + y, 0.03, GOLD, (1 - age / 1.5) * 0.7, skin(R, x, y));
        }
      }
      s.glow(-0.1, 0.12, 1.25, GOLD, smoothstep(t, 1.6, 3.4) * 0.4, -0.7);
      // Whoever gave the orders leaves with what fits in a ship
      for (const { from, at, ship } of leaving) {
        const k = smoothstep(t, at, at + 2.1);
        const [x, y] = [lerp(from.x - 0.1, 1.5, k ** 1.6), lerp(0.12 + from.y, -0.75, k)];
        ship.fly(x, y, x + 0.8, y - 0.5 + k * 0.3, { z: lerp(from.z, 0.1, k), size: t > at ? 0.3 * smoothstep(k, 0, 0.12) : 0 });
        s.once(`sale${at}`, at, () => s.burst(from.x - 0.1, 0.12 + from.y, old, 20, 0.45));
      }
      if (t > 2.4 && Math.random() < 0.35) {
        const c = towns[Math.floor(Math.random() * 60)];
        s.burst(c.x - 0.1, 0.12 + c.y - 0.05, [GOLD, '#FF8AA0', '#8AE6FF'][Math.floor(Math.random() * 3)], 12, 0.3);
      }
    };
  },

  /** The fleet of the capital comes to put things in order and finds the door shut. */
  bloqueo(s) {
    const free: FleetLook = { color: 0xffc96b, style: s.cast.a.style };
    const colony = s.home(free, 0.4, { seed: 41, size: 1024 });
    const rng = seededRandom(73);
    const wall = Array.from({ length: 9 }, (_, i) => ({ ship: s.ship(free), a: Math.PI + ((i - 4) / 4) * 0.95, at: 0.2 + Math.abs(i - 4) * 0.14 }));
    const fleet = Array.from({ length: 7 }, (_, i) => ({ ship: s.ship(s.cast.a), y: -0.5 + (i / 6) * 1, back: rng() * 0.32, z: (rng() - 0.4) * 0.4, size: 0.34 + rng() * 0.16 }));
    return (t) => {
      const [cx, cy] = [0.78, 0.04];
      colony.put(cx, cy);
      colony.lights(1.2 + smoothstep(t, 2.6, 3.6));
      const up = smoothstep(t, 0.9, 1.7);
      for (const w of wall) {
        const k = smoothstep(t, w.at, w.at + 0.9);
        const r = lerp(0.3, 0.72, k);
        const [x, y] = [cx + Math.cos(w.a) * r, cy + Math.sin(w.a) * r];
        w.ship.fly(x, y, x + Math.cos(w.a), y + Math.sin(w.a), { z: 0.15, size: 0.25 * smoothstep(k, 0, 0.2) });
        s.glow(x + Math.cos(w.a) * 0.12, y + Math.sin(w.a) * 0.12, 0.06, GOLD, up * (0.8 + Math.sin(t * 7 + w.a * 3) * 0.25), 0.25);
      }
      // From ship to ship, a line that is not crossed
      for (let j = 0; j < 46; j++) {
        const a = Math.PI + (j / 45 - 0.5) * 2.1;
        s.glow(cx + Math.cos(a) * 0.86, cy + Math.sin(a) * 0.86, 0.045, GOLD, up * (0.5 + Math.sin(t * 8 - j * 0.5) * 0.3), 0.15);
      }
      const come = smoothstep(t, 0, 1.7);
      const turn = smoothstep(t, 2.2, 3) * Math.PI;
      const go = smoothstep(t, 2.5, 4.4);
      for (const f of fleet) {
        const x = lerp(-1.9, -0.42, come) - f.back - go * 0.9;
        const y = f.y + Math.sin(t * 1.3 + f.back * 20) * 0.015;
        f.ship.fly(x, y, x + Math.cos(turn) * 2, y - Math.sin(turn) * 2, { z: f.z, size: f.size });
        s.glow(x + Math.cos(turn) * 0.17, y, 0.08, RED, smoothstep(t, 1.1, 1.6) * (1 - smoothstep(t, 1.9, 2.3)), f.z + 0.1);
      }
      s.once('ganan', 2.9, () => s.burst(cx, cy, GOLD, 90, 1.3));
      if (t > 2.9) s.waves(cx, cy, GOLD, 0.5 * (1 - smoothstep(t, 3.5, 3.9)), 0.44, 1, 2);
      [3.1, 3.35, 3.6].forEach((at, i) => s.once(`cohete${i}`, at, () => s.burst(cx + [-0.28, 0.3, 0][i], cy - [0.45, 0.4, 0.58][i], [GOLD, '#FF8AA0', '#8AE6FF'][i], 36, 0.5)));
    };
  },

  /** The same world against itself. */
  guerracivil(s) {
    s.night();
    const R = 0.68;
    const home = s.home(s.cast.a, R);
    const all = cities(44, R, 5);
    const ours = all.filter((c) => c.x < -0.03);
    const theirs = all.filter((c) => c.x > 0.03);
    const color = css(s.cast.a.color);
    const rng = seededRandom(23);
    const shots = Array.from({ length: 16 }, (_, i) => ({ from: (i % 2 ? ours : theirs)[Math.floor(rng() * 9)], to: (i % 2 ? theirs : ours)[Math.floor(rng() * 9)], hue: i % 2 ? color : RED, at: 0.45 + i * 0.19 }));
    return (t) => {
      const on = smoothstep(t, 0, 0.6);
      home.put(0, 0.08);
      home.lights(0.55 + Math.sin(t * 31) * 0.12);
      // Each half lights its sky in its own colour
      s.glow(-0.62, 0.04, 0.95, color, 0.5 * on, -0.5);
      s.glow(0.62, 0.04, 0.95, RED, 0.5 * on, -0.5);
      for (const c of ours) s.glow(c.x, 0.08 + c.y, 0.05, color, on * (0.75 + Math.sin(t * 5 + c.beat) * 0.3), c.z);
      for (const c of theirs) s.glow(c.x, 0.08 + c.y, 0.05, RED, on * (0.75 + Math.sin(t * 5 + c.beat) * 0.3), c.z);
      // The front burns from pole to pole
      for (let i = 0; i < 70; i++) {
        const y = -0.62 + (i / 69) * 1.24;
        const x = Math.sin(y * 9 + t * 0.8) * 0.055 + Math.sin(y * 31) * 0.02 + Math.sin(i * 12.9) * 0.024;
        s.glow(x, 0.08 + y * 0.98, 0.035 + (i % 5) * 0.011, i % 3 ? '#FF7A3D' : '#FFC27A', on * Math.max(0, 0.35 + Math.sin(t * 11 + i * 2.4) * 0.35), skin(R, x, y));
      }
      if (Math.random() < 0.5) s.speck((Math.random() - 0.5) * 0.14, 0.08 + (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.1, -0.14, 0.9, 0.03, '#8A5A4A', 0.6 * on);
      shots.forEach((shot, i) => {
        const k = (t - shot.at) / 0.62;
        if (k > 0 && k < 1) for (let j = 0; j < 7; j++) {
          const [x, y, z] = arc(shot.from, shot.to, Math.max(0, k - j * 0.028), R);
          s.glow(x, 0.08 + y, 0.045 - j * 0.004, j ? shot.hue : '#FFFFFF', 1 - j * 0.13, z);
        }
        if (k >= 1) s.glow(shot.to.x, 0.08 + shot.to.y, 0.2, '#FFB26B', Math.exp(-(k - 1) * 2.4) * 1.3, shot.to.z);
        s.once(`da${i}`, shot.at + 0.62, () => {
          s.stage.shake = Math.max(s.stage.shake, 0.35);
          s.burst(shot.to.x, 0.08 + shot.to.y, '#FFB070', 14, 0.5);
        });
      });
    };
  },

  /** Everybody fires at once, and then there are no lights. */
  nuclear(s) {
    s.night();
    const R = 0.66;
    const home = s.home(s.cast.a, R);
    const smoke = s.veil(0.68, '#B5562A', 'aire');
    const all = cities(26, R, 8);
    const rng = seededRandom(3);
    const shots = Array.from({ length: 15 }, (_, i) => ({ from: all[i], to: all[(i + 7 + Math.floor(rng() * 8)) % 26], at: 0.25 + i * 0.07, long: 0.85 + rng() * 0.4 }));
    return (t) => {
      const dark = smoothstep(t, 1.3, 2.5);
      home.put(0, 0.1);
      home.lights(1.4 * (1 - dark) + 0.01);
      smoke(0, 0.1, smoothstep(t, 1.6, 3) * 0.8, 0.25 + smoothstep(t, 1.6, 3.4) * 0.75);
      shots.forEach((shot, i) => {
        const k = (t - shot.at) / shot.long;
        if (k > 0 && k < 1) for (let j = 0; j < 9; j++) {
          const [x, y, z] = arc(shot.from, shot.to, Math.max(0, k - j * 0.03), R);
          s.glow(x, 0.1 + y, 0.045 - j * 0.003, j ? '#FFC9A0' : '#FFFFFF', 1 - j * 0.1, z);
        }
        const age = t - shot.at - shot.long;
        if (age >= 0) {
          s.glow(shot.to.x, 0.1 + shot.to.y, 0.16 + age * 0.14, '#FFE2B8', Math.exp(-age * 3) * 2.2, shot.to.z + age * 0.05);
          s.glow(shot.to.x, 0.1 + shot.to.y, 0.15 + age * 0.05, '#FF5A2A', Math.exp(-age * 0.9) * 0.75, shot.to.z);
        }
        s.once(`cae${i}`, shot.at + shot.long, () => {
          s.stage.shake = Math.max(s.stage.shake, 0.55);
          s.burst(shot.to.x, 0.1 + shot.to.y, '#FF9A5A', 16, 0.6);
        });
      });
      // The ash goes up, and somewhere somebody has lit a fire
      if (t > 1.8 && Math.random() < 0.8) s.speck((Math.random() - 0.5) * 1.1, 0.1 + (Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.1, -0.12, 1.5, 0.03, '#8A5A48', 0.55);
      s.glow(0.14, 0.2, 0.07, '#FFD59A', smoothstep(t, 3, 3.6) * (1 + Math.sin(t * 15) * 0.15), skin(R, 0.14, 0.1));
    };
  },

  /** Two halves that aim at each other and do not breathe. */
  tension(s) {
    s.night();
    const R = 0.66;
    const home = s.home(s.cast.a, R);
    const all = cities(40, R, 15);
    const color = css(s.cast.a.color);
    const eyes = [0, 1, 2, 3].map((i) => ({ body: s.asset('satellite', s.cast.a), a: i * 1.57 }));
    const silos = all.slice(0, 12).map((c) => ({ ...c, draw: s.line(c.x < 0 ? color : RED) }));
    return (t) => {
      // The pulse goes faster and faster
      const beat = Math.max(0, Math.sin(t * t * 2.3 + t * 3)) ** 3;
      home.put(0, 0.1);
      home.lights(0.8 - beat * 0.3);
      for (const c of all) s.glow(c.x, 0.1 + c.y, 0.045, c.x < 0 ? color : RED, 0.55 + beat * 0.45, c.z);
      s.glow(0, 0.1, 1.15, RED, 0.12 + beat * 0.4 * smoothstep(t, 0, 2), -0.7);
      // They come out of the ground, look at each other and stay there
      const out = smoothstep(t, 0.6, 2.2) * (0.92 + Math.sin(t * 26) * 0.05);
      for (const c of silos) {
        const away = Math.hypot(c.x, c.y) || 1;
        const reach = 0.15 * out;
        c.draw(c.x, 0.1 + c.y, c.x + (c.x / away) * reach, 0.1 + c.y + (c.y / away) * reach - 0.05 * out, 0.05, out);
        s.glow(c.x + (c.x / away) * reach, 0.1 + c.y + (c.y / away) * reach - 0.05 * out, 0.05, '#FFFFFF', out * (0.5 + beat * 0.5), c.z + 0.05);
      }
      for (const { body, a } of eyes) {
        const turn = a + t * 0.5;
        const [x, y, z] = [Math.cos(turn) * 0.98, 0.1 + Math.sin(turn) * 0.3, Math.sin(turn) * 0.9];
        body.put(x, y, 0.17, turn * 2, z);
        s.glow(x, y, 0.07, RED, beat, z + 0.1);
      }
    };
  },

  /** The smoke of its own factories. */
  clima(s) {
    s.light(-24, 10, 24, 3.6);
    const R = 0.6;
    const home = s.home(s.cast.a, R);
    const smog = s.veil(0.625, '#D9702E', 'aire');
    const stacks = cities(9, R, 27);
    return (t) => {
      const k = smoothstep(t, 0.2, 3.3);
      home.put(0.12, 0.1);
      home.lights(1 - k * 0.5);
      smog(0.12, 0.1, 0.15 + k * 1.15, 0.2 + k * 0.8);
      // A sun that seems closer every year
      s.glow(-1.25, -0.5, 0.8 + k * 0.5, '#FF8A3D', 0.55 + k * 0.6, -0.3);
      s.glow(-1.25, -0.5, 0.26, '#FFF0C8', 1 + k * 0.4, -0.2);
      s.stage.studio.sun.intensity = 3.4 + k * 1.8;
      for (const c of stacks)
        if (Math.random() < 0.3) s.speck(0.12 + c.x, 0.1 + c.y, 0.06 + Math.random() * 0.1, -0.2 - Math.random() * 0.15, 1.3, 0.03 + Math.random() * 0.035, '#9A6A52', 0.5 + k * 0.4);
      // Storms
      if (t > 1.3 && Math.random() < 0.13) {
        const c = stacks[Math.floor(Math.random() * 9)];
        s.glow(0.12 + c.x, 0.1 + c.y, 0.24, '#E6F0FF', 1.4, c.z + 0.04);
      }
    };
  },

  dorada: (s) => golden(s, false),
  ocaso: (s) => golden(s, true),

  /** Many lights of different colours that end up being one. */
  union(s) {
    s.night();
    const R = 0.66;
    const home = s.home(s.cast.a, R);
    const color = css(s.cast.a.color);
    const hues = [RED, '#FFC96B', '#8DFFB0', '#C79BFF', '#6BD8FF'].map((h) => new THREE.Color(h));
    const own = new THREE.Color(s.cast.a.color);
    const all = cities(45, R, 51);
    const capitals = hues.map((_, i) => ({ x: Math.cos(i * 1.257 + 0.4) * 0.36, y: Math.sin(i * 1.257 + 0.4) * 0.36 }));
    const whose = all.map((c) => capitals.map((p, i) => ({ i, d: Math.hypot(p.x - c.x, p.y - c.y) })).sort((p, q) => p.d - q.d)[0].i);
    const roads = capitals.map((p, i) => ({ p, q: capitals[(i + 1) % 5], hue: i, draw: s.line(color), centre: s.line(color) }));
    const ships = [-0.5, 0, 0.5].map((a) => ({ a, ship: s.ship(s.cast.a) }));
    const mix = new THREE.Color();
    return (t) => {
      const near = smoothstep(t, 0.7, 2);
      const one = smoothstep(t, 1.7, 2.5);
      home.put(0, 0.14);
      home.lights(0.3 + one * 1.5);
      all.forEach((c, i) => {
        const far = Math.hypot(c.x, c.y) / R;
        const k = smoothstep(one * 1.5 - far * 0.5, 0, 0.6);
        s.stage.glowAt(s.spot(c.x, 0.14 + c.y, c.z), 0.052 * s.stage.unit, mix.copy(hues[whose[i]]).lerp(own, k), 0.8 + Math.sin(t * 4 + c.beat) * 0.2 * (1 - k) + k * 0.25);
      });
      for (const { p, q, draw, centre } of roads) {
        draw(p.x, 0.14 + p.y, lerp(p.x, q.x, near), 0.14 + lerp(p.y, q.y, near), 0.05, near * 0.9);
        centre(p.x, 0.14 + p.y, lerp(p.x, 0, near), 0.14 + lerp(p.y, 0, near), 0.05, near * 0.9);
      }
      s.glow(0, 0.14, 0.26, '#FFFFFF', one * 0.9, R + 0.06);
      s.glow(0, 0.14, 1.25, color, one * 0.45, -0.7);
      s.once('una', 2.1, () => s.burst(0, 0.14, color, 90, 1.5));
      // And the first ships leave for other stars
      const go = smoothstep(t, 2.5, 4.1);
      for (const { a, ship } of ships) {
        const [x, y] = [Math.sin(a) * (0.5 + go * 1.3), 0.14 - Math.cos(a) * (0.5 + go * 1.3)];
        ship.fly(x, y, x + Math.sin(a), y - Math.cos(a), { z: 0.3, size: go > 0 ? 0.26 * smoothstep(go, 0, 0.15) : 0 });
      }
    };
  },

  /** Panel after panel, until hardly any light gets out. */
  dyson(s) {
    const sun = sunAt(s, 0.36, '#FFD27A');
    s.light(0, 0, 30, 1.4);
    const u = s.stage.unit;
    const COUNT = 260;
    const swarm = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x24324f, metalness: 0.75, roughness: 0.35, envMapIntensity: 2.5, emissive: new THREE.Color(s.cast.a.color), emissiveIntensity: 0.16 });
    const panels = new THREE.InstancedMesh(new THREE.BoxGeometry(0.105 * u, 0.105 * u, 0.008 * u), metal, COUNT);
    panels.frustumCulled = false;
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    for (let i = 0; i < COUNT; i++) {
      const up = 1 - (2 * (i + 0.5)) / COUNT;
      const a = i * 2.39996;
      const flat = Math.sqrt(1 - up * up);
      at.set(Math.cos(a) * flat, up, Math.sin(a) * flat).multiplyScalar(0.58 * u);
      m.lookAt(at, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).setPosition(at);
      panels.setMatrixAt(i, m);
    }
    swarm.add(panels);
    s.stage.fixed.add(swarm);
    const tugs = [0, 2.1, 4.2].map((a) => ({ a, ship: s.ship(s.cast.a) }));
    const home = s.home(s.cast.a, 0.17);
    return (t, dt) => {
      cosmicClock.value += dt * 2;
      const k = smoothstep(t, 0.2, 3.3);
      sun(0, 0, 1, 0.95 - k * 0.6);
      panels.count = Math.floor(k * COUNT);
      s.pin(swarm, 0, 0);
      swarm.rotation.set(0.35, t * 0.22, 0.12);
      // What still gets out is only heat
      s.glow(0, 0, 1.15, '#FF5A2A', k * 0.5, -0.3);
      for (const { a, ship } of tugs) {
        const turn = a + t * 1.1;
        const [x, y] = [Math.cos(turn) * 0.84, Math.sin(turn) * 0.46];
        ship.fly(x, y, x - Math.sin(turn), y + Math.cos(turn) * 0.55, { z: Math.sin(turn) * 0.7, size: 0.2 });
        if (k < 1 && Math.random() < 0.2) s.burst(x * 0.72, y * 0.8, '#BFE4FF', 5, 0.25);
      }
      home.put(1.2, 0.4);
      home.lights(1 + k);
      if (k > 0.3) for (let i = 0; i < 2; i++) s.speck(0.5, 0.16, 0.6, 0.2, 1.05, 0.022, css(s.cast.a.color), k);
    };
  },

  /** They throw rubbish into the dark and get light in return. */
  penrose(s) {
    const pit = hole(s, 0.17);
    const station = s.asset('harvester', s.cast.a);
    const down = s.line('#FF9A5A');
    const up = s.line(css(s.cast.a.color));
    return (t, dt) => {
      cosmicClock.value += dt * 1.6;
      pit(0.34, 0, 1);
      const [x, y] = [-0.92, 0.24 + Math.sin(t) * 0.02];
      station.put(x, y, 0.5, 0.6 + t * 0.2, 0.3);
      const send = smoothstep(t, 0.3, 1.3);
      down(x + 0.2, y - 0.03, lerp(x + 0.2, 0.2, send), lerp(y - 0.03, 0.12, send), 0.06, send * (1 - smoothstep(t, 1.5, 1.9)) * 0.9);
      const back = smoothstep(t, 1.6, 2);
      up(0.22, -0.1, lerp(0.22, x + 0.14, back), lerp(-0.1, y - 0.1, back), 0.1 + back * 0.16, back * (1.4 + Math.sin(t * 33) * 0.25));
      s.once('sale', 1.65, () => {
        s.stage.shake = 0.5;
        s.burst(0.24, -0.08, css(s.cast.a.color), 50, 1.1);
      });
      s.glow(x, y, 0.3 + back * 0.35, css(s.cast.a.color), 0.15 + back * 0.45, -0.1);
      if (back > 0.5) s.waves(x, y, css(s.cast.a.color), 0.4, 0.25, 0.8, 2);
    };
  },

  /** A ship that got too close. */
  engullida(s) {
    const pit = hole(s, 0.18);
    const ship = s.ship(s.cast.a);
    const color = css(s.cast.a.color);
    return (t, dt) => {
      cosmicClock.value += dt * 1.6;
      pit(0.1, 0, 1);
      const k = smoothstep(t, 0, 3);
      const turn = -2.6 + k * k * 9;
      const r = lerp(1.5, 0.12, k ** 1.4);
      const at = (a: number, d: number): [number, number] => [0.1 + Math.cos(a) * d, Math.sin(a) * d * 0.42];
      const [x, y] = at(turn, r);
      const [nx, ny] = at(turn + 0.15, r * 0.97);
      const seen = 1 - smoothstep(t, 2.6, 3);
      ship.fly(x, y, nx, ny, { z: Math.sin(turn) * r * 0.5, size: 0.4 * seen });
      // What is nearer falls faster: it stretches like a thread
      ship.rig.group.scale.z *= 1 + k ** 3 * 2.6;
      ship.rig.group.scale.x *= 1 - k ** 3 * 0.6;
      if (seen > 0) s.speck(x, y, (0.1 - x) * 0.5, -y * 0.5, 0.8, 0.03, k > 0.6 ? '#FF6A3D' : color, 0.9);
      if (t > 2.9) s.glow(0.1, 0, 0.5, '#FF4A2A', Math.exp(-(t - 2.9) * 2.5) * 0.9, 0.3);
      // Its last signal, redder and slower
      if (t > 2.6) s.waves(0.1, 0, '#FF6A4D', 0.45 * (1 - smoothstep(t, 3.3, 3.9)), 0.3, 1.5, 2);
    };
  },

  supernova: (s) => supernova(s, 'pulsar'),
  colapso: (s) => supernova(s, 'agujero'),

  /** The light of a star that died long ago gets home. */
  onda(s) {
    const home = s.home(s.cast.a, 0.5);
    const burn = s.veil(0.52, '#FF7A3D', 'aire');
    return (t) => {
      const front = lerp(-1.9, 1.7, smoothstep(t, 0.5, 3.1) * 0.5 + clamp((t - 0.5) / 2.6, 0, 1) * 0.5);
      const hit = smoothstep(front, -0.3, 0.6);
      home.put(0.2, 0.1);
      home.lights(1.2 * (1 - hit * 0.8));
      burn(0.2, 0.1, hit * 1.1, 0.4 + hit * 0.6);
      s.glow(-1.5, -0.62, 0.5, '#FFE9C8', 1.3, -0.6);
      s.glow(-1.5, -0.62, 1.5, '#FF9ACB', 0.35, -0.7);
      s.stage.studio.sun.intensity = 2.6 + Math.exp(-((front - 0.1) ** 2) * 6) * 6;
      for (let layer = 0; layer < 3; layer++)
        for (let i = 0; i < 64; i++) {
          const y = -1.15 + (i / 63) * 2.3;
          const x = front - layer * 0.13 - (y + 0.3) ** 2 * 0.2 + Math.sin(y * 7 + t * 3 + layer) * 0.02;
          s.glow(x, y, 0.2 + ((i * 7) % 5) * 0.025, ['#FFF3DC', '#FF9ACB', '#8AB8FF'][layer], smoothstep(t, 0.4, 0.7) * [0.2, 0.13, 0.1][layer], 0.5);
        }
      // The air of the lit side goes away with it
      if (hit > 0.05 && hit < 1) for (let i = 0; i < 6; i++) {
        const a = (Math.random() - 0.5) * 2.6;
        s.speck(0.2 + Math.cos(a) * 0.5 * (Math.random() < 0.4 ? -1 : 1), 0.1 + Math.sin(a) * 0.5, 0.7 + Math.random() * 0.7, (Math.random() - 0.5) * 0.2, 1, 0.03 + Math.random() * 0.03, i % 2 ? '#FFB070' : css(s.cast.a.color), 0.9);
      }
      s.once('llega', 1.7, () => (s.stage.shake = 0.7));
    };
  },

  /** Its own sun slaps it in the face. */
  llamarada(s) {
    const sun = sunAt(s, 0.62, '#FFB04D');
    s.light(-34, 2, 14, 3.4);
    const home = s.home(s.cast.a, 0.34);
    const dawn = s.veil(0.385, '#6BFFC4');
    const rose = s.veil(0.4, '#FF6BD0');
    const eyes = [0.4, 2.2, 4.3].map((a, i) => ({ a, body: s.asset('satellite', s.cast.a), dies: 2 + i * 0.35 }));
    return (t, dt) => {
      cosmicClock.value += dt * 5;
      const rage = smoothstep(t, 0.3, 1.2);
      sun(-1.3, 0.05, 1 + rage * 0.05 + Math.sin(t * 17) * 0.008 * rage, 0.85 + rage * 0.4);
      const storm = smoothstep(t, 1.6, 2.2);
      home.put(0.62, 0.02);
      home.lights(Math.max(0.05, 1.3 - storm * (Math.sin(t * 43) > 0 ? 1.2 : 0.7)));
      dawn(0.62, 0.02, storm * 1.1, 0.55 + Math.sin(t * 2.2) * 0.12);
      rose(0.62, 0.02, storm * 0.6, 0.35 + Math.sin(t * 2.9) * 0.1);
      s.once('llamarada', 0.9, () => {
        s.burst(-0.75, 0, '#FFC070', 80, 1.5);
        s.stage.shake = 0.5;
      });
      if (t > 0.85 && t < 3.2) for (let i = 0; i < 9; i++) {
        // Thick in the middle and torn at the edges
        const y = (Math.random() + Math.random() + Math.random() - 1.5) * 0.34;
        s.speck(-1.3 + Math.sqrt(0.38 - y * y), y, 0.8 + Math.random() * 1.1, y * 0.5 + (Math.random() - 0.5) * 0.25, 0.7 + Math.random() * 0.6, 0.02 + Math.random() ** 2 * 0.07, i % 3 ? '#FF8A3D' : '#FFE0A0', 0.3 + Math.random() * 0.6);
      }
      for (const { a, body, dies } of eyes) {
        const turn = a + Math.min(t, dies) * 0.7;
        const [x, y] = [0.62 + Math.cos(turn) * 0.58, 0.02 + Math.sin(turn) * 0.42];
        body.put(x, y, 0.16, turn + (t > dies ? (t - dies) * 3 : 0), 0.35);
        if (t < dies) s.glow(x, y, 0.06, '#9DFFD0', 0.8, 0.45);
        s.once(`frito${a}`, dies, () => s.burst(x, y, '#BFE4FF', 30, 0.6));
      }
    };
  },

  /** The first lights on a world where there had never been any. */
  colonia(s) {
    s.night();
    const R = 0.66;
    const world = s.home(s.cast.a, R, { seed: 41, size: 1024 });
    const color = css(s.cast.a.color);
    const places = [{ x: -0.1, y: -0.06 }, { x: 0.2, y: 0.14 }, { x: -0.26, y: 0.2 }].map((p, i) => ({ ...p, z: skin(R, p.x, p.y), at: 1.3 + i * 0.3, ship: s.ship(s.cast.a) }));
    const towns = cities(38, R, 64).map((c) => ({ ...c, d: Math.min(...places.map((p) => Math.hypot(p.x - c.x, p.y - c.y))) }));
    return (t) => {
      world.put(0.1, 0.16);
      world.lights(smoothstep(t, 2.2, 3.8) * 0.9);
      for (const p of places) {
        const k = smoothstep(t, p.at - 1.3, p.at);
        const [x, y] = [lerp(-1.5, 0.1 + p.x, k), lerp(-1 + p.y, 0.16 + p.y, k ** 1.5)];
        p.ship.fly(x, y, x + 0.5, y + 0.12 + k * 0.4, { z: lerp(0.2, p.z, k), size: 0.34 * (1 - k * 0.72) * (t < p.at + 0.15 ? 1 : 0) });
        s.once(`baja${p.at}`, p.at, () => s.burst(0.1 + p.x, 0.16 + p.y, '#FFE2B0', 26, 0.45));
        s.glow(0.1 + p.x, 0.16 + p.y, 0.1, '#FFE2B0', smoothstep(t, p.at, p.at + 0.2) * 1.2, p.z);
        if (t > p.at) s.waves(0.1 + p.x, 0.16 + p.y, color, 0.35 * (1 - smoothstep(t, p.at + 0.6, p.at + 1.5)), 0.03, 0.3, 1);
      }
      const reach = Math.max(0, t - 1.5) * 0.3;
      for (const c of towns) s.glow(0.1 + c.x, 0.16 + c.y, 0.04, c.beat > 3 ? '#FFDFA8' : color, smoothstep(reach - c.d, 0, 0.1) * 0.95, c.z);
      s.glow(0.1, 0.16, 1.15, color, smoothstep(t, 2, 3.6) * 0.3, -0.7);
    };
  },

  /** Nobody fires. Nobody blinks either. */
  frente(s) {
    const [a, b] = pair(s, 0.3);
    const fleets = facing(s);
    return (t) => {
      const near = 0.95 - smoothstep(t, 0.2, 2) * 0.57;
      a.put(-1.32, 0.05);
      b.put(1.32, 0.05);
      fleets(() => near, 0, RED, smoothstep(t, 1.4, 2.4) * 1.1);
      const wall = smoothstep(t, 1, 2.2);
      for (let i = 0; i < 34; i++) s.glow(Math.sin(i * 2.3 + t * 5) * 0.008, -0.8 + (i / 33) * 1.6, 0.06, RED, wall * (0.5 + Math.sin(t * 7 - i * 0.6) * 0.3), 0.1);
      if (wall > 0.5 && Math.random() < 0.07) s.burst(0, (Math.random() - 0.5) * 1.1, '#FFC0A0', 8, 0.35);
    };
  },

  /** The guns go out one by one, and they turn round. */
  paz(s) {
    const [a, b] = pair(s, 0.3);
    const fleets = facing(s);
    return (t) => {
      const calm = smoothstep(t, 0.9, 1.9);
      const back = smoothstep(t, 2, 2.9);
      const go = smoothstep(t, 2.3, 4.2);
      a.put(-1.32, 0.05);
      b.put(1.32, 0.05);
      a.lights(1 + calm);
      b.lights(1 + calm);
      fleets(() => 0.38 + go * 0.5, back, calm > 0.5 ? '#9DFFC8' : RED, 1.1 - calm * 0.5);
      // A light between them, which is from both
      s.glow(0, 0, 0.14 + calm * 0.2, '#EFFFF4', calm * 0.9, 0.2);
      s.glow(0, 0, 1, '#9DFFC8', calm * 0.14);
      s.once('paz', 1.5, () => {
        s.burst(0, 0, '#9DFFC8', 70, 1.1);
        s.burst(0, 0, '#FFFFFF', 30, 0.7);
      });
      s.waves(0, 0, '#9DFFC8', calm * 0.5, 0.15, 1.3, 2);
    };
  },

  /** Somebody looks at a dot that was always there. */
  descubre(s) {
    s.night();
    const near = s.home(s.cast.a, 0.62);
    const other = s.home(s.cast.b, 0.3);
    const eye = s.asset('telescope', s.cast.a);
    const ray = s.line(css(s.cast.a.color));
    const color = css(s.cast.b.color);
    return (t) => {
      const look = smoothstep(t, 0.5, 1.4);
      const see = smoothstep(t, 1.5, 2.6);
      near.put(-1.06, 0.66);
      near.lights(1.2 + see * 0.5);
      eye.put(-0.58, 0.12, 0.46, 0.8 - look * 0.25, 0.3);
      // It looks here and there before it finds it
      const [tx, ty] = [0.74 + Math.sin(t * 3.1) * 0.3 * (1 - look), -0.3 + Math.cos(t * 2.3) * 0.22 * (1 - look)];
      ray(-0.48, 0.05, tx, ty, 0.06, (0.35 + look * 0.5) * (1 - see * 0.75));
      if (see < 0.3) s.glow(0.74, -0.3, 0.06, color, 0.7 + Math.sin(t * 6) * 0.3);
      other.put(0.74, -0.3, see);
      other.lights(see * 2);
      s.glow(0.74, -0.3, 0.75, color, see * 0.45, -0.3);
      s.once('ahi', 1.6, () => {
        s.burst(0.74, -0.3, '#FFFFFF', 30, 0.8);
        s.burst(0.74, -0.3, color, 50, 1);
      });
      if (see > 0) s.waves(0.74, -0.3, color, see * 0.6, 0.32, 0.95, 2);
      if (t > 2.7) for (let i = 0; i < 2; i++) s.speck(-0.75 + Math.random() * 0.3, 0.3, (Math.random() - 0.5) * 0.15, -0.35, 1.2, 0.02, css(s.cast.a.color), 0.8);
    };
  },

  /** Fine words of one colour, and underneath, another one. */
  mentira(s) {
    const [a, b] = pair(s, 0.4);
    const words = s.line('#EAF6FF');
    const truth = Array.from({ length: 6 }, () => s.line(RED));
    const rng = seededRandom(19);
    const bend = Array.from({ length: 7 }, (_, i) => (i === 0 || i === 6 ? 0 : (rng() - 0.5) * 0.24));
    return (t) => {
      const said = smoothstep(t, 0.2, 1.1);
      const out = smoothstep(t, 1.5, 2.2);
      a.put(-FAR, 0.1);
      b.put(FAR, 0.1);
      a.lights(1.2 - out * 0.6);
      b.lights(1.1 - out * 0.9);
      words(0.64, 0.06, lerp(0.64, -0.64, said), 0.06, 0.16, said * (1 - out) * 1.1);
      if (said > 0 && said < 1) s.glow(lerp(0.64, -0.64, said), 0.06, 0.14, '#FFFFFF', 0.9);
      // The line cracks and what was behind it comes out
      truth.forEach((draw, i) => {
        const point = (n: number): [number, number] => [0.64 - (n / 6) * 1.28, 0.06 + bend[n] * out + Math.sin(t * 40 + n * 2) * 0.01 * out];
        const [p, q] = [point(i), point(i + 1)];
        draw(p[0], p[1], q[0], q[1], 0.11, smoothstep(out * 6 - i, 0, 1) * (1 + Math.sin(t * 29 + i) * 0.35));
      });
      s.once('rompe', 1.6, () => {
        s.stage.shake = 0.6;
        s.burst(0, 0.06, RED, 70, 1.2);
        s.burst(0, 0.06, '#FFFFFF', 30, 0.8);
      });
      s.glow(FAR, 0.1, 0.7, RED, out * 0.6, -0.4);
      // And whoever believed it does not forget
      s.glow(-FAR, 0.1, 0.72, css(s.cast.a.color), smoothstep(t, 2.5, 3.5) * (0.4 + Math.sin(t * 8) * 0.12), -0.4);
    };
  },

  /** What each one knows crosses the sky and meets in the middle. */
  ciencia(s) {
    const [a, b] = pair(s, 0.36);
    const eye = s.asset('telescope', s.cast.a);
    s.light(-12, 20, 28, 3.4);
    const hues = [css(s.cast.a.color), css(s.cast.b.color)];
    const notes = Array.from({ length: 46 }, (_, i) => ({ side: i % 2, at: (i / 46) * 1, up: Math.sin(i * 7.7) * 0.05 }));
    return (t) => {
      const open = smoothstep(t, 0.2, 1);
      a.put(-FAR - 0.06, 0.1);
      b.put(FAR + 0.06, 0.1);
      a.lights(1 + open * 0.6);
      b.lights(1 + open * 0.6);
      const made = smoothstep(t, 1, 2.3);
      eye.put(0, 0.02, 0.52 * made, t * 0.5, 0.25);
      for (const n of notes) {
        const k = (t * 0.42 + n.at) % 1;
        const dir = n.side ? 1 : -1;
        const x = dir * lerp(0.72, 0.08, k);
        const y = 0.06 + n.up - Math.sin(k * Math.PI) * 0.3 * dir;
        s.glow(x, y, 0.035, n.at > 0.8 ? '#FFFFFF' : hues[n.side], open * Math.sin(k * Math.PI) * 1.1, 0.3);
      }
      s.glow(0, 0.02, 0.6, '#DDEBFF', made * 0.45, 0);
      s.once('lista', 2.2, () => {
        s.burst(0, 0, hues[0], 40, 0.9);
        s.burst(0, 0, hues[1], 40, 0.9);
      });
      if (made >= 1) s.waves(0, 0.02, '#DDEBFF', 0.45, 0.3, 1.5, 2);
    };
  },

  /** They dig until there is nothing left to dig. */
  agotado(s) {
    s.light(-26, 18, 24, 3);
    const mine = s.asset('harvester', s.cast.a);
    const drill = s.line(css(s.cast.a.color));
    const COUNT = 24;
    const rocks = s.stage.rocks(COUNT, 7);
    const rng = seededRandom(44);
    const field = Array.from({ length: COUNT }, (_, i) => ({ x: (rng() - 0.4) * 2.6, y: (rng() - 0.5) * 1.5, z: (rng() - 0.7) * 1.1, r: 0.04 + rng() ** 2 * 0.13, seed: rng() * 20, out: 0.3 + (i / COUNT) * 2.3 }));
    const place = new THREE.Vector3();
    return (t) => {
      const stop = smoothstep(t, 2.6, 3);
      field.forEach((r, i) => {
        rocks.set(i, s.stage.at(r.x * s.narrow, r.y, r.z, place), r.r * s.stage.unit, r.seed, t * 0.3);
        // The metal that shone inside goes out
        const left = 1 - smoothstep(t, r.out, r.out + 0.35);
        s.glow(r.x + r.r * 0.3, r.y - r.r * 0.2, r.r * 0.9, '#FFD27A', left * (0.75 + Math.sin(t * 3 + i) * 0.2), r.z + r.r);
      });
      rocks.done();
      const now = field.find((r) => t < r.out + 0.1) ?? field[COUNT - 1];
      mine.put(-0.62, 0.24, 0.52, 0.5 + t * 0.12 * (1 - stop), 0.35);
      drill(-0.48, 0.16, now.x, now.y, 0.07, (1 - stop) * (0.9 + Math.sin(t * 38) * 0.3));
      if (stop < 0.5) s.speck(now.x, now.y, (-0.5 - now.x) * 0.9, (0.18 - now.y) * 0.9, 1, 0.03, '#FFD27A', 1);
      // Only a red light is left on
      s.glow(-0.62, 0.1, 0.13, RED, stop * (Math.sin(t * 9) > 0 ? 1.2 : 0.15), 0.6);
    };
  },

  accidente: (s) => burstingStation(s, false),

  /** They turn everything off so nobody finds them. */
  silencio(s) {
    s.night();
    const R = 0.6;
    const home = s.home(s.cast.a, R);
    const color = css(s.cast.a.color);
    const towns = cities(36, R, 71).sort((p, q) => p.x - q.x);
    return (t) => {
      const k = smoothstep(t, 0.5, 2.8);
      home.put(0, 0.08);
      home.lights(1.5 * (1 - k) + 0.01);
      // The voice gets smaller and smaller, until it does not leave the house
      s.waves(0, 0.08, color, 0.9 * (1 - k), 0.62, lerp(1.9, 0.75, k), 3);
      towns.forEach((c, i) => s.glow(c.x, 0.08 + c.y, 0.045, '#FFE2B0', 1 - smoothstep(k * 1.1, i / 36, i / 36 + 0.08), c.z));
      s.glow(0, 0.08, 1.05, color, 0.3 * (1 - k), -0.7);
      // Behind a curtain somebody has left a candle
      s.glow(0.12, 0.2, 0.05, '#FFB46B', smoothstep(t, 2.9, 3.4) * (0.7 + Math.sin(t * 13) * 0.12), skin(R, 0.12, 0.12));
    };
  },

  /** A cloud that falls on itself until it catches fire. */
  naceestrella(s) {
    const star = sunAt(s, 0.3, '#FFD9A0');
    const rng = seededRandom(66);
    const gas = Array.from({ length: 190 }, () => ({ a: rng() * Math.PI * 2, r: 0.35 + rng() * 1.3, size: 0.16 + rng() * 0.34, hue: ['#7A5BFF', '#FF5B9A', '#4DB8FF', '#FFB06B'][Math.floor(rng() * 4)], up: (rng() - 0.5) * 0.3 }));
    const AT = 2.2;
    return (t, dt) => {
      cosmicClock.value += dt * 2;
      const fall = smoothstep(t, 0, AT);
      const lit = smoothstep(t, AT, AT + 0.3);
      for (const g of gas) {
        const r = lerp(g.r, 0.1 + g.r * 0.2, fall) + lit * g.r * 0.5 * smoothstep(t, AT, 3.9);
        const a = g.a + (fall * 2.6 + t * 0.2) / (0.5 + g.r * 0.6);
        s.glow(Math.cos(a) * r, Math.sin(a) * r * 0.55 + g.up * (1 - fall), g.size * (1 - fall * 0.45), g.hue, 0.085 + fall * 0.05 - lit * 0.05);
      }
      s.glow(0, 0, 0.14 + fall * 0.2, '#FFD9B0', fall * 0.9);
      star(0, 0, lit * (1 + Math.exp(-(t - AT) * 3) * 0.3), lit);
      s.once('prende', AT, () => {
        s.stage.shake = 0.6;
        s.burst(0, 0, '#FFF0D0', 120, 1.9);
        s.burst(0, 0, '#FF8AC0', 60, 1.3);
      });
      if (t > AT) {
        s.glow(0, 0, 2.4, '#FFF3DC', Math.exp(-(t - AT) * 2.6) * 1.5);
        s.waves(0, 0, '#FFE0B0', 0.5 * (1 - smoothstep(t, 3, 3.9)), 0.35, 1.8, 2);
      }
    };
  },

  /** A map on which their colour does not stop growing. */
  imperio(s) {
    const color = css(s.cast.a.color);
    const capital = s.home(s.cast.a, 0.2);
    const rng = seededRandom(90);
    const worlds = Array.from({ length: 74 }, (_, i) => {
      const r = 0.24 + (i / 74) ** 0.8 * 1.25;
      const a = r * 2.3 + (i % 2) * Math.PI + (rng() - 0.5) * 0.9;
      return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.56, r, size: 0.03 + rng() * 0.035 };
    });
    const roads = worlds.slice(0, 34).map((w, i) => ({ w, from: i < 4 ? { x: 0, y: 0, r: 0 } : worlds.slice(0, i).sort((p, q) => Math.hypot(p.x - w.x, p.y - w.y) - Math.hypot(q.x - w.x, q.y - w.y))[0], draw: s.line(color) }));
    const ships = Array.from({ length: 5 }, (_, i) => ({ ship: s.ship(s.cast.a), to: worlds[12 + i * 5], at: 0.4 + i * 0.4 }));
    return (t) => {
      const reach = smoothstep(t, 0.3, 3.4) * 1.6;
      capital.put(0, 0);
      capital.lights(1.6);
      for (const w of worlds) {
        const own = smoothstep(reach - w.r, 0, 0.12);
        s.glow(w.x, w.y, w.size * (1 + own * 0.7), own > 0.5 ? color : '#8C9BB8', 0.45 + own * 0.75);
        if (own > 0 && own < 1) s.glow(w.x, w.y, 0.17, '#FFFFFF', (1 - Math.abs(own * 2 - 1)) * 0.9);
      }
      for (const { w, from, draw } of roads) {
        const k = smoothstep(reach, Math.min(from.r, w.r), Math.max(from.r, w.r) + 0.05);
        draw(from.x, from.y, lerp(from.x, w.x, k), lerp(from.y, w.y, k), 0.03, k * 0.6);
      }
      for (const { ship, to, at } of ships) {
        const k = smoothstep(t, at, at + 1.7);
        ship.fly(to.x * k, to.y * k, to.x * 2, to.y * 2, { z: 0.15, size: 0.17 * Math.sin(k * Math.PI) });
      }
      s.glow(0, 0, 0.4 + reach * 0.75, color, 0.22, -0.4);
    };
  },

  /** What leaves here does not come back. */
  lanza(s) {
    const home = s.home(s.cast.a, 0.52);
    const shot = s.ship(s.cast.a, 'rkv');
    const trail = s.line('#FF8A5A');
    const AT = 1.7;
    return (t) => {
      home.put(-0.84, 0.42);
      home.lights(1.1 - smoothstep(t, 1, AT) * 0.4);
      const [x0, y0] = [-0.3, 0.02];
      const rise = smoothstep(t, 0, 1);
      const away = Math.max(0, t - AT);
      const far = Math.min(1.58, away ** 2 * 1.9 + away * 0.5);
      const [x, y] = [lerp(-0.66, x0, rise) + far * 0.94, lerp(0.14, y0, rise) - far * 0.34];
      const left = 1 - smoothstep(far, 0.5, 1.56);
      shot.fly(x, y, x + 0.94, y - 0.34, { z: 0.35 - Math.min(1.6, far), size: 0.5 * left * rise });
      // It takes a deep breath first
      const charge = smoothstep(t, 0.9, AT) * (1 - smoothstep(t, AT, AT + 0.15));
      s.glow(x - 0.17, y + 0.06, 0.12 + charge * 0.2, '#FF6A3D', charge * 1.5, 0.45);
      if (charge > 0.1) for (let i = 0; i < 3; i++) {
        const a = Math.random() * 6.28;
        s.speck(x - 0.17 + Math.cos(a) * 0.3, y + 0.06 + Math.sin(a) * 0.3, -Math.cos(a) * 0.6, -Math.sin(a) * 0.6, 0.45, 0.025, '#FFB070', charge);
      }
      s.once('sale', AT, () => {
        s.stage.shake = 0.9;
        s.boom(x0 - 0.17, y0 + 0.06, 0.17, 'impacto', 2.2);
        s.burst(x0 - 0.17, y0 + 0.06, '#FF9A5A', 70, 1.3);
      });
      trail(x0 - 0.1, y0 + 0.04, x, y, 0.12, away > 0 ? Math.exp(-away * 0.9) * 1.3 : 0);
      // Far away somebody has a lamp on and does not know
      s.glow(1.18, -0.52, 0.06, '#CFE0FF', 0.8 + Math.sin(t * 4) * 0.2, -0.4);
      if (t > 2.9) s.waves(1.18, -0.52, RED, smoothstep(t, 2.9, 3.4) * 0.6, 0.06, 0.32, 2);
    };
  },

  /** One goes in where it should not, and two are waiting. */
  choque(s) {
    const home = s.home(s.cast.a, 0.3);
    const border = s.veil(0.86, css(s.cast.a.color), true);
    const lost = s.ship(s.cast.b);
    const guards = [s.ship(s.cast.a), s.ship(s.cast.a)];
    const rays = [s.line(css(s.cast.a.color)), s.line(css(s.cast.a.color))];
    const AT = 2.35;
    return (t) => {
      const alarm = smoothstep(t, 0.9, 1.2);
      home.put(0.72, 0.16);
      home.lights(1 + alarm * 0.5);
      border(0.72, 0.16, 0.22 + alarm * (0.3 + Math.sin(t * 15) * 0.12), 1.25);
      const k = smoothstep(t, 0, AT);
      const [x, y] = [lerp(-1.5, -0.04, k), lerp(-0.34, -0.08, k)];
      lost.fly(x, y, x + 1, y + 0.18, { z: 0.3, size: t < AT ? 0.46 : 0, roll: t > 1.7 ? Math.sin(t * 20) * 0.16 : 0 });
      s.once('entra', 1, () => s.burst(-0.14, -0.14, css(s.cast.a.color), 40, 0.8));
      guards.forEach((g, i) => {
        const up = i ? 1 : -1;
        const out = smoothstep(t, 0.9, 1.8);
        const [gx, gy] = [lerp(0.62, 0.36, out), 0.1 + up * lerp(0.05, 0.4, out)];
        g.fly(gx, gy, x, y, { z: 0.35, size: 0.34 * smoothstep(out, 0, 0.2) });
        const fire = t > 1.75 && t < AT ? Math.max(0, Math.sin((t - 1.75) * 16 + i * 2)) : 0;
        rays[i](gx - 0.1, gy - up * 0.05, x + 0.1, y, 0.1, fire * 1.4);
      });
      s.once('cae', AT, () => {
        s.stage.shake = 0.8;
        s.boom(-0.04, -0.08, 0.24, 'impacto', 1.7);
        s.burst(-0.04, -0.08, '#FFB070', 70, 1.2);
        s.burst(-0.04, -0.08, css(s.cast.b.color), 50, 1);
      });
      if (t > AT) s.waves(-0.04, -0.08, css(s.cast.b.color), 0.5 * (1 - smoothstep(t, 3.2, 3.9)), 0.1, 1.5, 2);
    };
  },
};
