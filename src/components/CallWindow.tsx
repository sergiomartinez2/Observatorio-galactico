import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Angry, ChevronRight, CircleAlert, Cloud, Crown, Eye, Frown, Laugh, Maximize2, Meh, Minimize2, PhoneOff, Smile, Volume2, VolumeX, type LucideIcon } from 'lucide-react';
import { Color } from 'three';
import { makeView } from '../games/kit';
import { Stage } from '../render/games/stage';
import { buildCall, MOOD_COLOR, type CallFrame } from '../render/scenes/callScene';
import { isSoftwareGl } from '../render/softwareGl';
import { createStudio } from '../render/studio';
import { THREATS } from '../sim/guardianCards';
import { btnIcon, btnSecondary, glass } from '../ui/controls';
import { formatYear } from '../ui/glossary';
import { fleetOf } from '../ui/replay';
import { sound } from '../ui/sound';
import type { CallVoice } from '../ui/preferences';
import { prepareVoice, talk, type Talking } from '../ui/voices';
import { riskOf, whispersFor } from '../sim/whispers';
import { Changes } from './guardian/GuardianCards';
import type { CallMood, CivId, Council, SimulationSnapshot, WhisperKind } from '../types/simulation';

export const MOOD: Record<CallMood, { label: string; icon: LucideIcon }> = {
  contento: { label: 'De buen humor', icon: Smile },
  tranquilo: { label: 'En calma', icon: Meh },
  enfadado: { label: 'Con enfado', icon: Angry },
  asustado: { label: 'Con miedo', icon: CircleAlert },
  triste: { label: 'Con tristeza', icon: Frown },
  desconfiado: { label: 'Con recelo', icon: Eye },
  burlon: { label: 'De guasa', icon: Laugh },
  orgulloso: { label: 'Con orgullo', icon: Crown },
};

/** How long each one takes to answer, in thousandths: anger interrupts and sadness has to gather strength. */
const BREATH: Record<CallMood, number> = { contento: 320, tranquilo: 480, enfadado: 130, asustado: 260, triste: 900, desconfiado: 760, burlon: 300, orgulloso: 560 };

interface CallWindowProps {
  call: Council;
  state: SimulationSnapshot;
  /** Whole screen, or a small one over the map. */
  big: boolean;
  /** Where each of them goes. */
  bigPlace: HTMLElement | null;
  smallPlace: HTMLElement | null;
  /** Time goes at full speed, so the small one does too. */
  hurry: boolean;
  /** Nobody can see it now: it waits. */
  hidden: boolean;
  still: boolean;
  soundOn: boolean;
  /** In Spanish, in their own language, or not at all. */
  voiceKind: CallVoice;
  onToggleSound: () => void;
  /** Something to slip in before they hang up, or nothing. */
  onWhisper: (kind: WhisperKind | null) => void;
  onSize: (big: boolean) => void;
  onClose: () => void;
}

/** A call between two civilizations, as it happens: who talks, how they feel and what they keep to themselves. */
export function CallWindow({ call, state, big, bigPlace, smallPlace, hurry, hidden, still, soundOn, voiceKind, onToggleSound, onWhisper, onSize, onClose }: CallWindowProps) {
  // It goes from one place to the other without being made again
  const [home] = useState(() => {
    const el = document.createElement('div');
    el.className = 'contents';
    return el;
  });
  useLayoutEffect(() => {
    const place = big ? bigPlace : smallPlace;
    place?.appendChild(home);
    return () => home.remove();
  }, [big, bigPlace, smallPlace, home]);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const boxRef = useRef<HTMLElement | null>(null);
  /** How many lines have been told, and how much of the last one. */
  const [told, setTold] = useState(0);
  const [typed, setTyped] = useState(0);
  const [over, setOver] = useState(false);
  const [again, setAgain] = useState(0);
  const total = call.lines.length;
  const line = told > 0 ? call.lines[told - 1] : undefined;
  const length = line?.message.length ?? 0;
  const fast = hurry && !big;

  /** A real voice: getting ready, talking, or nobody, and then the letters go at their own pace. */
  const [voice, setVoice] = useState<'no' | 'espera' | 'habla'>('no');
  const voiceRef = useRef<Talking | null>(null);
  const giveUpRef = useRef<() => void>(() => {});
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  /** The last line that was really heard. */
  const heardRef = useRef(0);
  const speaks = soundOn && voiceKind === 'habla' && !fast;
  const people = (id: CivId) => state.civilizations[id].doctrine;

  // The next ones are made before they are needed
  useEffect(() => {
    if (!speaks) return;
    for (const l of call.lines.slice(told, told + 3)) void prepareVoice(l.message, people(l.civId), l.mood);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speaks, told, call.lines.length]);

  // The voice leads and the letters follow it
  useEffect(() => {
    // If it is turned on halfway through a sentence, that one ends in silence
    if (!speaks || !line || typed > 0) return;
    let alive = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    const finish = () => {
      alive = false;
      clearInterval(timer);
      voiceRef.current?.stop();
      voiceRef.current = null;
      setVoice('no');
    };
    giveUpRef.current = finish;
    setVoice('espera');
    void (async () => {
      const clip = await Promise.race([prepareVoice(line.message, people(line.civId), line.mood), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
      const talking = alive && clip ? await talk(clip, line.civId === call.a ? -1 : 1) : null;
      if (!alive) return talking?.stop();
      if (!talking) return finish();
      voiceRef.current = talking;
      heardRef.current = told;
      if (hiddenRef.current) talking.pause();
      setVoice('habla');
      timer = setInterval(() => {
        if (!talking.done()) return setTyped((n) => Math.max(n, still ? length : talking.letters()));
        setTyped(length);
        finish();
      }, 33);
    })();
    return finish;
    // One voice for each line
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [told, speaks]);

  useEffect(() => {
    if (hidden) voiceRef.current?.pause();
    else voiceRef.current?.resume();
  }, [hidden]);

  // Letter by letter, at the pace of somebody who talks, who also stops to breathe
  useEffect(() => {
    if (!line || hidden || voice !== 'no' || typed >= length) return;
    const last = line.message[typed - 1] ?? '';
    const breath = /[.!?…]/.test(last) ? 420 : /[,;:]/.test(last) ? 190 : 0;
    const timer = setTimeout(() => setTyped((n) => Math.min(length, n + (still ? length : fast ? 3 : 1))), fast ? 40 : 52 + breath);
    return () => clearTimeout(timer);
  }, [line, typed, length, hidden, fast, still, voice]);

  useEffect(() => {
    if (hidden || over) return;
    // On a small screen a card may be covering it: they wait to be heard
    if (boxRef.current && boxRef.current.offsetWidth === 0) {
      const timer = setTimeout(() => setAgain((n) => n + 1), 500);
      return () => clearTimeout(timer);
    }
    if (line && (typed < length || voice !== 'no')) return;
    // Between people who talk there is hardly a breath; those who read need longer
    const pause = told === 0 ? 1400 : heardRef.current === told ? (told < total ? BREATH[call.lines[told].mood] * (0.8 + Math.random() * 0.4) : 900) : (still ? 1500 + length * 62 : 1500 + Math.min(1800, (line?.thought?.length ?? 0) * 26)) * (fast ? 0.4 : 1);
    const timer = setTimeout(() => {
      if (told < total) {
        setTyped(0);
        setTold(told + 1);
      } else if (call.done) setOver(true);
      else setAgain((n) => n + 1);
    }, pause);
    return () => clearTimeout(timer);
  }, [again, call.done, fast, hidden, length, line, over, still, told, total, typed, voice]);

  // Nobody has to close the small one
  useEffect(() => {
    if (!over || big) return;
    const timer = setTimeout(onClose, fast ? 3500 : 8000);
    return () => clearTimeout(timer);
  }, [over, big, fast, onClose]);

  /** Everything has been said but the goodbye. Who does not want to say anything has nothing to do. */
  const asking = Boolean(call.open) && !over && told >= total && typed >= length && voice === 'no';
  const [holding, setHolding] = useState(false);
  useEffect(() => {
    if (!asking || hidden || holding) return;
    // With a card on top they wait, as they do to talk
    const timer = setTimeout(() => (boxRef.current?.offsetWidth === 0 ? setAgain((n) => n + 1) : onWhisper(null)), 14000);
    return () => clearTimeout(timer);
  }, [again, asking, hidden, holding, onWhisper]);

  const next = () => {
    if (over) return;
    if (asking) return onWhisper(null);
    if (line && (typed < length || voice !== 'no')) {
      giveUpRef.current();
      setTyped(length);
    } else if (told < total) {
      setTyped(0);
      setTold(told + 1);
    } else if (call.done) setOver(true);
  };

  // Each people has a voice of its own, and it follows the letters
  useEffect(() => {
    if (!line || still || fast || typed === 0 || typed > length || voice !== 'no') return;
    const plain = line.message.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const [before, now] = [plain[typed - 2] ?? ' ', plain[typed - 1]];
    if (!/[aeiou]/.test(now) || /[aeiou]/.test(before)) return;
    frameRef.current.beat = 0.7 + Math.random() * 0.3;
    const end = plain.slice(typed - 1).search(/[.!?…]/);
    const asks = end >= 0 && end < 9 && plain[typed - 1 + end] === '?';
    if (voiceKind !== 'nada' && heardRef.current !== told) sound.syllable(state.civilizations[line.civId].doctrine, now, line.mood, line.civId === call.a ? -1 : 1, asks);
    // Only with every new letter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed]);

  useEffect(() => {
    if (told === 0) sound.play('lanzar', 0.5);
    else if (line?.hangs) sound.play('fallo', 0.7);
    else if (still || fast) sound.play('mensaje', 0.35);
    // Only when somebody begins to talk
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [told]);

  const ids: [CivId, CivId] = [call.a, call.b];
  const civs = state.civilizations;
  const moodOf = (id: CivId): CallMood => {
    for (let i = told - 1; i >= 0; i--) if (call.lines[i].civId === id) return call.lines[i].mood;
    // Before talking they already have the face they are going to have
    return call.lines.find((l) => l.civId === id)?.mood ?? 'tranquilo';
  };
  const moods: [CallMood, CallMood] = [moodOf(call.a), moodOf(call.b)];
  const speaking = line && !over ? (ids.indexOf(line.civId) as 0 | 1) : null;
  const thinking = !over && typed >= length && told >= total && !call.done ? call.speaking : undefined;

  const frameRef = useRef<CallFrame>({ speaking: null, voice: false, beat: 0, level: null, moods, line: 0, gesture: false, on: [0, 0], hung: null });
  const hung = line?.hangs && typed >= length ? speaking : over && call.lines[total - 1]?.hangs ? (ids.indexOf(call.lines[total - 1].civId) as 0 | 1) : null;
  Object.assign(frameRef.current, { speaking, voice: voice === 'habla' || (Boolean(line) && voice === 'no' && typed < length), level: voice === 'habla' ? () => voiceRef.current?.level() ?? 0 : null, moods, line: told, gesture: line?.phase !== 'charla', hung });
  const stateRef = useRef({ told, over, bye: false });
  stateRef.current = { told, over, bye: over };

  const [flat] = useState(() => isSoftwareGl());
  useEffect(() => {
    const host = canvasRef.current;
    if (!host || flat) return;
    const looks = [civs[call.a], civs[call.b]].map(fleetOf) as [ReturnType<typeof fleetOf>, ReturnType<typeof fleetOf>];
    const studio = createStudio(host, { accent: looks[0].color, fov: 34, exposure: 1, background: new Color(0x010207), bloom: 0.36, shadowArea: 13 });
    const view = () => makeView(Math.max(160, host.clientWidth), Math.max(80, host.clientHeight));
    const stage = new Stage(studio, view, {
      color: '#FFE08A',
      other: `#${looks[0].color.toString(16).padStart(6, '0')}`,
      danger: `#${looks[1].color.toString(16).padStart(6, '0')}`,
      style: looks[0].style,
      reduceMotion: still,
    });
    const scene = buildCall(stage, looks);
    const show = (dt: number) => {
      const f = frameRef.current;
      const { told: lines, bye } = stateRef.current;
      // Who calls is there first; who picks up appears a moment later
      const want = [bye ? 0 : 1, bye ? 0 : lines > 0 || f.on[0] > 0.9 ? 1 : 0];
      for (const i of [0, 1] as const) {
        const goal = f.hung === i ? 0 : want[i];
        f.on[i] += Math.sign(goal - f.on[i]) * Math.min(Math.abs(goal - f.on[i]), dt * (goal > f.on[i] ? 1.5 : 1.9));
      }
      stage.begin(dt);
      scene.update(f, still ? dt * 0.25 : dt, host.clientHeight < 260);
      stage.end(dt);
    };
    studio.onFrame = show;
    studio.startWhenReady(() => show(0.001));
    return () => {
      scene.dispose();
      stage.dispose();
      studio.dispose();
    };
    // One call, one scene: it is given a key with the call
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const about = call.eve ? 'La última noche' : call.about === 'amenaza' && state.guardian ? `Hablan ${THREATS[state.guardian.threat].of}` : call.about === 'guardian' ? 'Hablan de ti' : call.asked ? 'Los has puesto a hablar' : 'Hablan de sus cosas';
  /** The last thing each of them has kept to itself, once the line it goes with has been said. */
  const thoughtOf = (id: CivId): string | undefined => {
    for (let i = told - 1; i >= 0; i--) if (call.lines[i].civId === id && (i < told - 1 || typed >= length)) return call.lines[i].thought;
    return undefined;
  };
  const plate = (i: 0 | 1) => {
    const civ = civs[ids[i]];
    const thought = thoughtOf(ids[i]);
    const { label, icon: Icon } = MOOD[moods[i]];
    return (
      <div className={`min-w-0 flex-1 transition-opacity duration-300 ${i ? 'flex flex-col items-end text-right' : ''} ${speaking === null || speaking === i ? '' : 'opacity-75'}`}>
        <p className={`truncate font-semibold tracking-tight ${big ? 'text-2xl sm:text-3xl' : 'text-base'}`} style={{ color: civ.color }}>
          {civ.shortName}
        </p>
        {big && civ.leader && <p className="truncate text-sm text-[#C3CFDD]">{civ.leader.name}</p>}
        <p key={moods[i]} className={`aparece flex items-center gap-1.5 text-sm ${i ? 'justify-end' : ''}`} style={{ color: MOOD_COLOR[moods[i]] }}>
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          {label}
        </p>
        <p
          key={thought}
          aria-hidden="true"
          className={`aparece mt-1.5 flex max-w-sm items-start gap-1.5 rounded-2xl border border-white/15 bg-black/45 px-3 py-1.5 text-left italic text-[#D5DEE9] ${big ? 'text-sm sm:text-base' : 'text-xs'} ${thought ? '' : 'invisible'}`}
        >
          <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-[#A9B8CB]" aria-hidden="true" />
          {thought ?? '\u00a0'}
        </p>
      </div>
    );
  };

  const said = line && (
    <>
      <p className="sr-only" role="log" aria-live="polite">
        {civs[line.civId].shortName}, {MOOD[line.mood].label.toLowerCase()}: {line.message}
        {line.thought ? ` Piensa: ${line.thought}` : ''}
      </p>
      <div aria-hidden="true">
        <p className={big ? 'text-xl leading-snug sm:text-2xl' : 'text-base leading-snug'}>
          <strong className="font-semibold" style={{ color: civs[line.civId].color }}>
            {civs[line.civId].shortName}:
          </strong>{' '}
          «{line.message.slice(0, typed)}
          {/* The rest keeps its place, so the text does not jump */}
          <span className="opacity-0">{line.message.slice(typed)}</span>
          <span className={typed < line.message.length ? 'opacity-0' : undefined}>»</span>
        </p>
      </div>
    </>
  );
  const whispering = asking && (
    <div
      className={`aparece mt-3 ${big ? 'mx-auto max-w-3xl' : ''}`}
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => setHolding(true)}
      onMouseLeave={() => setHolding(false)}
    >
      <p className="text-sm text-[#C3CFDD]">
        Antes de que cuelguen puedes susurrarles algo.{state.challenge ? ' Gasta una intervención.' : ''}
        {riskOf(state, call) > 0.38 ? ' Cuidado: están con la oreja puesta.' : ''}
      </p>
      <div className="mt-1.5 h-0.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        {!holding && !hidden && <div className="se-agota h-full bg-[#7DE9FF]/70" />}
      </div>
      <div className={`mt-2 grid gap-2 ${!big ? 'grid-cols-2' : whispersFor(call).length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        {whispersFor(call).map((o) => (
          <button
            key={o.kind}
            type="button"
            onClick={() => onWhisper(o.kind)}
            className="rounded-lg border border-white/15 bg-[#141B29]/85 px-3 py-2 text-left text-sm cursor-pointer transition-colors hover:border-white/30 hover:bg-[#26324A]"
          >
            <span className="block font-medium italic">{o.label}</span>
            <span className="block text-[#B8C6D8]">{o.hint}</span>
          </button>
        ))}
        {!big && (
          <button type="button" onClick={() => onWhisper(null)} className="rounded-lg border border-white/15 px-3 py-2 text-left text-sm text-[#C3CFDD] cursor-pointer transition-colors hover:border-white/30 hover:bg-[#26324A]">
            No decir nada
          </button>
        )}
      </div>
    </div>
  );
  const ending = over && (
    <div role="status" className={`aparece space-y-2 ${big ? 'flex flex-col items-center text-center' : ''}`}>
      <p className={`font-semibold tracking-tight ${big ? 'text-2xl sm:text-3xl' : 'text-base'}`}>
        {call.verdict ?? (call.lines[total - 1]?.hangs ? `${civs[call.lines[total - 1].civId].shortName} ha colgado.` : 'Se despiden sin haber decidido nada.')}
      </p>
      {call.whisper && <p className={`text-sm ${call.whisper.noticed ? 'text-[#FDBA74]' : 'text-[#7DE9FF]'}`}>{call.whisper.result}</p>}
      <Changes changes={call.changes ?? []} />
    </div>
  );

  return createPortal(
    <section
      ref={boxRef}
      aria-label={`Llamada entre ${civs[call.a].shortName} y ${civs[call.b].shortName}`}
      className={big ? 'absolute inset-0 z-45 bg-[#020408] text-[#E6ECF2]' : `${glass} aparece pointer-events-auto relative w-full max-w-xl overflow-hidden rounded-2xl text-sm`}
      onClick={big ? next : undefined}
    >
      <div ref={canvasRef} className={big ? 'absolute inset-0' : 'relative h-36 bg-[#010207] sm:h-44'} />

      <div className={`absolute inset-x-0 top-0 flex items-start justify-between gap-3 bg-gradient-to-b from-black/80 to-transparent ${big ? 'px-5 pt-4 pb-12' : 'px-3 pt-2 pb-6'}`}>
        <p className={`min-w-0 ${big ? 'text-base' : 'pt-1.5 text-sm'} text-[#C3CFDD]`}>
          <span className="tabular-nums">Año {formatYear(call.year)}.</span> {about}
        </p>
        <div className="flex shrink-0 gap-2" onClick={(e) => e.stopPropagation()}>
          <button type="button" aria-pressed={soundOn} onClick={onToggleSound} aria-label="Oír sus voces" title={soundOn ? 'Quitar el sonido' : 'Oír sus voces'} className={btnIcon}>
            {soundOn ? <Volume2 className="h-4 w-4 text-[#7DE9FF]" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
          </button>
          <button type="button" onClick={() => onSize(!big)} aria-label={big ? 'Ver la llamada en pequeño' : 'Ver la llamada a pantalla completa'} title={big ? 'Ver en pequeño' : 'Pantalla completa'} className={big ? btnSecondary : btnIcon}>
            {big ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
            {big && <span className="hidden sm:inline">En pequeño</span>}
          </button>
          <button type="button" onClick={onClose} aria-label="Dejar de escuchar" title="Dejar de escuchar" className={big ? btnSecondary : btnIcon}>
            <PhoneOff className="h-4 w-4" aria-hidden="true" />
            {big && <span className="hidden sm:inline">Dejar de escuchar</span>}
          </button>
        </div>
      </div>

      {big ? (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/85 to-transparent px-5 pt-16 pb-7">
          <div className="mx-auto flex max-w-5xl justify-between gap-6">
            {plate(0)}
            {plate(1)}
          </div>
          <div className="mx-auto mt-3 min-h-24 max-w-3xl text-center">
            {ending || said || <p className="text-xl text-[#C3CFDD]">Llamando…</p>}
            {thinking && typed >= length && told > 0 && <p className="mt-1 text-sm text-[#A9B8CB]">{civs[thinking].shortName} está pensando qué decir…</p>}
            {whispering}
          </div>
          <div className="mx-auto mt-2 flex max-w-5xl justify-center" onClick={(e) => e.stopPropagation()}>
            <button type="button" autoFocus onClick={over ? onClose : next} className={`${btnSecondary} min-w-36`}>
              {over ? 'Seguir' : asking ? 'No decir nada' : 'Siguiente'}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2 px-4 pt-2 pb-3">
          <div className="flex justify-between gap-4">
            {plate(0)}
            {plate(1)}
          </div>
          {ending || said || <p className="text-[#A9B8CB]">Llamando…</p>}
          {whispering}
        </div>
      )}
    </section>,
    home
  );
}
