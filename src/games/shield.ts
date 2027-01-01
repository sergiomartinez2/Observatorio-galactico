import type { GameResult } from '../types/simulation';
import { clamp, livesFor, rand, Sparks, TAU, turn, type Input, type Minigame, type Setup, type Status } from './kit';

/** Things fall on a planet from everywhere, and there is a single shield to go round. */

const LENGTH = 21;
export const PLANET = 0.25;
export const RADIUS = 0.5;

export interface Falling {
  at: number;
  angle: number;
  d: number;
  speed: number;
  size: number;
  friend: boolean;
  seed: number;
  done: boolean;
}

/** It gets hard quickly, and from a point on only a little more: nobody has two shields. */
const gentle = (level: number): number => (level < 0.7 ? level : 0.7 + (level - 0.7) * 0.32);

export class ShieldGame implements Minigame {
  result: GameResult | null = null;
  time = 0;
  angle = -Math.PI / 2;
  half: number;
  readonly max: number;
  lives: number;
  things: Falling[] = [];
  stopped = 0;
  rocks = 0;
  flash = 0;
  hurt = 0;
  sparks = new Sparks();

  constructor(private setup: Setup) {
    const level = gentle(setup.level);
    this.max = this.lives = livesFor(level, 5);
    this.half = 0.78 - level * 0.3;
    const count = Math.round(13 + level * 17);
    const speed = 0.46 + level * 0.36;
    let angle = rand(0, TAU);
    for (let i = 0; i < count; i++) {
      const friend = level > 0.2 && i > 3 && Math.random() < 0.17;
      // Far enough to have to move, near enough to get there
      angle += rand(0.5, 1.5 + level * 1.1) * (Math.random() < 0.5 ? -1 : 1);
      const big = !friend && i > count * 0.5 && Math.random() < 0.2;
      this.things.push({
        at: 0.3 + (i / count) * (LENGTH - 4.6) + rand(-0.2, 0.2),
        angle,
        d: 2.1,
        speed: speed * (big ? 0.78 : rand(0.92, 1.12)) * (1 + (i / count) * 0.25),
        size: big ? 0.1 : friend ? 0.05 : rand(0.045, 0.065),
        friend,
        seed: Math.random() * 99,
        done: false,
      });
      if (!friend) this.rocks++;
    }
    this.beFair();
  }

  /** Two rocks on opposite sides never arrive so close together that nobody could stop both. */
  private beFair(): void {
    const lands = (t: Falling) => t.at + (2.1 - RADIUS) / t.speed;
    const rocks = this.things.filter((t) => !t.friend).sort((a, b) => lands(a) - lands(b));
    for (let i = 1; i < rocks.length; i++) {
      const way = Math.max(0, Math.abs(turn(rocks[i - 1].angle, rocks[i].angle)) - this.half);
      const late = lands(rocks[i - 1]) + 0.1 + way * 0.13 - lands(rocks[i]);
      if (late > 0) rocks[i].at += late;
    }
  }

  step(dt: number, input: Input): void {
    this.flash = Math.max(0, this.flash - dt * 3);
    this.hurt = Math.max(0, this.hurt - dt * 1.6);
    if (this.result) return;
    this.time += dt;
    const keys = (input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('ArrowLeft') ? 1 : 0);
    if (keys) this.angle += keys * dt * 4.6;
    else if (input.at && Math.hypot(input.at.x, input.at.y) > 0.05) {
      const wanted = turn(this.angle, Math.atan2(input.at.y, input.at.x));
      this.angle += clamp(wanted, -dt * 11, dt * 11);
    }

    for (const t of this.things) {
      if (t.done || this.time < t.at) continue;
      t.d -= t.speed * dt;
      const x = Math.cos(t.angle) * t.d;
      const y = Math.sin(t.angle) * t.d;
      const atShield = t.d <= RADIUS + t.size && t.d > RADIUS - 0.09;
      if (atShield && Math.abs(turn(this.angle, t.angle)) < this.half + t.size * 0.6) {
        t.done = true;
        this.flash = 1;
        if (t.friend) this.lose(x, y);
        else {
          this.stopped++;
          this.sparks.burst(x, y, this.setup.color, t.size > 0.08 ? 34 : 16, 1.1);
          this.setup.cue({ note: 72 + ((this.stopped * 2) % 14) });
        }
      } else if (t.d <= PLANET + t.size * 0.5) {
        t.done = true;
        if (t.friend) {
          this.sparks.burst(x, y, this.setup.other, 10, 0.4);
          this.setup.cue('bien');
        } else this.lose(x, y);
      }
    }
    if (this.lives <= 0) this.end('mal');
    else if (this.things.every((t) => t.done)) this.end(this.lives === this.max ? 'gran' : this.lives >= 2 ? 'bien' : 'mal');
  }

  lose(x: number, y: number): void {
    this.lives--;
    this.hurt = 1;
    this.sparks.burst(x, y, this.setup.danger, 30, 1.2);
    this.setup.cue('mal');
  }

  end(skill: GameResult['skill']): void {
    this.result = { skill, score: clamp(this.stopped / Math.max(1, this.rocks)) };
  }

  status(): Status {
    const left = this.things.filter((t) => !t.done).length / this.things.length;
    return { left, lives: { now: this.lives, max: this.max } };
  }
}
