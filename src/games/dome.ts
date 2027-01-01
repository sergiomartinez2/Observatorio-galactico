import type { GameResult } from '../types/simulation';
import { clamp, extra, livesFor, rand, Sparks, type Input, type Minigame, type Setup, type Status } from './kit';

/** Everything that falls has to be blown up before it reaches the cities. */

const LENGTH = 23;
/** Here one slip costs a whole city, so the hard ones only go a little beyond the normal ones. */
const gentle = (level: number) => (level < 0.78 ? level * 0.85 : 0.69 + (level - 0.8) * 0.28);
export const FLOOR = 0.74;

export interface Warhead {
  id: number;
  at: number;
  x0: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dead: boolean;
  /** Height at which it opens and becomes three. */
  splits?: number;
  /** How much it weaves from side to side as it comes down. */
  weave?: number;
}

export interface Interceptor {
  id: number;
  x0: number;
  y0: number;
  x: number;
  y: number;
  tx: number;
  ty: number;
  dead: boolean;
}

export interface Blast {
  id: number;
  x: number;
  y: number;
  age: number;
  r: number;
}

export const BLAST_LIFE = 1.25;

export class DomeGame implements Minigame {
  result: GameResult | null = null;
  sparks = new Sparks();
  time = 0;
  width: number;
  cities: Array<{ x: number; alive: boolean }> = [];
  bases: number[];
  warheads: Warhead[] = [];
  interceptors: Interceptor[] = [];
  blasts: Blast[] = [];
  aim = { x: 0, y: -0.1 };
  reload = 0;
  shake = 0;
  private reach: number;
  private ids = 0;
  private total: number;
  private stopped = 0;

  constructor(private setup: Setup) {
    const level = gentle(setup.level);
    this.width = Math.min(setup.view().bx * 0.94, 1.55);
    this.reach = 0.19 - level * 0.055 - extra(level) * 0.03;
    const count = Math.max(4, livesFor(setup.level, 5));
    for (let i = 0; i < count; i++) this.cities.push({ x: (-1 + (2 * (i + 0.5)) / count) * this.width * 0.86, alive: true });
    this.bases = [-this.width * 0.97, this.width * 0.97];
    const n = Math.round(14 + level * 15);
    this.total = n;
    const speed = 0.2 + level * 0.17 + extra(level) * 0.01;
    const top = -setup.view().by - 0.1;
    for (let i = 0; i < n; i++) {
      const x0 = rand(-this.width, this.width);
      const target = this.cities[Math.floor(Math.random() * count)].x + rand(-0.04, 0.04);
      const fall = speed * rand(0.9, 1.15) * (1 + (i / n) * 0.3);
      const secs = (FLOOR - top) / fall;
      this.warheads.push({ id: i, at: 0.4 + (i / n) * (LENGTH - 7) + rand(-0.4, 0.4), x0, x: x0, y: top, vx: (target - x0) / secs, vy: fall, dead: false, weave: level > 0.45 && i % 3 === 1 ? rand(0.14, 0.22) + level * 0.08 : undefined, splits: level > 0.5 && i % (level > 0.72 ? 4 : 7) === 2 ? rand(-0.45, -0.1) : undefined });
    }
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 1.8);
    for (const b of this.blasts) b.age += dt;
    this.blasts = this.blasts.filter((b) => b.age < BLAST_LIFE);
    if (this.result) return;
    this.reload = Math.max(0, this.reload - dt);

    const kx = (input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('ArrowLeft') ? 1 : 0);
    const ky = (input.keys.has('ArrowDown') ? 1 : 0) - (input.keys.has('ArrowUp') ? 1 : 0);
    if (kx || ky) {
      this.aim.x += kx * dt * 1.5;
      this.aim.y += ky * dt * 1.5;
    } else if (input.at) this.aim = { ...input.at };
    const view = this.setup.view();
    this.aim.x = clamp(this.aim.x, -view.bx, view.bx);
    this.aim.y = clamp(this.aim.y, -view.by, FLOOR - 0.12);
    if ((input.click || input.hits.includes(' ')) && this.reload === 0) {
      const from = Math.abs(this.aim.x - this.bases[0]) < Math.abs(this.aim.x - this.bases[1]) ? this.bases[0] : this.bases[1];
      this.interceptors.push({ id: ++this.ids, x0: from, y0: FLOOR - 0.03, x: from, y: FLOOR - 0.03, tx: this.aim.x, ty: this.aim.y, dead: false });
      this.reload = 0.36 + gentle(this.setup.level) * 0.09;
      this.setup.cue('lanzar');
    }

    for (const m of this.interceptors) {
      const dx = m.tx - m.x;
      const dy = m.ty - m.y;
      const d = Math.hypot(dx, dy);
      const go = 1.9 * dt;
      if (d <= go) {
        m.dead = true;
        this.blasts.push({ id: m.id, x: m.tx, y: m.ty, age: 0, r: this.reach });
      } else {
        m.x += (dx / d) * go;
        m.y += (dy / d) * go;
      }
    }
    this.interceptors = this.interceptors.filter((m) => !m.dead);

    for (const w of this.warheads) {
      if (w.dead || this.time < w.at) continue;
      // They straighten at the end, so they still fall where they were going
      w.x += (w.vx + (w.weave ?? 0) * Math.cos((this.time - w.at) * 3.4) * clamp((FLOOR - w.y) * 2)) * dt;
      w.y += w.vy * dt;
      if (w.splits !== undefined && w.y > w.splits) {
        w.splits = undefined;
        this.sparks.burst(w.x, w.y, this.setup.danger, 12, 0.5);
        const aims = this.cities.filter((c) => c.alive).sort(() => Math.random() - 0.5);
        for (let k = 0; k < 2; k++) {
          const city = aims[k % aims.length];
          if (!city) break;
          const secs = (FLOOR - w.y) / w.vy;
          this.warheads.push({ id: this.warheads.length, at: 0, x0: w.x, x: w.x, y: w.y, vx: (city.x - w.x) / secs, vy: w.vy * rand(0.94, 1.06), dead: false });
          this.total++;
        }
      }
      for (const b of this.blasts) {
        // The fire grows fast and then lingers
        const r = b.r * clamp(b.age / 0.25) * (b.age > 1 ? 0.7 : 1);
        if (Math.hypot(w.x - b.x, w.y - b.y) > r + 0.02) continue;
        w.dead = true;
        this.stopped++;
        this.sparks.burst(w.x, w.y, '#FFD9A0', 20, 0.9);
        // One explosion sets off the next
        this.blasts.push({ id: ++this.ids, x: w.x, y: w.y, age: 0, r: this.reach * (0.62 - gentle(this.setup.level) * 0.17) });
        this.setup.cue({ note: 60 + ((this.stopped * 3) % 17) });
        break;
      }
      if (w.dead || w.y < FLOOR - 0.03) continue;
      w.dead = true;
      this.shake = 1;
      this.blasts.push({ id: ++this.ids, x: w.x, y: FLOOR - 0.03, age: 0.1, r: 0.14 });
      this.sparks.burst(w.x, FLOOR - 0.04, this.setup.danger, 50, 1.2);
      this.setup.cue('mal');
      const city = this.cities.find((c) => c.alive && Math.abs(c.x - w.x) < 0.14);
      if (city) city.alive = false;
    }
    const left = this.cities.filter((c) => c.alive).length;
    if (left === 0) this.result = { skill: 'mal', score: 0 };
    else if (this.warheads.every((w) => w.dead)) {
      const share = left / this.cities.length;
      this.result = { skill: share === 1 ? 'gran' : share >= 0.5 ? 'bien' : 'mal', score: share };
    }
  }

  status(): Status {
    return {
      left: this.warheads.filter((w) => !w.dead).length / this.total,
      lives: { now: this.cities.filter((c) => c.alive).length, max: this.cities.length },
      text: 'Ciudades en pie',
    };
  }
}
