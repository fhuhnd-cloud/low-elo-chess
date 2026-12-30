import seedRaw from './umberto-seed.json';
import type {
  BookMoveRaw,
  MoveClassification,
  StoredUserGame,
  TimeControlFilter,
  TrainingStats,
  UserBookByTimeClass,
  UserChessComProfile,
  UserOwnMovesByTimeClass,
  UserSeedBundle,
} from '../types/chess';

const DB_NAME = 'low-elo-chess-db';
const DB_VERSION = 2;

const STORE_USER_BOOK = 'userBook';
const STORE_META = 'meta';

export type UserBookMap = Record<string, Record<string, BookMoveRaw[]>>;

const TIME_KEYS: TimeControlFilter[] = ['all', 'rapid', 'blitz', 'bullet', 'daily'];

const seedBundle = seedRaw as unknown as UserSeedBundle;

const DEFAULT_STATS: TrainingStats = {
  gamesPlayed: 0,
  movesAnalyzed: 0,
  accuracyHistory: [],
  classificationCounts: {},
  practicedOpenings: {},
};

function createEmptyBookByTimeClass(): UserBookByTimeClass {
  return { all: {}, rapid: {}, blitz: {}, bullet: {}, daily: {} };
}

function createEmptyOwnMoves(): UserOwnMovesByTimeClass {
  return { all: {}, rapid: {}, blitz: {}, bullet: {}, daily: {} };
}

// Start pre-seeded in memory from bundled Umberto1896 data so offline & unit tests work immediately!
let memoryUserBookByTc: UserBookByTimeClass = seedBundle.bookByTimeClass ?? createEmptyBookByTimeClass();
let memoryOwnMovesByTc: UserOwnMovesByTimeClass = seedBundle.userOwnMoves ?? createEmptyOwnMoves();
let memoryStoredGames: StoredUserGame[] = seedBundle.games ?? [];
let memoryGeneralExtraByTc: UserBookByTimeClass = createEmptyBookByTimeClass();
let memoryProfile: UserChessComProfile | null = seedBundle.profile ?? null;
let memoryStats: TrainingStats = { ...DEFAULT_STATS };
let memoryHydrated = false;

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

function mergeRawBookMaps(base: UserBookMap, incoming: UserBookMap): UserBookMap {
  const merged: UserBookMap = { ...base };
  for (const [fen, buckets] of Object.entries(incoming)) {
    const existingBuckets = merged[fen] ? { ...merged[fen] } : {};
    for (const [bucket, moves] of Object.entries(buckets)) {
      const moveMap = new Map<string, BookMoveRaw>();
      for (const m of existingBuckets[bucket] ?? []) moveMap.set(m.m, { ...m });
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
  return merged;
}

export async function loadUserBook(): Promise<UserBookMap> {
  const storedByTc = await idbGet<UserBookByTimeClass>(STORE_USER_BOOK, 'positionsByTc');
  const storedOwn = await idbGet<UserOwnMovesByTimeClass>(STORE_USER_BOOK, 'ownMovesByTc');
  const storedGames = await idbGet<StoredUserGame[]>(STORE_USER_BOOK, 'storedGames');
  const storedExtraByTc = await idbGet<UserBookByTimeClass>(STORE_USER_BOOK, 'generalExtraByTc');
  const storedExtraLegacy = await idbGet<UserBookMap>(STORE_USER_BOOK, 'generalExtra');
  const storedProfile = await idbGet<UserChessComProfile | null>(STORE_META, 'chesscomProfile');

  if (storedByTc && Object.keys(storedByTc.all ?? {}).length > 0) {
    memoryUserBookByTc = storedByTc;
  } else {
    memoryUserBookByTc = seedBundle.bookByTimeClass ?? createEmptyBookByTimeClass();
  }

  if (storedOwn && Object.keys(storedOwn.all ?? {}).length > 0) {
    memoryOwnMovesByTc = storedOwn;
  } else {
    memoryOwnMovesByTc = seedBundle.userOwnMoves ?? createEmptyOwnMoves();
  }

  if (storedGames && storedGames.length > 0) {
    memoryStoredGames = storedGames;
  } else {
    memoryStoredGames = seedBundle.games ?? [];
  }

  if (storedExtraByTc) {
    memoryGeneralExtraByTc = storedExtraByTc;
  } else if (storedExtraLegacy && Object.keys(storedExtraLegacy).length > 0) {
    memoryGeneralExtraByTc = { ...createEmptyBookByTimeClass(), all: storedExtraLegacy };
  }

  // Prefer IndexedDB profile only if newer than bundled seed (or different user)
  if (storedProfile) {
    const seedTime = Date.parse(seedBundle.profile?.lastSyncIso ?? '1970-01-01');
    const storedTime = Date.parse(storedProfile.lastSyncIso ?? '1970-01-01');
    if (
      storedProfile.username.toLowerCase() !== seedBundle.profile.username.toLowerCase() ||
      storedTime >= seedTime
    ) {
      memoryProfile = storedProfile;
    } else {
      memoryProfile = seedBundle.profile;
    }
  } else {
    memoryProfile = seedBundle.profile;
  }

  memoryHydrated = true;
  return memoryUserBookByTc.all;
}

export async function saveFullUserDataset(params: {
  bookByTimeClass: UserBookByTimeClass;
  ownMovesByTimeClass: UserOwnMovesByTimeClass;
  games: StoredUserGame[];
  profile: UserChessComProfile;
  mergeWithExistingGames?: boolean;
}): Promise<void> {
  let finalGames = params.games;
  if (params.mergeWithExistingGames && memoryStoredGames.length > 0) {
    const sameUser =
      memoryProfile?.username.toLowerCase() === params.profile.username.toLowerCase();
    if (sameUser) {
      const byUrl = new Map<string, StoredUserGame>();
      for (const g of memoryStoredGames) byUrl.set(g.url, g);
      for (const g of params.games) byUrl.set(g.url, g);
      finalGames = Array.from(byUrl.values())
        .sort((a, b) => b.endTime - a.endTime)
        .slice(0, 220);
    }
  }

  memoryUserBookByTc = params.bookByTimeClass;
  memoryOwnMovesByTc = params.ownMovesByTimeClass;
  memoryStoredGames = finalGames;
  memoryProfile = params.profile;

  await Promise.all([
    idbSet(STORE_USER_BOOK, 'positionsByTc', params.bookByTimeClass),
    idbSet(STORE_USER_BOOK, 'ownMovesByTc', params.ownMovesByTimeClass),
    idbSet(STORE_USER_BOOK, 'storedGames', finalGames),
    idbSet(STORE_META, 'chesscomProfile', params.profile),
  ]);
}

export async function mergeIntoGeneralExtraByTc(
  incoming: UserBookByTimeClass
): Promise<UserBookByTimeClass> {
  const next = createEmptyBookByTimeClass();
  for (const tc of TIME_KEYS) {
    next[tc] = mergeRawBookMaps(memoryGeneralExtraByTc[tc] ?? {}, incoming[tc] ?? {});
  }
  memoryGeneralExtraByTc = next;
  await idbSet(STORE_USER_BOOK, 'generalExtraByTc', next);
  return next;
}

export async function mergeIntoGeneralExtraBook(incoming: UserBookMap): Promise<UserBookMap> {
  const next = { ...memoryGeneralExtraByTc };
  next.all = mergeRawBookMaps(memoryGeneralExtraByTc.all ?? {}, incoming);
  memoryGeneralExtraByTc = next;
  await idbSet(STORE_USER_BOOK, 'generalExtraByTc', next);
  return next.all;
}

// Keep legacy export name working for any callers
export async function mergeIntoUserBook(incoming: UserBookMap): Promise<UserBookMap> {
  return mergeIntoGeneralExtraBook(incoming);
}

export async function resetToDefaultUmbertoSeed(): Promise<void> {
  memoryUserBookByTc = seedBundle.bookByTimeClass ?? createEmptyBookByTimeClass();
  memoryOwnMovesByTc = seedBundle.userOwnMoves ?? createEmptyOwnMoves();
  memoryStoredGames = seedBundle.games ?? [];
  memoryGeneralExtraByTc = createEmptyBookByTimeClass();
  memoryProfile = seedBundle.profile ?? null;
  await Promise.all([
    idbSet(STORE_USER_BOOK, 'positionsByTc', null),
    idbSet(STORE_USER_BOOK, 'ownMovesByTc', null),
    idbSet(STORE_USER_BOOK, 'storedGames', null),
    idbSet(STORE_USER_BOOK, 'generalExtra', {}),
    idbSet(STORE_USER_BOOK, 'generalExtraByTc', null),
    idbSet(STORE_META, 'chesscomProfile', null),
    idbSet(STORE_META, 'extraSampleGames', 0),
  ]);
}

export async function clearUserBookData(): Promise<void> {
  await resetToDefaultUmbertoSeed();
}

export async function loadUserProfile(): Promise<UserChessComProfile | null> {
  if (!memoryHydrated) await loadUserBook();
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

export function getMemoryUserBook(timeControl: TimeControlFilter = 'all'): UserBookMap {
  return memoryUserBookByTc[timeControl] ?? memoryUserBookByTc.all ?? {};
}

export function getMemoryUserOwnMoves(
  timeControl: TimeControlFilter = 'all'
): Record<string, BookMoveRaw[]> {
  return memoryOwnMovesByTc[timeControl] ?? memoryOwnMovesByTc.all ?? {};
}

export function getMemoryGeneralExtraBook(timeControl: TimeControlFilter = 'all'): UserBookMap {
  return memoryGeneralExtraByTc[timeControl] ?? memoryGeneralExtraByTc.all ?? {};
}

export function getMemoryStoredGames(): StoredUserGame[] {
  return memoryStoredGames;
}

export function getSeedProfile(): UserChessComProfile {
  return seedBundle.profile;
}

export function getMemoryCountsByTimeClass(): Partial<Record<TimeControlFilter, number>> {
  const out: Partial<Record<TimeControlFilter, number>> = { all: memoryStoredGames.length };
  for (const tc of TIME_KEYS) {
    if (tc === 'all') continue;
    out[tc] = memoryStoredGames.filter((g) => g.timeClass === tc).length;
  }
  return out;
}

export function countUserBookPositions(timeControl: TimeControlFilter = 'all'): number {
  return Object.keys(getMemoryUserBook(timeControl)).length;
}
