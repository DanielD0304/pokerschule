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

## Hosting und GitHub

Stand 25.12.2026.

| Umgebung | Anbieter und Auslöser | Supabase |
|---|---|---|
| Production, `pokerschule.vercel.app` | Vercel, jeder Merge auf `main` | `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` gesetzt (seit 18.12.2026, nur für diese Umgebung), Konten an |
| Vorschau je PR, `pokerschule-git-<branch>-….vercel.app` | Vercel, jeder Push auf einen Branch; nur mit Vercel-Login erreichbar | keine Variablen, Konten aus (Entscheidung in `ROADMAP.md`; in den Vercel-Einstellungen geprüft am 26.12.2026, #51) |
| lokal | `npm run dev` | aus, außer mit eigener `.env.local` |

Netlify ist nicht verbunden (auf GitHub gibt es nur Deployments von Vercel); `netlify.toml` bleibt als Alternative liegen.
Welche Umgebung welche Variablen bekommt, steht in Vercel unter *Settings → Environment Variables*. Neue Variablen mit
Zugang zu echten Daten dort nur für *Production* anlegen. Ob eine Vorschau wirklich ohne Supabase läuft, zeigt ihre Seite
`/konto`: Dort steht dann „Konten sind auf dieser Installation nicht eingerichtet“. Änderungen am Konto lassen sich deshalb
nicht in der Vorschau testen, nur lokal.

| GitHub-Einstellung | Stand | Prüfen mit `gh api repos/DanielD0304/pokerschule/…` |
|---|---|---|
| Ruleset „main schützen“: nur per PR (ohne Pflicht-Approval), Pflicht-Checks `test` und `build`, kein Force-Push, kein Löschen, keine Ausnahmen | aktiv | `rules/branches/main` |
| Dependabot-Warnungen und -Sicherheitsupdates | an | `vulnerability-alerts` (204), `automated-security-fixes` |
| Secret Scanning mit Push Protection | an | `--jq .security_and_analysis` auf das Repo selbst |
| Private Meldung von Schwachstellen | an | `private-vulnerability-reporting` |

`lint`, CodeQL und das Claude-Review laufen auf jedem PR, sind aber keine Pflicht-Checks. Wird ein CI-Job `test` oder
`build` umbenannt, muss das Ruleset mitziehen, sonst lässt sich kein PR mehr mergen.

## „Gezielt üben“: welche Situation als Nächstes kommt

Seit 02.01.2027 (#15). Schalter in Flop, Turn und River, gespeichert je Modus in `ui.focus`. Regeln in `src/core/focus.js`,
geprüft mit `node --test test/focus.test.js test/focus-modes.test.js`.

- **Mischung:** 60 % Schwächen, 30 % normale Hände, 10 % Situationen gemeisterter Fehler. Fehlt ein Teil, wird sein Anteil
  normal gezogen.
- **Schwäche:** Situation desselben Modus mit mindestens 3 Entscheidungen und mindestens 0,05 BB EV-Verlust je
  Entscheidung (dieselbe Grenze wie für die Empfehlung auf der Startseite). Gezogen wird nach dem EV-Verlust je Entscheidung.
- **Gemeisterter Fehler:** `review.done` merkt sich nur `made|spot|orig`. Deshalb kommt die Situation wieder, nicht die Hand.
- **Austeilen:** Die Hand beginnt direkt an der Situation, die Züge davor sind vorgegeben und stehen am Tisch. Beide Hände
  werden so gezogen, wie sie im Gleichgewicht dorthin kommen (Startgewicht mal Strategie auf dem Weg). Kommt die Situation
  auf einem Board nicht vor, wird ein neues gezogen, höchstens zehnmal, danach gibt es eine normale Hand.
- **Bewertung:** Einstufung, Rating und Statistik zählen wie immer. Hände und Bilanz (`hands`, `ev`) zählen bei gezielt
  ausgeteilten Händen nicht mit: Wer oft gegen einen Raise beginnt, verliert im Schnitt mehr, auch ohne Fehler.
- **Startseite:** Liegt das größte Leck in Flop, Turn oder River, öffnet „Dein Training für heute“ diesen Modus und
  schaltet „Gezielt üben“ ein. Arena und Duell haben keinen Schalter, dort werden ganze Partien gespielt.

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
- **Nichts zu tun:** `same()` in `src/core/sync.js` vergleicht Stände mit sortierten Schlüsseln (`sameJson()`), weil
  Postgres die Schlüssel in `jsonb` umordnet; die Reihenfolge in Listen zählt weiter. Sonst lüde jede Synchronisierung
  einen unveränderten Stand neu hoch. Dasselbe gilt für Ratings und Zahlen in `pushProfileStats()`.
- **Grenzen:** 200 offene Fehler (die am weitesten fortgeschrittenen fallen zuerst weg, auch beim
  Zusammenführen) und 500 gemerkte gemeisterte (die
  zuletzt gemeisterten bleiben). Ein gemeisterter Fehler kann nur zurückkehren, wenn ein Gerät länger als 500 gemeisterte
  Fehler nicht synchronisiert hat. Der Zähler `mastered` ist das Maximum beider Geräte, nicht die Summe.

## Tagesziel und Wochenübersicht

Seit 02.01.2027 (#19, Lastenheft C-05). Die Regeln stehen in `src/core/goal.js`, geprüft mit `node --test test/goal.test.js`.

- **Ziel:** Abschnitt `goal` im Speicherstand, `{ kind, n, at }`. `kind` ist `dec` (Entscheidungen am Tag, wählbar 10, 20,
  50, 100) oder `min` (aktive Minuten am Tag, wählbar 5, 10, 20, 30); Standard 20 Entscheidungen. `at` ist der Zeitpunkt
  der Wahl. Ein fehlendes oder unbrauchbares Ziel (ältere Stände, Import, Konto) wird beim Normalisieren zum Standard.
  Gewählt wird auf `/statistik`, die Seitenleiste zeigt den Stand von heute.
- **Gezählt:** Entscheidungen wie in `dash.days[Tag].n` (alle bewerteten, auch Quiz und Fehler-Training). Minuten aus
  `dash.days[Tag].s`, den aktiven Sekunden: Jede Entscheidung trägt den Abstand zur vorigen bei, höchstens 120 s; die
  erste einer Sitzung 30 s. Pausen zählen also höchstens 2 Minuten. Tage aus der Zeit vor dem Tagesziel haben kein `s`
  und zählen 0 Minuten.
- **Wochen:** Montag bis Sonntag, lokale Kalendertage des Geräts. Gerechnet wird mit Kalendertagen (`addDays()` aus
  `schedule.js`), daher verschiebt die Zeitumstellung keinen Tag; die Tests laufen in `Europe/Berlin` über Jahreswechsel,
  Sommer- und Winterzeit. Die Übersicht zeigt die laufende und die drei Wochen davor mit erreichten Tagen.
- **Zusammenführen:** Das Ziel mit dem neueren `at` gewinnt, bei Gleichstand das lokale; Je Tag gewinnt der Eintrag mit
  mehr Entscheidungen, `s` ist das Maximum beider Seiten (ältere Apps schreiben Tage ohne `s`). Hochgeladen wird ein geändertes Ziel mit der nächsten Synchronisierung.
  Zurücksetzen und Abmelden setzen es auf den Standard.
- **Keine Benachrichtigungen:** Es gibt keine Erinnerungen und keine Push-Nachrichten. Kämen sie, dann nur nach
  ausdrücklicher Zustimmung.

## Spot per Link teilen

Seit 02.01.2027 (#20, Lastenheft C-06). Kodierung in `src/core/share.js`, Nachbau in `spotFromShare()` in
`src/core/spots.js`, geprüft mit `node --test test/share.test.js`.

- **Wo:** Knopf „Teilen“ unter jeder Entscheidung in der Analyse von Flop-Training, River-Training und Preflop-Duell
  (die Situationen aus `SPOT_KEYS`). Turn, Arena, Quiz und Fehler-Training haben noch keinen Knopf.
- **Format:** `/teilen#1.<Art>.<Knoten>.<Board>.<Hand>.<Wahl>`, z. B. `/teilen#1.f.f_vsB33.As7d2c.KhQh.1` oder
  `/teilen#1.d.vs3b..AsKh.2`. Art `d` (Duell), `f` (Flop), `r` (River); Knoten wie in `SPOT_KEYS`; Karten als Rang und
  Farbe (`shdc`); Wahl als Index der Option. Die Linie bis zum Knoten folgt aus dem Spielbaum, die Gegner-Range aus dem
  Gleichgewicht. Höchstens 64 Zeichen. Ein neues Format bekommt eine neue Versionsnummer vorn.
- **Ohne Server:** Der Spot steht im Fragment (`#…`), das der Browser nicht an den Server schickt. Kein Kurzlink-Dienst,
  kein Konto nötig. Im Link stehen nur Situation, Karten und Wahl, keine Angaben zur Person.
- **Öffnen:** `/teilen` lädt nur die nötigen Solver-Daten (beim Flop nur das Board des Links), zeigt zuerst Tisch und
  Optionen („Was hättest du gemacht?“) und nach der eigenen Wahl oder „Gleich zur Lösung“ die Analyse mit EVs,
  Gleichgewicht, Modell und der geteilten Wahl. Rating, Statistik und Fehler-Training ändern sich dort nicht.
- **Prüfung:** `parseShare()` wirft nie und lehnt unbekannte Versionen, Situationen, falsche Kartenzahl, ungültige oder
  doppelte Karten und unpassende Wahl ab. `openShare()` meldet zusätzlich Boards, die nicht gelöst sind, Hände außerhalb
  der Range und eine Wahl jenseits der Optionen. Die Seite zeigt dann die Meldung statt des Spots.
- **Grenze:** Werden die Solver-Daten neu berechnet, zeigt ein alter Link dieselben Karten mit den neuen Zahlen; fehlt das
  Board danach, kommt die Meldung „Dieses Board gibt es in den Solver-Daten nicht“.

## Datenbank

Migrationen in `supabase/migrations/` (Stand 29.12.2026: neun Dateien), alle Tabellen mit Row Level Security.

| Migration | Tabellen |
|---|---|
| `20261009000000_konten.sql` | `profiles`, `progress`, `decisions` |
| `20261010000000_online.sql` | `online_queue`, `matches`, `match_seats`, `match_secrets`, `challenges`, `reports`, `fair_play` |
| `20261011000000_community.sql` | `rating_history`, `friendships`, `friend_links`, `groups`, `group_members`, `group_invites`, `group_sets`, `group_set_progress`, `weekly`, `weekly_entries` |
| `20261012000000_turn.sql` | Turn als bewerteter Modus |
| `20261225000000_profil_spalten.sql` | keine neue; `profiles` nur noch für das eigene Profil lesbar, dazu die Funktion `public_profile()` |
| `20261225120000_konto_loeschen.sql` | keine neue; `delete_account()` und `online_save()` entfernen den Namen vollständig aus den Matches der Gegner |
| `20261225130000_datenexport.sql` | keine neue; Funktion `export_account()` für den Datenexport |
| `20261227000000_preflop_tisch.sql` | keine neue; Formate `table3` bis `table6` für den Preflop-Tisch mit Bots |
| `20261229000000_ganze_haende.sql` | keine neue; Formate `full3` bis `full6` für ganze Hände mit Bots |

**Öffentliches Profil:** Über die Tabelle `profiles` liest jeder nur die eigene Zeile, Besucher ohne Konto lesen sie gar
nicht. Die Seite `/spieler/:name` ruft `public_profile(p_name)` auf (`security definer`). Die Funktion liefert nur
eingeschaltete Profile und nur Anzeigename, Avatar, Ratings, Zahl der Entscheidungen, Online-Bilanz, Wochen-Challenge
(Teilnahmen, beste Platzierung) und `created_at`, also weder `id` noch `active_at` oder `updated_at`. Eine Spalte mehr
ist eine Datenschutz-Entscheidung: `test/rls.test.js` hält die Liste fest, die Datenschutzerklärung nennt sie.

Tests: `test/database.test.js` spielt die Migrationen in PGlite ein (in der CI) und prüft die Funktionen.
`test/rls.test.js` hält die Zugriffsmatrix: Für jede Tabelle in `public` versuchen ein fremder angemeldeter Nutzer und
ein Besucher ohne Konto, fremde Zeilen zu lesen, anzulegen, zu ändern und zu löschen; die Erwartung (abgelehnt,
ausgeblendet, sichtbar) steht je Tabelle im Test, danach muss die Tabelle unverändert sein. Eine neue Tabelle ohne
Row Level Security, eine Sicht ohne `security_invoker` oder eine Tabelle ohne Eintrag in der Matrix lässt den Test
scheitern. Die Nachbildung von Supabase (Rollen, `auth.uid()`) liegt in `test/supabase-pglite.js`. Die pgTAP-Tests in
`supabase/tests/database/` (`rls.test.sql`, `online.test.sql`) brauchen eine echte Supabase-Instanz und sind noch
nicht gelaufen (#22).

`test/online-server.test.js` prüft Browser und Server zusammen: `src/modes/online.js` und die Edge Function `online`
spielen ganze Matches miteinander, beide mit dem echten `supabase-js`, dessen Anfragen `test/supabase-http.js` an PGlite
weitergibt. Jeder Zweig der Edge Function muss dabei vom Browser aufgerufen werden, ein neuer ohne Aufruf lässt den Test
scheitern. Node lädt die Function direkt als TypeScript, dafür braucht es Node ab 22.18, sonst wird der Test übersprungen.
Die Edge Function `challenge` hat noch keinen solchen Test.

## Datenschutz

Was wo liegt, wozu, wie lange, und was Datenexport und „Konto löschen“ davon erfassen. Stand 25.12.2026, geprüft mit
`node --test test/datenschutz.test.js` (PGlite, nicht gegen das echte Supabase-Projekt). Der Test hält dasselbe
Verzeichnis: Eine neue Tabelle ohne Eintrag dort oder, bei Personenbezug, ohne Nennung hier lässt ihn scheitern.

**Im Browser** (auch ohne Konto; verlässt das Gerät erst mit einem Konto)

| Schlüssel | Inhalt | Wie lange |
|---|---|---|
| `pokerschule` (`localStorage`) | Speicherstand v2: Ratings, Statistik, offene Fehler, Lektionen, Einstellungen | bis „Fortschritt zurücksetzen“ oder Browserdaten löschen |
| `pokerschule.auth` | Anmelde-Token von Supabase | bis zum Abmelden |
| `pokerschule.konto`, `pokerschule.outbox` | Verbindung zum Konto; Entscheidungen, die noch hochgeladen werden (höchstens 2 000) | bis zum Abmelden, die Warteschlange bis zum Hochladen |
| `pokerschule.sicherung` | Stand vor dem ersten Verbinden | bis zum Abmelden mit „auch aus diesem Browser entfernen“ |
| `pokerschule.online.format` | zuletzt gewähltes Online-Format | bis Browserdaten löschen |
| `pokerschule.neugeladen` (`sessionStorage`) | Zeitpunkt des letzten automatischen Neuladens | bis der Tab geschlossen wird |

„Sichern“ unter Statistik exportiert nur den Speicherstand; die Datei entsteht auf dem Gerät.

**Mit Konto** (Supabase, Frankfurt). Ohne Eintrag unter „Wie lange“ gilt: bis zum Löschen des Kontos.

| Tabelle | Inhalt und Zweck | Wie lange | Im Export |
|---|---|---|---|
| Supabase Auth (`auth.users`, Sitzungen) | E-Mail-Adresse und Anmeldezeitpunkte für die Anmeldung; Sitzungen mit IP-Adresse und Browserkennung (Standard von Supabase, im Projekt nicht geprüft) | | nur die E-Mail-Adresse |
| `profiles` | Anzeigename, Avatar, Ratings, Zahlen, letzte Aktivität (die sieht mit #76 nur man selbst); für andere mit öffentlichem Profil, sonst für Freunde und Gruppen. Online-Gegner sehen immer Name und Online-Rating, wer einen Einladungslink zum Match öffnet, den Namen | | ja |
| `progress` | Speicherstand als Ganzes, für die Synchronisierung | | ja |
| `decisions` | jede bewertete Entscheidung, für Statistik und Freundesvergleich | | ja |
| `rating_history` | Ratings je Tag, für „diese Woche“ und „dieser Monat“ | | ja |
| `online_queue` | Suche nach einem Gegner | bis Match, Abbruch oder zur nächsten Suche eines anderen nach 60 s ohne Lebenszeichen | ja |
| `challenges` | offene Einladung zum Match, höchstens eine | gilt 30 Minuten; die Zeile bleibt bis Annahme, Abbruch oder zur nächsten Einladung | ja |
| `matches` | beide Spieler, Ergebnis, Analyse und Karten | bleibt für den Gegner auch nach dem Löschen; ganz weg, sobald beide ihr Konto gelöscht haben | ja, ohne die id des Gegners |
| `match_seats` | Sicht je Platz, letztes Lebenszeichen | die eigene Zeile bis zum Löschen des Kontos | ja, der eigene Platz; die Sicht nur bei laufenden Matches. Danach stehen Karten, Hände und Entscheidungen in `matches.record`; es fehlen nur Zeitbank und Revanche-Angebote |
| `match_secrets` | vollständiger Spielzustand mit Deck, nur für den Server | wird nicht von selbst entfernt | nein: enthält Deck und Karten des Gegners; nach dem Match steht beides in `matches.record` |
| `reports` | Meldungen über und von Spielern, für den Betreiber | bis einer der beiden sein Konto löscht | ja, die eigenen Meldungen. Meldungen anderer nicht: Wer nach jedem Match exportiert, sähe schon an der Zahl, wer gemeldet hat |
| `fair_play` | Spielqualität und Bedenkzeiten der letzten 20 Matches je Format-Typ, Hinweis, Sperre | | ja, ohne die Notiz des Betreibers (kann Angaben über andere enthalten) |
| `friendships`, `friend_links` | Freundschaften und Anfragen; persönlicher Freundes-Link | bis zum Beenden bzw. zu einem neuen Link | ja, Freunde mit Namen, ohne id |
| `group_members`, `group_set_progress` | Mitgliedschaft und Rolle; Übungsstand je Spot-Set | Mitgliedschaft bis zum Verlassen der Gruppe, Übungsstand bis zum Löschen von Set, Gruppe oder Konto | ja, ohne andere Mitglieder; Namen von Gruppe und Set nur als Mitglied |
| `weekly_entries` | Antworten und Bedenkzeiten der Wochen-Challenge, für die Wertung | | ja |

Ohne Personenbezug: `groups`, `group_invites`, `group_sets` (Inhalte der Gruppe, verschwinden mit dem letzten Mitglied)
und `weekly` (Spots und anonyme Verteilung der Antworten).

**Datenexport** (`src/core/export.js`, Knopf auf `/konto`): eine JSON-Datei, deren Felder wie die Tabellen heißen (`profile` =
`profiles`). Profil, Fortschritt, Entscheidungen, Matches und eigene Plätze liest der Browser mit den Rechten des
Nutzers, den Rest liefert `export_account()` (`security definer`, nur für `auth.uid()`), weil diese Tabellen für Browser
gesperrt sind. Schlägt eine Abfrage fehl, entsteht keine Datei. Was fehlt, steht mit Grund in der Datei selbst
(`omitted`), bei allen gleich, damit das Feld nichts über den Einzelfall verrät; Auskunft darüber gibt der Betreiber auf
Anfrage. Der Test führt den Export in PGlite aus und vergleicht ihn Spalte für Spalte mit den Tabellen: Eine neue Spalte
lässt ihn scheitern, bis entschieden ist, ob sie in den Export gehört.

**Konto löschen** (`delete_account()`) entfernt den Auth-Nutzer; alle Zeilen mit seiner id folgen per `on delete cascade`.
Danach bleibt:

- in `matches` der Gegner die Nutzer-id ohne Namen (`players`), der Name wird zu „Gelöschtes Konto“; die Analyse behält
  Karten, Entscheidungen und Bedenkzeiten, damit der Gegner sein Match weiter ansehen kann. Löscht auch er sein Konto,
  verschwindet das Match mit allem, was daran hängt,
- in `match_secrets` bei einem noch laufenden Match die Nutzer-id ohne Namen, bis der Gegner das Match beendet; dann
  entfernt `online_save()` den Spielzustand,
- der Speicherstand im Browser.

Der Name steht je Match an vier Stellen: Liste (`matches.names`), Analyse (`matches.record`), Sicht des Gegners
(`match_seats.view`: `opp` und, nach dem Matchende, `record`) und Spielzustand (`match_secrets.state`).
`delete_account()` sperrt zuerst den Spielzustand, wie `online_save()`, und erhöht dessen `version`. Ein Zug, der noch mit
dem alten Stand rechnet, lässt sich dann nicht mehr speichern; die Edge Function liest neu und findet „Gelöschtes Konto“.
Das gilt seit der Migration `20261225120000_konto_loeschen.sql` (#95). Reste aus vorher gelöschten Konten gibt es
nicht (in Produktion gezählt am 26.12.2026, #103). Wer ein Konto im Supabase-Dashboard löscht, umgeht
`delete_account()`: Der Name bleibt dann stehen.

**Abweichungen von der Datenschutzerklärung** (`src/web/pages/Legal.jsx`, Texte: #23): IP-Adresse und
Browserkennung der Sitzungen bei Supabase nennt sie bei den gespeicherten Daten nicht, nur als Lücke des Exports.

## Konzept-Lektionen

`/lernen/lektion/:id` (`src/web/pages/Lesson.jsx`, erst beim Öffnen geladen): Verstehen, Beispiel mit Range-Matrix,
drei Kontrollfragen, Übung mit genau zehn verschiedenen Spots aus `makeSpot` (`src/core/spots.js`).

- **Inhalt** (`src/core/lessons.js`): Je Lektion berechnet `facts()` die Zahlen aus den Solver-Daten, die Texte setzen
  sie ein. Hände zählen mit ihrer Reichweite (Startgewicht mal eigene Strategie auf dem Weg), weil Hände, die einen
  Knoten nie erreichen, in den Daten nur eine Platzhalter-Strategie haben. `test/lessons.test.js` prüft jede
  qualitative Aussage gegen `public/data`; nach einem neuen Solver-Lauf zeigt ein roter Test, welcher Text nicht mehr stimmt.
- **Daten:** Range-Vorteil lädt die Flops A♠7♦2♣ und 7♥6♥5♣, Einsatzgrößen den Flop A♠7♦2♣ und `river-data.json`, die
  übrigen nur `river-data.json`. Aussagen zu Einsatzgrößen stammen vom River, weil das Flop-Modell Turn und River nicht ausspielt.
- **Übung:** Filter nach Situation, Board und Hand (Equity, Paar, Karten der Flush-Farbe). Zwischen Check oder Fold und
  der besten anderen Option liegen mindestens 0,15 BB. Beim Range-Vorteil sind beide Flop-Größen zu einer Option „C-Bet“
  zusammengefasst (EV der besseren Größe); bei Call oder Fold bleiben Hände weg, für die nur ein Raise richtig wäre. Antworten zählen für die Statistik, nicht für das Rating.
- **Fortschritt** (`src/core/lessonlist.js`): Abschnitt `lessons` im Speicherstand, je Lektion `read`, `quiz` (alle drei
  Fragen richtig) und `best` (beste Übung, 0 bis 10). Abgeschlossen heißt: `quiz` und mindestens eine beendete Übung.
  Der Abschnitt ist additiv, die Schema-Version bleibt 2: `normalize()` ergänzt ihn bei alten Ständen. Beim
  Zusammenführen zählt je Feld der weitere Fortschritt.

## Messung

`scripts/measure.js` liest `expl` aus `flop/index.json`, `turn/index.json` und `river-data.json` und rechnet
Maximum, Median und das nach `w` (Häufigkeit des Boards) gewichtete Mittel; dazu die gzip-Größe des Einstiegs aus
`dist/`, und einen SHA-256 über alle Dateien in `public/data` als Stand der Solver-Daten. Verfahren und
Annahmeregel: `EXPERIMENTS.md`.

`scripts/release-notes.js` macht aus `BASELINE.md` die Kennzahlen für ein Release: die Tabelle der Lösungsgüte mit
Datum, Commit und Stand der Solver-Daten und die oberste Zeile der Tabelle „Startdownload“. Es rechnet die Lösungsgüte
aus den aktuellen Daten nach und bricht bei einer Abweichung über die Rundung (vier Nachkommastellen) hinaus ab, ebenso
bei fehlenden Tabellen oder einer Version, die nicht zu `package.json` passt. Ablauf: `CLAUDE.md`, „Milestone
abschließen“.

## „Warum?“ in der Analyse

`src/core/why.js` begründet jede Entscheidung in Flop, River und Preflop-Duell aus den Solver-Daten (Roadmap 05, C-02;
der Turn hat den Abschnitt noch nicht). Das Modul ist rein: `postflopWhy()` und `duelWhy()` bekommen Lösung, Knoten,
Hand, EVs und Wahl und liefern Zahlen und fertige Sätze; `whyBlock()` in `src/modes/dom.js` zeigt sie an. Scheitert die
Rechnung, steht dort ein kurzer Hinweis, die übrige Analyse bleibt.

**Zahlen**

| Größe | Rechnung |
|---|---|
| Range des Bots | Startgewicht mal seine Strategie an den Knoten auf dem gespielten Weg, an denen er handelt; Kombos mit deinen Karten zählen nicht. Duell: 169 Klassen, gewichtet mit den im Schnitt möglichen Kombos (`CPT`). |
| River: seltene Züge | Der Solver wertet die River-EVs mit Zittern aus (`EPS_EV` = 0,005). Die Range rechnet dasselbe Zittern mit, sonst passten Preis und EV-Tabelle nicht zusammen. Die Modell-Zeile nennt das immer, ab 10 % Anteil zusätzlich der Text. |
| Leere Range | Kommt der Bot nach den gerundeten Strategien (ohne Zittern) mit keiner möglichen Hand an den Knoten, sagt der Text das und zeigt keine Verteilung. |
| Equity | River: gewonnen 1, Split ½, verloren 0. Flop: exakt über alle 990 Turn-/River-Karten je Kombo. Duell: Klassen-Equity `EQ`. |
| Verteilung | River: schlägst du / Split Pot / schlagen dich. Flop und Duell: Anteil der Range je Equity-Band (0–20, 20–40, 40–60, 60–80, 80–100 %; die untere Grenze gehört dazu). |
| Preis | Nur wenn ein Call die Setzrunden beendet: Kosten ÷ Pot nach dem Call. Verglichen mit der Equity (River, All-in) oder mit dem Anteil, den das Modell nach Equity-Realisierung (`fR`) rechnet (Flop, übriges Duell). |
| Reaktion | Gewichtete Anteile von Fold, Call und Raise auf deine Bet, für deine Wahl und die beste Option; dazu deine Equity gegen die Hände, die weitermachen. |
| Blocker | Anteil der Kombos, den deine Karten aus einer Gruppe entfernen. Bei einer eigenen Bet: weitermachen gegen folden. Gegen eine Bet am River: Hände, die dich schlagen, gegen Hände, die du schlägst. |

Prozente sind gerundet; „0 %“ und „100 %“ stehen nur, wenn der Wert exakt ist, sonst „unter 1 %“ oder „über 99 %“ (mit
einer Nachkommastelle „unter 0,1 %“ und „über 99,9 %“). Die Strategien in den Daten sind auf ganze Prozent gerundet
(Duell: Promille).

**Wann ein Satz erscheint**

| Satz | Bedingung |
|---|---|
| Equity im Schnitt | Flop und Duell ohne Preis-Satz; am Flop nicht vor der ersten Aktion des Bots (dann steht die Zahl am Anfang der Analyse) |
| Call bringt mehr / weniger als Fold | EV-Tabelle und eigene Rechnung sehen denselben Sieger, beide mit mindestens 0,03 BB Abstand; liegt die eigene Rechnung darunter, muss sie die Tabelle auf 0,01 BB treffen |
| Call und Fold praktisch gleich gut | Tabelle unter 0,03 BB, eigene Rechnung unter 0,1 BB Abstand |
| „es gilt die Tabelle“ | sonst (gerundete Strategien bei dünnen Ranges); dann kein Schluss aus dem Preis |
| Reaktion | Nach deinem Zug entscheidet der Bot, und der Zug ist weder Check noch Call noch Fold |
| „weniger verlässlich“ | Deine Range spielt den Zug in der Lösung unter 0,5 % |
| Blocker | Unterschied der Gruppen mindestens 5 Prozentpunkte, jede Gruppe mindestens 5 % der Range; am River gegen eine Bet nur, wenn sich deine Equity auch in die genannte Richtung ändert |

**Einordnung.** Beste Option und Gleichstand kommen aus `judge()` in `rating.js`. Erklärt wird der Abstand der besten
Option zu deiner Wahl, bei richtiger Wahl der zur nächstbesten. Es gilt die erste zutreffende Regel:

| Regel | Beste Option gegen | Bedingung | Aussage |
|---|---|---|---|
| `gleich` | – | deine Wahl liegt unter 0,03 BB hinter der besten, eine weitere Option auch | praktisch gleich gut |
| `preis+` | Call gegen Fold | Preis-Satz sagt „mehr“ | Equity bzw. geschätzter Anteil und Preis |
| `preis-` | Fold gegen Call | Preis-Satz sagt „weniger“ | dieselben Zahlen |
| `fold-raise` | Fold gegen Bet/Raise | Equity gegen weitermachende Hände unter 50 % | Folds und diese Equity reichen nicht |
| `passiv` | Check/Call gegen Bet/Raise | diese Equity unter 50 % und mindestens 2 Punkte unter der gegen alle Hände | beide Equity-Werte |
| `schwach` | Check/Call gegen Bet/Raise | diese Equity unter 50 % | Folds und diese Equity |
| `probe` | Check gegen Bet | Bot setzt nach dem Check mit mindestens 25 % und öfter, als er auf die Bet foldet | beide Häufigkeiten |
| `groesse` | Bet gegen andere Größe | auf beide Größen macht der Bot mit Händen weiter, und bei der besseren foldet er mindestens 0,5 Punkte mehr oder deine Equity gegen den Rest ist mindestens 0,5 Punkte höher; sonst Regel `ev` | Folds und Equity je Größe |
| `value` | Bet/Raise gegen Check/Call/Fold | Equity gegen weitermachende Hände mindestens 50 % | diese Equity; am River „Value-Bet“ ab 52 %, wenn weniger als die Hälfte davon Split Pots sind |
| `folds` | Bet/Raise gegen Check/Call/Fold | darunter, und der Bot foldet einen Teil | Folds und Equity; am River „Bluff“, wenn die Equity unter 20 % liegt |
| `alle-folden` | Bet/Raise | der Bot foldet alles | genau das |
| `ev` | alles andere | – | nur der EV-Abstand, ausdrücklich ohne einzelnen Hauptgrund; bei Call gegen Fold mit dem Hinweis, dass die gerundeten Strategien für die Preis-Rechnung zu ungenau sind |

Laufzeit der Flop-Equity gegen alle Kombos: 40 bis 66 ms je Hand (22.12.2026, Windows 11, Node, fünf Hände mit
`flopEquities()`, Skript nicht im Repo), einmal je Hand gerechnet. `test/why.test.js` prüft die Regeln mit Handrechnungen und vergleicht über
alle River-Spots, fünf Flop-Boards und das Duell mit EV-Tabelle und Einstufung. Stand 22.12.2026
(`node --test test/why.test.js`, 2 799 River-Entscheidungen, davon 1 996 mit Preis; der Test prüft
Grenzen und gibt die Zahlen nicht aus): Der aus dem Anteil gerechnete
Call-EV weicht am River im Median um 0,08 % des Pots von der Tabelle ab, bei 90 % um höchstens 1,2 %; in 9 Fällen
zieht der Preis-Satz deshalb keinen Schluss.

## Wenn etwas abstürzt

Ohne Fehlergrenze entfernt React bei jedem Fehler die ganze Oberfläche; im dunklen Design bleibt eine schwarze Seite.

- **Cache-Regel:** Vercel schickt die Kopfzeilen aus `vercel.json` auch mit einem 404. Dateien unter `/assets/` haben deshalb
  `must-revalidate` statt `immutable`: Wer genau während eines Deploys lud, behielt sonst ein Jahr lang „nicht gefunden“
  im Browser-Cache und sah eine schwarze Seite (22.12.2026).
- **Neu laden** holt die fehlende Datei zuerst am Browser-Cache vorbei.
- **Nachgeladene Datei fehlt** (offener Tab nach einem Deploy): `src/web/ErrorBoundary.jsx` lädt die Seite einmal neu,
  höchstens einmal je Minute (`src/core/recover.js`), sonst erscheint eine Meldung.
- **Fehler beim Zeichnen:** Meldung mit „Neu laden“ und „Fortschritt sichern“. Die Grenze liegt um den Seiteninhalt (die
  Navigation bleibt) und um die ganze App.
- **App startet gar nicht:** Das Skript in `index.html` lädt einmal neu oder zeigt einen Hinweis.
- **Beschädigter Speicherstand:** `normalize()` ersetzt leere Felder und solche der falschen Art durch den Standardwert.

## Toter Code

Seit 25.12.2026 (#11). `npm run knip` meldet unbenutzte Dateien, Exporte und Abhängigkeiten und läuft im CI-Job `lint`.
Konfiguration: `knip.json`.

- **Einstiege:** App, Edge Functions, Tests sowie die Dateien in `solver/` und `scripts/` namentlich. Ein neues Skript mit
  Eintrag in `package.json` findet knip von selbst; seine Exporte prüft es erst, wenn das Skript auch in `entry` steht.
- **Exporte, die nur Tests nutzen,** gelten als genutzt und bleiben. Nur in der eigenen Datei genutzt: `export` weglassen.
- **Nur von einer Edge Function genutzt:** Die Functions importieren die Kopie in `_shared`, die knip nicht prüft. Fehlt ein
  Test, meldet knip das Original in `src/core` deshalb fälschlich als unbenutzt. Dann einen Test schreiben, nicht löschen.
  Umgekehrt meldet knip keine Kopie, die keine Function mehr braucht; die Liste `FILES` in `scripts/sync-functions.js`
  von Hand kurz halten.
- **Ausnahme `npm`:** knip liest das Präfix der Deno-Importe (`npm:@supabase/supabase-js@2`) als Paketnamen.
- **`"node": false`:** Das Node-Plugin nähme jede Datei in jedem `test/` als Einstieg, auch in den Worktrees unter
  `.claude/`, und übersähe unbenutzte Hilfsdateien der Tests.

## Dateien

| Bereich | Dateien | Getestet in |
|---|---|---|
| Handbewertung | `src/core/evaluator.js` (einzige für App und Solver), `cards.js`, `equity.js` | `test/evaluator.test.js` (1 Mio. Hände gegen `reference-evaluator.js`) |
| Bewertung, Rating | `src/core/rating.js` | `test/rating.test.js` |
| Preflop, Push/Fold, HU-Baum | `src/core/preflop.js`, `pushfold.js`, `hutree.js`, `ranges.js`, `potodds.js` | `test/misc.test.js`, `test/solver-data.test.js` |
| Flop-Auswahl | `src/core/flops.js` | `test/flops.test.js` |
| Spots | `src/core/spots.js` | `test/community.test.js` |
| „Gezielt üben“ | `src/core/focus.js`, `src/modes/focus.js` | `test/focus.test.js`, `test/focus-modes.test.js` (Flop, Turn, River mit nachgebautem DOM) |
| Konzept-Lektionen | `src/core/lessons.js`, `lessonlist.js` | `test/lessons.test.js` |
| „Warum?“ in der Analyse | `src/core/why.js` (Regeln oben) | `test/why.test.js` |
| Speicherstand, Sync | `src/core/storage.js`, `sync.js` | `test/storage.test.js`, `test/sync.test.js` |
| Neuladen nach Fehlern | `src/core/recover.js`, `src/web/ErrorBoundary.jsx`, Startskript in `index.html` | `test/recover.test.js` (nur die Regeln) |
| Wiederholungsplan | `src/core/schedule.js` | `test/schedule.test.js`, `test/sync.test.js` |
| Tagesziel, Wochenübersicht | `src/core/goal.js`, `src/web/pages/Stats.jsx` | `test/goal.test.js` |
| Fehler-Training, Texte aus dem Speicherstand maskiert (`esc()`) | `src/modes/review.js`, `dom.js` | `test/dom.test.js` |
| Online, Community | `src/core/online.js`, `community.js` | `test/online.test.js`, `test/community.test.js` |
| Tisch mit Bots (Preflop und ganze Hände) | `src/core/table.js`, `tablebots.js` | `test/table.test.js` |
| Online, Browser und Server zusammen | `src/modes/online.js`, `supabase/functions/online/` | `test/online-server.test.js` |
| Turn-Solver | `solver/turnsolve.js` | `test/turnsolver.test.js` |
| Solver-Daten | `public/data/` | `test/solver-data.test.js` (Struktur, Grenzen der Lösungsgüte) |
| Messung | `scripts/measure.js` | `test/measure.test.js` |
| Release-Notes | `scripts/release-notes.js` | `test/release-notes.test.js` |
| Texte aus dem Speicherstand maskiert (`esc()`) | `src/modes/dom.js`, Spielmodi, `backup.js` | `test/escape.test.js` |
| Datenbank | `supabase/migrations/` | `test/database.test.js`, `test/rls.test.js`, `supabase/tests/` |
| Datenexport, Konto löschen | `src/core/export.js`, `export_account()`, `delete_account()` | `test/datenschutz.test.js` (Inhalt und Reste; nicht der Klickweg) |
| Übrige Modi, Oberfläche | `src/modes/`, `src/web/` | nicht getestet (#35) |
