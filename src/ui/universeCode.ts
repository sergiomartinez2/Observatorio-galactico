import { CIV_IDS } from '../sim/constants';
import type { CivId, SimulationSnapshot, Temper } from '../types/simulation';

export type Tempers = Partial<Record<CivId, Temper>>;

export interface UniverseRecipe {
  seed: number;
  tempers: Tempers;
}

const LETTER: Record<Temper | 'normal', string> = { pacifica: 'P', normal: 'N', guerrera: 'G' };

/** A short text such as 482913-PNG: the map, and the character of each civilization. */
export function writeCode({ seed, tempers }: UniverseRecipe): string {
  return `${seed}-${CIV_IDS.map((id) => LETTER[tempers[id] ?? 'normal']).join('')}`;
}

export function codeOf(state: SimulationSnapshot): string {
  return writeCode({
    seed: state.seed,
    tempers: Object.fromEntries(CIV_IDS.map((id) => [id, state.civilizations[id].temper])),
  });
}

/** Understands the whole code, or the number alone. Null when it is neither. */
export function readCode(text: string): UniverseRecipe | null {
  const match = text.trim().match(/^(\d{1,9})(?:\s*-\s*([PNG]{3}))?$/i);
  if (!match) return null;
  const tempers: Tempers = {};
  CIV_IDS.forEach((id, i) => {
    const letter = match[2]?.[i].toUpperCase();
    if (letter === 'P') tempers[id] = 'pacifica';
    if (letter === 'G') tempers[id] = 'guerrera';
  });
  return { seed: Number(match[1]), tempers };
}
