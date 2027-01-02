// „Gezielt üben“ in den Spielmodi: Schalter bleibt gespeichert, gezielte Hände beginnen an der Schwäche, Vorschlag der Startseite.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { defaults, load, KEY } from '../src/core/storage.js';
import { state, replaceState } from '../src/modes/store.js';
import { loadData } from '../src/modes/data.js';
import { insights } from '../src/modes/insights.js';
import { setFocus } from '../src/modes/focus.js';
import { mountFlop } from '../src/modes/flop.js';
import { mountTurn } from '../src/modes/turn.js';
import { mountRiver } from '../src/modes/river.js';

// je Modus: Kürzel, Start, eine Situation mit eigenem vorgegebenem Zug und ihr Name
const MODES = {
  flop: ['fl', mountFlop, 'f_vsR75', /Du Bet ¾ · Bot Raise/],
  turn: ['tu', mountTurn, 'u_vsR75', /Du Bet ¾ · Bot Raise/],
  river: ['rv', mountRiver, 'r_vsR75', /Du Bet ¾ · Bot Raise/],
};
/** Genug DOM: Jede id liefert ein Element; Knöpfe der Aktionen lassen sich anklicken. */
let els = new Map();
function element() {
  let inner = '', buttons = [];
  return {
    value: '', textContent: '', checked: false, focus() {}, buttons: () => buttons, querySelectorAll: () => buttons,
    get innerHTML() { return inner; },
    set innerHTML(v) { inner = String(v); buttons = [...inner.matchAll(/data-k="(\d+)"/g)].map(m => ({ dataset: { k: m[1] } })); },
  };
}
const $ = id => { if (!els.has(id)) els.set(id, element()); return els.get(id); };
const old = { document: globalThis.document, fetch: globalThis.fetch }, random = Math.random;
before(async () => {
  globalThis.document = { getElementById: $, querySelectorAll: q => $(q.slice(1).split(' ')[0]).buttons() };
  globalThis.fetch = async url => ({ ok: true, json: async () => JSON.parse(await readFile(new URL('../public' + url, import.meta.url), 'utf8')) });
  await loadData(['flop', 'turn', 'river']);
});
after(() => { Object.assign(globalThis, old); Math.random = random; });
async function until(ok, what) {
  for (let i = 0; i < 400; i++) { if (ok()) return; await new Promise(r => setTimeout(r, 5)); }
  assert.fail('Zeit abgelaufen: ' + what);
}
function seed(s) { Math.random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }
function weakState(mode, node) {
  const s = defaults();
  s.dash.spots[`${mode}:${node}`] = { n: 5, wrong: 5, loss: 5 };
  s[mode].accN = 5; s[mode].accSum = 100;
  return s;
}

for (const [mode, [p, mount, node, line]] of Object.entries(MODES)) test(`${mode}: gezielte Hände beginnen an der Schwäche und zählen nicht für die Bilanz`, async () => {
  els = new Map(); seed(11); replaceState(weakState(mode, node)); setFocus(mode, true);
  mount();
  let weak = 0, normal = 0;
  for (let i = 0; i < 40; i++) {
    await until(() => $(p + '-actions').buttons().length || $(p + '-fb').innerHTML, 'Hand ausgeteilt');
    const info = $(p + '-focusinfo').textContent, before = structuredClone(state[mode]), seen = state.dash.spots[`${mode}:${node}`].n;
    const targeted = info.startsWith('Schwäche');
    if (targeted) {
      weak++;
      assert.match($(p + '-table').innerHTML, line); assert.match(info, /Züge davor sind vorgegeben/);
      $(p + '-actions').buttons()[0].onclick();
      assert.equal(state.dash.spots[`${mode}:${node}`].n, seen + 1, 'die Entscheidung zählt für die Statistik der Situation');
    } else { normal++; assert.equal(info, 'Normale Hand.'); }
    for (let k = 0; $(p + '-actions').buttons().length && k < 9; k++) $(p + '-actions').buttons()[0].onclick();
    assert.ok($(p + '-fb').innerHTML, 'Analyse da');
    assert.equal(state[mode].hands, before.hands + (targeted ? 0 : 1));
    if (targeted) { assert.equal(state[mode].ev, before.ev); assert.equal(state[mode].accN, before.accN + 1, 'bewertet wird wie immer'); }
    assert.equal(/Gezielt ausgeteilte Hand/.test($(p + '-fb').innerHTML), targeted);
    state.dash.spots = weakState(mode, node).dash.spots; // beim Durchklicken entstehen sonst weitere Schwächen
    const next = $(p + '-fb-next').onclick; $(p + '-fb').innerHTML = '';
    if (i < 39) next(); // nach der letzten Hand nichts mehr nachladen
  }
  assert.ok(weak >= 15 && normal >= 8, `${weak} gezielt, ${normal} normal`);
});

test('ohne Schalter bleibt alles wie bisher', async () => {
  els = new Map(); seed(5); replaceState(weakState('river', 'r_vsR75'));
  mountRiver();
  assert.equal($('rv-focus').checked, false);
  for (let i = 0; i < 20; i++) {
    for (let k = 0; $('rv-actions').buttons().length && k < 9; k++) $('rv-actions').buttons()[0].onclick();
    assert.equal(state.river.hands, i + 1);
    assert.equal($('rv-focusinfo').textContent, '');
    $('rv-fb-next').onclick();
  }
});

test('Schalter: gespeichert, sofort wirksam vor der ersten Entscheidung, sonst ab der nächsten Hand', () => {
  els = new Map(); seed(2); replaceState(defaults());
  mountRiver();
  const box = $('rv-focus');
  box.checked = true; box.onchange();
  assert.equal(state.ui.focus.river, true);
  assert.match($('rv-focusinfo').textContent, /Noch keine Schwäche erkannt/);
  const saved = new Map([[KEY, JSON.stringify(state)]]);
  assert.deepEqual(load({ getItem: k => saved.get(k) ?? null }).ui.focus, { river: true }, 'übersteht das Neuladen');
  while (!$('rv-actions').buttons().length) $('rv-fb-next').onclick();
  $('rv-actions').buttons()[0].onclick();
  box.checked = false; box.onchange();
  assert.equal(state.ui.focus.river, false);
  assert.equal($('rv-focusinfo').textContent, 'Gilt ab der nächsten Hand.');
  mountRiver();
  assert.equal(box.checked, false);
});

test('beschädigter Schalter aus einer Importdatei schaltet nichts ein', () => {
  for (const focus of ['x', null, [], { river: 'ja' }]) {
    const s = defaults(); s.ui.focus = focus;
    replaceState(load({ getItem: k => k === KEY ? JSON.stringify(s) : null }));
    els = new Map(); mountRiver();
    assert.equal($('rv-focus').checked, false);
  }
});

test('Startseite: Tages-Training schaltet „Gezielt üben“ im Modus des größten Lecks ein', () => {
  const a = insights(weakState('turn', 'u_ip')).rec;
  assert.deepEqual([a.kind, a.focus, a.path, a.cta], ['leak', 'turn', '/training/turn', 'Gezielt üben']);
  const b = insights(weakState('duel', 'vsOpen')).rec;
  assert.deepEqual([b.kind, b.focus, b.path, b.cta], ['leak', null, '/spielen/duell', 'Jetzt üben'], 'im Duell gibt es den Schalter nicht');
});

test('Stand ohne Schalter-Feld (nach „Fortschritt aus diesem Browser entfernen“): kein Absturz, Schalter aus', () => {
  replaceState({ ...defaults(), ui: { tab: null, ageOk: true } }); // so setzt ihn signOut() in account.js
  els = new Map(); mountRiver();
  const box = $('rv-focus');
  assert.equal(box.checked, false);
  box.checked = true; box.onchange();
  assert.deepEqual(state.ui.focus, { river: true });
});
