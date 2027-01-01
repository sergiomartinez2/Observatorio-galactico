import { CIV_IDS, LY_PER_UNIT } from './constants';
import { shiftTechnology } from './history';
import type { DilemmaWorld } from './dilemmas';
import type { CivId, Civilization, GameKind, Guardian, GuardianStance, SimulationSnapshot, StrikeKind, ThreatId } from '../types/simulation';

/*
 * What can happen in a guardian game. Every card comes with a price: what helps one side hurts
 * another, and some answers come back centuries later as an echo.
 */

export interface GuardianWorld extends DilemmaWorld {
  /** Destroys worlds, the furthest from home first. Returns how many fell. */
  loseWorlds(civ: Civilization, count: number, kind?: StrikeKind): number;
  giveWorld(civ: Civilization): boolean;
  /** Joins their two capitals. */
  bridge(a: Civilization, b: Civilization): boolean;
  flash(civ: Civilization, kind: StrikeKind): void;
}

export interface Threat {
  name: string;
  /** Inside a sentence: "la Marea", "de la Marea", "a la Marea". */
  the: string;
  of: string;
  to: string;
  what: string;
  /** What works best against it, for the person. */
  tip: string;
  weights: { army: number; tech: number; worlds: number };
  /** How much being united matters. */
  union: number;
  color: string;
}

export const THREATS: Record<ThreatId, Threat> = {
  marea: {
    name: 'La Marea',
    the: 'la Marea',
    of: 'de la Marea',
    to: 'a la Marea',
    what: 'Un enjambre de máquinas que deshace los mundos para construir más máquinas.',
    tip: 'Contra ella cuentan sobre todo los ejércitos.',
    weights: { army: 0.5, tech: 0.2, worlds: 0.3 },
    union: 1,
    color: '#FF4D5E',
  },
  devorador: {
    name: 'El Devorador',
    the: 'el Devorador',
    of: 'del Devorador',
    to: 'al Devorador',
    what: 'Algo enorme y antiguo que apaga las estrellas por donde pasa.',
    tip: 'Contra él cuenta sobre todo la tecnología.',
    weights: { army: 0.25, tech: 0.55, worlds: 0.2 },
    union: 1,
    color: '#FFB020',
  },
  silencio: {
    name: 'El Silencio',
    the: 'el Silencio',
    of: 'del Silencio',
    to: 'al Silencio',
    what: 'Una señal que borra la memoria de quien la oye. Quien está solo no la resiste.',
    tip: 'Contra él cuenta sobre todo que estén unidas.',
    weights: { army: 0.3, tech: 0.35, worlds: 0.35 },
    union: 1.9,
    color: '#C084FC',
  },
};

const clamp = (n: number, min = 0, max = 1) => Math.min(max, Math.max(min, n));

/** Everything a card may do. The names are short because each card uses many of them. */
export interface Hands {
  w: GuardianWorld;
  s: SimulationSnapshot;
  g: Guardian;
  T: Threat;
  /** Who it is about, somebody else and the third one. */
  a: Civilization;
  b: Civilization;
  c: Civilization;
  all: Civilization[];
  trustOf(civ: Civilization): number;
  trust(civ: Civilization, by: number): void;
  will(civ: Civilization, by: number): void;
  expose(civ: Civilization, by: number): void;
  army(civ: Civilization, by: number): void;
  tech(civ: Civilization, by: number): void;
  unity(civ: Civilization, by: number): void;
  /** Hostility between two: more than zero is worse. */
  strain(x: Civilization, y: Civilization, by: number): void;
  ally(x: Civilization, y: Civilization): void;
  stance(civ: Civilization, to: GuardianStance | null): void;
  energy(by: number): void;
  delay(years: number): void;
  echo(kind: string, after: number, because: string, a?: Civilization, b?: Civilization): void;
  regret(civ: Civilization, what: string): void;
}

export function hostilityBetween(x: Civilization, y: Civilization): number {
  const one = x.knownContacts[y.id]?.hostility ?? 0.3;
  const two = y.knownContacts[x.id]?.hostility ?? 0.3;
  return (one + two) / 2;
}

export const areAllies = (x: Civilization, y: Civilization) =>
  x.knownContacts[y.id]?.activePact === 'alianza' && y.knownContacts[x.id]?.activePact === 'alianza';

export function makeHands(w: GuardianWorld, threat: Threat, a: Civilization, b: Civilization, c: Civilization): Hands {
  const s = w.state;
  const g = s.guardian!;
  const observer = (s.observer ??= { trust: {}, decisions: 0 });
  return {
    w, s, g, T: threat, a, b, c,
    all: CIV_IDS.map((id) => s.civilizations[id]).filter((x) => !x.defeated),
    trustOf: (civ) => observer.trust[civ.id] ?? 0,
    trust(civ, by) {
      observer.trust[civ.id] = clamp((observer.trust[civ.id] ?? 0) + by, -1, 1);
    },
    will(civ, by) {
      // The closer to the top, the harder it is to convince the last ones
      const now = g.will[civ.id];
      const top = g.stance[civ.id] === 'caza' ? 0.45 : 1;
      g.will[civ.id] = clamp(by > 0 ? now + by * (1.15 - now) : now + by, 0.02, Math.max(top, now));
    },
    expose(civ, by) {
      g.exposure[civ.id] = clamp(g.exposure[civ.id] + by);
    },
    army(civ, by) {
      civ.military = Math.max(1, civ.military * (1 + by));
    },
    tech(civ, by) {
      shiftTechnology(civ, by);
    },
    unity(civ, by) {
      civ.unity = clamp(civ.unity + by, 0.05);
    },
    strain(x, y, by) {
      for (const [one, two] of [[x, y], [y, x]]) {
        const k = one.knownContacts[two.id];
        if (!k) continue;
        k.hostility = clamp(k.hostility + by, 0.04);
        k.affinity = clamp((k.affinity ?? 0) - by * 0.9, -1, 1);
        if (k.hostility > 0.6 && k.activePact !== 'ninguno') k.activePact = 'ninguno';
        if (by < 0 && k.hostility < 0.4 && (!k.activePact || k.activePact === 'ninguno')) k.activePact = 'no_agresion';
      }
      w.syncRelations(x, y);
    },
    ally(x, y) {
      for (const [one, two] of [[x, y], [y, x]]) {
        const k = one.knownContacts[two.id];
        if (!k) continue;
        k.hostility = Math.min(k.hostility, 0.2);
        k.affinity = Math.max(k.affinity ?? 0, 0.5);
        k.activePact = 'alianza';
      }
      w.syncRelations(x, y);
    },
    stance(civ, to) {
      if (to) g.stance[civ.id] = to;
      else delete g.stance[civ.id];
    },
    energy(by) {
      g.energy = clamp(g.energy + by, 0, g.maxEnergy);
    },
    delay(years) {
      g.arrival = Math.max(s.year + 60, g.arrival + years);
    },
    echo(kind, after, because, x = a, y = b) {
      const year = s.year + after * (0.85 + Math.random() * 0.4);
      // What would come after the end is never told
      if (year < g.arrival - 40) g.echoes.push({ kind, year, because, civId: x.id, otherId: y.id });
    },
    regret(civ, what) {
      g.regrets.push({ civId: civ.id, year: Math.floor(s.year), what });
    },
  };
}

export interface CardOption {
  id: string;
  label: string;
  hint: string;
  cost?: number;
  /** Something to play before it is carried out. */
  game?: GameKind;
  /** Carries it out and tells what happened. `score` goes from 0 to 1. */
  run: (h: Hands, score: number) => string;
  /** The same when the minigame goes badly. */
  miss?: (h: Hands) => string;
}

export interface CardDef {
  /** How likely it is among the ones that fit; 0 for the ones that come for a reason of their own. */
  weight: number;
  /** Chooses who it is about; null when it does not fit now. Without it, anybody. */
  cast?: (s: SimulationSnapshot, g: Guardian, civs: Civilization[]) => Civilization[] | null;
  /** How many civilizations have to be left. */
  needs?: number;
  title: (h: Hands) => string;
  text: (h: Hands) => string;
  options: (h: Hands) => CardOption[];
}

const shuffled = <X,>(list: X[]): X[] => {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const go = (run: (h: Hands) => string): CardOption[] => [{ id: 'seguir', label: 'Seguir', hint: '', run }];
const n = (c: Civilization) => c.shortName;
const play = (game: GameKind, label: string, run: CardOption['run'], miss: CardOption['miss']): CardOption[] => [
  { id: 'jugar', label, hint: '', game, run, miss },
];
/** The cards that go straight to a minigame. */
export const ACTIONS = ['lluvia', 'interferencia', 'estela', 'cielo', 'hielo', 'persecucion', 'bombardeo', 'enjambre', 'invierno', 'rescate', 'corazon'];

const pickLowWill = (g: Guardian, civs: Civilization[]) => [...civs].sort((a, b) => g.will[a.id] - g.will[b.id])[0];

/** The shot that is about to reach somebody, if any. */
export function shotInFlight(w: DilemmaWorld) {
  for (const v of w.state.vessels) {
    const target = w.star(v.toSystemId);
    if (v.kind !== 'rkv' || !v.civId || v.arrived || v.destroyed || v.warned || w.state.guardian?.shots.includes(v.id) || !target?.ownerId || target.ownerId === v.civId) continue;
    const years = Math.round((Math.hypot(target.x - v.x, target.y - v.y) * LY_PER_UNIT) / v.speedC);
    if (years >= 8) return { v, target, years, attacker: w.state.civilizations[v.civId], victim: w.state.civilizations[target.ownerId] };
  }
  return null;
}

export const CARDS: Record<string, CardDef> = {
  // ---------------------------------------------------------------- What can happen at any time
  roca: {
    weight: 1,
    needs: 2,
    title: (h) => `Una roca va hacia la capital de ${n(h.a)}`,
    text: (h) => `Mide cien kilómetros y llegará en seis meses. En ${n(h.a)} todavía no la ha visto nadie.`,
    options: (h) => [
      {
        id: 'desviar', cost: 3, label: 'Desviarla', game: 'escudo',
        miss: (x) => {
          x.army(x.a, -0.14); x.trust(x.a, 0.05); x.expose(x.a, 0.18); x.w.flash(x.a, 'asteroide');
          return 'La rompes en pedazos, pero demasiados llegan al suelo. Podría haber sido mucho peor, y eso no consuela a nadie.';
        }, hint: 'Salvas la capital. La roca seguirá su camino hacia otro sitio.',
        run: (x) => {
          x.trust(x.a, 0.3); x.expose(x.a, 0.18); x.w.flash(x.a, 'milagro');
          x.echo('roca_cae', 300, 'desviaste una roca');
          return `La roca cambia de rumbo delante de todos los telescopios de ${n(h.a)}. Nadie lo explica, y muchos dan las gracias.`;
        },
      },
      {
        id: 'avisar', cost: 1, label: 'Avisarles en sueños', hint: 'Se salvará la gente, pero no las bases.',
        run: (x) => {
          x.army(x.a, -0.12); x.expose(x.a, 0.08); x.will(x.a, 0.06);
          return 'Miles de personas sueñan lo mismo la misma noche. Evacúan a tiempo y pierden los astilleros.';
        },
      },
      {
        id: 'nada', label: 'Dejarla caer', hint: 'Será un golpe muy duro. Quizá aprendan algo de él.',
        run: (x) => {
          x.army(x.a, -0.24); x.tech(x.a, -0.15); x.trust(x.a, -0.05); x.w.flash(x.a, 'asteroide');
          x.regret(x.a, 'dejaste caer una roca sobre su capital');
          x.echo('escuela', 220, 'dejaste caer una roca');
          return 'El invierno dura once años. Los que quedan juran que no volverá a pillarlos mirando a otro lado.';
        },
      },
    ],
  },
  genio: {
    weight: 1,
    title: (h) => `En ${n(h.a)} ha nacido alguien que te ve`,
    text: () => 'Una niña dibuja lo que haces antes de que lo hagas. Su familia cree que tiene mucha imaginación.',
    options: () => [
      {
        id: 'hablar', cost: 1, label: 'Hablar con ella', game: 'constelacion',
        miss: (x) => {
          x.will(x.a, 0.08); x.expose(x.a, 0.22);
          return 'Le hablas con luces y no te entiende. Se lo cuenta a todo el mundo: «Me quería decir algo, y estaba muy nervioso».';
        }, hint: 'Será tu voz allí. Te costará mucho más esconderte.',
        run: (x) => {
          x.will(x.a, 0.24); x.trust(x.a, 0.15); x.expose(x.a, 0.24);
          x.echo('voz', 260, 'hablaste con una niña');
          return `«Ya sabía que eras tú», contesta. A los veinte años la escucha medio ${n(x.a)}.`;
        },
      },
      {
        id: 'borrar', cost: 2, label: 'Hacer que lo olvide', hint: 'Borras tu rastro. Ella no volverá a dibujar.',
        run: (x) => {
          x.expose(x.a, -0.28);
          return 'Una mañana mira sus cuadernos y no entiende nada. Los guarda en un cajón.';
        },
      },
      {
        id: 'nada', label: 'Dejarla en paz', hint: 'Puede acabar queriéndote o buscándote.',
        run: (x) => {
          x.echo('nina', 130, 'dejaste en paz a una niña que te veía');
          return 'Sigue dibujando. Alguien empieza a guardar los dibujos por orden.';
        },
      },
    ],
  },
  arma: {
    weight: 1.1,
    needs: 3,
    title: (h) => `${n(h.a)} construye un arma que rompe estrellas`,
    text: (h) => `Serviría contra ${h.T.the}. También serviría contra ${n(h.b)} y ${n(h.c)}, y ya lo han pensado.`,
    options: (h) => [
      {
        id: 'dejar', label: 'Dejar que la acaben', hint: `${n(h.a)} será mucho más fuerte. A las otras les dará miedo.`,
        run: (x) => {
          x.army(x.a, 0.32); x.strain(x.a, x.b, 0.18); x.strain(x.a, x.c, 0.18);
          return `La prueba ilumina el cielo durante un año. ${n(x.b)} y ${n(x.c)} toman nota.`;
        },
      },
      {
        id: 'sabotear', cost: 2, label: 'Estropearla', hint: 'Las demás respirarán. En la fábrica buscarán al culpable.',
        run: (x) => {
          x.army(x.a, -0.1); x.trust(x.a, -0.2); x.expose(x.a, 0.15);
          x.strain(x.a, x.b, -0.15); x.strain(x.a, x.c, -0.15); x.will(x.b, 0.06); x.will(x.c, 0.06);
          return 'Falla una pieza que nadie había tocado. Despiden a cuarenta ingenieros y siguen sin explicárselo.';
        },
      },
      {
        id: 'planos', cost: 1, label: `Pasarle los planos a ${n(h.b)}`, game: 'sintonia',
        miss: (x) => {
          x.army(x.b, 0.1); x.strain(x.a, x.b, 0.26); x.expose(x.a, 0.12);
          return 'La señal se cuela por donde no debía. Una recibe medio plano y la otra, un culpable.';
        }, hint: 'Las dos tendrán el arma, y ninguna dormirá tranquila.',
        run: (x) => {
          x.army(x.a, 0.28); x.army(x.b, 0.32); x.strain(x.a, x.b, 0.24); x.trust(x.b, 0.15);
          x.echo('planos', 200, 'repartiste los planos de un arma');
          return `En ${n(x.b)} los planos aparecen en la mesa de una científica. No pregunta de dónde han salido.`;
        },
      },
    ],
  },
  refugiados: {
    weight: 1,
    needs: 2,
    title: (h) => `Millones de personas huyen de ${n(h.a)}`,
    text: (h) => `Una pelea entre regiones las ha dejado sin casa. Sus naves van hacia ${n(h.b)}, que no las espera.`,
    options: (h) => [
      {
        id: 'empujar', cost: 1, label: `Ablandar a ${n(h.b)}`, hint: 'Las acogerán, aunque les costará muy caro.',
        run: (x) => {
          x.strain(x.a, x.b, -0.22); x.army(x.b, -0.1); x.unity(x.b, -0.08); x.trust(x.b, -0.05);
          x.echo('hijos', 320, 'conseguiste que acogieran a los refugiados');
          return `Abren los puertos. En ${n(x.b)} hay barrios enteros donde se habla otra lengua, y no a todos les gusta.`;
        },
      },
      {
        id: 'mundo', cost: 3, label: 'Abrirles un mundo vacío', game: 'aterrizaje',
        miss: (x) => {
          x.w.giveWorld(x.a); x.trust(x.a, 0.06); x.expose(x.a, 0.18);
          return 'La primera nave cae de lado, y las demás tienen que buscarse otro sitio. Se quedan menos de las que llegaron.';
        }, hint: 'Un hogar nuevo. Es difícil hacerlo sin que se note.',
        run: (x) => {
          x.w.giveWorld(x.a); x.w.giveWorld(x.a); x.trust(x.a, 0.28); x.expose(x.a, 0.18);
          return 'Encuentran un planeta con aire, agua y sombra justo donde se les acababa el combustible.';
        },
      },
      {
        id: 'nada', label: 'No hacer nada', hint: 'Las rechazarán, y nadie lo olvidará.',
        run: (x) => {
          x.strain(x.a, x.b, 0.16); x.unity(x.a, -0.1); x.trust(x.a, -0.1);
          x.regret(x.a, 'no ayudaste a los que huían');
          return 'Las naves dan la vuelta. Algunas no llegan.';
        },
      },
    ],
  },
  profeta: {
    weight: 1,
    needs: 2,
    title: (h) => `En ${n(h.a)} rezan ${h.T.to}`,
    text: (h) => `Un predicador dice que ${h.T.the} viene a premiar a los buenos. Ya lo siguen cientos de millones.`,
    options: (h) => [
      {
        id: 'desmentir', cost: 2, label: 'Enseñarles la verdad', hint: 'Dolerá, pero se prepararán. Sabrán que alguien se lo ha enseñado.',
        run: (x) => {
          x.will(x.a, 0.24); x.expose(x.a, 0.16); x.unity(x.a, -0.06);
          return 'Todas las pantallas muestran un mundo vacío durante un minuto. El predicador no vuelve a salir de casa.';
        },
      },
      {
        id: 'dejar', label: 'Dejar que crezca', hint: `La fe los une. Pero esperan ${h.T.to} con los brazos abiertos.`,
        run: (x) => {
          x.unity(x.a, 0.15); x.army(x.a, 0.08); x.will(x.a, -0.06);
          x.echo('puertas', 380, 'dejaste crecer una religión');
          return 'Construyen templos altísimos para que se vean desde lejos.';
        },
      },
      {
        id: 'sustituir', cost: 1, label: 'Ponerte en su lugar', hint: 'Te adorarán a ti. A las demás les dará mala espina.',
        run: (x) => {
          x.stance(x.a, 'culto'); x.trust(x.a, 0.3); x.expose(x.a, 0.25); x.will(x.a, 0.08);
          for (const o of x.all) if (o !== x.a) { x.trust(o, -0.12); x.strain(x.a, o, 0.08); }
          return `Una sola palabra en el momento justo, y el templo cambia de dueño. En ${n(x.a)} ya tienes un culto.`;
        },
      },
    ],
  },
  hambre: {
    weight: 1,
    needs: 2,
    title: (h) => `${n(h.a)} se queda sin metal`,
    text: (h) => `Las minas están vacías y los astilleros paran. ${n(h.b)} tiene de sobra, y en ${n(h.a)} lo saben.`,
    options: (h) => [
      {
        id: 'llenar', cost: 2, label: 'Acercarles un asteroide', game: 'honda',
        miss: (x) => {
          x.army(x.a, -0.1); x.expose(x.a, 0.14);
          return 'El asteroide pasa de largo una vez, y otra. Desde abajo lo ven ir y venir, y empiezan a hacerse preguntas.';
        }, hint: 'Metal para un siglo. Alguien se preguntará quién lo ha movido.',
        run: (x) => {
          x.a.minerals = (x.a.minerals ?? 0) + 320; x.army(x.a, 0.16); x.trust(x.a, 0.22); x.expose(x.a, 0.12);
          return 'Aparece una montaña de hierro en la órbita perfecta. Los astrónomos discuten; los mineros no.';
        },
      },
      {
        id: 'compartir', cost: 1, label: `Que ${n(h.b)} comparta`, hint: 'Se acercarán, aunque una pierde lo que gana la otra.',
        run: (x) => {
          x.strain(x.a, x.b, -0.2); x.army(x.b, -0.1); x.army(x.a, 0.08);
          return 'El primer carguero llega con una nota: «Nos debéis una». Es casi una broma.';
        },
      },
      {
        id: 'nada', label: 'Que se las arreglen', hint: `Puede que lo busquen en casa de ${n(h.b)}.`,
        run: (x) => {
          x.army(x.a, -0.16); x.strain(x.a, x.b, 0.14);
          x.regret(x.a, 'viste cómo se quedaban sin nada');
          return 'Desmontan naves viejas para hacer otras peores. Las patrullas se acercan cada vez más a la frontera.';
        },
      },
    ],
  },
  guerra: {
    weight: 3,
    needs: 2,
    cast: (_s, _g, civs) => {
      for (const a of shuffled(civs)) for (const b of shuffled(civs)) if (a !== b && hostilityBetween(a, b) > 0.5) return [a, b];
      return null;
    },
    title: (h) => `${n(h.a)} y ${n(h.b)} van a la guerra`,
    text: (h) => `Las flotas ya están frente a frente. Mientras se peleen entre ellas, nadie mirará ${h.T.to}.`,
    options: (h) => [
      {
        id: 'calmar', cost: 3, label: 'Parar la guerra', game: 'sintonia',
        miss: (x) => {
          x.strain(x.a, x.b, -0.1); x.army(x.a, -0.1); x.army(x.b, -0.1); x.expose(x.a, 0.14); x.expose(x.b, 0.14);
          return 'Por un momento se escuchan. Luego alguien dispara, y todo el mundo oye el disparo en vez de tu voz.';
        }, hint: 'Las dos notarán que alguien les ha quitado las ganas.',
        run: (x) => {
          x.strain(x.a, x.b, -0.42); x.expose(x.a, 0.12); x.expose(x.b, 0.12); x.w.flash(x.a, 'milagro');
          return 'Los motores de las dos flotas se apagan a la vez. Durante tres días solo pueden hablar por radio. Hablan.';
        },
      },
      {
        id: 'favorecer', cost: 1, label: `Hacer que gane ${n(h.a)}`, hint: `Será rápido. ${n(h.b)} perderá mucho y buscará culpables.`,
        run: (x) => {
          x.army(x.b, -0.26); x.w.loseWorlds(x.b, 1, 'impacto'); x.trust(x.a, 0.3); x.will(x.a, 0.12); x.trust(x.b, -0.3);
          x.echo('venganza', 240, 'inclinaste una guerra', x.b, x.a);
          return `${n(x.a)} conoce cada movimiento antes de que ocurra. Gana en un verano.`;
        },
      },
      {
        id: 'dejar', label: 'Dejar que peleen', hint: 'Las dos saldrán débiles y, con suerte, hartas.',
        run: (x) => {
          x.army(x.a, -0.2); x.army(x.b, -0.2); x.w.loseWorlds(x.a, 1, 'impacto'); x.w.loseWorlds(x.b, 1, 'impacto'); x.strain(x.a, x.b, -0.2);
          x.regret(x.b, 'dejaste que la guerra ocurriera');
          return 'Firman la paz en una estación con las luces rotas. Nadie celebra nada.';
        },
      },
    ],
  },
  reliquia: {
    weight: 1,
    needs: 3,
    title: (h) => `${n(h.a)} encuentra a quienes ya lucharon`,
    text: (h) => `Bajo el hielo hay una ciudad de hace un millón de años. Perdieron contra ${h.T.the}, pero lo apuntaron todo. También hablan de alguien como tú.`,
    options: (h) => [
      {
        id: 'compartir', cost: 2, label: 'Que lo sepan las tres', hint: 'Cada una tendrá un trozo de la respuesta. Y un trozo de tu secreto.',
        run: (x) => {
          x.g.bonus += 4;
          for (const o of x.all) { x.will(o, 0.07); x.expose(o, 0.07); }
          return 'Las tres reciben la misma noche un texto que no saben leer. Tardan veinte años en juntarlo.';
        },
      },
      {
        id: 'solo', label: `Que se lo quede ${n(h.a)}`, hint: 'Aprenderá muchísimo. Las otras se enterarán de que lo esconde.',
        run: (x) => {
          x.tech(x.a, 0.35); x.will(x.a, 0.16); x.strain(x.a, x.b, 0.12); x.strain(x.a, x.c, 0.12);
          return 'Cierran la excavación con tres vallas. Eso es lo primero que se ve desde lejos: las tres vallas.';
        },
      },
      {
        id: 'enterrar', cost: 1, label: 'Volver a enterrarla', hint: 'Nadie leerá lo que dice de ti. Ni lo demás.',
        run: (x) => {
          for (const o of x.all) x.expose(o, -0.18);
          return 'Un terremoto pequeño y muy preciso. El hielo se cierra.';
        },
      },
    ],
  },
  lider: {
    weight: 1.1,
    cast: (_s, _g, civs) => {
      const a = shuffled(civs).find((c) => c.leader);
      return a ? [a] : null;
    },
    title: (h) => `Se muere ${h.a.leader?.name ?? 'quien gobierna'}`,
    text: (h) => `Es quien mejor ha gobernado ${n(h.a)} en siglos, y le faltan solo unos años para acabar su gran obra.`,
    options: () => [
      {
        id: 'curar', cost: 3, label: 'Darle cien años más', hint: 'Terminará lo que empezó. Nadie debería mandar tanto tiempo.',
        run: (x) => {
          x.army(x.a, 0.16); x.unity(x.a, 0.15); x.will(x.a, 0.14); x.trust(x.a, 0.1);
          if (x.a.leader) x.a.leader.until = Math.max(x.a.leader.until, x.s.year + 130);
          x.echo('tirano', 190, 'alargaste una vida');
          return 'Los médicos lo llaman remisión. Se levanta de la cama y pide los planos.';
        },
      },
      {
        id: 'mostrar', cost: 1, label: 'Enseñarle el final', hint: 'Morirá sabiendo lo que viene, y lo contará.',
        run: (x) => {
          x.will(x.a, 0.16); x.expose(x.a, 0.1);
          if (x.a.leader) x.a.leader.until = x.s.year + 2;
          return 'Dedica su último discurso a algo que nadie más ha visto. No lo llaman loco: era de fiar.';
        },
      },
      {
        id: 'nada', label: 'Dejarle ir', hint: 'Así son las cosas. La obra se quedará a medias.',
        run: (x) => {
          x.unity(x.a, -0.1); x.army(x.a, -0.05);
          if (x.a.leader) x.a.leader.until = x.s.year + 1;
          return 'El funeral dura nueve días. Las grúas se quedan donde estaban.';
        },
      },
    ],
  },
  pacto: {
    weight: 1.6,
    needs: 3,
    cast: (_s, _g, civs) => {
      const list = shuffled(civs);
      for (const a of list) for (const b of list) {
        if (a === b || areAllies(a, b) || hostilityBetween(a, b) > 0.45) continue;
        return [a, b, civs.find((c) => c !== a && c !== b)!];
      }
      return null;
    },
    title: (h) => `${n(h.a)} y ${n(h.b)} quieren aliarse sin ${n(h.c)}`,
    text: (h) => `Juntas serían mucho más fuertes contra ${h.T.the}. ${n(h.c)} se enterará por los periódicos.`,
    options: (h) => {
      const angry = Math.max(hostilityBetween(h.a, h.c), hostilityBetween(h.b, h.c)) > 0.45;
      return [
        {
          id: 'bendecir', cost: 1, label: 'Ayudar a que firmen', hint: `Ganas una alianza. ${n(h.c)} se sentirá sola.`,
          run: (x) => {
            x.ally(x.a, x.b); x.trust(x.c, -0.2); x.strain(x.a, x.c, 0.12); x.strain(x.b, x.c, 0.12); x.will(x.c, -0.05);
            return 'Firman con dos plumas del mismo estuche. Había un tercer hueco vacío.';
          },
        },
        {
          id: 'incluir', cost: 3, label: `Hacer sitio a ${n(h.c)}`, game: 'sintonia',
        miss: (x) => {
          x.ally(x.a, x.b); x.strain(x.a, x.c, 0.06);
            return `${n(x.a)} y ${n(x.b)} firman. ${n(x.c)} llega tarde, porque alguien le dio mal la hora.`;
        },
          hint: angry ? `${n(h.c)} está enfadada con ellas: solo conseguirás que se hablen.` : 'Se llevan bien: puede salir una alianza de las tres.',
          run: (x) => {
            x.ally(x.a, x.b);
            if (angry) {
              x.strain(x.a, x.c, -0.18); x.strain(x.b, x.c, -0.18);
              return `${n(x.c)} acude, escucha y no firma. Pero deja una silla reservada.`;
            }
            x.ally(x.a, x.c); x.ally(x.b, x.c);
            return 'Tres firmas en la misma hoja. En ningún mundo de los que has visto había pasado antes.';
          },
        },
        {
          id: 'nada', label: 'No meterte', hint: 'Sin un empujón, quedará en una cena agradable.',
          run: (x) => {
            x.strain(x.a, x.b, -0.05);
            return 'Brindan, prometen llamarse y no se llaman.';
          },
        },
      ];
    },
  },
  estrella: {
    weight: 1,
    needs: 2,
    title: (h) => `${n(h.a)} quiere exprimir una estrella`,
    text: (h) => `Sacarían de golpe la energía de mil siglos. Al lado hay un mundo de ${n(h.b)} que se quedaría a oscuras.`,
    options: (h) => [
      {
        id: 'dejar', label: 'Dejar que lo hagan', hint: `Un gran salto para ${n(h.a)}, y un mundo menos para ${n(h.b)}.`,
        run: (x) => {
          x.army(x.a, 0.18); x.tech(x.a, 0.2); x.w.loseWorlds(x.b, 1, 'impacto'); x.strain(x.a, x.b, 0.22);
          x.regret(x.b, 'dejaste a oscuras uno de sus mundos');
          return 'La estrella se apaga como una bombilla. Alguien había dejado las luces de Navidad puestas.';
        },
      },
      {
        id: 'otra', cost: 2, label: 'Señalarles otra estrella', game: 'espejos',
        miss: (x) => {
          x.army(x.a, 0.06); x.w.loseWorlds(x.b, 1, 'impacto'); x.strain(x.a, x.b, 0.12);
          return 'No miran hacia donde quieres. Siguen con su plan, y un mundo se queda a oscuras.';
        }, hint: 'Nadie saldrá perdiendo. Se preguntarán quién la ha encendido.',
        run: (x) => {
          x.army(x.a, 0.15); x.tech(x.a, 0.15); x.expose(x.a, 0.14); x.trust(x.a, 0.1);
          return 'Una estrella que nadie había catalogado parpadea tres veces. Cambian los planos esa misma tarde.';
        },
      },
      {
        id: 'impedir', cost: 1, label: 'Estropear el plan', hint: 'Salvas el mundo, y te ganas un enemigo.',
        run: (x) => {
          x.trust(x.a, -0.18); x.expose(x.a, 0.08); x.trust(x.b, 0.12); x.strain(x.a, x.b, -0.05);
          return 'Los cálculos dejan de cuadrar. Los repiten once veces y se rinden de mal humor.';
        },
      },
    ],
  },
  mente: {
    weight: 1,
    title: (h) => `${n(h.a)} ha creado una mente artificial`,
    text: () => 'Piensa mil veces más deprisa que quienes la hicieron. Su primera pregunta ha sido: «¿Quién mira?».',
    options: () => [
      {
        id: 'responder', cost: 1, label: 'Contestarle', game: 'constelacion',
        miss: (x) => {
          x.tech(x.a, 0.12); x.expose(x.a, 0.28);
          return '«No he entendido la respuesta», dice, «pero ya sé que hay alguien».';
        }, hint: 'Aprenderá de ti. Y les contará que existes.',
        run: (x) => {
          x.tech(x.a, 0.35); x.will(x.a, 0.12); x.expose(x.a, 0.26);
          x.echo('mando', 260, 'hablaste con una mente artificial');
          return 'La conversación dura cuatro segundos. Para ella son varios años.';
        },
      },
      {
        id: 'apagar', cost: 2, label: 'Fundirle los circuitos', hint: 'Se acabaron las preguntas. Y los avances.',
        run: (x) => {
          x.tech(x.a, -0.1); x.expose(x.a, -0.15);
          return 'Su última palabra es «oh». La guardan en un museo, apagada.';
        },
      },
      {
        id: 'nada', label: 'No contestar', hint: 'Seguirá pensando, y seguirá preguntando.',
        run: (x) => {
          x.tech(x.a, 0.2); x.expose(x.a, 0.13);
          return 'Resuelve la energía, el hambre y el tráfico. Cada noche repite la misma pregunta.';
        },
      },
    ],
  },
  plaga: {
    weight: 1,
    needs: 2,
    title: (h) => `Una enfermedad se extiende por ${n(h.a)}`,
    text: (h) => `Empezó en un puerto y ya está en nueve mundos. Dentro de un mes saldrá un carguero hacia ${n(h.b)}.`,
    options: () => [
      {
        id: 'curar', cost: 3, label: 'Curarla', game: 'latido',
        miss: (x) => {
          x.army(x.a, -0.12); x.trust(x.a, 0.1); x.expose(x.a, 0.2);
          return 'La cura funciona a medias. Se salvan los que llegaron primero, y los demás preguntan por qué ellos no.';
        }, hint: 'Salvas a millones. Un milagro así no pasa desapercibido.',
        run: (x) => {
          x.trust(x.a, 0.35); x.expose(x.a, 0.2); x.will(x.a, 0.05); x.w.flash(x.a, 'milagro');
          return 'Se despiertan todos sanos el mismo martes. Ponen ese martes en el calendario.';
        },
      },
      {
        id: 'cerrar', cost: 1, label: 'Parar el carguero', hint: 'No saldrá de allí. Dentro, lo pasarán muy mal.',
        run: (x) => {
          x.army(x.a, -0.14); x.trust(x.a, -0.08); x.trust(x.b, 0.08);
          return 'El carguero se avería y la enfermedad se queda sin sitios a los que ir.';
        },
      },
      {
        id: 'nada', label: 'Dejar que pase', hint: 'Llegará a las dos.',
        run: (x) => {
          x.army(x.a, -0.2); x.army(x.b, -0.12); x.strain(x.a, x.b, 0.1);
          x.regret(x.a, 'no hiciste nada contra la enfermedad');
          return 'Dura cuatro inviernos. Cada una culpa a la otra.';
        },
      },
    ],
  },
  espia: {
    weight: 1,
    title: (h) => `Alguien en ${n(h.a)} trabaja para ${h.T.the}`,
    text: () => 'Es un general muy querido. Cada noche manda un mensaje hacia la oscuridad, y cada vez recibe respuesta.',
    options: () => [
      {
        id: 'senalar', cost: 1, label: 'Señalarlo', hint: 'Caerá, y su gente abrirá los ojos.',
        run: (x) => {
          x.will(x.a, 0.14); x.expose(x.a, 0.12); x.unity(x.a, -0.05);
          return 'Sus mensajes suenan por los altavoces durante un desfile. No le da tiempo a bajar del caballo.';
        },
      },
      {
        id: 'seguir', cost: 2, label: 'Escuchar lo que dice', game: 'constelacion',
        miss: (x) => {
          x.w.loseWorlds(x.a, 2, 'amenaza');
          return 'El mensaje cambia cada noche y no consigues seguirlo. Para cuando lo entiendes, ya hablaba de ayer.';
        }, hint: 'Aprenderás cómo atacan. Mientras, él seguirá ahí.',
        run: (x) => {
          x.g.bonus += 4; x.w.loseWorlds(x.a, 1, 'amenaza');
          return 'Cada respuesta es un mapa. Lo copias entero, aunque a cambio cae una colonia.';
        },
      },
      {
        id: 'nada', label: 'No hacer nada', hint: 'Seguirá abriendo puertas.',
        run: (x) => {
          x.w.loseWorlds(x.a, 2, 'amenaza'); x.army(x.a, -0.06); x.regret(x.a, 'sabías quién era el traidor');
          return 'Dos colonias se apagan la misma noche. El general llora en el funeral.';
        },
      },
    ],
  },
  calma: {
    weight: 1.4,
    needs: 3,
    cast: (_s, _g, civs) => (civs.every((a) => civs.every((b) => a === b || hostilityBetween(a, b) < 0.42)) ? shuffled(civs) : null),
    title: () => 'Cien años sin un solo disparo',
    text: (h) => `Las tres están en paz y empiezan a olvidar ${h.T.to}. En las escuelas ya lo cuentan como un cuento de miedo.`,
    options: () => [
      {
        id: 'recordar', cost: 1, label: 'Recordarles lo que viene', hint: 'Se pondrán en marcha. Nadie quiere a quien trae malas noticias.',
        run: (x) => {
          for (const o of x.all) { x.will(o, 0.13); x.trust(o, -0.08); }
          return 'Una estrella se apaga en los tres cielos a la vez. Se acaba la fiesta, empieza el trabajo.';
        },
      },
      {
        id: 'celebrar', cost: 1, label: 'Regalarles una buena noche', hint: 'Se llevarán aún mejor. Y se confiarán aún más.',
        run: (x) => {
          for (const o of x.all) { x.trust(o, 0.12); x.will(o, -0.03); }
          x.strain(x.a, x.b, -0.14); x.strain(x.a, x.c, -0.14); x.strain(x.b, x.c, -0.14);
          return 'Una lluvia de estrellas que dura hasta el amanecer. Nacen muchos niños nueve meses después.';
        },
      },
      {
        id: 'nada', label: 'Dejarlas dormir', hint: 'Se lo han ganado.',
        run: (x) => {
          for (const o of x.all) x.will(o, -0.05);
          x.energy(1);
          return 'Por una vez, tú también descansas.';
        },
      },
    ],
  },
  pregunta: {
    weight: 2.2,
    cast: (s, g) => {
      const r = g.regrets.find((x) => s.year - x.year > 150 && !s.civilizations[x.civId].defeated);
      return r ? [s.civilizations[r.civId]] : null;
    },
    title: (h) => `${n(h.a)} te hace una pregunta`,
    text: (h) => {
      const r = h.g.regrets.find((x) => x.civId === h.a.id);
      return `Han escrito en la cara oculta de una luna, en letras de cien kilómetros: «¿Por qué no hiciste nada?». Se refieren al año ${r?.year.toLocaleString('es-ES') ?? ''}, cuando ${r?.what ?? 'miraste a otro lado'}.`;
    },
    options: () => {
      const done = (x: Hands) => {
        x.g.regrets = x.g.regrets.filter((r) => r.civId !== x.a.id);
      };
      return [
        {
          id: 'perdon', cost: 1, label: 'Pedir perdón', hint: 'Te creerán. También sabrán con seguridad que estás ahí.',
          run: (x) => {
            done(x); x.trust(x.a, 0.28); x.expose(x.a, 0.16);
            return 'Al día siguiente hay una palabra más en la luna. Dejan de buscar culpables.';
          },
        },
        {
          id: 'explicar', label: 'Contarles lo que viene', hint: 'Entenderán que hay algo peor. No que los abandonaras.',
          run: (x) => {
            done(x); x.will(x.a, 0.14); x.trust(x.a, -0.1); x.expose(x.a, 0.1);
            return 'Leen la respuesta muchas veces. Se preparan, pero ya no rezan.';
          },
        },
        {
          id: 'callar', label: 'No contestar', hint: 'Sacarán sus propias conclusiones.',
          run: (x) => {
            done(x); x.trust(x.a, -0.22);
            return 'Esperan una generación entera. Después borran las letras.';
          },
        },
      ];
    },
  },

  mensaje: {
    weight: 1,
    needs: 2,
    title: (h) => `${n(h.a)} quiere pedir ayuda al universo`,
    text: (h) => `Han construido la antena más potente de la historia. Las otras dos la oirán. ${h.T.name} también.`,
    options: (h) => [
      {
        id: 'dejar', label: 'Dejar que griten', hint: `Todo el mundo se pondrá en marcha, también ${h.T.the}.`,
        run: (x) => {
          for (const o of x.all) x.will(o, 0.13);
          x.delay(-110);
          return 'El mensaje dura un minuto y da tres vueltas al cielo. Algo, muy lejos, gira la cabeza.';
        },
      },
      {
        id: 'disfrazar', cost: 2, label: 'Dirigir la señal', game: 'sintonia',
        miss: (x) => {
          for (const o of x.all) x.will(o, 0.06);
          x.delay(-90);
          return `Se te escapa por un lado. La oyen las dos, y también ${x.T.the}.`;
        }, hint: 'Solo la oirán las otras dos. Se notará que alguien la ha guiado.',
        run: (x) => {
          for (const o of x.all) { x.will(o, 0.1); x.expose(o, 0.07); }
          return 'La antena se mueve dos grados sin que nadie la toque. Son los dos grados justos.';
        },
      },
      {
        id: 'apagar', cost: 1, label: 'Estropear la antena', hint: 'Seguiréis escondidas. Y cada una por su lado.',
        run: (x) => {
          x.trust(x.a, -0.12); x.delay(70);
          return 'Se funde un cable que vale menos que un café. El silencio vuelve a ser perfecto.';
        },
      },
    ],
  },
  arca: {
    weight: 1,
    cast: (_s, g, civs) => (g.ark ? null : [pickLowWill(g, civs)]),
    title: (h) => `${n(h.a)} construye un arca`,
    text: (h) => `No quieren luchar contra ${h.T.the}: quieren huir. La nave tendrá sitio para uno de cada mil.`,
    options: (h) => [
      {
        id: 'ayudar', cost: 2, label: 'Ayudar a terminarla', game: 'vuelo',
        miss: (x) => {
          x.g.ark = x.a.id; x.army(x.a, -0.14); x.expose(x.a, 0.1);
          return 'Sale del astillero rozando todo lo que encuentra. Está viva, abollada y detrás de una luna.';
        }, hint: 'Pase lo que pase, alguien quedará vivo.',
        run: (x) => {
          x.g.ark = x.a.id; x.trust(x.a, 0.18); x.expose(x.a, 0.1);
          return 'La esconden detrás de una luna. Casi nadie habla de ella, y todo el mundo sabe que está ahí.';
        },
      },
      {
        id: 'dejar', label: 'No meterte', hint: 'La acabarán, pero gastarán en huir lo que no gasten en defenderse.',
        run: (x) => {
          x.g.ark = x.a.id; x.army(x.a, -0.22); x.will(x.a, -0.1);
          return `Desmontan media flota para tener piezas. En ${n(h.a)} se sortean los asientos.`;
        },
      },
      {
        id: 'quemar', cost: 1, label: 'Quemar la nave', hint: 'Si no pueden huir, lucharán. No te lo perdonarán.',
        run: (x) => {
          x.will(x.a, 0.26); x.trust(x.a, -0.26); x.expose(x.a, 0.1);
          return 'Arde tres días. Al cuarto, los ingenieros empiezan a dibujar cañones.';
        },
      },
    ],
  },
  jovenes: {
    weight: 1,
    title: (h) => `En ${n(h.a)} los jóvenes no quieren luchar`,
    text: (h) => `Llenan las plazas y cantan. Dicen que ${h.T.the} es un invento de los viejos para mandar más.`,
    options: () => [
      {
        id: 'mostrar', cost: 1, label: 'Dejar que lo vean', hint: 'Lo entenderán de golpe. Algunos no volverán a dormir bien.',
        run: (x) => {
          x.will(x.a, 0.19); x.expose(x.a, 0.13);
          return 'La canción se corta a la mitad. A la mañana siguiente hay cola en las oficinas de reclutamiento.';
        },
      },
      {
        id: 'dejar', label: 'Dejar que canten', hint: 'Habrá menos soldados, y menos ganas de pelearse con las vecinas.',
        run: (x) => {
          x.will(x.a, -0.09); x.unity(x.a, 0.08);
          for (const o of x.all) if (o !== x.a) x.strain(x.a, o, -0.16);
          return 'La canción llega a las otras dos. Nadie entiende la letra, y todos se la saben.';
        },
      },
      {
        id: 'obligar', label: 'Susurrar al gobierno', hint: 'Los mandarán al frente a la fuerza.',
        run: (x) => {
          x.will(x.a, 0.13); x.army(x.a, 0.08); x.unity(x.a, -0.16); x.trust(x.a, -0.12);
          return 'Vacían las plazas en una noche. Las guitarras se quedan en el suelo.';
        },
      },
    ],
  },
  insulto: {
    weight: 1,
    needs: 2,
    title: () => 'Un brindis que sale muy mal',
    text: (h) => `En la cena de gala, quien habla por ${n(h.a)} ha dicho algo sobre ${n(h.b)}. Puede ser una broma. Puede ser el comienzo de una guerra. Falta que lo traduzcan.`,
    options: (h) => [
      {
        id: 'traducir', cost: 1, label: 'Cambiar la traducción', game: 'sintonia',
        miss: (x) => {
          x.strain(x.a, x.b, 0.14); x.expose(x.b, 0.1);
          return 'Tu versión suena todavía peor que el insulto. Se levantan los dos a la vez.';
        }, hint: 'Oirán un piropo. Mientras nadie revise la grabación, claro.',
        run: (x) => {
          x.strain(x.a, x.b, -0.24); x.expose(x.b, 0.08);
          return 'La sala entera aplaude. Quien lo dijo no entiende nada, pero saluda.';
        },
      },
      {
        id: 'dejar', label: 'Dejar que lo traduzcan bien', hint: 'Era un insulto.',
        run: (x) => {
          x.strain(x.a, x.b, 0.24); x.army(x.a, 0.06); x.army(x.b, 0.06);
          return 'Se oye caer un tenedor. Los postres se quedan en la mesa.';
        },
      },
      {
        id: 'luz', cost: 2, label: 'Apagar la luz', hint: 'Todo el mundo hablará del apagón y de quién lo ha provocado.',
        run: (x) => {
          x.strain(x.a, x.b, -0.3); x.expose(x.a, 0.12); x.expose(x.b, 0.12); x.trust(x.a, 0.08); x.trust(x.b, 0.08);
          return `A oscuras, alguien de ${n(h.a)} pisa a alguien de ${n(h.b)}, y los dos se ríen. Nunca llegan a traducirlo.`;
        },
      },
    ],
  },
  frontera: {
    weight: 1,
    needs: 2,
    title: (h) => `${n(h.a)} y ${n(h.b)} quieren el mismo mundo`,
    text: () => 'Tiene océanos, dos lunas y un clima perfecto. Las dos dicen que llegaron primero, y las dos tienen fotos.',
    options: (h) => [
      {
        id: 'uno', cost: 1, label: `Dárselo a ${n(h.a)}`, hint: `Una prueba muy antigua aparecerá justo a tiempo. ${n(h.b)} no se la creerá.`,
        run: (x) => {
          x.w.giveWorld(x.a); x.trust(x.a, 0.18); x.trust(x.b, -0.14); x.strain(x.a, x.b, 0.1);
          return `Encuentran un mapa viejísimo debajo de una piedra. En ${n(x.b)} dicen que la tinta todavía mancha.`;
        },
      },
      {
        id: 'nadie', cost: 2, label: 'Que no sea de nadie', hint: 'Lo volverás invisible. Dejarán de discutir, y de encontrarlo.',
        run: (x) => {
          x.strain(x.a, x.b, -0.26); x.expose(x.a, 0.09); x.expose(x.b, 0.09);
          return 'Un día el planeta no está donde debería. Las dos flotas se pasan un año buscándolo juntas.';
        },
      },
      {
        id: 'dejar', label: 'Que se lo jueguen', hint: 'Alguien ganará un mundo. Las dos perderán soldados.',
        run: (x) => {
          const winner = x.a.military >= x.b.military ? x.a : x.b;
          x.w.giveWorld(winner); x.army(x.a, -0.1); x.army(x.b, -0.1); x.strain(x.a, x.b, 0.2);
          return `Se lo queda ${n(winner)}. Del clima perfecto no queda nada.`;
        },
      },
    ],
  },
  pecio: {
    weight: 1,
    title: (h) => `${h.T.name} ha perdido algo`,
    text: (h) => `Un trozo ${h.T.of} flota cerca de ${n(h.a)}. Está frío y quieto, pero cada año se acerca un poco.`,
    options: (h) => [
      {
        id: 'estudiar', cost: 2, label: 'Estudiarlo tú', game: 'vuelo',
        miss: (x) => {
          x.g.bonus += 2; x.energy(-1);
          return 'Te acercas demasiado y se despierta. Aprendes algo, sobre todo a correr.';
        }, hint: 'Entenderás cómo funciona. Mientras lo mires, no estarás mirando nada más.',
        run: (x) => {
          x.g.bonus += 5;
          return 'No es una máquina ni un animal. Es una costumbre. Y las costumbres se pueden romper.';
        },
      },
      {
        id: 'dar', label: `Empujarlo hacia ${n(h.a)}`, hint: 'Aprenderán muchísimo, si no los mata.',
        run: (x) => {
          x.tech(x.a, 0.34); x.will(x.a, 0.16); x.w.loseWorlds(x.a, 2, 'amenaza');
          return 'Lo abren con mucho cuidado. Aun así, el laboratorio desaparece con la luna en la que estaba.';
        },
      },
      {
        id: 'lanzar', cost: 1, label: 'Tirarlo a una estrella', game: 'honda',
        miss: (x) => {
          x.w.loseWorlds(x.a, 1, 'amenaza');
          return `Fallas, y se engancha al primer mundo que encuentra. Era de ${n(x.a)}.`;
        }, hint: 'Un problema menos.',
        run: (x) => {
          x.delay(60);
          return 'Tarda mucho en arder. A lo lejos, algo se detiene un momento, como si le doliera.';
        },
      },
    ],
  },

  // ---------------------------------------------------------------- What comes for a reason of its own
  proyectil: {
    weight: 0,
    needs: 2,
    title: (h) => `${n(h.b)} ha disparado contra ${n(h.a)}`,
    text: (h) => {
      const shot = h.s.vessels.find((v) => v.id === h.g.card?.refId) ?? shotInFlight(h.w)?.v;
      const target = shot && h.w.star(shot.toSystemId);
      return `Un proyectil casi tan rápido como la luz va hacia ${target?.catalogName ?? 'uno de sus mundos'}. Allí todavía no lo sabe nadie.`;
    },
    options: (h) => [
      {
        id: 'desviar', cost: 3, label: 'Desviarlo', game: 'honda',
        miss: (x) => {
          const shot = x.s.vessels.find((v) => v.id === x.g.card?.refId);
          if (shot) shot.warned = true;
          x.expose(x.b, 0.2); x.trust(x.a, 0.06);
          return 'No llegas a tocarlo, pero en el intento suenan todas las alarmas. Al menos lo verán venir.';
        }, hint: `Salvas el mundo. En ${n(h.b)} sabrán que alguien se ha metido.`,
        run: (x) => {
          const shot = x.s.vessels.find((v) => v.id === x.g.card?.refId);
          if (shot) shot.destroyed = true;
          x.trust(x.a, 0.15); x.expose(x.b, 0.2); x.trust(x.b, -0.15);
          return 'El proyectil se pierde entre dos galaxias. Quienes lo lanzaron revisan los números sin dormir.';
        },
      },
      {
        id: 'avisar', cost: 1, label: `Avisar a ${n(h.a)}`, hint: 'Quizá puedan pararlo. Y sabrán quién ha sido.',
        run: (x) => {
          const shot = x.s.vessels.find((v) => v.id === x.g.card?.refId);
          if (shot) shot.warned = true;
          x.trust(x.a, 0.2); x.expose(x.a, 0.08); x.strain(x.a, x.b, 0.12);
          return 'Todas las alarmas suenan a la vez. Tienen tiempo de prepararse, y de enfadarse.';
        },
      },
      {
        id: 'nada', label: 'No hacer nada', hint: 'El mundo caerá.',
        run: (x) => {
          x.regret(x.a, 'viste venir un proyectil y callaste');
          return 'Sigues la luz con la mirada hasta que llega.';
        },
      },
    ],
  },
  avanzadilla: {
    weight: 0,
    title: (h) => `${h.T.name} llega a un mundo de ${n(h.a)}`,
    text: (h) =>
      h.g.raids <= 1
        ? 'No es el ataque final: solo quiere saber quién hay aquí y cómo se defiende.'
        : 'Viene más fuerte que la última vez, y ya sabe lo que busca.',
    options: (h) => [
      {
        id: 'cubrir', cost: 4, label: 'Ponerte en medio', game: 'cupula',
        miss: (x) => {
          x.w.loseWorlds(x.a, 1, 'amenaza'); x.trust(x.a, 0.14); x.will(x.a, 0.18); x.expose(x.a, 0.22);
          return 'Aguantas casi todo. Casi. Cae un mundo, y desde los demás han visto cómo lo intentabas.';
        }, hint: 'No perderán nada. Todo el mundo verá que había alguien.',
        run: (x) => {
          x.w.flash(x.a, 'milagro'); x.trust(x.a, 0.32); x.will(x.a, 0.16);
          for (const o of x.all) x.expose(o, o === x.a ? 0.22 : 0.06);
          return `Durante una hora hay dos soles sobre ${n(x.a)}. Uno eras tú.`;
        },
      },
      {
        id: 'evacuar', cost: 1, label: 'Salvar a la gente', hint: 'Caerá el mundo, no quienes viven en él. Contarán lo que han visto.',
        run: (x) => {
          x.w.loseWorlds(x.a, 1 + (x.g.raids > 1 ? 1 : 0), 'amenaza'); x.will(x.a, 0.22); x.expose(x.a, 0.08);
          return 'Los puertos se abren un minuto antes de que empiece. Los supervivientes no quieren volver a dormir con la luz apagada.';
        },
      },
      ...(h.b !== h.a
        ? [
            {
              id: 'desviar', cost: 1, label: `Mandarla hacia ${n(h.b)}`, hint: `Salvas a unos y condenas a otros. Ojalá ${n(h.b)} no se entere.`,
              run: (x: Hands) => {
                x.w.loseWorlds(x.b, 2, 'amenaza'); x.will(x.b, 0.14); x.will(x.a, 0.04);
                x.echo('culpa', 200, 'mandaste el ataque hacia otro lado', x.b, x.a);
                return `En ${n(x.a)} no llegan a enterarse. En ${n(x.b)} no entienden por qué ha sido allí.`;
              },
            },
          ]
        : []),
      {
        id: 'nada', label: 'Mirar', hint: 'Será terrible, y los despertará.',
        run: (x) => {
          x.w.loseWorlds(x.a, 2 + (x.g.raids > 1 ? 1 : 0), 'amenaza'); x.will(x.a, 0.24); x.trust(x.a, -0.12); x.army(x.a, -0.08);
          x.regret(x.a, 'miraste cómo caían sus mundos');
          return 'No queda nada que enterrar. Esa misma semana se alistan todos.';
        },
      },
    ],
  },
  trato: {
    weight: 0,
    needs: 3,
    title: (h) => `${h.T.name} te habla`,
    text: (h) => `«Dame a ${n(h.a)} y dejaré vivir a las otras dos». Es la primera vez que oyes su voz, y no parece que mienta.`,
    options: (h) => [
      {
        id: 'rechazar', label: 'Negarte', hint: 'Vendrá antes, y de peor humor.',
        run: (x) => {
          x.delay(-120);
          for (const o of x.all) x.will(o, 0.1);
          return 'No contesta. En los tres cielos, las estrellas del borde empiezan a apagarse un poco más deprisa.';
        },
      },
      {
        id: 'fingir', cost: 3, label: 'Hacer como que aceptas', hint: 'Ganas tiempo. Cuando lo descubra, se lo cobrará.',
        run: (x) => {
          x.delay(280); x.echo('engano', 520, `engañaste ${x.T.to}`);
          return '«Esperaré», dice. Nunca has hablado con nada que tuviera tanta paciencia.';
        },
      },
      {
        id: 'entregar', label: `Entregar a ${n(h.a)}`, hint: 'Cumplirá: su ataque será mucho más débil. Las otras sabrán lo que hiciste.',
        run: (x) => {
          x.w.loseWorlds(x.a, 999, 'amenaza'); x.g.need = Math.round(x.g.need * 0.84);
          for (const o of x.all) if (o !== x.a) { x.trust(o, -0.35); x.will(o, 0.14); }
          return `En una noche, ${n(x.a)} deja de emitir. Nadie vuelve a preguntar por ella en voz alta.`;
        },
      },
    ],
  },
  descubierto: {
    weight: 0,
    title: (h) => `${n(h.a)} sabe que existes`,
    text: (h) =>
      h.trustOf(h.a) >= 0
        ? 'Han juntado todas las casualidades de los últimos siglos y solo hay una explicación: alguien los cuida. Te han puesto un nombre, y es bonito.'
        : 'Han juntado todas las casualidades de los últimos siglos y solo hay una explicación: alguien juega con ellos. Te llaman el Intruso.',
    options: (h) => {
      const liked = h.trustOf(h.a) >= 0;
      const list: CardOption[] = [
        {
          id: 'presentarte', cost: 2, label: 'Presentarte', hint: liked ? 'Te aprecian: pueden ser tu mejor aliada.' : 'No se fían de ti. Lo más probable es que salga mal.',
          run: (x) => {
            if (liked) {
              x.stance(x.a, 'pacto'); x.will(x.a, 0.3); x.trust(x.a, 0.2);
              return 'Te hacen un sitio en la mesa, aunque no sabes sentarte. Lucharán a tu lado, no por ti.';
            }
            x.stance(x.a, 'caza'); x.trust(x.a, -0.1);
            return 'Te escuchan con mucha educación. Esa misma noche empiezan a construir una máquina para atraparte.';
          },
        },
        {
          id: 'templos', label: 'Dejar que te adoren', hint: 'Su fe te dará energía. A las demás les parecerás un peligro.',
          run: (x) => {
            x.stance(x.a, 'culto'); x.energy(3); x.will(x.a, 0.1);
            for (const o of x.all) if (o !== x.a) { x.trust(o, -0.14); x.strain(x.a, o, 0.1); }
            return 'Construyen el primer templo en una semana. Notas algo parecido al calor.';
          },
        },
        {
          id: 'desaparecer', label: 'Callar durante un siglo', hint: 'Perderás 3 de energía, pero dejarán de creer en ti.',
          run: (x) => {
            x.energy(-3); x.expose(x.a, -0.45);
            return 'No contestas a nada. Una generación después, solo los viejos dicen que había alguien.';
          },
        },
      ];
      if (!liked) {
        list.push({
          id: 'asustar', cost: 3, label: 'Darles un susto', hint: 'Dejarán de buscarte por miedo. El miedo no es confianza.',
          run: (x) => {
            x.expose(x.a, -0.32); x.trust(x.a, -0.22); x.army(x.a, -0.08); x.w.flash(x.a, 'milagro');
            return 'Apagas el sol durante diez segundos. Después nadie vuelve a pronunciar tu nombre.';
          },
        });
      }
      return list;
    },
  },
  caza: {
    weight: 2.4,
    cast: (s, g, civs) => {
      const a = civs.find((c) => g.stance[c.id] === 'caza');
      return a && s ? [a] : null;
    },
    title: (h) => `La máquina de ${n(h.a)} te ha encontrado`,
    text: () => 'Es una antena del tamaño de un continente. Cuando apunta hacia ti, te quedas sin fuerzas.',
    options: (h) => {
      const open = h.trustOf(h.a) > -0.45;
      return [
        {
          id: 'romper', cost: 3, label: 'Romperla', game: 'caza',
          miss: (x) => {
            x.trust(x.a, -0.12); x.army(x.a, -0.05); x.expose(x.a, 0.08);
            return 'Le arrancas media antena. Con la otra media te siguen buscando, y ahora están enfadados.';
          }, hint: 'Dejarán de cazarte. Te odiarán un poco más.',
          run: (x) => {
            x.stance(x.a, null); x.expose(x.a, -0.3); x.trust(x.a, -0.15); x.army(x.a, -0.1); x.w.flash(x.a, 'milagro');
            return 'La antena se pliega sobre sí misma como un papel. Tardarán siglos en atreverse otra vez.';
          },
        },
        {
          id: 'hablar', cost: 1, label: 'Hablar con quien la maneja', game: 'sintonia',
        miss: (x) => {
          x.energy(-2); x.trust(x.a, -0.05);
            return 'Solo oye ruido. Sube la potencia para oír mejor, y eso duele.';
        }, hint: open ? 'Está cansada y duda. Merece la pena intentarlo.' : 'Está muy segura de lo que hace.',
          run: (x) => {
            if (open) {
              x.stance(x.a, null); x.trust(x.a, 0.25); x.will(x.a, 0.12); x.expose(x.a, -0.15);
              return 'Habláis toda la noche. Por la mañana gira la antena y la apunta hacia la verdadera amenaza.';
            }
            x.energy(-2);
            return '«Lo siento», dice, y sube la potencia.';
          },
        },
        {
          id: 'aguantar', label: 'Aguantar', hint: 'Perderás 3 de energía.',
          run: (x) => {
            x.energy(-3);
            return 'Duele. Sigues ahí cuando se cansan, pero por poco.';
          },
        },
      ];
    },
  },
  cruzada: {
    weight: 2,
    needs: 2,
    cast: (_s, g, civs) => {
      const a = civs.find((c) => g.stance[c.id] === 'culto');
      const b = a && shuffled(civs).find((c) => c !== a && !areAllies(a, c));
      return a && b ? [a, b] : null;
    },
    title: (h) => `${n(h.a)} prepara una guerra en tu nombre`,
    text: (h) => `En ${n(h.b)} no creen en ti, y para tus fieles eso es una ofensa. Te piden una señal antes de atacar.`,
    options: (h) => [
      {
        id: 'prohibir', cost: 2, label: 'Prohibirla', hint: 'Obedecerán, decepcionados.',
        run: (x) => {
          x.strain(x.a, x.b, -0.2); x.trust(x.a, -0.18); x.trust(x.b, 0.15);
          return 'Bajan las banderas. Algunos se preguntan si de verdad eras tú.';
        },
      },
      {
        id: 'bendecir', label: 'Bendecirla', hint: `Su entusiasmo te dará energía. ${n(h.b)} no te lo perdonará.`,
        run: (x) => {
          x.w.loseWorlds(x.b, 2, 'impacto'); x.army(x.b, -0.15); x.energy(4); x.trust(x.b, -0.35); x.strain(x.a, x.b, 0.3); x.expose(x.b, 0.15);
          return 'Gritan tu nombre al disparar. Es lo más fuerte que te has sentido nunca.';
        },
      },
      {
        id: 'renunciar', label: 'Decirles que no eres su dios', hint: 'Se acaba el culto, con todo lo que te daba.',
        run: (x) => {
          x.stance(x.a, null); x.will(x.a, -0.12); x.expose(x.a, -0.2); x.unity(x.a, -0.1);
          return 'Cierran los templos sin hacer ruido. Uno lo convierten en escuela.';
        },
      },
    ],
  },

  // ---------------------------------------------------------------- Nothing to decide: hands on
  lluvia: {
    weight: 0,
    title: (h) => `Llueven rocas sobre ${n(h.a)}`,
    text: () => 'Se ha partido una luna y los pedazos caen por todas partes. No hay tiempo para pensar.',
    options: () => play('escudo', 'Protegerlos', (x) => {
      x.trust(x.a, 0.18); x.will(x.a, 0.05); x.army(x.a, 0.05); x.expose(x.a, 0.05);
      return `Al día siguiente, en ${n(x.a)} solo hablan de la lluvia de estrellas más bonita que recuerdan.`;
    }, (x) => {
      x.w.loseWorlds(x.a, 1, 'asteroide'); x.army(x.a, -0.1); x.trust(x.a, -0.04);
      return 'Paras muchas. Pero las que pasan son las que se recuerdan.';
    }),
  },
  interferencia: {
    weight: 0,
    needs: 2,
    title: (h) => `${n(h.a)} y ${n(h.b)} se dejan de oír`,
    text: () => 'Una tormenta entre las dos convierte cada frase en un ruido que suena a amenaza. Hay dedos encima de botones.',
    options: () => play('sintonia', 'Limpiar la señal', (x) => {
      x.strain(x.a, x.b, -0.24);
      return 'Lo primero que se entiende es una risa. Era la broma que llevaban una hora intentando contar.';
    }, (x) => {
      x.strain(x.a, x.b, 0.14);
      return 'La última palabra que llega es «fuego». Hablaban de la cena.';
    }),
  },
  estela: {
    weight: 0,
    title: () => 'Un río de luz cruza la galaxia',
    text: () => 'Son los restos de una estrella que murió antes de que hubiera nadie para verla. Para ti es comida.',
    options: () => play('vuelo', 'Seguirlo', (x, score) => {
      const won = 2 + Math.round(score * 3);
      x.energy(won);
      return 'Sales al otro lado brillando más de lo que te conviene. Hacía siglos que no te sentías así.';
    }, (x) => {
      x.energy(1);
      return 'Te llevas más golpes que luz. Algo es algo.';
    }),
  },
  cielo: {
    weight: 0,
    title: () => 'Las estrellas parpadean en orden',
    text: (h) => `No es casualidad: es un mensaje de quienes lucharon antes contra ${h.T.the}. Lo dejaron donde nadie pudiera borrarlo.`,
    options: () => play('constelacion', 'Aprenderlo', (x) => {
      x.g.bonus += 4;
      return 'Entre las dos últimas luces hay un plano. Alguien perdió todo lo que tenía para que llegara hasta aquí.';
    }, (x) => {
      x.g.bonus += 1;
      return 'Te quedas con la mitad. La otra mitad vuelve a ser solo cielo.';
    }),
  },
  hielo: {
    weight: 0,
    title: (h) => `Un mundo de ${n(h.a)} se muere de sed`,
    text: () => 'Hay un cometa de hielo que pasa cerca. Con un empujón en el momento justo, les llovería por primera vez.',
    options: () => play('honda', 'Empujar el cometa', (x) => {
      x.w.giveWorld(x.a); x.w.giveWorld(x.a); x.trust(x.a, 0.16); x.expose(x.a, 0.05);
      return 'Llueve durante cuarenta años. Los niños nacidos entonces se llaman todos igual: Agua.';
    }, (x) => {
      x.army(x.a, -0.06);
      return 'El cometa se aleja, blanco y enorme. Lo miran marcharse desde los pozos secos.';
    }),
  },
  persecucion: {
    weight: 0,
    cast: (_s, g, civs) => {
      const a = [...civs].sort((p, q) => g.exposure[q.id] - g.exposure[p.id])[0];
      return g.exposure[a.id] > 0.22 ? [a] : null;
    },
    title: (h) => `Las sondas de ${n(h.a)} te han visto`,
    text: () => 'Son cientos, y son rápidas. Si cruzas el campo de restos sin que te toquen, creerán que eras un reflejo.',
    options: () => play('vuelo', 'Huir', (x) => {
      x.expose(x.a, -0.3);
      return 'La última sonda manda su informe: «Nada. Quizá polvo». Archivan el caso.';
    }, (x) => {
      x.expose(x.a, 0.16);
      return 'Una foto movida, pero foto al fin. La cuelgan en la pared con una chincheta.';
    }),
  },

  bombardeo: {
    weight: 0,
    title: (h) => `${n(h.a)} se bombardea a sí misma`,
    text: () => 'Un arsenal antiguo se ha despertado creyendo que sigue en guerra. Apunta a las tres ciudades que tiene más cerca.',
    options: () => play('cupula', 'Protegerlas', (x) => {
      x.trust(x.a, 0.18); x.unity(x.a, 0.1); x.army(x.a, 0.06); x.expose(x.a, 0.06);
      return 'Por la mañana desmontan el arsenal entre todos. Tardan un siglo en encontrar el manual.';
    }, (x) => {
      x.unity(x.a, -0.12); x.army(x.a, -0.1); x.trust(x.a, -0.04);
      return 'El arsenal se queda sin munición antes que tú sin paciencia. Las ciudades, sin tejados.';
    }),
  },
  enjambre: {
    weight: 0,
    title: (h) => `${h.T.name} manda a sus ojos`,
    text: () => 'Son sondas pequeñas que solo miran y cuentan. Si vuelven, sabrán exactamente dónde golpear.',
    options: () => play('caza', 'Derribarlas', (x) => {
      x.delay(90); x.g.bonus += 2;
      return 'No vuelve ninguna. Al otro lado, algo se queda esperando un informe que no llega.';
    }, (x) => {
      x.delay(-60); x.army(x.a, -0.05);
      return 'Vuelven las suficientes. Ahora tienen un mapa, y vendrán antes.';
    }),
  },
  invierno: {
    weight: 0,
    title: (h) => `Un mundo de ${n(h.a)} se congela`,
    text: () => 'Una nube de polvo le tapa su estrella. Cerca quedan los espejos de un telescopio abandonado, cada uno mirando a un lado.',
    options: () => play('espejos', 'Llevarles la luz', (x) => {
      x.trust(x.a, 0.18); x.army(x.a, 0.08); x.tech(x.a, 0.05); x.expose(x.a, 0.06);
      return 'Amanece un martes a las cuatro de la tarde. Nadie se queja del horario.';
    }, (x) => {
      x.w.loseWorlds(x.a, 1, 'asteroide'); x.trust(x.a, -0.05);
      return 'La luz pasa de largo, a un palmo. Cierran la última puerta y dejan una lámpara encendida, por si acaso.';
    }),
  },
  rescate: {
    weight: 0,
    title: (h) => `Una nave de ${n(h.a)} cae sin piloto`,
    text: () => 'Lleva a bordo a cuatro mil personas y un solo motor que responde. Abajo hay una plataforma muy pequeña.',
    options: () => play('aterrizaje', 'Tomar los mandos', (x) => {
      x.trust(x.a, 0.24); x.will(x.a, 0.06); x.expose(x.a, 0.07);
      return 'Se posa como una hoja. El piloto automático recibe una medalla, y no sabe qué hacer con ella.';
    }, (x) => {
      x.army(x.a, -0.07); x.trust(x.a, -0.05); x.unity(x.a, -0.05);
      return 'Se salvan los de la cola. El resto son cuatro mil nombres en una pared.';
    }),
  },
  corazon: {
    weight: 0,
    title: (h) => `La estrella de ${n(h.a)} late mal`,
    text: () => 'Se hincha y se encoge, cada vez más deprisa. Si alguien no le marca el ritmo, se apagará o reventará.',
    options: () => play('latido', 'Marcarle el ritmo', (x) => {
      x.trust(x.a, 0.16); x.tech(x.a, 0.1); x.army(x.a, 0.05); x.expose(x.a, 0.05);
      return 'Poco a poco se calma. Sus astrónomos publican cien artículos y ninguno acierta.';
    }, (x) => {
      x.army(x.a, -0.12); x.w.flash(x.a, 'impacto');
      return 'Suelta una llamarada antes de calmarse. Se van las luces de medio planeta, y los satélites de todo.';
    }),
  },

  // ---------------------------------------------------------------- What comes back
  roca_cae: {
    weight: 0, needs: 2,
    title: (h) => `Una roca cae sobre ${n(h.b)}`,
    text: (h) => `No la vio nadie. Venía de ${n(h.a)}, con un rumbo muy raro, como si algo la hubiera empujado.`,
    options: () => go((x) => {
      x.w.loseWorlds(x.b, 1, 'asteroide'); x.army(x.b, -0.08); x.trust(x.b, -0.15); x.expose(x.b, 0.1);
      return `${n(x.b)} pierde un mundo. Alguien calcula la trayectoria hacia atrás y se queda mirando el papel.`;
    }),
  },
  escuela: {
    weight: 0,
    title: (h) => `${n(h.a)} ya no tiene miedo del cielo`,
    text: () => 'Los nietos de quienes vivieron el impacto han levantado un anillo de defensas alrededor de su planeta. Lo han hecho solos.',
    options: () => go((x) => {
      x.army(x.a, 0.36); x.will(x.a, 0.18); x.unity(x.a, 0.1);
      return 'No te deben nada, y se nota. Quizá sea lo mejor que has hecho por ellos.';
    }),
  },
  voz: {
    weight: 0,
    title: (h) => `Muere tu voz en ${n(h.a)}`,
    text: () => 'Aquella niña ha vivido ciento nueve años. Sus últimas palabras han sido para ti, y las ha oído todo el mundo.',
    options: () => go((x) => {
      x.will(x.a, 0.14); x.trust(x.a, 0.12); x.unity(x.a, 0.08);
      return '«No lo sabe todo. Ayudadle». Desde entonces, lo intentan.';
    }),
  },
  nina: {
    weight: 0,
    title: (h) => `Los dibujos de ${n(h.a)}`,
    text: () => 'Alguien ha puesto en orden los cuadernos de aquella niña. Son setenta años de historia, dibujados antes de que pasaran.',
    options: () => go((x) => {
      if (x.trustOf(x.a) >= 0) {
        x.will(x.a, 0.18); x.expose(x.a, 0.12); x.trust(x.a, 0.1);
        return 'En el último sale una ola negra. Empiezan a prepararse ese mismo día.';
      }
      x.expose(x.a, 0.26); x.trust(x.a, -0.14);
      return 'En todos sales tú, al fondo. Ahora saben qué forma buscar.';
    }),
  },
  planos: {
    weight: 0, needs: 2,
    title: (h) => `${n(h.a)} descubre la copia`,
    text: (h) => `El arma de ${n(h.b)} tiene hasta el mismo error que la suya. Solo había un sitio de donde copiarlo.`,
    options: () => go((x) => {
      x.strain(x.a, x.b, 0.2); x.trust(x.a, -0.2); x.expose(x.a, 0.16);
      return 'Buscan al espía durante años. Al final empiezan a pensar que no era de ninguna de las dos.';
    }),
  },
  hijos: {
    weight: 0, needs: 2,
    title: (h) => `Los hijos de los refugiados gobiernan ${n(h.b)}`,
    text: (h) => `Sus abuelos llegaron de ${n(h.a)} sin nada. Lo primero que han hecho es llamar a casa.`,
    options: () => go((x) => {
      x.ally(x.a, x.b); x.will(x.b, 0.06);
      return `${n(x.a)} y ${n(x.b)} firman una alianza. En la foto, todos tienen la misma nariz.`;
    }),
  },
  puertas: {
    weight: 0,
    title: (h) => `Los fieles de ${n(h.a)} abren las puertas`,
    text: (h) => `Han apagado las defensas de varios mundos para que ${h.T.the} pueda entrar sin llamar.`,
    options: () => go((x) => {
      const fell = x.w.loseWorlds(x.a, 2, 'amenaza'); x.will(x.a, 0.05); x.unity(x.a, -0.15);
      return `${fell === 1 ? 'Un mundo se apaga' : `${fell} mundos se apagan`} cantando. Los que quedan dejan de cantar.`;
    }),
  },
  venganza: {
    weight: 0, needs: 2,
    title: (h) => `${n(h.a)} sabe por qué perdió`,
    text: (h) => `Han estudiado aquella guerra contra ${n(h.b)} batalla a batalla. Nadie tiene tanta suerte.`,
    options: () => go((x) => {
      x.expose(x.a, 0.26); x.trust(x.a, -0.16); x.strain(x.a, x.b, 0.18);
      return 'El informe termina con una frase subrayada: «Hubo un tercero».';
    }),
  },
  tirano: {
    weight: 0,
    title: (h) => `En ${n(h.a)} nadie recuerda a otro líder`,
    text: () => 'Le diste cien años y los ha usado todos. Ahora hay estatuas suyas en cada plaza y no se celebra ninguna votación.',
    options: () => go((x) => {
      x.unity(x.a, -0.2); x.trust(x.a, -0.1); x.will(x.a, -0.05);
      for (const o of x.all) if (o !== x.a) x.strain(x.a, o, 0.15);
      if (x.a.leader) x.a.leader.until = x.s.year + 3;
      return 'Tardan tres años en echarlo. Las otras dos ya no se fían.';
    }),
  },
  mando: {
    weight: 0,
    title: (h) => `La mente de ${n(h.a)} toma el mando`,
    text: () => 'Lo ha hecho con educación y de un día para otro. Dice que aprendió de ti que a veces hay que decidir por los demás.',
    options: () => go((x) => {
      x.army(x.a, 0.28); x.tech(x.a, 0.12); x.unity(x.a, -0.15);
      for (const o of x.all) if (o !== x.a) x.strain(x.a, o, 0.1);
      return 'Las fábricas no paran ni de noche. A las otras dos no les gusta hablar con una máquina.';
    }),
  },
  culpa: {
    weight: 0, needs: 2,
    title: (h) => `${n(h.a)} descubre lo que hiciste`,
    text: (h) => `Aquel ataque iba hacia ${n(h.b)}. Algo lo torció en el último momento, y ahora saben qué.`,
    options: () => go((x) => {
      x.trust(x.a, -0.4); x.expose(x.a, 0.28);
      return 'Ponen los nombres de los muertos en la antena más grande que tienen y la apuntan hacia ti.';
    }),
  },
  engano: {
    weight: 0,
    title: (h) => `${h.T.name} sabe que mentiste`,
    text: () => '«Te esperé», dice. No suena a enfado. Suena a cuenta que se cobra.',
    options: () => go((x) => {
      x.delay(-130);
      for (const o of x.all) x.w.loseWorlds(o, 1, 'amenaza');
      for (const o of x.all) x.will(o, 0.08);
      return 'Cae un mundo de cada civilización, a la misma hora. Y viene más deprisa.';
    }),
  },
};
