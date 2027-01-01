import { CIV_IDS } from './constants';
import { LAST_STAGE } from './history';
import type { CivId, Civilization, Feats, SimulationSnapshot } from '../types/simulation';

/*
 * Achievements. They are looked at from outside, in the state of the universe, so the simulation
 * does not know about them and older games get the ones they already deserve.
 */

export interface FeatDef {
  id: string;
  name: string;
  how: string;
  /** Who did it, or true when it is not the merit of a single one. Absent when the app grants it. */
  check?: (s: SimulationSnapshot, f: Feats, peace: number) => CivId | boolean;
}

const civs = (s: SimulationSnapshot) => CIV_IDS.map((id) => s.civilizations[id]);
const first = (s: SimulationSnapshot, test: (c: Civilization) => boolean): CivId | false => civs(s).find(test)?.id ?? false;
const contactsOf = (c: Civilization) => Object.values(c.knownContacts).filter((k) => k !== undefined);

export const FEATS: FeatDef[] = [
  { id: 'contacto', name: 'Hay alguien ahí', how: 'Que una civilización descubra que no está sola.', check: (s) => first(s, (c) => contactsOf(c).length > 0) },
  { id: 'todas', name: 'Ya se conocen todas', how: 'Que las tres sepan de las otras dos.', check: (s) => civs(s).every((c) => contactsOf(c).length === 2) },
  { id: 'alianza', name: 'Una para todas', how: 'Que las tres sean aliadas a la vez.', check: (s) => civs(s).every((c) => contactsOf(c).filter((k) => k.activePact === 'alianza').length === 2) },
  { id: 'paz500', name: 'Medio milenio tranquilo', how: 'Quinientos años sin ataques entre civilizaciones que ya se conocen.', check: (_s, _f, peace) => peace >= 500 },
  { id: 'paz1000', name: 'Mil años sin guerras', how: 'Mil años sin ataques entre civilizaciones que ya se conocen.', check: (_s, _f, peace) => peace >= 1000 },
  { id: 'lobas', name: 'Lobas con piel de cordero', how: 'Crea un universo con las tres guerreras y que pasen 500 años sin ataques.', check: (s, _f, peace) => peace >= 500 && civs(s).every((c) => c.temper === 'guerrera') },
  { id: 'escudo', name: 'Esta vez no', how: 'Que una civilización pare un ataque.', check: (s) => s.strikes?.find((k) => k.kind === 'defensa')?.defenderId ?? false },
  { id: 'mundos10', name: 'Diez banderas', how: 'Que una civilización llegue a 10 mundos.', check: (s) => first(s, (c) => c.inhabitedSystemIds.length >= 10) },
  { id: 'mundos50', name: 'Cincuenta cielos', how: 'Que una civilización llegue a 50 mundos.', check: (s) => first(s, (c) => c.inhabitedSystemIds.length >= 50) },
  { id: 'mundos80', name: 'Un imperio enorme', how: 'Que una civilización llegue a 80 mundos.', check: (s) => first(s, (c) => c.inhabitedSystemIds.length >= 80) },
  { id: 'remontada', name: 'De última a primera', how: 'Que la que tenía menos mundos acabe siendo la que más tiene.', check: (s, f) => first(s, (c) => Boolean(f.wasLast?.[c.id]) && leads(s, c)) },
  { id: 'imperio', name: 'Naves por todas partes', how: 'Que una civilización se convierta en imperio estelar.', check: (s) => first(s, (c) => c.phase >= 4) },
  { id: 'galactica', name: 'Lo más alto', how: 'Que una civilización llegue a la última etapa.', check: (s) => first(s, (c) => c.phase === LAST_STAGE) },
  { id: 'trio', name: 'Las tres en la cima', how: 'Que las tres estén en la última etapa.', check: (s) => civs(s).every((c) => c.phase === LAST_STAGE && !c.defeated) },
  { id: 'dyson', name: 'Una estrella enjaulada', how: 'Que una civilización rodee del todo una estrella para usar su energía.', check: (s) => s.stars.find((st) => st.ownerId && st.dysonProgress >= 0.999)?.ownerId ?? false },
  { id: 'gusano', name: 'Atajo', how: 'Que se abra un agujero de gusano, tuyo o de ellas.', check: (s) => s.wormholes.length > 0 },
  { id: 'lider', name: 'Siglo y medio al mando', how: 'Que alguien gobierne 150 años seguidos.', check: (s, f) => (f.best.leader && f.best.leader.n >= 150 ? f.best.leader.civId : false) },
  { id: 'civil', name: 'Hacer las paces en casa', how: 'Que una civilización salga de una guerra civil.', check: (s) => s.milestones?.find((m) => m.title.startsWith('Termina la guerra civil'))?.civId ?? false },
  { id: 'ruinas', name: 'Solo queda el eco', how: 'Que una civilización se quede sin ningún mundo.', check: (s) => first(s, (c) => c.defeated) },
  { id: 'decide1', name: 'Tu primera decisión', how: 'Decide en una de las preguntas que te hace la historia.', check: (s) => (s.observer?.decisions ?? 0) >= 1 },
  { id: 'decide25', name: 'Mano en el timón', how: 'Toma 25 decisiones en un mismo universo.', check: (s) => (s.observer?.decisions ?? 0) >= 25 },
  { id: 'amiga', name: 'Te adoran', how: 'Gánate del todo la confianza de una civilización.', check: (s) => CIV_IDS.find((id) => (s.observer?.trust[id] ?? 0) > 0.6) ?? false },
  { id: 'temida', name: 'Te temen', how: 'Pierde del todo la confianza de una civilización.', check: (s) => CIV_IDS.find((id) => (s.observer?.trust[id] ?? 0) < -0.6) ?? false },
  { id: 'atras', name: 'Segunda oportunidad', how: 'Vuelve atrás en el tiempo.', check: (s) => (s.lineage?.length ?? 0) > 0 },
  { id: 'medida', name: 'A tu manera', how: 'Cambia el nombre, el color o el carácter de una civilización.', check: (s) => Boolean(s.identities) || civs(s).some((c) => c.temper) },
  { id: 'guardian', name: 'Las has salvado', how: 'Gana una partida del modo guardián.', check: (s) => Boolean(s.guardian?.result?.won) },
  { id: 'limpio', name: 'Ellas solas', how: 'Gana en normal o en difícil sin gastar tu energía en la batalla final.', check: (s) => Boolean(s.guardian?.result?.won && s.guardian.result.how === 'resistir' && s.guardian.difficulty !== 'tranquila') },
  { id: 'heroe', name: 'Una estrella con tu nombre', how: 'Gana poniéndote delante de la amenaza.', check: (s) => Boolean(s.guardian?.result?.won && s.guardian.result.how === 'sacrificio') },
  { id: 'manos', name: 'Manos de cirujano', how: 'Haz cinco jugadas perfectas en una partida.', check: (s) => (s.guardian?.perfect ?? 0) >= 5 },
  { id: 'milagro', name: 'Contra todo pronóstico', how: 'Gana la batalla final con menos de tres cuartos de la defensa que hacía falta.', check: (s) => Boolean(s.guardian?.result?.won && s.guardian.result.defence < s.guardian.result.need * 0.75) },
  { id: 'amenazas', name: 'Que venga lo que sea', how: 'Vence a la Marea, al Devorador y al Silencio.' },
  { id: 'reto1', name: 'Dicho y hecho', how: 'Consigue un reto del modo libre.', check: (s) => (s.challenges?.won ?? 0) >= 1 },
  { id: 'racha3', name: 'En racha', how: 'Consigue tres retos seguidos.', check: (s) => (s.challenges?.streak ?? 0) >= 3 },
  { id: 'estrellas16', name: 'Mano invisible', how: 'Reúne 16 estrellas en los retos de un mismo universo.', check: (s) => (s.challenges?.stars ?? 0) >= 16 },
  { id: 'susurro', name: 'La voz de la conciencia', how: 'Susurra en cinco llamadas sin que se den cuenta.', check: (s) => (s.whispersHeard ?? 0) >= 5 },
  { id: 'foto', name: 'Retrato de familia', how: 'Haz una foto del mapa.' },
  { id: 'edad10', name: 'Diez mil años', how: 'Llega al año 10.000.', check: (s) => s.year >= 10_000 },
  { id: 'edad100', name: 'Cien mil años', how: 'Llega al año 100.000.', check: (s) => s.year >= 100_000 },
];

function leads(s: SimulationSnapshot, c: Civilization): boolean {
  return civs(s).every((o) => o === c || o.inhabitedSystemIds.length < c.inhabitedSystemIds.length);
}

const ATTACK = /^Impacto RKV| para un ataque de /;

/** Years since the last attack, counting from when they first knew of each other. */
function peaceIn(s: SimulationSnapshot, f: Feats): number {
  const met = Math.min(...civs(s).flatMap((c) => contactsOf(c).map((k) => k.firstDetectedYear)));
  if (!Number.isFinite(met)) return 0;
  f.lastAttack ??= Math.max(0, ...(s.milestones ?? []).filter((m) => ATTACK.test(m.title)).map((m) => m.year));
  const latest = s.strikes?.find((k) => k.kind === 'impacto' || k.kind === 'defensa');
  if (latest) f.lastAttack = Math.max(f.lastAttack, latest.year);
  return Math.max(0, s.year - Math.max(met, f.lastAttack));
}

/** Looks at the universe and writes down what has been achieved, and the best marks. */
export function stepFeats(s: SimulationSnapshot): void {
  const f = (s.feats ??= { got: {}, best: {} });
  const peace = peaceIn(s, f);
  if (peace > (f.best.peace?.n ?? 0)) f.best.peace = { n: Math.floor(peace) };

  const worlds = civs(s).map((c) => c.inhabitedSystemIds.length);
  for (const c of civs(s)) {
    const n = c.inhabitedSystemIds.length;
    if (n > (f.best.worlds?.n ?? 0)) f.best.worlds = { n, civId: c.id };
    if (Math.max(...worlds) >= 8 && worlds.filter((w) => w > n).length === 2) (f.wasLast ??= {})[c.id] = true;
    const terms = (c.pastLeaders ?? []).map((l) => ({ name: l.name, n: l.to - l.from }));
    if (c.leader) terms.push({ name: c.leader.name, n: s.year - c.leader.since });
    for (const t of terms) {
      if (t.n > (f.best.leader?.n ?? 0)) f.best.leader = { n: Math.floor(t.n), name: t.name, civId: c.id };
    }
  }

  for (const feat of FEATS) {
    if (f.got[feat.id] || !feat.check) continue;
    const who = feat.check(s, f, peace);
    if (who) f.got[feat.id] = { year: Math.floor(s.year), civId: typeof who === 'string' ? who : undefined };
  }
}
