export type SpectralType = 'O' | 'B' | 'A' | 'F' | 'G' | 'K' | 'M';

export type CivId = 'aethel' | 'kryll' | 'vesper';

/** Stages described in sim/history.ts */
export type CivPhase = 1 | 2 | 3 | 4 | 5 | 6;

export type PoliticalState =
  | 'Divididos'
  | 'Guerra Fría'
  | 'Crisis Climática'
  | 'Crisis Nuclear'
  | 'Unificados'
  | 'Edad de Oro'
  | 'Guerra Civil';

export type CivDecisionType =
  | 'SILENCIO'
  | 'INVESTIGAR'
  | 'CONTACTAR_LASER'
  | 'FORTIFICAR'
  | 'ATACAR_RKV';

export type EmpirePriority =
  | 'EXPANSION_RAPIDA'
  | 'INVESTIGACION_TECNOLOGICA'
  | 'MINERIA_RECURSOS'
  | 'SIGILO_DEFENSIVO'
  | 'MILITARIZACION';

export type DiplomaticAction =
  | 'NINGUNA'
  | 'ENVIAR_SONDA_EXPLORACION'
  | 'TRANSMISION_LASER'
  | 'SILENCIO_RADIO'
  | 'LANZAR_ATAQUE_RKV';

export type ObserverTool =
  | 'select'
  | 'asteroid'
  | 'derelict'
  | 'wormhole'
  | 'supernova'
  | 'sociology';

export type TimeWarpSpeed = 0 | 1 | 5 | 18 | 50 | 500 | 5000 | 25000;

export type BrainMode = 'offline' | 'ollama';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Nation {
  id: string;
  name: string;
  share: number; // 0..1 economic/power share
  spaceBudget: number; // 0..1
  aggression: number; // 0..1
  satellites: number;
  lunarProbes: number;
}

export interface Planet {
  id: string;
  name: string;
  orbitRadius: number; // local display AU-scaled units
  orbitSpeed: number; // rad / sim-year (clamped for visual smoothness)
  angle: number;
  radius: number; // visual radius
  kind: 'rocoso' | 'oceánico' | 'desértico' | 'gigante_gaseoso' | 'helado';
  habitable: boolean;
  homeworld: boolean;
  moons: Array<{
    radius: number;
    orbitRadius: number;
    angle: number;
    speed: number;
  }>;
  cfcLevel: number; // 0..1 atmospheric industrial technosignature
  populationB: number; // billions
  color: string;
  /** Craters left by attacks. Absent in games from before they existed. */
  scars?: PlanetScar[];
}

export interface PlanetScar {
  year: number;
  /** Decides where it is and what shape it has. */
  seed: number;
  /** Angular radius. */
  size: number;
}

export type StrikeKind = 'impacto' | 'defensa' | 'asteroide' | 'amenaza' | 'milagro';

/** Something that hit a system, or tried to: what the map needs to show it. */
export interface Strike {
  id: string;
  year: number;
  kind: StrikeKind;
  systemId: string;
  planetId?: string;
  attackerId?: CivId;
  defenderId?: CivId;
  /** Direction of flight, on the plane of the map. */
  dirX: number;
  dirY: number;
}

export interface StarSystem {
  id: string;
  catalogName: string;
  spectralType: SpectralType;
  temperatureK: number;
  luminositySolar: number;
  massSolar: number;
  /** Polar coords relative to local galaxy core (centerX, centerY) for differential rotation */
  galaxyIndex?: number;
  centerX?: number;
  centerY?: number;
  yOffset?: number;
  bornYear?: number;
  r: number;
  theta: number;
  angularSpeed: number; // rad / sim-year
  x: number;
  y: number;
  color: string;
  radius: number;
  richness: number; // 0.2..1.0 mineral wealth
  mineralMax?: number; // finite total extractable mineral reserve (Mt)
  mineralRemaining?: number; // remaining extractable mineral reserve (Mt)
  planets: Planet[];
  ownerId: CivId | null;
  isHomeworld: boolean;
  outpostLevel: number; // 0..1
  dysonProgress: number; // 0..1
  orbitalStations: number;
  asteroidHarvesters: number;
  spaceTelescopes: number;
  derelictCount: number;
  derelictStudiedBy: CivId[];
  radarPulseCooldown: number;
  unstable: boolean;
  collapsedType: null | 'pulsar' | 'black_hole';
}

export interface Pulsar {
  id: string;
  name: string;
  galaxyIndex?: number;
  centerX?: number;
  centerY?: number;
  yOffset?: number;
  r: number;
  theta: number;
  angularSpeed: number;
  x: number;
  y: number;
  spinAngle: number;
  spinSpeed: number; // visual rad/s
  periodMs: number;
  maskRadius: number; // world units (EM noise interference radius)
}

export interface BlackHole {
  id: string;
  name: string;
  supermassive: boolean;
  galaxyIndex?: number;
  centerX?: number;
  centerY?: number;
  yOffset?: number;
  r: number;
  theta: number;
  angularSpeed: number;
  x: number;
  y: number;
  eventHorizonRadius: number;
  accretionRadius: number;
  gravityRadius: number;
  massSolar: number;
  penroseHarvestedBy: CivId[];
}

export interface Nebula {
  id: string;
  name: string;
  galaxyIndex?: number;
  centerX?: number;
  centerY?: number;
  yOffset?: number;
  r: number;
  theta: number;
  angularSpeed: number;
  x: number;
  y: number;
  radius: number;
  density: number; // 0.35..0.9 attenuation factor
  opticalBlock: number;
  radioAttenuation: number;
  lobes: Array<{ dx: number; dy: number; rx: number; ry: number; rot: number; alpha: number }>;
  tint: string;
}

export interface KnownContact {
  targetCivId: CivId;
  firstDetectedYear: number;
  lastKnownX: number;
  lastKnownY: number;
  method: 'espectroscopia' | 'dyson_ir' | 'radar' | 'laser' | 'gusano' | 'derelict';
  confidence: number; // 0..1
  lightDelayYears: number;
  hostility: number; // 0..1
  affinity?: number; // -1 (odio/guerra) .. +1 (alianza estrecha)
  relationLabel?: 'aliados' | 'amistosa' | 'cordial' | 'neutral' | 'tensa' | 'hostil' | 'guerra';
  activePact?: 'ninguno' | 'comercio' | 'investigacion' | 'no_agresion' | 'alianza';
  pactExpiresYear?: number;
  lastMessageReceived?: string;
  lastMessageYear?: number;
}

export interface ThoughtRecord {
  id: string;
  year: number;
  civId: CivId;
  trigger: string;
  pensamiento_privado: string;
  prioridad_imperio?: EmpirePriority;
  accion_diplomatica?: DiplomaticAction;
  decision: CivDecisionType;
  mensaje_publico: string;
  source: 'matematico' | 'ollama';
  modelUsed?: string;
  latencyMs?: number;
}

export type LeaderTrait =
  | 'guerrero'
  | 'paranoico'
  | 'populista'
  | 'visionario'
  | 'comerciante'
  | 'sabio'
  | 'diplomatico';

export interface Leader {
  name: string;
  trait: LeaderTrait;
  factionId?: string;
  since: number;
  /** Year in which the term ends, unless something happens first. */
  until: number;
}

export interface PastLeader {
  name: string;
  trait: LeaderTrait;
  from: number;
  to: number;
  /** How it ended, to go after the name: "murió en el cargo". */
  ending: string;
}

export type MemoryKind = 'ataque' | 'pacto' | 'tregua' | 'mentira' | 'ayuda';

/** Something a civilization does not forget about another one. */
export interface Memory {
  year: number;
  about: CivId;
  kind: MemoryKind;
  /** From -1 (unforgivable) to 1 (a debt of gratitude). */
  weight: number;
  /** For the person: "Kryll destruyó HD-210". */
  text: string;
  /** The same, said to their face: "destruisteis HD-210". */
  said: string;
  /** A lie that has not been found out yet. */
  hiddenUntil?: number;
}

/** Lifelong tendency chosen when the universe was created. Without one, the usual character. */
export type Temper = 'pacifica' | 'guerrera';

export interface CivLook {
  name: string;
  color: string;
}

/** What the person has changed; the rest keeps its original name and colour. */
export type Identities = Partial<Record<CivId, Partial<CivLook>>>;

/** Achievements of this universe and its best marks. */
export interface Feats {
  got: Partial<Record<string, { year: number; civId?: CivId }>>;
  best: {
    worlds?: { n: number; civId: CivId };
    peace?: { n: number };
    leader?: { n: number; name: string; civId: CivId };
  };
  lastAttack?: number;
  /** Who has been, at some point, clearly the smallest. */
  wasLast?: Partial<Record<CivId, boolean>>;
}

export interface Civilization {
  temper?: Temper;
  id: CivId;
  name: string;
  shortName: string;
  color: string;
  colorHex: number;
  doctrine: 'cientifica' | 'industrial' | 'cautelosa';
  homeSystemId: string;
  phase: CivPhase;
  politicalState: PoliticalState;
  kardashev: number; // e.g., 0.72 -> 2.10
  unity: number; // 0..1
  caution: number; // 0..1 (Dark Forest inclination)
  science: number; // 0..100+
  industry: number; // 0..100+
  military: number; // 0..100+
  minerals?: number; // finite mineral stockpile (Mt)
  energy?: number; // finite energy reserve (TWa)
  signaturePower: number; // detectable EM/IR footprint
  nations: Nation[];
  inhabitedSystemIds: string[];
  stationsTotal: number;
  telescopesTotal: number;
  harvestersTotal: number;
  crisisTimerYears: number;
  knownContacts: Partial<Record<CivId, KnownContact>>;
  knownDerelicts: string[];
  knownWormholes: string[];
  penroseActive: boolean;
  lastDecision: CivDecisionType;
  currentPriority?: EmpirePriority;
  lastDiplomaticAction?: DiplomaticAction;
  radioSilenceYears?: number;
  lastThought: string;
  lastPublicMessage: string;
  expansionCooldown: number;
  spectroscopyCooldown: number;
  decisionCooldown: number;
  defeated: boolean;
  shipsLostToBH: number;
  /** These three are absent in games from before leaders existed, and appear as they are played. */
  leader?: Leader;
  pastLeaders?: PastLeader[];
  memories?: Memory[];
}

export type SignalKind =
  | 'radio_leak'
  | 'radar_burst'
  | 'cfc_light'
  | 'dyson_ir'
  | 'laser_beam'
  | 'supernova_front';

export interface SignalWave {
  id: string;
  kind: SignalKind;
  originCivId: CivId | null;
  originSystemId: string;
  originX: number;
  originY: number;
  targetSystemId?: string;
  targetCivId?: CivId;
  targetAngle?: number; // for narrow laser beams
  beamHalfWidth?: number;
  radius: number; // grows at speed c
  maxRadius: number;
  power: number; // initial intensity
  color: string;
  createdYear: number;
  message?: string;
  viaWormholeId?: string;
  detectedBy: CivId[];
  maskedLoggedBy: CivId[];
}

export type VesselKind = 'von_neumann' | 'colony' | 'rkv' | 'asteroid';

export interface Vessel {
  id: string;
  name?: string;
  mission?: string;
  kind: VesselKind;
  civId: CivId | null;
  fromSystemId: string | null;
  toSystemId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speedC: number; // fraction of c
  shielded: boolean;
  trail: Vec2[];
  launchedYear: number;
  arrived: boolean;
  destroyed: boolean;
  /** Its target knows it is coming. */
  warned?: boolean;
}

export interface Wormhole {
  id: string;
  name: string;
  systemAId: string;
  systemBId: string;
  createdYear: number;
  stability: number; // 0..1
  usedBy: CivId[];
}

export type ChronicleCategory =
  | 'interno'
  | 'deteccion'
  | 'expansion'
  | 'contacto'
  | 'exotico'
  | 'intervencion'
  | 'crisis';

export interface ChronicleEntry {
  id: string;
  year: number;
  category: ChronicleCategory;
  civId?: CivId;
  systemId?: string;
  focusX?: number;
  focusY?: number;
  title: string;
  detail: string;
  critical: boolean;
}

export interface PrivateSensorReport {
  civId: CivId;
  civName: string;
  doctrine: 'cientifica' | 'industrial' | 'cautelosa';
  year: number;
  phase: CivPhase;
  politicalState: PoliticalState;
  /** 0..1, from the factions that hold the power */
  aggression: number;
  leader?: { name: string; title: string; about: string; years: number };
  /** Past dealings with each contact, without giving away who it is. */
  memories: Array<{ signatureId: string; year: number; fact: string; good: boolean }>;
  kardashev: number;
  unity: number;
  caution: number;
  inhabitedCount: number;
  eventTrigger: string;
  /** In a guardian game: what is coming, and what they know of the person. */
  looming?: string;
  detectedContacts: Array<{
    signatureId: string; // anonymized if early, or species label once resolved
    method: string;
    estimatedDistanceLy: number;
    lightDelayYears: number;
    confidence: number;
    hostilityAssessment: number;
    lastMessage?: string;
  }>;
  nearbyHazards: {
    pulsarNoisePresent: boolean;
    nebulaShadowPresent: boolean;
    blackHolesWithinRange: number;
  };
  relicsObserved: number;
  wormholesObserved: number;
  mineralsAvailable?: number;
  energyAvailable?: number;
  localReservesRemaining?: number;
  depletedSystemsCount?: number;
  recentPrivateMemory: Array<{
    year: number;
    trigger: string;
    thought: string;
    priority: EmpirePriority;
    action: DiplomaticAction;
  }>;
}

export interface InterrogationRecord {
  id: string;
  civId: CivId;
  year: number;
  question: string;
  answer: string;
  prioritySnapshot: string;
  actionSnapshot: string;
  source: 'ollama' | 'matematico';
  modelUsed?: string;
  latencyMs?: number;
}

/** The short scenes of what happens in the galaxy by itself. */
export type EventMoment =
  | 'independencia' | 'bandera' | 'bloqueo' | 'guerracivil' | 'nuclear' | 'tension' | 'clima' | 'dorada' | 'ocaso' | 'union' | 'dyson' | 'penrose' | 'engullida'
  | 'supernova' | 'colapso' | 'onda' | 'llamarada' | 'colonia' | 'frente' | 'paz' | 'descubre' | 'mentira' | 'ciencia' | 'agotado'
  | 'accidente' | 'silencio' | 'naceestrella' | 'imperio' | 'lanza' | 'choque';

/** The short scenes: what is going on, or what comes of a decision. */
export type MomentKind =
  | EventMoment
  | 'sueno' | 'golpe' | 'disparo' | 'desvio' | 'roza' | 'acecho' | 'bala' | 'escudo' | 'caravana' | 'vuelven' | 'comercio' | 'guerra'
  | 'sabotaje' | 'apagon' | 'fiesta' | 'culto' | 'senal' | 'mensaje' | 'estrella' | 'plaga' | 'construir' | 'nace' | 'tormenta'
  | 'amenaza' | 'retirada' | 'devora' | 'puente' | 'idea' | 'encuentro' | 'vela' | 'busca' | 'oculta' | 'caza' | 'reliquia'
  | 'pecio' | 'mente' | 'rio' | 'discurso' | 'despegue';

export type CinematicKind = 'moment' | 'speech' | 'rockets' | 'impact' | 'defense' | 'cosmic' | 'victory' | 'defeat' | 'awaken' | 'raid' | 'voice' | 'alliance' | 'found';

export interface BrainDecisionPayload {
  pensamiento_privado: string;
  prioridad_imperio: EmpirePriority;
  accion_diplomatica: DiplomaticAction;
  decision: CivDecisionType;
  mensaje_publico: string;
}

export interface OllamaModelTestResult {
  civId: CivId;
  model: string;
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export interface OllamaConfig {
  endpoint: string;
  models: Record<CivId, string>;
  timeoutMs: number;
}

export type TransmissionTone =
  | 'amistoso'
  | 'cooperacion'
  | 'negociacion'
  | 'rechazo'
  | 'arrogante'
  | 'amenaza'
  | 'desprecio'
  | 'ultimatum'
  | 'guerra'
  | 'tregua'
  | 'traicion'
  | 'burla'
  | 'panico'
  | 'orgullo';

export type NegotiationIntent = 'honesta' | 'mentira' | 'farol';

export type NegotiationOfferKind =
  | 'comercio_minerales'
  | 'comercio_energia'
  | 'intercambio_ciencia'
  | 'tregua'
  | 'alianza'
  | 'ultimatum'
  | 'ruptura'
  | 'saludo';

export interface LiveNegotiationStatus {
  threadId: string;
  civA: CivId;
  civB: CivId;
  speakingCivId: CivId;
  turn: number;
  maxTurns: number;
  topic: string;
}

export interface TransmissionRecord {
  id: string;
  year: number;
  fromCivId: CivId;
  toCivId: CivId;
  channel: 'laser' | 'radio' | 'gusano';
  delayYears: number;
  message: string;
  tone: TransmissionTone;
  escalated: boolean;
  threadId?: string;
  turnIndex?: number;
  intent?: NegotiationIntent;
  privateThought?: string;
  needsSummary?: string;
  offerKind?: NegotiationOfferKind;
  /** Said in a council, and what was defended. */
  council?: { about: CouncilAbout; view: CouncilView; phase: CallPhase; mood: CallMood; hangs?: boolean };
  source?: 'ollama' | 'matematico';
  modelUsed?: string;
  latencyMs?: number;
  focusX?: number;
  focusY?: number;
}

export interface SimulationSnapshot {
  version: number;
  seed: number;
  year: number;
  speed: TimeWarpSpeed;
  autoBrake: boolean;
  stars: StarSystem[];
  pulsars: Pulsar[];
  blackHoles: BlackHole[];
  nebulae: Nebula[];
  civilizations: Record<CivId, Civilization>;
  signals: SignalWave[];
  vessels: Vessel[];
  wormholes: Wormhole[];
  chronicle: ChronicleEntry[];
  thoughts: ThoughtRecord[];
  transmissions?: TransmissionRecord[];
  /** The last call between two of them, or the one going on. */
  call?: Council;
  /** How the previous ones ended, newest first, for them to remember. */
  calls?: Array<{ year: number; a: CivId; b: CivId; about: CouncilAbout; verdict: string; matter?: string }>;
  /** Years in which the person whispered something, and how many times it worked. */
  whispers?: number[];
  whispersHeard?: number;
  interrogations?: InterrogationRecord[];
  /** Last attacks, newest first. */
  strikes?: Strike[];
  /** Decision waiting for the person. */
  dilemma?: Dilemma | null;
  lastDilemma?: { year: number; kind: DilemmaKind };
  /** Free game: what the person is trying to achieve now, and how the others went. */
  challenge?: Challenge | null;
  challenges?: ChallengeRecord;
  /** What the civilizations think of whoever is watching them. */
  observer?: { trust: Partial<Record<CivId, number>>; decisions: number };
  /** Samples for the chart. They get further apart as the game grows, so there are never too many. */
  records?: UniverseRecord[];
  /** Name of this line of history: going back in time starts another one. */
  branch?: string;
  /** Lines this one comes from, and the year in which it left each of them. */
  lineage?: Array<{ branch: string; until: number }>;
  lastMomentYear?: number;
  /** What had happened before going back, to compare. */
  otherFuture?: UniverseRecord[];
  recordEvery?: number;
  identities?: Identities;
  feats?: Feats;
  /** Only while a guardian game is being played. */
  guardian?: Guardian;
  milestones?: Milestone[];
}

export type ChallengeKind = 'alianza' | 'contacto' | 'trio' | 'ciencia' | 'adelantar' | 'humos';

/** Something to achieve before a date, with only a few ways to step in. */
export interface Challenge {
  id: string;
  kind: ChallengeKind;
  a: CivId;
  b?: CivId;
  title: string;
  text: string;
  tip: string;
  startYear: number;
  deadline: number;
  /** Times the person can still step in. */
  moves: number;
  /** One more can be earned with a minigame, and only tried once. */
  earned?: boolean;
  stars: 1 | 2 | 3;
  /** Where it was at the beginning, and where it has to get. */
  from: number;
  goal: number;
}

export interface ChallengeRecord {
  stars: number;
  won: number;
  lost: number;
  streak: number;
  /** Newest first. */
  log: Array<{ kind: ChallengeKind; title: string; stars: number; year: number; won: boolean }>;
}

// ------------------------------------------------------------------ Guardian game

export type ThreatId = 'marea' | 'devorador' | 'silencio';
export type Difficulty = 'tranquila' | 'normal' | 'dificil';
export type PowerId = 'vision' | 'calma' | 'escudo' | 'impulso' | 'riqueza' | 'velo' | 'castigo' | 'puente';
/** What a civilization does once it knows that somebody watches over it. */
export type GuardianStance = 'culto' | 'caza' | 'pacto';

/** Minigames, and how well one has gone: perfect, fine or badly. */
export type GameKind =
  | 'escudo'
  | 'sintonia'
  | 'vuelo'
  | 'constelacion'
  | 'honda'
  | 'aterrizaje'
  | 'cupula'
  | 'caza'
  | 'espejos'
  | 'latido';
export interface GameResult {
  skill: 'gran' | 'bien' | 'mal';
  /** From 0 to 1. */
  score: number;
  /** Left to chance: nothing was played. */
  luck?: boolean;
}

/** How the last battle went, when the person has played it. */
export interface BattleResult {
  won: boolean;
  /** What was left of each side, 0..1. */
  enemy: number;
  fleet: number;
  pulsesLeft: number;
  usedPulses: number;
  sacrificed: boolean;
}

export interface GuardianCard {
  id: string;
  kind: string;
  year: number;
  civId: CivId;
  otherId: CivId;
  thirdId: CivId;
  refId?: string;
  /** The old decision that has brought this about. */
  because?: string;
  title: string;
  text: string;
  options: Array<{ id: string; label: string; hint: string; cost: number; game?: GameKind }>;
}

export interface GuardianChange {
  text: string;
  good: boolean;
}

/** In the free game, and now and then in the other one, they talk about whatever they like. */
export type CouncilAbout = 'amenaza' | 'guardian' | 'libre';
export type CallMood = 'contento' | 'tranquilo' | 'enfadado' | 'asustado' | 'triste' | 'desconfiado' | 'burlon' | 'orgulloso';
/** A thought that the person slips into a call. */
export type WhisperKind = 'calma' | 'duda' | 'idea' | 'valor' | 'amigo' | 'nadie';

export type CallPhase = 'saludo' | 'charla' | 'despedida';
/** What somebody defends in a council: the first four about the threat, the others about the person. */
export type CouncilView = 'prepararse' | 'unirse' | 'negar' | 'esconderse' | 'confiar' | 'desconfiar' | 'temer' | 'buscar'
  // About anything else
  | 'charlar' | 'aliarse' | 'comerciar' | 'compartir' | 'calmar' | 'enganar' | 'burlarse' | 'amenazar' | 'romper' | 'atacar';

export interface CouncilLine {
  civId: CivId;
  message: string;
  thought?: string;
  view: CouncilView;
  phase: CallPhase;
  mood: CallMood;
  /** Ends the call there and then, without waiting for an answer. */
  hangs?: boolean;
  source: 'ollama' | 'matematico';
  modelUsed?: string;
  latencyMs?: number;
}

/** A call between two of them, from the greeting to the goodbye. */
export interface Council {
  /** The call of the night before the end. */
  eve?: boolean;
  id: string;
  year: number;
  about: CouncilAbout;
  a: CivId;
  b: CivId;
  /** The person made them talk. */
  asked?: boolean;
  /** Something the person did, for them to talk about. */
  deed?: string;
  lines: CouncilLine[];
  /** What moved them to call. */
  topic?: string;
  /** What they bring up when they can talk about anything. */
  subject?: string;
  /** Who is thinking what to say. */
  speaking?: CivId;
  done: boolean;
  verdict?: string;
  changes?: GuardianChange[];
  /** Two that have just become allies. */
  allied?: [CivId, CivId];
  /** They are about to say goodbye, and the person can still slip something in. */
  open?: boolean;
  whisper?: { kind: WhisperKind; noticed: boolean; result: string };
}

export interface GuardianOutcome {
  title: string;
  detail: string;
  changes: GuardianChange[];
  skill?: GameResult['skill'];
  /** Two that have just become allies. */
  allied?: [CivId, CivId];
}

export interface GuardianResult {
  won: boolean;
  how: 'resistir' | 'energia' | 'sacrificio';
  defence: number;
  need: number;
  survivors: CivId[];
  parts: Array<{ label: string; points: number }>;
  /** Multiplier of the difficulty. */
  times: number;
  score: number;
  rank: string;
}

export interface Guardian {
  /** They have already had it. */
  eve?: boolean;
  threat: ThreatId;
  difficulty: Difficulty;
  startYear: number;
  arrival: number;
  need: number;
  energy: number;
  maxEnergy: number;
  powers: PowerId[];
  /** How seriously each one takes what is coming, 0..1. */
  will: Record<CivId, number>;
  /** How much each one knows about the person, 0..1. */
  exposure: Record<CivId, number>;
  stance: Partial<Record<CivId, GuardianStance>>;
  shields: Partial<Record<CivId, boolean>>;
  /** Defence that does not depend on anybody. */
  bonus: number;
  card: GuardianCard | null;
  nextCard: number;
  lastCard?: number;
  lastShot?: number;
  lastYear: number;
  foundAt?: Partial<Record<CivId, number>>;
  /** Kinds of card already seen, newest first, and how many times each. */
  seen: string[];
  times: Record<string, number>;
  /** Shots already asked about. */
  shots: string[];
  /** Attack already told. */
  lastStrike?: string;
  /** Who has a ship ready to run away. */
  ark?: CivId;
  echoes: Array<{ kind: string; year: number; because: string; civId: CivId; otherId: CivId }>;
  regrets: Array<{ civId: CivId; year: number; what: string }>;
  deeds: Array<{ year: number; title: string; choice?: string }>;
  raids: number;
  offered: boolean;
  /** Decisions in a row without anything to play. */
  sinceGame?: number;
  played?: number;
  perfect?: number;
  /** When the next call is due. */
  nextCouncil?: number;
  /** Something that happened without asking, still to be told. */
  news?: GuardianOutcome;
  phase: 'jugando' | 'final' | 'fin';
  result?: GuardianResult;
}

/** The three civilizations at a given moment, in the order of CIV_IDS. */
export interface UniverseRecord {
  year: number;
  worlds: number[];
  tech: number[];
  army: number[];
}

/** A turning point, kept for good so the whole story can be told. */
export interface Milestone {
  year: number;
  title: string;
  detail: string;
  civId?: CivId;
}

export type DilemmaKind =
  | 'ataque' | 'guerra_civil' | 'mentira' | 'mediar' | 'escasez' | 'rezagada' | 'soledad'
  // The ones below, except the last two, can be solved with one's own hands
  | 'roca' | 'naufragio' | 'plaga' | 'estrella' | 'recado' | 'hielo' | 'refugiados' | 'artista';

export interface Dilemma {
  id: string;
  year: number;
  kind: DilemmaKind;
  civId: CivId;
  otherId?: CivId;
  /** Ship or place it is about. */
  refId?: string;
  title: string;
  text: string;
  /** With `game`, it is played, and how it goes depends on it. */
  options: Array<{ id: string; label: string; hint: string; game?: GameKind }>;
}

export interface SimulationHUDState {
  year: number;
  speed: TimeWarpSpeed;
  autoBrake: boolean;
  civilizations: Record<CivId, Civilization>;
  chronicle: ChronicleEntry[];
  thoughts: ThoughtRecord[];
  counts: {
    stars: number;
    pulsars: number;
    blackHoles: number;
    nebulae: number;
    signals: number;
    vessels: number;
    wormholes: number;
    derelicts: number;
  };
  aiInFlight: boolean;
  lastAutoBrakeEvent: string | null;
  lastSavedAt: number | null;
}

export type SelectedObject =
  | { kind: 'star' | 'pulsar' | 'black_hole' | 'nebula' | 'wormhole'; id: string }
  | { kind: 'planet'; id: string; systemId: string }
  | { kind: 'vessel'; id: string }
  | {
      kind: 'station';
      id: string;
      systemId: string;
      name: string;
      assetKind: 'station' | 'telescope' | 'harvester' | 'satellite';
      mission: string;
      civId: CivId;
      orbitLabel: string;
    };
