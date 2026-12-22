import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, defaults, normalize, migrateV1, exportState, importState, exportFileName, KEY, V1_KEYS, VERSION } from '../src/core/storage.js';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), m };
}

const V1 = {
  [V1_KEYS.quiz]: JSON.stringify({ show: { c: 3, t: 4 }, pre: { c: 1, t: 2 }, odds: { c: 0, t: 1 }, streak: 1, best: 3 }),
  [V1_KEYS.arena]: JSON.stringify({ rating: 1111, n: 5, hist: [1000, 1111], accSum: 400, accN: 5, cls: { best: 3 }, real: 2, ev: 1.5, hands: 9, log: [] }),
  [V1_KEYS.match]: JSON.stringify({ start: 15, style: 'rec', me: 12, bot: 18, n: 4, sbMe: true }),
  [V1_KEYS.duel]: JSON.stringify({ rating: 950, n: 2, hist: [1000, 950], accSum: 150, accN: 2, cls: {}, ev: -3, hands: 2, log: [] }),
  [V1_KEYS.flop]: JSON.stringify({ rating: 1020, n: 1, hist: [1000], accSum: 100, accN: 1, cls: {}, ev: 0, hands: 1, log: [] }),
  [V1_KEYS.dash]: JSON.stringify({ spots: { 'flop:f_ip': { n: 3, wrong: 1, loss: .4 } }, days: { '2026-10-08': { n: 7, ok: 5 } } }),
  [V1_KEYS.review]: JSON.stringify({ items: [{ id: 1, spot: 'flop:f_ip', box: 1 }], mastered: 2, seq: 1 }),
  [V1_KEYS.tab]: 'arena',
};

test('Migration v1 → v2 übernimmt alles und räumt die alten Schlüssel auf', () => {
  const st = memStorage(V1);
  const s = load(st);
  assert.equal(s.version, VERSION);
  assert.equal(s.arena.rating, 1111); assert.equal(s.arena.m, 0, 'fehlende Felder werden ergänzt');
  assert.equal(s.match.me, 12); assert.equal(s.duel.ev, -3); assert.equal(s.flop.rating, 1020);
  assert.equal(s.river.rating, 1000, 'nicht vorhandener Modus → Standardwerte');
  assert.equal(s.quiz.show.c, 3); assert.equal(s.dash.days['2026-10-08'].n, 7);
  assert.equal(s.review.mastered, 2); assert.equal(s.ui.tab, 'arena'); assert.equal(s.ui.ageOk, false);
  for (const k of Object.values(V1_KEYS)) assert.equal(st.getItem(k), null);
  assert.ok(st.getItem(KEY));
  assert.deepEqual(load(st), s, 'zweites Laden liest den v2-Stand');
});

test('ohne Daten → Standardwerte; kaputte Daten → Standardwerte', () => {
  assert.deepEqual(load(memStorage()), defaults());
  assert.deepEqual(load(memStorage({ [KEY]: '{kaputt' })), defaults());
  assert.equal(migrateV1(() => null), null);
  const broken = migrateV1(k => k === V1_KEYS.arena ? '{x' : k === V1_KEYS.duel ? JSON.stringify({ rating: 900 }) : null);
  assert.equal(broken.duel.rating, 900); assert.equal(broken.arena.rating, 1000);
});

test('Speicher nicht verfügbar → kein Absturz', () => {
  const bad = { getItem() { throw new Error('blockiert'); }, setItem() { throw new Error('voll'); }, removeItem() { throw new Error('x'); } };
  assert.deepEqual(load(bad), defaults());
  assert.equal(save(bad, defaults()), false);
});

test('normalize: ungültiges Match wird verworfen', () => {
  assert.equal(normalize({ match: { me: 0, bot: 5 } }).match, null);
  assert.equal(normalize({ match: [1, 2] }).match, null);
  assert.equal(normalize({ arena: 'x' }).arena.rating, 1000);
});

test('Export → Import stellt den Stand vollständig wieder her', () => {
  const s = load(memStorage(V1));
  s.river.rating = 1234; s.ui.ageOk = true;
  const text = exportState(s, new Date('2026-10-08T12:00:00Z'));
  assert.deepEqual(importState(text), s);
  assert.equal(exportFileName(new Date(2026, 9, 8)), 'pokerschule-fortschritt-2026-10-08.json');
});

test('Import lehnt fremde oder kaputte Dateien ab', () => {
  assert.throws(() => importState('nicht json'), /kein gültiges JSON/);
  assert.throws(() => importState(JSON.stringify({ app: 'anders', data: {} })), /keine Fortschrittsdatei/);
  assert.throws(() => importState(JSON.stringify({ app: 'pokerschule', version: 99, data: {} })), /neueren Version/);
  assert.throws(() => importState(JSON.stringify({ app: 'pokerschule', version: 2, data: 5 })), /keine Fortschrittsdatei/);
  assert.throws(() => importState(JSON.stringify({ app: 'pokerschule', version: 1, data: { version: 1 } })), /Keine Migration/);
});

test('alte Stände ohne Fälligkeit: Laden und Import tragen sie nach, kein Fehler geht verloren', () => {
  const day = d => +new Date(2026, 11, d, 12);
  const items = [
    { id: 1, spot: 'flop:f_ip', orig: 0, made: day(1), last: 0, seen: 0, box: 0, labels: ['Check', 'Bet'] },
    { id: 2, spot: 'flop:f_ip', orig: 1, made: day(1), last: day(4), seen: 1, box: 1 },
    { id: 3, spot: 'river:r_ip', orig: 1, made: day(2), last: day(9), seen: 2, box: 2 },
    { id: 4, spot: 'duel:root' },
  ];
  const old = { ...defaults(), review: { items, mastered: 6, seq: 4, today: { d: '2026-12-09', n: 2 } } };
  const s = load(memStorage({ [KEY]: JSON.stringify(old) }));
  assert.equal(s.version, 2, 'keine neue Version: ältere offene Tabs müssen den Stand weiter lesen können');
  assert.deepEqual(s.review.items.map(i => [i.id, i.box, i.due]), [[1, 0, '2026-12-02'], [2, 1, '2026-12-07'], [3, 2, '2026-12-16'], [4, 0, '1970-01-01']]);
  assert.deepEqual(s.review.items[0].labels, ['Check', 'Bet'], 'übrige Felder bleiben');
  assert.equal(s.review.mastered, 6); assert.deepEqual(s.review.done, []);
  assert.deepEqual(normalize(s), s, 'idempotent');
  assert.deepEqual(importState(exportState(old)), s);
  // v1-Schlüssel direkt
  const v1 = load(memStorage({ [V1_KEYS.review]: JSON.stringify({ items, mastered: 6, seq: 4 }) }));
  assert.deepEqual(v1.review.items, s.review.items);
  assert.deepEqual(normalize({ review: { items: 'kaputt', done: 5 } }).review, defaults().review);
});

test('normalize: beschädigte Felder fallen auf den Standard zurück, der Rest bleibt', () => {
  const s = normalize({ version: 2, arena: { rating: 1234, n: 5, hist: null, cls: null, accN: null, log: 'x', hands: '7', ev: {} }, quiz: { show: null, best: 4 }, dash: { spots: null, days: [] }, review: { items: null, mastered: 3, today: { d: '2026-12-22', n: 1 } }, ui: null });
  const d = defaults();
  assert.deepEqual([s.arena.rating, s.arena.n, s.arena.hist, s.arena.cls, s.arena.accN, s.arena.log, s.arena.hands, s.arena.ev], [1234, 5, d.arena.hist, {}, 0, [], 0, 0]);
  assert.deepEqual([s.quiz.show, s.quiz.best, s.dash, s.ui], [d.quiz.show, 4, d.dash, d.ui]);
  assert.deepEqual([s.review.items, s.review.mastered, s.review.today], [[], 3, { d: '2026-12-22', n: 1 }]);
});
