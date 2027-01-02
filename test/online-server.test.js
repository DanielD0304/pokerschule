// Online-Spiel im Ganzen: src/modes/online.js (Browser) und supabase/functions/online (Server) spielen miteinander,
// mit echtem supabase-js auf beiden Seiten und Postgres in PGlite (test/supabase-http.js). Fängt Fehler, die erst zwischen
// beiden entstehen, etwa ein falsch benanntes Feld in der Anfrage (#104).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { calls, close, loadFunction, muted, openChannels, player, q, unsupported } from './supabase-http.js';
import { ACTION_NAME, BANK_MS, DUEL_HANDS, THINK_MS } from '../src/core/online.js';
import { tableHands } from '../src/core/table.js';

if (unsupported && process.env.CI) throw new Error(unsupported); // in der CI nicht still überspringen
const opts = { skip: unsupported };
if (!unsupported) await loadFunction('online');
const players = [];
const newPlayer = async name => { const p = await player(name); await p.online.startOnline(); players.push(p); return p; };
after(async () => { players.forEach(p => p.logout()); await close(); });

const view = p => p.online.getOnline().view;
/** Wartet, bis cond gilt (auch asynchron). setImmediate, weil ein Test setTimeout anhält. */
async function until(cond, what) {
  for (const end = performance.now() + 15000; !await cond();) {
    if (performance.now() > end) throw new Error('kommt nicht: ' + what);
    await new Promise(r => { setImmediate(r); });
  }
}
/** Macht einen Zug wie ein Klick auf den Knopf und prüft, dass er ankommt. Liefert den Zug. */
async function move(p, a) {
  const before = view(p), hand = before.hand;
  await p.online.act(a);
  assert.equal(p.online.getOnline().error, null, `„${a}“ wird angenommen`);
  await until(() => view(p).now > before.now || view(p).hand?.turn?.who !== 'me' || view(p).hand.no !== hand.no || view(p).status !== 'active', 'neue Sicht nach dem Zug');
  return { hand: hand.no, seat: before.seat, a };
}
/** Name des Zugs in der Hand: Beide Einsatzgrößen heißen dort Bet. */
const zug = a => (['b33', 'b75'].includes(a) ? 'bet' : a);
/** Spielt das Match mit den Knöpfen, die die Sicht anbietet, zu Ende. In jeder dritten Hand immer der höchste Einsatz, sonst reihum: So kommt jede Zugart vor. */
async function playOut(a, b, pick = (o, no, i) => o[no % 3 === 2 ? o.length - 1 : i % o.length].a) {
  const moves = [], id = view(a).id;
  while (view(a).status === 'active') {
    const p = [a, b].find(x => view(x).hand?.options.length);
    assert.ok(p, 'einer von beiden ist am Zug');
    const { no, options: o } = view(p).hand;
    moves.push(await move(p, pick(o, no, moves.length)));
    assert.ok(moves.length < 200, 'das Match endet');
  }
  await until(() => [a, b].every(p => view(p).id === id && view(p).status === 'finished'), 'Ende bei beiden');
  return moves;
}
/** Der Server hat genau die geklickten Züge verbucht, beide sehen dieselbe Analyse, und das Match ist gespeichert. */
async function checkRecord(a, b, moves) {
  const r = view(a).record, mine = view(a).id;
  assert.deepEqual(view(b).record, r);
  assert.deepEqual(r.hands.flatMap(h => h.log.filter(l => l.a !== 'auto').map(l => ({ hand: h.no, seat: l.seat, a: l.a }))), moves);
  assert.equal(r.decisions.length, moves.length);
  assert.ok(r.decisions.every(d => !d.timeout));
  const [m] = await q('select status, record from public.matches where id = $1', [mine]);
  assert.equal(m.status, 'finished');
  for (const p of [a, b]) {
    const [h] = await p.online.history();
    assert.equal(h.id, mine);
    assert.equal(h.seat, view(p).seat);
    assert.deepEqual(h.record, r);
  }
}
const ratings = async (p, kind) => (await q('select online -> $2 as o from public.profiles where id = $1', [p.id, kind]))[0].o;

test('Einladung, Push/Fold mit echten Zügen bis zum Ende, Revanche, Aufgeben', opts, async () => {
  const [a, b] = [await newPlayer('Anna'), await newPlayer('Bea')];
  const code = await a.online.createInvite('pf10');
  assert.match(code, /^[A-Z2-9]{8}$/);
  assert.deepEqual(await b.online.peekInvite(code), { name: 'Anna', format: 'pf10', own: false });
  await b.online.acceptInvite(code);
  await until(() => view(a) && view(b), 'Match bei beiden');
  assert.equal(view(a).opp.name, 'Bea');

  // Ablehnen: nicht am Zug, kein erlaubter Zug. Beides ändert nichts.
  const [on, off] = view(a).hand.turn.who === 'me' ? [a, b] : [b, a];
  for (const [p, x, msg] of [[off, 'fold', 'Du bist nicht am Zug.'], [on, '3bet', 'Diese Aktion ist hier nicht möglich.'], [on, 'act', 'Diese Aktion ist hier nicht möglich.']]) {
    await p.online.act(x);
    assert.equal(p.online.getOnline().error, msg);
  }
  assert.equal(view(on).hand.turn.who, 'me');

  const moves = await playOut(a, b);
  await checkRecord(a, b, moves);
  for (const p of [a, b]) if (view(p).record.result.score !== null) assert.equal((await ratings(p, 'pf')).games, 1);

  const old = view(a).id;
  await a.online.rematch();
  await until(() => view(b).rematch[1], 'Angebot beim Gegner');
  await b.online.rematch();
  await until(() => [a, b].every(p => view(p).id !== old && view(p).status === 'active'), 'neues Match');
  assert.equal(view(a).seat, 1, 'Plätze sind getauscht');
  await b.online.resign();
  await until(() => [a, b].every(p => view(p).status === 'finished'), 'Ende nach Aufgeben');
  assert.equal(view(a).record.result.reason, 'resign');
});

test('Gegnersuche, Preflop-Duell mit echten Zügen über alle zehn Hände', opts, async () => {
  const [a, b] = [await newPlayer('Cem'), await newPlayer('Dora')];
  const queued = async (p, n) => (await q('select 1 from public.online_queue where user_id = $1', [p.id])).length === n;
  a.online.findOpponent('duel');
  await until(() => queued(a, 1), 'Platz in der Warteschlange');
  a.online.cancelSearch();
  await until(() => queued(a, 0), 'Suche abgebrochen');
  a.online.findOpponent('duel');
  await until(() => queued(a, 1), 'Platz in der Warteschlange');
  b.online.findOpponent('duel');
  await until(() => view(a)?.status === 'active' && view(b)?.status === 'active', 'Match bei beiden');
  const moves = await playOut(a, b);
  await checkRecord(a, b, moves);
  assert.equal(view(a).record.hands.length, DUEL_HANDS);
  assert.equal(view(a).record.result.reason, 'hands');
  for (const p of [a, b]) assert.equal((await ratings(p, 'duel')).games, 1);
});

test('Preflop-Tisch mit Bots: Einladung und Suche, echte Züge bis zum Ende, kein Einfluss auf Ratings', opts, async () => {
  const [a, b] = [await newPlayer('Ida'), await newPlayer('Jan')];
  const code = await a.online.createInvite('table6');
  assert.equal((await b.online.peekInvite(code)).format, 'table6');
  await b.online.acceptInvite(code);
  await until(() => view(a) && view(b), 'Match bei beiden');
  assert.deepEqual(view(a).players.map(p => !!p.bot), [false, false, true, true, true, true]);
  // Ein Zug für eine Stelle, die schon vorbei ist, zählt nicht
  const on = [a, b].find(p => view(p).hand.turn.who === 'me');
  const { error } = await on.sb.functions.invoke('online', { body: { action: 'act', match: view(on).id, hand: 1, node: 'z99', move: 'fold' } });
  assert.match((await error.context.json()).error, /zu spät/);

  const moves = await playOut(a, b), r = view(a).record;
  assert.deepEqual(view(b).record, r);
  assert.deepEqual(r.hands.flatMap(h => h.log.filter(l => l.seat < 2).map(l => ({ hand: h.no, seat: l.seat, a: l.a }))), moves);
  assert.equal(r.hands.length, tableHands(6));
  assert.equal(r.result.reason, 'hands');
  const [m] = await q('select status, players, names from public.matches where id = $1', [view(a).id]);
  assert.deepEqual(m, { status: 'finished', players: [a.id, b.id], names: ['Ida', 'Jan'] }); // Bots stehen nur in record
  assert.deepEqual((await a.online.history())[0].record, r);
  for (const p of [a, b]) {
    assert.equal(await ratings(p, 'table'), null);
    assert.deepEqual(await q('select 1 from public.fair_play where user_id = $1', [p.id]), []);
  }
  const old = view(a).id;
  await a.online.rematch(); await b.online.rematch();
  await until(() => [a, b].every(p => view(p).id !== old && view(p).status === 'active'), 'Revanche');
  assert.equal(view(a).players.length, 6);
  await a.online.resign();
  await until(() => [a, b].every(p => view(p).status === 'finished'), 'Ende nach Aufgeben');

  a.online.findOpponent('table3');
  await until(async () => (await q('select 1 from public.online_queue where user_id = $1', [a.id])).length === 1, 'Platz in der Warteschlange');
  b.online.findOpponent('table3');
  await until(() => [a, b].every(p => view(p)?.status === 'active' && view(p).format === 'table3'), 'Tisch über die Suche');
  await b.online.resign();
});

test('Ganze Hände mit Bots: ein Match über alle Straßen, kein Einfluss auf Ratings', opts, async () => {
  const [a, b] = [await newPlayer('Kai'), await newPlayer('Lea')];
  await b.online.acceptInvite(await a.online.createInvite('full4'));
  await until(() => view(a) && view(b), 'Match bei beiden');
  // Meist checken und mitgehen, damit viele Hände den River erreichen; jeder dritte Zug setzt
  const calm = (o, _no, i) => (['check', 'call'].map(x => o.find(q => q.a === x)).find(x => x && i % 3) ?? o[1]).a;
  const moves = await playOut(a, b, calm), r = view(a).record;
  assert.deepEqual(view(b).record, r);
  const log = r.hands.flatMap(h => h.log.filter(l => l.seat < 2).map(l => ({ hand: h.no, seat: l.seat, a: l.a })));
  assert.deepEqual(log, moves.map(m => ({ ...m, a: zug(m.a) })));
  assert.equal(r.hands.length, tableHands(4));
  assert.ok(r.hands.some(h => h.log.some(l => l.s === 3)), 'mindestens eine Hand mit Zügen am River');
  assert.deepEqual((await a.online.history())[0].record, r);
  for (const p of [a, b]) {
    assert.equal(await ratings(p, 'table'), null);
    assert.deepEqual(await q('select 1 from public.fair_play where user_id = $1', [p.id]), []);
  }
});

test('Ein doppelter Klick foldet nicht die nächste Hand, der eigene Zug erscheint auch ohne Realtime', opts, async () => {
  const [a, b] = [await newPlayer('Gero'), await newPlayer('Hedi')];
  await b.online.acceptInvite(await a.online.createInvite('pf20'));
  await until(() => view(a) && view(b), 'Match bei beiden');
  const [sb, bb] = view(a).hand.turn.who === 'me' ? [a, b] : [b, a];
  await move(sb, 'push');
  await until(() => view(bb).hand.turn.who === 'me', 'Big Blind am Zug');
  // Veraltete Züge direkt an den Server: Der Spieler ist dran und darf folden, aber die Stelle (hier) oder die Hand (unten) ist vorbei
  const late = async (hand, node) => {
    const { error } = await bb.sb.functions.invoke('online', { body: { action: 'act', match: view(bb).id, hand, node, move: 'fold' } });
    assert.match((await error.context.json()).error, /zu spät/);
  };
  await late(1, 'pf_sb');
  // Nach dem Fold ist der Big Blind als Small Blind der nächsten Hand sofort wieder dran, und Fold ist dort auch erlaubt
  muted.add(bb.id);
  const from = calls.length;
  await Promise.all([bb.online.act('fold'), bb.online.act('fold')]);
  assert.equal(view(bb).handNo, 2);
  assert.deepEqual([view(bb).hand.turn.who, view(bb).hand.log], ['me', []]);
  assert.deepEqual(calls.slice(from).map(c => c.status), [200]);
  assert.equal(bb.online.getOnline().error, null);
  await late(1, view(bb).hand.node);
  muted.delete(bb.id);
  await move(bb, 'fold');
  await until(() => [a, b].every(p => view(p).handNo === 3), 'dritte Hand');
});

test('Läuft die Bedenkzeit ab, meldet der Browser das, und der Zug zählt als Fold', opts, async t => {
  const [a, b] = [await newPlayer('Emil'), await newPlayer('Fine')];
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  await b.online.acceptInvite(await a.online.createInvite('pf20'));
  await until(() => view(a) && view(b), 'Match bei beiden');
  const slow = view(a).hand.turn.who === 'me' ? a : b;
  t.mock.timers.tick(THINK_MS + BANK_MS + 700);
  await until(() => [a, b].every(p => view(p).handNo === 2), 'nächste Hand');
  assert.deepEqual(view(slow).hands[0].log, [{ who: 'me', a: 'fold', timeout: true }]);
  // Der nächste Zug kommt wieder an
  await move([a, b].find(p => view(p).hand.turn.who === 'me'), 'fold');
  await until(() => [a, b].every(p => view(p).handNo === 3), 'dritte Hand');
});

// ---------- Abmelden und wieder Anmelden im selben Tab (#111) ----------
const PING = 16000; // etwas mehr als PING_MS in src/modes/online.js, weniger als eine Bedenkzeit
const lastSeen = async p => (await q('select last_seen from public.match_seats where match_id = $1 and user_id = $2', [p.match, p.id]))[0].last_seen;
/**
 * Merkt sich ab jetzt alle Timer, die das Browser-Modul anlegt. Liefert je Spieler, wie viele davon noch laufen (am Aufrufer erkannt).
 * Nur nach mock.timers.enable(): Das Ende der Simulation stellt auch die echten Funktionen wieder her.
 */
function watchTimers() {
  const open = new Map();
  for (const [start, stop] of [['setInterval', 'clearInterval'], ['setTimeout', 'clearTimeout']]) {
    const begin = globalThis[start], end = globalThis[stop];
    globalThis[start] = (fn, ...x) => {
      const id = begin((...y) => { if (start === 'setTimeout') open.delete(id); return fn(...y); }, ...x);
      open.set(id, { start, stack: new Error().stack });
      return id;
    };
    globalThis[stop] = id => { open.delete(id); end(id); };
  }
  return p => [...open.values()].filter(x => x.stack.includes(`online.js?konto=${p.id}`)).map(x => x.start).sort();
}
/** Hält die Antwort auf die nächste Datenbankabfrage von p zurück. arrived: Antwort da; release() stellt sie zu. */
function holdNext(p) {
  const from = p.sb.from, held = { arrived: false };
  p.sb.from = table => {
    p.sb.from = from;
    const query = from.call(p.sb, table), select = query.select;
    query.select = (...x) => {
      const f = select.apply(query, x), send = f.then;
      f.then = (ok, bad) => send.call(f, res => { held.release = () => ok(res); held.arrived = true; }, bad);
      return f;
    };
    return query;
  };
  return held;
}
const oldSeen = p => q("update public.match_seats set last_seen = '2000-01-01' where match_id = $1 and user_id = $2", [p.match, p.id]);

test('Abmelden schließt Kanal und Timer, nach dem Anmelden im selben Tab laufen Live-Updates und Lebenszeichen', opts, async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const timers = watchTimers();
  const [a, b] = [await newPlayer('Mia'), await newPlayer('Nils')];
  await b.online.acceptInvite(await a.online.createInvite('pf20'));
  await until(() => view(a) && view(b), 'Match bei beiden');
  a.match = view(a).id;
  assert.equal(openChannels(a.id), 1);
  for (let round = 1; round <= 2; round++) {
    assert.deepEqual(timers(a), ['setInterval', 'setTimeout'], 'Lebenszeichen und Bedenkzeit laufen');
    a.logout();
    assert.deepEqual(timers(a), [], 'kein Timer mehr offen');
    assert.equal(a.online.getOnline().phase, 'idle');
    await until(() => openChannels(a.id) === 0, 'Kanal geschlossen');
    // Weder Lebenszeichen noch Meldungen an den Server
    const from = calls.length;
    await oldSeen(a);
    t.mock.timers.tick(PING);
    await new Promise(r => { setImmediate(r); });
    assert.equal((await lastSeen(a)).getFullYear(), 2000, 'kein Lebenszeichen nach dem Abmelden');
    assert.deepEqual(calls.slice(from).filter(c => c.user === a.id), []);

    a.login();
    await a.online.startOnline();
    assert.equal(a.online.getOnline().error, null);
    await until(() => a.online.getOnline().live && view(a)?.id === a.match, `Match wieder da (Runde ${round})`);
    assert.equal(openChannels(a.id), 1);
    // Lebenszeichen
    await oldSeen(a);
    t.mock.timers.tick(PING);
    await until(async () => (await lastSeen(a)).getFullYear() > 2000, 'Lebenszeichen nach dem Anmelden');
    // Live-Update: Zieht der Gegner, sieht a das nur über Realtime
    if (view(a).hand.turn.who === 'me') await move(a, view(a).hand.options[0].a);
    await until(() => view(b).hand?.turn?.who === 'me', 'Gegner am Zug');
    const before = view(a).now;
    await move(b, view(b).hand.options[0].a);
    await until(() => view(a).now > before, `Live-Update nach dem Anmelden (Runde ${round})`);
  }
});

test('Schlägt der Start fehl, klappt der nächste Versuch', opts, async () => {
  const p = await player('Ole');
  players.push(p);
  const channel = p.sb.channel;
  p.sb.channel = () => { throw new Error('Verbindung weg'); };
  await p.online.startOnline();
  assert.equal(p.online.getOnline().live, false);
  assert.match(p.online.getOnline().error, /Live-Verbindung/);
  p.sb.channel = channel;
  await p.online.startOnline();
  await until(() => p.online.getOnline().live, 'zweiter Versuch verbunden');
  assert.equal(openChannels(p.id), 1);
  assert.equal(p.online.getOnline().error, null, 'der Hinweis verschwindet, sobald die Verbindung steht');
});

test('Auch ohne Live-Verbindung sendet ein Match Lebenszeichen, und Abmelden räumt es weg', opts, async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const timers = watchTimers();
  const a = await player('Uwe'), b = await newPlayer('Vera'), channel = a.sb.channel;
  players.push(a);
  a.sb.channel = () => { throw new Error('Verbindung weg'); };
  await a.online.startOnline();
  await a.online.acceptInvite(await b.online.createInvite('pf20'));
  a.match = view(a).id;
  await oldSeen(a);
  t.mock.timers.tick(PING);
  await until(async () => (await lastSeen(a)).getFullYear() > 2000, 'Lebenszeichen ohne Live-Verbindung');
  // Ein weiterer gescheiterter Versuch lässt das laufende Match stehen
  await a.online.startOnline();
  assert.equal(view(a)?.id, a.match);
  assert.deepEqual(timers(a), ['setInterval', 'setTimeout']);
  a.logout();
  assert.equal(view(a), null);
  assert.equal(a.online.getOnline().phase, 'idle');
  assert.deepEqual(timers(a), []);
  // Wieder angemeldet und verbunden: Das Match ist zurück
  a.sb.channel = channel;
  a.login();
  await a.online.startOnline();
  await until(() => a.online.getOnline().live && view(a)?.id === a.match, 'Match nach dem Verbinden');
  assert.equal(openChannels(a.id), 1);
});

test('Wer sich abmeldet, während der Start noch wartet, bekommt keinen Kanal', opts, async () => {
  const p = await player('Pia');
  players.push(p);
  const start = p.online.startOnline();
  p.logout();
  await start;
  await new Promise(r => { setImmediate(r); });
  assert.equal(openChannels(p.id), 0);
  assert.equal(p.online.getOnline().live, false);
  // Danach lässt sich ganz normal anmelden
  p.login();
  await p.online.startOnline();
  await until(() => p.online.getOnline().live, 'verbunden nach neuem Anmelden');
  assert.equal(openChannels(p.id), 1);
});

test('Wechselt der Nutzer, während der Start noch wartet, entsteht nur der Kanal des neuen', opts, async () => {
  const p = await player('Rosa'), other = crypto.randomUUID(), names = [], channel = p.sb.channel;
  players.push(p);
  p.sb.channel = name => { names.push(name); return channel(name); };
  const first = p.online.startOnline();
  p.login(other);
  await Promise.all([first, p.online.startOnline()]);
  assert.equal(names.length, 1);
  assert.ok(names[0].includes(other));
  assert.equal(openChannels(p.id), 1);
});

test('Eine Antwort, die erst nach dem Abmelden kommt, holt das Match nicht zurück', opts, async () => {
  const [a, b] = [await newPlayer('Sven'), await newPlayer('Tina')];
  await b.online.acceptInvite(await a.online.createInvite('pf20'));
  await until(() => view(a) && view(b), 'Match bei beiden');
  const from = a.sb.from;
  let asked = 0, done = 0;
  // Die Antwort auf die Ladeanfrage kommt erst, wenn a schon abgemeldet ist
  a.sb.from = table => {
    asked++;
    const query = from.call(a.sb, table), then = query.select;
    query.select = (...x) => {
      const f = then.apply(query, x), send = f.then;
      f.then = (ok, bad) => send.call(f, res => { a.logout(); ok(res); done++; }, bad);
      return f;
    };
    return query;
  };
  globalThis.document.dispatchEvent(new Event('visibilitychange')); // lädt das offene Match neu
  await until(() => asked && done, 'Antwort nach dem Abmelden');
  await new Promise(r => { setImmediate(r); });
  a.sb.from = from;
  assert.equal(view(a), null);
  assert.equal(a.online.getOnline().phase, 'idle');
});

for (const way of ['loadOpen', 'loadMatch']) {
  test(`Eine Antwort aus der vorigen Anmeldung desselben Kontos verdrängt das neue Match nicht (${way})`, opts, async () => {
    const [a, b] = [await newPlayer('Willi_' + way), await newPlayer('Xenia_' + way)];
    const code = await b.online.createInvite('pf20');
    let held, accepted;
    if (way === 'loadMatch') { held = holdNext(a); accepted = a.online.acceptInvite(code); } else await a.online.acceptInvite(code);
    await until(() => view(a)?.status === 'active' && view(b), 'erstes Match bei beiden');
    const old = view(a).id;
    if (way === 'loadOpen') { held = holdNext(a); globalThis.document.dispatchEvent(new Event('visibilitychange')); }
    await until(() => held.arrived, 'zurückgehaltene Antwort');
    a.logout();
    await b.online.resign();
    a.login();
    await a.online.startOnline();
    await until(() => a.online.getOnline().live, 'wieder verbunden');
    await a.online.acceptInvite(await b.online.createInvite('pf20'));
    await until(() => view(a)?.status === 'active' && view(a).id !== old, 'zweites Match');
    const now = view(a).id;
    held.release();
    await accepted;
    await new Promise(r => { setImmediate(r); });
    assert.equal(view(a).id, now);
  });
}

test('Jede Aktion der Edge Function wurde vom Browser aufgerufen und keine andere', opts, () => {
  const source = fs.readFileSync(new URL('../supabase/functions/online/index.ts', import.meta.url), 'utf8');
  const known = [...source.matchAll(/^ {4}case '(\w+)':/gm)].map(m => m[1]);
  assert.ok(known.length >= 9);
  assert.deepEqual([...new Set(calls.map(c => c.body.action))].sort(), known.sort());
  assert.ok(!calls.some(c => c.data?.error === 'Unbekannte Aktion.' || c.status >= 500));
  // Jede Zugart beider Spielarten wurde angenommen
  const played = calls.filter(c => c.body.action === 'act' && c.status === 200).map(c => zug(c.body.move));
  assert.deepEqual([...new Set(played)].sort(), Object.keys(ACTION_NAME).sort());
});
