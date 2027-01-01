import { useEffect, useRef, useState } from 'react';
import { Bird, Eye, EyeOff, Gem, Lightbulb, Link2, Maximize2, Shield, Sparkles, Zap } from 'lucide-react';
import { CIV_IDS } from '../../sim/constants';
import { advice, assess, powerCost, POWERS } from '../../sim/guardian';
import { areAllies, hostilityBetween, THREATS } from '../../sim/guardianCards';
import { btnIcon, btnSecondary, glass } from '../../ui/controls';
import { formatYear } from '../../ui/glossary';
import type { CivId, Civilization, PowerId, SimulationSnapshot } from '../../types/simulation';

const ICONS: Record<PowerId, typeof Eye> = {
  vision: Eye,
  calma: Bird,
  escudo: Shield,
  impulso: Lightbulb,
  riqueza: Gem,
  velo: EyeOff,
  castigo: Zap,
  puente: Link2,
};

/** The two numbers that matter: how long is left and how ready they are. */
export function ThreatStrip({ state }: { state: SimulationSnapshot }) {
  const g = state.guardian!;
  const threat = THREATS[g.threat];
  const left = Math.max(0, Math.ceil(g.arrival - state.year));
  const gone = Math.min(1, Math.max(0, (state.year - g.startYear) / (g.arrival - g.startYear)));
  const defence = Math.floor(assess(state).defence);
  const need = Math.round(g.need);
  const ready = defence >= need;
  return (
    <section
      aria-label="Estado de la partida"
      className={`${glass} pointer-events-auto w-full max-w-xl rounded-2xl px-4 py-2.5 grid grid-cols-2 gap-x-5 text-sm`}
    >
      <div>
        <p className="flex items-baseline justify-between gap-2">
          <span className="font-semibold" style={{ color: threat.color }}>
            {threat.name}
          </span>
          <span className="tabular-nums">
            {left === 0 ? 'Ya está aquí' : `en ${formatYear(left)} ${left === 1 ? 'año' : 'años'}`}
          </span>
        </p>
        <div className="mt-1.5 h-2 rounded-full bg-white/15 overflow-hidden" aria-hidden="true">
          <div className="h-full rounded-full" style={{ width: `${gone * 100}%`, backgroundColor: threat.color }} />
        </div>
      </div>
      <div>
        <p className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">Defensa</span>
          <span className="tabular-nums">
            <strong className={ready ? 'text-[#6EE7B7]' : ''}>{defence}</strong> de {need}
          </span>
        </p>
        <div className="mt-1.5 h-2 rounded-full bg-white/15 overflow-hidden" aria-hidden="true">
          <div
            className={`h-full rounded-full transition-[width] duration-700 ${ready ? 'bg-[#34D399]' : 'bg-[#E6ECF2]'}`}
            style={{ width: `${Math.min(100, (defence / need) * 100)}%` }}
          />
        </div>
      </div>
    </section>
  );
}

function Energy({ value, max }: { value: number; max: number }) {
  const whole = Math.floor(value + 1e-6);
  return (
    <div className="flex items-center gap-2" role="img" aria-label={`Energía: ${whole} de ${max}`}>
      <Sparkles className="h-4 w-4 text-[#FDE68A]" aria-hidden="true" />
      <span className="flex gap-1" aria-hidden="true">
        {Array.from({ length: max }, (_, i) => (
          <span key={i} className="h-3 w-3 overflow-hidden rounded-[4px] bg-white/15 sm:w-4">
            <span className="block h-full bg-[#FDE68A]" style={{ width: `${Math.max(0, Math.min(1, value - i)) * 100}%`, opacity: value - i >= 1 ? 1 : 0.45 }} />
          </span>
        ))}
      </span>
      <strong className="w-5 text-right text-sm tabular-nums" aria-hidden="true">
        {whole}
      </strong>
    </div>
  );
}

const PAIRS: Array<[CivId, CivId]> = [['aethel', 'kryll'], ['kryll', 'vesper'], ['aethel', 'vesper']];

interface PowerBarProps {
  state: SimulationSnapshot;
  /** While a card is open the powers wait. */
  blocked: boolean;
  /** Time waits while the person chooses. */
  onChoosing: (choosing: boolean) => void;
  onUse: (power: PowerId, a: CivId, b?: CivId) => void;
  onFit: () => void;
}

export function PowerBar({ state, blocked, onChoosing, onUse, onFit }: PowerBarProps) {
  const g = state.guardian!;
  const [open, setOpen] = useState<PowerId | null>(null);
  const firstRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);

  const choose = (power: PowerId | null) => {
    setOpen(power);
    if ((power === null) !== (open === null)) onChoosing(power !== null);
  };
  useEffect(() => {
    if (blocked) setOpen(null);
  }, [blocked]);
  useEffect(() => {
    if (open) firstRef.current?.focus();
  }, [open]);

  const def = open && POWERS[open];
  const civs = state.civilizations;
  const energy = Math.floor(g.energy + 1e-6);
  const targets: Array<{ a: CivId; b?: CivId; label: string; note: string }> = !def
    ? []
    : def.pair
      ? PAIRS.filter(([a, b]) => !civs[a].defeated && !civs[b].defeated).map(([a, b]) => ({
          a,
          b,
          label: `${civs[a].shortName} y ${civs[b].shortName}`,
          note: relation(civs[a], civs[b]).text,
        }))
      : CIV_IDS.filter((id) => !civs[id].defeated).map((id) => ({
          a: id,
          label: civs[id].shortName,
          note:
            open === 'velo'
              ? `Sospecha ${Math.round(g.exposure[id] * 100)} %`
              : open === 'vision'
                ? `Preparación ${Math.round(g.will[id] * 100)} %`
                : g.shields[id] && open === 'escudo'
                  ? 'Ya tiene uno'
                  : `${civs[id].inhabitedSystemIds.length} mundos`,
        }));

  return (
    <div
      className="flex w-full max-w-2xl flex-col items-center gap-2 px-3"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          e.preventDefault();
          choose(null);
          openerRef.current?.focus();
        }
      }}
    >
      {open && def && (
        <section aria-label={`Usar ${def.name}`} className={`${glass} aparece pointer-events-auto w-full max-w-md rounded-2xl p-4`}>
          <p className="font-semibold">
            {def.name}: {def.pair ? '¿entre quiénes?' : '¿en quién?'}
          </p>
          <p className="mt-0.5 text-sm text-[#C3CFDD]">{def.what}</p>
          <div className="mt-3 grid gap-2">
            {targets.map((t, i) => {
              const cost = powerCost(g, open, t.a);
              const short = cost - energy;
              return (
                <button
                  key={t.label}
                  ref={i === 0 ? firstRef : undefined}
                  type="button"
                  disabled={short > 0}
                  onClick={() => {
                    setOpen(null);
                    onUse(open, t.a, t.b);
                  }}
                  className={`${btnSecondary} justify-between`}
                >
                  <span className="flex items-center gap-2">
                    {[t.a, ...(t.b ? [t.b] : [])].map((id) => (
                      <span key={id} className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: civs[id].color }} aria-hidden="true" />
                    ))}
                    {t.label}
                  </span>
                  <span className="text-[#B8C6D8]">{short > 0 ? `Te faltan ${short}` : t.note}</span>
                </button>
              );
            })}
            <button type="button" onClick={() => choose(null)} className={btnSecondary}>
              Cancelar
            </button>
          </div>
        </section>
      )}

      <div className={`${glass} pointer-events-auto rounded-2xl p-2.5 ${blocked ? '' : 'w-full'}`}>
        <div className={`${blocked ? '' : 'mb-2'} flex items-center justify-between gap-3 px-1`}>
          <Energy value={g.energy} max={g.maxEnergy} />
          <button type="button" onClick={onFit} aria-label="Ver todo el universo" title="Ver todo" className={btnIcon}>
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div role="group" aria-label="Tus poderes" hidden={blocked} className="grid grid-cols-5 gap-1.5 [&[hidden]]:hidden">
          {g.powers.map((p) => {
            const Icon = ICONS[p];
            const { name, what, cost } = POWERS[p];
            const short = cost > energy;
            return (
              <button
                key={p}
                type="button"
                title={what}
                aria-expanded={open === p}
                disabled={blocked || short}
                onClick={(e) => {
                  openerRef.current = e.currentTarget;
                  choose(open === p ? null : p);
                }}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-xs transition-colors sm:text-sm ${
                  open === p ? 'border-[#FDE68A] bg-[#2A2410]' : 'border-white/15 bg-[#141B29]/85 hover:border-white/30 hover:bg-[#26324A]'
                } cursor-pointer disabled:cursor-not-allowed disabled:opacity-45`}
              >
                <Icon className="h-5 w-5 text-[#FDE68A]" aria-hidden="true" />
                <span className="leading-tight">{name}</span>
                <span className="tabular-nums leading-none text-[#C3CFDD]">
                  <span className="sr-only">Cuesta </span>
                  {cost}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function relation(a: Civilization, b: Civilization): { text: string; color: string } {
  if (areAllies(a, b)) return { text: 'Aliadas', color: '#6EE7B7' };
  const h = hostilityBetween(a, b);
  if (h < 0.33) return { text: 'Se llevan bien', color: '#A7F3D0' };
  if (h < 0.5) return { text: 'Se vigilan', color: '#FDE68A' };
  if (h < 0.68) return { text: 'Se llevan mal', color: '#FDBA74' };
  return { text: 'Se odian', color: '#FDA4AF' };
}

function Meter({ label, value, color, danger }: { label: string; value: number; color: string; danger?: boolean }) {
  const shown = Math.round(Math.min(1, value) * 100);
  return (
    <div className="grid grid-cols-[6.5rem_1fr_2.6rem] items-center gap-2">
      <span className="text-[#B8C6D8]">{label}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
        <span className="block h-full rounded-full transition-[width] duration-700" style={{ width: `${shown}%`, backgroundColor: danger && shown >= 46 ? '#FB7185' : color }} />
      </span>
      <span className={`text-right tabular-nums ${danger && shown >= 46 ? 'text-[#FDA4AF]' : ''}`}>{shown}%</span>
    </div>
  );
}

const STANCE = {
  culto: { text: 'Te adora: te da energía', color: '#FDE68A' },
  caza: { text: 'Te caza: te quita energía', color: '#FDA4AF' },
  pacto: { text: 'Lucha a tu lado', color: '#6EE7B7' },
};

function faith(trust: number): string {
  if (trust > 0.5) return 'Te quiere';
  if (trust > 0.12) return 'Confía en ti';
  if (trust < -0.5) return 'Te teme';
  if (trust < -0.12) return 'No se fía de ti';
  return 'Le das igual';
}

/** Everything the two big numbers are made of. */
export function GuardianPanel({ state }: { state: SimulationSnapshot }) {
  const g = state.guardian!;
  const threat = THREATS[g.threat];
  const now = assess(state);
  const civs = state.civilizations;
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="text-base font-semibold leading-snug">{advice(state)}</p>
        <p className="mt-1 text-[#B8C6D8]">
          {threat.what} {threat.tip}
        </p>
      </div>
      {CIV_IDS.map((id) => {
        const c = civs[id];
        const stance = g.stance[id];
        return (
          <section key={id} aria-label={c.shortName} className="rounded-xl bg-white/[0.04] p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="min-w-0 text-xl font-semibold tracking-tight [overflow-wrap:anywhere]" style={{ color: c.color }}>
                {c.shortName}
              </h3>
              {c.defeated ? (
                <span className="text-[#FDA4AF]">Ha desaparecido</span>
              ) : (
                <span className="tabular-nums text-[#C3CFDD]">Aporta {Math.round(now.civs[id].gives)}</span>
              )}
            </div>
            {!c.defeated && (
              <div className="mt-2 space-y-1.5">
                <Meter label="Fuerza" value={now.civs[id].strength} color={c.color} />
                <Meter label="Preparación" value={g.will[id]} color={c.color} />
                <Meter label="Sospecha" value={g.exposure[id]} color="#93A3B8" danger />
                <p className="pt-0.5 text-[#C3CFDD]">
                  {stance ? <span style={{ color: STANCE[stance].color }}>{STANCE[stance].text}</span> : faith(state.observer?.trust[id] ?? 0)}
                  {g.shields[id] && '. Tiene tu escudo'}
                  {g.ark === id && '. Tiene un arca'}
                </p>
              </div>
            )}
          </section>
        );
      })}
      <section aria-labelledby="entre-ellas" className="rounded-xl bg-white/[0.04] p-3">
        <h3 id="entre-ellas" className="font-semibold">
          Entre ellas
        </h3>
        <ul className="mt-1.5 space-y-1">
          {PAIRS.filter(([a, b]) => !civs[a].defeated && !civs[b].defeated).map(([a, b]) => {
            const r = relation(civs[a], civs[b]);
            return (
              <li key={a + b} className="flex justify-between gap-3">
                <span>
                  {civs[a].shortName} y {civs[b].shortName}
                </span>
                <span style={{ color: r.color }}>{r.text}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
