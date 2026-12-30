export type Color = 'w' | 'b';

export type EloBucket = 400 | 600 | 800 | 1000 | 1200 | 1400 | 1600;

export const ELO_BUCKETS: EloBucket[] = [400, 600, 800, 1000, 1200, 1400, 1600];

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'tricky'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export type BoardTheme = 'classic-green' | 'tournament-brown' | 'ice-blue';

export type BotReplyMode = 'weighted' | 'most_common' | 'varied';

export type ActiveView = 'train' | 'openings' | 'explorer' | 'import';

export interface BookMoveRaw {
  m: string; // SAN
  g: number; // total games
  w: number; // white wins
  d: number; // draws
  b: number; // black wins
}

export interface BookMoveStat {
  san: string;
  uci: string;
  from: string;
  to: string;
  games: number;
  whiteWins: number;
  draws: number;
  blackWins: number;
  frequencyPct: number;
  moverWinRate: number; // 0..100
  moverScore: number; // 0..100 (win + 0.5*draw)
  source: 'chesscom' | 'user' | 'curated';
}

export interface PositionBookResult {
  moves: BookMoveStat[];
  totalGames: number;
  sourceLabel: string;
  isChessComReal: boolean;
  blendedFromNeighbors: boolean;
}

export interface EngineLine {
  multipv: number;
  uci: string;
  san: string;
  from: string;
  to: string;
  promotion?: string;
  cp: number; // ALWAYS normalized to White's perspective
  mate: number | null; // ALWAYS normalized to White's perspective (+M white mates, -M black mates)
  pvUci: string[];
  pvSan: string[];
  depth: number;
}

export interface EngineAnalysis {
  fen: string;
  lines: EngineLine[];
  depth: number;
  source: 'stockfish' | 'fallback';
}

export interface PracticalRecommendation {
  san: string;
  uci: string;
  from: string;
  to: string;
  games: number;
  moverWinRate: number; // 0..100
  smoothedScore: number; // 0..1
  frequencyPct: number;
  source: 'chesscom' | 'user' | 'curated';
  reason: string;
  opponentCommonTrapReply?: string;
  expectedReplies: BookMoveStat[];
  diffFromEngineCp?: number;
  isSameAsEngineBest: boolean;
}

export interface TheoreticalRecommendation {
  san: string;
  uci: string;
  from: string;
  to: string;
  cp: number;
  mate: number | null;
  evalLabel: string;
  reason: string;
  pvSan: string[];
}

export interface MoveFeedback {
  classification: MoveClassification;
  epLoss: number;
  epBefore: number;
  epAfter: number;
  evalBeforeCp: number;
  evalAfterCp: number;
  evalBeforeMate: number | null;
  evalAfterMate: number | null;
  whyText: string;
  tacticalNotes: string[];
  practicalRec: PracticalRecommendation | null;
  theoreticalRec: TheoreticalRecommendation | null;
  opponentExpectedReplies: BookMoveStat[];
  isPracticalBetterThanEngine: boolean;
  userPlayedBestPractical: boolean;
  userPlayedBestTheoretical: boolean;
  retryRecommended: boolean;
  openingNote?: string;
}

export interface BotProfile {
  elo: EloBucket;
  name: string;
  title: string;
  tagline: string;
  avatarId: string;
  accentColor: string;
  acplTarget: number;
  blunderRate: number;
}

export interface BotMoveDecision {
  uci: string;
  san: string;
  from: string;
  to: string;
  promotion?: string;
  source: 'chesscom-book' | 'user-book' | 'curated-book' | 'engine-humanized';
  frequencyPct?: number;
  gamesInDb?: number;
  note: string;
}

export interface OpeningPreset {
  id: string;
  eco: string;
  name: string;
  color: Color;
  level: 'einsteiger' | 'aufbau' | 'fortgeschritten';
  eloRange: string;
  moves: string[];
  summary: string;
  keyPlan: string;
  commonLowEloTraps: string;
  moveNotes?: Record<string, string>;
}

export interface MoveHistoryEntry {
  ply: number; // 1-indexed
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: string;
  color: Color;
  fenBefore: string;
  fenAfter: string;
  isUserMove: boolean;
  classification?: MoveClassification;
  feedback?: MoveFeedback;
  botDecision?: BotMoveDecision;
  evalCp: number; // White's perspective
  evalMate: number | null;
  openingName?: string;
}

export interface BoardArrow {
  from: string;
  to: string;
  color: 'practical' | 'theoretical' | 'preview' | 'blunder';
  label?: string;
}

export interface UserChessComProfile {
  username: string;
  totalGamesImported: number;
  monthsFetched: number;
  lastSyncIso: string;
  rapidRating?: number;
  blitzRating?: number;
  dailyRating?: number;
  winCount: number;
  drawCount: number;
  lossCount: number;
  topOpenings: Array<{ name: string; games: number; winRate: number }>;
  commonOpponentReplies: Array<{ positionLabel: string; replySan: string; count: number }>;
}

export interface TrainingStats {
  gamesPlayed: number;
  movesAnalyzed: number;
  accuracyHistory: number[];
  classificationCounts: Partial<Record<MoveClassification, number>>;
  practicedOpenings: Record<string, number>;
}

export interface AppSettings {
  boardTheme: BoardTheme;
  botReplyMode: BotReplyMode;
  showArrows: boolean;
  soundEnabled: boolean;
  autoCoach: boolean;
  analysisDepth: 10 | 13;
}

export interface ChessComBookBundle {
  meta: {
    source: string;
    harvestedAt: string;
    totalGames: number;
    playersSampled: number;
    gamesByBucket: Record<string, number>;
    positionCount: number;
    maxPlies: number;
  };
  positions: Record<string, Record<string, BookMoveRaw[]>>;
}
