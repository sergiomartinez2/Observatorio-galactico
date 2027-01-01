import { useEffect, useRef, useState } from 'react';
import { Layers } from 'lucide-react';
import { btnSecondary, btnToggle, glass } from '../ui/controls';
import { CIV_IDS } from '../sim/constants';
import { civLook } from '../sim/identity';
import type { CameraPreset3D } from '../render/GalaxyRenderer3D';
import type { CivId } from '../types/simulation';

export interface MapLayers {
  labels: boolean;
  vessels: boolean;
  territories: boolean;
  signals: boolean;
  nebulae: boolean;
  exotics: boolean;
  grid: boolean;
}

const LAYERS: Array<{ id: keyof MapLayers; label: string }> = [
  { id: 'labels', label: 'Nombres' },
  { id: 'vessels', label: 'Naves' },
  { id: 'territories', label: 'Territorios' },
  { id: 'signals', label: 'Señales de radio y luz' },
  { id: 'nebulae', label: 'Nebulosas' },
  { id: 'exotics', label: 'Agujeros negros y púlsares' },
  { id: 'grid', label: 'Cuadrícula' },
];

const PRESETS: Array<{ id: CameraPreset3D; label: string }> = [
  { id: 'iso', label: 'Inclinada' },
  { id: 'top', label: 'Desde arriba' },
  { id: 'edge', label: 'De lado' },
];

interface MapViewMenuProps {
  layers: MapLayers;
  onLayersChange: (patch: Partial<MapLayers>) => void;
  civFilter: CivId | 'all';
  onCivFilterChange: (civ: CivId | 'all') => void;
  onCameraPreset: (preset: CameraPreset3D) => void;
}

export function MapViewMenu({
  layers,
  onLayersChange,
  civFilter,
  onCivFilterChange,
  onCameraPreset,
}: MapViewMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="pointer-events-auto"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="menu-vista"
        onClick={() => setOpen((v) => !v)}
        className={btnSecondary}
      >
        <Layers className="w-4 h-4" aria-hidden="true" />
        Qué se ve
      </button>
      {open && (
        <div
          id="menu-vista"
          className={`${glass} aparece mt-2 w-72 max-w-[calc(100vw-1.5rem)] max-h-[65dvh] overflow-y-auto rounded-2xl p-4 space-y-4`}
        >
          <fieldset>
            <legend className="text-sm font-medium mb-1">Mostrar en el mapa</legend>
            {LAYERS.map((l) => (
              <label key={l.id} className="flex items-center gap-3 min-h-8 text-sm text-[#D5DEE9] cursor-pointer">
                <input
                  type="checkbox"
                  checked={layers[l.id]}
                  onChange={(e) => onLayersChange({ [l.id]: e.target.checked })}
                  className="w-4 h-4 accent-[#00E5FF] cursor-pointer"
                />
                {l.label}
              </label>
            ))}
          </fieldset>

          <div role="group" aria-label="Civilización que se muestra">
            <p className="text-sm font-medium mb-1.5">Civilización</p>
            <div className="flex flex-wrap gap-2">
              {(['all', ...CIV_IDS] as Array<CivId | 'all'>).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={civFilter === id}
                  onClick={() => onCivFilterChange(id)}
                  className={btnToggle(civFilter === id)}
                >
                  {id === 'all' ? 'Todas' : civLook(id).name}
                </button>
              ))}
            </div>
          </div>

          <div role="group" aria-label="Ángulo de la vista">
            <p className="text-sm font-medium mb-1.5">Mirar el universo</p>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((v) => (
                <button key={v.id} type="button" onClick={() => onCameraPreset(v.id)} className={btnSecondary}>
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
