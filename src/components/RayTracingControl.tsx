import { Camera, Sun } from 'lucide-react';
import { btnSecondary, btnToggle } from '../ui/controls';
import type { TraceStatus } from '../render/rayTracing';

interface RayTracingControlProps {
  status: TraceStatus;
  enabled: boolean;
  onChange: (on: boolean) => void;
  /** How to move the view. */
  hint: string;
  onSaveImage: () => void;
}

function describe(status: TraceStatus, hint: string): string {
  switch (status.phase) {
    case 'preparing':
      return 'Preparando los rayos de luz…';
    case 'tracing':
      return `Trazando rayos de luz: ${Math.round(status.progress * 100)} %`;
    case 'done':
      return 'Imagen terminada con trazado de rayos';
    case 'waiting':
      return `${hint}. Si la dejas quieta, se afina con trazado de rayos.`;
    case 'unavailable':
      return `${hint}. Tu navegador no admite el trazado de rayos.`;
    default:
      return hint;
  }
}

/** Switch and progress of the ray tracing, placed over a 3D view. */
export function RayTracingControl({ status, enabled, onChange, hint, onSaveImage }: RayTracingControlProps) {
  return (
    <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-end justify-between gap-2 pointer-events-none">
      <p role="status" className="rounded-lg bg-[#080C14]/85 px-3 py-1.5 text-sm text-[#D5DEE9]">
        {describe(status, hint)}
      </p>
      <div className="flex flex-wrap gap-2 pointer-events-auto">
        <button type="button" onClick={onSaveImage} className={btnSecondary}>
          <Camera className="w-4 h-4" aria-hidden="true" />
          Guardar imagen
        </button>
        {status.phase !== 'unavailable' && (
          <button type="button" aria-pressed={enabled} onClick={() => onChange(!enabled)} className={btnToggle(enabled)}>
            <Sun className="w-4 h-4" aria-hidden="true" />
            Trazado de rayos
          </button>
        )}
      </div>
    </div>
  );
}
