import { useCallback, useEffect, useState } from 'react';
import { FolderOpen, Save, Trash2 } from 'lucide-react';
import { CIV_IDS } from '../sim/constants';
import { btnDanger, btnIcon, btnPrimary, btnSecondary, Dialog } from '../ui/controls';
import { formatYear } from '../ui/glossary';
import { deleteGame, listGames, type SaveInfo } from '../ui/saves';
import type { Civilization, CivId } from '../types/simulation';

interface SavesDialogProps {
  year: number;
  civilizations: Record<CivId, Civilization>;
  onSave: (name: string) => Promise<void>;
  onOpen: (save: SaveInfo) => Promise<void>;
  onClose: () => void;
}

const when = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

export function SavesDialog({ year, civilizations, onSave, onOpen, onClose }: SavesDialogProps) {
  const [games, setGames] = useState<SaveInfo[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setGames(await listGames());
    } catch {
      setGames([]);
      setProblem('El navegador no deja leer las partidas guardadas. Puede pasar en una ventana de incógnito.');
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const attempt = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      await refresh();
    } catch {
      setProblem(failure);
    }
    setBusy(false);
  };

  const suggested = `Universo del año ${formatYear(year)}`;

  return (
    <Dialog title="Partidas guardadas" subtitle="Están en este navegador, en este ordenador" onClose={onClose} className="max-w-xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void attempt(async () => {
            await onSave(name.trim() || suggested);
            setName('');
          }, 'No se ha podido guardar. Quizá falte espacio en el disco.');
        }}
      >
        <label htmlFor="nombre-partida" className="block text-sm">
          Guardar la partida actual con este nombre
        </label>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <input
            id="nombre-partida"
            value={name}
            maxLength={60}
            placeholder={suggested}
            onChange={(e) => setName(e.target.value)}
            className="flex-1 min-w-48 min-h-9 rounded-lg border border-white/20 bg-[#05080F] px-3 text-sm placeholder:text-[#93A3B8]"
          />
          <button type="submit" disabled={busy} className={btnPrimary}>
            <Save className="w-4 h-4" aria-hidden="true" />
            Guardar
          </button>
        </div>
      </form>

      {problem && (
        <p role="alert" className="mt-4 rounded-lg border border-[#FB7185]/70 bg-[#1D0A10] p-3 text-sm">
          {problem}
        </p>
      )}

      {games?.length === 0 && !problem && (
        <p className="mt-6 text-sm text-[#B8C6D8]">
          Aún no has guardado ninguna. La partida en curso se guarda sola; aquí van las que quieras conservar aparte.
        </p>
      )}
      <ul className="mt-5 divide-y divide-white/10">
        {games?.map((g) => (
          <li key={g.id} className="py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex-1 min-w-52">
              <p className="font-medium break-words">{g.name}</p>
              <p className="text-sm text-[#A9B8CB] tabular-nums">
                Año {formatYear(g.year)}, guardada el {when.format(g.savedAt)}
              </p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm tabular-nums">
                {CIV_IDS.map((id) => (
                  <span key={id} className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: civilizations[id].color }} aria-hidden="true" />
                    {civilizations[id].shortName} {g.worlds[id]}
                  </span>
                ))}
                <span className="text-[#A9B8CB]">mundos</span>
              </p>
            </div>
            {deleting === g.id ? (
              <div role="alert" className="flex flex-wrap items-center gap-2">
                <span className="text-sm">¿Borrarla para siempre?</span>
                <button type="button" autoFocus onClick={() => setDeleting(null)} className={btnSecondary}>
                  Conservar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDeleting(null);
                    void attempt(() => deleteGame(g.id), 'No se ha podido borrar.');
                  }}
                  className={btnDanger}
                >
                  Borrar
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void attempt(() => onOpen(g), 'Esta partida está dañada y no se puede abrir.')}
                  className={btnSecondary}
                >
                  <FolderOpen className="w-4 h-4" aria-hidden="true" />
                  Abrir
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(g.id)}
                  aria-label={`Borrar ${g.name}`}
                  title="Borrar"
                  className={btnIcon}
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {games && games.length > 0 && (
        <p className="mt-3 text-sm text-[#A9B8CB]">Al abrir una, la partida en curso se guarda antes como copia.</p>
      )}
    </Dialog>
  );
}
