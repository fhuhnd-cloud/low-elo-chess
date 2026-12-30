import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { OPENINGS_CATALOG, detectOpeningName } from '../data/curatedOpenings';
import { getMemoryStoredGames, getSeedProfile } from '../data/indexedDbStore';
import {
  getChessComBundleMeta,
  getMovesForPosition,
  getPersonalMoveStats,
  getPracticalRecommendation,
  getRecommendedEloForTimeControl,
  isBookMove,
} from '../data/openingDatabase';

describe('openingDatabase & curatedOpenings', () => {
  it('loads real harvested Chess.com PubAPI data across all Elo buckets and time controls', () => {
    const meta = getChessComBundleMeta();
    expect(meta.source).toBe('Chess.com PubAPI');
    expect(meta.totalGames).toBeGreaterThan(500);
    expect(meta.positionCount).toBeGreaterThan(200);
    expect(meta.gamesByBucket['400']).toBeGreaterThan(0);
    expect(meta.gamesByBucket['1000']).toBeGreaterThan(0);
    expect(meta.gamesByBucket['1600']).toBeGreaterThan(0);
    expect(meta.gamesByTimeClass?.bullet ?? 0).toBeGreaterThan(100);
    expect(meta.gamesByTimeClass?.blitz ?? 0).toBeGreaterThan(100);
    expect(meta.gamesByTimeClass?.rapid ?? 0).toBeGreaterThan(100);
    expect(meta.gamesByTimeClass?.daily ?? 0).toBeGreaterThan(100);
  });

  it('stratifies general Chess.com database queries by time control', () => {
    const startFen = new Chess().fen();
    const bullet = getMovesForPosition(startFen, 600, {
      dataSourceMode: 'general_only',
      timeControl: 'bullet',
    });
    const daily = getMovesForPosition(startFen, 600, {
      dataSourceMode: 'general_only',
      timeControl: 'daily',
    });
    expect(bullet.isChessComReal).toBe(true);
    expect(bullet.generalTimeClassUsed).toBe('bullet');
    expect(bullet.sourceLabel).toContain('Bullet');
    expect(bullet.moves.length).toBeGreaterThan(0);

    expect(daily.isChessComReal).toBe(true);
    expect(daily.generalTimeClassUsed).toBe('daily');
    expect(daily.sourceLabel).toContain('Daily');
    expect(daily.moves.length).toBeGreaterThan(0);
  });

  it('loads Umberto1896 seed profile, games, and maps time classes to right Elo buckets', () => {
    const profile = getSeedProfile();
    expect(profile.username.toLowerCase()).toBe('umberto1896');
    expect(profile.blitzRating).toBeGreaterThan(0);
    expect(profile.dailyRating).toBeGreaterThan(profile.bulletRating ?? 0);

    const games = getMemoryStoredGames();
    expect(games.length).toBeGreaterThanOrEqual(50);
    expect(games[0].moves.length).toBeGreaterThanOrEqual(2);

    expect(getRecommendedEloForTimeControl(profile, 'bullet')).toBe(400);
    expect(getRecommendedEloForTimeControl(profile, 'blitz')).toBe(600);
    expect(getRecommendedEloForTimeControl(profile, 'rapid')).toBe(600);
    expect(getRecommendedEloForTimeControl(profile, 'daily')).toBe(1200);
  });

  it('supports mine_only, weighted_mix, and general_only database modes cleanly', () => {
    const startFen = new Chess().fen();
    const mine = getMovesForPosition(startFen, 600, {
      dataSourceMode: 'mine_only',
      timeControl: 'blitz',
    });
    const mix = getMovesForPosition(startFen, 600, {
      dataSourceMode: 'weighted_mix',
      timeControl: 'blitz',
      personalWeightBoost: 3,
    });
    const gen = getMovesForPosition(startFen, 600, {
      dataSourceMode: 'general_only',
      timeControl: 'blitz',
    });

    expect(mine.modeUsed).toBe('mine_only');
    expect(mine.personalGames).toBeGreaterThan(0);
    expect(mine.generalGames).toBe(0);
    expect(mine.personalWeightPct).toBe(100);

    expect(gen.modeUsed).toBe('general_only');
    expect(gen.personalGames).toBe(0);
    expect(gen.generalGames).toBeGreaterThan(0);
    expect(gen.personalWeightPct).toBe(0);

    expect(mix.modeUsed).toBe('weighted_mix');
    expect(mix.personalGames).toBeGreaterThan(0);
    expect(mix.generalGames).toBeGreaterThan(0);
    expect(mix.personalWeightPct).toBeGreaterThan(0);
    expect(mix.personalWeightPct).toBeLessThanOrEqual(72);

    const ownStart = getPersonalMoveStats(startFen, 'blitz');
    expect(ownStart.length).toBeGreaterThan(0);
    expect(ownStart[0].games).toBeGreaterThan(0);
  });

  it('returns legal Chess.com moves for start position at 400 and 1600 Elo', () => {
    const startFen = new Chess().fen();
    const res400 = getMovesForPosition(startFen, 400, { dataSourceMode: 'general_only' });
    const res1600 = getMovesForPosition(startFen, 1600, { dataSourceMode: 'general_only' });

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
    const rec = getPracticalRecommendation(
      startFen,
      600,
      [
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
      { dataSourceMode: 'weighted_mix', timeControl: 'blitz' }
    );
    expect(rec).not.toBeNull();
    expect(rec!.games).toBeGreaterThan(0);
    expect(rec!.moverWinRate).toBeGreaterThan(0);
  });
});
