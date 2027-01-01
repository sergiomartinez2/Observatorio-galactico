import type { GameKind, GameResult } from '../types/simulation';

/*
 * What every minigame shares. Here are only the rules: how each one looks is in render/games. They
 * are played around the centre of the screen, where 1 is half of the shorter side and y grows
 * downwards, so the same rules hold on a phone and on a big monitor.
 */

export interface View {
  /** Size in pixels. */
  w: number;
  h: number;
  /** Pixels of one unit. */
  s: number;
  /** Units from the centre to each edge. */
  bx: number;
  by: number;
}

export function makeView(w: number, h: number): View {
  // Room for the texts above and below
  const s = Math.max(60, Math.min(w, h - 150) / 2);
  return { w, h, s, bx: w / 2 / s, by: h / 2 / s };
}

export interface Input {
  /** Where the pointer is, in units; null while only the keyboard is used. */
  at: { x: number; y: number } | null;
  /** Clicked or touched since the last step. */
  click: boolean;
  /** Held down. */
  down: boolean;
  keys: Set<string>;
  /** Keys pressed since the last step. */
  hits: string[];
}

export type Cue = 'bien' | 'mal' | 'fin' | 'lanzar' | { note: number };

export interface Setup {
  /** From 0, easy, to 1, hard, and a little beyond. */
  level: number;
  color: string;
  other: string;
  danger: string;
  view: () => View;
  cue: (cue: Cue) => void;
}

export interface Status {
  /** Time left, or what is left to do, from 1 to 0. */
  left: number;
  lives?: { now: number; max: number };
  text?: string;
  /** The text is bad news. */
  warn?: boolean;
  /** Something to keep an eye on, from 0 to 1. */
  meter?: { value: number; label: string; good: boolean };
}

export interface Minigame {
  step(dt: number, input: Input): void;
  sparks: Sparks;
  status(): Status;
  result: GameResult | null;
}

export const GAMES: Record<GameKind, { name: string; how: string; keys: string }> = {
  escudo: {
    name: 'El escudo',
    how: 'Mueve el escudo alrededor del planeta y para todo lo que caiga. Deja pasar las naves de color: son de casa.',
    keys: 'Ratón o dedo, o flechas izquierda y derecha',
  },
  sintonia: {
    name: 'La sintonía',
    how: 'Haz que tu onda coincida con la otra y aguanta. De lado a lado cambias la rapidez; de arriba abajo, la altura.',
    keys: 'Ratón o dedo, o las cuatro flechas',
  },
  vuelo: {
    name: 'El vuelo',
    how: 'Esquiva los restos y recoge las luces. El camino de luces siempre es seguro.',
    keys: 'Ratón o dedo, o flechas izquierda y derecha',
  },
  constelacion: {
    name: 'La constelación',
    how: 'Mira en qué orden se encienden las estrellas y repítelo.',
    keys: 'Pulsa las estrellas, o usa los números del 1 al 7',
  },
  honda: {
    name: 'La honda',
    how: 'Lanza la roca para que llegue al anillo. Los agujeros negros tuercen su camino: aprovéchalos.',
    keys: 'Apunta y pulsa, o flechas para apuntar y espacio para lanzar',
  },
  aterrizaje: {
    name: 'El aterrizaje',
    how: 'Posa la nave en la plataforma, despacio. A veces se mueve: síguela. Mantén pulsado para frenar la caída; el combustible no dura siempre.',
    keys: 'Mueve el ratón o el dedo a los lados y mantén pulsado, o usa las flechas',
  },
  cupula: {
    name: 'La cúpula',
    how: 'Dispara donde van a estar, no donde están. Cada explosión alcanza a todo lo que pase cerca. Algunas cabezas serpentean o se abren en tres.',
    keys: 'Pulsa donde quieras que estalle, o flechas y espacio',
  },
  caza: {
    name: 'La caza',
    how: 'Derriba las sondas antes de que te pasen por encima. Cuanto más cerca, más se mueven, y si las apuntas mucho rato se apartan. Si disparas sin apuntar, los cañones se calientan y se paran.',
    keys: 'Apunta y mantén pulsado para disparar, o flechas y espacio',
  },
  espejos: {
    name: 'Los espejos',
    how: 'Gira los espejos para llevar la luz de la estrella hasta el mundo helado.',
    keys: 'Pulsa un espejo para girarlo, o flechas para elegir y espacio para girar',
  },
  latido: {
    name: 'El latido',
    how: 'Pulsa justo cuando cada onda toque la estrella. Las rojas, déjalas pasar.',
    keys: 'Pulsa en cualquier sitio, o espacio',
  },
};

/** Fewer lives the harder it is. */
/** From 0 to 1 along the hard games only, for what is added on top there. */
export const extra = (level: number): number => Math.min(1, Math.max(0, (level - 0.72) / 0.3));

/**
 * For the games that a steady hand finds easy: they press from the very beginning of the hard ones,
 * and from there they climb slowly.
 */
export const press = (level: number): number => (level < 0.36 ? level : level < 0.78 ? 0.42 + (level - 0.36) * 0.95 : 0.93 + (level - 0.8) * 0.4);

export const livesFor = (level: number, easy: number): number => (level < 0.36 ? easy : level < 0.78 ? easy - 1 : easy - 2);

export const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
export const rand = (min: number, max: number) => min + Math.random() * (max - min);
export const TAU = Math.PI * 2;
/** Shortest turn from one angle to another. */
export const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Something that bursts. The rules only say where; the scene decides how it looks. */
export interface Burst {
  x: number;
  y: number;
  color: string;
  count: number;
  force: number;
}

export class Sparks {
  queue: Burst[] = [];

  burst(x: number, y: number, color: string, count = 18, force = 0.9): void {
    if (this.queue.length < 60) this.queue.push({ x, y, color, count, force });
  }
}
