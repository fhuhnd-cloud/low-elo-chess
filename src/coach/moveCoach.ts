import { Chess } from 'chess.js';
import { getCalibratedBotParams } from '../data/botProfiles';
import {
  getEloBucketForRating,
  getMovesForPosition,
  getPersonalMoveStats,
  getPositionNote,
  getPracticalRecommendation,
  isBookMove,
} from '../data/openingDatabase';
import type {
  DatabaseQueryOptions,
  EloBucket,
  EngineAnalysis,
  EngineLine,
  MoveFeedback,
  TheoreticalRecommendation,
} from '../types/chess';
import {
  PIECE_NAMES_ACC_DE,
  PIECE_NAMES_DE,
  PIECE_NAMES_GEN_DE,
  analyzeMoveOnBoard,
  describeMoveIdea,
  formatFigurineSan,
} from './boardAnalyzer';
import { CLASSIFICATION_META, classifyMove, formatEvalLabel } from './moveClassifier';

export interface BuildMoveFeedbackParams {
  fenBefore: string;
  fenAfter: string;
  moveSan: string;
  moveUci: string;
  ply: number;
  opponentElo: EloBucket;
  engineBefore: EngineAnalysis;
  evalAfterCpWhite: number;
  evalAfterMateWhite: number | null;
  refutationLine: EngineLine | null;
  prevMoveWasError?: boolean;
  previousMoverSquares?: string[];
  dbOptions?: DatabaseQueryOptions;
  originalGameMoveSan?: string;
  isOpponentMove?: boolean;
  moverName?: string;
}

export function buildMoveFeedback(params: BuildMoveFeedbackParams): MoveFeedback {
  const before = new Chess(params.fenBefore);
  const mover = before.turn();
  const enemy = mover === 'w' ? 'b' : 'w';
  const sign = mover === 'w' ? 1 : -1;

  const linesBefore = params.engineBefore.lines;
  const bestLine = linesBefore[0] ?? null;
  const secondLine = linesBefore[1] ?? null;

  const cpBeforeWhite = bestLine ? bestLine.cp : params.evalAfterCpWhite;
  const mateBeforeWhite = bestLine ? bestLine.mate : null;

  const cpBeforeForMover = sign * cpBeforeWhite;
  const mateBeforeForMover = mateBeforeWhite !== null ? sign * mateBeforeWhite : null;
  const cpAfterForMover = sign * params.evalAfterCpWhite;
  const mateAfterForMover = params.evalAfterMateWhite !== null ? sign * params.evalAfterMateWhite : null;

  const secondBestCpForMover = secondLine ? sign * secondLine.cp : undefined;
  const secondBestMateForMover = secondLine && secondLine.mate !== null ? sign * secondLine.mate : null;

  const isEngineBest = bestLine ? bestLine.san === params.moveSan || bestLine.uci === params.moveUci : false;
  const isKnownBook = isBookMove(params.fenBefore, params.moveSan, params.ply);

  const insights = analyzeMoveOnBoard(
    params.fenBefore,
    params.moveSan,
    params.ply,
    params.previousMoverSquares ?? []
  );

  const dbOpts = params.dbOptions ?? {};
  const practicalRec = getPracticalRecommendation(
    params.fenBefore,
    params.opponentElo,
    linesBefore,
    dbOpts
  );

  const bookBefore = getMovesForPosition(params.fenBefore, params.opponentElo, dbOpts);
  const playedStat = bookBefore.moves.find((m) => m.san === params.moveSan);

  const personalStatHere = getPersonalMoveStats(params.fenBefore, dbOpts.timeControl ?? 'all');

  const createsDirectThreat = Boolean(
    insights &&
      (insights.forkedTargets.length >= 2 ||
        insights.isAttackingWeakF ||
        (insights.isCheck && insights.isEarlyQueen))
  );

  const cal = getCalibratedBotParams(params.opponentElo, dbOpts.timeControl ?? 'all');
  const effectiveEloBucket = getEloBucketForRating(cal.effectiveElo);

  const { classification, epBefore, epAfter, epLoss } = classifyMove({
    cpBeforeForMover,
    mateBeforeForMover,
    cpAfterForMover,
    mateAfterForMover,
    secondBestCpForMover,
    secondBestMateForMover,
    isEngineBest,
    isKnownBookMove: isKnownBook,
    ply: params.ply,
    playerElo: effectiveEloBucket,
    isSacrifice: insights?.isMaterialSacrifice ?? false,
    prevMoveWasError: params.prevMoveWasError ?? false,
    practicalWinRateAtElo: playedStat?.moverWinRate,
    practicalGamesAtElo: playedStat?.games,
    createsDirectThreat,
  });

  let theoreticalRec: TheoreticalRecommendation | null = null;
  if (bestLine) {
    const evalLabel = formatEvalLabel(bestLine.cp, bestLine.mate);
    theoreticalRec = {
      san: bestLine.san,
      uci: bestLine.uci,
      from: bestLine.from,
      to: bestLine.to,
      cp: bestLine.cp,
      mate: bestLine.mate,
      evalLabel,
      reason: describeMoveIdea(params.fenBefore, bestLine.san, params.ply),
      pvSan: bestLine.pvSan.slice(0, 4),
    };
  }

  const bookAfter = getMovesForPosition(params.fenAfter, params.opponentElo, dbOpts);
  const opponentExpectedReplies = bookAfter.moves.slice(0, 3);

  const openingNote = getPositionNote(params.fenBefore);
  const meta = CLASSIFICATION_META[classification];
  const tacticalNotes: string[] = [];

  const isOpp = Boolean(params.isOpponentMove);
  const actor = params.moverName ?? 'Der Gegner';
  const playedFig = formatFigurineSan(params.moveSan, mover);
  let whyText = '';

  if (isOpp) {
    if (insights?.isCheckmate) {
      whyText = `Schachmatt durch ${actor} mit ${playedFig}.`;
    } else if (classification === 'brilliant') {
      whyText = `Starkes Opfer von ${actor}! Mit ${playedFig} gibt ${actor} Material für klaren Gegenwert und gefährlichen Angriff.`;
    } else if (classification === 'great') {
      whyText = `Präzise gefunden! ${playedFig} war für ${actor} der einzige Zug, um den Vorteil zu halten bzw. die Stellung zu retten.`;
    } else if (classification === 'book') {
      if (insights?.isEarlyQueen) {
        whyText = `Häufiger Praxiszug von ${actor} (${playedFig}), aber ungewöhnlich: Die Dame rückt sehr früh aus — oft lässt sie sich mit Tempo vertreiben.`;
      } else if (openingNote) {
        whyText = `Bekannter Eröffnungszug von ${actor} (${playedFig}): ${openingNote}`;
      } else if (insights?.isCastleKing || insights?.isCastleQueen) {
        whyText = `Solider Theoriezug von ${actor} (${playedFig}): Der König steht sicher und der Turm kommt ins Spiel.`;
      } else if (insights?.isDevelopment) {
        whyText = `Guter Theoriezug von ${actor} (${playedFig}): Entwickelt ${PIECE_NAMES_ACC_DE[insights.piece]} aktiv nach Eröffnungsprinzipien.`;
      } else {
        whyText = `Bekannter Theoriezug von ${actor} (${playedFig}), der in dieser Stellung oft gespielt wird.`;
      }
    } else if (classification === 'tricky') {
      const winTxt = playedStat ? ` (gewinnt ${Math.round(playedStat.moverWinRate)}% auf ${params.opponentElo} Elo)` : '';
      whyText = `Unangenehme Falle! ${playedFig} von ${actor} ist laut Engine nicht perfekt${winTxt}, stellt auf deinem Level aber echte Probleme.`;
      if (params.refutationLine) {
        tacticalNotes.push(
          `So widerlegst du es sauber: ${formatFigurineSan(params.refutationLine.san, enemy)} (${describeMoveIdea(params.fenAfter, params.refutationLine.san, params.ply + 1)}).`
        );
      }
    } else if (classification === 'best' || classification === 'excellent' || classification === 'good') {
      if (insights?.forkedTargets.length && insights.forkedTargets.length >= 2) {
        const names = insights.forkedTargets.slice(0, 2).map((t) => PIECE_NAMES_DE[t.piece]).join(' und ');
        whyText = `${meta.label}! Mit ${playedFig} greift ${actor} gleichzeitig ${names} an (Gabel).`;
      } else if (insights?.isCastleKing || insights?.isCastleQueen) {
        whyText = `${meta.label}! Die Rochade bringt den König von ${actor} in Sicherheit und verbindet die Türme.`;
      } else if (insights?.captured && insights.captured !== 'p') {
        whyText = `${meta.label}! ${actor} gewinnt ${PIECE_NAMES_ACC_DE[insights.captured]} auf ${insights.to}.`;
      } else if (insights?.isDevelopment && insights.isCenterControl) {
        whyText = `${meta.label}! Der ${PIECE_NAMES_DE[insights.piece]} von ${actor} entwickelt sich direkt ins Zentrum.`;
      } else if (insights?.isDevelopment) {
        whyText = `${meta.label}! Saubere Entwicklung ${PIECE_NAMES_GEN_DE[insights.piece]} von ${actor} auf ${insights.to}.`;
      } else if (insights?.isCenterControl) {
        whyText = `${meta.label}! ${playedFig} sichert ${actor} wichtige Kontrolle im Zentrum.`;
      } else {
        whyText = `${meta.label}! ${playedFig} ist ein solider Zug von ${actor} und hält die Stellung gut zusammen.`;
      }
    } else if (classification === 'miss') {
      const bestFig = bestLine ? formatFigurineSan(bestLine.san, mover) : '';
      whyText = `Chance von ${actor} verpasst! Mit ${bestFig} hätte ${actor} deinen vorherigen Fehler deutlich stärker ausnutzen können.`;
      if (bestLine) {
        tacticalNotes.push(`Verpasste Gegner-Idee: ${describeMoveIdea(params.fenBefore, bestLine.san, params.ply)}`);
      }
    } else {
      const allowedMate =
        params.evalAfterMateWhite !== null && sign * params.evalAfterMateWhite < 0
          ? Math.abs(params.evalAfterMateWhite)
          : null;

      if (allowedMate !== null) {
        whyText = `${meta.label}! Nach ${playedFig} von ${actor} droht ein erzwungenes Matt in ${allowedMate} ${allowedMate === 1 ? 'Zug' : 'Zügen'} für dich.`;
      } else if (insights?.hangingMovedPiece) {
        const h = insights.hangingMovedPiece;
        const art = h.piece === 'q' ? 'Die' : 'Der';
        const reason = h.isUndefended ? 'steht dort ungedeckt' : 'kann günstig geschlagen werden';
        whyText = `${meta.label}! ${art} ${PIECE_NAMES_DE[h.piece]} von ${actor} auf ${h.square} ${reason}.`;
      } else if (insights && insights.hangingOwnPieces.length > 0 && classification !== 'inaccuracy') {
        const h = insights.hangingOwnPieces[0];
        const art = h.piece === 'q' ? 'die' : 'der';
        whyText = `${meta.label}! Nach ${playedFig} bleibt ${art} ${PIECE_NAMES_DE[h.piece]} von ${actor} auf ${h.square} angreifbar.`;
      } else if (insights?.isEarlyQueen) {
        whyText = `${meta.label}! ${actor} zieht die Dame sehr früh — du kannst sie leicht mit Tempo angreifen und dabei Figuren entwickeln.`;
      } else if (insights?.isKnightOnRim) {
        whyText = `${meta.label}! „Ein Springer am Rand bringt Kummer und Schand“ — der Springer von ${actor} steht hier passiv.`;
      } else if (insights?.isMovingSamePieceAgain && params.ply <= 8) {
        whyText = `${meta.label}! ${actor} zieht dieselbe Figur in der Eröffnung erneut statt neue Figuren zu entwickeln.`;
      } else if (params.refutationLine) {
        whyText = `${meta.label}! ${playedFig} von ${actor} schwächt die Stellung — mit ${formatFigurineSan(params.refutationLine.san, enemy)} kannst du die Initiative übernehmen.`;
      } else {
        whyText = `${meta.label}! ${playedFig} von ${actor} gibt unnötig Vorteil ab.`;
      }

      if (params.refutationLine) {
        const refFig = formatFigurineSan(params.refutationLine.san, enemy);
        tacticalNotes.push(`So kannst du bestrafen: ${refFig} (${describeMoveIdea(params.fenAfter, params.refutationLine.san, params.ply + 1)})`);
      }
    }
  } else if (insights?.isCheckmate) {
    whyText = `Schachmatt mit ${playedFig}! Du gewinnst die Partie sofort.`;
  } else if (classification === 'brilliant') {
    whyText = `Starke Idee! Mit ${playedFig} opferst du Material, aber die Berechnung zeigt klaren Gegenwert und starken Angriff.`;
  } else if (classification === 'great') {
    whyText = `Genau gefunden! ${playedFig} war der einzige Zug, der deinen Vorteil festhält bzw. die Stellung rettet.`;
  } else if (classification === 'book') {
    if (insights?.isEarlyQueen) {
      whyText = `Häufiger Praxiszug (${playedFig}), aber ungewöhnlich: Die Dame rückt sehr früh aus — achte darauf, dass dein Gegner sie nicht mit Tempo vertreibt.`;
    } else if (openingNote) {
      whyText = `Bekannter Eröffnungszug (${playedFig}): ${openingNote}`;
    } else if (insights?.isCastleKing || insights?.isCastleQueen) {
      whyText = `Solider Theoriezug (${playedFig}): Dein König steht jetzt sicher und der Turm kommt ins Spiel.`;
    } else if (insights?.isDevelopment) {
      whyText = `Guter Theoriezug (${playedFig}): Entwickelt ${PIECE_NAMES_ACC_DE[insights.piece]} aktiv und folgt den Eröffnungsprinzipien.`;
    } else {
      whyText = `Bekannter Theoriezug (${playedFig}), der in dieser Stellung oft gespielt wird.`;
    }
  } else if (classification === 'tricky') {
    const winTxt = playedStat ? ` (gewinnt ${Math.round(playedStat.moverWinRate)}% auf ${params.opponentElo} Elo)` : '';
    whyText = `Praktisch unangenehm! ${playedFig} ist laut Engine nicht perfekt${winTxt}, stellt Gegner auf deinem Level aber vor echte Probleme.`;
    if (params.refutationLine) {
      tacticalNotes.push(
        `Achtung gegen stärkere Gegner: Mit ${formatFigurineSan(params.refutationLine.san, enemy)} lässt sich die Idee sauber abwehren.`
      );
    }
  } else if (classification === 'best' || classification === 'excellent' || classification === 'good') {
    if (insights?.forkedTargets.length && insights.forkedTargets.length >= 2) {
      const names = insights.forkedTargets.slice(0, 2).map((t) => PIECE_NAMES_DE[t.piece]).join(' und ');
      whyText = `${meta.label}! Mit ${playedFig} greifst du gleichzeitig ${names} an (Gabel).`;
    } else if (insights?.isCastleKing || insights?.isCastleQueen) {
      whyText = `${meta.label}! Die Rochade bringt deinen König aus dem Zentrum in Sicherheit und verbindet die Türme.`;
    } else if (insights?.captured && insights.captured !== 'p') {
      whyText = `${meta.label}! Du gewinnst ${PIECE_NAMES_ACC_DE[insights.captured]} auf ${insights.to}.`;
    } else if (insights?.isDevelopment && insights.isCenterControl) {
      whyText = `${meta.label}! Dein ${PIECE_NAMES_DE[insights.piece]} entwickelt sich direkt ins Zentrum.`;
    } else if (insights?.isDevelopment) {
      whyText = `${meta.label}! Saubere Entwicklung ${PIECE_NAMES_GEN_DE[insights.piece]} auf ${insights.to}.`;
    } else if (insights?.isCenterControl) {
      whyText = `${meta.label}! ${playedFig} sichert dir wichtige Kontrolle im Zentrum.`;
    } else {
      whyText = `${meta.label}! ${playedFig} ist ein solider Zug und hält deine Stellung gut zusammen.`;
    }
  } else if (classification === 'miss') {
    const bestFig = bestLine ? formatFigurineSan(bestLine.san, mover) : '';
    whyText = `Chance verpasst! Dein Gegner hatte zuvor einen Fehler gemacht — mit ${bestFig} hättest du dir einen klaren Vorteil sichern können.`;
    if (bestLine) {
      tacticalNotes.push(`Verpasste Idee: ${describeMoveIdea(params.fenBefore, bestLine.san, params.ply)}`);
    }
  } else {
    const allowedMate =
      params.evalAfterMateWhite !== null && sign * params.evalAfterMateWhite < 0
        ? Math.abs(params.evalAfterMateWhite)
        : null;

    if (allowedMate !== null) {
      whyText = `${meta.label}! Nach ${playedFig} droht ein erzwungenes Matt in ${allowedMate} ${allowedMate === 1 ? 'Zug' : 'Zügen'}.`;
    } else if (insights?.hangingMovedPiece) {
      const h = insights.hangingMovedPiece;
      const poss = h.piece === 'q' ? 'deine' : 'dein';
      const reason = h.isUndefended ? 'steht dort ungedeckt' : 'kann günstig geschlagen werden';
      whyText = `${meta.label}! ${poss === 'deine' ? 'Deine' : 'Dein'} ${PIECE_NAMES_DE[h.piece]} auf ${h.square} ${reason}.`;
    } else if (insights && insights.hangingOwnPieces.length > 0 && classification !== 'inaccuracy') {
      const h = insights.hangingOwnPieces[0];
      const poss = h.piece === 'q' ? 'deine' : 'dein';
      whyText = `${meta.label}! Nach ${playedFig} bleibt ${poss} ${PIECE_NAMES_DE[h.piece]} auf ${h.square} angreifbar.`;
    } else if (insights?.isEarlyQueen) {
      whyText = `${meta.label}! Die Dame zieht schon sehr früh — der Gegner kann sie leicht mit Tempo angreifen und dabei Figuren entwickeln.`;
    } else if (insights?.isKnightOnRim) {
      whyText = `${meta.label}! „Ein Springer am Rand bringt Kummer und Schand“ — im Zentrum wirkt er deutlich stärker.`;
    } else if (insights?.isMovingSamePieceAgain && params.ply <= 8) {
      whyText = `${meta.label}! Du ziehst dieselbe Figur in der Eröffnung erneut, statt neue Figuren ins Spiel zu bringen.`;
    } else if (params.refutationLine) {
      whyText = `${meta.label}! ${playedFig} schwächt deine Stellung — nach ${formatFigurineSan(params.refutationLine.san, enemy)} übernimmt dein Gegner die Initiative.`;
    } else {
      whyText = `${meta.label}! ${playedFig} verliert unnötig Vorteil gegenüber einfacheren Entwicklungszügen.`;
    }

    if (params.refutationLine) {
      const refFig = formatFigurineSan(params.refutationLine.san, enemy);
      tacticalNotes.push(`Typische Strafe: ${refFig} (${describeMoveIdea(params.fenAfter, params.refutationLine.san, params.ply + 1)})`);
    }
  }

  // Note comparison against the original move in Replay Mode
  if (params.originalGameMoveSan) {
    const origFig = formatFigurineSan(params.originalGameMoveSan, mover);
    if (params.originalGameMoveSan === params.moveSan) {
      tacticalNotes.unshift(`Originalpartie: Genau wie damals gespielt (${origFig}).`);
    } else {
      tacticalNotes.unshift(`Originalpartie: Damals hast du hier ${origFig} gespielt — jetzt testest du ${playedFig}.`);
    }
  }

  const userPlayedBestPractical = practicalRec ? practicalRec.san === params.moveSan : false;
  const userPlayedBestTheoretical = bestLine ? bestLine.san === params.moveSan : false;

  if (insights?.isKnightOnRim && !whyText.includes('Rand')) {
    tacticalNotes.push('Tipp: Springer gehören möglichst nach c3/f3 bzw. c6/f6.');
  }
  if (insights?.isEarlyQueen && !whyText.includes('Dame')) {
    tacticalNotes.push('Tipp: Entwickle meist erst Leichtfiguren (Springer/Läufer), bevor die Dame ausrückt.');
  }

  const isPracticalBetterThanEngine = Boolean(
    practicalRec &&
      theoreticalRec &&
      practicalRec.san !== theoreticalRec.san &&
      practicalRec.moverWinRate >= 52 &&
      (practicalRec.diffFromEngineCp === undefined || practicalRec.diffFromEngineCp >= -85)
  );

  const retryRecommended =
    !isOpp && (classification === 'blunder' || classification === 'mistake' || classification === 'miss');

  return {
    classification,
    epLoss,
    epBefore,
    epAfter,
    evalBeforeCp: cpBeforeWhite,
    evalAfterCp: params.evalAfterCpWhite,
    evalBeforeMate: mateBeforeWhite,
    evalAfterMate: params.evalAfterMateWhite,
    whyText,
    tacticalNotes,
    practicalRec,
    theoreticalRec,
    opponentExpectedReplies,
    isPracticalBetterThanEngine,
    userPlayedBestPractical,
    userPlayedBestTheoretical,
    retryRecommended,
    openingNote,
    personalStatHere: !isOpp && personalStatHere.length > 0 ? personalStatHere : undefined,
    originalGameMoveSan: params.originalGameMoveSan,
  };
}
