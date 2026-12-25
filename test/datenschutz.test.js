// Datenschutz (Regel 3 in CLAUDE.md, #50): Welche Tabellen enthalten Daten einer Person, was bleibt nach
// delete_account() übrig, und was fehlt im Datenexport? Das Verzeichnis TABLES ist die Prüfliste zum Abschnitt
// „Datenschutz“ in docs/DETAILS.md. Eine neue Tabelle ohne Eintrag hier oder dort lässt den Test scheitern.
// Läuft in PGlite (test/supabase-pglite.js), nicht gegen echtes Supabase (#22).
import { test } from 'node:test';
import fs from 'node:fs';
import { supabaseDb } from './supabase-pglite.js';

const { db, as, q } = await supabaseDb();
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: erwartet ${JSON.stringify(b)}, bekommen ${JSON.stringify(a)}`); };
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const DONE = '00000000-0000-0000-0000-0000000000f1', OPEN = '00000000-0000-0000-0000-0000000000f4';
const G = '00000000-0000-0000-0000-0000000000f2', S = '00000000-0000-0000-0000-0000000000f3';
const NAME = 'Bea_Testname';

/**
 * Jede Tabelle in public. person: enthält Daten, die einer Person zugeordnet sind (Nutzer-id oder Name).
 * export: steht im Datenexport (exportAccount() in src/modes/account.js); false ist die bekannte Lücke aus #94.
 */
const TABLES = {
  profiles: { person: true, export: true },
  progress: { person: true, export: true },
  decisions: { person: true, export: true },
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
 * match_secrets: Name und id im Zustand eines laufenden Matches (Fehler, #95). Ist er behoben, die Zeile entfernen.
 */
const LEFT = { matches: ['id'], match_secrets: ['id', 'name'] };
const names = f => Object.keys(TABLES).filter(k => f(TABLES[k])).sort();

const record = JSON.stringify({ players: [{ name: 'Anna' }, { name: NAME }] });
const state = id => JSON.stringify({ id, players: [{ id: A, name: 'Anna' }, { id: B, name: NAME }] });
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
  await db.exec(`
    insert into public.matches (id, format, players, names, status, record) values ('${id}', 'pf10', array['${A}', '${B}']::uuid[], array['Anna', '${NAME}'],
      '${done ? 'finished' : 'active'}', ${done ? `'${record}'` : 'null'});
    insert into public.match_seats (match_id, seat, user_id, view, done) values ('${id}', 0, '${A}', '{"opp":{"name":"${NAME}"}}', ${done}), ('${id}', 1, '${B}', '{"opp":{"name":"Anna"}}', ${done});
    insert into public.match_secrets (match_id, state) values ('${id}', '${state(id)}');`);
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

test('Abschnitt „Datenschutz“ in docs/DETAILS.md nennt jede Tabelle mit Personenbezug', () => {
  const section = read('docs/DETAILS.md').split(/^## /m).find(s => s.startsWith('Datenschutz')) || '';
  eq(names(t => t.person).filter(t => !section.includes('`' + t + '`')), [], 'fehlen im Abschnitt');
});

test('Datenexport enthält genau die Tabellen aus dem Verzeichnis (Lücken: #94)', () => {
  const src = read('src/modes/account.js').match(/export async function exportAccount\(\) \{[\s\S]*?\n\}/)?.[0];
  if (!src) throw new Error('exportAccount() in src/modes/account.js nicht gefunden');
  const got = [...new Set([...src.matchAll(/\.from\('(\w+)'\)/g)].map(m => m[1]))].sort();
  eq(got, names(t => t.export), 'Tabellen im Export');
});

test('Konto löschen: was danach noch auf die Person zeigt', async () => {
  await as(B, () => q(`select public.delete_account()`));
  eq((await q(`select count(*)::int as n from auth.users where id = '${B}'`))[0].n, 0, 'Auth-Nutzer');
  eq(await traces(Object.keys(TABLES)), LEFT, 'Reste nach delete_account()');
  eq(await q(`select match_id from public.match_secrets`), [{ match_id: OPEN }], 'Zustand bleibt nur beim laufenden Match');
});
