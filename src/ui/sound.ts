import { CIV_IDS } from '../sim/constants';
import type { CallMood, Civilization, SimulationSnapshot } from '../types/simulation';

/*
 * Music and effects, all of it computed: there are no audio files. The music never repeats; slow
 * chords follow the mood of the universe and a few bells wander over them.
 */

export type MusicMood = 'soledad' | 'calma' | 'tension' | 'guerra';
export type Effect = 'impacto' | 'escudo' | 'despegue' | 'mensaje' | 'etapa' | 'dilema' | 'guardar' | 'fallo' | 'logro' | 'lanzar' | 'voz';

/** Chords as semitones above the root, and the notes the bells may use over them. */
const MOODS: Record<MusicMood, { root: number; chords: number[][]; bells: number[]; brightness: number; bellEvery: number }> = {
  soledad: { root: 45, chords: [[0, 7, 14], [-4, 3, 12], [-2, 5, 14], [0, 7, 17]], bells: [12, 14, 19, 21, 26], brightness: 520, bellEvery: 8 },
  calma: { root: 48, chords: [[0, 7, 16], [5, 12, 21], [-3, 4, 14], [7, 14, 19]], bells: [12, 16, 19, 21, 24, 28], brightness: 900, bellEvery: 5 },
  tension: { root: 43, chords: [[0, 7, 15], [1, 8, 13], [-2, 5, 15], [0, 6, 13]], bells: [12, 13, 19, 20, 24], brightness: 620, bellEvery: 7 },
  guerra: { root: 38, chords: [[0, 7, 12], [1, 8, 12], [-2, 5, 13], [3, 10, 13]], bells: [12, 13, 18], brightness: 420, bellEvery: 11 },
};

type People = Civilization['doctrine'];

/** How each people sounds: glass, iron and a whisper. */
const VOICES: Record<People, { base: number; wave: OscillatorType; mouth: number; breath: number; length: number; loud: number }> = {
  cientifica: { base: 392, wave: 'triangle', mouth: 1.45, breath: 0.05, length: 0.13, loud: 0.17 },
  industrial: { base: 82, wave: 'sawtooth', mouth: 0.72, breath: 0.16, length: 0.12, loud: 0.34 },
  cautelosa: { base: 174, wave: 'sine', mouth: 1.05, breath: 0.85, length: 0.15, loud: 0.3 },
};
/** What makes a vowel that vowel, whoever says it. */
const MOUTH: Record<string, [number, number]> = { a: [780, 1250], e: [480, 1850], i: [310, 2250], o: [480, 900], u: [340, 760] };
/** Height, how much it goes up and down, where it falls, loudness and trembling. */
const TONE: Record<CallMood, { high: number; play: number; slide: number; loud: number; shiver: number }> = {
  contento: { high: 1.14, play: 0.2, slide: 1.08, loud: 1, shiver: 0 },
  tranquilo: { high: 1, play: 0.09, slide: 0.98, loud: 0.85, shiver: 0 },
  enfadado: { high: 1.1, play: 0.1, slide: 0.84, loud: 1.5, shiver: 0 },
  asustado: { high: 1.28, play: 0.14, slide: 1.04, loud: 0.65, shiver: 0.07 },
  triste: { high: 0.84, play: 0.05, slide: 0.86, loud: 0.65, shiver: 0.015 },
  desconfiado: { high: 0.9, play: 0.05, slide: 1, loud: 0.6, shiver: 0 },
  burlon: { high: 1.08, play: 0.32, slide: 1.16, loud: 1, shiver: 0 },
  orgulloso: { high: 0.95, play: 0.07, slide: 0.95, loud: 1.15, shiver: 0 },
};

/**
 * What the real voices are made of. Slower means deeper and bigger: it is how a body sounds, so it is
 * more natural than changing only the note.
 */
const CHESTS: Record<People, { speed: number; low: number; high: number; grit: number; double: number; room: number }> = {
  cientifica: { speed: 1.07, low: -3, high: 3, grit: 0, double: 0.16, room: 0.1 },
  industrial: { speed: 0.86, low: 6, high: -1, grit: 0.22, double: 0, room: 0.13 },
  cautelosa: { speed: 0.97, low: 1, high: 2, grit: 0, double: 0.08, room: 0.26 },
};
/** The neural voices are different people already: only a touch of each world is left. */
const NATURAL: typeof CHESTS = {
  cientifica: { speed: 1.02, low: -2, high: 2, grit: 0, double: 0.07, room: 0.07 },
  industrial: { speed: 0.93, low: 4, high: 0, grit: 0.09, double: 0, room: 0.09 },
  cautelosa: { speed: 0.98, low: 1, high: 1.5, grit: 0, double: 0.04, room: 0.17 },
};

/** Somebody who is talking with a real voice. */
export interface VoiceLine {
  /** What has reached the ears, in seconds of the recording. */
  seconds(): number;
  done(): boolean;
  pause(): void;
  resume(): void;
  stop(): void;
}

const CHORD_SECONDS = 13;
const pitch = (note: number) => 440 * 2 ** ((note - 69) / 12);

class SoundStage {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private music!: GainNode;
  private echo!: ConvolverNode;
  private noise!: AudioBuffer;
  /** The real voices go apart: they can be heard without music. */
  private mouth!: GainNode;
  private cabin!: ConvolverNode;
  private talkers = 0;
  private on = false;
  private volume = 0.6;
  private mood: MusicMood = 'calma';
  private chordAt = 0;
  private bellAt = 0;
  private step = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastPlayed = new Map<Effect, number>();

  /** Browsers only allow sound after the person has touched the page. */
  setEnabled(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    if (on) {
      try {
        this.prepare();
      } catch {
        this.on = false;
        return;
      }
      void this.ctx!.resume();
      this.chordAt = this.bellAt = this.ctx!.currentTime + 0.1;
      this.timer ??= setInterval(() => this.compose(), 500);
    } else {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      const ctx = this.ctx;
      if (!ctx) return;
      this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
      this.rest();
    }
    this.applyVolume();
  }

  /** With nothing to play, the sound card rests. */
  private rest(): void {
    setTimeout(() => {
      if (!this.on && this.talkers === 0) void this.ctx?.suspend();
    }, 1500);
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyVolume();
  }

  setMood(mood: MusicMood): void {
    this.mood = mood;
  }

  private applyVolume(): void {
    if (this.ctx) this.mouth.gain.setTargetAtTime(1.25 * this.volume ** 1.2, this.ctx.currentTime, 0.1);
    if (!this.ctx || !this.on) return;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setTargetAtTime(this.volume ** 1.6, this.ctx.currentTime, 0.4);
  }

  private prepare(): void {
    if (this.ctx) return;
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    this.master.connect(limiter).connect(ctx.destination);
    this.music = ctx.createGain();
    this.music.gain.value = 0.5;
    this.music.connect(this.master);

    // Echo of a very large place
    const length = Math.floor(ctx.sampleRate * 4.5);
    const room = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = room.getChannelData(c);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.2;
    }
    this.echo = ctx.createConvolver();
    this.echo.buffer = room;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.echo.connect(wet).connect(this.master);

    // And of the room of a call, which is small
    this.mouth = ctx.createGain();
    this.mouth.gain.value = 1.25 * this.volume ** 1.2;
    this.mouth.connect(limiter);
    const small = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 0.7), ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = small.getChannelData(c);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 5;
    }
    this.cabin = ctx.createConvolver();
    this.cabin.buffer = small;
    this.cabin.connect(this.mouth);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  }

  /** Writes the music a few seconds ahead. */
  private compose(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const mood = MOODS[this.mood];
    if (this.chordAt < now + 1) {
      const at = Math.max(now, this.chordAt);
      const chord = mood.chords[this.step++ % mood.chords.length];
      chord.forEach((n, i) => this.pad(mood.root + n, at + i * 0.7, mood.brightness));
      this.pad(mood.root + chord[0] - 12, at, 260, 0.9);
      this.chordAt = at + CHORD_SECONDS;
    }
    if (this.bellAt < now + 1) {
      const at = Math.max(now, this.bellAt);
      const note = mood.root + 12 + mood.bells[Math.floor(Math.random() * mood.bells.length)];
      this.bell(note, at + Math.random(), 0.05 + Math.random() * 0.05);
      this.bellAt = at + mood.bellEvery * (0.6 + Math.random());
    }
  }

  private pad(note: number, at: number, brightness: number, loudness = 0.55): void {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.11 * loudness, at + 5);
    gain.gain.setValueAtTime(0.11 * loudness, at + CHORD_SECONDS - 3);
    gain.gain.linearRampToValueAtTime(0, at + CHORD_SECONDS + 5);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.6;
    filter.frequency.setValueAtTime(brightness * 0.5, at);
    filter.frequency.linearRampToValueAtTime(brightness * 1.5, at + CHORD_SECONDS * 0.6);
    filter.frequency.linearRampToValueAtTime(brightness * 0.5, at + CHORD_SECONDS + 5);
    filter.connect(gain);
    gain.connect(this.music);
    gain.connect(this.echo);
    for (const detune of [-7, 6]) {
      const osc = ctx.createOscillator();
      osc.type = detune < 0 ? 'triangle' : 'sawtooth';
      osc.frequency.value = pitch(note);
      osc.detune.value = detune;
      osc.connect(filter);
      osc.start(at);
      osc.stop(at + CHORD_SECONDS + 5.2);
    }
  }

  private bell(note: number, at: number, loudness: number, length = 3.5): void {
    const ctx = this.ctx!;
    for (const [ratio, level] of [[1, 1], [2.76, 0.32], [5.4, 0.1]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = pitch(note) * ratio;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(loudness * level, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length / ratio ** 0.5);
      osc.connect(gain);
      gain.connect(this.master);
      gain.connect(this.echo);
      osc.start(at);
      osc.stop(at + length);
    }
  }

  private rush(at: number, length: number, from: number, to: number, loudness: number, attack: number): void {
    const ctx = this.ctx!;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(loudness, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(gain);
    gain.connect(this.master);
    gain.connect(this.echo);
    source.start(at, Math.random() * 2);
    source.stop(at + length);
  }

  private thump(at: number, from: number, to: number, length: number, loudness: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length * 0.7);
    gain.gain.setValueAtTime(loudness, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(this.master);
    osc.start(at);
    osc.stop(at + length);
  }

  /** One syllable of somebody who talks in their own language. `side` goes from -1 to 1. */
  syllable(people: People, vowel: string, mood: CallMood, side: number, asks: boolean): void {
    const ctx = this.ctx;
    if (!this.on || !ctx || ctx.state !== 'running') return;
    const at = ctx.currentTime + 0.01;
    const voice = VOICES[people];
    const tone = TONE[mood];
    const long = voice.length * (mood === 'triste' ? 1.5 : mood === 'enfadado' ? 0.85 : 1) * (0.85 + Math.random() * 0.4);
    const from = voice.base * tone.high * (1 + (Math.random() - 0.5) * 2 * tone.play) * (asks ? 1.18 : 1);
    const out = ctx.createGain();
    const loud = voice.loud * tone.loud * 1.5;
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(loud, at + 0.018);
    out.gain.setValueAtTime(loud, at + long * 0.55);
    out.gain.linearRampToValueAtTime(0, at + long);
    const pan = ctx.createStereoPanner();
    pan.pan.value = side * 0.5;
    out.connect(pan);
    pan.connect(this.master);
    const far = ctx.createGain();
    far.gain.value = 0.16;
    pan.connect(far).connect(this.echo);

    const [low, high] = MOUTH[vowel] ?? MOUTH.a;
    const mouths = [low, high].map((f, i) => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = f * voice.mouth;
      filter.Q.value = i ? 9 : 5;
      const level = ctx.createGain();
      level.gain.value = i ? 0.6 : 1;
      filter.connect(level).connect(out);
      return filter;
    });
    const throat = ctx.createOscillator();
    throat.type = voice.wave;
    throat.frequency.setValueAtTime(from, at);
    throat.frequency.linearRampToValueAtTime(from * (asks ? 1.25 : tone.slide), at + long);
    for (const filter of mouths) throat.connect(filter);
    // Without it, glass and whispers would hardly have a note
    const body = ctx.createGain();
    body.gain.value = people === 'industrial' ? 0.12 : 0.34;
    throat.connect(body).connect(out);
    throat.start(at);
    throat.stop(at + long + 0.02);
    if (tone.shiver > 0) {
      const shake = ctx.createOscillator();
      const depth = ctx.createGain();
      shake.frequency.value = 17;
      depth.gain.value = from * tone.shiver;
      shake.connect(depth).connect(throat.frequency);
      shake.start(at);
      shake.stop(at + long + 0.02);
    }
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    const breath = ctx.createGain();
    breath.gain.value = voice.breath;
    for (const filter of mouths) air.connect(breath).connect(filter);
    air.start(at, Math.random() * 2.5, long + 0.02);
  }

  /** From a file to something that can be played. It does not need permission to sound. */
  decode(data: ArrayBuffer): Promise<AudioBuffer> {
    return new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
  }

  /** Plays a real voice. Nothing if the browser does not let it sound yet. */
  async voice(buffer: AudioBuffer, people: People, side: number, natural = false): Promise<VoiceLine | null> {
    try {
      this.prepare();
    } catch {
      return null;
    }
    const ctx = this.ctx!;
    const awake = () => ctx.state === 'running';
    if (!awake()) await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]);
    if (!awake()) return null;

    const body = (natural ? NATURAL : CHESTS)[people];
    const entry = ctx.createGain();
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 190;
    low.gain.value = body.low;
    const high = ctx.createBiquadFilter();
    high.type = 'highshelf';
    high.frequency.value = 3200;
    high.gain.value = body.high;
    const pan = ctx.createStereoPanner();
    pan.pan.value = side * 0.35;
    entry.connect(low).connect(high).connect(pan).connect(this.mouth);
    const far = ctx.createGain();
    far.gain.value = body.room;
    pan.connect(far).connect(this.cabin);
    if (body.grit > 0) {
      // A throat of iron, only under the voice
      const shaper = ctx.createWaveShaper();
      shaper.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 7));
      const dull = ctx.createBiquadFilter();
      dull.type = 'lowpass';
      dull.frequency.value = 650;
      const level = ctx.createGain();
      level.gain.value = body.grit;
      entry.connect(shaper).connect(dull).connect(level).connect(pan);
    }
    if (body.double > 0) {
      const late = ctx.createDelay(0.1);
      late.delayTime.value = 0.017;
      const level = ctx.createGain();
      level.gain.value = body.double;
      high.connect(late).connect(level).connect(pan);
    }

    let source: AudioBufferSourceNode | null = null;
    let startedAt = 0;
    let offset = 0;
    let over = false;
    this.talkers++;
    this.duck();
    const begin = () => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.playbackRate.value = body.speed;
      s.connect(entry);
      startedAt = ctx.currentTime + 0.02;
      s.start(startedAt, offset);
      s.onended = () => s === source && end();
      source = s;
    };
    const end = () => {
      if (over) return;
      over = true;
      source = null;
      this.talkers--;
      this.duck();
      // The echo needs a moment
      setTimeout(() => pan.disconnect(), 900);
      if (!this.on) this.rest();
    };
    // Wireless headphones are late: the letters wait for the ears
    const played = () => Math.max(0, ctx.currentTime - startedAt - (ctx.outputLatency || 0)) * body.speed;
    begin();
    return {
      seconds: () => offset + (source ? played() : 0),
      done: () => over,
      pause: () => {
        if (over || !source) return;
        offset += played();
        const s = source;
        source = null;
        s.stop();
      },
      resume: () => {
        if (!over && !source) begin();
      },
      stop: () => {
        const s = source;
        end();
        if (!s) return;
        entry.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
        s.stop(ctx.currentTime + 0.08);
      },
    };
  }

  /** The music lowers its voice while somebody talks. */
  private duck(): void {
    this.music.gain.setTargetAtTime(this.talkers > 0 ? 0.2 : 0.5, this.ctx!.currentTime, 0.35);
  }

  /** A single bell, for the minigames. */
  note(note: number): void {
    const ctx = this.ctx;
    if (this.on && ctx && ctx.state === 'running') this.bell(note, ctx.currentTime + 0.01, 0.1, 1.1);
  }

  /** `strength` goes from 0 to 1; `delay` is in seconds. */
  play(effect: Effect, strength = 1, delay = 0): void {
    const ctx = this.ctx;
    if (!this.on || !ctx || ctx.state !== 'running') return;
    const at = ctx.currentTime + delay + 0.02;
    // In fast time many things happen at once; one of each kind is enough
    if (at - (this.lastPlayed.get(effect) ?? -9) < 0.6) return;
    this.lastPlayed.set(effect, at);
    const s = Math.max(0.05, Math.min(1, strength));
    switch (effect) {
      case 'impacto':
        this.thump(at, 95, 26, 2.2, 0.75 * s);
        this.rush(at, 3.4, 2600, 70, 0.6 * s, 0.015);
        break;
      case 'escudo':
        this.thump(at, 150, 60, 0.7, 0.3 * s);
        [72, 79, 84, 91].forEach((n, i) => this.bell(n, at + i * 0.045, 0.11 * s, 2.4));
        break;
      case 'despegue':
        this.rush(at, 8.5, 180, 900, 0.42 * s, 2.4);
        this.thump(at, 44, 34, 7, 0.26 * s);
        break;
      case 'mensaje':
        this.bell(84, at, 0.05 * s, 1.2);
        this.bell(91, at + 0.11, 0.04 * s, 1.2);
        break;
      case 'etapa':
        [60, 64, 67, 72, 76].forEach((n, i) => this.bell(n, at + i * 0.16, 0.11 * s, 4));
        break;
      case 'dilema':
        this.bell(67, at, 0.12 * s, 4);
        this.bell(74, at + 0.35, 0.1 * s, 4);
        break;
      case 'fallo':
        this.thump(at, 120, 38, 0.6, 0.4 * s);
        this.rush(at, 0.5, 900, 120, 0.18 * s, 0.01);
        break;
      case 'logro':
        [67, 72, 76, 79].forEach((n, i) => this.bell(n, at + i * 0.07, 0.1 * s, 2));
        break;
      case 'lanzar':
        this.rush(at, 0.9, 300, 2200, 0.2 * s, 0.05);
        break;
      case 'voz':
        for (let i = 0; i < 9; i++) this.thump(at + 1.1 + i * 0.52, 62 - (i % 3) * 9, 34, 0.75, 0.32 * s);
        this.rush(at + 0.9, 5.2, 140, 420, 0.3 * s, 1.4);
        break;
      case 'guardar':
        this.bell(79, at, 0.06 * s, 1.4);
        break;
    }
  }
}

export const sound = new SoundStage();

/** The mood of the music, from what is going on. */
export function musicMood(state: SimulationSnapshot): MusicMood {
  const civs = CIV_IDS.map((id) => state.civilizations[id]).filter((c) => !c.defeated);
  const recentHit = state.strikes?.some((s) => s.kind !== 'asteroide' && s.kind !== 'milagro' && state.year - s.year < 60);
  if (recentHit || state.vessels.some((v) => v.kind === 'rkv' && !v.arrived)) return 'guerra';
  const contacts = civs.flatMap((c) => Object.values(c.knownContacts));
  if (
    civs.some((c) => c.politicalState === 'Guerra Civil' || c.politicalState === 'Crisis Nuclear') ||
    contacts.some((c) => c && c.hostility > 0.6)
  ) {
    return 'tension';
  }
  return contacts.length === 0 ? 'soledad' : 'calma';
}
