import { useState } from 'react';
import { ChevronDown, Film, MapPin, MessageCircleQuestion, Palette, Rocket } from 'lucide-react';
import { Evolution } from './Evolution';
import { CIV_IDS } from '../sim/constants';
import { governmentAggression, LAST_STAGE, missingForNextStage, stageProgress, STAGES } from '../sim/history';
import { LEADER_TITLE, livingMemories, TRAITS } from '../sim/leaders';
import { btnIcon, btnSecondary, Fact } from '../ui/controls';
import { CIV_CHARACTER, describeCiv, describeMood, formatYear, goalText, nameContacts, yearsText } from '../ui/glossary';
import type { CivId, Civilization, CivPhase, UniverseRecord } from '../types/simulation';

interface CivOverviewProps {
  year: number;
  /** How much each one trusts the observer, from -1 to 1. */
  trust: Partial<Record<CivId, number>>;
  records: UniverseRecord[];
  otherFuture?: UniverseRecord[];
  civilizations: Record<CivId, Civilization>;
  onOpenIdentity: () => void;
  onVisit: (systemId: string) => void;
  onAsk: (civId: CivId) => void;
  onPlay: (civ: Civilization, kind: 'speech' | 'rockets') => void;
}

const lowerFirst = (s: string) => s[0].toLowerCase() + s.slice(1);

const PHASES = [1, 2, 3, 4, 5, 6] as CivPhase[];

/** The most pressing thing happening to a civilization, if any. */
function headline(civ: Civilization): { text: string; color: string } | null {
  if (civ.defeated) return { text: 'Se ha derrumbado', color: '#FDA4AF' };
  if (civ.politicalState === 'Guerra Civil') return { text: 'En guerra civil', color: '#FDA4AF' };
  if (civ.politicalState === 'Crisis Nuclear') return { text: 'Al borde de la guerra nuclear', color: '#FDA4AF' };
  if (civ.politicalState === 'Edad de Oro') return { text: 'Vive una edad de oro', color: '#FDE68A' };
  if (civ.politicalState === 'Guerra Fría') return { text: 'En guerra fría', color: '#FDE68A' };
  if (civ.politicalState === 'Crisis Climática') return { text: 'Con crisis climática', color: '#FDE68A' };
  if ((civ.minerals ?? 140) < 42) return { text: 'Se queda sin minerales', color: '#FDA4AF' };
  if ((civ.radioSilenceYears ?? 0) > 0) return { text: 'Guarda silencio de radio', color: '#C3CFDD' };
  return null;
}

function StageBar({ civ }: { civ: Civilization }) {
  return (
    <span className="flex gap-1" aria-hidden="true">
      {PHASES.map((p) => {
        const filled = p < civ.phase ? 1 : p === civ.phase ? Math.max(0.06, stageProgress(civ)) : 0;
        return (
          <span key={p} className="h-1.5 flex-1 rounded-full bg-white/15 overflow-hidden">
            <span
              className="block h-full rounded-full transition-[width] duration-700"
              style={{ width: `${filled * 100}%`, backgroundColor: civ.color }}
            />
          </span>
        );
      })}
    </span>
  );
}

const METRICS: Array<{ label: string; value: (c: Civilization) => number; show: (n: number) => string }> = [
  { label: 'Mundos', value: (c) => c.inhabitedSystemIds.length, show: (n) => String(n) },
  { label: 'Tecnología', value: (c) => c.kardashev, show: (n) => n.toFixed(2).replace('.', ',') },
  { label: 'Ejército', value: (c) => c.military, show: (n) => Math.round(n).toLocaleString('es-ES') },
  { label: 'Minerales', value: (c) => c.minerals ?? 0, show: (n) => Math.round(n).toLocaleString('es-ES') },
];

/** A real table, so the figures can be read without the bars; each row has its own scale. */
function Comparison({ civilizations }: { civilizations: Record<CivId, Civilization> }) {
  return (
    <section aria-labelledby="cara-a-cara">
      <h3 id="cara-a-cara" className="text-base font-semibold">
        Cara a cara
      </h3>
      <table className="mt-2 w-full table-fixed text-sm">
        <thead>
          <tr className="text-left text-[#C3CFDD]">
            <th scope="col" className="w-[28%]">
              <span className="sr-only">Medida</span>
            </th>
            {CIV_IDS.map((id) => (
              <th key={id} scope="col" className="pb-1 pl-2 font-medium [overflow-wrap:anywhere]">
                <span
                  className="inline-block w-2 h-2 mr-1.5 rounded-full"
                  style={{ backgroundColor: civilizations[id].color }}
                  aria-hidden="true"
                />
                {civilizations[id].shortName}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {METRICS.map((m) => {
            const values = CIV_IDS.map((id) => m.value(civilizations[id]));
            const max = Math.max(...values, 0.0001);
            return (
              <tr key={m.label}>
                <th scope="row" className="py-1.5 text-left font-normal text-[#A9B8CB]">
                  {m.label}
                </th>
                {CIV_IDS.map((id, i) => (
                  <td key={id} className={`py-1.5 pl-2 tabular-nums ${values[i] === max ? 'font-semibold' : ''}`}>
                    {m.show(values[i])}
                    <span className="mt-1 block h-1 rounded-r bg-white/10" aria-hidden="true">
                      <span
                        className="block h-full rounded-r transition-[width] duration-700"
                        style={{ width: `${Math.max(2, (values[i] / max) * 100)}%`, backgroundColor: civilizations[id].color }}
                      />
                    </span>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** What they say about the voice that sometimes helps them. */
function faith(trust: number): string {
  if (trust > 0.6) return 'Te adoran';
  if (trust > 0.2) return 'Confían en ti';
  if (trust < -0.6) return 'Te temen';
  if (trust < -0.2) return 'Desconfían de ti';
  return 'No saben que existes';
}

export function CivOverview({ year, trust, records, otherFuture, civilizations, onOpenIdentity, onVisit, onAsk, onPlay }: CivOverviewProps) {
  const [openCiv, setOpenCiv] = useState<CivId | null>(null);

  return (
    <div className="space-y-3 select-none">
      {CIV_IDS.map((civId) => {
        const civ = civilizations[civId];
        const open = openCiv === civId;
        const mood = describeMood(governmentAggression(civ));
        const news = headline(civ);
        const worlds = civ.inhabitedSystemIds.length;

        return (
          <section
            key={civId}
            aria-label={civ.name}
            className={`rounded-xl transition-colors ${open ? 'bg-white/[0.07]' : 'bg-white/[0.035] hover:bg-white/[0.06]'}`}
          >
            <div className="flex items-start gap-2 p-3">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`ficha-${civId}`}
                onClick={() => setOpenCiv(open ? null : civId)}
                className="flex-1 min-w-0 text-left cursor-pointer rounded-lg"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-2xl font-semibold tracking-tight leading-none [overflow-wrap:anywhere]" style={{ color: civ.color }}>
                    {civ.shortName}
                  </span>
                  <span className="shrink-0 text-sm" style={{ color: mood.color }}>
                    <span className="sr-only">Gobierno </span>
                    {mood.text}
                  </span>
                </span>
                <span className="mt-1.5 block text-sm">
                  {STAGES[civ.phase].name}
                  <span className="text-[#A9B8CB]">
                    {' '}
                    · {worlds} {worlds === 1 ? 'mundo' : 'mundos'}
                  </span>
                </span>
                <span className="my-2 block">
                  <span className="sr-only">
                    Etapa {civ.phase} de {LAST_STAGE}.
                  </span>
                  <StageBar civ={civ} />
                </span>
                <span className="flex items-center justify-between gap-2 text-sm">
                  <span style={{ color: news?.color ?? '#C3CFDD' }}>{news?.text ?? `Quiere ${lowerFirst(goalText(civ.currentPriority))}`}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 text-[#A9B8CB] transition-transform ${open ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </span>
              </button>
              <button
                type="button"
                onClick={() => onVisit(civ.homeSystemId)}
                aria-label={`Visitar ${civ.shortName}`}
                title={`Visitar ${civ.shortName}`}
                className={btnIcon}
              >
                <MapPin className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            {open && (
              <div id={`ficha-${civId}`} className="aparece px-3 pb-4">
                <CivDetails year={year} trust={trust} civ={civ} civilizations={civilizations} onVisit={onVisit} onAsk={onAsk} onPlay={onPlay} />
              </div>
            )}
          </section>
        );
      })}

      <button type="button" onClick={onOpenIdentity} className={`${btnSecondary} w-full`}>
        <Palette className="w-4 h-4" aria-hidden="true" />
        Cambiar nombres y colores
      </button>

      <div className="pt-3">
        <Comparison civilizations={civilizations} />
      </div>
      <div className="pt-3">
        <Evolution records={records} otherFuture={otherFuture} civilizations={civilizations} />
      </div>
    </div>
  );
}

function CivDetails({
  year,
  trust,
  civ,
  civilizations,
  onVisit,
  onAsk,
  onPlay,
}: Omit<CivOverviewProps, 'civilizations' | 'records' | 'otherFuture' | 'onOpenIdentity'> & { civ: Civilization; civilizations: Record<CivId, Civilization> }) {
  const missing = missingForNextStage(civ);
  const contacts = (Object.keys(civ.knownContacts) as CivId[]).map((id) => civilizations[id].shortName);
  const factions = [...civ.nations].sort((a, b) => b.share - a.share);
  const memories = livingMemories(civ, year).slice(0, 4);
  const totalShare = factions.reduce((sum, n) => sum + n.share, 0) || 1;

  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-1">
        <p className="text-[#A9B8CB]">
          {civ.name}. {CIV_CHARACTER[civ.id]}.
        </p>
        <p className="leading-relaxed">{describeCiv(civ)}</p>
        {missing.length > 0 && (
          <p className="text-[#C3CFDD]">Para la siguiente etapa le falta {missing.join(' y ')}.</p>
        )}
      </div>

      <figure className="border-l-2 pl-3" style={{ borderColor: civ.color }}>
        <blockquote className="text-base leading-relaxed">«{nameContacts(civ.lastThought, civ, civilizations)}»</blockquote>
        {civ.leader && !civ.defeated && (
          <figcaption className="mt-1">
            <span className="font-medium">{civ.leader.name}</span>, {LEADER_TITLE[civ.id]}
            <span className="block text-[#A9B8CB]">
              {TRAITS[civ.leader.trait].about} Gobierna desde el año {formatYear(civ.leader.since)}.
            </span>
          </figcaption>
        )}
      </figure>

      <div className="flex gap-2">
        <button type="button" onClick={() => onVisit(civ.homeSystemId)} className={`${btnSecondary} flex-1`}>
          <MapPin className="w-4 h-4" aria-hidden="true" />
          Visitar
        </button>
        <button type="button" onClick={() => onAsk(civ.id)} className={`${btnSecondary} flex-1`}>
          <MessageCircleQuestion className="w-4 h-4" aria-hidden="true" />
          Preguntar
        </button>
      </div>

      <dl>
        <Fact label="Ahora quiere">{goalText(civ.currentPriority)}</Fact>
        <Fact label="Conoce a">{contacts.length ? contacts.join(' y ') : 'Nadie todavía'}</Fact>
        <Fact label="Qué piensan de ti">{faith(trust[civ.id] ?? 0)}</Fact>
        <Fact label="Unidad" hint="Cuánto se llevan bien entre ellos.">
          {Math.round(civ.unity * 100)} %
        </Fact>
        <Fact label="Energía">{Math.round(civ.energy ?? 120).toLocaleString('es-ES')} TWa</Fact>
        <Fact label="Estaciones espaciales">{civ.stationsTotal}</Fact>
        <Fact label="Lo que se la oye" hint="Cuanto más alto, más fácil es que otros la descubran.">
          {civ.signaturePower.toFixed(2).replace('.', ',')}
        </Fact>
      </dl>

      {memories.length > 0 && (
        <div>
          <p className="text-[#A9B8CB]">Lo que no olvida</p>
          <ul className="mt-1 space-y-1">
            {memories.map((m) => (
              <li key={`${m.year}-${m.text}`} className="flex items-baseline gap-2">
                <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-full" style={{ background: m.weight > 0 ? '#6EE7B7' : '#FDA4AF' }} />
                <span>
                  <span className="sr-only">{m.weight > 0 ? 'Con gratitud: ' : 'Con rencor: '}</span>
                  {m.text}
                  <span className="text-[#A9B8CB]">, año {formatYear(m.year)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {civ.pastLeaders && civ.pastLeaders.length > 0 && (
        <details>
          <summary className="cursor-pointer text-[#A9B8CB]">Quién gobernó antes</summary>
          <ul className="mt-1 space-y-1.5">
            {civ.pastLeaders.map((p) => (
              <li key={`${p.name}-${p.from}`}>
                {p.name}
                <span className="block text-[#A9B8CB]">
                  {TRAITS[p.trait].label}. {yearsText(Math.max(1, Math.round(p.to - p.from)))} en el poder; {p.ending}.
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {factions.length > 0 && (
        <div>
          <p className="text-[#A9B8CB]">{civ.phase < 3 ? 'Sus países y el poder de cada uno' : 'Quién reparte el poder'}</p>
          <ul className="mt-1 space-y-1">
            {factions.map((n) => {
              const own = describeMood(n.aggression);
              return (
                <li key={n.id} className="flex flex-wrap justify-between gap-x-3">
                  <span>{n.name}</span>
                  <span className="tabular-nums">
                    <span style={{ color: own.color }}>{own.text}</span>
                    <span className="text-[#A9B8CB]"> · {Math.round((n.share / totalShare) * 100)} %</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onPlay(civ, 'speech')} className={btnSecondary}>
          <Film className="w-4 h-4" aria-hidden="true" />
          Ver un discurso
        </button>
        <button type="button" onClick={() => onPlay(civ, 'rockets')} className={btnSecondary}>
          <Rocket className="w-4 h-4" aria-hidden="true" />
          Ver un despegue
        </button>
      </div>
    </div>
  );
}
