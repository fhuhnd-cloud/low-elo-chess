import type {
  BookMoveRaw,
  MoveClassification,
  TrainingStats,
  UserChessComProfile,
} from '../types/chess';

const DB_NAME = 'low-elo-chess-db';
const DB_VERSION = 1;

const STORE_USER_BOOK = 'userBook';
const STORE_META = 'meta';

export type UserBookMap = Record<string, Record<string, BookMoveRaw[]>>;

const DEFAULT_STATS: TrainingStats = {
  gamesPlayed: 0,
  movesAnalyzed: 0,
  accuracyHistory: [],
  classificationCounts: {},
  practicedOpenings: {},
};

let memoryUserBook: UserBookMap = {};
let memoryProfile: UserChessComProfile | null = null;
let memoryStats: TrainingStats = { ...DEFAULT_STATS };

function canUseIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!canUseIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_USER_BOOK)) {
          db.createObjectStore(STORE_USER_BOOK);
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(storeName: string, key: string, value: T): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadUserBook(): Promise<UserBookMap> {
  const stored = await idbGet<UserBookMap>(STORE_USER_BOOK, 'positions');
  if (stored) {
    memoryUserBook = stored;
    return stored;
  }
  return memoryUserBook;
}

export async function mergeIntoUserBook(incoming: UserBookMap): Promise<UserBookMap> {
  const current = await loadUserBook();
  const merged: UserBookMap = { ...current };

  for (const [fen, buckets] of Object.entries(incoming)) {
    const existingBuckets = merged[fen] ? { ...merged[fen] } : {};
    for (const [bucket, moves] of Object.entries(buckets)) {
      const existingMoves = existingBuckets[bucket] ? [...existingBuckets[bucket]] : [];
      const moveMap = new Map<string, BookMoveRaw>();
      for (const m of existingMoves) {
        moveMap.set(m.m, { ...m });
      }
      for (const m of moves) {
        const prev = moveMap.get(m.m);
        if (prev) {
          prev.g += m.g;
          prev.w += m.w;
          prev.d += m.d;
          prev.b += m.b;
        } else {
          moveMap.set(m.m, { ...m });
        }
      }
      existingBuckets[bucket] = Array.from(moveMap.values())
        .sort((a, b) => b.g - a.g)
        .slice(0, 10);
    }
    merged[fen] = existingBuckets;
  }

  memoryUserBook = merged;
  await idbSet(STORE_USER_BOOK, 'positions', merged);
  return merged;
}

export async function clearUserBookData(): Promise<void> {
  memoryUserBook = {};
  memoryProfile = null;
  await idbSet(STORE_USER_BOOK, 'positions', {});
  await idbSet(STORE_META, 'chesscomProfile', null);
  await idbSet(STORE_META, 'extraSampleGames', 0);
}

export async function loadUserProfile(): Promise<UserChessComProfile | null> {
  const stored = await idbGet<UserChessComProfile | null>(STORE_META, 'chesscomProfile');
  if (stored) {
    memoryProfile = stored;
    return stored;
  }
  return memoryProfile;
}

export async function saveUserProfile(profile: UserChessComProfile): Promise<void> {
  memoryProfile = profile;
  await idbSet(STORE_META, 'chesscomProfile', profile);
}

export async function loadExtraSampleGames(): Promise<number> {
  const count = await idbGet<number>(STORE_META, 'extraSampleGames');
  return typeof count === 'number' ? count : 0;
}

export async function addExtraSampleGames(delta: number): Promise<number> {
  const next = (await loadExtraSampleGames()) + delta;
  await idbSet(STORE_META, 'extraSampleGames', next);
  return next;
}

export async function loadTrainingStats(): Promise<TrainingStats> {
  const stored = await idbGet<TrainingStats>(STORE_META, 'trainingStats');
  if (stored) {
    memoryStats = stored;
    return stored;
  }
  return memoryStats;
}

export async function recordMoveClassification(classification: MoveClassification): Promise<TrainingStats> {
  const stats = await loadTrainingStats();
  const next: TrainingStats = {
    ...stats,
    movesAnalyzed: stats.movesAnalyzed + 1,
    classificationCounts: {
      ...stats.classificationCounts,
      [classification]: (stats.classificationCounts[classification] ?? 0) + 1,
    },
  };
  memoryStats = next;
  await idbSet(STORE_META, 'trainingStats', next);
  return next;
}

export async function recordSessionComplete(accuracy: number, openingId?: string): Promise<TrainingStats> {
  const stats = await loadTrainingStats();
  const practicedOpenings = { ...stats.practicedOpenings };
  if (openingId) {
    practicedOpenings[openingId] = (practicedOpenings[openingId] ?? 0) + 1;
  }
  const next: TrainingStats = {
    ...stats,
    gamesPlayed: stats.gamesPlayed + 1,
    accuracyHistory: [...stats.accuracyHistory, Math.round(accuracy)].slice(-20),
    practicedOpenings,
  };
  memoryStats = next;
  await idbSet(STORE_META, 'trainingStats', next);
  return next;
}

export function getMemoryUserBook(): UserBookMap {
  return memoryUserBook;
}

export function countUserBookPositions(book: UserBookMap = memoryUserBook): number {
  return Object.keys(book).length;
}
