import { TRAITS } from './leaders';
import type { ChronicleEntry, Civilization, CivPhase, PoliticalState } from '../types/simulation';

/*
 * Rules of the long-term story: the stages a civilization goes through and the character of whoever
 * governs it. Everything is worked out from fields that saved games already contain.
 */

export interface Stage {
  name: string;
  /** What changes when it is reached, in plain words. */
  summary: string;
  /** Technology level at which the stage starts and the one that completes it. */
  start: number;
  end: number;
  /** Rough length for an average civilization. */
  years: number;
  /** Worlds needed to enter. */
  worldsToEnter: number;
  /** Worlds it is able to govern. */
  maxWorlds: number;
}

export const STAGES: Record<CivPhase, Stage> = {
  1: {
    name: 'Mundo natal',
    summary: 'Vive en un solo planeta, repartida en países rivales.',
    start: 0.7,
    end: 0.86,
    years: 110,
    worldsToEnter: 1,
    maxWorlds: 1,
  },
  2: {
    name: 'Era espacial',
    summary: 'Construye estaciones, telescopios y minas alrededor de su planeta.',
    start: 0.86,
    end: 1.03,
    years: 220,
    worldsToEnter: 1,
    maxWorlds: 1,
  },
  3: {
    name: 'Primeras colonias',
    summary: 'Ya puede viajar a otras estrellas y fundar mundos nuevos.',
    start: 1.03,
    end: 1.4,
    years: 900,
    worldsToEnter: 1,
    maxWorlds: 12,
  },
  4: {
    name: 'Imperio estelar',
    summary: 'Sus naves son más rápidas y puede gobernar muchos más mundos.',
    start: 1.4,
    end: 1.9,
    years: 2000,
    worldsToEnter: 6,
    maxWorlds: 30,
  },
  5: {
    name: 'Ingeniería estelar',
    summary: 'Abre sus propios agujeros de gusano y aprende a parar algunos ataques.',
    start: 1.9,
    end: 2.35,
    years: 3000,
    worldsToEnter: 16,
    maxWorlds: 55,
  },
  6: {
    name: 'Civilización galáctica',
    summary: 'Recupera los mundos agotados y para la mayoría de los ataques.',
    start: 2.35,
    end: 3,
    years: 6000,
    worldsToEnter: 32,
    maxWorlds: 90,
  },
};

export const LAST_STAGE: CivPhase = 6;

/** True when a single government speaks for the whole civilization. */
export function isUnited(state: PoliticalState): boolean {
  return state === 'Unificados' || state === 'Edad de Oro';
}

/** 0..1 progress of the technology level inside the current stage. */
export function stageProgress(civ: Civilization): number {
  const { start, end } = STAGES[civ.phase];
  return Math.min(1, Math.max(0, (civ.kardashev - start) / (end - start)));
}

/** What is still missing to reach the next stage; empty when there is nothing left to do. */
export function missingForNextStage(civ: Civilization): string[] {
  if (civ.phase === LAST_STAGE || civ.defeated) return [];
  const missing: string[] = [];
  const next = STAGES[(civ.phase + 1) as CivPhase];
  if (stageProgress(civ) < 1) missing.push('avanzar en tecnología');
  if (civ.phase === 2 && civ.unity < UNITY_TO_UNITE) missing.push('ponerse de acuerdo entre sus países');
  if (civ.phase >= 3 && civ.inhabitedSystemIds.length < next.worldsToEnter) {
    missing.push(`llegar a ${next.worldsToEnter} mundos`);
  }
  if (civ.politicalState === 'Guerra Civil') missing.push('acabar su guerra civil');
  return missing;
}

export const UNITY_TO_UNITE = 0.85;

/**
 * Moves the technology level by a fraction of the current stage, so a discovery or a disaster
 * matters the same early and late. A level above the stage (older games) is never pulled down to it.
 */
export function shiftTechnology(civ: Civilization, fraction: number): void {
  const { start, end } = STAGES[civ.phase];
  const next = civ.kardashev + fraction * (end - start);
  civ.kardashev =
    fraction > 0 ? Math.max(civ.kardashev, Math.min(end, next)) : Math.max(Math.min(civ.kardashev, start), next);
}

const MINOR_TITLES =
  /^(Relevo en|Nacimiento estelar|Anomalía silenciosa|Impacto de asteroide|Asteroide desviado|Radares de emergencia|Púlsar|Tormenta estelar|Accidente de|Supernova en|Onda de supernova|Nave de|Acuerdo engañoso|Sondeo|Pique)|coloniza |reservas agotadas|silencio de radio|exhibe Enjambre|capta pulso|detecta firma|exceso infrarrojo detectado|cancela lanzamiento|recibe mensaje láser|renuevan su alianza/;

/** Everyday events that would bury the turning points of the story. */
export function isMinorEvent(ev: Pick<ChronicleEntry, 'title'>): boolean {
  return MINOR_TITLES.test(ev.title);
}

// ------------------------------------------------------------------ Character of the government

/** How aggressive the government is (0..1): each faction counts by its power, and its leader bends it. */
export function governmentAggression(civ: Civilization): number {
  let power = 0;
  let sum = 0;
  for (const n of civ.nations) {
    power += n.share;
    sum += n.share * n.aggression;
  }
  const mood = power > 0 ? sum / power : 0.35;
  return Math.min(0.95, Math.max(0.04, mood + (civ.leader ? TRAITS[civ.leader.trait].aggression : 0)));
}

/** Makes every faction more (positive) or less (negative) aggressive. */
export function stirAggression(civ: Civilization, amount: number): void {
  for (const n of civ.nations) n.aggression = Math.min(0.95, Math.max(0.05, n.aggression + amount));
}

/** Gives one faction at least the given part of the power; the rest share what is left. */
export function putInCharge(civ: Civilization, factionId: string, part = 0.6): void {
  const winner = civ.nations.find((n) => n.id === factionId);
  if (!winner) return;
  const total = civ.nations.reduce((sum, n) => sum + n.share, 0) || 1;
  const winnerShare = Math.max(part, winner.share / total);
  const others = civ.nations.filter((n) => n !== winner);
  // Nobody disappears: even a beaten faction keeps a small part and can come back
  const foothold = Math.min(0.05, (1 - winnerShare) / Math.max(1, others.length));
  const toShare = 1 - winnerShare - foothold * others.length;
  const othersTotal = others.reduce((sum, n) => sum + n.share, 0) || 1;
  for (const n of others) n.share = foothold + (n.share / othersTotal) * toShare;
  winner.share = winnerShare;
}

export function mostAggressiveFaction(civ: Civilization) {
  return civ.nations.reduce((a, b) => (b.aggression > a.aggression ? b : a), civ.nations[0]);
}

export function mostPeacefulFaction(civ: Civilization) {
  return civ.nations.reduce((a, b) => (b.aggression < a.aggression ? b : a), civ.nations[0]);
}

export type Mood = 'pacífico' | 'prudente' | 'duro' | 'belicoso';

export function moodFor(aggression: number): Mood {
  if (aggression < 0.28) return 'pacífico';
  if (aggression < 0.42) return 'prudente';
  if (aggression < 0.56) return 'duro';
  return 'belicoso';
}
