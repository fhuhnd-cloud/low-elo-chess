import React, { useState } from 'react';
import { fetchAdditionalChessComSample, importChessComUserGames } from '../data/chesscomImport';
import {
  countUserBookPositions,
  getMemoryCountsByTimeClass,
  resetToDefaultUmbertoSeed,
} from '../data/indexedDbStore';
import { getChessComBundleMeta } from '../data/openingDatabase';
import type { TrainingStats, UserChessComProfile } from '../types/chess';
import { ELO_BUCKETS } from '../types/chess';

interface ImportViewProps {
  profile: UserChessComProfile | null;
  extraSampleGames: number;
  trainingStats: TrainingStats;
  isOfflineReady: boolean;
  isOnline: boolean;
  onDataChanged: () => Promise<void>;
}

function formatSyncDate(iso?: string): string {
  if (!iso) return 'Noch nie';
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function ImportView({
  profile,
  extraSampleGames,
  trainingStats,
  isOfflineReady,
  isOnline,
  onDataChanged,
}: ImportViewProps) {
  const [username, setUsername] = useState(profile?.username ?? 'Umberto1896');
  const [months, setMonths] = useState(6);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const meta = getChessComBundleMeta();
  const userPosCount = countUserBookPositions('all');
  const countsByTc = getMemoryCountsByTimeClass();

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) {
      setErrorMsg('Du bist aktuell offline. Verbinde dich kurz mit dem Internet, um neue Partien zu importieren.');
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setIsLoading(true);
    try {
      const sameUser = username.trim().toLowerCase() === (profile?.username ?? '').toLowerCase();
      const imported = await importChessComUserGames(
        username,
        months,
        (msg) => setStatusMsg(msg),
        sameUser
      );
      setStatusMsg(
        `${imported.totalGamesImported} Partien von „${imported.username}“ wurden aktualisiert und offline gespeichert.`
      );
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import fehlgeschlagen.');
      setStatusMsg(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLoadMoreSamples = async () => {
    if (!isOnline) {
      setErrorMsg('Für das Laden weiterer Chess.com-Partien wird kurz Internet benötigt.');
      return;
    }
    setErrorMsg(null);
    setStatusMsg(null);
    setIsLoading(true);
    try {
      const res = await fetchAdditionalChessComSample((msg) => setStatusMsg(msg));
      setStatusMsg(
        `${res.gamesAdded} zusätzliche echte Chess.com-Partien von ${res.playersLoaded} Spielern lokal hinzugefügt.`
      );
      await onDataChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Konnte keine weiteren Partien laden.');
      setStatusMsg(null);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetSeed = async () => {
    await resetToDefaultUmbertoSeed();
    setUsername('Umberto1896');
    setStatusMsg('Auf die mitgelieferte Umberto1896-Basisdatenbank zurückgesetzt.');
    setErrorMsg(null);
    await onDataChanged();
  };

  const maxBucketGames = Math.max(
    1,
    ...ELO_BUCKETS.map((b) => meta.gamesByBucket[String(b)] ?? 0)
  );

  const avgAccuracy =
    trainingStats.accuracyHistory.length > 0
      ? Math.round(
          trainingStats.accuracyHistory.reduce((a, b) => a + b, 0) /
            trainingStats.accuracyHistory.length
        )
      : null;

  return (
    <section className="page-view" aria-labelledby="import-heading">
      <div className="page-header">
        <div>
          <h1 id="import-heading" className="page-title">
            Chess.com Sync & Offline-Datenbank
          </h1>
          <p className="page-subtitle">
            Deine Partien von <strong>Umberto1896</strong> und Stockfish 19 WASM liegen bereits
            komplett offline auf deinem Gerät. Sobald du online bist, kannst du jederzeit neue
            Partien nachladen.
          </p>
        </div>
        <span className={`offline-pill ${isOfflineReady ? 'offline-pill--ready' : ''}`}>
          {isOnline ? '● Online · Sync möglich' : isOfflineReady ? '● Offline bereit' : '● Lokal aktiv'}
        </span>
      </div>

      <div className="import-grid">
        {/* Personal Chess.com Account Import */}
        <div className="info-card">
          <h2 className="card-heading">Eigene Partien aktualisieren</h2>
          <p className="card-desc">
            Standardmäßig ist <strong>Umberto1896</strong> hinterlegt (kein Passwort nötig). Letzte
            Synchronisation: <strong>{formatSyncDate(profile?.lastSyncIso)}</strong>.
          </p>

          <form onSubmit={handleImportSubmit} className="import-form">
            <div className="form-field">
              <label htmlFor="chesscom-username" className="setting-label">
                Chess.com-Benutzername
              </label>
              <input
                id="chesscom-username"
                type="text"
                className="text-input"
                placeholder="Umberto1896"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="import-months" className="setting-label">
                Zeitraum
              </label>
              <select
                id="import-months"
                className="setting-select"
                value={months}
                onChange={(e) => setMonths(Number(e.target.value))}
              >
                <option value={2}>Letzte 2 Monate (schnell)</option>
                <option value={6}>Letzte 6 Monate (empfohlen)</option>
                <option value={12}>Letzte 12 Monate</option>
              </select>
            </div>

            <button type="submit" className="btn-primary" disabled={isLoading}>
              {isLoading ? 'Lade Daten…' : '↻ Partien synchronisieren & offline speichern'}
            </button>
          </form>

          {statusMsg && (
            <p className="feedback-banner feedback-banner--ok" role="status">
              {statusMsg}
            </p>
          )}
          {errorMsg && (
            <p className="feedback-banner feedback-banner--err" role="alert">
              {errorMsg}
            </p>
          )}

          {profile && (
            <div className="profile-summary">
              <h3 className="profile-summary__title">
                Aktiv: {profile.username} ({profile.totalGamesImported} ausgewertet)
              </h3>
              <p className="profile-summary__meta">
                Blitz: {profile.blitzRating ?? '—'} · Rapid: {profile.rapidRating ?? '—'} · Bullet:{' '}
                {profile.bulletRating ?? '—'} · Daily: {profile.dailyRating ?? '—'}
              </p>
              <p className="profile-summary__meta">
                Lokal nachspielbar: {countsByTc.all ?? 0} Partien (Blitz: {countsByTc.blitz ?? 0} ·
                Bullet: {countsByTc.bullet ?? 0} · Daily: {countsByTc.daily ?? 0} · Rapid:{' '}
                {countsByTc.rapid ?? 0})
              </p>

              {profile.topOpenings.length > 0 && (
                <ul className="mini-stat-list">
                  {profile.topOpenings.slice(0, 4).map((op) => (
                    <li key={op.name}>
                      <span>{op.name}</span>
                      <span>
                        {op.games}× · {op.winRate}% Siege
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <button type="button" className="btn-ghost-sm" onClick={handleResetSeed}>
                Auf Umberto1896-Basisdaten zurücksetzen
              </button>
            </div>
          )}
        </div>

        {/* Bundled General Database Stats */}
        <div className="info-card">
          <h2 className="card-heading">Allgemeine Chess.com-Datenbank</h2>
          <p className="card-desc">
            Dient im Modus <strong>„Mix“</strong> als Ausgleich für kleine eigene Stichproben, oder
            im Modus <strong>„Allgemein“</strong> als alleinige Vergleichsbasis.
          </p>

          <dl className="kpi-row">
            <div className="kpi-box">
              <dt>Allg. Partien</dt>
              <dd>{(meta.totalGames + extraSampleGames).toLocaleString('de-DE')}</dd>
            </div>
            <div className="kpi-box">
              <dt>Allg. Pos.</dt>
              <dd>{meta.positionCount.toLocaleString('de-DE')}</dd>
            </div>
            <div className="kpi-box">
              <dt>Eigene Pos.</dt>
              <dd>{userPosCount.toLocaleString('de-DE')}</dd>
            </div>
          </dl>

          {meta.gamesByTimeClass && (
            <p className="profile-summary__meta">
              Nach Tempo: Bullet: {(meta.gamesByTimeClass.bullet ?? 0).toLocaleString('de-DE')} ·
              Blitz: {(meta.gamesByTimeClass.blitz ?? 0).toLocaleString('de-DE')} · Rapid:{' '}
              {(meta.gamesByTimeClass.rapid ?? 0).toLocaleString('de-DE')} · Daily:{' '}
              {(meta.gamesByTimeClass.daily ?? 0).toLocaleString('de-DE')}
            </p>
          )}

          <div className="bucket-chart" aria-label="Verteilung der Chess.com-Partien nach Elo">
            {ELO_BUCKETS.map((b) => {
              const count = meta.gamesByBucket[String(b)] ?? 0;
              const widthPct = Math.max(4, Math.round((count / maxBucketGames) * 100));
              return (
                <div key={b} className="bucket-row">
                  <span className="bucket-row__elo">~{b}</span>
                  <span className="bucket-row__track">
                    <span className="bucket-row__fill" style={{ inlineSize: `${widthPct}%` }} />
                  </span>
                  <span className="bucket-row__val">{count}</span>
                </div>
              );
            })}
          </div>

          <div className="card-actions">
            <button
              type="button"
              className="btn-secondary"
              disabled={isLoading}
              onClick={handleLoadMoreSamples}
            >
              Weitere allgemeine Partien laden
            </button>
          </div>
        </div>

        {/* Local Progress Summary */}
        <div className="info-card info-card--wide">
          <h2 className="card-heading">Dein lokaler Trainingsfortschritt</h2>
          <dl className="kpi-row">
            <div className="kpi-box">
              <dt>Trainingspartien</dt>
              <dd>{trainingStats.gamesPlayed}</dd>
            </div>
            <div className="kpi-box">
              <dt>Analysierte Züge</dt>
              <dd>{trainingStats.movesAnalyzed}</dd>
            </div>
            <div className="kpi-box">
              <dt>Ø Genauigkeit</dt>
              <dd>{avgAccuracy !== null ? `${avgAccuracy}%` : '—'}</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
