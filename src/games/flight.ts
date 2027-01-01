import type { GameResult } from '../types/simulation';
import { clamp, extra, livesFor, rand, Sparks, TAU, type Input, type Minigame, type Setup, type Status } from './kit';

/** Through a field of wreckage, following a trail of lights. */

const LENGTH = 21;

export interface Piece {
  x: number;
  y: number;
  r: number;
  seed: number;
  spin: number;
  light: boolean;
  taken: boolean;
}

export class FlightGame implements Minigame {
  result: GameResult | null = null;
  drift = 0;
  time = 0;
  x = 0;
  lean = 0;
  readonly max: number;
  lives: number;
  safe = 0;
  pieces: Piece[] = [];
  nextLight = 0.5;
  nextRock = 0.9;
  lights = 0;
  taken = 0;
  phase = rand(0, TAU);
  sparks = new Sparks();

  constructor(private setup: Setup) {
    this.max = this.lives = livesFor(setup.level, 4);
  }

  speed(): number {
    return (0.74 + this.setup.level * 0.62 + extra(this.setup.level) * 0.2) * (1 + (this.time / LENGTH) * 0.3);
  }

  width(): number {
    return Math.min(this.setup.view().bx * 0.9, 1.35);
  }

  get shipY(): number {
    return Math.min(this.setup.view().by - 0.5, 0.72);
  }

  /** The safe way through, which the lights follow. */
  path(time: number): number {
    const t = time * (0.75 + this.setup.level * 0.35) + this.phase;
    return (Math.sin(t) * 0.62 + Math.sin(t * 1.83 + 1) * 0.34) * (this.width() - 0.12);
  }

  step(dt: number, input: Input): void {
    if (this.result) return;
    const view = this.setup.view();
    this.time += dt;
    this.safe = Math.max(0, this.safe - dt);
    const speed = this.speed();
    this.drift += dt * speed * 0.25;
    const top = -view.by - 0.25;
    const shipY = this.shipY;
    const width = this.width();

    const keys = (input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('ArrowLeft') ? 1 : 0);
    const before = this.x;
    if (keys) this.x += keys * dt * 1.9;
    else if (input.at) this.x += clamp(input.at.x - this.x, -dt * 3.4, dt * 3.4);
    this.x = clamp(this.x, -width, width);
    this.lean += (clamp((this.x - before) / Math.max(dt, 0.001) / 3, -0.6, 0.6) - this.lean) * Math.min(1, dt * 9);

    const ending = this.time > LENGTH - 2.2;
    if (!ending && this.time >= this.nextLight) {
      this.nextLight += 0.52;
      this.lights++;
      this.pieces.push({ x: this.path(this.time), y: top, r: 0.05, seed: 0, spin: 0, light: true, taken: false });
    }
    if (!ending && this.time >= this.nextRock) {
      this.nextRock += (rand(0.3, 0.48) - this.setup.level * 0.17) * (1 - extra(this.setup.level) * 0.3);
      const r = rand(0.06, 0.13 + this.setup.level * 0.05);
      const way = this.path(this.time);
      const x = rand(-width - 0.1, width + 0.1);
      // Never on top of the trail
      if (Math.abs(x - way) > r + 0.19 - extra(this.setup.level) * 0.055) this.pieces.push({ x, y: top, r, seed: Math.random() * 99, spin: rand(-2, 2), light: false, taken: false });
    }

    for (const p of this.pieces) {
      p.y += speed * dt;
      const d = Math.hypot(p.x - this.x, p.y - shipY);
      if (p.taken) continue;
      if (p.light && d < 0.14) {
        p.taken = true;
        this.taken++;
        this.sparks.burst(p.x, p.y, '#FDE68A', 8, 0.6);
        this.setup.cue({ note: 74 + ((this.taken * 2) % 15) });
      } else if (!p.light && this.safe === 0 && d < p.r + 0.035) {
        p.taken = true;
        this.lives--;
        this.safe = 1.1;
        this.sparks.burst(this.x, shipY, this.setup.danger, 34, 1.3);
        this.setup.cue('mal');
      }
    }
    this.pieces = this.pieces.filter((p) => p.y < view.by + 0.3 && !(p.taken && p.light));
    const score = this.lights ? this.taken / this.lights : 0;
    if (this.lives <= 0) this.result = { skill: 'mal', score: score * 0.6 };
    else if (this.time >= LENGTH) {
      this.result = { skill: this.lives === this.max && score >= 0.7 ? 'gran' : this.lives >= 2 || score >= 0.55 ? 'bien' : 'mal', score };
    }
  }

  status(): Status {
    return { left: 1 - this.time / LENGTH, lives: { now: this.lives, max: this.max }, text: `${this.taken} ${this.taken === 1 ? 'luz' : 'luces'}` };
  }
}
