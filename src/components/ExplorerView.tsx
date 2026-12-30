import { useMemo, useState } from 'react';
import { Chess, type PieceSymbol } from 'chess.js';
import { formatFigurineSan } from '../coach/boardAnalyzer';
import { detectOpeningName } from '../data/curatedOpenings';
import { getMovesForPosition, getTimeControlLabel } from '../data/openingDatabase';
import type {
  BoardArrow,
  BoardTheme,
  Color,
  DataSourceMode,
  EloBucket,
  TimeControlFilter,
} from '../types/chess';
import { ELO_BUCKETS } from '../types/chess';
import { ChessBoard } from './ChessBoard';

interface ExplorerViewProps {
  theme: BoardTheme;
  defaultElo: EloBucket;
  defaultTimeControl: TimeControlFilter;
  defaultDataSource?: DataSourceMode;
  personalWeightBoost: number;
  onPracticeFromPosition: (
    fen: string,
    sanHistory: string[],
    elo: EloBucket,
    color: Color,
    timeControl?: TimeControlFilter
  ) => void;
}

const PRESET_JUMPS: Array<{ label: string; moves: string[] }> = [
  { label: 'Startstellung', moves: [] },
  { label: 'Mein London (d4 d5 Bf4)', moves: ['d4', 'd5', 'Bf4'] },
  { label: 'Mein Pirc (e4 d6)', moves: ['e4', 'd6'] },
  { label: 'Nach 1. e4 e5', moves: ['e4', 'e5'] },
  { label: 'Schäfermatt (2. Qh5)', moves: ['e4', 'e5', 'Qh5'] },
  { label: 'Italienisch (3. Bc4)', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
];

export function ExplorerView({
  theme,
  defaultElo,
  defaultTimeControl,
  personalWeightBoost,
  onPracticeFromPosition,
}: ExplorerViewProps) {
  const [sanHistory, setSanHistory] = useState<string[]>(['d4', 'd5', 'Bf4']);
  const [leftElo, setLeftElo] = useState<EloBucket>(defaultElo);
  const [rightElo, setRightElo] = useState<EloBucket>(defaultElo);
  const [leftTc, setLeftTc] = useState<TimeControlFilter>(
    defaultTimeControl === 'all' ? 'bullet' : defaultTimeControl
  );
  const [rightTc, setRightTc] = useState<TimeControlFilter>(
    defaultTimeControl === 'daily' ? 'bullet' : 'daily'
  );
  const [leftMode, setLeftMode] = useState<DataSourceMode>('general_only');
  const [rightMode, setRightMode] = useState<DataSourceMode>('general_only');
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
  const leftBook = useMemo(
    () =>
      getMovesForPosition(fen, leftElo, {
        dataSourceMode: leftMode,
        timeControl: leftTc,
        personalWeightBoost,
      }),
    [fen, leftElo, leftMode, leftTc, personalWeightBoost]
  );
  const rightBook = useMemo(
    () =>
      getMovesForPosition(fen, rightElo, {
        dataSourceMode: rightMode,
        timeControl: rightTc,
        personalWeightBoost,
      }),
    [fen, rightElo, rightMode, rightTc, personalWeightBoost]
  );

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

  const renderEloColumn = (
    elo: EloBucket,
    tc: TimeControlFilter,
    mode: DataSourceMode,
    book: ReturnType<typeof getMovesForPosition>,
    onSelectElo: (e: EloBucket) => void,
    onSelectTc: (t: TimeControlFilter) => void,
    onSelectMode: (m: DataSourceMode) => void,
    sideLabel: string
  ) => (
    <div className="explorer-compare-card">
      <div className="compare-card-header">
        <div className="compare-controls-row">
          <select
            className="setting-select setting-select--sm"
            aria-label={`${sideLabel}: Elo-Bereich wählen`}
            value={elo}
            onChange={(e) => onSelectElo(Number(e.target.value) as EloBucket)}
          >
            {ELO_BUCKETS.map((b) => (
              <option key={b} value={b}>
                ~{b} Elo
              </option>
            ))}
          </select>
          <select
            className="setting-select setting-select--sm"
            aria-label={`${sideLabel}: Spieldauer wählen`}
            value={tc}
            onChange={(e) => onSelectTc(e.target.value as TimeControlFilter)}
          >
            {(['bullet', 'blitz', 'rapid', 'daily', 'all'] as TimeControlFilter[]).map((opt) => (
              <option key={opt} value={opt}>
                {getTimeControlLabel(opt)}
              </option>
            ))}
          </select>
          <select
            className="setting-select setting-select--sm"
            aria-label={`${sideLabel}: Datenbankquelle wählen`}
            value={mode}
            onChange={(e) => onSelectMode(e.target.value as DataSourceMode)}
          >
            <option value="mine_only">Nur meine Partien</option>
            <option value="weighted_mix">Mix (eig. + allg.)</option>
            <option value="general_only">Allgemeine DB</option>
          </select>
        </div>
        <span className="source-tag">{book.sourceLabel}</span>
      </div>

      {book.moves.length === 0 ? (
        <p className="empty-inline-text">Keine Daten für diese Auswahl in dieser Stellung.</p>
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
                  onClick={() => {
                    setSanHistory((prev) => [...prev, mv.san]);
                    setHoverArrow(null);
                  }}
                  onMouseEnter={() => setHoverArrow({ from: mv.from, to: mv.to, color: 'preview' })}
                  onMouseLeave={() => setHoverArrow(null)}
                >
                  <span className="explorer-row__san">{formatFigurineSan(mv.san, turn)}</span>
                  <span className="explorer-row__freq">{mv.frequencyPct.toFixed(0)}%</span>
                  <span
                    className="wdl-bar"
                    aria-label={`Weiß ${Math.round(wPct)}%, Remis ${Math.round(dPct)}%, Schwarz ${Math.round(bPct)}%`}
                  >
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
            Gegner-Datenbank & Tempo-Vergleich
          </h1>
          <p className="page-subtitle">
            Vergleiche Züge direkt nach Elo, Spieldauer (z. B. Bullet vs. Daily) und deinen eigenen
            Partien (Umberto1896).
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
            orientation={sanHistory[0] === 'e4' && sanHistory[1] === 'd6' ? 'b' : 'w'}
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
              <span>
                {sanHistory.length > 0 ? sanHistory.join(' ') : 'Ziehe eine Figur oder wähle einen Zug'}
              </span>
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
                onClick={() => onPracticeFromPosition(fen, sanHistory, leftElo, turn, leftTc)}
              >
                Ab hier vs. ~{leftElo} ({getTimeControlLabel(leftTc)}) üben
              </button>
            </div>
          </div>
        </div>

        <div className="explorer-compare-col">
          {renderEloColumn(
            leftElo,
            leftTc,
            leftMode,
            leftBook,
            setLeftElo,
            setLeftTc,
            setLeftMode,
            'Vergleich links'
          )}
          {renderEloColumn(
            rightElo,
            rightTc,
            rightMode,
            rightBook,
            setRightElo,
            setRightTc,
            setRightMode,
            'Vergleich rechts'
          )}
          <p className="explorer-legend">
            <span className="legend-item">
              <span className="legend-swatch legend-swatch--w" /> Weiß-Sieg
            </span>
            <span className="legend-item">
              <span className="legend-swatch legend-swatch--d" /> Remis
            </span>
            <span className="legend-item">
              <span className="legend-swatch legend-swatch--b" /> Schwarz-Sieg
            </span>
            <span className="legend-item">· Klick auf einen Zug spielt ihn direkt aufs Brett.</span>
          </p>
        </div>
      </div>
    </section>
  );
}
