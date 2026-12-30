import { formatEvalLabel } from '../coach/moveClassifier';
import type { Color } from '../types/chess';

interface EvalBarProps {
  cpWhite: number;
  mateWhite: number | null;
  orientation: Color;
}

export function EvalBar({ cpWhite, mateWhite, orientation }: EvalBarProps) {
  let whitePct = 50;
  if (mateWhite !== null) {
    whitePct = mateWhite > 0 ? 100 : 0;
  } else {
    // Smooth sigmoid mapping +-7 pawns nicely across bar
    const clamped = Math.max(-1000, Math.min(1000, cpWhite));
    whitePct = 50 + 50 * Math.tanh(clamped / 360);
  }

  const label = formatEvalLabel(cpWhite, mateWhite);
  const bottomPct = orientation === 'w' ? whitePct : 100 - whitePct;
  const bottomIsWhite = orientation === 'w';
  const showLabelAtBottom = bottomPct >= 50;

  return (
    <div
      className={`eval-bar ${bottomIsWhite ? 'eval-bar--white-bottom' : 'eval-bar--black-bottom'}`}
      role="meter"
      aria-label={`Stellungsbewertung: ${label}`}
      aria-valuemin={-10}
      aria-valuemax={10}
      aria-valuenow={Math.round(Math.max(-10, Math.min(10, cpWhite / 100)) * 10) / 10}
    >
      <div
        className={`eval-bar__fill ${bottomIsWhite ? 'eval-bar__fill--white' : 'eval-bar__fill--black'}`}
        style={{ blockSize: `${bottomPct}%` }}
      />
      <span
        className={`eval-bar__label ${
          showLabelAtBottom ? 'eval-bar__label--bottom' : 'eval-bar__label--top'
        } ${
          (showLabelAtBottom && bottomIsWhite) || (!showLabelAtBottom && !bottomIsWhite)
            ? 'eval-bar__label--on-light'
            : 'eval-bar__label--on-dark'
        }`}
      >
        {label}
      </span>
    </div>
  );
}
