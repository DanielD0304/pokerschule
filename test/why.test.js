// „Warum?“-Abschnitt: Zahlen und Regeln aus src/core/why.js, von Hand gerechnet und breit über die echten Solver-Daten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TIE, EPS_EV, BLOCK_DIFF, VALUE, SHIFT, CLEAR, pct, reach, flopEquities, reaction, price, blockers, distribution, explain, postflopWhy, duelWhy } from '../src/core/why.js';
import { cardFromStr as c, CMB, labelId } from '../src/core/cards.js';
import { exactEq } from '../src/core/equity.js';
import { judge } from '../src/core/rating.js';
import { makeTables } from '../src/core/preflop.js';
import { makeHU } from '../src/core/hutree.js';
import { makeSpot, SPOT_KEYS } from '../src/core/spots.js';

const read = f => JSON.parse(fs.readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} statt ${b}`);
const combo = s => c(s.slice(0, 2)) * 52 + c(s.slice(2));
const cards = s => s.match(/../g).map(c);
const texts = y => [y.title, ...y.bars.map(b => b.label + ' ' + b.text), ...y.points.map(p => p.text), y.verdict.text];
const point = (y, key) => y.points.find(p => p.key === key)?.text;

// Winziger River: Der Bot (SB) checkt oder setzt 5 in einen Pot von 10, du (BB) foldest, callst oder erhöhst auf 15.
const TREE = {
  r_root: { p: 'SB', a: ['check', 'b'], c: ['t_x', 'r_v'] },
  t_x: { t: 'sd', pot: 10, inv: 5 },
  r_v: { p: 'BB', a: ['fold', 'call', 'raise'], c: ['t_f', 't_c', 'r_r'] },
  t_f: { t: 'fold', sb: 5 }, t_c: { t: 'sd', pot: 20, inv: 10 },
  r_r: { p: 'SB', a: ['fold', 'call'], c: ['t_fr', 't_cr'] },
  t_fr: { t: 'fold', sb: -10 }, t_cr: { t: 'sd', pot: 40, inv: 20 },
};
const BOARD = '2s7h9dJcQs';
// AA schlägt KK, 44 verliert; KK ist deine Hand. Der Bot setzt AA immer, 44 zur Hälfte, KK (Split) nie.
const river = (over = {}) => ({
  sb: { c: ['AsAh', 'AdAc', '4s4h', '4d4c', 'KsKh', 'KdKc'].map(combo), w: [1000, 1000, 1000, 1000, 1000, 1000] },
  bb: { c: [combo('KdKc')], w: [1000] },
  n: {
    r_root: { s: [0, 100, 0, 100, 50, 50, 50, 50, 100, 0, 100, 0] },
    r_v: { s: [0, 100, 0], e: [] },
    r_r: { s: [0, 100, 0, 100, 100, 0, 100, 0, 50, 50, 50, 50] },
  }, ...over,
});
const L = ['Fold', 'Call 5', 'Raise auf 15'];
const tiny = (over = {}, sol = river()) => postflopWhy({ kind: 'river', sol, tree: TREE, id: 'r_v', hero: cards('KdKc'), board: cards(BOARD), k: 1, ev: [-5, -3.33, -6.67], labels: L, ...over });

test('Prozent: 0 % und 100 % nur, wenn exakt', () => {
  assert.equal(pct(0), '0 %'); assert.equal(pct(1), '100 %');
  assert.equal(pct(.0001), 'unter 1 %'); assert.equal(pct(.996), 'über 99 %');
  assert.equal(pct(.004, 1), '0,4 %'); assert.equal(pct(.0004, 1), 'unter 0,1 %'); assert.equal(pct(.9996, 1), 'über 99,9 %');
  assert.equal(pct(1e-15), '0 %'); assert.equal(pct(1 - 1e-15), '100 %');
  assert.equal(pct(.255), '26 %'); assert.equal(pct(.01), '1 %');
});

test('Handrechnung am kleinen River: Range, Preis, Reaktion, Einordnung', () => {
  const y = tiny();
  // Range am Knoten mit dem Zittern der EV-Rechnung: AA 2 · 0,9975, 44 2 · 0,5, KsKh 0,0025; KdKc hältst du selbst
  const aa = 2 * .9975, f4 = 2 * .5, kk = .0025, W = aa + f4 + kk, eq = (f4 + kk / 2) / W;
  near(y.bars[0].share, f4 / W); near(y.bars[1].share, kk / W); near(y.bars[2].share, aa / W);
  near(y.price.eq, eq); near(y.price.need, .25); assert.equal(y.price.cost, 5); assert.equal(y.price.pot, 20);
  assert.equal(y.price.exact, true); assert.equal(y.price.says, 'mehr');
  assert.match(point(y, 'preis'), /kostet 5 BB.*20 BB.*brauchst 25,0 %.*Equity ist 33,4 % \(Split Pots zählen halb\).*Call bringt damit mehr als Fold/);
  // richtig gecallt: verglichen wird mit der nächstbesten Option, hier Fold
  assert.deepEqual([y.verdict.rule, y.verdict.best, y.verdict.other], ['preis+', 1, 0]);
  assert.match(y.verdict.text, /^Call 5 ist besser als Fold\. Du hast 33,4 % Equity, gebraucht werden nur 25,0 %\.$/);
  // Raise gewählt: 44 foldet, AA callt immer, KsKh zur Hälfte
  const z = tiny({ k: 2 }), r = z.reactions[2];
  near(r.fold, (f4 + kk / 2) / W); near(r.share[0] + r.share[1], 1); near(r.eqCont, kk / 4 / (aa + kk / 2));
  assert.deepEqual([z.verdict.rule, z.verdict.best, z.verdict.other], ['passiv', 1, 2]);
  assert.match(point(z, 'reaktion'), /^Auf „Raise auf 15“ antwortet seine Range so: Fold 33 %, Call 67 %\. Gegen die Hände, die weitermachen, hast du unter 0,1 % Equity\./);
  assert.match(point(z, 'reaktion'), /weniger verlässlich/); // deine Range erhöht hier nie
});

test('Kollision: Kombos mit deinen Karten zählen nicht mit', () => {
  // mit AdAc bleibt von AA nur AsAh (Split); 44 und KK schlägst du
  const bb = { c: [combo('AdAc')], w: [1000] };
  const y = postflopWhy({ kind: 'river', sol: { ...river(), bb }, tree: TREE, id: 'r_v', hero: cards('AdAc'), board: cards(BOARD), k: 1, ev: [-5, 5, 0], labels: L });
  const W = .9975 + 2 * .5 + 2 * .0025;
  near(y.bars[0].share, (2 * .5 + 2 * .0025) / W); near(y.bars[1].share, .9975 / W); near(y.bars[2].share, 0);
  // auf dem Weg zählen nur Knoten, an denen der Gegner selbst handelt
  assert.deepEqual(reach([1, 2], TREE, [['r_root', 1], ['r_v', 2]], 'SB', (id, i) => id === 'r_root' ? [.5, .25][i] : 0), [.5, .5]);
});

test('Grenzfälle: 0 %, 100 % und Split', () => {
  const only = s => ({ ...river(), sb: { c: s.map(combo), w: s.map(() => 1000) }, n: { r_root: { s: s.flatMap(() => [0, 100]) }, r_v: { s: [0, 100, 0] }, r_r: { s: s.flatMap(() => [100, 0]) } } });
  const lose = tiny({ ev: [-5, -10, -20], k: 0 }, only(['AsAh', 'AdAc']));
  assert.deepEqual(lose.bars.map(b => b.text), ['0 %', '0 %', '100 %']);
  assert.match(point(lose, 'preis'), /Equity ist 0 %, .*weniger als Fold/); assert.equal(lose.verdict.rule, 'preis-');
  const win = tiny({ ev: [-5, 10, 10.5], k: 2 }, only(['4s4h', '4d4c']));
  assert.deepEqual(win.bars.map(b => b.text), ['100 %', '0 %', '0 %']);
  assert.match(point(win, 'preis'), /Equity ist 100 %/);
  assert.equal(win.reactions[2].fold, 1); assert.equal(win.reactions[2].eqCont, null);
  assert.equal(win.verdict.rule, 'alle-folden'); assert.doesNotMatch(texts(win).join(), /weitermachen/);
  const split = tiny({ ev: [-5, 0, 0], k: 1 }, only(['KsKh']));
  assert.deepEqual(split.bars.map(b => b.text), ['0 %', '100 %', '0 %']); near(split.price.eq, .5);
  assert.equal(split.verdict.rule, 'gleich'); assert.match(split.verdict.text, /^Call 5 und Raise auf 15 liegen weniger als 0,03 BB auseinander/);
});

test('Leere Gegner-Range: klare Aussage, keine Zahlen', () => {
  const none = river(); none.n = { ...none.n, r_root: { s: [100, 0, 100, 0, 100, 0, 100, 0, 100, 0, 100, 0] } };
  // auch der Fall, dass nur Kombos übrig sind, die mit deinen Karten kollidieren
  const own = river(); own.n = { ...own.n, r_root: { s: [100, 0, 100, 0, 100, 0, 100, 0, 100, 0, 0, 100] } };
  for (const sol of [none, own]) for (const k of [0, 1, 2]) {
    const y = tiny({ k }, sol);
    assert.equal(y.empty, true); assert.equal(y.bars.length, 0); assert.equal(y.price, null);
    assert.match(point(y, 'leer'), /praktisch mit keiner Hand/); assert.equal(y.verdict.rule, 'ev'); assert.equal(y.verdict.best, 1);
    assert.doesNotMatch(texts(y).join(), /NaN|undefined|null|Infinity/);
  }
});

/** Situation ohne Kartendaten: Gewichte und Equity direkt gesetzt, Reaktion auf eine Bet über fold[]. */
const plain = ({ w, full = w, eq, fold = w.map(() => 0), kind = 'river', ...over }) => ({
  kind, id: 'a', pos: 'SB', k: 0, ev: [0, 1], labels: ['Check', 'Bet 5'], w, full, eq, noise: 0, fresh: false, own: [1], ownStrat: () => .5,
  tree: { a: { p: 'SB', a: ['check', 'b'], c: ['t', 'v'] }, t: { t: 'sd', pot: 10, inv: 5 }, v: { p: 'BB', a: ['fold', 'call'], c: ['f', 'g'] }, f: { t: 'fold', sb: 5 }, g: { t: 'sd', pot: 20, inv: 10 } },
  strat: (id, i, k) => k === 0 ? fold[i] : 1 - fold[i], ...over,
});

test('Blocker: nur ab der festen Schwelle und nur in der Richtung der Zahlen', () => {
  const S = d => plain({ full: [10, 10], w: [10 - 10 * d, 10], eq: [0, 1], fold: [0, 1] });
  const a = i => i === 0 ? 1 : 0, b = i => i === 1 ? 1 : 0;
  assert.equal(blockers(S(BLOCK_DIFF - .001), a, b), null);
  const hit = blockers(S(BLOCK_DIFF + .001), a, b); near(hit.a, BLOCK_DIFF + .001); near(hit.b, 0);
  assert.equal(blockers(plain({ full: [100, 4], w: [100, 0], eq: [0, 1] }), a, b), null, 'winzige Gruppe zählt nicht');
  assert.match(point(explain(S(.2)), 'blocker'), /20 % der Hände, die auf „Bet 5“ weitermachen, aber keine der Hände, die folden\. Er foldet dadurch etwas öfter/);
  assert.match(point(explain(plain({ full: [10, 10], w: [9, 7], eq: [0, 1], fold: [0, 1] })), 'blocker'), /30 % der Hände, die auf „Bet 5“ folden, aber nur 10 % der Hände, die weitermachen\. Er foldet dadurch etwas seltener/);
  assert.equal(point(explain(S(.01)), 'blocker'), undefined);
  // gegnerische Bet am River: Hände, die dich schlagen, gegen Hände, die du schlägst
  const facing = w => explain({ ...plain({ full: [10, 10], w, eq: [0, 1] }), id: 'v', pos: 'BB', labels: ['Fold', 'Call 5'], ev: [-5, 0] });
  assert.match(point(facing([8, 10]), 'blocker'), /20 % der Hände, die dich schlagen, aber keine der Hände, die du schlägst\. Das hebt deine Equity/);
  assert.match(point(facing([10, 8]), 'blocker'), /20 % der Hände, die du schlägst, aber keine der Hände, die dich schlagen\. Das senkt deine Equity/);
});

test('Einordnung: Regeln für Bets, Checks und Größen', () => {
  const v = S => explain(S).verdict;
  assert.match(v(plain({ w: [1, 1], eq: [1, 0], fold: [0, .9] })).text, /90,9 % Equity\. Das ist eine Value-Bet/);
  assert.match(v(plain({ w: [1, 1], eq: [1, 0], fold: [1, .5] })).text, /foldet der Bot 75 % seiner Hände.*0 % Equity.*Das ist ein Bluff/);
  assert.doesNotMatch(v(plain({ w: [1, 1], eq: [.4, .3], fold: [.5, .5] })).text, /Bluff|Value/, 'mittlere Equity trägt keinen Begriff');
  assert.doesNotMatch(v(plain({ kind: 'flop', w: [1, 1], eq: [1, 0], fold: [0, .9] })).text, /Bluff|Value/, 'nur am River');
  const check = o => v(plain({ ev: [1, 0], ...o }));
  assert.equal(check({ w: [1, 1], eq: [1, 0], fold: [1, 0] }).rule, 'passiv');
  assert.equal(check({ w: [1, 1], eq: [.1, .1], fold: [.5, .5] }).rule, 'schwach');
  assert.equal(check({ w: [1], eq: [.9] }).rule, 'ev');
  // Check, nach dem der Gegner selbst setzt
  const T = { ...plain({ w: [1], eq: [.9] }).tree, a: { p: 'SB', a: ['check', 'b'], c: ['q', 'v'] }, q: { p: 'BB', a: ['check', 'b'], c: ['t', 'g'] } };
  const probe = v(plain({ w: [1], eq: [.9], ev: [1, 0], tree: T, strat: (id, i, k) => id === 'q' ? [.4, .6][k] : [0, 1][k] }));
  assert.equal(probe.rule, 'probe'); assert.match(probe.text, /setzt der Bot selbst mit 60 %/);
  // drei Optionen: zwei beste gleichauf, deine Wahl schlechter
  const T3 = { ...plain({ w: [1], eq: [.9] }).tree, a: { p: 'SB', a: ['check', 'b', 'c'], c: ['t', 'v', 'v'] } };
  const three = o => v(plain({ w: [1, 1], eq: [.9, .1], fold: [0, 1], tree: T3, labels: ['Check', 'Klein', 'Groß'], ...o }));
  assert.match(three({ ev: [0, 1, 1.01], k: 0 }).text, /^Klein und Groß liegen .* praktisch gleich gut\. Groß ist besser als Check\./);
  // Größen: nur, wenn mindestens eine Zahl für die bessere spricht. Hier: gleiche Reaktion auf beide
  assert.equal(three({ ev: [0, 1, 2], k: 1 }).rule, 'ev');
  const T4 = { ...T3, a: { ...T3.a, c: ['t', 'v', 'v2'] }, v2: { p: 'BB', a: ['fold', 'call'], c: ['f', 'g'] } };
  const sizes = (small, big, ev) => three({ ev, k: ev[1] > ev[2] ? 2 : 1, tree: T4, strat: (id, i, k) => { const f = (id === 'v2' ? big : small)[i]; return k ? 1 - f : f; } });
  // Groß: mehr Folds (nur schlechte Hände), höhere Equity der Hände, die bleiben, gegen dich
  const more = sizes([0, .2], [0, .6], [0, 1, 2]); assert.equal(more.rule, 'groesse');
  assert.match(more.text, /^Groß ist besser als Klein\. Auf „Groß“ foldet der Bot 30 % seiner Hände, und gegen den Rest hast du .* auf „Klein“ sind es 10 % und/);
  assert.equal(sizes([.6, 0], [0, 0], [0, 1, 2]).rule, 'groesse', 'weniger Folds, aber mehr Equity');
  assert.equal(sizes([0, 0], [.2, .8], [0, 2, 1]).rule, 'ev', 'Folds und Equity sprechen für die schlechtere Größe');
});

test('Einordnung: Begriffe und Formulierungen an den Rändern', () => {
  const v = S => explain(S).verdict;
  // genau 50 % oder überwiegend Split Pots: kein „Value-Bet“
  for (const [eq, w] of [[[1, 0], [1, 1]], [[1, 0], [1 + SHIFT, 1]], [[.5, .5, 1], [4, 4, 1]]]) { const x = v(plain({ w, eq })); assert.equal(x.rule, 'value'); assert.doesNotMatch(x.text, /Value-Bet/); }
  assert.match(v(plain({ w: [6, 4], eq: [1, 0] })).text, /60,0 % Equity\. Das ist eine Value-Bet/);
  // foldet er nie, gibt es keinen „Rest“, und 0 % ist nicht „nur 0 %“
  assert.match(v(plain({ ev: [1, 0], w: [1, 1], eq: [0, 0] })).text, /foldet der Bot keine seiner Hände, und gegen sie hast du 0 % Equity\./);
  // Preis: kleiner Vorsprung zählt, wenn die eigene Rechnung ihn trifft; sonst Verweis auf die Tabelle statt auf den Spielbaum
  const facing = (win, ev) => ({ ...plain({ w: [win, 1 - win], eq: [1, 0] }), id: 'v', pos: 'BB', labels: ['Fold', 'Call 5'], ev, k: 0 });
  const near25 = facing(.251, [-5, -4.965]); // Call: 0,251 · 20 − 10 = −4,98, Vorsprung laut Tabelle 0,035, gerechnet 0,02
  assert.equal(price({ ...near25, ev: [-5, -4.965] }).says, 'offen'); assert.equal(price({ ...near25, ev: [-5, -4.969] }).says, 'offen');
  const hit = facing(.2514, [-5, -4.965]); assert.equal(price(hit).says, 'mehr'); // gerechnet 0,028
  assert.equal(v({ ...hit, k: 1 }).rule, 'preis+');
  assert.match(v({ ...near25, ev: [-5, -4.965] }).text, /Vorsprung beträgt 0,0[34] BB\. Er kommt aus der EV-Tabelle/);
  assert.doesNotMatch(v(near25).text, /Spielbaum/);
});

test('Preis: Bei geschätzter Realisierung zählt die Schätzung, nicht die Equity', () => {
  const tree = { v: { p: 'BB', a: ['fold', 'call'], c: ['f', 'g'] }, f: { t: 'fold', sb: 1 }, g: { t: 'sd', pot: 5, inv: 2.5, d: .1 } };
  const S = { ...plain({ kind: 'duel', w: [1], eq: [.35] }), tree, id: 'v', pos: 'BB', labels: ['Fold', 'Call 1,5'] };
  const share = 1 - (.65 + .1 * 4 * .65 * .35); // = 0,259: Equity 35 % über dem Preis von 30 %, Anteil darunter
  const p = price({ ...S, ev: [-1, 5 * share - 2.5] });
  near(p.need, .3); near(p.share, share); assert.equal(p.exact, false); assert.equal(p.says, 'weniger');
  const y = explain({ ...S, ev: [-1, 5 * share - 2.5], k: 1 });
  assert.match(point(y, 'preis'), /Equity ist 35,0 %\. Weil die Hand weitergeht.*außer Position auf 25,9 %\. Call bringt damit weniger als Fold/);
  assert.equal(price({ ...S, ev: [-1, .5] }).says, 'offen'); // Tabelle widerspricht: kein Schluss
  assert.equal(price({ ...S, eq: [.4], ev: [-1, -.99] }).says, 'gleich');
  assert.match(point(explain({ ...S, ev: [-1, .5] }), 'preis'), /es gilt die Tabelle/);
  assert.equal(reaction({ ...S, ev: [-1, 0] }, 1), null); // nach dem Call entscheidet niemand mehr
});

test('Verteilung: fünf Bänder ohne Lücke', () => {
  const S = plain({ kind: 'flop', w: [1, 1, 1, 1, 1, 1], eq: [0, .2, .4, .6, .8, 1] });
  assert.deepEqual(distribution(S).map(b => Math.round(b.share * 6)), [1, 1, 1, 1, 2]);
});

test('Flop-Equity stimmt exakt mit exactEq überein', () => {
  const me = cards('AhTd'), board = cards('As7d2c'), get = flopEquities(me, board);
  for (const o of ['KsKh', 'AcTc', '7c7h', '4d3d', 'QhJh']) near(get(...cards(o)), exactEq(me, cards(o), board));
  assert.equal(flopEquities(me, board), get, 'dieselbe Hand wird nicht neu gerechnet');
  near(flopEquities(cards('KsKh'), board)(...me), 1 - get(...cards('KsKh')));
});

test('EPS_EV und TIE entsprechen Solver und Einstufung', () => {
  const src = fs.readFileSync(new URL('../solver/riversolve.js', import.meta.url), 'utf8');
  assert.equal(+src.match(/EPS_EV = (\.\d+)/)[1], EPS_EV);
  assert.equal(judge([0, -(TIE - 1e-6)], 0).q, 'eq'); assert.notEqual(judge([0, -(TIE + 1e-6)], 0).q, 'eq');
});

// ---------- Eigenschaften über die echten Daten ----------

const T = makeTables(read('pf-data.json')), HU = makeHU(T, { tree: read('hu-tree.json'), strat: read('hu-strat.json') });
const index = read('flop/index.json'), riverData = read('river-data.json');
const BAD = /NaN|undefined|null|Infinity|\[object/;

/** Prüft ein Ergebnis gegen EV-Tabelle und Einstufung. */
function check(y, ev, k, acts, kind, where) {
  const j = judge(ev, k), all = texts(y).join('\n');
  assert.doesNotMatch(all, BAD, where);
  assert.equal(y.verdict.best, j.bi, where);
  if (j.q === 'eq') { assert.equal(y.verdict.rule, 'gleich', where); assert.match(y.verdict.text, /praktisch gleich gut/, where); }
  else {
    assert.ok(ev[j.bi] - ev[y.verdict.other] >= (j.correct ? j.gap - 1e-9 : TIE), where);
    if (!j.correct) assert.equal(y.verdict.other, k, where);
  }
  if (y.empty) return;
  near(y.bars.reduce((s, b) => s + b.share, 0), 1, 1e-9);
  for (const r of Object.values(y.reactions)) near(r.share.reduce((a, b) => a + b, 0), 1, 1e-9);
  const p = y.price, f = acts.indexOf('fold'), c0 = acts.indexOf('call');
  if (p?.says === 'mehr') assert.ok(ev[c0] > ev[f], where);
  if (p?.says === 'weniger') assert.ok(ev[c0] < ev[f], where);
  const [m, r] = [y.verdict.rule, y.reactions[j.bi]];
  if (/Value-Bet|Bluff/.test(all)) assert.equal(kind, 'river', where);
  if (m === 'value' && r) assert.ok(r.eqCont >= VALUE, where);
  if (/Value-Bet/.test(all)) assert.ok(r.eqCont >= VALUE + SHIFT && r.split < .5, where);
  assert.doesNotMatch(all, /nur 0 %|foldet darauf 0 %/, where);
  // Größen: Die Zahlen sprechen nie beide für die schlechtere
  if (m === 'groesse') { const o = y.reactions[k] ?? null; if (o && k !== j.bi) assert.ok(r.fold - o.fold >= CLEAR || r.eqCont - o.eqCont >= CLEAR, where); }
  if (m === 'preis+') assert.ok(p.share >= p.need, where);
  if (m === 'preis-') assert.ok(p.share <= p.need, where);
  // Call-EV aus Anteil · Pot − Einsatz gegen die Tabelle
  return p ? Math.abs(p.share * p.pot - p.inv - ev[c0]) : null;
}
const quantile = (xs, q) => xs.sort((a, b) => a - b)[Math.floor(xs.length * q)];

test('River, alle Spots: Sätze vollständig, Einordnung und Call-EV passen zur Tabelle', () => {
  const off = [], rules = new Set(); let n = 0, open = 0, priced = 0;
  for (const sol of riverData.spots) for (const [id, node] of Object.entries(sol.tree)) {
    if (node.t) continue;
    const side = node.p === 'SB' ? sol.sb : sol.bb, A = node.a.length;
    for (let i = n % 7; i < side.c.length; i += 29) {
      const ev = sol.n[id].e.slice(i * A, i * A + A).map(x => x / 100), k = n++ % A, h = side.c[i];
      const y = postflopWhy({ kind: 'river', sol, tree: sol.tree, id, hero: [Math.floor(h / 52), h % 52], board: cards(sol.board), k, ev, labels: node.a.map(a => 'X' + a) });
      const d = check(y, ev, k, node.a, 'river', `${sol.board} ${id} ${i}`); rules.add(y.verdict.rule);
      if (d !== null && d !== undefined) { priced++; off.push(d / sol.P); if (y.price.says === 'offen') open++; }
    }
  }
  assert.ok(n > 1500, `nur ${n} Entscheidungen`);
  for (const r of ['gleich', 'preis+', 'preis-', 'passiv', 'value', 'folds', 'fold-raise', 'groesse']) assert.ok(rules.has(r), 'Regel nie benutzt: ' + r);
  // Toleranz: Strategien stehen auf ganze Prozent gerundet in den Daten, das zählt nur bei sehr dünnen Ranges
  assert.ok(quantile(off, .5) < .003, `Median ${quantile(off, .5)} Pot`); assert.ok(quantile(off, .9) < .03, `90 % ${quantile(off, .9)} Pot`);
  assert.ok(open / priced < .1, `${open} von ${priced} ohne Schluss`);
});

test('Flop und Duell: Stichprobe ohne Widerspruch zur Tabelle', () => {
  let seed = 11; const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const boards = [0, 9, 23, 41, 58].map(i => read('flop/' + index.boards[i].board + '.json')), ctx = { HU, flop: { tree: index.tree, boards } };
  const off = [];
  for (const key of SPOT_KEYS.filter(k => !k.startsWith('river'))) for (let i = 0; i < (key.startsWith('duel') ? 120 : 14); i++) {
    const s = makeSpot(ctx, key, rand); if (!s) continue;
    const k = i % s.ev.length, base = { id: s.node, k, ev: s.ev, labels: s.options };
    const y = s.kind === 'duel' ? duelWhy({ ...T, tree: HU.tree, strat: HU.strat, h: s.ref[0], ...base })
      : postflopWhy({ kind: 'flop', sol: boards.find(b => b.board === s.ref[0]), tree: index.tree, hero: s.hero, board: s.board, ...base });
    const d = check(y, s.ev, k, s.acts, s.kind, `${key} ${s.ref}`);
    if (d !== null && d !== undefined) { if (s.kind === 'duel') assert.ok(d < .001, `${key}: ${d}`); else off.push(d); }
  }
  assert.ok(quantile(off, .9) < .1, `90 % ${quantile(off, .9)} BB`);
});

test('Duell: Kartenkollision auf Klassenebene', () => {
  const y = duelWhy({ ...T, tree: HU.tree, strat: HU.strat, id: 'root', h: labelId('AA'), k: 1, ev: [-.5, 3], labels: ['Fold', 'Raise auf 2,5'] });
  // Handrechnung: AA gegen eine zufällige Hand, 1225 mögliche Kombos, davon eine AA
  near(T.CPT[labelId('AA')].reduce((a, b) => a + b, 0), 1225); near(T.CPT[labelId('AA')][labelId('AA')], 1);
  assert.equal(CMB[labelId('AA')].length, 6);
  assert.match(point(y, 'equity'), /85,\d %/); assert.equal(y.verdict.rule, 'value');
});
