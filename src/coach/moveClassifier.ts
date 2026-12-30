import type { EloBucket, MoveClassification } from '../types/chess';

export interface ClassificationMeta {
  key: MoveClassification;
  label: string;
  symbol: string;
  color: string;
  textColor: string;
  description: string;
}

export const CLASSIFICATION_META: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    key: 'brilliant',
    label: 'Brillant',
    symbol: '!!',
    color: '#26c2a3',
    textColor: '#0e241f',
    description: 'Ein mutiges, korrektes Figurenopfer mit starkem Gegenwert.',
  },
  great: {
    key: 'great',
    label: 'Stark',
    symbol: '!',
    color: '#5b8baf',
    textColor: '#ffffff',
    description: 'Der einzige Zug, der deinen Vorteil sichert oder die Stellung rettet.',
  },
  best: {
    key: 'best',
    label: 'Bester Zug',
    symbol: '★',
    color: '#81b64c',
    textColor: '#ffffff',
    description: 'Der objektiv stärkste Zug laut Engine in dieser Stellung.',
  },
  excellent: {
    key: 'excellent',
    label: 'Ausgezeichnet',
    symbol: '✓',
    color: '#96bc4b',
    textColor: '#1e2812',
    description: 'Fast auf Engine-Niveau — eine sehr gute Wahl.',
  },
  good: {
    key: 'good',
    label: 'Gut',
    symbol: '✓',
    color: '#95b776',
    textColor: '#1b2613',
    description: 'Ein solider Zug, auch wenn es eine leicht stärkere Alternative gab.',
  },
  book: {
    key: 'book',
    label: 'Theoriezug',
    symbol: 'B',
    color: '#a88865',
    textColor: '#ffffff',
    description: 'Ein bekannter, bewährter Eröffnungszug.',
  },
  tricky: {
    key: 'tricky',
    label: 'Knifflig',
    symbol: '!?',
    color: '#38a8c7',
    textColor: '#0d2228',
    description: 'Objektiv nicht perfekt, aber sehr unangenehm für Gegner auf diesem Elo!',
  },
  inaccuracy: {
    key: 'inaccuracy',
    label: 'Ungenauigkeit',
    symbol: '?!',
    color: '#f7c631',
    textColor: '#2d2405',
    description: 'Ein kleiner Rückschritt — es gab einen klar besseren Zug.',
  },
  mistake: {
    key: 'mistake',
    label: 'Fehler',
    symbol: '?',
    color: '#e6912c',
    textColor: '#241404',
    description: 'Kostet spürbar Vorteil oder erlaubt dem Gegner starkes Gegenspiel.',
  },
  miss: {
    key: 'miss',
    label: 'Chance verpasst',
    symbol: '✕',
    color: '#ee6b5a',
    textColor: '#ffffff',
    description: 'Dein Gegner hat einen Fehler gemacht, aber du hast die Strafe übersehen.',
  },
  blunder: {
    key: 'blunder',
    label: 'Grober Fehler',
    symbol: '??',
    color: '#ca3431',
    textColor: '#ffffff',
    description: 'Ein schwerer Einsteller, der Material oder sogar das Matt kostet.',
  },
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Converts centipawn evaluation (from mover's perspective) into Expected Points (0..1)
 * using Chess.com's Elo-calibrated logistic curve concept.
 */
export function cpToExpectedPoints(
  cpForMover: number,
  mateForMover: number | null,
  playerElo: EloBucket = 800
): number {
  if (mateForMover !== null) {
    if (mateForMover > 0) return clamp(0.995 - mateForMover * 0.002, 0.94, 0.999);
    if (mateForMover < 0) return clamp(0.005 + Math.abs(mateForMover) * 0.002, 0.001, 0.06);
  }
  const t = clamp((playerElo - 400) / 1400, 0, 1);
  const k = 0.0028 + 0.0014 * t;
  const boundedCp = clamp(cpForMover, -2500, 2500);
  return 1 / (1 + Math.exp(-k * boundedCp));
}

export interface ClassifyMoveParams {
  cpBeforeForMover: number;
  mateBeforeForMover: number | null;
  cpAfterForMover: number;
  mateAfterForMover: number | null;
  secondBestCpForMover?: number;
  secondBestMateForMover?: number | null;
  isEngineBest: boolean;
  isKnownBookMove: boolean;
  ply: number;
  playerElo: EloBucket;
  isSacrifice?: boolean;
  prevMoveWasError?: boolean;
  practicalWinRateAtElo?: number; // 0..100
  practicalGamesAtElo?: number;
  createsDirectThreat?: boolean;
}

export interface ClassifyMoveResult {
  classification: MoveClassification;
  epBefore: number;
  epAfter: number;
  epLoss: number;
}

export function classifyMove(params: ClassifyMoveParams): ClassifyMoveResult {
  const epBefore = cpToExpectedPoints(params.cpBeforeForMover, params.mateBeforeForMover, params.playerElo);
  const epAfter = cpToExpectedPoints(params.cpAfterForMover, params.mateAfterForMover, params.playerElo);
  const epLoss = Math.max(0, epBefore - epAfter);

  // 1. Book move in opening (don't call a blunder a book move!)
  if (params.isKnownBookMove && params.ply <= 12 && epLoss <= 0.065) {
    return { classification: 'book', epBefore, epAfter, epLoss };
  }

  // 2. Brilliant move: sound piece sacrifice leaving mover in good/equal+ position without already crushing
  if (
    params.isSacrifice &&
    epLoss <= 0.025 &&
    epAfter >= 0.48 &&
    epBefore < 0.88
  ) {
    return { classification: 'brilliant', epBefore, epAfter, epLoss };
  }

  // 3. Great move: only good move in a critical position
  if (
    (params.isEngineBest || epLoss <= 0.01) &&
    params.secondBestCpForMover !== undefined &&
    epBefore >= 0.30
  ) {
    const epSecond = cpToExpectedPoints(
      params.secondBestCpForMover,
      params.secondBestMateForMover ?? null,
      params.playerElo
    );
    if (epBefore - epSecond >= 0.14) {
      return { classification: 'great', epBefore, epAfter, epLoss };
    }
  }

  // 4. Miss: failed to capitalize on opponent's big mistake
  if (
    params.prevMoveWasError &&
    epBefore >= 0.72 &&
    epAfter <= 0.58 &&
    epLoss >= 0.12
  ) {
    return { classification: 'miss', epBefore, epAfter, epLoss };
  }

  // 5. Tricky move: slightly suboptimal objectively, but strong practical weapon vs this Elo
  const highPracticalWin =
    params.practicalWinRateAtElo !== undefined &&
    (params.practicalGamesAtElo ?? 0) >= 8 &&
    params.practicalWinRateAtElo >= 55;

  if (
    epLoss > 0.02 &&
    epLoss <= 0.12 &&
    (highPracticalWin || (params.createsDirectThreat && params.playerElo <= 1000))
  ) {
    return { classification: 'tricky', epBefore, epAfter, epLoss };
  }

  // 6. Standard Chess.com Expected Points thresholds
  if (params.isEngineBest || epLoss <= 0.005) {
    return { classification: 'best', epBefore, epAfter, epLoss };
  }
  if (epLoss <= 0.02) {
    return { classification: 'excellent', epBefore, epAfter, epLoss };
  }
  if (epLoss <= 0.05) {
    return { classification: 'good', epBefore, epAfter, epLoss };
  }
  if (epLoss <= 0.10) {
    return { classification: 'inaccuracy', epBefore, epAfter, epLoss };
  }
  if (epLoss <= 0.20) {
    return { classification: 'mistake', epBefore, epAfter, epLoss };
  }
  return { classification: 'blunder', epBefore, epAfter, epLoss };
}

/**
 * Computes Chess.com-style game accuracy (0..100%) from Expected Points losses.
 */
export function computeGameAccuracy(epLosses: number[]): number {
  if (epLosses.length === 0) return 100;
  const scores = epLosses.map((loss) => {
    const raw = 103.1668 * Math.exp(-4.15 * Math.max(0, loss)) - 3.1669;
    return clamp(raw, 0, 100);
  });
  const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  return Math.round(avg * 10) / 10;
}

export function formatEvalLabel(cpWhite: number, mateWhite: number | null): string {
  if (mateWhite !== null) {
    if (mateWhite === 0) return '#';
    return mateWhite > 0 ? `M${mateWhite}` : `-M${Math.abs(mateWhite)}`;
  }
  const pawns = Math.round(cpWhite / 10) / 10;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}
