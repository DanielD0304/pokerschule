import test from 'node:test';
import assert from 'node:assert/strict';
import { stats, solverQuality, dataHash } from '../scripts/measure.js';

test('Kennzahl: Maximum, Median und nach Häufigkeit gewichtetes Mittel', () => {
  const a = stats([{ expl: .3 }, { expl: .1 }, { expl: .2 }]);
  assert.deepEqual([a.n, a.max, a.median], [3, .3, .2]);
  assert.ok(Math.abs(a.weighted - .2) < 1e-12);
  const s = stats([{ expl: .1, w: 3 }, { expl: .5, w: 1 }]);
  assert.equal(s.median, .3);
  assert.ok(Math.abs(s.weighted - .2) < 1e-12);
});

test('Kennzahl aus den vorberechneten Daten: alle drei Stufen, Werte im erlaubten Bereich', () => {
  const q = solverQuality();
  assert.equal(q.flop.n, 60); assert.equal(q.turn.n, 60); assert.equal(q.river.n, 24);
  for (const s of Object.values(q)) assert.ok(s.max >= s.median && s.median >= 0);
});

test('Stand der Solver-Daten: stabil, 12 Hex-Zeichen', () => {
  const a = dataHash();
  assert.match(a, /^[0-9a-f]{12}$/);
  assert.equal(dataHash(), a);
});
