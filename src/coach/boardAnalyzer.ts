import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import type { BoardMaterialSummary, NonKingPiece } from '../types/chess';

export const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 100,
};

export const PIECE_NAMES_DE: Record<PieceSymbol, string> = {
  p: 'Bauer',
  n: 'Springer',
  b: 'Läufer',
  r: 'Turm',
  q: 'Dame',
  k: 'König',
};

export const PIECE_NAMES_GEN_DE: Record<PieceSymbol, string> = {
  p: 'des Bauern',
  n: 'des Springers',
  b: 'des Läufers',
  r: 'des Turms',
  q: 'der Dame',
  k: 'des Königs',
};

export const PIECE_NAMES_ACC_DE: Record<PieceSymbol, string> = {
  p: 'den Bauern',
  n: 'den Springer',
  b: 'den Läufer',
  r: 'den Turm',
  q: 'die Dame',
  k: 'den König',
};

const FIGURINE_MAP_WHITE: Record<string, string> = {
  K: '♔',
  Q: '♕',
  R: '♖',
  B: '♗',
  N: '♘',
};

const FIGURINE_MAP_BLACK: Record<string, string> = {
  K: '♚',
  Q: '♛',
  R: '♜',
  B: '♝',
  N: '♞',
};

export function formatFigurineSan(san: string, color: Color = 'w'): string {
  if (!san) return '';
  const first = san[0];
  const map = color === 'w' ? FIGURINE_MAP_WHITE : FIGURINE_MAP_BLACK;
  if (map[first]) {
    return `${map[first]}${san.slice(1)}`;
  }
  return san;
}

const CENTER_SQUARES = new Set<string>(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTER = new Set<string>(['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6']);

export interface PieceThreat {
  square: Square;
  piece: PieceSymbol;
  value: number;
  attackedBy: PieceSymbol[];
  defendedBy: PieceSymbol[];
  lowestAttackerValue: number;
  isUndefended: boolean;
  isLosingExchange: boolean;
}

export interface BoardMoveInsights {
  piece: PieceSymbol;
  from: Square;
  to: Square;
  captured?: PieceSymbol;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastleKing: boolean;
  isCastleQueen: boolean;
  isPromotion: boolean;
  isCenterControl: boolean;
  isExtendedCenter: boolean;
  isDevelopment: boolean;
  isEarlyQueen: boolean;
  isKnightOnRim: boolean;
  isAttackingWeakF: boolean;
  isMovingSamePieceAgain: boolean;
  isMaterialSacrifice: boolean;
  materialDelta: number; // positive if mover gained material immediately
  hangingMovedPiece: PieceThreat | null;
  hangingOwnPieces: PieceThreat[];
  forkedTargets: Array<{ square: Square; piece: PieceSymbol }>;
}

/**
 * Returns all pieces of `byColor` attacking `targetSquare` using chess.js's built-in
 * `attackers()` if available, falling back to a direct geometric ray scan.
 */
export function getAttackersOfSquare(chess: Chess, targetSquare: Square, byColor: Color): PieceSymbol[] {
  const results: PieceSymbol[] = [];
  const chessWithAttackers = chess as Chess & {
    attackers?: (square: Square, color: Color) => Square[];
  };

  if (typeof chessWithAttackers.attackers === 'function') {
    const squares = chessWithAttackers.attackers(targetSquare, byColor);
    for (const sq of squares) {
      const p = chess.get(sq);
      if (p) results.push(p.type);
    }
    return results.sort((a, b) => PIECE_VALUES[a] - PIECE_VALUES[b]);
  }

  // Fallback ray scan (safe for any chess.js version)
  const file = targetSquare.charCodeAt(0) - 97;
  const rank = Number(targetSquare[1]) - 1;
  const getAt = (f: number, r: number) => {
    if (f < 0 || f > 7 || r < 0 || r > 7) return null;
    const sq = `${String.fromCharCode(97 + f)}${r + 1}` as Square;
    return chess.get(sq) ?? null;
  };

  // Pawns
  const pawnDir = byColor === 'w' ? -1 : 1;
  for (const df of [-1, 1]) {
    const p = getAt(file + df, rank + pawnDir);
    if (p && p.color === byColor && p.type === 'p') results.push('p');
  }
  // Knights
  const knightSteps = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  for (const [df, dr] of knightSteps) {
    const p = getAt(file + df, rank + dr);
    if (p && p.color === byColor && p.type === 'n') results.push('n');
  }
  // King
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const p = getAt(file + df, rank + dr);
      if (p && p.color === byColor && p.type === 'k') results.push('k');
    }
  }
  // Diagonal sliders (bishop/queen)
  for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let f = file + df;
    let r = rank + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const p = getAt(f, r);
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) results.push(p.type);
        break;
      }
      f += df;
      r += dr;
    }
  }
  // Orthogonal sliders (rook/queen)
  for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let f = file + df;
    let r = rank + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const p = getAt(f, r);
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) results.push(p.type);
        break;
      }
      f += df;
      r += dr;
    }
  }

  return results.sort((a, b) => PIECE_VALUES[a] - PIECE_VALUES[b]);
}

export function getMaterialBalanceForColor(chess: Chess, color: Color): number {
  let own = 0;
  let opp = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue;
      if (cell.color === color) own += PIECE_VALUES[cell.type];
      else opp += PIECE_VALUES[cell.type];
    }
  }
  return own - opp;
}

const NON_KING_ORDER: NonKingPiece[] = ['p', 'n', 'b', 'r', 'q'];
const INITIAL_COUNTS: Record<NonKingPiece, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
};

export function getBoardMaterialSummary(fen: string): BoardMaterialSummary {
  const chess = new Chess(fen);
  const counts: Record<Color, Record<NonKingPiece, number>> = {
    w: { p: 0, n: 0, b: 0, r: 0, q: 0 },
    b: { p: 0, n: 0, b: 0, r: 0, q: 0 },
  };
  const points: Record<Color, number> = { w: 0, b: 0 };

  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue;
      const p = cell.type as NonKingPiece;
      counts[cell.color][p] += 1;
      points[cell.color] += PIECE_VALUES[p];
    }
  }

  const computeMissingPieces = (owner: Color): NonKingPiece[] => {
    const c = counts[owner];
    const extraPromoted =
      Math.max(0, c.q - INITIAL_COUNTS.q) +
      Math.max(0, c.r - INITIAL_COUNTS.r) +
      Math.max(0, c.b - INITIAL_COUNTS.b) +
      Math.max(0, c.n - INITIAL_COUNTS.n);

    const missing: Record<NonKingPiece, number> = {
      p: Math.max(0, INITIAL_COUNTS.p - c.p - extraPromoted),
      n: Math.max(0, INITIAL_COUNTS.n - c.n),
      b: Math.max(0, INITIAL_COUNTS.b - c.b),
      r: Math.max(0, INITIAL_COUNTS.r - c.r),
      q: Math.max(0, INITIAL_COUNTS.q - c.q),
    };

    const result: NonKingPiece[] = [];
    for (const p of NON_KING_ORDER) {
      for (let i = 0; i < missing[p]; i++) result.push(p);
    }
    return result;
  };

  return {
    w: {
      points: points.w,
      advantage: Math.max(0, points.w - points.b),
      capturedPieces: computeMissingPieces('b'),
    },
    b: {
      points: points.b,
      advantage: Math.max(0, points.b - points.w),
      capturedPieces: computeMissingPieces('w'),
    },
  };
}

function inspectThreatOnSquare(chess: Chess, square: Square, piece: PieceSymbol, owner: Color): PieceThreat | null {
  if (piece === 'k') return null;
  const enemy: Color = owner === 'w' ? 'b' : 'w';
  const attackedBy = getAttackersOfSquare(chess, square, enemy);
  if (attackedBy.length === 0) return null;
  const defendedBy = getAttackersOfSquare(chess, square, owner);
  const value = PIECE_VALUES[piece];
  const lowestAttackerValue = PIECE_VALUES[attackedBy[0]];
  const isUndefended = defendedBy.length === 0;
  const isLosingExchange = lowestAttackerValue < value;
  if (!isUndefended && !isLosingExchange && attackedBy.length <= defendedBy.length) {
    return null;
  }
  return {
    square,
    piece,
    value,
    attackedBy,
    defendedBy,
    lowestAttackerValue,
    isUndefended,
    isLosingExchange,
  };
}

export function analyzeMoveOnBoard(
  fenBefore: string,
  sanOrUci: string,
  ply: number,
  previousMoverSquares: string[] = []
): BoardMoveInsights | null {
  const before = new Chess(fenBefore);
  const mover = before.turn();
  const enemy: Color = mover === 'w' ? 'b' : 'w';

  let moveObj;
  try {
    moveObj = before.move(sanOrUci);
  } catch {
    return null;
  }
  if (!moveObj) return null;

  const after = before; // mutated to post-move position
  const captured = moveObj.captured;
  const materialDelta = captured ? PIECE_VALUES[captured] : 0;

  const ownHomeRank = mover === 'w' ? '1' : '8';
  const isMinor = moveObj.piece === 'n' || moveObj.piece === 'b';
  const isDevelopment = isMinor && moveObj.from[1] === ownHomeRank && moveObj.to[1] !== ownHomeRank;
  const isEarlyQueen = moveObj.piece === 'q' && ply <= 8 && !captured && !moveObj.san.includes('+');
  const isKnightOnRim = moveObj.piece === 'n' && (moveObj.to[0] === 'a' || moveObj.to[0] === 'h');
  const isCenterControl = CENTER_SQUARES.has(moveObj.to);
  const isExtendedCenter = EXTENDED_CENTER.has(moveObj.to);
  const isCastleKing = moveObj.san.startsWith('O-O') && !moveObj.san.startsWith('O-O-O');
  const isCastleQueen = moveObj.san.startsWith('O-O-O');
  const isMovingSamePieceAgain = ply <= 10 && previousMoverSquares.includes(moveObj.from);

  // Weak f7 / f2 attack check
  const weakF: Square = mover === 'w' ? 'f7' : 'f2';
  let isAttackingWeakF = false;
  if (moveObj.to !== weakF) {
    const attackersOnWeak = getAttackersOfSquare(after, weakF, mover);
    const beforeCheck = new Chess(fenBefore);
    const prevAttackersOnWeak = getAttackersOfSquare(beforeCheck, weakF, mover);
    isAttackingWeakF = attackersOnWeak.length > prevAttackersOnWeak.length;
  }

  // Hanging / undefended pieces belonging to mover after this move
  const hangingOwnPieces: PieceThreat[] = [];
  let hangingMovedPiece: PieceThreat | null = null;
  const board = after.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell || cell.color !== mover || cell.type === 'k') continue;
      const sq = `${String.fromCharCode(97 + c)}${8 - r}` as Square;
      const threat = inspectThreatOnSquare(after, sq, cell.type, mover);
      if (threat) {
        if (sq === moveObj.to) hangingMovedPiece = threat;
        hangingOwnPieces.push(threat);
      }
    }
  }
  hangingOwnPieces.sort((a, b) => b.value - a.value);

  // Did the moved piece create a sacrifice (non-pawn piece left capturable with net loss)?
  const isMaterialSacrifice =
    hangingMovedPiece !== null &&
    hangingMovedPiece.value >= 3 &&
    (hangingMovedPiece.isUndefended || hangingMovedPiece.isLosingExchange) &&
    materialDelta < hangingMovedPiece.value;

  // Fork detection: moved piece attacks >= 2 valuable/undefended enemy pieces simultaneously
  const forkedTargets: Array<{ square: Square; piece: PieceSymbol }> = [];
  if (!isCheckmate(after)) {
    const moverValue = PIECE_VALUES[moveObj.piece];
    const enemyMoves = after.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = enemyMoves[r][c];
        if (!cell || cell.color !== enemy) continue;
        const sq = `${String.fromCharCode(97 + c)}${8 - r}` as Square;
        const attackers = getAttackersOfSquare(after, sq, mover);
        if (attackers.length === 0) continue;
        // Check specifically if moved piece itself attacks sq via pseudo-capture check on isolated copy
        if (doesSquareAttack(after, moveObj.to, sq)) {
          const defenders = getAttackersOfSquare(after, sq, enemy);
          if (
            cell.type === 'k' ||
            cell.type === 'q' ||
            PIECE_VALUES[cell.type] > moverValue ||
            (defenders.length === 0 && PIECE_VALUES[cell.type] >= 3)
          ) {
            forkedTargets.push({ square: sq, piece: cell.type });
          }
        }
      }
    }
  }

  return {
    piece: moveObj.piece,
    from: moveObj.from,
    to: moveObj.to,
    captured,
    isCheck: after.isCheck(),
    isCheckmate: after.isCheckmate(),
    isCastleKing,
    isCastleQueen,
    isPromotion: Boolean(moveObj.promotion),
    isCenterControl,
    isExtendedCenter,
    isDevelopment,
    isEarlyQueen,
    isKnightOnRim,
    isAttackingWeakF,
    isMovingSamePieceAgain,
    isMaterialSacrifice,
    materialDelta,
    hangingMovedPiece,
    hangingOwnPieces,
    forkedTargets: forkedTargets.length >= 2 ? forkedTargets : [],
  };
}

function isCheckmate(chess: Chess): boolean {
  return chess.isCheckmate();
}

function doesSquareAttack(chess: Chess, from: Square, to: Square): boolean {
  const piece = chess.get(from);
  if (!piece) return false;
  const f1 = from.charCodeAt(0) - 97;
  const r1 = Number(from[1]) - 1;
  const f2 = to.charCodeAt(0) - 97;
  const r2 = Number(to[1]) - 1;
  const df = f2 - f1;
  const dr = r2 - r1;
  const adf = Math.abs(df);
  const adr = Math.abs(dr);

  if (adf === 0 && adr === 0) return false;
  if (piece.type === 'p') {
    const dir = piece.color === 'w' ? 1 : -1;
    return adf === 1 && dr === dir;
  }
  if (piece.type === 'n') {
    return (adf === 1 && adr === 2) || (adf === 2 && adr === 1);
  }
  if (piece.type === 'k') {
    return adf <= 1 && adr <= 1;
  }

  const isDiag = adf === adr;
  const isOrtho = df === 0 || dr === 0;
  if (piece.type === 'b' && !isDiag) return false;
  if (piece.type === 'r' && !isOrtho) return false;
  if (piece.type === 'q' && !isDiag && !isOrtho) return false;

  const stepF = df === 0 ? 0 : df > 0 ? 1 : -1;
  const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
  let cf = f1 + stepF;
  let cr = r1 + stepR;
  while (cf !== f2 || cr !== r2) {
    const sq = `${String.fromCharCode(97 + cf)}${cr + 1}` as Square;
    if (chess.get(sq)) return false;
    cf += stepF;
    cr += stepR;
  }
  return true;
}

export function describeMoveIdea(fen: string, san: string, ply: number): string {
  const insights = analyzeMoveOnBoard(fen, san, ply);
  if (!insights) return 'Stärkt deine Stellung laut Berechnung.';
  if (insights.isCheckmate) return 'Setzt sofort Schachmatt!';
  if (insights.isCastleKing || insights.isCastleQueen) return 'Bringt den König in Sicherheit und aktiviert den Turm.';
  if (insights.forkedTargets.length >= 2) {
    const names = insights.forkedTargets.slice(0, 2).map((t) => PIECE_NAMES_DE[t.piece]).join(' und ');
    return `Gabel: greift gleichzeitig ${names} an.`;
  }
  if (insights.captured) {
    return `Schlägt ${PIECE_NAMES_ACC_DE[insights.captured]} auf ${insights.to}.`;
  }
  if (insights.isAttackingWeakF) return `Zielt auf das empfindliche Feld f7/f2.`;
  if (insights.isDevelopment && insights.isCenterControl) {
    return `Entwickelt ${PIECE_NAMES_ACC_DE[insights.piece]} aktiv ins Zentrum.`;
  }
  if (insights.isDevelopment) {
    return `Entwickelt ${PIECE_NAMES_ACC_DE[insights.piece]} auf ein aktives Feld.`;
  }
  if (insights.isCenterControl) return `Besetzt bzw. kontrolliert das Zentrum (${insights.to}).`;
  if (insights.isCheck) return 'Gibt Schach und zwingt den Gegner zu einer Reaktion.';
  return `Verbessert die Position ${PIECE_NAMES_GEN_DE[insights.piece]} auf ${insights.to}.`;
}
