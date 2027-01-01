import type { GameResult } from '../types/simulation';
import { clamp, extra, livesFor, press, rand, Sparks, type Input, type Minigame, type Setup, type Status } from './kit';

/** Down to the ground, gently, before the fuel runs out. */

export const SHIP = 0.085;
const DOWN = 0.62;

export class LandingGame implements Minigame {
  result: GameResult | null = null;
  sparks = new Sparks();
  time = 0;
  /** Heights of the ground, evenly spread from -width to width. */
  ground: number[] = [];
  width: number;
  /** The platform slides along its rails, `sway` to each side of `home`. */
  pad: { x: number; half: number; y: number; home: number; sway: number; speed: number };
  ship = { x: 0, y: 0, vx: 0, vy: 0, lean: 0 };
  fuel = 1;
  burning = 0;
  side = 0;
  readonly max: number;
  tries: number;
  /** Seconds since it touched down or broke. */
  rest = 0;
  state: 'vuela' | 'posada' | 'rota' = 'vuela';
  wind = 0;
  private lull = rand(0, 6);
  private gravity: number;
  private gust: number;
  /** Fuel it spends in a second. */
  private burn: number;
  private pace: number;
  private hard: number;

  constructor(private setup: Setup) {
    const level = press(setup.level);
    this.max = this.tries = livesFor(setup.level, 4);
    this.gravity = 0.17 + level * 0.13;
    this.gust = Math.max(0, level - 0.3) * 0.34 + extra(level) * 0.02;
    this.burn = 0.1 + level * 0.032;
    this.hard = extra(level);
    this.width = Math.min(setup.view().bx, 1.7);
    const half = 0.24 - level * 0.085 - extra(level) * 0.035;
    const sway = level < 0.3 ? 0 : 0.04 + level * 0.07;
    const room = Math.max(0, this.width - half - sway - 0.12);
    const x = rand(-room, room);
    this.pad = { x, half, y: DOWN, home: x, sway, speed: 0 };
    this.pace = 0.6 + level * 0.25;
    const n = 90;
    const seed = Math.random() * 50;
    for (let i = 0; i <= n; i++) {
      const gx = -this.width + (i / n) * this.width * 2;
      const away = clamp((Math.abs(gx - x) - half - sway - 0.03) / 0.3);
      const hills = (Math.sin(gx * 5.1 + seed) * 0.5 + Math.sin(gx * 11.3 + seed * 2) * 0.28 + Math.sin(gx * 23 + seed) * 0.12 + 0.35) * (0.17 + level * 0.13);
      this.ground.push(DOWN - Math.max(-0.05, hills) * away);
    }
    this.reset();
  }

  heightAt(x: number): number {
    const k = clamp((x + this.width) / (this.width * 2)) * (this.ground.length - 1);
    const i = Math.min(this.ground.length - 2, Math.floor(k));
    return this.ground[i] + (this.ground[i + 1] - this.ground[i]) * (k - i);
  }

  private reset(): void {
    const top = -Math.min(0.72, this.setup.view().by - 0.35);
    this.ship = { x: clamp(this.pad.x + rand(0.5, 0.9) * (this.pad.x > 0 ? -1 : 1), -this.width + 0.15, this.width - 0.15), y: top, vx: rand(-0.08, 0.08), vy: 0.04, lean: 0 };
    this.fuel = 1;
    this.state = 'vuela';
    this.rest = 0;
  }

  /** Whether touching the ground now would be safe. */
  get gentle(): boolean {
    return Math.abs(this.ship.vx - this.pad.speed) < 0.15 - this.hard * 0.04 && this.ship.vy < 0.27 - press(this.setup.level) * 0.06 - this.hard * 0.025;
  }

  step(dt: number, input: Input): void {
    this.time += dt;
    if (this.state !== 'posada') {
      this.pad.x = this.pad.home + Math.sin(this.time * this.pace) * this.pad.sway;
      this.pad.speed = Math.cos(this.time * this.pace) * this.pace * this.pad.sway;
    }
    if (this.result) return;
    if (this.state !== 'vuela') {
      this.rest += dt;
      this.burning = 0;
      if (this.state === 'posada' && this.rest > 1) {
        const first = this.tries === this.max;
        this.result = { skill: first && this.fuel > 0.22 ? 'gran' : 'bien', score: 0.5 + this.fuel * 0.5 };
      } else if (this.state === 'rota' && this.rest > 1.3) {
        if (this.tries <= 0) this.result = { skill: 'mal', score: 0 };
        else this.reset();
      }
      return;
    }
    const s = this.ship;
    const keys = (input.keys.has('ArrowRight') ? 1 : 0) - (input.keys.has('ArrowLeft') ? 1 : 0);
    let up = input.keys.has('ArrowUp') || input.keys.has(' ');
    let side = keys;
    if (!keys && !up && input.at) {
      // It goes sideways towards the pointer and burns while it is held
      side = clamp((input.at.x - s.x) * 3 - s.vx * 3.2, -1, 1);
      up = input.down;
    }
    if (this.fuel <= 0) up = false;
    this.side = side;
    this.burning += ((up ? 1 : 0) - this.burning) * Math.min(1, dt * 14);
    if (up) this.fuel = Math.max(0, this.fuel - dt * this.burn);
    this.wind = Math.sin(this.time * 1.3 + this.lull) * Math.sin(this.time * 0.47 + 2) * this.gust;
    s.vx += (side * 0.42 + this.wind) * dt;
    s.vx *= 1 - dt * 0.25;
    s.vy += (this.gravity - (up ? 0.52 : 0)) * dt;
    s.x = clamp(s.x + s.vx * dt, -this.width + 0.05, this.width - 0.05);
    s.y = Math.max(-this.setup.view().by + 0.1, s.y + s.vy * dt);
    s.lean += (clamp(side * 0.35, -0.35, 0.35) - s.lean) * Math.min(1, dt * 6);

    const foot = s.y + SHIP;
    const onPad = Math.abs(s.x - this.pad.x) < this.pad.half - 0.02;
    const floor = Math.min(this.heightAt(s.x - 0.04), this.heightAt(s.x + 0.04), this.heightAt(s.x));
    if (foot < floor) return;
    s.y = floor - SHIP;
    if (onPad && this.gentle) {
      this.state = 'posada';
      s.lean = 0;
      this.sparks.burst(s.x, foot, '#C9D3E0', 26, 0.5);
      this.setup.cue('bien');
    } else {
      this.state = 'rota';
      this.tries--;
      this.sparks.burst(s.x, s.y, this.setup.danger, 60, 1.3);
      this.setup.cue('mal');
    }
    s.vx = s.vy = 0;
  }

  status(): Status {
    return {
      left: this.fuel,
      lives: { now: Math.max(0, this.tries), max: this.max },
      text: this.state === 'vuela' ? `${this.gentle ? 'Velocidad buena' : 'Demasiado deprisa'}` : '',
      warn: this.state === 'vuela' && !this.gentle,
      meter: { value: this.fuel, label: 'Combustible', good: this.fuel > 0.25 },
    };
  }
}
