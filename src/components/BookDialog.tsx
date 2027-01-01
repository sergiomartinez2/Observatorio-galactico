import { useMemo } from 'react';
import { Download } from 'lucide-react';
import { localize } from '../sim/identity';
import { bookAsPage, epilogue, prologue, writeBook } from '../ui/book';
import { btnSecondary, Dialog } from '../ui/controls';
import { formatYear } from '../ui/glossary';
import type { SimulationSnapshot } from '../types/simulation';

interface BookDialogProps {
  /** The universe as it was when the book was opened, so the text does not move while reading. */
  state: SimulationSnapshot;
  onClose: () => void;
}

export function BookDialog({ state, onClose }: BookDialogProps) {
  const chapters = useMemo(() => writeBook(state), [state]);

  const download = () => {
    const url = URL.createObjectURL(new Blob([localize(bookAsPage(state))], { type: 'text/html' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `historia-hasta-el-anio-${Math.floor(state.year)}.html`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <Dialog
      title="Historia de tu universo"
      subtitle={`Hasta el año ${formatYear(state.year)}`}
      onClose={onClose}
      className="max-w-3xl h-[min(54rem,92dvh)]"
      bodyClassName="overflow-y-auto"
      actions={
        <button type="button" onClick={download} className={btnSecondary}>
          <Download className="w-4 h-4" aria-hidden="true" />
          Guardar el libro
        </button>
      }
    >
      <div className="mx-auto max-w-[38rem] px-5 py-8 font-serif text-[1.0625rem] leading-relaxed text-[#DCE4EE]">
        <p className="text-xl leading-relaxed">{localize(prologue(state))}</p>
        {chapters.length === 0 && (
          <p className="mt-6 text-[#B8C6D8]">Todavía no ha pasado nada importante. Deja correr unos siglos y vuelve.</p>
        )}
        {chapters.map((c, i) => (
          <section key={`${c.from}-${i}`} aria-labelledby={`cap-${i}`} className="mt-12">
            <h3 id={`cap-${i}`} className="text-2xl font-semibold leading-tight text-balance">
              <span className="mr-2 font-normal text-[#A9B8CB]">{i + 1}</span>
              {localize(c.title)}
            </h3>
            <p className="mt-1 text-base text-[#A9B8CB]">
              Años {formatYear(c.from)} a {formatYear(c.to)}
            </p>
            {c.paragraphs.map((p) => (
              <p key={p.slice(0, 60)} className="mt-4">
                {localize(p)}
              </p>
            ))}
            {c.closing && <p className="mt-4 italic text-[#B8C6D8]">{localize(c.closing)}</p>}
          </section>
        ))}
        <section aria-labelledby="cap-hoy" className="mt-12">
          <h3 id="cap-hoy" className="text-2xl font-semibold leading-tight">
            Y hoy
          </h3>
          {epilogue(state).map((p) => (
            <p key={p} className="mt-4">
              {localize(p)}
            </p>
          ))}
        </section>
      </div>
    </Dialog>
  );
}
