import type { GameResult } from '../types/simulation';
import { clamp, extra, livesFor, Sparks, type Input, type Minigame, type Setup, type Status } from './kit';

/** A star about to burst, kept together by pressing at the right moment. */

/** Where the surface of the star is. */
export const RIM = 0.36;
const FAR = 1.25;

export interface Wave {
  id: number;
  /** When it touches the star. */
  at: number;
  /** These must be let through. */
  trap: boolean;
  done: 'bien' | 'justo' | 'mal' | null;
}

export class PulseGame implements Minigame {
  result: GameResult | null = null;
  sparks = new Sparks();
  time = 0;
  waves: Wave[] = [];
  /** Seconds it takes each one to arrive. */
  travel: number;
  window: number;
  beat = 0;
  flare = 0;
  says = '';
  readonly max: number;
  lives: number;
  private exact = 0;
  private real = 0;
  private stop = 0;

  constructor(private setup: Setup) {
    const { level } = setup;
    this.max = this.lives = livesFor(level, 5);
    this.travel = 1.9 - level * 0.62;
    this.window = 0.19 - level * 0.085 - extra(level) * 0.012;
    const beat = 0.92 - level * 0.3;
    const n = Math.round(14 + level * 14);
    let t = 2.1;
    for (let i = 0; i < n; i++) {
      const trap = level > 0.36 && i > 3 && Math.random() < 0.12 + level * 0.08;
      this.waves.push({ id: i, at: t, trap, done: null });
      if (!trap) this.real++;
      // Mostly even, with some double beats and some rests
      const roll = Math.random();
      t += roll < 0.16 + level * 0.14 && i > 2 ? beat * 0.56 : roll > 0.9 ? beat * 1.6 : beat;
    }
  }

  /** How far from the centre a wave is now. */
  radius(w: Wave): number {
    return RIM + ((w.at - this.time) / this.travel) * (FAR - RIM);
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    this.beat = Math.max(0, this.beat - dt * 3.2);
    this.flare = Math.max(0, this.flare - dt * 1.3);
    if (this.result) return;
    if (input.click || input.hits.includes(' ') || input.hits.includes('Enter')) {
      const next = this.waves.find((w) => !w.done && w.at > this.time - this.window);
      const off = next ? Math.abs(next.at - this.time) : 9;
      if (next && off < this.window * 1.9) {
        if (next.trap) this.miss(next, 'Esa no');
        else if (off < this.window) {
          const sharp = off < this.window * 0.48;
          next.done = sharp ? 'bien' : 'justo';
          if (sharp) this.exact++;
          this.beat = 1;
          this.says = sharp ? '¡Justo!' : 'Bien';
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + this.time;
            this.sparks.burst(Math.cos(a) * RIM, Math.sin(a) * RIM, this.setup.color, sharp ? 6 : 3, 0.7);
          }
          this.setup.cue({ note: sharp ? 72 : 67 });
        } else this.miss(next, next.at > this.time ? 'Demasiado pronto' : 'Demasiado tarde');
      }
    }
    for (const w of this.waves) {
      if (w.done || w.at > this.time - this.window) continue;
      if (w.trap) w.done = 'bien';
      else this.miss(w, 'Se ha escapado');
    }
    if (this.lives <= 0) this.result = { skill: 'mal', score: 0 };
    else if (this.waves.every((w) => w.done)) {
      this.stop += dt;
      if (this.stop > 0.5) {
        const sharp = this.exact / this.real;
        this.result = { skill: this.lives === this.max && sharp >= 0.45 ? 'gran' : 'bien', score: clamp(sharp + 0.3) };
      }
    }
  }

  private miss(w: Wave, why: string): void {
    w.done = 'mal';
    this.lives--;
    this.flare = 1;
    this.says = why;
    const a = Math.random() * Math.PI * 2;
    this.sparks.burst(Math.cos(a) * RIM, Math.sin(a) * RIM, this.setup.danger, 40, 1.3);
    this.setup.cue('mal');
  }

  status(): Status {
    return { left: this.waves.filter((w) => !w.done).length / this.waves.length, lives: { now: Math.max(0, this.lives), max: this.max }, text: this.says };
  }
}
