# LowElo Chess — Eröffnungstrainer nach Elo

Offline-fähiger Schachtrainer im Chess.com-Stil für Einsteiger und Hobbyspieler (400–1600 Elo). Die App zeigt nach jedem Zug verständlich auf Deutsch, **warum** der Zug gut oder schlecht war, **welcher Zug praktisch gegen Gegner dieses Elos am besten funktioniert** und **welcher theoretisch laut Stockfish am stärksten wäre**.

## Funktionen

- **Echte Chess.com-Daten nach Elo:** Vorab gebündelte Stichprobe aus der öffentlichen **Chess.com PubAPI** (`src/data/chesscom-book.json` mit **3.294 Partien** und **3.200 Positionen** über 400–1600 Elo). Da Chess.com keine öffentliche Opening-Explorer-API anbietet, werden öffentliche Partien nach dem Elo-Bereich des ziehenden Spielers ausgewertet.
- **Offline-Training gegen 7 Bots:** Von *400 · Max* bis *1600 · Clara* — in der Eröffnung mit echten Antwortverteilungen der jeweiligen Elo-Stufe, außerhalb des Buchs mit Elo-kalibrierter Engine-Auswahl.
- **Chess.com-Bewertungssystem:** Alle 11 Klassifikationen (`Brillant !!`, `Stark !`, `Bester Zug`, `Ausgezeichnet`, `Gut`, `Theoriezug`, `Knifflig !?`, `Ungenauigkeit ?!`, `Fehler ?`, `Chance verpasst ✕`, `Grober Fehler ??`) mit Elo-skalierten *Expected Points* und Genauigkeitswert.
- **Direktes Coach-Feedback:** Nach jedem Zug bleiben Bewertung, Erklärung, Praxis-Tipp (Grüner Pfeil), Engine-Bestzug (Blauer Pfeil) und der **„Zug nochmal probieren“**-Button sichtbar — die Bot-Antwort erscheint kompakt darunter.
- **Stockfish 19 WASM offline:** Die Single-Threaded-Lite-Engine (`stockfish-19-lite-single`) läuft komplett im Browser-Web-Worker ohne Server; bei fehlender Worker-/WASM-Unterstützung greift automatisch ein JS-Fallback.
- **Eigener Chess.com-Import (IndexedDB):** Importiere optional deinen eigenen öffentlichen Chess.com-Benutzernamen direkt in der App oder lade weitere Stichproben lokal nach.
- **PWA / Offline-Cache:** Service Worker (`public/sw.js`) nutzt *network-first* für HTML-Navigation und *cache-first* für App-Assets sowie Stockfish WASM (`api.chess.com` bleibt *network-only*).
- **16 kuratierte Eröffnungen & Elo-Vergleichs-Explorer:** Filtere Eröffnungen nach Farbe/Level oder vergleiche im Explorer zwei Elo-Stufen nebeneinander.

## Entwicklung & Skripte

```bash
npm install
npm run dev              # Startet den Vite-Dev-Server (kopiert Stockfish WASM automatisch)
npm test                 # Führt die Vitest-Unit-Tests aus
npm run build            # Typprüfung (tsc -b) + Produktions-Build nach dist/
npm run harvest:chesscom # Aktualisiert src/data/chesscom-book.json über die Chess.com PubAPI
```
