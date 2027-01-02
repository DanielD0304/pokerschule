// „Gezielt üben“: Mischung, Gewichtung nach dem Leck-Ranking und Hände, die an der gewünschten Situation beginnen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MIX, leakRanking, weakNodes, masteredNodes, pickFocus, dealAt } from '../src/core/focus.js';

const json = f => JSON.parse(readFileSync(new URL('../public/data/' + f, import.meta.url), 'utf8'));
function rng(seed) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
const N = 20000, TOLERANCE = .015; // vor dem ersten Lauf festgelegt (gut vier Standardabweichungen bei 60 %)
const near = (x, want, what) => assert.ok(Math.abs(x - want) <= TOLERANCE, `${what}: ${x.toFixed(4)} statt ${want}`);
function shares(pools, seed = 7) {
  const rand = rng(seed), kinds = { weak: 0, mastered: 0, normal: 0 }, nodes = {};
  for (let i = 0; i < N; i++) {
    const f = pickFocus(pools, rand);
    kinds[f.kind] += 1 / N;
    if (f.kind === 'weak') nodes[f.node] = (nodes[f.node] || 0) + 1;
  }
  return { kinds, nodes };
}
const weak = [{ node: 'f_ip', w: .3 }, { node: 'f_vsB33', w: .1 }], mastered = [{ node: 'f_root', w: 1 }];

test('Mischung: 60 % Schwächen, 30 % normal, 10 % gemeisterte Fehler', () => {
  assert.deepEqual(MIX, { weak: .6, mastered: .1, normal: .3 });
  const { kinds, nodes } = shares({ weak, mastered });
  near(kinds.weak, .6, 'Schwächen'); near(kinds.normal, .3, 'normal'); near(kinds.mastered, .1, 'gemeistert');
  near(nodes.f_ip / (nodes.f_ip + nodes.f_vsB33), .75, 'größeres Leck nach Gewicht häufiger');
});

test('Mischung ohne Daten: Der fehlende Anteil wird normal gezogen', () => {
  const a = shares({ weak, mastered: [] }).kinds;
  near(a.weak, .6, 'Schwächen'); near(a.normal, .4, 'normal'); assert.equal(a.mastered, 0);
  const b = shares({ weak: [], mastered }).kinds;
  near(b.mastered, .1, 'gemeistert'); near(b.normal, .9, 'normal'); assert.equal(b.weak, 0);
  assert.deepEqual(pickFocus({ weak: [], mastered: [] }, () => 0), { kind: 'normal', node: null });
});

const tree = json('flop/index.json').tree;
test('Schwächen: erst ab drei Entscheidungen und 0,05 BB Verlust, nur aus dem eigenen Modus', () => {
  const spots = {
    'flop:f_ip': { n: 10, wrong: 2, loss: 1 }, 'flop:f_vsB33': { n: 4, wrong: 4, loss: 2 },
    'flop:f_root': { n: 2, wrong: 2, loss: 9 },     // zu selten gespielt
    'flop:f_vsB75': { n: 100, wrong: 1, loss: 1 },  // zu kleiner Verlust
    'river:r_ip': { n: 5, wrong: 5, loss: 5 },      // anderer Modus
  };
  assert.deepEqual(leakRanking(spots).map(s => s.k), ['river:r_ip', 'flop:f_vsB33', 'flop:f_ip', 'flop:f_vsB75']);
  assert.deepEqual(weakNodes(spots, 'flop', tree), [{ node: 'f_vsB33', w: .5 }, { node: 'f_ip', w: .1 }]);
});

test('unbrauchbare Einträge aus einer Importdatei werden übergangen', () => {
  const s = { n: 5, wrong: 5, loss: 5 };
  const spots = { 'flop:gibtsnicht': s, 'flop:t_xx': s, 'flop:constructor': s, 'flop:__proto__': s, flop: s, 'flop:f_ip': { n: 5, wrong: 1, loss: 'viel' }, 'flop:f_root': null };
  assert.deepEqual(weakNodes(spots, 'flop', tree), []);
  assert.deepEqual(masteredNodes([{ k: '' }, { k: '1|flop:t_xx|0' }, { k: '1||0' }], 'flop', tree), []);
});

test('gemeisterte Fehler: Situation aus dem Schlüssel, mehrfach gemeistert zählt mehrfach', () => {
  const done = [{ k: '1|flop:f_ip|0', at: 1 }, { k: '2|flop:f_ip|1', at: 2 }, { k: '3|flop:f_vsDR|0', at: 3 }, { k: '4|turn:u_ip|0', at: 4 }];
  assert.deepEqual(masteredNodes(done, 'flop', tree), [{ node: 'f_ip', w: 2 }, { node: 'f_vsDR', w: 1 }]);
});

// Je Modus eine echte Lösung
const turn = json('turn/' + json('turn/index.json').spots[0].spot + '.json'), river = json('river-data.json').spots[0];
const SOLUTIONS = [['f_root', json('flop/' + json('flop/index.json').boards[0].board + '.json'), tree], ['u_root', turn, turn.tree], ['r_root', river, river.tree]];
test('dealAt: Held ist am Zug, keine Karte doppelt, beide Hände kommen im Gleichgewicht dorthin', () => {
  const rand = rng(3);
  let dealt = 0;
  for (const [root, sol, t] of SOLUTIONS) for (const node of Object.keys(t).filter(k => !t[k].t)) for (let i = 0; i < 10; i++) {
    const d = dealAt(sol, t, root, node, rand);
    if (!d) continue;
    dealt++;
    assert.equal(d.pos, t[node].p);
    const hero = d.pos === 'SB' ? sol.sb : sol.bb, opp = d.pos === 'SB' ? sol.bb : sol.sb, a = hero.c[d.mi], b = opp.c[d.bi];
    assert.equal(new Set([Math.floor(a / 52), a % 52, Math.floor(b / 52), b % 52]).size, 4, node);
    let at = root;
    for (const [id, k] of d.path) {
      assert.equal(id, at);
      const x = t[id].p === d.pos ? d.mi : d.bi;
      assert.ok(sol.n[id].s[x * t[id].a.length + k] > 0, `${node}: Aktion auf dem Weg kommt mit dieser Hand vor`);
      at = t[id].c[k];
    }
    assert.equal(at, node);
  }
  assert.ok(dealt > 200, `nur ${dealt} Hände ausgeteilt`);
});

test('dealAt: null, wenn die Situation nicht vorkommt', () => {
  const t = { a: { p: 'BB', a: ['x', 'y'], c: ['b', 'z'] }, b: { p: 'SB', a: ['x'], c: ['z'] }, z: { t: 'sd' } };
  const sol = s => ({ bb: { c: [1], w: [1] }, sb: { c: [2 * 52 + 3], w: [1] }, n: { a: { s }, b: { s: [100] } } });
  assert.deepEqual(dealAt(sol([100, 0]), t, 'a', 'b', () => 0), { pos: 'SB', mi: 0, bi: 0, path: [['a', 0]] });
  assert.equal(dealAt(sol([0, 100]), t, 'a', 'b', () => 0), null, 'der Gegner spielt nie dorthin');
  assert.equal(dealAt(sol([100, 0]), t, 'a', 'fehlt', () => 0), null);
  const same = sol([100, 0]); same.sb.c = [1];
  assert.equal(dealAt(same, t, 'a', 'b', () => 0), null, 'keine freie Hand für den Gegner');
});
