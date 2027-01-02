// Spot per Link teilen (Roadmap 05, C-06): Kodierung, Prüfung manipulierter Links, Nachbau des Spots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeTables } from '../src/core/preflop.js';
import { makeHU } from '../src/core/hutree.js';
import * as S from '../src/core/spots.js';
import { encodeShare, parseShare, openShare } from '../src/core/share.js';

const read = f => JSON.parse(fs.readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
const T = makeTables(read('pf-data.json'));
const flopIdx = read('flop/index.json');
const flop = { tree: flopIdx.tree, boards: flopIdx.boards.map(b => ({ ...read('flop/' + b.board + '.json'), w: b.w, tags: b.tags })) };
const ctx = { HU: makeHU(T, { tree: read('hu-tree.json'), strat: read('hu-strat.json') }), flop, river: read('river-data.json') };
const seeded = (x = 7) => () => (x = (x * 16807) % 2147483647) / 2147483647;
const strip = ({ ref: _r, hero: _h, ...rest }) => rest;

test('jeder Spot übersteht den Weg über den Link unverändert', () => {
  const rand = seeded(11);
  for (const key of S.SPOT_KEYS) for (let i = 0; i < 3; i++) {
    const s = S.makeSpot(ctx, key, rand), choice = i % s.options.length;
    const code = encodeShare({ key, board: s.board, hero: s.hero, choice });
    assert.ok(code.length <= 40, code);
    const p = parseShare('#' + code);
    assert.equal(p.ok, true, code);
    assert.deepEqual([p.key, p.board, p.hero, p.choice], [key, s.board, s.hero, choice]);
    const o = openShare(ctx, p);
    assert.equal(o.ok, true, code + ' ' + o.error);
    assert.equal(o.choice, choice);
    // dieselbe Situation: Karten, Linie, Optionen, EVs, Gleichgewicht, Modell
    assert.deepEqual(strip(o.spot), strip(s), code);
    assert.deepEqual([...o.spot.hero].sort(), [...s.hero].sort());
    if (s.kind !== 'duel') assert.deepEqual(o.spot.ref, s.ref);
  }
});

const str = cs => cs.map(n => '23456789TJQKA'[n >> 2] + 'shdc'[n & 3]).join('');
const comboOf = c => [Math.floor(c / 52), c % 52];

test('das Format ist lesbar und enthält nur Spiel-Angaben', () => {
  assert.equal(encodeShare({ key: 'duel:vs3b', board: [], hero: [48, 45], choice: 2 }), '1.d.vs3b..AsKh.2');
  const f = ctx.flop.boards.find(b => b.board === 'As7d2c'), hero = comboOf(f.sb.c[0]);
  assert.equal(encodeShare({ key: 'flop:f_ip', board: [48, 22, 3], hero, choice: 0 }), `1.f.f_ip.As7d2c.${str(hero)}.0`);
  assert.throws(() => encodeShare({ key: 'turn:t_root', board: [], hero: [0, 1], choice: 0 }), /Unbekannte Situation/);
  assert.throws(() => encodeShare({ key: 'flop:f_ip', board: [0, 1], hero: [2, 3], choice: 0 }), /Ungültiger Spot/);
  assert.throws(() => encodeShare({ key: 'flop:f_ip', board: [0, 1, 4], hero: [2, 3], choice: -1 }), /Ungültiger Spot/);
});

test('ungültige oder manipulierte Links ergeben eine Meldung statt eines Absturzes', () => {
  const cases = [
    undefined, null, 42, '', '#', '#%E0%A4%A', 'x'.repeat(65),
    '2.d.vs3b..AsKh.2', // unbekannte Version
    '1.d.vs3b..AsKh', '1.d.vs3b..AsKh.2.9', // zu wenige, zu viele Teile
    '1.x.vs3b..AsKh.2', '1.d.gibtsnicht..AsKh.2', '1.f.vs3b.As7d2c.KhQh.0', '1.d.__proto__..AsKh.0', '1.d.constructor..AsKh.0',
    '1.f.f_ip.As7d.KhQh.0', '1.f.f_ip.As7d2c9c.KhQh.0', '1.d.vs3b.As.KhQh.0', // falsche Board-Länge
    '1.f.f_ip.As7d2c.Kh.0', '1.f.f_ip.As7d2c.KhQhJh.0', '1.f.f_ip.As7d2c.KxQh.0', '1.f.f_ip.As7d2c.khqh.0', '1.f.f_ip.As7d2c.1h2h.0',
    '1.f.f_ip.As7d2c.AsQh.0', '1.d.vs3b..AsAs.0', // Karte doppelt
    '1.f.f_ip.As7d2c.KhQh.', '1.f.f_ip.As7d2c.KhQh.-1', '1.f.f_ip.As7d2c.KhQh.1e1', '1.f.f_ip.As7d2c.KhQh.123', '1.f.f_ip.As7d2c.KhQh.0x1',
    '1.d.vs3b..AsKh.<script>',
  ];
  for (const c of cases) {
    const p = parseShare(c);
    assert.equal(p.ok, false, String(c));
    assert.equal(typeof p.error, 'string');
    const o = openShare(ctx, p);
    assert.equal(o.ok, false);
    assert.equal(o.error, p.error);
  }
  assert.equal(openShare(ctx, undefined).ok, false);
});

test('Links, die nicht zu den Solver-Daten passen, ergeben eine Meldung', () => {
  const f = ctx.flop.boards[0], hero = str(comboOf(f.sb.c[0]));
  // Board, das nicht gelöst ist
  const notSolved = parseShare('1.f.f_ip.2s3s4s.AhKh.0');
  assert.equal(notSolved.ok, true);
  assert.match(openShare(ctx, notSolved).error, /Board gibt es/);
  assert.match(openShare(ctx, parseShare('1.r.r_root.2s3s4s5s7h.AhKh.0')).error, /Board gibt es/);
  // Wahl jenseits der Optionen (f_ip hat drei, vsJam zwei)
  assert.equal(openShare(ctx, parseShare(`1.f.f_ip.${f.board}.${hero}.2`)).ok, true);
  assert.match(openShare(ctx, parseShare(`1.f.f_ip.${f.board}.${hero}.3`)).error, /Wahl/);
  assert.match(openShare(ctx, parseShare('1.d.vsJam..AsKh.2')).error, /Wahl/);
  // Hand, die nicht in der Range ist
  const inRange = new Set(f.sb.c), boardCards = parseShare(`1.f.f_ip.${f.board}.${hero}.0`).board;
  let miss = null;
  for (let a = 0; a < 52 && !miss; a++) for (let b = a + 1; b < 52 && !miss; b++)
    if (!inRange.has(a * 52 + b) && !inRange.has(b * 52 + a) && !boardCards.includes(a) && !boardCards.includes(b)) miss = [a, b];
  assert.ok(miss, 'die SB-Range am Flop enthält nicht alle Kombos');
  assert.match(openShare(ctx, parseShare(`1.f.f_ip.${f.board}.${str(miss)}.0`)).error, /nicht in der Range/);
});
