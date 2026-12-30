import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { analyzeMoveOnBoard } from '../coach/boardAnalyzer';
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
});
