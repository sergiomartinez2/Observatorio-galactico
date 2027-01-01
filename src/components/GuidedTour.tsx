import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { btnPrimary, btnSecondary } from '../ui/controls';

const STEPS = [
  {
    target: 'mapa',
    title: 'Este es el mapa',
    body: 'Cada punto es una estrella. Arrastra para girar la vista, usa la rueda del ratón o dos dedos para acercarte y pulsa cualquier estrella para saber qué es.',
  },
  {
    target: 'tiempo',
    title: 'Tú mandas sobre el tiempo',
    body: 'Pausa cuando quieras o elige cuántos años pasan cada segundo. Si ocurre algo importante, el tiempo se para solo y sigue cuando lo hayas visto.',
  },
  {
    target: 'panel',
    title: 'Las tres civilizaciones',
    body: 'Aquí las comparas de un vistazo. Pulsa una para conocerla mejor y hablar con ella, o usa el botón de al lado para viajar a su mundo.',
  },
  {
    target: 'pestanas',
    title: 'Mensajes, historia y pensamientos',
    body: 'Lee lo que se dicen entre ellas, repasa su historia (también como un libro) y descubre lo que piensa cada una en secreto.',
  },
  {
    target: 'cambiar',
    title: 'Cambia su historia',
    body: 'Lanza un asteroide, abre un atajo entre dos estrellas o empuja a una civilización hacia la paz. A veces te pediremos que decidas tú, y si quieres un objetivo, pulsa «Retos».',
  },
  {
    target: 'ayuda',
    title: 'Si te pierdes, pulsa Ayuda',
    body: 'Ahí tienes los controles, el significado de las palabras raras y esta misma guía. Al lado están la música y el modo foto.',
  },
];

const GAP = 14;

function findTarget(name: string): HTMLElement | null {
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour~="${name}"]`));
  return all.find((el) => el.getBoundingClientRect().width > 0) ?? null;
}

export function GuidedTour({ onFinish }: { onFinish: () => void }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState({ left: 12, top: 12 });
  const cardRef = useRef<HTMLDivElement | null>(null);
  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  // Follow the highlighted element even if the layout changes under the guide
  useLayoutEffect(() => {
    const place = () => {
      const card = cardRef.current;
      if (!card) return;
      const r = findTarget(step.target)?.getBoundingClientRect() ?? null;
      setRect((prev) =>
        prev && r && prev.x === r.x && prev.y === r.y && prev.width === r.width && prev.height === r.height ? prev : r
      );

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cw = card.offsetWidth;
      const ch = card.offsetHeight;
      let left = (vw - cw) / 2;
      let top = (vh - ch) / 2;
      if (r) {
        left = r.left + r.width / 2 - cw / 2;
        if (vh - r.bottom >= ch + GAP) top = r.bottom + GAP;
        else if (r.top >= ch + GAP) top = r.top - ch - GAP;
        else if (r.left >= cw + GAP) {
          left = r.left - cw - GAP;
          top = r.top + 40;
        } else top = r.top + r.height / 2 - ch / 2;
      }
      left = Math.max(12, Math.min(vw - cw - 12, left));
      top = Math.max(12, Math.min(vh - ch - 12, top));
      setPos((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
    };
    place();
    const id = setInterval(place, 200);
    window.addEventListener('resize', place);
    return () => {
      clearInterval(id);
      window.removeEventListener('resize', place);
    };
  }, [step.target]);

  // Moving focus makes screen readers announce each step
  useEffect(() => {
    cardRef.current?.focus();
  }, [index]);

  return (
    <>
      {rect && (
        <div
          aria-hidden="true"
          className="fixed z-[60] pointer-events-none rounded-lg border-2 border-[#00E5FF]"
          style={{
            left: rect.left + 2,
            top: rect.top + 2,
            width: rect.width - 4,
            height: rect.height - 4,
            boxShadow: '0 0 0 9999px rgba(2, 4, 8, 0.6)',
          }}
        />
      )}
      <div
        ref={cardRef}
        role="dialog"
        aria-labelledby="guia-titulo"
        aria-describedby="guia-texto"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            onFinish();
          }
        }}
        className="fixed z-[61] w-80 max-w-[calc(100vw-1.5rem)] aparece rounded-2xl border border-white/20 bg-[#101827] p-5 shadow-2xl outline-none"
        style={pos}
      >
        <p className="text-sm text-[#A9B8CB]">
          Paso {index + 1} de {STEPS.length}
        </p>
        <h2 id="guia-titulo" className="mt-0.5 text-lg font-semibold">
          {step.title}
        </h2>
        <p id="guia-texto" className="mt-1.5 text-sm leading-relaxed text-[#D5DEE9]">
          {step.body}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          {isLast ? (
            <span />
          ) : (
            <button
              type="button"
              onClick={onFinish}
              className="min-h-9 text-sm text-[#B8C6D8] underline underline-offset-4 hover:text-white cursor-pointer"
            >
              Saltar guía
            </button>
          )}
          <div className="flex gap-2">
            {index > 0 && (
              <button type="button" onClick={() => setIndex(index - 1)} className={btnSecondary}>
                Atrás
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? onFinish() : setIndex(index + 1))}
              className={btnPrimary}
            >
              {isLast ? 'Empezar' : 'Siguiente'}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
