import React, { useMemo, useRef, useState } from 'react';
import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import type { BoardArrow, BoardTheme, MoveClassification } from '../types/chess';
import { ChessPiece } from './ChessPieces';
import { ClassificationBadge } from './ClassificationBadge';

interface ChessBoardProps {
  fen: string;
  orientation: Color;
  interactive: boolean;
  theme: BoardTheme;
  lastMove?: { from: string; to: string } | null;
  lastMoveBadge?: { square: string; classification: MoveClassification } | null;
  arrows?: BoardArrow[];
  showArrows?: boolean;
  onMove: (from: string, to: string, promotion?: PieceSymbol) => void;
  sizeClass?: string;
  compact?: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function squareToCoords(square: string, orientation: Color): { x: number; y: number } {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = 8 - Number(square[1]);
  if (orientation === 'w') {
    return { x: fileIdx, y: rankIdx };
  }
  return { x: 7 - fileIdx, y: 7 - rankIdx };
}

function getSquareFromPoint(
  clientX: number,
  clientY: number,
  boardEl: HTMLElement,
  orientation: Color
): Square | null {
  const rect = boardEl.getBoundingClientRect();
  const relX = (clientX - rect.left) / rect.width;
  const relY = (clientY - rect.top) / rect.height;
  if (relX < 0 || relX >= 1 || relY < 0 || relY >= 1) return null;
  const col = Math.floor(relX * 8);
  const row = Math.floor(relY * 8);
  const file = orientation === 'w' ? FILES[col] : FILES[7 - col];
  const rank = orientation === 'w' ? RANKS[row] : RANKS[7 - row];
  return `${file}${rank}` as Square;
}

export function ChessBoard({
  fen,
  orientation,
  interactive,
  theme,
  lastMove,
  lastMoveBadge,
  arrows = [],
  showArrows = true,
  onMove,
  sizeClass = '',
  compact = false,
}: ChessBoardProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const pointerOriginRef = useRef<{ x: number; y: number; selectedByDown: boolean } | null>(null);
  const suppressClickSquareRef = useRef<Square | null>(null);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [dragState, setDragState] = useState<{
    from: Square;
    piece: { color: Color; type: PieceSymbol };
    x: number;
    y: number;
    active: boolean;
  } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: Color;
  } | null>(null);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const board = useMemo(() => chess.board(), [chess]);

  const legalMovesForSelected = useMemo(() => {
    const activeSq = dragState?.active ? dragState.from : selectedSquare;
    if (!activeSq || !interactive) return [];
    return chess.moves({ square: activeSq, verbose: true });
  }, [chess, selectedSquare, dragState, interactive]);

  const targetSquaresMap = useMemo(() => {
    const map = new Map<string, boolean>(); // square -> isCapture
    for (const m of legalMovesForSelected) {
      map.set(m.to, Boolean(m.captured || m.flags.includes('e')));
    }
    return map;
  }, [legalMovesForSelected]);

  const kingInCheckSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (cell && cell.type === 'k' && cell.color === turn) {
          return `${FILES[c]}${8 - r}`;
        }
      }
    }
    return null;
  }, [chess, board]);

  const attemptMove = (from: Square, to: Square) => {
    const matches = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (matches.length === 0) return false;
    const isPromo = matches.some((m) => m.promotion);
    if (isPromo) {
      const piece = chess.get(from);
      setPendingPromotion({ from, to, color: piece?.color ?? chess.turn() });
      setSelectedSquare(null);
      return true;
    }
    setSelectedSquare(null);
    onMove(from, to);
    return true;
  };

  const handleSquareClick = (sq: Square) => {
    if (!interactive || pendingPromotion) return;

    if (suppressClickSquareRef.current === sq) {
      suppressClickSquareRef.current = null;
      return;
    }
    suppressClickSquareRef.current = null;

    if (selectedSquare === sq) {
      setSelectedSquare(null);
      return;
    }

    if (selectedSquare && targetSquaresMap.has(sq)) {
      attemptMove(selectedSquare, sq);
      return;
    }

    const piece = chess.get(sq);
    if (piece && piece.color === chess.turn()) {
      setSelectedSquare(sq);
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>, sq: Square) => {
    if (!interactive || pendingPromotion || e.button !== 0) return;
    const piece = chess.get(sq);
    if (selectedSquare && targetSquaresMap.has(sq)) {
      // Let click handler complete the move cleanly
      return;
    }
    if (!piece || piece.color !== chess.turn()) return;

    const boardEl = boardRef.current;
    if (!boardEl) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = boardEl.getBoundingClientRect();
    const wasAlreadySelected = selectedSquare === sq;
    pointerOriginRef.current = {
      x: e.clientX,
      y: e.clientY,
      selectedByDown: !wasAlreadySelected,
    };
    if (!wasAlreadySelected) {
      setSelectedSquare(sq);
    }
    setDragState({
      from: sq,
      piece: { color: piece.color, type: piece.type },
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      active: false,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState || !boardRef.current || !pointerOriginRef.current) return;
    const movedDist = Math.hypot(
      e.clientX - pointerOriginRef.current.x,
      e.clientY - pointerOriginRef.current.y
    );
    if (!dragState.active && movedDist < 5) return;

    const rect = boardRef.current.getBoundingClientRect();
    setDragState((prev) =>
      prev
        ? {
            ...prev,
            x: e.clientX - rect.left,
            y: e.clientY - rect.top,
            active: true,
          }
        : null
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState || !boardRef.current) return;
    const targetSq = getSquareFromPoint(e.clientX, e.clientY, boardRef.current, orientation);
    const wasActive = dragState.active;
    const fromSq = dragState.from;
    const selectedByDown = pointerOriginRef.current?.selectedByDown ?? false;
    pointerOriginRef.current = null;
    setDragState(null);

    if (wasActive && targetSq && targetSq !== fromSq) {
      suppressClickSquareRef.current = targetSq;
      attemptMove(fromSq, targetSq);
    } else if (!wasActive && selectedByDown) {
      // Prevent the immediately following synthetic click from deselecting the piece we just selected
      suppressClickSquareRef.current = fromSq;
    }
  };

  const displaySquares = useMemo(() => {
    const squares: Array<{
      sq: Square;
      fileLabel: string;
      rankLabel: string;
      isLight: boolean;
      piece: { color: Color; type: PieceSymbol } | null;
      showFile: boolean;
      showRank: boolean;
    }> = [];

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const boardR = orientation === 'w' ? row : 7 - row;
        const boardC = orientation === 'w' ? col : 7 - col;
        const file = FILES[boardC];
        const rank = RANKS[boardR];
        const sq = `${file}${rank}` as Square;
        const cell = board[boardR][boardC];
        const isLight = (boardR + boardC) % 2 === 0;
        squares.push({
          sq,
          fileLabel: file,
          rankLabel: rank,
          isLight,
          piece: cell ? { color: cell.color, type: cell.type } : null,
          showFile: !compact && row === 7,
          showRank: !compact && col === 0,
        });
      }
    }
    return squares;
  }, [board, orientation, compact]);

  const badgeCoords = lastMoveBadge ? squareToCoords(lastMoveBadge.square, orientation) : null;

  const arrowColorMap: Record<BoardArrow['color'], string> = {
    practical: '#69c246',
    theoretical: '#38bdf8',
    preview: '#f7c631',
    blunder: '#e04f4a',
  };

  return (
    <div
      className={`chessboard-frame theme-${theme} ${compact ? 'chessboard-frame--compact' : ''} ${sizeClass}`}
    >
      <div
        ref={boardRef}
        className="chessboard-grid"
        role="grid"
        aria-label="Schachbrett"
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {displaySquares.map((cell) => {
          const isLast = lastMove && (lastMove.from === cell.sq || lastMove.to === cell.sq);
          const isSelected = selectedSquare === cell.sq;
          const isCheck = kingInCheckSquare === cell.sq;
          const isTarget = targetSquaresMap.has(cell.sq);
          const isCaptureTarget = targetSquaresMap.get(cell.sq) === true;
          const isBeingDraggedFrom = dragState?.active && dragState.from === cell.sq;

          return (
            <div
              key={cell.sq}
              role="gridcell"
              data-square={cell.sq}
              className={[
                'board-square',
                cell.isLight ? 'board-square--light' : 'board-square--dark',
                isLast ? 'board-square--last' : '',
                isSelected ? 'board-square--selected' : '',
                isCheck ? 'board-square--check' : '',
                interactive ? 'board-square--interactive' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={() => handleSquareClick(cell.sq)}
              onPointerDown={(e) => handlePointerDown(e, cell.sq)}
            >
              {cell.showRank && (
                <span className="board-coord board-coord--rank" aria-hidden="true">
                  {cell.rankLabel}
                </span>
              )}
              {cell.showFile && (
                <span className="board-coord board-coord--file" aria-hidden="true">
                  {cell.fileLabel}
                </span>
              )}

              {cell.piece && !isBeingDraggedFrom && (
                <ChessPiece
                  color={cell.piece.color}
                  type={cell.piece.type}
                  className="board-piece"
                />
              )}

              {isTarget && !isCaptureTarget && <span className="legal-dot" aria-hidden="true" />}
              {isTarget && isCaptureTarget && <span className="legal-ring" aria-hidden="true" />}
            </div>
          );
        })}

        {/* SVG Arrows Overlay */}
        {showArrows && arrows.length > 0 && !compact && (
          <svg
            className="board-arrows-layer"
            viewBox="0 0 800 800"
            aria-hidden="true"
            focusable="false"
          >
            {arrows.map((arrow, idx) => {
              const from = squareToCoords(arrow.from, orientation);
              const to = squareToCoords(arrow.to, orientation);
              const x1 = from.x * 100 + 50;
              const y1 = from.y * 100 + 50;
              const x2 = to.x * 100 + 50;
              const y2 = to.y * 100 + 50;
              const dx = x2 - x1;
              const dy = y2 - y1;
              const len = Math.hypot(dx, dy);
              if (len < 10) return null;
              const ux = dx / len;
              const uy = dy / len;
              const headLen = 30;
              const headWidth = 22;
              const shaftEndX = x2 - ux * (headLen - 6);
              const shaftEndY = y2 - uy * (headLen - 6);
              const leftX = x2 - ux * headLen - uy * headWidth;
              const leftY = y2 - uy * headLen + ux * headWidth;
              const rightX = x2 - ux * headLen + uy * headWidth;
              const rightY = y2 - uy * headLen - ux * headWidth;
              const strokeColor = arrowColorMap[arrow.color];

              return (
                <g key={`${arrow.from}-${arrow.to}-${arrow.color}-${idx}`} opacity={arrow.color === 'preview' ? 0.92 : 0.84}>
                  <line
                    x1={x1 + ux * 12}
                    y1={y1 + uy * 12}
                    x2={shaftEndX}
                    y2={shaftEndY}
                    stroke={strokeColor}
                    strokeWidth="17"
                    strokeLinecap="round"
                  />
                  <polygon
                    points={`${x2},${y2} ${leftX},${leftY} ${rightX},${rightY}`}
                    fill={strokeColor}
                  />
                </g>
              );
            })}
          </svg>
        )}

        {/* Last Move Classification Badge on Square Corner */}
        {lastMoveBadge && badgeCoords && !compact && (
          <div
            className="board-badge-anchor"
            style={{
              left: `${(badgeCoords.x + 1) * 12.5}%`,
              top: `${badgeCoords.y * 12.5}%`,
            }}
          >
            <ClassificationBadge classification={lastMoveBadge.classification} size="board" />
          </div>
        )}

        {/* Dragged Piece Ghost */}
        {dragState?.active && (
          <div
            className="board-drag-ghost"
            style={{
              transform: `translate(${dragState.x}px, ${dragState.y}px) translate(-50%, -50%)`,
            }}
          >
            <ChessPiece color={dragState.piece.color} type={dragState.piece.type} />
          </div>
        )}

        {/* Promotion Picker Overlay */}
        {pendingPromotion && (
          <div className="promotion-overlay" role="dialog" aria-label="Bauernumwandlung wählen">
            <div className="promotion-card">
              <p className="promotion-title">Figur wählen</p>
              <div className="promotion-options">
                {(['q', 'r', 'b', 'n'] as PieceSymbol[]).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    className="promotion-btn"
                    aria-label={promo === 'q' ? 'Dame' : promo === 'r' ? 'Turm' : promo === 'b' ? 'Läufer' : 'Springer'}
                    onClick={() => {
                      const p = pendingPromotion;
                      setPendingPromotion(null);
                      onMove(p.from, p.to, promo);
                    }}
                  >
                    <ChessPiece color={pendingPromotion.color} type={promo} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => setPendingPromotion(null)}
              >
                Abbrechen
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
