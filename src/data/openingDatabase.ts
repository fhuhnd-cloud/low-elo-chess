import { Chess } from 'chess.js';
import rawBundle from './chesscom-book.json';
import { CURATED_PRIORS, POSITION_NOTES, normalizeFen } from './curatedOpenings';
import {
  getMemoryGeneralExtraBook,
  getMemoryUserBook,
  getMemoryUserOwnMoves,
} from './indexedDbStore';
import type {
  BookMoveRaw,
  BookMoveStat,
  ChessComBookBundle,
  DataSourceMode,
  DatabaseQueryOptions,
  EloBucket,
  EngineLine,
  PersonalMoveStat,
  PositionBookResult,
  PracticalRecommendation,
  TimeControlFilter,
  UserChessComProfile,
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

export function getRecommendedEloForTimeControl(
  profile: UserChessComProfile | null,
  timeControl: TimeControlFilter
): EloBucket {
  if (!profile) return 600;
  if (timeControl === 'bullet' && profile.bulletRating) {
    return getEloBucketForRating(profile.bulletRating);
  }
  if (timeControl === 'blitz' && profile.blitzRating) {
    return getEloBucketForRating(profile.blitzRating);
  }
  if (timeControl === 'rapid' && profile.rapidRating) {
    return getEloBucketForRating(profile.rapidRating);
  }
  if (timeControl === 'daily' && profile.dailyRating) {
    return getEloBucketForRating(profile.dailyRating);
  }
  // Fallback for 'all': prefer Blitz rating (most active), then Rapid, then Bullet, then Daily
  const ref = profile.blitzRating ?? profile.rapidRating ?? profile.bulletRating ?? profile.dailyRating ?? 600;
  return getEloBucketForRating(ref);
}

export function getTimeControlLabel(tc: TimeControlFilter): string {
  if (tc === 'blitz') return 'Blitz';
  if (tc === 'rapid') return 'Rapid';
  if (tc === 'bullet') return 'Bullet';
  if (tc === 'daily') return 'Daily';
  return 'Alle';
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
  source: BookMoveStat['source'],
  displayTotalOverride?: number
): BookMoveStat[] {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const legal = chess.moves({ verbose: true });
  const legalBySan = new Map(legal.map((m) => [m.san, m]));

  const rawList = Array.from(moveMap.values())
    .filter((entry) => legalBySan.has(entry.m) && entry.g > 0)
    .sort((a, b) => b.g - a.g);

  const totalG = rawList.reduce((acc, item) => acc + item.g, 0);
  if (totalG <= 0) return [];

  const scaleFactor = displayTotalOverride ? displayTotalOverride / totalG : 1;

  return rawList.slice(0, 8).map((item) => {
    const moveObj = legalBySan.get(item.m)!;
    const uci = `${moveObj.from}${moveObj.to}${moveObj.promotion ?? ''}`;
    const games = Math.max(1, Math.round(item.g * scaleFactor));
    const whiteWins = Math.round(item.w * scaleFactor);
    const draws = Math.round(item.d * scaleFactor);
    const blackWins = Math.round(item.b * scaleFactor);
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

function collectRawForUser(
  normFen: string,
  elo: EloBucket,
  timeControl: TimeControlFilter
): { map: Map<string, BookMoveRaw>; total: number; fellBackToAllTc: boolean; blended: boolean } {
  const gatherFromTc = (tc: TimeControlFilter) => {
    const book = getMemoryUserBook(tc);
    const pos = book[normFen];
    const map = new Map<string, BookMoveRaw>();
    if (!pos) return { map, total: 0, blended: false };

    let total = 0;
    let blended = false;
    const eloStr = String(elo);
    if (pos[eloStr]) {
      total += mergeRawMoveLists(map, pos[eloStr], 1);
    }
    // Check adjacent Elo buckets (±200 at 0.6, or all user buckets lightly if still tiny)
    if (total < 6) {
      const idx = ELO_BUCKETS.indexOf(elo);
      const neighbors = [ELO_BUCKETS[idx - 1], ELO_BUCKETS[idx + 1]].filter(
        (b): b is EloBucket => b !== undefined
      );
      for (const nb of neighbors) {
        const added = mergeRawMoveLists(map, pos[String(nb)], 0.7);
        if (added > 0) {
          total += added;
          blended = true;
        }
      }
    }
    // Still empty at this Elo? Include user's games from other Elos in same time class
    if (total === 0) {
      for (const list of Object.values(pos)) {
        const added = mergeRawMoveLists(map, list, 0.8);
        if (added > 0) {
          total += added;
          blended = true;
        }
      }
    }
    return { map, total: Math.round(total), blended };
  };

  let res = gatherFromTc(timeControl);
  let fellBackToAllTc = false;
  if (res.total === 0 && timeControl !== 'all') {
    res = gatherFromTc('all');
    if (res.total > 0) fellBackToAllTc = true;
  }

  return { map: res.map, total: res.total, fellBackToAllTc, blended: res.blended };
}

function collectRawForGeneral(
  normFen: string,
  elo: EloBucket,
  timeControl: TimeControlFilter
): {
  map: Map<string, BookMoveRaw>;
  total: number;
  blended: boolean;
  isReal: boolean;
  timeClassUsed: TimeControlFilter;
} {
  const gatherFromTc = (tc: TimeControlFilter) => {
    const extraBook = getMemoryGeneralExtraBook(tc);
    const extraPos = extraBook[normFen];
    const bundleSource =
      tc === 'all'
        ? chesscomBundle.positionsByTimeClass?.all ?? chesscomBundle.positions
        : chesscomBundle.positionsByTimeClass?.[tc];
    const bundlePos = bundleSource?.[normFen];

    const map = new Map<string, BookMoveRaw>();
    let total = 0;
    let blended = false;
    const eloStr = String(elo);

    if (extraPos?.[eloStr]) total += mergeRawMoveLists(map, extraPos[eloStr], 1);
    if (bundlePos?.[eloStr]) total += mergeRawMoveLists(map, bundlePos[eloStr], 1);

    if (total < 8) {
      const idx = ELO_BUCKETS.indexOf(elo);
      const neighbors = [ELO_BUCKETS[idx - 1], ELO_BUCKETS[idx + 1]].filter(
        (b): b is EloBucket => b !== undefined
      );
      for (const nb of neighbors) {
        const addedE = mergeRawMoveLists(map, extraPos?.[String(nb)], 0.35);
        const addedB = mergeRawMoveLists(map, bundlePos?.[String(nb)], 0.35);
        if (addedE > 0 || addedB > 0) {
          total += (addedE + addedB) * 0.35;
          blended = true;
        }
      }
    }

    return { map, total: Math.round(total), blended };
  };

  if (timeControl !== 'all') {
    const tcRes = gatherFromTc(timeControl);
    if (tcRes.total >= 4 && tcRes.map.size > 0) {
      return {
        map: tcRes.map,
        total: tcRes.total,
        blended: tcRes.blended,
        isReal: true,
        timeClassUsed: timeControl,
      };
    }
  }

  const allRes = gatherFromTc('all');
  if (allRes.total >= 5 && allRes.map.size > 0) {
    return {
      map: allRes.map,
      total: allRes.total,
      blended: allRes.blended,
      isReal: true,
      timeClassUsed: 'all',
    };
  }

  const curatedPos = CURATED_PRIORS[normFen];
  if (curatedPos) {
    const curatedMoves = getNearestCuratedBucket(curatedPos, elo);
    if (curatedMoves && curatedMoves.length > 0) {
      const curatedMap = new Map<string, BookMoveRaw>();
      const curatedTotal = mergeRawMoveLists(curatedMap, curatedMoves, 1);
      return {
        map: curatedMap,
        total: curatedTotal,
        blended: false,
        isReal: false,
        timeClassUsed: 'all',
      };
    }
  }

  if (allRes.total > 0 && allRes.map.size > 0) {
    return {
      map: allRes.map,
      total: allRes.total,
      blended: allRes.blended,
      isReal: true,
      timeClassUsed: 'all',
    };
  }

  return { map: new Map(), total: 0, blended: false, isReal: false, timeClassUsed: 'all' };
}

function normalizeMapToUnitSum(input: Map<string, BookMoveRaw>): Map<string, BookMoveRaw> {
  let sum = 0;
  for (const v of input.values()) sum += v.g;
  const out = new Map<string, BookMoveRaw>();
  if (sum <= 0) return out;
  for (const [k, v] of input.entries()) {
    out.set(k, { m: k, g: v.g / sum, w: v.w / sum, d: v.d / sum, b: v.b / sum });
  }
  return out;
}

export function getMovesForPosition(
  fen: string,
  elo: EloBucket,
  options: DatabaseQueryOptions = {}
): PositionBookResult {
  const mode: DataSourceMode = options.dataSourceMode ?? 'weighted_mix';
  const timeControl: TimeControlFilter = options.timeControl ?? 'all';
  const boost = options.personalWeightBoost ?? 3;
  const normFen = normalizeFen(fen);
  const tcLabel = getTimeControlLabel(timeControl);

  // 1. ONLY USER'S OWN GAMES
  if (mode === 'mine_only') {
    const userRes = collectRawForUser(normFen, elo, timeControl);
    if (userRes.total > 0 && userRes.map.size > 0) {
      const moves = convertToBookStats(fen, userRes.map, 'user');
      return {
        moves,
        totalGames: userRes.total,
        personalGames: userRes.total,
        generalGames: 0,
        personalWeightPct: 100,
        sourceLabel: userRes.fellBackToAllTc
          ? `Nur deine Partien (Alle · ${userRes.total})`
          : `Nur deine Partien (${tcLabel} · ${userRes.total})`,
        isChessComReal: true,
        blendedFromNeighbors: userRes.blended,
        modeUsed: 'mine_only',
      };
    }
    return {
      moves: [],
      totalGames: 0,
      personalGames: 0,
      generalGames: 0,
      personalWeightPct: 0,
      sourceLabel: `Keine eigenen Partien hier (${tcLabel})`,
      isChessComReal: false,
      blendedFromNeighbors: false,
      modeUsed: 'mine_only',
    };
  }

  // 2. ONLY GENERAL CHESS.COM DATABASE
  if (mode === 'general_only') {
    const genRes = collectRawForGeneral(normFen, elo, timeControl);
    if (genRes.total > 0 && genRes.map.size > 0) {
      const moves = convertToBookStats(fen, genRes.map, genRes.isReal ? 'chesscom' : 'curated');
      const usedTcLabel =
        genRes.timeClassUsed !== 'all' ? getTimeControlLabel(genRes.timeClassUsed) : 'Alle Tempi';
      const tcSuffix = genRes.blended ? `${usedTcLabel} · ±200` : usedTcLabel;
      return {
        moves,
        totalGames: genRes.total,
        personalGames: 0,
        generalGames: genRes.total,
        personalWeightPct: 0,
        sourceLabel: genRes.isReal
          ? `Allg. Chess.com-DB (${tcSuffix})`
          : 'Basis-Eröffnungsbuch',
        isChessComReal: genRes.isReal,
        blendedFromNeighbors: genRes.blended,
        modeUsed: 'general_only',
        generalTimeClassUsed: genRes.timeClassUsed,
      };
    }
    return {
      moves: [],
      totalGames: 0,
      personalGames: 0,
      generalGames: 0,
      personalWeightPct: 0,
      sourceLabel: 'Außerhalb der Datenbank',
      isChessComReal: false,
      blendedFromNeighbors: false,
      modeUsed: 'general_only',
      generalTimeClassUsed: 'all',
    };
  }

  // 3. WEIGHTED MIX (PERSONAL + GENERAL BALANCED)
  const userRes = collectRawForUser(normFen, elo, timeControl);
  const genRes = collectRawForGeneral(normFen, elo, timeControl);
  const usedTcLabel =
    genRes.timeClassUsed !== 'all' ? getTimeControlLabel(genRes.timeClassUsed) : 'Alle Tempi';

  if (userRes.total === 0 && genRes.total === 0) {
    return {
      moves: [],
      totalGames: 0,
      personalGames: 0,
      generalGames: 0,
      personalWeightPct: 0,
      sourceLabel: 'Außerhalb der Datenbank',
      isChessComReal: false,
      blendedFromNeighbors: false,
      modeUsed: 'weighted_mix',
      generalTimeClassUsed: 'all',
    };
  }

  if (userRes.total === 0) {
    const moves = convertToBookStats(fen, genRes.map, genRes.isReal ? 'chesscom' : 'curated');
    return {
      moves,
      totalGames: genRes.total,
      personalGames: 0,
      generalGames: genRes.total,
      personalWeightPct: 0,
      sourceLabel: genRes.isReal
        ? `Mix: nur Allg. DB (${usedTcLabel} · 0 eig.)`
        : 'Basis-Eröffnungsbuch',
      isChessComReal: genRes.isReal,
      blendedFromNeighbors: genRes.blended,
      modeUsed: 'weighted_mix',
      generalTimeClassUsed: genRes.timeClassUsed,
    };
  }

  if (genRes.total === 0) {
    const moves = convertToBookStats(fen, userRes.map, 'user');
    return {
      moves,
      totalGames: userRes.total,
      personalGames: userRes.total,
      generalGames: 0,
      personalWeightPct: 100,
      sourceLabel: `Mix: nur eig. Partien (${userRes.total})`,
      isChessComReal: true,
      blendedFromNeighbors: userRes.blended,
      modeUsed: 'weighted_mix',
      generalTimeClassUsed: 'all',
    };
  }

  // Smooth Bayesian-like weighting: personal games count strongly even when sample is small,
  // capped at 72% so a tiny sample never crowds out reality.
  const alpha = Math.min(0.72, (userRes.total * boost) / (userRes.total * boost + 18));
  const userNorm = normalizeMapToUnitSum(userRes.map);
  const genNorm = normalizeMapToUnitSum(genRes.map);

  const combined = new Map<string, BookMoveRaw>();
  const allKeys = new Set([...userNorm.keys(), ...genNorm.keys()]);
  for (const san of allKeys) {
    const u = userNorm.get(san);
    const g = genNorm.get(san);
    combined.set(san, {
      m: san,
      g: (u?.g ?? 0) * alpha + (g?.g ?? 0) * (1 - alpha),
      w: (u?.w ?? 0) * alpha + (g?.w ?? 0) * (1 - alpha),
      d: (u?.d ?? 0) * alpha + (g?.d ?? 0) * (1 - alpha),
      b: (u?.b ?? 0) * alpha + (g?.b ?? 0) * (1 - alpha),
    });
  }

  const totalCombined = userRes.total + genRes.total;
  const weightPct = Math.round(alpha * 100);
  const moves = convertToBookStats(fen, combined, 'mix', totalCombined);

  return {
    moves,
    totalGames: totalCombined,
    personalGames: userRes.total,
    generalGames: genRes.total,
    personalWeightPct: weightPct,
    sourceLabel: `Mix (${usedTcLabel} · ${weightPct}% eig. · ${userRes.total}+${genRes.total})`,
    isChessComReal: true,
    blendedFromNeighbors: userRes.blended || genRes.blended,
    modeUsed: 'weighted_mix',
    generalTimeClassUsed: genRes.timeClassUsed,
  };
}

/**
 * Returns the moves the user (Umberto1896) actually played in this position, plus their win rate.
 */
export function getPersonalMoveStats(
  fen: string,
  timeControl: TimeControlFilter = 'all'
): PersonalMoveStat[] {
  const normFen = normalizeFen(fen);
  const chess = new Chess(fen);
  const turn = chess.turn();

  let list = getMemoryUserOwnMoves(timeControl)[normFen];
  if ((!list || list.length === 0) && timeControl !== 'all') {
    list = getMemoryUserOwnMoves('all')[normFen];
  }
  if (!list || list.length === 0) return [];

  return list.slice(0, 4).map((item) => {
    const wins = turn === 'w' ? item.w : item.b;
    return {
      san: item.m,
      games: item.g,
      winRate: Math.round((wins / Math.max(1, item.g)) * 100),
    };
  });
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
  const bundlePos = (chesscomBundle.positionsByTimeClass?.all ?? chesscomBundle.positions)?.[normFen];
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

function smoothedScore(wins: number, draws: number, games: number): number {
  const priorGames = 12;
  return (wins + 0.5 * draws + 0.5 * priorGames) / (games + priorGames);
}

export function getPracticalRecommendation(
  fen: string,
  opponentElo: EloBucket,
  engineLines: EngineLine[],
  options: DatabaseQueryOptions = {}
): PracticalRecommendation | null {
  const book = getMovesForPosition(fen, opponentElo, options);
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
    if (stat.games < 2 && book.isChessComReal && book.modeUsed !== 'mine_only') continue;

    const engLine = engineBySan.get(stat.san);
    let diffFromEngineCp: number | undefined;
    if (bestEngine && engLine) {
      const sign = turn === 'w' ? 1 : -1;
      diffFromEngineCp = sign * (engLine.cp - bestEngine.cp);
      if (diffFromEngineCp < -95) continue;
    }

    const moverWins = turn === 'w' ? stat.whiteWins : stat.blackWins;
    const score = smoothedScore(moverWins, stat.draws, stat.games);
    const effectiveRank = score + (stat.frequencyPct >= 15 ? 0.01 : 0);

    let replies: BookMoveStat[] = [];
    let trapReply: string | undefined;
    try {
      const after = new Chess(fen);
      after.move(stat.san);
      const replyBook = getMovesForPosition(after.fen(), opponentElo, options);
      replies = replyBook.moves.slice(0, 3);
      if (replies.length > 0) trapReply = replies[0].san;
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

  if (!bestCandidate && book.moves[0]) {
    const stat = book.moves[0];
    const moverWins = turn === 'w' ? stat.whiteWins : stat.blackWins;
    bestCandidate = {
      stat,
      smoothed: smoothedScore(moverWins, stat.draws, stat.games),
      diffCp:
        bestEngine && engineBySan.get(stat.san)
          ? (turn === 'w' ? 1 : -1) * (engineBySan.get(stat.san)!.cp - bestEngine.cp)
          : undefined,
      replies: [],
    };
  }

  if (!bestCandidate) return null;

  const isSameAsEngineBest = bestEngine ? bestCandidate.stat.san === bestEngine.san : true;
  const { stat, replies, trapReply, diffCp } = bestCandidate;

  const strengthWord = stat.moverWinRate >= 50 ? 'starke ' : '';
  const sourceNoun =
    book.modeUsed === 'mine_only'
      ? 'deinen Partien'
      : book.modeUsed === 'weighted_mix'
      ? `Mix (${book.personalWeightPct}% eigene)`
      : book.isChessComReal
      ? 'Chess.com'
      : 'Referenzbuch';

  let reason = `Gegen ${opponentElo}-Elo-Gegner holt ${stat.san} ${strengthWord}${Math.round(stat.moverWinRate)}% Siege (${stat.games} in ${sourceNoun}).`;
  if (trapReply) {
    reason += ` Häufigste Antwort: ${trapReply} (${replies[0]?.frequencyPct ?? 0}%).`;
  }
  if (!isSameAsEngineBest && diffCp !== undefined && diffCp >= -95) {
    reason = `Praktischer Tipp gegen ${opponentElo} Elo: ${stat.san} gewinnt ${Math.round(stat.moverWinRate)}% (${sourceNoun}) und stellt Gegner vor typische Alltagsprobleme.`;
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
