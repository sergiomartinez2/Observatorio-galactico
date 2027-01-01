import type { GameResult } from '../types/simulation';
import { clamp, extra, press, rand, Sparks, TAU, type Input, type Minigame, type Setup, type Status } from './kit';

/** They come in waves out of the dark, and they must not get past. */

const LENGTH = 24;

export interface Drone {
  id: number;
  at: number;
  /** Where it is on the screen and how far: 1 is the distance, 0 is on top of you. */
  x: number;
  y: number;
  depth: number;
  age: number;
  life: number;
  ax: number;
  ay: number;
  phase: number;
  swing: number;
  /** Seconds it has been in the sights, and the jump it makes to get out of them. */
  seen: number;
  jump: { x: number; y: number };
  leap?: { x: number; y: number };
  hull: number;
  hit: number;
  dead: boolean;
  gone: boolean;
}

export interface Bolt {
  id: number;
  x: number;
  y: number;
  /** How far what it hit was; 1 when it hit nothing. */
  depth: number;
  age: number;
  side: number;
  hit: boolean;
}

export class HuntGame implements Minigame {
  result: GameResult | null = null;
  sparks = new Sparks();
  time = 0;
  aim = { x: 0, y: 0 };
  drones: Drone[] = [];
  bolts: Bolt[] = [];
  /** Explosions to be drawn: where, how far and since when. */
  blasts: Array<{ id: number; x: number; y: number; depth: number; age: number }> = [];
  reload = 0;
  /** Firing at nothing heats the cannons, and when they are red hot they stop. */
  heat = 0;
  burnt = false;
  hurt = 0;
  /** On top of a target. */
  locked = false;
  private reach: number;
  private ids = 0;
  private shots = 0;

  constructor(private setup: Setup) {
    const level = press(setup.level);
    this.reach = 0.13 - level * 0.045 ;
    const n = Math.round(11 + level * 12 + extra(level) * 2);
    const view = setup.view();
    const bx = Math.min(view.bx * 0.72, 1.15);
    const by = Math.min(view.by * 0.55, 0.62);
    let t = 0.6;
    for (let i = 0; i < n; i++) {
      // They come in pairs and threes
      if (i % 3 === 0) t += (LENGTH - 7) / (n / 3);
      const life = (5.2 - level * 1.7 - extra(level) * 0.12) * rand(0.92, 1.12);
      this.drones.push({
        id: i,
        at: t - (LENGTH - 7) / (n / 3) + 0.4 + (i % 3) * 0.42,
        x: 0, y: 0, depth: 1, age: 0, life,
        ax: rand(-bx, bx), ay: rand(-by, by),
        phase: rand(0, TAU),
        swing: (0.16 + level * 0.26 + extra(level) * 0.03) * rand(0.7, 1.2),
        hull: level > 0.55 && i % (level > 0.72 ? 3 : 4) === 2 ? 2 : 1,
        seen: 0, jump: { x: 0, y: 0 },
        hit: 0, dead: false, gone: false,
      });
    }
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    for (const b of this.bolts) b.age += dt;
    for (const b of this.blasts) b.age += dt;
    this.bolts = this.bolts.filter((b) => b.age < 0.22);
    this.blasts = this.blasts.filter((b) => b.age < 1.6);
    if (this.result) return;
    this.reload = Math.max(0, this.reload - dt);
    this.heat = Math.max(0, this.heat - dt * (this.burnt ? 0.62 : 0.3));
    if (this.heat === 0) this.burnt = false;
    const view = this.setup.view();
    const kx = (input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('ArrowLeft') ? 1 : 0);
    const ky = (input.keys.has('ArrowDown') ? 1 : 0) - (input.keys.has('ArrowUp') ? 1 : 0);
    if (kx || ky) {
      this.aim.x += kx * dt * 1.7;
      this.aim.y += ky * dt * 1.7;
    } else if (input.at) this.aim = { ...input.at };
    this.aim.x = clamp(this.aim.x, -view.bx, view.bx);
    this.aim.y = clamp(this.aim.y, -view.by, view.by);

    let best: Drone | null = null;
    let near = Infinity;
    for (const d of this.drones) {
      d.hit = Math.max(0, d.hit - dt * 4);
      if (d.dead || d.gone || this.time < d.at) continue;
      d.age += dt;
      const k = d.age / d.life;
      d.depth = Math.max(0.05, 1 - k * 0.95);
      // The closer, the wider they swing
      const wide = 0.35 + k * 0.9;
      d.x = d.ax * wide + Math.sin(d.age * 1.9 + d.phase) * d.swing * wide;
      d.y = d.ay * wide + Math.cos(d.age * 1.5 + d.phase * 1.7) * d.swing * 0.7 * wide;
      if (k >= 1) {
        d.gone = true;
        this.hurt = 1;
        this.setup.cue('mal');
        continue;
      }
      d.x += d.jump.x;
      d.y += d.jump.y;
      const off = Math.hypot(d.x - this.aim.x, d.y - this.aim.y);
      // A near one is bigger
      if (off < this.reach * (0.75 + (1 - d.depth) * 0.9) && off < near) {
        near = off;
        best = d;
      }
    }
    this.locked = best !== null;
    // They notice that somebody is aiming at them, and get out of the way
    const nerve = press(this.setup.level);
    for (const d of this.drones) {
      if (d !== best) continue;
      d.seen += dt;
      if (nerve < 0.38 || d.seen < 0.2 - nerve * 0.04) continue;
      d.seen = -0.25;
      const a = rand(0, TAU);
      const far = 0.15 + nerve * 0.08;
      d.leap = { x: clamp(d.jump.x + Math.cos(a) * far, -0.3, 0.3), y: clamp(d.jump.y + Math.sin(a) * far * 0.8, -0.22, 0.22) };
    }
    for (const d of this.drones) {
      if (!d.leap) continue;
      const k = Math.min(1, dt * 11);
      d.jump.x += (d.leap.x - d.jump.x) * k;
      d.jump.y += (d.leap.y - d.jump.y) * k;
    }
    if ((input.click || input.down || input.keys.has(' ')) && this.reload === 0 && !this.burnt) {
      this.reload = 0.27;
      this.shots++;
      const d = best as Drone | null;
      this.heat += d ? 0.03 : 0.1 + press(this.setup.level) * 0.09;
      if (this.heat >= 1) {
        this.heat = 1;
        this.burnt = true;
      }
      this.bolts.push({ id: ++this.ids, x: d?.x ?? this.aim.x, y: d?.y ?? this.aim.y, depth: d?.depth ?? 1, age: 0, side: this.shots % 2 ? 1 : -1, hit: d !== null });
      if (d) {
        d.hull--;
        d.hit = 1;
        if (d.hull <= 0) {
          d.dead = true;
          this.blasts.push({ id: d.id, x: d.x, y: d.y, depth: d.depth, age: 0 });
          this.setup.cue({ note: 62 + ((d.id * 5) % 18) });
        }
      } else this.setup.cue({ note: 48 });
    }
    if (this.drones.every((d) => d.dead || d.gone)) {
      const share = this.drones.filter((d) => d.dead).length / this.drones.length;
      this.result = { skill: share >= 0.93 ? 'gran' : share >= 0.6 + extra(press(this.setup.level)) * 0.1 ? 'bien' : 'mal', score: share };
    }
  }

  status(): Status {
    const down = this.drones.filter((d) => d.dead).length;
    return { left: this.drones.filter((d) => !d.dead && !d.gone).length / this.drones.length, text: this.burnt ? 'Cañones ardiendo' : `${down} de ${this.drones.length}`, warn: this.burnt, meter: { value: this.heat, label: 'Calor de los cañones', good: this.heat < 0.6 } };
  }
}
