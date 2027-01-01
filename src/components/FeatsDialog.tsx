import { Circle, Trophy } from 'lucide-react';
import { FEATS } from '../sim/feats';
import { Dialog } from '../ui/controls';
import { readCollection } from '../ui/collection';
import { formatYear } from '../ui/glossary';

const day = new Intl.DateTimeFormat('es-ES', { dateStyle: 'medium' });

export function FeatsDialog({ onClose }: { onClose: () => void }) {
  const { got, records, guardian } = readCollection();
  const done = FEATS.filter((f) => got[f.id]).sort((a, b) => got[b.id].when - got[a.id].when);
  const left = FEATS.filter((f) => !got[f.id]);
  const years = (n: number) => `${formatYear(n)} ${n === 1 ? 'año' : 'años'}`;
  const marks = [
    { label: 'Universo más viejo', mark: records.age, show: (n: number) => `Año ${formatYear(n)}` },
    { label: 'Imperio más grande', mark: records.worlds, show: (n: number) => `${n} ${n === 1 ? 'mundo' : 'mundos'}` },
    { label: 'Paz más larga', mark: records.peace, show: years },
    { label: 'Quien más tiempo ha gobernado', mark: records.leader, show: years },
  ];

  return (
    <Dialog title="Logros y récords" subtitle="Cuentan los de todos tus universos" onClose={onClose} className="max-w-2xl">
      <section aria-labelledby="records">
        <h3 id="records" className="text-base font-semibold">
          Tus récords
        </h3>
        <dl className="mt-2 grid gap-x-8 sm:grid-cols-2">
          {marks.map((m) => (
            <div key={m.label} className="border-t border-white/10 py-2.5">
              <dt className="text-sm text-[#A9B8CB]">{m.label}</dt>
              <dd className="text-xl font-semibold tabular-nums">
                {m.mark ? m.show(m.mark.n) : 'Todavía ninguno'}
                {m.mark?.who && <span className="block text-sm font-normal text-[#C3CFDD]">{m.mark.who}</span>}
              </dd>
            </div>
          ))}
        </dl>
        {guardian && (
          <p className="border-t border-white/10 pt-2.5 text-sm text-[#C3CFDD]">
            Modo guardián: tu mejor partida son <strong>{guardian.best.score.toLocaleString('es-ES')} puntos</strong>, {guardian.best.rank.toLowerCase()}. Has
            jugado {guardian.games} {guardian.games === 1 ? 'partida' : 'partidas'}.
          </p>
        )}
      </section>

      <section aria-labelledby="conseguidos" className="mt-7">
        <h3 id="conseguidos" className="text-base font-semibold">
          Conseguidos: {done.length} de {FEATS.length}
        </h3>
        {done.length === 0 && <p className="mt-2 text-sm text-[#B8C6D8]">Aún ninguno. Deja correr el tiempo y llegarán los primeros.</p>}
        <ul className="mt-2 grid gap-x-8 sm:grid-cols-2">
          {done.map((f) => {
            const it = got[f.id];
            return (
              <li key={f.id} className="flex gap-3 border-t border-white/10 py-3">
                <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-[#FBBF24]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-semibold">{f.name}</p>
                  <p className="text-sm text-[#C3CFDD]">{f.how}</p>
                  <p className="mt-0.5 text-sm text-[#A9B8CB] tabular-nums">
                    {it.who ? `${it.who}, año ${formatYear(it.year)}` : `Año ${formatYear(it.year)}`}. Lo viste el {day.format(it.when)}.
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {left.length > 0 && (
        <section aria-labelledby="pendientes" className="mt-7">
          <h3 id="pendientes" className="text-base font-semibold">
            Por conseguir
          </h3>
          <ul className="mt-2 grid gap-x-8 sm:grid-cols-2">
            {left.map((f) => (
              <li key={f.id} className="flex gap-3 border-t border-white/10 py-3">
                <Circle className="mt-0.5 h-5 w-5 shrink-0 text-[#93A3B8]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="font-medium text-[#C3CFDD]">{f.name}</p>
                  <p className="text-sm text-[#A9B8CB]">{f.how}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Dialog>
  );
}
