// Preflop-Tisch mit Bots: Regeln, Bots, Sicht der Browser, Zeit und Nachprüfen der Decks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { makeTables } from '../src/core/preflop.js';
import { cardFromStr } from '../src/core/cards.js';
import { BANK_MS, FORMATS, GRACE_MS, THINK_MS, commitText, makeContext, needsHand, shuffledDeck } from '../src/core/online.js';
import * as M from '../src/core/table.js';

const T = makeTables(JSON.parse(fs.readFileSync(new URL('../public/data/pf-data.json', import.meta.url), 'utf8')));
const ctx = makeContext({ T, rand: () => .5 }); // ohne Schwankung: Grenzen der Bots gelten genau
const A = { id: 'a', name: 'Anna' }, B = { id: 'b', name: 'Bea' };
/** Ohne Mischen: Reihenfolge am Tisch Anna, Bea, Bot 1, …; in Hand 1 handelt Anna zuerst. */
const newTable = (n, now = 0) => M.createMatch({ id: 't', format: 'table' + n, players: [A, B], now, randInt: k => k - 1 });
const cards = str => str.split(/\s+/).map(cardFromStr);
/** Karten in der Reihenfolge der Plätze, danach das Board. */
function deal(S, str, now = 0) {
  const top = cards(str), deck = [...top, ...Array.from({ length: 52 }, (_, k) => k).filter(k => !top.includes(k))];
  M.startHand(ctx, S, { deck, salt: 'salz', commit: 'h' + S.handNo }, now);
}
const log = S => (S.hand.done ? S.hands.at(-1) : S.hand).log.map(x => `${x.seat} ${x.a}`).join(', ');
const options = (S, seat) => M.viewFor(ctx, S, seat, 0).hand.options.map(o => o.label);
const ok = (S, seat, a, now = S.hand.at) => assert.deepEqual(M.act(ctx, S, seat, a, now), { ok: true });

test('Match anlegen: Formate, Sitzordnung, Zahl der Hände', () => {
  for (const n of [3, 4, 5, 6]) {
    const S = newTable(n);
    assert.equal(S.players.length, n);
    assert.deepEqual(S.players.map(p => !!p.bot), S.players.map((_, i) => i > 1));
    assert.ok(S.players.slice(2).every(p => M.STYLES[p.style]));
    assert.match(FORMATS['table' + n].name, new RegExp(`mit ${n - 2} Bot`));
    assert.ok(M.tableHands(n) >= 10 && M.tableHands(n) % n === 0);
  }
  const mixed = M.createMatch({ id: 't', format: 'table6', players: [A, B], now: 0, randInt: () => 0 });
  assert.deepEqual([...mixed.order].sort(), [0, 1, 2, 3, 4, 5]);
  assert.notDeepEqual(mixed.order, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual([0, 1, 2].map(i => M.posName(i, 3)), ['BTN', 'SB', 'BB']);
  assert.deepEqual([0, 5].map(i => M.posName(i, 6)), ['UTG', 'BB']);
  assert.throws(() => M.createMatch({ id: 't', format: 'duel', players: [A, B], now: 0, randInt: () => 0 }), /Format/);
  assert.throws(() => M.createMatch({ id: 't', format: 'table3', players: [A, A], now: 0, randInt: () => 0 }), /zwei verschiedene/);
  assert.throws(() => M.startHand(ctx, newTable(3), { deck: [1, 1], salt: '', commit: '' }, 0), /Deck/);
});

test('Setzrunde: jeder Erhöhung folgt eine neue Runde, die Größen steigen fest bis All-in', () => {
  const S = newTable(3);
  deal(S, '7h 6h Kd Kc As Ah 2c 3c 4d 9s Js'); // Anna BTN, Bea SB, Bot BB mit Assen
  assert.deepEqual(options(S, 0), ['Fold', 'Raise auf 2,5']);
  assert.deepEqual(options(S, 1), []);
  assert.deepEqual(M.act(ctx, S, 1, 'fold', 0), { ok: false, error: 'Du bist nicht am Zug.' });
  assert.match(M.act(ctx, S, 0, 'call', 0).error, /nicht möglich/); // kein Limp
  ok(S, 0, 'raise');
  assert.deepEqual(options(S, 1), ['Fold', 'Call 2', '3-Bet auf 10']);
  ok(S, 1, '3bet');
  assert.equal(log(S), '0 raise, 1 3bet, 2 4bet', 'der Bot 4-bettet mit Assen sofort');
  assert.deepEqual(options(S, 0), ['Fold', 'Call 19,5', 'All-in (100)']);
  ok(S, 0, 'fold');
  assert.deepEqual(options(S, 1), ['Fold', 'Call 12', 'All-in (100)']);
  ok(S, 1, 'jam');
  assert.equal(log(S), '0 raise, 1 3bet, 2 4bet, 0 fold, 1 jam, 2 call');
  const r = S.hands[0].result;
  assert.deepEqual([r.pot, r.winners, r.showdown], [202.5, [2], true]);
  assert.deepEqual(r.net, [-2.5, -100, 102.5]);
  assert.deepEqual(S.net, r.net);
  assert.equal(r.names[0], null, 'wer gefoldet hat, zeigt nichts');
  assert.deepEqual([S.hands[0].cards[0], S.hands[0].cards[2]], [null, cards('As Ah')]);
});

test('Alle folden zum Big Blind, ohne Showdown bleiben die Karten verdeckt', () => {
  const S = newTable(3);
  deal(S, '7h 2c 8d 3c As Ah 2d 3d 4d 9s Js');
  ok(S, 0, 'fold'); ok(S, 1, 'fold');
  assert.deepEqual(S.hands[0].result, { net: [0, -.5, .5], pot: 1.5, winners: [2], showdown: false, names: null });
  assert.deepEqual([S.hands[0].cards, S.hands[0].board], [null, null]);
  const [seen] = M.viewFor(ctx, S, 0, 0).hands;
  assert.deepEqual([seen.own, seen.cards], [cards('7h 2c'), null], 'die eigenen gefoldeten Karten sieht man weiter');
  assert.ok(needsHand(S));
});

test('Geteilter Pot: der unteilbare Rest geht an den ersten Gewinner, die Summe bleibt null', () => {
  const S = newTable(4); // Anna CO, Bea BTN, Bot 1 SB, Bot 2 BB
  deal(S, '7h 6h 8d 7d 7c 2h Kc Jh As Ks Qs Js Ts');
  ok(S, 0, 'raise'); ok(S, 1, 'call');
  assert.equal(log(S), '0 raise, 1 call, 2 fold, 3 call');
  assert.deepEqual(S.hands[0].result.winners, [0, 1, 3]);
  assert.deepEqual(S.hands[0].result.net, [.18, .16, -.5, .16]); // Pot 8 BB durch drei
});

test('Bots: stärkere Hände erhöhen, mittlere gehen mit, schwache folden; der Stil verschiebt die Grenze', () => {
  const bb = (hand, style, first = 'raise') => { // Bot im Big Blind gegen einen Raise vom Button
    const S = newTable(3); S.players[2].style = style;
    deal(S, `7h 6h 8d 3c ${hand} 2c 2d 4d 9s Js`);
    ok(S, 0, first); ok(S, 1, 'fold');
    return S.hands[0]?.log[2].a ?? S.hand.log[2].a;
  };
  assert.deepEqual(['As Ah', 'Kd Tc', '7c 2h'].map(h => bb(h, 'normal')), ['3bet', 'call', 'fold']);
  const width = style => { let n = 0; for (const h of ['Qd Tc', 'Kh 8c', 'Jd 9d', 'Ac 5h', 'Kd 5c', 'Qc 8h']) if (bb(h, style) !== 'fold') n++; return n; };
  assert.ok(width('tight') < width('normal') && width('normal') < width('loose'), [width('tight'), width('normal'), width('loose')].join());
});

test('Der Browser sieht nur eigene Karten, und die Namen der Menschen stehen nur in me, opp und record', () => {
  const S = newTable(6);
  deal(S, '7h 6h Kd Kc As Ah Qc Qd 9h 9d 8c 8s 2c 3c 4d Ts Js');
  for (const seat of [0, 1]) {
    const v = M.viewFor(ctx, S, seat, 0), json = JSON.stringify(v);
    assert.deepEqual(v.hand.cards, S.hand.cards[seat]);
    assert.ok(!/deck|salt|board|queue/.test(json));
    S.hand.cards.forEach((c, p) => { if (p !== seat) assert.ok(!json.includes(JSON.stringify(c)), 'Karten von Spieler ' + p); });
    assert.deepEqual(v.players.slice(0, 2), [{}, {}]);
    assert.equal(v.record, undefined);
    assert.equal(json.split('Anna').length - 1, 1);
  }
});

test('Bot-Stile: je Bot frei ausgelost, der Browser erfährt sie erst nach dem Match', () => {
  const styles = randInt => M.createMatch({ id: 't', format: 'table6', players: [A, B], now: 0, randInt }).players.slice(2).map(p => p.style);
  assert.deepEqual(styles(() => 0), Array(4).fill('tight'), 'auch viermal derselbe Stil ist möglich');
  let x = 7;
  const count = { tight: 0, normal: 0, loose: 0 }, rnd = n => Math.floor((x = (x * 48271) % 2147483647) / 2147483647 * n);
  for (let i = 0; i < 1500; i++) for (const s of styles(rnd)) count[s]++;
  for (const [s, n] of Object.entries(count)) assert.ok(Math.abs(n - 2000) < 200, `${s}: ${n} von 6000`);

  const S = newTable(6), all = S.players.slice(2).map(p => p.style);
  deal(S, '7h 6h Kd Kc As Ah Qc Qd 9h 9d 8c 8s 2c 3c 4d Ts Js');
  const leak = v => JSON.stringify(v).match(/style|tight|normal|loose/)?.[0];
  for (const seat of [0, 1]) assert.equal(leak(M.viewFor(ctx, S, seat, 0)), undefined, 'während des Matches');
  M.resign(S, 0, 500);
  const v = M.viewFor(ctx, S, 1, 500);
  assert.deepEqual(v.record.players.slice(2).map(p => p.style), all, 'danach im Record');
});

test('Züge der Bots kommen nacheinander, danach beginnt die Bedenkzeit', () => {
  const S = newTable(4, 1000);
  deal(S, '7h 6h 8d 7d As Ah Kc Kh 2c 3c 4d 9s Js', 1000);
  ok(S, 0, 'raise', 5000); ok(S, 1, 'fold', 6000);
  assert.equal(log(S), '0 raise, 1 fold, 2 3bet, 3 4bet');
  const v = M.viewFor(ctx, S, 0, 6000), h = v.hand;
  assert.deepEqual(h.log.map(x => x.at), [5000, 6000, 6000 + M.BOT_MS, 6000 + 2 * M.BOT_MS]);
  assert.deepEqual([h.turn.since, h.turn.deadline], [6000 + 2 * M.BOT_MS, 6000 + 2 * M.BOT_MS + THINK_MS + BANK_MS]);
  assert.deepEqual(M.replay(h, 6000 + M.BOT_MS).bets, [2.5, 0, 10, 1]);
  assert.deepEqual([M.replay(h).pot, M.replay(h).level, M.replay(h).folded], [34.5, 3, [false, true, false, false]]);
  assert.deepEqual([h.node, S.hand.node], ['z4', 'z4']); // der Server vergleicht mit dem gespeicherten Zustand
  // nächste Hand erst nach der Pause, ab dem letzten Zug der Bots gerechnet
  ok(S, 0, 'fold', 9000);
  assert.ok(S.hand.done && S.hand.end >= 9000 + M.BOT_MS);
  const end = S.hand.end;
  deal(S, '7h 6h 8d 7d As Ah Kc Kh 2c 3c 4d 9s Js', 9000);
  assert.equal(S.hand.start, end + M.TABLE_PAUSE_MS);
  assert.deepEqual(S.hand.seats, [1, 2, 3, 0], 'der Button wandert eins weiter');
});

test('Bedenkzeit, Zeitbank, Verbindungsabbruch und Aufgeben', () => {
  const start = () => { const S = newTable(3); deal(S, '7h 6h 8d 7d As Ah 2c 3c 4d 9s Js'); return S; };
  let S = start();
  const seen = t => [t, t];
  assert.equal(M.checkTimeouts(ctx, S, THINK_MS, seen(THINK_MS)), null);
  ok(S, 0, 'raise', THINK_MS + 4000);
  assert.deepEqual(S.banks, [BANK_MS - 4000, BANK_MS]);
  const late = S.hand.turn.deadline;
  assert.equal(M.checkTimeouts(ctx, S, late, seen(late)), 'timeout');
  assert.deepEqual([S.hand.log[1].seat, S.hand.log[1].a, S.hand.log[1].timeout], [1, 'fold', true]);
  assert.equal(S.banks[1], 0);

  S = start();
  const r = M.act(ctx, S, 0, 'raise', S.hand.turn.deadline + GRACE_MS + 1);
  assert.deepEqual([r.ok, r.changed], [false, true]);
  assert.equal(S.hand.log[0].a, 'fold');

  S = start();
  assert.equal(M.checkTimeouts(ctx, S, 70000, [70000, 0]), 'forfeit');
  assert.deepEqual([S.status, S.result.loser, S.hands[0].result], ['finished', 1, null]);
  assert.equal(M.checkTimeouts(ctx, S, 70000, [0, 0]), null);
  S = start();
  assert.equal(M.checkTimeouts(ctx, S, 70000, [0, 0]), 'abandoned');
  assert.equal(S.result.loser, null);

  S = start();
  assert.throws(() => M.matchRecord(S), /läuft noch/);
  assert.deepEqual(M.resign(S, 0, 500), { ok: true });
  assert.equal(M.resign(S, 0, 500).ok, false);
  assert.equal(M.act(ctx, S, 0, 'fold', 500).ok, false);
  assert.deepEqual([S.result.reason, S.result.loser, S.result.rank], ['resign', 0, [1, 1, 1]]);
});

test('Ganze Matches: Endstand geht auf, jede Position gleich oft, Decks lassen sich nachprüfen', async () => {
  const sha = async t => crypto.createHash('sha256').update(t).digest('hex');
  let x = 11;
  const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647, randInt = n => Math.floor(rnd() * n), C = makeContext({ T, rand: rnd });
  const seen = new Set();
  for (let m = 0; m < 80; m++) {
    const n = 3 + m % 4;
    let S = M.createMatch({ id: 'm' + m, format: 'table' + n, players: [A, B], now: 0, randInt }), now = 0;
    while (S.status === 'active') {
      if (needsHand(S)) { const deck = shuffledDeck(randInt), salt = 's' + S.handNo; M.startHand(C, S, { deck, salt, commit: await sha(commitText(deck, salt)) }, now); }
      S = JSON.parse(JSON.stringify(S)); // wie in der Datenbank zwischen zwei Zügen
      if (S.status !== 'active' || S.hand.done) continue;
      const { seat, since } = S.hand.turn, o = M.viewFor(C, S, seat, since).hand.options, a = o[randInt(o.length)].a;
      seen.add(a); now = since + 100;
      assert.deepEqual(M.act(C, S, seat, a, now), { ok: true });
    }
    assert.equal(S.hands.length, M.tableHands(n));
    assert.ok(Math.abs(S.net.reduce((a, b) => a + b, 0)) < 1e-9);
    for (let p = 0; p < n; p++) for (let i = 0; i < n; i++) assert.equal(S.hands.filter(h => h.seats[i] === p).length, M.tableHands(n) / n);
    assert.equal(S.result.reason, 'hands');
    assert.equal(S.result.rank[S.net.indexOf(Math.max(...S.net))], 1);
    const rec = M.viewFor(C, S, 1, now).record;
    assert.deepEqual(rec.players.slice(0, 2), [{ name: 'Anna' }, { name: 'Bea' }]);
    assert.equal(rec.decisions, undefined, 'keine Bewertung');
    assert.deepEqual(await M.verifyTable(rec, sha), []);
    const h = rec.hands[1]; [h.cards[0], h.cards[1]] = [h.cards[1], h.cards[0]];
    assert.deepEqual(await M.verifyTable(rec, sha), [2]);
  }
  assert.deepEqual([...seen].sort(), ['3bet', '4bet', 'call', 'fold', 'jam', 'raise']);
});
