import { Camera, CircleHelp, FastForward, Hourglass, Pause, Play, Settings2, ShieldHalf, Volume2, VolumeX } from 'lucide-react';
import { TIME_WARP_OPTIONS } from '../sim/constants';
import { FAST, PACE } from '../sim/guardian';
import { btnIcon, btnPrimary, btnSecondary, btnToggle, glass } from '../ui/controls';
import { formatYear } from '../ui/glossary';
import type { BrainMode, TimeWarpSpeed } from '../types/simulation';

interface TopBarProps {
  year: number;
  speed: TimeWarpSpeed;
  brainMode: BrainMode;
  aiInFlight: boolean;
  soundOn: boolean;
  onToggleSound: () => void;
  onPhotoMode: () => void;
  onSpeedChange: (speed: TimeWarpSpeed) => void;
  /** In a guardian game time has only two paces, and waits while there is something to decide. */
  guardian: boolean;
  waiting: boolean;
  /** Free game: time stands still while something happens on screen. */
  held: boolean;
  /** With a date to meet, the fastest speeds would skip the whole thing. */
  challenged: boolean;
  onPlay: () => void;
  onTogglePause: () => void;
  onOpenBrain: () => void;
  onOpenHelp: () => void;
  onOpenSettings: () => void;
}

const SPEEDS = TIME_WARP_OPTIONS.filter((o) => o.value !== 0).map((o) => o.value);

function speedLabel(value: number): string {
  return value.toLocaleString('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);
}

export function TopBar({
  year,
  speed,
  brainMode,
  aiInFlight,
  soundOn,
  onToggleSound,
  onPhotoMode,
  onSpeedChange,
  guardian,
  waiting,
  held,
  challenged,
  onPlay,
  onTogglePause,
  onOpenBrain,
  onOpenHelp,
  onOpenSettings,
}: TopBarProps) {
  const paused = speed === 0;
  const speeds = challenged ? SPEEDS.filter((v) => v <= 50) : SPEEDS;

  return (
    <header className="w-full px-3 md:px-4 pt-3 pb-2 flex flex-wrap items-center justify-between gap-x-2 md:gap-x-4 gap-y-2 shrink-0 z-30 [&>*]:pointer-events-auto">
      <div className="whitespace-nowrap leading-none">
        <h1 className="hidden xl:block mb-1 text-sm text-[#C3CFDD]">Observatorio Galáctico</h1>
        <p className="flex items-baseline gap-2 tabular-nums">
          <span className="text-base text-[#C3CFDD]">Año</span>
          <strong className="text-2xl md:text-4xl font-light tracking-tight">{formatYear(year)}</strong>
        </p>
      </div>

      <div
        data-tour="tiempo"
        role="group"
        aria-label="Control del tiempo"
        className={`${glass} rounded-xl p-1.5 max-md:p-0 max-md:border-0 max-md:bg-transparent max-md:shadow-none max-md:backdrop-blur-none flex items-center gap-2`}
      >
        <button type="button" disabled={waiting || held} onClick={onTogglePause} className={`${paused && !waiting && !held ? btnPrimary : btnSecondary} w-28`}>
          {held ? (
            <Hourglass className="w-4 h-4" aria-hidden="true" />
          ) : paused ? (
            <Play className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Pause className="w-4 h-4" aria-hidden="true" />
          )}
          {held ? 'Espera' : paused ? 'Reanudar' : 'Pausar'}
        </button>

        {guardian && (
          <button
            type="button"
            disabled={waiting}
            aria-pressed={speed > PACE}
            onClick={() => onSpeedChange(speed > PACE ? PACE : FAST)}
            className={btnToggle(speed > PACE)}
          >
            <FastForward className="w-4 h-4" aria-hidden="true" />
            Adelantar
          </button>
        )}

        {!guardian && <><div className="hidden lg:flex items-center gap-1">
          {speeds.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={speed === value}
              aria-label={`${speedLabel(value)} ${value === 1 ? 'año' : 'años'} por segundo`}
              onClick={() => onSpeedChange(value)}
              className={`${btnToggle(speed === value)} px-2.5 tabular-nums`}
            >
              {speedLabel(value)}
            </button>
          ))}
          <span className="px-2 text-sm text-[#C3CFDD]" aria-hidden="true">
            años por segundo
          </span>
        </div>

        <select
          aria-label="Velocidad del tiempo"
          value={paused ? '' : speed}
          onChange={(e) => onSpeedChange(Number(e.target.value) as TimeWarpSpeed)}
          className="lg:hidden min-h-9 px-2 text-sm rounded-lg border border-white/15 bg-[#141B29] text-[#E6ECF2] cursor-pointer"
        >
          {paused && (
            <option value="" disabled>
              En pausa
            </option>
          )}
          {speeds.map((value) => (
            <option key={value} value={value}>
              {speedLabel(value)} {value === 1 ? 'año' : 'años'}/s
            </option>
          ))}
        </select></>}
      </div>

      <div className="flex items-center gap-2">
        <button type="button" onClick={onPlay} className={guardian ? btnSecondary : btnPrimary}>
          <ShieldHalf className="w-4 h-4" aria-hidden="true" />
          {guardian ? 'Reglas' : 'Jugar'}
        </button>
        <button
          type="button"
          onClick={onOpenBrain}
          title="Elegir quién piensa por las civilizaciones"
          className={`${btnSecondary} hidden ${guardian ? 'xl:inline-flex' : 'sm:inline-flex'}`}
        >
          <span
            aria-hidden="true"
            className={`w-2.5 h-2.5 rounded-full ${brainMode === 'ollama' ? 'bg-[#34D399]' : 'bg-[#93A3B8]'} ${
              aiInFlight ? 'animate-pulse' : ''
            }`}
          />
          {brainMode === 'ollama' ? (aiInFlight ? 'IA pensando…' : 'IA activada') : 'Sin IA'}
        </button>
        <button
          type="button"
          aria-pressed={soundOn}
          onClick={onToggleSound}
          aria-label="Música y sonido"
          title={soundOn ? 'Quitar la música y el sonido' : 'Poner música y sonido'}
          className={btnIcon}
        >
          {soundOn ? <Volume2 className="w-4 h-4 text-[#7DE9FF]" aria-hidden="true" /> : <VolumeX className="w-4 h-4" aria-hidden="true" />}
        </button>
        <button type="button" onClick={onPhotoMode} aria-label="Modo foto" title="Modo foto" className={`${btnIcon} max-sm:hidden`}>
          <Camera className="w-4 h-4" aria-hidden="true" />
        </button>
        <button type="button" data-tour="ayuda" onClick={onOpenHelp} aria-label="Ayuda" title="Ayuda" className={btnSecondary}>
          <CircleHelp className="w-4 h-4" aria-hidden="true" />
          <span className="max-xl:hidden">Ayuda</span>
        </button>
        <button type="button" onClick={onOpenSettings} aria-label="Ajustes" title="Ajustes" className={btnSecondary}>
          <Settings2 className="w-4 h-4" aria-hidden="true" />
          <span className="max-xl:hidden">Ajustes</span>
        </button>
      </div>
    </header>
  );
}
