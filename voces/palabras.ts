/*
 * The neural voices do not say when each word begins. It is worked out from the sound: the commas are
 * looked for among the silences that were really made, and between two of them every word takes the
 * time of its syllables.
 */

/** A piece of sound, in samples from -1 to 1. */
export interface Sound {
  samples: Float32Array;
  rate: number;
}

const STEP = 100;

/** How loud it is every hundredth of a second. */
export function levels({ samples, rate }: Sound): number[] {
  const out: number[] = [];
  const step = rate / STEP;
  for (let at = 0; at < samples.length; at += step) {
    const from = Math.round(at);
    const to = Math.min(samples.length, Math.round(at + step));
    let sum = 0;
    for (let i = from; i < to; i++) sum += samples[i] * samples[i];
    out.push(Math.sqrt(sum / Math.max(1, to - from)));
  }
  return out;
}

/** How long a word takes, counted in letters that sound. */
export function weight(word: string): number {
  const plain = word.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const digits = plain.match(/[1-9]/g)?.length ?? 0;
  const syllables = plain.match(/[aeiou]+/g)?.length ?? 0;
  const others = plain.replace(/[^a-z]/g, '').replace(/[aeiouh]/g, '').length;
  return 0.25 + syllables * 1.25 + others * 0.75 + digits * 5;
}

/** Second in which each word begins. `words` are written as they are said. */
export function wordStarts(words: string[], sound: Sound): number[] {
  const level = levels(sound);
  const quiet = Math.max(...level, 1e-6) * 0.035;
  let first = level.findIndex((v) => v > quiet);
  if (first < 0) return words.map(() => 0);
  let last = level.length;
  while (last > first && level[last - 1] <= quiet) last--;

  const silences: Array<[from: number, to: number]> = [];
  for (let i = first; i < last; i++) {
    let j = i;
    while (j < last && level[j] <= quiet) j++;
    if (j - i >= 5) silences.push([i, j]);
    i = Math.max(i, j);
  }

  const size = words.map(weight);
  const until = (i: number) => size.slice(0, i).reduce((n, v) => n + v, 0);
  const total = until(words.length);
  // Words after which there should be a silence
  const breaks = words.flatMap((w, i) => (i < words.length - 1 && /[,;:.!?…—)]$/.test(w) ? [i + 1] : []));
  // The longest silences are the ones of the commas: without them, this is the pace
  const rests = silences.map(([a, b]) => b - a).sort((a, b) => b - a).slice(0, breaks.length).reduce((n, v) => n + v, 0);
  const pace = Math.max(1, last - first - rests) / total;

  // Each comma with its silence, or with none, whatever makes the pace most even
  interface Path {
    cost: number;
    word: number;
    at: number;
    silence: number;
    anchors: Array<[word: number, from: number, to: number]>;
  }
  const uneven = (from: Path, word: number, at: number) => {
    const due = (until(word) - until(from.word)) * pace;
    return (at - from.at - due) ** 2 / Math.max(8, due);
  };
  let paths: Path[] = [{ cost: 0, word: 0, at: first, silence: -1, anchors: [] }];
  for (const word of breaks) {
    const next: Path[] = [];
    for (const p of paths) {
      next.push({ ...p, cost: p.cost + 6 });
      for (let s = p.silence + 1; s < silences.length; s++) {
        const [a, b] = silences[s];
        next.push({ cost: p.cost + uneven(p, word, a) - Math.min(30, b - a) * 0.25, word, at: b, silence: s, anchors: [...p.anchors, [word, a, b]] });
      }
    }
    // The best way of reaching each silence is enough
    const best = new Map<number, Path>();
    for (const p of next) if (!best.has(p.silence) || best.get(p.silence)!.cost > p.cost) best.set(p.silence, p);
    paths = [...best.values()];
  }
  const chosen = paths.map((p) => ({ p, cost: p.cost + uneven(p, words.length, last) })).sort((a, b) => a.cost - b.cost)[0].p;

  // Compared with real times, the estimate comes a little late
  const late = 0.04;
  const starts: number[] = [];
  let [word, at] = [0, first];
  for (const [end, from, to] of [...chosen.anchors, [words.length, last, last] as [number, number, number]]) {
    const all = until(end) - until(word);
    for (let i = word; i < end; i++) starts.push(Math.max(0, (at + ((until(i) - until(word)) / all) * (from - at)) / STEP - (i > 0 ? late : 0)));
    [word, at] = [end, to];
  }
  return starts;
}
