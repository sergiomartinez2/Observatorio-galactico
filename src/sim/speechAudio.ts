import { prepareVoice, talk, type People, type Talking } from '../ui/voices';
import type { CallMood } from '../types/simulation';

/*
 * Messages read aloud. They used to wait in a queue and the voice ended up telling things from long
 * ago; now there is one talking and, at most, one waiting: the latest.
 */

interface SpeechItem {
  id: string;
  people: People;
  mood?: CallMood;
  text: string;
}

/** What has waited longer than this is no longer news. */
const STALE = 5000;

let speakingId: string | null = null;
let talking: Talking | null = null;
let waiting: { item: SpeechItem; since: number } | null = null;
/** Changes with every order, so that what arrives late knows it is late. */
let turn = 0;
const listeners = new Set<(speakingId: string | null) => void>();

function tell(id: string | null): void {
  speakingId = id;
  for (const cb of listeners) cb(id);
}

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && ('speechSynthesis' in window || 'AudioContext' in window);
}

export function subscribeSpeakingState(cb: (speakingId: string | null) => void): () => void {
  listeners.add(cb);
  cb(speakingId);
  return () => {
    listeners.delete(cb);
  };
}

async function say(item: SpeechItem): Promise<void> {
  const mine = ++turn;
  tell(item.id);
  const clip = await prepareVoice(item.text, item.people, item.mood);
  if (mine !== turn) return;
  const voice = clip && (await talk(clip));
  if (mine !== turn) {
    voice?.stop();
    return;
  }
  talking = voice;
  while (voice && !voice.done() && mine === turn) await new Promise((r) => setTimeout(r, 120));
  if (mine !== turn) return;
  talking = null;
  tell(null);
  const next = waiting;
  waiting = null;
  if (next && performance.now() - next.since < STALE) void say(next.item);
}

export function stopSpeech(): void {
  turn++;
  waiting = null;
  talking?.stop();
  talking = null;
  tell(null);
}

export function speakNow(item: SpeechItem): void {
  stopSpeech();
  void say(item);
}

/** Reads it if nobody is talking; if somebody is, it takes the place of whatever was waiting. */
export function speakLatest(item: SpeechItem): void {
  if (speakingId === item.id) return;
  if (speakingId === null) void say(item);
  else {
    waiting = { item, since: performance.now() };
    // So that it starts at once when its turn comes
    void prepareVoice(item.text, item.people, item.mood);
  }
}
