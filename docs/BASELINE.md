# Baseline

Aktuelle Kennzahlen mit Datum und Befehl. Jede Zahl in README und Doku kommt von hier oder aus dem
Experiment-Log (`experiments/log.csv`). Neue Messung: neue Zeile oben, alte Werte bleiben stehen.

## Lösungsgüte (Kennzahl)

Prozent des Pots, die ein perfekter Gegner im Schnitt gegen die Strategie gewinnt. Kleiner ist besser.
„Mittel“ ist nach der Häufigkeit der Boards gewichtet, mit der das Training sie zieht.

Befehl: `npm run measure` · Stand: 12.12.2026, Commit `89a9c27` (main), Solver-Daten `306aa52208ed`

| Stufe | Spots | Maximum | Median | Mittel | Grenze im Test |
|---|---|---|---|---|---|
| Flop | 60 | 0,0070 % | 0,0020 % | 0,0022 % | < 0,05 % |
| Turn | 60 | 0,2720 % | 0,1765 % | 0,1727 % | ≤ 0,3 % |
| River | 24 | 0,0740 % | 0,0285 % | 0,0308 % | ≤ 0,1 % |

Preflop (`pf-data.json`, `hu-strat.json`) hat keinen gespeicherten Wert für die Lösungsgüte.

## Startdownload

Befehl: `npm run build && npm run measure` · Stand: 12.12.2026, Commit `89a9c27`

| Größe | Wert | Grenze |
|---|---|---|
| Einstieg JS + CSS, gzip (Stufe 9) | 126,6 KB | 500 KB |
| davon JS roh | 374,6 KB | – |

Frühere Angabe: rund 96 KB (Stand 9.10.2026, `docs/roadmap/00-uebersicht.md`, Befehl unbekannt).

## Tests

Befehl: `npm test` · Stand: 12.12.2026, Windows 11, Node 24.19

| Größe | Wert |
|---|---|
| Tests | 94 von 94 grün (Branch `claude/projekt-standard`, mit `test/measure.test.js`) |
| Laufzeit lokal | 53 s bis 1:56 min je nach Last (zwei Läufe; Evaluator mit 1 Mio. Händen macht den Großteil aus) |
| Laufzeit CI (Tests + Build) | 1:20 bis 1:40 min (GitHub Actions, Oktober 2026) |
| Abdeckung `src/core` Zeilen | 99,70 % (Grenze 80 %) |
| Abdeckung `src/core` Zweige | 95,43 % (Grenze 70 %) |
| Abdeckung `src/core` Funktionen | 99,71 % (Grenze 80 %) |
| Build (`npm run build`) | 5,6 s |

`src/modes` und `src/web` (rund 4 200 Zeilen) sind nicht durch Tests abgedeckt (#35).

## Lint

Befehl: `npm run lint` · Stand: 12.12.2026 · 0 Fehler, 5 Warnungen (`react-hooks/exhaustive-deps` in
`src/web/ModeHost.jsx` und `src/web/pages/Groups.jsx`).

## Sicherheit

Befehl: `npm audit --omit=dev` · Stand: 12.12.2026 · 3 hohe Funde in `react-router-dom` und Abhängigkeiten (#10).
`npm audit` gesamt: 5 (1 mittel, 4 hoch).
