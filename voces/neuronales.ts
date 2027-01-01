import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import fs from 'fs';
import path from 'path';
import { createInterface } from 'readline';
import { fileURLToPath } from 'url';
import { wordStarts, type Sound } from './palabras';
import type { Who } from './servidor';

/*
 * The good voices: neural networks that were trained with real people and that run here, without
 * internet. They live in `voces/motor`; if that folder is not there, nobody misses it.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODELS = path.join(HERE, 'motor', 'modelos');

/** `speed` evens them out: each one was trained with somebody who talked faster or slower. */
const NEURAL: Record<Who, { folder: string; speaker: number; speed: number; threads: number }> = {
  cientifica: { folder: 'aethel', speaker: 1, speed: 0.94, threads: 2 },
  industrial: { folder: 'kryll', speaker: 0, speed: 0.9, threads: 2 },
  cautelosa: { folder: 'vesper', speaker: 0, speed: 0.78, threads: 6 },
};
/** They take up memory: when nobody has talked for this long, they go. */
const REST = 10 * 60 * 1000;

/** A word, as it is said, and where it was in the sentence. */
export interface Word {
  at: number;
  said: string;
}

class Mouth {
  private child: ChildProcessWithoutNullStreams | null = null;
  private waiting: Array<(answer: any) => void> = [];
  private ready: Promise<boolean> | null = null;
  private line: Promise<unknown> = Promise.resolve();
  private failures = 0;

  constructor(private readonly part: (typeof NEURAL)[Who]) {}

  wake(): Promise<boolean> {
    this.ready ??= new Promise((resolve) => {
      const folder = path.join(MODELS, this.part.folder);
      if (this.failures > 2 || !fs.existsSync(path.join(folder, 'voz.onnx'))) return resolve(false);
      // The engine does not understand folders with accents: it works from inside, with short names
      const child = spawn(process.execPath, [path.join(HERE, 'neuronal.cjs'), this.part.folder, 'espeak-ng-data', String(this.part.threads)], { windowsHide: true, cwd: MODELS });
      this.child = child;
      this.waiting = [(a) => resolve(!!a?.lista)];
      createInterface({ input: child.stdout }).on('line', (text) => {
        let answer: any = null;
        try {
          answer = JSON.parse(text);
        } catch {
          // A line that is not ours
          return;
        }
        this.failures = 0;
        this.waiting.shift()?.(answer);
      });
      // Nobody reads the warnings, but if they pile up it stops
      child.stderr.resume();
      const gone = () => {
        if (this.child !== child) return;
        this.child = null;
        this.ready = null;
        if (this.waiting.length > 0) this.failures++;
        for (const tell of this.waiting.splice(0)) tell(null);
      };
      child.on('error', gone);
      child.on('exit', gone);
      child.stdin.on('error', () => {});
    });
    return this.ready;
  }

  close(): void {
    const child = this.child;
    this.child = null;
    this.ready = null;
    child?.stdin.end();
  }

  /** The sentences of somebody, in order and with nobody in between. */
  say(sentences: string[], speed: number): Promise<Sound[] | null> {
    const turn = this.line
      .then(async () => {
        if (!(await this.wake())) return null;
        const sounds: Sound[] = [];
        for (const texto of sentences) {
          const answer = await new Promise<any>((resolve) => {
            if (!this.child) return resolve(null);
            this.waiting.push(resolve);
            this.child.stdin.write(`${JSON.stringify({ texto, quien: this.part.speaker, ritmo: speed * this.part.speed })}\n`);
          });
          if (!answer?.sonido) return null;
          const raw = Buffer.from(answer.sonido, 'base64');
          sounds.push({ samples: new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), rate: answer.hercios });
        }
        return sounds;
      })
      .catch(() => null);
    this.line = turn;
    return turn;
  }
}

export class NeuralVoices {
  private mouths = Object.fromEntries(Object.entries(NEURAL).map(([who, part]) => [who, new Mouth(part)])) as Record<Who, Mouth>;
  private rest: ReturnType<typeof setTimeout> | undefined;

  close(): void {
    clearTimeout(this.rest);
    for (const mouth of Object.values(this.mouths)) mouth.close();
  }

  async say(who: Who, tone: { rate: number; pitch: number }, words: Word[]): Promise<{ wav: Buffer; marks: Array<[number, number]> } | null> {
    clearTimeout(this.rest);
    this.rest = setTimeout(() => this.close(), REST);
    this.rest.unref();
    // Whoever talks first, the others are about to answer
    for (const mouth of Object.values(this.mouths)) void mouth.wake();

    // Sentence by sentence: that way it is known for sure when each of them begins
    const groups: Word[][] = [[]];
    for (const word of words) {
      groups[groups.length - 1].push(word);
      if (/[.!?…]["')]*$/.test(word.said)) groups.push([]);
    }
    const sentences = groups.filter((g) => g.some((w) => /[\p{L}\p{N}]/u.test(w.said)));
    if (sentences.length === 0) return null;
    // To talk higher, it is played a little faster and said that much slower
    const higher = 1 + tone.pitch * 0.004;
    const sounds = await this.mouths[who].say(sentences.map((g) => g.map((w) => w.said).join(' ')), tone.rate / higher);
    if (!sounds) return null;

    const rate = Math.round(sounds[0].rate * higher);
    const gap = Math.round(rate * 0.5);
    const length = sounds.reduce((n, s) => n + s.samples.length + gap, 0);
    const wav = Buffer.alloc(44 + length * 2);
    wav.write('RIFF', 0, 'latin1');
    wav.writeUInt32LE(36 + length * 2, 4);
    wav.write('WAVEfmt ', 8, 'latin1');
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(rate, 24);
    wav.writeUInt32LE(rate * 2, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36, 'latin1');
    wav.writeUInt32LE(length * 2, 40);
    const marks: Array<[number, number]> = [];
    let from = 0;
    sounds.forEach((sound, i) => {
      const { samples } = sound;
      let peak = 0.01;
      for (const v of samples) peak = Math.max(peak, Math.abs(v));
      for (let k = 0; k < samples.length; k++) wav.writeInt16LE(Math.round((samples[k] / peak) * 16000), 44 + (from + k) * 2);
      wordStarts(sentences[i].map((w) => w.said), { samples, rate }).forEach((second, k) => marks.push([sentences[i][k].at, from / rate + second]));
      from += samples.length + gap;
    });
    return { wav, marks };
  }
}
