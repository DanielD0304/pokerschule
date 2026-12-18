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

Befehl: `npm run build && npm run measure`

| Stand | Einstieg JS + CSS, gzip | Anlass |
|---|---|---|
| 18.12.2026, Branch `claude/vite-6` | 155,7 KB | Vite 6.4.6, plugin-react 4.7.0 (#60); +1,1 KB, weil das CommonJS-Plugin von Vite 6 React-Module in träge `require`-Hüllen packt |
| 18.12.2026, Commit `3a04a62` (main) | 154,6 KB | Stand vor #60, nach den Dependabot-Updates (u. a. React 19.3) |
| 12.12.2026, Branch `claude/react-router` | 131,9 KB | react-router 7.18.7 (#10) |
| 12.12.2026, Commit `89a9c27` | 126,6 KB | erste Messung |

Details zur ersten Messung (Commit `89a9c27`):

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

| Stand | `npm audit --omit=dev` | `npm audit` gesamt |
|---|---|---|
| 18.12.2026, nach #60 (Vite 6.4.6, semver 6.3.2) | 0 | 0 |
| 18.12.2026, vor #60 (Vite 5.4.21) | 0 | 3: Vite kritisch (Dev-Server im Netz erlaubt Codeausführung, behoben ab 6.4.6) plus 8 ältere Vite-Meldungen, esbuild mittel, semver mittel |
| 12.12.2026, nach #10 (react-router 7.18.7, Vite 5.4.21) | 0 | 2: Vite hoch (8 Meldungen, nur Dev-Server, behoben erst ab Vite 6.4.4), esbuild mittel |
| 12.12.2026, vorher | 3 hoch (`react-router-dom` und Abhängigkeiten) | 5 (1 mittel, 4 hoch) |
