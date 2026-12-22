// Fehler-Training: Texte aus dem Speicherstand dürfen nie als HTML auf der Seite landen (Import einer fremden Datei).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { esc } from '../src/modes/dom.js';
import { defaults, exportState, importState } from '../src/core/storage.js';

test('esc maskiert alle Zeichen, die HTML oder ein Attribut öffnen können', () => {
  assert.equal(esc(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  assert.equal(esc('Raise auf 2,5 · ⅓ Pot'), 'Raise auf 2,5 · ⅓ Pot');
  assert.deepEqual([esc(null), esc(undefined), esc(0)], ['', '', '0']);
});

/** Genug DOM für review.js: Jede id liefert ein Element, das sich innerHTML merkt; Knöpfe stehen als data-k darin. */
function fakeDom() {
  const els = new Map(), html = [];
  const make = () => {
    let inner = '', buttons = [];
    return {
      value: '', focus() {}, onclick: null, onchange: null,
      get innerHTML() { return inner; },
      set innerHTML(v) { inner = String(v); html.push(inner); buttons = [...inner.matchAll(/<button[^>]*?data-(k|a)="([^"]*)"/g)].map(m => ({ dataset: { [m[1]]: m[2] }, onclick: null })); },
      querySelectorAll: () => buttons, buttons: () => buttons,
    };
  };
  return { html, document: { getElementById: id => { if (!els.has(id)) els.set(id, make()); return els.get(id); } } };
}

test('Import mit eingeschleustem HTML: jede Ansicht des Fehler-Trainings zeigt es als Text', async t => {
  const dom = fakeDom(), old = globalThis.document;
  globalThis.document = dom.document; t.after(() => { globalThis.document = old; });
  const { state, replaceState } = await import('../src/modes/store.js'), { mountReview } = await import('../src/modes/review.js');
  const evil = f => `<img src=x onerror=${f}>"'`, card = [{ r: 14, s: 0 }, { r: 13, s: 1 }];
  const item = (id, made) => ({ id, made, spot: evil('spot'), box: 0, last: 0, seen: 0, board: [], me: card, pos: evil('pos'), seq: evil('seq'), extra: evil('extra'), face: evil('face'),
    labels: [evil('l0'), evil('l1')], ev: [0, 1], best: 1, orig: 0, q: 'mist', mix: evil('mix'), model: evil('model'), pot: 1 });
  const bad = defaults(); bad.review = { items: [item(1, 5), item(2, Date.now())], mastered: evil('mastered'), seq: 2, today: { d: '2026-12-22', n: evil('today') } };
  replaceState(importState(exportState(bad)));
  mountReview();                                              // fällige Situation und Filter
  const $ = dom.document.getElementById;
  assert.equal($('rq-actions').buttons().length, 2);
  $('rq-actions').buttons()[0].onclick();                     // falsche Antwort mit Analyse
  $('rq-filter').onchange({ target: { value: state.review.items[0].spot } }); // nichts mehr fällig, Titel aus dem Filter
  assert.match($('rq-table').innerHTML, /heute nichts fällig/);
  const all = dom.html.join('\n');
  for (const f of ['spot', 'pos', 'seq', 'extra', 'face', 'l0', 'l1', 'mix', 'model']) assert.ok(all.includes(`&lt;img src=x onerror=${f}&gt;&quot;&#39;`), f + ' kommt vor und ist maskiert');
  assert.doesNotMatch(all, /<img/);
});
