import { useState } from 'react';
import { Activity, CircleDot, Crosshair, Infinity as Endless, PlaneLanding, Radio, Rocket, Shield, Sparkles, Star, Sun, Target, type LucideIcon } from 'lucide-react';
import { GAMES } from '../games/kit';
import { ARCADE_KINDS, ARCADE_LEVELS, readArcade, type ArcadeLevel } from '../ui/arcade';
import { btnPrimary, btnToggle, Dialog } from '../ui/controls';
import type { GameKind } from '../types/simulation';

const ICONS: Record<GameKind, LucideIcon> = {
  escudo: Shield,
  sintonia: Radio,
  vuelo: Rocket,
  constelacion: Sparkles,
  honda: CircleDot,
  aterrizaje: PlaneLanding,
  cupula: Target,
  caza: Crosshair,
  espejos: Sun,
  latido: Activity,
};

interface ArcadeDialogProps {
  /** How the last endless run ended, if one has just ended. */
  ended?: { n: number; record: boolean };
  level: ArcadeLevel;
  onLevel: (level: ArcadeLevel) => void;
  onPlay: (kind: GameKind) => void;
  onRun: () => void;
  onClose: () => void;
}

/** Every minigame, one click away. */
export function ArcadeDialog({ ended, level, onLevel, onPlay, onRun, onClose }: ArcadeDialogProps) {
  const [record] = useState(readArcade);
  const perfect = ARCADE_KINDS.filter((k) => record.marks[k]?.[level] === 'gran').length;
  return (
    <Dialog title="Sala de juegos" subtitle="Juega a lo que quieras. Aquí no está en peligro ningún planeta." onClose={onClose} className="max-w-3xl">
      <div className="space-y-6">
        <section aria-labelledby="sin-fin" className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border border-[#FFD76B]/35 bg-[#1A1608]/70 px-4 py-4">
          <div className="min-w-0 flex-1 basis-64">
            <h3 id="sin-fin" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Endless className="h-5 w-5 text-[#FFD76B]" aria-hidden="true" />
              Cadena sin fin
            </h3>
            <p className="mt-0.5 text-sm text-[#D5DEE9]">Un juego detrás de otro, cada vez más difíciles. Al primer fallo, se acabó.</p>
            {ended ? (
              <p role="status" className="mt-1 text-base font-semibold text-[#FFD76B]">
                {ended.n === 0 ? 'Esta vez no ha salido ni el primero.' : `Has encadenado ${ended.n}.`}
                {ended.record && ended.n > 0 ? ' ¡Tu mejor cadena!' : record.run > 0 ? ` Tu récord es ${record.run}.` : ''}
              </p>
            ) : (
              record.run > 0 && <p className="mt-1 text-sm text-[#FFD76B]">Tu récord: {record.run} seguidos.</p>
            )}
          </div>
          <button type="button" data-autofocus onClick={onRun} className={btnPrimary}>
            {ended ? 'Otra vez' : 'Empezar'}
          </button>
        </section>

        <section aria-labelledby="sueltos">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 id="sueltos" className="text-lg font-semibold tracking-tight">
              Uno a uno
            </h3>
            <div role="group" aria-label="Dificultad" className="flex flex-wrap gap-1.5">
              {ARCADE_LEVELS.map((l) => (
                <button key={l.id} type="button" aria-pressed={level === l.id} onClick={() => onLevel(l.id)} className={btnToggle(level === l.id)}>
                  {l.name}
                </button>
              ))}
            </div>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {ARCADE_KINDS.map((kind) => {
              const Icon = ICONS[kind];
              const mark = record.marks[kind]?.[level];
              return (
                <li key={kind}>
                  <button
                    type="button"
                    onClick={() => onPlay(kind)}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/[0.035] px-4 py-3 text-left transition-colors hover:border-white/25 hover:bg-white/[0.08]"
                  >
                    <Icon className="h-6 w-6 shrink-0 text-[#7DE9FF]" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{GAMES[kind].name}</span>
                      <span className={`block text-sm ${mark === 'gran' ? 'text-[#FDE68A]' : mark ? 'text-[#6EE7B7]' : 'text-[#A9B8CB]'}`}>
                        {mark === 'gran' ? 'Perfecto' : mark ? 'Conseguido' : 'Sin conseguir'}
                      </span>
                    </span>
                    {mark === 'gran' && <Star className="h-5 w-5 shrink-0 fill-[#FFD76B] text-[#FFD76B]" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-sm text-[#A9B8CB]">
            {perfect === ARCADE_KINDS.length ? 'Los diez, perfectos. No te queda nada por demostrar aquí.' : `${perfect} de ${ARCADE_KINDS.length} perfectos en esta dificultad.`}
          </p>
        </section>
      </div>
    </Dialog>
  );
}
