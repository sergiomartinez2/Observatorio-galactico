import { CIV_IDS } from './constants';
import { areAllies, hostilityBetween } from './guardianCards';
import { LAST_STAGE, stageProgress, STAGES } from './history';
import type { Challenge, ChallengeKind, Civilization, SimulationSnapshot } from '../types/simulation';

/*
 * Challenges of the free game: something to achieve in the universe as it is right now, with a date
 * and only a few ways to step in. They can be lost, and nobody has to take them.
 */

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const worlds = (c: Civilization) => c.inhabitedSystemIds.length;
const knows = (a: Civilization, b: Civilization) => Boolean(a.knownContacts[b.id]);

/** Each one that knows of another counts once: six in all. */
const contactsIn = (s: SimulationSnapshot): number => CIV_IDS.reduce((n, id) => n + Object.keys(s.civilizations[id].knownContacts).length, 0);

type Draft = Omit<Challenge, 'id' | 'startYear' | 'deadline' | 'moves' | 'kind'> & { years: number; moves?: number };

const pick = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

const MAKERS: Record<ChallengeKind, (s: SimulationSnapshot, civs: Civilization[]) => Draft | null> = {
  alianza(_s, civs) {
    const pairs = civs.flatMap((a, i) => civs.slice(i + 1).map((b) => [a, b] as const)).filter(([a, b]) => knows(a, b) && knows(b, a) && !areAllies(a, b) && hostilityBetween(a, b) > 0.3);
    const two = pick(pairs);
    if (!two) return null;
    const [a, b] = two;
    const h = hostilityBetween(a, b);
    return {
      a: a.id,
      b: b.id,
      title: `Que ${a.shortName} y ${b.shortName} sean aliadas`,
      text: h > 0.6 ? 'Ahora mismo no se pueden ni ver.' : 'Se toleran, y poco más.',
      tip: 'Hazlas hablar desde Mensajes, e impulsa la paz en la que esté más enfadada.',
      stars: h > 0.55 ? 3 : 2,
      from: h,
      goal: 1,
      years: 220,
      moves: h > 0.55 ? 6 : 4,
    };
  },

  contacto(_s, civs) {
    const a = pick(civs.filter((c) => c.phase >= 2 && civs.some((o) => o !== c && !knows(c, o))));
    const b = a && pick(civs.filter((o) => o !== a && !knows(a, o)));
    if (!a || !b) return null;
    return {
      a: a.id,
      b: b.id,
      title: `Que ${a.shortName} descubra a ${b.shortName}`,
      text: 'Lleva toda su historia creyendo que ahí no hay nadie.',
      tip: 'Un agujero de gusano acerca lo que está lejos, y un asteroide obliga a encender los radares.',
      stars: 1,
      from: 0,
      goal: 1,
      years: 90,
      moves: 2,
    };
  },

  trio(_s, civs) {
    const gaps = civs.flatMap((a) => civs.filter((b) => b !== a && !knows(a, b))).length;
    if (civs.length < 3 || gaps < 3 || civs.some((c) => c.phase < 2)) return null;
    return {
      a: civs[0].id,
      title: 'Que las tres se conozcan',
      text: gaps === 6 ? 'Hoy ninguna sabe que existen las demás.' : 'Algunas ya se han visto. Falta que no quede nadie a oscuras.',
      tip: 'Un agujero de gusano presenta a las dos de los extremos. Elige bien los extremos.',
      stars: 2,
      from: 6 - gaps,
      goal: 6,
      years: 160,
      moves: gaps > 4 ? 3 : 2,
    };
  },

  humos(_s, civs) {
    const first = [...civs].sort((x, y) => worlds(y) - worlds(x))[0];
    if (!first || worlds(first) < 9) return null;
    const goal = worlds(first) - 3;
    return {
      a: first.id,
      title: `Que ${first.shortName} se quede en ${goal} mundos`,
      text: `Tiene ${worlds(first)} y cada vez quiere más. Alguien tiene que bajarle los humos.`,
      tip: 'Una supernova borra un mundo del mapa, y daña a los que están cerca. Date prisa: no deja de crecer.',
      stars: 2,
      from: worlds(first),
      goal,
      years: 60,
      moves: 4,
    };
  },

  ciencia(_s, civs) {
    const c = pick(civs.filter((x) => x.phase < LAST_STAGE && stageProgress(x) > 0.15 && stageProgress(x) < 0.85));
    if (!c) return null;
    const left = 1 - stageProgress(c);
    const need = STAGES[(c.phase + 1) as typeof c.phase].worldsToEnter;
    // With so few worlds it would not depend on the person
    if (worlds(c) < need * 0.5) return null;
    return {
      a: c.id,
      title: `Que ${c.shortName} llegue a «${STAGES[(c.phase + 1) as typeof c.phase].name}»`,
      text: worlds(c) < need ? `Necesita más ciencia, y ${need} mundos: tiene ${worlds(c)}.` : 'Ya tiene mundos de sobra. Le falta ciencia.',
      tip: 'Impulsa su ciencia. Las sondas antiguas también ayudan, y las guerras la frenan.',
      stars: left > 0.5 ? 3 : 2,
      from: c.phase,
      goal: c.phase + 1,
      years: Math.round((35 + left * 130) * (c.phase >= 4 ? 1.8 : 1)),
    };
  },

  adelantar(_s, civs) {
    const sorted = [...civs].sort((x, y) => worlds(y) - worlds(x));
    const [first, second] = sorted;
    if (!second || second.phase < 3 || worlds(first) < 4 || worlds(second) === worlds(first) || worlds(second) < worlds(first) * 0.45) return null;
    return {
      a: second.id,
      b: first.id,
      title: `Que ${second.shortName} adelante a ${first.shortName}`,
      text: `En mundos van ${worlds(second)} a ${worlds(first)}.`,
      tip: 'Ayuda a la segunda. O hazle la vida imposible a la primera: una supernova es una supernova.',
      stars: worlds(second) < worlds(first) * 0.75 ? 3 : 2,
      from: worlds(second),
      goal: worlds(first),
      years: 120,
      moves: 4,
    };
  },
};

/** Up to three things worth trying now, from the easiest to the hardest. */
export function offerChallenges(s: SimulationSnapshot): Challenge[] {
  const civs = CIV_IDS.map((id) => s.civilizations[id]).filter((c) => !c.defeated);
  const last = s.challenges?.log[0]?.kind;
  const kinds = (Object.keys(MAKERS) as ChallengeKind[]).sort(() => Math.random() - 0.5);
  // What has just been done goes to the end of the queue
  if (last) kinds.sort((x, y) => Number(x === last) - Number(y === last));
  const list: Challenge[] = [];
  for (const kind of kinds) {
    if (list.length === 3) break;
    const draft = MAKERS[kind](s, civs);
    if (!draft) continue;
    const { years, moves = 3, ...rest } = draft;
    list.push({ ...rest, kind, moves, id: `reto-${kind}-${Math.round(s.year)}`, startYear: s.year, deadline: s.year + years });
  }
  return list.sort((x, y) => x.stars - y.stars);
}

/** How it is going, from 0 to 1, and in a few words. */
export function challengeProgress(s: SimulationSnapshot, c: Challenge): { done: number; text: string } {
  const a = s.civilizations[c.a];
  const b = c.b ? s.civilizations[c.b] : undefined;
  switch (c.kind) {
    case 'alianza': {
      const h = hostilityBetween(a, b!);
      return { done: areAllies(a, b!) ? 1 : clamp((0.95 - h) / 0.95) * 0.9, text: h > 0.66 ? 'Se odian' : h > 0.5 ? 'Se llevan mal' : h > 0.32 ? 'Se toleran' : 'Se llevan bien' };
    }
    case 'contacto':
      return { done: knows(a, b!) ? 1 : 0, text: 'Aún no sabe nada' };
    case 'trio': {
      const met = contactsIn(s);
      return { done: met / 6, text: met === 6 ? 'Ya se conocen todas' : `${met} de 6 descubrimientos` };
    }
    case 'humos':
      return { done: clamp((c.from - worlds(a)) / (c.from - c.goal)), text: `${worlds(a)} mundos, y han de ser ${c.goal}` };
    case 'ciencia': {
      const need = STAGES[c.goal as typeof a.phase].worldsToEnter;
      const tech = clamp(stageProgress(a));
      const short = Math.max(0, need - worlds(a));
      return {
        done: a.phase >= c.goal ? 1 : Math.min(tech, clamp(worlds(a) / Math.max(1, need))),
        text: `Ciencia al ${Math.round(tech * 100)} %${short > 0 ? `, y le ${short === 1 ? 'falta 1 mundo' : `faltan ${short} mundos`}` : ''}`,
      };
    }
    case 'adelantar':
      return { done: clamp(worlds(a) / Math.max(1, worlds(b!) + 1)), text: `${worlds(a)} a ${worlds(b!)} mundos` };
  }
}

/** Whether it is over, and how. */
export function judgeChallenge(s: SimulationSnapshot, c: Challenge): 'ganado' | 'perdido' | null {
  const a = s.civilizations[c.a];
  const b = c.b ? s.civilizations[c.b] : undefined;
  const late = s.year >= c.deadline;
  switch (c.kind) {
    case 'alianza':
      if (areAllies(a, b!)) return 'ganado';
      break;
    case 'contacto':
      if (knows(a, b!)) return 'ganado';
      break;
    case 'trio':
      if (contactsIn(s) === 6) return 'ganado';
      break;
    case 'humos':
      if (worlds(a) <= c.goal) return 'ganado';
      break;
    case 'ciencia':
      if (a.phase >= c.goal) return 'ganado';
      break;
    case 'adelantar':
      if (worlds(a) > worlds(b!)) return 'ganado';
      break;
  }
  return late || a.defeated || (b?.defeated && c.kind === 'alianza') ? 'perdido' : null;
}

const RANKS: Array<[stars: number, name: string]> = [
  [0, 'Mirón'],
  [3, 'Aprendiz de las estrellas'],
  [8, 'Buena estrella'],
  [16, 'Mano invisible'],
  [30, 'Arquitecto de historias'],
  [50, 'Leyenda del cielo'],
];

/** What the person is by now, and how many stars are missing for the next. */
export function rankOf(stars: number): { name: string; next?: { name: string; missing: number } } {
  const i = RANKS.reduce((at, [need], k) => (stars >= need ? k : at), 0);
  const next = RANKS[i + 1];
  return { name: RANKS[i][1], next: next && { name: next[1], missing: next[0] - stars } };
}
