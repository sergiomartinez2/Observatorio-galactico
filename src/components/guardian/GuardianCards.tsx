import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Check, Gamepad2, Sparkles } from 'lucide-react';
import { lastStandValue, type LastStand } from '../../sim/guardian';
import { THREATS } from '../../sim/guardianCards';
import { battleOutlook } from '../../games/battle';
import { assess } from '../../sim/guardian';
import { btnPrimary } from '../../ui/controls';
import { formatYear } from '../../ui/glossary';
import type { GameResult, GuardianCard, GuardianChange, SimulationSnapshot } from '../../types/simulation';

/** What the person is reading: the outcome of what they did, or something that has come back. */
export interface Turn {
  overline: string;
  title: string;
  /** Before the outcome, when there was nothing to choose. */
  text?: string;
  detail: string;
  changes: GuardianChange[];
  color: string;
  button?: string;
  /** How the minigame went, if there was one. */
  skill?: GameResult['skill'];
}

function Sheet({ label, color, children }: { label: string; color: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={label}
      className="aparece pointer-events-auto max-h-full w-full overflow-y-auto rounded-2xl border border-white/10 border-t-4 bg-[#080C14]/92 p-5 shadow-2xl shadow-black/60 backdrop-blur-xl md:w-[27rem]"
      style={{ borderTopColor: color }}
    >
      {children}
    </section>
  );
}

/** Speaks up when it appears and leaves the focus where the next key makes sense. */
function useFocus<T extends HTMLElement>(key: string) {
  const ref = useRef<T | null>(null);
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [key]);
  return ref;
}

interface CardSheetProps {
  card: GuardianCard;
  /** Moving picture of what is going on. */
  picture?: ReactNode;
  energy: number;
  color: string;
  /** False when the person has turned the minigames off. */
  games: boolean;
  onChoose: (optionId: string) => void;
}

export function CardSheet({ card, picture, energy, color, games, onChoose }: CardSheetProps) {
  const id = useId();
  const title = useFocus<HTMLHeadingElement>(card.id);
  const have = Math.floor(energy + 1e-6);
  return (
    <Sheet label={`${id}-t`} color={color}>
      {picture}
      <p className="flex items-center justify-between gap-3 text-sm tabular-nums text-[#C3CFDD]">
        <span>Año {formatYear(card.year)}</span>
        <span className="flex items-center gap-1 text-[#FDE68A]">
          Tienes {have}
          <Sparkles className="h-4 w-4" aria-label="de energía" />
        </span>
      </p>
      <h2 ref={title} tabIndex={-1} id={`${id}-t`} className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-balance outline-none">
        {card.title}
      </h2>
      <p className="mt-2.5 text-base leading-relaxed text-[#DCE4EE]">{card.text}</p>
      {card.options[0].id === 'jugar' ? (
        <button type="button" onClick={() => onChoose('jugar')} className={`${btnPrimary} mt-5 min-h-12 w-full text-lg`}>
          {games && <Gamepad2 className="h-5 w-5" aria-hidden="true" />}
          {card.options[0].label}
        </button>
      ) : (
      <ol className="mt-5 grid gap-2">
        {card.options.map((o, i) => {
          const short = o.cost - have;
          return (
            <li key={o.id}>
              <button
                type="button"
                disabled={short > 0}
                onClick={() => onChoose(o.id)}
                className="group flex w-full items-start gap-3 rounded-xl border border-white/15 bg-[#141B29]/85 px-3.5 py-3 text-left transition-colors cursor-pointer hover:border-white/40 hover:bg-[#26324A] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <kbd className="mt-0.5 hidden h-5 w-5 shrink-0 items-center justify-center rounded border border-white/25 font-mono text-xs text-[#C3CFDD] md:flex" aria-hidden="true">
                  {i + 1}
                </kbd>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{o.label}</span>
                  <span className="mt-0.5 block text-sm text-[#B8C6D8]">{short > 0 ? `Te faltan ${short} de energía.` : o.hint}</span>
                  {games && o.game && short <= 0 && (
                    <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-md bg-[#0D2A38] px-2 py-0.5 text-sm text-[#A5F3FC]">
                      <Gamepad2 className="h-4 w-4" aria-hidden="true" />
                      Depende de tus manos
                    </span>
                  )}
                </span>
                {o.cost > 0 ? (
                  <span className="flex shrink-0 items-center gap-1 font-semibold tabular-nums text-[#FDE68A]">
                    <span className="sr-only">Cuesta </span>
                    {o.cost}
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                  </span>
                ) : (
                  <span className="shrink-0 text-sm text-[#A9B8CB]">Gratis</span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      )}
    </Sheet>
  );
}

const SKILL = {
  gran: { text: 'Jugada perfecta', color: '#FDE68A' },
  bien: { text: 'Bien hecho', color: '#6EE7B7' },
  mal: { text: 'No ha salido bien', color: '#FDA4AF' },
};

export function Changes({ changes }: { changes: GuardianChange[] }) {
  if (changes.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {changes.map((c) => (
        <li
          key={c.text}
          className={`flex items-center gap-1 rounded-md px-2 py-1 text-sm ${c.good ? 'bg-[#06291D] text-[#A7F3D0]' : 'bg-[#300F18] text-[#FECDD3]'}`}
        >
          {c.good ? <ArrowUp className="h-3.5 w-3.5" aria-label="Bueno:" /> : <ArrowDown className="h-3.5 w-3.5" aria-label="Malo:" />}
          {c.text}
        </li>
      ))}
    </ul>
  );
}

export function TurnSheet({ turn, onContinue }: { turn: Turn; onContinue: () => void }) {
  const id = useId();
  const button = useFocus<HTMLButtonElement>(turn.title + turn.detail);
  return (
    <Sheet label={`${id}-t`} color={turn.color}>
      <div role="status">
        <p className="text-sm text-[#C3CFDD] tabular-nums">{turn.overline}</p>
        <h2 id={`${id}-t`} className="mt-1 text-2xl font-semibold leading-tight tracking-tight text-balance">
          {turn.title}
        </h2>
        {turn.skill && (
          <p className="mt-1.5 text-base font-semibold" style={{ color: SKILL[turn.skill].color }}>
            {SKILL[turn.skill].text}
          </p>
        )}
        {turn.text && <p className="mt-2.5 text-base leading-relaxed text-[#C3CFDD]">{turn.text}</p>}
        <p className="mt-2.5 text-base leading-relaxed text-[#E6ECF2]">{turn.detail}</p>
        <div className="mt-4">
          <Changes changes={turn.changes} />
        </div>
      </div>
      <button ref={button} type="button" onClick={onContinue} className={`${btnPrimary} mt-5 w-full`}>
        {turn.button ?? 'Seguir'}
      </button>
    </Sheet>
  );
}

const STANDS: Array<{ how: LastStand; label: string; hint: string }> = [
  { how: 'resistir', label: 'Confiar en ellas', hint: 'Te guardas la energía: vale puntos.' },
  { how: 'energia', label: 'Darles toda tu energía', hint: 'Te quedas a cero, pero sigues aquí.' },
  { how: 'sacrificio', label: 'Ponerte delante', hint: 'Lo das todo, y no volverás.' },
];

interface LastStandSheetProps {
  state: SimulationSnapshot;
  games: boolean;
  onFight: () => void;
  onChoose: (how: LastStand) => void;
}

/** The moment of truth: the battle is played or, for whoever prefers it, worked out. */
export function LastStandSheet({ state, games, onFight, onChoose }: LastStandSheetProps) {
  const g = state.guardian!;
  const [sums, setSums] = useState(!games);
  const defence = Math.floor(assess(state).defence);
  const threat = THREATS[g.threat];
  const title = useFocus<HTMLHeadingElement>('final');
  const need = Math.round(g.need);
  return (
    <Sheet label="final-t" color={threat.color}>
      <p className="text-sm tabular-nums text-[#C3CFDD]">Año {formatYear(state.year)}</p>
      <h2 ref={title} tabIndex={-1} id="final-t" className="mt-1 text-3xl font-semibold leading-tight tracking-tight outline-none">
        {threat.name} ya está aquí
      </h2>
      <p className="mt-2.5 text-base leading-relaxed text-[#DCE4EE]">
        {sums ? (
          <>
            Hace falta una defensa de <strong>{need}</strong>. Todo lo que has hecho en estos siglos se decide ahora.
          </>
        ) : (
          <>
            Han reunido una defensa de <strong>{defence}</strong>, y hacían falta <strong>{need}</strong>. {battleOutlook(defence / need)}
          </>
        )}
      </p>
      {!sums && (
        <div className="mt-5 grid gap-2">
          <button type="button" onClick={onFight} className={`${btnPrimary} min-h-12 text-lg`}>
            <Gamepad2 className="h-5 w-5" aria-hidden="true" />
            Luchar a su lado
          </button>
          <button type="button" onClick={() => setSums(true)} className="min-h-9 cursor-pointer text-sm text-[#7DE9FF] underline underline-offset-4">
            Prefiero que lo decidan los números
          </button>
        </div>
      )}
      {sums && <ol className="mt-5 grid gap-2">
        {STANDS.map((s) => {
          const value = Math.floor(lastStandValue(state, s.how));
          const enough = value >= need;
          return (
            <li key={s.how}>
              <button
                type="button"
                onClick={() => onChoose(s.how)}
                className={`flex w-full items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors cursor-pointer ${
                  enough ? 'border-[#34D399]/70 bg-[#06291D]/80 hover:bg-[#0B3B2A]' : 'border-white/15 bg-[#141B29]/85 hover:bg-[#26324A]'
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{s.label}</span>
                  <span className="mt-0.5 block text-sm text-[#B8C6D8]">{s.hint}</span>
                </span>
                <span className="shrink-0 text-right">
                  <strong className="block text-xl tabular-nums">{value}</strong>
                  <span className={`flex items-center gap-1 text-sm ${enough ? 'text-[#6EE7B7]' : 'text-[#FDA4AF]'}`}>
                    {enough && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    {enough ? 'Basta' : `Faltan ${need - value}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>}
    </Sheet>
  );
}
