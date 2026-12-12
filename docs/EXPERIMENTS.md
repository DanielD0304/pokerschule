# Experimente: Protokoll und Log

Jede Änderung, die die Kennzahl ändern kann, wird nach diesem Protokoll gemessen und in
[`experiments/log.csv`](experiments/log.csv) eingetragen, auch wenn sie nichts bringt. Ein verworfenes Experiment
ist ein Ergebnis.

Betroffen sind: Solver-Skripte (`solver/`), Spielbäume und Einsatzgrößen, Iterationszahlen, die vorberechneten
Daten (`public/data/`), die Bewertung einer Entscheidung (`grade()`, `accuracy()`), das Rating (`eloDelta()`,
`K_DIFF`, `difficulty()`), die Spot-Auswahl und alles, was den Startdownload deutlich ändert.

## Kennzahl

- **Lösungsgüte** je Stufe (Flop, Turn, River): Maximum, Median und Mittel nach Häufigkeit, in % des Pots.
  Kommt aus dem Feld `expl` der Solver-Daten (Best Response gegen die gespeicherte Strategie im jeweiligen Baum).
- **Startdownload:** JS und CSS, die `dist/index.html` direkt einbindet, gzip Stufe 9, in KB.

Befehl: `npm run build && npm run measure` (Tabelle) bzw. `npm run measure -- --csv` (Spalten `daten` bis `start_kb`
für das Log). Neben dem Commit steht im Log immer der Stand der Solver-Daten (`daten`), damit eine Messung auch dann
eindeutig ist, wenn Daten auf einem anderen Branch neu erzeugt wurden.

Die Lösungsgüte gilt nur im Rahmen des jeweiligen Modells (siehe README, „Grenzen der Modelle“). Wie groß der Fehler
durch die Modellvereinfachung selbst ist, misst #29.

## Ablauf

1. **Vorher aufschreiben** (im Issue): Was soll sich ändern, welche Stufe, erwartete Richtung und Größe.
2. **Basis messen** auf `main`: `npm run measure -- --csv`, Zeile mit `variante=basis` ins Log.
3. **Änderung bauen.** Daten nur über die `npm run solve:*`-Befehle erzeugen, nie von Hand.
4. **Nachher messen**, gleiche Befehle, Zeile mit der Variante ins Log.
5. **Entscheiden** nach der Annahmeregel, Entscheidung und Gründe ins Log und in die PR-Beschreibung.
6. Bei Annahme: `npm run functions:sync`, `docs/BASELINE.md` nachziehen.

## Annahmeregel (festgelegt am 12.12.2026, vor der ersten Messung)

Eine Änderung an Solver oder Daten wird angenommen, wenn alle Punkte gelten:

1. Keine Stufe wird beim **Maximum** schlechter als vorher plus 0,005 Prozentpunkte (Rauschen durch Zittern und
   Iterationsreihenfolge).
2. Die Stufe, auf die die Änderung zielt, wird beim **Median** besser, oder die Änderung erweitert den Inhalt
   (neue Spots) und hält dabei die Grenzen aus `test/solver-data.test.js` ein.
3. `npm test` grün, die Grenzen in `test/solver-data.test.js` unverändert.
4. Der Startdownload bleibt unter 500 KB.

Änderungen an Bewertung oder Rating (z. B. `K_DIFF`) ändern die Lösungsgüte nicht. Für sie gilt: Verfahren und
Zielgröße stehen vorher im Issue und hier im Abschnitt „Weitere Messverfahren“; angenommen wird, was die vorher
genannte Zielgröße erreicht.

Wer die Annahmeregel ändern will, trägt das vorher in `docs/ROADMAP.md` unter „Entscheidungen“ ein.

## Weitere Messverfahren

Kommen mit den Issues dazu: Kalibrierung von `K_DIFF.turn` (#28), Modellfehler der Flop-Bewertung (#29),
Antwortzeit der Edge Function (#25).

## Log

Spalten von `experiments/log.csv`:

| Spalte | Inhalt |
|---|---|
| datum, commit | wann, auf welchem Code-Stand |
| daten | Stand der Solver-Daten: SHA-256 über `public/data` (12 Zeichen, `npm run measure` gibt ihn aus) |
| issue | wofür |
| variante | `basis` oder kurze Bezeichnung der Änderung |
| flop_max, flop_median | Lösungsgüte Flop in % des Pots |
| turn_max, turn_median, turn_mittel | Lösungsgüte Turn |
| river_max, river_median | Lösungsgüte River |
| start_kb | Startdownload gzip in KB (leer, wenn kein Build) |
| entscheidung | `basis`, `angenommen` oder `verworfen` |
| gruende | Punkte der Annahmeregel, die gelten oder nicht |
| notiz | Laufzeit der Solver, Besonderheiten |
