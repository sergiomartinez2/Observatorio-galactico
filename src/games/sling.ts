import type { GameResult } from '../types/simulation';
import { clamp, extra, livesFor, rand, Sparks, type Input, type Minigame, type Setup, type Status } from './kit';

/** One push, and gravity does the rest. */

const FAST = 1.55;
const STEP = 1 / 120;


export interface Well {
  x: number;
  y: number;
  mass: number;
  r: number;
}

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export class SlingGame implements Minigame {
  result: GameResult | null = null;
  time = 0;
  from = { x: 0, y: 0 };
  goal = { x: 0, y: 0 };
  wells: Well[] = [];
  aim = { angle: 0, power: 0.7 };
  used = 0;
  readonly shots: number;
  /** Size of the ring it has to reach. */
  readonly ring: number;
  flying: (Body & { age: number }) | null = null;
  trail: Array<{ x: number; y: number }> = [];
  old: Array<Array<{ x: number; y: number }>> = [];
  won = 0;
  sparks = new Sparks();

  constructor(private setup: Setup) {
    this.shots = livesFor(setup.level, 5);
    this.ring = 0.23 - setup.level * 0.07 - extra(setup.level) * 0.022;
    this.layOut();
  }

  /** Invents skies until one has an answer that is neither obvious nor impossible. */
  layOut(): void {
    const view = this.setup.view();
    const tall = view.bx < view.by * 0.8;
    const x = Math.min(view.bx - 0.3, 1.25);
    const y = Math.min(view.by - 0.55, 0.95);
    for (let tries = 0; tries < 60; tries++) {
      this.from = tall ? { x: rand(-0.3, 0.3), y } : { x: -x, y: rand(-0.35, 0.35) };
      this.goal = tall ? { x: rand(-0.35, 0.35), y: -y } : { x, y: rand(-0.45, 0.45) };
      const count = 1 + Math.round(this.setup.level * 1.6);
      this.wells = Array.from({ length: count }, (_, i) => {
        const k = (i + 1) / (count + 1);
        const side = rand(0.12, 0.42) * (Math.random() < 0.5 ? -1 : 1);
        const mass = rand(0.1, 0.2);
        return {
          x: this.from.x + (this.goal.x - this.from.x) * k + (tall ? side : rand(-0.08, 0.08)),
          y: this.from.y + (this.goal.y - this.from.y) * k + (tall ? rand(-0.08, 0.08) : side),
          mass,
          r: 0.05 + mass * 0.22,
        };
      });
      let good = 0;
      const n = 220;
      const ahead = Math.atan2(this.goal.y - this.from.y, this.goal.x - this.from.x);
      for (let i = 0; i < n; i++) if (this.lands(ahead + rand(-1, 1), rand(0.4, 1))) good++;
      const share = good / n;
      if (share > 0.07 - this.setup.level * 0.03 && share < 0.24 - this.setup.level * 0.13) break;
    }
    this.aim.angle = Math.atan2(this.goal.y - this.from.y, this.goal.x - this.from.x);
  }

  /** The first stretch of the way, as far as it is shown. The rest has to be imagined. */
  preview(): Array<{ x: number; y: number; k: number }> {
    const b = this.launch(this.aim.angle, this.aim.power);
    const reach = Math.round((0.95 - this.setup.level * 0.5 - extra(this.setup.level) * 0.12) / STEP);
    const dots: Array<{ x: number; y: number; k: number }> = [];
    for (let i = 0; i < reach; i++) {
      if (this.move(b) !== 'vuela') break;
      if (i % 7 === 0) dots.push({ x: b.x, y: b.y, k: i / reach });
    }
    return dots;
  }

  launch(angle: number, power: number): Body {
    return { ...this.from, vx: Math.cos(angle) * power * FAST, vy: Math.sin(angle) * power * FAST };
  }

  move(b: Body): 'vuela' | 'llega' | 'pierde' {
    for (const w of this.wells) {
      const dx = w.x - b.x;
      const dy = w.y - b.y;
      const d = Math.max(0.03, Math.hypot(dx, dy));
      if (d < w.r) return 'pierde';
      const pull = w.mass / (d * d);
      b.vx += (dx / d) * pull * STEP;
      b.vy += (dy / d) * pull * STEP;
    }
    b.x += b.vx * STEP;
    b.y += b.vy * STEP;
    if (Math.hypot(b.x - this.goal.x, b.y - this.goal.y) < this.ring) return 'llega';
    const view = this.setup.view();
    return Math.abs(b.x) > view.bx + 0.5 || Math.abs(b.y) > view.by + 0.5 ? 'pierde' : 'vuela';
  }

  lands(angle: number, power: number): boolean {
    const b = this.launch(angle, power);
    for (let i = 0; i < 560; i++) {
      const s = this.move(b);
      if (s !== 'vuela') return s === 'llega';
    }
    return false;
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    if (this.won > 0) this.won += dt;
    if (this.result) return;
    if (this.won > 0.9) {
      this.result = { skill: this.used <= (this.shots > 3 ? 2 : 1) ? 'gran' : 'bien', score: 1 - (this.used - 1) / this.shots };
      return;
    }
    if (this.won > 0) return;

    const kx = (input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('ArrowLeft') ? 1 : 0);
    const ky = (input.keys.has('ArrowUp') ? 1 : 0) - (input.keys.has('ArrowDown') ? 1 : 0);
    if (kx || ky) {
      this.aim.angle += kx * dt * 0.8;
      this.aim.power = clamp(this.aim.power + ky * dt * 0.5, 0.25, 1);
    } else if (input.at && (input.click || !input.keys.size)) {
      const dx = input.at.x - this.from.x;
      const dy = input.at.y - this.from.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.08) {
        this.aim.angle = Math.atan2(dy, dx);
        this.aim.power = clamp(d / 1.15, 0.25, 1);
      }
    }

    if (!this.flying) {
      if (input.click || input.hits.includes(' ') || input.hits.includes('Enter')) {
        this.flying = { ...this.launch(this.aim.angle, this.aim.power), age: 0 };
        this.trail = [];
        this.used++;
        this.setup.cue('lanzar');
      }
      return;
    }
    const f = this.flying;
    f.age += dt;
    for (let t = 0; t < dt; t += STEP) {
      const s = this.move(f);
      if (s === 'vuela' && f.age < 6) continue;
      if (s === 'llega') {
        this.won = 0.01;
        this.sparks.burst(this.goal.x, this.goal.y, '#FDE68A', 46, 1.1);
        this.setup.cue('bien');
      } else {
        this.sparks.burst(f.x, f.y, this.setup.danger, 26, 0.9);
        this.setup.cue('mal');
        if (this.used >= this.shots) this.result = { skill: 'mal', score: 0 };
      }
      this.old = [...this.old.slice(-2), this.trail];
      this.flying = null;
      return;
    }
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - f.x, last.y - f.y) > 0.03) this.trail.push({ x: f.x, y: f.y });
  }

  status(): Status {
    return { left: 1 - this.used / this.shots, text: `${this.shots - this.used} ${this.shots - this.used === 1 ? 'roca' : 'rocas'}` };
  }
}
