import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outPath = path.join(rootDir, 'src', 'data', 'chesscom-book.json');

const USER_AGENT = 'LowEloChessTrainer/1.0 (https://github.com/fhuhnd-cloud/low-elo-chess)';
const TIME_CLASSES = ['bullet', 'blitz', 'rapid', 'daily'];
const MAX_PLIES_ALL = 12;
const MAX_PLIES_BY_TC = 10;
const MAX_GAMES_PER_PLAYER_TC = 40;
const TARGET_GAMES = 7500;
const MAX_PLAYERS = 130;
const MAX_RUNTIME_MS = 75000;
const DELAY_MS = 130;

const ELO_BUCKETS = [400, 600, 800, 1000, 1200, 1400, 1600];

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

function sampleEvenly(arr, count) {
  if (arr.length <= count) return [...arr];
  const result = [];
  const step = arr.length / count;
  for (let i = 0; i < count; i++) {
    result.push(arr[Math.floor(i * step)]);
  }
  return result;
}

async function fetchJson(url, retries = 1) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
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

function getOutcome(game) {
  const wr = game.white?.result;
  const br = game.black?.result;
  if (wr === 'win') return 'w';
  if (br === 'win') return 'b';
  return 'd';
}

function recordMove(posMap, plyMap, normFen, bucket, san, outcome, ply) {
  if (!plyMap.has(normFen) || ply < plyMap.get(normFen)) {
    plyMap.set(normFen, ply);
  }
  let bucketMap = posMap.get(normFen);
  if (!bucketMap) {
    bucketMap = new Map();
    posMap.set(normFen, bucketMap);
  }
  let moveMap = bucketMap.get(bucket);
  if (!moveMap) {
    moveMap = new Map();
    bucketMap.set(bucket, moveMap);
  }
  let stats = moveMap.get(san);
  if (!stats) {
    stats = { g: 0, w: 0, d: 0, b: 0 };
    moveMap.set(san, stats);
  }
  stats.g += 1;
  if (outcome === 'w') stats.w += 1;
  else if (outcome === 'b') stats.b += 1;
  else stats.d += 1;
}

function prunePositionMap(posMap, plyMap, maxMovesPerBucket) {
  const out = {};
  let kept = 0;

  for (const [normFen, bucketMap] of posMap.entries()) {
    const minPly = plyMap.get(normFen) ?? 99;
    let totalPosGames = 0;
    for (const moveMap of bucketMap.values()) {
      for (const s of moveMap.values()) totalPosGames += s.g;
    }
    if (minPly > 4 && totalPosGames < 2) continue;

    const bucketsObj = {};
    let hasBucket = false;
    for (const [bucket, moveMap] of bucketMap.entries()) {
      const entries = Array.from(moveMap.entries())
        .map(([m, s]) => ({ m, g: s.g, w: s.w, d: s.d, b: s.b }))
        .sort((a, b) => b.g - a.g)
        .slice(0, maxMovesPerBucket);
      if (entries.length > 0) {
        bucketsObj[String(bucket)] = entries;
        hasBucket = true;
      }
    }

    if (hasBucket) {
      out[normFen] = bucketsObj;
      kept++;
    }
  }

  return { positions: out, count: kept };
}

async function main() {
  const startedAt = Date.now();
  console.log('[harvest] Lade aktive Spieler aus 3 Chess.com-Pools (team-germany, beta, DE)...');

  const [germanyClub, betaClub, deData] = await Promise.all([
    fetchJson('https://api.chess.com/pub/club/team-germany/members'),
    fetchJson('https://api.chess.com/pub/club/chess-com-beta/members'),
    fetchJson('https://api.chess.com/pub/country/DE/players'),
  ]);

  const germanyNames = [
    ...(germanyClub?.weekly || []).map((m) => m.username),
    ...(germanyClub?.monthly || []).map((m) => m.username),
  ].filter(Boolean);
  const betaNames = (betaClub?.weekly || []).map((m) => m.username).filter(Boolean);
  const deNames = (deData?.players || []).filter(Boolean);

  const sampledGermany = sampleEvenly(germanyNames, 70);
  const sampledBeta = sampleEvenly(betaNames, 60);
  const sampledDe = sampleEvenly(deNames, 50);

  const candidatePool = [];
  const seenPlayers = new Set();
  const pushUnique = (name) => {
    if (!name) return;
    const key = name.toLowerCase();
    if (!seenPlayers.has(key)) {
      seenPlayers.add(key);
      candidatePool.push(name);
    }
  };

  const maxLenPool = Math.max(sampledGermany.length, sampledBeta.length, sampledDe.length);
  for (let i = 0; i < maxLenPool; i++) {
    pushUnique(sampledGermany[i]);
    pushUnique(sampledBeta[i]);
    pushUnique(sampledDe[i]);
  }

  console.log(`[harvest] ${candidatePool.length} Kandidaten-Spieler gefunden.`);

  const allKeys = ['all', ...TIME_CLASSES];
  const positionMaps = Object.fromEntries(allKeys.map((k) => [k, new Map()]));
  const positionPlies = Object.fromEntries(allKeys.map((k) => [k, new Map()]));

  const seenGames = new Set();
  const gamesByBucket = Object.fromEntries(ELO_BUCKETS.map((b) => [b, 0]));
  const gamesByTimeClass = Object.fromEntries(TIME_CLASSES.map((tc) => [tc, 0]));

  let totalGames = 0;
  let playersSampled = 0;

  for (const username of candidatePool) {
    if (playersSampled >= MAX_PLAYERS) break;
    if (totalGames >= TARGET_GAMES) break;
    if (Date.now() - startedAt > MAX_RUNTIME_MS) {
      console.log('[harvest] Zeitbudget erreicht, beende Sammlung.');
      break;
    }

    playersSampled++;
    const safeUser = encodeURIComponent(username.toLowerCase());
    let data = await fetchJson(`https://api.chess.com/pub/player/${safeUser}/games/2026/12`);
    let games = data?.games || [];

    if (games.length < 6) {
      await sleep(DELAY_MS);
      const prevData = await fetchJson(`https://api.chess.com/pub/player/${safeUser}/games/2026/11`);
      if ((prevData?.games || []).length > games.length) {
        games = prevData.games;
      }
    }

    // Group per time_class and cap per player & time_class so no single bullet grinder skews the book
    const byTc = { bullet: [], blitz: [], rapid: [], daily: [] };
    for (const game of games) {
      if (game.rules !== 'chess' || !game.rated || !game.pgn || !game.url) continue;
      if (!TIME_CLASSES.includes(game.time_class)) continue;
      if (seenGames.has(game.url)) continue;
      byTc[game.time_class].push(game);
    }

    const selectedGames = [];
    for (const tc of TIME_CLASSES) {
      const list = byTc[tc];
      const capped = list.length > MAX_GAMES_PER_PLAYER_TC ? sampleEvenly(list, MAX_GAMES_PER_PLAYER_TC) : list;
      selectedGames.push(...capped);
    }

    for (const game of selectedGames) {
      if (totalGames >= TARGET_GAMES) break;
      const tc = game.time_class;
      const whiteRating = Number(game.white?.rating);
      const blackRating = Number(game.black?.rating);
      if (!Number.isFinite(whiteRating) || !Number.isFinite(blackRating)) continue;
      if (Math.min(whiteRating, blackRating) > 1900) continue;

      const tokens = extractMovesFromPgn(game.pgn);
      if (tokens.length < 2) continue;

      const chess = new Chess();
      const outcome = getOutcome(game);
      let recordedAny = false;

      const maxLen = Math.min(tokens.length, MAX_PLIES_ALL);
      for (let ply = 0; ply < maxLen; ply++) {
        const turn = chess.turn();
        const moverRating = turn === 'w' ? whiteRating : blackRating;
        const bucket = getEloBucket(moverRating);
        const normFen = normalizeFen(chess.fen());

        let moveObj;
        try {
          moveObj = chess.move(tokens[ply]);
        } catch {
          break;
        }
        if (!moveObj) break;

        recordedAny = true;
        recordMove(positionMaps.all, positionPlies.all, normFen, bucket, moveObj.san, outcome, ply);
        if (ply < MAX_PLIES_BY_TC) {
          recordMove(positionMaps[tc], positionPlies[tc], normFen, bucket, moveObj.san, outcome, ply);
        }
      }

      if (recordedAny) {
        seenGames.add(game.url);
        totalGames += 1;
        gamesByTimeClass[tc] += 1;
        const avgBucket = getEloBucket(Math.round((whiteRating + blackRating) / 2));
        gamesByBucket[avgBucket] = (gamesByBucket[avgBucket] || 0) + 1;
      }
    }

    if (playersSampled % 15 === 0) {
      console.log(
        `[harvest] Spieler: ${playersSampled}/${MAX_PLAYERS}, Partien: ${totalGames}, Tempi: ${JSON.stringify(gamesByTimeClass)}`
      );
    }

    await sleep(DELAY_MS);
  }

  const positionsByTimeClass = {};
  const positionCountByTimeClass = {};

  for (const key of allKeys) {
    const maxMoves = key === 'all' ? 7 : 6;
    const pruned = prunePositionMap(positionMaps[key], positionPlies[key], maxMoves);
    positionsByTimeClass[key] = pruned.positions;
    positionCountByTimeClass[key] = pruned.count;
  }

  const output = {
    meta: {
      source: 'Chess.com PubAPI',
      harvestedAt: new Date().toISOString(),
      totalGames,
      playersSampled,
      gamesByBucket,
      gamesByTimeClass,
      positionCount: positionCountByTimeClass.all,
      positionCountByTimeClass,
      maxPlies: MAX_PLIES_ALL,
    },
    positionsByTimeClass,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(output), 'utf8');
  const sizeKb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(
    `[harvest] Fertig! ${totalGames} Partien, ${positionCountByTimeClass.all} Positionen gesamt (${sizeKb} KB) -> ${outPath}`
  );
  console.log('[harvest] Nach Elo:', JSON.stringify(gamesByBucket));
  console.log('[harvest] Nach Tempo:', JSON.stringify(gamesByTimeClass));
  console.log('[harvest] Positionen je Tempo:', JSON.stringify(positionCountByTimeClass));
}

main().catch((err) => {
  console.error('[harvest] Fehler:', err);
  process.exit(1);
});
