// Supabase für Tests als fetch(): Browser-Module und Edge Functions laufen mit dem echten supabase-js, ihre Anfragen
// landen in PGlite (test/supabase-pglite.js). Nachgebaut sind nur die Teile von PostgREST, Auth und Realtime, die
// src/modes/online.js und supabase/functions/online brauchen; Unbekanntes bricht mit einem Fehler ab.
// Ersetzt keinen Lauf gegen ein echtes Supabase-Projekt (#22).
import module from 'node:module';
import { createClient as realClient } from '@supabase/supabase-js';
import { supabaseDb } from './supabase-pglite.js';

/** Edge Functions sind TypeScript; Node lädt sie ab 22.18 direkt. Grund zum Überspringen oder false. */
export const unsupported = !(process.features.typescript && module.registerHooks) && 'braucht Node ab 22.18 (TypeScript ohne Übersetzen)';

const URL_ = 'http://supabase.test', SERVICE = 'service-rolle', UUID = /^[0-9a-f-]{36}$/;
const { db } = await supabaseDb();
export const q = async (sql, p) => (await db.query(sql, p)).rows;
/** Am Ende aufrufen: Postgres hat eigene Timer, sonst läuft der Prozess eine Minute weiter. */
export const close = () => db.close();

const json = (body, status = 200) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const lit = v => `'${String(v).replaceAll("'", "''")}'`;
const ident = s => { if (!/^[a-z_]+$/.test(s)) throw new Error('unerwarteter Name: ' + s); return s; };
const idents = s => (s === '*' ? s : s.split(',').map(ident).join(', '));

/** Führt fn wie PostgREST in einer Transaktion mit der Rolle des Tokens aus (Nutzer-id, Service-Rolle oder Besucher). */
const asToken = (token, fn) => db.transaction(async tx => {
  const user = UUID.test(token), role = token === SERVICE ? 'service_role' : user ? 'authenticated' : 'anon';
  await tx.exec(`set local role ${role}; select set_config('request.jwt.claims', ${lit(user ? JSON.stringify({ sub: token }) : '')}, true);`);
  return fn(async (sql, p) => (await tx.query(sql, p)).rows);
});

// ---------- PostgREST ----------
const OPS = { eq: '=', neq: '<>', lt: '<' };
function filters(params) {
  const w = [];
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'on_conflict', 'columns'].includes(k)) continue;
    const [, op, x] = v.match(/^(\w+)\.(.*)$/s), list = op === 'in' && x.slice(1, -1).split(',').filter(Boolean).map(s => lit(s.replace(/^"(.*)"$/, '$1')));
    if (!list && !OPS[op]) throw new Error('unbekannter Filter: ' + v);
    w.push(list ? (list.length ? `${ident(k)} in (${list})` : 'false') : `${ident(k)} ${OPS[op]} ${lit(x)}`);
  }
  return w.length ? ' where ' + w.join(' and ') : '';
}
async function rpc(run, fn, args) {
  const [f] = await run('select proretset from pg_proc where oid = to_regproc($1)', ['public.' + ident(fn)]);
  if (!f || f.proretset) throw new Error(`${fn}: unbekannt oder liefert mehrere Zeilen, das ist nicht nachgebaut`);
  const types = await run(`select a.name, format_type(a.type, null) as type from pg_proc p, unnest(p.proargnames, p.proargtypes::oid[]) as a(name, type)
    where p.oid = to_regproc($1)`, ['public.' + ident(fn)]);
  const used = types.filter(t => Object.hasOwn(args, t.name));
  if (used.length !== Object.keys(args).length) throw new Error(`${fn} kennt nicht alle Parameter: ${Object.keys(args)}`);
  const from = used.length ? ` from jsonb_to_record($1::jsonb) as a(${used.map(t => `${t.name} ${t.type}`)})` : '';
  const [r] = await run(`select to_jsonb(public.${fn}(${used.map(t => `${t.name} => a.${t.name}`)})) as r${from}`, used.length ? [JSON.stringify(args)] : []);
  return r.r ?? null;
}
async function rest(req, url, token) {
  const path = url.pathname.slice('/rest/v1/'.length), P = url.searchParams, prefer = req.headers.get('prefer') || '';
  const body = req.method === 'POST' ? await req.json() : null;
  try {
    return await asToken(token, async run => {
      if (path.startsWith('rpc/')) return json(await rpc(run, path.slice(4), body));
      const table = 'public.' + ident(path), cols = P.get('select') ? idents(P.get('select')) : '*';
      let rows = [];
      if (req.method === 'GET') {
        const order = P.get('order')?.replace(/^(\w+)\.(asc|desc)$/, ' order by $1 $2') ?? '', limit = P.get('limit') ? ` limit ${Number(P.get('limit'))}` : '';
        rows = await run(`select to_jsonb(t) as r from (select ${cols} from ${table}${filters(P)}${order}${limit}) t`);
      } else {
        // Rückgabe nur auf Wunsch, wie PostgREST: ohne Leserecht scheitert sonst schon das Schreiben
        const back = prefer.includes('return=representation'), returning = back ? ` returning ${cols}` : '';
        let sql;
        if (req.method === 'DELETE') sql = `delete from ${table}${filters(P)}${returning}`;
        else if (req.method === 'POST') {
          const list = [body].flat(), keys = Object.keys(list[0]).map(ident), on = P.get('on_conflict');
          if (on && !prefer.includes('resolution=merge-duplicates')) throw new Error('upsert ohne Überschreiben ist nicht nachgebaut');
          sql = `insert into ${table} (${keys}) select ${keys} from jsonb_populate_recordset(null::${table}, ${lit(JSON.stringify(list))}::jsonb)`
            + (on ? ` on conflict (${idents(on)}) do update set ${keys.map(k => `${k} = excluded.${k}`)}` : '') + returning;
        } else throw new Error('nicht nachgebaut: ' + req.method);
        if (!back) { await run(sql); return new Response(null, { status: req.method === 'POST' ? 201 : 204 }); }
        rows = await run(`with x as (${sql}) select to_jsonb(x) as r from x`);
      }
      const out = rows.map(x => x.r);
      if (!req.headers.get('accept')?.includes('vnd.pgrst.object')) return json(out);
      return out.length === 1 ? json(out[0]) : json({ code: 'PGRST116', message: 'nicht genau eine Zeile', details: `The result contains ${out.length} rows` }, 406);
    });
  } catch (e) {
    return json({ code: e.code, message: e.message }, e.code === '42501' ? 403 : e.code === '23505' ? 409 : 400);
  }
}

// ---------- Realtime (nur match_seats) ----------
const channels = new Set();
/** Nutzer-ids, bei denen gerade keine Realtime-Meldungen ankommen. */
export const muted = new Set();
/** Schickt jedem Abonnenten seine geänderten Plätze; gelesen wird mit seinen Rechten, also mit Row Level Security. */
async function publish() {
  for (const ch of channels) {
    if (muted.has(ch.token)) continue;
    const rows = await asToken(ch.token, run => run(`select * from public.match_seats where ${ch.filter.replace(/^user_id=eq\.([0-9a-f-]{36})$/, "user_id = '$1'")} order by view ->> 'now'`));
    for (const row of rows) {
      const key = row.match_id, now = JSON.stringify(row.view);
      if (ch.sent.get(key) === now) continue;
      ch.sent.set(key, now);
      if (channels.has(ch)) ch.callback({ new: row });
    }
  }
}
/** Offene Kanäle eines Nutzers (abonniert und noch nicht entfernt). */
export const openChannels = token => [...channels].filter(ch => ch.token === token).length;
/**
 * Kanäle wie im echten RealtimeClient: channel() liefert zum selben Thema den vorhandenen Kanal, on() nach subscribe()
 * wirft denselben Fehler, und removeChannel() gibt das Thema erst frei, wenn der Server das Verlassen bestätigt hat.
 */
function fakeRealtime(sb, token) {
  const list = new Map();
  sb.channel = name => {
    const topic = 'realtime:' + name;
    if (list.has(topic)) return list.get(topic);
    const ch = {
      token, topic, state: 'closed', sent: new Map(),
      on(type, o, callback) {
        if (ch.state === 'joined') throw new Error(`cannot add \`${type}\` callbacks for ${topic} after \`subscribe()\`.`);
        Object.assign(ch, { filter: o.filter, callback });
        return ch;
      },
      subscribe(cb) {
        if (ch.state !== 'closed') return ch; // wie echt: ein zweites subscribe() tut nichts
        ch.state = 'joined'; ch.onStatus = cb;
        channels.add(ch); setImmediate(cb, 'SUBSCRIBED');
        return ch;
      },
    };
    list.set(topic, ch);
    return ch;
  };
  sb.removeChannel = async ch => {
    if (list.get(ch?.topic) !== ch) throw new TypeError('removeChannel braucht einen Kanal');
    ch.state = 'leaving'; channels.delete(ch);
    await new Promise(r => { setImmediate(r); });
    ch.state = 'closed'; list.delete(ch.topic); ch.onStatus?.('CLOSED');
    return 'ok';
  };
  return sb;
}

// ---------- fetch ----------
const functions = {};
/** Anfragen an Edge Functions mit Antwort: { name, user, body, status, data }; user ist das Token (Nutzer-id). */
export const calls = [];
async function fetch(input, init) {
  const req = new Request(input, init), url = new URL(req.url), token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (url.pathname === '/auth/v1/user') return UUID.test(token) ? json({ id: token, aud: 'authenticated' }) : json({ code: 401, msg: 'invalid token' }, 401);
  if (url.pathname.startsWith('/functions/v1/')) {
    const name = url.pathname.slice('/functions/v1/'.length), body = await req.clone().json(), res = await functions[name](req);
    calls.push({ name, user: token, body, status: res.status, data: await res.clone().json() });
    return res;
  }
  if (!url.pathname.startsWith('/rest/v1/')) throw new Error('unerwartete Adresse: ' + url);
  const res = await rest(req, url, token);
  if (req.method !== 'GET') await publish();
  return res;
}
/**
 * Wie createClient aus supabase-js, aber gegen PGlite. Die Edge Functions bekommen diese Fassung statt npm:@supabase/supabase-js.
 * @public Der Import entsteht erst im Lade-Hook unten, deshalb sieht knip ihn nicht.
 */
export const createClient = (url, key, options = {}) => realClient(url, key, { ...options, global: { fetch } });

// ---------- Module laden ----------
const accounts = new Map();
if (!unsupported) module.registerHooks({
  resolve(spec, context, next) {
    if (/^npm:@supabase\/supabase-js@/.test(spec)) return { url: import.meta.url, shortCircuit: true };
    // Jeder Spieler hat eine eigene Kopie von src/modes/online.js (…?konto=<id>), sein Konto kommt aus accounts
    const konto = spec === './account.js' && context.parentURL?.match(/\?konto=(.+)$/)?.[1];
    return konto ? { url: import.meta.url + '?konto=' + konto, shortCircuit: true } : next(spec, context);
  },
  load(url, context, next) {
    const konto = url.startsWith(import.meta.url) && url.match(/\?konto=(.+)$/)?.[1];
    if (!konto) return next(url, context);
    return { format: 'module', shortCircuit: true, source: `export const { enabled, getStatus, subscribe, supabase, refreshProfile } = globalThis.testKonten.get('${konto}');` };
  },
});
globalThis.testKonten = accounts;
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' }); // online.js hört auf visibilitychange

/** Lädt eine Edge Function und merkt sich ihren Handler. */
export async function loadFunction(name) {
  const env = { SUPABASE_URL: URL_, SUPABASE_SERVICE_ROLE_KEY: SERVICE };
  globalThis.Deno = { env: { get: k => env[k] }, serve: handler => { functions[name] = handler; } };
  try { await import(`../supabase/functions/${name}/index.ts`); } finally { delete globalThis.Deno; }
}

/** Neues Konto samt eigenem Browser-Modul online.js. logout() und login() melden ab und wieder an wie im selben Tab, login(id) als anderer Nutzer. */
export async function player(name) {
  const id = crypto.randomUUID(), listeners = new Set();
  await q('insert into auth.users (id) values ($1)', [id]);
  await q('update public.profiles set display_name = $2 where id = $1', [id, name]);
  const sb = fakeRealtime(createClient(URL_, 'besucher', { accessToken: async () => id }), id);
  let user = { id };
  accounts.set(id, { enabled: true, getStatus: () => ({ user }), subscribe: fn => { listeners.add(fn); }, supabase: async () => sb, refreshProfile: async () => {} });
  const online = await import(`../src/modes/online.js?konto=${id}`);
  const tell = () => { for (const fn of listeners) fn(); };
  return { id, name, sb, online, logout() { user = null; tell(); }, login(as = id) { user = { id: as }; tell(); } };
}
