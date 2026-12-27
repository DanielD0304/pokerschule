-- Preflop-Tisch: zwei Menschen und ein bis vier Bots (Entscheidung vom 27.12.2026 in docs/ROADMAP.md).
-- Warteschlange, Matches und Einladungen kennen damit vier weitere Formate. Bots haben kein Konto: matches.players und
-- match_seats enthalten weiter genau die zwei Menschen, Row Level Security, Datenexport und Konto löschen gelten unverändert.
-- Keine Tabelle, Spalte oder Zeile ändert sich. Vor der Edge Function einspielen: Ohne die Migration scheitert die Suche
-- nach einem Tisch mit Bots, alle anderen Formate laufen weiter.
--
-- Zurücknehmen: dieselben drei Prüfungen wieder mit ('pf10', 'pf15', 'pf20', 'duel') anlegen. Dafür dürfen keine Zeilen mit
-- den neuen Formaten mehr da sein; gespielte Matches am Tisch vorher nur nach Rücksprache löschen.

alter table public.online_queue drop constraint if exists online_queue_format_check;
alter table public.online_queue add constraint online_queue_format_check
  check (format in ('pf10', 'pf15', 'pf20', 'duel', 'table3', 'table4', 'table5', 'table6'));
alter table public.matches drop constraint if exists matches_format_check;
alter table public.matches add constraint matches_format_check
  check (format in ('pf10', 'pf15', 'pf20', 'duel', 'table3', 'table4', 'table5', 'table6'));
alter table public.challenges drop constraint if exists challenges_format_check;
alter table public.challenges add constraint challenges_format_check
  check (format in ('pf10', 'pf15', 'pf20', 'duel', 'table3', 'table4', 'table5', 'table6'));
