import { sound } from './sound';
import type { CallMood, Civilization } from '../types/simulation';

/*
 * Real voices, one for each people. The sound comes ready from this same computer together with the
 * moment in which every word begins, so whoever shows the sentence follows the clock of the voice and
 * not the other way round. If nobody can make it, the voice of the browser is used.
 */

export type People = Civilization['doctrine'];

export interface Clip {
  text: string;
  people: People;
  mood: CallMood;
  buffer: AudioBuffer | null;
  /** It sounds like a person already: it does not need so much make-up. */
  natural: boolean;
  marks: Array<[letter: number, second: number]>;
  /** How loud it is every fiftieth of a second, from 0 to 1. */
  levels: number[];
}

/** A voice that is talking. */
export interface Talking {
  /** How many letters have been said already. */
  letters(): number;
  /** From 0 to 1, right now. */
  level(): number;
  done(): boolean;
  pause(): void;
  resume(): void;
  stop(): void;
}

const clips = new Map<string, Promise<Clip | null>>();
/** When nobody answers it is not asked again for a while. */
let silentUntil = 0;

const spanish = (): SpeechSynthesisVoice[] =>
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('es')) : [];

/** Makes a sentence ready. It can be asked for as early as it is known. */
export function prepareVoice(text: string, people: People, mood: CallMood = 'tranquilo'): Promise<Clip | null> {
  const key = `${people}|${mood}|${text}`;
  const known = clips.get(key);
  if (known) return known;
  const job = fetchClip(text, people, mood);
  clips.set(key, job);
  if (clips.size > 40) clips.delete(clips.keys().next().value!);
  void job.then((clip) => !clip?.buffer && clips.delete(key));
  return job;
}

async function fetchClip(text: string, people: People, mood: CallMood): Promise<Clip | null> {
  const plain: Clip | null = spanish().length > 0 ? { text, people, mood, buffer: null, natural: false, marks: [], levels: [] } : null;
  if (performance.now() < silentUntil) return plain;
  try {
    const res = await fetch(`/api/voz?${new URLSearchParams({ quien: people, animo: mood, texto: text })}`, { signal: AbortSignal.timeout(6000) });
    const marks = res.headers.get('X-Marcas');
    if (!res.ok || marks === null) throw new Error('sin voz');
    const buffer = await sound.decode(await res.arrayBuffer());
    return {
      text,
      people,
      mood,
      buffer,
      natural: res.headers.get('X-Voz') === 'neuronal',
      marks: marks ? marks.split(',').map((m) => m.split(':').map(Number) as [number, number]) : [],
      levels: loudness(buffer),
    };
  } catch {
    silentUntil = performance.now() + 20000;
    return plain;
  }
}

function loudness(buffer: AudioBuffer): number[] {
  const data = buffer.getChannelData(0);
  const step = Math.round(buffer.sampleRate / 50);
  const out: number[] = [];
  for (let i = 0; i < data.length; i += step) {
    let sum = 0;
    const end = Math.min(data.length, i + step);
    for (let j = i; j < end; j++) sum += data[j] * data[j];
    out.push(Math.sqrt(sum / (end - i)));
  }
  const top = Math.max(0.001, ...out);
  return out.map((v) => Math.min(1, (v / top) * 1.15));
}

/** Letters said after some seconds: between the start of one word and the next, little by little. */
export function lettersAt(clip: Pick<Clip, 'text' | 'marks'>, second: number, length: number): number {
  if (second <= 0) return 0;
  const { text, marks } = clip;
  let [letter, from] = [0, 0];
  for (const [nextLetter, at] of [...marks, [text.length, length] as [number, number]]) {
    if (second < at) {
      const word = text.slice(letter, nextLetter);
      // The word is written at the pace it is said, and then the letters wait through the silence
      const pace = Math.min(at - from, Math.max(0.12, word.trimEnd().length * 0.085));
      return letter + Math.floor(word.length * Math.min(1, (second - from) / pace));
    }
    [letter, from] = [nextLetter, at];
  }
  return text.length;
}

/** Starts to talk. Nothing comes back if the browser does not allow sound yet. */
export async function talk(clip: Clip, side = 0): Promise<Talking | null> {
  if (!clip.buffer) return talkWithBrowser(clip);
  const line = await sound.voice(clip.buffer, clip.people, side, clip.natural);
  if (!line) return null;
  const length = clip.buffer.duration;
  return {
    letters: () => (line.done() ? clip.text.length : lettersAt(clip, line.seconds(), length)),
    level: () => (line.done() ? 0 : (clip.levels[Math.floor(line.seconds() * 50)] ?? 0)),
    done: line.done,
    pause: line.pause,
    resume: line.resume,
    stop: line.stop,
  };
}

const BROWSER: Record<People, { place: number; pitch: number; rate: number }> = {
  cientifica: { place: 1, pitch: 1.15, rate: 1.08 },
  industrial: { place: 2, pitch: 0.6, rate: 1 },
  cautelosa: { place: 0, pitch: 0.92, rate: 0.94 },
};

function talkWithBrowser(clip: Clip): Talking | null {
  const voices = spanish();
  if (voices.length === 0) return null;
  const style = BROWSER[clip.people];
  const own = clip.people === 'industrial' ? voices.find((v) => /pablo|alvaro|álvaro|jorge|male/i.test(v.name)) : undefined;
  const u = new SpeechSynthesisUtterance(clip.text);
  u.voice = own ?? voices[style.place % voices.length];
  u.lang = u.voice.lang;
  u.pitch = style.pitch;
  u.rate = style.rate;
  let over = false;
  let paused = false;
  let begun = 0;
  let mark: [number, number] = [0, 0];
  u.onstart = () => {
    begun = performance.now();
    mark = [0, begun];
  };
  u.onboundary = (e) => {
    mark = [e.charIndex, performance.now()];
  };
  u.onend = u.onerror = () => {
    over = true;
  };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
  const asked = performance.now();
  return {
    letters: () => {
      if (over) return clip.text.length;
      if (!begun) return 0;
      const word = clip.text.slice(mark[0]).match(/^\S*\s*/)?.[0].length ?? 0;
      return Math.min(clip.text.length, mark[0] + Math.min(word || 1e9, Math.floor((performance.now() - mark[1]) / 75)));
    },
    level: () => (begun && !over && !paused ? 0.45 + 0.4 * Math.abs(Math.sin(performance.now() / 90)) : 0),
    // Some browsers never say that they have not been able to
    done: () => over || (!begun && !paused && performance.now() - asked > 4000),
    pause: () => {
      paused = true;
      window.speechSynthesis.pause();
    },
    resume: () => {
      paused = false;
      window.speechSynthesis.resume();
    },
    stop: () => {
      over = true;
      window.speechSynthesis.cancel();
    },
  };
}
