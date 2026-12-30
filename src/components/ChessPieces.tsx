import type { Color, PieceSymbol } from 'chess.js';

interface ChessPieceProps {
  color: Color;
  type: PieceSymbol;
  className?: string;
}

/**
 * Crisp Neo/Staunton-inspired inline SVG chess pieces (100% offline, zero external URLs).
 */
export function ChessPiece({ color, type, className = '' }: ChessPieceProps) {
  const isWhite = color === 'w';
  const fill = isWhite ? '#f8f8f5' : '#312e2b';
  const shade = isWhite ? '#dcdcd2' : '#1f1d1b';
  const stroke = isWhite ? '#2c2926' : '#141210';
  const detail = isWhite ? '#2c2926' : '#e6e2da';
  const highlight = isWhite ? '#ffffff' : '#57534e';

  return (
    <svg
      viewBox="0 0 45 45"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {type === 'p' && (
        <g stroke={stroke} strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 9c-2.6 0-4.7 2.1-4.7 4.7 0 1.6.8 3 2.1 3.9-2.2 1.1-3.8 3.3-3.8 5.9 0 1.9.8 3.6 2.1 4.8-3.6 1.6-6.2 5.2-6.2 9.4V39h21v-1.3c0-4.2-2.6-7.8-6.2-9.4 1.3-1.2 2.1-2.9 2.1-4.8 0-2.6-1.6-4.8-3.8-5.9 1.3-.9 2.1-2.3 2.1-3.9 0-2.6-2.1-4.7-4.7-4.7z" fill={fill} />
          <path d="M12.5 39h20v-1.5c0-3.2-2-6-4.8-7.4-.6 1.6-2 3.1-3.5 3.8 2.4 1.1 3.8 2.6 4.4 5.1H12.5z" fill={shade} stroke="none" opacity="0.55" />
          <path d="M19.8 12.2c.6-1 1.6-1.5 2.7-1.5" stroke={highlight} strokeWidth="1.2" fill="none" />
          <rect x="11" y="37.5" width="23" height="3" rx="1.5" fill={fill} />
        </g>
      )}

      {type === 'r' && (
        <g stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.5 39h26v-3H9.5v3zM12 36v-4h21v4H12zM11 14V9h4.5v2.5h4.5V9h5v2.5h4.5V9H34v5l-3.2 3.2v11.6L33 32H12l2.2-3.2V17.2L11 14z" fill={fill} />
          <path d="M14.2 17.2h16.6" fill="none" />
          <path d="M14.2 28.8h16.6" fill="none" />
          <path d="M27.5 17.2h3.3v11.6l1.7 2.6H28l-.5-14.2z" fill={shade} stroke="none" opacity="0.55" />
          <rect x="10" y="37" width="25" height="3.2" rx="1.4" fill={fill} />
          <path d="M13 11.5v1.6" stroke={highlight} strokeWidth="1.2" fill="none" />
        </g>
      )}

      {type === 'n' && (
        <g stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.2 10c10.2 1 16.3 7.8 15.8 28.2H14.5c0-6.8 6.8-5.5 6.8-14.5-.8.8-2.2 1.8-3.8 2.5-1.6.7-3.4.9-4.8.3-1.4-.6-2.3-1.9-2.2-3.4.2-1.2 1.1-2.2 2.2-2.9 1.6-1 3.3-2.6 4.1-4.3.7-1.6 1.5-3.4 2.7-4.8-1-1.3-1.2-2.8-1.2-3.8 1.5.2 2.8 1.1 3.9 2.7z" fill={fill} />
          <path d="M28.5 14c4.5 3.6 6.8 10.6 6.6 24h2.5c.3-17.8-4.5-23.4-9.1-24z" fill={shade} stroke="none" opacity="0.5" />
          <path d="M24.2 10.5c3.5.9 6.7 3 8.8 6" stroke={highlight} strokeWidth="1.2" fill="none" />
          <circle cx="15.8" cy="18.2" r="1.2" fill={detail} stroke="none" />
          <path d="M12.5 23.2c.4-.4.9-.7 1.4-.7" stroke={detail} strokeWidth="1.3" fill="none" />
          <rect x="10.5" y="37" width="25.5" height="3.2" rx="1.4" fill={fill} />
        </g>
      )}

      {type === 'b' && (
        <g stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.5 36.2c3.2-1 10-0.6 13-2.2 3 1.6 9.8 1.2 13 2.2.8.2 1.3 1.1 1 2-.5 1.3-2.2 1.3-3.5 1.3-3.8-.5-7.4-.5-10.5-1.6-3.1 1.1-6.7 1.1-10.5 1.6-1.3 0-3 0-3.5-1.3-.3-.9.2-1.8 1-2z" fill={fill} />
          <path d="M15.2 31.8c2.4 2.4 12.2 2.4 14.6 0 .5-1.5.2-3 .2-3 0-2.4-2.4-4-2.4-4 5.4-1.5 5.9-10.8-5.1-15.6-11 4.8-10.5 14.1-5.1 15.6 0 0-2.4 1.6-2.4 4 0 0-.3 1.5.2 3z" fill={fill} />
          <circle cx="22.5" cy="7.6" r="2.3" fill={fill} />
          <path d="M17.2 25h10.6M15.6 29.4h13.8" fill="none" stroke={detail} strokeWidth="1.35" />
          <path d="M22.5 15v5.5M19.8 17.7h5.4" fill="none" stroke={detail} strokeWidth="1.5" />
        </g>
      )}

      {type === 'q' && (
        <g stroke={stroke} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="6.8" cy="13.5" r="2.1" fill={fill} />
          <circle cx="14.2" cy="9.5" r="2.1" fill={fill} />
          <circle cx="22.5" cy="8.2" r="2.2" fill={fill} />
          <circle cx="30.8" cy="9.5" r="2.1" fill={fill} />
          <circle cx="38.2" cy="13.5" r="2.1" fill={fill} />
          <path d="M9.5 29.5c7.8-2 18.2-2 26 0l3.2-13.5-8.2 9.5L29.8 12l-7.3 12.2L15.2 12l-.7 13.5-8.2-9.5 3.2 13.5z" fill={fill} />
          <path d="M9.5 29.5c0 2 1.4 2.2 2.4 4.2 1 1.4 1 1.1.5 3.3-1.4 1-1.3 2.6-1.3 2.6h22.8s.1-1.6-1.3-2.6c-.5-2.2-.5-1.9.5-3.3 1-2 2.4-2.2 2.4-4.2-7.8-2-18.2-2-26 0z" fill={fill} />
          <path d="M12.2 32.8c6.2-1.3 14.4-1.3 20.6 0M12.5 36.2c6.2-1 13.8-1 20 0" fill="none" stroke={detail} strokeWidth="1.25" />
          <rect x="10.2" y="37.2" width="24.6" height="3" rx="1.4" fill={fill} />
        </g>
      )}

      {type === 'k' && (
        <g stroke={stroke} strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22.5 11.8V6M19.8 8.3h5.4" fill="none" stroke={isWhite ? stroke : '#e8e4dc'} strokeWidth="2.1" />
          <path d="M22.5 25s4.3-7.3 2.9-10.3c0 0-.9-2.4-2.9-2.4s-2.9 2.4-2.9 2.4c-1.4 3 2.9 10.3 2.9 10.3z" fill={fill} />
          <path d="M12 36.5c5.5 3.3 15.5 3.3 21 0v-6.8s8.8-4.4 5.9-10.4c-3.8-6.4-13.2-3.4-16.4 3.8-3.2-7.2-12.6-10.2-16.4-3.8-2.9 6 5.9 10.4 5.9 10.4v6.8z" fill={fill} />
          <path d="M12 30.2c5.5-2.8 15.5-2.8 21 0M12 33.4c5.5-2.8 15.5-2.8 21 0M12 36.5c5.5-2.8 15.5-2.8 21 0" fill="none" stroke={detail} strokeWidth="1.25" />
          <rect x="10.5" y="37.2" width="24" height="3" rx="1.4" fill={fill} />
        </g>
      )}
    </svg>
  );
}
