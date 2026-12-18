// Supabase in PGlite (Postgres als WebAssembly) für die Datenbank-Tests, ohne Docker.
// Nachgebildet sind die Rollen anon, authenticated und service_role, auth.users und auth.uid() aus den JWT-Claims,
// dazu die Standardrechte, die Supabase im Schema public vergibt. Danach laufen alle Migrationen der Reihe nach.
// Ersetzt keinen Lauf gegen ein echtes Supabase-Projekt (supabase test db, #22).
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const dir = new URL('../supabase/migrations/', import.meta.url);

/** Neue Datenbank mit allen Migrationen. `as(uid, fn)` führt fn als Nutzer uid aus (null: anon). */
export async function supabaseDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; grant usage on schema auth to anon, authenticated, service_role;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub', '')::uuid $$;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  `);
  for (const f of fs.readdirSync(dir).sort()) await db.exec(fs.readFileSync(new URL(f, dir), 'utf8'));
  async function as(uid, fn) {
    await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; select set_config('request.jwt.claims', '${uid ? JSON.stringify({ sub: uid }) : ''}', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`); }
  }
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  return { db, as, q };
}
