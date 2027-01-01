import type { GameResult } from '../types/simulation';
import { clamp, extra, rand, Sparks, TAU, type Input, type Minigame, type Setup, type Status } from './kit';

/** Two voices that do not understand each other, until their waves are the same. */

const STAGES = 3;
const FREQ: [number, number] = [1.1, 5.2];
const AMP: [number, number] = [0.1, 0.62];

export class TuningGame implements Minigame {
  result: GameResult | null = null;
  time = 0;
  stage = 0;
  held = 0;
  need: number;
  readonly length: number;
  target = { f: 2, a: 0.4, df: 0, da: 0 };
  mine = { f: 3, a: 0.3 };
  match = 0;
  wasGood = false;
  burst = 0;
  sparks = new Sparks();

  constructor(private setup: Setup) {
    this.need = 1.3 + setup.level * 1.1 - extra(setup.level) * 0.3;
    // At the top there is hardly time for a slip
    this.length = setup.level > 0.78 ? 15.5 : 31 - setup.level * 12;
    this.pick();
  }

  pick(): void {
    const before = this.target;
    do {
      this.target = { f: rand(FREQ[0] + 0.2, FREQ[1] - 0.3), a: rand(AMP[0] + 0.06, AMP[1] - 0.04), df: rand(0, TAU), da: rand(0, TAU) };
    } while (Math.abs(this.target.f - before.f) < 0.9);
  }

  /** How alike they have to be. */
  get close(): number {
    return 0.72 + Math.min(1.1, this.setup.level) * 0.13;
  }

  goal(): { f: number; a: number } {
    // The further into the game, the less it keeps still
    const hard = extra(this.setup.level);
    const sway = this.setup.level * (0.98 - hard * 0.16);
    return {
      f: this.target.f + Math.sin(this.time * (0.8 + hard * 0.16) + this.target.df) * sway * 0.5,
      a: this.target.a + Math.sin(this.time * (0.9 + hard * 0.18) + this.target.da) * sway * 0.08,
    };
  }

  step(dt: number, input: Input): void {
    this.burst = Math.max(0, this.burst - dt * 1.4);
    if (this.result) return;
    this.time += dt;
    const view = this.setup.view();
    const kx = (input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('ArrowLeft') ? 1 : 0);
    const ky = (input.keys.has('ArrowUp') ? 1 : 0) - (input.keys.has('ArrowDown') ? 1 : 0);
    if (kx || ky) {
      this.mine.f = clamp(this.mine.f + kx * dt * 1.7, ...FREQ);
      this.mine.a = clamp(this.mine.a + ky * dt * 0.34, ...AMP);
    } else if (input.at) {
      const reach = Math.min(view.bx * 0.85, 1.5);
      const f = FREQ[0] + clamp((input.at.x / reach + 1) / 2) * (FREQ[1] - FREQ[0]);
      const a = AMP[0] + clamp((0.75 - input.at.y) / 1.5) * (AMP[1] - AMP[0]);
      this.mine.f += (f - this.mine.f) * Math.min(1, dt * 12);
      this.mine.a += (a - this.mine.a) * Math.min(1, dt * 12);
    }
    const goal = this.goal();
    this.match = clamp(1 - Math.abs(goal.f - this.mine.f) / 1.5 - Math.abs(goal.a - this.mine.a) / 0.42);
    const good = this.match > this.close;
    if (good !== this.wasGood && good) this.setup.cue({ note: 64 + this.stage * 4 });
    this.wasGood = good;
    this.held = clamp(this.held + (good ? dt : -dt * (0.55 + extra(this.setup.level) * 0.5)), 0, this.need);
    if (this.held >= this.need) {
      this.stage++;
      this.held = 0;
      this.burst = 1;
      this.setup.cue('bien');
      for (let i = -3; i <= 3; i++) this.sparks.burst(i * 0.22, rand(-0.2, 0.2), i % 2 ? this.setup.color : this.setup.other, 9, 0.9);
      if (this.stage >= STAGES) {
        this.result = { skill: this.time < this.length * 0.58 ? 'gran' : 'bien', score: 1 };
        return;
      }
      this.pick();
    }
    if (this.time >= this.length) this.result = { skill: this.stage >= STAGES - 1 ? 'bien' : 'mal', score: (this.stage + this.held / this.need) / STAGES };
  }

  status(): Status {
    return {
      left: 1 - this.time / this.length,
      text: `${Math.min(STAGES, this.stage + 1)} de ${STAGES}`,
      meter: { value: this.held / this.need, label: 'Aguanta', good: this.match > this.close },
    };
  }
}
