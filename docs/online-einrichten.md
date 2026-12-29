# Online-Spiel einrichten (Supabase)

Anleitung zu Roadmap [02 · Online-Spiel gegen Menschen](roadmap/02-online-spiel.md). Voraussetzung sind eingerichtete Konten ([konten-einrichten.md](konten-einrichten.md)). Ohne die Schritte hier erscheint die Online-Seite zwar, die Suche nach Gegnern scheitert aber mit einer Fehlermeldung.

## 1. Datenbank

Die Migration `supabase/migrations/20261010000000_online.sql` legt Warteschlange, Matches, die Sicht je Platz, den geheimen Spielzustand, Einladungen, Meldungen und Fair-Play-Daten an, jeweils mit Row Level Security, und nimmt `match_seats` in die Realtime-Publikation auf. Für den Tisch mit Bots kommen `20261227000000_preflop_tisch.sql` und `20261229000000_ganze_haende.sql` dazu; sie müssen vor der neuen Edge Function eingespielt sein.

```bash
npx supabase db push
npx supabase test db     # lokal, braucht Docker: prüft auch supabase/tests/database/online.test.sql
```

Ohne CLI: den Inhalt der Migration im *SQL Editor* ausführen. Danach unter *Database → Publications → supabase_realtime* prüfen, dass `match_seats` aktiviert ist.

## 2. Edge Function

Der Server ist die Edge Function `supabase/functions/online`. Sie rechnet mit derselben Kernlogik wie die Website; eine Kopie davon und der nötigen Solver-Daten liegt in `supabase/functions/_shared`. Nach jeder Änderung an `src/core` oder `public/data`:

```bash
npm run functions:sync
```

Die Tests schlagen fehl, wenn die Kopie veraltet ist. Bereitstellen:

```bash
npx supabase functions deploy online
```

Im Normalfall übernimmt das der Workflow `.github/workflows/functions-deploy.yml`: Nach jedem Merge auf `main`, der
`supabase/functions/` ändert, stellt er `online` und `challenge` bereit (von Hand unter *Actions → Edge Functions
bereitstellen → Run workflow*). Er prüft vorher die Kopie in `_shared`, bündelt mit Docker und testet danach den
Preflight beider Functions. Dafür braucht das Repo das Secret `SUPABASE_ACCESS_TOKEN` (Supabase: *Account → Access
Tokens*; GitHub: *Settings → Secrets and variables → Actions*). Ohne Docker (`--use-api`) ist `challenge` zu groß
für den Upload (Issue #74).

`SUPABASE_URL` und `SUPABASE_SERVICE_ROLE_KEY` setzt Supabase in Edge Functions automatisch. Optional `ALLOWED_ORIGIN` (z. B. `https://pokerschule.vercel.app`) unter *Edge Functions → Secrets*, sonst erlaubt die Funktion Aufrufe von jeder Herkunft (geschützt ist sie trotzdem durch das Anmelde-Token). Die Region der Function möglichst auf Frankfurt legen, damit eine Aktion unter 300 ms bleibt.

Lokal testen:

```bash
npx supabase start
npx supabase functions serve online
```

Ohne Docker: `node --test test/online-server.test.js` spielt ganze Matches zwischen dem Browser-Modul `src/modes/online.js` und der Edge Function durch, mit PGlite statt Supabase. Realtime, Auth und PostgREST sind dort nachgebaut (`test/supabase-http.js`).

## 3. Betrieb

- **Meldungen** stehen in der Tabelle `reports` (Dashboard → *Table Editor*).
- **Fair Play:** `fair_play.flag` setzt der Server automatisch, wenn jemand über mindestens zehn Matches fast fehlerfrei und mit auffällig gleichmäßiger Bedenkzeit spielt. Das sperrt nicht. Sperren: `fair_play.banned = true` für das Konto setzen (Zeile ggf. anlegen); gesperrte Konten können keine Matches mehr beginnen.
- **Kosten:** Im Free-Tarif sind 200 gleichzeitige Realtime-Verbindungen und 500 000 Function-Aufrufe im Monat enthalten. Ein Push/Fold-Match braucht etwa 20 bis 60 Aufrufe (Angabe vom 9.10.2026, nicht an einem echten Projekt gemessen; Aktionen, Warteschlange alle 4 Sekunden, Ablauf der Bedenkzeit).

## So funktioniert ein Match

| Was | Wo | Wer liest |
|---|---|---|
| Warteschlange, Einladungen | `online_queue`, `challenges` | nur der Server |
| Spielzustand mit Deck, Salt und allen Karten | `match_secrets.state` | nur der Server |
| Sicht eines Platzes: eigene Karten, öffentliche Aktionen, Uhr | `match_seats.view` | nur dieser Spieler, per Realtime |
| Match-Liste, nach dem Ende die vollständige Analyse | `matches` | beide Spieler |
| Online-Rating, Bilanz | `profiles.online` | wie das Profil (öffentlich, wenn eingeschaltet) |

Anfragen an `online` tragen im Feld `action` den Zweig in `handle()` (`queue`, `act`, `resign` …), alles Weitere steht in eigenen Feldern. Ein Spielzug sieht so aus: `{ "action": "act", "match": "…", "hand": 3, "node": "root", "move": "raise" }`. `hand` und `node` nennen die Stelle, die der Spieler gesehen hat; ist die Hand schon weiter, lehnt der Server den Zug ab. Sonst würde ein doppelter Klick auf „Fold“ auch die nächste Hand folden.

Ablauf eines Zugs: Browser → `online` (Zug prüfen, Zustand fortschreiben, ggf. neu mischen) → `online_save` speichert Zustand und beide Sichten in einem Schritt, nur wenn seit dem Lesen niemand anderes geschrieben hat → Realtime meldet die neue Sicht an beide Browser.

**Mischen:** `crypto.getRandomValues` mit Verwerfen ungleich verteilter Werte, Fisher-Yates. Vor jeder Hand steht in der Sicht der SHA-256 von `salt:deck`; nach dem Match liegen Deck und Salt offen, und die Analyse-Seite prüft im Browser nach (`verifyRecord` in `src/core/online.js`).

**Zeit:** 20 Sekunden je Entscheidung, danach läuft die Zeitbank (30 Sekunden je Match). Ist beides abgelaufen, melden die Browser das dem Server, der selbst nachprüft und für den Spieler foldet. Jeder Browser sendet alle 15 Sekunden ein Lebenszeichen (`match_ping`); wer länger als 60 Sekunden fehlt, hat das Match aufgegeben.

**Preflop-Tisch mit Bots** (`src/core/table.js`, Formate `table3` bis `table6`, Migration `20261227000000_preflop_tisch.sql`): zwei Menschen und ein bis vier Bots in derselben Hand, je 100 BB.

- *Ablauf:* Raise auf 2,5, 3-Bet auf 10, 4-Bet auf 22, All-in mit 100, kein Limp. Gesetzt wird nur vor dem Flop; sind danach noch mehrere dabei, entscheiden die fünf Gemeinschaftskarten. 3 oder 4 Spieler spielen 12 Hände, 5 Spieler 10, 6 Spieler 12, jeder gleich oft auf jeder Position.
- *Wertung:* nur Chips. Solver-Daten gibt es preflop nur für zwei Spieler, deshalb keine Einstufung, keine Analyse, keine Änderung an Rating, Ranglisten und Fair-Play-Kennzahlen (Entscheidung vom 27.12.2026 in [ROADMAP.md](ROADMAP.md)). Der Server speichert Endstand, Aktionen und Decks.
- *Bots:* handeln auf dem Server nach festen, frei gewählten Regeln: Anteil der stärksten Starthände je Position und Einsatzstufe (`OPEN`, `REACT` in `src/core/tablebots.js`), mal einem Faktor je Stil (vorsichtig, ausgewogen, locker). Den Stil lost der Server je Bot und Match frei aus, auch mehrfach denselben; der Browser erfährt ihn erst mit dem Ergebnis. Sie kennen nur ihre eigenen Karten und die Einsätze. Sie haben kein Konto: `matches.players` und `match_seats` enthalten nur die zwei Menschen.
- *Zeit:* Bedenkzeit und Zeitbank wie sonst; ein Bot braucht 0,9 Sekunden je Zug, zwischen zwei Händen liegen 4,5 Sekunden. Gibt ein Mensch auf oder ist er länger als 60 Sekunden weg, endet der Tisch für beide.

**Ganze Hände mit Bots** (Formate `full3` bis `full6`, `full` in `FORMATS`, Migration `20261229000000_ganze_haende.sql`): derselbe Tisch mit denselben Regeln für Wertung, Stile, Zeit und Aufgeben, aber gesetzt wird auch nach dem Flop.

- *Ablauf:* vor dem Flop wie am Preflop-Tisch, danach beginnt der Small Blind. Ohne Einsatz: Check, Bet ⅓ Pot, Bet ¾ Pot oder All-in. Gegen einen Einsatz: Fold, Call, einmal je Straße ein Raise auf das Dreifache, sonst All-in. Einsätze ab ¾ des Reststacks entfallen, dann bleibt All-in. Alle beginnen jede Hand mit 100 BB und zahlen gleich viel, deshalb gibt es keine Side-Pots.
- *Bots nach dem Flop:* schätzen mit 240 zufälligen Verläufen, wie oft ihre Hand gegen die verbliebenen Gegner gewinnt (angenommen: die stärksten 40 % der Starthände), und vergleichen das mit dem Preis. Je größer der Einsatz und je mehr Erhöhungen, desto mehr ziehen sie ab; ab und zu bluffen sie, der letzte Erhöher vor dem Flop öfter. Alle Schwellen sind frei gewählt. `tablebots.js` bekommt nur, was der Bot am Tisch sieht.
- *Zeit:* zwischen zwei Straßen liegen 1,2 Sekunden. Läuft die Bedenkzeit ab, wird gecheckt, wo das nichts kostet, sonst gefoldet.
- *Geheim:* Der Browser bekommt vom Board nur die Karten, die schon liegen. Den Rest zeigt erst der Record nach dem Match, zum Nachprüfen der Decks.

**Rating** (`src/core/online.js`): Für jede Entscheidung beider Spieler wird der EV-Verlust gegen das Gleichgewicht berechnet (Push/Fold: Nash bei effektivem Stack; Duell: gelöster Preflop-Baum, Range des Gegners aus seinen Aktionen). Spielqualität = EV-Verlust in BB pro 100 Entscheidungen. Wertung für Spieler A = 1 / (1 + 10^((qA − qB) / 40)), bei weniger als 8 Entscheidungen je Spieler zur Mitte hin abgeschwächt. Daraus Elo mit K = 40 in den ersten 10 Matches, danach 20. Aufgeben oder Verbindungsabbruch zählt als 0. Das Chip-Ergebnis wird angezeigt, zählt aber nicht.
