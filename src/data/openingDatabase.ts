import { Chess } from 'chess.js';
import rawBundle from './chesscom-book.json';
import { CURATED_PRIORS, POSITION_NOTES, normalizeFen } from './curatedOpenings';
import { getMemoryUserBook } from './indexedDbStore';
import type {
  BookMoveRaw,
  BookMoveStat,
  ChessComBookBundle,
  EloBucket,
  EngineLine,
  PositionBookResult,
  PracticalRecommendation,
} from '../types/chess';
import { ELO_BUCKETS } from '../types/chess';

const chesscomBundle = rawBundle as ChessComBookBundle;

export function getChessComBundleMeta() {
  return chesscomBundle.meta;
}

export function getEloBucketForRating(rating: number): EloBucket {
  if (rating < 500) return 400;
  if (rating < 700) return 600;
  if (rating < 900) return 800;
  if (rating < 1100) return 1000;
  if (rating < 1300) return 1200;
  if (rating < 1500) return 1400;
  return 1600;
}

export function getPositionNote(fen: string): string | undefined {
  return POSITION_NOTES[normalizeFen(fen)];
}

function mergeRawMoveLists(
  target: Map<string, BookMoveRaw>,
  list: BookMoveRaw[] | undefined,
  weight = 1
): number {
  if (!list || list.length === 0) return 0;
  let added = 0;
  for (const item of list) {
    const scaledG = item.g * weight;
    const prev = target.get(item.m);
    if (prev) {
      prev.g += scaledG;
      prev.w += item.w * weight;
      prev.d += item.d * weight;
      prev.b += item.b * weight;
    } else {
      target.set(item.m, {
        m: item.m,
        g: scaledG,
        w: item.w * weight,
        d: item.d * weight,
        b: item.b * weight,
      });
    }
    added += item.g;
  }
  return added;
}

function getNearestCuratedBucket(
  entry: Partial<Record<EloBucket, BookMoveRaw[]>>,
  elo: EloBucket
): BookMoveRaw[] | undefined {
  if (entry[elo]) return entry[elo];
  let best: { diff: number; list: BookMoveRaw[] } | null = null;
  for (const [k, list] of Object.entries(entry)) {
    if (!list) continue;
    const diff = Math.abs(Number(k) - elo);
    if (!best || diff < best.diff) {
      best = { diff, list };
    }
  }
  return best?.list;
}

function convertToBookStats(
  fen: string,
  moveMap: Map<string, BookMoveRaw>,
  source: 'chesscom' | 'user' | 'curated'
): BookMoveStat[] {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const legal = chess.moves({ verbose: true });
  const legalBySan = new Map(legal.map((m) => [m.san, m]));

  const rawList = Array.from(moveMap.values())
    .filter((entry) => legalBySan.has(entry.m))
    .sort((a, b) => b.g - a.g);

  const totalG = rawList.reduce((acc, item) => acc + item.g, 0);
  if (totalG <= 0) return [];

  return rawList.slice(0, 8).map((item) => {
    const moveObj = legalBySan.get(item.m)!;
    const uci = `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`;
    const games = Math.max(1, Math.round(item.g));
    const whiteWins = Math.round(item.w);
    const draws = Math.round(item.d);
    const blackWins = Math.round(item.b);
    const denom = Math.max(1e-6, item.g);
    const moverWins = turn === 'w' ? item.w : item.b;
    const moverWinRate = (moverWins / denom) * 100;
    const moverScore = ((moverWins + 0.5 * item.d) / denom) * 100;

    return {
      san: item.m,
      uci,
      from: moveObj.from,
      to: moveObj.to,
      games,
      whiteWins,
      draws,
      blackWins,
      frequencyPct: Math.round((item.g / totalG) * 1000) / 10,
      moverWinRate: Math.round(moverWinRate * 10) / 10,
      moverScore: Math.round(moverScore * 10) / 10,
      source,
    };
  });
}

export function getMovesForPosition(fen: string, elo: EloBucket): PositionBookResult {
  const normFen = normalizeFen(fen);
  const userBook = getMemoryUserBook();
  const userPos = userBook[normFen];
  const bundlePos = chesscomBundle.positions[normFen];
  const curatedPos = CURATED_PRIORS[normFen];

  const moveMap = new Map<string, BookMoveRaw>();
  let userGames = 0;
  let realGames = 0;
  let blendedFromNeighbors = false;

  const eloStr = String(elo);
  if (userPos?.[eloStr]) {
    userGames += mergeRawMoveLists(moveMap, userPos[eloStr], 1);
  }
  if (bundlePos?.[eloStr]) {
    realGames += mergeRawMoveLists(moveMap, bundlePos[eloStr], 1);
  }

  // Smoothly blend neighboring buckets (±200 Elo at 0.35 weight) only if exact sample is small
  if (userGames + realGames < 8) {
    const idx = ELO_BUCKETS.indexOf(elo);
    const neighbors = [ELO_BUCKETS[idx - 1], ELO_BUCKETS[idx + 1]].filter(
      (b): b is EloBucket => b !== undefined
    );
    for (const nb of neighbors) {
      const nbStr = String(nb);
      const addedUser = mergeRawMoveLists(moveMap, userPos?.[nbStr], 0.35);
      const addedReal = mergeRawMoveLists(moveMap, bundlePos?.[nbStr], 0.35);
      if (addedUser > 0 || addedReal > 0) {
        userGames += addedUser * 0.35;
        realGames += addedReal * 0.35;
        blendedFromNeighbors = true;
      }
    }
  }

  const totalReal = Math.round(userGames + realGames);

  // Use real Chess.com / user data whenever we have at least 5 games
  if (totalReal >= 5 && moveMap.size > 0) {
    const source: 'chesscom' | 'user' = userGames > realGames ? 'user' : 'chesscom';
    const moves = convertToBookStats(fen, moveMap, source);
    if (moves.length > 0) {
      const sourceLabel =
        userGames > 0 && realGames > 0
          ? 'Chess.com + Eigene Partien'
          : userGames > 0
          ? 'Eigene Chess.com-Partien'
          : 'Chess.com-Datenbank';
      return {
        moves,
        totalGames: totalReal,
        sourceLabel: blendedFromNeighbors ? `${sourceLabel} (Elo ±200)` : sourceLabel,
        isChessComReal: true,
        blendedFromNeighbors,
      };
    }
  }

  // Fallback to curated priors if real sample size is too tiny (< 5)
  if (curatedPos) {
    const curatedMoves = getNearestCuratedBucket(curatedPos, elo);
    if (curatedMoves && curatedMoves.length > 0) {
      const curatedMap = new Map<string, BookMoveRaw>();
      const totalCurated = mergeRawMoveLists(curatedMap, curatedMoves, 1);
      const moves = convertToBookStats(fen, curatedMap, 'curated');
      if (moves.length > 0) {
        return {
          moves,
          totalGames: totalCurated,
          sourceLabel: 'Basis-Eröffnungsbuch (Richtwerte)',
          isChessComReal: false,
          blendedFromNeighbors: false,
        };
      }
    }
  }

  // Even small real sample (1..4 games) is still helpful in Explorer if no curated fallback exists
  if (totalReal > 0 && moveMap.size > 0) {
    const moves = convertToBookStats(fen, moveMap, userGames > realGames ? 'user' : 'chesscom');
    if (moves.length > 0) {
      return {
        moves,
        totalGames: totalReal,
        sourceLabel: 'Chess.com (kleine Stichprobe)',
        isChessComReal: true,
        blendedFromNeighbors,
      };
    }
  }

  return {
    moves: [],
    totalGames: 0,
    sourceLabel: 'Außerhalb der Datenbank',
    isChessComReal: false,
    blendedFromNeighbors: false,
  };
}

export function isBookMove(fenBefore: string, san: string, ply: number): boolean {
  if (ply > 12) return false;
  const normFen = normalizeFen(fenBefore);
  const curated = CURATED_PRIORS[normFen];
  if (curated) {
    for (const list of Object.values(curated)) {
      if (list?.some((item) => item.m === san)) return true;
    }
  }
  const bundlePos = chesscomBundle.positions[normFen];
  if (bundlePos) {
    let total = 0;
    let found = 0;
    for (const list of Object.values(bundlePos)) {
      for (const item of list) {
        total += item.g;
        if (item.m === san) found += item.g;
      }
    }
    if (found >= 4 || (total > 0 && found / total >= 0.08 && found >= 2)) {
      return true;
    }
  }
  return false;
}

/**
 * Bayesian-smoothed win rate (0..1) using a 50% prior over 12 virtual games
 * so tiny samples don't artificially crown a lucky 1/1 move.
 */
function smoothedScore(wins: number, draws: number, games: number): number {
  const priorGames = 12;
  return (wins + 0.5 * draws + 0.5 * priorGames) / (games + priorGames);
}

export function getPracticalRecommendation(
  fen: string,
  opponentElo: EloBucket,
  engineLines: EngineLine[]
): PracticalRecommendation | null {
  const book = getMovesForPosition(fen, opponentElo);
  if (book.moves.length === 0) return null;

  const chess = new Chess(fen);
  const turn = chess.turn();
  const bestEngine = engineLines[0];

  const engineBySan = new Map<string, EngineLine>();
  for (const line of engineLines) {
    engineBySan.set(line.san, line);
  }

  let bestCandidate: {
    stat: BookMoveStat;
    smoothed: number;
    diffCp?: number;
    replies: BookMoveStat[];
    trapReply?: string;
  } | null = null;

  for (const stat of book.moves.slice(0, 6)) {
    if (stat.games < 3 && book.isChessComReal) continue;

    const engLine = engineBySan.get(stat.san);
    let diffFromEngineCp: number | undefined;
    if (bestEngine && engLine) {
      const sign = turn === 'w' ? 1 : -1;
      diffFromEngineCp = sign * (engLine.cp - bestEngine.cp); // <= 0 means worse than engine
      // Never recommend a major blunder as a practical weapon (allow up to ~0.9 pawns worse if win rate is high)
      if (diffFromEngineCp < -95) continue;
    }

    const moverWins = turn === 'w' ? stat.whiteWins : stat.blackWins;
    const score = smoothedScore(moverWins, stat.draws, stat.games);

    // Bonus only if it's genuinely played and safe
    const effectiveRank = score + (stat.frequencyPct >= 15 ? 0.01 : 0);

    // Check expected opponent replies after this move
    let replies: BookMoveStat[] = [];
    let trapReply: string | undefined;
    try {
      const after = new Chess(fen);
      after.move(stat.san);
      const replyBook = getMovesForPosition(after.fen(), opponentElo);
      replies = replyBook.moves.slice(0, 3);
      if (replies.length > 0) {
        trapReply = replies[0].san;
      }
    } catch {
      replies = [];
    }

    if (!bestCandidate || effectiveRank > bestCandidate.smoothed) {
      bestCandidate = {
        stat,
        smoothed: effectiveRank,
        diffCp: diffFromEngineCp,
        replies,
        trapReply,
      };
    }
  }

  // Fallback to top-frequency move if all filtered out
  if (!bestCandidate && book.moves[0]) {
    const stat = book.moves[0];
    const moverWins = turn === 'w' ? stat.whiteWins : stat.blackWins;
    bestCandidate = {
      stat,
      smoothed: smoothedScore(moverWins, stat.draws, stat.games),
      diffCp: bestEngine && engineBySan.get(stat.san)
        ? (turn === 'w' ? 1 : -1) * (engineBySan.get(stat.san)!.cp - bestEngine.cp)
        : undefined,
      replies: [],
    };
  }

  if (!bestCandidate) return null;

  const isSameAsEngineBest = bestEngine ? bestCandidate.stat.san === bestEngine.san : true;
  const { stat, replies, trapReply, diffCp } = bestCandidate;

  const strengthWord = stat.moverWinRate >= 50 ? 'starke ' : '';
  let reason = `Gegen ${opponentElo}-Elo-Gegner holt ${stat.san} ${strengthWord}${Math.round(stat.moverWinRate)}% Siege (${stat.games} ${book.isChessComReal ? 'Partien auf Chess.com' : 'Referenzpartien'}).`;
  if (trapReply) {
    reason += ` Häufigste Antwort dort: ${trapReply} (${replies[0]?.frequencyPct ?? 0}%).`;
  }
  if (!isSameAsEngineBest && diffCp !== undefined && diffCp >= -95) {
    reason = `Praktischer Tipp gegen ${opponentElo} Elo: ${stat.san} gewinnt ${Math.round(stat.moverWinRate)}% (${stat.games} Partien) und stellt Gegner vor typische Alltagsprobleme.`;
  }

  return {
    san: stat.san,
    uci: stat.uci,
    from: stat.from,
    to: stat.to,
    games: stat.games,
    moverWinRate: stat.moverWinRate,
    smoothedScore: bestCandidate.smoothed,
    frequencyPct: stat.frequencyPct,
    source: stat.source,
    reason,
    opponentCommonTrapReply: trapReply,
    expectedReplies: replies,
    diffFromEngineCp: diffCp,
    isSameAsEngineBest,
  };
}
