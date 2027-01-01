import { useEffect, useRef, useState } from 'react';
import { Color } from 'three';
import type { Style } from '../render/models/materials';
import { sharpenSky } from '../render/deepSky';
import { buildFinalScene, VERDICT_AT } from '../render/scenes/finalScene';
import type { FleetLook } from '../render/scenes/fleets';
import { buildAlliance, buildAwakening, buildFound, buildRaid, buildVoice } from '../render/scenes/guardianScenes';
import { buildImpactScene } from '../render/scenes/impactScene';
import { buildLaunchScene } from '../render/scenes/launchScene';
import { buildSpeechScene } from '../render/scenes/speechScene';
import { isSoftwareGl } from '../render/softwareGl';
import { createStudio } from '../render/studio';
import { THREATS } from '../sim/guardianCards';
import { btnSecondary } from '../ui/controls';
import { sound, type Effect } from '../ui/sound';
import { formatYear } from '../ui/glossary';
import { prepareVoice, talk, type Talking } from '../ui/voices';
import { MOMENT_SOUND } from '../ui/moments';
import { Stage } from '../render/games/stage';
import { makeView } from '../games/kit';
import { buildMoment, MOMENT_SECONDS } from '../render/scenes/moments';
import type { CinematicKind, CivId, MomentKind, ThreatId } from '../types/simulation';
import { SceneLoading } from './SceneLoading';

export interface ActiveCinematicData {
  kind: Exclude<CinematicKind, 'cosmic'>;
  title: string;
  detail: string;
  speechLine?: string;
  speaker?: string;
  year: number;
  civId?: CivId;
  civName?: string;
  civColorHex?: number;
  civColorCss?: string;
  /** Only for the scenes of a guardian game. */
  threat?: ThreatId;
  fleets?: FleetLook[];
  friendly?: boolean;
  /** For the short ones: which, with the three civilizations in `fleets`. */
  moment?: MomentKind;
  /** What nobody was expecting needs longer to be understood than what has just been decided. */
  seconds?: number;
}

interface CinematicSceneOverlayProps {
  cinematic: ActiveCinematicData;
  /** The speeches are heard too. */
  voices: boolean;
  onSkip: () => void;
}

const SECONDS: Record<ActiveCinematicData['kind'], number> = {
  moment: MOMENT_SECONDS,
  speech: 9,
  rockets: 9,
  impact: 9,
  defense: 9,
  victory: 9,
  defeat: 8.5,
  awaken: 8.5,
  raid: 6.6,
  voice: 7.5,
  alliance: 6.5,
  found: 6,
};
/** When the sound of each scene comes, in seconds. */
const CUES: Partial<Record<ActiveCinematicData['kind'], [Effect, number]>> = {
  rockets: ['despegue', 0.3],
  impact: ['impacto', 4.1],
  defense: ['escudo', 4.1],
  victory: ['impacto', VERDICT_AT - 0.1],
  defeat: ['impacto', VERDICT_AT - 0.1],
  awaken: ['impacto', 2.9],
  raid: ['impacto', 3.5],
  voice: ['voz', 0],
  alliance: ['etapa', 2.6],
  found: ['dilema', 2.2],
};

const STYLE: Record<CivId, Style> = { aethel: 'cientifica', kryll: 'industrial', vesper: 'cautelosa' };

export function CinematicSceneOverlay({ cinematic, voices, onSkip }: CinematicSceneOverlayProps) {
  const voicesRef = useRef(voices);
  voicesRef.current = voices;
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onSkipRef = useRef(onSkip);
  onSkipRef.current = onSkip;
  // How the last battle ends is not told until it is seen
  const suspense = cinematic.kind === 'victory' || cinematic.kind === 'defeat';
  const [told, setTold] = useState(!suspense);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!suspense || !ready) return;
    const timer = setTimeout(() => setTold(true), VERDICT_AT * 1000 + 700);
    return () => clearTimeout(timer);
  }, [suspense, ready]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setReady(false);

    const accent = cinematic.civColorHex ?? 0x00e5ff;
    const style = cinematic.civId ? STYLE[cinematic.civId] : 'cientifica';
    const { kind } = cinematic;
    // Two of the short ones are the beginning of a long one, told faster
    const moment = kind === 'moment' ? cinematic.moment ?? 'encuentro' : undefined;
    const staged = moment && moment !== 'discurso' && moment !== 'despegue' ? moment : undefined;
    const speech = kind === 'speech' || moment === 'discurso';
    const length = cinematic.seconds ?? SECONDS[kind];
    const pace = staged ? MOMENT_SECONDS / length : 1;
    const threat = cinematic.threat ?? 'marea';
    const studio = createStudio(host, {
      accent,
      fov: staged ? 34 : 48,
      exposure: staged ? 1 : speech ? 1.05 : 1.1,
      background: staged ? new Color(0x010207) : undefined,
      bloom: 0.38,
      shadowArea: speech ? 18 : 24,
      simple: isSoftwareGl(),
    });
    const build = (): { update: (elapsed: number, dt: number) => void; dispose?: () => void } => {
      if (staged) {
        const view = () => makeView(Math.max(240, host.clientWidth), Math.max(200, host.clientHeight));
        const { fleets = [] } = cinematic;
        const a = fleets[0] ?? { color: accent, style };
        const stage = new Stage(studio, view, {
          color: '#FFE08A',
          other: `#${a.color.toString(16).padStart(6, '0')}`,
          danger: cinematic.threat ? THREATS[cinematic.threat].color : '#FF4D5E',
          style: a.style,
          reduceMotion: false,
        });
        const scene = buildMoment(stage, staged, { a, b: fleets[1] ?? a, c: fleets[2] ?? a, threat: cinematic.threat }, 0.16);
        return {
          update(t, dt) {
            stage.begin(dt);
            scene.update(t * pace, dt);
            stage.end(dt);
          },
          dispose() {
            scene.dispose();
            stage.dispose();
          },
        };
      }
      if (moment) {
        const play = (moment === 'discurso' ? buildSpeechScene : buildLaunchScene)(studio, style, accent, length * 1.8);
        return { update: (t, dt) => play(t * 1.8, dt * 1.8) };
      }
      switch (kind) {
        case 'victory':
        case 'defeat':
          return buildFinalScene(studio, threat, cinematic.fleets ?? [], kind === 'victory', length);
        case 'awaken':
          return buildAwakening(studio, threat, length);
        case 'raid':
          return buildRaid(studio, threat, style, accent, length);
        case 'voice':
          return buildVoice(studio, threat, length);
        case 'alliance':
          return buildAlliance(studio, cinematic.fleets ?? [], length);
        case 'found':
          return buildFound(studio, style, accent, cinematic.friendly ?? true, length);
        case 'impact':
        case 'defense':
          return buildImpactScene(studio, style, accent, length, kind === 'defense');
        default:
          return { update: (speech ? buildSpeechScene : buildLaunchScene)(studio, style, accent, length) };
      }
    };
    const { update, dispose: release } = build();
    if (!speech && kind !== 'rockets' && !moment) sharpenSky(studio);
    let over = false;
    let startedAt = 0;
    const words = kind === 'speech' && voicesRef.current ? cinematic.speechLine : undefined;
    const clip = words ? prepareVoice(words, style, 'orgulloso') : null;
    let talking: Talking | null = null;
    let gone = false;
    studio.onFrame = (dt) => {
      if (over) return;
      // Real time, so a slow computer drops frames instead of making the scene longer
      startedAt ||= performance.now();
      const elapsed = (performance.now() - startedAt) / 1000;
      // Nobody is left with a word in their mouth
      if (elapsed >= length && talking && !talking.done()) {
        update(length - 0.01, dt);
        return;
      }
      if (elapsed >= length) {
        over = true;
        onSkipRef.current();
        return;
      }
      update(elapsed, dt);
    };
    const [effect, when] = (moment ? MOMENT_SOUND[moment] : CUES[kind]) ?? [];
    let cue: ReturnType<typeof setTimeout> | undefined;
    // The sound counts from the moment the picture does
    studio.startWhenReady(
      () => update(0, 0.001),
      () => {
        setReady(true);
        cue = setTimeout(() => effect && sound.play(effect), ((when ?? 0) / pace) * 1000);
        void clip?.then(async (c) => {
          await new Promise((r) => setTimeout(r, 900));
          const voice = c && !gone ? await talk(c) : null;
          if (gone) voice?.stop();
          else talking = voice;
        });
      }
    );
    return () => {
      clearTimeout(cue);
      gone = true;
      talking?.stop();
      studio.dispose();
      release?.();
    };
  }, [cinematic]);

  return (
    <div
      className="absolute inset-0 z-40 bg-[#020408] flex flex-col justify-between"
      // The short ones are seen often: a click anywhere is enough to go on
      onClick={cinematic.kind === 'moment' ? onSkip : undefined}
    >
      <div ref={hostRef} className="absolute inset-0" />
      {!ready && <SceneLoading />}

      <div className="relative z-10 bg-gradient-to-b from-black/85 to-transparent flex items-start justify-between gap-3 px-5 pt-4 pb-10">
        <p className="text-base" style={{ color: cinematic.civColorCss ?? '#FBBF24' }}>
          {cinematic.civName ? `${cinematic.civName}, año ` : 'Año '}
          {formatYear(cinematic.year)}
        </p>
        <button
          type="button"
          autoFocus
          onClick={(e) => {
            e.stopPropagation();
            onSkip();
          }}
          className={btnSecondary}
        >
          Saltar escena
        </button>
      </div>

      <div
        role="status"
        className="aparece relative z-10 bg-gradient-to-t from-black via-black/80 to-transparent px-6 pt-20 pb-10 flex flex-col items-center text-center gap-3"
      >
        <p className="text-3xl md:text-4xl font-semibold tracking-tight max-w-4xl text-balance">{told ? cinematic.title : 'La última batalla'}</p>
        {cinematic.kind === 'speech' && cinematic.speechLine ? (
          <figure className="max-w-3xl">
            <blockquote className="text-lg leading-relaxed text-[#E6ECF2]">«{cinematic.speechLine}»</blockquote>
            {cinematic.speaker && <figcaption className="mt-1 text-[#C3CFDD]">{cinematic.speaker}</figcaption>}
          </figure>
        ) : null}
        <p className="text-base text-[#C3CFDD] max-w-2xl">{told ? cinematic.detail : 'Disparan todo lo que les queda.'}</p>
      </div>
    </div>
  );
}
