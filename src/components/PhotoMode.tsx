import { useState } from 'react';
import { Camera, Pause, Play, Tags, X } from 'lucide-react';
import { btnPrimary, btnSecondary, btnToggle, glass } from '../ui/controls';

interface PhotoModeProps {
  paused: boolean;
  labels: boolean;
  onTogglePause: () => void;
  onLabelsChange: (on: boolean) => void;
  onShoot: () => Promise<void>;
  onExit: () => void;
}

/** Only the map and a small bar, to look for a good picture and keep it. */
export function PhotoMode({ paused, labels, onTogglePause, onLabelsChange, onShoot, onExit }: PhotoModeProps) {
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(0);

  const shoot = async () => {
    setBusy(true);
    setFlash((n) => n + 1);
    await onShoot();
    setBusy(false);
  };

  return (
    <div className="absolute inset-0 z-40 pointer-events-none flex flex-col justify-end">
      {flash > 0 && <div key={flash} aria-hidden="true" className="destello absolute inset-0 bg-white" />}
      <div role="toolbar" aria-label="Modo foto" className="flex justify-center p-3">
        <div className={`${glass} aparece pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl p-2`}>
          <button type="button" autoFocus disabled={busy} onClick={() => void shoot()} className={btnPrimary}>
            <Camera className="w-4 h-4" aria-hidden="true" />
            Hacer la foto
          </button>
          <button type="button" onClick={onTogglePause} className={btnSecondary}>
            {paused ? <Play className="w-4 h-4" aria-hidden="true" /> : <Pause className="w-4 h-4" aria-hidden="true" />}
            {paused ? 'Reanudar' : 'Pausar'}
          </button>
          <button type="button" aria-pressed={labels} onClick={() => onLabelsChange(!labels)} className={btnToggle(labels)}>
            <Tags className="w-4 h-4" aria-hidden="true" />
            Nombres
          </button>
          <button type="button" onClick={onExit} className={btnSecondary}>
            <X className="w-4 h-4" aria-hidden="true" />
            Salir
          </button>
        </div>
      </div>
    </div>
  );
}
