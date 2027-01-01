import { GAMES } from '../games/kit';
import type { GameKind, GameResult } from '../types/simulation';

/*
 * The games room: any minigame, whenever one wants, and how well each one has gone. It belongs to
 * the person and not to a universe, so it is kept apart from the saved games.
 */

const KEY = 'observatorio_galactico_sala_v1';

export const ARCADE_KINDS = Object.keys(GAMES) as GameKind[];

export const ARCADE_LEVELS = [
  { id: 'facil', name: 'Fácil', level: 0.2 },
  { id: 'normal', name: 'Normal', level: 0.5 },
  { id: 'dificil', name: 'Difícil', level: 0.8 },
  { id: 'pesadilla', name: 'Pesadilla', level: 1.05 },
] as const;
export type ArcadeLevel = (typeof ARCADE_LEVELS)[number]['id'];

export interface ArcadeRecord {
  /** The best of each game at each level. */
  marks: Partial<Record<GameKind, Partial<Record<ArcadeLevel, 'bien' | 'gran'>>>>;
  /** Games in a row in the endless run. */
  run: number;
}

export function readArcade(): ArcadeRecord {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ArcadeRecord | null;
    if (saved && typeof saved === 'object') return { marks: saved.marks ?? {}, run: Number(saved.run) || 0 };
  } catch {
    // Starting again is better than not starting
  }
  return { marks: {}, run: 0 };
}

function write(record: ArcadeRecord): ArcadeRecord {
  try {
    localStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    // Without room for it, only the record is lost
  }
  return record;
}

export function keepMark(kind: GameKind, level: ArcadeLevel, result: GameResult): ArcadeRecord {
  const record = readArcade();
  if (result.skill === 'mal' || record.marks[kind]?.[level] === 'gran') return record;
  return write({ ...record, marks: { ...record.marks, [kind]: { ...record.marks[kind], [level]: result.skill } } });
}

export function keepRun(n: number): ArcadeRecord {
  const record = readArcade();
  return n > record.run ? write({ ...record, run: n }) : record;
}

/** In the endless run each game is a little harder than the one before. */
export const runLevel = (n: number): number => Math.min(1.25, 0.15 + n * 0.075);

/** Any game but the last ones, so they do not come back too soon. */
export function nextInRun(last: GameKind[]): GameKind {
  const rest = ARCADE_KINDS.filter((k) => !last.slice(-4).includes(k));
  return rest[Math.floor(Math.random() * rest.length)];
}
