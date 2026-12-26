# Baseline

Aktuelle Kennzahlen mit Datum und Befehl. Jede Zahl in README und Doku kommt von hier oder aus dem
Experiment-Log (`experiments/log.csv`). Neue Messung: neue Zeile oben, alte Werte bleiben stehen.

## Lösungsgüte (Kennzahl)

Prozent des Pots, die ein perfekter Gegner im Schnitt gegen die Strategie gewinnt. Kleiner ist besser.
„Mittel“ ist nach der Häufigkeit der Boards gewichtet, mit der das Training sie zieht.

Befehl: `npm run measure` · Stand: 27.12.2026, Commit `bc9a183` (main), Solver-Daten `306aa52208ed`

Alle Werte und der Stand der Solver-Daten sind seit der ersten Messung am 12.12.2026 (Commit `89a9c27`) unverändert,
zwischendurch nachgemessen am 25.12.2026 (Commit `d001d25`).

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
| 27.12.2026, Commit `bc9a183` (main) | 161,7 KB | Stand für v0.1.0. Zwischenwerte: 161,3 KB nach #97 und #98, 161,4 KB nach #107, 162,5 KB nach #108 (Datenexport), 162,6 KB nach #115 (Online-Züge), 161,7 KB nach #116 bis #118 (u. a. Vite 8.4.5, supabase-js 2.121.0, react-router 7.18.8) |
| 25.12.2026, Commit `d001d25` (main) | 161,2 KB | Zwischenwerte aus den PRs vom 22.12.2026: 151,9 KB nach #87 (Vite 8), 160,1 KB nach #88 bis #90 („Warum?“, Lektionen, Fälligkeiten), 160,2 KB nach #92, 161,2 KB nach #93 (Fehlergrenze) |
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

Befehl: `npm test`, Build mit `npm run build` · Windows 11, Node 24.19 · Die Abdeckung gilt für `src/core`, Grenzen: Zeilen und
Funktionen 80 %, Zweige 70 %.

| Stand | Tests | Laufzeit lokal | Zeilen | Zweige | Funktionen | Build |
|---|---|---|---|---|---|---|
| 27.12.2026, Commit `bc9a183` (main) | 223 von 223 grün | 2:14 min (gleichzeitig mit Lint und knip; Evaluator mit 1 Mio. Händen 2:14 min) | 99,82 % | 97,08 % | 99,69 % | 0,9 s |
| 25.12.2026, Commit `d001d25` (main) | 187 von 187 grün | 2:06 min (gleichzeitig mit Lint und Build; Evaluator mit 1 Mio. Händen 2:05 min) | 99,82 % | 96,96 % | 99,68 % | 3,0 s |
| 12.12.2026, Branch `claude/projekt-standard`, mit `test/measure.test.js` | 94 von 94 grün | 53 s bis 1:56 min je nach Last (zwei Läufe; Evaluator mit 1 Mio. Händen macht den Großteil aus) | 99,70 % | 95,43 % | 99,71 % | 5,6 s |

Laufzeit in der CI (GitHub Actions):

| Stand | Wert |
|---|---|
| 25. und 26.12.2026, fünf Läufe auf main (`gh run view <id> --json jobs`) | Job `test` 0:55 bis 1:29 min, Job `build` 11 bis 18 s, Job `lint` 12 bis 19 s |
| 22.12.2026, fünf Läufe auf main (`gh run view <id> --json jobs`) | Job `test` 0:44 bis 1:26 min, Job `build` 9 bis 14 s |
| Oktober 2026 (Befehl unbekannt) | Tests und Build zusammen 1:20 bis 1:40 min |

`src/modes` und `src/web` zählt die Abdeckung nicht mit (#35): 4 804 Zeilen JS und JSX am 27.12.2026
(`git ls-files src/modes src/web | grep -E '\.jsx?$' | xargs wc -l`), 4 809 am 25.12.2026, rund 4 200 am 12.12.2026
(Befehl unbekannt).

## Lint

Befehl: `npm run lint` · Stand: 27.12.2026, Commit `bc9a183` · 0 Fehler, 5 Warnungen (`react-hooks/exhaustive-deps` in
`src/web/ModeHost.jsx` und `src/web/pages/Groups.jsx`), wie am 12.12.2026.

## Sicherheit

| Stand | `npm audit --omit=dev` | `npm audit` gesamt |
|---|---|---|
| 27.12.2026, nach #116 bis #118 (Vite 8.4.5) | 0 | 0 |
| 18.12.2026, nach #60 (Vite 6.4.6, semver 6.3.2) | 0 | 0 |
| 18.12.2026, vor #60 (Vite 5.4.21) | 0 | 3: Vite kritisch (Dev-Server im Netz erlaubt Codeausführung, behoben ab 6.4.6) plus 8 ältere Vite-Meldungen, esbuild mittel, semver mittel |
| 12.12.2026, nach #10 (react-router 7.18.7, Vite 5.4.21) | 0 | 2: Vite hoch (8 Meldungen, nur Dev-Server, behoben erst ab Vite 6.4.4), esbuild mittel |
| 12.12.2026, vorher | 3 hoch (`react-router-dom` und Abhängigkeiten) | 5 (1 mittel, 4 hoch) |

## Laufzeit der Solver

Angaben aus den Commits und PRs der jeweiligen Läufe, 16 Threads; seitdem nicht neu gemessen.

| Befehl | Laufzeit | Stand |
|---|---|---|
| `npm run solve:turn` (600 Iterationen, 60 Spots) | rund 100 min | 11.10.2026, Commit `45b028f` (PR #7) |
| `npm run solve:flop` (1 000 Iterationen, 60 Boards) | 9 min | 10.10.2026, Commit `e97d61e` (PR #6) |
| `npm run solve:preflop`, `solve:hu`, `solve:river` | nicht gemessen | – |

Frühere Angabe in der README: „etwa 1 Stunde, davon Turn ~50 Min.“ (11.10.2026, Commit `719c73d`). Sie entstand, als erst 30 von
60 Turn-Spots fertig waren; der vollständige Lauf dauerte rund 100 Minuten.
