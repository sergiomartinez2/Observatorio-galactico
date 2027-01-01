import { moodFor, type Mood } from '../sim/history';
import type {
  Civilization,
  CivId,
  EmpirePriority,
  PoliticalState,
  SpectralType,
} from '../types/simulation';

export interface GlossaryTerm {
  id: string;
  term: string;
  text: string;
  /** Finds the term inside texts written by the simulation. */
  match: RegExp;
}

/** Plain-language explanations shared by the help window and the event history. */
export const GLOSSARY: GlossaryTerm[] = [
  {
    id: 'kardashev',
    term: 'Nivel tecnológico (escala de Kardashev)',
    text: 'Mide cuánta energía sabe usar una civilización. La humanidad ronda el 0,7. Con un 1 aprovecharía toda la de su planeta y con un 2, toda la de su estrella.',
    match: /kardashev/i,
  },
  {
    id: 'etapas',
    term: 'Etapas de una civilización',
    text: 'Hay seis: mundo natal, era espacial, primeras colonias, imperio estelar, ingeniería estelar y civilización galáctica. Para pasar a la siguiente hace falta tecnología y, más adelante, también un número de mundos.',
    match: /nueva etapa/i,
  },
  {
    id: 'gobierno',
    term: 'Carácter del gobierno',
    text: 'Cada civilización se divide en grupos más pacíficos o más agresivos, y su carácter depende de quién manda. Cambia con golpes de Estado, guerras civiles y ataques, así que ninguna es siempre la más peligrosa.',
    match: /golpe de estado|cambio pacífico|guerra civil/i,
  },
  {
    id: 'anio-luz',
    term: 'Año luz',
    text: 'Es una distancia, no un tiempo: lo que recorre la luz en un año. Un mensaje enviado a 300 años luz tarda 300 años en llegar.',
    match: /años? luz/i,
  },
  {
    id: 'c',
    term: 'c (velocidad de la luz)',
    text: 'La velocidad máxima posible. Una nave que viaja a 0,5 c va a la mitad de la velocidad de la luz.',
    match: /velocidad c\b|\d\s?c\b/,
  },
  {
    id: 'gusano',
    term: 'Agujero de gusano (puente Einstein-Rosen)',
    text: 'Un atajo que une dos lugares muy lejanos. Lo que ocurre a un lado se ve al instante en el otro.',
    match: /einstein-rosen|gusano|puente ER/i,
  },
  {
    id: 'agujero-negro',
    term: 'Agujero negro',
    text: 'Un objeto con tanta gravedad que ni la luz escapa. Puede tragarse las naves que pasan cerca.',
    match: /agujero negro|horizonte de sucesos/i,
  },
  {
    id: 'supernova',
    term: 'Supernova',
    text: 'La explosión de una estrella. Lanza una onda de radiación que daña a quien alcanza.',
    match: /supernova/i,
  },
  {
    id: 'pulsar',
    term: 'Púlsar',
    text: 'El resto de una estrella que explotó. Gira muy deprisa y hace tanto ruido de radio que esconde otras señales.',
    match: /púlsar/i,
  },
  {
    id: 'nebulosa',
    term: 'Nebulosa',
    text: 'Una nube enorme de gas y polvo. Tapa la vista, así que sirve de escondite.',
    match: /nebulosa|nube molecular/i,
  },
  {
    id: 'dyson',
    term: 'Enjambre de Dyson',
    text: 'Miles de paneles alrededor de una estrella para aprovechar casi toda su energía. Se ve desde muy lejos.',
    match: /dyson|megaestructura/i,
  },
  {
    id: 'penrose',
    term: 'Proceso de Penrose',
    text: 'Una forma de sacar energía de un agujero negro que gira.',
    match: /penrose/i,
  },
  {
    id: 'von-neumann',
    term: 'Sonda Von Neumann',
    text: 'Una nave sin tripulación que viaja a otras estrellas y allí fabrica copias de sí misma.',
    match: /von neumann|autorreplicante/i,
  },
  {
    id: 'rkv',
    term: 'RKV (proyectil relativista)',
    text: 'Un arma: un proyectil lanzado a gran parte de la velocidad de la luz. Casi imposible de parar.',
    match: /\bRKV\b|relativista/i,
  },
  {
    id: 'bosque-oscuro',
    term: 'Bosque Oscuro',
    text: 'La idea de que en el espacio conviene callarse: quien te oiga podría ser peligroso.',
    match: /bosque oscuro/i,
  },
  {
    id: 'cfc',
    term: 'Firma CFC y espectroscopia',
    text: 'Al analizar la luz de un planeta se pueden ver los gases de su aire. Los CFC solo salen de fábricas, así que delatan vida inteligente.',
    match: /\bCFC\b|espectr/i,
  },
  {
    id: 'reliquia',
    term: 'Sonda antigua (reliquia)',
    text: 'Un objeto abandonado de origen desconocido. La civilización que lo encuentra aprende de él y avanza más rápido.',
    match: /reliquia|sonda inerte|cápsula antiquísima/i,
  },
];

const SENSOR_ORDER = ['ALFA', 'BETA', 'GAMMA', 'DELTA'];

/**
 * Each civilization only knows the others by a code. The person does know who is who, so the code is
 * replaced by the name, in the same order in which they were found.
 */
export function nameContacts(text: string, civ: Civilization, civilizations: Record<CivId, Civilization>): string {
  if (!/CONTACTO-|ANOMAL[IÍ]A-/i.test(text)) return text;
  const met = Object.values(civ.knownContacts)
    .filter((c) => c !== undefined)
    .sort((a, b) => a.firstDetectedYear - b.firstDetectedYear);
  return text.replace(/(?:CONTACTO|ANOMAL[IÍ]A)-(ALFA|BETA|GAMMA|DELTA)/gi, (code, letter: string) => {
    const contact = met[SENSOR_ORDER.indexOf(letter.toUpperCase())];
    return contact ? civilizations[contact.targetCivId].shortName : code;
  });
}

/** Up to three glossary entries mentioned in a text generated by the simulation. */
export function findTerms(text: string): GlossaryTerm[] {
  return GLOSSARY.filter((g) => g.match.test(text)).slice(0, 3);
}

const PLAIN_TITLES: Array<[RegExp, string]> = [
  [/^Cisma rebelde en (.+)$/, '$1 se independiza'],
  [/^Tormenta estelar golpea (.+)$/, 'Una tormenta estelar golpea $1'],
  [/^Accidente de orgullo en (.+)$/, 'Grave accidente en $1'],
  [/^Anomalía silenciosa en (.+)$/, 'Aparece un objeto extraño en $1'],
  [/^¡PRIMER CONTACTO! Puente \S+ conecta a (.+)$/, '¡Primer contacto! $1 descubre que no está sola'],
  [/^¡PRIMER CONTACTO! (.+) descubre vida artificial$/, '¡Primer contacto! $1 descubre que no está sola'],
  [/^¡PRIMER CONTACTO! (.+) rompe el silencio cósmico$/, '¡Primer contacto! $1 oye a otra civilización'],
  [/^¡PRIMER CONTACTO! /, '¡Primer contacto! '],
  [/ alcanza Fase 2$/, ' empieza a trabajar en el espacio'],
  [/: Unificación y orgullo imperial$/, ' se une bajo un solo gobierno'],
  [/ exhibe Enjambre de Dyson$/, ' rodea su estrella de paneles solares'],
  [/: extracción de Penrose$/, ' saca energía de un agujero negro'],
  [/: exceso infrarrojo detectado$/, ' detecta un calor extraño a lo lejos'],
  [/: firma CFC por espectroscopia$/, ' ve humo de fábricas en otro mundo'],
  [/ lanza RKV relativista$/, ' lanza un proyectil de ataque'],
  [/ cancela lanzamiento RKV$/, ' cancela un ataque'],
  [/^Impacto RKV en /, 'Un proyectil destruye '],
  [/^Puente Einstein-Rosen (\S+) abierto$/, 'Se abre el agujero de gusano $1'],
  [/^Pique dialéctico: (.+) ↔ (.+)$/, '$1 y $2 discuten'],
  [/^Sondeo diplomático: (.+) ↔ (.+)$/, '$1 y $2 se tantean'],
  [/^Ruptura y despliegue: (.+) ↔ (.+)$/, '$1 y $2 rompen relaciones'],
  [/^(Pacto comercial|Intercambio científico|Acuerdo de no agresión): (.+) ↔ (.+)$/, '$1 entre $2 y $3'],
];

/** Rewrites the technical event titles in everyday words. */
export function plainTitle(title: string): string {
  for (const [from, to] of PLAIN_TITLES) {
    if (from.test(title)) return title.replace(from, to);
  }
  return title;
}

export const CIV_CHARACTER: Record<CivId, string> = {
  aethel: 'Científicos curiosos y orgullosos',
  kryll: 'Industriales ambiciosos',
  vesper: 'Observadores desconfiados',
};

const PHASE_TEXT: Record<Civilization['phase'], string> = {
  1: 'Todavía vive en su planeta',
  2: 'Ya trabaja en el espacio cercano',
  3: 'Funda sus primeras colonias en otras estrellas',
  4: 'Gobierna un imperio de muchos mundos',
  5: 'Maneja la energía de las estrellas a su antojo',
  6: 'Domina una parte de la galaxia',
};

const POLITICS_TEXT: Record<PoliticalState, string> = {
  Divididos: 'con países que compiten entre sí',
  'Guerra Fría': 'en plena guerra fría entre países',
  'Crisis Climática': 'con una crisis climática en casa',
  'Crisis Nuclear': 'al borde de una guerra nuclear',
  Unificados: 'unida bajo un solo gobierno',
  'Edad de Oro': 'en plena edad de oro',
  'Guerra Civil': 'rota por una guerra civil',
};

export function describeCiv(civ: Civilization): string {
  if (civ.defeated) return 'Esta civilización se ha derrumbado.';
  return `${PHASE_TEXT[civ.phase]}, ${POLITICS_TEXT[civ.politicalState]}.`;
}

const MOOD_COLOR: Record<Mood, string> = {
  pacífico: '#6EE7B7',
  prudente: '#D5DEE9',
  duro: '#FDE68A',
  belicoso: '#FDA4AF',
};

/** Character of a government or faction, with the colour used to show it. */
export function describeMood(aggression: number): { text: string; color: string } {
  const mood = moodFor(aggression);
  return { text: mood[0].toUpperCase() + mood.slice(1), color: MOOD_COLOR[mood] };
}

const GOAL_TEXT: Record<EmpirePriority, string> = {
  EXPANSION_RAPIDA: 'Expandirse deprisa',
  INVESTIGACION_TECNOLOGICA: 'Investigar',
  MINERIA_RECURSOS: 'Conseguir minerales',
  SIGILO_DEFENSIVO: 'No llamar la atención',
  MILITARIZACION: 'Armarse',
};

export function goalText(priority?: EmpirePriority): string {
  return priority ? GOAL_TEXT[priority] : 'Un poco de todo';
}

export const STAR_TYPE_TEXT: Record<SpectralType, string> = {
  O: 'Estrella azul, enorme y muy caliente',
  B: 'Estrella azulada, muy brillante',
  A: 'Estrella blanca',
  F: 'Estrella blanca amarillenta',
  G: 'Estrella amarilla, como el Sol',
  K: 'Estrella naranja, algo más fría que el Sol',
  M: 'Estrella roja, pequeña y fría',
};

export const PLANET_TEXT: Record<string, string> = {
  rocoso: 'Planeta rocoso',
  'oceánico': 'Planeta con océanos',
  'desértico': 'Planeta desértico',
  gigante_gaseoso: 'Gigante de gas, sin suelo firme',
  helado: 'Planeta helado',
};

export function formatYear(year: number): string {
  return Math.floor(year).toLocaleString('es-ES');
}

/** The simulation stores population in thousands of millions. */
export function formatPopulation(thousandMillions: number): string {
  return `${Math.round(thousandMillions * 1000).toLocaleString('es-ES')} millones`;
}

export function yearsText(n: number): string {
  return `${n.toLocaleString('es-ES')} ${n === 1 ? 'año' : 'años'}`;
}

export function sourceText(source?: 'ollama' | 'matematico', model?: string): string {
  return source === 'ollama' ? `Escrito por la IA ${model ?? 'local'}` : 'Escrito por el cálculo automático';
}
