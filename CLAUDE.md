# Arbeitsregeln für Claude in diesem Repo

## Worum es geht

Pokerschule ist eine Lernplattform für No-Limit Texas Hold'em im Stil von chess.com: spielen gegen Bots und
Menschen, trainieren, lernen, und jede Entscheidung wird gegen einen Solver bewertet, nicht nach Glück. Kennzahl ist
die **Lösungsgüte** der vorberechneten Solver-Daten: so viel Prozent des Pots gewinnt ein perfekter Gegner im Schnitt
gegen die Strategie, je Stufe (Flop, Turn, River) als Maximum und Median, gemessen mit `npm run measure`. Kleiner ist
besser; eine Änderung darf keine Stufe verschlechtern. Nebenkennzahl ist der Startdownload (KB gzip, Grenze 500 KB).
Ziele und Reihenfolge stehen in `docs/ROADMAP.md`, das Messverfahren in `docs/EXPERIMENTS.md`, die aktuellen Werte
in `docs/BASELINE.md`.

## Was als Nächstes dran ist

Die Arbeit steht in den GitHub-Issues, geordnet nach Milestones M0 bis M4. Je Milestone gibt es ein Übersichts-Issue
(Label `tracking`) mit der Reihenfolge als Checkliste: #40 (M0), #41 (M1), #42 (M2), #43 (M3), #44 (M4).

```bash
gh issue list --milestone "M0 Betrieb & Fundament" --state open
gh issue view 40 --json title,body,comments
```

Ohne andere Ansage von Daniel: frühester Milestone mit offenen Issues, darin das oberste offene Issue aus dem
Übersichts-Issue. Issues mit `needs:human` brauchen Daniel (Konto, Schlüssel, Entscheidung): vorbereiten, was geht,
dann fragen.

## Ablauf je Issue

Der allgemeine Ablauf von der Vorprüfung bis zum Abschlussbericht steht in `.claude/skills/issue/SKILL.md` (in Claude Code:
`/issue 17`, mehrere nacheinander: `/issue serie`). Die Schritte hier ergänzen ihn und haben Vorrang.

1. Issue ganz lesen, die genannten Dateien ansehen. Stimmt der Befund noch? Die Zahlen stammen vom 12.12.2026.
2. Branch `claude/<thema>` von `main`.
3. Umsetzen, Tests dazu. `npm test` muss grün sein (Abdeckungsgrenzen inklusive), `npm run lint`, `npm run knip` und
   `npm run build` auch.
4. Wenn sich die Kennzahl ändern kann (Solver, Bewertung, Rating): vorher und nachher messen nach
   `docs/EXPERIMENTS.md` und in `docs/experiments/log.csv` eintragen, auch bei negativem Ergebnis.
5. Doku nachziehen (`docs/DETAILS.md`, bei Kennzahlen `docs/BASELINE.md`, bei Entscheidungen `docs/ROADMAP.md`,
   README bei sichtbaren Änderungen). Nach Änderungen an `src/core` oder `public/data`: `npm run functions:sync`.
6. PR gegen `main` mit `Closes #N` nach `.github/pull_request_template.md`, Messwerte in die Beschreibung. Bei
   UI-Änderungen kommt der Link zum Preview-Deploy in den PR (Vercel kommentiert ihn im PR); Vorschauen laufen ohne Konto und liegen hinter dem Vercel-Login. Daniel mergt.
   `main` ist geschützt (Ruleset „main schützen“, seit 25.12.2026): nur per PR, Pflicht-Checks `test` und `build`, kein
   Force-Push, kein Löschen, ohne Ausnahme für Admins. Einzelheiten: `docs/DETAILS.md`, „Hosting und GitHub“.
7. Neue Funde als eigenes Issue mit Milestone und Labels anlegen und im Übersichts-Issue einreihen, nicht nebenbei
   miterledigen.
8. Übersichts-Issue erst abhaken, wenn der PR gemergt und das Issue geschlossen ist. Ist die Sitzung dann schon zu Ende,
   holt es der nächste Durchlauf vor Schritt 1 nach.

Commit-Nachrichten: `add:`, `fix:`, `perf:`, `test:`, `docs:` und ein deutscher Satz.

## Feste Regeln

1. **Keine Secrets ins Repo.** Supabase-Schlüssel, Tokens und `.env` bleiben draußen; nur `.env.example` mit leeren
   Werten. Schlüssel kommen in Vercel/Netlify bzw. GitHub-Secrets.
2. **Supabase-Migrationen nur additiv und mit Rückweg.** Neue Datei in `supabase/migrations/` mit neuem Zeitstempel,
   bestehende Migrationen nie ändern. Spalten und Tabellen nicht löschen oder umbenennen, ohne Daniel zu fragen; jede
   Migration nennt im Kopf, wie man sie zurücknimmt. Jede neue Tabelle hat Row Level Security und Tests
   (`test/database.test.js`, `supabase/tests/`). Nichts an Produktionsdaten ohne Rückfrage.
3. **Datenschutz darf nicht schlechter werden.** Datenexport und Konto löschen (`delete_account()`) erfassen jede neue
   Tabelle; das öffentliche Profil zeigt nur, was der Nutzer per Opt-in freigibt. Die App bleibt ohne Konto voll
   nutzbar. Keine Tracker, kein Fehlerprotokoll ohne Einwilligung.
4. **Vorberechnete Solver-Daten** (`public/data/`, Kopie in `supabase/functions/_shared/data/`) werden nur mit den
   dokumentierten `npm run solve:*`-Befehlen erzeugt, nie von Hand editiert. Eine Änderung daran braucht eine Messung
   (`npm run measure` vorher und nachher, Eintrag im Log).
5. **Die Analyse zeigt immer Modell und Grenzen.** Keine Aussage in App, Lektion oder „Warum?“-Text, die der Solver
   nicht deckt. Erklärtexte folgen festen Regeln aus den Zahlen, keine freie Textgenerierung.
6. **Regeln und Schwellen nicht nach dem Ergebnis ändern.** Das gilt für die Einstufung „Bester Zug“ bis „Patzer“
   (`grade()` in `src/core/rating.js`), die Rating-Formel und `K_DIFF`, die Abdeckungsgrenzen in `package.json`
   (80/80/70), die Grenzen der Lösungsgüte in `test/solver-data.test.js` und die Annahmeregel. Wer eine davon ändern
   will, schreibt das vorher mit Datum und Grund in `docs/ROADMAP.md` unter „Entscheidungen“.
7. **Zahlen in README und Doku** haben Datum und Befehl oder kommen aus `docs/BASELINE.md` bzw. dem Experiment-Log.
8. **Ergebnisse ehrlich berichten.** Eine Änderung, die die Kennzahl nicht verbessert, wird so eingetragen; rote
   Tests oder übersprungene Schritte stehen im PR.
9. **Grundsätze des Produkts:** kein Echtgeld, keine Affiliate-Links, keine Hilfe in laufenden Echtgeld-Sessions
   (kein Overlay, kein Bildschirm-Auslesen, Hand-Import nur nachträglich).
10. **Löschen und Überschreiben** (Branches, Daten, Deployments, Supabase-Projekt) nur nach Rückfrage.
11. **Jede Supabase-Tabelle hat Row Level Security, und jede neue Policy bekommt einen Test** (`test/database.test.js`
    in PGlite, für jede neue Tabelle ein Eintrag in der Zugriffsmatrix `test/rls.test.js`, sobald möglich zusätzlich pgTAP in `supabase/tests/`): mindestens, dass ein fremder Nutzer die Zeilen
    weder lesen noch ändern kann.
12. **Dependabot-Updates** werden nur mit grüner CI (und grünem E2E, sobald es ihn gibt) gemergt. Minor und Patch
    kommen gebündelt, jede neue Hauptversion (und PGlite) als eigener PR; für einen Major-Sprung, der Codeänderungen
    braucht, ein Issue anlegen statt den PR zu flicken. Updates, die Solver oder Bewertung berühren (alles, was
    `solver/`, `src/core/` oder die Daten beeinflusst), brauchen eine Messung.

## Milestone abschließen

Sind alle Issues eines Milestones geschlossen:

1. **Abschluss-PR.** Auf aktuellem `main` messen, Werte in `docs/BASELINE.md` (Lösungsgüte mit Datum, Commit und Stand
   der Solver-Daten, Startdownload als neue Zeile oben), im selben PR die Version in `package.json` und
   `package-lock.json` anheben:

   ```bash
   npm run build
   npm run measure
   npm version 0.1.0 --no-git-tag-version
   ```

2. **Notes erzeugen**, nach dem Merge auf aktuellem `main`:

   ```bash
   git switch main
   git pull --ff-only
   npm run build
   npm run release:notes -- v0.1.0 release-notes.md
   ```

   Das Skript zieht die Kennzahlen aus `docs/BASELINE.md`. Es bricht ab, wenn die Lösungsgüte nicht zu den aktuellen
   Daten passt oder `package.json` eine andere Version hat; dann erst per PR korrigieren. Weicht der Startdownload vom
   Build ab, warnt es nur. `release-notes.md` steht in `.gitignore`.
3. **Freigabe.** Version, Commit und Inhalt von `release-notes.md` Daniel zeigen und auf sein Ja warten. Erst danach:

   ```bash
   gh release create v0.1.0 --target main --generate-notes --notes-file release-notes.md
   ```

   Der Befehl legt auch den Tag auf `main` an. Die Kennzahlen stehen im Release oben, darunter die generierten Notes.
   Ist `main` seit der Freigabe weitergelaufen, zurück zu Schritt 2.
4. Milestone und Übersichts-Issue schließen, offene Reste in den nächsten Milestone verschieben.

**Versionen** (`v<x.y.z>`, `package.json` ohne `v`):

- **Minor** bei jedem abgeschlossenen Milestone: `M<n>` → `v0.<n+1>.0`, also M0 → `v0.1.0`.
- **Patch** für eine Korrektur, die nicht bis zum nächsten Milestone warten soll: `v0.1.0` → `v0.1.1`. Die Version kommt
  im PR der Korrektur mit (`npm version patch --no-git-tag-version`), dann ab Schritt 2. Der Tag umfasst alles, was auf
  `main` liegt, auch fertige Teile des nächsten Milestones.
- Sonst kein Release: Ein Merge auf `main` geht auf Produktion, bekommt aber keinen Tag. `v1.0.0` entscheidet Daniel.

Alle Befehle laufen in Git Bash und PowerShell. Die Notes nicht mit `>` umleiten: npm schreibt eigene Zeilen dazu, und
PowerShell kann die Umlaute verfälschen.

## Befehle

```bash
npm ci                     # Abhängigkeiten genau nach package-lock.json
npm run dev                # Entwicklungsserver auf http://localhost:5173
npm test                   # alle Tests mit Abdeckungsprüfung für src/core (~1–2 Min., davon Evaluator 1 Mio. Hände)
npm run test:fast          # dieselben Tests ohne Abdeckung
npm run lint               # ESLint (flat config in eslint.config.js); Warnungen erlaubt, Fehler nicht
npm run knip               # toter Code: unbenutzte Dateien, Exporte, Abhängigkeiten (knip.json); muss ohne Funde sein
npm run build              # Produktions-Build nach dist/ (~6 s)
npm run preview            # Build lokal ansehen
npm run measure            # Kennzahl: Lösungsgüte je Stufe, Startdownload (nach build); --csv für das Log
npm run functions:sync     # Kernlogik und Solver-Daten in supabase/functions/_shared kopieren (Tests prüfen das)
npm run release:notes      # Kennzahlen aus docs/BASELINE.md für die Release-Notes; -- v0.1.0 release-notes.md schreibt die Datei
npm run solve:preflop      # Preflop-Equity und Push/Fold-Nash -> pf-data.json
npm run solve:hu           # Heads-up 100 BB per CFR+ -> hu-strat.json
npm run solve:flop         # 60 Flop-Boards, ~9 Min. auf 16 Threads (--fehlende setzt fort)
npm run solve:turn         # 60 Turn-Spots samt River, ~100 Min. auf 16 Threads (--fehlende setzt fort)
npm run solve:river        # 24 River-Spots
npm run solve              # alles nacheinander
```

Die Solver-Läufe (vor allem `solve:turn`, `solve:flop` und `solve`) im Hintergrund starten und auf das Ende warten,
nicht abfragen. Danach `npm run measure`, `npm run functions:sync` und `npm test`.

## Wo was liegt

| Bereich | Dateien |
|---|---|
| Kernlogik (rein, getestet) | `src/core/` (`evaluator.js`, `rating.js`, `storage.js`, `sync.js`, `online.js`, `spots.js`, `community.js`, `flops.js`, …) |
| Spielmodi | `src/modes/` (imperativ, über `src/web/ModeHost.jsx` eingehängt) |
| Oberfläche | `src/web/` (React, Seiten in `pages/`, Designsystem `styles.css`), Rechtstexte `pages/Legal.jsx` |
| Solver | `solver/` (`precompute.js`, `cfr.js`, `flopsolve.js`, `turnsolve.js`, `riversolve.js`) |
| Solver-Daten | `public/data/` (pro Modus nachgeladen), Kopie in `supabase/functions/_shared/` |
| Backend | `supabase/migrations/`, `supabase/tests/` (pgTAP), `supabase/functions/` (`online`, `challenge`) |
| Tests | `test/*.test.js` (node:test), `test/database.test.js` (Migrationen in PGlite), `test/rls.test.js` (Zugriffsmatrix je Tabelle), `test/datenschutz.test.js` (Datenexport, Konto löschen), `test/online-server.test.js` (Browser und Edge Function zusammen) |
| Messung | `scripts/measure.js`, `docs/EXPERIMENTS.md`, `docs/experiments/log.csv`, `docs/BASELINE.md` |
| Release-Notes | `scripts/release-notes.js` |
| CI und Review | `.github/workflows/ci.yml` (Jobs `test`, `build`, `lint` mit ESLint und knip), `functions-deploy.yml` (Edge Functions nach Merge auf `main`), `claude-review.yml`, `claude.yml`, `codeql.yml`; `.github/dependabot.yml` |
| Vorlagen | `.github/ISSUE_TEMPLATE/` (Fehler, Funktion, Experiment), `.github/pull_request_template.md` |
| Doku | `docs/ROADMAP.md` (Einstieg), `docs/roadmap/` (Feature-Dokumente), `docs/DETAILS.md`, `docs/*-einrichten.md` |
| Hosting | `vercel.json`, `netlify.toml` |

## Umgebung

Windows 11, Node ≥ 20, verbindlich ist die Version in `.nvmrc` (22, CI liest sie von dort), Git Bash oder PowerShell. Vor dem
ersten Testlauf `node -v` damit vergleichen; bei Abweichung gilt das Ergebnis der CI. Doku, Issues und Commits auf Deutsch.
