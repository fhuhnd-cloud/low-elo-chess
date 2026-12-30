import { Chess } from 'chess.js';
import { normalizeFen } from './curatedOpenings';
import { getEloBucketForRating } from './openingDatabase';
import {
  addExtraSampleGames,
  loadUserProfile,
  mergeIntoGeneralExtraByTc,
  saveFullUserDataset,
  type UserBookMap,
} from './indexedDbStore';
import type {
  BookMoveRaw,
  StoredUserGame,
  TimeClass,
  UserBookByTimeClass,
  UserChessComProfile,
  UserOwnMovesByTimeClass,
} from '../types/chess';

const MAX_BOOK_PLIES = 14;
const MAX_GAME_PLIES = 120;
const TIME_CLASSES: TimeClass[] = ['rapid', 'blitz', 'bullet', 'daily'];

interface RawChessComGame {
  url?: string;
  pgn?: string;
  rules?: string;
  rated?: boolean;
  time_class?: string;
  time_control?: string;
  end_time?: number;
  eco?: string;
  white?: { username?: string; rating?: number; result?: string };
  black?: { username?: string; rating?: number; result?: string };
}

function extractMovesFromPgn(pgn: string): string[] {
  let text = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ');
  text = text.replace(/\{[^}]*\}/g, ' ');
  let prev: string;
  do {
    prev = text;
    text = text.replace(/\([^()]*\)/g, ' ');
  } while (text !== prev);
  text = text.replace(/\$\d+/g, ' ');
  text = text.replace(/\b\d+\.+/g, ' ');
  text = text.replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ');
  return text
    .split(/\s+/)
    .map((t) => t.replace(/[!?]+$/, '').trim())
    .filter((t) => t.length > 0 && t !== '*');
}

function extractPgnTag(pgn: string, tag: string): string {
  const re = new RegExp(`^\\[${tag}\\s+"([^"]*)"\\]`, 'm');
  const m = pgn.match(re);
  return m ? m[1] : '';
}

function formatOpeningFromEcoUrl(ecoUrl: string, eco: string): string {
  if (!ecoUrl) return eco ? `Eröffnung ${eco}` : 'Unbekannte Eröffnung';
  const slug = ecoUrl.split('/').filter(Boolean).pop() || '';
  const cleaned = slug.replace(/\.\.\./g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.split(' ').slice(0, 6).join(' ') || (eco ? `Eröffnung ${eco}` : 'Unbekannte Eröffnung');
}

function getTerminationLabel(opponentResult?: string, userResult?: string): string {
  const res = opponentResult === 'win' ? userResult : opponentResult;
  if (res === 'checkmated') return 'Schachmatt';
  if (res === 'resigned') return 'Aufgabe';
  if (res === 'timeout') return 'Zeit';
  if (res === 'abandoned') return 'Abbruch';
  if (res === 'agreed') return 'Remis vereinbart';
  if (res === 'stalemate') return 'Patt';
  if (res === 'repetition') return 'Wiederholung';
  if (res === 'insufficient') return 'Materialmangel';
  if (res === 'timevsinsufficient') return 'Zeit vs. Material';
  return res || '';
}

function addBookMove(book: UserBookMap, normFen: string, bucket: string, san: string, outcome: 'w' | 'd' | 'b') {
  if (!book[normFen]) book[normFen] = {};
  if (!book[normFen][bucket]) book[normFen][bucket] = [];
  const list = book[normFen][bucket];
  let item = list.find((m: BookMoveRaw) => m.m === san);
  if (!item) {
    item = { m: san, g: 0, w: 0, d: 0, b: 0 };
    list.push(item);
  }
  item.g += 1;
  if (outcome === 'w') item.w += 1;
  else if (outcome === 'b') item.b += 1;
  else item.d += 1;
}

function addOwnMove(ownMap: Record<string, BookMoveRaw[]>, normFen: string, san: string, outcome: 'w' | 'd' | 'b') {
  if (!ownMap[normFen]) ownMap[normFen] = [];
  const list = ownMap[normFen];
  let item = list.find((m) => m.m === san);
  if (!item) {
    item = { m: san, g: 0, w: 0, d: 0, b: 0 };
    list.push(item);
  }
  item.g += 1;
  if (outcome === 'w') item.w += 1;
  else if (outcome === 'b') item.b += 1;
  else item.d += 1;
}

function getOutcome(game: RawChessComGame): 'w' | 'd' | 'b' {
  if (game.white?.result === 'win') return 'w';
  if (game.black?.result === 'win') return 'b';
  return 'd';
}

export async function importChessComUserGames(
  username: string,
  maxMonths = 6,
  onProgress?: (msg: string) => void,
  mergeWithExistingGames = false
): Promise<UserChessComProfile> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser) {
    throw new Error('Bitte gib einen gültigen Chess.com-Benutzernamen ein.');
  }

  onProgress?.(`Lade Profil und Archivliste von ${username.trim()}…`);

  const statsPromise = fetch(`https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/stats`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);

  const archRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(cleanUser)}/games/archives`
  );
  if (archRes.status === 404) {
    throw new Error(`Spieler „${username}“ wurde auf Chess.com nicht gefunden.`);
  }
  if (!archRes.ok) {
    throw new Error('Chess.com API aktuell nicht erreichbar (offline oder Rate-Limit).');
  }

  const archJson = (await archRes.json()) as { archives?: string[] };
  const archives = (archJson.archives ?? []).slice(-maxMonths).reverse();
  if (archives.length === 0) {
    throw new Error('Für diesen Account wurden keine öffentlichen Partien gefunden.');
  }

  const bookByTimeClass: UserBookByTimeClass = {
    all: {},
    rapid: {},
    blitz: {},
    bullet: {},
    daily: {},
  };
  const ownMovesByTimeClass: UserOwnMovesByTimeClass = {
    all: {},
    rapid: {},
    blitz: {},
    bullet: {},
    daily: {},
  };
  const openingMap = new Map<string, { games: number; wins: number }>();
  const openingByColor: {
    w: Map<string, { name: string; moves: string[]; games: number; wins: number }>;
    b: Map<string, { name: string; moves: string[]; games: number; wins: number }>;
  } = { w: new Map(), b: new Map() };
  const replyMap = new Map<string, { positionLabel: string; replySan: string; count: number }>();
  const seenUrls = new Set<string>();
  const storedGames: StoredUserGame[] = [];

  let totalGamesImported = 0;
  let winCount = 0;
  let drawCount = 0;
  let lossCount = 0;

  for (let i = 0; i < archives.length; i++) {
    const url = archives[i];
    onProgress?.(`Lade Monatsarchiv ${i + 1} von ${archives.length}…`);
    const res = await fetch(url);
    if (!res.ok) continue;
    const data = (await res.json()) as { games?: RawChessComGame[] };
    const games = data.games ?? [];

    for (const game of games) {
      if (game.rules !== 'chess' || !game.pgn || !game.url) continue;
      if (seenUrls.has(game.url)) continue;
      const tc = game.time_class as TimeClass;
      if (!TIME_CLASSES.includes(tc)) continue;

      const whiteName = game.white?.username?.toLowerCase();
      const blackName = game.black?.username?.toLowerCase();
      const userIsWhite = whiteName === cleanUser;
      const userIsBlack = blackName === cleanUser;
      if (!userIsWhite && !userIsBlack) continue;

      const whiteRating = Number(game.white?.rating ?? 600);
      const blackRating = Number(game.black?.rating ?? 600);
      const outcome = getOutcome(game);
      const userColor: 'w' | 'b' = userIsWhite ? 'w' : 'b';
      const userResult: 'win' | 'draw' | 'loss' =
        (userIsWhite && outcome === 'w') || (userIsBlack && outcome === 'b')
          ? 'win'
          : outcome === 'd'
          ? 'draw'
          : 'loss';

      const tokens = extractMovesFromPgn(game.pgn);
      if (tokens.length < 2) continue;

      const chess = new Chess();
      const playedSan: string[] = [];
      const limit = Math.min(tokens.length, MAX_GAME_PLIES);

      for (let ply = 0; ply < limit; ply++) {
        const turn = chess.turn();
        const moverRating = turn === 'w' ? whiteRating : blackRating;
        const bucket = String(getEloBucketForRating(moverRating));
        const normFen = normalizeFen(chess.fen());

        let moveObj;
        try {
          moveObj = chess.move(tokens[ply]);
        } catch {
          break;
        }
        if (!moveObj) break;

        if (ply < MAX_BOOK_PLIES) {
          addBookMove(bookByTimeClass.all, normFen, bucket, moveObj.san, outcome);
          addBookMove(bookByTimeClass[tc], normFen, bucket, moveObj.san, outcome);

          if (turn === userColor) {
            addOwnMove(ownMovesByTimeClass.all, normFen, moveObj.san, outcome);
            addOwnMove(ownMovesByTimeClass[tc], normFen, moveObj.san, outcome);
          }

          const isOpponent = turn !== userColor;
          if (isOpponent && ply >= 1 && ply <= 3) {
            const prevLabel = playedSan.length > 0 ? playedSan.join(' ') : 'Start';
            const key = `${prevLabel}=>${moveObj.san}`;
            const prev = replyMap.get(key);
            if (prev) prev.count++;
            else replyMap.set(key, { positionLabel: prevLabel, replySan: moveObj.san, count: 1 });
          }
        }

        playedSan.push(moveObj.san);
      }

      if (playedSan.length < 2) continue;
      seenUrls.add(game.url);
      totalGamesImported++;
      if (userResult === 'win') winCount++;
      else if (userResult === 'draw') drawCount++;
      else lossCount++;

      const eco = extractPgnTag(game.pgn, 'ECO');
      const ecoUrl = extractPgnTag(game.pgn, 'ECOUrl') || game.eco || '';
      const openingName = formatOpeningFromEcoUrl(ecoUrl, eco);

      const prevOp = openingMap.get(openingName) ?? { games: 0, wins: 0 };
      prevOp.games += 1;
      if (userResult === 'win') prevOp.wins += 1;
      openingMap.set(openingName, prevOp);

      const prefixMoves = playedSan.slice(0, 6);
      const cKey = `${openingName}|${prefixMoves.slice(0, 4).join(' ')}`;
      const cMap = openingByColor[userColor];
      const prevC = cMap.get(cKey) ?? { name: openingName, moves: prefixMoves, games: 0, wins: 0 };
      prevC.games += 1;
      if (userResult === 'win') prevC.wins += 1;
      cMap.set(cKey, prevC);

      storedGames.push({
        id: game.url.split('/').pop() || `${game.end_time}-${tc}`,
        url: game.url,
        endTime: Number(game.end_time ?? 0),
        timeClass: tc,
        timeControl: game.time_control || tc,
        userColor,
        userRating: userIsWhite ? whiteRating : blackRating,
        opponentName: userIsWhite ? game.black?.username || 'Gegner' : game.white?.username || 'Gegner',
        opponentRating: userIsWhite ? blackRating : whiteRating,
        result: userResult,
        termination: getTerminationLabel(
          userIsWhite ? game.black?.result : game.white?.result,
          userIsWhite ? game.white?.result : game.black?.result
        ),
        eco,
        openingName,
        moves: playedSan,
      });
    }
  }

  if (totalGamesImported === 0) {
    throw new Error('Es konnten keine passenden Standard-Schachpartien ausgewertet werden.');
  }

  storedGames.sort((a, b) => b.endTime - a.endTime);

  const stats = await statsPromise;
  const recordsByTimeClass: UserChessComProfile['recordsByTimeClass'] = {};
  for (const tc of TIME_CLASSES) {
    const s = stats?.[`chess_${tc}`];
    if (s?.last?.rating) {
      recordsByTimeClass[tc] = {
        rating: s.last.rating,
        win: s.record?.win ?? 0,
        loss: s.record?.loss ?? 0,
        draw: s.record?.draw ?? 0,
      };
    }
  }

  const profile: UserChessComProfile = {
    username: username.trim(),
    totalGamesImported,
    monthsFetched: archives.length,
    lastSyncIso: new Date().toISOString(),
    rapidRating: stats?.chess_rapid?.last?.rating,
    blitzRating: stats?.chess_blitz?.last?.rating,
    bulletRating: stats?.chess_bullet?.last?.rating,
    dailyRating: stats?.chess_daily?.last?.rating,
    winCount,
    drawCount,
    lossCount,
    recordsByTimeClass,
    topOpenings: Array.from(openingMap.entries())
      .map(([name, s]) => ({ name, games: s.games, winRate: Math.round((s.wins / Math.max(1, s.games)) * 100) }))
      .sort((a, b) => b.games - a.games)
      .slice(0, 8),
    topOpeningsByColor: {
      w: Array.from(openingByColor.w.values())
        .map((s) => ({ name: s.name, moves: s.moves, games: s.games, winRate: Math.round((s.wins / Math.max(1, s.games)) * 100) }))
        .sort((a, b) => b.games - a.games)
        .slice(0, 6),
      b: Array.from(openingByColor.b.values())
        .map((s) => ({ name: s.name, moves: s.moves, games: s.games, winRate: Math.round((s.wins / Math.max(1, s.games)) * 100) }))
        .sort((a, b) => b.games - a.games)
        .slice(0, 6),
    },
    commonOpponentReplies: Array.from(replyMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
  };

  onProgress?.(`Speichere ${totalGamesImported} Partien offline in IndexedDB…`);
  await saveFullUserDataset({
    bookByTimeClass,
    ownMovesByTimeClass,
    games: storedGames.slice(0, 180),
    profile,
    mergeWithExistingGames,
  });

  return profile;
}

/**
 * Quietly checks if the active user's local data is older than 12 hours while online,
 * and pulls the most recent 2 months in the background without blocking the UI.
 */
export async function syncDefaultUserIfStale(username = 'Umberto1896'): Promise<UserChessComProfile | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  const current = await loadUserProfile();
  const targetUser = current?.username || username;
  const lastSyncMs = current?.lastSyncIso ? Date.parse(current.lastSyncIso) : 0;
  const twelveHoursMs = 12 * 60 * 60 * 1000;
  if (Date.now() - lastSyncMs < twelveHoursMs) return null;

  try {
    return await importChessComUserGames(targetUser, 6, undefined, true);
  } catch {
    return null;
  }
}

export async function fetchAdditionalChessComSample(
  onProgress?: (msg: string) => void
): Promise<{ gamesAdded: number; playersLoaded: number }> {
  onProgress?.('Suche aktive Spieler in der Chess.com PubAPI…');
  const res = await fetch('https://api.chess.com/pub/club/chess-com-beta/members');
  if (!res.ok) {
    throw new Error('Chess.com API aktuell nicht erreichbar.');
  }
  const data = (await res.json()) as { weekly?: Array<{ username: string }> };
  const members = (data.weekly ?? []).map((m) => m.username).filter(Boolean);
  if (members.length === 0) {
    throw new Error('Keine Spielerliste erhalten.');
  }

  const picked: string[] = [];
  const used = new Set<number>();
  while (picked.length < Math.min(5, members.length)) {
    const idx = Math.floor(Math.random() * members.length);
    if (!used.has(idx)) {
      used.add(idx);
      picked.push(members[idx]);
    }
  }

  const bookByTc: UserBookByTimeClass = {
    all: {},
    rapid: {},
    blitz: {},
    bullet: {},
    daily: {},
  };
  let gamesAdded = 0;
  let playersLoaded = 0;

  for (let i = 0; i < picked.length; i++) {
    const name = picked[i];
    onProgress?.(`Lade Partien von ${name} (${i + 1}/${picked.length})…`);
    try {
      const gRes = await fetch(
        `https://api.chess.com/pub/player/${encodeURIComponent(name.toLowerCase())}/games/2026/12`
      );
      if (!gRes.ok) continue;
      const gJson = (await gRes.json()) as { games?: RawChessComGame[] };
      const games = (gJson.games ?? []).slice(-60);
      playersLoaded++;

      for (const game of games) {
        if (game.rules !== 'chess' || !game.rated || !game.pgn) continue;
        const tc = game.time_class as TimeClass;
        if (!TIME_CLASSES.includes(tc)) continue;
        const wr = Number(game.white?.rating);
        const br = Number(game.black?.rating);
        if (!Number.isFinite(wr) || !Number.isFinite(br)) continue;
        const outcome = getOutcome(game);
        const tokens = extractMovesFromPgn(game.pgn);
        if (tokens.length < 2) continue;

        const chess = new Chess();
        for (let ply = 0; ply < Math.min(tokens.length, MAX_BOOK_PLIES); ply++) {
          const moverRating = chess.turn() === 'w' ? wr : br;
          const bucket = String(getEloBucketForRating(moverRating));
          const normFen = normalizeFen(chess.fen());
          try {
            const mv = chess.move(tokens[ply]);
            if (!mv) break;
            addBookMove(bookByTc.all, normFen, bucket, mv.san, outcome);
            addBookMove(bookByTc[tc], normFen, bucket, mv.san, outcome);
          } catch {
            break;
          }
        }
        gamesAdded++;
      }
    } catch {
      continue;
    }
  }

  if (gamesAdded > 0) {
    await mergeIntoGeneralExtraByTc(bookByTc);
    await addExtraSampleGames(gamesAdded);
  }
  return { gamesAdded, playersLoaded };
}
