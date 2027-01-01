import { CIV_IDS, CIV_METADATA } from './constants';
import type {
  ChronicleEntry,
  CivId,
  Civilization,
  CivLook,
  Identities,
  SimulationSnapshot,
  StarSystem,
} from '../types/simulation';

/*
 * Names and colours given by the person. The simulation always works with the original names, which
 * are words that mean nothing else, and every text is translated when it is about to be shown. So a
 * change of name also reaches the texts of centuries ago, and can be undone.
 */

/** Told apart from each other on the black of space. */
export const COLORS: Array<{ color: string; label: string }> = [
  { color: '#00E5FF', label: 'Cian' },
  { color: '#FF6D00', label: 'Naranja' },
  { color: '#9D7BFF', label: 'Violeta' },
  { color: '#4ADE80', label: 'Verde' },
  { color: '#FFD60A', label: 'Amarillo' },
  { color: '#FF6FB5', label: 'Rosa' },
  { color: '#FF4D5E', label: 'Rojo' },
  { color: '#4D8DFF', label: 'Azul' },
  { color: '#E6ECF2', label: 'Blanco' },
];

export const MAX_NAME = 18;

const ORIGINAL = /Aethel|Kryll|Vesper/;
const FULL: Record<string, CivId> = Object.fromEntries(CIV_IDS.map((id) => [CIV_METADATA[id].name, id]));
const SHORT: Record<string, CivId> = Object.fromEntries(CIV_IDS.map((id) => [CIV_METADATA[id].shortName, id]));

let current: Identities | undefined;
let pattern: RegExp | null = null;
let seen = new WeakMap<ChronicleEntry, ChronicleEntry>();

const quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const given = (id: CivId): string => current?.[id]?.name ?? CIV_METADATA[id].shortName;

function activate(identities: Identities | undefined): void {
  if (identities === current) return;
  current = identities;
  seen = new WeakMap();
  const names = CIV_IDS.map((id) => identities?.[id]?.name).filter((n): n is string => Boolean(n));
  if (names.length === 0) {
    pattern = null;
    return;
  }
  // A name already given is left alone, so translating twice does no harm
  const own = names.sort((a, b) => b.length - a.length).map(quote).join('|');
  pattern = new RegExp(
    `(?<!\\p{L})(${own})(?!\\p{L})|(?:(?<!\\p{L})(de|a)l |(?<!\\p{L})(?:[Ll]a|[Ee]l|[Ll]os) )?(${Object.keys(FULL).map(quote).join('|')})|(${Object.keys(SHORT).join('|')})(?!\\p{L})`,
    'gu'
  );
}

/** Puts the names given by the person in place of the original ones. */
export function localize(text: string): string {
  if (!pattern || !ORIGINAL.test(text)) return text;
  return text.replace(pattern, (whole, own?: string, joined?: string, full?: string, short?: string) => {
    if (own) return whole;
    const id = full ? FULL[full] : SHORT[short!];
    // Whoever keeps the original name keeps its full form too
    if (!current?.[id]?.name) return whole;
    return `${joined ? `${joined} ` : ''}${given(id)}`;
  });
}

/** The way back, for what the person writes. */
export function toOriginal(text: string): string {
  let result = text;
  for (const id of CIV_IDS) {
    const name = current?.[id]?.name;
    if (name) result = result.replace(new RegExp(`(?<!\\p{L})${quote(name)}(?!\\p{L})`, 'gu'), CIV_METADATA[id].shortName);
  }
  return result;
}

/** Name and colour of a civilization, wherever its data is not at hand. */
export function civLook(id: CivId): CivLook {
  return { name: given(id), color: current?.[id]?.color ?? CIV_METADATA[id].color };
}

export const isRenamed = (id: CivId): boolean => Boolean(current?.[id]?.name);

function localizeCiv(civ: Civilization): Civilization {
  const name = current?.[civ.id]?.name;
  return {
    ...civ,
    name: name ?? civ.name,
    shortName: name ?? civ.shortName,
    lastThought: localize(civ.lastThought),
    lastPublicMessage: localize(civ.lastPublicMessage),
    memories: civ.memories?.map((m) => ({ ...m, text: localize(m.text), said: localize(m.said) })),
    pastLeaders: civ.pastLeaders?.map((l) => ({ ...l, ending: localize(l.ending) })),
    knownContacts: Object.fromEntries(
      Object.entries(civ.knownContacts).map(([id, c]) => [
        id,
        c?.lastMessageReceived ? { ...c, lastMessageReceived: localize(c.lastMessageReceived) } : c,
      ])
    ),
  };
}

function localizeStar(star: StarSystem): StarSystem {
  if (!ORIGINAL.test(star.catalogName) && !star.planets.some((p) => ORIGINAL.test(p.name))) return star;
  return {
    ...star,
    catalogName: localize(star.catalogName),
    planets: star.planets.map((p) => ({ ...p, name: localize(p.name) })),
  };
}

/** Events never change once written, and there are many: each one is translated only once. */
function localizeEvent(entry: ChronicleEntry): ChronicleEntry {
  let done = seen.get(entry);
  if (!done) {
    done = { ...entry, title: localize(entry.title), detail: localize(entry.detail) };
    seen.set(entry, done);
  }
  return done;
}

const named = <T extends { name?: string }>(item: T): T =>
  item.name && ORIGINAL.test(item.name) ? { ...item, name: localize(item.name) } : item;

/** The universe as it has to be shown. Without names of its own, it is the very same object. */
export function localizeState(state: SimulationSnapshot): SimulationSnapshot {
  activate(state.identities);
  if (!pattern) return state;
  return {
    ...state,
    civilizations: Object.fromEntries(CIV_IDS.map((id) => [id, localizeCiv(state.civilizations[id])])) as Record<CivId, Civilization>,
    stars: state.stars.map(localizeStar),
    blackHoles: state.blackHoles.map(named),
    pulsars: state.pulsars.map(named),
    vessels: state.vessels.map((v) => {
      const shown = named(v);
      return shown.mission && ORIGINAL.test(shown.mission) ? { ...shown, mission: localize(shown.mission) } : shown;
    }),
    chronicle: state.chronicle.map(localizeEvent),
    thoughts: state.thoughts.map((t) => ({
      ...t,
      trigger: localize(t.trigger),
      pensamiento_privado: localize(t.pensamiento_privado),
      mensaje_publico: localize(t.mensaje_publico),
    })),
    transmissions: state.transmissions?.map((t) => ({
      ...t,
      message: localize(t.message),
      privateThought: t.privateThought && localize(t.privateThought),
      needsSummary: t.needsSummary && localize(t.needsSummary),
    })),
    call: state.call && {
      ...state.call,
      verdict: state.call.verdict && localize(state.call.verdict),
      changes: state.call.changes?.map((c) => ({ ...c, text: localize(c.text) })),
      lines: state.call.lines.map((l) => ({ ...l, message: localize(l.message), thought: l.thought && localize(l.thought) })),
    },
    interrogations: state.interrogations?.map((q) => ({ ...q, question: localize(q.question), answer: localize(q.answer) })),
    guardian: state.guardian && {
      ...state.guardian,
      card: state.guardian.card && {
        ...state.guardian.card,
        title: localize(state.guardian.card.title),
        text: localize(state.guardian.card.text),
        options: state.guardian.card.options.map((o) => ({ ...o, label: localize(o.label), hint: localize(o.hint) })),
      },
      deeds: state.guardian.deeds.map((d) => ({ ...d, title: localize(d.title), choice: d.choice && localize(d.choice) })),
    },
    dilemma: state.dilemma && {
      ...state.dilemma,
      title: localize(state.dilemma.title),
      text: localize(state.dilemma.text),
      options: state.dilemma.options.map((o) => ({ ...o, label: localize(o.label), hint: localize(o.hint) })),
    },
  };
}

/** What is wrong with the names, if anything. */
export function checkNames(names: Record<CivId, string>): { id: CivId; problem: string } | null {
  for (const id of CIV_IDS) {
    const name = names[id].trim();
    if (!/\p{L}/u.test(name)) return { id, problem: 'Escribe un nombre con alguna letra.' };
    for (const other of CIV_IDS) {
      if (other === id) continue;
      const taken = [names[other].trim(), CIV_METADATA[other].shortName, CIV_METADATA[other].name];
      if (taken.some((t) => t.toLowerCase() === name.toLowerCase())) return { id, problem: 'Ese nombre es de otra civilización. Elige uno distinto.' };
    }
  }
  return null;
}
