-- Konto löschen entfernt den Namen überall aus den Matches der Gegner (Issue #95, Regel 3 in CLAUDE.md).
-- Bisher blieb er stehen: in der Analyse beendeter Matches, die in der Sicht des Gegners steckt (match_seats.view.record),
-- und im Spielzustand laufender Matches (match_secrets.state). Von dort kam er nach dem Matchende in die Analyse zurück.
-- Löscht auch der zweite Spieler sein Konto, verschwindet das Match ganz: Niemand kann es dann noch ansehen oder beenden.
-- Ersetzt nur zwei Funktionen: keine Tabelle, Spalte oder Zeile ändert sich. Reste aus Konten, die vor dieser Migration
-- gelöscht wurden, bleiben also. Läuft so ein Match noch, kommt der alte Name bei dessen Ende sogar in die Analyse;
-- deshalb erst nach dieser Migration bereinigen, als eigener Schritt nach Rücksprache (#103).
-- Die Reihenfolge zum Veröffentlichen der Website und der Edge Functions ist egal.
--
-- Zurücknehmen: die Blöcke „create function public.online_save“ (als „create or replace“) und
-- „create or replace function public.delete_account“ aus 20261010000000_online.sql noch einmal ausführen.

-- ---------- Konto löschen ----------
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); gone constant jsonb := '"Gelöschtes Konto"';
begin
  if uid is null then raise exception 'nicht angemeldet'; end if;
  -- Zuerst die Spielzustände sperren, wie online_save(): Ein Zug, der gerade gespeichert wird, ist danach fertig und
  -- wird mit bereinigt; jeder spätere wartet und scheitert an der erhöhten Version.
  perform 1 from public.match_secrets s
   where s.match_id in (select m.id from public.matches m where uid = any (m.players))
   order by s.match_id for update;
  -- Ab hier kann kein neues Match mit diesem Konto mehr entstehen (Fremdschlüssel in match_seats). Der eigene Platz und
  -- alle übrigen Zeilen mit der id verschwinden mit.
  delete from auth.users where id = uid;
  -- Hat auch der Gegner sein Konto gelöscht, ist kein Platz mehr da: ganzes Match entfernen, der Spielzustand geht mit.
  delete from public.matches m where uid = any (m.players) and not exists (select 1 from public.match_seats s where s.match_id = m.id);
  -- Beendete Matches brauchen keinen Spielzustand mehr. In laufenden bleibt er, damit der Gegner sie beenden kann.
  delete from public.match_secrets where match_id in (select m.id from public.matches m where uid = any (m.players) and m.status = 'finished');
  update public.match_secrets s set version = s.version + 1,
    state = jsonb_set(s.state, array['players', (array_position(m.players, uid) - 1)::text, 'name'], gone, false)
    from public.matches m where m.id = s.match_id and uid = any (m.players);
  -- Sicht des Gegners: Kopfzeile und, nach dem Match, die Analyse
  update public.match_seats s set view = jsonb_set(jsonb_set(s.view, '{opp,name}', gone, false),
      array['record', 'players', (array_position(m.players, uid) - 1)::text, 'name'], gone, false)
    from public.matches m where m.id = s.match_id and uid = any (m.players);
  -- Match-Liste und veröffentlichte Analyse
  update public.matches m set names[array_position(m.players, uid)] = gone #>> '{}',
    record = jsonb_set(m.record, array['players', (array_position(m.players, uid) - 1)::text, 'name'], gone, false)
   where uid = any (m.players);
end $$;

-- ---------- Matchende gegen ein gelöschtes Konto ----------
-- Wie in 20261010000000_online.sql, neu ist nur der letzte Schritt beim Matchende.
create or replace function public.online_save(p_match uuid, p_version integer, p_state jsonb, p_views jsonb, p_finish jsonb default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare x jsonb;
begin
  update public.match_secrets set state = p_state, version = version + 1 where match_id = p_match and version = p_version;
  if not found then return false; end if;
  update public.match_seats set view = p_views -> seat::int, done = done or p_finish is not null where match_id = p_match;
  if p_finish is not null then
    update public.matches set status = 'finished', record = p_finish -> 'record', finished_at = now() where id = p_match;
    for x in select * from jsonb_array_elements(coalesce(p_finish -> 'online', '[]'::jsonb)) loop
      update public.profiles set online = jsonb_set(online, array[x ->> 'kind'], x -> 'value')
       where id = (x ->> 'id')::uuid;
    end loop;
    for x in select * from jsonb_array_elements(coalesce(p_finish -> 'fair', '[]'::jsonb)) loop
      insert into public.fair_play (user_id, recent, flag, flagged_at)
      values ((x ->> 'id')::uuid, jsonb_build_object(x ->> 'kind', x -> 'recent'), x ->> 'flag', case when x ->> 'flag' is not null then now() end)
      on conflict (user_id) do update set
        recent = public.fair_play.recent || excluded.recent,
        flag = coalesce(excluded.flag, public.fair_play.flag),
        flagged_at = coalesce(excluded.flagged_at, public.fair_play.flagged_at);
    end loop;
    -- Hat ein Spieler sein Konto während des Matches gelöscht, gibt es keine Revanche: Spielzustand samt seiner id
    -- entfernen, wie delete_account() es bei beendeten Matches tut.
    delete from public.match_secrets where match_id = p_match and exists (
      select 1 from public.matches m, unnest(m.players) as player
       where m.id = p_match and not exists (select 1 from public.profiles p where p.id = player));
  end if;
  return true;
end $$;
