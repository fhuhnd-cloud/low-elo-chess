import { Chess } from 'chess.js';
import type { BookMoveRaw, EloBucket, OpeningPreset } from '../types/chess';

export function normalizeFen(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

export const OPENINGS_CATALOG: OpeningPreset[] = [
  // --- WEISS (8) ---
  {
    id: 'italian-game',
    eco: 'C50',
    name: 'Italienische Partie',
    color: 'w',
    level: 'einsteiger',
    eloRange: '400–1600',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'],
    summary: 'Der Klassiker für Einsteiger: schnelle Entwicklung, Druck aufs Zentrum und direkter Blick auf das schwache Feld f7.',
    keyPlan: 'Schnell rochieren (O-O), dann mit c3 und d4 das Zentrum übernehmen und die Figuren aktivieren.',
    commonLowEloTraps: 'Auf 400–800 Elo spielen viele Gegner 3... h6 (langsam) oder 3... Nf6 (einlädt zu Ng5). Vermeide voreiliges d3 ohne Plan.',
    moveNotes: {
      e4: 'Besetzt das Zentrum und öffnet Wege für Dame und Läufer.',
      Nf3: 'Entwickelt den Springer ins Zentrum, greift e5 an und bereitet die Rochade vor.',
      Bc4: 'Zielt direkt auf das schwächste schwarze Feld f7 — nur vom König gedeckt.',
    },
  },
  {
    id: 'london-system',
    eco: 'D02',
    name: 'London System',
    color: 'w',
    level: 'einsteiger',
    eloRange: '400–1600',
    moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3'],
    summary: 'Extrem robust und leicht zu lernen: du baust fast gegen alles dieselbe stabile Bauernpyramide auf.',
    keyPlan: 'Mit d4, Bf4, e3, Nf3, c3 und Bd3 eine sichere Festung bilden, danach den Springer über e5 aktivieren.',
    commonLowEloTraps: 'Viele Einsteiger lassen den Läufer auf f4 von ...Bd6 abtauschen — oft ist Bg3 danach sogar gut, weil sich die h-Linie öffnet.',
    moveNotes: {
      d4: 'Besetzt das Zentrum und ist sofort von der Dame gedeckt.',
      Bf4: 'Der Markenzeichen-Zug: entwickelt den Läufer vor dem e3-Zug nach außen.',
      e3: 'Festigt d4 und öffnet den Weg für den Königsläufer nach d3.',
    },
  },
  {
    id: 'vienna-game',
    eco: 'C25',
    name: 'Wiener Partie',
    color: 'w',
    level: 'aufbau',
    eloRange: '600–1600',
    moves: ['e4', 'e5', 'Nc3', 'Nf6', 'Bc4'],
    summary: 'Schützt e4 flexibel und überrascht viele Gegner, die automatisch auf Nf3 warten — perfekt fürs aggressive f4-Spiel.',
    keyPlan: 'Nach ...Nf6 oft mit Bc4 Druck aufbauen oder im Wiener Gambit mit f4 das Zentrum sprengen.',
    commonLowEloTraps: 'Gegen 2... Nf6 3. f4 schlagen viele unter 1200 Elo falsch mit 3... exf4?, wonach e5 den Springer vertreibt.',
    moveNotes: {
      Nc3: 'Deckt e4 sofort und hält sich den Vorstoß f2-f4 offen.',
      Bc4: 'Entwickelt aktiv und bereitet im Zweifel sogar einen Königsangriff vor.',
    },
  },
  {
    id: 'scotch-game',
    eco: 'C45',
    name: 'Schottische Partie',
    color: 'w',
    level: 'aufbau',
    eloRange: '600–1500',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'],
    summary: 'Sofortiger Zentralstoß im 3. Zug! Zwingt Schwarz direkt zu einer konkreten Entscheidung und vermeidet lange Theorie.',
    keyPlan: 'Nach 3... exd4 4. Nxd4 aktives Zentrumsspiel und schnelle Entwicklung von Läufer und Dame.',
    commonLowEloTraps: 'Unter 900 Elo spielen manche 3... d6? statt 3... exd4 — danach gewinnt 4. dxe5 oft schon leichtes Spiel oder Material.',
    moveNotes: {
      d4: 'Greift e5 direkt ein zweites Mal an und öffnet das gesamte Brett.',
    },
  },
  {
    id: 'queens-gambit',
    eco: 'D06',
    name: 'Damengambit',
    color: 'w',
    level: 'aufbau',
    eloRange: '800–1600',
    moves: ['d4', 'd5', 'c4'],
    summary: 'Kein echtes Opfer: Wenn Schwarz c4 nimmt, holt sich Weiß den Bauern meist bequem zurück und beherrscht das Zentrum.',
    keyPlan: 'Mit c4 Druck auf d5 ausüben, dann Nc3, Nf3 und e3/e4 spielen.',
    commonLowEloTraps: 'Nach 2... dxc4 glauben viele Anfänger, den Bauern mit ...b5 behalten zu können — nach a4 und b3 fällt oft sogar der Turm auf a8.',
    moveNotes: {
      c4: 'Bietet den Randbauern an, um den starken schwarzen Zentrumsbauern d5 abzulenken.',
    },
  },
  {
    id: 'four-knights',
    eco: 'C47',
    name: 'Vierspringerspiel',
    color: 'w',
    level: 'einsteiger',
    eloRange: '400–1200',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'],
    summary: 'Folgt den goldenen Eröffnungsregeln in Reinform: Erst Springer entwickeln, dann Läufer, dann rochieren.',
    keyPlan: 'Entspannte Kontrolle über das Zentrum mit Bb5 oder Bc4, gefolgt von O-O und d3/d4.',
    commonLowEloTraps: 'Achte auf die einfache Gabel-Idee 4. Nxe5? — nach 4... Nxe5 5. d4 hat Schwarz hier aber meist bessere Karten; sicherer ist Bb5 oder Bc4.',
    moveNotes: {
      Nc3: 'Entwickelt den zweiten Springer auf sein bestes natürliches Feld.',
    },
  },
  {
    id: 'fried-liver',
    eco: 'C57',
    name: 'Zweispringerspiel (Ng5-Angriff)',
    color: 'w',
    level: 'aufbau',
    eloRange: '500–1300',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'],
    summary: 'Ein klassischer praktischer Angriff auf f7: Schon gegen viele Clubspieler führt ein kleiner Fehlgriff zu großem Vorteil.',
    keyPlan: 'Mit Ng5 und Bc4 doppelt f7 angreifen. Nach 4... d5 5. exd5 ist das Spiel hochdynamisch.',
    commonLowEloTraps: 'Der Hauptgrund für die hohe Gewinnquote unter 1200 Elo ist 4... d5 5. exd5 Nxd5?, worauf 6. Nxf7! (Fried Liver) verheerend einschlägt.',
    moveNotes: {
      Ng5: 'Greift f7 zusammen mit dem Läufer auf c4 an und zwingt Schwarz zu genauer Verteidigung.',
    },
  },
  {
    id: 'anti-wayward-white',
    eco: 'C20',
    name: 'Offenes Spiel: Zentrum & f7-Falle',
    color: 'w',
    level: 'einsteiger',
    eloRange: '400–900',
    moves: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5'],
    summary: 'Lerne den typischsten Einsteiger-Angriff auf Chess.com kennen — sowohl um ihn zu verstehen als auch um ihn sauber zu kontern.',
    keyPlan: 'Echte Entwicklung (Nf3) ist langfristig stärker als Qh5. Nutze diese Variante vor allem als praktischen Vergleich zwischen Engine und Low-Elo-Realität.',
    commonLowEloTraps: 'Gegen 400–600 Elo gewinnt 3. Qh5 erschreckend oft durch 3... Nf6?? 4. Qxf7#. Stärkere Gegner strafen es mit 3... g6! und gewinnen Tempo.',
    moveNotes: {
      Bc4: 'Zielt auf f7, hält aber noch alle ruhigen Entwicklungsoptionen offen.',
      Qh5: 'Typischer Low-Elo-Versuch (Schäfermatt-Drohung). Praktisch riskant, aber lehrreich.',
    },
  },

  // --- SCHWARZ (8) ---
  {
    id: 'caro-kann',
    eco: 'B10',
    name: 'Caro-Kann-Verteidigung',
    color: 'b',
    level: 'einsteiger',
    eloRange: '500–1600',
    moves: ['e4', 'c6', 'd4', 'd5'],
    summary: 'Eine der solidesten Antworten auf 1. e4: du kämpfst sicher ums Zentrum, ohne deinen Damenläufer einzusperren.',
    keyPlan: 'Mit c6 den Vorstoß d5 vorbereiten, dann den Läufer nach f5 oder g4 entwickeln und erst danach ...e6 spielen.',
    commonLowEloTraps: 'Nach 3. e5 (Vorstoßvariante) vergiss nicht ...Bf5, bevor du ...e6 spielst! Sonst sperrst du deinen eigenen Läufer ein.',
    moveNotes: {
      c6: 'Bereitet ...d5 vor, unterstützt von einem Bauern statt von der Dame.',
      d5: 'Stellt das weiße Zentrum sofort infrage.',
    },
  },
  {
    id: 'scandinavian',
    eco: 'B01',
    name: 'Skandinavische Verteidigung',
    color: 'b',
    level: 'einsteiger',
    eloRange: '400–1300',
    moves: ['e4', 'd5', 'exd5', 'Qxd5'],
    summary: 'Einfach, direkt und praktisch: Du holst Weiß sofort aus seinen gewohnten e4-e5-Schemata heraus.',
    keyPlan: 'Nach 2. exd5 Qxd5 3. Nc3 die Dame sicher nach a5 oder d6 zurückziehen und rasch ...Nf6, ...Bf5/g4, ...c6 spielen.',
    commonLowEloTraps: 'Ziehe die Dame nicht wild herum. Auf a5 ist sie sicher, und mit ...c6 hat sie später sogar das Rückzugsfeld c7.',
    moveNotes: {
      d5: 'Zwingt Weiß sofort zum Reagieren und vermeidet komplexe Theorie.',
      Qxd5: 'Nimmt den Bauern zurück; danach nicht nervös werden wegen Nc3.',
    },
  },
  {
    id: 'italian-defense',
    eco: 'C50',
    name: 'Italienisch-Abwehr (Giuoco Piano)',
    color: 'b',
    level: 'einsteiger',
    eloRange: '400–1600',
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'],
    summary: 'Die ruhigste, sauberste Antwort auf die Italienische Partie: gleiche Chancen, klare Entwicklung, keine Tricks nötig.',
    keyPlan: 'Läufer nach c5, Springer nach f6, kurze Rochade — und schon steht dein König sicher.',
    commonLowEloTraps: 'Auf 4. c3 spiele einfach 4... Nf6 und achte darauf, dass dein e5-Bauer nach d4 im Zentrum gedeckt bleibt.',
    moveNotes: {
      e5: 'Kontrolliert das Zentrum spiegelbildlich zu Weiß.',
      Nc6: 'Entwickelt den Springer und deckt gleichzeitig den Bauern auf e5.',
      Bc5: 'Entwickelt aktiv mit Blick auf f2 und bereitet die Rochade vor.',
    },
  },
  {
    id: 'anti-scholars-mate',
    eco: 'C20',
    name: 'Schäfermatt abwehren',
    color: 'b',
    level: 'einsteiger',
    eloRange: '400–1000',
    moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'g6'],
    summary: 'Pflichtprogramm gegen 400–900-Elo-Gegner! Lerne, wie du die frühe Dame ruhig abwehren und mit Tempo bestrafen kannst.',
    keyPlan: 'Zuerst 2... Nc6 (deckt e5!), dann auf 3. Bc4 erst 3... g6 (blockiert das Matt auf f7!) und nach 4. Qf3 schließlich 4... Nf6!',
    commonLowEloTraps: 'Spiele NIEMALS 2... g6?? direkt — das verliert sofort den Turm durch 3. Qxe5+! Erst ...Nc6, dann ...g6!',
    moveNotes: {
      Nc6: 'WICHTIG: Deckt zuerst e5! Erst wenn e5 geschützt ist, darf ...g6 kommen.',
      g6: 'Wehrt die Mattdrohung auf f7 ab und greift die weiße Dame mit Tempo an.',
    },
  },
  {
    id: 'french-defense',
    eco: 'C00',
    name: 'Französische Verteidigung',
    color: 'b',
    level: 'aufbau',
    eloRange: '700–1600',
    moves: ['e4', 'e6', 'd4', 'd5'],
    summary: 'Ein solider Schutzwall mit sofortigem Gegenschlag auf d4 — besonders stark für geduldige Positionsspieler.',
    keyPlan: 'Nach 3. e5 immer mit 3... c5 direkt die weiße Bauernkette an der Basis angreifen!',
    commonLowEloTraps: 'Im Franzosen ist ...c5 der wichtigste Planzug. Spiele nicht passiv, sondern übe Druck auf den Bauern d4 aus.',
    moveNotes: {
      e6: 'Bereitet ...d5 vor und blockiert Angriffe auf f7.',
      d5: 'Kämpft direkt ums Zentrum und greift e4 an.',
    },
  },
  {
    id: 'sicilian-beginner',
    eco: 'B20',
    name: 'Sizilianisch (Einsteiger)',
    color: 'b',
    level: 'fortgeschritten',
    eloRange: '1000–1600',
    moves: ['e4', 'c5', 'Nf3', 'Nc6'],
    summary: 'Die kämpferischste Antwort auf 1. e4: erzeugt asymmetrische Stellungen mit echten Gewinnchancen für Schwarz.',
    keyPlan: 'Das Zentrum von der Seite her bekämpfen (c5 kontrolliert d4), dann schnell mit ...Nc6, ...e6 oder ...g6 entwickeln.',
    commonLowEloTraps: 'Gegen den Bowdler-Angriff (2. Bc4) spiele ruhig 2... e6 und bald ...d5 — der weiße Läufer verliert dort oft Zeit.',
    moveNotes: {
      c5: 'Verhindert ein gemütliches weißes d4-e4-Zentrum und schafft Ungleichgewicht.',
      Nc6: 'Entwickelt flexibel und kontrolliert d4 und e5.',
    },
  },
  {
    id: 'kings-indian-setup',
    eco: 'E60',
    name: 'Königsindischer Aufbau',
    color: 'b',
    level: 'fortgeschritten',
    eloRange: '900–1600',
    moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7'],
    summary: 'Funktioniert ähnlich wie das London System als flexibler Aufbau gegen fast jeden weißen ersten Zug.',
    keyPlan: 'Schnelles Fianchetto mit ...g6, ...Bg7 und ...O-O, dann je nach Stellung mit ...d6 und ...e5 oder ...c5 zurückschlagen.',
    commonLowEloTraps: 'Lass Weiß nicht ohne Gegenwehr alle Bauern nach vorn schieben: sobald der König sicher steht, schlag mit ...e5 oder ...c5 zurück!',
    moveNotes: {
      Nf6: 'Verhindert 2. e4 und bleibt gegen d4 maximal flexibel.',
      g6: 'Bereitet den starken Fianchetto-Läufer auf g7 vor.',
      Bg7: 'Kontrolliert die lange Diagonale h8-a1 und bereitet die Rochade vor.',
    },
  },
  {
    id: 'qgd-solid',
    eco: 'D30',
    name: 'Abgelehntes Damengambit',
    color: 'b',
    level: 'aufbau',
    eloRange: '600–1600',
    moves: ['d4', 'd5', 'c4', 'e6'],
    summary: 'Die klassischste und ruhigste Antwort auf das Damengambit: einfach das Zentrum festhalten und sicher entwickeln.',
    keyPlan: 'Mit ...e6 d5 stabilisieren, dann ...Nf6, ...Be7 und ...O-O. Später mit ...c5 befreien.',
    commonLowEloTraps: 'Pass auf den gefesselten Springer auf f6 nach Bg5 auf — ein ruhiges ...Be7 löst die Fesselung sofort.',
    moveNotes: {
      d5: 'Nimmt sofort Raum im Zentrum ein.',
      e6: 'Deckt d5 dauerhaft mit einem Bauern und öffnet den Weg für ...Be7.',
    },
  },
];

// Curated opening fallback priors (used when real Chess.com DB has < 5 games at a position/Elo)
interface CuratedEntry {
  moves: string[];
  byElo: Partial<Record<EloBucket, BookMoveRaw[]>>;
  note?: string;
}

const CURATED_LINES: CuratedEntry[] = [
  {
    moves: [],
    note: 'Die Startstellung: Besetze mit e4 oder d4 das Zentrum und entwickle bald Springer und Läufer.',
    byElo: {
      400: [
        { m: 'e4', g: 420, w: 205, d: 18, b: 197 },
        { m: 'd4', g: 190, w: 92, d: 10, b: 88 },
        { m: 'e3', g: 55, w: 24, d: 4, b: 27 },
        { m: 'c4', g: 42, w: 20, d: 3, b: 19 },
        { m: 'Nf3', g: 38, w: 19, d: 2, b: 17 },
        { m: 'g3', g: 30, w: 12, d: 2, b: 16 },
      ],
      1000: [
        { m: 'e4', g: 480, w: 240, d: 22, b: 218 },
        { m: 'd4', g: 260, w: 132, d: 16, b: 112 },
        { m: 'Nf3', g: 75, w: 39, d: 5, b: 31 },
        { m: 'c4', g: 60, w: 31, d: 4, b: 25 },
      ],
      1600: [
        { m: 'e4', g: 460, w: 225, d: 32, b: 203 },
        { m: 'd4', g: 310, w: 158, d: 26, b: 126 },
        { m: 'c4', g: 95, w: 49, d: 9, b: 37 },
        { m: 'Nf3', g: 85, w: 43, d: 8, b: 34 },
      ],
    },
  },
  {
    moves: ['e4'],
    note: 'Nach 1. e4 ist 1... e5 auf unterem Elo am häufigsten; Caro-Kann (...c6) und Skandinavisch (...d5) sind praktische Alternativen.',
    byElo: {
      400: [
        { m: 'e5', g: 460, w: 230, d: 20, b: 210 },
        { m: 'd5', g: 130, w: 62, d: 5, b: 63 },
        { m: 'c5', g: 75, w: 39, d: 4, b: 32 },
        { m: 'c6', g: 55, w: 26, d: 3, b: 26 },
        { m: 'e6', g: 50, w: 25, d: 3, b: 22 },
      ],
      1000: [
        { m: 'e5', g: 420, w: 205, d: 22, b: 193 },
        { m: 'c5', g: 165, w: 80, d: 10, b: 75 },
        { m: 'd5', g: 120, w: 58, d: 6, b: 56 },
        { m: 'c6', g: 110, w: 50, d: 8, b: 52 },
        { m: 'e6', g: 95, w: 46, d: 6, b: 43 },
      ],
      1600: [
        { m: 'c5', g: 310, w: 148, d: 26, b: 136 },
        { m: 'e5', g: 260, w: 128, d: 24, b: 108 },
        { m: 'c6', g: 165, w: 77, d: 16, b: 72 },
        { m: 'e6', g: 140, w: 68, d: 14, b: 58 },
        { m: 'd5', g: 90, w: 46, d: 7, b: 37 },
      ],
    },
  },
  {
    moves: ['e4', 'e5'],
    note: 'Klassische Ausgangslage: 2. Nf3 entwickelt am besten. Auf 400–800 Elo sieht man hier sehr oft 2. Qh5 (Schäfermatt-Versuch) und 2. Bc4.',
    byElo: {
      400: [
        { m: 'Nf3', g: 220, w: 112, d: 10, b: 98 },
        { m: 'Qh5', g: 195, w: 114, d: 6, b: 75 },
        { m: 'Bc4', g: 155, w: 82, d: 7, b: 66 },
        { m: 'Nc3', g: 95, w: 49, d: 4, b: 42 },
        { m: 'd4', g: 60, w: 30, d: 3, b: 27 },
      ],
      800: [
        { m: 'Nf3', g: 340, w: 170, d: 18, b: 152 },
        { m: 'Bc4', g: 150, w: 78, d: 8, b: 64 },
        { m: 'Qh5', g: 110, w: 56, d: 4, b: 50 },
        { m: 'Nc3', g: 105, w: 54, d: 6, b: 45 },
      ],
      1400: [
        { m: 'Nf3', g: 460, w: 230, d: 30, b: 200 },
        { m: 'Bc4', g: 95, w: 47, d: 7, b: 41 },
        { m: 'Nc3', g: 85, w: 44, d: 6, b: 35 },
        { m: 'f4', g: 30, w: 15, d: 2, b: 13 },
      ],
    },
  },
  {
    moves: ['e4', 'e5', 'Nf3'],
    note: 'Schwarz muss den e5-Bauern verteidigen — 2... Nc6 ist der natürlichste Weg.',
    byElo: {
      400: [
        { m: 'Nc6', g: 320, w: 156, d: 15, b: 149 },
        { m: 'd6', g: 140, w: 74, d: 6, b: 60 },
        { m: 'f6', g: 85, w: 57, d: 2, b: 26 },
        { m: 'Nf6', g: 65, w: 33, d: 4, b: 28 },
        { m: 'Bc5', g: 45, w: 27, d: 2, b: 16 },
      ],
      1200: [
        { m: 'Nc6', g: 420, w: 206, d: 28, b: 186 },
        { m: 'Nf6', g: 95, w: 47, d: 8, b: 40 },
        { m: 'd6', g: 80, w: 44, d: 5, b: 31 },
      ],
    },
  },
  {
    moves: ['e4', 'e5', 'Qh5'],
    note: 'Ruhe bewahren! 2... Nc6 deckt den e5-Bauern. Niemals sofort 2... g6?? wegen 3. Qxe5+!',
    byElo: {
      400: [
        { m: 'Nc6', g: 200, w: 92, d: 8, b: 100 },
        { m: 'g6', g: 120, w: 86, d: 3, b: 31 },
        { m: 'Nf6', g: 85, w: 54, d: 3, b: 28 },
        { m: 'd6', g: 45, w: 22, d: 2, b: 21 },
      ],
      1000: [
        { m: 'Nc6', g: 340, w: 142, d: 16, b: 182 },
        { m: 'Nf6', g: 35, w: 19, d: 2, b: 14 },
        { m: 'g6', g: 25, w: 18, d: 1, b: 6 },
      ],
    },
  },
  {
    moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4'],
    note: 'Weiß droht 4. Qxf7#! Einziger guter Zug für Schwarz ist 3... g6, der die Dame vertreibt und f7 abschirmt.',
    byElo: {
      400: [
        { m: 'g6', g: 190, w: 82, d: 8, b: 100 },
        { m: 'Nf6', g: 130, w: 112, d: 2, b: 16 },
        { m: 'Bc5', g: 60, w: 52, d: 1, b: 7 },
      ],
      1000: [
        { m: 'g6', g: 360, w: 140, d: 18, b: 202 },
        { m: 'Qe7', g: 45, w: 23, d: 3, b: 19 },
      ],
    },
  },
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'],
    note: 'Italienische Partie! Auf unterem Elo spielen viele Schwarz-Spieler 3... Bc5 oder 3... Nf6; 3... h6 ist zu langsam.',
    byElo: {
      400: [
        { m: 'Bc5', g: 195, w: 96, d: 8, b: 91 },
        { m: 'Nf6', g: 185, w: 102, d: 7, b: 76 },
        { m: 'd6', g: 95, w: 52, d: 4, b: 39 },
        { m: 'h6', g: 75, w: 45, d: 3, b: 27 },
      ],
      1200: [
        { m: 'Bc5', g: 280, w: 136, d: 22, b: 122 },
        { m: 'Nf6', g: 230, w: 115, d: 18, b: 97 },
        { m: 'd6', g: 45, w: 26, d: 3, b: 16 },
      ],
    },
  },
  {
    moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'],
    note: 'Der f7-Angriff! 4... d5 ist praktisch und theoretisch die beste Antwort.',
    byElo: {
      400: [
        { m: 'd5', g: 160, w: 86, d: 5, b: 69 },
        { m: 'h6', g: 90, w: 68, d: 2, b: 20 },
        { m: 'Bc5', g: 55, w: 33, d: 2, b: 20 },
        { m: 'Nh6', g: 35, w: 22, d: 1, b: 12 },
      ],
      1200: [
        { m: 'd5', g: 340, w: 175, d: 20, b: 145 },
        { m: 'Bc5', g: 45, w: 24, d: 3, b: 18 },
      ],
    },
  },
  {
    moves: ['d4'],
    note: 'Nach 1. d4 ist 1... d5 klassisch und stabil; gegen Einsteiger taucht auch 1... e5 (Englund-Gambit) auf.',
    byElo: {
      400: [
        { m: 'd5', g: 360, w: 176, d: 18, b: 166 },
        { m: 'e5', g: 110, w: 58, d: 4, b: 48 },
        { m: 'Nf6', g: 95, w: 46, d: 5, b: 44 },
        { m: 'd6', g: 55, w: 29, d: 3, b: 23 },
      ],
      1200: [
        { m: 'd5', g: 340, w: 168, d: 26, b: 146 },
        { m: 'Nf6', g: 260, w: 128, d: 22, b: 110 },
        { m: 'e6', g: 65, w: 33, d: 5, b: 27 },
      ],
    },
  },
  {
    moves: ['d4', 'd5'],
    note: 'Weiß hat hier die Wahl zwischen dem robusten London System (2. Bf4) und dem klassischen Damengambit (2. c4).',
    byElo: {
      400: [
        { m: 'Bf4', g: 210, w: 114, d: 10, b: 86 },
        { m: 'c4', g: 165, w: 86, d: 8, b: 71 },
        { m: 'Nf3', g: 120, w: 62, d: 6, b: 52 },
        { m: 'e3', g: 95, w: 48, d: 5, b: 42 },
      ],
      1200: [
        { m: 'c4', g: 290, w: 150, d: 22, b: 118 },
        { m: 'Bf4', g: 210, w: 106, d: 16, b: 88 },
        { m: 'Nf3', g: 85, w: 42, d: 7, b: 36 },
      ],
    },
  },
  {
    moves: ['d4', 'd5', 'c4'],
    note: 'Damengambit: ...e6 lehnt solide ab, ...c6 (Slawisch) ist ebenfalls stark. Auf niedrigem Elo wird ...dxc4 oft falsch verteidigt.',
    byElo: {
      400: [
        { m: 'dxc4', g: 205, w: 116, d: 8, b: 81 },
        { m: 'e6', g: 145, w: 72, d: 8, b: 65 },
        { m: 'c6', g: 85, w: 42, d: 5, b: 38 },
        { m: 'Nf6', g: 75, w: 48, d: 3, b: 24 },
      ],
      1200: [
        { m: 'e6', g: 250, w: 124, d: 22, b: 104 },
        { m: 'c6', g: 155, w: 76, d: 14, b: 65 },
        { m: 'dxc4', g: 140, w: 74, d: 10, b: 56 },
      ],
    },
  },
  {
    moves: ['e4', 'c6'],
    note: 'Caro-Kann: Weiß übernimmt fast immer mit 2. d4 das Zentrum.',
    byElo: {
      600: [
        { m: 'd4', g: 310, w: 152, d: 16, b: 142 },
        { m: 'Nc3', g: 95, w: 48, d: 5, b: 42 },
        { m: 'Nf3', g: 90, w: 46, d: 5, b: 39 },
        { m: 'Bc4', g: 80, w: 36, d: 4, b: 40 },
      ],
      1400: [
        { m: 'd4', g: 430, w: 208, d: 34, b: 188 },
        { m: 'Nc3', g: 65, w: 32, d: 5, b: 28 },
        { m: 'Nf3', g: 45, w: 22, d: 4, b: 19 },
      ],
    },
  },
  {
    moves: ['e4', 'd5'],
    note: 'Skandinavisch: 2. exd5 ist klar die stärkste und häufigste Antwort.',
    byElo: {
      400: [
        { m: 'exd5', g: 295, w: 150, d: 12, b: 133 },
        { m: 'e5', g: 85, w: 40, d: 4, b: 41 },
        { m: 'd4', g: 55, w: 27, d: 3, b: 25 },
        { m: 'Nc3', g: 50, w: 24, d: 3, b: 23 },
      ],
      1200: [
        { m: 'exd5', g: 430, w: 222, d: 28, b: 180 },
        { m: 'e5', g: 45, w: 20, d: 3, b: 22 },
      ],
    },
  },
  {
    moves: ['e4', 'e6'],
    note: 'Französisch: Weiß besetzt mit 2. d4 das gesamte Zentrum.',
    byElo: {
      600: [
        { m: 'd4', g: 310, w: 154, d: 16, b: 140 },
        { m: 'Nf3', g: 85, w: 42, d: 5, b: 38 },
        { m: 'Nc3', g: 75, w: 37, d: 4, b: 34 },
      ],
    },
  },
  {
    moves: ['e4', 'c5'],
    note: 'Sizilianisch: 2. Nf3 eröffnet das offene Spiel; auf niedrigem Elo taucht auch 2. Bc4 häufig auf.',
    byElo: {
      600: [
        { m: 'Nf3', g: 210, w: 102, d: 12, b: 96 },
        { m: 'Bc4', g: 130, w: 60, d: 6, b: 64 },
        { m: 'd4', g: 95, w: 46, d: 4, b: 45 },
        { m: 'Nc3', g: 70, w: 35, d: 4, b: 31 },
      ],
      1400: [
        { m: 'Nf3', g: 390, w: 192, d: 28, b: 170 },
        { m: 'Nc3', g: 95, w: 46, d: 8, b: 41 },
        { m: 'c3', g: 70, w: 35, d: 6, b: 29 },
      ],
    },
  },
];

export const CURATED_PRIORS: Record<string, Partial<Record<EloBucket, BookMoveRaw[]>>> = {};
export const POSITION_NOTES: Record<string, string> = {};

function buildCuratedMaps() {
  for (const entry of CURATED_LINES) {
    const chess = new Chess();
    let ok = true;
    for (const san of entry.moves) {
      try {
        chess.move(san);
      } catch {
        ok = false;
        break;
      }
    }
    if (!ok) continue;
    const normFen = normalizeFen(chess.fen());
    CURATED_PRIORS[normFen] = entry.byElo;
    if (entry.note) {
      POSITION_NOTES[normFen] = entry.note;
    }
  }

  // Also add move notes from opening presets into POSITION_NOTES for exact positions
  for (const opening of OPENINGS_CATALOG) {
    const chess = new Chess();
    for (const san of opening.moves) {
      const fenBefore = normalizeFen(chess.fen());
      if (opening.moveNotes?.[san] && !POSITION_NOTES[fenBefore]) {
        POSITION_NOTES[fenBefore] = opening.moveNotes[san];
      }
      try {
        chess.move(san);
      } catch {
        break;
      }
    }
  }
}

buildCuratedMaps();

// Expanded German opening dictionary (~65 lines) for live opening detection
const OPENING_DICTIONARY: Array<{ moves: string[]; eco: string; name: string }> = [
  { eco: 'C57', name: 'Zweispringerspiel — Fried Liver Angriff', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5', 'exd5', 'Nxd5'] },
  { eco: 'C57', name: 'Zweispringerspiel (Ng5-Angriff)', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5'] },
  { eco: 'C55', name: 'Zweispringerspiel', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'] },
  { eco: 'C54', name: 'Italienische Partie — Giuoco Piano', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'] },
  { eco: 'C53', name: 'Italienische Partie — Giuoco Pianissimo', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'd3'] },
  { eco: 'C50', name: 'Italienische Partie', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'] },
  { eco: 'C50', name: 'Italienische Partie — Ungarische Verteidigung', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Be7'] },
  { eco: 'C50', name: 'Italienische Partie', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { eco: 'C65', name: 'Spanische Partie — Berliner Verteidigung', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nf6'] },
  { eco: 'C70', name: 'Spanische Partie — Morphy-Verteidigung', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6'] },
  { eco: 'C60', name: 'Spanische Partie (Ruy Lopez)', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { eco: 'C45', name: 'Schottische Partie', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4'] },
  { eco: 'C44', name: 'Schottische Partie', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'd4'] },
  { eco: 'C49', name: 'Vierspringerspiel — Spanisch', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6', 'Bb5'] },
  { eco: 'C47', name: 'Vierspringerspiel', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3', 'Nf6'] },
  { eco: 'C46', name: 'Dreispringerspiel', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Nc3'] },
  { eco: 'C42', name: 'Russische Verteidigung (Petrow)', moves: ['e4', 'e5', 'Nf3', 'Nf6'] },
  { eco: 'C41', name: 'Philidor-Verteidigung', moves: ['e4', 'e5', 'Nf3', 'd6'] },
  { eco: 'C40', name: 'Damiano-Verteidigung (riskant)', moves: ['e4', 'e5', 'Nf3', 'f6'] },
  { eco: 'C40', name: 'Stafford-Gambit', moves: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'Nc6'] },
  { eco: 'C29', name: 'Wiener Gambit', moves: ['e4', 'e5', 'Nc3', 'Nf6', 'f4'] },
  { eco: 'C28', name: 'Wiener Partie', moves: ['e4', 'e5', 'Nc3', 'Nf6', 'Bc4'] },
  { eco: 'C25', name: 'Wiener Partie', moves: ['e4', 'e5', 'Nc3'] },
  { eco: 'C20', name: 'Schäfermatt-Versuch (Wayward Queen)', moves: ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'g6'] },
  { eco: 'C20', name: 'Schäfermatt-Versuch (Wayward Queen)', moves: ['e4', 'e5', 'Qh5'] },
  { eco: 'C23', name: 'Läuferspiel', moves: ['e4', 'e5', 'Bc4'] },
  { eco: 'C30', name: 'Königsgambit', moves: ['e4', 'e5', 'f4'] },
  { eco: 'C21', name: 'Mittelgambit / Nordisches Gambit', moves: ['e4', 'e5', 'd4'] },
  { eco: 'C44', name: 'Königsspringerspiel', moves: ['e4', 'e5', 'Nf3', 'Nc6'] },
  { eco: 'C40', name: 'Königsspringerspiel', moves: ['e4', 'e5', 'Nf3'] },
  { eco: 'C20', name: 'Offenes Spiel', moves: ['e4', 'e5'] },

  // Semi-open
  { eco: 'B12', name: 'Caro-Kann — Vorstoßvariante', moves: ['e4', 'c6', 'd4', 'd5', 'e5'] },
  { eco: 'B13', name: 'Caro-Kann — Abtauschvariante', moves: ['e4', 'c6', 'd4', 'd5', 'exd5'] },
  { eco: 'B18', name: 'Caro-Kann — Klassische Variante', moves: ['e4', 'c6', 'd4', 'd5', 'Nc3', 'dxe4', 'Nxe4', 'Bf5'] },
  { eco: 'B10', name: 'Caro-Kann-Verteidigung', moves: ['e4', 'c6', 'd4', 'd5'] },
  { eco: 'B10', name: 'Caro-Kann-Verteidigung', moves: ['e4', 'c6'] },
  { eco: 'B01', name: 'Skandinavisch — Qa5-Variante', moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5'] },
  { eco: 'B01', name: 'Skandinavisch — Moderne Variante', moves: ['e4', 'd5', 'exd5', 'Nf6'] },
  { eco: 'B01', name: 'Skandinavische Verteidigung', moves: ['e4', 'd5', 'exd5', 'Qxd5'] },
  { eco: 'B01', name: 'Skandinavische Verteidigung', moves: ['e4', 'd5'] },
  { eco: 'C02', name: 'Französisch — Vorstoßvariante', moves: ['e4', 'e6', 'd4', 'd5', 'e5'] },
  { eco: 'C01', name: 'Französisch — Abtauschvariante', moves: ['e4', 'e6', 'd4', 'd5', 'exd5'] },
  { eco: 'C00', name: 'Französische Verteidigung', moves: ['e4', 'e6', 'd4', 'd5'] },
  { eco: 'C00', name: 'Französische Verteidigung', moves: ['e4', 'e6'] },
  { eco: 'B22', name: 'Sizilianisch — Alapin-Variante', moves: ['e4', 'c5', 'c3'] },
  { eco: 'B23', name: 'Sizilianisch — Geschlossene Variante', moves: ['e4', 'c5', 'Nc3'] },
  { eco: 'B20', name: 'Sizilianisch — Bowdler-Angriff', moves: ['e4', 'c5', 'Bc4'] },
  { eco: 'B30', name: 'Sizilianische Verteidigung', moves: ['e4', 'c5', 'Nf3', 'Nc6'] },
  { eco: 'B27', name: 'Sizilianische Verteidigung', moves: ['e4', 'c5', 'Nf3'] },
  { eco: 'B20', name: 'Sizilianische Verteidigung', moves: ['e4', 'c5'] },
  { eco: 'B07', name: 'Pirc-Verteidigung', moves: ['e4', 'd6', 'd4', 'Nf6'] },
  { eco: 'B07', name: 'Pirc-Verteidigung', moves: ['e4', 'd6'] },
  { eco: 'B06', name: 'Moderne Verteidigung', moves: ['e4', 'g6'] },
  { eco: 'B02', name: 'Aljechin-Verteidigung', moves: ['e4', 'Nf6'] },
  { eco: 'B00', name: 'Königsbauern-Eröffnung', moves: ['e4'] },

  // Closed & Indian
  { eco: 'D02', name: 'London System', moves: ['d4', 'd5', 'Bf4'] },
  { eco: 'D02', name: 'London System', moves: ['d4', 'Nf6', 'Bf4'] },
  { eco: 'D00', name: 'London System / Damenbauernspiel', moves: ['d4', 'd5', 'e3', 'Nf6', 'Bf4'] },
  { eco: 'D30', name: 'Abgelehntes Damengambit', moves: ['d4', 'd5', 'c4', 'e6'] },
  { eco: 'D20', name: 'Angenommenes Damengambit', moves: ['d4', 'd5', 'c4', 'dxc4'] },
  { eco: 'D10', name: 'Slawische Verteidigung', moves: ['d4', 'd5', 'c4', 'c6'] },
  { eco: 'D06', name: 'Damengambit', moves: ['d4', 'd5', 'c4'] },
  { eco: 'D00', name: 'Jobava-London', moves: ['d4', 'd5', 'Nc3', 'Nf6', 'Bf4'] },
  { eco: 'A40', name: 'Englund-Gambit (riskant)', moves: ['d4', 'e5'] },
  { eco: 'E20', name: 'Nimzo-Indische Verteidigung', moves: ['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'] },
  { eco: 'E60', name: 'Königsindische Verteidigung', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7'] },
  { eco: 'E60', name: 'Königsindischer Aufbau', moves: ['d4', 'Nf6', 'c4', 'g6'] },
  { eco: 'A45', name: 'Indisches Spiel', moves: ['d4', 'Nf6'] },
  { eco: 'D00', name: 'Damenbauernspiel', moves: ['d4', 'd5'] },
  { eco: 'A40', name: 'Damenbauern-Eröffnung', moves: ['d4'] },

  // Flank
  { eco: 'A10', name: 'Englische Eröffnung', moves: ['c4'] },
  { eco: 'A04', name: 'Réti-Eröffnung', moves: ['Nf3'] },
  { eco: 'A02', name: 'Bird-Eröffnung', moves: ['f4'] },
  { eco: 'A00', name: 'Königsfianchetto (Benko / Modern)', moves: ['g3'] },
];

export function detectOpeningName(sanHistory: string[]): { eco: string; name: string } | null {
  let best: { eco: string; name: string; len: number } | null = null;
  for (const entry of OPENING_DICTIONARY) {
    if (entry.moves.length > sanHistory.length) continue;
    let matches = true;
    for (let i = 0; i < entry.moves.length; i++) {
      if (sanHistory[i] !== entry.moves[i]) {
        matches = false;
        break;
      }
    }
    if (matches && (!best || entry.moves.length > best.len)) {
      best = { eco: entry.eco, name: entry.name, len: entry.moves.length };
    }
  }
  return best ? { eco: best.eco, name: best.name } : null;
}

export function getOpeningById(id: string): OpeningPreset | undefined {
  return OPENINGS_CATALOG.find((o) => o.id === id);
}
