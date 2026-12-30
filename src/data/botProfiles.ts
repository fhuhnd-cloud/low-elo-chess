import type { BotProfile, EloBucket, TimeControlFilter } from '../types/chess';

export const BOT_PROFILES: BotProfile[] = [
  {
    elo: 400,
    name: 'Max',
    title: 'Neugieriger Einsteiger',
    tagline: 'Kennt die Regeln, zieht oft früh die Dame und lässt ab und zu eine Figur ungedeckt stehen.',
    avatarId: 'max',
    accentColor: '#81b64c',
    acplTarget: 260,
    blunderRate: 0.34,
  },
  {
    elo: 600,
    name: 'Lukas',
    title: 'Schäfermatt-Fan',
    tagline: 'Versucht gern schnelle Angriffe auf f7/f2 und vergisst dabei manchmal die Entwicklung.',
    avatarId: 'lukas',
    accentColor: '#e6912c',
    acplTarget: 195,
    blunderRate: 0.25,
  },
  {
    elo: 800,
    name: 'Maya',
    title: 'Solide Hobbyspielerin',
    tagline: 'Rochiert schon meist rechtzeitig, reagiert aber empfindlich auf einfache Gabeln und Fesselungen.',
    avatarId: 'maya',
    accentColor: '#5fa4d4',
    acplTarget: 145,
    blunderRate: 0.18,
  },
  {
    elo: 1000,
    name: 'Tom',
    title: 'Vereins-Anfänger',
    tagline: 'Spielt klassische Zentrumszüge und bestraft grobe Einsteller sofort, übersieht aber 2-Zug-Taktiken.',
    avatarId: 'tom',
    accentColor: '#96bc4b',
    acplTarget: 105,
    blunderRate: 0.12,
  },
  {
    elo: 1200,
    name: 'Elena',
    title: 'Taktik-Jägerin',
    tagline: 'Kennt solide Hauptvarianten der ersten 4–5 Züge und sucht aktiv nach kleinen Fallen.',
    avatarId: 'elena',
    accentColor: '#26c2a3',
    acplTarget: 78,
    blunderRate: 0.08,
  },
  {
    elo: 1400,
    name: 'Viktor',
    title: 'Struktur-Denker',
    tagline: 'Hält seine Figuren sauber gedeckt, kennt gute Eröffnungsprinzipien und spielt geduldig.',
    avatarId: 'viktor',
    accentColor: '#c9a34e',
    acplTarget: 56,
    blunderRate: 0.05,
  },
  {
    elo: 1600,
    name: 'Clara',
    title: 'Turnierspielerin',
    tagline: 'Spielt präzise Hauptvarianten aus der Chess.com-Datenbank und nutzt Ungenauigkeiten konsequent aus.',
    avatarId: 'clara',
    accentColor: '#e06666',
    acplTarget: 38,
    blunderRate: 0.025,
  },
];

export interface TimeControlBotCalibration {
  timeControl: TimeControlFilter;
  effectiveElo: number;
  acplTarget: number;
  blunderRate: number;
  sharpnessBias: number; // Bonus weight for forcing checks/captures when close to best
  bookExponent: number; // Controls concentration vs variety in opening book
  engineDepth: number;
  preventObviousDailyBlunder: boolean;
  riskProfileLabel: string;
  shortSummary: string;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function getBotProfile(elo: EloBucket): BotProfile {
  return BOT_PROFILES.find((b) => b.elo === elo) ?? BOT_PROFILES[2];
}

/**
 * Calibrates bot playing strength, blunder frequency, search depth, and opening risk profile
 * for the selected Chess.com time control:
 * - Bullet: stronger pool per rating (+150 Effektiv-Elo), sharper intuitive moves, higher time-trouble blunder rate
 * - Blitz: baseline Live reference
 * - Rapid: calmer, slightly fewer blunders
 * - Daily: softer pool (-200 Effektiv-Elo), but far fewer 1-move blunders & willing to play planned risky sidelines
 */
export function getCalibratedBotParams(
  elo: EloBucket,
  timeControl: TimeControlFilter = 'blitz'
): TimeControlBotCalibration {
  const bot = getBotProfile(elo);

  if (timeControl === 'bullet') {
    const effectiveElo = clamp(elo + 150, 400, 1800);
    return {
      timeControl,
      effectiveElo,
      acplTarget: Math.round(bot.acplTarget * 0.85),
      blunderRate: clamp(bot.blunderRate * 1.28, 0.03, 0.45),
      sharpnessBias: 0.25,
      bookExponent: 0.9,
      engineDepth: 8,
      preventObviousDailyBlunder: false,
      riskProfileLabel: `Bullet · ~${effectiveElo} Effektiv · scharf & zeitknapp`,
      shortSummary:
        'Stärkerer Pool (+150 Effektiv-Elo), schnelle scharfe Züge, aber höhere Zeitnot-Patzerquote.',
    };
  }

  if (timeControl === 'rapid') {
    const effectiveElo = clamp(elo - 40, 400, 1800);
    return {
      timeControl,
      effectiveElo,
      acplTarget: Math.round(bot.acplTarget * 1.02),
      blunderRate: clamp(bot.blunderRate * 0.8, 0.02, 0.35),
      sharpnessBias: 0.0,
      bookExponent: 0.85,
      engineDepth: 10,
      preventObviousDailyBlunder: false,
      riskProfileLabel: `Rapid · ~${effectiveElo} Effektiv · ruhig & solide`,
      shortSummary: 'Ruhigeres Spiel mit weniger Flüchtigkeitsfehlern als im Blitz/Bullet.',
    };
  }

  if (timeControl === 'daily') {
    const effectiveElo = clamp(elo - 200, 400, 1800);
    return {
      timeControl,
      effectiveElo,
      acplTarget: Math.round(bot.acplTarget * 1.22),
      blunderRate: clamp(bot.blunderRate * 0.65, 0.015, 0.28),
      sharpnessBias: 0.22,
      bookExponent: 0.72,
      engineDepth: 11,
      preventObviousDailyBlunder: true,
      riskProfileLabel: `Daily · ~${effectiveElo} Effektiv · geplant & mutig`,
      shortSummary:
        'Weicherer Pool (−200 Effektiv-Elo), aber kaum 1-Zug-Patzer und mutigere geplante Varianten.',
    };
  }

  // 'blitz' and 'all' use balanced Live baseline
  return {
    timeControl,
    effectiveElo: elo,
    acplTarget: bot.acplTarget,
    blunderRate: bot.blunderRate,
    sharpnessBias: 0.1,
    bookExponent: 0.85,
    engineDepth: 9,
    preventObviousDailyBlunder: false,
    riskProfileLabel:
      timeControl === 'all'
        ? `Alle Tempi · ~${elo} Effektiv`
        : `Blitz · ~${elo} Effektiv · ausgewogen`,
    shortSummary: 'Ausgewogene Live-Spielstärke mit typischen taktischen Chancen.',
  };
}
