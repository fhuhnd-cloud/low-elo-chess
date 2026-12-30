import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type PieceSymbol } from 'chess.js';
import { buildMoveFeedback } from './coach/moveCoach';
import { computeGameAccuracy, formatEvalLabel } from './coach/moveClassifier';
import { BotAvatar } from './components/BotAvatar';
import { ChessBoard } from './components/ChessBoard';
import { CoachPanel } from './components/CoachPanel';
import { EvalBar } from './components/EvalBar';
import { ExplorerView } from './components/ExplorerView';
import { ImportView } from './components/ImportView';
import { OpeningsView } from './components/OpeningsView';
import { SettingsDialog } from './components/SettingsDialog';
import { BOT_PROFILES, getBotProfile } from './data/botProfiles';
import { OPENINGS_CATALOG, detectOpeningName } from './data/curatedOpenings';
import {
  loadExtraSampleGames,
  loadTrainingStats,
  loadUserBook,
  loadUserProfile,
  recordMoveClassification,
  recordSessionComplete,
} from './data/indexedDbStore';
import { getMovesForPosition } from './data/openingDatabase';
import { chooseBotMove } from './engine/eloBot';
import { getStockfishEngine } from './engine/stockfish';
import type {
  ActiveView,
  AppSettings,
  BoardArrow,
  Color,
  EloBucket,
  MoveFeedback,
  MoveHistoryEntry,
  OpeningPreset,
  TrainingStats,
  UserChessComProfile,
} from './types/chess';
import { playFeedbackChime, playMoveSound } from './utils/soundEffects';

const START_FEN = new Chess().fen();
const SETTINGS_KEY = 'lowelo-chess-settings-v1';

const DEFAULT_SETTINGS: AppSettings = {
  boardTheme: 'classic-green',
  botReplyMode: 'weighted',
  showArrows: true,
  soundEnabled: true,
  autoCoach: true,
  analysisDepth: 10,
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

export function App() {
  const [activeView, setActiveView] = useState<ActiveView>('train');
  const [settings, setSettings] = useState<AppSettings>(loadInitialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [orientation, setOrientation] = useState<Color>('w');
  const [botElo, setBotElo] = useState<EloBucket>(600);
  const [activeOpeningId, setActiveOpeningId] = useState<string>('');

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

  // Offline persistence state
  const [userProfile, setUserProfile] = useState<UserChessComProfile | null>(null);
  const [extraSampleGames, setExtraSampleGames] = useState(0);
  const [trainingStats, setTrainingStats] = useState<TrainingStats>({
    gamesPlayed: 0,
    movesAnalyzed: 0,
    accuracyHistory: [],
    classificationCounts: {},
    practicedOpenings: {},
  });
  const [isOfflineReady, setIsOfflineReady] = useState(false);
  const [, setBookVersion] = useState(0);

  const sessionIdRef = useRef(0);
  const historyRef = useRef<MoveHistoryEntry[]>([]);
  const engineRef = useRef(getStockfishEngine());
  const sessionRecordedRef = useRef(false);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  // Save settings
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  // Initialize IndexedDB, Stockfish 19 WASM, and Service Worker status
  const refreshOfflineData = useCallback(async () => {
    await loadUserBook();
    const [profile, extra, stats] = await Promise.all([
      loadUserProfile(),
      loadExtraSampleGames(),
      loadTrainingStats(),
    ]);
    setUserProfile(profile);
    setExtraSampleGames(extra);
    setTrainingStats(stats);
    setBookVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    refreshOfflineData();
    engineRef.current.init().then((ok) => {
      setEngineStatus(ok ? 'ready' : 'fallback');
    });

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => setIsOfflineReady(true))
        .catch(() => {});
    }
  }, [refreshOfflineData]);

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
      return userWon ? `Schachmatt! Du hast gegen ${activeBot.name} gewonnen.` : `Schachmatt — ${winner} gewinnt.`;
    }
    if (currentChess.isStalemate()) return 'Unentschieden durch Patt.';
    return 'Unentschieden.';
  }, [currentChess, playerColor, activeBot.name]);

  const activeEntry = viewPly > 0 ? history[viewPly - 1] ?? null : null;
  const activeFeedback: MoveFeedback | null = activeEntry?.feedback ?? null;

  const currentOpeningName = useMemo(() => {
    const sanList = history.slice(0, viewPly).map((h) => h.san);
    const detected = detectOpeningName(sanList);
    return detected ? `${detected.eco} · ${detected.name}` : null;
  }, [history, viewPly]);

  const accuracy = useMemo(() => {
    const losses = history
      .filter((h) => h.isUserMove && h.feedback)
      .map((h) => h.feedback!.epLoss);
    if (losses.length === 0) return null;
    return computeGameAccuracy(losses);
  }, [history]);

  // Explorer data for current position on board
  const explorerBook = useMemo(() => {
    return getMovesForPosition(currentFen, botElo);
  }, [currentFen, botElo]);

  // Compute arrows to display on board
  const boardArrows = useMemo<BoardArrow[]>(() => {
    const out: BoardArrow[] = [];
    if (hoverArrow) {
      out.push(hoverArrow);
      return out;
    }
    if (hintArrow) {
      out.push(hintArrow);
    }
    if (activeFeedback && activeEntry?.isUserMove && settings.showArrows) {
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
  }, [hoverArrow, hintArrow, activeFeedback, activeEntry, settings.showArrows]);

  const evalDisplay = useMemo(() => {
    if (activeEntry) {
      return { cp: activeEntry.evalCp, mate: activeEntry.evalMate };
    }
    return { cp: 20, mate: null };
  }, [activeEntry]);

  const lastMoveHighlight = activeEntry
    ? { from: activeEntry.from, to: activeEntry.to }
    : null;

  const lastMoveBadge =
    activeEntry && activeEntry.isUserMove && activeEntry.classification
      ? { square: activeEntry.to, classification: activeEntry.classification }
      : null;

  // Bot move runner
  const triggerBotReply = useCallback(
    async (fen: string, session: number, targetElo: EloBucket, baseHistory: MoveHistoryEntry[]) => {
      const check = new Chess(fen);
      if (check.isGameOver()) return;

      setIsBotThinking(true);
      await new Promise((r) => setTimeout(r, 260));
      if (sessionIdRef.current !== session) return;

      const decision = await chooseBotMove(fen, targetElo, settings.botReplyMode, engineRef.current);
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
      const quickEval = await engineRef.current.evaluateAfterMove(fenAfter, Math.min(9, settings.analysisDepth));
      if (sessionIdRef.current !== session) return;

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
        evalCp: quickEval.cpWhite,
        evalMate: quickEval.mateWhite,
      };

      const nextHist = [...baseHistory, newEntry];
      setHistory(nextHist);
      setViewPly(nextHist.length);
      setIsBotThinking(false);
      setAnnouncement(`${activeBot.name} spielt ${mv.san}.`);

      if (nextChess.isGameOver() && !sessionRecordedRef.current) {
        sessionRecordedRef.current = true;
        const losses = nextHist.filter((h) => h.isUserMove && h.feedback).map((h) => h.feedback!.epLoss);
        const acc = computeGameAccuracy(losses);
        recordSessionComplete(acc, activeOpeningId || undefined).then(setTrainingStats);
      }
    },
    [settings.botReplyMode, settings.analysisDepth, settings.soundEnabled, activeBot.name, activeOpeningId]
  );

  // Start a fresh game (optionally from a custom opening move list or position)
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

      // If it is the bot's turn right away, let the bot make the move
      if (chess.turn() !== nextColor && !chess.isGameOver()) {
        triggerBotReply(chess.fen(), session, nextElo, builtHistory);
      }
    },
    [playerColor, botElo, triggerBotReply]
  );

  // User move handler
  const handleUserMove = useCallback(
    async (from: string, to: string, promotion?: PieceSymbol) => {
      if (isBotThinking || isAnalyzing || !isLatestPosition) return;
      if (currentTurn !== playerColor || currentChess.isGameOver()) return;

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
      const previousMoverSquares = baseHistory
        .filter((h) => h.color === mv.color)
        .map((h) => h.to);
      const prevEntry = baseHistory[baseHistory.length - 1];
      const prevMoveWasError = Boolean(
        prevEntry &&
          !prevEntry.isUserMove &&
          prevEntry.evalCp !== undefined &&
          baseHistory.length >= 2 &&
          (mv.color === 'w'
            ? prevEntry.evalCp - baseHistory[baseHistory.length - 2].evalCp >= 180
            : baseHistory[baseHistory.length - 2].evalCp - prevEntry.evalCp >= 180)
      );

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

      const updatedHist = [...baseHistory, pendingEntry];
      setHistory(updatedHist);
      setViewPly(updatedHist.length);
      setIsAnalyzing(true);

      // Run Stockfish analysis on before-position & after-position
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

      // Also check if played move appears inside top MultiPV for extra precision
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
      setIsAnalyzing(false);

      playFeedbackChime(feedback.classification, settings.soundEnabled);
      recordMoveClassification(feedback.classification).then(setTrainingStats);
      setAnnouncement(`${mv.san}: ${feedback.whyText}`);

      if (testChess.isGameOver()) {
        if (!sessionRecordedRef.current) {
          sessionRecordedRef.current = true;
          const losses = finalHist.filter((h) => h.isUserMove && h.feedback).map((h) => h.feedback!.epLoss);
          recordSessionComplete(computeGameAccuracy(losses), activeOpeningId || undefined).then(
            setTrainingStats
          );
        }
        return;
      }

      // Trigger Elo bot response
      triggerBotReply(fenAfter, session, botElo, finalHist);
    },
    [
      isBotThinking,
      isAnalyzing,
      isLatestPosition,
      currentTurn,
      playerColor,
      currentChess,
      currentFen,
      botElo,
      settings.soundEnabled,
      settings.analysisDepth,
      triggerBotReply,
      activeOpeningId,
    ]
  );

  // Undo last move pair (or retry blunder immediately)
  const handleRetryOrUndo = useCallback(() => {
    ++sessionIdRef.current;
    setIsAnalyzing(false);
    setIsBotThinking(false);
    setHintArrow(null);
    setHoverArrow(null);

    setHistory((prev) => {
      if (prev.length === 0) return prev;
      let cut = prev.length - 1;
      if (!prev[cut].isUserMove && cut >= 1) {
        cut -= 1;
      }
      const next = prev.slice(0, cut);
      setViewPly(next.length);
      return next;
    });
  }, []);

  const handleShowHint = useCallback(async () => {
    if (isBotThinking) return;
    const book = getMovesForPosition(currentFen, botElo);
    if (book.moves.length > 0) {
      setHintArrow({
        from: book.moves[0].from,
        to: book.moves[0].to,
        color: 'practical',
      });
      setAnnouncement(
        `Praxis-Tipp gegen ${botElo} Elo: ${book.moves[0].san} (${book.moves[0].frequencyPct}% gespielt).`
      );
      return;
    }
    const analysis = await engineRef.current.analyzePosition(currentFen, { depth: 10, multiPv: 1 });
    if (analysis.lines[0]) {
      setHintArrow({
        from: analysis.lines[0].from,
        to: analysis.lines[0].to,
        color: 'theoretical',
      });
      setAnnouncement(`Engine-Tipp: ${analysis.lines[0].san}`);
    }
  }, [currentFen, botElo, isBotThinking]);

  const handleStartOpeningPreset = useCallback(
    (opening: OpeningPreset) => {
      // Replay up to the position where the player makes an instructive choice
      const sliceLen =
        opening.moves.length > 2
          ? opening.moves[opening.moves.length - 1] && opening.color === 'w'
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

  // Keyboard shortcuts in training view
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen || activeView !== 'train') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewPly((p) => Math.min(historyRef.current.length, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setViewPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setViewPly(historyRef.current.length);
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, activeView]);

  const userBarLabel = userProfile?.username ?? 'Du';
  const isBoardInteractive = isLatestPosition && !isBotThinking && !isAnalyzing && currentTurn === playerColor && !currentChess.isGameOver();

  const renderPlayerBar = (isTop: boolean) => {
    const sideShown: Color = isTop ? (orientation === 'w' ? 'b' : 'w') : orientation;
    const isBotBar = sideShown !== playerColor;
    const isTurnNow = currentTurn === sideShown && !currentChess.isGameOver();

    return (
      <div className="player-bar">
        <div className="player-bar__left">
          <BotAvatar avatarId={isBotBar ? activeBot.avatarId : 'coach'} size={36} />
          <div>
            <div className="player-name-row">
              <span className="player-name">{isBotBar ? activeBot.name : userBarLabel}</span>
              <span className="player-elo">
                {isBotBar ? `(${activeBot.elo} Elo · Bot)` : '(Ziel-Training)'}
              </span>
            </div>
            {isBotBar && <p className="player-tagline">{activeBot.title}</p>}
          </div>
        </div>
        {isTurnNow && (
          <span className="turn-indicator">
            {isBotBar ? (isBotThinking ? 'Überlegt…' : 'Am Zug') : 'Du bist dran'}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="app-shell">
      {/* Chess.com Left Navigation Rail */}
      <nav className="side-nav" aria-label="Hauptnavigation">
        <div className="brand-lockup">
          <img src="/icon.svg" alt="" className="brand-icon" width={32} height={32} />
          <div className="brand-text">
            <span className="brand-name">LowElo Chess</span>
            <span className="brand-sub">Eröffnungscoach</span>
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
              <span className="nav-glyph" aria-hidden="true">
                ♟
              </span>
              <span className="nav-label">Trainieren</span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item ${activeView === 'openings' ? 'nav-item--active' : ''}`}
              aria-current={activeView === 'openings' ? 'page' : undefined}
              onClick={() => setActiveView('openings')}
            >
              <span className="nav-glyph" aria-hidden="true">
                📖
              </span>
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
              <span className="nav-glyph" aria-hidden="true">
                📊
              </span>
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
              <span className="nav-glyph" aria-hidden="true">
                ⬇
              </span>
              <span className="nav-label">Import</span>
            </button>
          </li>
        </ul>

        <div className="side-nav__footer">
          <span className="offline-badge-mini">
            {isOfflineReady ? '● Offline bereit' : '● Lokal aktiv'}
          </span>
          <button
            type="button"
            className="nav-item"
            onClick={() => setSettingsOpen(true)}
            aria-label="Einstellungen öffnen"
          >
            <span className="nav-glyph" aria-hidden="true">
              ⚙
            </span>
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
                <h1 className="setup-title-sr">Training gegen {activeBot.name}</h1>

                <label className="setup-control" htmlFor="elo-select">
                  <span>Gegner</span>
                  <select
                    id="elo-select"
                    className="setting-select setting-select--sm"
                    value={botElo}
                    onChange={(e) => {
                      const nextElo = Number(e.target.value) as EloBucket;
                      setBotElo(nextElo);
                    }}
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

                <label className="setup-control" htmlFor="quick-opening-select">
                  <span className="visually-hidden">Eröffnung wählen</span>
                  <select
                    id="quick-opening-select"
                    className="setting-select setting-select--sm"
                    value={activeOpeningId}
                    onChange={(e) => {
                      const id = e.target.value;
                      if (!id) {
                        startNewGame({ color: playerColor, elo: botElo });
                        return;
                      }
                      const preset = OPENINGS_CATALOG.find((o) => o.id === id);
                      if (preset) handleStartOpeningPreset(preset);
                    }}
                  >
                    <option value="">Freies Spiel</option>
                    {OPENINGS_CATALOG.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.color === 'w' ? '♔' : '♚'} {o.name}
                      </option>
                    ))}
                  </select>
                </label>
              </header>

              {/* Board + Eval Bar + Player Bars */}
              <div className="board-cluster">
                <EvalBar
                  cpWhite={evalDisplay.cp}
                  mateWhite={evalDisplay.mate}
                  orientation={orientation}
                />
                <div className="board-column">
                  {renderPlayerBar(true)}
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
                  {renderPlayerBar(false)}
                </div>
              </div>

              <p className="visually-hidden">
                Aktuelle Bewertung: {formatEvalLabel(evalDisplay.cp, evalDisplay.mate)}
              </p>
            </div>

            <CoachPanel
              history={history}
              viewPly={viewPly}
              activeBot={activeBot}
              playerColor={playerColor}
              currentOpeningName={currentOpeningName}
              accuracy={accuracy}
              isAnalyzing={isAnalyzing}
              isBotThinking={isBotThinking}
              engineStatus={engineStatus}
              activeFeedback={activeFeedback}
              activeEntry={activeEntry}
              explorerBook={explorerBook}
              explorerTurn={currentTurn}
              gameOverMessage={gameOverMessage}
              autoCoach={settings.autoCoach}
              onJumpToPly={(ply) => {
                setViewPly(ply);
                setHintArrow(null);
              }}
              onRetryMove={handleRetryOrUndo}
              onUndoPair={handleRetryOrUndo}
              onFlipBoard={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
              onNewGame={() => startNewGame({ color: playerColor, elo: botElo, openingId: '' })}
              onShowHint={handleShowHint}
              onHoverArrow={setHoverArrow}
            />
          </div>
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
            onPracticeFromPosition={(fen, _sanHist, elo, color) => {
              startNewGame({
                color,
                elo,
                customFen: fen,
                openingId: '',
              });
            }}
          />
        )}

        {activeView === 'import' && (
          <ImportView
            profile={userProfile}
            extraSampleGames={extraSampleGames}
            trainingStats={trainingStats}
            isOfflineReady={isOfflineReady}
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
