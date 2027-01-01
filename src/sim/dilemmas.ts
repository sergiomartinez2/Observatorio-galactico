import { CIV_IDS, LY_PER_UNIT } from './constants';
import { governmentAggression, mostAggressiveFaction, mostPeacefulFaction, putInCharge, shiftTechnology, stageProgress, stirAggression } from './history';
import { appointLeader, remember } from './leaders';
import type {
  ChronicleCategory,
  Civilization,
  CivId,
  Dilemma,
  DilemmaKind,
  GameResult,
  SimulationSnapshot,
  StarSystem,
  StrikeKind,
} from '../types/simulation';

/*
 * Moments in which the observer can take part. Each one comes out of something that is really
 * happening, and every answer, silence included, has consequences that stay in the history.
 */

export interface DilemmaWorld {
  state: SimulationSnapshot;
  star(id: string | null | undefined): StarSystem | undefined;
  log(
    category: ChronicleCategory,
    title: string,
    detail: string,
    opts: { civId?: CivId; systemId?: string; x?: number; y?: number; critical?: boolean }
  ): void;
  syncRelations(a: Civilization, b: Civilization): void;
  loseWorlds(civ: Civilization, count: number, kind?: StrikeKind): number;
}

export interface DilemmaOutcome {
  title: string;
  detail: string;
}

const alive = (w: DilemmaWorld) => CIV_IDS.map((id) => w.state.civilizations[id]).filter((c) => !c.defeated);
const pick = <T,>(list: T[]): T | undefined => list[Math.floor(Math.random() * list.length)];

/** How much a civilization relies on the voice that sometimes speaks to it, from -1 to 1. */
export function trustIn(state: SimulationSnapshot, civ: CivId): number {
  return state.observer?.trust[civ] ?? 0;
}

function changeTrust(w: DilemmaWorld, civ: CivId, amount: number): void {
  const observer = (w.state.observer ??= { trust: {}, decisions: 0 });
  observer.trust[civ] = Math.max(-1, Math.min(1, (observer.trust[civ] ?? 0) + amount));
}

type Draft = Omit<Dilemma, 'id' | 'year' | 'kind'>;

const NOTHING = { id: 'nada', label: 'No intervenir', hint: 'Que la historia siga su curso.' };

const FINDERS: Record<DilemmaKind, (w: DilemmaWorld) => Draft | null> = {
  ataque(w) {
    const shot = pick(
      w.state.vessels.filter((v) => {
        const target = w.star(v.toSystemId);
        return v.kind === 'rkv' && v.civId && !v.warned && target?.ownerId && target.ownerId !== v.civId;
      })
    );
    if (!shot?.civId) return null;
    const target = w.star(shot.toSystemId)!;
    const attacker = w.state.civilizations[shot.civId];
    const victim = w.state.civilizations[target.ownerId!];
    const years = Math.max(1, Math.round((Math.hypot(target.x - shot.x, target.y - shot.y) * LY_PER_UNIT) / shot.speedC));
    if (years < 12) return null;
    return {
      civId: victim.id,
      otherId: attacker.id,
      refId: shot.id,
      title: `Un proyectil va hacia ${target.catalogName}`,
      text: `Lo ha lanzado ${attacker.shortName} y llegará dentro de ${years} años. En ${victim.shortName} nadie lo sabe todavía.`,
      options: [
        { id: 'avisar', label: `Avisar a ${victim.shortName}`, hint: 'Podrán prepararse, aunque no es seguro que lo paren.' },
        { id: 'desviar', label: 'Desviarlo', hint: `Nadie morirá, pero ${attacker.shortName} sabrá que hay alguien más.` },
        NOTHING,
      ],
    };
  },

  guerra_civil(w) {
    const civ = alive(w).find((c) => c.politicalState === 'Guerra Civil' && c.crisisTimerYears > 12);
    if (!civ) return null;
    const hawks = mostAggressiveFaction(civ);
    const doves = mostPeacefulFaction(civ);
    if (hawks.id === doves.id) return null;
    return {
      civId: civ.id,
      title: `${civ.shortName} se rompe por dentro`,
      text: `En su guerra civil se enfrentan ${hawks.name}, que quiere mandar por la fuerza, y ${doves.name}, que busca un acuerdo. Un empujón decidiría quién gana.`,
      options: [
        { id: 'paz', label: `Ayudar a ${doves.name}`, hint: 'Un gobierno más pacífico, pero con menos ejército.' },
        { id: 'fuerza', label: `Ayudar a ${hawks.name}`, hint: 'La guerra acaba antes y sale un gobierno duro y armado.' },
        NOTHING,
      ],
    };
  },

  mentira(w) {
    for (const civ of alive(w)) {
      const lie = civ.memories?.find((m) => m.hiddenUntil !== undefined && m.hiddenUntil > w.state.year + 5);
      if (!lie || w.state.civilizations[lie.about].defeated) continue;
      const liar = w.state.civilizations[lie.about];
      return {
        civId: civ.id,
        otherId: liar.id,
        title: `${liar.shortName} ha mentido a ${civ.shortName}`,
        text: `Firmaron un acuerdo, pero has oído lo que ${liar.shortName} dice en privado: no piensa cumplirlo.`,
        options: [
          { id: 'contarlo', label: `Contárselo a ${civ.shortName}`, hint: 'Sabrán la verdad, y se enfadarán.' },
          { id: 'presionar', label: `Presionar a ${liar.shortName}`, hint: 'Quizá cumplan si saben que alguien los vigila.' },
          { ...NOTHING, label: 'Guardar el secreto', hint: 'La mentira puede tardar un siglo en salir a la luz.' },
        ],
      };
    }
    return null;
  },

  mediar(w) {
    const civs = alive(w);
    for (const a of civs) {
      for (const b of civs) {
        const ab = a.knownContacts[b.id];
        const ba = b.knownContacts[a.id];
        if (a.id >= b.id || !ab || !ba || ab.hostility + ba.hostility < 1.15) continue;
        return {
          civId: a.id,
          otherId: b.id,
          title: `${a.shortName} y ${b.shortName} van hacia la guerra`,
          text: 'Cada uno espera que el otro dispare primero. Una voz de fuera podría sentarlos a hablar, o convencerlos de que alguien los manipula.',
          options: [
            { id: 'mediar', label: 'Proponer una tregua', hint: 'Sale mejor si ambos confían en ti.' },
            { id: 'favorecer', label: `Dar ventaja a ${a.shortName}`, hint: `Le enseñas dónde es débil ${b.shortName}.` },
            NOTHING,
          ],
        };
      }
    }
    return null;
  },

  escasez(w) {
    const civ = alive(w).find((c) => c.phase >= 2 && (c.minerals ?? 100) < 40);
    if (!civ) return null;
    return {
      civId: civ.id,
      title: `${civ.shortName} se queda sin minerales`,
      text: 'Sus minas se agotan y las fábricas empiezan a parar. Conoces un asteroide lleno de metal que todavía no han visto.',
      options: [
        { id: 'mostrar', label: 'Enseñarles el asteroide', hint: 'Tendrán para mucho tiempo y te lo agradecerán.' },
        { id: 'ensenar', label: 'Enseñarles a gastar menos', hint: 'Les ayuda poco ahora, pero estarán más unidos y sabrán más.' },
        NOTHING,
      ],
    };
  },

  rezagada(w) {
    const civs = alive(w);
    if (civs.length < 2) return null;
    const level = (c: Civilization) => c.phase + stageProgress(c);
    const sorted = [...civs].sort((a, b) => level(a) - level(b));
    const last = sorted[0];
    const first = sorted[sorted.length - 1];
    if (level(first) - level(last) < 1.15 || last.politicalState === 'Guerra Civil') return null;
    return {
      civId: last.id,
      otherId: first.id,
      title: `${last.shortName} se queda atrás`,
      text: `${first.shortName} le lleva siglos de ventaja. Podrías darle los planos de una máquina que tardaría generaciones en inventar.`,
      options: [
        { id: 'regalar', label: 'Darle los planos', hint: 'Dará un gran salto. Quizá se le suba a la cabeza.' },
        { id: 'inspirar', label: 'Darle solo una pista', hint: 'Avanza menos, pero será mérito suyo.' },
        NOTHING,
      ],
    };
  },

  soledad(w) {
    const civ = alive(w).find((c) => c.phase >= 3 && Object.keys(c.knownContacts).length === 0);
    if (!civ) return null;
    return {
      civId: civ.id,
      title: `${civ.shortName} cree que está sola`,
      text: 'Llevan siglos escuchando un cielo en silencio, y algunos empiezan a perder la esperanza. Tú sabes que hay más gente ahí fuera.',
      options: [
        { id: 'senal', label: 'Mandarles una señal', hint: 'Mirarán en la dirección correcta. No hay vuelta atrás.' },
        { id: 'animo', label: 'Animarlos sin decir nada', hint: 'Una luz en el cielo que los una un poco más.' },
        NOTHING,
      ],
    };
  },

  roca(w) {
    const civ = pick(alive(w).filter((c) => c.phase >= 2));
    if (!civ) return null;
    return {
      civId: civ.id,
      title: `Una roca va directa a ${civ.shortName}`,
      text: 'No la ha lanzado nadie: lleva millones de años cayendo. Es del tamaño de una montaña, y en la ciudad de abajo es día de mercado.',
      options: [
        { id: 'parar', label: 'Desviarla tú', hint: 'Todo depende de tu puntería.', game: 'honda' },
        { id: 'avisar', label: 'Avisarles', hint: 'Dispararán con todo. Harán mucho ruido, y quizá no baste.' },
        NOTHING,
      ],
    };
  },

  naufragio(w) {
    const civ = pick(alive(w).filter((c) => c.phase >= 3));
    if (!civ) return null;
    return {
      civId: civ.id,
      title: `Una nave de ${civ.shortName} se ha perdido`,
      text: 'Lleva colonos, semillas y un piano. Ha entrado en un campo de restos sin mapas y sin radio, y les queda aire para tres días.',
      options: [
        { id: 'guiar', label: 'Guiarla tú', hint: 'Vas delante, con una luz, entre los restos.', game: 'vuelo' },
        { id: 'hablar', label: 'Hacerles compañía', hint: 'Una voz en la radio, hasta el final.' },
        NOTHING,
      ],
    };
  },

  plaga(w) {
    const civ = pick(alive(w).filter((c) => c.phase >= 2));
    if (!civ) return null;
    return {
      civId: civ.id,
      title: `Una fiebre recorre ${civ.shortName}`,
      text: 'Empezó en un puerto espacial y ya está en todas partes. Tú ves la cura, pero son siete símbolos y hay que dárselos en orden.',
      options: [
        { id: 'curar', label: 'Dibujarla en las estrellas', hint: 'Si te equivocas de orden, será otra cosa.', game: 'constelacion' },
        { id: 'aislar', label: 'Que se encierren', hint: 'Funcionará. Saldrán más desconfiados.' },
        NOTHING,
      ],
    };
  },

  estrella(w) {
    const civ = pick(alive(w).filter((c) => c.inhabitedSystemIds.length >= 3));
    const home = civ && w.star(civ.homeSystemId);
    if (!civ || !home) return null;
    // The furthest one is also the first to be lost
    const far = (st: StarSystem) => Math.hypot(st.x - home.x, st.y - home.y);
    const star = civ.inhabitedSystemIds
      .map((id) => w.star(id))
      .filter((st): st is StarSystem => st !== undefined && st !== home)
      .sort((a, b) => far(b) - far(a))[0];
    if (!star) return null;
    return {
      civId: civ.id,
      refId: star.id,
      title: `Se apaga la estrella de ${star.catalogName}`,
      text: `Es una colonia de ${civ.shortName}. Cada mañana amanece un poco más tarde, y los más viejos ya no se quitan el abrigo.`,
      options: [
        { id: 'latir', label: 'Hacerla latir', hint: 'Hay que empujarla justo a tiempo, una y otra vez.', game: 'latido' },
        { id: 'mudar', label: 'Que se muden', hint: 'Perderán ese mundo, pero a nadie más.' },
        NOTHING,
      ],
    };
  },

  recado(w) {
    const civs = alive(w);
    const two = pick(civs.flatMap((a) => civs.filter((b) => b !== a && a.knownContacts[b.id] && b.knownContacts[a.id]).map((b) => [a, b] as const)));
    if (!two) return null;
    const [a, b] = two;
    return {
      civId: a.id,
      otherId: b.id,
      title: `Un mensaje de ${a.shortName} llega roto`,
      text: `Iba para ${b.shortName}, pero un púlsar lo ha llenado de ruido. Tal como está, suena a amenaza.`,
      options: [
        { id: 'limpiar', label: 'Limpiar la señal', hint: 'Si afinas bien, se entenderán mejor que nunca.', game: 'sintonia' },
        { id: 'cortar', label: 'Que no llegue', hint: 'Mejor un silencio que un malentendido.' },
        NOTHING,
      ],
    };
  },

  hielo(w) {
    const civ = pick(alive(w).filter((c) => c.phase >= 3 && c.inhabitedSystemIds.length >= 2));
    if (!civ) return null;
    return {
      civId: civ.id,
      title: `Un mundo de ${civ.shortName} se congela`,
      text: 'Una nube de polvo le tapa la luz. Hay viejos espejos flotando por ahí cerca, de alguien que ya no está.',
      options: [
        { id: 'luz', label: 'Llevarles la luz', hint: 'Gira los espejos hasta que llegue.', game: 'espejos' },
        { id: 'abrigo', label: 'Enseñarles a vivir con frío', hint: 'Tardarán más, pero aprenderán algo.' },
        NOTHING,
      ],
    };
  },

  refugiados(w) {
    const civs = alive(w);
    const from = pick(civs.filter((c) => (c.politicalState === 'Guerra Civil' || c.politicalState === 'Crisis Climática') && Object.keys(c.knownContacts).length > 0));
    const to = from && pick(civs.filter((c) => c !== from && from.knownContacts[c.id]));
    if (!from || !to) return null;
    return {
      civId: from.id,
      otherId: to.id,
      title: `Gente de ${from.shortName} llama a la puerta de ${to.shortName}`,
      text: 'Huyen de lo que pasa en su casa. Son miles, en naves que no estaban hechas para llegar tan lejos.',
      options: [
        { id: 'abrir', label: 'Ablandar a los guardias', hint: 'Habrá menos sitio en la mesa, y más gente.' },
        { id: 'cerrar', label: 'Dejar que los echen', hint: `${from.shortName} no lo olvidará.` },
      ],
    };
  },

  artista(w) {
    const civ = pick(alive(w).filter((c) => c.politicalState !== 'Guerra Civil'));
    if (!civ) return null;
    return {
      civId: civ.id,
      title: `Alguien de ${civ.shortName} sueña contigo`,
      text: 'Es artista, vive en una buhardilla y pinta lo que ve al cerrar los ojos. Esta noche, por lo que sea, te ve a ti.',
      options: [
        { id: 'inspirar', label: 'Dejarte ver un poco', hint: 'Un sueño bonito. Alguno atará cabos.' },
        { id: 'susto', label: 'Mirarle fijamente', hint: 'Despertará gritando. Aprenderán a tenerte respeto.' },
        NOTHING,
      ],
    };
  },
};

/** A world is lost or, if there is only one, its people suffer for it. */
function rockFalls(w: DilemmaWorld, civ: Civilization): void {
  if (civ.inhabitedSystemIds.length > 1) w.loseWorlds(civ, 1, 'asteroide');
  else {
    civ.unity = Math.max(0.2, civ.unity - 0.12);
    civ.military *= 0.85;
  }
}

/** Order matters: first what cannot wait. */
const URGENCY: DilemmaKind[] = ['ataque', 'guerra_civil', 'mediar', 'mentira'];
/** And the rest, as it comes. */
const ANY_DAY: DilemmaKind[] = ['escasez', 'soledad', 'rezagada', 'roca', 'naufragio', 'plaga', 'estrella', 'recado', 'hielo', 'refugiados', 'artista'];
/** Asked not long ago. */
const recent: DilemmaKind[] = [];

export function findDilemma(w: DilemmaWorld, lastKind?: DilemmaKind): Dilemma | null {
  const rest = ANY_DAY.filter((k) => !recent.includes(k)).sort(() => Math.random() - 0.5);
  for (const kind of [...URGENCY, ...rest]) {
    // The same question twice in a row would get dull
    if (kind === lastKind || (kind !== 'ataque' && Math.random() < 0.35)) continue;
    const draft = FINDERS[kind](w);
    if (!draft) continue;
    recent.push(kind);
    if (recent.length > 6) recent.shift();
    return { ...draft, id: `dilema-${Math.round(w.state.year)}`, year: w.state.year, kind };
  }
  return null;
}

/** False once what it was about is over, so it can be taken off the screen. */
export function stillStands(w: DilemmaWorld, d: Dilemma): boolean {
  const civ = w.state.civilizations[d.civId];
  if (civ.defeated || (d.otherId && w.state.civilizations[d.otherId].defeated)) return false;
  if (d.kind === 'ataque') return w.state.vessels.some((v) => v.id === d.refId);
  if (d.kind === 'guerra_civil') return civ.politicalState === 'Guerra Civil';
  return w.state.year - d.year < 400;
}

/** `played` is how the minigame went; without it, an ordinary day. */
export function resolveDilemma(w: DilemmaWorld, d: Dilemma, optionId: string, played?: GameResult): DilemmaOutcome {
  const { state } = w;
  const skill = played?.skill ?? 'bien';
  const great = skill === 'gran';
  const civ = state.civilizations[d.civId];
  const other = d.otherId ? state.civilizations[d.otherId] : undefined;
  const home = w.star(civ.homeSystemId);
  const at = { civId: civ.id, systemId: home?.id, x: home?.x, y: home?.y };
  const observer = (state.observer ??= { trust: {}, decisions: 0 });
  observer.decisions++;

  const settle = (title: string, detail: string): DilemmaOutcome => {
    w.log('intervencion', title, detail, at);
    return { title, detail };
  };

  switch (`${d.kind}/${optionId}`) {
    case 'ataque/avisar': {
      const shot = state.vessels.find((v) => v.id === d.refId);
      if (shot) shot.warned = true;
      changeTrust(w, civ.id, 0.35);
      if (other) remember(civ, other.id, 'ataque', -0.45, `${other.shortName} lanzó un ataque por sorpresa`, 'nos atacasteis por sorpresa', state.year);
      return settle(`${civ.shortName} recibe un aviso del cielo`, 'Alguien les ha dicho qué viene y por dónde. Preparan sus defensas a toda prisa.');
    }
    case 'ataque/desviar': {
      const shot = state.vessels.find((v) => v.id === d.refId);
      if (shot) shot.destroyed = true;
      if (other) {
        changeTrust(w, other.id, -0.35);
        other.caution = Math.min(1, other.caution + 0.2);
      }
      return settle(`Un proyectil de ${other?.shortName ?? 'nadie'} desaparece`, `Iba a destruir un mundo de ${civ.shortName}. Quienes lo lanzaron no encuentran explicación y empiezan a mirar al cielo con miedo.`);
    }
    case 'guerra_civil/paz': {
      const doves = mostPeacefulFaction(civ);
      putInCharge(civ, doves.id, 0.6);
      civ.crisisTimerYears = Math.min(civ.crisisTimerYears, 6);
      civ.military *= 0.8;
      stirAggression(civ, -0.06);
      changeTrust(w, civ.id, 0.2);
      const chief = appointLeader(civ, state.year, 'perdió su apoyo en la guerra civil');
      return settle(`La balanza se inclina en ${civ.shortName}`, `${doves.name} encuentra ayuda donde no la esperaba, y ${chief.name} promete acabar pronto con la guerra.`);
    }
    case 'guerra_civil/fuerza': {
      const hawks = mostAggressiveFaction(civ);
      putInCharge(civ, hawks.id, 0.7);
      civ.crisisTimerYears = Math.min(civ.crisisTimerYears, 2);
      civ.military += 60;
      const chief = appointLeader(civ, state.year, 'perdió su apoyo en la guerra civil');
      return settle(`Mano dura en ${civ.shortName}`, `${hawks.name} aplasta a sus rivales en meses. Ahora manda ${chief.name}, y nadie se atreve a preguntar de dónde salió la ayuda.`);
    }
    case 'mentira/contarlo': {
      const lie = civ.memories?.find((m) => m.about === d.otherId && m.hiddenUntil !== undefined);
      if (lie) lie.hiddenUntil = state.year;
      changeTrust(w, civ.id, 0.25);
      if (other) changeTrust(w, other.id, -0.2);
      return settle(`${civ.shortName} recibe una grabación`, `Es la voz de ${other?.shortName}, y dice justo lo contrario de lo que firmó.`);
    }
    case 'mentira/presionar': {
      if (other && Math.random() < 0.55 + trustIn(state, other.id) * 0.3) {
        civ.memories = civ.memories?.filter((m) => m.about !== other.id || m.hiddenUntil === undefined);
        remember(civ, other.id, 'pacto', 0.3, `${other.shortName} cumplió su palabra`, 'cumplisteis vuestra palabra', state.year);
        return settle(`${other.shortName} cumple lo prometido`, 'Saber que alguien los oía ha bastado. El acuerdo sale adelante como si nada.');
      }
      if (other) changeTrust(w, other.id, -0.3);
      return settle(`${other?.shortName} no hace caso`, 'Buscan micrófonos por todas partes, pero no cambian de planes.');
    }
    case 'mediar/mediar': {
      const chance = 0.5 + (trustIn(state, civ.id) + trustIn(state, other!.id)) * 0.2 - (governmentAggression(civ) + governmentAggression(other!) - 0.7) * 0.4;
      const contacts = [civ.knownContacts[other!.id], other!.knownContacts[civ.id]];
      if (Math.random() < chance) {
        for (const c of contacts) {
          if (!c) continue;
          c.hostility = Math.min(c.hostility, 0.34);
          c.affinity = Math.max(c.affinity ?? 0, 0.1);
          c.activePact = 'no_agresion';
        }
        remember(civ, other!.id, 'tregua', 0.5, `${other!.shortName} aceptó una tregua`, 'aceptasteis la tregua', state.year);
        remember(other!, civ.id, 'tregua', 0.5, `${civ.shortName} aceptó una tregua`, 'aceptasteis la tregua', state.year);
        changeTrust(w, civ.id, 0.15);
        changeTrust(w, other!.id, 0.15);
        w.syncRelations(civ, other!);
        return settle(`${civ.shortName} y ${other!.shortName} se sientan a hablar`, 'Ninguno sabe quién convocó la reunión, pero los dos acudieron. Hay tregua.');
      }
      for (const c of contacts) if (c) c.hostility = Math.min(1, c.hostility + 0.08);
      changeTrust(w, civ.id, -0.15);
      changeTrust(w, other!.id, -0.15);
      return settle(`Fracasa la tregua entre ${civ.shortName} y ${other!.shortName}`, 'Cada uno cree que la propuesta era una trampa del otro. Están peor que antes.');
    }
    case 'mediar/favorecer': {
      civ.military += 90;
      changeTrust(w, civ.id, 0.3);
      changeTrust(w, other!.id, -0.4);
      const contact = civ.knownContacts[other!.id];
      if (contact) contact.confidence = 1;
      other!.military *= 0.85;
      return settle(`${civ.shortName} conoce los puntos débiles de ${other!.shortName}`, 'Sus generales no preguntan de dónde salieron los mapas. Los usan.');
    }
    case 'escasez/mostrar':
      civ.minerals = (civ.minerals ?? 0) + 260;
      if (home) home.asteroidHarvesters = Math.min(10, home.asteroidHarvesters + 2);
      changeTrust(w, civ.id, 0.35);
      return settle(`${civ.shortName} encuentra un asteroide de metal`, 'Brilló justo cuando un telescopio miraba hacia allí. Tienen minerales para generaciones.');
    case 'escasez/ensenar':
      civ.minerals = (civ.minerals ?? 0) + 70;
      civ.unity = Math.min(1, civ.unity + 0.14);
      civ.science += 25;
      shiftTechnology(civ, 0.08);
      changeTrust(w, civ.id, 0.15);
      return settle(`${civ.shortName} aprende a vivir con menos`, 'Reciclan, comparten y discuten menos. Alguien había dejado las instrucciones.');
    case 'rezagada/regalar': {
      shiftTechnology(civ, 0.55);
      civ.science += 40;
      const proud = Math.random() < 0.4;
      if (proud) stirAggression(civ, 0.12);
      changeTrust(w, civ.id, 0.4);
      return settle(`${civ.shortName} da un salto de siglos`, proud ? 'Los planos funcionan. También convencen a muchos de que son el pueblo elegido.' : 'Los planos funcionan, y se preguntan a quién darle las gracias.');
    }
    case 'rezagada/inspirar':
      shiftTechnology(civ, 0.22);
      civ.unity = Math.min(1, civ.unity + 0.08);
      changeTrust(w, civ.id, 0.1);
      return settle(`Una gran idea en ${civ.shortName}`, 'Una estudiante sueña con una máquina y al despertar la dibuja. Nadie sabrá nunca que hubo una pista.');
    case 'soledad/senal': {
      const someone = pick(alive(w).filter((c) => c.id !== civ.id));
      const theirs = someone && w.star(someone.homeSystemId);
      if (someone && theirs && home) {
        civ.knownContacts[someone.id] = {
          targetCivId: someone.id,
          firstDetectedYear: state.year,
          lastKnownX: theirs.x,
          lastKnownY: theirs.y,
          method: 'espectroscopia',
          confidence: 0.7,
          lightDelayYears: Math.hypot(theirs.x - home.x, theirs.y - home.y) * LY_PER_UNIT,
          hostility: civ.doctrine === 'cautelosa' ? 0.42 : 0.22,
          affinity: 0.1,
        };
      }
      changeTrust(w, civ.id, 0.3);
      return settle(`${civ.shortName} descubre que no está sola`, `Una luz les señaló el lugar exacto. Allí, muy lejos, hay ciudades${someone ? ` de ${someone.shortName}` : ''}.`);
    }
    case 'soledad/animo':
      civ.unity = Math.min(1, civ.unity + 0.16);
      civ.science += 15;
      changeTrust(w, civ.id, 0.15);
      return settle(`Una luz extraña sobre ${civ.shortName}`, 'Nadie la explica, pero esa noche salieron todos a mirar el cielo juntos.');
    case 'roca/parar': {
      if (skill === 'mal') {
        rockFalls(w, civ);
        changeTrust(w, civ.id, -0.1);
        return settle(`La roca cae sobre ${civ.shortName}`, 'La empujaste, pero no lo bastante. Cayó de lado, que es lo único bueno que se puede decir.');
      }
      changeTrust(w, civ.id, great ? 0.4 : 0.25);
      if (great) civ.minerals = (civ.minerals ?? 0) + 140;
      return settle(`La roca pasa de largo sobre ${civ.shortName}`, great ? 'Ahora da vueltas alrededor de su planeta, quietecita y llena de metal. Le han puesto nombre de flor.' : 'Medio planeta la vio pasar desde los tejados. Nadie respiró en un minuto entero.');
    }
    case 'roca/avisar': {
      civ.signaturePower = (civ.signaturePower ?? 0) + 0.4;
      changeTrust(w, civ.id, 0.15);
      if (Math.random() < 0.35 - civ.phase * 0.05) {
        rockFalls(w, civ);
        return settle(`${civ.shortName} no llega a tiempo`, 'Vieron la roca y dispararon todo lo que tenían. Faltó un minuto.');
      }
      return settle(`${civ.shortName} rompe la roca a cañonazos`, 'Lo consiguieron ellos solos. Con tanto radar encendido, los ha oído media galaxia.');
    }
    case 'roca/nada':
      rockFalls(w, civ);
      return settle(`Una roca cae sobre ${civ.shortName}`, 'La vieron cuando ya ocupaba medio cielo.');
    case 'naufragio/guiar':
      if (skill === 'mal') {
        civ.unity = Math.max(0.2, civ.unity - 0.08);
        return settle(`Se pierde una nave de ${civ.shortName}`, 'La luz que seguían se apagó entre los restos. En casa siguen poniendo la mesa para todos.');
      }
      civ.unity = Math.min(1, civ.unity + (great ? 0.16 : 0.1));
      changeTrust(w, civ.id, great ? 0.35 : 0.22);
      return settle(`Vuelve a casa una nave de ${civ.shortName}`, great ? 'Ni un rasguño. Cuentan que una luz les abrió camino, y que les esperaba en cada curva.' : 'Llegaron con el casco lleno de golpes y la misma historia: una luz iba delante.');
    case 'naufragio/hablar':
      changeTrust(w, civ.id, 0.2);
      civ.unity = Math.min(1, civ.unity + 0.05);
      return settle('Una voz en la radio de la nave', `No volvieron, pero tampoco estuvieron solos. ${civ.shortName} guarda la grabación bajo llave.`);
    case 'plaga/curar':
      if (skill === 'mal') {
        civ.military *= 0.85;
        civ.unity = Math.max(0.2, civ.unity - 0.1);
        return settle(`La fiebre se extiende por ${civ.shortName}`, 'La receta tenía un error. Lo encontraron, pero tarde.');
      }
      civ.science += great ? 40 : 20;
      changeTrust(w, civ.id, great ? 0.4 : 0.25);
      return settle(`${civ.shortName} encuentra la cura`, great ? 'La fórmula apareció escrita en las estrellas, letra por letra. Esa noche nadie durmió, de alegría.' : 'Un médico la soñó tres noches seguidas, hasta que se levantó a apuntarla.');
    case 'plaga/aislar':
      civ.unity = Math.max(0.2, civ.unity - 0.06);
      civ.caution = Math.min(1, civ.caution + 0.1);
      return settle(`${civ.shortName} cierra las puertas`, 'La fiebre se paró en la frontera. Los abrazos también.');
    case 'plaga/nada':
      civ.military *= 0.9;
      civ.unity = Math.max(0.2, civ.unity - 0.07);
      return settle(`La fiebre pasa por ${civ.shortName}`, 'Duró dos años. Se fue como vino, sin dar explicaciones.');
    case 'estrella/latir': {
      if (skill === 'mal') {
        w.loseWorlds(civ, 1, 'amenaza');
        return settle(`Se apaga una estrella de ${civ.shortName}`, 'Latió una vez más, muy fuerte, y nada. Los últimos en irse apagaron la luz por costumbre.');
      }
      civ.energy = (civ.energy ?? 0) + (great ? 160 : 80);
      changeTrust(w, civ.id, great ? 0.4 : 0.28);
      return settle(`Una estrella de ${civ.shortName} vuelve a latir`, great ? 'Brilla más que cuando nació. Los niños de allí preguntan si se puede regalar.' : 'Le costó, pero ha vuelto a calentar. Han puesto sillas en la calle para mirarla.');
    }
    case 'estrella/mudar':
      w.loseWorlds(civ, 1, 'milagro');
      civ.unity = Math.min(1, civ.unity + 0.12);
      changeTrust(w, civ.id, 0.15);
      return settle(`${civ.shortName} se muda a tiempo`, 'Perdieron un mundo y ni a una sola persona. Se llevaron hasta las farolas.');
    case 'estrella/nada':
      w.loseWorlds(civ, 1, 'amenaza');
      civ.unity = Math.max(0.2, civ.unity - 0.08);
      return settle(`Se apaga una estrella de ${civ.shortName}`, 'Fue poco a poco. Durante años, cada verano fue un poco más corto.');
    case 'recado/limpiar': {
      const pair = [civ.knownContacts[other!.id], other!.knownContacts[civ.id]];
      for (const c of pair) if (c) c.hostility = Math.max(0.05, Math.min(1, c.hostility + (skill === 'mal' ? 0.14 : great ? -0.22 : -0.14)));
      w.syncRelations(civ, other!);
      if (skill === 'mal') return settle(`${other!.shortName} entiende lo que no era`, 'Decía «os esperamos con flores». Llegó «os esperamos con flotas».');
      changeTrust(w, civ.id, 0.15);
      changeTrust(w, other!.id, 0.15);
      return settle(`${other!.shortName} recibe el mensaje entero`, great ? 'Hasta se oye la risa del final. Han contestado en menos de un siglo, que es muy deprisa.' : 'Faltan dos palabras, pero se entiende: era una invitación.');
    }
    case 'recado/cortar':
      return settle('El mensaje se pierde en el camino', `${civ.shortName} cree que no le quieren contestar. ${other!.shortName} ni sabe que había algo que contestar.`);
    case 'recado/nada': {
      const contact = other!.knownContacts[civ.id];
      if (contact) contact.hostility = Math.min(1, contact.hostility + 0.06);
      return settle(`${other!.shortName} recibe un ruido extraño`, 'Llevan meses intentando descifrarlo. La teoría favorita es que es un insulto.');
    }
    case 'hielo/luz':
      if (skill === 'mal') {
        civ.unity = Math.max(0.2, civ.unity - 0.06);
        return settle(`El invierno gana en un mundo de ${civ.shortName}`, 'La luz se perdió por el camino, rebotando entre espejos. Han tenido que evacuar medio planeta.');
      }
      civ.minerals = (civ.minerals ?? 0) + (great ? 120 : 60);
      changeTrust(w, civ.id, great ? 0.35 : 0.22);
      return settle(`Se derrite el hielo en un mundo de ${civ.shortName}`, great ? 'En una semana pasaron de los abrigos a los bañadores. Debajo del hielo había minas.' : 'Amaneció un día sin escarcha en los cristales. Han hecho fiesta.');
    case 'hielo/abrigo':
      civ.science += 18;
      shiftTechnology(civ, 0.06);
      changeTrust(w, civ.id, 0.1);
      return settle(`${civ.shortName} aprende a vivir con frío`, 'Ciudades bajo el hielo, con lámparas de colores. Dicen que no se mudarían ni locos.');
    case 'refugiados/abrir': {
      const contact = civ.knownContacts[other!.id];
      if (contact) contact.hostility = Math.max(0.05, contact.hostility - 0.16);
      const back = other!.knownContacts[civ.id];
      if (back) back.hostility = Math.max(0.05, back.hostility - 0.2);
      remember(civ, other!.id, 'ayuda', 0.6, `${other!.shortName} acogió a su gente`, 'acogisteis a nuestra gente', state.year);
      w.syncRelations(civ, other!);
      return settle(`${other!.shortName} abre la puerta`, `Llegaron con lo puesto. Un siglo después, el mejor panadero de ${other!.shortName} tiene acento de ${civ.shortName}.`);
    }
    case 'refugiados/cerrar': {
      remember(civ, other!.id, 'ataque', -0.35, `${other!.shortName} cerró la frontera a su gente`, 'nos cerrasteis la puerta cuando huíamos', state.year);
      other!.caution = Math.min(1, other!.caution + 0.08);
      return settle(`${other!.shortName} cierra la frontera`, 'Las naves dieron la vuelta, despacio, por si alguien cambiaba de idea.');
    }
    case 'artista/inspirar':
      civ.unity = Math.min(1, civ.unity + 0.1);
      changeTrust(w, civ.id, 0.3);
      return settle(`Un cuadro del que habla todo ${civ.shortName}`, 'Es una mano hecha de estrellas. Debajo ha escrito: «No sé por qué la he pintado».');
    case 'artista/susto':
      civ.caution = Math.min(1, civ.caution + 0.15);
      changeTrust(w, civ.id, -0.25);
      return settle(`Un cuadro prohibido en ${civ.shortName}`, 'Es un ojo enorme en mitad del cielo. Lo han tapado con una sábana, y nadie se atreve a quitarla.');
    default:
      return { title: 'Prefieres no intervenir', detail: 'La historia sigue su curso.' };
  }
}
