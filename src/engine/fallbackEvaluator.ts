import { Chess } from 'chess.js';
import type { EngineAnalysis, EngineLine } from '../types/chess';

const PIECE_VALUES: Record<string, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Piece-square tables from White's perspective (index 0 = a8, 63 = h1)
const PAWN_PST = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 28, 28, 10,  5,  5,
   0,  0,  0, 24, 24,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const KNIGHT_PST = [
  -50,-40,-30,-30,-30,-30,-40,-50,
  -40,-20,  0,  0,  0,  0,-20,-40,
  -30,  0, 12, 16, 16, 12,  0,-30,
  -30,  5, 16, 22, 22, 16,  5,-30,
  -30,  0, 16, 22, 22, 16,  0,-30,
  -30,  5, 12, 16, 16, 12,  5,-30,
  -40,-20,  0,  5,  5,  0,-20,-40,
  -50,-40,-30,-30,-30,-30,-40,-50,
];

const BISHOP_PST = [
  -20,-10,-10,-10,-10,-10,-10,-20,
  -10,  0,  0,  0,  0,  0,  0,-10,
  -10,  0,  8, 10, 10,  8,  0,-10,
  -10,  8,  8, 12, 12,  8,  8,-10,
  -10,  0, 12, 12, 12, 12,  0,-10,
  -10, 10, 10, 10, 10, 10, 10,-10,
  -10,  5,  0,  0,  0,  0,  5,-10,
  -20,-10,-10,-10,-10,-10,-10,-20,
];

const KING_PST = [
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -30,-40,-40,-50,-50,-40,-40,-30,
  -20,-30,-30,-40,-40,-30,-30,-20,
  -10,-20,-20,-20,-20,-20,-20,-10,
   20, 20,  0,  0,  0,  0, 20, 20,
   20, 30, 10,  0,  0, 10, 30, 20,
];

function evaluateStaticWhite(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -99000 : 99000;
  }
  if (chess.isDraw() || chess.isStalemate()) return 0;

  const board = chess.board();
  let score = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      const base = PIECE_VALUES[cell.type] ?? 0;
      const idx = cell.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      let pst = 0;
      if (cell.type === 'p') pst = PAWN_PST[idx] ?? 0;
      else if (cell.type === 'n') pst = KNIGHT_PST[idx] ?? 0;
      else if (cell.type === 'b') pst = BISHOP_PST[idx] ?? 0;
      else if (cell.type === 'k') pst = KING_PST[idx] ?? 0;
      const total = base + pst;
      score += cell.color === 'w' ? total : -total;
    }
  }

  return score;
}

function negamax(chess: Chess, depth: number, alpha: number, beta: number, colorSign: number): number {
  if (depth === 0 || chess.isGameOver()) {
    return colorSign * evaluateStaticWhite(chess);
  }

  const moves = chess.moves({ verbose: true });
  // Sort captures first for faster alpha-beta cutoffs
  moves.sort((a, b) => (b.captured ? 1 : 0) - (a.captured ? 1 : 0));

  let best = -Infinity;
  for (const m of moves) {
    chess.move(m);
    const val = -negamax(chess, depth - 1, -beta, -alpha, -colorSign);
    chess.undo();
    if (val > best) best = val;
    if (val > alpha) alpha = val;
    if (alpha >= beta) break;
  }
  return best;
}

export function fallbackAnalyzePosition(fen: string, multiPv = 3, searchDepth = 2): EngineAnalysis {
  const chess = new Chess(fen);
  const turnSign = chess.turn() === 'w' ? 1 : -1;
  const moves = chess.moves({ verbose: true });

  const scored: EngineLine[] = [];
  const effectiveDepth = Math.max(1, Math.min(2, searchDepth));

  for (const m of moves) {
    chess.move(m);
    const valForMover = -negamax(chess, effectiveDepth - 1, -100000, 100000, -turnSign);
    const cpWhite = turnSign * valForMover;
    let mateWhite: number | null = null;
    if (Math.abs(cpWhite) >= 90000) {
      mateWhite = cpWhite > 0 ? 1 : -1;
    }
    chess.undo();

    const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
    scored.push({
      multipv: 1,
      uci,
      san: m.san,
      from: m.from,
      to: m.to,
      promotion: m.promotion,
      cp: Math.round(cpWhite),
      mate: mateWhite,
      pvUci: [uci],
      pvSan: [m.san],
      depth: effectiveDepth,
    });
  }

  scored.sort((a, b) => turnSign * (b.cp - a.cp));
  const lines = scored.slice(0, multiPv).map((l, idx) => ({ ...l, multipv: idx + 1 }));

  return {
    fen,
    lines,
    depth: effectiveDepth,
    source: 'fallback',
  };
}
