import { CLASSIFICATION_META } from '../coach/moveClassifier';
import type { MoveClassification } from '../types/chess';

interface ClassificationBadgeProps {
  classification: MoveClassification;
  size?: 'board' | 'inline' | 'card';
  showLabel?: boolean;
}

export function ClassificationBadge({
  classification,
  size = 'inline',
  showLabel = false,
}: ClassificationBadgeProps) {
  const meta = CLASSIFICATION_META[classification];

  const renderGlyph = () => {
    if (classification === 'book') {
      return (
        <svg viewBox="0 0 16 16" className="badge-svg" aria-hidden="true">
          <path
            d="M2.5 3.2C4.2 2.4 6.2 2.6 8 3.8c1.8-1.2 3.8-1.4 5.5-.6v9.2c-1.7-.8-3.7-.6-5.5.6-1.8-1.2-3.8-1.4-5.5-.6V3.2z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <path d="M8 3.8v9.2" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    }
    if (classification === 'best') {
      return (
        <svg viewBox="0 0 16 16" className="badge-svg" aria-hidden="true">
          <path
            d="M8 1.9l1.85 3.76 4.15.6-3 2.92.71 4.13L8 11.36l-3.71 1.95.71-4.13-3-2.92 4.15-.6L8 1.9z"
            fill="currentColor"
          />
        </svg>
      );
    }
    if (classification === 'excellent' || classification === 'good') {
      return (
        <svg viewBox="0 0 16 16" className="badge-svg" aria-hidden="true">
          <path
            d="M3.2 8.4l3.1 3.1 6.5-6.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    }
    if (classification === 'miss') {
      return (
        <svg viewBox="0 0 16 16" className="badge-svg" aria-hidden="true">
          <path
            d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    }
    return <span className="badge-symbol-text">{meta.symbol}</span>;
  };

  if (showLabel) {
    return (
      <span
        className={`classification-pill classification-pill--${size}`}
        style={{
          ['--badge-bg' as string]: meta.color,
          ['--badge-fg' as string]: meta.textColor,
        }}
      >
        <span className={`classification-dot classification-dot--${size}`} aria-hidden="true">
          {renderGlyph()}
        </span>
        <span className="classification-label">{meta.label}</span>
      </span>
    );
  }

  return (
    <span
      className={`classification-dot classification-dot--${size}`}
      style={{
        ['--badge-bg' as string]: meta.color,
        ['--badge-fg' as string]: meta.textColor,
      }}
      role="img"
      aria-label={`${meta.label}: ${meta.description}`}
      title={meta.label}
    >
      {renderGlyph()}
    </span>
  );
}
