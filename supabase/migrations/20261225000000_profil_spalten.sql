-- Öffentliches Profil nur noch mit den Spalten der Profilseite (Issue #76, Regel 3 in CLAUDE.md).
-- Bisher gab die Lese-Richtlinie bei öffentlichen Profilen die ganze Zeile frei, auch id, active_at und updated_at.
-- Jetzt liest über die Tabelle jeder nur das eigene Profil (vollständig); fremde Profile liefert public_profile().
-- Spaltenrechte (grant select (…)) scheiden aus: Sie gelten je Rolle, nicht je Zeile, und sperrten auch das eigene Profil.
-- Keine Daten betroffen: keine Tabelle, Spalte oder Zeile ändert sich.
--
-- Reihenfolge: zuerst diese Migration einspielen, direkt danach die Website veröffentlichen. Dazwischen zeigt die alte
-- Website auf /spieler/:name keine fremden Profile. Umgekehrt fehlt der neuen Website die Funktion, und die Zeilen
-- bleiben offen. Alles andere liest nur das eigene Profil und läuft in beiden Fällen weiter.
--
-- Zurücknehmen (öffnet öffentliche Profile wieder mit allen Spalten):
--   alter policy "Profile: eigenes lesen" on public.profiles using (is_public or id = (select auth.uid()));
--   alter policy "Profile: eigenes lesen" on public.profiles rename to "Profile: eigenes oder öffentliches lesen";
--   grant select on public.profiles to anon;
-- Danach, sobald keine Website-Version mehr public_profile() aufruft:
--   drop function public.public_profile(text);

-- ---------- Öffentliches Profil nach Anzeigename (Seite /spieler/:name) ----------
-- Groß- und Kleinschreibung egal, wie im eindeutigen Index auf lower(display_name). Keine Zeile, wenn es den Namen
-- nicht gibt oder das Profil privat ist. Eine neue Spalte hier wird öffentlich: test/rls.test.js hält die Liste fest.
create function public.public_profile(p_name text)
returns table (display_name text, avatar text, rating integer, ratings jsonb, counts jsonb, decisions integer, online jsonb, weekly jsonb, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.display_name, p.avatar, p.rating, p.ratings, p.counts, p.decisions, p.online, p.weekly, p.created_at
    from public.profiles p
   where lower(p.display_name) = lower(p_name) and p.is_public
$$;
revoke execute on function public.public_profile(text) from public;
grant execute on function public.public_profile(text) to anon, authenticated;

-- ---------- Tabelle: nur noch das eigene Profil ----------
alter policy "Profile: eigenes oder öffentliches lesen" on public.profiles using (id = (select auth.uid()));
alter policy "Profile: eigenes oder öffentliches lesen" on public.profiles rename to "Profile: eigenes lesen";
revoke select on public.profiles from anon;
