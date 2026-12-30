interface AvatarProps {
  avatarId: string;
  size?: number;
  className?: string;
}

const AVATAR_PALETTES: Record<string, { bg: string; accent: string; label: string; icon: 'pawn' | 'flame' | 'glasses' | 'rook' | 'bolt' | 'shield' | 'crown' | 'coach' }> = {
  max: { bg: '#4f6d34', accent: '#c9e29c', label: 'Max', icon: 'pawn' },
  lukas: { bg: '#8a5219', accent: '#f7c079', label: 'Lukas', icon: 'flame' },
  maya: { bg: '#2f5e7d', accent: '#a7d6f2', label: 'Maya', icon: 'glasses' },
  tom: { bg: '#5a6e2d', accent: '#d2e59f', label: 'Tom', icon: 'rook' },
  elena: { bg: '#1e6e60', accent: '#8be8d5', label: 'Elena', icon: 'bolt' },
  viktor: { bg: '#745e29', accent: '#f0d793', label: 'Viktor', icon: 'shield' },
  clara: { bg: '#7f3232', accent: '#f5b0ae', label: 'Clara', icon: 'crown' },
  coach: { bg: '#5e8e2e', accent: '#f1f5ea', label: 'Coach', icon: 'coach' },
};

export function BotAvatar({ avatarId, size = 38, className = '' }: AvatarProps) {
  const p = AVATAR_PALETTES[avatarId] ?? AVATAR_PALETTES.coach;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="40" height="40" rx="8" fill={p.bg} />
      <rect x="1.5" y="1.5" width="37" height="37" rx="7" fill="none" stroke={p.accent} strokeOpacity="0.28" strokeWidth="1.5" />

      {p.icon === 'coach' && (
        <g fill="none" stroke={p.accent} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="20" cy="14" r="6" fill={p.accent} stroke="none" />
          <path d="M9.5 33c1.5-6.5 5.2-10 10.5-10s9 3.5 10.5 10" fill={p.accent} stroke="none" />
          <path d="M13 13l7-5 7 5-7 3-7-3z" fill="#262522" stroke="#262522" strokeWidth="1" />
          <path d="M27 13v5" stroke="#f7c631" strokeWidth="1.8" />
        </g>
      )}

      {p.icon === 'pawn' && (
        <g fill={p.accent}>
          <circle cx="20" cy="13.5" r="5.2" />
          <path d="M12.5 31c0-5 3.4-9 7.5-9s7.5 4 7.5 9H12.5z" />
          <rect x="11" y="30" width="18" height="3" rx="1.5" />
        </g>
      )}

      {p.icon === 'flame' && (
        <g fill={p.accent}>
          <path d="M20.5 8c1.5 4.2 6 6.4 6 12.2a6.5 6.5 0 1 1-13 0c0-2.8 1.4-5.4 3.4-7.2-.2 2.2 1 3.3 1.8 3.6C18.5 13 19 10.2 20.5 8z" />
          <path d="M20 26a2.8 2.8 0 0 0 2.8-2.8c0-1.6-1.4-2.7-2.6-4.2-.8 1.4-3 2.5-3 4.2A2.8 2.8 0 0 0 20 26z" fill={p.bg} />
        </g>
      )}

      {p.icon === 'glasses' && (
        <g fill="none" stroke={p.accent} strokeWidth="2.4" strokeLinecap="round">
          <circle cx="14" cy="20" r="5" />
          <circle cx="26" cy="20" r="5" />
          <path d="M19 20h2" />
          <path d="M6.5 19L9 19.5M31 19.5L33.5 19" />
          <path d="M16 28.5c2 1.6 6 1.6 8 0" />
        </g>
      )}

      {p.icon === 'rook' && (
        <g fill={p.accent}>
          <path d="M12 10h3.5v3h3v-3h3v3h3v-3H28v6l-2.5 2.5v9l2.5 2.5v2.5H12V30l2.5-2.5v-9L12 16v-6z" />
        </g>
      )}

      {p.icon === 'bolt' && (
        <path d="M22.5 7L12 22h7.5L17.5 33 28 18h-7.5L22.5 7z" fill={p.accent} />
      )}

      {p.icon === 'shield' && (
        <g fill={p.accent}>
          <path d="M20 8l10 4v8.2c0 6.2-4.2 10.6-10 12.8-5.8-2.2-10-6.6-10-12.8V12l10-4z" />
          <path d="M20 12.5v16" stroke={p.bg} strokeWidth="2" />
          <path d="M14.5 18.5h11" stroke={p.bg} strokeWidth="2" />
        </g>
      )}

      {p.icon === 'crown' && (
        <g fill={p.accent}>
          <path d="M9.5 26L7.5 14l7.5 5.5L20 11l5 8.5L32.5 14l-2 12h-21z" />
          <rect x="9.5" y="28" width="21" height="3.2" rx="1.6" />
        </g>
      )}
    </svg>
  );
}
