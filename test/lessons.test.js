// Konzept-Lektionen (Roadmap 05, C-01): Fragen, Übungen, Speicherstand und jede inhaltliche Aussage der Texte
// gegen die echten Solver-Daten in public/data. Schlägt nach einem neuen Solver-Lauf eine Aussage fehl, muss der Text
// in src/core/lessons.js angepasst werden, nicht der Test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as L from '../src/core/lessons.js';
import { LESSON_LIST, PRACTICE_N, cleanLessons, mergeLessons, lessonDone, lessonStatus, isLesson } from '../src/core/lessonlist.js';
import { load, save, defaults, normalize, exportState, importState, KEY, VERSION } from '../src/core/storage.js';
import { merge, same, isEmpty, summary } from '../src/core/sync.js';
import { answer } from '../src/core/spots.js';
import { GOOD } from '../src/core/rating.js';
import { flushSuit, nodeAt, freq, share, avgEv, inAction, mdf, bluffShare } from '../src/core/lessons.js';

const read = f => JSON.parse(fs.readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
const idx = read('flop/index.json'), river = read('river-data.json');
const board = b => { const m = idx.boards.find(x => x.board === b); return { ...read('flop/' + b + '.json'), w: m.w, tags: m.tags }; };
/** Genau die Daten, die die Seite lädt: nur die Boards aus needs. */
const ctxFor = id => { const n = L.lessonNeeds(id); return { flop: n.flop.length ? { tree: idx.tree, boards: n.flop.map(board) } : null, river: n.river ? river : null }; };
const CTX = Object.fromEntries(LESSON_LIST.map(l => [l.id, ctxFor(l.id)]));
const BUILT = Object.fromEntries(LESSON_LIST.map(l => [l.id, L.buildLesson(CTX[l.id], l.id)]));
const seeded = (x = 7) => () => (x = (x * 16807) % 2147483647) / 2147483647;
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} ${a} statt ${b} ± ${eps}`);
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const cor = (x, y) => { const mx = avg(x), my = avg(y), s = (a, b, ma, mb) => a.reduce((t, v, i) => t + (v - ma) * (b[i] - mb), 0); return s(x, y, mx, my) / Math.sqrt(s(x, x, mx, mx) * s(y, y, my, my)); };
const ctxR = { river };
const at = (b, n) => nodeAt(ctxR, 'river', b, n);

// ---------- Aufbau ----------

test('fünf Lektionen, vollständig aufgebaut, drei gültige Fragen je Lektion', () => {
  assert.equal(LESSON_LIST.length, 5);
  for (const { id } of LESSON_LIST) {
    const l = BUILT[id], all = JSON.stringify([l.sections, l.questions, l.takeaways, l.limits, l.terms]);
    assert.ok(isLesson(id) && l.title && l.text);
    assert.doesNotMatch(all, /undefined|NaN|null|Infinity|\[object/, id);
    assert.ok(l.limits.length >= 2 && /Lösungsgüte|gelöst/.test(l.limits[0]), id + ' nennt Modell und Grenzen');
    assert.equal(l.takeaways.length, 3);
    assert.equal(l.questions.length, 3);
    for (const q of l.questions) {
      assert.ok(q.q && q.why);
      assert.ok(q.options.length >= 3 && new Set(q.options).size === q.options.length);
      assert.ok(Number.isInteger(q.right) && q.right >= 0 && q.right < q.options.length);
    }
    assert.ok(new Set(l.questions.map(q => q.right)).size > 1, id + ': richtige Antwort nicht immer an derselben Stelle');
    for (const s of l.sections) if (s.table) for (const r of s.table.rows) assert.equal(r.length, s.table.head.length);
    const words = l.sections.flatMap(s => s.p).concat(l.questions.flatMap(q => [q.q, q.why])).join(' ').split(/\s+/).length;
    assert.ok(words > 250 && words < 900, `${id}: ${words} Wörter`);
  }
  assert.equal(isLesson('gibt-es-nicht'), false);
  assert.throws(() => nodeAt(ctxR, 'river', 'AsKsQsJsTs', 'r_ip'), /nicht geladen/);
});

test('Matrix: jede Ansicht hat Hände, gültige Strategien und ihre Beispielhand', () => {
  for (const { id } of LESSON_LIST) for (const v of BUILT[id].example.views) {
    const m = L.matrixView(CTX[id], v), cells = m.cells.filter(Boolean);
    assert.equal(m.cells.length, 169);
    assert.ok(cells.length > 15, `${v.label}: ${cells.length} Hände`);
    for (const c of cells) {
      near(c.mix.reduce((a, b) => a + b, 0), 1, 1e-9, c.label);
      assert.ok(c.eq >= 0 && c.eq <= 1 && c.n >= 1 && c.ev.every(Number.isFinite), c.label);
    }
    const facing = { r_vs33: .2, r_vs75: .3, r_vs150: .375 }[v.node];
    if (facing) near(m.need, facing, 1e-9, v.label); else assert.equal(m.need, null, v.label);
    near(m.total.reduce((a, b) => a + b, 0), 1, 1e-9);
    assert.ok(cells.some(c => c.label === (v.pick || BUILT[id].example.pick)), `${v.label}: Beispielhand kommt vor`);
  }
});

test('Hände, die einen Knoten nicht erreichen, zählen nicht (Platzhalter-Strategie)', () => {
  // BB auf 7-6-5: Hände, die immer selbst setzen, dürfen nach einem Check nicht in der Range stehen
  const ctx = CTX['range-vorteil'], R = nodeAt(ctx, 'flop', '7h6h5c', 'f_root'), V = nodeAt(ctx, 'flop', '7h6h5c', 'f_vsB75');
  const gone = R.c.map((_, i) => i).filter(i => R.w[i] > 0 && R.s(i, 1) === 1);
  assert.ok(gone.length > 5);
  for (const i of gone) assert.equal(V.w[i], 0);
});

// ---------- Übung ----------

test('je Lektion genau zehn verschiedene, passende Spots für viele Startwerte', () => {
  for (const { id } of LESSON_LIST) for (const seed of [1, 2, 3, 42, 777, 2026, 99991, 1234567]) {
    const spots = L.practiceSpots(CTX[id], id, seeded(seed));
    assert.equal(spots.length, PRACTICE_N);
    assert.equal(new Set(spots.map(s => s.key + s.ref.join())).size, PRACTICE_N, `${id}/${seed} ohne Dublette`);
    for (const s of spots) assert.ok(Math.abs(Math.max(...s.ev.slice(1)) - s.ev[0]) >= .15, `${id}: spürbarer Unterschied`);
    const count = f => spots.filter(f).length;
    // Bei Call oder Fold ist nie nur der Raise richtig: Das Bessere aus Call und Fold wertet die Einstufung als richtig
    for (const s of spots.filter(s => s.node.startsWith('r_vs'))) {
      const k = s.ev[1] > s.ev[0] ? 1 : 0;
      assert.equal(s.acts.slice(0, 2).join(), 'fold,call'); assert.ok(GOOD.has(answer(s, k).q), `${id} ${s.ref}`);
    }
    const facts = s => { const N = nodeAt(CTX[id], s.kind, s.ref[0], s.node); return { eq: N.eq[s.ref[1]], suited: s.kind === 'river' ? L.suitCount(N.c[s.ref[1]], flushSuit(s.ref[0])) : 0 }; };
    if (id === 'range-vorteil') {
      assert.ok(spots.every(s => s.key === 'flop:f_ip'));
      // gefragt ist nur Check oder C-Bet, die Größe spielt keine Rolle
      for (const s of spots) {
        const N = nodeAt(CTX[id], 'flop', s.ref[0], 'f_ip'), e = [0, 1, 2].map(k => N.ev(s.ref[1], k));
        assert.deepEqual(s.options, ['Check', 'C-Bet']); near(s.ev[0], e[0], 1e-9); near(s.ev[1], Math.max(e[1], e[2]), 1e-9);
        near(s.mix[0] + s.mix[1], 1, 1e-3); near(s.mix[0], N.s(s.ref[1], 0), .02);
      }
      assert.deepEqual([count(s => s.ref[0] === 'As7d2c'), count(s => s.ref[0] === '7h6h5c')], [5, 5]);
    }
    if (id === 'blocker') {
      assert.ok(spots.every(s => flushSuit(s.ref[0]) >= 0), 'Flush möglich');
      assert.equal(count(s => facts(s).suited === 1), 7); assert.equal(count(s => facts(s).suited === 0), 3);
      assert.equal(count(s => s.key === 'river:r_vs150'), 7); assert.equal(count(s => s.key === 'river:r_ip' && facts(s).eq < .3), 3);
    }
    if (id === 'polarisierung') {
      assert.ok(spots.every(s => s.key === 'river:r_ip'));
      assert.deepEqual([count(s => facts(s).eq >= .9), count(s => facts(s).eq >= .35 && facts(s).eq < .75), count(s => facts(s).eq < .1)], [4, 4, 2]);
    }
    if (id === 'mindestverteidigung') {
      assert.deepEqual([count(s => s.key === 'river:r_vs33'), count(s => s.key === 'river:r_vs75')], [5, 5]);
      assert.ok(spots.every(s => facts(s).eq >= .05 && facts(s).eq < .7));
      // nur Boards, auf denen der SB diese Größe auch wirklich setzt
      for (const s of spots) assert.ok(freq(at(s.ref[0], 'r_ip'), s.node === 'r_vs33' ? 'b33' : 'b75') > .05, s.ref[0]);
    }
    if (id === 'einsatzgroessen') assert.ok(spots.every(s => s.key === 'river:r_ip'));
  }
  assert.deepEqual(L.practiceSpots(CTX.blocker, 'blocker', seeded(5)), L.practiceSpots(CTX.blocker, 'blocker', seeded(5)), 'reproduzierbar');
  assert.throws(() => L.practiceSpots({ river: { spots: river.spots.filter(b => b.board === 'KhKs5dQh6s') } }, 'polarisierung', () => .5), /Zu wenige/);
});

// ---------- Aussagen der Texte ----------

test('Arithmetik: Mindestverteidigung, nötige Equity, Kombos', () => {
  near(mdf(1 / 3), .75, 1e-9); near(mdf(.75), 4 / 7, 1e-9); near(mdf(1), .5, 1e-9); near(mdf(1.5), .4, 1e-9);
  near(bluffShare(1 / 3), .2, 1e-9); near(bluffShare(.75), .3, 1e-9); near(bluffShare(1), 1 / 3, 1e-9); near(bluffShare(1.5), .375, 1e-9);
  assert.match(BUILT.blocker.sections[0].p[0], /in 6 Kombos.*nur noch 3\. Ass-König sinkt von 16 auf 12/);
  assert.match(BUILT.blocker.sections[0].p[1], /45 mögliche.*noch 36/);
  assert.equal(flushSuit('AhKdQs2h6h'), 1); assert.equal(flushSuit('KhKs5dQh6s'), -1);
});

test('Range-Vorteil: A72 gegen 765', () => {
  const { a, b } = BUILT['range-vorteil'].facts;
  assert.ok(a.eq > b.eq + .04 && b.eq > .5, 'mehr Equity auf A72, auf 765 fast ausgeglichen');
  assert.ok(a.strong > 5 * a.strongBB, 'viel mehr starke Hände auf A72');
  near(b.strong, b.strongBB, .01, 'etwa gleich viele auf 765');
  assert.ok(a.ace > 4 * a.aceBB, 'das Ass liegt beim SB'); assert.ok(a.ace > a.strong / 3, 'und macht einen wichtigen Teil der starken Hände aus');
  assert.ok(b.straightBB > b.straight, 'mehr Straßen beim BB');
  assert.ok(a.bet > b.bet + .05 && b.bet > .5 && a.bet < .75, 'C-Bet öfter, aber nie immer');
  assert.ok(b.lead > 5 * a.lead, 'BB setzt auf 765 öfter selbst');
  assert.ok(a.betMid < .25 && a.betStrong > .95, 'mittlere Hände checken, starke setzen');
  const S = nodeAt(CTX['range-vorteil'], 'flop', 'As7d2c', 'f_ip'), mid = i => S.eq[i] >= .3 && S.eq[i] < .6;
  assert.ok(share(S, mid) * (1 - a.betMid) > .8 * (1 - a.bet), 'fast alle Checks sind mittlere Hände');
  assert.ok(a.big > a.bet / 2);
  // Die meisten Ass-Hände callt der BB vor dem Flop nicht, und er foldet sie auch nicht, sondern erhöht
  const strat = read('hu-strat.json').vsOpen; let n = 0, raise = 0;
  for (let k = 0; k < 169; k++) { const i = Math.floor(k / 13), j = k % 13, c = i === j ? 6 : i > j ? 4 : 12; if (i === 12 || j === 12) { n += c; raise += c * strat[k][2]; } }
  assert.ok(raise / n > .8, 'BB erhöht mit den meisten Assen');
});

test('Range-Vorteil: Tendenz über alle 60 Flops', () => {
  const flop = { tree: idx.tree, boards: idx.boards.map(b => board(b.board)) }, rows = flop.boards.map(B => {
    const S = nodeAt({ flop }, 'flop', B.board, 'f_ip'), R = nodeAt({ flop }, 'flop', B.board, 'f_root');
    let t = 0, e = 0; S.w.forEach((w, i) => { t += w; e += w * S.eq[i]; });
    return { eq: e / t, bet: 1 - freq(S, 'check'), lead: freq(R, 'donk') };
  });
  assert.equal(rows.length, 60);
  assert.ok(cor(rows.map(r => r.eq), rows.map(r => r.bet)) > .7, 'mehr Equity, mehr C-Bets');
  assert.ok(cor(rows.map(r => r.eq), rows.map(r => r.lead)) < -.7, 'mehr Equity, seltener führt der BB');
});

test('Blocker: Flush-Farbe bei Call und Bluff', () => {
  const f = BUILT.blocker.facts, need = bluffShare(1.5);
  assert.ok(f.k3.with.eq > need && f.k3.without.eq < need, 'die Grenze liegt dazwischen');
  assert.ok(f.k3.with.fold < .02 && f.k3.without.fold > .98);
  assert.ok(f.k3.with.eq - f.k3.without.eq < .06, 'nur wenige Prozentpunkte');
  assert.ok(f.pairs.n >= 10 && f.pairs.without > f.pairs.with + .4);
  assert.ok(f.flush > .2 && f.flush < .4);
  assert.ok(f.bluff.over.with > .5 && f.bluff.over.without < .02, 'Overbet-Bluff nur mit Kreuz');
  assert.ok(f.bluff.suited > .1 && f.bluff.suited < .3, 'gleichfarbige Hände ohne Kreuz wählen es teilweise');
  assert.ok(f.bluff.check.with < .005 && f.bluff.check.without < .005, 'alle schwachen Hände bluffen');
  assert.equal(freq(at('As7d2c9c5c', 'r_ip'), 'check', i => at('As7d2c9c5c', 'r_ip').eq[i] !== null && at('As7d2c9c5c', 'r_ip').eq[i] < .3), 0);
  assert.equal(f.flushFold, 0, 'BB foldet Flushes nie gegen das Overbet');
  assert.ok(f.boards >= 6 && f.holds >= f.boards * .75 && f.holds < f.boards, 'meist, aber nicht immer');
});

test('Polarisierung: oben und unten setzen, mittlere checken', () => {
  const f = BUILT.polarisierung.facts, N = at('KhKs5dQh6s', 'r_ip');
  assert.ok(f.other < .005, 'nur Check und Overbet'); assert.ok(f.over > .4 && f.over < .65);
  assert.ok(f.strong.over > .98 && f.low.over > .98 && f.mid.check > .9);
  const strong = i => N.eq[i] >= .9;
  for (const a of ['check', 'b33', 'b75']) assert.ok(avgEv(N, a, strong) < f.strong.evOver, `Overbet besser als ${a}`);
  near(f.low.evCheck, -f.pot / 2, .02, 'schwache Hände verlieren beim Check alles Eingezahlte');
  assert.ok(f.low.evOver > f.low.evCheck + 3 && f.low.evOver < 0); assert.ok(f.fold > .6);
  assert.ok(f.midCalled < .25, 'mittlere Hände liegen nach einem Call meist hinten');
  assert.ok(f.mid.evCheck > f.mid.evOver + .3);
  near(f.bluffs, bluffShare(1.5), .05, 'Bluff-Anteil hier'); near(f.poolLow, bluffShare(1.5), .05, 'Bluff-Anteil über alle Boards');
  assert.ok(f.poolMid < .05);
  // Frage 2: rund 55 % Equity → Check
  assert.ok(freq(N, 'check', i => N.eq[i] >= .5 && N.eq[i] < .62) > .95);
  // die Beispielhände aus dem Text
  const m = L.matrixView(CTX.polarisierung, BUILT.polarisierung.example.views[0]), hand = l => m.cells.find(c => c?.label === l);
  assert.ok(hand('AKo').eq > .9 && hand('AKo').mix[3] > .98);
  assert.ok(hand('A5o').eq > .3 && hand('A5o').eq < .8 && hand('A5o').mix[0] > .9);
  assert.ok(hand('87o').eq < .1 && hand('87o').mix[3] > .98);
});

test('Mindestverteidigung: mal fast genau, mal weit darunter', () => {
  const { near: n, far } = BUILT.mindestverteidigung.facts;
  near(n.b33.fold, 1 - mdf(1 / 3), .02); near(n.b75.fold, 1 - mdf(.75), .02);
  assert.ok(far.b33.fold > 1 - mdf(1 / 3) + .3 && far.b75.fold > 1 - mdf(.75) + .25);
  assert.ok(far.eq > n.eq + .2);
  assert.ok(far.b33.able < .45 && n.b33.able > .75, 'Anteil der Hände mit genug Equity');
  for (const x of [n, far]) for (const s of ['b33', 'b75']) assert.ok(x[s].used > .05, 'der SB setzt diese Größe auch wirklich');
  // Mit zu wenig Equity verliert ein Call mehr als ein Fold
  const V = at('Ad5s4h9h7h', 'r_vs33'), short = i => V.eq[i] !== null && V.eq[i] < bluffShare(1 / 3) - .005;
  assert.ok(avgEv(V, 'call', short) < avgEv(V, 'fold', short) - .5);
  V.c.forEach((_, i) => { if (V.w[i] && short(i)) assert.ok(V.ev(i, 1) <= V.ev(i, 0) + .05, `Hand ${i}`); });
  // alle 24 Boards und Größen: kaum weniger Folds als erlaubt, und mehr bei starker SB-Range
  const eq = [], extra = [];
  for (const B of river.spots) {
    const S = at(B.board, 'r_ip'); let t = 0, e = 0; S.w.forEach((w, i) => { if (S.eq[i] !== null) { t += w; e += w * S.eq[i]; } });
    const x = [['r_vs33', 1 / 3], ['r_vs75', .75], ['r_vs150', 1.5]].map(([id, b]) => freq(at(B.board, id), 'fold') - (1 - mdf(b)));
    assert.ok(Math.min(...x) > -.03, `${B.board}: ${x}`);
    eq.push(e / t); extra.push(avg(x));
  }
  assert.equal(eq.length, 24); assert.ok(cor(eq, extra) > .8);
});

test('Einsatzgrößen: Größe folgt der Handstärke und der Spitze der Ranges', () => {
  const { a, b, rows, flop } = BUILT.einsatzgroessen.facts;
  assert.ok(a.fold33 < a.fold75 && a.fold75 < a.fold150, 'größer heißt mehr Folds');
  assert.ok(a.good.b33.called > a.good.b75.called && a.good.b75.called > a.good.b150.called, 'übrig bleiben stärkere Hände');
  assert.ok(a.good.b33.freq > .6 && a.good.b150.freq < .01);
  assert.ok(['b33', 'b75', 'b150'].every(s => a.top[s].called > .97) && a.top.b150.freq > .85);
  assert.ok(a.mid.b33.called < .5 && a.mid.check > .95);
  const [low, mid, okay, good, top] = rows, names = [0, 1, 2, 3];
  for (const r of rows) near(names.reduce((t, k) => t + r[k], 0), 1, .02);
  assert.ok(mid[0] > .8 && okay[0] > .7, 'mittlere Hände checken');
  assert.ok(good[1] > good[2] && good[2] > good[3] && good[3] < .12, 'gute Hände eher klein bis mittel');
  assert.ok(top[3] > .5 && top[3] > top[2] && top[2] > top[1], 'sehr starke meist groß');
  assert.ok(low.slice(1).every(x => x > .08), 'Bluffs in jeder Größe');
  // hinter jeder Größe stehen auch Bluffs, und ihr Anteil wächst mit der Größe
  const bluffs = ['b33', 'b75', 'b150'].map(s => { let t = 0, x = 0; for (const B of river.spots) { const N = at(B.board, 'r_ip'), f = freq(N, s); if (f) { t += f; x += f * inAction(N, s, 0, .3); } } return x / t; });
  assert.ok(bluffs[0] > .1 && bluffs[0] < bluffs[1] && bluffs[1] < bluffs[2]);
  // gleiche Equity, andere Größen
  near(a.eq, b.eq, .005); assert.ok(b.b150 > .4 && b.b33 + b.b75 < .05);
  assert.ok(a.b33 > a.b75 && a.b33 > a.b150);
  assert.ok(b.nutsBB < .005 && a.nutsBB > .04);
  // über alle Boards: große Bets vor allem dort, wo der BB kaum Spitzenhände hat
  const over = { few: [], many: [] };
  for (const B of river.spots) {
    const N = at(B.board, 'r_ip'), R = nodeAt(ctxR, 'river', B.board, 'r_vs150');
    // Anteil der BB-Hände (nach Check), die gegen die ganze SB-Range mindestens 90 % gewinnen
    let t = 0, x = 0;
    const score = L.equities(N.B, 'bb', N.w);
    R.w.forEach((w, i) => { if (score[i] === null) return; t += w; if (score[i] >= .9) x += w; });
    over[x / t < .02 ? 'few' : 'many'].push(freq(N, 'b150'));
  }
  assert.ok(over.few.length >= 5 && over.many.length >= 5);
  assert.ok(avg(over.few) > 2 * avg(over.many), `${avg(over.few)} gegen ${avg(over.many)}`);
  // Beispielhand QQ: alle Kombos ähnlich stark, gut auf dem ersten Board (klein), sehr stark auf dem zweiten (Overbet)
  const [v1, v2] = BUILT.einsatzgroessen.example.views.map(v => L.matrixView(CTX.einsatzgroessen, v).cells.find(c => c?.label === 'QQ'));
  assert.ok(v1.eq > .8 && v1.eq < .9 && v1.mix[1] > .6 && v1.mix[3] < .01); assert.ok(v2.eq > .9 && v2.mix[3] > .95);
  for (const b of ['As7d2c9c5c', '7h6h5cJd2c']) { const N = at(b, 'r_ip'), e = N.c.map((c, i) => N.w[i] >= 10 && Math.floor(c / 208) === 10 && Math.floor(c % 52 / 4) === 10 ? N.eq[i] : null).filter(x => x !== null); assert.ok(e.length >= 3 && Math.max(...e) - Math.min(...e) < .03, b); }
  assert.ok(flop.big > .5 && flop.small < .1, 'Flop-Modell: meist ¾ trotz Range-Vorteil');
});

// ---------- Speicherstand ----------

const memStorage = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('alter Stand ohne Lektionen: Abschnitt wird ergänzt, alles andere bleibt, Version unverändert', () => {
  const old = defaults(); delete old.lessons;
  old.flop = { ...old.flop, rating: 1234, accN: 7 }; old.review.items = [{ id: 1, spot: 'flop:f_ip', made: 5, box: 1 }];
  assert.equal(VERSION, 2);
  const s = load(memStorage({ [KEY]: JSON.stringify(old) }));
  // Abschnitt review nur grob: Das Laden darf dort Felder ergänzen (Wiederholungsplan)
  assert.deepEqual({ ...s, review: null }, { ...old, lessons: {}, review: null });
  assert.deepEqual(s.review.items.map(i => [i.id, i.spot, i.made, i.box]), [[1, 'flop:f_ip', 5, 1]]);
  assert.deepEqual(importState(JSON.stringify({ app: 'pokerschule', version: 2, data: old })).lessons, {});
});

test('Fortschritt übersteht Speichern, Neuladen, Export und Import; Zurücksetzen leert ihn', () => {
  const st = memStorage(), s = load(st);
  s.lessons = mergeLessons(s.lessons, { blocker: { read: true } });
  s.lessons = mergeLessons(s.lessons, { blocker: { best: 8 } });
  s.lessons = mergeLessons(s.lessons, { blocker: { best: 5 } });
  assert.ok(save(st, s));
  assert.deepEqual(load(st).lessons, { blocker: { read: true, quiz: false, best: 8 } });
  assert.deepEqual(importState(exportState(s)), s);
  assert.deepEqual(defaults().lessons, {});
});

test('kaputte oder fremde Werte stürzen nicht ab und fallen weg', () => {
  for (const bad of [null, 5, 'x', [1, 2], true, undefined]) assert.deepEqual(normalize({ lessons: bad }).lessons, {});
  const raw = JSON.parse('{"__proto__":{"read":true},"Böse <b>":{"read":true},"blocker":{"read":"ja","quiz":1,"best":99},"polarisierung":null,"range-vorteil":{"read":true,"best":3.5,"x":{"y":1}},"einsatzgroessen":{"best":0},"neu-2":{"quiz":true}}');
  const c = cleanLessons(raw);
  assert.deepEqual(c, { einsatzgroessen: { read: false, quiz: false, best: 0 }, 'neu-2': { read: false, quiz: true, best: null }, 'range-vorteil': { read: true, quiz: false, best: null } });
  assert.equal(Object.getPrototypeOf(c), Object.prototype);
  assert.deepEqual(merge({ lessons: 'kaputt' }, { lessons: raw }).lessons, c);
});

test('Zusammenführen: weiterer Fortschritt je Feld, symmetrisch und idempotent', () => {
  const a = defaults(), b = defaults();
  a.lessons = { blocker: { read: true, quiz: true, best: null }, polarisierung: { read: true, quiz: false, best: 4 } };
  b.lessons = { polarisierung: { read: false, quiz: true, best: 9 }, blocker: { read: true, quiz: false, best: 0 }, 'range-vorteil': { read: true, quiz: false, best: null } };
  const m = merge(a, b);
  assert.deepEqual(m.lessons, { blocker: { read: true, quiz: true, best: 0 }, polarisierung: { read: true, quiz: true, best: 9 }, 'range-vorteil': { read: true, quiz: false, best: null } });
  assert.deepEqual(merge(b, a).lessons, m.lessons);
  assert.ok(same(merge(m, b), m) && same(merge(m, a), m) && same(merge(m, m), m));
  // die Datenbank (jsonb) ordnet Schlüssel um: inhaltlich gleich muss gleich bleiben, sonst lädt der Sync endlos hoch
  const re = structuredClone(m); re.lessons = Object.fromEntries(Object.entries(m.lessons).reverse().map(([k, v]) => [k, Object.fromEntries(Object.entries(v).reverse())]));
  assert.ok(same(re, m));
  // ältere App-Version auf dem anderen Gerät kennt den Abschnitt nicht
  const old = defaults(); delete old.lessons;
  assert.deepEqual(merge(old, m).lessons, m.lessons); assert.deepEqual(merge(m, old).lessons, m.lessons);
  // Zurückgesetzt gewinnt weiterhin ganz
  const reset = defaults(); reset.sync.epoch = 5;
  assert.deepEqual(merge(m, reset).lessons, {});
});

test('erstes Verbinden: ein Stand nur mit Lektionen gilt nicht als leer', () => {
  const s = defaults(); s.lessons = { blocker: { read: true, quiz: false, best: null } };
  assert.equal(isEmpty(s), false);
  assert.deepEqual(summary(s), { decisions: 0, hands: 0, mistakes: 0, lessons: 1 });
  assert.equal(isEmpty({ lessons: { blocker: {} } }), true, 'Eintrag ohne Fortschritt zählt nicht');
});

test('Abschluss und Anzeige des Fortschritts', () => {
  assert.equal(lessonDone(undefined), false); assert.deepEqual(lessonStatus(undefined), ['Neu']);
  assert.equal(lessonDone({ read: true, quiz: true, best: null }), false);
  assert.deepEqual(lessonStatus({ read: true, quiz: false, best: null }), ['Begonnen']);
  assert.equal(lessonDone({ read: true, quiz: true, best: 0 }), true);
  assert.deepEqual(lessonStatus({ read: true, quiz: true, best: 7 }), ['Abgeschlossen', 'Fragen bestanden', 'Übung 7/10']);
});
