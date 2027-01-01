import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { CIV_IDS } from '../sim/constants';
import { civLook } from '../sim/identity';
import { btnPrimary, btnSecondary, btnToggle, Dialog } from '../ui/controls';
import { CIV_CHARACTER } from '../ui/glossary';
import { readCode, writeCode, type Tempers, type UniverseRecipe } from '../ui/universeCode';
import type { CivId, Temper } from '../types/simulation';

interface NewUniverseDialogProps {
  currentCode: string;
  onCreate: (recipe: UniverseRecipe) => Promise<void>;
  onClose: () => void;
}

const OPTIONS: Array<{ id: Temper | undefined; label: string }> = [
  { id: 'pacifica', label: 'Pacífica' },
  { id: undefined, label: 'Normal' },
  { id: 'guerrera', label: 'Guerrera' },
];

const randomSeed = () => 1 + Math.floor(Math.random() * 999_999);

export function NewUniverseDialog({ currentCode, onCreate, onClose }: NewUniverseDialogProps) {
  const [tempers, setTempers] = useState<Tempers>({});
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const choose = (civ: CivId, temper: Temper | undefined) => {
    const next = { ...tempers, [civ]: temper };
    setTempers(next);
    // The letters of the code always say the same as the buttons
    const recipe = readCode(code);
    if (recipe) setCode(writeCode({ seed: recipe.seed, tempers: next }));
  };

  const typeCode = (text: string) => {
    setCode(text);
    setProblem(false);
    const recipe = readCode(text);
    if (recipe && text.includes('-')) setTempers(recipe.tempers);
  };

  const create = async () => {
    const recipe = code.trim() ? readCode(code) : { seed: randomSeed(), tempers };
    if (!recipe) {
      setProblem(true);
      document.getElementById('codigo-universo')?.focus();
      return;
    }
    setBusy(true);
    await onCreate({ seed: recipe.seed, tempers });
  };

  return (
    <Dialog
      title="Crear un universo"
      subtitle="Empieza desde el año cero. El actual quedará en «Partidas guardadas»."
      onClose={onClose}
      className="max-w-xl"
      footer={
        <>
          <button type="button" onClick={onClose} className={btnSecondary}>
            Seguir con el actual
          </button>
          <button type="submit" form="crear-universo" disabled={busy} className={btnPrimary}>
            Crear universo
          </button>
        </>
      }
    >
      <form
        id="crear-universo"
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <div>
          <h3 className="text-base font-semibold">Qué carácter tendrá cada una</h3>
          <p className="mt-1 text-sm text-[#B8C6D8]">Marca su tendencia. Un mal gobierno o una guerra aún pueden cambiarla.</p>
          <ul className="mt-3 space-y-4">
            {CIV_IDS.map((id) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="min-w-40 flex-1">
                  <p id={`temple-${id}`} className="font-semibold" style={{ color: civLook(id).color }}>
                    {civLook(id).name}
                  </p>
                  <p className="text-sm text-[#B8C6D8]">{CIV_CHARACTER[id]}</p>
                </div>
                <div role="group" aria-labelledby={`temple-${id}`} className="flex flex-wrap gap-1.5">
                  {OPTIONS.map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      aria-pressed={tempers[id] === o.id}
                      onClick={() => choose(id, o.id)}
                      className={btnToggle(tempers[id] === o.id)}
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <label htmlFor="codigo-universo" className="text-base font-semibold">
            Código, si quieres repetir un universo
          </label>
          <p id="codigo-ayuda" className="mt-1 text-sm text-[#B8C6D8]">
            El mismo código crea el mismo mapa y los mismos caracteres, pero la historia nunca se repite igual. Vacío, sale uno al azar.
          </p>
          <input
            id="codigo-universo"
            value={code}
            onChange={(e) => typeCode(e.target.value)}
            maxLength={16}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={problem}
            aria-describedby={problem ? 'codigo-error' : 'codigo-ayuda'}
            className="mt-2 w-full max-w-60 min-h-9 rounded-lg border border-white/20 bg-[#05080F] px-3 text-sm tabular-nums"
          />
          {problem && (
            <p id="codigo-error" role="alert" className="mt-2 text-sm text-[#FDA4AF]">
              Ese código no vale. Tiene que ser como {currentCode}.
            </p>
          )}
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[#B8C6D8]">
            El de tu universo actual es
            <strong className="select-all font-semibold tabular-nums text-[#E6ECF2]">{currentCode}</strong>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => void navigator.clipboard?.writeText(currentCode).then(() => setCopied(true), () => {})}
            >
              {copied ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
              <span aria-live="polite">{copied ? 'Copiado' : 'Copiar'}</span>
            </button>
          </p>
        </div>
      </form>
    </Dialog>
  );
}
