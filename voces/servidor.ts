import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import { createInterface } from 'readline';
import { fileURLToPath } from 'url';
import type { Plugin } from 'vite';
import { NeuralVoices, type Word } from './neuronales';

/*
 * The voices of the civilizations. The game asks for a sentence and gets the sound and the moment in
 * which every word begins, so the letters and the lips can follow it. Everything is made in this
 * computer: with the neural voices of `voces/motor` or, without them, with the ones Windows has.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

interface WindowsVoice {
  nombre: string;
  mujer: boolean;
}
interface Spoken {
  wav: Buffer;
  neural: boolean;
  /** Letter of the sentence and second in which it sounds. */
  marks: Array<[number, number]>;
}

export type Who = 'cientifica' | 'industrial' | 'cautelosa';
/** Who lends the voice to each people, best first, and how fast they talk. */
const CAST: Record<Who, { prefer: string[]; woman: boolean; rate: number; pitch: number }> = {
  cientifica: { prefer: ['Laura', 'Elvira', 'Sabina'], woman: true, rate: 1.06, pitch: 2 },
  // The game plays this one slower, which makes the chest bigger: here it has to hurry
  industrial: { prefer: ['Pablo', 'Alvaro', 'Raul'], woman: false, rate: 1.16, pitch: -4 },
  cautelosa: { prefer: ['Helena', 'Sabina'], woman: true, rate: 0.98, pitch: -7 },
};
const MOOD: Record<string, { rate: number; pitch: number; pause: number }> = {
  contento: { rate: 1.06, pitch: 6, pause: 0.26 },
  tranquilo: { rate: 1, pitch: 0, pause: 0.34 },
  enfadado: { rate: 1.1, pitch: 4, pause: 0.2 },
  asustado: { rate: 1.14, pitch: 9, pause: 0.22 },
  triste: { rate: 0.88, pitch: -7, pause: 0.5 },
  desconfiado: { rate: 0.94, pitch: -4, pause: 0.42 },
  burlon: { rate: 1.02, pitch: 7, pause: 0.34 },
  orgulloso: { rate: 0.95, pitch: -3, pause: 0.38 },
};

/** How a word is said, when it is not said as it is written. It is always one word for one word. */
function aloud(word: string): string {
  return word
    .replace(/vesper/gi, 'Vésper')
    .replace(/aethel/gi, 'Étel')
    // Names without vowels would be spelled letter by letter
    .replace(/([bcdfghjklmnpqrstvwxz])y(?=[bcdfghjklmnpqrstvwxz]|\b)/gi, '$1i')
    .replace(/ll\b/gi, 'l')
    .replace(/[&<>"«»]/g, '');
}

/** Each word is changed for one word, so its place in the sentence is never lost. */
const spell = (text: string): Word[] => [...text.matchAll(/\S+/g)].map((m) => ({ at: m.index, said: aloud(m[0]) || ',' }));

class WindowsVoices {
  private ps: ChildProcessWithoutNullStreams | null = null;
  private waiting: Array<(answer: any) => void> = [];
  private ready: Promise<WindowsVoice[]> | null = null;
  private line: Promise<unknown> = Promise.resolve();

  /** The voices there are in Spanish. None at all outside Windows. */
  voices(): Promise<WindowsVoice[]> {
    this.ready ??= new Promise((resolve) => {
      if (process.platform !== 'win32') return resolve([]);
      const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'hablar.ps1')], { windowsHide: true });
      this.ps = ps;
      this.waiting = [(a) => resolve(a?.voces ?? [])];
      createInterface({ input: ps.stdout }).on('line', (text) => {
        let answer: any = null;
        try {
          answer = JSON.parse(Buffer.from(text, 'base64').toString('utf8'));
        } catch {
          // A line that is not ours
          return;
        }
        this.waiting.shift()?.(answer);
      });
      const gone = () => {
        if (this.ps !== ps) return;
        this.ps = null;
        this.ready = null;
        for (const tell of this.waiting.splice(0)) tell(null);
      };
      ps.on('error', gone);
      ps.on('exit', gone);
      ps.stdin.on('error', () => {});
    });
    return this.ready;
  }

  close(): void {
    this.ps?.stdin.end();
  }

  say(who: Who, mood: string, text: string): Promise<Spoken | null> {
    // One at a time: the answers come back in order
    const turn = this.line.then(() => this.make(who, mood, text)).catch(() => null);
    this.line = turn;
    return turn;
  }

  private async make(who: Who, mood: string, text: string): Promise<Spoken | null> {
    const voices = await this.voices();
    if (!this.ps || voices.length === 0) return null;
    const part = CAST[who];
    const tone = MOOD[mood] ?? MOOD.tranquilo;
    const voice =
      part.prefer.map((name) => voices.find((v) => v.nombre.includes(name))).find(Boolean) ?? voices.find((v) => v.mujer === part.woman) ?? voices[0];

    const words = spell(text);
    const starts: number[] = [];
    let said = '';
    for (const w of words) {
      starts.push(said.length);
      said += `${w.said} `;
    }
    const sign = (n: number) => `${n < 0 ? '' : '+'}${n}%`;
    const head = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="es-ES"><prosody rate="${(part.rate * tone.rate).toFixed(2)}" pitch="${sign(part.pitch + tone.pitch)}">`;
    const ask = { voz: voice.nombre, ssml: `${head}${said}</prosody></speak>` };
    const answer = await new Promise<any>((resolve) => {
      this.waiting.push(resolve);
      this.ps!.stdin.write(`${Buffer.from(JSON.stringify(ask)).toString('base64')}\n`);
    });
    if (!answer?.wav) return null;
    const marks: Array<[number, number]> = [];
    for (const [place, second] of answer.marcas as Array<[number, number]>) {
      let i = starts.length - 1;
      while (i > 0 && starts[i] > place - head.length) i--;
      if (words[i] && marks[marks.length - 1]?.[0] !== words[i].at) marks.push([words[i].at, second]);
    }
    return { ...tidy(Buffer.from(answer.wav, 'base64'), marks, tone.pause), neural: false };
  }
}

/**
 * These voices leave very long silences, as if they were reading. People who talk do not: silences are
 * cut to size and everybody ends up equally loud.
 */
export function tidy(wav: Buffer, marks: Array<[number, number]>, pause: number): Omit<Spoken, 'neural'> {
  let at = 12;
  let rate = 16000;
  let data = wav.subarray(44);
  while (at + 8 <= wav.length) {
    const name = wav.toString('latin1', at, at + 4);
    const size = wav.readUInt32LE(at + 4);
    if (name === 'fmt ') rate = wav.readUInt32LE(at + 12);
    if (name === 'data') {
      data = wav.subarray(at + 8, Math.min(wav.length, at + 8 + size));
      break;
    }
    at += 8 + size + (size % 2);
  }
  const total = data.length >> 1;
  const sample = (i: number) => data.readInt16LE(i * 2);
  const step = Math.round(rate / 100);
  const quiet: boolean[] = [];
  let energy = 0;
  let loudSteps = 0;
  let peak = 1;
  for (let i = 0; i < total; i += step) {
    let sum = 0;
    const end = Math.min(total, i + step);
    for (let j = i; j < end; j++) {
      const v = sample(j);
      sum += v * v;
      peak = Math.max(peak, Math.abs(v));
    }
    const level = Math.sqrt(sum / (end - i));
    quiet.push(level < 90);
    if (level >= 90) {
      energy += level * level;
      loudSteps++;
    }
  }
  // What stays, and how much has been taken away before each moment
  const keep: Array<[number, number]> = [];
  const cuts: Array<[number, number]> = [];
  const most = Math.round(pause * 100);
  let i = 0;
  while (i < quiet.length) {
    let j = i;
    while (j < quiet.length && quiet[j] === quiet[i]) j++;
    if (!quiet[i]) keep.push([i, j]);
    else {
      const left = i === 0 ? 2 : j === quiet.length ? 6 : Math.min(j - i, most);
      const stays = Math.min(left, j - i);
      // The end of the silence is kept: it is where the next word takes its breath
      if (stays > 0) keep.push([j - stays, j]);
      if (j - i > stays) cuts.push([j - stays, j - i - stays]);
    }
    i = j;
  }
  const gain = Math.min(0.92 * 32767 / peak, 4200 / Math.max(1, Math.sqrt(energy / Math.max(1, loudSteps))));
  const length = keep.reduce((n, [a, b]) => n + Math.min(total, b * step) - Math.min(total, a * step), 0);
  const out = Buffer.alloc(44 + length * 2);
  let w = 44;
  for (const [a, b] of keep) {
    for (let k = a * step; k < Math.min(total, b * step); k++) {
      out.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sample(k) * gain))), w);
      w += 2;
    }
  }
  out.write('RIFF', 0, 'latin1');
  out.writeUInt32LE(36 + length * 2, 4);
  out.write('WAVEfmt ', 8, 'latin1');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20);
  out.writeUInt16LE(1, 22);
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write('data', 36, 'latin1');
  out.writeUInt32LE(length * 2, 40);
  const moved = marks.map(([letter, second]): [number, number] => {
    const gone = cuts.reduce((n, [from, much]) => (from <= second * 100 + 1 ? n + much : n), 0);
    return [letter, Math.max(0, Math.round((second - gone / 100) * 1000) / 1000)];
  });
  return { wav: out, marks: moved };
}

/** Gives the game `/api/voz`, both while developing and with the built version. */
export function voicePlugin(): Plugin {
  const windows = new WindowsVoices();
  const neural = new NeuralVoices();
  const say = async (who: Who, mood: string, text: string): Promise<Spoken | null> => {
    const tone = MOOD[mood] ?? MOOD.tranquilo;
    const good = await neural.say(who, tone, spell(text)).catch(() => null);
    return good ? { ...tidy(good.wav, good.marks, tone.pause), neural: true } : windows.say(who, mood, text);
  };
  const made = new Map<string, Promise<Spoken | null>>();

  const answer = async (req: IncomingMessage, res: ServerResponse) => {
    const ask = new URL(req.url ?? '/', 'http://localhost').searchParams;
    const text = (ask.get('texto') ?? '').trim().slice(0, 600);
    const who = ask.get('quien') as Who;
    const mood = ask.get('animo') ?? 'tranquilo';
    if (!text || !(who in CAST)) {
      res.statusCode = 400;
      return res.end();
    }
    const key = `${who}|${mood}|${text}`;
    let job = made.get(key);
    if (!job) {
      job = say(who, mood, text);
      made.set(key, job);
      if (made.size > 120) made.delete(made.keys().next().value!);
      void job.then((spoken) => !spoken && made.delete(key));
    }
    const spoken = await job;
    if (!spoken) {
      res.statusCode = 503;
      return res.end();
    }
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Voz', spoken.neural ? 'neuronal' : 'windows');
    res.setHeader('X-Marcas', spoken.marks.map(([letter, second]) => `${letter}:${second}`).join(','));
    return res.end(spoken.wav);
  };

  const attach = (server: { middlewares: { use: (path: string, fn: (req: IncomingMessage, res: ServerResponse) => void) => void }; httpServer: { on(event: 'close', fn: () => void): unknown } | null }) => {
    server.middlewares.use('/api/voz', (req, res) => void answer(req, res));
    server.httpServer?.on('close', () => {
      windows.close();
      neural.close();
    });
    // The first sentence does not have to wait for it
    void windows.voices();
  };
  return {
    name: 'voces-de-las-civilizaciones',
    configureServer: (server) => attach(server as never),
    configurePreviewServer: (server) => attach(server as never),
  };
}
