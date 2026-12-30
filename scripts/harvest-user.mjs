import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outPath = path.join(rootDir, 'src', 'data', 'umberto-seed.json');

const USERNAME = (process.argv[2] || 'Umberto1896').trim();
const USER_LOWER = USERNAME.toLowerCase();
const USER_AGENT = 'LowEloChessTrainer/1.0 (https://github.com/fhuhnd-cloud/low-elo-chess)';
const MAX_BOOK_PLIES = 14;
const MAX_STORED_GAMES = 150;
const MAX_GAME_PLIES = 120;
const DELAY_MS = 140;

const TIME_CLASSES = ['rapid', 'blitz', 'bullet', 'daily'];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getEloBucket(rating) {
  if (rating < 500) return 400;
  if (rating < 700) return 600;
  if (rating < 900) return 800;
  if (rating < 1100) return 1000;
  if (rating < 1300) return 1200;
  if (rating < 1500) return 1400;
  return 1600;
}

function normalizeFen(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

function extractMovesFromPgn(pgn) {
  let text = pgn.replace(/^\s*\[[^\]]*\]\s*$/gm, ' ');
  text = text.replace(/\{[^}]*\}/g, ' ');
  let prev;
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

function extractPgnTag(pgn, tag) {
  const re = new RegExp(`^\\[${tag}\\s+"([^"]*)"\\]`, 'm');
  const m = pgn.match(re);
  return m ? m[1] : '';
}

function formatOpeningFromEcoUrl(ecoUrl, eco) {
  if (!ecoUrl) return eco ? `Eröffnung ${eco}` : 'Unbekannte Eröffnung';
  const slug = ecoUrl.split('/').filter(Boolean).pop() || '';
  const cleaned = slug
    .replace(/\.\.\./g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Trim very long variation names
  const parts = cleaned.split(' ').slice(0, 6).join(' ');
  return parts || (eco ? `Eröffnung ${eco}` : 'Unbekannte Eröffnung');
}

async function fetchJson(url, retries = 1) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.status === 429 && retries > 0) {
      await sleep(2000);
      return fetchJson(url, retries - 1);
    }
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function addBookMove(book, normFen, bucket, san, outcome) {
  if (!book[normFen]) book[normFen] = {};
  if (!book[normFen][bucket]) book[normFen][bucket] = [];
  const list = book[normFen][bucket];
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

function addOwnMove(ownMap, normFen, san, outcome) {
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

function pruneBook(rawBook, maxMoves = 8) {
  const out = {};
  for (const [fen, buckets] of Object.entries(rawBook)) {
    const outBuckets = {};
    for (const [b, list] of Object.entries(buckets)) {
      outBuckets[b] = [...list].sort((a, b2) => b2.g - a.g).slice(0, maxMoves);
    }
    out[fen] = outBuckets;
  }
  return out;
}

function pruneOwnMoves(rawOwn, maxMoves = 6) {
  const out = {};
  for (const [fen, list] of Object.entries(rawOwn)) {
    out[fen] = [...list].sort((a, b2) => b2.g - a.g).slice(0, maxMoves);
  }
  return out;
}

function getOutcome(game) {
  if (game.white?.result === 'win') return 'w';
  if (game.black?.result === 'win') return 'b';
  return 'd';
}

function getTerminationLabel(opponentResult, userResult) {
  const res = opponentResult === 'win' ? userResult : opponentResult;
  if (res === 'checkmated') return 'Schachmatt';
  if (res === 'resigned') return 'Aufgabe';
  if (res === 'timeout') return 'Zeit';
  if (res === 'abandoned') return 'Abbruch';
  if (res === 'agreed') return 'Remis vereinbart';
  if (res === 'stalemate') return 'Patt';
  if (res === 'repetition') return 'Stellungswiederholung';
  if (res === 'insufficient') return 'Zu wenig Material';
  if (res === 'timevsinsufficient') return 'Zeit vs. Material';
  return res || '';
}

async function main() {
  console.log(`[harvest-user] Lade Profil & Statistiken für ${USERNAME}...`);
  const [stats, archData] = await Promise.all([
    fetchJson(`https://api.chess.com/pub/player/${encodeURIComponent(USER_LOWER)}/stats`),
    fetchJson(`https://api.chess.com/pub/player/${encodeURIComponent(USER_LOWER)}/games/archives`),
  ]);

  const archives = archData?.archives || [];
  if (archives.length === 0) {
    throw new Error(`Keine Archive für ${USERNAME} gefunden.`);
  }

  // Always take the most recent 12 archives first
  const recentArchives = archives.slice(-12).reverse();
  const olderArchives = archives.slice(0, Math.max(0, archives.length - 12)).reverse().slice(0, 6);

  const bookByTimeClass = { all: {}, rapid: {}, blitz: {}, bullet: {}, daily: {} };
  const userOwnMoves = { all: {}, rapid: {}, blitz: {}, bullet: {}, daily: {} };
  const openingMap = new Map();
  const openingByColor = { w: new Map(), b: new Map() };
  const replyMap = new Map();
  const seenUrls = new Set();
  const allStoredCandidates = [];

  let totalGamesImported = 0;
  let winCount = 0;
  let drawCount = 0;
  let lossCount = 0;
  const countsByTimeClass = { rapid: 0, blitz: 0, bullet: 0, daily: 0 };

  const processArchive = async (url, onlyIfTimeClassNeeded = null) => {
    const data = await fetchJson(url);
    const games = data?.games || [];
    for (const game of games) {
      if (game.rules !== 'chess' || !game.pgn || !game.url) continue;
      if (seenUrls.has(game.url)) continue;
      const tc = game.time_class;
      if (!TIME_CLASSES.includes(tc)) continue;
      if (onlyIfTimeClassNeeded && tc !== onlyIfTimeClassNeeded) continue;

      const whiteName = (game.white?.username || '').toLowerCase();
      const blackName = (game.black?.username || '').toLowerCase();
      const userIsWhite = whiteName === USER_LOWER;
      const userIsBlack = blackName === USER_LOWER;
      if (!userIsWhite && !userIsBlack) continue;

      const whiteRating = Number(game.white?.rating || 600);
      const blackRating = Number(game.black?.rating || 600);
      const outcome = getOutcome(game);
      const userColor = userIsWhite ? 'w' : 'b';
      const userResult =
        (userIsWhite && outcome === 'w') || (userIsBlack && outcome === 'b')
          ? 'win'
          : outcome === 'd'
          ? 'draw'
          : 'loss';

      const tokens = extractMovesFromPgn(game.pgn);
      if (tokens.length < 2) continue;

      const chess = new Chess();
      const sanMoves = [];
      const limit = Math.min(tokens.length, MAX_GAME_PLIES);

      for (let ply = 0; ply < limit; ply++) {
        const turn = chess.turn();
        const moverRating = turn === 'w' ? whiteRating : blackRating;
        const bucket = String(getEloBucket(moverRating));
        const normFen = normalizeFen(chess.fen());

        let mv;
        try {
          mv = chess.move(tokens[ply]);
        } catch {
          break;
        }
        if (!mv) break;

        if (ply < MAX_BOOK_PLIES) {
          addBookMove(bookByTimeClass.all, normFen, bucket, mv.san, outcome);
          addBookMove(bookByTimeClass[tc], normFen, bucket, mv.san, outcome);

          if (turn === userColor) {
            addOwnMove(userOwnMoves.all, normFen, mv.san, outcome);
            addOwnMove(userOwnMoves[tc], normFen, mv.san, outcome);
          }

          const isOpponent = turn !== userColor;
          if (isOpponent && ply >= 1 && ply <= 3) {
            const label = sanMoves.length > 0 ? sanMoves.join(' ') : 'Start';
            const rKey = `${label}=>${mv.san}`;
            const prevR = replyMap.get(rKey);
            if (prevR) prevR.count++;
            else replyMap.set(rKey, { positionLabel: label, replySan: mv.san, count: 1 });
          }
        }

        sanMoves.push(mv.san);
      }

      if (sanMoves.length < 2) continue;
      seenUrls.add(game.url);
      totalGamesImported++;
      countsByTimeClass[tc] = (countsByTimeClass[tc] || 0) + 1;
      if (userResult === 'win') winCount++;
      else if (userResult === 'draw') drawCount++;
      else lossCount++;

      const eco = extractPgnTag(game.pgn, 'ECO') || '';
      const ecoUrl = extractPgnTag(game.pgn, 'ECOUrl') || game.eco || '';
      const openingName = formatOpeningFromEcoUrl(ecoUrl, eco);

      const opKey = openingName;
      const prevOp = openingMap.get(opKey) || { games: 0, wins: 0 };
      prevOp.games += 1;
      if (userResult === 'win') prevOp.wins += 1;
      openingMap.set(opKey, prevOp);

      const colorMap = openingByColor[userColor];
      const prefixMoves = sanMoves.slice(0, 6);
      const cKey = `${openingName}|${prefixMoves.slice(0, 4).join(' ')}`;
      const prevColorOp = colorMap.get(cKey) || {
        name: openingName,
        moves: prefixMoves,
        games: 0,
        wins: 0,
      };
      prevColorOp.games += 1;
      if (userResult === 'win') prevColorOp.wins += 1;
      colorMap.set(cKey, prevColorOp);

      allStoredCandidates.push({
        id: game.url.split('/').pop() || `${game.end_time}-${tc}`,
        url: game.url,
        endTime: Number(game.end_time || 0),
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
        moves: sanMoves,
      });
    }
  };

  let monthsFetched = 0;
  for (const url of recentArchives) {
    monthsFetched++;
    console.log(`[harvest-user] Archiv ${monthsFetched}/${recentArchives.length}: ${url}`);
    await processArchive(url);
    await sleep(DELAY_MS);
  }

  // If Rapid has < 25 games in the last 12 months, look back up to 6 more months specifically for Rapid
  if (countsByTimeClass.rapid < 25 && olderArchives.length > 0) {
    console.log(`[harvest-user] Nur ${countsByTimeClass.rapid} Rapid-Partien — prüfe ältere Archive...`);
    for (const url of olderArchives) {
      if (countsByTimeClass.rapid >= 40) break;
      await processArchive(url, 'rapid');
      await sleep(DELAY_MS);
    }
  }

  // Select up to MAX_STORED_GAMES balanced across time classes, newest first
  allStoredCandidates.sort((a, b) => b.endTime - a.endTime);
  const pickedGames = [];
  const pickedUrls = new Set();

  // Guarantee recent representation per time class (up to 40 blitz, 35 rapid, 35 bullet, 40 daily)
  const quotas = { blitz: 42, daily: 38, rapid: 35, bullet: 35 };
  for (const tc of ['blitz', 'daily', 'rapid', 'bullet']) {
    const bucket = allStoredCandidates.filter((g) => g.timeClass === tc).slice(0, quotas[tc]);
    for (const g of bucket) {
      if (!pickedUrls.has(g.url) && pickedGames.length < MAX_STORED_GAMES) {
        pickedUrls.add(g.url);
        pickedGames.push(g);
      }
    }
  }
  // Fill any remaining slots with newest overall
  for (const g of allStoredCandidates) {
    if (pickedGames.length >= MAX_STORED_GAMES) break;
    if (!pickedUrls.has(g.url)) {
      pickedUrls.add(g.url);
      pickedGames.push(g);
    }
  }
  pickedGames.sort((a, b) => b.endTime - a.endTime);

  const recordsByTimeClass = {};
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

  const topOpenings = Array.from(openingMap.entries())
    .map(([name, s]) => ({
      name,
      games: s.games,
      winRate: Math.round((s.wins / Math.max(1, s.games)) * 100),
    }))
    .sort((a, b) => b.games - a.games)
    .slice(0, 8);

  const topOpeningsByColor = {
    w: Array.from(openingByColor.w.values())
      .map((s) => ({
        name: s.name,
        moves: s.moves,
        games: s.games,
        winRate: Math.round((s.wins / Math.max(1, s.games)) * 100),
      }))
      .sort((a, b) => b.games - a.games)
      .slice(0, 6),
    b: Array.from(openingByColor.b.values())
      .map((s) => ({
        name: s.name,
        moves: s.moves,
        games: s.games,
        winRate: Math.round((s.wins / Math.max(1, s.games)) * 100),
      }))
      .sort((a, b) => b.games - a.games)
      .slice(0, 6),
  };

  const commonOpponentReplies = Array.from(replyMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const profile = {
    username: USERNAME,
    totalGamesImported,
    monthsFetched,
    lastSyncIso: new Date().toISOString(),
    rapidRating: stats?.chess_rapid?.last?.rating,
    blitzRating: stats?.chess_blitz?.last?.rating,
    bulletRating: stats?.chess_bullet?.last?.rating,
    dailyRating: stats?.chess_daily?.last?.rating,
    winCount,
    drawCount,
    lossCount,
    recordsByTimeClass,
    topOpenings,
    topOpeningsByColor,
    commonOpponentReplies,
  };

  // Prune tail noise on book to keep bundle lean while preserving all positions with >=1 move up to ply 8 and >=1 own moves
  const prunedBooks = {};
  for (const key of ['all', ...TIME_CLASSES]) {
    prunedBooks[key] = pruneBook(bookByTimeClass[key], 8);
  }
  const prunedOwn = {};
  for (const key of ['all', ...TIME_CLASSES]) {
    prunedOwn[key] = pruneOwnMoves(userOwnMoves[key], 6);
  }

  const output = {
    profile,
    countsByTimeClass,
    bookByTimeClass: prunedBooks,
    userOwnMoves: prunedOwn,
    games: pickedGames,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(output), 'utf8');
  const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(
    `[harvest-user] Fertig! ${totalGamesImported} ausgewertet, ${pickedGames.length} Partien gespeichert (${sizeKb} KB) -> ${outPath}`
  );
  console.log('[harvest-user] Nach Spieldauer:', JSON.stringify(countsByTimeClass));
  console.log('[harvest-user] Ratings:', JSON.stringify(recordsByTimeClass));
}

main().catch((err) => {
  console.error('[harvest-user] Fehler:', err);
  process.exit(1);
});
