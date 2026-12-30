import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol } from 'chess.js';
import { formatFigurineSan, getBoardMaterialSummary } from './coach/boardAnalyzer';
import { buildMoveFeedback } from './coach/moveCoach';
import { computeGameAccuracy, formatEvalLabel } from './coach/moveClassifier';
import { BotAvatar } from './components/BotAvatar';
import { ChessBoard } from './components/ChessBoard';
import { CoachPanel } from './components/CoachPanel';
import { EvalBar } from './components/EvalBar';
import { ExplorerView } from './components/ExplorerView';
import { ImportView } from './components/ImportView';
import { MaterialBar } from './components/MaterialBar';
import { MyGamesView } from './components/MyGamesView';
import { OpeningsView } from './components/OpeningsView';
import { SettingsDialog } from './components/SettingsDialog';
import { BOT_PROFILES, getBotProfile, getCalibratedBotParams } from './data/botProfiles';
import { syncDefaultUserIfStale } from './data/chesscomImport';
import { OPENINGS_CATALOG, detectOpeningName } from './data/curatedOpenings';
import {
  getMemoryStoredGames,
  getSeedProfile,
  loadExtraSampleGames,
  loadTrainingStats,
  loadUserBook,
  loadUserProfile,
  recordMoveClassification,
  recordSessionComplete,
} from './data/indexedDbStore';
import {
  getEloBucketForRating,
  getMovesForPosition,
  getRecommendedEloForTimeControl,
  getTimeControlLabel,
} from './data/openingDatabase';
import { chooseBotMove } from './engine/eloBot';
import { getStockfishEngine } from './engine/stockfish';
import type {
  ActiveView,
  AppSettings,
  BoardArrow,
  Color,
  DataSourceMode,
  DatabaseQueryOptions,
  EloBucket,
  MoveFeedback,
  MoveHistoryEntry,
  OpeningPreset,
  StoredUserGame,
  TimeClass,
  TimeControlFilter,
  TrainingStats,
  UserChessComProfile,
} from './types/chess';
import { playFeedbackChime, playMoveSound } from './utils/soundEffects';

const START_FEN = new Chess().fen();
const SETTINGS_KEY = 'lowelo-chess-settings-v2';

const DEFAULT_SETTINGS: AppSettings = {
  boardTheme: 'classic-green',
  botReplyMode: 'weighted',
  showArrows: true,
  soundEnabled: true,
  autoCoach: true,
  evaluateOpponentMoves: true,
  analysisDepth: 10,
  dataSourceMode: 'weighted_mix',
  personalWeightBoost: 3,
  timeControl: 'blitz',
};

function loadInitialSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface ActiveReplaySession {
  game: StoredUserGame;
  mode: 'step' | 'view';
  deviatedAtPly: number | null;
}

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>('train');
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [orientation, setOrientation] = useState<Color>('w');
  const [botElo, setBotElo] = useState<EloBucket>(() =>
    getRecommendedEloForTimeControl(getSeedProfile(), loadInitialSettings().timeControl)
  );
  const [activeOpeningId, setActiveOpeningId] = useState<string>('');
  const [activeReplay, setActiveReplay] = useState<ActiveReplaySession | null>(null);
  const [coachFocus, setCoachFocus] = useState<'user' | 'opponent'>('user');

  // Game & analysis state
  const [startFen, setStartFen] = useState<string>(START_FEN);
  const [history, setHistory] = useState<MoveHistoryEntry[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [engineStatus, setEngineStatus] = useState<'idle' | 'ready' | 'fallback'>('idle');
  const [hintArrow, setHintArrow] = useState<BoardArrow | null>(null);
  const [hoverArrow, setHoverArrow] = useState<BoardArrow | null>(null);
  const [announcement, setAnnouncement] = useState<string>('');

  // Offline & Umberto1896 persistence state
  const [userProfile, setUserProfile] = useState<UserChessComProfile | null>(() => getSeedProfile());
  const [storedGames, setStoredGames] = useState<StoredUserGame[]>(() => getMemoryStoredGames());
  const [extraSampleGames, setExtraSampleGames] = useState(0);
  const [trainingStats, setTrainingStats] = useState<TrainingStats>({
    gamesPlayed: 0,
    movesAnalyzed: 0,
    accuracyHistory: [],
    classificationCounts: {},
    practicedOpenings: {},
  });
  const [isOfflineReady, setIsOfflineReady] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [bookVersion, setBookVersion] = useState(0);

  const sessionIdRef = useRef(0);
  const historyRef = useRef<MoveHistoryEntry[]>([]);
  const engineRef = useRef(getStockfishEngine());
  const sessionRecordedRef = useRef(false);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshOfflineData = useCallback(async () => {
    await loadUserBook();
    const [profile, extra, stats] = await Promise.all([
      loadUserProfile(),
      loadExtraSampleGames(),
      loadTrainingStats(),
    ]);
    setUserProfile(profile);
    setStoredGames(getMemoryStoredGames());
    setExtraSampleGames(extra);
    setTrainingStats(stats);
    setBookVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    refreshOfflineData().then(() => {
      // Quietly refresh Umberto1896's games in the background when online and data > 12h old
      syncDefaultUserIfStale('Umberto1896').then((updated) => {
        if (updated) {
          refreshOfflineData();
          setAnnouncement(`Neue Partien für ${updated.username} synchronisiert.`);
        }
      });
    });

    engineRef.current.init().then((ok) => {
      setEngineStatus(ok ? 'ready' : 'fallback');
    });

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => setIsOfflineReady(true))
        .catch(() => {});
    }
  }, [refreshOfflineData]);

  const dbOptions = useMemo<DatabaseQueryOptions>(
    () => ({
      dataSourceMode: settings.dataSourceMode,
      timeControl: settings.timeControl,
      personalWeightBoost: settings.personalWeightBoost,
    }),
    [settings.dataSourceMode, settings.timeControl, settings.personalWeightBoost]
  );

  const activeBot = useMemo(() => getBotProfile(botElo), [botElo]);

  const currentFen = useMemo(() => {
    if (viewPly === 0) return startFen;
    return history[viewPly - 1]?.fenAfter ?? startFen;
  }, [startFen, history, viewPly]);

  const currentChess = useMemo(() => new Chess(currentFen), [currentFen]);
  const currentTurn = currentChess.turn();
  const isLatestPosition = viewPly === history.length;

  const gameOverMessage = useMemo(() => {
    if (!currentChess.isGameOver()) return null;
    if (currentChess.isCheckmate()) {
      const winner = currentChess.turn() === 'w' ? 'Schwarz' : 'Weiß';
      const userWon = (currentChess.turn() === 'w' ? 'b' : 'w') === playerColor;
      return userWon
        ? `Schachmatt! Du hast gegen ${activeBot.name} gewonnen.`
        : `Schachmatt — ${winner} gewinnt.`;
    }
    if (currentChess.isStalemate()) return 'Unentschieden durch Patt.';
    return 'Unentschieden.';
  }, [currentChess, playerColor, activeBot.name]);

  const activeEntry = viewPly > 0 ? history[viewPly - 1] ?? null : null;
  const activeFeedback: MoveFeedback | null = activeEntry?.feedback ?? null;

  const currentOpeningName = useMemo(() => {
    if (activeReplay && activeReplay.deviatedAtPly === null) {
      return `${activeReplay.game.eco ? activeReplay.game.eco + ' · ' : ''}${activeReplay.game.openingName}`;
    }
    const sanList = history.slice(0, viewPly).map((h) => h.san);
    const detected = detectOpeningName(sanList);
    return detected ? `${detected.eco} · ${detected.name}` : null;
  }, [activeReplay, history, viewPly]);

  const boardMaterial = useMemo(() => getBoardMaterialSummary(currentFen), [currentFen]);

  const opponentDisplayName = activeReplay ? activeReplay.game.opponentName : activeBot.name;

  const accuracy = useMemo(() => {
    const losses = history
      .filter((h) => h.isUserMove && h.feedback)
      .map((h) => h.feedback!.epLoss);
    if (losses.length === 0) return null;
    return computeGameAccuracy(losses);
  }, [history]);

  const opponentAccuracy = useMemo(() => {
    const losses = history
      .filter((h) => !h.isUserMove && h.feedback)
      .map((h) => h.feedback!.epLoss);
    if (losses.length === 0) return null;
    return computeGameAccuracy(losses);
  }, [history]);

  const explorerBook = useMemo(() => {
    void bookVersion;
    return getMovesForPosition(currentFen, botElo, dbOptions);
  }, [currentFen, botElo, dbOptions, bookVersion]);

  const boardArrows = useMemo<BoardArrow[]>(() => {
    const out: BoardArrow[] = [];
    if (hoverArrow) {
      out.push(hoverArrow);
      return out;
    }
    if (hintArrow) {
      out.push(hintArrow);
    }
    const hasPrevUserFeedback =
      activeEntry && !activeEntry.isUserMove
        ? history.slice(0, Math.max(0, viewPly - 1)).some((h) => h.isUserMove && h.feedback)
        : false;
    const showArrowsForActive = Boolean(
      activeFeedback &&
        settings.showArrows &&
        activeEntry &&
        (activeEntry.isUserMove ||
          (settings.evaluateOpponentMoves && (coachFocus === 'opponent' || !hasPrevUserFeedback)))
    );
    if (showArrowsForActive && activeFeedback) {
      if (activeFeedback.practicalRec && !activeFeedback.userPlayedBestPractical) {
        out.push({
          from: activeFeedback.practicalRec.from,
          to: activeFeedback.practicalRec.to,
          color: 'practical',
        });
      }
      if (
        activeFeedback.theoreticalRec &&
        !activeFeedback.userPlayedBestTheoretical &&
        activeFeedback.theoreticalRec.uci !== activeFeedback.practicalRec?.uci
      ) {
        out.push({
          from: activeFeedback.theoreticalRec.from,
          to: activeFeedback.theoreticalRec.to,
          color: 'theoretical',
        });
      }
    }
    return out;
  }, [
    hoverArrow,
    hintArrow,
    activeFeedback,
    activeEntry,
    history,
    viewPly,
    coachFocus,
    settings.showArrows,
    settings.evaluateOpponentMoves,
  ]);

  const evalDisplay = useMemo(() => {
    if (activeEntry) {
      return { cp: activeEntry.evalCp, mate: activeEntry.evalMate };
    }
    return { cp: 20, mate: null };
  }, [activeEntry]);

  const lastMoveHighlight = activeEntry ? { from: activeEntry.from, to: activeEntry.to } : null;
  const lastMoveBadge =
    activeEntry &&
    activeEntry.classification &&
    (activeEntry.isUserMove || settings.evaluateOpponentMoves)
      ? { square: activeEntry.to, classification: activeEntry.classification }
      : null;

  // Bot reply runner (supports replay original move OR Elo+balance DB OR excludeSan alternative)
  const triggerBotReply = useCallback(
    async (
      fen: string,
      session: number,
      targetElo: EloBucket,
      baseHistory: MoveHistoryEntry[],
      opts?: {
        replaySession?: ActiveReplaySession | null;
        excludeSan?: string;
      }
    ) => {
      const check = new Chess(fen);
      if (check.isGameOver()) return;

      setIsBotThinking(true);
      await new Promise((r) => setTimeout(r, 240));
      if (sessionIdRef.current !== session) return;

      let decision = null;
      const replay = opts?.replaySession;
      const nextPlyIndex = baseHistory.length; // 0-indexed index inside game.moves

      if (
        replay &&
        replay.mode === 'step' &&
        replay.deviatedAtPly === null &&
        !opts?.excludeSan &&
        nextPlyIndex < replay.game.moves.length
      ) {
        const origSan = replay.game.moves[nextPlyIndex];
        const legal = check.moves({ verbose: true }).find((m) => m.san === origSan);
        if (legal) {
          decision = {
            uci: `${legal.from}${legal.to}${legal.promotion ?? ''}`,
            san: legal.san,
            from: legal.from,
            to: legal.to,
            promotion: legal.promotion,
            source: 'replay-game' as const,
            note: `Antwort von ${replay.game.opponentName} (${replay.game.opponentRating}) in deiner Originalpartie.`,
          };
        }
      }

      if (!decision) {
        decision = await chooseBotMove(
          fen,
          targetElo,
          settings.botReplyMode,
          engineRef.current,
          dbOptions,
          opts?.excludeSan
        );
      }

      if (sessionIdRef.current !== session || !decision) {
        setIsBotThinking(false);
        return;
      }

      const nextChess = new Chess(fen);
      let mv;
      try {
        mv = nextChess.move({ from: decision.from, to: decision.to, promotion: decision.promotion });
      } catch {
        setIsBotThinking(false);
        return;
      }
      if (!mv) {
        setIsBotThinking(false);
        return;
      }

      const fenAfter = nextChess.fen();
      const moverName = replay ? replay.game.opponentName : getBotProfile(targetElo).name;
      let evalCpWhite = 0;
      let evalMateWhite: number | null = null;
      let oppFeedback: MoveFeedback | undefined;

      if (settings.evaluateOpponentMoves) {
        const engineBefore = await engineRef.current.analyzePosition(fen, {
          depth: Math.min(9, settings.analysisDepth),
          multiPv: 3,
        });
        if (sessionIdRef.current !== session) return;

        const afterResult = await engineRef.current.evaluateAfterMove(
          fenAfter,
          Math.max(8, Math.min(9, settings.analysisDepth))
        );
        if (sessionIdRef.current !== session) return;

        const moveUci = `${mv.from}${mv.to}${mv.promotion ?? ''}`;
        const matchingTop = engineBefore.lines.find((l) => l.uci === moveUci || l.san === mv.san);
        evalCpWhite = matchingTop ? matchingTop.cp : afterResult.cpWhite;
        evalMateWhite = matchingTop ? matchingTop.mate : afterResult.mateWhite;

        const prevEntry = baseHistory[baseHistory.length - 1];
        const prevMoveWasError = Boolean(
          prevEntry &&
            prevEntry.isUserMove &&
            baseHistory.length >= 2 &&
            (mv.color === 'w'
              ? prevEntry.evalCp - baseHistory[baseHistory.length - 2].evalCp >= 180
              : baseHistory[baseHistory.length - 2].evalCp - prevEntry.evalCp >= 180)
        );
        const previousMoverSquares = baseHistory.filter((h) => h.color === mv.color).map((h) => h.to);

        oppFeedback = buildMoveFeedback({
          fenBefore: fen,
          fenAfter,
          moveSan: mv.san,
          moveUci,
          ply: baseHistory.length + 1,
          opponentElo: targetElo,
          engineBefore,
          evalAfterCpWhite: evalCpWhite,
          evalAfterMateWhite: evalMateWhite,
          refutationLine: afterResult.bestLine,
          prevMoveWasError,
          previousMoverSquares,
          dbOptions,
          isOpponentMove: true,
          moverName,
        });
      } else {
        const quickEval = await engineRef.current.evaluateAfterMove(
          fenAfter,
          Math.min(9, settings.analysisDepth)
        );
        if (sessionIdRef.current !== session) return;
        evalCpWhite = quickEval.cpWhite;
        evalMateWhite = quickEval.mateWhite;
      }

      if (nextChess.isGameOver()) playMoveSound('gameover', settings.soundEnabled);
      else if (nextChess.isCheck()) playMoveSound('check', settings.soundEnabled);
      else if (mv.san.startsWith('O-O')) playMoveSound('castle', settings.soundEnabled);
      else if (mv.captured) playMoveSound('capture', settings.soundEnabled);
      else playMoveSound('move', settings.soundEnabled);

      const newEntry: MoveHistoryEntry = {
        ply: baseHistory.length + 1,
        san: mv.san,
        uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
        from: mv.from,
        to: mv.to,
        piece: mv.piece,
        color: mv.color,
        fenBefore: fen,
        fenAfter,
        isUserMove: false,
        botDecision: decision,
        classification: oppFeedback?.classification,
        feedback: oppFeedback,
        evalCp: evalCpWhite,
        evalMate: evalMateWhite,
      };

      const nextHist = [...baseHistory, newEntry];
      setHistory(nextHist);
      setViewPly(nextHist.length);
      setCoachFocus(nextHist.some((h) => h.isUserMove && h.feedback) ? 'user' : 'opponent');
      setIsBotThinking(false);
      setAnnouncement(
        oppFeedback ? `${moverName} spielt ${mv.san}: ${oppFeedback.whyText}` : `Gegner spielt ${mv.san}.`
      );

      if (nextChess.isGameOver() && !sessionRecordedRef.current) {
        sessionRecordedRef.current = true;
        const losses = nextHist
          .filter((h) => h.isUserMove && h.feedback)
          .map((h) => h.feedback!.epLoss);
        recordSessionComplete(computeGameAccuracy(losses), activeOpeningId || undefined).then(
          setTrainingStats
        );
      }
    },
    [
      settings.botReplyMode,
      settings.analysisDepth,
      settings.soundEnabled,
      settings.evaluateOpponentMoves,
      dbOptions,
      activeOpeningId,
    ]
  );

  // Start a fresh training game (from scratch, opening preset, or custom FEN)
  const startNewGame = useCallback(
    (opts?: {
      color?: Color;
      elo?: EloBucket;
      openingMoves?: string[];
      customFen?: string;
      openingId?: string;
    }) => {
      const nextColor = opts?.color ?? playerColor;
      const nextElo = opts?.elo ?? botElo;
      const nextOpeningId = opts?.openingId ?? '';
      const session = ++sessionIdRef.current;
      sessionRecordedRef.current = false;

      setActiveReplay(null);
      setPlayerColor(nextColor);
      setOrientation(nextColor);
      setBotElo(nextElo);
      setActiveOpeningId(nextOpeningId);
      setHintArrow(null);
      setHoverArrow(null);
      setIsAnalyzing(false);
      setIsBotThinking(false);

      const baseFen = opts?.customFen ?? START_FEN;
      setStartFen(baseFen);

      const builtHistory: MoveHistoryEntry[] = [];
      const chess = new Chess(baseFen);

      if (opts?.openingMoves && opts.openingMoves.length > 0) {
        for (const san of opts.openingMoves) {
          const fenBefore = chess.fen();
          let mv;
          try {
            mv = chess.move(san);
          } catch {
            break;
          }
          if (!mv) break;
          builtHistory.push({
            ply: builtHistory.length + 1,
            san: mv.san,
            uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
            from: mv.from,
            to: mv.to,
            piece: mv.piece,
            color: mv.color,
            fenBefore,
            fenAfter: chess.fen(),
            isUserMove: mv.color === nextColor,
            classification: 'book',
            evalCp: 20,
            evalMate: null,
          });
        }
      }

      setHistory(builtHistory);
      setViewPly(builtHistory.length);
      setActiveView('train');

      if (chess.turn() !== nextColor && !chess.isGameOver()) {
        triggerBotReply(chess.fen(), session, nextElo, builtHistory, { replaySession: null });
      }
    },
    [playerColor, botElo, triggerBotReply]
  );

  // Start replay of one of Umberto1896's stored games
  const startReplayGame = useCallback(
    (game: StoredUserGame, mode: 'step' | 'view') => {
      const session = ++sessionIdRef.current;
      sessionRecordedRef.current = false;

      const targetElo = getEloBucketForRating(game.opponentRating);
      const replaySession: ActiveReplaySession = {
        game,
        mode,
        deviatedAtPly: null,
      };

      setActiveReplay(replaySession);
      setSettings((s) => ({ ...s, timeControl: game.timeClass }));
      setPlayerColor(game.userColor);
      setOrientation(game.userColor);
      setBotElo(targetElo);
      setActiveOpeningId('');
      setStartFen(START_FEN);
      setHintArrow(null);
      setHoverArrow(null);
      setIsAnalyzing(false);
      setIsBotThinking(false);

      if (mode === 'view') {
        const chess = new Chess();
        const fullHist: MoveHistoryEntry[] = [];
        for (const san of game.moves) {
          const fenBefore = chess.fen();
          let mv;
          try {
            mv = chess.move(san);
          } catch {
            break;
          }
          if (!mv) break;
          fullHist.push({
            ply: fullHist.length + 1,
            san: mv.san,
            uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
            from: mv.from,
            to: mv.to,
            piece: mv.piece,
            color: mv.color,
            fenBefore,
            fenAfter: chess.fen(),
            isUserMove: mv.color === game.userColor,
            evalCp: 0,
            evalMate: null,
          });
        }
        setHistory(fullHist);
        setViewPly(0);
        setActiveView('train');
        setAnnouncement(`Partie gegen ${game.opponentName} geladen. Nutze die Pfeile zum Durchklicken.`);
        return;
      }

      // Interactive step-by-step replay from move 1
      setHistory([]);
      setViewPly(0);
      setActiveView('train');
      if (game.userColor === 'b' && game.moves.length > 0) {
        triggerBotReply(START_FEN, session, targetElo, [], { replaySession });
      }
    },
    [triggerBotReply]
  );

  // Branch off from any position in a viewed/replayed game into free Bot training
  const handleBranchToBot = useCallback(() => {
    const truncated = historyRef.current.slice(0, viewPly);
    setHistory(truncated);
    setActiveReplay(null);
    setHintArrow(null);
    setAnnouncement('Du spielst ab dieser Stellung frei gegen den Bot weiter.');
    const fenNow = viewPly === 0 ? startFen : truncated[truncated.length - 1]?.fenAfter ?? startFen;
    const check = new Chess(fenNow);
    if (check.turn() !== playerColor && !check.isGameOver()) {
      const session = ++sessionIdRef.current;
      triggerBotReply(fenNow, session, botElo, truncated, { replaySession: null });
    }
  }, [viewPly, startFen, playerColor, botElo, triggerBotReply]);

  const handleShowOriginalMove = useCallback(() => {
    if (!activeReplay) return;
    const nextIdx = viewPly;
    const origSan = activeReplay.game.moves[nextIdx];
    if (!origSan) return;
    const chess = new Chess(currentFen);
    const mv = chess.moves({ verbose: true }).find((m) => m.san === origSan);
    if (mv) {
      setHintArrow({ from: mv.from, to: mv.to, color: 'preview' });
      setAnnouncement(`Originalzug war ${origSan}.`);
    }
  }, [activeReplay, viewPly, currentFen]);

  // Handle user move on board
  const handleUserMove = useCallback(
    async (from: string, to: string, promotion?: PieceSymbol) => {
      if (isBotThinking || isAnalyzing) return;
      if (activeReplay?.mode === 'view') return;
      if (!isLatestPosition || currentTurn !== playerColor || currentChess.isGameOver()) return;

      const fenBefore = currentFen;
      const testChess = new Chess(fenBefore);
      let mv;
      try {
        mv = testChess.move({ from, to, promotion });
      } catch {
        return;
      }
      if (!mv) return;

      const fenAfter = testChess.fen();
      const session = sessionIdRef.current;
      const baseHistory = historyRef.current;
      const ply = baseHistory.length + 1;
      const previousMoverSquares = baseHistory.filter((h) => h.color === mv.color).map((h) => h.to);
      const prevEntry = baseHistory[baseHistory.length - 1];
      const prevMoveWasError = Boolean(
        prevEntry &&
          !prevEntry.isUserMove &&
          baseHistory.length >= 2 &&
          (mv.color === 'w'
            ? prevEntry.evalCp - baseHistory[baseHistory.length - 2].evalCp >= 180
            : baseHistory[baseHistory.length - 2].evalCp - prevEntry.evalCp >= 180)
      );

      // Replay original move comparison
      let nextReplaySession = activeReplay;
      let originalGameMoveSan: string | undefined;
      if (activeReplay && activeReplay.mode === 'step' && activeReplay.deviatedAtPly === null) {
        const idx = baseHistory.length;
        if (idx < activeReplay.game.moves.length) {
          originalGameMoveSan = activeReplay.game.moves[idx];
          if (originalGameMoveSan !== mv.san) {
            nextReplaySession = { ...activeReplay, deviatedAtPly: ply };
            setActiveReplay(nextReplaySession);
          }
        }
      }

      setHintArrow(null);
      setHoverArrow(null);

      if (testChess.isGameOver()) playMoveSound('gameover', settings.soundEnabled);
      else if (testChess.isCheck()) playMoveSound('check', settings.soundEnabled);
      else if (mv.san.startsWith('O-O')) playMoveSound('castle', settings.soundEnabled);
      else if (mv.captured) playMoveSound('capture', settings.soundEnabled);
      else playMoveSound('move', settings.soundEnabled);

      const pendingEntry: MoveHistoryEntry = {
        ply,
        san: mv.san,
        uci: `${mv.from}${mv.to}${mv.promotion ?? ''}`,
        from: mv.from,
        to: mv.to,
        piece: mv.piece,
        color: mv.color,
        fenBefore,
        fenAfter,
        isUserMove: true,
        evalCp: prevEntry?.evalCp ?? 20,
        evalMate: prevEntry?.evalMate ?? null,
      };

      setHistory([...baseHistory, pendingEntry]);
      setViewPly(baseHistory.length + 1);
      setIsAnalyzing(true);

      const engineBefore = await engineRef.current.analyzePosition(fenBefore, {
        depth: settings.analysisDepth,
        multiPv: 3,
      });
      if (sessionIdRef.current !== session) return;

      const afterResult = await engineRef.current.evaluateAfterMove(
        fenAfter,
        Math.max(8, settings.analysisDepth - 1)
      );
      if (sessionIdRef.current !== session) return;

      const matchingTop = engineBefore.lines.find(
        (l) => l.uci === pendingEntry.uci || l.san === pendingEntry.san
      );
      const evalAfterCpWhite = matchingTop ? matchingTop.cp : afterResult.cpWhite;
      const evalAfterMateWhite = matchingTop ? matchingTop.mate : afterResult.mateWhite;

      const feedback = buildMoveFeedback({
        fenBefore,
        fenAfter,
        moveSan: mv.san,
        moveUci: pendingEntry.uci,
        ply,
        opponentElo: botElo,
        engineBefore,
        evalAfterCpWhite,
        evalAfterMateWhite,
        refutationLine: afterResult.bestLine,
        prevMoveWasError,
        previousMoverSquares,
        dbOptions,
        originalGameMoveSan,
      });

      const finalizedEntry: MoveHistoryEntry = {
        ...pendingEntry,
        classification: feedback.classification,
        feedback,
        evalCp: evalAfterCpWhite,
        evalMate: evalAfterMateWhite,
      };

      const finalHist = [...baseHistory, finalizedEntry];
      setHistory(finalHist);
      setCoachFocus('user');
      setIsAnalyzing(false);

      playFeedbackChime(feedback.classification, settings.soundEnabled);
      recordMoveClassification(feedback.classification).then(setTrainingStats);
      setAnnouncement(`${mv.san}: ${feedback.whyText}`);

      if (testChess.isGameOver()) {
        if (!sessionRecordedRef.current) {
          sessionRecordedRef.current = true;
          const losses = finalHist
            .filter((h) => h.isUserMove && h.feedback)
            .map((h) => h.feedback!.epLoss);
          recordSessionComplete(computeGameAccuracy(losses), activeOpeningId || undefined).then(
            setTrainingStats
          );
        }
        return;
      }

      triggerBotReply(fenAfter, session, botElo, finalHist, { replaySession: nextReplaySession });
    },
    [
      isBotThinking,
      isAnalyzing,
      activeReplay,
      isLatestPosition,
      currentTurn,
      playerColor,
      currentChess,
      currentFen,
      botElo,
      settings.soundEnabled,
      settings.analysisDepth,
      dbOptions,
      triggerBotReply,
      activeOpeningId,
    ]
  );

  // Evaluate any ply on demand (e.g. Replay view mode or move played while toggle was OFF)
  const handleEvaluateEntryAtPly = useCallback(
    async (ply: number) => {
      const hist = historyRef.current;
      const idx = ply - 1;
      const entry = hist[idx];
      if (!entry || isAnalyzing || isBotThinking) return;

      const session = sessionIdRef.current;
      setIsAnalyzing(true);
      setCoachFocus(entry.isUserMove ? 'user' : 'opponent');

      const engineBefore = await engineRef.current.analyzePosition(entry.fenBefore, {
        depth: Math.min(entry.isUserMove ? settings.analysisDepth : 9, settings.analysisDepth),
        multiPv: 3,
      });
      if (sessionIdRef.current !== session) {
        setIsAnalyzing(false);
        return;
      }

      const afterResult = await engineRef.current.evaluateAfterMove(
        entry.fenAfter,
        Math.max(8, Math.min(entry.isUserMove ? settings.analysisDepth - 1 : 9, settings.analysisDepth))
      );
      if (sessionIdRef.current !== session) {
        setIsAnalyzing(false);
        return;
      }

      const matchingTop = engineBefore.lines.find((l) => l.uci === entry.uci || l.san === entry.san);
      const evalAfterCpWhite = matchingTop ? matchingTop.cp : afterResult.cpWhite;
      const evalAfterMateWhite = matchingTop ? matchingTop.mate : afterResult.mateWhite;

      const prevEntry = idx > 0 ? hist[idx - 1] : undefined;
      const prevMoveWasError = Boolean(
        prevEntry &&
          idx >= 2 &&
          (entry.color === 'w'
            ? prevEntry.evalCp - hist[idx - 2].evalCp >= 180
            : hist[idx - 2].evalCp - prevEntry.evalCp >= 180)
      );
      const previousMoverSquares = hist
        .slice(0, idx)
        .filter((h) => h.color === entry.color)
        .map((h) => h.to);

      const feedback = buildMoveFeedback({
        fenBefore: entry.fenBefore,
        fenAfter: entry.fenAfter,
        moveSan: entry.san,
        moveUci: entry.uci,
        ply: entry.ply,
        opponentElo: botElo,
        engineBefore,
        evalAfterCpWhite,
        evalAfterMateWhite,
        refutationLine: afterResult.bestLine,
        prevMoveWasError,
        previousMoverSquares,
        dbOptions,
        isOpponentMove: !entry.isUserMove,
        moverName: entry.isUserMove ? undefined : opponentDisplayName,
      });

      setHistory((prev) =>
        prev.map((item, i) =>
          i === idx
            ? {
                ...item,
                classification: feedback.classification,
                feedback,
                evalCp: evalAfterCpWhite,
                evalMate: evalAfterMateWhite,
              }
            : item
        )
      );
      setIsAnalyzing(false);
      setAnnouncement(`${entry.san}: ${feedback.whyText}`);
    },
    [isAnalyzing, isBotThinking, settings.analysisDepth, botElo, dbOptions, opponentDisplayName]
  );

  const handleToggleEvaluateOpponent = useCallback(
    (enabled: boolean) => {
      setSettings((s) => ({ ...s, evaluateOpponentMoves: enabled }));
      if (!enabled) {
        setCoachFocus('user');
        return;
      }
      const cur = historyRef.current[viewPly - 1];
      if (cur && !cur.isUserMove && !cur.feedback && !isAnalyzing && !isBotThinking) {
        void handleEvaluateEntryAtPly(viewPly);
      }
    },
    [viewPly, isAnalyzing, isBotThinking, handleEvaluateEntryAtPly]
  );

  const handleJumpToPly = useCallback(
    (rawPly: number) => {
      const clamped = Math.max(0, Math.min(historyRef.current.length, rawPly));
      setViewPly(clamped);
      setHintArrow(null);
      if (clamped > 0 && !historyRef.current[clamped - 1].isUserMove && settings.evaluateOpponentMoves) {
        setCoachFocus('opponent');
      } else {
        setCoachFocus('user');
      }
    },
    [settings.evaluateOpponentMoves]
  );

  // Ask the bot to replay a DIFFERENT common opponent reply against the user's last move!
  const handleTryAlternativeReply = useCallback(() => {
    const hist = historyRef.current;
    if (hist.length < 2 || isBotThinking || isAnalyzing) return;
    const lastEntry = hist[hist.length - 1];
    if (lastEntry.isUserMove) return;

    const excludeSan = lastEntry.san;
    const baseHist = hist.slice(0, -1);
    const fenAfterUser = baseHist[baseHist.length - 1].fenAfter;
    const session = ++sessionIdRef.current;

    if (activeReplay) {
      setActiveReplay({ ...activeReplay, deviatedAtPly: baseHist.length });
    }
    setHistory(baseHist);
    setViewPly(baseHist.length);
    setHintArrow(null);

    triggerBotReply(fenAfterUser, session, botElo, baseHist, {
      replaySession: null,
      excludeSan,
    });
  }, [isBotThinking, isAnalyzing, activeReplay, botElo, triggerBotReply]);

  const handleRetryOrUndo = useCallback(() => {
    ++sessionIdRef.current;
    setIsAnalyzing(false);
    setIsBotThinking(false);
    setHintArrow(null);
    setHoverArrow(null);
    setCoachFocus('user');

    setHistory((prev) => {
      if (prev.length === 0) return prev;
      let cut = prev.length - 1;
      if (!prev[cut].isUserMove && cut >= 1) cut -= 1;
      const next = prev.slice(0, cut);
      setViewPly(next.length);
      if (activeReplay && activeReplay.deviatedAtPly !== null && next.length < activeReplay.deviatedAtPly) {
        setActiveReplay({ ...activeReplay, deviatedAtPly: null });
      }
      return next;
    });
  }, [activeReplay]);

  const handleShowHint = useCallback(async () => {
    if (isBotThinking) return;
    const book = getMovesForPosition(currentFen, botElo, dbOptions);
    if (book.moves.length > 0) {
      setHintArrow({ from: book.moves[0].from, to: book.moves[0].to, color: 'practical' });
      setAnnouncement(`Praxis-Tipp gegen ${botElo} Elo: ${book.moves[0].san} (${book.moves[0].frequencyPct}% gespielt).`);
      return;
    }
    const analysis = await engineRef.current.analyzePosition(currentFen, { depth: 10, multiPv: 1 });
    if (analysis.lines[0]) {
      setHintArrow({ from: analysis.lines[0].from, to: analysis.lines[0].to, color: 'theoretical' });
      setAnnouncement(`Engine-Tipp: ${analysis.lines[0].san}`);
    }
  }, [currentFen, botElo, dbOptions, isBotThinking]);

  const handleStartOpeningPreset = useCallback(
    (opening: OpeningPreset) => {
      const sliceLen =
        opening.moves.length > 2
          ? opening.color === 'w'
            ? opening.moves.length % 2 === 1
              ? opening.moves.length - 1
              : opening.moves.length
            : opening.moves.length % 2 === 0
            ? opening.moves.length - 1
            : opening.moves.length
          : 0;
      startNewGame({
        color: opening.color,
        elo: botElo,
        openingMoves: opening.moves.slice(0, sliceLen),
        openingId: opening.id,
      });
    },
    [botElo, startNewGame]
  );

  const handleSelectTimeControl = (tc: TimeControlFilter) => {
    setSettings((s) => ({ ...s, timeControl: tc }));
    const nextElo = getRecommendedEloForTimeControl(userProfile, tc);
    setBotElo(nextElo);
    setAnnouncement(`Spieldauer ${getTimeControlLabel(tc)} gewählt — Bot angepasst auf ${nextElo} Elo.`);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen || activeView !== 'train') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleJumpToPly(viewPly - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleJumpToPly(viewPly + 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        handleJumpToPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        handleJumpToPly(historyRef.current.length);
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, activeView, viewPly, handleJumpToPly]);

  const userBarLabel = userProfile?.username ?? 'Umberto1896';
  const isBoardInteractive =
    activeReplay?.mode !== 'view' &&
    isLatestPosition &&
    !isBotThinking &&
    !isAnalyzing &&
    currentTurn === playerColor &&
    !currentChess.isGameOver();

  const canTryAlternativeReply = Boolean(
    isLatestPosition &&
      history.length >= 2 &&
      !history[history.length - 1].isUserMove &&
      !isBotThinking &&
      !isAnalyzing &&
      (() => {
        const fenBeforeBot = history[history.length - 1].fenBefore;
        const b = getMovesForPosition(fenBeforeBot, botElo, dbOptions);
        return b.moves.length >= 2;
      })()
  );

  // Deduplicated personal opening list for quick-opening dropdown
  const personalOpenings = useMemo(() => {
    const out: Array<{ key: string; label: string; color: Color; moves: string[]; games: number }> = [];
    const seen = new Set<string>();
    for (const c of ['w', 'b'] as Color[]) {
      for (const op of userProfile?.topOpeningsByColor?.[c] ?? []) {
        const sig = `${c}:${op.moves.slice(0, 3).join(' ')}`;
        if (seen.has(sig)) continue;
        seen.add(sig);
        out.push({
          key: `personal:${c}:${op.moves.join('-')}`,
          label: `${c === 'w' ? '♔' : '♚'} ${op.name} (${op.games}×)`,
          color: c,
          moves: op.moves,
          games: op.games,
        });
      }
    }
    return out.slice(0, 6);
  }, [userProfile]);

  const renderPlayerBar = (isTop: boolean) => {
    const sideShown: Color = isTop ? (orientation === 'w' ? 'b' : 'w') : orientation;
    const isBotBar = sideShown !== playerColor;
    const isTurnNow = currentTurn === sideShown && !currentChess.isGameOver();
    const ratingForTc =
      settings.timeControl === 'bullet'
        ? userProfile?.bulletRating
        : settings.timeControl === 'daily'
        ? userProfile?.dailyRating
        : settings.timeControl === 'rapid'
        ? userProfile?.rapidRating
        : userProfile?.blitzRating;

    return (
      <div className="player-bar">
        <div className="player-bar__left">
          <BotAvatar avatarId={isBotBar ? activeBot.avatarId : 'coach'} size={34} />
          <div className="player-bar__meta">
            <div className="player-name-row">
              <span className="player-name">
                {isBotBar
                  ? activeReplay
                    ? activeReplay.game.opponentName
                    : activeBot.name
                  : userBarLabel}
              </span>
              <span className="player-elo">
                {isBotBar
                  ? activeReplay
                    ? `(${activeReplay.game.opponentRating} · ${getTimeControlLabel(activeReplay.game.timeClass)})`
                    : `(${activeBot.elo} Elo · Bot)`
                  : ratingForTc
                  ? `(${ratingForTc} ${getTimeControlLabel(settings.timeControl)})`
                  : ''}
              </span>
            </div>
            <div className="player-sub-row">
              <MaterialBar
                side={sideShown}
                capturedColor={sideShown === 'w' ? 'b' : 'w'}
                info={boardMaterial[sideShown]}
              />
              {isBotBar && !activeReplay && (
                <p className="player-tagline">
                  {activeBot.title} · {getCalibratedBotParams(botElo, settings.timeControl).riskProfileLabel}
                </p>
              )}
            </div>
          </div>
        </div>
        {isTurnNow && activeReplay?.mode !== 'view' && (
          <span className="turn-indicator">
            {isBotBar ? (isBotThinking ? 'Überlegt…' : 'Am Zug') : 'Du bist dran'}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="app-shell">
      {/* Chess.com Left Navigation Rail (collapses to compact top bar on iPhone) */}
      <nav className="side-nav" aria-label="Hauptnavigation">
        <div className="brand-lockup">
          <img
            src={`${import.meta.env.BASE_URL}icon.svg`}
            alt=""
            className="brand-icon"
            width={30}
            height={30}
          />
          <div className="brand-text">
            <span className="brand-name">LowElo Chess</span>
            <span className="brand-sub">{userProfile?.username ?? 'Eröffnungscoach'}</span>
          </div>
        </div>

        <ul className="nav-list">
          <li>
            <button
              type="button"
              className={`nav-item ${activeView === 'train' ? 'nav-item--active' : ''}`}
              aria-current={activeView === 'train' ? 'page' : undefined}
              onClick={() => setActiveView('train')}
            >
              <span className="nav-glyph" aria-hidden="true">♟</span>
              <span className="nav-label">Trainieren</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item ${activeView === 'mygames' ? 'nav-item--active' : ''}`}
              aria-current={activeView === 'mygames' ? 'page' : undefined}
              onClick={() => setActiveView('mygames')}
            >
              <span className="nav-glyph" aria-hidden="true">↺</span>
              <span className="nav-label">Partien</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item ${activeView === 'openings' ? 'nav-item--active' : ''}`}
              aria-current={activeView === 'openings' ? 'page' : undefined}
              onClick={() => setActiveView('openings')}
            >
              <span className="nav-glyph" aria-hidden="true">📖</span>
              <span className="nav-label">Eröffnungen</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item ${activeView === 'explorer' ? 'nav-item--active' : ''}`}
              aria-current={activeView === 'explorer' ? 'page' : undefined}
              onClick={() => setActiveView('explorer')}
            >
              <span className="nav-glyph" aria-hidden="true">📊</span>
              <span className="nav-label">Datenbank</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item ${activeView === 'import' ? 'nav-item--active' : ''}`}
              aria-current={activeView === 'import' ? 'page' : undefined}
              onClick={() => setActiveView('import')}
            >
              <span className="nav-glyph" aria-hidden="true">⬇</span>
              <span className="nav-label">Sync</span>
            </button>
          </li>
        </ul>

        <div className="side-nav__footer">
          <span className="offline-badge-mini">
            {isOnline ? '● Online' : isOfflineReady ? '● Offline bereit' : '● Lokal'}
          </span>
          <button
            type="button"
            className="nav-item"
            onClick={() => setSettingsOpen(true)}
            aria-label="Einstellungen öffnen"
          >
            <span className="nav-glyph" aria-hidden="true">⚙</span>
            <span className="nav-label">Optionen</span>
          </button>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="app-main">
        <div className="visually-hidden" role="status" aria-live="polite">
          {announcement}
        </div>

        {activeView === 'train' && (
          <div className="train-layout">
            <div className="board-stage">
              {/* Compact Setup Strip */}
              <header className="setup-strip">
                <h1 className="setup-title-sr">
                  {activeReplay
                    ? `Nachspiel vs. ${activeReplay.game.opponentName}`
                    : `Training vs. ${activeBot.name}`}
                </h1>

                {/* Time Control Selector auto-matching Umberto1896 ratings */}
                <label className="setup-control" htmlFor="tc-select">
                  <span className="setup-control__lbl">Tempo</span>
                  <select
                    id="tc-select"
                    className="setting-select setting-select--sm"
                    value={settings.timeControl}
                    onChange={(e) => handleSelectTimeControl(e.target.value as TimeControlFilter)}
                  >
                    <option value="blitz">Blitz ({userProfile?.blitzRating ?? 626})</option>
                    <option value="rapid">Rapid ({userProfile?.rapidRating ?? 671})</option>
                    <option value="bullet">Bullet ({userProfile?.bulletRating ?? 442})</option>
                    <option value="daily">Daily ({userProfile?.dailyRating ?? 1152})</option>
                    <option value="all">Alle Tempi</option>
                  </select>
                </label>

                <label className="setup-control" htmlFor="elo-select">
                  <span className="setup-control__lbl">Elo</span>
                  <select
                    id="elo-select"
                    className="setting-select setting-select--sm"
                    value={botElo}
                    onChange={(e) => setBotElo(Number(e.target.value) as EloBucket)}
                  >
                    {BOT_PROFILES.map((b) => (
                      <option key={b.elo} value={b.elo}>
                        {b.elo} · {b.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="color-toggle" role="group" aria-label="Eigene Farbe wählen">
                  <button
                    type="button"
                    className={`color-toggle__btn ${playerColor === 'w' ? 'color-toggle__btn--active' : ''}`}
                    onClick={() => startNewGame({ color: 'w', elo: botElo, openingId: activeOpeningId })}
                  >
                    Weiß
                  </button>
                  <button
                    type="button"
                    className={`color-toggle__btn ${playerColor === 'b' ? 'color-toggle__btn--active' : ''}`}
                    onClick={() => startNewGame({ color: 'b', elo: botElo, openingId: activeOpeningId })}
                  >
                    Schwarz
                  </button>
                </div>

                {/* 3-Way Database Balance Switcher */}
                <div
                  className="color-toggle balance-toggle"
                  role="group"
                  aria-label="Datenbank-Balance zwischen eigenen Partien und allgemeiner Datenbank"
                >
                  {([
                    ['mine_only', 'Meine'],
                    ['weighted_mix', 'Mix'],
                    ['general_only', 'Allg.'],
                  ] as Array<[DataSourceMode, string]>).map(([mode, lbl]) => (
                    <button
                      key={mode}
                      type="button"
                      className={`color-toggle__btn ${
                        settings.dataSourceMode === mode ? 'color-toggle__btn--active' : ''
                      }`}
                      onClick={() => setSettings((s) => ({ ...s, dataSourceMode: mode }))}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <label className="setup-control setup-control--opening" htmlFor="quick-opening-select">
                  <span className="visually-hidden">Eröffnung wählen</span>
                  <select
                    id="quick-opening-select"
                    className="setting-select setting-select--sm"
                    value={activeOpeningId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        startNewGame({ color: playerColor, elo: botElo });
                        return;
                      }
                      if (val.startsWith('personal:')) {
                        const chosen = personalOpenings.find((p) => p.key === val);
                        if (chosen) {
                          setActiveOpeningId(val);
                          startNewGame({
                            color: chosen.color,
                            elo: botElo,
                            openingMoves: chosen.moves.slice(0, chosen.color === 'w' ? 2 : 3),
                            openingId: val,
                          });
                        }
                        return;
                      }
                      const preset = OPENINGS_CATALOG.find((o) => o.id === val);
                      if (preset) handleStartOpeningPreset(preset);
                    }}
                  >
                    <option value="">Freies Spiel</option>
                    {personalOpenings.length > 0 && (
                      <optgroup label={`Deine Eröffnungen (${userBarLabel})`}>
                        {personalOpenings.map((p) => (
                          <option key={p.key} value={p.key}>
                            {p.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <optgroup label="Kuratierte Eröffnungen">
                      {OPENINGS_CATALOG.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.color === 'w' ? '♔' : '♚'} {o.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
              </header>

              {/* Replay Mode Banner */}
              {activeReplay && (
                <div className="replay-banner" role="region" aria-label="Nachspiel-Modus">
                  <div className="replay-banner__info">
                    <strong>
                      {activeReplay.mode === 'view'
                        ? `Partie-Ansicht vs. ${activeReplay.game.opponentName}`
                        : activeReplay.deviatedAtPly !== null
                        ? `Frei verzweigt ab Zug ${Math.ceil(activeReplay.deviatedAtPly / 2)}`
                        : `Nachspiel vs. ${activeReplay.game.opponentName}`}
                    </strong>
                    <span>
                      {getTimeControlLabel(activeReplay.game.timeClass)} ·{' '}
                      {activeReplay.game.result === 'win'
                        ? 'Sieg'
                        : activeReplay.game.result === 'draw'
                        ? 'Remis'
                        : 'Niederlage'}
                    </span>
                  </div>
                  <div className="replay-banner__actions">
                    {activeReplay.mode === 'step' &&
                      activeReplay.deviatedAtPly === null &&
                      currentTurn === playerColor &&
                      viewPly < activeReplay.game.moves.length && (
                        <button
                          type="button"
                          className="btn-ghost-sm"
                          onClick={handleShowOriginalMove}
                        >
                          Originalzug ({formatFigurineSan(activeReplay.game.moves[viewPly], playerColor)})
                        </button>
                      )}
                    <button type="button" className="btn-primary-sm" onClick={handleBranchToBot}>
                      Ab hier vs. Bot
                    </button>
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => startNewGame({ color: playerColor, elo: botElo })}
                    >
                      Beenden
                    </button>
                  </div>
                </div>
              )}

              {/* Board + Eval Bar + Player Bars */}
              <div className="board-cluster">
                <div className="board-cluster__top-bar">{renderPlayerBar(true)}</div>
                <EvalBar
                  cpWhite={evalDisplay.cp}
                  mateWhite={evalDisplay.mate}
                  orientation={orientation}
                />
                <div className="board-cluster__board">
                  <ChessBoard
                    fen={currentFen}
                    orientation={orientation}
                    interactive={isBoardInteractive}
                    theme={settings.boardTheme}
                    lastMove={lastMoveHighlight}
                    lastMoveBadge={lastMoveBadge}
                    arrows={boardArrows}
                    showArrows={settings.showArrows}
                    onMove={handleUserMove}
                  />
                </div>
                <div className="board-cluster__bottom-bar">{renderPlayerBar(false)}</div>
              </div>

              <p className="visually-hidden">
                Aktuelle Bewertung: {formatEvalLabel(evalDisplay.cp, evalDisplay.mate)}
              </p>
            </div>

            <CoachPanel
              history={history}
              viewPly={viewPly}
              activeBot={activeBot}
              opponentName={opponentDisplayName}
              playerColor={playerColor}
              currentOpeningName={currentOpeningName}
              accuracy={accuracy}
              opponentAccuracy={opponentAccuracy}
              evaluateOpponentMoves={settings.evaluateOpponentMoves}
              coachFocus={coachFocus}
              isAnalyzing={isAnalyzing}
              isBotThinking={isBotThinking}
              engineStatus={engineStatus}
              activeFeedback={activeFeedback}
              activeEntry={activeEntry}
              explorerBook={explorerBook}
              explorerTurn={currentTurn}
              gameOverMessage={gameOverMessage}
              autoCoach={settings.autoCoach}
              canTryAlternativeReply={canTryAlternativeReply}
              onTryAlternativeReply={handleTryAlternativeReply}
              onChangeCoachFocus={setCoachFocus}
              onToggleEvaluateOpponent={handleToggleEvaluateOpponent}
              onEvaluateActiveMove={() => {
                if (viewPly > 0) void handleEvaluateEntryAtPly(viewPly);
              }}
              onJumpToPly={handleJumpToPly}
              onRetryMove={handleRetryOrUndo}
              onUndoPair={handleRetryOrUndo}
              onFlipBoard={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
              onNewGame={() => startNewGame({ color: playerColor, elo: botElo, openingId: '' })}
              onShowHint={handleShowHint}
              onHoverArrow={setHoverArrow}
            />
          </div>
        )}

        {activeView === 'mygames' && (
          <MyGamesView
            profile={userProfile}
            games={storedGames}
            isOnline={isOnline}
            onSyncComplete={refreshOfflineData}
            onReplayInteractive={(g) => startReplayGame(g, 'step')}
            onViewFullGame={(g) => startReplayGame(g, 'view')}
            onPracticeTimeClass={(tc: TimeClass) => {
              const targetElo = getRecommendedEloForTimeControl(userProfile, tc);
              setSettings((s) => ({ ...s, timeControl: tc }));
              startNewGame({ color: playerColor, elo: targetElo });
            }}
          />
        )}

        {activeView === 'openings' && (
          <OpeningsView
            theme={settings.boardTheme}
            trainingStats={trainingStats}
            onStartOpening={handleStartOpeningPreset}
          />
        )}

        {activeView === 'explorer' && (
          <ExplorerView
            theme={settings.boardTheme}
            defaultElo={botElo}
            defaultTimeControl={settings.timeControl}
            defaultDataSource={settings.dataSourceMode}
            personalWeightBoost={settings.personalWeightBoost}
            onPracticeFromPosition={(fen, _sanHist, elo, color, tc) => {
              if (tc) {
                setSettings((s) => ({ ...s, timeControl: tc }));
              }
              startNewGame({ color, elo, customFen: fen, openingId: '' });
            }}
          />
        )}

        {activeView === 'import' && (
          <ImportView
            profile={userProfile}
            extraSampleGames={extraSampleGames}
            trainingStats={trainingStats}
            isOfflineReady={isOfflineReady}
            isOnline={isOnline}
            onDataChanged={refreshOfflineData}
          />
        )}
      </main>

      <SettingsDialog
        open={settingsOpen}
        settings={settings}
        onUpdate={setSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

export default App;
