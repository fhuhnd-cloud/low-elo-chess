import { Chess } from 'chess.js';
import { getBotProfile, getCalibratedBotParams } from '../data/botProfiles';
import { getMovesForPosition, getTimeControlLabel } from '../data/openingDatabase';
import type {
  BookMoveStat,
  BotMoveDecision,
  BotReplyMode,
  DatabaseQueryOptions,
  EloBucket,
  EngineAnalysis,
} from '../types/chess';
import { fallbackAnalyzePosition } from './fallbackEvaluator';
import type { StockfishEngine } from './stockfish';

function weightedPick<T>(items: T[], weights: number[]): T {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return items[0];
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

function chooseBookStat(
  moves: BookMoveStat[],
  mode: BotReplyMode,
  bookExponent: number,
  excludeSan?: string
): BookMoveStat | null {
  let candidates = moves.slice(0, 6);
  if (excludeSan) {
    const filtered = candidates.filter((m) => m.san !== excludeSan);
    if (filtered.length > 0) candidates = filtered;
    else return null;
  }
  if (candidates.length === 0) return null;
  if (mode === 'most_common' || candidates.length === 1) {
    return candidates[0];
  }
  const exponent = mode === 'varied' ? 0.5 : bookExponent;
  const weights = candidates.map((m) => Math.pow(Math.max(1, m.games), exponent));
  return weightedPick(candidates, weights);
}

export async function chooseBotMove(
  fen: string,
  botElo: EloBucket,
  mode: BotReplyMode,
  engine?: StockfishEngine | null,
  dbOptions?: DatabaseQueryOptions,
  excludeSan?: string
): Promise<BotMoveDecision | null> {
  const chess = new Chess(fen);
  if (chess.isGameOver()) return null;

  const timeControl = dbOptions?.timeControl ?? 'all';
  const tcLabel = getTimeControlLabel(timeControl);
  const bot = getBotProfile(botElo);
  const cal = getCalibratedBotParams(botElo, timeControl);
  const turn = chess.turn();
  const turnSign = turn === 'w' ? 1 : -1;

  // 1. Check Elo-, time-control- & balance-specific opening database first
  const book = getMovesForPosition(fen, botElo, dbOptions);
  if (book.moves.length > 0) {
    const picked = chooseBookStat(book.moves, mode, cal.bookExponent, excludeSan);
    if (picked) {
      const legal = chess.moves({ verbose: true }).find((m) => m.san === picked.san);
      if (legal) {
        const sourceKind: BotMoveDecision['source'] =
          picked.source === 'user'
            ? 'user-book'
            : picked.source === 'mix'
            ? 'mix-book'
            : picked.source === 'chesscom'
            ? 'chesscom-book'
            : 'curated-book';

        const tcUsedLabel =
          book.generalTimeClassUsed && book.generalTimeClassUsed !== 'all'
            ? getTimeControlLabel(book.generalTimeClassUsed)
            : tcLabel;

        let note = '';
        if (sourceKind === 'user-book') {
          note = `Typische Antwort deiner Gegner im ${tcLabel} (${picked.frequencyPct}% · ${book.sourceLabel}).`;
        } else if (sourceKind === 'mix-book') {
          note = `Übliche Antwort auf ~${botElo} ${tcUsedLabel} (${picked.frequencyPct}% · ${book.sourceLabel}).`;
        } else if (sourceKind === 'chesscom-book') {
          note = `Übliche Antwort auf ~${botElo} ${tcUsedLabel} (${picked.frequencyPct}% · ${book.sourceLabel}).`;
        } else {
          note = `Übliche Antwort auf ~${botElo} ${tcLabel} (${picked.frequencyPct}% · ${book.sourceLabel}).`;
        }

        return {
          uci: picked.uci,
          san: picked.san,
          from: legal.from,
          to: legal.to,
          promotion: legal.promotion,
          source: sourceKind,
          frequencyPct: picked.frequencyPct,
          gamesInDb: picked.games,
          note,
        };
      }
    }
  }

  // 2. Out of book: humanized Elo- & time-control-calibrated choice from engine + natural moves
  let analysis: EngineAnalysis;
  if (engine) {
    analysis = await engine.analyzePosition(fen, { depth: cal.engineDepth, multiPv: 4 });
  } else {
    analysis = fallbackAnalyzePosition(fen, 4, 2);
  }

  let lines = analysis.lines;
  if (excludeSan && lines.length > 1) {
    const alt = lines.filter((l) => l.san !== excludeSan);
    if (alt.length > 0) lines = alt;
  }

  const legalMoves = chess.moves({ verbose: true });

  if (lines.length === 0) {
    const fallback = legalMoves.find((m) => m.san !== excludeSan) ?? legalMoves[0];
    return {
      uci: `${fallback.from}${fallback.to}${fallback.promotion ?? ''}`,
      san: fallback.san,
      from: fallback.from,
      to: fallback.to,
      promotion: fallback.promotion,
      source: 'engine-humanized',
      note: `${bot.name} (${botElo} ${tcLabel} · ~${cal.effectiveElo} Effektiv) improvisiert außerhalb der Eröffnung.`,
    };
  }

  const bestLine = lines[0];
  const bestMoverCp = turnSign * bestLine.cp;
  const roll = Math.random();

  if (roll < cal.blunderRate && lines.length >= 2) {
    let nonBest = lines.slice(1);
    if (cal.preventObviousDailyBlunder && botElo > 400) {
      const safer = nonBest.filter((l) => turnSign * l.cp - bestMoverCp >= -350);
      if (safer.length > 0) nonBest = safer;
    }
    const chosenLine = nonBest[Math.floor(Math.random() * nonBest.length)];
    return {
      uci: chosenLine.uci,
      san: chosenLine.san,
      from: chosenLine.from,
      to: chosenLine.to,
      promotion: chosenLine.promotion,
      source: 'engine-humanized',
      note:
        timeControl === 'bullet'
          ? `${bot.name} (${botElo} Bullet · ~${cal.effectiveElo} Effektiv) spielt unter Zeitdruck ungenau — achte auf Taktik!`
          : `${bot.name} (${botElo} ${tcLabel} · ~${cal.effectiveElo} Effektiv) spielt menschlich ungenau — achte auf taktische Chancen!`,
    };
  }

  const temp = Math.max(25, cal.acplTarget * 0.75);
  const weights = lines.map((line) => {
    const diff = turnSign * line.cp - bestMoverCp;
    let w: number;
    if (cal.preventObviousDailyBlunder && botElo > 400 && diff < -350) {
      w = 0.005;
    } else if (botElo >= 1200 && diff < -200) {
      w = 0.01;
    } else if (botElo >= 800 && diff < -350) {
      w = 0.01;
    } else {
      w = Math.exp(diff / temp);
    }
    if (cal.sharpnessBias > 0 && diff >= -120 && (line.san.includes('+') || line.san.includes('x'))) {
      w *= 1 + cal.sharpnessBias;
    }
    return w;
  });

  const chosen = weightedPick(lines, weights);
  return {
    uci: chosen.uci,
    san: chosen.san,
    from: chosen.from,
    to: chosen.to,
    promotion: chosen.promotion,
    source: 'engine-humanized',
    note: `${bot.name} (${botElo} ${tcLabel} · ~${cal.effectiveElo} Effektiv) spielt nach eigener Einschätzung außerhalb der Datenbank.`,
  };
}
