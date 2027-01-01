import type { Civilization, CivId, Leader, LeaderTrait, Memory, MemoryKind } from '../types/simulation';

/*
 * Who speaks for each civilization and what they do not forget. A leader bends the character of the
 * government while it lasts, and memories weigh on how a civilization feels about another one long
 * after everybody who lived through them is gone.
 */

export const TRAITS: Record<LeaderTrait, { label: string; about: string; aggression: number }> = {
  guerrero: { label: 'Belicoso', about: 'Cree que la fuerza lo arregla todo.', aggression: 0.1 },
  paranoico: { label: 'Desconfiado', about: 'Ve enemigos en todas partes.', aggression: 0.05 },
  populista: { label: 'Populista', about: 'Dice lo que su gente quiere oír.', aggression: 0.02 },
  visionario: { label: 'Visionario', about: 'Sueña con llegar más lejos que nadie.', aggression: 0 },
  comerciante: { label: 'Negociador', about: 'Piensa que todo tiene un precio.', aggression: -0.03 },
  sabio: { label: 'Sabio', about: 'Vive para la ciencia.', aggression: -0.05 },
  diplomatico: { label: 'Conciliador', about: 'Prefiere convencer a vencer.', aggression: -0.1 },
};

export const LEADER_TITLE: Record<CivId, string> = {
  aethel: 'Voz de la Unión',
  kryll: 'Primer Martillo',
  vesper: 'Vigía Mayor',
};

const NAMES: Record<CivId, { first: string[]; last: string[] }> = {
  aethel: {
    first: ['Ilia', 'Seren', 'Auria', 'Thalen', 'Neris', 'Cael', 'Olwen', 'Lyssar', 'Iveth', 'Aurel', 'Miral', 'Eion', 'Talis', 'Venna', 'Orin', 'Zephra'],
    last: ['Vaelin', 'Oriel', 'Thess', 'Marevanto', 'Alcíone', 'Sólveig', 'Lirae', 'Celeno', 'Ondara', 'Vireo', 'Altamar', 'Nimbra'],
  },
  kryll: {
    first: ['Vrok', 'Karga', 'Drunn', 'Skarn', 'Brakka', 'Torv', 'Grenna', 'Urzok', 'Hakkar', 'Rugga', 'Dorgal', 'Krenn', 'Magda', 'Zurk', 'Ferrok', 'Olga'],
    last: ['Dur', 'Khar', 'Puño-de-Hierro', 'Rompeminas', 'Vulk', 'Tres-Yunques', 'Escoria', 'Forjanegra', 'Gorn', 'Brasas', 'Mazacota', 'Tuerca-Vieja'],
  },
  vesper: {
    first: ['Nyx', 'Ombra', 'Silas', 'Vesna', 'Ilk', 'Moro', 'Yune', 'Kaelis', 'Noctis', 'Sable', 'Edrin', 'Mirth', 'Ashen', 'Lune', 'Corvo', 'Thren'],
    last: ['de la Niebla', 'del Umbral', 'del Silencio', 'de Nadir', 'sin Rostro', 'del Velo', 'de las Nueve Sombras', 'del Último Eco', 'de la Escarcha', 'del Espejo'],
  },
};

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** Warlike factions tend to choose warriors, and peaceful ones diplomats, but there are surprises. */
function chooseTrait(aggression: number): LeaderTrait {
  const weights: Record<LeaderTrait, number> = {
    guerrero: aggression * aggression * 5,
    paranoico: 0.25 + aggression * 0.8,
    populista: 0.5,
    visionario: 0.6,
    comerciante: 0.55,
    sabio: 0.9 - aggression * 0.7,
    diplomatico: (1 - aggression) ** 2 * 1.7,
  };
  const entries = Object.entries(weights) as Array<[LeaderTrait, number]>;
  let roll = Math.random() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [trait, w] of entries) {
    roll -= w;
    if (roll <= 0) return trait;
  }
  return 'visionario';
}

export function rulingFaction(civ: Civilization) {
  return civ.nations.reduce((a, b) => (b.share > a.share ? b : a), civ.nations[0]);
}

/** Puts a new leader in charge and keeps the previous one in the history books. */
export function appointLeader(civ: Civilization, year: number, how: string): Leader {
  const faction = rulingFaction(civ);
  const { first, last } = NAMES[civ.id];
  const used = new Set([civ.leader?.name, ...(civ.pastLeaders ?? []).map((l) => l.name)]);
  let name = '';
  for (let i = 0; i < 12; i++) {
    name = `${pick(first)} ${pick(last)}`;
    if (!used.has(name)) break;
  }
  if (civ.leader) {
    civ.pastLeaders = [
      { name: civ.leader.name, trait: civ.leader.trait, from: civ.leader.since, to: year, ending: how },
      ...(civ.pastLeaders ?? []),
    ].slice(0, 6);
  }
  civ.leader = {
    name,
    trait: chooseTrait(faction?.aggression ?? 0.35),
    factionId: faction?.id,
    since: year,
    until: year + 60 + Math.random() * 130,
  };
  return civ.leader;
}

// ------------------------------------------------------------------ Memory

/** Years for a memory to lose half of its weight. */
const HALF_LIFE = 450;
const MAX_MEMORIES = 14;

export function remember(
  civ: Civilization,
  about: CivId,
  kind: MemoryKind,
  weight: number,
  text: string,
  said: string,
  year: number,
  hiddenUntil?: number
): void {
  const list = (civ.memories ??= []);
  // The same thing done again is not a new memory: it is an older one that hurts more
  const same = list.find((m) => m.about === about && m.text === text && m.hiddenUntil === undefined);
  if (same && hiddenUntil === undefined) {
    same.year = year;
    same.weight = Math.max(-1, Math.min(1, same.weight * 1.25));
    return;
  }
  list.unshift({ year, about, kind, weight, text, said, hiddenUntil });
  if (list.length > MAX_MEMORIES) {
    // The least important fades first, not the oldest
    let least = 0;
    for (let i = 1; i < list.length; i++) if (strength(list[i], year) < strength(list[least], year)) least = i;
    list.splice(least, 1);
  }
}

const strength = (m: Memory, year: number) => Math.abs(m.weight) * 0.5 ** (Math.max(0, year - m.year) / HALF_LIFE);

/** Below zero, resentment; above, gratitude. Roughly between -2 and 2. */
export function feelingAbout(civ: Civilization, other: CivId, year: number): number {
  let sum = 0;
  for (const m of civ.memories ?? []) {
    if (m.about === other && m.hiddenUntil === undefined) sum += Math.sign(m.weight) * strength(m, year);
  }
  return Math.max(-2, Math.min(2, sum));
}

/** What still hurts or is still thanked, strongest first. */
export function livingMemories(civ: Civilization, year: number, about?: CivId): Memory[] {
  return (civ.memories ?? [])
    .filter((m) => m.hiddenUntil === undefined && (!about || m.about === about) && strength(m, year) > 0.06)
    .sort((a, b) => strength(b, year) - strength(a, year));
}

const GRUDGE_LINES: Record<CivId, Record<'bad' | 'good', string[]>> = {
  aethel: {
    bad: ['Tenemos una memoria excelente: {hecho}. Empezad por ahí.', 'Antes de seguir hablando, explicadnos esto: {hecho}.'],
    good: ['No olvidamos lo bueno: {hecho}. Sigamos por ese camino.', 'Los archivos dicen que {hecho}. Es un buen principio.'],
  },
  kryll: {
    bad: ['¿Perdonar? {Hecho}. Eso se paga.', 'Tenemos la factura preparada: {hecho}.'],
    good: ['{Hecho}. En Kryll se recuerda a quien cumple.', 'Con vosotros se puede tratar: {hecho}.'],
  },
  vesper: {
    bad: ['{Hecho}. Lo anotamos. Lo anotamos todo.', 'Vuestras palabras suenan distinto desde que {hecho}.'],
    good: ['Es raro que confiemos en alguien, pero {hecho}.', '{Hecho}. Por eso os seguimos escuchando.'],
  },
};

/** A sentence that brings the past into the conversation, or null when there is nothing to say. */
export function memoryLine(civ: Civilization, other: CivId, year: number): { text: string; good: boolean } | null {
  const memory = livingMemories(civ, year, other)[0];
  if (!memory) return null;
  const good = memory.weight > 0;
  const { said } = memory;
  const line = pick(GRUDGE_LINES[civ.id][good ? 'good' : 'bad']);
  return { text: line.replace('{hecho}', said).replace('{Hecho}', said[0].toUpperCase() + said.slice(1)), good };
}
