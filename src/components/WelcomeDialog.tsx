import { CIV_IDS } from '../sim/constants';
import { civLook } from '../sim/identity';
import { CIV_CHARACTER } from '../ui/glossary';
import { btnPrimary, btnSecondary, Dialog } from '../ui/controls';

interface WelcomeDialogProps {
  onStartTour: () => void;
  onExplore: () => void;
  onPlay: () => void;
}

export function WelcomeDialog({ onStartTour, onExplore, onPlay }: WelcomeDialogProps) {
  return (
    <Dialog
      title="Te damos la bienvenida al Observatorio Galáctico"
      onClose={onExplore}
      className="max-w-xl"
      footer={
        <>
          <button type="button" onClick={onExplore} className={btnSecondary}>
            Solo mirar
          </button>
          <button type="button" onClick={onStartTour} className={btnSecondary}>
            Enséñame cómo funciona
          </button>
          <button type="button" onClick={onPlay} data-autofocus className={btnPrimary}>
            Jugar
          </button>
        </>
      }
    >
      <div className="space-y-4 text-base leading-relaxed">
        <p>
          Este es un universo en miniatura que vive solo. En él crecen tres civilizaciones y, al
          principio, ninguna sabe que existen las demás.
        </p>
        <ul className="space-y-2">
          {CIV_IDS.map((id) => (
            <li key={id} className="flex items-baseline gap-3">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: civLook(id).color }}
                aria-hidden="true"
              />
              <span>
                <strong className="font-semibold" style={{ color: civLook(id).color }}>
                  {civLook(id).name}
                </strong>
                : {CIV_CHARACTER[id].toLowerCase()}.
              </span>
            </li>
          ))}
        </ul>
        <p>
          Puedes <strong className="font-semibold">jugar</strong>: algo viene a por ellas, y tendrás que prepararlas sin que se
          note. O puedes solo mirar: aceleras el tiempo, les haces preguntas y cambias su historia, sin ganar ni perder.
        </p>
      </div>
    </Dialog>
  );
}
