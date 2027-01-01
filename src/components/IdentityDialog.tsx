import { useState } from 'react';
import { CIV_IDS, CIV_METADATA } from '../sim/constants';
import { checkNames, civLook, COLORS, MAX_NAME } from '../sim/identity';
import { btnPrimary, btnSecondary, Dialog } from '../ui/controls';
import { CIV_CHARACTER } from '../ui/glossary';
import type { CivId, CivLook, Identities } from '../types/simulation';

interface IdentityDialogProps {
  onSave: (identities: Identities | undefined) => void;
  onClose: () => void;
}

type Draft = Record<CivId, CivLook>;

const draftOf = (look: (id: CivId) => CivLook) => Object.fromEntries(CIV_IDS.map((id) => [id, look(id)])) as Draft;
const original = (id: CivId): CivLook => ({ name: CIV_METADATA[id].shortName, color: CIV_METADATA[id].color });

export function IdentityDialog({ onSave, onClose }: IdentityDialogProps) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(civLook));
  const [wrong, setWrong] = useState<{ id: CivId; problem: string } | null>(null);

  const rename = (id: CivId, name: string) => {
    setWrong(null);
    setDraft((d) => ({ ...d, [id]: { ...d[id], name } }));
  };

  /** Two cannot look the same: whoever had that colour takes the other one. */
  const paint = (id: CivId, color: string) =>
    setDraft((d) => {
      const next = { ...d, [id]: { ...d[id], color } };
      const holder = CIV_IDS.find((other) => other !== id && d[other].color === color);
      if (holder) next[holder] = { ...d[holder], color: d[id].color };
      return next;
    });

  const save = () => {
    const problem = checkNames({ aethel: draft.aethel.name, kryll: draft.kryll.name, vesper: draft.vesper.name });
    if (problem) {
      setWrong(problem);
      document.getElementById(`nombre-${problem.id}`)?.focus();
      return;
    }
    const changed: Identities = {};
    for (const id of CIV_IDS) {
      const name = draft[id].name.trim().replace(/\s+/g, ' ');
      const base = original(id);
      const mine: Partial<CivLook> = {};
      if (name !== base.name) mine.name = name;
      if (draft[id].color !== base.color) mine.color = draft[id].color;
      if (mine.name || mine.color) changed[id] = mine;
    }
    onSave(Object.keys(changed).length > 0 ? changed : undefined);
  };

  return (
    <Dialog
      title="Nombres y colores"
      subtitle="Cambian en todo el universo, también en la historia ya escrita"
      onClose={onClose}
      className="max-w-xl"
      footer={
        <>
          <button type="button" onClick={() => (setWrong(null), setDraft(draftOf(original)))} className={btnSecondary}>
            Poner los originales
          </button>
          <button type="submit" form="nombres" className={btnPrimary}>
            Guardar
          </button>
        </>
      }
    >
      <form
        id="nombres"
        className="space-y-7"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {CIV_IDS.map((id) => (
          <fieldset key={id}>
            <legend className="text-sm text-[#B8C6D8]">{CIV_CHARACTER[id]}</legend>
            <label htmlFor={`nombre-${id}`} className="sr-only">
              Nombre de la civilización
            </label>
            <input
              id={`nombre-${id}`}
              value={draft[id].name}
              maxLength={MAX_NAME}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={wrong?.id === id}
              aria-describedby={wrong?.id === id ? `fallo-${id}` : undefined}
              onChange={(e) => rename(id, e.target.value)}
              style={{ color: draft[id].color }}
              className="mt-1.5 w-full min-h-11 rounded-lg border border-white/20 bg-[#05080F] px-3 text-2xl font-semibold tracking-tight"
            />
            {wrong?.id === id && (
              <p id={`fallo-${id}`} role="alert" className="mt-1.5 text-sm text-[#FDA4AF]">
                {wrong.problem}
              </p>
            )}
            <div role="radiogroup" aria-label={`Color de ${draft[id].name}`} className="mt-3 flex flex-wrap gap-2">
              {COLORS.map((c) => (
                <label key={c.color} title={c.label} className="relative h-9 w-9 cursor-pointer">
                  <input
                    type="radio"
                    name={`color-${id}`}
                    value={c.color}
                    checked={draft[id].color === c.color}
                    onChange={() => paint(id, c.color)}
                    aria-label={c.label}
                    className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: c.color }}
                    className="pointer-events-none absolute inset-1.5 rounded-full outline-offset-2 outline-white peer-checked:inset-1 peer-checked:outline-2 peer-hover:inset-1 peer-focus-visible:outline-3 peer-focus-visible:outline-dashed"
                  />
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <p className="text-sm text-[#B8C6D8]">Si eliges el color de otra, se lo intercambian.</p>
      </form>
    </Dialog>
  );
}
