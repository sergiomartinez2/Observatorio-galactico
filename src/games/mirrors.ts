import type { GameResult } from '../types/simulation';
import { clamp, extra, Sparks, type Input, type Minigame, type Setup, type Status } from './kit';

/** A star, a world in the dark, and a handful of mirrors that somebody has to turn. */

type Dir = [number, number];

export interface Mirror {
  c: number;
  r: number;
  /** '/' or '\\'. */
  slash: boolean;
  /** 0..1, for the eye to follow the turn. */
  turned: number;
  lit: boolean;
}

const pick = (n: number) => Math.floor(Math.random() * n);

export class MirrorsGame implements Minigame {
  result: GameResult | null = null;
  sparks = new Sparks();
  time = 0;
  cols: number;
  rows: number;
  /** Size of a cell. */
  cell: number;
  mirrors: Mirror[] = [];
  star = { c: -1, r: 0 };
  goal = { c: 0, r: 0 };
  /** The way of the light, in cells. */
  ray: Array<{ c: number; r: number }> = [];
  cursor = 0;
  usingKeys = false;
  done = 0;
  readonly length: number;
  private turns = 0;

  constructor(private setup: Setup) {
    const { level } = setup;
    const view = setup.view();
    const tall = view.bx < view.by * 0.8;
    const long = level < 0.36 ? 5 : level < 0.78 ? 6 : 8;
    const short = level < 0.36 ? 4 : 5;
    this.cols = tall ? short : long;
    this.rows = tall ? long : short;
    this.cell = Math.min((view.bx * 1.72) / (this.cols + 1.2), 1.75 / this.rows, 0.4);
    this.length = 46 - level * 20 - extra(level) * 7;
    const bends = level < 0.18 ? 2 : level < 0.36 ? 3 : level < 0.78 ? 4 : level < 0.95 ? 6 : 7;
    while (!this.layOut(bends));
  }

  /** Walks a path with the wanted number of bends, puts a mirror on each and then spoils them. */
  private layOut(bends: number): boolean {
    const used = new Set<string>();
    const key = (c: number, r: number) => `${c},${r}`;
    this.mirrors = [];
    this.star = { c: -1, r: pick(this.rows) };
    let [c, r] = [-1, this.star.r];
    let d: Dir = [1, 0];
    for (let b = 0; b <= bends; b++) {
      // How far it could go straight on
      const free: Array<[number, number]> = [];
      let [x, y] = [c + d[0], r + d[1]];
      while (x >= 0 && y >= 0 && x < this.cols && y < this.rows && !used.has(key(x, y))) {
        free.push([x, y]);
        x += d[0];
        y += d[1];
      }
      if (free.length === 0) return false;
      const steps = b === bends ? free.length : 1 + pick(free.length);
      for (const [fx, fy] of free.slice(0, steps)) used.add(key(fx, fy));
      [c, r] = free[steps - 1];
      if (b === bends) {
        this.goal = { c, r };
        break;
      }
      const sides: Dir[] = d[0] ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0]];
      const next = sides[pick(2)];
      // '/' sends right to up; '\' sends right to down
      const slash = d[0] * next[1] < 0 || d[1] * next[0] < 0;
      this.mirrors.push({ c, r, slash, turned: 1, lit: false });
      d = next;
    }
    // Some others that are only there to confuse
    const extra = Math.round(2 + this.setup.level * 4);
    for (let i = 0; i < 40 && this.mirrors.length < bends + extra; i++) {
      const [x, y] = [pick(this.cols), pick(this.rows)];
      if (used.has(key(x, y))) continue;
      used.add(key(x, y));
      this.mirrors.push({ c: x, r: y, slash: Math.random() < 0.5, turned: 1, lit: false });
    }
    // At least two of the good ones have to be wrong at the beginning
    const order = this.mirrors.slice(0, bends).sort(() => Math.random() - 0.5);
    order.forEach((m, i) => {
      if (i < Math.max(2, Math.ceil(bends * 0.6))) m.slash = !m.slash;
    });
    this.trace();
    return !this.solved;
  }

  solved = false;

  private trace(): void {
    for (const m of this.mirrors) m.lit = false;
    let [c, r] = [this.star.c, this.star.r];
    let d: Dir = [1, 0];
    this.ray = [{ c, r }];
    this.solved = false;
    for (let i = 0; i < 120; i++) {
      c += d[0];
      r += d[1];
      if (c === this.goal.c && r === this.goal.r) {
        this.ray.push({ c, r });
        this.solved = true;
        return;
      }
      if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) {
        // Off into space
        this.ray.push({ c: c + d[0] * 5, r: r + d[1] * 5 });
        return;
      }
      const m = this.mirrors.find((x) => x.c === c && x.r === r);
      if (!m) continue;
      m.lit = true;
      this.ray.push({ c, r });
      d = m.slash ? [-d[1], -d[0]] : [d[1], d[0]];
    }
  }

  /** From a cell to where it is on the screen. */
  place(c: number, r: number): { x: number; y: number } {
    return { x: (c - (this.cols - 1) / 2 + 0.25) * this.cell, y: (r - (this.rows - 1) / 2) * this.cell };
  }

  private flip(m: Mirror): void {
    m.slash = !m.slash;
    m.turned = 0;
    this.turns++;
    this.trace();
    const at = this.place(m.c, m.r);
    this.sparks.burst(at.x, at.y, '#FFE9B8', 8, 0.4);
    this.setup.cue({ note: this.solved ? 79 : 62 + this.ray.length * 2 });
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    for (const m of this.mirrors) m.turned = Math.min(1, m.turned + dt * 5);
    if (this.result) return;
    if (this.solved) {
      this.done += dt;
      if (this.done > 1.1) {
        const used = (this.time - this.done) / this.length;
        this.result = { skill: used < 0.45 ? 'gran' : 'bien', score: clamp(1 - used) };
      }
      return;
    }
    if (input.click && input.at) {
      this.usingKeys = false;
      let best = this.cell * 0.62;
      let chosen: Mirror | null = null;
      for (const m of this.mirrors) {
        const p = this.place(m.c, m.r);
        const d = Math.hypot(p.x - input.at.x, p.y - input.at.y);
        if (d < best) [best, chosen] = [d, m];
      }
      if (chosen) this.flip(chosen);
    }
    for (const k of input.hits) {
      const now = this.mirrors[this.cursor];
      if (k === ' ' || k === 'Enter') {
        if (this.usingKeys) this.flip(now);
        this.usingKeys = true;
      }
      const d: Dir | undefined = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, Dir>)[k];
      if (!d) continue;
      this.usingKeys = true;
      // The nearest one that way
      let best = Infinity;
      this.mirrors.forEach((m, i) => {
        const along = (m.c - now.c) * d[0] + (m.r - now.r) * d[1];
        const across = Math.abs((m.c - now.c) * d[1]) + Math.abs((m.r - now.r) * d[0]);
        const cost = along + across * 2.2;
        if (along > 0 && cost < best) [best, this.cursor] = [cost, i];
      });
    }
    if (this.time >= this.length && !this.solved) this.result = { skill: 'mal', score: 0 };
  }

  status(): Status {
    return { left: 1 - (this.time - this.done) / this.length, text: this.solved ? '¡Luz!' : `${this.turns} ${this.turns === 1 ? 'giro' : 'giros'}` };
  }
}
