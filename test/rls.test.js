// Zugriffsmatrix (Regel 11 in CLAUDE.md, #48): Für jede Tabelle in public versuchen ein fremder angemeldeter Nutzer (A)
// und ein Besucher ohne Konto (anon), die Zeilen anderer Nutzer zu lesen, anzulegen, zu ändern und zu löschen.
// Die Erwartung steht je Tabelle ausdrücklich in MATRIX. Eine neue Tabelle ohne Row Level Security oder ohne Eintrag
// hier lässt den Test scheitern. Läuft in PGlite (test/supabase-pglite.js), nicht gegen echtes Supabase (#22).
//
// Ergebnisse je Zugriff:
//   denied  – Postgres lehnt ab (Fehler 42501: kein Recht oder Verstoß gegen eine Richtlinie)
//   hidden  – kein Fehler, aber RLS blendet die fremden Zeilen aus (0 Zeilen gelesen bzw. betroffen)
//   visible – die Zeilen sind lesbar (nur in der Gegenprobe mit den eigenen; fremde Zeilen gibt keine Tabelle frei)
//   partial – nur ein Teil ist lesbar (Gegenprobe: B sieht im Match den eigenen Platz, nicht den von C)
// Ändern, Anlegen und Löschen fremder Daten ist nie erlaubt; zusätzlich muss jede Tabelle danach unverändert sein.
// Öffentliche Profile liefert nur die Funktion public_profile(); welche Spalten sie zeigt, steht in PUBLIC_PROFILE.
import { test } from 'node:test';
import { supabaseDb } from './supabase-pglite.js';

const { db, as, q } = await supabaseDb();
const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b',
  C = '00000000-0000-0000-0000-00000000000c', D = '00000000-0000-0000-0000-00000000000d';
const M = '00000000-0000-0000-0000-0000000000f1', G = '00000000-0000-0000-0000-0000000000f2', S = '00000000-0000-0000-0000-0000000000f3';
const WEEK = '2026-W50';

// Daten von B (und C als Gegenüber), angelegt als Betreiber
await db.exec(`
  insert into auth.users (id, email) values ('${A}', 'a@x'), ('${B}', 'b@x'), ('${C}', 'c@x'), ('${D}', 'd@x');
  update public.profiles set display_name = 'Anna', is_public = true where id = '${A}';
  update public.profiles set display_name = 'Bea', is_public = false, ratings = '{"flop":1500}' where id = '${B}';
  update public.profiles set display_name = 'Cem', is_public = true where id = '${C}';
  insert into public.progress (user_id, data) values ('${B}', '{"version":2}');
  insert into public.decisions (id, user_id, mode, spot, grade, ev_loss, made_at) values (gen_random_uuid(), '${B}', 'flop', 'flop:f_ip', 'mist', 0.5, now());
  insert into public.online_queue (user_id, format, rating) values ('${B}', 'pf10', 1500);
  insert into public.matches (id, format, players, names) values ('${M}', 'pf10', array['${B}', '${C}']::uuid[], array['Bea', 'Cem']);
  insert into public.match_seats (match_id, seat, user_id, view) values ('${M}', 0, '${B}', '{}'), ('${M}', 1, '${C}', '{}');
  insert into public.match_secrets (match_id, state) values ('${M}', '{"deck":[]}');
  insert into public.challenges (code, user_id, format) values ('BBBBBBBB', '${B}', 'pf10');
  insert into public.reports (reporter, reported, match_id, reason) values ('${B}', '${C}', '${M}', 'other');
  insert into public.fair_play (user_id) values ('${B}');
  insert into public.rating_history (user_id, day, open, close) values ('${B}', current_date - 1, '{"flop":1500}', '{"flop":1500}');
  insert into public.friendships (user_a, user_b, requested_by, status) values ('${B}', '${C}', '${B}', 'accepted');
  insert into public.friend_links (user_id, code) values ('${B}', 'BBBBBBBC');
  insert into public.groups (id, name) values ('${G}', 'Gruppe von Bea');
  insert into public.group_members (group_id, user_id, role) values ('${G}', '${B}', 'lead');
  insert into public.group_invites (group_id, code, expires_at) values ('${G}', 'GGGGGGGG', now() + interval '1 day');
  insert into public.group_sets (id, group_id, name, spots) values ('${S}', '${G}', 'Set von Bea', array['river:r_vs75']);
  insert into public.group_set_progress (set_id, user_id, n) values ('${S}', '${B}', 3);
  insert into public.weekly (week, starts_at, ends_at, spots) values ('${WEEK}', now(), now() + interval '7 days', '[]');
  insert into public.weekly_entries (week, user_id) values ('${WEEK}', '${B}');
`);

const ops = (select, insert, update, del) => ({ select, insert, update, delete: del });
const CLOSED = ops('denied', 'denied', 'denied', 'denied');

/**
 * Je Tabelle ein oder mehrere Fälle: where wählt fremde Zeilen, set ändert sie, insert legt eine fremde Zeile an
 * (gültig bis auf die Rechte). own: ob B die eigenen Zeilen direkt lesen darf (Gegenprobe, dass where trifft).
 */
const MATRIX = {
  // Auch öffentliche Profile (Opt-in) sind über die Tabelle nicht lesbar, sonst wären id und active_at sichtbar (#76).
  profiles: [
    { name: 'privates Profil von B', where: `id = '${B}'`, set: `display_name = 'Gekapert'`, insert: `(id) values ('${D}')`,
      anon: CLOSED, user: ops('hidden', 'denied', 'hidden', 'denied'), own: 'visible' },
    { name: 'öffentliches Profil von C (Opt-in)', where: `id = '${C}'`, set: `display_name = 'Gekapert'`, insert: `(id) values ('${D}')`,
      anon: CLOSED, user: ops('hidden', 'denied', 'hidden', 'denied'), own: 'visible', ownUid: C },
  ],
  progress: [{ where: `user_id = '${B}'`, set: `data = '{"x":1}'`, insert: `(user_id, data) values ('${D}', '{}')`,
    anon: CLOSED, user: ops('hidden', 'denied', 'hidden', 'denied'), own: 'visible' }],
  decisions: [{ where: `user_id = '${B}'`, set: `ev_loss = 0`,
    insert: `(id, user_id, mode, spot, grade, ev_loss, made_at) values (gen_random_uuid(), '${D}', 'flop', 'x', 'best', 0, now())`,
    anon: CLOSED, user: ops('hidden', 'denied', 'denied', 'denied'), own: 'visible' }],
  // Online: der Server (Service-Rolle) schreibt; Browser lesen nur das eigene Match und den eigenen Platz.
  online_queue: [{ where: `user_id = '${B}'`, set: `rating = 9999`, insert: `(user_id, format, rating) values ('${D}', 'pf10', 1500)`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  matches: [{ where: `id = '${M}'`, set: `status = 'finished'`,
    insert: `(id, format, players, names) values (gen_random_uuid(), 'pf10', array['${A}', '${D}']::uuid[], array['Anna', 'Dora'])`,
    anon: CLOSED, user: ops('hidden', 'denied', 'denied', 'denied'), own: 'visible' }],
  // Jeder Platz sieht nur die eigene Sicht (eigene Karten); die Karten des Gegners bleiben verborgen.
  match_seats: [{ where: `match_id = '${M}'`, set: `done = true`, insert: `(match_id, seat, user_id, view) values ('${M}', 0, '${A}', '{}')`,
    anon: CLOSED, user: ops('hidden', 'denied', 'denied', 'denied'), own: 'partial' }],
  match_secrets: [{ where: `match_id = '${M}'`, set: `version = 2`, insert: `(match_id, state) values (gen_random_uuid(), '{}')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  challenges: [{ where: `user_id = '${B}'`, set: `format = 'duel'`, insert: `(code, user_id, format) values ('DDDDDDDD', '${D}', 'pf10')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  // Melden geht nur über Gegner aus eigenen Matches; A spielt in M nicht mit.
  reports: [{ where: `reporter = '${B}'`, set: `note = 'x'`, insert: `(reporter, reported, match_id, reason) values ('${A}', '${B}', '${M}', 'other')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  fair_play: [{ where: `user_id = '${B}'`, set: `banned = true`, insert: `(user_id) values ('${D}')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  // Community: Zugriff nur über security-definer-Funktionen, die selbst prüfen (database.test.js).
  rating_history: [{ where: `user_id = '${B}'`, set: `close = '{"flop":3000}'`, insert: `(user_id, day, open, close) values ('${D}', current_date, '{}', '{}')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  friendships: [{ where: `user_a = '${B}'`, set: `status = 'pending'`, insert: `(user_a, user_b, requested_by, status) values ('${A}', '${B}', '${A}', 'accepted')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  friend_links: [{ where: `user_id = '${B}'`, set: `code = 'XXXXXXXX'`, insert: `(user_id, code) values ('${D}', 'DDDDDDDD')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  groups: [{ where: `id = '${G}'`, set: `name = 'Gekapert'`, insert: `(name) values ('Fremde Gruppe')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  group_members: [{ where: `group_id = '${G}'`, set: `role = 'member'`, insert: `(group_id, user_id, role) values ('${G}', '${A}', 'lead')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  group_invites: [{ where: `group_id = '${G}'`, set: `expires_at = now() + interval '1 year'`, insert: `(group_id, code, expires_at) values ('${G}', 'XXXXXXXX', now())`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  group_sets: [{ where: `group_id = '${G}'`, set: `name = 'Gekapert'`, insert: `(group_id, name, spots) values ('${G}', 'Fremdes Set', array['river:r_vs75'])`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  group_set_progress: [{ where: `set_id = '${S}'`, set: `n = 99`, insert: `(set_id, user_id, n) values ('${S}', '${A}', 99)`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  // Spots der Woche mit allen EVs: für Browser unsichtbar, der Server teilt sie einzeln aus.
  weekly: [{ where: `week = '${WEEK}'`, set: `final = true`, insert: `(week, starts_at, ends_at, spots) values ('2026-W51', now(), now(), '[]')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
  weekly_entries: [{ where: `user_id = '${B}'`, set: `loss = 0`, insert: `(week, user_id) values ('${WEEK}', '${A}')`,
    anon: CLOSED, user: CLOSED, own: 'denied' }],
};

const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: erwartet ${JSON.stringify(b)}, bekommen ${JSON.stringify(a)}`); };

/** Relationen in public, die Browser über die REST-API erreichen könnten. */
const relations = () => q(`select c.relname as name, c.relkind as kind, c.relrowsecurity as rls, coalesce(c.reloptions, '{}') as options
  from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f') order by 1`);
/** Was die RLS-Prüfung bemängelt: Tabellen ohne RLS, Sichten ohne security_invoker. */
const unprotected = rels => rels.filter(r => (r.kind === 'v' ? !r.options.includes('security_invoker=true') : !r.rls)).map(r => r.name);

/** Führt einen Zugriff aus und ordnet das Ergebnis denied, hidden oder visible zu. */
async function attempt(uid, sql, expectRows) {
  try {
    const res = await as(uid, () => db.query(sql));
    const n = /^select/.test(sql) ? Number(res.rows[0].n) : res.affectedRows ?? 0;
    if (n === 0) return 'hidden';
    if (!/^select/.test(sql)) return `geändert (${n} Zeilen)`;
    return n === expectRows ? 'visible' : 'partial';
  } catch (e) {
    if (e.code === '42501') return 'denied';
    throw new Error(`unerwarteter Fehler bei „${sql}“: ${e.message}`);
  }
}
const snapshot = table => q(`select coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t)::text), '[]') as s from public.${table} t`).then(r => JSON.stringify(r[0].s));

test('jede Tabelle in public hat Row Level Security', async () => {
  eq(unprotected(await relations()), [], 'ohne RLS');
});
test('jede Tabelle in public steht in der Zugriffsmatrix', async () => {
  eq((await relations()).map(r => r.name), Object.keys(MATRIX).sort(), 'Tabellen in public');
});

for (const [table, cases] of Object.entries(MATRIX)) {
  for (const c of cases) {
    test(`${table}${c.name ? ` (${c.name})` : ''}: fremde Zeilen geschützt`, async () => {
      const total = Number((await q(`select count(*) as n from public.${table} where ${c.where}`))[0].n);
      if (total === 0) throw new Error('Testdaten fehlen: where trifft keine Zeile');
      const before = await snapshot(table);
      for (const [who, uid] of [['anon', null], ['user', A]]) {
        const got = {
          select: await attempt(uid, `select count(*) as n from public.${table} where ${c.where}`, total),
          insert: await attempt(uid, `insert into public.${table} ${c.insert}`),
          update: await attempt(uid, `update public.${table} set ${c.set} where ${c.where}`),
          delete: await attempt(uid, `delete from public.${table} where ${c.where}`),
        };
        eq(got, c[who], who === 'anon' ? 'Besucher ohne Konto' : 'fremder Nutzer');
      }
      eq(await snapshot(table), before, 'Tabelle danach unverändert');
      eq(await attempt(c.ownUid ?? B, `select count(*) as n from public.${table} where ${c.where}`, total), c.own, 'Gegenprobe: eigene Zeilen lesen');
    });
  }
}

/** Alles, was ein öffentliches Profil zeigt (Seite /spieler/:name). Eine Spalte mehr ist eine Datenschutz-Entscheidung. */
const PUBLIC_PROFILE = ['display_name', 'avatar', 'rating', 'ratings', 'counts', 'decisions', 'online', 'weekly', 'created_at'];
test('öffentliches Profil: Besucher und fremde Nutzer sehen genau die Spalten der Profilseite', async () => {
  for (const [who, uid] of [['Besucher ohne Konto', null], ['fremder Nutzer', A]]) {
    const rows = await as(uid, () => q(`select * from public.public_profile('Cem')`));
    eq(rows.map(r => r.display_name), ['Cem'], who);
    eq(Object.keys(rows[0]), PUBLIC_PROFILE, `${who}: Spalten`);
    if (JSON.stringify(rows).includes(C)) throw new Error(`${who}: Nutzer-id sichtbar`);
  }
});
test('privates Profil: public_profile() liefert Besuchern und fremden Nutzern nichts', async () => {
  for (const uid of [null, A]) eq(await as(uid, () => q(`select * from public.public_profile('Bea')`)), [], uid ? 'fremder Nutzer' : 'Besucher ohne Konto');
});

test('RLS-Prüfung erkennt eine Tabelle ohne RLS und eine Sicht ohne security_invoker', async () => {
  await db.exec(`create table public.zz_ohne_rls (id int); create view public.zz_sicht as select 1 as x;`);
  try {
    eq(unprotected(await relations()), ['zz_ohne_rls', 'zz_sicht'], 'gefunden');
  } finally {
    await db.exec(`drop view public.zz_sicht; drop table public.zz_ohne_rls;`);
  }
});
