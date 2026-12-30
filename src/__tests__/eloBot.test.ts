import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { getCalibratedBotParams } from '../data/botProfiles';
import { chooseBotMove } from '../engine/eloBot';

describe('eloBot', () => {
  it('calibrates effective Elo, blunder rate, and search depth by time control', () => {
    const bullet = getCalibratedBotParams(600, 'bullet');
    const blitz = getCalibratedBotParams(600, 'blitz');
    const rapid = getCalibratedBotParams(600, 'rapid');
    const daily = getCalibratedBotParams(600, 'daily');

    expect(bullet.effectiveElo).toBeGreaterThan(blitz.effectiveElo);
    expect(blitz.effectiveElo).toBeGreaterThan(rapid.effectiveElo);
    expect(rapid.effectiveElo).toBeGreaterThan(daily.effectiveElo);

    expect(bullet.blunderRate).toBeGreaterThan(blitz.blunderRate);
    expect(blitz.blunderRate).toBeGreaterThan(rapid.blunderRate);
    expect(rapid.blunderRate).toBeGreaterThan(daily.blunderRate);

    expect(daily.engineDepth).toBeGreaterThan(bullet.engineDepth);
    expect(daily.preventObviousDailyBlunder).toBe(true);
    expect(bullet.preventObviousDailyBlunder).toBe(false);
  });

  it('picks a legal Chess.com book move in opening positions', async () => {
    const chess = new Chess();
    const decision = await chooseBotMove(chess.fen(), 600, 'most_common', null);
    expect(decision).not.toBeNull();
    expect(['chesscom-book', 'user-book', 'mix-book', 'curated-book']).toContain(decision!.source);
    const mv = chess.move(decision!.san);
    expect(mv).toBeTruthy();

    // Alternative reply skips the previously returned move
    const alt = await chooseBotMove(
      new Chess().fen(),
      600,
      'most_common',
      null,
      { dataSourceMode: 'weighted_mix', timeControl: 'blitz' },
      decision!.san
    );
    expect(alt).not.toBeNull();
    expect(alt!.san).not.toBe(decision!.san);
  });

  it('picks legal moves with bullet and daily time-control calibration', async () => {
    const startFen = new Chess().fen();
    const bulletMove = await chooseBotMove(startFen, 600, 'weighted', null, {
      dataSourceMode: 'general_only',
      timeControl: 'bullet',
    });
    const dailyMove = await chooseBotMove(startFen, 600, 'weighted', null, {
      dataSourceMode: 'general_only',
      timeControl: 'daily',
    });
    expect(bulletMove).not.toBeNull();
    expect(bulletMove!.note).toContain('Bullet');
    expect(new Chess(startFen).move(bulletMove!.san)).toBeTruthy();

    expect(dailyMove).not.toBeNull();
    expect(dailyMove!.note).toContain('Daily');
    expect(new Chess(startFen).move(dailyMove!.san)).toBeTruthy();
  });

  it('picks legal humanized move out of book using fallback evaluator', async () => {
    // Deep middlegame position not present in opening book
    const fen = 'r2q1rk1/pp2bppp/2n1bn2/2pp4/3P4/2NBPN2/PP3PPP/R1BQ1RK1 w - - 4 9';
    const chess = new Chess(fen);
    const decision = await chooseBotMove(fen, 1000, 'weighted', null);
    expect(decision).not.toBeNull();
    const mv = chess.move({ from: decision!.from, to: decision!.to, promotion: decision!.promotion });
    expect(mv).toBeTruthy();
  });

  it('returns null when game is already over', async () => {
    // Fool's mate
    const fen = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    const decision = await chooseBotMove(fen, 800, 'weighted', null);
    expect(decision).toBeNull();
  });
});
