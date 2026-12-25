// Datenschutz (Regel 3 in CLAUDE.md, #50): Welche Tabellen enthalten Daten einer Person, was bleibt nach
// delete_account() übrig, und was fehlt im Datenexport? Das Verzeichnis TABLES ist die Prüfliste zum Abschnitt
// „Datenschutz“ in docs/DETAILS.md. Eine neue Tabelle ohne Eintrag hier oder dort lässt den Test scheitern.
// Läuft in PGlite (test/supabase-pglite.js), nicht gegen echtes Supabase (#22).
import { test } from 'node:test';
import fs from 'node:fs';
import { supabaseDb } from './supabase-pglite.js';
import { createMatch, matchRecord, resign, viewFor } from '../src/core/online.js';

const { db, as, q } = await supabaseDb();
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: erwartet ${JSON.stringify(b)}, bekommen ${JSON.stringify(a)}`); };
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const DONE = '00000000-0000-0000-0000-0000000000f1', OPEN = '00000000-0000-0000-0000-0000000000f4';
const G = '00000000-0000-0000-0000-0000000000f2', S = '00000000-0000-0000-0000-0000000000f3';
const NAME = 'Bea_Testname';

/**
 * Jede Tabelle in public. person: enthält Daten, die einer Person zugeordnet sind (Nutzer-id oder Name).
 * export: Name des Felds in der Exportdatei (exportAccount() in src/modes/account.js); false ist die bekannte Lücke aus #94.
 */
const TABLES = {
  profiles: { person: true, export: 'profile' },
  progress: { person: true, export: 'progress' },
  decisions: { person: true, export: 'decisions' },
  online_queue: { person: true, export: false },
  matches: { person: true, export: false },
  match_seats: { person: true, export: false },
  match_secrets: { person: true, export: false },
  challenges: { person: true, export: false },
  reports: { person: true, export: false },
  fair_play: { person: true, export: false },
  rating_history: { person: true, export: false },
  friendships: { person: true, export: false },
  friend_links: { person: true, export: false },
  group_members: { person: true, export: false },
  group_set_progress: { person: true, export: false },
  weekly_entries: { person: true, export: false },
  groups: { person: false },
  group_invites: { person: false },
  group_sets: { person: false },
  weekly: { person: false },
};
/**
 * Was delete_account() stehen lässt. matches: Die Matches der Gegner behalten die id ohne Namen (Absicht).
 * Fehler aus #95, nach der Behebung entfernen: match_seats behält den Namen in der Analyse eines beendeten Matches
 * (view.record in der Sicht des Gegners), match_secrets Name und id im Zustand eines laufenden.
 */
const LEFT = { matches: ['id'], match_seats: ['name'], match_secrets: ['id', 'name'] };
/**
 * uuid-Spalten ohne Fremdschlüssel. Zeigt eine auf einen Nutzer, räumt kein „on delete cascade“ sie weg; eine neue
 * Spalte hier nur eintragen, wenn das geklärt ist. matches.players: Absicht, siehe LEFT. friendships.requested_by ist
 * immer einer der beiden Nutzer der Zeile und verschwindet mit ihr. Der Rest sind eigene Schlüssel der Zeile.
 */
const LOOSE_IDS = ['decisions.id', 'friendships.requested_by', 'group_sets.id', 'groups.id', 'matches.id', 'matches.players', 'reports.id'];
const names = f => Object.keys(TABLES).filter(k => f(TABLES[k])).sort();

/** Match von A gegen B, wie es die Edge Function anlegt und speichert: Zustand, Sichten beider Plätze, Analyse. */
function match(id, done) {
  const state = createMatch({ id, format: 'pf10', players: [{ id: A, name: 'Anna' }, { id: B, name: NAME }], now: 0 });
  if (done) resign(state, 1, 1000);
  return { state, views: [0, 1].map(seat => viewFor(null, state, seat, 1000)), record: done ? matchRecord(state) : null };
}
// B hat in jeder Tabelle mit Personenbezug mindestens eine Zeile, dazu ein beendetes und ein laufendes Match gegen A
await db.exec(`
  insert into auth.users (id, email) values ('${A}', 'a@x'), ('${B}', 'b@x');
  update public.profiles set display_name = 'Anna' where id = '${A}';
  update public.profiles set display_name = '${NAME}', is_public = true, ratings = '{"flop":1500}' where id = '${B}';
  insert into public.progress (user_id, data) values ('${B}', '{"version":2}');
  insert into public.decisions (id, user_id, mode, spot, grade, ev_loss, made_at) values (gen_random_uuid(), '${B}', 'flop', 'flop:f_ip', 'mist', 0.5, now());
  insert into public.online_queue (user_id, format, rating) values ('${B}', 'pf10', 1500);
  insert into public.challenges (code, user_id, format) values ('BBBBBBBB', '${B}', 'pf10');
  insert into public.fair_play (user_id) values ('${B}');
  insert into public.rating_history (user_id, day, open, close) values ('${B}', current_date - 1, '{}', '{}');
  insert into public.friendships (user_a, user_b, requested_by, status) values ('${A}', '${B}', '${B}', 'accepted');
  insert into public.friend_links (user_id, code) values ('${B}', 'BBBBBBBC');
  insert into public.groups (id, name) values ('${G}', 'Testgruppe');
  insert into public.group_members (group_id, user_id, role) values ('${G}', '${A}', 'lead'), ('${G}', '${B}', 'member');
  insert into public.group_invites (group_id, code, expires_at) values ('${G}', 'GGGGGGGG', now() + interval '1 day');
  insert into public.group_sets (id, group_id, name, spots) values ('${S}', '${G}', 'Testset', array['river:r_vs75']);
  insert into public.group_set_progress (set_id, user_id, n) values ('${S}', '${B}', 3);
  insert into public.weekly (week, starts_at, ends_at, spots) values ('2026-W50', now(), now() + interval '7 days', '[]');
  insert into public.weekly_entries (week, user_id) values ('2026-W50', '${B}');
`);
for (const [id, done] of [[DONE, true], [OPEN, false]]) {
  const m = match(id, done);
  await q(`insert into public.matches (id, format, players, names, status, record) values ($1, 'pf10', $2, $3, $4, $5)`,
    [id, [A, B], ['Anna', NAME], done ? 'finished' : 'active', m.record]);
  for (const [seat, user] of [A, B].entries())
    await q(`insert into public.match_seats (match_id, seat, user_id, view, done) values ($1, $2, $3, $4, $5)`, [id, seat, user, m.views[seat], done]);
  await q(`insert into public.match_secrets (match_id, state) values ($1, $2)`, [id, m.state]);
}
await db.exec(`insert into public.reports (reporter, reported, match_id, reason) values ('${A}', '${B}', '${DONE}', 'other');`);

/** Fundstellen einer Person: Tabelle → was gefunden wurde ('id', 'name'), über alle Spalten samt JSON. */
async function traces(tables) {
  const out = {};
  for (const t of tables) {
    const [r] = await q(`select coalesce(bool_or(to_jsonb(t)::text like '%${B}%'), false) as id, coalesce(bool_or(to_jsonb(t)::text like '%${NAME}%'), false) as name from public.${t} t`);
    const hit = ['id', 'name'].filter(k => r[k]);
    if (hit.length) out[t] = hit;
  }
  return out;
}

test('jede Tabelle in public steht im Verzeichnis', async () => {
  const rows = await q(`select c.relname as name from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1`);
  eq(rows.map(r => r.name).sort(), Object.keys(TABLES).sort(), 'Tabellen in public');
});

test('Personenbezug im Verzeichnis stimmt mit den Daten überein', async () => {
  eq(Object.keys(await traces(Object.keys(TABLES))).sort(), names(t => t.person), 'Tabellen mit Daten von B');
});

test('jeder Verweis auf ein Konto löscht mit und steht im Verzeichnis', async () => {
  const rows = await q(`select distinct k.relname as name, c.confdeltype as del from pg_constraint c join pg_class k on k.oid = c.conrelid
    where c.contype = 'f' and k.relnamespace = 'public'::regnamespace and c.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)`);
  eq(rows.filter(r => r.del !== 'c').map(r => r.name), [], 'Fremdschlüssel auf das Konto ohne on delete cascade');
  eq(rows.map(r => r.name).filter(n => !TABLES[n]?.person), [], 'verweisen auf das Konto, stehen aber ohne Personenbezug im Verzeichnis');
});

test('keine neue uuid-Spalte ohne Fremdschlüssel', async () => {
  const rows = await q(`select k.relname || '.' || a.attname as col from pg_attribute a join pg_class k on k.oid = a.attrelid
    where k.relnamespace = 'public'::regnamespace and k.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped
      and a.atttypid in ('uuid'::regtype, 'uuid[]'::regtype)
      and not exists (select 1 from pg_constraint c where c.contype = 'f' and c.conrelid = a.attrelid and a.attnum = any (c.conkey))`);
  eq(rows.map(r => r.col).sort(), LOOSE_IDS, 'uuid-Spalten ohne Fremdschlüssel');
});

test('Abschnitt „Datenschutz“ in docs/DETAILS.md nennt jede Tabelle mit Personenbezug', () => {
  const section = read('docs/DETAILS.md').split(/^## /m).find(s => s.startsWith('Datenschutz')) || '';
  eq(names(t => t.person).filter(t => !section.includes('`' + t + '`')), [], 'fehlen im Abschnitt');
});

test('Datenexport enthält genau die Tabellen aus dem Verzeichnis (Lücken: #94)', () => {
  const src = read('src/modes/account.js').match(/export async function exportAccount\(\) \{[\s\S]*?\n\}/)?.[0];
  if (!src) throw new Error('exportAccount() in src/modes/account.js nicht gefunden');
  const got = [...new Set([...src.matchAll(/\.from\('(\w+)'\)/g)].map(m => m[1]))].sort();
  eq(got, names(t => t.export), 'Tabellen im Export');
  // Geladen heißt noch nicht ausgegeben: Die Felder müssen auch in der Datei stehen
  const file = src.match(/JSON\.stringify\(\{([^}]*)\}/)?.[1] ?? '';
  eq(names(t => t.export).map(k => TABLES[k].export).filter(f => !new RegExp(`(^|,)\\s*${f}\\s*(,|$)`).test(file)), [], 'fehlen in der Exportdatei');
});

test('Konto löschen: was danach noch auf die Person zeigt', async () => {
  await as(B, () => q(`select public.delete_account()`));
  eq((await q(`select count(*)::int as n from auth.users where id = '${B}'`))[0].n, 0, 'Auth-Nutzer');
  eq(await traces(Object.keys(TABLES)), LEFT, 'Reste nach delete_account()');
  // LEFT duldet den Namen in match_seats nur in der Analyse, nicht in der Kopfzeile des Gegners
  eq(await q(`select distinct view #>> '{opp,name}' as opp from public.match_seats`), [{ opp: 'Gelöschtes Konto' }], 'Gegnername in der Sicht');
  eq(await q(`select match_id from public.match_secrets`), [{ match_id: OPEN }], 'Zustand bleibt nur beim laufenden Match');
});
