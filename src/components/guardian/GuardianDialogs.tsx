import { useState } from 'react';
import { BookOpen, Film, Gamepad2, RotateCcw } from 'lucide-react';
import { DIFFICULTIES } from '../../sim/guardian';
import { THREATS } from '../../sim/guardianCards';
import { btnPrimary, btnSecondary, Dialog } from '../../ui/controls';
import { formatYear } from '../../ui/glossary';
import type { GuardianBest } from '../../ui/collection';
import type { Difficulty, SimulationSnapshot } from '../../types/simulation';

const points = (n: number) => n.toLocaleString('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);

const RULES = [
  ['Algo viene', 'Dentro de tres mil años llegará, y hoy no están preparadas. Tu meta es que su defensa baste cuando llegue.'],
  ['Juegas tú', 'Proteger, pilotar, sintonizar: muchas cosas dependen de tus manos. Y la batalla final la luchas tú, más fácil cuanto mejor las hayas preparado.'],
  ['Tú decides', 'El tiempo corre solo y se para cuando pasa algo. Ninguna salida es perfecta, y algunas vuelven siglos después.'],
  ['Tu energía es poca', 'Con ella ayudas y usas tus cinco poderes. Se recupera despacio, y una jugada perfecta te la devuelve.'],
  ['Que no se note', 'Cada vez que ayudas, sospechan. Si te descubren, pueden adorarte, aliarse contigo o darte caza.'],
];

interface PlayDialogProps {
  /** A game going on: the dialog then works as a reminder of the rules. */
  playing: boolean;
  best: GuardianBest | undefined;
  onStart: (difficulty: Difficulty) => void;
  onLeave: () => void;
  onArcade: () => void;
  onClose: () => void;
}

export function PlayDialog({ playing, best, onStart, onLeave, onArcade, onClose }: PlayDialogProps) {
  const [difficulty, setDifficulty] = useState<Difficulty>(best ? best.difficulty : 'tranquila');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  return (
    <Dialog
      title={playing ? 'Cómo se juega' : 'Modo guardián'}
      subtitle={playing ? undefined : 'Una partida dura entre 15 y 25 minutos'}
      onClose={onClose}
      className="max-w-2xl"
      footer={
        playing ? (
          leaving ? (
            <>
              <span role="alert" className="mr-auto self-center text-sm">
                Se acabará la partida, y el universo seguirá en modo libre.
              </span>
              <button type="button" onClick={onLeave} className={btnSecondary}>
                Dejarla
              </button>
              <button type="button" autoFocus onClick={onClose} className={btnPrimary}>
                Seguir jugando
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setLeaving(true)} className={btnSecondary}>
                Dejar la partida
              </button>
              <button type="button" data-autofocus onClick={onClose} className={btnPrimary}>
                Seguir jugando
              </button>
            </>
          )
        ) : (
          <>
            <button type="button" onClick={onArcade} className={`${btnSecondary} mr-auto`}>
              <Gamepad2 className="h-4 w-4 text-[#7DE9FF]" aria-hidden="true" />
              Sala de juegos
            </button>
            <button type="button" onClick={onClose} className={btnSecondary}>
              Ahora no
            </button>
            <button
              type="button"
              data-autofocus
              disabled={busy}
              onClick={() => {
                setBusy(true);
                onStart(difficulty);
              }}
              className={btnPrimary}
            >
              Empezar
            </button>
          </>
        )
      }
    >
      {!playing && (
        <p className="mb-5 text-lg leading-relaxed">
          Cuidas de tres civilizaciones que no saben que existes y que no se soportan. Algo viene a por ellas, y solo juntas podrán pararlo.
        </p>
      )}
      <ul className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {RULES.map(([title, text]) => (
          <li key={title}>
            <h3 className="font-semibold">{title}</h3>
            <p className="text-sm leading-relaxed text-[#C3CFDD]">{text}</p>
          </li>
        ))}
      </ul>
      {!playing && (
        <>
          <fieldset className="mt-7">
            <legend className="text-base font-semibold">Dificultad</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => (
                <label
                  key={d}
                  className={`relative cursor-pointer rounded-xl border p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#00E5FF] ${
                    difficulty === d ? 'border-[#00E5FF] bg-[#0D2A38]' : 'border-white/15 bg-[#0B101A] hover:bg-[#162235]'
                  }`}
                >
                  <input type="radio" name="dificultad" checked={difficulty === d} onChange={() => setDifficulty(d)} className="sr-only" />
                  <span className="block font-semibold">{DIFFICULTIES[d].name}</span>
                  <span className="block text-sm text-[#B8C6D8]">{DIFFICULTIES[d].what}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="mt-4 text-sm text-[#B8C6D8]">
            {best
              ? `Tu mejor partida: ${points(best.score)} puntos, ${best.rank.toLowerCase()}. `
              : ''}
            El universo que tienes ahora quedará en «Partidas guardadas».
          </p>
        </>
      )}
    </Dialog>
  );
}

interface EndDialogProps {
  state: SimulationSnapshot;
  best: GuardianBest | undefined;
  record: boolean;
  onAgain: () => void;
  onBook: () => void;
  onSeeEnding: () => void;
  onStay: () => void;
}

export function EndDialog({ state, best, record, onAgain, onBook, onSeeEnding, onStay }: EndDialogProps) {
  const g = state.guardian!;
  const r = g.result!;
  const threat = THREATS[g.threat];
  const names = r.survivors.map((id) => state.civilizations[id].shortName);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0];
  const story = r.won
    ? r.how === 'sacrificio'
      ? `${threat.name} se deshizo, y tú con ella. En los tres cielos hay una estrella nueva, y nadie discute de quién es.`.replace('con ella', g.threat === 'marea' ? 'con ella' : 'con él')
      : `${threat.name} se deshizo contra algo que no esperaba: que se ayudaran.`
    : names.length > 0
      ? `No bastó. ${list} ${names.length === 1 ? 'consiguió' : 'consiguieron'} esconderse, y algún día ${names.length === 1 ? 'contará' : 'contarán'} lo que pasó.`
      : 'No bastó. Durante un tiempo, las radios siguieron hablando solas.';
  const turning = g.deeds.filter((d) => d.choice).slice(-7);

  return (
    <Dialog
      title={r.won ? 'Las has salvado' : 'No ha podido ser'}
      subtitle={`${threat.name}, dificultad ${DIFFICULTIES[g.difficulty].name.toLowerCase()}`}
      onClose={onStay}
      className="max-w-2xl"
      footer={
        <>
          <button type="button" onClick={onStay} className={btnSecondary}>
            {r.survivors.length > 0 ? 'Seguir en este universo' : 'Mirar lo que queda'}
          </button>
          <button type="button" onClick={onSeeEnding} className={btnSecondary}>
            <Film className="h-4 w-4" aria-hidden="true" />
            Volver a ver el final
          </button>
          <button type="button" onClick={onBook} className={btnSecondary}>
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            Leer su historia
          </button>
          <button type="button" data-autofocus onClick={onAgain} className={btnPrimary}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Jugar otra vez
          </button>
        </>
      }
    >
      <p className="text-lg leading-relaxed">{story}</p>
      <div className="mt-6 grid gap-x-10 gap-y-7 sm:grid-cols-2">
        <section aria-labelledby="puntos">
          <h3 id="puntos" className="text-sm text-[#A9B8CB]">
            {r.rank}
          </h3>
          <p className="text-5xl font-light tracking-tight tabular-nums">{points(r.score)}</p>
          <p className="text-sm text-[#C3CFDD]">
            {record ? 'Es tu mejor partida.' : best ? `Tu récord son ${points(best.score)}.` : ''} Defensa {r.defence} de {r.need}.
          </p>
          <dl className="mt-3 text-sm">
            {r.parts.map((p) => (
              <div key={p.label} className="flex justify-between gap-3 border-t border-white/10 py-1.5">
                <dt className="text-[#C3CFDD]">{p.label}</dt>
                <dd className="tabular-nums">{points(p.points)}</dd>
              </div>
            ))}
            {r.times !== 1 && (
              <div className="flex justify-between gap-3 border-t border-white/10 py-1.5">
                <dt className="text-[#C3CFDD]">Por la dificultad</dt>
                <dd className="tabular-nums">× {String(r.times).replace('.', ',')}</dd>
              </div>
            )}
          </dl>
        </section>
        <section aria-labelledby="decisiones">
          <h3 id="decisiones" className="text-base font-semibold">
            Lo último que decidiste
          </h3>
          {turning.length === 0 && <p className="mt-2 text-sm text-[#B8C6D8]">Nada. Solo miraste.</p>}
          <ol className="mt-2 space-y-2.5 text-sm">
            {turning.map((d) => (
              <li key={`${d.year}-${d.title}`}>
                <span className="block text-[#A9B8CB] tabular-nums">Año {formatYear(d.year)}</span>
                <span className="block">{d.title}</span>
                <span className="block text-[#C3CFDD]">{d.choice}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </Dialog>
  );
}
