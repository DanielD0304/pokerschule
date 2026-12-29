// Datenschutz (Regel 3 in CLAUDE.md, #50): Welche Tabellen enthalten Daten einer Person, was bleibt nach
// delete_account() übrig, und was fehlt im Datenexport? Das Verzeichnis TABLES ist die Prüfliste zum Abschnitt
// „Datenschutz“ in docs/DETAILS.md. Eine neue Tabelle ohne Eintrag hier oder dort lässt den Test scheitern.
// Läuft in PGlite (test/supabase-pglite.js), nicht gegen echtes Supabase (#22).
import { test } from 'node:test';
import fs from 'node:fs';
import { supabaseDb } from './supabase-pglite.js';
import { accountExport, OMITTED } from '../src/core/export.js';
import { checkTimeouts, createMatch, makeContext, matchRecord, resign, shuffledDeck, viewFor } from '../src/core/online.js';
import { makeTables } from '../src/core/preflop.js';
import * as Table from '../src/core/table.js';

const { db, as, q } = await supabaseDb();
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: erwartet ${JSON.stringify(b)}, bekommen ${JSON.stringify(a)}`); };
const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
const DONE = '00000000-0000-0000-0000-0000000000f1', OPEN = '00000000-0000-0000-0000-0000000000f4';
const G = '00000000-0000-0000-0000-0000000000f2', S = '00000000-0000-0000-0000-0000000000f3';
const NAME = 'Bea_Testname';

/**
 * Jede Tabelle in public. person: enthält Daten, die einer Person zugeordnet sind (Nutzer-id oder Name).
 * export: Name des Felds in der Exportdatei (src/core/export.js); false: fehlt absichtlich, Grund in OMITTED und DETAILS.md.
 * fields: Felder je Zeile im Export. without: Spalten, die dort nicht unter ihrem Namen stehen (ids anderer Nutzer, die eigene
 * id, interne Notiz). Eine neue Spalte lässt den Test scheitern, bis entschieden ist, ob sie in den Export gehört.
 */
const TABLES = {
  profiles: { person: true, export: 'profile', fields: 'active_at avatar counts created_at decisions display_name id is_public online rating ratings updated_at weekly', without: [] },
  progress: { person: true, export: 'progress', fields: 'data updated_at user_id version', without: [] },
  decisions: { person: true, export: 'decisions', fields: 'created_at ev_loss grade id made_at mode spot', without: ['user_id'] },
  online_queue: { person: true, export: 'online_queue', fields: 'format joined_at rating seen_at', without: ['user_id'] },
  matches: { person: true, export: 'matches', fields: 'created_at finished_at format id names record status', without: ['players'] },
  match_seats: { person: true, export: 'match_seats', fields: 'done last_seen match_id seat view', without: ['user_id'] },
  match_secrets: { person: true, export: false },
  challenges: { person: true, export: 'challenges', fields: 'code created_at format', without: ['user_id'] },
  reports: { person: true, export: 'reports', fields: 'created_at id match_id note reason', without: ['reported', 'reporter'] },
  fair_play: { person: true, export: 'fair_play', fields: 'banned flag flagged_at recent', without: ['note', 'user_id'] },
  rating_history: { person: true, export: 'rating_history', fields: 'close day open', without: ['user_id'] },
  friendships: { person: true, export: 'friendships', fields: 'created_at name requested_by_me status', without: ['requested_by', 'user_a', 'user_b'] },
  friend_links: { person: true, export: 'friend_links', fields: 'code created_at', without: ['user_id'] },
  group_members: { person: true, export: 'group_members', fields: 'group joined_at role', without: ['group_id', 'user_id'] },
  group_set_progress: { person: true, export: 'group_set_progress', fields: 'group loss n set updated_at wrong', without: ['set_id', 'user_id'] },
  weekly_entries: { person: true, export: 'weekly_entries', fields: 'answers good loss ms n served_at started_at submitted_at week', without: ['user_id'] },
  groups: { person: false },
  group_invites: { person: false },
  group_sets: { person: false },
  weekly: { person: false },
};
/**
 * Was delete_account() stehen lässt (Absicht): in matches die id ohne Namen, damit die Gegner ihre Matches behalten,
 * in match_secrets die id im Zustand eines laufenden Matches, bis der Gegner es beendet.
 */
const LEFT = { matches: ['id'], match_secrets: ['id'] };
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
// A und B haben in jeder Tabelle mit Personenbezug mindestens eine Zeile, dazu ein beendetes und ein laufendes Match
// gegeneinander. Was nur A gehört, trägt eine Marke (nur_a, 1111, AAAA…) und darf in Bs Export nicht auftauchen.
await db.exec(`
  insert into auth.users (id, email) values ('${A}', 'a@x'), ('${B}', 'b@x');
  update public.profiles set display_name = 'Anna' where id = '${A}';
  update public.profiles set display_name = '${NAME}', is_public = true, ratings = '{"flop":1500}' where id = '${B}';
  insert into public.progress (user_id, data) values ('${B}', '{"version":2}');
  insert into public.decisions (id, user_id, mode, spot, grade, ev_loss, made_at) values (gen_random_uuid(), '${B}', 'flop', 'flop:f_ip', 'mist', 0.5, now());
  insert into public.online_queue (user_id, format, rating) values ('${B}', 'pf10', 1500);
  insert into public.challenges (code, user_id, format) values ('BBBBBBBB', '${B}', 'pf10');
  insert into public.fair_play (user_id, flag, note) values ('${B}', 'auffällig', 'interne_notiz');
  insert into public.rating_history (user_id, day, open, close) values ('${B}', current_date - 1, '{}', '{}');
  insert into public.progress (user_id, data) values ('${A}', '{"version":2,"nur_a":1}');
  insert into public.decisions (id, user_id, mode, spot, grade, ev_loss, made_at) values (gen_random_uuid(), '${A}', 'flop', 'nur_a', 'mist', 0.5, now());
  insert into public.online_queue (user_id, format, rating) values ('${A}', 'pf10', 1111);
  insert into public.challenges (code, user_id, format) values ('AAAAAAAA', '${A}', 'pf10');
  insert into public.fair_play (user_id, flag) values ('${A}', 'nur_a');
  insert into public.rating_history (user_id, day, open, close) values ('${A}', current_date - 1, '{"nur_a":1}', '{}');
  insert into public.friend_links (user_id, code) values ('${A}', 'AAAAAAAB');
  insert into public.friendships (user_a, user_b, requested_by, status) values ('${A}', '${B}', '${B}', 'accepted');
  insert into public.friend_links (user_id, code) values ('${B}', 'BBBBBBBC');
  insert into public.groups (id, name) values ('${G}', 'Testgruppe');
  insert into public.group_members (group_id, user_id, role) values ('${G}', '${A}', 'lead'), ('${G}', '${B}', 'member');
  insert into public.group_invites (group_id, code, expires_at) values ('${G}', 'GGGGGGGG', now() + interval '1 day');
  insert into public.group_sets (id, group_id, name, spots) values ('${S}', '${G}', 'Testset', array['river:r_vs75']);
  insert into public.group_set_progress (set_id, user_id, n) values ('${S}', '${B}', 3), ('${S}', '${A}', 1111);
  insert into public.weekly (week, starts_at, ends_at, spots) values ('2026-W50', now(), now() + interval '7 days', '[]');
  insert into public.weekly_entries (week, user_id, n) values ('2026-W50', '${B}', 2), ('2026-W50', '${A}', 1111);
`);
for (const [id, done] of [[DONE, true], [OPEN, false]]) {
  const m = match(id, done);
  await q(`insert into public.matches (id, format, players, names, status, record) values ($1, 'pf10', $2, $3, $4, $5)`,
    [id, [A, B], ['Anna', NAME], done ? 'finished' : 'active', m.record]);
  for (const [seat, user] of [A, B].entries())
    await q(`insert into public.match_seats (match_id, seat, user_id, view, done) values ($1, $2, $3, $4, $5)`, [id, seat, user, m.views[seat], done]);
  await q(`insert into public.match_secrets (match_id, state) values ($1, $2)`, [id, m.state]);
}
await db.exec(`insert into public.reports (reporter, reported, match_id, reason, note) values
  ('${A}', '${B}', '${DONE}', 'other', 'nur_a'), ('${B}', '${A}', '${DONE}', 'stalling', 'meldung_von_b');`);
// Zwei Fremde, die mit B nichts zu tun haben: eigene Freundschaft, Gruppe, Set und Match
const X = '00000000-0000-0000-0000-0000000000c1', Y = '00000000-0000-0000-0000-0000000000c2', XG = '00000000-0000-0000-0000-0000000000c3', XM = '00000000-0000-0000-0000-0000000000c4';
await db.exec(`
  insert into auth.users (id) values ('${X}'), ('${Y}');
  update public.profiles set display_name = 'Fremd_X' where id = '${X}'; update public.profiles set display_name = 'Fremd_Y' where id = '${Y}';
  insert into public.friendships (user_a, user_b, requested_by, status) values ('${X}', '${Y}', '${X}', 'accepted');
  insert into public.groups (id, name) values ('${XG}', 'Fremd_Gruppe');
  insert into public.group_members (group_id, user_id, role) values ('${XG}', '${X}', 'lead'), ('${XG}', '${Y}', 'member');
  insert into public.group_sets (id, group_id, name, spots) values ('${XG}', '${XG}', 'Fremd_Set', array['river:r_vs75']);
  insert into public.group_set_progress (set_id, user_id, n) values ('${XG}', '${X}', 7);
  insert into public.matches (id, format, players, names) values ('${XM}', 'pf10', array['${X}', '${Y}']::uuid[], array['Fremd_X', 'Fremd_Y']);
  insert into public.match_seats (match_id, seat, user_id, view) values ('${XM}', 0, '${X}', '{"n":"Fremd_X"}'), ('${XM}', 1, '${Y}', '{"n":"Fremd_Y"}');
  insert into public.reports (reporter, reported, match_id, reason, note) values ('${X}', '${Y}', '${XM}', 'other', 'Fremd_Meldung');
`);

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
  // Spalte „Im Export“ der Tabelle: ja oder nein wie im Verzeichnis
  const rows = section.split('\n').filter(l => l.startsWith('| `')).map(l => l.split('|').map(c => c.trim()));
  eq(names(t => t.person).filter(t => !rows.some(r => r[1].includes('`' + t + '`') && r[4].startsWith(TABLES[t].export ? 'ja' : 'nein'))), [], 'Spalte „Im Export“ stimmt nicht');
});

let between = null; // (Nummer der Abfrage, Tabelle) => läuft vor jeder Abfrage mit den Rechten des Servers
let count = 0;
async function step(table) {
  if (!between) return;
  await db.exec('reset role'); try { await between(++count, table); } finally { await db.exec('set role authenticated'); }
}
/** So viel vom Supabase-Client, wie der Export braucht, auf PGlite: höchstens 1000 Zeilen je Abfrage, Rechte der Sitzung. */
const fakeClient = {
  from(table) {
    const w = [], p = [], order = []; let cols = '*', limit = 'limit 1000', one = false;
    const b = {
      select: c => { cols = c; return b; },
      eq: (c, v) => { p.push(v); w.push(`${c} = $${p.length}`); return b; },
      contains: (c, v) => { p.push(v); w.push(`${c} @> $${p.length}`); return b; },
      order: c => { order.push(c); return b; },
      range: (from, to) => {
        // Ohne eindeutige letzte Sortierspalte darf Postgres die Zeilen je Seite anders ordnen; PGlite tut es nur selten
        if (!['id', 'match_id'].includes(order.at(-1))) throw new Error(`${table}: seitenweise ohne eindeutige Sortierung`);
        limit = `limit ${Math.min(1000, to - from + 1)} offset ${from}`; return b;
      },
      maybeSingle: () => { one = true; return b; },
      then: (ok, fail) => step(table).then(() => q(`select to_jsonb(t) as r from (select ${cols} from public.${table} where ${w.join(' and ')} ${order.length ? 'order by ' + order.join(', ') : ''} ${limit}) t`, p))
        .then(rows => ({ data: one ? rows[0]?.r ?? null : rows.map(x => x.r) }), error => ({ data: null, error })).then(ok, fail),
    };
    return b;
  },
  rpc: fn => step(fn).then(() => q(`select public.${fn}() as r`)).then(([x]) => ({ data: x.r }), error => ({ data: null, error })),
};
const exportFor = id => as(id, () => accountExport(fakeClient, { id, email: 'b@x' }));
const rowsOf = (file, table) => [file[TABLES[table].export] ?? []].flat();

test('Datenexport enthält jede Tabelle mit Personenbezug und jede Spalte, sonst steht die Ausnahme im Verzeichnis', async () => {
  const file = await exportFor(B);
  const cols = await q(`select table_name as t, column_name as c from information_schema.columns where table_schema = 'public' order by 1, 2`);
  for (const t of names(x => x.export)) {
    const have = new Set(rowsOf(file, t).flatMap(Object.keys));
    eq([...have].sort().join(' '), TABLES[t].fields, `${t}: Felder im Export`);
    eq(cols.filter(x => x.t === t && !have.has(x.c)).map(x => x.c), TABLES[t].without, `${t}: Spalten, die im Export fehlen`);
  }
  eq(names(x => x.person && !x.export).filter(t => !OMITTED.some(o => o.includes(t))), [], 'fehlen ohne Begründung in der Datei');
  eq(Object.keys(file).filter(k => !names(x => x.export).some(t => TABLES[t].export === k)), ['app', 'kind', 'exported', 'email', 'omitted'], 'übrige Felder');
  eq([file.email, file.omitted], ['b@x', OMITTED], 'Kopf der Datei');
});

test('Datenexport zeigt von anderen nur, was die App ohnehin zeigt', async () => {
  const file = await exportFor(B), text = JSON.stringify(file);
  eq([A, 'nur_a', '1111', 'AAAAAAA', 'interne_notiz', 'Fremd', X, Y].filter(x => text.includes(x)), [], 'Daten von A, Fremden oder des Betreibers');
  // Wo der Name von A steht: Freundesliste, Match-Liste, Analyse und die Sicht des laufenden Matches
  const found = new Set(), walk = (x, path) => { if (x === 'Anna') found.add(path); else if (x && typeof x === 'object') for (const k in x) walk(x[k], Array.isArray(x) ? path : `${path}.${k}`); };
  walk(file, '');
  eq([...found].sort(), ['.friendships.name', '.match_seats.view.opp.name', '.matches.names', '.matches.record.players.name'], 'Name von A');
  eq(file.reports.map(r => [r.match_id, r.reason, r.note]), [[DONE, 'stalling', 'meldung_von_b']], 'nur die eigene Meldung');
  eq(file.friendships.map(f => [f.status, f.requested_by_me]), [['accepted', true]], 'Freundschaft');
  eq((await exportFor(A)).friendships.map(f => [f.name, f.requested_by_me]), [[NAME, false]], 'Freundschaft aus Sicht von A');
});

test('Datenexport: Die Karten des Gegners und das Deck eines laufenden Matches bleiben geheim', async () => {
  const id = '00000000-0000-0000-0000-0000000000f6', state = createMatch({ id, format: 'pf10', players: [{ id: A, name: 'Anna' }, { id: B, name: NAME }], now: 0 });
  Object.assign(state, { decks: ['geheimes_deck'] });
  await q(`select public.online_create($1, 'pf10', $2, $3, $4, $5)`, [id, [A, B], ['Anna', NAME], state, [0, 1].map(seat => viewFor(null, state, seat, 0))]);
  const file = await exportFor(B), text = JSON.stringify(file);
  eq(file.matches.map(m => [m.id, m.status, m.record !== null]).sort(), [[DONE, 'finished', true], [OPEN, 'active', false], [id, 'active', false]], 'Matches');
  eq(file.match_seats.map(s => [s.match_id, s.seat, 'view' in s]), [[DONE, 1, false], [OPEN, 1, true], [id, 1, true]], 'eigene Plätze, Sicht nur im laufenden Match');
  eq(text.includes('geheimes_deck'), false, 'Deck im Export');
  await q(`delete from public.matches where id = $1`, [id]);
});

test('Datenexport: nach dem Verlassen der Gruppe ohne deren Namen, aber mit dem eigenen Übungsstand', async () => {
  const pick = f => f.group_set_progress.map(x => [x.group, x.set, x.n]);
  eq(pick(await exportFor(B)), [['Testgruppe', 'Testset', 3]], 'als Mitglied');
  await as(B, () => q(`select public.group_leave('${G}')`));
  const file = await exportFor(B);
  eq([pick(file), file.group_members], [[[null, null, 3]], []], 'nach dem Verlassen');
  await q(`insert into public.group_members (group_id, user_id, role) values ('${G}', '${B}', 'member')`);
});

test('Datenexport: mehr als 1000 Entscheidungen mit gleichem Zeitpunkt kommen vollständig und einmal', async () => {
  await db.exec(`insert into public.decisions (id, user_id, mode, spot, grade, ev_loss, made_at) select gen_random_uuid(), '${B}', 'river', 'x', 'best', 0, '2026-12-01' from generate_series(1, 2100)`);
  eq(new Set((await exportFor(B)).decisions.map(d => d.id)).size, 2101, 'verschiedene Entscheidungen');
});

test('Datenexport: Ältere Entscheidungen, die währenddessen dazukommen, verdoppeln keine Zeile', async () => {
  between = (n, table) => (table === 'decisions' ? q(`insert into public.decisions (id, user_id, mode, spot, grade, ev_loss, made_at) values (gen_random_uuid(), '${B}', 'river', 'x', 'best', 0, '2026-11-01')`) : null);
  const { decisions } = await exportFor(B); between = null;
  eq(new Set(decisions.map(d => d.id)).size, decisions.length, 'jede Entscheidung einmal');
  eq(decisions.length >= 2101, true, 'alle Entscheidungen von vorher');
});

test('Datenexport: Endet ein Match währenddessen, enthält die Datei seine Sicht oder seine Analyse', async () => {
  for (let at = 1, steps = 99; at <= steps; at++) {
    const id = '00000000-0000-0000-0000-0000000000f7', state = createMatch({ id, format: 'pf10', players: [{ id: A, name: 'Anna' }, { id: B, name: NAME }], now: 0 });
    await q(`select public.online_create($1, 'pf10', $2, $3, $4, $5)`, [id, [A, B], ['Anna', NAME], state, [0, 1].map(seat => viewFor(null, state, seat, 0))]);
    resign(state, 0, 1000); count = 0;
    between = n => (n === at ? save(state, 1) : null);
    const file = await exportFor(B); between = null; steps = count;
    eq(!!file.matches.find(m => m.id === id)?.record || !!file.match_seats.find(s => s.match_id === id)?.view, true, `Matchende vor Abfrage ${at}`);
    await q(`delete from public.matches where id = $1`, [id]);
  }
});

test('Datenexport: nur angemeldet, und ein Fehler bricht ab, statt eine unvollständige Datei zu liefern', async () => {
  const fails = async p => { try { await p; return false; } catch (e) { return e.message; } };
  eq(/permission denied/.test(await fails(as(null, () => q(`select public.export_account()`)))), true, 'Besucher');
  eq(await fails(accountExport({ ...fakeClient, rpc: async () => ({ data: null, error: new Error('Funktion fehlt') }) }, { id: B })), 'Funktion fehlt', 'Fehler der Datenbank');
});

/** Speichert einen Zustand wie die Edge Function (save() in supabase/functions/online/index.ts). */
async function save(state, version) {
  const finish = state.status === 'finished' ? { record: matchRecord(state), online: [], fair: [] } : null;
  const [r] = await q(`select public.online_save($1, $2, $3, $4, $5) as ok`, [state.id, version, state, [0, 1].map(seat => viewFor(null, state, seat, 2000)), finish]);
  return r.ok;
}
const secret = async () => (await q(`select state, version from public.match_secrets where match_id = '${OPEN}'`))[0];
let before; // Zustand des laufenden Matches, gelesen kurz vor dem Löschen

test('Konto löschen: was danach noch auf die Person zeigt', async () => {
  before = await secret();
  await as(B, () => q(`select public.delete_account()`));
  eq((await q(`select count(*)::int as n from auth.users where id = '${B}'`))[0].n, 0, 'Auth-Nutzer');
  eq(await traces(Object.keys(TABLES)), LEFT, 'Reste nach delete_account()');
  eq(await q(`select match_id from public.match_secrets`), [{ match_id: OPEN }], 'Zustand bleibt nur beim laufenden Match');
});

test('Konto löschen: der Gegner sieht überall „Gelöschtes Konto“ und behält seinen eigenen Namen', async () => {
  const GONE = 'Gelöschtes Konto', [m] = await as(A, () => q(`select names, record from public.matches where id = '${DONE}'`));
  eq(m.names, ['Anna', GONE], 'Match-Liste');
  eq(m.record.players.map(p => p.name), ['Anna', GONE], 'Analyse');
  const seats = await as(A, () => q(`select match_id, view from public.match_seats order by match_id`));
  eq(seats.map(s => [s.match_id, s.view.me.name, s.view.opp.name]), [[DONE, 'Anna', GONE], [OPEN, 'Anna', GONE]], 'Sichten');
  eq(seats.map(s => s.view.record?.players.map(p => p.name) ?? null), [['Anna', GONE], null], 'Analyse in der Sicht; ohne Matchende keine');
  eq((await secret()).state.players, [before.state.players[0], { ...before.state.players[1], name: GONE }], 'Spielzustand, bis auf den Namen unverändert');
});

test('Konto löschen: ein Zug, der vorher gelesen wurde, schreibt den Namen nicht zurück', async () => {
  eq(await save(before.state, before.version), false, 'online_save() mit dem alten Stand');
  eq(await traces(Object.keys(TABLES)), LEFT, 'Reste danach');
});

test('Konto löschen: der Gegner kann das laufende Match beenden, danach ist auch der Spielzustand weg', async () => {
  const { state, version } = await secret();
  eq(checkTimeouts(null, state, 200000, [200000, 0]), 'forfeit', 'Gegner nicht mehr verbunden');
  eq(await save(state, version), true, 'online_save()');
  eq(await traces(Object.keys(TABLES)), { matches: ['id'] }, 'Reste nach dem Matchende');
  eq(await q(`select count(*)::int as n from public.match_secrets`), [{ n: 0 }], 'Spielzustände');
  const [s] = await as(A, () => q(`select s.done, s.view, m.status, m.record from public.match_seats s join public.matches m on m.id = s.match_id where m.id = '${OPEN}'`));
  eq([s.done, s.status, s.view.record.players[1].name, s.record.players[1].name], [true, 'finished', 'Gelöschtes Konto', 'Gelöschtes Konto'], 'Match von A');
});

test('Konto löschen: hat auch der Gegner kein Konto mehr, verschwindet das Match, beendet oder laufend', async () => {
  const [D, E] = ['d', 'e'].map(x => '00000000-0000-0000-0000-00000000000' + x), ids = ['0000000000e1', '0000000000e2'].map(x => '00000000-0000-0000-0000-' + x);
  await db.exec(`insert into auth.users (id) values ('${D}'), ('${E}')`);
  for (const [i, id] of ids.entries()) {
    const state = createMatch({ id, format: 'pf10', players: [{ id: D, name: 'Dora' }, { id: E, name: 'Emil' }], now: 0 });
    await q(`select public.online_create($1, 'pf10', $2, $3, $4, $5)`, [id, [D, E], ['Dora', 'Emil'], state, [0, 1].map(seat => viewFor(null, state, seat, 0))]);
    if (i === 0) { resign(state, 0, 1000); eq(await save(state, 1), true, 'online_save()'); }
  }
  const left = async () => (await q(`select (select count(*)::int from public.matches where id = any ($1)) as matches, (select count(*)::int from public.match_secrets where match_id = any ($1)) as secrets`, [ids]))[0];
  const others = async () => (await q(`select count(*)::int as n from public.matches where not id = any ($1)`, [ids]))[0].n, n = await others();
  await as(D, () => q(`select public.delete_account()`));
  eq(await left(), { matches: 2, secrets: 1 }, 'nach dem ersten Konto');
  await as(E, () => q(`select public.delete_account()`));
  eq([await left(), await others()], [{ matches: 0, secrets: 0 }, n], 'nach dem zweiten Konto, übrige Matches unverändert');
});

test('Matchende zwischen zwei bestehenden Konten: Der Spielzustand bleibt für die Revanche', async () => {
  const C = '00000000-0000-0000-0000-00000000000c', id = '00000000-0000-0000-0000-0000000000f5';
  await db.exec(`insert into auth.users (id) values ('${C}')`);
  const state = createMatch({ id, format: 'pf10', players: [{ id: A, name: 'Anna' }, { id: C, name: 'Cem' }], now: 0 });
  await q(`select public.online_create($1, 'pf10', $2, $3, $4, $5)`, [id, [A, C], ['Anna', 'Cem'], state, [0, 1].map(seat => viewFor(null, state, seat, 0))]);
  resign(state, 0, 1000);
  eq(await save(state, 1), true, 'online_save()');
  eq(await q(`select match_id from public.match_secrets`), [{ match_id: id }], 'Spielzustände');
});

test('Konto löschen am Tisch mit Bots (Preflop und ganze Hände): Der Name verschwindet aus laufendem und beendetem Match', async () => {
  const K = '00000000-0000-0000-0000-0000000000d1', KIRA = 'Kira_Testname', ids = ['0000000000e3', '0000000000e4', '0000000000e5', '0000000000e6'].map(x => '00000000-0000-0000-0000-' + x);
  await db.exec(`insert into auth.users (id) values ('${K}'); update public.profiles set display_name = '${KIRA}' where id = '${K}'`);
  const ctx = makeContext({ T: makeTables(JSON.parse(read('public/data/pf-data.json'))) }), randInt = n => Math.floor(Math.random() * n);
  const store = async (S, version) => {
    const views = [0, 1].map(seat => Table.viewFor(ctx, S, seat, 2000));
    if (!version) return q(`select public.online_create($1, $2, $3, $4, $5, $6)`, [S.id, S.format, [A, K], ['Anna', KIRA], S, views]);
    return q(`select public.online_save($1, $2, $3, $4, $5)`, [S.id, version, S, views, S.status === 'finished' ? { record: Table.matchRecord(S), online: [], fair: [] } : null]);
  };
  for (const [i, id] of ids.entries()) {
    const S = Table.createMatch({ id, format: i < 2 ? 'table6' : 'full6', players: [{ id: A, name: 'Anna' }, { id: K, name: KIRA }], now: 0, randInt }); // je einmal beendet und laufend
    Table.startHand(ctx, S, { deck: shuffledDeck(randInt), salt: 's', commit: 'c' }, 0);
    await store(S);
    if (i % 2 === 0) { Table.resign(S, 0, 1000); await store(S, 1); }
  }
  const text = async () => (await q(`select to_jsonb(m) || jsonb_build_object('v', (select jsonb_agg(view) from public.match_seats where match_id = m.id), 's', (select state from public.match_secrets where match_id = m.id)) as x from public.matches m where id = any ($1)`, [ids])).map(r => JSON.stringify(r.x)).join();
  eq((await text()).includes(KIRA), true, 'Name vorher');
  await as(K, () => q(`select public.delete_account()`));
  const after = await text();
  eq([after.includes(KIRA), after.includes('Gelöschtes Konto'), after.includes('Anna'), after.includes('Bot 4')], [false, true, true, true], 'Namen danach');
  // Anna kann den laufenden Tisch noch beenden, auch dabei kommt der Name nicht zurück
  for (const id of [ids[1], ids[3]]) {
    const [{ state, version }] = await q(`select state, version from public.match_secrets where match_id = $1`, [id]);
    eq(Table.checkTimeouts(ctx, state, 200000, [200000, 0]), 'forfeit', 'Mitspieler nicht mehr verbunden');
    await store(state, version);
    eq([(await text()).includes(KIRA), (await q(`select status from public.matches where id = $1`, [id]))[0].status], [false, 'finished'], 'nach dem Matchende');
  }
});
