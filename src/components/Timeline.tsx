import { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, Film, History, MapPin, Trophy } from 'lucide-react';
import { isMinorEvent } from '../sim/history';
import { btnSecondary } from '../ui/controls';
import { Explained } from '../ui/Explained';
import { formatYear, plainTitle } from '../ui/glossary';
import type { ChronicleCategory, ChronicleEntry, CivId, Civilization } from '../types/simulation';

interface TimelineProps {
  chronicle: ChronicleEntry[];
  civilizations: Record<CivId, Civilization>;
  onShowOnMap: (x: number, y: number) => void;
  onPlayScene: (event: ChronicleEntry) => void;
  onOpenBook: () => void;
  /** Absent in a guardian game, where there is no way back. */
  onOpenRewind?: () => void;
  onOpenFeats: () => void;
}

const FILTERS: Array<{ id: ChronicleCategory; label: string }> = [
  { id: 'contacto', label: 'Encuentros' },
  { id: 'deteccion', label: 'Descubrimientos' },
  { id: 'expansion', label: 'Viajes' },
  { id: 'interno', label: 'Política' },
  { id: 'crisis', label: 'Crisis' },
  { id: 'exotico', label: 'Espacio' },
  { id: 'intervencion', label: 'Tus cambios' },
];

const ERA_LENGTHS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
const MAX_ERAS = 7;

interface Era {
  from: number;
  to: number;
  major: ChronicleEntry[];
  minor: ChronicleEntry[];
}

function groupByEra(events: ChronicleEntry[], foldMinor: boolean): Era[] {
  if (events.length === 0) return [];
  const newest = events[0].year;
  const oldest = events[events.length - 1].year;
  const length = ERA_LENGTHS.find((n) => (newest - oldest) / n <= MAX_ERAS) ?? ERA_LENGTHS[ERA_LENGTHS.length - 1];
  const eras: Era[] = [];
  for (const ev of events) {
    const from = Math.floor(ev.year / length) * length;
    let era = eras[eras.length - 1];
    if (!era || era.from !== from) {
      era = { from, to: from + length, major: [], minor: [] };
      eras.push(era);
    }
    (foldMinor && isMinorEvent(ev) ? era.minor : era.major).push(ev);
  }
  return eras;
}

const MINOR_KINDS: Array<[RegExp, string, string]> = [
  [/^Nacimiento estelar/, 'estrella nueva', 'estrellas nuevas'],
  [/ coloniza /, 'colonia nueva', 'colonias nuevas'],
  [/^Supernova/, 'estrella que explota', 'estrellas que explotan'],
  [/reservas agotadas/, 'mina agotada', 'minas agotadas'],
];

function summarizeMinor(events: ChronicleEntry[]): string {
  const counts = MINOR_KINDS.map(() => 0);
  let others = 0;
  for (const ev of events) {
    const kind = MINOR_KINDS.findIndex(([match]) => match.test(ev.title));
    if (kind >= 0) counts[kind]++;
    else others++;
  }
  const parts = MINOR_KINDS.flatMap(([, one, many], i) =>
    counts[i] ? [`${counts[i]} ${counts[i] === 1 ? one : many}`] : []
  );
  if (others) parts.push(`${others} ${others === 1 ? 'suceso menor' : 'sucesos menores'}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0];
}

export function Timeline({ chronicle, civilizations, onShowOnMap, onPlayScene, onOpenBook, onOpenRewind, onOpenFeats }: TimelineProps) {
  const [filter, setFilter] = useState<ChronicleCategory | 'all'>('all');
  const eras = useMemo(
    () =>
      groupByEra(filter === 'all' ? chronicle : chronicle.filter((e) => e.category === filter), filter === 'all'),
    [chronicle, filter]
  );

  const renderEvent = (ev: ChronicleEntry) => {
    const located = ev.focusX !== undefined && ev.focusY !== undefined;
    const color = ev.civId ? civilizations[ev.civId].color : '#93A3B8';
    return (
      <li key={ev.id} className="relative pl-6">
        <span
          aria-hidden="true"
          className="absolute left-0 top-3.5 w-2.5 h-2.5 rounded-full ring-4 ring-[#0B101A]"
          style={{ backgroundColor: color }}
        />
        <details className="group">
          <summary className="min-h-10 py-1.5 flex items-start gap-2 cursor-pointer list-none [&::-webkit-details-marker]:hidden rounded-lg hover:bg-white/5">
            <span className="flex-1 min-w-0">
              <span className="block text-xs text-[#A9B8CB] tabular-nums">
                {formatYear(ev.year)}
                {ev.civId && ` · ${civilizations[ev.civId].shortName}`}
              </span>
              <span className={`block leading-snug ${ev.critical ? 'text-base font-semibold' : 'text-sm'}`}>
                {plainTitle(ev.title)}
              </span>
            </span>
            <ChevronDown
              className="w-4 h-4 mt-1.5 shrink-0 text-[#A9B8CB] transition-transform group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="pb-3 space-y-2">
            <p className="text-sm leading-relaxed text-[#C3CFDD]">{ev.detail}</p>
            <Explained text={`${ev.title} ${ev.detail}`} />
            {(ev.civId || located) && (
              <div className="flex flex-wrap gap-2">
                {located && (
                  <button type="button" onClick={() => onShowOnMap(ev.focusX!, ev.focusY!)} className={btnSecondary}>
                    <MapPin className="w-4 h-4" aria-hidden="true" />
                    Ver en el mapa
                  </button>
                )}
                <button type="button" onClick={() => onPlayScene(ev)} className={btnSecondary}>
                  <Film className="w-4 h-4" aria-hidden="true" />
                  Ver escena
                </button>
              </div>
            )}
          </div>
        </details>
      </li>
    );
  };

  const line = 'relative space-y-1 before:absolute before:left-[0.28rem] before:top-4 before:bottom-4 before:w-px before:bg-white/20';

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <button type="button" onClick={onOpenBook} className={`${btnSecondary} w-full`}>
          <BookOpen className="w-4 h-4" aria-hidden="true" />
          Leerla como un libro
        </button>
        {onOpenRewind && (
          <button type="button" onClick={onOpenRewind} className={`${btnSecondary} w-full`}>
            <History className="w-4 h-4" aria-hidden="true" />
            Volver atrás en el tiempo
          </button>
        )}
        <button type="button" onClick={onOpenFeats} className={`${btnSecondary} w-full`}>
          <Trophy className="w-4 h-4" aria-hidden="true" />
          Logros y récords
        </button>
      </div>
      <label className="block text-sm text-[#A9B8CB]">
        Mostrar
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as ChronicleCategory | 'all')}
          className="mt-1 block w-full min-h-9 px-2 rounded-lg border border-white/20 bg-[#0B101A] text-[#E6ECF2]"
        >
          <option value="all">Lo más importante</option>
          {FILTERS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>
      </label>

      {eras.length === 0 && (
        <p className="text-sm text-[#C3CFDD]">
          Todavía no ha pasado nada de esto. Acelera el tiempo y vuelve a mirar.
        </p>
      )}

      {eras.map((era) => (
        <section key={`${filter}-${era.from}-${era.to}`} aria-label={`Años ${formatYear(era.from)} a ${formatYear(era.to)}`}>
          <h3 className="mb-2 text-2xl font-light tracking-tight tabular-nums">
            {formatYear(era.from)}
            <span className="text-[#A9B8CB]"> a {formatYear(era.to)}</span>
          </h3>
          {era.major.length > 0 ? (
            <ol className={line}>{era.major.map(renderEvent)}</ol>
          ) : (
            <p className="text-sm text-[#C3CFDD]">Una época tranquila.</p>
          )}
          {era.minor.length > 0 && (
            <details className="mt-1 pl-6">
              <summary className="min-h-9 inline-flex items-center text-sm text-[#7DE9FF] underline underline-offset-4 cursor-pointer">
                {summarizeMinor(era.minor)}
              </summary>
              <ol className={`${line} mt-1 -ml-6`}>{era.minor.map(renderEvent)}</ol>
            </details>
          )}
        </section>
      ))}
    </div>
  );
}
