# Roadmap

Einstieg in Ziele, Reihenfolge und Entscheidungen. Die ausführlichen Feature-Beschreibungen stehen weiter in
[`docs/roadmap/`](roadmap/00-uebersicht.md) (01 bis 06, PDFs in `roadmap/pdf/`); dieses Dokument ersetzt sie nicht.
Die Arbeit selbst steht in den GitHub-Issues, geordnet nach Milestones.

## Ziel

Die Pokerschule soll für Poker sein, was chess.com für Schach ist: lernen, trainieren, gegen Menschen spielen, Rating
verfolgen, sich vergleichen. Bewertet wird die Entscheidung, nicht das Glück der Karten.

**Kennzahl:** Lösungsgüte der Solver-Daten je Stufe (Maximum und Median, % des Pots, `npm run measure`), Werte in
[`BASELINE.md`](BASELINE.md). Nebenkennzahl: Startdownload in KB gzip (Grenze 500 KB).

## Stand (12.12.2026)

Fertig: Phase 1, Roadmap 01 (Konten und Sync), 02 (Online-Spiel), 03 (Ranglisten, Gruppen, Wochen-Challenge) im
Code; aus 04 B-01 (60 Flops) und B-03 (Turn-Training). Offen: Inbetriebnahme des Backends, Lernsystem (05), B-04
bis B-07, Plattform (06).

## Milestones

| Milestone | Übersicht | Inhalt | Warum an dieser Stelle |
|---|---|---|---|
| M0 Betrieb & Fundament | #40 | Claude-Review, Branch-Schutz, Sicherheitseinstellungen, RLS-Matrix, Messverfahren, Sicherheitslücken, knip, Lizenz, SECURITY.md, Releases | Jede weitere Arbeit setzt auf Review und Messung auf |
| M1 Lernprodukt (Phase 2) | #41 | C-01 bis C-06, B-04 ganze Hand, D-03 PWA, E2E-Tests (#35), Bundle-/a11y-Check, Fehler-Logging (Spike) | Etappe A: Erst muss das Lernprodukt Einsteiger halten (Gate 2) |
| M2 Inbetriebnahme & Gate 2 | #42 | Supabase live, RLS-Tests gegen echte Instanz, Rechtstexte, Einsteigertest | Laufende Kosten und Rechtsfragen lohnen erst nach Gate 2 |
| M3 Solver & Content | #43 | `K_DIFF.turn`, Modellfehler des Flops, B-05, B-06, B-07 | Mehr Inhalt, sobald die Plattform trägt |
| M4 Plattform & Qualität | #44 | WCAG, Web Worker, CSP und Audit-Schritt, Englisch, Hand-Import | Breite und Robustheit zum Schluss |

Die Reihenfolge folgt den Gates aus [`roadmap/00-uebersicht.md`](roadmap/00-uebersicht.md). Konten, Online-Spiel
und Community sind bereits gebaut, gehen aber erst mit M2 in Betrieb.

## Grundsätze

Kein Echtgeld, keine Hilfe in Echtgeld-Sessions, jede Bewertung nennt Modell und Grenzen, ohne Konto voll nutzbar,
Kernlogik getestet (Abdeckung mindestens 80 % Zeilen und Funktionen, 70 % Zweige), WCAG 2.1 AA, mobil ab 360 px.

## Entscheidungen

Regeln und Schwellen (Einstufung, Rating-Formel, `K_DIFF`, Abdeckungsgrenzen, Grenzen der Lösungsgüte in den
Tests, Annahmeregel) werden nur geändert, nachdem die Änderung hier mit Datum und Grund steht.

| Datum | Entscheidung | Grund |
|---|---|---|
| 27.12.2026 | Preflop-Tisch: zwei Menschen und ein bis vier Bots in derselben Hand, **ohne Bewertung**. Es zählen nur die Chips: keine Einstufung, keine Analyse, kein Einfluss auf Rating, Ranglisten und Fair-Play-Kennzahlen. Die Bots spielen nach festen Regeln, nicht nach dem Solver, und die Oberfläche sagt das. | Mehr als zwei Spieler am Tisch, ohne auf neue Lösungen zu warten. Die Solver-Daten decken preflop nur zwei Spieler ab; eine Einstufung wäre deshalb nicht gedeckt. Bewusste Ausnahme vom Grundsatz, dass jede Entscheidung bewertet wird. Alternativen waren ein gelöster 3er-Tisch und eine Runde aus lauter Zweier-Händen. Entschieden von Daniel. |
| 29.12.2026 | Ganze Hände mit Bots: derselbe Tisch (zwei Menschen, ein bis vier Bots), gesetzt wird auch auf Flop, Turn und River. **Ohne Bewertung** wie am Preflop-Tisch, die Oberfläche sagt das. | Wunsch von Daniel nach einem Modus mit kompletten Händen. Ganze Hände mit mehr als zwei Spielern sind nicht gelöst, eine Einstufung wäre nicht gedeckt; die Ausnahme vom 27.12.2026 gilt deshalb auch hier. Die bewertete ganze Hand gegen den Bot bleibt B-04 (#17). |
| 12.12.2026 | Kennzahl ist die Lösungsgüte je Stufe (Maximum und Median), gemessen mit `npm run measure` aus den vorberechneten Daten. | Lässt sich ohne Nutzerdaten jederzeit reproduzierbar messen und ist das, worauf jede Analyse beruht. Eine Lern-Kennzahl folgt nach Gate 2, wenn es Nutzer gibt. |
| 12.12.2026 | Annahmeregel für Änderungen an Solver oder Bewertung, siehe `EXPERIMENTS.md`. | Vor der ersten Messung festgelegt. |
| 12.12.2026 | ESLint (`npm run lint`) kommt mit #45 in die CI (5 Fehler bereinigt, 5 Warnungen zu Hook-Abhängigkeiten bleiben erlaubt). knip folgt über #11. | knip (`npx knip@5`) meldet ohne Konfiguration 14 Fehlalarme und 25 unbenutzte Exporte; die CI wäre sofort rot. Die Hook-Warnungen zu beheben kann Verhalten ändern und braucht ein eigenes Issue. |
| 12.12.2026 | Node-Version steht in `.nvmrc` (22); CI und Doku lesen sie von dort. | Eine Quelle für Entwicklung und CI. |
| 12.12.2026 | react-router auf 7 statt bei 6.x zu bleiben (#10, ursprünglich Nicht-Ziel). | 6.30.6 behebt nicht alle hohen Meldungen; die übrigen sind erst in 7.18.3 behoben. Der Umstieg braucht keine Codeänderung (nur `BrowserRouter`/`Routes`), kostet 5,3 KB gzip im Startdownload (Werte in `BASELINE.md`). Entschieden von Daniel. |
| 13.12.2026 | Dependabot bündelt nur Minor- und Patch-Updates; jede neue Hauptversion und PGlite kommen als eigener PR (#61). Major-Updates werden nicht ignoriert. | Die Sammel-PRs #57 und #62 mischten fünf Hauptversionssprünge (React 19, Vite 8, ESLint 10, plugin-react 6, PGlite 0.6) und scheiterten schon bei `npm ci`. Einzelne PRs lassen sich prüfen und gezielt verschieben; ganz ignoriert würden Sprünge unbemerkt bleiben. |
| 25.12.2026 | Das Repo bleibt öffentlich und proprietär (#49). `LICENSE` stellt klar, dass die Veröffentlichung durch den Rechteinhaber keine Nutzungslizenz ist. | Alle Rechte bleiben bei Daniel. Ein privates Repo hätte im kostenlosen GitHub-Tarif weder Branch-Schutz noch Secret Scanning. Entschieden von Daniel. |
| 25.12.2026 | Vorschauen auf Vercel laufen ohne Supabase-Variablen, also ohne Konto (#51). | Ungeprüfter Code aus einem PR darf nicht auf echte Daten zugreifen. Ein zweites Supabase-Projekt für Vorschauen lohnt noch nicht. Entschieden von Daniel. |
| 25.12.2026 | `main` ist geschützt: nur per PR, Pflicht-Checks `test` und `build`, keine Ausnahme für Admins (#46). Keine Pflicht-Approvals. | Jeder Merge auf `main` geht sofort in Produktion. Approvals gingen bei einem einzelnen Maintainer nicht. Entschieden von Daniel. |
| 12.12.2026 | M1 (Lernprodukt) vor M2 (Inbetriebnahme). | Gate 2 der Roadmap: erst Einsteiger halten, dann Backend-Kosten. |
| 25.12.2026 | knip läuft im CI-Job `lint` (#11). Tests zählen als Nutzung; geprüft werden auch die Exporte der Einstiegsdateien. | Exporte nur für Tests sind gewollt. Was knip nicht prüft (vor allem die Kopie in `_shared`), steht mit Grund in `DETAILS.md`. |
