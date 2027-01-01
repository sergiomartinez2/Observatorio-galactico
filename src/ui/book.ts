import { CIV_IDS } from '../sim/constants';
import { STAGES } from '../sim/history';
import type { CivId, Milestone, SimulationSnapshot, UniverseRecord } from '../types/simulation';
import { formatYear, plainTitle } from './glossary';

/** Turns the turning points of a universe into chapters that can be read as a story. */

export interface Chapter {
  title: string;
  from: number;
  to: number;
  paragraphs: string[];
  /** Where each one stood at the end. */
  closing: string | null;
}

/** What makes a better chapter title, strongest first. */
const WEIGHTS: Array<[RegExp, number, (title: string) => string]> = [
  [/primer contacto/i, 10, () => 'No estamos solos'],
  [/^Guerra nuclear en (.+)$/, 9, (t) => `El día más oscuro de ${t.replace(/^Guerra nuclear en /, '')}`],
  [/^Guerra civil en (.+)$/, 8, (t) => `${shortCiv(t)} contra ${shortCiv(t)}`],
  [/descubre que (.+) mintió/, 7, (t) => `La mentira de ${t.match(/descubre que (.+) mintió/)![1]}`],
  [/^Alianza sellada: (.+)$/, 7, (t) => `El pacto de ${t.replace('Alianza sellada: ', '').split(' + ').sort().join(' y ')}`],
  [/^Tregua entre (.+)$/, 6, (t) => `La paz entre ${t.replace('Tregua entre ', '').split(' y ').sort().join(' y ')}`],
  [/^Impacto RKV en (.+)$/, 6, (t) => `La caída de ${t.replace(/^Impacto RKV en /, '')}`],
  [/^Edad de oro en (.+)$/, 5, (t) => `Los buenos tiempos de ${t.replace(/^Edad de oro en /, '')}`],
  [/entra en una nueva etapa: (.+)$/, 4, (t) => t.match(/nueva etapa: (.+)$/)![1]],
  [/lanza RKV/, 4, () => 'Vientos de guerra'],
  [/Unificación|se une bajo/, 5, (t) => `${shortCiv(t)}, por fin unida`],
  [/empieza a|Fase 2/, 2, () => 'Los primeros pasos'],
  [/Cisma|se independiza/, 3, () => 'Los que quisieron irse'],
  [/Puente Einstein|agujero de gusano/, 3, () => 'Una puerta entre dos cielos'],
];

const SPARE_TITLES = [
  'Tiempos revueltos',
  'Nadie se fía de nadie',
  'El peso de los siglos',
  'Cenizas y semillas',
  'Lo que quedó en pie',
  'Cartas que tardan mil años',
  'Vecinos incómodos',
  'La calma y la sospecha',
];

function shortCiv(title: string): string {
  return ['Aethel', 'Kryll', 'Vesper'].find((n) => title.includes(n)) ?? 'Hermanos';
}

function headline(events: Milestone[], used: Set<string>): string {
  const options = events
    .flatMap((e) =>
      WEIGHTS.filter(([pattern]) => pattern.test(e.title)).map(([, weight, make]) => ({ weight, text: make(e.title) }))
    )
    .sort((a, b) => b.weight - a.weight);
  const best = options[0]?.text;
  const text =
    options.find((o) => !used.has(o.text))?.text ??
    (best && !used.has(`${best}, otra vez`) ? `${best}, otra vez` : undefined) ??
    SPARE_TITLES.find((t) => !used.has(t)) ??
    'Otro siglo más';
  used.add(text);
  return text;
}

const OPENERS = ['En el año {a}, ', 'Corría el año {a} cuando ', 'Año {a}: ', 'Hacia el año {a}, '];
const LATER = ['{n} años después, ', 'Pasaron {n} años y ', 'Tras {n} años, ', 'No habían pasado ni {m} años cuando '];

/** Lower case for the first letter, unless the sentence starts with a name. */
function joined(title: string): string {
  const clean = title.replace(/^¡/, '').replace(/!$/, '');
  if (/^(Aethel|Kryll|Vesper|HD|KR|VP|HIP|GJ|TYC|KIC|TOI|LHS|WD|BD|HR|PSR|Unión|Colectivo|Observadores)/.test(clean)) return clean;
  return clean[0].toLowerCase() + clean.slice(1);
}

/** Event titles are headlines; these make sentences of them. */
function sentence(event: Milestone): string {
  let title = shortNames(plainTitle(event.title));
  for (const [from, to] of PAST) title = title.replace(from, to);
  return joined(title)
    .replace(/^guerra civil en /, 'estalló la guerra civil en ')
    .replace(/^guerra nuclear en /, 'cayeron las bombas sobre ')
    .replace(/^edad de oro en /, 'empezó una edad de oro en ')
    .replace(/^tregua entre /, 'llegó la tregua entre ')
    .replace(/^alianza sellada: (.+) \+ (.+)$/, '$1 y $2 sellaron una alianza')
    .replace(/^termina la guerra civil/, 'terminó la guerra civil')
    .replace(/^golpe de Estado/, 'hubo un golpe de Estado')
    .replace(/ entra en una nueva etapa: (.+)$/, ' entró en una nueva etapa: $1')
    .replace(/^primer contacto! /i, '')
    .replace(/^supernova en (.+)$/, 'la estrella $1 explotó');
}

const PAST: Array<[RegExp, string]> = [
  [/^(.+), al borde de la guerra nuclear$/, '$1 estuvo al borde de la guerra nuclear'],
  [/^(.+): Guerra Fría$/, 'empezó la guerra fría en $1'],
  [/^(.+): Crisis Climática$/, 'el clima se volvió contra $1'],
  [/ empieza a /, ' empezó a '],
  [/ se une /, ' se unió '],
  [/ descubre /, ' descubrió '],
  [/ se independiza$/, ' se independizó'],
  [/ para un ataque /, ' paró un ataque '],
  [/ recibe /, ' recibió '],
  [/ lanza /, ' lanzó '],
  [/^Un proyectil destruye /i, 'un proyectil destruyó '],
  [/ desaparece$/, ' desapareció'],
  [/ rodea /, ' rodeó '],
  [/ saca /, ' sacó '],
  [/ estudia /, ' estudió '],
  [/ encuentra /, ' encontró '],
  [/ aprende /, ' aprendió '],
  [/ conoce /, ' conoció '],
  [/ da un salto /, ' dio un salto '],
  [/ cumple /, ' cumplió '],
  [/ no hace caso$/, ' no hizo caso'],
  [/ se sientan /, ' se sentaron '],
  [/ se aferra /, ' se aferró '],
  [/^fracasa /i, 'fracasó '],
  [/^se abre /i, 'se abrió '],
  [/^la balanza se inclina /i, 'la balanza se inclinó '],
  [/ oye /, ' oyó '],
  [/ alcanza /, ' alcanzó '],
  [/ golpea /, ' golpeó '],
];

/** Inside a story the formal names get in the way. */
function shortNames(text: string): string {
  return text
    .replace(/(la )?Unión de Aethel/g, 'Aethel')
    .replace(/(el )?Colectivo Kryll/g, 'Kryll')
    .replace(/(los )?Observadores de Vesper/g, 'Vesper');
}

const pickBy = <T,>(list: T[], seed: number): T => list[Math.abs(Math.floor(seed)) % list.length];

function closingLine(record: UniverseRecord | undefined, state: SimulationSnapshot): string | null {
  if (!record) return null;
  const parts = CIV_IDS.map((id, i) => ({ name: state.civilizations[id].shortName, worlds: record.worlds[i] })).sort((a, b) => b.worlds - a.worlds);
  const worlds = (n: number) => (n === 0 ? 'ninguno' : n === 1 ? 'uno solo' : String(n));
  return `Al cerrar este capítulo, ${parts[0].name} tenía ${parts[0].worlds === 1 ? 'un mundo' : `${worlds(parts[0].worlds)} mundos`}, ${parts[1].name} ${worlds(parts[1].worlds)} y ${parts[2].name} ${worlds(parts[2].worlds)}.`;
}

export function writeBook(state: SimulationSnapshot): Chapter[] {
  const lastSeen = new Map<string, number>();
  // The same thing twice in a lifetime is told once
  const events = [...(state.milestones ?? [])]
    .sort((a, b) => a.year - b.year)
    .filter((e) => {
      const key = plainTitle(e.title).split(' ').sort().join(' ');
      const before = lastSeen.get(key);
      lastSeen.set(key, e.year);
      return before === undefined || e.year - before > 250;
    });
  if (events.length === 0) return [];
  const chapters: Chapter[] = [];
  const used = new Set<string>();
  const explained = new Set<string>();
  const perChapter = Math.max(5, Math.min(12, Math.ceil(events.length / 24)));

  for (let i = 0; i < events.length; i += perChapter) {
    const part = events.slice(i, i + perChapter);
    const to = part[part.length - 1].year;
    let before: number | null = null;
    const paragraphs: string[] = [];
    let text = '';
    part.forEach((e, k) => {
      const gap: number = before === null ? 0 : Math.round(e.year - before);
      const opener: string =
        before !== null && gap < 2
          ? 'Ese mismo año, '
          : before === null || k % 3 === 0
          ? pickBy(OPENERS, e.year).replace('{a}', formatYear(e.year))
          : pickBy(LATER, e.year).replace('{n}', formatYear(gap)).replace('{m}', formatYear(gap + 1));
      // What an event means is explained the first time only
      const line = `${opener}${sentence(e)}.${explained.has(e.detail) ? '' : ` ${shortNames(e.detail)}`}`;
      explained.add(e.detail);
      text = text ? `${text} ${line}` : line;
      if (k % 3 === 2 || k === part.length - 1) {
        paragraphs.push(text);
        text = '';
      }
      before = e.year;
    });
    const records = state.records ?? [];
    const record = [...records].reverse().find((r) => r.year <= to + 1 && r.year >= part[0].year - 400);
    chapters.push({ title: headline(part, used), from: part[0].year, to, paragraphs, closing: closingLine(record, state) });
  }
  return chapters;
}

export function prologue(state: SimulationSnapshot): string {
  const places: Record<CivId, string> = {
    aethel: 'En una, Aethel miraba al cielo con curiosidad',
    kryll: 'en otra, Kryll abría la tierra para sacar metal',
    vesper: 'y en la tercera, Vesper escuchaba sin hacer ruido',
  };
  return `Al principio había tres mundos, cada uno en su galaxia, y ninguno sabía de los demás. ${CIV_IDS.map((id) => places[id]).join('; ')}. Esta es la historia de lo que hicieron con ${formatYear(state.year)} años.`;
}

export function epilogue(state: SimulationSnapshot): string[] {
  const lines = CIV_IDS.map((id) => {
    const c = state.civilizations[id];
    if (c.defeated) return `De ${c.shortName} solo quedan ruinas y algunas señales de radio que siguen viajando.`;
    const n = c.inhabitedSystemIds.length;
    const chief = c.leader ? `, con ${c.leader.name} al frente` : '';
    return `${c.shortName} está en la etapa «${STAGES[c.phase].name}», con ${n} ${n === 1 ? 'mundo' : 'mundos'}${chief}.`;
  });
  const decisions = state.observer?.decisions ?? 0;
  if (decisions > 0) {
    lines.push(
      `Alguien los ha estado mirando todo este tiempo, y ${decisions === 1 ? 'una vez tuvo que decidir' : `${decisions} veces tuvo que decidir`}. Algunos lo llaman suerte. Otros, de otra manera.`
    );
  }
  return lines;
}

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The whole book as a page that can be opened, printed or shared. */
export function bookAsPage(state: SimulationSnapshot): string {
  const chapters = writeBook(state);
  const body = chapters
    .map(
      (c, i) =>
        `<section><h2><small>${i + 1}</small> ${escape(c.title)}</h2><p class="years">Años ${formatYear(c.from)} a ${formatYear(c.to)}</p>${c.paragraphs.map((p) => `<p>${escape(p)}</p>`).join('')}${c.closing ? `<p class="closing">${escape(c.closing)}</p>` : ''}</section>`
    )
    .join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Historia de un universo</title><style>
body{font:1.125rem/1.7 Georgia,'Times New Roman',serif;max-width:38rem;margin:4rem auto;padding:0 1.25rem;color:#1b1f27;background:#fbfaf7}
h1{font-size:2.6rem;line-height:1.1;margin:0 0 1.5rem}h2{font-size:1.6rem;line-height:1.25;margin:3.5rem 0 0}h2 small{color:#8a8f9a;font-weight:400;margin-right:.35rem}
.years{color:#5d6470;margin:.25rem 0 1rem;font-size:1rem}.closing{color:#5d6470;font-style:italic}section{break-inside:avoid-page}
@media(prefers-color-scheme:dark){body{background:#0a0f19;color:#e3e8ef}.years,.closing,h2 small{color:#a3b0c2}}
</style></head><body><h1>Historia de un universo</h1><p>${escape(prologue(state))}</p>${body}<section><h2>Y hoy</h2>${epilogue(state).map((p) => `<p>${escape(p)}</p>`).join('')}</section></body></html>`;
}
