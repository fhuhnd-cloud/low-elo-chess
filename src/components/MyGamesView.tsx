import { useMemo, useState } from 'react';
import { importChessComUserGames } from '../data/chesscomImport';
import { getEloBucketForRating, getTimeControlLabel } from '../data/openingDatabase';
import type {
  Color,
  StoredUserGame,
  TimeClass,
  TimeControlFilter,
  UserChessComProfile,
} from '../types/chess';

interface MyGamesViewProps {
  profile: UserChessComProfile | null;
  games: StoredUserGame[];
  isOnline: boolean;
  onSyncComplete: () => Promise<void>;
  onReplayInteractive: (game: StoredUserGame) => void;
  onViewFullGame: (game: StoredUserGame) => void;
  onPracticeTimeClass: (tc: TimeClass) => void;
}

const TIME_CLASS_ORDER: TimeClass[] = ['blitz', 'rapid', 'bullet', 'daily'];

function formatDateDe(unixSec: number): string {
  if (!unixSec) return '';
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    }).format(new Date(unixSec * 1000));
  } catch {
    return '';
  }
}

export function MyGamesView({
  profile,
  games,
  isOnline,
  onSyncComplete,
  onReplayInteractive,
  onViewFullGame,
  onPracticeTimeClass,
}: MyGamesViewProps) {
  const [tcFilter, setTcFilter] = useState<TimeControlFilter>('all');
  const [colorFilter, setColorFilter] = useState<'all' | Color>('all');
  const [resultFilter, setResultFilter] = useState<'all' | 'loss' | 'win' | 'draw'>('all');
  const [query, setQuery] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [syncErr, setSyncErr] = useState<string | null>(null);

  const countsByTc = useMemo(() => {
    const map: Record<TimeControlFilter, number> = {
      all: games.length,
      blitz: 0,
      rapid: 0,
      bullet: 0,
      daily: 0,
    };
    for (const g of games) {
      map[g.timeClass] = (map[g.timeClass] ?? 0) + 1;
    }
    return map;
  }, [games]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return games.filter((g) => {
      if (tcFilter !== 'all' && g.timeClass !== tcFilter) return false;
      if (colorFilter !== 'all' && g.userColor !== colorFilter) return false;
      if (resultFilter !== 'all' && g.result !== resultFilter) return false;
      if (q) {
        const hay = `${g.opponentName} ${g.openingName} ${g.eco}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [games, tcFilter, colorFilter, resultFilter, query]);

  const handleRefresh = async () => {
    if (!isOnline) {
      setSyncErr('Du bist aktuell offline. Sobald du wieder Internet hast, kannst du neue Partien laden.');
      return;
    }
    setSyncErr(null);
    setSyncMsg(null);
    setSyncing(true);
    try {
      const targetUser = profile?.username || 'Umberto1896';
      const updated = await importChessComUserGames(
        targetUser,
        6,
        (msg) => setSyncMsg(msg),
        true
      );
      setSyncMsg(`${updated.totalGamesImported} Partien von ${updated.username} aktualisiert.`);
      await onSyncComplete();
    } catch (err) {
      setSyncErr(err instanceof Error ? err.message : 'Aktualisierung fehlgeschlagen.');
      setSyncMsg(null);
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section className="page-view" aria-labelledby="mygames-heading">
      <div className="page-header">
        <div>
          <h1 id="mygames-heading" className="page-title">
            Meine Partien ({profile?.username ?? 'Umberto1896'})
          </h1>
          <p className="page-subtitle">
            Spiele deine echten Partien Zug für Zug nach und prüfe mit dem Coach, wo gegen deine
            typischen Gegner bessere Züge möglich gewesen wären.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary-sm"
          disabled={syncing}
          onClick={handleRefresh}
        >
          {syncing ? 'Aktualisiere…' : isOnline ? '↻ Jetzt aktualisieren' : 'Offline gespeichert'}
        </button>
      </div>

      {syncMsg && (
        <p className="feedback-banner feedback-banner--ok" role="status">
          {syncMsg}
        </p>
      )}
      {syncErr && (
        <p className="feedback-banner feedback-banner--err" role="alert">
          {syncErr}
        </p>
      )}

      {/* Time-class rating cards */}
      <div className="rating-cards-grid" role="region" aria-label="Deine Ratings nach Spieldauer">
        {TIME_CLASS_ORDER.map((tc) => {
          const rec = profile?.recordsByTimeClass?.[tc];
          const rating =
            rec?.rating ??
            (tc === 'blitz'
              ? profile?.blitzRating
              : tc === 'rapid'
              ? profile?.rapidRating
              : tc === 'bullet'
              ? profile?.bulletRating
              : profile?.dailyRating);
          const storedCount = countsByTc[tc];
          const targetBucket = rating ? getEloBucketForRating(rating) : 600;

          return (
            <div key={tc} className="rating-card">
              <div className="rating-card__top">
                <span className="rating-card__tc">{getTimeControlLabel(tc)}</span>
                <span className="rating-card__count">{storedCount} gespeichert</span>
              </div>
              <div className="rating-card__elo">{rating ?? '—'}</div>
              {rec ? (
                <p className="rating-card__rec">
                  {rec.win} S · {rec.draw} R · {rec.loss} N
                </p>
              ) : (
                <p className="rating-card__rec">Keine Bilanz geladen</p>
              )}
              <button
                type="button"
                className="btn-ghost-sm rating-card__btn"
                onClick={() => onPracticeTimeClass(tc)}
              >
                Auf ~{targetBucket} Elo üben
              </button>
            </div>
          );
        })}
      </div>

      {/* Filters */}
      <div className="filter-bar mygames-filters" role="region" aria-label="Partien filtern">
        <div className="filter-group">
          {(['all', 'blitz', 'rapid', 'bullet', 'daily'] as TimeControlFilter[]).map((tc) => (
            <button
              key={tc}
              type="button"
              className={`filter-btn ${tcFilter === tc ? 'filter-btn--active' : ''}`}
              onClick={() => setTcFilter(tc)}
            >
              {getTimeControlLabel(tc)} ({countsByTc[tc]})
            </button>
          ))}
        </div>

        <div className="filter-group">
          {([
            ['all', 'Alle Erg.'],
            ['loss', 'Niederlagen'],
            ['win', 'Siege'],
            ['draw', 'Remis'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`filter-btn ${resultFilter === key ? 'filter-btn--active' : ''}`}
              onClick={() => setResultFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="filter-group">
          {([
            ['all', 'Beide'],
            ['w', '♔ Weiß'],
            ['b', '♚ Schwarz'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`filter-btn ${colorFilter === key ? 'filter-btn--active' : ''}`}
              onClick={() => setColorFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <search className="mygames-search">
          <label htmlFor="games-search-input" className="visually-hidden">
            Partien nach Gegner oder Eröffnung durchsuchen
          </label>
          <input
            id="games-search-input"
            type="search"
            className="text-input text-input--sm"
            placeholder="Gegner oder Eröffnung…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </search>
      </div>

      {/* Note if Rapid has 0 recent stored games */}
      {tcFilter === 'rapid' && countsByTc.rapid === 0 && (
        <p className="divergence-note">
          In den letzten 18 Monaten wurden keine neuen Rapid-Partien gefunden. Dein gespeichertes
          Rapid-Rating ({profile?.rapidRating ?? 671}) bleibt aber für das Elo-Training nutzbar.
        </p>
      )}

      {/* Games List */}
      {filtered.length === 0 ? (
        <p className="empty-inline-text">Keine Partien für diese Filterkombination gefunden.</p>
      ) : (
        <ul className="games-list">
          {filtered.slice(0, 60).map((game) => {
            const resultLabel =
              game.result === 'win' ? 'Sieg' : game.result === 'draw' ? 'Remis' : 'Niederlage';
            const resultSymbol = game.result === 'win' ? '+' : game.result === 'draw' ? '½' : '−';
            const fullMoves = Math.ceil(game.moves.length / 2);

            return (
              <li key={game.url} className={`game-row game-row--${game.result}`}>
                <div className="game-row__result" aria-label={resultLabel}>
                  <span className="game-result-symbol">{resultSymbol}</span>
                  <span className="game-result-text">{resultLabel}</span>
                </div>

                <div className="game-row__info">
                  <div className="game-row__players">
                    <span className="game-color-dot" aria-hidden="true">
                      {game.userColor === 'w' ? '♔' : '♚'}
                    </span>
                    <strong>vs. {game.opponentName}</strong>
                    <span className="game-elo-muted">({game.opponentRating})</span>
                    <span className="eco-tag">{getTimeControlLabel(game.timeClass)}</span>
                    <span className="game-meta-muted">
                      {fullMoves} Züge · {formatDateDe(game.endTime)}
                    </span>
                  </div>
                  <div className="game-row__opening">
                    {game.eco ? `${game.eco} · ` : ''}
                    {game.openingName}
                    {game.termination ? ` · ${game.termination}` : ''}
                  </div>
                </div>

                <div className="game-row__actions">
                  <button
                    type="button"
                    className="btn-primary-sm"
                    onClick={() => onReplayInteractive(game)}
                  >
                    Zug für Zug
                  </button>
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() => onViewFullGame(game)}
                  >
                    Ansehen
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
