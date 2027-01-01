import { FEATS, type FeatDef } from '../sim/feats';
import { civLook } from '../sim/identity';
import type { Difficulty, SimulationSnapshot, ThreatId } from '../types/simulation';

/* Achievements and records of every universe together. They outlive the games they came from. */

const KEY = 'observatorio_galactico_logros_v1';

interface Mark {
  n: number;
  /** Who, with the name it has in its universe. */
  who?: string;
  seed?: number;
}

export interface GuardianBest {
  score: number;
  rank: string;
  difficulty: Difficulty;
}

export interface Collection {
  guardian?: { best: GuardianBest; beaten: ThreatId[]; games: number };
  got: Record<string, { year: number; who?: string; when: number; seed?: number }>;
  records: { age?: Mark; worlds?: Mark; peace?: Mark; leader?: Mark };
}

let memory: Collection | null = null;

export function readCollection(): Collection {
  if (memory) return memory;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Collection> | null;
    memory = { got: saved?.got ?? {}, records: saved?.records ?? {}, guardian: saved?.guardian };
  } catch {
    memory = { got: {}, records: {} };
  }
  return memory;
}

/** Notes down a finished game. Says whether it is the best so far and how many threats are left. */
export function keepGuardianGame(state: SimulationSnapshot): { record: boolean; allBeaten: boolean } {
  const g = state.guardian;
  if (!g?.result) return { record: false, allBeaten: false };
  const all = readCollection();
  const before = all.guardian;
  const { score, rank, won } = g.result;
  const record = !before || score > before.best.score;
  const beaten = new Set(before?.beaten ?? []);
  if (won) beaten.add(g.threat);
  all.guardian = {
    best: record ? { score, rank, difficulty: g.difficulty } : before.best,
    beaten: [...beaten],
    games: (before?.games ?? 0) + 1,
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Without space it lasts until the page is closed
  }
  return { record, allBeaten: beaten.size === 3 };
}

/** Adds what this universe has achieved and returns what was not there before. */
export function collect(state: SimulationSnapshot): FeatDef[] {
  const { feats } = state;
  if (!feats) return [];
  const all = readCollection();
  let changed = false;
  const fresh: FeatDef[] = [];
  for (const feat of FEATS) {
    const mine = feats.got[feat.id];
    if (!mine) continue;
    const who = mine.civId && civLook(mine.civId).name;
    const before = all.got[feat.id];
    if (before) {
      // Won in this same universe, where the civilization may have another name by now
      if ((before.seed ?? state.seed) === state.seed && before.year === mine.year && before.who !== who) {
        before.who = who;
        changed = true;
      }
      continue;
    }
    all.got[feat.id] = { year: mine.year, who, when: Date.now(), seed: state.seed };
    fresh.push(feat);
  }
  const beat = (key: keyof Collection['records'], n: number | undefined, who?: string) => {
    const best = all.records[key];
    const renamed = best !== undefined && best.n === n && (best.seed ?? state.seed) === state.seed && best.who !== who;
    if (n === undefined || (n <= (best?.n ?? 0) && !renamed)) return;
    all.records[key] = { n, who, seed: state.seed };
    changed = true;
  };
  const { worlds, peace, leader } = feats.best;
  beat('age', Math.floor(state.year));
  beat('worlds', worlds?.n, worlds && civLook(worlds.civId).name);
  beat('peace', peace?.n);
  beat('leader', leader?.n, leader && `${leader.name}, de ${civLook(leader.civId).name}`);
  if (changed || fresh.length > 0) {
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      // Without space they last until the page is closed
    }
  }
  return fresh;
}
