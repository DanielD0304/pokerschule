# Sicherheit

## Eine Lücke melden

Bitte nicht als öffentliches Issue. Der vertrauliche Weg ist die Meldung über GitHub:
[Schwachstelle melden](https://github.com/DanielD0304/pokerschule/security/advisories/new)
(Reiter „Security“, „Report a vulnerability“, GitHub-Konto nötig). Die Meldung sieht nur der Betreiber.

*English: please report vulnerabilities privately via the link above, not as a public issue.*

Hilfreich sind: betroffene Seite oder Datei, Schritte zum Nachstellen, mögliche Folgen. Bitte keine echten Daten
anderer Nutzer mitschicken.

## Was du erwarten kannst

Pokerschule ist ein privates Projekt einer einzelnen Person. Eine erste Antwort kommt in der Regel innerhalb von
7 Tagen. Nach der Behebung wird die Lücke auf Wunsch mit deinem Namen veröffentlicht. Eine Belohnung gibt es nicht.

## Unterstützte Version

Nur der aktuelle Stand: der Branch `main` und die Website <https://pokerschule.vercel.app>.

## Regeln beim Testen

- Nur eigene Testkonten verwenden, nicht auf Daten anderer zugreifen und nichts verändern oder löschen.
- Keine Lasttests und keine automatisierten Massenanfragen.
- Der `anon`-Schlüssel von Supabase im ausgelieferten JavaScript ist öffentlich und kein Fund. Eine Lücke ist, wenn man
  damit fremde Daten lesen oder ändern kann (Zugriffsregeln: `supabase/migrations/`, `test/rls.test.js`).

Welche Daten gespeichert werden, steht in [docs/DETAILS.md](docs/DETAILS.md), Abschnitt „Datenschutz“.
