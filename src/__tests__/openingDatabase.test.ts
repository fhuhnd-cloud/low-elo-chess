import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { OPENINGS_CATALOG, detectOpeningName } from '../data/curatedOpenings';
import {
  getChessComBundleMeta,
  getMovesForPosition,
  getPracticalRecommendation,
  isBookMove,
} from '../data/openingDatabase';

describe('openingDatabase & curatedOpenings', () => {
  it('loads real harvested Chess.com PubAPI data across all Elo buckets', () => {
    const meta = getChessComBundleMeta();
    expect(meta.source).toBe('Chess.com PubAPI');
    expect(meta.totalGames).toBeGreaterThan(500);
    expect(meta.positionCount).toBeGreaterThan(200);
    expect(meta.gamesByBucket['400']).toBeGreaterThan(0);
    expect(meta.gamesByBucket['1000']).toBeGreaterThan(0);
    expect(meta.gamesByBucket['1600']).toBeGreaterThan(0);
  });

  it('returns legal Chess.com moves for start position at 400 and 1600 Elo', () => {
    const startFen = new Chess().fen();
    const res400 = getMovesForPosition(startFen, 400);
    const res1600 = getMovesForPosition(startFen, 1600);

    expect(res400.isChessComReal).toBe(true);
    expect(res400.moves.length).toBeGreaterThanOrEqual(3);
    expect(res1600.isChessComReal).toBe(true);
    expect(res1600.moves.length).toBeGreaterThanOrEqual(2);
    expect(isBookMove(startFen, 'e4', 1)).toBe(true);
  });

  it('validates every move sequence in OPENINGS_CATALOG is completely legal', () => {
    expect(OPENINGS_CATALOG.length).toBe(16);
    for (const op of OPENINGS_CATALOG) {
      const chess = new Chess();
      for (const san of op.moves) {
        const mv = chess.move(san);
        expect(mv, `Illegal move ${san} in opening ${op.id}`).toBeTruthy();
      }
    }
  });

  it('detects German opening names accurately', () => {
    expect(detectOpeningName(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])?.name).toContain('Italienische Partie');
    expect(detectOpeningName(['d4', 'd5', 'Bf4'])?.name).toContain('London System');
    expect(detectOpeningName(['e4', 'c6'])?.name).toContain('Caro-Kann');
    expect(detectOpeningName(['e4', 'e5', 'Qh5'])?.name).toContain('Schäfermatt');
  });

  it('produces practical recommendation with win rate and expected replies', () => {
    const startFen = new Chess().fen();
    const rec = getPracticalRecommendation(startFen, 600, [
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
    ]);
    expect(rec).not.toBeNull();
    expect(rec!.games).toBeGreaterThan(0);
    expect(rec!.moverWinRate).toBeGreaterThan(0);
  });
});
