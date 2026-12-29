-- Ganze Hände mit Bots: zwei Menschen und ein bis vier Bots, gesetzt wird auch auf Flop, Turn und River (Entscheidung vom
-- 29.12.2026 in docs/ROADMAP.md). Warteschlange, Matches und Einladungen kennen damit vier weitere Formate. Wie am
-- Preflop-Tisch (20261227000000_preflop_tisch.sql) enthalten matches.players und match_seats nur die zwei Menschen;
-- Row Level Security, Datenexport und Konto löschen gelten unverändert.
-- Keine Tabelle, Spalte oder Zeile ändert sich. Vor der Edge Function einspielen: Ohne die Migration scheitert die Suche
-- nach einem Tisch mit ganzen Händen, alle anderen Formate laufen weiter.
--
-- Zurücknehmen: dieselben drei Prüfungen wieder ohne full3 bis full6 anlegen, wie in 20261227000000_preflop_tisch.sql. Dafür
-- dürfen keine Zeilen mit den neuen Formaten mehr da sein; gespielte Matches vorher nur nach Rücksprache löschen.

alter table public.online_queue drop constraint if exists online_queue_format_check;
alter table public.online_queue add constraint online_queue_format_check
  check (format in ('pf10', 'pf15', 'pf20', 'duel', 'table3', 'table4', 'table5', 'table6', 'full3', 'full4', 'full5', 'full6'));
alter table public.matches drop constraint if exists matches_format_check;
alter table public.matches add constraint matches_format_check
  check (format in ('pf10', 'pf15', 'pf20', 'duel', 'table3', 'table4', 'table5', 'table6', 'full3', 'full4', 'full5', 'full6'));
alter table public.challenges drop constraint if exists challenges_format_check;
alter table public.challenges add constraint challenges_format_check
  check (format in ('pf10', 'pf15', 'pf20', 'duel', 'table3', 'table4', 'table5', 'table6', 'full3', 'full4', 'full5', 'full6'));
