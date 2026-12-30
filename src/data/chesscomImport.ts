import { Chess } from 'chess.js';
import { detectOpeningName, normalizeFen } from './curatedOpenings';
import { getEloBucketForRating } from './openingDatabase';
import {
  addExtraSampleGames,
  mergeIntoUserBook,
  saveUserProfile,
  type UserBookMap,
} from './indexedDbStore';
import type { BookMoveRaw, UserChessComProfile } from '../types/chess';

const MAX_PLIES = 12;

interface RawChessComGame {
  url?: string;
  pgn?: string;
  rules?: string;
  rated?: boolean;
  time_class?: string;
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

function addMove(
  book: UserBookMap,
  normFen: string,
  bucket: string,
  san: string,
  outcome: 'w' | 'd' | 'b'
) {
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

function getOutcome(game: RawChessComGame): 'w' | 'd' | 'b' {
  if (game.white?.result === 'win') return 'w';
  if (game.black?.result === 'win') return 'b';
  return 'd';
}

export async function importChessComUserGames(
  username: string,
  maxMonths = 3,
  onProgress?: (msg: string) => void
): Promise<UserChessComProfile> {
  const cleanUser = username.trim().toLowerCase();
  if (!cleanUser) {
    throw new Error('Bitte gib einen gültigen Chess.com-Benutzernamen ein.');
  }

  onProgress?.(`Lade Profil und Archivliste von ${cleanUser}...`);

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
  const archives = (archJson.archives ?? []).slice(-maxMonths);
  if (archives.length === 0) {
    throw new Error('Für diesen Account wurden keine öffentlichen Partien gefunden.');
  }

  const userBook: UserBookMap = {};
  const openingMap = new Map<string, { games: number; wins: number }>();
  const replyMap = new Map<string, { positionLabel: string; replySan: string; count: number }>();
  const seenUrls = new Set<string>();

  let totalGamesImported = 0;
  let winCount = 0;
  let drawCount = 0;
  let lossCount = 0;

  for (let i = 0; i < archives.length; i++) {
    const url = archives[i];
    onProgress?.(`Lade Monatsarchiv ${i + 1} von ${archives.length}...`);
    const res = await fetch(url);
    if (!res.ok) continue;
    const data = (await res.json()) as { games?: RawChessComGame[] };
    const games = data.games ?? [];

    for (const game of games) {
      if (game.rules !== 'chess' || !game.pgn) continue;
      if (game.url && seenUrls.has(game.url)) continue;
      if (game.url) seenUrls.add(game.url);

      const whiteName = game.white?.username?.toLowerCase();
      const blackName = game.black?.username?.toLowerCase();
      const userIsWhite = whiteName === cleanUser;
      const userIsBlack = blackName === cleanUser;
      if (!userIsWhite && !userIsBlack) continue;

      const whiteRating = Number(game.white?.rating ?? 800);
      const blackRating = Number(game.black?.rating ?? 800);
      const outcome = getOutcome(game);

      const userWon = (userIsWhite && outcome === 'w') || (userIsBlack && outcome === 'b');
      const userDrew = outcome === 'd';
      if (userWon) winCount++;
      else if (userDrew) drawCount++;
      else lossCount++;

      const tokens = extractMovesFromPgn(game.pgn);
      if (tokens.length < 2) continue;

      const chess = new Chess();
      const playedSan: string[] = [];
      const limit = Math.min(tokens.length, MAX_PLIES);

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

        addMove(userBook, normFen, bucket, moveObj.san, outcome);

        // Track opponent's first reply habits against this user
        const isOpponent = (userIsWhite && turn === 'b') || (userIsBlack && turn === 'w');
        if (isOpponent && ply >= 1 && ply <= 3) {
          const prevLabel = playedSan.length > 0 ? playedSan.join(' ') : 'Start';
          const key = `${prevLabel}=>${moveObj.san}`;
          const prev = replyMap.get(key);
          if (prev) prev.count++;
          else replyMap.set(key, { positionLabel: prevLabel, replySan: moveObj.san, count: 1 });
        }

        playedSan.push(moveObj.san);
      }

      const opening = detectOpeningName(playedSan);
      if (opening) {
        const prev = openingMap.get(opening.name) ?? { games: 0, wins: 0 };
        prev.games += 1;
        if (userWon) prev.wins += 1;
        openingMap.set(opening.name, prev);
      }

      totalGamesImported++;
    }
  }

  if (totalGamesImported === 0) {
    throw new Error('Es konnten keine passenden Standard-Schachpartien ausgewertet werden.');
  }

  onProgress?.(`Speichere ${totalGamesImported} Partien offline in IndexedDB...`);
  await mergeIntoUserBook(userBook);

  const stats = await statsPromise;
  const topOpenings = Array.from(openingMap.entries())
    .map(([name, s]) => ({
      name,
      games: s.games,
      winRate: Math.round((s.wins / Math.max(1, s.games)) * 100),
    }))
    .sort((a, b) => b.games - a.games)
    .slice(0, 6);

  const commonOpponentReplies = Array.from(replyMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const profile: UserChessComProfile = {
    username: username.trim(),
    totalGamesImported,
    monthsFetched: archives.length,
    lastSyncIso: new Date().toISOString(),
    rapidRating: stats?.chess_rapid?.last?.rating,
    blitzRating: stats?.chess_blitz?.last?.rating,
    dailyRating: stats?.chess_daily?.last?.rating,
    winCount,
    drawCount,
    lossCount,
    topOpenings,
    commonOpponentReplies,
  };

  await saveUserProfile(profile);
  return profile;
}

export async function fetchAdditionalChessComSample(
  onProgress?: (msg: string) => void
): Promise<{ gamesAdded: number; playersLoaded: number }> {
  onProgress?.('Suche aktive Spieler in der Chess.com PubAPI...');
  const res = await fetch('https://api.chess.com/pub/club/chess-com-beta/members');
  if (!res.ok) {
    throw new Error('Chess.com API aktuell nicht erreichbar.');
  }
  const data = (await res.json()) as { weekly?: Array<{ username: string }> };
  const members = (data.weekly ?? []).map((m) => m.username).filter(Boolean);
  if (members.length === 0) {
    throw new Error('Keine Spielerliste erhalten.');
  }

  // Pick 5 random members
  const picked: string[] = [];
  const used = new Set<number>();
  while (picked.length < Math.min(5, members.length)) {
    const idx = Math.floor(Math.random() * members.length);
    if (!used.has(idx)) {
      used.add(idx);
      picked.push(members[idx]);
    }
  }

  const book: UserBookMap = {};
  let gamesAdded = 0;
  let playersLoaded = 0;

  for (let i = 0; i < picked.length; i++) {
    const name = picked[i];
    onProgress?.(`Lade Partien von ${name} (${i + 1}/${picked.length})...`);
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
        const wr = Number(game.white?.rating);
        const br = Number(game.black?.rating);
        if (!Number.isFinite(wr) || !Number.isFinite(br)) continue;
        const outcome = getOutcome(game);
        const tokens = extractMovesFromPgn(game.pgn);
        if (tokens.length < 2) continue;

        const chess = new Chess();
        for (let ply = 0; ply < Math.min(tokens.length, MAX_PLIES); ply++) {
          const moverRating = chess.turn() === 'w' ? wr : br;
          const bucket = String(getEloBucketForRating(moverRating));
          const normFen = normalizeFen(chess.fen());
          try {
            const mv = chess.move(tokens[ply]);
            if (!mv) break;
            addMove(book, normFen, bucket, mv.san, outcome);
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
    await mergeIntoUserBook(book);
    await addExtraSampleGames(gamesAdded);
  }
  return { gamesAdded, playersLoaded };
}
