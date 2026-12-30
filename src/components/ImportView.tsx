import React, { useState } from 'react';
import { fetchAdditionalChessComSample, importChessComUserGames } from '../data/chesscomImport';
import {
  clearUserBookData,
  countUserBookPositions,
} from '../data/indexedDbStore';
import { getChessComBundleMeta } from '../data/openingDatabase';
import type { TrainingStats, UserChessComProfile } from '../types/chess';
import { ELO_BUCKETS } from '../types/chess';

interface ImportViewProps {
  profile: UserChessComProfile | null;
  extraSampleGames: number;
  trainingStats: TrainingStats;
  isOfflineReady: boolean;
  onDataChanged: () => Promise<void>;
}

export function ImportView({
  profile,
  extraSampleGames,
  trainingStats,
  isOfflineReady,
  onDataChanged,
}: ImportViewProps) {
  const [username, setUsername] = useState(profile?.username ?? '');
  const [months, setMonths] = useState(3);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const meta = getChessComBundleMeta();
  const userPosCount = countUserBookPositions();

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setIsLoading(true);
    try {
      const imported = await importChessComUserGames(username, months, (msg) => setStatusMsg(msg));
      setStatusMsg(
        `${imported.totalGamesImported} Partien von „${imported.username}“ wurden lokal gespeichert und sind ab sofort offline verfügbar.`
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

  const handleClearData = async () => {
    await clearUserBookData();
    setStatusMsg('Eigene importierte Partien wurden gelöscht. Die mitgelieferte Chess.com-Datenbank bleibt aktiv.');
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
            Chess.com Datenbank & Offline-Import
          </h1>
          <p className="page-subtitle">
            Alle Daten und Stockfish 19 WASM laufen direkt auf deinem Gerät. Optional kannst du
            deine eigenen Chess.com-Partien importieren, um gezielt gegen die Antworten deiner
            echten Gegner zu trainieren.
          </p>
        </div>
        <span className={`offline-pill ${isOfflineReady ? 'offline-pill--ready' : ''}`}>
          {isOfflineReady ? '● Offline bereit' : '○ Basis-Cache aktiv'}
        </span>
      </div>

      <div className="import-grid">
        {/* Bundled Database Stats */}
        <div className="info-card">
          <h2 className="card-heading">Gebündelte Chess.com-Datenbank</h2>
          <p className="card-desc">
            Aus der öffentlichen Chess.com PubAPI extrahiert und fest in der App gespeichert —
            funktioniert sofort ohne Internetverbindung.
          </p>

          <dl className="kpi-row">
            <div className="kpi-box">
              <dt>Partien</dt>
              <dd>{(meta.totalGames + extraSampleGames).toLocaleString('de-DE')}</dd>
            </div>
            <div className="kpi-box">
              <dt>Positionen</dt>
              <dd>{meta.positionCount.toLocaleString('de-DE')}</dd>
            </div>
            <div className="kpi-box">
              <dt>Eigene Pos.</dt>
              <dd>{userPosCount.toLocaleString('de-DE')}</dd>
            </div>
          </dl>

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
              Weitere Chess.com-Partien laden
            </button>
          </div>
        </div>

        {/* Personal Chess.com Account Import */}
        <div className="info-card">
          <h2 className="card-heading">Eigene Chess.com-Partien importieren</h2>
          <p className="card-desc">
            Gib deinen öffentlichen Chess.com-Benutzernamen ein (kein Passwort nötig). Deine
            letzten Monate werden ausgewertet und lokal in IndexedDB gespeichert.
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
                placeholder="z. B. hikaru oder dein Name"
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
                <option value={1}>Letzter Monat</option>
                <option value={3}>Letzte 3 Monate (empfohlen)</option>
                <option value={6}>Letzte 6 Monate</option>
              </select>
            </div>

            <button type="submit" className="btn-primary" disabled={isLoading}>
              {isLoading ? 'Lade Daten…' : 'Partien importieren & offline speichern'}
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
                Synchronisiert: {profile.username} ({profile.totalGamesImported} Partien)
              </h3>
              <p className="profile-summary__meta">
                Siege: {profile.winCount} · Remis: {profile.drawCount} · Niederlagen: {profile.lossCount}
                {profile.rapidRating ? ` · Rapid: ${profile.rapidRating}` : ''}
                {profile.blitzRating ? ` · Blitz: ${profile.blitzRating}` : ''}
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

              <button
                type="button"
                className="btn-ghost-sm"
                onClick={handleClearData}
              >
                Importierte Daten löschen
              </button>
            </div>
          )}
        </div>

        {/* Local Progress Summary */}
        <div className="info-card info-card--wide">
          <h2 className="card-heading">Dein lokaler Trainingsfortschritt</h2>
          <dl className="kpi-row">
            <div className="kpi-box">
              <dt>Partien</dt>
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
