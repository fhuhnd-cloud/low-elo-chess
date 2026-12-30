import type { Color, NonKingPiece, SideMaterialInfo } from '../types/chess';

interface MaterialBarProps {
  side: Color;
  capturedColor: Color;
  info: SideMaterialInfo;
}

function CapturedPieceGlyph({ type, color }: { type: NonKingPiece; color: Color }) {
  const fill = color === 'w' ? '#e2e0da' : '#9f9c96';
  const stroke = '#1a1816';

  return (
    <svg
      viewBox="0 0 18 18"
      className="material-piece-svg"
      aria-hidden="true"
      focusable="false"
    >
      {type === 'p' && (
        <path
          d="M9 2.6a2.3 2.3 0 0 0-1.15 4.28C6.6 7.5 5.9 8.7 5.9 10.1c0 .8.3 1.45.75 1.95C5.1 12.7 4.2 13.95 4.1 15.6h9.8c-.1-1.65-1-2.9-2.55-3.55.45-.5.75-1.15.75-1.95 0-1.4-.7-2.6-1.95-3.22A2.3 2.3 0 0 0 9 2.6Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      )}
      {type === 'n' && (
        <path
          d="M4.6 15.6c.2-2.6 1.7-3.4 2.2-5.3-.9.3-1.7.7-2.4.5-.8-.2-.9-1.1-.3-1.8.8-1 1.6-2 2.2-3 .5-.8.9-1.5 1.3-2-.2-.5-.2-1.1 0-1.6.7.2 1.2.6 1.6 1.2 2.8.4 4.5 3.1 4.1 12Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {type === 'b' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.25" strokeLinejoin="round">
          <circle cx="9" cy="3.1" r="1.15" />
          <path d="M9 4.3C6.8 6 5.6 8 5.6 10c0 1.4.8 2.4 1.8 3H6.1l-1.5 2.6h8.8L11.9 13h-1.3c1-.6 1.8-1.6 1.8-3 0-2-1.2-4-3.4-5.7Z" />
        </g>
      )}
      {type === 'r' && (
        <path
          d="M4.3 3h2.1v1.7h1.6V3h2v1.7h1.6V3h2.1v2.6L12.3 7v5.5l1.4 1.7v1.4H4.3v-1.4l1.4-1.7V7L4.3 5.6Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      )}
      {type === 'q' && (
        <g fill={fill} stroke={stroke} strokeWidth="1.25" strokeLinejoin="round">
          <path d="M3.2 6.2 5.4 12.6h7.2l2.2-6.4-3.2 2.5L9 4.4 6.4 8.7ZM4.4 13.6h9.2v2H4.4Z" />
          <circle cx="3" cy="5.2" r="1" />
          <circle cx="9" cy="3.2" r="1" />
          <circle cx="15" cy="5.2" r="1" />
        </g>
      )}
    </svg>
  );
}

export function MaterialBar({ side, capturedColor, info }: MaterialBarProps) {
  const sideName = side === 'w' ? 'Weiß' : 'Schwarz';
  const label =
    info.advantage > 0
      ? `${sideName}: ${info.points} Punkte (+${info.advantage})`
      : `${sideName}: ${info.points} Punkte`;

  return (
    <div
      className="material-bar"
      data-side={side}
      data-points={info.points}
      data-advantage={info.advantage}
      aria-label={label}
      title={label}
    >
      {info.capturedPieces.map((piece, idx) => {
        const isStacked = idx > 0 && piece === info.capturedPieces[idx - 1];
        const cls =
          idx === 0
            ? 'material-piece'
            : isStacked
            ? 'material-piece material-piece--stack'
            : 'material-piece material-piece--group';
        return (
          <span key={`${piece}-${idx}`} className={cls}>
            <CapturedPieceGlyph type={piece} color={capturedColor} />
          </span>
        );
      })}
      {info.advantage > 0 && <span className="material-adv">+{info.advantage}</span>}
    </div>
  );
}
