import { formatFigurineSan } from '../coach/boardAnalyzer';
import type {
  BoardArrow,
  BotProfile,
  Color,
  MoveFeedback,
  MoveHistoryEntry,
  PositionBookResult,
} from '../types/chess';
import { BotAvatar } from './BotAvatar';
import { ClassificationBadge } from './ClassificationBadge';

interface CoachPanelProps {
  history: MoveHistoryEntry[];
  viewPly: number;
  activeBot: BotProfile;
  playerColor: Color;
  currentOpeningName: string | null;
  accuracy: number | null;
  isAnalyzing: boolean;
  isBotThinking: boolean;
  engineStatus: 'idle' | 'ready' | 'fallback';
  activeFeedback: MoveFeedback | null;
  activeEntry: MoveHistoryEntry | null;
  explorerBook: PositionBookResult;
  explorerTurn: Color;
  gameOverMessage: string | null;
  autoCoach: boolean;
  canTryAlternativeReply: boolean;
  onTryAlternativeReply: () => void;
  onJumpToPly: (ply: number) => void;
  onRetryMove: () => void;
  onUndoPair: () => void;
  onFlipBoard: () => void;
  onNewGame: () => void;
  onShowHint: () => void;
  onHoverArrow: (arrow: BoardArrow | null) => void;
}

export function CoachPanel({
  history,
  viewPly,
  activeBot,
  playerColor,
  currentOpeningName,
  accuracy,
  isAnalyzing,
  isBotThinking,
  engineStatus,
  activeFeedback,
  activeEntry,
  explorerBook,
  explorerTurn,
  gameOverMessage,
  autoCoach,
  canTryAlternativeReply,
  onTryAlternativeReply,
  onJumpToPly,
  onRetryMove,
  onUndoPair,
  onFlipBoard,
  onNewGame,
  onShowHint,
  onHoverArrow,
}: CoachPanelProps) {
  const moveRows: Array<{
    moveNumber: number;
    white?: MoveHistoryEntry;
    black?: MoveHistoryEntry;
  }> = [];

  for (let i = 0; i < history.length; i += 2) {
    moveRows.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: history[i],
      black: history[i + 1],
    });
  }

  // Keep the player's latest analyzed move visible in the Coach card even after the bot replies
  const botReplyEntry =
    activeEntry && !activeEntry.isUserMove && activeEntry.botDecision ? activeEntry : null;

  let coachedEntry: MoveHistoryEntry | null = null;
  if (activeEntry?.isUserMove) {
    coachedEntry = activeEntry;
  } else if (viewPly > 0) {
    for (let i = viewPly - 1; i >= 0; i--) {
      if (history[i].isUserMove && history[i].feedback) {
        coachedEntry = history[i];
        break;
      }
    }
  }

  const coachedFeedback: MoveFeedback | null = coachedEntry?.feedback ?? activeFeedback;
  const activeSideToShow: Color = coachedEntry?.color ?? activeEntry?.color ?? playerColor;
  const showCoachFeedback = Boolean(coachedFeedback && coachedEntry?.isUserMove);

  return (
    <aside className="coach-panel" aria-label="Coach, Gegner-Datenbank und Zugliste">
      {/* Top Opening + Accuracy Header */}
      <div className="panel-header">
        <div className="panel-opening-meta">
          <span className="panel-opening-title">
            {currentOpeningName ?? 'Freies Eröffnungstraining'}
          </span>
          <span className="panel-engine-status">
            {engineStatus === 'ready'
              ? 'Stockfish 19 WASM offline bereit'
              : engineStatus === 'fallback'
              ? 'Schnell-Analyse aktiv'
              : 'Lade Engine…'}
          </span>
        </div>
        {accuracy !== null && (
          <div className="accuracy-chip" title="Deine durchschnittliche Genauigkeit in dieser Partie">
            <span className="accuracy-chip__val">{Math.round(accuracy)}%</span>
            <span className="accuracy-chip__lbl">Genauigkeit</span>
          </div>
        )}
      </div>

      {/* Game Over Banner */}
      {gameOverMessage && (
        <div className="gameover-banner" role="status">
          <strong>{gameOverMessage}</strong>
          <button type="button" className="btn-primary-sm" onClick={onNewGame}>
            Neue Partie
          </button>
        </div>
      )}

      {/* Chess.com-style Coach Review Card */}
      <section className="coach-card" aria-label="Zugbewertung und Coach-Erklärung">
        <div className="coach-card__top">
          <BotAvatar avatarId="coach" size={44} className="coach-avatar" />
          <div className="coach-speech">
            {isAnalyzing ? (
              <p className="coach-status-text">Analysiere deinen Zug mit Stockfish & Datenbank…</p>
            ) : isBotThinking ? (
              <p className="coach-status-text">
                {activeBot.name} ({activeBot.elo} Elo) überlegt eine typische Antwort…
              </p>
            ) : showCoachFeedback && coachedFeedback && coachedEntry ? (
              <>
                <div className="coach-badge-row">
                  <ClassificationBadge
                    classification={coachedFeedback.classification}
                    size="card"
                    showLabel
                  />
                  <span className="coach-move-tag">
                    {Math.ceil(coachedEntry.ply / 2)}.{coachedEntry.color === 'b' ? '..' : ''}{' '}
                    {formatFigurineSan(coachedEntry.san, coachedEntry.color)}
                  </span>
                </div>
                {autoCoach && <p className="coach-why-text">{coachedFeedback.whyText}</p>}
              </>
            ) : botReplyEntry?.botDecision ? (
              <>
                <div className="coach-badge-row">
                  <span className="bot-move-pill">
                    {activeBot.name} ({activeBot.elo} Elo) spielte{' '}
                    <strong>{formatFigurineSan(botReplyEntry.san, botReplyEntry.color)}</strong>
                  </span>
                </div>
                <p className="coach-why-text">{botReplyEntry.botDecision.note}</p>
              </>
            ) : (
              <>
                <div className="coach-badge-row">
                  <span className="coach-welcome-title">Dein Eröffnungs-Coach</span>
                </div>
                <p className="coach-why-text">
                  Spiele deinen nächsten Zug gegen {activeBot.name} ({activeBot.elo} Elo). Ich
                  erkläre dir sofort, warum er gut oder schlecht ist — und was gegen Gegner auf
                  deinem Level wirklich funktioniert.
                </p>
              </>
            )}
          </div>
        </div>

        {/* Compact Bot Reply Banner shown alongside user's move feedback */}
        {showCoachFeedback && botReplyEntry?.botDecision && !isAnalyzing && !isBotThinking && (
          <div className="bot-reply-strip" role="status">
            <BotAvatar avatarId={activeBot.avatarId} size={24} />
            <span className="bot-reply-strip__text">
              <strong>
                {botReplyEntry.botDecision.source === 'replay-game'
                  ? `Originalzug: ${formatFigurineSan(botReplyEntry.san, botReplyEntry.color)}`
                  : `${activeBot.name}: ${formatFigurineSan(botReplyEntry.san, botReplyEntry.color)}`}
              </strong>{' '}
              — {botReplyEntry.botDecision.note}
            </span>
          </div>
        )}

        {/* Tactical notes, personal history & Recommendations */}
        {showCoachFeedback && coachedFeedback && autoCoach && !isAnalyzing && (
          <div className="coach-details">
            {coachedFeedback.tacticalNotes.length > 0 && (
              <ul className="coach-tactical-list">
                {coachedFeedback.tacticalNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            )}

            {coachedFeedback.personalStatHere && coachedFeedback.personalStatHere.length > 0 && (
              <p className="personal-history-line">
                <strong>Deine Bilanz hier:</strong>{' '}
                {coachedFeedback.personalStatHere
                  .slice(0, 3)
                  .map(
                    (s) =>
                      `${formatFigurineSan(s.san, activeSideToShow)} (${s.games}× · ${s.winRate}%)`
                  )
                  .join(' · ')}
              </p>
            )}

            <div className="rec-grid">
              {coachedFeedback.practicalRec && (
                <button
                  type="button"
                  className={`rec-card rec-card--practical ${
                    coachedFeedback.userPlayedBestPractical ? 'rec-card--matched' : ''
                  }`}
                  onMouseEnter={() =>
                    onHoverArrow({
                      from: coachedFeedback.practicalRec!.from,
                      to: coachedFeedback.practicalRec!.to,
                      color: 'practical',
                    })
                  }
                  onMouseLeave={() => onHoverArrow(null)}
                  onFocus={() =>
                    onHoverArrow({
                      from: coachedFeedback.practicalRec!.from,
                      to: coachedFeedback.practicalRec!.to,
                      color: 'practical',
                    })
                  }
                  onBlur={() => onHoverArrow(null)}
                >
                  <span className="rec-card__header">
                    <span className="rec-dot rec-dot--practical" aria-hidden="true" />
                    <span>Gegen {activeBot.elo} Elo besser</span>
                    <span className="rec-win-chip">
                      {Math.round(coachedFeedback.practicalRec.moverWinRate)}% Siege
                    </span>
                  </span>
                  <strong className="rec-card__move">
                    {formatFigurineSan(coachedFeedback.practicalRec.san, activeSideToShow)}
                  </strong>
                  <span className="rec-card__desc">{coachedFeedback.practicalRec.reason}</span>
                </button>
              )}

              {coachedFeedback.theoreticalRec && (
                <button
                  type="button"
                  className={`rec-card rec-card--theoretical ${
                    coachedFeedback.userPlayedBestTheoretical ? 'rec-card--matched' : ''
                  }`}
                  onMouseEnter={() =>
                    onHoverArrow({
                      from: coachedFeedback.theoreticalRec!.from,
                      to: coachedFeedback.theoreticalRec!.to,
                      color: 'theoretical',
                    })
                  }
                  onMouseLeave={() => onHoverArrow(null)}
                  onFocus={() =>
                    onHoverArrow({
                      from: coachedFeedback.theoreticalRec!.from,
                      to: coachedFeedback.theoreticalRec!.to,
                      color: 'theoretical',
                    })
                  }
                  onBlur={() => onHoverArrow(null)}
                >
                  <span className="rec-card__header">
                    <span className="rec-dot rec-dot--theoretical" aria-hidden="true" />
                    <span>Theoretisch am besten</span>
                    <span className="rec-eval-chip">{coachedFeedback.theoreticalRec.evalLabel}</span>
                  </span>
                  <strong className="rec-card__move">
                    {formatFigurineSan(coachedFeedback.theoreticalRec.san, activeSideToShow)}
                  </strong>
                  <span className="rec-card__desc">{coachedFeedback.theoreticalRec.reason}</span>
                </button>
              )}
            </div>

            {coachedFeedback.isPracticalBetterThanEngine && (
              <p className="divergence-note">
                <strong>Praxis ≠ Engine:</strong> Laut Stockfish liegt ein anderer Zug minimal vorn,
                aber auf ~{activeBot.elo} Elo erzielt die Praxis-Empfehlung oft bessere Ergebnisse.
              </p>
            )}

            {coachedFeedback.retryRecommended && (
              <div className="retry-row">
                <button type="button" className="btn-retry" onClick={onRetryMove}>
                  ↺ Zug nochmal probieren
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Mini Explorer: Real Opponent Replies respecting 3-way balance */}
      <section className="mini-explorer" aria-label={`Übliche Züge auf ${activeBot.elo} Elo`}>
        <div className="section-heading-row">
          <h2 className="section-heading">
            Übliche Züge ({explorerTurn === 'w' ? 'Weiß' : 'Schwarz'} · {activeBot.elo} Elo)
          </h2>
          <span className="source-tag" title={explorerBook.sourceLabel}>
            {explorerBook.sourceLabel}
          </span>
        </div>

        {explorerBook.moves.length === 0 ? (
          <p className="empty-inline-text">
            {explorerBook.modeUsed === 'mine_only'
              ? 'Noch keine eigenen Partien in dieser Stellung — schalte auf „Mix“ oder „Allg.“, um die Chess.com-Datenbank hinzuzuziehen.'
              : 'Für diese Stellung liegen noch keine Datenbank-Züge vor — Stockfish übernimmt die Analyse.'}
          </p>
        ) : (
          <ul className="explorer-bars">
            {explorerBook.moves.slice(0, 5).map((mv) => {
              const total = Math.max(1, mv.whiteWins + mv.draws + mv.blackWins);
              const wPct = (mv.whiteWins / total) * 100;
              const dPct = (mv.draws / total) * 100;
              const bPct = (mv.blackWins / total) * 100;
              return (
                <li key={mv.san}>
                  <button
                    type="button"
                    className="explorer-row"
                    onMouseEnter={() =>
                      onHoverArrow({ from: mv.from, to: mv.to, color: 'preview' })
                    }
                    onMouseLeave={() => onHoverArrow(null)}
                    onFocus={() => onHoverArrow({ from: mv.from, to: mv.to, color: 'preview' })}
                    onBlur={() => onHoverArrow(null)}
                  >
                    <span className="explorer-row__san">
                      {formatFigurineSan(mv.san, explorerTurn)}
                    </span>
                    <span className="explorer-row__freq">{mv.frequencyPct.toFixed(0)}%</span>
                    <span
                      className="wdl-bar"
                      aria-label={`Weiß ${Math.round(wPct)}%, Remis ${Math.round(dPct)}%, Schwarz ${Math.round(bPct)}%`}
                    >
                      <span className="wdl-bar__w" style={{ inlineSize: `${wPct}%` }} />
                      <span className="wdl-bar__d" style={{ inlineSize: `${dPct}%` }} />
                      <span className="wdl-bar__b" style={{ inlineSize: `${bPct}%` }} />
                    </span>
                    <span className="explorer-row__win">{Math.round(mv.moverScore)}%</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {canTryAlternativeReply && (
          <button
            type="button"
            className="btn-alt-reply"
            disabled={isBotThinking || isAnalyzing}
            onClick={onTryAlternativeReply}
          >
            ↻ Andere übliche Gegner-Antwort testen
          </button>
        )}
      </section>

      {/* Scrollable Two-Column Move List */}
      <section className="move-list-section" aria-label="Zugliste">
        {moveRows.length === 0 ? (
          <p className="move-list-empty">Noch keine Züge gespielt.</p>
        ) : (
          <ol className="move-table">
            {moveRows.map((row) => (
              <li key={row.moveNumber} className="move-row">
                <span className="move-row__num">{row.moveNumber}.</span>
                {row.white ? (
                  <button
                    type="button"
                    className={`move-cell ${viewPly === row.white.ply ? 'move-cell--active' : ''}`}
                    onClick={() => onJumpToPly(row.white!.ply)}
                  >
                    <span>{formatFigurineSan(row.white.san, 'w')}</span>
                    {row.white.classification && (
                      <ClassificationBadge classification={row.white.classification} size="inline" />
                    )}
                  </button>
                ) : (
                  <span className="move-cell-empty" />
                )}
                {row.black ? (
                  <button
                    type="button"
                    className={`move-cell ${viewPly === row.black.ply ? 'move-cell--active' : ''}`}
                    onClick={() => onJumpToPly(row.black!.ply)}
                  >
                    <span>{formatFigurineSan(row.black.san, 'b')}</span>
                    {row.black.classification && (
                      <ClassificationBadge classification={row.black.classification} size="inline" />
                    )}
                  </button>
                ) : (
                  <span className="move-cell-empty" />
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Bottom Controls Toolbar */}
      <div className="panel-controls" role="toolbar" aria-label="Partie-Steuerung">
        <div className="nav-step-group">
          <button
            type="button"
            className="ctrl-btn"
            aria-label="Zum Anfang"
            disabled={viewPly === 0}
            onClick={() => onJumpToPly(0)}
          >
            |◀
          </button>
          <button
            type="button"
            className="ctrl-btn"
            aria-label="Einen Zug zurück"
            disabled={viewPly === 0}
            onClick={() => onJumpToPly(viewPly - 1)}
          >
            ◀
          </button>
          <button
            type="button"
            className="ctrl-btn"
            aria-label="Einen Zug vor"
            disabled={viewPly >= history.length}
            onClick={() => onJumpToPly(viewPly + 1)}
          >
            ▶
          </button>
          <button
            type="button"
            className="ctrl-btn"
            aria-label="Zum letzten Zug"
            disabled={viewPly >= history.length}
            onClick={() => onJumpToPly(history.length)}
          >
            ▶|
          </button>
        </div>

        <div className="action-btn-group">
          <button
            type="button"
            className="ctrl-btn"
            aria-label="Letzten Zug zurücknehmen"
            title="Zurücknehmen"
            disabled={history.length === 0 || isBotThinking}
            onClick={onUndoPair}
          >
            ↺
          </button>
          <button
            type="button"
            className="ctrl-btn"
            aria-label="Praxis-Tipp anzeigen"
            title="Tipp"
            disabled={isBotThinking}
            onClick={onShowHint}
          >
            💡
          </button>
          <button
            type="button"
            className="ctrl-btn"
            aria-label="Brett drehen"
            title="Brett drehen"
            onClick={onFlipBoard}
          >
            ⇅
          </button>
          <button type="button" className="ctrl-btn ctrl-btn--new" onClick={onNewGame}>
            Neu
          </button>
        </div>
      </div>
    </aside>
  );
}
