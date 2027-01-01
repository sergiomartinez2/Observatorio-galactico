import { useEffect, useState } from 'react';
import { History } from 'lucide-react';
import { CIV_IDS } from '../sim/constants';
import { civLook, localize } from '../sim/identity';
import { btnSecondary, Dialog } from '../ui/controls';
import { formatYear } from '../ui/glossary';
import { listMoments, type SaveInfo } from '../ui/saves';
import type { SimulationSnapshot } from '../types/simulation';

interface RewindDialogProps {
  state: SimulationSnapshot;
  onRewind: (moment: SaveInfo) => Promise<void>;
  onClose: () => void;
}

export function RewindDialog({ state, onRewind, onClose }: RewindDialogProps) {
  const [moments, setMoments] = useState<SaveInfo[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let gone = false;
    listMoments(state).then(
      (list) => !gone && setMoments(list),
      () => {
        if (gone) return;
        setMoments([]);
        setProblem('El navegador no deja leer los momentos guardados. Puede pasar en una ventana de incógnito.');
      }
    );
    return () => {
      gone = true;
    };
    // The list is read once, when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goBack = async (moment: SaveInfo) => {
    setBusy(true);
    setProblem(null);
    try {
      await onRewind(moment);
    } catch {
      setProblem('No se ha podido volver a ese momento. Tu partida sigue como estaba.');
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Volver atrás en el tiempo"
      subtitle="La historia seguirá desde ahí, y puede salir muy distinta"
      onClose={onClose}
      className="max-w-xl"
    >
      <p className="text-sm text-[#C3CFDD]">
        Lo que has vivido hasta ahora no se pierde: queda en «Partidas guardadas».
      </p>
      {problem && (
        <p role="alert" className="mt-4 rounded-lg border border-[#FB7185]/70 bg-[#1D0A10] p-3 text-sm">
          {problem}
        </p>
      )}
      {moments?.length === 0 && !problem && (
        <p className="mt-5 text-sm text-[#B8C6D8]">
          Todavía no hay ningún momento al que volver. Se guardan solos mientras avanza el tiempo y cada vez que tomas una decisión.
        </p>
      )}
      <ol className="mt-4 divide-y divide-white/10">
        {moments?.map((m) => (
          <li key={m.id} className="py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex-1 min-w-52">
              <p className="text-lg font-semibold tabular-nums">Año {formatYear(m.year)}</p>
              {m.moment?.question && (
                <p className="text-sm">
                  Tuviste que decidir: {localize(m.moment.question)}.
                  {m.moment.chosen && <span className="text-[#A9B8CB]"> Elegiste «{localize(m.moment.chosen)}».</span>}
                </p>
              )}
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm tabular-nums">
                {CIV_IDS.map((id) => (
                  <span key={id} className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: civLook(id).color }} aria-hidden="true" />
                    {civLook(id).name} {m.worlds[id]}
                  </span>
                ))}
                <span className="text-[#A9B8CB]">mundos</span>
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void goBack(m)}
              aria-label={`Volver al año ${formatYear(m.year)}${m.moment?.question ? ' y decidir otra vez' : ''}`}
              className={btnSecondary}
            >
              <History className="w-4 h-4" aria-hidden="true" />
              {m.moment?.question ? 'Decidir otra vez' : 'Volver aquí'}
            </button>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
