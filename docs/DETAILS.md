# Technische Details

Architektur, Datenfluss und Dateien. Bedienung und Einrichtung: README und `docs/*-einrichten.md`.

## Architektur

Eine statische React-App (Vite), gehostet auf Vercel oder Netlify. Alle Bewertungen rechnet der Browser aus
vorberechneten Solver-Daten; ein Server ist nur für Konten, Online-Spiel und Community nötig (Supabase, optional).

```
solver/*.js ──(npm run solve:*)──> public/data/*.json ──(fetch bei Bedarf)──> src/modes ──> src/web (React)
                                         │                                         │
                          (npm run functions:sync)                          src/core (rein, getestet)
                                         ▼                                         │
                    supabase/functions/_shared/  ──>  Edge Functions        localStorage „pokerschule“ (v2)
                                                      online, challenge             │ (mit Konto)
                                                            │                       ▼
                                                            └────────────>  Supabase Postgres (RLS)
```

1. **Solver** (`solver/`, Node, mehrere Threads) lösen die Spielbäume per CFR+ und schreiben Strategien, EVs und
   die Lösungsgüte (`expl`) nach `public/data/`. Nur über die `npm run solve:*`-Befehle.
2. **Vorberechnete Daten** werden pro Modus nachgeladen (`src/modes/data.js`, `NEEDS`): Arena braucht `pf-data.json`,
   Duell zusätzlich `hu-tree.json` und `hu-strat.json`, Flop `flop/index.json` und ein Board, Turn `turn/index.json`
   und einen Spot, River `river-data.json`.
3. **Kernlogik** (`src/core/`, ohne DOM) bewertet Entscheidungen (`rating.js`: `grade()`, `eloDelta()`, `K_DIFF`),
   wählt Spots (`flops.js`, `spots.js`) und hält den Speicherstand (`storage.js`, Migrationen von v1).
4. **App:** `src/modes/` sind die imperativ geschriebenen Spielmodi, über `src/web/ModeHost.jsx` in die React-Seiten
   eingehängt. Fortschritt liegt im `localStorage` unter `pokerschule`.
5. **Konto (optional):** Mit `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` wird die Supabase-Bibliothek erst bei
   Bedarf geladen. `src/core/sync.js` führt Gerät und Konto zusammen; Entscheidungen landen ab der Anmeldung als
   Zeilen in `decisions`.
6. **Server:** Die Edge Functions `online` (autoritativ: mischt, teilt aus, bewertet, Hash vorher, Deck nachher) und
   `challenge` (Wochen-Challenge) nutzen dieselbe Kernlogik und dieselben Daten, kopiert per
   `npm run functions:sync`. `test/` prüft, dass die Kopie aktuell ist.

## Fehler-Training: Wiederholungsplan

Seit 22.12.2026 (#16). Die Regeln stehen in `src/core/schedule.js`, geprüft mit `node --test test/schedule.test.js`.

- **Plan:** Vier Stufen mit 1, 3, 7 und 21 Tagen Abstand. Ein neuer Fehler ist morgen fällig. Fällig und richtig: nächste
  Stufe; nach den 21 Tagen richtig: gemeistert. Falsch: Stufe 1, morgen fällig. Vorzeitig („Trotzdem üben“) ändert eine
  richtige Antwort weder Stufe noch Termin noch `last`, eine falsche setzt zurück.
- **Speicherstand:** Je Eintrag in `review.items` die Stufe `box` (0 bis 3) und `due`, ein lokaler Kalendertag
  `YYYY-MM-DD` in der Zeitzone des Geräts. Gerechnet wird mit Kalendertagen, damit die Sommerzeit nichts verschiebt.
- **Alte Stände:** `normalize()` trägt `due` beim Laden, beim Import und beim Zusammenführen nach (aus `last`, sonst
  `made`, plus Abstand der Stufe; ohne brauchbaren Zeitpunkt sofort fällig). Die Version bleibt 2, weil ältere, noch
  offene Tabs weiter Stände ohne `due` ins Konto schreiben. Weicht ein `due` um mehr als einen Tag von `last` plus
  Abstand ab, weil ein solcher Tab geübt hat, wird es neu berechnet.
- **Zusammenführen:** Dieselbe Situation (`made|spot|orig`) auf zwei Geräten: Der zuletzt geübte Stand gewinnt, dann die
  höhere Stufe, dann der frühere Termin. Ein `last` mehr als 22 Tage in der Zukunft (falsch gestellte Uhr) zählt dabei
  nicht. `syncOnce()` führt vor jedem Hochladen zusammen, auch bei bekannter Kontoversion: Zwei Tabs teilen sich diese
  Version, haben aber je einen eigenen Stand. Gemeisterte Fehler merkt sich `review.done` mit Zeitpunkt, sonst brächte sie
  jede Synchronisierung vom Konto zurück. Gemeistert ist endgültig; ein neuer Fehler im selben Spot ist ein neuer Eintrag.
- **Grenzen:** 200 offene Fehler (die am weitesten fortgeschrittenen fallen zuerst weg, auch beim
  Zusammenführen) und 500 gemerkte gemeisterte (die
  zuletzt gemeisterten bleiben). Ein gemeisterter Fehler kann nur zurückkehren, wenn ein Gerät länger als 500 gemeisterte
  Fehler nicht synchronisiert hat. Der Zähler `mastered` ist das Maximum beider Geräte, nicht die Summe.

## Datenbank

Migrationen in `supabase/migrations/` (Stand 12.12.2026: vier Dateien), alle Tabellen mit Row Level Security.

| Migration | Tabellen |
|---|---|
| `20261009000000_konten.sql` | `profiles`, `progress`, `decisions` |
| `20261010000000_online.sql` | `online_queue`, `matches`, `match_seats`, `match_secrets`, `challenges`, `reports`, `fair_play` |
| `20261011000000_community.sql` | `rating_history`, `friendships`, `friend_links`, `groups`, `group_members`, `group_invites`, `group_sets`, `group_set_progress`, `weekly`, `weekly_entries` |
| `20261012000000_turn.sql` | Turn als bewerteter Modus |

Tests: `test/database.test.js` spielt die Migrationen in PGlite ein (in der CI) und prüft die Funktionen.
`test/rls.test.js` hält die Zugriffsmatrix: Für jede Tabelle in `public` versuchen ein fremder angemeldeter Nutzer und
ein Besucher ohne Konto, fremde Zeilen zu lesen, anzulegen, zu ändern und zu löschen; die Erwartung (abgelehnt,
ausgeblendet, sichtbar) steht je Tabelle im Test, danach muss die Tabelle unverändert sein. Eine neue Tabelle ohne
Row Level Security, eine Sicht ohne `security_invoker` oder eine Tabelle ohne Eintrag in der Matrix lässt den Test
scheitern. Die Nachbildung von Supabase (Rollen, `auth.uid()`) liegt in `test/supabase-pglite.js`. Die pgTAP-Tests in
`supabase/tests/database/` (`rls.test.sql`, `online.test.sql`) brauchen eine echte Supabase-Instanz und sind noch
nicht gelaufen (#22).

## Messung

`scripts/measure.js` liest `expl` aus `flop/index.json`, `turn/index.json` und `river-data.json` und rechnet
Maximum, Median und das nach `w` (Häufigkeit des Boards) gewichtete Mittel; dazu die gzip-Größe des Einstiegs aus
`dist/`, und einen SHA-256 über alle Dateien in `public/data` als Stand der Solver-Daten. Verfahren und
Annahmeregel: `EXPERIMENTS.md`.

## Dateien

| Bereich | Dateien | Getestet in |
|---|---|---|
| Handbewertung | `src/core/evaluator.js` (einzige für App und Solver), `cards.js`, `equity.js` | `test/evaluator.test.js` (1 Mio. Hände gegen `reference-evaluator.js`) |
| Bewertung, Rating | `src/core/rating.js` | `test/rating.test.js` |
| Preflop, Push/Fold, HU-Baum | `src/core/preflop.js`, `pushfold.js`, `hutree.js`, `ranges.js`, `potodds.js` | `test/misc.test.js`, `test/solver-data.test.js` |
| Flop-Auswahl | `src/core/flops.js` | `test/flops.test.js` |
| Spots | `src/core/spots.js` | `test/community.test.js` |
| Speicherstand, Sync | `src/core/storage.js`, `sync.js` | `test/storage.test.js`, `test/sync.test.js` |
| Wiederholungsplan | `src/core/schedule.js` | `test/schedule.test.js`, `test/sync.test.js` |
| Fehler-Training, Texte aus dem Speicherstand maskiert (`esc()`) | `src/modes/review.js`, `dom.js` | `test/dom.test.js` |
| Online, Community | `src/core/online.js`, `community.js` | `test/online.test.js`, `test/community.test.js` |
| Turn-Solver | `solver/turnsolve.js` | `test/turnsolver.test.js` |
| Solver-Daten | `public/data/` | `test/solver-data.test.js` (Struktur, Grenzen der Lösungsgüte) |
| Messung | `scripts/measure.js` | `test/measure.test.js` |
| Datenbank | `supabase/migrations/` | `test/database.test.js`, `test/rls.test.js`, `supabase/tests/` |
| Modi, Oberfläche | `src/modes/`, `src/web/` | nicht getestet (#35) |
