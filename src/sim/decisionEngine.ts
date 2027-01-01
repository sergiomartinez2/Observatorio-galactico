import { aloud, musing } from './musings';
import { CIV_IDS, LY_PER_UNIT } from './constants';
import { governmentAggression, isUnited, LAST_STAGE, moodFor, STAGES } from './history';
import { LEADER_TITLE, livingMemories, TRAITS } from './leaders';
import { THREATS } from './guardianCards';
import type {
  BrainDecisionPayload,
  BrainMode,
  CivDecisionType,
  CivId,
  Civilization,
  DiplomaticAction,
  EmpirePriority,
  InterrogationRecord,
  KnownContact,
  NegotiationIntent,
  NegotiationOfferKind,
  OllamaConfig,
  OllamaModelTestResult,
  PoliticalState,
  PrivateSensorReport,
  SimulationSnapshot,
  ThoughtRecord,
  TransmissionRecord,
  TransmissionTone,
} from '../types/simulation';

const VALID_PRIORITIES: EmpirePriority[] = [
  'EXPANSION_RAPIDA',
  'INVESTIGACION_TECNOLOGICA',
  'MINERIA_RECURSOS',
  'SIGILO_DEFENSIVO',
  'MILITARIZACION',
];

const VALID_ACTIONS: DiplomaticAction[] = [
  'NINGUNA',
  'ENVIAR_SONDA_EXPLORACION',
  'TRANSMISION_LASER',
  'SILENCIO_RADIO',
  'LANZAR_ATAQUE_RKV',
];

const SENSOR_LABELS = ['ALFA', 'BETA', 'GAMMA', 'DELTA'];

export function mapActionToLegacyDecision(
  action: DiplomaticAction,
  priority: EmpirePriority
): CivDecisionType {
  switch (action) {
    case 'LANZAR_ATAQUE_RKV':
      return 'ATACAR_RKV';
    case 'TRANSMISION_LASER':
      return 'CONTACTAR_LASER';
    case 'SILENCIO_RADIO':
      return 'SILENCIO';
    case 'ENVIAR_SONDA_EXPLORACION':
      return 'INVESTIGAR';
    case 'NINGUNA':
    default:
      if (priority === 'SIGILO_DEFENSIVO') return 'SILENCIO';
      if (priority === 'MILITARIZACION') return 'FORTIFICAR';
      return 'INVESTIGAR';
  }
}

export function mapLegacyDecisionToAction(decision: CivDecisionType): DiplomaticAction {
  switch (decision) {
    case 'ATACAR_RKV':
      return 'LANZAR_ATAQUE_RKV';
    case 'CONTACTAR_LASER':
      return 'TRANSMISION_LASER';
    case 'SILENCIO':
      return 'SILENCIO_RADIO';
    case 'FORTIFICAR':
      return 'NINGUNA';
    case 'INVESTIGAR':
    default:
      return 'ENVIAR_SONDA_EXPLORACION';
  }
}

const ARROGANT_DIALOGUES: Record<
  CivId,
  {
    firstContact: string[];
    escalation: string[];
    ultimatum: string[];
    war: string[];
    truce: string[];
    betrayal: string[];
    banter: string[];
    panic: string[];
    pride: string[];
  }
> = {
  aethel: {
    firstContact: [
      'Vuestra tecnología es primitiva, pero podemos guiaros si aceptáis nuestras condiciones.',
      'Hemos analizado vuestros espectros desde hace décadas. Es admirable que sobrevivierais sin nuestra tutela científica.',
      'Os concedemos el privilegio de escuchar a la Unión de Aethel. Presentad vuestros avances para su evaluación.',
    ],
    escalation: [
      'Vuestra insolencia demuestra por qué las especies menores no deben expandirse sin supervisión racional.',
      'No confundáis nuestra cortesía académica con debilidad. Nuestros vectores orbitales superan vuestro cálculo en un orden de magnitud.',
      'Seguid entorpeciendo nuestra cartografía estelar y reubicaremos vuestros puestos avanzados por la fuerza.',
    ],
    ultimatum: [
      'Clasificados como anomalía hostil. Movilizamos estaciones armadas y flotas hacia la frontera.',
      'Rechazasteis nuestra tutela; desplegamos cruceros de contención en el sector ahora mismo.',
    ],
    war: [
      'El experimento diplomático ha concluido. Lo que hemos lanzado llegará antes que vuestra respuesta.',
      'La racionalidad exige eliminar un error antes de que contamine toda la galaxia. Impacto en camino.',
    ],
    truce: [
      'Proponemos una moratoria científica temporal. No os engañéis: no es amistad, es optimizar presupuestos.',
      'Suspenderemos las hostilidades mientras terminamos nuestros cálculos. Por favor, intentad no provocar otro desastre.',
      'Un pacto frío conviene a ambos. Firmamos el alto el fuego… al menos hasta la próxima generación.',
    ],
    betrayal: [
      'Nuestro consejo votó a favor de la lógica fría: la tregua caduca ahora mismo. Mirad vuestros radares.',
      'La diplomacia era solo el grupo de control. Ahora empieza el experimento de verdad.',
      'Nunca prometimos ser vuestros amigos, solo ser pacientes. Nuestros proyectiles acaban de salir.',
    ],
    banter: [
      '¿En serio acabáis de perder otra sonda contra un agujero negro? Podríamos venderos un manual básico de órbitas.',
      'Observamos vuestro pequeño enjambre solar. Es adorable, como un proyecto de instituto.',
      'Qué curioso: emitís tanto ruido como arrogancia, pero vuestros telescopios siguen miopes.',
    ],
    panic: [
      '¡Alerta prioritaria en el Consejo! Nuestros modelos no predijeron esa anomalía. ¡Bajad la potencia de emisión ya!',
      'Algo nos acaba de golpear muy fuerte… Si alguna especie está detrás de esto, habrá consecuencias.',
      'Retiramos las sondas del sector afectado. Admitimos, muy a nuestro pesar, que el margen de error fue… amplio.',
    ],
    pride: [
      'Otro hito histórico para Aethel. La galaxia entera tendrá que reescribir sus libros de física.',
      'Nos gustaría fingir humildad, pero nuestros datos no nos lo permiten.',
    ],
  },
  kryll: {
    firstContact: [
      'Este cúmulo estelar nos pertenece por derecho de conquista. Retirad vuestras sondas o las convertiremos en chatarra.',
      '¿Creíais que esas balizas de chatarra nos asustarían? La galaxia se conquista con acero, no con telescopios.',
      'Aquí habla el Colectivo Kryll. Declarad vuestras reservas minerales o preparaos para ver nuestras flotas.',
    ],
    escalation: [
      'Cada minuto que vuestras naves roben mineral de nuestro sector suma un proyectil a vuestra factura.',
      'Hablad mucho si queréis; nuestras fundiciones orbitales ya producen blindajes más rápido que vuestras excusas.',
      'Si volvéis a cruzar una ruta minera Kryll, nuestros destructores no dejarán polvo para vuestros historiadores.',
    ],
    ultimatum: [
      'Se acabó la charla: desplegamos fundiciones y escuadrones armados sobre el sector fronterizo.',
      'Nuestras sondas reclaman este brazo espiral. Enviamos flota de combate hacia la frontera.',
    ],
    war: [
      '¡Chatarra y ceniza! Lo que va hacia vuestras fábricas pesa mucho y corre más.',
      'Prometimos convertir vuestras colonias en escoria orbital. Cumplimos nuestra palabra.',
    ],
    truce: [
      'Vale, os damos un respiro mientras ampliamos nuestros astilleros. No os acostumbreis.',
      'Tregua comercial y de fronteras: vosotros dejáis quieto ese cinturón de asteroides y nosotros no os volamos en pedazos.',
      'Mis almirantes odian esto, pero el sindicato minero exige una pausa. Aceptamos el alto el fuego… por ahora.',
    ],
    betrayal: [
      '¿La tregua? Era una pausa perfecta para recalibrar las bobinas magnéticas. ¡Fuego!',
      'En los negocios Kryll, el primer golpe cobra el doble. Que os vaya bien con esa flota en camino.',
      'Nuestro nuevo Directorado no reconoce firmas viejas. Ahora ese sector es nuestro.',
    ],
    banter: [
      'Bonito accidente de ingeniería habéis montado ahí arriba. ¿Necesitáis remolcadores o chatarra barata?',
      'Os pasáis el día dando discursos mientras nosotros multiplicamos fundiciones. Qué risa.',
      'Si vuestros barcos siguen volando así de lento, los alcanzaremos con piedras.',
    ],
    panic: [
      '¡Maldito cosmos impredecible! ¡Todos los escudos orbitales arriba, perdemos telemetría!',
      'Alguien está pagando por esto en el consejo industrial… ¡Prioridad absoluta a supervivencia!',
      '¿Qué diablos acaba de estallar en el sector? ¡Frenad las naves mineras!',
    ],
    pride: [
      '¡Nuestras forjas arden más fuerte que una estrella joven! ¡Inclinaos ante la maquinaria Kryll!',
      'Otra colonia levantada en tiempo récord. Así se conquista una galaxia.',
    ],
  },
  vesper: {
    firstContact: [
      'Llevamos siglos observando vuestros errores desde las sombras. No pongáis a prueba nuestra paciencia.',
      'Qué patético ruido electromagnético hacéis. Si seguís exhibiéndoos así, tendremos que silenciaros personalmente.',
      'Os hemos tolerado como curiosidad estadística. Mantened vuestras flotas lejos de nuestro horizonte.',
    ],
    escalation: [
      'Vuestra arrogancia ruidosa es insultante. Cada mensaje vuestro nos da otra razón para borrar vuestras coordenadas.',
      'Creéis ser los dueños de estos brazos espirales, pero solo sois una especie impulsiva con demasiado metal.',
      'No respondemos por cortesía: os advertimos porque aún os concedemos la oportunidad de callar.',
    ],
    ultimatum: [
      'Paciencia agotada: cerramos canales y desplegamos estaciones de intercepción en el perímetro.',
      'Movilizamos defensas orbitales y flota hacia la frontera. No habrá más avisos.',
    ],
    war: [
      'El silencio ha sido restaurado por la única vía eficaz. No esperéis respuesta: ya va de camino.',
      'Demasiado ruido, demasiado ego. Despedios de vuestro cielo.',
    ],
    truce: [
      'Aplazamos vuestro borrado. El caos del sector nos exige mirar hacia otro lado… temporalmente.',
      'Silencio mutuo en la frontera. Es una tregua práctica, no un acto de clemencia.',
      'Disfrutad del aplazamiento. Si lo rompéis con vuestra torpeza habitual, no habrá otro aviso.',
    ],
    betrayal: [
      'Estabais demasiado cómodos con la tregua. Es exactamente el momento en que un golpe duele más.',
      'Las palabras nos aburren; el silencio que dejamos tras un impacto no miente jamás.',
      'El acuerdo se ha disuelto sin aviso previo. Como debería haber ocurrido desde el inicio.',
    ],
    banter: [
      'Qué espectáculo tan ruidoso y tan corto de miras. Al menos nos entretenéis entre cálculo y cálculo.',
      'Os encanta anunciar vuestros fracasos por radio a toda la galaxia. Fascinante.',
      'Tanta ambición para cometer errores de principiante. Nunca defraudan.',
    ],
    panic: [
      'Incluso nuestros refugios sintieron ese temblor. Recalculando contingencias de extinción.',
      'Hemos subestimado la hostilidad ciega de esta galaxia. Ningún canal es seguro.',
      'Emergencia nivel negro. Cierre parcial de relés y dispersión de archivos.',
    ],
    pride: [
      'Una obra silenciosa y superior. No hace falta gritarlo al vacío para que sea verdad.',
      'Vesper ha demostrado, una vez más, que la paciencia vence a la fanfarronería.',
    ],
  },
};

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

/** Small models sometimes hand back the instructions, or an empty slot, instead of an answer. */
export function echoesThePrompt(text: string): boolean {
  return (
    !/\p{L}{2}/u.test(text) ||
    /m[aá]x(imo)?\.? \d+ palabras|\b(1|una) frase\b|intenci[oó]n real|acci[oó]n real|en voz alta|universo vac[ií]o|mensaje_publico|pensamiento_privado|replica a lo dicho|"\s*:\s*"/i.test(text)
  );
}

export function toConciseSummary(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  // Prefer keeping complete first sentence(s) if they fit comfortably
  const sentences = clean.match(/[^.!?]+[.!?]?/g) ?? [clean];
  let out = '';
  for (const s of sentences) {
    const candidate = out ? `${out} ${s.trim()}` : s.trim();
    if (candidate.length <= maxChars) {
      out = candidate;
    } else {
      break;
    }
  }
  if (out.length >= 24) return out;
  const sliced = clean.slice(0, Math.max(16, maxChars - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxChars * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,:;—-]+$/, '').trim()}…`;
}

export function buildDialogueLine(
  civId: CivId,
  hostility: number,
  isFirstContact: boolean
): { message: string; tone: TransmissionRecord['tone']; decision: CivDecisionType } {
  const bank = ARROGANT_DIALOGUES[civId];
  if (hostility >= 0.85) {
    return { message: pick(bank.war), tone: 'guerra', decision: 'ATACAR_RKV' };
  }
  if (hostility >= 0.65) {
    return { message: pick(bank.ultimatum), tone: 'ultimatum', decision: 'CONTACTAR_LASER' };
  }
  if (!isFirstContact && hostility >= 0.42) {
    const tone: TransmissionRecord['tone'] =
      civId === 'kryll' ? 'amenaza' : civId === 'vesper' ? 'desprecio' : 'arrogante';
    return { message: pick(bank.escalation), tone, decision: 'CONTACTAR_LASER' };
  }
  const tone: TransmissionRecord['tone'] =
    civId === 'kryll' ? 'amenaza' : civId === 'vesper' ? 'desprecio' : 'arrogante';
  return { message: pick(bank.firstContact), tone, decision: 'CONTACTAR_LASER' };
}

/**
 * STRICT ISOLATION: Builds a sensor report using ONLY data physically detected
 * by `civId`. Never exposes enemy hidden state, coordinates before detection,
 * private thoughts, or unvisited systems.
 */
/** What weighs on them in a guardian game, in a couple of sentences that any model understands. */
function loomingOver(state: SimulationSnapshot, civId: CivId): string | undefined {
  const g = state.guardian;
  if (!g || g.phase !== 'jugando') return undefined;
  const will = g.will[civId];
  const seen = g.exposure[civId];
  const trust = state.observer?.trust[civId] ?? 0;
  const { name, what } = THREATS[g.threat];
  return [
    `${name} se acerca a la galaxia. ${what}`,
    will < 0.25 ? 'Casi nadie en vuestro pueblo se lo cree.' : will < 0.55 ? 'Vuestro pueblo empieza a tomárselo en serio.' : 'Vuestro pueblo se está preparando a fondo.',
    seen > 0.12 &&
      `Además, sospecháis que un ser invisible mueve los hilos desde el cielo; ${trust > 0.12 ? 'creéis que os ayuda' : trust < -0.12 ? 'no os fiais de él' : 'no sabéis si es bueno o malo'}.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildPrivateSensorReport(
  state: SimulationSnapshot,
  civId: CivId,
  eventTrigger: string
): PrivateSensorReport {
  const civ = state.civilizations[civId];
  const home = state.stars.find((s) => s.id === civ.homeSystemId);
  const hx = home?.x ?? 0;
  const hy = home?.y ?? 0;

  // Strictly sort by physical discovery time and assign neutral sensor IDs.
  // NEVER expose targetCivId names or initials to the isolated AI room.
  const detectedContacts = Object.values(civ.knownContacts)
    .filter((c): c is NonNullable<typeof c> => Boolean(c))
    .sort((a, b) => a.firstDetectedYear - b.firstDetectedYear)
    .map((c, idx) => {
      const distUnits = Math.hypot(c.lastKnownX - hx, c.lastKnownY - hy);
      const code = SENSOR_LABELS[idx] ?? `S${idx + 1}`;
      const isResolved = c.confidence >= 0.8 || Boolean(c.lastMessageReceived);
      return {
        signatureId: isResolved ? `CONTACTO-${code}` : `ANOMALIA-${code}`,
        method: c.method,
        estimatedDistanceLy: Math.round(distUnits * LY_PER_UNIT),
        lightDelayYears: Math.round(c.lightDelayYears),
        confidence: Number(c.confidence.toFixed(2)),
        hostilityAssessment: Number(c.hostility.toFixed(2)),
        lastMessage: c.lastMessageReceived,
      };
    });

  const pulsarNoisePresent = state.pulsars.some(
    (p) => Math.hypot(p.x - hx, p.y - hy) < p.maskRadius * 1.4
  );
  const nebulaShadowPresent = state.nebulae.some(
    (n) => Math.hypot(n.x - hx, n.y - hy) < n.radius * 1.5
  );
  const blackHolesWithinRange = state.blackHoles.filter(
    (bh) => !bh.supermassive && Math.hypot(bh.x - hx, bh.y - hy) < 280
  ).length;

  // Closed-room private memory: strictly this civilization's own previous records
  const recentPrivateMemory = state.thoughts
    .filter((t) => t.civId === civId)
    .slice(0, 4)
    .map((t) => ({
      year: Math.round(t.year),
      trigger: t.trigger,
      thought: t.pensamiento_privado,
      priority: t.prioridad_imperio ?? 'INVESTIGACION_TECNOLOGICA',
      action: t.accion_diplomatica ?? mapLegacyDecisionToAction(t.decision),
    }));

  const ownedStars = state.stars.filter((s) => s.ownerId === civId);
  const localReservesRemaining = Math.round(
    ownedStars.reduce((sum, s) => sum + (s.mineralRemaining ?? Math.round(s.richness * 760)), 0)
  );
  const depletedSystemsCount = ownedStars.filter(
    (s) => (s.mineralRemaining ?? 1) <= 0
  ).length;

  return {
    civId,
    looming: loomingOver(state, civId),
    civName: civ.name,
    doctrine: civ.doctrine,
    year: Math.round(state.year),
    phase: civ.phase,
    politicalState: civ.politicalState,
    aggression: Number(governmentAggression(civ).toFixed(2)),
    kardashev: Number(civ.kardashev.toFixed(2)),
    unity: Number(civ.unity.toFixed(2)),
    caution: Number(civ.caution.toFixed(2)),
    inhabitedCount: civ.inhabitedSystemIds.length,
    eventTrigger,
    detectedContacts,
    nearbyHazards: {
      pulsarNoisePresent,
      nebulaShadowPresent,
      blackHolesWithinRange,
    },
    relicsObserved: civ.knownDerelicts.length,
    wormholesObserved: civ.knownWormholes.length,
    mineralsAvailable: Math.round(civ.minerals ?? 140),
    energyAvailable: Math.round(civ.energy ?? 120),
    localReservesRemaining,
    depletedSystemsCount,
    recentPrivateMemory,
    leader: civ.leader && {
      name: civ.leader.name,
      title: LEADER_TITLE[civId],
      about: TRAITS[civ.leader.trait].about,
      years: Math.round(state.year - civ.leader.since),
    },
    memories: Object.values(civ.knownContacts)
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .sort((a, b) => a.firstDetectedYear - b.firstDetectedYear)
      .flatMap((c, i) =>
        livingMemories(civ, state.year, c.targetCivId)
          .slice(0, 2)
          .map((m) => ({
            signatureId: detectedContacts[i].signatureId,
            year: Math.round(m.year),
            fact: m.text.replace(state.civilizations[c.targetCivId].shortName, detectedContacts[i].signatureId),
            good: m.weight > 0,
          }))
      ),
  };
}

/** Whatever decides, the thought is about what has happened and what is going to be done. */
function inTheirVoice(report: PrivateSensorReport, payload: BrainDecisionPayload): { thought: string; said: string } {
  const worst = [...report.detectedContacts].sort((a, b) => b.hostilityAssessment - a.hostilityAssessment)[0];
  const strikes = payload.accion_diplomatica === 'LANZAR_ATAQUE_RKV';
  const who = strikes || (worst?.hostilityAssessment ?? 0) > 0.55 ? worst : report.detectedContacts[0];
  const talks = who && (strikes || payload.accion_diplomatica === 'TRANSMISION_LASER');
  const thought = musing(
    {
      people: report.doctrine,
      event: report.eventTrigger,
      phase: report.phase,
      state: report.politicalState,
      minerals: report.mineralsAvailable ?? 120,
      energy: report.energyAvailable ?? 120,
      looming: Boolean(report.looming),
      neighbour: who && { name: who.signatureId, hostility: who.hostilityAssessment, met: Boolean(who.lastMessage) },
    },
    payload.accion_diplomatica,
    payload.prioridad_imperio
  );
  return { thought, said: talks ? aloud(report.doctrine, who.hostilityAssessment, !who.lastMessage, strikes) : '' };
}

/** Gives the government a face, so the local AI answers as somebody and not as an institution. */
export function leaderVoice(leader: PrivateSensorReport['leader']): string {
  return leader ? `Hablas por boca de ${leader.name}, ${leader.title}. ${leader.about} Que se note en cómo lo dices.` : '';
}

function stageLabel(civ: Pick<Civilization, 'phase'>): string {
  return `${civ.phase} de ${LAST_STAGE}: ${STAGES[civ.phase].name}`;
}

/** An attack is only on the table with the means for it and a government willing to give the order. */
function mayStrike(report: PrivateSensorReport): boolean {
  return (
    report.phase >= 3 &&
    report.politicalState !== 'Guerra Civil' &&
    moodFor(report.aggression) !== 'pacífico' &&
    // Nobody shoots at a stranger that has done nothing to them
    report.detectedContacts.some((c) => c.hostilityAssessment > 0.5) &&
    (report.mineralsAvailable ?? 0) >= 85 &&
    (report.energyAvailable ?? 0) >= 65
  );
}

/** Tells the local AI who is in charge now, so the same civilization can change its voice. */
export function governmentVoice(aggression: number, state: PoliticalState): string {
  const mood = moodFor(aggression);
  const voice =
    mood === 'belicoso'
      ? 'Ahora gobiernan los más belicosos: impacientes, amenazantes y dispuestos a atacar.'
      : mood === 'duro'
      ? 'Ahora gobierna gente dura: firme, orgullosa y poco dada a ceder.'
      : mood === 'prudente'
      ? 'Ahora gobierna gente prudente: escucha antes de actuar y evita riesgos.'
      : 'Ahora gobiernan pacifistas: rechazan la guerra y buscan acuerdos. Tu memoria puede ser de un gobierno anterior con el que no estás de acuerdo.';
  if (state === 'Guerra Civil') return `${voice} Vuestra civilización está en plena guerra civil.`;
  if (state === 'Edad de Oro') return `${voice} Vivís una edad de oro.`;
  return voice;
}

/**
 * Offline Hard Sci-Fi decision engine with pride, ambition, ego, and finite resource awareness.
 */
export function evaluateOfflineDecision(report: PrivateSensorReport): BrainDecisionPayload {
  const contacts = report.detectedContacts;
  const highestThreat = contacts.reduce((m, c) => Math.max(m, c.hostilityAssessment), 0);
  const primary = contacts[0];
  const lowMinerals = (report.mineralsAvailable ?? 100) < 48;
  const aggression = report.aggression;

  if (report.politicalState === 'Guerra Civil') {
    return {
      pensamiento_privado: 'Nuestros propios mundos luchan entre sí. Hasta que acabe, lo de fuera tendrá que esperar.',
      prioridad_imperio: 'MILITARIZACION',
      accion_diplomatica: 'NINGUNA',
      decision: 'FORTIFICAR',
      mensaje_publico: '',
    };
  }

  if (contacts.length === 0) {
    if (lowMinerals) {
      return {
        pensamiento_privado:
          pick([
            'Las minas se vacían. O encontramos más metal pronto, o las fábricas pararán.',
            'Nos queda poco mineral. Todo lo demás puede esperar.',
            'Contamos cada tonelada. Hay que buscar en los asteroides antes de que sea tarde.',
          ]),
        prioridad_imperio: 'MINERIA_RECURSOS',
        accion_diplomatica: report.phase >= 2 && (report.localReservesRemaining ?? 0) < 120 ? 'ENVIAR_SONDA_EXPLORACION' : 'NINGUNA',
        decision: 'INVESTIGAR',
        mensaje_publico: '',
      };
    }

    if (report.relicsObserved > 0) {
      const priority: EmpirePriority =
        report.doctrine === 'industrial'
          ? 'MINERIA_RECURSOS'
          : report.doctrine === 'cautelosa'
          ? 'SIGILO_DEFENSIVO'
          : 'INVESTIGACION_TECNOLOGICA';
      const action: DiplomaticAction =
        report.doctrine === 'cautelosa' ? 'SILENCIO_RADIO' : 'ENVIAR_SONDA_EXPLORACION';
      return {
        pensamiento_privado:
          report.doctrine === 'industrial'
            ? 'Reliquia fósil apagada en órbita, sin vida exterior. Reciclamos su metalurgia.'
            : report.doctrine === 'cautelosa'
            ? 'Artefacto inerte en órbita con cielos mudos. Bajamos emisiones para estudiarlo.'
            : 'Cápsula fósil en un universo silencioso. Priorizamos análisis orbital.',
        prioridad_imperio: priority,
        accion_diplomatica: action,
        decision: mapActionToLegacyDecision(action, priority),
        mensaje_publico: '',
      };
    }

    if (report.phase === 1) {
      const priority: EmpirePriority =
        report.doctrine === 'industrial'
          ? 'MINERIA_RECURSOS'
          : report.doctrine === 'cautelosa'
          ? 'SIGILO_DEFENSIVO'
          : 'INVESTIGACION_TECNOLOGICA';
      return {
        pensamiento_privado:
          report.doctrine === 'industrial'
            ? 'Única especie conocida. Potencias compiten por órbita y mineral local.'
            : report.doctrine === 'cautelosa'
            ? 'Cielos vacíos y mudos. Reforzamos defensa y telescopios propios.'
            : 'Cosmos inerte sin señales. Invertimos en astronomía y física profunda.',
        prioridad_imperio: priority,
        accion_diplomatica: 'NINGUNA',
        decision: mapActionToLegacyDecision('NINGUNA', priority),
        mensaje_publico: '',
      };
    }

    const priority: EmpirePriority =
      report.phase >= 3
        ? report.doctrine === 'industrial'
          ? 'EXPANSION_RAPIDA'
          : report.doctrine === 'cautelosa'
          ? 'SIGILO_DEFENSIVO'
          : 'EXPANSION_RAPIDA'
        : report.doctrine === 'industrial'
        ? 'MINERIA_RECURSOS'
        : 'INVESTIGACION_TECNOLOGICA';
    const action: DiplomaticAction =
      report.phase >= 3
        ? report.doctrine === 'cautelosa' && report.caution > 0.65
          ? 'SILENCIO_RADIO'
          : 'ENVIAR_SONDA_EXPLORACION'
        : 'NINGUNA';

    return {
      pensamiento_privado:
        report.politicalState === 'Edad de Oro'
          ? 'Nunca hemos vivido mejor. Es el momento de mirar más lejos que nadie.'
          : report.phase >= 5
          ? 'Movemos la energía de las estrellas y seguimos sin oír a nadie. ¿Dónde está todo el mundo?'
          : report.phase === 4
          ? 'Gobernamos muchos mundos. Lo difícil ya no es llegar, sino mantenernos unidos.'
          : report.phase === 3
          ? 'Las estrellas vecinas están vacías y nos esperan. Enviamos naves.'
          : 'Seguimos solos. Construimos estaciones y minas para poder salir algún día.',
      prioridad_imperio: priority,
      accion_diplomatica: action,
      decision: mapActionToLegacyDecision(action, priority),
      mensaje_publico: '',
    };
  }

  const line = buildDialogueLine(report.civId, highestThreat, !primary.lastMessage);
  const who = primary.signatureId;
  const far = `${Math.round(primary.estimatedDistanceLy).toLocaleString('es-ES')} años luz`;

  if (report.eventTrigger.includes('PRIMER CONTACTO ABSOLUTO')) {
    if (report.doctrine === 'cientifica') {
      return {
        pensamiento_privado: pick([
        `No estamos solos. Hay alguien a ${far}, y hoy hemos decidido saludar.`,
        `Lo hemos comprobado mil veces: a ${far} hay alguien. Tenemos tantas preguntas…`,
      ]),
        prioridad_imperio: 'INVESTIGACION_TECNOLOGICA',
        accion_diplomatica: 'TRANSMISION_LASER',
        decision: 'CONTACTAR_LASER',
        mensaje_publico: line.message,
      };
    }
    if (report.doctrine === 'industrial') {
      return {
        pensamiento_privado: pick([
        `No éramos los únicos. Alguien vive a ${far}. Hay que crecer antes que ellos.`,
        'Media vida creyendo que todo esto era nuestro. Pues no lo es. Más naves, ya.',
      ]),
        prioridad_imperio: 'EXPANSION_RAPIDA',
        accion_diplomatica: 'TRANSMISION_LASER',
        decision: 'CONTACTAR_LASER',
        mensaje_publico: line.message,
      };
    }
    return {
      pensamiento_privado: pick([
        `Hay alguien a ${far}. Apagad las radios y que nadie haga ruido.`,
        'Teníamos razón al susurrar. Ahí fuera hay alguien escuchando.',
      ]),
      prioridad_imperio: 'SIGILO_DEFENSIVO',
      accion_diplomatica: 'SILENCIO_RADIO',
      decision: 'SILENCIO',
      mensaje_publico: '',
    };
  }

  const canStrikeRkv =
    report.phase >= 3 && (report.mineralsAvailable ?? 0) >= 85 && (report.energyAvailable ?? 0) >= 65;
  const impulsiveRoll = Math.random();

  // The same threat makes a warlike government shoot and a peaceful one look for a way out
  const wantsToStrike =
    line.decision === 'ATACAR_RKV' ? impulsiveRoll < aggression * 1.15 : highestThreat >= 0.62 && impulsiveRoll < aggression * 0.5;
  if (canStrikeRkv && wantsToStrike) {
    const msg =
      line.decision === 'ATACAR_RKV'
        ? line.message
        : pick(ARROGANT_DIALOGUES[report.civId].war);
    return {
      pensamiento_privado: pick([
        `Se acabó la paciencia con ${who}. El proyectil ya ha salido.`,
        `Hemos disparado contra ${who}. Que nadie diga que no avisamos.`,
        `${who} o nosotros. Hemos elegido.`,
        `La orden está firmada: el proyectil va hacia ${who} y ya no se puede llamar de vuelta.`,
      ]),
      prioridad_imperio: 'MILITARIZACION',
      accion_diplomatica: 'LANZAR_ATAQUE_RKV',
      decision: 'ATACAR_RKV',
      mensaje_publico: toConciseSummary(msg, 125),
    };
  }

  if (highestThreat >= 0.62 && aggression < 0.42) {
    return {
      pensamiento_privado: pick([
        `Podríamos responder a ${who} por la fuerza, pero preferimos hablar.`,
        `Hay quien pide venganza contra ${who}. No la tendrá mientras gobernemos nosotros.`,
        `Una guerra con ${who} la perderíamos los dos. Escribimos otra carta.`,
      ]),
      prioridad_imperio: 'SIGILO_DEFENSIVO',
      accion_diplomatica: 'TRANSMISION_LASER',
      decision: 'CONTACTAR_LASER',
      mensaje_publico: toConciseSummary(pick(ARROGANT_DIALOGUES[report.civId].truce), 125),
    };
  }

  if (line.decision === 'ATACAR_RKV') {
    return {
      pensamiento_privado: pick([
        `Todavía no es el momento de ajustar cuentas con ${who}. Primero, más naves.`,
        `${who} pagará lo que hizo, pero cuando nos convenga a nosotros.`,
        `Paciencia. Se ataca a ${who} cuando no pueda responder, no antes.`,
      ]),
      prioridad_imperio: 'MILITARIZACION',
      accion_diplomatica: 'ENVIAR_SONDA_EXPLORACION',
      decision: 'FORTIFICAR',
      mensaje_publico: '',
    };
  }

  if (report.doctrine === 'cautelosa' && report.caution > 0.7 && impulsiveRoll < 0.35) {
    return {
      pensamiento_privado: pick([
        `Que ${who} crea que aquí no hay nadie. Todo apagado.`,
        `Cuanto menos sepa ${who} de nosotros, mejor dormiremos.`,
        'Silencio. Quien hace ruido acaba encontrando a alguien.',
      ]),
      prioridad_imperio: 'SIGILO_DEFENSIVO',
      accion_diplomatica: 'SILENCIO_RADIO',
      decision: 'SILENCIO',
      mensaje_publico: '',
    };
  }

  if (impulsiveRoll > 1 - aggression * 0.5 && highestThreat < 0.72) {
    return {
      pensamiento_privado: pick([
        `No nos fiamos de ${who}. Patrullas en la frontera.`,
        `Que ${who} vea nuestras naves y se lo piense dos veces.`,
        `Por si acaso. Con ${who} siempre es por si acaso.`,
      ]),
      prioridad_imperio: 'MILITARIZACION',
      accion_diplomatica: 'ENVIAR_SONDA_EXPLORACION',
      decision: 'FORTIFICAR',
      mensaje_publico: '',
    };
  }

  if (primary.method === 'gusano') {
    return {
      pensamiento_privado: pick([
        `Tenemos a ${who} al otro lado de un agujero de gusano. Es como tener un vecino en el salón.`,
        `Un atajo nos une a ${who}. Sirve para visitarse y también para invadir.`,
      ]),
      prioridad_imperio: 'MILITARIZACION',
      accion_diplomatica: 'TRANSMISION_LASER',
      decision: 'CONTACTAR_LASER',
      mensaje_publico: toConciseSummary(line.message, 125),
    };
  }

  const priority: EmpirePriority =
    report.doctrine === 'cientifica'
      ? 'INVESTIGACION_TECNOLOGICA'
      : report.doctrine === 'industrial'
      ? 'EXPANSION_RAPIDA'
      : 'SIGILO_DEFENSIVO';
  return {
    pensamiento_privado:
      report.doctrine === 'cientifica'
        ? pick([`Tenemos curiosidad por ${who}. Les preguntaremos sin rodeos.`, `¿Qué sabrá ${who} que nosotros no sepamos? Vamos a averiguarlo.`, `Cada respuesta de ${who} trae diez preguntas nuevas. Nos encanta.`])
        : report.doctrine === 'industrial'
        ? pick([`Hay sitio para ${who} y para nosotros, siempre que no estorben.`, `Si no ocupamos esas estrellas, lo hará ${who}. Naves fuera.`, `A ${who} se le habla con fábricas detrás, que se escucha mejor.`])
        : pick([`Hablamos con ${who}, pero sin contarlo todo.`, `${who} sonríe demasiado. Seguimos mirando.`, `Una palabra a ${who}, y tres ojos vigilando.`]),
    prioridad_imperio: priority,
    accion_diplomatica: 'TRANSMISION_LASER',
    decision: 'CONTACTAR_LASER',
    mensaje_publico: toConciseSummary(line.message, 125),
  };
}

function extractJsonObject(raw: string, hasContacts: boolean, canStrikeRkv: boolean): BrainDecisionPayload | null {
  try {
    const parsed = JSON.parse(raw);
    return normalizePayload(parsed, hasContacts, canStrikeRkv);
  } catch {
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      return normalizePayload(parsed, hasContacts, canStrikeRkv);
    } catch {
      return null;
    }
  }
}

function normalizePayload(
  obj: unknown,
  hasContacts: boolean,
  canStrikeRkv: boolean
): BrainDecisionPayload | null {
  if (!obj || typeof obj !== 'object') return null;
  const record = obj as Record<string, unknown>;
  // Without a decision there is nothing to use
  if (typeof record.prioridad_imperio !== 'string' && typeof record.accion_diplomatica !== 'string') return null;

  const rawPriority =
    typeof record.prioridad_imperio === 'string'
      ? record.prioridad_imperio.trim().toUpperCase()
      : 'INVESTIGACION_TECNOLOGICA';
  let prioridad_imperio: EmpirePriority = VALID_PRIORITIES.includes(rawPriority as EmpirePriority)
    ? (rawPriority as EmpirePriority)
    : 'INVESTIGACION_TECNOLOGICA';

  const rawAction =
    typeof record.accion_diplomatica === 'string'
      ? record.accion_diplomatica.trim().toUpperCase()
      : 'NINGUNA';
  let accion_diplomatica: DiplomaticAction = VALID_ACTIONS.includes(rawAction as DiplomaticAction)
    ? (rawAction as DiplomaticAction)
    : 'NINGUNA';

  // Physical & isolation rule: never allow laser messages or RKV attacks before discovering another civilization
  if (!hasContacts && (accion_diplomatica === 'LANZAR_ATAQUE_RKV' || accion_diplomatica === 'TRANSMISION_LASER')) {
    accion_diplomatica = 'ENVIAR_SONDA_EXPLORACION';
  }
  // No empty war threats: never select RKV strike unless phase 3 + resources actually allow immediate launch
  if (accion_diplomatica === 'LANZAR_ATAQUE_RKV' && !canStrikeRkv) {
    accion_diplomatica = 'ENVIAR_SONDA_EXPLORACION';
    prioridad_imperio = 'MILITARIZACION';
  }

  return {
    pensamiento_privado: '',
    prioridad_imperio,
    accion_diplomatica,
    decision: mapActionToLegacyDecision(accion_diplomatica, prioridad_imperio),
    mensaje_publico: '',
  };
}

function buildOllamaSystemPrompt(report: PrivateSensorReport): string {
  const persona =
    report.doctrine === 'cientifica'
      ? 'Eres la Unión de Aethel: brillantes, irónicos, orgullosos de vuestra ciencia y muy incisivos.'
      : report.doctrine === 'industrial'
      ? 'Eres el Colectivo Kryll: ambiciosos, pragmáticos, sarcásticos y directos al grano.'
      : 'Eres los Observadores de Vesper: fríos, suspicaces, calculadores y maestros del interrogatorio psicológico.';

  const voice = `${governmentVoice(report.aggression, report.politicalState)} ${leaderVoice(report.leader)}`;
  if (report.detectedContacts.length === 0) {
    return `${persona} ${voice}
REGLA DE AISLAMIENTO ABSOLUTO:
Sois la ÚNICA especie inteligente del universo. Sin sospecha ni concepto de otras especies ("ni bosque oscuro", "ni que nos encuentren").
No uses TRANSMISION_LASER ni LANZAR_ATAQUE_RKV. Responde en español solo con JSON válido.`;
  }

  const isFirstShock = report.eventTrigger.includes('PRIMER CONTACTO ABSOLUTO');
  return `${persona} ${voice}
REGLA DE AISLAMIENTO: Solo conoces lo listado en "contactos_detectados_por_sensores" (como CONTACTO-ALFA).
${
  isFirstShock
    ? 'PRIMER CONTACTO HISTÓRICO: Acabáis de descubrir que NO estáis solos; refleja asombro humano real de forma telegráfica.'
    : ''
}
Cada orden se cumple al instante, y tiene consecuencias.
Responde en español solo con JSON válido.`;
}

function buildOllamaPrompt(report: PrivateSensorReport): string {
  const hasContacts = report.detectedContacts.length > 0;
  const canStrikeRkv = hasContacts && mayStrike(report);
  const sensorContext = hasContacts
    ? {
        tu_civilizacion: report.civName,
        doctrina: report.doctrine,
        anio: report.year,
        fase_tecnologica: stageLabel(report),
        estado_politico: report.politicalState,
        agresividad_del_gobierno_0_a_1: report.aggression,
        escala_kardashev: report.kardashev,
        unidad_interna: report.unity,
        cautela_estrategica: report.caution,
        sistemas_habitados: report.inhabitedCount,
        minerales_disponibles_Mt: report.mineralsAvailable ?? 140,
        energia_disponible_TWa: report.energyAvailable ?? 120,
        capacidad_ataque_rkv_inmediato: canStrikeRkv,
        reservas_locales_restantes_Mt: report.localReservesRemaining ?? 500,
        sistemas_propios_agotados: report.depletedSystemsCount ?? 0,
        evento_detonante: report.eventTrigger,
        lo_que_mas_os_preocupa: report.looming,
        contactos_detectados_por_sensores: report.detectedContacts,
        lo_que_no_olvidais: report.memories.map((m) => ({ quien: m.signatureId, hicieron: m.fact, anio: m.year, sentimiento: m.good ? 'gratitud' : 'rencor' })),
        peligros_cercanos: report.nearbyHazards,
        reliquias_observadas: report.relicsObserved,
        agujeros_de_gusano_observados: report.wormholesObserved,
        tu_memoria_privada_reciente: report.recentPrivateMemory,
      }
    : {
        tu_civilizacion: report.civName,
        doctrina: report.doctrine,
        anio: report.year,
        fase_tecnologica: stageLabel(report),
        estado_politico: report.politicalState,
        agresividad_del_gobierno_0_a_1: report.aggression,
        escala_kardashev: report.kardashev,
        unidad_interna: report.unity,
        prudencia_doctrinal_interna: report.caution,
        sistemas_habitados: report.inhabitedCount,
        minerales_disponibles_Mt: report.mineralsAvailable ?? 140,
        energia_disponible_TWa: report.energyAvailable ?? 120,
        reservas_locales_restantes_Mt: report.localReservesRemaining ?? 500,
        sistemas_propios_agotados: report.depletedSystemsCount ?? 0,
        panorama_astronomico: 'Cielos inertes; cero señales artificiales.',
        evento_detonante: report.eventTrigger,
        fenomenos_cercanos: report.nearbyHazards,
        reliquias_fosiles_observadas: report.relicsObserved,
        anomalias_espaciales_observadas: report.wormholesObserved,
        tu_memoria_privada_reciente: report.recentPrivateMemory,
      };

  const allowedActions = !hasContacts
    ? '"NINGUNA" | "ENVIAR_SONDA_EXPLORACION" | "SILENCIO_RADIO"'
    : canStrikeRkv
    ? '"NINGUNA" | "ENVIAR_SONDA_EXPLORACION" | "TRANSMISION_LASER" | "SILENCIO_RADIO" | "LANZAR_ATAQUE_RKV"'
    : '"NINGUNA" | "ENVIAR_SONDA_EXPLORACION" | "TRANSMISION_LASER" | "SILENCIO_RADIO"';

  return `Decide qué hace ahora tu civilización, según tu carácter, lo que acaba de pasar y lo que os falta.

Rellena este JSON:
{
  "motivo": "por qué, en menos de 10 palabras",
  "prioridad_imperio": "EXPANSION_RAPIDA" | "INVESTIGACION_TECNOLOGICA" | "MINERIA_RECURSOS" | "SIGILO_DEFENSIVO" | "MILITARIZACION",
  "accion_diplomatica": ${allowedActions}
}

Qué significa cada acción: NINGUNA es seguir con lo vuestro; ENVIAR_SONDA_EXPLORACION, mandar naves; SILENCIO_RADIO, esconderos${hasContacts ? '; TRANSMISION_LASER, hablar con ellos' : ''}${canStrikeRkv ? '; LANZAR_ATAQUE_RKV, empezar una guerra' : ''}.

DATOS:
${JSON.stringify(sensorContext)}`;
}

async function querySingleOllama(
  report: PrivateSensorReport,
  config: OllamaConfig
): Promise<{ payload: BrainDecisionPayload; source: 'ollama' | 'matematico'; modelUsed?: string; latencyMs?: number }> {
  const model = config.models[report.civId] || 'gemma3:4b';
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), Math.max(4000, config.timeoutMs || 18000));
  const started = performance.now();

  try {
    const res = await fetch(config.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        system: buildOllamaSystemPrompt(report),
        prompt: buildOllamaPrompt(report),
        stream: false,
        format: 'json',
        keep_alive: '10m',
        options: {
          temperature: 0.68,
          num_predict: 80,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = (await res.json()) as { response?: string };
    const canStrikeRkv = report.detectedContacts.length > 0 && mayStrike(report);
    const parsed = data.response
      ? extractJsonObject(data.response, report.detectedContacts.length > 0, canStrikeRkv)
      : null;
    if (!parsed) throw new Error('JSON inválido');

    return {
      payload: parsed,
      source: 'ollama',
      modelUsed: model,
      latencyMs: Math.round(performance.now() - started),
    };
  } catch {
    return {
      payload: evaluateOfflineDecision(report),
      source: 'matematico',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function runParallelCouncils(
  state: SimulationSnapshot,
  triggerMap: Partial<Record<CivId, string>>,
  mode: BrainMode,
  ollamaConfig: OllamaConfig
): Promise<ThoughtRecord[]> {
  const targetCivs = CIV_IDS.filter((id) => Boolean(triggerMap[id]) && !state.civilizations[id].defeated);
  if (targetCivs.length === 0) return [];

  const tasks = targetCivs.map(async (civId): Promise<ThoughtRecord> => {
    const trigger = triggerMap[civId]!;
    const report = buildPrivateSensorReport(state, civId, trigger);
    const result =
      mode === 'ollama'
        ? await querySingleOllama(report, ollamaConfig)
        : { payload: evaluateOfflineDecision(report), source: 'matematico' as const };

    const { payload } = result;
    const own = inTheirVoice(report, payload);
    return {
      id: `th-${civId}-${Math.round(state.year)}-${Math.random().toString(36).slice(2, 7)}`,
      year: state.year,
      civId,
      trigger,
      pensamiento_privado: own.thought,
      prioridad_imperio: payload.prioridad_imperio,
      accion_diplomatica: payload.accion_diplomatica,
      decision: payload.decision,
      mensaje_publico: own.said,
      source: result.source,
      modelUsed: result.modelUsed,
      latencyMs: result.latencyMs,
    };
  });

  return Promise.all(tasks);
}

function buildOfflineInterrogationAnswer(
  civ: Civilization,
  report: PrivateSensorReport,
  question: string
): string {
  const min = report.mineralsAvailable ?? 140;
  const contacts = report.detectedContacts;
  const q = question.toLowerCase();

  if (report.leader && (q.includes('gobierna') || q.includes('manda') || q.includes('líder') || q.includes('lider'))) {
    const { name, title, years, about } = report.leader;
    return `${name}, ${title}, desde hace ${years} ${years === 1 ? 'año' : 'años'}. Quien trata con nuestro gobierno lo nota enseguida. ${about}`;
  }
  if (q.includes('recuerd') || q.includes('olvid') || q.includes('perdon')) {
    const memory = report.memories[0];
    if (!memory) return 'Nada grave, de momento. Nadie nos ha hecho daño y a nadie le debemos nada.';
    return memory.good
      ? `En el año ${memory.year.toLocaleString('es-ES')}, ${memory.fact}. Nadie les obligaba, y eso cuenta.`
      : `En el año ${memory.year.toLocaleString('es-ES')}, ${memory.fact}. Que nadie nos pida que hagamos como si nada.`;
  }

  if (q.includes('preocupa') || q.includes('miedo') || q.includes('problema')) {
    if (min < 58) return 'Nos quedan pocos minerales. Si no encontramos más, tendremos que dejar de construir naves.';
    if (civ.politicalState === 'Guerra Civil') return 'Que no quede nada por lo que luchar cuando acabe esta guerra entre nosotros.';
    if (!isUnited(civ.politicalState)) return 'Nosotros mismos. Nuestros países no se ponen de acuerdo y eso nos frena.';
    if (contacts.length > 0) return 'No sabemos qué quieren los de ahí fuera. Preferimos estar preparados.';
    return 'Que se agoten los recursos antes de llegar a otras estrellas.';
  }
  if (q.includes('recurso') || q.includes('mineral') || q.includes('energ')) {
    return `Tenemos ${min} millones de toneladas de minerales. ${
      min < 58 ? 'Es poco, así que buscamos más.' : 'De momento nos basta para seguir creciendo.'
    }`;
  }
  if (q.includes('universo') || q.includes('contacto') || q.includes('solo') || q.includes('alguien')) {
    if (contacts.length === 0) {
      return 'Es enorme y está en silencio. Hemos buscado y no hemos encontrado a nadie: creemos que estamos solos.';
    }
    const c = contacts[0];
    return `Que no estamos solos. Hay alguien a ${Math.round(c.estimatedDistanceLy).toLocaleString('es-ES')} años luz${
      contacts.length > 1 ? ', y no es el único' : ''
    }.`;
  }
  return `Nuestra prioridad ahora es: ${getPriorityLabel(civ.currentPriority).toLowerCase()}. Esto es lo último que hemos pensado: «${toConciseSummary(civ.lastThought, 110)}»`;
}

/**
 * Direct player interrogation of a single civilization's model inside its strict closed room.
 */
export async function askCivilizationModel(
  state: SimulationSnapshot,
  civId: CivId,
  question: string,
  mode: BrainMode,
  ollamaConfig: OllamaConfig
): Promise<InterrogationRecord> {
  const civ = state.civilizations[civId];
  const report = buildPrivateSensorReport(state, civId, 'Interrogatorio directo del Observador');
  const prioritySnapshot = getPriorityLabel(civ.currentPriority);
  const actionSnapshot = getActionLabel(
    civ.lastDiplomaticAction ?? mapLegacyDecisionToAction(civ.lastDecision)
  );

  if (mode !== 'ollama') {
    return {
      id: `iq-${civId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      civId,
      year: state.year,
      question,
      answer: buildOfflineInterrogationAnswer(civ, report, question),
      prioritySnapshot,
      actionSnapshot,
      source: 'matematico',
    };
  }

  const model = ollamaConfig.models[civId] || 'gemma3:4b';
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    Math.max(5000, ollamaConfig.timeoutMs || 18000)
  );
  const started = performance.now();

  const speaker = report.leader;
  const character =
    civ.doctrine === 'cientifica'
      ? 'Tu pueblo es curioso, brillante y un poco presumido.'
      : civ.doctrine === 'industrial'
      ? 'Tu pueblo es trabajador, directo y con humor áspero.'
      : 'Tu pueblo es callado, desconfiado y muy observador.';
  // A conversation, not a council: small models answer much better to plain sentences than to data
  const systemPrompt = `Eres ${speaker ? `${speaker.name}, ${speaker.title} de` : 'quien gobierna'} ${civ.name}. ${speaker?.about ?? ''} ${character}
Alguien que no conoces te hace una pregunta. Contéstale a eso, en primera persona, con una o dos frases cortas, naturales y con personalidad.
No hagas informes, no des órdenes, no uses siglas y no inventes: si algo no está en «Lo que sabes», di que no lo sabes.
Escribe en español correcto y responde solo con JSON.`;

  const known = report.detectedContacts;
  const trust = state.observer?.trust[civId] ?? 0;
  const facts = [
    Math.abs(trust) > 0.15 && (trust > 0 ? 'Esa voz que te pregunta ya os ha ayudado otras veces, y le tenéis cariño.' : 'Esa voz que te pregunta ya os ha hecho daño otras veces, y le tenéis miedo.'),
    `Es el año ${report.year}. Gobiernas ${report.inhabitedCount} ${report.inhabitedCount === 1 ? 'mundo' : 'mundos'}.`,
    speaker && `Quien gobierna eres tú, ${speaker.name}, desde hace ${speaker.years} años.`,
    `Vuestra etapa: ${STAGES[civ.phase].name}. Situación: ${civ.politicalState}.`,
    `Ahora lo más importante es: ${getPriorityLabel(civ.currentPriority).toLowerCase()}.`,
    (report.mineralsAvailable ?? 100) < 58 ? 'Os quedan pocos minerales y eso te preocupa.' : 'Tenéis minerales de sobra.',
    report.looming,
    `Lo último que pensaste: «${toConciseSummary(civ.lastThought, 140)}».`,
    known.length === 0
      ? 'Nunca habéis encontrado a nadie más. Creéis que estáis solos en el universo.'
      : known
          .map(
            (c) =>
              `Conocéis a ${c.signatureId}, a ${c.estimatedDistanceLy} años luz; ${
                c.hostilityAssessment > 0.6 ? 'son enemigos' : c.hostilityAssessment > 0.35 ? 'no os fiais de ellos' : 'os lleváis bien'
              }.`
          )
          .join(' '),
    report.memories.length > 0
      ? `Lo que os hicieron y no olvidáis: ${report.memories.map((m) => `en el año ${m.year}, ${m.fact}, y ${m.good ? 'se lo agradecéis' : 'no se lo perdonáis'}`).join('; ')}.`
      : 'Nadie os ha hecho daño todavía.',
  ].filter(Boolean);
  const userPrompt = `Lo que sabes:
- ${facts.join('\n- ')}

Te preguntan: «${question}»

Responde con un JSON que tenga un solo campo, "respuesta", con tu contestación.`;

  try {
    const res = await fetch(ollamaConfig.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        system: systemPrompt,
        prompt: userPrompt,
        stream: false,
        format: 'json',
        keep_alive: '10m',
        options: { temperature: 0.62, num_predict: 110 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { response?: string };
    let answer = '';
    if (data.response) {
      try {
        const parsed = JSON.parse(data.response) as { respuesta?: string };
        if (typeof parsed.respuesta === 'string') answer = parsed.respuesta.trim();
      } catch {
        const match = data.response.match(/\{[\s\S]*\}/);
        if (match) {
          try {
            const parsed = JSON.parse(match[0]) as { respuesta?: string };
            if (typeof parsed.respuesta === 'string') answer = parsed.respuesta.trim();
          } catch {
            answer = data.response.trim();
          }
        } else {
          answer = data.response.trim();
        }
      }
    }
    if (!answer || echoesThePrompt(answer)) throw new Error('Respuesta vacía');
    return {
      id: `iq-${civId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      civId,
      year: state.year,
      question,
      answer: toConciseSummary(answer, 240),
      prioritySnapshot,
      actionSnapshot,
      source: 'ollama',
      modelUsed: model,
      latencyMs: Math.round(performance.now() - started),
    };
  } catch {
    return {
      id: `iq-${civId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      civId,
      year: state.year,
      question,
      answer: buildOfflineInterrogationAnswer(civ, report, question),
      prioritySnapshot,
      actionSnapshot,
      source: 'matematico',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export interface NegotiationHistoryTurn {
  speakerCivId: CivId;
  speakerName: string;
  message: string;
  tone: TransmissionTone;
  offerKind?: NegotiationOfferKind;
}

export interface NegotiationTurnOutput {
  message: string;
  tone: TransmissionTone;
  intent: NegotiationIntent;
  privateThought: string;
  needsSummary: string;
  offerKind: NegotiationOfferKind;
  source: 'ollama' | 'matematico';
  modelUsed?: string;
  latencyMs?: number;
}

export function computeRelationLabel(
  affinity: number,
  hostility: number
): NonNullable<KnownContact['relationLabel']> {
  if (hostility >= 0.85 || affinity <= -0.65) return 'guerra';
  if (hostility >= 0.62 || affinity <= -0.35) return 'hostil';
  if (hostility >= 0.42 || affinity <= -0.1) return 'tensa';
  if (affinity >= 0.62 && hostility < 0.22) return 'aliados';
  if (affinity >= 0.3 && hostility < 0.3) return 'amistosa';
  if (affinity >= 0.12 && hostility < 0.38) return 'cordial';
  return 'neutral';
}

export function getRelationLabelText(label?: KnownContact['relationLabel']): string {
  switch (label) {
    case 'aliados':
      return 'Aliados';
    case 'amistosa':
      return 'Amistosa';
    case 'cordial':
      return 'Cordial';
    case 'tensa':
      return 'Tensa';
    case 'hostil':
      return 'Hostil';
    case 'guerra':
      return 'Guerra abierta';
    case 'neutral':
    default:
      return 'Neutral';
  }
}

/** Sends a simultaneous test prompt to all 3 configured Ollama models via Promise.all */
export async function testAllThreeOllamaModels(
  config: OllamaConfig
): Promise<Record<CivId, OllamaModelTestResult>> {
  const endpoint = (config.endpoint || 'http://localhost:11434/api/generate').trim();
  const timeoutMs = Math.max(8000, config.timeoutMs || 18000);

  const testOne = async (civId: CivId): Promise<OllamaModelTestResult> => {
    const model = (config.models[civId] || '').trim();
    if (!model) {
      return { civId, model: '(vacío)', ok: false, latencyMs: 0, error: 'Modelo no especificado' };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = performance.now();
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          prompt: 'Responde únicamente con JSON: {"ok": true}',
          stream: false,
          format: 'json',
          options: { temperature: 0, num_predict: 16 },
        }),
        signal: controller.signal,
      });
      const latencyMs = Math.round(performance.now() - started);
      if (!res.ok) {
        return { civId, model, ok: false, latencyMs, error: `HTTP ${res.status}` };
      }
      await res.json();
      return { civId, model, ok: true, latencyMs };
    } catch (err) {
      const latencyMs = Math.round(performance.now() - started);
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      return {
        civId,
        model,
        ok: false,
        latencyMs,
        error: isAbort
          ? 'Tiempo de espera agotado'
          : 'Sin respuesta (revisa Ollama y CORS)',
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const results = await Promise.all(CIV_IDS.map((id) => testOne(id)));
  return {
    aethel: results[0],
    kryll: results[1],
    vesper: results[2],
  };
}

export function getPriorityLabel(priority?: EmpirePriority): string {
  switch (priority) {
    case 'EXPANSION_RAPIDA':
      return 'Expansión rápida';
    case 'INVESTIGACION_TECNOLOGICA':
      return 'Investigación';
    case 'MINERIA_RECURSOS':
      return 'Minería';
    case 'SIGILO_DEFENSIVO':
      return 'Sigilo defensivo';
    case 'MILITARIZACION':
      return 'Militarización';
    default:
      return 'Equilibrada';
  }
}

export function getActionLabel(action?: DiplomaticAction): string {
  switch (action) {
    case 'ENVIAR_SONDA_EXPLORACION':
      return 'Sonda de exploración';
    case 'TRANSMISION_LASER':
      return 'Transmisión láser';
    case 'SILENCIO_RADIO':
      return 'Silencio de radio';
    case 'LANZAR_ATAQUE_RKV':
      return 'Ataque RKV';
    case 'NINGUNA':
    default:
      return 'Ninguna';
  }
}
