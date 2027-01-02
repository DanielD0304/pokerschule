import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge, same, sameJson, summary, isEmpty, publicStats, nameError, enqueue } from '../src/core/sync.js';
import { defaults, normalize } from '../src/core/storage.js';
import { answer, itemKey } from '../src/core/schedule.js';

const withMode = (s, k, accN, rating = 1000, n = accN) => { s[k] = { ...s[k], accN, accSum: accN * 90, n, rating, hands: accN }; return s; };
const mistake = (made, spot, box = 0, extra = {}) => ({ id: 1, spot, made, box, last: 0, seen: 0, orig: 0, q: 'mist', ...extra });

test('summary zählt Entscheidungen, Hände und offene Fehler', () => {
  const s = withMode(defaults(), 'flop', 300);
  s.quiz.show.t = 12; s.review.items = [mistake(1, 'flop:f_ip'), mistake(2, 'river:r_ip')];
  assert.deepEqual(summary(s), { decisions: 312, hands: 300, mistakes: 2 });
  assert.equal(isEmpty(defaults()), true);
  assert.equal(isEmpty(s), false);
  assert.equal(isEmpty({}), true, 'unvollständige Stände werden aufgefüllt');
});

test('pro Bereich gewinnt der Stand mit mehr Entscheidungen', () => {
  const a = withMode(withMode(defaults(), 'flop', 50, 1200), 'river', 3, 900);
  const b = withMode(withMode(defaults(), 'flop', 20, 1100), 'river', 40, 1300);
  a.quiz.pre = { c: 5, t: 9 }; b.quiz.pre = { c: 1, t: 2 };
  const m = merge(a, b);
  assert.equal(m.flop.rating, 1200); assert.equal(m.river.rating, 1300);
  assert.equal(m.quiz.pre.t, 9);
  assert.deepEqual(a.flop.accN, 50, 'Eingaben bleiben unverändert');
});

test('Gleichstand: der lokale Stand gewinnt; Arena-Match folgt dem Arena-Stand', () => {
  const a = withMode(defaults(), 'arena', 5, 1010), b = withMode(defaults(), 'arena', 5, 990);
  assert.equal(merge(a, b).arena.rating, 1010);
  b.arena.accN = 6; b.match = { me: 10, bot: 20 }; a.match = { me: 15, bot: 15 };
  assert.deepEqual(merge(a, b).match, { me: 10, bot: 20 });
  assert.deepEqual(merge(b, a).match, { me: 10, bot: 20 });
});

test('Fehlerlisten werden vereinigt, Duplikate einmal mit dem besseren Lernstand', () => {
  const a = defaults(), b = defaults();
  a.review = { items: [mistake(100, 'flop:f_ip', 1), mistake(200, 'duel:root')], mastered: 3, seq: 2, today: '2026-10-09' };
  b.review = { items: [mistake(100, 'flop:f_ip', 2, { id: 7 }), mistake(150, 'river:r_vs75')], mastered: 5, seq: 9, today: null };
  const r = merge(a, b).review;
  assert.deepEqual(r.items.map(i => [i.made, i.box]), [[100, 2], [150, 0], [200, 0]]);
  assert.deepEqual(r.items.map(i => i.id), [1, 2, 3], 'ids werden neu vergeben');
  assert.equal(r.seq, 3); assert.equal(r.mastered, 5); assert.equal(r.today, '2026-10-09');
  // gleicher Kasten: der zuletzt geübte zählt
  a.review.items = [mistake(100, 'x', 1, { last: 5 })]; b.review.items = [mistake(100, 'x', 1, { last: 9 })];
  assert.equal(merge(a, b).review.items[0].last, 9);
});

test('Fehlerliste bleibt auf 200 begrenzt, gemeisterte fallen zuerst weg', () => {
  const a = defaults(), b = defaults();
  a.review.items = Array.from({ length: 150 }, (_, i) => mistake(i, 'a', i < 10 ? 2 : 0));
  b.review.items = Array.from({ length: 100 }, (_, i) => mistake(1000 + i, 'b'));
  const items = merge(a, b).review.items;
  assert.equal(items.length, 200);
  assert.equal(items.filter(i => i.box === 2).length, 0);
  assert.ok(items.every((it, i) => !i || items[i - 1].made <= it.made), 'nach Entstehung sortiert');
});

const withReview = review => { const s = defaults(); s.review = { ...s.review, ...review }; return s; };
/** Lernstand ohne ids (die vergibt merge neu) zum Vergleich beider Richtungen. */
const plan = s => s.review.items.map(i => [itemKey(i), i.box, i.due, i.last]);

test('Gemeistertes kommt beim Synchronisieren nicht vom Konto zurück', () => {
  // wie syncOnce(): erst zusammenführen, dann hochladen
  const open = [mistake(100, 'flop:f_ip', 2), mistake(200, 'duel:root')];
  let account = withReview({ items: open, mastered: 4 });
  const device = withReview({ items: [open[1]], mastered: 5, done: [{ k: itemKey(open[0]), at: 900 }] });
  for (let i = 0; i < 3; i++) {
    account = merge(device, account);
    assert.deepEqual(account.review.items.map(x => x.made), [200]); assert.equal(account.review.mastered, 5);
  }
  // ein zweites Gerät mit altem Stand verliert den Fehler auch, selbst wenn es ihn später noch einmal geübt hat
  const second = withReview({ items: [{ ...open[0], last: 5000, box: 0 }, open[1]], mastered: 4 });
  assert.deepEqual(merge(second, account).review.items.map(x => x.made), [200]);
  assert.deepEqual(merge(second, account).review.done, account.review.done);
  // derselbe Spot, später wieder falsch: ein neuer Fehler
  const again = withReview({ items: [mistake(7000, 'flop:f_ip')] });
  assert.deepEqual(merge(again, account).review.items.map(x => x.made), [200, 7000]);
});

test('gemeisterte Fehler beider Geräte werden vereinigt', () => {
  const a = withReview({ mastered: 1, done: [{ k: '1|a|0', at: 5 }] }), b = withReview({ mastered: 1, done: [{ k: '2|b|0', at: 9 }, { k: '1|a|0', at: 5 }] });
  const m = merge(a, b);
  assert.deepEqual(m.review.done, [{ k: '2|b|0', at: 9 }, { k: '1|a|0', at: 5 }]);
  assert.equal(m.review.mastered, 2, 'mindestens so viele wie bekannte Schlüssel');
  assert.deepEqual(merge(b, a).review, m.review); assert.ok(same(merge(m, b), m));
});

test('Fälligkeiten zweier Geräte: Der zuletzt geübte Stand gewinnt, in beiden Richtungen', () => {
  const day = d => +new Date(2026, 11, d, 12);
  const base = { ...mistake(day(1), 'flop:f_ip', 2), last: day(10), due: '2026-12-17' };
  const right = answer(base, true, day(17)).item, wrong = answer(base, false, day(18)).item, early = answer(base, true, day(12)).item;
  const m = (x, y) => merge(withReview({ items: [x] }), withReview({ items: [y] }));
  for (const [x, y, box, due] of [[right, wrong, 0, '2026-12-19'], [base, right, 3, '2027-01-07'], [base, early, 2, '2026-12-17'],
    [early, answer(base, false, day(11)).item, 0, '2026-12-12']]) {
    assert.deepEqual(plan(m(x, y)), plan(m(y, x)));
    const [it] = m(x, y).review.items;
    assert.equal(it.box, box); assert.equal(it.due, due);
    assert.ok(same(merge(m(x, y), withReview({ items: [y] })), m(x, y)), 'idempotent');
  }
  // gleiches last: höhere Stufe, dann früherer Termin
  assert.equal(m({ ...base, box: 1, due: '2026-12-13' }, base).review.items[0].box, 2);
  for (const [x, y] of [[base, { ...base, due: '2026-12-16' }], [{ ...base, due: '2026-12-16' }, base]]) assert.equal(m(x, y).review.items[0].due, '2026-12-16');
});

test('falsch gestellte Uhr: Ein Zeitpunkt weit in der Zukunft gewinnt nicht dauerhaft', () => {
  const now = +new Date(2026, 11, 22, 12), base = mistake(+new Date(2026, 11, 1), 'a', 1);
  const broken = { ...base, last: +new Date(2030, 0, 1) }, fixed = { ...base, box: 0, last: now, due: '2026-12-23' };
  const m = (x, y) => merge(withReview({ items: [x] }), withReview({ items: [y] }), now).review.items[0];
  for (const it of [m(broken, fixed), m(fixed, broken)]) { assert.equal(it.last, now); assert.equal(it.due, '2026-12-23'); }
  // wenige Tage Abweichung bleiben gültig, sonst verlöre ein Gerät mit nachgehender Uhr den neueren Stand
  const ahead = { ...base, last: +new Date(2026, 11, 24, 12), due: '2026-12-27' };
  assert.equal(m(fixed, ahead).last, ahead.last); assert.equal(m(ahead, fixed).last, ahead.last);
});

test('zwei Tabs mit eigenem Stand: Zusammenführen bei bekannter Version verliert nichts', () => {
  // Tab A hat gemeistert und hochgeladen, Tab B kennt noch den alten Stand und meldet eine neue Entscheidung
  const open = mistake(100, 'flop:f_ip', 3), fresh = mistake(900, 'duel:root');
  const account = withReview({ mastered: 1, done: [{ k: itemKey(open), at: 500 }] }), tabB = withReview({ items: [open, fresh] });
  const next = merge(tabB, account);
  assert.deepEqual(next.review.items.map(i => i.made), [900]); assert.equal(next.review.mastered, 1);
  assert.ok(same(merge(next, account), next), 'noch einmal zusammenführen ändert nichts');
});

test('alter Kontostand ohne due (offener älterer Tab) verliert keine Fehler und keine Termine', () => {
  const day = d => +new Date(2026, 11, d, 12);
  const old = { ...defaults(), review: { items: [mistake(day(1), 'a', 1, { last: day(5) }), mistake(day(2), 'b', 2, { last: day(6) })], mastered: 3, seq: 2, today: null } };
  const device = withReview({ items: [{ ...mistake(day(1), 'a', 2, { last: day(8) }), due: '2026-12-15' }, mistake(day(3), 'c')], mastered: 3 });
  const m = merge(device, old);
  assert.deepEqual(m.review.items.map(i => [i.spot, i.box, i.due]), [['a', 2, '2026-12-15'], ['b', 2, '2026-12-13'], ['c', 0, '2026-12-04']]);
  assert.deepEqual(plan(merge(old, device)), plan(m));
  assert.ok(same(merge(m, old), m)); assert.ok(same(normalize(m), m));
});

test('Übungen heute: neuerer Tag gewinnt, am selben Tag die größere Zahl', () => {
  const t = (a, b) => merge(withReview({ today: a }), withReview({ today: b })).review.today;
  const old = { d: '2026-12-21', n: 9 }, few = { d: '2026-12-22', n: 2 }, many = { d: '2026-12-22', n: 5 };
  for (const [a, b, want] of [[old, few, few], [few, many, many], [null, few, few], [null, null, null], ['2026-12-01', few, few]]) {
    assert.deepEqual(t(a, b), want); assert.deepEqual(t(b, a), want);
  }
});

test('Statistik je Situation und Tag: höhere Anzahl gewinnt, beide Seiten bleiben erhalten', () => {
  const a = defaults(), b = defaults();
  a.dash = { spots: { 'flop:f_ip': { n: 5, wrong: 1, loss: 1 }, 'duel:root': { n: 2, wrong: 0, loss: 0 } }, days: { '2026-10-08': { n: 4, ok: 3 } } };
  b.dash = { spots: { 'flop:f_ip': { n: 9, wrong: 4, loss: 3 } }, days: { '2026-10-08': { n: 2, ok: 2 }, '2026-10-09': { n: 7, ok: 5 } } };
  const d = merge(a, b).dash;
  assert.equal(d.spots['flop:f_ip'].n, 9); assert.equal(d.spots['duel:root'].n, 2);
  assert.equal(d.days['2026-10-08'].n, 4); assert.equal(d.days['2026-10-09'].n, 7);
});

test('neuere Epoche (Zurücksetzen, Import) gewinnt ganz', () => {
  const old = withMode(defaults(), 'flop', 500), fresh = defaults();
  fresh.sync.epoch = 1760000000000;
  assert.equal(merge(old, fresh).flop.accN, 0);
  assert.equal(merge(fresh, old).flop.accN, 0);
});

test('Altershinweis bleibt bestätigt; merge ist idempotent', () => {
  const a = defaults(), b = withMode(defaults(), 'duel', 4);
  b.ui.ageOk = true; a.ui.tab = 'flop';
  const m = merge(a, b);
  assert.equal(m.ui.ageOk, true); assert.equal(m.ui.tab, 'flop');
  assert.ok(same(merge(m, b), m));
  assert.ok(same(merge(m, m), m));
  assert.ok(!same(m, a));
});

test('öffentliche Kennzahlen: nur gespielte Modi, gewichtetes Gesamt-Rating', () => {
  assert.deepEqual(publicStats(defaults()), { ratings: {}, counts: {}, overall: null, decisions: 0 });
  const s = withMode(withMode(defaults(), 'flop', 30, 1200, 30), 'river', 10, 1000, 10);
  assert.deepEqual(publicStats(s), { ratings: { flop: 1200, river: 1000 }, counts: { flop: 30, river: 10 }, overall: 1150, decisions: 40 });
});

test('Anzeigenamen werden geprüft', () => {
  assert.equal(nameError('Jürgen_K'), null);
  assert.equal(nameError('  ace.high  '), null);
  assert.match(nameError('ab'), /mindestens 3/);
  assert.match(nameError('x'.repeat(25)), /höchstens 24/);
  assert.match(nameError('zwei Worte'), /keine Leerzeichen/);
  assert.match(nameError('<script>'), /Erlaubt/);
  assert.match(nameError(undefined), /mindestens 3/);
});

test('Warteschlange für Entscheidungen ist begrenzt', () => {
  let box = [];
  for (let i = 0; i < 5; i++) box = enqueue(box, { id: i }, 3);
  assert.deepEqual(box.map(r => r.id), [2, 3, 4]);
});

// wie Postgres jsonb: Schlüssel nach Länge, dann nach Bytes
const jsonbOrder = v => Array.isArray(v) ? v.map(jsonbOrder) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)).map(k => [k, jsonbOrder(v[k])])) : v;
const filled = () => {
  const s = withMode(withMode(defaults(), 'flop', 30, 1100), 'river', 4, 950);
  s.review.items = [mistake(100, 'flop:f_ip', 1, { due: '2026-10-09' }), mistake(200, 'river:r_vs75', 0, { id: 2 })];
  s.dash = { spots: { 'flop:f_ip': { n: 5, wrong: 1, loss: 1 }, 'duel:root': { n: 2, wrong: 0, loss: 0 } }, days: { '2026-10-08': { n: 4, ok: 3 } } };
  return merge(s, defaults(), 0); // wie nach einer Synchronisierung: ids und seq schon vergeben
};

test('same: Stand mit Fehlern und Statistik ist gleich seiner Kopie mit umgeordneten Schlüsseln (jsonb)', () => {
  const s = filled(), row = jsonbOrder(JSON.parse(JSON.stringify(s)));
  assert.notEqual(JSON.stringify(row), JSON.stringify(s), 'die Nachbildung ordnet wirklich um');
  assert.ok(same(s, row)); assert.ok(same(row, s));
  assert.ok(same(merge(s, row), row), 'zusammengeführt gegen die Kontozeile: nichts zu tun');
});

test('same: echte Unterschiede bleiben sichtbar, auch die Reihenfolge in Listen', () => {
  const s = filled(), row = () => jsonbOrder(JSON.parse(JSON.stringify(s)));
  const swapped = row(); swapped.review.items.reverse();
  assert.ok(!same(s, swapped), 'Reihenfolge der Fehlerliste zählt');
  const spot = row(); spot.dash.spots['duel:root'].n = 3;
  assert.ok(!same(s, spot), 'geänderter Wert tief im Stand');
  const extra = row(); extra.dash.spots['turn:t_ip'] = { n: 1, wrong: 0, loss: 0 };
  assert.ok(!same(s, extra), 'zusätzlicher Schlüssel');
  const gone = row(); delete gone.dash.days['2026-10-08'];
  assert.ok(!same(s, gone), 'fehlender Schlüssel');
});

test('sameJson: Profilkennzahlen aus jsonb gelten als gleich', () => {
  const p = publicStats(withMode(withMode(withMode(defaults(), 'arena', 8), 'flop', 30, 1100), 'river', 4, 950));
  assert.ok(sameJson(jsonbOrder(p.ratings), p.ratings)); assert.ok(sameJson(jsonbOrder(p.counts), p.counts));
  assert.ok(!sameJson({ ...p.counts, flop: 31 }, p.counts));
  assert.ok(!sameJson([1, 2], [2, 1])); assert.ok(sameJson(null, null)); assert.ok(!sameJson({}, null));
});
