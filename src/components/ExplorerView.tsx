import { useMemo, useState } from 'react';
import { Chess, type PieceSymbol } from 'chess.js';
import { formatFigurineSan } from '../coach/boardAnalyzer';
import { detectOpeningName } from '../data/curatedOpenings';
import { getMovesForPosition } from '../data/openingDatabase';
import type { BoardArrow, BoardTheme, Color, EloBucket } from '../types/chess';
import { ELO_BUCKETS } from '../types/chess';
import { ChessBoard } from './ChessBoard';

interface ExplorerViewProps {
  theme: BoardTheme;
  defaultElo: EloBucket;
  onPracticeFromPosition: (fen: string, sanHistory: string[], elo: EloBucket, color: Color) => void;
}

const PRESET_JUMPS: Array<{ label: string; moves: string[] }> = [
  { label: 'Startstellung', moves: [] },
  { label: 'Nach 1. e4', moves: ['e4'] },
  { label: 'Nach 1. e4 e5', moves: ['e4', 'e5'] },
  { label: 'Schäfermatt (2. Qh5)', moves: ['e4', 'e5', 'Qh5'] },
  { label: 'Italienisch (3. Bc4)', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { label: 'Nach 1. d4 d5', moves: ['d4', 'd5'] },
];

export function ExplorerView({
  theme,
  defaultElo,
  onPracticeFromPosition,
}: ExplorerViewProps) {
  const [sanHistory, setSanHistory] = useState<string[]>(['e4', 'e5']);
  const [leftElo, setLeftElo] = useState<EloBucket>(400);
  const [rightElo, setRightElo] = useState<EloBucket>(defaultElo === 400 ? 1400 : defaultElo);
  const [hoverArrow, setHoverArrow] = useState<BoardArrow | null>(null);

  const { fen, turn, lastMove } = useMemo(() => {
    const chess = new Chess();
    let last: { from: string; to: string } | null = null;
    for (const san of sanHistory) {
      try {
        const m = chess.move(san);
        last = { from: m.from, to: m.to };
      } catch {
        break;
      }
    }
    return { fen: chess.fen(), turn: chess.turn(), lastMove: last };
  }, [sanHistory]);

  const opening = useMemo(() => detectOpeningName(sanHistory), [sanHistory]);
  const leftBook = useMemo(() => getMovesForPosition(fen, leftElo), [fen, leftElo]);
  const rightBook = useMemo(() => getMovesForPosition(fen, rightElo), [fen, rightElo]);

  const handleBoardMove = (from: string, to: string, promotion?: PieceSymbol) => {
    const chess = new Chess(fen);
    try {
      const m = chess.move({ from, to, promotion });
      if (m) {
        setSanHistory((prev) => [...prev, m.san]);
        setHoverArrow(null);
      }
    } catch {
      // ignore illegal
    }
  };

  const handlePlayMoveSan = (san: string) => {
    setSanHistory((prev) => [...prev, san]);
    setHoverArrow(null);
  };

  const renderEloColumn = (elo: EloBucket, book: ReturnType<typeof getMovesForPosition>, onSelectElo: (e: EloBucket) => void) => (
    <div className="explorer-compare-card">
      <div className="compare-card-header">
        <label className="compare-label">
          <span>Elo-Bereich</span>
          <select
            className="setting-select setting-select--sm"
            value={elo}
            onChange={(e) => onSelectElo(Number(e.target.value) as EloBucket)}
          >
            {ELO_BUCKETS.map((b) => (
              <option key={b} value={b}>
                ~{b} Elo
              </option>
            ))}
          </select>
        </label>
        <span className="source-tag">
          {book.isChessComReal ? 'Chess.com' : 'Basisbuch'} · {book.totalGames} Partien
        </span>
      </div>

      {book.moves.length === 0 ? (
        <p className="empty-inline-text">Keine Daten für diese Stellung auf ~{elo} Elo.</p>
      ) : (
        <ul className="explorer-bars explorer-bars--spacious">
          {book.moves.slice(0, 6).map((mv) => {
            const total = Math.max(1, mv.whiteWins + mv.draws + mv.blackWins);
            const wPct = (mv.whiteWins / total) * 100;
            const dPct = (mv.draws / total) * 100;
            const bPct = (mv.blackWins / total) * 100;
            return (
              <li key={mv.san}>
                <button
                  type="button"
                  className="explorer-row"
                  onClick={() => handlePlayMoveSan(mv.san)}
                  onMouseEnter={() => setHoverArrow({ from: mv.from, to: mv.to, color: 'preview' })}
                  onMouseLeave={() => setHoverArrow(null)}
                >
                  <span className="explorer-row__san">
                    {formatFigurineSan(mv.san, turn)}
                  </span>
                  <span className="explorer-row__freq">{mv.frequencyPct.toFixed(0)}%</span>
                  <span className="wdl-bar" aria-label={`Weiß ${Math.round(wPct)}%, Remis ${Math.round(dPct)}%, Schwarz ${Math.round(bPct)}%`}>
                    <span className="wdl-bar__w" style={{ inlineSize: `${wPct}%` }} />
                    <span className="wdl-bar__d" style={{ inlineSize: `${dPct}%` }} />
                    <span className="wdl-bar__b" style={{ inlineSize: `${bPct}%` }} />
                  </span>
                  <span className="explorer-row__win">{Math.round(mv.moverScore)}%</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );

  return (
    <section className="page-view" aria-labelledby="explorer-heading">
      <div className="page-header">
        <div>
          <h1 id="explorer-heading" className="page-title">
            Gegner-Datenbank nach Elo vergleichen
          </h1>
          <p className="page-subtitle">
            Vergleiche echte Chess.com-Partien nebeneinander: Sieh sofort, wie stark sich die
            Antworten eines {leftElo}-Elo-Gegners von {rightElo} Elo unterscheiden.
          </p>
        </div>
      </div>

      <div className="preset-jumps">
        {PRESET_JUMPS.map((jump) => (
          <button
            key={jump.label}
            type="button"
            className="filter-btn"
            onClick={() => {
              setSanHistory(jump.moves);
              setHoverArrow(null);
            }}
          >
            {jump.label}
          </button>
        ))}
      </div>

      <div className="explorer-layout">
        <div className="explorer-board-col">
          <ChessBoard
            fen={fen}
            orientation="w"
            interactive
            theme={theme}
            lastMove={lastMove}
            arrows={hoverArrow ? [hoverArrow] : []}
            showArrows
            onMove={handleBoardMove}
          />
          <div className="explorer-board-footer">
            <div className="explorer-pos-label">
              <strong>{opening ? `${opening.eco} · ${opening.name}` : 'Startstellung'}</strong>
              <span>{sanHistory.length > 0 ? sanHistory.join(' ') : 'Ziehe eine Figur oder wähle einen Zug'}</span>
            </div>
            <div className="explorer-board-actions">
              <button
                type="button"
                className="btn-ghost-sm"
                disabled={sanHistory.length === 0}
                onClick={() => setSanHistory((prev) => prev.slice(0, -1))}
              >
                ◀ Zurück
              </button>
              <button
                type="button"
                className="btn-primary-sm"
                onClick={() => onPracticeFromPosition(fen, sanHistory, leftElo, turn)}
              >
                Ab hier gegen ~{leftElo} Elo üben
              </button>
            </div>
          </div>
        </div>

        <div className="explorer-compare-col">
          {renderEloColumn(leftElo, leftBook, setLeftElo)}
          {renderEloColumn(rightElo, rightBook, setRightElo)}
          <p className="explorer-legend">
            <span className="legend-item"><span className="legend-swatch legend-swatch--w" /> Weiß-Sieg</span>
            <span className="legend-item"><span className="legend-swatch legend-swatch--d" /> Remis</span>
            <span className="legend-item"><span className="legend-swatch legend-swatch--b" /> Schwarz-Sieg</span>
            <span className="legend-item">· Klick auf einen Zug spielt ihn direkt auf dem Brett.</span>
          </p>
        </div>
      </div>
    </section>
  );
}
