import { EVE_BYES, EVE_WORDS, FAREWELLS, FIRST_BYES, FIRST_WORDS, GREETINGS, HANG_UPS, RECALLS, SCRIPTS, SEGUES, SMALL_TALK, type Said, type Script, type Warmth } from './callTexts';
import { echoesThePrompt, governmentVoice, leaderVoice, type NegotiationTurnOutput } from './decisionEngine';
import { compare, newAllies, picture, type Picture } from './guardian';
import { OPENERS, REPLIES, WORRIES } from './talks';
import { areAllies, hostilityBetween, makeHands, THREATS, type GuardianWorld, type Hands } from './guardianCards';
import { governmentAggression, isMinorEvent } from './history';
import { LEADER_TITLE, livingMemories, TRAITS } from './leaders';
import type {
  CallMood,
  CallPhase,
  Civilization,
  CivId,
  Council,
  CouncilAbout,
  CouncilLine,
  CouncilView,
  OllamaConfig,
  SimulationSnapshot,
  WhisperKind,
} from '../types/simulation';

/*
 * The calls between civilizations: they greet each other in their own way, talk and say goodbye, or
 * hang up. Each local model speaks for its own civilization, or ready-made lines do when there is
 * none. What they defend has consequences: in a guardian game, in how much they get ready and what
 * they think of the person; otherwise, in the pacts and quarrels between them.
 */

const VIEWS: Record<CouncilAbout, CouncilView[]> = {
  amenaza: ['prepararse', 'unirse', 'negar', 'esconderse'],
  guardian: ['confiar', 'desconfiar', 'temer', 'buscar'],
  libre: ['charlar', 'aliarse', 'comerciar', 'compartir', 'calmar', 'enganar', 'burlarse', 'amenazar', 'romper'],
};
const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const pickOne = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

// ------------------------------------------------------------------ Who talks, and about what

const PAIRS: Array<[CivId, CivId]> = [['aethel', 'kryll'], ['kryll', 'vesper'], ['aethel', 'vesper']];

/** Something the person did that one of the two was part of, as it was written down. */
function recentDeed(s: SimulationSnapshot, names: string[]): string | undefined {
  const deeds = (s.guardian?.deeds ?? []).slice(-7).filter((d) => names.some((n) => d.title.includes(n)) && d.title.length < 60);
  return deeds.length > 0 ? pickOne(deeds.slice(-3)).title : undefined;
}

export interface CallRequest {
  /** Who has to talk; without it, any two. */
  pair?: [CivId, CivId];
  about?: CouncilAbout;
  topic?: string;
  asked?: boolean;
  eve?: boolean;
}

export function openCouncil(s: SimulationSnapshot, { pair, about, topic, asked, eve }: CallRequest = {}): Council | null {
  const g = s.guardian?.phase === 'jugando' ? s.guardian : undefined;
  const last = s.call;
  const able = PAIRS.filter(([x, y]) => !s.civilizations[x].defeated && !s.civilizations[y].defeated);
  if (able.length === 0) return null;
  const fresh = able.filter(([x, y]) => !last || !(last.a === x && last.b === y) && !(last.a === y && last.b === x));
  const two = pair ?? pickOne(fresh.length > 0 ? fresh : able);
  const [a, b] = pair || Math.random() < 0.5 ? two : [two[1], two[0]];
  // They talk about the person only once they have noticed something
  const noticed = g && (Math.max(g.exposure[a], g.exposure[b]) > 0.08 || g.stance[a] || g.stance[b]);
  return {
    id: `llamada-${Math.round(s.year)}-${Math.random().toString(36).slice(2, 6)}`,
    year: s.year,
    about: about ?? (!g ? 'libre' : noticed && last?.about !== 'guardian' ? 'guardian' : 'amenaza'),
    topic,
    a,
    b,
    asked: Boolean(asked),
    eve,
    deed: recentDeed(s, [s.civilizations[a].shortName, s.civilizations[b].shortName]),
    lines: [],
    done: false,
  };
}

/** What comes next in a call, or nothing when it is over. `most` is how much they have to say. */
export function nextPhase(call: Council, most: number): CallPhase | null {
  const { lines } = call;
  if (lines.length < 2) return 'saludo';
  const last = lines[lines.length - 1];
  const byes = lines.filter((l) => l.phase === 'despedida').length;
  if (last.hangs || byes >= 2) return null;
  const spoken = lines.length - 2 - byes;
  // Their own business is over when it has been settled, not before and not long after
  const matter = call.about === 'libre' ? scripts.get(call.id) : undefined;
  const enough = matter ? smallOf(call) + matter.reduce((n, x) => n + x.lines.length, 0) : most;
  return byes === 1 || spoken >= enough ? 'despedida' : 'charla';
}

// ------------------------------------------------------------------ Without a model

/** Lines said not long ago, so they do not repeat themselves. */
const said: string[] = [];
function unsaid(all: string[]): string {
  const fresh = all.filter((t) => !said.includes(t));
  // With nothing new to say, whatever was said longest ago
  const text = fresh.length > 0 ? pickOne(fresh) : [...all].sort((x, y) => said.lastIndexOf(x) - said.lastIndexOf(y))[0];
  said.push(text);
  if (said.length > 160) said.shift();
  return text;
}

/** What a government in its situation would defend. */
function likelyView(s: SimulationSnapshot, council: Council, me: Civilization, other: Civilization): CouncilView {
  if (council.about === 'libre') return 'charlar';
  const g = s.guardian!;
  const gone = clamp((s.year - g.startYear) / (g.arrival - g.startYear));
  const h = hostilityBetween(me, other);
  const will = g.will[me.id];
  const trust = s.observer?.trust[me.id] ?? 0;
  const stance = g.stance[me.id];
  const weights: Partial<Record<CouncilView, number>> =
    council.about === 'amenaza'
      ? {
          prepararse: 0.25 + will * 1.1 + gone * 0.5,
          unirse: areAllies(me, other) ? 0.7 : h < 0.5 ? 0.2 + will * 0.7 + gone * 0.4 : 0.08,
          negar: 0.95 * (1 - will) * (1 - gone * 0.6),
          esconderse: 0.18 + me.caution * 0.55 * (1 - will * 0.6),
        }
      : {
          confiar: 0.25 + Math.max(0, trust) * 2 + (stance === 'pacto' || stance === 'culto' ? 1.4 : 0),
          desconfiar: 0.55 + Math.max(0, -trust) * 0.8,
          temer: 0.12 + Math.max(0, -trust) * 1.8 + (stance === 'caza' ? 0.4 : 0),
          buscar: 0.12 + g.exposure[me.id] * 0.9 + (stance === 'caza' ? 0.8 : 0),
        };
  // Friends end up agreeing; enemies, the opposite
  const before = council.lines[council.lines.length - 1];
  if (before && before.view in weights) weights[before.view] = Math.max(0, (weights[before.view] ?? 0) + (0.5 - h) * 1.1);
  // And nobody changes their mind too easily
  const mine = council.lines.find((l) => l.civId === me.id && l.view in weights);
  if (mine) weights[mine.view] = (weights[mine.view] ?? 0) + 0.5;
  const list = Object.entries(weights) as Array<[CouncilView, number]>;
  let at = Math.random() * list.reduce((sum, [, w]) => sum + w, 0);
  return (list.find(([, w]) => (at -= w) <= 0) ?? list[0])[0];
}

/** How somebody feels when they defend something. */
const FEELS: Record<CouncilView, CallMood> = {
  prepararse: 'tranquilo',
  unirse: 'contento',
  negar: 'burlon',
  esconderse: 'asustado',
  confiar: 'contento',
  desconfiar: 'desconfiado',
  temer: 'asustado',
  buscar: 'orgulloso',
  charlar: 'tranquilo',
  aliarse: 'contento',
  comerciar: 'tranquilo',
  compartir: 'contento',
  calmar: 'tranquilo',
  enganar: 'tranquilo',
  burlarse: 'burlon',
  amenazar: 'enfadado',
  romper: 'enfadado',
  atacar: 'enfadado',
};

const warmth = (h: number, allies: boolean): Warmth => (allies || h < 0.32 ? 'bien' : h < 0.58 ? 'normal' : 'mal');

/** What is meant by what the old rules of diplomacy call tone, offer and intention, and back. */
const DEALS: Partial<Record<CouncilView, Pick<NegotiationTurnOutput, 'tone' | 'offerKind' | 'intent'>>> = {
  charlar: { tone: 'negociacion', offerKind: 'saludo', intent: 'honesta' },
  aliarse: { tone: 'cooperacion', offerKind: 'alianza', intent: 'honesta' },
  comerciar: { tone: 'cooperacion', offerKind: 'comercio_minerales', intent: 'honesta' },
  compartir: { tone: 'cooperacion', offerKind: 'intercambio_ciencia', intent: 'honesta' },
  calmar: { tone: 'tregua', offerKind: 'tregua', intent: 'honesta' },
  enganar: { tone: 'cooperacion', offerKind: 'alianza', intent: 'mentira' },
  burlarse: { tone: 'burla', offerKind: 'saludo', intent: 'honesta' },
  amenazar: { tone: 'amenaza', offerKind: 'ruptura', intent: 'honesta' },
  romper: { tone: 'rechazo', offerKind: 'ruptura', intent: 'honesta' },
  atacar: { tone: 'guerra', offerKind: 'ultimatum', intent: 'honesta' },
};
export const dealOf = (view: CouncilView) => DEALS[view] ?? DEALS.charlar!;

/** Lines that go together are remembered until they are said: an answer, or the business of the call. */
const answers = new Map<string, Said>();
const scripts = new Map<string, Script[]>();
/** Nobody talks about the weather before something like this, nor about olympics afterwards. */
const GRAVE: Array<Script['when']> = ['vispera', 'primera vez', 'ataque', 'mentira', 'guerra', 'el otro en guerra'];
let solemn = { id: '', yes: false };
/** How much small talk there is before getting to the point. */
const smallOf = (call: Council): number => (solemn.id === call.id && solemn.yes ? 0 : 2);
function settleTone(s: SimulationSnapshot, call: Council): void {
  if (solemn.id === call.id) return;
  solemn = { id: call.id, yes: call.about === 'libre' && possible(s, call).every((x) => GRAVE.includes(x.when)) };
}

/** They have just found each other, and have never talked. */
function strangers(s: SimulationSnapshot, a: Civilization, b: Civilization): boolean {
  const met = Math.max(a.knownContacts[b.id]?.firstDetectedYear ?? 0, b.knownContacts[a.id]?.firstDetectedYear ?? 0);
  return s.year - met < 300 && !(s.calls ?? []).some((c) => (c.a === a.id && c.b === b.id) || (c.a === b.id && c.b === a.id)) && !(s.transmissions ?? []).some((t) => t.council && ((t.fromCivId === a.id && t.toCivId === b.id) || (t.fromCivId === b.id && t.toCivId === a.id)) && t.threadId !== s.call?.id);
}

const URGENT: Array<Script['when']> = ['vispera', 'primera vez', 'sin minerales', 'sin energia', 'guerra', 'ataque', 'mentira', 'tregua', 'el otro en guerra', 'el otro sin minerales'];

/** Nobody brings up the same grief twice in a row. */
const told = (s: SimulationSnapshot, call: Council, x: Script): boolean =>
  (s.calls ?? []).some((c) => c.matter === x.lines[0][0] && ((c.a === call.a && c.b === call.b) || (c.a === call.b && c.b === call.a)));

/** What two governments like these, in the situation they are in, could have to talk about. */
function possible(s: SimulationSnapshot, call: Council): Script[] {
  const a = s.civilizations[call.a];
  const b = s.civilizations[call.b];
  const h = areAllies(a, b) ? Math.min(0.3, hostilityBetween(a, b)) : hostilityBetween(a, b);
  const other = Object.values(s.civilizations).find((c) => c !== a && c !== b && !c.defeated && a.knownContacts[c.id]);
  const [iron, light] = [a.minerals ?? 120, a.energy ?? 120];
  // Things of more than a few centuries ago are for the historians
  const past = livingMemories(a, s.year, b.id).filter((m) => s.year - m.year < 400);
  const so: Record<NonNullable<Script['when']>, boolean> = {
    vispera: Boolean(call.eve),
    'primera vez': strangers(s, a, b),
    ataque: past.some((m) => m.kind === 'ataque'),
    mentira: past.some((m) => m.kind === 'mentira'),
    tregua: past.some((m) => m.kind === 'tregua') && !past.some((m) => m.weight < -0.3),
    'el otro en guerra': b.politicalState === 'Guerra Civil',
    'el otro sin minerales': (b.minerals ?? 120) < 50 && iron >= 70,
    'sin minerales': iron < 60 && (b.minerals ?? 120) >= 45,
    'con minerales': iron >= 90 && iron >= (b.minerals ?? 120),
    'sin energia': light < 50,
    guerra: a.politicalState === 'Guerra Civil',
    fuerte: a.phase >= 3 && iron >= 85 && light >= 65,
    'hay otra': other !== undefined && hostilityBetween(a, other) > 0.45 && !areAllies(a, other),
    aliados: areAllies(a, b),
    'no aliados': !areAllies(a, b),
  };
  const fit = SCRIPTS.filter((x) => h >= x.from && h <= x.to && (x.when === undefined || so[x.when]));
  // Who is running out of iron, or out of country, does not call to chat
  const urgent = fit.filter((x) => x.when && URGENT.includes(x.when) && !told(s, call, x));
  if (call.eve) return fit.filter((x) => x.when === 'vispera');
  // Nothing is said before the first hello
  const first = urgent.filter((x) => x.when === 'primera vez');
  if (first.length > 0) return first;
  const list = urgent.length > 0 ? urgent : fit.filter((x) => !x.when || !URGENT.includes(x.when));
  return list.length > 0 ? list : SCRIPTS.filter((x) => h >= x.from && h <= x.to);
}

const GOOD: CouncilView[] = ['aliarse', 'comerciar', 'compartir', 'calmar', 'charlar'];
const friendly = (x: Script) => x.lines.every((l) => GOOD.includes(l[3]));
const settles = (x: Script) => x.lines[x.lines.length - 1][3];

/** The business of a call: one matter and, if it ends well, another that does not spoil it. */
function plan(s: SimulationSnapshot, call: Council, chosen?: Script): Script[] {
  const fits = possible(s, call);
  const choose = (list: Script[]) => {
    const first = unsaid(list.map((x) => x.lines[0][0]));
    return list.find((x) => x.lines[0][0] === first)!;
  };
  const one = chosen ?? choose(fits);
  if (chosen) said.push(chosen.lines[0][0]);
  // After something that hurts nobody goes on to talk about olympics
  const sore = GRAVE.includes(one.when) || hostilityBetween(s.civilizations[call.a], s.civilizations[call.b]) > 0.5;
  if (!friendly(one) || sore) return [one];
  const more = SCRIPTS.filter((x) => fits.includes(x) || (x.when === undefined && x.from <= 0.2 && x.to >= 0.34)).filter((x) => x !== one && friendly(x) && settles(x) !== settles(one));
  const two = more.length > 0 ? choose(more) : undefined;
  if (!two) return [one];
  const [text, ...rest] = two.lines[0];
  return [one, { ...two, lines: [[`${unsaid(SEGUES)} ${text}`, ...rest], ...two.lines.slice(1)] }];
}

/** What a call was about, to remember it. */
export const matterOf = (call: Council): string | undefined => scripts.get(call.id)?.[0].lines[0][0];

/** What weighs on them now, if it is something serious. */
function trouble(s: SimulationSnapshot, me: Civilization): keyof typeof WORRIES | undefined {
  if (me.politicalState === 'Guerra Civil') return 'guerra';
  if (s.guardian?.phase === 'jugando' && s.guardian.arrival - s.year < 500) return 'cerca';
  if ((me.minerals ?? 120) < 45) return 'minerales';
  if ((me.energy ?? 120) < 40) return 'energia';
  return undefined;
}

/** How the last call between these two ended, if there is something to say about it. */
function recall(s: SimulationSnapshot, me: Civilization, other: Civilization): Array<[Said, Said]> {
  const last = (s.calls ?? []).find((c) => (c.a === me.id && c.b === other.id) || (c.a === other.id && c.b === me.id));
  return last ? RECALLS.filter((r) => r.after.test(last.verdict)).map((r) => r.talk) : [];
}

export function readyLine(s: SimulationSnapshot, council: Council, meId: CivId, phase: CallPhase, chosen?: CouncilView | Script): CouncilLine {
  const me = s.civilizations[meId];
  const other = s.civilizations[meId === council.a ? council.b : council.a];
  const how = warmth(hostilityBetween(me, other), areAllies(me, other));
  const third = Object.values(s.civilizations).find((c) => c !== me && c !== other && !c.defeated);
  const hurt = livingMemories(me, s.year, other.id).find((m) => m.kind === 'ataque');
  const fill = (text: string) =>
    text
      .replaceAll('{x}', other.shortName)
      .replaceAll('{y}', me.shortName)
      .replaceAll('{z}', third?.shortName ?? 'los otros')
      .replaceAll('{M}', hurt ? hurt.said.charAt(0).toUpperCase() + hurt.said.slice(1) : 'Nos hicisteis daño')
      .replaceAll('{T}', s.guardian ? THREATS[s.guardian.threat].the : 'lo que viene')
      .replaceAll('{D}', council.deed ?? '');
  const say = (text: string, mood: CallMood, view: CouncilView, more: Partial<CouncilLine> = {}): CouncilLine => ({ civId: meId, phase, view, mood, message: fill(text), source: 'matematico', ...more });
  const one = (list: Said[], more: Partial<CouncilLine> = {}): CouncilLine => {
    const text = unsaid(list.map(([t]) => t));
    const [, mood, thought] = list.find(([t]) => t === text)!;
    return say(text, mood, 'charlar', { thought: fill(thought), ...more });
  };

  settleTone(s, council);
  const small = smallOf(council);
  if (council.eve && phase !== 'charla') return one((phase === 'saludo' ? EVE_WORDS : EVE_BYES)[me.doctrine]);
  if (phase === 'saludo' && council.about === 'libre' && strangers(s, me, other)) return one(FIRST_WORDS[me.doctrine]);
  if (phase === 'saludo') return one(GREETINGS[me.doctrine][small === 0 && how === 'bien' ? 'normal' : how]);
  if (phase === 'despedida') {
    const first = council.lines[council.lines.length - 1].phase !== 'despedida';
    // They say goodbye as the call has gone, and not only as they get on
    const end = [...council.lines].reverse().find((l) => l.view !== 'charlar')?.view;
    const bad = end === 'romper' || end === 'amenazar' || end === 'burlarse' || end === 'atacar';
    const bye: Warmth = bad ? 'mal' : how === 'mal' && end && GOOD.includes(end) ? 'normal' : how;
    if (!bad && scripts.get(council.id)?.[0].when === 'primera vez') return one(FIRST_BYES[me.doctrine]);
    if (first && bye === 'mal' && Math.random() < 0.4) return one(HANG_UPS, { hangs: true });
    return one(FAREWELLS[me.doctrine][bye]);
  }

  // First a little of anything, and then what they called for
  const spoken = council.lines.length - 2;
  if (spoken === 0 && small > 0) {
    // What happened the last time comes before the weather
    const before = recall(s, me, other);
    const talk = before.length > 0 && Math.random() < 0.75 ? before : SMALL_TALK[how];
    const question = unsaid(talk.map(([q]) => q[0]));
    const [q, a] = talk.find(([x]) => x[0] === question)!;
    answers.set(council.id, a);
    return one([q]);
  }
  const answer = answers.get(council.id);
  if (spoken === 1 && answer) {
    answers.clear();
    return one([answer]);
  }

  if (council.about === 'libre') {
    if (!scripts.has(council.id)) {
      const matter = plan(s, council, typeof chosen === 'object' ? chosen : undefined);
      scripts.clear();
      scripts.set(council.id, matter);
    }
    const lines = scripts.get(council.id)!.flatMap((x) => x.lines);
    const [text, mood, thought, view] = lines[clamp(spoken - small, 0, lines.length - 1)];
    return say(text, mood, view, { thought: fill(thought) });
  }

  const view = typeof chosen === 'string' ? chosen : likelyView(s, council, me, other);
  // Every answer is written for what has just been heard
  const heard = spoken > small ? council.lines[council.lines.length - 1].view : undefined;
  const list = (heard && REPLIES[view]?.[heard]) || OPENERS[view]!.filter((t) => council.deed || !t.includes('{D}'));
  const [text, thought] = unsaid(list).split(' | ');
  const worry = trouble(s, me);
  const weighs = worry && Math.random() < 0.4 ? WORRIES[worry][view] : undefined;
  return say(text, how === 'mal' && view === 'desconfiar' ? 'enfadado' : FEELS[view], view, { thought: fill(weighs && !council.lines.some((l) => l.thought === weighs) ? weighs : thought) });
}

// ------------------------------------------------------------------ With a model

const MEANING: Record<CouncilView, string> = {
  prepararse: 'hay que prepararse y armarse ya',
  unirse: 'las dos civilizaciones deben luchar juntas',
  negar: 'es mentira o una exageración, no merece la pena preocuparse',
  esconderse: 'es mejor esconderse y que les toque a otros',
  confiar: 'ese ser os cuida y es bueno',
  desconfiar: 'no hay que fiarse de ese ser, algo querrá',
  temer: 'ese ser da miedo y es peligroso',
  buscar: 'hay que encontrar a ese ser y descubrir quién es',
  charlar: 'solo estáis hablando de vuestras cosas',
  aliarse: 'les proponéis o aceptáis una alianza',
  comerciar: 'les proponéis o aceptáis cambiar minerales y energía',
  compartir: 'les proponéis o aceptáis compartir vuestra ciencia',
  calmar: 'queréis que haya paz entre vosotros',
  enganar: 'les prometéis algo que no pensáis cumplir',
  burlarse: 'os reís de ellos',
  amenazar: 'les amenazáis',
  romper: 'no queréis saber nada más de ellos',
  atacar: 'les declaráis la guerra ahora mismo',
};

function facts(s: SimulationSnapshot, council: Council, me: Civilization, other: Civilization): string[] {
  const h = hostilityBetween(me, other);
  const list = [
    areAllies(me, other) ? `${other.shortName} y vosotros sois aliados.` : h < 0.35 ? `Os lleváis bien con ${other.shortName}.` : h < 0.6 ? `No os fiais mucho de ${other.shortName}.` : `Odiáis a ${other.shortName}.`,
  ];
  const past = livingMemories(me, s.year, other.id).slice(0, 2);
  if (past.length > 0) list.push(`Lo que no olvidáis de ellos: ${past.map((m) => m.text).join('; ')}.`);
  // What they said to each other the other times, and what everybody is talking about
  const before = (s.calls ?? []).filter((c) => (c.a === me.id && c.b === other.id) || (c.a === other.id && c.b === me.id)).slice(0, 2);
  for (const c of before) if (c.verdict) list.push(`La ${c === before[0] ? 'última' : 'penúltima'} vez que os llamasteis, hace ${Math.max(1, Math.round((s.year - c.year) / 10) * 10)} años: ${c.verdict}`);
  const news = s.chronicle
    .filter((c) => s.year - c.year < 160 && c.category !== 'contacto' && !isMinorEvent(c) && (c.title.includes(me.shortName) || c.title.includes(other.shortName)))
    .slice(0, 3);
  if (news.length > 0) list.push(`Lo último que ha pasado: ${news.map((c) => c.title).join('. ')}.`);
  const g = s.guardian;
  if (council.about === 'libre' || !g) {
    const third = Object.values(s.civilizations).find((c) => c !== me && c !== other && !c.defeated && me.knownContacts[c.id]);
    if (council.topic) list.push(`Motivo de la llamada: ${council.topic}.`);
    list.push(
      `Tu pueblo: ${me.politicalState.toLowerCase()}, ${me.inhabitedSystemIds.length} mundos. ${(me.minerals ?? 120) < 60 ? 'Os faltan minerales.' : 'Os sobran minerales.'} ${(me.energy ?? 120) < 60 ? 'Os falta energía.' : ''}`.trim()
    );
    if (third) list.push(`Las dos conocéis también a ${third.shortName}, con quien ${hostilityBetween(me, third) > 0.55 ? 'os lleváis fatal' : hostilityBetween(me, third) < 0.35 ? 'os lleváis bien' : 'no acabáis de entenderos'}.`);
    return list;
  }
  const T = THREATS[g.threat];
  if (council.about === 'amenaza') {
    const years = Math.max(0, Math.round((g.arrival - s.year) / 50) * 50);
    const will = g.will[me.id];
    list.push(
      `${T.name} se acerca a la galaxia. ${T.what}`,
      years > 2200 ? 'Faltan muchos siglos para que llegue.' : years > 900 ? 'Llegará dentro de unos cuantos siglos.' : 'Llegará muy pronto: ya se ve en el cielo.',
      will < 0.25
        ? 'En tu pueblo casi nadie se lo cree.'
        : will < 0.55
          ? 'Tu pueblo está dividido: unos se preparan y otros prefieren no pensar en ello.'
          : 'Tu pueblo se lo toma muy en serio y se está armando.',
      g.raids > 0 ? `Ya ha atacado ${g.raids === 1 ? 'una vez' : `${g.raids} veces`} algún mundo.` : 'Todavía no ha atacado a nadie.'
    );
  } else {
    const trust = s.observer?.trust[me.id] ?? 0;
    const stance = g.stance[me.id];
    list.push(
      `Desde hace siglos os pasan cosas que nadie sabe explicar, como si un ser invisible moviera los hilos desde el cielo. Nadie lo ha visto. No es ${other.shortName} ni ninguna otra civilización: es alguien de fuera.`,
      stance === 'culto'
        ? 'Tu pueblo lo adora como a un dios.'
        : stance === 'caza'
          ? 'Tu gobierno ha construido una máquina para cazarlo.'
          : stance === 'pacto'
            ? 'Has hablado con ese ser, y habéis prometido luchar juntos.'
            : trust > 0.3
              ? 'Casi todo lo que hace os ha ayudado.'
              : trust < -0.2
                ? 'Lo que hace os ha hecho daño más de una vez.'
                : 'Unas veces os ayuda y otras no entendéis lo que hace.'
    );
    if (council.deed) {
      const how = s.chronicle.find((c) => c.category === 'intervencion' && c.title === council.deed)?.detail;
      // Only what they could tell themselves, not what is told to the person
      list.push(`Algo que pasó hace poco y que nadie se explica: «${council.deed}». ${how && !/\b(tú|te|ti|tu|tus|has|eres|eras)\b/i.test(how) ? how : ''}`.trim());
    }
    const wrong = g.regrets.filter((r) => r.civId === me.id).slice(-1)[0];
    if (wrong) list.push(`Algo que no le perdonáis: ${wrong.what}.`);
  }
  return list;
}

/** Another language, or the other one's line handed back. */
function spoiled(message: string, council: Council): boolean {
  if (/[\u0400-\u04ff\u0600-\u06ff\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(message)) return true;
  if ((message.match(/\b(the|and|our|your|we|you|with|of)\b/gi) ?? []).length >= 2) return true;
  const plain = (t: string) => t.toLowerCase().replace(/[^\p{L} ]/gu, '').trim();
  return council.lines.some((l) => plain(l.message) === plain(message));
}

/** Small slips of small models: calling the other one by their own name, no capital or no full stop. */
function tidy(message: string, me: Civilization, other: Civilization): string {
  // «Fulano a voz alta: '…'» instead of just what Fulano says
  const plain = message
    .replace(/^[^:«»"]{0,45}\b(voz alta|dice|responde|contesta)\s*:\s*/iu, '')
    .replace(new RegExp(`^${me.leader?.name ?? me.name}\\s*:\\s*`, 'i'), '')
    .trim();
  const t = (/^['‘“].*['’”][.!?]?$/u.test(plain) ? plain.replace(/^['‘“]|['’”](?=[.!?]?$)/gu, '') : plain)
    .replace(new RegExp(`^(${me.shortName}|${me.name})\\s*:\\s*`, 'i'), '')
    .replace(new RegExp(`^([¿¡]?)${me.shortName},`), `$1${other.shortName},`)
    .replace(new RegExp(`, ${me.shortName}([.!?,…]|$)`, 'g'), `, ${other.shortName}$1`)
    .replace(/^(negar|prepararse|unirse|esconderse|confiar|desconfiar|temer|buscar)\s*[:,]\s*/i, '')
    .replace(/(^|,)\s*(con (el debido|todo el|todo) respeto|francamente),?\s*/gi, '$1 ')
    .trim();
  const start = t.search(/\p{L}/u);
  if (start < 0) return '';
  return `${t.slice(0, start)}${t[start].toUpperCase()}${t.slice(start + 1)}${/[.!?…]$/.test(t) ? '' : '.'}`;
}

const words = (t: string) => new Set(t.toLowerCase().normalize('NFD').replace(/[^a-zñ ]/g, ' ').split(/\s+/).filter((w) => w.length > 3));
/** How much two lines have in common, from 0 to 1. */
function echo(one: string, two: string): number {
  const [a, b] = [words(one), words(two)];
  if (a.size === 0 || b.size === 0) return 0;
  let same = 0;
  for (const w of a) if (b.has(w)) same++;
  return same / (a.size + b.size - same);
}

async function ask(config: OllamaConfig, model: string, system: string, prompt: string, temperature: number, length: number): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(6000, config.timeoutMs || 18000));
  try {
    const res = await fetch(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, system, prompt, stream: false, format: 'json', keep_alive: '10m', options: { temperature, num_predict: length } }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = ((await res.json()) as { response?: string }).response ?? '';
    return JSON.parse(raw.match(/\{[\s\S]*\}/)?.[0] ?? raw) as Record<string, unknown>;
  } finally {
    clearTimeout(timer);
  }
}

const CHARACTER: Record<Civilization['doctrine'], string> = {
  cientifica: 'Tu pueblo es curioso, brillante y un poco presumido.',
  industrial: 'Tu pueblo es trabajador, directo y con humor áspero.',
  cautelosa: 'Tu pueblo es callado, desconfiado y muy observador.',
};

function whoIs(me: Civilization, other: Civilization): string {
  const voice = leaderVoice(me.leader && { name: me.leader.name, title: LEADER_TITLE[me.id], about: TRAITS[me.leader.trait].about, years: 0 });
  return `Eres quien gobierna ${me.shortName}, y estás en una videollamada con quien gobierna ${other.shortName}, otra civilización, como dos presidentes que se llaman por teléfono. ${CHARACTER[me.doctrine]} ${governmentVoice(governmentAggression(me), me.politicalState)} ${voice}`;
}

const script = (s: SimulationSnapshot, council: Council, last: number) => council.lines.slice(-last).map((l) => `${s.civilizations[l.civId].shortName}: «${l.message}»`).join('\n');

/** Small models do one thing at a time much better: first, what their government wants… */
async function decide(s: SimulationSnapshot, council: Council, me: Civilization, other: Civilization, config: OllamaConfig): Promise<CouncilView | Script | undefined> {
  const matter = council.about === 'libre';
  if (matter && council.lines.length !== 2 + smallOf(council)) return undefined;
  const scripts = matter ? possible(s, council).sort(() => Math.random() - 0.5).slice(0, 4) : [];
  const views = matter ? [] : [...VIEWS[council.about]].sort(() => Math.random() - 0.5);
  const options = matter ? scripts.map((x) => x.lines[0][0]) : views.map((v) => MEANING[v]);
  if (options.length < 2) return scripts[0];
  const held = [...council.lines].reverse().find((l) => l.civId === me.id && l.view !== 'charlar');
  const prompt = `Lo que sabes:
- ${facts(s, council, me, other).join('\n- ')}
${held ? `- Hasta ahora defendías que ${MEANING[held.view]}.\n` : ''}
La llamada hasta ahora:
${script(s, council, 4)}

${matter ? '¿Qué es lo que más te interesa decirles, tal y como está tu pueblo?' : 'Después de oír eso, ¿qué piensa tu gobierno?'}
${options.map((o, i) => `${i + 1}. ${o.replaceAll('{z}', 'la otra civilización')}`).join('\n')}

Responde solo con este JSON: {"numero": el número de tu elección}`;
  try {
    const answer = await ask(config, config.models[me.id] || 'gemma3:4b', whoIs(me, other), prompt, 0.7, 24);
    const i = Number(String(answer.numero ?? '').match(/\d/)?.[0]) - 1;
    return matter ? scripts[i] : views[i];
  } catch {
    return undefined;
  }
}

/** …and then, how it is said. */
export async function spokenLine(s: SimulationSnapshot, council: Council, meId: CivId, phase: CallPhase, config: OllamaConfig): Promise<CouncilLine> {
  const started = performance.now();
  const me = s.civilizations[meId];
  const other = s.civilizations[meId === council.a ? council.b : council.a];
  settleTone(s, council);
  const business = phase === 'charla' && council.lines.length >= 2 + smallOf(council);
  const choice = business ? await decide(s, council, me, other, config) : undefined;
  const ready = readyLine(s, council, meId, phase, choice);
  for (const heat of [0.6, 0.85]) {
    const own = await inTheirWords(s, council, me, other, ready, config, heat);
    if (own) return { ...ready, ...own, source: 'ollama', modelUsed: config.models[meId] || 'gemma3:4b', latencyMs: Math.round(performance.now() - started) };
  }
  // What they have decided is theirs, even if they could not find the words
  return choice ? { ...ready, source: 'ollama', modelUsed: config.models[meId] || 'gemma3:4b', latencyMs: Math.round(performance.now() - started) } : ready;
}

/** Small models make words up. These are known to exist: all that is written here, and a few more. */
let known: Set<string> | null = null;
const MORE = 'coincidencia problema contentos preparados tranquilos bonito bonita hermoso hermosa enorme grande pequeño pequeña rápido pronto contratos firmas malvado horrible terrible claro jamás nunca siempre quizá quizás pueblo gente planeta ayer mañana semana ahora entonces también además bastante demasiado mucho mucha muchos muchas poco pocos nada todo todos toda todas algo alguien nadie cada otra otro otros otras amigos amigas vecinos enemigos aliados ayuda ayudar paz guerra miedo calma suerte culpa razón verdad mentira promesa trato acuerdo pacto regalo favor deuda dinero comida cena fiesta música llamada señal antena pantalla sala puerta ventana casa ciudad calle mercado barco carguero cargueros envío bodega motor motores escudo escudos ejército soldados general generales ministro consejo escuela libros mapa mapas plano planos secreto secretos peligro amenaza defensa ataque victoria derrota final principio camino viaje historia recuerdo memoria futuro pasado tiempo hora minuto momento noche días años siglos veces'.split(' ');
function exists(word: string): boolean {
  known ??= words([GREETINGS, EVE_WORDS, EVE_BYES, FIRST_WORDS, SMALL_TALK, SCRIPTS, FAREWELLS, HANG_UPS, RECALLS.map((r) => r.talk), SEGUES, OPENERS, REPLIES, WORRIES, MORE].map((x) => JSON.stringify(x)).join(' ').replace(/\\n/g, ' '));
  return known.has(word);
}
/** Who talks to whom: a slip there turns the sentence around. */
const people = (t: string) => (t.toLowerCase().match(/(?<!\p{L})(os|nos|me|te|le|les|lo|los|vosotr[oa]s|nosotr[oa]s|vuestr[oa]s?|nuestr[oa]s?)(?!\p{L})/gu) ?? []).sort().join();

/** Whether it still says the same, no more and no less, and says it instead of telling it. */
function faithful(own: string, ready: string): boolean {
  const size = (t: string) => t.split(/\s+/).length;
  const sentences = (t: string) => t.split(/[.!?]+(?:\s|$)/).filter(Boolean).length;
  const marks = (t: string) => t.replace(/[^¿?]/g, '');
  return (
    // A word or two of their own: beyond that, small models end up saying something else
    echo(own, ready) >= 0.62 &&
    sentences(own) === sentences(ready) &&
    !/[«»"]|^…|[,.]\s*[,.]|ii/.test(own.replace(/\.{3}/g, '…')) &&
    size(own) <= size(ready) + 3 &&
    size(own) >= size(ready) * 0.55 &&
    marks(own) === marks(ready) &&
    people(own) === people(ready) &&
    [...words(own)].every((x) => words(ready).has(x) || exists(x)) &&
    /\bno\b/i.test(own) === /\bno\b/i.test(ready) &&
    !echoesThePrompt(own) &&
    !/\b(usted|ustedes|pensamiento|postura|ánimo|mensaje|json|tono|respondo|preguntamos|añado)\b|[*{}]/iu.test(own) &&
    own.includes(':') === ready.includes(':') &&
    !/[a-záéíóúñ][.!?]\s+[a-záéíóúñ]/.test(own)
  );
}

async function inTheirWords(s: SimulationSnapshot, council: Council, me: Civilization, other: Civilization, ready: CouncilLine, config: OllamaConfig, heat: number): Promise<Pick<CouncilLine, 'message'> | null> {
  const talk = script(s, council, 3);
  const prompt = `${talk ? `Lo último que se ha dicho:\n${talk}\n\n` : ''}Ahora te toca hablar a ti, ${me.shortName}, y estás ${ready.mood === 'burlon' ? 'de guasa' : ready.mood}. Vas a decir: «${ready.message}»
Dilo a tu manera: cambia una o dos palabras para que suene a ti, pero con el mismo significado, la misma intención y más o menos la misma longitud. No añadas ideas nuevas, no expliques nada y no describas tu voz. Español de España, tratándolos de «vosotros».

Responde solo con este JSON: {"dices": "…"}`;
  try {
    const answer = await ask(config, config.models[me.id] || 'gemma3:4b', whoIs(me, other), prompt, heat, 90);
    const text = (v: unknown) => (typeof v === 'string' ? v.replace(/^["«\s]+|["»\s]+$/g, '').trim() : '');
    const message = tidy(text(answer.dices), me, other);
    if (!message || spoiled(message, council) || !faithful(message, ready.message)) return null;
    // The thought was written for this very line, and stays as it is
    return { message };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ What comes of it

const ALONE: Partial<Record<CouncilView, string>> = {
  prepararse: 'quiere prepararse',
  unirse: 'quiere luchar juntas',
  negar: 'no se lo cree',
  esconderse: 'prefiere esconderse',
  confiar: 'cree que las cuidas',
  desconfiar: 'no se fía de ti',
  temer: 'te tiene miedo',
  buscar: 'quiere encontrarte',
};
const BOTH: Partial<Record<CouncilView, string>> = {
  prepararse: 'Las dos se lo toman en serio.',
  unirse: 'Quieren plantarle cara juntas.',
  negar: 'Ninguna de las dos se lo cree.',
  esconderse: 'Las dos prefieren esconderse y que le toque a la otra.',
  confiar: 'Las dos creen que las cuidas.',
  desconfiar: 'Ninguna de las dos se fía de ti.',
  temer: 'Las dos te tienen miedo.',
  buscar: 'Van a buscarte juntas.',
};

function weigh(h: Hands, line: CouncilLine, me: Civilization, other: Civilization, k: number): void {
  // One listens more to whom one does not hate
  const ear = k * clamp(1.15 - hostilityBetween(me, other) * 1.3, 0.15);
  switch (line.view) {
    case 'prepararse':
      h.will(me, 0.04 * k);
      h.will(other, 0.034 * ear);
      break;
    case 'unirse':
      h.will(me, 0.024 * k);
      h.will(other, 0.018 * ear);
      h.strain(me, other, -0.045 * k);
      break;
    case 'negar':
      h.will(me, -0.034 * k);
      h.will(other, -0.026 * ear);
      break;
    case 'esconderse':
      h.will(me, -0.028 * k);
      h.strain(me, other, 0.022 * k);
      break;
    case 'confiar':
      h.trust(me, 0.06 * k);
      h.trust(other, 0.05 * ear);
      h.will(me, 0.01 * k);
      break;
    case 'desconfiar':
      h.trust(me, -0.05 * k);
      h.trust(other, -0.04 * ear);
      h.expose(me, 0.012 * k);
      break;
    case 'temer':
      h.trust(me, -0.07 * k);
      h.trust(other, -0.05 * ear);
      h.expose(me, 0.02 * k);
      break;
    case 'buscar':
      // They put together what each of them knew
      h.expose(me, 0.055 * k);
      h.expose(other, 0.05 * ear);
      break;
  }
}

/** The night before, nobody signs anything. They only sleep a little better. */
export function closeEve(w: GuardianWorld, call: Council): Council {
  const s = w.state;
  const [a, b] = [s.civilizations[call.a], s.civilizations[call.b]];
  const c = Object.values(s.civilizations).find((x) => x !== a && x !== b && !x.defeated) ?? a;
  const before = picture(s);
  const h = makeHands(w, THREATS[s.guardian!.threat], a, b, c);
  h.will(a, 0.05);
  h.will(b, 0.05);
  h.strain(a, b, -0.12);
  const verdict = 'Mañana pelearán. Esta noche, al menos, no están solas.';
  w.log('contacto', `${a.shortName} y ${b.shortName} pasan la última noche al teléfono`, verdict, { civId: a.id });
  return { ...call, speaking: undefined, done: true, verdict, changes: compare(s, before, 0) };
}

/** How a call ends when the last word was the person's and nobody noticed. */
const SWAYED: Partial<Record<WhisperKind, string>> = {
  valor: 'Cuelgan convencidas de que viene de verdad.',
  calma: 'Cuelgan más amigas de lo que empezaron.',
  amigo: 'Se quedan mirando al cielo, pero sin miedo.',
  nadie: 'Deciden que ahí arriba no hay nadie.',
};

/** `earlier` is how things were before the person whispered, so everything is counted once. */
export function closeCouncil(w: GuardianWorld, council: Council, earlier?: Picture): Council {
  const s = w.state;
  const a = s.civilizations[council.a];
  const b = s.civilizations[council.b];
  const c = Object.values(s.civilizations).find((x) => x !== a && x !== b && !x.defeated) ?? a;
  const held = council.lines.filter((l) => l.view in ALONE);
  // What each one has defended most; if it is even, the last thing they said
  const last = (civ: Civilization) => {
    const own = held.filter((l) => l.civId === civ.id);
    const times = (l: CouncilLine) => own.filter((x) => x.view === l.view).length;
    return [...own].reverse().sort((x, y) => times(y) - times(x))[0] as CouncilLine | undefined;
  };
  const [la, lb] = [last(a), last(b)];
  if (council.about === 'libre' || !s.guardian || !la || !lb || a.defeated || b.defeated) return { ...council, speaking: undefined, done: true };

  const before = earlier ?? picture(s);
  const h = makeHands(w, THREATS[s.guardian!.threat], a, b, c);
  const swayed = council.whisper && !council.whisper.noticed ? SWAYED[council.whisper.kind] : undefined;
  // A long call does not weigh more than a short one
  const share = (5.5 / Math.max(4, held.length)) * (swayed ? 0.4 : 1);
  held.forEach((line, i) => {
    const me = s.civilizations[line.civId];
    // What is said at the end is what stays
    weigh(h, line, me, me === a ? b : a, (i < held.length - 2 ? 0.8 : 1.15) * share);
  });
  if (la.view === 'unirse' && lb.view === 'unirse' && !areAllies(a, b) && hostilityBetween(a, b) < 0.34) h.ally(a, b);
  const allied = newAllies(s, before);
  const verdict = allied
    ? 'Se dan la mano: lucharán juntas.'
    : swayed ?? (la.view === lb.view
      ? BOTH[la.view]!
      : `${a.shortName} ${ALONE[la.view]}; ${b.shortName} ${ALONE[lb.view]}.`);
  const title = `${a.shortName} y ${b.shortName} hablan ${council.about === 'amenaza' ? THREATS[s.guardian!.threat].of : 'de ti'}`;
  w.log('contacto', title, verdict, { civId: a.id });
  return { ...council, speaking: undefined, done: true, verdict, changes: compare(s, before, 0), allied };
}
