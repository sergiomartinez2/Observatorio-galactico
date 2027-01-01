import { useId, type ReactNode } from 'react';
import { Gamepad2 } from 'lucide-react';
import { glass } from '../ui/controls';
import { formatYear } from '../ui/glossary';
import type { Dilemma } from '../types/simulation';

interface DilemmaCardProps {
  dilemma: Dilemma;
  /** Moving picture of what is going on. */
  picture?: ReactNode;
  color: string;
  onChoose: (optionId: string) => void;
}

/** A decision for the person. It does not block anything: the map stays free while they think. */
export function DilemmaCard({ dilemma, picture, color, onChoose }: DilemmaCardProps) {
  const id = useId();
  return (
    <section
      aria-labelledby={`${id}-t`}
      className={`${glass} aparece pointer-events-auto w-full max-w-lg max-h-[calc(100dvh-11rem)] overflow-y-auto rounded-2xl border-l-4 px-5 py-4`}
      style={{ borderLeftColor: color }}
    >
      {picture}
      <p className="text-sm text-[#C3CFDD] tabular-nums">Año {formatYear(dilemma.year)}. Tú decides</p>
      <h2 id={`${id}-t`} className="mt-0.5 text-xl font-semibold tracking-tight leading-snug">
        {dilemma.title}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-[#D5DEE9]">{dilemma.text}</p>
      <div className="mt-3 grid gap-2">
        {dilemma.options.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => onChoose(o.id)}
            className="w-full rounded-lg border border-white/15 bg-[#141B29]/85 px-3 py-2 text-left text-sm cursor-pointer transition-colors hover:border-white/30 hover:bg-[#26324A]"
          >
            <span className="flex items-center gap-1.5 font-medium">
              {o.game && <Gamepad2 className="h-4 w-4 shrink-0 text-[#FFD76B]" role="img" aria-label="Se juega" />}
              {o.label}
            </span>
            <span className="block text-[#B8C6D8]">{o.hint}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
