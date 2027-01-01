/*
 * The last battle: only its rules, without any drawing, so it can also be played by a machine to
 * find out how hard it is. The person is a light that stops with its body whatever is thrown at the
 * fleets, and that hurts the enemy when it touches the places where it opens up.
 */

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** The board goes from -WIDE to WIDE and from -1 (bottom) to 1. */
export const WIDE = 1.5;

export interface Shot {
  id: number;
  x: number;
  y: number;
  /** Where it was thrown from. */
  fx: number;
  age: number;
  /** Seconds it takes to arrive. */
  life: number;
  heavy: boolean;
}

export interface Opening {
  x: number;
  y: number;
  age: number;
  life: number;
}

export type BattleEvent =
  | { kind: 'parado' | 'golpe' | 'herida' | 'pulso' | 'abre'; x: number; y: number; heavy?: boolean }
  | { kind: 'furia' | 'ultimo' | 'sacrificio' | 'gana' | 'pierde'; x: number; y: number };

export interface BattleInput {
  /** Where the person wants the light to be. */
  at: { x: number; y: number } | null;
  /** From the keyboard, -1 to 1 each way. */
  dx: number;
  dy: number;
  pulse: boolean;
}

/** How hard it will be, for the person to read before it starts. */
export function battleOutlook(ratio: number): string {
  if (ratio >= 1.2) return 'Tienen de sobra: será una batalla corta.';
  if (ratio >= 1) return 'Están preparadas: será una batalla justa, a vuestro favor.';
  if (ratio >= 0.82) return 'Va a estar muy igualada. Dependerá de ti.';
  if (ratio >= 0.62) return 'No están preparadas. Tendrás que hacerlo casi todo.';
  return 'Casi nadie puede ayudarte. Haría falta un milagro.';
}

export class Battle {
  time = 0;
  enemy = 1;
  fleet = 1;
  orb = { x: 0, y: -0.25 };
  reach = 0.235;
  /** Seconds until another pulse can be sent: clicking in a hurry does not waste them all. */
  rest = 0;
  shots: Shot[] = [];
  opening: Opening | null = null;
  pulses: number;
  usedPulses = 0;
  sacrificed = false;
  /** The fleets have fallen, and there is one thing left that could be done. */
  lastChance = false;
  over: 'gana' | 'pierde' | null = null;
  stopped = 0;
  thrown = 0;
  events: BattleEvent[] = [];
  private nextShot = 1.4;
  private nextOpening = 5;
  private ids = 0;
  private rages = 0;
  private burst = 0;
  private readonly r: number;

  /** `edge` comes from the difficulty: below zero it holds back, above it has no mercy. */
  constructor(ratio: number, pulses: number, private readonly edge = 0) {
    this.r = clamp(ratio, 0.35, 1.5);
    this.pulses = pulses;
  }

  /** Seconds the fleets would need on their own. */
  get length(): number {
    return 76 / this.r ** 0.9;
  }

  step(dt: number, input: BattleInput): void {
    this.events = [];
    if (this.over || this.lastChance) return;
    this.time += dt;
    const { r } = this;

    // The light is quick, but it cannot be everywhere
    this.rest = Math.max(0, this.rest - dt);
    const pace = 3.6;
    if (input.dx || input.dy) {
      const n = Math.hypot(input.dx, input.dy);
      this.orb.x += (input.dx / n) * pace * 0.72 * dt;
      this.orb.y += (input.dy / n) * pace * 0.72 * dt;
    } else if (input.at) {
      const dx = input.at.x - this.orb.x;
      const dy = input.at.y - this.orb.y;
      const d = Math.hypot(dx, dy);
      const go = Math.min(d, pace * dt);
      if (d > 0.001) {
        this.orb.x += (dx / d) * go;
        this.orb.y += (dy / d) * go;
      }
    }
    this.orb.x = clamp(this.orb.x, -WIDE, WIDE);
    this.orb.y = clamp(this.orb.y, -1, 1);

    this.enemy -= dt / this.length;

    // It gets angrier when it is losing
    const anger = this.enemy < 0.34 ? 2 : this.enemy < 0.67 ? 1 : 0;
    if (anger > this.rages) {
      this.rages = anger;
      this.burst = 4 + anger * 2;
      this.nextShot = 0.5;
      this.events.push({ kind: 'furia', x: 0, y: 0.7 });
    }
    this.nextShot -= dt;
    if (this.nextShot <= 0) {
      const every = (0.5 * r ** 1.15 + 0.1) * (1 - anger * 0.1) * (1 - this.edge * 0.13) * (1 + Math.max(0, 1 - this.time / 16) * 0.8);
      if (this.burst > 0) {
        this.burst--;
        this.nextShot = 0.3;
      } else this.nextShot = every * rand(0.75, 1.25);
      this.thrown++;
      // Near the last one: a run of shots draws a path, not a scattering
      const last = this.shots[this.shots.length - 1];
      const near = last && Math.random() < 0.6;
      const heavy = this.burst === 0 && this.thrown % 8 === 0;
      this.shots.push({
        id: ++this.ids,
        x: clamp(near ? last.x + rand(-0.75, 0.75) : rand(-WIDE, WIDE), -WIDE + 0.08, WIDE - 0.08),
        y: clamp(near ? last.y + rand(-0.4, 0.4) : rand(-0.85, 0.15), -0.85, 0.15),
        fx: rand(-0.5, 0.5),
        age: 0,
        life: (1.5 + r * 0.75) * (heavy ? 1.25 : 1) * rand(0.95, 1.1),
        heavy,
      });
    }

    for (const s of this.shots) {
      s.age += dt;
      if (s.age < s.life) continue;
      const caught = Math.hypot(s.x - this.orb.x, s.y - this.orb.y) < this.reach + (s.heavy ? 0.03 : 0.055);
      if (caught) {
        this.stopped++;
        this.enemy -= s.heavy ? 0.006 : 0.002;
      } else this.fleet -= (s.heavy ? 0.1 : 0.06) * (1 + this.edge * 0.2) * (1.3 - r * 0.3);
      this.events.push({ kind: caught ? 'parado' : 'herida', x: s.x, y: s.y, heavy: s.heavy });
    }
    this.shots = this.shots.filter((s) => s.age < s.life);

    if (this.opening) {
      const o = this.opening;
      o.age += dt;
      if (Math.hypot(o.x - this.orb.x, o.y - this.orb.y) < this.reach + 0.07) {
        this.enemy -= 0.05;
        this.events.push({ kind: 'golpe', x: o.x, y: o.y });
        this.opening = null;
        this.nextOpening = rand(5.5, 8);
      } else if (o.age > o.life) {
        this.opening = null;
        this.nextOpening = rand(4, 6.5);
      }
    } else {
      this.nextOpening -= dt;
      if (this.nextOpening <= 0) {
        this.opening = { x: rand(-0.85, 0.85), y: rand(0.5, 0.85), age: 0, life: 3 - this.edge * 0.7 };
        this.events.push({ kind: 'abre', x: this.opening.x, y: this.opening.y });
      }
    }

    if (input.pulse && this.pulses > 0 && this.rest === 0) {
      this.pulses--;
      this.rest = 3;
      this.usedPulses++;
      this.blast(0.045);
      this.events.push({ kind: 'pulso', x: this.orb.x, y: this.orb.y });
    }

    if (this.enemy <= 0) {
      this.enemy = 0;
      this.over = 'gana';
      this.events.push({ kind: 'gana', x: 0, y: 0.6 });
    } else if (this.fleet <= 0) {
      this.fleet = 0;
      if (this.sacrificed) {
        this.over = 'pierde';
        this.events.push({ kind: 'pierde', x: 0, y: -0.4 });
      } else {
        this.lastChance = true;
        this.events.push({ kind: 'ultimo', x: this.orb.x, y: this.orb.y });
      }
    }
  }

  private blast(damage: number): void {
    this.enemy -= damage;
    this.stopped += this.shots.length;
    this.shots = [];
    this.nextShot = Math.max(this.nextShot, 0.9);
  }

  /** The answer to the last chance. */
  decide(stand: boolean): void {
    this.events = [];
    if (!this.lastChance) return;
    this.lastChance = false;
    if (!stand) {
      this.over = 'pierde';
      return;
    }
    this.sacrificed = true;
    this.fleet = 0.4;
    this.reach = 0.34;
    this.blast(0.13);
    this.events.push({ kind: 'sacrificio', x: this.orb.x, y: this.orb.y });
  }
}
