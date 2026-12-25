-- Datenexport für die Tabellen, die Browser nicht selbst lesen dürfen (Issue #94, Regel 3 in CLAUDE.md).
-- Neue Funktion export_account(): liefert nur Daten des angemeldeten Nutzers, keine Nutzer-ids anderer und nur Namen,
-- die die App ihm ohnehin zeigt (Freunde, eigene Gruppen). Profil, Fortschritt, Entscheidungen und Matches lädt die Website
-- direkt, dort gilt Row Level Security. Zusammengesetzt wird die Datei in src/core/export.js; dort steht auch, was
-- bewusst fehlt. Keine Tabelle, Spalte oder Zeile ändert sich.
-- Vor der Website einspielen: Die neue Fassung ruft die Funktion auf, ohne sie schlägt der Export fehl.
--
-- Zurücknehmen (erst, wenn die Website die Funktion nicht mehr aufruft): drop function public.export_account();

create function public.export_account() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'nicht angemeldet'; end if;
  return jsonb_build_object(
    'online_queue', (select jsonb_agg(to_jsonb(t) - 'user_id') from public.online_queue t where t.user_id = uid),
    'challenges', (select jsonb_agg(to_jsonb(t) - 'user_id') from public.challenges t where t.user_id = uid),
    'rating_history', (select jsonb_agg(to_jsonb(t) - 'user_id' order by t.day) from public.rating_history t where t.user_id = uid),
    'friend_links', (select jsonb_agg(to_jsonb(t) - 'user_id') from public.friend_links t where t.user_id = uid),
    'weekly_entries', (select jsonb_agg(to_jsonb(t) - 'user_id' order by t.week) from public.weekly_entries t where t.user_id = uid),
    -- Name des anderen wie in friends_list()
    'friendships', (select jsonb_agg(jsonb_build_object('name', coalesce(p.display_name, 'Gelöschtes Konto'), 'status', f.status,
        'requested_by_me', f.requested_by = uid, 'created_at', f.created_at) order by f.created_at)
      from public.friendships f join public.profiles p on p.id = case when f.user_a = uid then f.user_b else f.user_a end
     where uid in (f.user_a, f.user_b)),
    'group_members', (select jsonb_agg(jsonb_build_object('group', g.name, 'role', m.role, 'joined_at', m.joined_at) order by m.joined_at)
      from public.group_members m join public.groups g on g.id = m.group_id where m.user_id = uid),
    -- Namen von Gruppe und Set nur, solange der Nutzer Mitglied ist; der eigene Übungsstand bleibt auch danach gespeichert
    'group_set_progress', (select jsonb_agg(jsonb_build_object('group', case when m.user_id is not null then g.name end,
        'set', case when m.user_id is not null then s.name end, 'n', x.n, 'wrong', x.wrong, 'loss', x.loss, 'updated_at', x.updated_at) order by x.updated_at)
      from public.group_set_progress x join public.group_sets s on s.id = x.set_id join public.groups g on g.id = s.group_id
      left join public.group_members m on m.group_id = g.id and m.user_id = uid
     where x.user_id = uid),
    -- reports und fair_play bearbeitet der Betreiber, deshalb Spalten einzeln: Eine neue interne landet nicht von selbst hier.
    -- Nur eigene Meldungen; wen sie betreffen, steht über match_id in den Matches
    'reports', (select jsonb_agg(jsonb_build_object('id', t.id, 'match_id', t.match_id, 'reason', t.reason, 'note', t.note, 'created_at', t.created_at) order by t.created_at)
      from public.reports t where t.reporter = uid),
    -- note (Notiz des Betreibers) fehlt absichtlich
    'fair_play', (select jsonb_agg(jsonb_build_object('recent', t.recent, 'flag', t.flag, 'flagged_at', t.flagged_at, 'banned', t.banned))
      from public.fair_play t where t.user_id = uid)
  );
end $$;
revoke execute on function public.export_account() from public, anon;
grant execute on function public.export_account() to authenticated;
