import { describe, expect, it } from 'vitest';
import {
  CLASSIFICATION_META,
  classifyMove,
  computeGameAccuracy,
  cpToExpectedPoints,
  formatEvalLabel,
} from '../coach/moveClassifier';

describe('moveClassifier', () => {
  it('contains metadata for all 11 Chess.com classifications', () => {
    const keys = Object.keys(CLASSIFICATION_META);
    expect(keys).toEqual(
      expect.arrayContaining([
        'brilliant',
        'great',
        'best',
        'excellent',
        'good',
        'book',
        'tricky',
        'inaccuracy',
        'mistake',
        'miss',
        'blunder',
      ])
    );
  });

  it('scales Expected Points slope steeper for higher Elo', () => {
    const epLow = cpToExpectedPoints(200, null, 400);
    const epHigh = cpToExpectedPoints(200, null, 1600);
    expect(epLow).toBeGreaterThan(0.5);
    expect(epHigh).toBeGreaterThan(epLow);
  });

  it('classifies book moves in opening if not blundering', () => {
    const res = classifyMove({
      cpBeforeForMover: 25,
      mateBeforeForMover: null,
      cpAfterForMover: 15,
      mateAfterForMover: null,
      isEngineBest: false,
      isKnownBookMove: true,
      ply: 2,
      playerElo: 600,
    });
    expect(res.classification).toBe('book');
  });

  it('classifies sound sacrifice as brilliant', () => {
    const res = classifyMove({
      cpBeforeForMover: 100,
      mateBeforeForMover: null,
      cpAfterForMover: 95,
      mateAfterForMover: null,
      isEngineBest: true,
      isKnownBookMove: false,
      ply: 14,
      playerElo: 1000,
      isSacrifice: true,
    });
    expect(res.classification).toBe('brilliant');
  });

  it('classifies only winning move as great', () => {
    const res = classifyMove({
      cpBeforeForMover: 220,
      mateBeforeForMover: null,
      cpAfterForMover: 220,
      mateAfterForMover: null,
      secondBestCpForMover: -120,
      isEngineBest: true,
      isKnownBookMove: false,
      ply: 18,
      playerElo: 1200,
    });
    expect(res.classification).toBe('great');
  });

  it('classifies missed win after opponent error as miss', () => {
    const res = classifyMove({
      cpBeforeForMover: 480,
      mateBeforeForMover: null,
      cpAfterForMover: 0,
      mateAfterForMover: null,
      isEngineBest: false,
      isKnownBookMove: false,
      ply: 16,
      playerElo: 1000,
      prevMoveWasError: true,
    });
    expect(res.classification).toBe('miss');
  });

  it('classifies slightly suboptimal high-win-rate move as tricky', () => {
    const res = classifyMove({
      cpBeforeForMover: 50,
      mateBeforeForMover: null,
      cpAfterForMover: -60,
      mateAfterForMover: null,
      isEngineBest: false,
      isKnownBookMove: false,
      ply: 10,
      playerElo: 600,
      practicalWinRateAtElo: 61,
      practicalGamesAtElo: 28,
    });
    expect(res.classification).toBe('tricky');
  });

  it('classifies standard thresholds (best, excellent, good, inaccuracy, mistake, blunder)', () => {
    expect(
      classifyMove({
        cpBeforeForMover: 30,
        mateBeforeForMover: null,
        cpAfterForMover: 30,
        mateAfterForMover: null,
        isEngineBest: true,
        isKnownBookMove: false,
        ply: 14,
        playerElo: 1000,
      }).classification
    ).toBe('best');

    expect(
      classifyMove({
        cpBeforeForMover: 0,
        mateBeforeForMover: null,
        cpAfterForMover: -15,
        mateAfterForMover: null,
        isEngineBest: false,
        isKnownBookMove: false,
        ply: 14,
        playerElo: 1000,
      }).classification
    ).toBe('excellent');

    expect(
      classifyMove({
        cpBeforeForMover: 0,
        mateBeforeForMover: null,
        cpAfterForMover: -40,
        mateAfterForMover: null,
        isEngineBest: false,
        isKnownBookMove: false,
        ply: 14,
        playerElo: 1000,
      }).classification
    ).toBe('good');

    expect(
      classifyMove({
        cpBeforeForMover: 0,
        mateBeforeForMover: null,
        cpAfterForMover: -110,
        mateAfterForMover: null,
        isEngineBest: false,
        isKnownBookMove: false,
        ply: 14,
        playerElo: 1000,
      }).classification
    ).toBe('inaccuracy');

    expect(
      classifyMove({
        cpBeforeForMover: 0,
        mateBeforeForMover: null,
        cpAfterForMover: -220,
        mateAfterForMover: null,
        isEngineBest: false,
        isKnownBookMove: false,
        ply: 14,
        playerElo: 1000,
      }).classification
    ).toBe('mistake');

    expect(
      classifyMove({
        cpBeforeForMover: 50,
        mateBeforeForMover: null,
        cpAfterForMover: -500,
        mateAfterForMover: null,
        isEngineBest: false,
        isKnownBookMove: false,
        ply: 14,
        playerElo: 1000,
      }).classification
    ).toBe('blunder');
  });

  it('computes realistic accuracy and formats eval labels', () => {
    expect(computeGameAccuracy([0, 0, 0])).toBeGreaterThanOrEqual(99);
    expect(computeGameAccuracy([0.25, 0.3])).toBeLessThan(40);
    expect(formatEvalLabel(0, null)).toBe('0.0');
    expect(formatEvalLabel(145, null)).toBe('+1.5');
    expect(formatEvalLabel(-220, null)).toBe('-2.2');
    expect(formatEvalLabel(9990, 2)).toBe('M2');
    expect(formatEvalLabel(-9990, -3)).toBe('-M3');
  });
});
