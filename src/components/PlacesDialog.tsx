import { useMemo, useState } from 'react';
import { btnToggle, Dialog } from '../ui/controls';
import { STAR_TYPE_TEXT } from '../ui/glossary';
import type { SelectedObject, SimulationSnapshot } from '../types/simulation';

export interface Place {
  key: string;
  name: string;
  detail: string;
  color: string;
  object: SelectedObject;
  x: number;
  y: number;
  zoom: number;
}

interface PlacesDialogProps {
  state: SimulationSnapshot;
  /** When a tool is waiting for a star, only stars are offered. */
  starsOnly: boolean;
  title: string;
  onPick: (place: Place) => void;
  onClose: () => void;
}

const MAX_RESULTS = 60;

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function buildPlaces(state: SimulationSnapshot, starsOnly: boolean): Place[] {
  const homes: Place[] = [];
  const colonies: Place[] = [];
  const otherStars: Place[] = [];

  for (const s of state.stars) {
    if (s.collapsedType) continue;
    const owner = s.ownerId ? state.civilizations[s.ownerId] : null;
    const place: Place = {
      key: `star-${s.id}`,
      name: s.isHomeworld && owner ? `Mundo natal de ${owner.shortName}` : s.catalogName,
      detail: s.isHomeworld
        ? s.catalogName
        : owner
        ? `Colonia de ${owner.shortName}`
        : STAR_TYPE_TEXT[s.spectralType],
      color: owner?.color ?? s.color,
      object: { kind: 'star', id: s.id },
      x: s.x,
      y: s.y,
      zoom: 1.85,
    };
    (s.isHomeworld ? homes : owner ? colonies : otherStars).push(place);
  }
  if (starsOnly) return [...homes, ...colonies, ...otherStars];

  const holes = state.blackHoles.map((b): Place => ({
    key: `bh-${b.id}`,
    name: b.name,
    detail: b.supermassive ? 'Agujero negro gigante en el centro de una galaxia' : 'Agujero negro',
    color: '#FBBF24',
    object: { kind: 'black_hole', id: b.id },
    x: b.x,
    y: b.y,
    zoom: b.supermassive ? 1.2 : 2.5,
  }));
  holes.sort((a, b) => a.zoom - b.zoom);
  const nebulae = state.nebulae.map((n): Place => ({
    key: `neb-${n.id}`,
    name: n.name,
    detail: 'Nebulosa',
    color: '#C4B5FD',
    object: { kind: 'nebula', id: n.id },
    x: n.x,
    y: n.y,
    zoom: 0.9,
  }));
  const pulsars = state.pulsars.map((p): Place => ({
    key: `psr-${p.id}`,
    name: p.name,
    detail: 'Púlsar',
    color: '#7DD3FC',
    object: { kind: 'pulsar', id: p.id },
    x: p.x,
    y: p.y,
    zoom: 2.5,
  }));
  return [...homes, ...holes, ...colonies, ...nebulae, ...pulsars, ...otherStars];
}

export function PlacesDialog({ state, starsOnly, title, onPick, onClose }: PlacesDialogProps) {
  const [query, setQuery] = useState('');
  // The list is frozen while the window is open so rows do not move under the pointer
  const [places] = useState(() => buildPlaces(state, starsOnly));

  const matches = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return places;
    return places.filter((p) => {
      const text = normalize(`${p.name} ${p.detail}`);
      return words.every((w) => text.includes(w));
    });
  }, [places, query]);

  const suggestions = starsOnly ? ['Colonia', 'Roja', 'Azul'] : ['Agujero negro', 'Nebulosa', 'Púlsar', 'Colonia'];

  return (
    <Dialog title={title} onClose={onClose} className="max-w-lg h-[36rem]" bodyClassName="flex flex-col min-h-0">
      <div className="px-5 pt-4 pb-3 space-y-2 border-b border-[#1C2536]">
        <label htmlFor="buscar-lugar" className="block text-sm text-[#D5DEE9]">
          Escribe un nombre o un tipo de lugar
        </label>
        <input
          id="buscar-lugar"
          type="search"
          data-autofocus
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full min-h-10 px-3 rounded border border-[#3B4F6E] bg-[#04070C] text-base"
        />
        <div className="flex flex-wrap gap-2">
          {suggestions.map((s) => {
            const on = query === s;
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => setQuery(on ? '' : s)}
                className={btnToggle(on)}
              >
                {s}
              </button>
            );
          })}
        </div>
        <p role="status" className="text-sm text-[#A9B8CB]">
          {matches.length === 0
            ? 'No hay ningún lugar con ese nombre. Prueba con otra palabra.'
            : matches.length > MAX_RESULTS
            ? `${matches.length} lugares. Ves los primeros ${MAX_RESULTS}; escribe para afinar.`
            : `${matches.length} ${matches.length === 1 ? 'lugar' : 'lugares'}`}
        </p>
      </div>
      <ul className="flex-1 min-h-0 overflow-y-auto p-2">
        {matches.slice(0, MAX_RESULTS).map((p) => (
          <li key={p.key}>
            <button
              type="button"
              onClick={() => onPick(p)}
              className="w-full min-h-12 px-3 py-2 rounded flex items-center gap-3 text-left hover:bg-[#162235] cursor-pointer"
            >
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: p.color }}
                aria-hidden="true"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{p.name}</span>
                <span className="block text-sm text-[#A9B8CB]">{p.detail}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
