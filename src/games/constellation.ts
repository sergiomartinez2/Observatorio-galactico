import type { GameResult } from '../types/simulation';
import { extra, livesFor, rand, Sparks, TAU, type Input, type Minigame, type Setup, type Status } from './kit';

/** The sky says something in order, and it has to be said back. */

const COUNT = 7;
/** One note for each star: any order sounds well. */
const NOTES = [60, 62, 64, 67, 69, 72, 74];

export class ConstellationGame implements Minigame {
  result: GameResult | null = null;
  time = 0;
  stars: Array<{ x: number; y: number; lit: number }>;
  rounds: number[];
  round = 0;
  order: number[] = [];
  done = 0;
  readonly max: number;
  lives: number;
  mode: 'mirar' | 'repetir' | 'pausa' = 'pausa';
  clock = -0.5;
  shown = 0;
  wrong = 0;
  sparks = new Sparks();

  constructor(private setup: Setup) {
    this.max = this.lives = livesFor(setup.level, 4);
    const shift = rand(0, TAU);
    this.stars = Array.from({ length: COUNT }, (_, i) => {
      const a = shift + (i / COUNT) * TAU;
      const r = rand(0.5, 0.78);
      return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.92, lit: 0 };
    });
    const { level } = setup;
    this.rounds = level < 0.18 ? [2, 3, 4] : level < 0.36 ? [3, 4] : level < 0.6 ? [3, 4, 5] : level < 0.78 ? [4, 5, 6] : level < 0.95 ? [5, 7, 8] : [6, 8, 9];
    this.start();
  }

  start(): void {
    this.order = [];
    while (this.order.length < this.rounds[this.round]) {
      const next = Math.floor(Math.random() * COUNT);
      if (next !== this.order[this.order.length - 1]) this.order.push(next);
    }
    this.replay();
  }

  replay(): void {
    this.mode = 'mirar';
    this.clock = -0.7;
    this.shown = 0;
    this.done = 0;
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    this.wrong = Math.max(0, this.wrong - dt * 1.8);
    // In the hard ones the sky does not stop turning while it is remembered
    const spin = extra(this.setup.level) * 0.34 * dt;
    for (const s of this.stars) {
      s.lit = Math.max(0, s.lit - dt * 2.3);
      if (!spin) continue;
      const a = Math.atan2(s.y / 0.92, s.x) + spin;
      const r = Math.hypot(s.x, s.y / 0.92);
      s.x = Math.cos(a) * r;
      s.y = Math.sin(a) * r * 0.92;
    }
    if (this.result) return;
    this.clock += dt;
    if (this.mode === 'mirar') {
      const beat = 0.68 - this.setup.level * 0.26 - extra(this.setup.level) * 0.05;
      if (this.clock >= this.shown * beat) {
        if (this.shown >= this.order.length) {
          this.mode = 'repetir';
          return;
        }
        this.light(this.order[this.shown++]);
      }
      return;
    }
    if (this.mode === 'pausa') {
      if (this.clock > 0.75) this.start();
      return;
    }

    let chosen = -1;
    for (const k of input.hits) if (/^[1-7]$/.test(k)) chosen = Number(k) - 1;
    if (input.click && input.at) {
      let best = 0.2;
      this.stars.forEach((s, i) => {
        const d = Math.hypot(s.x - input.at!.x, s.y - input.at!.y);
        if (d < best) [best, chosen] = [d, i];
      });
    }
    if (chosen < 0) return;
    if (chosen === this.order[this.done]) {
      this.light(chosen);
      const s = this.stars[chosen];
      this.sparks.burst(s.x, s.y, this.setup.color, 9, 0.5);
      this.done++;
      if (this.done < this.order.length) return;
      this.round++;
      this.setup.cue('bien');
      for (const star of this.stars) this.sparks.burst(star.x, star.y, '#FDE68A', 7, 0.7);
      if (this.round >= this.rounds.length) this.result = { skill: this.lives === this.max ? 'gran' : 'bien', score: 1 };
      else {
        this.mode = 'pausa';
        this.clock = 0;
      }
    } else {
      this.lives--;
      this.wrong = 1;
      const s = this.stars[chosen];
      this.sparks.burst(s.x, s.y, this.setup.danger, 20, 0.8);
      this.setup.cue('mal');
      if (this.lives <= 0) this.result = { skill: 'mal', score: this.round / this.rounds.length };
      else this.replay();
    }
  }

  light(i: number): void {
    this.stars[i].lit = 1;
    this.setup.cue({ note: NOTES[i] });
  }

  status(): Status {
    return {
      left: 1 - (this.round + (this.mode === 'repetir' ? this.done / this.order.length : 0)) / this.rounds.length,
      lives: { now: this.lives, max: this.max },
      text: this.mode === 'repetir' ? 'Te toca' : 'Mira',
    };
  }
}
