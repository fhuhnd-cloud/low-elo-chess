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
          {/* Symmetrical centered body sitting flush on base (x=11..34, center=22.5) */}
          <path
            d="M12.5 37C12.5 31.8 17.8 29.8 18.8 24.4C17.2 25.1 15.6 25.7 14 25.8C12.4 25.9 11.4 24.9 11.3 23.6C11.2 22.3 12.1 21 13.4 20.1C15.1 18.9 16.7 16.8 17.7 14.7C18.3 13.5 19.2 12.5 20.2 11.8C19.6 10.6 19.5 9.4 19.8 8.4C21.1 8.8 22.2 9.8 23.1 11.1C29.4 12 33.4 18.1 32.5 37Z"
            fill={fill}
          />
          {/* Subtle mane shading on right side */}
          <path
            d="M25.6 13.4C29.2 16 31.4 21.8 30.8 36.2H32.1C32.9 19.4 29.9 14.4 25.6 13.4Z"
            fill={shade}
            stroke="none"
            opacity="0.58"
          />
          <path d="M23.5 12.3C26.4 13.1 28.9 15.2 30.3 18.3" stroke={highlight} strokeWidth="1.2" fill="none" />
          {/* Eye and nostril */}
          <circle cx="17.8" cy="17.3" r="1.15" fill={detail} stroke="none" />
          <path d="M13.6 22.4C14 22.1 14.5 22 14.9 22.1" stroke={detail} strokeWidth="1.3" fill="none" />
          {/* Centered pedestal base */}
          <rect x="11" y="37" width="23" height="3.2" rx="1.5" fill={fill} />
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
          {/* Exact mirror-symmetrical 5-point crown around x=22.5 */}
          <path
            d="M10.5 29.8L7.5 14.5L13.1 23.6L14.5 11.2L18.7 22.4L22.5 9.8L26.3 22.4L30.5 11.2L31.9 23.6L37.5 14.5L34.5 29.8Z"
            fill={fill}
          />
          <circle cx="7.5" cy="13.0" r="2.0" fill={fill} />
          <circle cx="14.5" cy="9.6" r="2.0" fill={fill} />
          <circle cx="22.5" cy="8.1" r="2.1" fill={fill} />
          <circle cx="30.5" cy="9.6" r="2.0" fill={fill} />
          <circle cx="37.5" cy="13.0" r="2.0" fill={fill} />
          {/* Symmetrical collar and skirt sitting flush on base */}
          <path
            d="M10.5 29.8C18.2 27.6 26.8 27.6 34.5 29.8C34.2 31.8 33.4 33.3 33.4 35.1C33.4 35.9 33.8 36.4 34 37H11C11.2 36.4 11.6 35.9 11.6 35.1C11.6 33.3 10.8 31.8 10.5 29.8Z"
            fill={fill}
          />
          <path d="M12.3 32.8C18.8 31.4 26.2 31.4 32.7 32.8M12.5 35.4C19 34.4 26 34.4 32.5 35.4" fill="none" stroke={detail} strokeWidth="1.2" />
          {/* Subtle right-side shading for depth */}
          <path d="M27.6 29.2C30 29.3 32.2 29.6 33.8 30.2C33.4 32 32.7 33.7 32.8 36.2H28.8C28.8 33.8 28.4 31.3 27.6 29.2Z" fill={shade} stroke="none" opacity="0.45" />
          {/* Centered pedestal base (10.5..34.5, center=22.5) */}
          <rect x="10.5" y="37" width="24" height="3.2" rx="1.5" fill={fill} />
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
