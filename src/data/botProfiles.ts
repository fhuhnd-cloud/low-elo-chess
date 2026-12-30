import type { BotProfile, EloBucket } from '../types/chess';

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

export function getBotProfile(elo: EloBucket): BotProfile {
  return BOT_PROFILES.find((b) => b.elo === elo) ?? BOT_PROFILES[2];
}
