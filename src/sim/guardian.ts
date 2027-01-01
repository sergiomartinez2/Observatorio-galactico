import { CIV_IDS, LY_PER_UNIT } from './constants';
import { stageProgress } from './history';
import {
  ACTIONS,
  areAllies,
  CARDS,
  hostilityBetween,
  makeHands,
  shotInFlight,
  THREATS,
  type GuardianWorld,
  type Hands,
} from './guardianCards';
import type {
  BattleResult,
  CivId,
  Civilization,
  Difficulty,
  GameResult,
  Guardian,
  GuardianChange,
  GuardianOutcome,
  GuardianResult,
  PowerId,
  SimulationSnapshot,
  ThreatId,
} from '../types/simulation';

/*
 * The guardian game: something is coming, and the person has a few centuries and little energy to
 * get three civilizations ready that would rather fight each other. It sits on top of the
 * simulation, which goes on as always; here is only what makes it possible to win or lose.
 */

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));
const living = (s: SimulationSnapshot) => CIV_IDS.map((id) => s.civilizations[id]).filter((c) => !c.defeated);
const pickOne = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

export const GAME_YEARS = 3200;
/** Years per second while nothing happens, and when the person wants to get to the next thing. */
export const PACE = 18;
export const FAST = 50;

export const DIFFICULTIES: Record<Difficulty, { name: string; what: string; need: number; years: number; points: number }> = {
  tranquila: { name: 'Tranquila', what: 'Para conocer el juego. Minijuegos con margen de sobra.', need: 86, years: 52, points: 1 },
  normal: { name: 'Normal', what: 'Tendrás que elegir a quién ayudas, y afinar.', need: 108, years: 62, points: 1.5 },
  dificil: { name: 'Difícil', what: 'Menos vidas, menos tiempo y poca energía.', need: 120, years: 74, points: 2.2 },
};

// ------------------------------------------------------------------ Powers

export interface PowerDef {
  name: string;
  what: string;
  cost: number;
  /** Two civilizations instead of one. */
  pair?: boolean;
  run: (h: Hands) => { title: string; detail: string };
}

export const POWERS: Record<PowerId, PowerDef> = {
  vision: {
    name: 'Visión',
    what: 'Les enseñas lo que viene. Se preparan más, y sospechan de ti.',
    cost: 2,
    run: (h) => {
      h.will(h.a, h.g.stance[h.a.id] === 'pacto' ? 0.3 : 0.22);
      h.expose(h.a, 0.13);
      h.w.flash(h.a, 'milagro');
      return { title: `${h.a.shortName} sueña con el final`, detail: 'Toda una ciudad se despierta a la misma hora y se pone a trabajar sin decir nada.' };
    },
  },
  calma: {
    name: 'Calma',
    what: 'Enfrías el odio entre dos. Si ya se llevan bien, se alían.',
    cost: 2,
    pair: true,
    run: (h) => {
      h.expose(h.a, 0.06);
      h.expose(h.b, 0.06);
      if (hostilityBetween(h.a, h.b) < 0.33) {
        h.ally(h.a, h.b);
        return { title: `${h.a.shortName} y ${h.b.shortName}, aliadas`, detail: 'Solo les faltaba una excusa para decirlo en voz alta.' };
      }
      h.strain(h.a, h.b, -0.32);
      return { title: `${h.a.shortName} y ${h.b.shortName} bajan la voz`, detail: 'Un mensaje viejo y amable aparece en el momento justo. Nadie recuerda haberlo mandado.' };
    },
  },
  escudo: {
    name: 'Escudo',
    what: 'El próximo ataque contra una civilización no le hará nada.',
    cost: 3,
    run: (h) => {
      h.g.shields[h.a.id] = true;
      h.expose(h.a, 0.04);
      h.w.flash(h.a, 'defensa');
      return { title: `Un escudo sobre ${h.a.shortName}`, detail: 'No se ve ni se nota. Estará ahí cuando haga falta.' };
    },
  },
  impulso: {
    name: 'Inspiración',
    what: 'Una gran idea. Su tecnología avanza de golpe.',
    cost: 3,
    run: (h) => {
      h.tech(h.a, 0.42);
      h.expose(h.a, 0.09);
      h.trust(h.a, 0.05);
      return { title: `Una gran idea en ${h.a.shortName}`, detail: 'Alguien se levanta de la mesa a mitad de la cena y no vuelve hasta tres años después, con la solución.' };
    },
  },
  riqueza: {
    name: 'Abundancia',
    what: 'Mundos ricos al alcance. Crece y se arma más deprisa.',
    cost: 3,
    run: (h) => {
      h.a.minerals = (h.a.minerals ?? 0) + 300;
      h.a.energy = (h.a.energy ?? 0) + 200;
      h.army(h.a, 0.2);
      h.w.giveWorld(h.a);
      h.w.giveWorld(h.a);
      h.w.giveWorld(h.a);
      h.trust(h.a, 0.1);
      h.expose(h.a, 0.07);
      return { title: `Buenos tiempos en ${h.a.shortName}`, detail: 'Cada nave que mandan encuentra algo. Los capitanes empiezan a presumir de olfato.' };
    },
  },
  velo: {
    name: 'Velo',
    what: 'Borras tu rastro. Una civilización deja de sospechar.',
    cost: 2,
    run: (h) => {
      h.expose(h.a, -0.42);
      return { title: `En ${h.a.shortName} se pierden los archivos`, detail: 'Un incendio pequeño, sin heridos, justo en la sala donde guardaban las casualidades.' };
    },
  },
  castigo: {
    name: 'Castigo',
    what: 'Debilitas a una. Las demás se tranquilizan, y ella te temerá.',
    cost: 2,
    run: (h) => {
      h.army(h.a, -0.14);
      h.trust(h.a, -0.2);
      h.expose(h.a, 0.14);
      for (const o of h.all) if (o !== h.a) h.strain(h.a, o, -0.3);
      if (h.g.stance[h.a.id] === 'caza') h.stance(h.a, null);
      h.w.flash(h.a, 'asteroide');
      return { title: `El cielo castiga a ${h.a.shortName}`, detail: 'Se les acaban las ganas de amenazar a nadie durante una buena temporada.' };
    },
  },
  puente: {
    name: 'Puente',
    what: 'Un atajo entre dos capitales. Se ayudarán mucho mejor.',
    cost: 4,
    pair: true,
    run: (h) => {
      const made = h.w.bridge(h.a, h.b);
      h.strain(h.a, h.b, -0.22);
      h.tech(h.a, 0.12);
      h.tech(h.b, 0.12);
      if (made) h.g.bonus += 3;
      h.expose(h.a, 0.12);
      h.expose(h.b, 0.12);
      return { title: `Un puente entre ${h.a.shortName} y ${h.b.shortName}`, detail: 'Se tarda menos en ir de una capital a otra que en cruzar cualquiera de las dos.' };
    },
  },
};

const ALWAYS: PowerId[] = ['vision', 'calma'];
const DRAWN: PowerId[] = ['escudo', 'impulso', 'riqueza', 'velo', 'castigo', 'puente'];

export function powerCost(g: Guardian, power: PowerId, target?: CivId): number {
  return POWERS[power].cost + (target && g.stance[target] === 'caza' ? 1 : 0);
}

// ------------------------------------------------------------------ How ready they are

export interface Assessment {
  /** Out of what is needed: what would be stopped if it arrived today. */
  defence: number;
  civs: Record<CivId, { strength: number; will: number; gives: number }>;
  /** 1 is the usual; more when they help each other. */
  union: number;
}

/** What a civilization is expected to have at the end of a good game. */
const FULL = { army: 11000, worlds: 46, level: 4.6 };

export function assess(s: SimulationSnapshot): Assessment {
  const g = s.guardian!;
  const { weights, union: unionMatters } = THREATS[g.threat];
  const civs = {} as Assessment['civs'];
  let sum = 0;
  for (const id of CIV_IDS) {
    const c = s.civilizations[id];
    const part = (n: number, full: number) => Math.min(1.15, n / full);
    const strength = c.defeated
      ? 0
      : weights.army * part(c.military, FULL.army) +
        weights.tech * part(c.phase - 1 + stageProgress(c), FULL.level) +
        weights.worlds * part(c.inhabitedSystemIds.length, FULL.worlds);
    const will = c.defeated ? 0 : g.will[id];
    const gives = strength * (0.12 + 0.88 * will) * 37;
    civs[id] = { strength, will, gives };
    sum += gives;
  }
  let pairs = 0;
  const left = living(s);
  for (let i = 0; i < left.length; i++) {
    for (let j = i + 1; j < left.length; j++) {
      const h = hostilityBetween(left[i], left[j]);
      pairs += areAllies(left[i], left[j]) ? 0.1 : h < 0.35 ? 0.03 : h > 0.6 ? -0.08 : -0.02;
    }
  }
  const union = 1 + pairs * unionMatters;
  return { defence: sum * union + g.bonus, civs, union };
}

/** The one thing that would help most right now, in plain words. */
export function advice(s: SimulationSnapshot): string {
  const g = s.guardian!;
  const left = living(s);
  const now = assess(s);
  const sleepy = [...left].sort((a, b) => g.will[a.id] - g.will[b.id])[0];
  const hunters = left.find((c) => g.stance[c.id] === 'caza');
  if (hunters) return `${hunters.shortName} te está cazando y te quita fuerzas. Gánatela o párala.`;
  for (const a of left) for (const b of left) {
    if (a.id < b.id && hostilityBetween(a, b) > 0.6) return `${a.shortName} y ${b.shortName} no se soportan. Separadas valen mucho menos.`;
  }
  if (sleepy && g.will[sleepy.id] < 0.35) return `${sleepy.shortName} casi no se está preparando. Hazle ver lo que viene.`;
  if (now.defence >= g.need) return 'Vais bien. Guarda energía: el último siglo es el más difícil.';
  const weak = [...left].sort((a, b) => now.civs[a.id].strength - now.civs[b.id].strength)[0];
  if (weak && now.civs[weak.id].strength < 0.5) return `${weak.shortName} es la más débil. Necesita crecer.`;
  return 'Faltan alianzas: juntas resisten más que por separado.';
}

// ------------------------------------------------------------------ The game

export interface GuardianOptions {
  difficulty: Difficulty;
  threat?: ThreatId;
}

/** They begin knowing of each other, so there is something to play with from the first minute. */
function introduce(w: GuardianWorld): void {
  const civs = living(w.state);
  for (const one of civs) {
    for (const two of civs) {
      if (one === two || one.knownContacts[two.id]) continue;
      const from = w.star(one.homeSystemId);
      const to = w.star(two.homeSystemId);
      if (!from || !to) continue;
      one.knownContacts[two.id] = {
        targetCivId: two.id,
        firstDetectedYear: w.state.year,
        lastKnownX: to.x,
        lastKnownY: to.y,
        method: 'espectroscopia',
        confidence: 0.85,
        lightDelayYears: Math.hypot(to.x - from.x, to.y - from.y) * LY_PER_UNIT,
        hostility: 0.35 + Math.random() * 0.15,
        affinity: 0,
      };
    }
  }
}

export function beginGuardian(w: GuardianWorld, { difficulty, threat }: GuardianOptions): Guardian {
  const s = w.state;
  introduce(w);
  // The three pairs start differently, so every game has its own problem
  const moods = [0.62, 0.42, 0.24].sort(() => Math.random() - 0.5);
  [['aethel', 'kryll'], ['kryll', 'vesper'], ['aethel', 'vesper']].forEach(([x, y], i) => {
    for (const [one, two] of [[x, y], [y, x]] as Array<[CivId, CivId]>) {
      const k = s.civilizations[one].knownContacts[two];
      if (!k) continue;
      k.hostility = moods[i];
      k.affinity = 0.3 - moods[i];
      k.activePact = moods[i] < 0.35 ? 'no_agresion' : 'ninguno';
    }
    w.syncRelations(s.civilizations[x as CivId], s.civilizations[y as CivId]);
  });
  const drawn = [...DRAWN].sort(() => Math.random() - 0.5).slice(0, 3);
  const start = s.year;
  s.observer = { trust: {}, decisions: 0 };
  const g: Guardian = {
    threat: threat ?? pickOne(Object.keys(THREATS) as ThreatId[]),
    difficulty,
    startYear: start,
    arrival: start + GAME_YEARS,
    need: DIFFICULTIES[difficulty].need,
    energy: 6,
    maxEnergy: 10,
    powers: [...ALWAYS, ...drawn],
    will: { aethel: 0.12, kryll: 0.12, vesper: 0.12 },
    exposure: { aethel: 0, kryll: 0, vesper: 0 },
    stance: {},
    shields: {},
    bonus: 0,
    card: null,
    nextCard: start + 30,
    lastYear: start,
    seen: [],
    times: {},
    shots: [],
    echoes: [],
    regrets: [],
    deeds: [],
    raids: 0,
    offered: false,
    phase: 'jugando',
  };
  s.guardian = g;
  return g;
}

const MIN_GAP = 46;
const RAIDS = [0.3, 0.56, 0.8];

function others(civs: Civilization[], chosen: Civilization[]): Civilization[] {
  const rest = civs.filter((c) => !chosen.includes(c)).sort(() => Math.random() - 0.5);
  const full = [...chosen, ...rest];
  while (full.length < 3) full.push(full[0]);
  return full;
}

function deal(w: GuardianWorld, kind: string, chosen: Civilization[], extra: { refId?: string; because?: string } = {}): void {
  const s = w.state;
  const g = s.guardian!;
  const [a, b, c] = others(living(s), chosen);
  const def = CARDS[kind];
  // The text of some cards looks at the card itself
  g.card = {
    id: `carta-${Math.round(s.year)}-${kind}`,
    kind,
    year: s.year,
    civId: a.id,
    otherId: b.id,
    thirdId: c.id,
    refId: extra.refId,
    because: extra.because,
    title: '',
    text: '',
    options: [],
  };
  const h = makeHands(w, THREATS[g.threat], a, b, c);
  g.card.title = def.title(h);
  g.card.text = def.text(h);
  g.card.options = def.options(h).map(({ id, label, hint, cost = 0, game }) => ({ id, label, hint, cost, game }));
  g.seen = [kind, ...g.seen].slice(0, 14);
  g.times[kind] = (g.times[kind] ?? 0) + 1;
  s.speed = 0;
}

function dealNext(w: GuardianWorld): boolean {
  const s = w.state;
  const g = s.guardian!;
  const civs = living(s);
  if (s.year < g.nextCard - 1000 || s.year - (g.lastCard ?? -999) < MIN_GAP) return false;

  const echo = g.echoes.findIndex((e) => e.year <= s.year);
  if (echo >= 0) {
    const [e] = g.echoes.splice(echo, 1);
    const a = s.civilizations[e.civId];
    const b = s.civilizations[e.otherId];
    if (a.defeated || (b.defeated && (CARDS[e.kind].needs ?? 1) > 1)) return false;
    deal(w, e.kind, b.defeated || a === b ? [a] : [a, b], { because: e.because });
    return true;
  }

  const shot = shotInFlight(w);
  if (shot && s.year - (g.lastShot ?? -999) > 850 && !shot.victim.defeated) {
    g.lastShot = s.year;
    g.shots.push(shot.v.id);
    deal(w, 'proyectil', [shot.victim, shot.attacker], { refId: shot.v.id });
    return true;
  }

  const progress = (s.year - g.startYear) / (g.arrival - g.startYear);
  if (g.raids < RAIDS.length && progress >= RAIDS[g.raids]) {
    g.raids++;
    const target = pickOne(civs);
    if (g.shields[target.id]) {
      delete g.shields[target.id];
      w.flash(target, 'defensa');
      g.news = { title: `Tu escudo salva a ${target.shortName}`, detail: `${THREATS[g.threat].name} ha atacado y no ha encontrado por dónde entrar.`, changes: [] };
      w.log('intervencion', g.news.title, g.news.detail, { civId: target.id });
      g.lastCard = s.year;
      return false;
    }
    deal(w, 'avanzadilla', [target]);
    return true;
  }
  if (!g.offered && progress >= 0.44 && civs.length === 3) {
    g.offered = true;
    const weakest = [...civs].sort((a, b) => assess(s).civs[a.id].strength - assess(s).civs[b.id].strength)[0];
    deal(w, 'trato', [weakest]);
    return true;
  }
  const found = civs.find((c) => g.exposure[c.id] >= 0.46 && !g.stance[c.id] && s.year - (g.foundAt?.[c.id] ?? -999) > 350);
  if (found) {
    (g.foundAt ??= {})[found.id] = s.year;
    deal(w, 'descubierto', [found]);
    return true;
  }
  if (s.year < g.nextCard) return false;

  // After a couple of decisions, something to do with the hands
  const idle = g.sinceGame ?? 0;
  if (idle >= 2 || (idle === 1 && Math.random() < 0.88)) {
    const ready = ACTIONS.filter((k) => !g.seen.slice(0, 6).includes(k) && civs.length >= (CARDS[k].needs ?? 1))
      .map((kind) => ({ kind, chosen: CARDS[kind].cast ? CARDS[kind].cast!(s, g, civs) : [pickOne(civs)], times: g.times[kind] ?? 0 }))
      .filter((a): a is { kind: string; chosen: Civilization[]; times: number } => a.chosen !== null)
      .sort((a, b) => a.times - b.times + (Math.random() - 0.5) * 0.9);
    if (ready.length > 0) {
      deal(w, ready[0].kind, ready[0].chosen);
      return true;
    }
  }

  const fitting: Array<{ kind: string; weight: number; chosen: Civilization[] }> = [];
  for (const [kind, def] of Object.entries(CARDS)) {
    if (def.weight === 0 || g.seen.includes(kind) || civs.length < (def.needs ?? 1)) continue;
    const chosen = def.cast ? def.cast(s, g, civs) : [pickOne(civs)];
    if (chosen) fitting.push({ kind, weight: def.weight * 0.3 ** (g.times[kind] ?? 0), chosen });
  }
  if (fitting.length === 0) {
    g.seen = g.seen.slice(0, 5);
    return false;
  }
  let at = Math.random() * fitting.reduce((sum, f) => sum + f.weight, 0);
  const next = fitting.find((f) => (at -= f.weight) <= 0) ?? fitting[0];
  deal(w, next.kind, next.chosen);
  return true;
}

/** Called after every step of the simulation. */
export function stepGuardian(w: GuardianWorld): void {
  const s = w.state;
  const g = s.guardian!;
  if (g.phase !== 'jugando') return;
  const years = Math.max(0, s.year - g.lastYear);
  g.lastYear = s.year;

  const civs = living(s);
  let regen = 1;
  for (const c of civs) {
    if (g.stance[c.id] === 'culto') regen += 0.18;
    if (g.stance[c.id] === 'caza') regen -= 0.22;
  }
  g.energy = clamp(g.energy + (years / DIFFICULTIES[g.difficulty].years) * Math.max(0.3, regen), 0, g.maxEnergy);
  // A war between them goes on by itself; its blows are news
  const blow = s.strikes?.find((k) => k.attackerId && (k.kind === 'impacto' || k.kind === 'defensa'));
  if (blow && blow.id !== g.lastStrike) {
    g.lastStrike = blow.id;
    if (blow.year > g.startYear + 1 && !g.news) {
      const place = w.star(blow.systemId)?.catalogName ?? 'un mundo';
      const by = s.civilizations[blow.attackerId!].shortName;
      const to = blow.defenderId ? s.civilizations[blow.defenderId].shortName : 'nadie';
      g.news =
        blow.kind === 'impacto'
          ? { title: `${by} destruye ${place}`, detail: `${to} pierde un mundo y jura que no lo olvidará.`, changes: [] }
          : { title: `${to} para un ataque de ${by}`, detail: `El proyectil se rompe en el cielo de ${place}.`, changes: [] };
    }
  }

  const near = s.year > g.arrival - GAME_YEARS * 0.2;
  for (const c of civs) {
    g.exposure[c.id] = clamp(g.exposure[c.id] - years * 0.00026);
    // Nobody stays worried for ever; when it can be seen with the naked eye, everybody does
    const calm = g.stance[c.id] === 'pacto' ? 0 : 0.00018;
    g.will[c.id] = clamp(g.will[c.id] + years * (near ? 0.00022 : g.will[c.id] > 0.2 ? -calm : 0), 0.02);
  }

  if (civs.length === 0) {
    finish(w, 'resistir');
    return;
  }
  if (s.year >= g.arrival) {
    g.card = null;
    g.phase = 'final';
    s.speed = 0;
    return;
  }
  if (!g.card) dealNext(w);
}

// ------------------------------------------------------------------ What the person does

export interface Picture {
  defence: number;
  energy: number;
  arrival: number;
  need: number;
  civs: Record<CivId, { will: number; trust: number; exposure: number; worlds: number; gone: boolean }>;
  allies: string[];
  hostility: number[];
}

const PAIRS: Array<[CivId, CivId]> = [['aethel', 'kryll'], ['kryll', 'vesper'], ['aethel', 'vesper']];

export function picture(s: SimulationSnapshot): Picture {
  const g = s.guardian!;
  return {
    defence: assess(s).defence,
    energy: g.energy,
    arrival: g.arrival,
    need: g.need,
    civs: Object.fromEntries(
      CIV_IDS.map((id) => [
        id,
        {
          will: g.will[id],
          trust: s.observer?.trust[id] ?? 0,
          exposure: g.exposure[id],
          worlds: s.civilizations[id].inhabitedSystemIds.length,
          gone: s.civilizations[id].defeated,
        },
      ])
    ) as Picture['civs'],
    allies: PAIRS.filter(([x, y]) => areAllies(s.civilizations[x], s.civilizations[y])).map((p) => p.join()),
    hostility: PAIRS.map(([x, y]) => hostilityBetween(s.civilizations[x], s.civilizations[y])),
  };
}

/** What has really changed, so nothing that matters goes unnoticed and nothing is made up. */
export function compare(s: SimulationSnapshot, before: Picture, spent: number): GuardianChange[] {
  const after = picture(s);
  const list: GuardianChange[] = [];
  const add = (text: string, good: boolean) => list.push({ text, good });
  const d = Math.round(after.defence) - Math.round(before.defence);
  if (d !== 0) add(`Defensa ${d > 0 ? '+' : '−'}${Math.abs(d)}`, d > 0);
  if (after.need < before.need - 0.5) add(`Ahora basta con ${Math.round(after.need)} de defensa`, true);
  const e = Math.round(after.energy - before.energy + spent);
  if (e !== 0) add(`Energía ${e > 0 ? '+' : '−'}${Math.abs(e)}`, e > 0);
  const t = Math.round(after.arrival - before.arrival);
  if (Math.abs(t) > 5) add(`Llega ${Math.abs(t)} años ${t > 0 ? 'después' : 'antes'}`, t > 0);
  for (const id of CIV_IDS) {
    const name = s.civilizations[id].shortName;
    const [x, y] = [before.civs[id], after.civs[id]];
    if (y.gone && !x.gone) {
      add(`${name} ha desaparecido`, false);
      continue;
    }
    if (y.worlds !== x.worlds) {
      const n = Math.abs(y.worlds - x.worlds);
      add(`${name} ${y.worlds > x.worlds ? 'gana' : 'pierde'} ${n} ${n === 1 ? 'mundo' : 'mundos'}`, y.worlds > x.worlds);
    }
    if (Math.abs(y.will - x.will) > 0.025) add(`${name} se prepara ${y.will > x.will ? 'más' : 'menos'}`, y.will > x.will);
    if (Math.abs(y.trust - x.trust) > 0.04) add(`${name} confía ${y.trust > x.trust ? 'más' : 'menos'} en ti`, y.trust > x.trust);
    if (Math.abs(y.exposure - x.exposure) > 0.05) add(`${name} sospecha ${y.exposure > x.exposure ? 'más' : 'menos'}`, y.exposure < x.exposure);
  }
  for (const [i, [x, y]] of PAIRS.entries()) {
    const key = [x, y].join();
    if (after.civs[x].gone || after.civs[y].gone) continue;
    const names = `${s.civilizations[x].shortName} y ${s.civilizations[y].shortName}`;
    if (after.allies.includes(key) && !before.allies.includes(key)) add(`${names} son aliadas`, true);
    else if (!after.allies.includes(key) && before.allies.includes(key)) add(`${names} ya no son aliadas`, false);
    else if (Math.abs(after.hostility[i] - before.hostility[i]) > 0.045) {
      const better = after.hostility[i] < before.hostility[i];
      add(`${names} se llevan ${better ? 'mejor' : 'peor'}`, better);
    }
  }
  return list;
}

/** Where the minigames start and end in each difficulty. They hardly overlap, so the choice is felt. */
const GAME_LEVELS: Record<Difficulty, [number, number]> = { tranquila: [0, 0.34], normal: [0.38, 0.74], dificil: [0.8, 1.1] };

/** How hard a minigame has to be now: 0 is a stroll, 1 is for steady hands, and beyond it for the brave. */
export function gameLevel(s: SimulationSnapshot): number {
  const g = s.guardian!;
  const gone = clamp((s.year - g.startYear) / (g.arrival - g.startYear));
  const [from, to] = GAME_LEVELS[g.difficulty];
  return from + (to - from) * gone;
}

/** Pairs that are allies now and were not before. */
export function newAllies(s: SimulationSnapshot, before: Picture): [CivId, CivId] | undefined {
  return PAIRS.find(([x, y]) => !before.allies.includes([x, y].join()) && areAllies(s.civilizations[x], s.civilizations[y]));
}

export function answerCard(w: GuardianWorld, optionId: string, played?: GameResult): GuardianOutcome | null {
  const s = w.state;
  const g = s.guardian;
  const card = g?.card;
  if (!g || !card) return null;
  const civ = (id: CivId) => s.civilizations[id];
  const h = makeHands(w, THREATS[g.threat], civ(card.civId), civ(card.otherId), civ(card.thirdId));
  const option = CARDS[card.kind].options(h).find((o) => o.id === optionId);
  if (!option || (option.cost ?? 0) > Math.floor(g.energy + 1e-6)) return null;
  const before = picture(s);
  const spent = option.cost ?? 0;
  g.energy -= spent;
  const skill = option.game ? played?.skill ?? 'bien' : undefined;
  let detail = skill === 'mal' && option.miss ? option.miss(h) : option.run(h, played?.score ?? 0.6);
  if (option.game) {
    g.played = (g.played ?? 0) + 1;
    g.sinceGame = 0;
  } else if (optionId !== 'seguir') g.sinceGame = (g.sinceGame ?? 0) + 1;
  if (skill === 'gran') {
    // So clean that it costs nothing and nobody notices
    g.perfect = (g.perfect ?? 0) + 1;
    h.energy(spent > 0 ? spent : 1);
    h.expose(h.a, -0.08);
    detail += spent > 0 ? ' Te ha salido perfecto: no has gastado nada.' : ' Te ha salido perfecto, y te sientes con más fuerzas.';
  }
  s.observer!.decisions++;
  const changes = compare(s, before, spent);
  g.card = null;
  g.lastCard = s.year;
  g.nextCard = s.year + 112 + Math.random() * 66;
  g.deeds.push({ year: Math.floor(s.year), title: card.title, choice: optionId === 'seguir' ? undefined : option.label });
  w.log('intervencion', card.title, detail, { civId: card.civId });
  const title = optionId === 'seguir' || optionId === 'jugar' ? card.title : option.label;
  return { title, detail, changes, skill, allied: newAllies(s, before) };
}

export function usePower(w: GuardianWorld, power: PowerId, aId: CivId, bId?: CivId): GuardianOutcome | null {
  const s = w.state;
  const g = s.guardian;
  if (!g || g.phase !== 'jugando' || !g.powers.includes(power)) return null;
  const a = s.civilizations[aId];
  const b = s.civilizations[bId ?? aId];
  const cost = powerCost(g, power, aId);
  if (a.defeated || b.defeated || cost > Math.floor(g.energy + 1e-6)) return null;
  if (POWERS[power].pair && a === b) return null;
  const c = living(s).find((x) => x !== a && x !== b) ?? a;
  const before = picture(s);
  g.energy -= cost;
  const { title, detail } = POWERS[power].run(makeHands(w, THREATS[g.threat], a, b, c));
  const changes = compare(s, before, cost);
  g.deeds.push({ year: Math.floor(s.year), title, choice: undefined });
  w.log('intervencion', title, detail, { civId: aId });
  return { title, detail, changes, allied: newAllies(s, before) };
}

// ------------------------------------------------------------------ The end

export type LastStand = 'resistir' | 'energia' | 'sacrificio';

const PER_ENERGY = 1.6;
const SACRIFICE = 11;

/** What each way of facing the end would give, so the person decides with the numbers in sight. */
export function lastStandValue(s: SimulationSnapshot, how: LastStand): number {
  const g = s.guardian!;
  const base = assess(s).defence;
  if (how === 'resistir') return base;
  return base + Math.floor(g.energy) * PER_ENERGY + (how === 'sacrificio' ? SACRIFICE : 0);
}

const RANKS: Array<[number, string]> = [
  [3600, 'Leyenda de tres cielos'],
  [2600, 'Guardián de las estrellas'],
  [1700, 'Buen guardián'],
  [900, 'Guardián por los pelos'],
  [350, 'Testigo'],
  [0, 'Nadie se acordará'],
];

/** `battle` is how it went when it was played; without it, the numbers decide. */
export function finish(w: GuardianWorld, chosen: LastStand, battle?: BattleResult): GuardianResult {
  const s = w.state;
  const g = s.guardian!;
  const how: LastStand = battle ? (battle.sacrificed ? 'sacrificio' : battle.usedPulses > 0 ? 'energia' : 'resistir') : chosen;
  const defence = lastStandValue(s, battle ? 'resistir' : how);
  const now = assess(s);
  const won = living(s).length > 0 && (battle ? battle.won : defence >= g.need);
  const ratio = battle ? clamp(Math.max(defence / g.need, 1 - battle.enemy)) : clamp(defence / g.need);
  if (battle) g.energy = battle.pulsesLeft;
  const byStrength = living(s).sort((a, b) => now.civs[b.id].gives - now.civs[a.id].gives);
  // Close to the mark, somebody manages to hide
  const saved = won ? byStrength : byStrength.slice(0, ratio > 0.9 ? 2 : ratio > 0.72 ? 1 : 0);
  const ark = g.ark && living(s).find((c) => c.id === g.ark);
  if (ark && !saved.includes(ark)) saved.push(ark);
  const allies = PAIRS.filter(([x, y]) => areAllies(s.civilizations[x], s.civilizations[y])).length;

  for (const c of living(s)) {
    if (!saved.includes(c)) w.loseWorlds(c, 999, 'amenaza');
    else if (!won) w.loseWorlds(c, Math.ceil(c.inhabitedSystemIds.length * 0.7), 'amenaza');
    else w.loseWorlds(c, Math.round(c.inhabitedSystemIds.length * (battle ? (1 - battle.fleet) * 0.3 : clamp(0.28 - (defence / g.need - 1) * 1.2, 0, 0.28))), 'amenaza');
  }

  const parts: GuardianResult['parts'] = [];
  const add = (label: string, points: number) => points !== 0 && parts.push({ label, points: Math.round(points) });
  add(won ? 'Las has salvado' : 'Hasta donde llegasteis', won ? 1000 : ratio * 400);
  add(saved.length === 1 ? 'Una civilización viva' : `${saved.length} civilizaciones vivas`, saved.length * 150);
  if (won && defence > g.need) add('Defensa de sobra', Math.min(40, defence - g.need) * 12);
  if (won && battle) add('Flotas que vuelven a casa', battle.fleet * 400);
  // The worse it looked, the more it is worth
  if (won && battle && defence < g.need) add('Contra todo pronóstico', (1 - defence / g.need) * 900);
  const perfect = g.perfect ?? 0;
  if (perfect) add(perfect === 1 ? 'Una jugada perfecta' : `${perfect} jugadas perfectas`, perfect * 60);
  add(allies === 1 ? 'Una alianza' : `${allies} alianzas`, allies * 100);
  add('Mundos en pie', saved.reduce((sum, c) => sum + c.inhabitedSystemIds.length, 0) * 3);
  if (won && g.energy >= 1 && (battle || how === 'resistir')) add('Energía que te sobra', Math.floor(g.energy) * 25);
  const loved = CIV_IDS.filter((id) => !s.civilizations[id].defeated && (s.observer?.trust[id] ?? 0) > 0.5).length;
  add(loved === 1 ? 'Una te quiere de verdad' : `${loved} te quieren de verdad`, loved * 120);
  const raw = parts.reduce((sum, p) => sum + p.points, 0);
  const times = DIFFICULTIES[g.difficulty].points;
  const score = Math.round(raw * times);

  const result: GuardianResult = {
    won,
    how,
    defence: Math.floor(defence),
    need: Math.round(g.need),
    survivors: saved.map((c) => c.id),
    parts,
    times,
    score,
    rank: RANKS.find(([min]) => score >= min)![1],
  };
  g.result = result;
  g.phase = 'fin';
  g.card = null;
  s.speed = 0;
  const { the, name } = THREATS[g.threat];
  w.log(
    'intervencion',
    won ? `${name} se detiene` : `${name} llega`,
    won
      ? how === 'sacrificio'
        ? 'Alguien se puso delante hasta apagarse. Las que quedan le han puesto su nombre a una estrella.'
        : `Resisten juntas, y ${the} se deshace en silencio.`
      : saved.length > 0
        ? 'Solo queda quien supo esconderse.'
        : 'Después, solo las radios siguen hablando durante un tiempo.',
    { critical: true }
  );
  return result;
}
