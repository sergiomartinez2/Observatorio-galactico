import { useState } from 'react';
import { Check, Dices, Flag, Flame, Gamepad2, Star, WandSparkles, X } from 'lucide-react';
import { challengeProgress, offerChallenges, rankOf } from '../sim/challenges';
import { localize } from '../sim/identity';
import { btnIcon, btnPrimary, btnSecondary, Dialog, glass } from '../ui/controls';
import { formatYear, yearsText } from '../ui/glossary';
import type { Challenge, SimulationSnapshot } from '../types/simulation';

export function Stars({ n, of = 3 }: { n: number; of?: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}>
      {Array.from({ length: of }, (_, i) => (
        <Star key={i} className={`h-4 w-4 ${i < n ? 'fill-[#FFD76B] text-[#FFD76B]' : 'text-white/25'}`} aria-hidden="true" />
      ))}
    </span>
  );
}

/** What is being attempted, over the map: how it goes, how long is left and what can still be done. */
export function ChallengeStrip({ state, onEarn, onLeave }: { state: SimulationSnapshot; onEarn?: () => void; onLeave: () => void }) {
  const [sure, setSure] = useState(false);
  const c = state.challenge!;
  const { done, text } = challengeProgress(state, c);
  const left = Math.max(0, Math.ceil(c.deadline - state.year));
  const time = Math.min(1, Math.max(0, (c.deadline - state.year) / (c.deadline - c.startYear)));
  const short = time < 0.25;
  return (
    <section aria-label="Tu reto" className={`${glass} aparece pointer-events-auto w-full max-w-xl rounded-2xl px-4 py-2.5 text-sm`}>
      <div className="flex items-start justify-between gap-3">
        <p className="flex min-w-0 items-start gap-2 pt-1 text-base font-semibold leading-snug">
          <Flag className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD76B]" aria-hidden="true" />
          <span className="min-w-0">{localize(c.title)}</span>
        </p>
        {sure ? (
          <span className="flex shrink-0 gap-2">
            <button type="button" onClick={onLeave} className={btnSecondary}>
              Rendirme
            </button>
            <button type="button" onClick={() => setSure(false)} className={btnSecondary}>
              Seguir
            </button>
          </span>
        ) : (
          <button type="button" onClick={() => setSure(true)} aria-label="Dejar el reto" title="Dejar el reto" className={btnIcon}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="mt-1.5 grid grid-cols-2 gap-x-5">
        <div>
          <p className="flex items-baseline justify-between gap-2">
            <span className="truncate">{text}</span>
          </p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
            <div className="h-full rounded-full bg-[#34D399] transition-[width] duration-700" style={{ width: `${Math.max(2, done * 100)}%` }} />
          </div>
        </div>
        <div>
          <p className={`tabular-nums ${short ? 'text-[#FDA4AF]' : ''}`}>{left === 0 ? 'Se acabó el tiempo' : `${left === 1 ? 'Queda' : 'Quedan'} ${yearsText(left)}`}</p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
            <div className={`h-full rounded-full ${short ? 'bg-[#FB7185]' : 'bg-[#E6ECF2]'}`} style={{ width: `${time * 100}%` }} />
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-[#C3CFDD]">
        <p className="flex items-center gap-1.5">
          <WandSparkles className="h-4 w-4 shrink-0 text-[#7DE9FF]" aria-hidden="true" />
          {c.moves === 0 ? 'Ya no puedes intervenir más.' : `Puedes intervenir ${c.moves === 1 ? 'una vez más' : `${c.moves} veces más`}.`}
        </p>
        {c.moves === 0 && !c.earned && onEarn && (
          <button type="button" onClick={onEarn} className={btnSecondary}>
            <Gamepad2 className="h-4 w-4 text-[#FFD76B]" aria-hidden="true" />
            Ganar otra jugando
          </button>
        )}
      </div>
    </section>
  );
}

interface ChallengesDialogProps {
  state: SimulationSnapshot;
  onTake: (challenge: Challenge) => void;
  onClose: () => void;
}

/** Three things worth trying in the universe as it is now. */
export function ChallengesDialog({ state, onTake, onClose }: ChallengesDialogProps) {
  const [offers, setOffers] = useState(() => offerChallenges(state));
  const record = state.challenges;
  const stars = record?.stars ?? 0;
  const rank = rankOf(stars);
  const streak = record?.streak ?? 0;
  return (
    <Dialog
      title="Retos"
      subtitle="Consigue algo antes de una fecha, interviniendo solo unas pocas veces."
      onClose={onClose}
      className="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-xl bg-white/[0.05] px-4 py-3">
          <div>
            <p className="text-lg font-semibold tracking-tight">{rank.name}</p>
            <p className="text-sm text-[#C3CFDD]">
              {rank.next ? `Te ${rank.next.missing === 1 ? 'falta 1 estrella' : `faltan ${rank.next.missing} estrellas`} para «${rank.next.name}».` : 'No hay nada más alto.'}
            </p>
          </div>
          <dl className="flex gap-6 text-sm">
            <div>
              <dt className="text-[#A9B8CB]">Estrellas</dt>
              <dd className="flex items-center gap-1 text-lg font-semibold tabular-nums">
                <Star className="h-4 w-4 fill-[#FFD76B] text-[#FFD76B]" aria-hidden="true" />
                {stars}
              </dd>
            </div>
            <div>
              <dt className="text-[#A9B8CB]">Seguidos</dt>
              <dd className="flex items-center gap-1 text-lg font-semibold tabular-nums">
                <Flame className={`h-4 w-4 ${streak >= 2 ? 'text-[#FB923C]' : 'text-white/40'}`} aria-hidden="true" />
                {streak}
              </dd>
            </div>
          </dl>
        </div>
        {streak >= 2 && <p className="text-sm text-[#FDE68A]">Estás en racha: el próximo vale una estrella más.</p>}

        {offers.length === 0 ? (
          <p className="text-base">Ahora mismo no hay nada que merezca un reto. Deja pasar unos siglos y vuelve a mirar.</p>
        ) : (
          <ul className="space-y-3">
            {offers.map((c, i) => (
              <li key={c.id} className="rounded-xl border border-white/10 bg-white/[0.035] p-4">
                <div className="flex items-start justify-between gap-4">
                  <h3 className="text-lg font-semibold leading-snug tracking-tight">{localize(c.title)}</h3>
                  <span className="pt-1">
                    <Stars n={c.stars} />
                  </span>
                </div>
                <p className="mt-1 text-[#D5DEE9]">{localize(c.text)}</p>
                <p className="mt-2 text-sm text-[#A9B8CB]">{localize(c.tip)}</p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm tabular-nums">
                    {yearsText(Math.round(c.deadline - c.startYear))} y {c.moves} intervenciones
                  </p>
                  <button type="button" data-autofocus={i === 0 ? '' : undefined} onClick={() => onTake(c)} className={btnPrimary}>
                    Aceptar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={() => setOffers(offerChallenges(state))} className={btnSecondary}>
          <Dices className="h-4 w-4" aria-hidden="true" />
          Ver otros
        </button>

        {record && record.log.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm text-[#C3CFDD]">
              Los que ya has intentado ({record.won} {record.won === 1 ? 'conseguido' : 'conseguidos'}, {record.lost} {record.lost === 1 ? 'perdido' : 'perdidos'})
            </summary>
            <ul className="mt-2 space-y-1.5 text-sm">
              {record.log.map((l) => (
                <li key={`${l.year}-${l.title}`} className="flex items-start gap-2">
                  {l.won ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#6EE7B7]" aria-label="Conseguido" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-[#FDA4AF]" aria-label="Perdido" />}
                  <span>
                    {localize(l.title)}
                    <span className="text-[#A9B8CB]">, año {formatYear(l.year)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Dialog>
  );
}
