import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { analyzeMoveOnBoard, getBoardMaterialSummary } from '../coach/boardAnalyzer';
import { buildMoveFeedback } from '../coach/moveCoach';
import type { EngineAnalysis } from '../types/chess';

describe('moveCoach & boardAnalyzer', () => {
  it('detects hanging queen blunder and explains it clearly in German', () => {
    const chess = new Chess('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 2');
    const fenBefore = chess.fen();
    // Remove knight from f3 so d1-g4 diagonal is open and Qg4 hangs to Bc8!
    const setup = new Chess('rnbqkbnr/ppp2ppp/8/3pp3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3');
    const bFen = setup.fen();
    setup.move('Qg4'); // attacked by Bc8!
    const aFen = setup.fen();

    const insights = analyzeMoveOnBoard(bFen, 'Qg4', 5);
    expect(insights?.hangingMovedPiece?.piece).toBe('q');
    expect(insights?.hangingMovedPiece?.isUndefended).toBe(true);

    const engineBefore: EngineAnalysis = {
      fen: bFen,
      depth: 10,
      source: 'fallback',
      lines: [
        {
          multipv: 1,
          uci: 'e4d5',
          san: 'exd5',
          from: 'e4',
          to: 'd5',
          cp: 65,
          mate: null,
          pvUci: ['e4d5'],
          pvSan: ['exd5'],
          depth: 10,
        },
      ],
    };

    const feedback = buildMoveFeedback({
      fenBefore: bFen,
      fenAfter: aFen,
      moveSan: 'Qg4',
      moveUci: 'd1g4',
      ply: 5,
      opponentElo: 600,
      engineBefore,
      evalAfterCpWhite: -850,
      evalAfterMateWhite: null,
      refutationLine: {
        multipv: 1,
        uci: 'c8g4',
        san: 'Bxg4',
        from: 'c8',
        to: 'g4',
        cp: -850,
        mate: null,
        pvUci: ['c8g4'],
        pvSan: ['Bxg4'],
        depth: 10,
      },
    });

    expect(feedback.classification).toBe('blunder');
    expect(feedback.retryRecommended).toBe(true);
    expect(feedback.whyText).toContain('Dame');
    expect(feedback.whyText).toContain('g4');
    expect(feedback.theoreticalRec?.san).toBe('exd5');
    expect(fenBefore).toBeTruthy();
  });

  it('recognizes castling and center development positively', () => {
    const start = new Chess();
    const fenBefore = start.fen();
    start.move('e4');
    const fenAfter = start.fen();

    const insights = analyzeMoveOnBoard(fenBefore, 'e4', 1);
    expect(insights?.isCenterControl).toBe(true);

    const feedback = buildMoveFeedback({
      fenBefore,
      fenAfter,
      moveSan: 'e4',
      moveUci: 'e2e4',
      ply: 1,
      opponentElo: 600,
      engineBefore: {
        fen: fenBefore,
        depth: 10,
        source: 'fallback',
        lines: [
          {
            multipv: 1,
            uci: 'e2e4',
            san: 'e4',
            from: 'e2',
            to: 'e4',
            cp: 30,
            mate: null,
            pvUci: ['e2e4'],
            pvSan: ['e4'],
            depth: 10,
          },
        ],
      },
      evalAfterCpWhite: 30,
      evalAfterMateWhite: null,
      refutationLine: null,
    });

    expect(['book', 'best', 'excellent']).toContain(feedback.classification);
    expect(feedback.retryRecommended).toBe(false);
    expect(feedback.whyText.length).toBeGreaterThan(15);
  });

  it('flags early queen sortie and knight on the rim', () => {
    const chess = new Chess('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    const qInsight = analyzeMoveOnBoard(chess.fen(), 'Qh5', 3);
    expect(qInsight?.isEarlyQueen).toBe(true);

    const nInsight = analyzeMoveOnBoard(chess.fen(), 'Nh3', 3);
    expect(nInsight?.isKnightOnRim).toBe(true);
  });

  it('computes material summary accurately for start, captures, and promotion', () => {
    const start = new Chess();
    const startMat = getBoardMaterialSummary(start.fen());
    expect(startMat.w).toEqual({ points: 39, advantage: 0, capturedPieces: [] });
    expect(startMat.b).toEqual({ points: 39, advantage: 0, capturedPieces: [] });

    // Balanced pawn trade: 1. e4 d5 2. exd5 Qxd5
    const trade = new Chess();
    trade.move('e4');
    trade.move('d5');
    trade.move('exd5');
    trade.move('Qxd5');
    const tradeMat = getBoardMaterialSummary(trade.fen());
    expect(tradeMat.w).toEqual({ points: 38, advantage: 0, capturedPieces: ['p'] });
    expect(tradeMat.b).toEqual({ points: 38, advantage: 0, capturedPieces: ['p'] });

    // White up a knight (black b8 knight missing)
    const upKnight = getBoardMaterialSummary('r1bqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(upKnight.w.advantage).toBe(3);
    expect(upKnight.b.advantage).toBe(0);
    expect(upKnight.w.capturedPieces).toEqual(['n']);

    // Pawn promoted to extra queen with zero captures -> no phantom captured pawn
    const promoted = getBoardMaterialSummary('rnbqkbnr/pppppppp/8/8/8/7Q/PPPPPPP1/RNBQKBNR w KQkq - 0 1');
    expect(promoted.w.points).toBe(47);
    expect(promoted.b.capturedPieces).toEqual([]);
    expect(promoted.w.capturedPieces).toEqual([]);
    expect(promoted.w.advantage).toBe(8);
  });

  it('builds 3rd-person German opponent feedback with punish hint and no retry', () => {
    const setup = new Chess('rnbqkbnr/ppp2ppp/8/3pp3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3');
    const bFen = setup.fen();
    setup.move('Qg4');
    const aFen = setup.fen();

    const blunderFb = buildMoveFeedback({
      fenBefore: bFen,
      fenAfter: aFen,
      moveSan: 'Qg4',
      moveUci: 'd1g4',
      ply: 5,
      opponentElo: 600,
      isOpponentMove: true,
      moverName: 'Lukas',
      engineBefore: {
        fen: bFen,
        depth: 10,
        source: 'fallback',
        lines: [
          {
            multipv: 1,
            uci: 'e4d5',
            san: 'exd5',
            from: 'e4',
            to: 'd5',
            cp: 65,
            mate: null,
            pvUci: ['e4d5'],
            pvSan: ['exd5'],
            depth: 10,
          },
        ],
      },
      evalAfterCpWhite: -850,
      evalAfterMateWhite: null,
      refutationLine: {
        multipv: 1,
        uci: 'c8g4',
        san: 'Bxg4',
        from: 'c8',
        to: 'g4',
        cp: -850,
        mate: null,
        pvUci: ['c8g4'],
        pvSan: ['Bxg4'],
        depth: 10,
      },
    });

    expect(blunderFb.classification).toBe('blunder');
    expect(blunderFb.retryRecommended).toBe(false);
    expect(blunderFb.personalStatHere).toBeUndefined();
    expect(blunderFb.whyText).toContain('Lukas');
    expect(blunderFb.tacticalNotes.some((n) => n.includes('So kannst du bestrafen:'))).toBe(true);

    // Opponent book move
    const start = new Chess();
    const sBefore = start.fen();
    start.move('e4');
    const sAfter = start.fen();
    const bookFb = buildMoveFeedback({
      fenBefore: sBefore,
      fenAfter: sAfter,
      moveSan: 'e4',
      moveUci: 'e2e4',
      ply: 1,
      opponentElo: 600,
      isOpponentMove: true,
      moverName: 'Lukas',
      engineBefore: {
        fen: sBefore,
        depth: 10,
        source: 'fallback',
        lines: [
          {
            multipv: 1,
            uci: 'e2e4',
            san: 'e4',
            from: 'e2',
            to: 'e4',
            cp: 30,
            mate: null,
            pvUci: ['e2e4'],
            pvSan: ['e4'],
            depth: 10,
          },
        ],
      },
      evalAfterCpWhite: 30,
      evalAfterMateWhite: null,
      refutationLine: null,
    });

    expect(bookFb.classification).toBe('book');
    expect(bookFb.retryRecommended).toBe(false);
    expect(bookFb.whyText).toContain('Lukas');
  });
});
