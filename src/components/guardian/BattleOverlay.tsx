import { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Battle, battleOutlook, type BattleInput } from '../../games/battle';
import { sharpenSky } from '../../render/deepSky';
import { buildBattleScene } from '../../render/scenes/battleScene';
import type { FleetLook } from '../../render/scenes/fleets';
import { isSoftwareGl } from '../../render/softwareGl';
import { SceneLoading } from '../SceneLoading';
import { createStudio } from '../../render/studio';
import { btnPrimary, btnSecondary } from '../../ui/controls';
import { sound } from '../../ui/sound';
import type { BattleResult, ThreatId } from '../../types/simulation';

interface BattleOverlayProps {
  threat: ThreatId;
  name: string;
  color: string;
  /** One for each civilization that is left. */
  fleets: FleetLook[];
  /** How ready they are: 1 is just enough. */
  ratio: number;
  pulses: number;
  /** From the difficulty: -1, 0 or 1. */
  edge: number;
  reduceMotion: boolean;
  onEnd: (result: BattleResult) => void;
}

interface Bars {
  enemy: number;
  fleet: number;
  pulses: number;
  ready: boolean;
}

function Bar({ label, value, color, align }: { label: string; value: number; color: string; align?: 'right' }) {
  return (
    <div className="w-full" role="img" aria-label={`${label}: ${Math.round(value * 100)} por ciento`}>
      <p className={`text-sm font-semibold ${align === 'right' ? 'text-right' : ''}`}>{label}</p>
      <div className="mt-1 h-3 overflow-hidden rounded-full border border-white/20 bg-black/60">
        <div className="h-full rounded-full transition-[width] duration-200" style={{ width: `${Math.max(0, value) * 100}%`, backgroundColor: color }} />
      </div>
    </div>
  );
}

export function BattleOverlay({ threat, name, color, fleets, ratio, pulses, edge, reduceMotion, onEnd }: BattleOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const battleRef = useRef<Battle | null>(null);
  const pulseRef = useRef(false);
  const [phase, setPhase] = useState<'listo' | 'jugando' | 'ultimo' | 'fin'>('listo');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [bars, setBars] = useState<Bars>({ enemy: 1, fleet: 1, pulses, ready: true });
  const [shout, setShout] = useState('');
  const [ready, setReady] = useState(false);
  const endRef = useRef(onEnd);
  endRef.current = onEnd;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const battle = new Battle(ratio, pulses, edge);
    battleRef.current = battle;
    const studio = createStudio(host, { accent: fleets[0]?.color ?? 0x00e5ff, fov: 48, exposure: 1, bloom: 0.34, shadowArea: 24, simple: isSoftwareGl() });
    const view = buildBattleScene(studio, threat, color, fleets, reduceMotion);
    sharpenSky(studio);

    const keys = new Set<string>();
    const input: BattleInput = { at: null, dx: 0, dy: 0, pulse: false };
    const point = (e: PointerEvent) => {
      const box = host.getBoundingClientRect();
      // A finger would cover the light, so it goes a little above
      const lift = e.pointerType === 'touch' ? 56 : 0;
      input.at = view.toBoard(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - lift - box.top) / box.height) * 2);
    };
    const onDown = (e: PointerEvent) => {
      point(e);
      if (e.pointerType === 'mouse') pulseRef.current = true;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'jugando') return;
      if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
      if (e.key === ' ' && !e.repeat) pulseRef.current = true;
      if (e.key.startsWith('Arrow')) {
        keys.add(e.key);
        input.at = null;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key);
    const clear = () => keys.clear();
    host.addEventListener('pointermove', point);
    host.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clear);

    let clock = 0;
    let told = 0;
    let after = 0;
    let shoutUntil = 0;
    let sent = false;
    const say = (text: string, seconds = 1.6) => {
      setShout(text);
      shoutUntil = clock + seconds;
    };
    studio.onFrame = (raw) => {
      const dt = Math.min(0.05, raw);
      clock += dt;
      battle.events = [];
      if (phaseRef.current === 'jugando') {
        input.dx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0);
        input.dy = (keys.has('ArrowUp') ? 1 : 0) - (keys.has('ArrowDown') ? 1 : 0);
        input.pulse = pulseRef.current;
        pulseRef.current = false;
        battle.step(dt, input);
      }
      view.update(battle, clock, dt);
      for (const e of battle.events) {
        if (e.kind === 'parado') sound.note(70 + (battle.stopped % 9) * 2);
        else if (e.kind === 'herida') sound.play('fallo');
        else if (e.kind === 'golpe') {
          sound.play('escudo', 0.9);
          say('¡Le ha dolido!', 1.1);
        } else if (e.kind === 'abre') say('¡Ahí! Toca el rombo', 1.8);
        else if (e.kind === 'furia') {
          sound.play('impacto', 0.8);
          say(`${name} se enfurece`, 1.8);
        } else if (e.kind === 'pulso') sound.play('escudo');
        else if (e.kind === 'ultimo') {
          setPhase('ultimo');
          setShout('');
        } else if (e.kind === 'gana' || e.kind === 'pierde') setPhase('fin');
      }
      if (shoutUntil && clock > shoutUntil) {
        shoutUntil = 0;
        setShout('');
      }
      if (clock - told > 0.1) {
        told = clock;
        setBars({ enemy: battle.enemy, fleet: battle.fleet, pulses: battle.pulses, ready: battle.rest === 0 });
      }
      if (battle.over) {
        after += dt;
        if (after > 1.5 && !sent) {
          sent = true;
          endRef.current({
            won: battle.over === 'gana',
            enemy: Math.max(0, battle.enemy),
            fleet: Math.max(0, battle.fleet),
            pulsesLeft: battle.pulses,
            usedPulses: battle.usedPulses,
            sacrificed: battle.sacrificed,
          });
        }
      }
    };
    studio.startWhenReady(
      () => view.update(battle, 0, 0.001),
      () => setReady(true)
    );
    return () => {
      host.removeEventListener('pointermove', point);
      host.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
      view.dispose();
      studio.dispose();
    };
    // A battle is fought once, with what there was when it began
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const decide = (stand: boolean) => {
    battleRef.current?.decide(stand);
    if (stand) sound.play('etapa');
    setPhase(stand ? 'jugando' : 'fin');
  };

  return (
    <section aria-label="La batalla final" className="absolute inset-0 z-40 select-none bg-[#020408]">
      <div ref={hostRef} className={`absolute inset-0 touch-none ${phase === 'jugando' ? 'cursor-none' : ''}`} />
      {!ready && phase !== 'listo' && <SceneLoading />}

      <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/75 to-transparent px-5 pt-3 pb-8">
        <div className="mx-auto max-w-xl">
          <Bar label={name} value={bars.enemy} color={color} />
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-5 pt-10 pb-4">
        <div className="mx-auto flex max-w-xl items-end gap-4">
          <Bar label="Flotas" value={bars.fleet} color={bars.fleet > 0.35 ? '#34D399' : '#FB7185'} />
          <button
            type="button"
            disabled={phase !== 'jugando' || bars.pulses === 0 || !bars.ready}
            onClick={() => (pulseRef.current = true)}
            className="pointer-events-auto flex min-h-12 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[#FDE68A]/60 bg-[#2A2410]/90 px-4 font-semibold disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Sparkles className="h-5 w-5 text-[#FDE68A]" aria-hidden="true" />
            Pulso
            <span className="tabular-nums">{bars.pulses}</span>
          </button>
        </div>
      </div>

      <p role="status" className="pointer-events-none absolute inset-x-0 top-20 text-center text-2xl font-semibold tracking-tight drop-shadow-[0_2px_16px_rgba(0,0,0,0.9)]">
        {phase === 'jugando' ? shout : ''}
      </p>

      {phase === 'listo' && (
        <div className="absolute inset-0 flex items-end justify-center bg-black/30 p-4 sm:items-center">
          <div className="aparece w-full max-w-lg rounded-2xl border border-white/15 bg-[#080C14]/92 p-6 shadow-2xl backdrop-blur-xl">
            <h2 className="text-3xl font-semibold tracking-tight">La última batalla</h2>
            <p className="mt-2 text-base leading-relaxed text-[#DCE4EE]">{battleOutlook(ratio)}</p>
            <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#C3CFDD]">
              <li>
                <strong className="text-[#E6ECF2]">Tú eres la luz.</strong> Ponte donde se cierra cada anillo y parará el golpe.
              </li>
              <li>
                <strong className="text-[#E6ECF2]">Cuando se abra un rombo,</strong> tócalo: es lo que más daño le hace.
              </li>
              <li>
                <strong className="text-[#E6ECF2]">Tu energía son pulsos</strong> que lo limpian todo. Tienes {pulses}: haz clic, pulsa espacio o usa el botón.
              </li>
            </ul>
            <p className="mt-3 text-sm text-[#A9B8CB]">Muévete con el ratón, el dedo o las flechas.</p>
            <button type="button" autoFocus onClick={() => setPhase('jugando')} className={`${btnPrimary} mt-5 min-h-11 w-full text-base`}>
              ¡A por {threat === 'marea' ? 'ella' : 'él'}!
            </button>
          </div>
        </div>
      )}

      {phase === 'ultimo' && (
        <div className="absolute inset-0 flex items-end justify-center bg-black/50 p-4 sm:items-center">
          <div role="alertdialog" aria-labelledby="ultimo-t" className="aparece w-full max-w-md rounded-2xl border border-[#FDE68A]/50 bg-[#0B0A05]/95 p-6 text-center shadow-2xl">
            <h2 id="ultimo-t" className="text-3xl font-semibold tracking-tight">
              Las flotas han caído
            </h2>
            <p className="mt-2.5 text-base leading-relaxed text-[#E6ECF2]">Queda una cosa por hacer: ponerte delante. Aguantarás un poco más, y no volverás.</p>
            <div className="mt-5 grid gap-2">
              <button type="button" autoFocus onClick={() => decide(true)} className={`${btnPrimary} min-h-11 text-base`}>
                Ponerme delante
              </button>
              <button type="button" onClick={() => decide(false)} className={btnSecondary}>
                Dejar que acabe
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
