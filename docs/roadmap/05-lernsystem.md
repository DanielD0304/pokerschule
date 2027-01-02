# 05 · Lernsystem

Lastenheft: **C-01** (Muss), **C-02**, **C-03**, **C-06** (Soll), **C-04**, **C-05** (Kann), Phase 2

## Ziel

Aus einem Trainer wird eine Schule: Einsteiger verstehen nicht nur, *was* richtig ist, sondern *warum*, und üben automatisch das, was sie am meisten brauchen.

## C-01 · Konzept-Lektionen

Fünf kurze Lektionen, jeweils 5–8 Minuten, mit interaktiven Beispielen und direkt verknüpften Spots zum Üben.

| Lektion | Kernidee | Verknüpfte Spots |
|---|---|---|
| Range-Vorteil | Wer mehr starke Hände auf einem Board hat, darf öfter setzen | Flop: C-Bet auf A72 gegen 765 |
| Blocker | Karten in deiner Hand verändern die Hände des Gegners | River: Call gegen ein Overbet und Bluff, je mit und ohne Karte der Flush-Farbe |
| Polarisierung | Groß setzen mit sehr starken Händen und Bluffs, mittlere Hände checken | River: Overbet oder Check |
| Mindestverteidigung | Wie oft man gegen eine Einsatzgröße mindestens weitermachen muss | River: Bluff-Catching gegen ⅓ und ¾ Pot |
| Einsatzgrößen | Gute Hände klein bis mittel, sehr starke und ein Teil der Bluffs groß | River: Größe nach einem Check wählen |

Geändert am 22.12.2026 bei der Umsetzung (#13): Die ersten Ideen „Bluff mit Ass-Blocker“ und „klein mit Range-Vorteil“ lassen sich mit den Solver-Daten nicht belegen. Die Lektionen lehren deshalb, was die Daten zeigen (Tabelle), und die Übung zu Einsatzgrößen nutzt nur den exakt gelösten River.

Aufbau jeder Lektion: kurze Erklärung → interaktives Beispiel (Range-Matrix zum Antippen) → drei Kontrollfragen → „Jetzt üben“ mit 10 passenden Spots. Fortschritt pro Lektion wird gespeichert.

## C-02 · „Warum“-Erklärung je Entscheidung

Die Analyse bekommt einen Abschnitt „Warum?“, der aus den Daten erzeugt wird:

- **Equity-Verteilung:** Histogramm, wie deine Hand gegen die Range des Gegners steht („Du schlägst 64 % seiner Range“).
- **Blocker:** „Dein Ass-Kreuz blockiert 30 % seiner Nut-Flushes.“
- **Reaktion der Gegner-Range:** „Auf ¾ Pot foldet er 48 % seiner Hände, callt 41 %, erhöht 11 %.“
- **Einordnung:** Ein Satz in Klartext, z. B. „Deine Hand ist zu schwach zum Value-Bet, aber stark genug zum Callen: Check ist am besten.“

Die Texte folgen festen Regeln aus den Zahlen, damit sie nachprüfbar bleiben. Keine freie Textgenerierung.

## C-03 · Adaptive Spot-Auswahl

- Situationen mit hohem EV-Verlust kommen häufiger (Gewichtung nach dem Leck-Ranking der Statistik).
- Mischung: 60 % Schwächen, 30 % normale Spots, 10 % Wiederholung bereits gemeisterter Fehler.
- Schalter „Gezielt üben“ in jedem Trainingsmodus; die Startseite schlägt das Tages-Training vor.

Umgesetzt am 02.01.2027 (#15) für Flop, Turn und River. Arena und Duell sind ganze Partien und haben keinen Schalter. Ein gemeisterter Fehler kommt als Situation wieder, nicht als dieselbe Hand, weil die Karten nach dem Meistern nicht gespeichert bleiben. Regeln: `docs/DETAILS.md`.

## C-04 · Wiederholung mit Fälligkeitsdaten

- Das Fehler-Training wechselt von drei Boxen zu Abständen wie bei Lernkarten: 1 Tag, 3 Tage, 7 Tage, 21 Tage.
- Die Startseite zeigt „5 Fehler heute fällig“.
- Optional: Export als Anki-Deck (Vorderseite Situation, Rückseite Lösung mit EV-Tabelle).

## C-05 · Wochen-Lernplan

- Tagesziel wählbar (z. B. 20 Entscheidungen oder 10 Minuten), Serie wie heute in der Seitenleiste.
- Wochenübersicht mit erreichten Tagen.
- Keine Push-Benachrichtigungen ohne ausdrückliche Zustimmung.

Umgesetzt am 02.01.2027 (#19): Tagesziel in Entscheidungen oder aktiven Minuten, Stand von heute in der Seitenleiste, Wochenübersicht der letzten vier Wochen auf `/statistik`. Benachrichtigungen gibt es keine. Regeln: `docs/DETAILS.md`.

## C-06 · Spot per Link teilen

- Knopf „Teilen“ in jeder Analyse erzeugt einen Link mit Karten, Linie, eigener Wahl und Lösung.
- Der Link funktioniert ohne Konto und ohne Server: Der Spot ist kompakt in der Adresse kodiert.
- Wer den Link öffnet, sieht zuerst die Frage, dann die Lösung („Was hättest du gemacht?“).

Umgesetzt am 02.01.2027 (#20) für Flop, River und Preflop-Duell, die Situationen, die `src/core/spots.js` kennt. Die Lösung steht nicht im Link, sondern wird aus den Solver-Daten nachgerechnet; so lässt sie sich nicht fälschen, und der Link bleibt kurz (etwa 25 Zeichen). Turn, Arena und Fehler-Training haben noch keinen Knopf. Regeln: `docs/DETAILS.md`.

## Abnahmekriterien

- Fünf Konzept-Lektionen mit verknüpften Spots (Lastenheft Phase 2).
- „Warum“-Abschnitt in Flop, River und Duell vorhanden.
- Ein geteilter Link zeigt denselben Spot auf einem anderen Gerät.
- Gate 2: Test mit 20–50 Einsteigern, Auswertung von Verständlichkeit und Wiederkehr.

## Aufwand

- C-01 2–3 Wochen (vor allem Inhalte), C-02 1–2 Wochen, C-03 1 Woche, C-04 1 Woche, C-05 und C-06 je 3–5 Tage.
