import { AUTOSAVE_KEY, CIV_IDS } from '../sim/constants';
import type { CivId, SimulationSnapshot } from '../types/simulation';

/*
 * Saved games. They live in the browser's database, which holds far more than the few megabytes of
 * localStorage, and they are compressed to about a tenth of their size.
 */

const DB_NAME = 'observatorio_galactico';
const STORE = 'partidas';
/** The game in progress. The rest are copies that the person, or a reset, put aside. */
export const CURRENT_GAME = 'actual';

export interface SaveInfo {
  id: string;
  name: string;
  year: number;
  savedAt: number;
  worlds: Record<CivId, number>;
  /** Compressed size. */
  bytes: number;
  /** Only in the points of the past that the app keeps by itself, to go back to them. */
  moment?: { branch: string; question?: string; chosen?: string };
}

interface SaveRecord extends SaveInfo {
  data: Blob;
  gzip: boolean;
}

let database: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => (database = null);
      db.onversionchange = () => {
        db.close();
        database = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('El almacén está ocupado en otra pestaña'));
  });
  database.catch(() => (database = null));
  return database;
}

/** Runs one operation and waits until it is really on disk. */
async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const request = action(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('No se ha podido completar'));
  });
}

async function pack(text: string): Promise<{ data: Blob; gzip: boolean }> {
  const plain = new Blob([text]);
  if (typeof CompressionStream === 'undefined') return { data: plain, gzip: false };
  const stream = plain.stream().pipeThrough(new CompressionStream('gzip'));
  return { data: await new Response(stream).blob(), gzip: true };
}

async function unpack(record: SaveRecord): Promise<SimulationSnapshot> {
  const stream = record.gzip ? record.data.stream().pipeThrough(new DecompressionStream('gzip')) : record.data.stream();
  return JSON.parse(await new Response(stream).text()) as SimulationSnapshot;
}

export async function saveGame(
  id: string,
  name: string,
  state: SimulationSnapshot,
  moment?: SaveInfo['moment']
): Promise<void> {
  // Everything about the game is read before the first wait, because it keeps on changing
  const text = JSON.stringify(state);
  const year = state.year;
  const worlds = Object.fromEntries(
    CIV_IDS.map((civ) => [civ, state.civilizations[civ].inhabitedSystemIds.length])
  ) as Record<CivId, number>;
  const { data, gzip } = await pack(text);
  const record: SaveRecord = { id, name, year, worlds, savedAt: Date.now(), bytes: data.size, data, gzip, moment };
  await run('readwrite', (store) => store.put(record));
}

/** Keeps a copy of the game apart from the one in progress. */
export function keepCopy(name: string, state: SimulationSnapshot): Promise<void> {
  return saveGame(`copia-${Date.now()}`, name, state);
}

export async function loadGame(id: string): Promise<SimulationSnapshot | null> {
  const record = await run<SaveRecord | undefined>('readonly', (store) => store.get(id));
  return record ? unpack(record) : null;
}

export async function listGames(): Promise<SaveInfo[]> {
  const records = await run<SaveRecord[]>('readonly', (store) => store.getAll());
  return records
    .filter((r) => r.id !== CURRENT_GAME && !r.moment)
    .map(({ data: _data, gzip: _gzip, ...info }) => info)
    .sort((a, b) => b.savedAt - a.savedAt);
}

// ------------------------------------------------------------------ Going back in time

const MOMENTS_PER_BRANCH = 14;
const MOMENTS_IN_ALL = 60;

export const newBranch = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

async function allMoments(): Promise<SaveInfo[]> {
  const records = await run<SaveRecord[]>('readonly', (store) => store.getAll());
  return records.filter((r) => r.moment).map(({ data: _data, gzip: _gzip, ...info }) => info);
}

/** Keeps this instant, to be able to return to it. Decisions are remembered with what was chosen. */
export async function keepMoment(state: SimulationSnapshot, decision?: { question: string; chosen: string }): Promise<void> {
  const branch = (state.branch ??= newBranch());
  state.lastMomentYear = state.year;
  await saveGame(`momento-${Date.now()}`, `Año ${Math.floor(state.year)}`, state, { branch, ...decision });
  await thinMoments(branch);
}

/** Few and well spread: the one that adds the least goes first, and decisions are worth more. */
async function thinMoments(branch: string): Promise<void> {
  const all = await allMoments();
  const mine = all.filter((m) => m.moment!.branch === branch).sort((a, b) => a.year - b.year);
  while (mine.length > MOMENTS_PER_BRANCH) {
    let least = 1;
    let leastValue = Infinity;
    for (let i = 1; i < mine.length - 1; i++) {
      const value = (mine[i + 1].year - mine[i - 1].year) * (mine[i].moment!.question ? 3 : 1);
      if (value < leastValue) [least, leastValue] = [i, value];
    }
    await deleteGame(mine[least].id);
    mine.splice(least, 1);
  }
  const others = all.filter((m) => m.moment!.branch !== branch).sort((a, b) => a.savedAt - b.savedAt);
  for (const old of others.slice(0, Math.max(0, others.length + mine.length - MOMENTS_IN_ALL))) await deleteGame(old.id);
}

/** The instants of this game's past, newest first, including those from before it split off. */
export async function listMoments(state: SimulationSnapshot): Promise<SaveInfo[]> {
  const limits = new Map((state.lineage ?? []).map((l) => [l.branch, l.until]));
  if (state.branch) limits.set(state.branch, state.year);
  return (await allMoments())
    .filter((m) => m.year <= (limits.get(m.moment!.branch) ?? -1))
    .sort((a, b) => b.year - a.year);
}

export async function deleteGame(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id));
}

/** A game that cannot be opened is put aside instead of being overwritten by the next autosave. */
async function setAsideDamaged(): Promise<void> {
  const record = await run<SaveRecord | undefined>('readonly', (store) => store.get(CURRENT_GAME));
  if (!record) return;
  await run('readwrite', (store) => store.put({ ...record, id: `danada-${Date.now()}`, name: 'Partida que no se pudo abrir' }));
}

function loadOldAutosave(): SimulationSnapshot | null {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    return raw ? (JSON.parse(raw) as SimulationSnapshot) : null;
  } catch {
    return null;
  }
}

/**
 * The game to go on with. Games from before this storage existed are still in localStorage; that
 * copy is left untouched, and only used while there is nothing newer.
 */
export async function restoreGame(): Promise<{ game: SimulationSnapshot | null; damaged: boolean }> {
  try {
    const game = await loadGame(CURRENT_GAME);
    if (game) return { game, damaged: false };
  } catch (error) {
    console.warn('No se ha podido abrir la partida guardada:', error);
    await setAsideDamaged().catch(() => {});
    return { game: loadOldAutosave(), damaged: true };
  }
  return { game: loadOldAutosave(), damaged: false };
}
