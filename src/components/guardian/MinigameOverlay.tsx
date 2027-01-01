import { useEffect, useRef, useState } from 'react';
import { Color } from 'three';
import { Dices, Heart } from 'lucide-react';
import { GAMES, makeView, type Cue, type Input, type Minigame, type Status } from '../../games/kit';
import { PLAYS } from '../../render/games';
import { Stage } from '../../render/games/stage';
import type { Style } from '../../render/models/materials';
import { isSoftwareGl } from '../../render/softwareGl';
import { createStudio } from '../../render/studio';
import { SceneLoading } from '../SceneLoading';
import { btnPrimary, btnSecondary } from '../../ui/controls';
import { sound } from '../../ui/sound';
import type { GameKind, GameResult } from '../../types/simulation';

export interface MinigameRequest {
  kind: GameKind;
  /** What is at stake, in the words of the card. */
  title: string;
  level: number;
  color: string;
  other: string;
  danger: string;
  /** Of whoever is in trouble: it decides how its ships and cities look. */
  style: Style;
  reduceMotion: boolean;
  /** Nothing depends on it: instead of leaving it to chance, one can go back. */
  free?: boolean;
  /** How many have been won in a row before this one. */
  run?: number;
}

interface MinigameOverlayProps {
  request: MinigameRequest;
  onDone: (result: GameResult) => void;
}

const VERDICT = {
  gran: { text: '¡Perfecto!', color: '#FDE68A' },
  bien: { text: 'Conseguido', color: '#6EE7B7' },
  mal: { text: 'No ha salido', color: '#FDA4AF' },
};

const PLAY_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '];

export function MinigameOverlay({ request, onDone }: MinigameOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<'listo' | 'jugando' | 'fin'>('listo');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [status, setStatus] = useState<Status>({ left: 1 });
  const [result, setResult] = useState<GameResult | null>(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const info = GAMES[request.kind];

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const viewNow = () => makeView(Math.max(240, host.clientWidth), Math.max(200, host.clientHeight));
    let view = viewNow();

    const cue = (c: Cue) => {
      if (typeof c === 'object') sound.note(c.note);
      else if (c === 'mal') sound.play('fallo');
      else if (c === 'lanzar') sound.play('lanzar');
      else sound.play('logro', 0.6);
    };
    const { game, build }: { game: Minigame; build: (stage: Stage) => { update(dt: number): void; dispose?(): void } } = PLAYS[request.kind]({
      level: request.level,
      color: request.color,
      other: request.other,
      danger: request.danger,
      view: () => view,
      cue,
    });
    const studio = createStudio(host, { accent: parseInt(request.other.slice(1), 16), fov: 34, exposure: 1, background: new Color(0x010207), bloom: 0.36, shadowArea: 13, simple: isSoftwareGl() });
    const stage = new Stage(studio, () => view, {
      color: request.color,
      other: request.other,
      danger: request.danger,
      style: request.style,
      reduceMotion: request.reduceMotion,
    });
    const scene = build(stage);

    const input: Input = { at: null, click: false, down: false, keys: new Set(), hits: [] };
    const point = (e: PointerEvent) => {
      const box = host.getBoundingClientRect();
      input.at = { x: (e.clientX - box.left - view.w / 2) / view.s, y: (e.clientY - box.top - view.h / 2) / view.s };
    };
    const onDown = (e: PointerEvent) => {
      point(e);
      if (phaseRef.current !== 'jugando') return;
      input.click = true;
      input.down = true;
    };
    const onUp = () => {
      input.down = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'jugando') return;
      if (PLAY_KEYS.includes(e.key)) e.preventDefault();
      if (!e.repeat) input.hits.push(e.key);
      input.keys.add(e.key);
      // The keyboard takes over from a pointer that was left anywhere
      if (e.key.startsWith('Arrow')) input.at = null;
    };
    const onKeyUp = (e: KeyboardEvent) => input.keys.delete(e.key);
    const clear = () => {
      input.keys.clear();
      input.down = false;
    };
    host.addEventListener('pointermove', point);
    host.addEventListener('pointerdown', onDown);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clear);

    setReady(false);
    let told = 0;
    let over = false;
    studio.onFrame = (dt) => {
      const now = performance.now();
      view = viewNow();
      if (phaseRef.current !== 'listo') game.step(dt, input);
      input.click = false;
      input.hits = [];
      stage.begin(dt);
      scene.update(dt);
      stage.end(dt);
      if (now - told > 90) {
        told = now;
        setStatus(game.status());
      }
      if (game.result && !over) {
        over = true;
        setStatus(game.status());
        setResult(game.result);
        setPhase('fin');
        sound.play(game.result.skill === 'mal' ? 'fallo' : 'logro');
      }
    };
    studio.startWhenReady(
      () => {
        stage.begin(0.001);
        scene.update(0.001);
        stage.end(0.001);
      },
      () => setReady(true)
    );
    return () => {
      host.removeEventListener('pointermove', point);
      host.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clear);
      scene.dispose?.();
      stage.dispose();
      studio.dispose();
    };
  }, [request]);

  // The result is seen for a moment, and the story goes on by itself
  useEffect(() => {
    if (phase !== 'fin' || !result) return;
    const timer = setTimeout(() => doneRef.current(result), 1700);
    return () => clearTimeout(timer);
  }, [phase, result]);

  return (
    <section aria-label={`Minijuego: ${info.name}`} className="absolute inset-0 z-40 bg-black select-none">
      <div ref={hostRef} className="absolute inset-0 touch-none" />
      {!ready && phase !== 'listo' && <SceneLoading />}

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 bg-gradient-to-b from-black/80 to-transparent px-5 pt-4 pb-10">
        <div>
          <p className="text-lg font-semibold leading-tight">{request.title}</p>
          <p className="text-sm text-[#C3CFDD]">{request.run !== undefined ? `Llevas ${request.run} seguidos` : request.title === info.name ? '' : info.name}</p>
        </div>
        {phase !== 'listo' && (
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            {status.lives && (
              <p className="flex gap-1" role="img" aria-label={`${status.lives.now} de ${status.lives.max} vidas`}>
                {Array.from({ length: status.lives.max }, (_, i) => (
                  <Heart key={i} className={`h-5 w-5 ${i < status.lives!.now ? 'fill-[#FB7185] text-[#FB7185]' : 'text-white/25'}`} aria-hidden="true" />
                ))}
              </p>
            )}
            {status.text && <p className={`text-base tabular-nums ${status.warn ? 'font-semibold text-[#FDA4AF]' : ''}`}>{status.text}</p>}
          </div>
        )}
      </div>
      {phase !== 'listo' && (
        <div className="absolute inset-x-0 top-0 h-1 bg-white/10" aria-hidden="true">
          <div className="h-full bg-white/80" style={{ width: `${Math.max(0, Math.min(1, status.left)) * 100}%` }} />
        </div>
      )}

      {phase !== 'listo' && status.meter && (
        <div className="pointer-events-none absolute inset-x-0 bottom-6 flex flex-col items-center gap-1.5" role="img" aria-label={`${status.meter.label}: ${Math.round(status.meter.value * 100)} por ciento`}>
          <p className="text-sm font-semibold drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">{status.meter.label}</p>
          <div className="h-3 w-64 max-w-[70vw] overflow-hidden rounded-full border border-white/25 bg-black/60">
            <div className={`h-full rounded-full ${status.meter.good ? 'bg-[#34D399]' : 'bg-[#FDE68A]'}`} style={{ width: `${Math.max(0, Math.min(1, status.meter.value)) * 100}%` }} />
          </div>
        </div>
      )}

      {phase === 'listo' && (
        <div className="absolute inset-0 flex items-end justify-center bg-black/35 p-4 sm:items-center">
          <div className="aparece w-full max-w-md rounded-2xl border border-white/15 bg-[#080C14]/92 p-6 text-center shadow-2xl backdrop-blur-xl">
            <h2 className="text-3xl font-semibold tracking-tight">{info.name}</h2>
            <p className="mt-2.5 text-base leading-relaxed text-[#DCE4EE]">{info.how}</p>
            <p className="mt-2 text-sm text-[#A9B8CB]">{info.keys}.</p>
            <div className="mt-5 grid gap-2">
              <button type="button" autoFocus onClick={() => setPhase('jugando')} className={`${btnPrimary} min-h-11 text-base`}>
                ¡Vamos!
              </button>
              <button
                type="button"
                onClick={() => onDone({ skill: !request.free && Math.random() < 0.5 ? 'bien' : 'mal', score: 0.4, luck: true })}
                className={btnSecondary}
              >
                {!request.free && <Dices className="h-4 w-4" aria-hidden="true" />}
                {request.free ? 'Volver' : 'Que lo decida la suerte'}
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'fin' && result && (
        <div role="status" className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="aparece text-5xl font-semibold tracking-tight drop-shadow-[0_2px_24px_rgba(0,0,0,0.9)] sm:text-6xl" style={{ color: VERDICT[result.skill].color }}>
            {VERDICT[result.skill].text}
          </p>
        </div>
      )}
    </section>
  );
}
