import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { OPENINGS_CATALOG } from '../data/curatedOpenings';
import type { BoardTheme, Color, OpeningPreset, TrainingStats } from '../types/chess';
import { ChessBoard } from './ChessBoard';

interface OpeningsViewProps {
  theme: BoardTheme;
  trainingStats: TrainingStats;
  onStartOpening: (opening: OpeningPreset) => void;
}

function getPreviewFen(moves: string[]): string {
  const chess = new Chess();
  for (const m of moves) {
    try {
      chess.move(m);
    } catch {
      break;
    }
  }
  return chess.fen();
}

export function OpeningsView({ theme, trainingStats, onStartOpening }: OpeningsViewProps) {
  const [colorFilter, setColorFilter] = useState<'all' | Color>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | OpeningPreset['level']>('all');

  const filtered = useMemo(() => {
    return OPENINGS_CATALOG.filter((o) => {
      if (colorFilter !== 'all' && o.color !== colorFilter) return false;
      if (levelFilter !== 'all' && o.level !== levelFilter) return false;
      return true;
    });
  }, [colorFilter, levelFilter]);

  const levelLabels: Record<OpeningPreset['level'], string> = {
    einsteiger: 'Einsteiger',
    aufbau: 'Aufbau',
    fortgeschritten: 'Fortgeschritten',
  };

  return (
    <section className="page-view" aria-labelledby="openings-heading">
      <div className="page-header">
        <div>
          <h1 id="openings-heading" className="page-title">
            Eröffnungen für dein Level
          </h1>
          <p className="page-subtitle">
            16 praxisnahe Eröffnungen ohne überflüssige Großmeister-Theorie — abgestimmt auf typische
            Gegner zwischen 400 und 1600 Elo.
          </p>
        </div>
      </div>

      <div className="filter-bar" role="region" aria-label="Eröffnungen filtern">
        <div className="filter-group">
          <button
            type="button"
            className={`filter-btn ${colorFilter === 'all' ? 'filter-btn--active' : ''}`}
            onClick={() => setColorFilter('all')}
          >
            Alle ({OPENINGS_CATALOG.length})
          </button>
          <button
            type="button"
            className={`filter-btn ${colorFilter === 'w' ? 'filter-btn--active' : ''}`}
            onClick={() => setColorFilter('w')}
          >
            ♔ Als Weiß
          </button>
          <button
            type="button"
            className={`filter-btn ${colorFilter === 'b' ? 'filter-btn--active' : ''}`}
            onClick={() => setColorFilter('b')}
          >
            ♚ Als Schwarz
          </button>
        </div>

        <div className="filter-group">
          <button
            type="button"
            className={`filter-btn ${levelFilter === 'all' ? 'filter-btn--active' : ''}`}
            onClick={() => setLevelFilter('all')}
          >
            Alle Stufen
          </button>
          <button
            type="button"
            className={`filter-btn ${levelFilter === 'einsteiger' ? 'filter-btn--active' : ''}`}
            onClick={() => setLevelFilter('einsteiger')}
          >
            Einsteiger
          </button>
          <button
            type="button"
            className={`filter-btn ${levelFilter === 'aufbau' ? 'filter-btn--active' : ''}`}
            onClick={() => setLevelFilter('aufbau')}
          >
            Aufbau
          </button>
          <button
            type="button"
            className={`filter-btn ${levelFilter === 'fortgeschritten' ? 'filter-btn--active' : ''}`}
            onClick={() => setLevelFilter('fortgeschritten')}
          >
            Fortgeschritten
          </button>
        </div>
      </div>

      <div className="openings-grid">
        {filtered.map((opening) => {
          const previewFen = getPreviewFen(opening.moves);
          const practiced = trainingStats.practicedOpenings[opening.id] ?? 0;

          return (
            <article key={opening.id} className="opening-card">
              <div className="opening-card__board">
                <ChessBoard
                  fen={previewFen}
                  orientation={opening.color}
                  interactive={false}
                  theme={theme}
                  compact
                  onMove={() => {}}
                />
              </div>

              <div className="opening-card__body">
                <div className="opening-card__meta">
                  <span className="eco-tag">{opening.eco}</span>
                  <span className="level-tag">{levelLabels[opening.level]}</span>
                  <span className="elo-tag">{opening.eloRange} Elo</span>
                  {practiced > 0 && (
                    <span className="practiced-tag">{practiced}× geübt</span>
                  )}
                </div>

                <h2 className="opening-card__title">{opening.name}</h2>
                <p className="opening-card__moves">{opening.moves.join(' ')}</p>
                <p className="opening-card__summary">{opening.summary}</p>
                <p className="opening-card__plan">
                  <strong>Plan:</strong> {opening.keyPlan}
                </p>
                <p className="opening-card__trap">
                  <strong>Low-Elo-Tipp:</strong> {opening.commonLowEloTraps}
                </p>

                <div className="opening-card__actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onStartOpening(opening)}
                  >
                    Jetzt üben ({opening.color === 'w' ? 'Weiß' : 'Schwarz'})
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
